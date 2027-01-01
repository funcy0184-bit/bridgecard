// beat/stage.js — 節奏對決的畫面與動畫導演
//   · 角色用現有的 GPT 動作圖（基礎／拼刀／開牌加購三張），缺圖時退回程式畫的剪影，不會 404 卡死
//   · 站位固定：平常各站在自己的位置，出招才衝出去、打完彈回來（沒有走位系統）
//   · 流暢感：動作逐格＋位移補間、衝刺殘影、刀光、命中定格（hitstop）、白閃、震動、鏡頭衝擊、擊飛拋物線＋翻滾回位、地板倒影
//   · 全部畫在 640×360 的內部畫布（世界座標 320×180，×2），CSS 等比放大
import { CONFIG } from "../config.js";
import { BEATS } from "./rules.js";

export const W = 320, H = 180, FLOOR = 138, K = 2;
const HOME = [112, 208];
const CELL = 50, FR = 48, PIV = [23, 39];
const COLORS = [
  { main: "#D58941", glow: "#ffd58c", ghost: "#ffb45c", text: "#ffcf8a" },
  { main: "#4BB381", glow: "#9ff5c6", ghost: "#59e0a0", text: "#9ff5c6" },
];
const GCOL = { rock: "#ff7a45", scissors: "#5ad1ff", paper: "#8cf07a" };

// ---- 動作表（sheet：base 基礎、clash 拼刀、addon 開牌加購）----
const A = {
  idle:     { s: "base", row: 0, n: 6, fps: 10, loop: true },
  hitstun:  { s: "base", row: 14, n: 4, fps: 20 },
  knock:    { s: "base", row: 15, n: 6, fps: 18, tailLoop: 2 },
  roll:     { s: "base", row: 13, n: 6, fps: 24 },
  ready:    { s: "clash", row: 0, n: 4, fps: 12, loop: true },
  dash:     { s: "clash", row: 2, n: 4, fps: 24 },
  rock:     { s: "clash", row: 3, n: 5, fps: 18, contact: 3 },
  scissors: { s: "clash", row: 4, n: 5, fps: 24, contact: 2 },
  paper:    { s: "clash", row: 5, n: 5, fps: 18, contact: 3 },
  recoil:   { s: "clash", row: 6, n: 4, fps: 20 },
  win_rock:     { s: "clash", row: 7, n: 8, fps: 16, contact: 5, offY: [0, 0, -7, -14, -9, 0, 0, 0] },
  win_scissors: { s: "clash", row: 8, n: 8, fps: 22, contact: 5 },
  win_paper:    { s: "clash", row: 9, n: 8, fps: 16, contact: 5 },
  surprised: { s: "addon", row: 1, n: 4, fps: 12 },
  cheer:     { s: "addon", row: 0, n: 4, fps: 12 },
  victory:   { s: "addon", row: 8, n: 6, fps: 10 },
};
const SHEETS = { base: "fighter_p{n}.png", clash: "fighter_p{n}_clash.png", addon: "fighter_p{n}_v3_addon.png" };
const VFX = {
  smear_rock: ["vfx_smear_rock.png", 64, 64, 4], smear_scissors: ["vfx_smear_scissors.png", 64, 64, 4], smear_paper: ["vfx_smear_paper.png", 64, 64, 4],
  hit: ["vfx_hit_heavy.png", 64, 64, 6], spark: ["vfx_clash_spark.png", 48, 48, 5], dust: ["vfx_dust_dash.png", 48, 32, 5], land: ["vfx_dust_land.png", 48, 24, 5],
  win_rock: ["vfx_win_rock_slam.png", 96, 64, 6], win_scissors: ["vfx_win_scissors_cross.png", 96, 96, 6], win_paper: ["vfx_win_paper_beam.png", 128, 64, 6],
};

// ---- 載圖（失敗就 null，畫面改畫剪影）----
const IMG = {};
function load(file) {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise(res => {
    const im = new Image(); let done = false;
    const end = v => { if (!done) { done = true; IMG[file] = v; res(v); } };
    setTimeout(() => end(null), 6000);
    im.onload = () => end(im); im.onerror = () => { console.warn("[節奏對決] 缺圖，改用程式繪製：" + file); end(null); };
    im.src = new URL(`../../${file}?v=${encodeURIComponent(CONFIG.ASSET_VERSION ?? "")}`, import.meta.url).href;
  });
}
export function preload() {
  const files = [];
  for (const n of [1, 2]) for (const f of Object.values(SHEETS)) files.push(f.replace("{n}", n));
  for (const v of Object.values(VFX)) files.push(v[0]);
  return Promise.all(files.map(load));
}
const sheetOf = (i, s) => IMG[SHEETS[s].replace("{n}", i + 1)];

// 殘影／受擊白閃用的單色版（整張圖染色一次，之後直接貼）
const TINT = {};
function tinted(img, color) {
  const key = img.src + color;
  if (TINT[key]) return TINT[key];
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return (TINT[key] = c);
}

const ease = { out: t => 1 - (1 - t) ** 3, in: t => t * t * t, inOut: t => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), lin: t => t, back: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };
const rnd = (a, b) => a + Math.random() * (b - a);

class Actor {
  constructor(i) {
    this.i = i; this.home = HOME[i]; this.face = i ? -1 : 1;
    this.x = this.home; this.lift = 0; this.rot = 0;
    this.sx = 1; this.sy = 1;                 // 壓扁拉伸（會自己回彈到 1）
    this.anim = A.idle; this.at = 0; this.rate = 1;
    this.tw = null;                           // 位移補間
    this.ghost = 0;                           // >0：拖殘影
    this.ghosts = []; this.gClock = 0;
    this.flash = 0;                           // 受擊白閃
    this.down = false;                        // KO 倒地
  }
  play(name, rate = 1) { this.anim = A[name]; this.at = 0; this.rate = rate; }
  frame() {
    const a = this.anim, f = Math.floor(this.at * a.fps * this.rate);
    if (a.loop) return f % a.n;
    if (a.tailLoop !== undefined && f >= a.n) return a.tailLoop + ((f - a.tailLoop) % (a.n - a.tailLoop));
    return Math.min(a.n - 1, f);
  }
  done() { const a = this.anim; return !a.loop && this.at * a.fps * this.rate >= a.n; }
  move(x, dur, e = "out", arc = 0, spin = 0) { this.tw = { x0: this.x, x1: x, t: 0, dur: Math.max(0.001, dur), e, arc, spin }; }
  update(dt) {
    this.at += dt;
    if (this.tw) {
      const w = this.tw; w.t += dt; const k = Math.min(1, w.t / w.dur), q = ease[w.e](k);
      this.x = w.x0 + (w.x1 - w.x0) * q;
      this.lift = w.arc ? Math.sin(Math.PI * k) * w.arc : 0;
      this.rot = w.spin ? w.spin * Math.sin(Math.PI * k) : 0;
      if (k >= 1) { this.tw = null; this.lift = 0; this.rot = 0; }
    }
    this.sx += (1 - this.sx) * Math.min(1, dt * 16); this.sy += (1 - this.sy) * Math.min(1, dt * 16);
    this.flash = Math.max(0, this.flash - dt);
    this.ghost = Math.max(0, this.ghost - dt);
    for (const g of this.ghosts) g.life -= dt;
    this.ghosts = this.ghosts.filter(g => g.life > 0);
    if (this.ghost > 0) {
      this.gClock -= dt;
      if (this.gClock <= 0) { this.gClock = 1 / 45; this.ghosts.push({ x: this.x, lift: this.lift, anim: this.anim, f: this.frame(), life: 0.16, max: 0.16, rot: this.rot }); }
    }
  }
  squash(sx, sy) { this.sx = sx; this.sy = sy; }
}

export class Stage {
  constructor(canvas, opts = {}) {
    this.cv = canvas; canvas.width = W * K; canvas.height = H * K;
    this.x = canvas.getContext("2d");
    this.layer = document.createElement("canvas"); this.layer.width = W * K; this.layer.height = H * K;
    this.lx = this.layer.getContext("2d");
    this.bg = this.paintBg();
    this.reduce = !!opts.reduceMotion;
    this.onCue = opts.onCue || (() => {});    // 演出中的時間點（命中、落地…）通知外面放音效／震動
    this.reset();
  }
  reset() {
    this.a = [new Actor(0), new Actor(1)];
    this.jobs = []; this.clock = 0;
    this.stop = 0; this.slow = 0;             // hitstop（畫面全停）、慢動作
    this.shake = 0; this.punch = 0; this.px = W / 2; this.py = FLOOR - 20;
    this.white = 0; this.fx = []; this.parts = []; this.rings = [];
    this.badges = null; this.tempo = 0; this.beatGlow = 0;
  }
  // 在「演出時鐘」的 t 秒後做事（hitstop 期間演出時鐘也停，所以定格很乾淨）
  after(t, fn) { this.jobs.push({ t: this.clock + t, fn }); }

  // ---------- 外部事件 ----------
  onBeat(e) {
    this.tempo = e.interval;
    this.beatGlow = 1;
    for (const a of this.a) {
      if (a.down) continue;
      a.squash(1.1, 0.88);
      this.rings.push({ x: a.x, life: 0.3, max: 0.3, c: COLORS[a.i].glow });
      if (e.n === 2) a.play("ready");
      else if (e.n === 0) a.play("idle");
    }
    if (e.n === 0) this.badges = null;
  }
  onRound() { for (const a of this.a) { a.down = false; if (a.anim !== A.ready) a.play("idle"); a.x = a.home; } this.badges = null; }
  onPick() {}

  // 判定：排一整段演出。k＝演出加速倍率（拍子越快演出越緊湊）
  onResolve(r) {
    const k = Math.max(1, 1.25 / Math.max(0.5, r.show - (r.brk ? 0.45 : 0) - (r.ko ? 0.9 : 0))), T = s => s / k;
    this.badges = { picks: r.picks, t: 0, win: r.win, timeout: r.timeout };
    const [p0, p1] = this.a;
    if (r.result === 0) return this.playDraw(r, T, k);
    const w = this.a[r.win], l = this.a[1 - r.win], g = r.picks[r.win];
    const atk = r.brk ? "win_" + g : g, A0 = A[atk];
    const reach = g === "paper" ? 34 : g === "rock" ? 26 : 22;
    const cx = l.home - w.face * reach;
    if (r.timeout[l.i]) l.play("surprised"); else l.play("ready");
    // 1) 衝刺：一瞬間貼上去，拖殘影
    w.play("dash", k); w.ghost = T(0.3); w.squash(1.25, 0.82);
    w.move(cx, T(0.11), "out");
    this.dust(w.home, w.face);
    this.onCue("dash", r);
    // 2) 出招
    this.after(T(0.11), () => { w.play(atk, k); w.ghost = T(0.25); });
    const tc = T(0.11) + A0.contact / (A0.fps * k);
    // 3) 命中：定格、白閃、刀光、火花、鏡頭衝擊
    this.after(tc, () => {
      const hx = (w.x + l.x) / 2 + w.face * 6, hy = FLOOR - 22;
      this.hit(hx, hy, g, r.brk || r.ko, w.face, w.i);
      l.play("hitstun"); l.flash = 0.12; l.squash(0.8, 1.18);
      this.onCue(r.brk ? "break" : "hit", r);
      // 4) 擊飛（定格結束後才動，因為演出時鐘在定格時是停的）
      this.after(0.001, () => {
        const away = -l.face, far = r.ko ? 86 : r.brk ? 62 : 38, up = r.ko ? 52 : r.brk ? 40 : 22;
        l.play("knock", k); l.ghost = T(r.brk || r.ko ? 0.4 : 0.22);
        l.move(l.home + away * far, T(r.ko ? 0.5 : 0.34), "out", up, r.brk || r.ko ? away * 0.5 : 0);
        this.after(T(r.ko ? 0.5 : 0.34), () => {
          this.landDust(l.x); l.squash(1.3, 0.72); this.onCue("land", r); this.shake = Math.max(this.shake, r.ko ? 5 : 2);
          if (r.ko) { l.down = true; return; }
          l.play("roll", k * 1.1); l.move(l.home, T(0.26), "inOut");
          this.after(T(0.27), () => l.play("idle"));
        });
      });
      // 贏家收招彈回原位
      const rest = (A0.n - A0.contact) / (A0.fps * k);
      this.after(rest, () => {
        w.play("dash", k); w.ghost = T(0.14); w.move(w.home, T(0.18), "inOut");
        this.after(T(0.19), () => w.play(r.ko ? "victory" : "idle"));
      });
    });
  }
  playDraw(r, T, k) {
    const [p0, p1] = this.a;
    if (!r.picks[0] && !r.picks[1]) { for (const a of this.a) { a.play("surprised"); a.squash(0.9, 1.1); } this.after(T(0.6), () => { for (const a of this.a) a.play("idle"); }); return; }
    const g = r.picks[0], A0 = A[g], mid = W / 2;
    for (const a of this.a) { a.play("dash", k); a.ghost = T(0.28); a.squash(1.25, 0.82); a.move(mid - a.face * 20, T(0.11), "out"); this.dust(a.home, a.face); }
    this.onCue("dash", r);
    this.after(T(0.11), () => { for (const a of this.a) { a.play(g, k); a.ghost = T(0.2); } });
    this.after(T(0.11) + A0.contact / (A0.fps * k), () => {
      this.clash(mid, FLOOR - 24, g);
      this.onCue("clash", r);
      this.after(0.001, () => {
        for (const a of this.a) {
          a.play("recoil", k); a.squash(0.78, 1.15); a.ghost = T(0.2);
          a.move(a.home, T(0.34), "out", 6); this.dust(a.x, -a.face);
        }
        this.after(T(0.36), () => { for (const a of this.a) a.play("idle"); });
      });
    });
  }

  // ---------- 特效 ----------
  hit(x, y, g, big, face, who) {
    this.stop = this.reduce ? 0.05 : big ? 0.2 : 0.09;
    this.white = big ? 0.9 : 0.5;
    this.shake = big ? 7 : 3.5;
    this.punch = big ? 0.16 : 0.07; this.px = x; this.py = y;
    if (big) this.slow = 0.32;
    const sm = VFX["smear_" + g];
    this.fx.push({ kind: "smear", g, x, y, face, life: 0.2, max: 0.2, big });
    if (sm) this.fx.push({ kind: "sheet", v: sm, x: x - face * 6, y, face, life: 0.16, max: 0.16, s: big ? 1.6 : 1.2 });
    this.fx.push({ kind: "burst", x, y, life: big ? 0.26 : 0.16, max: big ? 0.26 : 0.16, r: big ? 46 : 28, c: GCOL[g] });
    this.fx.push({ kind: "sheet", v: VFX.hit, x, y, face, life: 0.22, max: 0.22, s: big ? 1.5 : 1 });
    if (big) this.fx.push({ kind: "sheet", v: VFX["win_" + g], x: x + face * 10, y: y - 6, face, life: 0.4, max: 0.4, s: 1.2 });
    this.spark(x, y, big ? 26 : 14, face, GCOL[g]);
  }
  clash(x, y, g) {
    this.stop = this.reduce ? 0.04 : 0.08; this.white = 0.45; this.shake = 4; this.punch = 0.08; this.px = x; this.py = y;
    this.fx.push({ kind: "sheet", v: VFX.spark, x, y, face: 1, life: 0.22, max: 0.22, s: 1.6 });
    this.fx.push({ kind: "burst", x, y, life: 0.2, max: 0.2, r: 34, c: "#fff3c4" });
    this.fx.push({ kind: "cross", x, y, life: 0.18, max: 0.18 });
    this.spark(x, y, 18, 1, "#fff3c4"); this.spark(x, y, 18, -1, "#fff3c4");
  }
  spark(x, y, n, face, c) {
    for (let i = 0; i < n; i++) {
      const a = rnd(-1.1, 1.1) + (face > 0 ? 0 : Math.PI), s = rnd(90, 320);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rnd(0.15, 0.38), max: 0.38, c: Math.random() < 0.5 ? "#ffffff" : c, len: rnd(3, 8) });
    }
  }
  dust(x, face) { this.fx.push({ kind: "sheet", v: VFX.dust, x: x - face * 10, y: FLOOR - 8, face, life: 0.25, max: 0.25, s: 1 }); for (let i = 0; i < 6; i++) this.parts.push({ x: x - face * rnd(0, 10), y: FLOOR - 1, vx: -face * rnd(20, 90), vy: -rnd(10, 60), life: rnd(0.2, 0.4), max: 0.4, c: "#9aa4b5", dot: true }); }
  landDust(x) { this.fx.push({ kind: "sheet", v: VFX.land, x, y: FLOOR - 6, face: 1, life: 0.28, max: 0.28, s: 1.2 }); for (let i = 0; i < 10; i++) this.parts.push({ x, y: FLOOR - 1, vx: rnd(-110, 110), vy: -rnd(20, 80), life: rnd(0.2, 0.45), max: 0.45, c: "#aab3c2", dot: true }); }

  // ---------- 每幀 ----------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.white = Math.max(0, this.white - dt * 5);
    this.shake = Math.max(0, this.shake - dt * 30);
    this.punch = Math.max(0, this.punch - dt * 0.9);
    this.beatGlow = Math.max(0, this.beatGlow - dt * 4);
    if (this.badges) this.badges.t += dt;
    if (this.stop > 0) { this.stop -= dt; return; }          // 定格：角色、特效、演出時鐘全停
    let d = dt;
    if (this.slow > 0) { this.slow -= dt; d *= 0.35; }
    this.clock += d;
    const due = this.jobs.filter(j => j.t <= this.clock); this.jobs = this.jobs.filter(j => j.t > this.clock);
    due.forEach(j => j.fn());
    for (const a of this.a) a.update(d);
    for (const f of this.fx) f.life -= d;
    this.fx = this.fx.filter(f => f.life > 0);
    for (const p of this.parts) { p.life -= d; p.x += p.vx * d; p.y += p.vy * d; p.vy += 520 * d; p.vx *= 0.96; if (p.y > FLOOR) { p.y = FLOOR; p.vy *= -0.3; } }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const r of this.rings) r.life -= d;
    this.rings = this.rings.filter(r => r.life > 0);
  }

  draw() {
    const c = this.x, L = this.lx;
    const sh = this.reduce ? 0 : this.shake, ox = sh ? rnd(-sh, sh) : 0, oy = sh ? rnd(-sh, sh) * 0.6 : 0;
    const z = 1 + (this.reduce ? 0 : this.punch);
    const cam = ctx => ctx.setTransform(K * z, 0, 0, K * z, K * ((1 - z) * this.px + ox), K * ((1 - z) * this.py + oy));
    // 角色＋特效畫進一層，拿來做地板倒影
    L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, W * K, H * K); L.imageSmoothingEnabled = false; cam(L);
    for (const r of this.rings) { const k = 1 - r.life / r.max; L.globalAlpha = (1 - k) * 0.6; L.strokeStyle = r.c; L.lineWidth = 1.5; L.beginPath(); L.ellipse(r.x, FLOOR, 8 + k * 20, 2 + k * 4, 0, 0, Math.PI * 2); L.stroke(); }
    L.globalAlpha = 1;
    for (const a of this.a) this.drawShadow(L, a);
    const order = [...this.a].sort((p, q) => (p.anim.s === "clash" && !p.anim.loop ? 1 : 0) - (q.anim.s === "clash" && !q.anim.loop ? 1 : 0));   // 出招的人畫在前面
    for (const a of order) this.drawActor(L, a);
    this.drawFx(L);
    // 合成
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false;
    c.drawImage(this.bg, 0, 0);
    // 地板倒影：上下翻轉、淡淡的、只在地板上
    c.save(); c.beginPath(); c.rect(0, FLOOR * K, W * K, (H - FLOOR) * K); c.clip();
    c.globalAlpha = 0.24; c.setTransform(1, 0, 0, -1, 0, 2 * FLOOR * K + K * 2); c.drawImage(this.layer, 0, 0);
    c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.layer, 0, 0);
    // 節拍脈動（拍子越快越紅）
    if (this.beatGlow > 0 && !this.reduce) {
      const hot = Math.min(1, Math.max(0, (0.62 - this.tempo) / 0.32));
      c.globalAlpha = this.beatGlow * (0.08 + hot * 0.12); c.fillStyle = hot > 0.5 ? "#ff5a3c" : "#7fb6ff"; c.fillRect(0, 0, W * K, H * K); c.globalAlpha = 1;
    }
    if (this.white > 0) { c.globalAlpha = Math.min(1, this.white) * (this.reduce ? 0.3 : 0.75); c.fillStyle = "#fff"; c.fillRect(0, 0, W * K, H * K); c.globalAlpha = 1; }
    if (this.slow > 0 && !this.reduce) { const g = c.createRadialGradient(W, H, H * 0.6, W, H, W * 1.2); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(10,6,20,.55)"); c.fillStyle = g; c.fillRect(0, 0, W * K, H * K); }
  }

  drawShadow(L, a) { L.fillStyle = "rgba(0,0,0,.45)"; const s = Math.max(0.35, 1 - a.lift / 60); L.beginPath(); L.ellipse(a.x, FLOOR + 1, 12 * s, 2.5 * s, 0, 0, Math.PI * 2); L.fill(); }

  sprite(L, i, anim, f, x, lift, face, sx = 1, sy = 1, rot = 0, tint = null, alpha = 1) {
    const img = sheetOf(i, anim.s), offY = anim.offY ? anim.offY[f] || 0 : 0;
    L.save(); L.globalAlpha = alpha; L.translate(Math.round(x), Math.round(FLOOR - lift + offY)); L.rotate(rot); L.scale(face * sx, sy);
    if (img) L.drawImage(tint ? tinted(img, tint) : img, f * CELL + 1, anim.row * CELL + 1, FR, FR, -PIV[0], -PIV[1], FR, FR);
    else { L.fillStyle = tint || COLORS[i].main; L.fillRect(-7, -30, 14, 30); L.fillRect(-5, -38, 10, 8); L.fillRect(4, -24, 10 + (anim.contact ? 8 : 0), 4); }
    L.restore();
  }
  drawActor(L, a) {
    for (const g of a.ghosts) this.sprite(L, a.i, g.anim, g.f, g.x, g.lift, a.face, 1, 1, g.rot, COLORS[a.i].ghost, (g.life / g.max) * 0.5);
    const f = a.frame();
    this.sprite(L, a.i, a.anim, f, a.x, a.lift, a.face, a.sx, a.sy, a.rot);
    if (a.flash > 0) this.sprite(L, a.i, a.anim, f, a.x, a.lift, a.face, a.sx, a.sy, a.rot, "#ffffff", Math.min(1, a.flash * 10));
    // 亮招牌子：判定一瞬間從頭上彈出兩邊出的招
    const b = this.badges;
    if (b && b.t < 0.9) {
      const g = b.picks[a.i], k = Math.min(1, b.t / 0.08), y = FLOOR - 58 - ease.back(k) * 6 - (b.t > 0.6 ? (b.t - 0.6) * 30 : 0);
      L.save(); L.globalAlpha = b.t > 0.6 ? Math.max(0, 1 - (b.t - 0.6) / 0.3) : 1; L.translate(a.home, y); L.scale(0.6 + 0.4 * ease.back(k), 0.6 + 0.4 * ease.back(k));
      const win = b.win === a.i, col = g ? GCOL[g] : "#8592A4";
      L.fillStyle = "#0b0f1c"; L.beginPath(); L.arc(0, 0, 11, 0, Math.PI * 2); L.fill();
      L.lineWidth = win ? 2.5 : 1.5; L.strokeStyle = win ? "#fff3c4" : col; L.stroke();
      L.font = "14px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif"; L.textAlign = "center"; L.textBaseline = "middle";
      L.fillStyle = "#fff"; L.fillText(g ? { rock: "✊", scissors: "✌️", paper: "✋" }[g] : "？", 0, 1);
      L.restore();
    }
  }
  drawFx(L) {
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      if (f.kind === "sheet" && IMG[f.v[0]]) {
        const [file, fw, fh, n] = f.v, i = Math.min(n - 1, Math.floor(k * n));
        L.save(); L.translate(f.x, f.y); L.scale(f.face * f.s, f.s); L.drawImage(IMG[file], i * fw, 0, fw, fh, -fw / 2, -fh / 2, fw, fh); L.restore();
      } else if (f.kind === "smear") this.drawSmear(L, f, k);
      else if (f.kind === "burst") {
        L.save(); L.translate(f.x, f.y); L.globalAlpha = 1 - k; L.strokeStyle = "#fff"; L.lineWidth = 2.5 * (1 - k) + 0.5;
        for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + i * 0.3, r0 = f.r * (0.2 + k * 0.6), r1 = f.r * (0.45 + k * (0.55 + (i % 3) * 0.2)); L.beginPath(); L.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); L.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); L.stroke(); }
        L.globalAlpha = (1 - k) * 0.9; L.fillStyle = f.c; L.beginPath(); L.arc(0, 0, f.r * 0.22 * (1 - k) + 2, 0, Math.PI * 2); L.fill();
        L.restore();
      } else if (f.kind === "cross") {
        L.save(); L.translate(f.x, f.y); L.globalAlpha = 1 - k; L.fillStyle = "#fff";
        for (const r of [0.7, -0.7]) { L.save(); L.rotate(r); L.fillRect(-40 * (0.5 + k), -1.5 * (1 - k) - 0.5, 80 * (0.5 + k), 3 * (1 - k) + 1); L.restore(); }
        L.restore();
      }
    }
    for (const p of this.parts) {
      L.globalAlpha = Math.min(1, p.life / p.max * 1.6); L.fillStyle = p.c; L.strokeStyle = p.c;
      if (p.dot) L.fillRect(p.x - 1, p.y - 1, 2, 2);
      else { const v = Math.hypot(p.vx, p.vy) || 1; L.lineWidth = 1.2; L.beginPath(); L.moveTo(p.x, p.y); L.lineTo(p.x - (p.vx / v) * p.len, p.y - (p.vy / v) * p.len); L.stroke(); }
    }
    L.globalAlpha = 1;
  }
  // 大片白色刀光（像影片那種整片「唰」過去的月牙）：石頭＝由上往下砸的大弧、剪刀＝兩道交叉細刃、布＝往前推的掌風
  drawSmear(L, f, k) {
    const e = ease.out(Math.min(1, k * 1.6)), fade = 1 - Math.max(0, (k - 0.35) / 0.65), R = f.big ? 34 : 26;
    L.save(); L.translate(f.x - f.face * 8, f.y); L.scale(f.face, 1); L.globalAlpha = fade;
    const crescent = (r, a0, a1, th, rot = 0) => {
      L.save(); L.rotate(rot); L.beginPath(); L.arc(0, 0, r, a0, a1); L.arc(th * 0.6, -th * 0.2, r - th, a1, a0, true); L.closePath();
      L.fillStyle = "#ffffff"; L.fill(); L.restore();
    };
    if (f.g === "rock") crescent(R * (0.8 + e * 0.3), -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 1.05 * e, R * 0.42);
    else if (f.g === "scissors") { crescent(R, -0.9, -0.9 + 1.9 * e, R * 0.2, 0.2); crescent(R * 0.92, 0.9 - 1.9 * e, 0.9, R * 0.2, -0.2); }
    else {
      L.fillStyle = "#ffffff";
      for (let i = 0; i < 3; i++) { const x = 4 + e * (14 + i * 9); L.globalAlpha = fade * (1 - i * 0.25); L.beginPath(); L.ellipse(x, 0, 3 + i, 10 + i * 5, 0, -Math.PI / 2, Math.PI / 2); L.lineTo(x - 2, 0); L.closePath(); L.fill(); }
      L.globalAlpha = fade * 0.5; crescent(R * 0.9, -0.8, 0.8, R * 0.25);
    }
    L.restore();
  }

  paintBg() {
    const c = document.createElement("canvas"); c.width = W * K; c.height = H * K;
    const x = c.getContext("2d"); x.scale(K, K);
    const g = x.createLinearGradient(0, 0, 0, FLOOR); g.addColorStop(0, "#101625"); g.addColorStop(1, "#27344c"); x.fillStyle = g; x.fillRect(0, 0, W, FLOOR);
    // 道場牆板
    for (let i = 0; i < 9; i++) { const px = 6 + i * 38; x.fillStyle = i % 2 ? "#1f2a3e" : "#222e44"; x.fillRect(px, 24, 34, FLOOR - 24); x.fillStyle = "#2f3e57"; x.fillRect(px, 24, 34, 2); x.fillStyle = "#151d2d"; x.fillRect(px + 33, 24, 1, FLOOR - 24); }
    x.fillStyle = "#0e1420"; x.fillRect(0, 18, W, 6);
    x.fillStyle = "#796047"; x.fillRect(0, FLOOR - 10, W, 2);
    // 燈籠
    for (const lx of [40, 280]) { x.fillStyle = "#3a1c16"; x.fillRect(lx - 1, 24, 2, 10); x.fillStyle = "#c2452f"; x.fillRect(lx - 6, 34, 12, 14); x.fillStyle = "#ffb070"; x.fillRect(lx - 4, 37, 8, 8); }
    const lg = x.createRadialGradient(W / 2, 40, 10, W / 2, 60, 200); lg.addColorStop(0, "rgba(255,220,160,.16)"); lg.addColorStop(1, "rgba(255,220,160,0)"); x.fillStyle = lg; x.fillRect(0, 0, W, FLOOR);
    // 光亮地板（倒影畫在這上面）
    const fg = x.createLinearGradient(0, FLOOR, 0, H); fg.addColorStop(0, "#2a3247"); fg.addColorStop(1, "#0d111b"); x.fillStyle = fg; x.fillRect(0, FLOOR, W, H - FLOOR);
    x.fillStyle = "#8495A6"; x.fillRect(0, FLOOR, W, 1);
    x.fillStyle = "rgba(255,255,255,.04)"; for (let yy = FLOOR + 6; yy < H; yy += 7) x.fillRect(0, yy, W, 1);
    return c;
  }
}

export { BEATS };
