// 背景：五層視差。全部程式畫的，沒有外部圖片。
import { rng, clamp } from "./ctx.js";
import { canvas, paint, BAYER, mix, gearTex, hex } from "./art.js";
import * as L from "./level.js";

// 直向漸層＋網點
function sky(w, h) {
  const stops = [[0, "#0d1024"], [.3, "#1a2550"], [.55, "#3b3570"], [.74, "#7a4478"], [.88, "#c05a5a"], [1, "#ef8a4c"]].map(([t, c]) => [t, hex(c)]);
  const c = canvas(w, h), g = c.getContext("2d"), im = g.createImageData(w, h), mx = w * .62, my = h * .36, R = h * .23;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let t = y / h; const n = 26, q = (Math.floor(t * n + BAYER[(y & 3) * 4 + (x & 3)])) / n; t = clamp(q, 0, 1);
    let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
    const [a, A] = stops[i], [b, B] = stops[i + 1], k = clamp((t - a) / (b - a), 0, 1);
    let col = A.map((v, j) => v + (B[j] - v) * k);
    const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy); // 齒輪月亮
    const ang = Math.atan2(dy, dx) / (Math.PI * 2) * 22, tooth = ((ang % 1) + 1) % 1 < .5 ? R * 1.1 : R;
    if (d < tooth) { const m = d > R * .9 ? .5 : d > R * .82 ? .24 : clamp(.62 - (dx + dy) / R * .22 + (BAYER[(y & 3) * 4 + (x & 3)] - .5) * .25, .2, .85), M = [255, 226, 190]; col = col.map((v, j) => v + (M[j] - v) * m); }
    else if (d < R * 2) { const m = Math.pow(1 - (d - R) / R, 2) * .28 * (BAYER[(y & 3) * 4 + (x & 3)] > .35 ? 1 : .6); col = col.map((v, j) => v + ([255, 180, 150][j] - v) * m); }
    const p = (y * w + x) * 4; im.data[p] = col[0]; im.data[p + 1] = col[1]; im.data[p + 2] = col[2]; im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}
function spire(g, x, base, w, h, col, lit, r) { // 尖塔
  g.fillStyle = col; g.fillRect(x, base - h, w, h);
  for (let i = 0; i < w * 1.7; i++) { const k = i / (w * 1.7), ww = Math.max(1, w * (1 - k)); g.fillRect(x + (w - ww) / 2 | 0, base - h - i, Math.ceil(ww), 1); }
  g.fillRect(x - 2, base - h, w + 4, 3); g.fillRect(x - 1, base - h * .6 | 0, w + 2, 2);
  g.fillStyle = lit;
  for (let y = base - h + 8; y < base - 10; y += 11) if (r() < .5) { const n = w > 14 ? 2 : 1; for (let k = 0; k < n; k++) { const wx = x + (w / (n + 1)) * (k + 1) - 1 | 0; g.fillRect(wx, y, 2, 4); g.fillRect(wx, y - 1, 1, 1); } }
}
function far(w, h) {
  const c = canvas(w, h), g = c.getContext("2d"), r = rng(11);
  for (let x = -20; x < w; x += 14 + r() * 30) { const ww = 10 + r() * 22 | 0; spire(g, x | 0, h, ww, h * (.18 + r() * .3) | 0, r() < .5 ? "#332f66" : "#3d3570", "#ff9d5c", r); }
  // 大教堂
  for (const cx of [w * .22, w * .74]) { spire(g, cx - 52 | 0, h, 26, h * .62 | 0, "#2a2a5c", "#ffb46b", r); spire(g, cx + 26 | 0, h, 26, h * .62 | 0, "#2a2a5c", "#ffb46b", r); g.fillStyle = "#2a2a5c"; g.fillRect(cx - 40 | 0, h * .55 | 0, 80, h); g.fillStyle = "#ff8a4a"; for (let a = 0; a < 6.3; a += .5) g.fillRect(cx + Math.cos(a) * 9 | 0, h * .64 + Math.sin(a) * 9 | 0, 2, 2); g.fillRect(cx - 2 | 0, h * .64 - 2 | 0, 4, 4); }
  return c;
}
function works(w, h) { // 工廠、煙囪、管線
  const c = canvas(w, h), g = c.getContext("2d"), r = rng(29), A = "#232752", B = "#1c2146";
  c.stacks = [];
  for (let x = -30; x < w; x += 60 + r() * 60) {
    const bw = 50 + r() * 70 | 0, bh = h * (.2 + r() * .2) | 0, y = h - bh; x |= 0;
    g.fillStyle = A; g.fillRect(x, y, bw, bh);
    for (let i = 0; i < bw; i += 14) for (let k = 0; k < 8; k++) g.fillRect(x + i, y - k, 14 - k * 1.7 | 0, 1); // 鋸齒屋頂
    g.fillStyle = B; for (let i = 6; i < bh; i += 12) g.fillRect(x, y + i, bw, 1);
    g.fillStyle = "#ff8240"; for (let i = 6; i < bw - 6; i += 10) if (r() < .45) g.fillRect(x + i, y + 14 + (r() * 3 | 0) * 14, 4, 6);
    if (r() < .8) { const sx = x + bw * r() | 0, sh = h * (.3 + r() * .28) | 0, sw = 9 + r() * 6 | 0; g.fillStyle = B; g.fillRect(sx, y - sh + bh * .3 | 0, sw, sh); g.fillStyle = "#39407a"; g.fillRect(sx, y - sh + bh * .3 | 0, 2, sh); g.fillStyle = "#e0573a"; g.fillRect(sx - 1, y - sh + bh * .3 | 0, sw + 2, 3); c.stacks.push([sx + sw / 2, y - sh + bh * .3]); }
  }
  g.fillStyle = "#1a1e42"; for (const y of [h * .66, h * .8]) { g.fillRect(0, y | 0, w, 5); g.fillStyle = "#363d78"; g.fillRect(0, y | 0, w, 1); g.fillStyle = "#1a1e42"; for (let x = 0; x < w; x += 46) g.fillRect(x, (y | 0) - 2, 4, 9); }
  return c;
}
function hall(w, h) { // 鑄造廠室內的哥德大拱
  const D = "#121731", E = "#1d2548", F = "#2c3866", c = canvas(w, h), g = c.getContext("2d"), r = rng(5), bay = 250, floor = h;
  g.fillStyle = D; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w + bay; x += bay) {
    const cx = x + bay / 2, half = 92, spring = h * .46;
    // 挖出拱形開口，看得到後面
    g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000";
    for (let dx = -half; dx <= half; dx++) { const a = Math.abs(dx) + half, y = spring - Math.sqrt(Math.max(0, 4 * half * half - a * a)) * .86; g.fillRect(cx + dx | 0, y | 0, 1, floor); }
    g.globalCompositeOperation = "source-over";
    for (let k = 0; k < 3; k++) { g.fillStyle = [F, E, "#3a4a80"][k]; for (let dx = -half; dx <= half; dx++) { const a = Math.abs(dx) + half, y = spring - Math.sqrt(Math.max(0, 4 * half * half - a * a)) * .86; g.fillRect(cx + dx | 0, (y | 0) + [-5, -9, 0][k], 1, [4, 2, 1][k]); } g.fillRect(cx - half - [6, 10, 0][k] | 0, spring | 0, [4, 2, 1][k], floor); g.fillRect(cx + half + [2, 8, 0][k] | 0, spring | 0, [4, 2, 1][k], floor); }
    // 窗格
    g.fillStyle = "#151b38"; g.fillRect(cx - 2 | 0, spring - half * 1.4 | 0, 4, floor); g.fillRect(cx - half | 0, spring | 0, half * 2, 3); for (const dx of [-half / 2, half / 2]) g.fillRect(cx + dx - 1 | 0, spring - 30 | 0, 2, floor);
    // 柱身溝槽、柱頭
    g.fillStyle = E; for (let i = 0; i < 4; i++) g.fillRect(x - 20 + i * 11 | 0, spring | 0, 2, floor);
    g.fillStyle = F; g.fillRect(x - 27 | 0, spring - 6 | 0, 56, 3); g.fillRect(x - 23 | 0, spring | 0, 48, 2);
    // 破旗
    if (r() < .8) { const bx = x - 11 | 0, by = spring + 16 | 0, bl = 60 + r() * 40 | 0; g.fillStyle = "#4d1c3c"; g.fillRect(bx, by, 22, bl); g.fillStyle = "#6e2544"; g.fillRect(bx, by, 3, bl); g.fillRect(bx + 8, by + 14, 6, 14); g.fillRect(bx + 4, by + 18, 14, 4); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 22; i++) { const cut = r() * 16 | 0; g.fillRect(bx + i, by + bl - cut, 1, cut); } g.globalCompositeOperation = "source-over"; }
  }
  g.fillStyle = E; g.fillRect(0, h * .1 | 0, w, 4); g.fillRect(0, h * .1 + 12 | 0, w, 2);
  for (let x = 0; x < w; x += 24) { g.fillRect(x, h * .1 | 0, 2, 13); }
  return c;
}
export class Background {
  constructor() {
    this.sky = sky(420, 236); this.far = far(1500, 420); this.works = works(1800, 430); this.hall = hall(2700, 900);
    this.gears = [[54, 14, ["#1a2046", "#262f60", "#39457f"]], [84, 20, ["#161b3c", "#212a56", "#323e72"]], [34, 10, ["#202757", "#2e3a70", "#47569a"]]].map(a => gearTex(...a));
    this.gearAt = [[150, 90, 1, 1], [255, 176, 0, -1.6], [620, 70, 2, 2.2], [690, 130, 0, -1.4], [980, 110, 1, .9], [1100, 200, 0, -1.4], [1370, 60, 2, 2.4], [1560, 130, 1, 1], [1680, 40, 0, -1.5], [1930, 120, 1, -.9], [2060, 210, 2, 2]];
    this.puffs = Array.from({ length: 5 }, (_, i) => paint(16 + i * 8, 16 + i * 8, ["#4a3f78", "#5c4c86"], (x, y, w) => { const d = Math.hypot(x - w / 2, y - w / 2) / (w / 2); return d < 1 && 1 - d > BAYER[(y & 3) * 4 + (x & 3)] * .8 ? (y < w / 2 ? 1 : 0) : -1; }));
  }
  // ix,iy：鏡頭左上角（美術像素）；vw,vh：可視大小
  draw(g, gl, ix, iy, vw, vh, t, detail) {
    g.imageSmoothingEnabled = false;
    g.drawImage(this.sky, 0, 0, vw, vh);
    const layer = (img, k, bottom) => { const span = Math.max(1, L.W / 2 - vw), w = img.width - vw, x = -Math.round(clamp(ix / span, 0, 1) * Math.min(w, span * k)), y = Math.round(vh - img.height + bottom - (iy + vh - L.GROUND / 2 - 60) * k); g.drawImage(img, x, y); return [x, y]; };
    layer(this.far, .1, 40);
    const [wx, wy] = layer(this.works, .22, 60);
    if (detail > 0) this.works.stacks.forEach(([sx, sy], j) => { for (let i = 0; i < 5 * detail; i++) { const k = (t * .11 + i / 5 + j * .37) % 1, im = this.puffs[Math.min(4, k * 5 | 0)], x = wx + sx + k * 34 + Math.sin(t * .7 + i + j) * 3, y = wy + sy - k * 70; if (x > -50 && x < vw) { g.globalAlpha = .75 * (1 - k); g.drawImage(im, x - im.width / 2 | 0, y - im.height / 2 | 0); } } });
    g.globalAlpha = 1;
    // 齒輪
    const k = .42, gx0 = ix * k, gy0 = (iy - (L.GROUND / 2 - 330)) * k;
    for (const [x, y, i, sp] of this.gearAt) { const fr = this.gears[i], f = ((t * sp * 2.4 * (detail > 0 ? 1 : 0) | 0) % fr.length + fr.length) % fr.length, X = x - gx0 | 0, Y = y - gy0 | 0; if (X > -100 && X < vw + 100) g.drawImage(fr[f], X - fr[0].width / 2 | 0, Y - fr[0].height / 2 | 0); }
    // 室內拱廊
    g.drawImage(this.hall, -Math.round(ix * .66) - 30, Math.round(-(iy * .8) - 30));
    // 拱底暖霧
    const hy = Math.round(L.GROUND / 2 - iy); const fog = g.createLinearGradient(0, hy - 150, 0, hy); fog.addColorStop(0, "rgba(190,80,90,0)"); fog.addColorStop(1, "rgba(214,98,74,.34)"); g.fillStyle = fog; g.fillRect(0, hy - 150, vw, 150);
  }
}
// 前景剪影：鏈條和管子，移動得比場景快
export function foreground(g, ix, vw, vh, t) {
  g.fillStyle = "#06070e";
  for (const [x, len, k] of [[180, 120, 1.35], [760, 90, 1.5], [1290, 150, 1.4], [1900, 100, 1.3], [2500, 130, 1.45]]) {
    const X = Math.round(x * 1.2 - ix * k + 60); if (X < -30 || X > vw + 30) continue;
    for (let y = 0; y < len; y += 7) { const s = Math.sin(t * .8 + x) * y * .05 | 0; if (y / 7 & 1) { g.fillRect(X + s - 3, y, 2, 8); g.fillRect(X + s + 2, y, 2, 8); g.fillRect(X + s - 2, y, 4, 2); g.fillRect(X + s - 2, y + 6, 4, 2); } else g.fillRect(X + s - 1, y, 2, 8); }
    const s = Math.sin(t * .8 + x) * len * .05 | 0; g.fillRect(X + s - 6, len, 12, 3); g.fillRect(X + s - 6, len, 3, 12); g.fillRect(X + s - 6, len + 10, 9, 3);
  }
}
// 靜態地形一次畫好
export function terrain() {
  const c = canvas(L.W / 2, L.H / 2), g = c.getContext("2d"), r = rng(77);
  const pal = ["#0b0d1a", "#141a30", "#1d2642", "#2b3859", "#3f5276", "#7f9bb5"];
  for (const [X, Y, W, H] of L.SOLIDS) {
    const x0 = X / 2, y0 = Y / 2, w = W / 2, h = H / 2, ceil = Y < 100, wall = !ceil && H > 1000, thin = H <= 80, lava = X === L.LAVA.x;
    g.drawImage(paint(w, h, pal, (x, y) => {
      let d = ceil ? h - 1 - y : wall ? (X < 100 ? w - 1 - x : x) : y; // 離可見面多深
      if (thin) d = Math.min(y, h - 1 - y, 99);
      if (d === 0) return ceil ? 2 : 5; if (d < 3) return ceil ? 3 : 4; if (d === 3) return 0;
      if (d < 11 && !wall) return (x % 40 === 0) ? 0 : (x % 40 === 4 || x % 40 === 36) && d === 7 ? 5 : d === 4 ? 3 : 2; // 鋼板鉚釘
      if (d === 11 && !wall) return 0;
      const row = y / 9 | 0, bx = (x + row % 2 * 10) % 20, by = y % 9, fade = d > 90 ? 9 : d > 60 ? 2 : d > 30 ? 1 : 0;
      let v = by === 8 || bx === 19 ? 1 : by === 0 ? 3 : ((x + row % 2 * 10) / 20 * 5 + row * 3 | 0) % 7 === 0 ? 3 : 2;
      if (fade && BAYER[(y & 3) * 4 + (x & 3)] < fade * .33) v--; if (fade > 2) v = 0;
      return Math.max(0, v - (lava && y < 8 ? 0 : 0));
    }), x0, y0);
  }
  // 平台與吊鏈
  for (const [X, Y, W, H] of L.PLATFORMS) {
    const x = X / 2, y = Y / 2, w = W / 2, h = H / 2;
    if (Y < 1190) for (const cx of [x + 5, x + w - 6]) for (let yy = 80; yy < y; yy += 5) { g.fillStyle = yy / 5 & 1 ? "#1a2340" : "#26325a"; g.fillRect(cx - (yy / 5 & 1 ? 1 : 0), yy, yy / 5 & 1 ? 3 : 1, 5); }
    g.drawImage(paint(w, h, pal, (px, py) => py === 0 ? 5 : py === 1 ? 4 : py === h - 1 ? 0 : px % 6 < 2 ? 0 : 3), x, y);
    g.fillStyle = "#2b3859"; for (let i = 6; i < w - 6; i += 16) { g.fillRect(x + i, y + h, 2, 4); g.fillRect(x + i + 1, y + h + 4, 2, 2); }
  }
  { // 熔爐檢修步道：欄杆、格柵、斜撐
    const [X, Y, W] = L.RAIL, x = X / 2, y = Y / 2, w = W / 2; g.fillStyle = "#1d2642"; g.fillRect(x, y - 21, w, 2); g.fillRect(x, y - 11, w, 1); for (let i = 4; i < w; i += 27) g.fillRect(x + i, y - 21, 2, 21); g.fillStyle = "#2b3859"; g.fillRect(x, y - 21, w, 1);
    g.fillStyle = "#141a30"; for (let i = 4; i < w - 20; i += 27) for (let k = 0; k < 13; k++) { g.fillRect(x + i + k, y + 6 + k, 2, 2); g.fillRect(x + i + 27 - k, y + 6 + k, 2, 2); }
    g.drawImage(paint(w, 6, pal, (px, py) => py === 0 ? 5 : py === 1 ? 4 : py === 5 ? 0 : px % 6 < 3 ? 0 : 3), x, y);
  }
  // 掛環
  for (const [X, Y] of L.RINGS) { const x = X / 2, y = Y / 2, top = Y > 1200 ? 640 : 80; for (let yy = top; yy < y - 5; yy += 5) { g.fillStyle = yy / 5 & 1 ? "#2a3966" : "#40558c"; g.fillRect(x - (yy / 5 & 1 ? 1 : 0), yy, yy / 5 & 1 ? 3 : 1, 5); } }
  // 燈與燈架
  for (const [X, Y] of L.LAMPS) { const x = X / 2, y = Y / 2, top = Y > 1200 ? 640 : 80; g.fillStyle = "#1a2340"; g.fillRect(x, top, 1, y - top); g.fillStyle = "#0d1020"; g.fillRect(x - 6, y - 6, 13, 3); g.fillRect(x - 4, y - 3, 9, 10); g.fillStyle = "#ffb45e"; g.fillRect(x - 2, y - 2, 5, 7); g.fillStyle = "#fff1c5"; g.fillRect(x - 1, y, 3, 4); }
  if (!L.PIT) return c;
  // 地下室後牆
  const b = canvas(430, 160), bg = b.getContext("2d"); bg.drawImage(paint(430, 160, ["#0c0f1f", "#121730", "#192040", "#222b52"], (x, y) => { const ax = (x + 20) % 86 - 43, arch = Math.hypot(ax, Math.max(0, 70 - y)) < 27 && y > 40; if (arch) return 0; if (Math.hypot(ax, Math.max(0, 70 - y)) < 30 && y > 38) return 3; const row = y / 9 | 0; return y % 9 === 8 || (x + row % 2 * 9) % 18 === 17 ? 0 : r() < .1 ? 2 : 1; }), 0, 0);
  g.globalCompositeOperation = "destination-over"; g.drawImage(b, 650, 640); g.globalCompositeOperation = "source-over";
  return c;
}
export { mix };
