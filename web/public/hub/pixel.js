// 像素畫工具：先用一般畫布畫小圖，再把每一點換成色盤裡最接近的顏色（可加棋盤狀網點），邊緣就會是乾淨的方格
export const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function crisp(ctx, palette, dither = 0) {
  const { width: w, height: h } = ctx.canvas, img = ctx.getImageData(0, 0, w, h), d = img.data, pal = palette.map(rgb);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (d[i + 3] < 128) { d[i + 3] = 0; continue; }
    const n = (BAYER[(y & 3) * 4 + (x & 3)] / 15 - .5) * dither;
    let best = pal[0], min = 1e9;
    for (const p of pal) {
      const m = (d[i] + n - p[0]) ** 2 + (d[i + 1] + n - p[1]) ** 2 + (d[i + 2] + n - p[2]) ** 2;
      if (m < min) { min = m; best = p; }
    }
    d[i] = best[0]; d[i + 1] = best[1]; d[i + 2] = best[2]; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return ctx.canvas;
}
// 在自己的小畫布上畫一塊、換色盤，回傳那張畫布
export function piece(w, h, palette, dither, draw) {
  const c = canvas(w, h), ctx = c.getContext("2d", { willReadFrequently: true });
  draw(ctx);
  return crisp(ctx, palette, dither);
}
// 每次都一樣的亂數（島的石頭、窗戶不會每次重新整理就換）
export const dice = seed => () => ((seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
export const poly = (ctx, color, ...pts) => { ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.fill(); };
export const oval = (ctx, color, x, y, rx, ry = rx) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); };
export const box = (ctx, color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
export const sky = (ctx, ...stops) => { const g = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); ctx.fillStyle = g; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); };
