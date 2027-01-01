// worker 入口。
//   node src/main.ts          常驻：每 30 秒看一次哪些任务到期
//   node src/main.ts --once   跑一轮到期任务后退出（GitHub Actions 定时任务用），有任务失败时退出码为 1
// 缺少某个 API 的凭证时，对应任务直接跳过。

import { createPgDb } from './db.ts';
import { runFxRate, runPsaCerts, runRefreshStats } from './jobs.ts';
import type { JobContext, Log } from './jobs.ts';
import { loadJobStates, recordJobRun } from './repo.ts';
import { runDue } from './runner.ts';
import { DEFAULT_JOBS, MINUTE } from './scheduler.ts';

const log: Log = {
  info: (msg, data) => console.log(JSON.stringify({ level: 'info', msg, ...data, at: new Date().toISOString() })),
  warn: (msg, data) => console.warn(JSON.stringify({ level: 'warn', msg, ...data, at: new Date().toISOString() })),
};

const env = process.env;
const once = process.argv.includes('--once');
const databaseUrl = env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');

// SKIP_JOBS=fx-rate,psa-certs：CI 冒烟测试不访问外部接口
const skip = new Set((env['SKIP_JOBS'] || '').split(',').map((x) => x.trim()).filter(Boolean));
const specs = DEFAULT_JOBS.filter((j) => !skip.has(j.name));

const db = await createPgDb(databaseUrl);
const ctx: JobContext = { db, now: () => new Date(), log };

const runners: Record<string, () => Promise<unknown>> = {
  'psa-certs': async () => {
    const token = env['PSA_API_TOKEN'];
    if (!token) return { skipped: 'PSA_API_TOKEN not set' };
    return runPsaCerts(ctx, token);
  },
  'fx-rate': () => runFxRate(ctx),
  'refresh-stats': () => runRefreshStats(ctx),
};

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    stopping = true;
    log.info('stopping after current job', { signal: sig });
  });
}

const options = {
  specs,
  loadStates: () => loadJobStates(db),
  record: (job: string, startedAt: Date, error?: string) => recordJobRun(db, job, startedAt, error),
  runners,
  now: () => new Date(),
  log,
  shouldStop: () => stopping,
};

if (once) {
  const { ran, failed } = await runDue({ ...options, graceMs: 3 * MINUTE });
  log.info('once done', { ran, failed });
  await db.close();
  process.exitCode = failed.length > 0 ? 1 : 0;
} else {
  log.info('worker started', { jobs: specs.map((j) => j.name) });
  while (!stopping) {
    await runDue(options);
    await new Promise((r) => setTimeout(r, 30_000));
  }
  await db.close();
}
