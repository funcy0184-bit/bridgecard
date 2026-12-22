# V4.4 OVERDRIVE IMPACT — 進階動作包（鎖魂抓人摔樓 × 裂隙傳送門神操）

檔案：`web/public/break-v2/src/archetypeAdvancedMoves.js`（全域 `window.OverdriveAdvancedMoves`）
測試：`web/test/break-v2-advanced-moves.test.mjs`（20 項）
載入順序（index.html）：`game.js → archetypeSkillUpgrades.js → archetypeIdentity.js → archetypeAdvancedMoves.js`

鐵律：零新按鍵、零新 UI 條、核心檔（game/fighter/anchor/wormhole/abilities/renderer）一行沒改，全部用執行期包裝掛上去。
關閉：網址加 `?advmoves=0`，或 `OverdriveAdvancedMoves.config.enabled = false`（行為跟沒載入一模一樣，有測試鎖住）。

---

## 一、招式表

| 招式 | 怎麼按 | skillVariant | 重點數值（config） |
|---|---|---|---|
| 智慧尋樓重摔 | 鎖魂鉤中後 0.45s 內：方向＋K 或 方向＋E | `anchor_wall_slam` | 掃 420px、1850px/s、撞牆卡肉 5 幀＋結構崩裂 |
| 地板打樁（沒樓可摔） | 同上，該方向沒樓 | `anchor_floor_piledriver` | 砸地後往上彈 kb 1350 |
| 連環拍擊（乒乓摔） | 撞牆後 0.75s 內：反方向＋K（0.35 → 0.5 → 0.75s，製作人實測後放寬） | `anchor_pingpong_slam` | 5 查克拉（15 → 8 → 5，製作人要求調降；FLOW 免費）、最多 3 棟、每摔 +15% 速度、第 3 摔強制貫穿＋肢解 |
| 刷牆拖拽 | 高處（≥170px）貼外牆：下＋K | `anchor_wall_grind` | 1500px/s 刮下、每 0.07s 破格＋追加 combo、落地 GRIND SLAM |
| 防卡死 | 自動 | — | 目標樓在飛行中被拆光 → 保持水平飛行、鏈子釋放；1.2s 逾時保底 |
| 90° 音爆改道 | 雙門間垂直落體中：前/後＋K | `wormhole_90deg_redirect` | 垂直速度（≥520，上限 2500）整個轉水平 |
| 傳送門重拳 | J3 或蓄力重擊打進近門 | `wormhole_portal_punch` | 拳頭距門 70px 內 → 從遠門出拳，命中半徑 86 |
| 貼牆開門 | 樓側 140px 內開門 | `wormhole_wall_snap` | 門吸附牆面；敵人被轟進那面牆 → 穿過去從另一面牆噴出 |
| 空間斷頭台 | 敵人卡在門的切面時長按 K（FLOW：0.3s 內雙擊 K） | `wormhole_guillotine` | 120 傷害、grade 4、buildingPierce → 高肢解率 |
| 牆反極速追擊 | 把人打到牆反彈後 0.25s 內：方向＋L/Shift | `wall_bounce_chase` | 零硬直取消＋速度 ×1.2 |
| 單門冷卻 | 自動 | — | 同一個門對同一實體 0.18s 內不重複傳送 |
| 高速標記 | 自動 | — | 速度 >1500px/s 的拋射會標 `_advSubstep = true` |

系統連動：
- **查克拉**：乒乓摔扣 15，其他招走原本 `releaseSkill` 的扣法；
- **FLOW（最後 30s）**：乒乓摔免費，斷頭台可雙擊觸發；
- **拆樓**：撞牆時用 `world.damageCircle` 開洞；
- **肢解**：第 3 摔與斷頭台帶 `buildingPierce`，原本的 `heavyDismember` 判定會吃到。

---

## 二、給 Antigravity 的極簡串接與狀態對照小抄

### 1. 查詢函式（直接從 `window.OverdriveAdvancedMoves` 拿）

```js
const AM = window.OverdriveAdvancedMoves;
AM.findNearestBuildingInDir(g, x, y, dir, range = 420)
//   dir = +1 / -1；水平掃描（半格步進，取 y-20 / y-46 / y-72 三個高度）
//   略過單向平台與地面列；回傳 { x: 牆面X, y, c, r, idx, dir, dist, cracked } 或 null
AM.findNearestBuilding(g, x, y, range)   // 左右都掃，回傳比較近的那個
AM.getArchetypeVisualState(player)       // 跟 OverdriveSkillUpgrades 的同一個契約，多了下面的 skillVariant
AM.playAnchorBuildingSlam(g, comboCount) // 音效（沒有 AudioContext 時安靜 return）
AM.playPortalPunch(g)
AM.playPortalGuillotine(g)
g.advancedMoves                          // 每局一個 AdvancedMoves 實例（startMatch 自動建立）
```

### 2. 掛了哪些 hook（全部是包裝，不改原檔）

| 目標 | 時機 | 做什麼 |
|---|---|---|
| `g.anchor.fire` | 前 | 鉤中窗口內有方向 → 尋樓重摔／打樁／刷牆；繃鏈中反方向 → 乒乓摔 |
| `g.wormhole.cast` | 前 | 斷頭台、90° 改道 |
| `g.wormhole.openPortal` | 後 | 貼牆吸附 |
| `g.wormhole._teleportEntity` | 後 | 記錄傳送；出口是貼牆門 → 沿牆法線噴出 |
| `g.wormhole._canTeleport` | 前 | 0.18s 單門冷卻 |
| `Fighter.prototype.update` | 前／後 | 方向＋E 觸發、牆反追擊；消耗 E/Shift 按鍵避免原本動作重複觸發 |
| `Fighter.prototype.hitWallX` | 前 | 撞上貼牆門 → 直接穿牆傳送 |
| `Fighter.prototype.onMoveActive` | 後 | 裂隙 J3／蓄力重擊 → 傳送門重拳 |
| `Game.prototype.applyHit` | 後 | 記最後攻擊者（給牆反追擊用） |
| `Game.prototype.wallBounceFX / wallCrashFX` | 後 | 開追擊窗口；甩摔撞牆的卡肉＋崩裂＋乒乓窗口 |
| `Game.prototype.stepSharedAfterFighters` | 後 | 推進甩摔／刷牆狀態機 |
| `Game.prototype.startMatch` | 後 | 建立／重置 `g.advancedMoves` |

### 3. 狀態對照

| 你看到的 | 意思 |
|---|---|
| `g.anchor.chains.get(f).state === 'advTether'` | 鎖魂鏈被進階動作接管（甩摔中／刷牆中），原本 anchor.update 不碰它，render 照畫繃鏈 |
| `g.advancedMoves.slams.get(f)` | `{ o, dir, n, phase: 'swing'|'fly', wallT, ... }`，n = 第幾摔 |
| `g.advancedMoves.grinds.get(f)` | 刷牆進行中 |
| `portal.wallSnap = { normalX, faceX }` | 這個門是貼牆門 |
| `fighter._advSubstep === true` | 這次拋射 >1500px/s（`Fighter.collide` 本來就是 ≤6px 掃掠子步，不會穿牆） |
| `fighter._advChaseUntil` | 牆反追擊窗口截止時間（g.time） |
| `getArchetypeVisualState(p).skillVariant` | 9 個新代碼之一；`skillPhase` 甩摔前搖期間為 `startup`；`accentIntensity` 至少 0.85 |

### 4. 新 skillVariant 一覽

`anchor_wall_slam`、`anchor_pingpong_slam`、`anchor_floor_piledriver`、`anchor_wall_grind`、
`wormhole_90deg_redirect`、`wormhole_portal_punch`、`wormhole_wall_snap`、`wormhole_guillotine`、`wall_bounce_chase`

（`vfxState` 欄位名一個都沒改，只多了這些 variant 值。）

---

## 三、待製作人真機實測

- 尋樓重摔的 0.45s 窗口、乒乓摔的 0.5s 反方向手感是否太嚴／太鬆
- 1850px/s＋每摔 +15% 的拆樓量會不會一次把整條街拆光
- 刷牆拖拽高度門檻 170px 實際好不好觸發
- 90° 改道在實戰中能不能穩定進入「雙門間垂直落體」
- 斷頭台長按 K 跟原本「長按 K 收門」的手感區分
- 牆反追擊 0.25s 窗口是否太短
