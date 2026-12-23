// 渲染插值：物理用固定步長算，畫面畫在「上一步」和「這一步」中間，低幀率、高刷新率都不會抖。
import { G, lerp, wrap } from "./ctx.js";
const all = new Map(), JUMP = 260; // 一步移動超過這麼多就是瞬移，不補間
export const track = a => { all.set(a, { p: a.slice(), c: a.slice() }); return a; };
export const untrack = a => all.delete(a);
export const snap = () => { for (const [a, o] of all) o.p.set(a); };
export function begin(k) { for (const [a, o] of all) { o.c.set(a); for (let i = 0; i < a.length; i++) { const d = a[i] - o.p[i]; if (d < JUMP && d > -JUMP) a[i] = o.p[i] + d * k; } } }
export const end = () => { for (const [a, o] of all) a.set(o.c); };
// 單一剛體
export function snapBody(o) { const p = o.body.getPosition(); o.x0 = p.x; o.y0 = p.y; o.a0 = o.body.getAngle(); }
const out = { x: 0, y: 0, a: 0 };
export function at(o) {
  const p = o.body.getPosition(), a = o.body.getAngle(), k = G.alpha;
  if (o.x0 === undefined || k >= 1 || Math.abs(p.x - o.x0) > JUMP || Math.abs(p.y - o.y0) > JUMP) { out.x = p.x; out.y = p.y; out.a = a; } else { out.x = lerp(o.x0, p.x, k); out.y = lerp(o.y0, p.y, k); out.a = o.a0 + wrap(a - o.a0) * k; }
  return out;
}
