'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation.ts';
import { useBrowsePath } from '@/lib/client/browse.ts';
import { HomeIcon, SearchIcon, SettingsIcon } from './icons.tsx';

const ITEMS = [
  { href: '/', key: 'home', Icon: HomeIcon },
  { href: '/search', key: 'search', Icon: SearchIcon },
  { href: '/settings', key: 'settings', Icon: SettingsIcon },
] as const;

// 手机：固定在底部。装成主屏幕应用之后没有浏览器的返回键，靠它走动
export function TabBar() {
  const t = useTranslations('app');
  const pathname = useBrowsePath();
  return (
    <nav aria-label={t('nav')} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-ground pb-[env(safe-area-inset-bottom)] sm:hidden">
      {ITEMS.map(({ href, key, Icon }) => {
        const on = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? 'page' : undefined}
            className="relative grid h-15 flex-1 place-content-center justify-items-center gap-0.5 text-[13px] leading-none text-quiet active:bg-press aria-[current]:font-bold aria-[current]:text-ink"
          >
            {on && <span className="absolute inset-x-6 -top-px h-1 rounded-b-[4px] bg-ink" />}
            <Icon solid={on} />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}

// 电脑：在页头里
export function TopNav() {
  const t = useTranslations('app');
  const pathname = useBrowsePath();
  return (
    <nav aria-label={t('nav')} className="hidden gap-1 sm:flex">
      {ITEMS.map(({ href, key }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
          className="grid min-h-11 place-items-center rounded-lg px-4 hover:bg-panel active:bg-press aria-[current]:bg-ink aria-[current]:font-bold aria-[current]:text-on-ink"
        >
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
