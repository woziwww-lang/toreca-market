'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

interface Toast {
  text: string;
  action?: { label: string; run: () => void };
}
const Context = createContext<(toast: Toast) => void>(() => {});
export const useToast = () => useContext(Context);

const SECONDS = 5;

// 底部提示条：说明刚才做了什么，需要时带「撤销」
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null);
  const show = useCallback((t: Toast) => setToast({ ...t, key: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <Context value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 sm:bottom-8">
        {toast && (
          <div key={toast.key} className="pointer-events-auto flex min-h-12 w-full max-w-sm animate-[toast-in_0.18s_ease-out] items-center gap-3 rounded-[10px] bg-ink py-0.5 pr-1 pl-4 text-on-ink motion-reduce:animate-none">
            <span className="flex-1 py-2">{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="min-h-11 rounded-lg px-4 font-bold underline underline-offset-4 active:opacity-60"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Context>
  );
}
