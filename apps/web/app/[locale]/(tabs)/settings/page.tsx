import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LocaleSwitch } from '@/components/locale-switch.tsx';
import { Main } from '@/components/main.tsx';
import { PushPanel } from '@/components/push-panel.tsx';
import { StatusPanel } from '@/components/status-panel.tsx';
import { ThemePicker } from '@/components/theme-picker.tsx';
import { TopBar } from '@/components/top-bar.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'settings' });
  return { title: t('title') };
}

export default async function SettingsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations();
  return (
    <>
      <TopBar />
      <Main narrow>
        <h1 className="title mt-3 mb-7 text-[30px] sm:mt-8">{t('settings.title')}</h1>
        <div className="grid items-start gap-x-16 gap-y-10 lg:grid-cols-2">
          <PushPanel />
          <ThemePicker />
          <section aria-labelledby="language-title">
            <h2 id="language-title" className="title mb-3 text-[22px]">
              {t('app.language')}
            </h2>
            <div className="max-w-md">
              <LocaleSwitch label={t('app.language')} full />
            </div>
          </section>
          <StatusPanel />
        </div>
      </Main>
    </>
  );
}
