'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Link, useRouter } from '@/i18n/navigation.ts';

// 中文、英文名也能搜，示例里放一个让人知道
const EXAMPLES = {
  ja: ['斑鳩 SP PSA10', 'LO-6467-K', '御所院冬樺'],
  zh: ['斑鳩 SP PSA10', 'LO-6467-K', '冬桦'],
  en: ['斑鳩 SP PSA10', 'LO-6467-K', 'Shenron'],
} as const;

export function SearchForm({ initial = '', examples = false }: { initial?: string; examples?: boolean }) {
  const t = useTranslations('search');
  const locale = useLocale();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [tooShort, setTooShort] = useState(false);

  // 点示例、按后退时网址里的关键词会变，输入框跟着变
  useEffect(() => {
    if (input.current) input.current.value = initial;
    setTooShort(false);
  }, [initial]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = (input.current?.value ?? '').normalize('NFKC').trim();
    if ([...q].length < 2) {
      setTooShort(true);
      input.current?.focus();
      return;
    }
    setTooShort(false);
    input.current?.blur(); // 收起手机键盘
    router.push(`/search?q=${encodeURIComponent(q)}`);
  }

  return (
    <search>
      <form onSubmit={submit} noValidate>
        <div className="flex rounded-xl border border-line bg-sleeve p-1.5 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-navy">
          <label htmlFor="q" className="sr-only">
            {t('label')}
          </label>
          <input
            ref={input}
            id="q"
            name="q"
            type="search"
            defaultValue={initial}
            placeholder={t('placeholder')}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={100}
            aria-invalid={tooShort || undefined}
            aria-describedby={tooShort ? 'q-error' : undefined}
            onKeyDown={blockComposingEnter}
            className="min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-quiet"
          />
          <button type="submit" className="min-h-11 rounded-lg bg-navy px-5 font-semibold text-on-navy hover:opacity-90">
            {t('submit')}
          </button>
        </div>
        {tooShort && (
          <p id="q-error" role="alert" className="mt-2 text-[14px] text-sold">
            {t('tooShort')}
          </p>
        )}
      </form>
      {examples && (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 text-[14px] text-quiet">
          {t('examples')}
          {EXAMPLES[locale].map((q) => (
            <Link key={q} href={`/search?q=${encodeURIComponent(q)}`} className="inline-flex min-h-11 items-center text-navy underline-offset-4 hover:underline">
              {q}
            </Link>
          ))}
        </p>
      )}
    </search>
  );
}

// 日文、中文输入法选词时按回车，不能当成提交。Safari 在选词结束后才发回车，这时 isComposing 已经是 false，要看 keyCode 229。
export function blockComposingEnter(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
}
