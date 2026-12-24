// 畫面：先在小畫布上用 1:1 像素畫完整個場景，再整張放大。文字和框線最後才用螢幕解析度畫，才會清楚。
import { CELL } from "./cells.js";
import { hash, noise1, noise2, clamp } from "./rng.js";
import { canvas, draw, FX_ART, sprite } from "./sprites.js";

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), css = c => `rgb(${c.map(v => v | 0)})`, pack = ([r, g, b], a = 255) => (a << 24 | (b & 255) << 16 | (g & 255) << 8 | r & 255) >>> 0;
const SHADOW = [24, 20, 48]; // 所有東西的陰影都往同一個紫黑色走，畫面才會是一家人

export class Renderer {
  constructor(el, db) {
    this.el = el; this.c = el.getContext("2d"); this.db = db; this.lo = canvas(2, 2); this.fxs = []; this.bits = []; this.bubbles = []; this.t = 0; this.zoom = 3; this.lights = []; this.boxes = false;
    const n = db.mats.length; this.pal = new Uint32Array(n * 4); this.dim_ = new Uint32Array(n * 4); this.lit = new Uint32Array(n * 4); this.edge = new Uint32Array(n); this.film = new Uint32Array(n); this.under = new Uint32Array(n); this.alpha = new Uint8Array(n); this.glowC = new Uint8Array(n);
    db.mats.forEach((m, i) => { this.alpha[i] = m.id === "glass" ? 249 : m.state === "gas" || m.state === "liquid" ? 255 : Math.max(235, Math.round((m.alpha ?? 1) * 255)); }); this.paint({ mul: [1, 1, 1], key: "" });
    this.kind = Uint8Array.from(db.mats, m => m.pattern === "checker" ? 1 : m.id === "brick" ? 2 : m.animated ? 3 : m.id === "metal" ? 4 : 0);
    this.fxArt = Object.fromEntries(Object.entries(FX_ART).map(([k, [p, r]]) => [k, draw(r, p)]));
    this.glow = this.lamp(48, [0, 0, 0]); this.tints = new Map(); this.scene = new Map();
  }
  // 整個世界一起染色：現在是什麼光，每種材質就換成那個光底下的顏色。每種材質四階，越裡面越接近紫黑
  paint(A) {
    if (A.key === this.ambKey) return; this.ambKey = A.key; const M = A.mul, on = c => c.map((v, i) => Math.min(255, v * M[i]));
    this.db.mats.forEach((m, i) => {
      const liquid = m.state === "liquid", two = m.pattern === "checker" || m.animated || ["dust", "candy", "paper"].includes(m.id), c = rgb(m.colors[0]), a = this.alpha[i];
      for (let k = 0; k < 4; k++) { const q = rgb(m.colors[k % m.colors.length]), v = m.light ? q : two ? on(q) : mix(on(c), SHADOW, [0.12, 0.42, 0.66, 0.84][k]); this.pal[i * 4 + k] = pack(v, a); this.dim_[i * 4 + k] = pack(mix(on(c), [13, 10, 28], 0.88)); this.lit[i * 4 + k] = pack(m.light ? q : mix(on(c), SHADOW, 0.36 + (k === 3 ? 0.16 : 0))); }
      if (liquid) this.film[i] = pack(m.light ? c : on(c), m.id === "water" ? 60 : 120); this.edge[i] = m.edge ? pack(m.light ? rgb(m.edge) : mix(on(rgb(m.edge)), A.rim ?? [255, 240, 200], 0.22)) : 0;
    });
  }
  // 現在的光：白天、黃昏、夜晚、地底
  ambient(W, cy) {
    const d = W.dim, u = W.clock % 480 / 480, cyc = d.night === "cycle", dk = cyc ? clamp(W.dark / 0.46, 0, 1) : d.night === "always" ? 1 : 0, dusk = cyc ? Math.max(0, 1 - Math.abs(u - 0.57) / 0.11, 1 - Math.abs(u - 0.96) / 0.07) : 0, deep = d.layers ? clamp(((cy + this.vh / 2) / CELL - W.cells.surf[clamp((W.view.x + this.vw / 2) / CELL | 0, 0, W.cells.w - 1)] - 30) / 110, 0, 1) : 0;
    let mul = mix(mix([1, 1.04, 0.92], [1.14, 0.7, 0.62], Math.min(1, dusk)), [0.48, 0.6, 1.02], dk * (1 - dusk * 0.5)), rim = mix(mix([255, 244, 206], [255, 170, 96], Math.min(1, dusk)), [150, 190, 255], dk * (1 - dusk * 0.5)); if (d.id === "void404") { mul = [0.86, 0.6, 1]; rim = [255, 110, 210]; } if (d.id === "jellydream") { mul = [1.02, 0.86, 1.04]; rim = [255, 214, 230]; } if (d.id === "buffer") { mul = [0.6, 0.95, 1.02]; rim = [150, 240, 240]; }
    mul = mix(mul, [0.62, 0.62, 1.02], deep); rim = mix(rim, [140, 150, 220], deep); const q = v => Math.round(v * 28) / 28; mul = mul.map(q); rim = rim.map(v => Math.round(v / 12) * 12); return { dk, dusk: Math.min(1, dusk), deep, mul, rim, key: `${mul}|${rim}` };
  }
  // 光圈：只有兩階、邊緣是硬的
  lamp(r, c) { const k = canvas(r * 2, r * 2), x = k.getContext("2d"), im = x.createImageData(r * 2, r * 2); for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) { const d = Math.hypot((i >> 1) * 2 + 1 - r, (j >> 1) * 2 + 1 - r) / r; if (d < 1) im.data.set([...c, d < 0.45 ? 255 : d < 0.72 ? 150 : 70], (j * r * 2 + i) * 4); } x.putImageData(im, 0, 0); return k; }
  tint(hex) { let t = this.tints.get(hex); if (!t) this.tints.set(hex, t = this.lamp(32, rgb(hex))); return t; }
  resize(w, h, dpr) {
    this.dpr = dpr; const ew = Math.round(w * dpr), eh = Math.round(h * dpr); if (this.el.width !== ew) this.el.width = ew; if (this.el.height !== eh) this.el.height = eh; this.k = this.zoom * dpr;
    const vw = Math.ceil(this.el.width / this.k) + 2, vh = Math.ceil(this.el.height / this.k) + 2; this.fontPx = dpr < 1.4 ? 18 : Math.max(24, Math.round(15 * dpr / 12) * 12); if (vw === this.vw && vh === this.vh) return; this.vw = vw; this.vh = vh; this.lo.width = vw; this.lo.height = vh; this.x = this.lo.getContext("2d");
    this.back = canvas(vw + 2, vh + 2); this.bx = this.back.getContext("2d"); this.bi = this.bx.createImageData(vw + 2, vh + 2); this.b32 = new Uint32Array(this.bi.data.buffer);
    this.fore = canvas(vw + 2, vh + 2); this.fx_ = this.fore.getContext("2d"); this.fi = this.fx_.createImageData(vw + 2, vh + 2); this.f32 = new Uint32Array(this.fi.data.buffer); this.shade = canvas(Math.ceil(vw / 4) + 1, Math.ceil(vh / 4) + 1);
    this.water_ = canvas(vw + 2, vh + 2); this.wx = this.water_.getContext("2d"); this.wi = this.wx.createImageData(vw + 2, vh + 2); this.w32 = new Uint32Array(this.wi.data.buffer); this.mir = canvas(vw + 2, vh + 2); this.skyKey = "";
  }
  // ---- 事件變成看得到的東西 ----
  fx(id, x, y, n = 1) { const a = this.fxArt[id]; if (!a) return; for (let i = 0; i < n && this.fxs.length < 160; i++) { const s = n > 1 ? 1 : 0; this.fxs.push({ id, a, x: x + (Math.random() - 0.5) * 14 * s, y: y + (Math.random() - 0.5) * 10 * s, vx: (Math.random() - 0.5) * (s ? 70 : 10), vy: -18 - Math.random() * (s ? 50 : 8), t: 0, life: 0.8 + Math.random() * 0.5 }); } }
  cell(m, x, y, n) { for (let i = 0; i < n && this.bits.length < 260; i++) this.bits.push({ c: this.db.mats[m].colors[i % 4] ?? "#fff", x, y, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, t: 0.5 + Math.random() * 0.4 }); }
  say(e, text) { this.bubbles = this.bubbles.filter(b => b.e !== e); this.bubbles.push({ e, text: [...text], t: 0, life: 1.5 + text.length * 0.13 }); if (this.bubbles.length > 7) this.bubbles.shift(); }

  frame(W, cam, dt, ui) {
    this.t += dt; if (this.shake > 0.3) { cam = { x: cam.x + (Math.random() - 0.5) * this.shake, y: cam.y + (Math.random() - 0.5) * this.shake }; this.shake *= Math.exp(-dt * 7); } const { x, vw, vh } = this, cx = Math.floor(cam.x), cy = Math.floor(cam.y); this.cx = cx; this.cy = cy; W.view.x = cx; W.view.y = cy; W.view.w = vw - 2; W.view.h = vh - 2;
    const A = this.amb = this.ambient(W, cy); this.paint(A); x.imageSmoothingEnabled = false; this.sky(W, cx, cy); this.cellsPass(W, cx, cy);
    const ox = -(cx % CELL + CELL) % CELL, oy = -(cy % CELL + CELL) % CELL; this.ox = ox; this.oy = oy;
    x.drawImage(this.back, ox, oy); this.reflect(W, cx, cy, ox, oy);
    const L = W.ents.filter(e => { const m = 40 + (e.sp.boss ? 60 : 0); return e.x > cx - m && e.x < cx + vw + m && e.y > cy - m && e.y < cy + vh + m; }).sort((a, b) => !!b.sp.boss - !!a.sp.boss || (a.sp.kind === "object" ? 0 : 1) - (b.sp.kind === "object" ? 0 : 1) || a.uid - b.uid);
    if (this.ring) this.warnRing(this.ring, cx, cy); for (const e of L) if (!e.cap) this.entity(W, e, cx, cy, ui);
    x.drawImage(this.fore, ox, oy);
    this.particles(dt, W, cx, cy); this.sky_(W, cx, cy); this.light(W, L, cx, cy); this.motes(W, cx, cy); this.river(W, cx, cy); if (ui.fog) this.mist(ui.fog, cx, cy);
    if (ui.brush) { const r = ui.brush.r * CELL, bx = Math.floor(ui.brush.x / CELL) * CELL - cx, by = Math.floor(ui.brush.y / CELL) * CELL - cy; x.strokeStyle = "#fff"; x.globalAlpha = 0.85; x.setLineDash([2, 2]); x.strokeRect(bx - r + 0.5, by - r + 0.5, r * 2 + 1, r * 2 + 1); x.setLineDash([]); x.globalAlpha = 1; }
    if (ui.ghost) { const s = sprite(ui.ghost.sp); x.globalAlpha = 0.6; x.drawImage(s, Math.round(ui.ghost.x - cx - s.width / 2), Math.round(ui.ghost.y - cy - s.height / 2)); x.globalAlpha = 1; }
    if (this.aimAt && !this.aimAt.e.dead && !this.aimAt.e.cap) this.aim(this.aimAt, cx, cy); for (const b of this.cubes ?? []) this.cube(b, cx, cy); this.over?.(x, cx, cy);
    // 放大
    const c = this.c, k = this.k; c.imageSmoothingEnabled = false; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.lo, -Math.round((cam.x - cx) * k), -Math.round((cam.y - cy) * k), Math.round(vw * k), Math.round(vh * k));
    this.sx = p => (p - cam.x) * k; this.sy = p => (p - cam.y) * k;
    if (ui.picked && !ui.picked.dead) this.mark(ui.picked); this.talk(dt, ui.fog ? L.filter(e => ui.fog.at(e.x, e.y)) : L); if (ui.hint && !ui.hint.dead) this.point(ui.hint); if (this.aimAt && !this.aimAt.e.dead && !this.aimAt.e.cap) { const c = this.c, e = this.aimAt.e, f = this.fontPx; c.font = `${f}px GewaiPixel, sans-serif`; c.textAlign = "center"; c.textBaseline = "bottom"; c.lineWidth = f * 0.3; c.lineJoin = "round"; c.strokeStyle = "#140d22"; const X = this.sx(e.x), Y = this.sy(e.y - Math.max(e.w, e.h) / 2 - 11); c.strokeText(this.aimT[0], X, Y); c.fillStyle = this.aimT[1]; c.fillText(this.aimT[0], X, Y); } this.popsUp(dt); if (this.labels) this.tags_(L);
  }
  // 跳出來的字：傷害、漂亮、抓到了
  pop(x, y, text, col = "#fff4d0", k = 1) { (this.pops ??= []).push({ x, y, text, col, k, t: 0, vx: (Math.random() - 0.5) * 26 }); if (this.pops.length > 30) this.pops.shift(); }
  popsUp(dt) { const c = this.c; this.pops = (this.pops ?? []).filter(p => (p.t += dt) < 0.95); c.textAlign = "center"; c.textBaseline = "middle"; for (const p of this.pops) { const u = p.t / 0.95, f = Math.round(this.fontPx * 1.15 * p.k * (p.t < 0.09 ? 1.45 - p.t * 5 : 1)), X = this.sx(p.x + p.vx * p.t), Y = this.sy(p.y - 34 * (1 - (1 - u) ** 2)); c.font = `${f}px GewaiPixel, sans-serif`; c.globalAlpha = Math.min(1, (1 - u) * 3); c.lineJoin = "round"; c.lineWidth = f * 0.3; c.strokeStyle = "#140d22"; c.strokeText(p.text, X, Y); c.fillStyle = p.col; c.fillText(p.text, X, Y); } c.globalAlpha = 1; }
  // 丟出去的格子
  cube(b, cx, cy) { const { x } = this, s = b.st === "fly" ? 5 : 7; x.save(); x.translate(b.x - cx | 0, b.y - cy | 0); x.rotate(Math.round(b.rot * 6) / 6); x.fillStyle = "#123440"; x.fillRect(-s - 1, -s - 1, s * 2 + 2, s * 2 + 2); x.fillStyle = "#7ff0e0"; x.fillRect(-s, -s, s * 2, s * 2); x.fillStyle = "#2f8f98"; x.fillRect(-s, 0, s * 2, 1); x.fillRect(0, -s, 1, s * 2); x.fillRect(-s, s - 2, s * 2, 2); x.fillStyle = "#e8fffb"; x.fillRect(-s, -s, s * 2, 1); x.fillRect(-s + 1, -s + 2, 2, 2); x.restore(); x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.28; x.drawImage(this.tint("#7ff0e0"), b.x - cx - 32 | 0, b.y - cy - 32 | 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; }
  // 瞄準圈：外圈固定，裡面那圈縮小；顏色就是好不好抓
  aim({ e, p, s, hold }, cx, cy) { const { x } = this, r = Math.max(e.w, e.h) / 2 + 9, col = p >= 0.7 ? "#8ff05e" : p >= 0.4 ? "#ffd24a" : p > 0 ? "#ff7a5a" : "#8a84a8", ring = (q, c, w) => { x.fillStyle = c; const n = Math.ceil(q * 5); for (let i = 0; i < n; i++) { const a = i / n * 6.283; x.fillRect(e.x - cx + Math.cos(a) * q | 0, e.y - cy + Math.sin(a) * q | 0, w, w); } }; ring(r + 1, "#140d22", 2); ring(r, "#fff4d0", 1); if (p > 0) ring(r * s, col, hold ? 2 : 1); this.aimT = [`${Math.round(p * 100)}%`, col]; }
  // 大傢伙蓄力時的紅圈：貼在地上的扁橢圓，越滿越危險
  warnRing({ x: X, y: Y, r, u }, cx, cy) {
    const { x } = this, px = X - cx, py = Y - cy, q = 13; x.fillStyle = "#ff4a3a"; x.globalAlpha = 0.2 + u * 0.25; for (let j = -q; j <= q; j++) { const w = r * u * Math.sqrt(1 - (j / q) ** 2); x.fillRect(px - w | 0, py + j | 0, w * 2 | 0, 1); }
    x.globalAlpha = 0.95; for (let i = 0; i < 90; i++) if ((i + (this.t * 14 | 0)) % 5 < 3) { const a = i / 90 * 6.283; x.fillRect(px + Math.cos(a) * r | 0, py + Math.sin(a) * q | 0, 4, 2); } for (const s of [-1, 1]) for (let j = 0; j < 60; j += 4) { x.globalAlpha = 1 - j / 60; x.fillRect(px + s * r - 1 | 0, py - j | 0, 2, 2); } x.globalAlpha = 1;
  }
  // 天氣：雨絲、薄霧、流星。只畫在看得到天空的地方
  sky_(W, cx, cy) {
    if (W.dim.night !== "cycle" || W.sky === "clear") return; const { x, vw, vh } = this, t = this.t, surf = i => (W.cells.surf[clamp((cx + i) / CELL | 0, 0, W.cells.w - 1)] + 6) * CELL - cy;
    if (W.sky === "rain") { x.fillStyle = "rgba(60,80,120,.16)"; x.fillRect(0, 0, vw, vh); x.fillStyle = "#cfe6f5"; x.globalAlpha = 0.6; const n = vw * vh / 1500 | 0; for (let i = 0; i < n; i++) { const h = hash(i, 9), px = ((h % 9973) - t * 60 * 2 - cx * 1) % vw, X = (px + vw) % vw | 0, Y = ((h >> 13) + t * 420) % vh | 0; if (Y < surf(X) && !W.biomeAt(cx + X).weather) { x.fillRect(X, Y, 1, 5); x.fillRect(X - 1, Y + 5, 1, 3); } } x.globalAlpha = 1; }
    else if (W.sky === "mist") { for (let k = 0; k < 5; k++) { x.fillStyle = `rgba(236,242,240,${0.1 + k * 0.03})`; for (let s = 0; s < vw; s += 4) { const y = surf(s) - 70 + k * 15 + noise1((s + cx + t * (6 + k * 3)) / 60, k + 40) * 34 | 0; x.fillRect(s, y, 4, Math.max(0, surf(s) + 8 - y)); } } }
    else if (W.sky === "meteor") for (let i = 0; i < 6; i++) { const u = (t * 0.35 + i * 0.37) % 1.6; if (u > 1) continue; const h = hash(i + Math.floor(t * 0.35 + i * 0.37) * 7, 4), X = (h % vw) + 120 - u * 260, Y = u * vh * 0.62 + (h >> 9) % 40; for (let k = 0; k < 14; k++) { x.globalAlpha = (1 - k / 14) * (1 - u); x.fillStyle = ["#fff6d0", "#8fd4e8", "#e8579a"][k / 5 | 0]; x.fillRect(X + k * 5 | 0, Y - k * 4 | 0, k < 2 ? 3 : 2, 2); } x.globalAlpha = 1; }
  }
  // 迷霧：還沒去過的地方蓋著一層棉花
  mist(F, cx, cy) {
    const Q = 8, w = Math.ceil(this.vw / Q) + 2, h = Math.ceil(this.vh / Q) + 2, ox = Math.floor(cx / Q), oy = Math.floor(cy / Q); if (this.mc?.width !== w || this.mc.height !== h) { this.mc = canvas(w, h); this.mx = this.mc.getContext("2d"); this.mi = this.mx.createImageData(w, h); this.m32 = new Uint32Array(this.mi.data.buffer); } const D = this.m32, T = F.w ? 32 : 32;
    for (let j = 0; j < h; j++) { const fy = ((oy + j) * Q + 2) / T - 0.5, y0 = Math.floor(fy), v = fy - y0; for (let i = 0; i < w; i++) { const fx = ((ox + i) * Q + 2) / T - 0.5, x0 = Math.floor(fx), u = fx - x0, s = (F.tile(x0, y0) * (1 - u) + F.tile(x0 + 1, y0) * u) * (1 - v) + (F.tile(x0, y0 + 1) * (1 - u) + F.tile(x0 + 1, y0 + 1) * u) * v; if (s >= 0.98) { D[j * w + i] = 0; continue; } const n = noise1((ox + i) / 7 + Math.floor((oy + j) / 3) * 5.3, 9), k = s + (n - 0.5) * 0.2; D[j * w + i] = k > 0.66 ? 0 : k > 0.36 ? 0xff4a3340 : n > 0.6 ? 0xff30202a : 0xff261822; } }
    this.mx.putImageData(this.mi, 0, 0); this.x.drawImage(this.mc, ox * Q - cx, oy * Q - cy, w * Q, h * Q);
  }
  point(e) { // 新手提示：紅筆箭頭。目標在畫面外就貼著邊指方向
    const c = this.c, k = this.k, W = this.el.width, H = this.el.height, m = 60 * this.dpr, tx = this.sx(e.x), ty = this.sy(e.y - e.hh - 8), out = tx < 0 || tx > W || ty < 0 || ty > H, x = clamp(tx, m, W - m), y = clamp(ty, m * 2, H - m * 2.6), a = out ? Math.atan2(ty - y, tx - x) : Math.PI / 2, b = Math.sin(this.t * 5) * 5 * this.dpr, s = 9 * this.dpr; void k;
    c.save(); c.translate(x, y); c.rotate(a - Math.PI / 2); c.translate(0, b - s); for (const [col, w] of [["#f7f9f4", 9], ["#d6362b", 4]]) { c.strokeStyle = col; c.lineWidth = w * this.dpr; c.beginPath(); c.moveTo(0, -s * 3); c.lineTo(0, -s * 0.3); c.moveTo(-s, -s); c.lineTo(0, 0); c.lineTo(s, -s); c.stroke(); } c.restore();
  }
  // ---- 天空和遠景：越遠越亮越接近天光，越近越黑。整片森林站在光前面 ----
  sky(W, cx, cy) {
    const { x, vw, vh } = this, d = W.dim, u = W.clock % 480 / 480, { dk, dusk, deep } = this.amb, key = `${d.id}${dk * 30 | 0}|${dusk * 24 | 0}|${vh}`, H = this.horizon(W, cx, cy);
    if (key !== this.skyKey) { this.skyKey = key; const m = i => mix(mix(rgb(d.sky.day[i]), rgb(d.sky.dusk[i]), dusk), rgb(d.sky.night[i]), d.night === "always" ? 1 : dk * (1 - dusk * 0.7)); this.skyA = m(0); this.skyB = m(1); }
    const A = this.skyA, B = this.skyB, n = 9; for (let i = 0; i < n; i++) { const y0 = Math.round(H * (i ? (i / n) ** 0.8 : 0)), y1 = i === n - 1 ? vh : Math.round(H * ((i + 1) / n) ** 0.8); x.fillStyle = css(mix(A, B, (i / (n - 1)) ** 1.5)); x.fillRect(0, y0, vw, y1 - y0 + 1); }
    if (d.night === "always" || dk > 0.3 || d.id === "void404") for (let i = 0; i < 60; i++) { const h = hash(i, 5); if (Math.sin(this.t * 1.3 + i) > -0.5) { x.fillStyle = i % 5 ? "#c9d4ff" : "#ffe9b8"; x.fillRect((((h % 4096) - cx * 0.03) % vw + vw) % vw | 0, (h >> 12) % (H * 0.7) | 0, 1, 1); } }
    if (d.id !== "buffer" && d.id !== "void404") { const moon = d.night === "always" || dk > 0.5, a = moon ? 0.66 : clamp(u / 0.62, 0, 1), sx = vw * (0.2 + a * 0.62) | 0, sy = H * (moon ? 0.3 : 0.52 - Math.sin(a * 3.1) * 0.24 + dusk * 0.18) | 0, R = moon ? 12 : 15 + dusk * 5 | 0, disc = (q, c) => { x.fillStyle = css(c); for (let j = -q; j <= q; j++) { const w = Math.sqrt(q * q - j * j) | 0; x.fillRect(sx - w, sy + j, w * 2, 1); } }, L = moon ? [205, 220, 255] : [255, 236, 190]; x.globalAlpha = 0.1; disc(R * 2.5 | 0, L); x.globalAlpha = 0.18; disc(R * 1.6 | 0, L); x.globalAlpha = 1; disc(R, moon ? [240, 240, 226] : [255, 246, 214]); this.sun = { x: sx, y: sy }; } else this.sun = null;
    if (d.night === "cycle" || d.id === "jellydream") for (let i = 0; i < 7; i++) { const q = hash(i, 77), w = 50 + q % 90, X = ((q % 997) + this.t * (1.5 + i % 3) - cx * 0.03) % (vw + 260), px = ((X + vw + 260) % (vw + 260)) - 130 | 0, py = H * (0.1 + (q >> 9) % 100 / 100 * 0.55) | 0; x.fillStyle = css(mix(mix(A, B, 0.7), this.amb.rim, 0.28)); x.fillRect(px, py, w, 2); x.fillRect(px + w * 0.2, py - 2, w * 0.5, 2); x.fillStyle = css(mix(mix(A, B, 0.5), SHADOW, 0.12)); x.fillRect(px + 6, py + 2, w * 0.8, 2); }
    const b = W.biomeAt(cx + vw / 2), want = b.ridge.map(rgb), prev = this.ridge ??= want; this.ridge = prev.map((c, i) => mix(c, want[i], 0.04)); const N = d.id === "void404" ? [44, 8, 58] : d.id === "jellydream" ? [66, 22, 92] : d.id === "buffer" ? [4, 40, 66] : mix(mix([8, 46, 56], [66, 14, 66], dusk), [14, 14, 62], (d.night === "always" ? 1 : dk) * (1 - dusk * 0.5)), shade = v => mix(mix(B, this.ridge[0].map((c, i) => c * this.amb.mul[i]), 0.22), N, v ** 0.8).map(c => Math.round(c / 4) * 4);
    // 遠山兩層，受光的那一側亮一階
    for (const [i, p, amp, off, v] of [[1, 0.05, 74, 2, 0.12], [0, 0.1, 50, 10, 0.26]]) { const lit = css(mix(shade(v), this.amb.rim, 0.16)), base = css(shade(v)); let last = 0; for (let q = 0; q < vw; q += 2) { const g = Math.floor(q + cx * p) >> 1 << 1, n = Math.abs(noise1(g / 90, i + 3) - 0.5) * 2 * amp + noise1(g / 15, i + 8) * amp * 0.2 + noise1(g / 5, i + 12) * 3, y = H + off - n | 0; x.fillStyle = base; x.fillRect(q, y, 2, vh - y); x.fillStyle = lit; x.fillRect(q, y, 2, y < last ? 5 : 2); last = y; } }
    const kind = b.scenery ?? "forest", lights = dk > 0.4; if (kind === "none") return;
    for (const [k, p, off, v] of [[0, 0.18, 12, 0.36], [1, 0.32, 16, 0.58], [2, 0.5, 22, 0.8]]) {
      const c = shade(v), t = this.silhouette(kind, k, c, lights, vh), y = H + off - t.height + 30 | 0; let X = -(((cx * p | 0) % t.width) + t.width) % t.width; for (; X < vw; X += t.width) x.drawImage(t, X, y); x.fillStyle = css(c); x.fillRect(0, y + t.height - 1, vw, vh);
      if (k < 2) { const m = css(mix(B, this.amb.rim, 0.25)); x.fillStyle = m; for (const [o, h, a] of [[-6, 16, 0.3], [2, 8, 0.36]]) { x.globalAlpha = a * (1 - deep); x.fillRect(0, H + off + o - 14 | 0, vw, h); } x.globalAlpha = 1; } // 林間的薄霧
      if (k === 1 && this.sun && !lights && kind !== "city") { x.fillStyle = css(this.amb.rim); x.globalAlpha = 0.07 + dusk * 0.05; for (let i = 0; i < 5; i++) { const X0 = ((i * 137 - cx * 0.25) % (vw + 200) + vw + 200) % (vw + 200) - 60, w = 14 + i * 7 % 23; for (let y = 0; y < H + 20; y += 4) x.fillRect(X0 - y * 0.42 | 0, y, w, 4); } x.globalAlpha = 1; } // 光柱
    }
  }
  horizon(W, cx, cy) { const g = W.cells.surf[clamp((cx + this.vw / 2) / CELL | 0, 0, W.cells.w - 1)] * CELL - cy; return clamp(this.vh * 0.66 + (g - this.vh * 0.72) * 0.35, this.vh * 0.2, this.vh * 1.25); }
  // 剪影長條：768 寬，之後一直重複貼。k 越大越近
  silhouette(kind, k, col, lights, vh) {
    const key = `${kind}${k}${col}${+lights}${vh}`; let t = this.scene.get(key); if (t) return t; if (this.scene.size > 40) this.scene.clear(); const W = 768, H = Math.ceil(vh * 1.45), G = H - 24; t = canvas(W, H); const x = t.getContext("2d"), h = (i, n) => hash(i * 31 + k * 977, n + kind.length * 13) % 1000 / 1000, nz = (X, f, q) => { const a = X % W / W; return noise1(X / f, q) * (1 - a) + noise1((X - W) / f, q) * a; }, B = (X, Y, w, q) => { X = Math.round(((X % W) + W) % W); w = Math.max(1, Math.round(w)); x.fillRect(X, Math.round(Y), w, Math.round(q)); if (X + w > W) x.fillRect(X - W, Math.round(Y), w, Math.round(q)); }, S = [0.6, 1, 1.7][k];
    const clump = (X, Y, w, q, id) => { for (let r = 0; r < q; r++) { const u = r / q, half = w / 2 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2 * (u < 0.5 ? 1 : 0.55))) + (hash(id * 7 + r, k) % 5 - 2); if (half > 0) B(X - half, Y + r, half * 2, 1); } for (let e = 0; e < w / 5; e++) B(X - w / 2 + hash(id, e) % (w | 0 || 1), Y + q - 2, 1, 1 + hash(e, id) % 5); };
    x.fillStyle = css(col); for (let X = 0; X < W; X++) { B(X, G - nz(X, 40, k + 60) * 9 * S, 1, 60); if (hash(X, k + 5) % 3 === 0) B(X, G - nz(X, 40, k + 60) * 9 * S - 1 - hash(X, 3) % (2 + k * 2), 1, 5); }
    if (kind === "forest") {
      const n = [30, 17, 8][k]; for (let i = 0; i < n; i++) { const X = (i + h(i, 1) * 0.85) / n * W, w = (3 + h(i, 2) * 3) * S, lean = (h(i, 3) - 0.5) * 0.08; for (let y = -10; y < G + 8; y++) { const f = y > G - 14 * S ? (y - G + 14 * S) / 14 * 1.6 : 0; B(X + (y - G) * lean - f * 2, y, w + f * 4, 1); } for (let e = 0; e < 3; e++) { const y = G * (0.2 + h(i, e + 5) * 0.4), dir = h(i, e + 9) > 0.5 ? 1 : -1; for (let c = 0; c < 14 * S; c++) B(X + (dir > 0 ? w : 0) + dir * c + (y - G) * lean, y - c * 0.6, 1, Math.max(1, (2 - c / 9) * S)); if (h(i, e + 12) > 0.4) clump(X + dir * 14 * S, y - 14 * S, 24 * S, 9 * S, i * 9 + e); } }
      for (let X = 0; X < W; X++) { const q = H * [0.3, 0.24, 0.14][k] * (0.5 + nz(X, 60, k + 70)) + nz(X, 11, k + 80) * 16 * S + hash(X >> 1, k) % 4; B(X, 0, 1, q); if (hash(X, k + 44) % 23 === 0) B(X, 0, 1, q + 8 + hash(X, 8) % 26); }
    } else if (kind === "peaks") { const n = [40, 24, 12][k]; for (let i = 0; i < n; i++) { const X = (i + h(i, 1) * 0.8) / n * W, T = (38 + h(i, 2) * 40) * S; B(X - S, G - 8, 2 * S, 14); for (let q = 0; q < T; q++) { const seg = q % (9 * S) / (9 * S), w = (q / T * 0.62 + seg * 0.2 + 0.03) * T * 0.5; B(X - w, G - T + q, w * 2, 1); } } }
    else if (kind === "city") { const n = [30, 19, 9][k]; for (let i = 0; i < n; i++) { const X = i / n * W + h(i, 1) * 8, w = (16 + h(i, 3) * 20) * S, q = (44 + h(i, 4) * 70) * (k ? 0.8 + k * 0.12 : 1.25); x.fillStyle = css(col); B(X, G - q, w, q + 20); if (h(i, 5) > 0.45) { B(X + w * 0.25, G - q - 9 * S, 1 + k, 9 * S); B(X + w * 0.25 - 3 * S, G - q - 6 * S, 7 * S, 1); } if (h(i, 6) > 0.4) { B(X + w * 0.55, G - q - 7 * S, 7 * S, 5 * S); B(X + w * 0.58, G - q - 2 * S, 1, 3 * S); B(X + w * 0.55 + 6 * S, G - q - 2 * S, 1, 3 * S); } for (let a = 3; a < w - 4; a += 5 + k) for (let c = 6; c < q - 6; c += 8 + k) { const v = hash(i * 99 + a, c + k) % 100; if (lights && v < 20) { x.fillStyle = v < 15 ? ["#a86a3a", "#e09a4a", "#ffc46a"][k] : ["#2c6f7a", "#3aa0a8", "#5ad8d0"][k]; B(X + a, G - q + c, 2, 3); x.fillStyle = css(col); } } if (lights && k === 1 && h(i, 7) > 0.72) { x.fillStyle = h(i, 8) > 0.5 ? "#ff4f8b" : "#3fe0d0"; B(X + 3, G - q + 12, 3, 22); x.fillStyle = css(col); } } for (let i = 0; i < 5 && k === 2; i++) { const a = h(i, 40) * W; for (let c = 0; c < 120; c++) B(a + c, G - 70 + Math.sin(c / 120 * 3.14) * 12 - i * 5, 1, 1); } }
    else if (kind === "dunes") { for (let X = 0; X < W; X++) B(X, G - nz(X, 90, k + 20) * 46 * S, 1, 90); for (let i = 0; i < 7; i++) { const X = h(i, 1) * W, T = (16 + h(i, 2) * 14) * S, y = G - nz(X | 0, 90, k + 20) * 46 * S; B(X, y - T, 3 * S, T + 4); B(X - 6 * S, y - T * 0.6, 6 * S, 2 * S); B(X - 6 * S, y - T * 0.9, 2 * S, T * 0.4); B(X + 3 * S, y - T * 0.45, 6 * S, 2 * S); B(X + 7 * S, y - T * 0.75, 2 * S, T * 0.4); } }
    else if (kind === "candy") { for (let i = 0; i < [22, 14, 7][k]; i++) { const X = h(i, 1) * W, T = (40 + h(i, 2) * 50) * S; B(X, G - T, 2 * S, T + 6); clump(X + S, G - T - 12 * S, 34 * S, 20 * S, i); if (h(i, 3) > 0.5) clump(X + 14 * S, G - T * 0.6, 20 * S, 10 * S, i + 50); } }
    else if (kind === "ruins") { for (let i = 0; i < [26, 15, 7][k]; i++) { const X = h(i, 1) * W, w = (8 + h(i, 3) * 26) * S, T = (24 + h(i, 4) * 70) * S; B(X, G - T, w, T + 8); for (let e = 0; e < 5; e++) { x.clearRect(((X + h(i, e + 9) * w) | 0) % W, G - T * h(i, e + 20) | 0, 5 * S, 4 * S); } B(X + w * 0.2, G - T - (10 + h(i, 8) * 22) * S, w * 0.6, (4 + h(i, 5) * 9) * S); } }
    else if (kind === "reef") for (let i = 0; i < [30, 18, 9][k]; i++) { const X = h(i, 1) * W, T = (26 + h(i, 2) * 46) * S; for (let e = 0; e < 5; e++) { const o = (h(i, e + 3) - 0.5) * 1.1; for (let c = 0; c < T * (0.6 + h(i, e + 9) * 0.4); c++) B(X + o * c + Math.sin(c / 6 + e) * 1.5, G - c, 2 * S, 1); } }
    this.scene.set(key, t); return t;
  }
  // 畫面最下面的河：把整個世界倒映過來。鏡頭往地底走就退下去
  river(W, cx, cy) {
    if (W.dim.noRiver || W.dim.id === "buffer" || W.dim.id === "void404" || W.biomeAt(cx + this.vw / 2).sea) return; const { x, vw, vh } = this, g = W.cells.surf[clamp((cx + vw / 2) / CELL | 0, 0, W.cells.w - 1)] * CELL - cy, full = Math.round(vh * 0.2), hgt = Math.round(full * clamp((g - vh * 0.42) / (vh * 0.16), 0, 1) * clamp((vh * 1.05 - g) / (vh * 0.12), 0, 1)); if (hgt < 6) return; const y0 = vh - hgt, t = this.t, m = this.mir, q = m.getContext("2d"); q.globalCompositeOperation = "source-over"; q.drawImage(this.lo, 0, 0);
    x.fillStyle = css(mix(mix(this.skyA, this.skyB, 0.4), SHADOW, 0.72)); x.fillRect(0, y0, vw, hgt); const src = Math.min(y0, g + 4 | 0); x.globalAlpha = 0.62; for (let k = 0; k < hgt; k++) { const o = Math.round(Math.sin(t * 1.7 + k * 0.62) * (0.6 + k / 9)); x.drawImage(m, 0, src - 1 - k * 1.9 | 0, vw, 1, o, y0 + k, vw, 1); } x.globalAlpha = 1;
    x.fillStyle = css(mix(this.skyB, this.amb.rim, 0.5)); for (let i = 0; i < 46; i++) { const h = hash(i, 21), Y = y0 + 2 + (h >> 8) % Math.max(1, hgt - 3), w = 4 + h % 22, X = (((h % 1999) - cx * 1.12 + Math.sin(t + i) * 5) % (vw + 40) + vw + 40) % (vw + 40) - 20; if (Math.sin(t * 1.6 + i * 2.1) > 0.1) x.fillRect(X | 0, Y, w, 1); }
    x.fillStyle = "#0c0a18"; const ox = Math.floor(cx * 1.12); for (let X = 0; X < vw; X++) { const u = X + ox, e = noise1(u / 24, 91) * 5 + 2 | 0; x.fillRect(X, y0 - e, 1, e + 1); const h = hash(u, 31); if (h % 3 === 0) x.fillRect(X, y0 - e - 2 - h % 8, 1, 9); if (h % 47 === 0) { x.fillRect(X, y0 - e - 20, 1, 20); x.fillRect(X - 1, y0 - e - 22, 3, 5); } }
  }
  // 空氣裡的東西：白天花粉、晚上螢火蟲、火山灰、雜訊
  motes(W, cx, cy) { const { x, vw, vh, t } = this, d = W.dim, { dk, deep } = this.amb, c = d.id === "void404" ? "#ff5fc8" : deep > 0.4 ? "#6fe3ff" : dk > 0.5 ? "#e6ff7a" : d.id === "buffer" ? "#bff6f2" : css(this.amb.rim); x.fillStyle = c; for (let i = 0; i < 34; i++) { const h = hash(i, 61), b = Math.sin(t * (0.8 + i % 5 * 0.3) + i); if (b < (dk > 0.5 ? 0.1 : -0.2)) continue; const X = (((h % 3001) + Math.sin(t * 0.3 + i) * 26 - cx * 0.9) % vw + vw) % vw, Y = (((h >> 11) + Math.cos(t * 0.24 + i * 2) * 18 - cy * 0.9 - t * 3) % vh + vh) % vh; x.fillRect(X | 0, Y | 0, 1 + (i % 6 === 0), 1); } }
  // 水面倒影：把水面上方的畫面翻過來，一列一列左右晃
  reflect(W, cx, cy, ox, oy) {
    const S = this.surfs?.filter(s => s[2] >= 24).sort((a, b) => b[2] - a[2]).slice(0, 5); if (!S?.length) return; const m = this.mir, q = m.getContext("2d"), t = this.t, X0 = Math.min(...S.map(s => s[0])) - 6, Y0 = Math.min(...S.map(s => s[1])), BW = Math.max(...S.map(s => s[0] + s[2])) + 6 - X0, BH = Math.max(...S.map(s => s[1])) + 58 - Y0; // 只處理有水面的那一塊
    q.save(); q.globalCompositeOperation = "source-over"; q.beginPath(); q.rect(X0, Y0, BW, BH); q.clip(); q.clearRect(X0, Y0, BW, BH); q.imageSmoothingEnabled = false;
    for (const [x0, y0, w] of S) { const X = x0 + ox, Y = y0 + oy, deep = Math.min(56, Y, this.vh - Y); for (let k = 0; k < deep; k += 2) { const o = Math.round(Math.sin(t * 2.2 + k * 0.45 + y0) * (1 + k / 16)) * (k % 4 ? 1 : 2) >> 1; q.drawImage(this.lo, X, Y - k - 2, w, 2, x0 + o, y0 + k, w, 2); } }
    q.globalCompositeOperation = "destination-in"; q.drawImage(this.water_, 0, 0); q.restore(); const x = this.x, sx = Math.max(0, X0), sy = Math.max(0, Y0), sw = Math.min(m.width - sx, BW), sh = Math.min(m.height - sy, BH); x.globalAlpha = 0.5; if (sw > 0 && sh > 0) x.drawImage(m, sx, sy, sw, sh, sx + ox, sy + oy, sw, sh); x.globalAlpha = 1;
  }
  cellsPass(W, cx, cy) {
    const C = W.cells, w = C.w, { b32, f32, w32, pal, dim_, lit, kind, edge } = this, M = this.db.M, st = M.state, blk = M.block, S = this.vw + 2, X0 = Math.floor(cx / CELL), Y0 = Math.floor(cy / CELL), nx = Math.ceil(S / CELL), ny = Math.ceil((this.vh + 2) / CELL), T = this.t * 9 | 0, upY = -(Math.sign(W.g.y) || 0), upX = upY ? 0 : -(Math.sign(W.g.x) || 0), lamp = M.light, lights = [], scan = (this.n = (this.n ?? 0) + 1) % 5 === 0;
    b32.fill(0); f32.fill(0); w32.fill(0); const surfs = this.surfs = [], mirror = (i, j, n) => { const a = i * CELL, y = j * CELL, w = n * CELL; for (const q of surfs) if (Math.abs(q[1] - y) < 14 && a < q[0] + q[2] && q[0] < a + w) return; surfs.push([a, y, w]); }, U = upY * w + upX, waterId = this.db.matId.water; const H = (this.vh + 2) - 1, wv = this.t * 2;
    for (let j = 0; j < ny; j++) { const y = Y0 + j; if (y < 0 || y >= C.h) continue; const o0 = j * CELL * S; if (j * CELL > H - 1) break; let run = 0, gap = 0;
      for (let i = 0; i < nx; i++) { const x = X0 + i; if (x < 0 || x >= w || i * CELL + 1 >= S) continue; const q = y * w + x, m = C.m[q], o = o0 + i * CELL; let buf = b32, col, top = 0; const s = st[m];
        if (m === waterId && upY < 0 && st[C.m[q + U]] !== 1 && C.m[q + U] !== m) { run += gap + 1; gap = 0; } else if (run && gap < 9 && (m === waterId || C.m[q - U] === waterId)) gap++; else { if (run > 9) mirror(i - gap - run, j, run); run = gap = 0; }
        if (s === 0 || s === 3 || s === 4 || this.alpha[m] < 250) { const g = C.bg[q]; if (g) { const v = g & 127, bright = g & 128, k = kind[v] === 2 && ((y & 3) === 0 || ((x + (y & 4 ? 4 : 0)) & 7) === 0) ? 3 : 0, bc = (bright ? lit : dim_)[v * 4 + k]; b32[o] = b32[o + 1] = b32[o + S] = b32[o + S + 1] = bc; if (scan && bright && lamp[v] && !((x + y * 3) % 7)) lights.push(x * CELL, y * CELL, lamp[v], v); } if (s === 0) continue; }
        const K = kind[m]; let k = 0;
        if (s === 3) { const a = st[C.m[q + U]]; k = lamp[m] ? (hash(x >> 2, y >> 2) + (this.t * 2 | 0)) & 1 : st[C.m[q + U * 6]] === 3 || y < 7 ? 2 : st[C.m[q + U * 3]] === 3 ? 1 : 0; if (a === 0 || a === 4) top = edge[m]; const f = this.film[m]; f32[o] = f32[o + 1] = f32[o + S] = f32[o + S + 1] = f; if (m === waterId) w32[o] = w32[o + 1] = w32[o + S] = w32[o + S + 1] = 0xffffffff; }
        else if (s === 4) { buf = f32; k = lamp[m] ? (hash(x, y) + T) & 3 : 0; }
        else { // 離表面越遠越暗，一共四階；洞壁和邊緣留一道亮邊
          const a = C.m[q + U], B = blk[m], out = n => { const c = C.m[n] ?? 0; return B ? !blk[c] : st[c] !== 1; };
          if (edge[m] && (B ? !blk[a] : a !== m && st[a] !== 1)) top = edge[m];
          if (K === 1) k = ((x >> 2) + (y >> 2)) & 1 ? 0 : 2; else if (K === 3) k = hash(x + T, y) & 3; else if (!lamp[m]) { k = out(q + U) || out(q + 1) || out(q - 1) || out(q - U) ? 0 : out(q + U * 3) || out(q + 2) || out(q - 2) ? 1 : this.clear ? (m === this.db.matId.stone ? 0 : 2) : out(q + U * 7) ? 2 : 3; if (K === 2 && ((y & 3) === 0 || ((x + (y & 4 ? 4 : 0)) & 7) === 0)) k = Math.min(3, k + 1); }
          if (this.alpha[m] < 250) buf = f32; }
        col = pal[m * 4 + k]; buf[o] = buf[o + 1] = buf[o + S] = buf[o + S + 1] = col;
        if (top) { if (upY < 0) buf[o] = buf[o + 1] = top; else if (upY > 0) buf[o + S] = buf[o + S + 1] = top; else if (upX < 0) buf[o] = buf[o + S] = top; else buf[o + 1] = buf[o + S + 1] = top; }
        if (scan && lamp[m] && !((x + y * 3) % 5)) lights.push(x * CELL, y * CELL, lamp[m], m);
      } if (run > 9) mirror(nx - gap - run, j, run); }
    if (scan) { const seen = new Set(), L = []; for (let i = 0; i < lights.length; i += 4) { const k = (lights[i] / 26 | 0) * 9999 + (lights[i + 1] / 26 | 0); if (!seen.has(k)) { seen.add(k); L.push(lights[i], lights[i + 1], lights[i + 2], lights[i + 3]); } } this.lights = L; }
    this.bx.putImageData(this.bi, 0, 0); this.fx_.putImageData(this.fi, 0, 0); if (surfs.some(s => s[2] >= 24)) this.wx.putImageData(this.wi, 0, 0);
  }
  entity(W, e, cx, cy, ui) {
    const { x } = this, sp = e.sp, F = sp.sprite.frames, an = sp.sprite.anim, v = Math.hypot(e.vx, e.vy), t = this.t, obj = sp.kind === "object";
    e.animT = (e.animT ?? e.uid) + (obj ? (sp.id === "fan" ? 16 : 5) : e.asleep ? 1 : v > 8 ? 4 + v / 14 : 2.2) / 60; const wk = sp.sprite.walk, go = wk && !e.st.frozen && !e.asleep && v > 7 && !e.held, fr = go ? `w${Math.floor((e.stepT = (e.stepT ?? 0) + v / 60 / (sp.box.w * 0.16)) % wk.length)}` : F.length > 1 && !e.st.frozen ? (e.animT * 1.6 | 0) % F.length : 0, pose = e.asleep ? null : e.pose, glad = !obj && !pose && !e.asleep && ((e.gladT ?? 0) > t || e.mood > 92), shut = e.asleep || (!obj && (t * 1.1 + e.uid * 0.37) % 3.2 < 0.12), s = sprite(sp, pose ? 0 : fr, e.hue, shut ? 1 : glad ? 2 : 0, pose, this.amb), b = sp.box;
    let sx = 1 + e.squash * 0.55, sy = 1 - e.squash * 0.7, dy = 0, rot = e.rot;
    if (an === "float" && !e.asleep) dy = Math.sin(t * 2.2 + e.uid) * 1.6; else if (an === "sway") rot += Math.sin(t * 6 + e.uid) * 0.06; else if (an === "flicker") sx *= 1 + Math.sin(t * 17) * 0.03;
    else if (e.grounded && v > 8 && F.length < 2 && !obj && !wk) { dy = -Math.abs(Math.sin(e.animT * 1.9)) * 1.8; } else if (!obj && an !== "none") dy = Math.sin(t * (e.asleep ? 1.4 : 2.6) + e.uid) > 0.4 ? 1 : 0;
    if (sp.move.type === "roll") { if (e.grounded || Math.abs(e.vx) + Math.abs(e.vy) > 20) e.rollA = (e.rollA ?? 0) + (e.dx ? e.vy : e.vx) / 60 / Math.max(4, e.h / 2); rot += e.rollA ?? 0; } // 滾動：走多遠就轉多少
    if (e.spin) rot += t * 7; if (e.st.charged) dy += (Math.random() - 0.5) * 1.4; if (e.st.possessed) rot += Math.sin(t * 3) * 0.3;
    const px = Math.round(e.x - cx), py = Math.round(e.y - cy); x.save(); x.translate(px, py); if (rot) x.rotate(Math.abs(rot) < 0.02 ? 0 : rot); x.translate(0, dy + (e.h / 2) * (1 - sy)); x.scale((e.face < 0 ? -1 : 1) * sx * e.scale, sy * e.scale);
    if (e.grounded && v > 26 && Math.random() < 0.06 && e.floor) this.cell(e.floor, e.x - e.face * e.hw * 0.6, e.y + e.dy * e.hh, 1); // 腳邊的小碎屑
    if (sp.sprite.palette.G && this.amb.dk + this.amb.deep > 0.3) { x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.16; x.drawImage(this.tint(sp.sprite.palette.G), -20, -20, 40, 40); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; }
    if (sp.body.phase) x.globalAlpha = 0.9; x.drawImage(s, -(b.x + b.w / 2) - 1, -(b.y + b.h / 2) - 1); if (e.white > 0) { x.globalCompositeOperation = "lighter"; for (let i = 0; i < 3; i++) x.drawImage(s, -(b.x + b.w / 2) - 1, -(b.y + b.h / 2) - 1); x.globalCompositeOperation = "source-over"; } x.globalAlpha = 1; x.restore();
    if (e.st.frozen && !sp.boss) { x.fillStyle = "rgba(169,224,238,.55)"; x.fillRect(px - e.w / 2 - 2 | 0, py - e.h / 2 - 2 | 0, e.w + 4 | 0, e.h + 4 | 0); x.fillStyle = "#e6fbff"; x.fillRect(px - e.w / 2 | 0, py - e.h / 2 | 0, 3, 1); x.fillRect(px - e.w / 2 | 0, py - e.h / 2 | 0, 1, 4); }
    if (Math.random() < 0.05) { const h = e.y - e.h / 2; if (e.asleep) { if (Math.random() < 0.35) this.fx("zzz", e.x + e.w / 3, h); } else if (e.st.burning) this.fx("smoke", e.x, h); else if (e.st.charged) this.fx("zap", e.x + (Math.random() - 0.5) * e.w, h); else if (e.st.viral) this.fx("star", e.x + (Math.random() - 0.5) * e.w, h); else if (e.st.wet) this.fx("sweat", e.x + (Math.random() - 0.5) * e.w, e.y); else if (e.shiny) this.fx("star", e.x + (Math.random() - 0.5) * e.w, e.y); }
    if (this.boxes) { x.strokeStyle = e.grounded ? "#8fd05e" : "#e8579a"; x.strokeRect(px - e.hw + 0.5, py - e.hh + 0.5, e.hw * 2 - 1, e.hh * 2 - 1); }
  }
  particles(dt, W, cx, cy) {
    const { x } = this; this.fxs = this.fxs.filter(p => (p.t += dt) < p.life); for (const p of this.fxs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.97; x.globalAlpha = Math.min(1, (p.life - p.t) * 3); x.drawImage(p.a, Math.round(p.x - cx - p.a.width / 2 + Math.sin(p.t * 6 + p.life * 9) * 1.4), Math.round(p.y - cy - p.a.height / 2)); } x.globalAlpha = 1;
    this.bits = this.bits.filter(p => (p.t -= dt) > 0); for (const p of this.bits) { p.vx += W.g.x * 300 * dt; p.vy += W.g.y * 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; x.fillStyle = p.c; x.fillRect(p.x - cx | 0, p.y - cy | 0, 2, 2); }
  }
  light(W, L, cx, cy) {
    const deep = W.dim.layers ? clamp(((cy + this.vh / 2) / CELL - W.cells.surf[clamp((cx + this.vw / 2) / CELL | 0, 0, W.cells.w - 1)] - 30) / 120, 0, 1) * 0.5 : 0; // 越深越暗
    const { x } = this, D = Math.max(W.dark * 0.45, deep * 1.05), warm = this.warm, g = this.glow, lamps = L.filter(e => e.sp.tags.includes("lamp") || e.st.burning);
    if (D > 0.02) {
      const s = this.shade, q = s.getContext("2d"); q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, s.width, s.height); q.fillStyle = `rgba(16,12,44,${Math.round(D * 16) / 16})`; q.fillRect(0, 0, s.width, s.height); q.globalCompositeOperation = "destination-out"; q.imageSmoothingEnabled = false;
      const hole = (px, py, r) => q.drawImage(g, (px - cx - r) / 4 | 0, (py - cy - r) / 4 | 0, r / 2 | 0, r / 2 | 0);
      for (let i = 0; i < this.lights.length; i += 4) hole(this.lights[i], this.lights[i + 1], 24 + this.lights[i + 2] * 18); for (const e of lamps) hole(e.x, e.y, Math.max(66, e.w)); if (W.cursor) hole(W.cursor.x, W.cursor.y, 32);
      x.imageSmoothingEnabled = false; x.drawImage(s, 0, 0, s.width * 4, s.height * 4);
    }
    // 彩色的光：水晶是青的、招牌是粉的、火是橘的
    x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.07 + D * (this.amb.deep > 0.4 ? 0.2 : 0.4); for (let i = 0, n = 0; i < this.lights.length && n < 60; i += 4, n++) { const r = 20 + this.lights[i + 2] * 16; x.drawImage(this.tint(this.db.mats[this.lights[i + 3]].colors[0]), this.lights[i] - cx - r | 0, this.lights[i + 1] - cy - r | 0, r * 2, r * 2); }
    x.globalAlpha = 0.1 + D * 0.42; for (const e of lamps) { const r = Math.max(52, e.w * 0.9) | 0; x.drawImage(this.tint(e.sp.boss ? e.sp.sprite.palette.G : e.sp.elements[0] === "fire" || e.st.burning ? "#ff8a3c" : "#5ad0e0"), e.x - cx - r | 0, e.y - cy - r | 0, r * 2, r * 2); } x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  }
  mark(e) { // 選到的格靈：老師用紅筆圈起來
    const c = this.c, k = this.k, x = this.sx(e.x), y = this.sy(e.y), rx = (e.w / 2 + 6) * k, ry = (e.h / 2 + 6) * k; c.strokeStyle = "#d6362b"; c.lineWidth = Math.max(2, this.dpr * 2.4); c.lineCap = "round"; c.beginPath(); c.ellipse(x, y, rx, ry, -0.12, -0.7, Math.PI * 2 - 0.5); c.stroke(); c.beginPath(); c.ellipse(x + k, y - k, rx * 1.03, ry * 0.97, 0.06, -1.1, -0.2); c.stroke();
  }
  tags_(L) { // 修改器用：頭上顯示現在在做什麼
    const c = this.c, f = Math.round(13 * this.dpr); c.font = `${f}px GewaiPixel, sans-serif`; c.textAlign = "center"; c.textBaseline = "top";
    for (const e of L) { if (e.sp.kind === "object") continue; const t = `${e.asleep ? "sleep" : e.act?.do ?? "-"} ${e.hunger | 0}/${e.energy | 0}/${e.mood | 0}`, w = c.measureText(t).width + 8, x = this.sx(e.x), y = this.sy(e.y + e.hh + 3); c.fillStyle = "#17231dd0"; c.fillRect(x - w / 2, y, w, f + 4); c.fillStyle = "#ffd772"; c.fillText(t, x, y + 2); }
  }
  talk(dt, L) { // 對話：一小條深色底，字一個一個冒出來
    const c = this.c, f = this.fontPx, q = Math.round(f * 1.08), on = new Set(L), pad = Math.round(f * 0.5), line = Math.max(1, Math.round(this.dpr)); this.bubbles = this.bubbles.filter(b => (b.t += dt) < b.life && !b.e.dead).slice(-4); c.font = `${f}px GewaiPixel, "PingFang TC", "Microsoft JhengHei", sans-serif`; c.textAlign = "left"; c.textBaseline = "middle"; const used = [];
    for (const b of this.bubbles) { if (!on.has(b.e) || this.aimAt?.hold) continue; /* 瞄準的時候不要擋住 */ const n = Math.min(b.text.length, 14), rows = Math.ceil(b.text.length / n), L2 = Array.from({ length: rows }, (_, i) => b.text.slice(i * n, i * n + n).join("")), w = Math.max(...L2.map(t => c.measureText(t).width)) + pad * 2, h = rows * q * 1.15 + pad, x = Math.round(clamp(this.sx(b.e.x) - w / 2, 6, Math.max(6, this.el.width - w - 6))); let y = Math.round(clamp(this.sy(b.e.y - b.e.hh - 8) - h, 6, this.el.height - h - 6)); for (const u of used) if (x < u[0] + u[2] && u[0] < x + w && y < u[1] + u[3] && u[1] < y + h) y = Math.max(6, u[1] - h - line * 3); used.push([x, y, w, h]); const shown = Math.floor(b.t * 26), tx = Math.round(clamp(this.sx(b.e.x), x + 8, x + w - 8));
      c.globalAlpha = Math.min(1, (b.life - b.t) * 5) * 0.86; c.fillStyle = "#0c0918"; c.fillRect(x, y, w, h); c.fillRect(tx - line * 2, y + h, line * 4, line * 2); c.fillRect(tx - line, y + h + line * 2, line * 2, line * 2); c.globalAlpha = Math.min(1, (b.life - b.t) * 5); c.fillStyle = "#fbeed2"; let k = 0; L2.forEach((t, i) => { c.fillText(t.slice(0, Math.max(0, shown - k)), x + pad, y + pad / 2 + (i + 0.54) * q * 1.15); k += t.length; }); c.globalAlpha = 1; }
  }
}
// 小地圖：整個維度縮成一條
export function minimap(W, el, colors, fog) {
  const w = el.width = 1024, h = el.height = Math.round(1024 * W.cells.h / W.cells.w * 1.0) || 80, x = el.getContext("2d"), im = x.createImageData(w, h), d = new Uint32Array(im.data.buffer), C = W.cells, fx = C.w / w, fy = C.h / h, px = CELL;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (fog && !fog.at((i + 0.5) * fx * px, (j + 0.5) * fy * px)) { d[j * w + i] = 0xff261822; continue; } const q = (j * fy | 0) * C.w + (i * fx | 0), m = C.m[q]; d[j * w + i] = m ? colors[m] : C.bg[q] ? (C.bg[q] & 128 ? colors[C.bg[q] & 127] : 0xff3a2c2a) : 0; } x.putImageData(im, 0, 0);
}
