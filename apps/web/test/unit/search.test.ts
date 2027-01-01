import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWebQueries,
  classifyUrl,
  createHandler,
  extractPrice,
  normalizeQuery,
  parseGrade,
  parseSites,
  safeEqual,
  tokenize,
} from '../../api/search.ts';
import type { Db, Deps } from '../../api/search.ts';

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

test('口令比较', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', 'x'), false);
});

// ---------- 处理请求 ----------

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

function deps(over: Partial<Deps> & { db?: Db | null } = {}): Deps {
  const db = over.db === undefined ? fakeDb().db : over.db;
  return {
    env: { ACCESS_TOKEN: 'secret', BRAVE_API_KEY: 'k', ...over.env },
    fetch: over.fetch ?? braveFetch({}),
    getDb: over.getDb ?? (async () => db),
  };
}

const req = (q: string, token = 'secret', method = 'GET') =>
  new Request(`https://example.test/api/search?q=${encodeURIComponent(q)}`, {
    method,
    headers: token ? { 'x-access-token': token } : {},
  });

test('没设置 ACCESS_TOKEN 时一律拒绝', async () => {
  const res = await createHandler(deps({ env: { ACCESS_TOKEN: undefined } }))(req('斑鳩'));
  assert.equal(res.status, 503);
});

test('口令不对 401，关键词太短 400，非 GET 405', async () => {
  const h = createHandler(deps());
  assert.equal((await h(req('斑鳩', 'wrong'))).status, 401);
  assert.equal((await h(req('斑鳩', ''))).status, 401);
  assert.equal((await h(req('斑'))).status, 400);
  assert.equal((await h(req('斑鳩', 'secret', 'POST'))).status, 405);
});

test('卡库 + 网页：分组、去重、丢 magi、单个查询失败不影响其他', async () => {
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
  const res = await createHandler(deps({ fetch: fetchFn, db }))(req('斑鳩　SP PSA10'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = (await res.json()) as any;

  assert.equal(body.query, '斑鳩 SP PSA10');
  assert.deepEqual(body.grade, { grader: 'PSA', grade: 10 });

  // 卡库：评级词不进匹配词；PSA 10 规格被标出
  const cardCall = calls.find((c) => c.sql.includes('from card c'));
  assert.deepEqual(cardCall?.params, [['斑鳩', 'SP']]);
  assert.equal(body.cards.status, 'ok');
  assert.equal(body.cards.cards[0].card_no, 'LO-6408-S');
  assert.deepEqual(body.cards.cards[0].skus.map((s: any) => s.wanted), [true, false]);

  // 网页：先记 3 次额度，再发 3 个查询；ヤフオク 那个 429
  const reserve = calls.find((c) => c.sql.includes('insert into api_usage'));
  assert.deepEqual(reserve?.params, [3, 950]);
  assert.equal(seen.length, 3);
  assert.ok(seen.every((u) => u.searchParams.get('country') === 'JP'));
  assert.equal(body.web.status, 'ok');
  assert.equal(body.web.errors.length, 1);
  assert.deepEqual(body.web.groups.map((g: any) => [g.id, g.items.length]), [['mercari', 2], ['yuyutei', 1]]);
  assert.equal(body.web.groups[0].items[0].price_jpy, 98000);
  assert.equal(body.web.groups[0].items[1].price_jpy, 35000);
  assert.ok(!JSON.stringify(body).includes('magi.camp'));
  assert.deepEqual(body.web.usage, { used: 3, limit: 950 });
});

test('额度用完就不查 Brave', async () => {
  const seen: URL[] = [];
  const { db } = fakeDb({ budgetOk: false });
  const res = await createHandler(deps({ db, fetch: braveFetch({}, seen) }))(req('斑鳩 SP'));
  const body = (await res.json()) as any;
  assert.equal(body.web.status, 'skipped');
  assert.match(body.web.reason, /额度/);
  assert.equal(seen.length, 0);
});

test('没有 Brave key 或没有数据库时跳过对应部分', async () => {
  const noKey = (await (await createHandler(deps({ env: { BRAVE_API_KEY: undefined } }))(req('斑鳩'))).json()) as any;
  assert.equal(noKey.web.status, 'skipped');
  assert.equal(noKey.cards.status, 'ok');

  const noDb = (await (await createHandler(deps({ db: null }))(req('斑鳩'))).json()) as any;
  assert.equal(noDb.cards.status, 'skipped');
  assert.equal(noDb.web.status, 'skipped');
});

test('数据库连不上：报错里不带连接串', async () => {
  const h = createHandler(
    deps({
      getDb: async () => {
        throw new Error('connect failed postgresql://user:pass@host/db');
      },
    }),
  );
  const body = (await (await h(req('斑鳩'))).json()) as any;
  assert.equal(body.cards.status, 'skipped');
  assert.ok(!JSON.stringify(body).includes('pass@host'));
});

test('所有 Brave 查询都失败时 status 为 error', async () => {
  const fail = (async () => new Response('boom', { status: 500 })) as typeof fetch;
  const body = (await (await createHandler(deps({ fetch: fail }))(req('斑鳩'))).json()) as any;
  assert.equal(body.web.status, 'error');
  assert.equal(body.web.errors.length, 3);
});
