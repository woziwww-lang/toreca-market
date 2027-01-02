import { Suspense } from 'react';
import { BackButton } from './back-button.tsx';
import { CardView } from './card-view.tsx';
import { Main } from './main.tsx';
import { TopBar } from './top-bar.tsx';

// 单卡页的整个画面。直接打开网址时是独立一页，从列表点进来时盖在列表上面
export function CardScreen({ over = false }: { over?: boolean }) {
  return (
    <div className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-20">
      <TopBar start={<BackButton />} />
      <Main id={over ? 'card-main' : 'main'}>
        <Suspense>
          <CardView />
        </Suspense>
      </Main>
    </div>
  );
}
