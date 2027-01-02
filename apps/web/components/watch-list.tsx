'use client';

import type { WatchItem } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { cardPath } from '@/lib/client/cards.ts';
import { prefetch, useApi } from '@/lib/client/store.ts';
import { skuKey, useGradeText } from '@/lib/client/grade.ts';
import { CardSplit } from './card-split.tsx';
import type { Entry } from './card-split.tsx';
import { GRID, TileSkeleton } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { LoadError } from './load-error.tsx';
import { Price } from './price.tsx';

const PREFETCH = 12; // 关注的卡最常被点开，空闲时先取好前面这些

export function WatchList() {
  const t = useTranslations('watch');
  const tl = useTranslations();
  const gradeText = useGradeText();
  const { data, error, loading, reload } = useApi<{ items: WatchItem[] }>('/api/v1/watches');
  const items = data?.items;
  const anySales = items?.some((w) => w.soldCount90d > 0) ?? true;

  useEffect(() => {
    if (!items) return;
    let stop = false;
    void (async () => {
      for (const id of new Set(items.slice(0, PREFETCH).map((w) => w.card.cardId))) {
        if (stop) return;
        await prefetch(cardPath(id)); // 一张一张来，不和用户点开的抢
      }
    })();
    return () => {
      stop = true;
    };
  }, [items]);

  const entries = items?.map((w): Entry => ({
    id: String(w.watchId),
    card: w.card,
    grade: { key: skuKey(w), label: gradeText(w) },
    sku: w,
    price: <Price median={w.soldMedian90d} count={w.soldCount90d} quietWhenNone={!anySales} />,
  }));

  return (
    <section aria-labelledby="watch-title" aria-busy={loading}>
      <CardSplit
        entries={entries}
        heading={
          <div className="mt-4 mb-4 flex flex-wrap items-baseline gap-x-3 sm:mt-8">
            <h1 id="watch-title" className="title text-[27px] sm:text-[32px]">
              {t('title')}
            </h1>
            {items && items.length > 0 && (
              <p className="text-quiet">
                {t('count', { count: items.length })}
                {/* 都没有成交时在这里说一次，不在每张卡下面重复 */}
                {!anySales && <span className="ml-3">{t('noSales')}</span>}
              </p>
            )}
          </div>
        }
      >
        {items ? (
          <Empty title={t('emptyTitle')}>
            <p>{t('emptyHint')}</p>
          </Empty>
        ) : error ? (
          <LoadError error={error} retrying={loading} onRetry={reload} />
        ) : (
          <div className={GRID}>
            <span className="sr-only">{tl('loading')}</span>
            {Array.from({ length: 6 }, (_, i) => (
              <TileSkeleton key={i} />
            ))}
          </div>
        )}
      </CardSplit>
    </section>
  );
}
