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
