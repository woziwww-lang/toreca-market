// 服务层 SQL，跑在已经 migrate + seed 的真实 Postgres 上。没有 DATABASE_URL 时跳过。

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, deleteSubscription, getReadiness, listWatches, saveSubscription, sendPush } from '../../src/index.ts';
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
