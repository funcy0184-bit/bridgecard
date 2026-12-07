'use strict';
// =====================================================================
// V4.4 CharacterRenderState（Track A，C8）：把 Track A 內部狀態翻成畫面看得懂的 21 個欄位
//   Track B（作畫級角色）只看這個畫角色，不看 Fighter 內部欄位；fighter.renderState() 每畫面算一次、凍結後交出去
//   animState：照主狀態機（f.sm.state，V44.STATES）對到 31 個 CharacterAnimState，31 個都有路走到：
//     Idle→IDLE、Run→RUN、Jump／WallJump→JUMP_RISE、AirFall→JUMP_FALL、DoubleJump→DOUBLE_JUMP、WallSlide→WALL_SLIDE、DashOmni→DASH_OMNI
//     AttackNormal→ATTACK_LIGHT、AttackHeavy→ATTACK_HEAVY、AttackUpLight／AttackUpHeavy→ATTACK_UP_*、AttackDiveSmash→ATTACK_DIVE_SMASH
//     ChargeHold→CHARGE_HOLD、ChargeBroken→CHARGE_BROKEN、Guard→GUARD、Dodge→DODGE
//     GrabStartup→GRAB_STARTUP、CarryOpponent→CARRY_MOVE、CarryDashDrag→CARRY_DASH_DRAG、ThrowRelease→THROW_RELEASE
//     Hitstun→HITSTUN、LaunchFly→LAUNCH_FLY、WallEmbedded→WALL_EMBEDDED、Grabbed→GRABBED、Knockdown→KNOCKDOWN
//     KO：倒在地上→KNOCKDOWN、還在飛→LAUNCH_FLY（KO 沒有自己的動畫狀態）
//     ClashFreeze：滑行中的勝負姿勢→CLASH_WIN_PUSH／CLASH_LOSE_STAGGER；選了招→CLASH_TELL_*（假動作改招會跟著換）；還沒選→CLASH_IDLE
//     ClashRecoil（舊流程的互相彈開、同時互抓）→CLASH_LOSE_STAGGER（雙方都是被彈開的那個）
//   stateNormalized（0～1）：有終點的狀態＝已過時間 ÷（已過＋剩下）；招式＝招式時間 ÷ 全長；蓄力＝蓄力等級；
//     跑步＝步伐循環相位；起跳＝離頂點多近；下落＝落速 ÷ 最大落速；其他一直維持的狀態（待機、架盾、滑牆…）＝進狀態後 holdRampSec 內從 0 走到 1
//   hitstopTier：game.hitstop 記下這次頓幀是哪一層（命中由 Weight.hitstopTier 判；沒給的照秒數換算），沒在頓幀＝NONE
//   hitstopJitter：頓幀中的抖動振幅（px，畫面自己決定方向／亂數）；被打的人全量、另一方 × hitstopJitterOtherScale
//   squashX／squashY：起跳、下落照垂直速度拉長（最多 stretchMax，參數表 1.45／0.68 在 1760 px/s 以上）；落地 landSquashSec 內照落地速度壓扁（最多 landSquashMax）；面積守恆（X＝1／Y）
//   撞牆 wallSquashSec（90 ms）內：X wallSquashX 0.55、Y wallSquashY 1.40，線性彈回（參數表原值，不守恆）
//   aimAngle：世界座標角度（atan2，Y 向下）：出招用招式記下的方向，平常用正在按的方向，沒按＝面向
// 數值：trackA.render
// 載入：一般 <script>（全域多出 RenderState）；執行時需要 V44、TUNE、C、Momentum、Grab
// =====================================================================
const RenderState = {
  KEYS: ['holdRampSec', 'hitstopJitterOtherScale', 'stretchMax', 'stretchSpeed', 'landSquashMax', 'landSquashSpeed', 'landSquashSec', 'wallSquashX', 'wallSquashY', 'wallSquashSec'],
  JITTER_TIERS: ['LIGHT', 'HEAVY', 'CHARGE_MID', 'CHARGE_FULL', 'FINISHER'],
  validate(t) {
    const p = t && t.trackA && t.trackA.render, bad = [];
    const ok = v => typeof v === 'number' && Number.isFinite(v);
    for (const k of RenderState.KEYS) if (!p || !ok(p[k])) bad.push(`缺數值 trackA.render.${k}`);
    for (const k of RenderState.JITTER_TIERS) if (!p || !p.hitstopJitterPx || !ok(p.hitstopJitterPx[k])) bad.push(`缺數值 trackA.render.hitstopJitterPx.${k}`);
    if (p && ok(p.holdRampSec) && p.holdRampSec <= 0) bad.push('trackA.render.holdRampSec 要 > 0');
    if (p && ok(p.landSquashSec) && p.landSquashSec <= 0) bad.push('trackA.render.landSquashSec 要 > 0');
    if (p && ok(p.wallSquashSec) && p.wallSquashSec <= 0) bad.push('trackA.render.wallSquashSec 要 > 0');
    for (const k of ['stretchMax', 'landSquashMax']) if (p && ok(p[k]) && (p[k] < 0 || p[k] >= 1)) bad.push(`trackA.render.${k} 要在 0～1 之間（不含 1）`);
    for (const k of ['stretchSpeed', 'landSquashSpeed']) if (p && ok(p[k]) && p[k] <= 0) bad.push(`trackA.render.${k} 要 > 0`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.render; },

  // 主狀態 → 動畫狀態（ClashFreeze、KO、跳躍另外看情況）
  BY_STATE: Object.freeze({
    Idle: 'IDLE', Run: 'RUN', Jump: 'JUMP_RISE', WallJump: 'JUMP_RISE', AirFall: 'JUMP_FALL', DoubleJump: 'DOUBLE_JUMP', WallSlide: 'WALL_SLIDE', DashOmni: 'DASH_OMNI',
    AttackNormal: 'ATTACK_LIGHT', AttackHeavy: 'ATTACK_HEAVY', AttackUpLight: 'ATTACK_UP_LIGHT', AttackUpHeavy: 'ATTACK_UP_HEAVY', AttackDiveSmash: 'ATTACK_DIVE_SMASH',
    ChargeHold: 'CHARGE_HOLD', ChargeBroken: 'CHARGE_BROKEN', Guard: 'GUARD', Dodge: 'DODGE',
    GrabStartup: 'GRAB_STARTUP', CarryOpponent: 'CARRY_MOVE', CarryDashDrag: 'CARRY_DASH_DRAG', ThrowRelease: 'THROW_RELEASE',
    Hitstun: 'HITSTUN', LaunchFly: 'LAUNCH_FLY', WallEmbedded: 'WALL_EMBEDDED', Grabbed: 'GRABBED', Knockdown: 'KNOCKDOWN',
    ClashRecoil: 'CLASH_LOSE_STAGGER',
  }),
  clashInfo(f) {
    const M = f.g && f.g.clashManager;
    return M && M.renderInfo ? M.renderInfo(f) : { clashRound: 0, clashAdvantage: 0, clashTell: null, pose: null };
  },
  animOf(f, info = RenderState.clashInfo(f)) {
    const s = f.sm.state;
    if (s === 'ClashFreeze') {
      if (info.pose === 'WIN_PUSH') return 'CLASH_WIN_PUSH';
      if (info.pose === 'LOSE_STAGGER') return 'CLASH_LOSE_STAGGER';
      return info.clashTell ? `CLASH_TELL_${info.clashTell}` : 'CLASH_IDLE';
    }
    if (s === 'KO') return f.onGround ? 'KNOCKDOWN' : 'LAUNCH_FLY';
    const a = RenderState.BY_STATE[s];
    if (!a) throw new Error(`RenderState：主狀態 ${s} 沒有對應的動畫狀態`);
    return a;
  },

  // 已過 done 秒、還剩 left 秒 → 0～1
  prog(done, left) { done = Math.max(0, done); left = Math.max(0, left); return done + left > 0 ? clamp(done / (done + left), 0, 1) : 1; },
  ramp(t, P = RenderState.P()) { return clamp(t / P.holdRampSec, 0, 1); },
  carryProg(h) { return h && h.grabTarget ? RenderState.prog(h.g.time - (h.grabAt ?? h.g.time), h.grabUntil - h.g.time) : 1; },
  normalized(f, anim, level, info, P = RenderState.P()) {
    const st = f._st, t = f.stT, m = f.move, F = C.F, R = RenderState;
    switch (anim) {
      case 'ATTACK_LIGHT': case 'ATTACK_HEAVY': case 'ATTACK_UP_LIGHT': case 'ATTACK_UP_HEAVY': case 'ATTACK_DIVE_SMASH':
        return m ? clamp(m.t / Math.max(1e-6, m.d.st + m.d.ac + m.d.rc), 0, 1) : 1;
      case 'CHARGE_HOLD': return level;
      case 'DASH_OMNI': case 'DODGE': return st === 'chase' ? R.ramp(t, P) : R.prog(t, f.dashT);
      case 'HITSTUN': case 'CHARGE_BROKEN': return R.prog(t, f.hitstun);
      case 'LAUNCH_FLY': return st === 'tech' ? clamp(t / 0.10, 0, 1) : st === 'ko' ? R.ramp(f.sm.t, P) : R.prog(t, f.hitstun);
      case 'GUARD': return st === 'blockstun' ? R.prog(t, f.hitstun) : st === 'parry' ? clamp(t / 0.2, 0, 1) : R.ramp(t, P);
      case 'GRAB_STARTUP': return st === 'grabStart' ? clamp(t / Grab.startupSec(), 0, 1) : R.ramp(t, P);
      case 'CARRY_MOVE': case 'CARRY_DASH_DRAG': return R.carryProg(f);
      case 'GRABBED': return R.carryProg(f.grabbedBy);
      case 'THROW_RELEASE': return clamp(t / TUNE.trackA.cancel.throwRecoverySec, 0, 1);
      case 'WALL_EMBEDDED': return clamp(t / Grab.embedMaxSec(), 0, 1);
      case 'KNOCKDOWN': {
        const all = C.KNOCKDOWN_T + C.GETUP_T;
        return st === 'getup' ? clamp((C.KNOCKDOWN_T + t) / all, 0, 1) : st === 'ko' ? R.ramp(f.sm.t, P) : clamp(t / all, 0, 1);
      }
      case 'CLASH_IDLE': case 'CLASH_TELL_POWER': case 'CLASH_TELL_SPEED': case 'CLASH_TELL_COUNTER': case 'CLASH_WIN_PUSH': {
        const M = f.g.clashManager, c = M && M.active;
        return c ? clamp(c.t / M.windowSec, 0, 1) : 1;
      }
      case 'CLASH_LOSE_STAGGER': {
        const M = f.g.clashManager, c = M && M.active;
        if (f.sm.state === 'ClashFreeze') return c ? clamp(c.t / M.windowSec, 0, 1) : 1;
        return clamp(t / (st === 'recoil' ? 0.17 : C.CLASH.RUSH_END), 0, 1);   // 互抓彈開 0.17 秒（fighter.js recoil）；對撞彈開到 RUSH_END
      }
      case 'RUN': { const ph = (f.walkPh || 0) / (Math.PI * 2); return clamp(ph - Math.floor(ph), 0, 1); }
      case 'JUMP_RISE': return clamp(1 + f.vy / F.JUMP, 0, 1);
      case 'DOUBLE_JUMP': return clamp(1 + f.vy / F.AIR_JUMP, 0, 1);
      case 'JUMP_FALL': return clamp(f.vy / C.MAX_FALL, 0, 1);
      default: return R.ramp(f.sm.t, P);   // IDLE、WALL_SLIDE
    }
  },

  chargeLevel(f) {
    if (f.sm.state === 'ChargeHold') return clamp(f.charge / C.CHARGE.CAP[f.tier], 0, 1);
    if (f.move && f.state === 'attack') return clamp(f.move.level || 0, 0, 1);
    return 0;
  },
  aimAngle(f) {
    const a = f.move && f.move.aim, c = f.c;
    let x = a ? a.x : c.dirX(), y = a ? a.y : Number(c.held('down')) - Number(c.held('up'));
    if (!x && !y) x = f.facing < 0 ? -1 : 1;
    return Math.atan2(y, x);
  },
  // game.hitstop 記的層；沒給就照頓幀秒數換算（3／8／12／16／20 幀分層）
  tierOfSec(s, t = TUNE) {
    const f = s * 60, e = 1e-6, F = t.impact.hitstopFrames, T = V44.HITSTOP_TIER;
    return f <= F.light + e ? T.LIGHT : f <= F.heavy + e ? T.HEAVY : f <= F.chargeMid + e ? T.CHARGE_MID : f < F.finisherMax - e ? T.CHARGE_FULL : T.FINISHER;
  },
  hitstop(f, P = RenderState.P()) {
    const g = f.g, on = (g.hitstopT || 0) > 0;
    if (!on) return { isHitstop: false, hitstopTier: V44.HITSTOP_TIER.NONE, hitstopJitter: 0 };
    const tier = g.hitstopTier || RenderState.tierOfSec(g.hitstopSec || g.hitstopT);
    const target = g.hitstopTarget ?? -1;
    return { isHitstop: true, hitstopTier: tier, hitstopJitter: P.hitstopJitterPx[tier] * (target < 0 || target === f.idx ? 1 : P.hitstopJitterOtherScale) };
  },
  AIRBORNE: new Set(['JUMP_RISE', 'JUMP_FALL', 'DOUBLE_JUMP']),
  squash(f, anim, P = RenderState.P()) {
    // 物理參數表：撞牆瞬間沿法線壓扁（X 0.55、Y 1.40），wallSquashSec（90 ms）內線性彈回
    const sinceWall = f.g.time - (f.wallAt ?? -Infinity);
    if (sinceWall >= 0 && sinceWall < P.wallSquashSec) {
      const k = 1 - sinceWall / P.wallSquashSec;
      return { squashX: 1 + (P.wallSquashX - 1) * k, squashY: 1 + (P.wallSquashY - 1) * k };
    }
    const since = f.g.time - (f.landAt ?? -Infinity);
    let y = 1;
    if (f.onGround && since >= 0 && since < P.landSquashSec) y = 1 - P.landSquashMax * clamp((f.landSp || 0) / P.landSquashSpeed, 0, 1) * (1 - since / P.landSquashSec);
    else if (!f.onGround && RenderState.AIRBORNE.has(anim)) y = 1 + P.stretchMax * clamp(Math.abs(f.vy) / P.stretchSpeed, 0, 1);
    return { squashX: 1 / y, squashY: y };
  },

  build(f) {
    const P = RenderState.P(), info = RenderState.clashInfo(f), anim = RenderState.animOf(f, info), level = RenderState.chargeLevel(f);
    return V44.make.renderState({
      id: f.idx, x: f.x, y: f.y, vx: f.vx, vy: f.vy, facing: f.facing, aimAngle: RenderState.aimAngle(f),
      animState: anim, stateTime: f.sm.t, stateNormalized: RenderState.normalized(f, anim, level, info, P),
      chargeLevel: level, damageLevel: f.damageLevel,
      ...RenderState.hitstop(f, P), ...RenderState.squash(f, anim, P),
      battleMomentum: Momentum.normalized(f),
      clashRound: info.clashRound, clashAdvantage: clamp(info.clashAdvantage, -2, 2), clashTell: info.clashTell,
    });
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(RenderState.validate);
