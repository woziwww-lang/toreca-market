// 卡库匹配和额度记账的 SQL，跑在已经执行过迁移和种子的库上（CI 的 db job）。
// 没有 DATABASE_URL 时跳过。会写 api_usage（source = 'brave-test'），测试结束时删掉。

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, RESERVE_SQL, searchCards, USED_SQL } from '../../src/index.ts';
import type { ClosableDb } from '../../src/index.ts';

const url = process.env['DATABASE_URL'];
const skip = url ? false : '没有 DATABASE_URL';
let db: ClosableDb;

before(() => {
  if (url) db = createDb(url);
});
after(async () => {
  if (!db) return;
  await db.query(`delete from api_usage where source = 'brave-test'`);
  await db.close();
});

async function cardNos(q: string): Promise<string[]> {
  const res = await searchCards(db, q);
  assert.equal(res.status, 'ok');
  return res.cards.map((c) => `${c.card_no}${c.variant === 'PARALLEL' ? '★' : ''}`);
}

test('角色名 + 稀有度：SP 排第一，PSA 10 规格被标出', { skip }, async () => {
  const res = await searchCards(db, '斑鳩 SP PSA10');
  const first = res.cards[0];
  assert.equal(first?.card_no, 'LO-6408-S');
  const wanted = first?.skus.filter((s) => s.wanted) ?? [];
  assert.equal(wanted.length, 1);
  assert.equal(wanted[0]?.grader, 'PSA');
  assert.equal(wanted[0]?.grade, 10);
  // 同一角色的其他卡也列出来，排在后面
  assert.deepEqual((await cardNos('斑鳩 SP PSA10')).slice(1).sort(), ['LO-6408', 'LO-6470-K']);
});

test('"SP" 不会命中 SSP 的别名', { skip }, async () => {
  assert.deepEqual(await cardNos('SP サイン'), ['LO-6408-S']);
});

test('卡号：完整卡号、4 位以上的部分卡号', { skip }, async () => {
  assert.deepEqual(await cardNos('LO-6460-V'), ['LO-6460-V']);
  assert.deepEqual((await cardNos('6408')).sort(), ['LO-6408', 'LO-6408-S']);
  assert.deepEqual((await cardNos('E-99')).sort(), ['E-99', 'E-99★']);
});

test('中文名、英文别名、日文名', { skip }, async () => {
  assert.deepEqual((await cardNos('冬桦')).sort(), ['LO-6467-K', 'LO-6468-K']);
  assert.deepEqual((await cardNos('Shenron')).sort(), ['E-32', 'E-99', 'E-99★']); // 按角色的英文名
  assert.deepEqual((await cardNos('神龍')).sort(), ['E-32', 'E-99', 'E-99★']);
  assert.deepEqual(await cardNos('存在しないカード'), []);
});

test('Brave 额度：超过上限就不记账', { skip }, async () => {
  const reserve = RESERVE_SQL.replaceAll("'brave'", "'brave-test'");
  const used = USED_SQL.replaceAll("'brave'", "'brave-test'");
  assert.equal((await db.query(reserve, [3, 5])).rows.length, 1);
  assert.equal((await db.query(reserve, [3, 5])).rows.length, 0);
  assert.equal((await db.query(reserve, [2, 5])).rows.length, 1);
  const rows = (await db.query<{ used: number }>(used)).rows;
  assert.equal(Number(rows[0]?.used), 5);
});
