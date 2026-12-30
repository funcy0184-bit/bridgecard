// 地下賭場｜升級瞬間：三選一 → 定格變身 → 道場示範與試打 → 下一戰開場真的用一次。
// 道場就是一場不會結束的對打：對手換成木人樁、雙方血量一直補滿，離開就清乾淨。
import { hookOnce } from './hooks.js';

// 每一招的示範。near＝開場站多遠；seq 用空白隔開：
//   K 點按、K.9 按住 0.9 秒；前面加 b／f／d／u＝往後／前／下／上；> 走到對手面前；.4 等 0.4 秒；!J 木人出拳
// tip 裡的 {J}{K}{L}{S} 會換成鍵名（手機換成按鈕名）
export const DEMOS = {
  summon: { near: 200, seq: 'K .9 > J J J', tip: '按 {K} 叫影獸，再上去用 {J} 一起打' },
  alley: { near: 150, seq: 'K .7 > J J .6 K .8 > J J J', tip: '按 {K} 叫影獸，牠會把人頂起來，再用 {J} 接' },
  crow: { near: 90, seq: '> J J J .06 K 1.5', tip: '{J} 三連把人打飛，趁他還在空中馬上按 {K}' },
  grudge: { near: 110, seq: 'K .5 !J .3 !J .5 > J J J', tip: '按 {K} 叫影獸去擋拳，被打死會把氣還你' },
  pincer: { near: 130, seq: 'K 1 > J J J', tip: '先按 {K} 叫影獸，{J} 第三拳時牠會閃到對手旁邊' },
  giant: { near: 330, seq: 'K2.3 1.6', tip: '按住 {K} 蓄到滿再放開' },
  core: { near: 170, seq: 'K1.2 .5 > J1', tip: '按住 {J} 或 {K} 蓄力，放開就轟出去' },
  armor: { near: 74, seq: 'J.75+!J .5 J.75+!J', tip: '按住 {J} 蓄力，挨拳也不會斷' },
  iron: { near: 100, seq: 'L.8 .5 > L.8', tip: '按住 {L} 蓄力，放開震開周圍' },
  thermal: { near: 120, seq: 'J.8 .3 > J.5', tip: '按住 {J} 蓄滿打中，馬上再蓄一次會快很多' },
  meteor: { near: 300, seq: 'fS.9 .7', tip: '往前加按住 {S}，放開就撞過去', touch: '這招要按住鍵盤的 Shift；手機上比賽時電腦會幫你用' },
  shatter: { near: 300, seq: 'K2.4 1.2', tip: '按住 {K} 蓄到滿，連後面的樓一起轟' },
  stone: { near: 130, seq: 'K .5 > J J J', tip: '按 {K} 叫石頭繞身，{J} 出拳就砸出去' },
  guard: { near: 74, seq: 'K .5 !J .5 !J .5 J J', tip: '按 {K} 叫石頭，站著讓木人打，石頭會幫你擋' },
  pillar: { near: 220, seq: 'K.8 .9 K.8', tip: '按住 {K} 一下再放開，石柱從地上竄出來' },
  slab: { near: 420, wall: 62, seq: 'J.9 1.2', tip: '面對牆按住 {J}，撕下牆板推過去' },
  tremor: { near: 200, seq: 'K .4 K .4 dK .4 K.8 1', tip: '先用下＋{K} 丟石頭在地上，再按住 {K} 出石柱引爆' },
  clamp: { near: 190, seq: 'K .35 K .35 K .5 bK 1', tip: '叫滿三顆石頭，再按後＋{K}' },
  mirror: { near: 62, seq: 'K .15 J.6 1.2', tip: '按 {K} 立鏡，按住 {J} 把人轟進鏡子彈回來' },
  nova: { near: 110, seq: 'K .4 K.5 .6', tip: '先按 {K} 立鏡，再按住 {K} 炸開' },
  smart: { near: 62, seq: 'K .15 J.6 1.2', tip: '立鏡後把人轟進去，彈出來會自己找目標' },
  warp: { near: 260, seq: 'K .12 bK .2 fS 1.2', tip: '前後各立一面鏡，往前推再點 {S} 衝進鏡子' },
  corridor: { near: 62, seq: 'K .12 bK .12 > J.5 1.6', tip: '前後各立一面鏡，按住 {J} 把人轟飛，他會在中間彈來彈去' },
  fire: { near: 110, seq: '> J J J .5', tip: '用 {J} 打中就會燒起來' },
  ice: { near: 110, seq: '> J J J .5', tip: '用 {J} 打中，對手的腳步會被凍慢' },
  bolt: { near: 110, seq: '> J J J .5', tip: '用 {J} 打中會多一段電擊' },
  wind: { near: 110, seq: '> J J J .5', tip: '用 {J} 打中，人會被吹得更遠' },
};

const ACT = { J: 'attack', K: 'skill', L: 'defend', S: 'dash', W: 'jump', E: 'interact' };
const DIR = { b: [-1, 0], f: [1, 0], d: [0, 1], u: [0, -1] };
export function parseSeq(seq) {
  return seq.split(' ').map(t => {
    if (t === '>') return { k: 'close', t: 0.9 };
    if (/^[.\d]+$/.test(t)) return { k: 'wait', t: Number(t) };
    const m = /^([bfdu]?)([JKLSWE])([.\d]+)?(\+!J)?$/.exec(t);
    if (m) return { k: 'act', a: ACT[m[2]], dir: DIR[m[1]] || [0, 0], t: m[3] ? Number(m[3]) : 0.05, hold: !!m[3], foe: !!m[4] };
    if (t === '!J') return { k: 'foe', t: 0.12 };
    throw new Error(`看不懂的示範動作：${t}`);
  });
}

// 照腳本按鍵：直接寫進電腦控制器的按鍵狀態，跟真人按一樣走完整的出招流程
export class Script {
  constructor(id, live = false) {
    this.steps = parseSeq(DEMOS[id].seq);
    if (live) while (this.steps.length > 1 && this.steps[this.steps.length - 1].k === 'wait') this.steps.pop();   // 收尾的停頓是示範用的，實戰站著會挨打
    this.live = live;        // 正式比賽開場用：不叫木人出拳
    this.i = 0; this.t = 0; this.wait = 0; this.down = false;
    this.done = false; this.foePunch = false;
  }
  step(ai, dt) {
    const f = ai.f, o = f.opp;
    ai._clear();
    if (this.done || !o) return;
    const s = this.steps[this.i], toward = Math.sign(o.x - f.x) || f.facing;
    if (!s) { this.done = true; return; }
    if (s.k === 'close' && Math.abs(o.x - f.x) < 74) { this._next(); return; }
    // 還在硬直就先等，不然按了也沒用；連打 J 不用等
    if (s.k === 'act' && !this.down && !f.canAct() && !((s.a === 'attack' || s.a === 'skill') && !s.hold && f.state === 'attack') && this.wait < 0.8) { this.wait += dt; return; }
    this.t += dt;
    if (s.k === 'close') ai.dx = toward;
    if (s.k === 'foe' && !this.live && !this.down) { this.down = true; this.foePunch = true; }
    if (s.k === 'act') {
      if (!this.down && s.foe && !this.live) this.foePunch = true;
      ai.dx = s.dir[0] * toward; ai.dy = s.dir[1];
      if (this.t <= s.t) { ai.state[s.a] = true; if (!this.down) ai.edges[s.a] = { a: s.a, x: ai.dx, y: ai.dy }; this.down = true; }
      else if (this.t > s.t + (s.hold ? 0.1 : 0.14)) this._next();   // 放開後留一小段，連按才分得開
      return;
    }
    if (this.t >= s.t) this._next();
  }
  _next() { this.i++; this.t = 0; this.wait = 0; this.down = false; if (this.i >= this.steps.length) this.done = true; }
}

// ───── 三選一 ─────
// 第一次只能學本命招，所以每張都是「本命招＋一樣別的」；之後優先給沒學過的。價錢照扣招式點，跟自己慢慢點一樣貴
export function rollFeatured(build, points, tuning, rng, options, stage = null) {
  const T = tuning.skills, tree = T.trees[build.archetype], core = tree[0], E = tuning.elements;
  const card = (kind, id, first) => {
    const n = build[kind === 'skill' ? 'skills' : 'elements'][id], c = (kind === 'skill' ? T : E).cost[n];
    return { kind, id, rank: n + 1, cost: c + (first ? T.cost[0] : 0), steps: [...(first ? [{ kind: 'skill', id: core.id }] : []), { kind, id }] };
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let pool;
  if (!build.skills[core.id]) {
    pool = [...tree.filter(s => s !== core && !s.need).map(s => card('skill', s.id, true)), ...Object.keys(E.list).map(id => card('element', id, true))];
  } else {
    const room = build.equip.includes(null);   // 兩格都滿了就不推新元素，學了也沒地方裝
    pool = options.filter(o => o.kind === 'skill' || (build.elements[o.id] ? build.equip.includes(o.id) : room)).map(o => card(o.kind, o.id));
  }
  const early = c => c.kind === 'skill' && stage && stage.walls === 'none' && tree.find(s => s.id === c.id).walls;   // 要拆牆才有用的招，等拆得動再推
  shuffle(pool = pool.filter(c => c.cost <= points && !early(c)));
  const out = [], take = f => { const i = pool.findIndex(f); if (i >= 0) out.push(pool.splice(i, 1)[0]); };
  take(c => c.kind === 'skill' && c.rank === 1);
  take(c => c.kind === 'element');
  while (out.length < 3 && pool.length) { const n = out.length; take(c => c.rank === 1); if (out.length === n) take(() => true); }
  return out;
}

// ───── 道場 ─────
export class Dojo {
  // ctx：{ g, pick, place()＝重新擺人, onUi(state) }
  constructor(ctx) {
    Object.assign(this, ctx);
    this.phase = 'freeze'; this.t = 0; this.dmg = 0; this.lastHp = null; this.idle = 0;
    const g = this.g;
    g._casinoDojo = this;
    installScripts(g);
    hookOnce(g.renderer, 'drawFighterWithMotion', 'dojo', function (orig, a) {
      const D = g._casinoDojo;
      return D && a[1] === g.fighters[1] ? drawWoodman(a[0], a[1], D.wood || 0) : orig.apply(this, a);
    });
    // 木頭不流血也不斷手；道場裡你也不會受傷
    if (g.brawlVfx) for (const n of ['spawnBloodSpit', 'pushTag']) hookOnce(g.brawlVfx, n, 'dojo', function (orig, a) { return g._casinoDojo ? undefined : orig.apply(this, a); });
    hookOnce(g, 'severLimb', 'dojo', function (orig, a) { return g._casinoDojo ? undefined : orig.apply(this, a); });
  }
  stop() { const g = this.g; g._casinoDojo = null; g._casinoScript = null; g.casinoHumanP1 = false; this.phase = 'off'; }

  demo() {
    this.place();
    this.phase = 'demo'; this.t = 0; this.dmg = 0; this.lastHp = null;
    this.g.casinoHumanP1 = false;
    this.g._casinoScript = new Script(this.pick.id);
    this.onUi('demo');
  }
  tryIt() {
    this.place();
    this.phase = 'try'; this.t = 0; this.dmg = 0; this.lastHp = null;
    this.g._casinoScript = null;
    this.g.casinoHumanP1 = true;
    this.onUi('try');
  }

  step(realDt) {
    const g = this.g, [a, b] = g.fighters;
    this.t += realDt;
    if (this.phase === 'freeze') { if (this.t >= 0.75) this.demo(); return; }
    // 木人不會倒、你也不會倒；氣一直是滿的
    const max = f => f.resolvedConfig?.combat?.hp || 1450;
    if (this.lastHp !== null && b.hp < this.lastHp) { this.dmg += this.lastHp - b.hp; this.idle = 0; } else this.idle += realDt;
    if (this.idle > 1.6 && this.phase === 'try') this.fresh = true;          // 停手一下，下次重新算傷害
    if (this.fresh && this.idle === 0) { this.dmg = this.lastHp - b.hp; this.fresh = false; }
    a.hp = max(a); b.hp = max(b); this.lastHp = b.hp;
    a.chakra = b.chakra = 100;
    g.matchElapsed = 0;
    this.wood = Math.max(0, (this.wood || 0) - realDt * 5);
    if (g._casinoScript?.foePunch) { g._casinoScript.foePunch = false; this.punch = 0.06; }
    // 打太遠就叫回來，不用追著木人跑
    if (this.phase === 'try' && Math.abs(b.x - a.x) > 640 && b.onGround && a.canAct()) { b.reset(a.x + (a.x > g.world.W / 2 ? -150 : 150), a.x > g.world.W / 2 ? 1 : -1); g.dustBurst?.(b.x, b.y, 10, 0.8); this.lastHp = null; }
    if (this.phase === 'demo' && ((g._casinoScript?.done && (this.after = (this.after || 0) + realDt) > 0.7) || this.t > 9)) { this.after = 0; this.tryIt(); }
  }
}

function installScripts(g) {
  if (g.ai?.[0]) hookOnce(g.ai[0], 'update', 'script', function (orig, a) {
    const S = g._casinoScript;
    if (S && !S.done) return S.step(this, a[0]);
    if (g._casinoDojo) return this._clear();
    return orig.apply(this, a);
  });
  if (g.ai?.[1]) hookOnce(g.ai[1], 'update', 'script', function (orig, a) {
    const D = g._casinoDojo;
    if (!D) return orig.apply(this, a);
    this._clear();
    if (D.punch > 0) { D.punch -= a[0]; this.state.attack = true; D.wood = 1; }
  });
}

// ───── 下一戰開場：對手露一個破綻，讓剛學的東西馬上上場 ─────
// at：最早幾秒；waitSec：等兩人走到示範的距離，最多再等這麼久；holdSec：破綻最長撐多久（打中就結束）
export const OPENER = { at: 1.1, waitSec: 2.2, stagger: 0.3, holdSec: 1.8, maxSec: 3.2 };
export class Opener {
  constructor(g, pick, title) { this.g = g; this.pick = pick; this.title = title; this.t = 0; this.on = false; installScripts(g); }
  stop() { if (this.g._casinoScript === this.s) this.g._casinoScript = null; this.off = true; }
  step(dt) {
    const g = this.g;
    if (this.off) return;
    if (g.mode !== 'fight' || g.casinoHumanP1) { this.stop(); return; }   // 玩家自己接手就不搶
    this.t += dt;
    const [a, o] = g.fighters, near = DEMOS[this.pick.id].near, gap = Math.abs(o.x - a.x);
    const ready = a.onGround && o.onGround && a.canAct() && gap <= near * 1.3 + 24 && gap >= Math.min(near * 0.5, 90);
    if (!this.on && this.t >= OPENER.at && (ready || this.t >= OPENER.at + OPENER.waitSec) && !a.ko && !o.ko) {
      this.on = true; this.t0 = this.t; this.hp = o.hp; this.ck = a.chakra; a.chakra = Math.max(a.chakra, 70);
      this.s = g._casinoScript = new Script(this.pick.id, true);
      o.move = null; o.launched = false; o.hitstun = Math.max(o.hitstun || 0, OPENER.stagger); o.setState('hitstun');
      g.fx?.text(o.x, o.y - 118, '破綻！', 40, '#ffb52e', 0.8, { priority: 2, dx: 0, dy: -0.3 });
      g.fx?.showBanner(this.title, '新本事第一次上場', a.ch.color, 1.2);
    }
    if (!this.on) return;
    if (o.state === 'hitstun' && o.hp >= this.hp && this.t - this.t0 < OPENER.holdSec) o.hitstun = Math.max(o.hitstun, OPENER.stagger);
    if (this.s.done || this.t - this.t0 > OPENER.maxSec) { a.chakra = Math.max(a.chakra, this.ck); this.stop(); }   // 第一次出招不花氣
  }
}

// 木人樁：柱身、兩根短臂、胸口靶心。被打飛時跟著角色一起轉
function drawWoodman(ctx, f, swing) {
  const lean = f.launched ? (f.spin || f.vx * 0.0012) : Math.max(-0.34, Math.min(0.34, f.vx * 0.0011)) + (f.state === 'hitstun' ? Math.sin(f.stT * 46) * 0.07 : 0);
  ctx.save();
  ctx.translate(f.x, f.y - (f.launched ? 44 : 0)); ctx.rotate(lean); if (f.launched) ctx.translate(0, 44);
  ctx.lineCap = ctx.lineJoin = 'round';
  const bar = (x0, y0, x1, y1, w, c) => { ctx.strokeStyle = '#1d120b'; ctx.lineWidth = w + 6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  const d = f.facing || -1, r = swing * 24;
  bar(-20, -3, 20, -3, 8, '#7a4c28');
  bar(0, -8, 0, -72, 20, '#b9793f');
  bar(0, -84, 0, -88, 19, '#c98a4c');
  bar(d * 6, -60, d * (28 + r), -64 + r * 0.3, 7, '#8d5a30'); bar(d * 6, -42, d * (24 + r * 0.6), -40, 7, '#8d5a30');
  ctx.strokeStyle = '#7f4d27'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, -20); ctx.lineTo(-5, -34); ctx.moveTo(5, -14); ctx.lineTo(5, -26); ctx.stroke();
  for (const [q, c] of [[11, '#f3ecd8'], [7, '#f0483e'], [3, '#f3ecd8']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, -54, q, 0, 7); ctx.fill(); }
  if (f.flash > 0) { ctx.globalAlpha = 0.7; bar(0, -8, 0, -88, 22, '#ffffff'); }
  ctx.restore();
}
