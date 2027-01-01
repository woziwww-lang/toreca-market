// 定时任务。外部客户端和数据库都由参数传入，方便测试。
// eBay 不在这里：它只在网页上实时查、不落库（docs/compliance.md）。

import { isValidGrade } from '@toreca/core';
import { createPsaClient, DailyQuota, fetchFxRates, QuotaExceededError } from '@toreca/adapters';
import type { FetchLike } from '@toreca/adapters';
import type { Db } from './db.ts';
import { mapCertToCard } from './psa-mapping.ts';
import {
  addUsage,
  ensureSku,
  linkListingsByCert,
  loadCards,
  pendingPsaCerts,
  refreshStats,
  saveCert,
  savePsaSpecId,
  upsertFxRates,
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
      // 没见过的档位不硬塞进现有规格（数据库的外键也会拒绝），证书照样存下
      const gradeOk = cert !== null && isValidGrade('PSA', cert.grade, cert.qualifier);
      const skuId = card && gradeOk ? await ensureSku(ctx.db, card.cardId, 'PSA', cert.grade, cert.qualifier) : null;
      if (card && cert?.specId !== undefined && card.psaSpecId === undefined) {
        await savePsaSpecId(ctx.db, card.cardId, cert.specId);
        card.psaSpecId = cert.specId;
      }
      await saveCert(ctx.db, certNo, cert, skuId, now);
      if (skuId !== null) linked += await linkListingsByCert(ctx.db, certNo, skuId);
      else if (cert) {
        ctx.log.warn('psa cert not mapped', { certNo, cardNumber: cert.cardNumber, variety: cert.variety, grade: cert.gradeText });
      }
    }
  } catch (e) {
    if (!(e instanceof QuotaExceededError)) throw e;
    ctx.log.warn('psa daily quota reached');
  } finally {
    await addUsage(ctx.db, 'psa', quota.used - before, now);
  }
  return { checked, linked };
}

// 欧洲央行参考汇率，每个工作日一条；周末重复拿到的是同一天，覆盖写入
export async function runFxRate(ctx: JobContext): Promise<{ days: string[] }> {
  const rates = await fetchFxRates(ctx.fetch);
  await upsertFxRates(ctx.db, rates);
  return { days: [...new Set(rates.map((r) => r.day))] };
}

export async function runRefreshStats(ctx: JobContext): Promise<void> {
  await refreshStats(ctx.db);
}
