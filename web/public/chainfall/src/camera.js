// 鏡頭：穩穩跟著玩家、往前看一點。震動由 impact.js 另外加在畫面上，不會進到這裡的 x / y。
import { G, clamp, lerp } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { W, H } from "./level.js";
const ease = (h, k) => 1 - Math.exp(-h * k);
export class CameraSystem {
  constructor() { this.x = this.y = 0; this.z = 1; this.lx = this.ly = 0; this.fs = 1; this.ct = 0; this.ld = 0; this.vw = 1280; this.vh = 720; this.ox = this.oy = 0; }
  lead(vx) { this.ld = Math.sign(vx) * 70; } // 丟出去時往那邊多看一點點，慢慢滑過去
  collapse(x, y) { this.ct = 2.4; this.cx = x; this.cy = y; }
  snap() { this.x = G.player.x; this.y = G.player.y - 60; this.lx = this.ly = this.ld = 0; }
  update(h) {
    if (!Number.isFinite(this.x + this.y + this.z)) { this.z = 1; this.snap(); } // 保險：數字壞掉就重新對準玩家，不要整場黑畫面
    const p = G.player, K = G.chain, px = p.rx ?? p.x, py = p.ry ?? p.y;
    this.fs = lerp(this.fs, p.f, ease(h, 2.2));
    let lx = clamp(p.vx * .3, -170, 170) + this.fs * 34 + this.ld, ly = clamp(p.vy * .07, -40, 110), z = 1;
    this.ld *= Math.exp(-h * 2.4);
    if (p.dashT > 0) z = .97; if (G.combo.mv) z = .95;
    if (K.swinging) { z = clamp(1.04 - K.len / 2600, .8, .94); ly = -20; } // 甩人時距離固定，不跟著甩動忽遠忽近
    if (K.state === "grapple") z = .88;
    if (this.ct > 0) { this.ct -= h; if (Math.abs(this.cx - px) < 1000) { lx += clamp((this.cx - px) * .3, -220, 220); ly += clamp((this.cy - py) * .25, -110, 50); z = Math.min(z, .82); } }
    this.lx = lerp(this.lx, lx, ease(h, 3)); this.ly = lerp(this.ly, ly, ease(h, 3));
    z = clamp(z * T.zoom, Q().zoomMin, 1.3); this.z = lerp(this.z, z, ease(h, z < this.z ? 3 : 1.6));
    this.x = lerp(this.x, px + this.lx, ease(h, 12)); this.y = lerp(this.y, py - 52 + this.ly, ease(h, 9));
    const hw = this.vw / 2 / this.z, hh = this.vh / 2 / this.z;
    this.x = clamp(clamp(this.x, px - hw * .6, px + hw * .6), hw, W - hw); this.y = clamp(clamp(this.y, py - hh * .55, py + hh * .55), hh, H - hh); // 玩家永遠留在安全範圍
    this.ox = G.fb.ox; this.oy = G.fb.oy;
  }
}
