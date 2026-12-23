// 手感調整面板：每條滑桿都即時生效，數值可以複製出來再貼回去。
import { G } from "./ctx.js";
import { T, GROUPS, TOGGLES, QUALITY, PRESETS, THROW, load, save, reset, preset } from "./tuning.js";
const opts = (o, f) => Object.entries(o).map(([k, v]) => `<option value="${k}">${f(v)}</option>`).join("");
export class DebugPanel {
  constructor(root) {
    this.root = root; this.in = {};
    const acts = [["巨錘 (1)", () => G.game.spawnGear("hammer")], ["巨斧 (2)", () => G.game.spawnGear("axe")], ["圓盾 (3)", () => G.game.spawnGear("shield")], ["生 1 隻", () => G.enemies.spawnNear(false)], ["生 10 隻", () => { T.enemyCount = Math.min(40, T.enemyCount + 10); for (let i = 0; i < 10; i++) G.enemies.spawnNear(false); this.sync(); }], ["生重型", () => G.enemies.spawnNear(true)], ["爆炸桶", () => this.drop("barrel")], ["木箱", () => { for (let i = 0; i < 4; i++) this.drop("crate", i * 50); }], ["重置物件", () => G.game.resetObjects()], ["重置敵人", () => G.enemies.reset()], ["重建建築", () => G.game.rebuild()], ["清碎塊", () => G.destr.clearDebris()], ["重置場景", () => G.game.reset()]];
    root.innerHTML = `<header><b>手感調整</b><button id="dx" aria-label="關閉">✕</button></header><p id="rd"></p><label class="q">手感預設<select id="ps"><option value="">自訂</option>${opts(PRESETS, v => v.label)}</select></label><label class="q">投擲模式<select id="tm">${opts(THROW, v => v)}</select></label><label class="q">畫質<select id="ql">${opts(QUALITY, v => v.label)}</select></label><div class="acts"></div><div class="tg"></div>${GROUPS.map(([id, name, list]) => `<details ${id === "chain" ? "open" : ""}><summary>${name}</summary>${list.map(([k, n, , a, b, s]) => `<label><span>${n}</span><output id="o-${k}"></output><input type="range" id="t-${k}" min="${a}" max="${b}" step="${s}"></label>`).join("")}</details>`).join("")}<div class="io"><button id="ex">複製數值</button><button id="im">貼上套用</button><button id="rs">恢復預設</button><textarea id="js" rows="4" spellcheck="false" aria-label="數值 JSON" placeholder="把別組數值貼在這裡，按「貼上套用」"></textarea><p id="ms" role="status"></p></div>`;
    const $ = this.$ = i => root.querySelector(i), A = $(".acts"), B = $(".tg"), custom = () => { $("#ps").value = ""; };
    for (const [n, f] of acts) { const b = document.createElement("button"); b.textContent = n; b.onclick = () => { f(); b.blur(); }; A.append(b); }
    for (const [k, n] of TOGGLES) { const l = document.createElement("label"); l.innerHTML = `<input type="checkbox" id="t-${k}">${n}`; B.append(l); const i = l.firstChild; i.onchange = () => { T[k] = i.checked; this.applied(); i.blur(); }; this.in[k] = i; }
    for (const [, , list] of GROUPS) for (const [k] of list) { const i = $("#t-" + k); i.oninput = () => { T[k] = +i.value; $("#o-" + k).textContent = i.value; custom(); this.applied(); }; i.onchange = () => i.blur(); this.in[k] = i; }
    $("#ql").onchange = e => { T.quality = e.target.value; this.applied(); G.render.resize(); e.target.blur(); };
    $("#tm").onchange = e => { T.throwMode = e.target.value; this.applied(); e.target.blur(); };
    $("#ps").onchange = e => { const id = e.target.value; if (id) { preset(id); this.sync(); this.applied(); $("#ps").value = id; $("#ms").textContent = `已切換：${PRESETS[id].label}`; } e.target.blur(); };
    $("#dx").onclick = () => this.toggle(false);
    $("#ex").onclick = async () => { const s = JSON.stringify(T, null, 1); $("#js").value = s; $("#js").select(); try { await navigator.clipboard.writeText(s); $("#ms").textContent = "已複製，貼給我就能變成新的預設值"; } catch { $("#ms").textContent = "數值在上面的框裡，手動複製就好"; } };
    $("#im").onclick = () => { try { const n = load(JSON.parse($("#js").value)); $("#ms").textContent = n ? `套用了 ${n} 項` : "裡面沒有認得的數值"; this.sync(); custom(); this.applied(); G.render.resize(); } catch { $("#ms").textContent = "這段不是有效的 JSON"; } };
    $("#rs").onclick = () => { reset(); this.sync(); this.applied(); G.render.resize(); $("#ps").value = "responsive"; $("#ms").textContent = "已恢復預設"; };
    this.rd = $("#rd"); this.sync(); this.fps = 60; this.ft = 16; this.worst = 0; this.pm = this.rm = 0; this.hit = 0; this.lastHits = 0; this.wt = 0;
  }
  drop(type, o = 0) { const p = G.player; G.destr.addProp(type, Math.min(3850, Math.max(150, p.x + p.f * 150 + o)), p.y - 120); }
  applied() { save(); G.audio.vol(); G.mobile.style(); G.mobile.show(G.input.touch || T.touchUI); }
  sync() { for (const k in this.in) { const i = this.in[k]; if (i.type === "checkbox") i.checked = T[k]; else { i.value = T[k]; this.$("#o-" + k).textContent = T[k]; } } this.$("#ql").value = T.quality; this.$("#tm").value = T.throwMode; }
  toggle(v = this.root.hidden) { this.root.hidden = !v; document.body.classList.toggle("dbg", v); }
  update(dt, phys, draw) {
    const e = (a, b) => a + (b - a) * .08; this.fps = e(this.fps, 1 / Math.max(dt, .001)); this.ft = e(this.ft, dt * 1000); this.pm = e(this.pm, phys); this.rm = e(this.rm, draw); this.peak = Math.max(this.peak || 0, dt * 1000);
    if ((this.wt += dt) >= 1) { this.wt = 0; this.worst = this.peak; this.peak = 0; this.hit = G.fb.hits - this.lastHits; this.lastHits = G.fb.hits; }
    if (this.root.hidden || (this.t = (this.t || 0) - dt) > 0) return; this.t = .2; const K = G.chain;
    this.rd.textContent = `${this.fps.toFixed(0)} FPS　每格 ${this.ft.toFixed(1)}ms　最慢 ${this.worst.toFixed(0)}ms\n物理 ${this.pm.toFixed(1)}ms　畫面 ${this.rm.toFixed(1)}ms　撞擊 ${this.hit}/秒\n粒子 ${G.fx.p.length}　敵人 ${G.enemies.list.length}　剛體 ${G.phys.count()}\n${K.armed ? `耐久 ${K.tgt.dur}/${K.tgt.max}　` : ""}甩速 ${K.speed | 0}　動能 ×${K.mult.toFixed(2)}　反甩 ${K.revs || 0}　${K.att ? K.att.type : "空手"}`;
  }
}
