// 数据源接口（计划第 3 节）。adapter 只管「怎么拿」和「怎么解析」，
// 调度、限速、快照、重试都在公共层。

export type SourceId = 'psa' | 'ebay_browse' | 'yuyutei' | 'shop' | 'aucfan' | 'manual' | 'extension';

// A 官方 API 或授权；B 公开页面低频；C 只允许用户侧自用。
export type Tier = 'A' | 'B' | 'C';

// 这条数据是怎么来的。extension 的数据只自用：不展示给别人、不送进 LLM。
export type CollectedVia = 'api' | 'public_page' | 'extension' | 'licensed' | 'manual';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface CardQuery {
  keywords: string[];
  cardNos?: string[];
}

export interface RawRef {
  source: SourceId;
  url: string;
  sourceItemId?: string;
}

export interface RawSnapshot {
  ref: RawRef;
  fetchedAt: Date;
  status: number;
  contentType: string;
  body: string;
}

// 进价格表的商品草稿。eBay 数据故意不用这个类型（见 ebay.ts）。
export interface ListingDraft {
  source: Exclude<SourceId, 'ebay_browse'>;
  collectedVia: CollectedVia;
  sourceItemId: string;
  url: string;
  title: string;
  price: number;
  currency: string;
  shippingJpy?: number;
  status: 'active' | 'sold' | 'ended' | 'removed';
  observedAt: Date;
  certNo?: string;
  sellerDisplayName?: string;
}

export interface SourceAdapter {
  id: SourceId;
  tier: Tier;
  limits: { rps: number; daily?: number };
  discover(q: CardQuery): AsyncIterable<RawRef>;
  fetch(ref: RawRef): Promise<RawSnapshot>;
  parse(s: RawSnapshot): ListingDraft[];
}
