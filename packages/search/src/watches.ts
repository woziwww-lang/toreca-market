// 关注的卡：首页一打开就显示；单卡页上可以关注、取消关注。

import { gradeCode } from '@toreca/core';
import type { Grader } from '@toreca/core';
import { z } from 'zod';
import { CARD_COLUMNS, toSummary } from './cards.ts';
import type { CardRow, CardSummary } from './cards.ts';
import type { ServiceContext } from './context.ts';
import { ServiceError } from './errors.ts';

export interface WatchItem {
  watchId: number;
  skuId: number;
  card: CardSummary;
  grader: Grader;
  gradeCode: string;
  gradeLabel: string;
  condition: string | null;
  maxPriceJpy: number | null;
  soldMedian90d: number | null;
  soldCount90d: number;
}

interface Row extends CardRow {
  watch_id: number;
  sku_id: number;
  max_price_jpy: number | null;
  grader: Grader;
  grade: number | null;
  qualifier: string | null;
  label: string;
  condition: string | null;
  sold_median_90d: number | null;
  sold_n_90d: number | null;
}

export async function listWatches(ctx: ServiceContext): Promise<WatchItem[]> {
  const { rows } = await ctx.db.query<Row>(
    `select w.watch_id, w.max_price_jpy, ${CARD_COLUMNS},
            s.sku_id, s.grader, s.grade, s.qualifier, s.condition, g.label,
            st.sold_median_90d, st.sold_n_90d
     from watch w
     join sku s using (sku_id)
     join card c using (card_id)
     join grade_scale g using (grader, grade_code)
     left join sku_stats st using (sku_id)
     where w.user_id = 'me'
     order by w.created_at, w.sku_id`,
  );
  return rows.map((r) => ({
    watchId: r.watch_id,
    skuId: r.sku_id,
    card: toSummary(r),
    grader: r.grader,
    gradeCode: gradeCode(r.grader, r.grade ?? undefined, r.qualifier ?? undefined),
    gradeLabel: r.label,
    condition: r.condition,
    maxPriceJpy: r.max_price_jpy,
    soldMedian90d: r.sold_median_90d,
    soldCount90d: r.sold_n_90d ?? 0,
  }));
}

// 撤销「取消关注」时把原来的目标价和关注时间一起带回来，卡在列表里的位置不变
export const WatchInput = z.object({
  skuId: z.number().int().positive(),
  maxPriceJpy: z.number().int().positive().max(1_000_000_000).nullish(),
  createdAt: z.string().max(40).regex(/^\d{4}-\d\d-\d\d[ T][\d:.]+([+-][\d:]+|Z)$/).nullish(), // 数据库原样的写法，精确到微秒
});
export type WatchInput = z.infer<typeof WatchInput>;

export async function addWatch(ctx: ServiceContext, input: WatchInput): Promise<{ watchId: number }> {
  const { rows } = await ctx.db.query<{ watch_id: number }>(
    `insert into watch (sku_id, max_price_jpy, created_at)
     select sku_id, $2, least(coalesce($3::timestamptz, now()), now()) from sku where sku_id = $1
     on conflict (user_id, sku_id) do update set max_price_jpy = coalesce(excluded.max_price_jpy, watch.max_price_jpy)
     returning watch_id`,
    [input.skuId, input.maxPriceJpy ?? null, input.createdAt ?? null],
  );
  if (!rows[0]) throw new ServiceError('not_found', 'sku not found');
  return { watchId: rows[0].watch_id };
}

// 返回删掉的内容，页面拿它做「撤销」。已经不在了也算成功
export async function removeWatch(ctx: ServiceContext, watchId: number): Promise<{ removed: WatchInput | null }> {
  const { rows } = await ctx.db.query<{ sku_id: number; max_price_jpy: number | null; created_at: string }>(
    `delete from watch where watch_id = $1 and user_id = 'me' returning sku_id, max_price_jpy, created_at::text`,
    [watchId],
  );
  const r = rows[0];
  return { removed: r ? { skuId: r.sku_id, maxPriceJpy: r.max_price_jpy, createdAt: r.created_at } : null };
}
