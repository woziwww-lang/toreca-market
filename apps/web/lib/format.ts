import type { CardSummary } from '@toreca/search';

// 「¥98,000」：三种语言写法一致，半角
export function yen(n: number): string {
  return `¥${Math.round(n).toLocaleString('en-US')}`;
}

export type VersionKey = 'PARALLEL' | 'FOIL_STAMPED' | 'AUTOGRAPH' | 'FOIL' | 'TOP_PRIZE' | 'TWO_LOSS_AWARD' | 'SET' | 'NORMAL';

// 说明「是哪个版本」的词，显示时接在稀有度后面。什么特别之处都没有、又没有稀有度时写「普通版」，不留空
export function versionKeys(card: Pick<CardSummary, 'rarity' | 'isParallel' | 'finish' | 'signatureKind' | 'distribution'>): VersionKey[] {
  const keys: VersionKey[] = [];
  if (card.isParallel) keys.push('PARALLEL');
  if (card.signatureKind) keys.push(card.signatureKind);
  if (card.finish) keys.push(card.finish);
  if (card.distribution === 'TOP_PRIZE' || card.distribution === 'TWO_LOSS_AWARD' || card.distribution === 'SET') keys.push(card.distribution);
  if (keys.length === 0 && !card.rarity) keys.push('NORMAL');
  return keys;
}

// 御所院冬樺「あざらし財閥の令嬢」→ あざらし財閥の令嬢。同角色同稀有度的卡只能靠它分
export function epithet(nameJa: string): string | null {
  return /「(.+)」/.exec(nameJa)?.[1] ?? null;
}

// 活动赠品的编号是我们自己起的（MARKER-…），不是印在卡上的卡号，不当卡号显示
export function printedNo(cardNo: string): string | null {
  return cardNo.startsWith('MARKER-') ? null : cardNo;
}
