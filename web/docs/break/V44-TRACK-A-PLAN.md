# 斷界之拳 V4.4 Track A 實作計畫：統一操作、RPS 拼拳、衝擊波、升空上勾、AI 與臨界擊潰

開發分支：`claude/determined-einstein-n3nn2w`（接在 V4.3 Track A 之後）。正式站 `feature/web-online-v1` 要製作人同意才合併，先備份、只快轉。
Track B（GPT：作畫級角色動畫、動態城市破壞、抽柱塌樓、再生、Q 召喚實體、VFX／鏡頭）目前沒有 V4.4 分支，最後一版是 `combat-foundation-v3.1`（30ea156，已合進來）。Track A 先定契約，Track B 照契約接。

---

## 0. 跟現有專案對齊的結論

| 項目 | 規格寫法 | 現況 | 做法 |
|---|---|---|---|
| 調校檔 | 一律讀 `config/v44-master-tuning.json` | Track A、Track B 都讀 `config/v43-tuning.json`；Track B 的載入器在 `src/world/events.js`（禁區） | 新增 v44 主檔＝製作人給的原值，原封不動，再加 `trackA` 區段放 Track A 內部數值。Track A 全部改讀 v44；v43 檔留給 Track B，等 GPT 自己搬（不動禁區） |
| 契約 | `src/core/v44-master-contract.ts` 或 `.js` | 專案是不打包的一般 `<script>`；V4.3 合約在 `src/core/contracts.js`（全域 `V43C`） | 用 `.js`，全域 `V44`。V4.3 的事件、欄位、牆面回傳格式全部沿用（`V44` 包住 `V43C`），只加新的 |
| 名單外的檔案 | 沒寫 | `game.js`、`index.html`、`src/core/{tuning,config,contracts}.js` 是 V4.3 Track A 的接線；`src/render/renderer.js` 畫血條、集氣條和角色 | **製作人決定**：前幾支照 V4.3 只做最小接線；renderer.js 只做兩件事：拿掉血條和集氣條（紅線），加上角色／特效渲染插槽的掛勾 |
| AI 位置 | `src/ai/` | `src/character/ai.js` | 新的三種模式放 `src/ai/`；舊的 AIController 搬過去當「熱血對轟」的底 |
| 拼拳 | RPS 3 回合 | V4.3：K 比力量、Space 脫離、方向＋L 繞背 | 照 V4.4 整個換掉（規格明確改掉的行為，smoke「Space exits clash upward」那條要照新規則改） |
| 主狀態 | Tier 4 叫 `DashOmni`，Tier 3 多 `AttackUpLight`／`AttackUpHeavy` | V4.3 叫 `Dash`，上勾算 `AttackNormal`／`AttackHeavy` | 改名、拆出來（測試裡的 `'Dash'` 跟著改，commit 說明） |

## 1. 先看歷史版本（紅線 1）

V4.3 已經把第一版（8c7ac05）的重量找回來了（計畫書 `V43-TRACK-A-PLAN.md` 第 1 節）：招式的 `st／ac／rc` 跟第一版完全一樣、受擊硬直回到第一版曲線、彈反定格回到第一版、移動＝第一版 × 1.4。V4.4 不動任何招式的前搖／判定／收招。

V4.4 改的是**頓幀分層**，改成調校檔直接給的幀數：

| 層 | V4.3（實測） | V4.4 | 來源 |
|---|---|---|---|
| 輕擊（J 類） | 招式 `hs`，約 2.7～3 | **3** | `impact.hitstopFrames.light` |
| 重擊（K 短按、下踩、投擲） | 約 6～7 | **8** | `impact.hitstopFrames.heavy` |
| 中段蓄力（chargeLevel 0.5） | 約 9.7 | **12** | `impact.hitstopFrames.chargeMid` |
| 滿蓄 | 14＋擊退加成，上限 16 | **16** | `trackA.hitstop.fullChargeFrames`（**製作人決定**：滿蓄 16，20 只給終結） |
| 終結（拼拳決勝、臨界終結） | 沒有 | **20** | `impact.hitstopFrames.finisherMax` |

反擊 ×1.35 照第一版保留（非終結上限 16）；V4.3 自己加的「擊退越大多停幾幀」拿掉，讓分層乾淨。

## 2. 檔案與權限

- 可以改／新增：`src/core/v44-master-contract.js`、`src/core/event-bus.js`、`src/input/`、`src/character/`、`src/combat/`、`src/ai/`、`src/core/clash-manager.js`
- 最小接線（製作人同意）：`game.js`、`index.html`、`src/core/tuning.js`、`src/core/config.js`；`src/render/renderer.js` 只拿掉血條／集氣條＋插槽掛勾
- 不碰：`src/world/`、`src/destruction/`、`src/vfx/`、`src/camera/`、`src/audio/`、`src/fx/`、`config/v43-tuning.json`

## 3. 共用契約 `src/core/v44-master-contract.js`（全域 `V44`）

1. **`CharacterRenderState`**：每個角色每步輸出一份（`fighter.renderState()`），欄位固定 21 個：`id, x, y, vx, vy, facing, aimAngle, animState, stateTime, stateNormalized, chargeLevel, damageLevel, isHitstop, hitstopTier, hitstopJitter, squashX, squashY, battleMomentum, clashRound, clashAdvantage, clashTell`。`animState` 只能是 31 個 `CharacterAnimState` 之一（規格寫 30 個，實際列了 31 個，全部收）。`V44.make.renderState` 建構＋驗證。
2. **EventBus 事件**：V4.3 的 7 個角色端事件＋場景端 10 個照舊，新增 `SHOCKWAVE_SPAWN`、`FINISHER_TRIGGER`（欄位見合約檔）。EventBus 改用 `V44` 驗證。
3. **`IWorldPhysicsBridge`**：`resolveWallCollision, checkPlatformGround, raycastSafeRelease, queryNearestDebris, pickupDebris, spawnThrownDebris, isBlockAlive`。Track A 只透過這七個方法問場景；預設實作 `GridWorldBridge`（`src/combat/world-bridge.js`）包住現在的格子世界跟殘骸系統，GPT 的實作好了用 `g.setWorldBridge(bridge)` 換掉，`V44.validateBridge` 檢查方法齊不齊。
4. **渲染插槽**：`V44.registerCharacterRenderer(fn)`／`V44.registerVfxRenderer(fn)`。沒註冊＝用現在的程序骨架角色與特效（佔位）；註冊了，renderer 每個角色改呼叫 `fn(ctx, renderState, view)`（細節見 4.9）。

## 4. 模組設計

### 4.1 雙層狀態機與 6 條防互卡鐵律
沿用 V4.3 的 `TryChangeState`（priority 數字越小越優先、exit → apply → enter、切換中再切換排隊）。V4.4 主狀態表改到 `V44.STATE_TIER`：`Dash` → `DashOmni`，新增 `AttackUpLight`（W+J）、`AttackUpHeavy`（W+K）。6 條鐵律＝V4.3 抓投的 4 條（被抓關剛體掛錨點、放人走安全射線、只在 Carry exit 解綁＋雙向心跳、嵌牆監聽宿主）＋拼拳雙方同步進出（心跳）＋起身 0.5 秒 GrabImmunity。

### 4.2 立體機動（C1）
- 土狼時間 80 ms、跳躍緩衝 100 ms（`mobility.coyoteTimeMs／jumpBufferMs`，取代現在的 85 ms 和通用 135 ms）
- 可變跳高：上升中放開 Space，垂直速度乘 `trackA.mobility.jumpCutScale`
- 空中水平加速度、反向煞車另外給（`trackA.mobility.airAccel／airBrake`）；著地零硬直
- `DashOmni`：地面／空中八方向；衝刺中可被跳、攻擊、反向衝刺取消
- 方向＋L：方向鍵放開後 `trackA.mobility.dodgeDirGraceFrames`（3 幀）內按 L 仍算閃避；超過算格擋（避免煞車按 L 誤閃）。實作是記住最後一個方向與放開時間
- 貼牆往牆按、往下掉＝`WallSlide`（下落上限 `wallSlideMaxFall`）；蹬牆跳 `wallJumpVx`，之後 `wallJumpLockSec` 內往牆按不算（不會黏回去）
- **找回第一版（8c7ac05，V3.1 之後的重寫弄丟的）**：衝刺結束地面接奔跑、空中 vx × 0.6、vy × 0.35；空中招／空中衝刺碰地當步回待機（＝著地零硬直）

### 4.3 升空上勾（C2）
- W+J（`AttackUpLight`）：攻擊者起跳到約 1.35 倍身高（88 px × 1.35）＋微幅前推；命中把對手送到同高度
- W+K（`AttackUpHeavy`）：起跳 2.5 倍身高 ×（1＋蓄力 × `trackA.upAttack.chargeLiftBonus`）；頂點 0.15 秒重力減半；空中可再抬升一次，落地重置

### 4.4 蓄力衝擊波（C3）
放開 K：`chargeLevel ≥ 0.5` 發 MEDIUM、`≥ 0.8` 發 HEAVY，方向看 W/A/S/D（沒按＝面向）。衝擊波是 Track A 的實體：每步前進、掃角色（擊退＋傷害）、碰牆透過橋接 `resolveWallCollision`（MEDIUM 撞第一道牆停下並留裂痕，HEAVY 可以貫穿 `pierceBlocks` 道）。發射時送 `SHOCKWAVE_SPAWN`，給 GPT 畫。

`chargeLevel`＝**蓄了自己上限的幾成**（蓄力 ÷ 這個戰勢階的上限 `C.CHARGE.CAP`）。理由：V4.3 的蓄力曲線 `cap·t／(0.85＋t)` 是連續成長、永遠碰不到上限，戰勢 0 的上限 0.88，直接拿蓄力比 0.8 要按 8.5 秒（戰勢滿階也要 3.4 秒）。改用「幾成」之後每個戰勢階都一樣：**0.85 秒到 MEDIUM、3.4 秒到 HEAVY**；力道（傷害、擊退）照蓄力本身，戰勢高的還是打比較重。

曾經試過把曲線改成 `cap·(1 − e^(−t／0.85))`（前段跟第一版線性一樣快，HEAVY 2 秒），但 smoke「蓄力中被快攻打斷」抓到：戰勢 3 以上蓄力場的地面破壞變快，3 秒多就把自己腳下的柏油挖穿掉下去。這是 V4.3 已經測過的行為，不放寬斷言，所以曲線維持 V4.3 不動。

### 4.5 E 抓投擴充（C4）
V4.3 的仲裁／攜帶／拖行／四條鐵律保留。新增：方向＋E 八方向猛擲（S+E 灌籃、W+E 高拋，落點可接 K 全壘打）、K 零距離爆轟（已有，改用新頓幀層）、攜帶超時被抓的人爆氣彈開（雙方推開，不是無聲放手）、殘骸改走橋接 `queryNearestDebris／pickupDebris／spawnThrownDebris`。

### 4.6 RPS 拼拳（C5）
雙方重擊／蓄力／衝刺攻擊判定同一步重疊 → `ClashManager.begin` 雙方同步進 `ClashFreeze`，最多 3 回合：
- 每回合交鋒窗 0.45 → 0.40 → 0.35 秒；K＝POWER、J＝SPEED、L＝COUNTER；K 贏 J、J 贏 L、L 贏 K
- 選了就寫進 `clashTell`（給 GPT 畫架勢）；前 0.20 秒可以改一次（假動作），之後鎖定；沒選＝視為輸給有選的一方，兩邊都沒選＝平手
- 平手：送 `CLASH_SHOCKWAVE`（雙方總力），拉鋸值不變，直接下一回合
- 單回合勝：拉鋸 +1，短頓幀把輸的一方震退、贏的逼近，接著下一回合
- 決勝（拉鋸到 +2 或第 3 回合贏）：20 幀終結、`FINISHER_TRIGGER`、轟飛穿牆；第 3 回合平手＝雙方 ClashRecoil 結束
- 輕擊互碰維持第一版的連打對碰（規格沒有涵蓋）

### 4.7 AI 三模式（C6）
`src/ai/ai-modes.js`（全域 `AIModes`）：木樁沙盒（只受擊、不反擊、會受身）、熱血對轟（主動拼拳、丟殘骸打斷蓄力）、立體鬼魅（跳高處下砸、Q 立牆反彈、破防 E 抓人刷牆）。Debug 面板「AI 模式」即時切換。AI 跟玩家同一套按鍵介面，不讀玩家輸入。
- 拼拳傾向固定可讀（禁止純隨機），優先順序：落後一回合 → L 化勁；上一回合平手 → J 破勢；第 1 回合、進場那招蓄力 ≥ 0.5 → K 剛拳；上一回合贏了 → 再出一樣的；其他 → 熱血 K、鬼魅 J。
- 提早亮架勢：凍結後 `clashTellDelaySec`（0.06 秒）就按，寫進 `clashTell`，玩家看得到、來得及反應。
- `clashTendencyChance`（0.8）照傾向；其他時候出「剋專家」那招（專家看到傾向會出剋它的招 → AI 再剋回去），不是亂出。鬼魅改成先亮傾向、`phantomFeintAtSec`（0.14 秒，在 0.20 秒假動作期限內）再換（機率 `phantomFeintChance` 0.5）。

### 4.8 臨界擊潰／無限沙盒（C7）
- **製作人決定**：「對戰」＝臨界擊潰，終結後 3 秒雙方歸位、damageLevel 歸零，直接開下一局，畫面角落記勝場；「練習場」＝無限沙盒（永遠不倒）
- `damageLevel` 0～1 輸出給視覺端（沿用內部受創累積，不畫血條）；到 1 進臨界，臨界中吃滿蓄（≥ 0.8）、灌籃、拼拳決勝 → 終結貫穿（`FINISHER_TRIGGER`），其他攻擊不會打倒
- 「吃」＝打中：被擋下不算。滿蓄跟 C3 的 HEAVY 衝擊波同一個門檻（`chargeAndShockwave.shockwaveHeavyThreshold`），近身或衝擊波打中都算
- 終結種類：滿蓄 `CRITICAL_CHARGE`、灌籃 `CRITICAL_DUNK`、拼拳決勝 `CRITICAL_CLASH`（對手沒在臨界時照舊是 `CLASH_DECISIVE`，不會 KO）

### 4.9 CharacterRenderState＋渲染插槽（C8）
`src/character/render-state.js`（全域 `RenderState`）；`fighter.renderState()` 每次呼叫算一份、凍結後交出去。數值：`trackA.render`。
- **animState**：照主狀態機（`sm.state`）對到 31 個動畫狀態，31 個都走得到。特別的幾個：
  - `Jump`／`WallJump` → `JUMP_RISE`，`AirFall` → `JUMP_FALL`
  - `KO`：倒在地上 → `KNOCKDOWN`，還在飛 → `LAUNCH_FLY`（KO 沒有自己的動畫狀態）
  - `ClashFreeze`：滑行中的勝負姿勢 → `CLASH_WIN_PUSH`／`CLASH_LOSE_STAGGER`；選了招 → `CLASH_TELL_*`（假動作改招會跟著換）；還沒選 → `CLASH_IDLE`
  - `ClashRecoil`（互相彈開、同時互抓）→ `CLASH_LOSE_STAGGER`（雙方都是被彈開的那個）
- **stateTime**＝主狀態的時間；**stateNormalized**（0～1）：
  - 有終點的狀態：已過 ÷（已過＋剩下），例如硬直、衝刺、閃避、攜帶（持有者跟被抓者同一個進度）
  - 招式：招式時間 ÷ 全長；蓄力：蓄力等級；跑步：步伐循環相位；起跳：離頂點多近；下落：落速 ÷ 最大落速
  - 一直維持的狀態（待機、架盾、滑牆）：進狀態後 `holdRampSec`（0.25 秒）內 0 → 1
- **chargeLevel**：蓄力中＝蓄力等級；出招中＝這招的蓄力等級；其他 0。**damageLevel**＝C7 的受創累積；**battleMomentum**＝隱藏戰勢。
- **頓幀**：
  - `isHitstop`＝現在在頓幀。
  - `hitstopTier` 照這次頓幀分層：命中用 `Weight.hitstopTier`（輕 LIGHT、重 HEAVY、蓄力 CHARGE_MID／CHARGE_FULL、終結 FINISHER）；其他來源照秒數換算 3／8／12／16／20 幀；沒在頓幀＝NONE。
  - `hitstopJitter`＝抖動振幅（px，`hitstopJitterPx` 依層 1.5／3／4.5／6／9），被打的人全量、另一方 × 0.5；方向、亂數由畫面決定。
- **squashX／squashY**（面積守恆，X＝1／Y）：起跳、下落照垂直速度拉長（最多 `stretchMax` 0.18）；落地 `landSquashSec`（0.12 秒）內照落地速度壓扁（最多 `landSquashMax` 0.22）；空中出招、被打飛不拉。
- **aimAngle**：世界座標角度（atan2，Y 向下）：出招用招式記下的方向，平常用正在按的方向，沒按＝面向。
- **clashRound／clashAdvantage／clashTell**：`clashManager.renderInfo`（C5）。
- **渲染插槽**（renderer 只加掛勾）：
  - 角色：每個角色呼叫 `fn(ctx, renderState, view)`；`ctx` 已經是世界座標（跟骨架角色同一層），`view`＝`{ x0, y0, scale, time, fighter }`。回傳 `true`＝畫好了、不畫骨架；回傳 `false` 或沒註冊＝畫骨架（佔位）。
  - 特效：每張圖在世界特效之後呼叫一次 `fn(ctx, view)`（`fighter`＝null）。註冊了特效插槽，臨界終結的佔位字「終結！！」就不畫（C7）。
  - 插槽丟錯：記一次錯誤、把它拔掉改回佔位，畫面不會當掉；同一張圖後面的角色直接畫骨架，不會再叫壞掉的插槽。
  - 衝擊定格（`drawImpact`）的黑白剪影還是用骨架畫，沒有走插槽。

## 5. 施工順序

| 步驟 | 內容 | 驗收 | 狀態 |
|---|---|---|---|
| C0 | 計畫書、`V44` 契約、v44 主調校檔、Track A 改讀 v44、頓幀分層 3／8／12／16／20、預設場景橋接 `GridWorldBridge` | 契約單元測試、既有測試全過（頓幀數字照新分層改） | ✅ vitest 388、灰盒 82、smoke、Track B 14 |
| C1 | 立體機動 | 單元＋灰盒（土狼、緩衝、短跳／長跳、八方向衝刺取消、閃避寬容） | ✅ vitest 407、灰盒 99、smoke、Track B 14 |
| C2 | 升空上勾 | 灰盒（升空高度、頂點滯空、空中抬升一次） | ✅ vitest 417、灰盒 107、smoke 79、Track B 14 |
| C3 | 蓄力衝擊波 | 單元＋灰盒（門檻、方向、貫穿、事件） | ✅ vitest 434、灰盒 116、smoke 79、Track B 14 |
| C4 | E 抓投擴充 | 灰盒（八方向、灌籃、高拋、超時爆氣、橋接） | ✅ vitest 446、灰盒 126、smoke 79、Track B 14 |
| C5 | RPS 拼拳 | 單元（克制表、假動作、拉鋸、三回合）＋灰盒（同步進出、決勝終結） | ✅ vitest 449、灰盒 131、smoke 79、Track B 14 |
| C6 | AI 三模式 | 單元（傾向、優先順序、偏離、假動作統計）＋灰盒（模式切換、真拼拳、丟石頭、下砸、立牆、破防抓人） | ✅ vitest 462、灰盒 141、smoke 79、Track B 14 |
| C7 | 臨界擊潰／無限沙盒、拿掉血條集氣條 | 單元（damageLevel、進臨界、三種終結、沙盒）＋灰盒（臨界不倒、擋下不算、終結、3 秒下一局、勝場） | ✅ vitest 475、灰盒 149、smoke 79、Track B 14 |
| C8 | 收尾：RenderState 全欄位、渲染插槽接線、全套測試、文件 | 單元（31 個動畫狀態、21 個欄位驗證、頓幀層、壓扁拉伸、進度）＋灰盒（AI 互打每步驗證、真命中頓幀層、跳躍、蓄力、拼拳、攜帶、插槽） | ✅ vitest 491、灰盒 160、smoke 79、Track B 14 |

### C8 做了什麼

- 新檔 `src/character/render-state.js`（全域 `RenderState`，`index.html` 在 `fighter.js` 後面載入），對照與欄位算法見 4.9。`Fighter.renderState()` 回傳凍結的 21 個欄位。
- 為了算欄位，Track A 多記三個值（都不影響手感）：
  - `Fighter.landAt`／`landSp`：落地時間與速度（壓扁用）
  - `Fighter.grabAt`：抓到人的時間（攜帶進度用）
  - `g.hitstop(t, tier, target)`：多記這次頓幀是哪一層、打到誰。停多久跟以前一樣（取較長的那個）；`Combat.applyHit` 把 `Weight.hitstopTier` 跟被打的人傳進去。
- 渲染插槽接線（renderer 只加掛勾，見 4.9）。灰盒抓到一個 bug：插槽在第一個角色丟錯被拔掉後，同一張圖的第二個角色還是叫了舊的插槽（迴圈前先存了一份）。改成每個角色重新讀一次。
- 數值：`trackA.render`（`holdRampSec`、`hitstopJitterPx`、`hitstopJitterOtherScale`、`stretchMax`、`stretchSpeed`、`landSquashMax`、`landSquashSpeed`、`landSquashSec`），有驗證，缺了不開打。
- smoke 偶發的滑鼠題（「Real right mouse press starts charge」）：
  - 這次沒重現：單獨重跑 25 次；全套 smoke 跑 2 次（一次新開瀏覽器、一次沿用同一個瀏覽器多開分頁），都全過。
  - 斷言沒改。失敗時改成把當下狀態（分頁在不在前景、有沒有焦點、模式、角色狀態）一起印出來，下次再閃就知道原因。
- 驗證：
  - vitest 491（新增 16）
  - 灰盒 160（新增 11）：AI 互打 25 秒共 6000 筆渲染狀態全部過合約驗證（看到 19 種動畫狀態）；輕拳 LIGHT、重擊 HEAVY、臨界終結 FINISHER；跳躍拉長 → 落地壓扁 → 回 1；蓄力；瞄準；拼拳架勢與勝負姿勢；攜帶；插槽三種情況
  - Track B 14；smoke 79（跑 2 次都全過）
- **待製作人實測**：抖動、壓扁拉伸的幅度要等 GPT 的作畫角色接上插槽才看得到（骨架佔位不吃這些欄位）。

### C7 做了什麼

- 新檔 `src/combat/critical.js`（全域 `Critical`，`index.html` 在 `combat.js` 後面載入），規則見 4.8。「臨界」不另外存旗標，由「hp ≤ 0、還沒倒、規則是臨界擊潰」推出來，切換規則不會留下對不上的狀態。
- 比賽規則 `g.matchMode`：`newMatch` 時練習場＝`SANDBOX`、其他（對戰／觀戰／標題背景）＝`CRITICAL`；Debug 面板新增「比賽規則」下拉，可以即時切換。
- 扣血一律走 `Critical.damage`：
  - 命中（`Combat.applyHit`）、撞牆（`Fighter.impactDamage`）打到 0 都不會直接倒。臨界擊潰下進臨界，頭上冒「臨界」並顯示橫幅「臨界！」（佔位，之後 GPT 依 `damageLevel` 畫戰損）；無限沙盒 hp 停在 0。
  - 擋招削血原本是 `max(1, hp − 削血)`，臨界的人（hp 0）擋一下會被補回 1、臨界就沒了。改成保底不超過當下的血量：擋招不會削進臨界，也不會回血。灰盒「滿蓄被擋下」抓到的。
- 終結：`Combat.applyHit` 在「沒被擋下」之後問 `Critical.finisher`：
  - 是終結就套貫穿：擊退 × `finisherKbScale 1.8`、穿透至少 `finisherMinTier 4`、`finisher` 旗標＝20 幀，然後 KO。穿透等級跟著更新到這次的 `IMPACT_EVENT.penetration`。
  - 滿蓄、灌籃的 `FINISHER_TRIGGER` 由 `Critical.trigger` 送；拼拳決勝照舊由 `ClashManager` 送，只是輸的人在臨界時 kind 換成 `CRITICAL_CLASH`。一次終結只有一個事件。
  - 命中資料多帶 `level`（招式蓄力等級），近身跟衝擊波都看得到。
- 下一局：KO 後（真實時間）`nextRoundSec` 3 秒 → `g.nextRound()`。
  - 贏的記一勝，雙方歸位（同開場位置）、hp 回滿（`damageLevel` 0）、戰勢歸零；拼拳、衝擊波、AI、輸入清掉，手上的殘骸放下。
  - 地形不重生（城市照原本的速度長回來），然後跑開場 intro（1.25 秒）再開打。
  - 不再進結算畫面；標題畫面背景照舊換一場新的。
- 畫面（renderer 只動這塊）：拿掉血條和面板上的集氣條（連沒用到的 `bar` 小工具）。空出來的位置放勝場（臨界擊潰）或「無限沙盒」字樣，進臨界時閃「臨界」。頭上的蓄力圈不是「條」，先留著（待製作人決定）。
- `Fighter.damageLevel`（getter）給 C8 的 `CharacterRenderState` 用；渲染插槽接線跟 `renderState()` 一起移到 C8。
- 數值：`trackA.critical`（`finisherKbScale 1.8`、`finisherMinTier 4`、`nextRoundSec 3`）。
- 改到的既有測試（規格明確改掉的行為）：灰盒「持有者 KO 時一併放手」原本把血設 1 再打一下就 KO。現在 hp 歸零只會進臨界，改成臨界擊潰規則下 hp 0、吃滿蓄終結 KO（斷言不變），KO 完重開練習場，免得 3 秒後自動下一局打斷後面的攜帶計時。
- 說明：README、遊戲內操作說明各加一行「臨界」。
- 驗證：vitest 475；灰盒 149（連 3 次全過）；Track B 14；smoke 79，跑 3 次失敗 1 次，掛的是 C5 就記下的偶發題「Real right mouse press starts charge」（真滑鼠事件跟畫面迴圈搶時序），另外 2 次全過。C8 收尾時處理。
- **待製作人實測**：
  - 滿蓄要按住 K 約 3.4 秒（蓄力曲線只會逼近上限，0.8 要 4 × 0.85 秒；C3 已列）。臨界終結靠它的話，實戰中很難按滿，灌籃和拼拳決勝會是主要的終結手段。
  - 頭上的蓄力圈（帶數字）要不要也拿掉。
  - 3 秒下一局之後還有 1.25 秒開場 intro，總共約 4.3 秒才能再動，要不要縮短。

### C6 做了什麼

- 新檔 `src/ai/ai-modes.js`（全域 `AIModes`，`index.html` 在 `clash-manager.js` 後面載入）。`src/character/ai.js` 只加三個接點：凍結中交給 `AIModes.clashStep`、木樁在受身段之後直接停、每次思考先問 `AIModes.think`（模式沒處理的情況照原本的 AI 行為）。AI 看到的對手資訊多了「正在出哪一招」（還是延遲後的畫面資訊）。
- Debug 面板新增「AI 模式」下拉（熱血對轟／立體鬼魅／木樁沙盒，預設熱血），切換即時生效並重置 AI；值放在 `g.dbg.aiMode`。
- 拼拳：規則見 4.7。灰盒用真按鍵打給 AI 看：
  - 熱血高蓄力進場，0.06 秒就亮剛拳；玩家出化勁贏下第 1 回合 → AI 落後改出化勁；玩家出破勢剋它 → +2 決勝。
  - 鬼魅先亮剛拳、0.14 秒換破勢；玩家照第一眼出化勁就被騙。
  - 木樁不選招，玩家有選就在交鋒窗結束時贏。
- 熱血對轟：
  - 對手出重擊起手（距離 190 以內）→ K 短按迎上去。
  - 距離 80～220 → 機率 `brawlerHeavyChance` 自己先蓄力 `brawlerChargeSec`，逼對手拼拳。
  - 對手在蓄力：手上有東西就朝他丟；距離超過 `brawlerThrowMinGapPx` 而且附近有殘骸 → 先撿（走場景橋接）；不然衝上去打斷。丟之前會估拋物線：水平丟飛到對手那裡會掉到腳下（街道有高低差）就按住 W 斜上 45 度；丟完先看石頭飛，不衝到石頭前面。出手速度跟 fighter 共用 `Fighter.throwSpeed(d)`（從 `updateObject` 抽出來，行為不變）。灰盒：玩家在 320 px 外蓄力 → AI 撿石頭、斜拋砸中、蓄力被打斷。
- 立體鬼魅：
  - 距離 120～340 → 起跳＋二段跳，飄到對手頭上 60 px 內按 S＋K 下砸（meteor）。
  - 距離 70 內 → 面向對手按 Q，在對手背後立牆，叫完馬上站定（一直往前走會把對手擠進牆的格子，牆就長不出來），等牆變實心（`C.CITY.SUMMON_WAIT` 0.35 秒）才揮 K 把人打進牆。`phantomWallGapPx` 從 95 改成 70：牆 3 格、對齊格線，牆的內緣離自己最近 86 px，對手半身 14 px → 72 以內才保證牆不會蓋到人。
  - 對手在防禦而且貼身 → E 抓（破防），攜帶中往最近的牆 Shift 拖行（刷牆）。
- 數值：`trackA.ai`（13 個，缺任何一個開機就報錯）。
- 灰盒穩定性：C5 拼拳段跟 C6 的真拼拳每個情境改成先 `GB.arena()` 重開練習場。原本同一頁連續打好幾場，上一場的決勝終結（擊退上萬）會把 3000 附近的地形轟掉，破壞有亂數，這次連跑時好幾次兩人掉進坑裡、碰不到，拼拳沒進場。斷言一個都沒改，改完連跑 3 次全過。
- **待製作人實測**：
  - 傾向讀不讀得懂、0.06 秒亮架勢會不會太好猜、鬼魅 0.14 秒換招騙不騙得到人。
  - 熱血丟石頭的頻率；鬼魅立牆＋K 的節奏（叫牆到揮拳約 0.4 秒）。

### C5 做了什麼

- `src/core/clash-manager.js` 整個換成 RPS 拉鋸（觸發條件不變：重擊／蓄力／衝刺攻擊同一步對碰、雙方力量和 ≥ 7）。進場、心跳、防單邊凍結的機制沿用 V4.3。
  - 每回合交鋒窗 `clashRps.roundWindowsSec`（0.45 → 0.40 → 0.35 秒，動作時鐘；頓幀中不走）。灰盒：沒人輸入時三回合實際量到 0.45／0.40／0.35，總共 1.2 秒。
  - K＝POWER、J＝SPEED、L＝COUNTER（方向不影響）。選了立刻寫進 `clashTell`；回合開始 `feintAllowWindowSec`（0.20 秒）內可以改一次，之後鎖定。還沒選的人到交鋒窗結束前都還能選——所以「先亮架勢的人可以假動作、最後才出的人可以看架勢反應」，而交鋒窗一回合比一回合短，越後面越難看完再反應。
  - 結算時機：雙方都選了而且過了 0.20 秒（沒人還能改）就當下結算，不然等交鋒窗結束。沒選＝輸給有選的；都沒選＝平手。
  - 平手：送 `CLASH_SHOCKWAVE`（雙方進場招式的擊退總和），拉鋸值不變，直接下一回合；現有的大對碰演出（`g.clashFX`，含周圍地形破壞）每次平手照放。第 3 回合還是平手＝雙方 ClashRecoil 結束（沒有終結）。
  - 單回合勝：拉鋸 ±1、重擊層頓幀 8 幀；輸的往後滑 `roundKnockVx 520`、贏的往前逼近 `roundAdvanceVx 400`（凍結中以 `roundSlideDecel 2400` 減速）。灰盒量到輸的退 59 px、贏的進 35 px，間距 62 → 85。雙方留在 ClashFreeze，無縫進下一回合。
  - 決勝（拉鋸到 ±2，或第 3 回合有人贏）：雙方同一步離開凍結，贏的用自己進場那一招打出終結——擊退 × `finisherKbScale 1.8`、穿透至少 `finisherMinTier 4`、`finisher` 旗標（20 幀頓幀，C0 已接好）、不能擋——並送 `FINISHER_TRIGGER`（`kind: CLASH_DECISIVE`）。灰盒：頓幀 20 幀、`IMPACT_EVENT.hitstopFrames` 20、穿透 4、被打的人以 5165 px/s 飛出去。
- 給畫面：`clashManager.renderInfo(fighter)` → `clashRound`（1～3，沒在拼拳＝0）、`clashAdvantage`（自己的拉鋸值，雙方相反）、`clashTell`、`pose`（回合勝負後滑行中＝`WIN_PUSH`／`LOSE_STAGGER`）；C8 接進 `CharacterRenderState`。GPT 註冊特效插槽之前，架勢用頭上的佔位字（剛／破／化，紅／黃／藍）顯示，回合結果顯示「壓制／扳回／決勝！！」。
- 照規格拿掉 V4.3 的「Space／Shift 往上脫離」和「方向＋L 繞背」（L 一律是 COUNTER）。`trackA.clash` 拿掉 `freezeDurationSec`、`winRatio`、`launchVy`、`circleOffsetPx`、`circleInvulnSec`、`circleDashSec`、`fallbackDodgeVx`，新增 `roundKnockVx`、`roundAdvanceVx`、`roundSlideDecel`、`finisherKbScale`、`finisherMinTier`（`recoilPushVx` 保留給第 3 回合平手）。
- 改到的既有斷言（規格明確改掉的行為）：
  - vitest `break-v43-clash.test.mjs`：同步進出、防單邊凍結的斷言不變；「K 比力量／只有一方按 K／Space 脫離／方向＋L 繞背」那幾題換成 RPS 的克制表、平手、只有一方選、提早結算、假動作、拿掉脫離繞背，另外新增決勝三題。
  - 灰盒拼拳段：同上，脫離／繞背改成「Space、Shift 不離開凍結；方向＋L＝COUNTER」。
  - smoke「Space exits clash upward before resolution」改成「RPS clash: Space no longer escapes, K shows the POWER stance」。
- 操作說明：README 跟遊戲內說明各加一行拼拳（觸控：長按攻＝剛拳、點攻＝破勢、防＝化勁）。
- **待製作人實測**：
  - 觸控的剛拳要按住 0.14 秒才算（長按門檻），會吃掉一部分 0.20 秒的假動作時間。
  - AI 在拼拳裡還不會選（C6 才加傾向），現在對 AI 拼拳只要隨便選一個就會連贏兩回合決勝。→ C6 已補上。
- 已知偶發：smoke 的「Real right mouse press starts charge」／「Real right mouse release starts heavy attack」今天大約 10 次裡失敗 2 次（各 1 次），其他次都過；這兩題用真的滑鼠事件，遊戲本身的畫面迴圈同時在跑（診斷版量到按下、放開都已經先被畫面迴圈處理掉），所以跟機器忙不忙有關。斷言沒改，C8 收尾前再追一次。

### C4 做了什麼

- 攜帶中放開的方向決定投法（`Grab.throwKind`，`src/combat/grab.js`）；力道照第一版（1400＋戰勢 × 13＋持有者速度 × 0.3），K 的零距離爆轟照舊（1800 起跳、重擊層頓幀）：
  - **方向＋E 猛擲**：左右、四個斜角、沒按方向（＝面向）。斜角是 45 度（實測 990／990）。
  - **W＋E 高拋**：對手直直往上 `tossRisePx 352`（用擊飛的步進反推起飛速度，實測升到 352），往前飄 `tossVx 40`。持有者進 ThrowRelease，可以直接按住 K 蓄力。
  - **全壘打**：`tossWindowSec 2` 秒內，持有者的 K（短按、蓄力都算）打中**還在空中**的對手 → 擊退 × `homeRunKbScale 1.6`、固定往前上 `homeRunAngleDeg 32` 度、穿透至少 `homeRunMinTier 3`。一次性（打到一次就清掉標記）。灰盒：高拋後 0.83 秒放開 K，命中時對手在空中，飛出去的角度量到 32.0 度、擊退 2079 → 3326。
  - **S＋E 灌籃**：往正下方砸，力道 × `dunkKbScale 1.3`，持有者離地越高越重——跟俯衝重砸同一套（`trackA.dive`：參考高度 480 px、最多 +80%）。灰盒：離地 300 px 的灌籃是地上的 1.5 倍（1820 → 2730）。命中資料帶 `dunk: true`，給 C7 判斷終結。
- **攜帶超時＝爆氣彈開**（`Grab.burst`）：時間到（一般 1.2 秒、破防 1.5 秒）不再無聲放手——先照鐵律 2 放到安全位置，再把對手往前彈 `burstVx 520／burstVy −260`、持有者往後退 `burstRecoilVx 360` 並進 ClashRecoil。錨點那頭是牆時照放人的方向（背離牆）彈。灰盒：雙方 30 步後拉開 43 → 159 px，雙方引用乾淨。
- **殘骸走場景橋接**：E 撿殘骸改問 `queryNearestDebris`、撿起用 `pickupDebris`、丟出用 `spawnThrownDebris`。殘骸卡在牆裡時橋接拒絕丟出＝留在手上（不後座、不出聲）。
- 順手修的：爆氣方向原本用 `sgn()`，但 `sgn(0)` 會回 1，對手速度剛好 0 時會一律往右彈；改成速度 0 時照持有者面向。
- 新增調校值（都在 `trackA.grab`）：`tossRisePx`、`tossVx`、`tossWindowSec`、`homeRunKbScale`、`homeRunAngleDeg`、`homeRunMinTier`、`dunkKbScale`、`burstVx`、`burstVy`、`burstRecoilVx`。
- **待製作人實測**：全壘打的出手時機。被高拋的人從 352 px 掉回打擊區（重擊判定在胸口高度）只有最後約 8 步在空中，加上重擊判定 11 步，**放開 K 的窗口大約 0.16 秒（高拋後 0.80～0.95 秒）**。窗口是「掉回打擊區那幾步」決定的，`tossWindowSec`（2 秒）比整段滯空（約 1 秒）長，不是瓶頸；要放寬得新增「高拋頂點滯空／下墜變慢」的調校值（製作人點頭再做）。對手在高拋後約 0.63 秒就脫離擊飛、可以空中閃避，所以全壘打躲得掉。
- 測試：`test/break-v44-grab.test.mjs`（12 題：投法、高拋、全壘打條件、灌籃高度加成、爆氣方向）；灰盒 C4 段 10 題（實際八方向、灌籃高低比、高拋→全壘打、太早放 K 揮空、超時爆氣、殘骸橋接與卡牆）。

### C3 做了什麼

- 新增 `src/combat/shockwave.js`（全域 `Shockwave`、`ShockwaveSystem`；`BTL.shockwaves`）。數值在 `trackA.shockwave`：
  - MEDIUM：速度 1500 px/s、半徑 26、射程 520、能量 `impact.baseForce` × 0.55、傷害 × 0.55、擊退 × 0.6、破壞力用出手者的戰勢
  - HEAVY：速度 2100 px/s、半徑 34、射程 1100、能量 × 1.4、傷害 × 0.8、擊退 × 1.0、破壞力至少戰勢 3（跟滿蓄打飛人的穿透一樣，混凝土打得穿）、最多穿 6 道牆
  - 共用：從胸口往前 40 px 出、每 16 px 檢查一次（一格的寬度，不會跨過薄牆或人）、打人往上抬 0.22、蓄超過門檻的部分加能量（`chargeBonus 1`）、撞牆框 0.75 倍半徑（不會擦到地板）、穿過牆再打人力道照剩下能量打折（最少 0.35）
- 出手時機：招式**判定開始那一步**才出（前搖跟第一版一樣，灰盒量到放開到出波 11 步＝前搖 10 步＋放開那一步）。近身拳照打，波跟拳共用「已命中」名單，不會一下打兩次。
- 方向：放開當下的 W/A/S/D 八方向；地面上往下不算（地面 S+K＝貼地往前推的震波）；AI 或直接出招沒給方向時照招式（W+K 上、空中 S+K 下、其他面向）。
- 撞人：可以擋（灰盒量到精準格擋）、不能彈反（不是近身）、出手者不會被擋退。MEDIUM 撞到人就散，HEAVY 繼續飛。
- 撞牆只問場景橋接：MEDIUM 停在第一道牆（戰勢 0 打混凝土只打裂 3 格）；HEAVY 打穿召喚牆繼續飛（實測能量 4410 → 穿兩道牆後剩 1946）。每撞進一道牆送一次 `IMPACT_EVENT`（不附 `entityId`）。
- 給 Track B：`SHOCKWAVE_SPAWN`（`chargeLevel` 是「幾成」、`pierceBlocks` 是只算 `wallKineticDecay` 的估計值）；即時位置在 `BTL.shockwaves.list`（`alive`、`end`＝`HIT`／`WALL`／`RANGE`，散掉那一步還留著）。Track B 還沒註冊 `V44.registerVfxRenderer` 之前，用現有 `g.fx` 畫一圈圈的佔位。
- 順手修的：
  - C0 的橋接 `resolveWallCollision` 把 `world.impactCells` 回傳的 `absorb` 當成比例，其實是能量（混凝土 150），導致穿一次就剩 7%。改成跟 `ImpactEvent.terrain` 一樣直接扣；C0 單元測試的假世界改回傳真的單位。
  - C1 的閃避方向寬容：系統取消（觸控被系統收回、指標取消、失焦）不算「剛放開方向」。smoke「觸控按防禦＝格擋」抓到的：搖桿被取消 33 ms 後按防禦會變成閃避。
- **待製作人確認**：HEAVY 要蓄 3.4 秒會不會太久？要快就調 `trackA.charge.chargeTimeSec`（兩段門檻一起等比例變快），但戰勢高時蓄力場挖地板也會跟著變快（見 4.4）。

### C2 做了什麼

- 新增 `src/combat/up-attack.js`（全域 `UpAttack`），數值在 `mobility.upAttack*` 與 `trackA.upAttack`（`lightForwardVx 220`、`heavyChargeLiftBonus 0.4`、`airLifts 1`、`apexHangGravityScale 0.5`、`minCarryRisePx 8`）。
- 招式前搖／判定／收招完全沒動（跟第一版一樣，灰盒有驗）；只在判定開始那一步給起跳速度。起跳速度用遊戲同一套步進反推（不是 √(2gh)），實測 W+J 119 px、W+K 220 px、滿蓄 308 px，跟目標一模一樣。
- 命中：對手的起飛速度用「擊飛」的步進（前 0.35 秒半重力＋上升阻力）反推，頂點跟出手者同高（實測差 0 px），水平速度跟出手者一樣。
- 空中出手要有空中抬升次數（1 次，落地重置）；用完照樣出招，只是不升。
- 連帶修正：升空上勾把雙方一起帶上去後，貼身按 Shift 追擊會用 32% 追擊速度衝過頭揮空（smoke「Shift follows the actual launcher」抓到的）。改成**起手就貼身的追擊＝鎖定，結束時跟對手同速**；遠距離追擊照舊。
- **待製作人確認**：W+K 的「隨蓄力加成」我做成短按 2.5 倍身高、滿蓄 3.5 倍（`heavyChargeLiftBonus 0.4`）；W+K 命中也讓對手同高（規格只對 W+J 寫了同高）。

### C1 做了什麼

- 新增 `src/character/mobility.js`（全域 `Mobility`）：可變跳高、空中加速／煞車、滑牆、蹬牆跳、DashOmni 八方向向量、衝刺取消（跳／反向一次）、衝刺收尾。數值在 `trackA.mobility`（`jumpCutScale 0.45`、`airAccel 5600`、`airBrake 11200`、`airDrag 500`、`dashCancelMinSec 0.035`、`dodgeDirGraceFrames 3`、`wallSlideMaxFall 260`、`wallJumpVx 660`、`wallJumpLockSec 0.14`、`wallProbePx 22`），製作人實測後可以直接改檔。
- `input.js`：跳躍緩衝 100 ms（其他指令照 135 ms）；方向鍵放開時間，按 L 時帶上 50 ms 內剛放開的方向。
- 土狼時間改讀 `mobility.coyoteTimeMs`；起跳預備中土狼時間暫停（以前蹲到一半土狼時間過了會跳不起來）。
- AI 按跳＝按住 0.5 秒（跳滿，跟改版前一樣）；C6 的立體鬼魅再用 `shortHop` 做短跳。
- 拖行（抓人＋Shift）只走水平。
- 實測：跳滿 192 px（理論 196）、點一下 38 px、按 150 ms 109 px；空中斜衝 45° 速度 1610；衝刺跳起跳水平速度 1648（大於奔跑 896）。

### C0 做了什麼

- `src/core/v44-master-contract.js`（全域 `V44`）：31 個動畫狀態、21 欄 `CharacterRenderState`、`SHOCKWAVE_SPAWN`／`FINISHER_TRIGGER`、RPS 勝負表 `clashOutcome`、場景橋接 7 個方法、渲染插槽、V4.4 主狀態表、主調校檔驗證。
- `src/combat/world-bridge.js`：`GridWorldBridge`，用現有格子世界與殘骸系統的公開方法實作 7 個橋接方法（不改 `src/world/`）；`BTL.worldBridge` 預設用它，Track B 好了呼叫 `BTL.setWorldBridge(bridge)` 換掉（缺方法不換）。
- Track A 全部改讀 `config/v44-master-tuning.json`（V4.3 檔留給 Track B 的 `src/world/events.js`，等 GPT 搬）。
- 規格改掉的斷言：`Dash` → `DashOmni`、頓幀分層改 3／8／12／16（上限 20 留給終結）、調校路徑 `chargeAndGrab` → `grabAndEmbed`、`tapMaxSec` → `chargeHoldThresholdSec`（數值都一樣）。

## 6. 測試原則

不刪既有測試、不放寬斷言、沒跑的不能說通過。規格明確改掉的行為（拼拳規則、`Dash` 改名、頓幀分層數字）才改對應斷言，並在 commit 說明寫清楚。手感由製作人實測，模擬不能取代真機。

## 7. 製作人已決定（2026-12-07）

1. 名單外檔案：接線最小改；renderer.js 只拿掉血條和集氣條，加渲染插槽掛勾。
2. 對戰＝臨界擊潰，終結後 3 秒自動下一局（角落記勝場）；練習場＝無限沙盒。
3. 滿蓄頓幀 16，20 幀只給終結。
