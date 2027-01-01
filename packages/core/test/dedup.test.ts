import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relateByCert } from '../src/index.ts';
import type { CertListing } from '../src/index.ts';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const listing = (first: string, last: string, status: CertListing['status']): CertListing => ({
  certNo: '162214783',
  firstSeen: d(first),
  lastSeen: d(last),
  status,
});

test('同时在售 → 合并', () => {
  assert.equal(relateByCert(listing('2027-01-01', '2027-01-10', 'active'), listing('2027-01-05', '2027-01-12', 'active')), 'merge');
});

test('前一条结束 14 天内又出现 → 合并', () => {
  assert.equal(relateByCert(listing('2027-01-01', '2027-01-10', 'ended'), listing('2027-01-20', '2027-01-25', 'active')), 'merge');
});

test('售出后超过 14 天再上架 → 转卖，算新成交', () => {
  assert.equal(relateByCert(listing('2027-01-01', '2027-01-10', 'sold'), listing('2027-03-01', '2027-03-05', 'active')), 'resale');
});

test('下架后超过 14 天再上架（没卖掉）→ 重新挂单', () => {
  assert.equal(relateByCert(listing('2027-01-01', '2027-01-10', 'removed'), listing('2027-03-01', '2027-03-05', 'active')), 'relist');
});

test('证书号不同 → 无关', () => {
  assert.equal(relateByCert(listing('2027-01-01', '2027-01-10', 'active'), { ...listing('2027-01-01', '2027-01-10', 'active'), certNo: '1' }), 'distinct');
});

// ---- 关卡 A：转卖的第二笔成交不能丢 ----

test('卖出 5 天后被买家重新上架 → 转卖，两笔成交', () => {
  const first = listing('2027-01-01', '2027-01-10', 'sold');
  assert.equal(relateByCert(first, listing('2027-01-15', '2027-01-20', 'sold')), 'resale');
  // 参数顺序不影响结果
  assert.equal(relateByCert(listing('2027-01-15', '2027-01-20', 'sold'), first), 'resale');
});

test('同时挂在两个平台，一边卖出 → 仍是同一件商品', () => {
  const sold = { ...listing('2027-01-01', '2027-01-10', 'sold'), source: 'yahoo_auction' };
  const other = { ...listing('2027-01-05', '2027-01-11', 'removed'), source: 'mercari' };
  assert.equal(relateByCert(sold, other), 'merge');
});

test('同平台两个卖家同时挂同一张证书 → 盗图嫌疑；跨平台不比较卖家', () => {
  const a = { ...listing('2027-01-01', '2027-01-10', 'active'), source: 'mercari', sellerKey: 's1' };
  const b = { ...listing('2027-01-05', '2027-01-12', 'active'), source: 'mercari', sellerKey: 's2' };
  assert.equal(relateByCert(a, b), 'suspect');
  assert.equal(relateByCert(a, { ...b, source: 'yahoo_auction' }), 'merge');
  assert.equal(relateByCert(a, { ...b, sellerKey: 's1' }), 'merge');
});
