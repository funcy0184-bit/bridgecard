'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT 緊急重構（製作人實測後的六大災難修正）
//   數值：trackA.overdriveImpact（開機深拷貝成可改的 OI_CONFIG；F2 調參面板直接改這份）
//   1 追擊磁鐵（Pursuit）：
//     - 出招前方 objectScanPx（130 px）內有石頭（可拾取殘骸／浮石）或可剝落的牆 → 完全不追擊、也不自動轉向敵人
//     - 追擊只在「自己在空中或正在衝刺」＋「對手擊飛中、maxDistPx（150 px）內」才成立；地面站著出招、遠距離一律不吸
//   4 石頭戰鬥（RockCombat）：
//     - 打到石頭、或打到牆剝下一塊岩塊時，看出招當下按的方向：
//         前／沒方向＝水平砲轟（forwardSpeed 1450）；上＝轟碎成 3 塊往斜上散射；
//         下＝地面：貼地尖岩衝擊波／空中：石頭垂直砸地、落地把附近的人震飛；後＝把石頭挑到身前上方懸浮（空中彈射牆）
//     - 地面 Q（沒按方向）：對手在 rangePx（460 px）內 → 對手腳下 warnSec（0.26 秒）紅色裂縫預警 → 破土石柱
//         命中＝垂直挑飛（vy −1050，不能擋），沒中＝石柱留著當牆（可以再打成岩塊）；460 px 外照舊在自己前方長牆
//     - 丟出去／打出去的實體石頭命中一定有回報：擊退至少 minKb（必定擊飛、撞牆照彈射），重的（質量 ≥ guardBreakMass）破防
//     - 蓄力衝擊波（通用遠程光彈）預設關掉：shockwaveEnabled false
// 載入：一般 <script>（全域多出 OI_CONFIG、RockCombat、Pursuit）；在 rally.js 之後、game.js 之前
// =====================================================================
let OI_CONFIG = null;
const RockCombat = {
  KEYS: {
    pursuit: ['objectScanPx', 'maxDistPx'],
    ledge: ['reachPx', 'probePx'],
    regen: ['delaySec', 'minSec', 'maxSec'],
    defenseKey: ['leniencyFrames'],
    thrownRock: ['minKb', 'guardBreakMass', 'shardKb'],
    eruption: ['rangePx', 'warnSec', 'launchVy', 'widthCells', 'heightCells', 'dmg', 'maxDropCells'],
    strike: ['forwardSpeed', 'forwardGravity', 'shardCount', 'shardSpeed', 'waveSpeed', 'waveRangePx', 'waveLaunchVy', 'waveDmg',
      'slamSpeed', 'quakeRadiusPx', 'quakeLaunchVy', 'quakeDmg', 'hoverSec', 'hoverOffsetX', 'hoverOffsetY', 'hoverBounce', 'chipW', 'chipH', 'hitstopFrames'],
    speedLines: ['chargeLevel', 'pierceSpeed'],
  },
  validate(t) {
    const p = t && t.trackA && t.trackA.overdriveImpact, bad = [];
    const num = v => typeof v === 'number' && Number.isFinite(v);
    for (const [sec, keys] of Object.entries(RockCombat.KEYS)) for (const k of keys) if (!p || !p[sec] || !num(p[sec][k])) bad.push(`缺數值 trackA.overdriveImpact.${sec}.${k}`);
    if (!p || typeof p.shockwaveEnabled !== 'boolean') bad.push('trackA.overdriveImpact.shockwaveEnabled 要是 true／false');
    if (!p || !p.defenseKey || typeof p.defenseKey.merged !== 'boolean') bad.push('trackA.overdriveImpact.defenseKey.merged 要是 true／false');
    const fan = p && p.strike && p.strike.shardFanDeg;
    if (!Array.isArray(fan) || !fan.length || !fan.every(num)) bad.push('trackA.overdriveImpact.strike.shardFanDeg 要是角度陣列');
    if (bad.length) return bad;
    if (!(p.regen.minSec <= p.regen.delaySec && p.regen.delaySec <= p.regen.maxSec)) bad.push('trackA.overdriveImpact.regen.delaySec 要在 minSec～maxSec 之間');
    if (p.eruption.launchVy >= 0) bad.push('trackA.overdriveImpact.eruption.launchVy 要是負的（往上）');
    return bad;
  },
  // 開機（Game 建構時）：深拷貝成可改的 OI_CONFIG；建築恢復時間寫進 C.CITY.REGEN_WAIT
  init(t = TUNE) {
    OI_CONFIG = JSON.parse(JSON.stringify(t.trackA.overdriveImpact));
    RockCombat.setRegen(OI_CONFIG.regen.delaySec);
    return OI_CONFIG;
  },
  P() { return OI_CONFIG || (typeof TUNE !== 'undefined' && TUNE ? TUNE.trackA.overdriveImpact : null); },
  setRegen(sec) {
    const R = RockCombat.P().regen, s = clamp(+sec || R.delaySec, R.minSec, R.maxSec);
    if (OI_CONFIG) OI_CONFIG.regen.delaySec = s;
    if (typeof C !== 'undefined') C.CITY.REGEN_WAIT = s;
    return s;
  },
  shockwaveOn() { const p = RockCombat.P(); return !!(p && p.shockwaveEnabled); },
  merged() { const p = RockCombat.P(); return !!(p && p.defenseKey.merged); },

  // ---------- 近身目標：石頭／可剝落的牆 ----------
  // 可剝落：建築、召喚牆、瓦礫（地面層、岩盤、單向樓板不算）
  chippable(w, c, r) {
    if (!w.inside(c, r) || r >= C.GROUND) return false;
    const i = r * C.COLS + c, m = w.mat[i];
    return !!m && m !== M.BEDROCK && !(w.oneWay && w.oneWay[i]);
  },
  // 面向 dir、前方 objectScanPx 內最近的石頭或牆；回傳 { type: 'rock', d, dist } | { type: 'wall', c, r, x, y, dist } | null
  nearTarget(f, dir = f.facing) {
    const g = f.g, P = RockCombat.P(); if (!P || !g || !g.world) return null;
    dir = dir < 0 ? -1 : 1;
    let R = P.pursuit.objectScanPx, best = null;
    // 對手站在前方、而且比物件近（身體高度有重疊）→ 物件在敵人後面，不搶，照打人
    const o = f.opp;
    if (o && !o.ko && Math.abs(o.y - f.y) < f.h) {
      const oAhead = (o.x - f.x) * dir - o.w / 2 - f.w / 2;
      if (oAhead > -f.w && oAhead < R) R = Math.max(0, oAhead);
    }
    if (g.debris) for (const d of g.debris.items) {
      if (!d.on || d.carrier || d.thrown) continue;
      if (!d.hover && Math.abs(d.vx) + Math.abs(d.vy) > 200) continue;
      const ahead = (d.x - f.x) * dir;
      if (ahead - d.w / 2 < 0 || ahead - d.w / 2 > R) continue;   // 石頭近邊要在身體中線前面（踩在腳下的不算）
      if (d.y < f.y - 170 || d.y > f.y + 12) continue;
      const dist = ahead - d.w / 2;
      if (!best || dist < best.dist) best = { type: 'rock', d, dist };
    }
    const w = g.world, cs = C.CELL;
    for (let k = f.w / 2; k <= R; k += cs / 2) {
      if (best && k > best.dist + f.w / 2) break;
      const x = f.x + dir * k;
      for (const y of [f.y - 70, f.y - 50, f.y - 30]) {
        const c = Math.floor(x / cs), r = Math.floor(y / cs);
        if (RockCombat.chippable(w, c, r)) {
          const dist = k - f.w / 2;
          if (!best || dist < best.dist) best = { type: 'wall', c, r, x: (c + 0.5) * cs, y: (r + 0.5) * cs, dist };
          return best;
        }
      }
    }
    return best;
  },
  // 出招轉向：前方有目標時，沒按方向或按「後」都不轉身、也不自動轉向敵人（回傳 true＝鎖住面向）
  lockFacing(f, dir) {
    if (dir && dir === f.facing) return false;
    return !!RockCombat.nearTarget(f, f.facing);
  },
  // 出招時記下目標與方向（fighter.startMove 呼叫）
  onStart(f, m) {
    const t = RockCombat.nearTarget(f, f.facing); if (!t) { m.rock = null; return null; }
    const c = f.c, x = c.dirX(), y = Number(c.held('down')) - Number(c.held('up'));
    const aim = m.aim || null, ay = aim ? aim.y : y, ax = aim ? aim.x : x;
    const kind = ay < 0 ? 'up' : ay > 0 ? 'down' : ax && ax === -f.facing ? 'back' : 'fwd';
    m.rock = { target: t, kind };
    return m.rock;
  },
  // 判定開始那一步（fighter.onActive 呼叫）：打到目標就依方向處理
  onActive(f, m) {
    const r = m && m.rock; if (!r || r.done) return null;
    r.done = true;
    const g = f.g, P = RockCombat.P(), t = r.target;
    let d = null;
    if (t.type === 'rock') {
      d = t.d;
      if (!d.on || d.carrier || d.thrown || Math.abs(d.x - f.x) > P.pursuit.objectScanPx + d.w + f.w) return null;
    } else {
      if (!RockCombat.chippable(g.world, t.c, t.r)) return null;
      d = RockCombat.chip(g, f, t);
      if (!d) return null;
    }
    RockCombat.strike(g, f, d, r.kind, m);
    return { kind: r.kind, d };
  },
  // 剝牆：打掉那一格，在那裡生一塊岩塊
  chip(g, f, t) {
    const w = g.world, i = t.r * C.COLS + t.c, mat = w.mat[i], P = RockCombat.P().strike;
    w.destroyIdx(i, { src: f, power: 250 });
    const face = f.facing, edge = face > 0 ? t.c * C.CELL : (t.c + 1) * C.CELL;   // 石頭生在牆面外側（攻擊者這邊），不要卡在建築裡面
    const o = { x: edge - face * (P.chipW / 2 + 2), y: Math.min(t.y, f.y - P.chipH / 2 - 2), w: P.chipW, h: P.chipH, mat: mat === M.RUBBLE || mat === M.GLASS ? M.CONCRETE : mat, tier: f.tier };
    const d = g.debris.interactable(o) || g.debris.spawn({ ...o, kind: 1, life: 6 });
    if (d) { d.sleep = false; d.chipped = true; }
    if (g.particles) for (let k = 0; k < 6; k++) g.particles.spawn(P_DUST(), t.x, t.y, rnd(-120, 120), rnd(-160, -20), rnd(0.3, 0.6), 8, '#7a746e', { s2: 22, drag: 2 });
    return d;
  },
  // 依方向發射石頭
  strike(g, f, d, kind, m) {
    const P = RockCombat.P().strike, face = f.facing;
    const own = s => { s.thrown = true; s.owner = f; s.tier = Math.max(s.tier || 0, f.tier); s.strikeId = m ? m.uid : 0; s.hitT = 0; s.sleep = false; s.hover = 0; s.rockShot = kind; return s; };
    d.hover = 0; d.g = 1;
    if (kind === 'fwd') {
      own(d); d.vx = face * P.forwardSpeed; d.vy = -60; d.g = P.forwardGravity; d.vr = face * 14;
    } else if (kind === 'up') {
      const x0 = d.x, y0 = d.y, mat = d.mat, shards = [];   // 先記下來：石頭池可能把同一個物件拿去當碎片
      d.on = false; g.debris.items.delete(d);
      const fan = P.shardFanDeg, n = Math.max(1, Math.round(P.shardCount));
      for (let k = 0; k < n; k++) {
        const a = fan[Math.min(k, fan.length - 1)] * Math.PI / 180;
        const s = g.debris.spawn({ kind: 1, x: x0, y: y0 - 4, w: 14, h: 12, mat, life: 3, vx: face * Math.cos(a) * P.shardSpeed, vy: -Math.sin(a) * P.shardSpeed, vr: rnd(-10, 10) });
        if (s) { own(s); s.rockShot = 'shard'; shards.push(s); }
      }
      if (m) m.rockShards = shards;
    } else if (kind === 'down') {
      if (f.onGround) {
        const x0 = d.x; d.on = false; g.debris.items.delete(d);
        RockCombat.waves.push({ owner: f, x: x0, y: f.y, dir: face, travelled: 0, hit: new Set([f]), trail: [] });
      } else {
        own(d); d.vx = 0; d.vy = P.slamSpeed; d.vr = 0; d.rockShot = 'quake';
      }
    } else {   // back：挑到身前上方懸浮
      d.thrown = false; d.owner = f; d.vx = d.vy = d.vr = 0; d.g = 0; d.sleep = false; d.rockShot = null;
      d.x = f.x + face * P.hoverOffsetX; d.y = f.y - P.hoverOffsetY; d.hover = P.hoverSec;
    }
    if (g.hitstop) g.hitstop(P.hitstopFrames / 60, V44.HITSTOP_TIER.LIGHT, f.idx);
    if (g.sfx) { g.sfx.crack(0.5); if (g.sfx.hit) g.sfx.hit(kind === 'back' ? 1 : 2); }
    if (g.fx && g.fx.ring) g.fx.ring(d.x, d.y, 4, 40, 0.18, '#eee0d1', 2);
    if (m && m.rock) m.rock.v = { vx: d.vx, vy: d.vy };   // 發射當下的速度（灰盒驗收用）
    if (m) m.hitAny = true;   // 打到石頭也算有打到東西（取消窗口照命中）
    return d;
  },

  // ---------- 丟出去／打出去的實體石頭：命中回報（fighter.takeDebris 呼叫） ----------
  payoff(h, d) {
    const T = RockCombat.P().thrownRock;
    if (!d.thrown) return h;
    // 碎片＝固定往上挑 shardKb（不是「至少」：碎片飛 1300 px/s，照殘骸公式算的擊退會到 3000 以上，垂直打飛會直接飛出地圖頂端）
    if (d.rockShot === 'shard') { h.kb = T.shardKb; h.dirX = sgn(d.vx || 1) * 0.3; h.dirY = -1; }
    else { h.kb = Math.max(h.kb, T.minKb); h.dirX = sgn(d.vx || 1); h.dirY = Math.min(h.dirY, 0) * 0.2 - 0.12; }
    if (d.mass >= T.guardBreakMass) h.unblockable = true;   // 重石頭破防
    h.grade = Math.max(h.grade || 0, 2); h.rock = true;
    return h;
  },

  // ---------- 地面 Q：對手腳下破土石柱 ----------
  eruptions: [], waves: [],
  reset() { RockCombat.eruptions.length = 0; RockCombat.waves.length = 0; },
  // 回傳 true＝改成突刺（game.summon 不再長自己前方的牆）
  erupt(g, f) {
    const P = RockCombat.P().eruption, o = f.opp, cs = C.CELL, w = g.world;
    if (!o || o.ko || Math.abs(o.x - f.x) > P.rangePx) return false;
    let gr = -1;
    for (let r = Math.floor((o.y - 1) / cs) + 1, k = 0; k < P.maxDropCells; r++, k++) if (w.solidCell(Math.floor(o.x / cs), r) && !w.solidCell(Math.floor(o.x / cs), r - 1)) { gr = r; break; }
    if (gr < 0) return false;
    const half = Math.floor(P.widthCells / 2), c0 = Math.floor(o.x / cs) - half, cells = [];
    for (let r = gr - P.heightCells; r < gr; r++) for (let c = c0; c < c0 + P.widthCells; c++) if (w.inside(c, r) && !w.mat[r * C.COLS + c]) cells.push(r * C.COLS + c);
    RockCombat.eruptions.push({ owner: f, x: (c0 + P.widthCells / 2) * cs, gy: gr * cs, c0, t: P.warnSec, max: P.warnSec, cells });
    if (g.sfx && g.sfx.rumble) g.sfx.rumble(0.4, 0.2);
    return true;
  },
  fire(g, e) {
    const P = RockCombat.P().eruption, cs = C.CELL;
    const box = { x: e.c0 * cs, y: e.gy - P.heightCells * cs, w: P.widthCells * cs, h: P.heightCells * cs };
    for (const f of g.fighters) {
      if (f === e.owner || f.ko || !overlap(box, f.body())) continue;
      g.objectHits.push({ att: e.owner, def: f, h: { dmg: P.dmg, kb: -P.launchVy, kbg: 0, dirX: 0, dirY: -1, hs: 0.08, grade: 2, guard: 40, gain: 1.4, tier: e.owner.tier, px: f.x, py: f.y - 10, debris: true, unblockable: true, eruption: true } });
    }
    if (g.queueSummon) g.queueSummon(e.owner, e.cells, false, 0);
    if (g.fx) { g.fx.ring(e.x, e.gy, 8, 90, 0.3, '#ffd2a0', 5, { squash: 0.4 }); g.fx.text(e.x, e.gy - P.heightCells * cs - 20, '破土！', 30, '#ffffff', 0.5); }
    if (g.sfx) { g.sfx.crack(0.9); if (g.sfx.hit) g.sfx.hit(3); }
    if (g.cam) g.cam.shake(0.35, 0, -1, 'collapse');
    if (g.particles) for (let k = 0; k < 14; k++) g.particles.spawn(P_ROCK(), e.x + rnd(-24, 24), e.gy - 4, rnd(-260, 260), rnd(-700, -200), 0.6, 4, '#8a7c6e');
  },

  // ---------- 每步（Combat.step 之後） ----------
  update(g, dt) {
    const S = RockCombat.P().strike, cs = C.CELL;
    for (let i = RockCombat.eruptions.length - 1; i >= 0; i--) {
      const e = RockCombat.eruptions[i]; e.t -= dt;
      if (e.t <= 0) { RockCombat.eruptions.splice(i, 1); RockCombat.fire(g, e); }
    }
    // 貼地尖岩衝擊波：沿著地面往前竄，撞到牆或跑完射程就停；地面上的人被挑起來
    for (let i = RockCombat.waves.length - 1; i >= 0; i--) {
      const v = RockCombat.waves[i], step = S.waveSpeed * dt, w = g.world;
      v.x += v.dir * step; v.travelled += step;
      let y = null;
      for (let dy = -32; dy <= 32; dy += 4) if (!w.solidAt(v.x, v.y + dy - 1) && w.solidAt(v.x, v.y + dy + 1)) { y = v.y + dy; break; }
      if (y === null || w.solidAt(v.x, y - 20) || v.travelled >= S.waveRangePx) { RockCombat.waves.splice(i, 1); continue; }
      v.y = y; v.trail.push({ x: v.x, y, t: g.time }); if (v.trail.length > 24) v.trail.shift();
      const box = { x: v.x - 22, y: y - 46, w: 44, h: 46 };
      for (const f of g.fighters) {
        if (v.hit.has(f) || f.ko || !f.onGround || !overlap(box, f.body())) continue;
        v.hit.add(f);
        g.objectHits.push({ att: v.owner, def: f, h: { dmg: S.waveDmg, kb: -S.waveLaunchVy, kbg: 0, dirX: v.dir * 0.12, dirY: -1, hs: 0.06, grade: 1, guard: 20, gain: 1, tier: v.owner.tier, px: v.x, py: y - 10, debris: true, unblockable: true, rockWave: true } });
      }
    }
    for (const d of g.debris.a) {
      if (!d.on) continue;
      // 懸浮石：停在空中 hoverSec；擊飛中的人撞上來＝彈回去（空中彈射牆）
      if (d.hover > 0) {
        d.hover -= dt; d.vx = d.vy = 0; d.g = 0; d.sleep = false;
        if (d.hover <= 0) { d.hover = 0; d.g = 1; }
        const box = g.debris.box(d, 1);
        for (const f of g.fighters) if (f.launched && overlap(box, f.body()) && !(f.rockBounceT > g.time)) {
          f.vx = -f.vx * S.hoverBounce; f.vy = Math.min(f.vy, -200); f.rockBounceT = g.time + 0.2;
          if (g.fx) g.fx.ring(d.x, d.y, 4, 50, 0.2, '#ffffff', 3);
        }
        continue;
      }
      // 空中下砸的石頭：落地當下把附近地面上的人震飛
      if (d.rockShot === 'quake') {
        if (d.vy > 600) d.quakeArmed = true;
        if (d.quakeArmed && d.vy < 120 && g.world.solidAt(d.x, d.y + d.h * 0.5 + 4)) {
          d.quakeArmed = false; d.rockShot = null; d.thrown = false;
          for (const f of g.fighters) {
            if (f === d.owner || f.ko || !f.onGround || Math.abs(f.x - d.x) > S.quakeRadiusPx || Math.abs(f.y - (d.y + d.h / 2)) > 90) continue;
            g.objectHits.push({ att: d.owner, def: f, h: { dmg: S.quakeDmg, kb: -S.quakeLaunchVy, kbg: 0, dirX: sgn(f.x - d.x || 1) * 0.2, dirY: -1, hs: 0.07, grade: 2, guard: 30, gain: 1.2, tier: d.tier, px: f.x, py: f.y - 10, debris: true, unblockable: true, rockQuake: true } });
          }
          if (g.fx) g.fx.ring(d.x, d.y + d.h / 2, 8, S.quakeRadiusPx, 0.3, '#ffd2a0', 4, { squash: 0.35 });
          if (g.cam) g.cam.shake(0.3, 0, 1, 'collapse');
        }
      }
    }
  },
  // 畫面：突刺預警（紅色裂縫）與貼地尖岩（renderer 在畫碎片之後呼叫，世界座標）
  draw(ctx, g) {
    const P = RockCombat.P(); if (!P) return;
    for (const e of RockCombat.eruptions) {
      const k = 1 - e.t / e.max, half = P.eruption.widthCells * C.CELL / 2 + 8;
      ctx.save(); ctx.strokeStyle = `rgba(255,${40 + 40 * k | 0},40,${0.55 + 0.45 * k})`; ctx.lineWidth = 3 + 3 * k;
      ctx.beginPath(); ctx.moveTo(e.x - half, e.gy);
      for (let s = 1; s <= 6; s++) ctx.lineTo(e.x - half + s * half / 3, e.gy - (s % 2 ? 6 + 10 * k : 0));
      ctx.stroke(); ctx.fillStyle = `rgba(255,40,40,${0.12 + 0.2 * k})`; ctx.fillRect(e.x - half, e.gy - 6, half * 2, 6); ctx.restore();
    }
    for (const v of RockCombat.waves) {
      ctx.save(); ctx.fillStyle = '#8a7c6e'; ctx.strokeStyle = '#2a2420'; ctx.lineWidth = 2;
      for (const p of v.trail) {
        const age = g.time - p.t, hgt = Math.max(0, 40 - age * 160); if (hgt <= 2) continue;
        ctx.beginPath(); ctx.moveTo(p.x - 10, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.lineTo(p.x + 10, p.y); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  },
};
// 粒子種類（pools.js 的 P；這支比較早載入時再取）
function P_DUST() { return typeof P !== 'undefined' ? P.DUST : 1; }
function P_ROCK() { return typeof P !== 'undefined' ? P.ROCK : 2; }

// ---------- 追擊磁鐵 ----------
const Pursuit = {
  // fighter.canChase 的額外條件
  allowed(f, dir, anticipate) {
    const P = RockCombat.P(); if (!P) return true;
    const o = f.opp; if (!o || !o.launched) return false;
    if (RockCombat.nearTarget(f, dir || f.facing)) return false;            // 前方有石頭／牆：絕不吸向敵人
    if (f.onGround && f.state !== 'dash' && !anticipate) return false;       // 地面站著出招：不追
    return Math.hypot(o.x - f.x, o.y - f.y) <= P.pursuit.maxDistPx;           // 只吸 150 px 內
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(RockCombat.validate);
