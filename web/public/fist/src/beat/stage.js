// beat/stage.js — 節奏對決的畫面與動畫導演
//   · 角色用現有的 GPT 動作圖（基礎／拼刀／開牌加購三張＋訓練場木樁），缺圖時退回程式畫的剪影，不會 404 卡死
//   · 站位固定：平常各站在自己的位置，出招才衝出去、打完彈回來（沒有走位系統）
//   · 流暢感：動作逐格＋位移補間、衝刺殘影、命中定格（hitstop）、白閃、震動、鏡頭衝擊、擊飛拋物線＋翻滾回位、地板倒影
//   · 2027-01 特效升級：內部畫布 ×3（960×540），刀光／震波／掌風／地裂都用高解析發光線條畫（不是像素圖），
//     加上黑白衝擊幀、速度線、電影暗場、大字印章、燈籠閃爍與飄火星。像素角色＋高解析光效＝比較「炸」
//   · 武器各有招牌演出：✌️ 刀＝多段斬「嘎嘎亂殺」；✊ 錘＝砸地震波＋地裂＋碎石；✋ 掌＝掌風螺旋＋氣爆
//   · ⚔️ 拼刀（同招對碰兩次）：兩人鎖刀 → 雙方先輸入五招 →「決！」黑白閃 → 五刀照順序一口氣演，最後贏的人亂舞收尾＋招式名字卡
//   · 2027-01 第二輪：拳頭煙塵（一團團翻滾的煙）、斬擊「畫面割裂」（整個畫面沿刀痕錯開再合起來）、
//     鏡頭歪斜、BREAK 慢動作特寫、各武器專屬大招動作（錘＝跳起砸地、刀＝居合穿身、掌＝推飛滑地）、小招也有狀聲字
//   · 2027-01 第三輪「演出分三檔」：開場拍子慢、演出時間長＝完整對打（對手先出手被格擋 → 連打 → 抓起來摔／挑空連斬／抓領口甩飛）；
//     拍子變快後縮成「格一下＋出招」，最快時回到一衝一擊。檔位只看這回合有幾秒可演，規則不變
//   · 2027-01 第四輪「華麗演出」（和風劍戟動畫的感覺，招式名與造型全部原創）：
//     流動光帶（刀＝水色月牙、錘＝火焰漩渦、掌＝青嵐氣旋，底下墊一層墨色筆觸）、大招／拼刀收尾的招式名字卡＋電影黑邊、收招亮相
import { CONFIG } from "../config.js";
import { BEATS } from "./rules.js";

export const W = 320, H = 180, FLOOR = 138, K = 3;
const HOME = [112, 208], MID = W / 2;
const CELL = 50, FR = 48, PIV = [23, 39];
const COLORS = [
  { main: "#D58941", glow: "#ffd58c", ghost: "#ffb45c", text: "#ffcf8a" },
  { main: "#4BB381", glow: "#9ff5c6", ghost: "#59e0a0", text: "#9ff5c6" },
];
const GCOL = { rock: "#ff7a45", scissors: "#5ad1ff", paper: "#8cf07a" };
const GLOW = { rock: "#ffb347", scissors: "#8fe9ff", paper: "#b6ff9a" };
const STAMP = { rock: "碎", scissors: "斬", paper: "破" };
// 光帶配色：外圈、內芯
const RIB = { scissors: ["#48c6ff", "#eafcff"], rock: ["#ff6a2a", "#ffe0a0"], paper: ["#5ee08a", "#efffe8"] };
const SFXW = { rock: ["咚！", "砰！"], scissors: ["唰！", "鏘！"], paper: ["轟！", "呼！"] };

// ---- 動作表（sheet：base 基礎、clash 拼刀、addon 開牌加購、dummy 木樁）----
const A = {
  idle:     { s: "base", row: 0, n: 6, fps: 10, loop: true },
  hitstun:  { s: "base", row: 14, n: 4, fps: 20 },
  knock:    { s: "base", row: 15, n: 6, fps: 18, tailLoop: 2 },
  roll:     { s: "base", row: 13, n: 6, fps: 24 },
  ready:    { s: "clash", row: 0, n: 4, fps: 12, loop: true },
  draw:     { s: "clash", row: 1, n: 6, fps: 16 },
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
// 木樁（dummy_sheet.png 500×200、4 列）：所有動作對應到這 4 列
const D = {
  idle:   { s: "dummy", row: 0, n: 4, fps: 7, loop: true },
  hit:    { s: "dummy", row: 1, n: 5, fps: 16 },
  attack: { s: "dummy", row: 2, n: 5, fps: 17, contact: 2 },
  ko:     { s: "dummy", row: 3, n: 6, fps: 13 },
};
const DMAP = { idle: "idle", ready: "idle", draw: "idle", surprised: "idle", cheer: "idle", victory: "idle", recoil: "hit", hitstun: "hit", knock: "hit", roll: "idle", dash: "idle" };
const SHEETS = { base: "fighter_p{n}.png", clash: "fighter_p{n}_clash.png", addon: "fighter_p{n}_v3_addon.png" };
const DUMMY_FILE = "dummy_sheet.png";
const VFX = {
  smear_rock: ["vfx_smear_rock.png", 64, 64, 4], smear_scissors: ["vfx_smear_scissors.png", 64, 64, 4], smear_paper: ["vfx_smear_paper.png", 64, 64, 4],
  hit: ["vfx_hit_heavy.png", 64, 64, 6], spark: ["vfx_clash_spark.png", 48, 48, 5], dust: ["vfx_dust_dash.png", 48, 32, 5], land: ["vfx_dust_land.png", 48, 24, 5],
  win_rock: ["vfx_win_rock_slam.png", 96, 64, 6], win_scissors: ["vfx_win_scissors_cross.png", 96, 96, 6], win_paper: ["vfx_win_paper_beam.png", 128, 64, 6],
  pillar: ["vfx_ko_pillar.png", 64, 270, 6],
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
  if (CONFIG.ART_PACKS?.dummy) files.push(DUMMY_FILE);
  return Promise.all(files.map(load));
}
const sheetOf = (i, s) => s === "dummy" ? IMG[DUMMY_FILE] : IMG[SHEETS[s].replace("{n}", i + 1)];

// 殘影／受擊白閃／衝擊幀用的單色版（整張圖染色一次，之後直接貼）
const TINT = {};
function tinted(img, color) {
  const key = img.src + color;
  if (TINT[key]) return TINT[key];
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return (TINT[key] = c);
}

// 光帶上第 u（0~1）的點；off＝沿法線偏移
function ribbonPt(f, u, off) {
  if (f.shape === "wave") {
    const x = f.x + (f.x1 - f.x) * u, y = f.y + (f.y1 - f.y) * u + Math.sin(u * Math.PI * 2 * f.freq + f.ph) * f.amp;
    return [x, y - off];
  }
  const a = f.a0 + (f.a1 - f.a0) * u, r = f.r * (1 + Math.sin(u * 9 + f.ph) * f.wob) + off;
  return [f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * f.flat];
}
// 光帶外形：頭先甩出去、尾巴追上去，兩端尖、中間粗
function ribbonPath(L, f, k, ws, shift) {
  const head = Math.min(1, k / 0.35), tail = Math.max(0, (k - 0.25) / 0.75);
  const u0 = ease.out(tail), u1 = ease.out(head); L.beginPath();
  if (u1 - u0 < 0.01) return;
  const N = 22, top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const u = u0 + (u1 - u0) * (i / N), taper = Math.sin(Math.PI * (i / N)) ** 0.7, w = f.w * ws * taper * (1 - k * 0.4);
    top.push(ribbonPt(f, u, w + shift)); bot.push(ribbonPt(f, u, -w * 0.55 + shift));
  }
  L.moveTo(top[0][0], top[0][1]); for (const p of top) L.lineTo(p[0], p[1]);
  for (let i = bot.length - 1; i >= 0; i--) L.lineTo(bot[i][0], bot[i][1]);
  L.closePath();
}
const rndSeed = i => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
const ease = { out: t => 1 - (1 - t) ** 3, in: t => t * t * t, inOut: t => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), lin: t => t, back: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };
const rnd = (a, b) => a + Math.random() * (b - a);

class Actor {
  constructor(i, dummy = false) {
    this.i = i; this.home = HOME[i]; this.face = i ? -1 : 1; this.dummy = dummy;
    this.x = this.home; this.lift = 0; this.rot = 0;
    this.sx = 1; this.sy = 1;                 // 壓扁拉伸（會自己回彈到 1）
    this.anim = this.animOf("idle"); this.at = 0; this.rate = 1;
    this.tw = null;                           // 位移補間
    this.ghost = 0;                           // >0：拖殘影
    this.ghosts = []; this.gClock = 0;
    this.flash = 0;                           // 受擊白閃
    this.down = false;                        // KO 倒地
    this.aura = 0;                            // 拼刀／連勝時身上的光
    this.held = null;                         // 被抓住：{ by, dx, lift }，每幀黏在抓人的人手上
  }
  // 木樁沒有那麼多動作：出招一律用「木樁出拳」那列、挨打一律用「晃」
  animOf(name) {
    if (!this.dummy) return A[name];
    if (D[name]) return D[name];
    return D[DMAP[name] ?? "attack"];
  }
  is(name) { return this.anim === this.animOf(name); }
  play(name, rate = 1) { this.anim = this.animOf(name); this.at = 0; this.rate = rate; }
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
    this.ink = null;                          // 衝擊幀用（需要時才建）
    this.bg = this.paintBg();
    this.reduce = !!opts.reduceMotion;
    this.dummy = !!opts.dummy;                // 訓練場：右邊是木樁
    this.onCue = opts.onCue || (() => {});    // 演出中的時間點（命中、落地…）通知外面放音效／震動
    this.embers = Array.from({ length: 26 }, () => this.ember(true));
    this.reset();
  }
  setDummy(on) { this.dummy = !!on; this.reset(); }
  reset() {
    this.a = [new Actor(0), new Actor(1, this.dummy)];
    this.jobs = []; this.clock = 0;
    this.stop = 0; this.slow = 0;             // hitstop（畫面全停）、慢動作
    this.shake = 0; this.punch = 0; this.px = W / 2; this.py = FLOOR - 20;
    this.zoom = 0; this.zoomTo = 0;           // 拼刀時鏡頭慢慢推近
    this.white = 0; this.impact = 0; this.dim = 0; this.dimTo = 0; this.speed = 0;
    this.fx = []; this.glow = []; this.parts = []; this.rings = []; this.stamps = []; this.cracks = [];
    this.badges = null; this.tempo = 0; this.beatGlow = 0;
    this.tell = null;                         // 訓練場：木樁先亮招
    this.smoke = [];                          // 煙塵團
    this.split = null;                        // 畫面割裂 { ang, x, y, life, max, d }
    this.tilt = 0;                            // 鏡頭歪斜（弧度，會自己回正）
    this.cutUI = null;                        // 拼刀：五刀計分
    this.tweens = [];                         // 連續變化（抓起來慢慢舉高…）
    this.cutin = null;                        // 招式名字卡
    this.mono = null;                         // 黑白閃
    this.bars = 0; this.barsTo = 0;           // 電影黑邊
  }
  // dur 秒內每幀呼叫 fn(0→1)（跟演出時鐘走，定格時也停）
  tween(dur, fn) { this.tweens.push({ t0: this.clock, dur: Math.max(0.001, dur), fn }); fn(0); }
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
  onRound() {
    this.tweens = [];
    for (const a of this.a) { a.down = false; a.held = null; a.lift = 0; a.rot = 0; if (!a.is("ready")) a.play("idle"); a.x = a.home; a.tw = null; if (a.aura < 1) a.aura = 0; }
    this.badges = null; this.cutUI = null; this.dimTo = 0; this.zoomTo = 0;
  }
  onPick() {}

  // 判定：排一整段演出。先看這回合有幾秒可演，選演出檔位：
  //   long（開場慢拍）＝完整對打；mid＝對手先出手被格一下再出招；short（拍子很快）＝一衝一擊
  //   k＝在檔位內再加速的倍率，保證一定在 show 秒內演完
  onResolve(r) {
    this.tell = null;
    if (r.clash) return this.clashFinish(r);
    for (const a of this.a) { a.aura = 0; a.held = null; }
    const base = Math.max(0.5, r.show - (r.brk ? 0.45 : 0) - (r.ko ? 0.9 : 0));
    this.badges = { picks: r.picks, t: 0, win: r.win, timeout: r.timeout };
    const anyDummy = this.a[0].dummy || this.a[1].dummy;
    const tier = this.reduce ? "short" : base >= 2.0 && !anyDummy ? "long" : base >= 1.45 ? "mid" : "short";
    const L = { long: 2.35, mid: 1.75, short: 1.25 }[tier];
    const k = Math.max(1, L / base), T = s => s / k;
    this.tier = tier;
    if (r.result === 0) return this.playDraw(r, T, k, tier);
    const w = this.a[r.win], l = this.a[1 - r.win], g = r.picks[r.win];
    const big = r.brk || r.ko;
    if (r.timeout[l.i]) l.play("surprised"); else l.play("ready");
    if (big) { this.dimTo = 0.45; this.after(T(tier === "long" ? 2.0 : tier === "mid" ? 1.3 : 0.9), () => { this.dimTo = 0; }); }
    if (tier === "long") return this.brawl(r, w, l, g, k, T, big);
    let t0 = 0;
    if (tier === "mid") t0 = this.exchange(r, w, l, g, k, T);
    this.after(t0, () => this.rush(r, w, l, g, k, T, big));
  }
  // 一衝一擊（原本的演出）：衝刺 → 出招 → 命中 → 擊飛 → 收招
  rush(r, w, l, g, k, T, big) {
    const atk = r.brk ? "win_" + g : g, A0 = w.animOf(atk);
    const reach = g === "paper" ? 34 : g === "rock" ? 26 : 22;
    const cx = l.home - w.face * reach;
    w.play("dash", k); w.ghost = T(0.3); w.squash(1.25, 0.82);
    if (big && g === "rock" && !w.dummy) w.move(cx, T(0.11), "out", 26);
    else if (big && g === "scissors" && !w.dummy) { w.move(l.home + w.face * 16, T(0.09), "in"); w.ghost = T(0.45); }
    else w.move(cx, T(0.11), "out");
    this.dust(w.x, w.face);
    this.onCue("dash", r);
    if (big) this.speed = 0.5;
    this.after(T(0.11), () => { w.play(atk, k); w.ghost = T(0.25); });
    const tc = T(0.11) + A0.contact / (A0.fps * k);
    this.after(tc, () => this.finish(r, w, l, g, k, T, big, (w.x + l.x) / 2 + w.face * 6, FLOOR - 22, A0));
  }
  // 決定性的一擊：定格、白閃、武器招牌特效、擊飛、贏家收招回位
  finish(r, w, l, g, k, T, big, hx, hy, A0, kopt = {}) {
    l.held = null;
    const extra = this.hit(hx, hy, g, big, w.face, w.i, l, r);
    l.play("hitstun"); l.flash = 0.12; l.squash(0.8, 1.18);
    this.onCue(r.brk ? "break" : "hit", r);
    this.after(0.001 + extra, () => this.knock(l, r, k, T, kopt.far, kopt));
    const rest = Math.max(extra, A0 ? (A0.n - A0.contact) / (A0.fps * k) : T(0.2));
    this.after(rest + (kopt.hold ?? 0), () => {
      w.play("dash", k); w.ghost = T(0.14); w.move(w.home, T(0.18), "inOut"); w.lift = 0;
      this.after(T(0.19), () => w.play(r.ko ? "victory" : "idle"));
    });
  }
  // 小動作：拉近距離（不拖殘影的小碎步）
  step(a, x, d) { a.play("dash", 1.2); a.move(x, d, "out"); this.puff(a.x, FLOOR - 2, 2, 12, 4, [150, 150, 160], 6); }
  // 對打中的輕擊：不扣血，只有小火花、小震、小定格
  jab(w, l, g, word) {
    const hx = (w.x + l.x) / 2 + w.face * 4, hy = FLOOR - 24 - l.lift;
    this.stop = Math.max(this.stop, 0.035); this.shake = Math.max(this.shake, 2); this.white = Math.max(this.white, 0.15); this.punch = 0.03; this.px = hx; this.py = hy;
    this.spark(hx, hy, 8, w.face, GCOL[g]);
    this.glow.push({ kind: "burst", x: hx, y: hy, life: 0.12, max: 0.12, r: 16, c: GCOL[g] });
    if (g === "rock") this.puff(hx, hy + 4, 3, 16, 5, [190, 180, 170], 14);
    if (g === "paper") this.shock(hx, hy, 22, GLOW.paper, 0.2, 1);
    if (g === "scissors") this.slash(hx, hy, rnd(-1.2, 1.2), rnd(40, 60), GLOW.scissors, 2.2);
    this.flow(hx, hy, g, w.face, false);
    if (!l.held) { l.play("hitstun", 1.4); l.move(l.x - l.face * 4, 0.06, "out"); }
    l.flash = 0.07; l.squash(0.86, 1.1);
    if (word) this.stamp(word, GLOW[g], 0.4, 14, hx + w.face * 16, hy - 18);
    this.onCue("jab");
  }
  // 格擋：對手先出手，被贏家擋掉／撥開（兩人中間爆一下火花）
  block(w, l, lp, word = "擋！") {
    const mx = (w.x + l.x) / 2;
    l.play(lp, 1.6); l.ghost = 0.12; l.move(l.x + l.face * 6, 0.06, "out");
    this.after(0.08, () => {
      w.play("recoil", 1.6); w.squash(0.85, 1.12);
      this.clashFx(mx, FLOOR - 24, lp, false, true);
      this.stamp(word, "#dfe8ff", 0.4, 14, mx, FLOOR - 52);
      this.onCue("block");
      this.after(0.1, () => { l.play("recoil", 1.4); l.move(l.x - l.face * 8, 0.12, "out"); });
    });
  }
  // mid 檔：拉近 → 對手先出手被格掉（沒出招的那個就是傻站著被拉近）→ 回傳幾秒後接一衝一擊
  exchange(r, w, l, g, k, T) {
    const lp = r.picks[l.i];
    this.step(w, l.home - w.face * 40, T(0.12)); this.onCue("dash", r);
    if (!lp) { this.after(T(0.14), () => { l.play("surprised", 1.4); l.squash(0.9, 1.1); }); return T(0.32); }
    this.after(T(0.12), () => this.block(w, l, lp));
    return T(0.5);
  }
  // long 檔：完整對打，各武器不同招式（大約 1.2～1.4 秒後接決定性一擊）
  brawl(r, w, l, g, k, T, big) {
    const lp = r.picks[l.i], away = -l.face, F = w.face;
    const at = (t, fn) => this.after(T(t), fn);
    this.step(w, l.home - F * 30, T(0.13)); this.dust(w.home, F); this.onCue("dash", r);
    if (lp) at(0.02, () => this.step(l, l.home - l.face * 6, T(0.1)));
    // ① 對手先出手，被擋掉；沒出招＝被嚇到傻站
    if (lp) at(0.15, () => this.block(w, l, lp, g === "scissors" ? "鏘！" : "擋！"));
    else at(0.15, () => { l.play("surprised", 1.3); l.squash(0.9, 1.1); this.stamp("？！", "#fff", 0.5, 16, l.x, FLOOR - 56); });
    if (g === "rock") {
      // ✊ 錘：左右兩拳 → 一把抓起來舉過頭 → 往地上砸（煙塵爆開）
      at(0.44, () => { w.play("rock", 2); this.after(T(0.06), () => this.jab(w, l, "rock", "咚！")); });
      at(0.64, () => { w.play("rock", 2.2); this.after(T(0.06), () => this.jab(w, l, "rock", "砰！")); });
      at(0.86, () => {
        w.play("draw", 1.1); w.move(l.x - F * 15, T(0.06), "out");
        this.after(T(0.06), () => {
          l.held = { by: w, dx: 15, lift: 0, rot: 0 }; l.play("knock", 1.2); l.ghost = T(0.3);
          this.stamp("抓！", "#ffd58c", 0.5, 18, l.x, FLOOR - 60); this.onCue("grab");
          this.tween(T(0.28), q => { if (l.held) { l.held.lift = ease.out(q) * 36; l.held.dx = 15 - q * 9; l.held.rot = -away * 0.9 * q; } });
          w.squash(0.9, 1.15);
        });
      });
      at(1.24, () => {
        w.play(big ? "win_rock" : "rock", 1.8); w.squash(1.2, 0.8);
        this.tween(T(0.08), q => { if (l.held) { l.held.lift = 36 * (1 - ease.in(q)); l.held.dx = 6 + q * 14; l.held.rot = -away * (0.9 + q * 0.7); } });
        this.after(T(0.08), () => {
          l.rot = 0; l.lift = 0;
          this.finish(r, w, l, "rock", k, T, big, l.x, FLOOR - 10, null, { far: big ? 58 : 30, up: big ? 34 : 18, hold: T(0.15) });
          this.puff(l.x, FLOOR - 4, big ? 20 : 12, big ? 80 : 56, 12, [140, 122, 104], 40);
          this.landDust(l.x);
        });
      });
      return;
    }
    if (g === "scissors") {
      // ✌️ 刀：格開 → 唰唰唰三連斬 → 上挑把人挑上天 → 跳起來空中亂砍 → 往下一刀劈回地面
      for (let i = 0; i < 3; i++) at(0.44 + i * 0.11, () => { w.play("scissors", 2.6); w.move(w.x + F * 2, 0.04, "out"); this.after(T(0.05), () => this.jab(w, l, "scissors", i === 2 ? "唰唰唰！" : null)); });
      at(0.8, () => {
        w.play("win_scissors", 2.2); w.squash(0.8, 1.2);
        this.slash(l.x, FLOOR - 24, -1.35, 90, "#ffffff", 3.6); this.onCue("slash");
        l.play("knock", 1.2); l.ghost = T(0.5); l.flash = 0.1;
        l.move(l.x + away * 6, T(0.56), "lin", 44, away * 0.4);
        this.stamp("挑！", GLOW.scissors, 0.45, 18, l.x, FLOOR - 70);
        this.after(T(0.08), () => { w.play("dash", 1.6); w.move(w.x + F * 6, T(0.46), "lin", 36); w.ghost = T(0.45); });
      });
      for (let i = 0; i < 5; i++) at(0.96 + i * 0.065, () => {
        const y = FLOOR - 24 - l.lift;
        w.play("scissors", 3);
        this.slash(l.x + rnd(-5, 5), y + rnd(-6, 6), rnd(-1.3, 1.3), rnd(50, 80), i % 2 ? GLOW.scissors : "#ffffff", 2.6);
        this.spark(l.x, y, 6, i % 2 ? 1 : -1, "#cfffff"); l.flash = 0.05; this.shake = Math.max(this.shake, 2); this.onCue("slash");
      });
      at(1.36, () => {
        w.play(big ? "win_scissors" : "scissors", 2);
        this.slash(l.x, FLOOR - 30 - l.lift, 1.2 * F, 110, "#ffffff", 4);
        this.after(T(0.04), () => this.finish(r, w, l, "scissors", k, T, big, l.x, FLOOR - 18, null, { far: big ? 56 : 30, up: big ? 26 : 12, hold: T(0.1) }));
      });
      return;
    }
    // ✋ 掌：撥開 → 啪啪兩掌打胸口 → 抓住領口提起來 → 一掌把人甩飛出去（空中翻滾、落地拖煙）
    at(0.44, () => { w.play("paper", 2); this.after(T(0.07), () => this.jab(w, l, "paper", "啪！")); });
    at(0.64, () => { w.play("paper", 2.2); this.after(T(0.07), () => this.jab(w, l, "paper", "啪！")); });
    at(0.86, () => {
      w.play("draw", 1.1); w.move(l.x - F * 14, T(0.06), "out");
      this.after(T(0.06), () => {
        l.held = { by: w, dx: 14, lift: 0, rot: 0 }; l.play("hitstun", 0.6);
        this.stamp("抓！", "#c8ffb0", 0.5, 18, l.x, FLOOR - 58); this.onCue("grab");
        this.tween(T(0.24), q => { if (l.held) { l.held.lift = ease.out(q) * 12; l.held.rot = Math.sin(q * 18) * 0.06; } });
        // 蓄力：手上掌風越捲越大
        for (let i = 0; i < 4; i++) this.after(T(0.05 * i), () => this.glow.push({ kind: "wind", x: w.x + F * 8, y: FLOOR - 26, face: F, life: 0.25, max: 0.25, r: 8 + i * 4, d: 10, c: GLOW.paper }));
      });
    });
    at(1.2, () => {
      w.play(big ? "win_paper" : "paper", 1.8); w.squash(1.25, 0.8);
      this.finish(r, w, l, "paper", k, T, big, l.x - F * 2, FLOOR - 24 - l.lift, null, { far: big ? 84 : 52, up: big ? 44 : 30, air: true, spin: away * 1.2, hold: T(0.1) });
    });
  }
  knock(l, r, k, T, far0, opt = {}) {
    const big = r.brk || r.ko;
    l.held = null;
    if (l.dummy) {                           // 木樁：釘在地上，只會晃（大招會整個被打爛再彈回來）
      l.play(big ? "ko" : "hit"); l.squash(0.75, 1.2);
      l.move(l.home - l.face * (big ? 14 : 6), T(0.12), "out");
      this.after(T(0.14), () => { l.move(l.home, T(0.2), "inOut"); this.landDust(l.x); this.onCue("land", r); });
      this.after(T(big ? 0.9 : 0.36), () => l.play("idle"));
      return;
    }
    const away = -l.face, far = far0 ?? (r.ko ? 86 : big ? 62 : 38), up = opt.up ?? (r.ko ? 52 : big ? 40 : 22);
    l.play("knock", k); l.ghost = T(big ? 0.4 : 0.22);
    const slide = r.g === "paper" || (r.picks && r.picks[r.win] === "paper");
    if (slide && !r.ko && !opt.air) {                                  // 掌：推飛貼地滑出去，一路拖煙
      l.move(l.home + away * far, T(0.38), "out", 6, 0);
      for (let i = 0; i < 6; i++) this.after(T(0.04 + i * 0.05), () => this.puff(l.x - away * 4, FLOOR - 2, 2, 18, 5, [160, 175, 160], 8));
    } else l.move(l.home + away * far, T(r.ko ? 0.5 : 0.34), "out", up, opt.spin ?? (big ? away * 0.5 : 0));
    this.after(T(r.ko ? 0.5 : 0.34), () => {
      this.landDust(l.x); l.squash(1.3, 0.72); this.onCue("land", r); this.shake = Math.max(this.shake, r.ko ? 5 : 2);
      if (big) { this.crack(l.x, r.ko ? 1 : 0.6, "#ff9a5a"); this.tilt = 0.04 * away; }
      if (r.ko) { l.down = true; this.pillar(l.x); return; }
      l.play("roll", k * 1.1); l.move(l.home, T(0.26), "inOut");
      this.after(T(0.27), () => l.play("idle"));
    });
  }
  playDraw(r, T, k, tier = "short") {
    if (!r.picks[0] && !r.picks[1]) { for (const a of this.a) { a.play("surprised"); a.squash(0.9, 1.1); } this.after(T(0.6), () => { for (const a of this.a) a.play("idle"); }); return; }
    const g = r.picks[0], mid = W / 2;
    const A0 = this.a[0].animOf(g);
    for (const a of this.a) { a.play("dash", k); a.ghost = T(0.28); a.squash(1.25, 0.82); a.move(mid - a.face * 20, T(0.11), "out"); this.dust(a.home, a.face); }
    this.onCue("dash", r);
    // 慢拍時先你來我往互打幾下（一樣的招＝一直對撞），最後一下才大力彈開
    const ex = tier === "long" ? 3 : tier === "mid" ? 1 : 0, gap = 0.2;
    for (let i = 0; i < ex; i++) this.after(T(0.13 + i * gap), () => {
      for (const a of this.a) { a.play(g, 1.8); a.move(mid - a.face * 14, T(0.05), "out"); }
      this.after(T(0.06), () => {
        this.clashFx(mid, FLOOR - 22 - rnd(-5, 7), g, false, true); this.onCue("block");
        for (const a of this.a) { a.play("recoil", 1.8); a.move(mid - a.face * 22, T(0.1), "out"); }
        if (i === 0) this.stamp(g === "scissors" ? "鏘鏘鏘！" : g === "rock" ? "碰碰碰！" : "啪啪啪！", "#dfe8ff", 0.6, 16, mid, FLOOR - 56);
      });
    });
    const t1 = ex ? T(0.13 + ex * gap) : 0;
    this.after(t1, () => { for (const a of this.a) { a.play("dash", k); a.move(mid - a.face * 20, T(0.05), "out"); } });
    this.after(t1 + T(0.11), () => { for (const a of this.a) { a.play(g, k); a.ghost = T(0.2); } });
    this.after(t1 + T(0.11) + A0.contact / (A0.fps * k), () => {
      this.clashFx(mid, FLOOR - 24, g, r.clashNext);
      this.onCue("clash", r);
      this.after(0.001, () => {
        for (const a of this.a) {
          a.play("recoil", k); a.squash(0.78, 1.15); a.ghost = T(0.2);
          a.move(a.home, T(0.34), "out", 6); this.dust(a.x, -a.face);
          if (r.clashNext) a.aura = 1;          // 下回合拼刀：兩人身上開始冒光
          else if (r.clashes) a.aura = 0.5;     // 同招對碰過一次：微微發光提醒
        }
        this.after(T(0.36), () => { for (const a of this.a) a.play(r.clashNext ? "ready" : "idle"); });
      });
    });
  }

  // ---------- ⚔️ 拼刀 ----------
  onClash(e) {
    this.badges = null; this.tell = null;
    this.cutUI = null; this.cutN = e.cuts;           // 五刀計分等輸入完（決！）才出現，不跟輸入格打架
    this.dimTo = 0.55; this.zoomTo = 0.14; this.px = MID; this.py = FLOOR - 24; this.speed = 1;
    for (const a of this.a) {
      a.aura = 1; a.play("dash", 1.4); a.ghost = 0.3; a.squash(1.25, 0.82);
      a.move(MID - a.face * 17, 0.16, "out"); this.dust(a.home, a.face);
    }
    this.after(0.16, () => {
      for (const a of this.a) { a.play("draw"); a.squash(0.85, 1.12); }
      this.clashFx(MID, FLOOR - 24, "scissors", false, true);
      this.onCue("lock", e);
    });
    this.after(0.55, () => { for (const a of this.a) a.play("ready"); });
  }
  // 五招輸入完 →「決！」：黑白閃、兩人彈開再拉開架式，接著五刀一口氣演
  onClashGo() {
    this.cutUI = { n: this.cutN ?? 5, res: [], t: 0 };
    this.white = 0.6; this.beatGlow = 1; this.shake = 4;
    this.stamp("決", "#ffffff", 0.7, 48, MID, FLOOR - 56);
    this.glow.push({ kind: "cross", x: MID, y: FLOOR - 24, life: 0.3, max: 0.3 });
    for (const a of this.a) {
      a.play("recoil", 1.4); a.move(MID - a.face * 26, 0.14, "out", 6); a.aura = 1.4;
      this.dust(a.x, -a.face); this.rings.push({ x: a.x, life: 0.3, max: 0.3, c: "#fff3c4" });
    }
    this.after(0.2, () => { for (const a of this.a) { a.play("ready"); a.squash(0.86, 1.12); } });
    this.onCue("lock");
  }
  // 拼刀每一刀：平手＝刀碰刀火花；有人贏＝那一刀砍到人
  onCut(e) {
    if (this.cutUI) this.cutUI.res[e.n] = e.win === null ? (e.picks[0] || e.picks[1] ? "draw" : "none") : e.win;
    const [p0, p1] = e.picks;
    if (!p0 && !p1) { for (const a of this.a) { a.play("surprised", 1.5); } this.after(0.2, () => { for (const a of this.a) a.play("ready"); }); return; }
    const k = 2.2;
    if (e.win === null) {
      for (const a of this.a) { a.play(p0, k); a.ghost = 0.12; a.move(MID - a.face * 11, 0.05, "out"); }
      this.after(0.06, () => {
        this.clashFx(MID, FLOOR - 22 - rnd(-4, 6), p0, false, true); this.onCue("cutclash", e);
        for (const a of this.a) this.flow(MID, FLOOR - 22, p0, a.face, false);
        for (const a of this.a) { a.play("recoil", k); a.move(MID - a.face * 17, 0.12, "out"); }
        this.after(0.14, () => { for (const a of this.a) a.play("ready"); });
      });
      return;
    }
    const w = this.a[e.win], l = this.a[1 - e.win], g = e.picks[e.win];
    w.play(g, k); w.ghost = 0.14; w.move(MID - w.face * 6, 0.05, "out");
    if (!e.picks[l.i]) l.play("surprised", 1.6);
    this.after(0.06, () => {
      const hx = MID + w.face * 6, hy = FLOOR - 22;
      this.weaponFx(hx, hy, g, w.face, false, 1);
      this.flow(hx, hy, g, w.face, true);
      this.stop = this.reduce ? 0.02 : 0.07; this.white = 0.25; this.shake = 4; this.punch = 0.06; this.px = hx; this.py = hy;
      l.play("hitstun"); l.flash = 0.1; l.squash(0.82, 1.15);
      l.move(MID - l.face * 26, 0.12, "out");
      this.onCue("cut", e);
      this.after(0.16, () => { w.move(MID - w.face * 17, 0.12, "inOut"); l.move(MID - l.face * 17, 0.14, "inOut"); });
      this.after(0.2, () => { w.play("ready"); l.play("ready"); });
    });
  }
  // 拼刀結束：贏的人亂舞收尾（一口氣砍 8 刀穿過去），平手兩邊彈開
  clashFinish(r) {
    this.speed = 1; this.zoomTo = 0.08;
    const k = 1.2, T = s => s / k;
    if (r.win === null) {
      this.clashFx(MID, FLOOR - 24, "scissors", false, true);
      this.stamp("平分秋色", "#dfe8ff", 0.9, 20);
      this.onCue("clash", r);
      for (const a of this.a) { a.play("recoil"); a.aura = 0; a.move(a.home, 0.4, "out", 10); this.dust(a.x, -a.face); }
      this.after(0.45, () => { for (const a of this.a) a.play("idle"); this.dimTo = 0; this.zoomTo = 0; });
      return;
    }
    const w = this.a[r.win], l = this.a[1 - r.win], g = r.g;
    l.aura = 0; w.aura = 1.5;
    this.cutUI = null; this.artCard("clash", w.face);
    this.stamp(STAMP[g] ?? "斬", GLOW[g] ?? "#fff", 1.1, 40, l.x - w.face * 4, FLOOR - 52);
    this.onCue("finisher", r);
    // 退半步蓄力 → 穿過對手（亂舞八刀）→ 回頭收刀
    w.play("ready"); w.move(MID - w.face * 30, T(0.14), "out"); w.squash(0.8, 1.15);
    this.after(T(0.16), () => {
      w.play("dash", 2); w.ghost = T(0.5); w.move(l.x + w.face * 26, T(0.1), "out"); this.dust(w.x, w.face);
      const n = this.reduce ? 3 : 8;
      for (let i = 0; i < n; i++) this.after(T(0.02 + i * 0.045), () => {
        const a = rnd(-1.2, 1.2), len = rnd(58, 96);
        this.slash(l.x + rnd(-6, 6), FLOOR - 22 + rnd(-10, 8), a, len, GLOW[g] ?? "#9ff", 3.2);
        this.spark(l.x, FLOOR - 22, 6, i % 2 ? 1 : -1, GCOL[g] ?? "#fff");
        l.play("hitstun"); l.flash = 0.06; l.squash(0.85 + rnd(-.05, .05), 1.12); this.shake = Math.max(this.shake, 3);
        this.onCue("slash", r);
      });
      this.after(T(0.14), () => w.play("win_" + g, 1.4));
      this.after(T(0.02 + n * 0.045), () => {
        this.hit(l.x, FLOOR - 22, g, true, w.face, w.i, l, { ...r, brk: true }, true);
        if (!r.ko) this.monoFlash(3, 0.08);   // 拼刀決勝那一下（K.O. 的話 hit 裡已經閃了）
        this.cutScreen(l.x, FLOOR - 24, rnd(-0.5, 0.5), 10, 0.4);
        if (g === "rock") this.puff(l.x, FLOOR - 4, 18, 70, 14, [140, 122, 104], 46);
        this.onCue("break", r);
        this.after(0.001, () => this.knock(l, { ...r, brk: true }, 1, s => s, 70));
        this.after(T(0.45), () => {
          w.play("dash"); w.move(w.home, T(0.24), "inOut");
          this.after(T(0.26), () => { w.play(r.ko ? "victory" : "idle"); this.kime(w, g); w.aura = 0; this.dimTo = 0; this.zoomTo = 0; });
        });
      });
    });
  }

  // ---------- 特效 ----------
  // 命中：共用的定格／白閃，加上武器招牌演出。回傳「多段斬還要再砍多久」，擊飛等砍完才開始
  hit(x, y, g, big, face, who, l, r, noFollow = false) {
    this.stop = this.reduce ? 0.05 : big ? 0.2 : 0.09;
    this.white = big ? 0.9 : 0.5;
    this.shake = big ? 7 : 3.5;
    this.punch = big ? 0.16 : 0.07; this.px = x; this.py = y;
    this.tilt = (big ? 0.07 : 0.025) * (Math.random() < 0.5 ? -1 : 1);
    if (big) { this.slow = 0.4; if (!this.reduce) this.impact = 0.07; this.zoomTo = 0.22; this.after(0.45, () => { if (!this.cutUI) this.zoomTo = 0; }); }
    const sm = VFX["smear_" + g];
    this.flow(x, y, g, face, big);
    if (big && !noFollow && !this.cutUI) this.artCard(g, face);
    // 黑白閃只留給最重的一擊：K.O.、拼刀決勝、墨雷
    if (this.inkNext) { this.inkNext = false; this.inkStrike(x, y, g, face, l); }
    else if (r?.ko) this.monoFlash(3, 0.07);
    this.fx.push({ kind: "smear", g, x, y, face, life: 0.2, max: 0.2, big });
    if (sm) this.fx.push({ kind: "sheet", v: sm, x: x - face * 6, y, face, life: 0.16, max: 0.16, s: big ? 1.6 : 1.2 });
    this.glow.push({ kind: "burst", x, y, life: big ? 0.3 : 0.18, max: big ? 0.3 : 0.18, r: big ? 52 : 30, c: GCOL[g] });
    this.fx.push({ kind: "sheet", v: VFX.hit, x, y, face, life: 0.22, max: 0.22, s: big ? 1.5 : 1 });
    if (big) this.fx.push({ kind: "sheet", v: VFX["win_" + g], x: x + face * 10, y: y - 6, face, life: 0.4, max: 0.4, s: 1.2 });
    this.spark(x, y, big ? 30 : 16, face, GCOL[g]);
    if (big && !noFollow && STAMP[g]) this.stamp(STAMP[g], GLOW[g], 0.85, 34, x + face * 30, y - 26);   // 漫畫狀聲字：貼在打中的地方
    return noFollow ? 0 : this.weaponFx(x, y, g, face, big, 0, l);
  }
  // 武器招牌特效。lite＝拼刀單刀（小一號）。回傳後續多段斬的時間
  weaponFx(x, y, g, face, big, lite = 0, l = null) {
    const S = lite ? 0.7 : 1;
    if (g === "scissors") {
      // ✌️ 刀：嘎嘎亂殺——先一刀交叉，再連砍好幾刀，每刀都有火花、小震
      const n = lite ? 2 : big ? (this.reduce ? 3 : 9) : 3, gap = big ? 0.038 : 0.05;
      this.slash(x, y, -0.6, 80 * S, GLOW.scissors, 3.4 * S); this.slash(x, y, 0.6, 80 * S, GLOW.scissors, 3.4 * S);
      for (let i = 1; i < n; i++) this.after(i * gap, () => {
        const a = (i % 2 ? -1 : 1) * rnd(0.2, 1.3);
        this.slash(x + rnd(-8, 8), y + rnd(-10, 8), a, rnd(50, 92) * S, i === n - 1 && big ? "#ffffff" : GLOW.scissors, rnd(2, 3.4) * S);
        this.spark(x, y, 5, i % 2 ? face : -face, "#cfffff");
        if (l) { l.flash = 0.05; l.squash(0.86, 1.1); }
        this.shake = Math.max(this.shake, big ? 3 : 1.5);
        this.onCue("slash");
      });
      if (big && !lite) this.after((n - 1) * gap, () => { this.cutScreen(x, y, -0.35 * face, 12, 0.42); this.onCue("slash"); this.shake = Math.max(this.shake, 6); });
      else if (!lite) this.stamp(SFXW.scissors[Math.random() < 0.5 ? 0 : 1], GLOW.scissors, 0.45, 18, x + face * 22, y - 22);
      return lite ? 0 : (n - 1) * gap;
    }
    if (g === "rock") {
      // ✊ 錘：砸地震波＋地裂＋碎石
      this.shock(x, FLOOR, 60 * S * (big ? 1.5 : 1), GLOW.rock, 0.35, 0.28);
      if (big) { this.after(0.06, () => this.shock(x, FLOOR, 110, "#ffe0a0", 0.45, 0.22)); this.after(0.12, () => this.shock(x, y, 70, "#ffffff", 0.3, 1)); }
      this.crack(x + face * 6, big ? 1 : lite ? 0.35 : 0.6, "#ff9a3a");
      this.debris(x + face * 6, big ? 26 : lite ? 6 : 12);
      // 拳頭煙塵：砸下去一大團煙往兩邊翻滾，外圈再捲一層地面塵
      this.puff(x + face * 6, FLOOR - 4, big ? 16 : lite ? 4 : 9, big ? 60 : 38, big ? 14 : 9, [140, 122, 104], big ? 46 : 28);
      this.puff(x, y, big ? 6 : 3, 24, big ? 10 : 7, [190, 180, 170], 20);
      if (big) this.after(0.05, () => this.puff(x, FLOOR - 2, 12, 110, 9, [120, 108, 96], 14));
      if (!big && !lite) this.stamp(SFXW.rock[Math.random() < 0.5 ? 0 : 1], GLOW.rock, 0.45, 18, x + face * 22, y - 24);
      this.shake = Math.max(this.shake, big ? 8 : 4.5);
      return 0;
    }
    // ✋ 掌：掌風往前推（一圈圈氣旋）＋氣爆
    const n = lite ? 2 : big ? 7 : 4;
    for (let i = 0; i < n; i++) this.glow.push({ kind: "wind", x: x - face * 8, y: y + rnd(-6, 6), face, life: 0.28 + i * 0.03, max: 0.28 + i * 0.03, r: (14 + i * 7) * S, d: (30 + i * 10) * S, c: i % 2 ? GLOW.paper : "#ffffff" });
    this.shock(x, y, 46 * S * (big ? 1.6 : 1), GLOW.paper, 0.3, 1);
    if (big) this.after(0.05, () => this.shock(x + face * 20, y, 80, "#eaffe0", 0.35, 0.9));
    this.puff(x + face * 10, y + 4, big ? 10 : 5, big ? 70 : 40, big ? 11 : 7, [170, 200, 170], 10);
    if (!big && !lite) this.stamp(SFXW.paper[Math.random() < 0.5 ? 0 : 1], GLOW.paper, 0.45, 18, x + face * 24, y - 24);
    for (let i = 0; i < (big ? 18 : 8); i++) { const a = rnd(-0.5, 0.5) + (face > 0 ? 0 : Math.PI), s = rnd(120, 300); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.3, 0.6), max: 0.6, c: Math.random() < 0.5 ? "#eaffe0" : GLOW.paper, leaf: true, rot: rnd(0, 6), vr: rnd(-14, 14), glow: true }); }
    return 0;
  }
  clashFx(x, y, g, hot = false, small = false) {
    this.stop = this.reduce ? 0.03 : small ? 0.05 : 0.08; this.white = small ? 0.3 : 0.45; this.shake = small ? 3 : 4; this.punch = 0.08; this.px = x; this.py = y;
    this.fx.push({ kind: "sheet", v: VFX.spark, x, y, face: 1, life: 0.22, max: 0.22, s: 1.6 });
    this.glow.push({ kind: "burst", x, y, life: 0.22, max: 0.22, r: small ? 28 : 38, c: hot ? "#ffd24a" : "#fff3c4" });
    this.glow.push({ kind: "cross", x, y, life: 0.2, max: 0.2 });
    this.shock(x, y, small ? 34 : 50, hot ? "#ffd24a" : "#fff3c4", 0.25, 1);
    this.spark(x, y, small ? 12 : 20, 1, "#fff3c4"); this.spark(x, y, small ? 12 : 20, -1, "#fff3c4");
    if (hot) this.stamp("下回合拼刀！", "#ffd24a", 1.1, 22);
  }
  // 煙塵：一團團往外翻滾、慢慢變大變淡（拳頭砸地、落地、衝刺都會有）
  puff(x, y, n, spread, size, col = [150, 140, 130], up = 30) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      this.smoke.push({ x: x + Math.cos(a) * rnd(0, spread * 0.3), y: y + rnd(-3, 2), vx: Math.cos(a) * rnd(spread * 0.6, spread * 1.6), vy: -rnd(up * 0.3, up), r: rnd(size * 0.5, size), g: rnd(1.4, 2.6), life: rnd(0.5, 0.95), max: 0.95, col, rot: rnd(0, 6) });
    }
    if (this.smoke.length > 160) this.smoke.splice(0, this.smoke.length - 160);
  }
  // 畫面割裂：整個畫面沿著刀痕切成兩半、錯開再合起來
  cutScreen(x, y, ang, d = 7, life = 0.32) { if (!this.reduce) this.split = { x, y, ang, d, life, max: life }; }
  // 流動光帶：shape 'arc'（以 x,y 為圓心從 a0 掃到 a1）或 'wave'（x,y → x1,y1 的波浪）。底下自動墊墨色筆觸
  ribbon(o) {
    if (this.reduce) o.w *= 0.6;
    const f = { kind: "ribbon", shape: "arc", r: 30, a0: 0, a1: Math.PI, w: 4, flat: 1, amp: 6, freq: 1.5, wob: 0, ink: true, life: 0.42, ...o };
    f.max = f.life; f.ph = rnd(0, 6); this.glow.push(f);
    // 光帶頭甩出的水花／火星
    const [c0] = RIB[o.g] ?? ["#fff"];
    for (let i = 0; i < (this.reduce ? 3 : 8); i++) this.after(f.life * 0.35 * (i / 8), () => { const q = ribbonPt(f, i / 8, 0); this.parts.push({ x: q[0], y: q[1], vx: rnd(-60, 60), vy: rnd(-90, 10), life: rnd(0.25, 0.5), max: 0.5, c: Math.random() < 0.5 ? "#ffffff" : c0, len: rnd(2, 5), glow: true }); });
    return f;
  }
  // 依武器甩一道光帶：刀＝月牙、錘＝火焰漩渦、掌＝青嵐氣旋（往前推的波浪）
  flow(x, y, g, face, big) {
    if (g === "scissors") return this.crescent(x, y, g, big ? 30 : 20, face, big);
    const [c, core] = RIB[g] ?? RIB.scissors;
    if (g === "rock") {
      const a = face > 0 ? Math.PI * 0.9 : Math.PI * 0.1;
      this.ribbon({ g, x, y: y + 2, r: big ? 26 : 17, a0: a, a1: a + face * Math.PI * (big ? 2.6 : 1.7), w: big ? 6.5 : 4, c, core, flat: 0.9, wob: 0.22, life: big ? 0.55 : 0.36 });
      if (big) this.ribbon({ g, x, y: y - 6, r: 14, a0: a + Math.PI, a1: a + Math.PI + face * Math.PI * 2, w: 3.5, c: "#ffb347", core, flat: 0.9, wob: 0.3, life: 0.5, ink: false });
      return;
    }
    const L = big ? 96 : 60;
    this.ribbon({ g, shape: "wave", x: x - face * L * 0.35, y, x1: x + face * L * 0.65, y1: y - 4, amp: big ? 9 : 6, freq: 1.3, w: big ? 6 : 3.8, c, core, life: big ? 0.5 : 0.34 });
    if (big) this.ribbon({ g, shape: "wave", x: x - face * 20, y: y + 10, x1: x + face * 80, y1: y + 6, amp: 6, freq: 1.8, w: 3, c, core, life: 0.45, ink: false });
  }
  // 墨雷：手感好時機率觸發的會心一擊——畫面一暗、黑色雷光帶紅芯從命中點炸開、黑白正負片連閃、長定格
  inkStrike(x, y, g, face, l) {
    this.stop = this.reduce ? 0.08 : 0.32; this.shake = 11; this.punch = 0.22; this.zoomTo = 0.26; this.px = x; this.py = y;
    this.dim = 0.85; this.monoFlash(5, 0.055);
    const n = this.reduce ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), len = rnd(38, 78);
      this.glow.push({ kind: "bolt", x, y, ang: a, len, seg: 6 + (i % 3), life: 0.42, max: 0.42, seed: rnd(0, 99) });
    }
    this.glow.push({ kind: "bolt", x: x - face * 60, y: y - 20, ang: face > 0 ? 0.2 : Math.PI - 0.2, len: 130, seg: 10, life: 0.5, max: 0.5, seed: rnd(0, 99), big: true });
    for (let i = 0; i < (this.reduce ? 8 : 26); i++) this.parts.push({ x, y, vx: rnd(-220, 220), vy: rnd(-200, 80), life: rnd(0.3, 0.7), max: 0.7, c: i % 3 ? "#ff2a3a" : "#ffffff", len: rnd(3, 8), glow: true });
    this.stamp("墨雷", "#ff3040", 0.9, 44, x + face * 10, y - 38);
    if (l) { l.flash = 0.2; l.squash(0.7, 1.3); }
    this.after(0.35, () => { if (!this.cutUI) this.zoomTo = 0; });
    this.onCue("ink");
  }
  // 黑白閃：整個畫面變黑白高反差、正負片交替（拼刀專用）
  monoFlash(n = 3, gap = 0.07) {
    if (this.reduce) { this.mono = { t: 0.12, inv: false }; return; }
    for (let i = 0; i < n; i++) this.after(i * gap, () => { this.mono = { t: gap * 0.9, inv: i % 2 === 0 }; });
  }
  // 月牙斬：以命中點為心的大弧
  crescent(x, y, g, r, face, big) {
    const [c, core] = RIB[g] ?? RIB.scissors, a = face > 0 ? -2.3 : -0.84;
    this.ribbon({ g, x, y, r, a0: a, a1: a + face * (big ? 3.6 : 2.4), w: big ? 7 : 4.5, c, core, flat: 0.78, wob: 0.08, life: big ? 0.55 : 0.4 });
  }
  // 招式名字卡（電影黑邊＋斜帶＋大字）
  // 2027-01 製作人：字卡不用寫招式名 → 只留電影黑邊＋一道光掃過
  artCard(key, face) {
    this.cutin = { face, life: this.reduce ? 0.5 : 0.7, max: this.reduce ? 0.5 : 0.7 };
    this.barsTo = 1; this.after(1.1, () => { this.barsTo = 0; });
    this.onCue("art");
  }
  // 收招亮相：贏家身邊一圈光帶＋一點閃光
  kime(w, g) {
    const [c, core] = RIB[g] ?? RIB.scissors;
    this.ribbon({ g, x: w.home, y: FLOOR - 22, r: 18, a0: -Math.PI / 2, a1: -Math.PI / 2 + w.face * Math.PI * 1.8, w: 2.6, c, core, flat: 0.5, life: 0.5, ink: false });
    this.glow.push({ kind: "burst", x: w.home + w.face * 8, y: FLOOR - 34, life: 0.25, max: 0.25, r: 14, c: core });
  }
  slash(x, y, ang, len, c, w) { this.glow.push({ kind: "slash", x, y, ang, len, c, w, life: 0.2, max: 0.2 }); }
  shock(x, y, r, c, life = 0.3, flat = 1) { this.glow.push({ kind: "shock", x, y, r, c, life, max: life, flat }); }
  stamp(txt, c, life, size, x = W / 2, y = 62) { this.stamps.push({ txt, c, life, max: life, size, x: Math.max(size * 0.7, Math.min(W - size * 0.7, x)), y }); }
  pillar(x) { this.fx.push({ kind: "sheet", v: VFX.pillar, x, y: FLOOR - 90, face: 1, life: 0.6, max: 0.6, s: 0.7 }); }
  crack(x, size, c) {
    const segs = [];
    const branch = (x0, dir, n, len) => { let px = x0, py = FLOOR + 1; for (let i = 0; i < n; i++) { const nx = px + dir * rnd(len * 0.6, len), ny = FLOOR + 1 + rnd(0, 7 * size) * (i / n); segs.push([px, py, nx, ny]); if (Math.random() < 0.35) segs.push([nx, ny, nx + dir * rnd(4, 9), ny + rnd(2, 6)]); px = nx; py = ny; } };
    branch(x, 1, Math.round(4 + size * 4), 9 * size + 3); branch(x, -1, Math.round(4 + size * 4), 9 * size + 3);
    this.cracks.push({ segs, c, life: 1.6, max: 1.6 });
    if (this.cracks.length > 4) this.cracks.shift();
  }
  debris(x, n) {
    for (let i = 0; i < n; i++) this.parts.push({ x: x + rnd(-10, 10), y: FLOOR - 2, vx: rnd(-140, 140), vy: -rnd(120, 300), life: rnd(0.5, 0.9), max: 0.9, c: Math.random() < 0.6 ? "#8c6a4c" : "#c9a27a", rock: true, s: rnd(1.5, 3.5), rot: rnd(0, 6), vr: rnd(-12, 12) });
  }
  spark(x, y, n, face, c) {
    for (let i = 0; i < n; i++) {
      const a = rnd(-1.1, 1.1) + (face > 0 ? 0 : Math.PI), s = rnd(90, 340);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rnd(0.15, 0.4), max: 0.4, c: Math.random() < 0.5 ? "#ffffff" : c, len: rnd(3, 9), glow: true });
    }
  }
  dust(x, face) { this.puff(x - face * 6, FLOOR - 3, 4, 26, 6, [150, 150, 160], 12); this.fx.push({ kind: "sheet", v: VFX.dust, x: x - face * 10, y: FLOOR - 8, face, life: 0.25, max: 0.25, s: 1 }); for (let i = 0; i < 6; i++) this.parts.push({ x: x - face * rnd(0, 10), y: FLOOR - 1, vx: -face * rnd(20, 90), vy: -rnd(10, 60), life: rnd(0.2, 0.4), max: 0.4, c: "#9aa4b5", dot: true }); }
  landDust(x) { this.puff(x, FLOOR - 3, 7, 44, 8, [150, 145, 140], 16); this.fx.push({ kind: "sheet", v: VFX.land, x, y: FLOOR - 6, face: 1, life: 0.28, max: 0.28, s: 1.2 }); for (let i = 0; i < 10; i++) this.parts.push({ x, y: FLOOR - 1, vx: rnd(-110, 110), vy: -rnd(20, 80), life: rnd(0.2, 0.45), max: 0.45, c: "#aab3c2", dot: true }); }
  ember(anywhere = false) { return { x: rnd(0, W), y: anywhere ? rnd(20, FLOOR) : FLOOR + rnd(0, 10), vy: -rnd(4, 12), vx: rnd(-3, 3), s: rnd(0.4, 1.1), ph: rnd(0, 6) }; }

  // ---------- 每幀 ----------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.white = Math.max(0, this.white - dt * 5);
    this.impact = Math.max(0, this.impact - dt);
    this.shake = Math.max(0, this.shake - dt * 30);
    this.punch = Math.max(0, this.punch - dt * 0.9);
    this.beatGlow = Math.max(0, this.beatGlow - dt * 4);
    this.speed = Math.max(0, this.speed - dt * 1.4);
    this.dim += (this.dimTo - this.dim) * Math.min(1, dt * 6);
    this.zoom += (this.zoomTo - this.zoom) * Math.min(1, dt * 4);
    if (this.badges) this.badges.t += dt;
    if (this.cutUI) this.cutUI.t += dt;
    for (const s of this.stamps) s.life -= dt;
    this.stamps = this.stamps.filter(s => s.life > 0);
    this.amb = (this.amb ?? 0) + dt;
    this.tilt *= Math.max(0, 1 - dt * 7);
    if (this.split) { this.split.life -= dt; if (this.split.life <= 0) this.split = null; }
    if (this.cutin) { this.cutin.life -= dt; if (this.cutin.life <= 0) this.cutin = null; }
    if (this.mono) { this.mono.t -= dt; if (this.mono.t <= 0) this.mono = null; }
    this.bars += (this.barsTo - this.bars) * Math.min(1, dt * 10);
    for (const e of this.embers) { e.y += e.vy * dt * (1 + this.dim * 2); e.x += (e.vx + Math.sin(this.amb * 2 + e.ph) * 4) * dt; if (e.y < 14) Object.assign(e, this.ember()); }
    if (this.stop > 0) { this.stop -= dt; return; }          // 定格：角色、特效、演出時鐘全停
    let d = dt;
    if (this.slow > 0) { this.slow -= dt; d *= 0.35; }
    this.clock += d;
    const due = this.jobs.filter(j => j.t <= this.clock); this.jobs = this.jobs.filter(j => j.t > this.clock);
    due.forEach(j => j.fn());
    for (const a of this.a) a.update(d);
    if (this.tweens.length) {
      for (const w of this.tweens) w.fn(Math.min(1, (this.clock - w.t0) / w.dur));
      this.tweens = this.tweens.filter(w => this.clock - w.t0 < w.dur);
    }
    for (const a of this.a) if (a.held) { const h = a.held; a.x = h.by.x + h.by.face * h.dx; a.lift = h.lift; a.rot = h.rot ?? 0; }
    for (const f of this.fx) f.life -= d;
    this.fx = this.fx.filter(f => f.life > 0);
    for (const f of this.glow) f.life -= d;
    this.glow = this.glow.filter(f => f.life > 0);
    for (const m of this.smoke) { m.life -= d; m.x += m.vx * d; m.y += m.vy * d; m.vx *= 1 - d * 3.2; m.vy *= 1 - d * 2.5; m.r += m.g * 14 * d; m.rot += d; }
    this.smoke = this.smoke.filter(m => m.life > 0);
    for (const c of this.cracks) c.life -= d;
    this.cracks = this.cracks.filter(c => c.life > 0);
    for (const p of this.parts) {
      p.life -= d; p.x += p.vx * d; p.y += p.vy * d;
      if (p.leaf) { p.vx *= 0.93; p.vy = p.vy * 0.93 - 20 * d; } else { p.vy += 520 * d; p.vx *= 0.96; }
      if (p.rot !== undefined) p.rot += p.vr * d;
      if (p.y > FLOOR) { p.y = FLOOR; p.vy *= -0.3; p.vx *= 0.7; }
    }
    this.parts = this.parts.filter(p => p.life > 0);
    if (this.parts.length > 420) this.parts.splice(0, this.parts.length - 420);
    for (const r of this.rings) r.life -= d;
    this.rings = this.rings.filter(r => r.life > 0);
  }

  draw() {
    const c = this.x, L = this.lx;
    const sh = this.reduce ? 0 : this.shake, ox = sh ? rnd(-sh, sh) : 0, oy = sh ? rnd(-sh, sh) * 0.6 : 0;
    const z = 1 + (this.reduce ? 0 : this.punch + this.zoom);
    const rt = this.reduce ? 0 : this.tilt, cs = Math.cos(rt), sn = Math.sin(rt);
    const cam = ctx => { ctx.setTransform(K * z, 0, 0, K * z, K * ((1 - z) * this.px + ox), K * ((1 - z) * this.py + oy)); if (rt) { ctx.translate(this.px, this.py); ctx.rotate(rt); ctx.translate(-this.px, -this.py); } };
    // 角色＋特效畫進一層，拿來做地板倒影
    L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, W * K, H * K); L.imageSmoothingEnabled = false; cam(L);
    for (const r of this.rings) { const k = 1 - r.life / r.max; L.globalAlpha = (1 - k) * 0.6; L.strokeStyle = r.c; L.lineWidth = 1.5; L.beginPath(); L.ellipse(r.x, FLOOR, 8 + k * 20, 2 + k * 4, 0, 0, Math.PI * 2); L.stroke(); }
    L.globalAlpha = 1;
    this.drawCracks(L);
    for (const a of this.a) this.drawShadow(L, a);
    for (const a of this.a) if (a.aura > 0) this.drawAura(L, a);
    const attacking = a => (a.anim.contact !== undefined || a.anim === A.dash) ? 1 : 0;
    const order = [...this.a].sort((p, q) => attacking(p) - attacking(q));   // 出招的人畫在前面
    for (const a of order) this.drawActor(L, a);
    this.drawSmoke(L);
    this.drawFx(L);
    this.drawInk(L);
    this.drawGlow(L);
    // 合成
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false; c.globalAlpha = 1;
    if (this.impact > 0) { this.drawImpact(c); if (this.bars > 0.01 || this.cutin) this.drawCutin(c); return; }
    c.drawImage(this.bg, 0, 0);
    this.drawAmbient(c);
    if (this.dim > 0.01) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = `rgba(4,3,12,${this.dim.toFixed(3)})`; c.fillRect(0, 0, W * K, H * K); }
    // 地板倒影：上下翻轉、淡淡的、只在地板上
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(0, FLOOR * K, W * K, (H - FLOOR) * K); c.clip();
    c.globalAlpha = 0.24; c.setTransform(1, 0, 0, -1, 0, 2 * FLOOR * K + K * 2); c.drawImage(this.layer, 0, 0);
    c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.layer, 0, 0);
    if (this.speed > 0.02 && !this.reduce) this.drawSpeed(c);
    // 節拍脈動（拍子越快越紅）
    if (this.beatGlow > 0 && !this.reduce) {
      const hot = Math.min(1, Math.max(0, (0.62 - this.tempo) / 0.32));
      c.globalAlpha = this.beatGlow * (0.08 + hot * 0.12); c.fillStyle = hot > 0.5 ? "#ff5a3c" : "#7fb6ff"; c.fillRect(0, 0, W * K, H * K); c.globalAlpha = 1;
    }
    if (this.white > 0) { c.globalAlpha = Math.min(1, this.white) * (this.reduce ? 0.3 : 0.75); c.fillStyle = "#fff"; c.fillRect(0, 0, W * K, H * K); c.globalAlpha = 1; }
    if ((this.slow > 0 || this.dim > 0.2) && !this.reduce) { const g = c.createRadialGradient(W * K / 2, H * K / 2, H * K * 0.3, W * K / 2, H * K / 2, W * K * 0.6); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(10,6,20,.6)"); c.fillStyle = g; c.fillRect(0, 0, W * K, H * K); }
    if (this.mono) {
      // 先去色（saturation 混合）、再拉高反差；正負片那格再整個反相
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = "saturation"; c.fillStyle = "#808080"; c.fillRect(0, 0, W * K, H * K);
      c.globalCompositeOperation = "multiply"; c.globalAlpha = 0.35; c.fillStyle = "#555"; c.fillRect(0, 0, W * K, H * K);
      if (this.mono.inv) { c.globalAlpha = 1; c.globalCompositeOperation = "difference"; c.fillStyle = "#fff"; c.fillRect(0, 0, W * K, H * K); }
      c.restore();
    }
    this.drawCutUI(c);
    this.drawStamps(c);
    if (this.split) this.drawSplit(c);
    if (this.bars > 0.01 || this.cutin) this.drawCutin(c);
  }
  // 墨色筆觸：光帶底下一層深色、粗一點、邊緣毛毛的（像毛筆刷過）
  drawInk(L) {
    for (const f of this.glow) {
      if (f.kind === "bolt") {
        const k = 1 - f.life / f.max, grow = Math.min(1, k / 0.15), fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
        const pts = [[0, 0]]; let sd = f.seed;
        const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
        for (let i = 1; i <= f.seg; i++) { const u = i / f.seg; pts.push([u * f.len * grow, (r() - 0.5) * f.len * 0.32 * (1 - u * 0.4)]); }
        L.save(); L.translate(f.x, f.y); L.rotate(f.ang); L.lineJoin = "miter"; L.lineCap = "round";
        const path = () => { L.beginPath(); L.moveTo(0, 0); for (const p of pts) L.lineTo(p[0], p[1]); };
        L.globalAlpha = fade; L.strokeStyle = "#ff1e32"; L.lineWidth = f.big ? 7 : 5; L.shadowColor = "#ff1e32"; L.shadowBlur = 10 * K; path(); L.stroke();
        L.shadowBlur = 0; L.strokeStyle = "#050308"; L.lineWidth = f.big ? 4 : 2.6; path(); L.stroke();
        L.restore();
        continue;
      }
      if (f.kind !== "ribbon" || !f.ink) continue;
      const k = 1 - f.life / f.max; L.save(); L.globalAlpha = 0.55 * (1 - k);
      L.fillStyle = "#0a0814"; ribbonPath(L, f, k, 1.9, 1.5); L.fill();
      L.globalAlpha = 0.3 * (1 - k); ribbonPath(L, f, k, 2.6, -1.2); L.fill();
      L.restore();
    }
  }
  drawCutin(c) {
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    const bh = H * K * 0.11 * ease.out(Math.min(1, this.bars));
    c.fillStyle = "#000"; c.fillRect(0, 0, W * K, bh); c.fillRect(0, H * K - bh, W * K, bh);
    const q = this.cutin;
    if (q && !this.reduce) {
      // 一道斜斜的光從出招方向掃過整個畫面
      const k = 1 - q.life / q.max, dir = q.face > 0 ? 1 : -1, sx = W * K * (dir > 0 ? -0.2 + k * 1.4 : 1.2 - k * 1.4);
      const g = c.createLinearGradient(sx - 60 * K, 0, sx + 60 * K, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, `rgba(255,246,214,${(0.28 * (1 - k)).toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
      c.globalCompositeOperation = "lighter"; c.setTransform(1, 0, 0, 1, 0, 0); c.translate(sx, H * K / 2); c.transform(1, 0, -0.35 * dir, 1, 0, 0); c.translate(-sx, -H * K / 2);
      c.fillStyle = g; c.fillRect(sx - 60 * K, 0, 120 * K, H * K);
    }
    c.restore();
  }
  drawSmoke(L) {
    for (const m of this.smoke) {
      const k = 1 - m.life / m.max, a = (k < 0.12 ? k / 0.12 : 1) * (1 - k * k) * 0.8, [r, g, b] = m.col;
      const gr = L.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
      gr.addColorStop(0, `rgba(${r + 40},${g + 40},${b + 40},${a.toFixed(3)})`); gr.addColorStop(0.55, `rgba(${r},${g},${b},${(a * 0.7).toFixed(3)})`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      L.fillStyle = gr; L.beginPath(); L.arc(m.x, m.y, m.r, 0, Math.PI * 2); L.fill();
    }
  }
  // 畫面割裂：把合成好的畫面拍下來，沿刀痕兩邊各往反方向錯開，中間一道白光
  drawSplit(c) {
    const S = this.split, k = 1 - S.life / S.max, open = k < 0.5 ? ease.out(k / 0.5) : 1 - ease.inOut((k - 0.5) / 0.5);
    const d = S.d * open * K;
    if (!this.snap) { this.snap = document.createElement("canvas"); this.snap.width = W * K; this.snap.height = H * K; }
    const sx = this.snap.getContext("2d"); sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, W * K, H * K); sx.drawImage(this.cv, 0, 0);
    const cx = S.x * K, cy = S.y * K, ux = Math.cos(S.ang), uy = Math.sin(S.ang), nx = -uy, ny = ux, R = W * K * 2;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#05040a"; c.fillRect(0, 0, W * K, H * K);
    for (const side of [1, -1]) {
      c.save(); c.beginPath();
      c.moveTo(cx - ux * R, cy - uy * R); c.lineTo(cx + ux * R, cy + uy * R); c.lineTo(cx + ux * R + nx * R * side, cy + uy * R + ny * R * side); c.lineTo(cx - ux * R + nx * R * side, cy - uy * R + ny * R * side); c.closePath(); c.clip();
      c.drawImage(this.snap, nx * d * side + ux * d * side * 0.6, ny * d * side + uy * d * side * 0.6);
      c.restore();
    }
    c.globalCompositeOperation = "lighter"; c.strokeStyle = `rgba(220,250,255,${(0.9 * (1 - k)).toFixed(3)})`; c.lineWidth = (2 + 5 * open) * K / 2; c.shadowColor = "#9ff"; c.shadowBlur = 20 * K;
    c.beginPath(); c.moveTo(cx - ux * R, cy - uy * R); c.lineTo(cx + ux * R, cy + uy * R); c.stroke();
    c.restore();
  }
  // 黑白衝擊幀：大招命中的前幾格，整個畫面變成白底黑剪影（動畫常見的「閃一下」）
  drawImpact(c) {
    if (!this.ink) { this.ink = document.createElement("canvas"); this.ink.width = W * K; this.ink.height = H * K; }
    const I = this.ink.getContext("2d"), flip = this.impact < 0.035;
    I.setTransform(1, 0, 0, 1, 0, 0); I.globalCompositeOperation = "source-over"; I.clearRect(0, 0, W * K, H * K); I.drawImage(this.layer, 0, 0);
    I.globalCompositeOperation = "source-in"; I.fillStyle = flip ? "#ffffff" : "#0a0a12"; I.fillRect(0, 0, W * K, H * K);
    c.fillStyle = flip ? "#0a0a12" : "#f4f1ea"; c.fillRect(0, 0, W * K, H * K);
    c.fillStyle = flip ? "#ffffff" : "#0a0a12"; c.fillRect(0, (FLOOR + 1) * K, W * K, K);
    c.drawImage(this.ink, 0, 0);
    this.drawStamps(c);
  }
  // 背景氣氛：燈籠會閃、地上飄火星（拍子越快、拼刀時越多）
  drawAmbient(c) {
    if (this.reduce) return;
    const t = this.amb ?? 0;
    c.save(); c.setTransform(K, 0, 0, K, 0, 0); c.globalCompositeOperation = "lighter";
    const fl = 0.75 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.05;
    for (const lx of [40, 280]) { const g = c.createRadialGradient(lx, 41, 2, lx, 41, 38); g.addColorStop(0, `rgba(255,150,80,${(0.35 * fl).toFixed(3)})`); g.addColorStop(1, "rgba(255,120,60,0)"); c.fillStyle = g; c.fillRect(lx - 40, 0, 80, 90); }
    const hot = Math.min(1, Math.max(0, (0.62 - this.tempo) / 0.32)) + this.dim;
    for (const [i, e] of this.embers.entries()) {
      if (i > 10 + hot * 16) break;
      const a = 0.35 + 0.35 * Math.sin(t * 5 + e.ph);
      c.fillStyle = `rgba(255,${150 + (i % 3) * 30},90,${a.toFixed(3)})`; c.beginPath(); c.arc(e.x, e.y, e.s, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  drawSpeed(c) {
    c.save(); c.setTransform(K, 0, 0, K, 0, 0); c.globalCompositeOperation = "lighter";
    const cx = this.px, cy = this.py, n = 46;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05), r0 = rnd(70, 120), r1 = r0 + rnd(60, 160);
      c.strokeStyle = `rgba(255,255,255,${(this.speed * rnd(0.08, 0.22)).toFixed(3)})`; c.lineWidth = rnd(0.5, 1.6);
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.7); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.7); c.stroke();
    }
    c.restore();
  }
  // 大字印章：斬／碎／破／K.O.／拼刀！從大砸到小、抖一下、淡出
  drawStamps(c) {
    for (const s of this.stamps) {
      const t = s.max - s.life, k = Math.min(1, t / 0.12), sc = 2.4 - 1.4 * ease.out(k), al = s.life < 0.25 ? s.life / 0.25 : 1;
      c.save(); c.setTransform(K, 0, 0, K, 0, 0);
      c.translate(s.x + (k < 1 ? rnd(-2, 2) : 0), s.y); c.scale(sc, sc); c.rotate(-0.08); c.globalAlpha = al;
      {
        c.font = `900 ${s.size}px "Noto Serif TC","Songti TC","PingFang TC","Microsoft JhengHei",serif`; c.textAlign = "center"; c.textBaseline = "middle";
        c.lineJoin = "round"; c.lineWidth = s.size * 0.16; c.strokeStyle = "#0a0710"; c.strokeText(s.txt, 0, 0);
        c.shadowColor = s.c; c.shadowBlur = 14 * K; c.fillStyle = s.c; c.fillText(s.txt, 0, 0);
        c.shadowBlur = 0; c.fillStyle = "#ffffff"; c.globalAlpha = al * 0.55; c.fillText(s.txt, 0, -s.size * 0.04);
      }
      c.restore();
    }
  }
  // 拼刀五刀計分：兩人頭上一排燈（橘＝P1、綠＝P2、白＝刀碰刀、灰＝都沒出）
  drawCutUI(c) {
    const u = this.cutUI; if (!u) return;
    c.save(); c.setTransform(K, 0, 0, K, 0, 0);
    const y = FLOOR - 60, gap = 14, x0 = W / 2 - (u.n - 1) * gap / 2;
    c.fillStyle = "rgba(6,8,16,.7)"; c.fillRect(x0 - 12, y - 7, (u.n - 1) * gap + 24, 14);
    for (let i = 0; i < u.n; i++) {
      const r = u.res[i], col = r === 0 ? COLORS[0].main : r === 1 ? COLORS[1].main : r === "draw" ? "#fff3c4" : r === "none" ? "#555c6b" : "#2a3142";
      c.fillStyle = col; c.shadowColor = col; c.shadowBlur = r === 0 || r === 1 ? 8 * K : 0;
      c.save(); c.translate(x0 + i * gap, y); c.rotate(Math.PI / 4); c.fillRect(-3.5, -3.5, 7, 7); c.restore();
    }
    c.restore();
  }

  drawShadow(L, a) { L.fillStyle = "rgba(0,0,0,.45)"; const s = Math.max(0.35, 1 - a.lift / 60); L.beginPath(); L.ellipse(a.x, FLOOR + 1, 12 * s, 2.5 * s, 0, 0, Math.PI * 2); L.fill(); }
  drawAura(L, a) {
    const c = COLORS[a.i].glow, p = 0.6 + 0.4 * Math.sin((this.amb ?? 0) * 14 + a.i);
    L.save(); L.globalCompositeOperation = "lighter";
    const cy = FLOOR - 18 - a.lift, g = L.createRadialGradient(a.x, cy, 2, a.x, cy, 26);
    g.addColorStop(0, hexA("#ffffff", 0.18 * a.aura * p)); g.addColorStop(0.5, hexA(c, 0.16 * a.aura * p)); g.addColorStop(1, hexA(c, 0));
    L.fillStyle = g; L.fillRect(a.x - 30, FLOOR - 50 - a.lift, 60, 56);
    L.restore();
  }

  sprite(L, i, anim, f, x, lift, face, sx = 1, sy = 1, rot = 0, tint = null, alpha = 1) {
    const img = sheetOf(i, anim.s), offY = anim.offY ? anim.offY[f] || 0 : 0;
    L.save(); L.globalAlpha = alpha; L.translate(Math.round(x * K) / K, Math.round((FLOOR - lift + offY) * K) / K); L.rotate(rot); L.scale(face * sx, sy);
    if (img) L.drawImage(tint ? tinted(img, tint) : img, f * CELL + 1, anim.row * CELL + 1, FR, FR, -PIV[0], -PIV[1], FR, FR);
    else { L.fillStyle = tint || COLORS[i].main; L.fillRect(-7, -30, 14, 30); L.fillRect(-5, -38, 10, 8); L.fillRect(4, -24, 10 + (anim.contact ? 8 : 0), 4); }
    L.restore();
  }
  drawActor(L, a) {
    for (const g of a.ghosts) this.sprite(L, a.i, g.anim, g.f, g.x, g.lift, a.face, 1, 1, g.rot, COLORS[a.i].ghost, (g.life / g.max) * 0.5);
    const f = a.frame();
    this.sprite(L, a.i, a.anim, f, a.x, a.lift, a.face, a.sx, a.sy, a.rot);
    if (a.flash > 0) this.sprite(L, a.i, a.anim, f, a.x, a.lift, a.face, a.sx, a.sy, a.rot, "#ffffff", Math.min(1, a.flash * 10));
    // 訓練場：木樁先亮招（頭上一直掛著，判定就收）
    if (this.tell && this.tell.who === a.i) this.badge(L, a.home, FLOOR - 58 - Math.sin((this.amb ?? 0) * 6) * 1.5, this.tell.g, false, 1, 1);
    // 亮招牌子：判定一瞬間從頭上彈出兩邊出的招
    const b = this.badges;
    if (b && b.t < 0.9) {
      const k = Math.min(1, b.t / 0.08), y = FLOOR - 58 - ease.back(k) * 6 - (b.t > 0.6 ? (b.t - 0.6) * 30 : 0);
      const al = b.t > 0.6 ? Math.max(0, 1 - (b.t - 0.6) / 0.3) : 1;
      if (b.picks[a.i] !== undefined) this.badge(L, a.home, y, b.picks[a.i], b.win === a.i, al, 0.6 + 0.4 * ease.back(k));
    }
  }
  badge(L, x, y, g, win, al, sc) {
    L.save(); L.globalAlpha = al; L.translate(x, y); L.scale(sc, sc);
    const col = g ? GCOL[g] : "#8592A4";
    if (g) { L.save(); L.globalCompositeOperation = "lighter"; L.shadowColor = col; L.shadowBlur = 10 * K; L.fillStyle = hexA(col, 0.35); L.beginPath(); L.arc(0, 0, 12, 0, Math.PI * 2); L.fill(); L.restore(); }
    L.fillStyle = "#0b0f1c"; L.beginPath(); L.arc(0, 0, 11, 0, Math.PI * 2); L.fill();
    L.lineWidth = win ? 2.5 : 1.5; L.strokeStyle = win ? "#fff3c4" : col; L.stroke();
    L.font = "14px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif"; L.textAlign = "center"; L.textBaseline = "middle";
    L.fillStyle = "#fff"; L.fillText(g ? { rock: "✊", scissors: "✌️", paper: "✋" }[g] : "？", 0, 1);
    L.restore();
  }
  drawCracks(L) {
    for (const cr of this.cracks) {
      const k = 1 - cr.life / cr.max, hot = Math.max(0, 1 - k * 3), al = cr.life < 0.5 ? cr.life / 0.5 : 1;
      L.save(); L.lineCap = "round";
      L.globalAlpha = al * 0.9; L.strokeStyle = "#07060b"; L.lineWidth = 1.6;
      L.beginPath(); for (const [a, b, c2, d] of cr.segs) { L.moveTo(a, b); L.lineTo(c2, d); } L.stroke();
      if (hot > 0) { L.globalCompositeOperation = "lighter"; L.shadowColor = cr.c; L.shadowBlur = 8 * K; L.strokeStyle = hexA(cr.c, hot); L.lineWidth = 0.8; L.beginPath(); for (const [a, b, c2, d] of cr.segs) { L.moveTo(a, b); L.lineTo(c2, d); } L.stroke(); }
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
    }
    for (const p of this.parts) {
      if (p.glow) continue;
      L.globalAlpha = Math.min(1, p.life / p.max * 1.6); L.fillStyle = p.c;
      if (p.rock) { L.save(); L.translate(p.x, p.y); L.rotate(p.rot); L.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.8); L.fillStyle = "rgba(0,0,0,.35)"; L.fillRect(-p.s / 2, p.s * 0.1, p.s, p.s * 0.3); L.restore(); }
      else L.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    L.globalAlpha = 1;
  }
  // 發光層：用「加亮」疊上去，刀光、震波、火花才會有霓虹感
  drawGlow(L) {
    L.save(); L.globalCompositeOperation = "lighter"; L.lineCap = "round";
    for (const f of this.glow) {
      const k = 1 - f.life / f.max;
      if (f.kind === "slash") {
        // 刀光：一條從細到粗再到細的光刃，先「唰」地長出來，尾巴再追上去消失
        const head = Math.min(1, k / 0.3), tail = Math.max(0, (k - 0.2) / 0.8), wv = f.w * (1 - k * 0.5);
        const a0 = -f.len / 2 + f.len * ease.out(tail), a1 = -f.len / 2 + f.len * ease.out(head);
        if (a1 - a0 < 0.5) continue;
        L.save(); L.translate(f.x, f.y); L.rotate(f.ang);
        const lens = w => { L.beginPath(); L.moveTo(a0, 0); L.quadraticCurveTo((a0 + a1) / 2, -w, a1, 0); L.quadraticCurveTo((a0 + a1) / 2, w * 0.35, a0, 0); L.closePath(); };
        L.shadowColor = f.c; L.shadowBlur = 12 * K; L.globalAlpha = 0.85 * (1 - k * 0.6); L.fillStyle = f.c; lens(wv * 1.8); L.fill();
        L.shadowBlur = 0; L.globalAlpha = 1 - k * 0.5; L.fillStyle = "#ffffff"; lens(wv * 0.7); L.fill();
        L.restore();
      } else if (f.kind === "shock") {
        const e = ease.out(k), r = f.r * (0.15 + e * 0.85);
        L.globalAlpha = (1 - k) * 0.9; L.strokeStyle = f.c; L.lineWidth = 4 * (1 - k) + 0.6; L.shadowColor = f.c; L.shadowBlur = 10 * K;
        L.beginPath(); L.ellipse(f.x, f.y, r, r * f.flat, 0, 0, Math.PI * 2); L.stroke(); L.shadowBlur = 0;
      } else if (f.kind === "wind") {
        const e = ease.out(k), x = f.x + f.face * f.d * e;
        L.globalAlpha = (1 - k) * 0.8; L.strokeStyle = f.c; L.lineWidth = 2.2 * (1 - k) + 0.5; L.shadowColor = f.c; L.shadowBlur = 8 * K;
        L.beginPath(); L.ellipse(x, f.y, f.r * 0.35, f.r, 0, f.face > 0 ? -Math.PI / 2 : Math.PI / 2, f.face > 0 ? Math.PI / 2 : Math.PI * 1.5); L.stroke(); L.shadowBlur = 0;
      } else if (f.kind === "burst") {
        L.save(); L.translate(f.x, f.y); L.globalAlpha = 1 - k; L.strokeStyle = "#fff"; L.lineWidth = 2.5 * (1 - k) + 0.5;
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + i * 0.3, r0 = f.r * (0.2 + k * 0.6), r1 = f.r * (0.45 + k * (0.55 + (i % 3) * 0.2)); L.beginPath(); L.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); L.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); L.stroke(); }
        const g = L.createRadialGradient(0, 0, 0, 0, 0, f.r * 0.6); g.addColorStop(0, hexA("#ffffff", 0.9 * (1 - k))); g.addColorStop(0.4, hexA(f.c, 0.6 * (1 - k))); g.addColorStop(1, hexA(f.c, 0));
        L.globalAlpha = 1; L.fillStyle = g; L.beginPath(); L.arc(0, 0, f.r * 0.6, 0, Math.PI * 2); L.fill();
        L.restore();
      } else if (f.kind === "ribbon") {
        L.shadowColor = f.c; L.shadowBlur = 12 * K; L.globalAlpha = 0.9 * (1 - k * 0.7); L.fillStyle = f.c; ribbonPath(L, f, k, 1, 0); L.fill();
        L.shadowBlur = 0; L.globalAlpha = 1 - k * 0.6; L.fillStyle = f.core ?? "#fff"; ribbonPath(L, f, k, 0.42, 0); L.fill();
      } else if (f.kind === "cross") {
        L.save(); L.translate(f.x, f.y); L.globalAlpha = 1 - k; L.fillStyle = "#fff"; L.shadowColor = "#fff3c4"; L.shadowBlur = 10 * K;
        for (const r of [0.7, -0.7]) { L.save(); L.rotate(r); L.fillRect(-40 * (0.5 + k), -1.5 * (1 - k) - 0.5, 80 * (0.5 + k), 3 * (1 - k) + 1); L.restore(); }
        L.restore();
      }
    }
    for (const p of this.parts) {
      if (!p.glow) continue;
      L.globalAlpha = Math.min(1, p.life / p.max * 1.6); L.fillStyle = p.c; L.strokeStyle = p.c;
      if (p.leaf) { L.save(); L.translate(p.x, p.y); L.rotate(p.rot); L.beginPath(); L.ellipse(0, 0, 2.4, 0.9, 0, 0, Math.PI * 2); L.fill(); L.restore(); }
      else { const v = Math.hypot(p.vx, p.vy) || 1; L.lineWidth = 1.2; L.beginPath(); L.moveTo(p.x, p.y); L.lineTo(p.x - (p.vx / v) * p.len, p.y - (p.vy / v) * p.len); L.stroke(); }
    }
    L.restore();
  }
  // 大片白色刀光（像影片那種整片「唰」過去的月牙）：石頭＝由上往下砸的大弧、剪刀＝兩道交叉細刃、布＝往前推的掌風
  drawSmear(L, f, k) {
    const e = ease.out(Math.min(1, k * 1.6)), fade = 1 - Math.max(0, (k - 0.35) / 0.65), R = f.big ? 34 : 26;
    L.save(); L.translate(f.x - f.face * 8, f.y); L.scale(f.face, 1); L.globalAlpha = fade;
    L.shadowColor = GLOW[f.g] ?? "#fff"; L.shadowBlur = 10 * K;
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
    const g = x.createLinearGradient(0, 0, 0, FLOOR); g.addColorStop(0, "#0b1020"); g.addColorStop(0.6, "#1d2740"); g.addColorStop(1, "#2a3752"); x.fillStyle = g; x.fillRect(0, 0, W, FLOOR);
    // 道場牆板
    for (let i = 0; i < 9; i++) { const px = 6 + i * 38; x.fillStyle = i % 2 ? "#1c263a" : "#202b41"; x.fillRect(px, 24, 34, FLOOR - 24); x.fillStyle = "#2f3e57"; x.fillRect(px, 24, 34, 1.5); x.fillStyle = "#121a29"; x.fillRect(px + 33, 24, 1, FLOOR - 24); }
    // 中間的大圓窗＋月光
    const mg = x.createRadialGradient(W / 2, 62, 4, W / 2, 62, 44); mg.addColorStop(0, "rgba(200,220,255,.28)"); mg.addColorStop(0.55, "rgba(120,150,220,.12)"); mg.addColorStop(1, "rgba(120,150,220,0)");
    x.fillStyle = mg; x.fillRect(W / 2 - 50, 10, 100, 110);
    x.strokeStyle = "#3a4a66"; x.lineWidth = 2; x.beginPath(); x.arc(W / 2, 62, 30, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = "rgba(58,74,102,.8)"; x.lineWidth = 1; for (const d of [-15, 0, 15]) { x.beginPath(); x.moveTo(W / 2 + d, 33); x.lineTo(W / 2 + d, 91); x.stroke(); x.beginPath(); x.moveTo(W / 2 - 29, 62 + d); x.lineTo(W / 2 + 29, 62 + d); x.stroke(); }
    x.fillStyle = "#0e1420"; x.fillRect(0, 18, W, 6);
    x.fillStyle = "#796047"; x.fillRect(0, FLOOR - 10, W, 2);
    // 燈籠
    for (const lx of [40, 280]) { x.fillStyle = "#3a1c16"; x.fillRect(lx - 1, 24, 2, 10); x.fillStyle = "#c2452f"; x.beginPath(); x.ellipse(lx, 41, 7, 8, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = "#ffb070"; x.beginPath(); x.ellipse(lx, 41, 4, 5.5, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = "#3a1c16"; x.fillRect(lx - 4, 32, 8, 2); x.fillRect(lx - 4, 48, 8, 2); }
    const lg = x.createRadialGradient(W / 2, 40, 10, W / 2, 60, 200); lg.addColorStop(0, "rgba(255,220,160,.14)"); lg.addColorStop(1, "rgba(255,220,160,0)"); x.fillStyle = lg; x.fillRect(0, 0, W, FLOOR);
    // 光亮地板（倒影畫在這上面）
    const fg = x.createLinearGradient(0, FLOOR, 0, H); fg.addColorStop(0, "#2a3247"); fg.addColorStop(1, "#0b0f18"); x.fillStyle = fg; x.fillRect(0, FLOOR, W, H - FLOOR);
    const sp = x.createRadialGradient(W / 2, FLOOR + 4, 4, W / 2, FLOOR + 4, 120); sp.addColorStop(0, "rgba(255,230,190,.12)"); sp.addColorStop(1, "rgba(255,230,190,0)"); x.fillStyle = sp; x.fillRect(0, FLOOR, W, H - FLOOR);
    x.fillStyle = "#8495A6"; x.fillRect(0, FLOOR, W, 0.7);
    x.fillStyle = "rgba(255,255,255,.035)"; for (let yy = FLOOR + 6; yy < H; yy += 7) x.fillRect(0, yy, W, 0.5);
    return c;
  }
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

export { BEATS };
