import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from 'jose';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { finishLogin, readAccess, requireOwner, safeNext, startLogin } from '../lib/server/auth.ts';
import type { GoogleConfig, GoogleDeps } from '../lib/server/auth.ts';

const ENV = { GOOGLE_CLIENT_ID: 'client-1', GOOGLE_CLIENT_SECRET: 's', AUTH_SECRET: 'x'.repeat(43), ALLOWED_EMAILS: ' Me@Example.com , ', VERCEL_ENV: 'production' };
const HOST = { 'x-forwarded-host': 'app.test' };
let key: CryptoKey;
let keys: GoogleDeps['keys'];

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  key = pair.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256', kid: 'k' }] });
});
afterEach(() => vi.restoreAllMocks());

function config(): GoogleConfig {
  const a = readAccess(ENV);
  if (a.mode !== 'google') throw new Error('expected google');
  return a.config;
}
const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

// 走一遍登录。claims 改 Google 返回的内容，tamper 改回来时的网址
async function login(claims: Record<string, unknown> = {}, tamper: (u: URL) => void = () => {}) {
  const start = await startLogin(new Request('https://app.test/api/auth/login?next=/zh/settings', { headers: HOST }), config());
  const google = new URL(start.headers.get('location') ?? '');
  const back = new URL('https://app.test/api/auth/callback?code=c1');
  back.searchParams.set('state', google.searchParams.get('state') ?? '');
  tamper(back);
  const idToken = await new SignJWT({ email: 'me@example.com', email_verified: true, nonce: google.searchParams.get('nonce'), iss: 'https://accounts.google.com', aud: 'client-1', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setExpirationTime('5m')
    .sign(key);
  const fetchToken = vi.fn(async () => Response.json({ id_token: idToken }));
  const res = await finishLogin(new Request(back, { headers: { ...HOST, cookie: cookies(start) } }), config(), { fetch: fetchToken as unknown as typeof fetch, keys });
  return { google, res, fetchToken };
}

test('没配好登录：正式网站全部拒绝，预览由 Vercel 把门；只填一半也算没配好', async () => {
  expect(readAccess({ VERCEL_ENV: 'production' }).mode).toBe('closed');
  expect(readAccess({ VERCEL_ENV: 'production', SITE_GUARD: 'vercel' }).mode).toBe('platform');
  expect(readAccess({ VERCEL_ENV: 'production', SITE_GUARD: 'on' }).mode).toBe('closed'); // 写错了当没写
  expect(readAccess({ SITE_GUARD: 'vercel' }).mode).toBe('closed');
  expect(readAccess({ ...ENV, SITE_GUARD: 'vercel' }).mode).toBe('google'); // 配好 Google 后以它为准
  expect(readAccess({ VERCEL_ENV: 'production', SITE_GUARD: 'vercel', GOOGLE_CLIENT_ID: 'x' }).mode).toBe('closed');
  expect(readAccess({ VERCEL_ENV: 'preview' }).mode).toBe('platform');
  expect(readAccess({ NODE_ENV: 'development' }).mode).toBe('platform');
  expect(readAccess({}).mode).toBe('closed'); // 认不出环境，不放行
  expect(readAccess({ NODE_ENV: 'production' }).mode).toBe('closed');
  expect(readAccess({ VERCEL_ENV: 'preview', GOOGLE_CLIENT_ID: 'x' }).mode).toBe('closed');
  expect(readAccess({ ...ENV, AUTH_SECRET: 'short' }).mode).toBe('closed');
  await expect(requireOwner(new Request('https://app.test/'), { VERCEL_ENV: 'production' })).rejects.toMatchObject({ code: 'not_configured' });
});

test('登录成功：带 PKCE 去 Google，回来后设好 cookie 并回到原来的页面', async () => {
  const { google, res } = await login();
  expect(google.searchParams.get('redirect_uri')).toBe('https://app.test/api/auth/callback');
  expect(google.searchParams.get('code_challenge_method')).toBe('S256');
  expect(res.headers.get('location')).toBe('/zh/settings');
  const session = res.headers.getSetCookie().find((c) => c.startsWith('__Host-session='));
  expect(session).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  await expect(requireOwner(new Request('https://app.test/', { headers: { cookie: cookies(res) } }), ENV)).resolves.toBeUndefined();
  // 从名单里去掉，马上失效
  await expect(requireOwner(new Request('https://app.test/', { headers: { cookie: cookies(res) } }), { ...ENV, ALLOWED_EMAILS: 'other@example.com' })).rejects.toMatchObject({ status: 401 });
});

test('不放行：别人的邮箱、没验证的邮箱', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const claims of [{ email: 'you@example.com' }, { email_verified: false }]) {
    const { res } = await login(claims);
    expect(res.headers.get('location')).toBe('/zh/login?error=not_allowed&next=%2Fzh%2Fsettings');
    expect(cookies(res)).not.toContain('__Host-session');
  }
});

test('不放行：state、nonce、发给别的应用的凭证、过期、假签名', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const wrongState = await login({}, (u) => u.searchParams.set('state', 'forged'));
  expect(wrongState.fetchToken).not.toHaveBeenCalled();
  for (const { res } of [wrongState, await login({ nonce: 'other' }), await login({ aud: 'client-2' }), await login({ iss: 'https://evil.test' })]) {
    expect(res.headers.get('location')).toContain('error=failed');
    expect(cookies(res)).not.toContain('__Host-session');
  }
});

test('在 Google 页面点取消', async () => {
  const { res } = await login({}, (u) => u.searchParams.set('error', 'access_denied'));
  expect(res.headers.get('location')).toContain('error=denied');
});

test('登录流程用的 cookie 不能当登录状态用；乱写的也不行', async () => {
  const start = await startLogin(new Request('https://app.test/api/auth/login', { headers: HOST }), config());
  const flow = cookies(start).replace('__Host-login', '__Host-session');
  for (const cookie of [flow, '__Host-session=abc', '']) {
    await expect(requireOwner(new Request('https://app.test/', { headers: { cookie } }), ENV)).rejects.toMatchObject({ code: 'unauthorized' });
  }
});

test('回来的网址被打开两次：已经登录好就直接进站，不报错', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { res } = await login();
  const session = cookies(res).split('; ').find((c) => c.startsWith('__Host-session='));
  const again = await finishLogin(new Request('https://app.test/api/auth/callback?code=c1&state=x', { headers: { ...HOST, cookie: session ?? '' } }), config(), { fetch, keys });
  expect(again.headers.get('location')).toBe('/');
});

test('正式网站：从别的域名进来先换到正式域名', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'app.test');
  const res = await startLogin(new Request('https://x/api/auth/login?next=/zh', { headers: { 'x-forwarded-host': 'evil.test' } }), config());
  expect(res.headers.get('location')).toBe('https://app.test/api/auth/login?next=/zh');
  vi.unstubAllEnvs();
});

test('登录后只回站内页面；日文会转码，否则响应头写不进去', () => {
  expect(safeNext('/zh/search?q=斑鳩 SP')).toBe('/zh/search?q=%E6%96%91%E9%B3%A9%20SP');
  for (const bad of ['/a/..//evil.test', '/x/../api/auth/logout', '/\t/evil.test', null, '', 'https://evil.test', '//evil.test', '/\\evil.test', '/api/auth/login', 'javascript:alert(1)']) expect(safeNext(bad)).toBe('/');
});
