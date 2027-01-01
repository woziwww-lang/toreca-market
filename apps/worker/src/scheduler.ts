// 进程内调度：每个任务一个固定间隔，上次运行时间存在 job_state 表里，重启后续上。
// 自用场景只有少数几个定时任务，先不引入 pg-boss。

export interface JobSpec {
  name: string;
  intervalMs: number;
}

export function dueJobs(
  specs: readonly JobSpec[],
  states: ReadonlyArray<{ job: string; lastRunAt?: Date }>,
  now: Date,
): string[] {
  const last = new Map(states.map((s) => [s.job, s.lastRunAt]));
  return specs
    .filter((s) => {
      const t = last.get(s.name);
      return t === undefined || now.getTime() - t.getTime() >= s.intervalMs;
    })
    .map((s) => s.name);
}

export const MINUTE = 60_000;

export const DEFAULT_JOBS: JobSpec[] = [
  { name: 'psa-certs', intervalMs: 10 * MINUTE },
  { name: 'ebay-sweep', intervalMs: 15 * MINUTE },
  { name: 'refresh-stats', intervalMs: 60 * MINUTE },
];
