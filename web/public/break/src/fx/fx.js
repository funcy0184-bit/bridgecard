'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 06 裂痕（貼花）與特效：衝擊波、電弧、漫畫音效字、速度線、黑白衝擊幀、空氣扭曲
// =====================================================================
class Decals {
  constructor(n) { this.list = []; this.max = n; }
  add(d) {
    if (this.list.length >= this.max) this.list.shift();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const s = d.segs;
    for (let i = 0; i < s.length; i += 5) { x0 = Math.min(x0, s[i], s[i + 2]); x1 = Math.max(x1, s[i], s[i + 2]); y0 = Math.min(y0, s[i + 1], s[i + 3]); y1 = Math.max(y1, s[i + 1], s[i + 3]); }
    d.bb = [x0, y0, x1, y1]; this.list.push(d); return d;
  }
  walk(segs, x, y, ang, len, w, turn, clampFn, branchP, depth) {
    let L = len;
    while (L > 0) {
      const st = rnd(7, 15), nx = x + Math.cos(ang) * st, ny = y + Math.sin(ang) * st;
      segs.push(x, y, nx, ny, w); x = nx; y = ny; L -= st; ang = clampFn(ang + rnd(-turn, turn)); w = Math.max(0.8, w * 0.92);
      if (depth < 2 && L > 18 && Math.random() < branchP) this.walk(segs, x, y, ang + rnd(0.5, 1.1) * (Math.random() < 0.5 ? -1 : 1), L * rnd(0.3, 0.6), w * 0.65, turn, a => a, branchP * 0.5, depth + 1);
    }
  }
  // 地面裂痕：沿地表左右延伸，往下分岔
  groundCrack(x, y, power, glow) {
    const segs = [], n = 2 + Math.round(power * 3), len0 = 40 + power * 260;
    for (let b = 0; b < n; b++) {
      const dir = b % 2 ? 1 : -1, base = dir > 0 ? 0.18 : Math.PI - 0.18;
      this.walk(segs, x + rnd(-6, 6), y + rnd(1, 3), base + rnd(-0.15, 0.25) * dir, len0 * rnd(0.55, 1), 2 + power * 3.2, 0.45,
        a => (dir > 0 ? clamp(a, -0.12, 0.95) : clamp(a, Math.PI - 0.95, Math.PI + 0.12)), 0.16, 0);
    }
    const life = 14 + power * 12;
    return this.add({ k: 'crack', segs, life, max: life, glow: glow || null, gt: glow ? 1.4 : 0 });
  }
  // 放射狀裂痕（牆面、崩解命中）。space=true 時是「空間裂痕」，不需要附著在格子上
  radial(x, y, rad, o = {}) {
    const segs = [], rays = 7 + ((Math.random() * 5) | 0), ends = [];
    for (let k = 0; k < rays; k++) {
      const a0 = (k / rays) * Math.PI * 2 + rnd(-0.2, 0.2); let px = x, py = y, a = a0, L = rad * rnd(0.55, 1), w = o.w || 3.2; const pts = [];
      while (L > 0) { const st = rnd(8, 16), nx = px + Math.cos(a) * st, ny = py + Math.sin(a) * st; segs.push(px, py, nx, ny, w); px = nx; py = ny; L -= st; a = a0 + rnd(-0.35, 0.35); w = Math.max(0.9, w * 0.88); pts.push([px, py]); }
      ends.push(pts);
    }
    for (const f of [0.35, 0.7]) for (let k = 0; k < rays; k++) {
      const A = ends[k], B = ends[(k + 1) % rays]; const a = A[Math.min(A.length - 1, (A.length * f) | 0)], b = B[Math.min(B.length - 1, (B.length * f) | 0)];
      if (a && b && Math.random() < 0.8) segs.push(a[0], a[1], (a[0] + b[0]) / 2 + rnd(-4, 4), (a[1] + b[1]) / 2 + rnd(-4, 4), 1.2, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, b[0], b[1], 1.2);
    }
    const life = o.space ? 0.7 : 16;
    return this.add({ k: o.space ? 'space' : 'crack', segs, life, max: life, glow: o.glow || null, gt: o.glow ? 1.2 : 0 });
  }
  skid(x, y, len, dir) {
    const segs = [x, y - 2, x - dir * len, y - 2, 2.6, x + dir * 3, y - 5, x - dir * len * 0.8, y - 5, 1.6];
    return this.add({ k: 'skid', segs, life: 7, max: 7 });
  }
  update(dt) { for (const d of this.list) { d.life -= dt; if (d.gt > 0) d.gt -= dt; } if (this.list.length && this.list[0].life <= 0) this.list = this.list.filter(d => d.life > 0); }
  draw(ctx, world, v) {
    ctx.lineCap = 'round';
    for (const d of this.list) {
      const b = d.bb; if (b[2] < v.x0 || b[0] > v.x1 || b[3] < v.y0 || b[1] > v.y1) continue;
      const a = Math.min(1, d.life / 2.5), s = d.segs, space = d.k === 'space';
      for (let pass = 0; pass < (d.gt > 0 ? 2 : 1); pass++) {
        if (pass) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = d.glow; ctx.globalAlpha = Math.min(1, d.gt) * 0.9; }
        else if (space) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; }
        else { ctx.strokeStyle = d.k === 'skid' ? '#0c0b0b' : '#050506'; ctx.globalAlpha = a * (d.k === 'skid' ? 0.7 : 0.92); }
        for (const thick of [true, false]) {
          ctx.lineWidth = thick ? 3 : 1.4; ctx.beginPath(); let any = false;
          for (let i = 0; i < s.length; i += 5) {
            if ((s[i + 4] >= 2.2) !== thick) continue;
            if (!space && d.k !== 'skid' && !world.solidAt((s[i] + s[i + 2]) / 2, (s[i + 1] + s[i + 3]) / 2)) continue;
            ctx.moveTo(s[i], s[i + 1]); ctx.lineTo(s[i + 2], s[i + 3]); any = true;
          }
          if (any) ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
}

class FX {
  constructor(g) { this.g = g; this.reset(); }
  reset() { this.rings = []; this.bolts = []; this.texts = []; this.lines = null; this.impact = null; this.flash = 0; this.flashCol = '#fff'; this.dist = []; this.banner = null; this.warn = 0; this.warnText = ''; }
  ring(x, y, r0, r1, life, color, width, o = {}) { this.rings.push({ x, y, r0, r1, life, max: life, color, width, sq: o.squash || 1, fan: o.fan || 0, ang: o.ang || 0, add: o.add !== false }); }
  bolt(x1, y1, x2, y2, life, color, width) { this.bolts.push({ x1, y1, x2, y2, life, max: life, color, width: width || 2, pts: null, t: 0 }); }
  text(x, y, str, size, color, life, o = {}) { this.texts.push({ x, y, str, size, color, life, max: life, rot: o.rot !== undefined ? o.rot : rnd(-0.22, 0.22), vy: o.vy !== undefined ? o.vy : -30 }); }
  speed(x, y, life, power) { if (!this.lines || this.lines.life < life) this.lines = { x, y, life, max: life, power }; }
  impactFrame(x, y, dur) { if (this.g.settings.reduceFlash) dur *= 0.6; if (!this.impact || this.impact.t < dur) this.impact = { x, y, t: dur, max: dur }; }
  flashScreen(a, color) { if (this.g.settings.reduceFlash) a *= 0.2; if (a > this.flash) { this.flash = a; this.flashCol = color || '#fff'; } }
  distort(x, y, r, life) { if (this.dist.length >= 6) this.dist.shift(); this.dist.push({ x, y, r, life, max: life }); }
  showBanner(big, sub, color, dur = 1.7) { this.banner = { big, sub, color, t: dur, max: dur }; }
  warning(text, dur = 2.4) { this.warn = dur; this.warnText = text; }
  update(dt) {
    for (const r of this.rings) r.life -= dt;
    for (const b of this.bolts) { b.life -= dt; b.t -= dt; }
    for (const t of this.texts) { t.life -= dt; t.y += t.vy * dt; }
    for (const d of this.dist) d.life -= dt;
    this.rings = this.rings.filter(r => r.life > 0); this.bolts = this.bolts.filter(b => b.life > 0); this.texts = this.texts.filter(t => t.life > 0); this.dist = this.dist.filter(d => d.life > 0);
    if (this.lines && (this.lines.life -= dt) <= 0) this.lines = null;
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.warn > 0) this.warn -= dt;
  }
  // 衝擊幀與畫面類計時器用真實時間（Hit Stop 期間也要演）
  updateReal(dt) { if (this.impact && (this.impact.t -= dt) <= 0) this.impact = null; }
  drawWorld(ctx) {
    ctx.lineCap = 'round';
    for (const r of this.rings) {
      const k = 1 - r.life / r.max, rad = lerp(r.r0, r.r1, easeOut(k));
      ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = r.color; ctx.lineWidth = r.width * (1 - k * 0.7);
      ctx.globalCompositeOperation = r.add ? 'lighter' : 'source-over';
      ctx.beginPath();
      if (r.fan) ctx.ellipse(r.x, r.y, rad, rad * r.sq, 0, r.ang - r.fan, r.ang + r.fan); else ctx.ellipse(r.x, r.y, rad, rad * r.sq, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bolts) {
      if (!b.pts || b.t <= 0) { b.t = 0.035; b.pts = this.jag(b.x1, b.y1, b.x2, b.y2); }
      const a = Math.min(1, b.life / b.max * 1.5);
      for (const [w, col, al] of [[b.width * 4, b.color, 0.25], [b.width, '#ffffff', 0.95]]) {
        ctx.globalAlpha = a * al; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]);
        for (let i = 2; i < b.pts.length; i += 2) ctx.lineTo(b.pts[i], b.pts[i + 1]); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const t of this.texts) {
      const k = 1 - t.life / t.max, s = t.size * (k < 0.12 ? lerp(1.8, 1, k / 0.12) : 1);
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot); ctx.globalAlpha = Math.min(1, t.life / t.max * 3);
      ctx.font = `900 ${s}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.2; ctx.strokeStyle = '#000'; ctx.strokeText(t.str, 0, 0);
      ctx.fillStyle = t.color; ctx.fillText(t.str, 0, 0); ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
  jag(x1, y1, x2, y2) {
    const pts = [x1, y1], n = Math.max(3, Math.round(Math.hypot(x2 - x1, y2 - y1) / 14)), nx = -(y2 - y1), ny = x2 - x1, L = Math.hypot(nx, ny) || 1;
    for (let i = 1; i < n; i++) { const t = i / n, o = rnd(-1, 1) * 16 * Math.sin(t * Math.PI); pts.push(lerp(x1, x2, t) + nx / L * o, lerp(y1, y2, t) + ny / L * o); }
    pts.push(x2, y2); return pts;
  }
}
