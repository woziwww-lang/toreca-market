import { setRequestLocale } from 'next-intl/server';
import { WatchList } from '@/components/watch-list.tsx';
import type { Locale } from '@/i18n/locales.ts';

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  setRequestLocale((await params).locale);
  return <WatchList />;
}
