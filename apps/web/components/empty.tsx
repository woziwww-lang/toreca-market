import type { ReactNode } from 'react';

// 没内容、出错、找不到：一张空卡壳、一句话、一个能做的动作
export function Empty({ title, children, role }: { title: string; children?: ReactNode; role?: 'alert' }) {
  return (
    <div role={role} className="flex max-w-xl items-start gap-5 py-4">
      <div className="case w-20 shrink-0" aria-hidden>
        <div className="h-4" />
        <div className="face" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[18px] leading-snug font-bold [overflow-wrap:anywhere]">{title}</p>
        <div className="mt-1.5 grid justify-items-start gap-3 text-quiet">{children}</div>
      </div>
    </div>
  );
}
