// 遊戲主迴圈：時間（頓幀、慢動作）、撞擊回饋總管、節奏與計分。
import { G, clamp, lerp } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { PhysicsWorld } from "./physics.js";
import * as L from "./level.js";
import { DestructionSystem } from "./destruct.js";
import { Player } from "./player.js";
import { ChainWeapon } from "./chain.js";
import { SpearWeapon } from "./spear.js";
import { EnemyManager } from "./enemy.js";
import { Combat } from "./combat.js";
import { ParticleSystem } from "./fx.js";
import { CameraSystem } from "./camera.js";
import { AudioSystem } from "./audio.js";
import { InputManager } from "./input.js";
import { MobileControls } from "./mobile.js";
import { Renderer } from "./render.js";
import { Hud } from "./hud.js";
import { DebugPanel } from "./debug.js";
import { ImpactFeedback } from "./impact.js";
import { snap, begin, end } from "./interp.js";

export class Game {
  constructor(el) {
    G.game = this; this.el = el;
    Object.assign(this, { slowT: 0, slowK: 1, acc: 0, rhythm: 0, rhythmT: 0, side: "", act: 0, lastAct: -1, kills: 0, avg: 1 / 60, last: 0 });
    G.alpha = 1; G.fb = new ImpactFeedback(); G.phys = new PhysicsWorld();
    for (const [x, y, w, h] of L.SOLIDS) { const b = G.phys.staticBox(x, y, w, h, { kind: "static" }); if (y === 0 && w === L.W) G.ceil = b; }
    for (const [x, y, w, h] of L.PLATFORMS) G.phys.staticBox(x, y, w, h, { kind: "static", oneWay: true, top: y });
    G.cam = new CameraSystem(); G.fx = new ParticleSystem(); G.audio = new AudioSystem();
    G.destr = new DestructionSystem(); G.destr.buildAll();
    G.player = new Player(); G.chain = new ChainWeapon(); G.spear = new SpearWeapon(); G.combat = new Combat(); G.enemies = new EnemyManager();
    G.render = new Renderer(el.cv); G.input = new InputManager(el.cv); G.mobile = new MobileControls(el.touch, el.cv); G.hud = new Hud(el.hud); G.debug = new DebugPanel(el.dbg);
    G.player.animate(.016); G.enemies.reset(); G.cam.snap(); G.fx.warm();
  }
  start() { this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); }
  actionId() { return ++this.act; }
  // 左右手交替：同一招打中多人只算一次，連用同一手就歸零
  rhythmHit(side, id) {
    if (id === this.lastAct) return; this.lastAct = id;
    if (this.side && side !== this.side) { this.rhythm = Math.min(8, this.rhythm + 1); if (this.rhythm > 1) G.audio.pop(this.rhythm); } else this.rhythm = 0;
    this.side = side; this.rhythmT = 3.2;
  }
  slow(t, k) { if (T.slowmo <= 0) return; this.slowT = Math.max(this.slowT, t * T.slowmo); this.slowK = k; }
  score(n, p) { G.hud.add(n, p); }
  chainHit(n) { this.score(n < 2 ? "撞倒" : "連環撞", n < 2 ? 20 : 25 * Math.min(n, 6)); if (n > 1) G.audio.pop(n * 2); }
  onCollapse(p) { G.cam.collapse(p.x, p.y); G.fb.hit("collapse", p.x, p.y, 0, 1, 1); this.score("大樓崩塌", 260); this.slow(.3, .7); }
  spawnGear(type) { const p = G.player, x = clamp(p.x + p.f * 130, 170, 3830); G.destr.addProp(type, x, p.y - 110); G.fx.ring(x, p.y - 110, 70, "#49FFE1"); }
  rebuild() { G.destr.buildStructures(); G.destr.clearDebris(); }
  resetObjects() { G.chain.drop(); G.destr.clearDebris(); G.destr.buildProps(); }
  reset() { G.chain.reset(); G.spear.reset(); G.fb.reset(); this.acc = 0; G.destr.clearDebris(); G.destr.buildAll(); G.player.respawn(); G.enemies.reset(); G.cam.snap(); this.rhythm = 0; this.side = ""; }
  pause(v) { if (G.paused === v) return; G.paused = v; this.el.pause.hidden = !v; G.audio.vol(); if (!v) this.last = performance.now(); }
  key(c) {
    if (c === "Escape") return this.pause(!G.paused); if (c === "F1" || c === "Tab") return G.debug.toggle(); if (G.paused) return this.pause(false);
    if (c === "KeyR") this.reset(); if (c === "KeyE") G.enemies.spawnNear(false); if (c === "KeyT") G.enemies.spawnNear(true); if (c === "KeyB") this.rebuild(); const gear = { Digit1: "hammer", Digit2: "axe", Digit3: "shield" }[c]; if (gear) this.spawnGear(gear);
    if (c === "KeyM") { T.mute = !T.mute; G.audio.vol(); G.debug.sync(); }
  }
  step(h) { // 固定步長的一步
    snap(); G.player.x0 = G.player.x; G.player.y0 = G.player.y; G.destr.snap();
    G.time += h; G.input.update();
    G.player.update(h); G.spear.update(h); G.chain.update(h); G.enemies.update(h); G.destr.update(h);
    G.phys.step(h); G.combat.update(h);
    if (G.chain.held && !G.chain.att?.alive) G.chain.retract();
    G.player.animate(h); for (const e of G.enemies.list) if (!e.gone) e.draw(h);
    if (this.rhythmT > 0 && (this.rhythmT -= h) <= 0) { this.rhythm = 0; this.side = ""; }
  }
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = clamp((now - this.last) / 1000, .001, .1); this.last = now;
    this.avg += (raw - this.avg) * (Math.abs(raw - this.avg) < this.avg * .35 ? .08 : .02);
    const dt = Math.abs(raw - this.avg) < this.avg * .35 ? this.avg : raw, t0 = performance.now(); // 把螢幕更新的小抖動抹平
    if (G.paused || this.portrait) { this.draw(dt); return; }
    G.fb.update(dt);
    let ts = T.timeScale; if (this.slowT > 0) { this.slowT -= dt; ts *= this.slowK; }
    const held = G.fb.take(dt); // 頓幀只是少走這段時間，之後不補算；輸入事件照收
    const H = Q().step, max = T.maxSteps; this.acc = Math.min(this.acc + (dt - held) * ts, H * max); let n = 0;
    while (this.acc >= H && n < max && G.fb.left <= 0) { this.step(H); this.acc -= H; n++; }
    G.alpha = T.interp ? clamp(this.acc / H, 0, 1) : 1; const t1 = performance.now();
    const p = G.player; p.rx = Math.abs(p.x - p.x0) > 260 ? p.x : lerp(p.x0, p.x, G.alpha); p.ry = Math.abs(p.y - p.y0) > 260 ? p.y : lerp(p.y0, p.y, G.alpha);
    G.fx.update(dt * Math.max(ts, .12)); G.cam.update(dt); G.hud.update(dt); this.draw(dt);
    G.debug.update(raw, t1 - t0, performance.now() - t1);
  }
  draw(dt) { begin(G.alpha); try { G.render.frame(dt); } finally { end(); } }
}
