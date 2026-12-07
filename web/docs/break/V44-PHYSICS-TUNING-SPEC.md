# V4.4 物理參數表（製作人 2026-12-07 提供，原文重點照錄）

> 基準：60 FPS、角色身高 100 px（60 px = 1 m）、建築區塊 180 × 120 px、質量 1.0。碰撞強度一律用撞擊法線速度 v_n（px/s）判定。
> **製作人決定**：跟 V4.4 定稿衝突的項目以這份為準；**世界比例保留現行（角色 88 px、16 px 格子），px 類數值 × 0.88 換算**；先做彈射物理，D3 物理拼拳排在後面。
> 實作對照與換算見 `V44-PHYSICS-TUNING-IMPL.md`。

## 1. 空間移動、擊飛與 Ricochet
| 參數 | 值 | 單位 | 意圖 |
|---|---|---|---|
| gravity | 2400 | px/s² | 跳躍初速 930 時滯空約 0.77 s、跳高約 1.8 倍身高 |
| airDragNormal | 0.02 | 每幀 | 自由移動幾乎無阻力 |
| airDragKnockback | 0.008 | 每幀 | 遠距離擊飛動能維持夠久 |
| kbLight | 450 | px/s | 拉開半身位並硬直 |
| kbUppercut | (220, -1150) | px/s | 約 275 px 高 |
| kbHeavyBase | 950 | px/s | 點按 K 就能撞牆並觸發第一次 Ricochet |
| kbSlamBase | (180, 1450) | px/s | 撞地後彈起落在玩家面前 |
| restitutionWall（水泥） | 0.65 | | 35% 吃進建築 |
| restitutionSteel | 0.78 | | 固定彈射牆 |
| restitutionGround | 0.72 | | 1450 撞地反彈約 1044、彈起 227 px |
| ricochetDecay | 0.78 | 每次反彈 | 第 3 次反彈後轉翻滾滑行 |
| wallBounceLift | -260 | px/s | 水平撞牆反彈補向上初速 |
| maxBounceSpeed | 900 | px/s | 反彈速度上限 |
| minBounceSpeed | 380 | px/s | （JSON）低於此不再彈 |
| maxGlobalSpeed | 3000 | px/s | 任何情況硬上限 |
| ccdThreshold | 800 | px/s | 以上改射線步進（子步 16 px） |
| techUnlockSpeed | 650 | px/s | 降到此值以下（或彈射達 2 次）才可受身 |

## 2. 蓄力連續曲線
T_max = 2.4 s，u = clamp(t / T_max, 0, 1)
- 擊飛倍率 M_kb(u) = 1 + 1.8 · u^1.65（滿蓄 2.8×）
- 結構破壞倍率 M_dmg(u) = 1 + 3.5 · u^2.2（滿蓄 4.5×）
- 25／50／75／100% 四個節點加拳頭閃光＋低頻頓點音效

| t | u | 擊飛 | 破壞（基礎 40） | 演出 |
|---|---|---|---|---|
| 0 | 0 | 1.00× / 950 | 1.00× / 40 | 撞牆彈射＋局部凹陷 |
| 0.6 | 25% | 1.18× / 1121 | 1.17× / 47 | 壓低重心、揚塵、拳頭微閃 |
| 1.2 | 50% | 1.57× / 1495 | 1.76× / 70 | 地面開裂、碎石震動、低頻嗡鳴 |
| 1.8 | 75% | 2.12× / 2014 | 2.86× / 114 | 突破貫穿門檻、碎石浮空、氣場閃電 |
| 2.4 | 100% | 2.80× / 2660 | 4.50× / 180 | OVERDRIVE：一擊連穿 2～3 棟 |

## 3. 建築耐久與貫穿（Track B）
區塊 300 HP；表面門檻 500 px/s 以下不扣血。
| 狀態 | 耐久 | 反彈修正 | 貫穿門檻修正 |
|---|---|---|---|
| 完整 | 256～300 | 1.00× | 1.00×（1850） |
| 凹陷 | 181～255 | 0.95× | 0.95×（1758） |
| 龜裂 | 91～180 | 0.85× | 0.80×（1480） |
| 局部破壞 | 1～90 | 0.70× | 0.60×（1110） |
| 崩塌 | 0 | 0（貫穿） | — 化為可拾取殘骸、倒塌衝擊波 |

penetrationSpeedThreshold 1850、penetrationDamageMult 1.8（滿蓄 180 × 1.8 = 324 一拳碎滿血區塊）、penetrationSpeedKeep 0.75。
驗算：滿蓄 2660 → 穿第 1 塊剩 1995 → 穿第 2 塊剩 1496 → 第 3 塊龜裂並彈回。

## 4. 動畫物理與回饋
| 類別 | 參數 | 值 |
|---|---|---|
| 布娃娃 | ragdollSpinFactor | 0.85 deg/(px/s)，每次反彈反轉 |
| 布娃娃 | limbSpringK／limbSpringC | 220／14 |
| 擠壓拉伸 | maxFlightStretch | (1.45, 0.68)，2000 px/s 以上 |
| 擠壓拉伸 | wallImpactSquash | (0.55, 1.40)，90 ms |
| Hitstop | light／heavyBase | 3／5 幀 |
| Hitstop | hitstopCharge | 5～14 幀隨 u 線性；u ≥ 75% 前 2 幀黑白衝擊幀 |
| Hitstop | hitstopImpact（撞牆／撞地） | 2～5 幀，依撞擊速度 |
| Hitstop | hitstopClash | 11 幀＋鏡頭推近 1.12× |
| 鏡頭 | 震幅 輕／重／滿蓄／遠處撞牆 | 4／10／26／14 px，70% 沿攻擊方向，衰減 0.82/幀 |
| 碎片 | debrisSpeedRange | 350～1400 px/s，法線 ±55° |

## 5. 原始 JSON
```json
{
  "meta": { "fps": 60, "characterHeightPx": 100, "baseMass": 1.0 },
  "physics": { "gravity": 2400, "airDragNormal": 0.02, "airDragKnockback": 0.008, "maxGlobalSpeed": 3000, "ccdThreshold": 800 },
  "knockback": { "light": 450, "uppercut": { "x": 220, "y": -1150 }, "heavyBase": 950, "slamBase": { "x": 180, "y": 1450 }, "techUnlockSpeed": 650 },
  "ricochet": { "wallRestitutionConcrete": 0.65, "wallRestitutionSteel": 0.78, "groundRestitution": 0.72, "momentumDecayPerBounce": 0.78, "wallBounceUpwardLift": -260, "maxBounceSpeed": 900, "minBounceSpeed": 380 },
  "charge": { "maxChargeTimeSec": 2.4, "knockbackMaxMultiplier": 2.8, "knockbackExponent": 1.65, "structureDmgBase": 40, "structureDmgMaxMultiplier": 4.5, "structureDmgExponent": 2.2, "cueThresholds": [0.25, 0.5, 0.75, 1.0] },
  "building": { "blockMaxHp": 300, "surfaceDamageSpeedThreshold": 500, "penetrationSpeedThreshold": 1850, "penetrationDamageMult": 1.8, "penetrationSpeedKeep": 0.75, "stages": { "dentRatio": 0.85, "crackRatio": 0.60, "partialCollapseRatio": 0.30 } },
  "animation": { "ragdollSpinFactor": 0.85, "limbSpringK": 220, "limbSpringC": 14, "maxFlightStretch": { "x": 1.45, "y": 0.68 }, "wallImpactSquash": { "x": 0.55, "y": 1.40 }, "wallSquashDurationMs": 90 },
  "feedback": { "hitstopFrames": { "light": 3, "heavyBase": 5, "chargeMax": 14, "wallImpactMin": 2, "wallImpactMax": 5, "clashHeavy": 11 }, "impactFrameChargeRatio": 0.75, "impactFrameDuration": 2, "cameraShakePx": { "light": 4, "heavy": 10, "chargeMax": 26, "remoteWallImpact": 14 }, "cameraShakeDecay": 0.82, "debrisSpeedMin": 350, "debrisSpeedMax": 1400 }
}
```
調參建議：敵人飛太慢 → gravity 跟 heavyBase 一起按比例拉高；牆太快碎 → 拉高 blockMaxHp 或 structureDmgExponent 2.2 → 2.5。
