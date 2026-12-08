'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；原本叫 camera.js，因 Track B 的新鏡頭模組（ES module）要用 src/camera/camera.js 而改名
// =====================================================================
// 12 鏡頭：同時框住雙方、拉遠／拉近、震動（含方向性）、大招特寫
// =====================================================================
class Camera {
  constructor(g) { this.g = g; this.x = 0; this.y = 0; this.z = 1; this.tr = 0; this.sdx = 0; this.sdy = 0; this.ox = 0; this.oy = 0; this.kickX = 0; this.kickY = 0; this.punch = 0; this.mz = 0; this.mzT = 0; this.mzMax = 0.12; this.focus = null; this.focusT = 0; this.t = 0; this.zp = 1; this.zpT = 0; }
  target() {
    const g = this.g, [a, b] = g.fighters, asp = g.W / g.H;
    let x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y - a.h, b.y - b.h), y1 = Math.max(a.y, b.y);
    const padY = g.viewH < 720 ? C.CAM.PAD_Y_SHORT : C.CAM.PAD_Y;
    let z = Math.min(asp * g.viewH / (x1 - x0 + C.CAM.PAD_X * 2), g.viewH / (y1 - y0 + padY * 2));
    z = clamp(z, C.CAM.ZMIN, C.CAM.ZMAX);
    const flying = a.launched ? a : b.launched ? b : null;
    const cc = typeof Juice !== 'undefined' && Juice.enabled('camera') ? Juice.layer('camera') : null;
    const laOn = cc ? cc.lookAheadEnabled !== false : true;
    const laSec = cc ? (cc.lookAheadSec ?? 0.085) : 0.045;
    const laMaxX = cc ? (cc.lookAheadMaxX ?? 220) : 120;
    const laMaxY = cc ? (cc.lookAheadMaxY ?? 140) : 90;
    let cx = (x0 + x1) / 2 + (flying && laOn ? clamp(flying.vx * laSec, -laMaxX, laMaxX) : 0);
    let cy = (y0 + y1) / 2 - 50 + (flying && laOn ? clamp(flying.vy * laSec * 0.75, -laMaxY, laMaxY) : 0);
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
    if (this.mzT > 0) { this.mzT = Math.max(0, this.mzT - dt); if (this.mzT <= 0) this.mz = 0; }
    const kickDecay = typeof Juice !== 'undefined' ? (Juice.layer('camera').directionalKickDecay ?? 14) : 14;
    const dk = Math.exp(-dt * kickDecay);
    this.kickX *= dk; this.kickY *= dk;
    if (Math.abs(this.kickX) < 0.05) this.kickX = 0;
    if (Math.abs(this.kickY) < 0.05) this.kickY = 0;
    this.clampView();
    this.tr = Juice.decay(this.tr, dt);   // 原本的線性衰減（classicShake）或收斂版每幀 × 0.70（juice.js）
    this.punch = Math.max(0, this.punch - dt * 2.2);
    const s = C.CAM.SHAKE * this.tr * this.tr * this.g.settings.shake, T = this.t * 60;
    this.ox = s * (Math.sin(T * 1.7) * 0.6 + Math.sin(T * 3.1) * 0.4 + this.sdx * Math.sin(T * 2.3) * 0.9);
    this.oy = s * (Math.cos(T * 1.9) * 0.6 + Math.sin(T * 2.7) * 0.4 + this.sdy * Math.sin(T * 2.3) * 0.9);
  }
  clampView() {
    const g = this.g, w = g.world, hw = (g.W / g.H) * this.g.viewH / this.z / 2, hh = this.g.viewH / this.z / 2;
    this.x = clamp(this.x, hw, Math.max(hw, w.W - hw)); this.y = clamp(this.y, C.CEIL_Y + hh, w.H - hh + 40);
  }
  // kind：收斂版只有 charge／wall／collapse 會震（Juice.KINDS）；原本打擊感（classicShake，預設）每一下照震
  shake(amount, dx = 0, dy = 0, kind = null) { amount = Juice.shakeAmount(amount, kind); if (amount <= 0) return; if (amount > this.tr * 0.6) { this.sdx = dx; this.sdy = dy; } this.tr = Math.min(1.7, Math.max(this.tr, amount) + amount * 0.15); }
  // O4 Layer 1：沿打擊向量的方向性鏡頭衝擊偏移
  kick(dx, dy, power = 1) {
    if (typeof Juice !== 'undefined' && !Juice.enabled('camera')) return;
    const base = typeof Juice !== 'undefined' ? (Juice.layer('camera').directionalKickPx ?? 18) : 18;
    const n = Math.hypot(dx, dy) || 1, amp = base * clamp(power, 0, 2) * this.g.settings.shake;
    this.kickX = (dx / n) * amp; this.kickY = (dy / n) * amp;
  }
  // O4 Layer 1：重擊／滿蓄／終結短促鏡頭推擠（Micro Zoom Punch，快速推近 6%~10% 再彈回；不覆蓋 TRUE OVERDRIVE 拉遠）
  microZoom(amount, sec = 0.12) {
    if (typeof Juice !== 'undefined' && (!Juice.enabled('camera') || !Juice.layer('camera').microZoomEnabled)) return;
    if (this.zpT > 0 && this.zp < 1) return;
    if (amount >= this.mz) { this.mz = amount; this.mzT = sec; this.mzMax = Math.max(0.01, sec); }
  }
  // 鏡頭倍率乘 z 持續 sec 秒（彈簧跟過去、時間到彈回）
  zoomPulse(z, sec) { this.zp = z; this.zpT = sec; }
  view() {
    const g = this.g, mzMul = this.mzT > 0 && !(this.zpT > 0 && this.zp < 1) ? 1 + this.mz * (this.mzT / this.mzMax) : 1;
    const scale = (g.H / this.g.viewH) * this.z * (1 + this.punch * 0.06) * mzMul, hw = g.W / scale / 2, hh = g.H / scale / 2;
    const x = this.x + (this.ox + this.kickX) / scale, y = this.y + (this.oy + this.kickY) / scale;
    return { scale, cx: x, cy: y, x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
  }
}
