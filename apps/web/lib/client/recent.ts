'use client';

// 最近搜过的词，只存在这台设备上。

import { useSyncExternalStore } from 'react';

const KEY = 'recent-searches';
const MAX = 8;
const EMPTY: readonly string[] = [];
let cached: readonly string[] | null = null;
const listeners = new Set<() => void>();

function read(): readonly string[] {
  if (cached) return cached;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    cached = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, MAX) : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
}

function write(next: readonly string[]): void {
  cached = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 存不了就只在这次打开期间有效
  }
  for (const l of listeners) l();
}

export function addRecent(q: string): void {
  const text = q.trim();
  if ([...text].length >= 2) write([text, ...read().filter((x) => x !== text)].slice(0, MAX));
}
export const removeRecent = (q: string): void => write(read().filter((x) => x !== q));
export const clearRecent = (): void => write(EMPTY);

export function useRecent(): readonly string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
}
