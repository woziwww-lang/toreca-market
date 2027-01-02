'use client';

import type { ReactNode } from 'react';
import { useCovered } from '@/lib/client/browse.ts';

// 单卡页盖在上面时，下面的列表还在，但不能被点到、Tab 到、读屏念到
export function BrowseShell({ children }: { children: ReactNode }) {
  return <div inert={useCovered()}>{children}</div>;
}
