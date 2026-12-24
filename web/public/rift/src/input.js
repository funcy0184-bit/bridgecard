// 《裂地亂鬥》操作層：手機多點觸控（Pointer Events）＋鍵盤
//   左半邊任意處按下＝浮動搖桿（手指按哪裡，搖桿就出現在哪裡）；右邊四顆鍵：攻 防 術 氣
//   每根手指各自 setPointerCapture，搖桿和按鍵可以同時按；pointercancel／失焦／切到背景一律全部放開（不會卡在移動或蓄力）
const KEYS = {
  KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r", KeyW: "u", ArrowUp: "u", KeyS: "d", ArrowDown: "d", Space: "u",
  KeyJ: "atk", KeyK: "def", KeyL: "tec", KeyI: "qi", KeyZ: "atk", KeyX: "def", KeyC: "tec", KeyV: "qi",
};
export const BUTTONS = ["atk", "def", "tec", "qi"];

export class Input {
  constructor({ zone, stick, knob, buttons, onPress }) {
    this.zone = zone; this.stickEl = stick; this.knobEl = knob; this.btnEl = buttons; this.onPress = onPress || (() => {});
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.btn = { atk: null, def: null, tec: null, qi: null };   // 按著這顆鍵的 pointerId
    this.keys = new Set(); this.enabled = false; this.radius = 56;
    this.latch = { atk: false, def: false, tec: false, qi: false };   // 很快的輕點（按下放開都在兩次讀取之間）至少要被看到一步
    this.bind();
  }
  bind() {
    const z = this.zone;
    z.addEventListener("pointerdown", e => this.stickDown(e));
    z.addEventListener("pointermove", e => this.stickMove(e));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) z.addEventListener(t, e => this.stickUp(e));
    for (const b of BUTTONS) {
      const el = this.btnEl[b];
      el.addEventListener("pointerdown", e => this.btnDown(e, b));
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, e => this.btnUp(e, b));
    }
    // 遊戲區：不准瀏覽器捲動、雙擊縮放、長按選單、選字
    for (const el of [z, ...Object.values(this.btnEl)]) {
      for (const t of ["touchstart", "touchmove", "touchend"]) el.addEventListener(t, e => e.preventDefault(), { passive: false });
      el.addEventListener("contextmenu", e => e.preventDefault());
    }
    addEventListener("keydown", e => { const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey) return; if (this.enabled) e.preventDefault(); if (!e.repeat && BUTTONS.includes(k)) { this.onPress(k); this.latch[k] = true; } this.keys.add(k); });
    addEventListener("keyup", e => { const k = KEYS[e.code]; if (k) this.keys.delete(k); });
    addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.reset(); });
  }
  // ---- 浮動搖桿 ----
  stickDown(e) {
    if (!this.enabled || this.stick.id !== null) return;
    e.preventDefault();
    try { this.zone.setPointerCapture(e.pointerId); } catch {}
    const r = this.zone.getBoundingClientRect(), R = this.radius;
    this.stick.id = e.pointerId;
    this.stick.ox = Math.min(Math.max(e.clientX, r.left + R + 8), r.right - R - 8);
    this.stick.oy = Math.min(Math.max(e.clientY, r.top + R + 8), r.bottom - R - 8);
    this.stick.x = this.stick.y = 0;
    this.stickMove(e); this.drawStick(true);
  }
  stickMove(e) {
    if (e.pointerId !== this.stick.id) return;
    const R = this.radius, dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy, d = Math.hypot(dx, dy);
    const k = d > R ? R / d : 1;
    this.stick.x = dx * k / R; this.stick.y = dy * k / R;
    // 手指拖太遠：搖桿底座跟著手指走（不用回頭找圓心）
    if (d > R * 1.6) { this.stick.ox += dx * (1 - R * 1.6 / d); this.stick.oy += dy * (1 - R * 1.6 / d); }
    this.drawStick(true);
  }
  stickUp(e) {
    if (e.pointerId !== this.stick.id) return;
    this.stick.id = null; this.stick.x = this.stick.y = 0; this.drawStick(false);
  }
  drawStick(on) {
    const s = this.stickEl.style;
    this.stickEl.classList.toggle("on", on);
    if (!on) return;
    s.transform = `translate(${this.stick.ox}px, ${this.stick.oy}px)`;
    this.knobEl.style.transform = `translate(${this.stick.x * this.radius}px, ${this.stick.y * this.radius}px)`;
  }
  // ---- 四顆鍵 ----
  btnDown(e, b) {
    if (!this.enabled) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    if (this.btn[b] === null) { this.onPress(b); this.latch[b] = true; }
    this.btn[b] = e.pointerId; this.btnEl[b].classList.add("down");
  }
  btnUp(e, b) {
    if (this.btn[b] !== e.pointerId) return;
    this.btn[b] = null; this.btnEl[b].classList.remove("down");
  }
  // 全部放開（pointercancel、失焦、切背景、暫停、換場）
  reset() {
    this.stick.id = null; this.stick.x = this.stick.y = 0; this.drawStick(false);
    for (const b of BUTTONS) { this.btn[b] = null; this.latch[b] = false; this.btnEl[b].classList.remove("down"); }
    this.keys.clear();
  }
  cmd() {
    const K = this.keys;
    let x = this.stick.x, y = this.stick.y;
    const kx = (K.has("r") ? 1 : 0) - (K.has("l") ? 1 : 0), ky = (K.has("d") ? 1 : 0) - (K.has("u") ? 1 : 0);
    if (kx || ky) { const n = Math.hypot(kx, ky); x = kx / n; y = ky / n; }
    const c = { x, y };
    for (const b of BUTTONS) { c[b] = this.btn[b] !== null || K.has(b) || this.latch[b]; this.latch[b] = false; }
    return c;
  }
  touching() { return this.stick.id !== null || BUTTONS.some(b => this.btn[b] !== null); }
}
