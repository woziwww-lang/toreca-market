'use client';

import { useTranslations } from 'next-intl';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation.ts';
import { useBrowseParams } from '@/lib/client/browse.ts';
import { addRecent } from '@/lib/client/recent.ts';
import { CloseIcon, SearchIcon } from './icons.tsx';

const WAIT = 250;
export const MIN_CHARS = 2;
export const cleanQuery = (raw: string) => raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
export const isSearchable = (q: string) => [...q].length >= MIN_CHARS;

export function SearchBox() {
  return (
    <Suspense fallback={<div className="h-14" />}>
      <Box />
    </Suspense>
  );
}

// 放在首页和搜索页共用的布局里：两页之间切换时输入框是同一个，手机键盘不会收起来。
// 边打边搜：停 250 毫秒就改网址（不留历史记录），结果页跟着网址走；按回车或按钮才记进「最近搜过」。
function Box() {
  const t = useTranslations('search');
  const router = useRouter();
  const onSearchPage = usePathname() === '/search';
  const q = useBrowseParams().get('q') ?? '';
  const input = useRef<HTMLInputElement>(null);
  const written = useRef(q); // 我们自己写进网址的词。和它不同，说明是后退或点了链接，这时才改输入框
  const composing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(q);
  const [tooShort, setTooShort] = useState(false);

  useEffect(() => {
    if (q === written.current) return;
    written.current = q;
    clearTimeout(timer.current);
    setText(q);
    setTooShort(false);
  }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // 按 / 跳到搜索框。正在别处打字时不管
  useEffect(() => {
    function press(e: globalThis.KeyboardEvent) {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.matches('[type="radio"]'));
      if (e.key !== '/' || typing || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  function write(raw: string) {
    const next = cleanQuery(raw);
    const value = isSearchable(next) ? next : '';
    if (value === written.current) return;
    written.current = value;
    const url = new URL(window.location.href);
    if (value) url.searchParams.set('q', value);
    else url.searchParams.delete('q');
    for (const key of ['card', 'g']) url.searchParams.delete(key); // 换了词，右边不再停在上一次选的卡
    window.history.replaceState(null, '', url);
  }

  function change(raw: string) {
    setText(raw);
    setTooShort(false);
    clearTimeout(timer.current);
    if (onSearchPage && !composing.current) timer.current = setTimeout(() => write(raw), WAIT);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    clearTimeout(timer.current);
    const next = cleanQuery(text);
    if (!isSearchable(next)) {
      setTooShort(true);
      input.current?.focus();
      return;
    }
    addRecent(next);
    input.current?.blur(); // 收起手机键盘
    if (onSearchPage) write(next);
    else router.push(`/search?q=${encodeURIComponent(next)}`);
  }

  return (
    <search>
      <form onSubmit={submit} noValidate className="relative">
        <div className="flex items-center rounded-xl border-2 border-ink bg-ground pr-1 focus-within:outline-3 focus-within:outline-offset-1 focus-within:outline-act">
          <label htmlFor="q" className="grid h-13 w-11 shrink-0 place-items-center text-quiet">
            <SearchIcon width="21" height="21" />
            <span className="sr-only">{t('label')}</span>
          </label>
          <input
            ref={input}
            id="q"
            name="q"
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={text}
            placeholder={t('placeholder')}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
            aria-invalid={tooShort || undefined}
            aria-describedby={tooShort ? 'q-error' : undefined}
            onFocus={() => {
              if (!onSearchPage) router.push('/search');
            }}
            onChange={(e) => change(e.target.value)}
            onCompositionStart={() => {
              composing.current = true;
              clearTimeout(timer.current);
            }}
            onCompositionEnd={(e) => {
              composing.current = false;
              change(e.currentTarget.value);
            }}
            onKeyDown={blockComposingEnter}
            className="h-13 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-quiet"
          />
          {text && (
            <button
              type="button"
              className="icon-btn shrink-0 text-quiet"
              aria-label={t('clear')}
              onClick={() => {
                change('');
                input.current?.focus();
              }}
            >
              <CloseIcon width="20" height="20" />
            </button>
          )}
          {!text && (
            <kbd aria-hidden className="num mr-3 hidden rounded-md border border-edge px-2 text-[14px] leading-6 text-quiet lg:block">
              /
            </kbd>
          )}
          <button type="submit" className="btn btn-primary key shrink-0 px-4!">
            {t('submit')}
          </button>
        </div>
        {tooShort && (
          <p id="q-error" role="alert" className="mt-1.5 font-semibold text-bad">
            {t('tooShort')}
          </p>
        )}
      </form>
    </search>
  );
}

// 日文、中文输入法选词时按回车，不能当成提交。Safari 在选词结束后才发回车，这时 isComposing 已经是 false，要看 keyCode 229。
export function blockComposingEnter(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
}
