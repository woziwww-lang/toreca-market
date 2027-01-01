import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DailyQuota, TokenBucket } from '../src/index.ts';

test('令牌桶：用完后按速率补充', () => {
  let t = 0;
  const bucket = new TokenBucket({ capacity: 2, refillPerSec: 0.2, now: () => t }); // 每 5 秒 1 个
  assert.equal(bucket.tryTake(), 0);
  assert.equal(bucket.tryTake(), 0);
  assert.equal(bucket.tryTake(), 5000);
  t = 5000;
  assert.equal(bucket.tryTake(), 0);
});

test('日配额：超出返回 false，UTC 跨日重置', () => {
  let t = Date.parse('2027-01-01T23:59:00Z');
  const q = new DailyQuota({ limit: 2, now: () => t });
  assert.equal(q.tryUse(), true);
  assert.equal(q.tryUse(), true);
  assert.equal(q.tryUse(), false);
  assert.equal(q.remaining, 0);
  t = Date.parse('2027-01-02T00:00:01Z');
  assert.equal(q.remaining, 2);
  assert.equal(q.tryUse(), true);
});

test('日配额：从数据库带入当天已用次数', () => {
  const q = new DailyQuota({ limit: 90, used: 89 });
  assert.equal(q.remaining, 1);
  assert.equal(q.tryUse(), true);
  assert.equal(q.tryUse(), false);
  assert.equal(q.used, 90);
});
