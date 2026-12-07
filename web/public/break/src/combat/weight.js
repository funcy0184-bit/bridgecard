'use strict';
// =====================================================================
// V4.3／V4.4 打擊重量（Track A）：找回第一版（8c7ac05）的重量，數值全部來自 config/v44-master-tuning.json
//   - 受擊硬直：第一版曲線（基礎 0.14 秒、每單位擊退 +0.00034 秒、上限 1.5 秒）
//   - 移動：第一版速度 × mobility.moveSpeedMultiplier（加速度一起放大，到達極速的時間跟第一版一樣）
//   - 起跳預備：第一版 0.05 秒
//   - 頓幀五層（V4.4 定稿 2-6，60fps 幀數）：
//       3  輕擊（J 類）＝impact.hitstopFrames.light，但不低於招式自己的第一版頓幀（例如踢 4.2）、也不超過 heavy
//       6  短按 K、投擲、heavy 旗標＝impact.hitstopFrames.heavy
//       10 中階蓄力（等級 ≥ midChargeLevel 0.5）、俯衝重砸＝impact.hitstopFrames.chargeMid
//       14 高階蓄力／衝擊波（等級 ≥ highChargeLevel 0.8）、灌籃＝trackA.hitstop.highFrames
//       20 極限滿蓄（等級 ≥ fullChargeLevel）、終結（finisher 旗標）＝fullChargeFrames／finisherMax
//     蓄力分層看「蓄力等級」（蓄了自己上限的幾成，move.level），不看蓄力值本身，所以每個戰勢階都摸得到 20
//     反擊 ×1.35（第一版）；20 以外的上限 trackA.hitstop.maxFrames 14
//   - 輸入緩衝：玩家用真實時間 mobility.inputBufferMs（input.js）；AI 用等長的模擬步數
//   - 蓄力曲線沿用現行（常數進調校檔）；動能繼承 momentumInheritance 寫進 inheritedSpeed；俯衝重砸依墜落高度加成（trackA.dive）
// 不跑 AI 模擬對戰調數值：手感由製作人實測
// =====================================================================
const Weight = {
  KEYS: {
    hitstun: ['baseSec', 'perKnockbackSec', 'maxSec'],
    hitstop: ['midChargeLevel', 'highChargeLevel', 'highFrames', 'fullChargeLevel', 'fullChargeFrames', 'counterMultiplier', 'maxFrames'],
    parry: ['hitstopSec', 'slowmoScale', 'slowmoSec', 'windowSec'],
    movementV1: ['walk', 'run', 'dash', 'airDash', 'accel'],
    charge: ['chargeTimeSec'],
    dive: ['refFallPx', 'maxBonus'],
  },
  // 開機時驗證 trackA 區段（少一個就不開打，跟共用區段同一套規則）
  validate(t) {
    const a = t && t.trackA, bad = [];
    const num = v => typeof v === 'number' && Number.isFinite(v);
    for (const [sec, keys] of Object.entries(Weight.KEYS)) for (const k of keys) if (!a || !a[sec] || !num(a[sec][k])) bad.push(`缺數值 trackA.${sec}.${k}`);
    if (!a || !num(a.jumpSquatSec)) bad.push('缺數值 trackA.jumpSquatSec');
    if (!a || !num(a.knockbackInheritance)) bad.push('缺數值 trackA.knockbackInheritance');
    const cs = a && a.charge && a.charge.curveSec, cl = a && a.charge && a.charge.curveLevel;
    if (!Array.isArray(cs) || !Array.isArray(cl) || cs.length < 1 || cs.length !== cl.length || ![...cs, ...cl].every(num)
      || cs.some((v, i) => v <= (i ? cs[i - 1] : 0)) || cl.some((v, i) => v <= (i ? cl[i - 1] : 0)) || cl[cl.length - 1] !== 1)
      bad.push('trackA.charge.curveSec／curveLevel 要一樣長、都遞增、最後一個等級是 1');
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
    // 蓄力（定稿 2-5）：等級照 trackA.charge.curveSec／curveLevel 折線（0.7 秒 0.5、1.4 秒 0.8、1.9 秒 1.0 滿蓄），見 Weight.chargeLevel；
    // chargeTimeSec 只剩「蓄力場挖地」用的舊曲線 cap·t／(chargeTimeSec＋t)（製作人決定挖地速度照舊）；擊退倍率照 maxChargeMultiplier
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
  // 蓄力等級（0～1）：按住 K 幾秒 → 折線內插（0 秒＝0，最後一點之後＝1）
  chargeLevel(sec, t = TUNE) {
    const S = t.trackA.charge.curveSec, L = t.trackA.charge.curveLevel;
    if (!(sec > 0)) return 0;
    for (let i = 0; i < S.length; i++) if (sec < S[i]) { const s0 = i ? S[i - 1] : 0, l0 = i ? L[i - 1] : 0; return l0 + (L[i] - l0) * (sec - s0) / (S[i] - s0); }
    return 1;
  },
  // 蓄力場挖地用的舊曲線（等級，0～1 不含上限）：照 V4.3 的 t／(chargeTimeSec＋t)
  fieldLevel(sec, t = TUNE) { return sec > 0 ? sec / (t.trackA.charge.chargeTimeSec + sec) : 0; },
  // 蓄力分層看等級（舊資料沒有 level 就退回蓄力值）
  levelOf(h) { return clamp(h.level ?? h.charge ?? 0, 0, 1); },
  // 一次命中的頓幀（幀，60fps 基準）。h：Combat.moveData 的命中資料（或投擲、殘骸、衝擊波自己組的）；counter：是否反擊；kb：最終擊退（V4.4 不再用）
  hitstopFrames(h, counter, kb, t = TUNE) {
    const F = t.impact.hitstopFrames, H = t.trackA.hitstop;
    if (h.finisher) return F.finisherMax;
    let f;
    if (h.chargeMove) {
      const lv = Weight.levelOf(h);
      if (lv >= H.fullChargeLevel) return H.fullChargeFrames;        // 極限滿蓄：直接 20，不吃反擊倍率、不被 maxFrames 壓
      f = lv >= H.highChargeLevel ? H.highFrames : lv >= H.midChargeLevel ? F.chargeMid : F.heavy;
    } else if (h.dunk) f = H.highFrames;
    else if (h.dive) f = F.chargeMid;
    else if (h.heavy) f = F.heavy;
    else f = clamp(h.hs !== undefined ? h.hs * 60 : F.light, F.light, F.heavy);
    if (counter) f *= H.counterMultiplier;
    return Math.min(f, H.maxFrames);
  },
  // 給畫面的頓幀層（CharacterRenderState.hitstopTier）
  hitstopTier(h) {
    const T = V44.HITSTOP_TIER;
    if (h.finisher) return T.FINISHER;
    const H = TUNE.trackA.hitstop;
    // 五層對五個 tier：LIGHT 3／HEAVY 6／CHARGE_MID 10／CHARGE_FULL 14（高階）／FINISHER 20（極限滿蓄也算這層的畫面份量）
    if (h.chargeMove) { const lv = Weight.levelOf(h); return lv >= H.fullChargeLevel ? T.FINISHER : lv >= H.highChargeLevel ? T.CHARGE_FULL : lv >= H.midChargeLevel ? T.CHARGE_MID : T.HEAVY; }
    if (h.dunk) return T.CHARGE_FULL;
    if (h.dive) return T.CHARGE_MID;
    return h.heavy ? T.HEAVY : T.LIGHT;
  },
  hitstopSec(h, counter, kb, t = TUNE) { return Weight.hitstopFrames(h, counter, kb, t) / 60; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Weight.validate);
