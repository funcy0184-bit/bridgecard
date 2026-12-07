'use strict';
// =====================================================================
// V4.3 打擊重量（Track A）：找回第一版（8c7ac05）的重量，數值全部來自 config/v43-tuning.json
//   - 受擊硬直：第一版曲線（基礎 0.14 秒、每單位擊退 +0.00034 秒、上限 1.5 秒）
//   - 移動：第一版速度 × mobility.moveSpeedMultiplier（加速度一起放大，到達極速的時間跟第一版一樣）
//   - 起跳預備：第一版 0.05 秒
//   - 頓幀分層（60fps 幀數）：沒蓄力＝招式自己的頓幀（第一版招式資料，普通拳約 2.7、重擊約 6）；
//     蓄力招隨蓄力量往上：中階（midChargeLevel）＝impact.hitstopFrames（8）、滿蓄＝fullChargeFrames（14）；
//     空中下砸至少中階；反擊 ×1.35、擊退越大多加最多 2.4 幀（第一版公式）；上限 maxFrames
//   - 輸入緩衝：玩家用真實時間 mobility.inputBufferMs（input.js）；AI 用等長的模擬步數
// 不跑 AI 模擬對戰調數值：手感由製作人實測
// =====================================================================
const Weight = {
  KEYS: {
    hitstun: ['baseSec', 'perKnockbackSec', 'maxSec'],
    hitstop: ['fullChargeFrames', 'midChargeLevel', 'counterMultiplier', 'knockbackBonusFrames', 'knockbackForFullBonus', 'defaultFrames', 'maxFrames'],
    parry: ['hitstopSec', 'slowmoScale', 'slowmoSec'],
    movementV1: ['walk', 'run', 'dash', 'airDash', 'accel'],
  },
  // 開機時驗證 trackA 區段（少一個就不開打，跟共用區段同一套規則）
  validate(t) {
    const a = t && t.trackA, bad = [];
    const num = v => typeof v === 'number' && Number.isFinite(v);
    for (const [sec, keys] of Object.entries(Weight.KEYS)) for (const k of keys) if (!a || !a[sec] || !num(a[sec][k])) bad.push(`缺數值 trackA.${sec}.${k}`);
    if (!a || !num(a.jumpSquatSec)) bad.push('缺數值 trackA.jumpSquatSec');
    return bad;
  },
  // 把重量寫進遊戲設定 C（每次都從調校檔的原始值算，重複呼叫結果一樣）
  apply(c, t) {
    const bad = Weight.validate(t); if (bad.length) throw new Error('調校檔有問題：' + bad.join('、'));
    const a = t.trackA, k = t.mobility.moveSpeedMultiplier, v1 = a.movementV1;
    c.HITSTUN = { BASE: a.hitstun.baseSec, PER_KB: a.hitstun.perKnockbackSec, MAX: a.hitstun.maxSec };
    Object.assign(c.F, { WALK: v1.walk * k, RUN: v1.run * k, DASH: v1.dash * k, AIR_DASH: v1.airDash * k, ACCEL: v1.accel * k, JUMP_SQUAT: a.jumpSquatSec });
    c.BUFFER = Math.round(t.mobility.inputBufferMs / 1000 / c.DT);    // AI 的指令佇列用模擬步數計（135 ms ≈ 16 步）
    c.HITSTOP_MAX = a.hitstop.maxFrames / 60;
    return c;
  },
  // 一次命中的頓幀（幀，60fps 基準）。h：Combat.moveData 的命中資料；counter：是否反擊；kb：最終擊退
  hitstopFrames(h, counter, kb, t = TUNE) {
    const H = t.trackA.hitstop, mid = t.impact.hitstopFrames;
    let f = h.hs !== undefined ? h.hs * 60 : H.defaultFrames;
    if (h.chargeMove) {
      const ch = clamp(h.charge || 0, 0, 1), m = H.midChargeLevel;
      f = ch <= m ? lerp(f, Math.max(f, mid), ch / m) : lerp(Math.max(f, mid), H.fullChargeFrames, (ch - m) / (1 - m));
    }
    if (h.dive) f = Math.max(f, mid);
    if (counter) f *= H.counterMultiplier;
    f += clamp(kb / H.knockbackForFullBonus, 0, 1) * H.knockbackBonusFrames;
    return Math.min(f, H.maxFrames);
  },
  hitstopSec(h, counter, kb, t = TUNE) { return Weight.hitstopFrames(h, counter, kb, t) / 60; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Weight.validate);
