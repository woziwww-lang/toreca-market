'use client';

import { useTranslations } from 'next-intl';
import { yen } from '@/lib/format.ts';

// 少于 3 笔不算中位数，但要说明白有几笔，不当成没有
export const MIN_SALES = 3;

// 黄色值札只写成交价，旁边一定写明是什么价、几笔
export function Price({ median, count, quietWhenNone = false }: { median: number | null; count: number; quietWhenNone?: boolean }) {
  const t = useTranslations('price');
  if (median !== null && count >= MIN_SALES) {
    return (
      <p className="mt-1.5">
        <span className="num inline-block rounded-[3px] bg-tag px-2 text-[20px] leading-snug font-bold text-on-tag">{yen(median)}</span>
        <span className="block text-[13px] text-quiet">
          {t('median')} {t('sales', { count })}
        </span>
      </p>
    );
  }
  if (count > 0) return <p className="mt-1 text-[13px] text-quiet">{t('few', { count })}</p>;
  return quietWhenNone ? null : <p className="text-quiet">{t('none')}</p>;
}
