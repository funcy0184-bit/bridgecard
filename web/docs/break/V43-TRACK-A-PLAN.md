# 斷界之拳 V4.3 Track A 實作計畫：核心戰鬥、雙層狀態機、物理抓投

> 範圍：角色控制、輸入與緩衝、雙層狀態機、攻擊判定、抓投、中央拼拳仲裁、EventBus。
> 不碰：建築破壞、城市生成、再生、Q 召喚的實體生成、鏡頭震動與粒子特效（Track B 透過事件處理）。
> 基底：`combat-foundation-v3.1` 的 `ccb0520`（V4.3 Impact & Living Destruction），已合併進 `claude/determined-einstein-n3nn2w`。

---

## 0. 跟現有專案對齊的結論

| 項目 | 現況 | Track A 的做法 |
|---|---|---|
| 引擎 | HTML5 Canvas 2D，自己寫的固定步長（1/120 秒）主迴圈，沒有遊戲引擎 | 沿用。規格裡的「剛體／CCD／射線」對應到現有的掃掠碰撞（6px 子步）與 `World.solidAt` 查詢 |
| 語言 | 純 JavaScript，沒有 TypeScript、沒有打包工具 | 沿用 JS。新檔是一般 `<script>`（不是 ES module），每個檔只掛一個全域命名空間，避免跟現有全域名字撞到 |
| 檔案 | 整個遊戲是一支 4,030 行的 `web/public/break/index.html` | 規格的檔案權限邊界需要拆檔，見第 2 節（**這一步需要跟 Track B 協調，見第 6 節**） |
| 部署 | Cloudflare Workers 靜態資產，`/break/` | 新檔放在 `web/public/break/src/…`、`web/public/break/config/…`，一樣是靜態檔 |
| 測試 | `web/scripts/break-smoke.mjs`（Playwright 灰盒測試） | 既有測試不刪、不放寬。新增 vitest 單元測試（純邏輯）＋ Playwright 灰盒（實際遊戲） |

已交付：

- `web/public/break/config/v43-tuning.json`：製作人給的數值原樣存檔。
- `web/public/break/src/core/contracts.js`：事件名稱與欄位、狀態優先權表、`ResolveWallCollision` 回傳格式、場景介面、驗證器。
- `web/test/break-v43-contracts.test.mjs`：合約單元測試 11 項，全部通過。

---

## 1. 先看歷史版本：第一版（8c7ac05）跟現在（ccb0520）的打擊重量比對

紅線第 1 條要求先找回第一版的重量。兩版共有的 10 招，前搖、判定、收招（`st/ac/rc`）**完全一樣**，沒有被加速（第一版的術式招 collapse／gravity 已依規格移除，V4.3 新增 sweep）。差異出在受擊反應、頓幀和移動：

| 項目 | 第一版 | 現在 V4.3 | 對重量的影響 | Track A 處理 |
|---|---|---|---|---|
| 受擊硬直 `HITSTUN` | 基礎 0.14 秒、每單位擊退 +0.00034、上限 1.5 秒 | 0.09、+0.00016、上限 0.46 | 被打的人「受力」時間只剩約一半，挨重拳像擦過 | 恢復第一版的數值曲線，移進調校檔 |
| 命中頓幀 | 招式 `hs` × 反擊 1.35 倍 ＋ 戰勢 × 0.04 | 招式 `hs` ＋（非蓄力才加）戰勢 × 0.02，拿掉反擊加成 | 重擊、反擊、高戰勢的停頓都變短 | 改成規格的分層頓幀（見下表），反擊加成恢復 |
| 彈反 | 頓幀 0.13 秒＋ 0.35 倍速慢動作 0.28 秒 | 0.055 秒＋ 0.7 倍速 0.1 秒 | 彈反的「定格」感幾乎消失 | 恢復第一版 |
| 蓄力 | 線性每秒 ＋1/1.3，上限依戰勢階 0.42～1（肉體格鬥階 0.55 秒就封頂）；擊退 1＋1.55×蓄力 | 連續成長 `cap·t／(0.85＋t)`，上限 0.88～1（只會越來越接近）；擊退 1＋2.6×蓄力 | 前 0.3 秒差不多；之後現行比較慢（肉體格鬥階到 0.42 要 0.78 秒，第一版 0.55 秒；滿階 1.3 秒時現行 0.6、第一版 1.0），但能一直蓄、上限與倍率高很多 → **長按的一擊比第一版重，短中段比第一版慢** | A7：曲線不變，常數改從 `trackA.charge.chargeTimeSec`（0.85）讀；倍率＝`maxChargeMultiplier`（2.6）；新增短按門檻 `tapMaxSec` 0.15 秒。改回第一版線性 1.3 秒會讓既有 smoke「蓄力超過三秒還在長」「微閃後接蓄力反擊」失敗，規格也沒要求改曲線，所以沒動（**請製作人實測確認，見第 7 節**） |
| 移動 | 走 300、跑 640、衝刺 1350 | 420、840、1600 | 規格要求 1.3～1.5 倍 | 改成「第一版 × `moveSpeedMultiplier`（1.4）」一個來源 |
| 起跳預備 | 0.05 秒 | 0.025 秒 | 前搖縮短 | 回到 0.05 秒 |
| 輸入緩衝 | 14 步（約 117 ms），以模擬步計 | 24 步（200 ms），頓幀時整個暫停 | 頓幀中按的鍵在頓幀後才開始計時 | 改成 135 ms 真實時間（見 3.2） |

規格的頓幀分層（60fps 基準）：普通拳 2～3 幀、重擊／短蓄 5～7 幀、中階蓄力／俯衝下砸 8～11 幀、滿蓄 12～16 幀。調校檔的 `impact.hitstopFrames: 8` 我解讀成「中階基準」，其他層用同一條曲線往上下推（**這個解讀請製作人確認，見第 6 節**）。

---

## 2. 檔案切分與權限（A1 已完成）

`index.html` 只剩 HTML／CSS，最後依序載入 15 支一般 `<script>`（共用同一個全域，**順序不能亂換**）。每支檔案的內容都是從原本那支 `<script>` 原封不動切出來的，只在開頭加 `'use strict'`、拿掉外層的 `(() => { … })()` 包裝；接回去跟原本逐字相同。

| 載入順序 | 檔案 | 原區段 | 擁有者 |
|---|---|---|---|
| 1 | `src/core/config.js` | 00 設定 `C` | 共用（Track A 改戰鬥數值、Track B 改場景數值） |
| 2 | `src/core/util.js` | 01 工具 | 共用 |
| 3 | `src/input/input.js` | 02 鍵盤輸入 | **Track A** |
| 4 | `src/fx/sfx.js` | 03 音效 | Track B |
| 5 | `src/input/touch.js` | 02b 觸控 | **Track A** |
| 6 | `src/world/pools.js` | 04 粒子、碎片（含可拾取殘骸物理） | Track B |
| 7 | `src/world/world.js` | 05 城市、建築、召喚物 | Track B |
| 8 | `src/fx/fx.js` | 06 裂痕與特效 | Track B |
| 9 | `src/character/chars.js` | 07 姿勢、招式表 | **Track A** |
| 10 | `src/character/fighter.js` | 08 鬥士 | **Track A** |
| 11 | `src/combat/combat.js` | 09 ImpactEvent、命中、對碰 | **Track A** |
| 12 | `src/character/ai.js` | 11 AI | **Track A** |
| 13 | `src/camera/game-camera.js`（Track B 的新鏡頭模組佔用 `camera.js`） | 12 鏡頭 | Track B |
| 14 | `src/render/renderer.js` | 13 繪製、HUD | Track B |
| 15 | `src/game.js` | 14 主迴圈、流程、Debug | 共用（Track A 只改雙時鐘與 ClashManager 呼叫） |

之後 Track A 新增的模組（`src/core/contracts.js`、`event-bus.js`、`tuning.js`、`clash-manager.js`、`src/character/state-machine.js`、`src/combat/grab.js`…）會插在適當的載入位置。`config/v43-tuning.json` 共用：Track A 管 `impact`／`mobility`／`chargeAndGrab`／`clash`，Track B 管 `worldAndSummon`。

驗收：拆完後 `break-smoke.mjs` 79 項斷言全過、三面牆灰盒、桌面滑鼠、手機多指檢查都通過；vitest 266 項通過；頁面載入零錯誤。

## 3. 模組設計

### 3.1 雙層狀態機（`src/character/state-machine.js`）

- 唯一入口 `TryChangeState(next, priority)`。`priority` 預設是 `next` 的層級（`contracts.STATE_TIER`）。
- 規則：
  1. 外部打斷（被打、被抓、拼拳）：`priority ≤ 目前層級` 才成立。數字越小越優先，例如 Tier 0 的 `Grabbed` 可以打斷 Tier 3 的 `ChargeHold`，反過來不行。
  2. 狀態自己結束或在取消窗口內：一律可以切，這種情況由狀態自己呼叫。
  3. Tier 0 只能由自己結束，或被另一個 Tier 0 取代（例如 `Grabbed` 中宿主丟進牆 → `WallEmbedded`）。
- 每次切換一定是 `舊.OnExit() → 新.OnEnter()`，`OnExit` 是唯一做清理的地方（解綁抓握、恢復碰撞、廣播 `CHARGE_BROKEN`）。切換中再遞迴切換會排進佇列，不會跳過 `OnExit`。
- 現有 27 個字串狀態對應：

| 現有 | V4.3 主狀態 | 現有 | V4.3 主狀態 |
|---|---|---|---|
| idle／walk／run／crouch | Idle／Run（crouch 變成 Idle 的子姿勢） | air | Jump／DoubleJump／AirFall |
| dash／chase | Dash（chase＝追擊用的 Dash） | dodge | Dodge |
| attack | AttackNormal／AttackHeavy／AttackDiveSmash | chargeHeavy | ChargeHold |
| block／blockstun／parry | Guard（擋住＝子階段，彈反＝精準反制） | grabStart／pickup | GrabStartup |
| held | Grabbed | throw | ThrowRelease |
| hitstun | Hitstun | launched | LaunchFly |
| embedded | WallEmbedded | knockdown／getup | Knockdown（起身給 `grabImmunitySec`） |
| clashFreeze | ClashFreeze | clash／recoil | ClashRecoil |
| tech | LaunchFly 的出口（受身） | ko | KO（擴充的 Tier 0 終止狀態） |

- 實作（A3）：`src/character/state-machine.js`。`Fighter.setState(s, why)` 是唯一入口（`why`：`self`／`external`／`force`），`state` 改成存取子，直接指定也會走同一個入口（當成 `force`）；空中上升／下降、開始／結束攜帶這類「情況變了主狀態跟著變」由 `syncState()` 每步補上。攻擊判定扣血前先問 `sm.canInterrupt(Tier 1)`，避免扣了血卻切不了狀態。
- 跟現有行為的差異：嵌牆（WallEmbedded，Tier 0）中一般攻擊不再命中——規格把嵌牆列為全域鎖定，牆邊連段變成「抓起來」的機會（E 抓嵌牆敵人攜帶時間 1.5 秒）；同一刻互抓改成雙方 ClashRecoil。

### 3.2 正交子系統（不進主狀態）

- 實作（A4）：`src/combat/weight.js` 開機時把調校檔 `trackA` 區段（第一版受擊硬直、頓幀分層、彈反、第一版移動速度、起跳預備）寫進 `C`，移動＝第一版 × `moveSpeedMultiplier`。命中頓幀由 `Combat.applyHit` 依分層計算並同時寫進 `IMPACT_EVENT.hitstopFrames`；`game.js` 的特效函式只剩畫面效果。實測分層：普通拳 2.9、重擊 6.7、中階蓄力 9.7、滿蓄 16 幀（14＋擊退加成，上限 16）。
- 雙時鐘的做法：頓幀中「不跑模擬步」就等於動作時鐘給 0（不必讓每段程式處理 dt＝0），真實時間照走的部分（特效、鏡頭、流程、輸入緩衝老化）一直用真實時間；`g.actionDeltaTime`／`g.unscaledDeltaTime` 給 Track B 用。主迴圈的推進拆成 `g.advance(real, ts)`，灰盒測試用假時鐘直接驅動。
- 緩衝：玩家按鍵記真實時間戳，`135 ms` 內有效（`input.js`），頓幀中照樣老化——頓幀開頭太早按的會過期，結束前 135 ms 內按的在恢復後第一步出招；AI 的指令佇列用等長的 16 個模擬步。


- **雙時鐘**：主迴圈每步都跑。頓幀中 `actionDeltaTime = 0`（動作、判定、抓握倒數、物理都停），`unscaledDeltaTime` 照走（輸入緩衝、UI）。現在的做法是頓幀時整個模擬不跑，要改成「照跑，但動作時鐘給 0」。
- **輸入緩衝**：保留最近 `inputBufferMs`（135 ms，用 unscaled 時鐘計），頓幀結束或進入 `CancelWindow` 的第一幀自動消費最舊的有效指令。
- **隱藏戰勢 BattleMomentum（0～100）**：沿用現有 `power`，加軟上限曲線和消極衰減；三階段 0／1／2 寫在 `contracts.MOMENTUM_STAGE`，門檻進調校檔。
- **殘骸持有槽**：手上最多一個（人或殘骸），投擲優先權在 E 的仲裁裡。
- **Q 召喚發射器**：機動、抓握或取消窗口中按 `Q／S+Q／W+Q` 只派發 `SUMMON_REQUEST`，不改主狀態。
- 實作（A7）：
  - 戰勢（`src/combat/momentum.js`）：沿用每人的 `power`；戰鬥中的增減一律走 `Momentum.gain`（打中、被打、格擋、彈反、拼拳、投擲）。超過 `softCapFrom`（75）後增加量線性打折，到 100 剩 `softCapMinScale`（0.35）倍；消極衰減沿用第一版規則（沒出招、沒被打飛、沒蓄力、離對手超過 500 px，每秒 −0.4），數值進調校檔。三階段門檻 50／75。事件裡的 `battleMomentum`＝出手者**送出當下**的 `power ÷ 100`（已含這一下的增加，跨過門檻的那一擊場景就用新的階段反應）。
  - Q（`Cancel.trySummon`）：自由機動（Tier 4）、攜帶中、或出招取消表含 Q（J／K 命中或被擋）時才送；受擊、被抓、防禦、蓄力中不送，Q 留在緩衝等（135 ms 後過期）。方向：S＝`PLATFORM_LOW`、W＝`PLATFORM_AIR`、其他＝`WALL`；`requestId` 為 `A-summon-n`。接上 Track B 之前，舊格子世界的召喚（`g.summon`）照跑。

### 3.3 EventBus（`src/core/event-bus.js`）

- 同步派發；只接受 `contracts.EVENTS` 裡的名字；Debug 模式下每次派發都跑 `validate`。
- 每個監聽者包在 try/catch 裡：Track B 的特效出錯不會讓戰鬥邏輯停住，錯誤照樣印到 console，測試會抓到。
- 派發深度上限，避免事件互相觸發形成無窮迴圈。

### 3.4 攻擊與取消窗口（`src/combat/cancel.js`）

- 每招分 `Startup → Active → CancelWindow → Recovery`，取消表照規格：J 命中／被擋可接 K／Dash／Grab／Jump／Dodge／Q；K 可接 Dash／Jump／Q；ThrowRelease 可接 K 或 Dash；揮空時 K 不能提前取消。
- 動能繼承：Dash 或高空墜落中出拳不急停，`當前速度 × momentumInheritance` 寫進 `IMPACT_EVENT.inheritedSpeed`。
- 俯衝重砸：空中 `S＋J/K`，墜落高度放大垂直擊飛。
- K：短按（< 0.15 秒）＝重擊；長按＝`ChargeHold`，每步派發 `CHARGE_TICK`；沒有霸體，被打或被抓 → `ChargeBroken`＋`CHARGE_BROKEN`；`方向＋L` 主動閃避卸力。
- 實作（A7）：
  - 階段：`Cancel.phase(move)` 依 `st／ac／rc` 與 `hitAny` 判斷；取消表是常數集合 `J_CONTACT`（J、K、Dash、Grab、Jump、Dodge、Q）、`K_CONTACT`（Dash、Jump、Q）、`J_WHIFF`（只有 J）、`THROW`（K、Dash）。K 類＝有 `charge` 的招（重擊、上勾、下砸、地裂），其餘（含空中下踩）算 J 類。
  - J 揮空：判定結束後、收招前 `rc × whiffChainFraction`（0.75）內可以接 J（第一版的連段手感）；K 揮空整段收招不能取消。
  - `Cancel.run` 依序試 Dodge（只有方向＋L，單按 L 不算）→ Grab → Dash → Jump → K → J；用偷看（不消費）判斷，成立才吃掉指令，所以不在表上的指令會留在緩衝裡，窗口一開的第一步就出。
  - ThrowRelease：投出對手後 `throwRecoverySec`（0.12 秒）內只收 K 或 Dash，時間到回中立（以前投完直接回中立）。
  - 動能繼承：出招瞬間的速度記在招式上；`IMPACT_EVENT.inheritedSpeed`＝速度 × `momentumInheritance`（0.45）。擊退公式裡的動能加成維持 `knockbackInheritance`（0.32）——把 0.45 也用進擊退，連段路線上的下踩會把人踩進牆而不是彈地（smoke「Stomp produces a ground bounce」失敗），所以兩個數字分開（**請製作人確認，見第 7 節**）。
  - 俯衝重砸（下踩、下砸）：記錄這次離地後的最高點，擊退 ×（1＋clamp(墜落高度／`refFallPx` 480, 0, 1) × `maxBonus` 0.8），事件帶 `fallHeight`。
  - K 長短按：按住不到 `tapMaxSec`（0.15 秒）放開＝蓄力 0 的普通重擊，不送 `CHARGE_TICK`、不出氣場；超過才算長按，之後每步送（放開那一步也送最後一次，跟第一版「當步先累積再放」的順序一樣）。蓄力中被打成硬直 → 主狀態 `ChargeBroken`；被打飛走 `LaunchFly`；被抓走 `Grabbed`；三種都經過 `ChargeHold` 的 OnExit 送一次 `CHARGE_BROKEN`。

### 3.5 抓投（`src/combat/grab.js`）

- E 的仲裁：手上有東西 → 投擲；空手 → 先找貼身敵人（Guard／Hitstun／WallEmbedded 優先）→ 沒有才向場景要殘骸；同一步互抓 → 雙方 `ClashRecoil`。
- 攜帶 `carryDurationSec`（1.2 秒），破防或拔牆抓 `carryExtendedDurationSec`（1.5 秒）；攜帶中直接用移動馬達（跑、跳、二段跳、Q）。
- 四條防卡死鐵律：
  1. `Grabbed` 期間關掉被抓者自己的碰撞，位置每步釘在抓取者前方錨點。
  2. 放開前從抓取者中心往錨點打一條射線；錨點在牆裡就沿法線退到牆外的安全點才恢復碰撞。
  3. 解綁只寫在 `CarryOpponent.OnExit()`／`CarryDashDrag.OnExit()`；`Grabbed` 每步檢查抓取者還在不在攜帶狀態（雙向心跳），不在就自己脫離。
  4. `WallEmbedded` 記住宿主牆塊，每步問場景 `isBlockIntact(hostBlockId)`；牆塊碎了或滿 `wallEmbedMaxSec`（0.75 秒）當步彈出轉 `AirFall`。
- 實作（A5）：`src/combat/grab.js`（全域 `Grab`、`CARRY_STATES`），數值來自 `chargeAndGrab` 共用區段＋`trackA.grab`（錨點、放開速度、射線步長、彈出速度、拖行刮地力道），少一個鍵就不開打。
  - 鐵律 1：`Grabbed.enter` 設 `ghost = true`、`exit` 關掉；被抓期間每步 `Grab.pin` 釘在錨點，不跑自己的物理。接上 Track B 時 `getActors` 要略過 `ghost` 的角色。
  - 鐵律 2：`Grab.safeReleasePoint` 從持有者腳底往錨點每 4 px 取樣碰撞盒，碰到實心就停在前一個空位（不會穿過薄牆），放開速度改成背離牆面。
  - 鐵律 3：`Fighter.releaseGrab()` 平常呼叫＝請狀態機離開攜帶，`Carry` 的 exit hook 再回頭呼叫它，這時狀態機在切換中才真的 `Grab.unbind`；`Grabbed.exit` 不直接改持有者，而是叫持有者 `releaseGrab()`。`Grab.heartbeat` 每步開頭雙向確認，任何一邊對不上（含舊字串卡在 `held`）當步自己脫離。
  - 鐵律 4：舊格子世界以 `cell:<格子編號>` 當宿主 id，每步看格子還在不在；同時訂閱 `BLOCK_INVALIDATED`（id 相同且版本不舊才算），接上 Track B 後改用 `ResolveWallCollision` 回傳的 `EMBED` 結果呼叫 `Grab.embed`。彈出是背離牆面、`vy = 0`，所以進 `AirFall` 不是 `Jump`。宿主引用在 `WallEmbedded.exit` 清掉。
  - 衝刺拖行：`Grab.dragScrape` 在被拖的人碰到牆或持有者著地時每步送 `GRAB_DRAG_SCRAPE`（`sourceId`、`entityId`、接觸點、方向、`dt`、速度）。
  - 行為變化：攜帶 1 → 1.2 秒；嵌牆 0.19 → 0.75 秒（有時間拉牆）；嵌牆彈出不再小跳。

### 3.6 中央拼拳仲裁（`src/core/clash-manager.js`）

- 每步在所有角色更新完之後統一檢查攻擊框重疊（重擊／蓄力／衝刺攻擊），重疊就在**同一步**把兩人一起切進 `ClashFreeze`（`freezeDurationSec` 0.35 秒），不會一邊先凍。
- 凍結中每人只記第一個有效輸入：按住 K（比力量，平手雙退並派發 `CLASH_SHOCKWAVE`，力量取總和）、`方向＋L`（繞背）、`Space／Shift`（借力拉空）。
- 時間到由 ClashManager 一次結算兩邊，同一步一起離開。
- 實作（A6）：`src/core/clash-manager.js`（全域 `ClashManager`，`g.clashManager`），數值來自 `clash.freezeDurationSec`＋`trackA.clash`。
  - 進場：`Combat.clash` 判定大力對碰（力量和 ≥ 7，沿用原門檻）就呼叫 `begin`，雙方同一次呼叫進 `ClashFreeze`；任一方進不去（例如 KO）兩邊都不凍。
  - 輸入：角色在 `clashFreeze` 只負責 `record`，不再自己計時。脫離（Space／Shift）與繞背（方向＋L）**立刻**結算，保留原本「按了馬上走」的手感（smoke「Space exits clash upward before resolution」照舊通過）；雙方都按 K 也立刻結算；只有一方按 K 就等 0.35 秒到，按的那方贏。
  - 結算：有人脫離／繞背時，已經按 K 的一方揮空進 `ClashRecoil`；沒人脫離就比力量（只有一方按 K＝那方贏；否則差距超過 `winRatio` 1.15 才分勝負，沿用原本的 1.15），平手雙方 `ClashRecoil`＋`CLASH_SHOCKWAVE`（`totalForce`＝雙方招式擊退力總和）。結算由 ClashManager 自己切狀態（reason `self`），最後保底檢查雙方都已離開。
  - 繞背：落在對方背後 `circleOffsetPx`（56 px），轉身面向對方的背、`circleInvulnSec` 無敵；背後被牆擋就縮短距離（`Grab.boxClear` 檢查），完全沒位置就往後閃。
  - 防單邊凍結：`ClashFreeze.exit` hook 通知 ClashManager，一方被別的原因帶離另一方同一步放開；`Combat.step` 開頭的 `update` 每步心跳；角色在 `clashFreeze` 卻沒有對應拼拳就自己脫離（舊版這種情況會永久卡住）。
  - 行為變化：沒人輸入且力量接近時，舊版雙方回中立，現在雙方 `ClashRecoil` 並送 `CLASH_SHOCKWAVE`；方向＋L 從「往輸入方向閃」改成繞背。

---

## 4. 施工順序（每一步都可以單獨驗收、單獨回退）

| 步驟 | 內容 | 行為改變 | 驗收 |
|---|---|---|---|
| A0 | 合約、調校檔、合約單元測試 | 無 | ✅ 已完成 |
| A1 | 拆檔：Track A 的區段搬到 `src/…`，內容不改 | 無 | ✅ 已完成（1a494be）：smoke 79 項與搬家前一致 |
| A2 | EventBus、讀調校檔、把現有 `ImpactEvent` 改成派發 `IMPACT_EVENT` | 無（Track B 還沒訂閱時保留現有直接呼叫） | ✅ 已完成（23d6ea2）：EventBus 9 項、合約 12 項、對接 Track B 7 項、smoke |
| A3 | 狀態機閘門：27 個字串狀態對應到 V4.3 主狀態，`TryChangeState` 接管所有切換 | 嵌牆／被抓／拼拳凍結中不再吃一般命中；同時互抓改為雙方 ClashRecoil | ✅ 已完成：狀態機 17 項、AI 對戰 60 秒灰盒（主狀態與舊狀態零不一致、零單邊抓握引用）、smoke |
| A4 | 雙時鐘＋ 135 ms 緩衝、恢復第一版受擊硬直與頓幀分層 | 手感改變（回到第一版重量） | ✅ 已完成：重量單元測試 8 項；灰盒 `scripts/break-v43-greybox.mjs`（頓幀中不出招、結束後第一步消費、超過 135 ms 過期、分層幀數實測 2.9／6.7／9.7／16）；smoke 79 項 |
| A5 | 抓投重寫（仲裁、攜帶、拖行、投擲、四條防卡死） | 是 | ✅ 已完成：抓投單元測試 17 項；灰盒新增 25 項（持有者被打／KO、被抓者被強制改狀態、兩種單邊引用、卡住的 held、攜帶 1.2／1.5 秒、牆內放人＋牆邊投擲、拖行事件、宿主被打掉／收到 BLOCK_INVALIDATED／0.75 秒到時、拉牆）；smoke 79 項 |
| A6 | ClashManager | 是 | ✅ 已完成：拼拳單元測試 13 項（vitest 338/338）；灰盒新增 16 項（雙方同一步進場 ×7、0.35 秒同步離開、K 平手＋震波、單方 K 獲勝、Space 脫離＋K 揮空、繞背、強制帶離、心跳不同步、孤兒凍結）；smoke 79 項 |
| A7 | 取消窗口、動能繼承、俯衝重砸、K 長短按、隱藏戰勢 | 是 | ✅ 已完成：取消／戰勢單元測試 21 項（vitest 359/359）；灰盒新增 22 項（J 命中可取消 K／Jump／Dash／閃避／抓、單按 L 不算、K 命中只收 Dash／Jump、K 揮空不能取消、J 揮空接 J、ThrowRelease 只收 K／Dash 與 0.12 秒回中立、K 短按無 CHARGE_TICK、長按每步送、被打 ChargeBroken／被抓 Grabbed 各送一次 CHARGE_BROKEN、俯衝高度加成與封頂、事件戰勢、Q 三種方向不改狀態、受擊中不送），共 78 項；smoke 79 項；Track B 14/14。**手感待製作人實測** |

---

## 5. 測試計畫

- **單元測試（vitest，純邏輯）**：合約（已完成）、狀態機優先權與 OnExit／OnEnter 順序、EventBus 驗證與錯誤隔離、輸入緩衝計時、ClashManager 結算表。
- **灰盒測試（Playwright 跑真的遊戲）**，規格指定的四項：
  1. 抓握強制清理：抓取者在攜帶中被打、被拼拳、K.O.、超時，被抓者一定脫離、恢復碰撞、不在牆裡。
  2. 嵌牆宿主銷毀：嵌牆後打碎宿主牆塊，當步彈出轉 `AirFall`；不打的話 0.75 秒內一定彈出。
  3. 頓幀緩衝消費：頓幀中按的鍵在頓幀結束第一步出招；超過 135 ms 的不會出。
  4. 拼拳同步：兩邊同一步進 `ClashFreeze`、同一步離開，任何一方都不會單邊凍結。
- 既有 `break-smoke.mjs` 每一步都要跑；只有規格明確改掉的行為才更新對應斷言，並在 commit 說明裡寫清楚改了哪一條、為什麼。
- **基線（2026-12-06，ccb0520 原版、還沒改任何遊戲程式）**：`break-smoke.mjs` 主流程 79 項斷言全部通過、9,000 步壓力測試數值正常；接下來的「三面牆」段會丟錯 `Cannot read properties of undefined (reading 'dirX')`。原因：新開局的角色在第一次更新前還沒有控制器（`this.c`），測試直接呼叫 `startMove` 就讀到 undefined。這是 Track A 範圍（角色），在 A1 搬家後第一個修：角色建立時先給空控制器。修好之前，「三面牆」段之後的檢查都算**沒跑到**，不能算通過。

---

## 6. 製作人已決定（2026-12-06）

1. **拆檔**：Track A 先拆（純搬家、內容不改），Track B 從拆完的版本繼續。拆檔把整支檔案依原本順序切成 `src/` 底下的檔案，Track B 的區段也一起搬到 `src/world`、`src/fx`、`src/camera`、`src/render`（只搬位置，內容一個字不改），之後由 Track B 自己決定內部怎麼再分。
2. **`hitstopFrames: 8`**：中階蓄力／俯衝下砸的基準；普通拳約 2.5、重擊約 6、滿蓄約 14 幀，依規格表比例跟著這個數字一起縮放。
3. **受擊硬直**：完全恢復第一版（基礎 0.14 秒、每單位擊退 +0.00034、上限 1.5 秒），交給實測。

---

## 7. A7 的行為改變與待製作人確認（2026-12-07）

既有 smoke 斷言一條都沒改。行為改變：

- 取消表照規格。以前的規則是「任何招命中後、J 揮空判定結束後整段收招」都能接格擋／閃避／抓／Dash／K／J（沒有 Jump）。現在：J 命中可接 K／Dash／Jump／方向＋L 閃避／抓／Q／J（單按 L 格擋不算取消，Jump 是新加的）；K 命中只能接 Dash／Jump／Q；J 揮空只在收招前 75% 內接 J；K 揮空要整段收招跑完。
- 投出對手後多 0.12 秒的 ThrowRelease，只收 K 或 Dash。
- K 短按（< 0.15 秒）一律是蓄力 0 的普通重擊；長按才有氣場和蓄力加成。
- 蓄力中被打的硬直顯示為 `ChargeBroken`，同時送 `CHARGE_BROKEN`（Track B 的浮空碎石當步墜落）。
- 戰勢 75 以上增加變慢（軟上限）；下踩／下砸從越高的地方摔下來擊退越大（最多 1.8 倍）。
- Q 只在可以行動的時候送 `SUMMON_REQUEST`；受擊、防禦、蓄力中按的 Q 留在緩衝裡。

請製作人實測確認：

1. **動能繼承 0.45 只放進 `IMPACT_EVENT.inheritedSpeed`**，擊退裡的動能加成維持 0.32（理由見 3.4）。
2. **蓄力曲線維持現行**（0.85 常數、倍率 2.6），比較見第 1 節：長按比第一版重、短中段比第一版慢。
3. **`maxChargeMultiplier` 2.6 解讀為擊退係數**（擊退 ×（1＋2.6×蓄力）），不是「最大總倍率 2.6」。
4. **BattleMomentum＝每人自己的 `power`**，三階段門檻 50／75。
5. 規格紅線「不要傳統蓄力 UI 條」：現在 `renderer.js` 的蓄力圈和 `touch.js` 的按鈕進度環還在（不在 Track A 的檔案範圍）——要拿掉的話請指示由誰處理。
6. 接上 Track B 之前，Q 同時送 `SUMMON_REQUEST` 和呼叫舊的 `g.summon`；Track B 接手召喚後要把舊呼叫拿掉。
7. 被抓的角色 `ghost = true`（關碰撞、釘在錨點），Track B 的 `getActors` 建議略過 ghost，免得把被抓的人當成撞牆主體。
