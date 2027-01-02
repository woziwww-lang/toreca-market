'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation.ts';
import { backWithMotion } from '@/lib/client/card-motion.ts';
import { openedFromApp } from '@/lib/client/cards.ts';
import { BackIcon } from './icons.tsx';

export function BackButton() {
  const t = useTranslations('app');
  const router = useRouter();
  return (
    <button type="button" aria-label={t('back')} className="icon-btn -ml-2.5" onClick={() => (openedFromApp() ? backWithMotion(() => router.back()) : router.push('/'))}>
      <BackIcon />
    </button>
  );
}
