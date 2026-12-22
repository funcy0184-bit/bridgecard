'use strict';
// =====================================================================
// 推進（NITRO）：反作用力噴射 × 建築灌氣瓦斯炸彈
// - 方向 + 點按「術」：朝輸入方向引爆高壓尾焰，將自己當人肉砲彈朝反方向彈射
//   （下＋術＝往地板轟、垂直噴上高樓屋頂；後＋術＝貼地噴射突進；無方向＝往身後轟、朝前噴射）
// - 長按「術」0.35s 貼近大樓放開：往大樓內部灌入高壓易燃氣體（橘紅高溫閃光）
//   之後只要任何人把對手轟進這棟樓，整棟樓立刻引爆毀滅級二次大爆炸！
// 數值集中於 config/tuning.json → characters.nitro.ability；F2 面板可即時微調
// =====================================================================
class NitroSystem {
  constructor(g) {
    this.g = g;
    this.gasBuildings = new Map(); // bid -> { bid, owner, b, life, max, pulse, triggered }
    this.rockets = new Map();      // fighter -> { t, hit, bx, by }
    this.airBoosts = new Map();    // fighter -> count since last ground
    this.dashCharge = new Map();   // fighter -> { val: 0..1, idleT: 0, lastX, lastY }
    this.hitCd = new Map();        // entity -> lastHitTime
    this.blasts = [];              // 視覺爆風圈與火舌 { x, y, dx, dy, r, maxR, t, max, kind, col }
    this.embers = [];              // 瓦斯大樓冒出的少量高溫氣壓蒸氣／火星
  }

  cfg(f) { return getAbilityConfig(f, 'nitro', this.g); }
  static isNitro(f) { return !!f && (f.charId === 'nitro' || f.archetype === 'NITRO'); }

  reset() {
    this.gasBuildings.clear();
    this.rockets.clear();
    this.airBoosts.clear();
    this.dashCharge.clear();
    this.hitCd.clear();
    this.blasts.length = 0;
    this.embers.length = 0;
  }

  clearOwner(f) {
    for (const [bid, info] of this.gasBuildings.entries()) {
      if (info.owner === f) this.gasBuildings.delete(bid);
    }
    this.rockets.delete(f);
    this.airBoosts.delete(f);
    this.dashCharge.delete(f);
  }

  getDashCharge(f) {
    const rec = this.dashCharge.get(f);
    return rec ? rec.val : 0;
  }

  // 衝刺瞬間：累積爆破能量並用尾焰直接炸爆貼身敵方小鬼！
  onDashBurst(f, bx, by) {
    const g = this.g;
    let rec = this.dashCharge.get(f);
    if (!rec) { rec = { val: 0, idleT: 0, lastX: f.x, lastY: f.y }; this.dashCharge.set(f, rec); }
    rec.val = Math.min(1, rec.val + 0.34);
    rec.idleT = 0;
    const ex = f.x + bx * 36, ey = (f.y - 44) + by * 36;
    this.blasts.push({ x: ex, y: ey, dx: bx, dy: by, r: 10, maxR: 110, t: 0, max: 0.18, kind: 'jet', col: '#f59e0b' });
    for (const s of g.abilities.shikigami) {
      if (s.owner === f || s.hp <= 0 || s.isGiant) continue;
      if (Math.hypot(s.x - ex, s.y - ey) <= 120) {
        s.hp = 0;
        g.fx.ring(s.x, s.y, 4, 52, 0.16, '#fef08a', 3);
      }
    }
  }

  // 邊衝刺邊蓄能引爆（半徑 185px 超大型高壓瓦斯大爆炸＋瀟灑後空翻滯空！）
  triggerDashOverblast(f) {
    const g = this.g, C = this.cfg(f);
    const rec = this.dashCharge.get(f);
    const ch = rec ? rec.val : 0;
    if (ch < 0.55) return null;
    rec.val = 0;
    rec.idleT = 0;

    const fc = f.facing || 1;
    const bx = f.x + fc * 48, by = f.y - 46;
    const R = C.dashOverblastRadius || 185;
    // 轟穿身前多棟建築
    if (g.world && g.world.damageCircle) {
      g.world.damageCircle(bx, by, R * 0.72, 220, { dirX: fc, dirY: -0.15 });
    }
    // 炸爆範圍內全部敵方小鬼
    for (const s of g.abilities.shikigami) {
      if (s.owner === f || s.hp <= 0) continue;
      if (Math.hypot(s.x - bx, s.y - by) <= R + 20) {
        s.hp = 0;
        g.fx.ring(s.x, s.y, 4, 54, 0.18, '#fef08a', 3);
      }
    }
    const o = f.opp;
    if (o && !o.ko && Math.hypot(o.x - bx, (o.y - 44) - by) <= R + 24) {
      const kb = Math.min(C.nitroBoostCap || 2600, 1850 + ch * 500);
      g.applyHit(f, o, {
        dmg: Math.round(78 + ch * 42),
        kb, dirX: fc * 0.92, dirY: -0.38,
        grade: 3, px: o.x, py: o.y - 44, chargeU: 0.95,
        destructMult: 5.5, evaporateGrey: true, guardBreak: true, isSkill: true,
        comboTag: 'NITRO OVERBLAST!',
      });
      if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 1.0 });
    }
    // 反作用力瀟灑後空翻滯空接招！
    f.vx = -fc * 420;
    f.vy = -640;
    f.onGround = false;
    f.setState('air');
    this.rockets.delete(f);

    this.blasts.push({ x: bx, y: by, dx: fc, dy: -0.2, r: 20, maxR: R, t: 0, max: 0.34, kind: 'gas', col: '#e11d48' });
    g.fx.ring(bx, by, 14, R, 0.28, '#e11d48', 6);
    g.fx.ring(bx, by, 8, R * 0.65, 0.20, '#ffffff', 4);
    g.hitstop(0.075, f.idx);
    g.cam.shakeTier(3, fc, -0.2, 16, C.shakeDecay || 0.70);
    g.fx.text(bx, by - 58, '爆!!', 46, '#fef08a', 0.42, { priority: 2, dx: fc, dy: -0.3 });
    this.sfxDetonate();
    return { kind: 'dashOverblast', radius: R, charge: ch };
  }

  _canHit(ent, owner) {
    const C = this.cfg(owner);
    const last = this.hitCd.get(ent);
    if (last !== undefined && (this.g.time - last) < (C.perEntityCdSec || 0.16)) return false;
    this.hitCd.set(ent, this.g.time);
    return true;
  }

  // ---------- 統一術式入口（由 abilities.js cast() 呼叫） ----------
  cast(f, u, dirX = 0, dirY = 0) {
    const C = this.cfg(f);
    const hold = f.skillHoldT || 0;
    const o = f.opp;
    const nearOpp = !!(o && !o.ko && Math.hypot(o.x - f.x, (o.y - 44) - (f.y - 44)) <= 280);
    // 若邊衝刺已蓄滿高階爆破能量（>= 0.55），於衝刺中或靠近敵人時按下/放開術立即引爆 185px 超大型瓦斯大爆炸！
    if (this.getDashCharge(f) >= 0.55 && hold < C.nitroGasChargeSec && (f.state === 'dodge' || nearOpp)) {
      return this.triggerDashOverblast(f);
    }
    if (hold >= C.nitroGasChargeSec) {
      const infused = this.infuseNearestBuilding(f);
      if (infused) return infused;
      if (this.getDashCharge(f) >= 0.55) return this.triggerDashOverblast(f);
      // 身旁沒大樓時自動升級為高壓強化噴射，避免白按
      return this.recoilBoost(f, dirX, dirY, true);
    }
    return this.recoilBoost(f, dirX, dirY, false);
  }

  // ---------- 1. 反作用力噴射（方向＝噴射口朝向，反方向＝角色彈射方向） ----------
  recoilBoost(f, dirX = 0, dirY = 0, boosted = false) {
    const g = this.g, C = this.cfg(f);
    const usedAir = this.airBoosts.get(f) || 0;
    if (!f.onGround && usedAir >= Math.max(1, Math.round(C.nitroAirBoostMax || 2))) {
      return { kind: 'nitroAirCap' };
    }
    if (!f.onGround) this.airBoosts.set(f, usedAir + 1);

    const fc = f.facing || 1;
    let bx, by;
    if (dirX === 0 && dirY === 0) {
      // 無方向：往身後微下轟，朝面向前方噴射
      bx = -fc; by = 0.16;
    } else {
      bx = dirX; by = dirY;
    }
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl; by /= bl;
    const rx = -bx, ry = -by;

    const spd = Math.min(C.nitroBoostCap || 2600, C.nitroBoostSpeed * (boosted ? 1.15 : 1.0));
    f.vx = rx * spd;
    f.vy = ry * spd;
    if (ry < -0.10) f.onGround = false;
    if (Math.abs(rx) > 0.15) f.facing = sgn(rx);
    // 內建破綻：噴射不給無敵也不給霸體，亂衝可能撞進敵人重擊判定
    f.invuln = 0;
    f.move = null;
    f.setState('air');
    f.squashX = 1.28; f.squashY = 0.78; f.squashT = 0.11;

    this.rockets.set(f, { t: C.nitroDashBodySec || 0.24, hit: false, bx, by });
    let rec = this.dashCharge.get(f);
    if (!rec) { rec = { val: 0, idleT: 0, lastX: f.x, lastY: f.y }; this.dashCharge.set(f, rec); }
    rec.val = Math.min(1, rec.val + 0.30);
    rec.idleT = 0;

    // 噴射尾焰爆炸點（在噴射口方向）
    const ex = f.x + bx * 42;
    const ey = (f.y - 44) + by * 42;
    const rad = C.nitroBlastRadius * (boosted ? 1.18 : 1.0);
    g.impactVfx?.onExplosion(ex, ey, rad, 'jet', f.ch.color, {x:bx,y:by});
    this.blasts.push({ x: ex, y: ey, dx: bx, dy: by, r: 12, maxR: rad, t: 0, max: 0.22, kind: 'jet', col: f.ch.color });
    g.fx.ring(ex, ey, 8, rad * 0.75, 0.18, f.ch.color2, 3);
    g.dustBurst(ex, Math.min(ey + 20, g.world.groundY), 6, 0.65, bx);

    // 尾焰震盪周圍弱牆
    if (g.world && g.world.damageCircle) {
      g.world.damageCircle(ex, ey, rad * 0.55, boosted ? 48 : 30, { dirX: bx, dirY: by });
    }

    // 尾焰順便把貼臉的敵方小鬼直接一擊炸爆！
    for (const s of g.abilities.shikigami) {
      if (sameTeam(s.owner, f) || s.hp <= 0) continue;
      const d = Math.hypot(s.x - ex, s.y - ey);
      if (d <= rad + 20) {
        const kx = (s.x - ex) || bx, ky = (s.y - ey) || by;
        const kn = Math.hypot(kx, ky) || 1;
        s.hp = s.isGiant ? (s.hp - 65) : 0;
        s.vx = (kx / kn) * 1100;
        s.vy = Math.min(-360, (ky / kn) * 900);
        s.aiState = 'missile';
        g.fx.ring(s.x, s.y, 4, 46, 0.16, f.ch.color2, 2.5);
      }
    }

    // 尾焰若直接掃到敵人 → 造成近距爆風擊飛
    const o = f.opp;
    if (o && !o.ko && Math.hypot(o.x - ex, (o.y - 44) - ey) <= rad + 16 && this._canHit(o, f)) {
      const hx = (o.x - ex) || bx, hy = ((o.y - 44) - ey) || (by - 0.25);
      const hn = Math.hypot(hx, hy) || 1;
      const kb = Math.min(C.nitroBoostCap || 2600, C.nitroBlastKb * (boosted ? 1.15 : 1.0));
      g.applyHit(f, o, {
        dmg: C.nitroBlastDmg * (boosted ? 1.15 : 1.0),
        kb, dirX: hx / hn, dirY: Math.min(-0.18, hy / hn),
        grade: 2, px: o.x, py: o.y - 44, chargeU: boosted ? 0.5 : 0.2,
        isSkill: true, comboTag: 'NITRO BLAST!',
      });
    }

    // 克制震動：普通噴射僅 Tier 1 微頓點，無速度線、無狀聲詞
    g.cam.shakeTier(1, rx, ry, 4, C.shakeDecay || 0.70);
    this.sfxBoost(boosted ? 1.15 : 1.0);
    return { kind: 'nitroBoost', rx, ry, bx, by, spd, boosted };
  }

  // ---------- 2. 建築灌氣・瓦斯炸彈（長按 0.35s 貼近大樓） ----------
  _buildingBox(b) {
    const cs = this.g.world.cell;
    return {
      x0: b.c0 * cs,
      x1: (b.c1 + 1) * cs,
      y0: b.top * cs,
      y1: (b.bot + 1) * cs,
    };
  }

  _buildingIntactCells(b) {
    const w = this.g.world;
    let n = 0;
    for (let r = b.top; r <= b.bot; r++) {
      for (let c = b.c0; c <= b.c1; c++) {
        if (w.inside(c, r) && w.mat[w.idx(c, r)] !== 0) n++;
      }
    }
    return n;
  }

  _distPointToBox(x, y, box) {
    const dx = Math.max(box.x0 - x, 0, x - box.x1);
    const dy = Math.max(box.y0 - y, 0, y - box.y1);
    return Math.hypot(dx, dy);
  }

  findNearestBuilding(f, maxRange) {
    const w = this.g.world;
    if (!w || !w.buildings) return null;
    const px = f.x, py = f.y - 44;
    let best = null, bestD = maxRange;
    for (const b of w.buildings) {
      if (this._buildingIntactCells(b) < 6) continue;
      const d = this._distPointToBox(px, py, this._buildingBox(b));
      if (d <= bestD) { bestD = d; best = b; }
    }
    return best;
  }

  infuseNearestBuilding(f) {
    const g = this.g, C = this.cfg(f);
    const b = this.findNearestBuilding(f, C.nitroGasRangePx || 130);
    if (!b) return null;

    // FIFO：同一名玩家最多維持 nitroGasMaxBuildings 棟瓦斯大樓
    const maxB = Math.max(1, Math.round(C.nitroGasMaxBuildings || 2));
    if (!this.gasBuildings.has(b.id)) {
      const mine = [...this.gasBuildings.values()].filter(v => v.owner === f);
      while (mine.length >= maxB) {
        const old = mine.shift();
        this.gasBuildings.delete(old.bid);
      }
    }
    const dur = C.nitroGasDurationSec || 14.0;
    const entry = { bid: b.id, owner: f, cfg: C, b, life: dur, max: dur, pulse: 0, triggered: false };
    this.gasBuildings.set(b.id, entry);

    const box = this._buildingBox(b);
    const cx = (box.x0 + box.x1) * 0.5, cy = (box.y0 + box.y1) * 0.5;
    g.fx.ring(cx, cy, 16, Math.max(box.x1 - box.x0, 120) * 0.75, 0.28, '#f59e0b', 4);
    g.cam.shakeTier(1, 0, 1, 4, C.shakeDecay || 0.70);
    this.sfxInfuse();
    return { kind: 'gasInfuse', bid: b.id, building: b };
  }

  // 當任何角色高速撞上大樓（由 game.js wallCrashFX / wallBounceFX 或 update 主動掃描觸發）
  onBuildingImpact(victim, x, y, sp) {
    if (!this.gasBuildings.size) return false;
    const w = this.g.world;
    const c = clamp(Math.floor(x / w.cell), 0, w.cols - 1);
    const r = clamp(Math.floor(y / w.cell), 0, w.rows - 1);
    let bid = w.inside(c, r) ? w.bid[w.idx(c, r)] : 0;
    if (!bid || !this.gasBuildings.has(bid)) {
      // 撞碎邊緣格子時 bid 可能已清成 0，用建築包圍盒補查
      for (const [id, info] of this.gasBuildings.entries()) {
        if (this._distPointToBox(x, y, this._buildingBox(info.b)) <= 42) { bid = id; break; }
      }
    }
    if (!bid || !this.gasBuildings.has(bid)) return false;
    return this.detonateGasBuilding(bid, victim, x, y);
  }

  detonateGasBuilding(bid, triggerVictim = null, hitX = null, hitY = null) {
    const info = this.gasBuildings.get(bid);
    if (!info || info.triggered) return false;
    info.triggered = true;
    this.gasBuildings.delete(bid);

    const g = this.g, owner = info.owner, C = this.cfg(owner || info);
    const box = this._buildingBox(info.b);
    const cx = hitX !== null ? clamp(hitX, box.x0, box.x1) : (box.x0 + box.x1) * 0.5;
    const cy = hitY !== null ? clamp(hitY, box.y0, box.y1) : (box.y0 + box.y1) * 0.5;
    const R = C.nitroGasExplosionRadius || 270;

    // 1. 整棟大樓毀滅級二次爆破（多點破壞促發崩塌）
    const midX = (box.x0 + box.x1) * 0.5;
    const midY = (box.y0 + box.y1) * 0.5;
    const dPow = C.nitroGasDestruct || 165;
    g.world.damageCircle(cx, cy, R * 0.62, dPow, { dirX: 0, dirY: -0.5 });
    g.world.damageCircle(midX, midY, R * 0.58, dPow * 0.9, { dirX: 0, dirY: -0.4 });
    g.world.damageCircle(midX, box.y1 - 24, R * 0.48, dPow, { dirX: 0, dirY: -0.6 });

    // 2. 轟飛爆炸範圍內的對手（或被轟進來的目標），封頂 <= 2600 px/s，蒸發白血
    const targets = new Set();
    if (triggerVictim && !triggerVictim.ko && !sameTeam(triggerVictim, owner)) targets.add(triggerVictim);
    if (owner && owner.opp && !owner.opp.ko) {
      const o = owner.opp;
      if (this._distPointToBox(o.x, o.y - 44, box) <= R * 0.85 || Math.hypot(o.x - cx, (o.y - 44) - cy) <= R) {
        targets.add(o);
      }
    }
    const kb = Math.min(C.nitroBoostCap || 2600, C.nitroGasExplosionKb || 1950);
    for (const tgt of targets) {
      const outX = (tgt.x - midX) !== 0 ? sgn(tgt.x - midX) : (owner ? owner.facing : 1);
      const dx = outX * 0.84, dy = -0.54;
      const dn = Math.hypot(dx, dy) || 1;
      g.applyHit(owner || tgt.opp, tgt, {
        dmg: C.nitroGasExplosionDmg || 82,
        kb, dirX: dx / dn, dirY: dy / dn,
        grade: 3, px: tgt.x, py: tgt.y - 44,
        chargeU: 0.95, destructMult: 4.0,
        evaporateGrey: true, isSkill: true, comboTag: 'GAS DETONATION!',
      });
      if (g.odAddHeat && owner) g.odAddHeat(owner, { grade: 3, chargeU: 1.0 });
    }

    // 3. 炸飛範圍內所有敵方小鬼
    for (const s of g.abilities.shikigami) {
      if (sameTeam(s.owner, owner) || s.hp <= 0) continue;
      if (Math.hypot(s.x - midX, s.y - midY) <= R) {
        s.hp = 0;
        g.fx.ring(s.x, s.y, 4, 52, 0.2, '#fef08a', 3);
      }
    }

    // 4. 毀滅級視聽回饋（克制版：單一重點狀聲詞 + 快收 Tier 3 震動）
    g.impactVfx?.onExplosion(cx, cy, R, 'gas', '#f59e0b');
    this.blasts.push({ x: cx, y: cy, dx: 0, dy: -1, r: 22, maxR: R, t: 0, max: 0.36, kind: 'gas', col: '#f59e0b' });
    g.fx.ring(cx, cy, 18, R, 0.32, '#f59e0b', 6);
    g.fx.ring(cx, cy, 10, R * 0.65, 0.24, '#ffffff', 4);
    g.dustBurst(midX, box.y1, 18, 1.35);
    g.hitstop(0.085, owner ? owner.idx : -1);
    g.cam.shakeTier(3, 0, -1, 18, C.shakeDecay || 0.70);
    g.fx.text(cx, cy - 52, '轟爆!!', 48, '#fef08a', 0.44, { priority: 2, dx: 0, dy: -1 });
    this.sfxDetonate();
    return true;
  }

  // ---------- 每 tick 更新 ----------
  update(dt) {
    const g = this.g;

    // 落地重置空中噴射次數 ＋ 邊衝刺邊蓄能（Kinetic Dash-Charge）與 0.6s 靜止冷卻
    for (const f of g.fighters) {
      if (f.onGround) this.airBoosts.set(f, 0);
      if (!NitroSystem.isNitro(f) || f.ko) continue;
      let rec = this.dashCharge.get(f);
      if (!rec) { rec = { val: 0, idleT: 0, lastX: f.x, lastY: f.y }; this.dashCharge.set(f, rec); }
      const moved = Math.hypot(f.x - rec.lastX, f.y - rec.lastY);
      rec.lastX = f.x; rec.lastY = f.y;
      const spd = Math.hypot(f.vx, f.vy);
      const fastMove = f.state === 'dodge' || this.rockets.has(f) || spd >= 520;
      if (fastMove) {
        rec.val = Math.min(1, rec.val + moved / 360 + dt * 0.45);
        rec.idleT = 0;
        // 高階爆破能量（>= 0.55）直接高速撞上敵人 → 立刻引爆 185px 超大型高壓瓦斯大爆炸！
        const o = f.opp;
        if (rec.val >= 0.55 && o && !o.ko && overlap(f.body(), o.hurtbox()) && this._canHit(o, f)) {
          this.triggerDashOverblast(f);
          continue;
        }
      } else if (spd < 280) {
        rec.idleT += dt;
        if (rec.idleT >= 0.6) {
          rec.val = Math.max(0, rec.val - dt * 1.4);
        }
      }
    }

    // 進行中人肉砲彈體撞判定
    for (const [f, rk] of this.rockets.entries()) {
      rk.t -= dt;
      if (rk.t <= 0 || f.ko || f.launched || f.state === 'hitstun') {
        this.rockets.delete(f);
        continue;
      }
      // 尾焰拖曳微火星
      if (Math.random() < 0.55) {
        const ch = this.getDashCharge(f);
        const col = ch >= 0.78 ? '#e11d48' : ch >= 0.45 ? '#ffffff' : '#fef08a';
        this.embers.push({
          x: f.x + rk.bx * 18 + rnd(-8, 8),
          y: f.y - 44 + rk.by * 18 + rnd(-8, 8),
          vx: rk.bx * rnd(120, 260) + rnd(-50, 50),
          vy: rk.by * rnd(120, 260) + rnd(-50, 50),
          r: rnd(3, 6), t: 0, max: 0.22, col,
        });
      }
      const o = f.opp;
      if (!rk.hit && o && !o.ko && overlap(f.body(), o.hurtbox()) && this._canHit(o, f)) {
        rk.hit = true;
        if (this.getDashCharge(f) >= 0.55) {
          this.triggerDashOverblast(f);
          continue;
        }
        const C = this.cfg(f);
        const sp = Math.hypot(f.vx, f.vy) || 1;
        const kb = Math.min(C.nitroBoostCap || 2600, C.nitroBodyKb || 760);
        g.applyHit(f, o, {
          dmg: C.nitroBodyDmg || 32,
          kb, dirX: f.vx / sp, dirY: Math.min(-0.22, f.vy / sp),
          grade: 2, px: o.x, py: o.y - 44, chargeU: 0.35,
          isSkill: true, comboTag: 'NITRO ROCKET!',
        });
        // 撞人後略微減速方便接空中連段
        f.vx *= 0.45; f.vy = Math.min(f.vy * 0.45, -240);
        this.rockets.delete(f);
      }
    }

    // 瓦斯大樓存續、火星提示、以及被擊飛敵人撞入偵測
    for (const [bid, info] of this.gasBuildings.entries()) {
      info.life -= dt;
      info.pulse += dt * 7.5;
      if (info.life <= 0 || this._buildingIntactCells(info.b) < 4) {
        this.gasBuildings.delete(bid);
        continue;
      }
      const box = this._buildingBox(info.b);
      if (Math.random() < 0.25) {
        this.embers.push({
          x: rnd(box.x0 + 8, box.x1 - 8),
          y: rnd(box.y0 + 8, box.y1 - 8),
          vx: rnd(-20, 20), vy: rnd(-90, -35),
          r: rnd(2.2, 4.5), t: 0, max: 0.45, col: '#f59e0b',
        });
      }
      for (const f of g.fighters) {
        if (!f.launched || f.ko || sameTeam(f, info.owner)) continue;
        const sp = Math.hypot(f.vx, f.vy);
        if (sp >= 420 && this._distPointToBox(f.x, f.y - 44, box) <= 28) {
          this.detonateGasBuilding(bid, f, f.x, f.y - 44);
          break;
        }
      }
    }

    // 視覺爆風與火星更新
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.t += dt;
      b.r = lerp(b.r, b.maxR, clamp(dt * 18, 0, 1));
      if (b.t >= b.max) this.blasts.splice(i, 1);
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.t >= e.max) this.embers.splice(i, 1);
    }
  }

  // ---------- 繪製（世界座標，於 drawProjectiles 之後呼叫） ----------
  draw(ctx) {
    // 0. NITRO 邊衝刺邊蓄能高溫光暈（橘黃 → 熾白 → 紫紅，零 UI 條）
    for (const [f, rec] of this.dashCharge.entries()) {
      if (!f || f.ko || rec.val < 0.12) continue;
      const v = rec.val;
      const col = v >= 0.78 ? '#e11d48' : v >= 0.45 ? '#fef08a' : '#f59e0b';
      const p = 0.5 + 0.5 * Math.sin(this.g.time * (10 + v * 14));
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.35 + v * 0.55;
      ctx.lineWidth = 3 + v * 4;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - 46, 28 + v * 16 + p * 4, 48 + v * 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 1. 瓦斯大樓高溫橘紅脈衝警戒框
    for (const info of this.gasBuildings.values()) {
      const box = this._buildingBox(info.b);
      const w = box.x1 - box.x0, h = box.y1 - box.y0;
      const p = 0.5 + 0.5 * Math.sin(info.pulse);
      const fade = info.life < 2.0 ? clamp(info.life / 2.0, 0.25, 1) : 1;
      ctx.save();
      ctx.fillStyle = `rgba(245, 158, 11, ${(0.08 + p * 0.12) * fade})`;
      ctx.fillRect(box.x0, box.y0, w, h);
      ctx.strokeStyle = `rgba(254, 240, 138, ${(0.45 + p * 0.45) * fade})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(box.x0 + 2, box.y0 + 2, w - 4, h - 4);
      ctx.setLineDash([]);
      // 屋頂中央高壓菱形警戒標記
      const cx = (box.x0 + box.x1) * 0.5, cy = box.y0 - 18 - p * 4;
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#09090d';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx, cy + 11); ctx.lineTo(cx - 11, cy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    if (this.g.impactVfx?.config.enabled) return;
    // 2. 噴射爆風與瓦斯二次大爆炸視覺
    for (const b of this.blasts) {
      const u = clamp(b.t / b.max, 0, 1);
      const a = (1 - u) * (b.kind === 'gas' ? 0.85 : 0.72);
      ctx.save();
      ctx.globalAlpha = a;
      if (b.kind === 'jet') {
        const ang = Math.atan2(b.dy, b.dx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        // 尖銳錐形高壓火舌
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(b.r * 0.95, -b.r * 0.34 * (1 - u * 0.4));
        ctx.lineTo(b.r * 1.15, 0);
        ctx.lineTo(b.r * 0.95, b.r * 0.34 * (1 - u * 0.4));
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(b.r * 0.65, -b.r * 0.16 * (1 - u * 0.4));
        ctx.lineTo(b.r * 0.78, 0);
        ctx.lineTo(b.r * 0.65, b.r * 0.16 * (1 - u * 0.4));
        ctx.closePath(); ctx.fill();
      } else {
        // 瓦斯大爆炸：高對比雙層圓環爆球
        const gRad = ctx.createRadialGradient(b.x, b.y, b.r * 0.12, b.x, b.y, b.r);
        gRad.addColorStop(0, 'rgba(255,255,255,0.95)');
        gRad.addColorStop(0.45, 'rgba(245,158,11,0.78)');
        gRad.addColorStop(1, 'rgba(220,38,38,0)');
        ctx.fillStyle = gRad;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 3. 火星／氣壓蒸氣
    for (const e of this.embers) {
      const a = clamp(1 - e.t / e.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = e.col;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * a, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // ---------- 原生 Web Audio 合成音效 ----------
  _ac() {
    const s = this.g && this.g.sfx;
    return s && s.ac && !s.muted ? s.ac : null;
  }

  sfxBoost(pitch = 1.0) {
    const ac = this._ac();
    if (!ac) return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain); gain.connect(ac.destination);
      osc.start(t); osc.stop(t + 0.19);
    } catch (_) {}
  }

  sfxInfuse() {
    const ac = this._ac();
    if (!ac) return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.22);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain); gain.connect(ac.destination);
      osc.start(t); osc.stop(t + 0.25);
    } catch (_) {}
  }

  sfxDetonate() {
    const ac = this._ac();
    if (!ac) return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(26, t + 0.42);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain); gain.connect(ac.destination);
      osc.start(t); osc.stop(t + 0.46);
    } catch (_) {}
  }
}
