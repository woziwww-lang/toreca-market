import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traitsOf } from '../../src/repo.ts';

const plain = { is_parallel: false, finish: null, signature_kind: null, distribution: 'PACK' } as const;

test('卡的几类属性可以同时存在', () => {
  assert.deepEqual(traitsOf(plain), []);
  assert.deepEqual(traitsOf({ ...plain, distribution: 'SET' }), []);
  assert.deepEqual(traitsOf({ ...plain, is_parallel: true, signature_kind: 'FOIL_STAMPED', distribution: 'TOP_PRIZE' }), [
    'PARALLEL',
    'FOIL_SIGNATURE',
    'TOP_PRIZE',
  ]);
});
