// 玩家模式：新手三步、抓、隨行夥伴、招式、目標、迷霧、存檔。世界規則在 world.js，這裡只聽事件、給目標。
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
import { makeCatch } from "./catch.js";

const STAR = xp => xp >= 40 ? 3 : xp >= 12 ? 2 : 1;

export function makePlayer(app) {
  const { db, uni, ui, R } = app, S = load(db), P = { S, fogs: {}, hint: null, get W() { return app.W; }, get on() { return S.mode === "player"; } };
  let clock = 0, dirty = false, stageAt = 0;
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
    const W = P.W; W.lead = null; W.social = P.on; P.catch.reset(); if (!P.on) return;
    for (const w of Object.values(uni.worlds)) for (const e of w.ents.slice()) if (e.own || e.sp.keeper) w.remove(e);
    if (first && W.dim.id === "ingrid") { W.clock = S.clock; app.lookAt(campX(), campY() - innerHeight / app.auto() * 0.2, app.auto()); }
    const cx = app.cam.x + innerWidth / R.zoom / 2, cy = app.cam.y + innerHeight / R.zoom / 2; P.fog().reveal(cx, cy, 300); if (W.cells.camp) P.fog().reveal(campX(), campY() - 40, 420);
    for (const o of S.owned) if (o.party || (W.dim.id === "ingrid")) bring(o, o.party ? cx : campX() + (Math.random() - 0.5) * 200, o.party ? cy : campY() - 30);
    if (!S.dims.includes(W.dim.id)) { S.dims.push(W.dim.id); dirty = true; } if (first && !done()) stage(); hud(); P.fixShip(); P.fights.wake();
  };
  function bring(o, x, y) { const sp = db.species[o.id], p = P.W.free(sp, x, y), e = P.W.spawn(sp, p.x, p.y); if (!e) return null; Object.assign(e, { own: o.n, hue: o.hue, shiny: o.shiny, hunger: o.hunger, energy: o.energy, mood: o.mood, age: 99, bond: 100 }); order(); return e; }
  function order() { let k = 0; for (const o of S.owned) { const e = mate(o); if (e) { e.mate = o.party ? ++k : 0; e.homeX = campX(); if (!e.mate) e.mate = 0; } } }
  // 新手舞台：缺什麼補什麼，重新整理也接得回來。第三步的爆肝龍由 boss.js 放
  function stage() {
    const W = P.W, s = step(); if (W.dim.id !== "ingrid" || s > 2) return; const id = s === 1 ? "mochi" : "touchgrass", dx = s === 1 ? 64 : 190, x = campX(), old = s === 1 ? P.star : P.goat;
    let e = old && !old.dead && !old.own && Math.abs(old.x - x) < 460 ? old : W.ents.filter(o => o.sp.id === id && !o.own && Math.abs(o.x - x) < dx + 110).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; if (!e) { const p = W.free(db.species[id], x + dx, campY() - 20); e = W.spawn(id, p.x, p.y); if (!e) return; e.age = 60; } e.homeX = x + dx; e.hunger = Math.max(e.hunger, 60); if (s === 1) P.star = e; else P.goat = e;
  }
  P.easy = e => (step() === 1 && e.sp.id === "mochi") || (step() === 2 && e.sp.id === "touchgrass"); // 教學的兩隻一定抓得到
  P.spawnBoss = () => { S.step = 3; hud(); return P.fights.wake(); };
  P.graduate = () => { if (step() !== 3) return; S.step = "done"; for (const id of new Set(S.owned.map(o => o.id))) learn(db.species[id]); ui.stamp("出發！", "帶著夥伴去把飛船零件要回來"); S.counters["功德"] = uni.counters["功德"] = (uni.counters["功德"] ?? 0) + 10; P.fights.wake(); hud(); P.save(); };

  // ---- 好感與收服 ----
  // 抓不需要好感，但好感越高越好抓。把牠的小心事（tame）全部做到，牠會自己跟你走
  const size = t => t.count ?? t.sec ?? 1, full = (e, i) => (e.steps?.[i] ?? 0) >= size(e.sp.tame[i]);
  function warm(e, n, quiet, force) {
    if (!P.on || e.own || e.boss || e.sp.kind === "object" || e.dead) return; const old = e.bond ?? 0, luck = P.W.sky === "meteor" ? 2 : 1, L = e.sp.tame, share = L ? L.filter((_, i) => full(e, i)).length / L.length : 0, top = force ? 100 : L ? (share >= 1 ? 100 : 90) : 100;
    e.bond = clamp(old + (n > 0 ? n * luck : n), 0, Math.max(top, Math.min(old, 95))); if (share >= 1) e.bond = 100; if (n > 0 && !quiet) { P.W.fx("heart", e.x, e.y - e.hh, n > 20 ? 5 : 1); P.W.emit({ type: "glad", e }); }
    if (Math.floor(old / 35) < Math.floor(e.bond / 35) && e.bond < 100) P.W.say(e, e.sp.lines.warm); if (e.bond >= 100) tame(e);
  }
  function prog(e, type, n, ok = () => true) { // 收服步驟往前走
    const L = e.sp.tame; if (!P.on || !L || e.own || e.boss || e.dead || P.fogged(e.x, e.y)) return false; let hit = false; e.steps ??= L.map(() => 0);
    L.forEach((t, i) => { if (t.type !== type || full(e, i) || !ok(t)) return; if (t.when && !t.when.every(c => test(P.W, e, c))) return; e.steps[i] = Math.min(size(t), e.steps[i] + n); hit = true; if (full(e, i)) { say(`${e.sp.name}：${t.label}，做到了`); P.W.sound("coin", e.x, e.y, 0.6); warm(e, 100 / L.length); } }); return hit;
  }
  P.todo = e => e.own || e.boss || e.sp.kind === "object" ? [] : (e.sp.tame ?? []).map((t, i) => { const n = e.steps?.[i] ?? 0, m = size(t); return [t.label, n >= m, n > 0 && n < m ? `${Math.floor(n)}/${m}` : ""]; });
  function learn(sp) { const L = (sp.teach ?? []).filter(m => !S.mats.includes(m)); if (!L.length) return; S.mats.push(...L); ui.setMats(S.mats); say(`${sp.name}教你用「${L.map(m => db.mats[db.matId[m]].name).join("、")}」：在左邊的「畫」`); }
  function tame(e, quiet) {
    if (e.own || S.owned.length >= 60) return null; const o = { n: S.next++, id: e.sp.id, name: "", hue: e.hue, shiny: !!e.shiny, party: near().length < 3, xp: 0, made: 0, hunger: e.hunger, energy: e.energy, mood: e.mood }; S.owned.push(o); e.own = o.n; e.bond = 100; e.keep = true; order(); dirty = true; if (!quiet) ui.stamp(`抓到${e.sp.name}`, o.party ? "牠跟著你走了" : "隊伍滿了，牠先住進營地"); P.W.sound("chime", e.x, e.y); P.W.fx("heart", e.x, e.y, 12); e.sayT = 0; P.W.say(e, e.sp.lines.buddy ?? e.sp.lines.happy);
    if (step() === "done") learn(e.sp); hud(); return o;
  }
  P.tame = e => tame(e); P.warm = warm; P.prog = prog;
  P.toggle = n => { const o = S.owned.find(q => q.n === n); if (!o) return; if (!o.party && near().length >= 3) { say("隊伍滿了，最多帶三位"); return; } o.party = !o.party; order(); dirty = true; hud(); };
  P.level = e => e.own ? `夥伴${"★".repeat(STAR(S.owned.find(o => o.n === e.own)?.xp ?? 0))}` : `抓到機率 ${Math.round(P.catch.chance(e) * 100)}%`;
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
    if (v.type === "pet") { if (e.boss) return; P.fights.cheer(e); if (e.own) { if (often(e, "p", 30)) grow(S.owned.find(o => o.n === e.own), 1); return; } if (often(e, "s", 0.4)) prog(e, "pet", 1); if (often(e, "p", 4)) warm(e, 10); }
    if (v.type === "fed" || v.type === "bite") { const food = v.food ? db.species[v.food] : null, cell = food?.asCell ?? (v.m !== undefined ? db.mats[v.m].id : null), hand = food && P.W.cursor && Math.hypot(P.W.cursor.x - e.x, P.W.cursor.y - e.y) < 60; if (e.own) { if (hand && often(e, "f", 10)) grow(S.owned.find(o => o.n === e.own), 2); return; } if (e.sp.kind === "object") return; prog(e, "feed", 1, t => t.target === "any" || (food && matches(t.target, food, e.sp)) || t.target === `cell:${cell}`); if (food) warm(e, hand ? 40 : 6, !hand); }
    if (v.type === "meet" && !P.fogged(v.a.x, v.a.y)) for (const [q, o] of [[v.a, v.b], [v.b, v.a]]) {
      prog(q, "react", 1, t => t.key === v.key); if (q.sp.kind === "object") continue;
      if (v.first && q.own) grow(S.owned.find(k => k.n === q.own), 3); const like = q.sp.likes?.some(s => !s.startsWith("cell:") && matches(s, o.sp, q.sp)), hate = q.sp.dislikes?.some(s => matches(s, o.sp, q.sp)); if (like && often(q, "l", 20)) warm(q, 8); if (hate && often(q, "h", 20)) { if (!q.own) warm(q, -8); P.W.fx("sweat", q.x, q.y - q.hh, 1); q.mood = clamp(q.mood - 8, 0, 100); }
    }
    if (v.type === "delivered") prog(e, "deliver", 1);
    if (v.type === "thrown" && v.v > 420) { if (!e.own) warm(e, -8); P.W.fx("sweat", e.x, e.y - e.hh, 2); }
  };
  P.fogged = (x, y) => P.on && !P.fog().at(x, y);

  // ---- 新手便條 ----
  const TASK = { 1: ["點糰糰，丟格子抓牠", "飛船壞了，四個零件被大傢伙撿走。先找幾個幫手吧。"], 2: ["再抓一隻：碰草羊", "按住不放，等圈圈變小再放開，會更好抓。"], 3: ["爆肝龍暴走了，走過去", "夥伴會自己打。等牠累了，再點牠丟格子。"] };
  function next() { if (done()) return; S.step++; dirty = true; P.W.sound("coin", P.W.view.x + 200, P.W.view.y + 100); stage(); if (S.step === 3) P.fights.wake(); hud(); P.save(); }
  P.jump = n => { if (n !== "done" && !(n >= 1 && n <= STEPS)) return false; if (P.W.dim.id !== "ingrid") app.travel("ingrid"); P.goHome(); const need = n === "done" || n > 2 ? ["mochi", "touchgrass"] : n > 1 ? ["mochi"] : []; for (const k of ["mochi", "touchgrass"]) if (!need.includes(k)) { for (const o of S.owned.filter(o => o.id === k)) { const e = mate(o); if (e) P.W.remove(e); } S.owned = S.owned.filter(o => o.id !== k); } for (const k of need) if (!has(k)) { const p = P.W.free(db.species[k], campX() + 40, campY() - 30), e = P.W.spawn(k, p.x, p.y); if (e) tame(e, true); } S.step = n; if (n === "done") for (const k of need) learn(db.species[k]); stage(); hud(); P.fights.wake(); P.save(); return true; };
  P.setMode = m => { S.mode = m; ui.setMode(m); ui.setMats(m === "player" ? S.mats : null); P.W.social = m === "player"; if (m === "player") P.enter(false); else { P.fights.leave(true); for (const e of P.W.ents.slice()) if (e.sp.boss || e.boss) P.W.remove(e); P.W.lead = null; P.catch.reset(); for (const e of P.W.ents) if (e.own) e.mate = 0; } hud(); P.save(); };

  // ---- 便條和隊伍列 ----
  const note = h("aside", { id: "note", hidden: true, "aria-live": "polite" }), party = h("div", { id: "party", hidden: true, role: "group", "aria-label": "隨行夥伴" }), goal = h("button", { type: "button", id: "goal", hidden: true, onclick: () => { const d = P.fights.next(); if (d && P.W.dim.id !== d.dim && S.dims.includes(d.dim)) P.go(d); else P.shipCard(); } }); document.body.append(note, party, goal); const cools = {};
  function hud() {
    note.hidden = !P.on || done(); party.hidden = !P.on || !S.owned.length; goal.hidden = !P.on || !done(); document.body.classList.toggle("goaled", !goal.hidden); aimGoal(); document.body.classList.toggle("noted", !note.hidden); if (!note.hidden) { const [a, b] = TASK[S.step] ?? ["", ""]; note.replaceChildren(h("b", {}, a), h("p", {}, b), h("footer", {}, h("span", {}, `第 ${S.step} 件事，共 ${STEPS} 件`), h("button", { type: "button", id: "skip", onclick: () => P.jump("done") }, "跳過教學"))); }
    party.replaceChildren(...[0, 1, 2].map(i => { const o = near()[i]; if (!o) return h("div", { class: "slot empty" }, h("span", {}, "空位")); const sp = db.species[o.id], sk = sp.skill?.cool ? sp.skill : null, c = face(sp, o.hue); c.style.width = ""; return h("div", { class: "slot" }, h("button", { type: "button", class: "who", "aria-label": `看看${sp.name}`, onclick: () => { const e = mate(o); if (e) app.pick(e); } }, c, h("i", { "data-n": String(o.n) })), sk ? h("button", { type: "button", class: "skill", id: `skill-${o.id}`, "data-n": String(o.n), onclick: () => P.cast(o.n) }, sk.name) : null); }), h("button", { type: "button", id: "bag", "aria-label": "背包", onclick: () => P.bagCard() }, `包 ${S.bag.length}`));
    for (const i of party.querySelectorAll("[data-n]")) i.dataset.n = i.getAttribute("data-n") ?? i.dataset.n;
  }
  P.hud = hud;
  // 畫面上永遠有一行：現在要去哪、往哪邊、多遠
  function aimGoal() {
    if (goal.hidden) return; const d = P.fights.next(), W = P.W, n = `修飛船 ${S.parts.length}/${P.fights.list.length}`; let t; if (!d) t = S.flown ? `圖鑑 ${uni.dex.size}/${Object.keys(db.species).length}，慢慢逛` : W.dim.id === "ingrid" ? "零件到齊了，點飛船升空！" : "零件到齊了，回營地升空！";
    else if (W.dim.id !== d.dim) t = `下一個：${d.name}，點我去${db.dims[d.dim].name}`; else { const dx = P.fights.den(d) * CELL - W.view.x - W.view.w / 2, far = Math.round(Math.abs(dx) / 40); t = far < 5 ? `${d.name}就在這裡` : `${dx < 0 ? "← " : ""}往${dx < 0 ? "左" : "右"} ${far} 步：${d.name}${dx > 0 ? " →" : ""}`; } if (goal.key !== n + t) { goal.key = n + t; goal.replaceChildren(h("b", {}, n), h("span", {}, t)); }
  }
  // 借招：招式全寫在資料的 skill，這裡只負責照著做
  P.cast = n => {
    const o = S.owned.find(q => q.n === n), e = o && mate(o), k = o && db.species[o.id].skill; if (!e || !k?.cool || (cools[n] ?? 0) > clock) return false; const no = P.fights.block(e); if (no) { say(`${o.name || e.sp.name}${no}`); return false; } if (e.cap) return false; const W = P.W, foe = P.fights.on && P.fights.f.e; e.asleep = e.tired = false; const pool = W.around(e, k.radius ?? 200).filter(q => q.sp.kind !== "object" && !q.sp.boss); if (foe && Math.hypot(foe.x - e.x, foe.y - e.y) < 460) pool.push(foe); const T = k.to === "party" ? near().map(mate).filter(Boolean) : k.to === "others" ? pool.filter(q => !q.mate) : k.to === "one" ? pool.filter(q => !q.mate).sort((a, b) => !!b.boss - !!a.boss || Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y)).slice(0, 1) : [e];
    if (k.to === "one" && !T.length) { say("附近沒有對象"); return false; }
    if (k.to === "one") { const q = T[0]; run(W, k.effects.map(f => ({ ...f, to: f.to ?? "b" })), e, q); } else for (const q of T) run(W, k.effects, q);
    if (k.turn) { const C = W.cells, id = W.db.matId, from = new Set(k.turn.from.map(c => id[c])), cx = e.x / CELL | 0, y0 = (e.y + e.hh) / CELL | 0; for (let i = -14; i <= 14; i++) for (let j = -6; j < 14; j++) if (from.has(C.get(cx + i, y0 + j)) && C.get(cx + i, y0 + j - 1) === 0) C.set(cx + i, y0 + j, id[k.turn.to]); }
    if (k.reveal && done()) { P.fog().reveal(e.x, e.y, k.reveal); dirty = true; } if (k.gift) { const p = W.free(db.species[k.gift], e.x + e.face * 24, e.y - 14); W.spawn(k.gift, p.x, p.y); } if (k.rush) for (const q of S.owned) if (!q.party) q.t = (q.t ?? 0) + k.rush; if (k.recharge) for (const q in cools) if (+q !== n) cools[q] = 0;
    cools[n] = P.free ? 0 : clock + k.cool * [1, 1, 0.8, 0.6][STAR(o.xp)]; e.squash = 0.35; W.voice(e); W.fx("star", e.x, e.y - e.hh, 3); if (often(e, "k", 15)) grow(o, 1); if (foe) R.pop(e.x, e.y - e.hh - 8, k.name, "#fff4d0", 1); else say(`${o.name || e.sp.name}：${k.name}`);
    P.fights.cast(e, o, k); if (k.home && !foe) { if (W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - 40); } return true;
  };

  // ---- 飛船 ----
  P.ship = () => { const W = P.W, K = W.cells.camp; return K ? { x: K.x * CELL, y: K.y * CELL - 46, w: 44, h: 92 } : null; };
  // 拿到的零件直接畫上船：每個零件管飛船圖裡的一塊
  P.fixShip = () => { const W = P.W, C = W.cells, K = C.camp, A = db.stamps.stamps.shipfixed.rows; if (!K) return; const x0 = K.x - (A[0].length >> 1), y0 = C.surf[K.x] - A.length; for (const id of S.parts) { const [a, b, c, d] = db.bosses[id].part.box; for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) { const m = db.matId[db.stamps.legend[A[j][i]]], q = (y0 + j) * C.w + x0 + i; if (!db.M.block[C.m[q]]) C.bg[q] = m ? m | 128 : 0; } } };
  P.goHome = () => { if (P.W.dim.id !== "ingrid") app.travel("ingrid"); app.lookAt(campX(), campY() - innerHeight / app.auto() * 0.2); };
  P.go = d => { ui.open(null); P.track = d.id; if (P.W.dim.id !== d.dim) app.travel(d.dim); say(`跟著箭頭走，牠在${db.dims[d.dim].name}的${db.dims[d.dim].biomes.find(b => b.id === d.biome).name}`); };
  P.shipCard = () => {
    const L = P.fights.list, n = S.parts.length, full = n >= L.length, row = d => { const got = S.parts.includes(d.id), open = S.dims.includes(d.dim); return h("li", { class: got ? "ok" : open ? "" : "far" }, h("b", {}, got || open ? d.part.name : "還不知道是什麼"), h("span", {}, got ? d.part.text : open ? d.clue : "前一位安靜下來，路才會通"), !got && open && done() ? h("button", { type: "button", onclick: () => P.go(d) }, "跟著指針走") : null); };
    ui.sheet("跨格飛船", [h("p", {}, `修復進度 ${n}/${L.length}。${full ? (S.flown ? "它飛過一次了，還想再飛。" : "它準備好了，就等你說一聲。") : "摔下來的時候，零件被四個大傢伙撿走了。牠們不壞，只是各有各的過不去。"}`), full ? h("button", { type: "button", class: "go", id: "liftoff", onclick: () => P.launch() }, S.flown ? "再飛一次" : "點火升空") : null, h("ul", { class: "parts" }, L.map(row)), full ? null : h("p", { class: "note" }, "走近牠就會開打，夥伴會自己上。打累了，丟格子抓牠。")]);
  };
  P.launch = async () => { if (S.parts.length < P.fights.list.length || P.show) return null; ui.open(null); app.pick(null); P.save(); P.show = true; const { playLaunch } = await import("./launch.js"); const crew = [...near(), ...S.owned.filter(o => !o.party)].map(o => ({ id: o.id, hue: o.hue })); return P.show = playLaunch(app, crew, `帶著 ${S.owned.length} 位夥伴，見過 ${uni.dex.size} 種旅伴，發現 ${ui.foundCount()} 種反應。`, () => { P.show = null; S.flown++; P.goHome(); if (S.flown === 1) ui.stamp("衝出格子", "飛船隨時可以再飛一次"); P.save(); }); };

  // ---- 每一格 ----
  P.tick = dt => {
    if (!P.on) return; clock += dt; const W = P.W, V = W.view, cx = V.x + V.w / 2, cy = V.y + V.h / 2, group = near().map(mate).filter(Boolean); W.lead0 = { x: cx, y: cy };
    if (group.length) W.lead = { x: cx, y: clamp(cy + V.h * 0.12, 20, W.ph - 20) }; else W.lead = null;
    if (done() && group.length) { const n = P.fog().reveal(cx, cy, 200); if (n) { dirty = true; P.newland = (P.newland ?? 0) + n; } if (P.newland > 40 && (P.tripT ?? 0) < clock) { P.newland = 0; P.tripT = clock + 22; const [a, b] = group.filter(e => !e.asleep).sort(() => Math.random() - 0.5); if (a) { a.sayT = 0; W.say(a, a.sp.lines.trip); } if (b) setTimeout(() => { if (!b.dead) { b.sayT = 0; P.W.say(b, b.sp.lines[Math.random() < 0.5 ? "trip" : "buddy"]); } }, 2200); } }
    const s = step(); P.hint = s === 1 ? P.star : s === 2 ? P.goat : s === 3 && !P.fights.on ? P.fights.f?.e : null; if (P.fights.tired) P.hint = P.fights.f.e; if (P.hint?.dead || P.hint?.cap) P.hint = null; if (s === 1 && has("mochi")) next(); else if (s === 2 && has("touchgrass")) next();
    // 正在看的、跟拍的、故意不看的
    const pk = app.picked; if (pk && !pk.dead && !pk.held) { if (app.follow === pk) prog(pk, "follow", dt); prog(pk, "watch", dt); }
    if ((P.slow = (P.slow ?? 0) + dt) > 0.5) { const q = P.slow; P.slow = 0; W.social = true;
      aimGoal(); for (const e of W.ents) { if (e.sp.kind === "object" || e.boss || e.x < V.x || e.x > V.x + V.w || e.y < V.y || e.y > V.y + V.h) continue; if (!e.own) { prog(e, "when", q); if (e !== pk && !(W.cursor && Math.hypot(W.cursor.x - e.x, W.cursor.y - e.y) < 70)) prog(e, "ignore", q); } if (fits(e, e.sp.dislikes) && often(e, "d", 12)) warm(e, -4); }
      // 留在營地的會帶東西回來，最多先放三份
      for (const o of S.owned) { const p = db.species[o.id].produce; if (o.party || !p || o.hunger < 20) continue; o.t = (o.t ?? 0) + q; if (o.t >= p.every) { o.t = 0; if (o.made < 3) { o.made++; dirty = true; } } const e = o.made && W.dim.id === "ingrid" && mate(o); if (e && !e.asleep && e.x > V.x - 100 && e.x < V.x + V.w + 100) { o.made--; if (p.count) W.count(p.count, p.n ?? 1); else if (p.id) { if (W.countOf(p.id) < 14) { const f = W.free(db.species[p.id], e.x, e.y - 12), k = W.spawn(p.id, f.x, f.y); if (k) k.keep = true; } } else W.cells.scatter(e.x / CELL | 0, (e.y - e.hh) / CELL | 0, db.matId[p.cell], p.n ?? 4, 3); W.fx("star", e.x, e.y - e.hh, 3); W.sound("pop", e.x, e.y); say(`${o.name || e.sp.name}帶了${p.count ?? (p.id ? db.species[p.id].name : db.mats[db.matId[p.cell]].name)}回來`); } }
    }
    P.fights.tick(dt); const T0 = P.fights.f; if (P.track && T0?.d.id === P.track && !T0.on && !P.hint) P.hint = T0.e; if (P.track && T0?.on) P.track = null;
    P.catch.tick(dt, app.hover?.());
    if ((stageAt += dt) > 2) { stageAt = 0; if (!done()) stage(); for (const o of S.owned) if (!mate(o) && (o.party || W.dim.id === "ingrid")) bring(o, o.party ? cx : campX(), o.party ? cy : campY() - 30); if (dirty) { dirty = false; P.save(); } }
    if ((P.auto = (P.auto ?? 0) + dt) > 10) { P.auto = 0; P.save(); }
    for (const b of party.querySelectorAll(".skill")) { const c = (cools[b.dataset.n] ?? 0) - clock; b.disabled = c > 0; if (!P.fights.on) b.classList.remove("cue"); } for (const i of party.querySelectorAll(".who i")) { const e = mate({ n: +i.dataset.n }); if (e) i.style.setProperty("--v", (e.hunger + e.energy + e.mood) / 3); }
  };
  P.catch = makeCatch(P, app, { tame, say });
  P.fights = makeFights(P, app, { group: () => near().map(mate).filter(Boolean), tame, grow, star: STAR, say });
  if (!done()) S.step = !has("mochi") ? 1 : !has("touchgrass") ? 2 : 3; // 舊存檔的六步對到新的三步
  uni.dex = new Set([...S.dex]); uni.rules = new Set(S.rules); uni.counters = { ...S.counters }; return P;
}
