'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/client/api.ts';
import { disablePush, enablePush, getPushState, sendTestPush } from '@/lib/client/push.ts';
import type { PushState } from '@/lib/client/push.ts';
import { Button } from './button.tsx';

type Notice = 'testSent' | 'failed' | 'notConfigured' | null;
type Action = 'enable' | 'test' | 'disable';

export function PushPanel() {
  const t = useTranslations('push');
  const locale = useLocale();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<Action | null>(null); // 只有点的那个按钮转圈
  const [sent, setSent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    getPushState().then(setState, () => setState('unsupported'));
    return () => clearTimeout(timer.current);
  }, []);

  async function run(name: Action, action: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setNotice(e instanceof ApiError && e.code === 'not_configured' ? 'notConfigured' : 'failed');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="push-title">
      <h2 id="push-title" className="title mb-1 text-[22px]">
        {t('title')}
      </h2>
      <p className="mb-3 text-quiet">{t('intro')}</p>

      {state === null && <p className="text-quiet">{t('checking')}</p>}
      {state === 'unsupported' && <p>{t('unsupported')}</p>}
      {state === 'denied' && <p>{t('denied')}</p>}
      {state === 'install' && (
        <div>
          <p className="mb-1.5 font-bold">{t('installTitle')}</p>
          <ol className="grid list-decimal gap-1 pl-5">
            <li>{t('install1')}</li>
            <li>{t('install2')}</li>
            <li>{t('install3')}</li>
          </ol>
        </div>
      )}
      {state === 'off' && (
        <Button state={busy === 'enable' ? 'busy' : 'idle'} onClick={() => run('enable', async () => setState(await enablePush(locale)))}>
          {t('enable')}
        </Button>
      )}
      {state === 'on' && (
        <>
          <p className="mb-3">{t('enabled')}</p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              state={busy === 'test' ? 'busy' : sent ? 'done' : 'idle'}
              onClick={() =>
                run('test', async () => {
                  await sendTestPush();
                  setNotice('testSent');
                  setSent(true);
                  timer.current = setTimeout(() => setSent(false), 1500);
                })
              }
            >
              {t(busy === 'test' ? 'sending' : 'test')}
            </Button>
            <Button
              variant="plain"
              state={busy === 'disable' ? 'busy' : 'idle'}
              onClick={() =>
                run('disable', async () => {
                  await disablePush();
                  setState('off');
                })
              }
            >
              {t('disable')}
            </Button>
          </div>
        </>
      )}
      <p role="status" className={`mt-3 empty:hidden ${notice === 'testSent' ? 'text-ok' : 'font-semibold text-bad'}`}>
        {notice && t(notice)}
      </p>
    </section>
  );
}
