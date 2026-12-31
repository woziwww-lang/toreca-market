import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEbayClient, isDisplayable, parseItemSummaries } from '../src/index.ts';

const searchBody = {
  total: 2,
  itemSummaries: [
    {
      itemId: 'v1|123|0',
      title: 'PSA 10 Lycee Overture Nexton 4.0 Scarlet SP Signature',
      price: { value: '400.00', currency: 'USD' },
      itemWebUrl: 'https://www.ebay.com/itm/123',
      image: { imageUrl: 'https://i.ebayimg.com/123.jpg' },
      seller: { username: 'shop_a' },
      itemCreationDate: '2026-12-30T10:00:00.000Z',
    },
    { title: 'missing id is skipped' },
  ],
};

test('先取 app token，再按 newlyListed 搜索；token 在有效期内复用', async () => {
  const urls: string[] = [];
  let t = Date.parse('2027-01-01T00:00:00Z');
  const client = createEbayClient({
    clientId: 'id',
    clientSecret: 'secret',
    now: () => t,
    fetch: async (url, init) => {
      urls.push(url);
      if (url.endsWith('/identity/v1/oauth2/token')) {
        assert.equal(new Headers(init?.headers).get('authorization'), `Basic ${Buffer.from('id:secret').toString('base64')}`);
        return Response.json({ access_token: 'APP', expires_in: 7200 });
      }
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer APP');
      return Response.json(searchBody);
    },
  });
  const items = await client.searchNewlyListed('lycee psa 10', 500);
  await client.searchNewlyListed('fusion world energy marker psa');
  assert.equal(items.length, 1);
  assert.equal(items[0]?.price, 400);
  assert.equal(urls.filter((u) => u.includes('oauth2/token')).length, 1);
  const search = new URL(urls[1] ?? '');
  assert.equal(search.searchParams.get('sort'), 'newlyListed');
  assert.equal(search.searchParams.get('limit'), '200');
  assert.equal(client.quota.remaining, 3998);
});

test('超过 6 小时的 eBay 数据不能展示', () => {
  const fetchedAt = new Date('2027-01-01T00:00:00Z');
  const [item] = parseItemSummaries(searchBody, fetchedAt);
  assert.ok(item);
  assert.equal(isDisplayable(item, new Date('2027-01-01T05:59:00Z')), true);
  assert.equal(isDisplayable(item, new Date('2027-01-01T06:01:00Z')), false);
});
