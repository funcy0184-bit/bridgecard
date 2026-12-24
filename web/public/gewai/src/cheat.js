// 製作人修改器。獨立一個檔案，沒開啟就不會下載；只用 app、World 公開的東西，不改遊戲規則。
// 主控台也能用：__gewai.cheat.spawn("burnout", { big: true })、__gewai.cheat.setTime("night")…
import { DAY } from "./world.js";
import { applyStatus } from "./effects.js";
import { $, h, store } from "./ui.js";
import { STATUSES, VERBS } from "./vocab.js";
import { clamp } from "./rng.js";

const TIME = { dawn: 0.97, day: 0.2, dusk: 0.57, night: 0.78 }, TNAME = { dawn: "清晨", day: "白天", dusk: "黃昏", night: "夜晚" };
const alive = e => e.sp.kind !== "object";

export function mount(app) {
  const { db, uni, ui, R, cam } = app, P = app.player, say = t => ui.log(t), W = () => app.W;
  const picked = () => { const e = app.picked; if (!e || e.dead || !alive(e)) { say("先點一隻格靈"); return null; } return e; };
  const api = {
    shown: false,
    open(show = true) { api.shown = show; box.hidden = !show; tab.setAttribute("aria-pressed", show); if (show) refresh(); },
    mode(m) { P.setMode(m === "player" ? "player" : "dev"); refresh(); },
    jumpStep(n) { if (!P.on) api.mode("player"); const ok = P.jump(n); refresh(); return ok; },
    tameSelected() { const e = picked(); if (!e) return null; if (!P.on) { say("先切到玩家模式"); return null; } if (e.own || e.boss) { say("牠已經是夥伴，或是還在暴走"); return null; } return P.tame(e); },
    reveal() { P.fog().all(); P.save(); },
    weather(k) { if (W().dim.night !== "cycle") { say(`${W().dim.name}沒有天氣變化`); return false; } W().setSky(k); return true; },
    boss() { if (!P.on) api.mode("player"); if (W().dim.id !== "ingrid") app.travel("ingrid"); return P.spawnBoss(); },
    calm(n = 50) { if (!P.boss) { say("場上沒有暴走的大傢伙"); return; } P.calmBoss(n, "修改器"); },
    // 四隻守關：直接站到牠面前、削弱、打贏、給零件、看升空
    guard(id) { const d = db.bosses[id]; if (!d) return null; if (!P.on) api.mode("player"); if (P.S.step !== "done") P.jump("done"); if (P.S.parts.includes(id)) P.S.parts = P.S.parts.filter(p => p !== id); app.travel(d.dim); const e = P.fights.wake(); if (!e) return null; for (const m of W().ents) if (m.mate) { m.x = e.x - 150 + m.mate * 20; m.y = e.y; } app.lookAt(e.x - 60, e.y - 20); P.fog().reveal(e.x, e.y, 420); return e; },
    hurtGuard(n = 50) { if (!P.fights.f) { say("這裡沒有守關的大傢伙"); return; } P.fights.hurt(n); }, winGuard() { if (!P.fights.f) { say("這裡沒有守關的大傢伙"); return; } P.fights.win(); },
    parts() { P.S.parts = Object.keys(db.bosses); P.S.dims = Object.keys(db.dims); P.fixShip(); P.fights.wake(); P.save(); }, launch() { return P.launch(); },
    freeSkills(v = !P.free) { P.free = v; },
    spawn(id, { big = false } = {}) { const e = app.call(id); if (!e) { say("叫不出來"); return null; } if (big) { const p = W().free(e.sp, e.x, e.y, 2.5); e.setScale(2.5); e.x = p.x; e.y = p.y; } return e; },
    setTime(t) { const u = TIME[t]; if (u === undefined) return false; if (W().dim.night !== "cycle") { say(`${W().dim.name}沒有日夜，時間固定`); return false; } W().clock = DAY * u; return true; },
    maxStats() { for (const e of W().ents) if (alive(e)) { e.hunger = e.energy = e.mood = 100; e.starve = 0; } },
    status(id, sec = 10) { const e = picked(); if (e) { e.st = {}; applyStatus(W(), e, id, sec); if (!e.st[id]) say(`${e.sp.name}對「${STATUSES[id].name}」免疫`); } return e; },
    set(stat, v) { const e = picked(); if (e && ["hunger", "energy", "mood"].includes(stat)) { e[stat] = clamp(v, 0, 100); e.next = 0; e.act = null; } return e; },
    lure() { const e = W().lure(); if (!e) say("現在的畫面沒有符合誰的棲地，看下面還差什麼"); return e; },
    unlockAll() { P.S.dims = Object.keys(db.dims); if (P.on) for (const id in db.dims) if (uni.worlds[id]) P.fog(id).all(); for (const id in db.species) uni.saw(id); if (ui.page === "dex") ui.open("dex"); },
    count(id, n) { uni.count(id, n); if (ui.page === "law") ui.open("law"); },
    travel: id => app.travel(id),
    // 快照：格靈、時間、計數、圖鑑。地形不含在內
    save: () => ({ v: 1, dim: W().dim.id, cam: [cam.x, cam.y], zoom: R.zoom, clock: W().clock, counters: { ...uni.counters }, dex: [...uni.dex], rules: [...uni.rules], ents: W().ents.filter(e => !e.sp.boss).map(e => ({ id: e.sp.id, x: Math.round(e.x), y: Math.round(e.y), s: +e.scale.toFixed(2), hue: Math.round(e.hue), age: Math.round(e.age), n: [e.hunger, e.energy, e.mood].map(Math.round), z: +!!e.asleep, st: { ...e.st }, prop: e.prop })) }),
    load(d) {
      if (d?.v !== 1 || !db.dims[d.dim] || !Array.isArray(d.ents) || !d.ents.every(o => Number.isFinite(o?.x) && Number.isFinite(o?.y))) { say("這份快照讀不懂"); return false; }
      app.travel(d.dim); const w = W(); for (const e of w.ents.slice()) w.remove(e); let lost = 0;
      for (const o of d.ents) { const e = db.species[o.id] && w.spawn(o.id, o.x, o.y, clamp(o.s || 1, 0.3, 4)); if (!e) { lost++; continue; } const [a, b, c] = o.n ?? [80, 80, 60]; Object.assign(e, { hue: +o.hue || 0, age: +o.age || 60, hunger: clamp(+a || 0, 0, 100), energy: clamp(+b || 0, 0, 100), mood: clamp(+c || 0, 0, 100), asleep: !!o.z && alive(e), prop: o.prop }); for (const k in o.st ?? {}) if (STATUSES[k] && +o.st[k] > 0) e.st[k] = +o.st[k]; }
      w.clock = +d.clock || w.clock; uni.counters = { ...(d.counters ?? {}) }; uni.dex = new Set(d.dex ?? []); uni.rules = new Set(d.rules ?? []); const [x, y] = d.cam ?? []; if (Number.isFinite(x + y)) app.lookAt(x + innerWidth / (d.zoom || R.zoom) / 2, y + innerHeight / (d.zoom || R.zoom) / 2, d.zoom); if (lost) say(`有 ${lost} 隻放不進來`); return true;
    },
  };

  const btn = (t, f, on) => h("button", { type: "button", onclick: ev => { f(ev); refresh(); }, ...(on === undefined ? {} : { "aria-pressed": !!on }) }, t), row = (...k) => h("div", { class: "row" }, k), sel = (id, label, list) => h("select", { id, "aria-label": label }, list.map(([v, t]) => h("option", { value: v }, t)));
  const who = sel("c-sp", "要叫誰", Object.values(db.species).map(s => [s.id, s.name])), stat = sel("c-st", "狀態", Object.entries(STATUSES).map(([k, v]) => [k, v.name])), text = h("textarea", { id: "c-json", spellcheck: false, "aria-label": "快照 JSON", placeholder: "貼上快照" }), near = h("div", { class: "near", id: "c-near" }), top = h("p"), dyn = {}; for (const k of ["mode", "time", "speed", "show", "dims"]) dyn[k] = h("div", { class: "row" });
  for (const k of ["step", "sky", "boss", "guard"]) dyn[k] = h("div", { class: "row" });
  let sure = 0; const wipe = h("button", { type: "button", class: "bad", onclick: () => { if (Date.now() - sure > 4000) { sure = Date.now(); wipe.textContent = "再按一次：連自己造的格靈一起清掉"; setTimeout(() => { wipe.textContent = "清空存檔重來"; }, 4000); return; } P.off = true; try { for (const k of Object.keys(localStorage)) if (k.startsWith("gewai.")) localStorage.removeItem(k); } catch { /* 無痕模式 */ } location.reload(); } }, "清空存檔重來");
  const copy = async () => { const t = JSON.stringify(api.save()); text.value = t; try { await navigator.clipboard.writeText(t); say("快照已複製"); } catch { say("複製不了，請從框框裡自己選取"); } };
  const box = h("section", { id: "cheat", hidden: true, "aria-label": "製作人修改器" }, h("header", {}, "製作人修改器", h("button", { type: "button", "aria-label": "收起修改器", onclick: () => api.open(false) }, "收起")), h("div", { class: "in" },
    h("h3", {}, "模式"), dyn.mode, dyn.step, row(btn("重新開始新手教學", () => P.reset()), wipe),
    h("h3", {}, "召喚"), row(who, btn("叫出來", () => api.spawn(who.value)), btn("巨大版", () => api.spawn(who.value, { big: true }))), row(btn("圖鑑和維度全開", api.unlockAll), btn("收服選中的", api.tameSelected)), dyn.boss, dyn.guard, row(btn("護盾或失控 -50", () => api.hurtGuard()), btn("直接打贏守關", api.winGuard), btn("四個零件都給我", api.parts), btn("看升空", api.launch)),
    h("h3", {}, "數值"), top, row(btn("全場吃飽睡飽", api.maxStats), btn("選中的餓爆", () => api.set("hunger", 0)), btn("選中的累倒", () => api.set("energy", 0))), row(stat, btn("上狀態", () => api.status(stat.value)), btn("清狀態", () => { const e = picked(); if (e) e.st = {}; })), row(btn("功德 +100", () => api.count("功德", 100)), btn("旺氣 +10", () => api.count("旺氣", 10))),
    h("h3", {}, "世界與時間"), dyn.time, dyn.sky, row(btn("掀開這裡的迷霧", api.reveal)), dyn.speed, dyn.dims, dyn.show,
    h("h3", {}, "棲地"), row(btn("立刻吸引一隻", api.lure)), h("p", {}, "這個畫面最接近誰的條件："), near,
    h("h3", {}, "快照"), h("p", {}, "記下格靈、時間、圖鑑和計數，不含地形。"), row(btn("複製", copy), btn("從框框還原", () => { try { api.load(JSON.parse(text.value)); } catch { say("這份快照讀不懂"); } })), text, row(btn("存成測試點 A", () => { store.set("cheatA", api.save()); say(store.get("cheatA", null) ? "已存成測試點 A" : "存不了，瀏覽器不給存"); }), btn("讀取測試點 A", () => { const d = store.get("cheatA", null); if (d) api.load(d); else say("還沒有測試點 A"); })),
    h("h3", {}, "玩家存檔"), row(btn("複製存檔", async () => { const t = JSON.stringify(P.pack()); text.value = t; try { await navigator.clipboard.writeText(t); say("存檔已複製"); } catch { say("複製不了，請從框框裡自己選取"); } }), btn("從框框還原存檔", () => { try { const d = JSON.parse(text.value); if (d?.v !== 1 || !Array.isArray(d.owned)) throw 0; P.off = true; P.restore(d); } catch { say("這份存檔讀不懂"); } }))));
  const tab = h("button", { type: "button", id: "cheatbtn", onclick: () => api.open(!api.shown) }, "修改器"); document.body.append(tab, box);

  function refresh() {
    if (!api.shown) return; const w = W();
    dyn.mode.replaceChildren(btn("開發者模式", () => api.mode("dev"), ui.mode === "dev"), btn("玩家模式", () => api.mode("player"), ui.mode === "player"));
    dyn.step.replaceChildren(...[1, 2, 3, 4, 5, 6, "done"].map(n => btn(n === "done" ? "畢業" : `第${n}步`, () => api.jumpStep(n), P.on && P.S.step === n))); dyn.sky.replaceChildren(...Object.entries({ clear: "晴", rain: "雨", mist: "霧", meteor: "流星雨" }).map(([k, t]) => btn(t, () => api.weather(k), w.sky === k)));
    dyn.boss.replaceChildren(btn("叫暴走爆肝龍", () => api.boss()), btn("火氣 -50%", () => api.calm(50)), btn("招式免冷卻", () => api.freeSkills(), P.free));
    dyn.guard.replaceChildren(...Object.values(db.bosses).map(b => btn(b.name, () => api.guard(b.id), P.fights.f?.d.id === b.id)));
    dyn.time.replaceChildren(...Object.keys(TIME).map(t => btn(TNAME[t], () => api.setTime(t))));
    dyn.speed.replaceChildren(...[0, 1, 4, 8].map(v => btn(v ? `${v}倍` : "暫停", () => app.setSpeed(v), app.speed === v)));
    dyn.dims.replaceChildren(...Object.values(db.dims).map(d => btn(d.name, () => api.travel(d.id), d.id === w.dim.id)));
    dyn.show.replaceChildren(btn("碰撞框", () => { R.boxes = !R.boxes; }, R.boxes), btn("AI 狀態", () => { R.labels = !R.labels; }, R.labels)); live();
  }
  function live() {
    const w = W(), e = app.picked; top.textContent = e && !e.dead ? `選中：${e.sp.name}，${alive(e) ? `${VERBS[e.act?.do]?.name ?? "發呆"}，飽足 ${e.hunger | 0}、體力 ${e.energy | 0}、心情 ${e.mood | 0}` : "物件"}` : "還沒選中格靈，在世界裡點一隻";
    const seen = w.look(), L = Object.values(db.species).map(sp => ({ sp, q: sp.kind !== "object" && w.needs(sp, seen) })).filter(o => o.q).map(o => ({ ...o, u: o.q.reduce((s, q) => s + Math.min(1, q.have / q.want), 0) / o.q.length })).sort((a, b) => b.u - a.u).slice(0, 6);
    near.replaceChildren(...L.flatMap(({ sp, q }) => { const miss = q.filter(i => i.have < i.want), full = w.countOf(sp.id) >= (sp.home?.pop?.[1] ?? 3), here = seen.here.some(o => o.sp.id === sp.id); return [h("b", {}, sp.name), h("span", { class: miss.length ? "" : "ok" }, miss.length ? miss.map(ui.lack).join("、") : here ? "已經在畫面裡" : full ? "數量已滿" : "條件齊了")]; }));
  }
  setInterval(() => { if (api.shown && !document.hidden) live(); }, 500);
  // 拖標題列移動
  const bar = box.querySelector("header"); let d = null; bar.addEventListener("pointerdown", ev => { if (ev.target !== bar) return; const r = box.getBoundingClientRect(); d = { x: ev.clientX - r.left, y: ev.clientY - r.top }; bar.setPointerCapture(ev.pointerId); });
  bar.addEventListener("pointermove", ev => { if (!d) return; box.style.right = "auto"; box.style.left = `${clamp(ev.clientX - d.x, 0, Math.max(0, innerWidth - box.offsetWidth))}px`; box.style.top = `${clamp(ev.clientY - d.y, 0, innerHeight - 60)}px`; }); for (const k of ["pointerup", "pointercancel"]) bar.addEventListener(k, () => { d = null; });
  return api;
}
