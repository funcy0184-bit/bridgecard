'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；原本叫 camera.js，因 Track B 的新鏡頭模組（ES module）要用 src/camera/camera.js 而改名
// =====================================================================
// 12 鏡頭：同時框住雙方、拉遠／拉近、震動（含方向性）、大招特寫
// =====================================================================
class Camera {
  constructor(g) { this.g = g; this.x = 0; this.y = 0; this.z = 1; this.tr = 0; this.sdx = 0; this.sdy = 0; this.ox = 0; this.oy = 0; this.punch = 0; this.focus = null; this.focusT = 0; this.t = 0; this.zp = 1; this.zpT = 0; }
  target() {
    const g = this.g, [a, b] = g.fighters, asp = g.W / g.H;
    let x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y - a.h, b.y - b.h), y1 = Math.max(a.y, b.y);
    const padY = g.viewH < 720 ? C.CAM.PAD_Y_SHORT : C.CAM.PAD_Y;
    let z = Math.min(asp * g.viewH / (x1 - x0 + C.CAM.PAD_X * 2), g.viewH / (y1 - y0 + padY * 2));
    z = clamp(z, C.CAM.ZMIN, C.CAM.ZMAX);
    const flying = a.launched ? a : b.launched ? b : null;
    let cx = (x0 + x1) / 2 + (flying ? clamp(flying.vx * 0.045, -120, 120) : 0);
    let cy = (y0 + y1) / 2 - 50 + (flying ? clamp(flying.vy * 0.035, -90, 90) : 0);
    if (this.focus && this.focusT > 0) { cx = this.focus.x; cy = this.focus.y - 70; z = 1.35; }
    if (this.zpT > 0) z *= this.zp;   // TRUE OVERDRIVE 等：短暫拉遠／拉近（zoomPulse）
    return { x: cx, y: cy, z };
  }
  snap() { const t = this.target(); this.x = t.x; this.y = t.y; this.z = t.z; this.clampView(); }
  update(dt) {
    const t = this.target(); this.t += dt;
    const zr = t.z < this.z ? C.CAM.ZOUT : C.CAM.ZIN; this.z += (t.z - this.z) * (1 - Math.exp(-dt * zr));
    const fr = C.CAM.FOLLOW * (this.focusT > 0 ? 1.6 : 1); this.x += (t.x - this.x) * (1 - Math.exp(-dt * fr)); this.y += (t.y - this.y) * (1 - Math.exp(-dt * fr));
    if (this.focusT > 0) this.focusT -= dt;
    if (this.zpT > 0) this.zpT -= dt;
    this.clampView();
    this.tr *= Math.pow(JUICE_CONFIG.shakeDecayPerFrame ?? 0.7, dt * 60); if (this.tr < 0.01) this.tr = 0;   // 每幀衰減（JUICE_CONFIG.shakeDecayPerFrame，0.70＝4～6 幀定住）
    this.punch = Math.max(0, this.punch - dt * 2.2);
    const s = C.CAM.SHAKE * this.tr * this.tr * this.g.settings.shake, T = this.t * 60;
    this.ox = s * (Math.sin(T * 1.7) * 0.6 + Math.sin(T * 3.1) * 0.4 + this.sdx * Math.sin(T * 2.3) * 0.9);
    this.oy = s * (Math.cos(T * 1.9) * 0.6 + Math.sin(T * 2.7) * 0.4 + this.sdy * Math.sin(T * 2.3) * 0.9);
  }
  clampView() {
    const g = this.g, w = g.world, hw = (g.W / g.H) * this.g.viewH / this.z / 2, hh = this.g.viewH / this.z / 2;
    this.x = clamp(this.x, hw, Math.max(hw, w.W - hw)); this.y = clamp(this.y, C.CEIL_Y + hh, w.H - hh + 40);
  }
  // kind：charge／wall／collapse（Juice.KINDS）才會震，其他一律 0（只留頓幀與微推鏡）
  shake(amount, dx = 0, dy = 0, kind = null) { amount = Juice.shakeAmount(amount, kind); if (amount <= 0) return; if (amount > this.tr * 0.6) { this.sdx = dx; this.sdy = dy; } this.tr = Math.min(1.7, Math.max(this.tr, amount) + amount * 0.15); }
  // 鏡頭倍率乘 z 持續 sec 秒（彈簧跟過去、時間到彈回）
  zoomPulse(z, sec) { this.zp = z; this.zpT = sec; }
  view() {
    const g = this.g, scale = (g.H / this.g.viewH) * this.z * (1 + this.punch * 0.06), hw = g.W / scale / 2, hh = g.H / scale / 2;
    const x = this.x + this.ox / scale, y = this.y + this.oy / scale;
    return { scale, cx: x, cy: y, x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
  }
}
