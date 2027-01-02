import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { IMAGE_ORIGINS } from '../../packages/search/src/images.ts';
import { LOCALE_COOKIE } from './i18n/locales.ts';

const dev = process.env.NODE_ENV === 'development';

// 页面是静态的，所以不用随机数（nonce）方案：那样每次都要在服务器上重新生成页面，首屏会变慢。
// 代价是内联脚本要放行；外部脚本、被别的网站嵌入、往外发数据都禁止。
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${IMAGE_ORIGINS.join(' ')}`, // 卡面图直接从官网取
  "font-src 'self'",
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@toreca/core', '@toreca/search'],
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  turbopack: { root: path.join(import.meta.dirname, '../..') },

  // 第一次打开按浏览器的首选语言跳转，选过语言就按选的。放在这里而不是中间件，首页才能一直是静态的。
  async redirects() {
    const to = (locale: string) => ({ source: '/', destination: `/${locale}`, permanent: false });
    return [
      { ...to(':locale'), has: [{ type: 'cookie', key: LOCALE_COOKIE, value: '(?<locale>ja|zh|en)' }] },
      { ...to('zh'), has: [{ type: 'header', key: 'accept-language', value: '[zZ][hH].*' }] },
      { ...to('en'), has: [{ type: 'header', key: 'accept-language', value: '[eE][nN].*' }] },
      to('ja'),
    ];
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' }, // 点去平台时不暴露我们的网址和关键词
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

export default createNextIntlPlugin('./i18n/request.ts')(config);
