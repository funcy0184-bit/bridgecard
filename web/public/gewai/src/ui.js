// 介面：工具列、托盤、圖鑑、反應表、物理、造物。只負責畫面和按鈕，世界的事交給 world.js。
import { CELL } from "./cells.js";
import { addSpecies, matches } from "./db.js";
import { explain } from "./interact.js";
import { buildPrompt } from "./prompt.js";
import { SAMPLE } from "./sample.js";
import { migrate } from "./migrate.js";
import { icon, sprite } from "./sprites.js";
import { validateSpecies } from "./validate.js";
import { EFFECTS, STATUSES, VERBS } from "./vocab.js";
import * as audio from "./audio.js";

export const $ = id => document.getElementById(id);
export const h = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (k === "class") n.className = v; else if (k === "style") n.style.cssText = v; else if (k in n && k !== "list") n[k] = v; else n.setAttribute(k, v); } n.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false)); return n; };
export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(`gewai.${k}`)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(`gewai.${k}`, JSON.stringify(v)); } catch { /* 無痕模式存不了，不影響玩 */ } } };
const pic = (sp, k = 3) => { const s = sprite(sp), c = document.createElement("canvas"); c.width = s.width; c.height = s.height; c.getContext("2d").drawImage(s, 0, 0); c.className = "px"; c.style.width = `${s.width * k}px`; return c; };
const OBJ = { campfire: "柴火劈啪響，附近暖呼呼的", cardbox: "感覺隨時會有貓鑽進去", boba: "冰塊還沒融，快喝", coffee: "聞起來像星期一", fan: "對著它說話會變機器人", boingshroom: "踩上去會飛，它不介意", blackholecan: "有點想把手伸進去，先不要", pineapple: "放在這裡，等一下會很忙", obeysnack: "綠色的，沒過期，放心", deadpixel: "另一邊好像有風", fruit: "剛摘的，送誰好呢" };
const KIND = { creature: "生物", spirit: "靈體", object: "物件" };

const TOOLS = [
  ["hand", "手", "點一下摸摸，拖著可以抓起來丟；拖空白處移動畫面", ["....##......", "....##......", "....##.##...", ".##.##.##.#.", ".##.##.##.##", ".##########.", "..#########.", "..#########.", "...#######..", "...#######..", "....#####..."]],
  ["paint", "畫", "選一種材質，直接在世界上畫", ["........###.", ".......####.", "......####..", ".....####...", "....####....", "...oo##.....", "..oooo......", ".oooo.......", ".ooo........", "oo.........."]],
  ["put", "放", "選一隻格靈，點哪裡就放哪裡", ["....###.....", "...#####....", "..#######...", "..#.###.#...", "..#######...", "...#####....", ".....g......", "..g..g..g...", ".gggggggggg.", ".gggggggggg."]],
  ["erase", "收", "挖掉材質；點到格靈就把牠收走", [".......##...", "......####..", ".....######.", "....######..", "...#o####...", "..#ooo##....", ".#ooooo.....", ".#oooo......", "..###.......", "###########."]],
];

export function makeUI(app) {
  const db = app.db, ui = { tool: "hand", mat: "sand", sp: "mochi", size: 4, page: null };
  const nm = q => { const i = q.indexOf(":"), k = q.slice(0, i), v = q.slice(i + 1); return k === "cell" ? db.mats[db.matId[v]]?.name ?? v : k === "id" ? db.species[v]?.name ?? v : k === "tag" ? `有「${db.tags[v] ?? v}」特質的` : k === "elem" ? `${db.elements[v]?.name}系` : v; };
  const all = () => Object.values(db.species).sort((a, b) => (a.kind === "object") - (b.kind === "object") || (db.dims[a.home?.dim]?.order ?? 9) - (db.dims[b.home?.dim]?.order ?? 9) || a.rarity - b.rarity);
  const total = Object.keys(db.interactions.elements).length + db.interactions.tags.length + db.interactions.pairs.length + db.reactions.length;
  const valid = new Set([...Object.keys(db.interactions.elements).map(k => `elem:${k}`), ...db.interactions.tags.map(r => `tag:${r.name}`), ...db.interactions.pairs.map(r => `pair:${r.a}+${r.b}`), ...db.reactions.map(r => `cell:${r.a}+${r.b}`)]);
  ui.total = total; ui.foundCount = () => [...app.uni.rules].filter(k => valid.has(k)).length;

  // ---- 工具 ----
  for (const [id, name, tip, art] of TOOLS) $("tools").append(h("button", { type: "button", id: `t-${id}`, title: tip, onclick: () => setTool(id) }, icon(art, "#f1e8d4"), name));
  function setTool(id) { if (ui.mode === "player" && id !== "hand" && !(id === "paint" && ui.mats?.length)) return; ui.tool = id; for (const [k] of TOOLS) $(`t-${k}`).setAttribute("aria-pressed", k === id); $("view").classList.toggle("aim", id !== "hand"); tray(); }
  const swatch = m => { const c = document.createElement("canvas"); c.width = c.height = 8; c.className = "sw"; const x = c.getContext("2d"); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = m.pattern === "checker" ? m.colors[((i >> 1) + (j >> 1)) & 1 ? 0 : 2] : m.colors[(i * 7 + j * 5 + (i * j) % 3) % m.colors.length]; x.fillRect(i, j, 1, 1); } return c; };
  function tray() {
    const T = $("tray"); T.replaceChildren(); T.hidden = ui.tool === "hand"; if (T.hidden) return;
    if (ui.tool !== "put") { const o = h("output", {}, String(ui.size)); T.append(h("div", { class: "opt" }, h("span", {}, "筆刷"), h("input", { type: "range", id: "size", min: 1, max: 14, value: ui.size, "aria-label": "筆刷大小", oninput: e => { ui.size = +e.target.value; o.textContent = ui.size; } }), o)); }
    if (ui.tool === "paint") T.append(h("div", { class: "strip" }, db.mats.filter(m => !m.hidden && m.id !== "air" && (!ui.mats || ui.mats.includes(m.id))).map(m => h("button", { type: "button", "aria-pressed": m.id === ui.mat, onclick: () => { ui.mat = m.id; tray(); } }, swatch(m), m.name))));
    if (ui.tool === "put") T.append(h("div", { class: "strip" }, all().map(s => h("button", { type: "button", "aria-pressed": s.id === ui.sp, onclick: () => { ui.sp = s.id; tray(); } }, pic(s, 2), s.name))));
    const S = T.querySelector(".strip"), edge = () => { S.classList.toggle("more-l", S.scrollLeft > 4); S.classList.toggle("more-r", S.scrollLeft < S.scrollWidth - S.clientWidth - 4); }; if (S) { S.addEventListener("scroll", edge); S.addEventListener("wheel", e => { if (!e.deltaX) { S.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }); requestAnimationFrame(edge); } S?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }

  // ---- 維度 ----
  const D = $("dims"); ui.closeDims = () => { D.hidden = true; $("where").setAttribute("aria-expanded", "false"); }; $("where").addEventListener("click", () => { D.hidden = !D.hidden; $("where").setAttribute("aria-expanded", !D.hidden); if (!D.hidden) D.replaceChildren(...Object.values(db.dims).filter(d => !app.player?.on || app.player.S.dims.includes(d.id)).map(d => h("button", { type: "button", id: `dim-${d.id}`, "aria-current": d.id === app.W.dim.id, onclick: () => { ui.closeDims(); app.travel(d.id); } }, h("b", {}, d.name), h("small", {}, d.law)))); });

  // ---- 抽屜 ----
  const pages = { dex, lab, law, make, sheet: k => k };
  for (const b of $("tabs").children) b.addEventListener("click", () => open(ui.page === b.dataset.p ? null : b.dataset.p));
  $("shut").addEventListener("click", () => open(null));
  function open(p, ...a) { ui.page = p; document.body.classList.toggle("open", !!p); $("drawer").hidden = !p; for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.dataset.p === p); if (p) { $("page").replaceChildren(...pages[p](...a).flat(3).filter(Boolean)); $("page").scrollTop = 0; } }
  ui.open = open;

  function dex(id) {
    const s = id && db.species[id]; if (!s) return [h("h2", {}, "圖鑑"), h("p", { class: "note" }, `已經遇見 ${all().filter(s => app.uni.dex.has(s.id)).length} / ${all().length} 位旅伴。被紅筆圈起來的，都見過面了。`), h("div", { class: "grid" }, all().map(s => h("button", { type: "button", id: `dex-${s.id}`, class: app.uni.dex.has(s.id) ? "seen" : "", onclick: () => open("dex", s.id) }, pic(s, 2), s.name)))];
    const link = o => h("button", { type: "button", onclick: () => open("dex", o.id) }, o.name), prey = all().filter(o => o !== s && (o.kind !== "object" || o.tags.some(t => t === "edible" || t === "drink")) && s.dietEnts.some(q => matches(q, o, s))), hunters = all().filter(o => o !== s && (s.kind !== "object" || s.tags.some(t => t === "edible" || t === "drink")) && o.dietEnts.some(q => matches(q, s, o))), pairs = db.interactions.pairs.filter(p => p.a === s.id || p.b === s.id), dm = db.dims[s.home?.dim];
    return [h("div", { class: "row" }, h("button", { type: "button", onclick: () => open("dex") }, "全部格靈")), h("h2", {}, s.name), h("div", { class: "hero" }, h("div", { class: "pic" }, pic(s, Math.min(5, 100 / s.sprite.frames[0].length | 0, 118 / s.sprite.frames[0][0].length | 0))), h("div", { class: "chips" }, h("span", {}, KIND[s.kind]), s.elements.map(e => h("span", { class: "el", style: `background:${db.elements[e].color}` }, db.elements[e].name)), h("span", {}, "★".repeat(s.rarity)))), h("p", {}, s.text),
      h("div", { class: "row" }, h("button", { type: "button", class: "go", id: "call", onclick: () => app.call(s.id) }, "叫到畫面裡"), h("button", { type: "button", onclick: () => { audio.start(); audio.voice(s, 2.4); } }, "聽叫聲"), h("button", { type: "button", onclick: e => copy(e.target, JSON.stringify(plain(s), null, 1)) }, "複製資料")),
      h("dl", {}, s.kind !== "object" && [h("dt", {}, "住在"), h("dd", {}, dm ? `${dm.name}的${(s.home.biomes ?? []).map(b => dm.biomes.find(q => q.id === b)?.name).join("、")}` : "居無定所"), h("dt", {}, "吃"), h("dd", {}, s.diet.filter(d => d.startsWith("cell:")).map(nm).join("、"), prey.length ? [" ", prey.map(link)] : "")], hunters.length ? [h("dt", {}, "被誰吃"), h("dd", {}, hunters.map(link))] : null, pairs.length ? [h("dt", {}, "有戲的"), h("dd", {}, pairs.map(p => link(db.species[p.a === s.id ? p.b : p.a])))] : null, s.personality ? [h("dt", {}, "個性"), h("dd", {}, s.personality)] : null, s.likes?.length ? [h("dt", {}, "喜歡"), h("dd", {}, ui.feel(s.likes))] : null, s.dislikes?.length ? [h("dt", {}, "不喜歡"), h("dd", {}, ui.feel(s.dislikes))] : null, s.tame ? [h("dt", {}, "怎麼熟"), h("dd", {}, h("ol", { class: "steps" }, s.tame.map(t => h("li", {}, t.label))))] : null, h("dt", {}, "特質"), h("dd", {}, s.tags.map(t => db.tags[t].split("，")[0]).join("、")), s.discover ? [h("dt", {}, "引牠來"), h("dd", {}, s.discover.hint)] : null, s.skill ? [h("dt", {}, "可以借的招"), h("dd", {}, `${s.skill.name}。${s.skill.text}${s.skill.cool ? "" : "（還在練習）"}`)] : null),
      s.brain?.length ? [h("h3", {}, "習性"), h("dl", {}, s.brain.map(b => [h("dt", {}, VERBS[b.do].name), h("dd", { class: "note" }, b.when[0] === "always" ? "平常都這樣" : b.when.map(cond).join("，而且"))]))] : null];
  }
  const COND = { hungry: "餓了", starving: "餓爆了", tired: "累了", lonely: "旁邊沒人", happy: "心情好", sad: "心情差", night: "晚上", day: "白天", dusk: "黃昏", inWater: "在水裡", onGround: "站在地上", watched: "你在看牠", crowded: "太多人", always: "隨時" };
  const cond = c => { const no = c[0] === "!", q = no ? c.slice(1) : c, [k, ...r] = q.split(":"), v = r.join(":"); return (no ? "不是" : "") + (COND[k] ?? (k === "near" ? `靠近${nm(v)}` : k === "has" ? `${STATUSES[v]?.name}時` : k === "chance" ? `${Math.round(v * 100)}% 機率` : k === "biome" ? `在${v}` : v)); };
  const plain = s => { const { box, dietCells, dietEnts, rev, ...o } = s; return o; };
  const copy = async (b, t) => { const old = b.textContent; try { await navigator.clipboard.writeText(t); b.textContent = "已複製"; } catch { b.textContent = "複製失敗"; } setTimeout(() => { b.textContent = old; }, 1400); };

  function lab(key) {
    const K = Object.keys(db.elements), seen = app.uni.rules, info = h("div", { class: "res", id: "labinfo" });
    const show = k => { const r = db.interactions.elements[k], [a, b] = k.split("+"); info.replaceChildren(h("b", {}, `${db.elements[a].name}＋${db.elements[b].name}：${r.name}`), h("div", {}, r.text), h("small", {}, r.effects.map(say).join("；"))); for (const n of T.querySelectorAll("button")) n.setAttribute("aria-current", n.dataset.k === k); };
    const T = h("div", { class: "elems" }, h("span"), K.map(k => h("b", { style: `background:${db.elements[k].color}` }, db.elements[k].name)), K.map((a, i) => [h("b", { style: `background:${db.elements[a].color}` }, db.elements[a].name), K.map((b, j) => { const k = db.interactions.elements[`${a}+${b}`] ? `${a}+${b}` : `${b}+${a}`; return h("button", { type: "button", class: seen.has(`elem:${k}`) ? "on" : "", style: `--mix:linear-gradient(135deg,${db.elements[a].color} 50%,${db.elements[b].color} 50%)`, "aria-label": `${db.elements[a].name}加${db.elements[b].name}`, onclick: () => show(k), "data-k": k }); })])); for (const b of T.querySelectorAll("button")) b.dataset.k = b.getAttribute("data-k") ?? b.dataset.k;
    show(key ?? "fire+water"); const opts = v => all().map(s => h("option", { value: s.id, selected: s.id === v }, s.name)), A = h("select", { id: "labA", "aria-label": "第一個" }, opts("mochi")), B = h("select", { id: "labB", "aria-label": "第二個" }, opts("campfire")), out = h("div", { id: "labout" });
    const go = () => { const R = explain(db, db.species[A.value], db.species[B.value]); out.replaceChildren(...R.map(r => h("div", { class: "res" }, h("b", {}, r.name), h("div", {}, r.text), h("small", {}, `${{ diet: "食物鏈", pair: "專屬彩蛋", tag: "特質反應", elem: "元素反應" }[r.layer]}${r.effects.length ? `：${r.effects.map(say).join("；")}` : ""}`)))); }; A.addEventListener("change", go); B.addEventListener("change", go); go();
    return [h("h2", {}, "反應"), h("p", { class: "note" }, `旅途奇遇錄，已經寫下 ${ui.foundCount()} / ${total} 頁。讓不同的夥伴碰在一起，世界會偷偷變魔術。上色的格子是親眼看過的。`), T, info, h("h3", {}, "挑兩個來撞"), h("div", { class: "two" }, A, B), h("div", { class: "row" }, h("button", { type: "button", class: "go", id: "smash", onclick: () => app.smash(A.value, B.value) }, "在世界裡撞一次")), out];
  }
  const say = f => { const who = { a: "前者", b: "後者", both: "雙方" }[f.to ?? "both"], n = v => (v > 0 ? `+${v}` : `${v}`); switch (f.do) { case "mood": return `${who}心情${n(f.value)}`; case "energy": return `${who}體力${n(f.value)}`; case "hunger": return `${who}飽足${n(f.value)}`; case "status": return `${who}${STATUSES[f.id].name} ${f.sec} 秒`; case "cure": return `${who}解除${STATUSES[f.id].name}`; case "emit": return `噴出${db.mats[db.matId[f.cell]].name}`; case "count": return `${f.id} +${f.value}`; case "jump": case "sleep": case "wake": case "warp": case "recolor": case "blink": case "follow": case "say": return `${who}${EFFECTS[f.do].text.split("，")[0]}`; default: return EFFECTS[f.do].text.split("，")[0]; } };

  function law() {
    const W = app.W, slide = (id, name, min, max, step, get, set) => { const o = h("output", {}, String(+get().toFixed(2))); return [h("label", { htmlFor: id }, name, o), h("input", { type: "range", id, min, max, step, value: get(), oninput: e => { set(+e.target.value); o.textContent = e.target.value; } })]; }, again = () => open("law"), G = (x, y) => () => { W.base = { x, y }; W.g = { x, y }; again(); };
    return [h("h2", {}, "物理"), h("p", { class: "note" }, `${W.dim.name}的定律：${W.dim.law}　這裡改的只影響目前這個維度，重新整理就會還原。`),
      h("div", { class: "row" }, h("button", { type: "button", onclick: G(0, 1) }, "往下掉"), h("button", { type: "button", id: "gup", onclick: G(0, -1) }, "往上掉"), h("button", { type: "button", onclick: G(-1, 0) }, "往左掉"), h("button", { type: "button", onclick: G(1, 0) }, "往右掉"), h("button", { type: "button", onclick: G(0, 0) }, "無重力")),
      slide("gy", "上下重力", -2, 2, 0.05, () => W.g.y, v => { W.base.y = W.g.y = v; }), slide("gx", "左右重力", -2, 2, 0.05, () => W.g.x, v => { W.base.x = W.g.x = v; }), slide("bn", "彈性", 0, 0.9, 0.05, () => W.dim.bounce, v => { W.dim.bounce = v; }), slide("dr", "空氣阻力", 0, 4, 0.02, () => W.dim.drag, v => { W.dim.drag = v; }), W.dim.night === "cycle" ? slide("tm", "時間（0 是早上，1 是隔天早上）", 0, 1, 0.01, () => W.clock % 480 / 480, v => { W.clock = v * 480; }) : null,
      h("h3", {}, "壓力測試"), h("div", { class: "row" }, h("button", { type: "button", id: "rain", onclick: () => app.rain(20) }, "丟 20 隻下來"), h("button", { type: "button", onclick: () => app.clear() }, "收走畫面裡的"), h("button", { type: "button", "aria-pressed": app.R.boxes, onclick: e => { app.R.boxes = !app.R.boxes; e.target.setAttribute("aria-pressed", app.R.boxes); } }, "顯示碰撞框")),
      h("h3", {}, "這個維度"), h("dl", {}, h("dt", {}, "格靈"), h("dd", {}, `${W.ents.length} 隻`), h("dt", {}, "大小"), h("dd", {}, `${W.cells.w} × ${W.cells.h} 格`), h("dt", {}, "計數"), h("dd", {}, Object.entries(app.uni.counters).map(([k, v]) => `${k} ${v}`).join("、") || "一切從零開始"))];
  }

  function make(msg) {
    const ta = h("textarea", { id: "json", spellcheck: false, "aria-label": "格靈 JSON", placeholder: "把 AI 回給你的 JSON 貼在這裡", value: store.get("draft", ""), oninput: e => store.set("draft", e.target.value) }), wish = h("textarea", { id: "wish", "aria-label": "想要的生物", placeholder: "例如：一把會自己撐開的雨傘，討厭晴天，看到水就興奮", value: store.get("wish", ""), oninput: e => store.set("wish", e.target.value) }), out = h("ul", { class: "msgs", id: "msgs" }, msg ? h("li", {}, msg) : "");
    const check = () => { let s; const t = ta.value.trim().replace(/^```\w*\s*|\s*```$/g, ""); try { s = JSON.parse(t); migrate(s); } catch { out.replaceChildren(h("li", { class: "bad" }, t ? "這段不是完整的 JSON。請確認有從 { 複製到最後的 }。" : "先把 JSON 貼進來。")); return null; } const r = validateSpecies(s, db); out.replaceChildren(...r.errors.map(e => h("li", { class: "bad" }, e)), ...r.warnings.map(e => h("li", {}, e)), r.errors.length ? "" : h("li", {}, `${s.name}可以放進世界。`)); return r.errors.length ? null : s; };
    const mine = store.get("custom", {}), names = Object.values(mine);
    return [h("h2", {}, "造物"), h("p", {}, "想到什麼就寫什麼。複製指令貼給任何 AI，它會回一份 JSON，貼回來就活了。"), h("h3", {}, "你想要的"), wish, h("div", { class: "row" }, h("button", { type: "button", class: "go", id: "ask", onclick: e => copy(e.target, buildPrompt(db, wish.value)) }, "複製給 AI 的指令")), h("h3", {}, "AI 回的 JSON"), ta, h("div", { class: "row" }, h("button", { type: "button", id: "check", onclick: check }, "檢查"), h("button", { type: "button", class: "go", id: "birth", onclick: () => { const s = check(); if (!s) return; app.birth(s, true); store.set("custom", { ...store.get("custom", {}), [s.id]: s }); app.call(s.id); } }, "放進世界"), h("button", { type: "button", id: "sample", onclick: () => { ta.value = JSON.stringify(SAMPLE, null, 1); store.set("draft", ta.value); check(); } }, "看範例")), out,
      h("p", { class: "note" }, "這裡放的只存在你的瀏覽器。想讓大家都看得到，把檔案存成 data/species/名字.json，寫法在 ", h("a", { href: "./AGENTS.md", target: "_blank", rel: "noopener" }, "給 AI 的擴充手冊"), "。"),
      names.length ? [h("h3", {}, "自己造的"), h("div", { class: "row" }, names.map(s => h("button", { type: "button", onclick: () => open("dex", s.id) }, s.name)), h("button", { type: "button", onclick: () => { store.set("custom", {}); open("make", "清掉了，重新整理之後就不會再出現。"); } }, "全部清掉"))] : null];
  }

  // 棲地條件還差什麼（玩家提示和修改器共用）
  ui.lack = q => q.k === "cell" ? `${db.mats[db.matId[q.v]].name} ${Math.min(q.have, 9999)}/${q.want}` : q.k === "time" ? `要${{ day: "白天", dusk: "黃昏", night: "晚上" }[q.v]}` : q.k === "dim" ? `要在${db.dims[q.v]?.name}` : `附近要有${q.v.startsWith("id:") ? db.species[q.v.slice(3)]?.name : db.tags[q.v.slice(4)] ? `「${db.tags[q.v.slice(4)].split("，")[0]}」的` : q.v}`;
  const feel = q => q.includes(":") && !q.startsWith("has:") ? nm(q).replace(/^有「(.*)」特質的$/, "$1的") : q.startsWith("has:") ? STATUSES[q.slice(4)]?.name : q === "self" ? "同伴" : q === "watched" ? "被一直盯著" : q;
  ui.feel = L => (L ?? []).map(feel).join("、");
  // ---- 觀察卡 ----
  ui.card = e => {
    const C = $("card"); document.body.classList.toggle("picked", !!e && !e.dead); if (!e || e.dead) { C.hidden = true; return; } if (C.uid !== e.uid || C.own !== e.own) { C.uid = e.uid; C.own = e.own; const m = (k, c) => h("div", { class: "meter" }, k, h("i", { style: `--c:${c}` })); C.replaceChildren(h("h2", {}, app.player?.nick(e) ?? e.sp.name), h("p"), h("ul", { class: "todo" }), ...(e.sp.kind === "object" ? [] : [m("飽足", "#e0913a"), m("體力", "#3f8fe0"), m("心情", "#e0578f")]), h("div", { class: "row" }, h("button", { type: "button", onclick: () => open("dex", e.sp.id) }, "圖鑑"), app.player?.on && !e.own && !e.boss && e.sp.kind !== "object" ? h("button", { type: "button", id: "petbtn", onclick: () => app.W.pet(e) }, "摸摸") : null, app.player?.on && e.own && e.sp.skill?.cool ? h("button", { type: "button", id: "useskill", onclick: () => app.player.cast(e.own) }, e.sp.skill.name) : null, h("button", { type: "button", id: "follow", onclick: () => { app.follow = app.follow === e ? null : e; } }, "跟拍"), app.player?.on && e.sp.kind === "object" && !e.sp.tags.includes("portal") ? h("button", { type: "button", id: "bagit", onclick: () => app.player.stow(e) }, "收進背包") : null, app.player?.on && e.own ? h("button", { type: "button", id: "homebtn", onclick: () => app.player.profile(e.own) }, "近況") : null, app.player?.on && e.own ? h("button", { type: "button", id: "partybtn", onclick: ev => { app.player.toggle(e.own); ev.target.textContent = e.mate ? "留下" : "帶走"; } }, e.mate ? "留下" : "帶走") : null, h("button", { type: "button", onclick: () => app.pick(null) }, "關閉"))); }
    if (app.player?.on) C.querySelector(".todo").replaceChildren(...app.player.todo(e).map(([t, ok, n]) => h("li", { class: ok ? "ok" : "" }, t, n ? h("small", {}, ` ${n}`) : ""))); C.hidden = false; const B = C.querySelectorAll(".meter i"); if (B.length) [e.hunger, e.energy, e.mood].forEach((v, i) => B[i].style.setProperty("--v", v)); $("follow")?.setAttribute("aria-pressed", app.follow === e);
    const st = Object.keys(e.st).map(k => STATUSES[k]?.name).filter(Boolean).join("、"); C.querySelector("p").textContent = (app.player?.on && e.sp.kind !== "object" && !e.boss ? `${app.player.level(e)}　` : "") + (e.held ? "被你抓著" : e.sp.kind === "object" ? OBJ[e.sp.id] ?? "安安靜靜待在這裡" : e.asleep ? "睡著了" : e.follow ? `跟著${e.follow.sp.name}` : (VERBS[e.act?.do]?.text ?? "發呆").split("，")[0]) + (st ? `（${st}）` : "");
  };
  ui.log = (t, first, mute) => { if (mute) return; const L = $("log"); L.append(h("p", {}, first ? h("b", {}, "新 ") : "", t)); while (L.children.length > 3) L.firstChild.remove(); const n = L.lastChild; setTimeout(() => n.remove(), 6000); };
  // 紅印章排隊蓋，不會互相蓋掉；排太長就把最舊的改寫到旁邊的紀錄
  const Q = []; let busy = 0;
  const next = () => { const s = Q.shift(); if (!s) { busy = 0; $("stampbox").replaceChildren(); return; } $("stampbox").replaceChildren(h("div", {}, h("b", {}, s[0]), h("small", {}, s[1]))); busy = setTimeout(next, Q.length ? 2200 : 3400); };
  ui.stamp = (big, small) => { Q.push([big, small]); if (Q.length > 3) ui.log(Q.shift()[0], true); if (!busy) next(); };
  ui.calmStamps = () => { clearTimeout(busy); busy = 0; Q.length = 0; };
  // 玩家模式：先把開發者的工具收起來（完整的玩家流程之後才做）
  ui.setMode = m => { ui.mode = m; document.body.classList.toggle("player", m === "player"); if (m === "player") { setTool("hand"); if (ui.page === "law" || ui.page === "make") open(null); } };
  ui.setMats = m => { ui.mats = m; document.body.classList.toggle("canpaint", !!m?.length); if (m?.length && !m.includes(ui.mat)) ui.mat = m[0]; if (m?.length) ui.size = Math.min(ui.size, 4); tray(); };
  ui.sheet = (t, kids) => { open("sheet", [h("h2", {}, t), ...kids]); };
  ui.mode = "dev"; ui.mats = null;
  ui.tray = tray; ui.setTool = setTool; setTool("hand");
  return ui;
}
