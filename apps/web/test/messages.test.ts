import { createTranslator } from 'next-intl';
import { expect, test } from 'vitest';
import en from '../messages/en.json';
import ja from '../messages/ja.json';
import zh from '../messages/zh.json';
import titleChars from '../app/fonts/title-chars.json';
import titleKeys from '../lib/title-keys.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v]] : Object.entries(flatten(v, `${prefix}${k}.`)))),
  );
}

// 取出 {count}、{query} 这类变量名
const variables = (s: string) => [...new Set([...s.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

const all = { ja: flatten(ja), zh: flatten(zh), en: flatten(en) };

test.each(['zh', 'en'] as const)('%s 和日文的键完全一致，变量也一致', (locale) => {
  expect(Object.keys(all[locale]).sort()).toEqual(Object.keys(all.ja).sort());
  for (const [key, text] of Object.entries(all.ja)) {
    expect(variables(all[locale][key] ?? ''), key).toEqual(variables(text));
    expect(all[locale][key]?.trim(), key).not.toBe('');
  }
});

test.each(['ja', 'zh', 'en'] as const)('%s 的每一句都能正常渲染', (locale) => {
  const messages = { ja, zh, en }[locale];
  const t = createTranslator({ locale, messages, onError: (e) => { throw e; } }) as (key: string, values: object) => string;
  const values = { query: 'x', count: 2, id: 'a', time: '1', ms: 1, cards: 1, hours: 2, limit: 1, used: 1, devices: 1, version: 'abc1234', grade: 'PSA 10', condition: 'A', no: 'LO-6406' };
  for (const key of Object.keys(all.ja)) expect(t(key, values), key).not.toMatch(/[{}]/);
});

test.each(['ja', 'zh', 'en'] as const)('%s 的标题用字都在标题字体里（缺了就重跑 scripts/build-title-fonts.py）', (locale) => {
  const have = new Set(titleChars[locale === 'zh' ? 'zh' : 'ja']);
  for (const key of titleKeys) {
    expect(all[locale][key], key).toBeTruthy();
    expect([...(all[locale][key] ?? '')].filter((c) => !have.has(c)).join(''), key).toBe('');
  }
});
