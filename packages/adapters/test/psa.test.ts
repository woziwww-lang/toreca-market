import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPsaClient, DailyQuota, parseGradeText, PsaAuthError, QuotaExceededError } from '../src/index.ts';
import type { PsaCert, PsaCertCache } from '../src/index.ts';

const fixture = readFileSync(new URL('./fixtures/psa-cert.json', import.meta.url), 'utf8');

function memoryCache(): PsaCertCache & { map: Map<string, PsaCert | null> } {
  const map = new Map<string, PsaCert | null>();
  return {
    map,
    async get(k) {
      return map.has(k) ? map.get(k) : undefined;
    },
    async set(k, v) {
      map.set(k, v);
    },
  };
}

test('解析证书响应，并带上 bearer token', async () => {
  const calls: Array<{ url: string; auth: string | null }> = [];
  const client = createPsaClient({
    token: 'T',
    fetch: async (url, init) => {
      calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
      return new Response(fixture, { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  const cert = await client.getCert('162214783');
  assert.equal(calls[0]?.url, 'https://api.psacard.com/publicapi/cert/GetByCertNumber/162214783');
  assert.equal(calls[0]?.auth, 'bearer T');
  assert.equal(cert?.cardNumber, '6408');
  assert.equal(cert?.variety, 'NEX-SP SIGNATURE');
  assert.equal(cert?.grade, 10);
  assert.equal(cert?.totalPopulation, 42);
});

test('缓存命中时不再调用 API，也不消耗配额', async () => {
  let n = 0;
  const cache = memoryCache();
  const client = createPsaClient({
    token: 'T',
    cache,
    fetch: async () => {
      n++;
      return new Response(fixture, { status: 200 });
    },
  });
  await client.getCert('162214783');
  await client.getCert('162214783');
  assert.equal(n, 1);
  assert.equal(client.quota.remaining, 89);
});

test('404 缓存为 null；401 抛认证错误；配额用完抛错', async () => {
  const cache = memoryCache();
  const notFound = createPsaClient({ token: 'T', cache, fetch: async () => new Response('', { status: 404 }) });
  assert.equal(await notFound.getCert('11111111'), null);
  assert.equal(cache.map.get('11111111'), null);

  const unauthorized = createPsaClient({ token: 'bad', fetch: async () => new Response('', { status: 401 }) });
  await assert.rejects(unauthorized.getCert('22222222'), PsaAuthError);

  const exhausted = createPsaClient({
    token: 'T',
    quota: new DailyQuota({ limit: 0 }),
    fetch: async () => new Response(fixture),
  });
  await assert.rejects(exhausted.getCert('33333333'), QuotaExceededError);
  await assert.rejects(exhausted.getCert('abc'), /invalid cert number/);
});

test('等级文字解析', () => {
  assert.deepEqual(parseGradeText('GEM MT 10'), { grade: 10, qualifier: undefined });
  assert.deepEqual(parseGradeText('NM-MT 8.5'), { grade: 8.5, qualifier: undefined });
  assert.deepEqual(parseGradeText('MINT 9 (OC)'), { grade: 9, qualifier: 'OC' });
  assert.deepEqual(parseGradeText('AUTHENTIC'), { grade: undefined, qualifier: 'AUTH' });
});
