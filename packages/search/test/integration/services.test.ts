// 服务层 SQL，跑在已经 migrate + seed 的真实 Postgres 上。没有 DATABASE_URL 时跳过。

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { addWatch, createDb, deleteSubscription, findCards, getCard, getReadiness, listCharacters, listWatches, removeWatch, saveSubscription, sendPush } from '../../src/index.ts';
import type { ClosableDb, ServiceContext } from '../../src/index.ts';

const url = process.env['DATABASE_URL'];
const skip = url ? false : '没有 DATABASE_URL';
const ENDPOINT = 'https://web.push.apple.com/itest-1';
let db: ClosableDb;
let ctx: ServiceContext;

before(async () => {
  if (!url) return;
  db = createDb(url);
  ctx = { db, actor: 'owner', audience: 'human', requestId: 'itest', now: () => new Date() };
  await deleteSubscription(ctx, ENDPOINT);
});
after(async () => {
  if (!db) return;
  await deleteSubscription(ctx, ENDPOINT);
  await db.close();
});

test('关注列表：7 条，带版本属性和档位写法', { skip }, async () => {
  const items = await listWatches(ctx);
  assert.equal(items.length, 7);
  const sp = items.find((i) => i.card.cardNo === 'LO-6408-S');
  assert.equal(sp?.gradeLabel, 'PSA 10');
  assert.equal(sp?.gradeCode, '10');
  assert.equal(sp?.card.signatureKind, 'FOIL_STAMPED');
  assert.equal(sp?.card.nameEn, 'Scarlet Ikaruga Wistaria');
  assert.equal(items.filter((i) => i.card.cardNo === 'E-99').length, 2);
  assert.equal(typeof sp?.card.cardId, 'number');
  assert.equal(sp?.condition, null);
});

test('单卡：规格、关注状态、其他版本', { skip }, async () => {
  const sp = (await listWatches(ctx)).find((i) => i.card.cardNo === 'LO-6408-S');
  const d = await getCard(ctx, sp?.card.cardId ?? 0);
  assert.deepEqual(d.card.characters, ['Scarlet・斑鳩・ウィスタリア']);
  assert.equal(d.skus[0]?.gradeLabel, 'PSA 10');
  assert.equal(d.skus[0]?.watchId, sp?.watchId);
  assert.equal(d.skus.at(-1)?.grader, 'RAW');
  assert.deepEqual(d.siblings.map((c) => c.cardNo), ['LO-6408', 'LO-6470-K']);
  // 列表里给的张数必须和单卡页真正显示的一致，否则预留的位置会跳
  for (const i of await listWatches(ctx)) assert.equal(i.card.siblingCount, (await getCard(ctx, i.card.cardId)).siblings.length, i.card.cardNo);
  await assert.rejects(getCard(ctx, 999_999), /card not found/);
});

test('搜索：带出等级，最像的排第一', { skip }, async () => {
  const r = await findCards(ctx, '斑鳩 SP PSA10');
  assert.deepEqual(r.grade, { grader: 'PSA', gradeCode: '10' });
  assert.equal(r.cards[0]?.cardNo, 'LO-6408-S');
  assert.equal(r.cards.length, 3);
  assert.deepEqual(await findCards(ctx, '存在しないカード'), { grade: null, cards: [] });
});

test('按角色找', { skip }, async () => {
  const list = await listCharacters(ctx);
  assert.equal(list.length, 4);
  assert.ok(list.every((c) => c.cards > 0));
});

test('关注：连点两下只有一条；取消后能原样撤销', { skip }, async () => {
  const before = await listWatches(ctx);
  const target = before[2];
  assert.ok(target);
  const { removed } = await removeWatch(ctx, target.watchId);
  assert.equal(removed?.skuId, target.skuId);
  assert.equal((await listWatches(ctx)).length, before.length - 1);
  assert.deepEqual(await removeWatch(ctx, target.watchId), { removed: null });
  const a = await addWatch(ctx, removed ?? { skuId: 0 });
  const b = await addWatch(ctx, { skuId: target.skuId });
  assert.equal(a.watchId, b.watchId);
  assert.deepEqual((await listWatches(ctx)).map((i) => i.skuId), before.map((i) => i.skuId)); // 位置不变
  await assert.rejects(addWatch(ctx, { skuId: 999_999 }), /sku not found/);
});

test('状态检查：一条查询拿齐', { skip }, async () => {
  const r = await getReadiness(ctx, { braveConfigured: false, braveMonthlyLimit: 950, push: 'ok' });
  assert.notEqual(r.status, 'down');
  const database = r.checks.find((c) => c.id === 'database');
  assert.equal(database?.data?.['cards'], 11);
  assert.match(String(database?.data?.['migration']), /^000\d_/);
});

test('推送订阅：保存、更新、发送、失效后删除', { skip }, async () => {
  const sub = { endpoint: ENDPOINT, keys: { p256dh: 'p1', auth: 'a1' }, locale: 'zh' as const, device: 'iPhone' };
  await saveSubscription(ctx, sub);
  await saveSubscription(ctx, { ...sub, locale: 'ja' });
  const seen: string[] = [];
  const msg = (l: string) => ({ title: l, body: 'x', url: '/' });
  assert.deepEqual(await sendPush(ctx, async (t) => void seen.push(t.locale), msg, ENDPOINT), { sent: 1, removed: 0, failed: 0, reasons: [] });
  assert.deepEqual(seen, ['ja']);
  const gone = async () => {
    throw Object.assign(new Error('gone'), { statusCode: 410 });
  };
  assert.deepEqual(await sendPush(ctx, gone, msg, ENDPOINT), { sent: 0, removed: 1, failed: 0, reasons: [] });
  await assert.rejects(sendPush(ctx, gone, msg, ENDPOINT), /subscription not found/);
});
