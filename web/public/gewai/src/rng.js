// 亂數與雜訊。世界生成用固定種子：同一個種子永遠長出同一個世界。
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const hash = (x, y = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };
export const hashText = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const fade = t => t * t * (3 - 2 * t);
export const noise1 = (x, seed = 0) => { const i = Math.floor(x), f = fade(x - i), a = hash(i, seed) / 4294967295, b = hash(i + 1, seed) / 4294967295; return a + (b - a) * f; };
export const noise2 = (x, y, seed = 0) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi), v = (i, j) => hash(xi + i + seed * 7919, yi + j) / 4294967295;
  return (v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy;
};
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
