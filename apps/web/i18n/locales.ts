export const LOCALES = ['ja', 'zh', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ja';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

// <html lang>：中文要写明简体，否则浏览器可能用日文字形显示
export const HTML_LANG: Readonly<Record<Locale, string>> = { ja: 'ja', zh: 'zh-Hans', en: 'en' };
export const LOCALE_NAME: Readonly<Record<Locale, string>> = { ja: '日本語', zh: '中文', en: 'English' };
