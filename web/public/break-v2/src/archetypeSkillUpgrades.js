'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 全角色技能高度進化與覺醒系統（Zero-Conflict 外掛模組）
//
// ‧ 完全獨立、可插拔：不改任何核心檔案，載入後在「執行期」替既有方法包一層。
//   原方法照常執行；升級只在原結果之上「加」物理互動、變招與拆樓化學反應。
// ‧ 不加新按鍵、不畫 UI 條、不加鏡頭震動：全部走既有 J／K(術)／L・Shift／E 與既有查克拉。
// ‧ 最後 30 秒（OVERDRIVE FLOW）自動進化為覺醒型態。
// ‧ 給視覺模組的統一接口：OverdriveSkillUpgrades.getArchetypeVisualState(player)
// ‧ 關閉：OverdriveSkillUpgrades.config.enabled = false，或網址加 ?upgrades=0
// =====================================================================
(function (root) {
  if (root.OverdriveSkillUpgrades) return;

  const config = {
    enabled: true,
    forceFlow: false,               // 測試／訓練用：強制覺醒
    flowLastSec: 30,
    archetypes: {
      SUMMONER: true, OVERCHARGE: true, EARTH: true, PRISM: true, ANCHOR: true,
      NITRO: true, WORMHOLE: true, POLARITY: true, COLOSSUS: true, STASIS: true,
    },
    summoner: { warpCdSec: 1.2, warpSideOffset: 72, deathChakra: 6, paradeHoldSec: 0.35, paradeKb: 1500, flowCdBoost: 0.8 },
    overcharge: { slideSpeed: 1250, slideSec: 0.16, slideCdSec: 0.3, chainMaxPerSide: 2, chainDelaySec: 0.12, chainRangePx: 560, flowStartCharge: 0.7, flowRushSpeed: 1600, flowRushSec: 0.3, flowArmorSec: 0.35 },
    earth: { umbrellaSec: 3.0, umbrellaRadius: 70, umbrellaHitCdSec: 0.5, spikeStepPx: 70, spikeDelaySec: 0.06, refillCdSec: 0.35, flowMaxRocks: 6, flowOrbitRadius: 86, flowBlastRadius: 90 },
    prism: { warpCdSec: 0.5, warpMinSpeed: 1900, beamSteps: 8, beamStepPx: 80, flowFieldSec: 1.5, flowFieldBoost: 1.3 },
    anchor: { momentumPerSpin: 0.18, pierceSec: 0.6, pendulumSec: 0.26, pendulumSpeed: 1500, flowRangeMult: 1.2 },
    nitro: { trailLifeSec: 1.8, trailStepPx: 48, trailMax: 40, chainDelaySec: 0.035, chainRadius: 62, flowBoomDelaySec: 0.22, flowBoomRadius: 260 },
    wormhole: { dropChainN: 2, quakeRadius: 150, flowQuakeRadius: 240, cdSec: 0.6 },
    polarity: { railCdSec: 1.0, railRange: 150, chaseDebrisMax: 4, chaseRadius: 220, flowSpreadRad: 0.32 },
    colossus: { chainWindowSec: 1.4, waveSteps: 4, waveStepPx: 80, flowGiantMult: 1.5 },
    stasis: { volleyRadius: 220, volleyMax: 4, flowVolleyRadius: 320, flowVolleyMax: 8 },
  };
  try {
    if (typeof location !== 'undefined' && /[?&]upgrades=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 非瀏覽器環境 */ }

  const PI = Math.PI;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sg = v => (v < 0 ? -1 : 1);
  const same = (a, b) => !!a && !!b && (a === b || (a.team !== undefined && a.team === b.team));
  const archOf = f => (f && (f.archetype || (f.ch && f.ch.archetype))) || '';
  const on = (f, A) => config.enabled && archOf(f) === A && config.archetypes[A] !== false;
  const foes = (g, f) => (g.fighters || []).filter(o => o && o !== f && !o.ko && !same(o, f));

  // ---------- 掛點小工具：原方法照跑、參數與回傳值原封不動 ----------
  function wrap(obj, name, pre, post) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__skillUpgraded) return false;
    const w = function (...args) {
      if (pre) {
        const r = pre.call(this, args, orig);
        if (r && r.__replace) return r.value;
        if (r && r.__ctx !== undefined) { const res = orig.apply(this, args); post && post.call(this, res, args, r.__ctx); return res; }
      }
      const res = orig.apply(this, args);
      if (post) post.call(this, res, args);
      return res;
    };
    w.__skillUpgraded = true;
    w.__skillOriginal = orig;
    obj[name] = w;
    return true;
  }
  const replace = value => ({ __replace: true, value });
  const ctx = c => ({ __ctx: c });

  // =====================================================================
  class SkillUpgrades {
    constructor(g) {
      this.g = g;
      this.reset();
      this.installInstanceHooks();
    }

    reset() {
      this.jobs = [];                 // 延遲事件（拆樓連鎖、地刺、尾跡連爆…）
      this.vis = new Map();           // fighter → 視覺狀態（變招代號、進度）
      this.trails = new Map();        // NITRO 尾跡雲
      this.fields = [];               // PRISM 覺醒殘影折射場
      this.prevMinions = new Set();   // SUMMONER 小鬼存活追蹤
      this.firedRocks = new Map();    // EARTH 已射出的衛星石（rock → 最後位置）
      this.orbitSeen = new Set();
      this.btnPrev = new Map();       // OVERCHARGE 滑步按鍵前一幀
      this.stompChain = new Map();    // COLOSSUS 連續震地
      this.time = 0;
    }

    // ---------- 最後 30 秒查克拉無限解放 ----------
    isFlow() {
      const g = this.g;
      if (!config.enabled) return false;
      if (config.forceFlow) return true;
      if (g.mode !== 'fight') return false;
      const CK = g.tune && g.tune.combat && g.tune.combat.chakra;
      const dur = Math.max(30, (g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120);
      const el = CK && CK.debugElapsedOverride >= 0 ? CK.debugElapsedOverride : (g.matchElapsed || 0);
      return el >= dur - config.flowLastSec;
    }

    mark(f, variant, dur = 0.3, burst = false) {
      this.vis.set(f, { variant, t: 0, dur: Math.max(0.05, dur), burst: !!burst && this.isFlow() });
    }
    later(sec, fn) { this.jobs.push({ t: sec, fn }); }

    hit(att, def, o) {
      if (!def || def.ko) return null;
      return this.g.applyHit(att, def, Object.assign({ grade: 2, px: def.x, py: def.y - 44, chargeU: 0.5, isSkill: true }, o));
    }
    boom(x, y, r, pow, dirX = 0, dirY = 0) {
      const w = this.g.world;
      return w && w.damageCircle ? w.damageCircle(x, y, r, pow, { dirX, dirY }) : 0;
    }
    ring(x, y, r, col, life = 0.22, wdt = 4) { this.g.fx && this.g.fx.ring && this.g.fx.ring(x, y, 8, r, life, col, wdt); }
    text(x, y, s, col) { this.g.fx && this.g.fx.text && this.g.fx.text(x, y, s, 40, col, 0.38, { priority: 2, dy: -0.3 }); }

    // =================================================================
    // 實例掛點（各系統在 Game 建構子裡生成，所以在這裡才包）
    // =================================================================
    installInstanceHooks() {
      const g = this.g, U = this;
      const A = g.abilities;
      if (!A) return;

      // ---- 術式總入口：方向變招（EARTH 上／下＋術、ANCHOR 鐘擺重踢、SUMMONER 覺醒百鬼夜行）----
      wrap(A, 'cast', function ([f, u, dirX, dirY]) {
        try { const r = U.castVariant(f, u || 0, dirX || 0, dirY || 0); if (r) return replace(r); } catch (_) { /* 不影響原術式 */ }
        return null;
      });
      // EARTH 覺醒：衛星石上限 6、齊射貫穿＋連環引爆
      wrap(A, 'spawnOrbitRock', function ([owner]) {
        const ER = typeof getAbilityConfig === 'function' ? getAbilityConfig(owner, 'earth', g).earthRocks : g.tune.characters.earthking.ability.earthRocks;
        if (!on(owner, 'EARTH') || !U.isFlow() || !ER) return null;
        const keep = { obj: ER, v: ER.maxHoverRocks };
        ER.maxHoverRocks = Math.max(keep.v || 4, config.earth.flowMaxRocks);
        return ctx(keep);
      }, function (res, args, keep) {
        if (keep && keep.obj) keep.obj.maxHoverRocks = keep.v;
      });
      wrap(A, 'fireAllOrbitRocks', null, function (n, [owner]) {
        if (!n || !on(owner, 'EARTH')) return;
        const flow = U.isFlow();
        for (const p of A.projectiles) {
          if (p.owner !== owner || !p.isBarrage || p._upBarrage) continue;
          p._upBarrage = true;
          if (flow) { p.pierce = 99; p._upFlowBlast = true; p.isBatteringRam = true; }
        }
        U.mark(owner, flow ? 'sat_barrage_pierce' : 'sat_barrage', 0.5, flow);
      });

      // ---- PRISM：鏡面瞬移借位、稜鏡超載光束、覺醒殘影折射場 ----
      if (g.prism) {
        wrap(g.prism, 'tryBounce', null, function (ok, [e, m, kind]) {
          if (ok && kind === 'fighter') U.onPrismBounce(e, m);
        });
        wrap(g.prism, 'shatterNova', function ([f]) {
          return ctx(this.mirrors.filter(m => m.owner === f).map(m => ({ x: m.cx, y: m.cy })));
        }, function (n, [f], spots) {
          if (!n || !on(f, 'PRISM')) return;
          if (U.isFlow()) {
            const R = this.cfg(f).prismShatterRadius || 200;
            for (const s of spots) U.fields.push({ x: s.x, y: s.y, r: R, t: config.prism.flowFieldSec, owner: f, boosted: new Set() });
            U.mark(f, 'prism_afterimage_field', config.prism.flowFieldSec, true);
          } else U.mark(f, 'prism_nova', 0.3);
        });
      }

      // ---- ANCHOR：離心角動量、多段拆樓砲彈、覺醒射程與零前搖扯樓 ----
      if (g.anchor) {
        wrap(g.anchor, 'performWhipThrash', null, function (res, [f, ch]) {
          if (!on(f, 'ANCHOR') || !ch) return;
          ch.spin = Math.min(3, ch.thrashCount || 0);
          ch.thrashCd = 0.18 * (1 - 0.2 * ch.spin);          // 越甩越快
          U.mark(f, 'whip_spin', 0.3, U.isFlow());
        });
        wrap(g.anchor, 'finishWhipSlam', function ([f, ch]) {
          return ctx({ spin: Math.min(3, (ch && (ch.spin || ch.thrashCount)) || 0), o: ch && ch.target });
        }, function (res, [f], c) {
          if (!on(f, 'ANCHOR') || !c || !c.o) return;
          U.onWhipFinish(f, c.o, c.spin);
        });
        wrap(g.anchor, 'fire', null, function (ch, [f]) {
          if (!ch || !on(f, 'ANCHOR') || !U.isFlow() || ch._upFlow) return;
          ch._upFlow = true;
          ch.maxRange = (ch.maxRange || 480) * config.anchor.flowRangeMult;
        });
      }

      // ---- NITRO：尾跡雲整條路線連環大爆炸 ----
      if (g.nitro) {
        wrap(g.nitro, 'triggerDashOverblast', null, function (res, [f]) {
          if (res && on(f, 'NITRO')) U.detonateTrail(f);
        });
      }

      // ---- WORMHOLE：雙門連續落體空間震波 ----
      if (g.wormhole) {
        wrap(g.wormhole, '_teleportEntity', null, function (res, [ent, pIn, pOut, isFighter]) {
          if (isFighter && pIn && on(pIn.owner, 'WORMHOLE')) U.onWormDrop(ent, pIn, pOut, this);
        });
      }

      // ---- STASIS：引爆時把鄰近建築碎塊一起齊射 ----
      if (g.stasis) {
        wrap(g.stasis, 'detonate', function ([f]) {
          const lk = this.locks.get(f);
          return ctx(lk ? { x: lk.x, y: lk.kind === 'fighter' ? lk.y - 44 : lk.y, hits: lk.hits, tgt: lk.target, kind: lk.kind } : null);
        }, function (res, [f, , , isTimeout], lk) {
          if (res && lk && !isTimeout && lk.hits >= 1 && on(f, 'STASIS')) U.stasisVolley(f, lk, res);
        });
      }

      // ---- POLARITY：磁暴彈射牽引殘骸追擊、覺醒三向脈衝、標記不消耗 ----
      if (g.polarity) {
        wrap(g.polarity, 'polarityRepel', null, function (res, [f, o]) {
          if (!res || !on(f, 'POLARITY')) return;
          U.polarityChase(f, o);
          if (U.isFlow() && o && !o.ko) this.applyMark(f, o);
        });
        wrap(g.polarity, 'firePulse', null, function (res, [f]) {
          if (!res || !res.pulse || !on(f, 'POLARITY') || !U.isFlow()) return;
          const p = res.pulse;
          for (const s of [-1, 1]) {
            const a = Math.atan2(p.vy, p.vx) + s * config.polarity.flowSpreadRad, sp = Math.hypot(p.vx, p.vy);
            this.pulses.push(Object.assign({}, p, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp }));
          }
          U.mark(f, 'polarity_tri_pulse', 0.3, true);
        });
      }

      // ---- COLOSSUS：連續震地餘震波、覺醒巨化延長 ----
      if (g.colossus) {
        wrap(g.colossus, 'groundStomp', null, function (res, [f]) {
          if (res && on(f, 'COLOSSUS')) U.onStomp(f);
        });
        wrap(g.colossus, 'activateGiant', null, function (res, [f]) {
          if (!res || !on(f, 'COLOSSUS') || !U.isFlow()) return;
          f.colossusGiantT = (f.colossusGiantT || 0) * config.colossus.flowGiantMult;
          U.mark(f, 'titan_awaken', 0.5, true);
        });
      }
    }

    // =================================================================
    // 術式變招（回傳物件＝取代原術式；回傳 null＝照原本）
    // =================================================================
    castVariant(f, u, dirX, dirY) {
      const g = this.g, A = g.abilities;
      // ---- EARTH：上＋術＝防空尖岩傘；下＋術＝連環地刺波 ----
      if (on(f, 'EARTH')) {
        const ER = typeof getAbilityConfig === 'function' ? getAbilityConfig(f, 'earth', g).earthRocks : g.tune.characters.earthking.ability.earthRocks;
        const hold = f.skillHoldT || f.chargeT || 0;
        const rocks = A.getOrbitRocks(f);
        const dy = dirY || f.kPressDirY || 0;
        if (rocks.length && hold < ER.barrageChargeSec && dy) {
          f.kPressDirY = 0;
          if (dy < 0) {
            f._upUmbrellaT = config.earth.umbrellaSec;
            this.mark(f, 'sat_umbrella', config.earth.umbrellaSec, this.isFlow());
            this.ring(f.x, f.y - 90, 80, '#f4b938');
            return { kind: 'earthUmbrella', rocks: rocks.length };
          }
          if (f.onGround) return this.earthSpikes(f, rocks);
        }
      }
      // ---- ANCHOR：飛盪途中按術＝鐘擺重踢 ----
      if (on(f, 'ANCHOR') && g.anchor) {
        const ch = g.anchor.chains.get(f);
        if (ch && ch.state === 'zip') return this.pendulumKick(f, ch);
      }
      // ---- SUMMONER 覺醒：長按術＝百鬼夜行齊撲 ----
      if (on(f, 'SUMMONER') && this.isFlow() && (f.skillHoldT || 0) >= config.summoner.paradeHoldSec) {
        const imps = A.shikigami.filter(s => s.owner === f && s.hp > 0 && !s.isGiant && s.aiState !== 'missile' && s.aiState !== 'emerge');
        const o = foes(g, f)[0];
        if (imps.length && o) return this.nightParade(f, o, imps.slice(0, 2));
      }
      return null;
    }

    earthSpikes(f, rocks) {
      const g = this.g, A = g.abilities, C = config.earth;
      for (const r of rocks) { const i = A.projectiles.indexOf(r); if (i >= 0) A.projectiles.splice(i, 1); }
      const n = Math.min(this.isFlow() ? 10 : 7, 3 + rocks.length);
      const fc = f.facing || 1, hitSet = new Set();
      for (let i = 0; i < n; i++) {
        this.later(C.spikeDelaySec * i, () => {
          const x = cl(f.x + fc * (60 + i * C.spikeStepPx), 40, g.world.W - 40);
          const y = g.world.surfaceY ? g.world.surfaceY(x, f.y - 60) : f.y;
          this.boom(x, y - 12, 40, 260, 0, -1);
          if (g.fx && g.fx.crack) g.fx.crack(x, y, 46, '#f4b938');
          for (const o of foes(g, f)) {
            if (hitSet.has(o) || Math.abs(o.x - x) > 56 || o.y < y - 90) continue;
            hitSet.add(o);
            this.hit(f, o, { dmg: 22, kb: 980, dirX: fc * 0.2, dirY: -1, px: x, py: y - 30, comboTag: 'SPIKE WAVE!' });
          }
        });
      }
      this.mark(f, 'sat_spike_wave', C.spikeDelaySec * n + 0.2, this.isFlow());
      return { kind: 'earthSpikeWave', spikes: n };
    }

    pendulumKick(f, ch) {
      const g = this.g, C = config.anchor, fc = sg(ch.x - f.x || f.facing);
      g.anchor.chains.delete(f);
      f.facing = fc;
      f.vx = fc * C.pendulumSpeed;
      f.vy = Math.max(f.vy, 260);
      f.onGround = false;
      f._upPendulumT = C.pendulumSec;
      f._upPendulumHit = new Set();
      this.mark(f, 'chain_pendulum', C.pendulumSec, this.isFlow());
      return { kind: 'pendulumKick' };
    }

    nightParade(f, o, imps) {
      const g = this.g, A = g.abilities, C = config.summoner;
      const b = this.nearestBuilding(o.x, o.y - 44);
      const toward = b ? sg(b.cx - o.x) : sg(o.x - f.x || f.facing);
      imps.forEach((s, i) => {
        const side = i === 0 ? -1 : 1;
        s.x = cl(o.x + side * 260, 60, g.world.W - 60);
        s.y = o.y - 60;
        A.launchShikigamiAsMissile(f, s, -side, -0.05, 1);
        this.ring(s.x, s.y, 70, '#6d28d9');
      });
      this.later(0.18, () => {
        if (o.ko || Math.abs(o.x - f.x) > 900) return;
        this.hit(f, o, { dmg: 48, kb: C.paradeKb, dirX: toward * 0.95, dirY: -0.25, grade: 3, chargeU: 0.9, destructMult: 4.5, comboTag: 'HYAKKI NIGHT PARADE!' });
        o.kbDestructMult = Math.max(o.kbDestructMult || 1, 4.5);
      });
      this.text(o.x, o.y - 110, '百鬼夜行!!', '#a855f7');
      this.mark(f, 'imp_night_parade', 0.6, true);
      return { kind: 'hyakkiNightParade', count: imps.length };
    }

    // =================================================================
    // 普攻／蓄力招式事件（Fighter.prototype.onMoveActive 之後）
    // =================================================================
    onMoveActive(f, m, pre = {}) {
      if (!m || !m.d) return;
      const g = this.g, d = m.d, u = m.chargeU || 0;
      // ---- SUMMONER：J3 或蓄力重招 → 存活小鬼瞬閃到對手落點雙向夾擊／空中接力舉球 ----
      if (on(f, 'SUMMONER') && (d.id === 'jab3' || (d.charge && u >= 0.5)) && !(f._upWarpCd > 0)) {
        const o = foes(g, f)[0];
        const imps = g.abilities.shikigami.filter(s => s.owner === f && s.hp > 0 && !s.isGiant && s.aiState !== 'missile' && s.aiState !== 'emerge');
        if (o && imps.length) {
          f._upWarpCd = config.summoner.warpCdSec;
          const lx = cl(o.x + (o.vx || 0) * 0.22, 60, g.world.W - 60);
          const air = !o.onGround;
          imps.slice(0, 2).forEach((s, i) => {
            this.ring(s.x, s.y, 46, s.col2 || '#a855f7', 0.16, 3);
            const side = i === 0 ? -sg(o.x - f.x || f.facing) : sg(o.x - f.x || f.facing);
            s.x = cl(lx + side * config.summoner.warpSideOffset, 60, g.world.W - 60);
            s.y = air ? Math.min(o.y + 30, g.world.groundY - 24) : o.y - 24;
            s.vx = 0; s.vy = 0; s.attackCd = 0; s.kickCd = 0; s.alleyCd = 0;
            s.coordTimer = Math.max(s.coordTimer || 0, 0.6);
            s.aiState = 'pursue';
            this.ring(s.x, s.y, 56, s.col2 || '#a855f7', 0.18, 3);
          });
          this.mark(f, air ? 'imp_alley_oop' : 'imp_cross_pincer', 0.4, this.isFlow());
        }
      }
      // ---- OVERCHARGE ----
      if (on(f, 'OVERCHARGE') && d.charge && u >= 0.95) {
        const fc = f.facing || 1;
        const hx = f.x + fc * 60, hy = f.y - 46;
        const w = g.world;
        if (pre.wall || w.solidAt(hx, hy) || w.solidAt(f.x + fc * 96, hy)) this.chainShatter(f, hx, hy);
        if (this.isFlow()) {
          f._upHyperT = config.overcharge.flowArmorSec;
          f._upRushT = config.overcharge.flowRushSec;
          f.vx = fc * config.overcharge.flowRushSpeed;
          this.mark(f, 'oc_hyper_rush', config.overcharge.flowRushSec, true);
        }
      }
      // ---- POLARITY：J3 打中帶標記的對手 → 磁軌反彈 ----
      if (on(f, 'POLARITY') && d.id === 'jab3' && g.polarity && !(f._upRailCd > 0)) {
        for (const o of foes(g, f)) {
          const mk = g.polarity.marks.get(o);
          if (!mk || mk.owner !== f || Math.hypot(o.x - f.x, o.y - f.y) > config.polarity.railRange) continue;
          f._upRailCd = config.polarity.railCdSec;
          mk.life = mk.max;
          this.later(0.05, () => this.hit(f, o, { dmg: 20, kb: 900, dirX: sg(o.x - f.x || f.facing), dirY: -0.3, comboTag: 'MAGNET RAIL!' }));
          this.mark(f, 'polarity_rail', 0.3, this.isFlow());
          break;
        }
      }
    }

    // 滿蓄震波沿建築結構向左右連鎖震碎相鄰建築
    chainShatter(f, hx, hy) {
      const g = this.g, w = g.world, C = config.overcharge;
      const bs = (w.buildings || []).map((b, i) => ({ b, bid: i + 1, box: this.bbox(b) }));
      if (!bs.length) return;
      let src = null, best = 1e9;
      for (const e of bs) {
        const d = this.distBox(hx, hy, e.box);
        if (d < best) { best = d; src = e; }
      }
      if (!src || best > 120) return;
      const cx = (src.box.x0 + src.box.x1) / 2;
      for (const side of [-1, 1]) {
        const list = bs.filter(e => e !== src && sg((e.box.x0 + e.box.x1) / 2 - cx) === side && Math.abs((e.box.x0 + e.box.x1) / 2 - cx) <= C.chainRangePx)
          .sort((a, b2) => Math.abs((a.box.x0 + a.box.x1) / 2 - cx) - Math.abs((b2.box.x0 + b2.box.x1) / 2 - cx))
          .slice(0, C.chainMaxPerSide);
        list.forEach((e, k) => this.later(C.chainDelaySec * (k + 1), () => {
          const x = side > 0 ? e.box.x0 + 20 : e.box.x1 - 20;
          const y = cl(hy, e.box.y0 + 20, e.box.y1 - 20);
          this.boom(x, y, 70, 360, side, 0);
          if (w.shakeBuilding) w.shakeBuilding(e.bid, 7, 0.3);
          this.ring(x, y, 90, '#ff5a1f');
        }));
      }
      if (w.shakeBuilding) w.shakeBuilding(src.bid, 8, 0.32);
      this.mark(f, 'oc_chain_quake', C.chainDelaySec * (C.chainMaxPerSide + 1), this.isFlow());
    }

    bbox(b) {
      const cs = this.g.world.cell;
      return { x0: b.c0 * cs, x1: (b.c1 + 1) * cs, y0: b.top * cs, y1: (b.bot + 1) * cs };
    }
    distBox(x, y, B) { return Math.hypot(Math.max(B.x0 - x, 0, x - B.x1), Math.max(B.y0 - y, 0, y - B.y1)); }
    nearestBuilding(x, y, maxD = 900) {
      let best = null, bd = maxD;
      for (const b of (this.g.world.buildings || [])) {
        const B = this.bbox(b), d = this.distBox(x, y, B);
        if (d < bd) { bd = d; best = { cx: (B.x0 + B.x1) / 2, box: B }; }
      }
      return best;
    }

    // 熱機／覺醒時進入蓄力：覺醒直接從高階起跳
    onEnterCharge(f, kind) {
      if (!on(f, 'OVERCHARGE') || !this.isFlow() || (kind !== 'attack' && kind !== 'skill')) return;
      const BK = typeof getAbilityConfig === 'function' ? getAbilityConfig(f, 'allKeyCharge', this.g) : this.g.tune.characters.breaker.allKeyCharge;
      const maxSec = kind === 'attack' ? BK.jMaxSec : BK.kMaxSec;
      if (!(maxSec > 0)) return;
      f.chargeT = Math.max(f.chargeT || 0, maxSec * config.overcharge.flowStartCharge + 1e-6);
      f.chargeU = cl(f.chargeT / maxSec, 0, 1);
    }

    // ---- PRISM ----
    onPrismBounce(e, m) {
      const g = this.g, P = g.prism, owner = m.owner, C = config.prism;
      if (!on(owner, 'PRISM')) return;
      if (e === owner) {
        // 鏡面瞬移借位：衝刺穿過一面鏡子，從第二面鏡子高加速射出
        if (e._upWarpCd > 0) return;
        const others = P.mirrors.filter(mm => mm.owner === owner && mm !== m);
        if (!others.length) return;
        const o = foes(g, owner)[0];
        let out = others[0];
        if (o) out = others.reduce((a, b) => (Math.hypot(b.cx - o.x, b.cy - o.y) < Math.hypot(a.cx - o.x, a.cy - o.y) ? b : a));
        const tx = o ? o.x - out.cx : (owner.facing || 1), ty = o ? (o.y - 44) - out.cy : 0;
        const tl = Math.hypot(tx, ty) || 1;
        const sp = Math.min(P.cfg().prismMaxSpeed || 2600, Math.max(C.warpMinSpeed, Math.hypot(e.vx, e.vy) * 1.25));
        this.ring(e.x, e.y - 44, 60, '#2dd4bf', 0.16, 3);
        e.x = cl(out.cx + (tx / tl) * 36, 40, g.world.W - 40);
        e.y = out.cy + (ty / tl) * 36 + 44;
        e.vx = (tx / tl) * sp; e.vy = (ty / tl) * sp;
        if (e.vy < 0) e.onGround = false;
        e.facing = sg(e.vx || e.facing);
        e.prismStrikeT = Math.max(e.prismStrikeT || 0, P.cfg().dashStrikeWindowSec || 0.3);
        e.dodgeT = Math.max(e.dodgeT || 0, P.cfg().dashExtendSec || 0.12);
        P.prev.set(e, { x: e.x, y: e.y - 44 });
        out.lastBounce.set(e, g.time);
        e._upWarpCd = C.warpCdSec;
        this.ring(e.x, e.y - 44, 80, '#ff5ce6', 0.2, 4);
        this.mark(owner, 'prism_warp', 0.25, this.isFlow());
      } else if ((e.prismMirrorHits || 0) > 2 && !e._upBeamDone) {
        // 連續折射超過 2 次：稜鏡超載光束直接貫穿建築
        e._upBeamDone = true;
        const sp = Math.hypot(e.vx, e.vy) || 1, ux = e.vx / sp, uy = e.vy / sp;
        for (let i = 1; i <= C.beamSteps; i++) {
          const x = e.x + ux * C.beamStepPx * i, y = e.y - 44 + uy * C.beamStepPx * i;
          this.later(0.015 * i, () => { this.boom(x, y, 46, 520, ux, uy); if (i % 2) this.ring(x, y, 50, '#ff5ce6', 0.16, 3); });
        }
        e.kbDestructMult = Math.max(e.kbDestructMult || 1, 6);
        this.mark(owner, 'prism_overload_beam', 0.35, this.isFlow());
      }
    }

    // ---- ANCHOR ----
    onWhipFinish(f, o, spin) {
      const C = config.anchor, mul = 1 + C.momentumPerSpin * spin;
      const sp = Math.hypot(o.vx, o.vy);
      if (sp > 1) {
        const cap = 2600 * (1 + 0.1 * spin);
        const ns = Math.min(cap, sp * mul);
        o.vx *= ns / sp; o.vy *= ns / sp;
      }
      o.kbDestructMult = Math.max(o.kbDestructMult || 1, 6.5 + spin);
      o._upPierceT = C.pierceSec * (0.5 + spin / 3);
      o._upPierceBy = f;
      this.mark(f, 'whip_spin_release', 0.35, this.isFlow());
      f._upSpin = 0;
    }

    // ---- NITRO ----
    detonateTrail(f) {
      const g = this.g, C = config.nitro;
      const pts = (this.trails.get(f) || []).slice().reverse();
      this.trails.set(f, []);
      const hitSet = new Set();
      pts.forEach((p, i) => this.later(C.chainDelaySec * (i + 1), () => {
        this.boom(p.x, p.y, C.chainRadius, 300, 0, -1);
        this.ring(p.x, p.y, C.chainRadius * 1.3, i % 2 ? '#e11d48' : '#fef08a', 0.2, 4);
        for (const o of foes(g, f)) {
          if (hitSet.has(o) || Math.hypot(o.x - p.x, (o.y - 44) - p.y) > C.chainRadius + 24) continue;
          hitSet.add(o);
          this.hit(f, o, { dmg: 26, kb: 1100, dirX: sg(o.x - p.x || f.facing) * 0.4, dirY: -0.9, px: p.x, py: p.y, comboTag: 'TRAIL CHAIN BLAST!' });
        }
        for (const s of g.abilities.shikigami) if (!same(s.owner, f) && s.hp > 0 && Math.hypot(s.x - p.x, s.y - p.y) <= C.chainRadius + 10) s.hp = 0;
      }));
      const flow = this.isFlow();
      if (flow) {
        this.later(C.flowBoomDelaySec, () => {
          const bx = f.x, by = f.y - 44;
          this.boom(bx, by, C.flowBoomRadius * 0.55, 260, 0, -1);
          this.ring(bx, by, C.flowBoomRadius, '#ffffff', 0.28, 5);
          for (const o of foes(g, f)) {
            if (Math.hypot(o.x - bx, (o.y - 44) - by) > C.flowBoomRadius) continue;
            this.hit(f, o, { dmg: 30, kb: 1400, dirX: sg(o.x - bx || f.facing), dirY: -0.45, grade: 3, comboTag: 'SONIC BOOM!' });
          }
        });
      }
      this.mark(f, 'nitro_trail_blast', C.chainDelaySec * (pts.length + 1) + (flow ? C.flowBoomDelaySec : 0), flow);
      return pts.length;
    }

    // ---- WORMHOLE ----
    onWormDrop(ent, pIn, pOut, W) {
      const owner = pIn.owner, C = config.wormhole;
      if (!ent || ent === owner || same(ent, owner) || !ent.launched || ent._upRiftCd > 0) return;
      const rec = W.tpCount.get(ent);
      if (!rec || rec.n < C.dropChainN) return;
      ent._upRiftCd = C.cdSec;
      const flow = this.isFlow(), R = flow ? C.flowQuakeRadius : C.quakeRadius;
      this.boom(pOut.x, pOut.y, R * 0.5, 300, 0, 0);
      this.ring(pOut.x, pOut.y, R, '#38bdf8', 0.26, 5);
      const sp = Math.hypot(ent.vx, ent.vy) || 1;
      this.hit(owner, ent, { dmg: 24, kb: Math.min(2600, sp * 1.1 + 300), dirX: ent.vx / sp, dirY: ent.vy / sp, comboTag: 'RIFT QUAKE!' });
      ent.kbDestructMult = Math.max(ent.kbDestructMult || 1, 4.5);
      if (flow) { pIn.life = Math.max(pIn.life, 2); pOut.life = Math.max(pOut.life, 2); }
      this.mark(owner, 'rift_quake', 0.35, flow);
    }

    // ---- STASIS ----
    stasisVolley(f, lk, res) {
      const g = this.g, C = config.stasis, flow = this.isFlow();
      const list = g.debris && g.debris.list;
      const tgt = lk.tgt;
      let ux = tgt && Math.hypot(tgt.vx || 0, tgt.vy || 0) > 1 ? tgt.vx : (f.facing || 1);
      let uy = tgt && Math.hypot(tgt.vx || 0, tgt.vy || 0) > 1 ? tgt.vy : -0.15;
      const n0 = Math.hypot(ux, uy) || 1; ux /= n0; uy /= n0;
      const R = flow ? C.flowVolleyRadius : C.volleyRadius, max = flow ? C.flowVolleyMax : C.volleyMax;
      const sp = Math.max(1100, (res.speed || 1400) * 0.85);
      let n = 0;
      if (list) {
        for (const d of list) {
          if (n >= max) break;
          if (d.life <= 0 || Math.hypot(d.x - lk.x, d.y - lk.y) > R) continue;
          d.life = 0;
          const a = Math.atan2(uy, ux) + (n - (max - 1) / 2) * 0.05;
          g.abilities.projectiles.push({
            owner: f, x: d.x, y: d.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            size: 26, u: 0.6, isEarthRock: true, stoneMode: 'DIRECT', trailHistory: [],
            dmg: 30, kb: Math.min(2200, sp), life: 1.3, pierce: flow ? 4 : 2,
            isBatteringRam: flow, rot: 0, vr: 12, col: '#eab308',
          });
          const p = g.abilities.projectiles[g.abilities.projectiles.length - 1];
          if (g.abilities.initRockGeometry) g.abilities.initRockGeometry(p);
          n++;
        }
      }
      if (flow && tgt && lk.kind === 'fighter') tgt.kbDestructMult = Math.max(tgt.kbDestructMult || 1, 6);
      if (n) this.ring(lk.x, lk.y, R * 0.6, '#eab308', 0.24, 4);
      this.mark(f, 'stasis_volley', 0.35, flow);
      return n;
    }

    // ---- POLARITY ----
    polarityChase(f, o) {
      const g = this.g, C = config.polarity, list = g.debris && g.debris.list;
      if (!o || !list) return 0;
      let n = 0;
      for (const d of list) {
        if (n >= C.chaseDebrisMax) break;
        if (d.life <= 0 || Math.hypot(d.x - o.x, d.y - (o.y - 44)) > C.chaseRadius) continue;
        d.life = 0;
        const p = {
          owner: f, x: d.x, y: d.y, vx: 0, vy: 0, size: 22, u: 0.5, isEarthRock: true, stoneMode: 'DIRECT',
          trailHistory: [], dmg: 22, kb: 900, life: 1.2, pierce: 2, rot: 0, vr: 10, col: '#3b82f6', _upChase: o, _upChaseT: 0.9,
        };
        if (g.abilities.initRockGeometry) g.abilities.initRockGeometry(p);
        g.abilities.projectiles.push(p);
        n++;
      }
      this.mark(f, 'polarity_debris_chase', 0.9, this.isFlow());
      return n;
    }

    // ---- COLOSSUS ----
    onStomp(f) {
      const g = this.g, C = config.colossus, now = this.time;
      const prev = this.stompChain.get(f);
      const n = prev && now - prev.t <= C.chainWindowSec ? Math.min(3, prev.n + 1) : 1;
      this.stompChain.set(f, { n, t: now });
      const giant = (f.colossusGiantT || 0) > 0;
      if (n < 2 && !(giant && this.isFlow())) return;
      const hitSet = new Set(), steps = C.waveSteps + (n >= 3 ? 2 : 0);
      for (let i = 1; i <= steps; i++) {
        for (const side of [-1, 1]) {
          this.later(0.07 * i, () => {
            const x = cl(f.x + side * C.waveStepPx * i, 40, g.world.W - 40);
            const y = g.world.surfaceY ? g.world.surfaceY(x, f.y - 60) : f.y;
            this.boom(x, y - 10, 44, 200, 0, -1);
            if (g.fx && g.fx.crack) g.fx.crack(x, y, 40, '#d97706');
            for (const o of foes(g, f)) {
              if (hitSet.has(o) || Math.abs(o.x - x) > 50 || o.y < y - 80) continue;
              hitSet.add(o);
              this.hit(f, o, { dmg: 18 + n * 4, kb: 900 + n * 120, dirX: side * 0.35, dirY: -0.94, px: x, py: y - 30, comboTag: 'TITAN AFTERSHOCK!' });
            }
          });
        }
      }
      this.mark(f, 'titan_aftershock', 0.07 * steps + 0.15, this.isFlow());
    }

    // =================================================================
    // 每 tick（在 stepSharedAfterFighters 之後）
    // =================================================================
    update(dt) {
      const g = this.g;
      if (!config.enabled || !(dt > 0)) return;
      this.time += dt;
      // 延遲事件
      if (this.jobs.length) {
        const due = [];
        for (const j of this.jobs) { j.t -= dt; if (j.t <= 0) due.push(j); }
        if (due.length) {
          this.jobs = this.jobs.filter(j => j.t > 0);
          for (const j of due) { try { j.fn(); } catch (_) { /* 單一事件失敗不拖垮戰鬥 */ } }
        }
      }
      for (const [f, v] of this.vis) { v.t += dt; if (v.t > v.dur + 0.25) this.vis.delete(f); }
      const flow = this.isFlow();
      for (const f of g.fighters || []) {
        for (const k of ['_upWarpCd', '_upRailCd', '_upRiftCd', '_upSlideCd', '_upUmbrellaHitCd']) if (f[k] > 0) f[k] = Math.max(0, f[k] - dt);
        if (f.ko) continue;
        if (!f.launched) f._upBeamDone = false;
        this.stepOvercharge(f, dt, flow);
        this.stepEarth(f, dt, flow);
        this.stepNitro(f, dt, flow);
        this.stepAnchor(f, dt, flow);
        if (f._upHyperT > 0) f._upHyperT = Math.max(0, f._upHyperT - dt);
      }
      this.stepSummoner(dt, flow);
      this.stepEarthRocks(flow);
      this.stepPrismFields(dt);
      this.stepChasers(dt);
    }

    stepOvercharge(f, dt, flow) {
      if (!on(f, 'OVERCHARGE')) return;
      const C = config.overcharge, c = f.c || f.ctrl;
      const held = !!(c && c.held && (c.held('dash') || c.held('defend')));
      const prev = this.btnPrev.get(f);
      this.btnPrev.set(f, held);
      // 蓄力保留滑步：熱機／覺醒中蓄力時按方向 L/Shift，不放蓄力直接貼臉
      if (held && !prev && (f.state === 'chargeAttack' || f.state === 'chargeSkill') && ((f.thermalT || 0) > 0 || flow) && !(f._upSlideCd > 0)) {
        const dx = (c.dirX && c.dirX()) || f.facing || 1;
        f._upSlideT = C.slideSec;
        f._upSlideDir = sg(dx);
        f._upSlideCd = C.slideCdSec;
        f.dConsumed = true; f.lConsumed = true;
        this.mark(f, 'oc_charge_slide', C.slideSec, flow);
      }
      if (f._upSlideT > 0) {
        f._upSlideT -= dt;
        if (f.state === 'chargeAttack' || f.state === 'chargeSkill') f.vx = f._upSlideDir * C.slideSpeed;
        else f._upSlideT = 0;
      }
      // 覺醒滿蓄：絕對霸體突進，連人帶整條街推平
      if (f._upRushT > 0) {
        f._upRushT -= dt;
        const fc = f.facing || 1;
        f.vx = fc * C.flowRushSpeed;
        this.boom(f.x + fc * 52, f.y - 46, 64, 380, fc, 0);
        this.boom(f.x + fc * 52, f.y - 110, 56, 300, fc, -0.2);
      }
    }

    stepEarth(f, dt, flow) {
      if (!on(f, 'EARTH')) return;
      const g = this.g, A = g.abilities, C = config.earth;
      const rocks = A.getOrbitRocks(f);
      if (flow) for (const r of rocks) r.orbitRadius = C.flowOrbitRadius;
      if (!(f._upUmbrellaT > 0)) return;
      f._upUmbrellaT -= dt;
      if (!rocks.length) { f._upUmbrellaT = 0; return; }
      // 防空尖岩傘：衛星石壓成頭頂弧形
      const n = rocks.length;
      rocks.forEach((r, i) => {
        const a = -PI * (n === 1 ? 0.5 : 0.85 - 0.7 * (i / (n - 1)));
        r.x = f.x + Math.cos(a) * C.umbrellaRadius;
        r.y = f.y - 60 + Math.sin(a) * C.umbrellaRadius;
        r.vx = 0; r.vy = 0;
      });
      // 擋下敵方飛來的東西
      for (let i = A.projectiles.length - 1; i >= 0; i--) {
        const p = A.projectiles[i];
        if (same(p.owner, f) || p.stoneMode === 'ORBIT') continue;
        if (rocks.some(r => Math.hypot(r.x - p.x, r.y - p.y) < 40)) { A.projectiles.splice(i, 1); this.ring(p.x, p.y, 40, '#f4b938', 0.14, 3); }
      }
      // 從上方壓下來的敵人被岩傘頂飛
      if (!(f._upUmbrellaHitCd > 0)) {
        for (const o of foes(g, f)) {
          if (o.onGround || Math.abs(o.x - f.x) > 90 || o.y - 44 > f.y - 80 || o.y - 44 < f.y - 220) continue;
          f._upUmbrellaHitCd = C.umbrellaHitCdSec;
          this.hit(f, o, { dmg: 26, kb: 950, dirX: sg(o.x - f.x || f.facing) * 0.4, dirY: -0.92, comboTag: 'ROCK UMBRELLA!' });
          break;
        }
      }
    }

    // 已射出的衛星石：撞樓剝落新碎石補 1 顆；覺醒齊射消失處連環引爆
    stepEarthRocks(flow) {
      const g = this.g, A = g.abilities, C = config.earth, w = g.world;
      const alive = new Set(A.projectiles);
      for (const p of A.projectiles) {
        if (!p.isEarthRock || !on(p.owner, 'EARTH')) continue;
        if (p.stoneMode === 'ORBIT') { this.orbitSeen.add(p); continue; }
        if (this.orbitSeen.has(p) || p._upBarrage) { this.orbitSeen.delete(p); this.firedRocks.set(p, { x: p.x, y: p.y, owner: p.owner }); }
        const rec = this.firedRocks.get(p);
        if (rec) { rec.x = p.x; rec.y = p.y; }
        if (p._upFlowBlast) this.boom(p.x, p.y, 36, 300, Math.sign(p.vx), Math.sign(p.vy));
      }
      for (const p of [...this.orbitSeen]) if (!alive.has(p)) this.orbitSeen.delete(p);
      for (const [p, rec] of [...this.firedRocks]) {
        if (alive.has(p)) continue;
        this.firedRocks.delete(p);
        const owner = rec.owner;
        if (p._upFlowBlast) {
          this.boom(rec.x, rec.y, C.flowBlastRadius, 380, 0, -1);
          this.ring(rec.x, rec.y, C.flowBlastRadius, '#f4b938', 0.22, 4);
          for (const o of foes(g, owner)) {
            if (Math.hypot(o.x - rec.x, (o.y - 44) - rec.y) <= C.flowBlastRadius + 10) this.hit(owner, o, { dmg: 28, kb: 900, dirX: sg(o.x - rec.x || 1), dirY: -0.6, comboTag: 'ROCK DETONATION!' });
          }
        }
        const nearWall = [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].some(([dx, dy]) => w.solidAt(rec.x + dx, rec.y + dy));
        if (nearWall && !(owner._upRefillCd > this.time)) {
          const ER = typeof getAbilityConfig === 'function' ? getAbilityConfig(owner, 'earth', g).earthRocks : g.tune.characters.earthking.ability.earthRocks;
          const cap = flow ? config.earth.flowMaxRocks : Math.max(1, Math.round((ER && ER.maxHoverRocks) || 4));
          if (A.getOrbitRocks(owner).length < cap) {
            owner._upRefillCd = this.time + C.refillCdSec;
            A.spawnOrbitRock(owner);
            this.mark(owner, 'sat_refill', 0.25, flow);
          }
        }
      }
    }

    stepNitro(f, dt, flow) {
      if (!on(f, 'NITRO')) return;
      const g = this.g, N = g.nitro, C = config.nitro;
      let tr = this.trails.get(f);
      if (!tr) { tr = []; this.trails.set(f, tr); }
      for (const p of tr) p.t -= dt;
      while (tr.length && tr[0].t <= 0) tr.shift();
      const fast = f.state === 'dodge' || (N && N.rockets && N.rockets.has(f)) || Math.hypot(f.vx, f.vy) >= 520;
      if (fast) {
        const last = tr[tr.length - 1];
        if (!last || Math.hypot(last.x - f.x, last.y - (f.y - 44)) >= C.trailStepPx) {
          tr.push({ x: f.x, y: f.y - 44, t: C.trailLifeSec });
          if (tr.length > C.trailMax) tr.shift();
        }
      }
      if (flow && N) {
        // 覺醒：空中連續折線噴射，蓄能不中斷
        if (N.airBoosts) N.airBoosts.set(f, 0);
        const rec = N.dashCharge && N.dashCharge.get(f);
        if (rec) rec.idleT = 0;
      }
    }

    stepAnchor(f, dt, flow) {
      const g = this.g;
      // 甩飛的人形拆樓砲彈：連穿多棟建築
      if (f._upPierceT > 0) {
        f._upPierceT -= dt;
        const sp = Math.hypot(f.vx, f.vy);
        if (sp > 600) this.boom(f.x, f.y - 44, 58, 420, f.vx / sp, f.vy / sp);
      }
      if (!on(f, 'ANCHOR')) return;
      // 覺醒：扯樓零前搖
      if (flow && g.anchor) {
        const ch = g.anchor.chains.get(f);
        if (ch && ch.state === 'ripCharge') ch.t = Math.max(ch.t, 0.14);
      }
      // 鐘擺重踢：借離心力橫掃大片區域
      if (f._upPendulumT > 0) {
        f._upPendulumT -= dt;
        const fc = f.facing || 1;
        f.vx = fc * config.anchor.pendulumSpeed * (0.6 + 0.4 * Math.max(0, f._upPendulumT) / config.anchor.pendulumSec);
        this.boom(f.x + fc * 40, f.y - 30, 60, 220, fc, 0.2);
        for (const o of foes(g, f)) {
          if (f._upPendulumHit.has(o) || Math.hypot(o.x - f.x, o.y - f.y) > 110) continue;
          f._upPendulumHit.add(o);
          this.hit(f, o, { dmg: 46, kb: 1300, dirX: fc * 0.95, dirY: -0.3, grade: 3, chargeU: 0.7, comboTag: 'PENDULUM KICK!' });
        }
      }
    }

    stepSummoner(dt, flow) {
      const g = this.g, A = g.abilities, now = new Set();
      for (const s of A.shikigami) {
        if (!on(s.owner, 'SUMMONER')) continue;
        now.add(s);
        if (flow) {
          const k = config.summoner.flowCdBoost * dt;
          s.attackCd = Math.max(0, (s.attackCd || 0) - k);
          s.kickCd = Math.max(0, (s.kickCd || 0) - k);
          s.alleyCd = Math.max(0, (s.alleyCd || 0) - k);
        }
      }
      // 小鬼被打爆：殘留怨念回復少量查克拉（自然到期不算）
      for (const s of this.prevMinions) {
        if (now.has(s)) continue;
        if (s.hp <= 0 && s.owner && s.owner.gainChakra && !s.owner.ko) {
          s.owner.gainChakra(config.summoner.deathChakra);
          this.mark(s.owner, 'imp_grudge', 0.3, flow);
        }
      }
      this.prevMinions = now;
    }

    stepPrismFields(dt) {
      if (!this.fields.length) return;
      const g = this.g;
      for (const F of this.fields) {
        F.t -= dt;
        for (const o of foes(g, F.owner)) {
          if (!o.launched || F.boosted.has(o) || Math.hypot(o.x - F.x, (o.y - 44) - F.y) > F.r) continue;
          F.boosted.add(o);
          const sp = Math.hypot(o.vx, o.vy) || 1, ns = Math.min(2600, Math.max(900, sp * config.prism.flowFieldBoost));
          o.vx *= ns / sp; o.vy *= ns / sp;
          o.kbDestructMult = Math.max(o.kbDestructMult || 1, 4);
        }
      }
      this.fields = this.fields.filter(F => F.t > 0);
    }

    stepChasers(dt) {
      for (const p of this.g.abilities.projectiles) {
        if (!p._upChase || !(p._upChaseT > 0)) continue;
        p._upChaseT -= dt;
        const o = p._upChase;
        if (o.ko) { p._upChaseT = 0; continue; }
        const dx = o.x - p.x, dy = (o.y - 44) - p.y, dn = Math.hypot(dx, dy) || 1;
        p.vx = (dx / dn) * 1500; p.vy = (dy / dn) * 1500;
      }
    }

    // 絕對霸體：覺醒滿蓄突進期間不會被打斷（投技除外）
    armorHit(def, h) {
      if (!(def && def._upHyperT > 0) || !h || h.isThrow) return null;
      const dmg = Math.max(0, (h.dmg || 0) * 0.5);
      if (def.hp - dmg <= 1) return null;
      def.hp -= dmg;
      this.ring(def.x, def.y - 44, 60, '#ff9711', 0.16, 3);
      return 'armor';
    }

    // =================================================================
    // 給視覺模組的統一接口
    // =================================================================
    getArchetypeVisualState(f) {
      const g = this.g, A = g.abilities, arch = archOf(f), flow = this.isFlow();
      const v = this.vis.get(f);
      let phase = 'idle', variant = 'none', prog = 0;
      if (v) {
        variant = v.variant;
        if (v.t <= v.dur) { phase = v.burst ? 'overdrive_burst' : 'active'; prog = cl(v.t / v.dur, 0, 1); }
        else { phase = 'recovery'; prog = cl((v.t - v.dur) / 0.25, 0, 1); }
      } else if (f && (f.state === 'chargeAttack' || f.state === 'chargeSkill')) {
        phase = 'startup'; variant = 'charge'; prog = cl(f.chargeU || 0, 0, 1);
      }
      let charge = 0, orbit = 0;
      switch (arch) {
        case 'SUMMONER': orbit = A.shikigami.filter(s => s.owner === f && s.hp > 0).length; charge = cl(orbit / 4, 0, 1); break;
        case 'OVERCHARGE': charge = f.charging && f.charging() ? cl(f.chargeU || 0, 0, 1) : cl((f.thermalT || 0) / 2.8, 0, 1); break;
        case 'EARTH': {
          orbit = A.getOrbitRocks(f).length;
          const ER = typeof getAbilityConfig === 'function' ? getAbilityConfig(f, 'earth', g).earthRocks : g.tune.characters.earthking.ability.earthRocks;
          charge = cl(orbit / (flow ? config.earth.flowMaxRocks : ((ER && ER.maxHoverRocks) || 4)), 0, 1);
          break;
        }
        case 'PRISM': orbit = g.prism ? g.prism.mirrors.filter(m => m.owner === f).length : 0; charge = cl(orbit / 3, 0, 1); break;
        case 'ANCHOR': {
          const ch = g.anchor && g.anchor.chains.get(f);
          charge = cl(((ch && (ch.spin || ch.thrashCount)) || 0) / 3, 0, 1);
          orbit = ch ? 1 : 0;
          break;
        }
        case 'NITRO': charge = g.nitro ? cl(g.nitro.getDashCharge(f), 0, 1) : 0; orbit = (this.trails.get(f) || []).length; break;
        case 'WORMHOLE': orbit = g.wormhole ? g.wormhole.portals.filter(p => p.owner === f).length : 0; charge = cl(orbit / 2, 0, 1); break;
        case 'POLARITY': {
          const o = foes(g, f)[0], mk = o && g.polarity && g.polarity.marks.get(o);
          charge = mk && mk.owner === f ? cl(mk.life / (mk.max || 1), 0, 1) : 0;
          orbit = mk && mk.owner === f ? 1 : 0;
          break;
        }
        case 'COLOSSUS': {
          const sc = this.stompChain.get(f);
          charge = (f.colossusGiantT || 0) > 0 ? 1 : sc && this.time - sc.t <= config.colossus.chainWindowSec ? cl(sc.n / 3, 0, 1) : 0;
          break;
        }
        case 'STASIS': {
          const lk = g.stasis && g.stasis.locks.get(f);
          const stCfg = typeof getAbilityConfig === 'function' ? getAbilityConfig(f, 'stasis', g) : (g.tune.characters.stasis && g.tune.characters.stasis.ability);
          const pierce = (stCfg && stCfg.stasisPierceThresholdHits) || 5;
          charge = lk ? cl(lk.hits / pierce, 0, 1) : 0;
          orbit = (lk ? 1 : 0) + (g.stasis && g.stasis.traps.has(f) ? 1 : 0);
          break;
        }
        default: break;
      }
      const act = phase === 'active' || phase === 'overdrive_burst' ? 1 - prog * 0.5 : phase === 'startup' ? 0.4 + 0.4 * prog : 0;
      return {
        archetype: arch,
        skillPhase: phase,
        skillVariant: variant,
        skillProgress: prog,
        chargeRatio: charge,
        isOverdriveFlow: flow,
        orbitCount: orbit,
        accentIntensity: cl(Math.max(act, charge * 0.6) * (flow ? 1 : 0.75) + (flow ? 0.25 : 0), 0, 1),
        // V5：跨流派物理化學反應標籤（physicsSynergyEngine.js 提供；沒有反應時為 'none'）
        synergyTag: (g.synergyEngine && g.synergyEngine.getTag && g.synergyEngine.getTag(f)) || 'none',
      };
    }
  }

  // =====================================================================
  // 原型掛點（載入時一次）：Game／Fighter 本身的方法
  // =====================================================================
  function ensure(g) {
    if (!g) return null;
    if (!g.skillUpgrades) {
      try { g.skillUpgrades = new SkillUpgrades(g); } catch (_) { return null; }
    }
    return g.skillUpgrades;
  }

  function installPrototypes() {
    const G = typeof Game === 'function' ? Game : root.Game;
    const F = typeof Fighter === 'function' ? Fighter : root.Fighter;
    if (G && G.prototype) {
      wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
        const U = config.enabled && ensure(this);
        if (U) { try { U.update(dt); } catch (_) { /* 不影響戰鬥 */ } }
      });
      wrap(G.prototype, 'newMatch', null, function () {
        if (this.skillUpgrades) this.skillUpgrades.reset();
      });
      wrap(G.prototype, 'applyHit', function ([att, def, h]) {
        if (!config.enabled || !this.skillUpgrades) return null;
        const r = this.skillUpgrades.armorHit(def, h);
        return r ? replace(r) : null;
      });
    }
    if (F && F.prototype) {
      wrap(F.prototype, 'onMoveActive', function ([m]) {
        // 出拳前先記下「面前有沒有牆」：原招式揮出去會先把那格牆打掉
        const w = config.enabled && this.g && this.g.world;
        const fc = this.facing || 1;
        return ctx({ wall: !!(w && (w.solidAt(this.x + fc * 60, this.y - 46) || w.solidAt(this.x + fc * 96, this.y - 46))) });
      }, function (res, [m], pre) {
        const U = config.enabled && ensure(this.g);
        if (U) { try { U.onMoveActive(this, m, pre || {}); } catch (_) { /* 不影響戰鬥 */ } }
      });
      wrap(F.prototype, 'enterCharge', null, function (res, [kind]) {
        const U = config.enabled && ensure(this.g);
        if (U) { try { U.onEnterCharge(this, kind); } catch (_) { /* 不影響戰鬥 */ } }
      });
    }
    return !!(G && F);
  }
  const installed = installPrototypes();

  const api = {
    version: '4.4.0',
    config,
    installed,
    SkillUpgrades,
    install: g => ensure(g),
    isOverdriveFlow: g => !!(g && ensure(g) && g.skillUpgrades.isFlow()),
    getArchetypeVisualState(player) {
      const g = player && player.g;
      const U = ensure(g);
      if (!U) {
        return { archetype: archOf(player), skillPhase: 'idle', skillVariant: 'none', skillProgress: 0, chargeRatio: 0, isOverdriveFlow: false, orbitCount: 0, accentIntensity: 0, synergyTag: 'none' };
      }
      return U.getArchetypeVisualState(player);
    },
  };
  root.OverdriveSkillUpgrades = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);


// =====================================================================
// V5.0 OVERDRIVE IMPACT — 全流派高上限神操（同檔第二段，獨立 IIFE、獨立開關）
//
// ‧ 不加新按鍵、不畫新 UI 條：全部用既有 方向／J／K(術)／L・Shift／E／Space。
// ‧ 不重寫主迴圈：只在執行期包 Fighter.update／Game.applyHit／Game.stepSharedAfterFighters
//   等既有方法，原方法照跑。
// ‧ 已經存在的招式不重做（乒乓摔、裂隙四招、崩壞者熱機滑步、凝滯齊射…），這裡只補缺的那幾招。
// ‧ 最後 30 秒 OVERDRIVE FLOW：本段所有查克拉消耗歸零，並各自進化（見各招註解）。
// ‧ 關閉：OverdriveV5Moves.config.enabled = false，或網址加 ?v5=0
// =====================================================================
(function (root) {
  if (root.OverdriveV5Moves) return;
  const S = root.OverdriveSkillUpgrades;

  const config = {
    enabled: true,
    speedCap: 2600,
    nitro: {
      blastCancelWindowSec: 0.15,  // 爆炸命中後幾秒內 後＋Space 可取消
      blastCancelSpeedMult: 1.4,   // 取消衝刺速度（以推進自己的衝刺為 1）
      blastCancelKeep: 0.7,        // 保留爆炸前 70% 熱能
      ringMinPts: 7,               // 尾跡至少幾個點才算繞一圈
      ringCloseDist: 72,           // 頭尾相距多近算閉合
      ringMinRadius: 75,           // 太小的圈不算（避免亂衝時誤觸）
      ringPullSec: 0.15,           // 內爆吸入時間
      ringPullSpeed: 950,
      ringDmg: 48, ringKb: 1450, ringCdSec: 4.0, flowRingMult: 1.35,   // 平衡：AI 推進亂衝也會繞出圈，傷害壓到 48
      breachCost: 15, breachHoldSec: 0.25, breachSpeed: 1700, breachMaxSec: 0.55,
      breachRange: 140, breachGrabRange: 110, breachDmg: 70,
    },
    earth: {
      stepJumpMult: 0.95, stepRockSpeed: 1900,
      clampMinRocks: 3, clampRange: 300, clampDmg: 52, clampCdSec: 1.2,
      gauntletMinRocks: 3, gauntletHoldSec: 0.5, gauntletRange: 240, gauntletDmgPerRock: 22, gauntletMaxDmg: 130,
    },
    prism: {
      feintWindowSec: 0.15, feintCost: 15, decoySec: 1.4, decoyDmg: 22, decoyRadius: 58,
      corridorMaxDist: 320, corridorBounces: 3, corridorSpeed: 1800, flowCorridorSpeed: 2200,
      corridorExitSpeed: 2600, corridorMaxSec: 1.2, corridorCdSec: 3.0, corridorBounceDmg: 14, corridorExitDmg: 40,
      snipeHoldSec: 0.4, snipeDmg: 34, snipeCrossBonus: 26, snipeReach: 420, snipeWidth: 36,
    },
    summoner: { dunkWindowSec: 0.6, dunkDmg: 58, dunkKb: 1500, flowPounceDmg: 18 },
    overcharge: { dashCancelCost: 10 },
    stasis: { clusterMinRocks: 2, clusterRadius: 96, clusterDelaySec: 0.18, clusterDmg: 40 },
    limb: { parryBonusSec: 0.015, counterSec: 0.35, counterDmgMult: 1.25 },
  };
  try {
    if (typeof location !== 'undefined' && /[?&]v5=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 非瀏覽器環境 */ }

  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sg = v => (v < 0 ? -1 : 1);
  const same = (a, b) => !!a && !!b && (a === b || (a.team !== undefined && a.team === b.team));
  const archOf = f => (f && (f.archetype || (f.ch && f.ch.archetype))) || '';
  const isA = (f, A) => config.enabled && !!f && !f.ko && archOf(f) === A;
  const foes = (g, f) => (g.fighters || []).filter(o => o && o !== f && !o.ko && !same(o, f));
  const nearestFoe = (g, f, maxD = 1e9) => {
    let best = null, bd = maxD;
    for (const o of foes(g, f)) { const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < bd) { bd = d; best = o; } }
    return best;
  };
  const segDist = (px, py, ax, ay, bx, by) => {
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
    const t = cl(((px - ax) * vx + (py - ay) * vy) / L2, 0, 1);
    return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
  };
  const capSpeed = (e, cap = config.speedCap) => {
    const sp = Math.hypot(e.vx || 0, e.vy || 0);
    if (sp > cap) { e.vx *= cap / sp; e.vy *= cap / sp; }
  };

  // ---------- 掛點小工具（自己的旗標，跟其他模組的包裝互不干擾）----------
  function wrap(obj, name, pre, post) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__v5) return false;
    const w = function (...args) {
      let c;
      if (pre) {
        const r = pre.call(this, args, orig);
        if (r && r.__replace) return r.value;
        if (r && r.__ctx !== undefined) c = r.__ctx;
      }
      const res = orig.apply(this, args);
      if (post) post.call(this, res, args, c);
      return res;
    };
    // 原函式身上其他模組的掛載旗標（例如 __skillUpgraded）一起帶上來：鏈裡確實還有它們
    for (const k of Object.keys(orig)) if (k.startsWith('__') && !(k in w)) w[k] = orig[k];
    w.__v5 = true;
    w.__v5Original = orig;
    obj[name] = w;
    return true;
  }
  const replace = value => ({ __replace: true, value });
  const withCtx = c => ({ __ctx: c });

  // ---------- 原生 Web Audio：全部走既有 sfx 的 tone／noise（吃主音量、有節流，不另開音源）----------
  function v5Sfx(g, kind, p = 1) {
    const s = g && g.sfx;
    if (!s || typeof s.ok !== 'function' || !s.ok('v5_' + kind, 0.07)) return false;
    try {
      switch (kind) {
        case 'blastCancel':
          s.noise({ dur: 0.14, type: 'highpass', f0: 1800, f1: 5200, gain: 0.10 });
          s.tone({ f0: 320, f1: 880, dur: 0.12, type: 'triangle', gain: 0.07 });
          break;
        case 'ringImplode': s.tone({ f0: 900, f1: 140, dur: 0.15, type: 'sawtooth', gain: 0.06 }); break;
        case 'ringBlast':
          s.noise({ dur: 0.38, type: 'lowpass', f0: 1400, f1: 90, gain: 0.16 });
          s.tone({ f0: 110, f1: 42, dur: 0.32, type: 'sine', gain: 0.14 });
          break;
        case 'breach': s.noise({ dur: 0.22, type: 'bandpass', f0: 600, f1: 2400, q: 3, gain: 0.10 }); break;
        case 'stoneStep': s.tone({ f0: 150, f1: 70, dur: 0.12, type: 'square', gain: 0.07 }); break;
        case 'clamp':
          s.tone({ f0: 420, f1: 300, dur: 0.05, type: 'square', gain: 0.07 });
          s.tone({ f0: 420, f1: 300, dur: 0.05, type: 'square', gain: 0.07, delay: 0.06 });
          break;
        case 'gauntlet':
          s.tone({ f0: 95, f1: 38, dur: 0.34, type: 'sine', gain: 0.16 });
          s.noise({ dur: 0.3, type: 'lowpass', f0: 900, f1: 120, gain: 0.12 });
          break;
        case 'feint': s.tone({ f0: 1320, f1: 1760, dur: 0.16, type: 'sine', gain: 0.06 }); break;
        case 'corridor': s.tone({ f0: 900 * p, f1: 1300 * p, dur: 0.07, type: 'triangle', gain: 0.07 }); break;
        case 'snipe':
          s.tone({ f0: 2400, f1: 380, dur: 0.22, type: 'sawtooth', gain: 0.06 });
          s.noise({ dur: 0.16, type: 'highpass', f0: 3000, f1: 1200, gain: 0.06 });
          break;
        case 'dunk': s.tone({ f0: 260, f1: 60, dur: 0.24, type: 'square', gain: 0.09 }); break;
        case 'cluster': s.noise({ dur: 0.26, type: 'bandpass', f0: 1600, f1: 300, q: 2, gain: 0.12 }); break;
        case 'counter': s.tone({ f0: 660, f1: 1320, dur: 0.1, type: 'triangle', gain: 0.08 }); break;
        case 'dashCancel': s.noise({ dur: 0.1, type: 'highpass', f0: 1200, f1: 3600, gain: 0.08 }); break;
        default: return false;
      }
    } catch (_) { return false; }
    return true;
  }

  // =====================================================================
  class V5Moves {
    constructor(g) {
      this.g = g;
      void this.up;              // 先讓 V4.4 升級模組掛好，V5 包在最外層（V5 變招優先判定）
      this.reset();
      this.installInstanceHooks();
    }

    reset() {
      this.prev = new Map();      // fighter → 上一幀按鍵（自己判斷「剛按下」）
      this.consume = new Map();   // fighter → 這一幀要在 update 後補上的 consumed 旗標
      this.breaches = new Map();  // NITRO 抓牆鑽樓
      this.implodes = [];         // NITRO 閉環內爆
      this.ringCd = new Map();
      this.decoys = [];           // PRISM 假身
      this.corridors = new Map(); // 被鎖進鏡廊的人 → 狀態
      this.beams = [];            // PRISM 交叉切割光束（純視覺）
      this.clampCd = new Map();
      this.jobs = [];
      this.stats = { nitro_blast_cancel: 0, nitro_ring_detonate: 0, nitro_wall_breach: 0, earth_stone_step: 0, earth_orbit_clamp: 0, earth_rubble_gauntlet: 0, prism_feint_warp: 0, prism_corridor_lock: 0, prism_shatter_snipe: 0, summoner_alley_oop: 0, overcharge_dash_cancel: 0, stasis_cluster_detonate: 0, limb_parry_counter: 0 };
      for (const f of (this.g && this.g.fighters) || []) {
        if (!f) continue;
        f._v5BlastT = -9; f._v5PreBlast = 0; f._v5MirrorExit = null; f._v5Alley = null;
        f._v5CounterUntil = 0; f._v5CorridorCd = 0; f._v5KHold = 0;
      }
    }

    get up() { return this.g.skillUpgrades || (S && S.install ? S.install(this.g) : null); }
    isFlow() { const U = this.up; return !!(U && U.isFlow()); }
    cost(c) { return this.isFlow() ? 0 : c; }
    pay(f, c) {
      const need = this.cost(c);
      if (!(need > 0)) return true;
      return f.spendChakra ? f.spendChakra(need) : true;
    }
    mark(f, variant, dur = 0.3) {
      const U = this.up;
      if (U) U.mark(f, variant, dur, this.isFlow());
      if (this.stats[variant] !== undefined) this.stats[variant]++;
    }
    later(sec, fn) { this.jobs.push({ t: sec, fn }); }
    hit(att, def, o) {
      if (!def || def.ko) return null;
      return this.g.applyHit(att, def, Object.assign({ grade: 2, px: def.x, py: def.y - 44, chargeU: 0.5, isSkill: true }, o));
    }
    boom(x, y, r, pow, dirX = 0, dirY = 0) {
      const w = this.g.world;
      return w && w.damageCircle ? w.damageCircle(x, y, r, pow, { dirX, dirY }) : 0;
    }
    ring(x, y, r, col, life = 0.22, wdt = 4) { const fx = this.g.fx; if (fx && fx.ring) fx.ring(x, y, 8, r, life, col, wdt); }
    text(x, y, s, col, size = 40) { const fx = this.g.fx; if (fx && fx.text) fx.text(x, y, s, size, col, 0.4, { priority: 2, dy: -0.3 }); }
    shake(tier, dx = 0, dy = 0) { const c = this.g.cam; if (c && c.shakeTier) c.shakeTier(tier, dx, dy); }

    // =================================================================
    // 實例掛點（系統物件在 Game 建構子裡才生成）
    // =================================================================
    installInstanceHooks() {
      const g = this.g, V = this, A = g.abilities;
      if (A) {
        // 術式總入口：地葬鉗擊／岩拳、鏡界交叉切割、百鬼灌籃
        wrap(A, 'cast', function ([f, u, dirX, dirY]) {
          if (!config.enabled) return null;
          try { const r = V.castVariant(f, u || 0, dirX || 0, dirY || 0); if (r) return replace(r); } catch (_) { /* 不影響原術式 */ }
          return null;
        });
        // 小鬼把敵人頂上天：記下 0.6s 灌籃窗口
        wrap(A, 'triggerAlleyOop', null, function (ok, [s, o]) {
          if (ok && s && s.owner && o) s.owner._v5Alley = { o, s, t: g.time || 0 };
        });
      }
      // NITRO：記下爆炸前的熱能，給爆炸取消保留 70%
      if (g.nitro) {
        wrap(g.nitro, 'triggerDashOverblast', function ([f]) {
          const rec = g.nitro.dashCharge && g.nitro.dashCharge.get(f);
          if (f) f._v5PreBlast = rec ? rec.val || 0 : 0;
          return null;
        });
      }
      // PRISM：記下「剛穿過自己的鏡子」的入口位置，給假身瞬返用
      if (g.prism) {
        wrap(g.prism, 'tryBounce', function ([e, m, kind]) {
          if (kind === 'fighter' && m && e === m.owner) return withCtx({ x: e.x, y: e.y });
          return null;
        }, function (ok, [e, m, kind], c) {
          if (ok && c && kind === 'fighter' && e === m.owner) e._v5MirrorExit = { t: g.time || 0, x: c.x, y: c.y };
        });
      }
      // STASIS：齊射打出 2 顆以上凍石 → 群爆
      const U = this.up;
      if (U && typeof U.stasisVolley === 'function') {
        wrap(U, 'stasisVolley', null, function (n, [f, lk]) {
          try { if (n >= config.stasis.clusterMinRocks) V.clusterDetonate(f, lk, n); } catch (_) { /* 不影響原招 */ }
        });
      }
    }

    // =================================================================
    // 術式變招
    // =================================================================
    castVariant(f, u, dirX, dirY) {
      const g = this.g, A = g.abilities;
      const hold = f.skillHoldT || f.chargeT || 0;
      // ---- EARTH ----
      if (isA(f, 'EARTH') && A && A.getOrbitRocks) {
        const C = config.earth, rocks = A.getOrbitRocks(f), o = nearestFoe(g, f, 900);
        const dy = dirY || f.kPressDirY || 0;
        if (o && rocks.length >= C.gauntletMinRocks && hold >= C.gauntletHoldSec && Math.hypot(o.x - f.x, o.y - f.y) <= C.gauntletRange) {
          return this.rubbleGauntlet(f, o, rocks);
        }
        const back = o && dirX && sg(dirX) === -sg(o.x - f.x || f.facing);
        const ER = typeof getAbilityConfig === 'function' ? getAbilityConfig(f, 'earth', g).earthRocks : (g.tune.characters.earthking && g.tune.characters.earthking.ability.earthRocks);
        if (o && back && !dy && rocks.length >= C.clampMinRocks && hold < ((ER && ER.barrageChargeSec) || 0.3)
          && Math.hypot(o.x - f.x, o.y - f.y) <= C.clampRange && !((this.clampCd.get(f) || 0) > 0)) {
          return this.orbitClamp(f, o, rocks);
        }
      }
      // ---- PRISM：長按術＋方向放開＝雙鏡交叉切割（沒按方向就維持原本的碎鏡爆裂）----
      if (isA(f, 'PRISM') && g.prism && (dirX || dirY) && hold >= config.prism.snipeHoldSec) {
        const mine = g.prism.mirrors.filter(m => m.owner === f);
        if (mine.length >= 2) return this.shatterSnipe(f, mine.slice(-2), dirX, dirY);
      }
      // ---- SUMMONER：小鬼把人頂上天的 0.6s 內 下＋術＝灌籃 ----
      if (isA(f, 'SUMMONER') && (dirY > 0 || f.kPressDirY > 0)) {
        const al = f._v5Alley;
        if (al && (g.time || 0) - al.t <= config.summoner.dunkWindowSec) return this.alleyDunk(f, al);
      }
      return null;
    }

    // =================================================================
    // 每幀輸入（在 Fighter.update 之前跑：直接讀手把，判斷「剛按下」）
    // =================================================================
    preUpdate(f) {
      const g = this.g;
      const c = g.inputLock ? null : f.ctrl;
      if (!config.enabled || !c || !c.held || f.ko) return;
      const now = {
        jump: c.held('jump'), down: c.held('down'), dash: c.held('dash'), def: c.held('defend'),
        e: c.held('interact'), k: c.held('skill'),
      };
      const p = this.prev.get(f) || {};
      this.prev.set(f, now);
      if (now.k && !p.k) f._v5KDownAt = g.time || 0;
      f._v5KHold = now.k ? (g.time || 0) - (f._v5KDownAt ?? (g.time || 0)) : 0;
      const dirX = c.dirX ? c.dirX() : 0;
      const jumpEdge = now.jump && !p.jump, dashEdge = (now.dash && !p.dash) || (now.def && !p.def), eEdge = now.e && !p.e;
      const busy = f.state === 'hitstun' || f.state === 'knockdown' || f.state === 'blockstun' || this.breaches.has(f) || this.corridors.has(f);
      if (busy) return;

      // NITRO 爆炸取消：爆炸命中 0.15s 內 後＋Space
      if (jumpEdge && isA(f, 'NITRO') && dirX && sg(dirX) === -(f.facing || 1) && (g.time || 0) - (f._v5BlastT ?? -9) <= config.nitro.blastCancelWindowSec) {
        if (c.pressed) c.pressed('jump');
        this.blastCancel(f, dirX);
        this.consume.set(f, Object.assign(this.consume.get(f) || {}, { w: true }));
        return;
      }
      // NITRO 抓牆鑽樓：長按術中按 E、貼著對手、前方有樓
      if (eEdge && now.k && f._v5KHold >= config.nitro.breachHoldSec && isA(f, 'NITRO')) {
        if (this.tryWallBreach(f)) { this.consume.set(f, Object.assign(this.consume.get(f) || {}, { e: true, k: true })); return; }
      }
      // EARTH 踏石二段跳：空中＋衛星石 下＋Space
      if (jumpEdge && now.down && !f.onGround && isA(f, 'EARTH')) {
        if (this.stoneStep(f)) {
          if (c.pressed) c.pressed('jump');
          this.consume.set(f, Object.assign(this.consume.get(f) || {}, { w: true }));
          return;
        }
      }
      // PRISM 假身瞬返：出鏡 0.15s 內 L／Shift
      if (dashEdge && isA(f, 'PRISM') && f._v5MirrorExit && (g.time || 0) - f._v5MirrorExit.t <= config.prism.feintWindowSec) {
        const B3 = g.advancedMovesB3;
        if (!(B3 && B3.prismFlick && B3.prismFlick.has(f)) && this.feintWarp(f)) {
          this.consume.set(f, Object.assign(this.consume.get(f) || {}, { d: true }));
          return;
        }
      }
      // OVERCHARGE 蓄力衝刺取消：非熱機狀態也能方向＋L／Shift 保留蓄力（熱機／覺醒時原本的滑步照舊）
      if (dashEdge && isA(f, 'OVERCHARGE') && (f.state === 'chargeAttack' || f.state === 'chargeSkill')
        && !((f.thermalT || 0) > 0) && !this.isFlow() && !(f._upSlideCd > 0)) {
        if (this.pay(f, config.overcharge.dashCancelCost)) {
          const UC = S && S.config && S.config.overcharge;
          f._upSlideT = (UC && UC.slideSec) || 0.16;
          f._upSlideDir = sg(dirX || f.facing || 1);
          f._upSlideCd = (UC && UC.slideCdSec) || 0.3;
          this.ring(f.x, f.y - 44, 64, '#ff7a1a', 0.16, 3);
          v5Sfx(g, 'dashCancel');
          this.mark(f, 'overcharge_dash_cancel', f._upSlideT);
          this.consume.set(f, Object.assign(this.consume.get(f) || {}, { d: true }));
        }
      }
    }
    postUpdate(f) {
      const c = this.consume.get(f);
      if (!c) return;
      this.consume.delete(f);
      if (c.w) f.wConsumed = true;
      if (c.d) { f.dConsumed = true; f.lConsumed = true; }
      if (c.e) f.eConsumed = true;
      if (c.k) f.kConsumed = true;
    }

    // =================================================================
    // NITRO
    // =================================================================
    blastCancel(f, dirX) {
      const g = this.g, C = config.nitro;
      const keep = (f._v5PreBlast || 0) * C.blastCancelKeep;
      f.dodgeCd = 0; f.move = null;
      f.doDodge(sg(dirX), -0.25);
      f.vx *= C.blastCancelSpeedMult; f.vy *= C.blastCancelSpeedMult;
      capSpeed(f);
      const rec = g.nitro && g.nitro.dashCharge && g.nitro.dashCharge.get(f);
      if (rec) { rec.val = Math.max(rec.val || 0, keep); rec.idleT = 0; }
      f._v5BlastT = -9;
      this.ring(f.x, f.y - 44, 90, '#fbbf24', 0.18, 4);
      this.text(f.x, f.y - 100, '爆退!!', '#fbbf24', 34);
      v5Sfx(g, 'blastCancel');
      this.mark(f, 'nitro_blast_cancel', 0.25);
    }

    // 尾跡繞成一圈：先內爆吸入 0.15s，再垂直沖天爆
    stepNitroRing(f) {
      const g = this.g, C = config.nitro, U = this.up;
      if (!U || !isA(f, 'NITRO') || (this.ringCd.get(f) || 0) > 0) return;
      const tr = U.trails && U.trails.get(f);
      if (!tr || tr.length < C.ringMinPts) return;
      const head = tr[tr.length - 1];
      for (let i = 0; i <= tr.length - C.ringMinPts; i++) {
        if (Math.hypot(tr[i].x - head.x, tr[i].y - head.y) > C.ringCloseDist) continue;
        const loop = tr.slice(i);
        let cx = 0, cy = 0;
        for (const p of loop) { cx += p.x; cy += p.y; }
        cx /= loop.length; cy /= loop.length;
        let r = 0;
        for (const p of loop) r += Math.hypot(p.x - cx, p.y - cy);
        r /= loop.length;
        if (r < C.ringMinRadius) return;
        tr.splice(i);   // 這一圈尾跡用掉
        const flow = this.isFlow();
        const R = r * (flow ? C.flowRingMult : 1);
        this.implodes.push({ owner: f, x: cx, y: cy, r: R, t: 0, fired: false, flow });
        this.ringCd.set(f, C.ringCdSec);
        this.ring(cx, cy, R, '#fb923c', C.ringPullSec, 5);
        v5Sfx(g, 'ringImplode');
        this.mark(f, 'nitro_ring_detonate', C.ringPullSec + 0.25);
        return;
      }
    }
    stepImplodes(dt) {
      const g = this.g, C = config.nitro;
      for (const I of this.implodes) {
        I.t += dt;
        if (!I.fired) {
          for (const o of foes(g, I.owner)) {
            const dx = I.x - o.x, dy = I.y - (o.y - 44), d = Math.hypot(dx, dy);
            if (d > I.r * 1.3 || d < 4) continue;
            o.vx = (dx / d) * C.ringPullSpeed; o.vy = (dy / d) * C.ringPullSpeed;
            o.onGround = false;
          }
          if (I.t >= C.ringPullSec) {
            I.fired = true;
            if (I.owner.ko) continue;
            for (let k = 0; k < 5; k++) this.boom(I.x, I.y - k * 64, 56, 620, 0, -1);
            for (const o of foes(g, I.owner)) {
              if (Math.hypot(o.x - I.x, (o.y - 44) - I.y) > I.r + 40) continue;
              this.hit(I.owner, o, { dmg: C.ringDmg * (I.flow ? 1.25 : 1), kb: C.ringKb, dirX: 0.12 * sg(o.x - I.x || 1), dirY: -1, grade: 3, chargeU: 0.85, comboTag: 'RING DETONATE!' });
            }
            this.ring(I.x, I.y, I.r * 1.6, '#ffffff', 0.3, 6);
            this.text(I.x, I.y - 60, '環爆!!', '#fb923c', 46);
            this.shake(3, 0, -1);
            v5Sfx(g, 'ringBlast');
          }
        }
      }
      this.implodes = this.implodes.filter(I => I.t < C.ringPullSec + 0.4);
    }

    // 抓牆鑽樓：連人帶敵貫穿整棟大樓
    tryWallBreach(f) {
      const g = this.g, C = config.nitro, w = g.world;
      const o = nearestFoe(g, f, C.breachGrabRange);
      if (!o || o.launched) return false;
      const dir = sg(o.x - f.x || f.facing);
      const AM = root.OverdriveAdvancedMoves;
      const B = AM && AM.findNearestBuildingInDir ? AM.findNearestBuildingInDir(g, o.x, o.y, dir, C.breachRange) : null;
      if (!B) return false;
      if (!this.pay(f, C.breachCost)) return false;
      const bid = w.bid ? w.bid[B.idx] : 0, b = bid && w.buildings ? w.buildings[bid - 1] : null;
      const cs = w.cell;
      const endX = b ? (dir > 0 ? (b.c1 + 1) * cs + 36 : b.c0 * cs - 36) : B.x + dir * 360;
      f.facing = dir;
      f.move = null;
      f.setState('dodge');
      f.dodgeT = C.breachMaxSec;
      f.invuln = Math.max(f.invuln || 0, C.breachMaxSec);
      o.hitstun = Math.max(o.hitstun || 0, C.breachMaxSec + 0.2);
      if (o.setState) o.setState('hitstun');
      this.breaches.set(f, { o, dir, endX, t: 0, y: f.y, lastFreeF: f.x, lastFreeO: o.x });
      this.text(f.x, f.y - 110, '鑽!!', '#f59e0b', 40);
      v5Sfx(g, 'breach');
      this.mark(f, 'nitro_wall_breach', C.breachMaxSec);
      return true;
    }
    stepBreaches(dt) {
      const g = this.g, C = config.nitro, w = g.world;
      for (const [f, B] of [...this.breaches]) {
        const o = B.o;
        B.t += dt;
        const end = () => {
          this.breaches.delete(f);
          // 防卡牆：停在實心格裡就退回最後一個空位
          if (w.solidAt(f.x, f.y - 30)) f.x = B.lastFreeF;
          if (o && !o.ko && w.solidAt(o.x, o.y - 30)) o.x = B.lastFreeO;
          f.dodgeT = 0; f.vx = B.dir * 300;
          if (f.setState && !f.ko) f.setState(f.onGround ? 'idle' : 'air');
          if (o && !o.ko) this.hit(f, o, { dmg: C.breachDmg * (this.isFlow() ? 1.2 : 1), kb: 1400, dirX: B.dir, dirY: -0.3, grade: 3, chargeU: 0.8, comboTag: 'WALL BREACH!' });
          this.shake(2, B.dir, 0);
        };
        if (f.ko || !o || o.ko || B.t >= C.breachMaxSec) { end(); continue; }
        // 1500+ 速度：分段推進（每段 ≤ 24px），每段先把前面的牆鑽掉
        let remain = C.breachSpeed * dt, blocked = false;
        while (remain > 0) {
          const step = Math.min(24, remain);
          remain -= step;
          const ox = o.x + B.dir * step;
          this.boom(ox + B.dir * 22, B.y - 40, 40, 1100, B.dir, 0);
          this.boom(ox + B.dir * 22, B.y - 92, 34, 900, B.dir, 0);
          if (w.solidAt(ox + B.dir * 14, B.y - 40)) { blocked = true; break; }   // 鋼骨／岩盤鑽不動
          f.x = cl(f.x + B.dir * step, 40, w.W - 40);
          o.x = cl(f.x + B.dir * 46, 40, w.W - 40);
          if (!w.solidAt(f.x, f.y - 30)) B.lastFreeF = f.x;
          if (!w.solidAt(o.x, o.y - 30)) B.lastFreeO = o.x;
        }
        f.y = B.y; o.y = B.y; f.vy = 0; o.vy = 0; f.vx = B.dir * C.breachSpeed; o.vx = f.vx;
        if (blocked || (B.dir > 0 ? f.x >= B.endX : f.x <= B.endX) || f.x <= 41 || f.x >= w.W - 41) end();
      }
    }

    // =================================================================
    // EARTH
    // =================================================================
    stoneStep(f) {
      const g = this.g, A = g.abilities, C = config.earth;
      const rocks = A && A.getOrbitRocks ? A.getOrbitRocks(f) : [];
      if (!rocks.length) return false;
      const flow = this.isFlow();
      const rock = rocks[0];
      // 覺醒：踩的是殘影，不消耗衛星石（另外生一顆從腳下砸下去）
      const r = flow ? Object.assign({}, rock, { trailHistory: [] }) : rock;
      if (flow) A.projectiles.push(r);
      r.stoneMode = 'DIRECT';
      r.x = f.x; r.y = f.y + 10;
      r.vx = 0; r.vy = C.stepRockSpeed;
      r.dmg = 40; r.kb = 900; r.life = 1.0; r.pierce = 2; r.isOverloaded = false;
      if (!flow && A._redistributeOrbitAngles) A._redistributeOrbitAngles(f);
      const M = (typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune).movement;
      f.vy = -M.jumpSpeed * C.stepJumpMult;
      f.onGround = false;
      if (f.setState) f.setState('air');
      this.ring(f.x, f.y, 54, '#f4b938', 0.16, 3);
      if (g.dustBurst) g.dustBurst(f.x, f.y + 8, 5, 0.5);
      v5Sfx(g, 'stoneStep');
      this.mark(f, 'earth_stone_step', 0.22);
      return true;
    }
    removeRocks(list) {
      const A = this.g.abilities;
      for (const r of list) { const i = A.projectiles.indexOf(r); if (i >= 0) A.projectiles.splice(i, 1); }
    }
    orbitClamp(f, o, rocks) {
      const g = this.g, A = g.abilities, C = config.earth, w = g.world;
      const two = rocks.slice(0, 2);
      for (const r of two) this.ring(r.x, r.y, 40, '#f4b938', 0.14, 3);
      if (!this.isFlow()) this.removeRocks(two);
      if (A._redistributeOrbitAngles) A._redistributeOrbitAngles(f);
      const side = sg(o.x - f.x || f.facing);
      f.facing = side;
      this.ring(o.x - 40, o.y - 44, 46, '#f4b938', 0.14, 4);
      this.ring(o.x + 40, o.y - 44, 46, '#f4b938', 0.14, 4);
      this.hit(f, o, { dmg: C.clampDmg, kb: 260, dirX: -side, dirY: -0.2, grade: 2, comboTag: 'ORBIT CLAMP!' });
      if (!o.ko) {
        // 雙石鉗住拍回自己正前方，硬直 0.5s
        const nx = cl(f.x + side * 74, 40, w.W - 40);
        if (!w.solidAt(nx, o.y - 30)) o.x = nx;
        o.vx = 0; o.vy = Math.min(o.vy, 0);
        o.hitstun = Math.max(o.hitstun || 0, 0.5);
        if (o.setState) o.setState('hitstun');
      }
      this.clampCd.set(f, C.clampCdSec);
      v5Sfx(g, 'clamp');
      this.mark(f, 'earth_orbit_clamp', 0.3);
      return { kind: 'earthOrbitClamp' };
    }
    rubbleGauntlet(f, o, rocks) {
      const g = this.g, A = g.abilities, C = config.earth;
      const n = rocks.length, flow = this.isFlow();
      this.removeRocks(rocks);
      const side = sg(o.x - f.x || f.facing);
      f.facing = side;
      const fx = f.x + side * 80, fy = f.y - 50;
      this.boom(fx, fy, 74, 900, side, -0.2);
      this.boom(fx + side * 70, fy, 60, 700, side, -0.2);
      const dmg = Math.min(C.gauntletMaxDmg, C.gauntletDmgPerRock * n) * (flow ? 1.2 : 1);
      this.hit(f, o, { dmg, kb: 1500 + n * 100, dirX: side, dirY: -0.35, grade: n >= 5 ? 4 : 3, chargeU: n >= 5 ? 1 : 0.85, isHeavy: true, comboTag: 'RUBBLE GAUNTLET!' });
      this.ring(fx, fy, 120, '#f4b938', 0.26, 6);
      this.text(fx, fy - 70, '岩拳!!', '#f4b938', 48);
      this.shake(3, side, 0);
      if (g.dustBurst) g.dustBurst(fx, f.y, 10, 0.9, side);
      v5Sfx(g, 'gauntlet');
      this.mark(f, 'earth_rubble_gauntlet', 0.36);
      return { kind: 'earthRubbleGauntlet', rocks: n };
    }

    // =================================================================
    // PRISM
    // =================================================================
    feintWarp(f) {
      const g = this.g, C = config.prism, ex = f._v5MirrorExit;
      if (!ex || !this.pay(f, C.feintCost)) return false;
      f._v5MirrorExit = null;
      this.decoys.push({ owner: f, x: f.x, y: f.y, t: C.decoySec, max: C.decoySec, col: (f.ch && f.ch.color) || '#2dd4bf', facing: f.facing || 1 });
      f.x = cl(ex.x, 40, g.world.W - 40); f.y = ex.y;
      f.vx = -(f.vx || 0) * 0.25; f.vy = Math.min(0, f.vy || 0) * 0.25;
      f.invuln = Math.max(f.invuln || 0, 0.12);
      if (g.prism && g.prism.prev) g.prism.prev.set(f, { x: f.x, y: f.y - 44 });
      this.ring(f.x, f.y - 44, 70, '#2dd4bf', 0.18, 4);
      v5Sfx(g, 'feint');
      this.mark(f, 'prism_feint_warp', 0.25);
      return true;
    }
    stepDecoys(dt) {
      const g = this.g, C = config.prism;
      for (const d of this.decoys) {
        d.t -= dt;
        if (d.t <= 0 || d.owner.ko) continue;
        for (const o of foes(g, d.owner)) {
          if (Math.hypot(o.x - d.x, o.y - d.y) > C.decoyRadius) continue;
          d.t = 0;   // 被碰到：假身炸成稜光
          this.hit(d.owner, o, { dmg: C.decoyDmg, kb: 700, dirX: sg(o.x - d.x || 1), dirY: -0.4, grade: 2, comboTag: 'FEINT BURST!' });
          this.ring(d.x, d.y - 44, 80, '#ff5ce6', 0.2, 4);
          break;
        }
      }
      this.decoys = this.decoys.filter(d => d.t > 0);
    }

    // 兩面鏡子 ≤ 320px：被擊飛的人經過鏡廊 → 來回彈 3 次 → 2600px/s 貫穿大樓
    stepCorridors(dt) {
      const g = this.g, P = g.prism, C = config.prism;
      if (!P) return;
      // 1. 偵測新進鏡廊的人
      for (const f of g.fighters || []) {
        if (!isA(f, 'PRISM')) continue;
        const mine = P.mirrors.filter(m => m.owner === f);
        if (mine.length < 2) continue;
        for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
          const a = mine[i], b = mine[j], L = Math.hypot(b.cx - a.cx, b.cy - a.cy);
          if (L > C.corridorMaxDist || L < 80) continue;
          for (const o of foes(g, f)) {
            if (!o.launched || this.corridors.has(o) || (o._v5CorridorCd || 0) > 0) continue;
            const px = o.x - a.cx, py = (o.y - 44) - a.cy, ux = (b.cx - a.cx) / L, uy = (b.cy - a.cy) / L;
            const t = (px * ux + py * uy) / L, perp = Math.abs(px * uy - py * ux);
            if (t < 0.08 || t > 0.92 || perp > 60) continue;
            const toward = (o.vx * ux + o.vy * uy) >= 0 ? b : a;
            this.corridors.set(o, { owner: f, a, b, target: toward, n: 0, t: 0 });
            this.mark(f, 'prism_corridor_lock', 0.9);
            this.text(o.x, o.y - 100, '鏡廊!!', '#2dd4bf', 40);
          }
        }
      }
      // 2. 推進鎖住的人（每一項都有出口：鏡子消失／對手倒地／逾時 → 安全解鎖）
      for (const [o, K] of [...this.corridors]) {
        K.t += dt;
        const alive = P.mirrors.includes(K.a) && P.mirrors.includes(K.b);
        if (!alive || o.ko || K.owner.ko || K.t > C.corridorMaxSec) { this.releaseCorridor(o, K, false); continue; }
        const tg = K.target, from = tg === K.a ? K.b : K.a;
        const dx = tg.cx - o.x, dy = tg.cy - (o.y - 44), d = Math.hypot(dx, dy) || 1;
        const sp = this.isFlow() ? C.flowCorridorSpeed : C.corridorSpeed;
        const mv = Math.min(d, sp * dt);
        o.x += (dx / d) * mv; o.y += (dy / d) * mv;
        o.vx = (dx / d) * sp; o.vy = (dy / d) * sp;
        o.launched = true; o.onGround = false;
        o.hitstun = Math.max(o.hitstun || 0, 0.25);
        K.a.lastBounce.set(o, g.time); K.b.lastBounce.set(o, g.time);
        if (P.prev) P.prev.set(o, { x: o.x, y: o.y - 44 });
        if (d - mv <= 30) {
          K.n++;
          tg.pulse = 0.3;
          this.ring(tg.cx, tg.cy, 60, '#2dd4bf', 0.14, 3);
          v5Sfx(g, 'corridor', 1 + K.n * 0.18);
          if (K.n >= C.corridorBounces) { this.releaseCorridor(o, K, true, (tg.cx - from.cx), (tg.cy - from.cy)); continue; }
          this.hit(K.owner, o, { dmg: C.corridorBounceDmg, kb: 0, dirX: 0, dirY: 0, grade: 1, chargeU: 0.2, comboTag: 'MIRROR CORRIDOR' });
          K.target = from;
        }
      }
    }
    releaseCorridor(o, K, expel, dx = 0, dy = 0) {
      const g = this.g, C = config.prism;
      this.corridors.delete(o);
      o._v5CorridorCd = C.corridorCdSec;
      if (!expel || o.ko) {
        o.vx *= 0.3; o.vy = Math.min(o.vy * 0.3, -120);   // 安全解鎖：卸力往上飄，不會卡在原地
        return;
      }
      const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      this.hit(K.owner, o, { dmg: C.corridorExitDmg, kb: C.corridorExitSpeed, dirX: ux, dirY: uy, grade: 4, chargeU: 1, buildingPierce: true, comboTag: 'PRISM CORRIDOR!' });
      if (o.ko) return;
      o.x = cl(K.target.cx + ux * 40, 40, g.world.W - 40);
      o.y = K.target.cy + uy * 40 + 44;
      o.vx = ux * C.corridorExitSpeed; o.vy = uy * C.corridorExitSpeed;
      capSpeed(o);
      o.launched = true; o.onGround = false;
      o.kbDestructMult = Math.max(o.kbDestructMult || 1, 6);
      o.prismPierceT = Math.max(o.prismPierceT || 0, 1.0);
      K.a.lastBounce.set(o, g.time); K.b.lastBounce.set(o, g.time);
      if (g.prism.prev) g.prism.prev.set(o, { x: o.x, y: o.y - 44 });
      this.text(o.x, o.y - 100, '貫!!', '#ff5ce6', 48);
      this.shake(3, ux, uy);
    }

    // 長按術＋方向：兩面鏡各射一道光，在目標點交叉
    shatterSnipe(f, two, dirX, dirY) {
      const g = this.g, P = g.prism, C = config.prism;
      const dn = Math.hypot(dirX, dirY) || 1, ux = dirX / dn, uy = dirY / dn;
      const ox = f.x, oy = f.y - 44;
      let tx = ox + ux * C.snipeReach, ty = oy + uy * C.snipeReach;
      // 方向附近有敵人就鎖他（射線 260px 內）
      let lock = null, ld = 260;
      for (const o of foes(g, f)) {
        const d = segDist(o.x, o.y - 44, ox, oy, ox + ux * 900, oy + uy * 900);
        if (d < ld) { ld = d; lock = o; }
      }
      if (lock) { tx = lock.x; ty = lock.y - 44; }
      const hits = new Map();
      for (const m of two) {
        const bx = tx - m.cx, by = ty - m.cy, bl = Math.hypot(bx, by) || 1;
        const ex = tx + (bx / bl) * 200, ey = ty + (by / bl) * 200;
        this.beams.push({ x0: m.cx, y0: m.cy, x1: ex, y1: ey, t: 0.22, max: 0.22 });
        const steps = Math.ceil(Math.hypot(ex - m.cx, ey - m.cy) / 60);
        for (let i = 1; i <= steps; i++) this.boom(m.cx + (ex - m.cx) * i / steps, m.cy + (ey - m.cy) * i / steps, 28, 460, bx / bl, by / bl);
        for (const o of foes(g, f)) {
          if (segDist(o.x, o.y - 44, m.cx, m.cy, ex, ey) <= C.snipeWidth) hits.set(o, (hits.get(o) || 0) + 1);
        }
      }
      let cross = 0;
      for (const [o, n] of hits) {
        const both = n >= 2;
        if (both) cross++;
        this.hit(f, o, {
          dmg: C.snipeDmg * n + (both ? C.snipeCrossBonus : 0), kb: both ? 1700 : 900, dirX: ux, dirY: uy - 0.2,
          grade: both ? 4 : 3, chargeU: both ? 1 : 0.7, evaporateGrey: both, comboTag: both ? 'PRISM CROSS-CUT!' : 'PRISM SNIPE',
        });
      }
      for (const m of two) if (P.breakMirror) P.breakMirror(m, true);
      this.ring(tx, ty, cross ? 130 : 80, '#ff5ce6', 0.24, 5);
      if (cross) { this.text(tx, ty - 70, 'PRISM CROSS-CUT!', '#ff5ce6', 40); this.shake(3, ux, uy); }
      v5Sfx(g, 'snipe');
      this.mark(f, 'prism_shatter_snipe', 0.3);
      return { kind: 'prismShatterSnipe', hits: hits.size, cross };
    }

    // =================================================================
    // SUMMONER：小鬼頂上天 → 本體灌籃；覺醒時兩隻小鬼左右夾撲
    // =================================================================
    alleyDunk(f, al) {
      const g = this.g, C = config.summoner, o = al.o, w = g.world;
      f._v5Alley = null;
      if (!o || o.ko) return null;
      if (al.s && (al.s.hp <= 0 || !g.abilities.shikigami.includes(al.s))) {
        // 頂人的小鬼已經消失：窗口安全作廢，不硬接
        return null;
      }
      const side = sg(o.x - f.x || f.facing);
      f.facing = side;
      const nx = cl(o.x - side * 20, 40, w.W - 40), ny = o.y - 70;
      if (!w.solidAt(nx, ny - 30)) { f.x = nx; f.y = ny; }
      f.onGround = false; f.vx = 0; f.vy = -160;
      this.hit(f, o, { dmg: C.dunkDmg, kb: C.dunkKb, dirX: 0.15 * side, dirY: 1, grade: 3, chargeU: 0.85, isHeavy: true, comboTag: 'ALLEY-OOP DUNK!' });
      if (this.isFlow()) {
        const imps = g.abilities.shikigami.filter(s => s.owner === f && s.hp > 0 && !s.isGiant).slice(0, 2);
        imps.forEach((s, i) => {
          const sd = i === 0 ? -1 : 1;
          s.x = cl(o.x + sd * 70, 40, w.W - 40); s.y = o.y - 40; s.vx = -sd * 400; s.vy = 0;
          this.ring(s.x, s.y, 50, s.col2 || '#a855f7', 0.16, 3);
          this.later(0.06 * (i + 1), () => this.hit(f, o, { dmg: C.flowPounceDmg, kb: 500, dirX: -sd, dirY: 0.4, grade: 2, comboTag: 'TWIN POUNCE!' }));
        });
      }
      this.ring(o.x, o.y - 44, 100, '#a855f7', 0.22, 5);
      this.text(o.x, o.y - 110, '灌籃!!', '#a855f7', 46);
      v5Sfx(g, 'dunk');
      this.mark(f, 'summoner_alley_oop', 0.32);
      return { kind: 'summonerAlleyDunk' };
    }

    // =================================================================
    // STASIS：凍石齊射 ≥ 2 顆 → 0.18s 後在主目標身上群爆
    // =================================================================
    clusterDetonate(f, lk, n) {
      const g = this.g, C = config.stasis;
      const tgt = lk && lk.tgt;
      this.mark(f, 'stasis_cluster_detonate', C.clusterDelaySec + 0.2);
      this.later(C.clusterDelaySec, () => {
        if (f.ko) return;
        const x = tgt && !tgt.ko && tgt.x !== undefined ? tgt.x : lk.x;
        const y = tgt && !tgt.ko && tgt.y !== undefined ? tgt.y - (lk.kind === 'fighter' ? 44 : 0) : lk.y;
        this.boom(x, y, C.clusterRadius * 0.6, 520, 0, 0);
        for (const o of foes(g, f)) {
          if (Math.hypot(o.x - x, (o.y - 44) - y) > C.clusterRadius) continue;
          this.hit(f, o, { dmg: C.clusterDmg + n * 4, kb: 1100, dirX: sg(o.x - x || f.facing), dirY: -0.5, grade: 3, comboTag: 'CLUSTER DETONATE!' });
        }
        this.ring(x, y, C.clusterRadius * 1.3, '#eab308', 0.24, 5);
        v5Sfx(g, 'cluster');
      });
    }

    // =================================================================
    // 斷肢絕境：彈反窗口 +15ms；彈反／拼贏再生後 0.35s 反擊窗口（傷害 ×1.25）
    // =================================================================
    preHit(att, def, h, args) {
      const g = this.g, C = config.limb;
      let ctxOut = null;
      if (def && (def.state === 'block' || def.state === 'blockstun') && !h.isSkill && !h.guardBreak) {
        const st = g.limbState && g.limbState[def.idx];
        if (st && st.lost > 0) {
          const defRC = typeof getFighterConfig === 'function' ? getFighterConfig(def, g) : g.tune;
          const CB = defRC.combat;
          const win = Math.max((defRC.input && defRC.input.parryWindowSec) || 0.14, (CB.parryRegenWindowMs || 110) / 1000);
          const since = g.time - def.blockStart;
          if (since > win && since <= win + C.parryBonusSec) {
            ctxOut = { def, shift: since - win + 1e-4, blockStart: def.blockStart };
            def.blockStart += ctxOut.shift;   // 只在這一次判定往後挪，判定完就還原
          }
        }
      }
      if (att && (att._v5CounterUntil || 0) > (g.time || 0) && h && !h._v5Counter && def && !same(att, def)) {
        att._v5CounterUntil = 0;
        args[2] = Object.assign({}, h, {
          _v5Counter: true,
          dmg: (h.dmg || 0) * C.counterDmgMult,
          grade: Math.max(h.grade || 0, 3),
          comboTag: h.comboTag || 'COUNTER!',
        });
        v5Sfx(g, 'counter');
        this.mark(att, 'limb_parry_counter', 0.25);
      }
      return ctxOut;
    }
    postHit(res, att, def, h, c) {
      const g = this.g;
      if (c && c.def && c.def.blockStart === c.blockStart + c.shift) c.def.blockStart = c.blockStart;
      // NITRO 的術命中（爆炸類）→ 開 0.15s 爆炸取消窗口
      if (att && isA(att, 'NITRO') && h && h.isSkill && res !== 'evade' && res !== 'parry') att._v5BlastT = g.time || 0;
    }
    onParryRegen(f, ok) {
      if (ok && f && !f.ko) f._v5CounterUntil = (this.g.time || 0) + config.limb.counterSec;
    }

    // =================================================================
    update(dt) {
      if (!config.enabled || !(dt > 0)) return;
      if (this.jobs.length) {
        const due = [];
        for (const j of this.jobs) { j.t -= dt; if (j.t <= 0) due.push(j); }
        if (due.length) {
          this.jobs = this.jobs.filter(j => j.t > 0);
          for (const j of due) { try { j.fn(); } catch (_) { /* 單一事件失敗不拖垮戰鬥 */ } }
        }
      }
      for (const m of [this.ringCd, this.clampCd]) for (const [k, v] of [...m]) { if (v - dt <= 0) m.delete(k); else m.set(k, v - dt); }
      for (const f of this.g.fighters || []) {
        if (f._v5CorridorCd > 0) f._v5CorridorCd = Math.max(0, f._v5CorridorCd - dt);
        if (f._v5Alley && ((this.g.time || 0) - f._v5Alley.t > config.summoner.dunkWindowSec || !f._v5Alley.o || f._v5Alley.o.ko)) f._v5Alley = null;
        this.stepNitroRing(f);
      }
      this.stepImplodes(dt);
      this.stepBreaches(dt);
      this.stepDecoys(dt);
      this.stepCorridors(dt);
      for (const b of this.beams) b.t -= dt;
      this.beams = this.beams.filter(b => b.t > 0);
    }

    // 純視覺：假身、鏡廊連線、交叉光束、內爆圈
    draw(ctx) {
      if (!ctx) return;
      const g = this.g;
      // 流派動態特效（V5.0 以上）會畫正式版的假身、鏡廊、光束與內爆；這裡的簡易版只在它關掉時頂上
      const MV = root.OverdriveMotionVFX;
      if (MV && MV.V5_VARIANTS && MV.MOTION_VFX_CONFIG.v5.enabled !== false && typeof motionVfxOn === 'function' && motionVfxOn()) return g;
      ctx.save();
      for (const d of this.decoys) {
        const a = cl(d.t / d.max, 0, 1);
        ctx.globalAlpha = 0.25 + 0.35 * a;
        ctx.fillStyle = d.col;
        ctx.fillRect(d.x - 14, d.y - 88, 28, 88);
        ctx.globalAlpha = 0.6 * a;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.strokeRect(d.x - 14, d.y - 88, 28, 88);
      }
      ctx.globalAlpha = 0.75;
      for (const K of this.corridors.values()) {
        ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(K.a.cx, K.a.cy); ctx.lineTo(K.b.cx, K.b.cy); ctx.stroke();
      }
      for (const b of this.beams) {
        ctx.globalAlpha = cl(b.t / b.max, 0, 1);
        ctx.strokeStyle = '#ff5ce6'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
      }
      for (const I of this.implodes) {
        if (I.fired) continue;
        const k = 1 - cl(I.t / config.nitro.ringPullSec, 0, 1);
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(I.x, I.y, Math.max(6, I.r * k), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
      return g;
    }
  }

  // =====================================================================
  function ensure(g) {
    if (!g || !config.enabled) return g ? g.v5Moves || null : null;
    if (!g.v5Moves) { try { g.v5Moves = new V5Moves(g); } catch (_) { return null; } }
    return g.v5Moves;
  }

  // 特效落點（唯讀快照）：真正的門、鏡子、牆面、被抓的對手在哪。只給 archetypeMotionVFX.js 畫圖用，不寫回任何遊戲物件。
  function motionAnchors(g, f) {
    const adv = g.advancedMoves, v5 = config.enabled ? g.v5Moves : null, out = {};
    const slam = adv?.slams?.get(f), grind = adv?.grinds?.get(f);
    const foe = slam?.o || grind?.o || v5?.breaches?.get(f)?.o || nearestFoe(g, f, Infinity);
    if (foe) out.target = { x: foe.x, y: foe.y - 44 };
    if (grind) out.wall = { x: grind.faceX, y: grind.o.y - 44, side: grind.side };
    if (archOf(f) === 'WORMHOLE' && g.wormhole) {
      out.portals = g.wormhole.portals.filter(q => q.owner === f).map(q => ({ x: q.x, y: q.y, dir: q.exitDir || 0 }));
    } else if (archOf(f) === 'NITRO' && v5) {
      const ring = v5.implodes.filter(q => q.owner === f).pop();
      if (ring) out.ring = { x: ring.x, y: ring.y, r: ring.r };
    } else if (archOf(f) === 'PRISM' && v5) {
      out.decoys = v5.decoys.filter(q => q.owner === f && q.t > 0).map(q => ({ x: q.x, y: q.y }));
      for (const K of v5.corridors.values()) {
        if (K.owner === f) out.corridor = { a: { x: K.a.cx, y: K.a.cy }, b: { x: K.b.cx, y: K.b.cy }, n: K.n };
      }
      // 光束終點在焦點後方 200px，往回推就是交叉點
      out.beams = v5.beams.map(q => {
        const L = Math.hypot(q.x1 - q.x0, q.y1 - q.y0) || 1;
        return { x: q.x0, y: q.y0, focus: { x: q.x1 - (q.x1 - q.x0) / L * 200, y: q.y1 - (q.y1 - q.y0) / L * 200 } };
      });
    }
    return out;
  }

  function installPrototypes() {
    const G = typeof Game === 'function' ? Game : root.Game;
    const F = typeof Fighter === 'function' ? Fighter : root.Fighter;
    const RD = typeof Renderer === 'function' ? Renderer : root.Renderer;
    if (G && G.prototype) {
      wrap(G.prototype, 'newMatch', null, function () { if (this.v5Moves) this.v5Moves.reset(); });
      wrap(G.prototype, 'startMatch', null, function () { if (this.v5Moves) this.v5Moves.reset(); });
      wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
        const V = ensure(this);
        if (V) { try { V.update(dt); } catch (_) { /* 不影響戰鬥 */ } }
      });
      wrap(G.prototype, 'applyHit', function (args) {
        const V = config.enabled && ensure(this);
        if (!V) return null;
        try { const c = V.preHit(args[0], args[1], args[2] || {}, args); return c ? withCtx(c) : null; } catch (_) { return null; }
      }, function (res, args, c) {
        const V = config.enabled && this.v5Moves;
        if (V) { try { V.postHit(res, args[0], args[1], args[2] || {}, c); } catch (_) { /* 不影響戰鬥 */ } }
      });
      wrap(G.prototype, 'triggerParryRegen', null, function (ok, [f]) {
        const V = config.enabled && this.v5Moves;
        if (V) V.onParryRegen(f, ok);
      });
    }
    if (F && F.prototype) {
      wrap(F.prototype, 'update', function () {
        const V = config.enabled && this.g && ensure(this.g);
        if (V) { try { V.preUpdate(this); } catch (_) { /* 不影響戰鬥 */ } }
        return null;
      }, function () {
        const V = config.enabled && this.g && this.g.v5Moves;
        if (V) V.postUpdate(this);
      });
    }
    if (RD && RD.prototype) {
      wrap(RD.prototype, 'motionPlayer', null, function (p, [f]) {
        if (!p || !this.g) return;
        try { p.vfxAnchors = motionAnchors(this.g, f); } catch (_) { p.vfxAnchors = null; /* 沒有落點就用預設位置畫 */ }
      });
      wrap(RD.prototype, 'drawWorld', null, function (res, [ctx]) {
        const V = config.enabled && this.g && this.g.v5Moves;
        if (V) { try { V.draw(ctx); } catch (_) { /* 純視覺 */ } }
      });
    }
    return !!(G && F);
  }
  const installed = installPrototypes();

  const VARIANTS = [
    'nitro_blast_cancel', 'nitro_ring_detonate', 'nitro_wall_breach',
    'earth_stone_step', 'earth_orbit_clamp', 'earth_rubble_gauntlet',
    'prism_feint_warp', 'prism_corridor_lock', 'prism_shatter_snipe',
    'summoner_alley_oop', 'overcharge_dash_cancel', 'stasis_cluster_detonate',
    'limb_parry_counter',
  ];

  const api = {
    version: '5.0.0',
    config, installed, VARIANTS,
    V5Moves,
    install: g => ensure(g),
    playSound: v5Sfx,
    capSpeed,
  };
  root.OverdriveV5Moves = api;
  if (typeof module !== 'undefined' && module.exports) module.exports.V5 = api;
})(typeof window !== 'undefined' ? window : globalThis);
