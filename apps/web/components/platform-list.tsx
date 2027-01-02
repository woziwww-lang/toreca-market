'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { platformLinks } from '@/lib/platforms.ts';
import { OutIcon } from './icons.tsx';

// 先选看在售还是成交，再点平台。点开是各平台自己的搜索页
export function PlatformList({ keyword, heading, children }: { keyword: string; heading?: ReactNode; children?: ReactNode }) {
  const t = useTranslations('card');
  const [sold, setSold] = useState(false);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {heading}
        <div role="radiogroup" aria-label={t('listing')} className="seg w-48 max-w-full">
          {[false, true].map((value) => (
            <label key={String(value)}>
              <input type="radio" name="listing" className="sr-only" checked={sold === value} onChange={() => setSold(value)} />
              {t(value ? 'sold' : 'onSale')}
            </label>
          ))}
        </div>
      </div>
      {children}
      <ul className="grid grid-cols-2 gap-2">
        {platformLinks(keyword).map((p) => {
          const href = sold ? p.sold : p.onSale;
          return (
            <li key={p.name}>
              {href ? (
                <a href={href} target="_blank" rel="noreferrer" aria-label={`${p.name} ${t(sold ? 'sold' : 'onSale')}（${t('opens')}）`} className="shop">
                  <span lang="ja">{p.name}</span>
                  <OutIcon width="18" height="18" className="shrink-0 text-quiet" />
                </a>
              ) : (
                <p className="shop" data-off="">
                  <span className="leading-tight">
                    <span lang="ja">{p.name}</span>
                    <span className="block text-[13px] font-normal">{t('noSold')}</span>
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
