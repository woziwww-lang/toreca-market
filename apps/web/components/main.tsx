import type { ReactNode } from 'react';

export function Main({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl 2xl:max-w-[96rem] px-4 sm:px-6">
      {narrow ? <div className="max-w-xl">{children}</div> : children}
    </main>
  );
}
