// 《CHAINRUN 鎖鏈狂奔》主流程：標題（自動示範）→ 跑 → 結算 → 立刻再跑
import { clamp, lerp } from "./base.js";
import { Sim, aimFor, drive, pilot } from "./sim.js";
import { T, M, HALF } from "./tune.js";
import { ZONES } from "./art.js";
import { Renderer, ZLEN } from "./render.js";
import { Hero } from "./actor.js";
import { Fx } from "./fx.js";
import { Sound } from "./audio.js";
const $ = i => document.getElementById(i), H = 1 / 120, KEY = "chainrun.v1", DEMO = () => ({ release: .6 + Math.random() * .25, late: 0 });
const save = { best: 0, tut: 0, mute: false }; try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* 沒存過 */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 無痕模式就只記這一次 */ } };
class Game {
  constructor() {
    this.R = new Renderer($("cv")); this.fx = new Fx(); this.hero = new Hero(); this.snd = new Sound(); this.snd.mute = save.mute; this.cam = { x: 0, y: 0, z: 1 }; this.q = []; this.down = new Set(); this.mode = "title"; this.ptr = null; this.start(true); this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
  }
  start(demo) {
    this.demo = demo; this.s = new Sim((Math.random() * 1e9 | 0) + 1); this.s.touchy = this.ptr?.touch || false; this.at = null; this.R.foes.clear(); this.fx.clear(); this.acc = 0; this.stop = 0; this.slowT = 0; this.q.length = 0; this.want = false; this.overT = 0; this.passed = false; this.zoneN = 0; this.foot = 0; this.hero.reset(this.s.x, this.s.y); this.best0 = save.best; this.follow(1, true); this.shown = {};
    document.body.className = demo ? "title" : "run"; $("over").hidden = true; $("rec").textContent = save.best ? `最遠紀錄 ${save.best} 公尺` : ""; $("best").className = ""; $("best").textContent = save.best ? `最遠 ${save.best}` : ""; $("hint").hidden = $("warn").hidden = true; for (const i of ["combo", "say"]) $(i).className = "";
  }
  // ---- 輸入：整個畫面就是一顆按鈕 ----
  press(id) { this.snd.start(); if (this.mode === "pause") return this.pause(false); if (this.mode === "title") { this.mode = "run"; this.start(false); return; } if (this.mode === "over") { if (this.overT > .4) { this.mode = "run"; this.start(false); } return; } if (this.down.size) this.q.push(null); this.down.add(id); this.q.push(this.point()); }
  // 指標在畫面上的位置 → 世界裡的位置。用鍵盤時沿用滑鼠方向，沒有滑鼠就射前上方
  point() { const p = this.ptr, s = this.s, c = this.cam, R = this.R; return p ? { x: c.x + p.x / innerWidth * R.vw / c.z, y: c.y + p.y / innerHeight * R.vh / c.z } : { x: s.x + 270, y: s.y - 290 }; }
  lift(id) { if (!this.down.delete(id) || this.down.size) return; this.q.push(null); }
  letAll() { if (this.down.size) { this.down.clear(); this.q.push(null); } }
  pause(v) { if (v && this.mode !== "run") return; this.mode = v ? "pause" : "run"; $("pause").hidden = !v; this.snd.paused = v; this.snd.set(); if (v) this.letAll(); this.last = performance.now(); }
  follow(h, snap) { // 鏡頭：人在左邊三成，速度越快拉得越遠，前面才看得到
    const s = this.s, c = this.cam, R = this.R, k = clamp((s.speed - 520) / 1000, 0, 1), z = 1 / (1 + k * .35), E = t => snap ? 1 : 1 - Math.exp(-h / t); c.z += (z - c.z) * E(z < c.z ? .5 : .9); const w = R.vw / c.z, hh = R.vh / c.z, y = this.ry ?? s.y; c.x = (this.rx ?? s.x) - w * (R.tall ? .24 : .27);
    const cy = lerp(clamp(y, -100, 900), 520, .34) - (R.tall ? 0 : 26) - (R.tall ? hh * .06 : 0); this.cy = snap ? cy : this.cy + (cy - this.cy) * E(.16); c.y = this.cy - hh / 2;
  }
  say(t) { const e = $("say"); e.textContent = t; e.className = ""; void e.offsetWidth; e.className = "on"; }
  event(e) {
    const s = this.s, fx = this.fx, S = this.demo ? null : this.snd;
    switch (e.k) {
      case "shoot": S?.shoot(); break;
      case "hook": S?.hook(); fx.spark(e.x, e.y, 9, "#49ffe1"); fx.ring(e.x, e.y, 60, "#49ffe1", .3); break;
      case "perfect": S?.perfect(e.n); fx.ring(e.x, e.y, 170, "#ffd36b"); fx.spark(e.x, e.y, 16, "#ffd36b", 520, s.vx * .3, s.vy * .3); fx.wave(e.x, e.y, 260, 5); this.hero.spin(); if (!this.demo) { this.slowT = .07; const c = $("combo"); c.innerHTML = e.n > 1 ? `完美 ×${e.n}` : "完美"; c.className = ""; void c.offsetWidth; c.className = "on"; this.learn(); } break;
      case "let": S?.let(); if (!this.demo) { this.say(e.early ? "太早放" : "太晚放"); this.learn(); } break;
      case "hop": S?.hop(); fx.dust(e.x, e.y + HALF, 4); break;
      case "miss": S?.let(); break;
      case "clang": S?.bonk(); fx.spark(e.x, e.y, 9, "#fff1c5", 420); if (!this.demo && e.foe) this.say("盔甲扯掉了！"); break;
      case "land": S?.land(clamp(e.v / 1500, .15, 1)); this.hero.land(e.v); fx.dust(e.x, e.y + HALF, clamp(e.v / 130, 3, 12) | 0); if (e.v > 1300) fx.shake(4); break;
      case "vault": S?.hop(); this.hero.land(500); fx.dust(e.x, e.y + HALF, 5); break;
      case "bonk": S?.bonk(); fx.shake(6); fx.dust(e.x + 14, e.y, 8); fx.spark(e.x + 14, e.y, 6, "#fff1c5"); break;
      case "orb": S?.orb(s.orbs); fx.spark(e.x, e.y, 3, "#49ffe1", 240, s.vx * .5, s.vy * .4); break;
      case "shield": S?.save(); fx.ring(e.x, e.y, 150, "#fff1c5"); if (!this.demo) this.say("魂火護身：掉下去可以救一次"); break;
      case "saved": S?.save(); fx.flash(.5); fx.ring(e.x, e.y, 320, "#fff1c5", .6); fx.wave(e.x, e.y, 420, 8); fx.spark(e.x, e.y, 26, "#fff1c5", 800); if (!this.demo) this.say("魂火救了你一次！"); break;
      case "kick": { this.R.foes.get(e.f)?.kick(e.vx, e.vy); S?.kick(e.big); fx.spark(e.x, e.y, e.big ? 22 : 10, "#ff5a6e", 620, e.vx * .3, -80); fx.ring(e.x, e.y, e.big ? 150 : 70, "#ff8a5a", .3); this.stop = e.big ? .07 : .028; fx.shake(e.big ? 8 : 3.5); if (e.big) { fx.wave(e.x, e.y, 240, 6); fx.ca = 1; } break; }
      case "block": S?.bonk(); fx.shake(7); fx.spark(e.x, e.y, 12, "#ff702e"); if (!this.demo) this.say("太慢了，撞不動"); break;
      case "boom": S?.boom(); fx.flash(.35); fx.shake(9); fx.wave(e.x, e.y, 340, 9); fx.ring(e.x, e.y, 220, "#ff702e", .5); fx.spark(e.x, e.y, 30, "#ffb14d", 900, s.vx * .4); for (let i = 0; i < 12; i++) fx.add(2, e.x + Math.random() * 60 - 30, e.y - Math.random() * 40, Math.random() * 300 - 60, -Math.random() * 260, .7, 9, i & 1 ? "#5a3550" : "#ff8a4a", -90); break;
      case "die": S?.die(); fx.shake(8); if (e.why === "tide") fx.spark(e.x, e.y, 24, "#ef3154", 700); break;
    }
  }
  learn() { if (save.tut < 3) { save.tut++; store(); } }
  // 前三次盪鎖鏈會放慢，直接告訴你什麼時候按、什麼時候放
teach() {
    const s = this.s, h = $("hint"); this.guide = null; if (this.demo || this.mode !== "run" || save.tut >= 3 || s.dead) { h.hidden = true; return 1; } let t = "", gold = false, k = 1;
    if (s.state === "swing") { if (this.window && s.ang > .5) { t = "放開！"; gold = true; k = .1; } else if (s.ang < .5) t = "按住不要放"; } else if (!["shoot", "zip"].includes(s.state) && !this.want) { s.plan = null; s.since = 0; if (pilot(s, () => ({ release: .6, late: 0 }))) { t = "往框框射，按住！"; k = .08; this.guide = aimFor(s); } s.plan = null; }
    h.hidden = !t; if (t && h.textContent !== t) h.textContent = t; h.className = gold ? "gold" : ""; return k;
  }
  frame(now) {
    requestAnimationFrame(t => this.frame(t)); const raw = clamp((now - this.last) / 1000, .001, .05); this.last = now; if (this.mode === "pause") return this.draw(0);
    const s = this.s, run = this.mode === "run"; this.window = s.prime; let k = this.teach(); if (this.slowT > 0) { this.slowT -= raw; k = Math.min(k, .45); } if (s.dead) k = Math.min(k, this.deadT < .25 ? .25 : 1); let dt = raw * k; if (this.stop > 0) { this.stop -= raw; dt = 0; }
    this.acc = Math.min(this.acc + dt, H * 8); while (this.acc >= H) { this.acc -= H; if (!this.demo && this.q.length) { const p = this.q.shift(); this.want = !!p; if (p) this.at = p; } if (s.dead) { s.px = s.x; s.py = s.y; if (s.dead === "fall") { s.vy += T.gravity * H; s.y = Math.min(1500, s.y + s.vy * H); s.x += s.vx * H; } } else if (this.demo) drive(s, H, DEMO); else s.step(H, this.want, this.at?.x, this.at?.y); for (const e of s.events) this.event(e); s.events.length = 0; }
    const a = this.acc / H; this.rx = lerp(s.px, s.x, a); this.ry = lerp(s.py, s.y, a); if (dt) this.hero.step(dt, s, this.rx, this.ry); this.follow(raw);
    if (s.ground && !s.dead && (this.foot += dt * s.vx) > 78) { this.foot = 0; if (!this.demo) this.snd.foot(clamp(s.vx / 1400, 0, 1)); if (s.vx > 620) this.fx.dust(s.x - 10, s.y + HALF, 1); } this.fx.update(dt || raw * .2); this.R.timeK = dt / raw;
    if (s.dead) { this.deadT = (this.deadT || 0) + raw; if (this.demo) { if (this.deadT > .9) { this.deadT = 0; this.start(true); } } else if (run && this.deadT > .75) this.over(); } else this.deadT = 0; if (this.mode === "over") this.overT += raw;
    this.snd.update(clamp((s.speed - 450) / 950, 0, 1), s.combo, run && !s.dead, !s.ground); if (run) this.hud(); this.draw(raw);
  }
  draw(dt) { this.R.frame(dt, this.s, this.hero, this.fx, this.cam, { window: this.window, demo: this.demo, best: this.demo ? 0 : this.best0, guide: this.guide, look: this.mode === "run" && this.ptr && !this.ptr.touch ? this.peek() : null }); }
  peek() { const p = this.point(); return this.s.look(p.x, p.y); }
  hud() {
    const s = this.s, m = s.m | 0, o = this.shown, z = Math.floor(s.m / ZLEN); if (o.m !== m) $("m").textContent = o.m = m; const k = s.shield ? 1 : s.bank / T.save; if (o.k !== k) { o.k = k; $("orb").style.setProperty("--k", k); $("orb").className = s.shield ? "on" : ""; $("orb").lastElementChild.textContent = s.shield ? "護身" : "魂火"; }
    if (this.best0 && m > this.best0 && !this.passed) { this.passed = true; $("best").className = "new"; $("best").textContent = "新紀錄！"; this.say("超越紀錄！"); this.snd.save(); } if (z !== this.zoneN) { this.zoneN = z; this.say(ZONES[z % 4].name); } const w = s.tide < s.x - 620 || s.dead; if (o.w !== w) $("warn").hidden = o.w = w;
  }
  over() {
    const s = this.s, m = s.m | 0, rec = m > save.best; if (rec) { save.best = m; store(); } this.mode = "over"; this.overT = 0; this.letAll(); $("why").textContent = s.dead === "tide" ? "被黑潮追上了" : "掉下去了"; $("om").firstElementChild.textContent = m; const n = $("on"); n.className = rec ? "new" : ""; n.textContent = rec ? "新紀錄！" : `最遠 ${save.best}　還差 ${save.best - m} 公尺`;
    $("os").innerHTML = [[s.perfects, "完美放手"], [s.bestCombo, "最高連擊"], [s.kills, "撞飛"], [Math.round(s.top / M * 3.6), "最高時速"]].map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join(""); $("over").hidden = false; $("hint").hidden = $("warn").hidden = true;
  }
}
const move = e => { g.ptr = { x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse" }; g.s.touchy = g.ptr.touch; }, g = new Game(), KEYS = new Set(["Space", "ArrowUp", "KeyW", "KeyJ", "Enter", "ArrowRight", "KeyD"]), ui = e => e.target.closest?.("button,a");
addEventListener("pointerdown", e => { if (ui(e) || e.button > 0) return; e.preventDefault(); move(e); g.press("p" + e.pointerId); }, { passive: false }); addEventListener("pointermove", e => e.pointerType === "mouse" && move(e)); for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => { g.snd.start(); g.lift("p" + e.pointerId); }); // iPhone 要手指放開才准出聲音
 addEventListener("contextmenu", e => e.preventDefault());
addEventListener("keydown", e => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) { if (KEYS.has(e.code)) e.preventDefault(); return; } if (KEYS.has(e.code)) { if (ui(e) && (e.code === "Enter" || e.code === "Space")) return; e.preventDefault(); g.press(e.code); } else if (e.code === "Escape" || e.code === "KeyP") g.mode === "pause" ? g.pause(false) : g.pause(true); else if (e.code === "KeyR" && g.mode !== "title") { g.pause(false); g.mode = "run"; g.start(false); } else if (e.code === "KeyM") mute(); });
addEventListener("keyup", e => g.lift(e.code)); const away = () => { g.letAll(); g.pause(true); }; addEventListener("blur", away); document.addEventListener("visibilitychange", () => document.hidden && away());
const mute = () => { save.mute = g.snd.mute = !save.mute; store(); g.snd.set(); $("mu").className = save.mute ? "off" : ""; }; $("mu").className = save.mute ? "off" : ""; $("mu").onclick = () => { mute(); $("mu").blur(); }; $("pz").onclick = () => { $("pz").blur(); g.pause(g.mode !== "pause"); };
$("home").hidden = !location.pathname.startsWith("/chainrun"); // 放在自己網站上才有大廳可以回
window.__chainrun = { g, T, save };
