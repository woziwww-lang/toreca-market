// 去各平台搜索：只生成网址，由用户自己点开。我们的服务器不访问这些平台（docs/compliance.md）。

import type { CardSummary } from '@toreca/search';
import { printedNo } from './format.ts';

export type KeywordMode = 'name' | 'number';

// 卖家标题里的写法，不是界面文字，所以固定是日文
const SELLER_WORDS = { FOIL_STAMPED: 'サイン', AUTOGRAPH: '直筆サイン', FOIL: '箔押し' } as const;

// 「Scarlet・斑鳩・ウィスタリア」这种名字，卖家一般只写有汉字的那一段
export function shortName(character: string): string {
  const parts = character.split('・');
  return parts.length > 1 ? (parts.find((p) => /\p{Script=Han}/u.test(p)) ?? character) : character;
}

// 默认按名字搜：卖家常把 LO-6408-S 写成 LO-6408，只按完整卡号搜会漏
export function searchKeyword(card: CardSummary, grade: { grader: string; gradeCode: string } | null, mode: KeywordMode): string {
  const no = printedNo(card.cardNo);
  const graded = grade && grade.grader !== 'RAW' ? `${grade.grader}${grade.gradeCode.replace(/-.*/, '')}` : '';
  if (mode === 'number' && no) return [no, card.isParallel ? 'パラレル' : '', graded].filter(Boolean).join(' ');

  const name = card.characters[0] ? shortName(card.characters[0]) : card.nameJa.replace(/「.*|★/g, '').trim();
  const words =
    card.game === 'dbfw'
      ? [card.nameJa.includes('エナジーマーカー') ? 'エナジーマーカー' : '', name, card.isParallel ? 'パラレル' : '']
      : [name, card.rarity ?? 'リセ', card.signatureKind ? SELLER_WORDS[card.signatureKind] : '', card.finish ? SELLER_WORDS[card.finish] : ''];
  return [...words, graded].filter(Boolean).join(' ');
}

export interface PlatformLink {
  name: string;
  onSale: string;
  sold?: string;
}

export function mercariUrl(keyword: string, sold = false): string {
  return `https://jp.mercari.com/search?${new URLSearchParams({ keyword, status: sold ? 'sold_out' : 'on_sale' })}`;
}

export function platformLinks(keyword: string): PlatformLink[] {
  const q = encodeURIComponent(keyword);
  return [
    { name: 'メルカリ', onSale: mercariUrl(keyword), sold: mercariUrl(keyword, true) },
    { name: 'ヤフオク!', onSale: `https://auctions.yahoo.co.jp/search/search?p=${q}`, sold: `https://auctions.yahoo.co.jp/closedsearch/closedsearch?p=${q}` },
    { name: 'Yahoo!フリマ', onSale: `https://paypayfleamarket.yahoo.co.jp/search/${q}` },
    { name: 'ラクマ', onSale: `https://fril.jp/s?query=${q}` },
    { name: 'スニダン', onSale: `https://snkrdunk.com/search?keywords=${q}` },
    { name: 'eBay', onSale: `https://www.ebay.com/sch/i.html?_nkw=${q}`, sold: `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Complete=1&LH_Sold=1` },
  ];
}
