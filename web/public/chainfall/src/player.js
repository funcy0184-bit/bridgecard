// 主角：披風火柴人。操作永遠俐落，亂飛的事交給敵人。
import { G, clamp, lerp, approach, sgn } from "./ctx.js";
import { T } from "./tuning.js";
import { Circle, Box, C, MASK, setVel } from "./physics.js";
import { pose, NJ } from "./figure.js";
import { track } from "./interp.js";
import { inLava } from "./destruct.js";
import * as L from "./level.js";

const HALF = 46, RAD = 15;
class Ribbon {
  constructor(n, len) { this.n = n; this.len = len; this.p = track(new Float32Array(n * 2)); this.q = new Float32Array(n * 2); }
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
    this.pts = track(new Float32Array(NJ * 2)); this.tmp = new Float32Array(NJ * 2); this.loc = new Float32Array(NJ * 2);
    this.cape = [new Ribbon(7, 9), new Ribbon(7, 9.5), new Ribbon(7, 9)];
    this.scarf = [new Ribbon(11, 8), new Ribbon(9, 8)];
    this.ghosts = [];
    this.respawn();
  }
  walker() { return true; }
  footY() { return this.y + HALF; }
  respawn() {
    this.body.setTransform({ x: L.START[0], y: L.START[1] }, 0); setVel(this.body, 0, 0);
    Object.assign(this, { x: L.START[0], y: L.START[1], x0: L.START[0], y0: L.START[1], fling: false, vx: 0, vy: 0, f: 1, hp: 100, ph: 0, ground: false, coyote: 0, jumps: 0, dashT: 0, dashCd: 0, airDash: 1, dropT: 0, slam: false, wallDir: 0, wallLock: 0, squash: 0, lean: 0, crouch: 0, stun: 0, inv: 0, hitF: 0, jumpBuf: 0, dashBuf: 0, landV: 0, pushX: 0, mx: 0, uf: 1, aimF: 1, aimHold: 0, away: 0, skid: 0, axS: 0, lvx: 0, lw: 0, airK: 0, upT0: 0, wantS: 0, gT: 0 });
    for (const r of [...this.cape, ...this.scarf]) r.reset(this.x, this.y - 30);
  }
  get hand() { return { x: this.pts[12], y: this.pts[13] }; }
  push(vx, vy) { this.pushX = clamp(this.pushX + vx, -1400, 1400); const v = this.body.getLinearVelocity(); setVel(this.body, v.x, v.y + vy); this.vy = v.y + vy; }
  hurt(d, dir = 0) {
    if (this.inv > 0 || this.dashT > 0) return false;
    this.inv = .5; this.hitF = .14; this.stun = .07;
    G.fx.sparks(this.x, this.y - 10, 10, sgn(dir), -.3, 420, "#EF3154"); G.audio.hurt(); G.fb.hit("bump", this.x, this.y, dir, 0, 1);
    if (!T.god) { this.hp -= d; if (this.hp <= 0) { this.hp = 100; G.fx.burst(this.x, this.y, "#49FFE1", 40); G.hud.say("再來一次"); G.chain.drop(); this.respawn(); } }
    return true;
  }
  jump() {
    const wall = !this.ground && this.coyote <= 0 && this.wallDir;
    if (G.chain.state === "grapple") { G.chain.letGo(); this.vy = Math.min(this.vy - T.jumpVel * .55, -T.jumpVel * .75); this.jumps = 1; } // 從擺盪中跳出去
    else if (this.ground || this.coyote > 0) { this.vy = -T.jumpVel; this.jumps = 1; this.cut = true; }
    else if (wall) { this.vy = -T.jumpVel * .95; this.vx = -wall * T.moveSpeed * 1.45; this.wallLock = .13; this.f = -wall; this.jumps = 1; G.fx.dust(this.x + wall * 14, this.y + 20, 5, 10); }
    else if (this.jumps < 2) { this.vy = -T.jumpVel * .95; this.jumps = 2; this.cut = true; G.fx.ring(this.x, this.y + 40, 46, "#49FFE1"); G.fx.dust(this.x, this.y + 44, 4, 14); }
    else return false;
    this.ground = false; this.coyote = 0; this.squash = -.2; this.jumpBuf = 0; this.slam = false; this.upT0 = 0;
    G.audio.jump(this.jumps); return true;
  }
  update(h) {
    const I = G.input, p = this.body.getPosition(), v = this.body.getLinearVelocity(), S = G.combo, K = G.chain;
    this.x = p.x; this.y = p.y; this.vx = v.x - this.pushX; this.vy = v.y;
    for (const k of ["jumpBuf", "dashBuf", "coyote", "dashCd", "dropT", "wallLock", "stun", "inv", "hitF", "aimHold"]) if (this[k] > 0) this[k] -= h;
    if (I.take("jump")) this.jumpBuf = .12; if (I.take("dash")) this.dashBuf = .12;
    this.senseGround();
    const mx = this.stun > 0 ? 0 : I.mx, swing = K.state === "grapple"; this.mx = mx;
    this.wallDir = 0; if (!this.ground) for (const d of [-1, 1]) if (G.phys.ray(this.x, this.y - 10, this.x + d * (RAD + 7), this.y - 10, C.STATIC, q => !q.oneWay)) this.wallDir = d;
    // 衝刺：可以取消刺擊後搖和突進尾段
    if (this.dashBuf > 0 && this.dashCd <= 0 && (this.ground || this.airDash > 0)) {
      this.dashBuf = 0; this.dashT = T.dashTime; this.fling = false; this.dashCd = T.dashCd + T.dashTime; this.dashDir = mx ? sgn(mx) : this.f; this.f = this.dashDir;
      if (!this.ground) this.airDash--; this.slam = false; this.stun = 0; S.cancel(); this.squash = -.1; if (swing) K.letGo();
      G.audio.dash(); G.fx.dust(this.x - this.dashDir * 14, this.y + 40, this.ground ? 8 : 3, 16);
    }
    if (this.jumpBuf > 0 && this.stun <= 0) {
      if (I.down && !this.ground && !swing) { if (!this.slam) { this.slam = true; this.dashT = 0; this.vy = 1500; this.vx *= .2; this.jumpBuf = 0; G.audio.whoosh(1); } }
      else if (I.down && this.ground && this.on && !this.on.rail && (this.on.oneWay || this.on.kind !== "static")) { this.dropT = .2; this.jumpBuf = 0; }
      else if (this.jump()) this.dashT = 0;
    }
    if (I.down && I.downEdge && this.ground && this.on && !this.on.rail && (this.on.oneWay || this.on.kind !== "static")) this.dropT = .2;
    I.downEdge = false;
    // 短按跳矮、長按跳高
    this.upT0 += h; if (this.cut && this.upT0 > .035 && this.vy < -180 && !I.jumpHeld) { this.vy *= T.jumpCut; this.cut = false; } if (this.vy >= 0) this.cut = false;

    if (this.dashT > 0) {
      this.dashT -= h; this.vx = this.dashDir * T.dashSpeed; this.vy = 0; this.body.setGravityScale(0);
      if (this.dashT <= 0) this.vx = this.dashDir * T.moveSpeed * (mx === 0 ? .7 : 1.2);
    } else {
      this.body.setGravityScale(this.slam ? 1.5 : swing ? 1 : this.vy > 0 ? 1.14 : Math.abs(this.vy) < 90 && I.jumpHeld ? .82 : 1); // 跳到頂點稍微飄一下，好瞄準
      const top = T.moveSpeed * (K.heavyHeld ? .8 : 1) * (S.mv && this.ground ? .7 : 1); let want = mx * top;
      if (T.moveSmooth > 0) want = this.wantS = lerp(this.wantS || 0, want, 1 - Math.exp(-h / T.moveSmooth));
      if (this.fling && (this.ground || this.wallDir && this.wallDir === sgn(this.vx) || Math.abs(this.vx) < 90)) this.fling = false;
      if (swing) { /* 擺盪由鎖鏈控制 */ }
      else if (this.fling && T.flingKeep > 0) { // 剛從鎖鏈放手：衝勁留著飛，反方向按才慢慢收
        const k = 1 - T.flingKeep * .92, back = mx && sgn(mx) !== sgn(this.vx);
        if (back) this.vx = approach(this.vx, want, T.turnAccel * .32 * h); else if (mx && Math.abs(this.vx) < top) this.vx = approach(this.vx, want, T.accel * h); else this.vx = approach(this.vx, mx ? want : 0, T.decel * .3 * k * h);
      }
      else if (this.wallLock <= 0) {
        const air = this.ground ? 1 : T.airControl, over = Math.abs(this.vx) > top + 1 && (!mx || sgn(mx) === sgn(this.vx));
        if (over && mx) this.vx = approach(this.vx, want, T.decel * (this.ground ? .3 : .1) * h); // 順著衝勁走：慢慢還，不要一格煞死
        else if (over && !this.ground) this.vx = approach(this.vx, 0, T.decel * .3 * h);
        else this.vx = approach(this.vx, want, (!mx ? T.decel : this.vx * mx < -10 ? T.turnAccel : T.accel) * air * h);
      }
      if (this.wallDir && mx && sgn(mx) === this.wallDir && this.vy > 150 && !this.slam) { this.vy = 150; if (Math.random() < h * 20) G.fx.dust(this.x + this.wallDir * 14, this.y + 30, 1, 4); }
      this.vy = Math.min(this.vy, this.slam ? 2100 : 1500);
    }
    this.pushX = approach(this.pushX, 0, (this.ground ? 3400 : 1300) * h);
    setVel(this.body, this.vx + this.pushX, this.vy);
    if (inLava(this.x, this.y + HALF)) { G.fx.lavaPop(this.x); this.vy = -1250; this.jumps = 1; this.airDash = 1; setVel(this.body, this.vx, this.vy); this.hurt(18, 0); }
    if (this.y > L.H + 300) this.respawn();
    this.face(h, mx);
  }
  // 腳看移動方向，上半身看瞄準方向：可以邊退邊打，滑鼠亂甩也不會整個人翻來翻去
  face(h, mx) {
    const I = G.input, S = G.combo, K = G.chain, act = !!S.mv || K.state !== "idle" || this.aimHold > 0, ax = I.aim.x;
    if (this.dashT > 0) this.away = 0;
    else if (mx) { this.f = sgn(mx); this.away = 0; }
    else if (I.aiming && Math.abs(ax) > 46 && sgn(ax) !== this.f && !K.spinning) { if ((this.away += h) > (K.swinging ? .3 : act ? .05 : .13)) { this.f = sgn(ax); this.away = 0; } } else this.away = 0;
    if (Math.abs(ax) > 34 && !S.mv) this.aimF = sgn(ax);
    const look = act && !K.spinning ? this.aimF : this.f, to = lerp(this.f, look, T.upperBody);
    this.uf = lerp(this.uf, to, 1 - Math.exp(-h / (.018 + .035 * T.animSmooth)));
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
    this.slam = false; this.stun = .07;
    const x = this.x, y = this.y + 44;
    G.fb.hit("slam", x, y, 0, 1, 1.2); G.fx.dust(x, y, 18, 110); G.audio.thud(1, x);
    for (const e of [...G.enemies.list]) { const dx = e.x - x; if (Math.abs(dx) < 210 && Math.abs(e.y - this.y) < 110) { const f = 1 - Math.abs(dx) / 260; G.combat.hurt(e, 46 * f, sgn(dx) * 420 * f, -380 * f, { force: true, src: "slam" }); } }
    if (this.on?.kind === "piece") G.destr.damage(this.on, 75, x, y, 0, 900);
    for (const q of [...G.destr.props]) if (Math.abs(q.x - x) < 190 && Math.abs(q.y - this.y) < 90) G.destr.hitProp(q, 24, (q.x - x) * 2, -520);
    G.game.score("重擊落地", 60);
  }
  // 姿勢、披風、殘影。動畫可以有慣性，但完全不影響上面的操作速度
  animate(h) {
    const p = this.body.getPosition(); this.x = p.x; this.y = p.y;
    const S = G.combo, K = G.chain, sm = T.animSmooth, ease = t => 1 - Math.exp(-h / Math.max(.001, t * sm)), vx = this.vx, sp = Math.abs(vx), on = this.ground && this.dashT <= 0;
    const braking = on && sp > 90 && (!this.mx || sgn(this.mx) !== sgn(vx));
    this.skid = lerp(this.skid, braking ? clamp(sp / 260, 0, 1) : 0, 1 - Math.exp(-h / (braking ? .025 : .07)));
    if (braking && sp > 230 && Math.random() < h * 34) G.fx.dust(this.x + sgn(vx) * 16, this.y + 44, 1, 5);
    const run = on ? clamp(sp / 280, 0, 1) * (1 - this.skid * .85) : 0, stride = 15 + 14 * clamp(sp / 390, 0, 1.3);
    this.ph += sp * h / stride; // 步頻跟著速度走，腳不會在地上滑
    this.squash = lerp(this.squash, 0, 1 - Math.pow(.0004, h)); this.crouch = lerp(this.crouch, 0, 1 - Math.pow(.002, h));
    this.axS = lerp(this.axS, clamp((vx - this.lvx) / h / 5000, -1, 1), 1 - Math.exp(-h / .05)); this.lvx = vx;
    const heavy = K.held && K.att?.load > 2.5;
    // 前傾：速度＋起步加速＋煞車後仰，全部用世界方向算
    let lw = clamp(vx / 390, -1.2, 1.2) * .15 * (this.ground ? 1 : .8) + this.axS * .2 - sgn(vx) * this.skid * .26;
    if (this.dashT > 0) lw = this.dashDir * .95;
    if (S.mv) lw += (S.mv.slam ? S.slamTo : S.f) * .34 * Math.sin(Math.PI * Math.min(1, S.u * 1.25)); // 出招時整個人壓上去
    if (this.slam) lw = this.f * .5;
    if (K.held) lw += clamp(K.pull, -1, 1) * .42; // 甩重物時身體往反方向出力
    this.lw = lerp(this.lw, clamp(lw, -1.1, 1.1), 1 - Math.exp(-h / (this.dashT > 0 || S.mv ? .02 : .03 + .03 * sm)));
    let armR = null, armL = null; if (K.state !== "idle") { const d = K.tip(); armR = { a: Math.atan2(d.y - this.y + 26, d.x - this.x), e: K.state === "shoot" ? 1 : .8 + .18 * K.tension }; if (S.mv || K.swinging && (heavy || K.charge > .3)) armL = { a: armR.a, e: .62 }; } // 重的、快的用兩隻手拉
    const brace = K.swinging ? clamp(Math.abs(K.pull) * .5 + K.charge * .2, 0, .5) : 0;
    this.airK = lerp(this.airK, this.vy, 1 - Math.exp(-h / .04));
    pose(this.tmp, { x: 0, y: 0, s: 1, f: this.f, uf: this.uf, ph: this.ph, run, stride, md: sgn(vx || this.f), skid: this.skid, air: !this.ground, vy: this.airK, lw: this.lw, crouch: clamp(this.crouch + (S.mv ? .22 : 0) + (this.dashT > 0 ? .5 : 0) + this.skid * .3 + brace, 0, 1), armL, armR, t: G.time });
    // 關節各自柔化：腿快、手依動作，姿勢切換不會跳格
    const kl = ease(.022), ka = S.mv || K.state !== "idle" ? ease(.008) : ease(.035), q = this.squash, fy = this.y + HALF + 1;
    for (let i = 0; i < NJ; i++) { const k = i > 6 || i < 3 ? kl : ka; for (let d = 0; d < 2; d++) this.loc[i * 2 + d] += (this.tmp[i * 2 + d] - this.loc[i * 2 + d]) * (sm ? k : 1); this.pts[i * 2] = this.x + this.loc[i * 2] * (1 + q * .5); this.pts[i * 2 + 1] = fy + this.loc[i * 2 + 1] * (1 - q * .55); }
    const nx = this.pts[0], ny = this.pts[1], t = G.time, w = Math.sin(t * 3.1) * 260 + Math.sin(t * 7.3) * 120, g = 1500, bk = -this.uf;
    this.cape.forEach((r, i) => r.step(h, nx + bk * (1 + i * 3.5), ny + 1 + i, bk * (500 + i * 260) + w - vx * .9, g));
    this.scarf.forEach((r, i) => r.step(h, nx + bk * 3, ny - 2, bk * (900 - i * 200) + w * 2.2 - vx * 1.4, g * (.35 + i * .25)));
    const fast = this.dashT > 0 || this.slam;
    this.gT -= h; if (fast && this.gT <= 0 && T.trail > 0) { this.gT = .022; this.ghosts.push({ p: this.pts.slice(), a: 1 }); if (this.ghosts.length > 14) this.ghosts.shift(); }
    for (const o of this.ghosts) o.a -= h * 4.2 / Math.max(.1, T.trail); if (this.ghosts.length && this.ghosts[0].a <= 0) this.ghosts.shift();
  }
}
