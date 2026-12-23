// 效果的實作。每一個都對應 vocab.js 的 EFFECTS。資料檔只寫「發生什麼事」，怎麼發生在這裡。
import { CELL } from "./cells.js";
import { matches } from "./db.js";
import { clamp } from "./rng.js";

export function applyStatus(W, e, id, sec) {
  if (e.sp.kind === "object" && !["burning", "wet", "charged", "frozen"].includes(id)) return;
  if (e.st.zen && ["burning", "viral", "hyped"].includes(id)) return;
  if (id === "burning" && (e.st.wet || e.sp.elements[0] === "fire")) return;
  if (id === "wet") { delete e.st.burning; if (e.sp.move.type === "swim" || e.sp.elements.includes("water")) return; }
  if (id === "zen") { delete e.st.hyped; delete e.st.burning; delete e.st.viral; }
  if (id === "frozen" && e.sp.elements.includes("frost")) sec *= 0.4;
  e.st[id] = Math.max(e.st[id] ?? 0, sec);
}

const DO = {
  mood: (W, f, e) => { e.mood = clamp(e.mood + f.value, 0, 100); },
  energy: (W, f, e) => { e.energy = clamp(e.energy + f.value, 0, 100); },
  hunger: (W, f, e) => { e.hunger = clamp(e.hunger + f.value, 0, 100); },
  status: (W, f, e) => applyStatus(W, e, f.id, f.sec),
  cure: (W, f, e) => { delete e.st[f.id]; },
  fx: (W, f, e) => W.fx(f.id, e.x, e.y - e.dy * e.h / 2 - e.dx, 1),
  jump: (W, f, e) => { if (e.sp.body.mass > 5.5) return; e.vx -= e.dx * f.value; e.vy -= e.dy * f.value; e.grounded = false; e.squash = -0.3; },
  say: (W, f, e) => W.say(e, f.lines),
  blink: (W, f, e) => W.blink(e, f.range ?? 80),
  sleep: (W, f, e) => { if (e.sp.kind !== "object") { e.asleep = true; e.act = { do: "sleep", t: 99, with: {} }; } },
  wake: (W, f, e) => { if (e.asleep) { e.asleep = false; e.next = 0; W.fx("question", e.x, e.y - e.h / 2, 1); } },
  recolor: (W, f, e) => { e.hue = (e.hue + 60 + W.r() * 240) % 360; },
  grow: (W, f, e) => { e.setScale(clamp(e.scale + f.value, 0.6, 1.6)); },
  follow: (W, f, e, o) => { if (o && e.sp.kind !== "object") { e.follow = o; e.followT = f.sec; } },
  warp: (W, f, e) => W.warp(e),
  dig: (W, f, e) => { W.cells.dig((e.x + e.dx * (e.hw + 4)) / CELL | 0, (e.y + e.dy * (e.hh + 4)) / CELL | 0, f.r); },
  energyTouch: () => {},
};
// 這幾個是「一次性」的，不分 a、b
const ONCE = {
  emit: (W, f, a, b, x, y) => W.cells.scatter(x / CELL | 0, y / CELL | 0, W.db.matId[f.cell], f.n, 3 + Math.sqrt(f.n)),
  push: (W, f, a, b) => shove(W, a, b, f.value), pull: (W, f, a, b) => shove(W, a, b, -f.value),
  sound: (W, f, a, b, x, y) => W.sound(f.id, x, y),
  spawn: (W, f, a, b, x, y) => { if (W.countOf(f.id) < (f.max ?? 6)) W.spawn(f.id, x, y - 10); },
  swap: (W, f, a, b) => { if (!b || a.held || b.held) return; const { x, y } = a; a.x = b.x; a.y = b.y; b.x = x; b.y = y; W.fx("pixel", a.x, a.y, 6); W.fx("pixel", b.x, b.y, 6); },
  count: (W, f) => W.count(f.id, f.value),
};
function shove(W, a, b, v) {
  if (!b) return; const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, ux = (a.x - b.x) / d, uy = (a.y - b.y) / d, t = a.sp.body.mass + b.sp.body.mass;
  for (const [e, s, m] of [[a, 1, b.sp.body.mass], [b, -1, a.sp.body.mass]]) if (!e.held) { const k = v * s * clamp(2 * m / t, 0.2, 1.8); e.vx += ux * k; e.vy += uy * k - Math.abs(k) * 0.35 * e.dy; e.vx -= Math.abs(k) * 0.35 * e.dx; e.grounded = false; }
}
export const IMPLEMENTED = new Set([...Object.keys(DO).filter(k => k !== "energyTouch"), ...Object.keys(ONCE)]);

export function run(W, effects, a, b = null) {
  const x = b ? (a.x + b.x) / 2 : a.x, y = b ? (a.y + b.y) / 2 : a.y;
  for (const f of effects) {
    if (f.unless && matches(f.unless, a.sp)) continue;
    if (ONCE[f.do]) { ONCE[f.do](W, f, a, b, x, y); continue; }
    const to = f.to ?? "both";
    if (to !== "b") DO[f.do](W, f, a, b);
    if (to !== "a" && b) DO[f.do](W, f, b, a);
  }
}
