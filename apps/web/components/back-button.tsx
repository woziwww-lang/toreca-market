'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation.ts';
import { goBackWithMotion } from '@/lib/client/back-motion.ts';
import { openedFromApp } from '@/lib/client/cards.ts';
import { BackIcon } from './icons.tsx';

export function BackButton() {
  const t = useTranslations('app');
  const router = useRouter();
  return (
    <button type="button" aria-label={t('back')} className="icon-btn -ml-2.5" onClick={() => (openedFromApp() ? void goBackWithMotion(() => router.back()) : router.push('/'))}>
      <BackIcon />
    </button>
  );
}
