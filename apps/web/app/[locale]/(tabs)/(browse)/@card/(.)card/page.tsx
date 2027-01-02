import { setRequestLocale } from 'next-intl/server';
import { CardOverlay } from '@/components/card-overlay.tsx';
import { CardScreen } from '@/components/card-screen.tsx';
import type { Locale } from '@/i18n/locales.ts';

// 从列表点进单卡时走这里（网址同样是 /card?id=…）；刷新或直接打开网址走 app/[locale]/card
export default async function CardOverList({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale as Locale);
  return (
    <CardOverlay>
      <CardScreen over />
    </CardOverlay>
  );
}
