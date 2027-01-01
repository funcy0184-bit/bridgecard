// beat/main.js — 節奏對決：主迴圈、輸入、HUD、流程（標題 → 對戰 → 結算）
import { Match, BeatAI, AI_LEVELS, NAME } from "./rules.js";
import { Stage, preload } from "./stage.js";
import { Sound } from "./sound.js";

const $ = id => document.getElementById(id);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const stage = new Stage($("cv"), { reduceMotion: reduce, onCue });
const sfx = new Sound();
const buzz = p => { try { navigator.vibrate?.(p); } catch {} };

let lv = localStorage.getItem("fist.beat.lv") || "normal";
let noAI = false, match = null, ai = null, running = false, paused = false, lead = 0, pending = null;

// ---------- HUD ----------
function hearts(i, hp, popAt = -1) {
  const el = $("h" + i), max = match.C.hearts;
  el.innerHTML = "";
  for (let k = 0; k < max; k++) { const h = document.createElement("i"); h.textContent = "❤️"; if (k >= hp) h.className = "gone" + (k === popAt || (popAt >= 0 && k > popAt && k < popAt + 2 && k < max) ? " pop" : ""); el.appendChild(h); }
}
function streaks() { for (const i of [0, 1]) $("s" + i).textContent = match.streak[i] >= 2 ? `${match.streak[i]} 連勝${match.streak[i] % 3 === 2 ? "・下一擊 BREAK!" : ""}` : ""; }
function tempo() {
  $("round").textContent = `第 ${match.round} 回合`;
  const bpm = Math.round(60 / match.interval); $("bpm").textContent = `${bpm} BPM`; $("bpm").className = bpm >= 150 ? "hot" : "";
}
function cue(n) {
  const w = $("cueWord"); w.className = ""; void w.offsetWidth;
  w.textContent = n === 2 ? "出！" : "拍"; w.className = "on" + (n === 2 ? " go" : "");
  [...$("dots").children].forEach((d, k) => d.classList.toggle("on", k <= n));
  // 「出！」前的縮圈：第二拍開始往內縮，縮到剛好就是出招時間
  const r = $("ring");
  if (n === 1 && !reduce) r.animate([{ transform: "scale(2.4)", opacity: 0.2 }, { transform: "scale(1)", opacity: 1 }, { transform: "scale(.9)", opacity: 0 }], { duration: match.interval * 1000 * 1.15, easing: "linear" });
}
function say(html, cls = "", color = "#fff") {
  const m = $("msg"); m.className = ""; void m.offsetWidth; m.innerHTML = html; m.style.color = color; m.className = "show " + cls;
}
function setSel(g) { document.querySelectorAll(".g").forEach(b => b.classList.toggle("sel", b.dataset.g === g)); }
function setOpen(o) { document.querySelectorAll(".g").forEach(b => b.classList.toggle("shut", !o)); }

// ---------- 演出時間點（畫面告訴我們：命中、拼刀、落地…）----------
function onCue(kind, r) {
  if (!running) return;        // 標題畫面背景的示範對打：只演動畫，不動 HUD、不出聲
  const hot = match ? Math.min(1, Math.max(0, (0.62 - match.interval) / 0.32)) : 0;
  if (kind === "dash") sfx.play("dash");
  if (kind === "hit" || kind === "break") {
    sfx.play(kind, hot); buzz(kind === "break" ? [50, 30, 70] : 28);
    const l = 1 - r.win; hearts(l, r.hp[l], r.hp[l]); streaks();
    if (r.brk || r.ko) say(r.ko ? "K.O.!" : "BREAK!", "brk");
    else say(r.win === 0 ? "勝！" : "被打中！", "", r.win === 0 ? "#ffe08a" : "#ff8a7a");
  }
  if (kind === "clash") { sfx.play("clash"); buzz(18); say("平手！<small>拼招彈開</small>", "", "#dfe8ff"); }
  if (kind === "land") sfx.play("land");
}

// ---------- 流程 ----------
async function start() {
  sfx.unlock();
  $("title").hidden = true; $("over").hidden = true; $("top").hidden = false;
  match = new Match(); ai = new BeatAI(lv);
  $("cpuName").textContent = `電腦・${AI_LEVELS[lv].label}`;
  stage.reset(); hearts(0, match.hp[0]); hearts(1, match.hp[1]); streaks(); tempo(); setSel(null); setOpen(true);
  $("cueWord").className = ""; $("msg").className = ""; $("cue").classList.remove("off");
  running = true; paused = false; lead = 0.9;   // 開打前留一下呼吸
  say("準備", "", "#dfe8ff");
}
function over(e) {
  running = false; $("top").hidden = true;
  const win = e.winner === 0, S = e.stats;
  sfx.play(win ? "win" : "lose");
  $("oTitle").textContent = win ? "勝負已分・你贏了！" : "勝負已分・電腦贏了";
  $("oSub").textContent = `${AI_LEVELS[lv].label}難度・撐到第 ${S.rounds} 回合`;
  const rows = [["回合數", S.rounds], ["最快拍速", `${Math.round(60 / S.fastest)} BPM`], ["你贏的回合", S.wins[0]], ["平手", S.draws], ["最長連勝", S.best[0]], ["BREAK!", S.breaks[0]], ["太慢沒出", S.timeouts[0]], ["電腦贏的回合", S.wins[1]]];
  $("oStats").innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  setTimeout(() => { $("over").hidden = false; }, 350);
}
function pause() { if (!running || paused) return; paused = true; $("paused").hidden = false; }
function resume() { paused = false; $("paused").hidden = true; last = performance.now(); }

function handle(e) {
  if (e.type === "beat") {
    stage.onBeat(e); cue(e.n);
    const hot = Math.min(1, Math.max(0, (0.62 - e.interval) / 0.32));
    sfx.play(e.n === 2 ? "go" : "clap", hot); buzz(e.n === 2 ? 14 : 6);
  } else if (e.type === "pick") {
    if (e.who === 0) { setSel(e.g); sfx.play("pick"); }
  } else if (e.type === "resolve") {
    stage.onResolve(e); ai.observe(e, 0); setOpen(false); $("cue").classList.add("off");
    if (e.timeout[0] && e.timeout[1]) say("都沒出！", "", "#ffb1a8");
    else if (e.timeout[0]) { say("太慢了！", "", "#ff8a7a"); sfx.play("miss"); }
    else if (e.timeout[1]) say("電腦慢了！", "", "#ffe08a");
    if (!e.result) streaks();
  } else if (e.type === "round") {
    stage.onRound(e); setSel(null); setOpen(true); tempo(); streaks(); $("cue").classList.remove("off");
    if (e.round % 4 === 0) say("加速！", "", "#ff9a6a");
  } else if (e.type === "over") over(e);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running && !paused) {
    if (lead > 0) lead -= dt;
    // 畫面在定格（hitstop）時，拍子也一起等，演出才不會被下一拍切掉
    else if (!(match.phase === "show" && stage.stop > 0)) { match.update(dt); if (!noAI) ai.update(match, 1); }
    for (const e of match.drain()) handle(e);
    if (pending) { match.pick(0, pending); pending = null; for (const e of match.drain()) handle(e); }
  }
  if (!paused) stage.update(dt);
  stage.draw();
  requestAnimationFrame(loop);
}

// ---------- 輸入（按下當下就算，不等放開）----------
function press(g, btn) {
  sfx.unlock();
  if (!running || paused) return;
  if (btn) { btn.classList.add("down"); }
  if (lead > 0 || !match.open) { btn?.classList.remove("nope"); void btn?.offsetWidth; btn?.classList.add("nope"); return; }
  match.pick(0, g);
  for (const e of match.drain()) handle(e);
}
document.querySelectorAll(".g").forEach(b => {
  b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); press(b.dataset.g, b); });
  const up = () => b.classList.remove("down");
  b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
  b.addEventListener("contextmenu", e => e.preventDefault());
});
const KEYS = { KeyA: "rock", KeyJ: "rock", Digit1: "rock", KeyS: "scissors", KeyK: "scissors", Digit2: "scissors", KeyD: "paper", KeyL: "paper", Digit3: "paper" };
addEventListener("keydown", e => {
  if (e.repeat) return;
  if (KEYS[e.code]) { e.preventDefault(); press(KEYS[e.code], document.querySelector(`.g[data-g="${KEYS[e.code]}"]`)); }
  else if (e.code === "Escape" || e.code === "KeyP") paused ? resume() : pause();
  else if ((e.code === "Enter" || e.code === "Space") && !$("title").hidden) start();
});
addEventListener("keyup", e => { if (KEYS[e.code]) document.querySelector(`.g[data-g="${KEYS[e.code]}"]`)?.classList.remove("down"); });
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
addEventListener("blur", () => pause());
for (const ev of ["gesturestart", "dblclick"]) document.addEventListener(ev, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (!e.target.closest(".card")) e.preventDefault(); }, { passive: false });   // 選單卡片太高時還能滑

// ---------- 選單 ----------
function lvUI() { document.querySelectorAll("#lvs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lv === lv))); }
document.querySelectorAll("#lvs button").forEach(b => b.addEventListener("click", () => { lv = b.dataset.lv; localStorage.setItem("fist.beat.lv", lv); lvUI(); sfx.unlock(); sfx.play("ui"); }));
$("start").addEventListener("click", start);
$("again").addEventListener("click", start);
$("toTitle").addEventListener("click", () => { $("over").hidden = true; $("title").hidden = false; });
$("resume").addEventListener("click", resume);
$("quit").addEventListener("click", () => { running = false; paused = false; $("paused").hidden = true; $("top").hidden = true; $("title").hidden = false; stage.reset(); });
$("pauseBtn").addEventListener("click", pause);
const muteUI = () => { $("muteBtn").textContent = sfx.muted ? "聲音：關" : "聲音：開"; };
$("muteBtn").addEventListener("click", () => { sfx.unlock(); sfx.setMute(!sfx.muted); muteUI(); });
lvUI(); muteUI();

// 標題畫面後面放一場電腦對電腦的示範，讓人一進來就看到動起來的樣子
preload().then(() => {
  requestAnimationFrame(loop);
  demo();
});
function demo() {
  const m = new Match({ hearts: 99 }), a = new BeatAI("normal"), b = new BeatAI("normal");
  const tick = () => {
    if (running || $("title").hidden) { if (!running) setTimeout(tick, 300); return; }
    m.update(1 / 30); a.update(m, 0); b.update(m, 1);
    for (const e of m.drain()) { if (e.type === "beat") stage.onBeat(e); else if (e.type === "resolve") stage.onResolve(e); else if (e.type === "round") { stage.onRound(e); if (m.interval < 0.4) { m.interval = 0.62; } } }
    setTimeout(tick, 1000 / 30);
  };
  tick();
}

window.__beat = { get match() { return match; }, stage, start, press, pause, resume, get running() { return running; }, get lead() { return lead; }, setLv: v => { lv = v; }, setNoAI: v => { noAI = v; } };   // setNoAI：測試用，關掉電腦自己出招
