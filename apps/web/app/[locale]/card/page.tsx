import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { BackButton } from '@/components/back-button.tsx';
import { CardView } from '@/components/card-view.tsx';
import { Main } from '@/components/main.tsx';
import { TopBar } from '@/components/top-bar.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

// 网址是 /zh/card?id=7&g=PSA-10。卡号放在参数里，这一页才能一直是静态的
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'card' });
  return { title: t('grades') };
}

export default async function CardPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return (
    <div className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-20">
      <TopBar start={<BackButton />} />
      <Main>
        <Suspense>
          <CardView />
        </Suspense>
      </Main>
    </div>
  );
}
