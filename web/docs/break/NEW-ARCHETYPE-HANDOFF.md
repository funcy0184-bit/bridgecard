# 斷界之拳 V2（web/public/break-v2/）新增流派開發說明

> 給接手開發的 agent（anti）。先讀完「陣容決策」與「平衡鎖」，再照「開發流程」實作。
> 2026-12 更新：已實裝 9 位（另有鎖魂 ANCHOR、極性 POLARITY），並支援 2v2 組隊，新角色務必看「五之二」。

## 一、陣容決策（8 人）

| # | 角色 | 狀態 | 回答的問題 |
|---|---|---|---|
| 1 | 全鍵蓄力系 OVERCHARGE | 已上線 | 怎麼打更重 |
| 2 | 召喚系 SUMMONER | 已上線 | 怎麼以多打少 |
| 3 | 地葬系 EARTH | 已上線 | 怎麼改地形 |
| 4 | 鏡界 PRISM | 已上線 | 怎麼改方向 |
| 5 | 推進 NITRO | 已上線 | 怎麼改自己的軌跡 |
| 6 | 泰坦 COLOSSUS | 已上線 | 怎麼改體型 |
| 7 | 裂隙 WORMHOLE | 已上線 | 怎麼改位置 |
| 8 | 拳館學徒（平民角） | 待企劃 | 怎麼靠基本功（平衡基準線） |

淘汰：極性 POLARITY（與鏡界、重力井重疊，需額外標記顯示）、凝滯（時停在即時格鬥難公平，且跟頓幀／慢動作／KO 演出搶時間控制權）、殘響（與裂隙同屬「搞時空」，二選一）。

開發順序理由：推進最健康、最好調 → 泰坦 → 裂隙最需要安全鎖，放最後。

## 二、平衡鎖（必做，不然會超模）

- **推進 NITRO**：轟飛出畫面邊界**不能秒殺**，改成大傷害＋重擊飛。後座力是天然破綻，保留。瓦斯樓要有預告。
- **泰坦 COLOSSUS**：只能拔「已龜裂的小樓（例如 ≤ 6 格）」，不能拔整棟清場。巨化時拼拳是「有優勢」，不是「必勝」。巨化受擊範圍變大（例如 2.2 倍）是代價，保留。
- **裂隙 WORMHOLE**：
  - 同一人連續穿門最多 2 次。
  - 穿門後速度上限 2600 px/s（與鏡界共用）。
  - 每次穿門都 `registerComboHit`，讓「連段越長重力越強」自然收尾。
  - 飛石／小鬼隔空傳送到敵人背後要有明顯預告。
- **危險組合 裂隙 × 鏡界**：門＋鏡子每過一次 ×1.45，等於無限加速循環 → 必須沿用同一套 2600 上限與每實體冷卻。

> 註：遊戲目前只有 1v1，沒有組隊系統。「裂隙 × 推進 傳送門瓦斯樓」等雙人連鎖先當宣傳概念，不在這次範圍。

## 三、參考範本

照「鏡界 PRISM」的做法：`src/prism.js` 是獨立系統，舊檔只加掛勾點。新角色請建立 `src/<名稱>.js`，類別掛成全域，例如 `NitroSystem`。

## 四、一定要接的掛勾點（在專案裡搜尋 `prism` 就找得到）

1. `config/tuning.json` → `characters.<id>`：至少要有 id、archetype、name、color、color2、powerMult、kbMult、destructMult、speedMult、directorWeights、ability（cooldownSec 必填）。所有數值放 ability 裡，不要寫死在程式裡。
2. `index.html`：`<script src="src/<名稱>.js">` 放在 abilities.js 之後、game.js 之前；F2 面板照「鏡界（PRISM）」的 `<details>` 區塊加一段。
3. `src/game.js`：
   - `ARCHETYPE_TO_CHAR` / `CHAR_TO_ARCHETYPE` 加對應
   - constructor 建立系統：`this.xxx = typeof XxxSystem !== 'undefined' ? new XxxSystem(this) : null`
   - `newMatch()` 裡 reset（R 重開、回大廳時清場）
   - `tick()`：需要「上一刻位置」就在 `a.update` 前 `capture()`，在 `abilities.update` 後 `update(dt)`
   - `cycleArchetype` 的 order 陣列加入新 id（F3/F4 才會循環到）
   - `bindUI` 裡 `bindRange` 綁 F2 滑桿
4. `src/abilities.js` → `cast()` 最前面加分支（參考 `PrismSystem.isPrism`）。
5. `src/fighter.js`：放開術時按了多久，看 `f.skillHoldT`（`setState` 會清掉 `chargeT`，不能直接讀）；按下術那一刻的方向，看 `f.kPressDirY`。
6. `src/renderer.js`：`draw()` 在 `drawProjectiles` 之後呼叫系統的 `draw(ctx)`（世界座標）；`archetypeColors` 加一筆配色。
7. `src/selectScreen.js`：`ARCH` 陣列加卡片（id/zh/color/accent/line/tags/svg），`ARCHETYPE_TO_CHAR` 加對應；卡片排版已支援 4 張以上自動換行。
8. `src/ai.js`：照 prism 分支加一段簡單的出招判斷（AI 對決模式會用到）。

## 五、共用規則（必守）

- 不要宣告跟 `util.js` 同名的全域（clamp、lerp、easeOut、rnd、sgn、normAng、rgba、overlap 都已存在，直接用）。
- 畫面克制：輕攻擊不出速度線；狀聲詞用 `g.fx.text` 並設 priority（2 = 重點）；震動用 `g.cam.shakeTier`，要快收；頓幀用 `g.hitstop(sec, idx)`。
- 連段記錄：`g.registerComboHit(att, def, { speed, tag: 'XXX!' })`；打中人走 `g.applyHit(att, def, {...})`，不要自己扣血。
- 速度安全鎖：任何會讓東西加速的機制，折射或傳送後的速度一律 ≤ 2600 px/s，同一個實體要有觸發冷卻（PRISM 用 0.12s 的 lastBounce Map）。速度超過 1500 的投射物已有子步進，新機制若自己移動物體也要子步進，避免穿牆。
- 無限連段防護：反覆傳送或反覆彈射要有次數上限，每次都要 `registerComboHit`，讓重力縮放機制生效。

## 五之二、2v2 組隊相容（必守，新角色一定要照做）

- 場上可能有 **2 或 4 位**角色：`g.fighters` 不要寫死成 `const [a, b] = g.fighters`，要用 `for (const f of g.fighters)`。
- 攻擊目標一律用 `f.opp`：1v1 是對面那位，2v2 自動變成「最近的存活敵人」。
- 判斷「是不是自己人」一律用全域 `sameTeam(a, b)`（util.js），**不要**用 `x.owner === f`／`x.owner !== f`：
  - 跳過自己的小鬼／飛石／鏡子 → `if (sameTeam(s.owner, f)) continue;`
  - 會傷人的範圍效果（爆炸、地刺、力場）→ 只打 `!sameTeam(target, owner)` 的人。
- 打人只走 `g.applyHit(att, def, …)`；被淘汰的人（`f.ko`）在 2v2 還會留在 `g.fighters` 裡，迴圈要跳過 `f.ko`。
- 以 `f.idx` 當陣列索引的地方，陣列長度要開到 4。
- 測試：`web/test/break-v2-team.test.mjs` 有「4 AI 全自動大亂鬥 0 誤傷」的檢查，新角色加進 `ALL` 清單一起跑。

## 六、測試（專案規則：不刪既有測試、不放寬斷言、沒跑的不能說通過、真機驗收不能用模擬取代）

- `test/break-v2.test.mjs` 有一條精確比對角色清單，加角色要把新 id 加進那個清單（不能改成比較寬鬆的比對）。
- 新增 `test/break-v2-<名稱>.test.mjs`，照 `test/break-v2-prism.test.mjs` 的 bootSim 寫法（要把新的 src 檔加進 files 清單）。
- 完成前跑：`cd web && npx vitest run && npm run typecheck && npm run build`
- 手感由製作人實測；回報時列出「已跑／沒跑」的項目。

## 七、Git

- 在開發分支 commit / push；push 前先 fetch 並快轉合併（有其他工具同時在推同一分支）。
- 不要動 `feature/web-online-v1`（正式站），部署要製作人同意，先備份 `backup/web-online-v1-<sha>`、只快轉、不強推。
