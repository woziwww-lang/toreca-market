import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { LocaleSwitch } from './locale-switch.tsx';
import { TopNav } from './nav.tsx';

// 窄屏两行：第一行会滚走，第二行（搜索框）留在顶上。1024 以上合成一行。
export function TopBar({ start, children }: { start?: ReactNode; children?: ReactNode }) {
  const t = useTranslations('app');
  return (
    <header className={`z-20 bg-ground pt-[env(safe-area-inset-top)] ${children ? 'sticky -top-14 lg:top-0 lg:border-b lg:border-line' : ''}`}>
      <div className="mx-auto flex max-w-[128rem] flex-wrap items-center gap-x-4 px-4 sm:px-6 lg:min-h-18 lg:flex-nowrap">
        <div className="flex h-14 flex-1 items-center gap-1 lg:flex-none">
          {start}
          <Link href="/" className="title flex min-h-11 items-center rounded-lg text-[16px] whitespace-nowrap min-[360px]:text-[21px] active:opacity-60" aria-label={`${t('name')} ${t('home')}`}>
            {t('name')}
          </Link>
        </div>
        {children && <div className="order-last w-full pb-2.5 lg:order-none lg:w-auto lg:max-w-xl lg:flex-1 lg:py-2">{children}</div>}
        <div className="flex items-center gap-4 lg:ml-auto">
          <TopNav />
          <LocaleSwitch label={t('language')} />
        </div>
      </div>
    </header>
  );
}
