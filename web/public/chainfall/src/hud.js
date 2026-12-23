// 抬頭顯示：只放會用到的東西。資料隨時記，畫面一格只更新一次，連撞再多也不會讓版面重算好幾次。
import { G, clamp } from "./ctx.js";
import { T } from "./tuning.js";
import { MOVES } from "./moves.js";
const GRADES = [["D", 0], ["C", 120], ["B", 320], ["A", 640], ["S", 1050], ["SS", 1600], ["SSS", 2300]], MAX = 5;
const calm = () => T.reduced || matchMedia("(prefers-reduced-motion: reduce)").matches;
const pop = el => { if (!calm()) el.animate?.([{ transform: "scale(1.45)" }, { transform: "scale(.96)", offset: .5 }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.9,.3,1)" }); };
const set = (el, k, v) => { if (el["_" + k] !== v) { el["_" + k] = v; k === "text" ? el.textContent = v : k === "scale" ? el.style.transform = `scaleX(${v})` : k === "op" ? el.style.opacity = v : el.classList.toggle(k, v); } };
export class Hud {
  constructor(root) {
    this.root = root; const $ = i => root.querySelector(i); this.score = 0; this.combo = 0; this.comboT = 0; this.g = 0; this.lines = [];
    root.innerHTML = `<div class="hp"><i></i></div><div class="wp"><b id="wn"></b><div class="du"><i></i></div><ol id="mvs">${"<li></li>".repeat(4)}</ol></div><div class="mo" aria-hidden="true"><i></i><b></b></div><div class="cb"><b id="gr">D</b><i id="gb"></i><p id="cn"></p><ul id="ls">${"<li></li>".repeat(MAX)}</ul></div>`;
    this.mv = [...root.querySelectorAll("#mvs li")]; this.li = [...root.querySelectorAll("#ls li")]; this.e = { gr: $("#gr"), gb: $("#gb"), cn: $("#cn"), cb: $(".cb"), hp: $(".hp i"), wp: $(".wp"), wn: $("#wn"), du: $(".du"), di: $(".du i"), mo: $(".mo"), mi: $(".mo i"), mb: $(".mo b") };
  }
  add(name, pts) {
    this.score = Math.min(3000, this.score + pts); this.combo++; this.comboT = 2.6; this.bump = true;
    const l = this.lines.find(q => q.name === name); if (l) { l.n++; l.t = 1.6; l.hit = true; } else { this.lines.unshift({ name, n: 1, t: 1.6, hit: true }); this.lines.length = Math.min(this.lines.length, MAX); }
  }
  say(t) { this.add(t, 0); }
  update(h) {
    const e = this.e, K = G.chain; this.score = Math.max(0, this.score - h * (34 + this.score * .075)); if (this.comboT > 0 && (this.comboT -= h) <= 0) this.combo = 0;
    for (const l of this.lines) l.t -= h; if (this.lines.some(l => l.t <= 0)) this.lines = this.lines.filter(l => l.t > 0);
    this.li.forEach((el, i) => { const l = this.lines[i]; set(el, "text", l ? l.n > 1 ? `${l.name} ×${l.n}` : l.name : ""); if (l?.hit) { l.hit = false; if (l.n === 1) pop(el); } });
    let i = GRADES.length - 1; while (i && this.score < GRADES[i][1]) i--;
    if (i !== this.g) { e.gr.textContent = GRADES[i][0]; e.gr.dataset.g = i; if (i > this.g) { pop(e.gr); G.audio.pop(i * 2 + 4); } this.g = i; }
    const n = GRADES[i + 1]; set(e.gb, "scale", (n ? clamp((this.score - GRADES[i][1]) / (n[1] - GRADES[i][1]), 0, 1) : 1).toFixed(2)); set(e.cb, "op", this.score > 4 || this.combo ? 1 : 0);
    set(e.cn, "text", this.combo > 1 ? `${this.combo} 連擊` : ""); this.bump = false;
    set(e.hp, "scale", (G.player.hp / 100).toFixed(2)); set(this.root, "god", T.god);
    // 武器名、耐久格、這一套連招（亮著的是下一招）
    const C = G.combo, kind = C.set, M = MOVES[kind], g = K.armed ? K.tgt : K.bag?.o || null, bad = !!g?.broken; set(e.wn, "text", bad ? "裂開了！按攻擊丟出去" : M.n); set(e.wp, "bad", bad); set(e.wp, "gear", !!g); if (g) { if (e.du._max !== g.max) { e.du._max = g.max; e.du.style.setProperty("--n", g.max); } set(e.di, "scale", (g.dur / g.max).toFixed(3)); set(e.du, "low", g.dur <= 2); }
    const now = C.mv && C.kind === kind ? C.n : -1, nx = C.next; this.mv.forEach((el, i) => { const m = bad ? null : M.list[i]; set(el, "text", m ? m.n : ""); set(el, "now", i === now); set(el, "nx", now < 0 && i === nx); });
    // 動能表：掛著東西轉的時候才出現
    const c = K.swinging ? K.charge : 0; set(e.mo, "op", c > .02 ? 1 : 0); set(e.mi, "scale", c.toFixed(2)); set(e.mo, "hot", c > .66); set(e.mb, "text", c > .02 ? `動能 ×${K.mult.toFixed(1)}` : "");
  }
}
