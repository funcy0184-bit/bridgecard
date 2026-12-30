// 《格外》資料工具：檢查、更新清單、產生文件。改完 data/ 之後跑一次。
//   node scripts/gewai.mjs          檢查全部資料，更新 manifest.json 和 docs/CATALOG.md
//   node scripts/gewai.mjs --check  只檢查，不寫檔（清單或文件過期也算失敗）
//   node scripts/gewai.mjs add 檔案.json   檢查一份新生物，通過就放進 data/species/
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildDB, matches } from "../public/gewai/src/db.js";
import { loadRaw } from "../public/gewai/src/load.js";
import { validateAll, validateSpecies } from "../public/gewai/src/validate.js";
import * as V from "../public/gewai/src/vocab.js";

export const ROOT = fileURLToPath(new URL("../public/gewai/", import.meta.url));
const names = d => readdirSync(ROOT + d).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5)).sort();
const manifest = () => JSON.stringify({ dimensions: names("data/dimensions"), species: names("data/species"), bosses: names("data/bosses") }, null, 1) + "\n";
export const readJSON = p => p === "data/manifest.json" ? JSON.parse(manifest()) : JSON.parse(readFileSync(ROOT + p, "utf8"));
export const loadDB = async () => buildDB(await loadRaw(async p => readJSON(p)));

export function catalog(db) {
  const S = Object.values(db.species), E = db.elements, nm = q => { const [k, v] = [q.slice(0, q.indexOf(":")), q.slice(q.indexOf(":") + 1)]; return k === "cell" ? db.mats[db.matId[v]].name : k === "id" ? db.species[v]?.name ?? v : k === "tag" ? `#${v}` : k === "elem" ? E[v].name : q; };
  const L = ["# 《格外》目錄（自動產生，不要手改）", "", "由 `node scripts/gewai.mjs` 從 `data/` 產生。想知道「現在有什麼」看這份，想知道「怎麼加」看 [AGENTS.md](../AGENTS.md)。", ""];
  const table = (h, rows) => { L.push(`| ${h.join(" | ")} |`, `|${h.map(() => "---").join("|")}|`, ...rows.map(r => `| ${r.map(c => String(c).replace(/\|/g, "／")).join(" | ")} |`), ""); };
  L.push(`## 格靈 ${S.length} 種`, ""); table(["id", "名字", "種類", "元素", "標籤", "住在", "吃什麼", "被誰吃"], S.map(s => [s.id, s.name, { creature: "生物", spirit: "靈體", object: "物件" }[s.kind], s.elements.map(e => E[e].name).join("・"), s.tags.join(" "), s.home ? `${db.dims[s.home.dim].name}：${(s.home.biomes ?? []).map(b => db.dims[s.home.dim].biomes.find(q => q.id === b).name).join("、")}` : "到處", s.diet.map(nm).join("、") || "—", S.filter(o => o.id !== s.id && (s.kind !== "object" || s.tags.includes("edible") || s.tags.includes("drink")) && o.dietEnts.some(q => matches(q, s, o))).map(o => o.name).join("、") || "—"]));
  L.push(`## 維度 ${Object.keys(db.dims).length} 個、生態系 ${Object.values(db.dims).reduce((n, d) => n + d.biomes.length, 0)} 個`, ""); table(["維度", "定律", "重力 [x, y]", "彈性加成", "生態系（id）"], Object.values(db.dims).map(d => [`${d.name} \`${d.id}\``, d.law, `[${d.gravity}]${d.rotate ? `，每 ${d.rotate} 秒換方向` : ""}`, d.bounce, d.biomes.map(b => `${b.name}（${b.id}）`).join("、")]));
  const who = q => q.startsWith("id:") ? db.species[q.slice(3)].name : q.startsWith("elem:") ? `${E[q.slice(5)].name}系` : `#${q.slice(4)}`; L.push(`## 守關的大傢伙 ${Object.keys(db.bosses).length} 隻`, ""); table(["id", "名字", "在哪", "體力", "弱點（打起來加倍）", "給什麼", "打開"], Object.values(db.bosses).map(b => [b.id, b.name, `${db.dims[b.dim].name}：${db.dims[b.dim].biomes.find(q => q.id === b.biome).name}`, b.hp, b.keys.map(k => who(k[0])).join("、"), b.part.name, b.opens.map(d => db.dims[d].name).join("、") || "全部材質"]));
  const K = Object.keys(E); L.push(`## 元素反應 ${Object.keys(db.interactions.elements).length} 種（${K.length} 個元素兩兩全滿）`, ""); table(["組合", "反應", "說明"], Object.entries(db.interactions.elements).map(([k, r]) => [k.split("+").map(e => E[e].name).join(" × "), r.name, r.text]));
  L.push(`## 標籤反應 ${db.interactions.tags.length} 種`, ""); table(["a", "b", "反應", "說明"], db.interactions.tags.map(r => [r.a, r.b, r.name, r.text]));
  L.push(`## 專屬彩蛋 ${db.interactions.pairs.length} 種`, ""); table(["誰", "遇到", "反應", "說明"], db.interactions.pairs.map(r => [db.species[r.a].name, db.species[r.b].name, r.name, r.text]));
  L.push(`## 材質 ${db.mats.length} 種`, ""); table(["id", "名字", "狀態", "元素", "密度", "特性"], db.mats.map(m => [m.id, m.name, { empty: "空", solid: "固體", powder: "粉末", liquid: "液體", gas: "氣體" }[m.state] + (m.passable ? "（可穿過）" : ""), m.element ? E[m.element].name : "—", m.density, [m.food && `可吃 +${m.food}，吃完變${db.mats[db.matId[m.eatenTo]].name}`, m.bounce && `彈性 ${m.bounce}`, m.light && "發光", m.grow && "會生長", m.friction !== undefined && m.friction < 0.35 && "很滑"].filter(Boolean).join("；") || "—"]));
  L.push(`## 材質反應 ${db.reactions.length} 種`, ""); const q = i => db.mats[db.matId[i]].name; table(["碰在一起", "變成", "名字"], db.reactions.map(r => [`${q(r.a)}＋${q(r.b)}`, `${q(r.toA)}＋${q(r.toB)}`, r.name]));
  return L.join("\n");
}
// AGENTS.md 裡的詞彙表也從 vocab.js 產生，夾在兩個標記中間
export function vocabMd(db) {
  const L = [], sec = (t, o, f = ([k, v]) => `- \`${k}\`：${v}`) => L.push(`**${t}**`, "", ...Object.entries(o).map(f), ""), par = ([k, v]) => `- \`${k}\`：${v.text}${Object.keys(v.params).length ? `。${Object.entries(v.params).map(([p, d]) => `\`${p}\`${v.need?.includes(p) ? "（必填）" : ""} ${d}`).join("；")}` : ""}`;
  sec("種類 kind", V.KINDS); sec("移動方式 move.type", V.MOVES); sec("元素 elements", db.elements, ([k, v]) => `- \`${k}\`（${v.name}）：${v.text}`); sec("標籤 tags", db.tags); sec("選擇器（diet、fear、near、to、from… 都用這套）", V.SELECTORS); sec("條件 brain[].when", V.CONDITIONS); sec("行為 brain[].do", V.VERBS, par); sec("效果 effects／onPet", V.EFFECTS, par); sec("狀態 status", V.STATUSES, ([k, v]) => `- \`${k}\`（${v.name}）：${v.text}`); sec("氣場 aura.type", V.AURAS); sec("台詞時機 lines", V.LINES); sec("收服步驟 tame[].type", V.TAME); sec("招式對象 skill.to", V.SKILL_TO);
  L.push(`**小圖示 fx**：${V.FX.map(x => `\`${x}\``).join(" ")}`, "", `**音效 sound**：${V.SOUNDS.map(x => `\`${x}\``).join(" ")}`, "", `**叫聲波形 voice.wave**：${V.WAVES.map(x => `\`${x}\``).join(" ")}`, "", `**材質 cell**：${db.mats.filter(m => !m.hidden).map(m => `\`${m.id}\`${m.name}`).join("、")}`, "", `**維度與生態系**：${Object.values(db.dims).map(d => `\`${d.id}\`${d.name}（${d.biomes.map(b => `\`${b.id}\`${b.name}`).join("、")}）`).join("；")}`);
  return L.join("\n");
}
const MARK = /(<!-- 詞彙表開始[^>]*-->\n)[\s\S]*(\n<!-- 詞彙表結束 -->)/;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, file] = process.argv.slice(2), db = await loadDB(); let bad = 0; const fail = m => { bad++; console.log(`✗ ${m}`); };
  if (cmd === "add") {
    let s; try { s = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.log(`✗ 讀不懂這個檔案：${e.message}`); process.exit(1); }
    const r = validateSpecies(s, db); r.warnings.forEach(w => console.log(`△ ${w}`)); if (r.errors.length) { r.errors.forEach(fail); process.exit(1); }
    writeFileSync(`${ROOT}data/species/${s.id}.json`, readFileSync(file, "utf8")); console.log(`✓ ${s.name} 已放進 data/species/${s.id}.json，再跑一次不帶參數的指令更新清單`); process.exit(0);
  }
  validateAll(db).forEach(fail); { const { GUARD, FOE } = await import("../public/gewai/src/vigil.js"), A = readJSON("data/vigil.json").art; for (const k in GUARD) if (!db.species[k]) fail(`守營地的夥伴 ${k} 不存在`); for (const k of [...Object.keys(FOE).filter(k => k !== "boss"), "wall0", "wall1", "wall2", "wall3", "lamp0", "lamp1", "lamp2", "glow"]) if (!A[k]?.frames?.length) fail(`守營地缺圖 ${k}`); } for (const id of names("data/species")) if (readJSON(`data/species/${id}.json`).id !== id) fail(`${id}.json 的檔名跟 id 對不上`);
  const ag = existsSync(ROOT + "AGENTS.md") ? readFileSync(ROOT + "AGENTS.md", "utf8") : "", out = { "data/manifest.json": manifest(), "docs/CATALOG.md": catalog(db) }; if (ag) out["AGENTS.md"] = ag.replace(MARK, (_, a, b) => a + vocabMd(db) + b);
  for (const [p, t] of Object.entries(out)) { const old = existsSync(ROOT + p) ? readFileSync(ROOT + p, "utf8") : ""; if (old === t) continue; if (cmd === "--check") fail(`${p} 過期了，跑 node scripts/gewai.mjs 更新`); else { writeFileSync(ROOT + p, t); console.log(`↻ 更新 ${p}`); } }
  console.log(bad ? `✗ ${bad} 個問題` : `✓ ${Object.keys(db.species).length} 種格靈、${db.mats.length} 種材質、${Object.keys(db.dims).length} 個維度、${Object.keys(db.bosses).length} 隻守關，全部通過`); process.exit(bad ? 1 : 0);
}
