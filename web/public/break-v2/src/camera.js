'use strict';
// =====================================================================
// 動態動漫鏡頭：高速預判、方向性震動與衝擊偏移、重擊微推鏡、滿蓄特寫／拉遠
// =====================================================================
class Camera {
  constructor(g) {
    this.g = g;
    this.x = 0; this.y = 0; this.z = 1;
    this.shakeAmp = 0; this.shakeDecay = 10; this.shakeTierCur = 0;
    this.sdx = 0; this.sdy = 0;
    this.ox = 0; this.oy = 0;
    this.kickX = 0; this.kickY = 0;
    this.mz = 0; this.mzT = 0; this.mzMax = 0.14;
    this.zp = 1; this.zpT = 0;
    this.focusX = 0; this.focusY = 0; this.focusT = 0; this.focusMax = 0.3;
    this.dramaticTarget = null;
    this.t = 0;
  }
  target() {
    const g = this.g, C = g.tune.camera;
    // 2v2：鏡頭包住所有存活角色（全倒時包全部）
    let live = g.fighters.length > 2 ? g.fighters.filter(f => !f.ko) : g.fighters;
    if (!live.length) live = g.fighters;
    const asp = g.W / g.H;
    // Dramatic Finish 終結鏡頭：貼著敗者一路貫穿殘樓直飛天際
    if (this.dramaticTarget) {
      const d = this.dramaticTarget;
      const z = clamp(1.14, C.zMin, C.zMax);
      return {
        x: d.x + clamp(d.vx * 0.08, -160, 160),
        y: d.y - 48 + clamp(d.vy * 0.06, -120, 120),
        z,
      };
    }
    const pts = live.map(f => ({ x: f.x, y0: f.y - f.h, y1: f.y }));
    for (const f of live) {
      if (f.puppetTarget && f.puppetTarget.hp > 0 && f.puppetTarget.life > 0) {
        const ps = f.puppetTarget;
        pts.push({ x: ps.x, y0: ps.y - 36 * (ps.scale || 1), y1: ps.y + 24 * (ps.scale || 1) });
      }
    }
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    const y0 = Math.min(...pts.map(p => p.y0)), y1 = Math.max(...pts.map(p => p.y1));
    // 高空戰自動增加垂直視野；近身貼打時縮小留白拉近特寫，讓拳腳、吐血、斷肢清清楚楚
    const highAir = Math.min(...pts.map(p => p.y1)) < g.world.groundY - 220;
    const flying = live.find(f => f.launched) || null;
    const spanX = x1 - x0;
    const closeBrawl = !flying && !highAir && live.length <= 2 && spanX < 320;
    const padX = closeBrawl ? C.padX * 0.78 : C.padX;
    const padY = (closeBrawl ? C.padY * 0.80 : C.padY) + (highAir ? 120 : 0);
    let z = Math.min(asp * C.viewH / (spanX + padX * 2), C.viewH / (y1 - y0 + padY * 2));
    z = clamp(z, C.zMin, C.zMax);
    let cx = (x0 + x1) / 2 + (flying ? clamp(flying.vx * C.lookAheadSec, -C.lookAheadMaxX, C.lookAheadMaxX) : 0);
    let cy = (y0 + y1) / 2 - (highAir ? 72 : closeBrawl ? 18 : 42) + (flying ? clamp(flying.vy * C.lookAheadSec * 0.72, -C.lookAheadMaxY, C.lookAheadMaxY) : 0);
    // 建築貫穿路徑／拼拳碰撞中心聚焦混合（不鎖死鏡頭、不影響操作）
    if (this.focusT > 0) {
      const k = clamp(this.focusT / this.focusMax, 0, 1) * 0.48;
      cx = lerp(cx, this.focusX, k);
      cy = lerp(cy, this.focusY, k);
    }
    if (this.zpT > 0) z *= this.zp;
    return { x: cx, y: cy, z };
  }
  focusPoint(x, y, sec = 0.34) {
    this.focusX = x; this.focusY = y;
    this.focusT = Math.max(this.focusT, sec);
    this.focusMax = Math.max(0.05, sec);
  }
  snap() { const t = this.target(); this.x = t.x; this.y = t.y; this.z = t.z; this.clampView(); }
  update(dt) {
    const C = this.g.tune.camera, ST = C.shakeTiers, t = this.target();
    this.t += dt;
    const zr = t.z < this.z ? C.zoomOutRate : C.zoomInRate;
    this.z += (t.z - this.z) * (1 - Math.exp(-dt * zr));
    this.x += (t.x - this.x) * (1 - Math.exp(-dt * C.follow));
    this.y += (t.y - this.y) * (1 - Math.exp(-dt * C.follow));
    if (this.zpT > 0) this.zpT = Math.max(0, this.zpT - dt);
    if (this.focusT > 0) this.focusT = Math.max(0, this.focusT - dt);
    if (this.mzT > 0) { this.mzT = Math.max(0, this.mzT - dt); if (this.mzT <= 0) this.mz = 0; }
    const dk = Math.exp(-dt * 16);
    this.kickX *= dk; this.kickY *= dk;
    if (this.shakeAmp > 0.15) {
      this.shakeAmp *= Math.exp(-dt * this.shakeDecay);
      const T = this.t * 68;
      const dirR = ST ? ST.directionalRatio : 0.70;
      const rndR = 1 - dirR;
      const wave = Math.sin(T * 2.4);
      const jx = Math.sin(T * 1.7) * 0.65 + Math.sin(T * 3.3) * 0.35;
      const jy = Math.cos(T * 1.9) * 0.65 + Math.sin(T * 2.9) * 0.35;
      const hasDir = Math.hypot(this.sdx, this.sdy) > 0.05;
      if (hasDir) {
        this.ox = this.shakeAmp * (this.sdx * wave * dirR + jx * rndR);
        this.oy = this.shakeAmp * (this.sdy * wave * dirR + jy * rndR);
      } else {
        this.ox = this.shakeAmp * jx;
        this.oy = this.shakeAmp * jy;
      }
    } else {
      this.shakeAmp = 0; this.shakeTierCur = 0;
      this.ox = 0; this.oy = 0;
    }
    this.clampView();
  }
  clampView() {
    const g = this.g, C = g.tune.camera, w = g.world;
    const hw = (g.W / g.H) * C.viewH / this.z / 2, hh = C.viewH / this.z / 2;
    this.x = clamp(this.x, hw, Math.max(hw, w.W - hw));
    this.y = clamp(this.y, g.tune.physics.ceilY + hh, w.H - hh + 40);
  }
  // V4.3.5 分級全局鏡頭震動：Tier 0=0px、Tier 1=3~4px、Tier 2=9~13px(70%方向)、Tier 3=18~24px
  shakeTier(tier, dx = 0, dy = 0, customPx = 0, customDecay = 0) {
    if (tier <= 0) return;
    const ST = this.g.tune.camera.shakeTiers;
    let px = customPx;
    let decay = ST.tier1Decay;
    if (tier === 1) { px = px || ST.tier1Px; decay = ST.tier1Decay; }
    else if (tier === 2) { px = px || ST.tier2Px; decay = ST.tier2Decay; }
    else { px = px || ST.tier3Px; decay = ST.tier3Decay; }
    if (customDecay > 0) decay = customDecay < 1 ? (-Math.log(customDecay) * 60) : customDecay;
    // 震動減法：小震（tier 1/2）在畫面還在晃的時候不重複疊加，連打不會一直抖；大震永遠優先
    if (tier <= 2 && !customPx && !customDecay && this.shakeTierCur >= tier && this.shakeAmp >= px * 0.6) return;
    const n = Math.hypot(dx, dy);
    if (px >= this.shakeAmp * 0.8) {
      this.sdx = n > 0.01 ? dx / n : 0;
      this.sdy = n > 0.01 ? dy / n : 0;
      this.shakeAmp = Math.min(24, Math.max(this.shakeAmp, px));
      this.shakeDecay = decay;
      this.shakeTierCur = Math.max(this.shakeTierCur, tier);
    }
  }
  shake(amount, dx = 0, dy = 0) {
    if (amount <= 0) return;
    const tier = amount >= 0.78 ? 3 : amount >= 0.36 ? 2 : amount >= 0.14 ? 1 : 0;
    this.shakeTier(tier, dx, dy);
  }
  kick(dx, dy, power = 1) {
    if (power <= 0) return;
    const n = Math.hypot(dx, dy) || 1;
    const amp = this.g.tune.camera.directionalKickPx * clamp(power, 0, 1.5);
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
