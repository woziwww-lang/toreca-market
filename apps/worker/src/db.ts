// 数据库访问只通过这个最小接口；任务代码不直接依赖 pg，单元测试用假的实现。

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface ClosableDb extends Db {
  close(): Promise<void>;
}

export async function createPgDb(connectionString: string): Promise<ClosableDb> {
  const { default: pg } = await import('pg');
  // numeric 默认返回字符串；grade 这类小数字段转成 number
  pg.types.setTypeParser(1700, (v: string) => Number(v));
  const pool = new pg.Pool({ connectionString, max: 4 });
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[] };
    },
    async close() {
      await pool.end();
    },
  };
}
