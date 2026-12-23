'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 進階動作包第二彈（崩壞者 × 百鬼之主 × 地葬之王）
//
// 獨立可插拔外掛：不改核心 JS，執行期包裝原型與實例方法。
// 關閉方式：網址加 ?advmoves2=0，或 OverdriveAdvancedMovesB2.config.enabled = false
// =====================================================================
(function (root) {
  const qs = typeof location !== 'undefined' && location.search || '';
  const disabledByUrl = /[?&]advmoves2=0\b/.test(qs);

  const config = {
    enabled: !disabledByUrl,
    breaker: {
      wallReboundWindowSec: 0.28,
      wallReboundSpeed: 1950,
      wallReboundDmg: 96,
      wallReboundKb: 1850,
      meteorDiveVy: 1650,
      aftershockRange: 260,
      aftershockDmg: 58,
      aftershockLiftVy: -720,
      thermalFollowWindowSec: 0.35,
      thermalFollowSpeed: 1600,
    },
    summoner: {
      impSwapChakraCost: 15,
      impSwapCdSec: 0.65,
      pincerSpeed: 1380,
      pincerDmg: 34,
      giantCounterRadius: 190,
      giantCounterKb: 1180,
      giantCounterDmg: 42,
    },
    earth: {
      sandwichWindowSec: 0.35,
      sandwichDmg: 78,
      sandwichKb: 1480,
      surfSpeed: 1150,
      surfSec: 0.32,
      surfDmg: 46,
      surfKb: 1050,
      catapultJumpMult: 1.45,
      catapultRockSpeed: 1480,
    },
  };

  const CHAR_TO_ARCH = {
    breaker: 'OVERCHARGE', hyakki: 'SUMMONER', earthking: 'EARTH',
    prism: 'PRISM', anchor: 'ANCHOR', nitro: 'NITRO',
    wormhole: 'WORMHOLE', polarity: 'POLARITY', colossus: 'COLOSSUS', stasis: 'STASIS',
  };
  const archOf = f => (f && (f.archetype || (f.ch && f.ch.archetype) || CHAR_TO_ARCH[f.charId])) || '';
  const isArch = (f, a) => !!f && !f.ko && archOf(f) === a;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const sgn = v => (v < 0 ? -1 : 1);

  const REPLACE = Symbol('replaceB2');
  const replace = value => ({ [REPLACE]: true, value });

  function wrap(obj, name, before, after) {
    if (!obj || typeof obj[name] !== 'function') return false;
    if (obj[name].__advB2Wrapped) return true;
    const orig = obj[name];
    const fn = function (...args) {
      if (before) {
        const b = before.call(this, args);
        if (b && b[REPLACE]) return b.value;
      }
      const res = orig.apply(this, args);
      if (after) {
        const a = after.call(this, res, args);
        if (a && a[REPLACE]) return a.value;
      }
      return res;
    };
    fn.__advB2Wrapped = true;
    fn.__origB2 = orig;
    obj[name] = fn;
    return true;
  }

  function isFlow(g) {
    const dur = Math.max(30, (g && g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120);
    const ck = g && g.tune && g.tune.combat && g.tune.combat.chakra;
    const el = (ck && ck.debugElapsedOverride >= 0) ? ck.debugElapsedOverride : ((g && g.matchElapsed) || 0);
    return el >= dur - 30;
  }

  class AdvancedMovesB2 {
    constructor(g) {
      this.g = g;
      this.reset();
    }

    reset() {
      this.wallRebound = new Map();   // breaker -> { wallDir, until }
      this.meteorDive = new Map();    // breaker -> { active: true, startY }
      this.thermalFollow = new Map(); // breaker -> { target, dir, until }
      this.swapCd = new Map();        // summoner -> sec
      this.pincer = new Map();        // summoner -> { target, t }
      this.sandwich = new Map();      // earth -> { target, wallX, wallDir, until }
      this.surf = new Map();          // earth -> { dir, t, max, hitSet }
      this.visual = new Map();        // fighter -> { variant, phase, until }
    }

    markVisual(f, variant, dur = 0.32, phase = 'active') {
      if (!f || !this.g) return;
      this.visual.set(f, { variant, phase, until: (this.g.time || 0) + dur });
    }

    visualOverride(f) {
      const v = this.visual.get(f);
      if (!v || !this.g) return null;
      if ((this.g.time || 0) > v.until) { this.visual.delete(f); return null; }
      return { skillVariant: v.variant, skillPhase: v.phase, accentIntensity: 0.9 };
    }

    // ---------- 1. 崩壞者（OVERCHARGE） ----------
    onBreakerWallHit(f) {
      if (!isArch(f, 'OVERCHARGE')) return;
      // 蓄力流星衝撞或空中高速衝刺撞牆 → 開啟反方向蹬牆折返火箭拳窗口
      if (f.meteorActive || f.state === 'dodge' || (!f.onGround && Math.abs(f.vx) >= 480)) {
        const wallDir = sgn(f.vx || f.facing || 1);
        this.wallRebound.set(f, {
          wallDir,
          until: (this.g.time || 0) + config.breaker.wallReboundWindowSec,
        });
      }
    }

    tryBreakerWallRebound(f, dirX) {
      const st = this.wallRebound.get(f);
      if (!st) return false;
      const g = this.g;
      if ((g.time || 0) > st.until) { this.wallRebound.delete(f); return false; }
      const backDir = -st.wallDir;
      if (dirX !== backDir) return false;
      this.wallRebound.delete(f);
      const C = config.breaker;
      // 雙腳猛蹬裂牆並震碎牆面
      if (g.world && g.world.damageCircle) g.world.damageCircle(f.x + st.wallDir * 22, f.y - 44, 58, 360, { power: 520 });
      f.facing = backDir;
      f.vx = backDir * C.wallReboundSpeed;
      f.vy = -120;
      f.onGround = false;
      f.meteorActive = true;
      f.meteorU = 1.0;
      f.meteorHit = false;
      f._advB2ReboundSmash = true;
      f.setState('dodge');
      f.dodgeT = 0.24;
      this.markVisual(f, 'breaker_wall_rebound_smash', 0.36, 'active');
      if (g.fx) {
        g.fx.ring(f.x + st.wallDir * 16, f.y - 44, 10, 96, 0.24, f.ch.color2, 4.5);
        g.fx.text(f.x, f.y - 94, '折返!!', 42, f.ch.color2, 0.38, { priority: 2, dx: backDir, dy: -0.2 });
      }
      if (g.cam) g.cam.shakeTier(2, backDir, 0, 10, 0.70);
      if (g.sfx) g.sfx.whoosh(1.25);
      return true;
    }

    tryBreakerMeteorDive(f, dirY) {
      if (!isArch(f, 'OVERCHARGE') || f.onGround || !f.superJumpActive || dirY <= 0) return false;
      const C = config.breaker;
      f.superJumpActive = false;
      f.vy = C.meteorDiveVy;
      f.vx *= 0.35;
      this.meteorDive.set(f, { active: true, startY: f.y });
      this.markVisual(f, 'breaker_meteor_aftershock', 0.45, 'active');
      if (this.g.sfx) this.g.sfx.whoosh(1.15);
      return true;
    }

    triggerBreakerAftershock(f) {
      const g = this.g, C = config.breaker;
      this.meteorDive.delete(f);
      // 震裂路面（加速露出地底高壓電纜坑！）
      if (g.world && g.world.crater) g.world.crater(f.x, f.y, 1650, 1.35);
      if (g.fx) {
        g.fx.crack(f.x, f.y, C.aftershockRange, f.ch.color2);
        g.fx.ring(f.x, f.y, 14, C.aftershockRange, 0.28, f.ch.color, 5, { squash: 0.26 });
      }
      if (g.cam) g.cam.shakeTier(2, 0, 1, 11, 0.70);
      if (g.sfx) g.sfx.earthRise(0.95);
      const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
      for (const e of enemies) {
        if (!e || e.ko) continue;
        if (Math.abs(e.x - f.x) <= C.aftershockRange && Math.abs(e.y - f.y) <= 120) {
          const d = sgn(e.x - f.x || f.facing || 1);
          g.applyHit(f, e, {
            dmg: C.aftershockDmg, kb: 920, dirX: d * 0.45, dirY: -0.9,
            grade: 3, px: e.x, py: e.y - 40, chargeU: 0.75,
            isHeavy: true, isSkill: true, comboTag: 'METEOR AFTERSHOCK!',
          });
          e.vy = Math.min(e.vy, C.aftershockLiftVy);
        }
      }
      this.markVisual(f, 'breaker_meteor_aftershock', 0.32, 'recovery');
    }

    openBreakerThermalFollow(att, def, destroyed) {
      if (!isArch(att, 'OVERCHARGE') || !def || def.ko) return;
      if (destroyed < 4) return;
      if ((att.thermalT || 0) <= 0 && !isFlow(this.g)) return;
      this.thermalFollow.set(att, {
        target: def,
        dir: sgn(def.x - att.x || att.facing || 1),
        until: (this.g.time || 0) + config.breaker.thermalFollowWindowSec,
      });
    }

    tryBreakerThermalFollow(f) {
      const st = this.thermalFollow.get(f);
      if (!st) return false;
      const g = this.g;
      if ((g.time || 0) > st.until || !st.target || st.target.ko) {
        this.thermalFollow.delete(f);
        return false;
      }
      this.thermalFollow.delete(f);
      const C = config.breaker;
      const dx = st.target.x - f.x, dy = (st.target.y - 44) - (f.y - 44);
      const L = Math.hypot(dx, dy) || 1;
      f.facing = sgn(dx || st.dir);
      f.vx = (dx / L) * C.thermalFollowSpeed;
      f.vy = (dy / L) * C.thermalFollowSpeed;
      f.onGround = false;
      f.dodgeT = 0.22;
      f.invuln = 0.16;
      f.setState('dodge');
      this.markVisual(f, 'breaker_thermal_follow', 0.30, 'active');
      if (g.fx) g.fx.ring(f.x, f.y - 44, 10, 82, 0.20, '#ff4e24', 4);
      if (g.sfx) g.sfx.whoosh(1.2);
      return true;
    }

    // ---------- 2. 百鬼之主（SUMMONER） ----------
    trySummonerImpSwap(f, dirY) {
      if (!isArch(f, 'SUMMONER') || dirY <= 0) return false;
      if (f.state === 'hitstun' || f.state === 'blockstun' || f.launched) return false;
      const g = this.g, C = config.summoner;
      if ((this.swapCd.get(f) || 0) > 0) return false;
      const imps = (g.abilities && g.abilities.shikigami || []).filter(s => s.owner === f && s.hp > 0 && !s.isGiant);
      if (!imps.length) return false;
      const o = f.opp;
      // 選離敵人最近的那隻小鬼換位，直接完成繞背偷襲！
      let pick = imps[0], bestD = Infinity;
      for (const s of imps) {
        const d = o ? Math.hypot(s.x - o.x, s.y - o.y) : Math.hypot(s.x - f.x, s.y - f.y);
        if (d < bestD) { bestD = d; pick = s; }
      }
      if (!isFlow(g) && typeof f.spendChakra === 'function' && !f.spendChakra(C.impSwapChakraCost)) {
        return false;
      }
      const ox = f.x, oy = f.y;
      f.x = pick.x;
      f.y = Math.min(g.world.groundY, pick.y + 18);
      pick.x = ox;
      pick.y = oy - 24;
      f.vx = 0; f.vy = Math.min(f.vy, -120);
      f.invuln = Math.max(f.invuln || 0, 0.14);
      if (o) f.facing = sgn(o.x - f.x || f.facing || 1);
      this.swapCd.set(f, C.impSwapCdSec);
      this.markVisual(f, 'summoner_imp_swap', 0.30, 'active');
      if (g.fx) {
        g.fx.ring(ox, oy - 40, 8, 66, 0.22, '#c66bff', 3.5);
        g.fx.ring(f.x, f.y - 40, 8, 72, 0.22, '#e0dcff', 3.5);
      }
      if (g.sfx) g.sfx.summon(0.45);
      return true;
    }

    triggerSummonerPincer(att, def, moveId, isThrow) {
      if (!isArch(att, 'SUMMONER') || !def || def.ko) return;
      if (moveId !== 'jab3' && !isThrow) return;
      const g = this.g;
      const imps = (g.abilities && g.abilities.shikigami || []).filter(s => s.owner === att && s.hp > 0);
      if (imps.length < 2) return;
      this.pincer.set(att, { target: def, t: 0.15 });
      this.markVisual(att, 'summoner_pincer_blitz', 0.36, 'active');
    }

    executeSummonerPincer(att, target) {
      const g = this.g, C = config.summoner;
      if (!att || att.ko || !target || target.ko) return;
      const imps = (g.abilities && g.abilities.shikigami || []).filter(s => s.owner === att && s.hp > 0);
      if (!imps.length) return;
      for (const s of imps) {
        const dx = target.x - s.x, dy = (target.y - 44) - s.y;
        const L = Math.hypot(dx, dy) || 1;
        s.aiState = 'missile';
        s.vx = (dx / L) * C.pincerSpeed;
        s.vy = (dy / L) * C.pincerSpeed;
        s.facing = sgn(dx || att.facing || 1);
        s.hitCd = 0;
        if (g.fx) g.fx.ring(s.x, s.y, 6, 48, 0.18, '#c66bff', 2.8);
      }
      if (g.registerComboHit) g.registerComboHit(att, target, { dmg: 0, speed: C.pincerSpeed, tag: 'PINCER BLITZ!' });
      if (g.sfx) g.sfx.summon(0.65);
    }

    triggerGiantGuardCounter(def, att) {
      if (!isArch(def, 'SUMMONER') || !att || att.ko) return;
      const g = this.g, C = config.summoner;
      const giants = (g.abilities && g.abilities.shikigami || []).filter(s => s.owner === def && s.hp > 0 && s.isGiant);
      if (!giants.length) return;
      const giant = giants[0];
      if (Math.hypot(att.x - def.x, att.y - def.y) > C.giantCounterRadius + 40) return;
      const dir = sgn(att.x - def.x || def.facing || 1);
      g.applyHit(def, att, {
        dmg: C.giantCounterDmg, kb: C.giantCounterKb, dirX: dir, dirY: -0.35,
        grade: 3, px: att.x, py: att.y - 44, chargeU: 0.55,
        isSkill: true, comboTag: 'GIANT GUARD COUNTER!',
      });
      if (g.fx) g.fx.ring(giant.x, giant.y, 12, C.giantCounterRadius, 0.24, '#c66bff', 4.5);
      if (g.cam) g.cam.shakeTier(1, dir, -0.3, 6, 0.70);
      this.markVisual(def, 'summoner_giant_guard_counter', 0.34, 'active');
    }

    // ---------- 3. 地葬之王（EARTH） ----------
    openEarthSandwich(att, def, wallX, wallDir) {
      if (!isArch(att, 'EARTH') || !def || def.ko) return;
      const g = this.g;
      const rocks = g.abilities && g.abilities.getOrbitRocks ? g.abilities.getOrbitRocks(att) : [];
      if (!rocks.length) return;
      this.sandwich.set(att, {
        target: def, wallX, wallDir: sgn(wallDir || 1),
        until: (g.time || 0) + config.earth.sandwichWindowSec,
      });
    }

    tryEarthSandwich(f) {
      const st = this.sandwich.get(f);
      if (!st) return false;
      const g = this.g, C = config.earth;
      if ((g.time || 0) > st.until || !st.target || st.target.ko) {
        this.sandwich.delete(f);
        return false;
      }
      if (!g.abilities || !g.abilities.consumeOrbitRock || !g.abilities.consumeOrbitRock(f)) {
        this.sandwich.delete(f);
        return false;
      }
      this.sandwich.delete(f);
      const t = st.target;
      // 衛星石從反側夾擊，把敵人死死夾在岩石與大樓之間炸出二次重創！
      if (g.world && g.world.damageCircle) g.world.damageCircle(t.x + st.wallDir * 24, t.y - 44, 72, 420, { power: 580 });
      g.applyHit(f, t, {
        dmg: C.sandwichDmg, kb: C.sandwichKb, dirX: -st.wallDir, dirY: -0.32,
        grade: 3, px: t.x, py: t.y - 44, chargeU: 0.85,
        destructMult: 3.6, evaporateGrey: true, isSkill: true,
        comboTag: 'ROCK SANDWICH!',
      });
      if (g.fx) {
        g.fx.ring(t.x, t.y - 44, 12, 108, 0.24, '#f4b938', 4.5);
        g.fx.text(t.x, t.y - 96, '夾碎!!', 42, '#f4b938', 0.38, { priority: 2, dx: -st.wallDir, dy: -0.3 });
      }
      if (g.cam) g.cam.shakeTier(2, st.wallDir, 0, 10, 0.70);
      if (g.sfx) g.sfx.earthRise(0.85);
      this.markVisual(f, 'earth_rock_sandwich', 0.34, 'active');
      return true;
    }

    tryEarthStoneSurf(f, dirX) {
      if (!isArch(f, 'EARTH') || f.onGround || !dirX) return false;
      const g = this.g, C = config.earth;
      if (!g.abilities || !g.abilities.consumeOrbitRock || !g.abilities.consumeOrbitRock(f)) return false;
      const d = sgn(dirX);
      f.facing = d;
      f.vx = d * C.surfSpeed;
      f.vy = 0;
      f.dodgeT = C.surfSec;
      f.invuln = 0.14;
      f.setState('dodge');
      this.surf.set(f, { dir: d, t: C.surfSec, max: C.surfSec, hitSet: new Set() });
      this.markVisual(f, 'earth_stone_surf', C.surfSec + 0.08, 'active');
      if (g.fx) g.fx.ring(f.x, f.y, 8, 68, 0.20, '#f4b938', 3.5, { squash: 0.3 });
      if (g.sfx) g.sfx.earthRise(0.5);
      return true;
    }

    tryEarthPillarCatapult(f) {
      if (!isArch(f, 'EARTH') || !f.onGround) return false;
      const g = this.g, C = config.earth;
      const pillars = (g.abilities && g.abilities.pillars) || [];
      const under = pillars.find(p => p.owner === f && Math.abs(f.x - p.x) <= p.w * 0.65 && Math.abs(f.y - p.topY) <= 18);
      if (!under) return false;
      const M = (typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune).movement;
      f.vy = -M.jumpSpeed * C.catapultJumpMult;
      f.onGround = false;
      f.setState('air');
      under.life = Math.min(under.life, 0.12);
      // 順勢朝敵人飛出 2 顆高能碎岩壓制
      const o = f.opp;
      const tx = o ? o.x : (f.x + (f.facing || 1) * 280);
      const ty = o ? (o.y - 44) : (f.y - 40);
      for (const off of [-0.14, 0.14]) {
        const ang = Math.atan2(ty - (f.y - 30), tx - f.x) + off;
        g.abilities.projectiles.push({
          owner: f, x: f.x, y: f.y - 30,
          vx: Math.cos(ang) * C.catapultRockSpeed,
          vy: Math.sin(ang) * C.catapultRockSpeed,
          size: 16, u: 0.5, dmg: 32, kb: 780, life: 1.2, pierce: 0,
          rot: 0, vr: 12, col: '#f4b938',
        });
      }
      if (g.fx) g.fx.ring(under.x, under.topY, 10, 88, 0.24, '#f4b938', 4, { squash: 0.32 });
      if (g.sfx) g.sfx.earthRise(0.75);
      this.markVisual(f, 'earth_pillar_catapult', 0.34, 'active');
      return true;
    }

    // ---------- 每幀輸入攔截與狀態機推進 ----------
    preUpdate(f) {
      if (!f || f.ko || !f.c) return;
      const dirX = f.c.dirX ? f.c.dirX() : 0;
      const dirY = f.c.dirY ? f.c.dirY() : 0;

      // 崩壞者：撞牆折返重拳 / 空中隕石踏地 / 穿樓熱機追擊
      if (isArch(f, 'OVERCHARGE')) {
        if ((f.c.pressed('attack') || f.c.pressed('skill')) && this.tryBreakerWallRebound(f, dirX)) return;
        if (f.c.pressed('attack') && this.tryBreakerMeteorDive(f, dirY)) return;
        if ((f.c.pressed('dash') || f.c.pressed('defend')) && this.tryBreakerThermalFollow(f)) return;
      }

      // 百鬼之主：下 + L 影獸換位閃身
      if (isArch(f, 'SUMMONER') && f.c.pressed('defend')) {
        this.trySummonerImpSwap(f, dirY);
      }

      // 地葬之王：雙石夾心 / 空中浮石衝浪 / 岩柱彈射台
      if (isArch(f, 'EARTH')) {
        if ((f.c.pressed('attack') || f.c.pressed('skill')) && this.tryEarthSandwich(f)) return;
        if (f.c.pressed('dash') && this.tryEarthStoneSurf(f, dirX)) return;
        if (f.c.pressed('jump') && this.tryEarthPillarCatapult(f)) return;
      }
    }

    step(dt) {
      const g = this.g;
      for (const [f, v] of this.swapCd.entries()) {
        if (v - dt <= 0) this.swapCd.delete(f); else this.swapCd.set(f, v - dt);
      }
      // 崩壞者隕石踏地落地判定
      for (const [f, st] of this.meteorDive.entries()) {
        if (!f || f.ko) { this.meteorDive.delete(f); continue; }
        if (f.onGround) this.triggerBreakerAftershock(f);
      }
      // 百鬼三鬼圍殺夾擊倒數
      for (const [att, st] of this.pincer.entries()) {
        st.t -= dt;
        if (st.t <= 0) {
          this.pincer.delete(att);
          this.executeSummonerPincer(att, st.target);
        }
      }
      // 地葬浮石衝浪高速推進＋撞擊判定
      for (const [f, st] of this.surf.entries()) {
        st.t -= dt;
        if (!f || f.ko || st.t <= 0) { this.surf.delete(f); continue; }
        f.vy = 0;
        f.vx = st.dir * config.earth.surfSpeed;
        const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
        for (const e of enemies) {
          if (!e || e.ko || st.hitSet.has(e)) continue;
          if (Math.hypot(e.x - f.x, (e.y - 44) - (f.y - 44)) <= 64) {
            st.hitSet.add(e);
            g.applyHit(f, e, {
              dmg: config.earth.surfDmg, kb: config.earth.surfKb, dirX: st.dir, dirY: -0.35,
              grade: 2, px: e.x, py: e.y - 44, chargeU: 0.45,
              isSkill: true, comboTag: 'STONE SURF!',
            });
          }
        }
      }
    }
  }

  function ensure(g) {
    if (!g) return null;
    if (!g.advancedMovesB2) g.advancedMovesB2 = new AdvancedMovesB2(g);
    return g.advancedMovesB2;
  }

  function installPrototypes() {
    const G = root.Game, F = root.Fighter;
    if (G && G.prototype) {
      wrap(G.prototype, 'startMatch', null, function () {
        const U = ensure(this);
        if (U) U.reset();
      });
      wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
        const U = config.enabled && ensure(this);
        if (U) U.step(dt);
      });
      wrap(G.prototype, 'applyHit', null, function (res, [att, def, h]) {
        if (!config.enabled || !h) return;
        const U = ensure(this);
        if (!U) return;
        if (res === 'block') {
          U.triggerGiantGuardCounter(def, att);
        } else if (res === 'hit' && att && def) {
          const mid = att.move && att.move.d ? att.move.d.id : '';
          U.triggerSummonerPincer(att, def, mid, !!h.isThrow);
        }
      });
      wrap(G.prototype, 'wallBounceFX', null, function (res, [f, x, y, dx]) {
        if (!config.enabled || !f) return;
        const U = ensure(this);
        if (U && f.opp) U.openEarthSandwich(f.opp, f, x, dx || 1);
      });
      wrap(G.prototype, 'wallCrashFX', null, function (res, [f, x, y, dx, dy, sp, destroyed]) {
        if (!config.enabled || !f) return;
        const U = ensure(this);
        if (U && f.opp) {
          U.openEarthSandwich(f.opp, f, x, dx || 1);
          U.openBreakerThermalFollow(f.opp, f, destroyed || 0);
        }
      });
    }
    if (F && F.prototype) {
      wrap(F.prototype, 'update', function () {
        const U = config.enabled && this.g && ensure(this.g);
        if (U) U.preUpdate(this);
        return null;
      });
      wrap(F.prototype, 'hitWallX', function () {
        const U = config.enabled && this.g && ensure(this.g);
        if (U) U.onBreakerWallHit(this);
        return null;
      });
    }
    return !!(G && F);
  }
  const installed = installPrototypes();

  // 擴充統一視覺接口（接在 OverdriveSkillUpgrades / OverdriveAdvancedMoves 之後）
  function extendVisualApi() {
    const S = root.OverdriveSkillUpgrades;
    if (!S || typeof S.getArchetypeVisualState !== 'function' || S.getArchetypeVisualState.__advMovesB2) return;
    const orig = S.getArchetypeVisualState;
    const w = function (player) {
      const base = orig.call(this, player);
      const U = config.enabled && player && player.g && player.g.advancedMovesB2;
      const o = U && U.visualOverride(player);
      return o ? Object.assign({}, base, o, { accentIntensity: Math.max(base.accentIntensity || 0, 0.9) }) : base;
    };
    w.__advMovesB2 = true;
    S.getArchetypeVisualState = w;
  }
  extendVisualApi();

  const VARIANTS = [
    'breaker_wall_rebound_smash', 'breaker_meteor_aftershock', 'breaker_thermal_follow',
    'summoner_imp_swap', 'summoner_pincer_blitz', 'summoner_giant_guard_counter',
    'earth_rock_sandwich', 'earth_stone_surf', 'earth_pillar_catapult',
  ];

  const api = {
    version: '1.0.0',
    config, installed, VARIANTS,
    AdvancedMovesB2,
    install: g => ensure(g),
  };
  root.OverdriveAdvancedMovesB2 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
