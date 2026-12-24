// 把 JSON 裡的文字圖變成真的像素圖：自動描邊、自動眨眼、可以換色相。
const cache = new Map();
export const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const hex = h => [1, 3, 5, 7].map((i, k) => k === 3 && h.length < 9 ? 255 : parseInt(h.slice(i, i + 2), 16));
function turn([r, g, b, a], deg) { // 色相旋轉
  if (!deg) return [r, g, b, a]; const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), q = (x, y, z) => Math.max(0, Math.min(255, r * x + g * y + b * z));
  return [q(.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928), q(.213 - c * .213 + s * .143, .715 + c * .285 + s * .14, .072 - c * .072 - s * .283), q(.213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072), a];
}
export function draw(rows, palette, { hue = 0, shut = false, glad = false, outline = null, amb = null } = {}) {
  const h = rows.length, w = rows[0].length, c = canvas(w + 2, h + 2), x = c.getContext("2d"), img = x.createImageData(w + 2, h + 2), d = img.data, col = {};
  for (const k in palette) col[k] = turn(hex(palette[k]), hue);
  const at = (i, j) => rows[j]?.[i] ?? ".", set = (i, j, v) => d.set(v, ((j + 1) * (w + 2) + i + 1) * 4);
  // 閉眼：眼睛最下面那一格畫成一條線，上面用旁邊的皮膚蓋掉
  const skin = (i, j) => { for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0]]) { const q = at(i + a, j + b); if (q !== "." && q !== "E") return col[q]; } return col.E; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = rows[j][i]; if (q !== ".") set(i, j, q === "E" && shut && at(i, j + 1) === "E" ? skin(i, j) : col[q] ?? [255, 0, 255, 255]); }
  // 笑眼：上面那格留著，下面那格換成皮膚，兩邊各點一格，變成 ^
  if (glad) for (let j = 0; j < h - 1; j++) for (let i = 1; i < w - 1; i++) if (rows[j][i] === "E" && at(i, j - 1) !== "E" && at(i, j + 1) === "E" && at(i - 1, j) !== "E" && at(i + 1, j) !== "E") { set(i, j + 1, skin(i, j + 1)); for (const o of [-1, 1]) if (at(i + o, j + 1) !== ".") set(i + o, j + 1, col.E); }
  if (outline) { const o = [...hex(outline).slice(0, 3), 255]; for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (at(i, j) === "." && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(i + a, j + b) !== ".")) set(i, j, o); }
  // 立體打光：整隻染上現在的光，再依照離頭頂多遠分成四階，上緣吃到天光。E（眼睛）和 G（發光）不受影響
  if (amb) for (let i = 0; i < w; i++) { let a = 0; while (a < h && at(i, a) === ".") a++; for (let j = a, t = a; j < h; j++) { const q = at(i, j); if (q === ".") { t = j + 1; continue; } const k = ((j + 1) * (w + 2) + i + 1) * 4, M = amb.mul; if (q === "G") continue; const u = (j - a) / Math.max(6, h - a), back = i / w < 0.3 ? 0.1 : 0, dark = q === "E" ? 0 : (u < 0.3 ? 0 : u < 0.58 ? 0.14 : u < 0.82 ? 0.32 : 0.5) + back; for (let n = 0; n < 3; n++) { let v = d[k + n] * (1 - (1 - M[n]) * (q === "E" ? 0.15 : 0.6)); v += ([22, 18, 50][n] - v) * dark; if (j === t && q !== "E") v += (amb.rim[n] - v) * (j < a + 2 ? 0.6 : 0.22); d[k + n] = v; } } }
  x.putImageData(img, 0, 0); return c;
}
// eyes：0 張開、1 閉上、2 笑成彎彎的；pose 是 sprite.poses 裡的特別動作
export function sprite(sp, frame = 0, hue = 0, eyes = 0, pose = null, amb = null) {
  hue = Math.round(hue / 15) * 15; const k = `${sp.id}|${frame}|${hue}|${+eyes}|${pose ?? ""}|${sp.rev ?? 0}|${amb?.key ?? ""}`; let c = cache.get(k);
  if (!c) { if (cache.size > 900) cache.clear(); cache.set(k, c = draw(sp.sprite.poses?.[pose]?.rows ?? (typeof frame === "string" ? sp.sprite.walk[+frame.slice(1)] : sp.sprite.frames[frame]), sp.sprite.palette, { hue, shut: +eyes === 1, glad: +eyes === 2, amb })); }
  return c;
}
// 介面用的小圖：一個字元一格，# 是墨色
export const icon = (rows, color, size = 2) => { const c = draw(rows, { "#": color, o: "#d6362b", g: "#3f9b6c" }, { outline: null }); c.className = "px"; c.style.width = `${(rows[0].length + 2) * size}px`; return c; };
export const FX_ART = {
  heart: [{ r: "#f2607c", w: "#ffd0da" }, ["rr.rr", "rwrrr", "rrrrr", ".rrr.", "..r.."]], note: [{ k: "#fff4d0" }, ["..kkk", "..k.k", "..k.k", "kkk.k", "kk.kk"]], star: [{ y: "#ffd84f" }, ["..y..", ".yyy.", "yyyyy", ".yyy.", "..y.."]],
  smoke: [{ s: "#b8b8c2" }, [".ss.", "ssss", "ssss", ".ss."]], zap: [{ y: "#ffe45c" }, ["..yy", ".yy.", "yyyy", ".yy.", "yy.."]], snow: [{ w: "#e6fbff" }, ["w.w.w", ".www.", "ww.ww", ".www.", "w.w.w"]],
  zzz: [{ z: "#e6e9f5" }, ["zzzz", "..z.", ".z..", "zzzz"]], pixel: [{ p: "#e8579a" }, ["pp", "pp"]], coin: [{ y: "#f2c14e", l: "#fff0b0" }, [".yy.", "ylyy", "ylyy", ".yy."]], sweat: [{ b: "#7cc4ee" }, [".b.", ".b.", "bbb", "bbb"]],
  anger: [{ r: "#e0432f" }, ["r.r.r", ".r.r.", "r.r.r"]], question: [{ w: "#fff4d0" }, ["www", "..w", ".ww", "...", ".w."]], leaf: [{ g: "#82c866" }, ["..gg", ".ggg", "ggg.", "g..."]], ghost: [{ w: "#e6e2f5", k: "#2c2a3a" }, [".www.", "wkwkw", "wwwww", "w.w.w"]],
};
