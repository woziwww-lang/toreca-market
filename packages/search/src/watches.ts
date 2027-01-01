// 关注的卡：首页一打开就显示。

import { gradeCode } from '@toreca/core';
import type { Grader } from '@toreca/core';
import type { ServiceContext } from './context.ts';

export interface CardSummary {
  cardId: number;
  cardNo: string;
  nameJa: string;
  nameZh: string | null;
  nameEn: string | null;
  rarity: string | null;
  isParallel: boolean;
  finish: 'FOIL' | null;
  signatureKind: 'FOIL_STAMPED' | 'AUTOGRAPH' | null;
  distribution: string;
}

export interface WatchItem {
  watchId: number;
  card: CardSummary;
  grader: Grader;
  gradeCode: string;
  gradeLabel: string;
  maxPriceJpy: number | null;
  soldMedian90d: number | null;
  soldCount90d: number;
}

interface Row {
  watch_id: number;
  max_price_jpy: number | null;
  card_id: number;
  card_no: string;
  name_ja: string;
  name_zh: string | null;
  name_en: string | null;
  rarity: string | null;
  is_parallel: boolean;
  finish: CardSummary['finish'];
  signature_kind: CardSummary['signatureKind'];
  distribution: string;
  grader: Grader;
  grade: number | null;
  qualifier: string | null;
  label: string;
  sold_median_90d: number | null;
  sold_n_90d: number | null;
}

export async function listWatches(ctx: ServiceContext): Promise<WatchItem[]> {
  const { rows } = await ctx.db.query<Row>(
    `select w.watch_id, w.max_price_jpy, c.card_id, c.card_no, c.name_ja, c.name_zh,
            coalesce(c.name_en, (select string_agg(ch.name_en, ' / ' order by cc.position)
                                 from card_character cc join character ch using (character_id)
                                 where cc.card_id = c.card_id)) as name_en,
            c.rarity, c.is_parallel, c.finish, c.signature_kind, c.distribution,
            s.grader, s.grade, s.qualifier, g.label,
            st.sold_median_90d, st.sold_n_90d
     from watch w
     join sku s using (sku_id)
     join card c using (card_id)
     join grade_scale g using (grader, grade_code)
     left join sku_stats st using (sku_id)
     order by w.created_at, w.watch_id`,
  );
  return rows.map((r) => ({
    watchId: r.watch_id,
    card: {
      cardId: r.card_id,
      cardNo: r.card_no,
      nameJa: r.name_ja,
      nameZh: r.name_zh,
      nameEn: r.name_en,
      rarity: r.rarity,
      isParallel: r.is_parallel,
      finish: r.finish,
      signatureKind: r.signature_kind,
      distribution: r.distribution,
    },
    grader: r.grader,
    gradeCode: gradeCode(r.grader, r.grade ?? undefined, r.qualifier ?? undefined),
    gradeLabel: r.label,
    maxPriceJpy: r.max_price_jpy,
    soldMedian90d: r.sold_median_90d,
    soldCount90d: r.sold_n_90d ?? 0,
  }));
}
