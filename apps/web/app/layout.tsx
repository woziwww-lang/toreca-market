import type { ReactNode } from 'react';
import './globals.css';

// 真正的 <html> 在 [locale]/layout.tsx，那里才知道语言
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
