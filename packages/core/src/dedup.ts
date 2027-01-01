// 按评级证书号判断两条商品的关系（计划第 5 节）。
//
// 先看前一条是不是已经卖出：卖出之后再出现，就是买家转手，是一笔新的成交，不管隔了几天。
// 没卖出的才看时间：同时在售或 14 天内再出现，视为同一件商品（多平台挂单、取消重挂）。
// 同一平台上两个不同卖家同时挂着同一张证书，多半有一个是盗图，交给人看。

export interface CertListing {
  certNo: string;
  firstSeen: Date;
  lastSeen: Date;
  status: 'active' | 'sold' | 'ended' | 'removed' | 'cancelled';
  // 卖出时间。不知道就按 lastSeen 算。
  soldAt?: Date;
  source?: string;
  // 平台内的卖家标识。只在同一平台内比较，不跨平台关联同一个人（docs/compliance.md）。
  sellerKey?: string;
}

export type CertRelation =
  | 'merge' // 同一件商品，合并
  | 'resale' // 转卖，算新的成交
  | 'relist' // 隔了很久重新挂单，还没卖过
  | 'suspect' // 同平台、不同卖家、同时在售：盗图嫌疑，人工确认
  | 'distinct'; // 证书号不同

const WINDOW_MS = 14 * 86_400_000;

export function relateByCert(a: CertListing, b: CertListing): CertRelation {
  if (a.certNo !== b.certNo) return 'distinct';
  const [earlier, later] = a.firstSeen.getTime() <= b.firstSeen.getTime() ? [a, b] : [b, a];

  if (earlier.status === 'sold') {
    const soldAt = earlier.soldAt ?? earlier.lastSeen;
    if (later.firstSeen.getTime() > soldAt.getTime()) return 'resale';
  }

  const overlap = later.firstSeen.getTime() <= earlier.lastSeen.getTime();
  if (overlap && differentSellerOnSamePlatform(a, b)) return 'suspect';
  const gap = later.firstSeen.getTime() - earlier.lastSeen.getTime();
  return overlap || gap <= WINDOW_MS ? 'merge' : 'relist';
}

function differentSellerOnSamePlatform(a: CertListing, b: CertListing): boolean {
  return (
    a.source !== undefined &&
    a.source === b.source &&
    a.sellerKey !== undefined &&
    b.sellerKey !== undefined &&
    a.sellerKey !== b.sellerKey
  );
}
