'use client';

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { focusOpener } from '@/lib/client/cards.ts';

// 盖在列表上面的一层。列表在下面原样留着（图片、滚动位置都不动），返回时拿掉这层就行，
// iPhone 从左缘滑动返回也不会闪：没有任何东西要重新画。
export function CardOverlay({ children }: { children: ReactNode }) {
  useEffect(() => focusOpener, []); // 关掉时焦点回到刚才点开的那张
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-ground">
      {/* 内容再短也留 1px 可滚，不然手指会带着下面的列表一起滚 */}
      <div className="min-h-[calc(100%+1px)]">{children}</div>
    </div>
  );
}
