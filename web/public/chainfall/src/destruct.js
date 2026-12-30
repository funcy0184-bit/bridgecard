// 破壞系統：每棟樓是一張支撐關係圖。柱子撐樓板、樓板撐上面的柱子；
// 撐不住的部分變成真的會掉的剛體，摔下去又會砸壞下面。
import { G, clamp, rnd } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { Box, Circle, RopeJoint, C, MASK, setVel, addVel } from "./physics.js";
import * as L from "./level.js";
import { pieceTex } from "./art.js";
import { SPECS, TYPE, attachable } from "./attach.js";
import { snapBody } from "./interp.js";
import { ARMS, maxDur } from "./arms.js";

let uid = 1;
class Piece {
  constructor(type, x, y, w, h, hp, sup = null, extra) {
    Object.assign(this, { kind: "piece", id: uid++, type, x, y, w, h, hp, max: hp, sup, dyn: false, dead: false, shake: 0, sag: 0, cd: 0, ...extra });
    this.tex = pieceTex(type, w, h, this.id);
    this.body = G.phys.body({ type: "static", position: { x, y }, userData: this });
    this.body.createFixture({ shape: new Box(w / 2, h / 2), density: .009, friction: .7, restitution: .05, filterCategoryBits: C.PIECE, filterMaskBits: MASK.SOLID });
  }
  get stage() { const k = this.hp / this.max; return k > .8 ? 0 : k > .5 ? 1 : k > .25 ? 2 : 3; }
}
class Prop {
  constructor(type, x, y) {
    const s = { crate: [46, 46, 40, .004], barrel: [36, 50, 40, .006], hanger: [84, 56, 60, .03], hammer: [84, 124, 1, .012], axe: [92, 124, 1, .008], shield: [60, 60, 1, .01] }[type], gear = SPECS[type]?.type === TYPE.WEAPON;
    Object.assign(this, { kind: "prop", type, w: s[0], h: s[1], hp: s[2], dead: false, massF: SPECS[type]?.mass || 1.1, gear, home: [x, y], hot: 0, boost: 1, flash: 0, fuse: 0 });
    this.tex = pieceTex(type, s[0], s[1], gear ? 0 : type === "hanger" ? 7 : (x | 0) % 4);
    this.body = G.phys.body({ type: "dynamic", position: { x, y }, userData: this, linearDamping: .05, angularDamping: .4 });
    const fx = { density: s[3], friction: .6, restitution: .12, filterCategoryBits: C.PROP, filterMaskBits: MASK.SOLID };
    if (gear) { // 武器：重的一端在上，握把在下；不擋玩家走路
      fx.filterMaskBits &= ~C.PLAYER & ~C.ENEMY; fx.restitution = type === "shield" ? .2 : .05; this.dur = this.max = maxDur(type); this.broken = this.final = false; this.worn = this.flying = 0;
      const parts = { hammer: [[42, 24, 0, -38], [5, 38, 0, 24]], axe: [[44, 26, 0, -32], [4, 36, 0, 26]], shield: null }[type];
      if (parts) for (const [w, hh, cx, cy] of parts) this.body.createFixture({ ...fx, shape: new Box(w, hh, { x: cx, y: cy }, 0), density: w < 10 ? s[3] * .3 : s[3] }); else this.body.createFixture({ ...fx, shape: new Circle({ x: 0, y: 0 }, 29) });
    } else this.body.createFixture({ ...fx, shape: new Box(s[0] / 2, s[1] / 2) });
    attachable(this);
  }
  // 炸掉之後還可能被問位置，回最後一次的
  get x() { if (this.body) this.lx = this.body.getPosition().x; return this.lx ?? 0; }
  get y() { if (this.body) this.ly = this.body.getPosition().y; return this.ly ?? 0; }
}

export class DestructionSystem {
  constructor() { this.pieces = []; this.props = []; this.debris = []; this.queue = []; this.storeys = []; this.panels = []; this.collapsing = 0; }

  buildAll() { this.buildStructures(); this.buildProps(); }
  buildStructures() {
    for (const p of this.pieces) G.phys.destroy(p.body);
    this.pieces = []; this.storeys = []; this.panels = []; this.queue = [];
    const add = (...a) => { const p = new Piece(...a); this.pieces.push(p); return p; };
    for (const b of L.BUILDINGS) {
      let under = null, y = b.base;
      for (let f = 0; f < b.floors; f++) {
        const pillars = b.x.map((x, i) => add("pillar", x, y - b.ph / 2, b.pw, b.ph, b.hp, under && [under[i - 1], under[i]].filter(Boolean)));
        const sy = y - b.ph - b.sh / 2, spans = [];
        for (let i = 0; i < b.x.length - 1; i++) {
          const x0 = b.x[i] - (i ? 0 : b.over), x1 = b.x[i + 1] + (i === b.x.length - 2 ? b.over : 0);
          spans.push(add("slab", (x0 + x1) / 2, sy, x1 - x0, b.sh, b.hp * 1.1, [pillars[i], pillars[i + 1]]));
          this.panels.push({ x: (b.x[i] + b.x[i + 1]) / 2, y: y - b.ph / 2, w: b.x[i + 1] - b.x[i] - b.pw, h: b.ph, by: spans[i], low: [pillars[i], pillars[i + 1]], tex: pieceTex("panel", b.x[i + 1] - b.x[i] - b.pw, b.ph, f * 7 + i), on: true });
        }
        this.storeys.push({ pillars, spans, falling: false });
        under = spans; y -= b.ph + b.sh;
      }
    }
    for (const [x, y, w, h] of L.FLOOR_PIECES) add("floor", x, y, w, h, 130);
    let below = null;
    const s = L.STONE_WALL;
    for (let i = 0; i < s.n; i++) below = add("block", s.x, s.base - s.h * (i + .5), s.w, s.h, 80, below && [below]);
  }
  buildProps() {
    for (const p of this.props) G.phys.destroy(p.body);
    this.props = [];
    for (const [x, y] of L.CRATES) this.addProp("crate", x, y);
    for (const [x, y] of L.BARRELS) this.addProp("barrel", x, y);
    for (const [t, x, y] of L.GEAR) this.addProp(t, x, y);
    for (const [x, y, len] of L.HANGERS) {
      const p = this.addProp("hanger", x, y);
      p.top = { x, y: y - len };
      p.rope = G.phys.w.createJoint(new RopeJoint({ maxLength: len - 28, localAnchorA: { x: x - G.ceil.getPosition().x, y: y - len - G.ceil.getPosition().y }, localAnchorB: { x: 0, y: -28 } }, G.ceil, p.body));
    }
  }
  later(t, f) { this.queue.push({ t, f }); }
  snap() { for (const L of [this.props, this.debris]) for (const o of L) if (o.body) snapBody(o); for (const p of this.pieces) if (p.dyn && p.body) snapBody(p); }
  addProp(type, x, y) { const p = new Prop(type, x, y); this.props.push(p); return p; }
  clearDebris() { for (const d of this.debris) G.phys.destroy(d.body); this.debris = []; }

  damage(p, amt, x, y, vx = 0, vy = 0) {
    if (p.dead || amt <= 0) return false;
    const before = p.stage;
    p.hp -= amt / T.durability;
    if (!T.collapse && p.type !== "block") p.hp = Math.max(p.hp, p.max * .3); // 樓只會裂，不會塌：牆永遠在，永遠勾得到
    p.shake = Math.min(1, p.shake + amt / 60);
    G.fx.crumbs(x, y, clamp(amt / 9, 2, 14) | 0, vx * .25, vy * .25);
    if (p.hp <= 0) { this.shatter(p, vx, vy); return true; }
    if (p.stage > before) { G.fx.dust(x, y, 4 + p.stage * 3, 60); G.audio.crack(.4 + p.stage * .2, x); }
    return false;
  }
  // 整塊碎成幾個真的會滾的碎塊
  shatter(p, vx = 0, vy = 0) {
    if (p.dead) return;
    p.dead = true;
    const pos = p.body.getPosition(), a = p.body.getAngle(), v = p.body.getLinearVelocity(), ca = Math.cos(a), sa = Math.sin(a);
    const cell = 40 / Math.sqrt(T.debrisAmt), nx = Math.max(1, Math.round(p.w / cell)), ny = Math.max(1, Math.round(p.h / cell));
    const cw = p.w / nx, ch = p.h / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const lx = -p.w / 2 + cw * (i + .5), ly = -p.h / 2 + ch * (j + .5);
      this.addDebris(pos.x + lx * ca - ly * sa, pos.y + lx * sa + ly * ca, a, cw * rnd(.72, .96), ch * rnd(.76, .96), p.tex, (lx + p.w / 2 - cw / 2) / 2, (ly + p.h / 2 - ch / 2) / 2,
        v.x + vx * rnd(.12, .4) + rnd(-90, 90), v.y * .4 + vy * rnd(.1, .3) - rnd(20, 160));
    }
    G.phys.destroy(p.body); p.body = null;
    G.fx.dust(pos.x, pos.y, 12, Math.max(p.w, p.h) * .8);
    G.fx.crumbs(pos.x, pos.y, 10, vx * .3, vy * .3);
    G.audio.crack(1, pos.x);
    G.fb.hit("rubble", pos.x, pos.y, vx, vy, 1, { second: true });
    this.dirty = true;
  }
  addDebris(x, y, a, w, h, tex, sx, sy, vx, vy) {
    const body = G.phys.body({ type: "dynamic", position: { x, y }, angle: a, linearVelocity: { x: vx, y: vy }, angularVelocity: rnd(-5, 5), linearDamping: .05, angularDamping: .3 });
    const d = { kind: "debris", body, w, h, tex, sx, sy, life: T.debrisLife * rnd(.8, 1.2), massF: w * h / 1500, dead: false, hot: 0 };
    body.setUserData(d);
    body.createFixture({ shape: new Box(w / 2, h / 2), density: .009, friction: .75, restitution: .08, filterCategoryBits: C.DEBRIS, filterMaskBits: MASK.SOLID });
    this.debris.push(d);
    const over = this.debris.length - Q().debris;
    for (let i = 0; i < over; i++) if (this.debris[i].life > .5 && this.debris[i] !== G.chain.tgt) this.debris[i].life = .5; // 太多就讓最舊的先淡掉
    return d;
  }
  release(p) {
    if (p.dead || p.dyn) return;
    p.dyn = true;
    p.body.setType("dynamic");
    p.body.setAngularVelocity(rnd(-.5, .5) + (p.lean || 0));
    p.body.setAwake(true);
    G.fx.dust(p.x, p.y, 5, p.w * .5);
    this.dirty = true;
  }
  solve() { // 重算誰還撐得住誰
    this.dirty = false;
    for (const s of this.storeys) {
      if (s.falling) continue;
      const left = s.pillars.filter(p => !p.dead && !p.dyn);
      if (left.length === s.pillars.length) continue;
      for (const sp of s.spans) if (!sp.dead && !sp.dyn && !sp.sag) {
        const l = sp.sup[0], r = sp.sup[1], lo = l.dead || l.dyn, ro = r.dead || r.dyn;
        if (lo !== ro) { sp.sag = 1; sp.lean = lo ? -1.1 : 1.1; sp.shake = 1; sp.body.setTransform({ x: sp.x, y: sp.y + 3 }, lo ? -.028 : .028); G.fx.dust(sp.x, sp.y, 6, sp.w * .5); G.audio.creak(sp.x); }
      }
      if (left.length / s.pillars.length <= T.strength + .01) { // 剩下的柱子扛不住 → 一根接一根斷
        s.falling = true;
        left.forEach((p, i) => { p.shake = 1; this.queue.push({ t: .28 + i * .2 + rnd(.1), f: () => { if (!p.dead) this.shatter(p, rnd(-300, 300), 0); } }); });
        this.collapsing = 2.6;
        G.audio.creak(left[0]?.x ?? s.spans[0].x);
        G.game.onCollapse(s.spans[1] || s.spans[0]);
      }
    }
    for (const p of this.pieces) {
      if (p.dead || p.dyn || !p.sup) continue;
      if (!p.sup.some(q => !q.dead && !q.dyn) && !p.wait) { p.wait = true; this.queue.push({ t: rnd(.02, .14), f: () => this.release(p) }); }
    }
    for (const n of this.panels) if (n.on && (n.by.dead || n.by.dyn || n.low.every(p => p.dead || p.dyn))) {
      n.on = false; G.fx.dust(n.x, n.y, 12, 70); G.fx.crumbs(n.x, n.y, 16, 0, 0); G.audio.glass(n.x);
    }
  }
  cutHanger(p) { if (p.rope) { G.phys.w.destroyJoint(p.rope); p.rope = null; p.body.setAwake(true); G.audio.metal(1, p.x); G.fx.sparks(p.x, p.y - 28, 14, 0, -1, 500, "#FFF1C5"); } }
  hitProp(p, amt, vx, vy) {
    if (p.dead) return;
    if (!p.gear) p.hp -= amt; p.flash = .08;
    addVel(p.body, vx / p.massF, vy / p.massF); p.body.setAwake(true);
    if (p.gear) { p.hot = Math.max(p.hot, .8); G.audio.metal(.7, p.x); return; }
    if (p.type === "hanger") { G.audio.metal(.6, p.x); if (p.hp <= 0) this.cutHanger(p); return; }
    if (p.type === "barrel" && amt > 12) { this.explode(p); return; }
    if (p.hp <= 0) this.breakProp(p, vx, vy);
  }
  breakProp(p, vx = 0, vy = 0) {
    if (p.dead) return;
    if (p.type === "barrel") return this.explode(p);
    if (p.type === "hanger") return;
    p.dead = true;
    const { x, y } = p, v = p.body.getLinearVelocity(), a = p.body.getAngle();
    for (let i = 0; i < 4; i++) this.addDebris(x + rnd(-12, 12), y + rnd(-12, 12), a + rnd(-1, 1), rnd(26, 42), 9, p.tex, 1, 3 + i * 5, v.x * .4 + vx * .2 + rnd(-220, 220), v.y * .3 + vy * .2 - rnd(80, 320));
    G.phys.destroy(p.body); p.body = null;
    G.fx.crumbs(x, y, 12, vx * .2, vy * .2, "#8a5a3c"); G.audio.wood(1, x);
  }
  explode(p) {
    if (p.dead) return;
    const { x, y } = p;
    p.dead = true; G.phys.destroy(p.body); p.body = null;
    this.blast(x, y, 270, 1);
  }
  blast(x, y, r, k) {
    const pw = k * T.explosion;
    G.fx.explosion(x, y, r); G.audio.boom(1, x);
    G.fb.hit("blast", x, y, 0, -1, k);
    for (const e of [...G.enemies.list]) {
      const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
      if (d < r + 20) { const f = 1 - d / (r + 60); G.combat.hurt(e, 110 * f * pw, dx / d * 1700 * f * pw, (dy / d * 900 - 420) * f * pw, { force: true, env: true, src: "explode", lift: 1.5 }); }
    }
    for (const q of [...this.pieces]) if (!q.dead) {
      const c = q.body.getPosition(), dx = clamp(x, c.x - q.w / 2, c.x + q.w / 2) - x, dy = clamp(y, c.y - q.h / 2, c.y + q.h / 2) - y, d = Math.hypot(dx, dy);
      if (d < r) { const f = 1 - d / r; this.damage(q, 135 * f * pw, x + dx, y + dy, dx / (d || 1) * 900 * f, dy / (d || 1) * 900 * f); }
    }
    for (const d of this.debris) { const c = d.body.getPosition(), dx = c.x - x, dy = c.y - y, l = Math.hypot(dx, dy) || 1; if (l < r * 1.3) { const f = (1 - l / (r * 1.3)) * 1200 * pw; d.body.setAwake(true); addVel(d.body, dx / l * f, dy / l * f - f * .5); } }
    for (const q of [...this.props]) if (!q.dead) {
      const dx = q.x - x, dy = q.y - y, l = Math.hypot(dx, dy) || 1;
      if (l < r) { const f = 1 - l / r; if (q.type === "barrel") { q.fuse ||= rnd(.08, .2); q.flash = 1; } else { addVel(q.body, dx / l * 900 * f * pw, (dy / l * 900 - 400) * f * pw); this.hitProp(q, 80 * f, 0, 0); } }
    }
    const pl = G.player, dx = pl.x - x, dy = pl.y - y, l = Math.hypot(dx, dy) || 1;
    if (l < r) { const f = 1 - l / r; pl.push(dx / l * 800 * f * pw, -520 * f * pw); pl.hurt(22 * f, dx); }
  }
  update(h) {
    let left = T.breakBudget; // 每一步只處理幾件，整棟垮的時候分散到好幾格做，才不會卡一下
    for (const q of this.queue) q.t -= h;
    for (let i = 0; i < this.queue.length && left > 0;) { const q = this.queue[i]; if (q.t <= 0) { this.queue.splice(i, 1); q.f(); left--; } else i++; }
    if (this.dirty) this.solve();
    if (this.collapsing > 0) this.collapsing -= h;
    for (const p of this.pieces) {
      if (p.shake > 0) p.shake = Math.max(0, p.shake - h * 2.4);
      if (p.cd > 0) p.cd -= h;
      if (!p.dead && p.dyn && p.body.getPosition().y > L.H + 200) this.shatter(p);
      if (!p.dead && !p.dyn && (p.stage === 3 || p.sag) && Math.random() < h * 1.5) G.fx.crumbs(p.x + rnd(-p.w / 2, p.w / 2), p.y + p.h / 2, 1, 0, 0);
    }
    for (const p of this.props) {
      if (p.dead) continue;
      if (p.flash > 0) p.flash -= h;
      const o = p.body.getWorldCenter(); p.px = p.cx ?? o.x; p.py = p.cy ?? o.y; p.cx = o.x; p.cy = o.y;
      if (p.hot > 0) p.hot -= h; else if (G.chain.tgt !== p) p.boost = 1;
      if (p.fuse > 0 && (p.fuse -= h) <= 0) { this.explode(p); continue; }
      if (inLava(p.x, p.y) && p.gear) { if (G.chain.tgt !== p) { G.fx.lavaPop(p.x); p.body.setTransform({ x: p.home[0], y: p.home[1] - 80 }, 0); setVel(p.body, 0, 0); p.cx = undefined; G.fx.ring(p.home[0], p.home[1] - 80, 70, "#49FFE1"); } }
      else if (inLava(p.x, p.y)) { if (p.type === "barrel") this.explode(p); else { G.fx.lavaPop(p.x); if (p.type === "crate") this.breakProp(p); else { p.dead = true; G.phys.destroy(p.body); p.body = null; } } }
    }
    for (const d of this.debris) {
      const held = G.chain.tgt === d;
      if (d.hot > 0) d.hot -= h;
      if (!held) d.life -= h;
      const c = d.body.getPosition();
      if (inLava(c.x, c.y)) { if (!d.dead) G.fx.lavaPop(c.x); d.life = 0; }
      if (d.life <= 0 && !held) { d.dead = true; G.phys.destroy(d.body); }
    }
    if (this.debris.some(d => d.dead)) this.debris = this.debris.filter(d => !d.dead);
    if (this.props.some(d => d.dead)) this.props = this.props.filter(d => !d.dead);
    if (this.pieces.some(d => d.dead)) this.pieces = this.pieces.filter(d => !d.dead);
  }
}
export const inLava = (x, y) => x > L.LAVA.x && x < L.LAVA.x + L.LAVA.w && y > L.LAVA.y;
