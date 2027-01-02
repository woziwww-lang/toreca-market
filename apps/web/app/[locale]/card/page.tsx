import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CardScreen } from '@/components/card-screen.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { params: Promise<{ locale: Locale }> };

// 网址是 /zh/card?id=7&g=PSA-10。卡号放在参数里，这一页才能一直是静态的。
// 这里只管刷新和直接打开网址；从列表点进来的盖在列表上面，见 (browse)/@card
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'card' });
  return { title: t('title') };
}

export default async function CardPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <CardScreen />;
}
