// 三个定时任务。外部客户端和数据库都由参数传入，方便测试。

import { decide, parseTitle } from '@toreca/core';
import { createEbayClient, createPsaClient, DailyQuota, QuotaExceededError } from '@toreca/adapters';
import type { FetchLike } from '@toreca/adapters';
import type { Db } from './db.ts';
import { mapCertToCard } from './psa-mapping.ts';
import {
  addUsage,
  ensureSku,
  linkListingsByCert,
  loadCards,
  pendingPsaCerts,
  purgeStaleEbay,
  refreshStats,
  saveCert,
  upsertEbayListing,
  usedToday,
} from './repo.ts';

export interface Log {
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
}

export interface JobContext {
  db: Db;
  now: () => Date;
  log: Log;
  fetch?: FetchLike;
}

export const PSA_DAILY_LIMIT = 90;
export const EBAY_DAILY_LIMIT = 4_000;

// 查还没核验过的 PSA 证书号；精确对上标签的自动归卡，并把对应商品归到该规格
export async function runPsaCerts(ctx: JobContext, token: string): Promise<{ checked: number; linked: number }> {
  const now = ctx.now();
  const quota = new DailyQuota({ limit: PSA_DAILY_LIMIT, used: await usedToday(ctx.db, 'psa', now) });
  const certs = await pendingPsaCerts(ctx.db, quota.remaining);
  if (certs.length === 0) return { checked: 0, linked: 0 };

  const psa = createPsaClient({ token, quota, fetch: ctx.fetch });
  const cards = await loadCards(ctx.db);
  const before = quota.used;
  let checked = 0;
  let linked = 0;
  try {
    for (const certNo of certs) {
      const cert = await psa.getCert(certNo);
      checked++;
      const card = cert ? mapCertToCard(cert, cards) : undefined;
      const skuId = card ? await ensureSku(ctx.db, card.cardId, 'PSA', cert?.grade, cert?.qualifier) : null;
      await saveCert(ctx.db, certNo, cert, skuId, now);
      if (skuId !== null) linked += await linkListingsByCert(ctx.db, certNo, skuId);
      else if (cert) ctx.log.warn('psa cert not mapped to a card', { certNo, cardNumber: cert.cardNumber, variety: cert.variety });
    }
  } catch (e) {
    if (!(e instanceof QuotaExceededError)) throw e;
    ctx.log.warn('psa daily quota reached');
  } finally {
    await addUsage(ctx.db, 'psa', quota.used - before, now);
  }
  return { checked, linked };
}

// eBay：按上架时间扫描，只写 ebay_listing（仅展示），然后删掉超过 6 小时的
export async function runEbaySweep(
  ctx: JobContext,
  creds: { clientId: string; clientSecret: string; marketplaceId?: string },
  queries: readonly string[],
): Promise<{ fetched: number; matched: number; purged: number }> {
  const now = ctx.now();
  const quota = new DailyQuota({ limit: EBAY_DAILY_LIMIT, used: await usedToday(ctx.db, 'ebay_browse', now) });
  const ebay = createEbayClient({ ...creds, quota, fetch: ctx.fetch, now: () => ctx.now().getTime() });
  const cards = await loadCards(ctx.db);
  const before = quota.used;
  let fetched = 0;
  let matched = 0;
  try {
    for (const q of queries) {
      const items = await ebay.searchNewlyListed(q);
      fetched += items.length;
      for (const item of items) {
        const d = decide(parseTitle(item.title), cards);
        const skuId =
          d.kind === 'auto'
            ? await ensureSku(ctx.db, d.target.cardId, d.target.grader, d.target.grade, d.target.qualifier)
            : null;
        if (skuId !== null) matched++;
        await upsertEbayListing(ctx.db, item, skuId);
      }
    }
  } catch (e) {
    if (!(e instanceof QuotaExceededError)) throw e;
    ctx.log.warn('ebay daily quota reached');
  } finally {
    await addUsage(ctx.db, 'ebay_browse', quota.used - before, now);
  }
  const purged = await purgeStaleEbay(ctx.db, ctx.now());
  return { fetched, matched, purged };
}

export async function runRefreshStats(ctx: JobContext): Promise<void> {
  await refreshStats(ctx.db);
}
