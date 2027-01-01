// 各平台结果：用 Brave Search API 按平台找链接。メルカリ、ヤフオク 只拿搜索引擎收录的标题、链接、摘要，
// 服务器不访问这两个平台（docs/compliance.md）。magi 的结果丢弃。结果不存库、不缓存（Brave 的条款不含存储权）。
// 从旧搜索页原样搬来，阶段 3 改成每次只查一次、只查这两个平台。

import type { Db } from './db.ts';

export interface WebSearchDeps {
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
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

export async function searchWeb(deps: WebSearchDeps, db: Db | null, q: string) {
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
