// 认卡：在 card / card_alias 里匹配卡号、卡名、别名，带出各规格的行情统计（sku_stats）。
// 从旧搜索页原样搬来，阶段 3 换成 card_search 表 + 三元组索引。

import type { Db } from './db.ts';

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
// 角色的原名、假名、译名也算：搜 Shenron 能找到这个角色的所有卡。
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
      or ((t ~ '[^\\x01-\\x7f]' or length(t) >= 4) and exists (
            select 1 from card_character cc join character ch using (character_id)
            where cc.card_id = c.card_id
              and strpos(upper(concat_ws(' ', ch.name_ja, ch.kana, ch.name_zh, ch.name_en)), upper(t)) > 0))
    as hit
) h
group by c.card_id
having count(*) filter (where hit) > 0
order by name_hits desc, rarity_hits desc, c.card_no, c.variant nulls first
limit 24`;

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
