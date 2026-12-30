// 敵人：站著時是一個會走路的膠囊；被重擊就切成布娃娃（胸＋臀兩塊剛體＋會甩的四肢），冷靜下來再爬起來。
import { G, clamp, lerp, rnd, sgn, approach, wrap } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { Circle, Box, RevoluteJoint, C, MASK, setVel, addVel } from "./physics.js";
import { pose, Limbs, NJ } from "./figure.js";
import { inLava } from "./destruct.js";
import { track, untrack } from "./interp.js";
import { EnemyAttachable } from "./attach.js";
import { ARMS } from "./arms.js";
import * as L from "./level.js";

let uid = 1;
export class Enemy {
  constructor(x, y, heavy) {
    Object.assign(this, { kind: "enemy", id: uid++, heavy, s: heavy ? 1.5 : rnd(.94, 1.04), massF: heavy ? 4.5 : 1, f: x > G.player.x ? -1 : 1, ph: rnd(6), state: "walk", dead: false, gone: false, flash: 0, t: 0, atk: 0, cd: rnd(1), hot: 0, cool: 0, chainN: 0, dropT: 0, pin: 0, fade: 1, seed: rnd(100), speed: heavy ? 95 : rnd(125, 185), src: "", imp: 0, still: 0, hitT: 0, lean: 0, x, y, px: x, py: y, pvx: 0, pvy: 0, ground: false });
    this.max = this.hp = T.enemyHp * (heavy ? 3.4 : 1);
    this.half = 46 * this.s; this.ignore = new Set();
    this.pts = track(new Float32Array(NJ * 2)); this.from = new Float32Array(NJ * 2); this.limbs = new Limbs(); this.trail = []; this.immune = 0;
    const s = this.s, r = 14 * s, base = { friction: 0, restitution: 0, filterCategoryBits: C.ENEMY, filterMaskBits: MASK.ENEMY, density: .004 };
    this.stand = G.phys.body({ type: "dynamic", position: { x, y }, fixedRotation: true, userData: this });
    this.stand.createFixture({ ...base, shape: new Circle({ x: 0, y: this.half - r }, r) });
    this.stand.createFixture({ ...base, shape: new Box(r - 1, this.half - r) });
    this.gear = !heavy && Math.random() < T.armedEnemy ? Object.keys(ARMS)[rnd(3) | 0] : null;
    const rag = { friction: T.ragGrip, restitution: T.ragBounce, filterCategoryBits: C.ENEMY, filterMaskBits: MASK.ENEMY, density: .01 * (heavy ? 1.6 : 1) };
    this.chest = G.phys.body({ type: "dynamic", position: { x, y: y - 14 * s }, userData: this, angularDamping: 1.2, linearDamping: .06, bullet: true });
    this.chest.createFixture({ ...rag, shape: new Box(8 * s, 9 * s) }); this.chest.createFixture({ ...rag, shape: new Circle({ x: 0, y: -6 * s }, 9 * s) });
    this.hips = G.phys.body({ type: "dynamic", position: { x, y: y + 4 * s }, userData: this, angularDamping: 1.2, linearDamping: .06, bullet: true });
    this.hips.createFixture({ ...rag, shape: new Circle({ x: 0, y: 1 * s }, 9 * s) });
    this.joint = G.phys.w.createJoint(new RevoluteJoint({ lowerAngle: -.9, upperAngle: .9, enableLimit: true, enableMotor: true, motorSpeed: 0, maxMotorTorque: 0, collideConnected: false }, this.chest, this.hips, { x, y: y - 4 * s }));
    this.chest.setActive(false); this.hips.setActive(false);
    this.body = this.stand; this.boost = 1; this.att = new EnemyAttachable(this); this.draw(0);
  }
  // 重型站得穩穩的時候拉不動：打倒他，或打到剩一半血
  get tough() { return this.heavy && !this.dead && !this.rag && this.hp > this.max * T.heavyGrab; }
  walker() { return this.body === this.stand; }
  footY() { return this.stand.getPosition().y + this.half; }
  get rag() { return this.body !== this.stand; }
  get busy() { return this.rag || this.dead; }
  setVel(x, y) { setVel(this.body, x, y); if (this.rag) setVel(this.hips, x, y); }
  addVel(x, y) { this.body.setAwake(true); addVel(this.body, x, y); if (this.rag) { this.hips.setAwake(true); addVel(this.hips, x, y); } }
  setGrav(k) { this.chest.setGravityScale(k); this.hips.setGravityScale(k); }
  alignTo(a, h) { const cur = this.chest.getAngle(), w = this.chest.getAngularVelocity(), d = wrap(a - Math.PI / 2 - cur); this.chest.setAngularVelocity(w + (d * 90 - w * 9) * h); }

  fall() { // 站姿 → 布娃娃
    if (this.rag) return;
    const v = this.stand.getLinearVelocity(), s = this.s, P = this.pts, a = Math.atan2(P[0] - P[2], -(P[1] - P[3]));
    for (let e = this.stand.getContactList(); e; e = e.next) { const o = e.other.getUserData(); if (o && o.kind !== "static" && e.contact.isTouching()) this.ignore.add(o); } // 正站在柱子前面的，先不要跟柱子打架
    this.stand.setActive(false);
    const mx = (P[0] + P[2]) / 2, my = (P[1] + P[3]) / 2, sx = Math.sin(a), cy = Math.cos(a);
    this.chest.setTransform({ x: mx + sx * 8 * s, y: my - cy * 8 * s }, a); this.hips.setTransform({ x: mx - sx * 8 * s, y: my + cy * 8 * s }, a);
    this.chest.setActive(true); this.hips.setActive(true); this.setGrav(T.ragWeight); this.body = this.chest;
    for (const b of [this.chest, this.hips]) for (let f = b.getFixtureList(); f; f = f.getNext()) { f.setRestitution(T.ragBounce); f.setFriction(T.ragGrip); }
    for (const b of [this.chest, this.hips]) { setVel(b, v.x, v.y); b.setAngularVelocity(0); }
    this.limbs.copy(P); this.limbs.kick(v.x, v.y, .012);
    this.joint.setMaxMotorTorque(T.jointStiff * 9e5 * s);
    this.state = "rag"; this.t = 0; this.still = 0; this.atk = 0;
  }
  getUp() {
    const c = this.hips.getPosition(), fl = G.phys.floorBelow(c.x, c.y - 14, 160);
    this.from.set(this.pts);
    this.chest.setActive(false); this.hips.setActive(false); this.ignore.clear();
    this.stand.setTransform({ x: c.x, y: Math.min(c.y, fl - this.half - 1) }, 0); this.stand.setActive(true); setVel(this.stand, 0, 0); this.body = this.stand;
    this.state = "getup"; this.t = 0; this.f = sgn(G.player.x - c.x); this.chainN = 0; this.src = "";
  }
  grab() { this.fall(); this.state = "grab"; this.t = 0; this.chainN = 0; this.src = "swing"; this.dropPin(); }
  released() { this.setGrav(T.ragWeight); this.state = "rag"; this.t = 0; this.still = 0; }
  launch(vx, vy, src, raw) { this.dropPin(); this.fall(); this.state = "rag"; this.t = 0; this.still = 0; const m = raw ? 1 : 1 / Math.pow(this.massF * T.enemyMass, .25); this.setVel(vx * m, vy * m); this.chest.setAngularVelocity(clamp(vx / 190, -11, 11)); this.src = src; this.hot = 1.6; this.chainN = 0; }
  impale() { this.fall(); this.state = "impale"; this.setGrav(0); }
  unimpale() { this.setGrav(T.ragWeight); this.state = "rag"; this.t = 0; }
  follow(x, y, vx, vy, h) { const c = this.chest.getPosition(); this.setVel(vx + (x - c.x) * 26, vy + (y - c.y) * 26); }
  pinTo(ev) { this.state = "pinned"; this.pinT = 1.3; this.pin = 0; this.chest.setType("static"); G.fx.cracks(ev.x, ev.y); }
  dropPin() { if (this.state === "pinned") { this.chest.setType("dynamic"); this.state = "rag"; this.t = 0; this.setGrav(T.ragWeight); } }

  update(h) {
    this.t += h; for (const k of ["flash", "cool", "cd", "hot", "dropT", "imp", "pin", "hitT", "immune"]) if (this[k] > 0) this[k] -= h;
    this.px = this.x; this.py = this.y; if (this.hot <= 0 && this.state !== "grab") this.boost = 1;
    const c = this.body.getPosition(), v = this.body.getLinearVelocity();
    this.x = c.x; this.y = this.rag ? c.y : c.y - 8; this.pvx = v.x; this.pvy = v.y; this.sp = Math.hypot(v.x, v.y);
    if (inLava(this.x, this.y + 20) && this.state !== "grab" && this.state !== "impale") { G.fx.lavaPop(this.x); G.audio.sizzle(this.x); if (!this.dead) G.game.score("丟進熔爐", 80); this.kill(); this.remove(); return; }
    if (this.y > L.H + 200) { this.kill(true); this.remove(); return; }
    if (this.rag) {
      const s = this.s, n = this.chest.getWorldPoint({ x: 0, y: -8 * s }), p = this.hips.getWorldPoint({ x: 0, y: 8 * s }), a = Math.atan2(n.x - p.x, -(n.y - p.y));
      const near = Math.abs(this.x - G.cam.x) < 1200;
      this.limbs.step(h, s, n, p, a, T.gravity, this.dead ? 0 : T.ragStrength, this.f, near && G.enemies.ragBudget-- > 0 ? (x0, y0, x1, y1) => G.phys.ray(x0, y0, x1, y1, C.STATIC | C.PIECE) : null);
      if (this.state === "rag") {
        this.settle(h, v);
        if (this.sp < 90) this.still += h; else this.still = Math.max(0, this.still - h * 2);
        if (!this.dead && this.still > T.recover * .35 && this.t > T.recover) this.getUp();
        if (this.dead && (this.deadT += h) > T.corpse && (this.sp < 120 || this.deadT > T.corpse + 3)) { this.fade -= h * 1.6; if (this.fade <= 0) { G.fx.dissolve(this); this.remove(); } }
      } else if (this.state === "pinned") { if ((this.pinT -= h) <= 0) this.dropPin(); }
      if (this.sp > 700) { this.trail.push(this.x, this.y); if (this.trail.length > 18) this.trail.splice(0, 2); } else if (this.trail.length) this.trail.splice(0, 2);
      return;
    }
    if (this.trail.length) this.trail.splice(0, 2);
    this.ground = false;
    for (let e = this.stand.getContactList(); e; e = e.next) if (e.contact.isTouching() && e.contact.isEnabled()) { const m = e.contact.getWorldManifold(null); if (m && Math.abs(m.normal.y) > .5) this.ground = true; }
    if (this.state === "getup") { setVel(this.stand, 0, v.y); if (this.t > .55) { this.state = "walk"; this.cd = rnd(.3, .9); } return; }
    if (this.state === "stagger") { setVel(this.stand, approach(v.x, 0, 2200 * h), v.y); if (this.t > .32) this.state = "walk"; return; }
    this.think(h, v);
  }
  // 倒地後像沙包：碰到地就吃掉往上的力，貼地滑一小段就停
  settle(h, v) {
    let low = false, side = 0; for (const b of [this.chest, this.hips]) for (let e = b.getContactList(); e; e = e.next) { if (!e.contact.isTouching() || !e.contact.isEnabled()) continue; const m = e.contact.getWorldManifold(null); if (!m) continue; const s = e.contact.getFixtureA().getBody() === b ? -1 : 1; if (m.normal.y * s < -.6) low = true; else if (Math.abs(m.normal.x) > .6) side = Math.sign(m.normal.x * s); }
    if (!low && !side) return; const g = T.ragGrip, k = low ? Math.exp(-h * 9 * g) : 1, soak = clamp(T.ragBounce / .28, 0, 1), hit = this.hitT > 0; // soak：0＝整個吸掉，1＝照物理彈
    for (const b of [this.chest, this.hips]) { const q = b.getLinearVelocity(); let x = q.x * k, y = q.y; if (low && y < 0 && !hit) y *= soak; if (side && x * side > 0 && !hit) x *= soak; setVel(b, x, y); b.setAngularVelocity(b.getAngularVelocity() * lerp(Math.exp(-h * 14 * g), 1, soak * .7)); }
  }
  think(h, v) {
    const P = G.player, dx = P.x - this.x, dy = P.y - this.y, ad = Math.abs(dx), reach = 58 * this.s + 14; let want = 0;
    if (T.ai) {
      if (this.atk > 0) { // 前搖 → 揮 → 收
        this.atk -= h; const dur = this.heavy ? 1.25 : .95, hit = dur * .42;
        if (this.atk < hit && !this.swung) { this.swung = true; G.audio.whoosh(.3); G.fx.arc(this.x + this.f * 26 * this.s, this.y, this.f, this.s); if (ad < reach + 26 && Math.abs(dy) < 80 && P.hurt(this.heavy ? 20 : 8, dx)) P.push(sgn(dx) * (this.heavy ? 560 : 240), -120); }
        if (this.atk <= 0) this.cd = rnd(.7, 1.5);
      } else {
        this.f = sgn(dx || 1);
        const slot = this.slot ?? 9, near = slot < 3 ? reach * .8 : 190 + slot * 34;
        if (ad > near + 20) want = sgn(dx) * this.speed * (slot < 3 ? 1.25 : 1); else if (ad < near - 50 && slot >= 3) want = -sgn(dx) * this.speed * .6;
        if (slot < 3 && ad < reach && Math.abs(dy) < 90 && this.cd <= 0) { this.atk = this.heavy ? 1.25 : .95; this.swung = false; }
        // 卡住或目標在上面就跳
        if (this.ground && want && (Math.abs(v.x) < 12 && this.t > .5 || G.phys.ray(this.x, this.y, this.x + sgn(want) * 40, this.y, C.STATIC, q => !q.oneWay)) && Math.random() < h * 5) { setVel(this.stand, want, -760); this.cd = .4; }
        else if (this.ground && dy < -130 && ad < 260 && Math.random() < h * .5) setVel(this.stand, want, -820);
        if (this.ground && dy > 130 && ad < 300 && Math.random() < h * 1.2) this.dropT = .25;
      }
    }
    const n = this.stand.getLinearVelocity(); this.stand.setAwake(true);
    this.stand.setLinearVelocity({ x: approach(n.x, want, (this.ground ? 1500 : 500) * h), y: n.y });
  }
  kill(silent) {
    if (this.dead) return; this.dead = true; this.deadT = 0; this.hp = 0; G.game.kills++;
    if (this.gear && !silent) { if (G.destr.props.filter(p => p.gear && !p.dead).length < 7) G.arms.drop(this.gear, this.x, this.y - 30, rnd(-60, 60), -120); this.gear = null; }
    if (!silent) { G.fx.burst(this.x, this.y, "#EF3154", 18); G.audio.kill(this.x); }
  }
  remove() {
    if (this.gone) return; this.gone = true; untrack(this.pts); if (G.chain.tgt === this) G.chain.retract();
    G.phys.w.destroyJoint(this.joint); for (const b of [this.stand, this.chest, this.hips]) G.phys.destroy(b); this.body = null;
  }
  draw(h) { // 算這一格要畫的關節位置
    if (this.rag) { this.pts.set(this.limbs.p); return; }
    const p = this.stand.getPosition(), v = this.stand.getLinearVelocity(), run = this.ground ? clamp(Math.abs(v.x) / 120, 0, 1) : 0;
    this.ph += Math.abs(v.x) * h * .05 * sgn(v.x * this.f || 1);
    let lean = .12 + run * .1, armR = { a: this.f > 0 ? 1.1 : Math.PI - 1.1, e: .55 }, crouch = .12 + (this.heavy ? .05 : 0);
    if (this.atk > 0) { const dur = this.heavy ? 1.25 : .95, k = 1 - this.atk / dur; const a = k < .55 ? lerp(1.1, -2.1, Math.min(1, k / .4)) : lerp(-2.1, .9, clamp((k - .55) / .12, 0, 1)); armR = { a: this.f > 0 ? a : Math.PI - a, e: k < .55 ? .8 : 1 }; lean = k < .55 ? -.22 : .42; }
    else if (T.ai && this.slot >= 3) { armR.a = this.f > 0 ? -1.2 + Math.sin(G.time * 7 + this.seed) * .3 : Math.PI + 1.2 + Math.sin(G.time * 7 + this.seed) * .3; armR.e = .8; } // 圍觀的在旁邊叫囂
    if (this.state === "stagger") lean = -.5 * (1 - this.t / .32);
    this.lean = lerp(this.lean, lean, Math.min(1, h * 16));
    pose(this.pts, { x: p.x, y: p.y + this.half, s: this.s, f: this.f, ph: this.ph, run, md: sgn(v.x || this.f), air: !this.ground && Math.abs(v.y) > 60, vy: v.y, lean: this.lean, crouch, armR, armL: null, t: G.time + this.seed });
    if (this.state === "getup") { const k = clamp(this.t / .55, 0, 1), e = k * k * (3 - 2 * k); for (let i = 0; i < NJ * 2; i++) this.pts[i] = lerp(this.from[i], this.pts[i], e); }
  }
}
export class EnemyManager {
  constructor() { this.list = []; this.cd = 0; this.ragBudget = 0; }
  spawn(x, y, heavy = false) { const e = new Enemy(x, y, heavy); this.list.push(e); G.fx.portal(x, y); return e; }
  spawnNear(heavy) {
    const p = G.player; let x;
    for (let i = 0; i < 20; i++) { x = L.SPAWNS[rnd(L.SPAWNS.length) | 0] + rnd(-40, 40); if (Math.abs(x - p.x) > 230 && Math.abs(x - p.x) < 1200) break; }
    return this.spawn(clamp(x, 160, 3840), L.GROUND - 80, heavy);
  }
  reset(n = T.enemyCount) { for (const e of this.list) e.remove(); this.list = []; for (let i = 0; i < n; i++) this.spawn(L.SPAWNS[i % L.SPAWNS.length] + rnd(-30, 30), L.GROUND - 60, false); if (n) this.spawn(2150, L.GROUND - 80, true); }
  update(h) {
    this.ragBudget = Q().rag;
    const alive = this.list.filter(e => !e.busy && e.state !== "getup").sort((a, b) => Math.abs(a.x - G.player.x) - Math.abs(b.x - G.player.x));
    alive.forEach((e, i) => e.slot = i);
    for (const e of this.list) e.update(h);
    // 站著的互相讓一讓，不要疊成一個人
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) { const a = alive[i], b = alive[j]; if (a.gone || b.gone) continue; const d = b.x - a.x, w = 34 * (a.s + b.s) / 2; if (Math.abs(d) < w && Math.abs(a.y - b.y) < 70) { const f = (w - Math.abs(d)) * 9 * (d < 0 ? -1 : 1) * h * 8; addVel(a.body, -f, 0); addVel(b.body, f, 0); } }
    if (this.list.some(e => e.gone)) this.list = this.list.filter(e => !e.gone);
    if (T.refill && (this.cd -= h) <= 0) { this.cd = .5; const n = this.list.filter(e => !e.dead && !e.heavy).length; if (n < T.enemyCount) this.spawnNear(false); }
  }
}
