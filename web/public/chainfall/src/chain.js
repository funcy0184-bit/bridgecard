/* 鎖鏈：整款遊戲的心臟。
   滑鼠不直接搬動敵人。滑鼠推動一個「虛擬把手」在你周圍畫弧，把手再用有上限的彈簧力去拉敵人，
   所以跟手，但重的東西會慢、甩起來有慣性、放手會照當下的速度飛出去。 */
import { G, clamp, lerp, wrap, sgn, segDist2 } from "./ctx.js";
import { T } from "./tuning.js";
import { C, setVel, addVel } from "./physics.js";
import { RINGS } from "./level.js";

const REACH = 1.95, SHOT = 4600;
export class ChainWeapon {
  constructor() { this.nodes = []; this.trail = []; this.reset(); }
  reset() { this.state = "idle"; this.tgt = null; this.hx = this.hy = 0; this.th = this.thV = this.spin = 0; this.rad = 0; this.len = T.chainLen; this.speed = this.tension = 0; this.held = false; this.trail.length = 0; this.nodes.length = 0; this.heldT = 0; this.tapped = false; }
  get heavyHeld() { return this.held && this.tgt?.massF > 2.5; }
  get spinning() { return this.held && Math.abs(this.spin) > 6.5; }
  targetPos() { // 目標可能剛好在手上碎掉，記住最後的位置
    const b = this.tgt?.body; if (b) { const c = b.getPosition(); this.hx = c.x; this.hy = c.y; }
    return { x: this.hx, y: this.hy };
  }
  tip() { return this.held ? this.targetPos() : { x: this.hx, y: this.hy }; }

  // 找最合適的目標：先看游標附近，再看瞄準方向的錐形範圍
  find(aim, auto) {
    const p = G.player, range = T.chainLen * REACH, base = Math.atan2(aim.y, aim.x), cur = { x: p.x + aim.x, y: p.y + aim.y };
    let best = null, bs = 1e9;
    const consider = (o, x, y, w) => {
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
      if (d > range || d < 12) return;
      const da = Math.abs(wrap(Math.atan2(dy, dx) - base)), near = Math.hypot(x - cur.x, y - cur.y);
      let s;
      if (auto) s = d * (1 + da * .5) * w;
      else if (near < 62 * T.aimAssist) s = near * w;
      else if (da < .24 * T.aimAssist) s = 200 + (da * 900 + d * .35) * w;
      else return;
      if (s < bs) { bs = s; best = o; }
    };
    for (const e of G.enemies.list) if (!e.gone) consider(e, e.x, e.y, e.dead ? 1.5 : 1);
    for (const q of G.destr.props) if (q.type !== "hanger") consider(q, q.x, q.y, auto ? 2.2 : 1.2);
    if (!auto) for (const r of RINGS) consider({ ring: true, x: r[0], y: r[1] }, r[0], r[1], 1.1);
    return best;
  }
  press() {
    if (this.state !== "idle" && this.state !== "retract") return;
    const I = G.input, p = G.player, h = p.hand;
    this.aimT = this.find(I.aim, I.touch && I.chainAuto && T.autoAim);
    let dx = I.aim.x, dy = I.aim.y;
    if (this.aimT) { const c = this.aimT.body ? this.aimT.body.getPosition() : this.aimT; dx = c.x - h.x; dy = c.y - h.y; }
    const l = Math.hypot(dx, dy) || 1;
    this.state = "shoot"; this.hx = h.x; this.hy = h.y; this.vx = dx / l * SHOT; this.vy = dy / l * SHOT; this.gone = 0; this.tapped = false; this.id = G.game.actionId();
    this.nodes.length = 0; this.trail.length = 0;
    G.audio.chainShot(); p.squash = -.06;
  }
  release() { // 放開右鍵
    if (this.state === "shoot") { this.tapped = true; return; }
    if (this.state === "grapple") return this.letGo();
    if (this.held) this.throw();
  }
  letGo() { // 從擺盪放手：保留衝勁再推一把
    if (this.state !== "grapple") return;
    const p = G.player, v = p.body.getLinearVelocity(), s = Math.hypot(v.x, v.y);
    if (s > 200) setVel(p.body, v.x * 1.12, v.y * 1.1 - 90);
    p.vx = v.x * 1.12; p.vy = v.y * 1.1 - 90; p.jumps = 1; p.airDash = 1;
    this.retract();
  }
  retract() { const t = this.tip(); this.hx = t.x; this.hy = t.y; this.tgt = null; this.held = false; this.state = "retract"; this.speed = this.tension = 0; }
  drop() { if (this.held) this.freeTarget(); if (this.state !== "idle") this.retract(); }
  freeTarget() { const t = this.tgt; if (t?.kind === "enemy") t.released(); else if (t?.body) t.body.setGravityScale(1); }

  attach(o) {
    this.tgt = o; G.game.rhythmHit("R", this.id);
    const p = G.player, c = o.body.getPosition();
    G.fx.sparks(c.x, c.y, 12, -this.vx / SHOT, -this.vy / SHOT, 480, "#49FFE1"); G.fx.ring(c.x, c.y, 40, "#49FFE1"); G.audio.chainHit(); G.game.stopFor(.028);
    if (this.tapped) { // 點一下：把人抽過來再彈起來
      const dx = p.x - c.x, dy = p.y - 30 - c.y, d = Math.hypot(dx, dy) || 1, k = T.pullForce / Math.sqrt(Math.max(1, o.massF));
      const vx = dx / d * clamp(d * 3.1, 500, 1500) * k, vy = dy / d * 500 * k - 430 * k;
      if (o.kind === "enemy") { o.fall(); o.setVel(vx, vy); G.combat.hurt(o, 6, 0, 0, { force: true, quiet: true }); } else setVel(o.body, vx, vy);
      if (o.massF > 2.5) p.push(-dx / d * 620, -160);
      this.tgt = null; this.hx = c.x; this.hy = c.y; this.state = "retract"; return;
    }
    if (o.kind === "enemy") o.grab(); else { o.body.setAwake(true); o.body.setBullet(true); }
    this.state = "hold"; this.held = true; this.heldT = 0;
    this.th = Math.atan2(c.y - p.y, c.x - p.x); this.rad = Math.min(Math.hypot(c.x - p.x, c.y - p.y), T.chainLen * 1.4); this.len = T.chainLen;
    const a = G.input.aim; this.pa = Math.atan2(a.y, a.x); this.spin = this.thV = 0; this.tx = c.x; this.ty = c.y;
    if (G.input.touch) G.game.slow(.3, .65);
  }
  throw() {
    const o = this.tgt, p = G.player;
    const v = this.tv(), s = Math.hypot(v.x, v.y), aim = G.input.aim;
    let vx = v.x * T.throwForce, vy = v.y * T.throwForce, sp = s * T.throwForce;
    if (sp > 420) {
      // 離心加成＋一點點方向修正：往游標方向上最近的敵人偏
      const c = this.targetPos(), bonus = 1 + clamp(Math.abs(this.thV) / 40, 0, .3); sp = Math.min(sp * bonus, T.maxVel * 1.25);
      let a = Math.atan2(vy, vx), want = null, bs = .42 * T.aimAssist;
      for (const e of G.enemies.list) if (e !== o && !e.dead) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d > 60 && d < 900) { const da = Math.abs(wrap(Math.atan2(e.y - c.y, e.x - c.x) - a)); if (da < bs) { bs = da; want = Math.atan2(e.y - c.y, e.x - c.x); } } }
      if (want !== null) a += wrap(want - a) * .75;
      else { const al = Math.hypot(aim.x, aim.y) || 1, d = wrap(Math.atan2(p.y + aim.y / al * 540 - c.y, p.x + aim.x / al * 540 - c.x) - a); if (Math.abs(d) < 1.7) a += clamp(d * .8 * Math.min(1.25, T.aimAssist), -1.2, 1.2); } // 甩出去的方向聽你指的
      vx = Math.cos(a) * sp; vy = Math.sin(a) * sp;
      G.audio.whoosh(clamp(sp / 2400, .3, 1)); G.fx.streak(c.x, c.y, vx, vy); G.cam.follow(o, .5);
      if (sp > 1500) G.game.score("高速投擲", 40);
    }
    this.freeTarget();
    if (o.kind === "enemy") o.launch(vx, vy, "throw"); else { setVel(o.body, vx, vy); o.hot = 1.6; }
    this.retract();
  }
  tv() { const v = this.tgt.body.getLinearVelocity(); return v; }

  update(h) {
    const I = G.input, p = G.player, hand = p.hand;
    if (I.wheel) { if (this.state === "grapple") this.ropeT = clamp(this.ropeT + I.wheel * .35, 70, T.chainLen * REACH); else this.len = clamp(this.len + I.wheel * .35, 80, T.chainLen * 1.6); I.wheel = 0; }
    if (this.state === "shoot") {
      const x0 = this.hx, y0 = this.hy;
      if (this.aimT?.body && !this.aimT.gone && !this.aimT.dead || this.aimT?.kind === "enemy" && this.aimT.body) { const c = this.aimT.body.getPosition(), l = Math.hypot(c.x - x0, c.y - y0) || 1; this.vx = (c.x - x0) / l * SHOT; this.vy = (c.y - y0) / l * SHOT; }
      this.hx += this.vx * h; this.hy += this.vy * h; this.gone += SHOT * h;
      let best = null, bd = 1e9;
      const chk = (o, r) => { const c = o.body ? o.body.getPosition() : o; if (segDist2(c.x, c.y, x0, y0, this.hx, this.hy) < r * r) { const d = Math.hypot(c.x - x0, c.y - y0); if (d < bd) { bd = d; best = o; } } };
      for (const e of G.enemies.list) if (!e.gone) chk(e, 30 * e.s);
      for (const q of G.destr.props) if (q.type !== "hanger") chk(q, 28);
      for (const d of G.destr.debris) if (d.w * d.h > 500) chk(d, 20);
      for (const r of RINGS) chk({ ring: true, x: r[0], y: r[1] }, 30);
      const wall = G.phys.ray(x0, y0, this.hx, this.hy, C.STATIC | C.PIECE);
      if (wall && Math.hypot(wall.x - x0, wall.y - y0) < bd - 20) {
        this.hx = wall.x; this.hy = wall.y;
        if (wall.ny > -.5 && Math.hypot(wall.x - p.x, wall.y - p.y) > 60) this.grapple(wall.x, wall.y);
        else { G.fx.sparks(wall.x, wall.y, 8, wall.nx, wall.ny, 380, "#FFF1C5"); G.audio.metal(.35, wall.x); this.state = "retract"; }
      } else if (best) { if (best.ring) this.grapple(best.x, best.y); else this.attach(best); }
      else if (this.gone > T.chainLen * REACH) this.state = "retract";
    } else if (this.state === "retract") {
      const dx = hand.x - this.hx, dy = hand.y - this.hy, d = Math.hypot(dx, dy), s = 3600 * h;
      if (d < s + 14) { this.state = "idle"; this.nodes.length = 0; } else { this.hx += dx / d * s; this.hy += dy / d * s; }
    } else if (this.state === "grapple") this.swing(h);
    else if (this.held) this.drive(h);
    this.simNodes(h);
  }
  grapple(x, y) {
    if (this.tapped) { // 點一下：直接彈射過去
      const p = G.player, dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1, s = clamp(d * 3.2, 700, 1450);
      p.vx = dx / d * s; p.vy = dy / d * s - 160; setVel(p.body, p.vx, p.vy); p.jumps = 1; p.airDash = 1; p.coyote = 0; p.slam = false;
      this.hx = x; this.hy = y; this.state = "retract"; G.audio.whoosh(.5);
    } else {
      const p = G.player; this.state = "grapple"; this.hx = x; this.hy = y; this.rope = Math.hypot(x - p.x, y - p.y); p.slam = false; p.airDash = 1;
      this.ropeT = Math.max(110, this.rope * .78);
    }
    G.fx.sparks(x, y, 10, 0, 1, 380, "#49FFE1"); G.audio.metal(.6, x); G.game.rhythmHit("R", this.id);
  }
  swing(h) {
    const p = G.player, b = p.body.getPosition(), v = p.body.getLinearVelocity();
    this.ropeT = clamp(this.ropeT + (G.input.down ? 420 * h : 0), 70, T.chainLen * REACH);
    this.rope += (this.ropeT - this.rope) * Math.min(1, 7 * h);
    const dx = b.x - this.hx, dy = b.y - this.hy, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    this.tension = clamp((d - this.rope) / 30 + .5, 0, 1);
    if (d > this.rope) {
      const out = v.x * nx + v.y * ny, corr = Math.min((d - this.rope) * 9, 900);
      let vx = v.x - nx * Math.max(0, out) - nx * corr * .35, vy = v.y - ny * Math.max(0, out) - ny * corr * .35;
      const t = -vx * ny + vy * nx; // 切線速度：順著擺的方向補一點，不會越盪越小
      if (G.input.mx) { const k = 520 * h * sgn(-G.input.mx * ny) * (Math.abs(t) < 1150 ? 1 : 0); vx += -ny * k; vy += nx * k; }
      setVel(p.body, vx, vy); p.vx = vx; p.vy = vy;
    }
    this.speed = Math.hypot(v.x, v.y);
  }
  drive(h) {
    const o = this.tgt, p = G.player, I = G.input;
    if (!o?.body || o.gone) { this.retract(); return; }
    this.heldT += h;
    const c = o.body.getPosition(), v = o.body.getLinearVelocity(), mass = o.kind === "enemy" ? o.massF * T.enemyMass : Math.max(.6, o.massF || 1), slow = 1 / Math.sqrt(Math.max(1, mass));
    const pr = Math.hypot(I.aim.x, I.aim.y);
    // 1. 指標轉得多快、往哪邊轉
    if (pr > 34 || I.touch) {
      const pa = Math.atan2(I.aim.y, I.aim.x), d = wrap(pa - this.pa); this.pa = pa;
      this.spin = lerp(this.spin, clamp(d / h, -60, 60), 1 - Math.exp(-h / .07));
    } else this.spin *= Math.exp(-h / .1);
    // 2. 虛擬把手追指標：轉圈時順著轉，左右快甩時走頭頂那一側（底下是地板）
    let d = wrap(this.pa - this.th);
    if (Math.abs(this.spin) > 6.5) { if (sgn(d) !== sgn(this.spin) && Math.abs(d) > 1.1) d += sgn(this.spin) * Math.PI * 2; }
    else if (Math.abs(d) > 1.5 && p.ground) {
      const s = sgn(d), under = ((Math.PI / 2 - this.th) * s % 6.2832 + 6.2832) % 6.2832; // 順這方向轉，多久會經過正下方
      if (under < Math.abs(d) && Math.sin(this.th) < .6 && Math.sin(this.pa) < .75) d -= s * Math.PI * 2;
    }
    const want = clamp(d * 20 * T.gesture, -T.spinMax, T.spinMax), flip = sgn(want) !== sgn(this.thV) && Math.abs(want) > 5 ? 1.9 : 1;
    this.thV += clamp(want - this.thV, -420 * slow * flip * h, 420 * slow * flip * h);
    this.th = wrap(this.th + this.thV * h);
    const wantR = clamp(I.touch ? this.len * clamp(pr / I.aimMax, .45, 1) : pr, 78, this.len);
    this.rad += (wantR - this.rad) * Math.min(1, 13 * slow * h);
    let tx = p.x + Math.cos(this.th) * this.rad, ty = p.y - 8 + Math.sin(this.th) * this.rad;
    // 3. 腳下有地板：轉圈時貼地掃過去，往下甩時狠狠砸進地板
    const fl = G.phys.ray(p.x, p.y, p.x, p.y + this.len + 60, C.STATIC | C.PIECE, q => !q.dyn);
    if (fl) { const lim = fl.y + (this.spinning ? -17 * (o.s || 1) : 8); if (ty > lim) ty = lim; }
    const tvx = clamp((tx - this.tx) / h, -T.maxVel, T.maxVel), tvy = clamp((ty - this.ty) / h, -T.maxVel, T.maxVel);
    this.tx = tx; this.ty = ty;
    // 4. 彈簧拉人，力量有上限：操作比例越高越跟手
    let ex = tx - c.x, ey = ty - c.y; const el = Math.hypot(ex, ey); if (el > 260) { ex *= 260 / el; ey *= 260 / el; }
    const kp = T.chainStiff * T.chainStiff, kd = 2 * T.chainDamp * T.chainStiff;
    let ax = ex * kp + (tvx - v.x) * kd, ay = ey * kp + (tvy - v.y) * kd;
    const amax = lerp(9000, 42000, T.control) * T.swingForce * slow * (el > this.len * .6 ? T.pullForce : 1), al = Math.hypot(ax, ay);
    if (al > amax) { ax *= amax / al; ay *= amax / al; }
    let nvx = v.x + ax * h, nvy = v.y + ay * h;
    // 5. 鏈子的硬限制：超長就把往外的速度收掉
    const rx = c.x - p.x, ry = c.y - p.y, r = Math.hypot(rx, ry) || 1, lim = this.len * 1.12;
    if (r > lim) { const out = (nvx * rx + nvy * ry) / r; if (out > 0) { nvx -= rx / r * out; nvy -= ry / r * out; } const k = Math.min((r - lim) * 8, 1500) * h * 8; nvx -= rx / r * k; nvy -= ry / r * k; }
    const s = Math.hypot(nvx, nvy); if (s > T.maxVel) { nvx *= T.maxVel / s; nvy *= T.maxVel / s; }
    const dvx = nvx - v.x, dvy = nvy - v.y;
    if (o.kind === "enemy") { o.addVel(dvx, dvy); o.alignTo(Math.atan2(ry, rx), h); o.setGrav(T.chainGravity * (1 - T.control)); }
    else { addVel(o.body, dvx, dvy); o.body.setAwake(true); o.body.setGravityScale(T.chainGravity * (1 - T.control)); o.hot = .3; }
    // 6. 反作用力：重的會把你拖走
    const back = mass > 2.5 ? .075 : p.ground ? .004 : .012;
    p.pushX = clamp(p.pushX - dvx * back * Math.min(mass, 6) * .5, -520, 520);
    this.speed = s; this.tension = clamp(al / amax * .7 + Math.abs(this.thV) / 26, 0, 1);
    if (s > 700 && (this.wT = (this.wT || 0) - h) <= 0) { this.wT = clamp(260 / s, .1, .3); G.audio.swing(clamp(s / 2400, 0, 1), c.x); }
    this.trail.push(c.x, c.y, s); if (this.trail.length > 3 * 16) this.trail.splice(0, 3);
    if (this.spinning && s > 900) { this.spinN = (this.spinN || 0) + Math.abs(this.thV) * h; if (this.spinN > Math.PI * 4) { this.spinN = 0; G.game.score("流星錘", 30); } }
  }
  simNodes(h) {
    if (this.state === "idle") return;
    const a = G.player.hand, b = this.tip(), n = T.chainNodes | 0, N = this.nodes;
    while (N.length < n) { const t = N.length / (n - 1); N.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), px: lerp(a.x, b.x, t), py: lerp(a.y, b.y, t) }); }
    N.length = n;
    const d = Math.hypot(b.x - a.x, b.y - a.y), slack = this.state === "retract" ? 1.25 : this.held ? 1.02 + .3 * (1 - this.tension) * clamp(1 - d / this.len, 0, 1) : 1.03, seg = d * slack / (n - 1), damp = Math.pow(.12, h);
    for (let i = 1; i < n - 1; i++) { const q = N[i], vx = clamp((q.x - q.px) * damp, -50, 50), vy = clamp((q.y - q.py) * damp, -50, 50); q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + T.gravity * .8 * h * h; }
    for (let it = 0; it < 7; it++) {
      N[0].x = a.x; N[0].y = a.y; N[n - 1].x = b.x; N[n - 1].y = b.y;
      for (let i = 1; i < n; i++) { const A = N[i - 1], B = N[i], dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || .01, e = (l - seg) / l * .5; if (i > 1) { A.x += dx * e; A.y += dy * e; } if (i < n - 1) { B.x -= dx * e; B.y -= dy * e; } }
    }
    N[0].x = a.x; N[0].y = a.y; N[n - 1].x = b.x; N[n - 1].y = b.y;
  }
}
