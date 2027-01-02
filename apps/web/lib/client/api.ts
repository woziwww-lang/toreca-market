// 浏览器端请求接口的唯一入口：统一错误，登录过期时整页跳去登录。

export type ApiErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'not_configured'
  | 'quota_exhausted'
  | 'unavailable'
  | 'internal'
  | 'offline';

const CODES: readonly string[] = ['invalid_input', 'not_found', 'unauthorized', 'forbidden', 'not_configured', 'quota_exhausted', 'unavailable'];

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly requestId: string | undefined;
  constructor(code: ApiErrorCode, requestId?: string) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.requestId = requestId;
  }
}

export async function api<T>(path: string, init: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body), headers: { 'content-type': 'application/json' } }),
      ...(init.signal ? { signal: init.signal } : {}),
      cache: 'no-store',
      redirect: 'manual', // 登录过期时会被转去登录页，那是别的网站，脚本跟不过去
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError('offline');
  }

  if (loginExpired(res)) {
    reloadOnce();
    throw new ApiError('unavailable');
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as { code?: string; requestId?: string } | null;
  if (res.ok) return body as T;
  const code = body?.code && CODES.includes(body.code) ? (body.code as ApiErrorCode) : 'internal';
  if (code === 'unauthorized') goToLogin();
  throw new ApiError(code, body?.requestId);
}

// 我们自己的接口出错时一定是 problem+json；401 又不是这个格式，就是 Vercel 的登录保护
export function loginExpired(res: Response): boolean {
  if (res.type === 'opaqueredirect') return true;
  return res.status === 401 && !res.headers.get('content-type')?.includes('application/problem+json');
}

// 我们自己的登录过期：去登录页，登录完回到现在这一页
function goToLogin(): void {
  const { pathname, search } = window.location;
  const locale = pathname.split('/')[1] ?? '';
  if (!pathname.startsWith(`/${locale}/login`)) window.location.assign(`/${locale}/login?next=${encodeURIComponent(pathname + search)}`);
}

// 整页刷新会被带去登录。30 秒内只刷新一次，免得登录不成功时不停刷新
function reloadOnce(): void {
  const KEY = 'login-reload-at';
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}
