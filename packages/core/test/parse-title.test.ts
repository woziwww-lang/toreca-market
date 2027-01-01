import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTitle, parseTitle } from '../src/index.ts';

test('normalizeTitle: 全角转半角，英数字间的长音和横线统一为 -', () => {
  assert.equal(normalizeTitle('ＰＳＡ１０　ＬＯ－６４０８－Ｓ'), 'PSA10 LO-6408-S');
  assert.equal(normalizeTitle('LO‐6408ーS'), 'LO-6408-S');
  // 日文里的长音不能被改掉
  assert.equal(normalizeTitle('エナジーマーカー'), 'エナジーマーカー');
});

test('Lycee SP 箔押しサイン PSA10，带证书号', () => {
  const p = parseTitle('【PSA10】リセ ネクストン4.0 Scarlet・斑鳩・ウィスタリア SP 箔押しサイン LO-6408-S 162214783');
  assert.deepEqual(p.cardNos, ['LO-6408-S']);
  assert.equal(p.grader, 'PSA');
  assert.equal(p.grade, 10);
  assert.deepEqual(p.certNos, ['162214783']);
  assert.ok(p.variants.includes('FOIL_SIGNATURE'));
  assert.ok(!p.variants.includes('FOIL'));
  assert.ok(p.rarities.includes('SP'));
  assert.equal(p.isBundle, false);
  assert.deepEqual(p.excluded, []);
});

test('SP + KR 連番 两张一起卖，判为打包', () => {
  const p = parseTitle('PSA10 連番 Scarlet SP KR セット 164844600 164844601');
  assert.equal(p.isBundle, true);
  assert.deepEqual(p.certNos, ['164844600', '164844601']);
});

test('DBFW 能量标记 E-99 パラレル', () => {
  const p = parseTitle('PSA10 フュージョンワールド エナジーマーカー 神龍 E-99 ★ パラレル JP');
  assert.deepEqual(p.cardNos, ['E-99']);
  assert.ok(p.variants.includes('PARALLEL'));
  assert.equal(p.lang, 'JP');
});

test('三位数的能量标记编号也能识别', () => {
  assert.deepEqual(parseTitle('PSA9 E-105').cardNos, ['E-105']);
});

test('英文版、オリパ 被排除', () => {
  assert.ok(parseTitle('PSA10 E-32 English').excluded.includes('english_version'));
  assert.ok(parseTitle('PSA10確定オリパ リセ').excluded.includes('original_pack'));
});

test('半分、BGS Black Label、PSA AUTH', () => {
  const half = parseTitle('BGS 9.5 LO-6406-X');
  assert.equal(half.grader, 'BGS');
  assert.equal(half.grade, 9.5);
  assert.equal(parseTitle('BGS10 Black Label LO-6406-X').qualifier, 'BLACK_LABEL');
  const auth = parseTitle('PSA AUTHENTIC 直筆サイン');
  assert.equal(auth.grader, 'PSA');
  assert.equal(auth.qualifier, 'AUTH');
  assert.ok(auth.variants.includes('AUTOGRAPH'));
});

test('句末的 PSA10. 也能解析，PSA 100 不会误判为 10', () => {
  assert.equal(parseTitle('状態良好 PSA10.').grade, 10);
  assert.equal(parseTitle('PSA 100枚').grade, undefined);
});

test('没有评级公司时，不把长数字当证书号', () => {
  const p = parseTitle('LO-6467-K 御所院冬樺 KR 12345678');
  assert.equal(p.grader, undefined);
  assert.deepEqual(p.certNos, []);
});

test('箔押し（无サイン）记为 FOIL', () => {
  assert.ok(parseTitle('柳木叶夢 SSP 箔押し LO-6406-X').variants.includes('FOIL'));
});

test('BGS 10 本来就是 Pristine，只有 Black Label 单独一档', () => {
  assert.equal(parseTitle('BGS 10 Pristine LO-6406-X').qualifier, undefined);
  assert.equal(parseTitle('BGS 10 Pristine LO-6406-X').grade, 10);
  assert.equal(parseTitle('BGS10 ブラックラベル LO-6406-X').qualifier, 'BLACK_LABEL');
});

test('枚数、连番不会被读成分数；PSA10 連番 仍读得出 10 分', () => {
  assert.equal(parseTitle('PSA 2枚セット').grade, undefined);
  assert.equal(parseTitle('PSA10 連番 LO-6467-K').grade, 10);
});

test('未鑑定 是裸卡；鑑定品 没写公司也算评级卡', () => {
  assert.equal(parseTitle('未鑑定 LO-6467-K').gradeIssue, undefined);
  assert.equal(parseTitle('鑑定品 LO-6467-K').gradeIssue, 'grade_unparsed');
});

test('品相只读明确写法，评级卡不读', () => {
  assert.equal(parseTitle('LO-6467-K Aランク').condition, 'A');
  assert.equal(parseTitle('LO-6467-K 状態:C').condition, 'C');
  assert.equal(parseTitle('LO-6467-K 美品').condition, undefined);
  assert.equal(parseTitle('PSA10 LO-6467-K 状態A').condition, undefined);
});

test('稀有度代码由调用方传入（数据库的 rarity 表）', () => {
  assert.deepEqual(parseTitle('SSP 柳木叶夢').rarities, ['SSP']);
  assert.deepEqual(parseTitle('SCR 孫悟空 FB01-139', { rarities: ['SCR', 'SR'] }).rarities, ['SCR']);
  assert.deepEqual(parseTitle('SP 斑鳩', { rarities: [] }).rarities, []);
});
