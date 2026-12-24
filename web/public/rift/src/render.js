// 《裂地亂鬥》畫面：全部程式繪製（不吃美術圖）
//   地形畫進離屏畫布、有變才重畫；角色是骨架火柴人＋元素配色；粒子有上限、跟著效能等級調整；鏡頭會跟著兩個人縮放
import { CONFIG as C } from "./config.js";

const INK = "#120a20";
export const PAL = {
  fire: { main: "#ff5a1f", light: "#ffd34a", dark: "#8a1e0a", glow: "255,120,40" },
  ice: { main: "#38b6ff", light: "#e8fbff", dark: "#1a4a8a", glow: "120,220,255" },
  volt: { main: "#ffd23a", light: "#fff7b0", dark: "#6a3ab8", glow: "255,230,90" },
};
const TILE = {
  1: { base: "#7a4a2a", hi: "#9a6238", lo: "#55311b", top: "#5fbf4a", topHi: "#8fe06a" },
  2: { base: "#5d6478", hi: "#7d859c", lo: "#41475a" },
  3: { base: "#4a3f6b", hi: "#6a5c94", lo: "#2e2645" },
  4: { base: "rgba(150,225,255,.82)", hi: "#f0fdff", lo: "rgba(80,170,230,.9)" },
  5: { base: "#b08458", hi: "#e0b888", lo: "#6e4e30" },
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = (h ^ h >>> 13) * 1274126177; return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const TIERS = [{ dpr: 1, parts: 480, debris: 6 }, { dpr: .8, parts: 280, debris: 4 }, { dpr: .66, parts: 150, debris: 3 }, { dpr: .5, parts: 70, debris: 2 }];

export class Renderer {
  constructor(canvas, { reduced = false } = {}) {
    this.cv = canvas; this.ctx = canvas.getContext("2d", { alpha: false });
    this.tier = 0; this.reduced = reduced;
    this.parts = []; this.texts = []; this.flash = 0; this.flashColor = "255,255,255";
    this.cam = { x: 480, y: 300, z: 0 }; this.time = 0;
    this.terrainCv = document.createElement("canvas"); this.dirty = true; this.tk = 2;
    this.resize();
  }
  setTier(t) { this.tier = clamp(t, 0, TIERS.length - 1); this.resize(); }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2) * TIERS[this.tier].dpr;
    const w = innerWidth, h = innerHeight;
    this.cw = w; this.ch = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    const tk = this.tier >= 2 ? 1 : 2;
    if (this.terrainCv.width !== C.W * tk) { this.tk = tk; this.terrainCv.width = C.W * tk; this.terrainCv.height = C.H * tk; this.dirty = true; }
    this.cam.z = 0;
  }
  reset() { this.parts.length = 0; this.texts.length = 0; this.flash = 0; this.dirty = true; this.cam.z = 0; }

  // ---------------- 粒子 ----------------
  add(p) {
    const cap = TIERS[this.tier].parts * (this.reduced ? .5 : 1);
    if (this.parts.length >= cap) return;
    p.life = p.max = p.life ?? .5; this.parts.push(p);
  }
  burst(x, y, n, o) {
    n = Math.ceil(n * (this.tier >= 2 ? .5 : 1));
    for (let i = 0; i < n; i++) {
      const a = (o.a ?? 0) + (Math.random() - .5) * (o.spread ?? 6.3), sp = (o.sp ?? 300) * (.35 + Math.random() * .8);
      this.add({ kind: o.kind || "spark", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: (o.life ?? .4) * (.6 + Math.random() * .6), size: (o.size ?? 3) * (.6 + Math.random() * .8), color: o.color || "#fff", g: o.g ?? 0, rot: Math.random() * 6, vr: (Math.random() - .5) * 18 });
    }
  }
  ring(x, y, r, color, life = .3, w = 4) { this.add({ kind: "ring", x, y, vx: 0, vy: 0, life, size: r, color, w }); }
  text(s, x, y, color = "#fff", size = 26, life = .9) { this.texts.push({ s, x, y, color, size, life, max: life }); if (this.texts.length > 12) this.texts.shift(); }
  doFlash(a, color = "255,255,255") { if (this.reduced) a *= .35; if (a > this.flash) { this.flash = a; this.flashColor = color; } }

  // 戰鬥事件 → 特效
  onEvent(e, sim, me) {
    const D = TIERS[this.tier].debris;
    switch (e.type) {
      case "hit": {
        const pal = e.el ? PAL[e.el] : null, big = e.sp > 650;
        this.burst(e.x, e.y, 8 + e.dmg * 1.4, { sp: 260 + e.sp * .35, color: pal ? pal.light : "#fff6c8", life: .32, size: 3 });
        this.ring(e.x, e.y, 14 + e.dmg * 2.2, pal ? pal.main : "#fff", .22, big ? 6 : 4);
        if (big) { this.burst(e.x, e.y, 10, { kind: "glow", sp: 120, color: pal ? `rgb(${pal.glow})` : "#ffd34a", life: .3, size: 10 }); this.doFlash(.22); }
        if (e.chase) this.text("追擊！", e.x, e.y - 46, "#ffe14a", 24, .7);
        break;
      }
      case "counter": this.text("剋！", e.x, e.y, "#ff4a6a", 34, 1); break;
      case "tile": { const t = TILE[e.k] || TILE[1]; for (let i = 0; i < D; i++) this.add({ kind: "chunk", x: e.x + (Math.random() - .5) * 14, y: e.y + (Math.random() - .5) * 14, vx: (Math.random() - .5) * 320, vy: -120 - Math.random() * 300, life: .9 + Math.random() * .5, size: 3 + Math.random() * 5, color: Math.random() < .5 ? t.base : t.hi, g: 1400, rot: Math.random() * 6, vr: (Math.random() - .5) * 20 }); this.add({ kind: "puff", x: e.x, y: e.y, vx: 0, vy: -30, life: .5, size: 16, color: "rgba(200,180,160,.5)" }); this.dirty = true; break; }
      case "crack": this.dirty = true; if (Math.random() < .6) this.burst(e.cx * C.T + 10, e.cy * C.T + 4, 2, { kind: "chunk", sp: 160, a: -1.57, spread: 2, color: (TILE[e.k] || TILE[1]).hi, g: 1200, life: .5, size: 3 }); break;
      case "regrow": case "melt": this.dirty = true; if (e.type === "regrow" && Math.random() < .3) this.burst(e.cx * C.T + 10, e.cy * C.T + 10, 2, { kind: "glow", sp: 40, color: "#b8ffb0", life: .5, size: 5 }); break;
      case "crash": this.burst(e.x, e.y, 10, { kind: "puff", sp: 120, color: "rgba(210,190,170,.55)", life: .55, size: 12 }); this.ring(e.x, e.y, 30, "#fff", .25, 5); if (e.sp > 800) this.text("撞！", e.x, e.y - 30, "#ffd0a0", 22, .6); break;
      case "quake": this.ring(e.x, e.y, 60, "#ffd9a0", .35, 6); this.burst(e.x, e.y - 2, 14, { kind: "puff", a: -1.57, spread: 3, sp: 200, color: "rgba(210,180,140,.55)", life: .5, size: 12 }); break;
      case "parry": this.ring(e.x, e.y, 46, "#ffffff", .35, 7); this.burst(e.x, e.y, 18, { sp: 520, color: "#e8fbff", life: .35 }); this.text("彈反！", e.x, e.y - 50, "#9ff0ff", 30, .9); this.doFlash(.45); break;
      case "reflect": this.ring(e.x, e.y, 30, "#fff", .25, 5); this.text("反彈！", e.x, e.y - 30, "#fff", 22, .7); break;
      case "block": this.burst(e.x, e.y, 6, { sp: 220, color: "#a8dcff", life: .25 }); break;
      case "guardBreak": this.burst(e.x, e.y, 16, { kind: "chunk", sp: 360, color: "#bfe8ff", g: 900, life: .6, size: 4 }); this.text("破防！", e.x, e.y - 50, "#ff8a5a", 28, 1); this.doFlash(.25, "255,160,120"); break;
      case "chase": this.add({ kind: "streak", x: e.x0, y: e.y0, vx: e.x1, vy: e.y1, life: .25, size: 10, color: PAL[sim.f[e.i].el].light }); break;
      case "bolt": this.add({ kind: "bolt", x: e.x0, y: e.y0, vx: e.x1, vy: e.y1, life: .25, size: 4, color: "#fff7b0" }); break;
      case "strike": this.add({ kind: "bolt", x: e.x, y: -40, vx: e.x, vy: e.y, life: .3, size: 7, color: "#fffbe0" }); this.ring(e.x, e.y, e.w, "#ffe94a", .3, 5); this.burst(e.x, e.y, 10, { sp: 300, a: -1.57, spread: 2.6, color: "#fff7b0", life: .3 }); this.doFlash(.18, "255,240,160"); break;
      case "burst": { const pal = PAL[sim.f[e.i].el]; this.ring(e.x, e.y, C.qi.burst.r, "#ffe9a0", .35, 8); this.ring(e.x, e.y, C.qi.burst.r * .6, pal.light, .25, 4); this.burst(e.x, e.y, 20, { sp: 420, color: "#ffe9a0", life: .35 }); if (e.breaker) this.text("爆氣脫身！", e.x, e.y - 50, "#ffe9a0", 24, .9); break; }
      case "pop": case "boom": {
        const pal = PAL[e.el], r = e.r || 20;
        this.ring(e.x, e.y, r, pal.light, .3, e.type === "boom" ? 10 : 5);
        this.burst(e.x, e.y, 6 + r * .35, { kind: e.el === "ice" ? "chunk" : "glow", sp: 140 + r * 4, color: e.el === "ice" ? "#e8fbff" : pal.main, life: .45, size: e.el === "ice" ? 3 : 7, g: e.el === "ice" ? 900 : -60 });
        if (e.el === "fire") this.burst(e.x, e.y, r * .25, { kind: "puff", sp: 90, color: "rgba(60,40,40,.45)", life: .8, size: 14, g: -80 });
        if (e.type === "boom") this.doFlash(.5, "255,170,90");
        break;
      }
      case "frozen": this.burst(e.x, e.y, 16, { kind: "chunk", sp: 200, color: "#e8fbff", g: 300, life: .6, size: 4 }); this.doFlash(.4, "160,230,255"); this.text("凍結！", e.x, e.y - 52, "#bff4ff", 28, 1); break;
      case "shatter": this.burst(e.x, e.y, 20, { kind: "chunk", sp: 380, color: "#d8f6ff", g: 900, life: .7, size: 5 }); break;
      case "iceWall": this.burst(e.x + e.w / 2, e.y + e.h, 14, { kind: "glow", sp: 160, a: -1.57, spread: 2.4, color: "#bff4ff", life: .45, size: 6 }); break;
      case "clash": this.ring(e.x, e.y, 26, e.win ? PAL[e.win].light : "#fff", .25, 5); this.burst(e.x, e.y, 10, { sp: 300, color: e.win ? PAL[e.win].main : "#fff", life: .3 }); break;
      case "ko": { const ang = Math.atan2(e.y - 270, e.x - 480); this.add({ kind: "kobeam", x: e.x, y: e.y, vx: Math.cos(ang), vy: Math.sin(ang), life: .9, size: 80, color: PAL[sim.f[e.i].el].light }); this.doFlash(.6); break; }
      case "respawn": this.add({ kind: "beam", x: sim.f[e.i].x, y: 150, vx: 0, vy: 0, life: 1, size: 30, color: PAL[sim.f[e.i].el].light }); break;
      case "jump": { const f = sim.f[e.i]; if (e.double) this.ring(f.x, f.y, 16, "rgba(255,255,255,.7)", .25, 3); else this.burst(f.x, f.y, 5, { kind: "puff", a: -1.57, spread: 2.4, sp: 80, color: "rgba(220,210,200,.5)", life: .35, size: 8 }); break; }
      case "dash": { const f = sim.f[e.i]; this.burst(f.x, f.y - 4, 6, { kind: "puff", a: e.dir > 0 ? Math.PI : 0, spread: 1, sp: 160, color: "rgba(230,220,210,.5)", life: .35, size: 9 }); break; }
      case "chargeFull": { const f = sim.f[e.i]; this.ring(f.x, f.cy, 34, "#ffe14a", .3, 5); break; }
      case "techReady": { const f = sim.f[e.i]; this.ring(f.x + f.face * 14, f.y - 26, 18, PAL[f.el].light, .3, 3); break; }
      case "ult": this.doFlash(.7, PAL[sim.f[e.i].el].glow); break;
    }
  }

  // ---------------- 每幀 ----------------
  draw(sim, dt, info) {
    this.time += dt;
    const ctx = this.ctx, dpr = this.dpr, cw = this.cw, ch = this.ch;
    this.updateCam(sim, dt);
    const z = this.cam.z, shakeAmp = this.reduced ? 0 : sim.shake * 9 * (1 + .5 * (sim.slowmo > 0));
    const sx = (Math.random() - .5) * shakeAmp, sy = (Math.random() - .5) * shakeAmp;
    this.background(ctx);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cw / 2 - this.cam.x * z + sx), dpr * (ch / 2 - this.cam.y * z + sy));
    // 深淵
    const g = ctx.createLinearGradient(0, 470, 0, 760); g.addColorStop(0, "rgba(20,8,40,0)"); g.addColorStop(1, "rgba(20,8,40,.9)");
    ctx.fillStyle = g; ctx.fillRect(-600, 470, 2160, 400);
    if (this.dirty) this.paintTerrain(sim.terrain);
    ctx.drawImage(this.terrainCv, 0, 0, C.W, C.H);
    this.drawFx(ctx, sim);
    for (const f of sim.f) if (f.state !== "out") this.drawFighter(ctx, f, sim, f.i === info.me);
    this.drawShots(ctx, sim);
    this.drawParts(ctx, dt);
    this.drawTexts(ctx, dt);
    for (const f of sim.f) if (f.state !== "out") this.overhead(ctx, f, f.i === info.me, info);
    // 畫面座標：場外指示、慢動作暗角、閃光
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const f of sim.f) this.offscreen(ctx, f, f.i === info.me);
    if (sim.slowmo > 0) { const v = ctx.createRadialGradient(cw / 2, ch / 2, ch * .3, cw / 2, ch / 2, cw * .7); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(10,0,30,.55)"); ctx.fillStyle = v; ctx.fillRect(0, 0, cw, ch); }
    if (this.flash > .01) { ctx.fillStyle = `rgba(${this.flashColor},${this.flash})`; ctx.fillRect(0, 0, cw, ch); this.flash *= Math.pow(.0009, dt); }
  }
  updateCam(sim, dt) {
    const cw = this.cw, ch = this.ch, base = Math.min(cw / C.W, ch / C.H);
    const live = sim.f.filter(f => f.state !== "out");
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const f of live) { const x = clamp(f.x, -80, C.W + 80), y = clamp(f.y, -60, C.H); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y - 40); y1 = Math.max(y1, y); }
    if (!live.length) { x0 = 300; x1 = 660; y0 = 300; y1 = 380; }
    const z = clamp(Math.min(cw / (x1 - x0 + 360), ch / (y1 - y0 + 300)), base, base * 1.55);
    const vw = cw / z, vh = ch / z;
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 20;
    cx = vw >= C.W + 200 ? C.W / 2 : clamp(cx, -100 + vw / 2, C.W + 100 - vw / 2);
    cy = vh >= C.H + 120 ? C.H / 2 : clamp(cy, -120 + vh / 2, C.H + 10 - vh / 2);
    if (!this.cam.z) { this.cam.z = z; this.cam.x = cx; this.cam.y = cy; return; }
    const k = 1 - Math.pow(.02, dt);
    this.cam.z += (z - this.cam.z) * k; this.cam.x += (cx - this.cam.x) * k; this.cam.y += (cy - this.cam.y) * k;
  }
  background(ctx) {
    const { cw, ch, dpr } = this; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, "#160b38"); g.addColorStop(.55, "#4a2470"); g.addColorStop(1, "#c2507a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    // 月亮、裂開的天空
    const px = (this.cam.x - 480) * .08;
    ctx.fillStyle = "rgba(255,236,200,.9)"; ctx.beginPath(); ctx.arc(cw * .78 - px, ch * .2, Math.min(cw, ch) * .07, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,180,120,.35)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cw * .1 - px, ch * .08); ctx.lineTo(cw * .22 - px, ch * .2); ctx.lineTo(cw * .18 - px, ch * .3); ctx.lineTo(cw * .3 - px, ch * .42); ctx.stroke();
    for (let i = 0; i < 26; i++) { const x = (hash(i) * cw * 1.2 - px * 2) % cw, y = hash(i, 3) * ch * .5; ctx.fillStyle = `rgba(255,255,255,${.3 + .5 * hash(i, 9)})`; ctx.fillRect(x, y, 2, 2); }
    // 遠山兩層（視差）
    for (const [k, col, h] of [[.15, "#2a1650", .52], [.3, "#1c0f3a", .64]]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, ch);
      const off = (this.cam.x - 480) * k;
      for (let x = -40; x <= cw + 40; x += 40) { const w = (x + off) / 90; ctx.lineTo(x, ch * h + Math.sin(w) * ch * .05 + Math.sin(w * 2.7) * ch * .03); }
      ctx.lineTo(cw, ch); ctx.fill();
    }
  }
  paintTerrain(T) {
    this.dirty = false;
    const c = this.terrainCv.getContext("2d"), k = this.tk, S = C.T;
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, C.W, C.H);
    for (let cy = 0; cy < T.rows; cy++) for (let cx = 0; cx < T.cols; cx++) {
      const i = cy * T.cols + cx, kind = T.t[i]; if (!kind) continue;
      const P = TILE[kind], x = cx * S, y = cy * S, above = T.get(cx, cy - 1);
      if (kind === 5) {                                                  // 浮台：上緣一塊厚板
        c.fillStyle = INK; c.fillRect(x, y - 1, S, 11); c.fillStyle = P.base; c.fillRect(x, y, S, 8); c.fillStyle = P.hi; c.fillRect(x, y, S, 2); c.fillStyle = P.lo; c.fillRect(x + 3, y + 8, 3, 6); c.fillRect(x + 14, y + 8, 3, 6);
      } else {
        c.fillStyle = P.base; c.fillRect(x, y, S, S);
        c.fillStyle = P.lo; c.fillRect(x, y + S - 3, S, 3); c.fillRect(x + S - 2, y, 2, S);
        c.fillStyle = P.hi; c.fillRect(x, y, S, 2);
        if (kind === 1 || kind === 2) for (let j = 0; j < 3; j++) { c.fillStyle = j ? P.lo : P.hi; c.fillRect(x + 2 + hash(i, j) * 14, y + 4 + hash(i, j + 5) * 12, 3, 2); }
        if (kind === 3) { c.fillStyle = "#8a78c8"; c.fillRect(x + 3 + hash(i) * 10, y + 5 + hash(i, 2) * 8, 3, 2); c.fillStyle = "#2e2645"; c.fillRect(x, y + 9, S, 1); }
        if (kind === 4) { c.fillStyle = "rgba(255,255,255,.7)"; c.fillRect(x + 3, y + 3, 2, 10); c.fillRect(x + 3, y + 3, 8, 2); }
        if (kind === 1 && !above) { c.fillStyle = P.top; c.fillRect(x, y - 2, S, 6); c.fillStyle = P.topHi; c.fillRect(x, y - 2, S, 2); if (hash(i, 7) < .4) c.fillRect(x + hash(i, 8) * 16, y - 5, 2, 3); }
        if (kind === 2 && !above) { c.fillStyle = "#9aa3ba"; c.fillRect(x, y, S, 3); }
      }
      // 裂痕：血越少越多
      const max = C.tiles.hp[kind]; if (max !== Infinity && T.hp[i] < max) {
        const d = 1 - T.hp[i] / max; c.strokeStyle = "rgba(10,5,15,.75)"; c.lineWidth = 1.4; c.beginPath();
        const n = 1 + Math.floor(d * 4);
        for (let j = 0; j < n; j++) { const ax = x + 4 + hash(i, j * 3) * 12, ay = y + 3 + hash(i, j * 3 + 1) * 6; c.moveTo(ax, ay); c.lineTo(ax + (hash(i, j * 3 + 2) - .5) * 12, ay + 6 + d * 6); c.lineTo(ax + (hash(i, j + 9) - .5) * 14, y + S - 2); }
        c.stroke();
      }
    }
    // 長回來中：淡淡的輪廓提示
    for (let i = 0; i < T.t.length; i++) if (!T.t[i] && T.back[i]) { const x = (i % T.cols) * S, y = ((i / T.cols) | 0) * S; c.fillStyle = "rgba(160,255,170,.08)"; c.fillRect(x, y, S, S); }
  }

  // ---------------- 角色 ----------------
  pose(f, t) {
    const P = { lean: 0, crouch: 0, rot: 0, aF: [.7, 2.2], aB: [.3, 1.9], lF: [.3, .05], lB: [-.3, -.05], bob: Math.sin(t * 3 + f.i) * 1 };
    const st = f.state, M = C.attack[f.move] || {}, ph = M.startup ? f.mt / (M.startup + (M.active || .01)) : 1;
    const ext = ph >= .55, wind = ph < .55;
    if (st === "run") { const p = f.x * .09; P.lean = .25; P.lF = [Math.sin(p) * .9, Math.sin(p) * .9 - .4 - Math.max(0, Math.sin(p + 1.6)) * .7]; P.lB = [-Math.sin(p) * .9, -Math.sin(p) * .9 - .4 - Math.max(0, Math.sin(p + 1.6 + Math.PI)) * .7]; P.aF = [-Math.sin(p) * .9, -Math.sin(p) * .9 + 1.4]; P.aB = [Math.sin(p) * .9, Math.sin(p) * .9 + 1.4]; P.bob = Math.abs(Math.sin(p)) * -2; }
    else if (st === "air" || st === "respawn") { if (f.vy < 0) { P.lF = [1.1, -.1]; P.lB = [.2, -.6]; P.aF = [1.9, 2.5]; P.aB = [-.8, -.2]; } else { P.lF = [.5, .2]; P.lB = [-.2, -.1]; P.aF = [1.5, 1.9]; P.aB = [-1.2, -1]; } }
    else if (st === "attack") {
      const m = f.move;
      if (m === "jab1" || m === "heavy" || m === "chaseHit") { P.aF = wind ? [-.5, .9] : [1.57, 1.57]; P.lean = ext ? (m === "heavy" ? .4 : .2) : -.1; if (m === "heavy") { P.lB = [-.9, -.9]; P.lF = [.7, .1]; } }
      else if (m === "jab2") { P.aB = wind ? [-.5, .9] : [1.57, 1.57]; P.aF = [.4, 1.6]; P.lean = ext ? .2 : 0; }
      else if (m === "jab3") { P.lF = wind ? [1.4, -.2] : [1.65, 1.65]; P.lean = -.25; P.aF = [2.2, 2.6]; P.aB = [-1.2, -.8]; }
      else if (m === "upper") { P.aF = wind ? [.2, 1.2] : [2.9, 3.05]; P.lean = ext ? -.15 : .2; P.crouch = wind ? 5 : 0; P.lF = [.6, -.2]; }
      else if (m === "sweep") { P.crouch = 9; P.lF = [1.5, 1.6]; P.lB = [-.6, -1.4]; P.aF = [1.2, 1.6]; P.aB = [-.4, .2]; P.lean = .3; }
      else if (m === "dashAtk") { P.lF = [1.45, 1.45]; P.lB = [-.4, -1.5]; P.aF = [2, 2.4]; P.aB = [-1.4, -1.1]; P.lean = .25; }
      else if (m === "stomp") { P.lF = [.15, .1]; P.lB = [-.15, -.1]; P.aF = [2.6, 2.9]; P.aB = [-2.6, -2.9]; }
    }
    else if (st === "charge") { const k = Math.min(1, f.charge / C.attack.heavy.chargeFull); P.crouch = 4 + k * 4; P.aF = [-.9, .3]; P.aB = [1.2, 1.9]; P.lean = -.12; P.lF = [.6, 0]; P.lB = [-.6, -.1]; P.shake = k > .98 ? 1.2 : k; }
    else if (st === "guard") { P.aF = [1.25, 2.7]; P.aB = [1.05, 2.9]; P.crouch = 3; P.lean = .05; }
    else if (st === "parry") { P.aF = [1.6, 1.9]; P.aB = [.6, 2]; P.lean = .1; }
    else if (st === "techCharge" || st === "cast") { const a = Math.hypot(f.sx, f.sy) > .35 ? Math.atan2(-f.sy, f.sx * f.face) : 0; P.aF = [1.57 + a, 1.57 + a]; P.aB = [.5, 1.6]; P.lF = [.5, .1]; P.lB = [-.5, -.1]; }
    else if (st === "gather") { P.crouch = 5; P.lF = [.55, .35]; P.lB = [-.55, -.35]; P.aF = [.7, .4]; P.aB = [-.7, -.4]; P.bob = Math.sin(t * 20) * .7; }
    else if (st === "hitstun" || st === "launched") { P.rot = st === "launched" ? Math.atan2(f.vy, Math.abs(f.vx) + 1) * f.face * -.9 + (f.t * 9) * (f.vx > 0 ? 1 : -1) * (Math.hypot(f.vx, f.vy) > 600 ? 1 : 0) : -.35; P.aF = [2.4 + Math.sin(t * 25), 3]; P.aB = [-2.2, -2.8]; P.lF = [.9, .4]; P.lB = [-.5, -.9]; }
    else if (st === "stun") { P.lean = .45; P.aF = [.1, 0]; P.aB = [-.1, 0]; P.crouch = 3; }
    else if (st === "recover") { P.crouch = 7; }
    else if (st === "burst") { P.aF = [2.2, 2.2]; P.aB = [-2.2, -2.2]; P.lF = [.6, .5]; P.lB = [-.6, -.5]; }
    else if (st === "ult") { P.aF = [2.9, 3.1]; P.aB = [-2.9, -3.1]; P.lF = [.4, .2]; P.lB = [-.4, -.2]; }
    else if (st === "dash") { P.lean = .5; P.aF = [-1, -.6]; P.aB = [-1.3, -.9]; P.lF = [.9, -.3]; P.lB = [-.8, -.9]; }
    return P;
  }
  drawFighter(ctx, f, sim, mine) {
    const pal = PAL[f.el], t = this.time, P = this.pose(f, t), face = f.face;
    if (f.state === "blink") { ctx.globalAlpha = .35; }
    if (f.invuln > 0 && f.state !== "ult" && Math.floor(t * 20) % 2) ctx.globalAlpha = .45;
    ctx.save();
    ctx.translate(f.x + (P.shake ? (Math.random() - .5) * 2 * P.shake : 0), f.y);
    // 氣場：蓄力／術式蓄力／聚氣／終極
    let aura = 0;
    if (f.state === "charge") aura = Math.min(1, f.charge / C.attack.heavy.chargeFull);
    else if (f.state === "techCharge") aura = Math.min(1, f.t / (f.ultReady() ? C.tech.ultHold : C.tech.chargePlus));
    else if (f.state === "gather") aura = .5 + .2 * Math.sin(t * 12);
    else if (f.state === "ult") aura = 1;
    if (aura > 0) {
      const col = f.state === "gather" ? "120,200,255" : f.state === "charge" && aura >= 1 ? "255,225,80" : pal.glow, r = 24 + aura * 22 + Math.sin(t * 30) * 2;
      const g = ctx.createRadialGradient(0, -19, 4, 0, -19, r); g.addColorStop(0, `rgba(${col},${.15 + aura * .35})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -19, r, 0, 7); ctx.fill();
      if (Math.random() < .3 + aura * .5) this.add({ kind: "glow", x: f.x + (Math.random() - .5) * 30, y: f.y - Math.random() * 30, vx: 0, vy: -80 - aura * 120, life: .4, size: 3 + aura * 3, color: `rgb(${col})` });
    }
    // 影子
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(0, 0, 13, 3, 0, 0, 7); if (f.ground) ctx.fill();
    ctx.translate(0, -15 + P.crouch - P.bob);
    if (P.rot) ctx.rotate(P.rot);
    ctx.scale(face, 1);
    const hipY = 0, sh = { x: Math.sin(P.lean) * 13, y: -Math.cos(P.lean) * 13 };
    const limb = (ox, oy, [a1, a2], l1, l2, col, w) => {
      const kx = ox + Math.sin(a1) * l1, ky = oy + Math.cos(a1) * l1, ex = kx + Math.sin(a2) * l2, ey = ky + Math.cos(a2) * l2;
      for (const [c, lw] of [[INK, w + 3.5], [col, w]]) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(kx, ky); ctx.lineTo(ex, ey); ctx.stroke(); }
      return [ex, ey];
    };
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    limb(0, hipY, P.lB, 8, 8, pal.dark, 4.5);
    limb(sh.x, sh.y, P.aB, 7, 7, pal.dark, 4);
    // 身體
    for (const [c, lw] of [[INK, 12], [pal.main, 8.5]]) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(sh.x, sh.y); ctx.stroke(); }
    ctx.strokeStyle = pal.light; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(sh.x * .4 - 2, sh.y * .4); ctx.lineTo(sh.x * .4 + 3, sh.y * .4 + 1); ctx.stroke();   // 腰帶
    // 頭＋頭帶（往後飄）
    const hx = sh.x + Math.sin(P.lean) * 7, hy = sh.y - 7;
    const wave = Math.sin(t * 14 + f.i * 2) * 2, back = -Math.min(1, .4 + Math.abs(f.vx) / 400);
    ctx.strokeStyle = pal.main; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(hx - 4, hy - 2); ctx.quadraticCurveTo(hx - 12, hy - 4 + wave, hx + back * 22, hy + 2 + wave * 1.5); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(hx, hy, 8.5, 0, 7); ctx.fill();
    ctx.fillStyle = "#f4dcc8"; ctx.beginPath(); ctx.arc(hx, hy, 6.5, 0, 7); ctx.fill();
    ctx.fillStyle = pal.main; ctx.fillRect(hx - 6.5, hy - 4.5, 13, 3);                         // 頭帶
    ctx.fillStyle = INK; const blink = (t + f.i) % 3.2 < .1 || f.state === "stun";
    ctx.fillRect(hx + 2, hy - .5, 3, blink ? 1 : 2.6);
    if (["hitstun", "launched", "stun", "frozen"].includes(f.state)) { ctx.fillStyle = INK; ctx.fillRect(hx - 1, hy + 3, 5, 1.5); }
    limb(0, hipY, P.lF, 8, 8, pal.main, 5);
    const fist = limb(sh.x, sh.y, P.aF, 7, 7, pal.main, 4.5);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(fist[0], fist[1], 4, 0, 7); ctx.fill(); ctx.fillStyle = pal.light; ctx.beginPath(); ctx.arc(fist[0], fist[1], 2.6, 0, 7); ctx.fill();
    // 手上的術球
    if (f.state === "techCharge") { const k = aura, col = f.ultReady() ? "#ffe14a" : pal.light; ctx.fillStyle = col; ctx.globalAlpha *= .85; ctx.beginPath(); ctx.arc(fist[0] + 3, fist[1], 3 + k * 6 + Math.sin(t * 40), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.restore();
    // 盾、冰、暈
    if (f.state === "guard") { const k = f.guard / C.defend.guardMax; ctx.strokeStyle = `rgba(190,235,255,${.35 + .5 * k})`; ctx.fillStyle = `rgba(150,215,255,${.1 + .15 * k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x + face * 6, f.y - 20, 21 + 3 * k, -1.3, 1.3, false); if (face < 0) { ctx.beginPath(); ctx.arc(f.x + face * 6, f.y - 20, 21 + 3 * k, Math.PI - 1.3, Math.PI + 1.3); } ctx.fill(); ctx.stroke(); }
    if (f.state === "parry") { ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x + face * 12, f.y - 22, 14 + f.t * 60, 0, 7); ctx.stroke(); }
    if (f.state === "frozen") { ctx.fillStyle = "rgba(170,230,255,.55)"; ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(f.x - 16, f.y); ctx.lineTo(f.x - 18, f.y - 34); ctx.lineTo(f.x - 6, f.y - 48); ctx.lineTo(f.x + 14, f.y - 44); ctx.lineTo(f.x + 18, f.y - 8); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (f.state === "stun") for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; ctx.fillStyle = "#ffe14a"; ctx.fillRect(f.x + Math.cos(a) * 12 - 2, f.y - 50 + Math.sin(a) * 3 - 2, 4, 4); }
    if (f.chill > 0 && Math.random() < .2) this.add({ kind: "glow", x: f.x + (Math.random() - .5) * 20, y: f.y - Math.random() * 38, vx: 0, vy: 20, life: .5, size: 2.5, color: "#bff4ff" });
    ctx.globalAlpha = 1;
  }
  // 頭上：玩家標記、蓄力條、追擊提示
  overhead(ctx, f, mine, info) {
    const y = f.y - 58, pal = PAL[f.el];
    ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = mine ? "#fff" : "rgba(255,255,255,.65)"; ctx.fillText(mine ? "1P" : "CPU", f.x, y - (f.state === "charge" || f.state === "techCharge" ? 10 : 0));
    ctx.fillStyle = mine ? pal.light : "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.moveTo(f.x - 4, y + 3); ctx.lineTo(f.x + 4, y + 3); ctx.lineTo(f.x, y + 7); ctx.fill();
    let k = -1, full = 1, col = pal.light;
    if (f.state === "charge") { k = Math.min(1, f.charge / C.attack.heavy.chargeFull); col = k >= 1 ? "#ffe14a" : "#ffb04a"; }
    else if (f.state === "techCharge") { const ult = f.ultReady(); k = Math.min(1, f.t / (ult ? C.tech.ultHold : C.tech.chargePlus)); col = ult ? "#ffe14a" : pal.light; }
    if (k >= 0) {
      const w = 40, x = f.x - w / 2, by = y - 6;
      ctx.fillStyle = "rgba(10,5,20,.8)"; ctx.fillRect(x - 2, by - 2, w + 4, 8);
      ctx.fillStyle = col; ctx.fillRect(x, by, w * k, 4);
      if (k >= full) { ctx.strokeStyle = `rgba(255,255,255,${.5 + .5 * Math.sin(this.time * 30)})`; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, by - 2, w + 4, 8); }
    }
    if (mine && f.chaseT > 0) { const s = 1 + .15 * Math.sin(this.time * 20); ctx.save(); ctx.translate(f.x, y - 18); ctx.scale(s, s); ctx.font = "900 16px system-ui, sans-serif"; ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.strokeText("按攻追擊！", 0, 0); ctx.fillStyle = "#ffe14a"; ctx.fillText("按攻追擊！", 0, 0); ctx.restore(); }
  }
  offscreen(ctx, f, mine) {
    if (f.state === "out") return;
    const z = this.cam.z, sx = this.cw / 2 + (f.x - this.cam.x) * z, sy = this.ch / 2 + (f.y - 20 - this.cam.y) * z, m = 26;
    if (sx > -4 && sx < this.cw + 4 && sy > -4 && sy < this.ch + 4) return;
    const x = clamp(sx, m, this.cw - m), y = clamp(sy, m + 40, this.ch - m), pal = PAL[f.el];
    ctx.fillStyle = "rgba(10,5,20,.8)"; ctx.strokeStyle = mine ? "#fff" : pal.main; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill(); ctx.stroke();
    const a = Math.atan2(sy - y, sx - x); ctx.fillStyle = mine ? "#fff" : pal.main; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); ctx.lineTo(x + Math.cos(a + .4) * 18, y + Math.sin(a + .4) * 18); ctx.lineTo(x + Math.cos(a - .4) * 18, y + Math.sin(a - .4) * 18); ctx.fill();
    ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.fillText(Math.round(f.dmg) + "%", x, y + 4);
  }

  drawShots(ctx, sim) {
    for (const s of sim.shots) {
      const pal = PAL[s.el];
      if (s.el === "ice") {
        const a = Math.atan2(s.vy, s.vx); ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(a);
        ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -6); ctx.lineTo(-12, 0); ctx.lineTo(-8, 6); ctx.fill();
        ctx.fillStyle = pal.light; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -4); ctx.lineTo(-9, 0); ctx.lineTo(-6, 4); ctx.fill(); ctx.restore();
        if (Math.random() < .5) this.add({ kind: "glow", x: s.x, y: s.y, vx: -s.vx * .1, vy: -s.vy * .1, life: .3, size: 3, color: "#bff4ff" });
      } else {
        const r = s.r * (1 + .12 * Math.sin(this.time * 40));
        const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, r * 2.2); g.addColorStop(0, "#fff8d0"); g.addColorStop(.35, pal.light); g.addColorStop(.6, pal.main); g.addColorStop(1, "rgba(255,80,20,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.2, 0, 7); ctx.fill();
        if (Math.random() < .8) this.add({ kind: "glow", x: s.x + (Math.random() - .5) * r, y: s.y + (Math.random() - .5) * r, vx: -s.vx * .15, vy: -s.vy * .15 - 40, life: .35, size: r * .6, color: Math.random() < .5 ? pal.main : pal.light });
      }
      if (s.reflected) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 6, 0, 7); ctx.stroke(); }
    }
  }
  drawFx(ctx, sim) {
    for (const e of sim.fx) {
      if (e.kind === "strike" && !e.done) { const k = e.t / e.delay, gy = sim.groundY(e.x); ctx.fillStyle = `rgba(255,240,120,${.12 + .25 * k})`; ctx.fillRect(e.x - e.w / 2 * k, -100, e.w * k, gy + 100); ctx.strokeStyle = `rgba(255,250,200,${.5 + .5 * Math.sin(this.time * 50)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(e.x, -100); ctx.lineTo(e.x, gy); ctx.stroke(); }
      if (e.kind === "storm" && !e.done) { const tg = sim.f[1 - e.owner]; ctx.strokeStyle = `rgba(255,240,120,${.5 + .5 * Math.sin(this.time * 40)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(tg.x, sim.groundY(tg.x) - 2, 24, 0, 7); ctx.stroke(); }
      if (e.kind === "meteor" && !e.done) {
        const gy = sim.groundY(e.x); ctx.strokeStyle = "rgba(255,120,40,.6)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(e.x, gy, e.r * (1 - e.t / e.delay * .5), 0, 7); ctx.stroke(); ctx.setLineDash([]);
        const g = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, 46); g.addColorStop(0, "#fff2c0"); g.addColorStop(.4, "#ff7a2a"); g.addColorStop(1, "rgba(255,60,20,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, 46, 0, 7); ctx.fill();
        ctx.fillStyle = "#3a1a10"; ctx.beginPath(); ctx.arc(e.x, e.y, 18, 0, 7); ctx.fill();
        this.add({ kind: "glow", x: e.x + (Math.random() - .5) * 30, y: e.y - 20, vx: 0, vy: -200, life: .4, size: 10, color: "#ff8a3a" });
      }
      if (e.kind === "freeze" && !e.done) { const o = sim.f[e.owner]; ctx.strokeStyle = "rgba(190,240,255,.8)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(o.x, o.cy, 30 + e.t / e.delay * 600, 0, 7); ctx.stroke(); }
    }
  }
  drawParts(ctx, dt) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.life -= dt;
      if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const k = p.life / p.max;
      if (p.kind !== "streak" && p.kind !== "bolt" && p.kind !== "kobeam") { p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += (p.vr || 0) * dt; }
      switch (p.kind) {
        case "spark": ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = p.size * .8; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); ctx.stroke(); break;
        case "chunk": ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, k * 2); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); ctx.restore(); break;
        case "puff": ctx.fillStyle = p.color; ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k * .6), 0, 7); ctx.fill(); break;
        case "glow": ctx.fillStyle = p.color; ctx.globalAlpha = k * .9; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k + .5, 0, 7); ctx.fill(); break;
        case "ring": ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = p.w * k + .5; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.15 - k * .7), 0, 7); ctx.stroke(); break;
        case "streak": ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = p.size * k; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.vx, p.vy); ctx.stroke(); break;
        case "bolt": {
          ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = p.size * (.5 + k);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); const n = 7;
          for (let j = 1; j < n; j++) { const u = j / n; ctx.lineTo(p.x + (p.vx - p.x) * u + (Math.random() - .5) * 18, p.y + (p.vy - p.y) * u + (Math.random() - .5) * 18); }
          ctx.lineTo(p.vx, p.vy); ctx.stroke(); break;
        }
        case "kobeam": { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.globalAlpha = k; const g = ctx.createLinearGradient(0, 0, -900, 0); g.addColorStop(0, "#fff"); g.addColorStop(.3, p.color); g.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(40, 0); ctx.lineTo(-900, -p.size * k); ctx.lineTo(-900, p.size * k); ctx.fill(); ctx.restore(); break; }
        case "beam": { ctx.globalAlpha = k * .7; const g = ctx.createLinearGradient(p.x - p.size, 0, p.x + p.size, 0); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.5, p.color); g.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = g; ctx.fillRect(p.x - p.size, -200, p.size * 2, p.y + 210); break; }
      }
    }
    ctx.globalAlpha = 1;
  }
  drawTexts(ctx, dt) {
    ctx.textAlign = "center"; ctx.lineJoin = "round";
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const s = this.texts[i]; s.life -= dt; if (s.life <= 0) { this.texts.splice(i, 1); continue; }
      const age = s.max - s.life, pop = age < .12 ? 1.5 - age / .12 * .5 : 1, a = Math.min(1, s.life / .25);
      ctx.save(); ctx.translate(s.x, s.y - age * 30); ctx.scale(pop, pop); ctx.globalAlpha = a;
      ctx.font = `900 ${s.size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`;
      ctx.lineWidth = s.size * .22; ctx.strokeStyle = INK; ctx.strokeText(s.s, 0, 0); ctx.fillStyle = s.color; ctx.fillText(s.s, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
