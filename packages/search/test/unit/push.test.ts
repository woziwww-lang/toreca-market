import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPushEndpoint, readVapid, sendPush, ServiceError, SubscriptionInput } from '../../src/index.ts';
import type { Db, ServiceContext } from '../../src/index.ts';

const ok = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BPk_-x', auth: 'a1-_' }, locale: 'zh' };

test('推送地址只接受浏览器厂商的服务器', () => {
  assert.equal(isPushEndpoint('https://web.push.apple.com/QK1'), true);
  assert.equal(isPushEndpoint('https://fcm.googleapis.com/fcm/send/x'), true);
  assert.equal(isPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x'), true);
  for (const bad of [
    'http://web.push.apple.com/x',
    'https://web.push.apple.com.evil.test/x',
    'https://evilfcm.googleapis.com/x',
    'https://web.push.apple.com:8443/x',
    'https://169.254.169.254/latest',
    'not a url',
  ]) {
    assert.equal(isPushEndpoint(bad), false, bad);
  }
});

test('订阅内容要合法', () => {
  assert.equal(SubscriptionInput.safeParse(ok).success, true);
  assert.equal(SubscriptionInput.safeParse({ ...ok, locale: 'fr' }).success, false);
  assert.equal(SubscriptionInput.safeParse({ ...ok, keys: { p256dh: '<script>', auth: 'a' } }).success, false);
  assert.equal(SubscriptionInput.safeParse({ ...ok, endpoint: 'https://example.com/x' }).success, false);
});

function ctxWith(rows: unknown[]) {
  const calls: string[] = [];
  const db: Db = {
    async query<T>(sql: string) {
      calls.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      return { rows: (sql.trim().startsWith('select') ? rows : []) as T[] };
    },
  };
  const ctx: ServiceContext = { db, actor: 'owner', audience: 'human', requestId: 't', now: () => new Date(0) };
  return { ctx, calls };
}

test('按设备的语言发；已失效的订阅删掉，其他失败只计数', async () => {
  const row = (endpoint: string, locale: string) => ({ endpoint, p256dh: 'p', auth: 'a', locale });
  const { ctx, calls } = ctxWith([row('A', 'ja'), row('B', 'zh'), row('C', 'en')]);
  const bodies: string[] = [];
  const res = await sendPush(
    ctx,
    async (t, payload) => {
      if (t.endpoint === 'B') throw Object.assign(new Error('gone'), { statusCode: 410 });
      if (t.endpoint === 'C') throw Object.assign(new Error('busy'), { statusCode: 500 });
      bodies.push(payload);
    },
    (locale) => ({ title: locale, body: 'x', url: `/${locale}` }),
  );
  assert.deepEqual(res, { sent: 1, removed: 1, failed: 1 });
  assert.deepEqual(JSON.parse(bodies[0] ?? '{}'), { title: 'ja', body: 'x', url: '/ja' });
  assert.ok(calls.includes('delete from push_subscription'));
});

test('指定的设备没订阅过 → not_found', async () => {
  const { ctx } = ctxWith([]);
  await assert.rejects(
    sendPush(ctx, async () => {}, () => ({ title: '', body: '', url: '/' }), 'X'),
    (e: unknown) => e instanceof ServiceError && e.code === 'not_found',
  );
});

test('VAPID 两个都填了才算配置好', () => {
  assert.equal(readVapid({ VAPID_PUBLIC_KEY: 'x' }), null);
  assert.equal(readVapid({ VAPID_PUBLIC_KEY: 'x', VAPID_PRIVATE_KEY: 'y' })?.publicKey, 'x');
});
