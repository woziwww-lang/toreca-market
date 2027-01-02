// 卡面图：引用官网公开卡表里的图片网址，由浏览器直接去加载。
// 我们不下载、不转存（docs/compliance.md「图片与个人信息」）。官网没有的卡返回 null，页面显示素色空卡。

import type { CardSummary } from './cards.ts';

// 页面的安全头只放行这几个来源的图片
export const IMAGE_ORIGINS = ['https://lycee-tcg.com', 'https://www.dbs-cardgame.com'] as const;

export function cardImageUrl(card: Pick<CardSummary, 'game' | 'cardNo' | 'isParallel'>): string | null {
  // リセ：签名、箔押、平行版都有自己的卡号（-S、-X、-V……）
  if (card.game === 'lycee' && /^LO-\d{4}(-[A-Z]{1,2})?$/.test(card.cardNo)) {
    return `https://lycee-tcg.com/card/image/${card.cardNo}.png`;
  }
  // フュージョンワールド：平行版和普通版同号，图片名后面加 _p1
  if (card.game === 'dbfw' && /^[A-Z]{1,2}\d{0,2}-\d{2,3}$/.test(card.cardNo)) {
    return `https://www.dbs-cardgame.com/fw/images/cards/card/jp/${card.cardNo}${card.isParallel ? '_p1' : ''}.webp`;
  }
  return null;
}
