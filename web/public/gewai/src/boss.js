// 守關的大傢伙。每隻怕什麼、會做什麼全寫在 data/bosses/*.json，這裡只負責照著打。
// 流程：走近 → 用對的招式磨掉護盾 → 牠愣住的時候安撫失控條 → 縮回小隻，交出飛船零件。沒有血條，也沒有懲罰。
import { CELL } from "./cells.js";
import { matches } from "./db.js";
import { run } from "./effects.js";
import { clamp } from "./rng.js";
import { h } from "./ui.js";

const REACH = 460, OPEN = 11;
export function makeFights(P, app, { group, tame, grow, star, say }) {
  const { db, ui, R } = app, S = P.S; let F = null, clock = 0, told = 0; const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const list = Object.values(db.bosses), won = id => S.parts.includes(id), here = () => list.find(d => d.dim === P.W.dim.id && !won(d.id)), shake = v => { if (!calm.matches) R.shake = Math.max(R.shake ?? 0, v); }, speak = k => { if (!F) return; F.e.sayT = 0; P.W.say(F.e, F.d.lines[k]); }, alive = () => group().filter(e => !e.tired);
  const el = { name: h("b"), note: h("small"), shield: h("i", { class: "sh" }), rage: h("i", { class: "rg" }), tip: h("p") }, bar = h("section", { id: "boss", hidden: true, "aria-label": "守關的大傢伙" }, h("header", {}, el.name, el.note), el.shield, el.rage, el.tip); document.body.append(bar);

  // ---- 場地 ----
  function flatten(W, cx) { // 把牠站的地方整平，填掉岩漿和坑，兩邊慢慢接回原本的地形
    const C = W.cells, M = W.db.M, id = W.db.matId, top = id[W.biomeAt(cx * CELL).top], sub = id[W.biomeAt(cx * CELL).sub], r = 95, y = Math.round(C.surf.slice(cx - r, cx + r).reduce((a, b) => a + b, 0) / (r * 2)); if (C.den) return y; C.den = y;
    for (let x = Math.max(3, cx - r - 60); x <= Math.min(C.w - 4, cx + r + 60); x++) { const u = clamp((Math.abs(x - cx) - r) / 60, 0, 1), g = Math.round(y + (C.surf[x] - y) * u), old = C.surf[x]; for (let j = Math.min(old, g) - 44; j < g; j++) { if (C.get(x, j) !== C.edge) C.set(x, j, 0); if (j > 0 && !(C.bg[j * C.w + x] & 128)) C.bg[j * C.w + x] = 0; } for (let j = g; j < Math.max(old, g) + 22; j++) if (!M.block[C.get(x, j)]) C.set(x, j, j < g + 2 ? top : sub); C.surf[x] = g; }
    return y;
  }
  const den = d => { const W = app.uni.worlds[d.dim] ?? P.W, s = W.cells.spans.filter(q => q.b.id === d.biome).at(-1); return Math.round(s.x0 + (s.x1 - s.x0) * d.at); };
  function wake() { // 進到這個世界時，把還沒安撫的那隻放回牠的地盤
    leave(true); F = null; const d = here(), W = P.W; for (const e of W.ents.slice()) if (e.sp.boss) W.remove(e); if (!d || S.step !== "done") return null;
    const cx = den(d), wet = W.biomeAt(cx * CELL).sea, y = wet ? W.cells.surf[cx] * CELL - d.box.h * 0.8 : flatten(W, cx) * CELL - d.box.h / 2 + 1; while (W.ents.length > 160) { const q = W.ents.find(o => !o.own); if (!q) break; W.remove(q); }
    const e = W.spawn(d, cx * CELL, y); if (!e) return null; for (const q of W.ents) if (q.sp.tags.includes("portal") && Math.abs(q.x - cx * CELL) < 230) { q.x = clamp(cx * CELL + (q.x < cx * CELL ? -300 : 300), 60, W.pw - 60); q.y = Math.min(q.y, (W.cells.surf[q.x / CELL | 0] - 24) * CELL); } Object.assign(e, { boss: true, x: cx * CELL, y, homeX: cx * CELL, homeY: y, hue: 0, shiny: false, age: 999, face: -1, mood: 50, energy: 100 }); F = { e, d, on: false, shield: 100, rage: 100, open: 0, warn: 0, next: 5, turn: 0, away: 0, known: false, t: 0, hit: new Map() }; return e;
  }
  function start() { F.on = true; F.t = 0; F.next = 4.5; F.away = 0; app.pick(null); P.fog().reveal(F.e.homeX, F.e.y, 340); ui.stamp(F.d.name, F.d.shield.text); P.W.sound("alarm", F.e.x, F.e.y, 0.7); speak("start"); shake(3); draw(); }
  function leave(quiet) { if (!F?.on) { bar.hidden = true; document.body.classList.remove("fight"); R.ring = null; return; } F.on = false; F.shield = F.rage = 100; F.warn = F.open = 0; F.e.pose = null; for (const e of group()) e.tired = false; if (!quiet) say(`${F.d.name}沒有追上來，牠回去忙自己的了`); leave(true); }

  // ---- 你做的事對牠有沒有用 ----
  const best = (L, sp) => L.filter(([q]) => matches(q, sp)).sort((a, b) => b[1] - a[1])[0];
  function chip(n, why) { // 護盾
    if (!F.on || F.open > 0) return; F.shield = clamp(F.shield - n, 0, 100); if (why) say(why); P.W.fx(n > 0 ? "star" : "anger", F.e.x, F.e.y - F.e.hh * 0.6, n > 20 ? 6 : 2); if (n > 15) { P.W.sound("chime", F.e.x, F.e.y, 0.8); shake(2); F.flash = 0.2; }
    if (F.shield <= 0) { F.open = OPEN; F.warn = 0; R.ring = null; F.e.pose = "down"; speak("down"); ui.stamp(`${F.d.shield.name}破了`, "趁現在，摸摸牠、用招式安撫牠"); P.W.sound("crunch", F.e.x, F.e.y); P.W.sound("ding", F.e.x, F.e.y); P.W.fx("pixel", F.e.x, F.e.y, 16); shake(6); }
  }
  function soothe(n) { if (!F.on || F.open <= 0) return; F.rage = Math.max(0, F.rage - n); P.W.fx("heart", F.e.x + (Math.random() - 0.5) * F.e.w * 0.6, F.e.y - F.e.hh * 0.7, n > 10 ? 4 : 1); if (F.rage <= 0) win(); }
  // 招式。回傳字串代表現在不能用
  function block(e) { if (!F?.on) return null; if (e.tired) return "累倒了，拍拍牠，或讓牠睡一下"; if (e.st.frozen) return "還在載入，等一下"; if (e.asleep && !e.sp.skill?.effects.some(f => f.do === "wake")) return "睡著了，點一下叫醒牠"; return null; }
  function cast(e, o, k) {
    if (!F?.on || Math.hypot(F.e.x - e.x, F.e.y - e.y) > REACH) return; const m = [1, 1, 1.15, 1.3][star(o.xp)], key = best(F.d.keys, e.sp); if (k.reveal && !F.known) { F.known = true; say(`看出來了：牠${F.d.weak}`); }
    if (F.warn > 0 && F.d.breaks.some(q => matches(q, e.sp))) { F.warn = 0; R.ring = null; F.e.pose = null; F.next = 6; F.e.squash = 0.3; say(`打斷了！${F.move.name}沒有發生`); P.W.sound("boing", F.e.x, F.e.y); chip(20); }
    if (F.open > 0) soothe((k.rage ?? 14) * m * (key ? 0.48 : 0.32)); else if (F.shield > 0) chip((key?.[1] ?? 7) * m, key ? key[2] : "有一點用，但牠好像不太在意");
  }
  function pet() { if (!F) return; if (!F.on) return; if (F.open > 0) { if ((F.petT ?? 0) > clock) return; F.petT = clock + 0.3; soothe(0.9); if (Math.random() < 0.25) speak("pet"); } else if ((F.petT ?? 0) < clock) { F.petT = clock + 3; say(`${F.d.shield.name}還在，牠現在感覺不到`); } }
  function cheer(e) { if (!F?.on || !e.mate) return; if (e.tired) { e.energy += 9; P.W.fx("star", e.x, e.y - e.hh, 1); } else if (e.asleep) { e.asleep = false; e.next = 0; P.W.fx("question", e.x, e.y - e.hh, 1); } }

  // ---- 牠做的事 ----
  function windup() { const L = F.d.moves; F.move = L[F.turn++ % L.length]; F.warn = F.move.warn * (F.rage < 50 ? 0.85 : 1); F.full = F.warn; F.e.pose = "warn"; speak("warn"); P.W.sound(F.move.sound === "alarm" ? "alarm" : "whoosh", F.e.x, F.e.y, 0.5); }
  function strike() {
    const m = F.move, W = P.W, e = F.e; F.e.pose = null; R.ring = null; F.next = 6.5 + Math.random() * 1.5; W.sound(m.sound, e.x, e.y); shake(m.r ? 5 : 1); e.squash = -0.2; if (m.heal) { F.shield = Math.min(100, F.shield + m.heal); say(`${m.name}：${F.d.shield.name}又厚了一點`); }
    if (m.cells) for (let i = 0; i < 6; i++) W.cells.scatter((e.x + (Math.random() - 0.5) * m.r * 1.8) / CELL | 0, (e.y - 30 - Math.random() * 40) / CELL | 0, db.matId[m.cells[0]], m.cells[1] / 6 | 0, 5);
    let n = 0; for (const q of group()) { if (q.held || Math.abs(q.x - e.x) > m.r || Math.abs(q.y - e.y) > 200) continue; n++; if (q.tired) continue; q.energy = clamp(q.energy + m.energy, 0, 100); run(W, m.effects, q); if (m.push) { q.vx += Math.sign(q.x - e.x || 1) * m.push; q.vy -= 120; q.grounded = false; } q.squash = 0.35; }
    if (m.r && !n) { say("全部躲開了，漂亮"); chip(16); }
    if (m.self === "blink") { W.fx("pixel", e.x, e.y, 14); const x = clamp(e.homeX + (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 60), e.homeX - 140, e.homeX + 140); e.x = x; e.face = P.W.lead && P.W.lead.x < x ? -1 : 1; W.fx("pixel", e.x, e.y, 14); }
  }
  function win() {
    const { d, e } = F, W = P.W, at = [e.x, e.y + e.hh - 20]; F.on = false; bar.hidden = true; document.body.classList.remove("fight"); R.ring = null; F.e.sayT = 0; W.fx("pixel", e.x, e.y, 30); W.fx("heart", e.x, e.y, 16); W.fx("star", e.x, e.y, 16); W.sound("thud", ...at); W.sound("chime", ...at); shake(8); W.remove(e); F = null; if (won(d.id)) return;
    S.parts.push(d.id); for (const q of group()) { q.tired = q.asleep = false; q.energy = 100; q.mood = 100; delete q.st.frozen; const o = S.owned.find(k => k.n === q.own); if (o) grow(o, 6); } W.count("功德", 10);
    const sp = db.species[d.small], p = W.free(sp, ...at), s = W.spawn(sp, p.x, p.y); if (s) { s.shiny = true; s.age = 60; const o = tame(s, true); if (o) o.shiny = true; s.sayT = 0; W.say(s, d.lines.end); }
    ui.stamp("制服成功", `${d.name}縮回小小一隻，決定跟你走`); ui.stamp(`拿到${d.part.name}`, `${d.part.text}　${S.parts.length}/${list.length}`); const N = d.opens.filter(k => !S.dims.includes(k)); if (N.length) { S.dims.push(...N); ui.stamp("壞點穩定下來了", `可以去${N.map(k => db.dims[k].name).join("、")}，按左上角的地名`); }
    if (d.mats === "all") { S.mats = db.mats.filter(m => !m.hidden && m.id !== "air").map(m => m.id); ui.setMats(S.mats); ui.stamp("萬用格主權限", "每一種材質都能畫了"); } if (S.parts.length === list.length) say("零件到齊了，回營地看看飛船"); P.track = null; P.hud(); P.save();
  }
  function lose() { const c = app.uni.counters["功德"] ?? 0, d = F.d, rest = v => { for (const e of group()) { e.tired = e.asleep = false; e.energy = v; e.st = {}; } }; F.on = false; leave(true); F.e.pose = null; F.shield = 100; F.rest = clock + 6; for (const e of group()) e.tired = false;
    ui.sheet("大家先躺平一下", [h("p", {}, `${d.name}沒有趁人之危，牠還幫你們把燈調暗了。沒有東西會不見。`), h("div", { class: "row" }, h("button", { type: "button", class: "go", id: "again", disabled: c < 3, onclick: () => { P.W.count("功德", -3); rest(100); F.rest = 0; ui.open(null); start(); F.shield = 60; } }, c < 3 ? "功德不夠 3 點" : "花 3 點功德，馬上再來"), h("button", { type: "button", id: "gohome", onclick: () => { rest(70); ui.open(null); P.goHome(); } }, "回營地休息"), h("button", { type: "button", onclick: () => { rest(55); ui.open(null); } }, "原地坐一下")), h("p", { class: "note" }, `小提醒：牠${d.weak}。牠蓄力的時候，把夥伴拖出紅圈就不會被打到。`)]); }

  // ---- 每一格 ----
  function tick(dt) {
    clock += dt; if (!F || F.e.dead) return; const W = P.W, { e, d } = F, L = group(), V = W.view, cx = V.x + V.w / 2, cy = V.y + V.h / 2, far = Math.abs(cx - e.homeX) > 620 || Math.abs(cy - e.y) > 460; e.hunger = e.energy = 100; e.mood = 50;
    if (!F.on) { e.y = e.homeY; e.x = e.homeX; e.vx = e.vy = 0; if (Math.abs(cx - e.x) < 240 && Math.abs(cy - e.y) < 260 && (F.rest ?? 0) < clock && document.getElementById("drawer").hidden) { if (L.length) { if (L.some(q => Math.hypot(q.x - e.x, q.y - e.y) < 340)) start(); } else if (told < clock) { told = clock + 20; say(`${d.name}看了你一眼。先帶上夥伴再來吧`); } } return; }
    F.t += dt; F.away = far ? F.away + dt : 0; if (F.away > 4) return leave(); if (F.t > 22) F.known = true;
    const ice = !!e.st.frozen, aim = L.length ? L.reduce((a, q) => a + q.x, 0) / L.length : cx;
    // 移動：慢慢轉向你們，不離開地盤
    if (!ice && F.open <= 0 && F.warn <= 0) { const want = clamp(aim, e.homeX - 110, e.homeX + 110), s = want - e.x; if (Math.abs(s) > 90) e.x += Math.sign(s) * 16 * dt; e.face = aim < e.x ? -1 : 1; } e.vx = e.vy = 0; e.y = e.homeY + (d.sway ? Math.sin(clock * 1.1) * 6 : 0);
    if (F.open > 0) { if ((F.open -= dt) <= 0) { F.shield = 55; e.pose = null; F.next = 3.5; say(`${d.name}回過神，${d.shield.name}又撐起來了`); } }
    else if (!ice) { if (F.warn > 0) { if ((F.warn -= dt) <= 0) strike(); } else if ((F.next -= dt) <= 0) windup(); }
    // 潑在身上的材質、丟過去的東西
    if ((F.soak = (F.soak ?? 0) + dt) > 0.5) { F.soak = 0; let n = 0; for (let i = 0; i < 30; i++) n += d.cells[db.mats[W.cells.get((e.x + (Math.random() - 0.5) * e.w * 0.8) / CELL | 0, (e.y + (Math.random() - 0.5) * e.h) / CELL | 0)].id] ?? 0; if (n) { chip(Math.min(5, n)); soothe(Math.min(3, n)); if (!F) return; if ((F.wetT ?? 0) < clock) { F.wetT = clock + 9; say(`${d.name}${d.soak ?? "抖了一下"}`); } } }
    for (const q of W.ents) if (q.sp.kind === "object" && !q.sp.tags.includes("portal") && (q.held || Math.hypot(q.vx, q.vy) > 110) && Math.abs(q.x - e.x) < e.hw * 0.8 && Math.abs(q.y - e.y) < e.hh * 0.8 && (F.hit.get(q.uid) ?? 0) < clock) { F.hit.set(q.uid, clock + 4); const k = best(d.hits, q.sp); if (F.open > 0) soothe(k?.[1] > 0 ? k[1] * 0.4 : 2); else chip(k?.[1] ?? 4, k ? k[2] : `${q.sp.name}彈開了，牠眨了眨眼`); if (k) { W.fx("pixel", q.x, q.y, 8); W.remove(q); } break; }
    if (!F?.on) return; // 剛剛那一下就安撫成功了
    for (const q of L) { if (q.energy < 4 && !q.tired) { q.tired = q.asleep = true; q.act = { do: "sleep", t: 99, with: {} }; say(`${P.nick(q)}累倒了，拍拍牠`); } else if (q.tired) { q.asleep = true; q.energy += dt * 1.5; if (q.energy > 32) { q.tired = q.asleep = false; q.next = 0; P.W.fx("star", q.x, q.y - q.hh, 4); } } }
    if (L.length && !alive().length) return lose(); if (F.flash > 0) F.flash -= dt; const m = F.move; R.ring = F.warn > 0 && m.r ? { x: e.x, y: e.y + e.hh - 4, r: m.r, u: 1 - F.warn / F.full } : null; draw();
  }
  function draw() {
    const { d } = F; bar.hidden = false; document.body.classList.add("fight"); bar.classList.toggle("open", F.open > 0); bar.classList.toggle("warn", F.warn > 0); bar.classList.toggle("flash", F.flash > 0); el.name.textContent = d.name; el.note.textContent = F.open > 0 ? `愣住了 ${Math.ceil(F.open)}` : d.shield.name; el.shield.style.setProperty("--v", F.shield); el.rage.style.setProperty("--v", F.rage);
    const t = F.warn > 0 ? `${F.move.name}！${F.move.r ? "把夥伴拖出紅圈，或" : ""}用招式打斷` : F.open > 0 ? "摸摸牠，用招式安撫牠" : F.known ? `牠${d.weak}` : "試試不同夥伴的招式"; if (el.tip.textContent !== t) el.tip.textContent = t;
    for (const b of document.querySelectorAll("#party .skill")) { const o = S.owned.find(q => q.n === +b.dataset.n), sp = o && db.species[o.id]; b.classList.toggle("cue", !!sp && (F.warn > 0 ? d.breaks.some(q => matches(q, sp)) : F.known && F.open <= 0 && !!best(d.keys, sp))); }
  }
  return { list, den, wake, tick, cast, block, pet, cheer, leave, start: () => F && start(), hurt: n => F && (F.on || start(), F.open > 0 ? soothe(n) : chip(n)), win: () => { if (F) { F.on || start(); F.open = OPEN; soothe(100); } }, get on() { return !!F?.on; }, get f() { return F; } };
}
