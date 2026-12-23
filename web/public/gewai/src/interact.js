// 互動裁判：任何兩樣東西碰在一起，一定找得到一條規則。
// 順序：食物鏈 → 專屬彩蛋(pairs) → 標籤(tags) → 元素(55 種，全滿) 。元素表是滿的，所以永遠不會「什麼都沒發生」。
import { matches } from "./db.js";

const elemKey = (db, a, b) => db.interactions.elements[`${a}+${b}`] ? [`${a}+${b}`, false] : [`${b}+${a}`, true];

// 列出 A 和 B 所有可能發生的事（反應表、測試、文件都用這個）
export function explain(db, A, B) {
  const out = [];
  for (const [p, q, flip] of [[A, B, false], [B, A, true]]) if (p !== q || !flip) if (p.dietEnts?.some(s => matches(s, q, p)) && q.id !== p.id) out.push({ layer: "diet", key: `diet:${p.id}>${q.id}`, flip, name: "食物鏈", text: `${p.name}會吃${q.name}。`, effects: [] });
  for (const r of db.interactions.pairs) if ((r.a === A.id && r.b === B.id) || (r.a === B.id && r.b === A.id)) out.push({ layer: "pair", key: `pair:${r.a}+${r.b}`, flip: r.a !== A.id, ...r });
  for (const r of db.interactions.tags) {
    const fwd = matches(r.a, A) && matches(r.b, B), rev = matches(r.a, B) && matches(r.b, A);
    if (fwd || rev) out.push({ layer: "tag", key: `tag:${r.name}`, flip: !fwd, both: fwd && rev, ...r });
  }
  for (const x of A.elements) for (const y of B.elements) { const [k, flip] = elemKey(db, x, y); const r = db.interactions.elements[k]; if (r && !out.some(o => o.key === `elem:${k}`)) out.push({ layer: "elem", key: `elem:${k}`, flip, main: x === A.elements[0] && y === B.elements[0], ...r }); }
  return out;
}
export function judge(db, a, b, r) {
  const all = explain(db, a.sp, b.sp);
  for (const o of all) {
    if (o.layer === "diet") { const eater = o.flip ? b : a; if (eater.hunger < 45 && !eater.asleep) return o; continue; }
    if (o.layer === "pair" && r() < 0.75) return o;
    if (o.layer === "tag" && r() < (o.chance ?? 0.5)) return o.both && r() < 0.5 ? { ...o, flip: !o.flip } : o;
    if (o.layer === "elem" && (o.main || all.filter(q => q.layer === "elem").length === 1) && r() < 0.65) return o;
  }
  const e = all.filter(o => o.layer === "elem"); return e[r() * e.length | 0];
}
