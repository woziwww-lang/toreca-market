import type { ReactNode } from 'react';

export function Main({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <main id="main" className="mx-auto w-full max-w-[128rem] px-4 sm:px-6">
      {narrow ? <div className="mx-auto max-w-5xl">{children}</div> : children}
    </main>
  );
}
