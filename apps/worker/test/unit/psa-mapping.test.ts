import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PsaCert } from '@toreca/adapters';
import { mapCertToCard } from '../../src/psa-mapping.ts';
import type { CardRow } from '../../src/repo.ts';

const cards: CardRow[] = [
  { cardId: 1, cardNo: 'LO-6408-S', variant: 'FOIL_SIGNATURE', lang: 'JP', psaCardNumber: '6408', psaVariety: 'NEX-SP SIGNATURE' },
  { cardId: 2, cardNo: 'LO-6408', lang: 'JP' },
  { cardId: 5, cardNo: 'E-99', lang: 'JP' },
  { cardId: 6, cardNo: 'E-99', variant: 'PARALLEL', lang: 'JP', psaCardNumber: 'E-99', psaVariety: 'ALTERNATE ART' },
  { cardId: 9, cardNo: 'E-32', lang: 'JP', psaCardNumber: 'E-32' },
];

const cert = (cardNumber?: string, variety?: string): PsaCert => ({ certNo: '1', cardNumber, variety, raw: {} });

test('CardNumber 和 Variety 都对上才归卡', () => {
  assert.equal(mapCertToCard(cert('6408', 'NEX-SP SIGNATURE'), cards)?.cardId, 1);
  assert.equal(mapCertToCard(cert('#6408', 'nex-sp  signature'), cards)?.cardId, 1);
  assert.equal(mapCertToCard(cert('E-99', 'ALTERNATE ART'), cards)?.cardId, 6);
  assert.equal(mapCertToCard(cert('E-32'), cards)?.cardId, 9);
});

test('Variety 不同或没配置标签的卡，不归卡', () => {
  assert.equal(mapCertToCard(cert('6408', 'NEX-SUPER RARE'), cards), undefined);
  assert.equal(mapCertToCard(cert('E-99'), cards), undefined); // 普通 E-99 还没配 PSA 标签
  assert.equal(mapCertToCard(cert(undefined, 'NEX-SP SIGNATURE'), cards), undefined);
});
