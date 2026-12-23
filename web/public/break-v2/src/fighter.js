'use strict';
// =====================================================================
// 鬥士本體：三鍵長短按操作（J 攻／K 術／L 防）、零戰勢開場 100% 力量、
//   掃掠 CCD 碰撞（高速不穿牆）、撞牆反彈／穿樓、自動受身、程序化動漫骨架
// =====================================================================
const NULL_CTRL = { held: () => false, pressed: () => false, dirX: () => 0, dirY: () => 0, update() {} };

// 骨架姿勢：[hipX, hipY, torsoLean, headTilt, armFarUpper, armFarFore, armNearUpper, armNearFore, legFarThigh, legFarShin, legNearThigh, legNearShin]
const POSES = {
  idle:    [0, 0, 8, -4, 24, 132, 48, 118, -16, -24, 22, 8],
  run:     [5, 5, 28, -14, -40, 62, 58, 130, -32, -52, 42, 4],
  jump:    [0, -4, 12, -8, -32, 65, 65, 138, -24, -76, 36, -26],
  fall:    [0, 0, 6, 4, -55, 42, 76, 122, -14, -48, 28, -20],
  dodge:   [10, 12, 44, -22, -62, 35, -38, 60, -46, -72, 38, -10],
  chase:   [12, 6, 54, -28, -68, 25, 84, 102, -55, -70, -24, -55],
  block:   [-4, 4, -6, 6, 52, 165, 68, 152, -20, -24, 26, 6],
  chargeA: [-10, 14, 22, -10, -54, 40, -68, 16, -34, -42, 38, 8],
  chargeK: [-4, 8, -8, -12, 84, 145, -72, -110, -26, -32, 32, 6],
  jab1W:   [-4, 4, 4, 0, 20, 125, -42, 55, -22, -30, 26, 8],
  jab1A:   [10, 2, 24, -10, -36, 50, 96, 98, -30, -40, 36, 4],
  jab2W:   [-6, 4, -8, 2, -48, 42, 36, 132, -24, -28, 30, 6],
  jab2A:   [12, 2, 30, -14, 98, 96, -42, 42, -36, -44, 40, 4],
  heavyW:  [-14, 14, 18, -6, -45, 50, -78, 12, -38, -44, 42, 6],
  heavyA:  [18, 4, 42, -18, -56, 32, 108, 104, -46, -54, 48, 2],
  upperW:  [-6, 16, 26, -8, -30, 60, -22, 68, -36, -58, 40, -4],
  upperA:  [6, -12, -14, -22, -44, 45, 164, 168, -20, -44, 34, -22],
  airKickW:[-4, 0, -14, 4, -36, 50, 44, 120, -30, -82, 28, -55],
  airKickA:[10, -2, -22, 8, -48, 32, 56, 118, -38, -68, 92, 88],
  smashW:  [0, -8, -16, -10, 145, 162, 152, 166, -26, -68, 28, -50],
  smashA:  [10, 12, 48, 14, 58, 42, 64, 48, -34, -56, 36, -18],
  hit:     [-12, 4, -32, 20, -52, 20, 68, 95, -24, -36, 28, -10],
  tumble:  [0, 0, -48, 24, -68, 12, 92, 62, -48, -72, 46, -28],
  down:    [0, 36, -82, 10, -70, -40, 20, 40, -10, -20, 12, 4],
  // 地葬操岩系（EARTH）專屬誇張骨架姿勢（純視覺層，不影響物理判定）
  earthPrep:          [-6, 4, -10, 4, -20, 60, -30, 50, -18, -26, 78, -22],
  earthStompLift:     [6, 15, -18, -24, 158, 174, 166, 178, -38, -46, 46, 6],
  earthBarrageHold:   [-2, 12, 8, -10, -78, -42, 78, 118, -32, -38, 34, 8],
  earthBarragePoint:  [12, 2, 26, -14, -64, 10, 96, 98, -34, -44, 42, 4],
  earthAirPoint:      [0, -4, -14, 6, -68, 22, 92, 96, -28, -72, 26, -42],
  earthVaultCompress: [2, 10, 18, -8, -42, 40, 48, 120, -46, -88, 32, -16],
  earthVaultFlip:     [4, -10, 34, -16, -58, 28, 74, 140, -52, -108, 66, -82],
  earthPunchRock:     [14, 3, 30, -12, -52, 28, 102, 104, -36, -44, 42, 2],
};
const BONES = { hip: 44, torso: 25, upper: 16, fore: 15, thigh: 20, shin: 20, headR: 9 };

class Fighter {
  constructor(g, idx, charId) {
    this.g = g;
    this.idx = idx;
    // 隊伍：1v1 時 0／1；2v2 陣列排法 [隊1-A, 隊2-A, 隊1-B, 隊2-B] → idx % 2
    this.team = idx % 2;
    this.ctrl = NULL_CTRL;
    this.c = NULL_CTRL;
    this.J = {};
    this.after = [];
    this.tails = [];
    this.activeModifiers = [];
    this.baseConfig = null;
    this.resolvedConfig = null;
    this.setChar(charId);
  }
  cfg() {
    return this.resolvedConfig || recomputeResolvedConfig(this);
  }
  setChar(id) {
    this.charId = id;
    recomputeResolvedConfig(this);
  }
  // 對手：1v1 維持原本 fighters[1 - idx]；2v2 鎖定「最近的存活敵人」（全滅時取最近的敵人）
  get opp() {
    const fs = this.g.fighters;
    if (fs.length <= 2) return fs[1 - this.idx];
    let best = null, bestD = Infinity, anyBest = null, anyD = Infinity;
    for (const f of fs) {
      if (f === this || f.team === this.team) continue;
      const d = Math.abs(f.x - this.x) + Math.abs(f.y - this.y) * 0.6;
      if (d < anyD) { anyD = d; anyBest = f; }
      if (!f.ko && d < bestD) { bestD = d; best = f; }
    }
    return best || anyBest;
  }
  get allies() { return this.g.fighters.filter(f => f !== this && f.team === this.team); }
  get name() { return this.ch.name; }

  reset(x, facing) {
    const g = this.g, w = g.world;
    const RC = recomputeResolvedConfig(this);
    this.x = x;
    this.y = w.surfaceY(x, w.groundY - 200);
    this.vx = 0; this.vy = 0;
    this.w = 28; this.h = 88;
    this.facing = facing;
    this.onGround = true; this.wasGround = true;
    this.hp = RC.combat.hp;
    this.hpGhost = this.hp;
    const CK = RC.combat.chakra;
    const infCk = getLiveConfigFlag(this, g, 'combat.chakra.trainingInfiniteChakra', !!(CK && CK.trainingInfiniteChakra));
    this.chakra = CK ? (g.playMode === 'practice' && infCk ? CK.max : CK.start) : 100;
    this.chakraFlashT = 0;
    this.ko = false;
    this.state = 'idle';
    this.stT = 0;
    this.move = null;
    this.comboStep = 0;
    this.comboResetT = 0;
    this.comboHitCount = 0;
    this.recentMoves = [];
    // 蓄力狀態（開場即 100% 解放，無戰勢限制）
    this.chargeKind = null; // 'attack' | 'skill' | null
    this.chargeT = 0;
    this.chargeU = 0;
    this.lastCue = 0;
    this.chargePulseT = 0;
    this.chargeSoundT = 0;
    // 按鍵長短按追蹤（J 攻 / K 術 / L 防 / Shift 衝刺 / E 互動 / W 跳躍）
    this.jDown = false; this.jHoldT = 0; this.jConsumed = false;
    this.kDown = false; this.kHoldT = 0; this.kConsumed = false;
    this.lDown = false; this.lHoldT = 0; this.lConsumed = false;
    this.dDown = false; this.dHoldT = 0; this.dConsumed = false;
    this.eDown = false; this.eHoldT = 0; this.eConsumed = false;
    this.wDown = false; this.wHoldT = 0; this.wConsumed = false;
    // 防禦、閃避、追擊、受擊、減速、流星衝撞、滯空懸停、0ms 預備姿態
    this.blockStart = -9;
    this.blockHoldT = 0;
    this.dodgeT = 0; this.dodgeCd = 0; this.skillCd = 0; this.chaseCd = 0;
    this.skillCancelT = 0;
    this.meteorActive = false; this.meteorU = 0; this.meteorHit = false;
    this.airHoverT = 0;
    this.preSquat = 0;
    this.superJumpActive = false;
    this.chaseT = 0;
    this.invuln = 0;
    this.hitstun = 0;
    this.slowT = 0;
    this.launched = false;
    this.launchT = 0;
    this.bounces = 0;
    this.spin = 0; this.spinV = 0; this.rot = 0;
    this.coyote = 0; this.airJumps = 1; this.jumpCutArmed = false;
    this.flash = 0; this.squashX = 1; this.squashY = 1; this.squashT = 0;
    this.earthPose = null;
    // 斷肢布娃娃跌倒物理狀態（tripCd 防連跌卡死；_ragJoint / _ragJointV 模擬四肢軟癱擺盪）
    this.ragdoll = null;
    this.tripCd = 0;
    this._ragJoint = new Float32Array(12);
    this._ragJointV = new Float32Array(12);
    // 脫戰自動回血與白血（可回復血量）系統
    this.outOfCombatTimer = 0;
    this.recoverableHp = 0;
    this.isRegenerating = false;
    this.regenInterruptFlash = 0;
    this.regenSparkT = 0;
    // V4.4 物理動能 Combo 追蹤狀態與防無限連倍率
    this.comboState = {
      count: 0, dmg: 0, maxSpeed: 0,
      tags: [], lastTag: '',
      active: false, settleT: 0, graceT: 0,
      popT: 0, hasFinisher: false, scalingLevel: 0,
    };
    this.comboScalingLevel = 0;
    this.finisherImmunity = false;
    this.justTeched = false;
    this.walkPh = 0; this.after.length = 0; this.afterT = 0;
    this.pose = POSES.idle.slice();
    this.solve();
    this.initTails();
  }

  // 重置脫戰計時（受傷、格擋、拼拳、撞牆、主動命中對手時呼叫）
  markCombat(interrupted = false) {
    if (interrupted && (this.isRegenerating || this.recoverableHp > 0)) {
      this.regenInterruptFlash = 0.24;
    }
    this.outOfCombatTimer = 0;
    this.isRegenerating = false;
  }

  // 高速撞牆貫穿 / 滿蓄 TRUE OVERDRIVE / 拼拳敗北：直接蒸發所有殘留白血
  evaporateGreyHealth() {
    if (this.recoverableHp > 0 || this.isRegenerating) this.regenInterruptFlash = 0.28;
    this.recoverableHp = 0;
    this.outOfCombatTimer = 0;
    this.isRegenerating = false;
  }

  stepOutOfCombatRegen(dt) {
    const g = this.g, RC = this.cfg(), R = RC.combat.regen;
    if (this.regenInterruptFlash > 0) this.regenInterruptFlash = Math.max(0, this.regenInterruptFlash - dt);
    if (!R || this.ko || g.mode === 'ko') { this.isRegenerating = false; return; }
    // 訓練模式木樁維持原本自動回滿邏輯，不與脫戰回血衝突
    this.stepChakra(dt);
    if (g.playMode === 'practice' && this.idx === 1) return;
    const maxHp = RC.combat.hp;
    this.outOfCombatTimer += dt;
    const greyOnly = getLiveConfigFlag(this, g, 'combat.regen.regenGreyHealthOnly', R.regenGreyHealthOnly);
    const capHp = greyOnly ? Math.min(maxHp, this.hp + this.recoverableHp) : maxHp;
    // 喘口氣：離對手夠遠、或躲到牆／建築後面看不到 → 更快開始回、回得更快（逼對手追進來，形成拉扯）
    const o = this.opp;
    const safe = !!(R.safeDistPx && o && !o.ko && (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) * 0.5 >= R.safeDistPx || this.hiddenFromOpp()));
    this.regenSafe = safe;
    const delay = R.regenDelaySec * (safe ? (R.safeDelayMult || 1) : 1);
    const rateMul = safe ? (R.safeRegenMult || 1) : 1;
    if (this.outOfCombatTimer >= delay && this.hp < capHp - 0.01) {
      if (!this.isRegenerating) {
        this.isRegenerating = true;
        g.impactVfx?.onElement('bloom', this.x, this.y-40);
        if (g.sfx && g.sfx.regenStart) g.sfx.regenStart();
      }
      const heal = Math.min(maxHp * R.regenRatePerSec * rateMul * dt, capHp - this.hp);
      this.hp = Math.min(maxHp, this.hp + heal);
      if (this.recoverableHp > 0) this.recoverableHp = Math.max(0, this.recoverableHp - heal);
      if (this.hp >= capHp - 0.01) {
        this.hp = Math.min(maxHp, capHp);
        this.isRegenerating = false;
      }
      // 脫戰回血柔和光點（0 震動、無狀聲詞，偶爾飄出 2~3 顆細微上升光點）
      this.regenSparkT -= dt;
      if (this.regenSparkT <= 0 && g.particles) {
        this.regenSparkT = safe ? 0.2 : 0.36;
        const cnt = 2 + Math.floor(Math.random() * 2) + (safe ? 2 : 0);
        for (let k = 0; k < cnt; k++) {
          g.particles.spawn(PK.GLOW, this.x + rnd(-18, 18), this.y - rnd(14, 72), rnd(-12, 12), -rnd(42, 78), rnd(0.45, 0.72), rnd(1.8, 3.0), '#7dffca');
        }
      }
    } else if (this.hp >= capHp - 0.01) {
      this.isRegenerating = false;
    }
  }

  // 斷肢移動、蓄力與布娃娃失衡限制（缺單腿跛行易絆倒、缺雙腿匍匐無法跳躍、缺雙臂無法抓摔）
  getLimbPenalty() {
    if (!this.limbs) {
      return { run: 1, jump: 1, dash: 1, charge: 1, blockPush: 1, missingLegs: 0, missingArms: 0, crawl: false, noGrab: false };
    }
    const mLegs = (this.limbs.leftLeg === false || this.limbs.leftLeg === 0 ? 1 : 0)
      + (this.limbs.rightLeg === false || this.limbs.rightLeg === 0 ? 1 : 0);
    const mArms = (this.limbs.leftArm === false || this.limbs.leftArm === 0 ? 1 : 0)
      + (this.limbs.rightArm === false || this.limbs.rightArm === 0 ? 1 : 0);
    const legRun = mLegs >= 2 ? 0.30 : mLegs === 1 ? 0.68 : 1.0;
    const armRun = mArms >= 2 ? 0.88 : mArms === 1 ? 0.95 : 1.0;
    return {
      run: legRun * armRun,
      jump: mLegs >= 2 ? 0.0 : mLegs === 1 ? 0.74 : 1.0,
      dash: mLegs >= 2 ? 0.38 : mLegs === 1 ? 0.76 : 1.0,
      charge: mArms >= 2 ? 0.65 : mArms === 1 ? 0.82 : 1.0,
      blockPush: mArms >= 2 ? 1.85 : mArms === 1 ? 1.45 : 1.0,
      missingLegs: mLegs,
      missingArms: mArms,
      crawl: mLegs >= 2,
      noGrab: mArms >= 2,
    };
  }

  // 觸發真實跌倒「布娃娃模式」：角色失衡撲摔滾翻、四肢關節軟癱甩動
  triggerRagdoll(dir = this.facing, dur = 0.58, spinImpulse = 9.2, slideSpeed = null) {
    if (this.ko) return;
    const g = this.g;
    const d = sgn(dir || this.facing || 1);
    this.chargeKind = null; this.chargeT = 0; this.chargeU = 0;
    this.meteorActive = false; this.move = null;
    this.setState('ragdoll');
    this.ragdoll = {
      t: 0,
      maxT: dur,
      ang: this.rot || 0,
      angV: d * spinImpulse,
      flopDir: d,
      bounced: false,
    };
    if (slideSpeed !== null) {
      this.vx = d * slideSpeed;
    } else if (Math.abs(this.vx) < 220) {
      this.vx = d * 280;
    }
    if (this.onGround) {
      this.vy = -145;
      this.onGround = false;
    }
    this.tripCd = Math.max(this.tripCd || 0, 1.9);
    // 給 12 關節一記隨機方向軟癱甩動角速度
    if (this._ragJoint && this._ragJointV) {
      for (let i = 0; i < 12; i++) {
        this._ragJoint[i] = 0;
        this._ragJointV[i] = ((i % 2 ? 1 : -1) * (140 + (i * 23) % 120)) * d;
      }
    }
    if (g && g.dustBurst) g.dustBurst(this.x, this.y, 7, 0.6, -d);
    if (g && g.sfx && g.sfx.ragdollThud) g.sfx.ragdollThud(0.8);
  }

  // 2 分鐘漸進加速「按住防禦聚氣」查克拉速率（開局嚴控：0~30s: 7/s → 30~60s: 14/s → 60~90s: 28/s → 90~120s: 60/s）
  getChakraRegenRate() {
    const g = this.g, RC = this.cfg(), CK = RC.combat.chakra;
    if (!CK) return 100;
    const infCk = getLiveConfigFlag(this, g, 'combat.chakra.trainingInfiniteChakra', !!CK.trainingInfiniteChakra);
    if (g.playMode === 'practice' && infCk) return 999;
    const dur = Math.max(30, RC.combat.matchDurationSec || 120);
    const dbgElapsed = getLiveConfigFlag(this, g, 'combat.chakra.debugElapsedOverride', CK.debugElapsedOverride);
    const rawElapsed = (dbgElapsed >= 0) ? dbgElapsed : (g.matchElapsed || 0);
    const t = clamp(rawElapsed / dur, 0, 1); // 0 ~ 1 對應 0:00 ~ 2:00
    if (t < 0.25) return 7;
    if (t < 0.50) return lerp(7, 14, (t - 0.25) / 0.25);
    if (t < 0.75) return lerp(14, 28, (t - 0.50) / 0.25);
    return lerp(28, 60, (t - 0.75) / 0.25);
  }

  stepChakra(dt) {
    const g = this.g, RC = this.cfg(), CK = RC.combat.chakra;
    if (!CK) return;
    if (this.chakraFlashT > 0) this.chakraFlashT = Math.max(0, this.chakraFlashT - dt);
    if (this.ko) return;
    const infCk = getLiveConfigFlag(this, g, 'combat.chakra.trainingInfiniteChakra', !!CK.trainingInfiniteChakra);
    const inf = g.playMode === 'practice' && infCk;
    const guardOnly = CK.guardOnlyRegen !== false;
    // 防禦按住（state === 'block'）才可以聚氣恢復查克拉！
    if (inf || !guardOnly || this.state === 'block') {
      const rate = this.getChakraRegenRate();
      const prev = this.chakra ?? CK.start;
      this.chakra = Math.min(CK.max, prev + rate * dt);
      if (!inf && this.state === 'block' && this.chakra < CK.max && g.particles && Math.random() < dt * 12) {
        g.particles.spawn(PK.GLOW, this.x + rnd(-22, 22), this.y - rnd(8, 36), rnd(-14, 14), -rnd(75, 135), rnd(0.22, 0.42), rnd(1.8, 3.0), this.ch ? this.ch.color2 : '#7ff3ff');
      }
    }
  }

  gainChakra(amt) {
    const CK = this.cfg().combat.chakra;
    if (!CK || !(amt > 0)) return;
    this.chakra = Math.min(CK.max, (this.chakra ?? CK.start) + amt);
  }

  spendChakra(cost) {
    const g = this.g, CK = this.cfg().combat.chakra;
    if (!CK || !(cost > 0)) return true;
    const infCk = getLiveConfigFlag(this, g, 'combat.chakra.trainingInfiniteChakra', !!CK.trainingInfiniteChakra);
    if (g.playMode === 'practice' && infCk) return true;
    if ((this.chakra ?? 0) + 1e-6 < cost) {
      this.chakraFlashT = 0.28;
      if (g.sfx && g.sfx.noChakra) g.sfx.noChakra();
      else if (g.sfx && g.sfx.whoosh) g.sfx.whoosh(0.28);
      return false;
    }
    this.chakra = Math.max(0, this.chakra - cost);
    return true;
  }

  charging() {
    return this.state === 'chargeAttack' || this.state === 'chargeSkill'
      || this.state === 'chargeJump' || this.state === 'chargeDash' || this.state === 'chargeThrow';
  }
  isOvercharge() { return this.ch && this.ch.archetype === 'OVERCHARGE'; }
  isPrism() { return this.charId === 'prism' || (this.ch && this.ch.archetype === 'PRISM'); }
  triggerThermalMomentum() {
    if (!this.isOvercharge() && !this.graftThermal) return; // graftThermal＝賭場嫁接「熱機反應爐」
    const BK = this.cfg().allKeyCharge;
    this.thermalT = Math.max(this.thermalT || 0, BK.thermalMomentumSec || 2.8);
  }
  hasLightArmor() {
    if (!this.isOvercharge() || !this.charging()) return false;
    const BK = this.cfg().allKeyCharge;
    const delay = (this.thermalT || 0) > 0 ? (BK.thermalArmorDelaySec ?? 0.05) : (BK.lightArmorDelaySec ?? 0.25);
    return (this.chargeT || 0) >= delay;
  }
  body() { return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h }; }
  // 腳底這一點站得住嗎：門／柱子隔間（oneWay 2）只擋被打飛的人；正在往下穿樓板時單向板不算
  standSolidAt(x, y) {
    const w = this.g.world, c = Math.floor(x / w.cell), r = Math.floor(y / w.cell);
    if (!w.solidCell(c, r)) return false;
    if (!w.inside(c, r)) return true;
    const ow = w.oneWay[r * w.cols + c], pass = !this.launched && !this.ko;
    if (ow === 2 && pass) return false;
    if (ow === 1 && pass && this.dropT > 0) return false;
    return true;
  }
  standingOnOneWay() {
    const w = this.g.world, c = Math.floor(this.x / w.cell), r = Math.floor((this.y + 1) / w.cell);
    return w.inside(c, r) && w.mat[r * w.cols + c] !== 0 && w.oneWay[r * w.cols + c] === 1;
  }
  // 對手看不到我（中間隔著牆／建築）：脫戰回血的「躲起來喘口氣」
  hiddenFromOpp() {
    const o = this.opp, w = this.g.world; if (!o) return false;
    const ax = this.x, ay = this.y - 50, bx = o.x, by = o.y - 50, n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 12));
    for (let k = 1; k < n; k++) {
      const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n, c = Math.floor(x / w.cell), r = Math.floor(y / w.cell);
      if (!w.inside(c, r)) continue;
      const i = r * w.cols + c;
      if (w.mat[i] && w.mat[i] !== MAT.GLASS && w.oneWay[i] !== 1) return true;
    }
    return false;
  }
  hurtbox() {
    const sc = this.colossusScale || 1;
    if (this.state === 'knockdown' || this.state === 'ko' || (this.state === 'ragdoll' && this.onGround)) {
      return { x: this.x - 40 * sc, y: this.y - 26 * sc, w: 80 * sc, h: 26 * sc };
    }
    const w = (this.w + 8) * sc, h = this.h * sc;
    return { x: this.x - w / 2, y: this.y - h, w, h };
  }
  hitbox() {
    const m = this.move;
    if (!m || this.state !== 'attack' || !m.activeOn || m.t >= m.d.st + m.d.ac) return null;
    const sc = 1 + (m.chargeU || 0) * 0.42;
    const w = m.d.reach * sc, h = m.d.h * sc;
    const cx = this.x + this.facing * (w * 0.46), cy = this.y - 46 + (m.d.dive ? 14 : m.d.rise ? -14 : 0);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  // 寬容拼拳判定盒：涵蓋出招前搖、判定中與收招初期（±clashWindowSec），並外擴 26px 讓對拳更好觸發
  clashBox() {
    const m = this.move;
    if (!m || this.state !== 'attack' || m.clashed) return null;
    const RC = this.cfg();
    const win = (RC && RC.combat && RC.combat.clashWindowSec) || 0.16;
    if (m.t < Math.max(0, m.d.st - win) || m.t > m.d.st + m.d.ac + win * 0.6) return null;
    const sc = 1 + (m.chargeU || 0) * 0.42;
    const w = m.d.reach * sc + 30, h = m.d.h * sc + 26;
    const cx = this.x + this.facing * (w * 0.42), cy = this.y - 46 + (m.d.dive ? 14 : m.d.rise ? -14 : 0);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  setState(s) {
    if (this.state !== s) { this.state = s; this.stT = 0; }
    if (!this.charging()) { this.chargeKind = null; this.chargeT = 0; this.chargeU = 0; this.lastCue = 0; this.airHoverT = 0; }
    if (s !== 'block') this.blockHoldT = 0;
    if (s !== 'dodge') { this.meteorActive = false; this.meteorHit = false; }
    if (s !== 'air') this.superJumpActive = false;
    if (this.puppetTarget && (s === 'hitstun' || s === 'launched' || s === 'ragdoll' || s === 'knockdown' || s === 'ko')) {
      this.puppetTarget.controlledT = 0;
      this.puppetTarget = null;
    }
  }
  faceOpp() { const o = this.opp; if (o && Math.abs(o.x - this.x) > 8) this.facing = sgn(o.x - this.x); }

  // ---------------- 主更新 ----------------
  update(dt) {
    const g = this.g, RC = this.cfg(), M = RC.movement, INP = RC.input;
    const BK = RC.allKeyCharge;
    const jumpReqDown = getLiveConfigFlag(this, g, 'characters.breaker.allKeyCharge.jumpChargeRequiresDown', BK.jumpChargeRequiresDown);
    const tapSec = (BK.tapThresholdMs || 110) / 1000;
    const holdSec = this.isOvercharge() ? tapSec : INP.holdThresholdSec;
    this.stT += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.dodgeCd > 0) this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt);
    if (this.skillCancelT > 0) this.skillCancelT = Math.max(0, this.skillCancelT - dt);
    if (this.chaseCd > 0) this.chaseCd = Math.max(0, this.chaseCd - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    if (this.dropT > 0) this.dropT = Math.max(0, this.dropT - dt);
    if (this.thermalT > 0) {
      this.thermalT = Math.max(0, this.thermalT - dt);
      if (Math.random() < dt * 10 && g.particles) {
        g.particles.spawn(PK.DUST, this.x + rnd(-14, 14), this.y - rnd(24, 72), rnd(-24, 24), -rnd(75, 130), 0.34, rnd(3.5, 6), '#f5f8ff', 0.35);
      }
    }
    if (this.prismPierceT > 0) this.prismPierceT = Math.max(0, this.prismPierceT - dt);
    if (!this.launched && this.prismMirrorHits) this.prismMirrorHits = 0;
    if (this.comboResetT > 0) { this.comboResetT -= dt; if (this.comboResetT <= 0) this.comboStep = 0; }
    this.stepOutOfCombatRegen(dt);
    this.hpGhost = this.hpGhost > this.hp ? Math.max(this.hp, this.hpGhost - dt * 260) : this.hp;
    this.c = g.inputLock ? NULL_CTRL : this.ctrl;
    this.coyote = this.onGround ? M.coyoteSec : Math.max(0, this.coyote - dt);

    // 追蹤 J / K / L / Shift(dash) / E(interact) / W(jump) 點按與長按
    const jH = this.c.held('attack'), kH = this.c.held('skill'), lH = this.c.held('defend');
    const dH = this.c.held('dash'), eH = this.c.held('interact'), wH = this.c.held('jump');
    let jTap = false, kTap = false, lTap = false, dTap = false, eTap = false, wTap = false;
    let lJust = false;
    if (jH) { if (!this.jDown) { this.jDown = true; this.jHoldT = 0; this.jConsumed = false; } else this.jHoldT += dt; }
    else if (this.jDown) { if (!this.jConsumed && this.jHoldT < holdSec) jTap = true; this.jDown = false; this.jHoldT = 0; this.jConsumed = false; }

    if (kH) { if (!this.kDown) { this.kDown = true; this.kHoldT = 0; this.kConsumed = false; this.kPressDirY = this.c.dirY(); } else this.kHoldT += dt; }
    else if (this.kDown) { if (!this.kConsumed && this.kHoldT < INP.holdThresholdSec) kTap = true; this.kDown = false; this.kHoldT = 0; this.kConsumed = false; }
    // 按下與放開落在同一幀（快速點按）時 held 看不到，改讀輸入緩衝裡「按下那一刻」的方向
    if (!kH && !this.kDown) { const pe = this.c.pressed && this.c.pressed('skill', false); if (pe && pe.y) this.kPressDirY = pe.y; }

    if (lH) { if (!this.lDown) { this.lDown = true; this.lHoldT = 0; this.lConsumed = false; lJust = true; } else this.lHoldT += dt; }
    else if (this.lDown) { if (!this.lConsumed && this.lHoldT < INP.holdThresholdSec) lTap = true; this.lDown = false; this.lHoldT = 0; this.lConsumed = false; }

    if (dH) { if (!this.dDown) { this.dDown = true; this.dHoldT = 0; this.dConsumed = false; } else this.dHoldT += dt; }
    else if (this.dDown) { if (!this.dConsumed && this.dHoldT < tapSec) dTap = true; this.dDown = false; this.dHoldT = 0; this.dConsumed = false; }

    if (eH) { if (!this.eDown) { this.eDown = true; this.eHoldT = 0; this.eConsumed = false; } else this.eHoldT += dt; }
    else if (this.eDown) { if (!this.eConsumed && this.eHoldT < tapSec) eTap = true; this.eDown = false; this.eHoldT = 0; this.eConsumed = false; }

    if (wH) { if (!this.wDown) { this.wDown = true; this.wHoldT = 0; this.wConsumed = false; } else this.wHoldT += dt; }
    else if (this.wDown) { if (!this.wConsumed && this.wHoldT < tapSec) wTap = true; this.wDown = false; this.wHoldT = 0; this.wConsumed = false; }

    // 視覺先行分流（0ms 壓低預備姿勢消除遲鈍錯覺）
    const preJ = this.isOvercharge() && jH && !this.jConsumed && this.jHoldT < tapSec;
    const preD = this.isOvercharge() && dH && !this.dConsumed && this.dHoldT < tapSec;
    const preW = this.isOvercharge() && !jumpReqDown && this.onGround && wH && !this.wConsumed && this.wHoldT < tapSec;
    this.preSquat = (this.canAct() && (preJ || preD || preW)) ? 1 : 0;

    this.think(dt, { jH, kH, lH, dH, eH, wH, jTap, kTap, lTap, dTap, eTap, wTap, lJust, tapSec, holdSec });
    this.physics(dt);
    this.animate(dt);
  }

  canAct() {
    return this.state === 'idle' || this.state === 'run' || this.state === 'air';
  }

  think(dt, inp) {
    const g = this.g, c = this.c, RC = this.cfg(), INP = RC.input, M = RC.movement;
    const BK = RC.allKeyCharge;
    const jumpReqDown = getLiveConfigFlag(this, g, 'characters.breaker.allKeyCharge.jumpChargeRequiresDown', BK.jumpChargeRequiresDown);
    const isOC = this.isOvercharge();
    const dirX = c.dirX(), dirY = c.dirY();

    switch (this.state) {
      case 'idle': case 'run': case 'air': {
        // 百鬼之王「式神附身遙控」：操控期間 WASD 直接開鬼、J 撲咬、K 射飛彈回本體，S+E 或 L 立刻切回本體
        if (this.puppetTarget) {
          const ps = this.puppetTarget;
          const alive = g.abilities && g.abilities.shikigami && g.abilities.shikigami.includes(ps) && ps.hp > 0 && ps.life > 0 && ps.aiState !== 'missile';
          if (!alive) {
            this.puppetTarget = null;
          } else if ((dirY > 0 && inp.eTap) || inp.lTap || inp.lJust) {
            this.puppetTarget = null;
            ps.controlledT = 0;
            g.fx.ring(this.x, this.y - 44, 8, 52, 0.18, this.ch.color2, 2.5);
            break;
          } else if (inp.eTap && dirY <= 0 && g.abilities.cyclePuppetTarget && g.abilities.cyclePuppetTarget(this)) {
            break;
          } else {
            this.vx = approach(this.vx, 0, M.groundFriction * 1.4 * dt);
            this.facing = sgn(ps.x - this.x || this.facing);
            g.abilities.controlShikigami(this, ps, dt, dirX, dirY, inp);
            break;
          }
        }
        // 1. 即時反應型 L（OVERCHARGE）：方向鍵+L → 0ms 立即閃避；原地 L → 0ms 立即防禦（按住 > 110ms 開始蓄力鐵壁反震）
        if (isOC && inp.lJust) {
          if (dirX !== 0 && this.dodgeCd <= 0) {
            this.lConsumed = true;
            this.doDodge(dirX, dirY);
            break;
          } else if (dirX === 0) {
            this.lConsumed = true;
            this.enterBlock();
            break;
          }
        }
        // 2. Space/W 跳躍分流（OVERCHARGE）：
        //    - jumpChargeRequiresDown = true：單按 W 0ms 起跳，S+W 蓄力超級跳
        //    - jumpChargeRequiresDown = false（預設）：S+W 立即蓄力；單按 W 採 110ms 視覺先行分流
        if (isOC && this.onGround) {
          if (c.held('down') && inp.wH) {
            c.pressed('jump'); this.wConsumed = true;
            this.enterCharge('jump');
            break;
          }
          if (!jumpReqDown) {
            if (inp.wH && !this.wConsumed && this.wHoldT >= inp.tapSec) {
              c.pressed('jump'); this.wConsumed = true;
              this.enterCharge('jump');
              break;
            }
            if (inp.wTap) {
              c.pressed('jump');
              this._doNormalJump(dirX);
              break;
            }
          }
        }
        // 3. Shift 衝刺：點按＝快衝；OVERCHARGE 長按 >= 110ms＝蓄力人形流星衝撞
        if (inp.dTap && this.dodgeCd <= 0) { this.doDodge(dirX, dirY); break; }
        if (isOC && inp.dH && !this.dConsumed && this.dHoldT >= inp.tapSec && this.dodgeCd <= 0) {
          this.dConsumed = true;
          this.enterCharge('dash');
          break;
        }
        // 4. E 互動：百鬼之王按 S+E 直接附身遙控場上式神；一般 E＝貼身抓摔／射小鬼飛彈
        if (inp.eTap) {
          if (dirY > 0 && (this.charId === 'hyakki' || this.archetype === 'SUMMONER') && g.abilities.togglePuppetControl(this)) {
            break;
          }
          this.g.abilities.throwInteract(this, 0, dirX, dirY);
          break;
        }
        if (inp.eH && !this.eConsumed && this.eHoldT >= inp.tapSec) {
          this.eConsumed = true;
          this.enterCharge('throw');
          break;
        }
        // 非 OVERCHARGE 角色維持既有 L 點按閃避／長按格擋
        if (!isOC) {
          if (inp.lTap && this.dodgeCd <= 0) { this.doDodge(dirX, dirY); break; }
          if (inp.lH && this.lHoldT >= INP.holdThresholdSec * 0.55) {
            this.lConsumed = true;
            this.enterBlock();
            break;
          }
        }
        // 5. J 攻擊：點按＝零負擔輕拳／追擊；長按 >= holdSec＝破防貫穿快打蓄力（0.55s）
        if (inp.jH && !this.jConsumed && this.jHoldT >= inp.holdSec) {
          this.jConsumed = true;
          this.enterCharge('attack');
          break;
        }
        if (inp.jTap || (!inp.jH && c.pressed('attack'))) {
          c.pressed('attack');
          this.triggerLightOrChase(dirX, dirY);
          break;
        }
        // 6. K 術式／重攻：點按＝立即釋放；長按＝蓄力（2.0s 滿蓄）
        if (inp.kH && !this.kConsumed && this.kHoldT >= INP.holdThresholdSec && this.skillCd <= 0) {
          this.kConsumed = true;
          this.enterCharge('skill');
          break;
        }
        if ((inp.kTap || (!inp.kH && c.pressed('skill'))) && this.skillCd <= 0) {
          c.pressed('skill');
          this.releaseSkill(0, dirX, dirY);
          break;
        }
        this.locomotion(dt, dirX, dirY, isOC && !jumpReqDown && this.onGround);
        break;
      }
      case 'chase':
        this.updateChase(dt, dirX, dirY, inp);
        break;
      case 'attack':
        this.updateAttack(dt, inp, dirX, dirY);
        break;
      case 'chargeAttack':
        this.updateCharge(dt, inp.jH, 'attack', dirX, dirY);
        break;
      case 'chargeSkill':
        this.updateCharge(dt, inp.kH, 'skill', dirX, dirY);
        break;
      case 'chargeJump':
        this.updateCharge(dt, inp.wH, 'jump', dirX, dirY);
        break;
      case 'chargeDash':
        this.updateCharge(dt, inp.dH, 'dash', dirX, dirY);
        break;
      case 'chargeThrow':
        this.updateCharge(dt, inp.eH, 'throw', dirX, dirY);
        break;
      case 'dodge':
        this.dodgeT -= dt;
        this.spawnAfter(this.meteorActive ? 0.015 : 0.024);
        if (this.meteorActive) {
          this.stepMeteorDash();
          // 動能連段取消：流星衝撞過程中隨時允許 J / K / E 取消出招！
          if (inp.jTap || c.pressed('attack')) { this.meteorActive = false; this.triggerLightOrChase(dirX, dirY); break; }
          if ((inp.kTap || c.pressed('skill')) && this.skillCd <= 0) { this.meteorActive = false; this.releaseSkill(0, dirX, dirY); break; }
          if (inp.eTap) { this.meteorActive = false; this.g.abilities.throwInteract(this, 0, dirX, dirY); this.setState(this.onGround ? 'idle' : 'air'); break; }
        }
        if (this.dodgeT <= 0) {
          const pen = this.getLimbPenalty();
          if (this.onGround && pen.missingLegs >= 1 && this.tripCd <= 0 && Math.abs(this.vx) > 360) {
            this.triggerRagdoll(sgn(this.vx) || this.facing, 0.50, 8.5, Math.abs(this.vx) * 0.65);
            break;
          }
          this.vx *= 0.55; this.vy *= 0.35;
          this.setState(this.onGround ? 'idle' : 'air');
        }
        break;
      case 'block':
        this.vx = approach(this.vx, 0, M.groundFriction * dt);
        if (isOC) {
          this.blockHoldT += dt;
          if (this.blockHoldT >= inp.tapSec && Math.random() < dt * 10) {
            g.fx.ring(this.x, this.y - 44, 18, 62, 0.16, this.ch.color2, 2.5);
          }
        }
        if (!inp.lH && this.stT > 0.02) {
          if (isOC && this.blockHoldT >= inp.tapSec) {
            const uWave = clamp((this.blockHoldT - inp.tapSec) / Math.max(0.1, BK.ironWaveMaxSec), 0.15, 1);
            this.releaseIronWave(uWave);
          }
          this.setState(this.onGround ? 'idle' : 'air');
        }
        break;
      case 'blockstun':
        this.hitstun -= dt;
        this.vx = approach(this.vx, 0, 2200 * dt);
        if (this.hitstun <= 0) this.setState(inp.lH ? 'block' : this.onGround ? 'idle' : 'air');
        break;
      case 'hitstun':
        this.hitstun -= dt;
        if (this.hitstun <= 0) { this.comboHitCount = 0; this.setState(this.onGround ? 'idle' : 'air'); }
        break;
      case 'launched': {
        this.hitstun -= dt;
        this.launchT += dt;
        this.spin += this.spinV * dt;
        this.spawnAfter(0.03);
        const C = RC.combat.combo;
        const techSpeed = 520 + (this.comboScalingLevel || 0) * (C ? C.techSpeedAddPerHit : 42);
        if (!this.ko && this.launchT >= INP.autoTechDelaySec && (inp.lTap || c.pressed('jump', false) || (this.hitstun <= 0 && Math.hypot(this.vx, this.vy) < techSpeed))) {
          this.autoRecover();
        }
        break;
      }
      case 'ragdoll': {
        const rd = this.ragdoll || (this.ragdoll = { t: 0, maxT: 0.55, ang: this.rot || 0, angV: this.facing * 7, flopDir: this.facing || 1, bounced: false });
        rd.t += dt;
        // 方向受身翻滾起身：倒地 >= 0.22s 按方向＋跳躍／閃避直接往側邊滾起並帶 0.28s 無敵
        const rollTap = inp.lTap || inp.dTap || c.pressed('jump', false);
        if (rd.t >= 0.22 && rollTap && this.onGround && !this.ko) {
          if (dirX !== 0) {
            this.ragdoll = null;
            this.vx = dirX * 420;
            this.facing = dirX;
            this.invuln = 0.28;
            this.comboHitCount = 0;
            this.setState('idle');
            g.dustBurst(this.x, this.y, 6, 0.55, -dirX);
            g.fx.ring(this.x, this.y - 24, 6, 48, 0.18, '#ffffff', 2.5);
            break;
          }
          rd.t += dt * 1.8;
        }
        if (this.onGround) {
          this.vx = approach(this.vx, 0, 1180 * dt);
          if (Math.abs(this.vx) > 90) {
            rd.angV = lerp(rd.angV, this.vx * 0.015, Math.min(1, dt * 10));
            if (Math.random() < dt * 12) g.dustBurst(this.x, this.y, 1, 0.35, -sgn(this.vx));
          } else {
            // 滾停後自然攤平在地面上
            const flatAng = (Math.PI * 0.5) * rd.flopDir;
            const diff = normAng(flatAng - rd.ang);
            rd.angV = lerp(rd.angV, diff * 11, Math.min(1, dt * 12));
          }
        }
        rd.ang += rd.angV * dt;
        if (rd.t >= rd.maxT && !this.ko && this.onGround) {
          this.ragdoll = null;
          this.invuln = 0.22;
          this.comboHitCount = 0;
          this.setState('idle');
        }
        break;
      }
      case 'knockdown':
        if (this.stT >= 0.30 && !this.ko) {
          this.invuln = 0.25;
          this.comboHitCount = 0;
          this.setState('idle');
        }
        break;
      case 'ko':
        break;
    }
  }

  _doNormalJump(dirX) {
    const g = this.g, M = this.cfg().movement, pen = this.getLimbPenalty();
    // 斷雙腿無法正常起跳：按跳只會往前掙扎一撲並跌成布娃娃
    if (pen.crawl) {
      this.triggerRagdoll(dirX || this.facing, 0.52, 7.5, 240);
      return;
    }
    this.vy = -M.jumpSpeed * pen.jump;
    this.onGround = false; this.coyote = 0; this.jumpCutArmed = true;
    this.squashX = 0.78; this.squashY = 1.28; this.squashT = 0.14;
    this.setState('air');
    g.dustBurst(this.x, this.y, 6, 0.55);
    g.fx.ring(this.x, this.y, 6, 44, 0.2, '#ffffff', 2.5, { squash: 0.3 });
  }

  locomotion(dt, dirX, dirY, deferGroundJump = false) {
    const g = this.g, M = this.cfg().movement, pen = this.getLimbPenalty();
    const spMul = (this.ch.speedMult || 1) * (this.slowT > 0 ? 0.62 : 1) * pen.run;
    if (!deferGroundJump && this.c.pressed('jump')) {
      if (this.onGround || this.coyote > 0) {
        this._doNormalJump(dirX);
        if (this.state === 'ragdoll') return;
      } else if (g.abilities && g.abilities.tryStoneVault && g.abilities.tryStoneVault(this, dirX)) {
        this.jumpCutArmed = true;
      } else if (this.airJumps > 0 && !pen.crawl) {
        this.airJumps--;
        this.vy = -M.airJumpSpeed * pen.jump;
        if (dirX && Math.sign(this.vx) !== dirX) this.vx = dirX * Math.max(Math.abs(this.vx), M.walkSpeed * pen.run);
        this.jumpCutArmed = true;
        this.squashX = 0.80; this.squashY = 1.25; this.squashT = 0.12;
        g.fx.ring(this.x, this.y, 8, 52, 0.24, this.ch.color2, 2.5, { squash: 0.32 });
      }
    }
    const maxSp = M.runSpeed * spMul;
    // 蹲下就掉：站在單向樓板／屋頂上按住 S（不按左右）0.18 秒 → 穿下去一層（出入大樓不用打洞）
    if (this.onGround && dirY > 0 && !dirX && this.standingOnOneWay()) {
      this.dropHoldT = (this.dropHoldT || 0) + dt;
      if (this.dropHoldT >= 0.18) { this.dropHoldT = 0; this.dropT = 0.26; this.onGround = false; this.y += 2; this.vy = Math.max(this.vy, 160); this.setState('air'); return; }
    } else this.dropHoldT = 0;
    if (this.onGround) {
      if (dirX) {
        const wasIdle = Math.abs(this.vx) < 80;
        const reversing = this.vx !== 0 && Math.sign(this.vx) !== dirX;
        // 斷單腿急停折返時容易重心不穩真的絆倒滑摔！
        if (pen.missingLegs === 1 && reversing && Math.abs(this.vx) > 260 && this.tripCd <= 0) {
          this.triggerRagdoll(sgn(this.vx), 0.50, 8.8, Math.abs(this.vx) * 0.78);
          return;
        }
        this.vx = approach(this.vx, dirX * maxSp, M.groundAccel * (reversing ? 2.4 : 1.15) * dt);
        this.facing = dirX;
        this.setState('run');
        if (wasIdle) g.dustBurst(this.x, this.y, 4, 0.45, -dirX);
      } else {
        if (Math.abs(this.vx) > 380 && Math.random() < dt * 16) g.dustBurst(this.x, this.y, 1, 0.4, sgn(this.vx));
        this.vx = approach(this.vx, 0, M.groundFriction * 1.45 * dt);
        this.setState('idle');
      }
    } else {
      if (dirX) {
        const braking = this.vx !== 0 && Math.sign(this.vx) !== dirX;
        this.vx = approach(this.vx, dirX * maxSp, (braking ? M.airBrake : M.airAccel) * dt);
        this.facing = dirX;
      } else {
        this.vx = approach(this.vx, 0, M.airDrag * dt);
      }
      if (dirY > 0 && this.vy > -180) this.vy = Math.max(this.vy, 1480);
      if (this.jumpCutArmed && this.vy < 0 && !this.c.held('jump')) {
        this.vy *= M.jumpCutScale;
        this.jumpCutArmed = false;
      }
      this.setState('air');
    }
  }

  doDodge(dirX, dirY) {
    const g = this.g, M = this.cfg().movement, pen = this.getLimbPenalty();
    const isNitro = this.charId === 'nitro' || this.archetype === 'NITRO';
    const dx = dirX || this.facing, dy = (this.onGround && !isNitro) ? 0 : dirY;
    const n = Math.hypot(dx, dy) || 1;
    const sp = M.dodgeSpeed * (isNitro ? 1.28 : 1.0) * pen.dash;
    this.facing = dx > 0 ? 1 : -1;
    this.vx = (dx / n) * sp;
    this.vy = (dy / n) * sp * (isNitro ? 0.95 : 0.85);
    if (dy < 0) this.onGround = false;
    this.dodgeT = M.dodgeSec * (isNitro ? 1.22 : 1.0);
    this.invuln = M.dodgeInvulnSec;
    this.dodgeCd = M.dodgeCooldownSec * (isNitro ? 0.62 : 1.0);
    this.move = null;
    this.setState('dodge');
    if (isNitro && g.nitro && g.nitro.onDashBurst) g.nitro.onDashBurst(this, -dx / n, -dy / n);
    g.impactVfx?.onElement('wind', this.x, this.y - 44, -dx, -dy);
    if (!g.impactVfx?.config.enabled) g.fx.ring(this.x, this.y - 44, 6, isNitro ? 72 : 54, 0.18, this.ch.color2, isNitro ? 3.5 : 2.5, { squash: 0.7 });
    g.dustBurst(this.x, this.y, 6, 0.6, -sgn(this.vx));
    g.sfx.whoosh(isNitro ? 0.85 : 0.55);
    this.spawnAfter(0, true);
  }

  enterBlock() {
    this.move = null;
    this.faceOpp();
    this.blockStart = this.g.time;
    this.setState('block');
  }

  triggerLightOrChase(dirX, dirY) {
    const g = this.g, RC = this.cfg(), o = this.opp;
    // 意圖優先：拉反方向、或面前就有牆／石頭／岩柱而對手比較遠 → 原地打那個東西，不自動衝去打人
    const it = CombatDirector.intent(this, o, dirX, RC);
    if (!it.env && CombatDirector.shouldAutoChase(this, o, RC, dirX)) {
      this.startChase();
      return;
    }
    const move = CombatDirector.pickLightMove(this, o, g.world, dirX, dirY, RC);
    this.startMove(move, 0, dirX, dirY, false, it.env ? it.dir : 0);
  }

  startChase() {
    const g = this.g;
    this.chaseT = 0;
    this.chaseCd = 0.25;
    this.move = null;
    this.setState('chase');
    g.impactVfx?.onElement('tide', this.x, this.y-4, -this.facing);
    g.sfx.whoosh(0.95);
    if (!g.impactVfx?.config.enabled) g.fx.ring(this.x, this.y - 44, 8, 52, 0.18, this.ch.color2, 2);
  }

  updateChase(dt, dirX, dirY, inp) {
    const g = this.g, RC = this.cfg(), D = RC.director, o = this.opp;
    this.chaseT += dt;
    this.spawnAfter(0.02);
    const pred = CombatDirector.predictPos(o, D.chaseLeadSec);
    const dx = pred.x - this.x, dy = (pred.y - 44) - (this.y - 44);
    const dist = Math.hypot(dx, dy);
    // 玩家隨時可中止自動追擊：按 L 防禦／閃避、Shift 衝刺、W 跳躍或反向拉回
    if (inp && (inp.lTap || inp.lH || inp.dTap || this.c.pressed('jump') || (dirX !== 0 && dirX === -sgn(dx || this.facing) && this.chaseT > 0.04))) {
      this.vx *= 0.45; this.vy *= 0.45;
      if (inp.lTap || inp.dTap) this.doDodge(dirX, dirY);
      else if (inp.lH) this.enterBlock();
      else this.setState(this.onGround ? 'idle' : 'air');
      return;
    }
    if (dist <= D.chaseReachPx || this.chaseT >= D.chaseMaxSec || !o || o.ko) {
      this.vx *= 0.35; this.vy *= 0.35;
      if (dist <= D.chaseReachPx + 24 && o && !o.ko) {
        this.comboStep = Math.min(2, this.comboStep + 1);
        const m = CombatDirector.pickLightMove(this, o, g.world, dirX, dirY, RC);
        this.startMove(m, 0, dirX, dirY);
      } else {
        this.setState(this.onGround ? 'idle' : 'air');
      }
      return;
    }
    this.facing = Math.abs(dx) > 6 ? sgn(dx) : this.facing;
    this.vx = (dx / dist) * D.chaseSpeed;
    this.vy = (dy / dist) * D.chaseSpeed;
    if (this.vy < -60) this.onGround = false;
  }

  enterCharge(kind) {
    const RC = this.cfg(), BK = RC.allKeyCharge;
    const isOC = this.isOvercharge();
    const maxSec = kind === 'jump' ? BK.superJumpMaxSec
      : kind === 'dash' ? BK.meteorDashMaxSec
      : kind === 'throw' ? BK.throwMaxSec
      : (isOC && kind === 'attack') ? BK.jMaxSec
      : (isOC && kind === 'skill') ? BK.kMaxSec
      : RC.charge.maxTimeSec;
    this.move = null;
    this.chargeKind = kind;
    this.airHoverT = 0;
    let startT = kind === 'jump' ? 0.04 : (isOC ? (BK.tapThresholdMs || 110) / 1000 : RC.input.holdThresholdSec);
    // OVERCHARGE 熱機慣性（Thermal Momentum）：熱機期間任意蓄力直接從 50% (u = 0.5) 起跳！
    if ((isOC || this.graftThermal) && (this.thermalT || 0) > 0) {
      const startU = clamp(BK.thermalStartCharge ?? 0.5, 0, 0.9);
      startT = Math.max(startT, maxSec * startU);
    }
    this.chargeT = startT;
    this.chargeU = clamp(this.chargeT / maxSec, 0, 1);
    this.lastCue = 0;
    this.faceOpp();
    const stMap = { attack: 'chargeAttack', skill: 'chargeSkill', jump: 'chargeJump', dash: 'chargeDash', throw: 'chargeThrow' };
    this.setState(stMap[kind] || 'chargeAttack');
  }

  updateCharge(dt, holding, kind, dirX, dirY) {
    const g = this.g, RC = this.cfg(), CH = RC.charge, BK = RC.allKeyCharge;
    const isOC = this.isOvercharge();
    const maxSec = kind === 'jump' ? BK.superJumpMaxSec
      : kind === 'dash' ? BK.meteorDashMaxSec
      : kind === 'throw' ? BK.throwMaxSec
      : (isOC && kind === 'attack') ? BK.jMaxSec
      : (isOC && kind === 'skill') ? BK.kMaxSec
      : CH.maxTimeSec;
    const heat = (g.odHeat && g.odHeat[this.idx]) || 0;
    const heatMul = 1 + clamp(heat, 0, 1) * 0.35;
    this.chargeT += dt * this.getLimbPenalty().charge * heatMul;
    if (kind === 'dash' && !this.onGround) this.airHoverT += dt;
    const prevU = this.chargeU;
    this.chargeU = clamp(this.chargeT / maxSec, 0, 1);
    if (dirX) this.facing = dirX;
    this.vx = approach(this.vx, kind === 'jump' ? 0 : dirX * CH.moveSpeed, 2400 * dt);

    for (const cue of CH.cues) {
      if (prevU < cue - 1e-6 && this.chargeU >= cue - 1e-6) {
        this.lastCue = cue;
        g.sfx.chargeCue(cue);
        const fxX = this.J.hf ? this.J.hf.x : this.x + this.facing * 20;
        const fxY = this.J.hf ? this.J.hf.y : this.y - 48;
        g.fx.burst('focus', fxX, fxY, 1, 0, this.ch.color2, 24 + cue * 34, 0.13);
      }
    }

    this.chargeSoundT -= dt;
    if (this.chargeSoundT <= 0) { this.chargeSoundT = 0.095; if (this.chargeU < 0.99) g.sfx.chargeHum(this.chargeU); }
    this.chargePulseT -= dt;
    if (this.chargePulseT <= 0) {
      this.chargePulseT = 0.16;
      g.chargeEnvironmentFX(this, this.chargeU, kind);
    }

    if (!holding) {
      const u = this.chargeU;
      const CK = RC.combat && RC.combat.chakra;
      if (kind === 'skill') this.releaseSkill(u, dirX, dirY);
      else if (kind === 'jump') {
        const effU = (CK && u >= 0.4 && !this.spendChakra(15)) ? 0.25 : u;
        this.releaseSuperJump(effU, dirX);
      } else if (kind === 'dash') {
        const effU = (CK && u >= 0.4 && !this.spendChakra(15)) ? 0.25 : u;
        this.releaseMeteorDash(effU, dirX, dirY);
      } else if (kind === 'throw') {
        this.setState(this.onGround ? 'idle' : 'air');
        g.abilities.throwInteract(this, u, dirX, dirY);
      } else {
        let effU = u;
        if (CK && effU >= (CK.heavyChargeThreshold || 0.70)) {
          if (!this.spendChakra(CK.heavyChargeCost || 25)) {
            effU = Math.min(effU, 0.65);
          }
        }
        const mDef = CombatDirector.pickHeavyMove(this, dirY);
        const guardBreak = isOC ? (effU >= 0.25 || this.chargeT >= BK.guardBreakChargeSec) : (this.charId === 'breaker' && this.chargeT >= BK.guardBreakChargeSec);
        this.startMove(mDef, effU, dirX, dirY, guardBreak);
      }
    }
  }

  // OVERCHARGE：蓄力砲彈超級跳（最高 1.85x 跳高＋140px 無傷向下衝擊波震開敵人與小鬼＋壓裂地板）
  releaseSuperJump(u, dirX) {
    const g = this.g, RC = this.cfg(), M = RC.movement, BK = RC.allKeyCharge;
    const mult = lerp(1.15, BK.superJumpSpeedMult, u);
    this.vy = -M.jumpSpeed * mult;
    this.vx = (dirX || 0) * M.runSpeed * 0.85;
    this.onGround = false; this.coyote = 0; this.jumpCutArmed = false;
    this.superJumpActive = true;
    this.squashX = 0.65; this.squashY = 1.45; this.squashT = 0.16;
    this.setState('air');
    g.world.crater(this.x, this.y, 820 + u * 900, 0.7 + u * 0.8);
    g.fx.crack(this.x, this.y, 70 + u * 120, this.ch.color2);
    g.fx.ring(this.x, this.y, 12, BK.superJumpWaveRadius * (0.8 + u * 0.3), 0.28, this.ch.color2, 5, { squash: 0.28 });
    g.dustBurst(this.x, this.y, 12 + Math.round(u * 10), 0.9 + u * 0.5);
    g.sfx.earthRise(0.4 + u * 0.6);
    g.cam.shakeTier(u >= 0.75 ? 2 : 1, 0, -1);
    // 140px 範圍無傷向下衝擊波：震開近身敵人與小鬼
    const rad = BK.superJumpWaveRadius * (0.85 + u * 0.2);
    const o = this.opp;
    if (o && !o.ko && Math.hypot(o.x - this.x, o.y - this.y) < rad) {
      const dx = sgn(o.x - this.x || this.facing);
      g.applyHit(this, o, { dmg: 0, kb: 780 + u * 520, dirX: dx, dirY: -0.65, grade: u >= 0.75 ? 2 : 1, px: o.x, py: o.y - 44, chargeU: u, isSkill: true });
    }
    for (const s of g.abilities.shikigami) {
      if (s.hp > 0 && Math.hypot(s.x - this.x, s.y - this.y) < rad) {
        if (s.owner !== this && g.abilities.convertImpToBowlingMissile) {
          g.abilities.convertImpToBowlingMissile(this, s);
        } else {
          s.vx = sgn(s.x - this.x || 1) * 950; s.vy = -520;
        }
      }
    }
  }

  // OVERCHARGE：蓄力人形流星衝撞（滿蓄撞碎已受損龜裂建築＋無雙碾壓小鬼加速 +15% 上限 2400，途中可隨時 J/K/E 取消）
  releaseMeteorDash(u, dirX, dirY) {
    const g = this.g, RC = this.cfg(), BK = RC.allKeyCharge;
    const dx = dirX || this.facing, dy = this.onGround ? 0 : (dirY || 0);
    const n = Math.hypot(dx, dy) || 1;
    const sp = lerp(RC.movement.dodgeSpeed * 1.25, BK.meteorDashSpeed, u);
    this.facing = dx > 0 ? 1 : -1;
    this.vx = (dx / n) * sp;
    this.vy = (dy / n) * sp * 0.7;
    if (dy < 0) this.onGround = false;
    this.dodgeT = BK.meteorDashSec * (0.85 + u * 0.35);
    this.invuln = this.dodgeT * 0.75;
    this.dodgeCd = RC.movement.dodgeCooldownSec;
    this.meteorActive = true; this.meteorU = u; this.meteorHit = false;
    this.setState('dodge');
    g.fx.ring(this.x, this.y - 44, 10, 96 + u * 70, 0.24, this.ch.color, 4.5, { fan: 0.7, ang: this.facing > 0 ? 0 : Math.PI });
    g.sfx.whoosh(1.0);
    g.cam.shakeTier(u >= 0.75 ? 2 : 1, dx, dy);
  }

  stepMeteorDash() {
    const g = this.g, w = g.world, o = this.opp, u = this.meteorU;
    const BK = this.cfg().allKeyCharge;
    // 流星撞「無雙碾壓」：進度 >= 0.25 撞到敵方小鬼不中斷、無長 Hitstop，直接撞碎並使衝刺速度 +15%（上限 2400）
    if (u >= 0.25 && g.abilities) {
      for (const s of g.abilities.shikigami) {
        if (s.owner === this || s.hp <= 0) continue;
        if (Math.hypot(s.x - this.x, s.y - (this.y - 44)) <= 46) {
          s.hp = 0;
          s.vx = this.facing * 1450; s.vy = -620;
          const curSp = Math.hypot(this.vx, this.vy) || 1;
          const boosted = Math.min(BK.meteorMaxSpeed || 2400, curSp * (1 + (BK.meteorImpSpeedBoost ?? 0.15)));
          this.vx = (this.vx / curSp) * boosted;
          this.vy = (this.vy / curSp) * boosted;
          g.dustBurst(s.x, s.y, 6, 0.7);
          g.fx.ring(s.x, s.y, 8, 56, 0.18, this.ch.color2, 3.5);
        }
      }
    }
    // 撞碎前方建築：滿蓄時對已龜裂區塊（hp < maxHp * 0.6）直接粉粹並保持衝刺動能；碎牆觸發熱機慣性
    const frontX = this.x + this.facing * 26, midY = this.y - 44;
    if (w.solidAt(frontX, midY)) {
      let dmgPow = 260 + u * 320;
      if (u >= 0.95) {
        const c = Math.floor(frontX / w.cell), r = Math.floor(midY / w.cell);
        if (w.inside(c, r)) {
          const idx = w.idx(c, r);
          if (w.maxHp[idx] > 0 && w.hp[idx] < w.maxHp[idx] * 0.6) dmgPow = 1200;
        }
      }
      const broken = w.damageCircle(frontX, midY, 44 + u * 26, dmgPow, { dirX: this.facing, dirY: 0 });
      if (broken > 0) {
        this.triggerThermalMomentum();
        g.dustBurst(frontX, midY, 6, 0.7, -this.facing);
        g.sfx.wallBreak(0.55);
      }
    }
    // 撞飛對手
    if (!this.meteorHit && o && !o.ko && overlap(this.body(), o.hurtbox())) {
      this.meteorHit = true;
      g.applyHit(this, o, {
        dmg: 55 + u * 65, kb: 1080 + u * 950,
        dirX: this.facing, dirY: -0.25,
        grade: u >= 0.85 ? 3 : 2, px: o.x, py: o.y - 44, chargeU: u, isHeavy: true,
      });
    }
  }

  // OVERCHARGE：L 蓄力鐵壁反震氣浪（190~280px 極低傷害高擊飛、敵方小鬼化為 1650 px/s 反震保齡球倒射召喚師）
  releaseIronWave(u) {
    const g = this.g, BK = this.cfg().allKeyCharge;
    const rad = lerp(BK.ironWaveMinRadius || 190, BK.ironWaveMaxRadius || 280, u);
    g.sfx.clash(0.8);
    g.cam.shakeTier(u >= 0.75 ? 2 : 1, 0, 0);
    g.fx.ring(this.x, this.y - 44, 16, rad, 0.26, '#ffffff', 5);
    g.fx.ring(this.x, this.y - 44, 12, rad * 0.85, 0.24, this.ch.color2, 4);
    g.dustBurst(this.x, this.y, 10, 0.85);
    if (u >= 0.65) {
      g.fx.text(this.x, this.y - 110, '震!!', 42, '#ffffff', 0.42, { priority: 1, dx: 0, dy: -0.5 });
    }
    const o = this.opp;
    if (o && !o.ko && Math.hypot(o.x - this.x, (o.y - 44) - (this.y - 44)) < rad) {
      const dx = sgn(o.x - this.x || this.facing);
      g.applyHit(this, o, {
        dmg: 0, kb: BK.ironWaveKb * (0.75 + u * 0.45),
        dirX: dx, dirY: -0.22, grade: 2, px: o.x, py: o.y - 44, chargeU: u, guardBreak: true,
      });
    }
    for (const s of g.abilities.shikigami) {
      if (s.hp > 0 && Math.hypot(s.x - this.x, s.y - (this.y - 44)) < rad) {
        const dx = sgn(s.x - this.x || this.facing);
        if (s.owner === this) g.abilities.launchShikigamiAsMissile(this, s, dx, -0.15, u);
        else if (g.abilities.convertImpToBowlingMissile) g.abilities.convertImpToBowlingMissile(this, s);
        else { s.vx = dx * 1200; s.vy = -380; }
      }
    }
    // 反彈範圍內所有敵方地葬石與投射物！
    for (const p of g.abilities.projectiles) {
      if (p.owner !== this && Math.hypot(p.x - this.x, p.y - (this.y - 44)) < rad) {
        p.owner = this;
        p.kicker = null;
        p.vx = -p.vx * 1.25;
        p.vy = -p.vy * 1.25 - 60;
        p.life = Math.max(p.life, 1.25);
        g.fx.ring(p.x, p.y, 8, 56, 0.2, '#ffffff', 3.5);
      }
    }
  }

  releaseSkill(u, dirX, dirY) {
    const g = this.g, RC = this.cfg();
    if (dirX) this.facing = dirX; else this.faceOpp();
    this.skillHoldT = this.chargeKind === 'skill' ? this.chargeT : 0;   // setState 會清 chargeT，先記住按了多久
    const CK = RC.combat && RC.combat.chakra;
    if (CK) {
      const freeFollowUp = (g.stasis && g.stasis.locks && g.stasis.locks.has(this))
        || (g.anchor && g.anchor.hasActive && g.anchor.hasActive(this));
      if (!freeFollowUp) {
        const isHoldUlt = (this.skillHoldT || 0) >= 0.35 || (u || 0) >= 0.45;
        const cost = isHoldUlt ? (CK.holdSkillCost || 45) : (CK.skillCost || 35);
        if (!this.spendChakra(cost)) {
          this.setState(this.onGround ? 'idle' : 'air');
          return { kind: 'noChakra', cost };
        }
      }
    }
    this.skillCd = this.ch.ability.cooldownSec;
    // 雙軌取消（術 → 跳躍／衝刺）：開啟 0.15s 機動取消窗並重置閃避冷卻以便搶先起跳追擊
    this.skillCancelT = RC.combat.skillMoveCancelSec || 0.15;
    this.dodgeCd = 0;
    this.move = null;
    this.setState(this.onGround ? 'idle' : 'air');
    return g.abilities.cast(this, u, dirX, dirY);
  }

  startMove(def, chargeU = 0, dirX = 0, dirY = 0, guardBreak = false, envDir = 0) {
    const o = this.opp;
    if (envDir) this.facing = envDir;               // 打環境：面向玩家要打的那個東西
    else if (dirX) this.facing = dirX;
    else if (o && Math.abs(o.x - this.x) > 8) this.facing = sgn(o.x - this.x);
    this.move = {
      d: def, t: 0, chargeU, dirX, dirY, guardBreak, envIntent: !!envDir,
      activeOn: false, hitAny: false, hitSet: new Set(), clashed: false,
      fromPose: this.pose.slice(),
    };
    this.recentMoves.push(def.id);
    if (this.recentMoves.length > 4) this.recentMoves.shift();
    this.setState('attack');
  }

  updateAttack(dt, inp, dirX, dirY) {
    const m = this.move;
    if (!m) { this.setState(this.onGround ? 'idle' : 'air'); return; }
    const g = this.g, RC = this.cfg(), d = m.d, C = RC.combat.combo;
    const jWin = (C && C.jComboWindowSec) || RC.combat.comboWindowSec;
    m.t += dt * (RC.combat.attackSpeed || 1);   // 賭場「身法」素質會調，一般模式沒有這個值
    if (!m.activeOn && m.t >= d.st) {
      m.activeOn = true;
      this.onMoveActive(m);
    }
    // PRISM 零硬直瞬立鏡：允許在 J1 / J2 連段中無縫插鏡變招
    if (this.isPrism() && this.skillCd <= 0 && (inp.kTap || (!inp.kH && this.c.pressed('skill')))) {
      this.c.pressed('skill');
      this.releaseSkill(0, dirX, dirY);
      return;
    }
    // 自由連段取消網（Cancel Web）：J1/J2/J3 或破防重擊命中敵人／浮石瞬間，立即開放 K、L/Shift 衝刺（含空衝）與 OVERCHARGE 長按 J 蓄力！
    if (m.hitAny) {
      // OVERCHARGE 相容：J1/J2 命中後長按 J 超過 110ms → 無縫銜接破防蓄力突刺
      if (!d.charge && this.isOvercharge() && inp.jH && !this.jConsumed && this.jHoldT >= inp.tapSec) {
        this.jConsumed = true;
        this.enterCharge('attack');
        return;
      }
      if (this.dodgeCd <= 0 && (inp.lTap || inp.dTap || (inp.dH && this.dHoldT >= inp.tapSec))) {
        if (inp.dH && this.isOvercharge()) { this.dConsumed = true; this.enterCharge('dash'); }
        else this.doDodge(dirX, dirY);
        return;
      }
      if (this.skillCd <= 0) {
        if (inp.kTap || (!inp.kH && this.c.pressed('skill'))) {
          this.c.pressed('skill');
          this.releaseSkill(0, dirX, dirY);
          return;
        }
        if (inp.kH && !this.kConsumed && this.kHoldT >= RC.input.holdThresholdSec * 0.7) {
          this.kConsumed = true;
          this.enterCharge('skill');
          return;
        }
      }
    }
    if (m.t >= d.st + d.ac * 0.45) {
      if ((inp.lTap || inp.dTap) && this.dodgeCd <= 0) { this.doDodge(dirX, dirY); return; }
      if ((m.hitAny || m.t >= d.st + d.ac) && inp.jTap) {
        this.comboStep = (this.comboStep + 1) % 3;
        this.comboResetT = jWin;
        this.triggerLightOrChase(dirX, dirY);
        return;
      }
    }
    if (m.t >= d.st + d.ac + d.rc) {
      this.move = null;
      this.comboStep = (this.comboStep + 1) % 3;
      this.comboResetT = jWin;
      this.setState(this.onGround ? 'idle' : 'air');
    }
  }

  onMoveActive(m) {
    const g = this.g, RC = this.cfg(), d = m.d, u = m.chargeU || 0, o = this.opp;
    const dist = o ? Math.abs(o.x - this.x) : 999;
    let lunge = d.lunge * (1 + u * 0.65);
    if (m.envIntent) lunge *= 0.3;                  // 打牆／石頭：只踏半步，不滑走
    else if (o && dist < RC.director.autoLungeMaxDist && this.facing * (o.x - this.x) > 0
      && CombatDirector.envAhead(this, this.facing, dist) >= dist) {
      lunge = Math.max(lunge, Math.min(RC.director.autoLungeSpeed, dist * 5.2));
    }
    this.vx = this.facing * lunge;
    if (d.rise && this.onGround) { this.vy = -d.rise * (0.88 + u * 0.22); this.onGround = false; }
    if (d.dive && !this.onGround) { this.vy = Math.max(this.vy, 680 + u * 520); }
    g.sfx.whoosh(0.35 + u * 0.65);
    const smearAng = d.rise ? -Math.PI * 0.45 : d.dive ? Math.PI * 0.4 : (this.facing > 0 ? 0 : Math.PI);
    // 畫面減法：輕拳不畫刀光，2 級招只畫一道細的；越蓄越粗
    if (d.grade >= 2 || u >= 0.25) g.fx.smear(this.x + this.facing * 26, this.y - 46, smearAng, 36 + u * 46, d.grade >= 3 || u >= 0.5 ? 1.35 : 0.8, u >= 0.5 ? this.ch.color2 : this.ch.color, 0.1);
    const windX = (d.rise || d.dive) ? this.facing * Math.abs(Math.cos(smearAng)) : this.facing;
    const windY = Math.sin(smearAng);
    if (u >= 0.25 && !(d.charge && u >= 0.95)) {
      g.impactVfx?.onElement('wind', this.x + this.facing*38, this.y-46, windX, windY);
      g.fx.burst('wind', this.x + this.facing * 38, this.y - 46, windX, windY, this.ch.color, 60 + 95 * u, 0.15);
    }
    // 全員普攻皆可破牆（J1/J2 快速打出裂痕並拆牆；J3 終結踢與蓄力 K 直接踹爆貫穿，絕不卡在牆後）
    if (g.world && g.world.damageCircle) {
      const wx = this.x + this.facing * Math.max(44, (d.reach || 74) * 0.56);
      const wy = this.y - 46 + (d.dive ? 18 : d.rise ? -18 : 0);
      const isStrongBreak = !!(d.charge || d.id === 'jab3' || d.grade >= 2 || u >= 0.25);
      const wRad = isStrongBreak ? (64 + u * 30) : 48;
      const wPow = isStrongBreak ? (260 + u * 380) : 95;
      const brokenWall = g.world.damageCircle(wx, wy, wRad, wPow, { dirX: this.facing, dirY: d.dive ? 0.5 : d.rise ? -0.5 : 0 });
      if (brokenWall > 0) {
        g.dustBurst(wx, wy, isStrongBreak ? 8 : 4, isStrongBreak ? 0.8 : 0.45, -this.facing);
        if (g.sfx && g.sfx.wallBreak) g.sfx.wallBreak(isStrongBreak ? 0.55 : 0.28);
      }
    }
    // EARTH 護身衛星石攻防聯動：普攻 J1/J2/J3 每揮一拳自動砸射 1 顆衛星石（1550 px/s）；蓄力 K 一次齊射剩餘全部衛星石！
    if ((this.charId === 'earthking' || this.archetype === 'EARTH' || this.graftOrbit) && g.abilities && g.abilities.getOrbitRocks) {
      if (g.abilities.getOrbitRocks(this).length > 0) {
        if (d.charge || u >= 0.35) g.abilities.fireAllOrbitRocks(this, m.dirX || this.facing, m.dirY || 0, Math.max(0.65, u));
        else g.abilities.fireOneOrbitRock(this, m.dirX || this.facing, m.dirY || 0);
      }
    }
    // EARTH 蓄力 K 打牆「推土機巨型岩板（Bulldozer Slab）」：u >= 0.35 且前方有建築牆面 → 撕下巨型鋼筋水泥岩板平推！
    if ((this.charId === 'earthking' || this.archetype === 'EARTH') && u >= (RC.earth.bulldozerMinU || 0.35)) {
      const hasWallAhead = g.world.solidAt(this.x + this.facing * 44, this.y - 44) || g.world.solidAt(this.x + this.facing * 72, this.y - 44);
      if (hasWallAhead && g.abilities && g.abilities.spawnBulldozerSlab) {
        g.abilities.spawnBulldozerSlab(this, u);
      }
    }
    // 蓄力放出時把纏上來的敵方小鬼震開（蓄力角色對召喚流的反擊手段）
    if (d.charge && u >= 0.5 && g.abilities && g.abilities.repelShikigami) g.abilities.repelShikigami(this, 150 + u * 110, u);
    // 揮空也有拳風，命中才觸發全畫面演出。
    if (d.charge && u >= 0.95 && g.fullChargeMoment) g.fullChargeMoment(this, this.x + this.facing * 40, this.y - 48, windX, windY);
    // 崩壞者滿蓄釋放：前方衝擊波走廊清空整排建築＋觸發熱機慣性
    if (d.charge && u >= 0.95 && this.charId === 'breaker') {
      let totalBroken = 0;
      for (let step = 1; step <= 4; step++) {
        totalBroken += g.world.damageCircle(this.x + this.facing * (70 * step), this.y - 46, 54, 340, { dirX: this.facing, dirY: 0 });
      }
      if (totalBroken > 0) this.triggerThermalMomentum();
    }
  }

  autoRecover() {
    const g = this.g;
    this.launched = false;
    this.hitstun = 0;
    this.comboHitCount = 0;
    this.comboScalingLevel = 0;
    this.finisherImmunity = false;
    this.justTeched = true;
    this.vx *= 0.35;
    this.vy = -380;
    this.invuln = 0.24;
    this.spin = 0;
    this.setState('air');
    g.fx.ring(this.x, this.y - 44, 8, 62, 0.24, '#ffffff', 3);
  }

  // ---------------- 掃掠物理碰撞 ----------------
  physics(dt) {
    const g = this.g, RC = this.cfg(), P = RC.physics, C = RC.combat.combo, w = g.world;
    const BK = RC.allKeyCharge;
    const airHover = this.state === 'chargeDash' && !this.onGround && this.airHoverT < (BK.meteorAirHoverMaxSec || 0.50);
    const noGrav = this.state === 'chase' || (this.state === 'dodge' && !this.onGround);
    if (!noGrav) {
      let gs = 1;
      if (this.launched) {
        gs = this.launchT < P.launchGravSec ? P.launchGravScale : 1;
        // 隱形防無限連（Gravity Scaling）：連段超 6 段後每段 +8% 重力（最高 +65%），高階蓄力與貫穿收尾免疫
        if (C && this.comboScalingLevel > 0 && !this.finisherImmunity) {
          gs *= 1 + Math.min(C.gravityScalingMaxAdd, this.comboScalingLevel * C.gravityScalingPerHit);
        }
      }
      else if (airHover) { gs = 0.08; this.vy *= Math.exp(-8 * dt); }
      else if (this.charging() && !this.onGround) gs = RC.charge.airGravityScale;
      else if (!this.onGround) {
        gs = this.vy > 0 ? P.fallGravityMul : P.riseGravityMul;
        if (Math.abs(this.vy) < P.apexVyThreshold) gs *= P.apexGravityMul;
      }
      const maxF = this.launched ? P.launchMaxFallSpeed : P.maxFallSpeed;
      this.vy = Math.min(this.vy + P.gravity * gs * dt, maxF);
    }
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > P.maxSpeed) { const k = P.maxSpeed / sp; this.vx *= k; this.vy *= k; }
    if (this.launched) {
      const k = Math.exp(-P.launchDrag * dt);
      this.vx *= k;
      if (this.vy < 0) this.vy *= k;
    }
    if (this.onGround && (this.state === 'attack' || this.state === 'hitstun' || this.state === 'knockdown' || this.state === 'ko')) {
      this.vx = approach(this.vx, 0, (this.state === 'attack' ? 900 : 2100) * dt);
    }

    this.collide(dt);

    if (this.x < P.edgeMargin) { this.x = P.edgeMargin; if (this.vx < 0) this.vx = this.launched ? -this.vx * 0.65 : 0; }
    if (this.x > w.W - P.edgeMargin) { this.x = w.W - P.edgeMargin; if (this.vx > 0) this.vx = this.launched ? -this.vx * 0.65 : 0; }
    if (this.y < P.ceilY) { this.y = P.ceilY; if (this.vy < 0) this.vy *= -0.35; }
    if (this.y > w.H - 32) { this.y = w.surfaceY(this.x, 0); this.vy = 0; }
  }

  overlapCells(axis, oldFeet) {
    const w = this.g.world, cs = w.cell, out = [];
    const c0 = Math.floor((this.x - this.w / 2) / cs), c1 = Math.floor((this.x + this.w / 2 - 0.001) / cs);
    const r0 = Math.floor((this.y - this.h) / cs), r1 = Math.floor((this.y - 0.001) / cs);
    const passOneWay = !this.launched && !this.ko;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!w.solidCell(c, r)) continue;
        const i = w.inside(c, r) ? r * w.cols + c : -1;
        if (i >= 0 && w.oneWay[i] === 2 && passOneWay) continue;   // 門／內部柱子隔間：走路穿過，被打飛才是牆
        if (i >= 0 && w.oneWay[i] && passOneWay) {
          if (this.dropT > 0) continue;                             // 正在往下穿樓板
          if (axis !== 'y' || this.vy <= 0) continue;
          if (oldFeet > r * cs + 1.5) continue;
        }
        out.push(i);
      }
    }
    return out;
  }

  // 防卡牆自動脫困：若角色不慎與實心磚格重疊（例如倒地起身、擠壓或牆面殘塊），立即平順推往最近空位
  resolveWallStuck() {
    if (this.launched) return;
    if (!this.overlapCells('x', this.y).length) return;
    const ox = this.x, oy = this.y;
    for (let dist = 4; dist <= 48; dist += 4) {
      for (const [dx, dy] of [[dist, 0], [-dist, 0], [0, -dist], [dist, -dist], [-dist, -dist]]) {
        this.x = ox + dx; this.y = oy + dy;
        if (!this.overlapCells('x', this.y).length) return;
      }
    }
    this.x = ox; this.y = oy;
  }

  collide(dt) {
    this.resolveWallStuck();
    const sp = Math.hypot(this.vx, this.vy);
    const steps = Math.max(1, Math.ceil(sp * dt / 6));
    const sdt = dt / steps;
    this.wasGround = this.onGround;
    this.onGround = false;
    for (let s = 0; s < steps; s++) {
      if (this.vx) {
        const ox = this.x;
        this.x += this.vx * sdt;
        const cells = this.overlapCells('x', this.y);
        if (cells.length) this.hitWallX(cells, ox);
      }
      if (this.vy) {
        const oy = this.y;
        this.y += this.vy * sdt;
        const cells = this.overlapCells('y', oy);
        if (cells.length) this.hitWallY(cells, oy);
        else if (!this.launched && this.vy > 0 && this.g.abilities) {
          const pTop = this.g.abilities.standablePillarTop(this.x, oy, this.y, this.w * 0.45);
          if (pTop !== null) { this.y = pTop; this.land(this.vy); }
        }
      }
    }
    if (!this.onGround && this.vy >= 0) {
      const y = this.y + 1;
      const onPillar = !this.launched && this.g.abilities && this.g.abilities.standablePillarTop(this.x, this.y - 1, y + 2, this.w * 0.45) !== null;
      const st = x => this.standSolidAt(x, y);
      if (onPillar || st(this.x - this.w / 2 + 2) || st(this.x + this.w / 2 - 2) || st(this.x)) {
        if (!this.launched) { if (!this.wasGround) this.land(this.vy); else this.onGround = true; }
        else if (this.vy < 80) this.land(this.vy);
      }
    }
  }

  hitWallX(cells, ox) {
    const g = this.g, RC = this.cfg(), D = RC.destruction, R = RC.combat.regen, w = g.world;
    const sp = Math.abs(this.vx), dir = sgn(this.vx);
    // 自動跨階（Auto Step-Up）：非擊飛時遇到 1~2 格矮碎塊直接平順跨上，不死卡牆角
    if (!this.launched && this.wasGround) {
      const oy = this.y;
      for (const lift of [w.cell, w.cell * 2]) {
        this.y = oy - lift;
        if (!this.overlapCells('x', this.y).length) return;
      }
      this.y = oy;
    }
    if (this.launched && sp >= D.wallBreakSpeed && !cells.includes(-1)) {
      const cx = this.x + dir * this.w / 2, cy = this.y - this.h / 2;
      const mult = this.kbDestructMult || 1;
      const r = w.impactCells(cells, sp, mult, { dirX: dir, dirY: 0, power: sp * 0.5 });
      if (r.destroyed > 0) g.wallCrashFX(this, cx, cy, sp, dir, 0, r.destroyed);
      if (R && sp >= R.wallEvaporateSpeed) this.evaporateGreyHealth();
      else this.markCombat(true);
      if (sp >= D.penetrateSpeed && !this.overlapCells('x', this.y).length) {
        const keep = mult >= 5 ? 1.0 : D.penetrateKeep;
        const absLoss = mult >= 5 ? 0 : r.absorb * 0.35;
        this.vx = dir * Math.max(D.wallBreakSpeed * 0.75, sp * keep - absLoss);
        return;
      }
    }
    this.x = ox;
    if (this.launched && sp > 360 && this.bounces < D.maxBounces) {
      const cx = this.x + dir * this.w / 2, cy = this.y - this.h / 2;
      this.bounces++;
      const decay = Math.pow(D.bounceDecay, this.bounces - 1);
      this.vx = -dir * sp * D.wallBounceRestitution * decay;
      this.vy = Math.min(this.vy, -240);
      this.squashX = 0.62; this.squashY = 1.36; this.squashT = 0.10;
      this.markCombat(true);
      g.wallBounceFX(this, cx, cy, sp, dir, 0);
    } else if (this.state === 'ragdoll' && this.ragdoll && sp > 140) {
      this.vx = -dir * sp * 0.48;
      this.vy = Math.min(this.vy, -120);
      this.ragdoll.angV = -dir * 7.5;
      if (this._ragJointV) for (let i = 0; i < 12; i++) this._ragJointV[i] += (i % 2 ? 1 : -1) * 145;
      g.dustBurst(this.x + dir * this.w * 0.5, this.y - 32, 6, 0.5, -dir);
      if (g.sfx && g.sfx.ragdollThud) g.sfx.ragdollThud(0.65);
    } else {
      this.vx = 0;
    }
  }

  hitWallY(cells, oy) {
    const g = this.g, RC = this.cfg(), D = RC.destruction, R = RC.combat.regen, w = g.world;
    const sp = Math.abs(this.vy), dir = sgn(this.vy);
    // 頭頂削角滑過（Corner Correction）：往上跳擦到屋簷／牆角時自動往旁滑過 6~18px，絕不卡頭掉下來！
    if (dir < 0 && !this.launched) {
      const ox = this.x;
      for (const nudge of [6, -6, 12, -12, 18, -18]) {
        this.x = ox + nudge;
        if (!this.overlapCells('y', oy).length) return;
      }
      this.x = ox;
    }
    if (this.launched && sp >= D.wallBreakSpeed && !cells.includes(-1)) {
      const cx = this.x, cy = dir > 0 ? this.y : this.y - this.h;
      const mult = this.kbDestructMult || 1;
      const r = w.impactCells(cells, sp, mult, { dirX: 0, dirY: dir, power: sp * 0.5 });
      if (r.destroyed > 0) g.wallCrashFX(this, cx, cy, sp, 0, dir, r.destroyed);
      if (R && sp >= R.wallEvaporateSpeed) this.evaporateGreyHealth();
      else this.markCombat(true);
      if (sp >= D.penetrateSpeed && !this.overlapCells('y', oy).length) {
        const keep = mult >= 5 ? 1.0 : D.penetrateKeep;
        const absLoss = mult >= 5 ? 0 : r.absorb * 0.3;
        this.vy = dir * Math.max(D.wallBreakSpeed * 0.7, sp * keep - absLoss);
        return;
      }
    }
    if (dir > 0) {
      let top = 1e9;
      for (const i of cells) top = Math.min(top, i < 0 ? w.rows : (i / w.cols) | 0);
      this.y = top * w.cell;
      this.land(sp);
    } else {
      let bot = -1;
      for (const i of cells) bot = Math.max(bot, i < 0 ? -1 : (i / w.cols) | 0);
      this.y = bot >= 0 ? (bot + 1) * w.cell + this.h + 0.01 : oy;
      this.vy = this.launched ? sp * 0.35 : 0;
    }
  }

  land(sp) {
    const g = this.g, D = this.cfg().destruction, pen = this.getLimbPenalty();
    this.superJumpActive = false;
    if (this.state === 'ragdoll' && this.ragdoll) {
      if (!this.ragdoll.bounced && sp > 200) {
        this.ragdoll.bounced = true;
        this.vy = -sp * 0.34;
        this.vx *= 0.78;
        this.ragdoll.angV += sgn(this.vx || this.ragdoll.flopDir) * 5.2;
        this.onGround = false;
        if (this._ragJointV) for (let i = 0; i < 12; i++) this._ragJointV[i] += (i % 2 ? 1 : -1) * 160;
        g.dustBurst(this.x, this.y, 7, 0.55);
        return;
      }
      this.vy = 0; this.onGround = true;
      g.dustBurst(this.x, this.y, 5, 0.42);
      return;
    }
    if (this.launched) {
      if (sp > D.craterVy) g.groundSmashFX(this, sp);
      if (sp > 480 && this.bounces < D.maxBounces) {
        this.bounces++;
        this.vy = -sp * D.groundBounceRestitution * Math.pow(D.bounceDecay, this.bounces - 1);
        this.vx *= 0.84;
        this.onGround = false;
        g.dustBurst(this.x, this.y, 10, 0.8);
        return;
      }
      this.vy = 0; this.vx *= 0.5; this.onGround = true; this.launched = false; this.spin = 0;
      if (!this.ko && (pen.missingLegs >= 1 || pen.missingArms >= 2)) {
        this.triggerRagdoll(sgn(this.vx) || this.facing, pen.crawl ? 0.72 : 0.56, 9.5, Math.max(180, Math.abs(this.vx)));
      } else {
        this.setState(this.ko ? 'ko' : 'knockdown');
      }
      g.dustBurst(this.x, this.y, 8, 0.65);
      return;
    }
    this.vy = 0; this.onGround = true; this.airJumps = pen.crawl ? 0 : 1; this.jumpCutArmed = false;
    if (!this.wasGround && sp > 260) {
      this.squashX = 1.24; this.squashY = 0.78; this.squashT = 0.11;
      g.dustBurst(this.x, this.y, sp > 820 ? 8 : 4, sp > 820 ? 0.65 : 0.4);
    }
    // 斷肢落地失衡：缺雙腿硬落地直接癱倒；缺單腿高處落地絆倒；缺雙臂無手撐地重摔撲倒
    if (!this.ko && !this.wasGround && this.tripCd <= 0) {
      if (pen.crawl && sp > 240) {
        this.triggerRagdoll(sgn(this.vx) || this.facing, 0.62, 8.8, Math.max(190, Math.abs(this.vx) * 0.85));
        return;
      }
      if (pen.missingLegs === 1 && sp > 480) {
        this.triggerRagdoll(sgn(this.vx) || this.facing, 0.52, 8.2, Math.max(210, Math.abs(this.vx) * 0.82));
        return;
      }
      if (pen.missingArms >= 2 && sp > 620) {
        this.triggerRagdoll(sgn(this.vx) || this.facing, 0.48, 7.6, Math.max(200, Math.abs(this.vx) * 0.75));
        return;
      }
    }
    if (this.state === 'air') this.setState('idle');
  }

  // 純視覺層：觸發地葬操岩系專屬誇張姿勢與次級動態氣流脈衝（絕不影響物理與判定）
  triggerEarthPose(kind, dur = 0.24, updraft = 0) {
    this.earthPose = { kind, t: 0, max: Math.max(0.05, dur) };
    if (updraft > 0 && this.tails) {
      for (const tail of this.tails) {
        for (let i = 1; i < tail.pts.length; i++) {
          tail.pts[i].py += updraft * (0.6 + i * 0.14);
        }
      }
    }
    if (kind === 'stompPull') {
      this.squashX = 1.28; this.squashY = 0.74; this.squashT = 0.14;
    } else if (kind === 'stoneVault') {
      this.squashX = 0.72; this.squashY = 1.36; this.squashT = 0.16;
    } else if (kind === 'barrageRelease') {
      this.spawnAfter(0, true);
    }
  }

  // ---------------- 程序化動漫骨架動畫 ----------------
  targetPose() {
    const st = this.state, P = POSES, pen = this.getLimbPenalty();
    const isEarth = this.charId === 'earthking' || this.archetype === 'EARTH';
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    if (st === 'ragdoll') {
      const base = (this.onGround ? P.down : P.tumble).slice();
      base[1] += this.onGround ? 26 : 6; // 跌倒貼近地面不懸空
      if (this._ragJoint) {
        for (let i = 2; i < 12; i++) base[i] += this._ragJoint[i];
      }
      return base;
    }
    if (isEarth && this.earthPose && (st === 'idle' || st === 'run' || st === 'air' || (st === 'attack' && this.earthPose.kind === 'punchRock'))) {
      const ep = this.earthPose, k = clamp(ep.t / ep.max, 0, 1);
      if (ep.kind === 'stompPull') {
        if (ep.t < 0.034) return P.earthPrep; // 1~2 幀極速抬腿預備，0 操作延遲
        if (ep.t < 0.16) return mix(P.earthPrep, P.earthStompLift, easeOut((ep.t - 0.034) / 0.126));
        return mix(P.earthStompLift, P.idle, easeInOut((ep.t - 0.16) / Math.max(0.04, ep.max - 0.16)));
      }
      if (ep.kind === 'barrageRelease') return mix(P.earthBarragePoint, P.idle, easeInOut(k));
      if (ep.kind === 'airCast') return mix(P.earthAirPoint, P.jump, easeInOut(k));
      if (ep.kind === 'stoneVault') {
        if (ep.t < 0.05) return P.earthVaultCompress;
        return mix(P.earthVaultFlip, P.jump, easeOut((ep.t - 0.05) / Math.max(0.05, ep.max - 0.05)));
      }
      if (ep.kind === 'punchRock') return mix(P.earthPunchRock, P.idle, easeOut(k));
    }
    if (st === 'attack' && this.move) {
      const m = this.move, d = m.d;
      const W = P[d.pose + 'W'] || P.heavyW, A = P[d.pose + 'A'] || P.heavyA;
      if (m.t < d.st) return mix(m.fromPose, W, easeOut(Math.min(1, m.t / d.st)));
      if (m.t < d.st + d.ac) return mix(W, A, easeOut(Math.min(1, (m.t - d.st) / Math.max(0.02, d.ac * 0.45))));
      return mix(A, P.idle, easeInOut(Math.min(1, (m.t - d.st - d.ac) / d.rc)));
    }
    if (st === 'idle') {
      const p = P.idle.slice(), b = Math.sin(this.g.time * 3.6 + this.idx * 2);
      p[1] += b * 1.6 + (this.preSquat > 0 ? 6 : 0); p[2] += b * 2.2; p[4] += b * 3; p[6] -= b * 3;
      if (pen.crawl) {
        // 斷雙腿貼地支撐姿態
        p[1] += 28; p[2] = 62 + b * 4; p[3] = -28;
        p[4] = 32; p[5] = 12; p[6] = 24; p[7] = 8;
      } else if (pen.missingLegs === 1) {
        // 斷單腿微微失衡前傾
        p[1] += 6; p[2] += 10 + Math.sin(this.g.time * 5.2) * 5;
      }
      return p;
    }
    if (st === 'run') {
      const p = P.run.slice(), ph = this.walkPh, s = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
      if (this.preSquat > 0) p[1] += 5;
      if (pen.crawl) {
        // 斷雙腿匍匐拖行：骨盆貼地，用健在手臂往前扒地拖動
        p[1] += 29 + Math.abs(s) * 4;
        p[2] = 70 + s * 6; p[3] = -32;
        p[6] = 48 + s * 44; p[7] = p[6] - 18;
        p[4] = 48 + s2 * 44; p[5] = p[4] - 18;
        return p;
      }
      p[10] = 10 + 48 * s; p[11] = p[10] - 14 - 46 * Math.max(0, Math.sin(ph + 1.8));
      p[8] = 10 + 48 * s2; p[9] = p[8] - 14 - 46 * Math.max(0, Math.sin(ph + 1.8 + Math.PI));
      p[6] = 28 - 54 * s; p[7] = p[6] + 84; p[4] = 28 + 54 * s; p[5] = p[4] + 84;
      if (pen.missingLegs === 1) {
        // 斷單腿明顯跛行上下起伏＋重心歪斜
        const limp = Math.max(0, s);
        p[1] += 12 * limp;
        p[2] += 14 + 10 * limp;
      }
      return p;
    }
    if (this.charging()) {
      if (isEarth && st === 'chargeSkill') {
        // 萬石齊發蓄力：雙臂向兩側微張壓低重心、手腕與肩膀高頻確定性微震
        const p = P.earthBarrageHold.slice();
        const vib = Math.sin(this.g.time * 95) * (2.5 + this.chargeU * 4.5);
        p[1] += this.chargeU * 6;
        p[4] += vib; p[5] -= vib * 1.3; p[6] -= vib; p[7] += vib * 1.3;
        return p;
      }
      const p = (st === 'chargeSkill' ? P.chargeK : st === 'chargeDash' ? P.dodge : st === 'chargeThrow' ? P.smashW : P.chargeA).slice();
      const j = this.chargeU * 2.5;
      p[1] += this.chargeU * (st === 'chargeJump' ? 16 : 8);
      for (let i = 2; i < 12; i++) p[i] += rnd(-j, j);
      return p;
    }
    if (st === 'air') return this.vy < 0 ? P.jump : mix(P.jump, P.fall, clamp(this.vy / 700, 0, 1));
    if (st === 'dodge') return P.dodge;
    if (st === 'chase') return P.chase;
    if (st === 'block' || st === 'blockstun') return P.block;
    if (st === 'hitstun') return P.hit;
    if (st === 'launched') return this.launchT < 0.08 ? P.hit : P.tumble;
    if (st === 'knockdown' || st === 'ko') return this.onGround ? P.down : P.tumble;
    return P.idle;
  }

  animate(dt) {
    if (this.tripCd > 0) this.tripCd = Math.max(0, this.tripCd - dt);
    if (this.earthPose) {
      this.earthPose.t += dt;
      if (this.earthPose.t >= this.earthPose.max) this.earthPose = null;
    }
    // 布娃娃關節彈簧阻尼求解：四肢與頭部隨角速度／滑行慣性軟癱甩動
    if (this.state === 'ragdoll' && this.ragdoll && this._ragJoint && this._ragJointV) {
      const angV = this.ragdoll.angV || 0;
      const damp = Math.exp(-5.2 * dt);
      for (let i = 2; i < 12; i++) {
        const spring = -this._ragJoint[i] * 26;
        const whip = angV * ((i % 2 ? 1 : -1) * 34) - this.vx * 0.045;
        this._ragJointV[i] = (this._ragJointV[i] + (spring + whip) * dt) * damp;
        this._ragJoint[i] = clamp(this._ragJoint[i] + this._ragJointV[i] * dt, -75, 75);
      }
    }
    if (this.state === 'run') this.walkPh += dt * Math.abs(this.vx) / 62 * sgn(this.vx * this.facing);
    const tp = this.targetPose();
    const rate = this.state === 'ragdoll' ? 24 : this.earthPose ? 58 : this.state === 'attack' ? 68 : this.charging() ? 28 : 18;
    const k = 1 - Math.exp(-dt * rate);
    for (let i = 0; i < 12; i++) this.pose[i] += (tp[i] - this.pose[i]) * k;
    if (this.state === 'ragdoll' && this.ragdoll) {
      this.rot = this.ragdoll.ang;
    } else if (this.launched || (this.state === 'ko' && !this.onGround)) {
      this.rot = this.spin;
    } else {
      const tr = (this.state === 'knockdown' || this.state === 'ko') && this.onGround ? -Math.PI / 2 * this.facing : 0;
      this.rot = normAng(this.rot);
      this.rot += normAng(tr - this.rot) * (1 - Math.exp(-dt * 14));
    }
    if (this.squashT > 0) {
      this.squashT = Math.max(0, this.squashT - dt);
      const r = this.squashT / 0.12;
      this.squashX = lerp(1, this.squashX, clamp(r, 0, 1));
      this.squashY = lerp(1, this.squashY, clamp(r, 0, 1));
    } else {
      this.squashX = lerp(this.squashX, 1, Math.min(1, dt * 16));
      this.squashY = lerp(this.squashY, 1, Math.min(1, dt * 16));
    }
    this.solve();
    this.updateTails();
    if (Math.hypot(this.vx, this.vy) > 1050) this.spawnAfter(0.028);
    for (const a of this.after) a.a -= dt * 3.0;
    while (this.after.length && this.after[0].a <= 0) this.after.shift();
  }

  spawnAfter(interval, force = false) {
    this.afterT -= this.cfg().physics.dt;
    if (!force && this.afterT > 0) return;
    this.afterT = interval;
    const J = this.J, arr = new Float32Array(24);
    let i = 0;
    for (const k of ['hip', 'kf', 'ff', 'kn', 'fn', 'neck', 'sh', 'head', 'ef', 'hf', 'en', 'hn']) {
      arr[i++] = J[k].x; arr[i++] = J[k].y;
    }
    this.after.push({ p: arr, a: 0.55, col: this.launched ? '#ffffff' : this.ch.color });
    if (this.after.length > 10) this.after.shift();
  }

  solve() {
    const p = this.pose, fc = this.facing, J = this.J, B = BONES;
    const hip = { x: this.x + p[0] * fc, y: this.y - B.hip + p[1] }, L = p[2] * DEG;
    const pt = (o, a, len) => ({ x: o.x + Math.sin(a * DEG) * len * fc, y: o.y + Math.cos(a * DEG) * len });
    J.hip = hip; J.kf = pt(hip, p[8], B.thigh); J.ff = pt(J.kf, p[9], B.shin);
    J.kn = pt(hip, p[10], B.thigh); J.fn = pt(J.kn, p[11], B.shin);
    J.neck = { x: hip.x + Math.sin(L) * B.torso * fc, y: hip.y - Math.cos(L) * B.torso };
    J.sh = { x: J.neck.x - Math.sin(L) * 3 * fc, y: J.neck.y + Math.cos(L) * 3 };
    const ha = L + p[3] * DEG;
    J.head = { x: J.neck.x + Math.sin(ha) * 11 * fc, y: J.neck.y - Math.cos(ha) * 11 };
    J.ef = pt(J.sh, p[4], B.upper); J.hf = pt(J.ef, p[5], B.fore);
    J.en = pt(J.sh, p[6], B.upper); J.hn = pt(J.en, p[7], B.fore);
    const keys = ['hip', 'kf', 'ff', 'kn', 'fn', 'neck', 'sh', 'head', 'ef', 'hf', 'en', 'hn'];
    if (Math.abs(this.rot) > 0.001) {
      const cx = hip.x, cy = hip.y - 10, c = Math.cos(this.rot), s = Math.sin(this.rot);
      for (const k of keys) {
        const q = J[k], dx = q.x - cx, dy = q.y - cy;
        q.x = cx + dx * c - dy * s; q.y = cy + dx * s + dy * c;
      }
    }
  }

  initTails() {
    const J = this.J;
    const mk = (n, seg, w0, w1, col, anchor) => ({
      pts: Array.from({ length: n }, (_, i) => ({ x: J.head.x, y: J.head.y + i * seg, px: J.head.x, py: J.head.y + i * seg })),
      seg, w0, w1, col, anchor,
    });
    if (this.charId === 'breaker') {
      this.tails = [mk(6, 7, 4, 1.3, '#ff2d24', 'head'), mk(5, 7, 3.2, 1.1, '#c41414', 'head2')];
    } else if (this.charId === 'hyakki') {
      this.tails = [mk(6, 9, 10, 4, '#2d1659', 'hip'), mk(5, 8, 7, 2.5, '#5ee7ff', 'head')];
    } else {
      this.tails = [mk(5, 9, 12, 5, '#b87624', 'hip'), mk(4, 8, 6, 2, '#f4b938', 'head')];
    }
  }

  updateTails() {
    const J = this.J, fc = this.facing;
    for (const t of this.tails) {
      const ax = t.anchor === 'hip' ? J.hip.x - fc * 6 : J.head.x - fc * 6;
      const ay = t.anchor === 'hip' ? J.hip.y - 2 : J.head.y - 2;
      const p0 = t.pts[0];
      if (Math.hypot(p0.x - ax, p0.y - ay) > 180) for (const q of t.pts) { q.x = q.px = ax; q.y = q.py = ay; }
      p0.x = ax; p0.y = ay; p0.px = ax; p0.py = ay;
      for (let i = 1; i < t.pts.length; i++) {
        const q = t.pts[i], vx = (q.x - q.px) * 0.85, vy = (q.y - q.py) * 0.85;
        q.px = q.x; q.py = q.y; q.x += vx - fc * 0.08; q.y += vy + 0.34;
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < t.pts.length; i++) {
        const a = t.pts[i - 1], b = t.pts[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = (d - t.seg) / d;
        b.x -= dx * k; b.y -= dy * k;
      }
    }
  }
}
