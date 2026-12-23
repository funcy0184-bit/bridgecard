// 核心：一直往右跑的人＋一條鎖鏈。沒有畫面、沒有聲音，事情發生就丟進 events，畫面和音效自己去拿
import { clamp, approach, sgn } from "./base.js";
import { T, M, HALF } from "./tune.js";
import { Level } from "./level.js";
export class Sim {
  constructor(seed) {
    this.level = new Level(seed); this.level.ensure(4000); this.events = [];
    Object.assign(this, { t: 0, x: 0, y: 600 - HALF, px: 0, py: 600 - HALF, vx: T.run0 * .8, vy: 0, ground: true, on: null, hold: false, state: "", ring: null, hx: 0, hy: 0, len: 0, ang: 0, wall: false, dead: "", combo: 0, bestCombo: 0, perfects: 0, kills: 0, orbs: 0, bank: 0, shield: false, top: 0, tide: -900, airT: 0, prime: false, primeT: 0, stun: 0 });
  }
  get m() { return Math.max(0, this.x / M); }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get runV() { return T.run0 + (T.run1 - T.run0) * clamp(this.m / T.runAt, 0, 1); }
  // 現在放手算不算完美（鎖鏈會變金色）。盪得再快，一變金色就至少亮 perfectT 秒，人才按得到
  judge(h) {
    if (this.state !== "swing") { this.prime = false; this.primeT = 0; return; }
    const hit = this.tv > 260 && this.ang > T.perfect[0] && this.ang < T.perfect[1]; if (hit && !this.prime) this.primeT = T.perfectT; else this.primeT -= h; this.prime = hit || this.prime && this.primeT > 0;
  }
  emit(k, o) { this.events.push({ k, x: this.x, y: this.y, ...o }); }
  // 按下去會勾誰：前上方、沒用過、離「剛剛好的角度」最近的那個
  target() {
    let best = null, bs = 1e9; const lead = clamp(this.vx * .28, 60, 330);
    for (const q of this.level.rings) { if (q.used) continue; const dx = q.x - this.x, dy = this.y - q.y, d = Math.hypot(dx, dy); if (dx < -30 || dy < 40 || d > T.reach) continue; const s = Math.abs(dx - lead) + Math.abs(dy - 240) * .35; if (s < bs) { bs = s; best = q; } }
    return best;
  }
  press() {
    if (this.dead) return; const q = this.target();
    if (q) { this.state = "shoot"; this.ring = q; this.hx = this.x + 10; this.hy = this.y - 26; this.emit("shoot"); }
    else if (this.ground) { this.vy = -T.hop; this.ground = false; this.emit("hop"); }
    else { this.state = "miss"; this.missT = .16; this.emit("miss"); }
  }
  release() {
    if (this.state === "swing") {
      if (this.taut && this.tv > 0) { this.vx = Math.cos(this.ang) * this.tv; this.vy = -Math.sin(this.ang) * this.tv; } // 只留下盪出來的速度，收鏈往上拉的力道不算
      const a = this.ang, q = this.ring, fwd = this.tv > 260, good = this.prime, up = Math.atan2(-this.vy, this.vx), s0 = this.speed; q.used = true; this.ring = null; this.state = "";
      if (good) { const s = this.speed, k = Math.min(T.maxV, s * T.perfectK + T.perfectV) / s; const e = Math.min(up, T.flat); this.vx = Math.cos(e) * s * k; this.vy = -Math.sin(e) * s * k; /* 飛得又平又遠 */ this.combo++; this.perfects++; this.bestCombo = Math.max(this.bestCombo, this.combo); this.emit("perfect", { n: this.combo }); }
      else { this.combo = 0; if (fwd && up > T.steep) { this.vx = Math.cos(T.steep) * s0 * .9; this.vy = -Math.sin(T.steep) * s0 * .9; } else if (a < T.perfect[0]) { this.vx *= T.early; this.vy *= T.early; } this.emit("let", { early: a <= T.perfect[0] }); } // 太晚放：角度壓回來，還是往前飛
    } else if (this.state === "shoot") { this.state = ""; this.ring = null; if (this.ground) { this.vy = -T.hop * .8; this.ground = false; this.emit("hop"); } }
  }
  step(h, hold) {
    if (this.dead) return; this.t += h; this.px = this.x; this.py = this.y;
    if (hold !== this.hold) { this.hold = hold; hold ? this.press() : this.release(); }
    if (this.state === "miss" && (this.missT -= h) <= 0) this.state = "";
    if (this.state === "shoot") { const q = this.ring, dx = q.x - this.hx, dy = q.y - this.hy, d = Math.hypot(dx, dy), s = T.hookV * h; if (d <= s) this.attach(); else { this.hx += dx / d * s; this.hy += dy / d * s; } }
    this.vy += T.gravity * h;
    if (this.state === "swing") this.swing(h);
    else if (this.ground) { const v = this.runV; this.vx = this.vx < v ? approach(this.vx, v, T.accel * h) : v + (this.vx - v) * Math.pow(1 - T.coast, h); }
    else if (!this.wall && this.vx < this.runV * .55) this.vx = approach(this.vx, this.runV * .55, 500 * h); // 在空中也不會完全停住
    this.x += this.vx * h; this.y += this.vy * h; this.collide(h); this.judge(h); this.touch();
    this.top = Math.max(this.top, this.vx); this.airT = this.ground ? 0 : this.airT + h;
    // 後面追上來的黑潮：最多落後一個畫面多一點
    if (this.t > 3) this.tide += this.runV * .78 * h; this.tide = Math.max(this.tide, this.x - 1250);
    if (this.y > this.fallY()) this.fall(); else if (this.tide > this.x - 10) this.die("tide");
    this.level.ensure(this.x + 4200); if ((this.tick = (this.tick || 0) + 1) % 60 === 0) this.level.prune(this.x - 1800);
  }
  fallY() { return 1180; }
  attach() {
    const q = this.ring, dx = this.x - q.x, dy = this.y - q.y; this.state = "swing"; this.hx = q.x; this.hy = q.y; this.len = Math.max(T.short, Math.hypot(dx, dy)); this.wall = false; // 太靠近就自動放長，不然會像陀螺一樣甩過頭
    // 繩子收到多短：最低點要離底下的屋頂有一段距離，腳才不會拖地
    let clear = 1e9; for (const r of this.level.roofs) if (r.x < q.x + 260 && r.x + r.w > q.x - 200) clear = Math.min(clear, r.top - HALF - 34 - q.y);
    this.want = clamp(Math.min(Math.max(this.len * .8, T.short), clear), 140, 330); this.tv = 0; this.pull = 0; this.emit("hook", { x: q.x, y: q.y });
  }
  swing(h) {
    const ex = this.x + this.vx * h - this.hx, ey = this.y + this.vy * h - this.hy, d = Math.hypot(ex, ey) || 1, nx = ex / d, ny = ey / d; this.ang = Math.atan2(nx, ny);
    if (this.len > this.want) this.len = Math.max(this.want, this.len - T.reel * h);
    let t = this.vx * ny - this.vy * nx; t -= this.pull * t / d * h * (1 - T.wind); this.tv = t; this.taut = d > this.len; // 收鏈時會像溜冰收手一樣越轉越快，wind＝留幾成
    if (!this.taut) { this.pull = 0; return; }
    // 繩子拉直：往外衝的力道轉成繞圈，慣性不會被吃掉
    const out = Math.max(0, this.vx * nx + this.vy * ny), turn = t * t * h / d, jerk = Math.max(0, out - (turn + Math.max(0, ny) * T.gravity * h) * 1.3), dir = jerk > 60 && Math.abs(t) < 80 ? 1 : sgn(t);
    t = dir * Math.sqrt(t * t + turn * turn + jerk * jerk * T.keep); if (t > 0) t += T.pump * h; t = clamp(t, -T.maxV, T.maxV); this.tv = t;
    const pull = this.pull = Math.max(Math.min((d - this.len) * 14, 620), -(this.vx * nx + this.vy * ny)); /* 本來就往勾點靠近的速度要留著，不然一勾住就煞車 */ this.vx = ny * t - nx * pull; this.vy = -nx * t - ny * pull;
  }
  collide(h) {
    const was = this.ground, vy = this.vy; this.ground = false; this.wall = false; this.on = null; const foot = this.y + HALF, pf = this.py + HALF;
    for (const r of this.level.roofs) {
      if (this.x + 14 < r.x || this.x - 10 > r.x + r.w || foot < r.top) continue;
      if (pf <= r.top + 6 || foot - r.top < 60 && this.x > r.x - 14 && this.vy > -900 && this.px + 14 <= r.x + 30) { // 踩上去；差一點點就翻上去
        const vault = pf > r.top + 6; this.y = r.top - HALF; this.on = r;
        if (this.vy >= 0 || vault) { this.vy = 0; this.ground = true; if (vault) { this.vx = Math.max(this.vx * .9, this.runV * .7); this.emit("vault"); } else if (!was && vy > 200) this.emit("land", { v: vy }); }
      } else if (this.px + 14 <= r.x + 8) { this.x = r.x - 14; if (this.vx > 260) this.emit("bonk", { v: this.vx }); this.vx = Math.min(0, this.vx); this.wall = true; if (this.state !== "swing") this.vy = Math.min(this.vy, 300); }
    }
  }
  touch() {
    const L = this.level;
    for (const o of L.orbs) if (!o.got && Math.abs(o.x - this.x) < 62 && Math.abs(o.y - this.y) < 66) { o.got = o.gone = true; this.orbs++; if (!this.shield && ++this.bank >= T.save) { this.bank = 0; this.shield = true; this.emit("shield"); } this.emit("orb", { x: o.x, y: o.y }); }
    for (const f of L.foes) if (!f.hit && Math.abs(f.x - this.x) < (f.heavy ? 52 : 40) && Math.abs(f.top - HALF - this.y) < (f.heavy ? 104 : 78)) {
      if (f.heavy && this.speed < 760) { if (this.stun > this.t) continue; this.stun = this.t + .3; this.vx = -60; this.vy = Math.min(this.vy, -240); this.ground = false; if (this.state) { if (this.ring) this.ring.used = true; this.ring = null; this.state = ""; } this.combo = 0; this.emit("block", { x: f.x, y: f.top - 60 }); f.heavy = false; f.big = true; continue; } // 太慢撞不動重型，會被擋一下；他也站不穩了，第二次就撞得倒
      f.hit = true; this.kills++; const v = this.speed; if (f.heavy) this.vx *= .9; this.emit("kick", { f, x: f.x, y: f.top - 50, vx: Math.max(420, this.vx * 1.15), vy: -260 - v * .28, big: !!(f.heavy || f.big) });
    }
    for (const b of L.barrels) if (!b.hit && Math.abs(b.x - this.x) < 44 && Math.abs(b.top - HALF - this.y) < 70) { b.hit = b.gone = true; this.vy = -820; this.vx = Math.min(T.maxV, this.vx + 260); this.ground = false; this.emit("boom", { x: b.x, y: b.top - 26 }); }
  }
  fall() {
    if (!this.shield) return this.die("fall"); // 有魂火護身：彈回空中，再給一次機會
    this.shield = false; const n = this.level.roofs.find(r => r.x + r.w > this.x + 40) || this.level.roofs.at(-1); if (this.ring) this.ring = null; this.state = ""; this.combo = 0;
    this.x = Math.max(this.x, n.x - 60); this.px = this.x; this.y = this.py = n.top - 80; this.vy = -900; this.vx = this.runV; this.ground = false; this.emit("saved");
  }
  die(why) { this.dead = why; this.state = ""; this.ring = null; this.emit("die", { why }); }
}
// 自動駕駛：標題畫面的示範，也拿來確認每一關都過得去。每次的放手角度和按下的遲疑由 plan 決定
export function pilot(s, plan) {
  const p = s.plan ||= plan();
  if (s.state === "swing") { const go = s.tv > 0 ? s.ang > p.release : s.ang > .2 && s.tv < -40; if (go) { s.plan = null; return false; } return true; }
  if (s.state === "shoot") return true; if (s.hold) return false; // 要先放開才能再按
  if (s.wall) return true; const q = s.target(); if (!q) return false; const dx = q.x - s.x, want = s.ground ? s.on && s.on.x + s.on.w - s.x < 150 - p.late * s.vx : s.vy > -120 && dx < 340;
  if (!want || dx < 10) return false;
  if (!s.ground) { const r = s.level.under(s.x + s.vx * .3); if (r && s.y + HALF < r.top && r.x + r.w - s.x > 420) return false; if (s.t - (s.since ||= s.t) < p.late) return false; } // 底下有屋頂就先落地
  s.since = 0; return true;
}
