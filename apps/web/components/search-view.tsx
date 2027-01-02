'use client';

import type { CharacterEntry, SearchResult } from '@toreca/search';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/navigation.ts';
import { skuKey, useGradeText } from '@/lib/client/grade.ts';
import { addRecent, clearRecent, removeRecent, useRecent } from '@/lib/client/recent.ts';
import { useApi } from '@/lib/client/store.ts';
import { platformLinks } from '@/lib/platforms.ts';
import { CardTile, GRID, TileSkeleton } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { CloseIcon } from './icons.tsx';
import { LoadError } from './load-error.tsx';
import { PlatformList } from './platform-list.tsx';
import { cleanQuery, isSearchable } from './search-box.tsx';

const searchHref = (q: string) => `/search?q=${encodeURIComponent(q)}`;

export function SearchView() {
  const q = cleanQuery(useSearchParams().get('q') ?? '');
  return isSearchable(q) ? <Results q={q} /> : <Start />;
}

// 还没输入：最近搜过的词、按角色找
function Start() {
  const t = useTranslations('search');
  const locale = useLocale();
  const recent = useRecent();
  const { data, error, loading, reload } = useApi<{ items: CharacterEntry[] }>('/api/v1/characters');

  return (
    <div className="grid gap-9 pt-4 sm:pt-8 lg:grid-cols-2 lg:gap-14">
      <h1 className="sr-only">{t('title')}</h1>
      {recent.length > 0 && (
        <section aria-labelledby="recent-title" className="min-w-0">
          <div className="flex items-center justify-between">
            <h2 id="recent-title" className="title text-[22px]">
              {t('recent')}
            </h2>
            <button type="button" className="min-h-11 rounded-lg px-3 text-quiet underline underline-offset-4 active:bg-press" onClick={clearRecent}>
              {t('clearRecent')}
            </button>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {recent.map((q) => (
              <li key={q} className="flex items-center">
                <Link href={searchHref(q)} className="row-link min-w-0 flex-1 px-1">
                  <span className="truncate">{q}</span>
                </Link>
                <button type="button" className="icon-btn text-quiet" aria-label={t('removeRecent', { query: q })} onClick={() => removeRecent(q)}>
                  <CloseIcon width="18" height="18" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="character-title" aria-busy={loading} className="min-w-0">
        <h2 id="character-title" className="title mb-2 flex min-h-11 items-center text-[22px]">
          {t('byCharacter')}
        </h2>
        {!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
        {!data && !error && <div className="skeleton h-48" />}
        {data && (
          <ul className="divide-y divide-line border-y border-line">
            {data.items.map((c) => {
              const local = locale === 'zh' ? c.nameZh : locale === 'en' ? c.nameEn : null;
              return (
                <li key={c.nameJa}>
                  <Link href={searchHref(c.nameJa)} className="row-link px-1">
                    <span className="min-w-0 flex-1 truncate">
                      <b lang="ja">{c.nameJa}</b>
                      {local && <span className="ml-2.5 text-quiet">{local}</span>}
                    </span>
                    <span className="shrink-0 text-quiet">{t('cards', { count: c.cards })}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Results({ q }: { q: string }) {
  const t = useTranslations('search');
  const tl = useTranslations();
  const gradeText = useGradeText();
  const { data, error, loading, stale, reload } = useApi<SearchResult>(`/api/v1/search?q=${encodeURIComponent(q)}`, { keep: true });
  const grade = data?.grade ? { key: skuKey(data.grade), label: gradeText(data.grade) } : undefined;

  const none = data !== undefined && !stale && data.cards.length === 0;

  return (
    <section aria-labelledby="result-title" aria-busy={loading}>
      <div aria-live="polite" className={none ? 'sr-only' : 'mt-3 mb-4 min-h-12 sm:mt-8'}>
        <h1 id="result-title" className="text-[18px] font-bold">
          {data && !stale ? t('resultCount', { count: data.cards.length }) : tl('loading')}
        </h1>
        {data && !stale && data.cards.length > 1 && <p className="text-quiet">{t('chooseVersion')}</p>}
      </div>
      {!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
      {!data && !error && (
        <div className={GRID}>
          <TileSkeleton />
          <TileSkeleton />
        </div>
      )}
      {data && data.cards.length > 0 && (
        <ul className={`${GRID} transition-opacity ${stale ? 'opacity-50' : ''}`}>
          {data.cards.map((c, i) => (
            <li key={c.cardId}>
              <CardTile card={c} grade={grade} eager={i < 4} onOpen={() => addRecent(q)} />
            </li>
          ))}
        </ul>
      )}
      {none && (
        <div className="max-w-xl sm:pt-4">
          <Empty title={t('emptyTitle', { query: q })}>
            <p>{t('emptyHint')}</p>
          </Empty>
          <PlatformList links={platformLinks(q)} />
        </div>
      )}
    </section>
  );
}
