'use client';

// 接口数据的内存缓存。返回上一页时先显示上次的内容，滚动位置才能还原，也不会再闪一遍骨架。
// 只在内存里：刷新或退出登录就没了，不写到手机上。

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { api, ApiError } from './api.ts';

interface Entry {
  data?: unknown;
  error?: ApiError;
  loading: boolean;
  at?: number; // data 是什么时候取到的
}

const MAX_ENTRIES = 60;
const FRESH = 10_000; // 毫秒。刚预先取过的，打开时不再取一遍
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();

function put(path: string, entry: Entry): void {
  entries.delete(path); // 重新插到最后，最久没用的排最前
  entries.set(path, entry);
  for (const key of entries.keys()) {
    if (entries.size <= MAX_ENTRIES) break;
    entries.delete(key);
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function load(path: string): Promise<void> {
  const before = entries.get(path);
  if (before?.loading) return;
  put(path, { ...(before?.data === undefined ? {} : { data: before.data, at: before.at ?? 0 }), loading: true });
  try {
    put(path, { data: await api(path), loading: false, at: Date.now() });
  } catch (e) {
    const data = entries.get(path)?.data;
    put(path, { ...(data === undefined ? {} : { data }), error: e instanceof ApiError ? e : new ApiError('internal'), loading: false });
  }
}

// 猜到用户要点开，先取好。失败不留记录，真的打开时会再取一次
export async function prefetch(path: string): Promise<void> {
  if (entries.has(path)) return;
  await load(path);
  if (entries.get(path)?.data === undefined) entries.delete(path);
}

function refresh(path: string): void {
  const at = entries.get(path)?.at ?? 0;
  if (Date.now() - at > FRESH) void load(path);
}

export function patch<T>(path: string, update: (data: T) => T): void {
  const entry = entries.get(path);
  if (entry?.data !== undefined) put(path, { ...entry, data: update(entry.data as T) });
}

export interface ApiState<T> {
  data: T | undefined; // 有就显示，哪怕正在更新
  error: ApiError | undefined;
  loading: boolean;
  stale: boolean; // data 是上一个关键词的，新的还没到
  reload: () => void;
}

// path 为 null 时不请求。keep：换关键词时先留着旧结果，新结果到了再换，列表不会一闪一闪
export function useApi<T>(path: string | null, { keep = false } = {}): ApiState<T> {
  const entry = useSyncExternalStore(
    subscribe,
    () => (path === null ? undefined : entries.get(path)),
    () => undefined,
  );
  const previous = useRef<T | undefined>(undefined);

  useEffect(() => {
    if (path !== null) refresh(path);
  }, [path]);
  // 断网时没取到的，一恢复联网就自己再取
  const offline = entry?.error?.code === 'offline';
  useEffect(() => {
    if (!offline || path === null) return;
    const retry = () => void load(path);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [offline, path]);
  useEffect(() => {
    previous.current = path === null ? undefined : ((entry?.data as T | undefined) ?? previous.current);
  }, [path, entry]);

  const fresh = entry?.data as T | undefined;
  const kept = keep && fresh === undefined && path !== null && !entry?.error ? previous.current : undefined;
  return {
    data: fresh ?? kept,
    error: entry?.error,
    loading: path !== null && (entry?.loading ?? true),
    stale: fresh === undefined && kept !== undefined,
    reload: () => {
      if (path !== null) void load(path);
    },
  };
}
