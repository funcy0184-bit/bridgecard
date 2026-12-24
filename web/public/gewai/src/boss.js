// 守關的大傢伙。規則只有一條：夥伴會自己打，體力打到剩三成牠就累了，這時候點牠、丟格子，抓到。
// 每隻怕什麼、會做什麼寫在 data/bosses/*.json。沒有懲罰：全隊累了牠會慢慢恢復，夥伴醒了再繼續。
import { CELL } from "./cells.js";
import { matches } from "./db.js";
import { run } from "./effects.js";
import { clamp } from "./rng.js";
import { h } from "./ui.js";

const TIRED = 0.3; // 剩多少體力就抓得到
const ROOKIE = { id: "rookie", name: "暴走的爆肝龍", hp: 110, weak: "怕冷靜，也怕降溫", small: "burnout", keys: [["id:mochi", 24, "冰冰的，牠抖了一下"], ["tag:calm", 24, "牠深呼吸了一口"]], hits: [], cells: {}, moves: [{ name: "亂噴火", warn: 2.6, r: 90, energy: -10, cells: ["smoke", 18], sound: "sizzle", effects: [{ do: "fx", id: "sweat" }] }], lines: { start: ["再給我十分鐘！！"], warn: ["都別吵我！"], down: ["…好累喔"], end: ["…原來已經天亮了"] } };
export function makeFights(P, app, { group, tame, grow, star, say }) {
  const { db, ui, R } = app, S = P.S; let F = null, clock = 0, told = 0; const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const list = Object.values(db.bosses), won = id => S.parts.includes(id), next = () => list.find(d => !won(d.id)), shake = v => { if (!calm.matches) R.shake = Math.max(R.shake ?? 0, v); }, speak = k => { if (!F) return; F.e.sayT = 0; P.W.say(F.e, F.d.lines[k]); }, best = (L, sp) => L.filter(([q]) => matches(q, sp)).sort((a, b) => b[1] - a[1])[0], tired = () => F.hp <= F.d.hp * TIRED;
  const el = { name: h("b"), note: h("small"), hp: h("i"), tip: h("p") }, bar = h("section", { id: "boss", hidden: true, "aria-label": "守關的大傢伙" }, h("header", {}, el.name, el.note), el.hp, el.tip); document.body.append(bar);

  function flatten(W, cx) { // 把牠站的地方整平，填掉岩漿和坑，兩邊慢慢接回原本的地形
    const C = W.cells, M = W.db.M, id = W.db.matId, top = id[W.biomeAt(cx * CELL).top], sub = id[W.biomeAt(cx * CELL).sub], r = 95, y = Math.round(C.surf.slice(cx - r, cx + r).reduce((a, b) => a + b, 0) / (r * 2)); if (C.den) return C.den; C.den = y;
    for (let x = Math.max(3, cx - r - 60); x <= Math.min(C.w - 4, cx + r + 60); x++) { const u = clamp((Math.abs(x - cx) - r) / 60, 0, 1), g = Math.round(y + (C.surf[x] - y) * u), old = C.surf[x]; for (let j = Math.min(old, g) - 44; j < g; j++) { if (C.get(x, j) !== C.edge) C.set(x, j, 0); if (j > 0 && !(C.bg[j * C.w + x] & 128)) C.bg[j * C.w + x] = 0; } for (let j = g; j < Math.max(old, g) + 22; j++) if (!M.block[C.get(x, j)]) C.set(x, j, j < g + 2 ? top : sub); C.surf[x] = g; }
    return y;
  }
  const den = d => { const W = app.uni.worlds[d.dim] ?? P.W, s = W.cells.spans.filter(q => q.b.id === d.biome).at(-1); return Math.round(s.x0 + (s.x1 - s.x0) * d.at); };
  function put(d, sp, x, y) { const W = P.W; while (W.ents.length > 160) { const q = W.ents.find(o => !o.own && !o.sp.keeper); if (!q) break; W.remove(q); } const e = W.spawn(sp, x, y); if (!e) return null; Object.assign(e, { boss: true, homeX: e.x, homeY: e.y, hue: 0, shiny: false, age: 999, face: -1, mood: 50, energy: 100 }); F = { e, d, on: false, hp: d.hp, warn: 0, next: 5, turn: 0, away: 0, hit: new Map() }; return e; }
  function wake() { // 進到這個世界時，把還沒抓到的那隻放回牠的地盤
    leave(true); const W = P.W; if (F && !F.e.dead) W.remove(F.e); F = null; for (const e of W.ents.slice()) if (e.sp.boss && !e.sp.keeper) W.remove(e);
    if (S.step === 3 && W.dim.id === "ingrid") { const sp = db.species.burnout, K = W.cells.camp, p = W.free(sp, K.x * CELL + 300, K.y * CELL - 60); return P.boss = put(ROOKIE, sp, p.x, p.y); }
    P.boss = null; const d = list.find(q => q.dim === W.dim.id && !won(q.id)); if (!d || S.step !== "done") return null; const cx = den(d), wet = W.biomeAt(cx * CELL).sea, y = wet ? W.cells.surf[cx] * CELL - d.box.h * 0.8 : flatten(W, cx) * CELL - d.box.h / 2 + 1;
    for (const q of W.ents) if (q.sp.tags.includes("portal") && Math.abs(q.x - cx * CELL) < 230) { q.x = clamp(cx * CELL + (q.x < cx * CELL ? -300 : 300), 60, W.pw - 60); q.y = Math.min(q.y, (W.cells.surf[q.x / CELL | 0] - 24) * CELL); } return put(d, d, cx * CELL, y);
  }
  function start() { const { e, d } = F; F.on = true; F.next = 5; F.away = 0; app.pick(null); P.fog().reveal(e.x, e.y, 340); if (d !== ROOKIE) ui.stamp(d.name, "夥伴們，上！"); for (const q of group()) { q.hitT = 0.4 + Math.random(); q.side = null; if (q.asleep) q.asleep = false; } P.W.sound("alarm", e.x, e.y, 0.6); speak("start"); shake(3); draw(); }
  function leave(quiet) { P.W.foe = null; R.ring = null; bar.hidden = true; document.body.classList.remove("fight"); if (!F?.on) return; F.on = false; F.hp = F.d.hp; F.warn = 0; F.e.pose = null; for (const e of group()) e.tired = false; if (!quiet) say(`${F.d.name}沒有追上來`); }

  function hurt(n, strong) { // 唯一的數字：體力
    if (!F?.on || F.e.cap || tired()) return; const { e, d } = F; F.hp = Math.max(d.hp * 0.02, F.hp - n); e.squash = 0.1; R.pop(e.x + (Math.random() - 0.5) * e.w * 0.6, e.y - e.hh * (0.3 + Math.random() * 0.6), String(Math.round(n)), strong ? "#ffd24a" : "#fff4d0", strong ? 1.25 : 0.9); F.flash = 0.12;
    if (tired()) { F.warn = 0; R.ring = null; if (e.sp.boss) e.pose = "down"; speak("down"); applyDown(); P.W.sound("crunch", e.x, e.y); P.W.sound("ding", e.x, e.y); P.W.fx("star", e.x, e.y - e.hh, 14); shake(6); ui.stamp("牠累了", "點牠，丟格子！"); }
  }
  const applyDown = () => { P.W.foe = null; };
  const chance = () => !F?.on || !tired() ? 0 : clamp(0.6 + (F.e.miss ?? 0) * 0.2, 0, 1);
  function block(e) { if (!F?.on) return null; if (e.tired) return "累倒了，等牠一下"; return null; }
  function cast(e, o, k) { // 招式＝打更大力；弱點的招式還能打斷牠
    if (!F?.on || Math.hypot(F.e.x - e.x, F.e.y - e.y) > 560) return; const key = best(F.d.keys, e.sp), m = [1, 1, 1.15, 1.3][star(o.xp)]; if (key && F.warn > 0) { F.warn = 0; R.ring = null; F.e.pose = null; F.next = 6; R.pop(F.e.x, F.e.y - F.e.hh - 10, "打斷！", "#8ff0ff", 1.3); P.W.sound("boing", F.e.x, F.e.y); }
    e.vx += Math.sign(F.e.x - e.x) * 180; if (key) say(key[2]); P.W.sound("thud", F.e.x, F.e.y, 0.6); P.W.fx("star", F.e.x, F.e.y, key ? 8 : 4); shake(key ? 4 : 2); hurt((key ? key[1] * 0.75 : 12) * m, !!key);
  }
  const cheer = e => { if (F?.on && e.mate && e.tired) { e.energy += 9; P.W.fx("star", e.x, e.y - e.hh, 1); } };

  function strike() {
    const m = F.move, W = P.W, e = F.e; e.pose = null; R.ring = null; F.next = 7 + Math.random() * 2; W.sound(m.sound, e.x, e.y); shake(m.r ? 5 : 1); e.squash = -0.2; if (m.heal) { F.hp = Math.min(F.d.hp, F.hp + F.d.hp * 0.08); R.pop(e.x, e.y - e.hh, "恢復了一點", "#8ff05e", 1); }
    if (m.cells) for (let i = 0; i < 6; i++) W.cells.scatter((e.x + (Math.random() - 0.5) * m.r * 1.8) / CELL | 0, (e.y - 20 - Math.random() * 40) / CELL | 0, db.matId[m.cells[0]], m.cells[1] / 6 | 0, 5);
    for (const q of group()) { if (q.held || q.tired || Math.abs(q.x - e.x) > m.r || Math.abs(q.y - e.y) > 200) continue; q.energy = clamp(q.energy + m.energy, 0, 100); run(W, m.effects, q); q.vx += (Math.sign(q.x - e.x) || 1) * (m.push ?? 200); q.vy -= 130; q.grounded = false; q.squash = 0.35; q.hitT = 1.4; }
    if (m.self === "blink") { W.fx("pixel", e.x, e.y, 14); e.x = clamp(e.homeX + (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 60), e.homeX - 120, e.homeX + 120); W.fx("pixel", e.x, e.y, 14); }
  }
  function win() { // 抓到了
    if (!F) return; const { d, e } = F, W = P.W, at = [e.x, e.y + e.hh - 20]; leave(true); F = null; P.boss = null; W.fx("heart", e.x, e.y, 16); W.fx("star", e.x, e.y, 20); W.sound("thud", ...at); W.sound("chime", ...at); shake(8); W.remove(e); for (const q of group()) { q.tired = q.asleep = false; q.energy = q.mood = 100; q.st = {}; const o = S.owned.find(k => k.n === q.own); if (o) grow(o, 6); }
    const sp = db.species[d.small], p = W.free(sp, ...at), s = W.spawn(sp, p.x, p.y); if (s) { s.age = 60; if (d !== ROOKIE) s.shiny = true; tame(s, true); s.sayT = 0; W.say(s, d.lines.end); } if (d === ROOKIE) { P.graduate(); return; } if (won(d.id)) return;
    S.parts.push(d.id); W.count("功德", 10); ui.stamp(`拿到${d.part.name}`, `飛船修好 ${S.parts.length}/${list.length}　${d.name}縮成小小一隻，跟你走了`); const N = d.opens.filter(k => !S.dims.includes(k)); if (N.length) { S.dims.push(...N); ui.stamp(`${N.map(k => db.dims[k].name).join("、")}打開了`, "點左上角的目標就能過去"); }
    if (d.mats === "all") { S.mats = db.mats.filter(m => !m.hidden && m.id !== "air").map(m => m.id); ui.setMats(S.mats); } P.track = null; P.hud(); P.save();
  }

  function tick(dt) {
    clock += dt; if (!F || F.e.dead) { P.W.foe = null; return; } const W = P.W, { e, d } = F, L = group(), V = W.view, cx = V.x + V.w / 2, cy = V.y + V.h / 2, big = e.sp.boss; e.hunger = e.energy = 100; e.mood = 50; e.asleep = false; if (e.cap) { draw(); return; }
    if (!F.on) { if (big) { e.y = e.homeY; e.x = e.homeX; e.vx = e.vy = 0; } if (Math.abs(cx - e.x) < 260 && Math.abs(cy - e.y) < 280 && document.getElementById("drawer").hidden) { if (L.length) { if (L.some(q => Math.hypot(q.x - e.x, q.y - e.y) < 420)) start(); } else if (told < clock) { told = clock + 20; say(`${d.name}看了你一眼。先抓幾個夥伴再來`); } } return; }
    F.away = Math.abs(cx - e.x) > 640 || Math.abs(cy - e.y) > 460 ? F.away + dt : 0; if (F.away > 4) return leave(); if (F.flash > 0) F.flash -= dt; const down = tired(), ice = !!e.st.frozen; W.foe = down ? null : e;
    if (big) { e.vx = e.vy = 0; e.y = e.homeY + (d.sway ? Math.sin(clock * 1.1) * 6 : 0); if (L.length && !down && F.warn <= 0) e.face = L.reduce((a, q) => a + q.x, 0) / L.length < e.x ? -1 : 1; } else if (down) e.ctl.lat = 0;
    if (down) { if (Math.random() < dt * 2) W.fx("zzz", e.x + e.hw * 0.4, e.y - e.hh); }
    else {
      if (!ice) { if (F.warn > 0) { if ((F.warn -= dt) <= 0) strike(); } else if ((F.next -= dt) <= 0) { F.move = d.moves[F.turn++ % d.moves.length]; F.full = F.warn = F.move.warn; if (big) e.pose = "warn"; speak("warn"); W.sound("whoosh", e.x, e.y, 0.5); } }
      for (const q of L) if (!q.tired && !q.held && !q.st.frozen && (q.hitT = (q.hitT ?? 1) - dt) <= 0 && Math.hypot(q.x - e.x, q.y - e.y) < e.hw + 190) { q.hitT = 1.45 + Math.random() * 0.4; q.asleep = false; const key = best(d.keys, q.sp); q.vx += Math.sign(e.x - q.x) * 170; if (q.grounded) { q.vy = -150; q.grounded = false; } q.squash = -0.25; W.sound("pop", q.x, q.y, 0.7); W.fx("star", (q.x + e.x) / 2, q.y - 6, 1); hurt(key ? 6 : 3, !!key); if (!F || tired()) break; }
      for (const q of W.ents) if (q.sp.kind === "object" && !q.sp.tags.includes("portal") && (q.held || Math.hypot(q.vx, q.vy) > 110) && Math.abs(q.x - e.x) < e.hw * 0.8 && Math.abs(q.y - e.y) < e.hh * 0.8 && (F.hit.get(q.uid) ?? 0) < clock) { F.hit.set(q.uid, clock + 4); const k = best(d.hits, q.sp); hurt(k ? Math.max(1, k[1] * 1.6) : 5, !!k); if (k) { say(k[2]); W.fx("pixel", q.x, q.y, 8); W.remove(q); } break; }
      if ((F.soak = (F.soak ?? 0) + dt) > 0.8) { F.soak = 0; let n = 0; for (let i = 0; i < 30; i++) n += d.cells[db.mats[W.cells.get((e.x + (Math.random() - 0.5) * e.w * 0.8) / CELL | 0, (e.y + (Math.random() - 0.5) * e.h) / CELL | 0)].id] ?? 0; if (n) hurt(Math.min(6, n), true); }
    }
    for (const q of L) { if (q.energy < 4 && !q.tired) { q.tired = q.asleep = true; q.act = { do: "sleep", t: 99, with: {} }; } else if (q.tired) { q.asleep = true; q.energy += dt * 2.5; if (q.energy > 36) { q.tired = q.asleep = false; q.next = 0; q.energy = 60; W.fx("star", q.x, q.y - q.hh, 4); } } }
    if (!down && L.length && L.every(q => q.tired)) F.hp = Math.min(d.hp, F.hp + d.hp * 0.02 * dt); const m = F.move; R.ring = F.warn > 0 && m.r ? { x: e.x, y: e.y + e.hh - 4, r: m.r, u: 1 - F.warn / F.full } : null; draw();
  }
  function draw() {
    const { d } = F, dn = tired(), all = group().length && group().every(q => q.tired); bar.hidden = false; document.body.classList.add("fight"); bar.classList.toggle("open", dn); bar.classList.toggle("warn", F.warn > 0); bar.classList.toggle("flash", F.flash > 0); el.name.textContent = d.name; el.note.textContent = dn ? "累了" : d.weak; el.hp.style.setProperty("--v", F.hp / d.hp * 100);
    const t = dn ? "點牠，丟格子！" : F.warn > 0 ? `${F.move.name}！按亮起來的招式打斷` : all ? "大家先喘口氣" : "夥伴會自己打，按招式打更大力"; if (el.tip.textContent !== t) el.tip.textContent = t;
    for (const b of document.querySelectorAll("#party .skill")) { const o = S.owned.find(q => q.n === +b.dataset.n), sp = o && db.species[o.id]; b.classList.toggle("cue", !!sp && !dn && !!best(d.keys, sp)); }
  }
  return { list, den, next, wake, tick, cast, block, cheer, leave, chance, win, start: () => F && !F.on && start(), hurt: n => { if (F) { F.on || start(); hurt(n, true); } }, finish: () => { if (F) { F.on || start(); win(); } }, get on() { return !!F?.on; }, get f() { return F; }, get tired() { return !!F?.on && tired(); } };
}
