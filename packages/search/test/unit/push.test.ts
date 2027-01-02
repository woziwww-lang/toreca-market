import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { createWebPushSender, isPushEndpoint, readVapid, sendPush, ServiceError, SubscriptionInput, vapidStatus } from '../../src/index.ts';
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
  const row = (endpoint: string, locale: string) => ({ endpoint: `https://${endpoint}`, p256dh: 'p', auth: 'a', locale });
  const { ctx, calls } = ctxWith([row('A', 'ja'), row('B', 'zh'), row('C', 'en')]);
  const bodies: string[] = [];
  const res = await sendPush(
    ctx,
    async (t, payload) => {
      if (t.endpoint === 'https://B') throw Object.assign(new Error('gone'), { statusCode: 410 });
      if (t.endpoint === 'https://C') throw Object.assign(new Error('busy'), { statusCode: 500, body: 'try\n later' });
      bodies.push(payload);
    },
    (locale) => ({ title: locale, body: 'x', url: `/${locale}` }),
  );
  assert.deepEqual(res, { sent: 1, removed: 1, failed: 1, reasons: ['c 500 try later'] });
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

function keyPair() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const priv = ecdh.getPrivateKey();
  return {
    VAPID_PUBLIC_KEY: ecdh.getPublicKey().toString('base64url'),
    // 私钥偶尔以 0 开头，会少一个字节，补齐到 32
    VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32 - priv.length), priv]).toString('base64url'),
  };
}

test('VAPID 两个都填了、而且是一对，才算配置好', () => {
  const a = keyPair();
  const b = keyPair();
  assert.equal(vapidStatus({ VAPID_PUBLIC_KEY: a.VAPID_PUBLIC_KEY }), 'off');
  assert.equal(vapidStatus(a), 'ok');
  assert.equal(vapidStatus({ ...a, VAPID_PUBLIC_KEY: b.VAPID_PUBLIC_KEY }), 'invalid');
  assert.equal(vapidStatus({ ...a, VAPID_PRIVATE_KEY: `"${a.VAPID_PRIVATE_KEY}"` }), 'invalid');
  assert.equal(vapidStatus({ VAPID_PUBLIC_KEY: a.VAPID_PRIVATE_KEY, VAPID_PRIVATE_KEY: a.VAPID_PUBLIC_KEY }), 'invalid');
  assert.throws(() => readVapid({ ...a, VAPID_PUBLIC_KEY: b.VAPID_PUBLIC_KEY }), /not a pair/);
});

test('VAPID 首尾的空格和换行会去掉', () => {
  const a = keyPair();
  const pasted = { VAPID_PUBLIC_KEY: ` ${a.VAPID_PUBLIC_KEY}\n`, VAPID_PRIVATE_KEY: `${a.VAPID_PRIVATE_KEY}\n` };
  assert.equal(vapidStatus(pasted), 'ok');
  assert.equal(readVapid(pasted).privateKey, a.VAPID_PRIVATE_KEY);
});

// 类型是手写的，和真实的库对不上时编译器发现不了，所以这里真的调用一次
test('真实的推送库能加密、签名并发出请求', async () => {
  const device = createECDH('prime256v1');
  device.generateKeys();
  const send = await createWebPushSender(readVapid(keyPair()));
  const target = {
    endpoint: 'https://127.0.0.1:9/x', // 没有服务在听：能走到「连接被拒」就说明前面都对
    keys: { p256dh: device.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') },
    locale: 'zh' as const,
  };
  await assert.rejects(send(target, '{}'), (e: unknown) => (e as { code?: string }).code === 'ECONNREFUSED');
});
