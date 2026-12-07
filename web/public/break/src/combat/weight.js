'use strict';
// =====================================================================
// V4.3／V4.4 打擊重量（Track A）：找回第一版（8c7ac05）的重量，數值全部來自 config/v44-master-tuning.json
//   - 受擊硬直：第一版曲線（基礎 0.14 秒、每單位擊退 +0.00034 秒、上限 1.5 秒）
//   - 移動：第一版速度 × mobility.moveSpeedMultiplier（加速度一起放大，到達極速的時間跟第一版一樣）
//   - 起跳預備：第一版 0.05 秒
//   - 頓幀分層（V4.4，60fps 幀數，impact.hitstopFrames）：
//       輕擊（J 類）＝light 3，但不低於招式自己的第一版頓幀（例如踢 4.2）、也不超過 heavy
//       重擊（K 短按、俯衝下砸、投擲、heavy 旗標）＝heavy 8
//       蓄力招：heavy 8 →（midChargeLevel）chargeMid 12 →（滿蓄）trackA.hitstop.fullChargeFrames 16
//       終結（finisher 旗標：拼拳決勝、臨界終結）＝finisherMax 20
//     反擊 ×1.35（第一版）；非終結上限 trackA.hitstop.maxFrames 16
//   - 輸入緩衝：玩家用真實時間 mobility.inputBufferMs（input.js）；AI 用等長的模擬步數
//   - 蓄力曲線沿用現行（常數進調校檔）；動能繼承 momentumInheritance 寫進 inheritedSpeed；俯衝重砸依墜落高度加成（trackA.dive）
// 不跑 AI 模擬對戰調數值：手感由製作人實測
// =====================================================================
const Weight = {
  KEYS: {
    hitstun: ['baseSec', 'perKnockbackSec', 'maxSec'],
    hitstop: ['midChargeLevel', 'fullChargeFrames', 'counterMultiplier', 'maxFrames'],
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
    // 蓄力：曲線沿用現行的連續成長 cap·t／(chargeTimeSec＋t)，常數 0.85 秒（實際到中段比第一版線性 1.3 秒還慢，見計畫書第 1 節）；
    // 擊退倍率照 maxChargeMultiplier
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
  // 一次命中的頓幀（幀，60fps 基準）。h：Combat.moveData 的命中資料（或投擲、殘骸、衝擊波自己組的）；counter：是否反擊；kb：最終擊退（V4.4 不再用）
  hitstopFrames(h, counter, kb, t = TUNE) {
    const F = t.impact.hitstopFrames, H = t.trackA.hitstop;
    if (h.finisher) return F.finisherMax;
    let f;
    if (h.chargeMove) {
      const ch = clamp(h.charge || 0, 0, 1), m = H.midChargeLevel;
      f = ch <= m ? lerp(F.heavy, F.chargeMid, ch / m) : lerp(F.chargeMid, H.fullChargeFrames, (ch - m) / (1 - m));
    } else if (h.heavy || h.dive) f = F.heavy;
    else f = clamp(h.hs !== undefined ? h.hs * 60 : F.light, F.light, F.heavy);
    if (counter) f *= H.counterMultiplier;
    return Math.min(f, H.maxFrames);
  },
  // 給畫面的頓幀層（CharacterRenderState.hitstopTier）
  hitstopTier(h) {
    const T = V44.HITSTOP_TIER;
    if (h.finisher) return T.FINISHER;
    if (h.chargeMove) return (h.charge || 0) >= 0.99 ? T.CHARGE_FULL : (h.charge || 0) >= TUNE.trackA.hitstop.midChargeLevel ? T.CHARGE_MID : T.HEAVY;
    return h.heavy || h.dive ? T.HEAVY : T.LIGHT;
  },
  hitstopSec(h, counter, kb, t = TUNE) { return Weight.hitstopFrames(h, counter, kb, t) / 60; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Weight.validate);
