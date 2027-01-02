// 依赖检查：给设置页的「系统状态」用，也给 /api/ready 用。每一项单独判断，一项坏了不影响其他项显示。

import type { ServiceContext } from './context.ts';
import type { VapidStatus } from './push.ts';

export type CheckId = 'database' | 'stats' | 'brave' | 'backup' | 'push';
// ok 正常；warn 要注意；fail 不能用；off 还没配置
export type CheckStatus = 'ok' | 'warn' | 'fail' | 'off';

export interface Check {
  id: CheckId;
  status: CheckStatus;
  // 页面按这些值拼文字，不在这里写任何一种语言
  data?: Record<string, number | string | null>;
}

export interface Readiness {
  status: 'ok' | 'degraded' | 'down';
  checks: Check[];
  checkedAt: string;
}

const HOUR = 3_600_000;
export const STATS_STALE_HOURS = 6; // GitHub 的定时任务不准，给宽一点
export const BACKUP_STALE_HOURS = 48;

export interface ReadinessOptions {
  braveConfigured: boolean;
  braveMonthlyLimit: number;
  push: VapidStatus;
}

interface Snapshot {
  migration: string | null;
  cards: number;
  stats_at: Date | null;
  backup_at: Date | null;
  brave_used: number;
  push_devices: number;
}

// 一条查询拿齐，少跑几趟往返
export const READINESS_SQL = `
select (select max(name) from schema_migrations) as migration,
       (select count(*) from card) as cards,
       (select last_ok_at from job_state where job = 'refresh-stats') as stats_at,
       (select last_ok_at from job_state where job = 'backup') as backup_at,
       (select coalesce(sum(calls), 0) from api_usage
         where source = 'brave' and day >= date_trunc('month', now() at time zone 'utc')::date) as brave_used,
       (select count(*) from push_subscription) as push_devices`;

export async function getReadiness(ctx: ServiceContext, opts: ReadinessOptions): Promise<Readiness> {
  const started = ctx.now().getTime();
  let snap: Snapshot | undefined;
  try {
    snap = (await ctx.db.query<Snapshot>(READINESS_SQL)).rows[0];
  } catch {
    snap = undefined; // 具体原因由调用方写日志
  }
  const now = ctx.now().getTime();
  const checkedAt = new Date(now).toISOString();
  if (!snap) return { status: 'down', checks: [{ id: 'database', status: 'fail' }], checkedAt };

  const hoursSince = (d: Date | null) => (d ? Math.floor((now - new Date(d).getTime()) / HOUR) : null);
  const statsHours = hoursSince(snap.stats_at);
  const backupHours = hoursSince(snap.backup_at);
  const used = Number(snap.brave_used);

  const checks: Check[] = [
    { id: 'database', status: 'ok', data: { ms: now - started, cards: Number(snap.cards), migration: snap.migration } },
    {
      id: 'stats',
      status: statsHours !== null && statsHours < STATS_STALE_HOURS ? 'ok' : 'warn',
      data: { hours: statsHours },
    },
    opts.braveConfigured
      ? { id: 'brave', status: used < opts.braveMonthlyLimit ? 'ok' : 'warn', data: { used, limit: opts.braveMonthlyLimit } }
      : { id: 'brave', status: 'off' },
    backupHours === null
      ? { id: 'backup', status: 'off' }
      : { id: 'backup', status: backupHours < BACKUP_STALE_HOURS ? 'ok' : 'warn', data: { hours: backupHours } },
    opts.push === 'ok'
      ? { id: 'push', status: 'ok', data: { devices: Number(snap.push_devices) } }
      : { id: 'push', status: opts.push === 'off' ? 'off' : 'fail' },
  ];
  return { status: checks.some((c) => c.status === 'warn' || c.status === 'fail') ? 'degraded' : 'ok', checks, checkedAt };
}
