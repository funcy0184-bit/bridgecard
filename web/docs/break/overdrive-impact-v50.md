# 斷界之拳 V2｜V5.0 OVERDRIVE IMPACT：全流派神操 × 跨流派物理化學反應

> 狀態：開發分支 `claude/determined-einstein-n3nn2w` 完成；**尚未部署正式站**（等製作人說「部署到正式站」）。
> 手感與爽度都要製作人真機實測。下面的數字來自自動測試與 AI 模擬，不能代替真人手感。

## 一、檔案與開關

| 檔案 | 內容 | 關閉方式 |
|---|---|---|
| `public/break-v2/src/archetypeSkillUpgrades.js`（同檔第二段 IIFE） | V5 新招 13 個 skillVariant、斷肢絕境、Web Audio 音效、`synergyTag` 視覺欄位 | `OverdriveV5Moves.config.enabled = false` 或網址 `?v5=0` |
| `public/break-v2/src/physicsSynergyEngine.js`（新） | 四種跨流派反應、`ownerId` 轉移、2600 速限、逐段穿牆檢查、防死鎖看門狗 | `PhysicsSynergyEngine.config.enabled = false` 或 `?synergy=0` |
| `web/test/v5_selfcheck.test.js`（新） | 47 項自我驗證 | — |

**鐵律對照**
- 零新按鍵、零新 UI 條：全部沿用 方向／J／K(術)／L・Shift／E／Space。
- 不重寫主迴圈：只在執行期包既有方法（`Fighter.update`、`Game.applyHit`、`Game.stepSharedAfterFighters`、`Game.triggerParryRegen`、`Game.wallCrashFX`、`Renderer.drawWorld`），原方法照跑。核心檔案一行都沒改。
- 兩個開關都關掉時，整場 AI 對打結果跟沒載入一模一樣（測試鎖住）。

## 二、規格書招式對照（哪些新做、哪些本來就有）

本來就有的招式不重做，避免同一個按鍵出兩種結果：

| 規格書招式 | 狀態 | 在哪 |
|---|---|---|
| 鎖魂 `anchor_wall_slam`／`anchor_pingpong_slam`／`anchor_wall_grind` | 已存在 | `archetypeAdvancedMoves.js`（V4.4） |
| 裂隙 `wormhole_90deg_redirect`／`portal_punch`／`wall_snap`／`guillotine` | 已存在 | `archetypeAdvancedMoves.js`（V4.4） |
| 通用 撞牆追擊取消 | 已存在 | `wall_bounce_chase` |
| 崩壞者 熱機蓄力中方向 L/Shift 保留蓄力 | 已存在 `oc_charge_slide`；**V5 補「非熱機」版本** `overcharge_dash_cancel`（10 查克拉） | V5 |
| 崩壞者 滿蓄連鎖震碎相鄰大樓 | 已存在 `oc_chain_quake` | V4.4 升級模組 |
| 凝滯 引爆 25% 方向修正＋凍石齊射 | 已存在（核心 `stasis.detonate`＋`stasis_volley`）；**V5 補群爆** `stasis_cluster_detonate` | V5 |
| 百鬼 小鬼頂人 | 已存在（核心 `triggerAlleyOop`）；**V5 補本體灌籃** `summoner_alley_oop` | V5 |

**乒乓摔數值**：規格書寫 15 查克拉／0.35s，窗口依製作人要求放寬到 0.75s，查克拉再依製作人要求降到 **5**，沒有改回去。

## 三、V5 新招（13 個 skillVariant）

FLOW＝最後 30 秒覺醒；**FLOW 中本段所有查克拉消耗歸零**。

| 流派 | skillVariant | 輸入 | 條件 | 效果 | FLOW |
|---|---|---|---|---|---|
| 推進 | `nitro_blast_cancel` | 後＋Space | 自己的爆炸類術命中後 0.15s 內 | 1.4 倍爆退衝刺、保留爆炸前 70% 熱能 | — |
| 推進 | `nitro_ring_detonate` | （自動） | 1.8s 尾跡頭尾相距 ≤ 72px 圍成一圈、半徑 ≥ 75 | 0.15s 內爆吸入 → 垂直沖天爆 48 傷（冷卻 4s） | 範圍 ×1.35、傷害 ×1.25 |
| 推進 | `nitro_wall_breach` | 長按術 ≥ 0.25s 時按 E | 對手 ≤ 110px、前方 140px 內有樓 | 扣 15，抓著對手 1700px/s 鑽穿整棟，出口 70 傷 | 免費、傷害 ×1.2 |
| 地葬 | `earth_stone_step` | 空中 下＋Space | 有衛星石 | 踩石二段跳，石頭 1900px/s 往下砸 | 不消耗石頭 |
| 地葬 | `earth_orbit_clamp` | 後＋術（點按） | ≥ 3 顆、對手 ≤ 300px | 雙石鉗擊，把對手拍回自己正前方，硬直 0.5s | 不消耗石頭 |
| 地葬 | `earth_rubble_gauntlet` | 長按術 > 0.5s 放開 | ≥ 3 顆、對手 ≤ 240px | 吃光石頭變巨岩拳，每顆 22 傷（上限 130）。**遠距離維持原本的齊射** | 傷害 ×1.2 |
| 鏡界 | `prism_feint_warp` | L 或 Shift | 剛穿過自己的鏡子 0.15s 內 | 扣 15，瞬返入口、原地留假身（碰到會炸 22 傷） | 免費 |
| 鏡界 | `prism_corridor_lock` | （自動） | 自己兩面鏡相距 80–320px、被擊飛的敵人經過中間 | 鏡廊來回彈 3 次（每次 14 傷），第 3 次 2600px/s 貫穿大樓射出 | 鏡廊內速度 2200 |
| 鏡界 | `prism_shatter_snipe` | 長按術 ≥ 0.4s＋方向放開 | ≥ 2 面鏡 | 兩面鏡各射一道光在目標交叉，雙中＝`PRISM CROSS-CUT!`。**沒按方向維持原本的碎鏡爆裂** | — |
| 百鬼 | `summoner_alley_oop` | 下＋術 | 小鬼把敵人頂上天後 0.6s 內 | 本體瞬到上方灌籃 58 傷往下砸 | 兩隻小鬼左右夾撲各 18 傷 |
| 崩壞者 | `overcharge_dash_cancel` | 方向＋L/Shift | 蓄力中、**非熱機** | 扣 10，滑步貼臉不放蓄力 | （FLOW 本來就走原版滑步） |
| 凝滯 | `stasis_cluster_detonate` | （自動） | 引爆齊射出 ≥ 2 顆凍石 | 0.18s 後在主目標身上群爆 | 跟著齊射範圍放大 |
| 通用 | `limb_parry_counter` | （自動） | 有斷肢時：彈反窗口 +15ms；彈反／拼贏再生後 0.35s 內 | 下一擊傷害 ×1.25、至少 grade 3 | — |

## 四、跨流派物理化學反應（synergyTag）

| synergyTag | 觸發 | 結果 |
|---|---|---|
| `IGNITE_CHAIN` | 熱機崩壞者的拳（或滿蓄拳）、鎖鏈摩擦牆火花、1500px/s 以上撞牆火花，碰到推進的瓦斯尾跡 70px 內 | 從點火點往兩端連環爆，**爆炸算點火者的**：敵人能引爆你的尾跡炸你 |
| `CROSS_PORTAL_OR_PRISM` | 石頭／小鬼／凝滯碎岩撞鏡子；或穿蟲洞 | 鏡子：至少 ×1.5、歸屬改成鏡子主人；蟲洞：改道 |
| `OBJECT_HIJACK` | 鎖鏈飛行中擦到敵方石頭；凝滯定住敵方石頭／小鬼；任何其他敵→我的歸屬轉移 | 歸屬轉移、寫 `ownerId` |
| `SUPER_COLLISION` | 兩個高速物體迎面相撞（速度和 > 2400；角色對角色須至少一方被打飛，且沿連線接近速度 ≥ 1800） | 卡肉 4 幀＋雙向震波、各吃 22 傷（同一對 1 秒冷卻） |

所有轉移都同時寫 `ent.owner` 與 `ent.ownerId`（新主人的 `idx`），給連線同步與視覺用。

## 五、安全

- **速度硬上限 2600 px/s**：角色、投射物、小鬼每幀都夾。
- **逐段穿牆檢查**：小鬼／投射物一幀走超過 1500px/s 時，每半格取樣一次；中間有整格牆被跳過就退回牆前，交給核心處理撞牆。設計成穿樓的（攻城錘、貫穿光束）不擋。
- **防死鎖**：
  - 鏡廊：鏡子碎掉、施放者倒地或逾時 1.2s 就放開，並往上卸力。
  - 抓牆鑽樓：碰到鑽不動的鋼骨或岩盤會提早結束，並退回最後一個空位。
  - 鎖鏈：勾住的人倒地、套住的小鬼消失、或超過 6s，就呼叫核心的 `abortChain`。
  - 蟲洞迴圈：同一物體 1 秒內穿門 4 次就鎖 0.6s，原本的 0.18s 單門冷卻保留。
  - 凝滯：核心原本就有目標消失解鎖。
  - 小鬼灌籃：頂人的小鬼消失就讓窗口作廢。

## 六、視覺契約

`OverdriveSkillUpgrades.getArchetypeVisualState(player)` 現在回傳 9 個欄位：

```
{ archetype, skillPhase, skillVariant, skillProgress, chargeRatio, isOverdriveFlow, orbitCount, accentIntensity, synergyTag }
```

- `synergyTag` 的值為 `'none' | 'IGNITE_CHAIN' | 'CROSS_PORTAL_OR_PRISM' | 'OBJECT_HIJACK' | 'SUPER_COLLISION'`，反應發生後保留 0.6 秒。
- 新的一局或呼叫 `reset()` 後清回 `'none'`。
- 原本 8 個欄位不變。兩個既有測試的欄位清單已加上 `synergyTag`：這是規格新增欄位，斷言反而更嚴。

## 七、量測（AI 模擬，非真人）

10 流派各打 60 秒 AI 對戰（共 10 分鐘），反應次數如下：

| 反應或招式 | 次數 |
|---|---|
| 對撞 `SUPER_COLLISION` | 0.6 次／分（原本 4.8 次／分，太吵，已收緊） |
| 引燃 `IGNITE_CHAIN` | 1 |
| 鏡門折射 `CROSS_PORTAL_OR_PRISM` | 5 |
| 閉環爆 `nitro_ring_detonate` | 8 |
| 鏡廊 `prism_corridor_lock` | 3 |
| 斷肢反擊 `limb_parry_counter` | 3 |
| 爆退 `nitro_blast_cancel` | 2 |

**勝率回歸**（`break-balance-sim.mjs 90 4`，每組 720 場，雜訊約 ±8%）：
- V5＋synergy 全關：NITRO 71／ANCHOR 60／OVERCHARGE 58／EARTH 54／COLOSSUS 54／WORMHOLE 50／PRISM 47／POLARITY 39／SUMMONER 36／STASIS 31
- 全開（種子 1）：NITRO 68／OVERCHARGE 64／COLOSSUS 61／EARTH 51／ANCHOR 50／PRISM 46／SUMMONER 43／WORMHOLE 43／POLARITY 38／STASIS 35
- 全開（種子 11）：NITRO 71／OVERCHARGE 63／COLOSSUS 63／ANCHOR 57／EARTH 46／PRISM 43／POLARITY 42／WORMHOLE 40／STASIS 39／SUMMONER 38
- 結論：全開跟全關的差距都在雜訊範圍內。第一版的閉環爆太強（AI 推進亂衝就會繞出圈），已經從 68 傷／2.5s 冷卻改成 48 傷／4s 冷卻、半徑門檻 60→75。

大部分 V5 招要靠玩家輸入才出得來，AI 不會主動用，所以這些數字只能證明系統會動，不代表玩家的實際使用頻率。

## 八、給 Antigravity 的 10 行極簡接線指南

```
1. 載入順序：…overdriveFeel.js → physicsSynergyEngine.js（V5 招在 archetypeSkillUpgrades.js 第二段，跟著原檔載入，不用另外加 <script>）
2. 視覺：每幀 const s = OverdriveSkillUpgrades.getArchetypeVisualState(player)；新欄位 s.synergyTag（'none'|IGNITE_CHAIN|CROSS_PORTAL_OR_PRISM|OBJECT_HIJACK|SUPER_COLLISION）
3. 新 skillVariant 清單：OverdriveV5Moves.VARIANTS（13 個）；反應清單：PhysicsSynergyEngine.TAGS（4 個）
4. findNearestBuildingInDir(g, x, y, dir, range=420) → { x, y, c, r, idx, dir, dist, cracked } | null
   x,y＝腳底座標；dir＝±1；回傳 x＝牆面、idx＝格子索引（g.world.bid[idx]＝大樓 id，buildings[bid-1]＝那棟）
5. 呼叫：OverdriveAdvancedMoves.findNearestBuildingInDir(BTL2, f.x, f.y, f.facing, 140)
6. 斷肢掛鉤：有斷肢（g.limbState[f.idx].lost > 0）→ 彈反窗口自動 +15ms，不用接
7. 反擊掛鉤：g.triggerParryRegen(f, opp) 回傳 true → f._v5CounterUntil = 現在 + 0.35s，下一擊 ×1.25（視覺讀 skillVariant === 'limb_parry_counter'）
8. 查克拉：V5 招一律走 f.spendChakra(cost)（訓練場無限、FLOW 歸零）；鑽樓 15、假身瞬返 15、蓄力滑步 10
9. 物體歸屬：讀 ent.ownerId（＝主人 idx）與 ent.synergyTag，不要自己比 ent.owner 參考
10. 關閉：?v5=0（新招）／?synergy=0（反應）；兩個都關＝跟 V4.5 完全一樣
```

## 九、待製作人實測

- [ ] 推進：後＋Space 爆退的 0.15s 窗口夠不夠寬
- [ ] 推進：繞圈觸發閉環爆會不會太容易誤觸（目前要求半徑 ≥ 75px）
- [ ] 推進：「長按術＋E」鑽樓手指順不順
- [ ] 地葬：近身岩拳／遠距齊射用 240px 切換，會不會搞混
- [ ] 鏡界：鏡廊 3 彈的節奏；交叉切割的瞄準手感
- [ ] 百鬼：灌籃窗口 0.6s
- [ ] 對撞：每分鐘約 0.6 次，頻率是否剛好
- [ ] 音效：全部走既有主音量與節流，音量偏小（gain 0.06–0.16），要確認會不會太吵

## 十、V5.0 視覺作畫（`archetypeMotionVFX.js` 5.0.0）

- **範圍**：18 個招式、4 種 `synergyTag` 疊層、10 流派覺醒氣焰。只畫圖，不寫回 `player`、`vfxState` 或戰鬥數值；測試鎖住「畫不畫，10 秒戰鬥結果都一樣」。
- **參數**：全部在檔案頂部 `MOTION_VFX_CONFIG`，V5 集中在 `.v5`（顏色、尺寸、時間、姿態）。
- **入口**：`renderLayerBack(ctx, player, vfxState, dt)` → 畫角色 → `renderLayerFront(ctx, player, vfxState)`。舊的 `renderArchetypeVFX(...)` 仍可一次做完。換角或重生時呼叫 `reset(player)`。
- **選配欄位 `player.vfxAnchors`**（世界座標）：`target`、`portals[]`、`corridor`、`beams[]`、`ring`、`wall`、`decoys[]`。遊戲由 `archetypeSkillUpgrades.js` 自動附上；沒有它，特效會畫在角色前方的固定位置。
- **斷肢**：缺的關節不會出現在姿態、殘影、結晶假人裡。雙手都斷時，跨門偷拳改畫飛踢，鎖鏈改從肩頸拉出。
- **關閉**：`?motion=0` 關掉整個模組；`MOTION_VFX_CONFIG.v5.enabled = false` 只關 V5 招式畫法。模組關掉時，邏輯端的簡易版假身與光束會自動頂上。
- **試映**：`/break-v2/motion-preview.html` 可逐招拖時間軸、切斷肢、覺醒與化學反應。

### 5.1.0：像素＋現代高彩高光

- 特效先畫到低解析畫布，硬化透明度、上緣補高光、下緣壓暗，再以方形像素放大，底下加一層霓虹光暈。角色本體不像素化。
- 參數在 `MOTION_VFX_CONFIG.pixel`：`size`（像素大小）、`highlight`（高光）、`saturation`（彩度）、`glow`（光暈，0 = 關）、`enabled: false`（退回向量線條）。
- 只處理特效佔到的範圍。畫布讀不到像素時自動退回向量線條。

### 5.2.0：傳送門與打擊大字

- `OverdriveMotionVFX.pixelate(ctx, draw, size?)` 開放給其他模組用；遊戲內請走 `renderer.js` 的 `drawPixelFx`，它會處理 `?motion=0` 與退回平滑線條。
- 淡出要在呼叫前設 `ctx.globalAlpha`，不要寫在 `draw` 裡，太淡的像素會被切掉。
- 大字顆粒是 `PIXEL_TEXT.size`（1.6），比特效的 2.6 細，中文筆畫才讀得出來。
- 連擊數字、HITS 與所有橫幅（K.O.、OUT!、TIME UP、OVERDRIVE FLOW）也走 `drawPixelFx`，顆粒是 `PIXEL_TEXT.combo`／`.banner`，會跟著畫面縮放。特技標籤、傷害統計與橫幅副標維持平滑，字太小像素化會讀不出來。
