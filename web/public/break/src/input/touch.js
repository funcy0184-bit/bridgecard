'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 02b 觸控：左手浮動八方向搖桿＋右手四顆戰鬥鍵（Pointer Events 多點觸控）
//   每根手指用 pointerId 各自追蹤＋pointer capture；pointercancel／失去捕捉／切出 App 一律當成放開，
//   不會讓角色卡在移動或蓄力。輸出跟鍵盤一樣的動作名稱，戰鬥邏輯不分裝置。
// =====================================================================
const TOUCH_BTN = { atk: 'light', def: 'block', jump: 'jump', object: 'object', summon: 'summon', dash: 'dash' };
class TouchPad {
  constructor(g) {
    this.g = g; this.in = g.input; this.el = document.querySelector('#pad'); this.on = false; this.active = false;
    this.zone = document.querySelector('#stickZone'); this.base = document.querySelector('#stickBase'); this.knob = document.querySelector('#stickKnob');
    this.st = { id: null, ox: 0, oy: 0, l: false, r: false, u: false, d: false, n: 0 };
    this.btn = {};
    for (const el of this.el.querySelectorAll('.tb')) {
      const k = el.dataset.k, b = this.btn[k] = { k, el, id: null, t0: 0, fired: false, cd: el.querySelector('.cd'), ring: el.querySelector('.ring'), tip: el.querySelector('.tip'), tipT: 0 };
      el.addEventListener('pointerdown', e => this.down(b, e));
      el.addEventListener('pointerup', e => this.up(b, e, false));
      el.addEventListener('pointercancel', e => this.up(b, e, true));
      el.addEventListener('lostpointercapture', e => this.up(b, e, true));
    }
    const z = this.zone;
    z.addEventListener('pointerdown', e => this.stickDown(e));
    z.addEventListener('pointermove', e => this.stickMove(e));
    z.addEventListener('pointerup', e => this.stickUp(e));
    z.addEventListener('pointercancel', e => this.stickUp(e));
    z.addEventListener('lostpointercapture', e => this.stickUp(e));
    // 擋掉瀏覽器手勢：捲動、雙擊縮放、長按選單、文字選取、iOS 雙指縮放
    for (const t of [this.el, g.canvas]) {
      for (const ev of ['contextmenu', 'selectstart', 'dblclick', 'gesturestart', 'gesturechange']) t.addEventListener(ev, e => e.preventDefault());
      t.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
      t.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    addEventListener('blur', () => this.releaseAll());
    this.restBase();
  }
  // 顯示／隱藏（戰鬥中才顯示；切到選單時全部放開）
  show(v, watch) {
    this.active = !!v && this.on; this.watch = !!watch; this.el.hidden = !this.active; this.el.classList.toggle('watch', this.watch);
    if (!this.active || this.watch) this.releaseAll();
  }
  enable() { if (this.on) return; this.on = true; document.body.classList.add('touch'); }
  releaseAll() {
    for (const b of Object.values(this.btn)) if (b.id !== null) this.finish(b, true);
    if (this.st.id !== null) this.stickRelease();
  }
  // ---------------- 搖桿 ----------------
  restBase() { this.base.style.left = ''; this.base.style.top = ''; this.base.classList.remove('live'); this.knob.style.transform = ''; }
  stickDown(e) {
    if (this.st.id !== null || !this.active || this.watch) return;
    e.preventDefault(); this.g.sfx.unlock();
    this.st.id = e.pointerId; try { this.zone.setPointerCapture(e.pointerId); } catch (_) { /* 有些瀏覽器在指標已離開時會丟錯，忽略 */ }
    const r = this.zone.getBoundingClientRect(), R = C.TOUCH.STICK_R;
    this.st.ox = clamp(e.clientX, r.left + R + 8, r.right - R - 8); this.st.oy = clamp(e.clientY, r.top + R + 8, r.bottom - R - 8);
    this.base.classList.add('live'); this.base.style.left = (this.st.ox - r.left) + 'px'; this.base.style.top = (this.st.oy - r.top) + 'px';
    this.stickMove(e);
  }
  stickMove(e) {
    const s = this.st; if (e.pointerId !== s.id) return;
    e.preventDefault();
    const R = C.TOUCH.STICK_R; let dx = e.clientX - s.ox, dy = e.clientY - s.oy, d = Math.hypot(dx, dy);
    if (d > R * 1.3) {                     // 手指拉太遠：底座跟著走，不用回中心也能換方向
      const k = (d - R * 1.3) / d; s.ox += dx * k; s.oy += dy * k; dx = e.clientX - s.ox; dy = e.clientY - s.oy; d = Math.hypot(dx, dy);
      const r = this.zone.getBoundingClientRect(); this.base.style.left = (s.ox - r.left) + 'px'; this.base.style.top = (s.oy - r.top) + 'px';
    }
    const n = Math.min(1, d / R), kx = d > R ? dx / d * R : dx, ky = d > R ? dy / d * R : dy;
    this.knob.style.transform = `translate(${kx.toFixed(1)}px,${ky.toFixed(1)}px)`;
    let l = false, r = false, u = false, dn = false;
    if (n > C.TOUCH.DEAD) {
      const sec = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7;   // 0 右、1 右下、2 下、3 左下、4 左、5 左上、6 上、7 右上
      r = sec === 0 || sec === 1 || sec === 7; l = sec >= 3 && sec <= 5; dn = sec >= 1 && sec <= 3; u = sec >= 5 && sec <= 7;
      if (u && n < C.TOUCH.UP) u = false;
    }
    s.n = n; this.setDir(l, r, u, dn);
  }
  // 手指真的離開（pointerup）才算放開方向；系統取消／失去捕捉／切出 App 不給閃避方向寬容（V4.4）
  stickUp(e) { if (e.pointerId !== this.st.id) return; this.stickRelease(e.type !== 'pointerup'); }
  stickRelease(cancel = true) { this.st.id = null; this.setDir(false, false, false, false, cancel); this.restBase(); }
  setDir(l, r, u, d, cancel = false) {
    const s = this.st, I = this.in, wasNeutral = !s.l && !s.r && !s.u && !s.d;
    if (r !== s.r) { I.padSet('right', r, undefined, cancel); if (r && (wasNeutral || s.d && !s.l)) I.dirTap('right'); }
    if (l !== s.l) { I.padSet('left', l, undefined, cancel); if (l && (wasNeutral || s.d && !s.r)) I.dirTap('left'); }
    if (u !== s.u) I.padSet('up', u, undefined, cancel);
    if (d !== s.d) I.padSet('down', d, undefined, cancel);
    s.l = l; s.r = r; s.u = u; s.d = d;
    this.base.dataset.dir = (u ? 'u' : d ? 'd' : '') + (l ? 'l' : r ? 'r' : '');
  }
  // ---------------- 四顆戰鬥鍵 ----------------
  down(b, e) {
    if (b.id !== null || !this.active || this.watch) return;
    e.preventDefault(); this.g.sfx.unlock();
    b.id = e.pointerId; try { b.el.setPointerCapture(e.pointerId); } catch (_) { /* 同上 */ }
    b.t0 = performance.now(); b.fired = false; b.el.classList.add('down');
    if (navigator.vibrate && this.g.settings.vibe) { try { navigator.vibrate(8); } catch (_) { /* 不支援震動就算了 */ } }
    if (b.k !== 'atk') { this.in.padSet(TOUCH_BTN[b.k], true, e.timeStamp); b.fired = true; }
  }
  up(b, e, cancel) { if (e.pointerId !== b.id) return; this.finish(b, cancel); }
  finish(b, cancel) {
    const I = this.in;
    b.id = null; b.el.classList.remove('down');
    if (b.ring) b.ring.style.setProperty('--p', 0);
    if (b.k !== 'atk') { I.padSet(TOUCH_BTN[b.k], false); return; }
    if (b.fired) { if (cancel) I.padPress('abort'); I.padSet('heavy', false); }
    else if (!cancel) I.padPress('light');
  }
  // 每幀：長按門檻判定、冷卻遮罩、蓄力圈、資源不足提示
  frame(f) {
    if (!this.active) return;
    const now = performance.now(), I = this.in, T = C.TOUCH;
    for (const b of Object.values(this.btn)) {
      if (b.id === null || b.fired) continue;
      const t = (now - b.t0) / 1000;
      if (t >= T.TAP_T) { b.fired = true; I.padSet('heavy', true); }
    }
    if (!f) return;
    // 攻：蓄力進度（含目前戰勢等級的蓄力上限刻度）
    const atk = this.btn.atk, charging = f.state === 'chargeHeavy';
    if (charging) { atk.ring.style.setProperty('--p', f.charge.toFixed(3)); atk.el.style.setProperty('--cap', C.CHARGE.CAP[f.tier]); }
    atk.el.classList.toggle('charging', charging);
    atk.el.classList.toggle('chase', !charging && f.canChase());
  }
}
