'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 13 繪製：多層視差背景、世界、角色（程序骨架＋雙層描邊）、特效、黑白衝擊幀、HUD、Debug 疊圖
// =====================================================================
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",sans-serif';
const TIER_COL = ['#a8a4ae', '#ffd400', '#ff8a00', '#ff2236', '#ffffff'];
const CHARGE_COL = ['#ffffff', '#ffd400', '#ff8a00', '#ff2236'];
const chargeStage = k => (k >= 0.99 ? 3 : k >= 0.66 ? 2 : k >= 0.34 ? 1 : 0);
class Renderer {
  constructor(g) {
    this.g = g; this.cv = g.canvas; this.ctx = this.cv.getContext('2d', { alpha: false }); this.dpr = 1;
    this.glow = g.particles.sprite('#ffffff'); this.lamp = g.particles.sprite('#ffd79a');
    this.layers = [
      { p: 0.06, py: 0.05, cv: this.makeLayer({ seed: 11, w: 2400, h: 520, col: '#24121c', bw: [60, 150], bh: [120, 380], broken: 0.45, gap: 30, lit: 0.04, light: '#ff9a6a' }) },
      { p: 0.16, py: 0.14, cv: this.makeLayer({ seed: 23, w: 2600, h: 600, col: '#170b13', bw: [80, 190], bh: [180, 520], broken: 0.55, gap: 60, lit: 0.06, light: '#ffcf8a', crane: true }) },
      { p: 0.32, py: 0.3, cv: this.makeLayer({ seed: 37, w: 2800, h: 640, col: '#0c070b', bw: [100, 240], bh: [200, 600], broken: 0.6, gap: 110, lit: 0.03, light: '#ff6a3a', fire: true }) },
    ];
    this.ash = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(1, 2.6), v: rnd(0.01, 0.04), w: rnd(0, 6) }));
  }
  // 渲染解析度跟著畫質等級走（省電模式甚至低於 1 倍），手機橫向時鏡頭拉近一點讓角色大一點
  resize() {
    const g = this.g, L = g.quality ? g.quality.L : C.QUALITY[3];
    this.dpr = Math.min(window.devicePixelRatio || 1, L.dpr);
    g.W = Math.max(320, innerWidth); g.H = Math.max(200, innerHeight);
    g.viewH = g.H < 520 ? 600 : 720;
    this.cv.width = Math.round(g.W * this.dpr); this.cv.height = Math.round(g.H * this.dpr);
    const sp = document.querySelector('#safeProbe');
    if (sp) { const cs = getComputedStyle(sp); g.safe = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 }; }
  }
  makeLayer(o) {
    const cv = document.createElement('canvas'); cv.width = o.w; cv.height = o.h; const x = cv.getContext('2d'), R = seeded(o.seed);
    let px = 0;
    while (px < o.w - 40) {
      const bw = Math.min(lerp(o.bw[0], o.bw[1], R()), o.w - 20 - px), bh = lerp(o.bh[0], o.bh[1], R()), top = o.h - bh;
      x.fillStyle = o.col; x.beginPath(); x.moveTo(px, o.h); x.lineTo(px, top);
      if (R() < o.broken) { const n = 3 + ((R() * 5) | 0); for (let k = 1; k <= n; k++) x.lineTo(px + bw * k / n, top + R() * bh * 0.32 * (k % 2 ? 1 : 0.3)); }
      else { x.lineTo(px + bw * 0.45, top); if (R() < 0.4) { x.lineTo(px + bw * 0.47, top - 40 - R() * 50); x.lineTo(px + bw * 0.49, top); } x.lineTo(px + bw, top); }
      x.lineTo(px + bw, o.h); x.fill();
      for (let wy = top + 14; wy < o.h - 10; wy += 16) for (let wx = px + 8; wx < px + bw - 10; wx += 13) if (R() < o.lit) { x.fillStyle = o.light; x.globalAlpha = 0.25 + R() * 0.5; x.fillRect(wx, wy, 5, 6); x.globalAlpha = 1; }
      if (o.crane && R() < 0.18) { x.strokeStyle = o.col; x.lineWidth = 5; x.beginPath(); x.moveTo(px + bw / 2, top); x.lineTo(px + bw / 2, top - 150); x.lineTo(px + bw / 2 + 170, top - 140); x.moveTo(px + bw / 2 - 40, top - 140); x.lineTo(px + bw / 2, top - 150); x.stroke(); x.lineWidth = 1; x.beginPath(); x.moveTo(px + bw / 2 + 150, top - 140); x.lineTo(px + bw / 2 + 150, top - 60); x.stroke(); }
      if (o.fire && R() < 0.35) {
        const fx = px + bw * R(), gr = x.createRadialGradient(fx, o.h - 20, 0, fx, o.h - 20, 160);
        gr.addColorStop(0, 'rgba(255,110,40,.42)'); gr.addColorStop(1, 'rgba(255,60,20,0)'); x.fillStyle = gr; x.fillRect(fx - 160, o.h - 180, 320, 180);
      }
      px += bw + R() * o.gap;
    }
    x.fillStyle = o.col; x.fillRect(0, o.h - 18, o.w, 18);
    return cv;
  }

  draw(realDt) {
    const g = this.g, ctx = this.ctx, dpr = this.dpr, W = g.W, H = g.H, v = g.cam.view(), s = v.scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    this.drawSky(ctx, v, W, H, realDt);
    const wt = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - v.cx * s), dpr * (H / 2 - v.cy * s));
    wt();
    g.props.drawBack(ctx, v);
    g.renderBudget = g.world.draw(ctx, v, 10); g.drawCity(ctx);
    g.decals.draw(ctx, g.world, v);
    g.props.drawLights(ctx, v, this.lamp);
    g.debris.draw(ctx, v, null);
    if (typeof RockCombat !== 'undefined') RockCombat.draw(ctx, g);   // OVERDRIVE IMPACT：突刺紅色預警、貼地尖岩
    if (g.mode === 'fight' && g.fighters[0].ctrl.human && LOCO.has(g.fighters[0].state)) {
      const f = g.fighters[0], target = f.carried || g.debris.nearest(f);
      if (target) {
        ctx.save(); ctx.textAlign = 'center'; ctx.font = `bold 15px ${FONT}`;
        ctx.lineWidth = 4; ctx.strokeStyle = '#151218'; ctx.fillStyle = '#ffe7a1';
        const label = f.carried ? (g.pad.on ? '物 · 投擲' : 'E · 投擲') : (g.pad.on ? '物 · 拾取' : 'E · 拾取');
        const y = target.y - target.h / 2 - 11;
        ctx.strokeText(label, target.x, y); ctx.fillText(label, target.x, y); ctx.restore();
      }
    }
    g.props.drawCars(ctx, v, null);
    for (const f of g.fighters) this.drawShadow(ctx, f);
    const order = g.fighters[0].state === 'attack' ? [1, 0] : [0, 1];
    // V4.4 渲染插槽（Track B）：註冊了角色繪圖就先交給它，回傳 true＝畫好了；沒註冊或回傳 false＝畫現在的骨架（佔位）
    //   每個角色都重新讀一次插槽：前一個角色畫到出錯被拔掉，後面的直接改畫骨架，不會再叫壞掉的插槽
    for (const i of order) { const f = g.fighters[i], fn = V44.characterRenderer; if (!(fn && this.slot('character', fn, ctx, f.renderState(), this.slotView(v, f)))) this.drawFighterFull(ctx, f); }
    g.particles.draw(ctx, v, null);
    g.fx.drawWorld(ctx);
    if (V44.vfxRenderer) this.slot('vfx', V44.vfxRenderer, ctx, this.slotView(v, null));
    if (g.dbg.phys) this.drawPhys(ctx, v);
    if (g.dbg.hit) this.drawHit(ctx);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (g.quality.L.fx > 0) this.drawDistort(ctx, v, W, H);
    this.drawSpeed(ctx, v, W, H, false);
    if (g.fx.impact) this.drawImpact(ctx, v, W, H, wt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawScreen(ctx, W, H);
    if (g.showHud) this.drawHUD(ctx, v, W, H);
    this.drawBanner(ctx, W, H);
  }
  // 插槽拿到的 ctx 已經是世界座標（1 單位＝世界 1 px，跟骨架角色同一層）；view＝{ x0, y0, scale, time, fighter }（特效插槽 fighter＝null）
  slotView(v, f) { return { x0: v.x0, y0: v.y0, scale: v.scale, time: this.g.time, fighter: f }; }
  // 插槽丟錯：記一次、把它拔掉改回佔位，不讓整個畫面當掉
  slot(kind, fn, ctx, ...args) {
    ctx.save();
    try { return fn(ctx, ...args) === true; }
    catch (e) {
      console.error(`V4.4 ${kind} 渲染插槽出錯，先改回佔位畫法`, e);
      if (kind === 'character') V44.registerCharacterRenderer(null); else V44.registerVfxRenderer(null);
      return false;
    } finally { ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  }
  drawSky(ctx, v, W, H, dt) {
    const g = this.g, pw = Math.max(g.fighters[0].power, g.fighters[1].power) / 100, s = v.scale;
    const gy = H / 2 + (g.world.groundY - v.cy) * s;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(H * 0.6, gy));
    sky.addColorStop(0, '#050408'); sky.addColorStop(0.55, `rgb(${30 + pw * 40 | 0},${10 + pw * 4 | 0},${20 + pw * 8 | 0})`); sky.addColorStop(1, `rgb(${70 + pw * 80 | 0},${22 + pw * 6 | 0},${26 + pw * 10 | 0})`);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    const mx = W * 0.78 - v.cx * 0.01, my = H * 0.2 + (v.cy - 900) * 0.02, mr = Math.min(W, H) * 0.085;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2); mg.addColorStop(0, 'rgba(255,90,70,.28)'); mg.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - mr * 3.2, my - mr * 3.2, mr * 6.4, mr * 6.4);
    ctx.fillStyle = '#e9d5c2'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(160,60,50,.35)'; ctx.beginPath(); ctx.arc(mx + mr * 0.25, my - mr * 0.1, mr * 0.95, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1a0a0c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx - mr, my - mr * 0.2); ctx.lineTo(mx - mr * 0.2, my + mr * 0.1); ctx.lineTo(mx + mr * 0.1, my - mr * 0.3); ctx.lineTo(mx + mr, my + mr * 0.2); ctx.stroke();
    if (pw >= 1 && Math.random() < 0.02) { ctx.strokeStyle = 'rgba(200,150,255,.7)'; ctx.lineWidth = 2; ctx.beginPath(); let x = rnd(W), y = 0; ctx.moveTo(x, y); while (y < gy * 0.7) { x += rnd(-30, 30); y += rnd(20, 50); ctx.lineTo(x, y); } ctx.stroke(); }
    const ls = (H / this.g.viewH) * (0.8 + 0.2 * v.scale / (H / this.g.viewH));
    for (const L of this.layers) {
      const tw = L.cv.width * ls, th = L.cv.height * ls, base = H / 2 + (g.world.groundY - v.cy) * s * L.py + H * 0.12 * (1 - L.py) + 20;
      let ox = -((v.cx * s * L.p) % tw); if (ox > 0) ox -= tw;
      for (let x = ox; x < W; x += tw) ctx.drawImage(L.cv, x, base - th, tw + 1, th);
      ctx.fillStyle = L === this.layers[2] ? '#0c070b' : L === this.layers[1] ? '#170b13' : '#24121c'; if (base < H) ctx.fillRect(0, base - 1, W, H - base + 1);
    }
    ctx.fillStyle = 'rgba(255,180,160,.35)';
    const nAsh = [0, 35, 70][g.quality.L.fx];
    for (let i = 0; i < nAsh; i++) {
      const a = this.ash[i];
      a.y += a.v * dt; a.x += Math.sin(g.time * 0.7 + a.w) * 0.004 * dt - v.cx * 0;
      if (a.y > 1) { a.y = 0; a.x = Math.random(); }
      const x = ((a.x * W - v.cx * s * 0.5) % W + W) % W; ctx.fillRect(x, a.y * H, a.s, a.s);
    }
  }
  drawShadow(ctx, f) {
    const w = this.g.world, sy = w.surfaceY(f.x, f.y - 4), d = sy - f.y; if (d > 400 || d < -2) return;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.45 * (1 - d / 400)) + ')'; ctx.beginPath(); ctx.ellipse(f.x, sy, 26 * (1 - d / 600), 5, 0, 0, 7); ctx.fill();
  }
  drawFighterFull(ctx, f) {
    const g = this.g, T = g.time;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (f.after.length && g.quality.L.fx > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const a of f.after) {
        const p = a.p; ctx.globalAlpha = Math.max(0, a.a) * 0.55; ctx.strokeStyle = a.col; ctx.lineWidth = 9;
        ctx.beginPath();
        for (const [i, j] of [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5], [6, 8], [8, 9], [6, 10], [10, 11]]) { ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[j * 2], p[j * 2 + 1]); }
        ctx.stroke(); ctx.beginPath(); ctx.arc(p[14], p[15], 9, 0, 7); ctx.fillStyle = a.col; ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    const aura = Math.max(f.aura, f.tier >= 3 ? 0.25 : 0);
    if (aura > 0.05 && f.state !== 'ko') this.drawAura(ctx, f, aura, T);
    if (f.trail.length > 1) {
      ctx.globalCompositeOperation = 'lighter';
      const tr = f.trail, col = f.ch.color;
      for (const [w, c, a] of [[16, col, 0.4], [6, '#ffffff', 0.9]]) {
        ctx.strokeStyle = c; for (let i = 1; i < tr.length; i++) { ctx.globalAlpha = a * i / tr.length; ctx.lineWidth = w * i / tr.length; ctx.beginPath(); ctx.moveTo(tr[i - 1].x, tr[i - 1].y); ctx.lineTo(tr[i].x, tr[i].y); ctx.stroke(); }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    const rsHit = typeof RenderState !== 'undefined' ? RenderState.hitstop(f) : null;
    const hsCfg = typeof Juice !== 'undefined' && Juice.enabled('hitstop') ? Juice.layer('hitstop') : null;
    let jx = 0, jy = 0;
    if (rsHit && rsHit.isHitstop && rsHit.hitstopJitter > 0 && hsCfg) {
      const amp = rsHit.hitstopJitter * (hsCfg.jitterScale ?? 1), hz = hsCfg.jitterHz ?? 55, rt = g.cam ? g.cam.t : T;
      jx = Math.sin(rt * hz * Math.PI * 2 + f.idx * 1.7) * amp;
      jy = Math.cos(rt * hz * Math.PI * 1.6 + f.idx * 2.3) * amp * 0.6;
    }
    let sx = 1, sy = 1;
    const mfCfg = typeof Juice !== 'undefined' && Juice.enabled('microFeedback') ? Juice.layer('microFeedback') : null;
    if (mfCfg && typeof RenderState !== 'undefined' && !f.launched && !f.lying()) {
      const sq = RenderState.squash(f, RenderState.animOf(f)), k = mfCfg.squashStretchScale ?? 1;
      sx = 1 + (sq.squashX - 1) * k; sy = 1 + (sq.squashY - 1) * k;
    }
    if (jx || jy || sx !== 1 || sy !== 1) {
      ctx.save(); ctx.translate(f.x + jx, f.y + jy); ctx.scale(sx, sy); ctx.translate(-f.x, -f.y);
      this.drawFighter(ctx, f, null);
      ctx.restore();
    } else this.drawFighter(ctx, f, null);
    if (f.state === 'chargeHeavy' || (f.state === 'attack' && f.move && f.move.charge > 0.3 && f.move.t < f.move.d.st + f.move.d.ac)) {
      const h = f.J.hf, k = f.state === 'chargeHeavy' ? f.charge : f.move.charge, r = 10 + k * 34 + Math.sin(T * 40) * 3;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8; ctx.drawImage(g.particles.sprite(f.ch.color), h.x - r, h.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (f.state === 'chargeHeavy') this.drawChargeGauge(ctx, f, T);
  }
  // 蓄力量表：頭上一圈，亮的是目前蓄力、淡的是這個戰勢等級最多能蓄到哪；三段變色，蓄滿閃白
  drawChargeGauge(ctx, f, T) {
    const k = f.charge, cap = C.CHARGE.CAP[f.tier], x = f.x, y = f.y - f.h - 40, r = 16, a0 = -Math.PI / 2;
    const st = chargeStage(k), col = CHARGE_COL[st];
    ctx.save(); ctx.lineCap = 'butt';
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(x, y, r, a0, a0 + cap * Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y, r, a0, a0 + Math.max(0.001, k) * Math.PI * 2); ctx.stroke();
    if (cap < 1) { const a = a0 + cap * Math.PI * 2; ctx.strokeStyle = '#ff2236'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6)); ctx.lineTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6)); ctx.stroke(); }
    ctx.font = `900 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const label = String(Math.round(k * 100));
    ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(label, x, y + 0.5); ctx.fillStyle = col; ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }
  drawAura(ctx, f, a, T) {
    const c = f.J.neck, h = f.J.hip, x = (c.x + h.x) / 2, y = (c.y + h.y) / 2;
    const col = f.state === 'chargeHeavy' && f.charge >= 0.34 ? (CHARGE_COL[chargeStage(f.charge)]) : f.ch.color;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, a) * 0.75;
    const r = 52 + a * 40 + Math.sin(T * 18) * 4; ctx.drawImage(this.g.particles.sprite(col), x - r, y - r * 1.25, r * 2, r * 2.5);
    ctx.strokeStyle = col; ctx.lineWidth = 2.2;
    for (let i = 0; i < 7; i++) {
      const ph = (T * 2.6 + i / 7) % 1, bx = x + Math.sin(i * 2.4 + T * 3) * 22, by = f.y - ph * 120;
      ctx.globalAlpha = Math.min(1, a) * (1 - ph) * 0.8; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.sin(T * 20 + i) * 6, by - 18 - a * 14); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  // 程序骨架角色：遠側肢體 → 尾巴／外套 → 軀幹 → 頭 → 近側肢體；第一遍黑色描邊、第二遍上色
  drawFighter(ctx, f, mono, thin) {
    const J = f.J, ch = f.ch, fc = f.facing, A = f.charId === 'A', bulk = A ? 1.14 : 0.94, fl = f.flash > 0 && !mono ? '#ffffff' : null;
    const col = (k, far) => mono || fl || (far ? ch.far[k] || shade(ch[k], 0.68) : ch[k]);
    const seg = (a, b, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    const foot = (k, f2, c, w) => { const ang = Math.atan2(f2.y - k.y, f2.x - k.x) - fc * Math.PI / 2 * 0.95; seg(f2, { x: f2.x + Math.cos(ang) * 9 * bulk, y: f2.y + Math.sin(ang) * 9 * bulk }, w, c); };
    const OUT = thin ? 0 : 3.6;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let pass = thin ? 1 : 0; pass < 2; pass++) {
      const o = pass === 0, K = o ? mono || '#050506' : null, add = o ? OUT : 0;
      // 遠側腿、手
      seg(J.hip, J.kf, 11 * bulk + add, K || col('pants', true)); seg(J.kf, J.ff, 9.5 * bulk + add, K || col('pants', true)); foot(J.kf, J.ff, K || col('boots', true), 8 * bulk + add);
      seg(J.sh, J.ef, 8.5 * bulk + add, K || col(A ? 'skin' : 'top', true)); seg(J.ef, J.hf, 7.5 * bulk + add, K || col(A ? 'wrap' : 'top', true));
      ctx.fillStyle = K || col(A ? 'wrap' : 'glove', true); ctx.beginPath(); ctx.arc(J.hf.x, J.hf.y, 5.4 * bulk + add / 2, 0, 7); ctx.fill();
      // 尾巴（頭帶／頭髮／外套下擺）
      for (const t of f.tails) {
        if (t.anchor === 'hipF') continue;
        this.tail(ctx, t, add, K || (fl || mono || t.col));
      }
      // 軀幹
      const nx = J.neck.x - J.hip.x, ny = J.neck.y - J.hip.y, L = Math.hypot(nx, ny) || 1, px = -ny / L, py = nx / L;
      const ws = (A ? 11 : 8.5) + add / 2, wh = (A ? 8 : 7) + add / 2;
      ctx.fillStyle = K || col('top'); ctx.beginPath();
      ctx.moveTo(J.hip.x + px * wh, J.hip.y + py * wh); ctx.lineTo(J.neck.x + px * ws, J.neck.y + py * ws);
      ctx.lineTo(J.neck.x - px * ws, J.neck.y - py * ws); ctx.lineTo(J.hip.x - px * wh, J.hip.y - py * wh); ctx.closePath(); ctx.fill();
      if (!o && !mono && !fl) {
        ctx.fillStyle = ch.top2; ctx.beginPath();
        ctx.moveTo(J.hip.x + px * wh, J.hip.y + py * wh); ctx.lineTo(J.hip.x - px * wh, J.hip.y - py * wh);
        ctx.lineTo(J.hip.x - px * wh + nx * 0.28, J.hip.y - py * wh + ny * 0.28); ctx.lineTo(J.hip.x + px * wh + nx * 0.28, J.hip.y + py * wh + ny * 0.28); ctx.fill();
        if (A) { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(J.neck.x, J.neck.y); ctx.lineTo(J.hip.x + nx * 0.4, J.hip.y + ny * 0.4); ctx.stroke(); }
        else { ctx.strokeStyle = ch.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(J.neck.x + px * 3, J.neck.y + py * 3); ctx.lineTo(J.hip.x + px * 2, J.hip.y + py * 2); ctx.stroke(); }
      }
      seg(J.neck, { x: J.neck.x + nx / L * 4, y: J.neck.y + ny / L * 4 }, 7 + add, K || col('skin'));
      // 頭
      const hr = 8.6 + add / 2, H0 = J.head;
      if (A) {
        ctx.fillStyle = K || col('hair'); ctx.beginPath();
        for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 - fc * (0.2 + i * 0.36) + f.rot, r = i % 2 ? hr + 1 : hr + 8; ctx.lineTo(H0.x + Math.cos(a) * r, H0.y + Math.sin(a) * r); }
        ctx.lineTo(H0.x, H0.y); ctx.fill();
      } else {
        ctx.save(); ctx.translate(H0.x, H0.y); ctx.rotate(f.rot); ctx.scale(fc, 1); ctx.fillStyle = K || col('hair'); ctx.beginPath();
        ctx.moveTo(-hr - 1, -2); ctx.quadraticCurveTo(-hr - 3, hr + 6, -hr + 2, hr + 10 + add / 2); ctx.lineTo(-2, 2); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = K || col('skin'); ctx.beginPath(); ctx.arc(H0.x, H0.y, hr, 0, 7); ctx.fill();
      if (!o && !mono && !fl) {
        ctx.save(); ctx.translate(H0.x, H0.y); ctx.rotate(f.rot); ctx.scale(fc, 1); ctx.fillStyle = ch.hair; ctx.beginPath();
        if (A) ctx.arc(-1.5, -2.5, hr, Math.PI * 1.05, Math.PI * 2.05);
        else { ctx.arc(-1, -1.5, hr + 0.5, Math.PI * 0.72, Math.PI * 1.86); ctx.lineTo(hr * 0.75, 1.5); ctx.lineTo(hr * 0.35, -2.5); ctx.lineTo(hr * 0.1, 2.5); ctx.lineTo(-hr * 0.2, -2); }
        ctx.fill(); ctx.restore();
        if (A) { ctx.strokeStyle = '#d0141f'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(H0.x - fc * 8, H0.y - 3); ctx.lineTo(H0.x + fc * 8, H0.y - 4.5); ctx.stroke(); }
        const ex = H0.x + fc * 4.2, ey = H0.y + 0.5, hurt = STUNNED.has(f.state) || f.state === 'ko';
        ctx.strokeStyle = hurt ? '#111' : ch.eye; ctx.lineWidth = 2; ctx.beginPath();
        if (hurt) { ctx.moveTo(ex - 2, ey - 2); ctx.lineTo(ex + 2, ey + 2); ctx.moveTo(ex + 2, ey - 2); ctx.lineTo(ex - 2, ey + 2); } else { ctx.moveTo(ex - fc * 2.5, ey - 1); ctx.lineTo(ex + fc * 2.5, ey + 0.5); }
        ctx.stroke();
        if (!hurt && (f.aura > 0.3 || f.tier >= 2)) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7; ctx.drawImage(this.g.particles.sprite(ch.eye), ex - 8, ey - 8, 16, 16); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
      }
      // 前擺、近側腿、近側手
      for (const t of f.tails) if (t.anchor === 'hipF') this.tail(ctx, t, add, K || (fl || mono || t.col));
      seg(J.hip, J.kn, 11.5 * bulk + add, K || col('pants')); seg(J.kn, J.fn, 10 * bulk + add, K || col('pants')); foot(J.kn, J.fn, K || col('boots'), 8.5 * bulk + add);
      seg(J.sh, J.en, 9 * bulk + add, K || col(A ? 'skin' : 'top')); seg(J.en, J.hn, 8 * bulk + add, K || col(A ? 'wrap' : 'top'));
      ctx.fillStyle = K || col(A ? 'wrap' : 'glove'); ctx.beginPath(); ctx.arc(J.hn.x, J.hn.y, 5.8 * bulk + add / 2, 0, 7); ctx.fill();
      if (!o && !mono && !fl && !A) { ctx.fillStyle = ch.color; ctx.beginPath(); ctx.arc(J.hn.x, J.hn.y, 2.2, 0, 7); ctx.fill(); }
    }
  }
  tail(ctx, t, add, c) {
    const p = t.pts, n = p.length; ctx.strokeStyle = c;
    for (let i = 1; i < n; i++) { ctx.lineWidth = lerp(t.w0, t.w1, i / (n - 1)) + add; ctx.beginPath(); ctx.moveTo(p[i - 1].x, p[i - 1].y); ctx.lineTo(p[i].x, p[i].y); ctx.stroke(); }
  }
  drawPhys(ctx, v) {
    const g = this.g; g.world.drawPhysics(ctx, v);
    ctx.lineWidth = 1.5;
    for (const f of g.fighters) {
      const b = f.body(); ctx.strokeStyle = '#3cff8a'; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#ffd400'; ctx.beginPath(); ctx.moveTo(f.x, f.y - 44); ctx.lineTo(f.x + f.vx * 0.08, f.y - 44 + f.vy * 0.08); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,170,60,.8)';
    for (const d of g.debris.a) if (d.on && d.kind === 1) { const b = g.debris.box(d); ctx.strokeRect(b.x, b.y, b.w, b.h); }
    ctx.strokeStyle = 'rgba(120,200,255,.8)';
    for (const p of g.props.list) { const b = g.props.box(p); if (b) ctx.strokeRect(b.x, b.y, b.w, b.h); }
    ctx.strokeStyle = 'rgba(200,120,255,.8)';
  }
  drawHit(ctx) {
    ctx.lineWidth = 1.5;
    for (const f of this.g.fighters) {
      const h = f.hurtbox(); ctx.strokeStyle = f.invuln > 0 ? '#ffffff' : '#3cff8a'; ctx.strokeRect(h.x, h.y, h.w, h.h);
      const a = f.hitbox(); if (a) { ctx.fillStyle = 'rgba(255,40,60,.35)'; ctx.fillRect(a.x, a.y, a.w, a.h); ctx.strokeStyle = '#ff2236'; ctx.strokeRect(a.x, a.y, a.w, a.h); }
      ctx.fillStyle = '#fff'; ctx.font = `700 11px ui-monospace,monospace`; ctx.textAlign = 'center'; ctx.fillText(f.state + (f.move ? ':' + f.move.d.id : ''), f.x, f.y - f.h - 22);
    }
  }
  // 空氣扭曲：用明暗交錯的折射環模擬（不複製畫面像素，避免高解析度螢幕掉幀）
  drawDistort(ctx, v, W, H) {
    const g = this.g;
    for (const d of g.fx.dist) {
      const k = 1 - d.life / d.max, sx = (d.x - v.x0) * v.scale, sy = (d.y - v.y0) * v.scale, r = d.r * v.scale * (0.45 + k * 0.9), a = 1 - k;
      if (sx < -r || sx > W + r || sy < -r || sy > H + r || r < 4) continue;
      for (const [rr, col, w] of [[1, `rgba(255,255,255,${0.16 * a})`, 7], [0.9, `rgba(0,0,0,${0.22 * a})`, 5], [1.08, `rgba(255,255,255,${0.08 * a})`, 3], [0.75, `rgba(255,255,255,${0.06 * a})`, 10]]) {
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(sx, sy, r * rr, 0, 7); ctx.stroke();
      }
    }
  }
  drawSpeed(ctx, v, W, H, mono) {
    const L = this.g.fx.lines; if (!L) return;
    const k = L.life / L.max, cx = (L.x - v.x0) * v.scale, cy = (L.y - v.y0) * v.scale, R = Math.hypot(W, H), r0 = Math.min(W, H) * (0.28 - 0.06 * L.power);
    ctx.fillStyle = mono || '#ffffff'; ctx.globalAlpha = mono ? 1 : 0.5 * k;
    ctx.beginPath();
    const n = 46 + L.power * 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hash(i * 13 + ((this.g.time * 20) | 0)) * 0.12, w = 0.006 + hash(i * 7) * 0.012, r1 = r0 + hash(i * 31 + ((this.g.time * 30) | 0)) * R * 0.18;
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R); ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
    }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  // 漫畫式黑白衝擊幀：前半段反白（黑底白剪影），後半段白底黑剪影；「降低閃光」時改成中灰底
  drawImpact(ctx, v, W, H, wt) {
    const g = this.g, imp = g.fx.impact, k = 1 - imp.t / imp.max, red = g.settings.reduceFlash, inv = !red && k < 0.45;
    const bg = red ? '#6d6a70' : inv ? '#000000' : '#f4f1ea', fg = red ? '#141316' : inv ? '#f4f1ea' : '#000000';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const cx = (imp.x - v.x0) * v.scale, cy = (imp.y - v.y0) * v.scale;
    ctx.fillStyle = fg; ctx.globalAlpha = 1; ctx.beginPath(); const R = Math.hypot(W, H);
    for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2 + hash(i * 3) * 0.1, w = 0.004 + hash(i * 5) * 0.01, r1 = Math.min(W, H) * (0.14 + hash(i * 11) * 0.25); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R); ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R); }
    ctx.fill();
    wt();
    ctx.fillStyle = fg; ctx.fillRect(v.x0, g.world.groundY, v.x1 - v.x0, 6);
    g.debris.draw(ctx, v, fg); g.props.drawCars(ctx, v, fg); g.particles.draw(ctx, v, fg);
    for (const f of g.fighters) this.drawFighter(ctx, f, fg);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  drawScreen(ctx, W, H) {
    const g = this.g, fx = g.fx;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    const me = g.fighters[0];
    if (g.showHud && me.ctrl.human && me.hp < C.HP * 0.25 && me.state !== 'ko') {
      const a = 0.18 + 0.12 * Math.sin(g.time * 6); const lg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.hypot(W, H) * 0.6);
      lg.addColorStop(0, 'rgba(255,0,30,0)'); lg.addColorStop(1, `rgba(255,0,30,${a})`); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
    }
    if (g.cam.focusT > 0) { const k = Math.min(1, g.cam.focusT * 4), bh = H * 0.09 * k; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh); }
    if (fx.flash > 0) { ctx.globalAlpha = Math.min(1, fx.flash); ctx.fillStyle = fx.flashCol; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    if (fx.warn > 0) {
      const a = Math.min(1, fx.warn * 2) * (0.75 + 0.25 * Math.sin(g.time * 18)), bw = Math.min(560, W * 0.8), x = (W - bw) / 2, y = H * 0.2;
      ctx.globalAlpha = a; ctx.fillStyle = '#ffd400'; ctx.fillRect(x, y, bw, 44);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, bw, 44); ctx.clip(); ctx.fillStyle = '#000';
      for (let i = -2; i < bw / 22 + 2; i++) { const sx = x + i * 22 + ((g.time * 60) % 22); ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + 11, y); ctx.lineTo(sx - 1, y + 44); ctx.lineTo(sx - 12, y + 44); ctx.fill(); }
      ctx.restore(); ctx.fillStyle = '#000'; ctx.fillRect(x + 30, y + 6, bw - 60, 32);
      ctx.fillStyle = '#ffd400'; ctx.font = `900 20px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⚠ ' + fx.warnText, W / 2, y + 22); ctx.globalAlpha = 1;
    }
  }
  drawBanner(ctx, W, H) {
    const b = this.g.fx.banner; if (!b) return;
    const k = 1 - b.t / b.max, inA = Math.min(1, k / 0.12), out = Math.min(1, b.t / 0.25), y = H * 0.38, s = clamp(W / 1280, 0.6, 1.3);
    ctx.save(); ctx.globalAlpha = out; ctx.translate(W / 2, y); ctx.rotate(-0.04);
    const bw = W * 1.2 * inA; ctx.fillStyle = 'rgba(0,0,0,.82)'; ctx.fillRect(-bw / 2, -64 * s, bw, 128 * s);
    ctx.fillStyle = b.color; ctx.fillRect(-bw / 2, -64 * s, bw, 6 * s); ctx.fillRect(-bw / 2, 58 * s, bw, 6 * s);
    const sc = lerp(1.9, 1, easeOut(inA)); ctx.scale(sc, sc);
    ctx.font = `900 ${76 * s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 10 * s; ctx.strokeStyle = '#000'; ctx.strokeText(b.big, 0, -6 * s); ctx.fillStyle = '#fff'; ctx.fillText(b.big, 0, -6 * s);
    ctx.lineWidth = 2 * s; ctx.strokeStyle = b.color; ctx.strokeText(b.big, 0, -6 * s);
    if (b.sub) { ctx.font = `700 ${18 * s}px ${FONT}`; ctx.fillStyle = b.color; ctx.fillText(b.sub, 0, 44 * s); }
    ctx.restore();
  }

  // ---------------- HUD ----------------
  drawHUD(ctx, v, W, H) {
    const g = this.g, sf = g.safe, compact = g.pad.active, s = compact ? clamp(Math.min(W / 1280, H / 560), 0.55, 1) : clamp(W / 1280, 0.62, 1.2);
    const pw = Math.min(470 * s, (W - sf.l - sf.r) * (compact ? 0.4 : 0.43));
    for (let i = 0; i < 2; i++) this.drawPanel(ctx, g.fighters[i], i, s, pw, W, compact);
    for (let i = 0; i < 2; i++) {
      const f = g.fighters[i], o = f.opp;
      if (o.combo >= 2 && (STUNNED.has(o.state) || o.state === 'ko')) {
        const x = i ? W - 30 * s - sf.r : 30 * s + sf.l, y = (compact ? 128 : 150) * s + sf.t;
        ctx.save(); ctx.translate(x, y); ctx.rotate(-0.08); ctx.textAlign = i ? 'right' : 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
        ctx.font = `900 italic ${52 * s}px ${FONT}`; ctx.lineWidth = 8 * s; ctx.strokeStyle = '#000'; ctx.strokeText(o.combo + '', 0, 0); ctx.fillStyle = f.ch.color; ctx.fillText(o.combo + '', 0, 0);
        const wN = ctx.measureText(o.combo + '').width; ctx.font = `900 ${22 * s}px ${FONT}`; const hx = i ? -wN - 8 * s : wN + 8 * s; ctx.strokeText('連擊', hx, -4 * s); ctx.fillStyle = '#fff'; ctx.fillText('連擊', hx, -4 * s);
        ctx.restore();
      }
    }
    for (const f of g.fighters) {
      const sx = (f.x - v.x0) * v.scale, sy = (f.y - 44 - v.y0) * v.scale, m = 26;
      if (sx >= -10 && sx <= W + 10 && sy >= -10 && sy <= H + 10) continue;
      const cx = clamp(sx, m, W - m), cy = clamp(sy, m + 60, H - m), a = Math.atan2(sy - cy, sx - cx);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.fillStyle = f.ch.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -12); ctx.lineTo(-4, 0); ctx.lineTo(-10, 12); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(Math.round(Math.hypot(f.x - v.cx, f.y - v.cy) / 10) + 'm', cx, cy + 26);
    }
    if (g.mode === 'fight' && g.playMode === 'practice') { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('練習場：訓練假人（Tab 換模式、R 重置；Debug 面板可開 AI）', W / 2, compact ? 66 + sf.t : H - 40); }
  }
  drawPanel(ctx, f, i, s, pw, W, compact) {
    const g = this.g, T = g.time, X = (x, w = 0) => (i ? W - x - w : x), top = 14 * s + g.safe.t, left = 16 * s + (i ? g.safe.r : g.safe.l);
    const para = (x, y, w, h, k = 8 * s) => { const ax = X(x, w); ctx.beginPath(); if (!i) { ctx.moveTo(ax + k, y); ctx.lineTo(ax + w + k, y); ctx.lineTo(ax + w, y + h); ctx.lineTo(ax, y + h); } else { ctx.moveTo(ax, y); ctx.lineTo(ax + w, y); ctx.lineTo(ax + w - k, y + h); ctx.lineTo(ax - k, y + h); } ctx.closePath(); };
    para(left - 8 * s, top - 6 * s, pw + 10 * s, (compact ? 78 : 88) * s, 14 * s); ctx.fillStyle = 'rgba(6,6,9,.72)'; ctx.fill();
    ctx.fillStyle = f.ch.color; para(left - 8 * s, top - 6 * s, pw + 10 * s, 4 * s, 2 * s); ctx.fill();
    // 頭像菱形
    const px = X(left + 26 * s), py = top + 30 * s;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#0c0b10'; ctx.fillRect(-21 * s, -21 * s, 42 * s, 42 * s); ctx.strokeStyle = f.ch.color; ctx.lineWidth = 3 * s; ctx.strokeRect(-21 * s, -21 * s, 42 * s, 42 * s); ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = `900 ${26 * s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(f.charId === 'A' ? '崩' : '淵', px, py + 1);
    const bx = left + 60 * s, bw = pw - 64 * s;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = i ? 'right' : 'left'; ctx.font = `900 ${15 * s}px ${FONT}`; ctx.fillStyle = '#fff';
    const who = f.ctrl.human ? 'P1' : 'CPU';
    ctx.fillText(`${f.ch.name}  ${f.ch.person}`, X(bx + 6 * s), top + 12 * s);
    ctx.font = `700 ${10 * s}px ${FONT}`; ctx.fillStyle = f.ch.color; ctx.textAlign = i ? 'left' : 'right'; ctx.fillText(who, X(bx + bw), top + 12 * s);
    // V4.4：不畫血條、集氣條（規格紅線）。受創改用 damageLevel 給視覺端畫戰損（src/combat/critical.js）；
    //   這裡只留勝場（臨界擊潰）／「無限沙盒」字樣，進臨界時閃「臨界」——GPT 畫戰損之前的佔位
    const hy = top + 34 * s, sandbox = Critical.mode(g) === V44.MATCH_MODE.SANDBOX;
    ctx.textAlign = i ? 'right' : 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${15 * s}px ${FONT}`; ctx.fillStyle = sandbox ? 'rgba(255,255,255,.55)' : '#fff';
    ctx.fillText(sandbox ? '無限沙盒' : `${(g.wins || [0, 0])[i]} 勝`, X(bx + 6 * s), hy);
    if (Critical.isCritical(f) && Math.sin(T * 10) > -0.3) {
      ctx.font = `900 ${17 * s}px ${FONT}`; ctx.fillStyle = '#ff2236'; ctx.lineJoin = 'round'; ctx.lineWidth = 3 * s; ctx.strokeStyle = '#000';
      const tx = X(bx + 64 * s); ctx.strokeText('臨界', tx, hy); ctx.fillText('臨界', tx, hy);
    }
  }

  // 標題畫面的角色立繪
  portrait(cv, id) {
    const g = this.g, x = cv.getContext('2d'), f = new Fighter(g, 0, id), ch = CHARS[id];
    Object.assign(f, { x: 0, y: 0, facing: 1, state: 'idle', onGround: true, launched: false, rot: 0, power: 60, aura: 0.7, flash: 0, charge: 0, move: null, after: [], trail: [], stT: 0, hp: 1 });
    f.pose = POSE[id === 'A' ? 'clW' : 'grA'].slice(); f.solve(); f.initTails(); for (let k = 0; k < 90; k++) f.updateTails();
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
    const W = cv.width, H = cv.height, gr = x.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, W * 0.6);
    gr.addColorStop(0, rgba(ch.color, 0.5)); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath();
    for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, w = 0.02; x.moveTo(W / 2 + Math.cos(a) * 90, H * 0.5 + Math.sin(a) * 90); x.lineTo(W / 2 + Math.cos(a - w) * 400, H * 0.5 + Math.sin(a - w) * 400); x.lineTo(W / 2 + Math.cos(a + w) * 400, H * 0.5 + Math.sin(a + w) * 400); }
    x.fill();
    x.setTransform(3.1, 0, 0, 3.1, W / 2 - 4, H - 18);
    this.drawAura(x, f, 0.7, 0.3);
    this.drawFighter(x, f, null);
    x.setTransform(1, 0, 0, 1, 0, 0);
  }
}
