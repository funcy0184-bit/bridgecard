'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 進階動作包第三彈（鏡界 × 推進 × 極性 × 泰坦 × 凝滯）
//
// 獨立可插拔外掛：不改核心 JS，執行期包裝原型與實例方法。
// 關閉方式：網址加 ?advmoves3=0，或 OverdriveAdvancedMovesB3.config.enabled = false
// =====================================================================
(function (root) {
  const qs = typeof location !== 'undefined' && location.search || '';
  const disabledByUrl = /[?&]advmoves3=0\b/.test(qs);

  const config = {
    enabled: !disabledByUrl,
    prism: {
      flickWindowSec: 0.38,
      flickSpeed: 1750,
      flickDmg: 56,
      flickKb: 1280,
      twinBeamChakraCost: 20,
      twinBeamDmg: 82,
      twinBeamKb: 1560,
      twinBeamCdSec: 0.75,
    },
    nitro: {
      zigzagSpeed: 1550,
      zigzagDmg: 64,
      zigzagKb: 1320,
      chainRadius: 360,
      chainDmg: 54,
      chainKb: 1380,
    },
    polarity: {
      railDropSpeed: 1600,
      railDropDmg: 74,
      railDropKb: 1420,
      maglevSpeedMult: 1.32,
      maglevDmg: 42,
      maglevKb: 960,
    },
    colossus: {
      clapRadius: 250,
      clapDmg: 88,
      clapKb: 1620,
      clapCdSec: 0.70,
      shoulderDmg: 62,
      shoulderKb: 1450,
      shoulderSec: 0.26,
    },
    stasis: {
      blinkOffsetPx: 56,
      blinkCdSec: 0.28,
      trapSnapRangeY: 160,
      trapSnapRangeX: 110,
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

  const REPLACE = Symbol('replaceB3');
  const replace = value => ({ [REPLACE]: true, value });

  function wrap(obj, name, before, after) {
    if (!obj || typeof obj[name] !== 'function') return false;
    if (obj[name].__advB3Wrapped) return true;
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
    fn.__advB3Wrapped = true;
    fn.__origB3 = orig;
    obj[name] = fn;
    return true;
  }

  function isFlow(g) {
    const dur = Math.max(30, (g && g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120);
    const ck = g && g.tune && g.tune.combat && g.tune.combat.chakra;
    const el = (ck && ck.debugElapsedOverride >= 0) ? ck.debugElapsedOverride : ((g && g.matchElapsed) || 0);
    return el >= dur - 30;
  }

  function distPointToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1);
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  class AdvancedMovesB3 {
    constructor(g) {
      this.g = g;
      this.reset();
    }

    reset() {
      this.prismFlick = new Map();  // prism -> { target, mirror, until }
      this.beamCd = new Map();      // prism -> sec
      this.zigzag = new Map();      // nitro -> { dir, t, hitSet }
      this.railDrop = new Map();    // polarity -> { target, t }
      this.maglev = new Map();      // polarity -> { dir, t, hitSet }
      this.clapCd = new Map();      // colossus -> sec
      this.shoulder = new Map();    // colossus -> { dir, t, hitSet }
      this.blinkCd = new Map();     // stasis -> sec
      this.visual = new Map();      // fighter -> { variant, phase, until }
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

    // ---------- 1. 鏡界（PRISM） ----------
    openPrismFlick(owner, target, mirror) {
      if (!isArch(owner, 'PRISM') || !target || target.ko) return;
      this.prismFlick.set(owner, {
        target, mirror,
        until: (this.g.time || 0) + config.prism.flickWindowSec,
      });
    }

    tryPrismFlick(f) {
      const st = this.prismFlick.get(f);
      if (!st) return false;
      const g = this.g, C = config.prism;
      if ((g.time || 0) > st.until || !st.target || st.target.ko) {
        this.prismFlick.delete(f);
        return false;
      }
      this.prismFlick.delete(f);
      const t = st.target;
      const dx = t.x - f.x, dy = (t.y - 44) - (f.y - 44);
      const L = Math.hypot(dx, dy) || 1;
      f.facing = sgn(dx || f.facing || 1);
      f.x = clamp(t.x - f.facing * 42, 48, g.world.W - 48);
      f.y = Math.min(g.world.groundY, t.y);
      f.vx = (dx / L) * C.flickSpeed * 0.45;
      f.vy = -140;
      f.invuln = Math.max(f.invuln || 0, 0.14);
      g.applyHit(f, t, {
        dmg: C.flickDmg, kb: C.flickKb, dirX: f.facing, dirY: -0.28,
        grade: 3, px: t.x, py: t.y - 44, chargeU: 0.65,
        isSkill: true, comboTag: 'PRISM FLICK!',
      });
      if (g.fx) g.fx.ring(t.x, t.y - 44, 10, 92, 0.22, '#2dd4bf', 4);
      if (g.sfx) g.sfx.whoosh(1.25);
      this.markVisual(f, 'prism_mirror_flick', 0.32, 'active');
      return true;
    }

    tryPrismTwinBeam(f, dirY) {
      if (!isArch(f, 'PRISM') || !f.onGround || dirY <= 0) return false;
      if (f.state === 'hitstun' || f.state === 'blockstun' || f.launched) return false;
      const g = this.g, C = config.prism;
      if ((this.beamCd.get(f) || 0) > 0) return false;
      const mirrors = (g.prism && g.prism.mirrors || []).filter(m => m.owner === f);
      if (mirrors.length < 2) return false;
      if (!isFlow(g) && typeof f.spendChakra === 'function' && !f.spendChakra(C.twinBeamChakraCost)) {
        return false;
      }
      const m1 = mirrors[0], m2 = mirrors[1];
      this.beamCd.set(f, C.twinBeamCdSec);
      const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
      let hits = 0;
      for (const e of enemies) {
        if (!e || e.ko) continue;
        if (distPointToSeg(e.x, e.y - 44, m1.cx, m1.cy, m2.cx, m2.cy) <= 58) {
          hits++;
          const dir = sgn(m2.cx - m1.cx || f.facing || 1);
          g.applyHit(f, e, {
            dmg: C.twinBeamDmg, kb: C.twinBeamKb, dirX: dir, dirY: -0.30,
            grade: 3, px: e.x, py: e.y - 44, chargeU: 0.85,
            buildingPierce: true, evaporateGrey: true, isSkill: true,
            comboTag: 'TWIN PRISM BEAM!',
          });
        }
      }
      if (g.fx) {
        g.fx.ring(m1.cx, m1.cy, 8, 72, 0.22, '#2dd4bf', 3.5);
        g.fx.ring(m2.cx, m2.cy, 8, 72, 0.22, '#a78bfa', 3.5);
        if (hits > 0) g.fx.text((m1.cx + m2.cx) * 0.5, (m1.cy + m2.cy) * 0.5 - 40, '光束!!', 42, '#2dd4bf', 0.36, { priority: 2, dx: 0, dy: -0.4 });
      }
      if (g.cam) g.cam.shakeTier(hits > 0 ? 2 : 1, 1, 0, 8, 0.72);
      if (g.sfx) g.sfx.clash(0.85);
      this.markVisual(f, 'prism_twin_beam', 0.34, 'active');
      return true;
    }

    // ---------- 2. 推進（NITRO） ----------
    tryNitroZigzagKick(f, dirY) {
      if (!isArch(f, 'NITRO') || f.onGround || dirY <= 0) return false;
      if (f.state !== 'dodge' && (f.nitroCharge || 0) < 0.25) return false;
      const g = this.g, C = config.nitro, o = f.opp;
      const dx = o ? (o.x - f.x) : (f.facing || 1) * 180;
      const dy = o ? ((o.y - 24) - (f.y - 44)) : 180;
      const L = Math.hypot(dx, Math.max(80, dy)) || 1;
      const ux = dx / L, uy = Math.max(80, dy) / L;
      f.facing = sgn(dx || f.facing || 1);
      f.vx = ux * C.zigzagSpeed;
      f.vy = uy * C.zigzagSpeed;
      f.setState('dodge');
      f.dodgeT = 0.26;
      this.zigzag.set(f, { dir: f.facing, t: 0.26, hitSet: new Set() });
      if (g.fx) g.fx.ring(f.x, f.y - 44, 10, 76, 0.20, '#f59e0b', 4);
      if (g.sfx) g.sfx.whoosh(1.2);
      this.markVisual(f, 'nitro_zigzag_kick', 0.34, 'active');
      return true;
    }

    onNitroGasDetonate(owner, x, y) {
      if (!isArch(owner, 'NITRO')) return;
      const g = this.g, C = config.nitro;
      owner.nitroCharge = clamp((owner.nitroCharge || 0) + 0.40, 0, 1);
      const enemies = g.enemiesOf ? g.enemiesOf(owner) : (owner.opp ? [owner.opp] : []);
      for (const e of enemies) {
        if (!e || e.ko) continue;
        const d = Math.hypot(e.x - x, (e.y - 44) - y);
        if (d <= C.chainRadius) {
          const dir = sgn(e.x - x || owner.facing || 1);
          g.applyHit(owner, e, {
            dmg: C.chainDmg, kb: C.chainKb, dirX: dir, dirY: -0.35,
            grade: 3, px: e.x, py: e.y - 44, chargeU: 0.75,
            isSkill: true, comboTag: 'CHAIN IGNITION!',
          });
        }
      }
      this.markVisual(owner, 'nitro_chain_ignition', 0.36, 'active');
    }

    // ---------- 3. 極性（POLARITY） ----------
    tryPolarityRailDrop(f, dirY) {
      if (!isArch(f, 'POLARITY') || f.onGround || dirY <= 0) return false;
      const g = this.g, C = config.polarity, o = f.opp;
      if (!o || o.ko || !g.polarity || !g.polarity.marks.has(o)) return false;
      f.x = clamp(o.x, 56, g.world.W - 56);
      f.y = Math.min(f.y, o.y - 40);
      f.vx = 0;
      f.vy = C.railDropSpeed;
      o.vx *= 0.2;
      o.vy = C.railDropSpeed;
      o.launched = true;
      o.onGround = false;
      this.railDrop.set(f, { target: o, t: 0.40 });
      if (g.fx) g.fx.ring(o.x, o.y - 44, 12, 84, 0.22, '#60a5fa', 4);
      if (g.sfx) g.sfx.whoosh(1.25);
      this.markVisual(f, 'polarity_rail_drop', 0.38, 'active');
      return true;
    }

    onPolarityMaglevDash(f, dirX) {
      if (!isArch(f, 'POLARITY')) return;
      const g = this.g, C = config.polarity, o = f.opp;
      if (!o || o.ko || !g.polarity || !g.polarity.marks.has(o)) return;
      const toward = sgn(o.x - f.x || f.facing || 1);
      if (dirX && sgn(dirX) !== toward) return;
      f.vx *= C.maglevSpeedMult;
      this.maglev.set(f, { dir: toward, t: 0.24, hitSet: new Set() });
      this.markVisual(f, 'polarity_maglev_dash', 0.28, 'active');
    }

    // ---------- 4. 泰坦（COLOSSUS） ----------
    tryColossusTitanClap(f, dirY) {
      if (!isArch(f, 'COLOSSUS') || dirY <= 0) return false;
      if (!((f.colossusGiantT || 0) > 0 || (f.giantT || 0) > 0)) return false;
      const g = this.g, C = config.colossus;
      if ((this.clapCd.get(f) || 0) > 0) return false;
      this.clapCd.set(f, C.clapCdSec);
      // 震碎周圍建築與敵人＋清小鬼
      if (g.world && g.world.damageCircle) g.world.damageCircle(f.x + (f.facing || 1) * 40, f.y - 60, C.clapRadius * 0.6, 540, { power: 680 });
      const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
      for (const e of enemies) {
        if (!e || e.ko) continue;
        if (Math.hypot(e.x - f.x, (e.y - 44) - (f.y - 60)) <= C.clapRadius) {
          const dir = sgn(e.x - f.x || f.facing || 1);
          g.applyHit(f, e, {
            dmg: C.clapDmg, kb: C.clapKb, dirX: dir, dirY: -0.28,
            grade: 4, px: e.x, py: e.y - 44, chargeU: 0.95,
            destructMult: 4.2, evaporateGrey: true, isHeavy: true, isSkill: true,
            comboTag: 'TITAN CLAP!',
          });
        }
      }
      for (const s of (g.abilities && g.abilities.shikigami || [])) {
        if (s.owner !== f && s.hp > 0 && Math.hypot(s.x - f.x, s.y - f.y) <= C.clapRadius) s.hp = 0;
      }
      if (g.fx) {
        g.fx.ring(f.x, f.y - 60, 18, C.clapRadius, 0.28, '#d97706', 6);
        g.fx.text(f.x, f.y - 135, '震掌!!', 46, '#fbbf24', 0.40, { priority: 2, dx: 0, dy: -0.4 });
      }
      if (g.cam) g.cam.shakeTier(2, 0, 0, 12, 0.70);
      if (g.sfx) g.sfx.earthRise(1.0);
      this.markVisual(f, 'colossus_titan_clap', 0.36, 'active');
      return true;
    }

    onColossusSiegeShoulder(f, dirX) {
      if (!isArch(f, 'COLOSSUS')) return;
      const d = sgn(dirX || f.facing || 1);
      this.shoulder.set(f, { dir: d, t: config.colossus.shoulderSec, hitSet: new Set() });
      this.markVisual(f, 'colossus_siege_shoulder', config.colossus.shoulderSec + 0.06, 'active');
    }

    // ---------- 5. 凝滯（STASIS） ----------
    tryStasisPhaseBlink(f) {
      if (!isArch(f, 'STASIS')) return false;
      const g = this.g, C = config.stasis;
      if ((this.blinkCd.get(f) || 0) > 0) return false;
      const lk = g.stasis && g.stasis.locks && g.stasis.locks.get(f);
      if (!lk || !lk.target) return false;
      const t = lk.target;
      const side = sgn(f.x - t.x || -1); // 原本在左 → 閃去右；原本在右 → 閃去左
      const destX = clamp(t.x - side * C.blinkOffsetPx, 48, g.world.W - 48);
      const oldX = f.x, oldY = f.y;
      f.x = destX;
      f.y = Math.min(g.world.groundY, t.y);
      f.facing = side;
      f.vx = 0; f.vy = 0;
      f.invuln = Math.max(f.invuln || 0, 0.14);
      this.blinkCd.set(f, C.blinkCdSec);
      if (g.fx) {
        g.fx.ring(oldX, oldY - 44, 6, 56, 0.18, '#eab308', 3);
        g.fx.ring(f.x, f.y - 44, 6, 62, 0.18, '#22d3ee', 3);
      }
      if (g.registerComboHit && lk.kind === 'fighter') g.registerComboHit(f, t, { dmg: 0, speed: 0, tag: 'PHASE BLINK!' });
      if (g.sfx) g.sfx.whoosh(1.1);
      this.markVisual(f, 'stasis_phase_blink', 0.28, 'active');
      return true;
    }

    tryStasisTrapSnap(f, dirY) {
      if (!isArch(f, 'STASIS') || dirY <= 0) return false;
      const g = this.g, C = config.stasis;
      if (!g.stasis || !g.stasis.traps || !g.stasis.traps.has(f) || g.stasis.locks.has(f)) return false;
      const tr = g.stasis.traps.get(f);
      const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
      let caught = null;
      for (const e of enemies) {
        if (!e || e.ko || g.stasis.isFrozen(e)) continue;
        if (Math.abs(e.x - tr.x) <= C.trapSnapRangeX && tr.y - e.y >= -24 && tr.y - e.y <= C.trapSnapRangeY) {
          caught = e;
          break;
        }
      }
      if (!caught) return false;
      g.stasis.traps.delete(f);
      g.stasis._lockTarget(f, 'fighter', caught, caught.x, caught.y);
      if (g.fx) {
        g.fx.ring(tr.x, tr.y, 10, 96, 0.24, '#eab308', 4, { squash: 0.35 });
        g.fx.ring(caught.x, caught.y - 44, 12, 88, 0.24, '#22d3ee', 4);
      }
      if (g.registerComboHit) g.registerComboHit(f, caught, { dmg: 0, speed: 0, tag: 'TRAP SNAP!' });
      this.markVisual(f, 'stasis_trap_snap', 0.34, 'active');
      return true;
    }

    // ---------- 輸入攔截與每幀狀態推進 ----------
    preUpdate(f) {
      if (!f || f.ko || !f.c) return;
      const dirY = f.c.dirY ? f.c.dirY() : 0;

      if (isArch(f, 'PRISM')) {
        if ((f.c.pressed('attack') || f.c.pressed('dash')) && this.tryPrismFlick(f)) return;
        if (f.c.pressed('defend') && this.tryPrismTwinBeam(f, dirY)) return;
      }
      if (isArch(f, 'NITRO') && f.c.pressed('attack')) {
        if (this.tryNitroZigzagKick(f, dirY)) return;
      }
      if (isArch(f, 'POLARITY') && f.c.pressed('attack')) {
        if (this.tryPolarityRailDrop(f, dirY)) return;
      }
      if (isArch(f, 'COLOSSUS') && f.c.pressed('attack')) {
        if (this.tryColossusTitanClap(f, dirY)) return;
      }
      if (isArch(f, 'STASIS')) {
        if (f.c.pressed('dash') && this.tryStasisPhaseBlink(f)) return;
        if (f.c.pressed('attack') && this.tryStasisTrapSnap(f, dirY)) return;
      }
    }

    step(dt) {
      const g = this.g;
      for (const m of [this.beamCd, this.clapCd, this.blinkCd]) {
        for (const [k, v] of m.entries()) {
          if (v - dt <= 0) m.delete(k); else m.set(k, v - dt);
        }
      }
      // 推進：空中折線火箭踢
      for (const [f, st] of this.zigzag.entries()) {
        st.t -= dt;
        if (!f || f.ko || f.onGround || st.t <= 0) { this.zigzag.delete(f); continue; }
        const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
        for (const e of enemies) {
          if (!e || e.ko || st.hitSet.has(e)) continue;
          if (Math.hypot(e.x - f.x, (e.y - 44) - (f.y - 44)) <= 68) {
            st.hitSet.add(e);
            g.applyHit(f, e, {
              dmg: config.nitro.zigzagDmg, kb: config.nitro.zigzagKb, dirX: st.dir, dirY: 0.45,
              grade: 3, px: e.x, py: e.y - 44, chargeU: 0.65,
              isSkill: true, comboTag: 'ZIGZAG KICK!',
            });
            f.vy = -520;
            this.zigzag.delete(f);
            break;
          }
        }
      }
      // 極性：磁軌天降壓殺落地砸坑
      for (const [f, st] of this.railDrop.entries()) {
        st.t -= dt;
        if (!f || f.ko || !st.target || st.target.ko || st.t <= 0) { this.railDrop.delete(f); continue; }
        if (st.target.onGround || f.onGround || st.target.y >= g.world.groundY - 12) {
          const t = st.target;
          this.railDrop.delete(f);
          if (g.world && g.world.crater) g.world.crater(t.x, g.world.groundY, 1600, 1.2);
          g.applyHit(f, t, {
            dmg: config.polarity.railDropDmg, kb: config.polarity.railDropKb, dirX: f.facing || 1, dirY: -0.78,
            grade: 3, px: t.x, py: t.y - 30, chargeU: 0.80,
            isHeavy: true, isSkill: true, comboTag: 'RAIL DROP!',
          });
        }
      }
      // 極性：磁浮加速衝刺撞擊
      for (const [f, st] of this.maglev.entries()) {
        st.t -= dt;
        if (!f || f.ko || st.t <= 0) { this.maglev.delete(f); continue; }
        const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
        for (const e of enemies) {
          if (!e || e.ko || st.hitSet.has(e)) continue;
          if (Math.hypot(e.x - f.x, (e.y - 44) - (f.y - 44)) <= 62) {
            st.hitSet.add(e);
            g.applyHit(f, e, {
              dmg: config.polarity.maglevDmg, kb: config.polarity.maglevKb, dirX: st.dir, dirY: -0.25,
              grade: 2, px: e.x, py: e.y - 44, chargeU: 0.45,
              isSkill: true, comboTag: 'MAGLEV DASH!',
            });
          }
        }
      }
      // 泰坦：破城肩撞（破牆不減速＋撞飛敵人）
      for (const [f, st] of this.shoulder.entries()) {
        st.t -= dt;
        if (!f || f.ko || st.t <= 0) { this.shoulder.delete(f); continue; }
        if (g.world && g.world.damageCircle) g.world.damageCircle(f.x + st.dir * 34, f.y - 48, 42, 340, { power: 460 });
        const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
        for (const e of enemies) {
          if (!e || e.ko || st.hitSet.has(e)) continue;
          if (Math.hypot(e.x - f.x, (e.y - 44) - (f.y - 44)) <= 68) {
            st.hitSet.add(e);
            g.applyHit(f, e, {
              dmg: config.colossus.shoulderDmg, kb: config.colossus.shoulderKb, dirX: st.dir, dirY: -0.26,
              grade: 3, px: e.x, py: e.y - 44, chargeU: 0.70,
              destructMult: 3.8, isHeavy: true, isSkill: true, comboTag: 'SIEGE SHOULDER!',
            });
          }
        }
      }
    }
  }

  function ensure(g) {
    if (!g) return null;
    if (!g.advancedMovesB3) g.advancedMovesB3 = new AdvancedMovesB3(g);
    return g.advancedMovesB3;
  }

  function installPrototypes() {
    const G = root.Game, F = root.Fighter, PZ = root.PrismSystem, NT = root.NitroSystem;
    if (G && G.prototype) {
      wrap(G.prototype, 'startMatch', null, function () {
        const U = ensure(this);
        if (U) U.reset();
      });
      wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
        const U = config.enabled && ensure(this);
        if (U) U.step(dt);
      });
    }
    if (F && F.prototype) {
      wrap(F.prototype, 'update', function () {
        const U = config.enabled && this.g && ensure(this.g);
        if (U) U.preUpdate(this);
        return null;
      });
      wrap(F.prototype, 'doDodge', null, function (res, [dirX]) {
        const U = config.enabled && this.g && ensure(this.g);
        if (!U) return;
        U.onPolarityMaglevDash(this, dirX);
        U.onColossusSiegeShoulder(this, dirX);
      });
    }
    if (PZ && PZ.prototype) {
      wrap(PZ.prototype, 'tryBounce', null, function (res, [e, m, kind]) {
        if (!config.enabled || !res || kind !== 'fighter' || !m || !m.owner || e === m.owner) return;
        const U = this.g && ensure(this.g);
        if (U) U.openPrismFlick(m.owner, e, m);
      });
    }
    if (NT && NT.prototype) {
      wrap(NT.prototype, 'detonateGasBuilding', null, function (res, [bid, triggerVictim, hitX, hitY]) {
        if (!config.enabled || !res) return;
        const U = this.g && ensure(this.g);
        const owner = res.owner || (this.g && this.g.fighters && this.g.fighters.find(f => isArch(f, 'NITRO')));
        if (U && owner) U.onNitroGasDetonate(owner, hitX ?? res.x ?? owner.x, hitY ?? res.y ?? owner.y);
      });
    }
    return !!(G && F);
  }
  const installed = installPrototypes();

  function extendVisualApi() {
    const S = root.OverdriveSkillUpgrades;
    if (!S || typeof S.getArchetypeVisualState !== 'function' || S.getArchetypeVisualState.__advMovesB3) return;
    const orig = S.getArchetypeVisualState;
    const w = function (player) {
      const base = orig.call(this, player);
      const U = config.enabled && player && player.g && player.g.advancedMovesB3;
      const o = U && U.visualOverride(player);
      return o ? Object.assign({}, base, o, { accentIntensity: Math.max(base.accentIntensity || 0, 0.9) }) : base;
    };
    w.__advMovesB3 = true;
    S.getArchetypeVisualState = w;
  }
  extendVisualApi();

  const VARIANTS = [
    'prism_mirror_flick', 'prism_twin_beam',
    'nitro_zigzag_kick', 'nitro_chain_ignition',
    'polarity_rail_drop', 'polarity_maglev_dash',
    'colossus_titan_clap', 'colossus_siege_shoulder',
    'stasis_phase_blink', 'stasis_trap_snap',
  ];

  const api = {
    version: '1.0.0',
    config, installed, VARIANTS,
    AdvancedMovesB3,
    install: g => ensure(g),
  };
  root.OverdriveAdvancedMovesB3 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
