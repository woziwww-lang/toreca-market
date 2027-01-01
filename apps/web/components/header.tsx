import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation.ts';
import { LocaleSwitch } from './locale-switch.tsx';

export function Header() {
  const t = useTranslations('app');
  return (
    <header className="pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-14 w-full max-w-5xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="mr-auto flex min-h-11 items-center gap-2.5 font-bold" aria-label={`${t('name')} ${t('home')}`}>
          <Mark />
          {t('name')}
        </Link>
        <LocaleSwitch label={t('language')} />
        <Link
          href="/settings"
          aria-label={t('settings')}
          className="grid size-11 place-items-center rounded-lg text-quiet hover:text-ink"
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden>
            <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
            <circle cx="15" cy="7" r="2" />
            <circle cx="9" cy="12" r="2" />
            <circle cx="17" cy="17" r="2" />
          </svg>
        </Link>
      </div>
    </header>
  );
}

// 标志：一张带值札的评级卡。自己画的，不模仿任何评级公司的标签
function Mark() {
  return (
    <svg viewBox="0 0 24 28" className="h-7 w-6" aria-hidden>
      <rect x="1" y="1" width="22" height="26" rx="2.5" className="fill-sleeve stroke-navy" strokeWidth="2" />
      <rect x="2" y="2" width="20" height="4.5" className="fill-navy" />
      <rect x="5" y="17" width="14" height="6" className="fill-tag" />
    </svg>
  );
}
