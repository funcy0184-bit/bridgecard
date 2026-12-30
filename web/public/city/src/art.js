// 程式畫的像素大城市：地面、房子、車、居民、演出、頭像。沒有任何圖檔
// 一個地圖單位＝橫向 4 點。房子都先畫成小圖（白天、晚上各一張），每格畫面再照前後順序擺上去
import { canvas } from "../../hub/pixel.js";
import { LOTS, ROADS, MID, dice } from "./layout.js";

export const W = 1120, H = 750;
const CX = 560, CY = 170;
export const px = (x, y) => CX + (x - y) * 4, py = (x, y, z = 0) => CY + (x + y) * 2 - z;
// 地圖座標 ↔ 畫面百分比（圖釘、頭像都用這個擺）
export const place = (x, y, z = 0) => ({ left: px(x, y) / W * 100, top: py(x, y, z) / H * 100 });
export const unplace = (u, v) => { const a = (u * W - CX) / 4, b = (v * H - CY) / 2; return [(a + b) / 2, (b - a) / 2]; };
export const CENTER = { bank: place(14, 14, 60), port: place(118, 14), old: place(14, 118), night: place(119, 119) };
const dot = (c, col, x, y, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };

// ---- 等角積木 ----
function flat(c, x, y, w, d, col, z = 0) {
  c.fillStyle = col; const x0 = Math.round(px(x, y + d)), y0 = py(x, y + d, z), a = Math.round(d * 4), b = Math.round(w * 4);
  for (let i = 0; i < a + b; i++) { const t = i < a ? y0 - i / 2 : y0 - a / 2 + (i - a) / 2, u = i < b ? y0 + i / 2 : y0 + b / 2 - (i - b) / 2, k = Math.floor(t); c.fillRect(x0 + i, k, 1, Math.max(1, Math.floor(u) - k + 1)); }
}
function box(c, x, y, w, d, h, [top, left, right], z = 0) {
  const a = Math.round(w * 4), b = Math.round(d * 4), x0 = Math.round(px(x, y + d)), y0 = py(x, y + d, z), y1 = y0 + a / 2;
  c.fillStyle = left; for (let i = 0; i < a; i++) c.fillRect(x0 + i, Math.floor(y0 + i / 2) - h, 1, h + 1);
  c.fillStyle = right; for (let i = 0; i < b; i++) c.fillRect(x0 + a + i, Math.floor(y1 - i / 2) - h, 1, h + 1);
  flat(c, x, y, w, d, top, z + h);
}
// 牆上的一塊：side 0＝左面、1＝右面；u＝離左緣幾點，v＝離地幾點
function wall(c, b, side, u, v, w, h, col) {
  const [x, y, bw, bd, z] = b, x0 = Math.round(side ? px(x + bw, y + bd) : px(x, y + bd)), y0 = side ? py(x + bw, y + bd, z) : py(x, y + bd, z);
  c.fillStyle = col; for (let i = u; i < u + w; i++) c.fillRect(x0 + i, Math.floor(y0 + (side ? -i : i) / 2) - v - h, 1, h);
}
const mix = (a, b, k) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
const trio = col => [mix(col, "#ffffff", .22), mix(col, "#2b2a55", .12), mix(col, "#1f1d4a", .36)];
const NIGHT = "#12103c";
function toNight(k, a = .6) { const n = canvas(k.width, k.height), c = n.getContext("2d"); c.drawImage(k, 0, 0); c.globalCompositeOperation = "source-atop"; c.globalAlpha = a; c.fillStyle = NIGHT; c.fillRect(0, 0, n.width, n.height); return n; }

// ---- 房子 ----
function build(l) {
  const { x, y, w, d } = l, r = dice(l.seed), tall = { T: 160, t: 100, Q: 110, K: 110, M: 60, S: 50 }[l.type] ?? 60;
  const ox = Math.floor(px(x, y + d)) - 14, oy = Math.floor(py(x, y)) - tall, k = canvas(Math.ceil((w + d) * 4) + 28, Math.ceil((w + d) * 2) + tall + 8), c = k.getContext("2d"), win = [], glow = [];
  c.translate(-ox, -oy);
  const pick = a => a[r() * a.length | 0], put = (b, side, u, v, ww, hh, col, on) => { wall(c, b, side, u, v, ww, hh, col); if (on) glow.push([b, side, u, v, ww, hh, on]); };
  const panes = (b, h, { sx = 5, sy = 7, ww = 3, hh = 4, from = 5, col = "#6f93b8", top = 3 } = {}) => { for (const side of [0, 1]) for (let v = from; v + hh < h - top; v += sy) for (let u = 2; u + ww < (side ? b[3] : b[2]) * 4 - 1; u += sx) { wall(c, b, side, u, v, ww, hh, side ? mix(col, "#1f1d4a", .3) : col); win.push([b, side, u, v, ww, hh, r()]); } };
  const roofBits = (bx, by, bw, bd, z) => { if (r() < .8) box(c, bx + .8, by + .8, 1.4, 1.2, 4, ["#dfe3e8", "#a9b1bd", "#858fa0"], z); if (r() < .6) box(c, bx + bw - 2.2, by + 1, 1, 1, 3, ["#c5ccd6", "#8f99a8", "#717b8c"], z); };
  if (l.type === "T") {
    const col = pick(["#7fa9d6", "#8f9fd8", "#c9c3b4", "#6fb3bd", "#a58fc9"]), h = 84 + (l.h * 40 | 0), style = r() * 3 | 0, b = [x + .3, y + .3, w - .6, d - .6, 0], low = style === 1 ? h * .62 | 0 : h;
    box(c, ...b.slice(0, 4), low, trio(col)); panes(b, low, { col: mix(col, "#e8f6ff", .45), sx: style === 2 ? 4 : 5, ww: style === 2 ? 2 : 3 });
    for (const s of [0, 1]) put(b, s, 1, 0, (s ? b[3] : b[2]) * 4 - 2 | 0, 4, "#f1ead6", "#ffe9a8");
    let top = [b[0], b[1], b[2], b[3], low];
    if (style === 1) { const b2 = [x + 1.4, y + 1.4, w - 2.8, d - 2.8, low]; box(c, ...b2.slice(0, 4), h - low, trio(col), low); panes(b2, h - low, { col: mix(col, "#e8f6ff", .45), from: 3 }); top = [...b2.slice(0, 4), h]; }
    flat(c, top[0] + .4, top[1] + .4, top[2] - .8, top[3] - .8, mix(col, "#30305c", .3), h); roofBits(...top.slice(0, 4), h);
    if (style !== 2) { const mx = top[0] + top[2] / 2, my = top[1] + top[3] / 2; dot(c, "#e9edf5", px(mx, my), py(mx, my, h + 22), 1, 22); l.beacon = [px(mx, my), py(mx, my, h + 24)]; } else { put([b[0], b[1], b[2], b[3], 0], 0, 5, h - 14, 14, 7, "#ffffff", pick(["#ff7ab8", "#6ee7ff", "#ffd34a"])); }
  } else if (l.type === "t") {
    const col = pick(["#d9b48f", "#b9c4d6", "#cf9f8f", "#a9c4b1", "#d8cda8"]), h = 38 + (l.h * 30 | 0), b = [x + .5, y + .5, w - 1, d - 1, 0]; box(c, ...b.slice(0, 4), h, trio(col)); panes(b, h, { from: 8 });
    for (let v = 6; v < h; v += 14) for (const s of [0, 1]) wall(c, b, s, 0, v, (s ? b[3] : b[2]) * 4 | 0, 1, mix(col, "#ffffff", .5)); put(b, 0, 2, 0, 8, 5, "#5b6b8c", "#ffe9a8"); roofBits(x + .5, y + .5, w - 1, d - 1, h);
    if (r() < .5) { flat(c, x + 1.6, y + 1.6, 3, 3, "#7fb069", h); dot(c, "#4e8a4a", px(x + 2.6, y + 2.6), py(x + 2.6, y + 2.6, h + 3), 3, 3); }
  } else if (l.type === "h") {
    // 老公寓：鐵皮加蓋、水塔、冷氣、曬衣服
    const col = pick(["#e3c9a4", "#d79a7c", "#c9d2c4", "#e0b5a4", "#b9a994", "#d8d0bd"]), h = 15 + (r() * 3 | 0) * 8, b = [x + .6, y + .6, w - 1.2, d - 1.2, 0]; box(c, ...b.slice(0, 4), h, trio(col));
    panes(b, h, { sx: 8, sy: 8, ww: 4, hh: 4, from: 8 }); put(b, 0, 3, 0, 4, 6, pick(["#a8433a", "#3f7a68", "#4a6aa0"])); put(b, 1, 6, 0, 9, 5, "#9aa3ad"); wall(c, b, 1, 6, 5, 9, 1, "#d8553f");
    for (let i = 0; i < 3; i++) { const s = r() < .5 ? 0 : 1, u = 6 + r() * 14 | 0, v = 6 + r() * (h - 10) | 0; wall(c, b, s, u, v, 2, 2, "#f2f2ee"); }
    const style = r(); if (style < .4) { const col2 = pick(["#c8573f", "#b5483c", "#d9774a"]); for (let i = 0; i < 6; i++) { const q = i * .42; box(c, x + .3 + q, y + .3 + q, w - .6 - q * 2, d - .6 - q * 2, 1, [mix(col2, "#ffffff", i % 2 ? .1 : .2), mix(col2, "#30204a", .15), mix(col2, "#30204a", .38)], h + i); } }
    else { if (style < .75) box(c, x + 1.2, y + 1.2, 3, 3.4, 6, pick([["#6fa8c9", "#4a7f9f", "#36637f"], ["#7fb58a", "#548a61", "#3f6d4b"], ["#d08a5f", "#a86544", "#844c34"]]), h); box(c, x + w - 2.6, y + 1.2, 1.1, 1.1, 6, ["#f0f3f6", "#b7c0ca", "#8d98a6"], h);
      for (let i = 0; i < 4; i++) dot(c, pick(["#ff8f8f", "#ffffff", "#8fc4ff", "#ffe08a"]), px(x + 2 + i * .9, y + d - 1.4), py(x + 2 + i * .9, y + d - 1.4, h + 5), 2, 3); }
  } else if (l.type === "c" || l.type === "C") {
    const cafe = l.type === "C", col = cafe ? "#f0dcc0" : pick(["#e8c1b0", "#c5d3e0", "#e5dcae", "#d2bfe0"]), h = cafe ? 13 : 20 + (r() * 2 | 0) * 8, b = [x + .5, y + .5, w - 1, d - 1, 0], neon = pick(["#ff6fae", "#5fe3ff", "#ffd34a", "#8dff9a"]); box(c, ...b.slice(0, 4), h, trio(col)); if (!cafe) panes(b, h, { from: 13, sx: 6 });
    for (const s of [0, 1]) { const n = (s ? b[3] : b[2]) * 4 | 0; put(b, s, 2, 1, n - 4, 6, "#a9dcec", "#fff0b8"); for (let u = 0; u < n; u += 2) wall(c, b, s, u, 7, 2, 3, u % 4 ? "#fff8ee" : cafe ? "#4f9a72" : "#d8553f"); if (!cafe) put(b, s, 3, 11, 12, 4, neon, neon); }
    if (!cafe) { const z = h; box(c, x + w - 1.4, y + d - .7, .5, .5, 10, [neon, neon, mix(neon, "#1f1d4a", .3)], z - 12); glow.push([[x + w - 1.4, y + d - .7, .5, .5, z - 12], 0, 0, 0, 2, 10, neon]); }
    else { box(c, x + 2, y + 2, 1.4, 1.4, 4, ["#7a4a2c", "#f5efe2", "#d8cdb8"], h); }
    roofBits(x + .5, y + .5, w - 1, d - 1, h);
  } else if (l.type === "W") {
    const col = pick(["#b86a55", "#7d95a8", "#a89a7d"]), b = [x + .1, y + .4, w - .2, d - .8, 0]; box(c, ...b.slice(0, 4), 13, trio(col)); for (let i = 0; i < 5; i++) box(c, x + .1, y + .4 + i * .55, w - .2, d - .8 - i * 1.1, 1, [mix(col, "#ffffff", .35 - i * .04), mix(col, "#ffffff", .1), mix(col, "#1f1d4a", .3)], 13 + i);
    put(b, 0, 6, 0, 12, 9, "#5a6675"); for (let v = 1; v < 9; v += 2) wall(c, b, 0, 6, v, 12, 1, "#77859a"); put(b, 0, 9, 10, 6, 2, "#ffe08a", "#ffe08a"); put(b, 1, 6, 4, 4, 4, "#8fb5cf", "#ffe9a8"); put(b, 1, 16, 4, 4, 4, "#8fb5cf");
  } else if (l.type === "B" || l.type === "K") {
    const cols = ["#d9643f", "#3f9a8a", "#d8ab3f", "#5b7fce", "#9a5fb0"]; for (const [a, b, n] of l.type === "K" ? [[.2, 4, 1], [3.8, 4.6, 1]] : [[.3, .3, 3], [.3, 2.6, 2], [.3, 4.9, 1], [4.1, .3, 2], [4.1, 2.6, 3], [4.1, 4.9, 1]]) for (let i = 0; i < Math.max(1, n - (r() < .3)); i++) { const q = pick(cols), bb = [x + a, y + b, 3.3, 1.8, i * 6]; box(c, ...bb.slice(0, 4), 6, trio(q), i * 6); for (let u = 1; u < 13; u += 2) wall(c, bb, 0, u, 1, 1, 4, mix(q, "#1f1d4a", .3)); }
    if (l.type === "K") { const Y = ["#ffb545", "#e08a2a", "#b4661f"]; box(c, x + 1, y + 1, .7, .7, 66, Y); box(c, x + 1, y + 3.2, .7, .7, 66, Y); for (let z = 8; z < 62; z += 10) box(c, x + 1.1, y + 1.6, .4, 1.7, 2, Y, z); box(c, x - 1.5, y + 1.9, 10, .8, 3, Y, 66); box(c, x + 1.4, y + 1.6, 1.4, 1.4, 6, ["#ffffff", "#7fb5d0", "#5f8fb0"], 58); }
  } else if (l.type === "S") {
    const b = [x + .3, y + .6, w - .6, d - 1.4, 0]; box(c, ...b.slice(0, 4), 24, trio("#f0dfb4")); panes(b, 24, { sx: 6, sy: 9, ww: 4, hh: 5, from: 3 }); for (const s of [0, 1]) wall(c, b, s, 0, 11, (s ? b[3] : b[2]) * 4 | 0, 1, "#d8553f"); if (l.a === 0) { box(c, x + 2.4, y + 2.4, 2, 2, 12, trio("#e8b98a"), 24); wall(c, [x + 2.4, y + 2.4, 2, 2, 24], 0, 2, 4, 4, 4, "#ffffff"); dot(c, "#33304a", px(x + 2.4, y + 4.4) + 4, py(x + 2.4, y + 4.4, 24 + 5), 1, 2); }
  } else if (l.type === "M") {
    const red = ["#e86a4a", "#c23f34", "#94302f"], tile = ["#ffb347", "#e58a2f", "#b8651f"]; box(c, x + .2, y + .2, w - .4, d - .4, 2, ["#e6dfd0", "#bdb4a4", "#9a9184"]); const b = [x + 1, y + 1, w - 2, d - 2, 2]; box(c, ...b.slice(0, 4), 14, red, 2); for (let u = 1; u < 21; u += 5) { put(b, 0, u, 0, 1, 14, "#ffd36b"); put(b, 1, u, 0, 1, 14, "#e0ac4a"); } put(b, 0, 7, 0, 7, 9, "#4a1f24", "#ff9a3a");
    for (let i = 0; i < 6; i++) { const q = i < 2 ? -.3 + i * .5 : i * .5; box(c, x + q, y + q, w - q * 2, d - q * 2, 2, tile, 16 + i * 2); } box(c, x + 1.6, y + 3.2, w - 3.2, .8, 3, ["#ff7a59", "#d8453f", "#a8332f"], 28); for (const [a, col] of [[1.6, "#5fd0a0"], [w - 1.9, "#5fc0e0"], [w / 2, "#ffe36b"]]) dot(c, col, px(x + a, y + 3.6) - 1, py(x + a, y + 3.6, 36), 3, 4);
    for (const q of [1.2, w - 1.4]) { dot(c, "#ff4d3a", px(x + q, y + d - .8), py(x + q, y + d - .8, 12), 3, 4); glow.push([[x + q, y + d - .8, 1, 0, 0], 0, 0, 8, 3, 4, "#ff7a4a"]); }
  } else if (l.type === "s") {
    const cols = pick([["#ff6a4f", "#fff3e2"], ["#ffc53d", "#fff8e2"], ["#3fbfae", "#f0fff8"], ["#ff7ab0", "#fff0f6"], ["#6f8fff", "#f0f4ff"]]); box(c, x + 1, y + 2.9, w - 2, 1, 4, ["#f2e2c4", "#a8683f", "#7d4a30"]); for (let i = 0; i < 5; i++) dot(c, pick(["#e0533f", "#f2c14e", "#6fae52", "#fff"]), px(x + 1.6 + i, y + 3.4), py(x + 1.6 + i, y + 3.4, 6), 2, 2);
    for (const q of [1, w - 1.2]) dot(c, "#6a5a5a", px(x + q, y + 3.8), py(x + q, y + 3.8, 14), 1, 14); for (let i = 0; i < 8; i++) box(c, x + .6 + i * (w - 1.2) / 8, y + 1, (w - 1.2) / 8, 2.6, 2, trio(cols[i % 2]), 14); const b = [x + .6, y + 1, w - 1.2, 2.6, 14]; glow.push([b, 0, 2, 0, 20, 2, "#ffe08a"]);
    box(c, x + 1.2, y + 1, 2.4, .3, 6, ["#fff", cols[0], cols[0]], 16); glow.push([[x + 1.2, y + 1, 2.4, .3, 16], 0, 0, 0, 9, 6, cols[0]]);
  } else if (l.type === "Q") {
    const b = [x + .2, y + .2, w - .4, d - .4, 0]; box(c, ...b.slice(0, 4), 46, ["#ffffff", "#e6ecfb", "#aebbe0"]); panes(b, 46, { sx: 6, sy: 9, ww: 4, hh: 5, from: 12, col: "#5f8fd8" }); for (const s of [0, 1]) { put(b, s, 0, 8, (s ? b[3] : b[2]) * 4 | 0, 3, "#2f62d9", "#4a86ff"); } put(b, 0, 9, 0, 9, 7, "#34518c", "#ffe9a8");
    box(c, x + 1, y + 1, w - 2, d - 2, 2, ["#6b7a9c", "#c9d4f8", "#9fb0e4"], 46); flat(c, x + 2, y + 2, 3.4, 3.4, "#ffd34a", 48); flat(c, x + 2.4, y + 2.4, 2.6, 2.6, "#6b7a9c", 48); dot(c, "#fff", px(x + 3.7, y + 3.7) - 3, py(x + 3.7, y + 3.7, 48) - 2, 1, 5); dot(c, "#fff", px(x + 3.7, y + 3.7) + 2, py(x + 3.7, y + 3.7, 48) - 2, 1, 5); dot(c, "#fff", px(x + 3.7, y + 3.7) - 2, py(x + 3.7, y + 3.7, 48), 4, 1); l.flag = [px(x + 1.2, y + d - 1), py(x + 1.2, y + d - 1, 70)]; dot(c, "#e9edf5", l.flag[0], l.flag[1], 1, 24);
  } else return null;
  const n = toNight(k), nc = n.getContext("2d"); nc.setTransform(1, 0, 0, 1, -ox, -oy); for (const g of glow) wall(nc, ...g);
  const it = { x: ox, y: oy, d: x + w / 2 + y + d / 2, day: k, dark: n, night: n, win, cx: px(x + w / 2, y + d / 2), cy: py(x + w / 2, y + d / 2), high: tall * .7, at: l.type === "Q" ? null : l.at, lit: -1, lot: l }; return it;
}
// 窗戶亮幾盞跟著治安走：越平靜，晚上越多人敢開燈
function relight(it, safe) {
  const lv = it.at ? Math.round(safe / 8) : 12; if (it.lit === lv || !it.win.length) return; it.lit = lv; const n = canvas(it.dark.width, it.dark.height), c = n.getContext("2d"); c.drawImage(it.dark, 0, 0); c.translate(-it.x, -it.y);
  for (const [b, s, u, v, w, h, r] of it.win) if (r < .08 + lv * .06) wall(c, b, s, u, v, w, h, r * 50 % 1 < .3 ? "#ffc45e" : r * 50 % 1 < .85 ? "#ffe9a8" : "#a8e4ff"); it.night = n;
}

// ---- 地面 ----
const PAVE = { bank: "#c3c6cf", port: "#b3b7b4", old: "#d2bf9f", night: "#c9b3b6" };
const wet = l => l.type === "~" || l.type === "D";
function ground() {
  const k = canvas(W, H), c = k.getContext("2d"), r = dice(77);
  for (let i = -14; i < 0; i++) flat(c, -1, -1, 134, 134, i < -9 ? "#5f7d86" : i < -4 ? "#a08a6a" : "#c9b083", i);
  flat(c, -1, -1, 134, 134, "#7dba5f"); for (let i = 0; i < 900; i++) { const a = r() * 132, b = r() * 132; dot(c, r() < .5 ? "#6aa850" : "#93cc72", px(a, b), py(a, b), 2, 1); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = ROADS[i] + 2, y = ROADS[j] + 2, at = (y < MID ? ["bank", "port"] : ["old", "night"])[+(x >= MID)]; flat(c, x, y, 27, 27, "#e4dfd3"); flat(c, x + 1.4, y + 1.4, 24.2, 24.2, PAVE[at]); for (let q = 2; q < 27; q += 2) { dot(c, "#cfc9ba", px(x + q, y + 27), py(x + q, y + 27) - 2, 1, 2); dot(c, "#cfc9ba", px(x + 27, y + q) - 2, py(x + 27, y + q) - 1, 1, 2); } }
  for (const v of ROADS) { flat(c, v - 2, -1, 4, 134, "#5d6173"); flat(c, -1, v - 2, 134, 4, "#5d6173"); }
  for (const v of ROADS) for (let u = 6; u < 128; u += 3) if (ROADS.every(q => Math.abs(q - u) > 3.4)) { const col = v === MID ? "#ffd34a" : "#d9dbe2"; flat(c, v - .1, u, .25, 1.4, col); flat(c, u, v - .1, 1.4, .25, col); }
  for (const a of ROADS) for (const b of ROADS) for (let q = -1.6; q < 2; q += .9) { if (b > 5) flat(c, a + q, b - 3.3, .45, 1.1, "#f1f0ea"); if (b < 127) flat(c, a + q, b + 2.2, .45, 1.1, "#f1f0ea"); if (a > 5) flat(c, a - 3.3, b + q, 1.1, .45, "#f1f0ea"); if (a < 127) flat(c, a + 2.2, b + q, 1.1, .45, "#f1f0ea"); }
  const grass = (x, y, w, d) => { flat(c, x, y, w, d, "#86c465"); for (let i = 0; i < 40; i++) { const a = x + r() * w, b = y + r() * d; dot(c, ["#74b255", "#9ad67a", "#ffe08a", "#ff9ec0"][r() * r() * 4 | 0], px(a, b), py(a, b), 2, 1); } };
  for (const l of LOTS) {
    const x = l.x - .35, y = l.y - .35, w = l.w + .7, d = l.d + .7;
    if (wet(l)) { flat(c, x, y, w, d, "#4c7f95"); flat(c, x, y + .3, w, d - .3, "#3f94bd"); if (l.type === "D") { flat(c, x, y + 1, w, 5.4, "#8a5f3f"); flat(c, x, y + 1, w, 5, "#c79a68"); for (let q = .6; q < w; q += 1) flat(c, x + q, y + 1, .2, 5, "#a87d50"); } }
    else if (l.type === "P" || l.type === "p") { grass(x, y, w, d); flat(c, x + w / 2 - .5, y, 1, d, "#e2cfa0"); flat(c, x, y + d / 2 - .5, w, 1, "#e2cfa0"); if (l.type === "P" && l.h < .4) { flat(c, x + .8, y + .8, 2.8, 2.4, "#5aaed0"); flat(c, x + 1.2, y + 1.1, 1.6, 1, "#8ad0e6"); } }
    else if (l.type === "G") { flat(c, x, y, w, d, "#dcd6c8"); grass(x + 1, y + 1, 2.2, 2.2); grass(x + w - 3.2, y + d - 3.2, 2.2, 2.2); flat(c, x + 2.6, y + 2.6, 2.8, 2.8, "#aab2bd"); flat(c, x + 3, y + 3, 2, 2, "#6cc4e6"); }
    else if (l.type === "Y") { flat(c, x, y, w, d, "#c9583f"); flat(c, x + 1.2, y + 1.2, w - 2.4, d - 2.4, "#6fae6a"); flat(c, x + 1.2, y + d / 2, w - 2.4, .25, "#fff"); }
    else if (l.type === "F") { flat(c, x, y, w, d, "#a9aba6"); for (let q = 0; q < w; q += 2) flat(c, x + q, y + .2, 1, .4, "#ffd34a"); }
    else if (l.type === "R") { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) flat(c, x + a * w / 4, y + b * d / 4, w / 4, d / 4, (a + b) % 2 ? "#f3d9e4" : "#e8a9c4"); }
    else if (l.type === "s") { flat(c, x, y, w, d, "#a98f98"); for (let a = 0; a < 4; a++) flat(c, x + a * 2, y + (a % 2) * 2, 1, 1, "#b79ea6"); }
  }
  return k;
}

// ---- 小東西：樹、路燈、車。每種都只畫一次 ----
function sprite(w, h, draw, night = .55) { const k = canvas(w, h), c = k.getContext("2d"); draw(c); return { day: k, night: toNight(k, night) }; }
const TREES = [["#4f9a4c", "#6fbf5f", "#3a7a40"], ["#5fa848", "#8ad060", "#457f38"], ["#e58fb0", "#ffc0d4", "#c26a8f"], ["#3f8a5c", "#5fae78", "#2d6a48"]].map(([a, b, e], i) => sprite(13, 20, c => {
  dot(c, "#7a5238", 6, 13, 2, 6); dot(c, "#5c3c2a", 7, 13, 1, 6);
  if (i === 3) for (let q = 0; q < 5; q++) { dot(c, e, 5 - q, 1 + q * 3, 4 + q * 2, 3); dot(c, a, 5 - q, 1 + q * 3, 2 + q * 2, 2); dot(c, b, 5 - q, 1 + q * 3, 1 + q, 1); }
  else { dot(c, e, 2, 4, 10, 9); dot(c, e, 1, 6, 12, 5); dot(c, a, 2, 3, 8, 8); dot(c, a, 1, 5, 9, 4); dot(c, a, 4, 1, 5, 3); dot(c, b, 3, 3, 4, 3); dot(c, b, 7, 6, 2, 1); }
}));
const LAMP = sprite(7, 17, c => { dot(c, "#4a5068", 3, 3, 1, 14); dot(c, "#4a5068", 3, 2, 3, 1); dot(c, "#fff3c4", 4, 3, 2, 1); }); { const c = LAMP.night.getContext("2d"); dot(c, "#ffe9a0", 4, 3, 3, 2); }
const BENCH = sprite(12, 9, c => { for (let i = 0; i < 9; i++) { dot(c, "#9c6a42", 1 + i, 4 + i / 2 - 3, 1, 2); dot(c, "#c08a58", 1 + i, 4 + i / 2, 1, 1); } dot(c, "#4a4a5c", 1, 5, 1, 2); dot(c, "#4a4a5c", 9, 8, 1, 1); });

const CARS = {};
// 車：dir 0→+x 1→+y 2→−x 3→−y
function car(kind, col, dir) {
  const key = kind + col + dir; if (CARS[key]) return CARS[key];
  const along = dir % 2 === 0, L = { bus: 6, truck: 5, van: 4.2 }[kind] ?? 3.2, B = 1.7, h = { bus: 10, truck: 9, van: 8 }[kind] ?? 4, s = 44, k = canvas(s, 40), c = k.getContext("2d"), w = along ? L : B, d = along ? B : L;
  c.translate(22 - px(0, 0), 28 - py(0, 0)); const x = -w / 2, y = -d / 2, b = [x, y, w, d, 1], T = trio(col), len = L * 4;
  box(c, x - .1, y - .1, w + .2, d + .2, 1, ["#22203a", "#22203a", "#1a1830"]); box(c, x, y, w, d, h, T, 1); const face = along ? 0 : 1, nose = dir < 2;
  if (h > 5) { for (let u = 2; u < len - 3; u += 4) wall(c, b, face, u, h - 5, 3, 3, "#a9dcf0"); if (kind === "truck") { wall(c, b, face, 1, 2, len - 2 | 0, 2, "#fff"); } wall(c, b, 1 - face, 1, h - 5, 5, 3, "#a9dcf0"); }
  else { const q = nose ? .7 : .9, cw = along ? 1.6 : B - .2, cd = along ? B - .2 : 1.6, cx = along ? x + q : x + .1, cy = along ? y + .1 : y + q; box(c, cx, cy, cw, cd, 3, [mix(col, "#ffffff", .35), "#8fc4e0", "#6f9fc4"], 1 + h); if (kind === "police") { for (const f of [0, 1]) wall(c, b, f, 0, 1, (f ? d : w) * 4 | 0, 1, "#2f62d9"); } if (kind === "taxi") box(c, cx + .5, cy + .5, .6, .6, 1, ["#fff", "#fff", "#ddd"], 4 + h); }
  // 車頭車尾燈只看得到朝鏡頭的那一面
  const front = nose ? "#fff3c4" : "#ff4d4d", lamp = 1 - face, n = B * 4 | 0; for (const u of [0, n - 2]) wall(c, b, lamp, u, 1, 2, 1, front);
  const day = k, night = toNight(k, .5), nc = night.getContext("2d"); nc.setTransform(1, 0, 0, 1, 22 - px(0, 0), 28 - py(0, 0)); for (const u of [0, n - 2]) wall(nc, b, lamp, u, 1, 2, 1, front); if (h > 5 && kind === "bus") for (let u = 2; u < len - 3; u += 4) wall(nc, b, face, u, h - 5, 3, 3, "#ffe9a8");
  return CARS[key] = { day, night };
}

export function drawCity() {
  const r = dice(31), g = ground(), things = LOTS.map(build).filter(Boolean), still = things.map(t => t);
  const tree = (x, y, k = r() * 4 | 0) => still.push({ x: Math.round(px(x, y)) - 7, y: Math.round(py(x, y)) - 18, d: x + y, ...TREES[k], sway: r() }), lamps = [];
  for (const l of LOTS) { if ("Pp".includes(l.type)) for (const [a, b] of [[.8, l.h < .4 && l.type === "P" ? 6.6 : .8], [6.6, .9], [6.8, 6.6], [.9, 5.4], [5.2, 6.9]]) if (r() < .85) tree(l.x + a, l.y + b, l.at === "old" && r() < .5 ? 2 : r() * 4 | 0); if (l.type === "G") { tree(l.x + 1.4, l.y + 1.4, 0); tree(l.x + l.w - 1.4, l.y + l.d - 1.4, 1); } if ("PpG".includes(l.type)) still.push({ x: Math.round(px(l.x + 1, l.y + l.d - 1.2)) - 5, y: Math.round(py(l.x + 1, l.y + l.d - 1.2)) - 7, d: l.x + l.y + l.d - .7, ...BENCH }); }
  for (const v of ROADS) for (let u = 9; u < 125; u += 4.2) if (ROADS.every(q => Math.abs(q - u) > 4.6)) for (const [x, y] of [[v + 3.25, u], [u, v + 3.25]]) { if (x > 129 || y > 129 || (x > 97 && y < 66 && x > 100)) continue; const q = r(); if (q < .42) tree(x, y); else if (q < .66) { lamps.push([Math.round(px(x, y)), Math.round(py(x, y))]); still.push({ x: Math.round(px(x, y)) - 3, y: Math.round(py(x, y)) - 16, d: x + y, ...LAMP }); } }
  return { ground: { day: g, night: toNight(g, .56) }, houses: things, still, lamps, puffs: [] };
}

// ---- 居民 ----
let nightLv = 0; const shades = new Map();
const shade = col => { if (!nightLv) return col; const k = col + nightLv; let v = shades.get(k); if (!v) shades.set(k, v = mix(col, NIGHT, nightLv * .055)); return v; };
const ICON = {
  heart: ["#ff4d6d", ".#.#.|#####|#####|.###.|..#.."], "!": ["#e0382f", "..#..|..#..|..#..|.....|..#.."], "?": ["#4a62c0", ".##..|...#.|..#..|.....|..#.."], note: ["#7a4ad0", "..##.|..#.#|..#..|###..|##..."], phone: ["#33507c", ".###.|.#.#.|.#.#.|.#.#.|.###."],
  zzz: ["#4a62c0", "####.|..#..|.#...|####.|....."], $: ["#c28a12", ".###.|#.#..|.###.|..#.#|.###."], flash: ["#f0a81f", "#.#.#|.###.|#####|.###.|#.#.#"], sneeze: ["#3f9ab0", "#..#.|.##.#|####.|.##.#|#..#."], hi: ["#e8853a", ".#.#.|.#.#.|.####|.####|..##."], fish: ["#3f8ac0", "#..#.|##.##|#####|##.##|#...."], shoe: ["#8a5a34", "##...|##...|###..|#####|#####"], "...": ["#555070", ".....|.....|#.#.#|.....|....."], ok: ["#1f9a5f", "....#|...##|#.##.|###..|.#..."], no: ["#d8382f", "#...#|.#.#.|..#..|.#.#.|#...#"],
};
function bubble(c, icon, x, y) { const i = ICON[icon]; if (!i) return; dot(c, "#2b2748", x - 5, y - 9, 11, 9); dot(c, "#2b2748", x - 1, y, 3, 2); dot(c, "#fffdf5", x - 4, y - 8, 9, 7); dot(c, "#fffdf5", x, y - 1, 1, 2); i[1].split("|").forEach((row, b) => [...row].forEach((q, a) => q === "#" && dot(c, i[0], x - 2 + a, y - 7 + b))); }

// 一個人：頭 3、身體 3、腳 2，動作靠手腳和道具
export function drawPerson(c, p, sx, sy, t, moving, act, wetDay) {
  const d = (col, x, y, w = 1, h = 1) => { c.fillStyle = shade(col); c.fillRect(sx + (p.dir < 0 ? -x - w + 1 : x), sy + y, w, h); }, ph = t * (p.speed > 2 ? 11 : 7) + p.seed * 9, s = Math.sin(ph) > 0, kid = p.small ? 1 : 0, back = p.quirk === "back" && moving;
  c.fillStyle = "rgba(20,16,50,.25)"; c.fillRect(sx - 2, sy - 1, 5, 2); let y = -1;
  if (act === "nap") { d(p.pants, -3, -4, 3, 2); d(p.shirt, 0, -4, 3, 2); d(p.skin, 3, -5, 2, 2); d(p.hair, 4, -5, 1, 2); return; }
  if (p.job === "courier" && moving) { d("#2b2748", -3, -2, 2, 2); d("#2b2748", 3, -2, 2, 2); d("#e8503a", -2, -4, 5, 2); d("#e8503a", 3, -6, 1, 3); d("#ff9a3a", -4, -8, 3, 4); y = -4; }
  else if (["chess", "fish", "pray"].includes(act) && !moving) { d(p.pants, -1, -2, 3, 2); y = -1; if (act === "pray" && s) y = 0; }
  else { const jump = (act === "dance" && Math.sin(t * 5) > 0) || (act === "play" && s) ? 1 : 0; y -= jump; if (moving) { d(p.pants, s ? -1 : 0, y - 1, 1, 2); d(p.pants, s ? 1 : 0, y - 1, 1, 2); } else { d(p.pants, -1, y - 1, 1, 2); d(p.pants, 1, y - 1, 1, 2); } y -= 1; }
  const by = y - 4 + kid; d(p.shirt, -1, by, 3, 4 - kid); if (p.job === "docker" || p.job === "sweeper") d("#fff6a8", -1, by + 1, 3, 1); if (p.job === "office") d("#c23f4a", 0, by, 1, 2);
  const hy = by - 3; d(p.skin, -1, hy, 3, 3); d(p.hair, -1, hy, 3, 1); d(p.hair, back ? 1 : -1, hy + 1, 1, 1); if (p.job === "courier") d("#e8503a", -1, hy - 1, 3, 2); if (p.job === "docker") d("#ffd34a", -1, hy - 1, 3, 1); if (p.job === "auntie") d(p.hair, -1, hy - 1, 3, 1); if (p.job === "sweeper" || p.job === "fisher") { d("#d8b26a", -2, hy, 5, 1); d("#d8b26a", -1, hy - 1, 3, 1); } if (p.cop) { d("#2b4a9c", -1, hy - 1, 3, 1); d("#1d2f66", 0, hy, 3, 1); }
  const arm = (x, up) => d(p.skin, x, by + (up ? -2 : 1), 1, 2);
  if (act === "dance") { const m = Math.floor(t * 2.5) % 4; arm(-2, m === 0 || m === 1); arm(2, m === 1 || m === 2); } else if (act === "protest") { arm(2, true); d("#8a6a44", 2, by - 6, 1, 5); d("#fff8e6", 0, by - 10, 6, 4); d("#d8382f", 1, by - 8, 4, 1); }
  else if (act === "cook") { arm(2, s); d("#444a5c", 3, by + (s ? -1 : 1), 3, 1); } else if (act === "fish") { for (let i = 0; i < 7; i++) d("#7a5238", 2 + i, by + 1 - i / 2 | 0); d("#e8edf5", 9, by - 2, 1, 7); } else if (act === "sweep" || (p.job === "sweeper" && moving)) { const q = s ? 3 : 2; d("#a87d50", q, by, 1, 6); d("#e0b45a", q - 1, by + 6, 3, 1); if (s) d("#c98a3a", q + 3, -1); }
  else if (act === "busk") { d("#c9793a", 1, by + 1, 3, 2); d("#7a4a2c", 3, by, 3, 1); } else if (act === "pose") { arm(2, true); d("#33304a", 3, by - 3, 1, 2); } else if (p.carry && p.job === "docker") { d("#c98a4a", -2, hy - 4, 5, 4); d("#a86a34", -2, hy - 2, 5, 1); arm(-2, true); arm(2, true); } else if (p.job === "office" && p.seed > .4) d("#6a4430", 2, by + 3, 2, 2);
  else if (p.bubble === "hi") arm(2, true); else if (act === "watch" && p.seed > .5) { arm(2, true); d("#8fd4ff", 2, by - 3, 1, 2); } else if (p.quirk === "phone") d("#8fd4ff", 2, by + 1, 1, 1); if (p.quirk === "hum" || p.job === "jogger") d("#ffffff", -1, hy + 1, 1, 1); if (p.job === "kid") d(p.seed > .5 ? "#ff5a55" : "#4a86ff", -2, by, 1, 3);
  if ((p.quirk === "shade" || (wetDay && p.seed > .35)) && p.job !== "courier" && !p.cop) { const u = p.seed * 5 | 0, col = ["#e2574c", "#4f8fe0", "#ffd34a", "#8a5fc0", "#3fa7a0"][u]; d("#8a8494", 1, hy - 3, 1, 6); d(col, -3, hy - 3, 7, 1); d(col, -2, hy - 4, 5, 1); }
}
function drawPet(c, a, sx, sy, t) {
  const d = (col, x, y, w = 1, h = 1) => { c.fillStyle = shade(col); c.fillRect(sx + (a.dir < 0 ? -x - w + 1 : x), sy + y, w, h); }, s = Math.sin(t * 12 + a.seed * 9) > 0;
  if (a.kind === "bird") { const z = Math.round(a.z ?? 0); if (z > 0) { d("#e4e7ee", -1, -2 - z * 3, 3, 1); d("#c2c8d4", s ? -2 : -1, (s ? -3 : -1) - z * 3, s ? 5 : 3, 1); } else { d("#8f96a8", -1, -2, 2, 1); d("#6b7288", 1, Math.sin(t * 6 + a.seed * 30) > .6 ? -1 : -3); } return; }
  if (a.kind === "cat" && a.nap > 0) { d(a.color, -2, -2, 4, 2); d(a.color, 1, -3, 1, 1); return; }
  d(a.color, -2, -3, 4, 2); d(a.color, 2, a.sniff > 0 ? -2 : -5, 2, 2); d("#2b2748", 3, a.sniff > 0 ? -1 : -4); d(a.color, -3, s ? -5 : -4, 1, 2); d(a.color, a.walk && s ? -1 : -2, -1); d(a.color, a.walk && s ? 0 : 1, -1);
}
export function portrait(p) { const k = canvas(16, 18), c = k.getContext("2d"), n = nightLv; nightLv = 0; drawPerson(c, { ...p, dir: 1, bubble: null }, 7, 17, 0, false, p.act === "nap" ? "stand" : p.act); nightLv = n; return k.toDataURL(); }

// ---- 出事現場的演出 ----
const actor = (i, over = {}) => ({ seed: i * .137 % 1, dir: i % 2 ? 1 : -1, speed: 1.4, quirk: "", job: "", shirt: ["#e2574c", "#4f8fe0", "#f2c14e", "#5fb878", "#4a4058", "#e8e4da"][i % 6], pants: "#33304a", skin: ["#f1c6a0", "#d99f73"][i % 2], hair: "#2b2140", ...over });
const thief = { shirt: "#33304a", hair: "#1a1830", skin: "#d9b08a", pants: "#1f1c33" };
function smoke(c, x, y, t, n = 9, dark) { for (let i = 0; i < n; i++) { const q = (t * .3 + i / n) % 1, s = 3 + q * 9 | 0; c.globalAlpha = .55 * (1 - q); dot(c, dark ? "#4a4458" : "#e8e4ee", x + Math.sin(i * 2 + q * 5) * 4 + q * 10 - s / 2, y - q * 48 - s / 2, s, s); } c.globalAlpha = 1; }
function flame(c, x, y, t, i) { const h = 5 + Math.sin(t * 11 + i * 2) * 3 | 0; dot(c, "#ff5a2a", x - 2, y - h, 5, h); dot(c, "#ffb02e", x - 1, y - h + 2, 3, Math.max(1, h - 2)); dot(c, "#fff0a0", x, y - 2, 1, 2); }
function scene(c, s, t, wetDay) {
  const X = Math.round(px(s.x, s.y)), Y = Math.round(py(s.x, s.y)), man = (i, dx, dy, act, mv, over) => drawPerson(c, actor(i, over), X + Math.round(dx), Y + Math.round(dy), t, mv, act, wetDay), f = s.fx;
  if (f === "fire") { for (let i = 0; i < 5; i++) flame(c, X - 14 + i * 7, Y - 12 - (i % 2) * 4, t, i); smoke(c, X, Y - 18, t, 12, true); if (s.busy) for (let i = 0; i < 8; i++) { const q = (t * 1.6 + i / 8) % 1; dot(c, "#8fdcff", X + 18 - q * 24, Y - 4 - Math.sin(q * 3.1) * 16, 2, 2); } }
  else if (f === "fight") { for (let i = 0; i < 9; i++) { const a = i * .7 + t * 5, q = 7 + Math.sin(t * 9 + i) * 3; dot(c, i % 2 ? "#efe6d8" : "#cfc4b4", X + Math.cos(a) * q - 3, Y - 6 + Math.sin(a) * q * .5 - 3, 6, 6); } for (let i = 0; i < 3; i++) { const a = t * 7 + i * 2.1; dot(c, ["#f1c6a0", "#e2574c", "#4f8fe0"][i], X + Math.cos(a) * 11, Y - 7 + Math.sin(a) * 6, 3, 2); dot(c, "#ffd34a", X + Math.cos(-a) * 13, Y - 13 + Math.sin(a) * 4, 2, 2); } }
  else if (f === "crowd") for (let i = 0; i < 9; i++) man(i, -14 + i % 3 * 12 - (i / 3 | 0) * 6, -8 + (i / 3 | 0) * 6 + i % 3 * 3, i % 2 ? "protest" : "play", false);
  else if (f === "thief") { const a = t * 1.7; man(1, Math.cos(a) * 18, Math.sin(a) * 8, "", true, { ...thief, dir: Math.sin(a) > 0 ? -1 : 1, speed: 3 }); dot(c, "#d9b24a", X + Math.cos(a) * 18 - 4, Y + Math.sin(a) * 8 - 6, 4, 4); }
  else if (f === "race") { const a = t * 2.4, k = Math.floor(((a / 1.5708) % 4 + 4) % 4), q = car("sedan", "#e23f6a", [1, 2, 3, 0][k])[nightLv > 5 ? "night" : "day"]; for (let i = 1; i < 6; i++) { c.globalAlpha = .4 - i * .06; dot(c, "#f2f0f5", X + Math.cos(a - i * .25) * 17 - 3, Y + Math.sin(a - i * .25) * 8 - 3 - i, 6, 5); } c.globalAlpha = 1; c.drawImage(q, X + Math.cos(a) * 17 - 22 | 0, Y + Math.sin(a) * 8 - 28 | 0); }
  else if (f === "drunk") { man(2, Math.sin(t * 2) * 4, 2, Math.sin(t) > 0 ? "protest" : "", true, { shirt: "#e8e4da" }); if (Math.sin(t * 3) > 0) bubble(c, "!", X + 8, Y - 12); }
  else if (f === "box") { const on = Math.sin(t * 8) > 0; box(c, s.x - .8, s.y - .8, 1.6, 1.6, 6, ["#e0b478", "#b88850", "#94683a"]); dot(c, on ? "#ff3b3b" : "#5a1f28", X - 1, Y - 9, 2, 2); if (on) bubble(c, "!", X, Y - 13); }
  else if (f === "music") { for (const q of [-12, 10]) { dot(c, "#22203a", X + q, Y - 11, 6, 11); dot(c, "#8a86a4", X + q + 1, Y - 5 - (Math.sin(t * 9) > 0), 4, 4); } for (let i = 0; i < 4; i++) man(i, -9 + i * 6, 3 + i % 2 * 3, "dance", false, { shirt: "#e8579a" }); bubble(c, "note", X + Math.sin(t * 2) * 6, Y - 15); }
  else if (f === "leak") { flat(c, s.x - 2, s.y - 2, 4, 4, "#7cc6e0"); for (let i = 0; i < 9; i++) { const q = (t * 1.3 + i / 9) % 1; dot(c, "#c8f0ff", X + Math.cos(i * 2.4) * q * 14, Y - Math.sin(q * 3.1) * 13, 2, 2); } }
  else if (f === "table") { box(c, s.x - .7, s.y - .7, 1.4, 1.4, 3, ["#5fae78", "#7a5238", "#5c3c2a"]); [[-9, -2], [8, -2], [0, 7], [0, -7]].forEach(([a, b], i) => man(i, a, b, "chess", false)); if (Math.sin(t * 2) > .6) bubble(c, "$", X, Y - 12); }
  else if (f === "live") { man(3, 0, 0, "dance", false, { shirt: "#ff7ab0" }); dot(c, "#4a4658", X + 10, Y - 9, 1, 9); dot(c, "#fff3c4", X + 8, Y - 13, 5, 5); dot(c, "#4a4658", X + 9, Y - 12, 3, 3); }
  else { flat(c, s.x - .9, s.y - .9, 1.8, 1.8, "#f3efe6"); [[-9, 2], [7, 4], [2, -6]].forEach(([a, b]) => { dot(c, "#ffd34a", X + a, Y + b - 3, 3, 3); dot(c, "#33304a", X + a + 1, Y + b - 2); }); if (Math.sin(t * 2.2) > .5) bubble(c, "?", X, Y - 9); }
}
const tape = (c, s, t) => { const p = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => [px(s.x + a, s.y + b), py(s.x + a, s.y + b)]); p.forEach(([a, b], i) => { const [e, f] = p[(i + 1) % 4]; for (let q = 0; q < 1; q += 1 / 16) dot(c, Math.floor(q * 16) % 2 ? "#2b2748" : "#ffd34a", a + (e - a) * q, b + (f - b) * q - 5, 2, 1); dot(c, "#e8553f", a, b - 6, 2, 6); }); };

// ---- 一整格畫面。view＝鏡頭看到的範圍（畫布一點＝世界一點） ----
export function paintCity(c, city, w, view, { t, night, safe, jobs = [], cars = [], pick = null, rain = 0, far = false }) {
  const { x: vx, y: vy, w: vw, h: vh } = view, inside = (x, y, a = 40, b = 40) => x > vx - a && x < vx + vw + a && y > vy - b && y < vy + vh + b; nightLv = Math.round(night * 10);
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = mix("#49a7cf", "#141a4a", night * .85); c.fillRect(0, 0, vw, vh); c.translate(-vx, -vy);
  // 海浪、船
  const wave = mix("#7fcbe6", "#2a3f7c", night * .9); for (let j = Math.floor(vy / 22); j * 22 < vy + vh; j++) for (let i = Math.floor(vx / 46); i * 46 < vx + vw; i++) { const q = Math.sin(i * 12.9 + j * 78.2) * 43758.5, f = q - Math.floor(q), a = Math.sin(t * .9 + f * 20); if (a > -.2) dot(c, wave, i * 46 + f * 36 + a * 4, j * 22 + f * 14, 5 + a * 5 | 0, 1); }
  for (let i = 0; i < 4; i++) { const q = (t * (.9 + i * .25) + i * 47) % 190 - 25, bx = i % 2 ? q : 142 + i * 5, by = i % 2 ? 142 + i * 4 : 165 - q; if (!inside(px(bx, by), py(bx, by))) continue; const wd = i % 2 ? 5 : 2, dp = i % 2 ? 2 : 5; for (let e = 1; e < 6; e++) dot(c, wave, px(bx - (i % 2) * e * 1.4 + 1, by + (1 - i % 2) * (e * 1.4 + 4)), py(bx - (i % 2) * e * 1.4 + 1, by + (1 - i % 2) * (e * 1.4 + 4)), 4, 1); box(c, bx, by, wd, dp, 5, ["#d8b48a", "#c2453c", "#8f3038"].map(shade)); box(c, bx + wd * .3, by + dp * .3, wd * .35, dp * .35, 6, ["#ffffff", "#e4ebf2", "#b4c2d2"].map(shade), 5); if (night > .4) dot(c, "#ffe9a0", px(bx + wd / 2, by + dp / 2), py(bx + wd / 2, by + dp / 2, 14), 2, 2); }
  const both = (it, x, y) => { if (night < 1) c.drawImage(it.day, x, y); if (night > 0) { c.globalAlpha = night; c.drawImage(it.night, x, y); c.globalAlpha = 1; } };
  both(city.ground, 0, 0);
  if (night > .3) { c.globalCompositeOperation = "lighter"; c.globalAlpha = (night - .3) * .32; for (const [x, y] of city.lamps) if (inside(x, y)) { c.fillStyle = "#ffb84a"; for (const q of [15, 9]) { c.beginPath(); c.ellipse(x, y, q, q / 2, 0, 0, 7); c.fill(); } } c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; }
  // 水面反光、噴水池
  for (const l of LOTS) { const x = l.x + l.w / 2, y = l.y + l.d / 2; if (!inside(px(x, y), py(x, y))) continue; if (l.type === "~") for (let i = 0; i < 3; i++) { const q = Math.sin(t + i * 2 + l.id); if (q > 0) dot(c, shade("#8ad4ea"), px(x, y) - 14 + i * 11 + q * 3, py(x, y) - 6 + i * 5, 6, 1); } if (l.type === "G") for (let i = 0; i < 7; i++) { const q = (t * .9 + i / 7) % 1; dot(c, shade("#d8f4ff"), px(x, y) + Math.cos(i * 2.2) * q * 7, py(x, y) - 2 - Math.sin(q * 3.1) * 11, 1, 2); } }
  // 選到的人：腳下的圈
  if (pick && pick.act !== "in") { const q = Math.sin(t * 5) > 0 ? 1 : 0, X = Math.round(px(pick.x, pick.y)), Y = Math.round(py(pick.x, pick.y)); dot(c, "#ffd34a", X - 6 - q, Y - 2, 2, 3); dot(c, "#ffd34a", X + 5 + q, Y - 2, 2, 3); dot(c, "#ffd34a", X - 3, Y + 2 + q, 7, 1); }
  // 出事的地方：地上紅圈往外擴
  for (const { x, y, urgent } of jobs) { const k = (t * .8) % 1; c.globalAlpha = 1 - k; c.strokeStyle = urgent ? "#ff3b4e" : "#ffc81f"; c.lineWidth = far ? 3 : 2; c.beginPath(); c.ellipse(px(x, y), py(x, y), 14 + k * 40, 7 + k * 20, 0, 0, 7); c.stroke(); c.globalAlpha = 1; }
  for (const q of cars) { let a = q.x, b = q.y; const st = far ? 2.4 : 1.6; for (const [x, y] of q.path) { const n = Math.max(Math.abs(x - a), Math.abs(y - b)), off = t * 3 % st; for (let i = st - off; i < n; i += st) dot(c, q.on ? "#ffffff" : "#3f7dff", px(a + (x - a) * i / n, b + (y - b) * i / n) - 1, py(a + (x - a) * i / n, b + (y - b) * i / n), far ? 4 : 3, far ? 2 : 1); a = x; b = y; } }

  const list = []; for (const it of city.still) if (inside(it.x + 30, it.y + 60, 60, 130)) { if (it.win) relight(it, it.at ? safe[it.at] : 90); list.push(it); }
  const add = (d, x, y, draw) => { if (inside(x, y)) list.push({ d, x, y, draw }); };
  for (const p of w.people) if (p.act !== "in" || p.path.length) add(p.x + p.y, px(p.x, p.y), py(p.x, p.y), (x, y) => drawPerson(c, p, x, y, t, p.path.length > 0 && !(p.hold > 0), p.path.length ? "" : p.act, rain > 0));
  for (const a of w.pets) if (!a.hidden) add(a.x + a.y + (a.z > 0 ? 20 : 0), px(a.x, a.y), py(a.x, a.y), (x, y) => drawPet(c, a, x, y, t));
  for (const q of w.cars) add(q.x + q.y, px(q.x, q.y), py(q.x, q.y), (x, y) => both(car(q.kind, q.color, q.dir), x - 22, y - 28));
  if (w.truck.on) add(w.truck.x + w.truck.y, px(w.truck.x, w.truck.y), py(w.truck.x, w.truck.y), (x, y) => { both(car("truck", "#ffd02e", (w.truck.dx ?? 0) > 0 ? 0 : w.truck.dx < 0 ? 2 : w.truck.dy < 0 ? 3 : 1), x - 22, y - 28); bubble(c, "note", x + Math.sin(t * 3) * 2, y - 19); });
  for (const s of jobs) if (s.fx) { add(s.x + s.y, px(s.x, s.y), py(s.x, s.y), () => { if (s.busy) tape(c, s, t); scene(c, s, t, rain > 0); }); }
  cars.forEach((q, i) => { const ox = q.dx ?? 0, X = Math.round(px(q.x, q.y) + ox), Y = Math.round(py(q.x, q.y) + (q.dy ?? 0)); add(q.x + q.y + .2, X, Y, () => {
    const [nx, ny] = q.path[0] ?? [q.x, q.y], dir = q.face ?? (nx > q.x ? 0 : nx < q.x ? 2 : ny < q.y ? 3 : 1), a = Math.floor(t * 7 + i) % 2, lit = q.path.length || q.busy; both(q.boss ? car("sedan", "#28407e", dir) : car("police", "#f6f4ff", dir), X - 22, Y - 28);
    if (q.boss) { if (q.busy) smoke(c, X, Y - 6, t, 7); return; }
    dot(c, lit && a ? "#ff2f46" : "#8a2a3c", X - 3, Y - 12, 3, 2); dot(c, lit && !a ? "#4a90ff" : "#26407e", X, Y - 12, 3, 2); if (lit) { c.globalCompositeOperation = "lighter"; c.globalAlpha = .22; dot(c, a ? "#ff2f46" : "#3a7bff", X - 14, Y - 9, 28, 13); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; }
    if (!q.path.length && q.who) { const g = t * .8 + i * 2, mv = q.busy && Math.sin(g) > -.4; drawPerson(c, { ...actor(i), cop: true, shirt: "#3f62b8", pants: "#1d2744", skin: q.who.skin, hair: q.who.hair, dir: Math.cos(g) > 0 ? 1 : -1 }, X + 11 + Math.round(mv ? Math.sin(g) * 6 : 0), Y + 6 + Math.round(mv ? Math.cos(g) * 3 : 0), t, mv, "", false); }
  }); });
  // 特別的東西：摩天輪、吊車吊貨、老城的煙
  for (const l of LOTS) if (l.type === "R" && l.a === 1 && l.b === 1) add(l.x + l.y + 11, px(l.x + 4, l.y + 4), py(l.x + 4, l.y + 4), (x, y) => { x = Math.round(x); y = Math.round(y); for (let i = 0; i < 46; i++) { dot(c, shade("#8f86c4"), x - 13 + i * .28, y - i, 2, 2); dot(c, shade("#6a62a0"), x + 13 - i * .28, y - i, 2, 2); } const cy = y - 46; for (let i = 0; i < 84; i++) dot(c, night > .5 ? ["#ff6fae", "#5fe3ff", "#ffd34a"][(i + (t * 6 | 0)) % 3] : "#8f5fd0", x + Math.cos(i / 13.37) * 34, cy + Math.sin(i / 13.37) * 34, 2, 2); for (let i = 0; i < 8; i++) { const a = i * .785 + t * .25, gx = x + Math.cos(a) * 34, gy = cy + Math.sin(a) * 34; for (let q = 2; q < 34; q += 2) dot(c, shade("#a99ad8"), x + Math.cos(a) * q, cy + Math.sin(a) * q); dot(c, shade("#33304a"), gx - 3, gy - 1, 7, 7); dot(c, shade(["#ff5a55", "#ffd34a", "#3fbfae", "#5b8fff"][i % 4]), gx - 2, gy, 5, 5); dot(c, night > .5 ? "#fff0b8" : "#d8f0ff", gx - 1, gy + 1, 3, 2); } });
  // 擋到現場或你正在看的人的房子變半透明
  const watch = [...jobs, ...cars.filter(q => q.boss), ...(pick && (pick.act !== "in" || pick.path.length) ? [pick] : [])].map(q => [px(q.x, q.y), py(q.x, q.y), q.x + q.y]);
  list.sort((a, b) => a.d - b.d); for (const it of list) if (it.draw) it.draw(Math.round(it.x), Math.round(it.y)); else if (it.high && !far && watch.some(([a, b, e]) => e < it.d && Math.abs(a - it.cx) < 44 && b > it.cy - it.high && b < it.cy + 14)) { c.globalAlpha = .28; c.drawImage(night > .5 ? it.night : it.day, it.x, it.y); c.globalAlpha = 1; } else both(it, it.x + (it.sway !== undefined && Math.sin(t * 1.3 + it.sway * 6) > .7 ? 1 : 0), it.y);
  for (const l of LOTS) { const X = px(l.x + 3.5, l.y + 3.5), Y = py(l.x + 3.5, l.y + 3.5); if (!inside(X, Y, 60, 140)) continue;
    if (l.type === "K") { const q = Math.sin(t * .5 + l.id) * .5 + .5, hx = l.x + 2.5 + q * 5, z = 20 + Math.sin(t * .8) * 18; dot(c, shade("#33304a"), px(hx, l.y + 2.3), py(hx, l.y + 2.3, 66), 1, 66 - z | 0); box(c, hx - 1, l.y + 1.6, 2, 1.4, 5, ["#e58a5f", "#c2553a", "#8f3a2c"].map(shade), z - 5); }
    if (l.type === "M") smoke(c, px(l.x + l.w / 2, l.y + l.d), py(l.x + l.w / 2, l.y + l.d, 5), t * .6, 5); if (l.type === "s" && l.id % 2) smoke(c, px(l.x + 5, l.y + 2.5), py(l.x + 5, l.y + 2.5, 14), t + l.id, 4);
    if (l.beacon && Math.sin(t * 2 + l.id) > .3) dot(c, "#ff3b4e", l.beacon[0] - 1, l.beacon[1], 3, 2); if (l.flag) for (let i = 0; i < 10; i++) dot(c, shade("#e8453f"), l.flag[0] + 1 + i, l.flag[1] + Math.sin(t * 5 + i * .7) * 1.2, 1, 6);
  }
  // 夜市燈籠串
  for (const y of [84, 109]) for (let i = 0; i < 26; i++) { const x = 71 + i * 1.05, X = px(x, y), Y = py(x, y, 24 - Math.sin(i % 13 / 12 * 3.14) * 6); if (!inside(X, Y)) continue; dot(c, (i + (t * 2 | 0)) % 4 ? shade("#ff5a45") : "#ffd36b", X, Y, 3, 3); if (night > .4) { c.globalAlpha = .18; dot(c, "#ff8a4a", X - 3, Y - 2, 9, 8); c.globalAlpha = 1; } }
  for (const k in safe) if (safe[k] < 30) { const [x, y] = { bank: [45, 30], port: [84, 40], old: [30, 90], night: [106, 100] }[k]; if (inside(px(x, y), py(x, y), 60, 80)) { flame(c, px(x, y), py(x, y), t, 1); smoke(c, px(x, y), py(x, y, 5), t, 10, true); } }
  // 泡泡最後畫，不會被房子擋住；跟著看的人就算走到樓後面也隱約看得到，頭上有箭頭
  if (pick) { const X = Math.round(px(pick.x, pick.y)), Y = Math.round(py(pick.x, pick.y)), q = Math.sin(t * 6) > 0 ? 1 : 0, up = pick.bubble && !far ? 12 : 0; if (pick.act !== "in" || pick.path.length) { c.globalAlpha = .55; drawPerson(c, pick, X, Y, t, pick.path.length > 0 && !(pick.hold > 0), pick.path.length ? "" : pick.act, rain > 0); c.globalAlpha = 1; } for (let i = 0; i < 4; i++) { dot(c, "#2b2748", X - 4 + i, Y - 20 - q - up + i, 9 - i * 2, 2); dot(c, "#ffd34a", X - 3 + i, Y - 20 - q - up + i, 7 - i * 2, 1); } }
  if (!far) for (const p of w.people) if (p.bubble && (p.act !== "in")) { const X = Math.round(px(p.x, p.y)), Y = Math.round(py(p.x, p.y)); if (inside(X, Y)) bubble(c, p.bubble, X, Y - 12); }
  city.puffs = city.puffs.filter(q => t - q.t < 2.4 && t >= q.t); for (const q of city.puffs) { const k = (t - q.t) / 2.4, X = Math.round(px(q.x, q.y)), Y = Math.round(py(q.x, q.y)); c.globalAlpha = Math.min(1, 2 - k * 2); for (let i = 0; i < 16; i++) dot(c, q.good ? ["#ffd34a", "#6fe0a8", "#ff8fc0", "#8fc4ff"][i % 4] : ["#6a6478", "#4a4458"][i % 2], X + Math.cos(i * 2.4) * k * 34, Y - 14 - Math.sin(k * 3.1) * 26 + Math.sin(i * 2.4) * k * 16, 3, 3); c.save(); c.translate(X, Y - 14 - k * 26); c.scale(2, 2); bubble(c, q.good ? "ok" : "no", 0, 0); c.restore(); c.globalAlpha = 1; }
  // 天氣和雲
  const dusk = night * (1 - night) * 4; if (dusk > .05) { c.globalAlpha = dusk * .2; dot(c, "#ff8a4a", vx, vy, vw, vh); c.globalAlpha = 1; }
  if (rain > 0) { c.globalAlpha = .2 * rain; dot(c, "#2a3568", vx, vy, vw, vh); c.globalAlpha = .55 * rain; c.fillStyle = "#cfe6ff"; const n = Math.min(500, vw * vh / 900); for (let i = 0; i < n; i++) { const q = i * 97.13 % 1; c.fillRect(vx + (i * 137.5 + t * -60) % vw + (((i * 137.5 + t * -60) % vw) < 0 ? vw : 0), vy + (i * 71.3 + t * (260 + q * 90)) % vh, 1, 5); } c.globalAlpha = 1; }
  if (far) for (let i = 0; i < 6; i++) { const X = (t * (5 + i) + i * 263) % 1700 - 300, Y = 40 + i * 131 % 620; c.globalAlpha = .1; for (const [a, b, e, f] of CLOUD) dot(c, "#101440", X + a + 40, Y + b + 90, e, f); c.globalAlpha = .3 * (1 - night * .7); for (const [a, b, e, f] of CLOUD) dot(c, "#ffffff", X + a, Y + b, e, f); c.globalAlpha = 1; }
}
const CLOUD = [[0, 14, 110, 14], [18, 4, 60, 10], [34, -6, 28, 10]];

// 24×24 頭像
const cache = {};
export function face(id, look) {
  if (cache[id]) return cache[id];
  const k = canvas(24, 24), c = k.getContext("2d"), d = (col, ...a) => dot(c, col, ...a), I = "#1a1430", h = look.hair;
  if (look.style === "tail") { d(I, 17, 6, 5, 11); d(h, 18, 7, 3, 9); }
  if (look.style === "bun") { d(I, 8, 0, 8, 5); d(h, 9, 1, 6, 4); }
  d(I, 3, 18, 18, 6); d(look.top, 4, 19, 16, 5); d(I, 9, 16, 6, 4); d(look.skin, 10, 16, 4, 4);
  if (look.tie) { d("#fff6ea", 9, 19, 6, 2); d(look.tie, 11, 19, 2, 5); } else { d("#ffd34a", 6, 21, 2, 2); }
  d(I, 5, 4, 14, 14); d(look.skin, 6, 5, 12, 12); d("rgba(120,40,50,.18)", 6, 15, 12, 2);
  d(I, 8, 10, 2, 2); d(I, 14, 10, 2, 2); d("#a8485a", 10, 14, 4, 1);
  d(I, 5, 2, 14, 2); d(h, 6, 3, 12, 4);
  if (look.style === "bob") { d(I, 3, 4, 3, 13); d(I, 18, 4, 3, 13); d(h, 4, 4, 3, 12); d(h, 17, 4, 3, 12); }
  if (look.style === "spike") for (let i = 0; i < 4; i++) { d(I, 5 + i * 4, 0, 3, 3); d(h, 6 + i * 3.4, 1, 2, 3); }
  if (look.style === "mop") { d(h, 5, 2, 14, 6); d(h, 7, 8, 3, 1); d(h, 13, 8, 4, 1); }
  if (look.style === "slick") { d(h, 5, 3, 13, 3); d(h, 5, 6, 2, 5); d(h, 17, 6, 2, 5); d("rgba(255,255,255,.35)", 8, 3, 6, 1); }
  if (look.style === "buzz") { d(look.skin, 6, 6, 12, 2); }
  if (look.glasses) { d(I, 7, 9, 4, 1); d(I, 13, 9, 4, 1); d(I, 7, 12, 4, 1); d(I, 13, 12, 4, 1); d(I, 6, 10, 1, 2); d(I, 11, 10, 2, 1); d(I, 17, 10, 1, 2); }
  return cache[id] = k.toDataURL();
}
