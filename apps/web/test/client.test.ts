import { expect, test, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import { versionKeys, yen } from '../components/card-label.tsx';
import { blockComposingEnter } from '../components/search-form.tsx';
import { loginExpired } from '../lib/client/api.ts';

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

test('版本词按固定顺序', () => {
  expect(versionKeys({ isParallel: true, finish: null, signatureKind: 'FOIL_STAMPED', distribution: 'TOP_PRIZE' })).toEqual(['PARALLEL', 'FOIL_STAMPED', 'TOP_PRIZE']);
  expect(versionKeys({ isParallel: false, finish: null, signatureKind: null, distribution: 'PACK' })).toEqual([]);
});

test('登录过期：Vercel 的 401 或跳转；我们自己的错误不算', () => {
  expect(loginExpired(new Response('<html>', { status: 401, headers: { 'content-type': 'text/html' } }))).toBe(true);
  expect(loginExpired(new Response('{}', { status: 401, headers: { 'content-type': 'application/problem+json' } }))).toBe(false);
  expect(loginExpired(new Response('{}', { status: 503 }))).toBe(false);
});
