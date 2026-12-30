// 關卡：一段一段往右長。屋頂 → 斷口 → 屋頂…，上空有一路連綿的鋼樑，往哪裡射都勾得到。越遠斷口越寬、屋頂越短、鋼樑的缺口越大
import { clamp, lerp, rng } from "./base.js";
import { M } from "./tune.js";
export const BLOCK = 64, BEAM = 40; // 房子寬度一律是 BLOCK 的倍數；鋼樑厚度
export class Level {
  constructor(seed) {
    this.r = rng(seed); this.roofs = []; this.beams = []; this.orbs = []; this.foes = []; this.barrels = []; this.n = 0; this.top = 600; this.bx = -960;
    this.roof(-960, 30, 600, 0); this.end = 960; this.girders(0);
  }
  roof(x, blocks, top, d) { const r = { x, w: blocks * BLOCK, top, id: this.n++, look: this.r() * 1e6 | 0, d }; this.roofs.push(r); return r; }
  // 這個位置底下的路面大概多高（斷口就取兩邊的中間）
  path(x) { let a = this.roofs[0]; for (const r of this.roofs) { if (x < r.x) { const x0 = a.x + a.w; return lerp(a.top, r.top, clamp((x - x0) / Math.max(1, r.x - x0), 0, 1)); } a = r; if (x <= r.x + r.w) return r.top; } return a.top; }
  girders(d) {
    const R = this.r, a = (lo, hi) => lo + R() * (hi - lo);
    while (this.bx < this.end) { const w = Math.round(a(5, 13)) * BLOCK, y = this.path(this.bx + w / 2) - a(270, 360); this.beams.push({ x: this.bx, w, y, look: R() * 1e6 | 0 }); this.bx += w + (R() < d * .55 ? a(90, lerp(140, 460, d)) : a(0, 26)); }
  }
  // 斷口上排一道弧形魂火：照著它盪就是漂亮的路線
  arc(x, y, r = 205, a0 = -.55, a1 = .85) { for (let a = a0; a <= a1; a += .28) this.orbs.push({ x: x + Math.sin(a) * r, y: y + Math.cos(a) * r, got: false }); }
  ensure(x) { while (this.end < x) this.section(); }
  section() {
    const R = this.r, d = clamp((this.end / M - 40) / 2600, 0, 1), first = this.n < 4, a = (lo, hi) => lo + R() * (hi - lo);
    const gap = first ? 340 + this.n * 50 : a(lerp(340, 600, d), lerp(640, 2300, d)), n = Math.max(1, Math.round(gap / 420)), x0 = this.end, top0 = this.top, top = first ? 600 : clamp(top0 + a(-1, 1) * lerp(60, 170, d), 460, 730);
    for (let i = 0; i < n; i++) if (R() < .7) { const k = (i + .5) / n; this.arc(x0 + gap * k, lerp(top0, top, k) - 300); }
    const blocks = Math.round(first ? 12 : a(lerp(9, 4, d), lerp(17, 8, d))), x1 = x0 + gap, f = this.roof(x1, blocks, top, d); this.top = top; this.end = x1 + f.w;
    if (f.w > 700) { if (R() < .5) this.arc(x1 + f.w * .62, top - 320); else for (let i = 0; i < 6; i++) this.orbs.push({ x: x1 + f.w * .4 + i * 46, y: top - 40, got: false }); }
    if (!first) {
      let x = x1 + 230; const heavy = d > .1 && R() < .16 + d * .2 && f.w > 500;
      if (heavy) this.foes.push({ x: x1 + f.w * .6, top, heavy: true }); else if (R() < .75) for (let i = 1 + (R() * 3 | 0); i--;) { if (x > this.end - 90) break; this.foes.push({ x, top, heavy: false }); x += a(44, 110); }
      if (R() < .2 + d * .15 && x < this.end - 200 && !heavy) this.barrels.push({ x: this.end - a(120, 200), top });
    }
    this.girders(d);
  }
  prune(x) { for (const k of ["roofs", "beams"]) this[k] = this[k].filter(q => q.x + q.w > x); for (const k of ["orbs", "foes", "barrels"]) this[k] = this[k].filter(q => q.x > x && !q.gone); }
  under(x) { for (const q of this.roofs) if (x >= q.x && x <= q.x + q.w) return q; return null; }
  // 從 (x,y) 往 (ux,uy) 射一條線，回最先碰到的東西：beam 鋼樑、wall 房子側面、roof 屋頂、foe 敵人、barrel 炸藥桶
  cast(x, y, ux, uy, max, fat = 0) {
    let best = null, bt = max; const hit = (t, k, o) => { if (t > 1 && t < bt) { bt = t; best = { x: x + ux * t, y: y + uy * t, d: t, k, o }; } };
    const rect = (x0, y0, x1, y1, f) => { let a = -1e9, b = 1e9, side = 0; for (const [p, v, lo, hi, s] of [[x, ux, x0, x1, 1], [y, uy, y0, y1, 2]]) { if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) return; continue; } let q = (lo - p) / v, r = (hi - p) / v; if (q > r) [q, r] = [r, q]; if (q > a) { a = q; side = s; } b = Math.min(b, r); } if (a <= b && a > 0) f(a, side); };
    for (const q of this.beams) if (q.x < x + max && q.x + q.w > x - max) rect(q.x, q.y - BEAM, q.x + q.w, q.y, t => hit(t, "beam", q));
    for (const q of this.roofs) if (q.x < x + max && q.x + q.w > x - max) rect(q.x, q.top, q.x + q.w, 4000, (t, s) => hit(t, s === 1 ? "wall" : "roof", q));
    const ball = (cx, cy, r, k, o) => { const dx = cx - x, dy = cy - y, t = dx * ux + dy * uy; if (t > 0 && Math.abs(dx * uy - dy * ux) < r) hit(t, k, o); };
    for (const f of this.foes) if (!f.hit) ball(f.x, f.top - (f.heavy ? 66 : 46), (f.heavy ? 52 : 36) + fat, "foe", f); for (const b of this.barrels) if (!b.hit) ball(b.x, b.top - 25, 28 + fat, "barrel", b);
    return best;
  }
}
