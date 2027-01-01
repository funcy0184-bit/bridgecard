// 腦袋：照 brain 陣列由上往下，第一條 when 全部成立的規則就是現在要做的事。
// 條件和行為的名字對應 vocab.js；新增單字要兩邊都加。
import { CELL } from "./cells.js";
import { matches } from "./db.js";
import { boxHit } from "./body.js";
import { clamp } from "./rng.js";

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const hasCell = (W, e, id, r = 80) => { for (let i = 0; i < 22; i++) if (W.cells.get((e.x + (W.r() - 0.5) * 2 * r) / CELL | 0, (e.y + (W.r() - 0.5) * 2 * r) / CELL | 0) === id) return true; return false; };
const COND = {
  always: () => true, hungry: (W, e) => e.hunger < 45, starving: (W, e) => e.hunger < 12, tired: (W, e) => e.energy < 25,
  lonely: (W, e) => !W.near(e, "kind:creature", 90) && !W.near(e, "kind:spirit", 90), happy: (W, e) => e.mood > 70, sad: (W, e) => e.mood < 30,
  night: W => W.phase === "night", day: W => W.phase === "day", dusk: W => W.phase === "dusk", inWater: (W, e) => e.sub > 0.3, onGround: (W, e) => e.grounded,
  watched: (W, e) => W.cursor && Math.hypot(W.cursor.x - e.x, W.cursor.y - e.y) < 60, crowded: (W, e) => W.around(e, 90).filter(o => o.sp.kind !== "object").length > 5,
  near: (W, e, v) => v.startsWith("cell:") ? hasCell(W, e, W.db.matId[v.slice(5)]) : !!W.near(e, v, 80), has: (W, e, v) => !!e.st[v], chance: (W, e, v) => W.r() < +v,
  biome: (W, e, v) => W.biomeAt(e.x).id === v, dim: (W, e, v) => W.dim.id === v, rain: W => W.sky === "rain", asleep: (W, e) => !!e.asleep, doing: (W, e, v) => e.act?.do === v && !e.asleep, covered: (W, e) => W.covered(e.x, e.y - e.hh),
};
export const CONDITIONS_IMPLEMENTED = Object.keys(COND);
export function test(W, e, c) { const no = c[0] === "!", s = no ? c.slice(1) : c, i = s.indexOf(":"), k = i < 0 ? s : s.slice(0, i); return !!COND[k]?.(W, e, i < 0 ? "" : s.slice(i + 1)) !== no; }

const up = (e, x, y) => -((x - e.x) * e.dx + (y - e.y) * e.dy), side = (e, x, y) => e.dx ? y - e.y : x - e.x;
export const is2D = e => ["fly", "float"].includes(e.sp.move.type) || (e.sp.move.type === "swim" && e.sub > 0.3);
const pace = e => { const s = e.st; return e.sp.move.speed * (s.hyped ? 1.7 : 1) * (s.charged ? 1.45 : 1) * (s.sticky ? 0.35 : 1) * (s.burning ? 1.8 : 1) * (0.7 + e.mood / 200) * (s.wet && e.sp.move.type === "float" ? 0.4 : 1); };

// 往一個點移動。會飛會游的直接過去；走路的只管左右，太高就跳，被擋住也跳
export function go(W, e, x, y, k = 1) {
  const v = pace(e) * k; let d = Math.hypot(x - e.x, y - e.y);
  if (is2D(e)) { if (d < 3) { e.ctl.x = e.ctl.y = 0; return true; } const q = Math.min(1, d / 16); e.ctl.x = (x - e.x) / d * v * q; e.ctl.y = (y - e.y) / d * v * q; if (Math.abs(x - e.x) > 4) e.face = Math.sign(x - e.x); if (e.blocked) e.stuck = (e.stuck ?? 0) + 1; return d < 8; }
  const s = side(e, x, y), h = up(e, x, y), dir = Math.sign(s) * (e.st.possessed ? -1 : 1), J = e.sp.move.jump * (e.st.sticky ? 0.4 : 1);
  if (Math.abs(s) < 4) { e.ctl.lat = 0; if (h > e.h && e.grounded && W.r() < 0.05) e.ctl.jump = J; return Math.abs(h) < e.h; }
  e.face = Math.sign(s);
  const type = e.sp.move.type;
  if (type === "swim") { if (e.grounded && W.r() < 0.06) { e.ctl.jump = J; e.ctl.lat = dir * v * 1.4; } return false; } // 離水：彈跳掙扎
  if (type === "hop") { if (e.grounded) { e.ctl.lat = 0; if ((e.hopT = (e.hopT ?? 0) - 1) <= 0) { e.ctl.jump = J * (e.blocked ? 1.2 : 0.62); e.hopT = 12 + W.r() * 10; e.ctl.lat = dir * v * 1.7; } } else e.ctl.lat = dir * v * 1.7; }
  else e.ctl.lat = dir * v;
  if (e.grounded && (e.blockT > 0.18 || (h > 16 && Math.abs(s) < 34 && W.r() < 0.05))) { e.ctl.jump = J * (e.blockT > 0.18 ? 1.25 : 1); e.stuck = (e.stuck ?? 0) + 1; e.blockT = 0; }
  return false;
}
const open = (W, e, x, y) => !boxHit(W, x, y, e.hw, e.hh);
function roam(W, e, range, k) {
  e.goalT = (e.goalT ?? 0) - 1 / 60;
  if (!e.goal || e.goalT < 0 || e.stuck > 3 || go(W, e, e.goal.x, e.goal.y, k)) {
    e.stuck = 0; e.goalT = 3 + W.r() * 4; e.goal = null;
    const far = e.homeX !== undefined && Math.abs(e.x - e.homeX) > 700 ? Math.sign(e.homeX - e.x) * 200 : 0, two = is2D(e);
    for (let i = 0; i < 9 && !e.goal; i++) {
      const x = clamp(e.x + (W.r() - 0.5) * 2 * range + far, 20, W.pw - 20), y = clamp(e.y + (two ? (W.r() - 0.5) * range * 1.1 : 0), 20, W.ph - 20);
      if (!two) { e.goal = e.dx ? { x: e.x, y: clamp(e.y + (W.r() - 0.5) * 2 * range, 20, W.ph - 20) } : { x, y: e.y }; break; }
      if (e.sp.move.type === "swim" ? W.db.M.state[W.cells.get(x / CELL | 0, y / CELL | 0)] === 3 : open(W, e, x, y) && W.db.M.state[W.cells.get(x / CELL | 0, y / CELL | 0)] !== 3) e.goal = { x, y };
    }
  }
}

function findFood(W, e) {
  const sp = e.sp;
  if (sp.dietEnts.length) {
    let best = null, bd = 190;
    for (const o of W.ents) if (o !== e && !o.held && !o.carried && !o.mate && !o.boss && o.sp.id !== sp.id && (o.sp.kind === "object" ? o.sp.tags.includes("edible") || o.sp.tags.includes("drink") : W.countOf(o.sp.id) > (o.sp.home?.pop?.[0] ?? 0) && e.hunger < 38) && sp.dietEnts.some(s => matches(s, o.sp, sp))) { const d = dist(e, o); if (d < bd) { bd = d; best = o; } }
    if (best) return { ent: best };
  }
  if (!sp.dietCells.size) return null;
  let best = null, bd = 1e9; const flat = !is2D(e), R = flat ? 130 : 150;
  for (let i = 0; i < 70; i++) {
    const near = i < 34, r = near ? 26 : R, x = e.x + (W.r() - 0.5) * 2 * (e.dx && flat ? (near ? r : 40) : r), y = e.y + (W.r() - 0.5) * 2 * (!e.dx && flat ? (near ? r : 40) : r), cx = x / CELL | 0, cy = y / CELL | 0;
    if (sp.dietCells.has(W.cells.get(cx, cy))) { const d = Math.hypot(x - e.x, (y - e.y) * (flat ? 1.8 : 1)); if (d < bd) { bd = d; best = { cx, cy, x: cx * CELL + 1, y: cy * CELL + 1 }; } }
  }
  return best;
}
function bite(W, e, f) {
  const C = W.cells, M = W.db.M, m = C.get(f.cx, f.cy);
  if (!e.sp.dietCells.has(m)) return false;
  let n = 0; for (let j = -1; j <= 1 && n < 3; j++) for (let i = -1; i <= 1 && n < 3; i++) if (C.get(f.cx + i, f.cy + j) === m && C.set(f.cx + i, f.cy + j, M.eaten[m])) n++;
  e.hunger = clamp(e.hunger + (M.food[m] || 8) * (0.5 + n * 0.25), 0, 100); e.mood = clamp(e.mood + 2, 0, 100); e.squash = 0.15;
  W.emit({ type: "bite", e, m }); W.sound("crunch", e.x, e.y, 0.5); W.cellFx(f.cx, f.cy, m, 3); return true;
}

const VERB = {
  idle: (W, e) => { e.ctl.lat = 0; if (is2D(e)) { e.ctl.x = 0; e.ctl.y = Math.sin(W.time * 1.6 + e.uid) * 5; } },
  wander: (W, e, w) => roam(W, e, w.range ?? 120, w.pace ?? 1),
  sprint: (W, e, w) => { roam(W, e, 260, w.pace ?? 2.4); e.energy -= 0.02; },
  sleep: (W, e) => { e.asleep = true; e.ctl.lat = e.ctl.x = e.ctl.y = 0; },
  forage: (W, e) => {
    if ((e.eatT -= 1 / 60) > 0) { e.ctl.lat = e.ctl.x = e.ctl.y = 0; return; }
    if (!e.food || (e.food.ent && (e.food.ent.dead || dist(e, e.food.ent) > 260)) || (e.foodT -= 1 / 60) < 0) { e.food = (W.tick + e.uid) % 12 ? e.food && !e.food.ent?.dead ? e.food : null : findFood(W, e); e.foodT = 5; if (!e.food) { roam(W, e, 170, 1); return; } }
    const f = e.food;
    if (f.ent) { go(W, e, f.ent.x, f.ent.y, 1.35); if (dist(e, f.ent) < (e.w + f.ent.w) / 2 + 5) { W.eat(e, f.ent); e.food = null; e.eatT = 1; } return; }
    go(W, e, f.x, f.y, 1);
    if (Math.abs(f.x - e.x) < e.hw + 7 && Math.abs(f.y - e.y) < e.hh + 9) { if (!bite(W, e, f)) e.food = null; e.eatT = 0.45; if (e.hunger > 88) { e.food = null; e.next = 0; } }
  },
  approach: (W, e, w) => { const o = W.near(e, w.to, 200); if (!o) return roam(W, e, 120, 1); if (dist(e, o) > (w.stop ?? 14) + (e.w + o.w) / 2) go(W, e, o.x, o.y, 1); else { e.ctl.lat = e.ctl.x = e.ctl.y = 0; e.face = Math.sign(o.x - e.x) || 1; } },
  flee: (W, e, w) => { const o = w.from === "cursor" ? W.cursor : W.near(e, w.from, 140); if (!o) return roam(W, e, 140, 1); const d = dist(e, o) || 1; go(W, e, e.x + (e.x - o.x) / d * 90 + (e.x === o.x ? 20 : 0), e.y + (e.y - o.y) / d * 60, 1.7); },
  perch: (W, e, w) => { const o = W.near(e, w.on, 200); if (!o) return roam(W, e, 120, 1); if (e.on === o) { e.ctl.lat = 0; e.energy += 0.02; return; } go(W, e, o.x, o.y - e.dy * (o.h + 6), 1); if (e.grounded && Math.abs(side(e, o.x, o.y)) < 40 && W.r() < 0.05) e.ctl.jump = e.sp.move.jump * 1.1; },
  school: (W, e) => { const G = W.around(e, 150).filter(o => o.sp.id === e.sp.id); if (!G.length) return roam(W, e, 200, 1); let x = 0, y = 0, vx = 0, vy = 0; for (const o of G) { x += o.x; y += o.y; vx += o.vx; vy += o.vy; } const n = G.length, k = is2D(e) ? 1 : 0; const lead = e.uid < Math.min(...G.map(o => o.uid)); if (lead) return roam(W, e, 260, 1); const cx = x / n + vx / n * 1.4, cy = y / n + vy / n * 1.4; go(W, e, cx + Math.sin(e.uid * 9.7) * 34, cy + Math.cos(e.uid * 5.3) * 22 * k, 1.15); },
  orbit: (W, e, w) => { const o = W.near(e, w.around, 220); if (!o) return roam(W, e, 140, 1); const a = Math.atan2(e.y - o.y, e.x - o.x) + 0.5, r = w.r ?? 40; go(W, e, o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, 1.1); },
  bounce: (W, e) => { e.ctl.lat = 0; if (e.grounded && W.r() < 0.12) { e.ctl.jump = e.sp.move.jump * 0.8; e.face = -e.face; } if (is2D(e)) e.ctl.y = Math.sin(W.time * 7) * 40; },
  spin: (W, e) => { e.ctl.lat = e.ctl.x = e.ctl.y = 0; e.spin = 1; },
  blink: (W, e, w) => { if (!e.act.done) { e.act.done = true; W.blink(e, w.range ?? 90); } VERB.idle(W, e); },
  sing: (W, e, w) => { VERB.idle(W, e); if ((e.singT = (e.singT ?? 0) - 1 / 60) < 0) { e.singT = 0.7; W.fx("note", e.x, e.y - e.h / 2, 1); W.voice(e, W.r() * 5 | 0); for (const o of W.around(e, w.radius ?? 70)) o.mood = clamp(o.mood + 2, 0, 100); } },
  ring: (W, e, w) => { VERB.bounce(W, e); if (!e.act.done) { e.act.done = true; W.sound("alarm", e.x, e.y); W.say(e, e.sp.lines.scared); for (const o of W.around(e, w.radius ?? 90)) if (o.asleep) { o.asleep = false; o.next = 0; o.mood = clamp(o.mood - 6, 0, 100); W.fx("anger", o.x, o.y - o.h / 2, 1); } } },
  emit: (W, e, w) => { VERB.idle(W, e); if (W.r() < (w.rate ?? 4) / 60) W.cells.scatter((e.x + e.face * e.w * 0.6) / CELL | 0, (e.y - e.dy * 2) / CELL | 0, W.db.matId[w.cell], 1, 2); },
  dig: (W, e) => { e.ctl.lat = 0; if (W.r() < 0.12) W.cells.dig((e.x + e.dx * (e.hw + 3)) / CELL | 0, (e.y + e.dy * (e.hh + 3)) / CELL | 0, 2); },
  shelter: (W, e) => { // 躲雨：找最近有東西擋的地方
    if (W.covered(e.x, e.y - e.hh)) { VERB.idle(W, e); return; }
    if (!e.goal || e.goal.dry !== true) { e.goal = null; for (let k = 1; k <= 14 && !e.goal; k++) for (const s of [1, -1]) { const x = e.x + s * k * 24; if (W.covered(x, e.y - e.hh)) { e.goal = { x: x + s * 8, y: e.y, dry: true }; break; } } if (!e.goal) return roam(W, e, 200, 1.4); }
    go(W, e, e.goal.x, e.goal.y, 1.5);
  },
  deliver: (W, e) => {
    const c = e.carry;
    if (c && !c.dead) {
      const o = W.near(e, x => x.sp.kind !== "object" && x !== e && x.hunger < 60, 420); if (!o) return roam(W, e, 260, 0.9);
      go(W, e, o.x, o.y - 6, 1.4);
      if (dist(e, o) < 26) { e.carry = null; c.carried = null; W.eat(o, c, e); o.mood = clamp(o.mood + 15, 0, 100); W.say(e, e.sp.lines.happy); W.count("功德", 1); W.sound("ding", e.x, e.y); W.fx("star", o.x, o.y - o.h / 2, 3); }
      return;
    }
    e.carry = null; const f = W.near(e, x => x.sp.kind === "object" && !x.held && !x.carried && (x.sp.tags.includes("drink") || x.sp.tags.includes("edible")), 380); if (!f) return roam(W, e, 280, 0.9);
    go(W, e, f.x, f.y - 8, 1.3); if (dist(e, f) < 24) { e.carry = f; f.carried = e; W.sound("pop", e.x, e.y); }
  },
};
export const VERBS_IMPLEMENTED = Object.keys(VERB);
const HOLD = { sprint: 2, sing: 3, ring: 3, spin: 2, blink: 1, bounce: 2.4, emit: 1.6, forage: 3, deliver: 8, idle: 2.2, flee: 1.2, dig: 1.2, shelter: 5, orbit: 4, school: 4, perch: 6, wander: 3 };

export function think(W, e, dt) {
  const s = e.st, sp = e.sp; e.spin = 0;
  e.blockT = e.blocked ? (e.blockT ?? 0) + dt : 0;
  if ((W.tick + e.uid) % 20 === 0) { e.pose = null; for (const k in sp.sprite.poses ?? {}) if (sp.sprite.poses[k].when.every(c => test(W, e, c))) { e.pose = k; break; } }
  if (e.held || s.frozen) { e.ctl.lat = e.ctl.x = e.ctl.y = 0; return; }
  // 睡著：睡飽、肚子餓爆、被吵醒才會起來
  if (e.asleep && !e.boss) { e.ctl.lat = e.ctl.x = e.ctl.y = 0; if (e.energy > 90 || (e.hunger < 6 && e.energy > 30)) { e.asleep = false; e.next = 0; } else return; }
  // 隨行夥伴：跟著格主走，離太遠會自己追上來
  // 守關：夥伴自己衝上去圍著牠打，打的時機在 boss.js
  if (e.mate && W.foe && !e.tired && Math.hypot(e.x - W.foe.x, e.y - W.foe.y) < 560) { const f = W.foe, sd = e.side ??= e.x < f.x ? -1 : 1, x = f.x + sd * (f.hw * 0.62 + 6 + e.mate * 15), y = is2D(e) ? f.y - 14 + e.mate * 12 : e.y; e.ctl.lat = 0; if (Math.abs(x - e.x) > 12 || (is2D(e) && Math.abs(y - e.y) > 14)) go(W, e, x, y, 2.6); else { e.ctl.x = e.ctl.y = 0; } e.face = Math.sign(f.x - e.x) || 1; return; }
  if (!W.foe) e.side = null;
  if (e.mate && W.lead && !e.follow) { const L = W.lead, d = Math.abs(e.x - L.x) + Math.abs(e.y - L.y) * 0.7, gap = 50 + e.mate * 34; if (d > 640) { const p = W.free(e.sp, L.x - e.mate * 22, L.y); W.fx("pixel", e.x, e.y, 5); e.x = p.x; e.y = p.y; e.vx = e.vy = 0; W.fx("pixel", e.x, e.y, 5); } else if (d > gap + 60 || (e.chase && d > gap)) { e.chase = true; e.ctl.lat = 0; go(W, e, L.x, is2D(e) ? L.y - 20 : e.dx ? L.y : e.y, clamp(d / 130, 1.2, 3)); return; } e.chase = false; }
  // 暴走的大傢伙：往格主這邊衝，到了附近就來回踱步
  if (e.boss) { e.asleep = false; const L = W.lead; if (L && Math.abs(e.x - L.x) > 110) go(W, e, L.x, e.y, s.sticky ? 0.5 : 1.2); else roam(W, e, 70, s.zen ? 0.4 : 1.5); return; }
  if (s.burning) { roam(W, e, 200, 2); return; }
  if (s.glitched && W.r() < 0.012) W.blink(e, 46);
  if (e.follow) { if ((e.followT -= dt) < 0 || e.follow.dead) e.follow = null; else { const o = e.follow, d = dist(e, o); if (d > (e.w + o.w) / 2 + 8) go(W, e, o.x, o.y - (is2D(e) ? 8 : 0), 1.1); else e.ctl.lat = e.ctl.x = e.ctl.y = 0; return; } }
  if ((e.next -= dt) <= 0 || !e.act) {
    e.next = 0.8 + W.r() * 0.6;
    if (sp.fear.length && !s.zen) { const f = W.near(e, o => !o.asleep && sp.fear.some(q => matches(q, o.sp)), 80); if (f) { if (e.act?.do !== "flee") { W.say(e, sp.lines.scared, 0.5); W.fx("sweat", e.x, e.y - e.h / 2, 1); } e.act = { do: "flee", with: { from: `id:${f.sp.id}` }, t: 0.5 }; } }
    // 更重要的事可以插隊（例如發呆到一半發現有人在看）。帶機率的規則不算，不然會一直重骰
    const top = e.act && e.act.i > 0 && e.act.do !== "flee" ? sp.brain.findIndex(b => b.when.every(c => test(W, e, c))) : -1;
    if (top >= 0 && top < e.act.i && !sp.brain[top].when.some(c => c.includes("chance:"))) e.act.t = 0;
    if (!e.act || (e.act.t -= 1.1) <= 0) {
      const rule = sp.brain.find(b => b.when.every(c => test(W, e, c)));
      if (!rule) e.act = { do: "idle", t: 2, with: {} };
      else if (e.act?.do !== rule.do || rule.do === "blink" || rule.do === "ring") { e.act = { do: rule.do, with: rule.with ?? {}, t: HOLD[rule.do] ?? 2, i: sp.brain.indexOf(rule) }; e.goal = null; if (rule.do === "forage") { e.food = null; e.eatT = 0; e.foodT = 0; } if (rule.do === "sleep") W.say(e, sp.lines.sleep, 0.5); }
      else e.act.t = HOLD[rule.do] ?? 2;
    }
    if (W.r() < 0.05) W.say(e, e.hunger < 30 ? sp.lines.hungry : W.social && W.r() < 0.55 && sp.lines[e.own ? "buddy" : e.bond >= 30 ? "warm" : "shy"] || (e.mood > 75 ? sp.lines.happy : sp.lines.idle));
    const star = W.r() < 0.35 && W.ents.find(o => o.st.viral && o !== e && dist(o, e) < 150); if (star) { e.follow = star; e.followT = 4; }
  }
  e.ctl.lat = 0; if (!is2D(e)) e.ctl.x = e.ctl.y = 0;
  VERB[e.act.do]?.(W, e, e.act.with ?? {});
}
