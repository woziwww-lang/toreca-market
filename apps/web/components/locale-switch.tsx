'use client';

import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { HTML_LANG, LOCALE_NAME, LOCALES } from '@/i18n/locales.ts';
import { Link, usePathname } from '@/i18n/navigation.ts';

const SHORT = { ja: '日', zh: '中', en: 'EN' } as const;
type Props = { label: string; full?: boolean };

export function LocaleSwitch(props: Props) {
  return (
    <Suspense fallback={<Options {...props} query="" />}>
      <WithQuery {...props} />
    </Suspense>
  );
}

// 切换语言时留在同一页、保留搜索词
function WithQuery(props: Props) {
  return <Options {...props} query={useSearchParams().toString()} />;
}

function Options({ label, full = false, query }: Props & { query: string }) {
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="seg shrink-0">
      {LOCALES.map((locale) => (
        <Link
          key={locale}
          href={query ? `${pathname}?${query}` : pathname}
          locale={locale}
          lang={HTML_LANG[locale]}
          aria-label={LOCALE_NAME[locale]}
          aria-current={locale === current ? 'true' : undefined}
        >
          {full ? LOCALE_NAME[locale] : SHORT[locale]}
        </Link>
      ))}
    </nav>
  );
}
