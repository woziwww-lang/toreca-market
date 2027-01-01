import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SearchForm } from '@/components/search-form.tsx';
import { WatchList } from '@/components/watch-list.tsx';
import type { Locale } from '@/i18n/locales.ts';

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations('search');
  return (
    <>
      <section className="max-w-2xl pt-8 pb-10 sm:pt-16 sm:pb-14">
        <h1 className="mb-5 text-[26px] font-bold sm:text-[34px]">{t('title')}</h1>
        <SearchForm examples />
      </section>
      <WatchList />
    </>
  );
}
