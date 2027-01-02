'use client';

// 点「返回」时，大卡飞回列表里原来的位置。
// 浏览器的后退不会触发 React 的转场动画，所以在这里自己做。只用在页面上的返回键：
// iPhone 从左缘滑动返回时系统自带动画，再加一遍会播两次。

const FRAME = 8;
const GIVE_UP = 400; // 毫秒。列表迟迟没出来就不等了，直接切换

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function findTile(key: string): HTMLElement | null {
  const [cardId = ''] = key.split(':');
  // 中途换过版本时，列表里可能没有现在这张，那就只是切换，不飞
  return document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(key)}"]`) ?? document.querySelector<HTMLElement>(`[data-tile^="${CSS.escape(cardId)}:"]`);
}

export async function goBackWithMotion(back: () => void): Promise<void> {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (!hero) return back();
  const key = hero.dataset['hero'] ?? '';

  async function leave(from: HTMLElement): Promise<HTMLElement | null> {
    back();
    for (let t = 0; t < GIVE_UP && from.isConnected; t += FRAME) await wait(FRAME);
    const tile = findTile(key);
    tile?.closest('a')?.focus({ preventScroll: true }); // 焦点回到刚才点开的那张
    return tile;
  }
  if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    await leave(hero);
    return;
  }

  const root = document.documentElement;
  let tile: HTMLElement | null = null;
  hero.style.viewTransitionName = 'hero';
  root.dataset['nav'] = 'back';

  const transition = document.startViewTransition(async () => {
    tile = await leave(hero);
    if (tile) tile.style.viewTransitionName = 'hero';
  });
  void transition.finished
    .catch(() => {})
    .finally(() => {
      tile?.style.removeProperty('view-transition-name');
      delete root.dataset['nav'];
    });
}
