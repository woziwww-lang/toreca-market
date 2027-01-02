// 单卡页、搜索结果、按角色找：都返回同一种卡片摘要。

import { gradeCode } from '@toreca/core';
import type { Grader } from '@toreca/core';
import { parseGrade, searchCards } from './card-search.ts';
import type { ServiceContext } from './context.ts';
import { ServiceError } from './errors.ts';
import { cardImage } from './images.ts';
import type { CardImage } from './images.ts';

export interface CardSummary {
  cardId: number;
  game: string;
  cardNo: string;
  nameJa: string;
  nameZh: string | null;
  nameEn: string | null;
  characters: string[]; // 日文原名，按出场顺序
  image: CardImage | null; // 官网卡面，没有就是 null
  rarity: string | null;
  isParallel: boolean;
  finish: 'FOIL' | null;
  signatureKind: 'FOIL_STAMPED' | 'AUTOGRAPH' | null;
  distribution: string;
  siblingCount: number; // 单卡页「同角色的卡」有几张，数据没到时先按这个留好位置
}

export interface SkuSummary {
  skuId: number;
  grader: Grader;
  gradeCode: string;
  gradeLabel: string;
  condition: string | null; // 裸卡品相 A–D；null 是没写
  soldMedian90d: number | null;
  soldCount90d: number;
  watchId: number | null;
}

export interface CardDetail {
  card: CardSummary;
  product: string | null;
  skus: SkuSummary[];
  siblings: CardSummary[]; // 同一角色的其他卡、同卡号的其他版本，不含自己
}

export interface CardRow {
  card_id: number;
  game: string;
  card_no: string;
  name_ja: string;
  name_zh: string | null;
  name_en: string | null;
  characters: string[];
  rarity: string | null;
  is_parallel: boolean;
  finish: CardSummary['finish'];
  signature_kind: CardSummary['signatureKind'];
  distribution: string;
  sibling_count: number;
}

const SIBLING_LIMIT = 24;

// 同一角色的其他卡、同卡号的其他版本。self 是 card_id 的写法，别名 o 是另一张
const isSibling = (self: string) => `o.card_id <> ${self}
         and (exists (select 1 from card_character a join card_character b using (character_id)
                      where a.card_id = ${self} and b.card_id = o.card_id)
              or (o.game, o.card_no) = (select game, card_no from card where card_id = ${self}))`;

// 放在 select 里，要求 card 表的别名是 c
export const CARD_COLUMNS = `
  c.card_id, c.game, c.card_no, c.name_ja, c.name_zh,
  coalesce(c.name_en, (select string_agg(ch.name_en, ' / ' order by cc.position)
                       from card_character cc join character ch using (character_id)
                       where cc.card_id = c.card_id)) as name_en,
  array(select ch.name_ja from card_character cc join character ch using (character_id)
        where cc.card_id = c.card_id order by cc.position) as characters,
  c.rarity, c.is_parallel, c.finish, c.signature_kind, c.distribution,
  (select count(*) from (select 1 from card o where ${isSibling('c.card_id')} limit ${SIBLING_LIMIT}) x) as sibling_count`;

export function toSummary(r: CardRow): CardSummary {
  return {
    cardId: r.card_id,
    game: r.game,
    cardNo: r.card_no,
    nameJa: r.name_ja,
    nameZh: r.name_zh,
    nameEn: r.name_en,
    characters: r.characters,
    rarity: r.rarity,
    isParallel: r.is_parallel,
    finish: r.finish,
    signatureKind: r.signature_kind,
    distribution: r.distribution,
    siblingCount: Number(r.sibling_count),
    image: cardImage({ game: r.game, cardNo: r.card_no, isParallel: r.is_parallel }),
  };
}

export async function getCard(ctx: ServiceContext, cardId: number): Promise<CardDetail> {
  const [card, skus, siblings] = await Promise.all([
    ctx.db.query<CardRow & { product: string | null }>(
      `select ${CARD_COLUMNS}, p.name_ja as product from card c left join product p using (product_id) where c.card_id = $1`,
      [cardId],
    ),
    ctx.db.query<{
      sku_id: number;
      grader: Grader;
      grade: number | null;
      qualifier: string | null;
      label: string;
      condition: string | null;
      sold_median_90d: number | null;
      sold_n_90d: number | null;
      watch_id: number | null;
    }>(
      `select s.sku_id, s.grader, s.grade, s.qualifier, g.label, s.condition,
              st.sold_median_90d, st.sold_n_90d, w.watch_id
       from sku s
       join grade_scale g using (grader, grade_code)
       left join sku_stats st using (sku_id)
       left join watch w on w.sku_id = s.sku_id and w.user_id = 'me'
       where s.card_id = $1
       order by s.grader = 'RAW', s.grader <> 'PSA', s.grader, g.rank desc, s.condition nulls last`,
      [cardId],
    ),
    ctx.db.query<CardRow>(
      `select ${CARD_COLUMNS} from card c
       where c.card_id in (select o.card_id from card o where ${isSibling('$1')})
       order by c.card_no, c.is_parallel, c.card_id
       limit ${SIBLING_LIMIT}`,
      [cardId],
    ),
  ]);
  const row = card.rows[0];
  if (!row) throw new ServiceError('not_found', 'card not found');
  return {
    card: toSummary(row),
    product: row.product,
    skus: skus.rows.map((s) => ({
      skuId: s.sku_id,
      grader: s.grader,
      gradeCode: gradeCode(s.grader, s.grade ?? undefined, s.qualifier ?? undefined),
      gradeLabel: s.label,
      condition: s.condition,
      soldMedian90d: s.sold_median_90d,
      soldCount90d: s.sold_n_90d ?? 0,
      watchId: s.watch_id,
    })),
    siblings: siblings.rows.map(toSummary),
  };
}

export interface SearchResult {
  // 关键词里写了等级（PSA10）时带出来，卡片按这个等级显示
  grade: { grader: string; gradeCode: string } | null;
  cards: CardSummary[]; // 最像的排前面
}

export async function findCards(ctx: ServiceContext, q: string): Promise<SearchResult> {
  const { cards } = await searchCards(ctx.db, q);
  const wanted = parseGrade(q);
  const grade = wanted && { grader: wanted.grader, gradeCode: String(wanted.grade) };
  if (cards.length === 0) return { grade, cards: [] };
  const ids = cards.map((c) => c.card_id);
  const { rows } = await ctx.db.query<CardRow>(
    `select ${CARD_COLUMNS} from card c where c.card_id = any ($1::bigint[]) order by array_position($1::bigint[], c.card_id)`,
    [ids],
  );
  return { grade, cards: rows.map(toSummary) };
}

export interface CharacterEntry {
  nameJa: string;
  nameZh: string | null;
  nameEn: string | null;
  cards: number;
}

export async function listCharacters(ctx: ServiceContext, limit = 60): Promise<CharacterEntry[]> {
  const { rows } = await ctx.db.query<{ name_ja: string; name_zh: string | null; name_en: string | null; cards: number }>(
    `select ch.name_ja, ch.name_zh, ch.name_en, count(*) as cards
     from character ch join card_character cc using (character_id)
     group by ch.character_id
     order by count(*) desc, ch.name_ja
     limit $1`,
    [limit],
  );
  return rows.map((r) => ({ nameJa: r.name_ja, nameZh: r.name_zh, nameEn: r.name_en, cards: r.cards }));
}
