// 撞擊結算：誰用多快的速度撞到什麼，就造成多大的傷害。被撞飛的人會繼續撞下一個。
import { G, clamp, rnd, sgn, segDist2 } from "./ctx.js";
import { T } from "./tuning.js";
import { addVel } from "./physics.js";
import { attachable } from "./attach.js";

const HURT_CAP = 150, BREAK_CAP = 320; // 倍率再怎麼疊，單次傷害也不超過這裡
export class Combat {
  constructor() { this.pairs = new Map(); }
  // 掛在鎖鏈上的用當下動能；丟出去的用放手那一刻的動能
  boost(o) { return G.chain.held && G.chain.tgt === o ? G.chain.mult : o.boost || 1; }
  hurt(e, dmg, vx, vy, o = {}) {
    if (e.gone || !e.body) return;
    const res = 1 - T.kbResist, m = 1 / Math.pow(e.massF * T.enemyMass, .55); vx *= res * m; vy *= res * m;
    e.flash = .09; e.hp -= Math.min(dmg, HURT_CAP); if (G.chain.tgt === e) G.chain.daze(dmg);
    vx *= T.knock; vy *= T.knock; const f = Math.hypot(vx, vy); if (f > T.maxVel) { vx *= T.maxVel / f; vy *= T.maxVel / f; }
    if (o.force || f > 620 || e.dead || e.hp <= 0) { if (e.state === "pinned") e.dropPin(); e.fall(); if (f) { e.hitT = .12; e.addVel(vx, vy); const q = e.body.getLinearVelocity(), cap = T.popCap * (o.lift || 1); if (q.y < -cap) e.setVel(q.x, -cap); /* 往上飛有上限：打得遠，但不會被打成彈跳球 */ e.chest.setAngularVelocity(clamp(e.chest.getAngularVelocity() + clamp(vx / 220, -6, 6), -14, 14)); e.hot = 1.2; e.t = 0; e.still = 0; if (o.src) e.src = o.src; } }
    else { e.state = "stagger"; e.t = 0; e.atk = 0; e.f = -sgn(vx || 1); addVel(e.body, vx, vy * .4); }
    if (e.hp <= 0 && !e.dead) { e.kill(); G.game.score(o.env ? "環境擊殺" : "擊倒", o.env ? 70 : 35); }
  }
  update() {
    const seen = new Set(); // 同一步裡同一對只處理一次
    for (const ev of G.phys.events.splice(0)) { const k = this.key(ev.a, ev.b); if (seen.has(k)) continue; seen.add(k); this.contact(ev); }
    // 被甩、被丟、被撞飛的東西 → 掃過路上每一個人（用上一步到這一步的線段，速度再快也不會穿過去）
    for (const a of G.enemies.list) {
      if (a.gone || !a.rag || a.state === "impale" || a.state === "pinned") continue;
      const v = a.body.getLinearVelocity(), sp = Math.hypot(v.x, v.y);
      if (sp > (a.state === "grab" ? 480 : 560) && (a.hot > 0 || a.state === "grab")) this.sweep(a, a.x, a.y, v, sp);
    }
    for (const L of [G.destr.props, G.destr.debris]) for (const q of L) if (q.hot > 0 && q.body) { const v = q.body.getLinearVelocity(), sp = Math.hypot(v.x, v.y); if (sp > 480) { const c = q.body.getWorldCenter(); this.sweep(q, c.x, c.y, v, sp); } }
    if (this.pairs.size > 300) this.pairs.clear();
  }
  id(o) { return o.uid ||= ++this.n || (this.n = 1); }
  key(a, b) { const i = this.id(a), j = this.id(b); return i < j ? i * 1e6 + j : j * 1e6 + i; }
  sweep(a, x, y, v, sp) {
    const A = attachable(a), gear = A.gear, px = a.px ?? x, py = a.py ?? y, held = G.chain.tgt === a, m = this.boost(a), mass = A.load, r = A.collisionRadius * (gear ? T.gearRadius : 1) * (A.specialEffect === "cleave" && held ? 1.15 : 1);
    for (const b of [...G.enemies.list]) {
      if (b === a || b.gone || b.state === "impale" || b.state === "grab") continue;
      const R = r + 24 * b.s; if (segDist2(b.x, b.y, px, py, x, y) > R * R) continue;
      const w = b.body.getLinearVelocity(), rel = Math.hypot(v.x - w.x, v.y - w.y); if (rel < 420 || b.dead && rel < 800) continue;
      const key = this.key(a, b), last = this.pairs.get(key); if (last !== undefined && G.time - last < .3) continue; this.pairs.set(key, G.time);
      const n = (a.chainN || 0) + 1, k = clamp(Math.sqrt(mass / b.massF), .4, 1.5) * T.impact * (A.specialEffect === "bash" ? 1.35 : 1), dx = v.x / sp, dy = v.y / sp, low = b.y < y - 8, push = Math.min(sp, 3400) * (1 + (m - 1) * .12), kb = Math.min(A.impactDamage, 1.5) * (gear ? T.gearDmg : 1);
      if (b.massF > 2.5 && b.state === "walk" && rel < 900) { b.state = "stagger"; b.t = 0; }
      this.hurt(b, (rel - 300) * .026 * T.collDmg * A.impactDamage * (gear ? T.gearDmg : Math.min(mass, 2)) * (1 + (m - 1) * .55), (dx * push * .56 * k + rnd(-50, 50)) * Math.pow(.82, n - 1), (Math.min(0, dy) * push * .3 - 130 - rnd(60)) * k * (low ? 1.1 : 1), { force: b.massF < 2.5 || rel * kb > 900, src: "bowl" });
      b.chainN = n; b.hot = 1.3; b.boost = 1 + (m - 1) * .5;
      const keep = clamp((held ? T.retention : T.throwKeep) - (b.massF > 2.5 ? .35 / Math.sqrt(mass) : 0) + (gear ? .06 : 0), .1, 1); A.setVel(v.x * keep, v.y * keep);
      if (a.kind === "enemy") { a.hp -= (rel - 300) * .006 * T.collDmg; if (a.hp <= 0 && !a.dead) a.kill(); a.chainN = Math.max(a.chainN, n - 1); }
      const mx = (x + b.x) / 2, my = (y + b.y) / 2, f = clamp(rel / 2400, .3, 1.2), second = n > 1;
      G.fb.hit("bump", mx, my, dx, dy, f, { second }); G.fx.sparks(mx, my, second ? 3 : 7, dx, dy, 300 + rel * .16, "#FFF1C5"); G.audio.thud(f * (second ? .6 : 1), mx);
      if (A.specialEffect === "cleave") { G.fx.slash(b.x, b.y, Math.atan2(dy, dx) + Math.PI / 2); G.audio.stab(); } else if (gear) G.audio.metal(A.specialEffect === "bash" ? 1 : .6, mx);
      G.game.chainHit(n);
      if (gear && this.gearHit(a, held, x, y)) return;
    }
  }
  contact(ev) {
    let { a, b, A, B, speed, nx, ny, x, y, va, vb } = ev; if (!A || !B) return;
    const rank = { enemy: 0, prop: 1, piece: 2, debris: 3, static: 4, player: 5 };
    if (rank[b.kind] < rank[a.kind]) { [a, b, A, B, va, vb] = [b, a, B, A, vb, va]; nx = -nx; ny = -ny; }
    if (a.kind === "player" || b.kind === "player" || a.gone || a.dead && a.kind !== "enemy" || b.dead && b.kind !== "enemy") return;
    if (a.kind === "enemy") return this.enemyContact(a, b, speed, nx, ny, x, y, va, vb);
    if (a.kind === "prop") return this.propContact(a, b, speed, nx, ny, x, y, va);
    if (a.kind === "piece" && a.dyn || b.kind === "piece" && b.dyn) return this.pieceContact(a, b, speed, x, y, va, vb);
    if (b.kind === "debris" && a.kind === "piece" && speed > 650) G.destr.damage(a, Math.min(40, (speed - 500) * .012 * b.massF * T.impactMul), x, y);
    if (speed > 380 && Math.random() < .3) { G.fx.dust(x, y, 1, 8); G.audio.pebble(clamp(speed / 1400, .1, .6), x); }
  }
  // 武器打中東西：扣耐久；裂開的丟出去，第一下就爆
  gearHit(p, held, x, y) { if (p.final) { G.arms.shatter(p, x, y); return true; } if (held || p.flying > 0) { if (!(p.worn > 0) && !p.broken) { G.arms.wear(p, 1); if (p.broken && !held) { p.final = true; G.arms.shatter(p, x, y); return true; } } } return false; }
  // 連招命中：力道寫在招式裡，不看物理速度
  moveHit(m, f, x0, y0, x1, y1, r, hits, A) {
    const gear = A?.gear, D = m.dmg * T.comboDmg * (gear ? T.gearDmg : 1), P = G.player; let n = 0;
    for (const e of [...G.enemies.list]) {
      if (hits.has(e) || e.gone || e === G.chain.tgt || e.dead && e.deadT > .8) continue; const R = r + 24 * e.s; if (segDist2(e.x, e.y, x0, y0, x1, y1) > R * R) continue;
      hits.add(e); n++; const d = m.out ? sgn(e.x - P.x || f) : m.aim && x1 < x0 !== f < 0 && Math.abs(x1 - x0) > 6 ? -f * .5 : f, big = m.down && (e.massF < 2.5 || m.dmg > 45);
      this.hurt(e, D, d * m.kb[0] * T.comboPush, m.kb[1] * T.comboPush, { force: !!big, src: "combo" }); e.boost = 1; e.chainN = 0;
      const a = Math.atan2(y1 - y0, x1 - x0), sp = A?.specialEffect; G.fb.hit(m.dmg > 45 ? "slam" : m.down ? "bump" : "light", e.x, e.y, d, 0, m.dmg > 45 ? .8 : 1, { second: n > 1 });
      if (sp === "cleave") { G.fx.slash(e.x, e.y, a + Math.PI / 2); G.audio.stab(); G.fx.sparks(e.x, e.y, 6, d, -.3, 460, "#EF3154"); } else { G.fx.sparks(e.x, e.y, 7, d, -.3, 460, gear ? "#ffc66b" : "#49FFE1"); G.audio.thud(m.dmg > 45 ? 1 : .5, e.x); if (gear) G.audio.metal(sp === "bash" ? .9 : .5, e.x); }
    }
    for (const q of [...G.destr.props]) if (!hits.has(q) && !q.gear && q !== G.chain.tgt && !q.dead && segDist2(q.x, q.y, x0, y0, x1, y1) < (r + 20) ** 2) { hits.add(q); n++; G.destr.hitProp(q, m.dmg * .7, f * m.kb[0] * 1.3, m.kb[1] - 60); if (!q.dead) q.hot = .7; }
    if (m.brk) for (const q of [...G.destr.pieces]) if (!hits.has(q) && !q.dead && !q.dyn && q.type !== "floor") { const c = q.body.getPosition(), dx = Math.max(0, Math.abs(c.x - x1) - q.w / 2), dy = Math.max(0, Math.abs(c.y - y1) - q.h / 2); if (Math.hypot(dx, dy) < r * .6) { hits.add(q); n++; G.destr.damage(q, Math.min(BREAK_CAP, m.brk * A.structureDamage * T.gearStruct * T.impactMul), x1, y1, f * 700, 0); G.fb.hit("wall", x1, y1, f, 0, .6); G.audio.thud(.8, x1); } }
    return n;
  }
  // 砸地：掀翻周圍的人、裂地、碎石。往上只掀一點點
  quake(x, y, k, A, hits) {
    const big = A?.specialEffect === "quake" ? 1.3 : 1, R = (120 + 50 * k) * big; let n = 0;
    for (const e of [...G.enemies.list]) { if (e === G.chain.tgt || e.gone) continue; const dx = e.x - x, d = Math.abs(dx); if (d < R && Math.abs(e.y - y) < 110) { const f = 1 - d / (R * 1.4), h = hits?.has(e) ? .5 : 1; hits?.add(e); n++; this.hurt(e, 42 * f * k * big * h * T.comboDmg, sgn(dx || 1) * 460 * f * h, -330 * f, { force: e.massF < 2.5 || big > 1 && k > 1, src: "slam" }); e.boost = 1; } }
    for (const q of [...G.destr.pieces]) if (!q.dead && !q.dyn) { const c = q.body.getPosition(), dx = Math.max(0, Math.abs(c.x - x) - q.w / 2), dy = Math.max(0, Math.abs(c.y - y) - q.h / 2); if (Math.hypot(dx, dy) < R * .4) { n++; G.destr.damage(q, Math.min(BREAK_CAP, 24 * k * (A?.structureDamage || 1) * (A?.gear ? T.gearStruct : 1) * T.impactMul), x, y, 0, 500); } }
    for (const q of [...G.destr.props]) if (q !== G.chain.tgt && !q.gear && !q.rope && Math.abs(q.x - x) < R && Math.abs(q.y - y) < 90) G.destr.hitProp(q, 10, sgn(q.x - x) * 220, -240);
    G.fb.hit("slam", x, y, 0, 1, clamp(k * big * .8, .6, 1.3)); G.fx.cracks(x, y); G.fx.crumbs(x, y - 6, 8 + 6 * k | 0, 0, -140); G.fx.dust(x, y, 8 + 8 * k | 0, R * .5); G.audio.thud(1, x); if (A?.gear) G.audio.metal(.8, x); return n;
  }
  // 鎖鏈往下砸到地：範圍擊退、裂地、碎石，鎖鏈不脫鉤
  groundSlam(o, A, x, y, sp) {
    const big = A.specialEffect === "quake" ? 1.35 : 1, m = this.boost(o), R = clamp(120 + sp * .045, 140, 270) * big, k = clamp(sp / 3200, .6, 1.3);
    for (const e of [...G.enemies.list]) { if (e === o || e.gone || e.state === "grab") continue; const dx = e.x - x, d = Math.abs(dx); if (d < R && Math.abs(e.y - y) < 110) { const f = 1 - d / (R * 1.3); this.hurt(e, 46 * f * k * big * (1 + (m - 1) * .4), sgn(dx) * 480 * f, -340 * f * k, { force: e.massF < 2.5 || big > 1, src: "slam" }); e.boost = 1; } }
    for (const q of [...G.destr.pieces]) if (!q.dead && !q.dyn) { const c = q.body.getPosition(), dx = Math.max(0, Math.abs(c.x - x) - q.w / 2), dy = Math.max(0, Math.abs(c.y - y) - q.h / 2); if (Math.hypot(dx, dy) < R * .45) G.destr.damage(q, Math.min(BREAK_CAP, 26 * k * A.structureDamage * T.impactMul * (A.gear ? T.gearStruct : 1)), x, y, 0, 500); }
    for (const q of [...G.destr.props]) if (q !== o && !q.rope && Math.abs(q.x - x) < R && Math.abs(q.y - y) < 90) G.destr.hitProp(q, 10, sgn(q.x - x) * 260, -480);
    G.fb.hit("slam", x, y, 0, 1, k * big); G.fx.cracks(x, y); G.fx.crumbs(x, y - 6, 12, 0, -160); G.fx.dust(x, y, 14, R * .5); G.audio.thud(1, x); if (A.gear) G.audio.metal(.9, x); if (o.gear && o.kind === "prop") G.arms.wear(o, 1);
    G.chain.slammed(x, y, sp); G.game.score("重摔", 35);
  }
  strike(A, o, piece, sp, x, y, va, mul) { // 對建築的傷害：速度 × 重量 × 規格 × 動能，有上限
    return G.destr.damage(piece, Math.min(BREAK_CAP, Math.max(0, sp - 340) * .042 * Math.pow(A.load, .5) * A.structureDamage * (A.gear ? T.gearStruct : 1) * this.boost(o) * T.impactMul * mul), x, y, clamp(va.x, -1800, 1800), clamp(va.y, -1800, 1800));
  }
  enemyContact(e, o, sp, nx, ny, x, y, va, vb) {
    if (!e.body) return;
    if (!e.rag) { // 站著被東西砸到
      const v = Math.hypot(vb.x, vb.y); if (o.kind === "static" || v < 330 || sp < 330 || o.hot > 0) return;
      const m = o.kind === "piece" ? 3 : o.massF || 1;
      this.hurt(e, (sp - 200) * .045 * Math.min(4, m) * T.collDmg, vb.x * .7, vb.y * .3 - 160, { force: true, env: true }); G.fb.hit("bump", x, y, vb.x / v, vb.y / v, clamp(sp * m / 2600, .3, 1.1), { second: true }); return;
    }
    if (e.state === "impale" || sp < 360 || e.imp > 0) return; e.imp = .075;
    const held = G.chain.tgt === e, hot = e.hot > 0 || held, k = clamp(sp / 2500, .3, 1.35), wasSlam = held && G.chain.slamT > 0;
    if (o.kind === "prop") { G.destr.hitProp(o, Math.min(60, (sp - 200) * .05), clamp(va.x * .5, -1500, 1500), clamp(va.y * .5, -1200, 1200)); }
    let broke = false; if (o.kind === "piece" && hot) broke = this.strike(e.att, e, o, sp, x, y, va, 1.25);
    this.hurt(e, Math.max(0, sp - 420) * .017 * T.collDmg, 0, 0, { force: true, env: true, quiet: true });
    if (broke) { e.setVel(va.x * .8, va.y * .8); } // 撞穿過去
    if (wasSlam && ny > .5 && sp > 700) return this.groundSlam(e, e.att, x, y, sp);
    if (!hot || sp < 560) { if (sp > 420) { G.fx.dust(x, y, 3, 10); G.audio.thud(.2, x); } return; }
    if (!G.fb.fresh(this.key(e, o) + (Math.abs(ny) > .5 ? .5 : 0), held ? .22 : .14)) return; // 拖著蹭地板不會一直觸發
    const second = !held && e.chainN > 0; G.fb.hit(second ? "bump" : ny > .5 ? "slam" : "wall", x, y, nx, ny, k, { second });
    G.audio.thud(clamp(k, .2, 1), x); G.fx.dust(x, y, second ? 3 : 4 + k * 8 | 0, 30); G.fx.sparks(x, y, second ? 3 : 4 + k * 10 | 0, -nx, -ny, 300 + sp * .18, "#FFF1C5"); if (k > .8 && !second && o.kind === "static" && !o.oneWay) G.fx.cracks(x, y);
    if (e.pin > 0 && o.kind === "static" && !o.oneWay && ny > -.5 && ny < .5 && sp > 900) { e.pinTo({ x, y }); G.game.score("釘牆上", 70); return; }
    if (sp > 900 && !second) G.game.score(o.kind === "piece" ? "拿人砸樓" : ny > .5 ? "摔地" : ny < -.5 ? "撞天花板" : "撞牆", 25);
  }
  propContact(p, o, sp, nx, ny, x, y, va) {
    if (sp < 330) return;
    const A = attachable(p), k = clamp(sp / 2400, .15, 1.3), held = G.chain.tgt === p, hot = p.hot > 0 || held;
    if (p.type === "barrel" && sp > (held ? 1100 : 620)) return G.destr.explode(p); // 拿在手上的桶子耐撞一點
    if (p.final) return G.arms.shatter(p, x, y);
    let broke = false; if (o.kind === "piece") broke = this.strike(A, p, o, sp, x, y, va, 1.1);
    if (A.gear && held && o.kind === "piece" && sp > 700 && !(p.worn > 0)) G.arms.wear(p, 1);
    if (o.kind === "prop" && o !== p && hot) G.destr.hitProp(o, Math.min(60, (sp - 200) * .05), clamp(va.x * .6, -1500, 1500), clamp(va.y * .5, -1200, 1200));
    if (broke) A.setVel(va.x * .84, va.y * .84);
    if (p.type === "hanger" && !p.rope && !held && sp > 420) { G.fb.hit("slam", x, y, 0, 1, 1.2); G.fx.dust(x, y, 18, 90); G.audio.metal(1, x); G.audio.thud(1, x); for (const e of [...G.enemies.list]) if (Math.abs(e.x - x) < 130 && Math.abs(e.y - y) < 110) this.hurt(e, 90, sgn(e.x - x) * 700, -600, { force: true, env: true }); return; }
    if (held && G.chain.slamT > 0 && ny > .5 && sp > 700) return this.groundSlam(p, A, x, y, sp);
    if (p.type === "crate") { if (sp > (held ? 1500 : 760)) { G.fb.hit("bump", x, y, nx, ny, .8); G.destr.breakProp(p, clamp(va.x * .5, -900, 900), clamp(va.y * .5, -900, 900)); return; } G.audio.wood(k * .5, x); }
    if (!hot || sp < 560 || !G.fb.fresh(this.key(p, o) + (Math.abs(ny) > .5 ? .5 : 0), held ? .22 : .14)) { G.fx.dust(x, y, 2, 14); if (A.gear && sp > 380) G.audio.metal(.25, x); return; }
    G.fb.hit(ny > .5 ? "slam" : A.specialEffect === "quake" ? "heavy" : "wall", x, y, nx, ny, k * (A.gear ? Math.min(1.15, .7 + A.mass * .12) : .8)); G.audio.thud(k, x); if (A.gear) G.audio.metal(.5 + k * .5, x);
    G.fx.sparks(x, y, 6 + k * 12 | 0, -nx, -ny, 400 + sp * .2, A.gear ? "#ffc66b" : "#FFF1C5"); G.fx.dust(x, y, 5, 24); if (k > .8 && o.kind === "static" && !o.oneWay) G.fx.cracks(x, y);
  }
  pieceContact(a, b, sp, x, y, va, vb) {
    if (sp < 260) return;
    G.audio.rubble(clamp(sp / 1300, .2, 1), x); G.fx.dust(x, y, 5, 40); G.fb.hit("rubble", x, y, 0, 1, clamp(sp / 900, .4, 1.2), { second: true });
    const P = a.kind === "piece" && a.dyn ? a : b, O = P === a ? b : a, pv = P === a ? va : vb;
    if (O.kind === "piece") { if (!O.dyn) G.destr.damage(O, sp * .1 * T.impactMul * Math.min(2, P.w * P.h / 4000), x, y, 0, 300); else if (sp > 500) G.destr.later(.02, () => G.destr.shatter(O)); }
    if (O.kind === "prop") G.destr.hitProp(O, sp * .08, 0, 100);
    if (sp > 430 && !P.brk) { P.brk = true; G.destr.later(rnd(.01, .06), () => G.destr.shatter(P, pv.x * .3, 0)); }
  }
}
