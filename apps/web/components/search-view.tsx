'use client';

import type { CardHit, CardSummary, SkuStat } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useApi } from '@/lib/client/use-api.ts';
import { CardLabel, LabelSkeleton } from './card-label.tsx';
import { LoadError } from './load-error.tsx';
import { SearchForm } from './search-form.tsx';

type Hit = CardHit & { skus: Array<SkuStat & { wanted: boolean }> };
const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

// 阶段 2 只认卡。选版本、去平台看、平台结果在阶段 3 接上。
export function SearchView() {
  const t = useTranslations('search');
  const tl = useTranslations();
  const q = (useSearchParams().get('q') ?? '').trim();
  const valid = [...q].length >= 2;
  const state = useApi<{ cards: Hit[] }>(valid ? `/api/v1/search?q=${encodeURIComponent(q)}` : null);

  return (
    <>
      <div className="max-w-2xl py-5">
        <SearchForm initial={q} />
      </div>
      {valid && (
        <section aria-labelledby="result-title" aria-busy={state.status === 'loading'}>
          <h1 id="result-title" className="text-[18px] font-bold [overflow-wrap:anywhere]">
            {t('resultTitle', { query: q })}
          </h1>
          <div aria-live="polite" className="mb-4 text-quiet">
            {state.status === 'loading' && tl('loading')}
            {state.status === 'ok' && (
              <>
                <p>{t('resultCount', { count: state.data.cards.length })}</p>
                {state.data.cards.length > 1 && <p>{t('chooseVersion')}</p>}
              </>
            )}
          </div>
          {state.status === 'loading' && (
            <div className={GRID}>
              <LabelSkeleton />
              <LabelSkeleton />
            </div>
          )}
          {state.status === 'error' && <LoadError error={state.error} onRetry={state.reload} />}
          {state.status === 'ok' && state.data.cards.length === 0 && <p className="max-w-2xl">{t('emptyHint')}</p>}
          {state.status === 'ok' && state.data.cards.length > 0 && (
            <ul className={GRID}>
              {state.data.cards.map((c) => {
                const sku = c.skus.find((s) => s.wanted);
                return (
                  <li key={c.card_id}>
                    <CardLabel card={summary(c)} grade={sku && { grader: sku.grader, text: String(sku.grade ?? '') }} wanted={Boolean(sku)} />
                  </li>
                );
              })}
            </ul>
          )}
          {state.status === 'ok' && <p className="mt-6 text-[14px] text-quiet">{t('platformSoon')}</p>}
        </section>
      )}
    </>
  );
}

// 旧查询返回的是旧字段，阶段 3 重写查询之后去掉这层转换
function summary(c: CardHit): CardSummary {
  return {
    cardId: c.card_id,
    cardNo: c.card_no,
    nameJa: c.name_ja,
    nameZh: c.name_zh,
    nameEn: null,
    rarity: c.rarity,
    isParallel: c.variant === 'PARALLEL',
    finish: c.variant === 'FOIL' ? 'FOIL' : null,
    signatureKind: c.variant === 'FOIL_SIGNATURE' ? 'FOIL_STAMPED' : c.variant === 'AUTOGRAPH' ? 'AUTOGRAPH' : null,
    distribution: c.variant === 'TOP_PRIZE' || c.variant === 'TWO_LOSS_AWARD' ? c.variant : 'PACK',
  };
}
