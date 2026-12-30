// 把維度的 JSON 變成真的地形。同一個種子永遠長一樣。
import { Cells } from "./cells.js";
import { hashText, noise1, noise2, rng, clamp } from "./rng.js";

export function generate(db, dim, seed = 1) {
  const [w, h] = dim.size, C = new Cells(db, w, h, seed), id = db.matId, S = hashText(dim.id) % 9973 + seed * 31, r = rng(S);
  // 生態系分段
  const total = dim.biomes.reduce((s, b) => s + b.width, 0), spans = []; let at = 0;
  for (const b of dim.biomes) { const n = b.width / total * w; spans.push({ b, x0: Math.round(at), x1: Math.round(at + n) }); at += n; }
  spans.at(-1).x1 = w; C.spans = spans;
  C.biomeAt = x => (spans.find(s => x < s.x1) ?? spans.at(-1)).b;
  const heightOf = (b, x) => b.surface * h + (noise1(x * b.freq, S) - 0.5) * 2 * b.amp + (noise1(x * b.freq * 3.7, S + 5) - 0.5) * b.amp * 0.5;
  const surf = C.surf = new Int16Array(w), BLEND = 46;
  for (let x = 0; x < w; x++) {
    const i = spans.findIndex(s => x < s.x1), s = spans[i]; let y = heightOf(s.b, x);
    const nxt = spans[i + 1], prv = spans[i - 1];
    if (nxt && s.x1 - x < BLEND) { const u = 0.5 - (s.x1 - x) / BLEND / 2; y += (heightOf(nxt.b, x) - y) * u; }
    if (prv && x - s.x0 < BLEND) { const u = 0.5 - (x - s.x0) / BLEND / 2; y += (heightOf(prv.b, x) - y) * u; }
    surf[x] = clamp(Math.round(y), 30, h - 24);
  }
  // 營地：世界正中央留一塊平地
  const camp = dim.camp && { x: Math.round(dim.camp.x * w), r: dim.camp.flat }, inCamp = (x, m = 0) => camp && Math.abs(x - camp.x) < camp.r + m;
  if (camp) { const y = camp.y = surf[camp.x]; for (let x = camp.x - camp.r - 40; x <= camp.x + camp.r + 40; x++) { const u = clamp((Math.abs(x - camp.x) - camp.r) / 40, 0, 1); surf[x] = Math.round(y + (surf[x] - y) * u); } C.camp = camp; }
  const layerOf = d => { let L = null; for (const l of dim.layers ?? []) if (d >= l.depth) L = l; return L; }; C.layerAt = (x, y) => layerOf(y - surf[clamp(x, 0, w - 1)]);
  const put = (x, y, v) => { if (x > 0 && y > 0 && x < w - 1 && y < h - 1) C.put(y * w + x, v); };
  const mark = (x, y, v, bright) => { if (x > 0 && y > 0 && x < w - 1 && y < h - 1) C.bg[y * w + x] = v | (bright ? 128 : 0); };

  // 地層、洞穴、礦
  for (let x = 1; x < w - 1; x++) {
    const jx = x + Math.round((noise1(x * 0.09, S + 9) - 0.5) * 14), b = C.biomeAt(clamp(jx, 0, w - 1)), top = surf[x];
    const T = id[b.top], U = id[b.sub], P = id[b.deep];
    const seaY = b.sea ? Math.round(b.sea.level * h) : h;
    for (let y = 1; y < h - 1; y++) {
      if (y < top) { if (y >= seaY) C.put(y * w + x, id[b.sea.cell]); continue; }
      const d = y - top, wob = noise1(x * 0.07 + y * 0.02, S + 3) * 6;
      let v = d < b.topDepth ? T : d < b.topDepth + b.subDepth + wob ? U : P;
      const L = dim.layers && layerOf(d + wob * 2 - 6); if (L) v = id[L.rock];
      C.bg[y * w + x] = L ? id[L.rock] : P;
      if (d > 14 + wob && (L ?? b).caves) { const n = noise2(x * 0.028, y * 0.05, S + 11), k = noise2(x * 0.07, y * 0.09, S + 12); if (Math.abs(n - 0.5) < 0.045 * (L ?? b).caves * 1.6 + 0.01 && k > 0.25) v = L?.flood ? id[L.flood] : L?.pool && k > 0.56 ? id[L.pool] : 0; }
      C.put(y * w + x, v);
    }
    for (const o of b.ores ?? []) if (r() < o.rate * 0.05 * (dim.layers ? 0.6 : 1)) {
      const y = top + 16 + r() * ((dim.layers ? 100 : h - top) - 26) | 0, R = 1 + r() * o.size | 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R && y + j > surf[clamp(x + i, 0, w - 1)] + 8 && y + j < h - 2 && r() < 0.86) put(x + i, y + j, id[o.cell]);
    }
  }
  for (const l of dim.layers ?? []) { const i = dim.layers.indexOf(l), lo = l.depth + 6, hi = dim.layers[i + 1]?.depth ?? 999; for (const o of l.ores ?? []) for (let n = 0; n < o.n; n++) { const x = 6 + r() * (w - 12) | 0, y = surf[x] + lo + r() * (Math.min(hi, h - surf[x] - 8) - lo) | 0, R = 1 + r() * o.size | 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R && y + j < h - 2 && r() < 0.86) put(x + i, y + j, id[o.cell]); } }
  // 直井：從地面通到地底，才走得下去
  for (const f of dim.shafts ?? []) { let x = f * w, y = surf[x | 0] - 3, vx = 0; const water = C.biomeAt(x | 0).sea; while (y < h - 40) { vx = clamp(vx + (r() - 0.5) * 1.2, -1.6, 1.6); x = clamp(x + vx, 12, w - 12); y += 1.5; const L = C.layerAt(x | 0, y | 0), fill = water && !L ? id[water.cell] : L?.flood ? id[L.flood] : 0; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) if (i * i + j * j <= 34) put(x + i | 0, y + j | 0, fill); } (C.shafts ??= []).push(f * w | 0); }
  // 池子
  for (const { b, x0, x1 } of spans) if (b.ponds) for (let x = x0 + 60; x < x1 - 60; x += b.ponds.every) {
    if (r() > b.ponds.chance) continue;
    const cx = x + (r() - 0.5) * b.ponds.every * 0.5 | 0, R = b.ponds.w * (0.7 + r() * 0.5), D = b.ponds.d; let lip = 0; if (inCamp(cx, R + 30) || C.shafts?.some(q => Math.abs(q - cx) < R + 14)) continue;
    for (let i = -R | 0; i <= R; i++) lip = Math.max(lip, surf[clamp(cx + i, 0, w - 1)]);
    for (let i = -R | 0; i <= R; i++) {
      const px = clamp(cx + i, 1, w - 2), dep = Math.round(D * Math.sqrt(1 - (i / R) ** 2));
      for (let y = surf[px]; y < lip + dep; y++) { put(px, y, y < lip ? 0 : id[b.ponds.cell]); if (y < lip + 1) C.bg[y * w + px] = 0; }
      for (let y = lip + dep; y < lip + dep + 3; y++) put(px, y, id[b.ponds.cell === "lava" ? "stone" : b.sub]);
      surf[px] = lip; (C.pond ??= new Uint8Array(w))[px] = 1;
    }
  }
  // 浮島
  if (dim.islands) for (let x = 60; x < w - 60; x += dim.islands.every) {
    const L = dim.islands, cx = x + r() * 60 | 0, R = L.w[0] / 2 + r() * (L.w[1] - L.w[0]) / 2, y = Math.max(18, surf[cx] * (0.25 + r() * 0.4)) | 0;
    for (let i = -R | 0; i <= R; i++) { const t = Math.round((1 - (i / R) ** 2) * (5 + R * 0.22) + noise1((cx + i) * 0.2, S) * 3); for (let j = 0; j < t; j++) put(cx + i, y + j, id[j < 2 ? L.top : L.body]); }
  }
  // 植物和建築
  const free = new Int16Array(w).fill(-1);
  for (const { b, x0, x1 } of spans) for (const f of b.features ?? []) for (let x = x0 + 20 + r() * f.every | 0; x < x1 - 20; x += f.every * (0.7 + r() * 0.6) | 0) {
    if (r() > f.chance) continue;
    if (f.tree) tree(f.tree, x); else stamp(db.stamps.stamps[f.stamp], x);
  }
  function tree(t, x, own) {
    if (!own && (inCamp(x, 12) || C.shafts?.some(q => Math.abs(q - x) < 14))) return; if (C.pond?.[x] || free[x] > 0) return;
    const y = surf[x], tall = t.shape === "pine" || own ? 1 : 1.9, H = (t.h[0] + r() * (t.h[1] - t.h[0])) * tall | 0, R = t.r[0] + r() * (t.r[1] - t.r[0]) | 0, w = own ? 2 : t.shape === "pine" ? 2 : 3 + (r() * 2 | 0), lean = (r() - 0.5) * 0.12, tx = j => x + Math.round(j * lean + Math.sin(j / 11 + x) * 1.2), W1 = id[t.trunk], L1 = id[t.leaf];
    for (let j = 0; j < H; j++) { const f = j < 4 ? 4 - j >> 1 : 0; for (let i = -f; i < w + f - (j > H * 0.7 ? 1 : 0); i++) put(tx(j) + i, y - 1 - j, W1); }
    const cy = y - H, puff = (ox, oy, a, b) => { for (let j = -b; j <= b * 0.6; j++) { const u = j / (j < 0 ? b : b * 0.6), half = a * Math.sqrt(Math.max(0, 1 - u * u)) + (r() * 2.4 - 1); for (let i = -half | 0; i <= half; i++) put(ox + i | 0, oy + j | 0, r() < (t.fruit ?? 0) ? id.berry : L1); } for (let i = -a * 0.8 | 0; i < a * 0.8; i++) if (r() < 0.22) for (let k = 0, n = 1 + r() * 4; k < n; k++) put(ox + i | 0, oy + b * 0.6 + k | 0, L1); };
    if (t.shape === "pine") for (let j = -R * 1.3 | 0; j < H * 0.72; j++) { const k = (j + R * 1.3) / (H * 0.72 + R * 1.3), s = k * 4 % 1, hw = Math.round((s * 0.45 + k * 0.62) * R) + (r() < 0.3 ? 1 : 0); for (let i = -hw; i <= hw; i++) put(tx(H - j) + 1 + i, cy + j, id[s < 0.2 && t.cap ? t.cap : t.leaf]); }
    else { puff(tx(H) + 1, cy, R * 1.25, R * 0.62); puff(tx(H) - R * 0.8, cy + R * 0.55, R * 0.85, R * 0.42); puff(tx(H) + R * 0.95, cy + R * 0.4, R * 0.8, R * 0.42); for (let b = 0; b < (own ? 1 : 3); b++) { const at = H * (0.5 + r() * 0.3) | 0, dir = b % 2 ? 1 : -1, n = R * (0.6 + r() * 0.5) | 0; for (let i = 0; i < n; i++) put(tx(at) + (dir > 0 ? w : 0) + dir * i, y - at - (i * 0.6 | 0), W1); puff(tx(at) + dir * (n + 2), y - at - n * 0.6 - 2, R * 0.6, R * 0.3); } }
    free[x] = 1;
  }
  function stamp(s, x, own) {
    if (!s || (!own && (inCamp(x, s.rows[0].length / 2 + 4) || C.shafts?.some(q => Math.abs(q - x) < s.rows[0].length / 2 + 10)))) return;
    const W = s.rows[0].length, H = s.rows.length, x0 = x - (W >> 1); let y = 0;
    for (let i = 0; i < W; i++) { const q = clamp(x0 + i, 0, w - 1); if (free[q] === 2 && W > 12) return; if (C.pond?.[q] && W > 12) return; y = Math.max(y, surf[q]); }
    if (y - H < 4) return;
    const lo = Math.min(...Array.from({ length: W }, (_, i) => surf[clamp(x0 + i, 0, w - 1)]));
    if (W > 12 && y - lo > 14) return;
    if (W > 12) y = Math.round((y + lo) / 2);
    s.rows.forEach((row, j) => { for (let i = 0; i < W; i++) {
      const ch = row[i], px = x0 + i, py = y - H + j;
      if (s.layer === "back" && W > 12 && py < y) { const c = C.get(px, py); if (db.M.block[c] && c !== C.edge) put(px, py, 0); }
      if (ch === ".") continue;
      const v = id[db.stamps.legend[ch]];
      if (s.layer === "back" && !s.solid.includes(ch)) mark(px, py, v, true); else put(px, py, v);
    } });
    if (W > 12) for (let i = 0; i < W; i++) { const px = clamp(x0 + i, 1, w - 2); free[px] = 2; for (let q = y; q < surf[px]; q++) put(px, q, id[C.biomeAt(px).top]); surf[px] = y; }
  }
  // 地上的小東西：草尖、小花、碎糖
  for (const { b, x0, x1 } of spans) if (b.tufts) for (let x = x0 + 2; x < x1 - 2; x++) if (!C.pond?.[x] && r() < b.tufts.chance) { const y = surf[x], n = 1 + (r() < 0.5) + (r() < 0.2), v = b.tufts.cells[r() * b.tufts.cells.length | 0]; if (C.get(x, y - 1) === 0 && db.M.block[C.get(x, y)]) for (let j = 1; j <= n; j++) if (!C.get(x, y - j)) put(x, y - j, id[j === n ? v : b.tufts.cells[0]]); }
  if (camp) { for (const [s, dx] of dim.camp.stamps) stamp(db.stamps.stamps[s], camp.x + dx, true); if (dim.camp.tree !== false) tree({ trunk: "wood", leaf: "leaf", h: [15, 16], r: [11, 12], fruit: 0.06 }, camp.x + 46, true); }
  // 404 界：把地圖切塊亂放，留下破洞
  if (dim.shatter) for (let k = 0; k < w * h / 2600 * dim.shatter; k++) {
    const bw = 8 + r() * 30 | 0, bh = 6 + r() * 20 | 0, sx = 4 + r() * (w - bw - 8) | 0, sy = 4 + r() * (h - bh - 8) | 0, dx = clamp(sx + (r() - 0.5) * 90 | 0, 4, w - bw - 4), dy = clamp(sy + (r() - 0.5) * 120 | 0, 4, h - bh - 4);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const a = (sy + j) * w + sx + i, b = (dy + j) * w + dx + i; if (r() < 0.97) { const m = C.m[a], g = C.bg[a]; C.put(a, C.m[b]); C.bg[a] = C.bg[b]; C.put(b, m); C.bg[b] = g; } }
  }
  // flip：整張地圖上下顛倒（正式地圖不用，會頭暈；引擎保留給實驗）
  if (dim.flip) for (const A of [C.m, C.bg, C.life]) for (let y = 0; y < h >> 1; y++) { const a = y * w, b = (h - 1 - y) * w, t = A.slice(a, a + w); A.copyWithin(a, b, b + w); A.set(t, b); }
  // 邊框
  for (let x = 0; x < w; x++) C.m[x] = C.m[(h - 1) * w + x] = C.edge;
  for (let y = 0; y < h; y++) C.m[y * w] = C.m[y * w + w - 1] = C.edge;
  return C;
}
