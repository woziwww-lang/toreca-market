'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { applyTheme, readTheme, THEMES } from '@/lib/theme.ts';
import type { Theme } from '@/lib/theme.ts';

const LABEL = { system: 'themeSystem', light: 'themeLight', dark: 'themeDark' } as const;

export function ThemePicker() {
  const t = useTranslations('settings');
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(readTheme()), []);

  return (
    <section aria-labelledby="theme-title">
      <h2 id="theme-title" className="title mb-3 text-[22px]">
        {t('theme')}
      </h2>
      <div role="radiogroup" aria-labelledby="theme-title" className="seg max-w-md">
        {THEMES.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="theme"
              className="sr-only"
              checked={theme === value}
              onChange={() => {
                applyTheme(value);
                setTheme(value);
              }}
            />
            {t(LABEL[value])}
          </label>
        ))}
      </div>
    </section>
  );
}
