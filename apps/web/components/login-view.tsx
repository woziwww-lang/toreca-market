'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';

const ERRORS = ['denied', 'not_allowed', 'failed'] as const;

export function LoginView() {
  const t = useTranslations('login');
  const locale = useLocale();
  const params = useSearchParams();
  const error = ERRORS.find((e) => e === params.get('error')); // 只认这三种，网址里写别的不会显示出来
  const next = params.get('next') ?? `/${locale}`;
  return (
    <div className="mx-auto max-w-sm pt-[12vh]">
      <h1 className="title mb-2 text-[32px]">{t('title')}</h1>
      <p className="mb-6 text-quiet">{t('intro')}</p>
      {error && (
        <p role="alert" className="mb-4 rounded-[9px] border-2 border-bad px-4 py-3 font-semibold text-bad">
          {t(error)}
        </p>
      )}
      {/* 普通链接：表单提交跳去别的网站会被安全头拦下 */}
      <a href={`/api/auth/login?next=${encodeURIComponent(next)}`} className="btn btn-primary key w-full">
        {t('google')}
      </a>
    </div>
  );
}
