'use client';

import type { CardSummary } from '@toreca/search';
import { useEffect, useRef } from 'react';
import { attachTilt } from '@/lib/client/tilt.ts';
import { glossOf } from '@/lib/gloss.ts';
import { CardFace } from './card-face.tsx';

const HINT = 'tilt-hint';

// 大卡：手指左右拖动（电脑上鼠标移过去）就转，光跟着角度走。上下滑动仍然是滚动页面
export function BigCard({ card, label }: { card: CardSummary; label: string }) {
  const area = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!area.current || !tilt.current) return;
    const { nudge, detach } = attachTilt(area.current, tilt.current);
    // 第一次看到大卡时自己轻晃一下，让人知道它能转。这台设备上只晃一次
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!localStorage.getItem(HINT)) {
        timer = setTimeout(() => {
          nudge(9);
          localStorage.setItem(HINT, '1');
        }, 700);
      }
    } catch {
      // 存不了就不提示
    }
    return () => {
      clearTimeout(timer);
      detach();
    };
  }, []);

  return (
    <div ref={area} className="touch-pan-y select-none">
      <div ref={tilt} className="tilt">
        <div className="tilt-shadow" />
        <div className="case relative">
          <p className="num h-8 px-1 text-[17px] leading-8 font-bold">{label || '\u00a0'}</p>
          <div className="gloss" data-gloss={glossOf(card)}>
            <CardFace card={card} size="large" eager />
            <i className="sheen" />
            <i className="light" />
          </div>
        </div>
      </div>
    </div>
  );
}
