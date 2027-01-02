import type { ReactNode } from 'react';

export function Main({ children, narrow = false, id = 'main' }: { children: ReactNode; narrow?: boolean; id?: string }) {
  return (
    <main id={id} className="mx-auto w-full max-w-[128rem] px-4 sm:px-6">
      {narrow ? <div className="mx-auto max-w-5xl">{children}</div> : children}
    </main>
  );
}
