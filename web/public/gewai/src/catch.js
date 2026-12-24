// 抓：整個遊戲最主要的動作。點牠＝丟格子；按住不放，圈圈變小再放開更好抓。這裡也管格主（玩家的分身）走路。
import { go } from "./brain.js";
import { clamp } from "./rng.js";

const BASE = [0, 0.6, 0.45, 0.32, 0.22, 0.2]; // 照稀有度，一顆星最好抓
export function makeCatch(P, app, { tame, say }) {
  const { db, R } = app; let me = null, cool = 0, t = 0; const B = R.cubes = []; let hold = null;
  const wild = e => !!e && !e.dead && !e.own && !e.cap && e.sp.kind !== "object" && !e.sp.keeper, isFoe = e => e === P.fights.f?.e;
  // 抓到的機率：好感、睡著、試過幾次都會往上加，所以多丟幾次一定抓得到
  function chance(e) { if (!wild(e)) return 0; if (isFoe(e)) return P.fights.chance(); if (P.easy?.(e)) return 1; return clamp(BASE[e.sp.rarity] + (e.bond ?? 0) / 100 * 0.45 + (e.asleep ? 0.25 : 0) + (e.miss ?? 0) * 0.14, 0, 1); }
  const size = () => 1 - (t * 0.85 % 1) * 0.78; // 圈圈從大縮到小，一直重複
  function fling(e) {
    if (!wild(e) || cool > 0 || P.fogged(e.x, e.y)) return false; const p = chance(e), s = hold?.e === e && hold.t > 0.25 ? size() : 1, nice = s < 0.5; hold = null; cool = 0.45; if (me) { me.pose = "throw"; me.face = Math.sign(e.x - me.x) || 1; me.throwT = 0.3; } const V = P.W.view, x = me && !me.dead ? me.x + me.face * 8 : V.x + V.w / 2, y = me && !me.dead ? me.y - 8 : V.y + V.h;
    B.push({ e, x, y, x0: x, y0: y, t: 0, d: 0.26 + Math.hypot(e.x - x, e.y - y) / 1300, st: "fly", rot: 0, ok: p > 0 && Math.random() < p + (nice ? 0.25 : 0), no: p <= 0, nice }); P.W.sound("whoosh", x, y, 0.6); return true;
  }
  function land(b) {
    const { e } = b, W = P.W; if (e.dead || e.cap || e.own) { b.st = "gone"; return; } R.pop(e.x, e.y - e.hh, b.no ? "彈開了" : b.nice ? "漂亮！" : "中！", b.no ? "#ff9a80" : b.nice ? "#ffd24a" : "#fff4d0", b.nice ? 1.3 : 1);
    if (b.no) { b.st = "gone"; W.sound("boing", e.x, e.y); W.fx("star", e.x, e.y, 3); say(isFoe(e) ? "牠還很有精神，先讓夥伴把牠打累" : "現在抓不了牠"); return; }
    b.st = "shake"; b.t = 0; b.n = b.ok ? 3 : 1 + (Math.random() * 2 | 0); b.done = 0; e.cap = true; e.held = true; e.pull = null; e.vx = e.vy = 0; b.x = e.x; b.y = e.y; b.floor = e.y + e.hh - 7; W.fx("pixel", e.x, e.y, 14); W.sound("chime", e.x, e.y, 0.6);
  }
  function free(e) { e.cap = false; e.held = false; e.next = 0; }
  function finish(b) {
    const { e } = b, W = P.W; b.st = "gone"; if (e.dead) return; free(e); W.fx("pixel", e.x, e.y, 14);
    if (b.ok) { W.fx("star", e.x, e.y, 14); W.sound("ding", e.x, e.y); R.pop(e.x, e.y - e.hh - 6, "抓到了！", "#ffd24a", 1.6); if (isFoe(e)) P.fights.win(); else tame(e); return; }
    e.miss = (e.miss ?? 0) + 1; W.sound("boing", e.x, e.y); e.vy = -150; e.squash = -0.3; e.asleep = false; e.sayT = 0; if (isFoe(e)) { say("差一點！再丟一次"); return; } W.say(e, e.sp.lines.grab); say(`差一點！再丟一次會更好抓（${Math.round(chance(e) * 100)}%）`); app.pick(e);
  }
  // 格主：跟著畫面中間走，太遠就直接出現在旁邊
  function walk(dt) {
    const W = P.W; if (!db.keeper) return; if (!me || me.dead || !W.ents.includes(me)) { const V = W.view, p = W.free(db.keeper, V.x + V.w / 2 - 20, V.y + V.h * 0.5); me = P.me = W.spawn(db.keeper, p.x, p.y); if (!me) return; me.boss = true; me.age = 99; me.shiny = false; me.hue = 0; }
    me.hunger = me.energy = 90; me.mood = 60; me.asleep = false; me.st = {}; const f = P.fights.on && P.fights.f.e, L = W.lead0; let x = L.x - 14; if (f) x = f.x + (me.x < f.x ? -1 : 1) * (f.hw + 96); const d = Math.abs(x - me.x), dy = Math.abs(L.y - me.y);
    me.ctl.lat = 0; if (d > 520 || dy > 420 || (W.view.w && (me.x < W.view.x - 80 || me.x > W.view.x + W.view.w + 80))) { const p = W.free(db.keeper, x, L.y); me.x = p.x; me.y = p.y; me.vx = me.vy = 0; W.fx("pixel", me.x, me.y, 6); } else if (d > (me.go ? 8 : 34)) { me.go = true; go(W, me, x, me.y, clamp(d / 60, 1, 3.4)); } else { me.go = false; if (f) me.face = Math.sign(f.x - me.x) || 1; }
    if (me.throwT > 0 && (me.throwT -= dt) <= 0) me.pose = null;
  }
  function tick(dt, hover) {
    t += dt; cool -= dt; walk(dt); if (hold) { hold.t += dt; if (!wild(hold.e)) hold = null; }
    for (const b of B) { b.t += dt; if (b.st === "fly") { const u = Math.min(1, b.t / b.d), e = b.e; b.x = b.x0 + (e.x - b.x0) * u; b.y = b.y0 + (e.y - b.y0) * u - Math.sin(u * Math.PI) * 46; b.rot += dt * 16; if (Math.random() < 0.5) P.W.fx("pixel", b.x, b.y, 1); if (u >= 1) land(b); } else if (b.st === "shake") { b.e.vx = b.e.vy = 0; b.y = Math.min(b.floor, b.y + 240 * dt); const k = b.t / 0.4 | 0, w = b.t % 0.4; b.rot = b.y >= b.floor && w < 0.24 ? Math.sin(w * 26) * 0.4 : 0; if (k > b.done) { b.done = k; P.W.sound("wood", b.x, b.y, 0.5); } if (b.t > b.n * 0.4 + 0.25) finish(b); } }
    for (let i = B.length - 1; i >= 0; i--) if (B[i].st === "gone") B.splice(i, 1);
    const e = hold?.e ?? (wild(hover) ? hover : null); R.aimAt = e && !P.fogged(e.x, e.y) ? { e, p: chance(e), s: size(), hold: !!hold } : null;
  }
  return { fling, chance, wild, tick, hold: e => { hold = wild(e) ? { e, t: 0 } : null; if (hold) t = 0; }, drop: () => { hold = null; }, reset: () => { for (const b of B) if (b.e.cap) free(b.e); B.length = 0; hold = null; R.aimAt = null; }, get busy() { return B.some(b => b.st === "shake"); } };
}
