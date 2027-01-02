'use client';

import type { CardSummary } from '@toreca/search';
import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { CardFace } from './card-face.tsx';

// 大卡：手指左右拖动（电脑上鼠标移过去）会转一点角度，反光跟着走。上下滑动仍然是滚动页面
export function BigCard({ card, label }: { card: CardSummary; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const shine = Boolean(card.finish || card.signatureKind || card.isParallel || (card.rarity && card.rarity !== 'PR'));

  function move(e: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    const at = (v: number, size: number) => Math.max(-1, Math.min(1, (v / size) * 2 - 1)).toFixed(3);
    el.dataset['held'] = 'true';
    el.style.setProperty('--rx', at(e.clientX - r.left, r.width));
    el.style.setProperty('--ry', at(e.clientY - r.top, r.height));
  }
  function rest() {
    const el = ref.current;
    if (!el) return;
    el.dataset['held'] = 'false';
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
  }

  return (
    <div onPointerDown={move} onPointerMove={move} onPointerUp={(e) => e.pointerType !== 'mouse' && rest()} onPointerLeave={rest} onPointerCancel={rest} className="touch-pan-y select-none">
      <div ref={ref} className="tilt" data-shine={shine}>
        <div className="case">
          <p className="num h-8 px-1 text-[17px] leading-8 font-bold">{label || '\u00a0'}</p>
          <div className="relative overflow-hidden rounded-[9px]">
            <CardFace card={card} size="large" eager />
            <div className="glare" />
          </div>
        </div>
      </div>
    </div>
  );
}
