'use client';

import { useTranslations } from 'next-intl';
import type { ApiError } from '@/lib/client/api.ts';
import { Button } from './button.tsx';
import { Empty } from './empty.tsx';

export function LoadError({ error, retrying = false, onRetry }: { error: ApiError; retrying?: boolean; onRetry: () => void }) {
  const t = useTranslations('error');
  return (
    <Empty title={t(error.code)} role="alert">
      <Button variant="plain" state={retrying ? 'busy' : 'idle'} className="text-ink" onClick={onRetry}>
        {t('retry')}
      </Button>
      {error.requestId && <p className="text-[13px]">{t('requestId', { id: error.requestId })}</p>}
    </Empty>
  );
}
