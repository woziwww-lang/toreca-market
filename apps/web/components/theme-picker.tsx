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
    <fieldset>
      <legend className="mb-3 text-[18px] font-bold">{t('theme')}</legend>
      <div className="flex flex-wrap gap-2">
        {THEMES.map((value) => (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-sleeve px-4 has-checked:border-navy has-checked:bg-tint has-checked:font-semibold has-checked:text-navy has-focus-visible:outline-2 has-focus-visible:outline-navy"
          >
            <input
              type="radio"
              name="theme"
              className="accent-navy"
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
    </fieldset>
  );
}
