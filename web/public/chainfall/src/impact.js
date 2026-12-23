/* 撞擊回饋總管：頓幀、震動、閃光、衝擊波全部只從這裡發。
   震動只加在「畫出來的鏡頭」上，不碰真正的追蹤位置，所以瞄準不會跟著晃。 */
import { G, clamp } from "./ctx.js";
import { T, Q } from "./tuning.js";

// px 震幅（以 1280×720 為準）、ms 震多久、stop 頓幀毫秒、wave 衝擊波半徑、glow 閃光半徑
export const KINDS = {
  light: { px: 1, ms: 45, stop: 8, glow: 70 },
  bump: { px: 1.5, ms: 60, stop: 14, glow: 110 },
  slam: { px: 4, ms: 100, stop: 38, glow: 190, wave: 150 },
  wall: { px: 5, ms: 120, stop: 40, glow: 200, wave: 130 },
  heavy: { px: 5, ms: 120, stop: 58, glow: 240, wave: 170, lines: true },
  blast: { px: 6, ms: 150, stop: 50, glow: 0 },
  rubble: { px: 2, ms: 80, stop: 0, glow: 0 },
  collapse: { px: 8, ms: 250, stop: 0, glow: 0 },
};
export class ImpactFeedback {
  constructor() { this.reset(); }
  reset() { this.left = 0; this.cd = 0; this.clock = 0; this.log = []; this.amp = 0; this.dur = 1; this.t = 1; this.dx = 1; this.dy = 0; this.w = 0; this.tired = 0; this.pairs = new Map(); this.ox = this.oy = 0; this.ca = 0; this.energy = 0; this.hits = 0; }
  // 同一對東西短時間內只算一次；回 false 表示這次不用再噴特效
  fresh(key, gap = .14) { const l = this.pairs.get(key); if (l !== undefined && G.time - l < gap && G.time >= l) return false; if (this.pairs.size > 240) this.pairs.clear(); this.pairs.set(key, G.time); return true; }
  // k 強度約 0.3～1.4；second＝連鎖裡的次要碰撞：不頓幀、震動減半
  hit(kind, x, y, nx = 0, ny = 0, k = 1, { second = false } = {}) {
    const q = KINDS[kind]; this.hits++; this.energy = Math.max(this.energy, k);
    if (!T.fbAll) return; k *= T.impact;
    this.shake(q.px * clamp(k, .4, 1.3) * (second ? .5 : 1), q.ms, nx, ny, kind);
    if (!second) this.stop(q.stop * clamp(k, .5, 1.1));
    if (q.glow) G.fx.flash(x, y, q.glow * clamp(k, .5, 1.2), "#FFF1C5", .12);
    if (q.wave && !second && k > .6) G.fx.shock(x, y, q.wave * k);
    if (q.lines && Q().fx) { G.fx.speedLines(Math.atan2(ny, nx)); this.ca = Math.max(this.ca, .6); }
  }
  stop(ms) { // 不累加：還在冷卻就跳過，而且任何 1.2 秒內加起來最多停 115ms
    const t = ms / 1000 * T.hitstop; if (!T.fbStop || !T.fbAll || t < .004 || this.cd > 0 || this.left > 0) return;
    this.log = this.log.filter(q => this.clock - q[0] < 1.2); const used = this.log.reduce((s, q) => s + q[1], 0), v = Math.min(t, .065 * Math.max(1, T.hitstop), .115 - used); if (v < .006) return;
    this.left = v; this.log.push([this.clock, v]); this.cd = v + T.stopCd;
  }
  take(dt) { const v = Math.min(this.left, dt); this.left -= v; this.spent = (this.spent || 0) + v; return v; } // 這一格要扣掉多少時間：14ms 就扣 14ms，低幀率時不會變成停一整格
  shake(px, ms, dx, dy, kind) { // 只留最強的那一個，不疊加
    if (!T.fbShake || !T.fbAll) return;
    if (G.chain?.spinning && (kind === "bump" || kind === "light")) return; // 轉圈掃人時畫面保持穩
    let a = px * T.shake * (T.reduced ? .35 : 1) * (G.input?.touch ? .5 : 1) * (1 - this.tired * .6); a = Math.min(a, T.shakeMax);
    if (a <= this.amp * this.env()) return;
    const l = Math.hypot(dx, dy); this.amp = a; this.dur = ms / 1000 * T.shakeDur; this.t = 0; this.dx = l ? dx / l : .6; this.dy = l ? dy / l : .8; this.w = Math.random() * 6; this.tired = Math.min(1, this.tired + .34);
  }
  env() { const k = 1 - this.t / this.dur; return k > 0 ? k * k : 0; }
  update(dt) { // 用真實時間跑，頓幀時也會收
    if (this.cd > 0) this.cd -= dt;
    this.clock += dt; this.tired = Math.max(0, this.tired - dt * 1.6); this.ca = Math.max(0, this.ca - dt * 5); this.energy = Math.max(0, this.energy - dt * 1.4);
    this.t += dt; const a = this.amp * this.env();
    if (a > .04) { const m = Math.cos(this.t * 105), n = Math.sin(this.t * 71 + this.w) * .3; this.ox = a * (this.dx * m - this.dy * n); this.oy = a * (this.dy * m + this.dx * n); } // 平滑曲線，不是每格亂數
    else this.ox = this.oy = this.amp = 0;
  }
}
