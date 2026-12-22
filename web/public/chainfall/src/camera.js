// 鏡頭：平滑跟隨、往前看、甩人時拉遠、撞擊時往打擊方向頂一下。
import { G, clamp, lerp, rnd } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { W, H } from "./level.js";
export class CameraSystem {
  constructor() { this.x = 0; this.y = 0; this.z = 1; this.lx = this.ly = 0; this.px = this.py = this.pvx = this.pvy = 0; this.sh = 0; this.sd = [0, 0]; this.focus = null; this.ft = 0; this.ct = 0; this.vw = 1280; this.vh = 720; }
  shake(k, dx = 0, dy = 0) { const l = Math.hypot(dx, dy) || 1; this.sh = Math.min(13, Math.max(this.sh, k * T.shake)); this.sd = [dx / l, dy / l]; }
  punch(x, y) { const k = T.shake * (T.reduced ? .4 : 1); this.pvx += clamp(x, -24, 24) * 26 * k; this.pvy += clamp(y, -24, 24) * 26 * k; }
  follow(o, t) { this.focus = o; this.ft = t; }
  collapse(x, y) { this.ct = 2.6; this.cx = x; this.cy = y; }
  snap() { this.x = G.player.x; this.y = G.player.y - 60; }
  update(h) {
    const p = G.player, K = G.chain;
    let lx = clamp(p.vx * .34, -190, 190) + p.f * 46, ly = clamp(p.vy * .1, -60, 130), z = 1;
    if (p.dashT > 0 || G.spear.lunge) z = .95;
    if (K.held) { const c = K.targetPos(), d = Math.hypot(c.x - p.x, c.y - p.y); lx = (c.x - p.x) * .16; ly = (c.y - p.y) * .12; z = clamp(1.02 - d / 1500 - K.speed / 14000, .76, 1); }
    if (K.state === "grapple") z = .88;
    if (this.ft > 0 && (this.ft -= h) > 0 && this.focus?.body) { const c = this.focus.body.getPosition(); lx += clamp((c.x - p.x) * .3, -240, 240); ly += clamp((c.y - p.y) * .2, -110, 110); z = Math.min(z, .9); }
    if (this.ct > 0) { this.ct -= h; if (Math.abs(this.cx - p.x) < 1000) { lx += clamp((this.cx - p.x) * .35, -260, 260); ly += clamp((this.cy - p.y) * .3, -130, 60); z = Math.min(z, .8); } }
    this.lx = lerp(this.lx, lx, 1 - Math.exp(-h * 3.4)); this.ly = lerp(this.ly, ly, 1 - Math.exp(-h * 3.4));
    z = clamp(z * T.zoom, Q().zoomMin, 1.3); this.z = lerp(this.z, z, 1 - Math.exp(-h * (z < this.z ? 4.5 : 1.9)));
    const tx = p.x + this.lx, ty = p.y - 52 + this.ly;
    this.x = lerp(this.x, tx, 1 - Math.exp(-h * 11)); this.y = lerp(this.y, ty, 1 - Math.exp(-h * 9));
    const hw = this.vw / 2 / this.z, hh = this.vh / 2 / this.z;
    // 玩家永遠留在安全範圍內
    this.x = clamp(this.x, p.x - hw * .6, p.x + hw * .6); this.y = clamp(this.y, p.y - hh * .55, p.y + hh * .55);
    this.x = clamp(this.x, hw, W - hw); this.y = clamp(this.y, hh, H - hh);
    for (let n = Math.ceil(h * 120), k = h / n, i = 0; i < n; i++) { // 切小步算，低幀率時彈簧才不會發散把鏡頭甩飛
      this.pvx += (-this.px * 520 - this.pvx * 30) * k; this.pvy += (-this.py * 520 - this.pvy * 30) * k; this.px += this.pvx * k; this.py += this.pvy * k;
    }
    this.px = clamp(this.px, -40, 40); this.py = clamp(this.py, -40, 40);
    this.sh = Math.max(0, this.sh - h * (18 + this.sh * 5));
    const r = rnd(-1, 1) * this.sh, q = rnd(-.45, .45) * this.sh;
    this.ox = this.px + (this.sd[0] || .7) * r * 2 + q; this.oy = this.py + (this.sd[1] || .7) * r * 2 + q;
  }
}
