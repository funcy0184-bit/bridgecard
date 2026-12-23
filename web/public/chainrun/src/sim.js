// 核心：一直往右跑的人＋一條鎖鏈。沒有畫面、沒有聲音，事情發生就丟進 events，畫面和音效自己去拿
import { clamp, approach, sgn } from "./base.js";
import { T, M, HALF } from "./tune.js";
import { Level } from "./level.js";
export class Sim {
  constructor(seed) {
    this.level = new Level(seed); this.level.ensure(4000); this.events = [];
    Object.assign(this, { t: 0, x: 0, y: 600 - HALF, px: 0, py: 600 - HALF, vx: T.run0 * .8, vy: 0, ground: true, on: null, hold: false, state: "", goal: null, touchy: false, hx: 0, hy: 0, len: 0, ang: 0, wall: false, dead: "", combo: 0, bestCombo: 0, perfects: 0, kills: 0, orbs: 0, bank: 0, shield: false, top: 0, tide: -900, airT: 0, prime: false, primeT: 0, stun: 0 });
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
  // 往 (ax,ay) 那個方向射，會碰到什麼。點哪裡就射哪裡；只有整條線都落空時，才往旁邊找一點點
  look(ax, ay) {
    const x = this.x, y = this.y - 20, dx = ax - x, dy = ay - y, a = Math.atan2(dy, dx), L = this.level, fat = this.touchy ? 16 : 0; let h = L.cast(x, y, Math.cos(a), Math.sin(a), T.reach, fat); if (h && (h.k !== "wall" || h.d < T.wall)) return h;
    if (Math.sin(a) < -.1) for (const da of this.touchy ? [.07, -.07, .15, -.15, .24, -.24] : [.05, -.05, .11, -.11]) { const q = L.cast(x, y, Math.cos(a + da), Math.sin(a + da), T.reach); if (q && q.k === "beam") return q; }
    return h || { x: x + Math.cos(a) * 520, y: y + Math.sin(a) * 520, d: 520, k: "none" };
  }
  press(ax, ay) {
    if (this.dead) return; const q = this.look(ax, ay); if (q.k === "roof" && this.ground) { this.vy = -T.hop; this.ground = false; this.emit("hop"); return; } // 腳下勾不住：點地板就是跳一下
    this.state = "shoot"; this.goal = q; this.hx = this.x; this.hy = this.y - 20; this.emit("shoot");
  }
  // 鎖鏈頭到了
  arrive() {
    const q = this.goal, o = q.o; this.hx = q.x; this.hy = q.y;
    if (q.k === "beam") return this.attach();
    if (q.k === "wall" && q.d < T.wall) { this.state = "zip"; this.zipT = .7; this.wallR = o; this.emit("hook", { x: q.x, y: q.y }); return; }
    if (q.k === "foe" && !o.hit) { const d = Math.hypot(o.x - this.x, o.top - 50 - this.y) || 1, big = !!(o.heavy || o.big); if (o.heavy) { o.heavy = false; o.big = true; this.emit("clang", { x: q.x, y: q.y, foe: true }); } else { o.hit = true; this.kills++; this.vx = Math.min(T.maxV, this.vx + 60); this.emit("kick", { f: o, x: o.x, y: o.top - 50, vx: -(o.x - this.x) / d * 640 + this.vx * .5, vy: -620, big, yank: true }); } } // 射中敵人：扯過來；重型先扯掉盔甲
    else if (q.k === "barrel" && !o.hit) this.blow(o); else this.emit(q.k === "none" ? "miss" : "clang", { x: q.x, y: q.y });
    this.state = "back"; this.backT = .14;
  }
  blow(b) {
    b.hit = b.gone = true; const near = Math.hypot(b.x - this.x, b.top - this.y) < 190; if (near) { this.vy = -820; this.vx = Math.min(T.maxV, this.vx + 260); this.ground = false; } this.emit("boom", { x: b.x, y: b.top - 26 });
    for (const f of this.level.foes) if (!f.hit && Math.abs(f.x - b.x) < 230 && Math.abs(f.top - b.top) < 120) { f.hit = true; this.kills++; this.emit("kick", { f, x: f.x, y: f.top - 50, vx: (f.x < b.x ? -1 : 1) * 620 + 160, vy: -640, big: !!(f.heavy || f.big) }); }
  }
  release() {
    if (this.state === "swing") {
      if (this.taut && this.tv > 0) { this.vx = Math.cos(this.ang) * this.tv; this.vy = -Math.sin(this.ang) * this.tv; } // 只留下盪出來的速度，收鏈往上拉的力道不算
      const a = this.ang, fwd = this.tv > 260, good = this.prime, up = Math.atan2(-this.vy, this.vx), s0 = this.speed; this.state = "back"; this.backT = .14;
      if (good) { const s = this.speed, k = Math.min(T.maxV, Math.max(s * T.perfectK + T.perfectV, this.runV * T.perfectMin)) / s; const e = Math.min(up, T.flat); this.vx = Math.cos(e) * s * k; this.vy = -Math.sin(e) * s * k; /* 飛得又平又遠 */ this.combo++; this.perfects++; this.bestCombo = Math.max(this.bestCombo, this.combo); this.emit("perfect", { n: this.combo }); }
      else { this.combo = 0; if (fwd && up > T.steep) { this.vx = Math.cos(T.steep) * s0; this.vy = -Math.sin(T.steep) * s0; } else if (a < T.perfect[0]) { this.vx *= T.early; this.vy *= T.early; } this.emit("let", { early: a <= T.perfect[0] }); } // 太晚放：角度壓回來，還是往前飛
    } else if (this.state === "zip") { this.state = "back"; this.backT = .14; } else if (this.state === "shoot" && this.goal.k === "beam") { this.state = "back"; this.backT = .14; if (this.ground) { this.vy = -T.hop * .8; this.ground = false; this.emit("hop"); } } // 點太快、還沒勾到：當成跳一下
  }
  step(h, hold, ax = this.x + 260, ay = this.y - 280) {
    if (this.dead) return; this.t += h; this.px = this.x; this.py = this.y;
    if (hold !== this.hold) { this.hold = hold; hold ? this.press(ax, ay) : this.release(); }
    if (this.state === "back" && (this.backT -= h) <= 0) this.state = "";
    if (this.state === "shoot") { const q = this.goal, dx = q.x - this.hx, dy = q.y - this.hy, d = Math.hypot(dx, dy), s = T.hookV * h; if (d <= s) this.arrive(); else { this.hx += dx / d * s; this.hy += dy / d * s; } }
    this.vy += T.gravity * h;
    if (this.state === "swing") this.swing(h); else if (this.state === "zip") this.zip(h);
    else if (this.ground) { const v = this.runV; this.vx = this.vx < v ? approach(this.vx, v, T.accel * h) : v + (this.vx - v) * Math.pow(1 - T.coast, h); }
    else if (!this.wall && this.vx < this.runV * .55) this.vx = approach(this.vx, this.runV * .55, 500 * h); // 在空中也不會完全停住
    this.x += this.vx * h; this.y += this.vy * h; this.collide(h); this.judge(h); this.touch();
    if (this.climb > 0) this.climb -= h; this.top = Math.max(this.top, this.vx); this.airT = this.ground ? 0 : this.airT + h;
    // 後面追上來的黑潮：最多落後一個畫面多一點
    if (this.t > 3) this.tide += this.runV * .7 * h; this.tide = Math.max(this.tide, this.x - 1250);
    if (this.y > this.fallY()) this.fall(); else if (this.tide > this.x - 10) this.die("tide");
    this.level.ensure(this.x + 4200); if ((this.tick = (this.tick || 0) + 1) % 60 === 0) this.level.prune(this.x - 1800);
  }
  fallY() { return 1180; }
  attach() {
    const q = this.goal, dx = this.x - q.x, dy = this.y - q.y; this.state = "swing"; this.hx = q.x; this.hy = q.y; this.len = Math.max(T.short, Math.hypot(dx, dy)); this.wall = false; // 太靠近就自動放長，不然會像陀螺一樣甩過頭
    // 繩子收到多短：最低點要離底下的屋頂有一段距離，腳才不會拖地
    let clear = 1e9; for (const r of this.level.roofs) if (r.x < q.x + 260 && r.x + r.w > q.x - 200) clear = Math.min(clear, r.top - HALF - 34 - q.y);
    this.want = clamp(Math.min(Math.max(this.len * .8, T.short), clear), 140, 330); this.tv = 0; this.pull = 0; this.emit("hook", { x: q.x, y: q.y });
  }
  swing(h) {
    const ex = this.x + this.vx * h - this.hx, ey = this.y + this.vy * h - this.hy, d = Math.hypot(ex, ey) || 1, nx = ex / d, ny = ey / d; this.ang = Math.atan2(nx, ny);
    if (this.len > this.want) this.len = Math.max(this.want, this.len - Math.max(T.reel, (this.len - this.want) * 2.4) * h);
    let t = this.vx * ny - this.vy * nx; t -= this.pull * t / d * h * (1 - T.wind); this.tv = t; this.taut = d > this.len; // 收鏈時會像溜冰收手一樣越轉越快，wind＝留幾成
    if (!this.taut) { this.pull = 0; return; }
    // 繩子拉直：往外衝的力道轉成繞圈，慣性不會被吃掉
    const out = Math.max(0, this.vx * nx + this.vy * ny), turn = t * t * h / d, jerk = Math.max(0, out - (turn + Math.max(0, ny) * T.gravity * h) * 1.3), dir = jerk > 60 && Math.abs(t) < 80 ? 1 : sgn(t);
    t = dir * Math.sqrt(t * t + turn * turn + jerk * jerk * T.keep); if (t > 0) t += T.pump * h; t = clamp(t, -T.maxV, T.maxV); this.tv = t;
    const pull = this.pull = Math.max(Math.min((d - this.len) * 14, 620), -(this.vx * nx + this.vy * ny)); /* 本來就往勾點靠近的速度要留著，不然一勾住就煞車 */ this.vx = ny * t - nx * pull; this.vy = -nx * t - ny * pull;
  }
  // 勾到牆：把自己拉過去，到了就翻上屋頂。快掉下去時的救命招
  zip(h) {
    const r = this.wallR, dx = r.x - 4 - this.x, dy = Math.max(r.top - 30, this.hy) - this.y, d = Math.hypot(dx, dy) || 1, v = 980; this.vx = dx / d * v; this.vy = dy / d * v;
    if ((this.zipT -= h) <= 0 || dx < 26) { this.state = "back"; this.backT = .1; this.vx = Math.max(this.vx * .5, 240); this.vy = -clamp(Math.sqrt(2 * T.gravity * Math.max(40, this.y + HALF - r.top + 70)), 420, 1150); this.climb = .5; this.emit("vault"); }
  }
  collide(h) {
    const was = this.ground, vy = this.vy; this.ground = false; this.wall = false; this.on = null; const foot = this.y + HALF, pf = this.py + HALF;
    for (const r of this.level.roofs) {
      if (this.x + 14 < r.x || this.x - 10 > r.x + r.w || foot < r.top) continue;
      if (pf <= r.top + 6 || foot - r.top < 60 && this.x > r.x - 14 && this.vy > -900 && this.px + 14 <= r.x + 30) { // 踩上去；差一點點就翻上去
        const vault = pf > r.top + 6; this.y = r.top - HALF; this.on = r;
        if (this.vy >= 0 || vault) { this.vy = 0; this.ground = true; if (vault) { this.vx = Math.max(this.vx * .9, this.runV * .7); this.emit("vault"); } else if (!was && vy > 200) this.emit("land", { v: vy }); }
      } else if (this.px + 14 <= r.x + 8) { this.x = r.x - 14; if (this.vx > 260 && !(this.climb > 0)) this.emit("bonk", { v: this.vx }); this.climb > 0 ? this.vx = 240 : this.vx = Math.min(0, this.vx); this.wall = true; if (this.state !== "swing" && !(this.climb > 0)) this.vy = Math.min(this.vy, 300); }
    }
  }
  touch() {
    const L = this.level;
    for (const o of L.orbs) if (!o.got && Math.abs(o.x - this.x) < 62 && Math.abs(o.y - this.y) < 66) { o.got = o.gone = true; this.orbs++; if (!this.shield && ++this.bank >= T.save) { this.bank = 0; this.shield = true; this.emit("shield"); } this.emit("orb", { x: o.x, y: o.y }); }
    for (const f of L.foes) if (!f.hit && Math.abs(f.x - this.x) < (f.heavy ? 52 : 40) && Math.abs(f.top - HALF - this.y) < (f.heavy ? 104 : 78)) {
      if (f.heavy && this.speed < 760) { if (this.stun > this.t) continue; this.stun = this.t + .3; this.vx = -60; this.vy = Math.min(this.vy, -240); this.ground = false; this.state = ""; this.combo = 0; this.emit("block", { x: f.x, y: f.top - 60 }); f.heavy = false; f.big = true; continue; } // 太慢撞不動重型，會被擋一下；他也站不穩了，第二次就撞得倒
      f.hit = true; this.kills++; const v = this.speed; if (f.heavy) this.vx *= .9; this.emit("kick", { f, x: f.x, y: f.top - 50, vx: Math.max(420, this.vx * 1.15), vy: -260 - v * .28, big: !!(f.heavy || f.big) });
    }
    for (const b of L.barrels) if (!b.hit && Math.abs(b.x - this.x) < 44 && Math.abs(b.top - HALF - this.y) < 70) this.blow(b);
  }
  fall() {
    if (!this.shield) return this.die("fall"); // 有魂火護身：彈回空中，再給一次機會
    this.shield = false; const n = this.level.roofs.find(r => r.x + r.w > this.x + 40) || this.level.roofs.at(-1); this.state = ""; this.combo = 0;
    this.x = Math.max(this.x, n.x - 60); this.px = this.x; this.y = this.py = n.top - 80; this.vy = -900; this.vx = this.runV; this.ground = false; this.emit("saved");
  }
  die(why) { this.dead = why; this.state = ""; this.emit("die", { why }); }
}
// 往哪裡射最順：前上方有鋼樑的地方
export function aimFor(s) {
  const lead = clamp(s.vx * .42, 210, 420); for (const k of [1, .8, 1.2, .6, 1.45, .4, 1.8, .2, 2.2, .05]) { const x = s.x + lead * k, b = s.level.beams.find(b => x > b.x + 6 && x < b.x + b.w - 6); if (b && b.y < s.y - 70 && Math.hypot(x - s.x, b.y - s.y) < T.reach - 40) return { x, y: b.y }; } return null;
}
// 自動駕駛：標題畫面的示範，也拿來確認每一關都過得去。plan：放手角度、按下的遲疑、瞄歪多少
export function pilot(s, plan) {
  const p = s.plan ||= plan();
  if (s.state === "swing") { const go = s.tv > 0 ? s.ang > p.release : s.ang > .2 && s.tv < -40; if (go) { s.plan = null; return false; } return true; }
  if (s.state === "shoot" || s.state === "zip") return true; if (s.hold) return false; // 要先放開才能再按
  const q = aimFor(s); if (!q) return false; const want = s.wall || (s.ground ? s.on && s.on.x + s.on.w - s.x < 150 - p.late * s.vx : s.vy > -120); if (!want) return false;
  if (!s.ground && !s.wall) { const r = s.level.under(s.x + s.vx * .3); if (r && s.y + HALF < r.top && r.x + r.w - s.x > 420) return false; if (s.t - (s.since ||= s.t) < p.late) return false; } // 底下有屋頂就先落地
  s.since = 0; const e = p.off || 0; s.bot = { x: q.x + e * 200, y: q.y }; return true;
}
export const drive = (s, h, plan) => { const go = pilot(s, plan); s.step(h, go, s.bot?.x, s.bot?.y); };
