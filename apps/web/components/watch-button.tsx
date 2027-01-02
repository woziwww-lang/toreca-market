'use client';

import type { CardDetail, SkuSummary, WatchInput } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { api } from '@/lib/client/api.ts';
import { useGradeText } from '@/lib/client/grade.ts';
import { cardPath } from '@/lib/client/cards.ts';
import { load, patch } from '@/lib/client/store.ts';
import { Button } from './button.tsx';
import { HeartIcon } from './icons.tsx';
import { useToast } from './toast.tsx';

const PENDING = -1; // 已经显示成「已关注」，服务器的编号还没回来

// 点了立刻变，失败再变回去。取消关注可以在提示条里撤销，目标价和位置都会原样回来
export function WatchButton({ cardId, sku, ready, className }: { cardId: number; sku: SkuSummary | undefined; ready: boolean; className?: string }) {
  const t = useTranslations('watch');
  const gradeText = useGradeText();
  const toast = useToast();
  const busy = useRef(false);
  const [queued, setQueued] = useState(false); // 数据还没到就点了：先记着，到了再做
  const on = Boolean(sku?.watchId);

  const show = (skuId: number, watchId: number | null) =>
    patch<CardDetail>(cardPath(cardId), (d) => ({ ...d, skus: d.skus.map((s) => (s.skuId === skuId ? { ...s, watchId } : s)) }));

  async function run(skuId: number, before: number | null, after: number | null, call: () => Promise<number | null>) {
    if (busy.current) return false;
    busy.current = true;
    show(skuId, after);
    try {
      show(skuId, await call());
      void load('/api/v1/watches');
      return true;
    } catch {
      show(skuId, before);
      toast({ text: t('failed') });
      return false;
    } finally {
      busy.current = false;
    }
  }

  const add = (input: WatchInput) => run(input.skuId, null, PENDING, async () => (await api<{ watchId: number }>('/api/v1/watches', { method: 'POST', body: input })).watchId);

  async function toggle() {
    if (!sku || sku.watchId === PENDING) return;
    const { skuId, watchId } = sku;
    if (watchId === null) {
      await add({ skuId }); // 按钮自己会变成「已关注」，不再弹提示
      return;
    }
    let removed: WatchInput | null = null;
    const ok = await run(skuId, watchId, null, async () => {
      ({ removed } = await api<{ removed: WatchInput | null }>(`/api/v1/watches/${watchId}`, { method: 'DELETE' }));
      return null;
    });
    if (ok) toast({ text: t('removed'), action: { label: t('undo'), run: () => void add(removed ?? { skuId }) } });
  }

  const runQueued = useEffectEvent(() => {
    if (!queued) return;
    setQueued(false);
    void toggle();
  });
  useEffect(() => {
    if (ready) runQueued();
  }, [ready]);

  return (
    <Button variant={on ? 'on' : 'plain'} state={queued ? 'busy' : 'idle'} disabled={ready && !sku} className={className ?? ''} onClick={ready ? toggle : () => setQueued(true)}>
      <HeartIcon width="20" height="20" solid={on} className="shrink-0" />
      {on ? t('on') : t('add', { grade: sku ? gradeText(sku) : '' }).trim()}
    </Button>
  );
}
