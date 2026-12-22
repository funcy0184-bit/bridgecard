// 特效：粒子、衝擊波、刀光、裂痕、速度線。只管好看，不影響物理。
import { G, clamp, rnd, sgn } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { LAVA, W } from "./level.js";

const DUST = ["#5d668c", "#7a81a6", "#434c74", "#9a93ac"], ROCK = ["#485a83", "#6c81a8", "#2e3a5c", "#9db2cc"], FIRE = ["#fff1c5", "#ffc66b", "#ff702e", "#c2352e"];
const pick = a => a[Math.random() * a.length | 0];
export class ParticleSystem {
  constructor() { this.p = []; this.rings = []; this.waves = []; this.slashes = []; this.marks = []; this.flashes = []; this.lines = 0; this.lineA = 0; this.white = 0; }
  // k: 0 塵(場景) 1 火花(發光拉線) 2 石屑(彈跳) 3 火星(發光飄) 4 聚氣
  add(k, x, y, vx, vy, life, size, col, g = 0) {
    const cap = Math.min(T.particleLimit, Q().parts);
    if (this.p.length >= cap) { if (k === 0 || Math.random() < .5) return; this.p.splice(Math.random() * this.p.length | 0, 1); }
    this.p.push({ k, x, y, vx, vy, t: 0, life, size, col, g, fy: k === 2 ? G.phys.floorBelow(x, y - 4, 700) : 0, tx: 0, ty: 0 });
  }
  n(n) { const v = n * T.particles * (Q().fx ? 1 : .5); return (v | 0) + (Math.random() < v % 1 ? 1 : 0); }
  dust(x, y, n, spread = 20) { for (let i = this.n(n); i--;) this.add(0, x + rnd(-spread, spread), y + rnd(-spread, spread) * .25, rnd(-70, 70) + rnd(-1, 1) * spread, rnd(-90, -8), rnd(.4, 1.1), rnd(5, 15), pick(DUST)); }
  crumbs(x, y, n, vx = 0, vy = 0, col) { for (let i = this.n(n); i--;) this.add(2, x + rnd(-10, 10), y + rnd(-10, 10), vx + rnd(-210, 210), vy - rnd(20, 330), rnd(.7, 1.8), rnd(2, 6), col || pick(ROCK), 1500); }
  sparks(x, y, n, dx, dy, sp, col) { for (let i = this.n(n); i--;) { const a = Math.atan2(dy, dx) + rnd(-.95, .95), s = sp * rnd(.35, 1.25); this.add(1, x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(.12, .42), rnd(1, 2.4), col, 900); } }
  burst(x, y, col, n) { for (let i = this.n(n); i--;) { const a = rnd(7), s = rnd(80, 460); this.add(3, x, y, Math.cos(a) * s, Math.sin(a) * s - 90, rnd(.3, .9), rnd(2, 5), col, 420); } }
  gather(x, y) { const a = rnd(7), d = rnd(40, 80); this.add(4, x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d * 4, -Math.sin(a) * d * 4, .24, 3, "#49FFE1"); }
  ring(x, y, r, col) { this.rings.push({ x, y, r, t: 0, life: .26, col }); }
  shock(x, y, r) { this.waves.push({ x, y, r, t: 0, life: .36 }); if (this.waves.length > 4) this.waves.shift(); this.rings.push({ x, y, r, t: 0, life: .3, col: "#FFF1C5" }); }
  slash(x, y, a) { this.slashes.push({ x, y, a, t: 0, life: .15, len: 78, col: "#dffff8" }); }
  arc(x, y, f, s) { this.slashes.push({ x, y, arc: f, s, t: 0, life: .16, col: "#EF3154" }); }
  streak(x, y, vx, vy) { const a = Math.atan2(vy, vx); for (let i = this.n(16); i--;) { const s = rnd(300, 1100); this.add(1, x + rnd(-14, 14), y + rnd(-14, 14), Math.cos(a) * s, Math.sin(a) * s, rnd(.1, .3), 2, pick(["#49FFE1", "#FFF1C5"])); } }
  speedLines(a) { this.lines = .22; this.lineA = a; }
  cracks(x, y) { this.marks.push({ x, y, t: 0, seed: rnd(1e4) | 0 }); if (this.marks.length > 14) this.marks.shift(); }
  flash(x, y, r, col, life = .18) { this.flashes.push({ x, y, r, col, t: 0, life }); }
  explosion(x, y, r) {
    this.flash(x, y, r * 2.6, "#ff9a4a", .5); this.shock(x, y, r * 1.1); this.white = Math.max(this.white, T.reduced ? 0 : .4);
    for (let i = this.n(46); i--;) { const a = rnd(7), s = rnd(60, 760); this.add(3, x, y, Math.cos(a) * s, Math.sin(a) * s - 160, rnd(.3, 1), rnd(4, 14), pick(FIRE), -160); }
    this.dust(x, y, 26, r * .5); this.sparks(x, y, 26, 0, -1, 1100, "#ffc66b"); this.crumbs(x, y, 14, 0, -200);
  }
  lavaPop(x) { this.flash(x, LAVA.y, 150, "#ff702e", .3); for (let i = this.n(22); i--;) this.add(3, x + rnd(-20, 20), LAVA.y, rnd(-150, 150), rnd(-640, -160), rnd(.4, 1), rnd(3, 8), pick(FIRE), 1300); }
  dissolve(e) { const P = e.pts; for (let i = 0; i < P.length; i += 2) for (let k = this.n(2); k--;) this.add(3, P[i], P[i + 1], rnd(-40, 40), rnd(-130, -30), rnd(.4, 1.1), rnd(2, 4), pick(["#EF3154", "#7a1c3c"]), -60); }
  portal(x, y) { this.ring(x, y, 60, "#EF3154"); this.burst(x, y, "#EF3154", 9); }
  update(h) { // h 已含時間縮放
    const p = this.p;
    for (let i = p.length; i--;) {
      const q = p[i]; q.t += h; if (q.t >= q.life) { p[i] = p[p.length - 1]; p.pop(); continue; }
      q.vy += q.g * h; const d = q.k === 0 ? Math.exp(-2.6 * h) : q.k === 3 ? Math.exp(-2.2 * h) : 1; q.vx *= d; q.vy *= d; q.x += q.vx * h; q.y += q.vy * h;
      if (q.k === 2 && q.y > q.fy) { q.y = q.fy; q.vy *= -.35; q.vx *= .6; if (Math.abs(q.vy) < 40) q.vy = 0; }
    }
    for (const L of [this.rings, this.waves, this.slashes, this.flashes]) for (let i = L.length; i--;) if ((L[i].t += h) >= L[i].life) L.splice(i, 1);
    for (const m of this.marks) m.t += h; if (this.marks[0]?.t > 14) this.marks.shift();
    if (this.lines > 0) this.lines -= h; if (this.white > 0) this.white = Math.max(0, this.white - h * 3.4);
    if (Math.random() < h * 9 * T.bgDetail) { const x = clamp(G.cam.x + rnd(-700, 700), 0, W); this.add(3, x, G.cam.y + rnd(0, 380), rnd(-20, 30), rnd(-70, -25), rnd(2, 4), rnd(2, 3), "#ff8a4a", -12); }
    if (Math.random() < h * 8) this.add(3, LAVA.x + rnd(LAVA.w), LAVA.y, rnd(-16, 16), rnd(-160, -60), rnd(.6, 1.5), rnd(2, 5), pick(FIRE), 40);
  }
}
export { sgn };
