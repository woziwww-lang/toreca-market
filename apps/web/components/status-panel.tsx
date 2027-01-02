'use client';

import type { Check, CheckStatus, Readiness } from '@toreca/search';
import { useFormatter, useTranslations } from 'next-intl';
import { useApi } from '@/lib/client/use-api.ts';
import { LoadError } from './load-error.tsx';

const TONE: Readonly<Record<CheckStatus, string>> = { ok: 'text-ok', warn: 'text-warn', fail: 'text-sold', off: 'text-quiet' };

export function StatusPanel() {
  const t = useTranslations('status');
  const tl = useTranslations();
  const format = useFormatter();
  const state = useApi<Readiness & { version: string; preview: boolean }>('/api/ready');

  return (
    <section aria-labelledby="status-title" aria-busy={state.status === 'loading'}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="status-title" className="text-[18px] font-bold">
          {t('title')}
        </h2>
        {state.status === 'ok' && (
          <p className="text-[14px] text-quiet">
            {t('checkedAt', { time: format.dateTime(new Date(state.data.checkedAt), { hour: '2-digit', minute: '2-digit' }) })}
          </p>
        )}
      </div>
      {state.status === 'loading' && <p className="text-quiet">{tl('loading')}</p>}
      {state.status === 'error' && <LoadError error={state.error} onRetry={state.reload} />}
      {state.status === 'ok' && (
        <>
        <dl className="divide-y divide-line rounded-lg border border-line bg-sleeve">
          {state.data.checks.map((c) => (
            <div key={c.id} className="flex flex-wrap items-baseline gap-x-4 px-4 py-2.5">
              <dt className="font-semibold">{t(c.id)}</dt>
              <dd className={`ml-auto font-semibold ${TONE[c.status]}`}>{t(c.status)}</dd>
              <dd className="w-full text-[14px] text-quiet empty:hidden">
                <Detail check={c} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[14px] text-quiet">
          {t('version', { version: state.data.version })}
          {state.data.preview && <span className="block">{t('previewNote')}</span>}
        </p>
        </>
      )}
    </section>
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
