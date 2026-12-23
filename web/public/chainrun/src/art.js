// 程式畫的像素美術。1 個美術像素＝2 個世界像素。每 600 公尺換一個世界
import { clamp, rng } from "./base.js";
export const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
export const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
const bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
export function paint(w, h, pal, fn) { // fn(x,y) 回傳色盤索引，-1＝透明
  const c = canvas(w, h), g = c.getContext("2d"), im = g.createImageData(c.width, c.height), P = pal.map(hex);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = fn(x, y, c.width, c.height); if (i < 0) continue; const q = P[clamp(i, 0, P.length - 1) | 0], k = (y * c.width + x) * 4; im.data[k] = q[0]; im.data[k + 1] = q[1]; im.data[k + 2] = q[2]; im.data[k + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
// 天空由上到下｜遠、中、近三層剪影｜窗光｜屋頂亮邊｜磚牆由暗到亮｜深谷霧色｜月亮
export const ZONES = [
  { name: "黃昏工廠", sky: ["#11142e", "#28286a", "#5b3a80", "#b34f74", "#ff8f5a", "#ffc27e"], far: "#6a4482", works: "#3b2f66", near: "#1f2048", lit: "#ffb46b", edge: "#ffd9a0", wall: ["#0d1024", "#171c3a", "#222a52", "#303b6c", "#46558c"], fog: "#c9566a", moon: ["#f0a878", "#ffcf9a", 1] },
  { name: "深夜運河", sky: ["#050a1c", "#0a1a3a", "#0f345a", "#176078", "#2fa39a", "#8fe8cc"], far: "#1b5a70", works: "#123a56", near: "#0b2038", lit: "#7dffe6", edge: "#a8fff0", wall: ["#060d1c", "#0c1a30", "#132844", "#1d3a5a", "#2f5876"], fog: "#1f8a8a", moon: ["#9fd8d0", "#d8fff4", 0] },
  { name: "血月教堂", sky: ["#12050f", "#2c0820", "#5c0f2c", "#a11f34", "#e8493a", "#ffa25e"], far: "#7a1f3c", works: "#47122e", near: "#240a1e", lit: "#ff6a3c", edge: "#ffb08a", wall: ["#10060f", "#1f0c1c", "#33142a", "#4b1f38", "#6e3148"], fog: "#c2263a", moon: ["#d8382c", "#ff6a4a", 1] },
  { name: "黎明高塔", sky: ["#2b2c66", "#4c4a92", "#8a62a8", "#dc86a0", "#ffb99a", "#fff1c5"], far: "#a87bb0", works: "#6f5a98", near: "#403c70", lit: "#fff1c5", edge: "#fff6df", wall: ["#23224a", "#33346a", "#474a88", "#5f66a6", "#8890c8"], fog: "#ffc0a0", moon: ["#ffdfae", "#fff1d0", 0] },
];
const LW = 960; // 背景一圈多寬，左右接得起來
export const LAYERW = LW;
function sky(z, h) { // 只有上下漸層，左右鋪滿就好
  const S = z.sky.map(hex), n = S.length - 1, H = h * .8, c = canvas(16, h), g = c.getContext("2d"), im = g.createImageData(16, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < 16; x++) { const t = clamp(Math.floor(Math.min(1, y / H) * 30 + bay(x, y)) / 30, 0, 1) * n, i = Math.min(n - 1, t | 0), k = t - i, p = (y * 16 + x) * 4; for (let j = 0; j < 3; j++) im.data[p + j] = S[i][j] + (S[i + 1][j] - S[i][j]) * k; im.data[p + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
function moon(z) { const R = 46, [a, b, gear] = z.moon; return paint(128, 128, [a, b, z.sky[2]], (x, y) => { const dx = x - 64, dy = y - 64, d = Math.hypot(dx, dy), g = Math.atan2(dy, dx) / (Math.PI * 2) * 14, r = gear && ((g % 1) + 1) % 1 < .5 ? R * 1.16 : R; if (d > r) return -1; if (gear && d < 9) return 2; return clamp(.75 - (dx + dy) / R * .4, 0, 1) > bay(x, y) ? 1 : 0; }); }
// 一整圈的剪影；畫到邊界外的會從另一頭補回來
function ringLayer(h, draw) { const c = canvas(LW, h), g = c.getContext("2d"), box = (col, x, y, w, hh) => { g.fillStyle = col; x = Math.round(x); y = Math.round(y); for (const o of [0, -LW, LW]) if (x + o < LW && x + o + w > 0) g.fillRect(x + o, y, Math.round(w), Math.round(hh)); }; draw(box, c); return c; }
function spire(box, x, base, w, h, col, lit, r) { box(col, x, base - h, w, h); for (let i = 0; i < w * 1.8; i++) { const ww = Math.max(1, w * (1 - i / (w * 1.8))); box(col, x + (w - ww) / 2, base - h - i, Math.ceil(ww), 1); } box(col, x - 2, base - h, w + 4, 3); for (let y = base - h + 8; y < base - 8; y += 10) if (r() < .42) box(lit, x + w / 2 - 1, y, 2, 4); }
const far = z => ringLayer(230, box => { const r = rng(11), c2 = mix(z.far, z.sky[3], .3); for (let x = 0; x < LW; x += 15 + r() * 28) spire(box, x, 230, 9 + r() * 20, 50 + r() * 80, r() < .5 ? z.far : c2, mix(z.far, z.lit, .7), r); for (const x of [150, 640]) { spire(box, x, 230, 24, 150, z.far, z.lit, r); spire(box, x + 62, 230, 24, 150, z.far, z.lit, r); box(z.far, x, 112, 86, 120); } });
const works = z => ringLayer(210, box => { const r = rng(29), B = mix(z.works, "#000000", .2), hi = mix(z.works, z.sky[3], .25); for (let x = 0; x < LW; x += 58 + r() * 50) { const w = 46 + r() * 60, h = 48 + r() * 56, y = 210 - h; box(z.works, x, y, w, h); for (let i = 0; i < w - 6; i += 14) for (let k = 0; k < 8; k++) box(z.works, x + i, y - k, 14 - k * 1.7, 1); for (let i = 8; i < h; i += 12) box(B, x, y + i, w, 1); for (let i = 7; i < w - 7; i += 10) if (r() < .45) box(mix(z.works, z.lit, .85), x + i, y + 14 + (r() * 3 | 0) * 14, 4, 6); if (r() < .75) { const sx = x + w * r(), sh = 50 + r() * 60; box(B, sx, y - sh, 9, sh + 6); box(hi, sx, y - sh, 2, sh); box(z.lit, sx - 1, y - sh, 11, 2); } } for (const y of [140, 172]) { box(B, 0, y, LW, 5); box(hi, 0, y, LW, 1); } });
const near = z => ringLayer(190, box => { const r = rng(5), hi = mix(z.near, z.sky[3], .22); for (let x = 0; x < LW; x += 120) { // 高架橋的大拱
  box(z.near, x, 40, 120, 14); box(hi, x, 40, 120, 1); box(z.near, x + 52, 40, 16, 150); box(hi, x + 52, 54, 2, 140); for (let i = 0; i < 52; i++) { const t = i / 52, y = 54 + (1 - Math.sqrt(1 - t * t)) * 44; box(z.near, x + 52 - (52 - i), 54, 1, y - 54); box(z.near, x + 68 + (51 - i), 54, 1, y - 54); } for (let i = 4; i < 120; i += 13) box(z.near, x + i, 30, 2, 10); box(z.near, x, 29, 120, 2); }
  for (let i = 0; i < 5; i++) { const x = r() * LW, h = 60 + r() * 50; box(z.near, x, 40 - h, 8, h); box(hi, x, 40 - h, 1, h); box(z.lit, x - 1, 40 - h, 10, 2); box(z.near, x - 8, 40 - h + 14, 24, 2); } });
// ---- 房子：32 像素寬一格，三種樣式 ----
const TILEH = 340;
function tile(z, kind, v) {
  const r = rng(kind * 97 + v * 13 + 7), P = [...z.wall, z.lit, mix(z.lit, "#ffffff", .35)], lit = v % 3 !== 0;
  return paint(32, TILEH, P, (x, y) => {
    const deep = clamp((y - 90) / 200, 0, 1), dim = q => q > 0 && deep > bay(x, y) ? q - 1 : q, row = y / 7 | 0, bx = (x + row % 2 * 6) % 12, brick = y % 7 === 6 || bx === 11 ? 1 : ((x + row % 2 * 6) / 12 * 7 + row * 3 | 0) % 5 === 0 ? 3 : 2;
    if (kind === 0) { // 哥德拱窗
      const Y = (y - 18) % 74, dx = Math.abs(x - 15.5), arch = Y > 22 ? dx < 8 : Y > 8 && dx * dx + (Y - 22) ** 2 * .42 < 64; if (y > 18 && Y < 58 && arch) return (x === 15 || x === 16 || Y % 12 === 0) ? 0 : lit && (y / 74 | 0) % 2 === v % 2 ? (bay(x, y) < .6 ? 5 : 6) : 0; if (y > 18 && Y < 61 && dx < 10 && Y > 6) return dim(4); if (x < 2) return dim(3); return dim(brick);
    }
    if (kind === 1) { // 工廠：方窗和橫樑
      const Y = (y - 14) % 46; if (y > 14 && Y > 8 && Y < 30 && x > 4 && x < 27) return x % 6 === 4 || Y % 8 === 0 ? 0 : lit && ((x / 6 | 0) + (y / 46 | 0) + v) % 3 === 0 ? 5 : (x + Y) % 17 < 2 ? 2 : 0; if (y > 14 && (Y === 40 || Y === 41)) return dim(4); if (y > 14 && Y > 41 && Y < 45) return dim(1); return dim(brick);
    }
    const k = (x + y) % 32, j = (x - y + 3200) % 32; if (x < 3 || x > 28) return dim(x === 0 || x === 28 ? 4 : 2); if (y % 32 < 3) return dim(y % 32 === 0 ? 4 : 2); if (k < 3 || j < 3) return dim(k === 0 || j === 0 ? 4 : 3); return lit && (x + 3) % 16 > 12 && (y + 5) % 32 > 28 ? 5 : 0; // 鋼骨
  });
}
const cap = z => paint(32, 12, [...z.wall, z.edge, mix(z.edge, z.wall[4], .5)], (x, y) => y === 0 ? 5 : y === 1 ? 6 : y === 2 ? 4 : y < 6 ? 3 : y === 6 ? 0 : y < 10 ? (x % 8 < 5 ? 2 : 0) : y === 10 ? 1 : 0);
// ---- 屋頂上的擺設（不會撞到） ----
function decor(z, k) {
  const [a, b, c, d, e] = z.wall, L = z.lit, box = (g, col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); }, o = canvas(64, 80), g = o.getContext("2d"), B = (...q) => box(g, ...q);
  if (k === 0) { B(a, 20, 30, 18, 50); B(c, 21, 31, 16, 49); B(d, 21, 31, 4, 49); for (let y = 38; y < 80; y += 7) B(b, 21, y, 16, 1); B(a, 18, 26, 22, 6); B(e, 19, 27, 20, 2); B(L, 22, 24, 14, 2); }
  if (k === 1) { for (const x of [14, 28, 42]) B(b, x, 56, 3, 24); B(a, 9, 24, 42, 34); B(c, 10, 25, 40, 32); B(d, 10, 25, 9, 32); B(b, 10, 34, 40, 2); B(b, 10, 47, 40, 2); for (let i = 0; i < 14; i++) B(b, 16 + i, 24 - i / 1.6, 28 - i * 2, 1); }
  if (k === 2) { B(b, 30, 10, 3, 70); for (const y of [20, 30, 40]) B(c, 24 + (y - 20) / 4, y, 15 - (y - 20) / 2, 2); B(L, 30, 7, 3, 3); for (let y = 50; y < 80; y += 6) B(b, 26, y, 11, 1); }
  if (k === 3) { B(b, 30, 8, 2, 72); B(L, 30, 6, 2, 2); for (let i = 0; i < 26; i++) B(i % 9 < 4 ? "#7a1f3c" : "#5c1530", 32 + i, 11 + Math.sin(i * .5) * 2, 1, 22 - (i > 18 ? (i - 18) * 2 : 0)); }
  if (k === 4) { for (let x = 2; x < 62; x += 10) { B(b, x, 64, 2, 16); B(d, x, 62, 2, 3); } B(b, 0, 68, 64, 1); B(b, 0, 74, 64, 1); }
  return o;
}
// 一個世界要畫的東西拆成一小份一小份，給畫面引擎分格慢慢做
export function zoneSteps(i, bw, bh, o) {
  const z = o.z = ZONES[i]; o.tiles = [[], [], []]; o.decor = [];
  return [
    () => { const s = sky(z, bh), c = o.sky = canvas(bw, bh), g = c.getContext("2d"); g.fillStyle = g.createPattern(s, "repeat"); g.fillRect(0, 0, bw, bh); },
    () => { o.moon = moon(z); o.cap = cap(z); o.beam = beamTile(z); }, () => { o.far = far(z); }, () => { o.cw = mix(z.works, z.sky[2], .3); o.works = works({ ...z, works: o.cw }); }, () => { o.cn = mix(z.near, z.sky[2], .38); o.near = near({ ...z, near: o.cn, lit: mix(z.lit, z.near, .5) }); },
    ...[0, 1, 2].flatMap(k => [0, 1, 2, 3].map(v => () => { o.tiles[k][v] = tile(z, k, v); })), ...[0, 1, 2, 3, 4].map(k => () => { o.decor[k] = decor(z, k); }),
  ];
}
// 上空的鋼樑：下緣那條青光＝勾得住的地方
export const beamTile = z => paint(32, 20, [...z.wall, "#1d6f74", "#49ffe1"], (x, y) => { if (y === 0) return 4; if (y < 3) return 3; if (y === 3) return 0; if (y === 19) return 6; if (y === 18) return 5; if (y > 14) return y === 15 ? 4 : x % 16 === 8 && y === 16 ? 4 : 2; if (x % 32 < 2) return 3; const k = (x + (y - 4) * 1.45) % 32, j = (x - (y - 4) * 1.45 + 64) % 32; return Math.abs(k - 16) < 1.6 || Math.abs(j - 16) < 1.6 ? 3 : -1; });
// ---- 共用小物 ----
export const chainTex = paint(5, 640, ["#0a1020", "#2a3966", "#5a74ac"], (x, y) => { const k = y % 10; if (k < 6) return x === 0 || x === 4 ? (k === 0 || k === 5 ? -1 : 1) : k === 0 || k === 5 ? 1 : x === 2 ? -1 : (x === 1 ? 2 : 0); return x === 2 ? 2 : x === 1 ? 0 : -1; });
export const orbTex = paint(9, 9, ["#17706e", "#49ffe1", "#fff"], (x, y) => { const d = Math.abs(x - 4) + Math.abs(y - 4); return d > 4 ? -1 : d === 4 ? 0 : d < 2 ? 2 : 1; });
export const barrelTex = paint(19, 25, ["#1d0912", "#4a1220", "#8a2030", "#d23c3a", "#ff8a4a", "#fff1c5"], (x, y) => { if ((x === 0 || x === 18) && (y < 2 || y > 22)) return -1; if (x === 0 || x === 18 || y === 0 || y === 24) return 0; if (y % 8 === 0) return 4; if (Math.abs(x - 9) + Math.abs(y - 12) < 5) return 5 - (Math.abs(x - 9) < 1 && y < 14 ? 5 : 0); return x < 4 ? 4 : x < 8 ? 3 : x < 13 ? 3 : 2; });
const lights = {};
export function lightTex(col) { if (lights[col]) return lights[col]; const c = canvas(64, 64), g = c.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32), [r, gg, b] = hex(col); for (const [s, a] of [[0, 1], [.25, .5], [.55, .16], [1, 0]]) q.addColorStop(s, `rgba(${r},${gg},${b},${a})`); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return lights[col] = c; }
export { TILEH };
