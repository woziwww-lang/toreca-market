// 价格统计：中位数、MAD 异常值、经验贝叶斯参考价（计划第 6、8 节）。
// 所有计算在对数价格上做：卡价是乘法变化，log 后更接近正态。

export function median(xs: readonly number[]): number {
  if (xs.length === 0) throw new Error('median of empty array');
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

export function mad(xs: readonly number[]): number {
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
}

export interface Sale {
  priceJpy: number;
  at: Date;
}

const DAY_MS = 86_400_000;

// 取「最近 10 笔」和「180 天内」两组中较多的一组。
export function outlierWindow(sales: readonly Sale[], now: Date): Sale[] {
  const sorted = [...sales].sort((a, b) => b.at.getTime() - a.at.getTime());
  const last10 = sorted.slice(0, 10);
  const recent = sorted.filter((s) => now.getTime() - s.at.getTime() <= 180 * DAY_MS);
  return recent.length > last10.length ? recent : last10;
}

// 修正 z 分数 0.6745·|x−中位数|/MAD > 3.5 视为异常。样本少于 minN 时不自动标记。
// 对数 MAD 设下限 0.1（约 10% 的正常价格波动）：几笔成交价很接近时，
// 不设下限会把 +30% 的正常成交也判成异常。
export function outlierFlags(prices: readonly number[], minN = 5, madFloor = 0.1): boolean[] {
  if (prices.length < minN) return prices.map(() => false);
  const logs = prices.map(Math.log);
  const m = median(logs);
  const d = Math.max(mad(logs), madFloor);
  return logs.map((x) => (0.6745 * Math.abs(x - m)) / d > 3.5);
}

export interface GroupPrior {
  mu0: number; // 组内各规格对数均价的均值
  tau2: number; // 规格之间的方差
  sigma2: number; // 同一规格内单笔成交的方差
  nSkus: number;
}

const MIN_VARIANCE = 0.01;

// 用「系列 × 稀有度 × 评级」组内各规格的成交，按矩估计拟合先验。
export function fitGroupPrior(skuSales: ReadonlyArray<readonly number[]>): GroupPrior {
  const groups = skuSales.filter((g) => g.length > 0).map((g) => g.map(Math.log));
  if (groups.length === 0) throw new Error('no sales to fit prior');
  const means = groups.map(mean);
  const mu0 = mean(means);

  let ss = 0;
  let df = 0;
  for (const g of groups) {
    const gm = mean(g);
    for (const x of g) ss += (x - gm) ** 2;
    df += g.length - 1;
  }
  const sigma2 = Math.max(df > 0 ? ss / df : MIN_VARIANCE, MIN_VARIANCE);

  const avgN = mean(groups.map((g) => g.length));
  const betweenVar = means.length > 1 ? variance(means) : 0;
  const tau2 = Math.max(betweenVar - sigma2 / avgN, MIN_VARIANCE);

  return { mu0, tau2, sigma2, nSkus: groups.length };
}

export type Estimate =
  | { status: 'ok'; estimateJpy: number; lowJpy: number; highJpy: number; n: number }
  | { status: 'insufficient'; lowJpy: number; highJpy: number; n: number };

const Z80 = 1.2816;

// 正态-正态收缩：成交越少越靠近组先验。区间是下一笔成交的 80% 预测区间。
export function shrinkEstimate(prices: readonly number[], prior: GroupPrior, minN = 3): Estimate {
  const n = prices.length;
  if (n < minN) {
    const sd = Math.sqrt(prior.tau2 + prior.sigma2);
    return {
      status: 'insufficient',
      lowJpy: Math.round(Math.exp(prior.mu0 - Z80 * sd)),
      highJpy: Math.round(Math.exp(prior.mu0 + Z80 * sd)),
      n,
    };
  }
  const ybar = mean(prices.map(Math.log));
  const precision = 1 / prior.tau2 + n / prior.sigma2;
  const postMean = (prior.mu0 / prior.tau2 + (n * ybar) / prior.sigma2) / precision;
  const predSd = Math.sqrt(1 / precision + prior.sigma2);
  return {
    status: 'ok',
    estimateJpy: Math.round(Math.exp(postMean)),
    lowJpy: Math.round(Math.exp(postMean - Z80 * predSd)),
    highJpy: Math.round(Math.exp(postMean + Z80 * predSd)),
    n,
  };
}

// 页面用这个，不直接用 shrinkEstimate：同类卡的成交不够时明确说没有估值，不给看起来很准的假区间。
export const MIN_PRIOR_SKUS = 3;
export const MIN_PRIOR_SALES = 10;

export type GroupEstimate = Estimate | { status: 'none'; n: number };

export function groupEstimate(
  prices: readonly number[],
  groupSales: ReadonlyArray<readonly number[]>, // 同一「系列 × 稀有度 × 评级」组里各规格的成交，含自己
  minN = 3,
): GroupEstimate {
  const withSales = groupSales.filter((g) => g.length > 0);
  const total = withSales.reduce((n, g) => n + g.length, 0);
  if (withSales.length < MIN_PRIOR_SKUS || total < MIN_PRIOR_SALES) return { status: 'none', n: prices.length };
  return shrinkEstimate(prices, fitGroupPrior(withSales), minN);
}

function mean(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function variance(xs: readonly number[]): number {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);
}
