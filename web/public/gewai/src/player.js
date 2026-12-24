// 玩家模式：新手六步、好感與收服、隨行夥伴、借招、迷霧、存檔。世界規則在 world.js，這裡只聽事件、給目標。
import { CELL } from "./cells.js";
import { Fog } from "./fog.js";
import { applyStatus } from "./effects.js";
import { sprite } from "./sprites.js";
import { h } from "./ui.js";
import { clean, fresh, load, STEPS, write } from "./save.js";
import { clamp } from "./rng.js";

const LEVEL = b => b >= 100 ? "夥伴" : b >= 70 ? "信任" : b >= 30 ? "好奇" : "陌生";
// 目前真的能用的招。其他格靈的招式之後才開放
const SKILLS = {
  mochi: { name: "黏一下", cool: 8, rage: 30, run(P, e) { const o = P.W.near(e, x => x.sp.kind !== "object" && !x.mate, 200); if (!o) return "附近沒有可以黏的對象"; applyStatus(P.W, o, "sticky", 6); P.W.fx("star", o.x, o.y, 4); return `${o.sp.name}被黏住了`; } },
  touchgrass: { name: "去碰草", cool: 8, rage: 30, run(P, e) { const W = P.W, C = W.cells, id = W.db.matId, cx = e.x / CELL | 0; for (let i = -14; i <= 14; i++) for (let j = -6; j < 14; j++) { const y = ((e.y + e.hh) / CELL | 0) + j, c = C.get(cx + i, y); if ([id.soil, id.sand, id.ash].includes(c) && C.get(cx + i, y - 1) === 0) C.set(cx + i, y, id.grass); } for (const o of W.around(e, 170)) if (o.sp.kind !== "object") { applyStatus(W, o, "zen", 8); o.mood = clamp(o.mood + 10, 0, 100); } W.fx("leaf", e.x, e.y, 8); return "草長出來了，大家都冷靜了一點"; } },
};

export function makePlayer(app) {
  const { db, uni, ui, R } = app, S = load(db), P = { S, SKILLS, fogs: {}, hint: null, get W() { return app.W; }, get on() { return S.mode === "player"; } };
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
    const W = P.W; W.lead = null; if (!P.on) return;
    for (const w of Object.values(uni.worlds)) for (const e of w.ents.slice()) if (e.own) w.remove(e);
    if (first && W.dim.id === "ingrid") { W.clock = S.clock; app.lookAt(campX(), campY() - 40, innerWidth < 760 ? 2 : 3); }
    const cx = app.cam.x + innerWidth / R.zoom / 2, cy = app.cam.y + innerHeight / R.zoom / 2; P.fog().reveal(cx, cy, 300); if (W.cells.camp) P.fog().reveal(campX(), campY() - 40, 420);
    for (const o of S.owned) if (o.party || (W.dim.id === "ingrid")) bring(o, o.party ? cx : campX() + (Math.random() - 0.5) * 200, o.party ? cy : campY() - 30);
    if (!S.dims.includes(W.dim.id)) { S.dims.push(W.dim.id); dirty = true; } if (first && !done()) stage(); hud();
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
  function warm(e, n, quiet) {
    if (!P.on || e.own || e.boss || e.sp.kind === "object" || e.dead) return; const old = e.bond ?? 0, luck = P.W.sky === "meteor" ? 2 : 1; e.bond = clamp(old + (n > 0 ? n * luck : n), 0, 100); if (n > 0 && !quiet) P.W.fx("heart", e.x, e.y - e.hh, n > 20 ? 5 : 1);
    if (step() === 3 || (step() === 4 && e.sp.id !== "touchgrass") || step() === 1) e.bond = Math.min(e.bond, 95); if (LEVEL(old) !== LEVEL(e.bond) && e.bond < 100 && n > 0) say(`${e.sp.name}對你的感覺：${LEVEL(e.bond)}`); if (e.bond >= 100) tame(e);
  }
  function tame(e, quiet) {
    if (e.own || S.owned.length >= 60) return null; const o = { n: S.next++, id: e.sp.id, name: "", hue: e.hue, shiny: !!e.shiny, party: near().length < 3, hunger: e.hunger, energy: e.energy, mood: e.mood }; S.owned.push(o); e.own = o.n; e.bond = 100; e.keep = true; order(); dirty = true; if (!quiet) ui.stamp("收服成功", o.party ? `${e.sp.name}決定跟你走` : `${e.sp.name}先住進營地`); P.W.sound("chime", e.x, e.y); P.W.fx("heart", e.x, e.y, 12); P.W.say(e, e.sp.lines.happy);
    if (e.sp.id === "touchgrass" && !S.mats.includes("grass")) { S.mats.push("grass"); ui.setMats(S.mats); say("碰草羊教你種草：左邊多了「畫」"); } hud(); if ((step() === 2 && e.sp.id === "mochi") || (step() === 4 && e.sp.id === "touchgrass")) next(); return o;
  }
  P.tame = e => tame(e); P.warm = warm;
  P.toggle = n => { const o = S.owned.find(q => q.n === n); if (!o) return; if (!o.party && near().length >= 3) { say("隊伍滿了，最多帶三位"); return; } o.party = !o.party; order(); dirty = true; hud(); };
  P.level = e => e.own ? "夥伴" : LEVEL(e.bond ?? 0);

  // ---- 世界發生的事 ----
  P.event = v => {
    if (!P.on) return; const e = v.e;
    if (v.type === "pet") { if (e.boss) { if ((e.petT ?? 0) < clock) { e.petT = clock + 1.5; calmBoss(4, "拍拍牠"); } return; } if (step() === 1 && e.sp.id === "mochi") { warm(e, 20); next(); return; } if (step() === 4 && e === P.goat && seen3 >= 3) { warm(e, 100); return; } if ((e.petT ?? -9) < clock) { e.petT = clock + 4; warm(e, 10); } }
    if (v.type === "fed" && !e.own) { const hand = P.W.cursor && Math.hypot(P.W.cursor.x - e.x, P.W.cursor.y - e.y) < 60; warm(e, hand ? (step() === 2 && e.sp.id === "mochi" ? 100 : 40) : 6, !hand); }
    if (v.type === "meet" && v.layer === "pair" && !P.fogged(v.a.x, v.a.y)) for (const q of [v.a, v.b]) warm(q, step() === 2 && v.key === "pair:mochi+campfire" ? 100 : 40);
    if (v.type === "thrown" && v.v > 420) { if (!e.own) warm(e, -8); P.W.fx("sweat", e.x, e.y - e.hh, 2); }
  };
  P.fogged = (x, y) => P.on && !P.fog().at(x, y);

  // ---- 新手便條 ----
  const TASK = { 1: ["點一下糰糰，摸摸牠", "營火快熄了，先去摸摸旁邊發呆的小傢伙吧。"], 2: ["把果子拖到糰糰身上", "牠喜歡雪、甜的東西和暖呼呼的地方。樹上的果子也可以直接摘。"], 3: ["滾輪往下拉遠，找到碰草羊並點牠", "手機用兩指捏合，或按「－」。"], 4: ["點著碰草羊，陪牠 3 秒再摸摸牠", "別急，牠喜歡慢慢來的人。"], 5: ["餵飽糰糰和碰草羊", "摘樹上的果子，拖到牠們身上。"], 6: ["用隊伍的招式，讓暴走的爆肝龍冷靜", "按下面夥伴旁邊的招式，牠靠近時也可以拍拍牠。"] };
  function next() { if (done()) return; const s = S.step; S.step = s >= STEPS ? "done" : s + 1; seen3 = 0; wide = false; dirty = true; P.W.sound("coin", P.W.view.x + 200, P.W.view.y + 100);
    if (S.step === 5) for (const o of S.owned) { const e = mate(o); if (e && ["mochi", "touchgrass"].includes(o.id)) e.hunger = Math.min(e.hunger, 40); }
    if (done()) { ui.stamp("見習格主畢業", "霧散開了一點，帶著夥伴往外走吧"); P.W.sound("ding", P.W.view.x + 200, P.W.view.y + 100); S.counters["功德"] = uni.counters["功德"] = (uni.counters["功德"] ?? 0) + 10; } stage(); hud(); P.save(); }
  P.jump = n => { if (n !== "done" && !(n >= 1 && n <= STEPS)) return false; if (P.W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - 40, innerWidth < 760 ? 2 : 3); if (boss && !boss.dead) P.W.remove(boss); boss = P.boss = null; const need = n === "done" || n > 4 ? ["mochi", "touchgrass"] : n > 2 ? ["mochi"] : []; for (const k of ["mochi", "touchgrass"]) if (!need.includes(k)) { for (const o of S.owned.filter(o => o.id === k)) { const e = mate(o); if (e) P.W.remove(e); } S.owned = S.owned.filter(o => o.id !== k); } S.step = 0; for (const k of need) if (!has(k)) { const p = P.W.free(db.species[k], campX() + 40, campY() - 30), e = P.W.spawn(k, p.x, p.y); if (e) tame(e, true); } S.step = n; seen3 = 0; wide = false; if (n === 5) for (const o of S.owned) { const e = mate(o); if (e) e.hunger = 35; } stage(); hud(); P.save(); return true; };
  P.setMode = m => { S.mode = m; ui.setMode(m); ui.setMats(m === "player" ? S.mats : null); if (m === "player") P.enter(false); else { P.W.lead = null; for (const e of P.W.ents) if (e.own) e.mate = 0; } hud(); P.save(); };

  // ---- 便條和隊伍列 ----
  const note = h("aside", { id: "note", hidden: true, "aria-live": "polite" }), party = h("div", { id: "party", hidden: true, role: "group", "aria-label": "隨行夥伴" }); document.body.append(note, party); const cools = {};
  function hud() {
    note.hidden = !P.on || done(); party.hidden = !P.on || !S.owned.length; document.body.classList.toggle("noted", !note.hidden); if (!note.hidden) { const [a, b] = TASK[S.step] ?? ["", ""]; note.replaceChildren(h("b", {}, a), h("p", {}, b), h("footer", {}, h("span", {}, `第 ${S.step} 件事，共 ${STEPS} 件`), h("button", { type: "button", id: "skip", onclick: () => P.jump("done") }, "跳過教學"))); }
    party.replaceChildren(...[0, 1, 2].map(i => { const o = near()[i]; if (!o) return h("div", { class: "slot empty" }, h("span", {}, "空位")); const sp = db.species[o.id], sk = SKILLS[o.id], s = sprite(sp, 0, o.hue), c = document.createElement("canvas"); c.width = s.width; c.height = s.height; c.getContext("2d").drawImage(s, 0, 0); c.className = "px"; return h("div", { class: "slot" }, h("button", { type: "button", class: "who", "aria-label": `看看${sp.name}`, onclick: () => { const e = mate(o); if (e) app.pick(e); } }, c, h("i", { "data-n": String(o.n) })), sk ? h("button", { type: "button", class: "skill", id: `skill-${o.id}`, "data-n": String(o.n), onclick: () => P.cast(o.n) }, sk.name) : null); }));
    for (const i of party.querySelectorAll("[data-n]")) i.dataset.n = i.getAttribute("data-n") ?? i.dataset.n;
  }
  P.hud = hud;
  P.cast = n => { const o = S.owned.find(q => q.n === n), e = o && mate(o), sk = o && SKILLS[o.id]; if (!e || !sk) return false; if ((cools[n] ?? 0) > clock) return false; if (e.asleep) e.asleep = false; const t = sk.run(P, e); cools[n] = P.free ? 0 : clock + sk.cool; e.squash = 0.35; P.W.voice(e); say(t); if (boss && !boss.dead && Math.hypot(boss.x - e.x, boss.y - e.y) < 420) calmBoss(sk.rage, `${e.sp.name}用了「${sk.name}」`); return true; };

  // ---- 飛船 ----
  P.ship = () => { const W = P.W, K = W.cells.camp; return K ? { x: K.x * CELL, y: K.y * CELL - 46, w: 44, h: 92 } : null; };
  P.shipCard = () => { const n = S.parts.length, D = [["往左", "雪山上面的雲海", "飛船翼"], ["往右", "燈最亮的地方再過去", "導航核心"], ["往下", "直井一路到底的水聲", "推進燃料"], ["往上", "雲島最高的那一座", "星星羅盤"]]; ui.sheet("跨格飛船", [h("p", {}, `修復進度 ${n}/4。摔下來的時候，零件掉到四個方向去了。`), h("dl", {}, D.map(([a, b, c]) => [h("dt", {}, a), h("dd", {}, `${b}，可能有${c}`)])), h("p", { class: "note" }, "帶著夥伴往外走，先把路認熟。每個方向都有一位守著零件的大傢伙，還沒睡醒。")]); };

  // ---- 每一格 ----
  P.tick = dt => {
    if (!P.on) return; clock += dt; const W = P.W, V = W.view, cx = V.x + V.w / 2, cy = V.y + V.h / 2, group = near().map(mate).filter(Boolean);
    if (group.length) W.lead = { x: cx, y: clamp(cy + V.h * 0.12, 20, W.ph - 20) }; else W.lead = null;
    if (done() && group.length) { const n = P.fog().reveal(cx, cy, 200); if (n) dirty = true; }
    const s = step(), T = { 1: () => P.star, 2: () => W.ents.find(e => e.sp.id === "fruit" && !e.held) ?? P.star, 3: () => P.goat, 4: () => P.goat, 5: () => group.find(e => ["mochi", "touchgrass"].includes(e.sp.id) && e.hunger < 70), 6: () => boss }[s]; P.hint = T?.() ?? null; if (P.hint?.dead) P.hint = null;
    if (s === 3) { if (app.aim < (innerWidth < 760 ? 1.85 : 2.6)) wide = true; if (wide && app.picked === P.goat && P.goat) next(); }
    else if (s === 4 && P.goat) { if (app.picked === P.goat && !P.goat.held) { const o = seen3; seen3 += dt; if (o < 3 && seen3 >= 3) { W.fx("heart", P.goat.x, P.goat.y - P.goat.hh, 3); say("牠看著你，好像可以摸了"); } } }
    else if (s === 5) { const L = S.owned.filter(o => ["mochi", "touchgrass"].includes(o.id)).map(mate).filter(Boolean); if (L.length >= 2 && L.every(e => e.hunger >= 70)) next(); }
    if (boss?.dead) boss = P.boss = null;
    if (boss) { if (boss.st.wet || boss.st.zen) boss.rage = Math.max(1, boss.rage - dt); if (Math.random() < dt * 0.5) W.cells.scatter((boss.x + boss.face * boss.hw) / CELL | 0, boss.y / CELL | 0, db.matId.smoke, 4, 3); }
    if ((stageAt += dt) > 2) { stageAt = 0; if (!done()) stage(); for (const o of S.owned) if (!mate(o) && (o.party || W.dim.id === "ingrid")) bring(o, o.party ? cx : campX(), o.party ? cy : campY() - 30); if (dirty) { dirty = false; P.save(); } }
    if ((P.auto = (P.auto ?? 0) + dt) > 10) { P.auto = 0; P.save(); }
    for (const b of party.querySelectorAll(".skill")) { const c = (cools[b.dataset.n] ?? 0) - clock; b.disabled = c > 0; } for (const i of party.querySelectorAll(".who i")) { const e = mate({ n: +i.dataset.n }); if (e) i.style.setProperty("--v", (e.hunger + e.energy + e.mood) / 3); }
  };
  uni.dex = new Set([...S.dex]); uni.rules = new Set(S.rules); uni.counters = { ...S.counters }; return P;
}
