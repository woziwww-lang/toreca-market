import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { SearchView } from '@/components/search-view.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'search' });
  return { title: t('submit') };
}

export default async function SearchPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
