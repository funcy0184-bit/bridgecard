// 抬頭顯示：只放會用到的東西，其餘畫面都留給戰鬥。
import { G, clamp } from "./ctx.js";
import { T } from "./tuning.js";
const GRADES = [["D", 0], ["C", 120], ["B", 320], ["A", 640], ["S", 1050], ["SS", 1600], ["SSS", 2300]];
export class Hud {
  constructor(root) {
    this.root = root; this.$ = i => root.querySelector(i); this.score = 0; this.combo = 0; this.comboT = 0; this.g = 0; this.lines = [];
    root.innerHTML = `<div class="hp"><i></i></div><div class="rh" aria-hidden="true">${"<i></i>".repeat(8)}</div><div class="st"><span id="wL">矛</span><span id="wR">鏈</span></div><div class="cb"><b id="gr">D</b><i id="gb"></i><p id="cn"></p><ul id="ls"></ul></div>`;
    this.r = [...root.querySelectorAll(".rh i")];
  }
  add(name, pts) {
    this.score = Math.min(3000, this.score + pts); this.combo++; this.comboT = 2.6;
    let l = this.lines.find(q => q.name === name && q.t > .5);
    if (l) { l.n++; l.t = 1.7; l.el.textContent = `${name} ×${l.n}`; } else { const el = document.createElement("li"); el.textContent = name; this.$("#ls").prepend(el); l = { name, n: 1, t: 1.7, el }; this.lines.unshift(l); if (this.lines.length > 5) this.lines.pop().el.remove(); }
    l.el.classList.remove("pop"); void l.el.offsetWidth; l.el.classList.add("pop");
    const c = this.$("#cn"); c.textContent = this.combo > 1 ? `${this.combo} 連擊` : ""; c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
  }
  say(t) { this.add(t, 0); }
  update(h) {
    this.score = Math.max(0, this.score - h * (34 + this.score * .075)); if (this.comboT > 0 && (this.comboT -= h) <= 0) { this.combo = 0; this.$("#cn").textContent = ""; }
    for (const l of [...this.lines]) if ((l.t -= h) <= 0) { l.el.remove(); this.lines.splice(this.lines.indexOf(l), 1); }
    let i = GRADES.length - 1; while (i && this.score < GRADES[i][1]) i--;
    if (i !== this.g) { const el = this.$("#gr"); el.textContent = GRADES[i][0]; el.dataset.g = i; if (i > this.g) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); G.audio.pop(i * 2 + 4); } this.g = i; }
    const n = GRADES[i + 1]; this.$("#gb").style.transform = `scaleX(${n ? clamp((this.score - GRADES[i][1]) / (n[1] - GRADES[i][1]), 0, 1) : 1})`; this.$(".cb").style.opacity = this.score > 4 || this.combo ? 1 : 0;
    this.$(".hp i").style.transform = `scaleX(${G.player.hp / 100})`; this.root.classList.toggle("god", T.god);
    this.r.forEach((e, k) => e.classList.toggle("on", k < G.game.rhythm)); this.$("#wL").classList.toggle("on", G.game.side === "L"); this.$("#wR").classList.toggle("on", G.game.side === "R");
  }
}
