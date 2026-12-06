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
| 蓄力 | 滿蓄 1.3 秒，擊退最高 1.55 倍 | 0.85 秒，2.6 倍 | 蓄得更快、更強 | 倍率照調校檔 `maxChargeMultiplier 2.6`；蓄力時間不再縮短 |
| 移動 | 走 300、跑 640、衝刺 1350 | 420、840、1600 | 規格要求 1.3～1.5 倍 | 改成「第一版 × `moveSpeedMultiplier`（1.4）」一個來源 |
| 起跳預備 | 0.05 秒 | 0.025 秒 | 前搖縮短 | 回到 0.05 秒 |
| 輸入緩衝 | 14 步（約 117 ms），以模擬步計 | 24 步（200 ms），頓幀時整個暫停 | 頓幀中按的鍵在頓幀後才開始計時 | 改成 135 ms 真實時間（見 3.2） |

規格的頓幀分層（60fps 基準）：普通拳 2～3 幀、重擊／短蓄 5～7 幀、中階蓄力／俯衝下砸 8～11 幀、滿蓄 12～16 幀。調校檔的 `impact.hitstopFrames: 8` 我解讀成「中階基準」，其他層用同一條曲線往上下推（**這個解讀請製作人確認，見第 6 節**）。

---

## 2. 檔案切分與權限

```
web/public/break/
  index.html                 ← 只剩 HTML/CSS 與 <script src> 清單（拆完後）
  config/v43-tuning.json     ← 共用；Track A 管 impact／mobility／chargeAndGrab／clash，Track B 管 worldAndSummon
  src/core/contracts.js      ← 共用合約（兩邊都要同意才改）
  src/core/event-bus.js      ← Track A
  src/core/tuning.js         ← Track A（讀 JSON、驗證、凍結）
  src/core/clash-manager.js  ← Track A
  src/input/input.js         ← Track A（鍵盤、觸控、135 ms 緩衝佇列）
  src/input/touch.js         ← Track A（現有 TouchPad）
  src/character/state-machine.js ← Track A（TryChangeState、OnEnter/OnExit）
  src/character/states/*.js  ← Track A（每個主狀態一個物件）
  src/character/fighter.js   ← Track A（移動馬達、碰撞、姿勢）
  src/character/ai.js        ← Track A
  src/combat/hit.js          ← Track A（攻擊判定、取消窗口、ImpactEvent 派發）
  src/combat/grab.js         ← Track A（抓投、攜帶、拖行、投擲、防卡死）
  src/combat/momentum.js     ← Track A（隱藏戰勢）
  src/world/…、src/fx/…、src/camera/…、src/render/… ← Track B
  src/game.js                ← 主迴圈：Track A 只改「雙時鐘」那幾行，其餘 Track B
```

拆檔原則：先「原封不動搬家」（每段程式碼剪到對應檔案，內容一個字不改），跑既有 `break-smoke.mjs` 確認結果跟搬家前完全一樣，再開始改行為。一般 `<script>` 的頂層 `const`／`class` 會共用全域，所以搬家不用改任何引用。

---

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

### 3.2 正交子系統（不進主狀態）

- **雙時鐘**：主迴圈每步都跑。頓幀中 `actionDeltaTime = 0`（動作、判定、抓握倒數、物理都停），`unscaledDeltaTime` 照走（輸入緩衝、UI）。現在的做法是頓幀時整個模擬不跑，要改成「照跑，但動作時鐘給 0」。
- **輸入緩衝**：保留最近 `inputBufferMs`（135 ms，用 unscaled 時鐘計），頓幀結束或進入 `CancelWindow` 的第一幀自動消費最舊的有效指令。
- **隱藏戰勢 BattleMomentum（0～100）**：沿用現有 `power`，加軟上限曲線和消極衰減；三階段 0／1／2 寫在 `contracts.MOMENTUM_STAGE`，門檻進調校檔。
- **殘骸持有槽**：手上最多一個（人或殘骸），投擲優先權在 E 的仲裁裡。
- **Q 召喚發射器**：機動、抓握或取消窗口中按 `Q／S+Q／W+Q` 只派發 `SUMMON_REQUEST`，不改主狀態。

### 3.3 EventBus（`src/core/event-bus.js`）

- 同步派發；只接受 `contracts.EVENTS` 裡的名字；Debug 模式下每次派發都跑 `validate`。
- 每個監聽者包在 try/catch 裡：Track B 的特效出錯不會讓戰鬥邏輯停住，錯誤照樣印到 console，測試會抓到。
- 派發深度上限，避免事件互相觸發形成無窮迴圈。

### 3.4 攻擊與取消窗口（`src/combat/hit.js`）

- 每招分 `Startup → Active → CancelWindow → Recovery`，取消表照規格：J 命中／被擋可接 K／Dash／Grab／Jump／Dodge／Q；K 可接 Dash／Jump／Q；ThrowRelease 可接 K 或 Dash；揮空時 K 不能提前取消。
- 動能繼承：Dash 或高空墜落中出拳不急停，`當前速度 × momentumInheritance` 寫進 `IMPACT_EVENT.inheritedSpeed`。
- 俯衝重砸：空中 `S＋J/K`，墜落高度放大垂直擊飛。
- K：短按（< 0.15 秒）＝重擊；長按＝`ChargeHold`，每步派發 `CHARGE_TICK`；沒有霸體，被打或被抓 → `ChargeBroken`＋`CHARGE_BROKEN`；`方向＋L` 主動閃避卸力。

### 3.5 抓投（`src/combat/grab.js`）

- E 的仲裁：手上有東西 → 投擲；空手 → 先找貼身敵人（Guard／Hitstun／WallEmbedded 優先）→ 沒有才向場景要殘骸；同一步互抓 → 雙方 `ClashRecoil`。
- 攜帶 `carryDurationSec`（1.2 秒），破防或拔牆抓 `carryExtendedDurationSec`（1.5 秒）；攜帶中直接用移動馬達（跑、跳、二段跳、Q）。
- 四條防卡死鐵律：
  1. `Grabbed` 期間關掉被抓者自己的碰撞，位置每步釘在抓取者前方錨點。
  2. 放開前從抓取者中心往錨點打一條射線；錨點在牆裡就沿法線退到牆外的安全點才恢復碰撞。
  3. 解綁只寫在 `CarryOpponent.OnExit()`／`CarryDashDrag.OnExit()`；`Grabbed` 每步檢查抓取者還在不在攜帶狀態（雙向心跳），不在就自己脫離。
  4. `WallEmbedded` 記住宿主牆塊，每步問場景 `isBlockIntact(hostBlockId)`；牆塊碎了或滿 `wallEmbedMaxSec`（0.75 秒）當步彈出轉 `AirFall`。

### 3.6 中央拼拳仲裁（`src/core/clash-manager.js`）

- 每步在所有角色更新完之後統一檢查攻擊框重疊（重擊／蓄力／衝刺攻擊），重疊就在**同一步**把兩人一起切進 `ClashFreeze`（`freezeDurationSec` 0.35 秒），不會一邊先凍。
- 凍結中每人只記第一個有效輸入：按住 K（比力量，平手雙退並派發 `CLASH_SHOCKWAVE`，力量取總和）、`方向＋L`（繞背）、`Space／Shift`（借力拉空）。
- 時間到由 ClashManager 一次結算兩邊，同一步一起離開。

---

## 4. 施工順序（每一步都可以單獨驗收、單獨回退）

| 步驟 | 內容 | 行為改變 | 驗收 |
|---|---|---|---|
| A0 | 合約、調校檔、合約單元測試 | 無 | ✅ 已完成 |
| A1 | 拆檔：Track A 的區段搬到 `src/…`，內容不改 | 無 | `break-smoke.mjs` 結果跟搬家前一致 |
| A2 | EventBus、讀調校檔、把現有 `ImpactEvent` 改成派發 `IMPACT_EVENT` | 無（Track B 還沒訂閱時保留現有直接呼叫） | 單元測試＋ smoke |
| A3 | 狀態機閘門：27 個字串狀態對應到 V4.3 主狀態，`TryChangeState` 接管所有切換 | 只修「低層級打斷高層級」的漏洞 | 狀態機單元測試＋ smoke |
| A4 | 雙時鐘＋ 135 ms 緩衝、恢復第一版受擊硬直與頓幀分層 | 手感改變（回到第一版重量） | 緩衝消費灰盒測試 |
| A5 | 抓投重寫（仲裁、攜帶、拖行、投擲、四條防卡死） | 是 | 抓握強制清理、嵌牆宿主銷毀脫離灰盒測試 |
| A6 | ClashManager | 是 | 雙邊同步進出灰盒測試 |
| A7 | 取消窗口、動能繼承、俯衝重砸、K 長短按、隱藏戰勢 | 是 | smoke ＋製作人實測 |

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

## 6. 需要製作人決定的事

1. **拆檔跟 Track B 怎麼協調**：現在整個遊戲是一支檔案，兩個 Agent 同時改一定衝突。建議由 Track A 先做 A1（純搬家，不改內容），推上去之後 Track B 從那個版本繼續；Track B 也要告訴我它在哪個分支工作，我才能定期合併。
2. **`hitstopFrames: 8` 的意思**：我解讀成「中階蓄力／俯衝下砸」的基準，其他層依規格表推算。如果它是所有命中的統一值，普通拳會停得比規格的 2～3 幀長很多。
3. **受擊硬直要不要完全回到第一版**：第一版的硬直上限 1.5 秒，V4.0 為了長連段壓到 0.46 秒。完全恢復會讓重擊的「受力感」回來，但連段節奏會變。我的建議是先恢復，交給實測。
