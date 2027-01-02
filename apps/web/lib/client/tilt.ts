'use client';

// 大卡的手感：角度由弹簧带着走，不是手指一碰就跳过去。
// 按住时绷得紧、不回弹；松手时松一点，带着松手那一刻的速度轻轻晃回正面。

export interface Spring {
  x: number; // -1 到 1，左右
  y: number;
  vx: number;
  vy: number;
}
const HELD = { stiffness: 440, damping: 41 };
const FREE = { stiffness: 150, damping: 13 };
const SUBSTEP = 1 / 240; // 秒。掉帧时也分成小步算，不会抖飞

export function stepSpring(s: Spring, target: { x: number; y: number }, held: boolean, seconds: number): Spring {
  const { stiffness, damping } = held ? HELD : FREE;
  let { x, y, vx, vy } = s;
  for (let left = Math.min(seconds, 0.05); left > 0; left -= SUBSTEP) {
    const h = Math.min(left, SUBSTEP);
    vx += (stiffness * (target.x - x) - damping * vx) * h;
    vy += (stiffness * (target.y - y) - damping * vy) * h;
    x += vx * h;
    y += vy * h;
  }
  return { x, y, vx, vy };
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const REACH = 0.42; // 手指移动卡宽的 42%，就转到最大角度
const TAP = 6; // 像素。没怎么动就松手算点了一下，轻晃一下表示它能转

// card 上写三个变量：--x、--y 是角度，--m 是光的强弱（正对着时为 0，看得清画面）
export function attachTilt(area: HTMLElement, card: HTMLElement): { nudge: (kick?: number) => void; detach: () => void } {
  let s: Spring = { x: 0, y: 0, vx: 0, vy: 0 };
  let target = { x: 0, y: 0 };
  let held = false;
  let frame = 0;
  let last = 0;
  let start: { px: number; py: number; x: number; y: number } | null = null;

  function paint() {
    card.style.setProperty('--x', s.x.toFixed(4));
    card.style.setProperty('--y', s.y.toFixed(4));
    card.style.setProperty('--m', Math.min(1, Math.hypot(s.x, s.y) * 1.3).toFixed(3));
  }
  function tick(now: number) {
    s = stepSpring(s, target, held, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    const still = Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.x - target.x) + Math.abs(s.y - target.y) < 0.004;
    if (still) s = { ...target, vx: 0, vy: 0 };
    paint();
    frame = still ? 0 : requestAnimationFrame(tick);
  }
  function run() {
    if (frame) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' || calm()) return;
    start = { px: e.clientX, py: e.clientY, x: s.x, y: s.y }; // 从现在的角度接着转
  }
  function move(e: PointerEvent) {
    if (calm()) return;
    const r = area.getBoundingClientRect();
    if (e.pointerType === 'mouse') {
      target = { x: clamp(((e.clientX - r.left) / r.width) * 2 - 1), y: clamp(((e.clientY - r.top) / r.height) * 2 - 1) };
    } else {
      if (!start) return;
      const reach = r.width * REACH;
      target = { x: clamp(start.x + (e.clientX - start.px) / reach), y: clamp(start.y + (e.clientY - start.py) / reach) };
    }
    held = true;
    run();
  }
  function rest(e?: PointerEvent) {
    const tapped = e?.type === 'pointerup' && start && Math.hypot(e.clientX - start.px, e.clientY - start.py) < TAP;
    start = null;
    held = false;
    target = { x: 0, y: 0 };
    if (tapped) s.vx += 5;
    run();
  }
  const up = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') rest(e);
  };

  area.addEventListener('pointerdown', down);
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerup', up);
  area.addEventListener('pointerleave', rest);
  area.addEventListener('pointercancel', rest);
  return {
    nudge(kick = 5) {
      if (held || calm()) return;
      s.vx += kick;
      run();
    },
    detach() {
      cancelAnimationFrame(frame);
      area.removeEventListener('pointerdown', down);
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerup', up);
      area.removeEventListener('pointerleave', rest);
      area.removeEventListener('pointercancel', rest);
    },
  };
}
