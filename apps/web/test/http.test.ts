import { ServiceError } from '@toreca/search';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { isSameOrigin, readJson, redact, route } from '../lib/server/http.ts';

const req = (headers: Record<string, string>, init: RequestInit = {}) => new Request('https://app.test/api/v1/x?q=secret-query', { ...init, headers });
const SAME = { 'sec-fetch-site': 'same-origin' };
beforeEach(() => vi.stubEnv('VERCEL_ENV', 'preview')); // 预览环境由 Vercel 把门，接口不查登录
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('来源：只认本站页面发出的请求', () => {
  expect(isSameOrigin(req(SAME))).toBe(true);
  expect(isSameOrigin(req({ 'sec-fetch-site': 'cross-site', origin: 'https://app.test', host: 'app.test' }))).toBe(false);
  expect(isSameOrigin(req({ 'sec-fetch-site': 'none' }))).toBe(false); // 直接在地址栏打开接口
  expect(isSameOrigin(req({ origin: 'https://app.test', host: 'app.test' }))).toBe(true);
  expect(isSameOrigin(req({ origin: 'https://evil.test', host: 'app.test' }))).toBe(false);
  expect(isSameOrigin(req({}))).toBe(false); // curl
});

test('别的网站发来的请求 403，处理函数不会执行', async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  const handler = vi.fn(async () => ({}));
  const res = await route(handler)(req({ 'sec-fetch-site': 'cross-site' }));
  expect(res.status).toBe(403);
  expect(res.headers.get('content-type')).toContain('application/problem+json');
  expect(handler).not.toHaveBeenCalled();
});

test('正式网站没配好登录：所有数据接口都拒绝，只有存活检查能访问', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const handler = vi.fn(async () => ({}));
  expect((await route(handler)(req(SAME))).status).toBe(503);
  expect(handler).not.toHaveBeenCalled();
  expect((await route(handler, { open: true })(req({}))).status).toBe(200);
});

test('正常返回：不允许公共缓存；没有内容时 204', async () => {
  const ok = await route(async () => ({ a: 1 }))(req(SAME));
  expect(await ok.json()).toEqual({ a: 1 });
  expect(ok.headers.get('cache-control')).toBe('private, no-store');
  expect((await route(async () => undefined)(req(SAME))).status).toBe(204);
});

test('意外错误：页面只拿到编号，日志不含连接串和搜索词', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await route(async () => {
    throw new Error('connect failed postgresql://user:pass@host/db');
  })(req(SAME));
  const body = await res.text();
  expect(res.status).toBe(500);
  expect(body).not.toContain('pass');
  const logged = String(log.mock.calls[0]?.[0]);
  expect(logged).toContain('[url]');
  expect(logged).not.toContain('pass@');
  expect(logged).not.toContain('secret-query');
});

test('请求体：类型不对、不是 JSON、字段不对都是 invalid_input', async () => {
  const schema = {
    safeParse: (raw: unknown) =>
      raw === 'ok' ? ({ success: true, data: 'ok' } as const) : ({ success: false, error: { issues: [{ path: ['endpoint'] }] } } as const),
  };
  const post = (body: string, type = 'application/json') => req({ 'content-type': type }, { method: 'POST', body });
  await expect(readJson(post('"ok"'), schema)).resolves.toBe('ok');
  for (const r of [post('"ok"', 'text/plain'), post('{'), post('"no"')]) {
    await expect(readJson(r, schema)).rejects.toBeInstanceOf(ServiceError);
  }
});

test('redact 去掉各种网址', () => {
  expect(redact(new Error('push to https://web.push.apple.com/SECRET failed'))).toBe('push to [url] failed');
});
