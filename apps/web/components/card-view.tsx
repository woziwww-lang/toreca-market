'use client';

import type { CardDetail, CardSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { cardPath, recallCard } from '@/lib/client/cards.ts';
import { useApi } from '@/lib/client/store.ts';
import { printedNo } from '@/lib/format.ts';
import { CardPanel } from './card-panel.tsx';
import { useLocalName, useVersionText } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { LoadError } from './load-error.tsx';

// 单卡页：网址 /card?id=7&g=PSA-10 决定看哪张、哪个等级
export function CardView() {
  const t = useTranslations('card');
  const params = useSearchParams();
  const raw = params.get('id') ?? '';
  const id = /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null;
  const { data, error, loading, reload } = useApi<CardDetail>(id === null ? null : cardPath(id));
  const card = data?.card ?? (id === null ? undefined : recallCard(id)?.card);
  useTitle(card);

  if (id === null || error?.code === 'not_found') return <Empty title={t('notFound')} role="alert" />;
  if (!card) return error ? <LoadError error={error} retrying={loading} onRetry={reload} /> : <Skeleton />;
  return (
    <CardPanel card={card} data={data} wanted={params.get('g')} onGrade={keepGrade}>
      {!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
    </CardPanel>
  );
}

function keepGrade(key: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set('g', key);
  window.history.replaceState(null, '', url);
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
    <div className="mx-auto w-50 pt-1 md:mx-0 md:w-75 md:pt-8">
      <span className="sr-only">{t('loading')}</span>
      <div className="case">
        <div className="h-8" />
        <div className="face skeleton" />
      </div>
    </div>
  );
}
