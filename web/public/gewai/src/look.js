// 「第一隻」的畫面。規矩：像素大顆、純平塗、一種元素一個顏色。沒有漸層、描邊、光影。
// 一顆像素＝世界的 2 單位，一格地＝8×8 顆。圖全部寫在這裡，一個字母一個顏色。
import { T } from "./seed.js";
export const U = 2, N = T / U;
export const C = { // 整個世界只用這些顏色
  sky: "#e9e4d8", far: "#dcd5c4", cloud: "#f5f2ea", sun: "#efc98a", soil: "#9c7a60", soil2: "#8b6b53", hole: "#5e4a3f", stone: "#a3a49e", stone2: "#8c8d88", bed: "#54504c", grass: "#8fa66b", grass2: "#7b9359", ink: "#33302d", cream: "#f3ead8",
  clay: "#d4805f", clay2: "#bb6a4b", water: "#7fa9b8", water2: "#98bcc8", sand: "#d9c08c", sand2: "#c9ae78", ice: "#c9dde0", ice2: "#e3eeee", lava: "#d9623f", lava2: "#eb9a52", glow: "#ecd27a", glow2: "#d3b558", coal: "#4a4644", coal2: "#5d5855", berry: "#c4524a", moss: "#6f8a63", me: "#587888", me2: "#486472",
};
const S = { // 每張圖：字母對顏色
  beast: { a: { b: "clay", d: "clay2", E: "ink", w: "cream", s: "sand" }, f: [
    ["....www........", "...wwwww.......", ".....s.........", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..bbbbbEbbbEb..", "bbbbbbbEbbbEbbb", "bbbbbbbbbbbbbbb", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..d.d.....d.d..", "..d.d.....d.d.."],
    ["....www........", "...wwwww.......", ".....s.........", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..bbbbbEbbbEb..", "bbbbbbbEbbbEbbb", "bbbbbbbbbbbbbbb", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", ".d..d....d..d..", ".d...d...d...d."]],
    blink: ["....www........", "...wwwww.......", ".....s.........", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "bbbbbbbEbbbEbbb", "bbbbbbbbbbbbbbb", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..d.d.....d.d..", "..d.d.....d.d.."],
    eat: ["....www........", "...wwwww.......", "..bbbbbbbbbbb..", "..bbbbbbbbbbb..", "..bbbbbEbbbEb..", "bbbbbbbEbbbEb..", "bbbbbbbbbbbbbbb", "..bbbbbbEEEEEE.", "..bbbbbbEEEEEE.", "..bbbbbbbbbbbbb", "..d.d.....d.d..", "..d.d.....d.d.."],
    chew: ["...............", "....www........", "...wwwww.......", ".....s.........", ".bbbbbbbbbbbbb.", ".bbbbbbbbbbbbb.", "bbbbbbEEbbEEbbb", "bbbbbbbbbbbbbbb", "bbbbbbbbbbbbbbb", ".bbbbbbbbbbbbb.", "..d.d.....d.d..", "..d.d.....d.d.."],
    push: ["...............", "...............", "....www........", "...wwwww.......", ".....s.........", "bbbbbbbbbbbbbb.", "bbbbbbbbbbbbbbb", "bbbbbbEEbbEEbbb", "bbbbbbbbbbbbbbb", "bbbbbbbbbbbbbbb", "bbbbbbbbbbbbbb.", ".d.d......d.d.."] },
  me: { a: { h: "me2", f: "cream", E: "ink", c: "me" }, f: [["..hhhhh.", ".hhhhhhh", ".hffffff", ".hfEffEf", ".hfEffEf", ".hffffff", ".ccccccc", ".ccccccc", "..c...c."], ["..hhhhh.", ".hhhhhhh", ".hffffff", ".hfEffEf", ".hfEffEf", ".hffffff", ".ccccccc", ".ccccccc", "...c.c.."]], work: ["........", "..hhhhh.", ".hhhhhhh", ".hffffff", ".hfEffEf", ".hffffff", ".cccccff", ".ccccccc", "..c...c."], sleep: ["........", "........", "........", "........", ".hhhhhh.", ".hhfffff", ".hhfEEff", "cccccccc", "cccccccc"] },
  stone: { a: { a: "stone", d: "stone2" }, f: [[".aaa.", "aaaaa", "aaada", "adaaa", ".aaa."], [".aaa.", "aadaa", "aaaaa", "aaada", ".aaa."], [".aaa.", "aaada", "adaaa", "aaaaa", ".aaa."], [".aaa.", "adaaa", "aaaaa", "aadaa", ".aaa."]] },
  shroom: { a: { w: "cream", d: "sand", s: "sand2" }, f: [[".www.", "wwdww", "wwwww", "..s..", "..s.."]] }, bush1: { a: { g: "grass", r: "berry", d: "grass2" }, f: [["...ggggg...", "..ggggrgg..", ".ggrgggggg.", ".ggggggrgg.", "ggggrgggggg", "ggggggggrgg", ".ddddddddd."]] }, bush0: { a: { g: "grass", d: "grass2" }, f: [["...ggggg...", "..ggggggg..", ".ggggggggg.", ".ggggggggg.", "ggggggggggg", "ggggggggggg", ".ddddddddd."]] },
  pot0: { a: { k: "ink", c: "coal2", f: "lava2" }, f: [["............", "............", "cccccccccccc", ".kkkkkkkkkk.", ".kkkkkkkkkk.", ".kkkkkkkkkk.", "..kkkkkkkk..", "..k..ff..k.."]] }, pot1: { a: { k: "ink", c: "coal2", w: "cream", d: "sand", f: "lava2" }, f: [["...ww..ww...", "..wwwwwwdww.", "cccccccccccc", ".kkkkkkkkkk.", ".kkkkkkkkkk.", ".kkkkkkkkkk.", "..kkkkkkkk..", "..k..ff..k.."]] }, crack: { a: { k: "ink", s: "stone2" }, f: [["kkkkkk", ".kkkk.", "..kk.."]] },
  // 剖面圖裡的其他樣子：只是示意長相，習性還沒定
  glowy: { a: { b: "glow", d: "glow2", E: "ink" }, f: [["...bb...", "...b....", ".bbbbbb.", ".bEbbEb.", ".bEbbEb.", ".bbbbbb.", "..d..d.."]] }, icy: { a: { b: "ice2", d: "water2", E: "ink" }, f: [[".bbbbbbbb.", "bbbbbbbbbb", "bbbEbbbEbb", "bbbEbbbEbb", "bbbbbbbbbb", "bbbbbbbbbb", ".dd....dd."]] }, hot: { a: { b: "lava", d: "coal", y: "lava2", E: "ink" }, f: [["..y...y...", ".bbbbbbbb.", ".bbEbbEbb.", "bbbEbbEbbb", "bbbbbbbbbb", ".byyyyyyb.", ".bbbbbbbb.", "..d....d.."]] }, wet: { a: { b: "water", d: "water2", E: "cream" }, f: [["...bbbbb....", "b.bbbbbbbb..", "bbbbbbbEbbb.", "bbbbbbbbbbb.", "b.bbbbbbbb..", "...ddddd...."]] }, leafy: { a: { b: "moss", d: "grass2", g: "grass", E: "ink" }, f: [["..gg.gg...", "...ggg....", ".bbbbbbbb.", ".bbbEbbEb.", ".bbbEbbEb.", ".bbbbbbbb.", "..d....d.."]] },
};
const cache = new Map(); // 圖先畫好放著，翻面也先翻好
function art(k, i = 0, flip = false) { const id = `${k}|${i}|${flip}`; let c = cache.get(id); if (c) return c; const s = S[k], R = typeof i === "string" ? s[i] : s.f[i % s.f.length]; c = document.createElement("canvas"); c.width = R[0].length; c.height = R.length; const x = c.getContext("2d"); R.forEach((r, j) => [...r].forEach((q, n) => { if (q === ".") return; x.fillStyle = C[s.a[q]]; x.fillRect(flip ? r.length - 1 - n : n, j, 1, 1); })); cache.set(id, c); return c; }
const h2 = (x, y) => { let q = Math.imul(x, 374761393) + Math.imul(y, 668265263); q = Math.imul(q ^ q >>> 13, 1274126177); return (q ^ q >>> 16) >>> 0; };
// 地的種類：[底色, 點點的顏色, 點點多寡]
export const TILE = { 1: ["soil", "soil2", 1], 2: ["stone", "stone2", 2], 3: ["bed", "bed", 0], 4: ["water", "water2", 0], 5: ["sand", "sand2", 2], 6: ["ice", "ice2", 1], 7: ["lava", "lava2", 0], 8: ["glow", "glow2", 1], 9: ["coal", "coal2", 1] };

export class Look {
  constructor(el) { this.el = el; this.c = el.getContext("2d"); this.lo = document.createElement("canvas"); this.bits = []; this.pops = []; this.t = 0; this.shake = 0; }
  resize(w, h, dpr, zoom) { this.dpr = dpr; this.k = Math.round(zoom * U * dpr); this.el.width = Math.round(w * dpr); this.el.height = Math.round(h * dpr); this.w = this.lo.width = Math.ceil(this.el.width / this.k) + 1; this.h = this.lo.height = Math.ceil(this.el.height / this.k) + 1; this.x = this.lo.getContext("2d"); }
  chips(col, x, y, n) { for (let i = 0; i < n && this.bits.length < 160; i++) this.bits.push({ x, y, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 70, t: 0.35 + Math.random() * 0.35, c: C[col] }); }
  pop(x, y, text, k = 1) { this.pops.push({ x, y, text, k, t: 0 }); if (this.pops.length > 12) this.pops.shift(); }
  rect(c, x, y, w, h) { this.x.fillStyle = C[c] ?? c; this.x.fillRect(x, y, w, h); }
  // 一隻或一個東西，foot 是腳底
  put(k, x, foot, { f = 0, flip = false, dy = 0 } = {}) { const a = art(k, f, flip); this.x.drawImage(a, Math.round(x / U - this.ox - a.width / 2), Math.round(foot / U - this.oy - a.height + dy)); }
  tile(v, tx, ty, X, Y, at, top) {
    const [a, b, n] = TILE[v] ?? TILE[1], t = this.t; this.rect(a, X, Y, N, N); if (v === 4 || v === 7) { const up = at(tx, ty - 1) !== v, o = (t * (v === 4 ? 2.2 : 0.9) | 0); if (up) for (let i = 0; i < N; i++) if ((i + tx * N + o) % 6 < 3) this.rect(b, X + i, Y, 1, 1); if ((h2(tx, ty) + o) % 5 === 0) this.rect(b, X + 2, Y + 4, 3, 1); return; }
    for (let i = 0; i < n; i++) { const q = h2(tx * 9 + i, ty * 7 - i); this.rect(b, X + q % N, Y + (q >>> 5) % N, q % N < 6 ? 2 : 1, 1); } if (top) { this.rect("grass", X, Y, N, 2); const q = h2(tx, 3); this.rect("grass2", X + q % 7, Y + 2, 2, 1); if (q % 3 === 0) this.rect("grass", X + (q >>> 4) % 7, Y - 1, 1, 1); }
  }
  // 地底和天空：都是一整塊平的顏色
  ground(cam, W, H, at, open, top) {
    this.ox = Math.round(cam.x / U); this.oy = Math.round(cam.y / U); const { w, h, ox, oy } = this; this.rect("sky", 0, 0, w, h); const gy = this.line / U - oy; this.rect("sun", w * 0.74 | 0, 14, 9, 9); for (let i = 0; i < 5; i++) { const q = h2(i, 77), X = ((q % 400) + this.t * 1.2 - ox * 0.15) % (w + 50), x = ((X + w + 50) % (w + 50)) - 30 | 0, y = 8 + (q >>> 9) % Math.max(10, Math.min(60, h * 0.3) | 0) | 0; this.rect("cloud", x, y, 16 + q % 9, 3); this.rect("cloud", x + 4, y - 2, 8, 2); }
    for (let x = 0; x < w; x += 4) { const p = Math.floor(x / 4 + (ox * 0.25 | 0) / 4), e = 9 + Math.round((Math.sin(p * 0.17) + Math.sin(p * 0.071 + 2)) * 4) * 1; this.rect("far", x, gy - e | 0, 4, e + 2); }
    const x0 = Math.floor(ox / N), y0 = Math.floor(oy / N); for (let ty = y0; ty <= y0 + h / N + 1; ty++) for (let tx = x0; tx <= x0 + w / N + 1; tx++) { const X = tx * N - ox, Y = ty * N - oy, v = at(tx, ty); if (v) this.tile(v, tx, ty, X, Y, at, top(tx, ty)); else if (!open(tx, ty)) { this.rect("hole", X, Y, N, N); } }
  }
  box(tx, ty, c, dash) { const X = tx * N - this.ox, Y = ty * N - this.oy; for (let i = 0; i < N; i++) if (!dash || (i + (this.t * 6 | 0)) % 4 < 2) { this.rect(c, X + i, Y, 1, 1); this.rect(c, X + N - 1 - i, Y + N - 1, 1, 1); this.rect(c, X, Y + N - 1 - i, 1, 1); this.rect(c, X + N - 1, Y + i, 1, 1); } }
  begin(dt) { this.t += dt; }
  end(cam, dt, labels = []) {
    const c = this.c, k = this.k; this.bits = this.bits.filter(b => (b.t -= dt) > 0); for (const b of this.bits) { b.vy += 320 * dt; b.x += b.vx * dt; b.y += b.vy * dt; this.x.fillStyle = b.c; this.x.fillRect(b.x / U - this.ox | 0, b.y / U - this.oy | 0, 1, 1); } let sx = 0, sy = 0; if (this.shake > 0.3) { sx = Math.round((Math.random() - 0.5) * this.shake) * k; sy = Math.round((Math.random() - 0.5) * this.shake) * k; this.shake *= Math.exp(-dt * 9); } c.imageSmoothingEnabled = false; c.fillStyle = C.sky; c.fillRect(0, 0, this.el.width, this.el.height); c.drawImage(this.lo, sx, sy, this.w * k, this.h * k);
    const f = Math.max(12, Math.round(9 * k / 4) * 2), X = x => (x / U - this.ox) * k, Y = y => (y / U - this.oy) * k; c.textAlign = "center"; c.textBaseline = "middle"; const tag = (t, x, y, s, a) => { c.font = `${Math.round(f * s)}px GewaiPixel, sans-serif`; const w = Math.round(c.measureText(t).width + f * 0.9), hh = Math.round(f * s * 1.5); c.globalAlpha = a; c.fillStyle = C.cream; c.fillRect(Math.round(x - w / 2), Math.round(y - hh / 2), w, hh); c.fillStyle = C.ink; c.fillText(t, x, y + 1); c.globalAlpha = 1; };
    this.pops = this.pops.filter(p => (p.t += dt) < 1.25); for (const p of this.pops) tag(p.text, X(p.x), Y(p.y) - Math.min(1, p.t * 5) * f * 0.7, p.k, Math.min(1, (1.25 - p.t) * 5)); for (const l of labels) tag(l[2], X(l[0]), Y(l[1]), 1, 1);
  }
}
