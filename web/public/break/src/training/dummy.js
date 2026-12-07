'use strict';
// =====================================================================
// 手感精修 O2：訓練假人（只在練習場；B 沒開 AI、沒選 Debug 動作時由這裡控制）
//   Tab  輪換四種模式：
//     1 COMBO   連段沙包：不受身；倒地躺 restSec（0.5 秒）才起身
//     2 TECH    自動受身：擊飛中快撞牆／撞地就受身
//     3 GUARD   自動防禦：全程按住 L；被打、破防後硬直一結束立刻重新舉手（threat() 給 HUD／之後的 AI 參考）
//     4 COUNTER 自動拼拳／反擊：對手在 counterRangePx 內出招 → 同步出拳去對碰；Y 切換「普通 J」／「蓄力 K」（蓄力＝跟著對手蓄、對手放就放）
//   R    瞬間重置：大樓全部復原、雙方回到黃金測試位置（A 在左、假人在右、假人背後貼一棟大樓）
//   T    在假人背後召喚一棟大樓（已經有大樓的地方不蓋）
//   左上 HUD：模式、連段數、最高速度、最後一次撞牆速度；連段結束後停留 hudHoldSec（2 秒）
// 數值：trackA.training
// 載入：一般 <script>（全域多出 TrainingDummy）；在 ai.js 之後、game.js 之前
// 正式模式（對戰／觀戰／標題）完全不經過這裡
// =====================================================================
const STUN_STATES = new Set(['hitstun', 'launched', 'knockdown', 'getup', 'embedded', 'tech']);
class TrainingDummy {
  static KEYS = ['restSec', 'hudHoldSec', 'goldenGapPx', 'goldenWallGapPx', 'counterRangePx', 'counterTapSec', 'guardRangePx', 'techLookSec', 'spawnGapCells', 'spawnWidthCells', 'spawnStoreys'];
  static MODES = ['COMBO', 'TECH', 'GUARD', 'COUNTER'];
  static NAMES = { COMBO: '連段沙包', TECH: '自動受身', GUARD: '自動防禦', COUNTER: '自動反擊' };
  static validate(t) {
    const p = t && t.trackA && t.trackA.training, bad = [];
    for (const k of TrainingDummy.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.training.${k}`);
    return bad;
  }
  constructor(g) {
    this.g = g; this.human = false; this.mode = 'COMBO'; this.counterCharged = false;
    this.hold = new Set(); this.q = [];
    this.stat = { combo: 0, maxSpeed: 0, wallSpeed: 0, holdT: 0, live: false };
  }
  get P() { return TUNE.trackA.training; }
  get f() { return this.g.fighters[1]; }
  get active() { const g = this.g; return g.playMode === 'practice' && !g.dbg.ai && !g.dbg.action; }
  // ---- 控制器介面（跟 AIController／HumanCtrl 一樣）----
  held(a) { return this.hold.has(a); }
  pressed(a, consume = true) {
    const lim = this.g.step - (C.BUFFER || 16);
    for (let i = 0; i < this.q.length; i++) if (this.q[i].a === a && this.q[i].s >= lim) return consume ? this.q.splice(i, 1)[0] : this.q[i];
    return false;
  }
  dirX() { return 0; }
  press(a) { this.q.push({ a, s: this.g.step, stamp: this.g.combatStamp, x: 0, y: 0 }); if (this.q.length > 16) this.q.shift(); }
  reset() { this.hold.clear(); this.q.length = 0; this.chargeT = 0; }

  // ---- 每個模擬步（B 的 ctrl 是這個時，game.tick 會叫）----
  update(dt) {
    const f = this.f, o = f.opp, P = this.P;
    f.knockdownT = this.mode === 'COMBO' ? P.restSec : undefined;
    if (f.launched || f.state === 'embedded') {
      this.hold.clear();
      if (this.mode === 'TECH' && f.techLock <= 0 && this.nearSurface(f)) this.press('block');
      return;
    }
    if (this.mode === 'GUARD') {
      // 全程按住 L；被打（硬直、破防）結束沒回到防禦 → 放開一步再按（重新觸發舉手）
      if (f.state === 'block' || f.state === 'blockstun' || !this.hold.has('block')) { if (!this.hold.has('block')) this.press('block'); this.hold.add('block'); }
      else if (!STUN_STATES.has(f.state)) this.hold.delete('block');
      return;
    }
    this.hold.delete('block');
    if (this.mode === 'COUNTER') this.counter(dt, f, o);
    else this.hold.delete('heavy');
  }
  nearSurface(f) {
    const w = this.g.world, t = this.P.techLookSec;
    return f.state === 'embedded' || f.vy > 280 && w.solidAt(f.x, f.y + f.vy * t) ||
      Math.abs(f.vx) > 520 && w.solidAt(f.x + f.vx * t + sgn(f.vx) * 16, f.y - 45);
  }
  // 對手正在打過來？（出招、蓄力、他的衝擊波、他丟過來的殘骸）
  threat(f, o) {
    const R = this.P.guardRangePx, near = Math.abs(o.x - f.x) < R && Math.abs(o.y - f.y) < R;
    if (near && (o.move || o.state === 'chargeHeavy' || o.state === 'attack')) return true;
    const g = this.g;
    if (g.shockwaves) for (const w of g.shockwaves.list) if (w.alive && w.owner === o && Math.abs(w.x - f.x) < R && Math.abs(w.y - (f.y - 40)) < R) return true;
    if (g.debris) for (const d of g.debris.items) if (d.on && d.thrown && d.owner === o && Math.abs(d.x - f.x) < R && Math.abs(d.y - (f.y - 40)) < R) return true;
    return false;
  }
  counter(dt, f, o) {
    const P = this.P, near = Math.abs(o.x - f.x) < P.counterRangePx && Math.abs(o.y - f.y) < P.counterRangePx;
    if (this.counterCharged) {
      // 蓄力反擊：對手開始蓄就跟著蓄，對手放開（不再蓄）就放；對手直接出快招＝短按 K（至少按 counterTapSec）
      if (this.hold.has('heavy')) {
        this.chargeT = (this.chargeT || 0) + dt;
        if (o.state !== 'chargeHeavy' && this.chargeT >= P.counterTapSec - 1e-9) { this.hold.delete('heavy'); this.chargeT = 0; }
        return;
      }
      if (!f.move && near && (o.state === 'chargeHeavy' || o.move && !o.move.activeOn)) { this.hold.add('heavy'); this.chargeT = 0; }
      return;
    }
    this.hold.delete('heavy');
    if (near && o.move && !o.move.activeOn && !f.move) this.press('light');
  }

  // ---- 按鍵（練習場、開打中）----
  key(code) {
    if (this.g.playMode !== 'practice' || !['fight', 'ko'].includes(this.g.mode)) return false;
    if (code === 'Tab') { this.mode = TrainingDummy.MODES[(TrainingDummy.MODES.indexOf(this.mode) + 1) % 4]; this.reset(); this.toast(); return true; }
    if (code === 'KeyY') { this.counterCharged = !this.counterCharged; this.reset(); this.toast(); return true; }
    if (code === 'KeyR') { this.goldenReset(); return true; }
    if (code === 'KeyT') { this.spawnBehind(); return true; }
    return false;
  }
  label() { return `假人：${TrainingDummy.NAMES[this.mode]}` + (this.mode === 'COUNTER' ? (this.counterCharged ? '（蓄力 K）' : '（普通 J）') : ''); }
  toast() { const f = this.f; if (this.g.fx) this.g.fx.text(f.x, f.y - 150, this.label(), 22, '#ffd400', 0.9, { rot: 0 }); }

  // R：大樓復原、黃金測試位置
  goldenReset() {
    const g = this.g, P = this.P, [a, b] = g.fighters, CELL = C.CELL;
    g.resetArena();
    let bld = g.world.buildings.find(x => x.door !== 'L' && x.door !== 'both' && x.c0 * CELL > 1200 && x.c0 * CELL < C.COLS * CELL - 1200);
    let bx = bld ? bld.c0 * CELL - P.goldenWallGapPx : 3200;
    a.reset(bx - P.goldenGapPx, 1); b.reset(bx, -1);
    if (!bld) this.spawnBehind();
    a.combo = b.combo = 0; this.reset(); this.stat = { combo: 0, maxSpeed: 0, wallSpeed: 0, holdT: 0, live: false };
    for (const ai of g.ai) ai.reset(); g.input.clear();
    g.hitstopT = 0; g.slowT = 0; g.acc = 0; g.cam.tr = g.cam.punch = 0; g.cam.snap();
    if (g.fx) g.fx.text(b.x, b.y - 170, '重置', 26, '#ffffff', 0.6, { rot: 0 });
    return { a: a.x, b: b.x, building: bld ? bld.id : null };
  }
  // T：假人背後（離 A 遠的那一邊）蓋一棟
  spawnBehind() {
    const g = this.g, P = this.P, w = g.world, b = this.f, a = b.opp, CELL = C.CELL;
    const dir = b.x >= a.x ? 1 : -1, wid = P.spawnWidthCells, col = Math.floor(b.x / CELL);
    const c0 = dir > 0 ? col + P.spawnGapCells : col - P.spawnGapCells - wid + 1, c1 = c0 + wid - 1;
    const top = 79 - C.STOREY * P.spawnStoreys - 5;
    if (c0 < 3 || c1 > C.COLS - 4) return null;
    for (let r = top; r < 80; r++) for (let c = c0 - 1; c <= c1 + 1; c++) { const i = r * C.COLS + c; if (w.bid[i] || (w.mat[i] && r < 79)) { this.say('這裡蓋不下'); return null; } }
    w.addBuilding({ c0, w: wid, n: P.spawnStoreys, style: 'office', door: dir > 0 ? 'L' : 'R' }, seeded(9000 + w.buildings.length));
    const id = w.buildings.length;
    for (let i = 0; i < w.N; i++) if (w.bid[i] === id && w.mat[i]) { w.hp[i] = MATS[w.mat[i]].hp; if (g.cityOriginal) g.cityOriginal[i] = w.mat[i]; }
    w.dirty.fill(1); w.structDirty = true;
    this.say('召喚大樓');
    return w.buildings[id - 1];
  }
  say(t) { const f = this.f; if (this.g.fx) this.g.fx.text(f.x, f.y - 150, t, 22, '#ffd400', 0.8, { rot: 0 }); }

  // ---- HUD（每個畫面幀）----
  frame(real) {
    const g = this.g, el = typeof document !== 'undefined' && document.getElementById('trainHud');
    const show = g.playMode === 'practice' && ['intro', 'fight', 'ko'].includes(g.mode);
    if (el) el.hidden = !show;
    if (!show) return;
    const b = this.f, s = this.stat, sp = Math.hypot(b.vx, b.vy);
    if (b.combo > 0) {
      if (!s.live) { s.live = true; s.maxSpeed = 0; s.wallSpeed = 0; }
      s.combo = b.combo; s.holdT = this.P.hudHoldSec;
      if (b.launched) s.maxSpeed = Math.max(s.maxSpeed, sp);
      if (b.lastWallT !== undefined && b.lastWallT > (s.wallSeen ?? -1)) { s.wallSeen = b.lastWallT; s.wallSpeed = b.lastWallSp; }
    } else if (s.live) { s.live = false; }
    else if (s.holdT > 0) { s.holdT -= real; if (s.holdT <= 0) { s.combo = 0; s.maxSpeed = 0; s.wallSpeed = 0; } }
    if (el) {
      const on = this.active;
      const html = `<b>${on ? this.label() : '假人：AI／Debug 控制中'}</b><br>連段 <b>${s.combo}</b>　最高速度 <b>${Math.round(s.maxSpeed)}</b> px/s　撞牆 <b>${Math.round(s.wallSpeed)}</b> px/s<br><span>Tab 模式・Y 反擊類型・R 重置・T 召喚大樓</span>`;
      if (html !== this.lastHtml) { this.lastHtml = html; el.innerHTML = html; }   // 內容全是固定字串＋數字
    }
  }
}
if (typeof Tuning !== 'undefined') Tuning.validators.push(TrainingDummy.validate);
