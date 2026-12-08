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
  DASH_KEYS: ['groundDurationSec', 'airDurationSec', 'cooldownSec', 'startupFreezeMs', 'endCarryRatio', 'airEndVyRatio', 'gravityMult', 'jumpBoost', 'jumpBoostVyScale', 'jumpBoostMaxVx'],
  validate(t) {
    const a = t && t.trackA && t.trackA.mobility, d = t && t.trackA && t.trackA.dash, bad = [];
    for (const k of Mobility.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.mobility.${k}`);
    if (a && (a.jumpCutScale <= 0 || a.jumpCutScale > 1)) bad.push('trackA.mobility.jumpCutScale 要在 (0, 1]');
    for (const k of Mobility.DASH_KEYS) if (!d || typeof d[k] !== 'number' || !Number.isFinite(d[k])) bad.push(`缺數值 trackA.dash.${k}`);
    if (d && Number.isFinite(d.startupFreezeMs) && d.startupFreezeMs < 0) bad.push('trackA.dash.startupFreezeMs 要 ≥ 0');
    if (d && Number.isFinite(d.endCarryRatio) && (d.endCarryRatio < 0 || d.endCarryRatio > 1)) bad.push('trackA.dash.endCarryRatio 要在 [0, 1]');
    if (d && Number.isFinite(d.airEndVyRatio) && (d.airEndVyRatio < 0 || d.airEndVyRatio > 1)) bad.push('trackA.dash.airEndVyRatio 要在 [0, 1]');
    if (d && Number.isFinite(d.jumpBoost) && d.jumpBoost < 1) bad.push('trackA.dash.jumpBoost 要 ≥ 1');
    if (d && Number.isFinite(d.jumpBoostMaxVx) && d.jumpBoostMaxVx <= 0) bad.push('trackA.dash.jumpBoostMaxVx 要 > 0');
    return bad;
  },
  P(t = TUNE) { return t.trackA.mobility; },
  D(t = TUNE) { return t.trackA.dash; },
  apply(c, t = TUNE) {
    const D = Mobility.D(t);
    c.F.DASH_T = D.groundDurationSec;
    c.F.AIR_DASH_T = D.airDurationSec;
    c.F.DASH_CD = D.cooldownSec;
    return { DASH_T: c.F.DASH_T, AIR_DASH_T: c.F.AIR_DASH_T, DASH_CD: c.F.DASH_CD };
  },
  dashStartupSec(t = TUNE) { return Math.max(0, Mobility.D(t).startupFreezeMs) / 1000; },
  dashGravityMult(t = TUNE) { return Mobility.D(t).gravityMult; },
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
  // 水平或斜下衝刺才符合超級跳取消（Wavedash）條件
  canWavedash(f) {
    const dir = f.dashDir || Math.sign(f.vx);
    if (!dir) return false;
    const vy = f.dashVecY !== undefined ? f.dashVecY : (f.dashAir ? Math.sign(f.vy || 0) : 0);
    return vy >= -0.01;
  },
  // 衝刺超級跳取消（Wavedash）：立即中斷衝刺起跳，水平速度 × jumpBoost（受安全速度閥保護）彈出低空高速長弧線＋腳底推進氣浪
  wavedashJump(f, t = TUNE) {
    if (!f.onGround && !(f.coyote > 0) && !(f.airJumps > 0)) return false;
    const D = Mobility.D(t);
    const dir = f.dashDir || Math.sign(f.vx) || f.facing || 1;
    if (!f.onGround && !(f.coyote > 0)) f.airJumps--;
    const boosted = Math.min(D.jumpBoostMaxVx, Math.abs(f.vx) * D.jumpBoost);
    f.vx = dir * boosted;
    f.vy = -C.F.JUMP * D.jumpBoostVyScale;
    f.onGround = false; f.coyote = 0; f.jumpSq = 0; f.dashStartup = 0; f.dashT = 0; f.move = null;
    f.setState('air', 'cancel');
    Mobility.arm(f);
    if (f.g) {
      if (f.g.fx && f.g.fx.ring) f.g.fx.ring(f.x, f.y, 10, 88, 0.26, '#bfefff', 3.5, { squash: 0.28 });
      if (f.g.dustFX) f.g.dustFX(f.x, f.y, 7, 0.85, -dir);
      if (f.g.sfx && f.g.sfx.whoosh) f.g.sfx.whoosh(0.75);
    }
    return true;
  },
  // 衝刺中的取消：超級跳／一般跳、反向衝刺（每次衝刺一次）；攻擊、抓、閃避交給 actions()
  // 回傳 'Wavedash'／'Jump'／'Reverse'／null
  dashCancel(f, t = TUNE) {
    const c = f.c;
    if (f.stT < Mobility.P(t).dashCancelMinSec) return null;
    if (c.pressed('jump', false)) {
      if (Mobility.canWavedash(f) && Mobility.wavedashJump(f, t)) { c.pressed('jump'); return 'Wavedash'; }
      if (Cancel.jump(f)) { c.pressed('jump'); return 'Jump'; }
    }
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
  // 衝刺結束：地面按著衝刺＋方向＝無縫接奔跑；其餘依 trackA.dash.endCarryRatio 保留慣性，空中垂直依 airEndVyRatio 收斂
  dashEnd(f, t = TUNE) {
    const F = C.F, D = Mobility.D(t);
    if (f.onGround) {
      const run = f.c.held('dash') && f.c.dirX();
      f.setState(run ? 'run' : 'idle');
      f.vx = run ? clamp(f.vx, -F.RUN, F.RUN) : clamp(f.vx * D.endCarryRatio, -F.RUN, F.RUN);
    } else {
      f.setState('air');
      f.vx *= D.endCarryRatio;
      f.vy *= D.airEndVyRatio;
    }
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Mobility.validate);
