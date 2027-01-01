import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWebQueries, classifyUrl, extractPrice, normalizeQuery, parseGrade, parseSites, searchCards, searchWeb, tokenize } from '../../src/index.ts';
import type { Db } from '../../src/index.ts';

test('关键词：全角转半角、压缩空白', () => {
  assert.equal(normalizeQuery('  斑鳩　ＳＰ   ＰＳＡ１０ '), '斑鳩 SP PSA10');
});

test('评级：PSA10、BGS 9.5，大小写不敏感', () => {
  assert.deepEqual(parseGrade('斑鳩 SP PSA10'), { grader: 'PSA', grade: 10 });
  assert.deepEqual(parseGrade('マーカー bgs 9.5'), { grader: 'BGS', grade: 9.5 });
  assert.equal(parseGrade('LO-6408-S'), null);
  assert.equal(parseGrade('PSA100'), null);
});

test('卡库匹配词：去掉评级、去重、丢掉单字', () => {
  assert.deepEqual(tokenize('斑鳩 SP PSA10 SP 叶'), ['斑鳩', 'SP']);
  assert.deepEqual(tokenize('PSA 10'), []);
});

test('按域名分平台，magi 丢弃，非 http 链接忽略', () => {
  assert.deepEqual(classifyUrl('https://jp.mercari.com/item/m123'), { id: 'mercari', label: 'メルカリ' });
  assert.deepEqual(classifyUrl('https://page.auctions.yahoo.co.jp/jp/auction/x1'), { id: 'yahoo_auction', label: 'ヤフオク' });
  assert.deepEqual(classifyUrl('https://yuyu-tei.jp/sell/lycee/card/x'), { id: 'yuyutei', label: '遊々亭' });
  assert.equal(classifyUrl('https://magi.camp/items/1'), 'blocked');
  assert.deepEqual(classifyUrl('https://example.jp/a'), { id: 'other', label: '其他' });
  assert.equal(classifyUrl('javascript:alert(1)'), null);
  assert.equal(classifyUrl('not a url'), null);
  // 子域名要整段匹配，evilmercari.com 不算メルカリ
  assert.deepEqual(classifyUrl('https://evilmercari.com/x'), { id: 'other', label: '其他' });
});

test('摘要里的价格', () => {
  assert.equal(extractPrice('PSA10 斑鳩 ¥28,888 送料込み'), 28888);
  assert.equal(extractPrice('即決 15000円'), 15000);
  assert.equal(extractPrice('現在 ￥３，５００'), 3500);
  assert.equal(extractPrice('2024年 PSA10'), null);
  assert.equal(extractPrice('50円'), null);
});

test('查询：一个全网 + 每个站点一个', () => {
  assert.deepEqual(buildWebQueries('斑鳩 SP', ['jp.mercari.com']), ['斑鳩 SP', '斑鳩 SP site:jp.mercari.com']);
  assert.deepEqual(parseSites(undefined), ['jp.mercari.com', 'auctions.yahoo.co.jp']);
  assert.deepEqual(parseSites('a.com, a.com,bad site,b.jp'), ['a.com', 'b.jp']);
});

// ---------- 卡库与 Brave ----------

function fakeDb(opts: { budgetOk?: boolean; used?: number } = {}) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const db: Db = {
    async query<T>(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      let rows: unknown[] = [];
      if (sql.includes('from card c')) {
        rows = [{ card_id: 1, game: 'lycee', card_no: 'LO-6408-S', variant: 'FOIL_SIGNATURE', rarity: 'SP',
          name_ja: 'Scarlet・斑鳩・ウィスタリア', name_zh: '斑鸠', verified: false, name_hits: 2, rarity_hits: 1 }];
      } else if (sql.includes('from sku s')) {
        rows = [
          { sku_id: 10, card_id: 1, grader: 'PSA', grade: 10, sold_median_90d: null, sold_n_90d: 0,
            last_sold_price: null, last_sold_at: null, ask_min: null, n_active: 0 },
          { sku_id: 11, card_id: 1, grader: 'RAW', grade: null, sold_median_90d: null, sold_n_90d: 0,
            last_sold_price: null, last_sold_at: null, ask_min: null, n_active: 0 },
        ];
      } else if (sql.includes('insert into api_usage')) {
        rows = opts.budgetOk === false ? [] : [{ calls: params[0] }];
      } else if (sql.includes('as used')) {
        rows = [{ used: opts.used ?? 3 }];
      }
      return { rows: rows as T[] };
    },
  };
  return { db, calls };
}

function braveFetch(byQuery: Record<string, Array<{ title: string; url: string; description?: string }>>, seen: URL[] = []) {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    seen.push(url);
    const q = url.searchParams.get('q') ?? '';
    if (q.includes('site:auctions.yahoo.co.jp')) return new Response('rate limited', { status: 429 });
    return Response.json({ web: { results: byQuery[q] ?? [] } });
  }) as typeof fetch;
}

const env = { BRAVE_API_KEY: 'k' };

test('卡库：评级词不进匹配词；PSA 10 规格被标出', async () => {
  const { db, calls } = fakeDb();
  const res = await searchCards(db, '斑鳩 SP PSA10');
  assert.deepEqual(calls.find((c) => c.sql.includes('from card c'))?.params, [['斑鳩', 'SP']]);
  assert.equal(res.cards[0]?.card_no, 'LO-6408-S');
  assert.deepEqual(res.cards[0]?.skus.map((s) => s.wanted), [true, false]);
});

test('网页：分组、去重、丢 magi、单个查询失败不影响其他；先记额度再查', async () => {
  const seen: URL[] = [];
  const fetchFn = braveFetch(
    {
      '斑鳩 SP PSA10': [
        { title: '【PSA10】斑鳩 SP サイン', url: 'https://jp.mercari.com/item/m1', description: '¥98,000' },
        { title: '斑鳩 SP 遊々亭', url: 'https://yuyu-tei.jp/sell/lycee/card/6408' },
        { title: 'magi 出品', url: 'https://magi.camp/items/9' },
      ],
      '斑鳩 SP PSA10 site:jp.mercari.com': [
        { title: '【PSA10】斑鳩 SP サイン', url: 'https://jp.mercari.com/item/m1' },
        { title: '斑鳩 SP PSA10 連番', url: 'https://jp.mercari.com/item/m2', description: '35,000円' },
      ],
    },
    seen,
  );
  const { db, calls } = fakeDb();
  const web = await searchWeb({ env, fetch: fetchFn }, db, '斑鳩 SP PSA10');
  assert.deepEqual(calls.find((c) => c.sql.includes('insert into api_usage'))?.params, [3, 950]);
  assert.equal(seen.length, 3);
  assert.equal(web.status, 'ok');
  if (!('groups' in web)) return assert.fail('no groups');
  assert.equal(web.errors.length, 1);
  assert.deepEqual(web.groups.map((g) => [g.id, g.items.length]), [['mercari', 2], ['yuyutei', 1]]);
  assert.deepEqual(web.groups[0]?.items.map((i) => i.price_jpy), [98000, 35000]);
  assert.ok(!JSON.stringify(web).includes('magi.camp'));
  assert.deepEqual(web.usage, { used: 3, limit: 950 });
});

test('额度用完、没有 key、没有数据库时都不查 Brave', async () => {
  const seen: URL[] = [];
  const f = braveFetch({}, seen);
  assert.equal((await searchWeb({ env, fetch: f }, fakeDb({ budgetOk: false }).db, '斑鳩')).status, 'skipped');
  assert.equal((await searchWeb({ env: {}, fetch: f }, fakeDb().db, '斑鳩')).status, 'skipped');
  assert.equal((await searchWeb({ env, fetch: f }, null, '斑鳩')).status, 'skipped');
  assert.equal(seen.length, 0);
});

test('所有 Brave 查询都失败时 status 为 error', async () => {
  const fail = (async () => new Response('boom', { status: 500 })) as typeof fetch;
  assert.equal((await searchWeb({ env, fetch: fail }, fakeDb().db, '斑鳩')).status, 'error');
});
