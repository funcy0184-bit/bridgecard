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
    // 純色：每種材質只有四階，越靠裡面越暗。沒有雜點、沒有網點
    db.mats.forEach((m, i) => {
      const liquid = m.state === "liquid", two = m.pattern === "checker" || m.animated || m.id === "dust" || m.id === "candy" || m.id === "paper", c = rgb(m.colors[0]), a = m.id === "water" ? 255 : m.state === "gas" || liquid ? 255 : Math.max(235, Math.round((m.alpha ?? 1) * 255)); this.alpha[i] = m.id === "glass" ? 249 : a;
      for (let k = 0; k < 4; k++) { const q = rgb(m.colors[k % m.colors.length]), v = two || m.light ? q : mix(c, SHADOW, [0, 0.2, 0.4, 0.58][k]); this.pal[i * 4 + k] = pack(v, a); this.dim_[i * 4 + k] = pack(mix(c, [20, 17, 40], 0.86)); this.lit[i * 4 + k] = pack(m.light ? q : mix(c, SHADOW, 0.3 + (k === 3 ? 0.14 : 0))); }
      if (liquid) this.film[i] = pack(c, m.id === "water" ? 70 : 120); this.edge[i] = m.edge ? pack(mix(rgb(m.edge), [255, 240, 200], 0.12)) : 0; this.glowC[i] = m.light ? 1 : 0;
    });
    this.kind = Uint8Array.from(db.mats, m => m.pattern === "checker" ? 1 : m.id === "brick" ? 2 : m.animated ? 3 : m.id === "metal" ? 4 : 0);
    this.fxArt = Object.fromEntries(Object.entries(FX_ART).map(([k, [p, r]]) => [k, draw(r, p)]));
    this.glow = this.lamp(48, [0, 0, 0]); this.tints = new Map(); this.scene = new Map();
  }
  // 光圈：只有兩階、邊緣是硬的
  lamp(r, c) { const k = canvas(r * 2, r * 2), x = k.getContext("2d"), im = x.createImageData(r * 2, r * 2); for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) { const d = Math.hypot((i >> 1) * 2 + 1 - r, (j >> 1) * 2 + 1 - r) / r; if (d < 1) im.data.set([...c, d < 0.62 ? 255 : 120], (j * r * 2 + i) * 4); } x.putImageData(im, 0, 0); return k; }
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
    this.t += dt; const { x, vw, vh } = this, cx = Math.floor(cam.x), cy = Math.floor(cam.y); this.cx = cx; this.cy = cy; W.view.x = cam.x; W.view.y = cam.y; W.view.w = vw - 2; W.view.h = vh - 2;
    x.imageSmoothingEnabled = false; this.sky(W, cx, cy); this.cellsPass(W, cx, cy);
    const ox = -(cx % CELL + CELL) % CELL, oy = -(cy % CELL + CELL) % CELL; this.ox = ox; this.oy = oy;
    x.drawImage(this.back, ox, oy); this.reflect(W, cx, cy, ox, oy);
    const L = W.ents.filter(e => e.x > cx - 40 && e.x < cx + vw + 40 && e.y > cy - 40 && e.y < cy + vh + 40).sort((a, b) => (a.sp.kind === "object" ? 0 : 1) - (b.sp.kind === "object" ? 0 : 1) || a.uid - b.uid);
    for (const e of L) this.entity(W, e, cx, cy, ui);
    x.drawImage(this.fore, ox, oy);
    this.particles(dt, W, cx, cy); this.sky_(W, cx, cy); this.light(W, L, cx, cy); if (ui.fog) this.mist(ui.fog, cx, cy);
    if (ui.brush) { const r = ui.brush.r * CELL, bx = Math.floor(ui.brush.x / CELL) * CELL - cx, by = Math.floor(ui.brush.y / CELL) * CELL - cy; x.strokeStyle = "#fff"; x.globalAlpha = 0.85; x.setLineDash([2, 2]); x.strokeRect(bx - r + 0.5, by - r + 0.5, r * 2 + 1, r * 2 + 1); x.setLineDash([]); x.globalAlpha = 1; }
    if (ui.ghost) { const s = sprite(ui.ghost.sp); x.globalAlpha = 0.6; x.drawImage(s, Math.round(ui.ghost.x - cx - s.width / 2), Math.round(ui.ghost.y - cy - s.height / 2)); x.globalAlpha = 1; }
    // 放大
    const c = this.c, k = this.k; c.imageSmoothingEnabled = false; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.lo, -Math.round((cam.x - cx) * k), -Math.round((cam.y - cy) * k), Math.round(vw * k), Math.round(vh * k));
    this.sx = p => (p - cam.x) * k; this.sy = p => (p - cam.y) * k;
    if (ui.picked && !ui.picked.dead) this.mark(ui.picked); this.talk(dt, ui.fog ? L.filter(e => ui.fog.at(e.x, e.y)) : L); if (ui.hint && !ui.hint.dead) this.point(ui.hint); if (ui.boss && !ui.boss.dead) this.rage(ui.boss); if (this.labels) this.tags_(L);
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
    for (let j = 0; j < h; j++) { const fy = ((oy + j) * Q + 2) / T - 0.5, y0 = Math.floor(fy), v = fy - y0; for (let i = 0; i < w; i++) { const fx = ((ox + i) * Q + 2) / T - 0.5, x0 = Math.floor(fx), u = fx - x0, s = (F.tile(x0, y0) * (1 - u) + F.tile(x0 + 1, y0) * u) * (1 - v) + (F.tile(x0, y0 + 1) * (1 - u) + F.tile(x0 + 1, y0 + 1) * u) * v; if (s >= 0.98) { D[j * w + i] = 0; continue; } const n = noise1((ox + i) / 7 + Math.floor((oy + j) / 3) * 5.3, 9), k = s + (n - 0.5) * 0.2; D[j * w + i] = k > 0.66 ? 0 : k > 0.36 ? 0xff8a6a5a : n > 0.6 ? 0xff5e443a : 0xff4c362e; } }
    this.mx.putImageData(this.mi, 0, 0); this.x.drawImage(this.mc, ox * Q - cx, oy * Q - cy, w * Q, h * Q);
  }
  point(e) { // 新手提示：紅筆箭頭。目標在畫面外就貼著邊指方向
    const c = this.c, k = this.k, W = this.el.width, H = this.el.height, m = 60 * this.dpr, tx = this.sx(e.x), ty = this.sy(e.y - e.hh - 8), out = tx < 0 || tx > W || ty < 0 || ty > H, x = clamp(tx, m, W - m), y = clamp(ty, m * 2, H - m * 2.6), a = out ? Math.atan2(ty - y, tx - x) : Math.PI / 2, b = Math.sin(this.t * 5) * 5 * this.dpr, s = 9 * this.dpr; void k;
    c.save(); c.translate(x, y); c.rotate(a - Math.PI / 2); c.translate(0, b - s); for (const [col, w] of [["#f7f9f4", 9], ["#d6362b", 4]]) { c.strokeStyle = col; c.lineWidth = w * this.dpr; c.beginPath(); c.moveTo(0, -s * 3); c.lineTo(0, -s * 0.3); c.moveTo(-s, -s); c.lineTo(0, 0); c.lineTo(s, -s); c.stroke(); } c.restore();
  }
  rage(e) { const c = this.c, d = this.dpr, w = 120 * d, x = this.sx(e.x) - w / 2, y = this.sy(e.y - e.hh) - 26 * d; c.fillStyle = "#17231d"; c.fillRect(x - 2 * d, y - 2 * d, w + 4 * d, 14 * d); c.fillStyle = "#f7f9f4"; c.fillRect(x, y, w, 10 * d); c.fillStyle = "#d6362b"; c.fillRect(x, y, w * e.rage / 100, 10 * d); }
  // ---- 天空：分色帶加網點 ----
  sky(W, cx, cy) {
    const { x, vw, vh } = this, d = W.dim, u = W.clock % 480 / 480, dk = d.night === "cycle" ? clamp(W.dark / 0.46, 0, 1) : 0, dusk = d.night === "cycle" ? Math.max(0, 1 - Math.abs(u - 0.58) / 0.1, 1 - Math.abs(u - 0.96) / 0.06) : 0, flip = d.flip, key = `${d.id}${(dk * 40 | 0)}${dusk * 24 | 0}${vh}`;
    if (key !== this.skyKey) {
      this.skyKey = key; const m = i => mix(mix(rgb(d.sky.day[i]), rgb(d.sky.dusk[i]), clamp(dusk, 0, 1)), rgb(d.sky.night[i]), dk * (1 - dusk * 0.6)), A = m(flip ? 1 : 0), B = m(flip ? 0 : 1), t = canvas(4, vh), q = t.getContext("2d"), im = q.createImageData(4, vh); this.skyA = A; this.skyB = B;
      for (let j = 0; j < vh; j++) { const u = clamp(j / vh * 1.6, 0, 1), s = Math.floor(u * u * 8) / 7, c = mix(A, B, Math.min(1, s)); for (let i = 0; i < 4; i++) im.data.set([...c, 255], (j * 4 + i) * 4); } q.putImageData(im, 0, 0); this.skyPat = x.createPattern(t, "repeat-x");
    }
    x.fillStyle = this.skyPat; x.fillRect(0, 0, vw, vh);
    const stars = d.night === "always" || d.id === "void404" ? 1 : dk; if (stars > 0.2) for (let i = 0; i < 70; i++) { const h = hash(i, 5), sx = ((h % 4096) - cx * 0.05) % vw, sy = (h >> 12) % (vh * 0.75); if (Math.sin(this.t * 1.3 + i) > -0.6) { x.fillStyle = i % 5 ? "#dfe6ff" : "#ffe9b8"; x.fillRect((sx + vw) % vw | 0, flip ? vh - sy : sy, 1 + (i % 9 === 0), 1 + (i % 9 === 0)); } } x.globalAlpha = 1;
    if (d.night === "cycle" || d.night === "always") { const moon = d.night === "always" || dk > 0.5, a = moon ? 0.35 : u / 0.6, sx = vw * (0.12 + a * 0.76) - cx * 0.01 % 20 | 0, sy = vh * (moon ? 0.24 : 0.46 - Math.sin(a * 3.1) * 0.2) | 0, R = moon ? 13 : 20; x.fillStyle = css(mix(this.skyB, moon ? [220, 230, 255] : [255, 220, 150], 0.35)); for (let j = -R - 7; j <= R + 7; j++) { const w = Math.sqrt((R + 7) ** 2 - j * j) | 0; x.fillRect(sx - w, sy + j, w * 2, 1); } x.fillStyle = moon ? "#fbf3d0" : "#fff4cf"; for (let j = -R; j <= R; j++) { const w = Math.sqrt(R * R - j * j) | 0; x.fillRect(sx - w, sy + j, w * 2, 1); } if (moon) { x.fillStyle = "#e3d8ac"; for (const [i, j, w, h] of [[-5, -4, 4, 3], [2, 2, 5, 3], [-3, 5, 3, 2]]) x.fillRect(sx + i, sy + j, w, h); } }
    if (d.night === "cycle" && !flip) { x.fillStyle = css(mix([255, 255, 255], this.skyA, 0.25 + dk * 0.55)); for (let i = 0; i < 6; i++) { const q = hash(i, 77), w = 34 + q % 40, sx = ((q % 997) + this.t * (2 + i % 3) - cx * (0.04 + i % 3 * 0.02)) % (vw + 160), px = ((sx + vw + 160) % (vw + 160)) - 80 | 0, py = vh * 0.08 + (q >> 9) % (vh * 0.3) | 0; x.fillRect(px, py, w, 5); x.fillRect(px + 6, py - 5, w * 0.55, 5); x.fillRect(px + w * 0.3, py - 9, w * 0.3, 4); x.fillRect(px - 7, py + 4, w + 16, 3); } }
    // 遠景：山、剪影、薄霧一層一層疊。越遠越接近天空的顏色
    const b = W.biomeAt(cx + vw / 2), want = b.ridge.map(rgb), prev = this.ridge ??= want; this.ridge = prev.map((c, i) => mix(c, want[i], 0.03)); const wh = W.ph, horizon = W.cells.surf[clamp((cx + vw / 2) / CELL | 0, 0, W.cells.w - 1)] * CELL, night = d.night === "always" ? 0.35 : dk * 0.72, base = vh * 0.66 + clamp((horizon - cy - vh * 0.66) * 0.3, -vh * 0.4, vh * 0.7), hazeC = mix(this.skyB, [255, 236, 200], d.night === "cycle" ? 0.12 : 0), tone = (i, u) => { let c = mix(mix(this.ridge[i], this.skyB, u), rgb(d.sky.night[0]), night); dusk > 0 && d.night === "cycle" ? c = mix(c, rgb(d.sky.dusk[0]), Math.min(1, dusk) * (0.75 - u * 0.5)) : 0; return c.map(v => Math.round(v / 6) * 6); };
    for (const [i, p, amp, off, u] of [[1, 0.06, 92, -34, 0.62], [0, 0.14, 66, -8, 0.4]]) { x.fillStyle = css(tone(i, u)); for (let s = 0; s < vw; s += 4) { const q = (Math.floor(s + cx * p) >> 2) * 4, n = Math.abs(noise1(q / 74, i + 3) - 0.5) * 2 * amp + noise1(q / 22, i + 8) * amp * 0.18, y = (base + off - n | 0) & ~1; x.fillRect(s, y, 4, vh - y); } }
    const kind = b.scenery ?? "forest"; if (kind !== "none") for (const [k, p, off, u] of [[0, 0.24, 6, 0.3], [1, 0.4, 26, 0.12]]) {
      x.globalAlpha = 0.5; x.fillStyle = css(mix(hazeC, rgb(d.sky.night[1]), night)); x.fillRect(0, (base + off - 22) | 0, vw, 14); x.globalAlpha = 1; const t = this.silhouette(kind, k, tone(0, u).map(v => v * (k ? 0.62 : 0.78)), dk > 0.4 || d.night === "always"), y = base + off - t.height + 26 | 0; let sx = -(((cx * p | 0) % t.width) + t.width) % t.width; for (; sx < vw; sx += t.width) x.drawImage(t, sx, y); x.fillStyle = css(tone(0, u).map(v => v * (k ? 0.62 : 0.78))); x.fillRect(0, y + t.height, vw, vh);
    }
  }
  // 剪影：先畫一張 640 寬的長條，之後一直重複貼
  silhouette(kind, k, col, lights) {
    const key = `${kind}${k}${col.map(v => v >> 3)}${+lights}`; let t = this.scene.get(key); if (t) return t; if (this.scene.size > 60) this.scene.clear(); const W = 640, H = 150; t = canvas(W, H); const x = t.getContext("2d"), G = H - 8, h = (i, n) => hash(i * 31 + k * 977, n + kind.length * 13) % 1000 / 1000, box = (X, Y, w, q) => { X = Math.round(X / 2) * 2; Y = Math.round(Y / 2) * 2; x.fillRect(X, Y, w, q); if (X + w > W) x.fillRect(X - W, Y, w, q); }; x.fillStyle = css(col);
    for (let i = 0; i < W; i += 4) box(i, G - noise1(i % W / 26 * (W / 26 % 1 ? 1 : 1), k + 60) * 10 * Math.min(1, i / 40, (W - i) / 40), 4, 30);
    const n = { forest: k ? 13 : 24, city: 17, peaks: 26, dunes: 9, candy: 14, ruins: 15, reef: 24 }[kind] ?? 0;
    for (let i = 0; i < n; i++) {
      const X = (i + h(i, 1) * 0.8) / n * W, s = (k ? 1.25 : 0.85) * (0.7 + h(i, 2) * 0.7), T = 78 * s;
      if (kind === "forest") { const w0 = k ? 6 : 4, H2 = T * (k ? 1.05 : 0.8); box(X, G - H2 * 0.7, w0, H2); for (let q = 0; q < 4; q++) { const w = (k ? 20 : 12) * s * (0.55 + h(i, q + 9) * 0.6), o = (h(i, q + 20) - 0.5) * 14; for (let c = 0; c < 10; c += 2) { const e = c < 2 || c > 7 ? 4 : c < 4 || c > 5 ? 2 : 0; box(X + o - w / 2 + e, G - H2 * (0.68 + q * 0.11) + c, w - e * 2, 2); } } if (k && h(i, 30) > 0.4) box(X + w0, G - H2 * 0.4, 8, 2); }
      else if (kind === "peaks") for (let q = 0; q < T; q += 4) { const w = (q % 16) * 0.9 + q * 0.26; box(X - w, G - T + q, w * 2 + 2, 4); }
      else if (kind === "city") { const w = 20 + h(i, 3) * 26, q = T * (0.7 + h(i, 4) * 0.7); box(X, G - q, w, q + 8); if (h(i, 5) > 0.5) box(X + w / 3, G - q - 8, 2, 8); else box(X + 4, G - q - 6, 8, 6); if (lights) { x.fillStyle = "#ffcf6b"; for (let a = 4; a < w - 4; a += 6) for (let c = 6; c < q - 4; c += 10) if (hash(i * 99 + a, c) % 5 === 0) box(X + a, G - q + c, 2, 4); x.fillStyle = css(col); } }
      else if (kind === "dunes") { for (let q = 0; q < 34 * s; q += 2) { const w = q * 2.6; box(X - w * 0.7, G - 34 * s + q, w, 2); } if (h(i, 6) > 0.4) { box(X + 20, G - 34, 4, 38); box(X + 12, G - 26, 8, 4); box(X + 12, G - 32, 4, 8); } }
      else if (kind === "candy") { box(X, G - T, 4, T + 8); const R = 12 * s; for (let q = -R; q < R; q += 2) { const w = Math.sqrt(R * R - q * q); box(X + 2 - w, G - T + q, w * 2, 2); } }
      else if (kind === "ruins") { const w = 12 + h(i, 3) * 26; box(X, G - T * h(i, 7), w, T); box(X + w * 0.2, G - T * 1.3 - h(i, 8) * 20, w * 0.7, 10 + h(i, 9) * 14); }
      else if (kind === "reef") for (let q = 0; q < 5; q++) { const e = (h(i, q) - 0.5) * 26 * s; for (let c = 0; c < T * 0.7; c += 4) box(X + e * c / (T * 0.7) + (c >> 3 & 1) * 2, G - c, 4, 4); }
    }
    this.scene.set(key, t); return t;
  }
  // 水面倒影：把水面上方的畫面翻過來，一列一列左右晃
  reflect(W, cx, cy, ox, oy) {
    const S = this.surfs; if (!S?.length) return; const m = this.mir, q = m.getContext("2d"), t = this.t; q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, m.width, m.height); q.imageSmoothingEnabled = false;
    for (const [x0, y0, w] of S) { const X = x0 + ox, Y = y0 + oy, deep = Math.min(56, Y, this.vh - Y); for (let k = 0; k < deep; k += 2) { const o = Math.round(Math.sin(t * 2.2 + k * 0.45 + y0) * (1 + k / 16)) * (k % 4 ? 1 : 2) >> 1; q.drawImage(this.lo, X, Y - k - 2, w, 2, x0 + o, y0 + k, w, 2); } }
    q.globalCompositeOperation = "destination-in"; q.drawImage(this.water_, 0, 0); const x = this.x; x.globalAlpha = 0.5; x.drawImage(m, ox, oy); x.globalAlpha = 1;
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
          if (K === 1) k = ((x >> 2) + (y >> 2)) & 1 ? 0 : 2; else if (K === 3) k = hash(x + T, y) & 3; else if (!lamp[m]) { k = out(q + U) || out(q + 1) || out(q - 1) || out(q - U) ? 0 : out(q + U * 3) || out(q + 2) || out(q - 2) ? 1 : out(q + U * 7) ? 2 : 3; if (K === 2 && ((y & 3) === 0 || ((x + (y & 4 ? 4 : 0)) & 7) === 0)) k = Math.min(3, k + 1); }
          if (this.alpha[m] < 250) buf = f32; }
        col = pal[m * 4 + k]; buf[o] = buf[o + 1] = buf[o + S] = buf[o + S + 1] = col;
        if (top) { if (upY < 0) buf[o] = buf[o + 1] = top; else if (upY > 0) buf[o + S] = buf[o + S + 1] = top; else if (upX < 0) buf[o] = buf[o + S] = top; else buf[o + 1] = buf[o + S + 1] = top; }
        if (scan && lamp[m] && !((x + y * 3) % 5)) lights.push(x * CELL, y * CELL, lamp[m], m);
      } if (run > 9) mirror(nx - gap - run, j, run); }
    if (scan) { const seen = new Set(), L = []; for (let i = 0; i < lights.length; i += 4) { const k = (lights[i] / 26 | 0) * 9999 + (lights[i + 1] / 26 | 0); if (!seen.has(k)) { seen.add(k); L.push(lights[i], lights[i + 1], lights[i + 2], lights[i + 3]); } } this.lights = L; }
    this.bx.putImageData(this.bi, 0, 0); this.fx_.putImageData(this.fi, 0, 0); if (surfs.length) this.wx.putImageData(this.wi, 0, 0);
  }
  entity(W, e, cx, cy, ui) {
    const { x } = this, sp = e.sp, F = sp.sprite.frames, an = sp.sprite.anim, v = Math.hypot(e.vx, e.vy), t = this.t, obj = sp.kind === "object";
    e.animT = (e.animT ?? e.uid) + (obj ? (sp.id === "fan" ? 16 : 5) : e.asleep ? 1 : v > 8 ? 4 + v / 14 : 2.2) / 60; const fr = F.length > 1 && !e.st.frozen ? (e.animT | 0) % F.length : 0, pose = e.asleep ? null : e.pose, glad = !obj && !pose && !e.asleep && ((e.gladT ?? 0) > t || e.mood > 92), shut = e.asleep || (!obj && (t * 1.1 + e.uid * 0.37) % 3.2 < 0.12), s = sprite(sp, pose ? 0 : fr, e.hue, shut ? 1 : glad ? 2 : 0, pose), b = sp.box;
    let sx = 1 + e.squash * 0.55, sy = 1 - e.squash * 0.7, dy = 0, rot = e.rot;
    if (an === "float" && !e.asleep) dy = Math.sin(t * 2.2 + e.uid) * 1.6; else if (an === "sway") rot += Math.sin(t * 6 + e.uid) * 0.06; else if (an === "flicker") sx *= 1 + Math.sin(t * 17) * 0.03;
    else if (e.grounded && v > 8 && F.length < 2 && !obj) { dy = -Math.abs(Math.sin(e.animT * 1.9)) * 1.8; } else if (!obj && an !== "none") dy = Math.sin(t * (e.asleep ? 1.4 : 2.6) + e.uid) > 0.4 ? 1 : 0;
    if (sp.move.type === "roll") { if (e.grounded || Math.abs(e.vx) + Math.abs(e.vy) > 20) e.rollA = (e.rollA ?? 0) + (e.dx ? e.vy : e.vx) / 60 / Math.max(4, e.h / 2); rot += e.rollA ?? 0; } // 滾動：走多遠就轉多少
    if (e.spin) rot += t * 7; if (e.st.charged) dy += (Math.random() - 0.5) * 1.4; if (e.st.possessed) rot += Math.sin(t * 3) * 0.3;
    const px = Math.round(e.x - cx), py = Math.round(e.y - cy); x.save(); x.translate(px, py); if (rot) x.rotate(Math.abs(rot) < 0.02 ? 0 : rot); x.translate(0, dy + (e.h / 2) * (1 - sy)); x.scale((e.face < 0 ? -1 : 1) * sx * e.scale, sy * e.scale);
    if (e.grounded && v > 26 && Math.random() < 0.06 && e.floor) this.cell(e.floor, e.x - e.face * e.hw * 0.6, e.y + e.dy * e.hh, 1); // 腳邊的小碎屑
    if (sp.body.phase) x.globalAlpha = 0.82; x.drawImage(s, -(b.x + b.w / 2) - 1, -(b.y + b.h / 2) - 1); x.globalAlpha = 1; x.restore();
    if (e.st.frozen) { x.fillStyle = "rgba(169,224,238,.55)"; x.fillRect(px - e.w / 2 - 2 | 0, py - e.h / 2 - 2 | 0, e.w + 4 | 0, e.h + 4 | 0); x.fillStyle = "#e6fbff"; x.fillRect(px - e.w / 2 | 0, py - e.h / 2 | 0, 3, 1); x.fillRect(px - e.w / 2 | 0, py - e.h / 2 | 0, 1, 4); }
    if (Math.random() < 0.05) { const h = e.y - e.h / 2; if (e.asleep) { if (Math.random() < 0.35) this.fx("zzz", e.x + e.w / 3, h); } else if (e.st.burning) this.fx("smoke", e.x, h); else if (e.st.charged) this.fx("zap", e.x + (Math.random() - 0.5) * e.w, h); else if (e.st.viral) this.fx("star", e.x + (Math.random() - 0.5) * e.w, h); else if (e.st.wet) this.fx("sweat", e.x + (Math.random() - 0.5) * e.w, e.y); else if (e.shiny) this.fx("star", e.x + (Math.random() - 0.5) * e.w, e.y); }
    if (this.boxes) { x.strokeStyle = e.grounded ? "#8fd05e" : "#e8579a"; x.strokeRect(px - e.hw + 0.5, py - e.hh + 0.5, e.hw * 2 - 1, e.hh * 2 - 1); }
  }
  particles(dt, W, cx, cy) {
    const { x } = this; this.fxs = this.fxs.filter(p => (p.t += dt) < p.life); for (const p of this.fxs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.97; x.globalAlpha = Math.min(1, (p.life - p.t) * 3); x.drawImage(p.a, Math.round(p.x - cx - p.a.width / 2 + Math.sin(p.t * 6 + p.life * 9) * 1.4), Math.round(p.y - cy - p.a.height / 2)); } x.globalAlpha = 1;
    this.bits = this.bits.filter(p => (p.t -= dt) > 0); for (const p of this.bits) { p.vx += W.g.x * 300 * dt; p.vy += W.g.y * 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; x.fillStyle = p.c; x.fillRect(p.x - cx | 0, p.y - cy | 0, 2, 2); }
  }
  light(W, L, cx, cy) {
    const deep = W.dim.layers ? clamp(((cy + this.vh / 2) / CELL - W.cells.surf[clamp((cx + this.vw / 2) / CELL | 0, 0, W.cells.w - 1)] - 30) / 120, 0, 1) * 0.5 : 0; // 越深越暗
    const { x } = this, D = Math.max(W.dark, deep), warm = this.warm, g = this.glow, lamps = L.filter(e => e.sp.tags.includes("lamp") || e.st.burning);
    if (D > 0.02) {
      const s = this.shade, q = s.getContext("2d"); q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, s.width, s.height); q.fillStyle = `rgba(16,12,44,${Math.round(D * 16) / 16})`; q.fillRect(0, 0, s.width, s.height); q.globalCompositeOperation = "destination-out"; q.imageSmoothingEnabled = false;
      const hole = (px, py, r) => q.drawImage(g, (px - cx - r) / 4 | 0, (py - cy - r) / 4 | 0, r / 2 | 0, r / 2 | 0);
      for (let i = 0; i < this.lights.length; i += 4) hole(this.lights[i], this.lights[i + 1], 24 + this.lights[i + 2] * 18); for (const e of lamps) hole(e.x, e.y, 66); if (W.cursor) hole(W.cursor.x, W.cursor.y, 32);
      x.imageSmoothingEnabled = false; x.drawImage(s, 0, 0, s.width * 4, s.height * 4);
    }
    // 彩色的光：水晶是青的、招牌是粉的、火是橘的
    x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.05 + D * 0.26; for (let i = 0, n = 0; i < this.lights.length && n < 60; i += 4, n++) { const r = 20 + this.lights[i + 2] * 16; x.drawImage(this.tint(this.db.mats[this.lights[i + 3]].colors[0]), this.lights[i] - cx - r | 0, this.lights[i + 1] - cy - r | 0, r * 2, r * 2); }
    x.globalAlpha = 0.08 + D * 0.3; for (const e of lamps) x.drawImage(this.tint(e.sp.elements[0] === "fire" || e.st.burning ? "#ff8a3c" : "#5ad0e0"), e.x - cx - 52 | 0, e.y - cy - 52 | 0, 104, 104); x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  }
  mark(e) { // 選到的格靈：老師用紅筆圈起來
    const c = this.c, k = this.k, x = this.sx(e.x), y = this.sy(e.y), rx = (e.w / 2 + 6) * k, ry = (e.h / 2 + 6) * k; c.strokeStyle = "#d6362b"; c.lineWidth = Math.max(2, this.dpr * 2.4); c.lineCap = "round"; c.beginPath(); c.ellipse(x, y, rx, ry, -0.12, -0.7, Math.PI * 2 - 0.5); c.stroke(); c.beginPath(); c.ellipse(x + k, y - k, rx * 1.03, ry * 0.97, 0.06, -1.1, -0.2); c.stroke();
  }
  tags_(L) { // 修改器用：頭上顯示現在在做什麼
    const c = this.c, f = Math.round(13 * this.dpr); c.font = `${f}px GewaiPixel, sans-serif`; c.textAlign = "center"; c.textBaseline = "top";
    for (const e of L) { if (e.sp.kind === "object") continue; const t = `${e.asleep ? "sleep" : e.act?.do ?? "-"} ${e.hunger | 0}/${e.energy | 0}/${e.mood | 0}`, w = c.measureText(t).width + 8, x = this.sx(e.x), y = this.sy(e.y + e.hh + 3); c.fillStyle = "#17231dd0"; c.fillRect(x - w / 2, y, w, f + 4); c.fillStyle = "#ffd772"; c.fillText(t, x, y + 2); }
  }
  talk(dt, L) { // 對話：一字一格，寫在稿紙上
    const c = this.c, f = this.fontPx, q = Math.round(f * 1.36), on = new Set(L); this.bubbles = this.bubbles.filter(b => (b.t += dt) < b.life && !b.e.dead); c.font = `${f}px GewaiPixel, "PingFang TC", "Microsoft JhengHei", sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; const line = Math.max(1, Math.round(this.dpr));
    for (const b of this.bubbles) { if (!on.has(b.e)) continue; const n = Math.min(b.text.length, 9), rows = Math.ceil(b.text.length / n), w = q * n, h = q * rows, x = Math.round(clamp(this.sx(b.e.x) - w / 2, 6, Math.max(6, this.el.width - w - 6))), y = Math.round(clamp(this.sy(b.e.y - b.e.hh - 7) - h, 6, this.el.height - h - 6)), shown = Math.floor(b.t * 26); c.globalAlpha = Math.min(1, (b.life - b.t) * 5);
      c.fillStyle = "rgba(20,24,30,.28)"; c.fillRect(x + line * 3, y + line * 4, w, h); c.fillStyle = "#f7f9f4"; c.fillRect(x, y, w, h); c.strokeStyle = "#7fc3a0"; c.lineWidth = line; c.beginPath(); for (let i = 1; i < n; i++) { c.moveTo(x + i * q, y); c.lineTo(x + i * q, y + h); } for (let j = 1; j < rows; j++) { c.moveTo(x, y + j * q); c.lineTo(x + w, y + j * q); } c.stroke(); c.strokeStyle = "#2f8259"; c.lineWidth = line * 2; c.strokeRect(x, y, w, h);
      const tx = Math.round(clamp(this.sx(b.e.x), x + q / 2, x + w - q / 2)); c.fillStyle = "#2f8259"; c.fillRect(tx - line * 2, y + h, line * 4, line * 6); c.fillStyle = "#17231d"; b.text.forEach((ch, i) => { if (i <= shown) c.fillText(ch, x + (i % n + 0.5) * q, y + ((i / n | 0) + 0.54) * q); }); c.globalAlpha = 1; }
  }
}
// 小地圖：整個維度縮成一條
export function minimap(W, el, colors, fog) {
  const w = el.width = 1024, h = el.height = Math.round(1024 * W.cells.h / W.cells.w * 1.0) || 80, x = el.getContext("2d"), im = x.createImageData(w, h), d = new Uint32Array(im.data.buffer), C = W.cells, fx = C.w / w, fy = C.h / h, px = CELL;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (fog && !fog.at((i + 0.5) * fx * px, (j + 0.5) * fy * px)) { d[j * w + i] = 0xff4c362e; continue; } const q = (j * fy | 0) * C.w + (i * fx | 0), m = C.m[q]; d[j * w + i] = m ? colors[m] : C.bg[q] ? (C.bg[q] & 128 ? colors[C.bg[q] & 127] : 0xff3a2c2a) : 0; } x.putImageData(im, 0, 0);
}
