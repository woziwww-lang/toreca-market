// Google 登录：只放行 ALLOWED_EMAILS 里的邮箱。不存用户表，登录状态放在签名 cookie 里。

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import { ServiceError } from '@toreca/search';
import { hasLocale } from 'next-intl';
import { LOCALES } from '@/i18n/locales.ts';

type Env = Record<string, string | undefined>;

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  secret: Uint8Array;
  emails: readonly string[];
}

export type Access =
  | { mode: 'google'; config: GoogleConfig }
  | { mode: 'platform' } // 由 Vercel 登录保护或本机把门，代码不再查登录
  | { mode: 'closed' }; // 正式网站没配好登录：一律不放行

export function readAccess(env: Env): Access {
  const clientId = env['GOOGLE_CLIENT_ID']?.trim();
  const clientSecret = env['GOOGLE_CLIENT_SECRET']?.trim();
  const secret = env['AUTH_SECRET']?.trim() ?? '';
  const emails = (env['ALLOWED_EMAILS'] ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (clientId && clientSecret && secret.length >= 32 && emails.length > 0) {
    return { mode: 'google', config: { clientId, clientSecret, secret: new TextEncoder().encode(secret), emails } };
  }
  // 明确知道是预览或本地开发才放行；认不出的环境一律当正式网站。变量只填了一半，说明想开登录但没填对，也不放行
  const partly = Boolean(clientId || clientSecret || secret || emails.length);
  // 正式网站要交给 Vercel 把门，必须写明 SITE_GUARD=vercel，并且项目的 Deployment Protection 是 All Deployments。
  // 程序看不到那项设置，所以 scripts/check-site.sh 每轮都从外面确认：没登录的人进不来
  const production = env['VERCEL_ENV'] === 'production' && env['SITE_GUARD'] === 'vercel';
  const guarded = production || env['VERCEL_ENV'] === 'preview' || (!env['VERCEL_ENV'] && env['NODE_ENV'] === 'development');
  return guarded && !partly ? { mode: 'platform' } : { mode: 'closed' };
}

// ---- 登录状态 ----

const SESSION = '__Host-session';
const FLOW = '__Host-login';
const SESSION_DAYS = 90;
const FLOW_SECONDS = 600;

// 每个接口都先过这里。要让所有设备退出登录：换掉 AUTH_SECRET 再重新部署
export async function requireOwner(request: Request, env: Env = process.env): Promise<void> {
  const access = readAccess(env);
  if (access.mode === 'platform') return;
  if (access.mode === 'closed') throw new ServiceError('not_configured', 'login is not configured');
  if (!(await hasSession(request, access.config))) throw new ServiceError('unauthorized', 'no valid session');
}

async function hasSession(request: Request, config: GoogleConfig): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(readCookie(request, SESSION) ?? '', config.secret, { algorithms: ['HS256'], audience: 'session' });
    // 每次都核对名单：从名单里去掉、重新部署之后，旧的登录马上失效
    return typeof payload['email'] === 'string' && config.emails.includes(payload['email']);
  } catch {
    return false;
  }
}

// ---- 去 Google ----

interface Flow {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

export async function startLogin(request: Request, config: GoogleConfig): Promise<Response> {
  const url = new URL(request.url);
  // 从别的网址（比如某次部署的网址）进来时，先换到登记过的网址，否则回来时读不到 cookie
  const origin = siteOrigin(request);
  if (new URL(origin).host !== requestHost(request)) return redirect(`${origin}${url.pathname}${url.search}`, []);
  const flow: Flow = { state: random(), nonce: random(), verifier: random(), next: safeNext(url.searchParams.get('next')) };
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  to.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: `${origin}${CALLBACK}`,
    response_type: 'code',
    scope: 'openid email',
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  const token = await sign({ ...flow }, 'login', FLOW_SECONDS, config.secret);
  return redirect(to.toString(), [cookie(FLOW, token, FLOW_SECONDS)]);
}

// ---- 从 Google 回来 ----

export interface GoogleDeps {
  fetch: typeof fetch;
  keys: JWTVerifyGetKey;
}

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export type LoginError = 'denied' | 'not_allowed' | 'failed';

export async function finishLogin(request: Request, config: GoogleConfig, deps: GoogleDeps = { fetch, keys: googleKeys }): Promise<Response> {
  const url = new URL(request.url);
  let next = '/';
  try {
    const flow = (await jwtVerify(readCookie(request, FLOW) ?? '', config.secret, { algorithms: ['HS256'], audience: 'login' })).payload as unknown as Flow;
    next = safeNext(flow.next);
    if (!same(url.searchParams.get('state') ?? '', flow.state)) throw new Error('state mismatch');
    if (url.searchParams.has('error')) return fail('denied', next); // 在 Google 页面点了取消
    const code = url.searchParams.get('code');
    if (!code) throw new Error('no code');

    const res = await deps.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: `${siteOrigin(request)}${CALLBACK}`,
        code_verifier: flow.verifier,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`token endpoint ${res.status}`);
    const { id_token: idToken } = (await res.json()) as { id_token?: string };
    const { payload } = await jwtVerify(idToken ?? '', deps.keys, {
      algorithms: ['RS256'],
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: config.clientId,
      requiredClaims: ['exp', 'nonce', 'email'],
    });
    if (payload['nonce'] !== flow.nonce) throw new Error('nonce mismatch');
    const email = String(payload['email']).toLowerCase();
    if (payload['email_verified'] !== true || !config.emails.includes(email)) {
      console.warn(JSON.stringify({ level: 'warn', path: url.pathname, message: 'login refused: email not in allow list' }));
      return fail('not_allowed', next);
    }
    const session = await sign({ email }, 'session', SESSION_DAYS * 86_400, config.secret);
    return redirect(next, [cookie(SESSION, session, SESSION_DAYS * 86_400), cookie(FLOW, '', 0)]);
  } catch (e) {
    // iPhone 主屏幕应用有时会把回来的网址打开两次：第二次流程 cookie 已经用掉，但人已经登录好了
    if (await hasSession(request, config)) return redirect(next, [cookie(FLOW, '', 0)]);
    // 只记原因，不记 code、token、邮箱
    console.error(JSON.stringify({ level: 'error', path: url.pathname, message: `login failed: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'}` }));
    return fail('failed', next);
  }
}

export function endSession(): Response {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store', 'set-cookie': cookie(SESSION, '', 0) } });
}

// ---- 小工具 ----

function fail(error: LoginError, next: string): Response {
  const locale = next.split('/')[1];
  const to = `/${hasLocale(LOCALES, locale) ? locale : 'ja'}/login?${new URLSearchParams({ error, next })}`;
  return redirect(to, [cookie(FLOW, '', 0)]);
}

// 登录后只能回到站内页面。先让浏览器同款的解析规则处理一遍（日文会变成 %E6…），再看结果还在不在本站
export function safeNext(raw: string | null | undefined): string {
  if (!raw || raw.length > 1000 || !raw.startsWith('/')) return '/';
  try {
    const url = new URL(raw, 'https://self.invalid');
    const path = url.pathname + url.search;
    if (url.origin !== 'https://self.invalid' || path.startsWith('//') || path.startsWith('/api/')) return '/';
    return path;
  } catch {
    return '/';
  }
}

const CALLBACK = '/api/auth/callback';

function requestHost(request: Request): string {
  return request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
}

// 正式网站用 Vercel 给的正式域名，不信请求头。必须和 Google 后台登记的一致
function siteOrigin(request: Request): string {
  const production = process.env['VERCEL_ENV'] === 'production' ? process.env['VERCEL_PROJECT_PRODUCTION_URL'] : undefined;
  const host = production ?? requestHost(request);
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
}

function sign(claims: Record<string, unknown>, audience: string, seconds: number, secret: Uint8Array): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setAudience(audience).setIssuedAt(now).setExpirationTime(now + seconds).sign(secret);
}

// __Host- 前缀：浏览器保证它只能由本站 https 设置，子域名改不了
function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

function redirect(to: string, cookies: string[]): Response {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

function random(): string {
  return randomBytes(32).toString('base64url');
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
