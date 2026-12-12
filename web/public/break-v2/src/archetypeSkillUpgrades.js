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
        const ER = g.tune.characters.earthking.ability.earthRocks;
        if (!on(owner, 'EARTH') || !U.isFlow()) return null;
        const keep = { v: ER.maxHoverRocks };
        ER.maxHoverRocks = Math.max(keep.v || 4, config.earth.flowMaxRocks);
        return ctx(keep);
      }, function (res, args, keep) {
        if (keep) g.tune.characters.earthking.ability.earthRocks.maxHoverRocks = keep.v;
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
            const R = this.cfg().prismShatterRadius || 200;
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
        const ER = g.tune.characters.earthking.ability.earthRocks;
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
      const BK = this.g.tune.characters.breaker.allKeyCharge;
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
          const ER = g.tune.characters.earthking.ability.earthRocks;
          const cap = flow ? config.earth.flowMaxRocks : Math.max(1, Math.round(ER.maxHoverRocks || 4));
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
          const ER = g.tune.characters.earthking.ability.earthRocks;
          charge = cl(orbit / (flow ? config.earth.flowMaxRocks : (ER.maxHoverRocks || 4)), 0, 1);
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
          const pierce = (g.tune.characters.stasis && g.tune.characters.stasis.ability && g.tune.characters.stasis.ability.stasisPierceThresholdHits) || 5;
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
        return { archetype: archOf(player), skillPhase: 'idle', skillVariant: 'none', skillProgress: 0, chargeRatio: 0, isOverdriveFlow: false, orbitCount: 0, accentIntensity: 0 };
      }
      return U.getArchetypeVisualState(player);
    },
  };
  root.OverdriveSkillUpgrades = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
