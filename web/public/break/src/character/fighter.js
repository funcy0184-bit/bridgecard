'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 08 鬥士：狀態機、移動、掃掠碰撞（高速不穿牆）、撞擊破壞、受身、追擊、術式、骨架姿勢
// =====================================================================
const NULL_CTRL = { held: () => false, pressed: () => false, dirX: () => 0, update() {} };
const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const STUNNED = new Set(["hitstun", "launched", "blockstun", "knockdown", "embedded"]);
const LOCO = new Set(['idle', 'walk', 'run', 'crouch', 'air']);
const GROUND_FRICTION = { clash: 1650, hitstun: 2600, knockdown: 1500, ko: 1500, attack: 650, getup: 3000, tech: 1200, parry: 3000, recoil: 1800, steel: 3000, burst: 3000, chargeKi: 3000, chargeHeavy: 2400, block: 3000, ult: 3000 };
function normAng(a) { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; }

class Fighter {
  constructor(g, idx, charId) { this.g = g; this.idx = idx; this.J = {}; this.after = []; this.trail = []; this._cells = []; this.ext = { x: 0, y: 0 }; this.ctrl = NULL_CTRL; this.c = NULL_CTRL;
    this._st = 'idle'; this.sm = new StateMachine({ initial: 'Idle', hooks: FIGHTER_STATE_HOOKS, owner: this });   // V4.3 雙層狀態機
    if (g.bus) g.bus.on('BLOCK_INVALIDATED', e => Grab.onBlockInvalidated(this, e));   // 嵌牆宿主被打掉（防卡死鐵律 4）
    this.setChar(charId); }  // this.c 先給空控制器：第一次 update 之前被呼叫 startMove 也不會讀到 undefined
  setChar(id) { this.ch = CHARS[id]; this.charId = id; }
  get tier() { return tierOf(this.power); }
  get opp() { return this.g.fighters[1 - this.idx]; }
  get name() { return this.ch.name; }

  reset(x, facing) {
    const w = this.g.world;
    this.x = x; this.y = w.surfaceY(x, w.groundY - 200); this.vx = 0; this.vy = 0; this.facing = facing; this.onGround = true; this.wasGround = true;
    this.w = C.F.W; this.h = C.F.H;
    this.hp = C.HP; this.hpGhost = C.HP; this.power = 0;
    this._st = 'idle'; this.sm.reset('Idle'); this.stT = 0; this.move = null; this.charge = 0;
    this.hitstun = 0; this.launched = false; this.kbTier = 0; this.kbFrom = null; this.spin = 0; this.spinV = 0; this.rot = 0; this.bounces = 0; this.launchT = 0; this.odKeep = 0; this.knockdownT = undefined; this.dropUntil = 0;
    this.invuln = 0; this.lastImpact = -Infinity;
    this.cd = { DASH: 0, CHASE: 0 }; this.jumpSq = 0; this.airJumps = 1; this.airDash = 1; this.dashT = 0;
    this.techLock = 0; this.techInputTime = -9; this.chargeCue = 0; this.chargeCueAt = -9; this.wallAt = -9; this.wallNormal = 0; this.blockStart = -Infinity; this.combo = 0; this.comboDealt = 0;
    this.flash = 0; this.vib = 0; this.aura = 0; this.hang = 0; this.impactCd = 0; this.skidT = 0;
    this.parryLock = 0; this.coyote = 0; this.defenseSeen = false; this.wallCell = -1; this.chargeTime = 0; this.lastDefense = ''; this.lastGuardDelta = NaN; this.carried = null; this.objectAction = null;
    this.pose = POSE.idle.slice(); this.walkPh = 0; this.after.length = 0; this.trail.length = 0; this.afterT = 0;
    this.grabbedBy = null; this.grabTarget = null; this.grabUntil = 0; this.grabSafe = 0; this.grabDrag = false; this.ghost = false; this.embedHost = null; this.tossedBy = null; this.tossUntil = 0;
    this.airTop = this.y; this.chargeBroken = false; this.landAt = -Infinity; this.landSp = 0; this.grabAt = 0;   // V4.4 C8：落地壓扁、攜帶進度（render-state.js）
    this.jumpCutArmed = false; this.wallSlide = false; this.wallJumpLock = 0; this.wallJumpFrom = 0; this.dashDir = 0; this.dashVecY = 0; this.dashAir = false; this.dashReversed = false; this.dashStartup = 0;   // V4.4 立體機動（mobility.js）
    this.upLifts = UpAttack.P().airLifts; this.upRise = null; this.apexHang = 0;   // V4.4 升空上勾（up-attack.js）
    this.ko = false; this.lastTier = 0; this.chargeSoundT = 0;
    this.stats = { dealt: 0, maxKb: 0, destroyed: 0, clashes: 0, parries: 0, hits: 0 };
    this.solve(); this.initTails();
  }
  // V4.3：狀態只有這一個入口，一律交給雙層狀態機裁決（state-machine.js）
  //   why：'self'＝自己結束／自己的動作（預設）、'external'＝被打／被抓／拼拳、'force'＝重新開局或測試直接指定
  //   被擋下時回傳 false，舊的字串狀態也不會變
  get state() { return this._st; }
  set state(s) { this.setState(s, 'force'); }
  setState(s, why = 'self') {
    const next = primaryOf(s, this);
    const ok = this.sm.TryChangeState(next, V44.STATE_TIER[next], {
      reason: why, legacy: s, reenter: why === 'external' && s === this._st,
      apply: () => { if (s !== 'hitstun') this.chargeBroken = false; if (s !== 'air') { this.jumpCutArmed = false; this.wallSlide = false; } if (this._st !== s) { this._st = s; this.stT = 0; } },
    });
    if (ok && !LOCO.has(s)) this.jumpSq = 0;
    return ok;
  }
  // 主狀態跟著角色當下情況走（空中上升→下降、開始／結束攜帶）；切換中不動，避免用到舊資料
  syncState() {
    if (this.sm.busy) return;
    const p = primaryOf(this._st, this);
    if (p !== this.sm.state) this.sm.TryChangeState(p, V44.STATE_TIER[p], { reason: 'self', legacy: this._st });
  }
  faceOpp() { const o = this.opp; if (o && Math.abs(o.x - this.x) > 6) this.facing = sgn(o.x - this.x); }
  body() { return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h }; }
  hurtbox() {
    if (this.lying()) return { x: this.x - 44, y: this.y - 26, w: 88, h: 26 };
    const h = this.state === 'crouch' ? C.F.CROUCH_H : C.F.H;
    return { x: this.x - this.w / 2 - 4, y: this.y - h, w: this.w + 8, h };
  }
  lying() { return (this.state === 'knockdown' || this.state === 'ko') && this.onGround; }
  hitbox() {
    const m = this.move;
    if (!m || this.state !== 'attack' || !m.d.hit || !m.activeOn || m.t >= m.d.st + m.d.ac) return null;
    const h = m.d.hit, s = 1 + (m.charge || 0) * 0.35;
    const w = h.w * s, hh = h.h * s, cx = this.x + h.x * this.facing, cy = this.y + h.y;
    return { x: cx - w / 2, y: cy - hh / 2, w, h: hh };
  }

  // ---------------- 每一步 ----------------
  update(dt) {
    const g = this.g;
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt;
    for (const k of ['invuln', 'flash', 'techLock', 'hang', 'impactCd', 'vib', 'parryLock', 'wallJumpLock', 'apexHang']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    this.stT += dt; this.sm.update(dt);
    if (g.dbg.infHp) this.hp = C.HP;
    Momentum.decay(this, dt);   // 隱藏戰勢的消極衰減（src/combat/momentum.js）
    this.hpGhost = this.hpGhost > this.hp ? Math.max(this.hp, this.hpGhost - dt * (this.combo ? 160 : 1100)) : this.hp;
    this.c = g.inputLock ? NULL_CTRL : this.ctrl;
    this.coyote = this.onGround ? C.CONTROL.COYOTE : this.jumpSq > 0 ? this.coyote : Math.max(0, this.coyote - dt);   // V4.4：起跳預備中土狼時間暫停
    if (!this.c.held('block')) this.defenseSeen = false;
    const sp = (this.launched || this.state === 'embedded') && this.c.pressed('block');
    if (sp) this.defenseSeen = true;
    // 抓投雙向心跳（src/combat/grab.js）：合法被抓＝只釘在錨點上；任何單邊引用當步自己脫離
    if (Grab.heartbeat(this)) { Grab.pin(this); this.animate(dt); this.syncState(); return; }
    if (this.grabTarget) {
      if (g.time >= this.grabUntil) Grab.burst(this);   // V4.4：時間到對手爆氣彈開（grab.js）
      else if (this.c.pressed('object')) this.throwFighter();
      else if (this.c.pressed('heavy')) this.throwFighter(true);
      else if (this.c.pressed('dash') || (typeof RockCombat !== 'undefined' && RockCombat.merged() && this.c.pressed('block'))) { this.grabDrag = true; this.doDash(this.c.dirX(), 0); }   // L／Shift 合併：抓著人按 L／Shift 一樣拖行   // 拖行只走水平
    }
    Cancel.trySummon(this);   // Q／S+Q／W+Q：只送 SUMMON_REQUEST，不改主狀態（src/combat/cancel.js）
    this.think(dt, sp);
    if (this.grabTarget && this.grabDrag) {
      Grab.dragScrape(this);              // 刮地＋GRAB_DRAG_SCRAPE
      if (this.state !== 'dash') this.throwFighter();
    }
    this.physics(dt);
    this.airTop = this.onGround ? this.y : Math.min(this.airTop ?? this.y, this.y);   // 這次騰空的最高點（俯衝重砸算墜落高度）
    this.animate(dt);
    this.syncState();
  }
  think(dt, sp) {
    const c = this.c, dir = c.dirX(), F = C.F;

    switch (this.state) {
      case 'idle': case 'walk': case 'run': case 'crouch': case 'air':
        if (!this.actions()) this.locomotion(dt, dir); break;
      case 'dash': case 'dodge':
        if (this.state === 'dash') {
          if (this.dashStartup > 0) {
            this.dashStartup = Math.max(0, this.dashStartup - dt);
            if (this.dashStartup <= 0) this.spawnAfter(0, true);
            if (this.stT >= Mobility.P().dashCancelMinSec && ((!this.grabTarget && Mobility.dashCancel(this)) || this.actions())) break;
            break;
          }
          this.dashT -= dt; this.spawnAfter(0.025);
          if (dir && !this.dashAir) this.vx = approach(this.vx, dir * F.DASH / (1 + (this.carried?.mass || 0) * 0.065), F.ACCEL * dt);   // 八方向斜衝不修正，方向維持
          // V4.4 DashOmni：超級跳／跳、反向衝刺取消（mobility.js）；攻擊、抓、閃避走 actions()；拖行中不吃跳躍／反向
          if (this.stT >= Mobility.P().dashCancelMinSec && ((!this.grabTarget && Mobility.dashCancel(this)) || this.actions())) break;
          if (this.dashT <= 0) Mobility.dashEnd(this);   // 統一依 trackA.dash.endCarryRatio 保留慣性
          break;
        }
        this.dashT -= dt; this.spawnAfter(0.025);
        if (this.state === 'dodge' && this.invuln <= 0 && this.actions()) break;
        if (this.dashT <= 0) { this.setState(this.onGround ? 'idle' : 'air'); this.vx *= 0.6; }
        break;
      case 'chase': this.updateChase(); break;
      case 'attack': this.updateMove(dt); break;
      case 'chargeHeavy': this.updateCharge(dt); break;
      case 'grabStart':
        if (this.stT >= Grab.startupSec()) this.finishGrab();
        break;
      case 'pickup': case 'throw': if (this.objectAction) this.updateObject(); else Cancel.updateThrowRecovery(this); break;   // 投出對手後的 ThrowRelease：只收 K／Dash
      case 'block': {
        // L／Shift 合併的輸入寬容：按下後 leniencyFrames（3 幀）內補按方向＝改成閃避／衝刺（同時按偏了一點也不會變成格擋）
        const LK = typeof RockCombat !== 'undefined' && RockCombat.merged() ? RockCombat.P().defenseKey.leniencyFrames / 60 : 0;
        if (LK && !this.blockLenUsed && this.stT <= LK + 1e-9) {
          const x = c.dirX(), y = Number(c.held('down')) - Number(c.held('up'));
          if (x || y) { this.blockLenUsed = true; if (this.evade(x, y)) break; }
        }
        if (!c.held('block') && this.stT > C.DT) this.setState(this.onGround ? 'idle' : 'air');
        break;
      }
      case 'blockstun':
        this.hitstun -= dt;
        if (this.onGround && Math.abs(this.vx) > 160) this.skidFX(dt);
        if (this.hitstun <= 0) { this.setState(c.held('block') ? 'block' : this.onGround ? 'idle' : 'air'); this.blockStart = -Infinity; }
        break;
      case 'hitstun':
        if (this.combo >= 3 && this.defend()) { this.combo = 0; break; }
        this.hitstun -= dt;
        if (this.hitstun <= 0) { this.combo = 0; this.setState(this.onGround ? 'idle' : 'air'); }
        break;
      case 'launched': {
        this.hitstun -= dt; this.launchT += dt; this.spin += this.spinV * dt;
        if (sp && this.techLock <= 0) { this.techInputTime = this.g.time; this.techLock = C.TECH_LOCK; }
        if ((this.hitstun <= 0 || (this.combo >= 3 || this.bounces > 0) && sp) && !this.ko) {
          if (sp && Ricochet.techAllowed(this, Math.hypot(this.vx, this.vy))) {
            const ahead = C.TECH_WINDOW;
            const nearSurface = this.vy > 0 && this.g.world.solidAt(this.x, this.y + this.vy * ahead) ||
              this.g.world.solidAt(this.x + this.vx * ahead, this.y - 44);
            if (!nearSurface) this.airRecover(false);
          }
          else if (Math.hypot(this.vx, this.vy) < 480) this.airRecover(true);
        }
        this.spawnAfter(0.035);
        break;
      }
      case 'embedded':
        if (sp) {
          this.techInputTime = this.g.time; this.tryTech('wall');
          this.vx = this.wallNormal * 260;
        } else if (Grab.embedOver(this)) Grab.popOut(this);   // 時間到或宿主被打掉 → AirFall
        break;
      case 'clashFreeze': {
        // V4.4 定稿 06 物理拼拳（src/core/clash-manager.js）：0.35 秒微時停，按住 K＝硬頂（結算時才看有沒有按著）；
        //   方向＋L／Space／Shift＝借力拉開（這裡記下來，結算在 ClashManager，雙方同一步進出）
        const M = this.g.clashManager;
        if (!M.isFrozen(this)) { this.clashMove = null; this.setState(this.onGround ? 'idle' : 'air'); break; }   // 沒有對應的拼拳：自己脫離
        const L = c.pressed('block', false), lx = L ? (L.x ?? c.dirX()) : 0;
        if (c.pressed('jump')) M.pull(this, 'jump', c.dirX());
        else if (c.pressed('dash')) M.pull(this, 'dash', c.dirX());
        else if (L && lx) { c.pressed('block'); M.pull(this, 'dodge', lx); }
        break;
      }
      case 'clash':
        this.spawnAfter(0.045);
        if (this.stT >= C.CLASH.RUSH_LOCK && !this.actions() && this.stT >= C.CLASH.RUSH_END) this.setState(this.onGround ? 'idle' : 'air');
        break;
      case 'knockdown':
        if (this.stT >= (this.knockdownT ?? C.KNOCKDOWN_T) && !this.ko) { this.setState('getup'); this.invuln = C.GETUP_T + 0.12; }
        break;
      case 'getup': if (this.stT >= C.GETUP_T) { this.grabSafe = this.g.time + Grab.immunitySec(); this.combo = 0; this.setState('idle'); } break;
      case 'tech': if (this.stT >= 0.10) { this.combo = 0; this.setState(this.onGround ? 'idle' : 'air'); } break;
      case 'parry': if (this.stT > 0.05 && this.actions()) break; if (this.stT >= 0.2) this.setState(this.onGround ? 'idle' : 'air'); break;
      case 'recoil': if (this.stT >= 0.17) this.setState(this.onGround ? 'idle' : 'air'); break;
      case 'ko': break;
    }
  }
  defend() {
    const c = this.c, edge = c.pressed('block', false);
    if (!edge && (c.human || !c.held('block') || this.defenseSeen)) return false;
    this.defenseSeen = true;
    const x = edge?.x ?? c.dirX(), y = edge?.y ?? (Number(c.held('down')) - Number(c.held('up')));
    if (edge && (x || y)) return this.evade(x, y, edge);
    this.dropObject();
    if (c.human && !x) this.faceOpp();
    if (edge) c.pressed('block');
    this.enterBlock(edge);
    return true;
  }
  // 方向＋L（L／Shift 合併後一樣）：地面＝閃避滑步（無敵幀）；空中＝八方向衝刺（OVERDRIVE IMPACT，合併關掉時照舊空中閃避）
  evade(x, y, edge = null) {
    const c = this.c;
    if (!this.onGround && typeof RockCombat !== 'undefined' && RockCombat.merged()) {
      if (this.cd.DASH > 0 || this.airDash <= 0) return false;
      if (edge) c.pressed('block'); this.dropObject(); this.move = null;
      return this.doDash(x, y);
    }
    // L 優先序（定稿 04）：擊飛中按 L＝受身（update 先吃掉）→ 近身「地面」S+L＝微閃避 → 方向＋L＝閃避 → 原地 L＝彈反／格擋
    const micro = y > 0 && this.onGround && Math.hypot(this.x - this.opp.x, this.y - this.opp.y) < C.DEFENSE.MICRO_RANGE;
    if (this.cd.DASH > 0 || (!this.onGround && this.airDash <= 0)) return false;
    if (edge) c.pressed('block'); this.dropObject(); this.move = null;
    if (!this.onGround) this.airDash--;
    const norm = Math.hypot(x, y);
    this.vx = micro ? (x || -this.facing) * 290 : x * 720 / norm || (this.onGround && y > 0 ? -this.facing * 490 : 0);
    if (!this.onGround || y < 0 && !micro) { this.vy = micro ? -60 : y * 660 / norm; if (this.vy < 0) this.onGround = false; }
    this.microDodge = micro; this.setState('dodge'); this.dashT = micro ? C.DEFENSE.MICRO_T : C.DEFENSE.DODGE_T;
    this.invuln = micro ? 0.048 : 0.082; this.cd.DASH = C.F.DASH_CD;
    this.spawnAfter(0, true); this.g.sfx.whoosh(0.4);
    return true;
  }
  actions() {
    const c = this.c;
    if (this.defend()) return true;
    const objectEdge = c.pressed('object');
    if (objectEdge && this.beginObject(objectEdge)) return true;
    const dash = c.pressed('dash', false);
    if (dash && (this.tryChase(dash.x, true) || this.cd.DASH <= 0 && this.doDash(dash.x ?? c.dirX(), dash.y))) {
      c.pressed('dash'); return true;
    }
    if (this.carried) return false;
    if ((c.pressed('heavy') || c.held('heavy')) && this.enterChargeHeavy()) return true;
    return this.tryLight();
  }
  locomotion(dt, dir) {
    const c = this.c, F = C.F, g = this.g;
    const wall = Mobility.wallSide(this);
    if (wall && c.pressed('jump', false)) { c.pressed('jump'); Mobility.wallJump(this, wall); }
    if (typeof Ledge !== 'undefined' && Ledge.tryMantle(this, dir) !== null) return;   // OVERDRIVE IMPACT：牆頂離頭頂 35 px 內、按著朝牆＝翻上去   // 蹬牆跳（V4.4：數值進調校檔、之後短暫不往牆拉）
    if (this.onGround && c.held('down') && c.pressed('jump', false) && Jump.onOneWay(this)) { c.pressed('jump'); Jump.dropThrough(this); }   // O3：站在單向樓板上 S+Space＝往下穿
    if ((this.onGround || this.coyote > 0 || this.airJumps > 0) && c.pressed('jump')) {
      if (this.onGround || this.coyote > 0) { if (this.jumpSq <= 0) this.jumpSq = F.JUMP_SQUAT; }
      else if (this.airJumps > 0) { this.airJumps--; Jump.airJump(this, c.dirX()); Mobility.arm(this); g.fx.ring(this.x, this.y, 6, 36, 0.25, '#ffffff', 2, { squash: 0.35 }); }
    }
    if (this.jumpSq > 0) {
      this.jumpSq -= dt;
      if (this.jumpSq <= 0 && (this.onGround || this.coyote > 0)) { this.coyote = 0; this.vy = -F.JUMP; this.onGround = false; this.setState('air'); Mobility.arm(this); g.dustFX(this.x, this.y, 4, 0.5); }
    }
    const run = (this.state === 'run' || c.held('dash')) && dir && !c.held('down');
    const ms = (run ? F.RUN : F.WALK) / (1 + (this.carried?.mass || 0) * 0.065);
    if (this.onGround) {
      if (c.held('down')) { this.setState('crouch'); this.vx = approach(this.vx, 0, F.FRICTION * dt); }
      else if (dir) { this.vx = approach(this.vx, dir * ms, F.ACCEL * dt); this.setState(run && c.held('dash') ? 'run' : 'walk'); }
      else { this.vx = approach(this.vx, 0, F.FRICTION * dt); this.setState('idle'); }
    } else {
      Mobility.airSteer(this, dt, dir, ms);              // V4.4：同向高加速、反向高煞車
      if (c.held('down') && this.vy > -200 && this.hang <= 0) this.vy = Math.max(this.vy, F.FAST_FALL);
      Mobility.jumpCut(this, c.held('jump'));            // V4.4 可變跳高：上升中放開 Space 截斷一次
      if (!c.held('down')) Mobility.wallSlide(this, dir, wall); else this.wallSlide = false;
      this.setState('air');
    }
    if (dir) this.facing = dir;
  }
  // V4.4 DashOmni：地面／空中八方向（地面往上＝直接離地斜衝、地面往下＝水平）；o.reverse＝衝刺中反向取消（不吃空中次數）
  doDash(dir, vertical, o = {}) {
    const c = this.c, F = C.F;
    if (!this.onGround && this.airDash <= 0 && !o.reverse) return false;
    if (dir) this.facing = dir;
    const carryScale = 1 / (1 + (this.carried?.mass || 0) * 0.065);
    const v = Mobility.dashVector(this, dir, vertical ?? (Number(c.held('down')) - Number(c.held('up'))));
    if (!v.air) { this.vx = v.x * F.DASH * carryScale; }
    else {
      if (!this.onGround && !o.reverse) this.airDash--;
      this.vx = v.x * F.AIR_DASH * carryScale; this.vy = v.y * F.AIR_DASH * carryScale;
      if (this.onGround && v.y < 0) this.onGround = false;   // 地面往上斜衝：直接離地
    }
    this.dashDir = Math.sign(v.x); this.dashVecY = v.y; this.dashAir = v.air; this.dashReversed = !!o.reverse; this.dashStartup = Mobility.dashStartupSec(); this.upRise = null; this.apexHang = 0;
    this.setState('dash'); this.stT = 0; this.dashT = v.air ? F.AIR_DASH_T : F.DASH_T; this.invuln = 0; this.cd.DASH = F.DASH_CD; this.move = null;
    if (typeof Juice === 'undefined' || Juice.micro('dashRingEnabled')) this.g.fx.ring(this.x, this.y - 44, 6, 56, 0.16, this.ch.color, 3, { squash: 0.72 });
    this.g.dustFX(this.x, this.y, 5, 0.6, -sgn(this.vx)); this.g.sfx.whoosh(0.5); this.spawnAfter(0, true);
    return true;
  }
  canChase(dir = this.c.dirX(), anticipate = false) {
    const o = this.opp, dx = o.x - this.x, dy = o.y - this.y;
    return o.launched && !o.ko && o.kbFrom === this && !this.carried &&
      this.cd.CHASE <= 0 &&
      (!dir || Math.abs(dx) < 36 || dir === sgn(dx)) &&
      (anticipate || Math.hypot(dx, dy) > C.CHASE.MIN_GAP) &&
      (typeof Pursuit === 'undefined' || Pursuit.allowed(this, dir, anticipate)) &&   // OVERDRIVE IMPACT：空中／衝刺中、150 px 內、前方沒有石頭牆才吸
      this.g.clearLine(this.x, this.y - 38, o.x, o.y - 38);
  }
  tryChase(dir, anticipate = false) {
    if (!this.canChase(dir, anticipate)) return false;
    this.chaseAttack = !anticipate;
    { const o = this.opp; this.chaseNear = Math.abs(o.x - this.x) < C.CHASE.REACH && Math.abs(o.y - this.y) < 48; }   // V4.4：起手就貼著（升空上勾把雙方一起帶上去）
    this.cd.CHASE = C.CHASE.COOLDOWN; this.move = null;
    this.setState('chase');
    this.g.sfx.whoosh(0.9);   // OVERDRIVE IMPACT：追擊不再畫速度線（原本每次追擊都全畫面速度線）
    this.updateChase(anticipate);
    return true;
  }
  updateChase(anticipate = false) {
    const o = this.opp, c = this.c, cfg = C.CHASE;
    const dx = o.x - this.x, dy = o.y - this.y, dir = c.dirX();
    const close = Math.abs(dx) < cfg.REACH && Math.abs(dy) < 48 && !anticipate;
    const away = dir && Math.abs(dx) >= 36 && dir !== sgn(dx);
    if (close || away || this.stT >= cfg.TIME || !o.launched || o.ko ||
        !this.g.clearLine(this.x, this.y - 38, o.x, o.y - 38)) {
      this.vx = close && this.chaseNear ? o.vx : this.vx * (close ? 0.32 : 0.22);   // 貼身起手的追擊＝鎖定：結束時跟對手同速，不會衝過頭
      this.vy *= 0.32;
      this.setState(this.onGround ? 'idle' : 'air');
      if (close && !away && o.launched && !o.ko) {
        this.hang = this.onGround ? 0 : 0.17;
        this.g.fx.ring(this.x, this.y - 42, 8, 62, 0.22, this.ch.color2, 2);
        if ((c.pressed('heavy') || c.held('heavy')) && this.enterChargeHeavy()) return;
        if (!this.tryLight(false) && this.chaseAttack) this.doLight();
      }
      return;
    }
    this.facing = Math.abs(dx) > 5 ? sgn(dx) : this.facing;
    const steerY = Number(c.held('down')) - Number(c.held('up'));
    const tx = dx + o.vx * cfg.LEAD, ty = dy + o.vy * cfg.LEAD + steerY * 25;
    const distance = Math.hypot(tx, ty) || 1;
    const speed = Math.min(cfg.SPEED, distance / (C.DT * 2));
    this.vx = tx / distance * speed;
    this.vy = ty / distance * speed;
    if (this.onGround && this.vy < -80) this.onGround = false;
    this.spawnAfter(0.024);
  }
  tryLight(allowChase = true) {
    const input = this.c.pressed('light');
    if (allowChase && (input || this.c.held('light')) && this.tryChase(input?.x)) return true;
    return (input || this.c.held('light')) ? this.doLight(input) : false;
  }
  doLight(edge) {
    if (this.carried) return false;
    const c = this.c, dir = edge?.x ?? c.dirX();
    const y = edge?.y ?? (Number(c.held('down')) - Number(c.held('up')));
    const id = y < 0 ? 'upper' : y > 0 ? (this.onGround ? 'sweep' : 'stomp')
      : this.onGround ? (dir ? 'jab2' : 'jab') : 'air';
    this.startMove(id, { dir });
    return true;
  }
  startMove(id, o = {}) {
    const d = this.ch.moves[id]; if (!d) return;
    const dir = o.dir ?? this.c.dirX();
    // OVERDRIVE IMPACT：前方 130 px 內有石頭／牆 → 沒按方向或按「後」都不轉身、也不自動轉向敵人（原地揮擊石頭／牆，rock-combat.js）
    const rockLock = typeof RockCombat !== 'undefined' && RockCombat.P() && RockCombat.lockFacing(this, dir);
    if (rockLock) { /* 面向不變 */ }
    else if (dir) this.facing = dir;
    else this.faceOpp();
    this.move = { id, uid: this.g.attackId = (this.g.attackId || 0) + 1, d, t: 0, charge: o.charge || 0, level: clamp(o.level ?? (o.charge || 0) / C.CHARGE.CAP[this.tier], 0, 1), aim: o.aim || null, hitSet: new Set(), hitAny: false,
      inheritedSpeed: Math.hypot(this.vx, this.vy), fallFrom: this.airTop ?? this.y, clashed: false, envDone: false, activeOn: false, from: this.pose.slice() };
    this.setState('attack'); this.stT = 0; this.trail.length = 0;
    if (typeof RockCombat !== 'undefined' && RockCombat.P()) RockCombat.onStart(this, this.move);   // 記下前方的石頭／牆與方向（判定開始那一步打出去）
  }
  updateMove(dt) {
    const m = this.move; if (!m) { this.setState(this.onGround ? 'idle' : 'air'); return; }   // 保險：狀態跟招式對不上就回待機，不讓整個遊戲當掉
    const d = m.d, c = this.c;
    if (!this.onGround && c.dirX()) this.vx = approach(this.vx, c.dirX() * C.F.WALK, C.F.AIR_ACCEL * dt * 0.23);
    m.t += dt;
    const A = d.st, B = A + d.ac, E = B + d.rc;
    if (!m.activeOn && m.t >= A) { m.activeOn = true; this.onActive(); if (this.move !== m) return; }
    // V4.3 取消窗口（src/combat/cancel.js）：J 命中／被擋可接 J／K／Dash／Grab／Jump／Dodge／Q；K 命中只接 Dash／Jump／Q；
    // J 揮空只在收招前段接 J 連段；K 揮空不能提前取消
    const cancels = Cancel.targets(m);
    if (cancels.size && Cancel.run(this, cancels)) return;
    if (m.activeOn && m.t < B) {
      const hand = this.J[d.limb] || this.J.hn; if (hand) { this.trail.push({ x: hand.x, y: hand.y, t: this.g.time }); if (this.trail.length > 10) this.trail.shift(); }

    }
    if (m.t >= E) { this.move = null; this.setState(this.onGround ? 'idle' : 'air'); }
  }
  onActive() {
    const m = this.move, d = m.d, g = this.g;
    if (typeof RockCombat !== 'undefined' && m.rock) RockCombat.onActive(this, m);   // OVERDRIVE IMPACT：打石頭／剝牆，依方向發射
    if (!m.rock && !d.charge && !this.c.dirX() && this.facing * (this.opp.x - this.x) > 0 &&
        Math.abs(this.opp.x - this.x) < 105 && Math.abs(this.opp.y - this.y) < 68) {
      this.vx = this.facing * Math.min(560, 8 * Math.abs(this.opp.x - this.x));
    } else if (d.lunge) { if (this.onGround) this.vx = this.facing * Math.max(this.vx * this.facing, d.lunge * (1 + m.charge * 0.5)); else this.vx += this.facing * d.lunge * 0.35; }
    // V4.4 升空上勾：W+J／W+K 在判定開始這一步起跳（up-attack.js）；其他有 rise 的招照舊
    if (!UpAttack.lift(this, m) && d.rise && this.onGround) { this.vy = -d.rise * (0.7 + 0.5 * m.charge); this.onGround = false; }
    if (!d.charge) this.spawnAfter(0, true);
    if (d.airVy) this.vy = d.airVy;
    if (d.hang) this.hang = d.hang;
    if (d.id === 'meteor') this.vy = Math.max(this.vy, 260);
    g.sfx.whoosh(d.charge ? 0.55 + m.charge * 0.45 : 0.28);
    if (m.charge > 0.3) { const hb = this.hitbox(); if (hb) g.fx.ring(hb.x + hb.w / 2, hb.y + hb.h / 2, 8, 60 + m.charge * 80, 0.25, this.ch.color, 3 + m.charge * 3); }
    if (d.charge && typeof Overdrive !== 'undefined') Overdrive.release(g, this, m);   // 手感精修：滿蓄（u ≥ 0.98）＝TRUE OVERDRIVE 前方全清（overdrive.js）
    if (d.charge && g.shockwaves && (typeof RockCombat === 'undefined' || RockCombat.shockwaveOn())) g.shockwaves.spawn(this, m);   // OVERDRIVE IMPACT：通用衝擊波光彈預設關（trackA.overdriveImpact.shockwaveEnabled）   // V4.4 C3：蓄到 0.5／0.8 另外發出 MEDIUM／HEAVY 衝擊波（src/combat/shockwave.js）
  }
  // 重攻擊／術式的判定框打到結構（直接打牆、打地板）
  envStrike() {
    const m = this.move; if (!m) return;
    const d = m.d, hb = this.hitbox(); if (!hb) return;
    const w = this.g.world, cs = C.CELL;
    const c0 = Math.floor(hb.x / cs), c1 = Math.floor((hb.x + hb.w) / cs), r0 = Math.floor(hb.y / cs), r1 = Math.floor((hb.y + hb.h) / cs);
    let hx = 0, hy = 0, n = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (w.inside(c, r) && w.mat[r * C.COLS + c]) { hx += (c + 0.5) * cs; hy += (r + 0.5) * cs; n++; }
    if (n < 2) return;
    m.envDone = true; hx /= n; hy /= n;
    this.g.envStrike(this, hx, hy, d, m.charge, m.level ?? 0);
  }
  // 觸控是按住超過門檻才進蓄力，門檻那段時間直接算進蓄力量，手感跟鍵盤一致
  beginObject(edge) {
    // E 仲裁：手上有殘骸＝丟；空手＝先抓附近的人（優先防禦／受擊／嵌牆中的）；沒人可抓才撿殘骸
    if (!this.carried && Grab.pick(this, this.g.fighters)) {
      this.move = null; this.setState('grabStart'); this.flash = 0.08; return true;
    }
    // V4.4：撿／丟殘骸一律走場景橋接（worldBridge），不直接改殘骸物件
    const B = this.g.worldBridge, d = this.carried || B.queryNearestDebris(this)?.ref;
    if (!d) return false;
    const throwing = this.carried === d, c = this.c;
    const x = edge?.x ?? c.dirX(), y = edge?.y ?? (Number(c.held('down')) - Number(c.held('up')));
    this.move = null;
    this.objectAction = { d, id: B.debrisId(d), x: x || (!y ? this.facing : 0), y };
    if (!throwing) d.reserved = this;
    this.setState(throwing ? 'throw' : 'pickup');
    return true;
  }
  // V4.4 戰損等級 0～1（不畫血條，交給視覺端；src/combat/critical.js）
  get damageLevel() { return Critical.damageLevel(this); }
  // V4.4 CharacterRenderState（21 個欄位，凍結）：Track B 只看這個畫角色（src/character/render-state.js）
  renderState() { return RenderState.build(this); }
  // 丟殘骸的出手速度（越重越慢、戰勢越高越快）；AI 估算拋物線也用這個（src/ai/ai-modes.js）
  throwSpeed(d) { return clamp((990 + this.power * 7) / (1 + d.mass * 0.035), 590, 1590); }
  updateObject() {
    const action = this.objectAction, d = action.d, throwing = this.state === 'throw';
    this.vx *= 0.85;
    if (this.stT < 0.035 + d.mass * 0.004) return;
    this.objectAction = null; this.setState(this.onGround ? 'idle' : 'air');
    const B = this.g.worldBridge;
    if (throwing) {
      const n = Math.hypot(action.x, action.y), speed = this.throwSpeed(d);
      // 橋接拒絕（殘骸卡在牆裡）＝留在手上，不後座、不出聲
      if (!B.spawnThrownDebris(action.id, this.idx, { x: action.x / n * speed, y: action.y / n * speed })) return;
      this.vx -= action.x / n * Math.min(145, 22 + d.mass * 8);
      this.g.sfx.whoosh(clamp(0.45 + d.mass * 0.05, 0.5, 1));
    } else {
      d.reserved = null;
      if (d.on && B.queryNearestDebris(this)?.ref === d) B.pickupDebris(action.id, this.idx);
    }
  }
  finishGrab() {
    const o = this.opp, g = this.g;
    this.setState(this.onGround ? 'idle' : 'air');
    if (o.state === 'grabStart') {
      // 同一刻互抓：雙方 ClashRecoil（規格）
      this.setState('recoil'); o.setState('recoil', 'external'); this.vx = -this.facing * 240; o.vx = -o.facing * 240;
      g.fx.ring((this.x + o.x) / 2, this.y - 45, 4, 65, 0.2, '#fff', 3); return;
    }
    if (o.invuln > 0 || !Grab.grabbable(this, o) || !g.clearLine(this.x, this.y - 44, o.x, o.y - 44)) return;
    this.grabAt = g.time; this.grabUntil = g.time + Grab.carrySec(o.state);   // 一般 1.2 秒；破防／拉牆 1.5 秒
    o.dropObject(); o.releaseGrab(); o.move = null; o.charge = o.aura = 0; o.launched = false;
    o.grabbedBy = this; this.grabTarget = o;
    if (!o.setState('held', 'external')) { o.grabbedBy = null; this.grabTarget = null; return; }   // 被狀態機擋下就不成立
    this.syncState();
  }
  // 放開手上的人（防卡死鐵律 3）：平常呼叫＝請狀態機離開攜帶，由 Carry exit 回頭呼叫這裡；
  // 狀態機切換中（busy，就是 Carry exit 本身）才真的解綁：雙方引用清掉、對方走安全射線放到牆外、Grabbed 自己結束
  releaseGrab() {
    if (!this.grabTarget) return;
    if (!this.sm.busy && CARRY_STATES.has(this.sm.state)) {
      const p = primaryOf(this._st, { vy: this.vy, airJumps: this.airJumps, move: this.move });
      this.sm.TryChangeState(p, V44.STATE_TIER[p], { reason: 'self', legacy: this._st });
    }
    if (this.grabTarget) Grab.unbind(this);   // 不在攜帶中（不一致）或正在 exit 裡：直接解綁
  }
  // V4.4（grab.js）：方向＋E 八方向猛擲、W+E 高拋（接 K 全壘打）、S+E 灌籃（越高越重）、K 零距離爆轟；拖行結束也走這裡
  throwFighter(punch = false) {
    const o = this.grabTarget; if (!o) return;
    const x = this.c.dirX(), y = Number(this.c.held('down')) - Number(this.c.held('up')), kind = Grab.throwKind(x, y, punch);
    const dunk = kind === 'DUNK' ? Grab.dunkScale(this) : 1;   // 放手前量高度（持有者還在原位）
    this.releaseGrab();
    const force = ((punch ? 1800 : 1400) + this.power * 13 + Math.hypot(this.vx, this.vy) * 0.3) * dunk;
    const res = Combat.applyHit(this.g, this, o, { dmg: punch ? 95 : 65, kb: force, dirX: x || (!y ? this.facing : 0),
      dirY: y || -0.18, hs: 0.11, heavy: true, grade: 2, tier: this.tier, unblockable: true, throwKind: kind, dunk: kind === 'DUNK' });   // 投擲算重擊層頓幀
    if (kind === 'TOSS' && res === 'hit') Grab.toss(this, o);
    o.grabSafe = this.g.time + Grab.immunitySec(); Momentum.gain(this, 3);
    this.move = null; this.setState('throw');   // ThrowRelease：收招中只能接 K 或 Dash
  }
  dropObject() {
    if (this.objectAction) { this.objectAction.d.reserved = null; this.objectAction = null; }
    const d = this.carried;
    if (!d) return;
    d.carrier = null; d.owner = null; d.thrown = false;
    if (this.g.debris.cells(d).length) { d.x = this.x; d.y = this.y - 46; }
    d.vx = this.vx * 0.3; d.vy = -70;
    this.carried = null;
  }
  enterChargeHeavy() {
    this.move = null; this.charge = 0; this.chargeTime = this.c.touch ? C.TOUCH.TAP_T : 0;
    this.setState('chargeHeavy');
    return true;
  }
  updateCharge(dt) {
    const c = this.c, g = this.g;
    const abort = c.pressed('abort');
    if (abort || this.defend()) {
      this.charge = this.aura = 0;
      if (abort) this.setState(this.onGround ? 'idle' : 'air');
      return;
    }
    this.chargeTime += dt;
    // 物理參數表：蓄力進度 u＝t／2.4 秒（連續），蓄力值＝u × 戰勢階上限；越過 25／50／75／100% 記在 chargeCue／chargeCueAt（給作畫、音效接拳頭閃光＋低頻頓點）
    // 短按（< chargeHoldThresholdSec）＝普通重擊，長按才算蓄力
    const holding = this.chargeTime >= TUNE.chargeAndShockwave.chargeHoldThresholdSec, cap = C.CHARGE.CAP[this.tier];
    const u0 = Weight.chargeLevel(this.chargeTime - dt), u = Weight.chargeLevel(this.chargeTime);
    this.charge = cap * u;
    if (holding) {
      for (const cue of Weight.cuesCrossed(u0, u)) { this.chargeCue = cue; this.chargeCueAt = g.time; }
      // OVERDRIVE IMPACT 速度線：只在蓄力 ≥ 75% 才畫，越蓄越密；蓄滿 100%（TRUE OVERDRIVE）那一下全畫面最強
      const SL = typeof OI_CONFIG !== 'undefined' && OI_CONFIG ? OI_CONFIG.speedLines.chargeLevel : 0.75;
      if (u >= SL && g.fx && g.fx.speed) {
        if (u0 < 1 && u >= 1) { g.fx.speed(this.x, this.y - 50, 0.45, 4); if (g.fx.flashScreen) g.fx.flashScreen(0.12, this.ch.color); }
        else g.fx.speed(this.x, this.y - 50, 0.12, u >= 1 ? 3 : 1 + 2 * (u - SL) / Math.max(1e-6, 1 - SL));
      }
      // O4 動作即時微回饋：蓄力跨過 0.50／0.80 門檻時在拳頭位置爆出清晰臨界閃光＋清脆提示音（免看 UI 數字條盲抓時機）
      const midT = TUNE.chargeAndShockwave.shockwaveMidThreshold, heavyT = TUNE.chargeAndShockwave.shockwaveHeavyThreshold;
      const crossedMid = u0 < midT - 1e-9 && u >= midT - 1e-9, crossedHeavy = u0 < heavyT - 1e-9 && u >= heavyT - 1e-9;
      if (crossedMid || crossedHeavy) {
        const fist = this.J.hf || { x: this.x + this.facing * 24, y: this.y - 48 };
        if (typeof Juice === 'undefined' || Juice.micro('chargeFlashEnabled')) {
          g.fx.ring(fist.x, fist.y, 4, crossedHeavy ? 72 : 48, crossedHeavy ? 0.28 : 0.22, crossedHeavy ? '#ffd400' : '#7ff3ff', crossedHeavy ? 4.5 : 3.5);
          if (crossedHeavy) g.fx.ring(fist.x, fist.y, 4, 42, 0.2, '#ffffff', 3);
        }
        if (g.sfx && g.sfx.chargeCue) g.sfx.chargeCue(crossedHeavy ? heavyT : midT);
      }
      // 蓄力場（挖地、特效）照舊曲線的速度：製作人決定「蓄力變快、挖地照舊」
      const field = cap * Weight.fieldLevel(this.chargeTime);
      this.aura = Math.max(this.aura, field);
      g.chargeFX(this, field, dt);
      if (g.bus) g.bus.emit(V43C.EVENTS.CHARGE_TICK, V43C.make.chargeTick({ sourceId: this.idx, position: { x: this.x, y: this.y - this.h / 2 },
        chargeLevel: field, battleMomentum: Momentum.normalized(this) }));   // 每步更新場景的蓄力場
    }
    const dir = c.dirX();
    if (dir) this.facing = dir;
    this.vx = approach(this.vx, dir * 72, 2400 * dt);
    if (!c.held('heavy')) {
      const id = c.held('up') ? 'heavyUp' : c.held('down') ? (this.onGround ? 'slam' : 'meteor') : 'heavy';
      const charge = holding ? this.charge : 0; this.charge = 0;
      // V4.4 C3 衝擊波（shockwave.js）：蓄力等級＝蓄了自己上限的幾成（0.5 MEDIUM、0.8 HEAVY，每個戰勢階都一樣要蓄多久）；
      // 方向＝放開當下按的 W/A/S/D，地面上往下不算
      this.startMove(id, { charge, level: charge / cap, aim: { x: c.dirX(), y: Number(c.held('down')) - Number(c.held('up')), ground: this.onGround } });
    }
  }
  enterBlock(edge) {
    this.move = null; this.setState('block'); this.blockLenUsed = false;
    this.guardStamp = edge?.stamp ?? this.g.combatStamp;
    this.blockStart = edge && this.parryLock <= 0 ? (edge.stamp ?? this.g.combatStamp) : -Infinity;
    if (edge && this.parryLock <= 0) this.parryLock = C.DEFENSE.RETRY;
  }
  airRecover(natural) {
    this.launched = false; this.combo = 0; this.setState('air');
    if (!natural) {
      this.vx *= 0.35; this.vy = Math.min(this.vy * 0.3, -280); this.invuln = 0.2;
      this.g.fx.ring(this.x, this.y - 44, 8, 60, 0.25, '#ffffff', 3); this.g.fx.text(this.x, this.y - 112, 'シュッ', 18, '#fff', 0.45, { rot: 0 }); this.g.sfx.ui();
    }
  }
  takeDebris(d, sp) {
    // 手感精修：只有玩家按 E 丟出來的東西（含反抽回去的）和被人打飛的道具會傷人；建築失去支撐掉下來、破壞噴出的碎石＝無傷、不斷招
    if (!d.thrown && !d.prop) return;
    const energy = d.pickable ? this.g.debris.impactPower(d, sp) : sp * Math.sqrt(d.w * d.h) / 15000;
    const body = this.hurtbox();
    const impact = d.thrown ? clamp(Math.sqrt(energy) / 3, 0, 1) : 0;
    const h = {
      dmg: clamp(energy * 36, 7, 235), kb: clamp(Math.sqrt(energy) * (d.thrown ? 560 : 400), 160, 2350),
      kbg: 0.25, dirX: d.vx, dirY: d.vy - 85, hs: 0.032 + impact * 0.07, grade: d.thrown ? 1 + Math.floor(impact * 2) : energy > 3 ? 2 : 0,
      guard: clamp(5 + energy * 8, 5, 78), gain: 0.6, tier: d.tier, px: clamp(d.x, body.x, body.x + body.w),
      py: clamp(d.y, body.y, body.y + body.h), debris: true, impact,
    };
    if (d.thrown && typeof RockCombat !== 'undefined' && RockCombat.P()) RockCombat.payoff(h, d);   // OVERDRIVE IMPACT：丟／打出去的石頭命中必有回報（必定擊飛彈牆、碎片挑空、重石破防）
    if (d.thrown && d.rally && typeof Rally !== 'undefined') Rally.stack(h, d.rally);   // D4 反抽過的殘骸：漏接＝疊層炸穿
    this.g.objectHits.push({ att: d.owner || null, def: this, h });
  }

  // ---------------- 物理：掃掠碰撞 ----------------
  physics(dt) {
    const st = this.state, g = this.g;
    if (st === 'embedded') return;
    if (st === 'dash' && this.dashStartup > 0) return;   // 衝刺起手微頓爆發（trackA.dash.startupFreezeMs）：原地凝滯蓄勢再瞬間全速彈射
    const dashGrav = st === 'dash' ? Mobility.dashGravityMult() : 1;
    const noGrav = st === 'clashFreeze' || st === 'chase' || (st === 'dash' && dashGrav === 0) || (st === 'dodge' && !this.onGround);
    if (!noGrav) {
      let gs = UpAttack.gravityScale(this);   // V4.4 W+K 頂點滯空（半重力）
      if (this.launched && this.launchT < C.LAUNCH_GRAV_T) gs = C.LAUNCH_GRAV;
      if (this.hang > 0) gs *= 0.25;
      if (st === 'chargeHeavy' && !this.onGround) gs *= 0.3;
      if (st === 'dash') gs *= dashGrav;
      if (UpAttack.gravityScale(this) === 1) gs *= Jump.gravityScale(this);   // O3/路線A：上升 1.0／下降 2.35／頂點 ×0.5（被打飛不吃；升空上勾自己的頂點滯空期間照它的規格）
      this.vy = Math.min(this.vy + C.GRAVITY * gs * dt, C.MAX_FALL * (this.launched ? 1.9 : 1), Jump.maxFall(this));
      if (this.wallSlide && st === 'air') this.vy = Math.min(this.vy, Mobility.P().wallSlideMaxFall);   // V4.4 滑牆：重力之後再壓下落速度
    }
    this.vx += this.ext.x * dt; this.vy += this.ext.y * dt; this.ext.x = 0; this.ext.y = 0;
    Ricochet.capSpeed(this);   // 物理參數表：絕對速度上限 2640 px/s（追擊衝刺除外）
    if (this.launched) { const k = Math.exp(-C.LAUNCH_DRAG * dt); this.vx *= k; if (this.vy < 0) this.vy *= k; }
    if (this.onGround) {
      if (st === 'blockstun') this.vx = approach(this.vx, 0, C.GUARD.SLIDE_FRIC * dt);
      else if (GROUND_FRICTION[st]) this.vx = approach(this.vx, 0, GROUND_FRICTION[st] * dt);
    }
    const oldFeet = this.y;
    this.collide(dt);
    if (!this.launched && this.vy >= 0 && !this.onGround) {
      for (const d of g.debris.a) {
        if (!d.on || d.kind !== 1 || d.carrier || d.w < 28 || Math.abs(this.x - d.x) > d.w * 0.45) continue;
        const top = d.y - d.h * 0.35;
        if (oldFeet <= top + 4 && this.y >= top) {
          this.y = top; this.vy = d.vy; this.onGround = true; this.airJumps = 1; this.airDash = 1; break;
        }
      }
    }
    const w = g.world;
    if (this.x < C.EDGE) { this.x = C.EDGE; if (this.vx < 0) this.vx = this.launched ? -this.vx * 0.4 : 0; }
    if (this.x > w.W - C.EDGE) { this.x = w.W - C.EDGE; if (this.vx > 0) this.vx = this.launched ? -this.vx * 0.4 : 0; }
    if (this.y < C.CEIL_Y) { this.y = C.CEIL_Y; if (this.vy < 0) this.vy *= -0.3; }
    if (this.y > w.H - 40) { this.y = w.surfaceY(this.x, 0); this.vy = 0; }
    const sp = Math.hypot(this.vx, this.vy);
    if ((this.launched || st === 'blockstun') && sp > C.DESTRUCT.PROP_SPEED) g.props.impactRect(this.body(), this.vx, this.vy, sp, this.kbTier, this.kbFrom);
    if (this.launched && sp > this.stats.maxKb) this.stats.maxKb = sp;
  }
  canBreak(sp) { return (this.launched || this.state === 'blockstun' || this.state === 'ko') && sp > 280; }
  overlapCells() {
    const w = this.g.world, cs = C.CELL, out = this._cells; out.length = 0;
    const c0 = Math.floor((this.x - this.w / 2) / cs), c1 = Math.floor((this.x + this.w / 2 - 0.001) / cs);
    const r0 = Math.floor((this.y - this.h) / cs), r1 = Math.floor((this.y - 0.001) / cs);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (w.solidCell(c, r)) out.push(w.inside(c, r) ? r * C.COLS + c : -1);
    return out;
  }
  collide(dt) {
    const sp = Math.hypot(this.vx, this.vy), n = Math.max(1, Math.ceil(sp * dt / 6)), sdt = dt / n;
    this.wasGround = this.onGround; this.onGround = false;
    for (let i = 0; i < n; i++) {
      if (this.vx) { const ox = this.x; this.x += this.vx * sdt; const cells = Jump.filter(this, this.overlapCells(), 'x'); if (cells.length) this.hitX(cells, ox); }   // O3：單向樓板橫向不擋
      if (this.vy) { const oy = this.y; this.y += this.vy * sdt; const cells = Jump.filter(this, this.overlapCells(), 'y', oy); if (cells.length && !Jump.nudge(this, cells)) this.hitY(cells, oy); }   // 往上穿、往下看腳；撞頭邊緣微推
    }
    if (!this.onGround && this.state !== 'embedded' && this.vy >= 0) {
      const w = this.g.world, y = this.y + 1;
      if (Jump.standable(this, this.x - this.w / 2 + 2, y) || Jump.standable(this, this.x + this.w / 2 - 2, y) || Jump.standable(this, this.x, y)) {
        if (this.launched) { if (this.vy < 60) this.land(this.vy); } else if (!this.wasGround) this.land(this.vy); else this.onGround = true;   // 腳剛好落在格子邊界（沒有陷進地面）也要走落地流程（空中招收招、落地壓扁）
      }
    }
  }
  hitX(cells, ox) {
    const sp = Math.abs(this.vx), dir = sgn(this.vx), w = this.g.world;
    if (this.canBreak(sp) && !cells.includes(-1)) {
      const cx = this.x + dir * this.w / 2, cy = this.y - this.h / 2;
      const r = ImpactEvent.terrain(this.g, ImpactEvent.create(this.kbFrom, cx, cy, dir, 0, sp, this.kbTier), cells);
      if (r.over > 0) this.g.crashFX(this, cx, cy, sp, dir, 0, r.destroyed);
      if (!this.overlapCells().length) { this.vx = dir * (this.odKeep ? Math.max(r.remaining, sp * this.odKeep) : r.remaining); return; }
    }
    if (!this.launched && this.wasGround && this.state !== 'blockstun') {
      let top = 1e9; for (const i of cells) { if (i < 0) { top = -1; break; } top = Math.min(top, (i / C.COLS) | 0); }
      const ny = top * C.CELL, rise = this.y - ny;
      if (top > 0 && rise > 0 && rise <= C.F.STEP_UP) { const oy = this.y; this.y = ny; if (!this.overlapCells().length) return; this.y = oy; }
    }
    this.x = ox;
    // 物理參數表 Ricochet（ricochet.js）：被打飛撞牆先彈（水泥 0.65／鋼骨 0.78，每次再 × 0.78，鎖 792 px/s，補向上初速）；
    // 彈射鏈打到第 embedAfterBounces 次以後才會嵌牆；彈不動（太慢或彈滿）＝貼牆掉下來
    if (this.launched && sp >= Ricochet.P().minBounceSpeed) {
      this.lastWallSp = sp; this.lastWallT = this.g.time;   // 練習場 HUD：最後一次撞牆速度
      const teched = this.tryTech('wall', sp);
      this.impactDamage(sp, teched);
      if (teched) return;
      const wall = cells.find(i => i >= 0 && w.mat[i] && w.mat[i] !== M.BEDROCK);
      if (!this.ko && wall !== undefined && sp > 820 && sp < 1700 && Ricochet.canEmbed(this)) {
        Grab.embed(this, { hostBlockId: `cell:${wall}`, cell: wall, normal: -dir });   // 記住宿主格子，最多 wallEmbedMaxSec
        this.g.splatFX(this, this.x + dir * this.w / 2, this.y - this.h / 2, sp, dir, 0);
        return;
      }
      const mat = wall !== undefined ? w.mat[wall] : 0;
      if (!Ricochet.wall(this, sp, dir, mat)) { this.vx = 0; this.wallAt = this.g.time; this.wallNormal = -dir; }
      if (sp > C.DESTRUCT.SPLAT) this.g.splatFX(this, this.x + dir * this.w / 2, this.y - this.h / 2, sp, dir, 0);
    } else this.vx = 0;
  }
  hitY(cells, oy) {
    const sp = Math.abs(this.vy), dir = sgn(this.vy), w = this.g.world;
    if (this.canBreak(sp) && !cells.includes(-1)) {
      const cx = this.x, cy = dir > 0 ? this.y : this.y - this.h;
      const r = ImpactEvent.terrain(this.g, ImpactEvent.create(this.kbFrom, cx, cy, 0, dir, sp, this.kbTier), cells);
      if (r.over > 0) this.g.crashFX(this, cx, cy, sp, 0, dir, r.destroyed);
      if (!this.overlapCells().length) { this.vy = dir * (this.odKeep ? Math.max(r.remaining, sp * this.odKeep) : r.remaining); return; }
    }
    if (dir > 0) {
      let top = 1e9; for (const i of cells) top = Math.min(top, i < 0 ? C.ROWS : (i / C.COLS) | 0);
      this.y = top * C.CELL;
      this.land(sp);
    } else {
      let bot = -1; for (const i of cells) bot = Math.max(bot, i < 0 ? -1 : (i / C.COLS) | 0);
      this.y = bot >= 0 ? (bot + 1) * C.CELL + this.h + 0.01 : oy;
      if (this.launched && sp > C.DESTRUCT.SPLAT) {
        if (!this.tryTech('ceil', sp)) { this.vy = sp * 0.3; this.g.splatFX(this, this.x, this.y - this.h, sp, 0, -1); }
      } else this.vy = 0;
    }
  }
  land(sp) {
    if (this.launched) { this.groundImpact(sp); return; }
    // 被打後落地的抓取免疫只在「真的著地那一步」給一次：站在地上每步都會進 land()，以前每步都重設 0.5 秒＝被打過一次就永遠抓不到
    this.odKeep = 0;
    if (this.kbFrom && !this.wasGround) { this.grabSafe = Math.max(this.grabSafe, this.g.time + Grab.immunitySec()); this.kbFrom = null; }
    if (!this.wasGround) { this.landAt = this.g.time; this.landSp = sp; }   // 給畫面的落地壓扁（CharacterRenderState.squashY）
    this.vy = 0; this.onGround = true; this.airJumps = 1; this.airDash = 1; UpAttack.landed(this);   // V4.4：空中抬升次數重置
    // V4.4 著地零硬直＝找回第一版（8c7ac05）：落地、空中衝刺碰地、空中招碰地都當步回待機
    // 路線 A：斜下空中衝刺落地接觸瞬間按 Space（或緩衝）直接觸發超級跳取消（Wavedash）
    if (this.state === 'dash' && this.dashAir && !this.grabTarget && Mobility.canWavedash(this) && this.c.pressed('jump', false)) {
      this.c.pressed('jump');
      Mobility.wavedashJump(this);
      return;
    }
    if (this.state === 'air' || this.state === 'dash' && this.dashAir) {
      this.setState('idle');
      if (sp > 350) this.g.dustFX(this.x, this.y, sp > 900 ? 6 : 4, sp > 900 ? 0.55 : 0.35);
    }
    else if (this.state === 'attack' && this.move?.d.air) {
      if (this.move.id === 'stomp' || this.move.id === 'meteor') this.g.dustFX(this.x, this.y, 8, 0.8);
      else if (sp > 420) this.g.dustFX(this.x, this.y, 6, 0.65);
      this.move = null; this.setState('idle');
    }
  }
  groundImpact(sp) {
    const g = this.g, hs = Math.abs(this.vx);
    const teched = this.tryTech('ground', sp);
    this.impactDamage(sp, teched);
    if (teched) return;
    // 物理參數表 Ricochet：撞地 × 0.72（再 × 每次衰減 0.78），鎖 792 px/s；彈不起來才走原本的貼地滑行／倒地
    if (Ricochet.ground(this, sp)) { this.vx *= 0.85; g.groundHitFX(this, sp); return; }
    if (sp < 520 && hs > C.DESTRUCT.SKIM) {          // 幾乎水平地被打飛：貼地彈跳滑行，不會直接停下
      this.vy = -Math.min(280, 90 + hs * 0.06); this.vx *= 0.9; this.onGround = false; g.skimFX(this); return;
    }
    g.groundHitFX(this, sp);
    this.vy = 0; this.onGround = true; this.launched = false; this.vx *= 0.45; this.spin = 0;
    this.setState(this.ko ? 'ko' : 'knockdown');
  }
  impactDamage(speed, teched) {
    const cfg = C.CONTROL;
    if (this.ko || speed <= cfg.IMPACT_SPEED || this.g.time - this.lastImpact < 0.16) return;
    this.lastImpact = this.g.time;
    const damage = clamp((speed - cfg.IMPACT_SPEED) * cfg.IMPACT_DAMAGE, 0, cfg.IMPACT_MAX) * (teched ? 0.25 : 1);
    Critical.damage(this, damage, teched ? 1 : 0);   // V4.4：撞牆打到 0＝進臨界（或沙盒沒事），不會直接倒（src/combat/critical.js）
  }
  tryTech(kind, sp = 0) {
    const g = this.g;
    if (this.ko || g.time - this.techInputTime > C.TECH_WINDOW) return false;
    if (!Ricochet.techAllowed(this, sp)) return false;   // 物理參數表：撞擊速度 ≥ 572 而且還沒彈 2 次＝還不能受身
    this.techInputTime = -9; this.launched = false; this.hitstun = 0; this.combo = 0; this.invuln = C.TECH_INV; this.spin = 0;
    if (kind === 'ground') { this.vy = 0; this.onGround = true; this.vx = sgn(this.vx || this.facing) * 260; this.setState('tech'); }
    else if (kind === 'wall') { this.vx = -sgn(this.vx) * 260; this.vy = -460; this.setState('air'); }
    else { this.vy = 140; this.vx *= 0.3; this.setState('air'); }
    g.fx.ring(this.x, this.y - 44, 8, 70, 0.3, '#ffffff', 3); g.fx.text(this.x, this.y - 118, 'シュバッ！', 22, '#ffffff', 0.6, { rot: 0 });
    g.sfx.block(0.4); g.hitstop(0.035); g.dustFX(this.x, this.y, 6, 0.6);
    return true;
  }
  skidFX(dt) {
    const g = this.g; this.skidT -= dt;
    if (this.skidT <= 0) { this.skidT = 0.05; const d = sgn(this.vx); g.decals.skid(this.x - d * 6, this.y, Math.abs(this.vx) * 0.05, d); g.particles.spawn(P.DUST, this.x - d * 10, this.y - 4, -d * rnd(20, 80), rnd(-60, -10), rnd(0.4, 0.8), 6, '#6b655f', { s2: 20 }); g.particles.spawn(P.SPARK, this.x, this.y - 2, -d * rnd(100, 300), rnd(-150, -40), 0.15, 1.5, '#ffd9a0'); }
  }

  // ---------------- 動畫：程序骨架 ----------------
  targetPose() {
    const st = this.state, t = this.stT, P_ = POSE;
    if (this.carried && (LOCO.has(st) || st === 'dash')) {
      const carry = P_.hvW.slice();
      carry[6] = 108; carry[7] = 112; carry[8] = -74; carry[9] = -78;
      if (st === 'walk' || st === 'run') {
        const step = Math.sin(this.walkPh) * 28; carry[0] = step; carry[2] = -step;
      }
      return carry;
    }
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    switch (st) {
      case 'attack': {
        if (!this.move) return POSE.idle;
        const m = this.move, d = m.d, W = P_[d.pose[0]], A = P_[d.pose[1]];
        if (m.t < d.st) return mix(m.from, W, easeOut(Math.min(1, m.t / d.st)));
        if (m.t < d.st + d.ac) return mix(W, A, easeOut(Math.min(1, (m.t - d.st) / Math.max(0.02, d.ac * 0.45))));
        return mix(A, P_.idle, easeInOut(Math.min(1, (m.t - d.st - d.ac) / d.rc)));
      }
      case 'idle': { const p = P_.idle.slice(), b = Math.sin(this.g.time * 3.2 + this.idx); p[2] += b * 2; p[4] += b * 3; p[6] -= b * 3; return p; }
      case 'walk': case 'run': {
        const run = st === 'run', p = (run ? P_.dash : P_.idle).slice(), ph = this.walkPh;
        const A = run ? 46 : 28, s = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
        p[2] = run ? 24 : 10;
        p[10] = 12 + A * s; p[11] = p[10] - 14 - (run ? 48 : 26) * Math.max(0, Math.sin(ph + 1.8));
        p[8] = 12 + A * s2; p[9] = p[8] - 14 - (run ? 48 : 26) * Math.max(0, Math.sin(ph + 1.8 + Math.PI));
        if (run) { p[6] = 30 - 55 * s; p[7] = p[6] + 85; p[4] = 30 + 55 * s; p[5] = p[4] + 85; }
        else { p[4] = 25 + 6 * s; p[5] = 150; p[6] = 55 - 6 * s; p[7] = 118; }
        return p;
      }
      case 'crouch': return P_.crouch;
      case 'air': return this.vy < 0 ? P_.jump : mix(P_.jump, P_.fall, clamp(this.vy / 700, 0, 1));
      case 'dash': return this.onGround ? P_.dash : P_.chase;
      case 'chase': return P_.chase;
      case 'dodge': return this.microDodge ? P_.micro : this.onGround ? P_.dash : P_.chase;
      case 'embedded': case 'clashFreeze': case 'clash': return P_.recoil;
      case 'pickup': return P_.crouch;
      case 'throw': return P_.hvW;
      case 'chargeHeavy': {
        const c = this.c, key = c.held('up') ? 'huW' : c.held('down') ? (this.onGround ? 'slW' : 'mtW') : (this.charId === 'A' ? 'clW' : 'hvW');
        const p = P_[key].slice(), j = this.charge * 2; p[1] += this.charge * 9; for (let i = 2; i < 12; i++) p[i] += rnd(-j, j); return p;
      }
      case 'block': return P_.block;
      case 'blockstun': { const p = P_.block.slice(); p[2] -= 10; return p; }
      case 'held': case 'grabStart': return P_.hvW;
      case 'hitstun': return P_.hit;
      case 'launched': {
        if (this.launchT < 0.075) {
          const p = P_.hit.slice(); p[0] += clamp(this.vx / 160, -14, 14) * this.facing;
          p[1] += clamp(this.vy / 220, -8, 8); p[2] -= clamp(this.vx / 130, -20, 20) * this.facing;
          return p;
        }
        return P_.tumble;
      }
      case 'knockdown': case 'ko': return this.onGround ? P_.down : P_.tumble;
      case 'getup': case 'tech': return P_.tech;
      case 'parry': return P_.parry;
      case 'recoil': return P_.recoil;
    }
    return P_.idle;
  }
  animate(dt) {
    if (this.state === 'walk' || this.state === 'run') this.walkPh += dt * Math.abs(this.vx) / (this.state === 'run' ? 70 : 42) * sgn(this.vx * this.facing);
    const tp = this.targetPose(), k = 1 - Math.exp(-dt * (this.state === 'attack' ? 70 : this.state === 'chargeHeavy' ? 30 : 16));
    for (let i = 0; i < 12; i++) this.pose[i] += (tp[i] - this.pose[i]) * k;
    if (this.launched || (this.state === 'ko' && !this.onGround)) this.rot = this.spin;
    else { const tr = this.lying() ? -Math.PI / 2 * this.facing : 0; this.rot = normAng(this.rot); this.rot += normAng(tr - this.rot) * (1 - Math.exp(-dt * 14)); }
    this.solve(); this.updateTails();
    if (!this.charging()) this.aura = Math.max(0, this.aura - dt * 2.2);
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > 1150) this.spawnAfter(0.03);
    for (const a of this.after) a.a -= dt * 2.8;
    while (this.after.length && this.after[0].a <= 0) this.after.shift();
    if (this.trail.length && this.g.time - this.trail[0].t > 0.09) this.trail.shift();
  }
  charging() { return this.state === 'chargeHeavy'; }
  spawnAfter(interval, force) {
    this.afterT -= C.DT;
    if (!force && this.afterT > 0) return; this.afterT = interval;
    const J = this.J, arr = new Float32Array(24); let i = 0;
    for (const k of ['hip', 'kf', 'ff', 'kn', 'fn', 'neck', 'sh', 'head', 'ef', 'hf', 'en', 'hn']) { arr[i++] = J[k].x; arr[i++] = J[k].y; }
    this.after.push({ p: arr, a: 0.5, col: this.launched ? '#ffffff' : this.ch.color });
    if (this.after.length > 12) this.after.shift();
  }
  solve() {
    const p = this.pose, fc = this.facing, J = this.J, B = BONES;
    const hip = { x: this.x + p[0] * fc, y: this.y - B.hip + p[1] }, L = p[2] * DEG;
    const pt = (o, a, len) => ({ x: o.x + Math.sin(a * DEG) * len * fc, y: o.y + Math.cos(a * DEG) * len });
    J.hip = hip; J.kf = pt(hip, p[8], B.thigh); J.ff = pt(J.kf, p[9], B.shin); J.kn = pt(hip, p[10], B.thigh); J.fn = pt(J.kn, p[11], B.shin);
    J.neck = { x: hip.x + Math.sin(L) * B.torso * fc, y: hip.y - Math.cos(L) * B.torso };
    J.sh = { x: J.neck.x - Math.sin(L) * 3 * fc, y: J.neck.y + Math.cos(L) * 3 };
    const ha = L + p[3] * DEG; J.head = { x: J.neck.x + Math.sin(ha) * 11 * fc, y: J.neck.y - Math.cos(ha) * 11 };
    J.ef = pt(J.sh, p[4], B.upper); J.hf = pt(J.ef, p[5], B.fore); J.en = pt(J.sh, p[6], B.upper); J.hn = pt(J.en, p[7], B.fore);
    const keys = ['hip', 'kf', 'ff', 'kn', 'fn', 'neck', 'sh', 'head', 'ef', 'hf', 'en', 'hn'];
    if (Math.abs(this.rot) > 0.001) {
      const cx = hip.x, cy = hip.y - 10, c = Math.cos(this.rot), s = Math.sin(this.rot);
      for (const k of keys) { const q = J[k], dx = q.x - cx, dy = q.y - cy; q.x = cx + dx * c - dy * s; q.y = cy + dx * s + dy * c; }
    }
    let dy = 0;
    if (this.lying() || (this.state === 'getup' && this.onGround)) { let my = -1e9; for (const k of keys) my = Math.max(my, J[k].y + (k === 'head' ? B.headR : 3)); dy = this.y - my; }
    else if (this.onGround && !this.launched && Math.abs(this.rot) < 0.05) dy = clamp(this.y - Math.max(J.ff.y, J.fn.y), -30, 30);
    if (dy) for (const k of keys) J[k].y += dy;
  }
  initTails() {
    const J = this.J, mk = (n, seg, w0, w1, col, anchor) => ({ pts: Array.from({ length: n }, (_, i) => ({ x: J.head.x, y: J.head.y + i * seg, px: J.head.x, py: J.head.y + i * seg })), seg, w0, w1, col, anchor });
    this.tails = this.charId === 'A'
      ? [mk(6, 7, 3.6, 1.2, '#d0141f', 'head'), mk(5, 7, 3, 1, '#a30f18', 'head2')]
      : [mk(5, 8, 8, 2.5, '#d8d4e6', 'hair'), mk(5, 10, 12, 6, '#2e1356', 'hipB'), mk(4, 10, 10, 5, '#3d1a6e', 'hipF')];
  }
  updateTails() {
    const J = this.J, fc = this.facing;
    for (const t of this.tails) {
      let ax, ay;
      if (t.anchor === 'head') { ax = J.head.x - fc * 6; ay = J.head.y - 3; }
      else if (t.anchor === 'head2') { ax = J.head.x - fc * 7; ay = J.head.y; }
      else if (t.anchor === 'hair') { ax = J.head.x - fc * 5; ay = J.head.y - 4; }
      else if (t.anchor === 'hipB') { ax = J.hip.x - fc * 6; ay = J.hip.y - 2; }
      else { ax = J.hip.x + fc * 4; ay = J.hip.y - 1; }
      const p0 = t.pts[0];
      if (Math.hypot(p0.x - ax, p0.y - ay) > 200) for (const q of t.pts) { q.x = q.px = ax; q.y = q.py = ay; }
      p0.x = ax; p0.y = ay; p0.px = ax; p0.py = ay;
      for (let i = 1; i < t.pts.length; i++) {
        const q = t.pts[i], vx = (q.x - q.px) * 0.86, vy = (q.y - q.py) * 0.86;
        q.px = q.x; q.py = q.y; q.x += vx - fc * 0.05; q.y += vy + 0.32;
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < t.pts.length; i++) {
        const a = t.pts[i - 1], b = t.pts[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = (d - t.seg) / d;
        b.x -= dx * k; b.y -= dy * k;
      }
    }
  }
}
