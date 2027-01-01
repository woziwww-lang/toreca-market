// 搜索接口（Vercel Function）：GET /api/search?q=斑鳩 SP PSA10
//
// 1. 卡库：在 card / card_alias 里匹配卡号、卡名、别名，带出各规格的行情统计（sku_stats）。
// 2. 网页：用 Brave Search API 按平台找链接。メルカリ、ヤフオク 只拿搜索引擎收录的标题、链接、摘要，
//    服务器不访问这两个平台（docs/compliance.md）。magi 的结果丢弃（不接入）。
// 3. 结果不存库、不缓存（Brave 的条款不含存储权）。
//
// 访问控制：必须设置环境变量 ACCESS_TOKEN，请求头 x-access-token 要一致；没设置就拒绝所有请求，
// 免得公开地址被别人刷掉 Brave 的额度和 Neon 的计算量。
//
// 只有这一个文件，不 import 本地模块：Vercel 按文件编译函数，省掉 .ts 扩展名导入的问题。

export const config = { maxDuration: 15 };

type Env = Record<string, string | undefined>;

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Deps {
  env: Env;
  fetch: typeof fetch;
  getDb: () => Promise<Db | null>;
}

// ---------- 关键词处理 ----------

const MAX_QUERY_LENGTH = 100;

export function normalizeQuery(raw: string): string {
  return raw.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH);
}

const GRADE_RE = /(?:^|\s)(PSA|BGS|CGC|ARS)\s*-?\s*(10|9\.5|9|8\.5|8|7|6|5)(?=\s|$)/i;

export function parseGrade(q: string): { grader: string; grade: number } | null {
  const m = GRADE_RE.exec(q);
  if (!m || !m[1] || !m[2]) return null;
  return { grader: m[1].toUpperCase(), grade: Number(m[2]) };
}

// 卡库匹配用的词：去掉评级（PSA10 之类只用来挑规格），去重，最多 8 个
export function tokenize(q: string): string[] {
  const words = q.replace(new RegExp(GRADE_RE.source, 'gi'), ' ').split(' ');
  const out: string[] = [];
  for (const w of words) {
    const t = w.trim();
    if (t.length < 2 || out.includes(t)) continue;
    out.push(t);
    if (out.length === 8) break;
  }
  return out;
}

// ---------- 卡库 ----------

export interface CardHit {
  card_id: number;
  game: string;
  card_no: string;
  variant: string | null;
  rarity: string | null;
  name_ja: string;
  name_zh: string | null;
  verified: boolean;
  name_hits: number;
  rarity_hits: number;
}

export interface SkuStat {
  sku_id: number;
  card_id: number;
  grader: string;
  grade: number | null;
  sold_median_90d: number | null;
  sold_n_90d: number;
  last_sold_price: number | null;
  last_sold_at: string | null;
  ask_min: number | null;
  n_active: number;
}

// 命中规则：卡号完全一致；含非 ASCII 的词（日文、中文）在卡名或别名里出现；
// ASCII 词要和别名里的某个词完全一致（避免 "SP" 命中 "SSP"），4 个字符以上的 ASCII 词允许部分匹配
// 卡号、卡名和别名（"6408"、"Scarlet"）。
// 稀有度（SP、KR……）只参与排序，不单独算命中。
export const CARD_SQL = `
with tokens as (select unnest($1::text[]) as t)
select c.card_id, c.game, c.card_no, c.variant, c.rarity, c.name_ja, c.name_zh, c.verified,
       count(*) filter (where hit)::int as name_hits,
       count(*) filter (where upper(coalesce(c.rarity, '')) = upper(t))::int as rarity_hits
from card c
cross join tokens
cross join lateral (
  select upper(c.card_no) = upper(t)
      or (t ~ '[^\\x01-\\x7f]' and (
            strpos(c.name_ja, t) > 0
         or strpos(coalesce(c.name_zh, ''), t) > 0
         or exists (select 1 from card_alias a where a.card_id = c.card_id and strpos(a.alias, t) > 0)))
      or (t !~ '[^\\x01-\\x7f]' and length(t) >= 4 and (
            strpos(upper(c.card_no), upper(t)) > 0
         or strpos(upper(c.name_ja), upper(t)) > 0))
      or (t !~ '[^\\x01-\\x7f]' and exists (
            select 1 from card_alias a
            where a.card_id = c.card_id
              and (upper(t) = any (regexp_split_to_array(upper(a.alias), '\\s+'))
                   or (length(t) >= 4 and strpos(upper(a.alias), upper(t)) > 0))))
    as hit
) h
group by c.card_id
having count(*) filter (where hit) > 0
order by name_hits desc, rarity_hits desc, c.card_no, c.variant nulls first
limit 5`;

export const SKU_SQL = `
select s.sku_id, s.card_id, s.grader, s.grade,
       st.sold_median_90d, coalesce(st.sold_n_90d, 0)::int as sold_n_90d,
       st.last_sold_price, st.last_sold_at, st.ask_min, coalesce(st.n_active, 0)::int as n_active
from sku s
left join sku_stats st using (sku_id)
where s.card_id = any ($1::bigint[])
order by s.card_id, s.grader = 'RAW', s.grader, s.grade desc nulls last`;

export async function searchCards(db: Db, q: string) {
  const tokens = tokenize(q);
  if (tokens.length === 0) return { status: 'ok' as const, cards: [] };
  const { rows: cards } = await db.query<CardHit>(CARD_SQL, [tokens]);
  if (cards.length === 0) return { status: 'ok' as const, cards: [] };
  const { rows: skus } = await db.query<SkuStat>(SKU_SQL, [cards.map((c) => Number(c.card_id))]);
  const grade = parseGrade(q);
  return {
    status: 'ok' as const,
    cards: cards.map((c) => ({
      ...c,
      card_id: Number(c.card_id),
      skus: skus
        .filter((s) => Number(s.card_id) === Number(c.card_id))
        .map((s) => ({
          ...s,
          grade: s.grade === null ? null : Number(s.grade),
          // 关键词里写了评级（比如 PSA10）时标出对应规格
          wanted: grade !== null && s.grader === grade.grader && Number(s.grade) === grade.grade,
        })),
    })),
  };
}

// ---------- 网页搜索（Brave） ----------

export const PLATFORMS: Array<{ id: string; label: string; hosts: string[] }> = [
  { id: 'mercari', label: 'メルカリ', hosts: ['jp.mercari.com', 'mercari.com'] },
  { id: 'yahoo_auction', label: 'ヤフオク', hosts: ['auctions.yahoo.co.jp'] },
  { id: 'paypay_flea', label: 'Yahoo!フリマ', hosts: ['paypayfleamarket.yahoo.co.jp'] },
  { id: 'rakuma', label: 'ラクマ', hosts: ['fril.jp'] },
  { id: 'yuyutei', label: '遊々亭', hosts: ['yuyu-tei.jp'] },
  { id: 'snkrdunk', label: 'スニダン', hosts: ['snkrdunk.com'] },
  { id: 'cardrush', label: 'カードラッシュ', hosts: ['cardrush.jp', 'cardrush-lycee.jp'] },
  { id: 'aucfan', label: 'オークファン', hosts: ['aucfan.com'] },
  { id: 'ebay', label: 'eBay（搜索引擎收录）', hosts: ['ebay.com', 'ebay.co.jp'] },
];

// 合规：magi 不接入，搜索引擎给出的 magi 链接也不展示
const BLOCKED_HOSTS = ['magi.camp'];

function hostMatches(hostname: string, host: string): boolean {
  return hostname === host || hostname.endsWith(`.${host}`);
}

export function classifyUrl(raw: string): { id: string; label: string } | 'blocked' | null {
  let hostname: string;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    hostname = u.hostname.toLowerCase();
  } catch {
    return null;
  }
  if (BLOCKED_HOSTS.some((h) => hostMatches(hostname, h))) return 'blocked';
  const p = PLATFORMS.find((pl) => pl.hosts.some((h) => hostMatches(hostname, h)));
  return p ? { id: p.id, label: p.label } : { id: 'other', label: '其他' };
}

// 标题或摘要里的价格，只作参考（搜索引擎收录的可能是旧价格）
export function extractPrice(text: string): number | null {
  const t = text.normalize('NFKC');
  const m = /[¥]\s*(\d{1,3}(?:,\d{3})+|\d{3,8})(?!\d)|(\d{1,3}(?:,\d{3})+|\d{3,8})\s*円/.exec(t);
  const digits = m?.[1] ?? m?.[2];
  if (!digits) return null;
  const n = Number(digits.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 100 ? n : null;
}

export function buildWebQueries(q: string, sites: string[]): string[] {
  return [q, ...sites.map((s) => `${q} site:${s}`)];
}

export function parseSites(value: string | undefined): string[] {
  const list = (value ?? 'jp.mercari.com,auctions.yahoo.co.jp')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9.-]+$/.test(s));
  return [...new Set(list)].slice(0, 4);
}

interface BraveResult {
  title?: string;
  url?: string;
  description?: string;
  age?: string;
  page_age?: string;
}

async function braveSearch(fetchFn: typeof fetch, key: string, q: string): Promise<BraveResult[]> {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', q);
  url.searchParams.set('country', 'JP');
  url.searchParams.set('count', '20');
  url.searchParams.set('text_decorations', 'false');
  url.searchParams.set('extra_snippets', 'false');
  const res = await fetchFn(url, {
    headers: { accept: 'application/json', 'x-subscription-token': key },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Brave ${res.status}`);
  const body = (await res.json()) as { web?: { results?: BraveResult[] } };
  return body.web?.results ?? [];
}

// 月度额度：Brave 每月送 5 美元，约 1,000 次。用 api_usage 记账（source = 'brave'，按 UTC 日），
// 本月已用 + 这次要用 > 上限就不查。先记账再查，查失败也算用掉，宁可少用。
export const RESERVE_SQL = `
with used as (
  select coalesce(sum(calls), 0)::int as n from api_usage
  where source = 'brave' and day >= date_trunc('month', now() at time zone 'utc')::date
)
insert into api_usage (source, day, calls)
select 'brave', (now() at time zone 'utc')::date, $1::int from used where used.n + $1::int <= $2::int
on conflict (source, day) do update set calls = api_usage.calls + excluded.calls
returning calls`;

export const USED_SQL = `
select coalesce(sum(calls), 0)::int as used from api_usage
where source = 'brave' and day >= date_trunc('month', now() at time zone 'utc')::date`;

export interface WebItem {
  title: string;
  url: string;
  snippet: string;
  price_jpy: number | null;
  age: string | null;
}

export async function searchWeb(deps: Deps, db: Db | null, q: string) {
  const key = deps.env['BRAVE_API_KEY'];
  if (!key) return { status: 'skipped' as const, reason: '还没设置 BRAVE_API_KEY' };
  if (!db) return { status: 'skipped' as const, reason: '数据库不可用，无法记额度，先不查' };

  const limit = Number(deps.env['BRAVE_MONTHLY_LIMIT'] ?? '950');
  const queries = buildWebQueries(q, parseSites(deps.env['BRAVE_SITES']));
  const reserved = await db.query(RESERVE_SQL, [queries.length, limit]);
  if (reserved.rows.length === 0) {
    return { status: 'skipped' as const, reason: `本月额度（${limit} 次）已用完` };
  }

  const settled = await Promise.allSettled(queries.map((query) => braveSearch(deps.fetch, key, query)));
  const groups = new Map<string, { id: string; label: string; items: WebItem[] }>();
  const seen = new Set<string>();
  const errors: string[] = [];
  for (const s of settled) {
    if (s.status === 'rejected') {
      errors.push(String(s.reason instanceof Error ? s.reason.message : s.reason));
      continue;
    }
    for (const r of s.value) {
      if (!r.url || seen.has(r.url)) continue;
      const platform = classifyUrl(r.url);
      if (platform === null || platform === 'blocked') continue;
      seen.add(r.url);
      const title = r.title ?? '';
      const snippet = r.description ?? '';
      const group = groups.get(platform.id) ?? { ...platform, items: [] };
      group.items.push({
        title,
        url: r.url,
        snippet,
        price_jpy: extractPrice(`${title} ${snippet}`),
        age: r.page_age ?? r.age ?? null,
      });
      groups.set(platform.id, group);
    }
  }
  const order = [...PLATFORMS.map((p) => p.id), 'other'];
  const { rows } = await db.query<{ used: number }>(USED_SQL);
  return {
    status: errors.length === queries.length ? ('error' as const) : ('ok' as const),
    errors,
    queries,
    groups: [...groups.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
    usage: { used: Number(rows[0]?.used ?? 0), limit },
  };
}

// ---------- 处理请求 ----------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });
}

export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function errorMessage(e: unknown): string {
  // 不把连接串之类的细节带给前端
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/postgres(ql)?:\/\/\S+/gi, '[redacted]').slice(0, 200);
}

export function createHandler(deps: Deps) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const expected = deps.env['ACCESS_TOKEN'];
    if (!expected) return json({ error: '服务端还没设置 ACCESS_TOKEN' }, 503);
    if (!safeEqual(request.headers.get('x-access-token') ?? '', expected)) {
      return json({ error: '口令不对' }, 401);
    }

    const q = normalizeQuery(new URL(request.url).searchParams.get('q') ?? '');
    if (q.length < 2) return json({ error: '关键词至少 2 个字' }, 400);

    let db: Db | null = null;
    let dbError: string | null = null;
    try {
      db = await deps.getDb();
    } catch (e) {
      dbError = errorMessage(e);
    }

    const [cards, web] = await Promise.all([
      db
        ? searchCards(db, q).catch((e: unknown) => ({ status: 'error' as const, reason: errorMessage(e) }))
        : Promise.resolve({ status: 'skipped' as const, reason: dbError ?? '还没设置 DATABASE_URL' }),
      searchWeb(deps, db, q).catch((e: unknown) => ({ status: 'error' as const, reason: errorMessage(e) })),
    ]);
    return json({ query: q, grade: parseGrade(q), cards, web });
  };
}

// ---------- Vercel 入口 ----------

let dbPromise: Promise<Db | null> | undefined;

// Neon 给的连接串带 channel_binding=require，node-postgres 不一定认，去掉；TLS 仍由 sslmode 控制
export function forNodePg(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete('channel_binding');
    return url.toString();
  } catch {
    return connectionString;
  }
}

export async function createPgDb(connectionString: string): Promise<Db & { close(): Promise<void> }> {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(1700, (v: string) => Number(v)); // numeric → number
  pg.types.setTypeParser(20, (v: string) => Number(v)); // bigint → number（id 都远小于 2^53）
  const pool = new pg.Pool({
    connectionString: forNodePg(connectionString),
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  });
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[] };
    },
    close: () => pool.end(),
  };
}

function getDb(): Promise<Db | null> {
  const url = process.env['DATABASE_URL'];
  if (!url) return Promise.resolve(null);
  dbPromise ??= createPgDb(url).catch((e: unknown) => {
    dbPromise = undefined;
    throw e;
  });
  return dbPromise;
}

const handler = createHandler({ env: process.env, fetch: (...args) => fetch(...args), getDb });

export default {
  fetch: handler,
};
