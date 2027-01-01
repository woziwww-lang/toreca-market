'use client';

import type { CardSummary } from '@toreca/search';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

type Props = {
  card: CardSummary;
  grade?: { grader: string; text: string } | undefined; // 不传就不显示等级框；grader 为 'RAW' 是裸卡
  wanted?: boolean;
  children?: ReactNode; // 下半部分：价格等
};

// 一张卡在一个等级下的标签。卡号和等级最大，因为买卡时最先核对的就是这两样。
export function CardLabel({ card, grade, wanted = false, children }: Props) {
  const t = useTranslations('card');
  const ts = useTranslations('search');
  const locale = useLocale();
  const local = locale === 'zh' ? card.nameZh : locale === 'en' ? card.nameEn : null;
  const versions = versionKeys(card);

  return (
    <article className="slab-label grid h-full grid-rows-[1fr_auto]">
      <div className="flex items-start gap-4 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="num text-[23px] leading-tight font-bold [overflow-wrap:anywhere]">{card.cardNo}</h3>
          <p lang="ja" className="mt-1 line-clamp-2 text-[14px] leading-normal">
            {card.nameJa}
          </p>
          {local && <p className="text-[14px] leading-normal text-quiet">{local}</p>}
          {(card.rarity || versions.length > 0) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-quiet">
              {card.rarity && <span className="num rounded-sm bg-tint px-1.5 py-px font-bold text-navy">{card.rarity}</span>}
              {versions.map((k) => (
                <span key={k}>{t(k)}</span>
              ))}
            </p>
          )}
        </div>
        {grade && (
        <div className="shrink-0">
          {grade.grader === 'RAW' ? (
            <p className="rounded-sm border border-dashed border-quiet px-2.5 py-1.5 text-[14px] text-quiet">{t('raw')}</p>
          ) : (
            <p className="num min-w-16 rounded-sm border-2 border-ink px-2 pt-1 pb-0.5 text-center leading-none">
              <span className="block text-[14px] font-bold">{grade.grader}</span>
              <span className="block text-[33px] font-bold">{grade.text}</span>
            </p>
          )}
          {wanted && (
            <>
              <div className="hologram mt-1" />
              <span className="sr-only">{ts('wanted')}</span>
            </>
          )}
        </div>
        )}
      </div>
      {children && <div className="mx-4 border-t border-line py-3 text-[14px]">{children}</div>}
    </article>
  );
}

type VersionKey = 'PARALLEL' | 'FOIL_STAMPED' | 'AUTOGRAPH' | 'FOIL' | 'TOP_PRIZE' | 'TWO_LOSS_AWARD';

export function versionKeys(card: Pick<CardSummary, 'isParallel' | 'finish' | 'signatureKind' | 'distribution'>): VersionKey[] {
  const keys: VersionKey[] = [];
  if (card.isParallel) keys.push('PARALLEL');
  if (card.signatureKind) keys.push(card.signatureKind);
  if (card.finish) keys.push(card.finish);
  if (card.distribution === 'TOP_PRIZE' || card.distribution === 'TWO_LOSS_AWARD') keys.push(card.distribution);
  return keys;
}

// 「¥98,000」：三种语言写法一致，半角
export function yen(n: number): string {
  return `¥${Math.round(n).toLocaleString('en-US')}`;
}

export function PriceTag({ children }: { children: ReactNode }) {
  return <span className="num inline-block bg-tag px-2 py-0.5 text-[19px] leading-snug font-bold text-on-tag">{children}</span>;
}

export function LabelSkeleton() {
  return (
    <div className="slab-label flex min-h-44 flex-col gap-3 p-4" aria-hidden>
      <div className="skeleton h-6 w-32" />
      <div className="skeleton h-4 w-48 max-w-full" />
      <div className="skeleton h-4 w-20" />
    </div>
  );
}
