'use client';

import type { CardDetail, CardSummary, SkuSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, ViewTransition } from 'react';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { recallCard, rememberCard } from '@/lib/client/cards.ts';
import { skuKey, useGradeText } from '@/lib/client/grade.ts';
import { useApi } from '@/lib/client/store.ts';
import { printedNo } from '@/lib/format.ts';
import { mercariUrl, platformLinks, searchKeyword } from '@/lib/platforms.ts';
import type { KeywordMode } from '@/lib/platforms.ts';
import { BigCard } from './big-card.tsx';
import { Button } from './button.tsx';
import { CardFace } from './card-face.tsx';
import { cardHref, transitionName, useLocalName, useVersionText } from './card-tile.tsx';
import { Empty } from './empty.tsx';
import { CheckIcon, HeartIcon, OutIcon } from './icons.tsx';
import { LoadError } from './load-error.tsx';
import { PlatformList } from './platform-list.tsx';
import { Price } from './price.tsx';
import { WatchButton } from './watch-button.tsx';

export function CardView() {
  const t = useTranslations('card');
  const params = useSearchParams();
  const raw = params.get('id') ?? '';
  const id = /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null;
  const wanted = params.get('g');
  const { data, error, loading, reload } = useApi<CardDetail>(id === null ? null : `/api/v1/cards/${id}`);
  const card = data?.card ?? (id === null ? undefined : recallCard(id));

  if (id === null || error?.code === 'not_found') return <Empty title={t('notFound')} role="alert" />;
  if (!card) return error ? <LoadError error={error} retrying={loading} onRetry={reload} /> : <Skeleton />;
  return <Detail key={id} card={card} data={data} wanted={wanted}>{!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}</Detail>;
}

function Detail({ card, data, wanted, children }: { card: CardSummary; data: CardDetail | undefined; wanted: string | null; children: ReactNode }) {
  const t = useTranslations('card');
  const gradeText = useGradeText();
  const version = useVersionText();
  const localName = useLocalName();
  const [openedAs] = useState(wanted); // 从列表放大过来的动画认这个名字，之后换等级不变
  const skus = data?.skus ?? [];
  const sku = skus.find((s) => skuKey(s) === wanted) ?? skus.find((s) => s.watchId !== null) ?? skus[0];
  const gradeLabel = sku ? gradeText(sku) : wanted ? wanted.replace('-', ' ') : '';
  const no = printedNo(card.cardNo);
  const name = localName(card);

  // 页面是静态的，标题里的卡号只能在这里补上
  const ta = useTranslations('app');
  const heading = `${no ?? name.text} ${version(card)} | ${ta('name')}`;
  useEffect(() => {
    document.title = heading;
  }, [heading]);

  const [mode, setMode] = useState<KeywordMode>('name');
  const keyword = searchKeyword(card, sku ?? null, mode);

  function choose(s: SkuSummary) {
    const url = new URL(window.location.href);
    url.searchParams.set('g', skuKey(s));
    window.history.replaceState(null, '', url);
  }

  return (
    <article className="max-w-5xl pt-1 md:grid md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:gap-14 md:pt-8">
      <div className="mx-auto w-50 md:w-full">
        <ViewTransition name={transitionName(card.cardId, openedAs ?? '')} share="card" default="none">
          <div>
            <BigCard card={card} label={gradeLabel} />
          </div>
        </ViewTransition>
        {card.image && <p className="mt-2 text-center text-[12px] text-quiet">{card.image.borrowedFrom ? t('borrowedNote', { no: card.image.borrowedFrom }) : t('imageCredit')}</p>}
      </div>

      <div className="mt-4 grid min-w-0 gap-8 md:mt-0">
        <header>
          {no && <p className="num text-[30px] leading-none font-bold">{no}</p>}
          <h1 className="mt-2 text-[19px] font-bold" lang="ja">
            {card.nameJa}
          </h1>
          <p className="mt-1">
            <b>{version(card)}</b>
            {!name.ja && <span className="ml-3 text-quiet">{name.text}</span>}
          </p>
          {data?.product && (
            <p className="text-[14px] text-quiet">
              {t('product')} <span lang="ja">{data.product}</span>
            </p>
          )}
        </header>

        {children}

        {skus.length > 0 && (
          <section aria-labelledby="grade-title">
            <h2 id="grade-title" className="title mb-3 text-[22px]">
              {t('grades')}
            </h2>
            <div role="radiogroup" aria-labelledby="grade-title" className="flex flex-wrap gap-2">
              {skus.map((s) => (
                <label key={s.skuId} className="chip relative">
                  <input type="radio" name="grade" className="sr-only" checked={s === sku} onChange={() => choose(s)} />
                  {s === sku && <CheckIcon width="17" height="17" />}
                  {gradeText(s)}
                  {s.watchId !== null && (
                    <>
                      <HeartIcon width="17" height="17" solid />
                      <span className="sr-only">{t('watched')}</span>
                    </>
                  )}
                </label>
              ))}
            </div>
            <div className="mt-3">{sku && <Price median={sku.soldMedian90d} count={sku.soldCount90d} />}</div>
          </section>
        )}

        {/* 手机上固定在底部，电脑上就在这里 */}
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2.5 border-t border-line bg-ground px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:static sm:border-0 sm:p-0">
          <WatchButton cardId={card.cardId} sku={sku} className="flex-1 px-2! sm:flex-none sm:px-6!" />
          <a href={mercariUrl(keyword)} target="_blank" rel="noreferrer" className="btn btn-primary key flex-1 px-2! sm:flex-none sm:px-6!">
            {t('mercari')}
            <OutIcon width="19" height="19" className="shrink-0" />
            <span className="sr-only">{t('opens')}</span>
          </a>
        </div>

        {data && data.siblings.length > 0 && <Versions card={card} siblings={data.siblings} grade={sku ? skuKey(sku) : undefined} />}

        <section aria-labelledby="find-title">
          <h2 id="find-title" className="title mb-3 text-[22px]">
            {t('find')}
          </h2>
          {no && (
            <div role="radiogroup" aria-label={t('keyword')} className="seg mb-2.5 max-w-xs">
              {(['name', 'number'] as const).map((m) => (
                <label key={m}>
                  <input type="radio" name="keyword" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                  {t(m === 'name' ? 'byName' : 'byNumber')}
                </label>
              ))}
            </div>
          )}
          <Keyword text={keyword} />
          <div className="mt-4">
            <PlatformList links={platformLinks(keyword)} />
          </div>
        </section>
      </div>
    </article>
  );
}

// 同一角色的其他卡、同卡号的其他版本，横排在一起比。当前这张也在里面，带墨色粗框和 ✓
function Versions({ card, siblings, grade }: { card: CardSummary; siblings: CardSummary[]; grade: string | undefined }) {
  const t = useTranslations('card');
  const version = useVersionText();
  const all = [card, ...siblings].sort((a, b) => a.cardNo.localeCompare(b.cardNo) || Number(a.isParallel) - Number(b.isParallel));
  return (
    <section aria-labelledby="version-title" className="min-w-0">
      <h2 id="version-title" className="title text-[22px]">
        {t('versions')}
      </h2>
      <ul className="-mx-4 flex gap-3.5 overflow-x-auto px-4 pt-3 pb-2 sm:-mx-1 sm:px-1">
        {all.map((c) => {
          const current = c.cardId === card.cardId;
          const body = (
            <>
              <div className={`case relative px-1! pt-1! pb-1! ${current ? '' : 'key mb-[3px]'}`} data-current={current}>
                <CardFace card={c} size="thumb" />
                {current && (
                  <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink text-on-ink">
                    <CheckIcon width="15" height="15" />
                  </span>
                )}
              </div>
              <p className="num mt-2 text-[15px] leading-tight font-bold">{printedNo(c.cardNo)}</p>
              <p className="text-[13px] leading-snug">{version(c)}</p>
              {current && <span className="sr-only">{t('current')}</span>}
            </>
          );
          return (
            <li key={c.cardId} className="w-24 shrink-0">
              {current ? (
                <div aria-current="true">{body}</div>
              ) : (
                <Link href={cardHref(c.cardId, grade)} replace className="tile block" onClick={() => rememberCard(c)}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Keyword({ text }: { text: string }) {
  const t = useTranslations('card');
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return; // 浏览器不让写剪贴板：文字就在旁边，可以长按选中
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex items-center gap-2.5">
      <p lang="ja" className="min-w-0 flex-1 rounded-[9px] bg-panel px-3.5 py-2.5 font-bold [overflow-wrap:anywhere] select-all">
        {text}
      </p>
      <Button variant="plain" state={copied ? 'done' : 'idle'} className="min-w-26 px-3!" onClick={copy}>
        {t(copied ? 'copied' : 'copy')}
      </Button>
    </div>
  );
}

function Skeleton() {
  const tl = useTranslations();
  return (
    <div className="mx-auto w-50 pt-1 md:mx-0">
      <span className="sr-only">{tl('loading')}</span>
      <div className="case">
        <div className="h-8" />
        <div className="face skeleton" />
      </div>
    </div>
  );
}
