import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forNodePg, getReadiness, shouldRetry } from '../../src/index.ts';
import type { Db, ServiceContext } from '../../src/index.ts';

const NOW = new Date('2027-01-02T00:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

function ctx(row: Record<string, unknown> | Error): ServiceContext {
  const db: Db = {
    async query<T>() {
      if (row instanceof Error) throw row;
      return { rows: [row] as T[] };
    },
  };
  return { db, actor: 'owner', audience: 'human', requestId: 't', now: () => NOW };
}

const healthy = { migration: '0004_push.sql', cards: 11, stats_at: ago(1), backup_at: ago(20), brave_used: 30, push_devices: 1 };
const opts = { braveConfigured: true, braveMonthlyLimit: 950, push: 'ok' as const };
const status = (r: Awaited<ReturnType<typeof getReadiness>>) => Object.fromEntries(r.checks.map((c) => [c.id, c.status]));

test('都正常', async () => {
  const r = await getReadiness(ctx(healthy), opts);
  assert.equal(r.status, 'ok');
  assert.deepEqual(status(r), { database: 'ok', stats: 'ok', brave: 'ok', backup: 'ok', push: 'ok' });
});

test('统计太旧、备份太旧、额度用完 → degraded；没配置的标 off，不算坏', async () => {
  const r = await getReadiness(ctx({ ...healthy, stats_at: ago(7), backup_at: ago(49), brave_used: 950 }), opts);
  assert.equal(r.status, 'degraded');
  assert.deepEqual(status(r), { database: 'ok', stats: 'warn', brave: 'warn', backup: 'warn', push: 'ok' });

  const off = await getReadiness(ctx({ ...healthy, backup_at: null }), { ...opts, braveConfigured: false, push: 'off' });
  assert.equal(off.status, 'ok');
  assert.deepEqual(status(off), { database: 'ok', stats: 'ok', brave: 'off', backup: 'off', push: 'off' });
});

test('通知密钥不是一对 → 通知标成不可用', async () => {
  const r = await getReadiness(ctx(healthy), { ...opts, push: 'invalid' });
  assert.equal(r.status, 'degraded');
  assert.equal(status(r)['push'], 'fail');
});

test('连接串：去掉 channel_binding，证书校验写明', () => {
  assert.equal(
    forNodePg('postgresql://u:p@h.neon.tech/db?sslmode=require&channel_binding=require'),
    'postgresql://u:p@h.neon.tech/db?sslmode=verify-full',
  );
  assert.equal(forNodePg('postgres://u:p@127.0.0.1:5432/db'), 'postgres://u:p@127.0.0.1:5432/db');
});

test('数据库连不上 → down，不把错误内容带出去', async () => {
  const r = await getReadiness(ctx(new Error('connect failed postgresql://user:pass@host/db')), opts);
  assert.equal(r.status, 'down');
  assert.ok(!JSON.stringify(r).includes('pass'));
});

test('断线重试：没连上可以重试；连上再断只重试读取', () => {
  const err = (code: string, message = '') => Object.assign(new Error(message), { code });
  assert.equal(shouldRetry(err('ECONNREFUSED'), 'insert into x values (1)'), true);
  assert.equal(shouldRetry(err('', 'Connection terminated unexpectedly'), 'select 1'), true);
  assert.equal(shouldRetry(err('', 'Connection terminated unexpectedly'), 'insert into x values (1)'), false);
  assert.equal(shouldRetry(err('ECONNRESET'), 'with a as (select 1) insert into x select * from a'), false);
  assert.equal(shouldRetry(err('23505', 'duplicate key'), 'select 1'), false);
});
