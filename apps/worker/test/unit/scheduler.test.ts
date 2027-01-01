import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_JOBS, dueJobs, MINUTE } from '../../src/scheduler.ts';

test('从没跑过的任务立刻到期；没到间隔的不跑', () => {
  const now = new Date('2027-01-04T00:00:00Z');
  const states = [
    { job: 'psa-certs', lastRunAt: new Date(now.getTime() - 9 * MINUTE) },
    { job: 'refresh-stats', lastRunAt: new Date(now.getTime() - 60 * MINUTE) },
  ];
  assert.deepEqual(dueJobs(DEFAULT_JOBS, states, now), ['refresh-stats', 'fx-rate']);
});

test('间隔：PSA 10 分钟、统计 60 分钟、汇率 12 小时；eBay 不再定时扫描', () => {
  assert.deepEqual(
    DEFAULT_JOBS.map((j) => [j.name, j.intervalMs / MINUTE]),
    [
      ['psa-certs', 10],
      ['refresh-stats', 60],
      ['fx-rate', 720],
    ],
  );
});
