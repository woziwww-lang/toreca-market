'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CheckIcon } from './icons.tsx';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'plain' | 'on';
  // busy：转圈，不能再点，但不变灰；done：打勾，由调用方 1.5 秒后改回 idle
  state?: 'idle' | 'busy' | 'done';
  children: ReactNode;
};

const VARIANT = { primary: 'btn-primary', plain: 'btn-plain', on: 'btn-on' } as const;

export function Button({ variant = 'primary', state = 'idle', className = '', onClick, children, ...rest }: Props) {
  const busy = state === 'busy';
  return (
    <button
      type="button"
      aria-disabled={busy || undefined}
      className={`btn key ${state === 'done' ? 'btn-done' : VARIANT[variant]} ${className}`}
      onClick={busy ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {busy && <span className="spinner" aria-hidden />}
      {state === 'done' && <CheckIcon width="18" height="18" />}
      {children}
    </button>
  );
}
