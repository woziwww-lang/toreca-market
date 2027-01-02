'use client';

// 点开时卡从列表飞到大卡的位置，点「返回」时原路飞回。
// 列表一直在单卡页下面没拆，两头同时都在，React 自带的转场配不上对，所以在这里自己做。
// 浏览器的后退、iPhone 从左缘滑动返回不走这里：系统自带动画，再加一遍会播两次。

const FRAME = 8;
const GIVE_UP = 300; // 毫秒。等动画的那一头出现；太久就不飞了，直接切换

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const canFly = () => 'startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero = () => document.querySelector<HTMLElement>('[data-hero]');

// from 飞到 to。act 切换页面；until 说明切换好了没有
function fly(from: HTMLElement, act: () => void, until: () => boolean, to: () => HTMLElement | null): void {
  let target: HTMLElement | null = null;
  from.style.viewTransitionName = 'hero';
  const transition = document.startViewTransition(async () => {
    act();
    for (let t = 0; t < GIVE_UP && !until(); t += FRAME) await wait(FRAME);
    from.style.removeProperty('view-transition-name');
    target = to();
    if (target) target.style.viewTransitionName = 'hero';
  });
  void transition.finished
    .catch(() => {})
    .finally(() => {
      target?.style.removeProperty('view-transition-name');
      delete document.documentElement.dataset['nav'];
    });
}

// 换网址的那一刻，iPhone 会给列表拍一张截图，滑动返回时先放这张。
// 所以换网址之前，列表要已经是返回后的样子：框已经在这张卡上，卡也从按下的位置弹回来了，不然截图撤掉时会跳一下。
export function openWithMotion(tile: HTMLElement | null, open: () => void): void {
  if (!tile) return open();
  tile.dataset['settled'] = '';
  setTimeout(() => delete tile.dataset['settled'], 600);
  // 先画满两帧再换网址，约 0.03 秒，手上感觉不到
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (canFly()) fly(tile, open, () => hero() !== null, hero);
      else open();
    }),
  );
}

export function backWithMotion(back: () => void): void {
  const from = hero();
  if (!from || !canFly()) return back();
  const key = from.dataset['hero'] ?? '';
  document.documentElement.dataset['nav'] = 'back'; // 返回比打开快
  fly(from, back, () => !from.isConnected, () => findTile(key));
}

// 中途换过版本或等级时，列表里可能没有现在这张，那就只是切换，不飞
function findTile(key: string): HTMLElement | null {
  const [cardId = ''] = key.split(':');
  return document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(key)}"]`) ?? document.querySelector<HTMLElement>(`[data-tile^="${CSS.escape(cardId)}:"]`);
}
