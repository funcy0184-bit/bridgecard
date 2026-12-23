// 關卡：一段一段往右長。屋頂 → 斷口（上面掛著勾環）→ 屋頂…，越遠斷口越寬、屋頂越短
import { clamp, lerp, rng } from "./base.js";
import { M } from "./tune.js";
export const BLOCK = 64; // 房子寬度一律是它的倍數
export class Level {
  constructor(seed) {
    this.r = rng(seed); this.roofs = []; this.rings = []; this.orbs = []; this.foes = []; this.barrels = []; this.n = 0; this.top = 600;
    this.roof(-960, 30, 600, 0); this.end = 960;
  }
  roof(x, blocks, top, d) { const r = { x, w: blocks * BLOCK, top, id: this.n++, look: this.r() * 1e6 | 0, d }; this.roofs.push(r); return r; }
  ring(x, y) { const q = { x, y, used: false, t: 0 }; this.rings.push(q); return q; }
  // 勾環底下排一道弧形魂火：照著它走就是漂亮的路線
  arc(q, r = 205, a0 = -.55, a1 = .85) { for (let a = a0; a <= a1; a += .28) this.orbs.push({ x: q.x + Math.sin(a) * r, y: q.y + Math.cos(a) * r, got: false }); }
  ensure(x) { while (this.end < x) this.section(); }
  section() {
    const R = this.r, d = clamp((this.end / M - 40) / 2600, 0, 1), first = this.n < 4, a = (lo, hi) => lo + R() * (hi - lo);
    // 斷口
    const gap = first ? 340 + this.n * 50 : a(lerp(340, 560, d), lerp(640, 2300, d)), n = Math.max(1, Math.round(gap / lerp(350, 500, d))), x0 = this.end, top0 = this.top;
    const top = first ? 600 : clamp(top0 + a(-1, 1) * lerp(60, 170, d), 430, 740);
    for (let i = 0; i < n; i++) {
      const k = (i + .5) / n, y = lerp(top0, top, k) - 300 - a(0, 40) - (n > 2 ? Math.sin(k * Math.PI) * a(-60, 70) : 0), q = this.ring(x0 + gap * k + (n > 1 ? a(-22, 22) : 0), y);
      if (R() < .72) this.arc(q);
    }
    // 屋頂
    const blocks = Math.round(first ? 12 : a(lerp(9, 4, d), lerp(17, 8, d))), x1 = x0 + gap, f = this.roof(x1, blocks, top, d); this.top = top; this.end = x1 + f.w;
    this.ring(x1 + 95, top - 310); // 撞到牆邊也有東西可以勾
    if (f.w > 700) { const q = this.ring(x1 + f.w * .62, top - 300 - a(0, 40)); if (R() < .5) this.arc(q); else for (let i = 0; i < 6; i++) this.orbs.push({ x: x1 + f.w * .4 + i * 46, y: top - 40, got: false }); }
    if (!first) {
      let x = x1 + 230; const heavy = d > .18 && R() < .16 + d * .2 && f.w > 500;
      if (heavy) this.foes.push({ x: x1 + f.w * .6, top, heavy: true });
      else if (R() < .75) for (let i = 1 + (R() * 3 | 0); i--;) { if (x > this.end - 90) break; this.foes.push({ x, top, heavy: false }); x += a(44, 110); }
      if (R() < .2 + d * .15 && x < this.end - 200 && !heavy) this.barrels.push({ x: this.end - a(120, 200), top });
    }
  }
  prune(x) { // 後面看不到的就丟掉
    this.roofs = this.roofs.filter(q => q.x + q.w > x); for (const k of ["rings", "orbs", "foes", "barrels"]) this[k] = this[k].filter(q => q.x > x && !q.gone);
  }
  under(x) { for (const q of this.roofs) if (x >= q.x && x <= q.x + q.w) return q; return null; }
}
