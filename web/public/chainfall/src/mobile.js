// 手機操作：左邊浮動搖桿走路，右邊大搖桿就是你的鎖鏈。每根手指各自記帳。
import { G, clamp } from "./ctx.js";
import { T } from "./tuning.js";
const DEAD = .16, R = 58;
export class MobileControls {
  constructor(root, cv) {
    this.root = root; this.cv = cv; this.f = new Map();
    root.innerHTML = `<div class="stick" id="mv"><i></i></div><div class="pad" id="pad"><button class="tb jump" data-b="jump" aria-label="跳">跳</button><button class="tb dash" data-b="dash" aria-label="衝刺">衝</button><button class="tb spear" data-b="spear" aria-label="長矛">矛</button><div class="stick big" id="ch"><i></i><b>鎖鏈</b></div></div>`;
    this.mv = root.querySelector("#mv"); this.ch = root.querySelector("#ch");
    const down = (el, role) => el.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && !T.touchUI) return; e.preventDefault(); e.stopPropagation(); this.begin(e, role, el); });
    cv.addEventListener("pointerdown", e => { if (e.pointerType !== "touch") return; e.preventDefault(); if (e.clientX < innerWidth * .48) this.begin(e, "mv", cv); else this.wake(); });
    down(this.ch, "ch"); for (const b of root.querySelectorAll("[data-b]")) down(b, b.dataset.b);
    addEventListener("pointermove", e => this.move(e)); for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => this.end(e.pointerId)); addEventListener("lostpointercapture", e => this.end(e.pointerId), true);
    for (const n of ["gesturestart", "dblclick"]) document.addEventListener(n, e => e.preventDefault());
    this.show(T.touchUI);
  }
  wake() { G.audio.start(); G.input.setTouch(true); if (G.paused) { G.game.pause(false); return true; } }
  show(v) { this.root.hidden = !v; document.body.classList.toggle("touch", v); this.style(); }
  style() { this.root.style.setProperty("--s", T.btnScale); this.root.style.setProperty("--a", T.btnAlpha); }
  begin(e, role, el) {
    if (this.wake()) return; if ([...this.f.values()].some(q => q.role === role)) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* 手指已離開 */ }
    const q = { role, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), el }; this.f.set(e.pointerId, q); const I = G.input;
    if (role === "mv") { this.mv.style.left = e.clientX + "px"; this.mv.style.top = e.clientY + "px"; this.mv.classList.add("on"); }
    else el.classList.add("on");
    if (role === "ch") { const b = el.getBoundingClientRect(); q.x0 = b.left + b.width / 2; q.y0 = b.top + b.height / 2; this.aim(q); I.chainAuto = !I.aiming; G.chain.press(); }
    if (role === "jump") { I.edge.jump = true; I.tHeld.jump = true; }
    if (role === "dash") I.edge.dash = true;
    if (role === "spear") G.spear.press();
    navigator.vibrate?.(8);
  }
  aim(q) {
    const s = T.btnScale, dx = q.x - q.x0, dy = q.y - q.y0, l = Math.hypot(dx, dy), I = G.input, m = R * s; I.aimMax = 300;
    if (l > m * .24) { I.aiming = true; const k = clamp(l / m, 0, 1) * 300 / l; I.aim = { x: dx * k, y: dy * k }; } else if (!G.chain.held) { I.aiming = false; I.aim = { x: G.player.f * 240, y: -20 }; }
    const k = Math.min(1, m / (l || 1)); q.el.firstElementChild.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  }
  move(e) {
    const q = this.f.get(e.pointerId); if (!q) return; q.x = e.clientX; q.y = e.clientY; const I = G.input;
    if (q.role === "mv") {
      let dx = (q.x - q.x0) / (R * T.btnScale), dy = (q.y - q.y0) / (R * T.btnScale); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      const down = I.stick.y > .62; I.stick = l < DEAD ? { x: 0, y: 0 } : { x: dx, y: dy }; if (!down && dy > .62) I.downEdge = true;
      if (T.stickJump) { if (dy < -.6 && !q.j) { q.j = true; I.edge.jump = true; I.tHeld.jump = true; } else if (dy > -.35 && q.j) { q.j = false; I.tHeld.jump = false; } }
      this.mv.firstElementChild.style.transform = `translate(${dx * R}px,${dy * R}px)`;
    } else if (q.role === "ch") this.aim(q);
    else if (q.role === "spear" && !G.chain.held && G.chain.state === "idle") { const dx = q.x - q.x0, dy = q.y - q.y0, l = Math.hypot(dx, dy); if (l > 22) { I.spearAim = I.aiming = true; I.aim = { x: dx / l * 240, y: dy / l * 240 }; } }
  }
  end(id) {
    const q = this.f.get(id); if (!q) return; this.f.delete(id); const I = G.input;
    if (q.role === "mv") { I.stick = { x: 0, y: 0 }; I.tHeld.jump = this.has("jump"); this.mv.classList.remove("on"); this.mv.firstElementChild.style.transform = ""; } else q.el.classList.remove("on");
    if (q.role === "ch") { q.el.firstElementChild.style.transform = ""; G.chain.release(); I.aiming = this.has("spear") && I.spearAim; if (!I.aiming) I.aim = { x: G.player.f * 240, y: 0 }; }
    if (q.role === "jump") I.tHeld.jump = false;
    if (q.role === "spear") { G.spear.release(); I.spearAim = false; if (!this.has("ch")) I.aiming = false; }
  }
  has(r) { return [...this.f.values()].some(q => q.role === r); }
  clear() { for (const id of [...this.f.keys()]) this.end(id); }
}
