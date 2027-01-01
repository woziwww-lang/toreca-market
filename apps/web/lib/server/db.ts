import { attachDatabasePool } from '@vercel/functions';
import { createDb, ServiceError } from '@toreca/search';
import type { ClosableDb } from '@toreca/search';

// 开发时热更新会重新执行这个文件，连接池挂在全局上才不会越开越多
const store = globalThis as typeof globalThis & { __torecaDb?: ClosableDb };

export function getDb(): ClosableDb {
  if (store.__torecaDb) return store.__torecaDb;
  const url = process.env['DATABASE_URL'];
  if (!url) throw new ServiceError('not_configured', 'DATABASE_URL is not set');
  store.__torecaDb = createDb(url, { onPool: attachDatabasePool });
  return store.__torecaDb;
}
