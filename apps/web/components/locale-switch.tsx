'use client';

import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { HTML_LANG, LOCALE_NAME, LOCALES } from '@/i18n/locales.ts';
import { Link, usePathname } from '@/i18n/navigation.ts';

const SHORT = { ja: '日', zh: '中', en: 'EN' } as const;

export function LocaleSwitch({ label }: { label: string }) {
  return (
    <Suspense fallback={<Options label={label} query="" />}>
      <WithQuery label={label} />
    </Suspense>
  );
}

// 切换语言时留在同一页、保留搜索词
function WithQuery({ label }: { label: string }) {
  return <Options label={label} query={useSearchParams().toString()} />;
}

function Options({ label, query }: { label: string; query: string }) {
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex rounded-lg border border-line bg-sleeve p-0.5">
      {LOCALES.map((locale) => (
        <Link
          key={locale}
          href={query ? `${pathname}?${query}` : pathname}
          locale={locale}
          lang={HTML_LANG[locale]}
          aria-label={LOCALE_NAME[locale]}
          aria-current={locale === current ? 'true' : undefined}
          className="grid h-10 min-w-10 place-items-center rounded-md px-1 text-[14px] text-quiet hover:text-ink aria-[current]:bg-tint aria-[current]:font-semibold aria-[current]:text-navy"
        >
          {SHORT[locale]}
        </Link>
      ))}
    </nav>
  );
}
