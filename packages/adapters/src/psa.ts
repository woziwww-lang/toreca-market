// PSA Public API：按证书号查卡名、编号、等级（计划第 2 节，A 级）。
// 免费账号每天 100 次，这里默认只用 90 次，留 10 次给手动排查。
// 结果应永久缓存：同一证书号的内容不会变。
//
// 待核对：下面的字段名按 PSA 文档示例整理，第一次拿到真实响应后要对照
// test/fixtures/psa-cert.json 校正（计划第 12 节「PSA 是否返回 pop」）。

import { DailyQuota, QuotaExceededError } from './rate-limit.ts';
import type { FetchLike } from './types.ts';

export const PSA_BASE = 'https://api.psacard.com/publicapi';

export interface PsaCert {
  certNo: string;
  year?: string;
  brand?: string;
  category?: string;
  specId?: number; // PSA 给每个卡片版本的固定编号，标签换写法也不变
  cardNumber?: string;
  subject?: string;
  variety?: string;
  gradeText?: string;
  grade?: number;
  qualifier?: string;
  totalPopulation?: number;
  populationHigher?: number;
  raw: unknown;
}

export interface PsaCertCache {
  get(certNo: string): Promise<PsaCert | null | undefined>;
  set(certNo: string, cert: PsaCert | null): Promise<void>;
}

export class PsaAuthError extends Error {
  constructor() {
    super('PSA API token rejected (401/403)');
    this.name = 'PsaAuthError';
  }
}

export function createPsaClient(opts: {
  token: string;
  fetch?: FetchLike;
  quota?: DailyQuota;
  cache?: PsaCertCache;
  baseUrl?: string;
}) {
  const doFetch = opts.fetch ?? fetch;
  const quota = opts.quota ?? new DailyQuota({ limit: 90 });
  const base = opts.baseUrl ?? PSA_BASE;

  return {
    quota,
    async getCert(certNo: string): Promise<PsaCert | null> {
      if (!/^\d{6,10}$/.test(certNo)) throw new Error(`invalid cert number: ${certNo}`);
      const cached = await opts.cache?.get(certNo);
      if (cached !== undefined) return cached;
      if (!quota.tryUse()) throw new QuotaExceededError('psa');

      const res = await doFetch(`${base}/cert/GetByCertNumber/${certNo}`, {
        headers: { authorization: `bearer ${opts.token}`, accept: 'application/json' },
      });
      if (res.status === 401 || res.status === 403) throw new PsaAuthError();
      if (res.status === 404) {
        await opts.cache?.set(certNo, null);
        return null;
      }
      if (!res.ok) throw new Error(`PSA API ${res.status}`);

      const cert = parsePsaCert(certNo, await res.json());
      await opts.cache?.set(certNo, cert);
      return cert;
    },
  };
}

export function parsePsaCert(certNo: string, body: unknown): PsaCert | null {
  const root = asRecord(body);
  const c = asRecord(root?.['PSACert']) ?? root;
  if (!c || (c['CertNumber'] === undefined && c['Subject'] === undefined)) return null;

  const gradeText = str(c['CardGrade']) ?? str(c['GradeDescription']);
  const { grade, qualifier } = parseGradeText(gradeText);
  return {
    certNo: str(c['CertNumber']) ?? certNo,
    year: str(c['Year']),
    brand: str(c['Brand']),
    category: str(c['Category']),
    specId: num(c['SpecID']),
    cardNumber: str(c['CardNumber']),
    subject: str(c['Subject']),
    variety: str(c['Variety']),
    gradeText,
    grade,
    qualifier,
    totalPopulation: num(c['TotalPopulation']),
    populationHigher: num(c['PopulationHigher']),
    raw: body,
  };
}

// 「GEM MT 10」→ 10；「NM-MT 8.5」→ 8.5；「MINT 9 (OC)」→ 9 + OC；「AUTHENTIC」→ AUTH。
export function parseGradeText(text: string | undefined): { grade?: number; qualifier?: string } {
  if (!text) return {};
  const upper = text.toUpperCase();
  const qualifier = /\b(OC|ST|PD|OF|MK|MC)\b/.exec(upper)?.[1] ?? (/AUTHENTIC|\bAUTH\b/.test(upper) ? 'AUTH' : undefined);
  const m = /(10|[1-9](?:\.5)?)(?![0-9])/.exec(upper);
  return { grade: m ? Number(m[1]) : undefined, qualifier };
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : undefined;
}

function str(v: unknown): string | undefined {
  if (typeof v === 'string') return v.trim() || undefined;
  if (typeof v === 'number') return String(v);
  return undefined;
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}
