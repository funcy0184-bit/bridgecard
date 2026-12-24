// 《裂地亂鬥》主程式：選角 → 倒數 → 對戰（固定 60Hz 模擬）→ 結算；直向提示、暫停、效能自動調整
import { CONFIG as C, ELEMENTS, LEVELS } from "./config.js";
import { Sim } from "./sim.js";
import { AI } from "./ai.js";
import { Input, BUTTONS } from "./input.js";
import { Renderer, TIERS } from "./render.js";
import { Sfx } from "./audio.js";

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const NAME = { fire: "焰", ice: "霜", volt: "雷" }, COLOR = { fire: "#ff5a1f", ice: "#38b6ff", volt: "#ffd23a" };
const touch = matchMedia("(pointer: coarse)").matches;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(location.search);
const S = {
  screen: "title", el: ELEMENTS.includes(localStorage.getItem("rift.el")) ? localStorage.getItem("rift.el") : "fire",
  lv: LEVELS[localStorage.getItem("rift.lv")] ? localStorage.getItem("rift.lv") : "normal",
  paused: false, countdown: 0, endT: 0, coachT: 0,
};
const R = new Renderer($("#cv"), { reduced });
const sfx = new Sfx();
const btnEl = Object.fromEntries(BUTTONS.map(b => [b, $("#b-" + b)]));
const haptic = ms => { try { navigator.vibrate?.(ms); } catch {} };
const input = new Input({ zone: $("#zone"), stick: $("#stick"), knob: $("#stick i"), buttons: btnEl, onPress: () => { sfx.unlock(); haptic(6); } });
let sim = null, ai = null, demo = null;

// ---------------- 效能：先看裝置，再看實際幀率自動升降 ----------------
const perf = {
  floor: params.has("q") ? +params.get("q") : (navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 3 ? 1 : 0),
  acc: 0, n: 0, bad: 0, good: 0, worst: 0,
  sample(dt) {
    this.acc += dt; this.n++; this.worst = Math.max(this.worst, dt);
    if (this.acc < 1) return;
    const avg = this.acc / this.n; this.acc = 0; this.n = 0; this.worst = 0;
    if (S.screen !== "play" || S.paused || params.has("q")) return;
    if (avg > 1 / 50) { this.good = 0; if (++this.bad >= 2 && R.tier < TIERS.length - 1) { R.setTier(R.tier + 1); this.bad = 0; showQual(); } }
    else if (avg < 1 / 57) { this.bad = 0; if (++this.good >= 8 && R.tier > this.floor) { R.setTier(R.tier - 1); this.good = 0; showQual(); } }
    else this.bad = 0;
  },
};
R.setTier(perf.floor);
const QN = ["高", "中", "低", "省電"];
const showQual = () => { $("#qual").textContent = `畫質：自動（目前${QN[R.tier]}）`; };
showQual();

// ---------------- 選單 ----------------
function pickUI() {
  $$(".els button").forEach(b => b.classList.toggle("on", b.dataset.el === S.el));
  $$(".lvs button").forEach(b => b.classList.toggle("on", b.dataset.lv === S.lv));
}
$$(".els button").forEach(b => b.onclick = () => { S.el = b.dataset.el; localStorage.setItem("rift.el", S.el); sfx.unlock(); sfx.play("ui"); pickUI(); });
$$(".lvs button").forEach(b => b.onclick = () => { S.lv = b.dataset.lv; localStorage.setItem("rift.lv", S.lv); sfx.unlock(); sfx.play("ui"); pickUI(); });
pickUI();
const show = id => { for (const s of ["title", "pause", "moves", "result"]) $("#" + s).hidden = s !== id; };
let movesBack = "title";
$("#howto").onclick = () => { movesBack = "title"; show("moves"); };
$("#pmoves").onclick = () => { movesBack = "pause"; show("moves"); };
$("#mclose").onclick = () => show(movesBack);
$("#go").onclick = () => { sfx.unlock(); goFull(); start(); };
$("#again").onclick = () => start();
$("#change").onclick = toTitle;
$("#tomenu").onclick = toTitle;
$("#restart").onclick = () => start();
$("#resume").onclick = () => resume();
$("#pz").onclick = () => pause();
$("#mute").onclick = () => { const on = sfx.toggle(); $("#mute").textContent = "聲音：" + (on ? "開" : "關"); };
$("#mute").textContent = "聲音：" + (sfx.on ? "開" : "關");

function goFull() {
  if (!touch) return;
  const el = document.documentElement;
  try { const p = el.requestFullscreen?.({ navigationUI: "hide" }) || el.webkitRequestFullscreen?.(); p?.then?.(() => screen.orientation?.lock?.("landscape").catch(() => {})).catch(() => {}); } catch {}
}
function toTitle() {
  sim = null; ai = null; S.screen = "title"; S.paused = false; input.enabled = false; input.reset();
  document.body.className = "menu"; show("title"); R.reset();
}
function start() {
  const others = ELEMENTS.filter(e => e !== S.el);
  const foe = others[Math.floor(Math.random() * others.length)];
  sim = new Sim({ p0: S.el, p1: foe, seed: (Math.random() * 1e9) | 0 });
  ai = new AI(S.lv, 1);
  R.reset(); input.reset(); input.enabled = true;
  S.screen = "play"; S.paused = false; S.countdown = 2.4; S.endT = 0; S.lastCount = 4;
  document.body.className = "play"; show(null);
  for (const i of [0, 1]) { const c = $("#c" + i); c.style.setProperty("--ec", COLOR[sim.f[i].el]); c.querySelector(".el").textContent = NAME[sim.f[i].el]; c.querySelector(".nm").textContent = i ? `CPU・${LEVELS[S.lv].name}` : "1P"; }
  hudCache = {};
  if (!localStorage.getItem("rift.coach")) { S.coachT = 9; $("#coach").hidden = false; } else $("#coach").hidden = true;
}
function pause() { if (S.screen !== "play" || S.paused) return; S.paused = true; input.reset(); input.enabled = false; show("pause"); }
function resume() { if (portrait()) return; S.paused = false; input.enabled = true; show(null); }
const portrait = () => touch && innerHeight > innerWidth;
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
addEventListener("resize", () => { R.resize(); if (portrait()) pause(); });
addEventListener("orientationchange", () => setTimeout(() => R.resize(), 200));
addEventListener("keydown", e => { if (e.code === "Escape" || e.code === "KeyP") S.paused ? resume() : pause(); });
// 長按、雙擊、多指縮放：整頁都擋（選單捲動區除外）
for (const t of ["gesturestart", "gesturechange", "dblclick", "contextmenu"]) document.addEventListener(t, e => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", e => { if (!e.target.closest("#moves")) e.preventDefault(); }, { passive: false });

// ---------------- 事件 → 特效、音效、震動、HUD ----------------
let toastT = 0;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); toastT = .9; }
function banner(html, cls = "") { const b = $("#banner"); b.className = ""; b.innerHTML = html; void b.offsetWidth; b.className = "show " + cls; }
function events(s, live) {
  for (const e of s.events) {
    R.onEvent(e, s, 0);
    if (!live) continue;
    const me = e.i === 0;
    switch (e.type) {
      case "swing": sfx.play("swing"); break;
      case "heavy": sfx.play("heavy"); break;
      case "hit": sfx.play("hit", Math.min(1, e.dmg / 14)); if (e.sp > 900) sfx.play("boom"); if (e.to === 0) haptic(e.sp > 600 ? 40 : 18); else if (me) haptic(10); bump(e.to); break;
      case "parry": sfx.play("parry"); if (e.i === 0) haptic(25); break;
      case "block": sfx.play("block"); break;
      case "guardBreak": sfx.play("boom"); break;
      case "tile": sfx.play("tile"); break;
      case "crash": sfx.play("hit", .7); break;
      case "quake": case "boom": sfx.play("boom"); break;
      case "cast": sfx.play(e.el === "fire" ? "pop" : e.el === "ice" ? "ice" : "zap"); break;
      case "bolt": case "strike": sfx.play("zap"); break;
      case "pop": case "clash": sfx.play("pop"); break;
      case "burst": sfx.play("burst"); break;
      case "jump": if (me) sfx.play("jump"); break;
      case "dash": sfx.play("dash"); break;
      case "charge": if (me) sfx.play("charge"); break;
      case "chargeFull": case "techReady": if (me) sfx.play("full"); break;
      case "frozen": case "shatter": sfx.play("ice"); break;
      case "chase": sfx.play("chase"); break;
      case "ult": sfx.play("ult"); banner(`${e.name}<small>${me ? "1P" : "CPU"}・終極術式</small>`, "ult"); break;
      case "ko": sfx.play("ko"); haptic(60); banner(e.i === 0 ? "被轟飛！" : "KO！"); break;
      case "deny": if (me) { sfx.play("deny"); const b = { mana: "tec", qi: "qi", cd: null }[e.what] || (s.f[0].cd.burst > 0 ? "qi" : "tec"); const el = btnEl[b]; el.classList.remove("deny"); void el.offsetWidth; el.classList.add("deny"); toast(e.what === "mana" ? "術力不足（按住氣可以聚氣）" : e.what === "qi" ? `氣不足（要 ${C.qi.burstCost}）` : "冷卻中"); } break;
      case "over": S.endT = 1.6; break;
    }
  }
  s.events.length = 0;
}
function bump(i) { const p = $("#c" + i + " .pct"); p.classList.remove("bump"); void p.offsetWidth; p.classList.add("bump"); }

// ---------------- HUD：只在數值變了才寫 DOM ----------------
let hudCache = {};
const set = (key, v, fn) => { if (hudCache[key] !== v) { hudCache[key] = v; fn(v); } };
function hud() {
  if (!sim) return;
  for (const i of [0, 1]) {
    const f = sim.f[i], c = $("#c" + i);
    set("p" + i, Math.floor(f.dmg), v => { c.querySelector(".pct b").textContent = v; c.style.setProperty("--heat", Math.min(1, v / 150).toFixed(2)); });
    set("s" + i, f.stocks, v => { c.querySelector(".stocks").innerHTML = Array.from({ length: C.STOCKS }, (_, k) => `<i class="${k < v ? "" : "lost"}"></i>`).join(""); });
    set("m" + i, Math.round(f.mana), v => c.querySelector(".mana i").style.setProperty("--v", v / 100));
    set("q" + i, Math.round(f.qi), v => { c.querySelector(".qi i").style.setProperty("--v", v / 100); c.querySelector(".qi").classList.toggle("full", v >= C.qi.max); });
  }
  const f = sim.f[0], T = C.tech;
  const btn = (b, key, v, fn) => set(b + key, v, fn);
  btn("tec", "cd", (f.cd.tech / T.cd).toFixed(2), v => btnEl.tec.style.setProperty("--cd", v));
  btn("tec", "low", f.mana < T.cost && !f.ultReady(), v => btnEl.tec.classList.toggle("low", v));
  btn("tec", "ult", f.ultReady(), v => btnEl.tec.classList.toggle("ult", v));
  const tk = f.state === "techCharge" ? Math.min(1, f.t / (f.ultReady() ? T.ultHold : T.chargePlus)) : -1;
  btn("tec", "ring", tk.toFixed(2), v => { btnEl.tec.classList.toggle("showring", v >= 0); btnEl.tec.style.setProperty("--fill", Math.max(0, v)); });
  btn("qi", "cd", (f.cd.burst / C.qi.burstCd).toFixed(2), v => btnEl.qi.style.setProperty("--cd", v));
  btn("qi", "low", f.qi < C.qi.burstCost, v => btnEl.qi.classList.toggle("low", v));
  btn("qi", "ring", (f.state === "gather" ? f.mana / 100 : f.qi / 100).toFixed(2), v => { btnEl.qi.classList.add("showring"); btnEl.qi.style.setProperty("--fill", v); });
  btn("def", "cd", (f.cd.parry / C.defend.parryCd).toFixed(2), v => btnEl.def.style.setProperty("--cd", v));
  btn("def", "ring", f.state === "guard" ? (f.guard / C.defend.guardMax).toFixed(2) : "-", v => { btnEl.def.classList.toggle("showring", v !== "-"); if (v !== "-") btnEl.def.style.setProperty("--fill", v); });
  const ck = f.state === "charge" ? Math.min(1, f.charge / C.attack.heavy.chargeFull) : -1;
  btn("atk", "ring", ck.toFixed(2), v => { btnEl.atk.classList.toggle("showring", v >= 0); btnEl.atk.style.setProperty("--fill", Math.max(0, v)); btnEl.atk.style.setProperty("--rc", v >= 1 ? "#fff" : "#ffd34a"); });
  btn("atk", "chase", f.chaseT > 0, v => btnEl.atk.classList.toggle("chase", v));
}
function result() {
  const win = sim.over === 0, f = sim.f[0];
  S.screen = "result"; input.enabled = false; input.reset(); document.body.className = "menu";
  $("#rt").textContent = win ? "勝利！" : "敗北…";
  $("#rs").textContent = `${NAME[f.el]} vs ${NAME[sim.f[1].el]}（電腦・${LEVELS[S.lv].name}）`;
  $("#rstats").innerHTML = [["最大連段", f.stats.maxCombo], ["命中", f.stats.hits], ["打碎地形", f.stats.tiles + " 格"], ["彈反", f.stats.parries], ["追擊", f.stats.chases], ["終極", f.stats.ults]].map(([k, v]) => `<li>${k}<b>${v}</b></li>`).join("");
  show("result");
}

// ---------------- 主迴圈：畫面跟著螢幕刷新，模擬固定 60Hz ----------------
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  perf.sample(dt);
  if (toastT > 0 && (toastT -= dt) <= 0) $("#toast").classList.remove("show");
  if (S.screen === "play" && sim && !S.paused) {
    if (S.countdown > 0) {
      S.countdown -= dt; const n = Math.ceil(S.countdown / .7);
      if (n !== S.lastCount) { S.lastCount = n; if (n >= 1 && n <= 3) { banner(String(n)); sfx.play("tick"); } else if (n <= 0) { banner("開打！"); sfx.play("go"); } }
    } else {
      acc += dt; let n = 0;
      while (acc >= C.STEP && n < 6) {
        sim.step([input.cmd(), ai.update(sim, C.STEP)]);
        if (S.lv === "dummy") for (const f of sim.f) if (f.stocks < 2) f.stocks = C.STOCKS;   // 木樁＝練習模式：命打不完
        events(sim, true); acc -= C.STEP; n++;
      }
      if (n === 6) acc = 0;
      if (S.coachT > 0 && (S.coachT -= dt) <= 0 || (S.coachT > 0 && sim.f[0].stats.hits >= 3)) { S.coachT = 0; $("#coach").hidden = true; localStorage.setItem("rift.coach", "1"); }
      if (S.endT > 0 && (S.endT -= dt) <= 0) result();
    }
    R.draw(sim, dt, { me: 0 }); hud();
  } else if (sim) R.draw(sim, S.paused ? 0 : dt, { me: 0 });
  else {
    // 選單背景：兩台電腦自己打（示範）
    if (!demo || demo.sim.over >= 0 || demo.t > 70) { const s = new Sim({ p0: ELEMENTS[(Math.random() * 3) | 0], p1: ELEMENTS[(Math.random() * 3) | 0], seed: (Math.random() * 1e9) | 0 }); demo = { sim: s, ai: [new AI("hard", 0), new AI("normal", 1)], t: 0, acc: 0 }; R.reset(); }
    demo.acc += dt; demo.t += dt; let n = 0;
    while (demo.acc >= C.STEP && n < 4) { demo.sim.step([demo.ai[0].update(demo.sim, C.STEP), demo.ai[1].update(demo.sim, C.STEP)]); events(demo.sim, false); demo.acc -= C.STEP; n++; }
    if (n === 4) demo.acc = 0;
    R.draw(demo.sim, dt, { me: -1 });
  }
}
requestAnimationFrame(frame);

// 給自動測試看狀態用（不影響遊戲）
window.__rift = { get sim() { return sim; }, get screen() { return S.screen; }, get paused() { return S.paused; }, get tier() { return R.tier; }, input, start, pause, resume, S, setAI: lv => { ai = new AI(lv, 1); } };
