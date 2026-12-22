// 主角：披風火柴人。操作永遠俐落，亂飛的事交給敵人。
import { G, clamp, lerp, approach, sgn } from "./ctx.js";
import { T } from "./tuning.js";
import { Circle, Box, C, MASK, setVel } from "./physics.js";
import { pose, NJ } from "./figure.js";
import { inLava } from "./destruct.js";
import * as L from "./level.js";

const HALF = 46, RAD = 15;
class Ribbon {
  constructor(n, len) { this.n = n; this.len = len; this.p = new Float32Array(n * 2); this.q = new Float32Array(n * 2); }
  reset(x, y) { for (let i = 0; i < this.n; i++) { this.p[i * 2] = this.q[i * 2] = x; this.p[i * 2 + 1] = this.q[i * 2 + 1] = y + i * this.len; } }
  step(h, x, y, wx, wy) {
    const { p, q, n, len } = this, d = Math.pow(.08, h);
    p[0] = x; p[1] = y;
    for (let i = 1; i < n; i++) {
      const k = i * 2, vx = (p[k] - q[k]) * d, vy = (p[k + 1] - q[k + 1]) * d;
      q[k] = p[k]; q[k + 1] = p[k + 1];
      p[k] += clamp(vx, -40, 40) + wx * h * h; p[k + 1] += clamp(vy, -40, 40) + wy * h * h;
    }
    for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) {
      const A = i * 2 - 2, B = i * 2, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], l = Math.hypot(dx, dy) || .01, e = (l - len) / l;
      if (i === 1) { p[B] -= dx * e; p[B + 1] -= dy * e; } else { p[A] += dx * e * .3; p[A + 1] += dy * e * .3; p[B] -= dx * e * .7; p[B + 1] -= dy * e * .7; }
    }
  }
}

export class Player {
  constructor() {
    this.kind = "player"; this.ignore = new Set();
    this.body = G.phys.body({ type: "dynamic", position: { x: L.START[0], y: L.START[1] }, fixedRotation: true, allowSleep: false, userData: this, bullet: true });
    const f = { density: .004, friction: 0, restitution: 0, filterCategoryBits: C.PLAYER, filterMaskBits: MASK.PLAYER };
    this.body.createFixture({ ...f, shape: new Circle({ x: 0, y: HALF - RAD }, RAD) });
    this.body.createFixture({ ...f, shape: new Circle({ x: 0, y: -HALF + RAD + 4 }, RAD) });
    this.body.createFixture({ ...f, shape: new Box(RAD - 1, HALF - RAD) });
    this.pts = new Float32Array(NJ * 2);
    this.cape = [new Ribbon(7, 9), new Ribbon(7, 9.5), new Ribbon(7, 9)];
    this.scarf = [new Ribbon(11, 8), new Ribbon(9, 8)];
    this.ghosts = [];
    this.respawn();
  }
  walker() { return true; }
  footY() { return this.y + HALF; }
  respawn() {
    this.body.setTransform({ x: L.START[0], y: L.START[1] }, 0); setVel(this.body, 0, 0);
    Object.assign(this, { x: L.START[0], y: L.START[1], vx: 0, vy: 0, f: 1, hp: 100, ph: 0, ground: false, coyote: 0, jumps: 0, dashT: 0, dashCd: 0, airDash: 1, dropT: 0, slam: false, wallDir: 0, wallLock: 0, squash: 0, lean: 0, crouch: 0, stun: 0, inv: 0, hitF: 0, jumpBuf: 0, dashBuf: 0, landV: 0, pushX: 0, pull: 0, twist: 0 });
    for (const r of [...this.cape, ...this.scarf]) r.reset(this.x, this.y - 30);
  }
  get hand() { return { x: this.pts[12], y: this.pts[13] }; }
  get spearHand() { return { x: this.pts[8], y: this.pts[9] }; }
  push(vx, vy) { this.pushX = clamp(this.pushX + vx, -1400, 1400); const v = this.body.getLinearVelocity(); setVel(this.body, v.x, v.y + vy); this.vy = v.y + vy; }
  hurt(d, dir = 0) {
    if (this.inv > 0 || this.dashT > 0) return false;
    this.inv = .5; this.hitF = .14; this.stun = .09;
    G.fx.sparks(this.x, this.y - 10, 10, sgn(dir), -.3, 420, "#EF3154"); G.audio.hurt();
    G.cam.shake(5, dir, 0);
    if (!T.god) { this.hp -= d; if (this.hp <= 0) { this.hp = 100; G.fx.burst(this.x, this.y, "#49FFE1", 40); G.hud.say("再來一次", "bad"); G.chain.drop(); this.respawn(); } }
    return true;
  }
  jump() {
    const wall = !this.ground && this.coyote <= 0 && this.wallDir;
    if (G.chain.state === "grapple") { // 從擺盪中跳出去
      G.chain.letGo(); this.vy = Math.min(this.vy - T.jumpVel * .55, -T.jumpVel * .75); this.jumps = 1;
    } else if (this.ground || this.coyote > 0) { this.vy = -T.jumpVel; this.jumps = 1; this.cut = true; }
    else if (wall) { this.vy = -T.jumpVel * .95; this.vx = -wall * T.moveSpeed * 1.45; this.wallLock = .13; this.f = -wall; this.jumps = 1; G.fx.dust(this.x + wall * 14, this.y + 20, 5, 10); }
    else if (this.jumps < 2) { this.vy = -T.jumpVel * .95; this.jumps = 2; this.cut = true; G.fx.ring(this.x, this.y + 40, 46, "#49FFE1"); G.fx.dust(this.x, this.y + 44, 4, 14); }
    else return false;
    this.ground = false; this.coyote = 0; this.squash = -.22; this.jumpBuf = 0; this.slam = false;
    G.audio.jump(this.jumps); return true;
  }
  update(h) {
    const I = G.input, p = this.body.getPosition(), v = this.body.getLinearVelocity();
    this.x = p.x; this.y = p.y; this.vx = v.x - this.pushX; this.vy = v.y;
    for (const k of ["jumpBuf", "dashBuf", "coyote", "dashCd", "dropT", "wallLock", "stun", "inv", "hitF"]) if (this[k] > 0) this[k] -= h;
    if (I.take("jump")) this.jumpBuf = .12;
    if (I.take("dash")) this.dashBuf = .12;
    this.senseGround();
    const mx = this.stun > 0 ? 0 : I.mx, lunge = G.spear.lunge, swing = G.chain.state === "grapple";
    // 牆
    this.wallDir = 0;
    if (!this.ground) for (const d of [-1, 1]) if (G.phys.ray(this.x, this.y - 10, this.x + d * (RAD + 7), this.y - 10, C.STATIC, q => !q.oneWay)) this.wallDir = d;
    // 衝刺
    if (this.dashBuf > 0 && this.dashCd <= 0 && (this.ground || this.airDash > 0) && !lunge) {
      this.dashBuf = 0; this.dashT = T.dashTime; this.dashCd = T.dashCd + T.dashTime; this.dashDir = mx ? sgn(mx) : this.f; this.f = this.dashDir;
      if (!this.ground) this.airDash--;
      this.slam = false; G.spear.cancel(); this.squash = -.12;
      if (swing) G.chain.letGo();
      G.audio.dash(); G.fx.dust(this.x - this.dashDir * 14, this.y + 40, this.ground ? 9 : 3, 16); G.cam.punch(this.dashDir * 5, 0);
    }
    if (this.jumpBuf > 0 && this.stun <= 0) {
      if (I.down && !this.ground && !swing) { if (!this.slam) { this.slam = true; this.dashT = 0; this.vy = 1500; this.vx *= .2; this.jumpBuf = 0; G.audio.whoosh(1); } }
      else if (I.down && this.ground && this.on && (this.on.oneWay || this.on.kind !== "static")) { this.dropT = .2; this.jumpBuf = 0; }
      else if (this.jump()) this.dashT = 0;
    }
    if (I.down && I.downEdge && this.ground && this.on && (this.on.oneWay || this.on.kind !== "static")) this.dropT = .2;
    I.downEdge = false;
    if (this.cut && this.vy < -260 && !I.jumpHeld) { this.vy *= .55; this.cut = false; }
    if (this.vy >= 0) this.cut = false;

    if (lunge) { this.vx = lunge.x * lunge.v; this.vy = lunge.y * lunge.v; this.pushX = 0; this.body.setGravityScale(0); }
    else if (this.dashT > 0) {
      this.dashT -= h; this.vx = this.dashDir * T.dashSpeed; this.vy = 0; this.body.setGravityScale(0);
      if (this.dashT <= 0) this.vx = this.dashDir * T.moveSpeed * 1.15;
    } else {
      this.body.setGravityScale(this.slam ? 1.5 : swing ? 1 : this.vy > 0 ? 1.12 : 1);
      const heavy = G.chain.heavyHeld ? .55 : 1, charge = G.spear.charging ? .6 : 1;
      const top = T.moveSpeed * heavy * charge, want = mx * top;
      if (swing) { this.vx += mx * 900 * h; }
      else if (this.wallLock <= 0) {
        const ac = this.ground ? 1 : T.airControl;
        if (!this.ground && Math.abs(this.vx) > top && (!mx || sgn(mx) === sgn(this.vx))) this.vx = approach(this.vx, want, T.decel * (mx ? .1 : .22) * h); // 空中保留衝勁
        else this.vx = approach(this.vx, want, (mx && sgn(mx) === sgn(this.vx || mx) ? T.accel : T.decel) * ac * h);
      }
      if (this.wallDir && mx && sgn(mx) === this.wallDir && this.vy > 150 && !this.slam) { this.vy = 150; if (Math.random() < h * 20) G.fx.dust(this.x + this.wallDir * 14, this.y + 30, 1, 4); }
      this.vy = Math.min(this.vy, this.slam ? 2100 : 1500);
    }
    this.pushX = approach(this.pushX, 0, (this.ground ? 3400 : 1300) * h);
    setVel(this.body, this.vx + this.pushX, this.vy);
    if (inLava(this.x, this.y + HALF)) { G.fx.lavaPop(this.x); this.vy = -1250; this.jumps = 1; this.airDash = 1; setVel(this.body, this.vx, this.vy); this.hurt(18, 0); }
    if (this.y > L.H + 300) this.respawn();
    // 面向：有在瞄就看瞄的方向
    if (this.dashT <= 0 && !lunge) { const a = I.aim; if (I.aiming && Math.abs(a.x) > 24) this.f = sgn(a.x); else if (mx) this.f = sgn(mx); }
  }
  senseGround() {
    const was = this.ground; this.ground = false; this.on = null;
    for (let e = this.body.getContactList(); e; e = e.next) {
      const c = e.contact;
      if (!c.isTouching() || !c.isEnabled()) continue;
      const m = c.getWorldManifold(null); if (!m) continue;
      const ny = c.getFixtureA().getBody() === this.body ? m.normal.y : -m.normal.y;
      if (ny > .55 && this.vy > -60) { this.ground = true; this.on = e.other.getUserData(); if (this.on.kind === "static") break; }
    }
    if (this.ground) {
      this.coyote = .1; this.airDash = 1; this.jumps = 0;
      if (!was) {
        const v = this.landV;
        this.squash = clamp(v / 2600, .08, .42); this.crouch = clamp(v / 1500, .1, 1);
        if (v > 260) { G.fx.dust(this.x, this.y + 44, clamp(v / 110, 3, 12) | 0, 24); G.audio.land(clamp(v / 1500, .15, 1)); }
        if (this.slam) this.slamHit();
      }
    }
    this.landV = Math.max(0, this.vy);
  }
  slamHit() {
    this.slam = false; this.stun = .1;
    const x = this.x, y = this.y + 44;
    G.game.impact(x, y, 0, 1, 1); G.fx.shock(x, y, 210); G.fx.dust(x, y, 22, 110); G.audio.thud(1, x);
    for (const e of [...G.enemies.list]) { const dx = e.x - x; if (Math.abs(dx) < 210 && Math.abs(e.y - this.y) < 110) { const f = 1 - Math.abs(dx) / 260; G.combat.hurt(e, 46 * f, sgn(dx) * 420 * f, -1050 * f, { force: true, src: "slam" }); } }
    if (this.on?.kind === "piece") G.destr.damage(this.on, 75, x, y, 0, 900);
    for (const q of [...G.destr.props]) if (Math.abs(q.x - x) < 190 && Math.abs(q.y - this.y) < 90) G.destr.hitProp(q, 24, (q.x - x) * 2, -520);
    G.game.score("重擊落地", 60);
  }
  // 畫面用：姿勢、披風、殘影（跟物理步分開，頓幀時不動）
  animate(h) {
    const p = this.body.getPosition(); this.x = p.x; this.y = p.y;
    const sp = Math.abs(this.vx), run = this.ground && this.dashT <= 0 ? clamp(sp / 300, 0, 1) : 0;
    this.ph += sp * h * .043 * (sgn(this.vx) === this.f ? 1 : -1);
    this.squash = lerp(this.squash, 0, 1 - Math.pow(.0004, h)); this.crouch = lerp(this.crouch, 0, 1 - Math.pow(.004, h));
    const S = G.spear, K = G.chain, aimA = Math.atan2(G.input.aim.y, G.input.aim.x);
    let lean = clamp(this.vx * this.f / 380, -1, 1) * .26 * (this.ground ? 1 : .6);
    if (this.dashT > 0) lean = .95;
    if (S.lunge) lean = 1.05;
    if (S.charging) lean = -.34 * clamp(S.chargeT / T.chargeTime, .3, 1);
    if (S.jabT > 0) lean = .38;
    if (this.slam) lean = .5;
    // 甩重物時身體往反方向出力
    if (K.held) { const d = K.targetPos(); lean -= clamp((d.x - this.x) * this.f / 330, -1, 1) * .34 * clamp(K.speed / 900, .25, 1); }
    this.lean = lerp(this.lean, lean, 1 - Math.pow(.00002, h));
    let armR = null, armL = null;
    if (K.state !== "idle") { const d = K.tip(); armR = { a: Math.atan2(d.y - this.y + 26, d.x - this.x), e: K.state === "shoot" ? 1 : .86 }; }
    const sa = S.pose(aimA, this);
    armL = { a: sa.hand, e: sa.ext };
    pose(this.pts, { x: this.x, y: this.y + HALF + 1, s: 1, f: this.f, ph: this.ph, run, md: this.f, air: !this.ground, vy: this.vy, lean: this.lean, crouch: clamp(this.crouch + (S.charging ? .45 : 0) + (this.dashT > 0 ? .5 : 0), 0, 1), armL, armR, t: G.time });
    const q = this.squash; // 壓扁拉長
    if (Math.abs(q) > .01) for (let i = 0; i < NJ; i++) { this.pts[i * 2] = this.x + (this.pts[i * 2] - this.x) * (1 + q * .5); const b = this.y + HALF; this.pts[i * 2 + 1] = b + (this.pts[i * 2 + 1] - b) * (1 - q * .55); }
    const nx = this.pts[0], ny = this.pts[1], t = G.time, w = Math.sin(t * 3.1) * 260 + Math.sin(t * 7.3) * 120, g = 1500;
    this.cape.forEach((r, i) => r.step(h, nx - this.f * (1 + i * 3.5), ny + 1 + i, -this.f * (500 + i * 260) + w, g));
    this.scarf.forEach((r, i) => r.step(h, nx - this.f * 3, ny - 2, -this.f * (900 - i * 200) + w * 2.2, g * (.35 + i * .25)));
    const fast = this.dashT > 0 || S.lunge || this.slam || G.game.rhythm > 5 && sp > 200;
    this.gT = (this.gT || 0) - h;
    if (fast && this.gT <= 0 && T.trail > 0) { this.gT = .022; this.ghosts.push({ p: this.pts.slice(), a: 1, spear: S.line() }); }
    for (const o of this.ghosts) o.a -= h * 4.2 / Math.max(.1, T.trail);
    if (this.ghosts.length && this.ghosts[0].a <= 0) this.ghosts.shift();
  }
}
