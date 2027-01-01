import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitGroupPrior, groupEstimate, mad, median, outlierFlags, outlierWindow, shrinkEstimate } from '../src/index.ts';

test('median 与 MAD', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(mad([1, 2, 3, 4, 100]), 1);
  assert.throws(() => median([]));
});

test('outlierFlags：样本不足不标记，明显离群的标记', () => {
  assert.deepEqual(outlierFlags([20000, 90000, 21000]), [false, false, false]);
  const flags = outlierFlags([20000, 22222, 28888, 20000, 21000, 3000]);
  assert.deepEqual(flags, [false, false, false, false, false, true]);
});

test('outlierWindow：取最近 10 笔和 180 天内两组中较多的', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const sparse = [1, 200, 400, 600].map((d, i) => ({ priceJpy: 1000 + i, at: daysAgo(d) }));
  assert.equal(outlierWindow(sparse, now).length, 4); // 最近 10 笔 = 全部 4 笔
  const dense = Array.from({ length: 15 }, (_, i) => ({ priceJpy: 1000 + i, at: daysAgo(i) }));
  assert.equal(outlierWindow(dense, now).length, 15); // 180 天内 15 笔 > 10
});

test('fitGroupPrior + shrinkEstimate：成交少时靠近先验，成交多时靠近自身', () => {
  const prior = fitGroupPrior([
    [20000, 22000, 21000],
    [30000, 28000, 32000],
    [60000, 65000, 58000],
  ]);
  assert.equal(prior.nSkus, 3);
  assert.ok(prior.tau2 > 0 && prior.sigma2 > 0);
  const priorCenter = Math.exp(prior.mu0);

  const insufficient = shrinkEstimate([90000], prior);
  assert.equal(insufficient.status, 'insufficient');
  assert.ok(insufficient.lowJpy < priorCenter && priorCenter < insufficient.highJpy);

  const few = shrinkEstimate([90000, 92000, 88000], prior);
  const many = shrinkEstimate(Array.from({ length: 30 }, () => 90000), prior);
  assert.equal(few.status, 'ok');
  assert.equal(many.status, 'ok');
  if (few.status === 'ok' && many.status === 'ok') {
    assert.ok(few.estimateJpy < many.estimateJpy, '样本越多越接近自身均价');
    assert.ok(Math.abs(many.estimateJpy - 90000) / 90000 < 0.02);
    assert.ok(few.lowJpy < few.estimateJpy && few.estimateJpy < few.highJpy);
  }
});

test('同类成交不够 → 无估值，不报错，也不给假区间', () => {
  assert.deepEqual(groupEstimate([], []), { status: 'none', n: 0 });
  assert.deepEqual(groupEstimate([], [[20_000]]), { status: 'none', n: 0 });
  assert.deepEqual(groupEstimate([20_000, 21_000, 22_000], [[20_000, 21_000, 22_000]]), { status: 'none', n: 3 });
});

test('至少 3 个规格、合计 10 笔 → 给区间；自己满 3 笔才给估计值', () => {
  const group = [[20_000, 21_000, 22_000, 20_500], [30_000, 31_000, 29_000], [25_000, 26_000, 24_000]];
  assert.equal(groupEstimate([], group).status, 'insufficient');
  assert.equal(groupEstimate([20_000, 21_000, 22_000, 20_500], group).status, 'ok');
});
