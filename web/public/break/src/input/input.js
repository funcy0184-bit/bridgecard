'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 02 輸入：鍵盤事件永遠即時記錄；按下事件以真實時間做緩衝（V4.3：135 ms；V4.4：跳只吃 100 ms）
// V4.4 閃避方向寬容：方向鍵放開後幾幀內按 L，那次 L 仍帶著剛放開的方向（煞車同時按 L 不會變成格擋）
// =====================================================================
const KEYMAP = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  ShiftLeft: 'dash', ShiftRight: 'dash', KeyJ: 'light', KeyK: 'heavy', KeyL: 'block', KeyE: 'object', KeyQ: 'summon', Space: 'jump',
};
class Input {
  constructor() {
    this.bindings = { ...KEYMAP }; this.sources = new Map(); this.key = new Set(); this.pad = new Set(); this.q = []; this.step = 0; this.capture = false; this.hooks = [];
    this.stamp = 0; this.bufferMs = TUNE.mobility.inputBufferMs;   // V4.3：緩衝用真實時間（毫秒）計，頓幀中照樣老化
    this.jumpBufferMs = TUNE.mobility.jumpBufferMs;                // V4.4：跳躍緩衝 100 ms
    this.dodgeGraceMs = TUNE.trackA.mobility.dodgeDirGraceFrames * 1000 / 60; this.releasedAt = Object.create(null);
    this.device = 'key'; this.tapA = null; this.tapT = -9; this.runDir = null;
    addEventListener('keydown', e => {
      for (const fn of this.hooks) if (fn(e) === false) return;
      const a = this.bindings[e.code];
      if (!a || !this.capture) return;
      if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) e.target.blur();
      e.preventDefault();
      if (e.repeat) return;
      this.device = 'key';
      this.setSource(e.code, a, true, e.timeStamp);
    });
    addEventListener('keyup', e => {
      if (this.sources.has(e.code)) { this.setSource(e.code, null, false, e.timeStamp); if (this.capture) e.preventDefault(); }
    });
    addEventListener('pointerup', e => this.setSource('Mouse' + e.button, null, false));
    addEventListener('pointercancel', e => {
      if (e.pointerType === 'mouse') { this.push('abort'); this.clearSources('Mouse'); }
    });
    addEventListener('blur', () => this.clear());
  }
  has(a) { return this.key.has(a) || this.pad.has(a) || (a === 'dash' && this.runDir !== null && this.has(this.runDir)); }
  // cancel：不是玩家自己放開（失焦、指標被系統取消）→ 不算「剛放開的方向」，不給閃避寬容
  setSource(code, action, on, stamp, cancel = false) {
    if (on) {
      const was = this.has(action);
      this.sources.set(code, action); this.key.add(action);
      if (!was) this.push(action, stamp);
    } else {
      const old = this.sources.get(code);
      this.sources.delete(code);
      if (![...this.sources.values()].includes(old)) { this.key.delete(old); if (!this.has(old)) this.released(old, stamp, cancel); }
    }
  }
  clearSources(prefix) {
    for (const code of this.sources.keys()) if (code.startsWith(prefix)) this.setSource(code, null, false, undefined, true);
  }
  push(a, stamp = performance.now()) {
    if (stamp > performance.timeOrigin) stamp -= performance.timeOrigin;
    // 因果：還沒處理的按鍵不可能早於「已經模擬過的最後一刻」。正式遊戲裡模擬只落後真實時間不到一步，這行不會生效；
    // 測試直接呼叫 tick 讓模擬時鐘跑在真實時間前面時，按鍵算在目前的模擬時刻，緩衝才會照 135 ms 正常計時
    stamp = Math.max(stamp, this.stamp);
    let x = Number(this.has('right')) - Number(this.has('left'));
    let y = Number(this.has('down')) - Number(this.has('up'));
    if (a === 'block') { if (!x) x = this.graceDir('right', 'left', stamp); if (!y) y = this.graceDir('down', 'up', stamp); }   // V4.4 閃避方向寬容
    this.q.push({ a, s: this.step, stamp, x, y }); if (this.q.length > 64) this.q.shift(); }
  // 方向鍵放開的時間（跟按下事件同一套時間軸）；cancel＝系統取消，不算放開（清掉舊紀錄）
  released(a, stamp = performance.now(), cancel = false) {
    if (a !== 'left' && a !== 'right' && a !== 'up' && a !== 'down') return;
    if (cancel) { delete this.releasedAt[a]; return; }
    if (stamp > performance.timeOrigin) stamp -= performance.timeOrigin;
    this.releasedAt[a] = Math.max(stamp, this.stamp);
  }
  // 剛放開（dodgeGraceMs 內）的方向：兩個都剛放開取比較晚放開的那個
  graceDir(pos, neg, stamp) {
    const rp = this.releasedAt[pos], rn = this.releasedAt[neg], ok = r => r !== undefined && stamp - r >= 0 && stamp - r <= this.dodgeGraceMs;
    if (ok(rp) && (!ok(rn) || rp >= rn)) return 1;
    if (ok(rn)) return -1;
    return 0;
  }
  // 同方向快速輸入兩次＝衝刺（鍵盤連點 A／D、搖桿左右輕推兩下都適用）；第二下按著不放就接著奔跑
  dirTap(a) {
    const now = performance.now();
    if (this.tapA === a && now - this.tapT < C.TOUCH.DTAP * 1000) { this.push('dash'); this.runDir = a; this.tapA = null; }
    else { this.tapA = a; this.tapT = now; }
  }
  // 觸控按鈕／搖桿：on＝按下（同時記一次「按下事件」）、off＝放開
  padSet(a, on, stamp, cancel = false) {
    this.device = 'touch';
    if (on) { if (!this.pad.has(a)) { const was = this.has(a); this.pad.add(a); if (!was) this.push(a, stamp); } }
    else { this.pad.delete(a); if (a === this.runDir) this.runDir = null; if (!this.has(a)) this.released(a, undefined, cancel); }
  }
  padPress(a) { this.device = 'touch'; this.push(a); }
  prune() { const lim = this.stamp - this.bufferMs; if (this.q.length && this.q[0].stamp < lim) this.q = this.q.filter(p => p.stamp >= lim); }
  clear() {
    this.sources.clear(); this.key.clear(); this.pad.clear(); this.q.length = 0;
    this.runDir = null; this.tapA = null; this.releasedAt = Object.create(null); this.push('abort');
  }
}
class HumanCtrl {
  constructor(input) { this.in = input; this.human = true; }
  get touch() { return this.in.device === 'touch'; }
  held(a) { return this.in.has(a); }
  pressed(a, consume = true) {
    // 有效＝在這一步之前按的（a 之外的未來輸入留給下一步），而且不超過緩衝時間；同一招取最舊的那筆
    const q = this.in.q, now = this.in.stamp, lim = now - (a === 'jump' ? this.in.jumpBufferMs : this.in.bufferMs);   // V4.4：跳只吃 100 ms
    for (let i = 0; i < q.length; i++) if (q[i].a === a && q[i].stamp >= lim && (a === 'abort' || q[i].stamp <= now)) return consume ? q.splice(i, 1)[0] : q[i];
    return false;
  }
  dirX() { return (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0); }
  update() {}
}
