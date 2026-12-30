// 粒子、圓環、震動、閃光
import { rnd, clamp } from "./base.js";
export class Fx {
  constructor() { this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches; this.clear(); }
  clear() { this.p = []; this.r = []; this.w = []; this.ox = this.oy = this.sh = this.ca = this.white = 0; }
  add(k, x, y, vx, vy, l, s, c, g = 0) { if (this.p.length < 420) this.p.push({ k, x, y, vx, vy, l, L: l, s, c, g }); } // k：0 發光點 1 實心 2 煙塵 3 拖線
  dust(x, y, n, c = "#a9a0c8", sp = 160) { for (let i = 0; i < n; i++) this.add(2, x + rnd(-12, 12), y + rnd(-6, 2), rnd(-sp, sp * .4), rnd(-110, -10), rnd(.25, .6), rnd(3, 7), c, -60); }
  spark(x, y, n, c, sp = 460, dx = 0, dy = 0) { for (let i = 0; i < n; i++) { const a = rnd(6.283), v = rnd(.3, 1) * sp; this.add(3, x, y, Math.cos(a) * v + dx, Math.sin(a) * v + dy, rnd(.18, .5), rnd(1.5, 3), c, 900); } }
  ring(x, y, R, c, T = .4) { this.r.push({ x, y, R, c, t: 0, T }); }
  wave(x, y, R, p = 6) { if (!this.calm) this.w.push({ x, y, R, p, t: 0, T: .45 }); }
  shake(v) { if (!this.calm) this.sh = Math.max(this.sh, v); }
  flash(v) { this.white = Math.max(this.white, this.calm ? v * .3 : v); }
  update(h) {
    for (const p of this.p) { p.l -= h; p.vy += p.g * h; p.x += p.vx * h; p.y += p.vy * h; if (p.k === 2) { p.vx *= 1 - 2.5 * h; } } this.p = this.p.filter(p => p.l > 0); for (const k of ["r", "w"]) { for (const q of this[k]) q.t += h; this[k] = this[k].filter(q => q.t < q.T); }
    this.sh = Math.max(0, this.sh - h * 26); const a = rnd(6.283); this.ox = Math.cos(a) * this.sh; this.oy = Math.sin(a) * this.sh; this.ca = Math.max(0, this.ca - h * 4); this.white = clamp(this.white - h * 4, 0, 1);
  }
}
