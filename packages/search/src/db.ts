// 数据库访问只通过这个最小接口；服务代码不直接依赖 pg，单元测试用假的实现。

import pg from 'pg';

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface ClosableDb extends Db {
  close(): Promise<void>;
}

export interface DbOptions {
  max?: number;
  // Vercel 上传 attachDatabasePool：函数实例休眠前把空闲连接放掉
  onPool?: (pool: pg.Pool) => void;
}

const NUMERIC = 1700;
const BIGINT = 20;

export function createDb(connectionString: string, opts: DbOptions = {}): ClosableDb {
  const pool = new pg.Pool({
    connectionString: forNodePg(connectionString),
    max: opts.max ?? 3,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000, // Neon 从休眠醒来约需几百毫秒
    statement_timeout: 8_000,
    types: {
      // numeric、bigint 转成 number（id 和金额都远小于 2^53）。只影响这个连接池，不改全局设置
      getTypeParser(oid: number, format?: 'text' | 'binary') {
        if (oid === NUMERIC || oid === BIGINT) return (v: string) => Number(v);
        return pg.types.getTypeParser(oid, format as 'text');
      },
    },
  });
  // 空闲连接被服务器断开时会触发；不接住的话整个进程会退出
  pool.on('error', () => {});
  opts.onPool?.(pool);

  return {
    async query<T>(sql: string, params: unknown[] = []) {
      try {
        return { rows: (await pool.query(sql, params)).rows as T[] };
      } catch (e) {
        if (!shouldRetry(e, sql)) throw e;
        return { rows: (await pool.query(sql, params)).rows as T[] };
      }
    },
    async close() {
      await pool.end();
    },
  };
}

// 连接断了重试一次。还没连上时重试总是安全的；已经连上再断开，只有纯读取才重试，避免同一笔写两次。
export function shouldRetry(e: unknown, sql: string): boolean {
  const message = e instanceof Error ? e.message : '';
  const code = (e as { code?: string } | null)?.code ?? '';
  if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(code) || /timeout exceeded when trying to connect/i.test(message)) return true;
  const dropped = ['ECONNRESET', 'EPIPE', '57P01', '57P02', '57P03'].includes(code) || /connection terminated/i.test(message);
  return dropped && isReadOnly(sql);
}

function isReadOnly(sql: string): boolean {
  return /^\s*(select|with)\b/i.test(sql) && !/\b(insert|update|delete)\b/i.test(sql);
}

// Neon 给的连接串带 channel_binding=require，node-postgres 不一定认，去掉。
// sslmode=require 现在等于 verify-full（校验证书），但 pg 9 会放宽成不校验，所以直接写明。
export function forNodePg(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete('channel_binding');
    if (url.searchParams.get('sslmode') === 'require') url.searchParams.set('sslmode', 'verify-full');
    return url.toString();
  } catch {
    return connectionString;
  }
}
