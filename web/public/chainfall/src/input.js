// 輸入：鍵盤滑鼠與觸控各走各的，最後都變成同一組「想往哪走、瞄哪裡、按了什麼」。
import { G, clamp } from "./ctx.js";
import { T } from "./tuning.js";
const KEYS = { KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r", KeyS: "d", ArrowDown: "d", Space: "jump", KeyW: "jump", ArrowUp: "jump", ShiftLeft: "dash", ShiftRight: "dash" };
export class InputManager {
  constructor(cv) {
    this.cv = cv; this.k = new Set(); this.edge = {}; this.aim = { x: 200, y: 0 }; this.mouse = { x: innerWidth * .7, y: innerHeight * .5 }; this.wheel = 0; this.touch = false; this.stick = { x: 0, y: 0 }; this.aimMax = 1; this.chainAuto = false; this.spearAim = false; this.aiming = true; this.tHeld = {}; this.downEdge = false;
    const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") && e.target.type !== "range";
    addEventListener("keydown", e => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (KEYS[e.code] || ["F1", "Tab"].includes(e.code)) e.preventDefault();
      if (e.repeat) return; G.audio.start(); this.setTouch(false);
      const a = KEYS[e.code]; this.k.add(a || e.code);
      if (a === "jump" || a === "dash") this.edge[a] = true; if (a === "d") this.downEdge = true;
      if (e.code === "KeyQ") G.chain.press(); if (e.code === "KeyF") G.spear.press();
      G.game.key(e.code);
    });
    addEventListener("keyup", e => { this.k.delete(KEYS[e.code] || e.code); if (e.code === "KeyQ") G.chain.release(); if (e.code === "KeyF") G.spear.release(); });
    addEventListener("contextmenu", e => { if (!typing(e)) e.preventDefault(); });
    cv.addEventListener("pointerdown", e => {
      if (e.pointerType === "touch") return; // 手指交給 MobileControls
      e.preventDefault(); this.setTouch(false); this.at(e); G.audio.start(); try { cv.setPointerCapture(e.pointerId); } catch { /* 指標已經放開 */ }
      if (G.paused) return G.game.pause(false);
      this.btn(e.button, true);
    });
    // 同時按兩顆鍵時，瀏覽器只發 pointermove，所以看 buttons 位元
    this.bits = 0;
    addEventListener("pointermove", e => { if (e.pointerType === "touch") return; this.at(e); if (this.bits !== e.buttons && this.bits) this.sync(e.buttons); });
    addEventListener("pointerup", e => { if (e.pointerType !== "touch") this.sync(e.buttons); });
    addEventListener("pointercancel", e => { if (e.pointerType !== "touch") this.sync(0); });
    addEventListener("wheel", e => { if (e.target === cv) { e.preventDefault(); this.wheel += clamp(e.deltaY, -120, 120); } }, { passive: false });
    addEventListener("blur", () => { this.clear(); G.game.pause(true); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { this.clear(); G.game.pause(true); } });
  }
  at(e) { this.mouse.x = e.clientX; this.mouse.y = e.clientY; }
  btn(b, on) { const bit = b === 0 ? 1 : b === 2 ? 2 : 4; this.bits = on ? this.bits | bit : this.bits & ~bit; if (b === 0) on ? G.spear.press() : G.spear.release(); if (b === 2) on ? G.chain.press() : G.chain.release(); }
  sync(bits) { for (const [bit, b] of [[1, 0], [2, 2]]) { if (bits & bit && !(this.bits & bit)) this.btn(b, true); if (!(bits & bit) && this.bits & bit) this.btn(b, false); } this.bits = bits; }
  setTouch(v) { if (this.touch === v) return; this.touch = v; G.mobile.show(v || T.touchUI); }
  clear() { this.k.clear(); this.edge = {}; if (this.bits & 1) G.spear.release(); if (this.bits & 2) G.chain.release(); this.bits = 0; this.stick = { x: 0, y: 0 }; this.tHeld = {}; G.mobile?.clear(); }
  take(k) { const v = this.edge[k]; this.edge[k] = false; return v; }
  get mx() { const v = (this.k.has("r") ? 1 : 0) - (this.k.has("l") ? 1 : 0); return v || (Math.abs(this.stick.x) > .22 ? clamp(this.stick.x * 1.25, -1, 1) : 0); }
  get down() { return this.k.has("d") || this.stick.y > .62; }
  get jumpHeld() { return this.k.has("jump") || !!this.tHeld.jump; }
  update() {
    if (this.touch) return; // 觸控的瞄準由右搖桿直接寫入
    this.aiming = true; const p = G.player, w = G.render.toWorld(this.mouse.x, this.mouse.y); this.aim = { x: w.x - p.x, y: w.y - p.y };
  }
}
