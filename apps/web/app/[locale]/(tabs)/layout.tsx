import type { ReactNode } from 'react';
import { TabBar } from '@/components/nav.tsx';

// 首页、搜索、设置：手机上底部有标签栏
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-20">{children}</div>
      <TabBar />
    </>
  );
}
