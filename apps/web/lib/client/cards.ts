'use client';

// 点开一张卡时先记住列表里已有的内容，单卡页不用等接口就能先显示出来。

import type { CardSummary, SkuSummary } from '@toreca/search';

interface Known {
  card: CardSummary;
  sku?: SkuSummary | undefined; // 列表里显示的那个等级
}

const known = new Map<number, Known>();
let insideApp = false;
let opener: { el: HTMLElement; byPointer: boolean } | null = null;

export function rememberCard(card: CardSummary, sku?: SkuSummary): void {
  known.set(card.cardId, { card, sku });
  insideApp = true;
}
// 记住是从列表里哪张点开的，关掉单卡页时焦点回到它。
// 手指、鼠标点开的不画焦点框：那个框返回后才出现，滑动返回时会看到它跳一下。位置由列表自己的框标出
export function rememberOpener(el: HTMLElement, byPointer: boolean): void {
  opener = { el, byPointer };
}
export function focusOpener(): void {
  const from = opener;
  opener = null;
  if (!from?.el.isConnected) return;
  if (from.byPointer) {
    from.el.dataset['quiet'] = '';
    from.el.addEventListener('blur', () => delete from.el.dataset['quiet'], { once: true });
  }
  from.el.focus({ preventScroll: true });
}
export const recallCard = (cardId: number): Known | undefined => known.get(cardId);
// 单卡页是从站内点进来的，「返回」才能用浏览器的后退；直接打开网址的，返回就去首页
export const openedFromApp = (): boolean => insideApp;

export const cardPath = (cardId: number): string => `/api/v1/cards/${cardId}`;
