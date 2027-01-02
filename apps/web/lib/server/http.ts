// 所有接口共用：来源校验、错误格式（RFC 9457）、日志、缓存头。

import { randomUUID } from 'node:crypto';
import { ServiceError } from '@toreca/search';
import type { ErrorCode, ServiceContext } from '@toreca/search';
import { requireOwner } from './auth.ts';
import { getDb } from './db.ts';

const MAX_BODY = 64 * 1024;

// zod 的 schema 就符合这个形状
interface Schema<T> {
  safeParse(raw: unknown): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<{ path: readonly PropertyKey[] }> } };
}

export type Problem = { type: string; title: string; status: number; code: ErrorCode | 'internal'; requestId: string };

interface RouteOptions {
  // 存活检查给机器用，不查来源也不要登录；其余接口只接受本站页面发出、已登录的请求
  open?: boolean;
}

type Params = Record<string, string>;
type Handler = (request: Request, ctx: ServiceContext, params: Params) => Promise<unknown>;

// 处理函数返回普通对象就转成 JSON，返回 undefined 就是 204
export function route(handler: Handler, { open = false }: RouteOptions = {}) {
  return async (request: Request, segment?: { params: Promise<Params> }): Promise<Response> => {
    const requestId = request.headers.get('x-vercel-id')?.split('::').pop() ?? randomUUID();
    const started = Date.now();
    try {
      if (!open) {
        if (!isSameOrigin(request)) throw new ServiceError('forbidden', 'cross-site request');
        await requireOwner(request);
      }
      const ctx: ServiceContext = {
        db: { query: (sql, params) => getDb().query(sql, params) }, // 用到才连
        actor: 'owner',
        audience: 'human',
        requestId,
        now: () => new Date(),
      };
      const body = await handler(request, ctx, (await segment?.params) ?? {});
      return body === undefined
        ? new Response(null, { status: 204, headers: headers(requestId) })
        : Response.json(body, { headers: headers(requestId) });
    } catch (e) {
      return problem(e, request, requestId, Date.now() - started);
    }
  };
}

// 浏览器会自动带上 Sec-Fetch-Site，网页脚本改不了它。老浏览器没有这个头时，看 Origin。
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site === 'same-origin';
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function readJson<T>(request: Request, schema: Schema<T>): Promise<T> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new ServiceError('invalid_input', 'expected application/json');
  }
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ServiceError('invalid_input', 'body too large');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ServiceError('invalid_input', 'invalid json');
  }
  const parsed = schema.safeParse(raw);
  // 只说哪个字段不对，不回显内容
  if (!parsed.success) throw new ServiceError('invalid_input', `invalid fields: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  return parsed.data;
}

// 网址里的编号：只接受正整数
export function readId(raw: string | undefined): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ServiceError('invalid_input', 'invalid id');
  return id;
}

function headers(requestId: string): Record<string, string> {
  return { 'cache-control': 'private, no-store', 'x-request-id': requestId };
}

export function problem(e: unknown, request: Request, requestId: string = randomUUID(), ms = 0): Response {
  const known = e instanceof ServiceError ? e : null;
  const status = known?.status ?? 500;
  const code = known?.code ?? 'internal';
  // 详细原因只写日志。只记路径，不记查询参数（里面有搜索词）；连接串打码
  const log = { level: status >= 500 ? 'error' : 'info', path: new URL(request.url).pathname, status, code, ms, requestId, message: redact(e) };
  console[status >= 500 ? 'error' : 'info'](JSON.stringify(log));
  const body: Problem = { type: 'about:blank', title: code, status, code, requestId };
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers(requestId), 'content-type': 'application/problem+json; charset=utf-8' },
  });
}

export function redact(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return text.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[url]').slice(0, 300);
}
