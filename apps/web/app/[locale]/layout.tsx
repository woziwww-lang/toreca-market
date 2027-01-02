import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import { IMAGE_ORIGINS } from '@toreca/search';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/toast.tsx';
import { HTML_LANG } from '@/i18n/locales.ts';
import { routing } from '@/i18n/routing.ts';
import { THEME_SCRIPT } from '@/lib/theme.ts';

const barlow = localFont({
  src: [
    { path: '../fonts/barlow-semi-condensed-latin-500-normal.woff2', weight: '500' },
    { path: '../fonts/barlow-semi-condensed-latin-700-normal.woff2', weight: '700' },
  ],
  variable: '--font-barlow',
  display: 'swap',
});

// 标题字体：只含标题用到的字，每个 12 KB。不预加载，浏览器只会取当前语言的那一个
const titleJa = localFont({ src: '../fonts/title-ja.woff2', variable: '--font-title', display: 'swap', preload: false });
const titleZh = localFont({ src: '../fonts/title-zh.woff2', variable: '--font-title', display: 'swap', preload: false });
const TITLE_FONT = { ja: titleJa, en: titleJa, zh: titleZh };

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'app' });
  return {
    title: { default: t('name'), template: `%s | ${t('name')}` },
    description: t('description'),
    appleWebApp: { capable: true, title: t('name'), statusBarStyle: 'default' },
    icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#121017' },
  ],
};

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('app');

  return (
    <html lang={HTML_LANG[locale]} className={`${barlow.variable} ${TITLE_FONT[locale].variable}`} suppressHydrationWarning>
      <head>
        {/* 首次绘制之前就定好深浅色，避免闪一下 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* 浏览器默认不带登录信息去取这个文件，会被登录保护拦下，所以要写明带上 */}
        {/* 卡面图在官网，先把连接建好，卡单一到就能开始取图 */}
        {IMAGE_ORIGINS.map((origin) => (
          <link key={origin} rel="preconnect" href={origin} />
        ))}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-ground focus:p-4">
          {t('skip')}
        </a>
        <NextIntlClientProvider>
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
