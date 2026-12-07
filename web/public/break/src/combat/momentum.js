'use strict';
// =====================================================================
// V4.3 隱藏戰勢 BattleMomentum（Track A）
//
// 沿用每個角色既有的 power（0～100，沒有 UI 條，只在升階時跳橫幅）：
//   - 軟上限：power 超過 softCapFrom 之後，增加量線性打折，到 100 時只剩 softCapMinScale（還是摸得到 100）
//   - 消極衰減：沒在出招、沒被打飛、沒蓄力，而且離對手超過 passiveDistancePx，每秒掉 passiveDecayPerSec（第一版規則）
//   - 三階段（V43C.MOMENTUM_STAGE）：STREET ＜ stage1 ≤ DISTRICT ＜ stage2 ≤ DISASTER，給場景決定破壞規模
//   - 事件裡的 battleMomentum 一律是 0～1（power ÷ 100）
// 直接指定 power（測試、除錯滑桿）不經過軟上限；戰鬥中的增加一律走 Momentum.gain
// 數值：trackA.momentum
// 載入：一般 <script>（全域多出 Momentum）
// =====================================================================
const Momentum = {
  KEYS: ['softCapFrom', 'softCapMinScale', 'passiveDecayPerSec', 'passiveDistancePx', 'stage1', 'stage2'],
  validate(t) {
    const a = t && t.trackA && t.trackA.momentum, bad = [];
    for (const k of Momentum.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.momentum.${k}`);
    if (!bad.length && !(a.stage1 < a.stage2)) bad.push('trackA.momentum.stage1 要小於 stage2');
    return bad;
  },
  P(t = TUNE) { return t.trackA.momentum; },
  // 目前戰勢下，增加量要打幾折
  gainScale(v, t = TUNE) {
    const P = Momentum.P(t);
    if (v <= P.softCapFrom) return 1;
    return Math.max(P.softCapMinScale, 1 - (1 - P.softCapMinScale) * (v - P.softCapFrom) / (100 - P.softCapFrom));
  },
  // 戰鬥中的戰勢變化（打中、被打、格擋、彈反、拼拳、投擲）；減少不打折
  gain(f, amount, t = TUNE) {
    const v = f.power;
    f.power = clamp(v + (amount > 0 ? amount * Momentum.gainScale(v, t) : amount), 0, 100);
    return f.power - v;
  },
  // 每步：消極衰減（第一版規則，數值進調校檔）
  decay(f, dt, t = TUNE) {
    const P = Momentum.P(t);
    if (!f.move && !f.launched && f.state !== 'chargeHeavy' && Math.abs(f.x - f.opp.x) > P.passiveDistancePx) f.power -= dt * P.passiveDecayPerSec;
    f.power = clamp(f.power, 0, 100);
  },
  stage(v, t = TUNE) {
    const P = Momentum.P(t), S = V43C.MOMENTUM_STAGE;
    return v >= P.stage2 ? S.DISASTER : v >= P.stage1 ? S.DISTRICT : S.STREET;
  },
  normalized(f) { return f ? clamp((f.power || 0) / 100, 0, 1) : 0; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Momentum.validate);
