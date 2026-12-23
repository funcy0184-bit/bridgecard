/* 鎖鏈：整款遊戲的心臟。
   滑鼠推動一個「虛擬把手」在你周圍畫弧，把手再用有上限的彈簧力去拉另一端的東西，
   所以跟手，但重的東西會慢、甩起來有慣性、放手會照當下的速度飛出去。
   另一端掛的是什麼都行，只透過 ChainAttachable 溝通（見 attach.js）。 */
import { G, clamp, lerp, wrap, sgn, segDist2 } from "./ctx.js";
import { T } from "./tuning.js";
import { C, setVel } from "./physics.js";
import { attachable, StaticAnchor } from "./attach.js";
import { RINGS, PLATFORMS } from "./level.js";

const REACH = 1.95, SHOT = 4800, CAP = 5400, TAU = Math.PI * 2; // CAP：任何倍率疊起來都不會超過的速度
const CURVE = [[0, 1], [.5, 1.25], [1, 1.6], [2, 2.1], [3, 2.8]]; // 圈數 → 動能倍率
export class ChainWeapon {
  constructor() { this.nodes = []; this.trail = []; this.path = []; this.reset(); }
  reset() { this.state = "idle"; this.mode = ""; this.tgt = this.att = null; this.hx = this.hy = 0; this.th = this.thV = this.spin = 0; this.rad = 0; this.len = T.chainLen; this.speed = this.tension = 0; this.held = false; this.trail.length = this.nodes.length = this.path.length = 0; this.heldT = 0; this.tapped = false; this.turns = 0; this.dir = 0; this.grace = 0; this.revCd = this.slamCd = this.slamT = this.flipT = this.sd = 0; this.w = 0; this.ay = 0; this.pull = 0; this.armed = this.pressing = this.scripted = false; this.pressT = 0; if (this.bag?.o.body) G.arms.ghost(this.bag.o, false); this.bag = null; this.coast = 0; this.hint = null; this.hintT = 0; this.gripT = this.gripMax = 0; }
  // 正在用滑鼠甩（不是掛著帶走，也不是在打連招）
  get swinging() { return this.held && !G.combo.mv && (!this.armed || this.pressing); }
  get heavyHeld() { return this.swinging && this.att?.load > 2.5; }
  get spinning() { return this.swinging && (Math.abs(this.spin) > 6 || this.turns > .75 && Math.abs(this.w) > 5); }
  // 累積動能倍率 1～上限
  get mult() { let v = CURVE[4][1]; for (let i = 1; i < CURVE.length; i++) if (this.turns <= CURVE[i][0]) { const [a, A] = CURVE[i - 1], [b, B] = CURVE[i]; v = lerp(A, B, (this.turns - a) / (b - a)); break; } return 1 + (v - 1) * Math.max(0, T.maxMomentum - 1) / 1.8; }
  get charge() { return clamp((this.mult - 1) / Math.max(.01, T.maxMomentum - 1), 0, 1); }
  targetPos() { if (this.att?.alive) { const c = this.att.pos(); this.hx = c.x; this.hy = c.y; } return { x: this.hx, y: this.hy }; } // 目標可能剛好在手上碎掉，記住最後的位置
  tip() { if (this.held && this.att?.alive) { const c = this.att.point(); return { x: c.x, y: c.y }; } return { x: this.hx, y: this.hy }; }

  // 抓得到的人：活的、不是剛掙脫的。屍體不會擋鉤子
  can(e) { return !e.gone && !e.dead && !(e.immune > 0); }
  // 找最合適的目標：先看游標附近，再看瞄準方向的錐形範圍
  find(aim, auto) {
    const p = G.player, range = T.chainLen * REACH, base = Math.atan2(aim.y, aim.x), cur = { x: p.x + aim.x, y: p.y + aim.y };
    let best = null, bs = 1e9;
    const consider = (o, x, y, w) => {
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > range || d < 12) return;
      const da = Math.abs(wrap(Math.atan2(dy, dx) - base)), near = Math.hypot(x - cur.x, y - cur.y); let s;
      if (auto) s = d * (1 + da * .5) * w; else if (near < 62 * T.aimAssist) s = near * w; else if (da < .24 * T.aimAssist) s = 200 + (da * 900 + d * .35) * w; else return;
      if (s < bs) { bs = s; best = o; }
    };
    for (const e of G.enemies.list) if (this.can(e)) consider(e, e.x, e.y, 1);
    for (const q of G.destr.props) if (!q.rope) consider(q, q.x, q.y, attachable(q).gear ? 1.05 : auto ? 2.2 : 1.2);
    return best;
  }
  // 上面可以勾的地方：平台、樓板、柱子、天花板、吊環。游標附近最近的優先，指得不準也會自己吸過去
  findAnchor(aim, touch) {
    const p = G.player, px = p.x, py = p.y - 12, R = T.grapRange, l = Math.hypot(aim.x, aim.y) || 1, ux = aim.x / l, uy = aim.y / l, reach = touch ? R * .6 : Math.min(l, R * .96), cx = px + ux * reach, cy = py + uy * reach, SNAP = touch ? 190 : 130, hi = py - 64; let best = null, bs = 1e9; if (cy > py + 60) return null; // hi：掛點至少要比你高一點才盪得起來，指著低處就沿著牆往上找
    const test = (x, y, s, near) => { const dx = x - px, dy = y - py, d = Math.hypot(dx, dy); if (s >= bs || d > R || d < 70 || y > p.y - 40) return; const w = G.phys.ray(px, py, x - dx / d * 6, y - dy / d * 6, C.STATIC, q => !q.oneWay); if (w && Math.hypot(w.x - x, w.y - y) > 26) return; bs = s; best = { anchor: true, x, y, exact: s < 16, near }; }; // near：離游標多遠
    for (const r of RINGS) { const d = Math.hypot(r[0] - cx, r[1] - cy), da = Math.abs(wrap(Math.atan2(r[1] - py, r[0] - px) - Math.atan2(uy, ux))); if (d < SNAP + 40) test(r[0], r[1], d - 60, d); else if (da < (touch ? .4 : .16)) test(r[0], r[1], da * 420 + 30, d); }
    const rect = (x0, y0, x1, y1) => { const x = clamp(cx, x0, x1), y = clamp(cy, y0, y1), d = Math.hypot(x - cx, y - cy); if (d < SNAP) { const Y = Math.min(y, Math.max(y0, hi)); test(x, Y, d + (y - Y) * .12, d); } };
    for (const [x, y, w, h] of PLATFORMS) rect(x + 4, y + h * .5, x + w - 4, y + h);
    for (const q of G.destr.pieces) if (!q.dead && !q.dyn && q.type !== "floor") { const c = q.body.getPosition(); rect(c.x - q.w / 2 + 3, c.y - q.h / 2 + 3, c.x + q.w / 2 - 3, c.y + q.h / 2 - 3); }
    for (const da of touch ? [0, .12, -.12, .25, -.25, .4, -.4] : [0, .07, -.07, .15, -.15]) { const a = Math.atan2(uy, ux) + da, h = G.phys.ray(px, py, px + Math.cos(a) * R, py + Math.sin(a) * R, C.STATIC | C.PIECE, q => !q.dyn); if (!h || h.ny < -.5) continue; const near = Math.hypot(h.x - cx, h.y - cy); if (h.y > hi && Math.abs(h.nx) > .6) { const q = G.phys.ray(px, hi, h.x - h.nx * 8, hi, C.STATIC | C.PIECE, o => !o.dyn); if (q) { h.x = q.x; h.y = q.y; } } test(h.x, h.y, 40 + Math.abs(da) * 420 + (l > R ? 0 : Math.max(0, Math.hypot(h.x - cx, h.y - cy) - SNAP) * .4), near); }
    return best;
  }
  // 現在按下去會勾到什麼。準星和真正出鉤共用這一支，看到的就是會勾到的
  peek() {
    const I = G.input, p = G.player, auto = I.touch && I.chainAuto && T.autoAim, aim = I.aim, an = auto ? null : this.findAnchor(aim, I.touch), up = aim.y < -70 && -aim.y > Math.abs(aim.x) * .3 || !p.ground && aim.y < -20;
    if (this.armed) return an && (up || an.exact && aim.y < -50) ? an : null; const foe = this.find(aim, auto); if (!an) return foe; if (!foe) return an;
    const c = foe.body.getPosition(), fd = Math.hypot(c.x - p.x - aim.x, c.y - p.y - aim.y); if (!I.touch && fd < 62 * T.aimAssist) return foe; // 指著人就抓人
    return up || !I.touch && (!p.ground || fd - 40 > an.near) ? an : foe; // 其他時候看誰離游標近；人在空中先勾牆
  }
  // 要盪的時候先把武器背起來，落地或放手馬上回到手上
  stow() { this.bag = { o: this.tgt, A: this.att }; G.arms.ghost(this.tgt, true); this.tgt = this.att = null; this.held = this.armed = this.pressing = this.scripted = false; this.state = "idle"; this.coast = 0; }
  unstow() { const b = this.bag; this.bag = null; if (!b.A.alive) return false; this.tgt = b.o; this.att = b.A; this.state = "hold"; this.held = this.armed = true; this.pressing = false; this.speed = 0; this.rest(); return true; }
  press() {
    if (this.armed && !G.combo.mv) { const t = this.peek(); if (t) { this.stow(); this.aimT = t; return this.shoot(); } }
    if (this.armed) { this.pressing = true; this.pressT = G.combo.mv ? 9 : 0; if (!G.combo.mv) this.grip(); return; }
    if (this.state === "whip") G.combo.cancel(); // 抽到一半也能馬上出鉤
    if (this.state !== "idle" && this.state !== "retract") return;
    this.aimT = this.peek(); this.shoot();
  }
  shoot() {
    const I = G.input, h = G.player.hand;
    let dx = I.aim.x, dy = I.aim.y;
    if (this.aimT) { const c = this.aimT.body ? this.aimT.body.getPosition() : this.aimT; dx = c.x - h.x; dy = c.y - h.y; }
    const l = Math.hypot(dx, dy) || 1;
    this.state = "shoot"; this.hx = h.x; this.hy = h.y; this.vx = dx / l * SHOT; this.vy = dy / l * SHOT; this.gone = 0; this.tapped = false;
    this.nodes.length = this.trail.length = 0; G.audio.chainShot(); G.player.squash = -.05;
  }
  release() {
    if (this.state === "shoot") { this.tapped = true; return; }
    if (this.state === "grapple") return this.letGo();
    if (this.armed) { if (!this.pressing) return; this.pressing = false; if (this.pressT < .2 || this.tgt.broken) return G.arms.throw(); return this.rest(); } // 點一下＝丟出去，按住甩完放開＝繼續掛著
    if (this.held) this.throw();
  }
  letGo() { // 從擺盪放手：衝勁留著，放手後在空中也不會被煞掉
    if (this.state !== "grapple") return;
    const p = G.player, v = p.body.getLinearVelocity(), s = Math.hypot(v.x, v.y);
    const k = s > 200 ? 1.1 : 1; p.vx = v.x * k; p.vy = v.y * k - (s > 200 ? 110 : 0); setVel(p.body, p.vx, p.vy); p.pushX = 0; p.fling = s > 260; p.jumps = 1; p.airDash = 1; this.retract();
  }
  retract() { const t = this.tip(); if (this.armed && this.tgt?.body) G.arms.ghost(this.tgt, false); this.armed = this.pressing = this.scripted = false; this.hx = t.x; this.hy = t.y; this.tgt = this.att = null; this.held = false; this.state = "retract"; this.mode = ""; this.speed = this.tension = 0; this.turns = 0; this.slamT = 0; this.path.length = 0; this.coast = 0; if (this.bag) this.unstow(); }
  detach() { if (this.bag) { const b = this.bag; this.bag = null; if (b.o.body) { G.arms.ghost(b.o, false); b.A.detach(); } } if (this.held && this.att?.alive) this.att.detach(); if (this.state !== "idle") this.retract(); }
  drop() { this.detach(); }
  // 放開武器但不收鏈的反作用，丟出去時用
  letGear() { const p = this.tgt; G.arms.ghost(p, false); this.armed = this.pressing = false; this.retract(); }
  // 開始用滑鼠甩：把手從東西現在的位置接手
  grip() {
    const p = G.player, c = this.att.pos(), a = G.input.aim; this.scripted = false; if (this.armed) G.arms.ghost(this.tgt, false);
    this.mode = "drag"; this.turns = 0; this.dir = 0; this.w = 0; this.slamT = this.flipT = this.sd = 0; this.th = Math.atan2(c.y - p.y, c.x - p.x); this.rad = Math.min(Math.hypot(c.x - p.x, c.y - p.y), T.chainLen * 1.4); this.len = T.chainLen;
    this.pa = Math.atan2(a.y, a.x); this.lastAy = a.y; this.ay = 0; this.spin = this.thV = 0; this.tx = c.x; this.ty = c.y;
  }
  spec(o) { return attachable(o); }
  rest() { const fast = this.speed > 900 && this.mode !== "combo"; this.coast = fast ? .5 : 0; G.arms.ghost(this.tgt, true); this.turns = 0; this.spin = this.thV = 0; this.mode = "carry"; this.path.length = 0; }

  attach(o) {
    if (o.kind === "enemy" && o.gear && !o.dead) { // 他手上有武器：先搶過來
      const q = G.arms.drop(o.gear, o.x, o.y - 24); o.gear = null; G.combat.hurt(o, 8, sgn(o.x - G.player.x) * 160, 0); o.cd = 1.4; G.fx.sparks(o.x, o.y - 20, 12, 0, -1, 420, "#FFF1C5"); G.game.score("繳械", 60); o = q;
    }
    const A = attachable(o); if (!A.alive) { this.state = "retract"; return; } if (o.tough) return this.zip(o);
    const p = G.player, c = A.pos();
    G.fx.sparks(c.x, c.y, 10, -this.vx / SHOT, -this.vy / SHOT, 480, "#49FFE1"); G.fx.ring(c.x, c.y, 40, "#49FFE1"); G.audio.chainHit(); if (A.gear) G.audio.metal(.8, c.x);
    if (this.tapped && !A.gear) return this.yank(A, c);
    this.tgt = o; this.att = A; A.attach(); this.gripMax = this.gripT = o.kind === "enemy" ? T.holdTime * (o.heavy ? .7 : 1) : 0;
    this.state = "hold"; this.held = true; this.heldT = 0; this.armed = A.gear; this.pressing = A.gear && !this.tapped; this.pressT = 9; o.flying = 0; o.final = false; this.grip();
    if (A.gear) { o.boost = 1; if (!this.pressing) this.rest(); G.hud.say(`拿到${G.arms.name(o)}`); if (o.broken) G.hud.say("這把已經裂了"); }
    if (G.input.touch) G.game.slow(.3, .65);
  }
  // 太重拉不動：反過來把你拉到他面前
  zip(o) {
    const p = G.player, dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1; p.vx = sgn(dx) * clamp((d - 70) * 3.6, 0, 1500); p.vy = Math.min(-200, dy / d * clamp(d * 3, 0, 1100) - 160); setVel(p.body, p.vx, p.vy); p.pushX = 0; p.fling = true;
    G.audio.metal(.9, o.x); G.fx.sparks(o.x, o.y, 12, -sgn(dx), -.4, 420, "#FF702E"); G.hud.say("太重了，先打倒他"); this.hx = o.x; this.hy = o.y; this.state = "retract";
  }
  // 抓著的人會掙扎：時間到就掙脫。狠狠摔他一下會暈，可以多抓一會
  struggle(h) {
    if (this.gripMax <= 0 || this.tgt?.kind !== "enemy") return false; if (G.combo.mv) return false; if ((this.gripT -= h) > 0) return false;
    const o = this.tgt, v = this.att.vel(), c = this.targetPos(), p = G.player; this.att.detach(); if (o.dead) { this.retract(); return true; }
    o.setVel(v.x * .35, Math.min(v.y * .35, -160)); o.immune = 1.5; o.cd = Math.max(o.cd, .8); G.fx.ring(c.x, c.y, 60, "#EF3154"); G.fx.sparks(c.x, c.y, 16, 0, -1, 460, "#EF3154"); G.audio.metal(.7, c.x); G.hud.say("被掙脫了"); p.push(sgn(p.x - c.x) * 160, 0); this.retract(); return true;
  }
  daze(d) { if (this.gripMax > 0 && d > 8) this.gripT = Math.min(this.gripMax, this.gripT + clamp(d / 70, .15, .7)); }
  get gripK() { return this.held && this.gripMax > 0 && this.tgt?.kind === "enemy" ? clamp(this.gripT / this.gripMax, 0, 1) : 1; }
  yank(A, c) { // 點一下：抽過來再彈起來
    const p = G.player, dx = p.x - c.x, dy = p.y - 30 - c.y, d = Math.hypot(dx, dy) || 1, k = T.pullForce / Math.sqrt(Math.max(1, A.load));
    A.yank(dx / d * clamp(d * 2.8, 480, 1400) * k, dy / d * 420 * k - 240 * Math.min(1.1, k));
    if (A.type === "Enemy") G.combat.hurt(A.owner, 6, 0, 0, { force: true, quiet: true });
    if (A.load > 2.5) p.push(-dx / d * 620, -160);
    this.tgt = this.att = null; this.hx = c.x; this.hy = c.y; this.state = "retract";
  }

  // 現在放手會往哪飛、多快。投擲和軌跡預測共用這一支，所以畫的線就是會飛的線
  throwVec() {
    const A = this.att, v = A.vel(), c = A.pos(), s = Math.hypot(v.x, v.y), p = G.player, aim = G.input.aim, al = Math.hypot(aim.x, aim.y) || 1;
    const vx = v.x, vy = v.y; if (s < 240) return { x: vx, y: vy, s, weak: true };
    let a = Math.atan2(vy, vx); const far = Math.max(540, this.rad + 220), want = Math.atan2(p.y + aim.y / al * far - c.y, p.x + aim.x / al * far - c.x);
    if (T.throwMode === "precision") a = want;
    else if (T.throwMode === "hybrid") a += wrap(want - a) * T.throwAssist; // 混的是角度，不是向量：方向相反也不會把力道抵銷掉
    if (T.throwMode !== "physics" && T.aimAssist > 0) { // 很小的吸附：線上剛好有人就對準
      let bs = .16 * T.aimAssist, fix = 0; for (const e of G.enemies.list) if (e !== this.tgt && !e.dead && !e.gone) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d > 80 && d < 900) { const da = wrap(Math.atan2(e.y - c.y, e.x - c.x) - a); if (Math.abs(da) < bs) { bs = Math.abs(da); fix = da; } } } a += fix * .7;
    }
    // 力道另外算：速度 × 拋射力 × 動能，再除一點重量，最後一定有上限
    const sp = Math.min(s * T.throwForce * (1 + (this.mult - 1) * .3) / Math.pow(Math.max(1, A.load), .16), T.maxVel * 1.25, CAP);
    return { x: Math.cos(a) * sp, y: Math.sin(a) * sp, s: sp };
  }
  throw() {
    const A = this.att, o = this.tgt; if (!A.alive || !A.canDetach) return this.retract();
    const t = this.throwVec(), c = this.targetPos(), m = this.mult;
    o.boost = t.weak ? 1 : m; A.launch(t.x, t.y, "throw");
    if (t.s > 700) { G.audio.whoosh(clamp(t.s / 3200, .3, 1)); G.fx.streak(c.x, c.y, t.x, t.y); G.cam.lead(t.x); if (t.s > 2200) G.game.score(m > 2 ? "滿動能投擲" : "高速投擲", 30 + 20 * m); }
    this.retract();
  }
  predict() { // 軌跡：跟物理同樣的重力和阻尼往前推
    const P = this.path; P.length = 0; if (!T.preview || !this.swinging || this.armed || this.heldT < .12 || !this.att?.alive) return P;
    const t = this.throwVec(); if (t.weak) return P; const c = this.att.pos(), h = 1 / 60, foe = this.att.type === "Enemy", g = T.gravity * (foe ? T.ragWeight : 1), k = 1 / (1 + h * (foe ? .06 : .05)); let x = c.x, y = c.y, vx = t.x, vy = t.y, run = 0; P.push(x, y);
    for (let i = 0; i < 26 && run < 760; i++) { vy += g * h; vx *= k; vy *= k; const nx = x + vx * h, ny = y + vy * h, hit = G.phys.ray(x, y, nx, ny + (vy > 0 ? 15 : 0), C.STATIC | C.PIECE, q => !q.oneWay && !q.dyn); run += Math.hypot(nx - x, ny - y); if (hit) { P.push(hit.x, hit.y); break; } P.push(nx, ny); x = nx; y = ny; }
    return P;
  }

  update(h) {
    const I = G.input, hand = G.player.hand;
    for (const q of this.nodes) { q.x0 = q.x; q.y0 = q.y; }
    if (this.bag && this.state === "retract") this.unstow(); // 沒勾到或盪完了，武器回到手上
    if (this.bag) { if (this.bag.A.alive) this.carry(h, this.bag.o, this.bag.A); else this.bag = null; }
    if ((this.hintT -= h) <= 0) { this.hintT = .05; this.hint = T.reticle && !G.combo.mv && (this.state === "idle" || this.armed && !this.pressing) && !(I.touch && !I.aiming) ? this.peek() : null; }
    if (I.wheel) { if (this.state === "grapple") this.ropeT = clamp(this.ropeT + I.wheel * .35, 70, T.grapRange); else this.len = clamp(this.len + I.wheel * .35, 90, T.chainLen * 1.6); I.wheel = 0; }
    if (this.state === "shoot") this.fly(h);
    else if (this.state === "retract") { const dx = hand.x - this.hx, dy = hand.y - this.hy, d = Math.hypot(dx, dy), s = 4200 * h; if (d < s + 14) { this.state = "idle"; this.nodes.length = 0; } else { this.hx += dx / d * s; this.hy += dy / d * s; } }
    else if (this.state === "grapple") this.swing(h);
    else if (this.held) {
      if (!this.att?.alive) this.retract(); else if (this.struggle(h)) { /* 掙脫了 */ } else if (G.combo.mv) this.script(h);
      else if (this.armed && !this.pressing) { if (this.scripted) { this.scripted = false; this.rest(); } this.carry(h); }
      else { if (this.scripted) this.grip(); this.pressT += h; this.drive(h); }
    } else if (this.state === "whip") { this.tension = .95; this.mark(this.hx, this.hy, 2600, 0, h); }
    this.simNodes(h);
  }
  fly(h) {
    const x0 = this.hx, y0 = this.hy, p = G.player, t = this.aimT;
    if (t?.body && !t.gone && (t.kind === "enemy" || !t.dead)) { const c = t.body.getPosition(), l = Math.hypot(c.x - x0, c.y - y0) || 1; this.vx = (c.x - x0) / l * SHOT; this.vy = (c.y - y0) / l * SHOT; }
    this.hx += this.vx * h; this.hy += this.vy * h; this.gone += SHOT * h;
    let best = null, bd = 1e9;
    const chk = (o, r) => { const c = o.body ? o.body.getPosition() : o; if (segDist2(c.x, c.y, x0, y0, this.hx, this.hy) < r * r) { const d = Math.hypot(c.x - x0, c.y - y0); if (d < bd) { bd = d; best = o; } } };
    if (t?.anchor) { // 指定了勾點：直接飛過去，路上的人和柱子都不搶
      const d = Math.hypot(t.x - x0, t.y - y0); if (d <= SHOT * h + 6) { this.hx = t.x; this.hy = t.y; return this.grapple(t.x, t.y); } this.hx = x0 + (t.x - x0) / d * SHOT * h; this.hy = y0 + (t.y - y0) / d * SHOT * h; return;
    }
    if (t && (t.ring || t.body && !t.gone)) chk(t, 32); // 已經指定目標：半路的東西不搶，指誰就勾誰
    else {
      for (const e of G.enemies.list) if (this.can(e)) chk(e, 30 * e.s);
      for (const q of G.destr.props) if (!q.rope && !q.dead) chk(q, attachable(q).gear ? 40 : 28);
      for (const r of RINGS) chk({ ring: true, x: r[0], y: r[1] }, 30);
    }
    const wall = G.phys.ray(x0, y0, this.hx, this.hy, C.STATIC | C.PIECE, t?.body ? q => !q.oneWay && q.type !== "pillar" && q.type !== "slab" : null); // 指定了人，樓的柱子和薄平台就不擋
    if (wall && Math.hypot(wall.x - x0, wall.y - y0) < bd - 20) {
      this.hx = wall.x; this.hy = wall.y;
      if (wall.ny > -.5 && Math.hypot(wall.x - p.x, wall.y - p.y) > 60) this.grapple(wall.x, wall.y);
      else { G.fx.sparks(wall.x, wall.y, 8, wall.nx, wall.ny, 380, "#FFF1C5"); G.audio.metal(.35, wall.x); this.state = "retract"; }
    } else if (best) best.ring ? this.grapple(best.x, best.y) : this.attach(best);
    else if (this.gone > T.chainLen * REACH) this.state = "retract";
  }
  grapple(x, y) {
    const p = G.player; this.anchor = new StaticAnchor(x, y);
    if (this.tapped) { // 點一下：直接彈射過去
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1, s = clamp(d * 3.2, 700, 1450);
      p.vx = dx / d * s; p.vy = dy / d * s - 160; setVel(p.body, p.vx, p.vy); p.pushX = 0; p.fling = true; p.jumps = 1; p.airDash = 1; p.coyote = 0; p.slam = false; this.hx = x; this.hy = y; this.state = "retract"; G.audio.whoosh(.5);
    } else { this.state = "grapple"; this.hx = x; this.hy = y; this.rope = Math.hypot(x - p.x, y - p.y); p.slam = false; p.airDash = 1; this.ropeT = Math.max(110, Math.min(this.rope * .8, this.clear(x, y))); }
    G.fx.sparks(x, y, 10, 0, 1, 380, "#49FFE1"); G.audio.metal(.6, x);
  }
  // 繩子最長多長，才能從這個勾點盪過去而腳不會拖到地板或平台
  clear(x, y) {
    const p = G.player, L = Math.min(this.rope * .8, 420); let m = 1e9; for (const dx of [-.55, -.28, 0, .28, .55]) { const X = x + dx * L, h = G.phys.ray(X, y + 60, X, y + 760, C.STATIC | C.PIECE, (q, n) => !q.dyn && n.y < -.5 && !(q.type === "slab" && Math.abs(q.y - y) < 40)); if (h) m = Math.min(m, Math.hypot(dx * L, h.y - 58 - y)); }
    return m > 1e8 ? 1e9 : Math.max(120, m);
  }
  // 擺盪：繩子拉直的那一刻，往外衝的力道轉成繞圈，不會被吃掉
  swing(h) {
    const p = G.player, b = p.body.getPosition(), v = p.body.getLinearVelocity(), I = G.input;
    if (I.down) this.ropeT = clamp(this.ropeT + 420 * h, 70, T.grapRange);
    this.rope += (this.ropeT - this.rope) * Math.min(1, 5 * h);
    const dx = b.x - this.hx, dy = b.y - this.hy, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    this.tension = clamp((d - this.rope) / 30 + .5, 0, 1);
    if (d > this.rope) {
      const out = Math.max(0, v.x * nx + v.y * ny), t0 = -v.x * ny + v.y * nx, corr = Math.min((d - this.rope) * 9, 900);
      const turn = t0 * t0 * h / d, snap = Math.max(0, out - (turn + Math.max(0, ny) * T.gravity * h) * 1.3), dir = snap > 80 && Math.abs(t0) < 60 ? sgn(-(I.mx || p.aimF) * (ny || 1)) : sgn(t0); let t = dir * Math.sqrt(t0 * t0 + turn * turn + snap * snap * T.swingKeep); // 切線速度：轉彎本身不損失；只有突然拉直的那一下，把往外衝的力道換成繞圈
      if (I.mx) { const want = sgn(-I.mx * ny); t += want * (want === sgn(t) ? 1050 : 700) * h; } // 順著推會越盪越高
      t = clamp(t, -1750, 1750) * (1 - .05 * h); const vx = -ny * t - nx * corr * .35, vy = nx * t - ny * corr * .35; setVel(p.body, vx, vy); p.vx = vx; p.vy = vy;
    }
    this.speed = Math.hypot(v.x, v.y);
  }

  mark(x, y, s, a, h) { const R = this.trail; if (!R.length || (this.trT = (this.trT || 0) - h) <= 0) { this.trT = 1 / 90; R.push(x, y, s, a); } while (R.length > 4 * 16) R.splice(0, 4); }
  // 照招式走：末端直接跟著路線，位置準、每次都一樣
  script(h) {
    const A = this.att, o = this.tgt, p = G.player, m = G.combo.mv, c = A.pos(), rad = A.gear ? 28 : 18 * (o.s || 1), q = G.combo.fit(G.combo.at(), rad); if (!this.scripted) { this.scripted = true; this.tx = c.x; this.ty = c.y; this.trail.length = 0; if (this.armed) G.arms.ghost(o, true); }
    const k = Math.min(45, .7 / h); let vx = (q.x - this.tx) / h + (this.tx - c.x) * k, vy = (q.y - this.ty) / h + (this.ty - c.y) * k; this.tx = q.x; this.ty = q.y; const s = Math.hypot(vx, vy); if (s > CAP) { vx *= CAP / s; vy *= CAP / s; }
    A.setVel(vx, vy); A.gravity(0); o.hot = 0; const a = m.aim ? G.combo.a : Math.atan2(c.y - p.y, c.x - p.x); if (m.spin) A.twirl(m.spin * G.combo.f); else A.face(a, h);
    this.speed = Math.min(s, CAP); this.tension = .95; this.turns = 0; this.mode = "combo"; this.pull = lerp(this.pull, clamp(-vx / 5200, -1, 1), 1 - Math.exp(-h / .05)); if (!m.aim || G.combo.u < .5) this.mark(c.x, c.y, Math.max(1500, s), a, h); else this.trail.splice(0, 8);
  }
  // 掛著走：武器浮在背後，不碰東西、不拖慢你
  carry(h, o = this.tgt, A = this.att) {
    if (this.coast > 0 && o === this.tgt) return this.follow(h);
    const p = G.player, c = A.pos(), v = A.vel(), f = p.f, x = p.x - f * (o.type === "shield" ? 48 : 58) - clamp(p.vx * .05, -40, 40), y = p.y - 14 + Math.sin(G.time * 2.6) * 5 - clamp(p.vy * .03, -26, 26), k = 105, d = 13;
    let ax = (x - c.x) * k + (p.vx - v.x) * d, ay = (y - c.y) * k + (p.vy * .8 - v.y) * d; A.setVel(clamp(v.x + ax * h, -2600, 2600), clamp(v.y + ay * h, -2600, 2600)); A.gravity(0); A.face((f > 0 ? -2.2 : -.94) - clamp(p.vx / 2600, -.4, .4), h); o.hot = 0; if (o !== this.tgt) return;
    this.speed = 0; this.tension = .15; this.turns = 0; this.pull *= Math.exp(-h * 12); if (this.trail.length) this.trail.splice(0, 4);
  }
  // 甩完放手：武器順著慣性再繞一段，掃到人一樣算，力道沒了才回背後
  follow(h) {
    const A = this.att, p = G.player, c = A.pos(), v = A.vel(), rx = c.x - p.x, ry = c.y - p.y, r = Math.hypot(rx, ry) || 1, nx = rx / r, ny = ry / r; let vx = v.x, vy = v.y; const out = vx * nx + vy * ny;
    if (r > this.rad * 1.02 && out > 0) { const t = -vx * ny + vy * nx, q = sgn(t) * Math.min(4200, Math.hypot(t, out * .8)); vx = -ny * q; vy = nx * q; } if (r > this.rad * 1.1) { vx -= nx * 260; vy -= ny * 260; }
    const fl = G.phys.floorBelow(c.x, Math.min(c.y, p.y) - 20, 160); if (c.y > fl - 30 && vy > 0) { const q = Math.hypot(vx, vy); vy = Math.min(0, (fl - 30 - c.y) * 12); vx = sgn(vx) * q * .96; } // 貼著地板滑過去，不要卡住
    const k = Math.exp(-h * 1.1); A.setVel(vx * k, vy * k); A.gravity(.8); A.align(Math.atan2(ry, rx), h); this.tgt.hot = .2; const s = Math.hypot(vx, vy); this.speed = s; this.tension = .7; this.mark(c.x, c.y, s, Math.atan2(ry, rx), h);
    if ((this.coast -= h) <= 0 || s < 500) { this.coast = 0; G.arms.ghost(this.tgt, true); }
  }
  drive(h) {
    const A = this.att, o = this.tgt, p = G.player, I = G.input;
    if (!A?.alive) return this.retract();
    this.heldT += h; for (const k of ["revCd", "slamCd", "slamT"]) if (this[k] > 0) this[k] -= h;
    const c = A.pos(), v = A.vel(), load = A.load, slow = 1 / Math.sqrt(Math.max(.85, load * A.swingResistance)), pr = Math.hypot(I.aim.x, I.aim.y);
    const rx = c.x - p.x, ry = c.y - p.y, r = Math.hypot(rx, ry) || 1, s0 = Math.hypot(v.x, v.y);
    this.w = (rx * v.y - ry * v.x) / (r * r); // 物件真正的角速度，不是滑鼠的
    // 1. 指標轉得多快、往下甩得多快
    if (pr > 34 || I.touch) { const pa = Math.atan2(I.aim.y, I.aim.x), d = wrap(pa - this.pa); this.pa = pa; this.spin = lerp(this.spin, Math.abs(d) > 1.2 ? 0 : clamp(d / h, -60, 60), 1 - Math.exp(-h / .06)); } // 指標從身上掃過去時角度會跳半圈，那不算在轉
    else this.spin *= Math.exp(-h / .1);
    this.ay = lerp(this.ay, clamp((I.aim.y - this.lastAy) / h, -9000, 9000), 1 - Math.exp(-h / .045)); this.lastAy = I.aim.y;
    if (this.flipT > 0) this.flipT -= h; if (Math.abs(this.spin) > 5) { const q = sgn(this.spin); if (this.sd && q !== this.sd) this.flipT = .24; this.sd = q; } // 手剛剛換了方向
    this.gather(h, r, s0, slow);
    const boost = 1 + this.charge * .25, vmax = Math.min(CAP, T.maxVel * (.82 + .18 * this.charge));
    // 2. 虛擬把手追指標：轉圈時順著轉，左右快甩時走頭頂那一側（底下是地板）
    let d = wrap(this.pa - this.th);
    if (Math.abs(this.spin) > 6) { if (sgn(d) !== sgn(this.spin) && Math.abs(d) > 1.1) d += sgn(this.spin) * TAU; }
    else if (Math.abs(d) > 1.5 && p.ground) { const s = sgn(d), under = ((Math.PI / 2 - this.th) * s % TAU + TAU) % TAU; if (under < Math.abs(d) && Math.sin(this.th) < .6 && Math.sin(this.pa) < .75) d -= s * TAU; }
    const top = Math.min(T.spinMax, vmax * .94 / Math.max(110, this.rad)), want = clamp(d * 20 * T.gesture, -top, top), flip = sgn(want) !== sgn(this.thV) && Math.abs(want) > 5 ? 1.9 : 1, brake = Math.abs(want) < Math.abs(this.thV) && (sgn(want) === sgn(this.thV) || Math.abs(want) < 5), acc = 420 * T.angAccel * slow * flip * (brake ? Math.pow(.04, T.inertia) : 1) * h; // 煞車比加速慢：手停了，東西會順勢多衝一段再擺回來
    this.thV += clamp(want - this.thV, -acc, acc); this.th = wrap(this.th + this.thV * h);
    const grip = A.gear ? 118 : 78, wantR = clamp(I.touch ? this.len * clamp(pr / I.aimMax, .45, 1) : pr, grip, this.len);
    this.rad += (wantR - this.rad) * Math.min(1, 14 * slow * h);
    let tx = p.x + Math.cos(this.th) * this.rad, ty = p.y - 8 + Math.sin(this.th) * this.rad;
    // 3. 腳下有地板：轉圈時貼地掃過去，往下甩時狠狠砸進地板
    const fl = G.phys.ray(p.x, p.y, p.x, p.y + this.len + 60, C.STATIC | C.PIECE, q => !q.dyn);
    if (fl) { const lim = fl.y + (this.spinning && this.slamT <= 0 ? -17 * (o.s || (A.gear ? 1.7 : 1)) : 10); if (this.spinning && this.slamT <= 0) { const k = 34, q = (lim - ty) / k; ty = lim - (q > 12 ? q : Math.log1p(Math.exp(q))) * k; } else if (ty > lim) ty = lim; } // 轉圈時把地板轉角磨圓，不要九十度急轉
    const cl = q => clamp(q, -vmax, vmax), tvx = cl((tx - this.tx) / h), tvy = cl((ty - this.ty) / h); this.tx = tx; this.ty = ty;
    // 4. 彈簧拉人，力量有上限：操作比例越高越跟手
    let ex = tx - c.x, ey = ty - c.y; const el = Math.hypot(ex, ey); if (el > 280) { ex *= 280 / el; ey *= 280 / el; }
    const kp = T.chainStiff * T.chainStiff, kd = 2 * T.chainDamp * T.chainStiff;
    let ax = ex * kp + (tvx - v.x) * kd, ay = ey * kp + (tvy - v.y) * kd;
    const amax = lerp(9000, 42000, T.control) * T.swingForce * slow * boost * (el > this.len * .6 ? T.pullForce : 1), al = Math.hypot(ax, ay);
    if (al > amax) { ax *= amax / al; ay *= amax / al; }
    if (this.slamT > 0) ay = Math.max(ay, 9000 * T.slamMul); // 正在往下砸：彈簧不准踩煞車
    let nvx = v.x + ax * h, nvy = v.y + ay * h;
    // 5. 反向甩擊、往下重摔
    const rev = this.reverse(s0, rx / r, ry / r, vmax, slow); if (rev) { nvx = rev.x; nvy = rev.y; }
    if (T.slamMul > 1 && fl && this.slamCd <= 0 && this.ay * T.gesture > 1500 && I.aim.y > -40 && c.y < fl.y - 80 && this.turns < .4) { this.slamT = .4; this.slamCd = .3; nvy = Math.max(nvy, 0) + Math.min(1500 * T.slamMul * Math.max(.6, slow), 3300); G.audio.whoosh(1); }
    // 6. 鏈子的硬限制：超長就把往外的速度收掉
    const lim = Math.min(this.len, this.rad * 1.06) * 1.04; if (r > lim) { const out = (nvx * rx + nvy * ry) / r; if (out > 0) {
      nvx -= rx / r * out; nvy -= ry / r * out;
      const side = sgn(this.thV); if (Math.abs(this.thV) > 3) { const keep = Math.min(out * .85, Math.max(0, vmax * .95 - Math.abs((rx * nvy - ry * nvx) / r))); nvx += -ry / r * side * keep; nvy += rx / r * side * keep; } // 鏈子拉直的瞬間，往外衝的力道轉成繼續繞圈
    } const k = Math.min((r - lim) * 8, 1200) * h * 8; nvx -= rx / r * k; nvy -= ry / r * k; }
    const s = Math.hypot(nvx, nvy); if (s > vmax) { nvx *= vmax / s; nvy *= vmax / s; }
    const dvx = nvx - v.x, dvy = nvy - v.y; A.addVel(dvx, dvy); A.align(Math.atan2(ry, rx), h); A.gravity(T.chainGravity * (1 - T.control)); if (o.kind !== "enemy") o.hot = .3;
    // 7. 反作用力：重的會拖你一點，但不搶走你的操作
    const back = load > 2.5 ? .055 : p.ground ? .003 : .01; p.pushX = clamp(p.pushX - dvx * back * Math.min(load, 6) * .5, -300, 300); this.pull = lerp(this.pull, clamp(-ax / 60000 * Math.min(load, 4), -1, 1), 1 - Math.exp(-h / .06));
    this.speed = Math.min(s, vmax); this.tension = clamp(al / amax * .7 + Math.abs(this.thV) / 30, 0, 1); this.mode = this.slamT > 0 ? "slam" : this.spinning ? "spin" : this.speed > 500 ? "swing" : "drag";
    if (s > 700 && (this.wT = (this.wT || 0) - h) <= 0) { this.wT = clamp(300 / s, .09, .3); G.audio.swing(clamp(s / 3200, 0, 1) + this.charge * .25, c.x, load); }
    const last = this.trail.length, step = this.trail; if (!last || (this.trT = (this.trT || 0) - h) <= 0) { this.trT = 1 / 70; step.push(c.x, c.y, s, Math.atan2(ry, rx)); } while (this.trail.length > 4 * (12 + this.charge * 12)) this.trail.splice(0, 4);
  }
  // 動能：要真的繞著你高速轉才會累積，低速畫圓不算，停下來會流失
  gather(h, r, s, slow) {
    const w = this.w, quick = s > 800 * Math.max(.6, slow), real = quick && Math.abs(w) > 4.2 && r > this.rad * .45 && this.tension > .12;
    if (real && this.dir && sgn(w) !== this.dir) { if ((this.back = (this.back || 0) + h) < .07) return; this.turns *= .55; this.dir = sgn(w); } // 反彈一下不算換方向
    this.back = 0; const pass = quick && this.grace > 0 && sgn(this.thV) === this.dir; // 貼地從腳下掃過去的那一小段，用把手的轉速接續
    if (real || pass) { if (real) { this.dir = sgn(w); this.grace = .24; } else this.grace -= h; const was = this.turns, rate = real ? Math.min(Math.abs(w), T.spinMax) : Math.min(Math.abs(this.thV), 14); this.turns = Math.min(3.15, this.turns + rate * h / TAU * T.chargeRate); for (const m of [1, 2, 3]) if (was < m && this.turns >= m) { G.audio.charge(m); const t = this.targetPos(); G.fx.ring(t.x, t.y, 46 + m * 18, m === 3 ? "#FF702E" : m === 2 ? "#FFF1C5" : "#49FFE1"); if (m === 3) G.game.score("動能全滿", 40); } }
    else if ((this.grace -= h) <= 0) this.turns = Math.max(0, this.turns - T.chargeDecay * h);
  }
  // 反甩：手真的往反方向拉、物件也夠快，才給一次額外衝量
  reverse(s, nx, ny, vmax, slow) {
    if (T.revBoost <= 1 || this.revCd > 0 || !(this.flipT > 0) || s < 900 || Math.abs(this.w) < 2.5 || Math.abs(this.spin) < 6 || sgn(this.spin) === sgn(this.w)) return null;
    const d = sgn(this.spin), ns = Math.min(vmax, s * T.revBoost * Math.min(1, slow + .25)); this.revCd = .32; this.flipT = 0; this.th = Math.atan2(ny, nx); this.thV = d * Math.min(T.spinMax, ns / Math.max(120, this.rad));
    const c = this.targetPos(); G.fx.ring(c.x, c.y, 60, "#FFF1C5"); G.fx.streak(c.x, c.y, -ny * d * ns, nx * d * ns); G.audio.whip(); G.game.score("反甩", 20); this.revs = (this.revs || 0) + 1;
    return { x: -ny * d * ns, y: nx * d * ns };
  }
  // 重摔落地（由 combat 判斷接觸後呼叫）：範圍擊退、裂地，然後彈起來讓你接著砸
  slammed(x, y, sp) { const A = this.att, v = A.vel(); this.slamT = 0; this.slamCd = .16; A.setVel(v.x * .3, -clamp(sp * .06, 60, 190) / Math.sqrt(Math.max(1, A.load))); }

  simNodes(h) {
    if (this.state === "idle") return;
    const a = G.player.hand, b = this.tip(), n = T.chainNodes | 0, N = this.nodes;
    while (N.length < n) { const t = N.length / (n - 1), x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); N.push({ x, y, px: x, py: y, x0: x, y0: y }); }
    N.length = n;
    const d = Math.hypot(b.x - a.x, b.y - a.y), slack = this.state === "retract" ? 1.25 : G.combo.mv ? 1.005 : this.held ? 1.02 + .3 * (1 - this.tension) * clamp(1 - d / this.len, 0, 1) : 1.03, fall = G.combo.mv ? .12 : .8, seg = d * slack / (n - 1), damp = Math.pow(.12, h);
    for (let i = 1; i < n - 1; i++) { const q = N[i], vx = clamp((q.x - q.px) * damp, -50, 50), vy = clamp((q.y - q.py) * damp, -50, 50); q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + T.gravity * fall * h * h; }
    for (let it = 0; it < 7; it++) {
      N[0].x = a.x; N[0].y = a.y; N[n - 1].x = b.x; N[n - 1].y = b.y;
      for (let i = 1; i < n; i++) { const A = N[i - 1], B = N[i], dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || .01, e = (l - seg) / l * .5; if (i > 1) { A.x += dx * e; A.y += dy * e; } if (i < n - 1) { B.x -= dx * e; B.y -= dy * e; } }
    }
    N[0].x = a.x; N[0].y = a.y; N[n - 1].x = b.x; N[n - 1].y = b.y;
  }
}
