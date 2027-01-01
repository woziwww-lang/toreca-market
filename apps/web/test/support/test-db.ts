// 集成测试用的数据库连接。
// 默认用 pg（CI 里装好了依赖）；TEST_DB_DRIVER=psql 时改用本机 psql 命令执行，
// 方便在没装 node 依赖的环境里也能验证 SQL。psql 驱动只用于测试。

import { spawnSync } from 'node:child_process';
import { createPgDb } from '../../api/search.ts';
import type { Db } from '../../api/search.ts';

export async function openTestDb(url: string): Promise<Db & { close(): Promise<void> }> {
  return process.env['TEST_DB_DRIVER'] === 'psql' ? psqlDb(url) : createPgDb(url);
}

function psqlDb(url: string): Db & { close(): Promise<void> } {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const commands = /^\s*refresh\s/i.test(sql)
        ? [sql]
        : [
            `prepare q as ${sql}`,
            params.length ? `execute q(${params.map(literal).join(', ')})` : 'execute q',
            'deallocate q',
          ];
      const args = [url, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '--csv', ...commands.flatMap((c) => ['-c', c])];
      const res = spawnSync('psql', args, { encoding: 'utf8' });
      if (res.status !== 0) throw new Error(res.stderr.trim() || `psql exited ${res.status}`);
      return { rows: parseCsv(res.stdout) as T[] };
    },
    async close() {},
  };
}

function literal(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (Array.isArray(v)) return `ARRAY[${v.map(literal).join(', ')}]`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return quote(v.toISOString());
  return quote(String(v));
}

function quote(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

function parseCsv(text: string): Record<string, unknown>[] {
  const records: Array<Array<string | null>> = [];
  let row: Array<string | null> = [];
  let field = '';
  let quoted = false;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
      quoted = true;
    } else if (ch === ',' || ch === '\n') {
      row.push(field === '' && !quoted ? null : field);
      field = '';
      quoted = false;
      if (ch === '\n') {
        records.push(row);
        row = [];
      }
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field === '' && !quoted ? null : field);
    records.push(row);
  }
  const [header, ...body] = records;
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h ?? '', coerce(r[i] ?? null)])));
}

function coerce(v: string | null): unknown {
  if (v === null) return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === 't' || v === 'f') return v === 't';
  const ts = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2})(:?\d{2})?$/.exec(v);
  if (ts) {
    const ms = (ts[3] ?? '').slice(0, 4);
    return new Date(`${ts[1]}T${ts[2]}${ms}${ts[4]}:${(ts[5] ?? '00').replace(':', '')}`);
  }
  return v;
}
