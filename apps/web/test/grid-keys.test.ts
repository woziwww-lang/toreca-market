import { expect, test } from 'vitest';
import { nextIndex } from '../lib/client/grid-keys.ts';

// 7 张卡、一行 4 张：0 1 2 3 / 4 5 6
test('方向键：左右一张，上下一行，走到头留在原地', () => {
  const go = (key: string, from: number) => nextIndex(key, from, 7, 4);
  expect(go('ArrowRight', 0)).toBe(1);
  expect(go('ArrowRight', 6)).toBe(6);
  expect(go('ArrowLeft', 0)).toBe(0);
  expect(go('ArrowDown', 1)).toBe(5);
  expect(go('ArrowDown', 3)).toBe(6); // 正下方没有卡，去最后一张
  expect(go('ArrowDown', 5)).toBe(5);
  expect(go('ArrowUp', 5)).toBe(1);
  expect(go('ArrowUp', 2)).toBe(2);
});

test('别的键不管；右边看的卡不在列表里时从第一张算起', () => {
  expect(nextIndex('a', 0, 7, 4)).toBeNull();
  expect(nextIndex('ArrowRight', 0, 0, 1)).toBeNull();
  expect(nextIndex('ArrowRight', -1, 7, 4)).toBe(1);
});
