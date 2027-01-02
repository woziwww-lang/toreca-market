'use client';

import { useTranslations } from 'next-intl';

interface Graded {
  grader: string;
  gradeCode: string;
  gradeLabel?: string;
  condition?: string | null;
}

// 写进网址的等级，例如 PSA-10、BGS-9.5、RAW-A
export function skuKey(s: Graded): string {
  if (s.grader === 'RAW') return s.condition ? `RAW-${s.condition}` : 'RAW';
  return `${s.grader}-${s.gradeCode}`;
}

// 显示用的等级：「PSA 10」「裸卡」「裸卡 品相 A」
export function useGradeText(): (s: Graded) => string {
  const t = useTranslations('card');
  return (s) => {
    if (s.grader !== 'RAW') return s.gradeLabel ?? `${s.grader} ${s.gradeCode}`;
    return s.condition ? `${t('raw')} ${t('condition', { condition: s.condition })}` : t('raw');
  };
}
