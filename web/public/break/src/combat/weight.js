'use strict';
// =====================================================================
// V4.3／V4.4 打擊重量（Track A）：找回第一版（8c7ac05）的重量，數值全部來自 config/v44-master-tuning.json
//   - 受擊硬直：第一版曲線（基礎 0.14 秒、每單位擊退 +0.00034 秒、上限 1.5 秒）
//   - 移動：第一版速度 × mobility.moveSpeedMultiplier（加速度一起放大，到達極速的時間跟第一版一樣）
//   - 起跳預備：第一版 0.05 秒
//   - 頓幀（物理參數表，60fps 幀數；跟 V4.4 定稿衝突處以參數表為準）：
//       3   輕擊（J 類）＝impact.hitstopFrames.light，但不低於招式自己的第一版頓幀（例如踢 4.2）、也不超過 heavy
//       5   短按 K、投擲、heavy 旗標＝impact.hitstopFrames.heavy
//       5～14 蓄力招：隨蓄力進度 u 線性到 trackA.hitstop.chargeMaxFrames；u ≥ impactFrameLevel 0.75 標記黑白衝擊幀（給作畫）
//       10  俯衝重砸（diveFrames）、14 灌籃（dunkFrames）：參數表沒寫，沿用 V4.4 定稿
//       11  拼拳對碰（clashFrames）；2～5 撞牆／撞地（wallImpactMin／MaxFrames，依撞擊速度，ricochet.js）
//       20  終結（finisher 旗標）＝finisherMax
//     反擊 ×1.35（第一版）；終結以外上限 trackA.hitstop.maxFrames 14
//   - 輸入緩衝：玩家用真實時間 mobility.inputBufferMs（input.js）；AI 用等長的模擬步數
//   - 蓄力曲線沿用現行（常數進調校檔）；動能繼承 momentumInheritance 寫進 inheritedSpeed；俯衝重砸依墜落高度加成（trackA.dive）
// 不跑 AI 模擬對戰調數值：手感由製作人實測
// =====================================================================
const Weight = {
  KEYS: {
    hitstun: ['baseSec', 'perKnockbackSec', 'maxSec'],
    hitstop: ['chargeMaxFrames', 'diveFrames', 'dunkFrames', 'clashFrames', 'wallImpactMinFrames', 'wallImpactMaxFrames', 'impactFrameLevel', 'counterMultiplier', 'maxFrames'],
    parry: ['hitstopSec', 'slowmoScale', 'slowmoSec', 'windowSec'],
    movementV1: ['walk', 'run', 'dash', 'airDash', 'accel'],
    charge: ['chargeTimeSec', 'maxChargeTimeSec', 'knockbackMaxMultiplier', 'knockbackExponent', 'structureDmgMaxMultiplier', 'structureDmgExponent'],
    dive: ['refFallPx', 'maxBonus'],
  },
  // 開機時驗證 trackA 區段（少一個就不開打，跟共用區段同一套規則）
  validate(t) {
    const a = t && t.trackA, bad = [];
    const num = v => typeof v === 'number' && Number.isFinite(v);
    for (const [sec, keys] of Object.entries(Weight.KEYS)) for (const k of keys) if (!a || !a[sec] || !num(a[sec][k])) bad.push(`缺數值 trackA.${sec}.${k}`);
    if (!a || !num(a.jumpSquatSec)) bad.push('缺數值 trackA.jumpSquatSec');
    if (!a || !num(a.knockbackInheritance)) bad.push('缺數值 trackA.knockbackInheritance');
    const cl = a && a.charge && a.charge.cueLevels;
    if (!Array.isArray(cl) || !cl.length || !cl.every(v => num(v) && v > 0 && v <= 1)) bad.push('trackA.charge.cueLevels 要是 0～1 的數字陣列');
    if (a && a.charge && num(a.charge.maxChargeTimeSec) && a.charge.maxChargeTimeSec <= 0) bad.push('trackA.charge.maxChargeTimeSec 要 > 0');
    return bad;
  },
  // 把重量寫進遊戲設定 C（每次都從調校檔的原始值算，重複呼叫結果一樣）
  apply(c, t) {
    const bad = Weight.validate(t); if (bad.length) throw new Error('調校檔有問題：' + bad.join('、'));
    const a = t.trackA, k = t.mobility.moveSpeedMultiplier, v1 = a.movementV1;
    c.HITSTUN = { BASE: a.hitstun.baseSec, PER_KB: a.hitstun.perKnockbackSec, MAX: a.hitstun.maxSec };
    Object.assign(c.F, { WALK: v1.walk * k, RUN: v1.run * k, DASH: v1.dash * k, AIR_DASH: v1.airDash * k, ACCEL: v1.accel * k, JUMP_SQUAT: a.jumpSquatSec });
    c.BUFFER = Math.round(t.mobility.inputBufferMs / 1000 / c.DT);    // AI 的指令佇列用模擬步數計（135 ms ≈ 16 步）
    c.HITSTOP_MAX = t.impact.hitstopFrames.finisherMax / 60;   // 終結 20 幀；一般命中在 hitstopFrames 裡封頂 trackA.hitstop.maxFrames
    // 蓄力（物理參數表）：進度 u＝t／maxChargeTimeSec（2.4 秒滿蓄），擊飛倍率 1＋1.8·u^1.65、結構破壞倍率 1＋3.5·u^2.2（Weight.kbMult／structMult）；
    // chargeTimeSec 只剩「蓄力場挖地」用的舊曲線 cap·t／(chargeTimeSec＋t)（製作人決定挖地速度照舊）；C.CHARGE.KB 已不用於擊飛
    c.CHARGE.TIME = a.charge.chargeTimeSec; c.CHARGE.KB = t.chargeAndShockwave.maxChargeMultiplier;
    // 動能：IMPACT_EVENT.inheritedSpeed＝出招瞬間速度 × mobility.momentumInheritance（0.45）；擊退裡的動能加成維持現行 knockbackInheritance
    c.IMPACT.INHERIT = a.knockbackInheritance; c.IMPACT.INHERIT_EVENT = t.mobility.momentumInheritance;
    // V4.4 立體機動：土狼時間、AI 的跳躍緩衝步數（玩家的跳躍緩衝用真實時間，見 input.js）
    c.CONTROL.COYOTE = t.mobility.coyoteTimeMs / 1000;
    // V4.4 定稿 04：彈反窗口 80 ms（合併以前的 10 ms 彈反＋65 ms 完美格擋）；按下 L 後這段時間內被近戰打到＝彈反，其他（殘骸、衝擊波）＝完美格擋
    c.DEFENSE.PERFECT = c.DEFENSE.COUNTER = a.parry.windowSec;
    c.JUMP_BUFFER = Math.round(t.mobility.jumpBufferMs / 1000 / c.DT);
    return c;
  },
  // 蓄力進度 u（0～1）：按住 K 幾秒 ÷ maxChargeTimeSec（連續、線性）；招式的 level 就是 u
  chargeLevel(sec, t = TUNE) { return sec > 0 ? clamp(sec / t.trackA.charge.maxChargeTimeSec, 0, 1) : 0; },
  // 擊飛倍率 M_kb(u)＝1＋(knockbackMaxMultiplier−1)·u^knockbackExponent（滿蓄 2.8×）
  kbMult(u, t = TUNE) { const c = t.trackA.charge; return 1 + (c.knockbackMaxMultiplier - 1) * Math.pow(clamp(u || 0, 0, 1), c.knockbackExponent); },
  // 結構破壞倍率 M_dmg(u)＝1＋(structureDmgMaxMultiplier−1)·u^structureDmgExponent（滿蓄 4.5×）
  structMult(u, t = TUNE) { const c = t.trackA.charge; return 1 + (c.structureDmgMaxMultiplier - 1) * Math.pow(clamp(u || 0, 0, 1), c.structureDmgExponent); },
  // 進度越過了哪幾個提示節點（25／50／75／100%）：回傳這一步新越過的節點
  cuesCrossed(prev, now, t = TUNE) { return t.trackA.charge.cueLevels.filter(c => prev < c - 1e-9 && now >= c - 1e-9); },
  // 蓄力場挖地用的舊曲線（等級，0～1 不含上限）：照 V4.3 的 t／(chargeTimeSec＋t)
  fieldLevel(sec, t = TUNE) { return sec > 0 ? sec / (t.trackA.charge.chargeTimeSec + sec) : 0; },
  // 蓄力分層看等級（舊資料沒有 level 就退回蓄力值）
  levelOf(h) { return clamp(h.level ?? h.charge ?? 0, 0, 1); },
  // 一次命中的頓幀（幀，60fps 基準）。h：Combat.moveData 的命中資料（或投擲、殘骸、衝擊波自己組的）；counter：是否反擊；kb：最終擊退（V4.4 不再用）
  hitstopFrames(h, counter, kb, t = TUNE) {
    const F = t.impact.hitstopFrames, H = t.trackA.hitstop;
    if (h.finisher) return F.finisherMax;
    if (h.overdrive && t.trackA.overdrive) return t.trackA.overdrive.hitstopFrames;   // TRUE OVERDRIVE 命中 16 幀（不吃反擊倍率、不被 maxFrames 封頂）
    let f;
    if (h.chargeMove) f = lerp(F.heavy, H.chargeMaxFrames, Weight.levelOf(h));
    else if (h.dunk) f = H.dunkFrames;
    else if (h.dive) f = H.diveFrames;
    else if (h.heavy) f = F.heavy;
    else f = clamp(h.hs !== undefined ? h.hs * 60 : F.light, F.light, F.heavy);
    if (counter) f *= H.counterMultiplier;
    return Math.min(f, H.maxFrames);
  },
  // 給畫面的頓幀層（CharacterRenderState.hitstopTier）
  hitstopTier(h) {
    const T = V44.HITSTOP_TIER;
    if (h.finisher) return T.FINISHER;
    // LIGHT 3／HEAVY 5（蓄力不到一半）／CHARGE_MID（蓄力過半、俯衝）／CHARGE_FULL（滿蓄、灌籃）／FINISHER 20
    if (h.chargeMove) { const lv = Weight.levelOf(h); return lv >= 0.99 ? T.CHARGE_FULL : lv >= 0.5 ? T.CHARGE_MID : T.HEAVY; }
    if (h.dunk) return T.CHARGE_FULL;
    if (h.dive) return T.CHARGE_MID;
    return h.heavy ? T.HEAVY : T.LIGHT;
  },
  // 黑白衝擊幀（給作畫）：蓄力進度 ≥ impactFrameLevel 的蓄力招
  impactFrame(h, t = TUNE) { return !!h.chargeMove && Weight.levelOf(h) >= t.trackA.hitstop.impactFrameLevel; },
  hitstopSec(h, counter, kb, t = TUNE) { return Weight.hitstopFrames(h, counter, kb, t) / 60; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Weight.validate);
