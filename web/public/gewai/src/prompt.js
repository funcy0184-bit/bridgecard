// 「複製給 AI 的指令」：把規則、詞彙、範例壓成一段文字，貼給任何 AI，它就會回一份能直接放進世界的 JSON。
import * as V from "./vocab.js";
const L = o => Object.entries(o).map(([k, v]) => `${k}＝${v.name ? `${v.name}，` : ""}${v.text ?? v}`).join("；"), P = o => Object.entries(o).map(([k, v]) => `${k}＝${v.text}${Object.keys(v.params).length ? `（with: ${Object.entries(v.params).map(([p, d]) => `${p}${v.need?.includes(p) ? "必填" : ""} ${d}`).join("，")}）` : ""}`).join("；");
export function buildPrompt(db, wish) {
  const { box, dietCells, dietEnts, rev, ...ex } = db.species.meritfish ?? Object.values(db.species)[0];
  return `你要幫像素生態遊戲《格外》設計一隻新的「格靈」。生物、靈體、物品、現象都可以。

【我想要的】
${wish?.trim() || "（我沒有特別想法，請你腦洞大開，做一隻現有名單裡沒有的）"}

【世界觀】螢幕是格子做的，牠們是從格子外面掉進來的。語氣幽默、溫柔、台灣口吻，梗要自然，不嘲笑弱勢，不用真實品牌、真人或別人的角色。
【已經有的】${Object.values(db.species).map(s => s.name).join("、")}

【輸出】只回一個 JSON 物件，不要註解，不要多餘文字。欄位照範例。規則：
1. id 用小寫英文數字；name 最多 10 字；text 是圖鑑介紹，160 字以內。
2. elements 1～2 個，第一個是主元素；tags 3～6 個。只能用下面列出來的字，不能自己發明。
3. sprite：每一列是一個字串，每個字元一個像素，「.」是透明，其他字元查 palette。寬 18～36、高 14～34，每列一樣長，要有真的四肢和頭。面向右邊。眼睛一律用代號 E（建議直的 2 格），會自動眨眼。同一個顏色分亮、中、暗三階，不要畫黑色外框（遊戲沒有描邊，會自動打上緣光）。frames 放站立 1 張，walk 放走路 4～6 張，大小都相同。代號 G 是發光部位，最多一兩處。anim 可用 float、sway、none，或不寫。
4. body：mass 0.1～12、density（水是 1，小於 1 會浮）、bounce 0～0.95、friction 0～1.5、gravity（-1 會往上掉）、phase（true 會穿牆）。
5. brain 由上往下，第一條 when 全部成立的就執行；一定要有 forage，最後一條 when 必須是 ["always"]。
6. diet 至少一種 cell:（地形會再生，才不會餓死）。
7. lines 每句 24 字以內，每種 1～3 句，一定要有 shy、warm、buddy、trip。
8. tame 寫 2～3 步這隻專屬的收服方法，每步有 label；personality、likes、dislikes 要寫；skill 照範例寫 cool、to、effects。

【詞彙】
kind：${L(V.KINDS)}
move.type：${L(V.MOVES)}
elements：${L(db.elements)}
tags：${L(db.tags)}
選擇器：${L(V.SELECTORS)}
when 條件（前面加 ! 是相反）：${L(V.CONDITIONS)}
do 行為：${P(V.VERBS)}
aura.type：${L(V.AURAS)}
onPet 效果：${P(V.EFFECTS)}
tame[].type：${L(V.TAME)}
skill.to：${L(V.SKILL_TO)}
狀態：${L(V.STATUSES)}
小圖示：${V.FX.join("、")}｜音效：${V.SOUNDS.join("、")}｜voice.wave：${V.WAVES.join("、")}
材質 cell：${db.mats.filter(m => !m.hidden).map(m => `${m.id}＝${m.name}`).join("、")}
維度與生態系：${Object.values(db.dims).map(d => `${d.id}＝${d.name}（${d.biomes.map(b => `${b.id}＝${b.name}`).join("、")}）`).join("；")}

【範例】
${JSON.stringify(ex)}`;
}
