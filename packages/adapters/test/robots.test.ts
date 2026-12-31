import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowed } from '../src/index.ts';

// 按 magi 的规则结构写的测试样本：具名 AI 爬虫拦搜索页，通用组不拦。
const aiBlocking = `
User-agent: *
Disallow: /mypage/

User-agent: Claude-User
User-agent: GPTBot
Disallow: /items/search
Disallow: /mypage/
`;

test('具名 AI 爬虫被拦截搜索页，通用 UA 不拦', () => {
  assert.equal(isAllowed(aiBlocking, 'Claude-User/1.0', '/items/search?keyword=psa'), false);
  assert.equal(isAllowed(aiBlocking, 'toreca-market/0.1', '/items/search?keyword=psa'), true);
  assert.equal(isAllowed(aiBlocking, 'toreca-market/0.1', '/mypage/settings'), false);
});

// 按 Yahoo!フリマ 的规则结构写的测试样本：带 sold、价格参数的搜索被拦。
const paramBlocking = `
User-agent: *
Disallow: /search/*?*sold=
Disallow: /search/*?*minPrice=
Disallow: /item/*/edit
`;

test('通配符和查询参数', () => {
  assert.equal(isAllowed(paramBlocking, 'bot', '/search/PSA10'), true);
  assert.equal(isAllowed(paramBlocking, 'bot', '/search/PSA10?open=1&sold=1'), false);
  assert.equal(isAllowed(paramBlocking, 'bot', '/search/PSA10?minPrice=1000'), false);
  assert.equal(isAllowed(paramBlocking, 'bot', '/item/z123/edit'), false);
  assert.equal(isAllowed(paramBlocking, 'bot', '/item/z123'), true);
});

test('最长匹配，Allow 能覆盖较短的 Disallow；$ 结尾', () => {
  const txt = `
User-agent: *
Disallow: /closedsearch/
Allow: /closedsearch/closedsearch
Disallow: /*.json$
`;
  assert.equal(isAllowed(txt, 'bot', '/closedsearch/other'), false);
  assert.equal(isAllowed(txt, 'bot', '/closedsearch/closedsearch?p=psa'), true);
  assert.equal(isAllowed(txt, 'bot', '/data.json'), false);
  assert.equal(isAllowed(txt, 'bot', '/data.json?x=1'), true);
});

test('没有规则时默认允许', () => {
  assert.equal(isAllowed('User-agent: *\nCrawl-delay: 1\n', 'bot', '/anything'), true);
  assert.equal(isAllowed('', 'bot', '/anything'), true);
});
