'use client';

import type { WatchItem } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useApi } from '@/lib/client/store.ts';
import { skuKey, useGradeText } from '@/lib/client/grade.ts';
import { CardTile, GRID, TileSkeleton } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { LoadError } from './load-error.tsx';
import { Price } from './price.tsx';

export function WatchList() {
  const t = useTranslations('watch');
  const tl = useTranslations();
  const gradeText = useGradeText();
  const { data, error, loading, reload } = useApi<{ items: WatchItem[] }>('/api/v1/watches');
  const items = data?.items;
  const anySales = items?.some((w) => w.soldCount90d > 0) ?? true;

  return (
    <section aria-labelledby="watch-title" aria-busy={loading}>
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
      {!items && !error && (
        <div className={GRID}>
          <span className="sr-only">{tl('loading')}</span>
          {Array.from({ length: 6 }, (_, i) => (
            <TileSkeleton key={i} />
          ))}
        </div>
      )}
      {!items && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
      {items?.length === 0 && (
        <Empty title={t('emptyTitle')}>
          <p>{t('emptyHint')}</p>
        </Empty>
      )}
      {items && items.length > 0 && (
        <ul className={GRID}>
          {items.map((w, i) => (
            <li key={w.watchId}>
              <CardTile card={w.card} grade={{ key: skuKey(w), label: gradeText(w) }} eager={i < 4}>
                <Price median={w.soldMedian90d} count={w.soldCount90d} quietWhenNone={!anySales} />
              </CardTile>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
