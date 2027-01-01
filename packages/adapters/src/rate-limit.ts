// 限速：每个域名一个令牌桶，外加按日计数（eBay 5,000、PSA 100）。
// 时钟可注入，测试不依赖真实时间。

export type Clock = () => number;

export class TokenBucket {
  readonly capacity: number;
  readonly refillPerSec: number;
  #tokens: number;
  #last: number;
  #now: Clock;

  constructor(opts: { capacity: number; refillPerSec: number; now?: Clock }) {
    this.capacity = opts.capacity;
    this.refillPerSec = opts.refillPerSec;
    this.#now = opts.now ?? Date.now;
    this.#tokens = opts.capacity;
    this.#last = this.#now();
  }

  // 拿到令牌返回 0；拿不到返回还要等多少毫秒。
  tryTake(): number {
    this.#refill();
    if (this.#tokens >= 1) {
      this.#tokens -= 1;
      return 0;
    }
    return Math.ceil(((1 - this.#tokens) / this.refillPerSec) * 1000);
  }

  #refill(): void {
    const now = this.#now();
    const elapsed = (now - this.#last) / 1000;
    this.#tokens = Math.min(this.capacity, this.#tokens + elapsed * this.refillPerSec);
    this.#last = now;
  }
}

// 按 UTC 日计数。超过上限后当天不再放行。
// used：当天已经用掉的次数（从数据库 api_usage 读出），保证进程重启也不超额。
export class DailyQuota {
  readonly limit: number;
  #used: number;
  #day: string;
  #now: Clock;

  constructor(opts: { limit: number; used?: number; now?: Clock }) {
    this.limit = opts.limit;
    this.#used = opts.used ?? 0;
    this.#now = opts.now ?? Date.now;
    this.#day = this.#today();
  }

  get used(): number {
    return this.#today() === this.#day ? this.#used : 0;
  }

  tryUse(n = 1): boolean {
    const today = this.#today();
    if (today !== this.#day) {
      this.#day = today;
      this.#used = 0;
    }
    if (this.#used + n > this.limit) return false;
    this.#used += n;
    return true;
  }

  get remaining(): number {
    return this.#today() === this.#day ? this.limit - this.#used : this.limit;
  }

  #today(): string {
    return new Date(this.#now()).toISOString().slice(0, 10);
  }
}

export class QuotaExceededError extends Error {
  constructor(source: string) {
    super(`daily quota exceeded for ${source}`);
    this.name = 'QuotaExceededError';
  }
}
