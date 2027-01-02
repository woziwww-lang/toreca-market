import { setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { BrowseShell } from '@/components/browse-shell.tsx';
import { Main } from '@/components/main.tsx';
import { SearchBox } from '@/components/search-box.tsx';
import { TopBar } from '@/components/top-bar.tsx';
import type { Locale } from '@/i18n/locales.ts';

type Props = { children: ReactNode; card: ReactNode; params: Promise<{ locale: string }> };

// 首页和搜索页共用一个页头，来回切换时搜索框不重建，手机键盘不会收起来。
// card 是点开的那张卡，盖在列表上面（@card 目录）
export default async function BrowseLayout({ children, card, params }: Props) {
  setRequestLocale((await params).locale as Locale); // 漏了这句，页面会变成动态的
  return (
    <>
      <BrowseShell>
        <TopBar>
          <SearchBox />
        </TopBar>
        <Main>{children}</Main>
      </BrowseShell>
      {card}
    </>
  );
}
