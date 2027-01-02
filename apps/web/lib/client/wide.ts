'use client';

import { useSyncExternalStore } from 'react';

// 够宽才左边列表、右边大卡（和样式里的 lg 一致）。服务器上一律当窄屏
const query = () => matchMedia('(min-width: 64rem)');

export function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const q = query();
      q.addEventListener('change', changed);
      return () => q.removeEventListener('change', changed);
    },
    () => query().matches,
    () => false,
  );
}
