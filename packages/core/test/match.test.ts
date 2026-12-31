import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, parseTitle } from '../src/index.ts';
import type { CardRecord } from '../src/index.ts';

const cards: CardRecord[] = [
  { cardId: 1, cardNo: 'LO-6408-S', rarity: 'SP', variant: 'FOIL_SIGNATURE', lang: 'JP' },
  { cardId: 2, cardNo: 'LO-6408', rarity: 'SR', lang: 'JP' },
  { cardId: 3, cardNo: 'LO-6467-K', rarity: 'KR', lang: 'JP' },
  { cardId: 4, cardNo: 'LO-6468-K', rarity: 'KR', lang: 'JP' },
  { cardId: 5, cardNo: 'E-99', lang: 'JP' },
  { cardId: 6, cardNo: 'E-99', variant: 'PARALLEL', lang: 'JP' },
];

test('卡号精确 + 评级解析成功 → 自动入库', () => {
  const d = decide(parseTitle('PSA10 御所院冬樺 KR LO-6467-K'), cards);
  assert.equal(d.kind, 'auto');
  if (d.kind === 'auto') {
    assert.equal(d.reason, 'rule_exact');
    assert.deepEqual(d.target, { cardId: 3, grader: 'PSA', grade: 10, qualifier: undefined });
  }
});

test('证书核验通过优先于标题规则', () => {
  const d = decide(parseTitle('PSA10 スカーレット サイン'), cards, { cardId: 1, grader: 'PSA', grade: 10 });
  assert.equal(d.kind, 'auto');
  if (d.kind === 'auto') assert.equal(d.reason, 'cert_verified');
});

test('标题写 LO-6408 但带 SP 和箔押しサイン → 与 SR 卡冲突，进审核', () => {
  const d = decide(parseTitle('PSA10 Scarlet LO-6408 SP 箔押しサイン'), cards);
  assert.equal(d.kind, 'review');
  if (d.kind === 'review') {
    assert.ok(d.reasons.includes('variant_conflict'));
    assert.ok(d.reasons.includes('rarity_conflict'));
  }
});

test('箔押しサイン 卡号的商品写着直筆サイン → 冲突，进审核', () => {
  const d = decide(parseTitle('PSA10 LO-6408-S 直筆サイン'), cards);
  assert.equal(d.kind, 'review');
});

test('E-99 没写版本词 → 不猜，进审核', () => {
  const d = decide(parseTitle('PSA10 神龍 エナジーマーカー E-99'), cards);
  assert.equal(d.kind, 'review');
  if (d.kind === 'review') {
    assert.ok(d.reasons.includes('ambiguous_variant'));
    assert.deepEqual(d.candidates.sort(), [5, 6]);
  }
});

test('E-99 ★ → 自动归到 パラレル', () => {
  const d = decide(parseTitle('PSA10 神龍 E-99 ★'), cards);
  assert.equal(d.kind, 'auto');
  if (d.kind === 'auto') assert.equal(d.target.cardId, 6);
});

test('打包、无卡号、未知卡号 → 进审核', () => {
  assert.equal(decide(parseTitle('PSA10 連番 LO-6467-K'), cards).kind, 'review');
  assert.equal(decide(parseTitle('PSA10 スカーレット'), cards).kind, 'review');
  assert.equal(decide(parseTitle('PSA10 LO-9999'), cards).kind, 'review');
});

test('英文版 → 未匹配（保留记录，不丢弃）', () => {
  const d = decide(parseTitle('PSA10 E-99 English'), cards);
  assert.equal(d.kind, 'unmatched');
});

test('素卡（无评级）也能自动入库为 RAW', () => {
  const d = decide(parseTitle('リセ LO-6468-K KR あざらし財閥の令嬢'), cards);
  assert.equal(d.kind, 'auto');
  if (d.kind === 'auto') assert.equal(d.target.grader, 'RAW');
});
