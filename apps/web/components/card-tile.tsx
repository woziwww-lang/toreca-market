'use client';

import type { CardSummary, SkuSummary } from '@toreca/search';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, ViewTransition } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { cardPath, rememberCard } from '@/lib/client/cards.ts';
import { prefetch } from '@/lib/client/store.ts';
import { attachTilt } from '@/lib/client/tilt.ts';
import { CardFace } from './card-face.tsx';
import { epithet, printedNo, versionKeys } from '@/lib/format.ts';

export const GRID = 'grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] lg:gap-x-5 min-[120rem]:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]';

// 「SP 烫印签名」「平行版 ★」「普通版」
export function useVersionText(): (card: CardSummary) => string {
  const t = useTranslations('card');
  return (card) => [card.rarity, ...versionKeys(card).map((k) => t(k))].filter(Boolean).join(' ');
}

// 当前语言的卡名；没有译名就用日文
export function useLocalName(): (card: CardSummary) => { text: string; ja: boolean } {
  const locale = useLocale();
  return (card) => {
    const local = locale === 'zh' ? card.nameZh : locale === 'en' ? card.nameEn : null;
    return local ? { text: local, ja: false } : { text: card.characters[0] ?? card.nameJa, ja: true };
  };
}

export const cardHref = (cardId: number, grade?: string) => `/card?id=${cardId}${grade ? `&g=${encodeURIComponent(grade)}` : ''}`;
export const transitionName = (cardId: number, grade = '') => `card-${cardId}-${grade}`.replace(/[^\w-]/g, '_');

type Props = {
  card: CardSummary;
  grade?: { key: string; label: string } | undefined; // 印在壳的上沿；搜索时没写等级就不显示
  sku?: SkuSummary; // 知道的话带到单卡页，一打开就完整
  eager?: boolean;
  current?: boolean; // 电脑上右边正在看的那张
  onOpen?: (e: MouseEvent) => void;
  children?: ReactNode; // 价格
};

// 一张卡。图的下面固定三行：卡号、名字和版本、副标题。这三行是分清版本用的，不省略
export function CardTile({ card, grade, sku, eager = false, current = false, onOpen, children }: Props) {
  const version = useVersionText()(card);
  const name = useLocalName()(card);
  const sub = epithet(card.nameJa);
  const no = printedNo(card.cardNo);
  const lean = useLean();
  const ready = () => void prefetch(cardPath(card.cardId)); // 指针靠近、手指按下时就去取，松手时多半已经到了
  return (
    <Link
      href={cardHref(card.cardId, grade?.key)}
      className="tile block rounded-[10px]"
      aria-current={current ? 'true' : undefined}
      onPointerEnter={ready}
      onPointerDown={ready}
      onFocus={ready}
      onClick={(e) => {
        rememberCard(card, sku);
        onOpen?.(e);
      }}
    >
      <div ref={lean}>
        <div className="lean">
          <ViewTransition name={transitionName(card.cardId, grade?.key)} share="card" default="none">
            <div className="case key mb-[3px]" data-tile={`${card.cardId}:${grade?.key ?? ''}`} data-current={current}>
              <p className="num h-7 px-0.5 text-[15px] leading-7 font-bold">{grade?.label ?? '\u00a0'}</p>
              <CardFace card={card} eager={eager} />
            </div>
          </ViewTransition>
        </div>
      </div>
      <div className="mt-2 px-0.5 leading-snug">
        {no && <p className="num text-[18px] font-bold">{no}</p>}
        <p className="font-bold">
          <span lang={name.ja ? 'ja' : undefined}>{name.text}</span> <span className="font-normal">{version}</span>
        </p>
        {sub && (
          <p lang="ja" className="truncate text-[13px] text-quiet">
            {sub}
          </p>
        )}
        {children}
      </div>
    </Link>
  );
}

// 有鼠标时，指针移上去卡会朝指针歪一点。不发光，免得盖过价格；手机上没有
function useLean() {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = area.current?.firstElementChild;
    if (!area.current || !(card instanceof HTMLElement) || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    return attachTilt(area.current, card).detach;
  }, []);
  return area;
}

export function TileSkeleton() {
  return (
    <div aria-hidden>
      <div className="case">
        <div className="h-7" />
        <div className="face skeleton" />
      </div>
      <div className="skeleton mt-3.5 h-4 w-24" />
      <div className="skeleton mt-2 h-4 w-32 max-w-full" />
    </div>
  );
}
