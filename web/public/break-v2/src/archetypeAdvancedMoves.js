'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 進階動作包（Zero-Conflict 外掛模組）
//   鎖魂 ANCHOR「抓人摔樓」× 裂隙 WORMHOLE「傳送門神操」× 通用牆反追擊
//
// ‧ 不改任何核心檔：載入後在執行期替既有方法包一層（原方法照跑）。
// ‧ 不加新按鍵、不畫 UI 條：全部走方向鍵＋J／K(術)／L・Shift／E 的時機與取消。
// ‧ 最後 30 秒 OVERDRIVE FLOW：連環拍擊免查克拉、斷頭台可雙擊閉合。
// ‧ 視覺接口不變：擴充 OverdriveSkillUpgrades.getArchetypeVisualState 的 skillVariant 代號。
// ‧ 關閉：OverdriveAdvancedMoves.config.enabled = false，或網址加 ?advmoves=0
// =====================================================================
(function (root) {
  if (root.OverdriveAdvancedMoves) return;

  const config = {
    enabled: true,
    anchor: {
      seekWindowSec: 0.45,      // 鉤中後多久內「方向＋K／E」觸發尋樓重摔
      seekRangePx: 420,         // 掃描建築距離
      pingRangePx: 900,         // 連環拍擊找下一棟的距離
      slamSpeed: 1850,          // 甩摔初速
      slamSpeedStep: 0.15,      // 每多拍一棟 +15%
      swingSec: 0.10,           // 凌空甩舉弧線時間
      embedFrames: 5,           // 撞牆卡肉幀
      pingWindowSec: 0.75,      // 撞牆後反向＋術的黃金時機（製作人要求 0.35 → 0.5 → 0.75）
      pingCost: 5,              // 連環拍擊額外查克拉（覺醒免費；製作人要求 15 → 8 → 5）
      pingMax: 3,               // 最多連摔 3 棟
      slamTimeoutSec: 1.2,      // 一直沒撞到牆就放鏈
      grindSpeed: 1500,         // 刷牆下刮速度
      grindTickSec: 0.07,
      grindMinHeight: 170,      // 離地多高才算「高空刷牆」
      grindWallPx: 110,         // 身旁多近算「緊貼外牆」
    },
    wormhole: {
      redirectMinVy: 520,       // 垂直落體多快才能改道
      redirectMaxSpeed: 2500,
      punchReachPx: 70,         // 拳頭離門多近算「對著門揮」
      punchHitRadius: 86,       // 出口門打擊範圍
      snapRangePx: 140,         // 貼牆開門距離
      portalCdSec: 0.18,        // 單門冷卻防鬼畜
      guillotineDmg: 120,
      guillotineSpanSec: 0.18,  // 穿門後多久內還算「卡在門裡」
      flowDoubleTapSec: 0.3,
    },
    chase: { windowSec: 0.25, boost: 1.2 },
    substepSpeed: 1500,
  };
  try {
    if (typeof location !== 'undefined' && /[?&]advmoves=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 非瀏覽器 */ }

  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sg = v => (v < 0 ? -1 : 1);
  const same = (a, b) => !!a && !!b && (a === b || (a.team !== undefined && a.team === b.team));
  const archOf = f => (f && ((f.ch && f.ch.archetype) || f.archetype)) || '';
  const on = (f, A) => config.enabled && archOf(f) === A;
  const foes = (g, f) => (g.fighters || []).filter(o => o && o !== f && !o.ko && !same(o, f));

  function wrap(obj, name, pre, post) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__advMoves) return false;
    const w = function (...args) {
      let c;
      if (pre) {
        const r = pre.call(this, args);
        if (r && r.__replace) return r.value;
        c = r && r.__ctx;
      }
      const res = orig.apply(this, args);
      if (post) post.call(this, res, args, c);
      return res;
    };
    w.__advMoves = true;
    w.__advOriginal = orig;
    obj[name] = w;
    return true;
  }
  const replace = value => ({ __replace: true, value });
  const keep = c => ({ __ctx: c });

  // =====================================================================
  // 建築查詢（給 Antigravity 的串接點也用這組）
  // =====================================================================
  // 沿水平方向 dir 掃描最近一面建築牆（排除單向樓板、地面列）。回傳牆面座標與格子資訊。
  function findNearestBuildingInDir(g, x, y, dir, range = 420) {
    const w = g && g.world;
    if (!w || !dir) return null;
    const step = (w.cell || 16) * 0.5;
    for (let d = 16; d <= range; d += step) {
      const px = x + dir * d;
      if (px < 8 || px > w.W - 8) break;
      for (const yy of [y - 20, y - 46, y - 72]) {
        const c = Math.floor(px / w.cell), r = Math.floor(yy / w.cell);
        if (!w.inside(c, r) || r >= w.groundRow) continue;
        const i = r * w.cols + c;
        if (!w.mat[i] || w.oneWay[i] === 1) continue;
        const maxHp = (w.maxHp && w.maxHp[i]) || 1;
        const faceX = dir > 0 ? c * w.cell : (c + 1) * w.cell;
        return { x: faceX, y: (r + 0.5) * w.cell, c, r, idx: i, dir, dist: Math.abs(faceX - x), cracked: (w.hp ? w.hp[i] / maxHp : 1) <= 0.75 };
      }
    }
    return null;
  }
  // 兩側都掃，取近的
  function findNearestBuilding(g, x, y, range = 420) {
    const a = findNearestBuildingInDir(g, x, y, 1, range), b = findNearestBuildingInDir(g, x, y, -1, range);
    return !a ? b : !b ? a : (a.dist <= b.dist ? a : b);
  }
  const cellAlive = (g, B) => !!(B && g.world && g.world.mat[B.idx]);

  // =====================================================================
  // 原生 Web Audio 音效
  // =====================================================================
  function audio(g) {
    const s = g && g.sfx;
    if (!s || !s.ctx || s.ctx.state !== 'running' || s.mute) return null;
    return { ac: s.ctx, out: s.out || s.ctx.destination, nb: s.nb };
  }
  function noise(A, t, dur, type, f0, f1, gain, q = 1) {
    if (!A.nb) return;
    const src = A.ac.createBufferSource(); src.buffer = A.nb;
    const fl = A.ac.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = A.ac.createGain();
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(gain, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(gn).connect(A.out); src.start(t, Math.random() * 0.8); src.stop(t + dur + 0.02);
  }
  function tone(A, t, dur, type, f0, f1, gain) {
    const o = A.ac.createOscillator(), gn = A.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(gain, t + 0.004); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(A.out); o.start(t); o.stop(t + dur + 0.02);
  }
  // 鎖魂摔樓：低頻混凝土悶爆＋金屬鏈條緊繃顫音；第 2、3 下音壓逐次升級
  function playAnchorBuildingSlam(g, comboCount = 1) {
    const A = audio(g); if (!A) return;
    const n = cl(comboCount, 1, 3), k = 1 + (n - 1) * 0.28, t = A.ac.currentTime;
    tone(A, t, 0.42 + n * 0.08, 'sine', 92 - n * 8, 26, 0.5 * k);
    noise(A, t, 0.34 + n * 0.06, 'lowpass', 620, 60, 0.36 * k);
    for (let i = 0; i < 4 + n; i++) tone(A, t + 0.01 + i * 0.022, 0.05, 'triangle', 1500 + i * 90 + n * 120, 1100, 0.045 * k);
    if (n >= 3) noise(A, t + 0.05, 0.6, 'bandpass', 900, 120, 0.22, 0.8);
  }
  // 裂隙偷拳：空間裂開啪聲接拳風音爆
  function playPortalPunch(g) {
    const A = audio(g); if (!A) return;
    const t = A.ac.currentTime;
    noise(A, t, 0.05, 'highpass', 5200, 3000, 0.3, 0.7);
    tone(A, t + 0.012, 0.09, 'square', 1900, 600, 0.05);
    noise(A, t + 0.03, 0.2, 'bandpass', 2400, 300, 0.26, 1.1);
    tone(A, t + 0.03, 0.22, 'sine', 140, 40, 0.34);
  }
  // 空間斷頭台：高頻玻璃急促收縮切斷音
  function playPortalGuillotine(g) {
    const A = audio(g); if (!A) return;
    const t = A.ac.currentTime;
    for (const [f0, a, d] of [[3200, 0.12, 0.28], [4680, 0.08, 0.22], [6900, 0.05, 0.16]]) tone(A, t, d, 'sine', f0, f0 * 2.1, a);
    noise(A, t, 0.12, 'highpass', 7000, 9000, 0.22, 0.6);
    noise(A, t + 0.1, 0.06, 'highpass', 4000, 2000, 0.3, 0.6);
    tone(A, t + 0.1, 0.3, 'sine', 110, 34, 0.4);
  }

  // =====================================================================
  class AdvancedMoves {
    constructor(g) {
      this.g = g;
      this.reset();
      this.installInstanceHooks();
    }
    reset() {
      this.slams = new Map();    // anchor fighter → 甩摔中的狀態
      this.grinds = new Map();   // anchor fighter → 刷牆狀態
      this.vis = new Map();      // fighter → { variant, t, dur, phase }
      this.portalTp = new Map(); // fighter → { t, portal } 最近一次穿門
      this.lastTap = new Map();  // WORMHOLE 覺醒雙擊
      this.prevBtn = new WeakMap();
    }
    isFlow() {
      const U = root.OverdriveSkillUpgrades;
      if (U && U.isOverdriveFlow) { try { return !!U.isOverdriveFlow(this.g); } catch (_) { /* 落到下面 */ } }
      const g = this.g;
      if (g.mode !== 'fight') return false;
      const dur = Math.max(30, (g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120);
      return (g.matchElapsed || 0) >= dur - 30;
    }
    mark(f, variant, dur = 0.3) { this.vis.set(f, { variant, t: 0, dur: Math.max(0.05, dur), burst: this.isFlow() }); }
    fx() { return this.g.fx; }
    ring(x, y, r, col, life = 0.22, w = 4) { const F = this.g.fx; if (F && F.ring) F.ring(x, y, 8, r, life, col, w); }
    text(x, y, s, col, dx = 0) { const F = this.g.fx; if (F && F.text) F.text(x, y, s, 44, col, 0.42, { priority: 2, dx, dy: -0.3 }); }

    installInstanceHooks() {
      const g = this.g, U = this;
      if (g.anchor) {
        wrap(g.anchor, 'fire', function ([f, u, dirX, dirY]) {
          if (!on(f, 'ANCHOR')) return null;
          try { const r = U.anchorFire(f, u || 0, dirX || 0, dirY || 0); if (r) return replace(r); } catch (_) { /* 照原本 */ }
          return null;
        });
      }
      if (g.wormhole) {
        wrap(g.wormhole, 'cast', function ([f, u, dirX, dirY]) {
          if (!on(f, 'WORMHOLE')) return null;
          try { const r = U.wormholeCast(f, u || 0, dirX || 0, dirY || 0); if (r) return replace(r); } catch (_) { /* 照原本 */ }
          return null;
        });
        wrap(g.wormhole, 'openPortal', null, function (res, [f]) {
          if (res && res.portal && on(f, 'WORMHOLE')) { try { U.wallSnap(f, res.portal); } catch (_) { /* 純加成 */ } }
        });
        wrap(g.wormhole, '_teleportEntity', null, function (res, [ent, pIn, pOut, isFighter]) {
          if (isFighter && ent) U.portalTp.set(ent, { t: g.time, pIn, pOut });
          // 出口是貼牆門：沿牆面法線從牆裡高速噴出（不會反方向鑽進那棟樓）
          if (config.enabled && ent && pOut && pOut.wallSnap) {
            const n = pOut.wallSnap.normalX, sp = Math.max(Math.hypot(ent.vx || 0, ent.vy || 0), isFighter ? 900 : 600);
            ent.x = pOut.wallSnap.faceX + n * (isFighter ? (ent.w || 28) / 2 + 8 : 14);
            ent.vx = n * sp; ent.vy = Math.min(ent.vy || 0, 0) * 0.3;
          }
        });
        // 0.18s 單門冷卻防鬼畜
        wrap(g.wormhole, '_canTeleport', function ([ent, portal]) {
          if (!config.enabled || !portal || !portal.cdMap) return null;
          const last = portal.cdMap.get(ent);
          if (last !== undefined && g.time - last < config.wormhole.portalCdSec) return replace(false);
          return null;
        });
      }
    }

    // =================================================================
    // ⛓️ 鎖魂
    // =================================================================
    anchorFire(f, u, dirX, dirY) {
      const g = this.g, A = g.anchor, C = config.anchor;
      const ch = A.chains.get(f);
      if (!ch) return null;
      // 連環拍擊：鏈還繃著、剛撞牆的黃金時機、反向＋術
      const S = this.slams.get(f);
      if (ch.state === 'advTether' && S) {
        if (S.phase === 'fly' && S.wallT !== null && g.time - S.wallT <= C.pingWindowSec && dirX && dirX === -S.dir && S.n < C.pingMax) {
          if (!this.isFlow() && f.spendChakra && !f.spendChakra(C.pingCost)) return { kind: 'noChakra', cost: C.pingCost };
          return this.startSlam(f, S.o, -S.dir, S.n + 1, ch);
        }
        return { kind: 'anchorTetherBusy' };
      }
      if (ch.state !== 'hookEnemy' || !ch.target || ch.target.ko) return null;
      const AC = A.cfg(), age = (AC.whipDurationSec || 1.1) - (ch.windowT || 0);
      if (age > C.seekWindowSec || (!dirX && !dirY)) return null;
      return this.anchorSeek(f, ch, dirX, dirY);
    }

    // 方向＋K／E：智慧尋樓重摔、下＋術貼牆＝刷牆拖拽
    anchorSeek(f, ch, dirX, dirY) {
      const g = this.g, C = config.anchor, o = ch.target, w = g.world;
      if (dirY > 0 && !dirX) {
        const high = (w.groundY - o.y) >= C.grindMinHeight || (!f.onGround && (w.groundY - f.y) >= C.grindMinHeight);
        const wall = findNearestBuilding(g, o.x, o.y, C.grindWallPx);
        if (high && wall) return this.startGrind(f, o, wall, ch);
        return null;   // 平地下＋術：原本的重力拽落
      }
      let B = null, dir = dirX;
      if (dirX) B = findNearestBuildingInDir(g, o.x, o.y, dirX, C.seekRangePx) || findNearestBuildingInDir(g, f.x, f.y, dirX, C.seekRangePx);
      else { B = findNearestBuilding(g, o.x, o.y, C.seekRangePx); dir = B ? B.dir : (f.facing || 1); }
      if (!B) return this.pileDriver(f, o, ch);
      return this.startSlam(f, o, dir, 1, ch, B);
    }

    startSlam(f, o, dir, n, ch, B = null) {
      const g = this.g, C = config.anchor;
      const target = B || findNearestBuildingInDir(g, o.x, o.y, dir, C.pingRangePx);
      // 鏈子不收：換成「繃緊拴住」狀態（核心 anchor.update 不認得 → 不會動它，render 照畫）
      const tether = { owner: f, state: 'advTether', x: o.x, y: o.y - 44, prevX: o.x, prevY: o.y - 44, ux: dir, uy: 0, dist: 0, maxRange: 9999, t: 0, target: o, targetKind: 'fighter', hitSet: new Set(), tense: true };
      g.anchor.chains.set(f, tether);
      // 起點：被拎起來的位置；終點：越過鎖魂頭頂，朝牆那側甩出
      const sx = o.x, sy = o.y;
      const fPhys = (typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune).physics;
      const ex = cl(f.x - dir * 10, 60, g.world.W - 60), ey = Math.max(fPhys.ceilY + 90, f.y - 100);
      const S = { f, o, dir, n, target, phase: 'swing', t: 0, sx, sy, ex, ey, wallT: null, launchT: 0, pierce: n >= C.pingMax };
      this.slams.set(f, S);
      o.vx = 0; o.vy = 0; o.hitstun = Math.max(o.hitstun || 0, 0.6);
      if (o.setState) o.setState('hitstun');
      f.facing = dir;
      this.mark(f, n >= 2 ? 'anchor_pingpong_slam' : 'anchor_wall_slam', C.swingSec + 0.4);
      if (g.anchor.sfxChainLatch) g.anchor.sfxChainLatch(1.05 + n * 0.1);
      if (g.sfx && g.sfx.whoosh) g.sfx.whoosh(0.9);
      return { kind: n >= 2 ? 'anchorPingPongSlam' : 'anchorWallSlam', n, target };
    }

    launchSlam(S) {
      const g = this.g, C = config.anchor, f = S.f, o = S.o;
      const sp = C.slamSpeed * (1 + C.slamSpeedStep * (S.n - 1));
      // 甩到頭頂後重新瞄準：同高度正前方有牆就水平直砸；沒有才斜砸向原本找到的那面牆
      const level = findNearestBuildingInDir(g, o.x, o.y, S.dir, C.pingRangePx);
      if (level) S.target = level;
      const tx = S.target ? S.target.x : o.x + S.dir * 600, ty = level ? o.y - 44 : S.target ? S.target.y : o.y - 44;
      let ux = tx - o.x, uy = ty - (o.y - 44) - 18;          // 微微上抬抵銷重力
      const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
      if (Math.abs(ux) < 0.55) { ux = S.dir * 0.85; uy = sg(uy) * 0.53; }
      const destruct = 6 + S.n * 1.5;
      g.applyHit(f, o, {
        dmg: 52 + S.n * 14, kb: sp, dirX: ux, dirY: uy, grade: 3, px: o.x, py: o.y - 44, chargeU: 0.9,
        isSkill: true, isThrow: true, destructMult: destruct, evaporateGrey: true, buildingPierce: S.pierce,
        comboTag: S.n >= 2 ? `PING-PONG SLAM x${S.n}!` : 'BUILDING SLAM!',
      });
      o.vx = ux * sp; o.vy = uy * sp;
      o.kbDestructMult = Math.max(o.kbDestructMult || 1, destruct);
      o._advSubstep = sp >= config.substepSpeed;      // 核心 collide 本身就是掃掠子步進（每步 ≤6px）
      S.phase = 'fly'; S.launchT = g.time;
      this.text(o.x, o.y - 80, S.n >= 3 ? '處刑!!' : S.n === 2 ? '再摔!!' : '摔樓!!', '#f97316', S.dir);
      this.ring(o.x, o.y - 44, 90 + S.n * 20, '#f97316', 0.24, 5);
    }

    // 沒有樓可摔：垂直過肩砸地重摔
    pileDriver(f, o, ch) {
      const g = this.g, w = g.world, fc = f.facing || 1;
      g.anchor.chains.delete(f);
      const x = cl(f.x + fc * 36, 60, w.W - 60);
      const y = w.surfaceY ? w.surfaceY(x, f.y - 120) : w.groundY;
      o.x = x; o.y = y - 2;
      if (w.damageCircle) w.damageCircle(x, y + 6, 70, 420, { dirX: 0, dirY: 1 });
      if (g.fx && g.fx.crack) g.fx.crack(x, y, 150, '#f97316');
      if (g.dustBurst) g.dustBurst(x, y, 16, 1.1);
      g.applyHit(f, o, {
        dmg: 66, kb: 1350, dirX: fc * 0.12, dirY: -1, grade: 3, px: x, py: y - 30, chargeU: 0.85,
        isSkill: true, isThrow: true, destructMult: 4, comboTag: 'PILE DRIVER!',
      });
      g.hitstop(config.anchor.embedFrames / 60, o.idx);
      playAnchorBuildingSlam(g, 1);
      this.text(x, y - 90, '砸!!', '#f97316');
      this.mark(f, 'anchor_floor_piledriver', 0.4);
      return { kind: 'anchorPileDriver' };
    }

    // 下＋術：按在外牆上一路刮到地面
    startGrind(f, o, wall, ch) {
      const g = this.g;
      const tether = { owner: f, state: 'advTether', x: o.x, y: o.y - 44, prevX: o.x, prevY: o.y - 44, ux: 0, uy: 1, dist: 0, maxRange: 9999, t: 0, target: o, targetKind: 'fighter', hitSet: new Set(), tense: true };
      g.anchor.chains.set(f, tether);
      const side = wall.dir;     // 牆在敵人的哪一側
      this.grinds.set(f, { f, o, side, faceX: wall.x, t: 0, tick: 0, hits: 0 });
      o.vx = 0; o.vy = 0; o.hitstun = Math.max(o.hitstun || 0, 0.6);
      if (o.setState) o.setState('hitstun');
      this.mark(f, 'anchor_wall_grind', 0.6);
      if (g.anchor.sfxChainLatch) g.anchor.sfxChainLatch(0.85);
      return { kind: 'anchorWallGrind' };
    }

    stepAnchor(dt) {
      const g = this.g, C = config.anchor, w = g.world;
      for (const [f, S] of [...this.slams]) {
        const o = S.o, tether = g.anchor && g.anchor.chains.get(f);
        const end = () => { this.slams.delete(f); if (tether && tether.state === 'advTether') g.anchor.chains.delete(f); };
        if (!o || o.ko || f.ko || !tether || tether.state !== 'advTether') { end(); continue; }
        S.t += dt;
        tether.x = o.x; tether.y = o.y - 44;
        if (S.phase === 'swing') {
          // 凌空大弧線：從原位越過鎖魂頭頂甩過去
          const k = cl(S.t / C.swingSec, 0, 1), e = k * k * (3 - 2 * k);
          o.x = S.sx + (S.ex - S.sx) * e;
          o.y = S.sy + (S.ey - S.sy) * e - Math.sin(e * Math.PI) * 90;
          o.vx = 0; o.vy = 0;
          if (k >= 1) this.launchSlam(S);
          continue;
        }
        // 防呆：目標樓在半路先倒了 → 維持高速水平飛出、解除鎖鏈
        if (S.wallT === null && S.target && !cellAlive(g, S.target)) {
          o.vy = Math.min(0, o.vy) * 0.2;
          if (Math.abs(o.vx) < 600) o.vx = S.dir * C.slamSpeed * 0.8;
          end(); continue;
        }
        if (S.wallT === null && g.time - S.launchT > C.slamTimeoutSec) { end(); continue; }
        if (S.wallT !== null && g.time - S.wallT > C.pingWindowSec) { end(); continue; }
      }
      for (const [f, G] of [...this.grinds]) {
        const o = G.o, tether = g.anchor && g.anchor.chains.get(f);
        const end = () => { this.grinds.delete(f); if (tether && tether.state === 'advTether') g.anchor.chains.delete(f); };
        if (!o || o.ko || f.ko || !tether || tether.state !== 'advTether') { end(); continue; }
        G.t += dt; G.tick -= dt;
        o.x = G.faceX - G.side * (o.w ? o.w / 2 + 2 : 16);
        o.y += C.grindSpeed * dt; o.vx = 0; o.vy = 0;
        o.hitstun = Math.max(o.hitstun || 0, 0.3);
        tether.x = o.x; tether.y = o.y - 44;
        const floor = w.surfaceY ? w.surfaceY(o.x, o.y - 60) : w.groundY;
        if (G.tick <= 0) {
          G.tick = C.grindTickSec; G.hits++;
          if (w.damageCircle) w.damageCircle(G.faceX + G.side * 8, o.y - 44, 34, 240, { dirX: G.side, dirY: 0.3 });
          if (g.particles && typeof PK !== 'undefined') for (let i = 0; i < 5; i++) g.particles.spawn(PK.SPARK, G.faceX, o.y - 30 - Math.random() * 30, -G.side * (120 + Math.random() * 260), -80 - Math.random() * 200, 0.3, 3, '#ffd27a', 0.3);
          g.applyHit(f, o, { dmg: 5, kb: 1, dirX: 0, dirY: 1, grade: 1, px: G.faceX, py: o.y - 44, chargeU: 0.2, isSkill: true, comboTag: 'WALL GRIND!' });
          o.vx = 0; o.vy = 0;
        }
        if (o.y >= floor - 1 || G.t > 1.4) {
          o.y = Math.min(o.y, floor);
          if (w.damageCircle) w.damageCircle(o.x, floor + 6, 64, 420, { dirX: 0, dirY: 1 });
          if (g.fx && g.fx.crack) g.fx.crack(o.x, floor, 130, '#f97316');
          g.applyHit(f, o, { dmg: 42, kb: 1250, dirX: -G.side * 0.25, dirY: -1, grade: 3, px: o.x, py: floor - 30, chargeU: 0.8, isSkill: true, isThrow: true, destructMult: 4, comboTag: 'GRIND SLAM!' });
          g.hitstop(config.anchor.embedFrames / 60, o.idx);
          playAnchorBuildingSlam(g, 2);
          end();
        }
      }
    }

    // =================================================================
    // 🌀 裂隙
    // =================================================================
    pair(f) { const W = this.g.wormhole; return W ? W.portals.filter(p => p.owner === f) : []; }

    wormholeCast(f, u, dirX, dirY) {
      const g = this.g, W = g.wormhole, CW = W.cfg(f), C = config.wormhole;
      const mine = this.pair(f);
      const hold = f.skillHoldT || 0;
      const flow = this.isFlow();
      // 4. 空間斷頭台：敵人卡在門的切面時長按術（覺醒：雙擊）
      if (mine.length >= 2) {
        const victim = foes(g, f).find(o => this.inPortal(o, mine));
        const last = this.lastTap.get(f);
        this.lastTap.set(f, g.time);
        const dbl = flow && last !== undefined && g.time - last <= C.flowDoubleTapSec;
        if (victim && (hold >= CW.wormholeCollapseHoldSec || dbl)) return this.guillotine(f, victim, mine);
        // 1. 90° 改道砲：敵人在雙門間垂直高速落體，前／後＋術
        if (dirX && !dirY) {
          const fall = foes(g, f).find(o => this.inFreefall(o, mine));
          if (fall) return this.redirect(f, fall, dirX, mine);
        }
      }
      return null;
    }

    inPortal(o, mine) {
      const g = this.g, C = config.wormhole;
      for (const p of mine) if (Math.hypot(o.x - p.x, (o.y - 44) - p.y) <= (p.r || 44) + 14) return true;
      const tp = this.portalTp.get(o);
      return !!(tp && g.time - tp.t <= C.guillotineSpanSec && mine.includes(tp.pOut));
    }
    inFreefall(o, mine) {
      const g = this.g, C = config.wormhole;
      if (!o.launched || o.vy < C.redirectMinVy || Math.abs(o.vx) > o.vy * 0.6) return false;
      const tp = this.portalTp.get(o);
      if (tp && g.time - tp.t <= 1.2 && mine.includes(tp.pOut)) return true;
      // 正落在兩扇門的垂直走廊裡
      const [a, b] = mine;
      return Math.abs(a.x - b.x) < 140 && Math.abs(o.x - (a.x + b.x) / 2) < 120;
    }

    redirect(f, o, dir, mine) {
      const g = this.g, W = g.wormhole, C = config.wormhole;
      const sp = cl(Math.max(Math.abs(o.vy), Math.hypot(o.vx, o.vy)), 900, C.redirectMaxSpeed);
      const fPhys = (typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune).physics;
      // 把敵人正要掉進去的那扇（下方那扇）換成水平出口門，立在敵人身旁
      const below = mine.slice().sort((a, b) => b.y - a.y)[0];
      below.x = cl(o.x + dir * 20, 64, g.world.W - 64);
      below.y = cl(o.y - 44, fPhys.ceilY + 48, g.world.groundY - 30);
      below.exitDir = dir;
      g.applyHit(f, o, {
        dmg: 46, kb: sp, dirX: dir, dirY: -0.04, grade: 3, px: o.x, py: o.y - 44, chargeU: 0.85,
        isSkill: true, destructMult: 6.5, evaporateGrey: true, comboTag: 'SONIC REDIRECT!',
      });
      o.x = cl(below.x + dir * 30, 48, g.world.W - 48);
      o.vx = dir * sp; o.vy = -40;
      o.kbDestructMult = Math.max(o.kbDestructMult || 1, 6.5);
      o._advSubstep = sp >= config.substepSpeed;
      if (W.flashes) W.flashes.push({ x: below.x, y: below.y, r: 10, maxR: 110, t: 0, max: 0.26, col: below.slot === 'blue' ? '#38bdf8' : '#fb923c' });
      g.impactVfx?.onElement('rift', below.x, below.y, dir, 0, 1);
      if (W.sfxWarp) W.sfxWarp();
      this.text(o.x, o.y - 80, '改道!!', '#38bdf8', dir);
      this.mark(f, 'wormhole_90deg_redirect', 0.4);
      f.skillCd = Math.max(f.skillCd || 0, W.cfg(f).cooldownSec || 0.14);
      return { kind: 'wormholeRedirect', speed: sp };
    }

    guillotine(f, o, mine) {
      const g = this.g, W = g.wormhole, C = config.wormhole;
      const p = mine.slice().sort((a, b) => Math.hypot(o.x - a.x, o.y - 44 - a.y) - Math.hypot(o.x - b.x, o.y - 44 - b.y))[0];
      for (const q of mine.slice(0, 2)) { const i = W.portals.indexOf(q); if (i >= 0) W.portals.splice(i, 1); this.ring(q.x, q.y, 120, q.slot === 'blue' ? '#38bdf8' : '#fb923c', 0.2, 5); }
      const dir = sg(o.x - p.x || f.facing);
      g.applyHit(f, o, {
        dmg: C.guillotineDmg, kb: 1650, dirX: dir * 0.85, dirY: -0.5, grade: 4, px: p.x, py: p.y, chargeU: 1,
        isSkill: true, buildingPierce: true, evaporateGrey: true, destructMult: 5, comboTag: 'PORTAL GUILLOTINE!',
      });
      g.hitstop(0.09, o.idx);
      if (g.fx && g.fx.flashScreen) g.fx.flashScreen(0.1, '#e0f2fe');
      if (W.flashes) W.flashes.push({ x: p.x, y: p.y, r: 140, maxR: 6, t: 0, max: 0.2, col: '#ffffff' });
      g.impactVfx?.onElement('rift', p.x, p.y, dir, 0, 1.5);
      playPortalGuillotine(g);
      this.text(p.x, p.y - 70, '斷!!', '#e0f2fe', dir);
      this.mark(f, 'wormhole_guillotine', 0.4);
      return { kind: 'wormholeGuillotine' };
    }

    // 3. 靠近建築側面 140px 內開門 → 吸附貼平牆面（法線朝外）
    wallSnap(f, p) {
      const g = this.g, C = config.wormhole;
      const B = findNearestBuilding(g, f.x, f.y, C.snapRangePx);
      if (!B) return;
      const fPhys = (typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune).physics;
      const nx = -B.dir;                                // 法線：朝外（朝鎖定者這側）
      p.x = B.x + nx * (p.r || 44) * 0.35;
      p.y = cl(f.y - 54, fPhys.ceilY + 48, g.world.groundY - 30);
      p.wallSnap = { normalX: nx, faceX: B.x };
      this.ring(p.x, p.y, 70, p.slot === 'blue' ? '#38bdf8' : '#fb923c', 0.2, 3);
      this.mark(f, 'wormhole_wall_snap', 0.3);
    }

    // 被轟向貼牆門：不撞牆，直接穿牆傳送
    wallSnapPass(ent) {
      const g = this.g, W = g.wormhole;
      if (!W || !ent.launched) return false;
      for (const owner of g.fighters) {
        const mine = this.pair(owner);
        if (mine.length < 2) continue;
        for (const p of mine) {
          if (!p.wallSnap) continue;
          const into = sg(ent.vx) === -p.wallSnap.normalX;
          if (!into || Math.abs(ent.x - p.wallSnap.faceX) > 60 || Math.abs((ent.y - 44) - p.y) > (p.r || 44) + 16) continue;
          if (!W._canTeleport(ent, p)) continue;
          W._teleportEntity(ent, p, mine.find(q => q !== p), true);
          return true;
        }
      }
      return false;
    }

    // 2. 跨門隔空偷拳：J3／蓄力重擊對著門打 → 從另一扇門出口爆發
    portalPunch(f, m) {
      const g = this.g, C = config.wormhole, d = m.d;
      if (!(d.id === 'jab3' || d.charge)) return;
      const mine = this.pair(f);
      if (mine.length < 2) return;
      const fx = f.x + f.facing * (d.reach || 78) * 0.6, fy = f.y - 46;
      const pIn = mine.find(p => Math.hypot(fx - p.x, fy - p.y) <= (p.r || 44) + C.punchReachPx);
      if (!pIn) return;
      const pOut = mine.find(p => p !== pIn);
      const ox = pOut.exitDir || f.facing;
      const hx = pOut.x + ox * 30, hy = pOut.y;
      const fRC = typeof getFighterConfig === 'function' ? getFighterConfig(f, g) : g.tune;
      const CB = fRC.combat, CH = fRC.charge, u = m.chargeU || 0, isCharge = !!d.charge;
      const lerp = (a, b, t) => a + (b - a) * t;
      const kbScale = isCharge ? lerp(CH.kbMinMult, CH.kbMaxMult, Math.pow(u, CH.kbExponent)) * f.ch.kbMult : d.kb * f.ch.kbMult;
      const dmgScale = isCharge ? lerp(1, CH.dmgMaxMult, u) * f.ch.powerMult : d.dmg * f.ch.powerMult;
      let hitAny = false;
      for (const o of foes(g, f)) {
        if (m.hitSet && m.hitSet.has(o)) continue;
        if (Math.hypot(o.x - hx, (o.y - 44) - hy) > C.punchHitRadius) continue;
        if (m.hitSet) m.hitSet.add(o);
        m.hitAny = true; hitAny = true;
        g.applyHit(f, o, {
          dmg: (isCharge ? CB.baseHeavyDmg : CB.baseLightDmg) * dmgScale * 1.1,
          kb: (isCharge ? CB.baseHeavyKb : CB.baseLightKb) * kbScale * 1.15,
          dirX: ox, dirY: -0.12, grade: isCharge ? 3 : 2, px: hx, py: hy, chargeU: u,
          destructMult: 3 + u * 3, isHeavy: true, comboTag: 'PORTAL PUNCH!',
        });
      }
      if (g.world && g.world.damageCircle) g.world.damageCircle(hx + ox * 20, hy, 56 + u * 30, 300 + u * 300, { dirX: ox, dirY: 0 });
      this.ring(pIn.x, pIn.y, 60, '#a78bfa', 0.16, 3);
      this.ring(hx, hy, 90, '#38bdf8', 0.2, 4.5);
      g.impactVfx?.onElement('rift', hx, hy, ox, 0, 1);
      playPortalPunch(g);
      this.mark(f, 'wormhole_portal_punch', 0.3);
      return hitAny;
    }

    // =================================================================
    // 通用：牆面反彈極速追擊
    // =================================================================
    onHit(att, def) { if (att && def) { def._advLastAtt = att; def._advLastHitT = this.g.time; } }
    onWall(victim) {
      const g = this.g, C = config.chase;
      if (!victim) return;
      const att = victim._advLastAtt;
      if (att && !att.ko && g.time - (victim._advLastHitT ?? -9) <= 2.0) { att._advChaseUntil = g.time + C.windowSec; att._advChaseTarget = victim; }
      // 鎖魂甩摔撞牆：卡肉 5 幀＋大面積結構崩裂，開啟連環拍擊窗口
      for (const S of this.slams.values()) {
        if (S.o !== victim || S.phase !== 'fly' || S.wallT !== null) continue;
        S.wallT = g.time;
        g.hitstop(config.anchor.embedFrames / 60, victim.idx);
        const fx = victim.x + S.dir * 24, fy = victim.y - 44;
        if (g.world && g.world.damageCircle) g.world.damageCircle(fx, fy, 80 + S.n * 26, 520 + S.n * 260, { dirX: S.dir, dirY: 0 });
        if (g.fx && g.fx.crack) g.fx.crack(fx, fy, 120 + S.n * 40, '#f97316');
        playAnchorBuildingSlam(g, S.n);
        if (S.n >= config.anchor.pingMax) S.wallT = g.time - config.anchor.pingWindowSec; // 第 3 摔收尾，不再開窗口
      }
    }
    preUpdate(f) {
      const g = this.g;
      // update() 開頭才把 ctrl 指給 f.c；這裡在它之前跑，所以直接讀這一幀的手把
      const c = g.inputLock ? null : f.ctrl;
      if (!config.enabled || !c || !c.held) return;
      const prev = this.prevBtn.get(f) || {};
      const dashH = c.held('dash') || c.held('defend'), eH = c.held('interact');
      this.prevBtn.set(f, { dashH, eH });
      // 鎖魂鉤中：方向＋E 也能尋樓重摔
      if (eH && !prev.eH && on(f, 'ANCHOR') && g.anchor) {
        const ch = g.anchor.chains.get(f), dx = c.dirX(), dy = c.dirY();
        if (ch && ch.state === 'hookEnemy' && (dx || dy)) {
          const r = this.anchorFire(f, 0, dx, dy);
          if (r) { f._advConsumeE = true; return; }
        }
      }
      // 牆反 0.25s 內方向 L／Shift：零硬直取消＋20% 追擊加速
      if (dashH && !prev.dashH && (f._advChaseUntil || 0) >= g.time && !f.ko && f.state !== 'hitstun' && f.state !== 'knockdown' && f.state !== 'dodge') {
        const tgt = f._advChaseTarget;
        let dx = c.dirX(), dy = c.dirY();
        if (!dx && !dy && tgt) { dx = sg(tgt.x - f.x); dy = cl((tgt.y - f.y) / 300, -1, 1); }
        f.move = null; f.dodgeCd = 0;
        f.doDodge(dx || f.facing, dy);
        f.vx *= config.chase.boost; f.vy *= config.chase.boost;
        f._advChaseUntil = 0; f._advConsumeDash = true;
        this.mark(f, 'wall_bounce_chase', 0.25);
      }
    }
    postUpdate(f) {
      if (f._advConsumeE) { f.eConsumed = true; f._advConsumeE = false; }
      if (f._advConsumeDash) { f.dConsumed = true; f.lConsumed = true; f._advConsumeDash = false; }
    }

    update(dt) {
      for (const v of this.vis.values()) v.t += dt;
      for (const [f, v] of [...this.vis]) if (v.t > v.dur + 0.3) this.vis.delete(f);
      this.stepAnchor(dt);
    }

    visualOverride(f) {
      const v = this.vis.get(f);
      if (!v) return null;
      let phase, prog;
      if (v.t <= v.dur) { phase = v.burst ? 'overdrive_burst' : 'active'; prog = cl(v.t / v.dur, 0, 1); }
      else { phase = 'recovery'; prog = cl((v.t - v.dur) / 0.3, 0, 1); }
      const S = this.slams.get(f);
      if (S && S.phase === 'swing') { phase = 'startup'; prog = cl(S.t / config.anchor.swingSec, 0, 1); }
      return { skillPhase: phase, skillVariant: v.variant, skillProgress: prog };
    }
  }

  // =====================================================================
  function ensure(g) {
    if (!g || !config.enabled) return g ? g.advancedMoves || null : null;
    if (!g.advancedMoves) { try { g.advancedMoves = new AdvancedMoves(g); } catch (_) { return null; } }
    return g.advancedMoves;
  }

  function installPrototypes() {
    const G = typeof Game === 'function' ? Game : root.Game;
    const F = typeof Fighter === 'function' ? Fighter : root.Fighter;
    if (G && G.prototype) {
      wrap(G.prototype, 'startMatch', null, function () { const U = ensure(this); if (U) U.reset(); });
      wrap(G.prototype, 'stepSharedAfterFighters', null, function (res, [dt]) {
        const U = ensure(this);
        if (U) { try { U.update(dt); } catch (_) { /* 不影響戰鬥 */ } }
      });
      wrap(G.prototype, 'applyHit', null, function (res, [att, def]) {
        const U = config.enabled && this.advancedMoves;
        if (U && res !== 'evade' && res !== 'parry') U.onHit(att, def);
      });
      for (const name of ['wallBounceFX', 'wallCrashFX']) {
        wrap(G.prototype, name, null, function (res, [f]) {
          const U = config.enabled && this.advancedMoves;
          if (U) { try { U.onWall(f); } catch (_) { /* 純加成 */ } }
        });
      }
    }
    if (F && F.prototype) {
      wrap(F.prototype, 'update', function () {
        const U = config.enabled && ensure(this.g);
        if (U) { try { U.preUpdate(this); } catch (_) { /* 不影響操作 */ } }
        return null;
      }, function () {
        const U = config.enabled && this.g && this.g.advancedMoves;
        if (U) U.postUpdate(this);
      });
      // 貼牆傳送門：撞上去之前就穿過去
      wrap(F.prototype, 'hitWallX', function () {
        const U = config.enabled && this.g && this.g.advancedMoves;
        if (U && this.launched) { try { if (U.wallSnapPass(this)) return replace(undefined); } catch (_) { /* 照原本撞牆 */ } }
        return null;
      });
      wrap(F.prototype, 'onMoveActive', null, function (res, [m]) {
        const U = config.enabled && on(this, 'WORMHOLE') && ensure(this.g);
        if (U && m && m.d) { try { U.portalPunch(this, m); } catch (_) { /* 純加成 */ } }
      });
    }
    return !!(G && F);
  }
  const installed = installPrototypes();

  // 擴充統一視覺接口（輸出欄位不變，只多新的 skillVariant 代號）
  function extendVisualApi() {
    const S = root.OverdriveSkillUpgrades;
    if (!S || typeof S.getArchetypeVisualState !== 'function' || S.getArchetypeVisualState.__advMoves) return;
    const orig = S.getArchetypeVisualState;
    const w = function (player) {
      const base = orig.call(this, player);
      const U = config.enabled && player && player.g && player.g.advancedMoves;
      const o = U && U.visualOverride(player);
      return o ? Object.assign({}, base, o, { accentIntensity: Math.max(base.accentIntensity || 0, 0.85) }) : base;
    };
    w.__advMoves = true;
    S.getArchetypeVisualState = w;
  }
  extendVisualApi();

  const VARIANTS = [
    'anchor_wall_slam', 'anchor_pingpong_slam', 'anchor_wall_grind', 'anchor_floor_piledriver',
    'wormhole_90deg_redirect', 'wormhole_portal_punch', 'wormhole_wall_snap', 'wormhole_guillotine',
    'wall_bounce_chase',
  ];

  const api = {
    version: '1.0.0',
    config, installed, VARIANTS,
    AdvancedMoves,
    install: g => ensure(g),
    findNearestBuildingInDir, findNearestBuilding,
    playAnchorBuildingSlam, playPortalPunch, playPortalGuillotine,
    getArchetypeVisualState(player) {
      const S = root.OverdriveSkillUpgrades;
      const base = S && S.getArchetypeVisualState ? S.getArchetypeVisualState(player)
        : { archetype: archOf(player), skillPhase: 'idle', skillVariant: 'none', skillProgress: 0, chargeRatio: 0, isOverdriveFlow: false, orbitCount: 0, accentIntensity: 0, synergyTag: 'none' };
      if (S && S.getArchetypeVisualState && S.getArchetypeVisualState.__advMoves) return base;
      const U = player && player.g && player.g.advancedMoves, o = U && U.visualOverride(player);
      return o ? Object.assign({}, base, o) : base;
    },
  };
  root.OverdriveAdvancedMoves = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
