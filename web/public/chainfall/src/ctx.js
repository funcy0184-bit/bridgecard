// 全部系統共用的一個籃子，避免模組互相繞圈引用。
export const G = { time: 0, paused: false };

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap = a => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const sgn = v => v < 0 ? -1 : 1;
export const pick = a => a[Math.random() * a.length | 0];
export const approach = (v, to, d) => v < to ? Math.min(to, v + d) : Math.max(to, v - d);
export const hyp = Math.hypot;

// 固定種子亂數：美術每次長一樣
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// 點到線段的距離平方
export function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  const ex = px - ax - dx * t, ey = py - ay - dy * t;
  return ex * ex + ey * ey;
}
