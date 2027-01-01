import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PushPanel } from '@/components/push-panel.tsx';
import { StatusPanel } from '@/components/status-panel.tsx';
import { ThemePicker } from '@/components/theme-picker.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'settings' });
  return { title: t('title') };
}

export default async function SettingsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations('settings');
  return (
    <div className="max-w-2xl pt-8">
      <h1 className="mb-6 text-[24px] font-bold">{t('title')}</h1>
      <div className="grid gap-10">
        <PushPanel />
        <ThemePicker />
        <StatusPanel />
      </div>
    </div>
  );
}
