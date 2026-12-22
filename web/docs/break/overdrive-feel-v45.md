# V4.5 OVERDRIVE FEEL — 手感與平衡總強化

檔案：`web/public/break-v2/src/overdriveFeel.js`（全域 `window.OverdriveFeel`）
測試：`web/test/break-v2-overdrive-feel.test.mjs`（14 項）
平衡量測工具：`web/scripts/break-balance-sim.mjs`
載入順序：最後一個（`archetypeAdvancedMovesB3.js` 之後）

鐵律照舊：零新按鍵、零新 UI 條、核心檔一行沒改，全部用執行期包裝。
全部關閉：網址加 `?feel=0`，或 `OverdriveFeel.config.enabled = false`（地圖與整場 AI 對打結果跟沒載入一模一樣，有測試鎖住）。
分項關閉：`config.destruction.enabled`／`config.dust.enabled`／`config.rhythm.enabled`／`config.balance.enabled`。

---

## 一、拆樓爆破

| 內容 | 細節 |
|---|---|
| 一樓瓦斯桶 | 每棟樓靠中央那側一組（2×3 格），紅色桶身＋黃黑警示條＋閃燈；走路可穿過，被打飛撞上、拳風、爆炸都能把它打爆 |
| 屋頂瓦斯桶 | 每棟樓屋頂一組（2×2 格） |
| 屋頂結構 | 奇數棟：水塔（鋼腳＋水泥水箱）；偶數棟：廣告看板（鋼柱＋玻璃）。算進那棟樓的範圍：整棟倒時一起倒，不會浮在半空 |
| 爆炸 | 半徑 118px、拆樓力道 900（夠炸斷一樓承重 → 可能整棟倒）、炸到角色 62 傷害＋1250 擊退（誰在旁邊都會被炸，算對手的連段） |
| 連鎖爆炸 | 爆炸波及別的桶 → 隔 0.11 秒再爆一顆（「爆!!」→「連爆!!」） |
| 再生 | 桶子跟著建築長回來，整組長齊就重新上膛，可以再爆 |

AI 循環賽：每場平均爆 5～6 次、約 1/4 是連鎖；每場拆掉的格子從約 200 → 約 400（翻倍）。

## 二、煙塵

- 被打飛超過 1100px/s：一路拖煙
- 落地重摔超過 1150px/s、整棟倒塌：往左右兩側滾的地面煙浪
- 1300px/s 以上撞牆：往上冒的揚塵柱
- 粒子量有節流（拖煙每 2 幀一顆），不會把畫面糊掉

## 三、打擊感：有強有弱＋速度節奏

| 打擊 | 頓幀倍率 | 目的 |
|---|---|---|
| 輕拳（grade ≤1、沒蓄力） | ×0.72 | 更脆、連打更快 |
| 重擊（grade 3 或蓄力 ≥50%） | ×1.18 | 更沉 |
| 滿蓄／終結（grade 4 或蓄力 ≥95%） | ×1.28 | 最重的那一下要停得最久 |

**追擊衝勁**：重擊命中後 0.45 秒內按衝刺 → 速度 ×1.15（帶一圈角色色光環）。節奏變成「輕輕輕 → 重！→ 衝上去追」。

## 四、角色平衡

### 量測方法
`node web/scripts/break-balance-sim.mjs 90 2`：10 角色兩兩對打、左右互換、2 組種子＝180 場；再用 `SEED0=11` 換種子驗證。
**這是 AI 對 AI 的數據**：代表「招式組合的強度」，不等於真人手感。

### 發現的問題
推進的「貼身瓦斯大爆炸」：只要衝刺蓄能 ≥0.55，高速碰到人就自動 185px 爆炸，不用查克拉、不用按鍵、破防、衝 200px 就蓄回來 → 一場可以炸十幾次，佔推進一半以上傷害，推進 36 勝 0 敗。

### 調整
- 推進貼身瓦斯大爆炸：**加 3.5 秒冷卻**（冷卻中改成原本的衝刺撞人）、傷害 ×0.65
- 各角色輸出／受傷倍率（`config.balance.archetypes`，範圍限制在 out 0.75～1.4、in 0.8～1.25，只是微調）：

| 角色 | 打人 | 被打 | 方向 |
|---|---|---|---|
| 崩壞者 OVERCHARGE | ×0.92 | ×1.02 | 小削 |
| 百鬼之主 SUMMONER | ×1.34 | ×0.84 | 大補 |
| 地葬之王 EARTH | ×1.06 | ×0.95 | 小補 |
| 鏡界 PRISM | ×0.95 | ×1.02 | 小削 |
| 鎖魂 ANCHOR | ×0.97 | ×1.0 | 微削 |
| 推進 NITRO | ×0.78 | ×1.20 | 大削（＋爆炸冷卻） |
| 裂隙 WORMHOLE | ×1.08 | ×0.96 | 小補 |
| 極性 POLARITY | ×1.0 | ×1.0 | 不動 |
| 泰坦 COLOSSUS | ×1.08 | ×0.93 | 小補 |
| 凝滯 STASIS | ×1.38 | ×0.82 | 大補 |

### 勝率（AI 循環賽；調整前每角色 36 場、調整後 72 場＝4 組種子）

| 角色 | 調整前 | 調整後 |
|---|---|---|
| 推進 NITRO | **100%** | 68% |
| 鎖魂 ANCHOR | 61% | 60% |
| 崩壞者 OVERCHARGE | 72% | 57% |
| 泰坦 COLOSSUS | 36% | 56% |
| 鏡界 PRISM | 58% | 54% |
| 極性 POLARITY | 58% | 47% |
| 地葬之王 EARTH | 44% | 47% |
| 裂隙 WORMHOLE | 42% | 42% |
| 百鬼之主 SUMMONER | 19% | 38% |
| 凝滯 STASIS | **8%** | 32% |

8%～100% → 32%～68%。每角色 72 場的雜訊大約 ±8%，再往下調用 AI 數據已經分不出來，接下來要靠真人實測。

---

## 五、給其他工具的串接小抄

```js
const F = window.OverdriveFeel;
F.config                    // 所有數值（見上面各表）
F.decorateWorld(world)      // 在現有地圖上加瓦斯桶與屋頂結構，回傳桶子群組
g.odFeel                    // 每局一個實例
g.odFeel.tanks              // [{ cells:[格子 idx], c0, r0, w, h, ground, armed }]
g.odFeel.stats              // { explosions, chained }
g.odFeel.surge              // Map(fighter → 追擊衝勁截止時間)
```

| 掛了什麼 | 時機 | 做什麼 |
|---|---|---|
| `World.prototype.generate` | 後 | 加瓦斯桶、屋頂結構，更新 origMat／origBid／origOneWay（讓它們會再生） |
| `Game.prototype.startMatch` | 後 | 建立／重置 `g.odFeel` |
| `Game.prototype.applyHit` | 前／後 | 平衡倍率、輕重頓幀倍率；重擊命中開追擊衝勁 |
| `g.hitstop`（實例） | 前 | 套用輕重頓幀倍率（只在 applyHit 期間） |
| `g.nitro.triggerDashOverblast`（實例） | 前／後 | 3.5 秒冷卻 |
| `Game.prototype.onCellDestroyed` | 後 | 桶子格被打掉 → 排入爆炸佇列 |
| `Game.prototype.stepSharedAfterFighters` | 後 | 引爆佇列、桶子重新上膛、高速拖煙 |
| `Game.prototype.groundSmashFX／onCollapse／wallCrashFX` | 後 | 地面煙浪、揚塵柱 |
| `Fighter.prototype.doDodge` | 後 | 追擊衝勁 ×1.15 |
| `Renderer.prototype.drawWorld` | 後 | 畫瓦斯桶外觀 |

---

## 六、待製作人真機實測

- 瓦斯桶的數量與位置：會不會太多、太常被誤炸
- 爆炸 62 傷害＋炸到自己：環境爆炸會不會太痛
- 輕拳 ×0.72 頓幀：連打是變爽還是變「沒打到」的感覺
- 追擊衝勁 0.45 秒：時間夠不夠、速度感明不明顯
- 推進削完是否還好玩（爆炸冷卻 3.5 秒會不會太長）
- 凝滯、百鬼補完以後，真人玩起來是否還是偏弱（AI 不一定會用它們的招式）
