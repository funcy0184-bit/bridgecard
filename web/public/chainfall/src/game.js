// 遊戲主迴圈：時間（頓幀、慢動作）、撞擊回饋總管、節奏與計分。
import { G, clamp } from "./ctx.js";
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

export class Game {
  constructor(el) {
    G.game = this; this.el = el;
    Object.assign(this, { stop: 0, stopCd: 0, slowT: 0, slowK: 1, rhythm: 0, rhythmT: 0, side: "", act: 0, lastAct: -1, kills: 0, ca: 0, energy: 0, avg: 1 / 60, last: 0 });
    G.phys = new PhysicsWorld();
    for (const [x, y, w, h] of L.SOLIDS) { const b = G.phys.staticBox(x, y, w, h, { kind: "static" }); if (y === 0 && w === L.W) G.ceil = b; }
    for (const [x, y, w, h] of L.PLATFORMS) G.phys.staticBox(x, y, w, h, { kind: "static", oneWay: true, top: y });
    G.cam = new CameraSystem(); G.fx = new ParticleSystem(); G.audio = new AudioSystem();
    G.destr = new DestructionSystem(); G.destr.buildAll();
    G.player = new Player(); G.chain = new ChainWeapon(); G.spear = new SpearWeapon(); G.combat = new Combat(); G.enemies = new EnemyManager();
    G.render = new Renderer(el.cv); G.input = new InputManager(el.cv); G.mobile = new MobileControls(el.touch, el.cv); G.hud = new Hud(el.hud); G.debug = new DebugPanel(el.dbg);
    G.player.animate(.016); G.enemies.reset(); G.cam.snap();
  }
  start() { this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); }
  actionId() { return ++this.act; }
  // 左右手交替：同一招打中多人只算一次，連用同一手就歸零
  rhythmHit(side, id) {
    if (id === this.lastAct) return; this.lastAct = id;
    if (this.side && side !== this.side) { this.rhythm = Math.min(8, this.rhythm + 1); if (this.rhythm > 1) G.audio.pop(this.rhythm); } else this.rhythm = 0;
    this.side = side; this.rhythmT = 3.2;
  }
  stopFor(t) { t *= T.hitstop; if (this.stopCd > 0 && t < .07) return; this.stop = Math.min(.12, Math.max(this.stop, t)); this.stopCd = .13; } // 一次打到十個人也只頓一次
  slow(t, k) { if (T.slowmo <= 0) return; this.slowT = Math.max(this.slowT, t * T.slowmo); this.slowK = k; }
  // 所有撞擊回饋都走這裡，k 是強度 0..1.4
  impact(x, y, nx, ny, k) {
    k *= T.impact; this.energy = Math.max(this.energy, k);
    this.stopFor(k < .45 ? .022 : k < .9 ? .055 : .088);
    G.cam.shake(1.5 + k * 7, nx, ny); G.cam.punch(nx * k * 12, ny * k * 12);
    G.fx.flash(x, y, 70 + k * 130, "#FFF1C5", .1 + k * .06);
    if (k > .9) { this.ca = Math.max(this.ca, k * .8); if (Q().fx) G.fx.speedLines(Math.atan2(ny, nx)); }
  }
  score(n, p) { G.hud.add(n, p); }
  chainHit(n) { if (n < 2) { this.score("撞倒", 20); return; } this.score("連環撞", 25 * n); G.audio.pop(n * 2); if (n >= 3) this.slow(.35, .45); }
  onCollapse(p) { G.cam.collapse(p.x, p.y); this.score("大樓崩塌", 260); this.slow(.6, .5); }
  rebuild() { G.destr.buildStructures(); G.destr.clearDebris(); }
  reset() { G.chain.reset(); G.spear.reset(); G.destr.clearDebris(); G.destr.buildAll(); G.player.respawn(); G.enemies.reset(); G.cam.snap(); this.rhythm = 0; this.side = ""; }
  pause(v) { if (G.paused === v) return; G.paused = v; this.el.pause.hidden = !v; G.audio.vol(); if (!v) this.last = performance.now(); }
  key(c) {
    if (c === "Escape") return this.pause(!G.paused); if (c === "F1" || c === "Tab") return G.debug.toggle(); if (G.paused) return this.pause(false);
    if (c === "KeyR") this.reset(); if (c === "KeyE") G.enemies.spawnNear(false); if (c === "KeyT") G.enemies.spawnNear(true); if (c === "KeyB") this.rebuild(); if (c === "KeyM") { T.mute = !T.mute; G.audio.vol(); G.debug.sync(); }
  }
  step(h) {
    G.time += h; G.input.update();
    G.player.update(h); G.spear.update(h); G.chain.update(h); G.enemies.update(h); G.destr.update(h);
    G.phys.step(h); G.combat.update(h);
    if (G.chain.held && !G.chain.tgt?.body) G.chain.retract();
    G.player.animate(h); for (const e of G.enemies.list) if (!e.gone) e.draw(h);
    if (this.rhythmT > 0 && (this.rhythmT -= h) <= 0) { this.rhythm = 0; this.side = ""; }
  }
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = clamp((now - this.last) / 1000, .001, .1); this.last = now;
    if (Math.abs(raw - this.avg) < this.avg * .35) this.avg += (raw - this.avg) * .08; else this.avg += (raw - this.avg) * .02;
    const dt = Math.abs(raw - this.avg) < this.avg * .35 ? this.avg : raw, t0 = performance.now(); // 把螢幕更新的小抖動抹平
    if (G.paused || this.portrait) { G.render.frame(dt); return; }
    if (this.stopCd > 0) this.stopCd -= dt;
    let ts = T.timeScale; if (this.slowT > 0) { this.slowT -= dt; ts *= this.slowK; }
    if (this.stop > 0) { this.stop -= dt; ts = 0; G.input.update(); }
    if (ts > 0) { const s = Math.min(dt, .05) * ts, n = clamp(Math.ceil(s * Q().hz * .98), 1, 4); for (let i = 0; i < n; i++) this.step(s / n); }
    G.fx.update(dt * Math.max(ts, .12)); G.cam.update(dt); this.ca = Math.max(0, this.ca - dt * 5); this.energy = Math.max(0, this.energy - dt * 1.4);
    G.hud.update(dt); G.render.frame(dt); G.debug.update(raw, performance.now() - t0);
  }
}
