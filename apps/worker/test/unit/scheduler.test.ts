import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_JOBS, dueJobs, MINUTE } from '../../src/scheduler.ts';

test('从没跑过的任务立刻到期；没到间隔的不跑', () => {
  const now = new Date('2027-01-04T00:00:00Z');
  const states = [
    { job: 'psa-certs', lastRunAt: new Date(now.getTime() - 9 * MINUTE) },
    { job: 'ebay-sweep', lastRunAt: new Date(now.getTime() - 15 * MINUTE) },
  ];
  assert.deepEqual(dueJobs(DEFAULT_JOBS, states, now), ['ebay-sweep', 'refresh-stats']);
});

test('间隔：PSA 10 分钟、eBay 15 分钟、统计 60 分钟', () => {
  assert.deepEqual(
    DEFAULT_JOBS.map((j) => [j.name, j.intervalMs / MINUTE]),
    [
      ['psa-certs', 10],
      ['ebay-sweep', 15],
      ['refresh-stats', 60],
    ],
  );
});
