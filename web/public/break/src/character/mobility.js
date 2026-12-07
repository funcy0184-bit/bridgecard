'use strict';
// =====================================================================
// V4.4 立體機動（Track A，C1）：只加機制、不改第一版的招式與速度（速度 × 1.4 在 weight.js）
//   - 土狼時間 mobility.coyoteTimeMs（80 ms）：走出平台邊緣後還能起跳；起跳預備中土狼時間暫停，不會蹲到一半跳不起來
//   - 跳躍緩衝 mobility.jumpBufferMs（100 ms）：跳只吃 100 ms 內按的（其他指令照 135 ms）
//   - 可變跳高：起跳／二段跳／蹬牆跳上升中放開 Space，垂直速度 × jumpCutScale（每次跳只截一次）
//   - 空中水平：同向 airAccel、反向 airBrake（高煞車，空中轉向俐落）、沒按方向 airDrag 慢慢減速
//   - 著地零硬直：落地當步回到地面狀態（現行就是），空中招落地不加收招
//   - 貼牆往牆按、往下掉＝WallSlide（下落速度上限 wallSlideMaxFall）；蹬牆跳 wallJumpVx，之後 wallJumpLockSec 內不往牆那邊拉
//   - DashOmni：地面／空中八方向；地面往上（W＋Shift）直接離地斜衝；dashCancelMinSec 後可被跳、攻擊、反向衝刺取消
//     （反向衝刺每次衝刺只能一次，不吃冷卻與空中次數，避免無限衝）
//     衝刺結束找回第一版（8c7ac05；V3.1 之後的重寫弄丟了）：地面按著衝刺＋方向接奔跑、速度收到奔跑上限；空中 vx × 0.6、vy × 0.35
//   - 方向＋L 閃避寬容：方向鍵放開後 dodgeDirGraceFrames（60fps 幀）內按 L 還算閃避（input.js 記放開時間）
// 數值：mobility（製作人）＋ trackA.mobility（Track A 內部）
// 載入：一般 <script>（全域多出 Mobility）；執行時需要 C、TUNE、clamp（util.js）、Cancel（衝刺取消跳躍時）
// =====================================================================
const Mobility = {
  KEYS: ['jumpCutScale', 'airAccel', 'airBrake', 'airDrag', 'dashCancelMinSec', 'dodgeDirGraceFrames', 'wallSlideMaxFall', 'wallJumpVx', 'wallJumpLockSec', 'wallProbePx'],
  validate(t) {
    const a = t && t.trackA && t.trackA.mobility, bad = [];
    for (const k of Mobility.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.mobility.${k}`);
    if (a && (a.jumpCutScale <= 0 || a.jumpCutScale > 1)) bad.push('trackA.mobility.jumpCutScale 要在 (0, 1]');
    return bad;
  },
  P(t = TUNE) { return t.trackA.mobility; },
  toward(v, target, d) { return v < target ? Math.min(target, v + d) : Math.max(target, v - d); },   // 同 fighter.js 的 approach（這支比它早載入）
  coyoteSec(t = TUNE) { return t.mobility.coyoteTimeMs / 1000; },
  jumpBufferMs(t = TUNE) { return t.mobility.jumpBufferMs; },
  dodgeGraceMs(t = TUNE) { return Mobility.P(t).dodgeDirGraceFrames * 1000 / 60; },

  // ---------- 跳 ----------
  // 起跳（地面起跳預備完成、二段跳、蹬牆跳、跳躍取消）都要呼叫：之後上升中放開 Space 就截斷一次
  arm(f) { f.jumpCutArmed = true; f.upRise = null; f.apexHang = 0; },   // 新的跳躍：升空上勾的頂點滯空不再算
  // 回傳 true＝這一步截斷了
  jumpCut(f, holding, t = TUNE) {
    if (!f.jumpCutArmed) return false;
    if (f.vy >= 0) { f.jumpCutArmed = false; return false; }
    if (holding) return false;
    f.vy *= Mobility.P(t).jumpCutScale; f.jumpCutArmed = false;
    return true;
  },

  // ---------- 空中水平 ----------
  airSteer(f, dt, dir, ms, t = TUNE) {
    const P = Mobility.P(t);
    if (dir && f.wallJumpLock > 0 && dir === f.wallJumpFrom) dir = 0;   // 剛蹬牆：往牆那邊按先不算，免得黏回去
    if (dir) {
      if (Math.abs(f.vx) <= ms || Math.sign(f.vx) !== dir) {
        const braking = f.vx !== 0 && Math.sign(f.vx) !== dir;
        const apex = typeof Jump !== 'undefined' && Jump.apex(f, t) ? Jump.P(t).apexAirAccelMul : 1;   // O3 頂點微滯空：空中水平加速 × 1.2
        f.vx = Mobility.toward(f.vx, dir * ms, (braking ? P.airBrake : P.airAccel) * apex * dt);
      }
    } else f.vx = Mobility.toward(f.vx, 0, P.airDrag * dt);
  },

  // ---------- 牆 ----------
  // 身體兩側有沒有牆：1＝右邊、-1＝左邊、0＝沒有（地面上不算）
  wallSide(f, t = TUNE) {
    if (f.onGround) return 0;
    const w = f.g.world, px = Mobility.P(t).wallProbePx, y = f.y - 40;   // 跟現行蹬牆判定同一個高度
    return w.solidAt(f.x + px, y) ? 1 : w.solidAt(f.x - px, y) ? -1 : 0;
  },
  // 貼牆往牆按、往下掉：限制下落速度
  wallSlide(f, dir, wall, t = TUNE) {
    f.wallSlide = !!wall && dir === wall && f.vy > 0 && !(f.wallJumpLock > 0);
    if (f.wallSlide) f.vy = Math.min(f.vy, Mobility.P(t).wallSlideMaxFall);   // fighter.physics 在重力之後會再壓一次
    return f.wallSlide;
  },
  wallJump(f, wall, t = TUNE) {
    const P = Mobility.P(t);
    f.vx = -wall * P.wallJumpVx; f.vy = -C.F.JUMP; f.airJumps = 1; f.wallSlide = false;
    f.wallJumpLock = P.wallJumpLockSec; f.wallJumpFrom = wall; f.facing = -wall;
    Mobility.arm(f);
  },

  // ---------- DashOmni ----------
  // 衝刺方向：dx／dy 是 -1／0／1；地面往下＝水平；什麼都沒按＝面向
  dashVector(f, dx, dy) {
    dx = dx || 0; dy = dy || 0;
    if (f.onGround && dy > 0) dy = 0;
    if (!dx && !dy) dx = f.facing;
    const n = Math.hypot(dx, dy);
    return { x: dx / n, y: dy / n, air: !f.onGround || dy < 0 };
  },
  // 衝刺中的取消：跳（地面起跳預備／空中二段跳）、反向衝刺（每次衝刺一次）；攻擊、抓、閃避交給 actions()
  // 回傳 'Jump'／'Reverse'／null
  dashCancel(f, t = TUNE) {
    const c = f.c;
    if (f.stT < Mobility.P(t).dashCancelMinSec) return null;
    if (c.pressed('jump', false) && Cancel.jump(f)) { c.pressed('jump'); return 'Jump'; }
    const e = c.pressed('dash', false);
    if (e && !f.dashReversed) {
      const dx = e.x ?? c.dirX();
      if (dx && f.dashDir && dx === -f.dashDir) {
        c.pressed('dash');
        f.doDash(dx, e.y, { reverse: true });
        return 'Reverse';
      }
    }
    return null;
  },
  // 衝刺結束（第一版）：地面按著衝刺＋方向＝接奔跑，速度收到奔跑上限；空中 vx × 0.6、vy × 0.35
  dashEnd(f) {
    const F = C.F;
    if (f.onGround) { f.setState(f.c.held('dash') && f.c.dirX() ? 'run' : 'idle'); f.vx = clamp(f.vx, -F.RUN, F.RUN); }
    else { f.setState('air'); f.vx *= 0.6; f.vy *= 0.35; }
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Mobility.validate);
