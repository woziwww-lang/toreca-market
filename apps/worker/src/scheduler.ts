// 进程内调度：每个任务一个固定间隔，上次运行时间存在 job_state 表里，重启后续上。
// 自用场景只有少数几个定时任务，先不引入 pg-boss。

export interface JobSpec {
  name: string;
  intervalMs: number;
}

// graceMs：提前多少毫秒也算到期。GitHub Actions 的定时任务触发时间会有几分钟误差，
// 不留余量的话，间隔 60 分钟的任务可能因为「只过了 59 分 50 秒」被跳过一整轮。
export function dueJobs(
  specs: readonly JobSpec[],
  states: ReadonlyArray<{ job: string; lastRunAt?: Date }>,
  now: Date,
  graceMs = 0,
): string[] {
  const last = new Map(states.map((s) => [s.job, s.lastRunAt]));
  return specs
    .filter((s) => {
      const t = last.get(s.name);
      return t === undefined || now.getTime() - t.getTime() >= s.intervalMs - graceMs;
    })
    .map((s) => s.name);
}

export const MINUTE = 60_000;

export const DEFAULT_JOBS: JobSpec[] = [
  { name: 'psa-certs', intervalMs: 10 * MINUTE },
  { name: 'refresh-stats', intervalMs: 60 * MINUTE },
  { name: 'fx-rate', intervalMs: 12 * 60 * MINUTE },
];
