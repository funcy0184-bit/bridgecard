// 畫面和操作。每一步是一個 step：畫一張圖、寫幾句話、放幾個按鈕
import * as G from "./game.js";
import { ANSWERS, FEARS, FINALE, HABITS, KEEPER, MEMORIES, PARTS, SHIP, TYPES } from "./data.js";
import { home, icon, markSvg, rain, shop, two } from "./art.js";

const $ = id => document.getElementById(id), KEY = "still-save", esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 私密瀏覽存不了，照玩 */ } }, del: k => { try { localStorage.removeItem(k); } catch { /* 同上 */ } } };
const load = () => { try { const s = JSON.parse(store.get(KEY)); return s?.v === G.VERSION && STEPS[s.step] ? s : null; } catch { return null; } };
let s = null;

// ---- 音樂盒 ----
let ac, quiet = store.get("still-mute") === "1", playing = [];
function ping(midi, at, gain = .13) { const f = 440 * 2 ** ((midi - 69) / 12); for (const [k, g, d] of [[1, 1, 1.9], [3.98, .28, .5], [8.1, .07, .18]]) { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + at; o.frequency.value = f * k; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain * g, t + .005); v.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + d); playing.push(o); } }
const hush = () => { for (const o of playing) try { o.stop(); } catch { /* 已經停了 */ } playing = []; };
function sound(notes, gap = .42) { if (quiet) return; try { ac ??= new AudioContext(); ac.resume(); hush(); notes.forEach((n, i) => ping(n, .05 + i * gap)); } catch { quiet = true; } }

// ---- 小零件 ----
const btn = (act, label, cls = "", arg = "") => `<button type="button" class="btn ${cls}" data-act="${act}" data-arg="${arg}">${label}</button>`;
const says = list => list.map(t => `<p class="say">${esc(t)}</p>`).join(""), acts = (...b) => `<div class="acts say">${b.join("")}</div>`, go = (step, label = "繼續") => acts(btn("go", label, "main", step));
const item = (act, arg, svg, a, b) => btn(act, `${svg}<span><b>${esc(a)}</b><span>${esc(b)}</span></span>`, "item", arg);
const list = (key, options) => acts(...options.map((o, i) => btn("set", esc(o), "", `${key}:${i}`)));
const own = id => id === "name" ? s.name : s[id], WHERE = { hand: "street", fear: "street", heart: "cinema", name: "counter" };
const last = () => s.done.at(-1), F = t => G.fill(s, t), pad = `<div id="pad" role="img" aria-label="畫圖的紙"></div><div class="row"><button type="button" class="btn quiet" data-act="wipe">擦掉</button><button type="button" class="btn quiet" data-act="circle">不會畫，蓋手印</button></div>`;

const STEPS = {
  name: () => [shop(s), says(["你又壞掉了，所以來到這間店。", "老闆翻開本子：「先登記一下。你叫什麼名字？」"]) + `<form class="acts say" id="nameform"><input id="nm" name="nm" maxlength="6" autocomplete="off" aria-label="你的名字" placeholder="你的名字" value="${esc(s.name)}"><button class="btn main">我叫這個</button></form>`],
  mark: () => [shop(s), says(["「在這裡畫一個你的記號。什麼都可以，你認得就好。」"]) + pad + acts(btn("marked", "這是我的記號", "main"))],
  memory: () => [shop(s), says(["「哪一段記憶，你不想弄丟？」"]) + list("memory", MEMORIES.map(m => m.real))],
  fear: () => [shop(s), says(["「最怕什麼？」"]) + list("fear", FEARS)],
  habit: () => [shop(s), says(["「有沒有什麼改不掉的習慣？」"]) + list("habit", HABITS)],
  rule: () => [shop(s), says([`老闆把${s.name}從頭看到腳，嘆了口氣。`, "「九樣東西都快壞了。一天換一樣，九天換完，你就會好好的。」", "「順序你自己決定。對了，家裡那個人知道嗎？」", "你想到阿澄，沒有回答。"]) + go("choose", "開始第一天")],
  choose: () => { const n = s.done.length, o = G.offer(s); return [shop(s), `<h2 class="say">${n === 8 ? "只剩這一樣了。" : n ? "今天壞掉的是這幾樣。" : "先壞的是這三樣。"}</h2><p class="say dim">${n === 8 ? "你把它留到了最後。" : "選一樣換掉，其他的還可以再撐一天。"}</p>` + acts(...o.map(id => item("part", id, icon(id, null, own(id)), PARTS[id].name, PARTS[id].broken)), btn("sleep", "我選不出來", "quiet"))]; },
  sub: () => { const p = PARTS[s.want]; return [shop(s), `<h2 class="say">換掉${esc(p.name)}</h2><p class="say dim">店裡有兩個可以用。</p>` + acts(...p.subs.map((q, i) => item("sub", i, icon(s.want, i, q.call), q.name, q.note)), G.left(s).length > 1 ? btn("go", "再想想", "quiet", "choose") : "")]; },
  after: () => { const d = last(), q = PARTS[d.part].subs[d.sub]; return [shop(s), says([d.slept ? "你選不出來，在椅子上睡著了。醒來的時候，已經換好了。" : "不會痛。大概一首歌的時間。", `換上的是${q.name}。${q.note}`, `「${d.slept ? "不選也是會壞的。" : ""}${KEEPER[s.done.length - 1]}」老闆說。`]) + go("scene", "回家")]; },
  scene: () => { const d = last(), p = PARTS[d.part]; return [home(s, false, WHERE[d.part]), `<p class="say">${esc(F(p.scene))}</p><div class="acts say"><div class="lost"><small>以前的你會：</small><span aria-hidden="true">${esc(F(p.lost))}</span></div>${btn("reply", esc(G.speak(s, p.tell[0])), "", 1)}${btn("reply", esc(G.speak(s, p.hide[0])), "", 0)}</div>`]; },
  said: () => { const d = last(), p = PARTS[d.part]; return [home(s, d.told, WHERE[d.part]), says([p[d.told ? "tell" : "hide"][1]]) + go("night", "晚一點")]; },
  night: () => { const d = last(); return [home(s), `<p class="say dim">今天換掉了${esc(PARTS[d.part].name)}。</p><h2 class="say">今天的你，還是你嗎？</h2>` + `<div class="acts three say">${Object.entries(ANSWERS).map(([k, t]) => btn("answer", t, "", k)).join("")}</div>`]; },
  echo: () => { const n = s.done.length; return [home(s), `<p class="say">你在日記寫下：<b>${ANSWERS[last().ans]}</b>。</p><p class="say">${esc(G.echo(s))}</p>` + acts(btn("tomorrow", n === 9 ? "第十天" : "睡吧", "main"), btn("book", "翻一下日記", "quiet"))]; },
  meet: () => [shop({ ...s, done: s.done }, { cover: true }), says([FINALE.meet[0]]) + go("meet2", "去店裡")],
  meet2: () => [two(s), says(FINALE.meet.slice(1).map(F)) + go("proof")],
  proof: () => [two(s), `<p class="say">${FINALE.proof[0]}</p><div class="marks say"><figure>${markSvg(s.mark)}<figcaption>那個人畫的</figcaption></figure><figure>${markSvg(G.sign(s))}<figcaption>你昨晚簽的</figcaption></figure></div>` + says([F(FINALE.proof[1]), G.toldMemory(s) === G.oldMemory(s) ? FINALE.proofSame : F(FINALE.proof[2])]) + go("talk")],
  talk: () => [two(s), `<h2 class="say">你想說什麼？</h2>` + acts(...FINALE.say.map(q => btn("say", G.speak(s, q.text), "", q.id)))],
  talk2: () => [two(s), says([FINALE.say.find(q => q.id === s.said).back]) + go("door")],
  door: () => [two(s), says(FINALE.door.slice(0, 2)) + `<h2 class="say">${FINALE.door[2]}</h2>` + acts(...["me", "old", "both", "ask"].map(k => btn("home", FINALE.go[k].text, "", k)))],
  end: () => [rain(s, G.ending(s)), says(FINALE.go[G.ending(s)].end) + go("mark2", "最後一件事")],
  mark2: () => [shop(s, { cover: true }), says(["老闆把本子翻回第一頁，蓋住，遞給你一張新的紙。", "「憑感覺，再畫一次你的記號。」"]) + pad + acts(btn("marked2", "畫好了", "main"))],
  result: () => { const r = G.result(s), t = TYPES[r.type]; return [shop(s), `<h1>${t.title}</h1><p>${t.text}</p><p class="dim">${t.who}</p><div class="marks"><figure>${markSvg(s.mark)}<figcaption>第一天的你</figcaption></figure><figure>${markSvg(s.mark2 ?? [])}<figcaption>剛剛的你</figcaption></figure></div>
    <div class="two"><div>${icon(r.first, null, own(r.first))}你最先放手的<b>${PARTS[r.first].name}</b></div><div>${icon(r.last, null, own(r.last))}你留到最後的<b>${PARTS[r.last].name}</b></div></div>
    <p>${r.turned ? `第一次沒有說「是我」，是換掉<b>${PARTS[r.turned].name}</b>的那天。` : "九天，你每一天都說：是我。"}${r.told >= 5 ? `有 ${r.told} 天，你把換掉的事告訴了阿澄。` : `有 ${9 - r.told} 天，你沒有讓阿澄知道。`}</p>
    <h2>這九天</h2><ol class="path">${s.done.map(d => `<li>${icon(d.part, d.sub, PARTS[d.part].subs[d.sub].call)}<span>${PARTS[d.part].name}<small>${PARTS[d.part].subs[d.sub].name}</small></span><i class="${d.ans}">${ANSWERS[d.ans]}</i></li>`).join("")}</ol><p class="dim">${SHIP}</p>` + acts(btn("tune", "聽第一天的音樂盒", "", 1), btn("tune", "聽現在的音樂盒", "", 0), btn("fresh", "再壞一次", "main"))]; },
};

// ---- 日記：第一頁會自己改寫 ----
function openBook() {
  const pages = s.done.filter(d => d.ans).map((d, i) => `<p>第${"一二三四五六七八九"[i]}天。換掉${PARTS[d.part].name}。${ANSWERS[d.ans]}。</p>`).join("");
  $("diary").innerHTML = `<h2>${esc(G.nowName(s))}的日記</h2><p>我記得的事：${esc(G.toldMemory(s))}</p>${pages}<p>${markSvg(G.sign(s))}</p><button type="button" class="btn" data-act="shut">闔上</button>`; $("diary").showModal(); $("diary").scrollTop = 0;
}

// ---- 畫記號 ----
let draft = [];
function paper() {
  const p = $("pad"); if (!p) return; draft = []; let id = null; const show = () => p.innerHTML = markSvg(draft), spot = e => { const r = p.getBoundingClientRect(), v = (a, b, w) => Math.round(Math.max(0, Math.min(100, (a - b) / w * 112 - 6)) * 10) / 10; return [v(e.clientX, r.left, r.width), v(e.clientY, r.top, r.height)]; }; show();
  p.onpointerdown = e => { if (id !== null) return; id = e.pointerId; p.setPointerCapture(id); draft.push([spot(e)]); show(); };
  p.onpointermove = e => { if (e.pointerId !== id) return; const l = draft.at(-1), q = spot(e), o = l.at(-1); if (Math.hypot(q[0] - o[0], q[1] - o[1]) < 1.6 || draft.flat().length > 600) return; l.push(q); show(); };
  p.onpointerup = p.onpointercancel = e => { if (e.pointerId === id) id = null; };
}
const PRINT = [[[50, 12], [28, 20], [18, 44], [22, 72], [44, 90], [70, 82], [82, 56], [76, 28], [50, 12]].map(p => p), [[36, 50], [42, 34], [58, 34], [64, 50], [60, 68]], [[48, 50], [50, 74]]];

// ---- 進行 ----
const DAY = "一二三四五六七八九十";
function render() {
  const [art, text] = s ? STEPS[s.step]() : title(); $("art").innerHTML = art; $("text").innerHTML = text; $("text").scrollTop = 0;
  const eyes = s && G.has(s, "eyes"); if (eyes) document.documentElement.dataset.eyes = eyes.sub; else delete document.documentElement.dataset.eyes;
  const early = !s || ["name", "mark", "memory", "fear", "habit", "rule"].includes(s.step), late = s && ["meet", "meet2", "proof", "talk", "talk2", "door", "end", "mark2"].includes(s.step), n = s ? s.done.length + (s.pick ? 0 : 1) : 0;
  $("day").textContent = early || s.step === "result" ? "" : late ? "第十天" : `第${DAY[n - 1]}天`; $("book").hidden = early || s.step === "result"; $("mute").textContent = quiet ? "靜音" : "有聲"; paper();
}
function title() {
  const old = load(), demo = { ...G.create(), name: "你", memory: 0, fear: 0, habit: 0 };
  return [shop(demo), `<h1>還是你嗎</h1><p>你壞掉了。要換掉一些東西，才能繼續過日子。</p><p class="dim">九天，九樣東西，順序由你決定。大約十分鐘，沒有輸贏。</p>` + acts(...(old ? [btn("resume", old.step === "result" ? "看上次的結果" : "繼續上次", "main"), btn("fresh", "重新開始")] : [btn("fresh", "走進店裡", "main")]))];
}
const to = step => { s.step = step; if (step === "mark2" || step === "name") s.mark2 = null; store.set(KEY, JSON.stringify(s)); render(); $("text").focus({ preventScroll: true }); };
const ACT = {
  fresh() { s = G.create(Date.now() % 1e6); sound(G.tune(s, true)); to("name"); }, resume() { s = load(); render(); }, go(a) { if (a === "meet2") sound(G.tune(s, true)); to(a); },
  set(a) { const [k, v] = a.split(":"); s[k] = +v; to({ memory: "fear", fear: "habit", habit: "rule" }[k]); },
  wipe() { paper(); }, circle() { draft = PRINT.map(l => l.map(p => [...p])); $("pad").innerHTML = markSvg(draft); },
  marked() { if (!draft.length) return nudge(); s.mark = draft; to("memory"); }, marked2() { if (!draft.length) return nudge(); s.mark2 = draft; sound(G.tune(s)); to("result"); },
  part(id) { s.want = id; to("sub"); }, sub(i) { if (G.replace(s, s.want, +i)) to("after"); }, sleep() { if (G.sleep(s)) to("after"); },
  reply(a) { if (G.reply(s, a === "1")) to("said"); }, answer(a) { if (G.answer(s, a)) { sound(G.tune(s)); to("echo"); } }, tomorrow() { if (G.nextDay(s)) to(s.done.length === 9 ? "meet" : "choose"); },
  say(a) { s.said = a; to("talk2"); }, home(a) { s.go = a; to("end"); }, tune(a) { sound(G.tune(s, a === "1")); }, book: openBook, shut() { $("diary").close(); },
};
const nudge = () => $("pad").animate?.([{ transform: "none" }, { transform: "rotate(-2deg)" }, { transform: "rotate(2deg)" }, { transform: "none" }], 260);
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b) ACT[b.dataset.act](b.dataset.arg); else if (e.target === $("diary")) $("diary").close(); });
document.addEventListener("submit", e => { e.preventDefault(); const v = $("nm").value.trim(); if (!v) return $("nm").focus(); s.name = [...v].slice(0, 6).join(""); to("mark"); });
$("book").onclick = openBook; $("mute").onclick = () => { quiet = !quiet; store.set("still-mute", quiet ? "1" : "0"); hush(); $("mute").textContent = quiet ? "靜音" : "有聲"; };
render();
