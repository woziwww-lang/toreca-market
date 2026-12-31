// eBay Browse API（计划第 2 节，A 级·仅展示）。
//
// 许可协议的限制在类型和函数层面落实：
// - 返回 EbayListing，不是 ListingDraft，进不了 price_point / sku_stats / 模型特征
// - 展示数据不能比 eBay 站上旧 6 小时以上：isDisplayable() 过滤
// - 不存原始快照；商品下架后由调用方从 ebay_listing 表删除
// - 公开展示时必须和其他平台分开，不能混排

import { DailyQuota, QuotaExceededError } from './rate-limit.ts';
import type { FetchLike } from './types.ts';

export const EBAY_API = 'https://api.ebay.com';
const SCOPE = 'https://api.ebay.com/oauth/api_scope';
const SIX_HOURS_MS = 6 * 3_600_000;

export interface EbayListing {
  itemId: string;
  title: string;
  price?: number;
  currency?: string;
  url: string;
  imageUrl?: string;
  sellerUsername?: string;
  itemCreatedAt?: Date;
  fetchedAt: Date;
}

export function isDisplayable(item: EbayListing, now: Date = new Date()): boolean {
  return now.getTime() - item.fetchedAt.getTime() <= SIX_HOURS_MS;
}

export function createEbayClient(opts: {
  clientId: string;
  clientSecret: string;
  marketplaceId?: string;
  fetch?: FetchLike;
  quota?: DailyQuota;
  now?: () => number;
  baseUrl?: string;
}) {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const quota = opts.quota ?? new DailyQuota({ limit: 4_000, now });
  const base = opts.baseUrl ?? EBAY_API;
  let token: { value: string; expiresAt: number } | undefined;

  async function appToken(): Promise<string> {
    if (token && token.expiresAt - 60_000 > now()) return token.value;
    const basic = Buffer.from(`${opts.clientId}:${opts.clientSecret}`).toString('base64');
    const res = await doFetch(`${base}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: SCOPE }).toString(),
    });
    if (!res.ok) throw new Error(`eBay token ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: now() + body.expires_in * 1000 };
    return token.value;
  }

  return {
    quota,
    // 关注卡合并成少数几个扫描查询，按上架时间倒序，每 15 分钟一次（计划第 3、5 节）。
    async searchNewlyListed(q: string, limit = 200): Promise<EbayListing[]> {
      if (!quota.tryUse()) throw new QuotaExceededError('ebay_browse');
      const params = new URLSearchParams({ q, sort: 'newlyListed', limit: String(Math.min(limit, 200)) });
      const res = await doFetch(`${base}/buy/browse/v1/item_summary/search?${params}`, {
        headers: {
          authorization: `Bearer ${await appToken()}`,
          'x-ebay-c-marketplace-id': opts.marketplaceId ?? 'EBAY_US',
        },
      });
      if (!res.ok) throw new Error(`eBay search ${res.status}`);
      return parseItemSummaries(await res.json(), new Date(now()));
    },
  };
}

export function parseItemSummaries(body: unknown, fetchedAt: Date): EbayListing[] {
  const items = (body as { itemSummaries?: unknown[] } | null)?.itemSummaries ?? [];
  const out: EbayListing[] = [];
  for (const it of items) {
    const i = it as Record<string, any>;
    if (typeof i['itemId'] !== 'string' || typeof i['title'] !== 'string') continue;
    const value = Number(i['price']?.value);
    out.push({
      itemId: i['itemId'],
      title: i['title'],
      price: Number.isFinite(value) ? value : undefined,
      currency: i['price']?.currency,
      url: i['itemWebUrl'] ?? `https://www.ebay.com/itm/${i['itemId']}`,
      imageUrl: i['image']?.imageUrl,
      sellerUsername: i['seller']?.username,
      itemCreatedAt: i['itemCreationDate'] ? new Date(i['itemCreationDate']) : undefined,
      fetchedAt,
    });
  }
  return out;
}
