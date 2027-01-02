import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { LocaleSwitch } from '@/components/locale-switch.tsx';
import { LoginView } from '@/components/login-view.tsx';
import { Main } from '@/components/main.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'login' });
  return { title: t('title') };
}

export default async function LoginPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations('app');
  return (
    <Main>
      <div className="flex min-h-18 items-center justify-between">
        <span className="title text-[21px]">{t('name')}</span>
        <LocaleSwitch label={t('language')} />
      </div>
      <Suspense>
        <LoginView />
      </Suspense>
    </Main>
  );
}
