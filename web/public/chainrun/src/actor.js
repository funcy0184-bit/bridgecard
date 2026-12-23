// 會動的人：主角（跑、盪、飛、翻跟斗、披風）和被撞飛的敵人
import { clamp, lerp, rnd } from "./base.js";
import { pose, Limbs, NJ } from "./figure.js";
import { HALF } from "./tune.js";
class Ribbon {
  constructor(n, len) { this.n = n; this.len = len; this.p = new Float32Array(n * 2); this.q = new Float32Array(n * 2); }
  reset(x, y) { for (let i = 0; i < this.n; i++) { this.p[i * 2] = this.q[i * 2] = x - i * this.len; this.p[i * 2 + 1] = this.q[i * 2 + 1] = y; } }
  step(h, x, y, wx, wy) {
    const { p, q, n, len } = this, d = Math.pow(.02, h); p[0] = x; p[1] = y;
    for (let i = 1; i < n; i++) { const k = i * 2, vx = (p[k] - q[k]) * d, vy = (p[k + 1] - q[k + 1]) * d; q[k] = p[k]; q[k + 1] = p[k + 1]; p[k] += clamp(vx, -40, 40) + wx * h * h; p[k + 1] += clamp(vy, -40, 40) + wy * h * h; }
    for (let it = 0; it < 4; it++) for (let i = 1; i < n; i++) { const A = i * 2 - 2, B = i * 2, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], l = Math.hypot(dx, dy) || .01, e = (l - len) / l; if (i === 1) { p[B] -= dx * e; p[B + 1] -= dy * e; } else { p[A] += dx * e * .3; p[A + 1] += dy * e * .3; p[B] -= dx * e * .7; p[B + 1] -= dy * e * .7; } }
  }
}
export class Hero {
  constructor() { this.pts = new Float32Array(NJ * 2); this.tmp = new Float32Array(NJ * 2); this.loc = new Float32Array(NJ * 2); this.cape = [new Ribbon(7, 9), new Ribbon(7, 9.5), new Ribbon(7, 9)]; this.scarf = [new Ribbon(13, 9), new Ribbon(10, 9)]; this.reset(0, 0); }
  reset(x, y) { this.ph = 0; this.lw = 0; this.sq = 0; this.cr = 0; this.flip = 0; this.flipV = 0; this.gT = 0; this.ghosts = []; this.path = []; for (const r of [...this.cape, ...this.scarf]) r.reset(x, y - 26); this.ox = this.oy = undefined; this.fresh = true; }
  spin(n = 1) { this.flip = 0; this.flipV = n; } // 完美放手：往前翻一圈
  land(v) { this.sq = clamp(v / 2600, .08, .42); this.cr = clamp(v / 1500, .1, 1); this.flipV = 0; this.flip = 0; }
  step(h, s, x, y) {
    const vx = s.vx, on = s.ground, sw = s.state === "swing", run = on ? clamp(vx / 300, 0, 1) : 0, stride = 16 + 15 * clamp(vx / 480, 0, 1.5), E = t => this.fresh ? 1 : 1 - Math.exp(-h / t);
    this.ph += Math.abs(vx) * h / stride; this.sq *= Math.pow(.0004, h); this.cr *= Math.pow(.002, h);
    let lw = on ? .16 + clamp((vx - 300) / 1300, 0, 1) * .5 : sw ? clamp(-s.ang * .55 + .1, -.75, .6) : clamp(.25 + s.vy / 2600, -.35, .8); if (s.wall) lw = -.1;
    this.lw = lerp(this.lw, lw, E(.05));
    if (this.flipV) { this.flip += h / .46 * this.flipV; if (this.flip >= 1) { this.flip = 0; this.flipV = 0; } }
    let armR = null, armL = null; if (sw || s.state === "shoot" || s.state === "zip") { const a = Math.atan2(s.hy - (y - 26), s.hx - x); armR = { a, e: .98 }; if (sw) armL = { a: a + .12, e: .8 }; } else if (!on && !this.flipV) armL = { a: -2.5 + Math.sin(s.t * 9) * .3, e: .9 };
    pose(this.tmp, { x: 0, y: 0, s: 1, f: 1, uf: 1, ph: this.ph, run, stride, md: 1, air: !on, vy: sw ? 200 : s.vy, lw: this.lw, crouch: clamp(this.cr + (this.flipV ? .9 : 0), 0, 1), armL, armR, t: s.t });
    if (sw) for (const [i, k] of [[7, .5], [8, 1], [9, .35], [10, .8]]) { this.tmp[i * 2] -= clamp(s.tv / 1200, -1, 1) * 17 * k; this.tmp[i * 2 + 1] -= Math.abs(clamp(s.tv / 1200, -1, 1)) * 6 * k; } // 腿被慣性拖在後面
    const kl = E(.024), ka = E(armR ? .01 : .035), fy = HALF + 1, fl = this.flip * Math.PI * 2 * (1), ca = Math.cos(fl), sa = Math.sin(fl);
    for (let i = 0; i < NJ; i++) { const k = i > 6 || i < 3 ? kl : ka; for (let d = 0; d < 2; d++) this.loc[i * 2 + d] += (this.tmp[i * 2 + d] - this.loc[i * 2 + d]) * k; let px = this.loc[i * 2] * (1 + this.sq * .5), py = fy + this.loc[i * 2 + 1] * (1 - this.sq * .55); if (this.flip) { const ty = py + 4; const q = px * ca - ty * sa; py = px * sa + ty * ca - 4; px = q; } this.pts[i * 2] = x + px; this.pts[i * 2 + 1] = y + py; }
    const nx = this.pts[0], ny = this.pts[1], w = Math.sin(s.t * 3.1) * 260 + Math.sin(s.t * 7.3) * 160, n = Math.max(1, Math.round(h * 120)), q = h / n;
    const ox = this.ox ?? nx, oy = this.oy ?? ny; this.ox = nx; this.oy = ny; for (let k = 1; k <= n; k++) { const X = lerp(ox, nx, k / n), Y = lerp(oy, ny, k / n); this.cape.forEach((r, i) => r.step(q, X - 1 - i * 3, Y + 1 + i, -300 - i * 260 + w, 1500 - i * 150)); this.scarf.forEach((r, i) => r.step(q, X - 3, Y - 2, -700 + i * 200 + w * 3, 300 + i * 500 + Math.sin(s.t * 11 + i) * 900)); }
    this.path.push(x, y); while (this.path.length > 44) this.path.splice(0, 2);
    this.gT -= h; if (s.speed > 980 && this.gT <= 0) { this.gT = .026; this.ghosts.push({ p: this.pts.slice(), a: 1 }); if (this.ghosts.length > 12) this.ghosts.shift(); } for (const o of this.ghosts) o.a -= h * 4.6; if (this.ghosts.length && this.ghosts[0].a <= 0) this.ghosts.shift(); this.fresh = false;
  }
}
export class Foe {
  constructor(f) { this.f = f; this.s = f.heavy ? 1.5 : 1; this.big = f.heavy; this.x = f.x; this.y = f.top; this.pts = new Float32Array(NJ * 2); this.seed = rnd(100); this.rag = false; this.t = 0; }
  kick(vx, vy) { this.rag = true; this.vx = vx * rnd(.9, 1.15); this.vy = vy * rnd(.85, 1.2); this.a = 0; this.av = rnd(6, 13); this.limbs = new Limbs(); this.limbs.copy(this.pts); this.cx = this.x; this.cy = this.y - 52 * this.s; this.t = 0; }
  step(h, near, t) {
    const s = this.s;
    if (!this.rag) { const k = near ? 1 : 0, a = -1.9 + Math.sin(t * 6 + this.seed) * .25; pose(this.pts, { x: this.x, y: this.y, s, f: -1, ph: 0, run: 0, lean: .1 + k * .1, crouch: .14 + k * .1, t: t + this.seed, armR: { a, e: .85 }, armL: null }); return; }
    this.t += h; this.vy += 1900 * h; this.cx += this.vx * h; this.cy += this.vy * h; this.a += this.av * h; const c = Math.cos(this.a), q = Math.sin(this.a); this.limbs.step(Math.min(h, .02), s, { x: this.cx + q * 16 * s, y: this.cy - c * 16 * s }, { x: this.cx - q * 16 * s, y: this.cy + c * 16 * s }, this.a, 1900, .25, -1, null); this.pts.set(this.limbs.p); this.x = this.cx; this.y = this.cy;
  }
}
