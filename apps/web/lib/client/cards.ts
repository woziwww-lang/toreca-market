'use client';

// 点开一张卡时先记住列表里已有的内容，单卡页不用等接口就能先显示出来。

import type { CardSummary, SkuSummary } from '@toreca/search';

interface Known {
  card: CardSummary;
  sku?: SkuSummary | undefined; // 列表里显示的那个等级
}

const known = new Map<number, Known>();
let insideApp = false;

export function rememberCard(card: CardSummary, sku?: SkuSummary): void {
  known.set(card.cardId, { card, sku });
  insideApp = true;
}
export const recallCard = (cardId: number): Known | undefined => known.get(cardId);
// 单卡页是从站内点进来的，「返回」才能用浏览器的后退；直接打开网址的，返回就去首页
export const openedFromApp = (): boolean => insideApp;

export const cardPath = (cardId: number): string => `/api/v1/cards/${cardId}`;
