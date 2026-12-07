# 物理參數表 → 實作對照（Track A 已做／Track B 交接）

> 原表：`V44-PHYSICS-TUNING-SPEC.md`。製作人決定：
> 1. **跟 V4.4 定稿衝突的項目以參數表為準**（D2 的 1.9 秒滿蓄、頓幀 3／6／10／14／20 作廢）。
> 2. **世界比例保留現行**（角色 88 px、城市 16 px 格子、重力 2700）：參數表的 px 類數值 × 0.88（`trackA.ricochet.pxScale`）。
> 3. 先做彈射物理，D3 物理拼拳排後面。

## 1. Track A 已做

| 參數表 | 調校檔（`config/v44-master-tuning.json`） | 換算後 | 程式 |
|---|---|---|---|
| restitutionWall／Steel／Ground | `trackA.ricochet.restitutionConcrete／Steel／Ground` | 0.65／0.78／0.72（係數不換算） | `src/combat/ricochet.js` |
| ricochetDecay | `decayPerBounce` | 0.78，第 n 次反彈 × 0.78^n | 同上 |
| 「第 3 次反彈後轉翻滾滑行」 | `maxBounces` | 3（牆、地合計） | 同上 |
| wallBounceLift | `wallLiftVy` | -260 × 0.88 ＝ -229 | 同上 |
| maxBounceSpeed／minBounceSpeed | 同名 | 792／334 | 同上 |
| maxGlobalSpeed | 同名 | 2640（追擊衝刺 3300 除外，它本來就是短衝） | `Ricochet.capSpeed`，`fighter.physics` |
| techUnlockSpeed＋「彈射 2 次後」 | `techUnlockSpeed`／`techUnlockBounces` | 572／2 | `Ricochet.techAllowed`，`fighter.tryTech`、擊飛中 L |
| airDragKnockback 0.008／幀 | `knockbackAirDragPerFrame` | 每秒 0.482（`C.LAUNCH_DRAG`，原本 0.75） | `Ricochet.apply` |
| ragdollSpinFactor 0.85°/(px/s) | `spinDegPerSpeed` | 0.966（÷ 0.88，轉速感一樣） | 被打飛時設定、每次反彈反向 |
| ccdThreshold／子步 16 px | — | 不用改：`fighter.collide` 本來就每 6 px 一個子步 | — |
| 蓄力 T_max 2.4 s、M_kb、M_dmg | `trackA.charge.maxChargeTimeSec／knockbackMaxMultiplier／knockbackExponent／structureDmgMaxMultiplier／structureDmgExponent` | 2.4／2.8／1.65／4.5／2.2 | `Weight.chargeLevel／kbMult／structMult`；擊飛在 `Combat.moveData`，環境破壞在 `game.envStrike` |
| 25／50／75／100% 提示節點 | `trackA.charge.cueLevels` | — | 角色欄位 `chargeCue／chargeCueAt`（作畫、音效接閃光＋低頻頓點） |
| Hitstop 輕 3／重 5 | `impact.hitstopFrames.light／heavy` | 3／5 | `Weight.hitstopFrames` |
| hitstopCharge 5～14 隨 u 線性 | `trackA.hitstop.chargeMaxFrames` | 14 | 同上 |
| u ≥ 75% 黑白衝擊幀 | `trackA.hitstop.impactFrameLevel` | 0.75 | `Weight.impactFrame(h)`（作畫用） |
| hitstopImpact 撞牆／撞地 2～5 | `trackA.hitstop.wallImpactMin／MaxFrames`＋`ricochet.wallImpactSpeedMin／Max` | 速度 440～1628（500／1850 × 0.88） | `Ricochet.impactHitstop` |
| hitstopClash 11 | `trackA.hitstop.clashFrames` | 11 | 數值已進調校檔，D3 物理拼拳接上 |
| maxFlightStretch (1.45, 0.68) @ 2000 | `trackA.render.stretchMax／stretchSpeed` | 0.45／1760 | `RenderState.squash` |
| wallImpactSquash (0.55, 1.40) 90 ms | `trackA.render.wallSquashX／Y／Sec` | 0.55／1.4／0.09 | 同上 |

**自己做的決定（待實測）**
- **嵌牆**：參數表要「點按 K 撞牆就穩穩 Ricochet」，所以第一下一定彈；彈射鏈打到第 `embedAfterBounces`（2）次以後的撞牆才會嵌牆（之後照舊可 E 拉牆）。
- **俯衝 10 幀、灌籃 14 幀、終結 20 幀**：參數表沒寫，沿用 V4.4 定稿。
- **蓄力場挖地速度**照舊（製作人先前決定）；衝擊波門檻 0.5／0.8 改成看進度 u，所以 MEDIUM 1.2 秒、HEAVY 1.92 秒、滿蓄 2.4 秒。

**沒有照參數表改的（要製作人決定）**
- **重力 2400、跳躍初速 930、各招擊飛初速（450／(220,-1150)／950／(180,1450)）、一般空氣阻力 0.02**：改了會動到「第一版打擊重量」紅線跟現有跳躍手感，先不動；招式擊飛現在是第一版數值 × 蓄力倍率 × 戰勢倍率。要照表改的話說一聲，會一起換算。

## 2. Track B（GPT）交接

| 參數表 | 給 Track B 的值（× 0.88 換算後） | 說明 |
|---|---|---|
| 區塊耐久 300 HP、三門檻 0.85／0.60／0.30 | 原值 | 現在是 16 px 格子＋材質韌性，要換成「區塊耐久＋階段」 |
| 表面損傷門檻 500 px/s | 440 | 以下只噴灰塵、不扣血 |
| 貫穿門檻 1850（各階段 × 1.00／0.95／0.80／0.60） | 1628 | |
| 貫穿破壞 × 1.8、每穿一塊速度 × 0.75 | 原值 | 滿蓄 2660 × 0.88 ＝ 2341 → 穿兩塊後 1317 < 1628，第 3 塊龜裂彈回 |
| 反彈係數依結構階段 × 1.00／0.95／0.85／0.70 | 原值 | Track A 的 `Ricochet.wall` 現在只看材質（水泥／鋼骨）；Track B 回傳階段後乘上去 |
| 結構傷害基準 40 × M_dmg(u) | `Weight.structMult(u)` | Track A 已在 `envStrike` 乘上 |
| 鏡頭震動 4／10／26／14 px、70% 沿攻擊方向、衰減 0.82/幀 | 3.5／8.8／22.9／12.3 | |
| 碎片噴射 350～1400 px/s、法線 ±55° | 308～1232 | |
| 四肢彈簧 K 220、C 14 | 原值 | 作畫角色的布娃娃 |
| 黑白衝擊幀 2 幀 | 讀 `Weight.impactFrame(h)` | |
| 25／50／75／100% 拳頭閃光＋低頻頓點 | 讀 `fighter.chargeCue／chargeCueAt` | |
