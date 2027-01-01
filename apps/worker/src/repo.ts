// worker 用到的全部 SQL。每个函数只做一件事，参数化查询。

import { DEFAULT_TITLE_RARITIES } from '@toreca/core';
import type { CardRecord, Grader, RawCondition, Variant } from '@toreca/core';
import type { FxRate, PsaCert } from '@toreca/adapters';
import type { Db } from './db.ts';

export interface CardRow extends CardRecord {
  psaSpecId?: number;
  psaCardNumber?: string;
  psaVariety?: string;
}

interface CardDbRow {
  card_id: string | number;
  card_no: string;
  rarity: string | null;
  lang: 'JP' | 'EN';
  is_parallel: boolean;
  finish: 'FOIL' | null;
  signature_kind: 'FOIL_STAMPED' | 'AUTOGRAPH' | null;
  distribution: string;
  psa_spec_id: string | number | null;
  psa_card_number: string | null;
  psa_variety: string | null;
}

export async function loadCards(db: Db): Promise<CardRow[]> {
  const { rows } = await db.query<CardDbRow>(
    `select card_id, card_no, rarity, lang, is_parallel, finish, signature_kind, distribution,
            psa_spec_id, psa_card_number, psa_variety
     from card order by card_id`,
  );
  return rows.map((r) => ({
    cardId: Number(r.card_id),
    cardNo: r.card_no,
    rarity: r.rarity ?? undefined,
    traits: traitsOf(r),
    lang: r.lang,
    psaSpecId: r.psa_spec_id == null ? undefined : Number(r.psa_spec_id),
    psaCardNumber: r.psa_card_number == null ? undefined : String(r.psa_card_number),
    psaVariety: r.psa_variety == null ? undefined : String(r.psa_variety),
  }));
}

// 卡的几类属性 → 标题里能认出来的版本词
export function traitsOf(c: Pick<CardDbRow, 'is_parallel' | 'finish' | 'signature_kind' | 'distribution'>): Variant[] {
  const traits: Variant[] = [];
  if (c.is_parallel) traits.push('PARALLEL');
  if (c.finish === 'FOIL') traits.push('FOIL');
  if (c.signature_kind === 'FOIL_STAMPED') traits.push('FOIL_SIGNATURE');
  if (c.signature_kind === 'AUTOGRAPH') traits.push('AUTOGRAPH');
  if (c.distribution === 'TOP_PRIZE' || c.distribution === 'TWO_LOSS_AWARD') traits.push(c.distribution);
  return traits;
}

// 标题解析要认的稀有度代码
export async function loadTitleRarities(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ code: string }>('select distinct code from rarity where in_title order by code');
  return rows.length > 0 ? rows.map((r) => r.code) : [...DEFAULT_TITLE_RARITIES];
}

export async function ensureSku(
  db: Db,
  cardId: number,
  grader: Grader,
  grade?: number,
  qualifier?: string,
  condition?: RawCondition,
): Promise<number> {
  const raw = grader === 'RAW';
  const params = [cardId, grader, raw ? null : (grade ?? null), raw ? null : (qualifier ?? null), raw ? (condition ?? null) : null];
  await db.query(
    'insert into sku (card_id, grader, grade, qualifier, condition) values ($1, $2, $3, $4, $5) on conflict do nothing',
    params,
  );
  const { rows } = await db.query<{ sku_id: string | number }>(
    `select sku_id from sku
     where card_id = $1 and grader = $2 and grade is not distinct from $3::numeric
       and qualifier is not distinct from $4::text and condition is not distinct from $5::text`,
    params,
  );
  const row = rows[0];
  if (!row) throw new Error(`sku not found after insert: card ${params.join(' ')}`);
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

// 第一次靠标签文字对上之后，把 PSA 的 SpecID 记到卡上，以后标签换写法也能对上
export async function savePsaSpecId(db: Db, cardId: number, specId: number): Promise<void> {
  await db.query(
    `update card set psa_spec_id = $2 where card_id = $1 and psa_spec_id is null
       and not exists (select 1 from card where psa_spec_id = $2)`,
    [cardId, specId],
  );
}

// ---- 汇率 ----

export async function upsertFxRates(db: Db, rates: readonly FxRate[]): Promise<void> {
  for (const r of rates) {
    await db.query(
      `insert into fx_rate (day, pair, rate, source) values ($1::date, $2, $3, $4)
       on conflict (day, pair) do update set rate = excluded.rate, source = excluded.source`,
      [r.day, r.pair, r.rate, r.source],
    );
  }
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
