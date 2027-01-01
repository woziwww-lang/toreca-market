// 跑一轮到期的任务。常驻模式每 30 秒调用一次；--once 模式（GitHub Actions 定时任务）只调用一次。
// 数据库读写由参数传入，单元测试不需要数据库。

import type { Log } from './jobs.ts';
import { dueJobs } from './scheduler.ts';
import type { JobSpec } from './scheduler.ts';

export interface RunDueOptions {
  specs: readonly JobSpec[];
  loadStates: () => Promise<ReadonlyArray<{ job: string; lastRunAt?: Date }>>;
  record: (job: string, startedAt: Date, error?: string) => Promise<void>;
  runners: Readonly<Record<string, () => Promise<unknown>>>;
  now: () => Date;
  log: Log;
  graceMs?: number;
  shouldStop?: () => boolean;
}

export async function runDue(o: RunDueOptions): Promise<{ ran: string[]; failed: string[] }> {
  const due = dueJobs(o.specs, await o.loadStates(), o.now(), o.graceMs);
  const ran: string[] = [];
  const failed: string[] = [];
  for (const name of due) {
    if (o.shouldStop?.()) break;
    const started = o.now();
    ran.push(name);
    try {
      const runner = o.runners[name];
      if (!runner) throw new Error(`no runner registered for job ${name}`);
      const result = await runner();
      await o.record(name, started);
      o.log.info('job ok', { job: name, ms: o.now().getTime() - started.getTime(), result: result ?? null });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      failed.push(name);
      await o.record(name, started, message);
      o.log.warn('job failed', { job: name, error: message });
    }
  }
  return { ran, failed };
}
