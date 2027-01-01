import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, parseTitle } from '../src/index.ts';
import type { CardRecord } from '../src/index.ts';

const cards: CardRecord[] = [
  { cardId: 1, cardNo: 'LO-6408-S', rarity: 'SP', traits: ['FOIL_SIGNATURE'], lang: 'JP' },
  { cardId: 2, cardNo: 'LO-6408', rarity: 'SR', traits: [], lang: 'JP' },
  { cardId: 3, cardNo: 'LO-6467-K', rarity: 'KR', traits: [], lang: 'JP' },
  { cardId: 4, cardNo: 'LO-6468-K', rarity: 'KR', traits: [], lang: 'JP' },
  { cardId: 5, cardNo: 'E-99', traits: [], lang: 'JP' },
  { cardId: 6, cardNo: 'E-99', traits: ['PARALLEL'], lang: 'JP' },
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

// ---- 关卡 A：有评级字样的标题，一律不能当成裸卡 ----

test('评级写法不标准的标题不会进裸卡', () => {
  for (const [title, grader, code] of [
    ['PSA鑑定 10 御所院冬樺 LO-6467-K', 'PSA', 10],
    ['PSA 鑑定品 GEM MINT 10 LO-6467-K', 'PSA', 10],
    ['SGC10 LO-6467-K', 'SGC', 10],
    ['TAG 10 鑑定品 LO-6467-K', 'TAG', 10],
  ] as const) {
    const d = decide(parseTitle(title), cards);
    assert.equal(d.kind, 'auto', title);
    if (d.kind === 'auto') {
      assert.equal(d.target.grader, grader, title);
      assert.equal(d.target.grade, code, title);
    }
  }
});

test('读不出档位、档位不存在、只是「狙い」→ 人工确认，不进裸卡也不进评级卡', () => {
  for (const [title, reason] of [
    ['PSA鑑定品 LO-6467-K', 'grade_unparsed'],
    ['鑑定済み LO-6467-K 御所院冬樺', 'grade_unparsed'],
    ['PSA9.5 LO-6467-K', 'grade_invalid'],
    ['ARS 9.5 LO-6467-K', 'grade_invalid'],
    ['PSA10狙い LO-6467-K', 'grade_aspirational'],
    ['PSA10相当の美品 LO-6467-K', 'grade_aspirational'],
  ] as const) {
    const d = decide(parseTitle(title), cards);
    assert.equal(d.kind, 'review', title);
    if (d.kind === 'review') assert.ok(d.reasons.includes(reason), `${title}: ${d.reasons.join(',')}`);
  }
});

test('ARS 10+、CGC Pristine 10 和普通 10 是不同的规格', () => {
  const q = (t: string) => {
    const d = decide(parseTitle(t), cards);
    return d.kind === 'auto' ? [d.target.grader, d.target.grade, d.target.qualifier] : d;
  };
  assert.deepEqual(q('ARS10+ LO-6467-K'), ['ARS', 10, 'PLUS']);
  assert.deepEqual(q('ARS10 LO-6467-K'), ['ARS', 10, undefined]);
  assert.deepEqual(q('CGC 10 Pristine LO-6467-K'), ['CGC', 10, 'PRISTINE']);
  assert.deepEqual(q('CGC10 GEM MINT LO-6467-K'), ['CGC', 10, undefined]);
  assert.deepEqual(q('PSA9 (OC) LO-6467-K'), ['PSA', 9, 'OC']);
});

test('裸卡带品相', () => {
  const d = decide(parseTitle('リセ LO-6467-K 状態B'), cards);
  assert.equal(d.kind, 'auto');
  if (d.kind === 'auto') assert.deepEqual([d.target.grader, d.target.condition], ['RAW', 'B']);
});

test('标题和证书对不上 → 人工确认；只少写后缀不算', () => {
  const cert = { cardId: 1, grader: 'PSA', grade: 9 } as const;
  const wrongGrade = decide(parseTitle('PSA10 LO-6408-S 箔押しサイン'), cards, cert);
  assert.equal(wrongGrade.kind, 'review');
  if (wrongGrade.kind === 'review') assert.deepEqual(wrongGrade.reasons, ['cert_grade_conflict']);
  const wrongCard = decide(parseTitle('PSA9 LO-6467-K'), cards, cert);
  assert.equal(wrongCard.kind, 'review');
  assert.equal(decide(parseTitle('PSA9 LO-6408 箔押しサイン'), cards, cert).kind, 'auto');
});

test('一张卡有多个特征：标题写全了才归到它', () => {
  const two = [
    { cardId: 10, cardNo: 'E-50', traits: ['PARALLEL'], lang: 'JP' },
    { cardId: 11, cardNo: 'E-50', traits: ['PARALLEL', 'TOP_PRIZE'], lang: 'JP' },
  ] satisfies CardRecord[];
  const pick = (t: string) => {
    const d = decide(parseTitle(t), two);
    return d.kind === 'auto' ? d.target.cardId : d.kind;
  };
  assert.equal(pick('PSA10 E-50 パラレル'), 10);
  assert.equal(pick('PSA10 E-50 ★ 上位賞'), 11);
});
