// 按 PSA 证书号去重（计划第 5 节）：
// 两条商品同时在售、或前一条结束后 14 天内出现后一条，视为同一件商品在多平台挂单，合并。
// 前一条已售出、之后超过 14 天又上架，视为转卖：算一次新的成交，并标记 resale。

export interface CertListing {
  certNo: string;
  firstSeen: Date;
  lastSeen: Date;
  status: 'active' | 'sold' | 'ended' | 'removed';
}

export type CertRelation = 'merge' | 'resale' | 'relist' | 'distinct';

const WINDOW_MS = 14 * 86_400_000;

export function relateByCert(a: CertListing, b: CertListing): CertRelation {
  if (a.certNo !== b.certNo) return 'distinct';
  const [earlier, later] = a.firstSeen.getTime() <= b.firstSeen.getTime() ? [a, b] : [b, a];
  const overlap = later.firstSeen.getTime() <= earlier.lastSeen.getTime();
  const gap = later.firstSeen.getTime() - earlier.lastSeen.getTime();
  if (overlap || gap <= WINDOW_MS) return 'merge';
  return earlier.status === 'sold' ? 'resale' : 'relist';
}
