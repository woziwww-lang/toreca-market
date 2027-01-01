'use client';

import { useTranslations } from 'next-intl';
import type { ApiError } from '@/lib/client/api.ts';
import { Button } from './button.tsx';

export function LoadError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const t = useTranslations('error');
  return (
    <div role="alert" className="max-w-2xl rounded-lg border border-line bg-sleeve p-4">
      <p className="font-semibold">{t('title')}</p>
      <p className="text-quiet">{t(error.code)}</p>
      <Button variant="outline" className="mt-3" onClick={onRetry}>
        {t('retry')}
      </Button>
      {error.requestId && <p className="mt-3 text-[14px] text-quiet">{t('requestId', { id: error.requestId })}</p>}
    </div>
  );
}
