'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/client/api.ts';
import { disablePush, enablePush, getPushState, sendTestPush } from '@/lib/client/push.ts';
import type { PushState } from '@/lib/client/push.ts';
import { Button } from './button.tsx';

type Notice = 'testSent' | 'failed' | 'notConfigured' | null;

export function PushPanel() {
  const t = useTranslations('push');
  const locale = useLocale();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    getPushState().then(setState, () => setState('unsupported'));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setNotice(e instanceof ApiError && e.code === 'not_configured' ? 'notConfigured' : 'failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="push-title">
      <h2 id="push-title" className="mb-1 text-[18px] font-bold">
        {t('title')}
      </h2>
      <p className="mb-3 text-quiet">{t('intro')}</p>

      {state === null && <p className="text-quiet">{t('checking')}</p>}
      {state === 'unsupported' && <p>{t('unsupported')}</p>}
      {state === 'denied' && <p>{t('denied')}</p>}
      {state === 'install' && (
        <div className="rounded-lg border border-line bg-sleeve p-4">
          <p className="mb-2 font-semibold">{t('installTitle')}</p>
          <ol className="grid list-decimal gap-1 pl-5">
            <li>{t('install1')}</li>
            <li>{t('install2')}</li>
            <li>{t('install3')}</li>
          </ol>
        </div>
      )}
      {state === 'off' && (
        <Button disabled={busy} onClick={() => run(async () => setState(await enablePush(locale)))}>
          {t('enable')}
        </Button>
      )}
      {state === 'on' && (
        <>
          <p className="mb-3">{t('enabled')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await sendTestPush();
                  setNotice('testSent');
                })
              }
            >
              {t('test')}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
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
      <p role="status" className={`mt-3 empty:hidden ${notice === 'testSent' ? 'text-ok' : 'text-sold'}`}>
        {notice && t(notice)}
      </p>
    </section>
  );
}
