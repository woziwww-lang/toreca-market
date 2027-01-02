'use client';

import type { Check, CheckStatus, Readiness } from '@toreca/search';
import { useFormatter, useTranslations } from 'next-intl';
import { api } from '@/lib/client/api.ts';
import { useApi } from '@/lib/client/store.ts';
import { Button } from './button.tsx';
import { LoadError } from './load-error.tsx';

const TONE: Readonly<Record<CheckStatus, string>> = { ok: 'text-ok', warn: 'text-warn', fail: 'text-bad', off: 'text-quiet' };

type Status = Readiness & { version: string; preview: boolean; canSignOut: boolean };

export function StatusPanel() {
  const t = useTranslations('status');
  const ts = useTranslations('settings');
  const format = useFormatter();
  const { data, error, loading, reload } = useApi<Status>('/api/ready');

  return (
    <>
      <section aria-labelledby="status-title" aria-busy={loading}>
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <h2 id="status-title" className="title text-[22px]">
            {t('title')}
          </h2>
          {data && (
            <p className="text-[14px] text-quiet">
              {t('checkedAt', { time: format.dateTime(new Date(data.checkedAt), { hour: '2-digit', minute: '2-digit' }) })}
            </p>
          )}
        </div>
        {!data && !error && <div className="skeleton h-72" />}
        {!data && error && <LoadError error={error} retrying={loading} onRetry={reload} />}
        {data && (
          <>
            <dl className="divide-y divide-line border-y border-line">
              {data.checks.map((c) => (
                <div key={c.id} className="flex flex-wrap items-baseline gap-x-4 py-2.5">
                  <dt className="font-bold">{t(c.id)}</dt>
                  <dd className={`ml-auto font-bold ${TONE[c.status]}`}>{t(c.status)}</dd>
                  <dd className="w-full text-[14px] text-quiet empty:hidden">
                    <Detail check={c} />
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[14px] text-quiet">
              {t('version', { version: data.version })}
              {data.preview && <span className="block">{t('previewNote')}</span>}
            </p>
          </>
        )}
      </section>
      {data?.canSignOut && (
        <Button
          variant="plain"
          className="justify-self-start"
          onClick={async () => {
            await api('/api/auth/logout', { method: 'POST' });
            window.location.assign('/'); // 整页重新打开，内存里的数据一起清掉
          }}
        >
          {ts('signOut')}
        </Button>
      )}
    </>
  );
}

function Detail({ check }: { check: Check }) {
  const t = useTranslations('status');
  if (check.id === 'push' && check.status === 'fail') return t('pushInvalid');
  const d = check.data;
  if (!d) return null;
  switch (check.id) {
    case 'database':
      return t('databaseDetail', { ms: Number(d['ms']), cards: Number(d['cards']) });
    case 'stats':
      return d['hours'] === null ? t('never') : t('statsDetail', { hours: Number(d['hours']) });
    case 'brave':
      return t('braveDetail', { used: Number(d['used']), limit: Number(d['limit']) });
    case 'backup':
      return t('backupDetail', { hours: Number(d['hours']) });
    case 'push':
      return t('pushDetail', { devices: Number(d['devices']) });
  }
}
