'use client';

import type { CardDetail, CardSummary, SkuSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cardPath, recallCard } from '@/lib/client/cards.ts';
import { useApi } from '@/lib/client/store.ts';
import { plainClick } from '@/lib/click.ts';
import { printedNo } from '@/lib/format.ts';
import { CardPanel } from './card-panel.tsx';
import type { PanelActions } from './card-panel.tsx';
import { useLocalName, useVersionText } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { LoadError } from './load-error.tsx';

// 单卡页：网址 /card?id=7&g=PSA-10 决定看哪张、哪个等级
export function CardView() {
  const t = useTranslations('card');
  const params = useSearchParams();
  const [turn, setTurn] = useState(0);
  const raw = params.get('id') ?? '';
  if (!/^[1-9]\d{0,14}$/.test(raw)) return <Empty title={t('notFound')} role="alert" />;
  return (
    <CardLoader
      id={Number(raw)}
      wanted={params.get('g')}
      layout="page"
      turn={turn}
      onGrade={(key) => show({ g: key })}
      onVersion={(card, grade, direction, event) => {
        setTurn(direction);
        if (!plainClick(event)) return;
        event.preventDefault();
        show({ id: String(card.cardId), ...(grade ? { g: grade } : {}) });
      }}
    />
  );
}

// 换等级、换版本只改网址，不跳页，也不留历史记录
function show(params: Record<string, string>): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  window.history.replaceState(null, '', url);
}

type Props = PanelActions & {
  id: number;
  wanted: string | null;
  known?: { card: CardSummary; sku?: SkuSummary | undefined } | undefined; // 列表里已有的内容
};

// 取一张卡的数据。没到之前先显示列表里已有的
export function CardLoader({ id, known, ...panel }: Props) {
  const t = useTranslations('card');
  const { data, error, loading, reload } = useApi<CardDetail>(cardPath(id));
  const remembered = known ?? recallCard(id);
  const card = data?.card ?? remembered?.card;
  useTitle(panel.layout === 'page' ? card : undefined);

  if (error?.code === 'not_found') return <Empty title={t('notFound')} role="alert" />;
  if (!card) return error ? <LoadError error={error} retrying={loading} onRetry={reload} /> : <Skeleton />;
  return (
    <CardPanel {...panel} card={card} data={data} sku={remembered?.sku}>
      {!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
    </CardPanel>
  );
}

// 页面是静态的，标题里的卡号只能在这里补上
function useTitle(card: CardSummary | undefined): void {
  const app = useTranslations('app')('name');
  const version = useVersionText();
  const name = useLocalName();
  const heading = card && `${printedNo(card.cardNo) ?? name(card).text} ${version(card)} | ${app}`;
  useEffect(() => {
    if (heading) document.title = heading;
  }, [heading]);
}

function Skeleton() {
  const t = useTranslations();
  return (
    <div className="mx-auto max-w-5xl pt-1 md:pt-8">
      <span className="sr-only">{t('loading')}</span>
      <div className="big mx-auto md:mx-0">
        <div className="case">
          <div className="h-8" />
          <div className="face skeleton" />
        </div>
      </div>
    </div>
  );
}
