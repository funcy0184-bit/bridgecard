// 程式畫的像素圖：等角城市地圖、人物頭像。沒有任何圖檔
import { canvas, dice } from "../../hub/pixel.js";

const W = 280, H = 184, CX = 140, CY = 34;
const px = (x, y) => CX + x - y, py = (x, y, z = 0) => CY + (x + y) / 2 - z;
// 地圖座標 ↔ 畫面百分比（警車、圖釘都用這個擺）
export const place = (x, y, z = 0) => ({ left: px(x, y) / W * 100, top: py(x, y, z) / H * 100 });
export const unplace = (u, v) => { const a = u * W - CX, b = (v * H - CY) * 2; return [(a + b) / 2, (b - a) / 2]; };
const dot = (c, col, x, y, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };

// 地面上的一塊平行四邊形
function flat(c, x, y, w, d, col, z = 0) {
  c.fillStyle = col;
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) c.fillRect(px(x + i, y + j) - 1, Math.floor(py(x + i, y + j, z)), 2, 1);
}
// 等角方塊：左面、右面、屋頂，一直條一直條畫，邊緣才會乾淨
function prism(c, x, y, w, d, h, [top, left, right], z = 0) {
  for (let i = 0; i < w; i++) dot(c, left, px(x + i, y + d) , Math.floor(py(x + i, y + d, z + h)), 1, h + 1);
  for (let j = 0; j < d; j++) dot(c, right, px(x + w, y + j) - 1, Math.floor(py(x + w, y + j, z + h)), 1, h + 1);
  flat(c, x, y, w, d, top, z + h);
}
// 窗戶：回傳位置，亮不亮由每晚的治安決定
function windows(list, at, x, y, w, d, h, r, step = 4) {
  for (let z = 4; z < h - 2; z += 5) {
    for (let i = 2; i < w - 1; i += step) list.push({ at, x: px(x + i, y + d), y: Math.floor(py(x + i, y + d, z)) - 1, r: r() });
    for (let j = 2; j < d - 1; j += step) list.push({ at, x: px(x + w, y + j) - 2, y: Math.floor(py(x + w, y + j, z)) - 1, r: r() });
  }
}

const BLOCK = { bank: [0, 0], port: [74, 0], old: [0, 74], night: [74, 74] };
export const CENTER = Object.fromEntries(Object.entries(BLOCK).map(([k, [x, y]]) => [k, { left: px(x + 29, y + 29) / W * 100, top: py(x + 29, y + 29, 8) / H * 100 }]));

export function drawCity() {
  const base = canvas(W, H), c = base.getContext("2d"), win = [], r = dice(77);
  // 海與底座
  flat(c, -4, -4, 140, 140, "#221c3f", -7); for (let k = -6; k < 0; k++) flat(c, -4, -4, 140, 140, k < -3 ? "#191430" : "#2a234b", k);
  flat(c, -4, -4, 140, 140, "#3a3358");
  // 十字路
  flat(c, 60, -4, 12, 140, "#2a2543"); flat(c, -4, 60, 140, 12, "#2a2543");
  for (let i = 0; i < 136; i += 8) { flat(c, 65, i, 1, 4, "#e8c66a"); flat(c, i, 65, 4, 1, "#e8c66a"); }
  const ground = { bank: "#4b4a78", port: "#3f5168", old: "#5a4650", night: "#54406a" };
  for (const k in BLOCK) { const [x, y] = BLOCK[k]; flat(c, x, y, 58, 58, ground[k]); }
  const tower = (at, x, y, w, d, h, col) => { prism(c, x, y, w, d, h, col); windows(win, at, x, y, w, d, h, r); };
  // 金融區：高樓
  const glass = ["#8fa0d8", "#4a5596", "#363f78"], steel = ["#a79ad6", "#5d4f93", "#443a75"];
  tower("bank", 4, 4, 14, 14, 40, steel); tower("bank", 24, 4, 12, 12, 28, glass); tower("bank", 42, 5, 13, 13, 34, steel);
  tower("bank", 4, 24, 12, 13, 30, glass); tower("bank", 23, 22, 16, 16, 46, glass); dot(c, "#ff5a5a", px(31, 30), py(31, 30, 54), 1, 1); dot(c, "#a7b4e8", px(31, 30), py(31, 30, 53), 1, 7);
  tower("bank", 45, 26, 10, 12, 20, steel); tower("bank", 5, 43, 13, 11, 18, steel); tower("bank", 26, 44, 11, 10, 14, glass); 
  // 總部：金融區靠路口那一角，藍白招牌加旗子
  prism(c, 43, 43, 14, 14, 15, ["#dfe6ff", "#3f6fe0", "#2f55b8"]); windows(win, "hq", 43, 43, 14, 14, 13, r); prism(c, 46, 46, 8, 8, 3, ["#3f6fe0", "#c9d4f8", "#9fb0e4"], 15); dot(c, "#e8ecff", px(50, 50), py(50, 50, 32), 1, 14); dot(c, "#ff5a5a", px(50, 50) + 1, py(50, 50, 32), 6, 4);
  // 港口區：水面、貨櫃、吊車
  const X = 74; flat(c, X + 32, 0, 30, 58, "#1f4a6e"); for (let i = 0; i < 26; i++) flat(c, X + 33 + (r() * 24 | 0), r() * 56 | 0, 4, 1, "#3f86a8");
  const box3 = [["#e07a4a", "#a84a2c", "#843722"], ["#4fae9c", "#2d776c", "#225c55"], ["#d9b24a", "#9c7a2a", "#7a5f20"], ["#6a86d0", "#41579a", "#334579"]];
  for (const [x, y, n, k] of [[2, 4, 2, 0], [2, 14, 3, 1], [2, 24, 1, 2], [18, 4, 1, 3], [18, 14, 2, 2], [18, 34, 2, 0], [2, 44, 2, 3], [18, 46, 1, 1]]) for (let i = 0; i < n; i++) prism(c, X + x, y, 12, 6, 6, box3[(k + i) % 4], i * 7);
  prism(c, X + 28, 22, 3, 3, 36, ["#ffb04a", "#d9772f", "#a85522"]); prism(c, X + 22, 22, 32, 3, 3, ["#ffb04a", "#d9772f", "#a85522"], 36); dot(c, "#1a1530", px(X + 48, 24), py(X + 48, 24, 36), 1, 16);
  prism(c, X + 40, 28, 12, 24, 5, ["#d8dbe8", "#8a4050", "#6b2f40"]); prism(c, X + 42, 42, 8, 7, 8, ["#f3efe2", "#c9c4c0", "#a29ca4"], 5); windows(win, "port", X + 42, 42, 8, 7, 11, r, 3);
  // 老城區：矮房紅瓦
  const Y = 74, roofs = [["#c8573f", "#b99a7a", "#93775f"], ["#b0483c", "#a68c78", "#82695a"], ["#7a8f6a", "#c0a888", "#998268"]];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) { if (gx === 2 && gy === 1) continue; const x = 2 + gx * 14, y = Y + 2 + gy * 14, h = 8 + (r() * 3 | 0) * 4; prism(c, x, y, 10, 10, h, roofs[r() * 3 | 0]); windows(win, "old", x, y, 10, 10, h + 3, r, 4); if (r() < .5) prism(c, x + 3, y + 2, 3, 3, 4, ["#c9d3de", "#8894a8", "#667086"], h); }
  prism(c, 34, Y + 20, 2, 2, 7, ["#6b4a3a", "#6b4a3a", "#513629"]); prism(c, 30, Y + 16, 10, 10, 8, ["#5f9a5c", "#417544", "#315c39"], 6);
  // 夜市區：攤位和燈籠
  const tents = [["#ff7a59", "#8c3a4a", "#6e2c40"], ["#ffd36b", "#9c6a3a", "#7a5030"], ["#5fd0c0", "#2f7a80", "#245f68"], ["#ff8fc0", "#94406e", "#743158"]];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) { const x = X + 3 + gx * 14, y = Y + 3 + gy * 14; prism(c, x, y, 9, 7, 5, tents[(gx + gy * 3) % 4]); win.push({ at: "night", x: px(x + 4, y + 7), y: Math.floor(py(x + 4, y + 7, 3)), r: r(), big: true }); }
  const lanterns = []; for (let g = 0; g < 4; g++) for (let i = 0; i < 9; i++) { const x = X + 2 + i * 6.5, y = Y + 12 + g * 14; lanterns.push([px(x, y), py(x, y, 13 - Math.sin(i / 8 * Math.PI) * 3)]); }
  return { base, win, lanterns };
}

// 每一格畫面：窗戶亮暗跟著治安走，太亂的區會冒煙；有案子的區閃警燈
export function paintCity(ctx, city, t, safe, hot, night, cars = []) {
  ctx.clearRect(0, 0, W, H); ctx.drawImage(city.base, 0, 0);
  if (night > 0) { ctx.globalCompositeOperation = "source-atop"; ctx.fillStyle = `rgba(16,10,52,${.46 * night})`; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; }
  for (const w of city.win) {
    const lit = w.r < (w.at === "hq" ? .95 : .12 + safe[w.at] / 100 * .8), off = !lit || (safe[w.at] < 30 && Math.sin(t * 9 + w.r * 40) > .6);
    dot(ctx, off ? "#1d1836" : w.big ? "#fff0b0" : w.r * 10 % 1 < .3 ? "#ffd36b" : "#ffeeb8", w.x, w.y, 2, w.big ? 3 : 2);
  }
  city.lanterns.forEach(([x, y], i) => dot(ctx, (i + Math.floor(t * 2)) % 3 ? "#ff6a4a" : "#ffd36b", x, y, 2, 2));
  // 車流
  for (let i = 0; i < 6; i++) {
    const p = (t * (9 + i % 3 * 3) + i * 41) % 138 - 3, across = i % 2, back = i % 4 > 1, q = back ? 134 - p : p, lane = back ? 62 : 68;
    const x = across ? q : lane, y = across ? lane : q; if (x > 134 || y > 134) continue;
    dot(ctx, "#120d26", px(x, y) - 1, py(x, y, 2), 4, 2); dot(ctx, back ? "#ff4d4d" : "#fff3c4", px(x, y) - 1, py(x, y, 1), 2, 1);
  }
  // 出事的地方：紅圈往外擴
  for (const { x, y, urgent } of hot) { const k = (t * .8) % 1; ctx.globalAlpha = 1 - k; ctx.strokeStyle = urgent ? "#ff4d5e" : "#ffd34a"; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(px(x, y), py(x, y), 5 + k * 14, 3 + k * 7, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  // 警車：先畫要走的路線，再畫車
  for (const c of cars) { let a = c.x, b = c.y; for (const [x, y] of c.path) { const n = Math.max(Math.abs(x - a), Math.abs(y - b)), off = t * 8 % 6; for (let i = 6 - off; i < n; i += 6) dot(ctx, c.on ? "#fff6df" : "#7da2ff", px(a + (x - a) * i / n, b + (y - b) * i / n) - 1, py(a + (x - a) * i / n, b + (y - b) * i / n), 2, 1); a = x; b = y; } }
  cars.forEach((c, i) => {
    const sx = Math.round(px(c.x, c.y) + (c.dx ?? 0)), sy = Math.round(py(c.x, c.y, 3) + (c.dy ?? 0)), a = Math.floor(t * 6 + i) % 2, lit = c.path.length || c.busy;
    dot(ctx, "#120d26", sx - 6, sy, 12, 5); dot(ctx, "#120d26", sx - 3, sy - 3, 7, 4); if (c.boss) { dot(ctx, "#28407e", sx - 5, sy, 10, 3); dot(ctx, "#6f8fd6", sx - 2, sy - 2, 5, 2); dot(ctx, "#fff3c4", sx + 4, sy + 1, 1, 1); if (c.busy) for (let q = 0; q < 4; q++) dot(ctx, "#cfc6ea", sx - 6 + (t * 20 + q * 5) % 14, sy - 6 - (t * 12 + q * 3) % 8, 2, 2); dot(ctx, "#ff5a5a", sx - 5, sy + 1, 1, 1); return; }
    dot(ctx, "#f4f1ff", sx - 5, sy, 10, 2); dot(ctx, "#3f6fe0", sx - 5, sy + 2, 10, 1); dot(ctx, "#9fd0ff", sx - 2, sy - 2, 5, 2);
    dot(ctx, lit && a ? "#ff3b4e" : "#7a2436", sx - 2, sy - 5, 2, 2); dot(ctx, lit && !a ? "#6aa0ff" : "#26407e", sx + 1, sy - 5, 2, 2); dot(ctx, "#8d86a6", sx - 4, sy + 3, 2, 2); dot(ctx, "#8d86a6", sx + 3, sy + 3, 2, 2);
  });
  for (const k in safe) if (safe[k] < 30) { const [x, y] = BLOCK[k]; for (let i = 0; i < 12; i++) { const p = (t * .35 + i / 12) % 1; ctx.globalAlpha = .6 * (1 - p); const s = 3 + p * 6; dot(ctx, p < .15 ? "#ff8a3a" : "#8d86a6", px(x + 20, y + 30) + Math.sin(i * 2 + p * 5) * 5, py(x + 20, y + 30, 12 + p * 42), s, s); } ctx.globalAlpha = 1; }
}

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
