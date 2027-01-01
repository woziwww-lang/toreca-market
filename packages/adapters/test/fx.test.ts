import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchFxRates, parseFxRate } from '../src/index.ts';

test('取两个货币对，按公布日记录', async () => {
  const urls: string[] = [];
  const rates = await fetchFxRates(async (u) => {
    urls.push(u);
    const base = new URL(u).searchParams.get('base');
    return Response.json({ amount: 1, base, date: '2026-12-31', rates: { JPY: base === 'USD' ? 162.6 : 24.39 } });
  });
  assert.deepEqual(rates, [
    { day: '2026-12-31', pair: 'USDJPY', rate: 162.6, source: 'ecb' },
    { day: '2026-12-31', pair: 'CNYJPY', rate: 24.39, source: 'ecb' },
  ]);
  assert.equal(urls.length, 2);
});

test('返回内容不对就报错，不写进库', async () => {
  assert.throws(() => parseFxRate('USDJPY', { base: 'EUR', date: '2026-12-31', rates: { JPY: 180 } }), /unexpected base/);
  assert.throws(() => parseFxRate('USDJPY', { base: 'USD', date: '2026-12-31', rates: {} }), /bad rate/);
  assert.throws(() => parseFxRate('USDJPY', { base: 'USD', date: 'today', rates: { JPY: 1 } }), /bad date/);
  await assert.rejects(fetchFxRates(async () => new Response('', { status: 503 })), /FX API 503/);
});
