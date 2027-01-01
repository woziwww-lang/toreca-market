'use client';

import type { WatchItem } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useApi } from '@/lib/client/use-api.ts';
import { CardLabel, LabelSkeleton, PriceTag, yen } from './card-label.tsx';
import { LoadError } from './load-error.tsx';

const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

export function WatchList() {
  const t = useTranslations('watch');
  const tl = useTranslations();
  const state = useApi<{ items: WatchItem[] }>('/api/v1/watches');

  return (
    <section aria-labelledby="watch-title" aria-busy={state.status === 'loading'}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="watch-title" className="text-[18px] font-bold">
          {t('title')}
        </h2>
        {state.status === 'ok' && state.data.items.length > 0 && (
          <p className="text-[14px] text-quiet">{t('count', { count: state.data.items.length })}</p>
        )}
      </div>
      {state.status === 'loading' && (
        <div className={GRID}>
          <span className="sr-only">{tl('loading')}</span>
          {Array.from({ length: 6 }, (_, i) => (
            <LabelSkeleton key={i} />
          ))}
        </div>
      )}
      {state.status === 'error' && <LoadError error={state.error} onRetry={state.reload} />}
      {state.status === 'ok' &&
        (state.data.items.length === 0 ? (
          <p className="text-quiet">{t('empty')}</p>
        ) : (
          <ul className={GRID}>
            {state.data.items.map((w) => (
              <li key={w.watchId}>
                <CardLabel card={w.card} grade={{ grader: w.grader, text: w.gradeLabel.replace(`${w.grader} `, '') }}>
                  <Price item={w} />
                </CardLabel>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function Price({ item }: { item: WatchItem }) {
  const t = useTranslations('watch');
  if (item.soldMedian90d === null || item.soldCount90d < 3) return <p className="text-quiet">{t('noSales')}</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-quiet">{t('median')}</span>
      <PriceTag>{yen(item.soldMedian90d)}</PriceTag>
      <span className="text-quiet">{t('sales', { count: item.soldCount90d })}</span>
    </p>
  );
}
