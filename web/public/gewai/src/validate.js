// 驗收員：檢查一份生物 JSON 能不能放進世界。遊戲裡的「造物」面板和 node tools 都用這一支。
// 回傳 { errors, warnings }；errors 是空的才能放進去。
import { AURAS, CONDITIONS, EFFECTS, FX, KINDS, LINES, MOVES, SKILL_TO, SOUNDS, STATUSES, TAME, VERBS, WAVES } from "./vocab.js";

const COND = new Set(Object.keys(CONDITIONS).map(k => k.split(":")[0]));
const list = v => Object.keys(v).join("、");
const FIELDS = new Set(["id", "name", "kind", "rarity", "text", "joke", "elements", "tags", "body", "move", "sprite", "home", "diet", "fear", "aura", "trail", "onPet", "brain", "voice", "lines", "discover", "skill", "asCell", "personality", "likes", "dislikes", "tame", "produce", "teach"]);

export function validateSpecies(s, db, { existing = true } = {}) {
  const errors = [], warnings = [], bad = m => errors.push(m), hmm = m => warnings.push(m);
  if (!s || typeof s !== "object" || Array.isArray(s)) return { errors: ["最外層要是一個 { … } 物件"], warnings };
  const arr = (v, name) => { if (v === undefined) return []; if (!Array.isArray(v)) { bad(`${name} 要是陣列 [ … ]`); return []; } return v; };
  const num = (v, name, a, b) => { if (v === undefined) return; if (typeof v !== "number" || !Number.isFinite(v)) bad(`${name} 要是數字`); else if (v < a || v > b) bad(`${name} 要在 ${a}～${b} 之間，現在是 ${v}`); };
  const sel = (v, name) => {
    if (typeof v !== "string") return bad(`${name} 要是選擇器文字，例如 "tag:warm"`);
    if (v === "any" || v === "self") return; if (v === "cursor") { if (!name.endsWith("的 from")) bad(`${name}：cursor 只能用在 flee 的 from`); return; } const i = v.indexOf(":"), k = v.slice(0, i), q = v.slice(i + 1);
    if (k === "id") { if (!db.species[q] && q !== s.id) hmm(`${name}：現在還沒有叫 ${q} 的生物`); } else if (k === "tag") { if (!db.tags[q]) bad(`${name}：沒有「${q}」這個標籤，可用：${list(db.tags)}`); } else if (k === "elem") { if (!db.elements[q]) bad(`${name}：沒有「${q}」這個元素，可用：${list(db.elements)}`); } else if (k === "cell") { if (db.matId[q] === undefined) bad(`${name}：沒有「${q}」這種材質，可用：${list(db.matId)}`); } else if (k === "kind") { if (!KINDS[q]) bad(`${name}：kind 只有 ${list(KINDS)}`); } else bad(`${name}：看不懂「${v}」，要寫成 id:／tag:／elem:／kind:／cell:、self 或 any`);
  };
  // 身分
  for (const k of Object.keys(s)) if (!FIELDS.has(k)) hmm(`沒有「${k}」這個欄位，會被忽略`);
  for (const k of Object.keys(s.home ?? {})) if (!["dim", "biomes", "pop"].includes(k)) hmm(`home 沒有「${k}」這個欄位，會被忽略`);
  if (!/^[a-z][a-z0-9]{1,23}$/.test(s.id ?? "")) bad("id 要用 2～24 個小寫英文或數字，開頭是英文"); else if (existing && db.species[s.id]) hmm(`已經有 ${s.id} 了，放進去會取代牠`);
  if (typeof s.name !== "string" || !s.name.trim() || [...s.name].length > 10) bad("name 要有，最多 10 個字");
  if (!KINDS[s.kind]) bad(`kind 要是 ${list(KINDS)} 其中一個`);
  if (typeof s.text !== "string" || s.text.length < 6) bad("text（圖鑑介紹）至少寫一句話"); else if (s.text.length > 160) bad("text 太長了，160 字以內");
  num(s.rarity, "rarity", 1, 5);
  const E = arr(s.elements, "elements"); if (!E.length || E.length > 2) bad("elements 要 1～2 個，第一個是主元素"); E.forEach(e => { if (!db.elements[e]) bad(`沒有「${e}」這個元素，可用：${list(db.elements)}`); });
  const T = arr(s.tags, "tags"); if (!T.length) hmm("沒有 tags 的話，只會觸發元素反應，少很多戲"); T.forEach(t => { if (!db.tags[t]) bad(`沒有「${t}」這個標籤，可用：${list(db.tags)}`); });
  // 身體
  const B = s.body ?? {}; num(B.mass, "body.mass", 0.1, 12); num(B.density, "body.density", 0.05, 12); num(B.bounce, "body.bounce", 0, 0.95); num(B.friction, "body.friction", 0, 1.5); num(B.gravity, "body.gravity", -2, 3);
  const M = s.move ?? {}; if (s.kind !== "object" && !MOVES[M.type]) bad(`move.type 要是 ${list(MOVES)} 其中一個`); num(M.speed, "move.speed", 0, 140); num(M.jump, "move.jump", 0, 420);
  // 像素圖
  const P = s.sprite?.palette ?? {}, F = arr(s.sprite?.frames, "sprite.frames"); if (!F.length) bad("sprite.frames 至少要一張圖"); if (F.length > 8) bad("sprite.frames 最多 8 張");
  for (const [k, c] of Object.entries(P)) { if ([...k].length !== 1 || k === ".") bad(`調色盤的代號要是一個字元，而且不能用「.」：${k}`); if (!/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(c)) bad(`顏色要寫成 #rrggbb 或 #rrggbbaa：${k} → ${c}`); }
  const W = F[0]?.[0]?.length, H = F[0]?.length, unknown = new Set(); let ink = 0;
  F.forEach((f, i) => { if (!Array.isArray(f) || !f.every(r => typeof r === "string")) return bad(`第 ${i + 1} 張圖要是文字陣列`); if (f.length !== H) bad(`第 ${i + 1} 張圖有 ${f.length} 列，要跟第一張一樣 ${H} 列`); f.forEach((r, y) => { if (r.length !== W) bad(`第 ${i + 1} 張圖第 ${y + 1} 列有 ${r.length} 格，應該要 ${W} 格`); for (const c of r) if (c !== ".") { ink++; if (!P[c]) unknown.add(c); } }); });
  for (const [i, f] of arr(s.sprite?.walk, "sprite.walk").entries()) if (!Array.isArray(f) || f.length !== H || f.some(r => typeof r !== "string" || r.length !== W || [...r].some(c => c !== "." && !P[c]))) bad(`sprite.walk 第 ${i + 1} 張的大小要跟 frames 一樣，而且只能用調色盤有的代號`);
  if ((s.sprite?.walk?.length ?? 0) > 8) bad("sprite.walk 最多 8 張");
  if (unknown.size) bad(`圖裡用到調色盤沒有的代號：${[...unknown].join(" ")}`); if (F.length && !ink) bad("圖是空白的"); if (W > 44 || H > 40) bad(`圖最大 44×40，現在是 ${W}×${H}`); else if (W && (W < 6 || H < 6)) bad("圖至少 6×6，不然看不到"); if (s.kind === "creature" && !P.E && !P.G) hmm("調色盤沒有 E（眼睛）的話不會眨眼");
  // 家、食物、腦
  if (s.kind !== "object") {
    const D = db.dims[s.home?.dim]; if (!s.home) hmm("沒有 home 的話不會自然出現，只能手動召喚或靠棲地吸引"); else if (!D) bad(`home.dim 要是 ${list(db.dims)} 其中一個`); else { arr(s.home.biomes, "home.biomes").forEach(b => { if (!D.biomes.some(q => q.id === b)) bad(`${D.name}沒有「${b}」這個生態系，可用：${D.biomes.map(q => q.id).join("、")}`); }); const p = s.home.pop; if (p && !(Array.isArray(p) && p.length === 2 && p[0] >= 0 && p[1] >= p[0] && p[1] <= 20)) bad("home.pop 要寫成 [最少, 最多]，最多 20"); }
    if (!arr(s.diet, "diet").length) bad("diet 至少要一種食物，不然會餓死"); else if (!s.diet.some(d => String(d).startsWith("cell:"))) hmm("diet 建議至少放一種 cell:，地形會再生，比較不會餓死");
    const R = arr(s.brain, "brain"); if (!R.length) bad("brain 至少要一條規則"); else { if (!R.at(-1)?.when?.includes?.("always")) bad('brain 最後一條的 when 要是 ["always"]，保證永遠有事做'); if (!R.some(r => r?.do === "sleep") && !R.some(r => r?.when?.includes?.("tired"))) hmm("沒有 sleep，體力掉光之後只會很累地走"); if (!R.some(r => r?.do === "forage")) bad("brain 要有一條 forage，不然牠不會找東西吃"); }
    R.forEach((r, i) => {
      const n = `brain 第 ${i + 1} 條`; if (!Array.isArray(r?.when)) return bad(`${n}：when 要是陣列`);
      r.when.forEach(c => { const q = String(c).replace(/^!/, ""), k = q.split(":")[0]; if (!COND.has(k)) return bad(`${n}：沒有「${c}」這個條件，可用：${[...COND].join("、")}`); if (k === "near") sel(q.slice(5), `${n} 的 near`); if (k === "has" && !STATUSES[q.slice(4)]) bad(`${n}：沒有「${q.slice(4)}」這個狀態`); if (k === "chance" && !(+q.slice(7) >= 0 && +q.slice(7) <= 1)) bad(`${n}：chance 要在 0～1`); });
      const v = VERBS[r.do]; if (!v) return bad(`${n}：沒有「${r.do}」這個行為，可用：${list(VERBS)}`); for (const p of v.need ?? []) if (r.with?.[p] === undefined) bad(`${n}：${r.do} 要在 with 裡寫 ${p}`); for (const p of Object.keys(r.with ?? {})) if (!v.params[p]) bad(`${n}：${r.do} 沒有 ${p} 這個參數`);
      for (const p of ["to", "from", "on", "around"]) if (r.with?.[p] !== undefined && VERBS[r.do].params[p]) sel(r.with[p], `${n} 的 ${p}`); if (r.with?.cell && db.matId[r.with.cell] === undefined) bad(`${n}：沒有「${r.with.cell}」這種材質`);
    });
  }
  if (s.asCell !== undefined && db.matId[s.asCell] === undefined) bad(`asCell 沒有「${s.asCell}」這種材質`);
  arr(s.diet, "diet").forEach(d => sel(d, "diet")); arr(s.fear, "fear").forEach(d => sel(d, "fear"));
  arr(s.aura, "aura").forEach(a => { if (!AURAS[a?.type]) bad(`aura.type 要是 ${list(AURAS)} 其中一個`); num(a?.radius, "aura.radius", 10, 200); num(a?.power, "aura.power", 0, 3); });
  if (s.trail) { if (db.matId[s.trail.cell] === undefined) bad("trail.cell 要是有的材質"); num(s.trail.chance, "trail.chance", 0, 1); }
  checkEffects(arr(s.onPet, "onPet"), "onPet", db, errors);
  // 養成
  const cell = (c, n) => { if (db.matId[c] === undefined) bad(`${n} 沒有「${c}」這種材質`); }, cond = (L, n) => arr(L, n).forEach(c => { const q = String(c).replace(/^!/, ""), k = q.split(":")[0]; if (!COND.has(k)) bad(`${n}：沒有「${c}」這個條件`); if (k === "near") sel(q.slice(5), n); if (k === "has" && !STATUSES[q.slice(4)]) bad(`${n}：沒有「${q.slice(4)}」這個狀態`); if (k === "doing" && !VERBS[q.slice(6)]) bad(`${n}：沒有「${q.slice(6)}」這個行為`); });
  if (s.personality !== undefined && (typeof s.personality !== "string" || [...s.personality].length > 30)) bad("personality 是一句話，30 字以內");
  for (const f of ["likes", "dislikes"]) arr(s[f], f).forEach(q => COND.has(String(q).split(":")[0]) ? cond([q], f) : sel(q, f)); arr(s.teach, "teach").forEach(c => cell(c, "teach"));
  const TM = arr(s.tame, "tame"); if (TM.length > 4) bad("tame 最多 4 步"); TM.forEach((t, i) => { const n = `tame 第 ${i + 1} 步`; if (!TAME[t?.type]) return bad(`${n}：type 要是 ${list(TAME)}`); if (typeof t.label !== "string" || !t.label || [...t.label].length > 24) bad(`${n}：label 要寫給玩家看的一句話，24 字以內`); num(t.count, `${n} 的 count`, 1, 9); num(t.sec, `${n} 的 sec`, 0.5, 60); if (t.when) cond(t.when, n); if (t.type === "when" && !t.when) bad(`${n}：要寫 when`); if (t.type === "feed" && t.target !== "any") sel(t.target, n); if (t.type === "react" && !/^(pair|tag|elem):./.test(t.key ?? "")) bad(`${n}：key 要寫成 pair:甲+乙 或 tag:反應名`); });
  if (s.produce) { const p = s.produce; num(p.every, "produce.every", 20, 600); num(p.n, "produce.n", 1, 20); if (p.every === undefined) bad("produce 要寫 every"); if (p.cell) cell(p.cell, "produce"); else if (p.id) { if (!db.species[p.id]) bad(`produce 找不到 ${p.id}`); } else if (!p.count) bad("produce 要寫 cell、id 或 count"); }
  const K = s.skill; if (K) { if (!K.name || !K.text) bad("skill 要有 name 和 text"); if (K.cool !== undefined) { num(K.cool, "skill.cool", 4, 120); num(K.radius, "skill.radius", 20, 800); num(K.rage, "skill.rage", 0, 60); num(K.reveal, "skill.reveal", 0, 800); if (!SKILL_TO[K.to]) bad(`skill.to 要是 ${list(SKILL_TO)}`); checkEffects(arr(K.effects, "skill.effects"), "skill", db, errors); if (K.turn) { arr(K.turn.from, "skill.turn.from").forEach(c => cell(c, "skill.turn")); cell(K.turn.to, "skill.turn"); } if (K.gift && !db.species[K.gift]) bad(`skill.gift 找不到 ${K.gift}`); } }
  for (const [k, p] of Object.entries(s.sprite?.poses ?? {})) { if (!arr(p?.rows, `poses.${k}`).length || p.rows.length !== H || p.rows.some(r => r.length !== W)) bad(`poses.${k} 的大小要跟 frames 一樣`); else for (const c of new Set(p.rows.join(""))) if (c !== "." && !P[c]) bad(`poses.${k} 用到調色盤沒有的代號 ${c}`); if (!p?.when) bad(`poses.${k} 要寫 when`); else cond(p.when, `poses.${k}`); }
  // 聲音、台詞、發現
  const V = s.voice ?? {}; if (V.wave && !WAVES.includes(V.wave)) bad(`voice.wave 要是 ${WAVES.join("、")} 其中一個`); num(V.base, "voice.base", 40, 2400); num(V.speed, "voice.speed", 0.02, 0.6); arr(V.shape, "voice.shape").forEach(n => num(n, "voice.shape", -24, 24));
  for (const [k, v] of Object.entries(s.lines ?? {})) { if (!LINES[k]) bad(`lines 沒有「${k}」，可用：${list(LINES)}`); arr(v, `lines.${k}`).forEach(t => { if (typeof t !== "string" || [...t].length > 24) bad(`台詞每句最多 24 個字：${t}`); }); }
  const d = s.discover; if (d) { if (!d.hint) bad("discover.hint 要寫一句提示"); if (d.dim && !db.dims[d.dim]) bad("discover.dim 沒有這個維度"); if (d.time && !["day", "dusk", "night"].includes(d.time)) bad("discover.time 要是 day、dusk 或 night"); for (const [c, n] of Object.entries(d.cells ?? {})) { if (db.matId[c] === undefined) bad(`discover.cells 沒有「${c}」這種材質`); num(n, `discover.cells.${c}`, 1, 4000); } arr(d.near, "discover.near").forEach(q => sel(q, "discover.near")); } else if (s.kind !== "object") hmm("沒有 discover 的話，玩家不能用棲地把牠引出來");
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

export function checkEffects(list_, where, db, errors) {
  for (const f of list_) {
    const v = EFFECTS[f?.do]; if (!v) { errors.push(`${where}：沒有「${f?.do}」這個效果，可用：${list(EFFECTS)}`); continue; }
    for (const p of v.need ?? []) if (f[p] === undefined) errors.push(`${where}：${f.do} 少了 ${p}`);
    for (const p of Object.keys(f)) if (!["do", "to", "unless"].includes(p) && !v.params[p]) errors.push(`${where}：${f.do} 沒有 ${p} 這個參數`);
    if (f.to && !["a", "b", "both"].includes(f.to)) errors.push(`${where}：to 要是 a、b 或 both`);
    if (f.cell && db.matId[f.cell] === undefined) errors.push(`${where}：沒有「${f.cell}」這種材質`);
    if (["status", "cure"].includes(f.do) && !STATUSES[f.id]) errors.push(`${where}：沒有「${f.id}」這個狀態`);
    if (f.do === "sound" && !SOUNDS.includes(f.id)) errors.push(`${where}：沒有「${f.id}」這個音效`);
    if (f.do === "fx" && !FX.includes(f.id)) errors.push(`${where}：沒有「${f.id}」這個小圖示`);
    if (f.do === "spawn" && !db.species[f.id]) errors.push(`${where}：spawn 找不到 ${f.id}`);
  }
}

// 整個世界的資料一起檢查：互動表滿不滿、材質和場景有沒有寫錯字
export function validateAll(db) {
  const errors = [], names = new Set(), K = Object.keys(db.elements), I = db.interactions;
  for (const s of Object.values(db.species)) { for (const e of validateSpecies(s, db, { existing: false }).errors) errors.push(`${s.id}：${e}`); if (names.has(s.name)) errors.push(`${s.id}：名字「${s.name}」重複`); names.add(s.name); }
  K.forEach((a, i) => K.slice(i).forEach(b => { const r = I.elements[`${a}+${b}`]; if (!r) errors.push(`元素反應缺 ${a}+${b}`); else { if (!r.name || !r.text || !r.effects?.length) errors.push(`元素反應 ${a}+${b} 要有 name、text、effects`); checkEffects(r.effects, `${a}+${b}`, db, errors); } }));
  if (Object.keys(I.elements).length !== K.length * (K.length + 1) / 2) errors.push("元素反應的數量不對，有多的或寫反的");
  for (const r of I.pairs) { for (const q of [r.a, r.b]) if (!db.species[q]) errors.push(`pairs「${r.name}」找不到 ${q}`); checkEffects(r.effects, `pairs「${r.name}」`, db, errors); }
  for (const s of Object.values(db.species)) for (const t of s.tame ?? []) if (t.type === "react" && !(t.key.startsWith("pair:") ? I.pairs.some(r => `pair:${r.a}+${r.b}` === t.key) : t.key.startsWith("tag:") ? I.tags.some(r => `tag:${r.name}` === t.key) : I.elements[t.key.slice(5)])) errors.push(`${s.id} 的 tame 用了不存在的反應 ${t.key}`);
  for (const r of I.tags) { for (const q of [r.a, r.b]) if (q !== "any" && !(q.startsWith("tag:") && db.tags[q.slice(4)]) && !(q.startsWith("elem:") && db.elements[q.slice(5)])) errors.push(`tags「${r.name}」的 ${q} 不存在`); checkEffects(r.effects, `tags「${r.name}」`, db, errors); }
  for (const m of db.mats) { for (const k of ["eatenTo", "decay"]) if (m[k] && db.matId[m[k]] === undefined) errors.push(`材質 ${m.id} 的 ${k} 不存在`); if (m.element && !db.elements[m.element]) errors.push(`材質 ${m.id} 的元素不存在`); checkEffects(m.touch ?? [], `材質 ${m.id}`, db, errors); for (const g of m.grow ?? []) for (const k of ["on", "to", "near"]) if (g[k] && db.matId[g[k]] === undefined) errors.push(`材質 ${m.id} 的 grow.${k} 不存在`); }
  for (const r of db.reactions) for (const k of ["a", "b", "toA", "toB"]) if (db.matId[r[k]] === undefined) errors.push(`材質反應「${r.name}」的 ${k} 不存在：${r[k]}`);
  for (const [k, s] of Object.entries(db.stamps.stamps)) for (const row of s.rows) { if (row.length !== s.rows[0].length) errors.push(`場景 ${k} 寬度不齊`); for (const c of row) if (c !== "." && db.matId[db.stamps.legend[c]] === undefined) errors.push(`場景 ${k} 有沒定義的字：${c}`); }
  for (const d of Object.values(db.dims)) for (const b of d.biomes) { for (const k of ["top", "sub", "deep"]) if (db.matId[b[k]] === undefined) errors.push(`${d.id}/${b.id} 的 ${k} 不存在`); for (const f of b.features ?? []) if (f.stamp && !db.stamps.stamps[f.stamp]) errors.push(`${d.id}/${b.id} 用了不存在的場景 ${f.stamp}`); for (const [p] of b.props ?? []) if (!db.species[p]) errors.push(`${d.id}/${b.id} 的 props 找不到 ${p}`); }
  for (const d of Object.values(db.dims)) { for (const l of d.layers ?? []) { for (const c of [l.rock, l.pool, l.flood, ...(l.ores ?? []).map(o => o.cell)]) if (c && db.matId[c] === undefined) errors.push(`${d.id}/${l.id} 沒有材質 ${c}`); for (const [g] of l.guests ?? []) if (!db.species[g]) errors.push(`${d.id}/${l.id} 的 guests 找不到 ${g}`); } for (const [s] of d.camp?.stamps ?? []) if (!db.stamps.stamps[s]) errors.push(`${d.id} 營地用了不存在的場景 ${s}`); }
  for (const b of Object.values(db.bosses)) for (const e of validateBoss(b, db)) errors.push(`守關 ${b.id}：${e}`);
  for (const d of Object.values(db.dims)) if (d.id !== "ingrid" && !Object.values(db.bosses).some(b => b.opens.includes(d.id))) errors.push(`沒有哪一隻守關會打開${d.name}，玩家去不了`);
  return errors;
}
// 守關的大傢伙：數字和條件太怪的話會打不贏或太好打
export function validateBoss(b, db) {
  const E = [], bad = m => E.push(m), D = db.dims[b.dim], text = (v, n) => { if (typeof v !== "string" || !v) bad(`${n} 要寫一句話`); }, who = (q, n) => { const [k, v] = String(q).split(":"); if (!({ id: db.species, tag: db.tags, elem: db.elements }[k]?.[v])) bad(`${n} 的 ${q} 不存在`); };
  for (const k of ["name", "text", "clue", "weak"]) text(b[k], k); if (!D) bad("dim 不存在"); else if (!D.biomes.some(q => q.id === b.biome)) bad("biome 不在這個維度裡"); if (!(b.at > 0.1 && b.at < 0.9)) bad("at 要在 0.1～0.9 之間"); if (!db.species[b.small] || db.species[b.small].kind === "object") bad("small 要是一隻格靈");
  const S = b.sprite, P = S?.palette ?? {}, all = [...(S?.frames ?? []), S?.poses?.warn?.rows ?? [], S?.poses?.down?.rows ?? []], H = all[0]?.length, W = all[0]?.[0]?.length; if (!H || W > 128 || H > 128) bad("圖最大 128×128"); else for (const [i, f] of all.entries()) if (f.length !== H || f.some(r => r.length !== W || [...r].some(c => c !== "." && !P[c]))) bad(`第 ${i + 1} 張圖的大小或代號不對，站立、warn、down 都要一樣大`);
  for (const [n, L] of [["keys", b.keys], ["hits", b.hits]]) for (const k of L ?? []) { who(k[0], n); if (!Number.isFinite(k[1]) || Math.abs(k[1]) > 60) bad(`${n} 的 ${k[0]} 要在 ±60 以內`); text(k[2], `${n} 的 ${k[0]}`); } if ((b.keys ?? []).length < 3) bad("keys 至少三種，不然會卡關"); for (const q of b.breaks ?? []) who(q, "breaks"); if (!b.breaks?.length) bad("breaks 至少一種");
  for (const c in b.cells) if (db.matId[c] === undefined) bad(`cells 沒有材質 ${c}`); for (const m of b.moves ?? []) { text(m.name, "moves.name"); if (!(m.warn >= 1.8)) bad(`${m.name} 的 warn 至少 1.8 秒，手機才來得及反應`); if (!(m.r >= 0 && m.r <= 260)) bad(`${m.name} 的 r 要在 0～260`); if (m.r && !(m.energy <= 0 && m.energy >= -30)) bad(`${m.name} 的 energy 要在 -30～0`); if (!SOUNDS.includes(m.sound)) bad(`${m.name} 沒有音效 ${m.sound}`); if (m.cells && db.matId[m.cells[0]] === undefined) bad(`${m.name} 沒有材質 ${m.cells[0]}`); checkEffects(m.effects, m.name, db, E); } if (!b.moves?.length) bad("moves 至少一招");
  for (const k of ["start", "warn", "down", "end", "pet"]) if (!b.lines?.[k]?.length) bad(`lines.${k} 至少一句`); for (const d of b.opens ?? []) if (!db.dims[d]) bad(`opens 沒有維度 ${d}`); const s = db.stamps.stamps.shipfixed.rows, B = b.part?.box; if (!b.part?.name || !Array.isArray(B) || B[2] >= s[0].length || B[3] >= s.length) bad("part 要有 name 和 box（飛船圖裡的左、上、右、下）");
  return E;
}
