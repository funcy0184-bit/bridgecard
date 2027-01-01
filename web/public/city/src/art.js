// 程式畫的模型城市：地面、房子、車、居民、演出、頭像。沒有任何圖檔，全部是平滑的向量形狀
// 一個地圖單位＝橫向 4 點。房子、樹、車先畫成貼圖（遠看一張、近看一張更細的），每格畫面再照前後順序擺上去
import { LOTS, ROADS, MID, dice } from "./layout.js";

export const W = 1120, H = 750;
const CX = 560, CY = 170, TAU = Math.PI * 2;
export const px = (x, y) => CX + (x - y) * 4, py = (x, y, z = 0) => CY + (x + y) * 2 - z;
// 地圖座標 ↔ 畫面百分比（圖釘、頭像都用這個擺）
export const place = (x, y, z = 0) => ({ left: px(x, y) / W * 100, top: py(x, y, z) / H * 100 });
export const unplace = (u, v) => { const a = (u * W - CX) / 4, b = (v * H - CY) / 2; return [(a + b) / 2, (b - a) / 2]; };
export const CENTER = { bank: place(14, 14, 60), port: place(118, 14), old: place(14, 118), night: place(119, 119) };

// ---- 基本形狀 ----
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const mixes = new Map();
const mix = (a, b, k) => { const id = a + b + k; let v = mixes.get(id); if (v) return v; const p = s => [1, 3, 5].map(i => parseInt(s.length === 4 ? s[(i + 1) / 2].repeat(2) : s.slice(i, i + 2), 16)), A = p(a), B = p(b); v = "#" + A.map((q, i) => Math.round(q + (B[i] - q) * k).toString(16).padStart(2, "0")).join(""); if (mixes.size > 6000) mixes.clear(); mixes.set(id, v); return v; };
const trio = col => [mix(col, "#ffffff", .26), mix(col, "#3a3560", .06), mix(col, "#2a2550", .3)];
let clip = null; // 畫地面貼圖時，範圍外的直接跳過
const off = (x0, y0, x1, y1) => clip && (x1 < clip[0] || x0 > clip[2] || y1 < clip[1] || y0 > clip[3]);
const dot = (c, col, x, y, w = 1, h = 1) => { if (off(x, y, x + w, y + h)) return; c.fillStyle = col; c.fillRect(x, y, w, h); };
const ball = (c, col, x, y, r, ry = r) => { if (off(x - r, y - ry, x + r, y + ry)) return; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, TAU); c.fill(); };
const line = (c, col, w, ...p) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = "round"; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
const pill = (c, col, x, y, w, h, r) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
// 多邊形；同色細邊蓋住接縫
function poly(c, col, p, seam = true) { c.fillStyle = col; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); if (seam) { c.strokeStyle = col; c.lineWidth = .25; c.stroke(); } }
function flat(c, x, y, w, d, col, z = 0) { if (off(px(x, y + d), py(x, y, z), px(x + w, y), py(x + w, y + d, z))) return; poly(c, col, [px(x, y), py(x, y, z), px(x + w, y), py(x + w, y, z), px(x + w, y + d), py(x + w, y + d, z), px(x, y + d), py(x, y + d, z)]); }
// 上窄下寬的積木；inset＝上面往內縮多少，0 就是方塊
function hip(c, x, y, w, d, inset, h, [top, left, right], z = 0) {
  const i = inset, e = z + h, up = (a, b) => [px(a, b), py(a, b, e)], dn = (a, b) => [px(a, b), py(a, b, z)], shade2 = (col, y0) => { if (h < 9) return col; const g = c.createLinearGradient(0, y0 - h, 0, y0 + 4); g.addColorStop(0, mix(col, "#ffffff", .1)); g.addColorStop(1, mix(col, "#2a2550", .16)); return g; };
  poly(c, shade2(left, py(x + w / 2, y + d, z)), [...dn(x, y + d), ...dn(x + w, y + d), ...up(x + w - i, y + d - i), ...up(x + i, y + d - i)]);
  poly(c, shade2(right, py(x + w, y + d / 2, z)), [...dn(x + w, y + d), ...dn(x + w, y), ...up(x + w - i, y + i), ...up(x + w - i, y + d - i)]);
  if (i) poly(c, mix(left, "#ffffff", .1), [...dn(x, y + d), ...up(x + i, y + d - i), ...up(x + i, y + i), ...dn(x, y)]), poly(c, right, [...dn(x + w, y), ...up(x + w - i, y + i), ...up(x + i, y + i), ...dn(x, y)]);
  flat(c, x + i, y + i, w - i * 2, d - i * 2, top, e);
  if (h > 5 && !i) line(c, mix(top, "#ffffff", .55), .5, ...up(x, y + d), ...up(x + w, y + d), ...up(x + w, y));
}
const box = (c, x, y, w, d, h, cols, z = 0) => hip(c, x, y, w, d, 0, h, cols, z);
// 牆上的一塊：side 0＝左面、1＝右面；u＝離左緣多遠，v＝離地多高
function wall(c, b, side, u, v, w, h, col) {
  const [x, y, bw, bd, z] = b, x0 = side ? px(x + bw, y + bd) : px(x, y + bd), y0 = side ? py(x + bw, y + bd, z) : py(x, y + bd, z), k = side ? -.5 : .5;
  poly(c, col, [x0 + u, y0 + u * k - v, x0 + u + w, y0 + (u + w) * k - v, x0 + u + w, y0 + (u + w) * k - v - h, x0 + u, y0 + u * k - v - h], false);
}
// 半圓筒屋頂
function barrel(c, x, y, w, d, r, col, z) {
  const N = 12, at = i => { const a = i / N * Math.PI; return [y + d / 2 - Math.cos(a) * d / 2, z + Math.sin(a) * r]; };
  for (let i = 0; i < N; i++) { const [a, e] = at(i), [b, f] = at(i + 1); poly(c, mix(col, i < N / 2 ? "#2a2550" : "#ffffff", i < N / 2 ? .1 + (N / 2 - i) * .03 : .08 + (N - i) * .045), [px(x, a), py(x, a, e), px(x + w, a), py(x + w, a, e), px(x + w, b), py(x + w, b, f), px(x, b), py(x, b, f)]); }
  const cap = []; for (let i = 0; i <= N; i++) { const [a, e] = at(i); cap.push(px(x + w, a), py(x + w, a, e)); } poly(c, mix(col, "#2a2550", .34), cap);
  for (let q = .14; q < 1; q += .143) { const p = []; for (let i = 0; i <= N; i++) { const [a, e] = at(i); p.push(px(x + w * q, a), py(x + w * q, a, e)); } line(c, mix(col, "#2a2550", .18), .35, ...p); }
}

// ---- 貼圖：需要時才畫，太久沒用到就丟掉 ----
const NIGHT = "#12103c", pool = new Map(); let serial = 0, pixels = 0, budget = 0;
// 一個東西：draw 畫白天的樣子，lit 是晚上另外亮起來的部分
const item = (w, h, draw, lit, more) => ({ id: ++serial, w, h, ox: 0, oy: 0, draw, lit, ...more });
function texture(it, scale, night, lv = 0) {
  const key = `${it.id}/${scale}/${night ? lv + 1 : 0}`, had = pool.get(key); if (had) { pool.delete(key); pool.set(key, had); return had; }
  const k = canvas(it.w * scale, it.h * scale), c = k.getContext("2d"); c.setTransform(scale, 0, 0, scale, -it.ox * scale, -it.oy * scale); clip = it.tile ? [it.ox, it.oy, it.ox + it.w, it.oy + it.h] : null; it.draw(c); clip = null;
  if (night) { c.globalCompositeOperation = "source-atop"; c.globalAlpha = it.dim ?? .6; c.fillStyle = NIGHT; c.fillRect(it.ox, it.oy, it.w, it.h); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; it.lit?.(c, lv); }
  pool.set(key, k); pixels += k.width * k.height; for (const [old, q] of pool) { if (pixels < 40e6) break; if (old === key) break; pool.delete(old); pixels -= q.width * q.height; } return k;
}
function pickTexture(it, fine, night, lv) {
  if (!fine) return texture(it, 2, night, lv); const key = `${it.id}/4/${night ? lv + 1 : 0}`;
  if (pool.has(key) || performance.now() < budget) return texture(it, 4, night, lv); return texture(it, 2, night, lv); // 這一格來不及畫細的，先用粗的頂著
}

// ---- 房子 ----
function build(l) {
  const { x, y, w, d } = l, tall = { T: 160, t: 96, Q: 84, K: 88, M: 52, S: 52, h: 50, c: 52, C: 34, W: 34, B: 34, s: 34 }[l.type]; if (!tall) return null;
  const ox = Math.floor(px(x, y + d)) - 10, oy = Math.floor(py(x, y)) - tall; let win = [], glow = [];
  const draw = c => {
    const r = dice(l.seed); win = []; glow = [];
    const pick = a => a[r() * a.length | 0], put = (b, side, u, v, ww, hh, col, on) => { wall(c, b, side, u, v, ww, hh, col); if (on) glow.push([b, side, u, v, ww, hh, on]); }, len = (b, s) => (s ? b[3] : b[2]) * 4;
    const panes = (b, h, { sx = 5, sy = 7, ww = 3, hh = 4, from = 5, col = "#6f93b8", top = 3, frame = true } = {}) => { for (const side of [0, 1]) for (let v = from; v + hh < h - top; v += sy) for (let u = 2; u + ww < len(b, side) - 1; u += sx) { if (frame) wall(c, b, side, u - .4, v - .5, ww + .8, hh + .9, side ? "rgba(40,34,80,.28)" : "rgba(255,255,255,.5)"); wall(c, b, side, u, v, ww, hh, side ? mix(col, "#2a2550", .3) : col); wall(c, b, side, u, v + hh * .55, ww, hh * .45, "rgba(255,255,255,.22)"); win.push([b, side, u, v, ww, hh, r()]); } };
    const roofBits = (bx, by, bw, bd, z) => { if (r() < .8) { box(c, bx + .8, by + .8, 1.4, 1.2, 4, ["#eef1f4", "#b9c1cc", "#949eae"], z); ball(c, "#8b95a5", px(bx + 1.5, by + 1.4), py(bx + 1.5, by + 1.4, z + 4), 1.7, .9); } if (r() < .6) box(c, bx + bw - 2.2, by + 1, 1, 1, 3, ["#d8dde4", "#a5aebb", "#808a9a"], z); };
    const rim = (bx, by, bw, bd, h, col) => { flat(c, bx + .35, by + .35, bw - .7, bd - .7, mix(col, "#2a2550", .2), h); };
    if (l.type === "T") {
      const col = pick(["#7fa9d6", "#8f9fd8", "#cfc8b8", "#6fb3bd", "#a58fc9"]), h = 84 + (l.h * 40 | 0), style = r() * 3 | 0, b = [x + .3, y + .3, w - .6, d - .6, 0], low = style === 1 ? h * .62 | 0 : h, glass = mix(col, "#dff2ff", .5);
      box(c, ...b.slice(0, 4), low, trio(col)); panes(b, low, { col: glass, sx: style === 2 ? 4 : 5, ww: style === 2 ? 2.6 : 3.6, hh: 4.6, frame: false }); for (const s of [0, 1]) for (let u = 1; u < len(b, s); u += style === 2 ? 4 : 5) wall(c, b, s, u, 5, .5, low - 8, s ? "rgba(30,26,70,.2)" : "rgba(255,255,255,.32)");
      for (const s of [0, 1]) put(b, s, 1, 0, len(b, s) - 2, 4.2, "#f7f1de", "#ffe9a8"); poly(c, "rgba(255,255,255,.13)", [px(b[0], b[1] + b[3]) + 4, py(b[0], b[1] + b[3], low * .3), px(b[0], b[1] + b[3]) + 14, py(b[0], b[1] + b[3], low * .28), px(b[0], b[1] + b[3]) + 14, py(b[0], b[1] + b[3], low - 10), px(b[0], b[1] + b[3]) + 4, py(b[0], b[1] + b[3], low * .72)], false);
      let top = [b[0], b[1], b[2], b[3]];
      if (style === 1) { rim(...top, low, col); const b2 = [x + 1.4, y + 1.4, w - 2.8, d - 2.8, low]; box(c, ...b2.slice(0, 4), h - low, trio(col), low); panes(b2, h - low, { col: glass, from: 3, ww: 3.6, frame: false }); top = b2.slice(0, 4); }
      rim(...top, h, col); roofBits(...top, h); const mx = top[0] + top[2] / 2, my = top[1] + top[3] / 2;
      if (style !== 2) { line(c, "#eef1f7", .9, px(mx, my), py(mx, my, h), px(mx, my), py(mx, my, h + 22)); l.beacon = [px(mx, my), py(mx, my, h + 23)]; } else put([b[0], b[1], b[2], b[3], 0], 0, 5, h - 14, 14, 7, "#ffffff", pick(["#ff7ab8", "#6ee7ff", "#ffd34a"]));
    } else if (l.type === "t") {
      const col = pick(["#e2bd98", "#bccadd", "#d9a899", "#b0ccb8", "#e0d5b0"]), h = 38 + (l.h * 30 | 0), b = [x + .5, y + .5, w - 1, d - 1, 0]; box(c, ...b.slice(0, 4), h, trio(col)); panes(b, h, { from: 8 });
      for (let v = 6; v < h - 2; v += 14) for (const s of [0, 1]) wall(c, b, s, 0, v, len(b, s), .9, mix(col, "#ffffff", s ? .25 : .6)); put(b, 0, 2, 0, 8, 5, "#5b6b8c", "#ffe9a8"); rim(x + .5, y + .5, w - 1, d - 1, h, col); roofBits(x + .5, y + .5, w - 1, d - 1, h);
      if (r() < .5) { flat(c, x + 2.4, y + 2.4, 3, 3, "#86bd72", h); for (const [a, e] of [[3, 3], [4.6, 3.4], [3.6, 4.7]]) { ball(c, "#4e8f4c", px(x + a, y + e), py(x + a, y + e, h + 1.6), 2, 1.7); ball(c, "#79b866", px(x + a, y + e) - .5, py(x + a, y + e, h + 2.3), 1.2, 1); } }
    } else if (l.type === "h") {
      // 老公寓：鐵皮加蓋、水塔、冷氣、曬衣服
      const col = pick(["#eacfa9", "#dda588", "#cfd9cb", "#e6bdac", "#c9b8a2", "#e0d8c6"]), h = 15 + (r() * 3 | 0) * 8, b = [x + .6, y + .6, w - 1.2, d - 1.2, 0]; box(c, ...b.slice(0, 4), h, trio(col));
      for (let v = 14; v < h; v += 8) for (const s of [0, 1]) wall(c, b, s, 0, v, len(b, s), .6, mix(col, "#2a2550", .18)); panes(b, h, { sx: 8, sy: 8, ww: 4, hh: 4, from: 8 }); const door = pick(["#a8433a", "#3f7a68", "#4a6aa0"]); put(b, 0, 3, 0, 4, 6.5, door); wall(c, b, 0, 6, 2.6, .6, .8, "#ffe08a"); put(b, 1, 6, 0, 9, 5.4, "#aab3bd"); for (let v = 1; v < 5; v += 1.2) wall(c, b, 1, 6, v, 9, .35, "#8791a0"); wall(c, b, 1, 5.5, 5.4, 10, 1.3, "#d8654a");
      for (let i = 0; i < 3; i++) { const s = r() < .5 ? 0 : 1, u = 6 + r() * 14, v = 6 + r() * (h - 10); wall(c, b, s, u, v, 2.6, 1.8, "#f4f4f0"); wall(c, b, s, u + .3, v + .3, 1.3, 1.2, "#c4cad2"); }
      const style = r(); if (style < .4) { const q = pick(["#cf6148", "#bd5244", "#dd8152"]), cols = [mix(q, "#ffffff", .3), mix(q, "#ffffff", .06), mix(q, "#2a2550", .28)]; hip(c, x + .2, y + .2, w - .4, d - .4, 2.7, 8, cols, h); for (let i = 1; i < 5; i++) { const e = i * .54; line(c, mix(q, "#2a2550", .22), .35, px(x + .2 + e, y + d - .2 - e), py(x + .2 + e, y + d - .2 - e, h + i * 1.6), px(x + w - .2 - e, y + d - .2 - e), py(x + w - .2 - e, y + d - .2 - e, h + i * 1.6), px(x + w - .2 - e, y + .2 + e), py(x + w - .2 - e, y + .2 + e, h + i * 1.6)); } }
      else { rim(x + .6, y + .6, w - 1.2, d - 1.2, h, col); if (style < .75) { const q = pick(["#7ab2d2", "#8bc097", "#d99a70"]), bb = [x + 1.2, y + 1.2, 3, 3.4, h]; box(c, ...bb.slice(0, 4), 5.5, trio(q), h); hip(c, x + 1, y + 1, 3.4, 3.8, .5, 1.6, trio(mix(q, "#ffffff", .2)), h + 5.5); put(bb, 0, 4, 1, 4, 3, "#dfeaf0", "#ffe9a8"); }
        const tx = px(x + w - 2, y + 1.8), ty = py(x + w - 2, y + 1.8, h); for (const q of [-1.6, 1.6]) line(c, "#8b95a5", .5, tx + q, ty, tx + q, ty - 3); c.fillStyle = "#c3ccd6"; c.fillRect(tx - 2.2, ty - 8, 4.4, 5.5); ball(c, "#a7b2bf", tx, ty - 2.6, 2.2, 1); ball(c, "#eef2f6", tx, ty - 8, 2.2, 1);
        line(c, "#8b95a5", .35, px(x + 1.8, y + d - 1.4), py(x + 1.8, y + d - 1.4, h + 6), px(x + 5.4, y + d - 1.4), py(x + 5.4, y + d - 1.4, h + 6)); for (let i = 0; i < 4; i++) { const a = x + 2.1 + i * .85; pill(c, pick(["#ff9a9a", "#ffffff", "#9acbff", "#ffe08a"]), px(a, y + d - 1.4), py(a, y + d - 1.4, h + 6), 2.2, 3, .5); } }
    } else if (l.type === "c" || l.type === "C") {
      const cafe = l.type === "C", col = cafe ? "#f6e4ca" : pick(["#efcabb", "#cfdcea", "#eee5ba", "#dccbe8"]), h = cafe ? 14 : 20 + (r() * 2 | 0) * 8, b = [x + .5, y + .5, w - 1, d - 1, 0], neon = pick(["#ff6fae", "#4fd2f2", "#ffc93a", "#6fe08a"]); box(c, ...b.slice(0, 4), h, trio(col)); if (!cafe) panes(b, h, { from: 13, sx: 6 });
      for (const s of [0, 1]) { const n = len(b, s); put(b, s, 1.6, .6, n - 3.2, 6, "#b9e3f0", "#fff0b8"); for (let u = 6; u < n - 3; u += 6) wall(c, b, s, u, .6, .6, 6, "#ffffff"); const x0 = s ? px(b[0] + b[2], b[1] + b[3]) : px(b[0], b[1] + b[3]), y0 = s ? py(b[0] + b[2], b[1] + b[3]) : py(b[0], b[1] + b[3]), k = s ? -.5 : .5, ex = s ? 2.4 : -2.4; for (let i = 0; i < 10; i++) { const u = i * n / 10, v = (i + 1) * n / 10; poly(c, i % 2 ? "#fffaf2" : cafe ? "#57a67c" : mix(neon, "#d8553f", .5), [x0 + u, y0 + u * k - 10, x0 + v, y0 + v * k - 10, x0 + v + ex, y0 + v * k - 6.2, x0 + u + ex, y0 + u * k - 6.2], false); } if (!cafe) { wall(c, b, s, 2.6, 11, 13, 4.6, "#ffffff"); put(b, s, 3.1, 11.5, 12, 3.6, neon, neon); } }
      rim(x + .5, y + .5, w - 1, d - 1, h, col); if (!cafe) { const bb = [x + w - 1.4, y + d - .7, .5, .5, h - 13]; box(c, ...bb.slice(0, 4), 11, [neon, neon, mix(neon, "#2a2550", .3)], h - 13); glow.push([bb, 0, 0, 0, 2, 11, neon], [bb, 1, 0, 0, 2, 11, neon]); }
      else { const X = px(x + 3.7, y + 3.7), Y = py(x + 3.7, y + 3.7, h); pill(c, "#f7f1e6", X - 3, Y - 7, 6, 7, 1.6); ball(c, "#7a4a2c", X, Y - 6.8, 2.6, 1.1); c.strokeStyle = "#f7f1e6"; c.lineWidth = 1; c.beginPath(); c.arc(X + 3.4, Y - 4, 1.6, -1.6, 1.6); c.stroke(); }
      if (!cafe) roofBits(x + .5, y + .5, w - 1, d - 1, h);
    } else if (l.type === "W") {
      const col = pick(["#c4796a", "#86a0b6", "#b8aa8c"]), b = [x + .1, y + .4, w - .2, d - .8, 0]; box(c, ...b.slice(0, 4), 11, trio(col)); barrel(c, x + .1, y + .4, w - .2, d - .8, 8, col, 11);
      wall(c, b, 0, 5.4, 0, 13.2, 9.4, "#f3efe6"); put(b, 0, 6, 0, 12, 8.8, "#77859a"); for (let v = 1; v < 8.5; v += 1.4) wall(c, b, 0, 6, v, 12, .4, "#5f6c80"); put(b, 0, 9, 9.8, 6, 1, "#ffe08a", "#ffe08a"); put(b, 1, 6, 4, 4, 4, "#a5c8e0", "#ffe9a8"); put(b, 1, 16, 4, 4, 4, "#a5c8e0");
    } else if (l.type === "B" || l.type === "K") {
      const cols = ["#e07850", "#4fae9c", "#e2b84c", "#6a8cd8", "#a970be"]; for (const [a, e, n] of l.type === "K" ? [[.2, 4, 1], [3.8, 4.6, 1]] : [[.3, .3, 3], [.3, 2.6, 2], [.3, 4.9, 1], [4.1, .3, 2], [4.1, 2.6, 3], [4.1, 4.9, 1]]) for (let i = 0; i < Math.max(1, n - (r() < .3)); i++) { const q = pick(cols), bb = [x + a, y + e, 3.3, 1.8, i * 6]; box(c, ...bb.slice(0, 4), 6, trio(q), i * 6); for (let u = .8; u < 12.8; u += 1.1) wall(c, bb, 0, u, .7, .45, 4.6, mix(q, "#2a2550", .24)); wall(c, bb, 1, 3.4, .6, .4, 4.8, mix(q, "#2a2550", .5)); wall(c, bb, 0, 4, 2.2, 4, 1.8, "rgba(255,255,255,.75)"); }
      if (l.type === "K") { const Y = ["#ffc15c", "#eb9a38", "#c07428"]; box(c, x + 1, y + 1, .7, .7, 66, Y); box(c, x + 1, y + 3.2, .7, .7, 66, Y); for (let z = 4; z < 60; z += 9) { line(c, Y[1], .7, px(x + 1.7, y + 1.7), py(x + 1.7, y + 1.7, z), px(x + 1.7, y + 3.2), py(x + 1.7, y + 3.2, z + 9)); line(c, Y[2], .7, px(x + 1.7, y + 3.2), py(x + 1.7, y + 3.2, z), px(x + 1.7, y + 1.7), py(x + 1.7, y + 1.7, z + 9)); } box(c, x - 1.5, y + 1.9, 10, .8, 3, Y, 66); box(c, x + 1.4, y + 1.6, 1.4, 1.4, 6, ["#ffffff", "#9fd0e8", "#6f9fc0"], 58); }
    } else if (l.type === "S") {
      const b = [x + .3, y + .6, w - .6, d - 1.4, 0]; box(c, ...b.slice(0, 4), 24, trio("#f7e6bc")); panes(b, 24, { sx: 6, sy: 9, ww: 4, hh: 5, from: 3 }); for (const s of [0, 1]) wall(c, b, s, 0, 10.6, len(b, s), 1.2, "#df6a50"); rim(b[0], b[1], b[2], b[3], 24, "#f7e6bc"); if (l.a === 0) { box(c, x + 2.4, y + 2.4, 2, 2, 12, trio("#efc399"), 24); hip(c, x + 2.1, y + 2.1, 2.6, 2.6, 1.3, 7, trio("#d8654a"), 36); const X = px(x + 2.4, y + 4.4) + 4, Y = py(x + 2.4, y + 4.4, 31) + 2; ball(c, "#ffffff", X, Y, 2, 2.4); line(c, "#33304a", .5, X, Y - 1.4, X, Y, X + 1.1, Y + .4); }
    } else if (l.type === "M") {
      const red = ["#ee7a58", "#cf4a3c", "#a23a36"]; box(c, x + .2, y + .2, w - .4, d - .4, 2, ["#efe9dc", "#c9c1b2", "#a69f90"]); const b = [x + 1, y + 1, w - 2, d - 2, 2]; box(c, ...b.slice(0, 4), 14, red, 2); for (let u = 1; u < 21; u += 5) { put(b, 0, u, 0, 1.3, 14, "#ffd97a"); put(b, 1, u, 0, 1.3, 14, "#e6b552"); } put(b, 0, 7, 0, 7, 9, "#54262a", "#ff9a3a");
      hip(c, x - .5, y - .5, w + 1, d + 1, 1.8, 6, ["#ffc36a", "#f09a3c", "#c9762a"], 16); hip(c, x + 1.1, y + 1.1, w - 2.2, d - 2.2, 2, 7, ["#ffce7c", "#f3a244", "#cc7c2c"], 22); for (let i = 0; i < 9; i++) { const a = x - .5 + i * (w + 1) / 8, e = x + 1.3 + i * (w - 2.6) / 8; line(c, "#c9762a", .35, px(a, y + d + .5), py(a, y + d + .5, 16), px(e, y + d - 1.3), py(e, y + d - 1.3, 22)); }
      const ridge = [px(x + 2.6, y + d / 2), py(x + 2.6, y + d / 2, 30.5), px(x + w / 2, y + d / 2), py(x + w / 2, y + d / 2, 29), px(x + w - 2.6, y + d / 2), py(x + w - 2.6, y + d / 2, 30.5)]; line(c, "#d8553f", 1.8, ...ridge); for (const [i, q] of [[0, "#4fc79a"], [4, "#4fb4dc"]]) { ball(c, q, ridge[i], ridge[i + 1] - 1.6, 1.5); ball(c, "#fff3c4", ridge[i], ridge[i + 1] - 2, .5); } ball(c, "#ffe36b", ridge[2], ridge[3] - 1.8, 1.5);
      for (const q of [1.2, w - 1.4]) { ball(c, "#ff5a45", px(x + q, y + d - .8), py(x + q, y + d - .8, 10), 1.9, 2.2); dot(c, "#ffd36b", px(x + q, y + d - .8) - 1, py(x + q, y + d - .8, 12.6), 2, .7); }
    } else if (l.type === "s") {
      const cols = pick([["#ff7a5f", "#fff6ea"], ["#ffc94a", "#fffaea"], ["#4fc9b8", "#f2fffa"], ["#ff8cbc", "#fff4f8"], ["#7f9bff", "#f4f7ff"]]), cb = [x + 1, y + 2.9, w - 2, 1, 0]; box(c, ...cb.slice(0, 4), 4.4, ["#f8ead0", "#b87a4c", "#8c5a3c"]); wall(c, cb, 0, .6, .6, (w - 2) * 4 - 1.2, 2, cols[0]); for (let i = 0; i < 5; i++) ball(c, pick(["#e8604a", "#f5cb5c", "#7abf5c", "#fff"]), px(x + 1.8 + i, y + 3.4), py(x + 1.8 + i, y + 3.4, 5.2), 1.3, 1);
      for (const q of [1, w - 1.1]) line(c, "#7d6d70", .7, px(x + q, y + 3.8), py(x + q, y + 3.8), px(x + q, y + 3.8), py(x + q, y + 3.8, 15)); const n = 9, sw = (w - 1.2) / n; for (let i = 0; i < n; i++) { const a = x + .6 + i * sw, q = cols[i % 2]; poly(c, mix(q, "#ffffff", .15), [px(a, y + 1.6), py(a, y + 1.6, 18), px(a + sw, y + 1.6), py(a + sw, y + 1.6, 18), px(a + sw, y + 4), py(a + sw, y + 4, 14), px(a, y + 4), py(a, y + 4, 14)]); ball(c, mix(q, "#2a2550", .08), px(a + sw / 2, y + 4), py(a + sw / 2, y + 4, 13.8), sw * 2, 1.5); }
      const bb = [x + 1.4, y + 1.6, 3.2, .2, 18]; box(c, ...bb.slice(0, 4), 6, ["#fff", "#fff", "#ddd"], 18); wall(c, bb, 0, .6, .7, 11.6, 4.6, cols[0]); glow.push([[x + .6, y + 1.4, w - 1.2, 2.6, 0], 0, 1, 11.4, (w - 1.2) * 4 - 2, 1.2, "#ffe08a"], [bb, 0, .6, .7, 11.6, 4.6, cols[0]]);
    } else if (l.type === "Q") {
      const b = [x + .2, y + .2, w - .4, d - .4, 0]; box(c, ...b.slice(0, 4), 46, ["#ffffff", "#eef3ff", "#b9c6e8"]); panes(b, 46, { sx: 6, sy: 9, ww: 4.2, hh: 5.4, from: 13, col: "#6b9ce0" }); for (const s of [0, 1]) put(b, s, 0, 8, len(b, s), 3, "#2f62d9", "#4a86ff"); put(b, 0, 9, 0, 9, 7, "#34518c", "#ffe9a8"); box(c, x + .9, y + .9, w - 1.8, d - 1.8, 2, ["#7887a8", "#d3dcf6", "#a9b8e4"], 46);
      const X = px(x + w / 2, y + d / 2), Y = py(x + w / 2, y + d / 2, 48); ball(c, "#ffd34a", X, Y, 9, 4.5); ball(c, "#7887a8", X, Y, 7.4, 3.7); line(c, "#ffffff", 1, X - 2, Y - 1.8, X - 2, Y + 1.8); line(c, "#ffffff", 1, X + 2, Y - 1.8, X + 2, Y + 1.8); line(c, "#ffffff", 1, X - 2, Y, X + 2, Y); l.flag = [px(x + 1.2, y + d - 1), py(x + 1.2, y + d - 1, 70)]; line(c, "#eef1f7", .9, l.flag[0], l.flag[1], l.flag[0], l.flag[1] + 24);
    }
  };
  // 窗戶亮幾盞跟著治安走：越平靜，晚上越多人敢開燈
  const lit = (c, lv) => { for (const g of glow) wall(c, ...g); for (const [b, s, u, v, w2, h2, r] of win) if (r < .08 + lv * .06) wall(c, b, s, u, v, w2, h2, r * 50 % 1 < .3 ? "#ffc45e" : r * 50 % 1 < .85 ? "#ffe9a8" : "#b4e8ff"); };
  return item((w + d) * 4 + 20, (w + d) * 2 + tall + 6, draw, lit, { ox, oy, x: ox, y: oy, d: x + w / 2 + y + d / 2, cx: px(x + w / 2, y + d / 2), cy: py(x + w / 2, y + d / 2), high: tall * .75, at: l.type === "Q" ? null : l.at, house: true });
}

// ---- 地面 ----
const PAVE = { bank: "#cdd1da", port: "#bfc4c2", old: "#dccaab", night: "#d6c1c5" };
const wet = l => l.type === "~" || l.type === "D", SHADE = { T: 7, t: 4.4, h: 2.4, c: 2.6, C: 1.6, W: 1.8, B: 1.6, K: 2, S: 2.4, M: 2.4, s: 1.4, Q: 4.4 };
function ground(c) {
  const r = dice(77);
  const side = (z0, z1, l, q) => { poly(c, l, [px(-1, 133), py(-1, 133, z1), px(133, 133), py(133, 133, z1), px(133, 133), py(133, 133, z0), px(-1, 133), py(-1, 133, z0)]); poly(c, q, [px(133, 133), py(133, 133, z1), px(133, -1), py(133, -1, z1), px(133, -1), py(133, -1, z0), px(133, 133), py(133, 133, z0)]); };
  flat(c, -3, -3, 138, 138, "rgba(255,255,255,.28)", -15); flat(c, -1.8, -1.8, 135.6, 135.6, "rgba(255,255,255,.4)", -14.6); side(-15, -8, "#8a7f78", "#6d6569"); side(-8, -2.5, "#c79f72", "#a47f5c"); side(-2.5, 0, "#8fca6c", "#72ab58");
  flat(c, -1, -1, 134, 134, "#93d070"); for (let i = 0; i < 500; i++) { const a = r() * 132, b = r() * 132; ball(c, r() < .5 ? "#84c162" : "#a3dc80", px(a, b), py(a, b), 2.4, 1); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = ROADS[i] + 2, y = ROADS[j] + 2, at = (y < MID ? ["bank", "port"] : ["old", "night"])[+(x >= MID)]; flat(c, x, y, 27, 27, "#c6c0b4"); flat(c, x + .12, y + .12, 26.6, 26.6, "#f0ebe0"); for (let q = 2; q < 27; q += 1.6) { for (const [a, b, e, f] of [[q, 25.5, .08, 1.2], [q, .2, .08, 1.2], [25.5, q, 1.2, .08], [.2, q, 1.2, .08]]) flat(c, x + a, y + b, e, f, "#ddd6c8"); } flat(c, x + 1.4, y + 1.4, 24.2, 24.2, PAVE[at]); }
  for (const v of ROADS) { flat(c, v - 2, -1, 4, 134, "#6a6f82"); flat(c, -1, v - 2, 134, 4, "#6a6f82"); }
  for (const v of ROADS) for (let u = 6; u < 128; u += 3) if (ROADS.every(q => Math.abs(q - u) > 3.4)) { const col = v === MID ? "#ffd95e" : "#e6e8ee"; flat(c, v - .1, u, .2, 1.5, col); flat(c, u, v - .1, 1.5, .2, col); }
  for (const a of ROADS) for (const b of ROADS) for (let q = -1.7; q < 1.7; q += .78) { if (b > 5) flat(c, a + q, b - 3.3, .42, 1.1, "#fbfaf5"); if (b < 127) flat(c, a + q, b + 2.2, .42, 1.1, "#fbfaf5"); if (a > 5) flat(c, a - 3.3, b + q, 1.1, .42, "#fbfaf5"); if (a < 127) flat(c, a + 2.2, b + q, 1.1, .42, "#fbfaf5"); }
  const grass = (x, y, w, d) => { flat(c, x, y, w, d, "#82bf62"); flat(c, x + .15, y + .15, w - .3, d - .3, "#98d676"); for (let i = 0; i < 26; i++) { const a = x + .4 + r() * (w - .8), b = y + .4 + r() * (d - .8), k = r(); if (k < .7) ball(c, k < .35 ? "#88c868" : "#a9e288", px(a, b), py(a, b), 1.8, .8); else ball(c, ["#ffe27a", "#ff9ec4", "#ffffff"][i % 3], px(a, b), py(a, b), .55); } };
  const pond = (x, y, w, d) => { const X = px(x + w / 2, y + d / 2), Y = py(x + w / 2, y + d / 2); ball(c, "#d8d2c2", X, Y, w * 3.5, w * 1.75); ball(c, "#69bfe0", X, Y, w * 3.1, w * 1.5); ball(c, "#9adcf0", X - w, Y - w * .3, w * 1.4, w * .5); };
  for (const l of LOTS) {
    const x = l.x - .35, y = l.y - .35, w = l.w + .7, d = l.d + .7;
    if (wet(l)) { flat(c, x, y, w, d, "#5a93ae"); flat(c, x, y + .3, w, d - .3, "#4fabd6"); if (l.type === "D") { flat(c, x, y + 1.3, w, 5.4, "rgba(20,50,90,.35)"); flat(c, x, y + 1, w, 5.2, "#9c7050"); flat(c, x, y + 1, w, 4.9, "#dcb282"); for (let q = .8; q < w; q += .8) flat(c, x + q, y + 1, .1, 4.9, "#bd9164"); } }
    else if (l.type === "P" || l.type === "p") { grass(x, y, w, d); flat(c, x + w / 2 - .5, y, 1, d, "#eeddb4"); flat(c, x, y + d / 2 - .5, w, 1, "#eeddb4"); if (l.type === "P" && l.h < .4) pond(x + .7, y + .7, 2.8, 2.8); }
    else if (l.type === "G") { flat(c, x, y, w, d, "#e8e3d6"); for (let q = 1; q < w; q += 1.4) { flat(c, x + q, y, .06, d, "#d5cfc0"); flat(c, x, y + q, w, .06, "#d5cfc0"); } grass(x + 1, y + 1, 2.2, 2.2); grass(x + w - 3.2, y + d - 3.2, 2.2, 2.2); pond(x + w / 2 - 1.6, y + d / 2 - 1.6, 3.2, 3.2); }
    else if (l.type === "Y") { flat(c, x, y, w, d, "#d9705a"); flat(c, x + .5, y + .5, w - 1, d - 1, "rgba(255,255,255,.75)"); flat(c, x + .6, y + .6, w - 1.2, d - 1.2, "#d9705a"); flat(c, x + 1.2, y + 1.2, w - 2.4, d - 2.4, "#82c47c"); flat(c, x + 1.2, y + d / 2, w - 2.4, .15, "#fff"); c.strokeStyle = "#fff"; c.lineWidth = .6; c.beginPath(); c.ellipse(px(x + w / 2, y + d / 2), py(x + w / 2, y + d / 2), 5, 2.5, 0, 0, TAU); c.stroke(); }
    else if (l.type === "F") { flat(c, x, y, w, d, "#b9bcb8"); for (let q = 0; q < w; q += 1.6) flat(c, x + q, y + .2, .8, .3, "#ffd95e"); }
    else if (l.type === "R") { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) flat(c, x + a * w / 4, y + b * d / 4, w / 4, d / 4, (a + b) % 2 ? "#fbe6ee" : "#f2bfd4"); }
    else if (l.type === "s") { flat(c, x, y, w, d, "#bca3ac"); for (let q = 0; q < w; q += 1) flat(c, x + q, y, .06, d, "#ab919b"); }
  }
  // 房子的影子落在右邊的地上
  for (const l of LOTS) { const s = SHADE[l.type]; if (!s) continue; const x = l.x + .4, y = l.y + .4, w = l.w - .8, d = l.d - .8, k = s * .35, p = [x + w, y + d, x + w + s, y + d - k, x + w + s, y - k, x + s, y - k, x, y, x, y + d]; const q = []; for (let i = 0; i < p.length; i += 2) q.push(px(p[i], p[i + 1]), py(p[i], p[i + 1])); if (!off(Math.min(...q.filter((_, i) => !(i % 2))), Math.min(...q.filter((_, i) => i % 2)), Math.max(...q.filter((_, i) => !(i % 2))), Math.max(...q.filter((_, i) => i % 2)))) poly(c, "rgba(44,38,92,.17)", q, false); }
}

// ---- 小東西：樹、路燈、長椅、車 ----
const TREES = [["#4f9f52", "#74c266", "#a5e084"], ["#62ad4c", "#8ed46a", "#bff08e"], ["#e07fa8", "#f8abc8", "#ffd9e6"], ["#3b8660", "#58a97c", "#8acca0"]].map(([dark, main, hi], i) => item(16, 23, c => {
  ball(c, "rgba(40,34,80,.2)", 9, 20.4, 5, 2.1); line(c, "#8a6044", 1.7, 7.6, 20, 7.6, 13); line(c, "#6e4a36", .6, 8.2, 20, 8.2, 14);
  if (i === 3) for (let q = 0; q < 3; q++) { const y = 16 - q * 4.4, w = 6 - q * 1.3; poly(c, dark, [7.6 - w, y, 7.6 + w, y, 7.6, y - 8]); poly(c, main, [7.6 - w, y, 7.6 + w * .3, y, 7.6, y - 8]); poly(c, hi, [7.6 - w * .8, y - .8, 7.6 - w * .3, y - .8, 7.6, y - 7.4], false); }
  else { for (const [x, y, r] of [[4.4, 11, 3.6], [11, 11, 3.6], [7.6, 12.4, 3.8]]) ball(c, dark, x, y, r); for (const [x, y, r] of [[4.6, 9.4, 3.3], [10, 9, 3.5], [7.2, 6.4, 4]]) ball(c, main, x, y, r); for (const [x, y, r] of [[5.6, 5, 1.9], [3.8, 8.2, 1.3], [9, 7.4, 1.2]]) ball(c, hi, x, y, r); }
}, null, { dim: .52 }));
const LAMP = item(10, 19, c => { ball(c, "rgba(40,34,80,.2)", 5, 17.4, 1.8, .8); line(c, "#565d78", 1, 4, 17.4, 4, 3.4, 6.6, 2.4); pill(c, "#fff6d6", 5.4, 2.2, 3, 1.4, .6); }, c => pill(c, "#fff2b8", 5.2, 2, 3.4, 1.9, .8));
const BENCH = item(14, 10, c => { line(c, "#565d78", .8, 2.4, 6, 2.4, 8); line(c, "#565d78", .8, 10.6, 9.2, 10.6, 7.4); poly(c, "#b07a4c", [1.6, 1.6, 11.6, 6.4, 11.6, 4.6, 1.6, -.2]); poly(c, "#d8a270", [1.6, 4.8, 11.6, 9.4, 13, 8.5, 3, 3.9]); });
const CARS = new Map();
// 車：dir 0→+x 1→+y 2→−x 3→−y
function car(kind, col, dir) {
  const key = kind + col + dir; if (CARS.has(key)) return CARS.get(key);
  const along = dir % 2 === 0, L = { bus: 6, truck: 5, van: 4.2 }[kind] ?? 3.4, B = 1.7, w = along ? L : B, d = along ? B : L, x = -w / 2, y = -d / 2, big = L > 3.5, h = { bus: 9, truck: 9, van: 7.4 }[kind] ?? 3, T = trio(col), len = L * 4, nose = dir < 2, face = along ? 0 : 1, lamp = 1 - face, n = B * 4, z = 1.6, b = [x, y, w, d, z], front = nose ? "#fff6cf" : "#ff5a5a";
  const lights = c => { for (const u of [.4, n - 2.2]) wall(c, b, lamp, u, .7, 1.8, 1.1, front); };
  const it = item(46, 42, c => {
    flat(c, x - .15, y - .15, w + .5, d + .3, "rgba(34,28,74,.3)"); const wheel = u => { const X = (face ? px(x + w, y + d) : px(x, y + d)) + u, Y = (face ? py(x + w, y + d) - u / 2 : py(x, y + d) + u / 2); ball(c, "#2c2a40", X, Y - 1.4, 1.5, 1.8); ball(c, "#a9aec0", X, Y - 1.4, .65, .8); };
    box(c, x, y, w, d, h, T, z); wall(c, b, face, 0, 0, len, .8, "rgba(34,28,74,.35)"); wheel(len * .2); wheel(len * .8);
    if (big) { hip(c, x, y, w, d, .22, 1, trio(mix(col, "#ffffff", .25)), z + h); if (kind === "bus") for (let u = 1; u < len - 3; u += 4) wall(c, b, face, u, h - 5, 3.3, 3.4, "#c4ebfa"); if (kind === "truck") { wall(c, b, face, 1, 2, len - 2, 1.4, "#ffffff"); wall(c, b, face, nose ? len - 4 : 1, h - 4.6, 3, 3, "#c4ebfa"); } if (kind === "van") wall(c, b, face, nose ? len - 5 : 1.4, h - 4.4, 3.6, 2.8, "#c4ebfa"); wall(c, b, lamp, .8, h - 4.8, n - 1.6, 3.4, "#c4ebfa"); }
    else { const q = nose ? .75 : .95, cw = along ? 1.75 : B, cd = along ? B : 1.75, cx = along ? x + q : x, cy = along ? y : y + q; hip(c, cx, cy, cw, cd, .32, 3, [mix(col, "#ffffff", .4), "#bfe6f7", "#8fbcd8"], z + h); if (kind === "police") for (const f of [0, 1]) wall(c, b, f, 0, .8, (f ? d : w) * 4, 1, "#2f62d9"); if (kind === "taxi") box(c, cx + cw / 2 - .3, cy + cd / 2 - .3, .6, .6, 1.2, ["#fff", "#fff", "#ddd"], 4.6 + h); if (kind === "police") { const X = px(cx + cw / 2, cy + cd / 2), Y = py(cx + cw / 2, cy + cd / 2, z + h + 3); pill(c, "#8a2a3c", X - 2.6, Y - 1.4, 2.6, 1.6, .6); pill(c, "#26407e", X, Y - 1.4, 2.6, 1.6, .6); } }
    lights(c);
  }, c => { lights(c); if (kind === "bus") for (let u = 1; u < len - 3; u += 4) wall(c, b, face, u, h - 5, 3.3, 3.4, "#ffe9a8"); }, { ox: px(0, 0) - 23, oy: py(0, 0) - 29, dim: .5 });
  CARS.set(key, it); return it;
}
// 柔光
const halos = {}; const halo = (c, col, x, y, r, ry = r / 2) => { let k = halos[col]; if (!k) { k = halos[col] = canvas(64, 64); const g = k.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, col); q.addColorStop(1, col + "00"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } c.drawImage(k, x - r, y - ry, r * 2, ry * 2); };

export function drawCity() {
  const r = dice(31), still = LOTS.map(build).filter(Boolean), lamps = [], tiles = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) tiles.push(item(282, 252, ground, null, { ox: i * 280 - 1, oy: j * 250 - 1, tile: true, dim: .56 }));
  const stand = (it, x, y, ax, ay, more) => still.push({ it, x: px(x, y) - ax, y: py(x, y) - ay, d: x + y, ...more }), tree = (x, y, k = r() * 4 | 0) => stand(TREES[k], x, y, 7.6, 20, { sway: r() });
  for (const l of LOTS) { if ("Pp".includes(l.type)) for (const [a, b] of [[.8, l.h < .4 && l.type === "P" ? 6.6 : .8], [6.6, .9], [6.8, 6.6], [.9, 5.4], [5.2, 6.9]]) if (r() < .85) tree(l.x + a, l.y + b, l.at === "old" && r() < .5 ? 2 : r() * 4 | 0); if (l.type === "G") { tree(l.x + 1.4, l.y + 1.4, 0); tree(l.x + l.w - 1.4, l.y + l.d - 1.4, 1); } if ("PpG".includes(l.type)) stand(BENCH, l.x + 1, l.y + l.d - 1.2, 6, 7, { d: l.x + l.y + l.d - .7 }); }
  for (const v of ROADS) for (let u = 9; u < 125; u += 4.2) if (ROADS.every(q => Math.abs(q - u) > 4.6)) for (const [x, y] of [[v + 3.25, u], [u, v + 3.25]]) { if (x > 129 || y > 129 || (x > 97 && y < 66 && x > 100)) continue; const q = r(); if (q < .42) tree(x, y); else if (q < .66) { lamps.push([px(x, y) + 3, py(x, y)]); stand(LAMP, x, y, 4, 17.4); } }
  return { tiles, still, lamps, puffs: [] };
}

// ---- 居民 ----
let nightLv = 0, fine = true; const shades = new Map();
const shade = col => { if (!nightLv) return col; const k = col + nightLv; let v = shades.get(k); if (!v) shades.set(k, v = mix(col, NIGHT, nightLv * .05)); return v; };
const SAY = { heart: ["♥", "#ff4d6d"], "!": ["!", "#e0382f"], "?": ["?", "#4a62c0"], note: ["♪", "#7a4ad0"], phone: ["滑", "#33507c"], zzz: ["Z", "#4a62c0"], $: ["$", "#b87a08"], flash: ["咔", "#d98a10"], sneeze: ["啾", "#2f8aa0"], hi: ["嗨", "#dd6f26"], fish: ["魚", "#2f78b0"], shoe: ["鞋", "#8a5a34"], "...": ["…", "#555070"], ok: ["✓", "#1f9a5f"], no: ["✕", "#d8382f"], tell: ["證", "#7a4a00"] };
function bubble(c, icon, x, y, gold) { const i = SAY[icon]; if (!i) return; c.fillStyle = gold ? "#ffd34a" : "#fffdf7"; c.strokeStyle = "rgba(43,39,72,.75)"; c.lineWidth = .6; c.beginPath(); c.roundRect(x - 5, y - 11, 10, 9.4, 3); c.fill(); c.stroke(); c.beginPath(); c.moveTo(x - 1.6, y - 2); c.lineTo(x, y + .6); c.lineTo(x + 1.6, y - 2); c.fill(); c.fillStyle = i[1]; c.font = '900 7px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(i[0], x, y - 6); }

// 一個人：圓頭、圓身體、會擺的手腳，動作靠姿勢和道具。腳底在 (sx, sy)，約 11 點高
export function drawPerson(c, p, sx, sy, t, moving, act, wetDay) {
  const s = col => shade(col), S = Math.sin, ph = t * (p.speed > 2 ? 11 : 7) + p.seed * 9, step = moving ? S(ph) : 0, back = p.quirk === "back" && moving; c.save(); c.translate(sx, sy); const k = p.small ? .74 : 1; c.scale(p.dir < 0 ? -k : k, k);
  if (!fine) { dot(c, s(p.pants), -1.3, -3.4, 2.6, 3.4); dot(c, s(p.shirt), -1.7, -7, 3.4, 4); ball(c, s(p.skin), 0, -8.6, 1.7); dot(c, s(p.hair), -1.7, -10.3, 3.4, 1.6); if (p.job === "courier" && moving) dot(c, "#ff9a3a", -4.4, -7.4, 3, 3.6); c.restore(); return; }
  ball(c, "rgba(30,24,70,.22)", .5, 0, 2.9, 1.2);
  if (act === "nap") { line(c, s(p.pants), 1.7, -4, -3.6, -.6, -3.8); line(c, s(p.shirt), 3, -.4, -4, 2.2, -4); ball(c, s(p.skin), 4.4, -4.8, 1.6); c.fillStyle = s(p.hair); c.beginPath(); c.arc(4.6, -5, 1.7, -2.4, .9); c.fill(); c.restore(); return; }
  let y = 0; const ride = p.job === "courier" && moving, sit = ["chess", "fish", "pray"].includes(act) && !moving;
  if (ride) { for (const q of [-3.4, 3.4]) { ball(c, "#2c2a40", q, -1.3, 1.4); ball(c, "#a9aec0", q, -1.3, .5); } pill(c, s("#ef5a45"), -4.2, -4, 5.6, 2, 1); line(c, s("#ef5a45"), 1.3, 1, -2.4, 2.8, -2.4, 3.8, -6.4); line(c, s("#2c2a40"), .7, 3, -6.6, 4.6, -6.8); pill(c, s("#ff9a3a"), -5.6, -8.6, 3.8, 4.4, .7); line(c, s(p.pants), 1.4, -1.2, -4, 1.2, -4, 1.6, -2); y = -1; }
  else if (sit) { line(c, s(p.pants), 1.5, -.6, -1.6, 1.8, -1.4); line(c, s(p.pants), 1.5, -.6, -1, 1.4, -.5); y = 2.2 + (act === "pray" ? S(t * 2) * .5 : 0); }
  else { if ((act === "dance" && S(t * 5) > 0) || (act === "play" && !moving)) y = -Math.abs(S(t * 5)) * 1.4; line(c, s(mix(p.pants, "#2a2550", .2)), 1.4, .5, y - 3.4, .5 - step * 1.7, y - .5 - Math.max(0, -step) * .6); line(c, s(p.pants), 1.4, -.5, y - 3.4, -.5 + step * 1.7, y - .5 - Math.max(0, step) * .6); }
  y -= Math.abs(step) * .35; const by = y - 7.4, hand = (x0, x1, y1, w = 1.05) => { line(c, s(p.shirt), w + .15, x0, by + 1.1, (x0 * 1.2 + x1) / 2.2, by + 1.1 + (y1 - 1.1) * .5); line(c, s(p.skin), w, (x0 * 1.2 + x1) / 2.2, by + 1.1 + (y1 - 1.1) * .5, x1, by + y1); };
  const up = act === "dance" ? Math.floor(t * 2.5) % 4 : -1; if (up >= 0) hand(1.4, 3.2, up === 1 || up === 2 ? -2.4 : 3); else if (act !== "protest") hand(1.2, 1.4 + step * 1.6, 4.2);
  if (p.job === "kid") pill(c, s(p.seed > .5 ? "#ff6a60" : "#5a94ff"), -3, by + .4, 2.2, 3.6, .9);
  pill(c, s(p.shirt), -1.8, by, 3.6, 4.7, 1.4); pill(c, s(mix(p.shirt, "#ffffff", .22)), -1.6, by + .2, 1.1, 3.6, .5); if (p.job === "docker" || p.job === "sweeper" ) dot(c, s("#fff9c2"), -1.8, by + 2, 3.6, .7); if (p.job === "office") poly(c, s("#c9414c"), [.4, by + .3, 1, by + .3, 1, by + 2.6, .7, by + 3, .4, by + 2.6], false); if (p.cop) { ball(c, "#ffd34a", .9, by + 1.4, .45); dot(c, s("#1d2744"), -1.8, by + 3.6, 3.6, .7); }
  const hy = by - 1.5; if (p.job === "auntie") ball(c, s(p.hair), -1.2, hy - 1.6, 1.1); ball(c, s(p.skin), 0, hy, 1.95); c.fillStyle = s(p.hair); c.beginPath(); c.arc(0, hy - .15, 2.1, Math.PI * .92, TAU * .97); c.quadraticCurveTo(.6, hy - 1.2, -.6, hy - .8); c.quadraticCurveTo(-1, hy + .6, -1.6, hy + 1.1); c.fill(); if (["star", "auntie"].includes(p.job) || (p.seed * 77 % 1) > .62) ball(c, s(p.hair), -1.6, hy + .7, .9, 1.9);
  if (!back) { ball(c, "#2b2140", .9, hy + .1, .27, .36); if (!sit) ball(c, "rgba(240,110,110,.4)", 1.3, hy + .75, .4, .28); }
  if (p.job === "courier" || p.cop) { const q = p.cop ? "#2b4a9c" : "#ef5a45"; c.fillStyle = s(q); c.beginPath(); c.arc(0, hy - .5, 2.15, Math.PI, TAU); c.fill(); line(c, s(mix(q, "#1a1840", .4)), .7, -1.9, hy - .5, 2.8, hy - .5); } if (p.job === "docker") { c.fillStyle = s("#ffd34a"); c.beginPath(); c.arc(0, hy - .5, 2.1, Math.PI, TAU); c.fill(); line(c, s("#e8b02a"), .5, -2.2, hy - .5, 2.6, hy - .5); } if (p.job === "sweeper" || p.job === "fisher") { ball(c, s("#c99a52"), 0, hy - .7, 3.3, .9); c.fillStyle = s("#e6bf78"); c.beginPath(); c.arc(0, hy - .8, 1.8, Math.PI, TAU); c.fill(); }
  // 手上的東西
  if (up >= 0) hand(-1.4, -3.2, up === 0 || up === 1 ? -2.4 : 3); else if (act === "protest") { hand(1.4, 2.4, -1.6); line(c, s("#a07a4c"), .6, 2.4, by, 2.4, by - 6); pill(c, s("#fffaf0"), -1.4, by - 10.4, 8, 5, .6); dot(c, s("#e0483e"), -.4, by - 8.8, 6, .8); dot(c, s("#e0483e"), -.4, by - 7.2, 4.4, .8); }
  else if (act === "cook") { const q = S(t * 9); hand(1.2, 3, 2 + q); line(c, s("#3a3f52"), .8, 3, by + 2 + q, 5, by + 1.8 + q); ball(c, s("#3a3f52"), 5.8, by + 2 + q, 1.6, .7); } else if (act === "fish") { hand(1, 2.4, 2); line(c, s("#8a5f3f"), .5, 2.2, by + 2.2, 9, by - 3); line(c, "rgba(255,255,255,.75)", .25, 9, by - 3, 9.4, by + 7 + S(t * 2) * .5); ball(c, "#ff5a45", 9.4, by + 7 + S(t * 2) * .5, .5); }
  else if (act === "sweep" || (p.job === "sweeper" && moving)) { const q = S(t * 6) * 1.6; hand(1, 2.4, 2.6); line(c, s("#b8895a"), .6, 1.8, by + .4, 3.4 + q, by + 6.4); poly(c, s("#ebc06a"), [2.8 + q, by + 6, 4.2 + q, by + 6, 5 + q, by + 7.8, 2.2 + q, by + 7.8]); } else if (act === "busk") { hand(1, 1.8, 2.8 + S(t * 12) * .6); ball(c, s("#d08a48"), .6, by + 3.4, 1.9, 1.5); ball(c, s("#5a3826"), .7, by + 3.3, .5); line(c, s("#6e4630"), .7, 1.6, by + 2.6, 5, by + .6); }
  else if (act === "pose") { hand(1.4, 3, -1.4); pill(c, s("#33304a"), 2.6, by - 3.4, 1.2, 2, .3); } else if (p.carry && p.job === "docker") { hand(1.4, 1.8, -3.4); hand(-1.4, -1.8, -3.4); pill(c, s("#d9a062"), -2.8, by - 7.8, 5.6, 4.2, .5); dot(c, s("#b87f45"), -.5, by - 7.8, 1, 4.2); }
  else { const w = p.bubble === "hi" || (act === "watch" && p.seed > .5); hand(-1.2, w ? 3 : -1.4 - step * 1.6, w ? -1.6 : 4.2); if (act === "watch" && w) pill(c, "#a8dcff", 2.6, by - 3.4, 1.2, 1.9, .3); if (p.job === "office" && p.seed > .4) pill(c, s("#7d5338"), .4 + step * 1.6, by + 4.4, 2.6, 2, .5); if (p.bubble === "phone") pill(c, "#a8dcff", 1.6, by + 1.4, 1, 1.6, .3); }
  if (p.quirk === "hum" || p.job === "jogger") { c.strokeStyle = s("#ffffff"); c.lineWidth = .5; c.beginPath(); c.arc(0, hy - .2, 2.2, Math.PI * 1.1, TAU * .95); c.stroke(); ball(c, s("#ff6a60"), -.2, hy + .3, .7); }
  if ((p.quirk === "shade" || (wetDay && p.seed > .35)) && !ride && !p.cop) { const q = s(["#ea6a5c", "#5f9cec", "#ffd34a", "#9a70d0", "#4fb8b0"][p.seed * 5 | 0]); line(c, s("#6a6478"), .4, 1.6, by + 2, .6, hy - 5); c.fillStyle = q; c.beginPath(); c.arc(.4, hy - 1.8, 4.6, Math.PI * 1.04, Math.PI * 1.96); c.quadraticCurveTo(3, hy - 3, 1.9, hy - 1.9); c.quadraticCurveTo(.4, hy - 3, -1.2, hy - 1.9); c.quadraticCurveTo(-2.4, hy - 3, -4.1, hy - 2.4); c.fill(); }
  c.restore();
}
function drawPet(c, a, sx, sy, t) {
  const s = shade, w = a.walk ? Math.sin(t * 14 + a.seed * 9) : 0; c.save(); c.translate(sx, sy); if (a.dir < 0) c.scale(-1, 1);
  if (a.kind === "bird") { const z = (a.z ?? 0) * 3, f = Math.sin(t * 16 + a.seed * 9) * 1.8; if (z > 0) { line(c, s("#eef0f5"), .9, -2.6, -z - 1 - f, 0, -z - 1, 2.6, -z - 1 - f); ball(c, s("#d2d7e0"), 0, -z - 1, 1.1, .7); } else { ball(c, s("#a4abbd"), 0, -1.3, 1.4, 1); const q = Math.sin(t * 6 + a.seed * 30) > .6 ? 1.4 : 0; ball(c, s("#7c8499"), 1.2, -2.3 + q, .7); } c.restore(); return; }
  ball(c, "rgba(30,24,70,.2)", 0, 0, 2.6, .9); const col = s(a.color), dark = s(mix(a.color, "#2a2550", .25)), cat = a.kind === "cat";
  if (cat && a.nap > 0) { ball(c, col, 0, -1.2, 2.3, 1.4); ball(c, dark, 1.6, -1.6, 1); line(c, dark, .7, -2, -.8, -.4, -.2, 1, -.4); c.restore(); return; }
  const n = a.sniff > 0 ? 2 : 0; for (const [x, q] of [[-1.6, w], [1.2, -w]]) line(c, dark, .8, x, -1.8, x + q * .8, -.2); pill(c, col, -2.4, -3.4, 4.8, 2.1, 1); ball(c, col, 2.6, -4 + n, cat ? 1.2 : 1.4); if (cat) { poly(c, col, [1.7, -4.7 + n, 2, -6 + n, 2.7, -5 + n]); poly(c, col, [2.7, -5 + n, 3.4, -6 + n, 3.6, -4.6 + n]); line(c, col, .7, -2.2, -3, -3.4, -4.4, -3 + w * .3, -6); } else { ball(c, dark, 1.8, -4 + n, .7, 1.2); ball(c, col, 3.7, -3.7 + n, .8, .6); ball(c, "#2b2140", 4.3, -3.9 + n, .3); line(c, col, .9, -2.2, -3, -3.4, -4.6 + Math.sin(t * 18) * .6); } ball(c, "#2b2140", 3, -4.3 + n, .25); c.restore();
}
export function portrait(p) { const k = canvas(96, 108), c = k.getContext("2d"), n = nightLv, f = fine; nightLv = 0; fine = true; c.scale(7.4, 7.4); drawPerson(c, { ...p, dir: 1, bubble: null }, 5.6, 13.4, 0, false, ["nap", "in", "go"].includes(p.act) ? "stand" : p.act); nightLv = n; fine = f; return k.toDataURL(); }

// ---- 出事現場的演出 ----
const actor = (i, over = {}) => ({ seed: i * .137 % 1, dir: i % 2 ? 1 : -1, speed: 1.4, quirk: "", job: "", shirt: ["#ea6a5c", "#5f9cec", "#f5cb5c", "#6fc488", "#5a5070", "#f0ece2"][i % 6], pants: "#3f3c58", skin: ["#f4cfae", "#dba67c"][i % 2], hair: "#2f2548", ...over });
const thief = { shirt: "#3a3750", hair: "#201d33", skin: "#e0b890", pants: "#26233a" };
function smoke(c, x, y, t, n = 9, dark) { for (let i = 0; i < n; i++) { const q = (t * .3 + i / n) % 1; c.globalAlpha = .5 * (1 - q); ball(c, dark ? "#5a5468" : "#f4f1f8", x + Math.sin(i * 2 + q * 5) * 4 + q * 10, y - q * 48, 2 + q * 5); } c.globalAlpha = 1; }
function flame(c, x, y, t, i) { const h = 8 + Math.sin(t * 11 + i * 2) * 3, q = Math.sin(t * 8 + i) * 1.2; for (const [k, col] of [[1, "#ff6a2e"], [.66, "#ffb63a"], [.34, "#fff2ac"]]) { c.fillStyle = col; c.beginPath(); c.moveTo(x - 3.4 * k, y); c.quadraticCurveTo(x - 4 * k, y - h * k * .6, x + q * k, y - h * k * 1.3); c.quadraticCurveTo(x + 4 * k, y - h * k * .6, x + 3.4 * k, y); c.quadraticCurveTo(x, y + 1.4 * k, x - 3.4 * k, y); c.fill(); } }
function scene(c, s, t, wetDay) {
  const X = px(s.x, s.y), Y = py(s.x, s.y), man = (i, dx, dy, act, mv, over) => drawPerson(c, actor(i, over), X + dx, Y + dy, t, mv, act, wetDay), f = s.fx, S = Math.sin, C = Math.cos;
  if (f === "fire") { halo(c, "#ff7a2a", X, Y - 14, 34, 22); for (let i = 0; i < 5; i++) flame(c, X - 14 + i * 7, Y - 11 - (i % 2) * 4, t, i); smoke(c, X, Y - 20, t, 12, true); if (s.busy) for (let i = 0; i < 12; i++) { const q = (t * 1.6 + i / 12) % 1; ball(c, "#a6e4ff", X + 18 - q * 24, Y - 4 - S(q * 3.1) * 16, 1.1); } }
  else if (f === "fight") { for (let i = 0; i < 10; i++) { const a = i * .63 + t * 5, q = 7 + S(t * 9 + i) * 3; ball(c, i % 2 ? "#f6eee2" : "#ddd3c6", X + C(a) * q, Y - 6 + S(a) * q * .5, 4); } for (let i = 0; i < 3; i++) { const a = t * 7 + i * 2.1; ball(c, ["#f4cfae", "#ea6a5c", "#5f9cec"][i], X + C(a) * 11, Y - 7 + S(a) * 6, 1.6); star(c, "#ffd34a", X + C(-a) * 13, Y - 13 + S(a) * 4, 2); } }
  else if (f === "crowd") for (let i = 0; i < 9; i++) man(i, -14 + i % 3 * 12 - (i / 3 | 0) * 6, -8 + (i / 3 | 0) * 6 + i % 3 * 3, i % 2 ? "protest" : "play", false);
  else if (f === "thief") { const a = t * 1.7; man(1, C(a) * 18, S(a) * 8, "", true, { ...thief, dir: S(a) > 0 ? -1 : 1, speed: 3 }); ball(c, "#e2c06a", X + C(a) * 18 + (S(a) > 0 ? 3 : -3), Y + S(a) * 8 - 6, 2.4); }
  else if (f === "race") { const a = t * 2.4, k = Math.floor(((a / 1.5708) % 4 + 4) % 4); for (let i = 1; i < 7; i++) { c.globalAlpha = .4 - i * .05; ball(c, "#f7f5fa", X + C(a - i * .25) * 17, Y + S(a - i * .25) * 8 - 1 - i, 2.4 + i * .5); } c.globalAlpha = 1; c.drawImage(texture(car("sedan", "#e8486f", [1, 2, 3, 0][k]), fine ? 4 : 2, nightLv > 5), X + C(a) * 17 - 23, Y + S(a) * 8 - 29, 46, 42); }
  else if (f === "drunk") { man(2, S(t * 2) * 4, 2, S(t) > 0 ? "protest" : "", true, { shirt: "#f0ece2" }); if (S(t * 3) > 0) bubble(c, "!", X + 8, Y - 12); }
  else if (f === "box") { const on = S(t * 8) > 0; box(c, s.x - .8, s.y - .8, 1.6, 1.6, 6, ["#ecc48c", "#c99a62", "#a37748"]); if (on) halo(c, "#ff3b3b", X, Y - 8, 9, 9); ball(c, on ? "#ff4a4a" : "#6a2f38", X, Y - 8, 1.1); if (on) bubble(c, "!", X, Y - 13); }
  else if (f === "music") { for (const q of [-12, 7]) { pill(c, "#2f2b4a", X + q, Y - 12, 6.4, 12, 1); ball(c, "#a7a2c4", X + q + 3.2, Y - 4, 2 + (S(t * 9) > 0 ? .5 : 0)); ball(c, "#a7a2c4", X + q + 3.2, Y - 9, 1.2); } for (let i = 0; i < 4; i++) man(i, -9 + i * 6, 3 + i % 2 * 3, "dance", false, { shirt: "#ef6fae" }); bubble(c, "note", X + S(t * 2) * 6, Y - 16); }
  else if (f === "leak") { ball(c, "#92d6ee", X, Y, 13, 6); for (let i = 0; i < 12; i++) { const q = (t * 1.3 + i / 12) % 1; ball(c, "#d4f4ff", X + C(i * 2.4) * q * 14, Y - S(q * 3.1) * 13, 1); } }
  else if (f === "table") { box(c, s.x - .7, s.y - .7, 1.4, 1.4, 3, ["#6fc08c", "#8a6044", "#6b4934"]); [[-9, -2], [8, -2], [0, 7], [0, -7]].forEach(([a, b], i) => man(i, a, b, "chess", false)); if (S(t * 2) > .6) bubble(c, "$", X, Y - 12); }
  else if (f === "live") { man(3, 0, 0, "dance", false, { shirt: "#ff8cbc" }); line(c, "#565270", .8, X + 10.4, Y, X + 10.4, Y - 10); c.strokeStyle = "#fff6cf"; c.lineWidth = 1.3; c.beginPath(); c.arc(X + 10.4, Y - 12, 2.8, 0, TAU); c.stroke(); halo(c, "#fff0b0", X + 8, Y - 10, 12, 9); }
  else { flat(c, s.x - .9, s.y - .9, 1.8, 1.8, "#faf7f0"); [[-9, 2], [7, 4], [2, -6]].forEach(([a, b]) => { poly(c, "#ffd34a", [X + a - 2, Y + b, X + a + 2, Y + b, X + a + 1.2, Y + b - 3.4, X + a - 1.2, Y + b - 3.4]); }); if (S(t * 2.2) > .5) bubble(c, "?", X, Y - 6); }
}
const star = (c, col, x, y, r) => { const p = []; for (let i = 0; i < 10; i++) { const a = i * .628 - 1.57, q = i % 2 ? r * .45 : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); } poly(c, col, p, false); };
const tape = (c, s) => { const p = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => [px(s.x + a, s.y + b), py(s.x + a, s.y + b)]); p.forEach(([a, b], i) => { const [e, f] = p[(i + 1) % 4]; line(c, "#ffd34a", 1.4, a, b - 5, e, f - 5); c.setLineDash([2.4, 2.4]); c.lineCap = "butt"; line2(c, "#2f2b4a", 1, a, b - 5, e, f - 5); c.setLineDash([]); ball(c, "rgba(30,24,70,.22)", a, b, 2, .9); poly(c, "#f0684a", [a - 1.5, b, a + 1.5, b, a + .5, b - 6.4, a - .5, b - 6.4]); }); };
const line2 = (c, col, w, a, b, e, f) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a, b); c.lineTo(e, f); c.stroke(); };

// ---- 一整格畫面。view＝鏡頭看到的範圍；k＝世界一點等於畫布幾點 ----
export function paintCity(c, city, w, view, { t, night, safe, jobs = [], cars = [], pick = null, rain = 0, far = false }) {
  const { x: vx, y: vy, w: vw, h: vh, k } = view, inside = (x, y, a = 40, b = 40) => x > vx - a && x < vx + vw + a && y > vy - b && y < vy + vh + b; nightLv = Math.round(night * 10); fine = k > 1.7; const near = k > 2.3; budget = performance.now() + 5; clip = null;
  c.setTransform(1, 0, 0, 1, 0, 0); const sea = c.createLinearGradient(0, 0, 0, c.canvas.height); sea.addColorStop(0, mix("#5cb8dc", "#18205a", Math.round(night * 20) / 20 * .85)); sea.addColorStop(1, mix("#3f9ccb", "#101640", Math.round(night * 20) / 20 * .85)); c.fillStyle = sea; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(k, 0, 0, k, -vx * k, -vy * k); c.imageSmoothingQuality = near ? "low" : "medium";
  const S = Math.sin, C = Math.cos, both = (it, x, y) => { if (night < 1) c.drawImage(pickTexture(it, near, false), x, y, it.w, it.h); if (night > 0) { c.globalAlpha = night; c.drawImage(pickTexture(it, near, true, it.house ? it.at ? Math.round(safe[it.at] / 8) : 12 : 0), x, y, it.w, it.h); c.globalAlpha = 1; } };
  // 海浪、船
  c.strokeStyle = "rgba(255,255,255,.34)"; c.lineWidth = far ? 1.3 : .9; c.lineCap = "round"; c.globalAlpha = 1 - night * .7; c.beginPath(); for (let j = Math.floor(vy / 24); j * 24 < vy + vh; j++) for (let i = Math.floor(vx / 52); i * 52 < vx + vw; i++) { const q = S(i * 12.9 + j * 78.2) * 43758.5, f = q - Math.floor(q), a = S(t * .9 + f * 20); if (a > -.2) { const x = i * 52 + f * 40 + a * 4, y = j * 24 + f * 14, e = 4 + a * 3; c.moveTo(x - e, y); c.quadraticCurveTo(x - e / 2, y - 1.6, x, y); c.quadraticCurveTo(x + e / 2, y - 1.6, x + e, y); } } c.stroke(); c.globalAlpha = 1;
  for (let i = 0; i < 4; i++) { const q = (t * (.9 + i * .25) + i * 47) % 190 - 25, bx = i % 2 ? q : 142 + i * 5, by = i % 2 ? 142 + i * 4 : 165 - q; if (!inside(px(bx, by), py(bx, by))) continue; const l = i % 2, wd = l ? 5 : 2, dp = l ? 2 : 5; for (let e = 1; e < 6; e++) { c.globalAlpha = .4 - e * .06; ball(c, "#ffffff", px(bx + (l ? -e * 1.4 : 1), by + (l ? 1 : e * 1.4 + 4)), py(bx + (l ? -e * 1.4 : 1), by + (l ? 1 : e * 1.4 + 4)), 2 + e * .7, 1 + e * .2); } c.globalAlpha = 1; box(c, bx, by, wd, dp, 4.4, ["#f0d2a8", "#d4574a", "#a03c42"].map(shade)); box(c, bx + wd * .3, by + dp * .3, wd * .35, dp * .35, 6, ["#ffffff", "#eef3f8", "#bccad8"].map(shade), 4.4); if (night > .4) halo(c, "#ffe9a0", px(bx + wd / 2, by + dp / 2), py(bx + wd / 2, by + dp / 2, 12), 10, 8); }
  for (const it of city.tiles) if (it.ox < vx + vw && it.ox + it.w > vx && it.oy < vy + vh && it.oy + it.h > vy) both(it, it.ox, it.oy);
  if (night > .3) { c.globalAlpha = (night - .3) * .9; for (const [x, y] of city.lamps) if (inside(x, y)) halo(c, "#ffc766", x, y, 24, 12); c.globalAlpha = 1; }
  // 水面反光、噴水池
  for (const l of LOTS) { const x = l.x + l.w / 2, y = l.y + l.d / 2, X = px(x, y), Y = py(x, y); if (!inside(X, Y)) continue; if (l.type === "~") for (let i = 0; i < 3; i++) { const q = S(t + i * 2 + l.id); if (q > 0) { c.globalAlpha = q * .7; line(c, shade("#c4eefa"), .8, X - 14 + i * 11 + q * 3, Y - 6 + i * 5, X - 8 + i * 11 + q * 3, Y - 6 + i * 5); c.globalAlpha = 1; } } if (l.type === "G") for (let i = 0; i < 12; i++) { const q = (t * .9 + i / 12) % 1; ball(c, shade("#eafaff"), X + C(i * 2.2) * q * 8, Y - 2 - S(q * 3.1) * 12, .8); } }
  if (pick && (pick.act !== "in" || pick.path.length)) { const q = S(t * 5) * .8; c.strokeStyle = "#ffd34a"; c.lineWidth = 1.3; c.beginPath(); c.ellipse(px(pick.x, pick.y), py(pick.x, pick.y), 6 + q, 3 + q / 2, 0, 0, TAU); c.stroke(); }
  // 出事的地方：地上紅圈往外擴
  for (const { x, y, urgent } of jobs) for (const o of [0, .5]) { const q = (t * .6 + o) % 1; c.globalAlpha = 1 - q; c.strokeStyle = urgent ? "#ff3b4e" : "#ffc81f"; c.lineWidth = far ? 3 : 1.8; c.beginPath(); c.ellipse(px(x, y), py(x, y), 14 + q * 40, 7 + q * 20, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  for (const q of cars) if (q.path.length) { c.setLineDash(far ? [6, 5] : [4, 3.6]); c.lineDashOffset = -t * 14; c.strokeStyle = q.on ? "#ffffff" : "#3f7dff"; c.lineWidth = far ? 3 : 1.7; c.lineJoin = c.lineCap = "round"; c.beginPath(); c.moveTo(px(q.x, q.y), py(q.x, q.y)); for (const [x, y] of q.path) c.lineTo(px(x, y), py(x, y)); c.stroke(); c.setLineDash([]); }

  const list = []; for (const it of city.still) { const q = it.house ? it : it.it; if (it.x < vx + vw && it.x + q.w > vx && it.y < vy + vh && it.y + q.h > vy) list.push(it); }
  const add = (d, x, y, draw, a = 14, b = 20) => { if (inside(x, y, a, b)) list.push({ d, x, y, draw }); };
  for (const p of w.people) if (p.act !== "in" || p.path.length) add(p.x + p.y, px(p.x, p.y), py(p.x, p.y), (x, y) => drawPerson(c, p, x, y, t, p.path.length > 0 && !(p.hold > 0), p.path.length ? "" : p.act, rain > 0));
  if (!far || k > .7) for (const a of w.pets) if (!a.hidden) add(a.x + a.y + (a.z > 0 ? 20 : 0), px(a.x, a.y), py(a.x, a.y), (x, y) => drawPet(c, a, x, y, t));
  for (const q of w.cars) add(q.x + q.y, px(q.x, q.y), py(q.x, q.y), (x, y) => both(car(q.kind, q.color, q.dir), x - 23, y - 29), 24, 30);
  if (w.truck.on) add(w.truck.x + w.truck.y, px(w.truck.x, w.truck.y), py(w.truck.x, w.truck.y), (x, y) => { both(car("truck", "#ffd23a", (w.truck.dx ?? 0) > 0 ? 0 : w.truck.dx < 0 ? 2 : w.truck.dy < 0 ? 3 : 1), x - 23, y - 29); bubble(c, "note", x + S(t * 3) * 2, y - 16); }, 24, 34);
  for (const s of jobs) if (s.fx) add(s.x + s.y, px(s.x, s.y), py(s.x, s.y), () => { if (s.busy) tape(c, s); scene(c, s, t, rain > 0); }, 44, 60);
  cars.forEach((q, i) => { const X = px(q.x, q.y) + (q.dx ?? 0), Y = py(q.x, q.y) + (q.dy ?? 0); add(q.x + q.y + .2, X, Y, () => {
    const a = Math.floor(t * 7 + i) % 2, on = q.path.length || q.busy; both(q.boss ? car("sedan", "#2f4a90", q.face ?? 1) : car("police", "#f8f7ff", q.face ?? 1), X - 23, Y - 29);
    if (q.boss) { if (q.busy) smoke(c, X, Y - 6, t, 7); return; }
    if (on) halo(c, a ? "#ff3048" : "#3a80ff", X, Y - 7, 20, 14);
    if (!q.path.length && q.who) { const g = t * .8 + i * 2, mv = q.busy && S(g) > -.4; drawPerson(c, { ...actor(i), cop: true, shirt: "#4a70cc", pants: "#26335a", skin: q.who.skin, hair: q.who.hair, dir: C(g) > 0 ? 1 : -1 }, X + 13 + (mv ? S(g) * 6 : 0), Y + 7 + (mv ? C(g) * 3 : 0), t, mv, "", false); }
  }, 40, 40); });
  // 摩天輪
  for (const l of LOTS) if (l.type === "R" && l.a === 1 && l.b === 1) add(l.x + l.y + 11, px(l.x + 4, l.y + 4), py(l.x + 4, l.y + 4), (x, y) => { const cy = y - 46, R = 34, col = shade("#8a6fd0"); line(c, shade("#6d62a8"), 2, x - 13, y, x, cy, x + 13, y); for (let i = 0; i < 8; i++) { const a = i * .785 + t * .25; line(c, shade("#b9aee6"), .7, x, cy, x + C(a) * R, cy + S(a) * R); } for (const r of [R, R - 4]) { c.strokeStyle = col; c.lineWidth = r === R ? 2 : .9; c.beginPath(); c.arc(x, cy, r, 0, TAU); c.stroke(); } if (night > .4) for (let i = 0; i < 32; i++) ball(c, ["#ff6fae", "#5fe3ff", "#ffd34a"][(i + (t * 6 | 0)) % 3], x + C(i / 5.093) * R, cy + S(i / 5.093) * R, 1.3); ball(c, shade("#ffd34a"), x, cy, 2.6); for (let i = 0; i < 8; i++) { const a = i * .785 + t * .25, gx = x + C(a) * R, gy = cy + S(a) * R, q = shade(["#ff6a60", "#ffd34a", "#4fc9b8", "#6b9cff"][i % 4]); pill(c, q, gx - 3.4, gy, 6.8, 6, 2); pill(c, night > .5 ? "#fff0b8" : "#dff4ff", gx - 2.4, gy + 1, 4.8, 2.4, .8); } }, 44, 90);
  // 擋到現場或你正在看的人的房子變半透明
  const watch = [...jobs, ...cars.filter(q => q.boss), ...(pick && (pick.act !== "in" || pick.path.length) ? [pick] : [])].map(q => [px(q.x, q.y), py(q.x, q.y), q.x + q.y]);
  list.sort((a, b) => a.d - b.d); for (const it of list) if (it.draw && !it.house) it.draw(it.x, it.y); else if (it.house) { if (!far && watch.some(([a, b, e]) => e < it.d && Math.abs(a - it.cx) < 44 && b > it.cy - it.high && b < it.cy + 14)) { c.globalAlpha = .26; c.drawImage(pickTexture(it, near, night > .5, it.at ? Math.round(safe[it.at] / 8) : 12), it.x, it.y, it.w, it.h); c.globalAlpha = 1; } else both(it, it.x, it.y); } else both(it.it, it.x + (it.sway !== undefined ? S(t * 1.3 + it.sway * 6) * .35 : 0), it.y);
  for (const l of LOTS) { const X = px(l.x + 3.5, l.y + 3.5), Y = py(l.x + 3.5, l.y + 3.5); if (!inside(X, Y, 60, 140)) continue;
    if (l.type === "K") { const q = S(t * .5 + l.id) * .5 + .5, hx = l.x + 2.5 + q * 5, z = 20 + S(t * .8) * 18; line(c, shade("#565270"), .7, px(hx, l.y + 2.3), py(hx, l.y + 2.3, 66), px(hx, l.y + 2.3), py(hx, l.y + 2.3, z)); box(c, hx - 1, l.y + 1.6, 2, 1.4, 5, ["#f0a27c", "#d4694c", "#a04a3a"].map(shade), z - 5); }
    if (l.type === "M") smoke(c, px(l.x + l.w / 2, l.y + l.d), py(l.x + l.w / 2, l.y + l.d, 5), t * .6, 5); if (l.type === "s" && l.id % 2) smoke(c, px(l.x + 5, l.y + 2.5), py(l.x + 5, l.y + 2.5, 16), t + l.id, 4);
    if (l.beacon && S(t * 2 + l.id) > .3) { halo(c, "#ff3b4e", l.beacon[0], l.beacon[1], 6, 6); ball(c, "#ff5a68", ...l.beacon, 1.2); } if (l.flag) { const [a, b] = l.flag, q = i => S(t * 5 + i) * 1.3; c.fillStyle = shade("#ec5548"); c.beginPath(); c.moveTo(a, b); c.quadraticCurveTo(a + 4, b - 1 + q(0), a + 11, b + q(1.4)); c.lineTo(a + 11, b + 6.4 + q(1.4)); c.quadraticCurveTo(a + 4, b + 5.6 + q(0), a, b + 6.6); c.fill(); }
  }
  // 夜市燈籠串
  for (const y of [84, 109]) { const spot = i => { const x = 71 + i * 1.05; return [px(x, y), py(x, y, 24 - S(i % 13 / 12 * 3.14) * 6)]; }; if (inside(...spot(13), 90, 60)) { line(c, shade("#5a4a5c"), .4, ...Array.from({ length: 26 }, (_, i) => spot(i)).flat()); for (let i = 0; i < 26; i++) { const [X, Y] = spot(i); if (night > .3) { c.globalAlpha = night * .5; halo(c, "#ff8a4a", X, Y + 1.6, 8, 8); c.globalAlpha = 1; } ball(c, i % 3 ? "#ff6250" : "#ffc94a", X, Y + 1.8, 1.7, 2); ball(c, "rgba(255,255,255,.45)", X - .5, Y + 1.1, .5); } } }
  for (const q in safe) if (safe[q] < 30) { const [x, y] = { bank: [45, 30], port: [84, 40], old: [30, 90], night: [106, 100] }[q]; if (inside(px(x, y), py(x, y), 60, 80)) { flame(c, px(x, y), py(x, y), t, 1); smoke(c, px(x, y), py(x, y, 8), t, 10, true); } }
  // 泡泡最後畫，不會被房子擋住；跟著看的人頭上有箭頭
  if (pick) { const X = px(pick.x, pick.y), Y = py(pick.x, pick.y) - 14 + S(t * 6) * .8 - ((pick.bubble || pick.called) && !far ? 12 : 0); c.strokeStyle = "rgba(43,39,72,.8)"; c.lineWidth = .8; c.lineJoin = "round"; c.fillStyle = "#ffd34a"; c.beginPath(); c.moveTo(X - 3.4, Y - 5); c.lineTo(X + 3.4, Y - 5); c.lineTo(X, Y); c.closePath(); c.fill(); c.stroke(); }
  if (!far) for (const p of w.people) if ((p.bubble || p.called) && (p.act !== "in" || p.path.length)) { const X = px(p.x, p.y), Y = py(p.x, p.y); if (inside(X, Y)) p.called ? bubble(c, "tell", X, Y - 12 + S(t * 4 + p.id) * .8, true) : bubble(c, p.bubble, X, Y - 12); }
  city.puffs = city.puffs.filter(q => t - q.t < 2.4 && t >= q.t); for (const q of city.puffs) { const e = (t - q.t) / 2.4, X = px(q.x, q.y), Y = py(q.x, q.y); c.globalAlpha = Math.min(1, 2 - e * 2); for (let i = 0; i < 18; i++) { const x = X + C(i * 2.4) * e * 34, y = Y - 14 - S(e * 3.1) * 26 + S(i * 2.4) * e * 16; q.good ? star(c, ["#ffd34a", "#6fe0a8", "#ff8fc0", "#8fc4ff"][i % 4], x, y, 2.6) : ball(c, ["#7a7488", "#5a5468"][i % 2], x, y, 2.4); } c.save(); c.translate(X, Y - 14 - e * 26); c.scale(2, 2); bubble(c, q.good ? "ok" : "no", 0, 0); c.restore(); c.globalAlpha = 1; }
  // 天氣和雲
  const dusk = night * (1 - night) * 4; if (dusk > .05) { c.globalAlpha = dusk * .2; dot(c, "#ff8a4a", vx, vy, vw, vh); c.globalAlpha = 1; }
  if (rain > 0) { c.globalAlpha = .18 * rain; dot(c, "#2a3568", vx, vy, vw, vh); c.globalAlpha = .5 * rain; c.strokeStyle = "#dcedff"; c.lineWidth = 1.1 / k; c.beginPath(); const n = Math.min(420, vw * vh / 700); for (let i = 0; i < n; i++) { const q = i * 97.13 % 1, x = vx + (((i * 137.5 - t * 60) % vw) + vw) % vw, y = vy + (i * 71.3 + t * (260 + q * 90)) % vh; c.moveTo(x, y); c.lineTo(x - 1.4, y + 6); } c.stroke(); c.globalAlpha = 1; }
  if (far) for (let i = 0; i < 6; i++) { const X = (t * (5 + i) + i * 263) % 1700 - 300, Y = 40 + i * 131 % 620; c.globalAlpha = .09; cloud(c, "#101440", X + 40, Y + 90); c.globalAlpha = .5 * (1 - night * .75); cloud(c, "#ffffff", X, Y); c.globalAlpha = 1; }
}
const cloud = (c, col, x, y) => { c.fillStyle = col; c.beginPath(); for (const [a, b, r] of [[16, 10, 13], [38, 2, 19], [62, 6, 16], [84, 12, 11]]) { c.moveTo(x + a + r, y + b); c.arc(x + a, y + b, r, 0, TAU); } c.rect(x + 14, y + 10, 72, 13); c.fill("nonzero"); };

// ---- 頭像：在 24×24 的格子裡畫，輸出 4 倍大 ----
const cache = {};
export function face(id, look) {
  if (cache[id]) return cache[id];
  const k = canvas(120, 120), c = k.getContext("2d"); c.scale(5, 5); const h = look.hair, sk = look.skin, dk = mix(h, "#1a1430", .3), I = "#2b2140";
  const bg = c.createLinearGradient(0, 0, 0, 24); bg.addColorStop(0, "#93a5dc"); bg.addColorStop(1, "#6a7ab8"); c.fillStyle = bg; c.fillRect(0, 0, 24, 24);
  if (look.style === "tail") { c.fillStyle = dk; c.beginPath(); c.moveTo(17, 6); c.quadraticCurveTo(24, 8, 21, 18); c.quadraticCurveTo(18, 17, 17, 11); c.fill(); }
  if (look.style === "bun") { ball(c, dk, 12, 3, 3.4); ball(c, mix(h, "#ffffff", .15), 11.2, 2.4, 1.6); }
  if (look.style === "bob") pill(c, dk, 4, 4, 16, 14.4, 6);
  pill(c, look.top, 3.4, 18.2, 17.2, 10, 4.6); poly(c, mix(look.top, "#ffffff", .25), [8.6, 18.4, 12, 21.6, 15.4, 18.4, 14, 17.6, 10, 17.6], false); pill(c, mix(sk, "#8a3f3a", .16), 10, 14.6, 4, 4.6, 1.8);
  if (look.tie) { poly(c, "#fffaf2", [9.4, 18.2, 14.6, 18.2, 12, 23], false); poly(c, look.tie, [11.3, 19, 12.7, 19, 13.2, 23.4, 12, 24, 10.8, 23.4], false); } else star(c, "#ffd34a", 6.6, 21.4, 1.3);
  ball(c, sk, 5.8, 11.4, 1.3, 1.7); ball(c, sk, 18.2, 11.4, 1.3, 1.7); pill(c, sk, 6, 4.4, 12, 13, 5.6); ball(c, "rgba(238,110,100,.32)", 8.2, 13.4, 1.5, .9); ball(c, "rgba(238,110,100,.32)", 15.8, 13.4, 1.5, .9);
  for (const x of [9.2, 14.8]) { ball(c, I, x, 11.3, .95, 1.2); ball(c, "#ffffff", x + .3, 10.9, .33); line(c, dk, .6, x - 1.1, 9.1, x + 1.1, 8.9); } line(c, mix(sk, "#8a3f3a", .4), .5, 12, 12.4, 12.2, 13.2); c.strokeStyle = "#a8485a"; c.lineWidth = .7; c.lineCap = "round"; c.beginPath(); c.arc(12, 13.7, 1.7, .35, 2.8); c.stroke();
  const cap = (col, y, low) => { c.fillStyle = col; c.beginPath(); c.moveTo(5.4, low); c.quadraticCurveTo(4.6, y, 12, y); c.quadraticCurveTo(19.4, y, 18.6, low); c.quadraticCurveTo(17.6, 6.8, 14, 7); c.quadraticCurveTo(9, 7.4, 7.6, 7.2); c.quadraticCurveTo(6.4, 8, 5.4, low); c.fill(); };
  if (look.style === "buzz") { c.globalAlpha = .85; cap(h, 3, 8.6); c.globalAlpha = 1; } else cap(h, 2, look.style === "bob" ? 14.6 : 10.6);
  if (look.style === "spike") for (let i = 0; i < 5; i++) poly(c, h, [5.6 + i * 2.5, 5, 8.6 + i * 2.5, 4.6, 7.6 + i * 2.8, .4 + Math.abs(i - 2) * .5]); if (look.style === "mop") for (const [x, y, r] of [[7, 5.4, 2.8], [10.6, 3.8, 3], [14.6, 4.2, 3], [17, 6, 2.4], [9, 7.2, 1.9], [13.4, 7, 2]]) ball(c, h, x, y, r);
  c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = .9; c.beginPath(); c.arc(11.4, 9, 5.6, 3.9, 4.7); c.stroke();
  if (look.glasses) { c.strokeStyle = I; c.lineWidth = .7; for (const x of [9.1, 14.9]) { c.beginPath(); c.roundRect(x - 2.2, 9.3, 4.4, 3.9, 1.5); c.fillStyle = "rgba(255,255,255,.22)"; c.fill(); c.stroke(); } line(c, I, .7, 11.3, 10.8, 12.7, 10.8); }
  return cache[id] = k.toDataURL();
}
