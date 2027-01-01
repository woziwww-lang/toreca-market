import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forNodePg } from '../../src/db.ts';
import { runDue } from '../../src/runner.ts';
import { dueJobs, MINUTE } from '../../src/scheduler.ts';

const silent = { info() {}, warn() {} };
const NOW = new Date('2027-01-04T00:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * MINUTE);

test('graceMs：定时任务早到几秒也算到期', () => {
  const specs = [{ name: 'ebay-sweep', intervalMs: 15 * MINUTE }];
  const states = [{ job: 'ebay-sweep', lastRunAt: new Date(NOW.getTime() - 14 * MINUTE - 50_000) }];
  assert.deepEqual(dueJobs(specs, states, NOW), []);
  assert.deepEqual(dueJobs(specs, states, NOW, 3 * MINUTE), ['ebay-sweep']);
});

test('runDue：只跑到期的任务，成功和失败都记录，返回失败列表', async () => {
  const records: Array<[string, string | undefined]> = [];
  const calls: string[] = [];
  const res = await runDue({
    specs: [
      { name: 'a', intervalMs: 10 * MINUTE },
      { name: 'b', intervalMs: 10 * MINUTE },
      { name: 'c', intervalMs: 10 * MINUTE },
      { name: 'missing', intervalMs: 10 * MINUTE },
    ],
    loadStates: async () => [{ job: 'c', lastRunAt: ago(1) }],
    record: async (job, _at, error) => {
      records.push([job, error]);
    },
    runners: {
      a: async () => {
        calls.push('a');
      },
      b: async () => {
        calls.push('b');
        throw new Error('boom');
      },
      c: async () => {
        calls.push('c');
      },
    },
    now: () => NOW,
    log: silent,
  });
  assert.deepEqual(calls, ['a', 'b']);
  assert.deepEqual(res, { ran: ['a', 'b', 'missing'], failed: ['b', 'missing'] });
  assert.deepEqual(records, [
    ['a', undefined],
    ['b', 'boom'],
    ['missing', 'no runner registered for job missing'],
  ]);
});

test('runDue：收到停止信号后不再开始新任务', async () => {
  let stop = false;
  const res = await runDue({
    specs: [
      { name: 'a', intervalMs: MINUTE },
      { name: 'b', intervalMs: MINUTE },
    ],
    loadStates: async () => [],
    record: async () => {},
    runners: {
      a: async () => {
        stop = true;
      },
      b: async () => {},
    },
    now: () => NOW,
    log: silent,
    shouldStop: () => stop,
  });
  assert.deepEqual(res.ran, ['a']);
});

test('forNodePg：去掉 channel_binding，保留 sslmode', () => {
  const u = forNodePg('postgresql://u:p@ep-x.neon.tech/db?sslmode=require&channel_binding=require');
  assert.equal(u, 'postgresql://u:p@ep-x.neon.tech/db?sslmode=require');
  assert.equal(forNodePg('not a url'), 'not a url');
});
