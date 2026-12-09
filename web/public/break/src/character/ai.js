'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 11 AI：只看「延遲後的畫面資訊」（位置、狀態、招式起手），用跟玩家一樣的按鍵介面出招，不讀輸入
//    V4.4：三模式與拼拳傾向在 src/ai/ai-modes.js；這裡保留經典行為，模式沒處理的情況照舊
// =====================================================================
class AIController {
  constructor(g, f) { this.g = g; this.f = f; this.hold = new Set(); this.q = []; this.snaps = []; this.seq = []; this.think = 0.3; this.human = false;
    this.rng = Math.random; this.clashKey = null; this.clashPlan = null; this.clashLog = []; this.diving = false; this.act = null; }   // V4.4 模式／拼拳（src/ai/ai-modes.js）
  // V4.4 AI 模式（Debug 面板即時切換）：DUMMY 木樁、BRAWLER 熱血對轟、PHANTOM 立體鬼魅
  get mode() { return this.g.dbg.aiMode || 'BRAWLER'; }
  // V4.4 可變跳高：AI 按跳＝按住 jumpHoldSec（預設長按跳滿，跟改版前一樣）；之後的 AI 模式可以設 shortHop 改成短跳
  held(a) { return this.hold.has(a) || (a === 'jump' && this.g.time < (this.jumpUntil || 0)); }
  pressed(a, consume = true) { const q = this.q, lim = this.g.step - (a === 'jump' ? C.JUMP_BUFFER : C.BUFFER); for (let i = 0; i < q.length; i++) if (q[i].a === a && q[i].s >= lim) return consume ? q.splice(i, 1)[0] : q[i]; return false; }
  dirX() { return (this.hold.has('right') ? 1 : 0) - (this.hold.has('left') ? 1 : 0); }
  press(a) { if (a === 'jump') this.jumpUntil = this.g.time + (this.shortHop ? 0 : 0.5); this.q.push({ a, s: this.g.step, stamp: this.g.combatStamp, x: this.dirX(), y: Number(this.held('down')) - Number(this.held('up')) }); if (this.q.length > 16) this.q.shift(); }
  setDir(d) { this.hold.delete('left'); this.hold.delete('right'); if (d > 0) this.hold.add('right'); else if (d < 0) this.hold.add('left'); }
  after(t, fn) { this.seq.push({ t, fn }); }
  reset() { this.hold.clear(); this.q.length = 0; this.seq.length = 0; this.snaps.length = 0; this.think = 0.3; this.clashKey = null; this.clashPlan = null; this.diving = false; this.act = null; this.fin = null; this.finPlan = null; this.finCool = 0; this.dunking = false; this.navStuck = 0; this.navX = undefined; this.navBreach = null; this.navGiveUp = null; this.oppFloorY = undefined; this.oppFloorT = undefined; this.navDir = 0; this.navDigAt = null; this.finFails = 0; this.navPat = null; this.navPause = 0; this.navBackAt = null; }
  get aggro() { return this.g.dbg.aggro; }
  get react() { return this.aggro ? 0.1 : 0.17; }
  perceive() {
    const o = this.f.opp;
    const snapshot = { x: o.x, y: o.y, state: o.state, startup: o.move && !o.move.activeOn, move: o.move && o.move.id };
    this.snaps.push(snapshot);
    const delay = Math.ceil(this.react / C.DT);
    if (this.snaps.length > delay + 1) this.snaps.shift();
    return this.snaps.length > delay ? this.snaps[0] : null;
  }
  update(dt) {
    const f = this.f, o = this.perceive(), forced = f.idx === 1 ? this.g.dbg.action : '';
    for (let i = this.seq.length - 1; i >= 0; i--) {
      const s = this.seq[i]; s.t -= dt;
      if (s.t <= 0) { this.seq.splice(i, 1); s.fn(); }
    }
    // V4.4 物理拼拳：微時停中只照「可讀的傾向」硬頂或拉開（src/ai/ai-modes.js），不跑其他行為；結束後放開硬頂的 K
    if (f.state === 'clashFreeze') { this.seq.length = 0; AIModes.clashStep(this); return; }
    if (this.clashKey !== null) { this.hold.delete('heavy'); this.clashKey = null; }
    if (f.launched || f.state === 'embedded') {
      const w = this.g.world, t = 0.077;
      const near = f.state === 'embedded' || f.vy > 280 && w.solidAt(f.x, f.y + f.vy * t) ||
        Math.abs(f.vx) > 520 && w.solidAt(f.x + f.vx * t + sgn(f.vx) * 16, f.y - 45);
      if (near && f.techLock <= 0) this.press('block');
      return;
    }
    if (this.mode === 'DUMMY' && !forced) { this.hold.clear(); this.seq.length = 0; return; }   // V4.4 木樁：只受擊、會受身（上面那段）
    if (AINav.track(this, dt)) return;                // 按著方向卻沒前進＝卡牆；同一層追人前面是洞＝這一步起跳（src/ai/ai-nav.js）
    if (!forced && AIFinish.step(this, dt)) return;   // 對手臨界：走近、蓄滿 K／抓人灌籃去終結（src/ai/ai-finish.js）
    this.think -= dt;
    if (this.think > 0 || this.seq.length || !o) return;
    this.think = this.aggro ? 0.075 : 0.13;
    const hadBlock = this.hold.has('block');
    this.hold.clear();
    const dx = o.x - f.x, gap = Math.abs(dx), dir = sgn(dx);
    if (forced) {
      if (forced === 'dodge') { this.setDir(-dir); this.press('block'); }
      else if (forced === 'object') this.press('object');
      else if (forced === 'heavy') { this.hold.add('heavy'); this.after(0.85, () => this.hold.delete('heavy')); this.think = 1.15; }
      else {
        this.hold.add(forced);
        if (forced === 'block' && !hadBlock) this.press('block');
      }
      return;
    }
    if (f.state === 'chargeHeavy') return;
    this.act = null;
    if (AINav.think(this, o)) return;   // 繞路：下樓、上樓（地鐵口／破洞）、跳過或打穿擋路的牆
    if (AIModes.think(this, o, { dx, gap, dir, hadBlock })) return;   // V4.4 熱血對轟／立體鬼魅自己的招（src/ai/ai-modes.js）
    if (o.state === 'launched' && gap > C.CHASE.MIN_GAP && !f.carried) {
      this.setDir(dir); this.press('dash'); this.after(0.17, () => this.hold.add('light'));
      return;
    }
    if (f.carried) { this.setDir(dir); this.press('object'); return; }
    if (!this.aggro && o.startup && gap < 135) {
      if (Math.random() < 0.3) this.setDir(-dir);
      if (!hadBlock || this.dirX()) this.press('block');
      this.hold.add('block'); return;
    }
    if (gap > 125 && !this.aggro && Math.random() < 0.23 && this.g.debris.nearest(f)) {
      this.press('object'); return;
    }
    if (gap > 77) {
      this.setDir(dir);
      if (gap > 215 && f.cd.DASH <= 0) this.press('dash');
      if (o.y - f.y < -105 && f.onGround) this.press('jump');
      if (gap < 130 && this.aggro) this.hold.add('light');
      return;
    }
    if (o.y - f.y < -30) this.hold.add('up');
    if (!this.aggro && Math.random() < 0.2) {
      this.hold.add('heavy'); this.after(rnd(0.25, 0.85), () => this.hold.delete('heavy'));
    } else this.hold.add('light');
  }
}
