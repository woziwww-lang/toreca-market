'use client';

import type { CardDetail, CardSummary, SkuSummary } from '@toreca/search';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, ViewTransition } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { cardPath, openedFromApp, rememberCard } from '@/lib/client/cards.ts';
import { skuKey, useGradeText } from '@/lib/client/grade.ts';
import { prefetch } from '@/lib/client/store.ts';
import { printedNo } from '@/lib/format.ts';
import { mercariUrl, searchKeyword } from '@/lib/platforms.ts';
import type { KeywordMode } from '@/lib/platforms.ts';
import { BigCard } from './big-card.tsx';
import { Button } from './button.tsx';
import { CardFace } from './card-face.tsx';
import { cardHref, transitionName, useLocalName, useVersionText } from './card-tile.tsx';
import { CheckIcon, HeartIcon, OutIcon } from './icons.tsx';
import { PlatformList } from './platform-list.tsx';
import { MIN_SALES, Price } from './price.tsx';
import { WatchButton } from './watch-button.tsx';

export type PanelActions = {
  layout: 'page' | 'pane'; // 单独一页；电脑上列表右边的那一栏
  wanted: string | null; // 网址里的等级
  turn: number; // 换版本时大卡从哪一边翻过来：1 右，-1 左，0 不翻
  onGrade: (key: string) => void;
  onVersion: (card: CardSummary, grade: string | undefined, turn: number, e: MouseEvent) => void;
};

type Props = PanelActions & {
  card: CardSummary;
  data: CardDetail | undefined; // 没到时先用列表带过来的内容，没有的部分按同样大小留好位置
  sku: SkuSummary | undefined; // 列表带过来的那个等级
  children?: ReactNode; // 出错提示
};

const LAYOUT = {
  page: { article: 'mx-auto max-w-5xl pt-1 md:grid md:grid-cols-[auto_minmax(0,1fr)] md:gap-x-14 md:pt-8', rest: 'md:mt-0', header: 'md:order-first' },
  pane: { article: 'pane xl:grid xl:grid-cols-[auto_minmax(0,1fr)] xl:gap-x-8 min-[90rem]:gap-x-10', rest: 'xl:mt-0', header: 'xl:order-first' },
} as const;

// 一张卡的全部内容。换版本时这个组件不重建，只换里面的卡，所以页面不会跳
export function CardPanel({ layout, card, data, sku: listed, wanted, turn, onGrade, onVersion, children }: Props) {
  const t = useTranslations('card');
  const gradeText = useGradeText();
  const version = useVersionText();
  const localName = useLocalName();
  const [openedAs] = useState(wanted); // 从列表放大过来的动画认这个名字，之后换等级不变

  const skus = data?.skus ?? (listed && skuKey(listed) === wanted ? [listed] : []);
  const sku = skus.find((s) => skuKey(s) === wanted) ?? skus.find((s) => s.watchId !== null) ?? skus[0];
  const gradeLabel = sku ? gradeText(sku) : wanted ? wanted.replace('-', ' ') : '';
  const no = printedNo(card.cardNo);
  const name = localName(card);

  const [mode, setMode] = useState<KeywordMode>('name');
  const keyword = searchKeyword(card, sku ?? null, mode);
  const css = LAYOUT[layout];

  // 从列表点进来时把焦点放到卡名上：读屏会念出是哪张卡，按 Tab 从这里接着走
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (layout === 'page' && openedFromApp()) title.current?.focus({ preventScroll: true });
  }, [layout]);

  const big = (
    <div data-hero={`${card.cardId}:${sku ? skuKey(sku) : ''}`}>
      <div key={card.cardId} className="turn" data-turn={turn}>
        <BigCard card={card} label={gradeLabel} />
      </div>
    </div>
  );

  return (
    <article className={css.article}>
      <div className="big mx-auto">
        {/* 右边那一栏不做放大动画：同一张卡在列表里也有，名字会重复 */}
        {layout === 'pane' ? (
          big
        ) : (
          <ViewTransition name={transitionName(card.cardId, openedAs ?? '')} share="card" default="none">
            {big}
          </ViewTransition>
        )}
      </div>

      <div className={`fade-in mt-2 grid min-w-0 grid-cols-1 content-start gap-4 sm:gap-5 ${css.rest}`}>
        {card.siblingCount > 0 && <Versions card={card} siblings={data?.siblings} grade={sku ? skuKey(sku) : undefined} onVersion={onVersion} />}

        <header className={css.header}>
          <p className="flex flex-wrap items-baseline gap-x-3 font-bold">
            {no && <span className="num text-[28px] leading-none">{no}</span>}
            {version(card)}
          </p>
          <h1 ref={title} tabIndex={-1} className="mt-1.5 text-[17px] leading-snug font-bold outline-none sm:text-[19px]" lang="ja">
            {card.nameJa}
          </h1>
          {!name.ja && <p className="text-quiet">{name.text}</p>}
        </header>

        {children}
        {!children && <Grades skus={skus} sku={sku} loading={!data} onGrade={onGrade} />}

        {/* 手机上固定在底部，电脑上就在这里 */}
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2.5 border-t border-line bg-ground px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:static sm:border-0 sm:p-0">
          <WatchButton key={card.cardId} cardId={card.cardId} sku={sku} ready={Boolean(data)} className="flex-1 px-2! sm:max-w-52" />
          <a href={mercariUrl(keyword)} target="_blank" rel="noreferrer" className="btn btn-primary key flex-1 px-2! sm:max-w-52">
            {t('mercari')}
            <OutIcon width="19" height="19" className="shrink-0" />
            <span className="sr-only">{t('opens')}</span>
          </a>
        </div>

        <section aria-labelledby="find-title">
          <PlatformList
            keyword={keyword}
            heading={
              <h2 id="find-title" className="title text-[22px]">
                {t('find')}
              </h2>
            }
          >
            <div className="mb-3 grid gap-2.5">
              {no && (
                <div role="radiogroup" aria-label={t('keyword')} className="seg">
                  {(['name', 'number'] as const).map((m) => (
                    <label key={m}>
                      <input type="radio" name="keyword" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                      {t(m === 'name' ? 'byName' : 'byNumber')}
                    </label>
                  ))}
                </div>
              )}
              <Keyword text={keyword} />
            </div>
          </PlatformList>
        </section>

        <div className="text-[13px] text-quiet">
          {data?.product && (
            <p>
              {t('product')} <span lang="ja">{data.product}</span>
            </p>
          )}
          {card.image && <p>{card.image.borrowedFrom ? t('borrowedNote', { no: card.image.borrowedFrom }) : t('imageCredit')}</p>}
        </div>
      </div>
    </article>
  );
}

// 等级。✓ 和爱心的位置一直留着，选中、关注时标签的宽度都不变
function Grades({ skus, sku, loading, onGrade }: { skus: SkuSummary[]; sku: SkuSummary | undefined; loading: boolean; onGrade: (key: string) => void }) {
  const t = useTranslations('card');
  const gradeText = useGradeText();
  if (!loading && skus.length === 0) return null;
  const tallPrice = skus.some((s) => s.soldCount90d >= MIN_SALES); // 有一种等级有中位数，就按它的高度留，换等级时下面不动
  return (
    <section aria-labelledby="grade-title" aria-busy={loading}>
      <h2 id="grade-title" className="sr-only">
        {t('grades')}
      </h2>
      <div role="radiogroup" aria-labelledby="grade-title" className="flex min-h-11 flex-wrap gap-2">
        {skus.map((s) => (
          <label key={s.skuId} className="chip px-2.5!">
            <input type="radio" name="grade" className="sr-only" checked={s === sku} onChange={() => onGrade(skuKey(s))} />
            <CheckIcon width="17" height="17" className={s === sku ? '' : 'invisible'} />
            <span className="steady" data-text={gradeText(s)}>
              {gradeText(s)}
            </span>
            <HeartIcon width="17" height="17" solid className={s.watchId === null ? 'invisible' : ''} />
            {s.watchId !== null && <span className="sr-only">{t('watched')}</span>}
          </label>
        ))}
        {loading && skus.length === 0 && <span className="skeleton h-11 w-32 rounded-[22px]!" />}
      </div>
      <div className={`mt-2 ${tallPrice ? 'min-h-13' : 'min-h-6'}`}>{sku && <Price median={sku.soldMedian90d} count={sku.soldCount90d} />}</div>
    </section>
  );
}

// 同一角色的其他卡、同卡号的其他版本，横排在大卡下面对照着选。当前这张也在里面，带墨色粗框和 ✓
function Versions({ card, siblings, grade, onVersion }: { card: CardSummary; siblings: CardSummary[] | undefined; grade: string | undefined; onVersion: PanelActions['onVersion'] }) {
  const t = useTranslations('card');
  const version = useVersionText();
  const row = useRef<HTMLUListElement>(null);

  // 换到另一张时，它自己的名单还没取到，先继续用上一张的名单：里面本来就有它
  const [kept, setKept] = useState<CardSummary[]>([]);
  const fresh = siblings && [card, ...siblings].sort((a, b) => a.cardNo.localeCompare(b.cardNo) || Number(a.isParallel) - Number(b.isParallel));
  const freshKey = fresh?.map((c) => c.cardId).join();
  if (fresh && freshKey !== kept.map((c) => c.cardId).join()) setKept(fresh);
  const all = fresh ?? (kept.some((c) => c.cardId === card.cardId) ? kept : [card]);
  const missing = Math.max(0, card.siblingCount + 1 - all.length);
  const at = all.findIndex((c) => c.cardId === card.cardId);

  // 名单很长时，把当前这张滚到看得见的地方。只动这一排，不动页面
  useEffect(() => {
    const el = row.current;
    const current = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && current) el.scrollLeft = current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2;
  }, [freshKey]);

  return (
    <section aria-labelledby="version-title" className="min-w-0">
      <h2 id="version-title" className="sr-only">
        {t('versions')}
      </h2>
      <ul ref={row} className="relative -mx-4 flex gap-3 overflow-x-auto px-4 pt-3 pb-2 sm:-mx-2 sm:px-2">
        {all.map((c, i) => {
          const current = i === at;
          const body = (
            <>
              <div className={`case relative mb-[3px] p-1! ${current ? '' : 'key'}`} data-current={current}>
                <CardFace card={c} size="thumb" />
                {current && (
                  <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink text-on-ink">
                    <CheckIcon width="15" height="15" />
                  </span>
                )}
              </div>
              <p className="num mt-1.5 text-[14px] leading-tight font-bold whitespace-nowrap">{printedNo(c.cardNo)}</p>
              <p className="truncate text-[13px] leading-snug">{version(c)}</p>
              {current && <span className="sr-only">{t('current')}</span>}
            </>
          );
          const ready = () => void prefetch(cardPath(c.cardId));
          return (
            <li key={c.cardId} className="w-19 shrink-0">
              {current ? (
                <div aria-current="true">{body}</div>
              ) : (
                <Link
                  href={cardHref(c.cardId, grade)}
                  replace
                  scroll={false}
                  className="tile block"
                  onPointerEnter={ready}
                  onPointerDown={ready}
                  onFocus={ready}
                  onClick={(e) => {
                    rememberCard(c);
                    onVersion(c, grade, i > at ? 1 : -1, e);
                  }}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
        {Array.from({ length: missing }, (_, i) => (
          <li key={`missing-${i}`} className="w-19 shrink-0" aria-hidden>
            <div className="case mb-[3px] p-1!">
              <div className="face skeleton" />
            </div>
          </li>
        ))}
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
