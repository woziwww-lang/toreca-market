// 针对真实 Postgres 的集成测试（需要先跑 migrate 和 seed）。
// 外部 API 用假的 fetch 代替，不访问网络。没有 DATABASE_URL 时整体跳过。

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ClosableDb } from '../../src/db.ts';
import { runFxRate, runPsaCerts, runRefreshStats } from '../../src/jobs.ts';
import type { JobContext } from '../../src/jobs.ts';
import { ensureSku, loadCards, loadJobStates, loadTitleRarities, recordJobRun } from '../../src/repo.ts';
import { openTestDb } from '../support/test-db.ts';

const url = process.env['DATABASE_URL'];
const skip = url ? false : 'DATABASE_URL not set';
let db: ClosableDb;
const NOW = new Date('2027-01-04T01:00:00Z');
const silent = { info() {}, warn() {} };

before(async () => {
  if (!url) return;
  db = await openTestDb(url);
  await cleanup();
});

after(async () => {
  if (!url) return;
  await cleanup();
  await db.close();
});

async function cleanup() {
  await db.query(`delete from listing where source_item_id like 'itest-%'`);
  await db.query(`delete from cert where cert_no like '99000000%'`);
  await db.query(`delete from fx_rate where day = '1999-01-04'`);
  await db.query(`update card set psa_spec_id = null where psa_spec_id = 990001`);
  await db.query(`delete from api_usage where day = '2027-01-04'`);
  await db.query(`delete from job_state where job like 'itest-%'`);
}

function ctx(fetch: JobContext['fetch']): JobContext {
  return { db, now: () => NOW, log: silent, fetch };
}

async function insertListing(itemId: string, certNo: string, isBundle = false) {
  await db.query(
    `insert into listing (source, source_item_id, collected_via, url, title, price, price_jpy, status, first_seen, last_seen, cert_no, cert_grader, is_bundle)
     values ('yuyutei', $1, 'public_page', 'https://example.test/' || $1, 'PSA10 テスト', 58500, 58500, 'active', $2, $2, $3, 'PSA', $4)`,
    [itemId, NOW, certNo, isBundle],
  );
}

const psaBody = (certNo: string, cardNumber: string, variety: string) =>
  JSON.stringify({ PSACert: { CertNumber: certNo, SpecID: cardNumber === '6408' ? 990001 : 990002, CardNumber: cardNumber, Variety: variety, CardGrade: 'GEM MT 10', TotalPopulation: 42 } });

test('PSA 任务：证书对上标签 → 存证书、归卡、商品自动入库；打包商品不归；用量计入 api_usage', { skip }, async () => {
  await insertListing('itest-psa-1', '990000001');
  await insertListing('itest-psa-2', '990000001', true); // 同证书的打包商品
  await insertListing('itest-psa-3', '990000002'); // 标签对不上任何卡
  let calls = 0;
  const fetch: JobContext['fetch'] = async (u) => {
    calls++;
    const certNo = u.split('/').pop() ?? '';
    return new Response(
      certNo === '990000001' ? psaBody(certNo, '6408', 'NEX-SP SIGNATURE') : psaBody(certNo, '9999', 'UNKNOWN'),
      { status: 200 },
    );
  };

  const res = await runPsaCerts(ctx(fetch), 'TOKEN');
  assert.deepEqual(res, { checked: 2, linked: 1 });
  assert.equal(calls, 2);

  const { rows: certs } = await db.query<{ cert_no: string; sku_id: number | null; label_text: string; pop_total: number }>(
    `select cert_no, sku_id, label_text, pop_total from cert where cert_no like '99000000%' order by cert_no`,
  );
  assert.equal(certs.length, 2);
  assert.equal(certs[0]?.label_text, '#6408 NEX-SP SIGNATURE');
  assert.equal(certs[0]?.pop_total, 42);
  assert.notEqual(certs[0]?.sku_id, null);
  assert.equal(certs[1]?.sku_id, null);

  const { rows: linked } = await db.query<{ source_item_id: string; match_status: string; card_no: string; grade: number }>(
    `select l.source_item_id, l.match_status, c.card_no, s.grade
     from listing l
     left join listing_sku ls using (listing_id)
     left join sku s using (sku_id)
     left join card c using (card_id)
     where l.source_item_id like 'itest-psa-%' order by 1`,
  );
  assert.deepEqual(
    linked.map((r) => [r.source_item_id, r.match_status, r.card_no, r.grade]),
    [
      ['itest-psa-1', 'auto', 'LO-6408-S', 10],
      ['itest-psa-2', 'pending', null, null],
      ['itest-psa-3', 'pending', null, null],
    ],
  );

  const { rows: spec } = await db.query<{ card_no: string }>(`select card_no from card where psa_spec_id = 990001`);
  assert.deepEqual(spec.map((r) => r.card_no), ['LO-6408-S'], '第一次对上之后记下 SpecID');

  const { rows: usage } = await db.query<{ calls: number }>(`select calls from api_usage where source = 'psa' and day = '2027-01-04'`);
  assert.equal(usage[0]?.calls, 2);

  // 再跑一次：没有待查证书，不调用 API
  assert.deepEqual(await runPsaCerts(ctx(fetch), 'TOKEN'), { checked: 0, linked: 0 });
  assert.equal(calls, 2);
});

test('汇率任务：按公布日写入，重复跑不会多出行', { skip }, async () => {
  const fetch: JobContext['fetch'] = async (u) => {
    const base = new URL(u).searchParams.get('base');
    return Response.json({ amount: 1, base, date: '1999-01-04', rates: { JPY: base === 'USD' ? 112.5 : 13.6 } });
  };
  assert.deepEqual(await runFxRate(ctx(fetch)), { days: ['1999-01-04'] });
  await runFxRate(ctx(fetch));
  const { rows } = await db.query<{ pair: string; rate: number }>(
    `select pair, rate from fx_rate where day = '1999-01-04' order by pair`,
  );
  assert.deepEqual(rows.map((r) => [r.pair, Number(r.rate)]), [['CNYJPY', 13.6], ['USDJPY', 112.5]]);
});

test('领域模型：属性、档位、品相', { skip }, async () => {
  const cards = await loadCards(db);
  const by = (no: string) => cards.filter((c) => c.cardNo === no).map((c) => c.traits);
  assert.deepEqual(by('LO-6408-S'), [['FOIL_SIGNATURE']]);
  assert.deepEqual(by('LO-6406-X'), [['FOIL']]);
  assert.deepEqual(by('LO-6460-V'), [['TOP_PRIZE']]);
  assert.deepEqual(by('E-99').sort(), [[], ['PARALLEL']]);
  assert.ok((await loadTitleRarities(db)).includes('SSP'));

  const card = cards.find((c) => c.cardNo === 'LO-6467-K');
  assert.ok(card);
  const made: number[] = [];
  try {
    const ids = [
      await ensureSku(db, card.cardId, 'ARS', 10, 'PLUS'),
      await ensureSku(db, card.cardId, 'ARS', 10),
      await ensureSku(db, card.cardId, 'PSA', 9, 'OC'),
      await ensureSku(db, card.cardId, 'RAW', undefined, undefined, 'A'),
      await ensureSku(db, card.cardId, 'RAW', undefined, undefined, 'B'),
    ];
    made.push(...ids);
    assert.equal(new Set(ids).size, 5, '每个档位、每种品相各是一个规格');
    assert.equal(await ensureSku(db, card.cardId, 'ARS', 10, 'PLUS'), ids[0], '重复调用拿到同一个');
    await assert.rejects(ensureSku(db, card.cardId, 'PSA', 9.5), /sku_grade_fk/, 'PSA 没有 9.5');
  } finally {
    await db.query(`delete from sku where sku_id = any ($1::bigint[])`, [`{${made.join(',')}}`]);
  }
});

test('统计刷新与任务状态记录', { skip }, async () => {
  await runRefreshStats(ctx(undefined));
  await recordJobRun(db, 'itest-job', NOW);
  await recordJobRun(db, 'itest-job', new Date(NOW.getTime() + 60_000), 'boom');
  const state = (await loadJobStates(db)).find((s) => s.job === 'itest-job');
  assert.equal(state?.lastRunAt?.toISOString(), '2027-01-04T01:01:00.000Z');
  const { rows } = await db.query<{ runs: number; failures: number; last_error: string; last_ok_at: Date }>(
    `select runs, failures, last_error, last_ok_at from job_state where job = 'itest-job'`,
  );
  assert.equal(rows[0]?.runs, 2);
  assert.equal(rows[0]?.failures, 1);
  assert.equal(rows[0]?.last_error, 'boom');
  assert.equal(rows[0]?.last_ok_at?.toISOString(), NOW.toISOString());
});
