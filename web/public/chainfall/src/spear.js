// 長矛：按下去立刻刺，按住接著蓄力，放開突進，一路把人串起來再整串甩出去。
import { G, clamp, lerp, wrap, rnd, sgn, segDist2 } from "./ctx.js";
import { T } from "./tuning.js";
import { C, setVel } from "./physics.js";

export class SpearWeapon {
  constructor() { this.reset(); }
  reset() { this.jabT = 0; this.jabDur = .2; this.n = 0; this.held = false; this.charging = false; this.chargeT = 0; this.lunge = null; this.skewer = []; this.hits = new Set(); this.a = 0; this.buf = 0; this.sinceJab = 9; this.sa = -1; this.sv = 0; this.full = false; this.flash = 0; }
  aimDir() {
    const I = G.input, p = G.player; let a = Math.atan2(I.aim.y, I.aim.x);
    const auto = I.touch && !I.spearAim, cone = auto ? 9 : .2 * T.aimAssist; let best = null, bs = 1e9;
    if (I.touch && !I.aiming) a = p.f > 0 ? 0 : Math.PI;
    if (!I.touch || T.autoAim) for (const e of G.enemies.list) if (!e.dead && !e.gone) {
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy), da = Math.abs(wrap(Math.atan2(dy, dx) - a));
      if (d < T.spearRange * (auto ? 2.4 : 1.5) && da < cone) { const s = d * (1 + da * (auto ? .8 : 3)); if (s < bs) { bs = s; best = Math.atan2(dy, dx); } }
    }
    if (best !== null) a = best;
    return a;
  }
  press() {
    this.held = true;
    if (G.chain.held) return this.combo();
    if (this.jabT > this.jabDur * .35 || this.lunge) { this.buf = .14; return; }
    this.jab();
  }
  release() { this.held = false; if (this.charging) this.startLunge(); }
  cancel() { this.charging = false; this.chargeT = 0; this.jabT = 0; }
  speed() { return T.spearSpeed * (1 + G.game.rhythm * .06); }
  power() { return T.knock * (1 + G.game.rhythm * .05); }
  jab() {
    const p = G.player; this.a = this.aimDir(); this.n = this.sinceJab < .5 ? (this.n + 1) % 3 : 0; this.sinceJab = 0;
    this.jabDur = (this.n === 2 ? .27 : .2) / this.speed(); this.jabT = this.jabDur; this.hits.clear(); this.id = G.game.actionId(); this.struck = false; this.chargeT = 0; this.charging = false;
    const cx = Math.cos(this.a); p.aimHold = .3; if (Math.abs(cx) > .2) p.aimF = sgn(cx);
    if (p.ground) p.pushX = clamp(p.pushX + cx * (this.n === 2 ? 300 : 150) * (p.mx * cx < 0 ? .3 : 1), -500, 500); else if (p.vy > -100) { p.vy *= .35; setVel(p.body, p.vx, p.vy - 40); }
    G.audio.thrust(this.n === 2 ? 1 : .6);
  }
  startLunge() {
    const k = clamp(this.chargeT / T.chargeTime, .2, 1), p = G.player;
    this.charging = false; this.full = false; this.a = this.aimDir(); this.id = G.game.actionId(); this.hits.clear(); this.skewer = []; this.struck = false;
    this.lunge = { x: Math.cos(this.a), y: Math.sin(this.a), v: 1500 + 500 * k, t: .09 + .13 * k, k };
    p.slam = false; p.dashT = 0; if (Math.abs(this.lunge.x) > .2) p.f = sgn(this.lunge.x);
    G.audio.lunge(k); G.fx.dust(p.x, p.y + 40, 10, 20); G.fx.ring(p.x, p.y, 70, "#49FFE1");
  }
  // 雙武器合體：鎖鏈上的人直接變砲彈
  combo() {
    const K = G.chain, o = K.tgt, A = K.att, p = G.player; if (!A?.alive) return; const c = K.targetPos(), v = A.vel(), m = K.mult;
    let a = Math.atan2(c.y - p.y, c.x - p.x); const aim = Math.atan2(G.input.aim.y, G.input.aim.x);
    a += clamp(wrap(aim - a), -.6, .6);
    const s = (2700 + Math.min(900, Math.hypot(v.x, v.y) * .4)) * T.chargePower * (1 + G.game.rhythm * .04) * (1 + (m - 1) * .35) / Math.pow(Math.max(1, A.load), .25);
    this.a = a; this.jabDur = this.jabT = .3; this.n = 2; this.hits.clear(); if (o.kind === "enemy") this.hits.add(o); this.id = G.game.actionId(); this.sinceJab = 0; this.struck = true;
    G.game.rhythmHit("L", this.id);
    const sp = Math.min(s, 5200), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp; o.boost = m;
    if (o.kind === "enemy") { G.combat.hurt(o, 30, 0, 0, { force: true, quiet: true }); o.pin = 1.2; } A.launch(vx, vy, "cannon"); K.retract();
    p.aimHold = .4; p.aimF = sgn(Math.cos(a)); p.pushX = clamp(p.pushX - Math.cos(a) * 260, -600, 600);
    G.fb.hit("heavy", c.x, c.y, Math.cos(a), Math.sin(a), 1.2); G.fx.streak(c.x, c.y, vx, vy); G.cam.lead(vx); G.audio.cannon();
    G.game.score("鎖鏈砲彈", 90);
  }
  update(h) {
    const p = G.player; this.sinceJab += h; if (this.flash > 0) this.flash -= h;
    if (this.buf > 0) { this.buf -= h; if (this.jabT <= this.jabDur * .3 && !this.lunge) { this.buf = 0; if (G.chain.held) this.combo(); else this.jab(); if (!this.held) this.chargeT = 0; } }
    if (this.jabT > 0) {
      this.jabT -= h; const k = 1 - this.jabT / this.jabDur;
      if (k > .12 && k < .62) this.strike(T.spearRange * (this.n === 2 ? 1.12 : 1), this.n === 2 ? 34 : 22, T.spearForce * (this.n === 2 ? 1.45 : .52), this.n === 2 ? 420 : 170);
    } else if (this.held && !this.lunge && !G.chain.held && p.dashT <= 0) {
      this.charging = true; this.chargeT += h;
      if (!this.full && this.chargeT >= T.chargeTime) { this.full = true; this.flash = .2; G.audio.full(); G.fx.ring(p.x, p.y, 54, "#FFF1C5"); }
      if (Math.random() < h * 30) G.fx.gather(p.spearHand.x, p.spearHand.y);
    } else if (!this.held) this.charging = false;
    if (this.lunge) this.doLunge(h);
  }
  strike(range, dmg, force, up) {
    const p = G.player, ca = Math.cos(this.a), sa = Math.sin(this.a), x1 = p.x + ca * range, y1 = p.y - 12 + sa * range;
    for (const e of [...G.enemies.list]) if (!this.hits.has(e) && !e.gone && segDist2(e.x, e.y, p.x, p.y - 12, x1, y1) < (30 * e.s + 8) ** 2) {
      this.hits.add(e); G.game.rhythmHit("L", this.id);
      const k = this.power(); G.combat.hurt(e, dmg, ca * force * k, sa * force * k - up, { src: "spear", force: this.n === 2 });
      G.fx.slash(e.x, e.y, this.a); G.fb.hit(this.n === 2 ? "bump" : "light", e.x, e.y, ca, sa, 1);
    }
    for (const q of [...G.destr.props]) if (!this.hits.has(q) && segDist2(q.x, q.y, p.x, p.y - 12, x1, y1) < 34 * 34) {
      this.hits.add(q); G.destr.hitProp(q, 24, ca * force * 1.1, sa * force - 220); if (q.type !== "barrel") q.hot = 1; G.fb.hit("light", q.x, q.y, ca, sa, 1);
    }
    if (!this.struck) { const w = G.phys.ray(p.x, p.y - 12, x1, y1, C.STATIC | C.PIECE, d => !d.oneWay && !d.dyn);
      if (w) { this.struck = true; G.fx.sparks(w.x, w.y, 9, w.nx, w.ny, 420, "#FFF1C5"); G.audio.metal(.4, w.x); if (w.data.kind === "piece") G.destr.damage(w.data, 14, w.x, w.y, ca * 300, sa * 300); } }
  }
  doLunge(h) {
    const L = this.lunge, p = G.player, reach = T.spearRange * .95; L.t -= h;
    const x1 = p.x + L.x * reach, y1 = p.y - 12 + L.y * reach;
    for (const e of G.enemies.list) if (!this.hits.has(e) && !e.gone && segDist2(e.x, e.y, p.x, p.y - 12, x1, y1) < (32 * e.s + 10) ** 2) {
      this.hits.add(e); G.game.rhythmHit("L", this.id);
      if (this.skewer.length < T.pierce && e.massF < 3) { this.skewer.push(e); e.impale(); G.combat.hurt(e, 34 * L.k + 12, 0, 0, { force: true, quiet: true }); G.fx.sparks(e.x, e.y, 14, L.x, L.y, 700, "#EF3154"); G.audio.stab(); G.fb.hit("light", e.x, e.y, L.x, L.y, 1.2); }
      else G.combat.hurt(e, 40 * L.k + 16, L.x * 900, L.y * 900 - 200, { force: true });
    }
    for (const q of [...G.destr.props]) if (!this.hits.has(q) && segDist2(q.x, q.y, p.x, p.y - 12, x1, y1) < 40 * 40) { this.hits.add(q); G.destr.hitProp(q, 60, L.x * 1300, L.y * 1300 - 260); if (!q.dead) q.hot = 1.4; }
    for (const q of [...G.destr.pieces]) if (!this.hits.has(q) && !q.dead) { const c = q.body.getPosition(); if (Math.abs(p.x + L.x * 60 - c.x) < q.w / 2 + 26 && Math.abs(p.y + L.y * 60 - c.y) < q.h / 2 + 26 && (q.type === "pillar" || q.type === "block" || Math.abs(L.y) > .5)) { this.hits.add(q); G.destr.damage(q, (40 + 45 * L.k) * T.chargePower, c.x, p.y, L.x * 900, L.y * 900); G.fb.hit("wall", c.x, p.y, L.x, L.y, .8); } }
    this.skewer.forEach((e, i) => { const d = 62 + (this.skewer.length - 1 - i) * 24; e.follow(p.x + L.x * d, p.y - 8 + L.y * d, L.x * L.v, L.y * L.v, h); });
    if (Math.random() < h * 90) G.fx.dust(p.x, p.y + 34, 1, 8);
    const v = p.body.getLinearVelocity(), stuck = L.age > .03 && Math.hypot(v.x, v.y) < L.v * .3; L.age = (L.age || 0) + h;
    if (L.t <= 0 || stuck) this.endLunge(stuck);
  }
  endLunge(stuck) {
    const L = this.lunge, p = G.player, n = this.skewer.length; this.lunge = null; this.chargeT = 0;
    if (n) {
      const s = (1250 + 650 * L.k) * T.chargePower * this.power();
      this.skewer.forEach((e, i) => { e.unimpale(); e.launch(L.x * s * (1 - i * .07) + rnd(-40, 40), L.y * s * (1 - i * .07) - 150 + rnd(-60, 60), "skewer"); });
      G.fb.hit(n > 1 ? "heavy" : "wall", p.x + L.x * 90, p.y + L.y * 90, L.x, L.y, n > 1 ? 1 : .7); G.audio.cannon();
      if (n > 1) G.game.score(`烤肉串 ×${n}`, 40 * n);
    }
    this.skewer = [];
    p.vx = L.x * T.moveSpeed * (stuck ? 0 : 1.2); p.vy = Math.min(L.y * 420, 420) - (p.ground ? 0 : 120); setVel(p.body, p.vx, p.vy);
  }
  // 給畫面用：手的角度、伸長、矛的位置
  pose(aimA, p) {
    if (this.lunge) return { hand: this.a, ext: .95 };
    if (this.jabT > 0) { const k = 1 - this.jabT / this.jabDur, e = k < .3 ? Math.sin(k / .3 * Math.PI / 2) : 1 - (k - .3) / .7 * .75; return { hand: this.a, ext: lerp(.25, 1, e) }; }
    if (this.charging) return { hand: aimA + Math.PI * .92, ext: .8 };
    return { hand: p.uf >= 0 ? .75 : Math.PI - .75, ext: .62 };
  }
  // 收著的時候矛有自己的重量：跑、跳、轉身會慢半拍跟上
  settle(h, p, aimA) {
    if (this.lunge || this.jabT > 0) { this.sa = this.a; this.sv = 0; return; }
    let to; if (this.charging) to = aimA; else { const r = clamp(Math.abs(p.vx) / 380, 0, 1), up = p.ground ? lerp(-1.02, -.3, r) : -.5 - clamp(p.vy / 2600, -.35, .5); to = p.uf >= 0 ? up : Math.PI - up; }
    const d = wrap(to - this.sa), k = this.charging ? 1400 : 300; this.sv += (d * k - this.sv * (this.charging ? 62 : 24)) * h; this.sa = wrap(this.sa + this.sv * h);
  }
  // 矛身兩端（世界座標）
  line() {
    const p = G.player, h = p.spearHand; let a, back = 44, front = 96;
    if (this.lunge) { a = this.a; front = 128; back = 40; }
    else if (this.jabT > 0) { a = this.a; const k = 1 - this.jabT / this.jabDur; front = 90 + 60 * Math.sin(clamp(k / .5, 0, 1) * Math.PI); }
    else if (this.charging) { a = this.sa; front = 104; const j = this.full ? rnd(-1, 1) : 0; return { x0: h.x - Math.cos(a) * 30 + j, y0: h.y - Math.sin(a) * 30 + j, x1: h.x + Math.cos(a) * front + j, y1: h.y + Math.sin(a) * front + j, a }; }
    else a = this.sa;
    return { x0: h.x - Math.cos(a) * back, y0: h.y - Math.sin(a) * back, x1: h.x + Math.cos(a) * front, y1: h.y + Math.sin(a) * front, a };
  }
}
