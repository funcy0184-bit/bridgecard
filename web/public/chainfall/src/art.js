// 程式生成的像素材質。1 個美術像素＝2 個世界像素。
import { rng, clamp } from "./ctx.js";
export const PAL = { abyss: "#0B0C16", night: "#172440", violet: "#503568", teal: "#287D83", soul: "#49FFE1", forge: "#FF702E", crimson: "#EF3154", cream: "#FFF1C5" };
export const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
export const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);

// fn(x,y) 回傳色盤索引或 -1（透明）
export function paint(w, h, pal, fn) {
  const c = canvas(w, h), g = c.getContext("2d"), im = g.createImageData(c.width, c.height), P = pal.map(hex);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = fn(x, y, c.width, c.height); if (i < 0) continue;
    const q = P[clamp(i, 0, P.length - 1) | 0], k = (y * c.width + x) * 4;
    im.data[k] = q[0]; im.data[k + 1] = q[1]; im.data[k + 2] = q[2]; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}
const STONE = ["#12162a", "#26304f", "#354368", "#485a83", "#6c81a8", "#9db2cc"];
const STEEL = ["#10131f", "#232a40", "#333e58", "#4a5a78", "#7288a4", "#a9c3cf"];
const WOOD = ["#1c1016", "#3a2024", "#57302c", "#7a4636", "#a36a48", "#c99a68"];
const RED = ["#1d0912", "#4a1220", "#7a1c2c", "#b02f35", "#e2593b", "#ffc27a"];

function brick(x, y, w, h, r, bw = 13, bh = 7) {
  const row = y / bh | 0, ox = row % 2 * (bw >> 1), bx = (x + ox) % bw, by = y % bh, id = ((x + ox) / bw | 0) * 7 + row * 13;
  if (by === bh - 1 || bx === bw - 1) return 1;
  let v = 2 + (id * 37 % 5 > 2 ? 1 : 0);
  if (by === 0) v++; if (r() < .07) v--; if (r() < .03) v++;
  return v;
}
const cache = new Map();
export function pieceTex(type, W, H, seed = 0) {
  const w = Math.round(W / 2), h = Math.round(H / 2), key = `${type}:${w}x${h}:${seed % 6}`;
  if (cache.has(key)) return cache.get(key);
  const r = rng(seed % 6 * 97 + w * 13 + h + type.length), edge = (x, y) => x === 0 || y === 0 || x === w - 1 || y === h - 1;
  let c;
  if (type === "pillar") c = paint(w, h, STONE, (x, y) => {
    if (edge(x, y)) return 0;
    if (y < 6 || y > h - 7) return y === 1 || y === h - 6 ? 5 : y === 5 || y === h - 2 ? 1 : 3 + (r() < .1 ? -1 : 0);
    if (x < 2 || x > w - 3) return y % 9 === 4 ? 4 : 1; // 兩側鐵條
    const v = [4, 4, 3, 3, 3, 2, 2, 3, 2, 1, 1][clamp((x - 2) / (w - 4) * 11 | 0, 0, 10)]; // 圓柱溝槽
    return y % 22 === 21 ? 1 : y % 22 === 0 ? v + 1 : r() < .08 ? v - 1 : v;
  });
  else if (type === "slab") c = paint(w, h, STEEL, (x, y) => {
    if (y === 0) return 5; if (y === h - 1 || x === 0 || x === w - 1) return 0;
    if (y < 3) return 4; if (y === 3) return 1; if (y > h - 4) return y === h - 3 ? 4 : 2;
    const k = (x + y) % 16, j = (x - y + 160) % 16; return k < 2 || j < 2 ? 3 : 1; // 桁架
  });
  else if (type === "floor") c = paint(w, h, STEEL, (x, y) => {
    if (edge(x, y)) return y === 0 ? 5 : 0; if (y < 5) return (x + y) % 8 < 4 ? 4 : 1; if (y === 5) return 0;
    return x % 12 === 6 && y % 7 === 3 ? 5 : r() < .1 ? 1 : 2 + (y < 9 ? 1 : 0);
  });
  else if (type === "block") c = paint(w, h, STONE, (x, y) => edge(x, y) ? 0 : x === 1 || y === 1 ? 5 : x === w - 2 || y === h - 2 ? 1 : (r() < .12 ? 2 : r() < .06 ? 4 : 3));
  else if (type === "panel") { // 後牆：拱窗，會透出外面的光
    c = paint(w, h, ["#0f1326", "#181f38", "#202a49", "#2a375c", "#ff9a4a", "#ffd58a"], (x, y) => {
      const cx = w / 2, aw = 13, top = 14, dx = Math.abs(x + .5 - cx), arch = y > top + aw ? dx < aw : (dx * dx + (y - top - aw) ** 2 < aw * aw * (1.1 - dx / aw * .2));
      if (arch && y < h - 14) return (x - (cx | 0)) % 7 === 0 || (y - top) % 11 === 0 ? 0 : seed % 3 === 1 ? (r() < .55 ? 4 : 5) : -1;
      if (dx < aw + 2 && y > top - 3 && y < h - 12) return 3;
      return Math.max(0, brick(x, y, w, h, r) - 1);
    });
  }
  else if (type === "crate") c = paint(w, h, WOOD, (x, y) => {
    if (edge(x, y)) return 0; const f = 4;
    if (x < f || y < f || x > w - f - 1 || y > h - f - 1) return x === 1 || y === 1 ? 5 : (x === f - 1 || y === f - 1) ? 1 : 4;
    if (Math.abs(x - y) < 2) return 4; if (Math.abs(x - y) === 2) return 1;
    return y % 5 === 0 ? 1 : r() < .15 ? 2 : 3;
  });
  else if (type === "barrel") c = paint(w, h, RED, (x, y) => {
    if (edge(x, y)) return (x === 0 || x === w - 1) && (y < 2 || y > h - 3) ? -1 : 0;
    const v = [2, 3, 4, 3, 3, 2, 2, 1, 1][clamp(x / w * 9 | 0, 0, 8)];
    if (y === 6 || y === h - 7) return v + 1; if (y === 7 || y === h - 6) return 0;
    if (y > 9 && y < h - 9) { const dx = Math.abs(x - w / 2 + .5), dy = y - 10; return dx < dy * .55 ? 5 : v; }
    return v;
  });
  else if (type === "hammer") c = paint(w, h, ["#0b0e1a", "#2a3350", "#465576", "#6d83a5", "#b6cfda", "#6b4630", "#ff702e", "#ffc66b"], (x, y) => {
    const cx = w / 2, dx = Math.abs(x + .5 - cx), hy = 25;
    if (y < hy) { if (dx > cx - 1 || y === 0 || y === hy - 1) return dx > cx - 2 && (y < 2 || y > hy - 3) ? -1 : 0; if (dx > cx - 6) return y < 3 ? 4 : dx > cx - 3 ? 2 : 3; if (Math.abs(dx - (cx - 7)) < 1) return 0; const rune = Math.abs(dx - Math.abs(y - 12) * .8) < 1.2 && Math.abs(y - 12) < 8; return rune ? (Math.abs(y - 12) < 4 ? 7 : 6) : y < 3 ? 3 : (x * 7 + y * 13) % 17 === 0 ? 1 : y > hy - 5 ? 1 : 2; }
    if (dx > 3.5) return -1; if (dx > 2.4) return 0; return y > h - 5 ? 4 : (y + x) % 7 < 2 ? 1 : 5;
  });
  else if (type === "axe") c = paint(w, h, ["#0b0e1a", "#3a2230", "#5c6d90", "#93abc4", "#eaf6f5", "#6b4630", "#ef3154", "#ff9aa8"], (x, y) => {
    const cx = w / 2, dx = Math.abs(x + .5 - cx), cy = 15, dy = Math.abs(y - cy), half = 5 + dx * .47, arc = Math.sqrt(Math.max(0, 23 * 23 - dy * dy * 1.15)); // 雙刃：越外側越寬
    if (dx > 3 && dx < arc && dy < half && y >= 0) { if (dx > arc - 1.5) return 4; if (dy > half - 1.2) return 0; if (dx > arc - 4) return 3; return dx < 8 ? 1 : Math.abs(dx - 11) < 1 ? 6 : (x + y) % 9 === 0 ? 3 : 2; }
    if (dx <= 3 && y < 32 && y > 1) return dx > 2.2 ? 0 : Math.abs(y - cy) < 3 ? 7 : 2;
    if (dx > 3.5 || y < 2) return -1; if (dx > 2.4) return 0; return y > h - 5 ? 3 : y % 6 < 2 ? 1 : 5;
  });
  else if (type === "shield") c = paint(w, h, ["#0b0e1a", "#1d3f4d", "#2f6f78", "#5fb3ae", "#c9f3ee", "#49ffe1", "#26304f"], (x, y) => {
    const dx = x + .5 - w / 2, dy = y + .5 - h / 2, d = Math.hypot(dx, dy), R = w / 2; if (d > R) return -1; if (d > R - 1.2) return 0;
    if (d > R - 4) return dx + dy < 0 ? 4 : 3; if (d > R - 5.2) return 0; if (d < 3) return 5; if (d < 5) return dx + dy < 0 ? 4 : 2; if (d < 6) return 0;
    if (Math.abs(dx) < 1 || Math.abs(dy) < 1) return 3; return dx + dy < -4 ? 2 : (x + y) % 8 === 0 ? 6 : 1;
  });
  else c = paint(w, h, STEEL, (x, y) => edge(x, y) ? 0 : x < 3 || y < 3 ? 4 : x > w - 4 || y > h - 4 ? 1 : (x % 9 === 4 && (y === 5 || y === h - 6)) ? 5 : Math.abs(x - w / 2) < 7 && Math.abs(y - h / 2) < 7 ? (Math.abs(x - w / 2) + Math.abs(y - h / 2) < 6 ? 5 : 1) : r() < .1 ? 2 : 3);
  cache.set(key, c); return c;
}
export function crackTex(W, H, stage, seed) {
  const w = Math.round(W / 2), h = Math.round(H / 2), key = `crack:${w}x${h}:${stage}:${seed % 4}`;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(w, h), g = c.getContext("2d"), r = rng(seed % 4 * 31 + 5);
  for (let i = 0; i < stage * 3; i++) {
    let x = r() * w, y = r() * h, a = r() * 7;
    for (let k = 0; k < 8 + stage * 7; k++) { a += (r() - .5) * 1.5; x += Math.cos(a); y += Math.sin(a); g.fillStyle = "#070913"; g.fillRect(x | 0, y | 0, r() < .3 ? 2 : 1, 1); if (r() < .4) { g.fillStyle = "#8fa3c4"; g.fillRect(x | 0, (y | 0) + 1, 1, 1); } }
  }
  if (stage > 1) for (let i = 0; i < stage * 2; i++) { const e = r() < .5, s = 2 + r() * 4 | 0; g.clearRect(0, 0, 0, 0); g.fillStyle = "#0a0c18"; g.fillRect(e ? (r() < .5 ? 0 : w - s) : r() * w | 0, e ? r() * h | 0 : (r() < .5 ? 0 : h - s), s, s); }
  cache.set(key, c); return c;
}
// 柔光圓：給光照圖和發光用
const lights = new Map();
export function lightTex(color) {
  if (lights.has(color)) return lights.get(color);
  const c = canvas(64, 64), g = c.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32), [r, gg, b] = hex(color);
  q.addColorStop(0, `rgba(${r},${gg},${b},1)`); q.addColorStop(.35, `rgba(${r},${gg},${b},.45)`); q.addColorStop(.7, `rgba(${r},${gg},${b},.1)`); q.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = q; g.fillRect(0, 0, 64, 64); lights.set(color, c); return c;
}
export function gearTex(R, teeth, pal, frames = 8) {
  return Array.from({ length: frames }, (_, f) => paint(R * 2 + 2, R * 2 + 2, pal, (x, y) => {
    const dx = x - R, dy = y - R, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + f / frames * Math.PI * 2 / teeth, t = (a / (Math.PI * 2) * teeth % 1 + 1) % 1, out = t < .5 ? R : R * .86;
    if (d > out) return -1; if (d < R * .13) return d < R * .07 ? -1 : 2;
    if (d > R * .7) return d > out - 1.5 ? 0 : d > R * .78 && d < R * .82 ? 0 : dy < 0 ? 2 : 1;
    if (d < R * .26) return 1;
    const sp = (a / (Math.PI * 2) * 6 % 1 + 1) % 1; return Math.abs(sp - .5) * d < R * .045 * 6 / 6 + .5 ? 1 : -1;
  }));
}
