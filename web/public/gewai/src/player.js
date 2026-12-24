// 玩家模式：新手六步、好感與收服、隨行夥伴、借招、迷霧、存檔。世界規則在 world.js，這裡只聽事件、給目標。
import { CELL } from "./cells.js";
import { Fog } from "./fog.js";
import { test } from "./brain.js";
import { matches } from "./db.js";
import { applyStatus, run } from "./effects.js";
import { sprite } from "./sprites.js";
import { h } from "./ui.js";
import { clean, fresh, load, STEPS, write } from "./save.js";
import { clamp } from "./rng.js";
import { makeFights } from "./boss.js";

const LEVEL = b => b >= 100 ? "夥伴" : b >= 70 ? "信任" : b >= 30 ? "好奇" : "陌生";
const STAR = xp => xp >= 40 ? 3 : xp >= 12 ? 2 : 1;

export function makePlayer(app) {
  const { db, uni, ui, R } = app, S = load(db), P = { S, fogs: {}, hint: null, get W() { return app.W; }, get on() { return S.mode === "player"; } };
  let clock = 0, dirty = false, seen3 = 0, wide = false, boss = null, stageAt = 0;
  const say = t => ui.log(t), step = () => S.step, done = () => S.step === "done", near = () => S.owned.filter(o => o.party), mate = o => P.W.ents.find(e => e.own === o.n), campX = () => (P.W.cells.camp?.x ?? 0) * CELL, campY = () => (P.W.cells.camp?.y ?? 0) * CELL;
  const has = id => S.owned.some(o => o.id === id);
  P.fog = (d = P.W.dim.id) => P.fogs[d] ??= new Fog(P.W.pw, P.W.ph, S.fog[d]);

  // ---- 存檔 ----
  P.pack = () => { for (const e of P.W.ents) if (e.own) { const o = S.owned.find(q => q.n === e.own); if (o) Object.assign(o, { hunger: Math.round(e.hunger), energy: Math.round(e.energy), mood: Math.round(e.mood), hue: Math.round(e.hue) }); } for (const d in P.fogs) S.fog[d] = P.fogs[d].pack(); if (P.on) { S.dex = [...uni.dex]; S.rules = [...uni.rules]; S.counters = { ...uni.counters }; if (P.W.dim.night === "cycle") S.clock = P.W.clock % 480; } return S; };
  P.save = () => { P.pack(); return write(S); };
  P.restore = raw => { const n = clean(raw, db); write(n); location.reload(); };
  P.reset = () => { P.off = true; write({ ...fresh(), mode: S.mode }); location.reload(); };
  addEventListener("pagehide", () => { if (!P.off) P.save(); });

  // ---- 進場 ----
  P.enter = first => { // 每次換維度都會叫：夥伴帶過來、打開腳邊的霧
    const W = P.W; W.lead = null; W.social = P.on; if (!P.on) return;
    for (const w of Object.values(uni.worlds)) for (const e of w.ents.slice()) if (e.own) w.remove(e);
    if (first && W.dim.id === "ingrid") { W.clock = S.clock; app.lookAt(campX(), campY() - innerHeight / app.auto() * 0.2, app.auto()); }
    const cx = app.cam.x + innerWidth / R.zoom / 2, cy = app.cam.y + innerHeight / R.zoom / 2; P.fog().reveal(cx, cy, 300); if (W.cells.camp) P.fog().reveal(campX(), campY() - 40, 420);
    for (const o of S.owned) if (o.party || (W.dim.id === "ingrid")) bring(o, o.party ? cx : campX() + (Math.random() - 0.5) * 200, o.party ? cy : campY() - 30);
    if (!S.dims.includes(W.dim.id)) { S.dims.push(W.dim.id); dirty = true; } if (first && !done()) stage(); hud(); P.fixShip(); P.fights.wake();
  };
  function bring(o, x, y) { const sp = db.species[o.id], p = P.W.free(sp, x, y), e = P.W.spawn(sp, p.x, p.y); if (!e) return null; Object.assign(e, { own: o.n, hue: o.hue, shiny: o.shiny, hunger: o.hunger, energy: o.energy, mood: o.mood, age: 99, bond: 100 }); order(); return e; }
  function order() { let k = 0; for (const o of S.owned) { const e = mate(o); if (e) { e.mate = o.party ? ++k : 0; e.homeX = campX(); if (!e.mate) e.mate = 0; } } }
  // 新手舞台：缺什麼補什麼，重新整理也接得回來
  function stage() {
    const W = P.W; if (W.dim.id !== "ingrid") return; const x = campX(), y = campY() - 20, ent = (id, dx) => { const far = Math.max(150, dx + 90), old = id === "mochi" ? P.star : id === "touchgrass" ? P.goat : null; let e = old && !old.dead && !old.own && Math.abs(old.x - x) < 420 ? old : W.ents.filter(o => o.sp.id === id && !o.own && Math.abs(o.x - x) < far).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; if (!e) { const p = W.free(db.species[id], x + dx, y); e = W.spawn(id, p.x, p.y); if (e) { e.age = 60; e.homeX = x; } } return e; };
    const s = step(); if (s <= 2 && !has("mochi")) { const m = ent("mochi", 64); if (m) { m.hunger = Math.min(m.hunger, 70); P.star = m; } if (s === 2 && !W.ents.some(o => o.sp.id === "fruit" && Math.abs(o.x - x) < 330)) { const f = ent("fruit", 96); if (f) f.keep = true; } }
    if ((s === 3 || s === 4) && !has("touchgrass")) P.goat = ent("touchgrass", 210); if (s === 6 && !boss) spawnBoss();
  }
  function spawnBoss() { const W = P.W, sp = db.species.burnout, p = W.free(sp, campX() + 330, campY() - 60, 1.9); boss = P.boss = W.spawn(sp, p.x, p.y, 1.9); if (!boss) return; Object.assign(boss, { boss: true, rage: 100, age: 999, homeX: p.x, hunger: 80, energy: 100 }); P.fog().reveal(p.x, p.y, 260); }
  P.spawnBoss = () => { if (boss && !boss.dead) P.W.remove(boss); boss = null; spawnBoss(); return boss; };
  function calmBoss(n, why) { if (!boss || boss.dead) return; boss.rage = Math.max(0, boss.rage - n); P.W.fx("star", boss.x, boss.y - boss.hh, 4); P.W.sound("chime", boss.x, boss.y, 0.6); if (why) say(`${why}，火氣 ${Math.ceil(boss.rage)}%`); if (boss.rage <= 0) { const b = boss; boss = P.boss = null; b.boss = false; b.setScale(0.8); b.st = {}; b.bond = 60; applyStatus(P.W, b, "zen", 40); P.W.fx("heart", b.x, b.y, 10); P.W.sound("ding", b.x, b.y); P.W.say(b, ["…原來已經天亮了", "謝謝，我先睡一下"]); if (step() === 6) next(); else ui.stamp("制服成功", "牠縮回平常的樣子了"); } }
  P.calmBoss = calmBoss;

  // ---- 好感與收服 ----
  // 有寫 tame 的格靈要照牠的方法，一般示好最多到 90；沒寫的（例如自己造的）照一般好感累積
  const tutor = e => (step() === 2 && e.sp.id === "mochi") || (step() === 4 && e === P.goat), locked = e => step() === 1 || step() === 3 || (step() === 4 && e !== P.goat) || (step() === 2 && e.sp.id !== "mochi"), size = t => t.count ?? t.sec ?? 1, full = (e, i) => (e.steps?.[i] ?? 0) >= size(e.sp.tame[i]);
  function warm(e, n, quiet, force) {
    if (!P.on || e.own || e.boss || e.sp.kind === "object" || e.dead) return; const old = e.bond ?? 0, luck = P.W.sky === "meteor" ? 2 : 1, L = e.sp.tame, share = L ? L.filter((_, i) => full(e, i)).length / L.length : 0, top = force ? 100 : locked(e) ? 95 : L ? (share >= 1 ? 100 : 90) : 100;
    e.bond = clamp(old + (n > 0 ? n * luck : n), 0, Math.max(top, Math.min(old, 95))); if (share >= 1 && !locked(e)) e.bond = 100; if (n > 0 && !quiet) { P.W.fx("heart", e.x, e.y - e.hh, n > 20 ? 5 : 1); P.W.emit({ type: "glad", e }); }
    if (LEVEL(old) !== LEVEL(e.bond) && e.bond < 100 && n > 0) { say(`${e.sp.name}對你的感覺：${LEVEL(e.bond)}`); P.W.say(e, e.sp.lines.warm); } if (e.bond >= 100) tame(e);
  }
  function prog(e, type, n, ok = () => true) { // 收服步驟往前走
    const L = e.sp.tame; if (!P.on || !L || e.own || e.boss || e.dead || P.fogged(e.x, e.y)) return false; let hit = false; e.steps ??= L.map(() => 0);
    L.forEach((t, i) => { if (t.type !== type || full(e, i) || !ok(t)) return; if (t.when && !t.when.every(c => test(P.W, e, c))) return; e.steps[i] = Math.min(size(t), e.steps[i] + n); hit = true; if (full(e, i)) { say(`${e.sp.name}：${t.label}，做到了`); P.W.sound("coin", e.x, e.y, 0.6); warm(e, 100 / L.length); } }); return hit;
  }
  P.todo = e => e.own || e.boss || e.sp.kind === "object" ? [] : (e.sp.tame ?? []).map((t, i) => { const n = e.steps?.[i] ?? 0, m = size(t); return [t.label, n >= m, n > 0 && n < m ? `${Math.floor(n)}/${m}` : ""]; });
  function learn(sp) { const L = (sp.teach ?? []).filter(m => !S.mats.includes(m)); if (!L.length) return; S.mats.push(...L); ui.setMats(S.mats); say(`${sp.name}教你用「${L.map(m => db.mats[db.matId[m]].name).join("、")}」：在左邊的「畫」`); }
  function tame(e, quiet) {
    if (e.own || S.owned.length >= 60) return null; const o = { n: S.next++, id: e.sp.id, name: "", hue: e.hue, shiny: !!e.shiny, party: near().length < 3, xp: 0, made: 0, hunger: e.hunger, energy: e.energy, mood: e.mood }; S.owned.push(o); e.own = o.n; e.bond = 100; e.keep = true; order(); dirty = true; if (!quiet) ui.stamp("收服成功", o.party ? `${e.sp.name}決定跟你走` : `${e.sp.name}先住進營地`); P.W.sound("chime", e.x, e.y); P.W.fx("heart", e.x, e.y, 12); e.sayT = 0; P.W.say(e, e.sp.lines.buddy ?? e.sp.lines.happy);
    learn(e.sp); hud(); if ((step() === 2 && e.sp.id === "mochi") || (step() === 4 && e.sp.id === "touchgrass")) next(); return o;
  }
  P.tame = e => tame(e); P.warm = warm; P.prog = prog;
  P.toggle = n => { const o = S.owned.find(q => q.n === n); if (!o) return; if (!o.party && near().length >= 3) { say("隊伍滿了，最多帶三位"); return; } o.party = !o.party; order(); dirty = true; hud(); };
  P.level = e => e.own ? `夥伴${"★".repeat(STAR(S.owned.find(o => o.n === e.own)?.xp ?? 0))}` : LEVEL(e.bond ?? 0);
  P.nick = e => S.owned.find(o => o.n === e.own)?.name || e.sp.name;
  function grow(o, n) { const a = STAR(o.xp); o.xp += n; dirty = true; if (STAR(o.xp) > a) { const e = mate(o), t = o.name || db.species[o.id].name; ui.stamp(`${t}更熟練了`, `${"★".repeat(STAR(o.xp))}　招式恢復得更快`); if (e) { P.W.fx("star", e.x, e.y, 10); P.W.sound("ding", e.x, e.y); } } }
  P.grow = grow;

  // ---- 背包：把物件帶去別的地方 ----
  P.stow = e => { if (!P.on || e.dead || e.sp.kind !== "object" || e.sp.tags.includes("portal")) return false; if (S.bag.length >= 6) { say("背包滿了，最多六樣"); return false; } S.bag.push(e.sp.id); P.W.remove(e); app.pick(null); P.W.sound("pop", e.x, e.y); dirty = true; hud(); return true; };
  P.drop = i => { const id = S.bag[i]; if (!id) return null; const V = P.W.view, p = P.W.free(db.species[id], V.x + V.w / 2, V.y + V.h * 0.42), e = P.W.spawn(id, p.x, p.y); if (!e) { say("這裡放不下了"); return null; } S.bag.splice(i, 1); e.age = 0; P.W.fx("star", e.x, e.y, 4); dirty = true; hud(); return e; };
  P.bagCard = () => ui.sheet("背包", [h("p", {}, S.bag.length ? "點一下拿出來放在眼前。可以帶去別的世界。" : "空空的。點世界裡的物件，選「收進背包」。"), h("div", { class: "grid" }, S.bag.map((id, i) => h("button", { type: "button", onclick: () => { P.drop(i); ui.open(null); } }, face(db.species[id]), db.species[id].name)))]);
  const face = (sp, hue = 0) => { const s = sprite(sp, 0, hue), c = document.createElement("canvas"); c.width = s.width; c.height = s.height; c.getContext("2d").drawImage(s, 0, 0); c.className = "px"; c.style.width = `${s.width * 2}px`; return c; };
  P.profile = n => { const o = S.owned.find(q => q.n === n); if (!o) return; const sp = db.species[o.id], p = sp.produce, inp = h("input", { id: "nick", maxLength: 10, value: o.name, placeholder: sp.name, "aria-label": "名字", oninput: ev => { o.name = [...ev.target.value].slice(0, 10).join(""); dirty = true; hud(); } }); ui.sheet(o.name || sp.name, [h("p", {}, sp.text), h("label", { htmlFor: "nick" }, "取個名字"), inp, h("dl", {}, h("dt", {}, "熟練"), h("dd", {}, `${"★".repeat(STAR(o.xp))}　${STAR(o.xp) < 3 ? `再 ${(STAR(o.xp) < 2 ? 12 : 40) - o.xp} 點升級` : "已經最高"}`), h("dt", {}, "招式"), h("dd", {}, sp.skill?.cool ? `${sp.skill.name}：${sp.skill.text}` : "還在練習"), p ? [h("dt", {}, "留在營地"), h("dd", {}, `大約每 ${p.every} 秒帶回${p.count ?? (p.id ? db.species[p.id].name : db.mats[db.matId[p.cell]].name)}`)] : null)]); };

  // ---- 世界發生的事 ----
  const seen = new Map(), often = (e, k, gap) => { const q = `${e.uid}${k}`; if ((seen.get(q) ?? -9) > clock) return false; if (seen.size > 600) seen.clear(); seen.set(q, clock + gap); return true; }, fits = (e, L) => (L ?? []).some(q => /^(has|watched|crowded)/.test(q) && test(P.W, e, q));
  P.event = v => {
    if (!P.on) return; const e = v.e;
    if (v.type === "pet") { if (e.sp.boss) { P.fights.pet(); return; } P.fights.cheer(e); if (e.boss) { if (often(e, "p", 1.5)) calmBoss(4, "拍拍牠"); return; } if (step() === 1 && e.sp.id === "mochi") { warm(e, 20); next(); return; } if (step() === 4 && e === P.goat) { if (seen3 >= 3) warm(e, 100, false, true); return; } if (e.own) { if (often(e, "p", 30)) grow(S.owned.find(o => o.n === e.own), 1); return; } if (often(e, "s", 0.4)) prog(e, "pet", 1); if (often(e, "p", 4)) warm(e, 10); }
    if (v.type === "fed" || v.type === "bite") { const food = v.food ? db.species[v.food] : null, cell = food?.asCell ?? (v.m !== undefined ? db.mats[v.m].id : null), hand = food && P.W.cursor && Math.hypot(P.W.cursor.x - e.x, P.W.cursor.y - e.y) < 60; if (e.own) { if (hand && often(e, "f", 10)) grow(S.owned.find(o => o.n === e.own), 2); return; } if (e.sp.kind === "object") return; prog(e, "feed", 1, t => t.target === "any" || (food && matches(t.target, food, e.sp)) || t.target === `cell:${cell}`); if (food) warm(e, hand ? (tutor(e) ? 100 : 40) : 6, !hand, tutor(e) && hand); }
    if (v.type === "meet" && !P.fogged(v.a.x, v.a.y)) for (const [q, o] of [[v.a, v.b], [v.b, v.a]]) {
      prog(q, "react", 1, t => t.key === v.key); if (q.sp.kind === "object") continue; if (tutor(q) && v.key === "pair:mochi+campfire") warm(q, 100, false, true);
      if (v.first && q.own) grow(S.owned.find(k => k.n === q.own), 3); const like = q.sp.likes?.some(s => !s.startsWith("cell:") && matches(s, o.sp, q.sp)), hate = q.sp.dislikes?.some(s => matches(s, o.sp, q.sp)); if (like && often(q, "l", 20)) warm(q, 8); if (hate && often(q, "h", 20)) { if (!q.own) warm(q, -8); P.W.fx("sweat", q.x, q.y - q.hh, 1); q.mood = clamp(q.mood - 8, 0, 100); }
    }
    if (v.type === "delivered") prog(e, "deliver", 1);
    if (v.type === "thrown" && v.v > 420) { if (!e.own) warm(e, -8); P.W.fx("sweat", e.x, e.y - e.hh, 2); }
  };
  P.fogged = (x, y) => P.on && !P.fog().at(x, y);

  // ---- 新手便條 ----
  const TASK = { 1: ["點一下糰糰，摸摸牠", "營火快熄了，先去摸摸旁邊發呆的小傢伙吧。"], 2: ["把果子拖到糰糰身上", "牠喜歡雪、甜的東西和暖呼呼的地方。樹上的果子也可以直接摘。"], 3: ["滾輪往下拉遠，找到碰草羊並點牠", "手機用兩指捏合，或按「－」。"], 4: ["點著碰草羊，陪牠 3 秒再摸摸牠", "別急，牠喜歡慢慢來的人。"], 5: ["餵飽糰糰和碰草羊", "摘樹上的果子，拖到牠們身上。"], 6: ["用隊伍的招式，讓暴走的爆肝龍冷靜", "按下面夥伴旁邊的招式，牠靠近時也可以拍拍牠。"] };
  function next() { if (done()) return; const s = S.step; S.step = s >= STEPS ? "done" : s + 1; seen3 = 0; wide = false; dirty = true; P.W.sound("coin", P.W.view.x + 200, P.W.view.y + 100);
    if (S.step === 5) for (const o of S.owned) { const e = mate(o); if (e && ["mochi", "touchgrass"].includes(o.id)) e.hunger = Math.min(e.hunger, 40); }
    if (done()) { ui.stamp("見習格主畢業", "霧散開了一點，帶著夥伴往外走吧"); P.W.sound("ding", P.W.view.x + 200, P.W.view.y + 100); S.counters["功德"] = uni.counters["功德"] = (uni.counters["功德"] ?? 0) + 10; P.fights.wake(); } stage(); hud(); P.save(); }
  P.jump = n => { if (n !== "done" && !(n >= 1 && n <= STEPS)) return false; if (P.W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - innerHeight / app.auto() * 0.2, app.auto()); if (boss && !boss.dead) P.W.remove(boss); boss = P.boss = null; const need = n === "done" || n > 4 ? ["mochi", "touchgrass"] : n > 2 ? ["mochi"] : []; for (const k of ["mochi", "touchgrass"]) if (!need.includes(k)) { for (const o of S.owned.filter(o => o.id === k)) { const e = mate(o); if (e) P.W.remove(e); } S.owned = S.owned.filter(o => o.id !== k); } S.step = 0; for (const k of need) if (!has(k)) { const p = P.W.free(db.species[k], campX() + 40, campY() - 30), e = P.W.spawn(k, p.x, p.y); if (e) tame(e, true); } S.step = n; seen3 = 0; wide = false; if (n === 5) for (const o of S.owned) { const e = mate(o); if (e) e.hunger = 35; } stage(); hud(); P.fights.wake(); P.save(); return true; };
  P.setMode = m => { S.mode = m; ui.setMode(m); ui.setMats(m === "player" ? S.mats : null); P.W.social = m === "player"; if (m === "player") P.enter(false); else { P.fights.leave(true); for (const e of P.W.ents.slice()) if (e.sp.boss) P.W.remove(e); P.W.lead = null; for (const e of P.W.ents) if (e.own) e.mate = 0; } hud(); P.save(); };

  // ---- 便條和隊伍列 ----
  const note = h("aside", { id: "note", hidden: true, "aria-live": "polite" }), party = h("div", { id: "party", hidden: true, role: "group", "aria-label": "隨行夥伴" }), lure = h("div", { id: "lure", hidden: true, "aria-live": "polite" }); document.body.append(note, party, lure); const cools = {};
  function hud() {
    note.hidden = !P.on || done(); party.hidden = !P.on || !S.owned.length; lure.hidden = true; document.body.classList.toggle("noted", !note.hidden); if (!note.hidden) { const [a, b] = TASK[S.step] ?? ["", ""]; note.replaceChildren(h("b", {}, a), h("p", {}, b), h("footer", {}, h("span", {}, `第 ${S.step} 件事，共 ${STEPS} 件`), h("button", { type: "button", id: "skip", onclick: () => P.jump("done") }, "跳過教學"))); }
    party.replaceChildren(...[0, 1, 2].map(i => { const o = near()[i]; if (!o) return h("div", { class: "slot empty" }, h("span", {}, "空位")); const sp = db.species[o.id], sk = sp.skill?.cool ? sp.skill : null, c = face(sp, o.hue); c.style.width = ""; return h("div", { class: "slot" }, h("button", { type: "button", class: "who", "aria-label": `看看${sp.name}`, onclick: () => { const e = mate(o); if (e) app.pick(e); } }, c, h("i", { "data-n": String(o.n) })), sk ? h("button", { type: "button", class: "skill", id: `skill-${o.id}`, "data-n": String(o.n), onclick: () => P.cast(o.n) }, sk.name) : null); }), h("button", { type: "button", id: "bag", "aria-label": "背包", onclick: () => P.bagCard() }, `包 ${S.bag.length}`));
    for (const i of party.querySelectorAll("[data-n]")) i.dataset.n = i.getAttribute("data-n") ?? i.dataset.n;
  }
  P.hud = hud;
  // 借招：招式全寫在資料的 skill，這裡只負責照著做
  P.cast = n => {
    const o = S.owned.find(q => q.n === n), e = o && mate(o), k = o && db.species[o.id].skill; if (!e || !k?.cool || (cools[n] ?? 0) > clock) return false; const no = P.fights.block(e); if (no) { say(`${o.name || e.sp.name}${no}`); return false; } const W = P.W, foe = P.fights.on && P.fights.f.e; e.asleep = e.tired = false; const pool = W.around(e, k.radius ?? 200).filter(q => q.sp.kind !== "object" && !q.sp.boss); if (foe && Math.hypot(foe.x - e.x, foe.y - e.y) < 460) pool.push(foe); const T = k.to === "party" ? near().map(mate).filter(Boolean) : k.to === "others" ? pool.filter(q => !q.mate) : k.to === "one" ? pool.filter(q => !q.mate).sort((a, b) => !!b.boss - !!a.boss || Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y)).slice(0, 1) : [e];
    if (k.to === "one" && !T.length) { say("附近沒有對象"); return false; }
    if (k.to === "one") { const q = T[0]; run(W, k.effects.map(f => ({ ...f, to: f.to ?? "b" })), e, q); } else for (const q of T) run(W, k.effects, q);
    if (k.turn) { const C = W.cells, id = W.db.matId, from = new Set(k.turn.from.map(c => id[c])), cx = e.x / CELL | 0, y0 = (e.y + e.hh) / CELL | 0; for (let i = -14; i <= 14; i++) for (let j = -6; j < 14; j++) if (from.has(C.get(cx + i, y0 + j)) && C.get(cx + i, y0 + j - 1) === 0) C.set(cx + i, y0 + j, id[k.turn.to]); }
    if (k.reveal && done()) { P.fog().reveal(e.x, e.y, k.reveal); dirty = true; } if (k.gift) { const p = W.free(db.species[k.gift], e.x + e.face * 24, e.y - 14); W.spawn(k.gift, p.x, p.y); } if (k.rush) for (const q of S.owned) if (!q.party) q.t = (q.t ?? 0) + k.rush; if (k.recharge) for (const q in cools) if (+q !== n) cools[q] = 0;
    cools[n] = P.free ? 0 : clock + k.cool * [1, 1, 0.8, 0.6][STAR(o.xp)]; e.squash = 0.35; W.voice(e); W.fx("star", e.x, e.y - e.hh, 3); if (often(e, "k", 15)) grow(o, 1); say(`${o.name || e.sp.name}：${k.name}`);
    P.fights.cast(e, o, k); if (boss && !boss.dead && k.rage && Math.hypot(boss.x - e.x, boss.y - e.y) < 420) calmBoss(k.rage, `${e.sp.name}用了「${k.name}」`); if (k.home && !foe) { if (W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - 40); } return true;
  };

  // ---- 飛船 ----
  P.ship = () => { const W = P.W, K = W.cells.camp; return K ? { x: K.x * CELL, y: K.y * CELL - 46, w: 44, h: 92 } : null; };
  // 拿到的零件直接畫上船：每個零件管飛船圖裡的一塊
  P.fixShip = () => { const W = P.W, C = W.cells, K = C.camp, A = db.stamps.stamps.shipfixed.rows; if (!K) return; const x0 = K.x - (A[0].length >> 1), y0 = C.surf[K.x] - A.length; for (const id of S.parts) { const [a, b, c, d] = db.bosses[id].part.box; for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) { const m = db.matId[db.stamps.legend[A[j][i]]], q = (y0 + j) * C.w + x0 + i; if (!db.M.block[C.m[q]]) C.bg[q] = m ? m | 128 : 0; } } };
  P.goHome = () => { if (P.W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - innerHeight / app.auto() * 0.2); };
  P.go = d => { ui.open(null); P.track = d.id; if (P.W.dim.id !== d.dim) app.travel(d.dim); say(`跟著箭頭走，牠在${db.dims[d.dim].name}的${db.dims[d.dim].biomes.find(b => b.id === d.biome).name}`); };
  P.shipCard = () => {
    const L = P.fights.list, n = S.parts.length, full = n >= L.length, row = d => { const got = S.parts.includes(d.id), open = S.dims.includes(d.dim); return h("li", { class: got ? "ok" : open ? "" : "far" }, h("b", {}, got || open ? d.part.name : "還不知道是什麼"), h("span", {}, got ? d.part.text : open ? d.clue : "前一位安靜下來，路才會通"), !got && open && done() ? h("button", { type: "button", onclick: () => P.go(d) }, "跟著指針走") : null); };
    ui.sheet("跨格飛船", [h("p", {}, `修復進度 ${n}/${L.length}。${full ? (S.flown ? "它飛過一次了，還想再飛。" : "它準備好了，就等你說一聲。") : "摔下來的時候，零件被四個大傢伙撿走了。牠們不壞，只是各有各的過不去。"}`), full ? h("button", { type: "button", class: "go", id: "liftoff", onclick: () => P.launch() }, S.flown ? "再飛一次" : "點火升空") : null, h("ul", { class: "parts" }, L.map(row)), full ? null : h("p", { class: "note" }, "帶三位夥伴，走近牠就會開始。打不贏也沒關係，回來睡一覺再去。")]);
  };
  P.launch = async () => { if (S.parts.length < P.fights.list.length || P.show) return null; ui.open(null); app.pick(null); P.save(); P.show = true; const { playLaunch } = await import("./launch.js"); const crew = [...near(), ...S.owned.filter(o => !o.party)].map(o => ({ id: o.id, hue: o.hue })); return P.show = playLaunch(app, crew, `帶著 ${S.owned.length} 位夥伴，見過 ${uni.dex.size} 種旅伴，發現 ${ui.foundCount()} 種反應。`, () => { P.show = null; S.flown++; P.goHome(); if (S.flown === 1) ui.stamp("衝出格子", "飛船隨時可以再飛一次"); P.save(); }); };

  // ---- 每一格 ----
  P.tick = dt => {
    if (!P.on) return; clock += dt; const W = P.W, V = W.view, cx = V.x + V.w / 2, cy = V.y + V.h / 2, group = near().map(mate).filter(Boolean);
    if (group.length) W.lead = { x: cx, y: clamp(cy + V.h * 0.12, 20, W.ph - 20) }; else W.lead = null;
    if (done() && group.length) { const n = P.fog().reveal(cx, cy, 200); if (n) { dirty = true; P.newland = (P.newland ?? 0) + n; } if (P.newland > 40 && (P.tripT ?? 0) < clock) { P.newland = 0; P.tripT = clock + 22; const [a, b] = group.filter(e => !e.asleep).sort(() => Math.random() - 0.5); if (a) { a.sayT = 0; W.say(a, a.sp.lines.trip); } if (b) setTimeout(() => { if (!b.dead) { b.sayT = 0; P.W.say(b, b.sp.lines[Math.random() < 0.5 ? "trip" : "buddy"]); } }, 2200); } }
    const s = step(), T = { 1: () => P.star, 2: () => W.ents.find(e => e.sp.id === "fruit" && !e.held) ?? P.star, 3: () => P.goat, 4: () => P.goat, 5: () => group.find(e => ["mochi", "touchgrass"].includes(e.sp.id) && e.hunger < 70), 6: () => boss }[s]; P.hint = T?.() ?? null; if (P.hint?.dead) P.hint = null;
    if (s === 3) { if (app.aim < app.auto() * 0.85) wide = true; if (wide && app.picked === P.goat && P.goat) next(); }
    else if (s === 4 && P.goat) { if (app.picked === P.goat && !P.goat.held) { const o = seen3; seen3 += dt; if (o < 3 && seen3 >= 3) { W.fx("heart", P.goat.x, P.goat.y - P.goat.hh, 3); say("牠看著你，好像可以摸了"); } } }
    else if (s === 5) { const L = S.owned.filter(o => ["mochi", "touchgrass"].includes(o.id)).map(mate).filter(Boolean); if (L.length >= 2 && L.every(e => e.hunger >= 70)) next(); }
    // 正在看的、跟拍的、故意不看的
    const pk = app.picked; if (pk && !pk.dead && !pk.held) { if (app.follow === pk) prog(pk, "follow", dt); prog(pk, "watch", dt); }
    if ((P.slow = (P.slow ?? 0) + dt) > 0.5) { const q = P.slow; P.slow = 0; W.social = true;
      for (const e of W.ents) { if (e.sp.kind === "object" || e.x < V.x || e.x > V.x + V.w || e.y < V.y || e.y > V.y + V.h) continue; if (!e.own) { prog(e, "when", q); if (e !== pk && !(W.cursor && Math.hypot(W.cursor.x - e.x, W.cursor.y - e.y) < 70)) prog(e, "ignore", q); } if (fits(e, e.sp.dislikes) && often(e, "d", 12)) warm(e, -4); }
      // 留在營地的會帶東西回來，最多先放三份
      for (const o of S.owned) { const p = db.species[o.id].produce; if (o.party || !p || o.hunger < 20) continue; o.t = (o.t ?? 0) + q; if (o.t >= p.every) { o.t = 0; if (o.made < 3) { o.made++; dirty = true; } } const e = o.made && W.dim.id === "ingrid" && mate(o); if (e && !e.asleep && e.x > V.x - 100 && e.x < V.x + V.w + 100) { o.made--; if (p.count) W.count(p.count, p.n ?? 1); else if (p.id) { if (W.countOf(p.id) < 14) { const f = W.free(db.species[p.id], e.x, e.y - 12), k = W.spawn(p.id, f.x, f.y); if (k) k.keep = true; } } else W.cells.scatter(e.x / CELL | 0, (e.y - e.hh) / CELL | 0, db.matId[p.cell], p.n ?? 4, 3); W.fx("star", e.x, e.y - e.hh, 3); W.sound("pop", e.x, e.y); say(`${o.name || e.sp.name}帶了${p.count ?? (p.id ? db.species[p.id].name : db.mats[db.matId[p.cell]].name)}回來`); } }
      // 棲地：快湊齊的時候透露一點
      if (done()) { const look = W.look(), L = Object.values(db.species).filter(sp => sp.kind !== "object" && sp.discover && W.countOf(sp.id) < (sp.home?.pop?.[1] ?? 3) && !look.here.some(e => e.sp.id === sp.id)).map(sp => { const n = W.needs(sp, look); return { sp, n, u: n.reduce((a, q) => a + Math.min(1, q.have / q.want), 0) / n.length }; }).filter(o => o.u >= 0.55 && !o.n.some(q => q.k === "dim" && !q.have)).sort((a, b) => b.u - a.u)[0]; lure.hidden = !L; if (L) { const full = L.u >= 1, key = L.sp.id + L.n.map(ui.lack); if (lure.key !== key) { lure.key = key; lure.replaceChildren(h("b", {}, full ? "好像有誰要來了" : `${uni.dex.has(L.sp.id) ? L.sp.name : "某個沒見過的"}在附近張望`), h("span", {}, full ? "再等一下" : L.n.filter(q => q.have < q.want).map(ui.lack).join("　"))); } } }
    }
    P.fights.tick(dt); const T0 = P.fights.f; if (P.track && T0?.d.id === P.track && !T0.on && !P.hint) P.hint = T0.e; if (P.track && T0?.on) P.track = null;
    if (boss?.dead) boss = P.boss = null;
    if (boss) { if (boss.st.wet || boss.st.zen) boss.rage = Math.max(1, boss.rage - dt); if (Math.random() < dt * 0.5) W.cells.scatter((boss.x + boss.face * boss.hw) / CELL | 0, boss.y / CELL | 0, db.matId.smoke, 4, 3); }
    if ((stageAt += dt) > 2) { stageAt = 0; if (!done()) stage(); for (const o of S.owned) if (!mate(o) && (o.party || W.dim.id === "ingrid")) bring(o, o.party ? cx : campX(), o.party ? cy : campY() - 30); if (dirty) { dirty = false; P.save(); } }
    if ((P.auto = (P.auto ?? 0) + dt) > 10) { P.auto = 0; P.save(); }
    for (const b of party.querySelectorAll(".skill")) { const c = (cools[b.dataset.n] ?? 0) - clock; b.disabled = c > 0; if (!P.fights.on) b.classList.remove("cue"); } for (const i of party.querySelectorAll(".who i")) { const e = mate({ n: +i.dataset.n }); if (e) i.style.setProperty("--v", (e.hunger + e.energy + e.mood) / 3); }
  };
  P.fights = makeFights(P, app, { group: () => near().map(mate).filter(Boolean), tame, grow, star: STAR, say });
  uni.dex = new Set([...S.dex]); uni.rules = new Set(S.rules); uni.counters = { ...S.counters }; return P;
}
