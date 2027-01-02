import { expect, test } from 'vitest';
import { stepSpring } from '../lib/client/tilt.ts';
import type { Spring } from '../lib/client/tilt.ts';
import { glossOf } from '../lib/gloss.ts';

const still: Spring = { x: 0, y: 0, vx: 0, vy: 0 };
const run = (s: Spring, target: { x: number; y: number }, held: boolean, frames: number, dt = 1 / 60) => {
  const xs: number[] = [];
  for (let i = 0; i < frames; i++) xs.push((s = stepSpring(s, target, held, dt)).x);
  return { s, xs };
};

test('按下的第一帧转动不到 1 度（最大 15 度），之后 0.25 秒内跟上，不会转过头', () => {
  const { xs } = run(still, { x: 1, y: 0 }, true, 60);
  expect((xs[0] ?? 1) * 15).toBeLessThan(1);
  expect(xs[14]).toBeGreaterThan(0.9);
  expect(Math.max(...xs)).toBeLessThan(1.02);
});

test('松手时带一点回弹，1 秒内停下来', () => {
  const { s, xs } = run({ x: 1, y: 0, vx: 0, vy: 0 }, { x: 0, y: 0 }, false, 60);
  expect(Math.min(...xs)).toBeLessThan(-0.05);
  expect(Math.min(...xs)).toBeGreaterThan(-0.35);
  expect(Math.abs(s.x)).toBeLessThan(0.02);
});

test('掉帧很严重时也不会抖飞', () => {
  const { xs } = run(still, { x: 1, y: 0 }, true, 200, 0.5);
  expect(Math.max(...xs.map(Math.abs))).toBeLessThan(1.1);
});

test('光按工艺分，签名最优先', () => {
  const card = { rarity: null, isParallel: false, finish: null, signatureKind: null } as const;
  expect(glossOf(card)).toBe('plain');
  expect(glossOf({ ...card, rarity: 'PR' })).toBe('plain');
  expect(glossOf({ ...card, rarity: 'KR' })).toBe('rare');
  expect(glossOf({ ...card, rarity: 'SSP', finish: 'FOIL' })).toBe('foil');
  expect(glossOf({ ...card, rarity: 'SP', signatureKind: 'FOIL_STAMPED' })).toBe('sign');
  expect(glossOf({ ...card, isParallel: true })).toBe('parallel');
});
