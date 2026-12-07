'use strict';
// =====================================================================
// V4.4 升空上勾（Track A，C2）：W+J＝AttackUpLight、W+K＝AttackUpHeavy
//   - 招式的前搖／判定／收招完全不動（第一版的 st／ac／rc），只在判定開始那一步給「起跳速度」
//   - W+J：出手者升到約 mobility.upAttackLightLift（1.35）倍身高，往前微推 trackA.upAttack.lightForwardVx
//   - W+K：升到 mobility.upAttackHeavyLift（2.5）倍身高 ×（1＋蓄力 × heavyChargeLiftBonus）；
//          到頂點後 mobility.upAttackApexHangSec（0.15 秒）重力 × apexHangGravityScale（0.5）
//   - 地面出手一定升空；空中出手要有「空中抬升」次數（trackA.upAttack.airLifts＝1），落地重置。次數用完照樣出招，只是不升
//   - 命中：把對手送到跟出手者同一個頂點高度（兩人一起上去，方便空中接技）；水平速度跟出手者一樣
//     對手是擊飛狀態（前 LAUNCH_GRAV_T 秒重力減半、上升有空氣阻力），所以用跟 fighter.physics 同一套步進去反推起飛速度
// 數值：mobility（製作人）＋ trackA.upAttack
// 載入：一般 <script>（全域多出 UpAttack）；執行時需要 C、TUNE
// =====================================================================
const UpAttack = {
  KINDS: Object.freeze({ upper: 'light', heavyUp: 'heavy' }),
  KEYS: ['lightForwardVx', 'heavyChargeLiftBonus', 'airLifts', 'apexHangGravityScale', 'minCarryRisePx'],
  validate(t) {
    const a = t && t.trackA && t.trackA.upAttack, bad = [];
    for (const k of UpAttack.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.upAttack.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.upAttack; },
  kind(id) { return UpAttack.KINDS[id] || null; },
  isUp(id) { return !!UpAttack.KINDS[id]; },
  // 目標升空高度（px，腳底算）
  liftPx(kind, charge = 0, t = TUNE) {
    const M = t.mobility, H = C.F.H;
    return kind === 'heavy' ? H * M.upAttackHeavyLift * (1 + clamp(charge, 0, 1) * UpAttack.P(t).heavyChargeLiftBonus) : H * M.upAttackLightLift;
  },
  // 一般重力下升 rise px 需要的起跳速度（用遊戲同一套步進反推：每步先加重力再移動，比公式 √(2gh) 準）
  vyFor(rise) { return UpAttack.launchVyFor(Math.max(0, rise), false); },
  // 判定開始那一步呼叫；是升空上勾就回傳 true（不管這次有沒有升）
  lift(f, m, t = TUNE) {
    const kind = UpAttack.kind(m.id); if (!kind) return false;
    if (!f.onGround) { if (!(f.upLifts > 0)) return true; f.upLifts--; }
    f.vy = -UpAttack.vyFor(UpAttack.liftPx(kind, m.charge, t)); f.onGround = false;
    if (kind === 'light') f.vx = f.facing * Math.max(f.vx * f.facing, UpAttack.P(t).lightForwardVx);
    f.upRise = kind; f.apexHang = 0; f.hang = 0;
    return true;
  },
  // 每步物理（重力之前）：升空上勾過頂點 → 重攻開始頂點滯空；回傳這一步的重力倍率
  gravityScale(f, t = TUNE) {
    if (f.launched) { f.upRise = null; f.apexHang = 0; return 1; }
    if (f.upRise && f.vy >= 0) { if (f.upRise === 'heavy') f.apexHang = t.mobility.upAttackApexHangSec; f.upRise = null; }
    return f.apexHang > 0 ? UpAttack.P(t).apexHangGravityScale : 1;
  },
  // 落地：空中抬升次數重置
  landed(f, t = TUNE) { f.upLifts = UpAttack.P(t).airLifts; f.upRise = null; f.apexHang = 0; },
  // 被打：取消自己的升空與滯空
  interrupted(f) { f.upRise = null; f.apexHang = 0; },

  // ---------- 命中：對手跟著升到同一個高度 ----------
  // 出手者剩下還會升多高（同一套步進；頂點滯空不改頂點高度）
  remainingRise(f) { return f.vy < 0 ? UpAttack.riseOf(-f.vy, false) : 0; },
  // 用跟 fighter.physics 一樣的步進，算「上升 rise px」要的起飛速度（擊飛：前段重力減半＋上升阻力）
  riseOf(vy0, launched, dt = C.DT) {
    let vy = -vy0, y = 0, top = 0, t = 0;
    for (let i = 0; i < 600; i++) {
      if (launched) t += dt;
      const gs = launched && t < C.LAUNCH_GRAV_T ? C.LAUNCH_GRAV : 1;
      vy = Math.min(vy + C.GRAVITY * gs * dt, C.MAX_FALL * (launched ? 1.9 : 1));
      if (launched && vy < 0) vy *= Math.exp(-C.LAUNCH_DRAG * dt);
      y += vy * dt; if (y < top) top = y;
      if (vy >= 0) break;
    }
    return -top;
  },
  launchVyFor(rise, launched) {
    let lo = 0, hi = 6000;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (UpAttack.riseOf(mid, launched) < rise) lo = mid; else hi = mid; }
    return hi;
  },
  // Combat.applyHit 命中後呼叫：回傳 true＝改了對手的速度
  carry(att, def, t = TUNE) {
    if (!att || def.ko) return false;
    const apexY = att.y - UpAttack.remainingRise(att), rise = def.y - apexY;
    if (rise < UpAttack.P(t).minCarryRisePx) return false;   // 對手已經在頂點附近或更高：照一般擊退
    def.vy = -UpAttack.launchVyFor(rise, !!def.launched); def.vx = att.vx; def.onGround = false;
    return true;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(UpAttack.validate);
