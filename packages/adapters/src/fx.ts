// 汇率：欧洲央行每个工作日公布的参考汇率，经 Frankfurter 的公开接口取（免费、不用密钥）。
// https://frankfurter.dev/v1/  只用来把美元、人民币价格换算成日元做参考，不用于结算。

import type { FetchLike } from './types.ts';

export const FX_API = 'https://api.frankfurter.dev/v1';
export const FX_PAIRS = ['USDJPY', 'CNYJPY'] as const;
export type FxPair = (typeof FX_PAIRS)[number];

export interface FxRate {
  day: string; // 央行公布日（YYYY-MM-DD）。周末和假日没有新数据，会拿到上一个工作日的
  pair: FxPair;
  rate: number; // 1 单位外币 = 多少日元
  source: 'ecb';
}

export async function fetchFxRates(doFetch: FetchLike = fetch, baseUrl = FX_API): Promise<FxRate[]> {
  const out: FxRate[] = [];
  for (const pair of FX_PAIRS) {
    const base = pair.slice(0, 3);
    const res = await doFetch(`${baseUrl}/latest?base=${base}&symbols=JPY`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`FX API ${res.status}`);
    out.push(parseFxRate(pair, await res.json()));
  }
  return out;
}

export function parseFxRate(pair: FxPair, body: unknown): FxRate {
  const b = (body ?? {}) as { base?: unknown; date?: unknown; rates?: { JPY?: unknown } };
  const rate = b.rates?.JPY;
  const day = b.date;
  if (b.base !== pair.slice(0, 3)) throw new Error(`FX API: unexpected base for ${pair}`);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`FX API: bad date for ${pair}`);
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) throw new Error(`FX API: bad rate for ${pair}`);
  return { day, pair, rate, source: 'ecb' };
}
