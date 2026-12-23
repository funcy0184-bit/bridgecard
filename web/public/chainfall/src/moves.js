/* 連招：每把武器有自己的一套固定招式，按攻擊鍵一路接下去，按住會自動連。
   一招＝鏈子末端走的一條路線：k 是 [進度 0～1, 角度, 距離]，角度以面向右邊為準，0 前、-90 上、±180 後、90 下。
   力道由招式決定，不看當下的物理速度，所以每一下都一樣穩、不會把人打到亂彈。
   dmg 傷害｜kb 擊退 [水平, 往上]｜down 打倒｜out 往外推｜quake [時間, 強度] 砸地｜brk 拆樓｜aim 朝瞄準方向｜re 中途可以再打一次｜ric 彈射幾個人 */
import { G, clamp, lerp, wrap, sgn } from "./ctx.js";
import { T } from "./tuning.js";
import { C } from "./physics.js";

export const MOVES = {
  whip: { n: "鎖鏈", list: [
    { n: "左抽", d: .24, k: [[0, -125, 110], [.3, -90, 190], [.58, 10, 255], [1, 50, 150]], hit: [.2, .8], dmg: 14, kb: [230, -40], step: 110 },
    { n: "反抽", d: .24, k: [[0, 60, 120], [.3, 30, 200], [.58, -40, 255], [1, -130, 140]], hit: [.2, .8], dmg: 14, kb: [230, -50], step: 110 },
    { n: "掃圈", d: .42, k: [[0, -130, 130], [.3, 0, 235], [.75, 250, 235], [1, 400, 120]], hit: [.08, .88], dmg: 24, kb: [400, -120], out: 1, down: 1 },
  ] },
  slam: { n: "拘束", list: [{ n: "過肩摔", d: .4, slam: 1, hit: [.2, .8], dmg: 30, kb: [320, -90], down: 1, quake: [.78, .9] }] },
  hammer: { n: "巨錘", list: [
    { n: "過肩砸", d: .46, k: [[0, -170, 110], [.34, -140, 190], [.52, -70, 240], [.68, 22, 235], [1, 26, 225]], hit: [.34, .74], dmg: 60, kb: [280, -60], down: 1, brk: 46, quake: [.67, 1], step: 90 },
    { n: "回馬砸", d: .5, k: [[0, 26, 220], [.3, -20, 170], [.5, -100, 240], [.7, -202, 235], [1, -206, 225]], hit: [.3, .76], dmg: 60, kb: [-280, -60], down: 1, brk: 46, quake: [.69, 1] },
    { n: "大車輪", d: .95, k: [[0, -206, 190], [.15, -180, 210], [.45, 0, 250], [.65, 180, 250], [.82, 300, 260], [.9, 386, 240], [1, 388, 230]], hit: [.1, .92], re: .52, dmg: 52, kb: [420, -110], out: 1, down: 1, brk: 60, quake: [.9, 1.8] },
  ] },
  axe: { n: "巨斧", list: [
    { n: "橫斬", d: .27, k: [[0, -120, 150], [.3, -95, 215], [.62, 20, 250], [1, 60, 200]], hit: [.18, .8], dmg: 36, kb: [240, -40], brk: 26, step: 130 },
    { n: "回斬", d: .27, k: [[0, 60, 190], [.35, 25, 235], [.65, -60, 250], [1, -125, 190]], hit: [.18, .8], dmg: 36, kb: [200, -200], brk: 26, step: 90 },
    { n: "迴旋斬", d: .58, k: [[0, -125, 180], [.2, -40, 235], [.5, 150, 245], [.8, 400, 245], [1, 470, 200]], hit: [.06, .92], re: .48, dmg: 28, kb: [210, -50], out: 1, brk: 30 },
    { n: "飛斧", d: .68, aim: 1, spin: 30, k: [[0, 0, 130], [.12, 0, 110], [.46, 0, 610], [.56, 0, 610], [1, 0, 110]], hit: [.12, .97], re: .52, dmg: 42, kb: [380, -110], down: 1, brk: 44, step: -60 },
  ] },
  shield: { n: "圓盾", list: [
    { n: "盾拳", d: .23, aim: 1, k: [[0, 0, 70], [.2, 0, 60], [.52, 0, 285], [.64, 0, 285], [1, 0, 110]], hit: [.18, .75], dmg: 24, kb: [340, -30], brk: 18, step: 170 },
    { n: "連拳", d: .23, aim: 1, k: [[0, 0, 90], [.2, 0, 70], [.52, 0, 315], [.64, 0, 315], [1, 0, 110]], hit: [.18, .75], dmg: 24, kb: [340, -30], brk: 18, step: 170 },
    { n: "彈射", d: .95, ric: 5, spin: 34, hit: [0, 1], dmg: 32, kb: [300, -110], down: 1, brk: 24 },
    { n: "震退", d: .46, k: [[0, -180, 90], [.25, -90, 135], [.7, 180, 155], [1, 360, 100]], hit: [.08, .9], dmg: 30, kb: [720, -120], out: 1, down: 1, brk: 20 },
  ] },
};
// 平滑通過每個關鍵點（不會在點上停一下）
function sample(K, u, j) {
  let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], L = b[0] - a[0], t = clamp((u - a[0]) / L, 0, 1), tan = q => { const p = K[Math.max(0, q - 1)], n = K[Math.min(K.length - 1, q + 1)]; return (n[j] - p[j]) / (n[0] - p[0]); }, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * L * tan(i) + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * L * tan(i + 1);
}
export class ComboSystem {
  constructor() { this.hits = new Set(); this.reset(); }
  reset() { this.mv = null; this.kind = "whip"; this.t = 0; this.n = 0; this.buf = 0; this.since = 9; this.held = false; this.f = 1; this.a = 0; this.hits.clear(); }
  get u() { return this.mv ? this.t / this.dur : 0; }
  // 現在按下去會用哪一套
  get set() { const K = G.chain; return K.armed ? K.tgt.type : K.bag ? K.bag.o.type : K.held ? "slam" : "whip"; }
  // 下一招是第幾招（HUD 用）
  get next() { const k = this.set, n = MOVES[k].list.length; return this.kind !== k || !this.mv && this.since > .55 ? 0 : (this.n + 1) % n; }
  press() { this.held = true; this.tap(); }
  release() { this.held = false; }
  tap() {
    const K = G.chain; if (K.state === "shoot" || G.player.stun > 0) return; if (K.state === "grapple") K.letGo(); // 盪到一半直接放手攻擊
    if (K.armed && K.tgt.broken) { if (!this.mv) G.arms.throw(); else this.buf = .3; return; } // 裂了：最後一擊
    if (this.mv && this.u < .72) { this.buf = .32; return; }
    this.start();
  }
  // 瞄準：滑鼠指哪打哪；觸控沒指定方向就找最近的人
  aimDir() {
    const I = G.input, p = G.player, auto = I.touch && !I.aiming, cone = auto ? 9 : .25 * T.aimAssist; let a = auto ? (p.f > 0 ? 0 : Math.PI) : Math.atan2(I.aim.y, I.aim.x), best = null, bs = 1e9;
    for (const e of G.enemies.list) if (!e.dead && !e.gone && e !== G.chain.tgt) { const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy), da = Math.abs(wrap(Math.atan2(dy, dx) - a)); if (d < (auto ? 420 : 640) && da < cone) { const s = d * (1 + da * (auto ? .4 : 3)); if (s < bs) { bs = s; best = Math.atan2(dy, dx); } } }
    return best ?? a;
  }
  start() {
    const K = G.chain, p = G.player, kind = this.set, L = MOVES[kind].list; this.n = kind === this.kind && (this.mv || this.since < .55) ? (this.n + 1) % L.length : 0; this.kind = kind; const m = this.mv = L[this.n];
    this.buf = 0; this.t = 0; this.dur = m.d / T.comboSpeed; this.hits.clear(); this.did = this.again = this.shook = false; this.lx = undefined;
    this.a = this.aimDir(); const c = Math.cos(this.a); if (Math.abs(c) > .12) this.f = sgn(c); p.aimF = this.f; p.aimHold = this.dur + .15; if (!p.mx) p.f = this.f;
    if (m.slam) { // 從現在的位置翻過頭頂，砸到另一邊
      const o = K.att.pos(); let a0 = Math.atan2(o.y - p.y, o.x - p.x) * 57.3; if (a0 > 90) a0 -= 360; const to = a0 > -90 ? -200 : 20, r0 = clamp(Math.hypot(o.x - p.x, o.y - p.y), 90, 260); this.f = 1; this.slamTo = to < -90 ? -1 : 1; p.aimF = this.slamTo; this.k = [[0, a0, r0], [.42, -90, 215], [.78, to, 225], [1, to, 215]];
    } else this.k = m.k;
    if (m.ric) this.path(m.ric);
    // 往前踏一步；已經貼著人就不踏，在空中會稍微停住
    if (m.step && !m.slam) { const close = G.enemies.list.some(e => !e.dead && !e.gone && e !== K.tgt && Math.abs(e.y - p.y) < 90 && (e.x - p.x) * this.f > 0 && (e.x - p.x) * this.f < 120); if (p.ground && !(close && m.step > 0)) p.pushX = clamp(p.pushX + this.f * m.step * 2, -520, 520); }
    if (!p.ground && p.vy > -120 && !p.fling) { p.vy = Math.min(p.vy, 0) * .3 - 90; p.push(0, p.vy - p.body.getLinearVelocity().y); }
    const w = K.att?.load || .8; G.audio.swing(clamp(.45 + this.n * .15, 0, 1), p.x, kind === "whip" ? .7 : w); if (kind === "whip") { G.audio.whip(); K.state = "whip"; K.nodes.length = 0; K.trail.length = 0; }
  }
  cancel() { if (!this.mv) return; const w = this.kind === "whip"; this.mv = null; this.since = 0; this.buf = 0; if (w && G.chain.state === "whip") G.chain.retract(); }
  // 圓盾彈射：先排好要彈到誰，再繞回來
  path(n) {
    const p = G.player, P = [[p.x + this.f * 50, p.y - 14]], used = new Set(); let x = P[0][0], y = P[0][1];
    for (let i = 0; i < n; i++) { let b = null, bs = 1e9; for (const e of G.enemies.list) if (!e.dead && !e.gone && !used.has(e) && e !== G.chain.tgt) { const d = Math.hypot(e.x - x, e.y - y), s = d + (i ? 0 : (e.x - p.x) * this.f < 0 ? 300 : 0); if (d < 430 && s < bs) { bs = s; b = e; } } if (!b) break; used.add(b); x = b.x; y = b.y - 8; P.push([x, y, b]); }
    if (P.length < 2) P.push([p.x + Math.cos(this.a) * 420, p.y - 14 + Math.sin(this.a) * 420]);
    this.P = P; let t = 0; this.pt = P.map((q, i) => t += i ? Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) + 40 : 0); this.len = t;
  }
  // 這一刻末端該在哪（世界座標）
  at() {
    const m = this.mv, p = G.player, u = clamp(this.u, 0, 1), R = T.comboReach;
    if (m.ric) { // 去程照路線，回程直接收回手上
      const go = u / .76; if (go >= 1) { const q = this.P[this.P.length - 1], k = MO((u - .76) / .24); return { x: lerp(q[0], p.x + this.f * 60, k), y: lerp(q[1], p.y - 12, k) }; }
      const d = go * this.len; let i = 1; while (i < this.pt.length - 1 && this.pt[i] < d) i++; const a = this.P[i - 1], b = this.P[i], k = clamp((d - this.pt[i - 1]) / (this.pt[i] - this.pt[i - 1]), 0, 1), e = b[2], bx = e && !e.gone ? e.x : b[0], by = e && !e.gone ? e.y - 8 : b[1]; return { x: lerp(a[0], bx, k), y: lerp(a[1], by, k) };
    }
    const g = sample(this.k, u, 1) * Math.PI / 180, r = Math.max(40, sample(this.k, u, 2)) * R, a = m.aim ? this.a + g * this.f : this.f > 0 ? g : Math.PI - g;
    return { x: p.x + Math.cos(a) * r, y: p.y - 10 + Math.sin(a) * r };
  }
  // 牆和地板擋得住：回修正過的位置
  fit(q, rad) {
    const p = G.player, y0 = p.y - 28, w = G.phys.ray(p.x, y0, q.x, y0, C.STATIC, d => !d.oneWay); if (w) q.x = w.x - sgn(q.x - p.x) * rad;
    const f = q.y > y0 ? G.phys.ray(q.x, y0, q.x, q.y + rad, C.STATIC | C.PIECE, d => !d.dyn && d.type !== "pillar" && d.type !== "block" && (!d.oneWay || p.ground)) : null; if (f) q.y = f.y - rad; q.floor = f?.y; return q;
  }
  update(h) {
    const K = G.chain; if (this.buf > 0) this.buf -= h;
    if (!this.mv) { this.since += h; if (this.held && this.since > .02 && this.since < .5 || this.buf > 0) this.tap(); return; }
    if (this.kind !== "whip" && !K.att?.alive) return this.cancel();
    const m = this.mv; this.t += h; const u = this.u;
    if (this.kind === "whip") { const q = this.fit(this.at(), 10); K.hx = q.x; K.hy = q.y; }
    const c = this.kind === "whip" ? { x: K.hx, y: K.hy } : K.att.pos(), x0 = this.lx ?? c.x, y0 = this.ly ?? c.y; this.lx = c.x; this.ly = c.y;
    if (m.re && !this.again && u >= m.re) { this.again = true; this.hits.clear(); }
    if (u >= m.hit[0] && u <= m.hit[1]) {
      const A = K.att, whip = this.kind === "whip", r = whip ? 16 : A.collisionRadius * T.gearRadius * .9; let f = this.f; if (m.slam) f = this.slamTo;
      this.land(G.combat.moveHit(m, f, x0, y0, c.x, c.y, r, this.hits, A)); if (whip) { const p = G.player; this.land(G.combat.moveHit(m, f, lerp(p.x, c.x, .35), lerp(p.y - 12, c.y, .35), c.x, c.y, 10, this.hits, A)); }
    }
    if (m.quake && !this.shook && u >= m.quake[0]) { this.shook = true; const fl = G.phys.floorBelow(c.x, c.y - 30, 130); if (fl < c.y + 95) this.land(G.combat.quake(c.x, fl, m.quake[1], K.att, this.hits)); if (m.slam && K.tgt.kind === "enemy") G.combat.hurt(K.tgt, 36 * T.comboDmg, 0, 0, { force: true, env: true, quiet: true }); }
    if (this.did && this.buf > 0 && u > .8 || u >= 1) this.end();
  }
  land(n) { if (!n) return; if (!this.did) { this.did = true; if (G.chain.armed) G.arms.wear(G.chain.tgt, 1); if (this.n === MOVES[this.kind].list.length - 1 && this.kind !== "slam") G.game.score("連招完成", 70); } }
  end() {
    const go = this.held || this.buf > 0, w = this.kind === "whip"; if (go && !(G.chain.armed && G.chain.tgt.broken)) { this.t = this.dur; this.start(); return; }
    const last = this.buf > 0; this.mv = null; this.since = 0; this.buf = 0; if (w) G.chain.retract(); else if (last && G.chain.armed && G.chain.tgt.broken) G.arms.throw();
  }
}
const MO = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
