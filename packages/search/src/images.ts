// 卡面图：引用官网公开卡表里的图片网址，由浏览器直接去加载。
// 我们不下载、不转存（docs/compliance.md「图片与个人信息」）。官网没有的卡返回 null，页面显示素色空卡。

// 页面的安全头只放行这几个来源的图片
export const IMAGE_ORIGINS = ['https://lycee-tcg.com', 'https://www.dbs-cardgame.com'] as const;

// 官网给这些箔押版放的是「?」占位图（2027-01-02 逐张看过）。借同卡号普通版的图，页面上注明是哪张的。
// 以后加卡时如果看到「?」，把卡号补进来
const PLACEHOLDER = new Set(['LO-6406-X', 'LO-6407-X', 'LO-6547-X', 'LO-6549-X']);

export interface CardImage {
  url: string;
  borrowedFrom: string | null; // 借的是哪张卡的图；null 就是这张卡自己的
}

export function cardImage(card: { game: string; cardNo: string; isParallel: boolean }): CardImage | null {
  // リセ：签名、箔押、平行版都有自己的卡号（-S、-X、-V……）
  const lycee = card.game === 'lycee' ? /^(LO-\d{4})(-[A-Z]{1,2})?$/.exec(card.cardNo) : null;
  if (lycee?.[1]) {
    const borrowedFrom = PLACEHOLDER.has(card.cardNo) ? lycee[1] : null;
    return { url: `https://lycee-tcg.com/card/image/${borrowedFrom ?? card.cardNo}.png`, borrowedFrom };
  }
  // フュージョンワールド：平行版和普通版同号，图片名后面加 _p1
  if (card.game === 'dbfw' && /^[A-Z]{1,2}\d{0,2}-\d{2,3}$/.test(card.cardNo)) {
    return { url: `https://www.dbs-cardgame.com/fw/images/cards/card/jp/${card.cardNo}${card.isParallel ? '_p1' : ''}.webp`, borrowedFrom: null };
  }
  return null;
}
