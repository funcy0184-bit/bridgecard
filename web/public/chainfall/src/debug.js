// 手感調整面板：每條滑桿都即時生效，數值可以複製出來再貼回去。
import { G } from "./ctx.js";
import { T, GROUPS, TOGGLES, QUALITY, load, save, reset } from "./tuning.js";
export class DebugPanel {
  constructor(root) {
    this.root = root; this.in = {};
    const acts = [["生 1 隻", () => G.enemies.spawnNear(false)], ["生 10 隻", () => { T.enemyCount = Math.min(40, T.enemyCount + 10); for (let i = 0; i < 10; i++) G.enemies.spawnNear(false); this.sync(); }], ["生重型", () => G.enemies.spawnNear(true)], ["爆炸桶", () => this.drop("barrel")], ["木箱", () => { for (let i = 0; i < 4; i++) this.drop("crate", i * 50); }], ["重置敵人", () => G.enemies.reset()], ["重建建築", () => G.game.rebuild()], ["清碎塊", () => G.destr.clearDebris()], ["重置場景", () => G.game.reset()]];
    root.innerHTML = `<header><b>手感調整</b><button id="dx" aria-label="關閉">✕</button></header><p id="rd"></p><div class="acts"></div><div class="tg"></div><label class="q">畫質<select id="ql">${Object.entries(QUALITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("")}</select></label>${GROUPS.map(([id, name, list], i) => `<details ${i === 1 ? "open" : ""}><summary>${name}</summary>${list.map(([k, n, , a, b, s]) => `<label><span>${n}</span><output id="o-${k}"></output><input type="range" id="t-${k}" min="${a}" max="${b}" step="${s}"></label>`).join("")}</details>`).join("")}<div class="io"><button id="ex">複製數值</button><button id="im">貼上套用</button><button id="rs">恢復預設</button><textarea id="js" rows="4" spellcheck="false" aria-label="數值 JSON" placeholder="把別組數值貼在這裡，按「貼上套用」"></textarea><p id="ms" role="status"></p></div>`;
    const $ = i => root.querySelector(i), A = $(".acts"), B = $(".tg");
    for (const [n, f] of acts) { const b = document.createElement("button"); b.textContent = n; b.onclick = () => { f(); b.blur(); }; A.append(b); }
    for (const [k, n] of TOGGLES) { const l = document.createElement("label"); l.innerHTML = `<input type="checkbox" id="t-${k}">${n}`; B.append(l); const i = l.firstChild; i.onchange = () => { T[k] = i.checked; this.applied(); i.blur(); }; this.in[k] = i; }
    for (const [, , list] of GROUPS) for (const [k] of list) { const i = $("#t-" + k); i.oninput = () => { T[k] = +i.value; $("#o-" + k).textContent = i.value; this.applied(); }; i.onchange = () => i.blur(); this.in[k] = i; }
    $("#ql").onchange = e => { T.quality = e.target.value; this.applied(); G.render.resize(); e.target.blur(); };
    $("#dx").onclick = () => this.toggle(false);
    $("#ex").onclick = async () => { const s = JSON.stringify(T, null, 1); $("#js").value = s; $("#js").select(); try { await navigator.clipboard.writeText(s); $("#ms").textContent = "已複製，貼給我就能變成新的預設值"; } catch { $("#ms").textContent = "數值在上面的框裡，手動複製就好"; } };
    $("#im").onclick = () => { try { const n = load(JSON.parse($("#js").value)); $("#ms").textContent = n ? `套用了 ${n} 項` : "裡面沒有認得的數值"; this.sync(); this.applied(); G.render.resize(); } catch { $("#ms").textContent = "這段不是有效的 JSON"; } };
    $("#rs").onclick = () => { reset(); this.sync(); this.applied(); G.render.resize(); $("#ms").textContent = "已恢復預設"; };
    this.rd = $("#rd"); this.sync(); this.fps = 60; this.ms = 0;
  }
  drop(type, o = 0) { const p = G.player; G.destr.addProp(type, Math.min(3850, Math.max(150, p.x + p.f * 150 + o)), p.y - 120); }
  applied() { save(); G.audio.vol(); G.mobile.style(); G.mobile.show(G.input.touch || T.touchUI); }
  sync() { for (const k in this.in) { const i = this.in[k]; if (i.type === "checkbox") i.checked = T[k]; else { i.value = T[k]; this.root.querySelector("#o-" + k).textContent = T[k]; } } this.root.querySelector("#ql").value = T.quality; }
  toggle(v = this.root.hidden) { this.root.hidden = !v; document.body.classList.toggle("dbg", v); }
  update(dt, ms) {
    this.fps += (1 / Math.max(dt, .001) - this.fps) * .06; this.ms += (ms - this.ms) * .06; if (this.root.hidden || (this.t = (this.t || 0) - dt) > 0) return; this.t = .2;
    this.rd.textContent = `${this.fps.toFixed(0)} FPS　每格 ${this.ms.toFixed(1)}ms　敵人 ${G.enemies.list.length}　剛體 ${G.phys.count()}　粒子 ${G.fx.p.length}\n鏈條張力 ${G.chain.tension.toFixed(2)}　甩速 ${G.chain.speed | 0}　撞擊 ${(G.game.energy * 100 | 0)}`;
  }
}
