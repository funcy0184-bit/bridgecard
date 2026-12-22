// 撞擊結算：誰用多快的速度撞到什麼，就造成多大的傷害。被撞飛的人會繼續撞下一個。
import { G, clamp, rnd, sgn, segDist2 } from "./ctx.js";
import { T } from "./tuning.js";
import { addVel, setVel } from "./physics.js";

export class Combat {
  constructor() { this.pairs = new Map(); this.last = 0; }
  hurt(e, dmg, vx, vy, o = {}) {
    if (e.gone || !e.body) return;
    const res = 1 - T.kbResist, m = 1 / Math.pow(e.massF * T.enemyMass, .55); vx *= res * m; vy *= res * m;
    e.flash = .09; e.hp -= dmg;
    const f = Math.hypot(vx, vy);
    if (o.force || f > 620 || e.dead || e.hp <= 0) { if (e.state === "pinned") e.dropPin(); e.fall(); if (f) { e.addVel(vx, vy); e.chest.setAngularVelocity(e.chest.getAngularVelocity() + clamp(vx / 160, -9, 9)); e.hot = 1.2; e.t = 0; e.still = 0; if (o.src) e.src = o.src; } }
    else { e.state = "stagger"; e.t = 0; e.atk = 0; e.f = -sgn(vx || 1); addVel(e.body, vx, vy * .4); }
    if (e.hp <= 0 && !e.dead) { e.kill(); G.game.score(o.env ? "環境擊殺" : "擊倒", o.env ? 70 : 35); }
  }
  update(h) {
    for (const ev of G.phys.events.splice(0)) this.contact(ev);
    // 被甩、被丟、被撞飛的人 → 掃過路上每一個人
    const L = G.enemies.list;
    for (const a of L) {
      if (a.gone || !a.rag || a.state === "impale" || a.state === "pinned") continue;
      const v = a.body.getLinearVelocity(), sp = Math.hypot(v.x, v.y);
      if (sp < (a.state === "grab" ? 480 : 560) || !(a.hot > 0 || a.state === "grab")) continue;
      this.sweep(a, a.x, a.y, v, sp, 30 * a.s, a.massF);
    }
    for (const q of [...G.destr.props, ...G.destr.debris]) if (q.hot > 0 && q.body) { const v = q.body.getLinearVelocity(), sp = Math.hypot(v.x, v.y), c = q.body.getPosition(); if (sp > 480) this.sweep(q, c.x, c.y, v, sp, 26, q.massF || 1); }
    if (this.pairs.size > 200) this.pairs.clear();
  }
  sweep(a, x, y, v, sp, r, mass) {
    const px = a.px ?? x, py = a.py ?? y;
    for (const b of [...G.enemies.list]) {
      if (b === a || b.gone || b.state === "impale" || b.state === "grab") continue;
      const R = r + 24 * b.s;
      if (segDist2(b.x, b.y, px, py, x, y) > R * R) continue;
      const w = b.body.getLinearVelocity(), rvx = v.x - w.x, rvy = v.y - w.y, rel = Math.hypot(rvx, rvy);
      if (rel < 420 || b.dead && rel < 800) continue;
      const key = (a.id || 0) * 1e5 + b.id, last = this.pairs.get(key);
      if (last && G.time - last < .3) continue;
      this.pairs.set(key, G.time);
      const n = (a.chainN || 0) + 1, k = clamp(Math.sqrt(mass / b.massF), .4, 1.35) * T.impact, dx = v.x / sp, dy = v.y / sp, side = b.y < y - 8 ? -1 : 1;
      if (b.massF > 2.5 && b.state === "walk" && rel < 900) { b.state = "stagger"; b.t = 0; }
      this.hurt(b, (rel - 300) * .034 * T.collDmg * Math.min(mass, 2), dx * sp * .82 * k + rnd(-70, 70), (dy * sp * .7 - 240 - rnd(120)) * k * (side > 0 ? 1 : 1.1), { force: b.massF < 2.5 || rel > 900, src: "bowl" });
      b.chainN = n; b.hot = 1.3; this.pairs.set(b.id * 1e5 + (a.id || 0), G.time);
      if (a.kind === "enemy") { a.hp -= (rel - 300) * .009 * T.collDmg; if (a.hp <= 0 && !a.dead) a.kill(); const keep = clamp(T.retention - (b.massF > 2.5 ? .35 : 0), .1, 1); a.setVel(v.x * keep, v.y * keep); a.chainN = Math.max(a.chainN, n - 1); }
      else setVel(a.body, v.x * T.retention, v.y * T.retention);
      const mxp = (x + b.x) / 2, myp = (y + b.y) / 2;
      G.game.impact(mxp, myp, dx, dy, clamp(rel / 1900, .3, 1.15)); G.audio.thud(clamp(rel / 1900, .3, 1), mxp);
      G.game.chainHit(n);
    }
  }
  contact(ev) {
    let { a, b, A, B, speed, nx, ny, x, y, va, vb } = ev;
    if (!A || !B) return;
    const rank = { enemy: 0, prop: 1, piece: 2, debris: 3, static: 4, player: 5 };
    if (rank[b.kind] < rank[a.kind]) { [a, b, A, B, va, vb] = [b, a, B, A, vb, va]; nx = -nx; ny = -ny; }
    if (a.kind === "player" || b.kind === "player" || a.gone || a.dead && a.kind !== "enemy" || b.dead && b.kind !== "enemy") return;
    if (a.kind === "enemy") return this.enemyContact(a, b, speed, nx, ny, x, y, va, vb);
    if (a.kind === "prop") return this.propContact(a, b, speed, nx, ny, x, y, va);
    if (a.kind === "piece" && a.dyn || b.kind === "piece" && b.dyn) return this.pieceContact(a, b, speed, x, y, va, vb);
    if (b.kind === "debris" && a.kind === "piece" && speed > 650) G.destr.damage(a, (speed - 500) * .012 * b.massF * T.impactMul, x, y);
    if (speed > 380 && Math.random() < .4) { G.fx.dust(x, y, 2, 8); G.audio.pebble(clamp(speed / 1400, .1, .6), x); }
  }
  enemyContact(e, o, sp, nx, ny, x, y, va, vb) {
    if (!e.body) return;
    if (!e.rag) { // 站著被東西砸到
      const v = Math.hypot(vb.x, vb.y); if (o.kind === "static" || v < 330 || sp < 330) return;
      const m = o.kind === "piece" ? 3 : o.massF || 1;
      this.hurt(e, (sp - 200) * .045 * Math.min(4, m) * T.collDmg, vb.x * .7, vb.y * .3 - 160, { force: true, env: true }); G.game.impact(x, y, vb.x / v, vb.y / v, clamp(sp * m / 2600, .3, 1.1)); return;
    }
    if (e.state === "impale" || sp < 360 || e.imp > 0) return;
    e.imp = .075;
    const hot = e.hot > 0 || e.state === "grab", m = e.massF * T.enemyMass, k = clamp(sp / 1900, .15, 1.35) * T.impact;
    if (o.kind === "prop") { G.destr.hitProp(o, (sp - 200) * .06, va.x * .5, va.y * .5); }
    let broke = false;
    if (o.kind === "piece" && hot) broke = G.destr.damage(o, Math.max(0, sp - 340) * .055 * Math.sqrt(m) * T.impactMul, x, y, va.x, va.y);
    this.hurt(e, Math.max(0, sp - 420) * .026 * T.collDmg, 0, 0, { force: true, env: true, quiet: true });
    if (broke) e.setVel(va.x * .72, va.y * .72); // 撞穿過去
    if (!hot || sp < 520) { if (sp > 420) { G.fx.dust(x, y, 3, 10); G.audio.thud(.2, x); } return; }
    G.game.impact(x, y, nx, ny, k); G.audio.thud(clamp(k, .2, 1), x); G.fx.dust(x, y, 4 + k * 12 | 0, 30); G.fx.sparks(x, y, 4 + k * 14 | 0, -nx, -ny, 300 + sp * .22, "#FFF1C5");
    if (k > .75) { G.fx.shock(x, y, 90 + k * 60); if (o.kind === "static" && !o.oneWay) G.fx.cracks(x, y); }
    if (e.pin > 0 && o.kind === "static" && !o.oneWay && ny > -.5 && ny < .5 && sp > 900) { e.pinTo({ x, y }); G.game.score("釘牆上", 70); return; }
    if (sp > 900) G.game.score(o.kind === "piece" ? "拿人砸樓" : ny > .5 ? "重摔" : ny < -.5 ? "撞天花板" : "撞牆", 25);
  }
  propContact(p, o, sp, nx, ny, x, y, va) {
    if (sp < 330) return;
    const k = clamp(sp / 1500, .1, 1);
    if (p.type === "barrel" && sp > 620) return G.destr.explode(p);
    if (o.kind === "piece") G.destr.damage(o, Math.max(0, sp - 340) * .045 * Math.min(4, p.massF) * T.impactMul, x, y, va.x, va.y);
    if (p.type === "hanger") { if (!p.rope && sp > 420) { G.game.impact(x, y, 0, 1, 1.1); G.fx.shock(x, y, 150); G.fx.dust(x, y, 20, 90); G.audio.metal(1, x); G.audio.thud(1, x); for (const e of [...G.enemies.list]) if (Math.abs(e.x - x) < 130 && Math.abs(e.y - y) < 110) this.hurt(e, 90, sgn(e.x - x) * 700, -600, { force: true, env: true }); } return; }
    if (p.type === "crate") { if (sp > 760) { G.game.impact(x, y, nx, ny, .5); G.destr.breakProp(p, va.x * .5, va.y * .5); } else G.audio.wood(k * .5, x); }
    G.fx.dust(x, y, 3, 14);
  }
  pieceContact(a, b, sp, x, y, va, vb) {
    if (sp < 260) return;
    G.audio.rubble(clamp(sp / 1300, .2, 1), x); G.fx.dust(x, y, 6, 40); G.cam.shake(clamp(sp / 260, 1, 5), 0, 1);
    const P = a.kind === "piece" && a.dyn ? a : b, O = P === a ? b : a, pv = P === a ? va : vb;
    if (O.kind === "piece") { if (!O.dyn) G.destr.damage(O, sp * .1 * T.impactMul * Math.min(2, P.w * P.h / 4000), x, y, 0, 300); else if (sp > 500) G.destr.queue.push({ t: .02, f: () => G.destr.shatter(O) }); }
    if (O.kind === "prop") G.destr.hitProp(O, sp * .08, 0, 100);
    if (sp > 430 && !P.brk) { P.brk = true; G.destr.queue.push({ t: rnd(.01, .06), f: () => G.destr.shatter(P, pv.x * .3, 0) }); }
  }
}
