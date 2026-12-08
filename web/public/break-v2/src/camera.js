'use strict';
// =====================================================================
// 動態動漫鏡頭：高速預判、方向性震動與衝擊偏移、重擊微推鏡、滿蓄特寫／拉遠
// =====================================================================
class Camera {
  constructor(g) {
    this.g = g;
    this.x = 0; this.y = 0; this.z = 1;
    this.tr = 0; this.sdx = 0; this.sdy = 0;
    this.ox = 0; this.oy = 0;
    this.kickX = 0; this.kickY = 0;
    this.mz = 0; this.mzT = 0; this.mzMax = 0.14;
    this.zp = 1; this.zpT = 0;
    this.t = 0;
  }
  target() {
    const g = this.g, C = g.tune.camera, [a, b] = g.fighters;
    const asp = g.W / g.H;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y - a.h, b.y - b.h), y1 = Math.max(a.y, b.y);
    let z = Math.min(asp * C.viewH / (x1 - x0 + C.padX * 2), C.viewH / (y1 - y0 + C.padY * 2));
    z = clamp(z, C.zMin, C.zMax);
    const flying = a.launched ? a : b.launched ? b : null;
    let cx = (x0 + x1) / 2 + (flying ? clamp(flying.vx * C.lookAheadSec, -C.lookAheadMaxX, C.lookAheadMaxX) : 0);
    let cy = (y0 + y1) / 2 - 48 + (flying ? clamp(flying.vy * C.lookAheadSec * 0.72, -C.lookAheadMaxY, C.lookAheadMaxY) : 0);
    if (this.zpT > 0) z *= this.zp;
    return { x: cx, y: cy, z };
  }
  snap() { const t = this.target(); this.x = t.x; this.y = t.y; this.z = t.z; this.clampView(); }
  update(dt) {
    const C = this.g.tune.camera, t = this.target();
    this.t += dt;
    const zr = t.z < this.z ? C.zoomOutRate : C.zoomInRate;
    this.z += (t.z - this.z) * (1 - Math.exp(-dt * zr));
    this.x += (t.x - this.x) * (1 - Math.exp(-dt * C.follow));
    this.y += (t.y - this.y) * (1 - Math.exp(-dt * C.follow));
    if (this.zpT > 0) this.zpT = Math.max(0, this.zpT - dt);
    if (this.mzT > 0) { this.mzT = Math.max(0, this.mzT - dt); if (this.mzT <= 0) this.mz = 0; }
    const dk = Math.exp(-dt * 14);
    this.kickX *= dk; this.kickY *= dk;
    this.tr = Math.max(0, this.tr - dt * C.shakeDecay);
    const s = C.shakePx * this.tr * this.tr, T = this.t * 60;
    this.ox = s * (Math.sin(T * 1.7) * 0.6 + Math.sin(T * 3.1) * 0.4 + this.sdx * Math.sin(T * 2.3) * 0.9);
    this.oy = s * (Math.cos(T * 1.9) * 0.6 + Math.sin(T * 2.7) * 0.4 + this.sdy * Math.sin(T * 2.3) * 0.9);
    this.clampView();
  }
  clampView() {
    const g = this.g, C = g.tune.camera, w = g.world;
    const hw = (g.W / g.H) * C.viewH / this.z / 2, hh = C.viewH / this.z / 2;
    this.x = clamp(this.x, hw, Math.max(hw, w.W - hw));
    this.y = clamp(this.y, g.tune.physics.ceilY + hh, w.H - hh + 40);
  }
  shake(amount, dx = 0, dy = 0) {
    if (amount <= 0) return;
    if (amount > this.tr * 0.55) { this.sdx = dx; this.sdy = dy; }
    this.tr = Math.min(1.65, Math.max(this.tr, amount) + amount * 0.14);
  }
  kick(dx, dy, power = 1) {
    const n = Math.hypot(dx, dy) || 1;
    const amp = this.g.tune.camera.directionalKickPx * clamp(power, 0, 2);
    this.kickX = (dx / n) * amp;
    this.kickY = (dy / n) * amp;
  }
  microZoom(amount, sec = this.g.tune.camera.microZoomSec) {
    if (this.zpT > 0 && this.zp < 1) return;
    if (amount >= this.mz) { this.mz = amount; this.mzT = sec; this.mzMax = Math.max(0.01, sec); }
  }
  zoomPulse(z, sec) { this.zp = z; this.zpT = sec; }
  view() {
    const g = this.g, C = g.tune.camera;
    const mzMul = this.mzT > 0 && !(this.zpT > 0 && this.zp < 1) ? 1 + this.mz * (this.mzT / this.mzMax) : 1;
    const scale = (g.H / C.viewH) * this.z * mzMul;
    const hw = g.W / scale / 2, hh = g.H / scale / 2;
    const x = this.x + (this.ox + this.kickX) / scale, y = this.y + (this.oy + this.kickY) / scale;
    return { scale, cx: x, cy: y, x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
  }
}
