// worker 入口：每 30 秒看一次哪些任务到期，按顺序跑，结果写进 job_state。
// 缺少某个 API 的凭证时，对应任务直接跳过。

import { createPgDb } from './db.ts';
import { runEbaySweep, runPsaCerts, runRefreshStats } from './jobs.ts';
import type { JobContext, Log } from './jobs.ts';
import { loadJobStates, recordJobRun } from './repo.ts';
import { DEFAULT_JOBS, dueJobs } from './scheduler.ts';

const log: Log = {
  info: (msg, data) => console.log(JSON.stringify({ level: 'info', msg, ...data, at: new Date().toISOString() })),
  warn: (msg, data) => console.warn(JSON.stringify({ level: 'warn', msg, ...data, at: new Date().toISOString() })),
};

const env = process.env;
const databaseUrl = env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const sweepQueries = (env['EBAY_SWEEP_QUERIES'] ?? 'lycee overture psa|fusion world energy marker psa')
  .split('|')
  .map((s) => s.trim())
  .filter(Boolean);

const db = await createPgDb(databaseUrl);
const ctx: JobContext = { db, now: () => new Date(), log };

const runners: Record<string, () => Promise<unknown>> = {
  'psa-certs': async () => {
    const token = env['PSA_API_TOKEN'];
    if (!token) return { skipped: 'PSA_API_TOKEN not set' };
    return runPsaCerts(ctx, token);
  },
  'ebay-sweep': async () => {
    const clientId = env['EBAY_CLIENT_ID'];
    const clientSecret = env['EBAY_CLIENT_SECRET'];
    if (!clientId || !clientSecret) return { skipped: 'EBAY credentials not set' };
    return runEbaySweep(ctx, { clientId, clientSecret, marketplaceId: env['EBAY_MARKETPLACE_ID'] }, sweepQueries);
  },
  'refresh-stats': () => runRefreshStats(ctx),
};

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    stopping = true;
    log.info('stopping after current job', { signal: sig });
  });
}

log.info('worker started', { jobs: DEFAULT_JOBS.map((j) => j.name) });
while (!stopping) {
  const due = dueJobs(DEFAULT_JOBS, await loadJobStates(db), new Date());
  for (const name of due) {
    if (stopping) break;
    const started = new Date();
    try {
      const result = await runners[name]?.();
      await recordJobRun(db, name, started);
      log.info('job ok', { job: name, ms: Date.now() - started.getTime(), result: result ?? null });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await recordJobRun(db, name, started, message);
      log.warn('job failed', { job: name, error: message });
    }
  }
  await new Promise((r) => setTimeout(r, 30_000));
}
await db.close();
