/* 武器庫：耐久、裂開、最後一擊、補貨。
   勾到武器 → 掛在鏈子上打連招 → 耐久歸零裂開 → 丟出去爆掉 → 換下一把。 */
import { G, clamp, rnd, sgn, pick } from "./ctx.js";
import { T } from "./tuning.js";
import { C, MASK, setFilter } from "./physics.js";
import * as L from "./level.js";

export const ARMS = { hammer: { n: "巨錘", dur: 8, col: "#ff702e" }, axe: { n: "巨斧", dur: 12, col: "#ef3154" }, shield: { n: "圓盾", dur: 11, col: "#49FFE1" } };
const SOLID = MASK.SOLID & ~C.PLAYER & ~C.ENEMY; // 打人由連招和掃擊判定，不靠硬碰硬，才不會把人撞到亂彈
export const maxDur = t => Math.max(1, Math.round(ARMS[t].dur * T.durab));
export class Arsenal {
  constructor() { this.reset(); }
  reset() { this.t = 0; this.last = ""; this.wait = 0; }
  name(p) { return ARMS[p.type].n; }
  // 拿在手上時不跟世界碰撞，自由甩的時候才會
  ghost(p, on) { if (p.body) setFilter(p.body, C.PROP, on ? 0 : SOLID); }
  wear(p, n = 1) {
    if (p.broken || T.infDur) return; p.dur = Math.max(0, p.dur - n); p.worn = .3;
    if (p.dur === 2) { G.hud.say("快壞了"); G.audio.creak(p.x); }
    if (p.dur <= 0) { p.broken = true; G.audio.crack(1, p.x); G.fx.sparks(p.x, p.y, 14, 0, -1, 420, "#ffd0a0"); G.fx.ring(p.x, p.y, 80, "#FF702E"); G.hud.say("裂開了，丟出去！"); }
  }
  // 往瞄準方向丟。裂開的會在第一下撞擊爆掉
  throw() {
    const K = G.chain, p = K.tgt; if (!K.armed || !p?.body) return; const A = K.att, a = G.combo.aimDir(), s = (p.broken ? 2900 : 2300) * Math.sqrt(T.throwForce / 1.7) / Math.pow(Math.max(1, A.load), .12), P = G.player, c = Math.cos(a), n = Math.sin(a);
    G.combo.cancel(); P.aimF = sgn(c); P.aimHold = .35; P.pushX = clamp(P.pushX - c * 160, -500, 500);
    p.body.setTransform({ x: P.x + c * 60, y: P.y - 16 + n * 50 }, p.body.getAngle()); p.cx = undefined; K.letGear(); this.ghost(p, true); p.final = p.broken; p.flying = 1.1; p.fx = P.x; p.fy = P.y - 16;
    A.launch(c * s, n * s); p.body.setGravityScale(p.final ? .12 : .4); p.body.setAngularVelocity(sgn(c) * (p.type === "hammer" ? 16 : 28)); p.boost = p.final ? 1.4 : 1;
    G.audio.whoosh(1); G.fx.streak(P.x, P.y - 14, c * s, n * s); G.cam.lead(c * s); G.game.score(p.final ? "最後一擊" : "丟出武器", 30);
  }
  // 碎成一地，範圍震傷。不會傷到自己
  shatter(p, x = p.x, y = p.y) {
    if (p.dead) return; const k = Math.sqrt(p.massF) / 1.6 + .3, R = 150 + 50 * k; this.last = p.type; p.dead = true; const a = p.body.getAngle(), v = p.body.getLinearVelocity(); G.phys.destroy(p.body); p.body = null; if (G.chain.tgt === p) G.chain.retract();
    const tw = p.tex.width, th = p.tex.height; for (let i = 0; i < 6; i++) { const w = rnd(16, 28), h = rnd(14, 24); G.destr.addDebris(x + rnd(-20, 20), y + rnd(-20, 10), a + rnd(-1, 1), w, h, p.tex, rnd(0, tw - 14) | 0, rnd(0, Math.min(th, 26) - 12) | 0, clamp(v.x * .1, -200, 200) + rnd(-260, 260), -rnd(80, 300)); }
    for (const e of [...G.enemies.list]) { const dx = e.x - x, d = Math.hypot(dx, e.y - y); if (d < R + 20 && !e.gone) { const f = 1 - d / (R + 90); G.combat.hurt(e, 110 * k * f * T.gearDmg, sgn(dx || v.x) * 560 * f * k, -320 * f, { force: true, src: "shatter" }); } }
    for (const q of [...G.destr.pieces]) if (!q.dead) { const c = q.body.getPosition(), dx = Math.max(0, Math.abs(c.x - x) - q.w / 2), dy = Math.max(0, Math.abs(c.y - y) - q.h / 2), d = Math.hypot(dx, dy); if (d < R * .7) G.destr.damage(q, 120 * k * (1 - d / R) * T.gearStruct * T.impactMul, x, y, sgn(c.x - x) * 400, 0); }
    for (const q of [...G.destr.props]) if (!q.dead && q !== p && !q.gear && Math.hypot(q.x - x, q.y - y) < R) G.destr.hitProp(q, 40, sgn(q.x - x) * 420, -260);
    const col = ARMS[p.type].col; G.fx.shock(x, y, R); G.fx.flash(x, y, R * 1.5, col, .3); G.fx.ring(x, y, R * .8, col); G.fx.sparks(x, y, 26, 0, -.4, 760, col); G.fx.dust(x, y, 10, 60); G.fb.hit("blast", x, y, sgn(v.x), 0, clamp(k * .8, .7, 1.1)); G.audio.boom(.6, x); G.audio.metal(1, x); G.audio.glass(x); G.game.score("武器爆裂", 110);
  }
  // 飛行中只用路線判斷撞牆，不跟地板摩擦，才不會一出手就蹭到地彈開
  fly(p, h) {
    p.flying -= h; const c = p.body.getWorldCenter(), v = p.body.getLinearVelocity(), hit = G.phys.ray(p.fx, p.fy, c.x + v.x * h, c.y + v.y * h, C.STATIC | C.PIECE, d => !d.oneWay && !d.dyn); p.fx = c.x; p.fy = c.y;
    if (hit) { if (p.final) return this.shatter(p, hit.x, hit.y); let thru = false; if (hit.data.kind === "piece" && hit.data.type !== "floor") thru = G.destr.damage(hit.data, 70 * G.chain.spec(p).structureDamage * T.gearStruct * T.impactMul, hit.x, hit.y, v.x * .5, 0); G.fb.hit("wall", hit.x, hit.y, hit.nx, hit.ny, .8); G.fx.sparks(hit.x, hit.y, 10, hit.nx, hit.ny, 460, "#ffc66b"); G.audio.metal(.8, hit.x); this.wear(p, 1); if (p.broken) { p.final = true; return this.shatter(p, hit.x, hit.y); } if (thru) return p.body.setLinearVelocity({ x: v.x * .7, y: v.y * .7 }); return this.land(p, hit); }
    if (p.flying <= 0) p.final ? this.shatter(p) : this.land(p);
  }
  land(p, hit) { p.flying = 0; this.ghost(p, false); p.body.setGravityScale(1); const v = p.body.getLinearVelocity(); if (hit) { p.body.setTransform({ x: p.x + hit.nx * 40, y: p.y + hit.ny * 40 }, p.body.getAngle()); p.cx = undefined; p.body.setLinearVelocity({ x: hit.nx * 90 + v.x * (hit.nx ? 0 : .15), y: hit.ny * 60 }); p.body.setAngularVelocity(p.body.getAngularVelocity() * .2); } else p.body.setLinearVelocity({ x: v.x * .3, y: v.y * .3 }); }
  update(h) { // 場上永遠留幾把可以換；補的會避開剛用壞的那種
    for (const p of [...G.destr.props]) if (p.gear && !p.dead) { if (p.worn > 0) p.worn -= h; if (p.flying > 0 && p.body) this.fly(p, h); }
    if ((this.t -= h) > 0) return; this.t = .4; const F = G.destr.props.filter(p => p.gear && !p.dead && !p.broken && p !== G.chain.tgt && p !== G.chain.bag?.o);
    if (F.length >= T.gearField) { this.wait = 0; return; } if ((this.wait += .4) < 2) return; this.wait = 0;
    const n = t => F.filter(p => p.type === t).length + (t === this.last ? .5 : 0) + rnd(.3), type = Object.keys(ARMS).sort((a, b) => n(a) - n(b))[0], px = G.player.x, X = L.SPAWNS.filter(x => Math.abs(x - px) > 150 && !F.some(p => Math.abs(p.x - x) < 90)).sort((a, b) => Math.abs(a - px) - Math.abs(b - px)), x = pick(X.length ? X.slice(0, 3) : L.SPAWNS);
    this.drop(type, x, L.GROUND - 460);
  }
  drop(type, x, y, vx = 0, vy = 0) { const p = G.destr.addProp(type, x, y); p.home = [x, L.GROUND - 60]; p.body.setLinearVelocity({ x: vx, y: vy }); G.fx.ring(x, y, 70, ARMS[type].col); G.fx.flash(x, y, 160, ARMS[type].col, .3); return p; }
}
