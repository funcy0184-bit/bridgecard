'use strict';
// =====================================================================
// 遊戲主迴圈（固定步長、雙時鐘 Hit Stop、拼拳碰撞、3 角色切換、快速重開）
// =====================================================================
class Game {
  constructor(tune) {
    this.tune = tune;
    this.canvas = document.querySelector('#game');
    this.W = 1280; this.H = 720;
    this.input = new Input(tune);
    this.sfx = new Sfx();
    this.world = new World(this);
    this.particles = new Particles(tune.fx.maxParticles);
    this.debris = new DebrisPool(tune.fx.maxDebris);
    this.fx = new FX(this);
    this.abilities = new AbilitySystem(this);
    this.fighters = [new Fighter(this, 0, 'breaker'), new Fighter(this, 1, 'hyakki')];
    this.human = new HumanCtrl(this.input);
    this.ai = [new AIController(this, this.fighters[0]), new AIController(this, this.fighters[1])];
    this.cam = new Camera(this);
    this.renderer = new Renderer(this);
    this.pad = new TouchPad(this);
    if (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || /[?&]touch=1/.test(location.search))) {
      this.pad.enable();
    }

    this.p1Char = 'breaker';
    this.cpuChar = 'hyakki';
    this.playMode = 'vs'; // 'vs' | 'practice' | 'watch'
    this.mode = 'title'; // 'title' | 'fight' | 'ko'
    this.showHud = false;
    this.inputLock = false;
    this.paused = false;
    this.time = 0; this.step = 0; this.acc = 0;
    this.hitstopT = 0; this.hitstopTarget = -1;
    this.postSlow = null; this.slowT = 0; this.slowScale = 1;
    this.koT = 0; this.winner = null;

    if (typeof window !== 'undefined') {
      window.BTL2 = this;
      this.renderer.resize();
      window.addEventListener('resize', () => this.renderer.resize());
      this.bindUI();
      this.newMatch('title');
      this.last = performance.now();
      requestAnimationFrame(ts => this.frame(ts));
    }
  }

  newMatch(mode = 'fight', playMode = this.playMode) {
    this.mode = mode;
    this.playMode = playMode;
    this.world.generate(2026);
    this.particles.reset();
    this.debris.reset();
    this.fx.reset();
    this.abilities.reset();
    const [a, b] = this.fighters;
    a.setChar(this.p1Char);
    b.setChar(this.cpuChar);
    a.reset(172 * 16, 1);
    b.reset(190 * 16, -1);
    this.ai[0].reset(); this.ai[1].reset();
    this.input.clear();
    this.hitstopT = 0; this.postSlow = null; this.slowT = 0; this.acc = 0;
    this.koT = 0; this.winner = null;
    this.cam.snap();
    this.showHud = mode !== 'title';
    this.inputLock = false;
    if (mode === 'fight') {
      const label = playMode === 'practice' ? '訓練場' : playMode === 'watch' ? 'AI 對戰觀戰' : '開戰！';
      this.fx.showBanner(label, `${a.ch.name}  VS  ${b.ch.name}`, a.ch.color, 1.0);
      this.sfx.hit(2);
    }
  }

  startFight(playMode = this.playMode) {
    this.playMode = playMode;
    this.sfx.unlock();
    this.sfx.ui();
    const title = document.querySelector('#title');
    const res = document.querySelector('#result');
    const bar = document.querySelector('#hudHint');
    if (title) title.hidden = true;
    if (res) res.hidden = true;
    if (bar) bar.hidden = false;
    this.input.capture = playMode !== 'watch';
    this.pad.show(playMode !== 'watch');
    this.newMatch('fight', playMode);
    if (this.canvas) this.canvas.focus();
  }

  toTitle() {
    const title = document.querySelector('#title');
    const res = document.querySelector('#result');
    const bar = document.querySelector('#hudHint');
    if (title) title.hidden = false;
    if (res) res.hidden = true;
    if (bar) bar.hidden = true;
    this.input.capture = false;
    this.pad.show(false);
    this.newMatch('title');
  }

  frame(ts) {
    const real = Math.min(0.1, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    if (!this.paused) this.advance(real, ts);
    this.renderer.draw(real);
    requestAnimationFrame(t => this.frame(t));
  }

  advance(real, ts) {
    const P = this.tune.physics;
    this.fx.updateReal(real);
    const frozen = Math.min(real, this.hitstopT);
    this.hitstopT -= frozen;
    let n = 0;
    if (real > frozen) {
      let sc = 1;
      if (this.slowT > 0) { this.slowT -= real; sc = this.slowScale; }
      else this.slowScale = 1;
      this.acc += (real - frozen) * sc;
      while (this.acc >= P.dt && n < P.maxSteps) {
        this.input.stamp = ts;
        this.tick(P.dt);
        this.acc -= P.dt; n++;
        if (this.hitstopT > 0) { this.acc = 0; break; }
      }
      if (n >= P.maxSteps) this.acc = 0;
      if (n > 0 && this.hitstopT <= 0 && this.postSlow) {
        const ps = this.postSlow; this.postSlow = null;
        this.slowmo(ps.scale, ps.sec);
      }
    }
    this.cam.update(real);
    if (this.mode === 'ko') {
      this.koT += real;
      if (this.koT >= 2.2) {
        const res = document.querySelector('#result');
        const rt = document.querySelector('#resTitle');
        if (res && res.hidden) {
          if (rt) rt.textContent = this.winner === this.fighters[0] ? `${this.fighters[0].ch.name} 勝利！` : `${this.fighters[1].ch.name} 勝出`;
          res.hidden = false;
          this.input.capture = false;
          this.pad.show(false);
        }
      }
    }
    return n;
  }

  tick(dt) {
    this.step++;
    this.time += dt;
    this.input.prune();
    const [a, b] = this.fighters;
    const isWatch = this.mode === 'title' || this.playMode === 'watch';
    a.ctrl = isWatch ? this.ai[0] : this.human;
    b.ctrl = this.mode !== 'title' && this.playMode === 'practice' ? NULL_CTRL : this.ai[1];
    if (a.ctrl === this.ai[0]) this.ai[0].update(dt);
    if (b.ctrl === this.ai[1]) this.ai[1].update(dt);
    if (this.mode === 'fight' && this.playMode === 'practice') {
      if (b.state === 'idle' && b.hp < this.tune.combat.hp) b.hp = Math.min(this.tune.combat.hp, b.hp + 260 * dt);
      if (a.hp < this.tune.combat.hp) a.hp = Math.min(this.tune.combat.hp, a.hp + 260 * dt);
    }

    a.update(dt);
    b.update(dt);
    this.separate();
    this.stepCombat();
    this.abilities.update(dt);
    this.particles.update(dt, this.world);
    this.debris.update(dt, this.world);
    this.fx.update(dt);
    if (this.step % 6 === 0) this.world.updateStructure();
    this.world.updateRegen(dt);
  }

  separate() {
    const [a, b] = this.fighters;
    if (a.launched || b.launched || a.state === 'chase' || b.state === 'chase' || a.ko || b.ko) return;
    const dx = b.x - a.x, ov = 34 - Math.abs(dx);
    if (ov <= 0 || Math.abs(a.y - b.y) > 64) return;
    const d = dx === 0 ? a.facing : sgn(dx);
    if (!this.world.solidAt(a.x - d * ov * 0.5 - 14, a.y - 40)) a.x -= d * ov * 0.5;
    if (!this.world.solidAt(b.x + d * ov * 0.5 + 14, b.y - 40)) b.x += d * ov * 0.5;
  }

  stepCombat() {
    const [a, b] = this.fighters, ha = a.hitbox(), hb = b.hitbox();
    // 寬容拼拳判定
    if (ha && hb && !a.move.clashed && !b.move.clashed && overlap(ha, hb)) {
      this.resolveClash(a, b, ha, hb);
      return;
    }
    for (const [att, def] of [[a, b], [b, a]]) {
      const box = att.hitbox(), m = att.move;
      if (!box || !m || m.hitSet.has(def) || def.ko || !overlap(box, def.hurtbox())) continue;
      m.hitSet.add(def);
      m.hitAny = true;
      const px = (Math.max(box.x, def.hurtbox().x) + Math.min(box.x + box.w, def.hurtbox().x + def.hurtbox().w)) / 2;
      const py = (Math.max(box.y, def.hurtbox().y) + Math.min(box.y + box.h, def.hurtbox().y + def.hurtbox().h)) / 2;
      const CB = this.tune.combat, CH = this.tune.charge, u = m.chargeU || 0;
      const isCharge = !!m.d.charge;
      const kbScale = isCharge
        ? lerp(CH.kbMinMult, CH.kbMaxMult, Math.pow(u, CH.kbExponent)) * att.ch.kbMult
        : m.d.kb * att.ch.kbMult;
      const dmgScale = isCharge
        ? lerp(1, CH.dmgMaxMult, u) * att.ch.powerMult
        : m.d.dmg * att.ch.powerMult;
      const destructMult = lerp(1, CH.destructMaxMult, Math.pow(u, CH.destructExponent)) * att.ch.destructMult;
      const baseDmg = isCharge ? CB.baseHeavyDmg : CB.baseLightDmg;
      const baseKb = isCharge ? CB.baseHeavyKb : CB.baseLightKb;
      const dir = CombatDirector.computeKnockbackDir(att, def, m.d, this.world, m.dirX, m.dirY);
      const grade = isCharge ? (u >= 0.95 ? 4 : u >= 0.55 ? 3 : 2) : m.d.grade;

      this.applyHit(att, def, {
        dmg: baseDmg * dmgScale, kb: baseKb * kbScale,
        dirX: dir.dx, dirY: dir.dy, grade, px, py, chargeU: u,
        destructMult, isHeavy: isCharge || m.d.dive,
      });
    }
  }

  resolveClash(a, b, ha, hb) {
    a.move.clashed = true; b.move.clashed = true;
    a.move.hitSet.add(b); b.move.hitSet.add(a);
    const x = (Math.max(ha.x, hb.x) + Math.min(ha.x + ha.w, hb.x + hb.w)) / 2;
    const y = (Math.max(ha.y, hb.y) + Math.min(ha.y + ha.h, hb.y + hb.h)) / 2;
    const sa = (1 + (a.move.chargeU || 0) * 2.5) * a.ch.powerMult;
    const sb = (1 + (b.move.chargeU || 0) * 2.5) * b.ch.powerMult;
    const ratio = Math.max(sa, sb) / Math.min(sa, sb);
    this.hitstop(this.tune.combat.clashHitstopMs / 1000);
    this.sfx.clash(0.95);
    this.cam.shake(0.85, 0, 0);
    this.fx.ring(x, y, 10, 220, 0.36, '#ffffff', 6);
    this.fx.ring(x, y, 10, 160, 0.3, a.ch.color, 4);
    this.fx.impactFrame(x, y, this.tune.fx.impactFrameMs / 1000);
    this.fx.text(x, y - 78, 'ドガァァン！！', 48, '#ffffff', 0.75);
    this.world.damageCircle(x, y, 85, 220, { power: 360 });
    for (let k = 0; k < 28; k++) {
      const ang = rnd(Math.PI * 2), sp = rnd(320, 1100);
      this.particles.spawn(PK.SPARK, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, rnd(0.12, 0.3), 2.5, k % 2 ? a.ch.color : b.ch.color);
    }
    if (ratio >= this.tune.combat.clashRatioBreak) {
      const win = sa > sb ? a : b, lose = win.opp;
      this.applyHit(win, lose, { dmg: 110, kb: 1750, dirX: win.facing, dirY: -0.25, grade: 3, px: x, py: y, chargeU: 0.85, isHeavy: true });
    } else {
      const dir = sgn(b.x - a.x || 1);
      a.vx = -dir * 540; b.vx = dir * 540;
      a.move = null; b.move = null;
      a.setState(a.onGround ? 'idle' : 'air');
      b.setState(b.onGround ? 'idle' : 'air');
    }
  }

  applyHit(att, def, h) {
    if (def.invuln > 0 || def.ko) return 'evade';
    const CB = this.tune.combat, HS = this.tune.hitstopMs;
    // 防禦與寬容彈反判定
    if (def.state === 'block' || def.state === 'blockstun') {
      const since = this.time - def.blockStart;
      if (since >= 0 && since <= this.tune.input.parryWindowSec && !h.isSkill) {
        // 彈反成功！
        this.sfx.parry();
        this.hitstop(CB.parryHitstopMs / 1000, def.idx);
        this.slowmo(CB.parrySlowScale, CB.parrySlowSec);
        this.cam.shake(0.35, -att.facing, 0);
        this.fx.ring(h.px, h.py, 10, 130, 0.3, '#7ff3ff', 5);
        this.fx.flashScreen(0.16, '#e8fbff');
        this.fx.text(h.px, h.py - 68, 'キィィン！！', 38, '#7ff3ff', 0.7);
        att.vx = -att.facing * 520; att.hitstun = 0.42; att.move = null; att.setState('hitstun');
        return 'parry';
      }
      // 普通格擋
      def.hp = Math.max(1, def.hp - h.dmg * CB.guardChip);
      def.vx = sgn(h.dirX || -def.facing) * Math.max(160, h.kb * CB.guardPush);
      def.hitstun = 0.16; def.setState('blockstun');
      this.sfx.block(0.6);
      this.hitstop(0.04, def.idx);
      this.cam.shake(0.18, h.dirX, 0);
      this.fx.ring(h.px, h.py, 6, 48, 0.2, '#bfe3ff', 3);
      this.fx.text(h.px, h.py - 46, 'ガッ', 26, '#bfe3ff', 0.42);
      return 'block';
    }

    // 正式命中（蓄力中會被打斷）
    const counter = def.charging();
    const dmg = h.dmg * (counter ? 1.2 : 1);
    const kb = Math.min(this.tune.physics.maxSpeed, h.kb * (counter ? 1.18 : 1));
    def.hp = Math.max(0, def.hp - dmg);
    def.flash = 0.10;
    def.move = null;
    def.comboHitCount++;
    def.kbDestructMult = h.destructMult || (1 + (h.chargeU || 0) * 2.5);

    const n = Math.hypot(h.dirX, h.dirY) || 1;
    const dx = h.dirX / n, dy = h.dirY / n;
    def.vx = dx * kb; def.vy = dy * kb;
    def.hitstun = clamp(0.16 + kb * 0.00034, 0.16, 1.35);

    if (this.playMode === 'practice') {
      def.hp = Math.max(1, def.hp);
    } else if (def.hp <= 0 && this.mode === 'fight') {
      def.ko = true;
      this.mode = 'ko'; this.winner = att; this.koT = 0;
      this.slowmo(0.24, 1.1);
      this.fx.impactFrame(h.px, h.py, 0.18);
      this.fx.showBanner('K.O.', `${att.ch.name} 擊倒 ${def.ch.name}`, att.ch.color, 2.2);
    }

    if (kb >= CB.launchThreshold || def.ko || !def.onGround) {
      def.launched = true; def.launchT = 0; def.bounces = 0;
      def.spin = 0; def.spinV = (dx >= 0 ? 1 : -1) * clamp(kb * 0.012, 6, 22);
      if (dy < 0 || def.ko) def.onGround = false;
      def.setState('launched');
    } else {
      def.launched = false;
      def.setState('hitstun');
    }

    // Hit Stop、微推鏡、0.1 秒真空抽音、黑白衝擊幀、粒子與狀聲詞
    const u = h.chargeU || 0;
    const hsMs = u >= 0.95 ? HS.full : u >= 0.5 ? HS.heavy : h.grade >= 2 ? HS.medium : HS.light;
    this.hitstop(hsMs / 1000, def.idx);
    if (hsMs >= HS.heavy) {
      this.postSlow = u >= 0.95
        ? { scale: this.tune.slowmo.fullPostScale, sec: this.tune.slowmo.fullPostSec }
        : { scale: this.tune.slowmo.heavyPostScale, sec: this.tune.slowmo.heavyPostSec };
    }
    if (hsMs >= HS.full || def.ko) {
      this.fx.impactFrame(h.px, h.py, this.tune.fx.impactFrameMs / 1000);
      this.sfx.vacuum(this.tune.fx.audioVacuumSec, this.tune.fx.audioDuckGain, hsMs / 1000);
      this.fx.speed(h.px, h.py, 0.36, 3);
    }
    this.sfx.hit(h.grade);
    this.cam.shake(0.18 + h.grade * 0.18 + (u * 0.45), dx, dy);
    this.cam.kick(dx, dy, 0.4 + h.grade * 0.25 + u * 0.6);
    if (h.grade >= 2 || u >= 0.5) {
      this.cam.microZoom(u >= 0.95 ? this.tune.camera.microZoomFull : this.tune.camera.microZoomHeavy);
    }

    const col = att ? att.ch.color : '#ffffff';
    this.fx.ring(h.px, h.py, 6, 40 + h.grade * 28 + u * 80, 0.22, '#ffffff', 3 + h.grade);
    this.fx.ring(h.px, h.py, 10, 68 + h.grade * 40, 0.25, col, 4 + h.grade, { fan: 0.75, ang: Math.atan2(dy, dx), squash: 0.6 });
    const nSparks = 8 + h.grade * 7;
    for (let k = 0; k < nSparks; k++) {
      const a = Math.atan2(dy, dx) + rnd(-0.75, 0.75), sp = rnd(280, 950 + h.grade * 260);
      this.particles.spawn(PK.SPARK, h.px, h.py, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.09, 0.24), 2 + h.grade * 0.5, k % 3 ? '#ffffff' : col);
    }
    const ono = ['バシッ', 'ドッ', 'ドゴォッ', 'ドォォン', 'バゴォォン！！'][clamp(h.grade, 0, 4)];
    this.fx.text(h.px + rnd(-18, 18), h.py - 32 - h.grade * 6, ono, 22 + h.grade * 10 + u * 16, h.grade >= 3 ? col : '#ffffff', 0.55);
    if (counter) this.fx.text(h.px, h.py - 76, 'ビキッ！！', 24, '#ffd400', 0.55);
    return 'hit';
  }

  hitstop(sec, targetIdx = -1) {
    if (sec >= this.hitstopT) this.hitstopTarget = targetIdx;
    this.hitstopT = Math.max(this.hitstopT, sec);
  }
  slowmo(scale, sec) {
    if (this.slowT <= 0 || scale < this.slowScale) this.slowScale = scale;
    this.slowT = Math.max(this.slowT, sec);
  }

  // ---------- 環境與破壞特效 ----------
  dustBurst(x, y, count, scale = 0.6, dir = 0) {
    const n = Math.round(count * this.tune.fx.dustMultiplier);
    for (let k = 0; k < n; k++) {
      this.particles.spawn(PK.DUST, x + rnd(-12, 12), y - 3, (dir || rnd(-1, 1)) * rnd(45, 220) * scale * 1.8, rnd(-70, -10), rnd(0.4, 0.95), 7, '#8c847c', { s2: 22 + scale * 26 });
    }
  }

  chargeEnvironmentFX(f, u, kind) {
    const x = f.x, y = f.y;
    if (u > 0.2 && f.onGround) {
      this.fx.crack(x, y, 28 + u * 72, u > 0.6 ? f.ch.color : null);
      this.dustBurst(x, y, 2, 0.45 + u * 0.4);
    }
    if (u > 0.25) {
      const rx = x + rnd(-90, 90);
      this.particles.spawn(PK.FLOAT, rx, y - 4, 0, -rnd(70, 160), 1.6, rnd(3, 6), f.charId === 'earthking' ? f.ch.color2 : '#7a746e', { own: f, hy: y - rnd(28, 120) });
    }
    for (let k = 0; k < 2 + Math.round(u * 4); k++) {
      const a = rnd(Math.PI * 2), r = rnd(48, 95);
      this.particles.spawn(PK.GLOW, x + Math.cos(a) * r, y - 48 + Math.sin(a) * r, -Math.cos(a) * r * 3.8, -Math.sin(a) * r * 3.8, 0.24, rnd(3, 7), f.ch.color2);
    }
    if (u >= 0.75) this.cam.shake(0.08 + u * 0.1, 0, 1);
  }

  onCellDestroyed(c, r, m, o) {
    const cs = this.world.cell, x = (c + 0.5) * cs, y = (r + 0.5) * cs, def = MAT_DEF[m];
    const vx = (o.dirX || 0) * rnd(180, 560) + rnd(-140, 140);
    const vy = (o.dirY || 0) * rnd(120, 380) - rnd(80, 260);
    if (Math.random() < 0.45 * this.tune.fx.debrisMultiplier) {
      this.debris.spawn(x, y, rnd(7, 15), rnd(6, 13), vx, vy, def ? def.deb : '#777', rnd(2.2, 4.5), m);
    }
    if (Math.random() < 0.55) {
      this.particles.spawn(m === MAT.GLASS ? PK.GLASS : PK.ROCK, x, y, vx * 0.9, vy * 0.9, rnd(0.5, 1.1), rnd(2, 4.5), def ? def.deb : '#888');
    }
    if (Math.random() < 0.35) {
      this.particles.spawn(PK.DUST, x, y, vx * 0.18, vy * 0.18 - 18, rnd(0.5, 1.1), 9, '#7c756e', { s2: 32 });
    }
  }

  wallCrashFX(f, x, y, sp, dx, dy, destroyed) {
    const p = clamp((sp - 600) / 2200, 0, 1);
    this.sfx.wallBreak(0.45 + p * 0.55);
    this.cam.shake(0.32 + p * 0.65, dx, dy);
    this.hitstop(lerp(this.tune.hitstopMs.wallMin, this.tune.hitstopMs.wallMax, p) / 1000, f.idx);
    this.fx.crack(x, y, 48 + p * 110);
    this.fx.ring(x, y, 8, 60 + p * 120, 0.28, '#ffffff', 3.5 + p * 3);
    this.dustBurst(x, y, 8 + Math.round(p * 10), 0.7 + p * 0.6, -dx);
    if (destroyed >= 2) this.fx.text(x, y - 40, p > 0.5 ? 'ドゴォッ！' : 'ドンッ', 32 + p * 26, '#ffffff', 0.55);
  }

  wallBounceFX(f, x, y, sp, dx, dy) {
    const p = clamp((sp - 360) / 1800, 0, 1);
    this.sfx.hit(1 + p * 2);
    this.cam.shake(0.28 + p * 0.5, dx, dy);
    this.hitstop(lerp(this.tune.hitstopMs.wallMin, this.tune.hitstopMs.wallMax, p) / 1000, f.idx);
    this.fx.crack(x, y, 40 + p * 90);
    this.fx.ring(x, y, 8, 56 + p * 95, 0.26, '#ffffff', 3.5);
    this.dustBurst(x, y, 7, 0.75, -dx);
    this.fx.text(x - dx * 20, y - 42, p > 0.5 ? 'ドォォン！！' : 'ドッ！', 30 + p * 24, '#ffffff', 0.55);
  }

  groundSmashFX(f, sp) {
    const p = clamp((sp - 700) / 1800, 0, 1);
    this.world.crater(f.x, f.y, sp, f.kbDestructMult || 1);
    this.sfx.hit(2 + p * 2);
    this.sfx.wallBreak(0.6 + p * 0.4);
    this.cam.shake(0.45 + p * 0.75, 0, 1);
    this.fx.crack(f.x, f.y, 75 + p * 130);
    this.fx.ring(f.x, f.y, 12, 95 + p * 170, 0.36, '#ffffff', 5, { squash: 0.24 });
    this.dustBurst(f.x, f.y, 12 + Math.round(p * 12), 0.9 + p * 0.6);
    this.fx.text(f.x, f.y - 64, p > 0.55 ? 'ドォォォン！！' : 'ドスン！', 38 + p * 26, '#ffffff', 0.65, { rot: 0 });
  }

  onCollapse(b, count) {
    const x = (b.c0 + b.c1 + 1) / 2 * this.world.cell, y = (b.top + b.bot) / 2 * this.world.cell;
    this.sfx.rumble(1, 2.0);
    this.cam.shake(1.0, 0, 1);
    this.fx.text(x, y, 'ゴゴゴゴ！！', 66, '#ffffff', 1.2, { vy: -8 });
    this.dustBurst(x, this.world.groundY, 24, 1.4);
  }

  bindUI() {
    const g = this;
    document.querySelectorAll('[data-p1]').forEach(btn => btn.addEventListener('click', () => {
      g.p1Char = btn.dataset.p1; g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('[data-p1]').forEach(b => b.classList.toggle('sel', b === btn));
      // 自動挑另一名角色當對手
      const all = ['breaker', 'hyakki', 'earthking'].filter(id => id !== g.p1Char);
      if (g.cpuChar === g.p1Char) {
        g.cpuChar = all[0];
        document.querySelectorAll('[data-cpu]').forEach(b => b.classList.toggle('sel', b.dataset.cpu === g.cpuChar));
      }
      g.newMatch('title');
    }));
    document.querySelectorAll('[data-cpu]').forEach(btn => btn.addEventListener('click', () => {
      g.cpuChar = btn.dataset.cpu; g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('[data-cpu]').forEach(b => b.classList.toggle('sel', b === btn));
      g.newMatch('title');
    }));
    document.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => g.startFight(btn.dataset.mode)));
    document.querySelector('#btnAgain')?.addEventListener('click', () => g.startFight(g.playMode));
    document.querySelector('#btnTitle')?.addEventListener('click', () => g.toTitle());
    document.querySelector('#btnQuickReset')?.addEventListener('click', () => g.startFight(g.playMode));
    document.querySelector('#btnQuickTitle')?.addEventListener('click', () => g.toTitle());

    this.input.hooks.push(e => {
      g.sfx.unlock();
      if (e.code === 'KeyR' && g.mode !== 'title') { e.preventDefault(); g.startFight(); return false; }
      if (e.code === 'Escape' && g.mode !== 'title') { e.preventDefault(); g.toTitle(); return false; }
      if (e.code === 'Enter' && g.mode !== 'fight') { e.preventDefault(); g.startFight(); return false; }
      return true;
    });
  }
}

if (typeof window !== 'undefined') {
  fetch('config/tuning.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(t => {
      const bad = validateTuning(t);
      if (bad.length) throw new Error(bad.join('、'));
      new Game(t);
    })
    .catch(err => {
      console.error(err);
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;inset:16px;padding:16px;background:#2a0a0e;color:#fff;font:16px/1.6 sans-serif;z-index:99';
      d.textContent = '參數檔 config/tuning.json 載入失敗：' + err.message;
      document.body.appendChild(d);
    });
}
