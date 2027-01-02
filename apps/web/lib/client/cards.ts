'use client';

// 点开一张卡时先记住列表里已有的内容，单卡页不用等接口就能先把卡显示出来。

import type { CardSummary } from '@toreca/search';

const known = new Map<number, CardSummary>();
let insideApp = false;

export function rememberCard(card: CardSummary): void {
  known.set(card.cardId, card);
  insideApp = true;
}
export const recallCard = (cardId: number): CardSummary | undefined => known.get(cardId);
// 单卡页是从站内点进来的，「返回」才能用浏览器的后退；直接打开网址的，返回就去首页
export const openedFromApp = (): boolean => insideApp;
