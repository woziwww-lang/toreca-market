import type { CardSummary } from '@toreca/search';

// 大卡的五种光。真卡上能看出工艺不同，这里也要看得出来：
// plain 没写稀有度、PR：塑料壳的淡白光；rare 有稀有度：一道彩虹光；
// sign 签名卡：金色的光（官网的图上没有印签名，标不出位置）；foil 箔押：整面彩光；parallel 平行版：只有边框闪
export type Gloss = 'plain' | 'rare' | 'sign' | 'foil' | 'parallel';

export function glossOf(card: Pick<CardSummary, 'rarity' | 'isParallel' | 'finish' | 'signatureKind'>): Gloss {
  if (card.signatureKind) return 'sign';
  if (card.finish) return 'foil';
  if (card.isParallel) return 'parallel';
  return card.rarity && card.rarity !== 'PR' ? 'rare' : 'plain';
}
