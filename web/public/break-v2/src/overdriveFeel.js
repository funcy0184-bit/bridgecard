'use strict';
// =====================================================================
// V4.5 OVERDRIVE FEEL — 手感與平衡總強化（零衝突外掛模組）
// ‧ 拆樓爆破：每棟樓一樓與屋頂都放瓦斯桶（打爆會連鎖爆炸、炸斷承重牆就整棟倒），屋頂加水塔／廣告看板
// ‧ 煙塵：高速飛行拖煙、重摔／倒塌地面滾動煙浪、重撞牆揚塵柱
// ‧ 打擊感強弱：輕拳頓幀更短更脆、重擊／滿蓄頓幀更長更沉；重擊命中後 0.45s 內衝刺 +15%（快慢快的節奏）
// ‧ 平衡：推進「貼身自動瓦斯大爆炸」加冷卻與降傷；各角色輸出／受傷倍率（依 AI 循環賽數據）
// 核心檔一行不改；全部用執行期包裝。關閉：?feel=0 或 OverdriveFeel.config.enabled = false
// 分項關閉：config.destruction.enabled / config.dust.enabled / config.rhythm.enabled / config.balance.enabled
// =====================================================================
(function (root) {
  const config = {
    enabled: true,
    destruction: {
      enabled: true,
      tankRadius: 118,          // 瓦斯桶爆炸半徑（px）
      tankWallPower: 900,       // 炸建築的力道（夠把一樓承重炸斷）
      tankDmg: 62,              // 炸到角色的傷害
      tankKb: 1250,
      chainDelaySec: 0.11,      // 連鎖爆炸間隔（一顆接一顆的節奏）
      rooftop: true,            // 屋頂水塔／看板
    },
    dust: {
      enabled: true,
      trailSpeed: 1100,         // 被打飛超過這速度就拖煙
      waveSpeed: 1150,          // 落地重摔超過這速度就有地面煙浪
    },
    rhythm: {
      enabled: true,
      lightHitstop: 0.72,       // 輕拳頓幀倍率（更脆）
      highHitstop: 1.18,        // 重擊頓幀倍率（更沉）
      peakHitstop: 1.28,        // 滿蓄／終結頓幀倍率
      surgeSec: 0.45,           // 重擊命中後的追擊衝勁時間
      surgeDash: 1.15,          // 衝勁期間衝刺速度倍率
    },
    balance: {
      enabled: true,
      nitroOverblastCdSec: 3.5, // 推進貼身瓦斯大爆炸冷卻（原本無冷卻、滑過去就炸）
      nitroOverblastDmg: 0.65,  // 推進瓦斯大爆炸傷害倍率
      // out：打人傷害倍率；in：被打傷害倍率（< 1 = 比較耐打）
      archetypes: {
        OVERCHARGE: { out: 0.92, in: 1.02 },
        SUMMONER:   { out: 1.34, in: 0.84 },
        EARTH:      { out: 1.06, in: 0.95 },
        PRISM:      { out: 0.95, in: 1.02 },
        ANCHOR:     { out: 0.97, in: 1.0 },
        NITRO:      { out: 0.78, in: 1.20 },
        WORMHOLE:   { out: 1.08, in: 0.96 },
        POLARITY:   { out: 1.0, in: 1.0 },
        COLOSSUS:   { out: 1.08, in: 0.93 },
        STASIS:     { out: 1.38, in: 0.82 },
      },
    },
  };
  try {
    if (typeof location !== 'undefined' && /[?&]feel=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 非瀏覽器 */ }

  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const archOf = f => (f && ((f.ch && f.ch.archetype) || f.archetype)) || '';
  const R = (a, b) => a + Math.random() * (b - a);

  function wrap(obj, name, pre, post) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__odFeel) return false;
    const w = function (...args) {
      if (pre) {
        const r = pre.call(this, args);
        if (r && r.__replace) return r.value;
      }
      const res = orig.apply(this, args);
      if (post) post.call(this, res, args);
      return res;
    };
    w.__odFeel = true;
    w.__odOriginal = orig;
    obj[name] = w;
    return true;
  }
  const replace = value => ({ __replace: true, value });

  // ===================================================================
  // 建築：瓦斯桶＋屋頂結構（在 World.generate 之後加上去）
  // ===================================================================
  // 回傳加上的瓦斯桶群組 [{ cells:[idx...], c0, r0, w, h }]
  function decorateWorld(w) {
    const M = typeof MAT !== 'undefined' ? MAT : { CONCRETE: 1, BRICK: 2, GLASS: 3, STEEL: 4 };
    const tanks = [];
    const midC = w.cols / 2;
    const put = (c, r, m, bid, oneWay) => { if (w.inside(c, r) && !w.mat[w.idx(c, r)]) { w.place(c, r, m, bid, oneWay); return true; } return false; };
    for (const b of w.buildings || []) {
      const width = b.c1 - b.c0 + 1;
      const towardMid = (b.c0 + b.c1) / 2 < midC ? 1 : -1;   // 靠中央那側（大家最常被打進來的那面）
      // 一樓瓦斯桶：2 寬 × 3 高，走路穿過（oneWay 2）、被打飛撞上會爆
      const tc = towardMid > 0 ? b.c1 - 3 : b.c0 + 2;
      const floorR = b.bot;
      const g1 = { cells: [], c0: tc, r0: floorR - 2, w: 2, h: 3, ground: true };
      for (let r = floorR - 2; r <= floorR; r++) for (let c = tc; c < tc + 2; c++) {
        const i = w.idx(c, r);
        if (w.mat[i]) continue;                    // 不蓋到鋼柱／隔間牆
        w.place(c, r, M.BRICK, b.id, 2);
        g1.cells.push(i);
      }
      if (g1.cells.length) tanks.push(g1);
      if (!config.destruction.rooftop) continue;
      // 屋頂：一端放瓦斯桶、另一端放水塔或看板
      const roof = b.top - 1;
      const gc = towardMid > 0 ? b.c1 - 2 : b.c0 + 1;
      const g2 = { cells: [], c0: gc, r0: roof - 1, w: 2, h: 2, ground: false };
      for (let r = roof - 1; r <= roof; r++) for (let c = gc; c < gc + 2; c++) {
        if (put(c, r, M.BRICK, b.id, 0)) g2.cells.push(w.idx(c, r));
      }
      if (g2.cells.length) tanks.push(g2);
      const sc = towardMid > 0 ? b.c0 + 1 : b.c1 - Math.min(8, width - 4);
      if (b.id % 2) {
        // 水塔：兩支鋼腳 3 格高＋6 寬水箱 3 格高
        for (let r = roof - 2; r <= roof; r++) { put(sc + 1, r, M.STEEL, b.id, 0); put(sc + 4, r, M.STEEL, b.id, 0); }
        for (let r = roof - 5; r <= roof - 3; r++) for (let c = sc; c < sc + 6; c++) put(c, r, M.CONCRETE, b.id, 0);
      } else {
        // 廣告看板：兩支鋼柱＋8 寬玻璃看板
        const bw = Math.min(8, width - 4);
        for (let r = roof - 2; r <= roof; r++) { put(sc, r, M.STEEL, b.id, 0); put(sc + bw - 1, r, M.STEEL, b.id, 0); }
        for (let r = roof - 6; r <= roof - 3; r++) for (let c = sc; c < sc + bw; c++) put(c, r, r === roof - 3 ? M.STEEL : M.GLASS, b.id, 0);
      }
      // 屋頂結構算進這棟樓：倒塌時一起倒，不會浮在半空
      b.top = Math.min(b.top, roof - 6);
    }
    w.origMat.set(w.mat); w.origBid.set(w.bid); w.origOneWay.set(w.oneWay);
    return tanks;
  }

  // ===================================================================
  // 每局一個實例
  // ===================================================================
  class Feel {
    constructor(g) {
      this.g = g;
      this.tanks = [];
      this.tankOf = new Map();      // cell idx -> tank group
      this.queue = [];              // 待爆炸 { t, x, y, grp }
      this.overblastAt = new Map(); // fighter -> 上次瓦斯大爆炸時間
      this.surge = new Map();       // fighter -> 衝勁截止
      this.hsScale = 1;
      this.trailT = 0;
      this.stats = { explosions: 0, chained: 0 };
      this.installInstanceHooks();
    }
    setTanks(tanks) {
      this.tanks = tanks; this.tankOf.clear(); this.queue.length = 0;
      for (const t of tanks) { t.armed = true; for (const i of t.cells) this.tankOf.set(i, t); }
    }
    installInstanceHooks() {
      const g = this.g, U = this;
      // 打擊感強弱：applyHit 期間的頓幀乘上倍率
      wrap(g, 'hitstop', function (args) {
        if (config.enabled && config.rhythm.enabled && U.hsScale !== 1 && typeof args[0] === 'number') args[0] *= U.hsScale;
        return null;
      });
      // 推進瓦斯大爆炸冷卻：冷卻中不炸，把蓄能壓到門檻下（原本的衝刺撞人照常走）
      if (g.nitro) {
        wrap(g.nitro, 'triggerDashOverblast', function ([f]) {
          if (!config.enabled || !config.balance.enabled) return null;
          const last = U.overblastAt.get(f);
          if (last !== undefined && g.time - last < config.balance.nitroOverblastCdSec) {
            const rec = this.dashCharge && this.dashCharge.get(f);
            if (rec) rec.val = Math.min(rec.val, 0.5);
            return replace(null);
          }
          return null;
        }, function (res, [f]) { if (res) U.overblastAt.set(f, g.time); });
      }
    }
    // ---- 打擊（applyHit 前）：平衡倍率＋強弱分級 ----
    preHit(att, def, h) {
      if (!h || typeof h.dmg !== 'number') return h;
      let out = h;
      if (config.balance.enabled) {
        const T = config.balance.archetypes;
        const a = T[archOf(att)], d = T[archOf(def)];
        let m = (a ? a.out : 1) * (d ? d.in : 1);
        if (h.comboTag === 'NITRO OVERBLAST!') m *= config.balance.nitroOverblastDmg;
        if (m !== 1) out = Object.assign({}, h, { dmg: h.dmg * m });
      }
      if (config.rhythm.enabled) {
        const u = h.chargeU || 0, gr = h.grade || 0;
        const peak = u >= 0.95 || gr >= 4, high = u >= 0.5 || gr >= 3;
        const light = !h.isHeavy && !h.isSkill && gr <= 1 && u < 0.25;
        const RH = config.rhythm;
        this.hsScale = peak ? RH.peakHitstop : high ? RH.highHitstop : light ? RH.lightHitstop : 1;
        this._pendingHigh = (peak || high) ? att : null;
      }
      return out;
    }
    postHit(att, def, res) {
      this.hsScale = 1;
      if (res === 'hit' && this._pendingHigh && att) {
        this.surge.set(att, this.g.time + config.rhythm.surgeSec);
      }
      this._pendingHigh = null;
    }
    // 重擊後的追擊衝勁：衝刺更快
    onDodge(f) {
      if (!config.rhythm.enabled) return;
      const until = this.surge.get(f);
      if (until === undefined || this.g.time > until) return;
      f.vx *= config.rhythm.surgeDash; f.vy *= config.rhythm.surgeDash;
      this.surge.delete(f);
      const F = this.g.fx;
      if (F && F.ring) F.ring(f.x, f.y - 40, 6, 46, 0.16, (f.ch && f.ch.color) || '#ffffff', 3);
    }
    // ---- 拆樓：瓦斯桶被打爆 ----
    onCellDestroyed(c, r) {
      if (!config.destruction.enabled) return;
      const w = this.g.world, i = w.idx(c, r), t = this.tankOf.get(i);
      if (!t || !t.armed) return;
      t.armed = false;
      const cs = w.cell;
      const x = (t.c0 + t.w / 2) * cs, y = (t.r0 + t.h / 2) * cs;
      const chained = this.queue.length > 0 || (this.g.time - (this.lastBoomT ?? -9) < 0.5);
      this.queue.push({ t: this.g.time + (chained ? config.destruction.chainDelaySec : 0.03), x, y, grp: t, chained });
    }
    explode(e) {
      const g = this.g, D = config.destruction, w = g.world;
      this.lastBoomT = g.time;
      this.stats.explosions++; if (e.chained) this.stats.chained++;
      // 剩下的桶身一起炸掉
      for (const i of e.grp.cells) if (w.mat[i]) { const c = i % w.cols, r = (i / w.cols) | 0; w.destroyCell(c, r, { power: D.tankWallPower }); }
      if (w.damageCircle) w.damageCircle(e.x, e.y, D.tankRadius, D.tankWallPower, { dirX: 0, dirY: -0.4 });
      // 炸到的角色（環境爆炸：誰都會被炸，記給對手）
      for (const f of g.fighters || []) {
        if (!f || f.ko) continue;
        const dx = f.x - e.x, dy = (f.y - 44) - e.y, d = Math.hypot(dx, dy);
        if (d > D.tankRadius + 26) continue;
        const k = 1 - cl(d / (D.tankRadius + 26), 0, 1) * 0.5;
        const n = d || 1;
        g.applyHit(f.opp || f, f, {
          dmg: Math.round(D.tankDmg * k), kb: D.tankKb * k,
          dirX: (dx / n) * 0.8 || (Math.random() < 0.5 ? -0.8 : 0.8), dirY: Math.min(-0.45, dy / n),
          grade: 3, px: f.x, py: f.y - 44, chargeU: 0.7, destructMult: 3.5, isSkill: true,
          comboTag: '瓦斯爆破!',
        });
      }
      // 視覺：火球、衝擊環、火花、煙柱
      const F = g.fx;
      if (F) {
        if (F.ring) { F.ring(e.x, e.y, 10, D.tankRadius * 1.15, 0.3, '#f97316', 7); F.ring(e.x, e.y, 6, D.tankRadius * 0.7, 0.2, '#fef08a', 4); }
        if (F.burst) for (const s of [-1, 1]) F.burst('break', e.x, e.y, s, -0.4, '#fb923c', 120, 0.26);
        if (F.crack) F.crack(e.x, e.y, 110, '#f97316');
        if (F.text) F.text(e.x, e.y - 50, e.chained ? '連爆!!' : '爆!!', e.chained ? 50 : 46, '#fde68a', 0.45, { priority: 2, dx: 0, dy: -1 });
      }
      const P = g.particles, K = typeof PK !== 'undefined' ? PK : null;
      if (P && K) {
        for (let k = 0; k < 22; k++) {
          const a = R(0, Math.PI * 2), sp = R(260, 900);
          P.spawn(K.GLOW, e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp - 120, R(0.18, 0.42), R(3, 7), k % 3 ? '#fb923c' : '#fef08a');
        }
        for (let k = 0; k < 14; k++) P.spawn(K.SMOKE !== undefined ? K.SMOKE : K.DUST, e.x + R(-30, 30), e.y + R(-20, 10), R(-120, 120), R(-260, -80), R(0.9, 1.8), R(14, 26), k % 2 ? '#3f3a36' : '#57504a', { s2: 60 });
      }
      if (g.dustBurst) g.dustBurst(e.x, Math.min(e.y + 40, w.groundY), 14, 1.3);
      if (g.cam && g.cam.shakeTier) g.cam.shakeTier(3, 0, 1);
      if (g.hitstop) g.hitstop(0.06, -1);
      if (g.sfx) { try { g.sfx.wallBreak(1); g.sfx.rumble(0.9, 0.9); g.sfx.hit(4); } catch (_) { /* 沒聲音也照炸 */ } }
    }
    // ---- 煙塵 ----
    dustWave(x, y, power) {
      const P = this.g.particles, K = typeof PK !== 'undefined' ? PK : null;
      if (!P || !K || !config.dust.enabled) return;
      const n = Math.round(8 + power * 14);
      for (let k = 0; k < n; k++) {
        const s = k % 2 ? 1 : -1;
        P.spawn(K.DUST, x + s * R(10, 40), y - 4, s * R(260, 620) * (0.6 + power * 0.6), R(-60, -10), R(0.6, 1.2), 9, '#8c847c', { s2: 30 + power * 30 });
      }
    }
    trail(f) {
      const P = this.g.particles, K = typeof PK !== 'undefined' ? PK : null;
      if (!P || !K) return;
      P.spawn(K.DUST, f.x + R(-8, 8), f.y - R(20, 60), -f.vx * 0.05, -f.vy * 0.05 - 20, R(0.35, 0.7), 8, '#9a928a', { s2: 26 });
    }
    update(dt) {
      const g = this.g;
      // 連鎖爆炸佇列
      if (this.queue.length) {
        const due = this.queue.filter(e => g.time >= e.t);
        if (due.length) { this.queue = this.queue.filter(e => g.time < e.t); for (const e of due) this.explode(e); }
      }
      // 建築長回來 → 桶子整組都在了就重新上膛（可以再爆一次）
      if ((this.rearmT = (this.rearmT || 0) + dt) >= 0.5) {
        this.rearmT = 0;
        const m = g.world.mat;
        for (const t of this.tanks) if (!t.armed && t.cells.every(i => m[i])) t.armed = true;
      }
      // 高速飛行拖煙（每 2 幀一顆，控制粒子量）
      if (config.dust.enabled && (this.trailT += dt) >= 1 / 30) {
        this.trailT = 0;
        for (const f of g.fighters || []) {
          if (f && f.launched && Math.hypot(f.vx || 0, f.vy || 0) >= config.dust.trailSpeed) this.trail(f);
        }
      }
    }
  }

  function ensure(g) {
    if (!g || !config.enabled) return null;
    if (!g.odFeel || g.odFeel.g !== g) g.odFeel = new Feel(g);
    return g.odFeel;
  }

  let installed = false;
  function install(g) {
    if (!installed) {
      installed = true;
      const W = typeof World !== 'undefined' ? World : null;
      const G = typeof Game !== 'undefined' ? Game : null;
      const F = typeof Fighter !== 'undefined' ? Fighter : null;
      const RD = typeof Renderer !== 'undefined' ? Renderer : null;
      if (W && W.prototype) {
        wrap(W.prototype, 'generate', null, function () {
          if (!config.enabled || !config.destruction.enabled) return;
          const tanks = decorateWorld(this);
          const U = ensure(this.g);
          if (U) U.setTanks(tanks); else this._odPendingTanks = tanks;
        });
      }
      if (G && G.prototype) {
        wrap(G.prototype, 'startMatch', null, function () {
          const U = ensure(this);
          if (U && this.world && this.world._odPendingTanks) { U.setTanks(this.world._odPendingTanks); this.world._odPendingTanks = null; }
          if (U) { U.overblastAt.clear(); U.surge.clear(); U.queue.length = 0; }
        });
        wrap(G.prototype, 'applyHit', function (args) {
          const U = config.enabled && ensure(this);
          if (U) { try { args[2] = U.preHit(args[0], args[1], args[2]); } catch (_) { /* 照原本 */ } }
          return null;
        }, function (res, [att, def]) {
          const U = config.enabled && this.odFeel;
          if (U) U.postHit(att, def, res);
        });
        wrap(G.prototype, 'onCellDestroyed', null, function (res, [c, r]) {
          const U = config.enabled && this.odFeel;
          if (U) { try { U.onCellDestroyed(c, r); } catch (_) { /* 純加成 */ } }
        });
        wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
          const U = config.enabled && this.odFeel;
          if (U) U.update(dt);
        });
        wrap(G.prototype, 'groundSmashFX', null, function (res, [f, sp]) {
          const U = config.enabled && this.odFeel;
          if (U && f && sp >= config.dust.waveSpeed) U.dustWave(f.x, this.world.groundY, cl((sp - config.dust.waveSpeed) / 1400, 0, 1));
        });
        wrap(G.prototype, 'onCollapse', null, function (res, [b]) {
          const U = config.enabled && this.odFeel;
          if (U && b) { const cs = this.world.cell; U.dustWave((b.c0 + b.c1 + 1) / 2 * cs, this.world.groundY, 1); }
        });
        wrap(G.prototype, 'wallCrashFX', null, function (res, [f, x, y, sp]) {
          const U = config.enabled && this.odFeel;
          const P = this.particles, K = typeof PK !== 'undefined' ? PK : null;
          if (U && config.dust.enabled && P && K && sp >= 1300) {
            for (let k = 0; k < 8; k++) P.spawn(K.DUST, x + R(-16, 16), y + R(-10, 10), R(-90, 90), R(-240, -90), R(0.7, 1.3), 10, '#8c847c', { s2: 40 });
          }
        });
      }
      if (F && F.prototype) {
        wrap(F.prototype, 'doDodge', null, function () {
          const U = config.enabled && this.g && this.g.odFeel;
          if (U) U.onDodge(this);
        });
      }
      if (RD && RD.prototype) {
        // 瓦斯桶外觀：紅色桶身＋黃黑警示條＋閃燈（畫在建築格子上面）
        wrap(RD.prototype, 'drawWorld', null, function (res, [ctx]) {
          const U = config.enabled && this.g && this.g.odFeel;
          if (!U || !U.tanks.length || !ctx) return;
          const w = this.g.world, cs = w.cell, T = this.g.time;
          for (const t of U.tanks) {
            let alive = 0;
            for (const i of t.cells) if (w.mat[i]) alive++;
            if (!alive) continue;
            for (const i of t.cells) {
              if (!w.mat[i]) continue;
              const x = (i % w.cols) * cs, y = ((i / w.cols) | 0) * cs;
              ctx.fillStyle = '#b91c1c'; ctx.fillRect(x, y, cs, cs);
              ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x + 2, y, 3, cs);
            }
            const x0 = t.c0 * cs, y0 = t.r0 * cs;
            ctx.fillStyle = '#facc15'; ctx.fillRect(x0, y0 + t.h * cs * 0.45, t.w * cs, 4);
            ctx.fillStyle = '#111827';
            for (let k = 0; k < t.w * 2; k++) if (k % 2) ctx.fillRect(x0 + k * cs / 2, y0 + t.h * cs * 0.45, cs / 2, 4);
            if (((T * 2.2) | 0) % 2) { ctx.fillStyle = '#fef08a'; ctx.fillRect(x0 + t.w * cs / 2 - 2, y0 - 4, 4, 4); }
          }
        });
      }
    }
    if (g) ensure(g);
    return true;
  }

  const api = { version: '4.5.0', config, install, decorateWorld, Feel, get installed() { return installed; } };
  root.OverdriveFeel = api;
  install(root.BTL2 || null);
})(typeof window !== 'undefined' ? window : globalThis);
