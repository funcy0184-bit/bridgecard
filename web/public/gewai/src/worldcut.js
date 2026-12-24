// 整個世界切開來看：一種元素一個顏色。只是示意「大概長什麼樣子」，每一層怎麼玩還沒定。
import { T } from "./seed.js";
const B = 32, H = 44, G = 7; // 一段 32 格寬；電腦並排三段，手機一段
export function worldCut(n = 1) {
  const W = B * n, m = new Uint8Array(W * H), set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) m[y * W + x] = v; }, at = (x, y) => y < 0 ? 0 : y >= H ? 3 : m[y * W + Math.max(0, Math.min(W - 1, x))], r = (x, y) => { let q = Math.imul(x + 7, 374761393) + Math.imul(y + 3, 668265263); q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) % 1000 / 1000; };
  const base = y => y < G + 9 ? 1 : y < G + 18 ? 9 : y < G + 27 ? 6 : 2; for (let y = G; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.round(Math.sin(x * 0.42) * 0.8 + Math.sin(x * 0.17 + 1)), v = base(y + e); set(x, y, y >= H - 1 ? 3 : v); if (v !== 2 && r(x >> 1, y >> 1) < 0.07) set(x, y, 2); if (v === 9 && r(x, (y >> 1) + 50) < 0.06) set(x, y, 8); if (v === 1 && r(x >> 2, (y >> 1) + 90) < 0.06) set(x, y, 5); }
  const P = [], L = []; for (let s = 0; s < n; s++) { const o = s * B, fill = (x0, y0, w, h, v = 0) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(o + x, G + y, v); }, put = (k, x, y, a = {}) => P.push([k, (o + x) * T, (G + y) * T, a]);
    if (s % 2 === 0) { fill(23, 0, 7, 2, 5); fill(24, 0, 5, 1, 4); put("bush1", 3, 0); put("bush0", 19.5, 0); if (!s) { put("pot1", 9, 0); put("me", 12, 0); } } else { put("bush1", 8, 0); put("bush1", 22, 0); put("beast", 15, 0, { flip: true }); }
    fill(3, 3, 9, 3); fill(12, 4, 6, 2); fill(17, 4, 2, 9); put("beast", 7, 6); put("shroom", 12.6, 6); put("shroom", 14.6, 6); // 土
    fill(19, 10, 10, 4); fill(4, 11, 10, 3); fill(14, 12, 5, 2); put("glowy", 23, 14, { flip: true }); put("glowy", 26.5, 14); put("leafy", 8, 14); fill(28, 13, 2, 8); // 煤
    fill(14, 20, 16, 4); fill(16, 23, 7, 2, 4); fill(3, 20, 8, 4); fill(11, 22, 3, 2); fill(6, 24, 2, 7); put("wet", 19.5, 24.6, { swim: true }); put("icy", 6.5, 24, { flip: true }); put("icy", 26.5, 24); // 冰
    fill(4, 30, 24, 5); fill(13, 34, 8, 2, 7); put("hot", 8, 35); put("hot", 24, 35, { flip: true }); } // 岩漿
  const lx = (n > 1 ? B + 24 : 9) * T, d = n > 1 ? T : 0; L.push([lx, (G + 2.6) * T, "地面：土、草、沙、水"], [lx - 6 * d, (G + 8.7) * T, "很黑：煤、會亮的石頭"], [lx - 2 * d, (G + 18.6) * T, "很冷：冰、水"], [lx - 4 * d, (G + 28.7) * T, "很燙：石頭、岩漿"]);
  return { W, H, labels: L, draw(R, cam) { R.line = G * T; R.ground(cam, W, H, at, (x, y) => y < G, (x, y) => y === G && at(x, y) === 1); P.forEach(([k, x, y, a], i) => { const live = !["bush1", "bush0", "pot1", "shroom"].includes(k); R.put(k, x + (a.swim ? Math.sin(R.t * 0.6 + i) * 24 : 0), y, { flip: a.swim ? Math.cos(R.t * 0.6 + i) < 0 : !!a.flip, dy: live && Math.sin(R.t * 2.4 + i) > 0.7 ? -1 : 0, f: k === "beast" && (R.t + i) % 3 < 0.14 ? "blink" : 0 }); }); } };
}
