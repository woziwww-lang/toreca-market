'use client';

import { useTranslations } from 'next-intl';
import type { PlatformLink } from '@/lib/platforms.ts';
import { OutIcon } from './icons.tsx';

// 点开是各平台自己的搜索页
export function PlatformList({ links }: { links: PlatformLink[] }) {
  const t = useTranslations('card');
  return (
    <ul className="divide-y divide-line border-y border-line">
      {links.map((p) => (
        <li key={p.name} className="flex min-h-14 items-center gap-2">
          <span lang="ja" className="flex-1 font-bold">
            {p.name}
          </span>
          {p.sold && <Out href={p.sold} label={t('sold')} name={`${p.name} ${t('sold')}`} />}
          <Out href={p.onSale} label={t('onSale')} name={`${p.name} ${t('onSale')}`} />
        </li>
      ))}
    </ul>
  );
}

function Out({ href, label, name }: { href: string; label: string; name: string }) {
  const t = useTranslations('card');
  return (
    <a href={href} target="_blank" rel="noreferrer" aria-label={`${name}（${t('opens')}）`} className="chip gap-1! rounded-lg! pr-2.5! pl-3.5!">
      {label}
      <OutIcon width="18" height="18" className="text-quiet" />
    </a>
  );
}
