// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { load, prefetch, useApi } from '../lib/client/store.ts';

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json' } });

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetchMock.mockReset();
});

test('预先取过的，打开时第一次绘制就有内容，也不再请求一遍', async () => {
  fetchMock.mockImplementation(async () => reply({ n: 1 }));
  await prefetch('/a');
  await prefetch('/a');
  const { result } = renderHook(() => useApi<{ n: number }>('/a'));
  expect(result.current.data).toEqual({ n: 1 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('预取失败不留错误，打开时重新取', async () => {
  fetchMock.mockImplementationOnce(async () => reply({ code: 'unavailable' }, 503));
  await prefetch('/b');
  fetchMock.mockImplementation(async () => reply({ n: 2 }));
  const { result } = renderHook(() => useApi<{ n: number }>('/b'));
  expect(result.current.error).toBeUndefined();
  await waitFor(() => expect(result.current.data).toEqual({ n: 2 }));
});

test('放久了的先显示旧的，同时更新', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  fetchMock.mockImplementationOnce(async () => reply({ n: 1 }));
  await prefetch('/c');
  vi.setSystemTime(Date.now() + 60_000);
  fetchMock.mockImplementation(async () => reply({ n: 2 }));
  const { result } = renderHook(() => useApi<{ n: number }>('/c'));
  expect(result.current.data).toEqual({ n: 1 });
  await waitFor(() => expect(result.current.data).toEqual({ n: 2 }));
});

test('明确要求重新取时不看新旧：关注之后首页要马上更新', async () => {
  fetchMock.mockImplementation(async () => reply({ n: 1 }));
  await prefetch('/d');
  await act(async () => load('/d'));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('断网没取到的，恢复联网后自己再取', async () => {
  fetchMock.mockImplementationOnce(async () => Promise.reject(new TypeError('Failed to fetch')));
  const { result } = renderHook(() => useApi<{ n: number }>('/e'));
  await waitFor(() => expect(result.current.error?.code).toBe('offline'));
  fetchMock.mockImplementation(async () => reply({ n: 5 }));
  act(() => void window.dispatchEvent(new Event('online')));
  await waitFor(() => expect(result.current.data).toEqual({ n: 5 }));
  expect(result.current.error).toBeUndefined();
});
