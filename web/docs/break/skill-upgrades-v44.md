# V4.4 全角色技能高度進化與覺醒系統（`archetypeSkillUpgrades.js`）

獨立、可插拔的外掛模組。**不改任何核心檔案**。載入後在執行期替既有方法「包一層」：原方法照常執行，升級只在原結果之上加東西。

- 檔案：
  - `public/break-v2/src/archetypeSkillUpgrades.js`：一般 `<script>`，掛到全域 `window.OverdriveSkillUpgrades`
  - `public/break-v2/src/archetypeSkillUpgrades.mjs`：ES Module 入口
- 載入：`index.html` 在 `game.js` 之後加了一行 `<script src="src/archetypeSkillUpgrades.js">`。核心程式碼沒有任何地方引用本模組。
- 關閉方式（三選一）：
  - 程式裡設 `OverdriveSkillUpgrades.config.enabled = false`
  - 網址加 `?upgrades=0`
  - 單一流派：`config.archetypes.NITRO = false`
- 關掉時，整場對打結果跟沒載入模組完全一樣（有測試把關）。
- 覺醒判定：剩 30 秒時進入覺醒，也就是 `matchElapsed >= matchDurationSec - 30`。
  - 可用 `chakra.debugElapsedOverride` 指定經過秒數來測。
  - 也可用 `config.forceFlow = true` 強制開啟。
- 設計原則：
  - 不加新按鍵、不畫新 UI 條。
  - 不加鏡頭震動（模組裡沒有任何 `cam.shake`）。
  - 不靠單純把數值乘上去，主要做物理互動、連段變招、拆樓反應。

## 各流派升級

| 流派 | 常態升級（觸發方式） | 覺醒（剩 30 秒） |
|---|---|---|
| 😈 SUMMONER | J3 或蓄力重招：存活小鬼瞬閃到對手預測落點兩側。對手在地面時是**交叉夾擊**，在空中時是**接力舉球**（冷卻 1.2 秒）。小鬼**被打爆**時回 6 查克拉，自然到期不算 | 小鬼攻擊冷卻加速。長按術：**百鬼夜行齊撲**，兩隻小鬼從雙側包抄，把對手夾撞向最近的大樓 |
| 💥 OVERCHARGE | 熱機中蓄力（J 或 K）時按 Shift 或 L：**蓄力保留滑步**，不放蓄力直接貼臉。滿蓄重拳打中大樓：震波**向左右連鎖**震碎相鄰建築（每側最多 2 棟，範圍 560px 內） | 蓄力直接從 70% 起跳。滿蓄重拳附帶 0.35 秒**絕對霸體**（受到傷害減半、不會被打斷，投技除外），往前突進把整條街推平 |
| 🪨 EARTH | 上＋術：衛星石壓成**頭頂防空岩傘**，擋下敵方飛來的東西，從上方壓下來的敵人會被頂飛。下＋術（在地面）：衛星石砸進地面，引發**連環地刺波**。射出的衛星石撞到大樓時自動補 1 顆 | 衛星石上限暫時變 6 顆、旋轉半徑擴大。長按術齊射：石頭會**貫穿大樓**，消失的位置**連環引爆** |
| 🪞 PRISM | 衝刺穿過一面鏡子時，如果場上還有第二面鏡子：**直接從第二面鏡子朝敵人高速射出**（至少 1900 px/s）。敵人連續折射到第 3 次：**稜鏡超載光束**沿路貫穿建築 | 碎鏡爆裂後，原地留下 1.5 秒的**殘影折射場**。被打飛進場內的敵人加速 1.3 倍（每個場只加速一次） |
| ⛓️ ANCHOR | 鉤住敵人後甩動：每甩一次累積**離心角動量**（最多 3 圈，越甩間隔越短）。最後一甩依圈數加速，敵人變成**連穿多棟建築的人形砲彈**。飛盪途中按術：**鐘擺重踢**，橫掃大片區域 | 鎖鏈射程 ×1.2。扯樓**零前搖** |
| 🚀 NITRO | 高速衝刺時沿路留下 1.8 秒的**瓦斯尾跡雲**。引爆衝刺能量時，**整條尾跡路線依序連環爆炸** | 空中可以連續噴射（次數不耗盡），能量不衰退。大爆炸後補一發**音爆震波** |
| 🌀 WORMHOLE | 被打飛的敵人連續穿門 2 次：出口處爆出**空間震波**，順著原本的方向再加速 | 震波半徑加大。傳送門壽命延長 |
| ⏳ STASIS | 主動引爆鎖定目標時：附近的**建築碎塊一起齊射**（4 塊）。超時自動釋放時不會齊射 | 齊射 8 塊、範圍更大。碎塊和目標都帶貫穿屬性 |
| 🧲 POLARITY | J3 打中帶標記的對手：**磁軌反彈**，並刷新標記。磁暴彈射時：附近殘骸變成**追擊彈**，一路追著對手 | 脈衝一次射 3 發（扇形）。磁暴彈射**不消耗標記** |
| 🗿 COLOSSUS | 1.4 秒內連續震地：**地面餘震波**往兩側推進。連到第 3 下時波更長 | 巨化時間 ×1.5。巨化中第一下震地就有餘震 |

所有數值都在 `OverdriveSkillUpgrades.config` 裡，可以直接調。

## 視覺模組接口（統一契約）

```js
OverdriveSkillUpgrades.getArchetypeVisualState(player)
// → { archetype, skillPhase, skillVariant, skillProgress, chargeRatio, isOverdriveFlow, orbitCount, accentIntensity }
```

`skillPhase` 的五種值：

| 值 | 什麼時候 |
|---|---|
| `idle` | 沒有在出招 |
| `startup` | 蓄力中（J 或 K） |
| `active` | 變招進行中 |
| `recovery` | 變招結束後 0.25 秒內 |
| `overdrive_burst` | 覺醒期間的變招進行中 |

`skillVariant` 的代號：

| 流派 | 代號 |
|---|---|
| SUMMONER | `imp_cross_pincer`、`imp_alley_oop`、`imp_night_parade`、`imp_grudge` |
| OVERCHARGE | `oc_charge_slide`、`oc_chain_quake`、`oc_hyper_rush` |
| EARTH | `sat_umbrella`、`sat_spike_wave`、`sat_refill`、`sat_barrage`、`sat_barrage_pierce` |
| PRISM | `prism_warp`、`prism_overload_beam`、`prism_nova`、`prism_afterimage_field` |
| ANCHOR | `whip_spin`、`whip_spin_release`、`chain_pendulum` |
| NITRO | `nitro_trail_blast` |
| WORMHOLE | `rift_quake` |
| STASIS | `stasis_volley` |
| POLARITY | `polarity_rail`、`polarity_debris_chase`、`polarity_tri_pulse` |
| COLOSSUS | `titan_aftershock`、`titan_awaken` |

`chargeRatio`（0 到 1）在各流派代表的東西：

| 流派 | 代表 |
|---|---|
| OVERCHARGE | 蓄力進度；沒在蓄力時是熱機剩餘 |
| NITRO | 衝刺爆破能量 |
| ANCHOR | 離心圈數 ÷ 3 |
| EARTH | 衛星石數 ÷ 上限 |
| SUMMONER | 小鬼數 ÷ 4 |
| PRISM | 鏡數 ÷ 3 |
| WORMHOLE | 門數 ÷ 2 |
| POLARITY | 標記剩餘時間 |
| COLOSSUS | 巨化中為 1；否則是連續震地次數 ÷ 3 |
| STASIS | 鎖定累積的打擊數 ÷ 貫穿門檻 |

`orbitCount` 是環繞物的數量：衛星石、存活小鬼、鏡子、傳送門，或 NITRO 的尾跡點數。

## 測試

`test/break-v2-skill-upgrades.test.mjs`，共 28 項：
- 模組獨立性：核心檔沒有引用模組、載入順序正確、關掉開關時與沒載入完全一致。
- 10 流派在一般與覺醒狀態下，各打 20 秒 AI 對戰。
- 覺醒判定。
- 視覺接口：欄位、範圍、階段流轉。
- 每個流派的常態升級與覺醒逐項驗證。

**手感需要製作人實測**：測試只驗證機制會觸發、不出錯，數值是否好玩要上場打打看。
