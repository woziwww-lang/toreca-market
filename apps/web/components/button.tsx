import type { ButtonHTMLAttributes } from 'react';

const STYLE = {
  primary: 'bg-navy text-on-navy font-semibold hover:opacity-90',
  outline: 'border border-navy text-navy font-semibold hover:bg-tint',
} as const;

export function Button({ variant = 'primary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof STYLE }) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-5 disabled:cursor-not-allowed disabled:opacity-50 ${STYLE[variant]} ${className}`}
      {...rest}
    />
  );
}
