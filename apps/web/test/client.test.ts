import { expect, test, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import type { CardSummary } from '@toreca/search';
import { blockComposingEnter, cleanQuery, isSearchable } from '../components/search-box.tsx';
import { loginExpired } from '../lib/client/api.ts';
import { skuKey } from '../lib/client/grade.ts';
import { epithet, printedNo, versionKeys, yen } from '../lib/format.ts';
import { mercariUrl, platformLinks, searchKeyword, shortName } from '../lib/platforms.ts';

vi.mock('@/i18n/navigation.ts', () => ({ Link: () => null, useRouter: () => null, usePathname: () => '/' }));

test('输入法选词时的回车不提交；普通回车照常', () => {
  const press = (key: string, isComposing: boolean, keyCode: number) => {
    const preventDefault = vi.fn();
    blockComposingEnter({ key, keyCode, nativeEvent: { isComposing }, preventDefault } as unknown as KeyboardEvent<HTMLInputElement>);
    return preventDefault.mock.calls.length > 0;
  };
  expect(press('Enter', true, 229)).toBe(true); // Chrome、Firefox
  expect(press('Enter', false, 229)).toBe(true); // Safari
  expect(press('Enter', false, 13)).toBe(false);
  expect(press('a', true, 229)).toBe(false);
});

test('价格固定写成半角 ¥98,000', () => {
  expect(yen(98000)).toBe('¥98,000');
  expect(yen(1234.6)).toBe('¥1,235');
});

const card = (over: Partial<CardSummary>): CardSummary => ({
  cardId: 1, game: 'lycee', cardNo: 'LO-6408', nameJa: 'Scarlet・斑鳩・ウィスタリア', nameZh: null, nameEn: null, characters: ['Scarlet・斑鳩・ウィスタリア'],
  rarity: 'SR', isParallel: false, finish: null, signatureKind: null, distribution: 'PACK', siblingCount: 0, image: null, ...over,
});

test('版本词：固定顺序；没有特别之处又没有稀有度时写「普通版」，不留空', () => {
  expect(versionKeys(card({ isParallel: true, signatureKind: 'FOIL_STAMPED', distribution: 'TOP_PRIZE' }))).toEqual(['PARALLEL', 'FOIL_STAMPED', 'TOP_PRIZE']);
  expect(versionKeys(card({}))).toEqual([]); // 有 SR 就够了
  expect(versionKeys(card({ rarity: null }))).toEqual(['NORMAL']); // E-99 普通版，和平行版同号，必须写出来
  expect(versionKeys(card({ rarity: null, distribution: 'SET' }))).toEqual(['SET']);
});

test('副标题和卡号', () => {
  expect(epithet('御所院冬樺「あざらし財閥の令嬢」')).toBe('あざらし財閥の令嬢');
  expect(epithet('神龍')).toBeNull();
  expect(printedNo('MARKER-LF-TOKYO-2LOSS')).toBeNull();
});

test('去平台搜的词：卖家会写的说法，固定是日文', () => {
  const psa10 = { grader: 'PSA', gradeCode: '10' };
  expect(shortName('Scarlet・斑鳩・ウィスタリア')).toBe('斑鳩');
  expect(searchKeyword(card({ cardNo: 'LO-6408-S', rarity: 'SP', signatureKind: 'FOIL_STAMPED' }), psa10, 'name')).toBe('斑鳩 SP サイン PSA10');
  expect(searchKeyword(card({ cardNo: 'LO-6408-S', rarity: 'SP' }), psa10, 'number')).toBe('LO-6408-S PSA10');
  expect(searchKeyword(card({}), { grader: 'RAW', gradeCode: 'RAW' }, 'name')).toBe('斑鳩 SR');
  const marker = card({ game: 'dbfw', cardNo: 'E-99', rarity: null, isParallel: true, nameJa: 'エナジーマーカー 神龍 ★', characters: ['神龍'] });
  expect(searchKeyword(marker, psa10, 'name')).toBe('エナジーマーカー 神龍 パラレル PSA10');
  expect(searchKeyword(marker, psa10, 'number')).toBe('E-99 パラレル PSA10');
  expect(searchKeyword(card({ cardNo: 'MARKER-X' }), psa10, 'number')).toBe('斑鳩 SR PSA10'); // 没有印在卡上的卡号，退回按名字
  expect(searchKeyword(card({}), { grader: 'PSA', gradeCode: '9-OC' }, 'name')).toBe('斑鳩 SR PSA9');
});

test('平台网址：关键词转码，全部是 https', () => {
  const links = platformLinks('斑鳩 SP&x=1');
  for (const url of links.flatMap((l) => [l.onSale, l.sold ?? l.onSale])) {
    expect(new URL(url).protocol).toBe('https:');
    expect(url).not.toContain('&x=1');
  }
  expect(new URL(mercariUrl('斑鳩 SP')).searchParams.get('keyword')).toBe('斑鳩 SP');
  expect(links.map((l) => l.name)).not.toContain('magi');
});

test('关键词整理、等级写法', () => {
  expect(cleanQuery(' ＬＯ－６４０８　 SP ')).toBe('LO-6408 SP');
  expect([isSearchable('斑'), isSearchable('斑鳩')]).toEqual([false, true]);
  expect(skuKey({ grader: 'RAW', gradeCode: 'RAW', condition: 'A' })).toBe('RAW-A');
  expect(skuKey({ grader: 'PSA', gradeCode: '10' })).toBe('PSA-10');
});

test('登录过期：Vercel 的 401 或跳转；我们自己的错误不算', () => {
  expect(loginExpired(new Response('<html>', { status: 401, headers: { 'content-type': 'text/html' } }))).toBe(true);
  expect(loginExpired(new Response('{}', { status: 401, headers: { 'content-type': 'application/problem+json' } }))).toBe(false);
  expect(loginExpired(new Response('{}', { status: 503 }))).toBe(false);
});
