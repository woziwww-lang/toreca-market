'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { usePathname } from '@/i18n/navigation.ts';

// 单卡页正盖在列表上面
export const useCovered = (): boolean => usePathname() === '/card';

// 导航高亮用的当前页。单卡页盖上来时保持原来那一项，返回时标签栏就不用重画
export function useBrowsePath(): string {
  const path = usePathname();
  const [kept, setKept] = useState(path);
  if (path !== '/card' && kept !== path) setKept(path);
  return path === '/card' ? kept : path;
}

// 列表自己的网址参数。单卡页盖上来时网址变成了 /card?id=…，列表要继续用盖住之前的那份，
// 否则搜索词会变空，下面的结果就没了，返回时又得重新搭一遍
export function useBrowseParams(): Pick<URLSearchParams, 'get'> {
  const params = useSearchParams();
  const covered = useCovered();
  const [kept, setKept] = useState(params);
  if (!covered && kept !== params) setKept(params);
  return covered ? kept : params;
}
