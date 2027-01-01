// worker 用到的全部 SQL。每个函数只做一件事，参数化查询。

import type { CardRecord, Grader, Variant } from '@toreca/core';
import type { EbayListing, PsaCert } from '@toreca/adapters';
import type { Db } from './db.ts';

export interface CardRow extends CardRecord {
  psaCardNumber?: string;
  psaVariety?: string;
}

export async function loadCards(db: Db): Promise<CardRow[]> {
  const { rows } = await db.query<{
    card_id: string | number;
    card_no: string;
    rarity: string | null;
    variant: Variant | null;
    lang: 'JP' | 'EN';
    psa_card_number: string | null;
    psa_variety: string | null;
  }>('select card_id, card_no, rarity, variant, lang, psa_card_number, psa_variety from card');
  return rows.map((r) => ({
    cardId: Number(r.card_id),
    cardNo: r.card_no,
    rarity: r.rarity ?? undefined,
    variant: r.variant ?? undefined,
    lang: r.lang,
    psaCardNumber: r.psa_card_number == null ? undefined : String(r.psa_card_number),
    psaVariety: r.psa_variety == null ? undefined : String(r.psa_variety),
  }));
}

export async function ensureSku(
  db: Db,
  cardId: number,
  grader: Grader,
  grade?: number,
  qualifier?: string,
): Promise<number> {
  const g = grader === 'RAW' ? null : (grade ?? null);
  const q = grader === 'RAW' ? null : (qualifier ?? null);
  await db.query(
    'insert into sku (card_id, grader, grade, qualifier) values ($1, $2, $3, $4) on conflict do nothing',
    [cardId, grader, g, q],
  );
  const { rows } = await db.query<{ sku_id: string | number }>(
    `select sku_id from sku
     where card_id = $1 and grader = $2 and grade is not distinct from $3::numeric and qualifier is not distinct from $4::text`,
    [cardId, grader, g, q],
  );
  const row = rows[0];
  if (!row) throw new Error(`sku not found after insert: card ${cardId} ${grader} ${g} ${q}`);
  return Number(row.sku_id);
}

// ---- API 用量（UTC 日） ----

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export async function usedToday(db: Db, source: string, now: Date): Promise<number> {
  const { rows } = await db.query<{ calls: number }>(
    'select calls from api_usage where source = $1 and day = $2::date',
    [source, utcDay(now)],
  );
  return rows[0]?.calls ?? 0;
}

export async function addUsage(db: Db, source: string, calls: number, now: Date): Promise<void> {
  if (calls <= 0) return;
  await db.query(
    `insert into api_usage (source, day, calls) values ($1, $2::date, $3)
     on conflict (source, day) do update set calls = api_usage.calls + excluded.calls`,
    [source, utcDay(now), calls],
  );
}

// ---- PSA 证书 ----

export async function pendingPsaCerts(db: Db, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const { rows } = await db.query<{ cert_no: string }>(
    `select distinct l.cert_no
     from listing l
     where l.cert_no ~ '^[0-9]{6,10}$'
       and coalesce(l.cert_grader, 'PSA') = 'PSA'
       and not exists (select 1 from cert c where c.grader = 'PSA' and c.cert_no = l.cert_no)
     order by l.cert_no
     limit $1`,
    [limit],
  );
  return rows.map((r) => r.cert_no);
}

export async function saveCert(db: Db, certNo: string, cert: PsaCert | null, skuId: number | null, now: Date) {
  const label = cert ? [cert.cardNumber && `#${cert.cardNumber}`, cert.variety].filter(Boolean).join(' ') : null;
  await db.query(
    `insert into cert (grader, cert_no, sku_id, label_text, pop_total, pop_higher, raw, verified_at)
     values ('PSA', $1, $2, $3, $4, $5, $6::jsonb, $7)
     on conflict (grader, cert_no) do update set
       sku_id = excluded.sku_id, label_text = excluded.label_text, pop_total = excluded.pop_total,
       pop_higher = excluded.pop_higher, raw = excluded.raw, verified_at = excluded.verified_at`,
    [
      certNo,
      skuId,
      label || null,
      cert?.totalPopulation ?? null,
      cert?.populationHigher ?? null,
      JSON.stringify(cert ? cert.raw : { notFound: true }),
      now,
    ],
  );
}

// 证书核验通过：把带这个证书号、非打包、还没定案的商品归到该规格
export async function linkListingsByCert(db: Db, certNo: string, skuId: number): Promise<number> {
  const { rows } = await db.query<{ listing_id: string | number }>(
    `update listing set match_status = 'auto', match_reasons = '{cert_verified}'
     where cert_no = $1 and coalesce(cert_grader, 'PSA') = 'PSA' and not is_bundle
       and match_status in ('pending', 'review')
     returning listing_id`,
    [certNo],
  );
  for (const r of rows) {
    await db.query(
      `insert into listing_sku (listing_id, sku_id, role) values ($1, $2, 'single') on conflict do nothing`,
      [r.listing_id, skuId],
    );
  }
  return rows.length;
}

// ---- eBay（仅展示） ----

export async function upsertEbayListing(db: Db, item: EbayListing, skuId: number | null): Promise<void> {
  await db.query(
    `insert into ebay_listing (item_id, sku_id, title, price, currency, url, image_url, seller_username, item_created_at, fetched_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (item_id) do update set
       sku_id = excluded.sku_id, title = excluded.title, price = excluded.price, currency = excluded.currency,
       url = excluded.url, image_url = excluded.image_url, seller_username = excluded.seller_username,
       fetched_at = excluded.fetched_at`,
    [
      item.itemId,
      skuId,
      item.title,
      item.price ?? null,
      item.currency ?? null,
      item.url,
      item.imageUrl ?? null,
      item.sellerUsername ?? null,
      item.itemCreatedAt ?? null,
      item.fetchedAt,
    ],
  );
}

// 许可协议：展示数据不能比站上旧 6 小时；超过就删，也覆盖了「下架后删除」
export async function purgeStaleEbay(db: Db, now: Date): Promise<number> {
  const { rows } = await db.query<{ item_id: string }>(
    `delete from ebay_listing where fetched_at < $1::timestamptz - interval '6 hours' returning item_id`,
    [now],
  );
  return rows.length;
}

// ---- 统计与任务状态 ----

export async function refreshStats(db: Db): Promise<void> {
  await db.query('refresh materialized view concurrently sku_stats');
}

export interface JobStateRow {
  job: string;
  lastRunAt?: Date;
}

export async function loadJobStates(db: Db): Promise<JobStateRow[]> {
  const { rows } = await db.query<{ job: string; last_run_at: Date | null }>('select job, last_run_at from job_state');
  return rows.map((r) => ({ job: r.job, lastRunAt: r.last_run_at ?? undefined }));
}

export async function recordJobRun(db: Db, job: string, now: Date, error?: string): Promise<void> {
  await db.query(
    `insert into job_state (job, last_run_at, last_ok_at, last_error, runs, failures)
     values ($1, $2::timestamptz, case when $3::text is null then $2::timestamptz end, $3::text, 1,
             case when $3::text is null then 0 else 1 end)
     on conflict (job) do update set
       last_run_at = excluded.last_run_at,
       last_ok_at = coalesce(excluded.last_ok_at, job_state.last_ok_at),
       last_error = excluded.last_error,
       runs = job_state.runs + 1,
       failures = job_state.failures + excluded.failures`,
    [job, now, error ?? null],
  );
}
