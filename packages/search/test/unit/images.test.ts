import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardImageUrl, IMAGE_ORIGINS, WatchInput } from '../../src/index.ts';

test('官网卡面网址', () => {
  const url = (game: string, cardNo: string, isParallel = false) => cardImageUrl({ game, cardNo, isParallel });
  assert.equal(url('lycee', 'LO-6408-S'), 'https://lycee-tcg.com/card/image/LO-6408-S.png');
  assert.equal(url('lycee', 'LO-6408'), 'https://lycee-tcg.com/card/image/LO-6408.png');
  assert.equal(url('dbfw', 'E-99'), 'https://www.dbs-cardgame.com/fw/images/cards/card/jp/E-99.webp');
  assert.equal(url('dbfw', 'E-99', true), 'https://www.dbs-cardgame.com/fw/images/cards/card/jp/E-99_p1.webp');
  assert.equal(url('dbfw', 'FB05-119'), 'https://www.dbs-cardgame.com/fw/images/cards/card/jp/FB05-119.webp');
  // 官网没有的，或卡号格式不对的，不拼网址
  for (const [g, n] of [['lycee', 'MARKER-LF-TOKYO-2LOSS'], ['dbfw', '../x'], ['other', 'E-99'], ['lycee', 'LO-6408/../x']] as const) assert.equal(url(g, n), null);
  assert.ok(IMAGE_ORIGINS.every((o) => new URL(o).origin === o));
});

test('关注的输入：撤销时带回的时间只接受时间格式', () => {
  assert.equal(WatchInput.safeParse({ skuId: 1, createdAt: '2027-01-02 03:07:10.331123+00' }).success, true);
  assert.equal(WatchInput.safeParse({ skuId: 1, createdAt: 'now()' }).success, false);
  assert.equal(WatchInput.safeParse({ skuId: 0 }).success, false);
});
