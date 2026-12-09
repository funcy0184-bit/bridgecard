'use strict';
// =====================================================================
// 統一三鍵輸入系統（操作做減法）：
//   A/D 左右移動、W 跳躍、S 向下意圖
//   J 攻擊（點按＝普攻／自動追擊；長按＝蓄力重擊）
//   K 術式（點按＝角色專屬術式；長按＝蓄力強化術式）
//   L 防禦（點按＝閃避；長按＝持續格擋＋寬容彈反）
// 同時支援手機虛擬搖桿（往上推＝跳）＋右側 攻／術／防 三鍵
// =====================================================================
const DEFAULT_KEYS = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'jump', ArrowUp: 'jump', Space: 'jump',
  KeyS: 'down', ArrowDown: 'down',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'skill', KeyX: 'skill', KeyQ: 'skill',
  KeyL: 'defend', KeyC: 'defend',
  ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyE: 'interact',
};

// 雙人同機（vs_2p）專用不衝突鍵位：1P 與 2P 各自獨立，同時相容全尺寸鍵盤與無數字區筆電
const P1_VS2P_KEYS = {
  KeyA: 'left', KeyD: 'right', KeyW: 'jump', Space: 'jump', KeyS: 'down',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'skill', KeyX: 'skill', KeyQ: 'skill',
  KeyL: 'defend', KeyC: 'defend',
  ShiftLeft: 'dash',
  KeyE: 'interact',
};

const P2_KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ArrowDown: 'down',
  Numpad1: 'attack', Comma: 'attack',
  Numpad2: 'skill', Period: 'skill',
  Numpad3: 'skill', Slash: 'skill',
  Numpad0: 'defend', ShiftRight: 'defend',
  NumpadEnter: 'interact', Quote: 'interact',
};

class Input {
  constructor(tune, keyMap = DEFAULT_KEYS) {
    this.tune = tune;
    this.bindings = { ...keyMap };
    this.down = {};       // action -> Set<source>
    this.q = [];          // buffered press edges: { a, stamp, x, y }
    this.stamp = 0;
    this.capture = false;
    this.hooks = [];
    this.device = 'key';
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', e => this._onKey(e, true));
      window.addEventListener('keyup', e => this._onKey(e, false));
      window.addEventListener('blur', () => this.clear());
    }
  }
  setBindings(keyMap) {
    this.clear();
    this.bindings = { ...keyMap };
  }
  _onKey(e, on) {
    if (on) {
      for (const h of this.hooks) if (h(e) === false) return;
    }
    const a = this.bindings[e.code];
    if (!a || !this.capture) return;
    e.preventDefault();
    if (on && e.repeat) return;
    this.device = 'key';
    this.setSource(e.code, a, on, e.timeStamp || performance.now());
  }
  setSource(src, a, on, stamp = this.stamp || (typeof performance !== 'undefined' ? performance.now() : 0)) {
    const s = this.down[a] || (this.down[a] = new Set());
    const was = s.size > 0;
    if (on) s.add(src); else s.delete(src);
    const now = s.size > 0;
    if (now && !was) {
      this.q.push({ a, stamp, x: this.dirX(), y: this.dirY() });
      if (this.q.length > 24) this.q.shift();
    }
  }
  held(a) { return !!(this.down[a] && this.down[a].size > 0); }
  dirX() { return (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0); }
  dirY() { return (this.held('down') ? 1 : 0) - (this.held('jump') ? 1 : 0); }
  prune() {
    const win = this.tune.input.bufferMs;
    while (this.q.length && this.stamp - this.q[0].stamp > win) this.q.shift();
  }
  pressed(a, consume = true) {
    const win = this.tune.input.bufferMs;
    for (let i = 0; i < this.q.length; i++) {
      const e = this.q[i];
      if (e.a === a && this.stamp - e.stamp <= win) {
        if (consume) this.q.splice(i, 1);
        return e;
      }
    }
    return false;
  }
  clear() {
    for (const k in this.down) this.down[k].clear();
    this.q.length = 0;
  }
}

class HumanCtrl {
  constructor(input) { this.input = input; this.human = true; }
  held(a) { return this.input.held(a); }
  pressed(a, consume = true) { return this.input.pressed(a, consume); }
  dirX() { return this.input.dirX(); }
  dirY() { return this.input.dirY(); }
  update() {}
}

class TouchPad {
  constructor(g) {
    this.g = g;
    this.on = false;
    this.active = false;
    this.stickId = null;
    this.ox = 0; this.oy = 0;
    this.el = typeof document !== 'undefined' ? document.querySelector('#touchPad') : null;
    this.knob = typeof document !== 'undefined' ? document.querySelector('#stickKnob') : null;
    if (!this.el) return;
    const stick = document.querySelector('#stickZone');
    if (stick) {
      stick.addEventListener('pointerdown', e => {
        if (this.stickId !== null) return;
        e.preventDefault(); stick.setPointerCapture(e.pointerId);
        const r = stick.getBoundingClientRect();
        this.stickId = e.pointerId; this.ox = r.left + r.width / 2; this.oy = r.top + r.height / 2;
        this._moveStick(e.clientX, e.clientY, e.timeStamp);
      });
      stick.addEventListener('pointermove', e => { if (e.pointerId === this.stickId) { e.preventDefault(); this._moveStick(e.clientX, e.clientY, e.timeStamp); } });
      const end = e => { if (e.pointerId === this.stickId) { this.stickId = null; this._resetStick(e.timeStamp); } };
      stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    }
    for (const btn of this.el.querySelectorAll('[data-act]')) {
      const act = btn.dataset.act;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault(); btn.setPointerCapture(e.pointerId); btn.classList.add('on');
        this.g.sfx.unlock(); this.g.input.device = 'touch';
        this.g.input.setSource('T_' + act, act, true, e.timeStamp);
      });
      const up = e => {
        btn.classList.remove('on');
        this.g.input.setSource('T_' + act, act, false, e.timeStamp);
      };
      btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    }
  }
  _moveStick(cx, cy, ts) {
    const R = 52, dx = cx - this.ox, dy = cy - this.oy, d = Math.hypot(dx, dy);
    const nx = d > R ? dx / d * R : dx, ny = d > R ? dy / d * R : dy;
    if (this.knob) this.knob.style.transform = `translate(${nx}px, ${ny}px)`;
    const px = nx / R, py = ny / R, I = this.g.input;
    I.device = 'touch';
    I.setSource('T_L', 'left', px < -0.28, ts);
    I.setSource('T_R', 'right', px > 0.28, ts);
    I.setSource('T_U', 'jump', py < -0.52, ts);
    I.setSource('T_D', 'down', py > 0.42, ts);
  }
  _resetStick(ts) {
    if (this.knob) this.knob.style.transform = 'translate(0px, 0px)';
    const I = this.g.input;
    for (const [s, a] of [['T_L', 'left'], ['T_R', 'right'], ['T_U', 'jump'], ['T_D', 'down']]) I.setSource(s, a, false, ts);
  }
  enable() { this.on = true; }
  show(v) { this.active = this.on && v; if (this.el) this.el.hidden = !this.active; }
  releaseAll() { this.stickId = null; this._resetStick(performance.now()); this.g.input.clear(); }
}
