'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 第十位角色流派：凝滯（STASIS）
// 空中時停定身 × 動能向量箭頭蓄電池 × 一鍵引爆核爆
// - 無定格目標時：方向＋點按「術」發射 440px / 2600px/s 金青色凝滯光束
//   （命中敵人／小鬼／浮石／下墜廢墟 → 絕對定格 1.80s；未命中 0.22s 硬直）
// - 定格期間：目標鎖死於 (x, y)，連灌拳腳累積動能向量（箭頭 65~195px 由金→橘→核爆紅）
//   （零全局震動、零速度線、每次命中播放逐次升調的時鐘滴答／音叉共鳴）
// - 有定格目標時：再次點按「術」一鍵引爆（保底 1100、上限 2650、方向鍵 25% 微調；
//   達 5 擊或含蓄力重擊 → 建築貫穿＋蒸發白血；1.80s 超時則 80% 威力＋110px 震開懲罰）
// 數值集中於 config/tuning.json → characters.stasis.ability；F2 面板可即時微調
// =====================================================================
class StasisSystem {
  constructor(g) {
    this.g = g;
    this.beams = new Map(); // owner -> { owner, x, y, prevX, prevY, ux, uy, dist, maxRange }
    this.locks = new Map(); // owner -> { owner, kind, target, x, y, life, max, vx, vy, hits, hasHeavy, rot }
    this.traps = new Map(); // owner -> { owner, x, y, r, life, max, rot }（下 + 術 時停陷阱圈）
    this.flashes = [];      // 碎裂閃光環
  }

  cfg(f) { return getAbilityConfig(f, 'stasis', this.g); }
  static isStasis(f) { return !!f && (f.charId === 'stasis' || f.archetype === 'STASIS'); }

  reset() {
    this.beams.clear();
    this.locks.clear();
    this.traps.clear();
    this.flashes.length = 0;
  }

  clearOwner(f) {
    if (!f) return;
    this.beams.delete(f);
    this.locks.delete(f);
    this.traps.delete(f);
  }

  isFrozen(target) {
    for (const lk of this.locks.values()) {
      if (lk.target === target) return true;
    }
    return false;
  }

  getLockByTarget(target) {
    for (const lk of this.locks.values()) {
      if (lk.target === target) return lk;
    }
    return null;
  }

  // ---------- 統一術式入口（由 abilities.js cast() 呼叫） ----------
  cast(f, u = 0, dirX = 0, dirY = 0) {
    // 已有定格目標 → 一鍵引爆釋放！
    if (this.locks.has(f)) {
      return this.detonate(f, dirX, dirY, false);
    }
    // 地面 下 + 術 → 佈置時停陷阱圈（對手踩入自動凍結！）
    if (f.onGround && dirY > 0.35 && Math.abs(dirX || 0) < 0.5) {
      return this.placeTrap(f);
    }
    // 已有飛行中光束不重複發射
    if (this.beams.has(f)) return { kind: 'stasisBusy' };

    const C = this.cfg(f);
    const dx = (dirX || dirY) ? dirX : (f.facing || 1);
    const dy = (dirX || dirY) ? dirY : 0;
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const ox = f.x + (f.facing || 1) * 18, oy = f.y - 48;
    const beam = {
      owner: f,
      cfg: C,
      x: ox, y: oy, prevX: ox, prevY: oy,
      ux, uy, dist: 0,
      maxRange: C.stasisMaxRange || 440,
    };
    this.beams.set(f, beam);
    this.sfxBeam();
    return { kind: 'stasisBeam', beam };
  }

  // 地面 下 + 術：佈置時停陷阱圈（最多 1 個，踩到敵人／小鬼自動觸發定身）
  placeTrap(f) {
    const g = this.g, C = this.cfg(f);
    const tx = clamp(f.x + (f.facing || 1) * 56, 64, g.world.W - 64);
    const ty = f.y - 8;
    const trap = { owner: f, cfg: C, x: tx, y: ty, r: 76, life: 4.5, max: 4.5, rot: 0 };
    this.traps.set(f, trap);
    g.fx.ring(tx, ty, 8, trap.r, 0.20, '#eab308', 3, { squash: 0.35 });
    this.sfxBeam();
    return { kind: 'stasisTrap', trap };
  }

  // ---------- 凍結期間命中攔截：累加動能向量，目標維持絕對定格 ----------
  onFrozenHit(att, target, h) {
    const lk = this.getLockByTarget(target);
    if (!lk) return false;
    const g = this.g;
    lk.hits++;
    if ((h.chargeU || 0) >= 0.6 || h.isHeavy) lk.hasHeavy = true;

    // 第 6 拳起平滑遞減曲線，防止數值失控
    const scale = lk.hits >= 6 ? 1 / (1 + (lk.hits - 5) * 0.35) : 1.0;
    const dx = h.dirX !== undefined ? h.dirX : (att ? att.facing : 1);
    const dy = h.dirY !== undefined ? h.dirY : -0.12;
    const n = Math.hypot(dx, dy) || 1;
    const addKb = Math.max(220, h.kb || 420) * 0.58 * scale;
    lk.vx += (dx / n) * addKb;
    lk.vy += (dy / n) * addKb;

    // 造成傷害（維持 0 全局震動與 0 速度線）＋ 2~3 幀俐落卡肉 ＋ 推進 Combo
    if (lk.kind === 'fighter' && target && !target.ko) {
      const dmg = Math.max(0, h.dmg || 0);
      target.hp = Math.max(g.playMode === 'practice' ? 1 : 0, target.hp - dmg);
      target.flash = 0.08;
      if (target.markCombat) target.markCombat(true);
      if (att && att.markCombat) att.markCombat(false);
      const tCfg = getFighterConfig(target, g);
      const R = tCfg.combat.regen;
      if (R && dmg > 0) {
        target.recoverableHp = Math.min(tCfg.combat.hp - target.hp, (target.recoverableHp || 0) + dmg * R.greyHealthRatio);
      }
      if (g.registerComboHit) g.registerComboHit(att || lk.owner, target, { dmg, speed: Math.hypot(lk.vx, lk.vy) });
    }
    g.hitstop(2.5 / 60, att ? att.idx : -1);
    g.fx.ring(lk.x, lk.y - (lk.kind === 'fighter' ? 44 : 0), 6, 48 + Math.min(40, lk.hits * 6), 0.16, this._arrowColor(lk), 3);
    this.sfxTick(lk.hits);
    return true;
  }

  // ---------- 解除定格並引爆釋放動能 ----------
  detonate(f, dirX = 0, dirY = 0, isTimeout = false) {
    const lk = this.locks.get(f);
    if (!lk) return null;
    this.locks.delete(f);

    const g = this.g, C = this.cfg(f || lk);
    const tgt = lk.target;
    const cx = lk.x, cy = lk.kind === 'fighter' ? lk.y - 44 : lk.y;
    const maxSpd = C.stasisMaxLaunchSpeed || 2650;
    const pierceHits = Math.max(1, Math.round(C.stasisPierceThresholdHits || 5));

    let vx = lk.vx, vy = lk.vy;
    let rawSp = Math.hypot(vx, vy);
    if (rawSp < 1) {
      vx = (f.facing || 1); vy = -0.15; rawSp = Math.hypot(vx, vy);
    }
    let ux = vx / rawSp, uy = vy / rawSp;

    // 主動引爆時若按住方向鍵 → 25% 權重混入最終發射角度
    if (!isTimeout && (dirX || dirY)) {
      const dn = Math.hypot(dirX, dirY) || 1;
      const w = C.manualSteerWeight ?? 0.25;
      ux = ux * (1 - w) + (dirX / dn) * w;
      uy = uy * (1 - w) + (dirY / dn) * w;
      const un = Math.hypot(ux, uy) || 1;
      ux /= un; uy /= un;
    }

    let finalSp = lk.hits >= 1 ? Math.max(C.minLaunchSpeed || 1100, Math.min(maxSpd, rawSp)) : 320;
    if (isTimeout) finalSp *= (C.timeoutPowerRatio ?? 0.80);
    finalSp = Math.min(maxSpd, finalSp);

    const isOverdrive = !isTimeout && (lk.hits >= pierceHits || lk.hasHeavy);

    if (lk.kind === 'fighter' && tgt && !tgt.ko) {
      tgt.x = lk.x; tgt.y = lk.y;
      tgt.vx = ux * finalSp;
      tgt.vy = uy * finalSp;
      tgt.launched = finalSp >= getFighterConfig(tgt, g).combat.launchThreshold;
      tgt.onGround = false;
      tgt.hitstun = Math.max(tgt.hitstun || 0, 0.55);
      tgt.kbDestructMult = isOverdrive ? 6.0 : 2.4;
      if (isOverdrive && tgt.evaporateGreyHealth) tgt.evaporateGreyHealth();
      if (tgt.setState) tgt.setState(tgt.launched ? 'launched' : 'hitstun');
      if (g.registerComboHit) {
        g.registerComboHit(f, tgt, {
          speed: finalSp,
          tag: isOverdrive ? 'STASIS OVERDRIVE!' : 'KINETIC BURST!',
          isFinisher: isOverdrive,
        });
      }
      if (g.odAddHeat) g.odAddHeat(f, { grade: isOverdrive ? 4 : 3, chargeU: isOverdrive ? 1.0 : 0.65 });
    } else if (lk.kind === 'shikigami' && tgt && tgt.hp > 0) {
      tgt.owner = f;
      tgt.aiState = 'missile';
      tgt.vx = ux * finalSp;
      tgt.vy = uy * finalSp;
    } else if (lk.kind === 'projectile' && tgt) {
      tgt.owner = f;
      tgt.stoneMode = 'DIRECT';
      tgt.vx = ux * finalSp;
      tgt.vy = uy * finalSp;
      tgt.isBatteringRam = isOverdrive;
      tgt.evaporateGrey = isOverdrive;
      tgt.pierce = isOverdrive ? 5 : 2;
      tgt.life = Math.max(tgt.life || 0, 1.5);
    } else if (lk.kind === 'debris' && tgt) {
      // 定格廢墟化為超音速砲彈朝箭頭方向轟飛敵人與小鬼！
      tgt.life = 0;
      g.abilities.projectiles.push({
        owner: f, x: cx, y: cy,
        vx: ux * finalSp, vy: uy * finalSp,
        size: Math.max(28, Math.min(44, (tgt.w || 24) * 1.6)),
        u: isOverdrive ? 0.95 : 0.6,
        isEarthRock: true, stoneMode: 'DIRECT',
        isBatteringRam: isOverdrive, evaporateGrey: isOverdrive,
        dmg: 62 + lk.hits * 8, kb: finalSp,
        life: 1.6, pierce: isOverdrive ? 5 : 2,
        rot: 0, vr: (f.facing || 1) * 14, col: '#eab308',
      });
    }

    // 超時自動釋放（防貪刀懲罰）：半徑 110px 微型時空震波彈開貼臉的凝滯
    if (isTimeout) {
      const tr = C.timeoutWaveRadius || 110;
      if (Math.hypot(f.x - cx, (f.y - 44) - cy) <= tr) {
        const push = sgn(f.x - cx || -f.facing);
        f.vx = push * 640;
        f.vy = -340;
        f.onGround = false;
        f.hitstun = Math.max(f.hitstun || 0, 0.24);
        if (f.setState) f.setState('hitstun');
      }
    }

    // 引爆視聽演出：快收方向震動 + 1800+ px/s 全畫面速度線 + 重點狀聲詞
    this.flashes.push({ x: cx, y: cy, r: 14, maxR: isOverdrive ? 175 : 120, t: 0, max: 0.28, col: this._arrowColor(lk) });
    g.fx.ring(cx, cy, 10, isOverdrive ? 160 : 105, 0.24, '#ffffff', 4.5);
    g.hitstop(isOverdrive ? 0.08 : 0.05, f.idx);
    g.cam.shakeTier(isOverdrive ? 3 : 2, ux, uy, isOverdrive ? 18 : 11, C.shakeDecay || 0.70);
    if (finalSp >= 1800 && g.fx.speedLines) {
      g.fx.speedLines(cx, cy, 0.24, this._arrowColor(lk));
    }
    if (lk.hits >= 1) {
      g.fx.text(cx, cy - 58, isOverdrive ? '轟!!' : '爆!!', isOverdrive ? 48 : 42, this._arrowColor(lk), 0.42, { priority: 2, dx: ux, dy: uy });
    }
    this.sfxDetonate(isOverdrive);
    return { kind: isTimeout ? 'stasisTimeout' : 'stasisDetonate', speed: finalSp, hits: lk.hits, isOverdrive };
  }

  _sweepBeam(b) {
    const g = this.g, f = b.owner, C = this.cfg(f || b);
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - b.prevX, b.y - b.prevY) / 12));

    // 0. 敵方鏡界力場鏡：直接震碎並短暫收招
    if (g.prism && g.prism.mirrors) {
      for (const m of g.prism.mirrors.slice()) {
        if (sameTeam(m.owner, f)) continue;
        for (let s = 1; s <= steps; s++) {
          const px = lerp(b.prevX, b.x, s / steps), py = lerp(b.prevY, b.y, s / steps);
          if (g.prism.distToMirror(px, py, m) <= 22) {
            g.prism.breakMirror(m, true);
            this.beams.delete(f);
            f.hitstun = Math.max(f.hitstun || 0, 0.16);
            return true;
          }
        }
      }
    }

    // 1. 敵方角色（2v2 支援：遍歷所有敵隊角色）
    for (const o of g.fighters) {
      if (sameTeam(f, o) || o.ko) continue;
      const hb = o.hurtbox();
      for (let s = 1; s <= steps; s++) {
        const px = lerp(b.prevX, b.x, s / steps), py = lerp(b.prevY, b.y, s / steps);
        if (px >= hb.x - 10 && px <= hb.x + hb.w + 10 && py >= hb.y - 10 && py <= hb.y + hb.h + 10) {
          this.beams.delete(f);
          // 敵人精準格擋彈開凝滯光束
          const blocking = o.state === 'block' || o.state === 'blockstun';
          if (blocking && (g.time - (o.blockStart || -9)) <= (getFighterConfig(o, g).input.parryWindowSec || 0.24)) {
            g.sfx.parry();
            g.fx.ring(o.x, o.y - 44, 8, 86, 0.22, '#7ff3ff', 4);
            g.fx.text(o.x, o.y - 72, '彈!!', 38, '#7ff3ff', 0.36, { priority: 2, dx: -b.ux, dy: -0.2 });
            return true;
          }
          this._lockTarget(f, 'fighter', o, o.x, o.y);
          return true;
        }
      }
    }

    // 2. 敵方小鬼
    for (const imp of g.abilities.shikigami) {
      if (sameTeam(imp.owner, f) || imp.hp <= 0 || imp.isGiant) continue;
      for (let s = 1; s <= steps; s++) {
        const px = lerp(b.prevX, b.x, s / steps), py = lerp(b.prevY, b.y, s / steps);
        if (Math.hypot(px - imp.x, py - imp.y) <= 32) {
          this.beams.delete(f);
          this._lockTarget(f, 'shikigami', imp, imp.x, imp.y);
          return true;
        }
      }
    }

    // 3. 地葬浮石／投射物
    for (const pr of g.abilities.projectiles) {
      if (pr.stoneMode === 'ORBIT') continue;
      for (let s = 1; s <= steps; s++) {
        const px = lerp(b.prevX, b.x, s / steps), py = lerp(b.prevY, b.y, s / steps);
        if (Math.hypot(px - pr.x, py - pr.y) <= (pr.size || 24) * 0.6 + 14) {
          this.beams.delete(f);
          this._lockTarget(f, 'projectile', pr, pr.x, pr.y);
          return true;
        }
      }
    }

    // 4. 空中下墜或被拋飛的建築廢墟塊（可當定格跳板或砲彈）
    if (g.debris && g.debris.list) {
      for (const d of g.debris.list) {
        if (d.life <= 0 || d.sleep) continue;
        for (let s = 1; s <= steps; s++) {
          const px = lerp(b.prevX, b.x, s / steps), py = lerp(b.prevY, b.y, s / steps);
          if (Math.hypot(px - d.x, py - d.y) <= 28) {
            this.beams.delete(f);
            this._lockTarget(f, 'debris', d, d.x, d.y);
            return true;
          }
        }
      }
    }
    return false;
  }

  _lockTarget(owner, kind, target, x, y) {
    const C = this.cfg(owner);
    const dur = C.stasisDurationSec || 1.80;
    this.locks.set(owner, {
      owner, cfg: C, kind, target, x, y,
      life: dur, max: dur,
      vx: 0, vy: 0, hits: 0, hasHeavy: false, rot: 0,
    });
    if (kind === 'fighter' && target) {
      target.vx = 0; target.vy = 0; target.launched = false;
      target.hitstun = Math.max(target.hitstun || 0, 0.3);
    }
    this.g.fx.ring(x, kind === 'fighter' ? y - 44 : y, 10, 74, 0.22, '#eab308', 4);
    this.sfxLock();
  }

  _arrowColor(lk) {
    if (lk.hits >= 6 || lk.hasHeavy) return '#ef4444'; // 核爆血紅
    if (lk.hits >= 3) return '#f97316';                // 熾烈橘
    return '#eab308';                                  // 時空金
  }

  update(dt) {
    const g = this.g;
    // 1. 飛行中凝滯光束
    for (const [f, b] of this.beams.entries()) {
      if (!f || f.ko) { this.beams.delete(f); continue; }
      const C = this.cfg(f || b);
      const sp = C.beamSpeed || 2600;
      b.prevX = b.x; b.prevY = b.y;
      b.x += b.ux * sp * dt;
      b.y += b.uy * sp * dt;
      b.dist += sp * dt;
      if (this._sweepBeam(b)) continue;
      if (b.dist >= b.maxRange) {
        // 未命中破綻：0.22s 收招硬直
        this.beams.delete(f);
        f.hitstun = Math.max(f.hitstun || 0, C.whiffRecoverySec || 0.22);
        if (f.onGround && f.setState) f.setState('hitstun');
      }
    }

    // 2. 維持定格狀態與超時檢查 ＋ 定格廢墟跳板支援 ＋ 防死鎖
    for (const [f, lk] of this.locks.entries()) {
      const tgt = lk.target;
      // Anti-Softlock：目標消失或陣亡當幀立即解除
      const dead = !f || f.ko || !tgt
        || (lk.kind === 'fighter' && tgt.ko)
        || (lk.kind === 'shikigami' && (tgt.hp <= 0 || !g.abilities.shikigami.includes(tgt)))
        || (lk.kind === 'projectile' && !g.abilities.projectiles.includes(tgt))
        || (lk.kind === 'debris' && (tgt.life <= 0 || !g.debris.list.includes(tgt)));
      if (dead) { this.locks.delete(f); continue; }

      lk.life -= dt;
      lk.rot += dt * (2.6 + lk.hits * 0.55);
      // 絕對靜止鎖死座標
      tgt.x = lk.x; tgt.y = lk.y;
      tgt.vx = 0; tgt.vy = 0;
      if (lk.kind === 'fighter') {
        tgt.launched = false;
        tgt.hitstun = Math.max(tgt.hitstun || 0, 0.22);
      } else if (lk.kind === 'debris' || lk.kind === 'projectile') {
        tgt.life = Math.max(tgt.life || 0, 0.6);
        // 定格廢墟跳板：凝滯本體落在上方可借力起跳！
        if (f.vy >= 0 && Math.abs(f.x - lk.x) <= 44 && Math.abs(f.y - (lk.y - 16)) <= 22) {
          f.y = lk.y - 16; f.vy = 0; f.onGround = true; f.airJumps = 1;
        }
        // 允許凝滯用近戰打中定格石塊／廢墟累積動能向量
        const hb = f.hitbox && f.hitbox();
        if (hb && f.move && !f.move.hitSet.has(tgt) && overlap(hb, { x: lk.x - 26, y: lk.y - 26, w: 52, h: 52 })) {
          f.move.hitSet.add(tgt);
          f.move.hitAny = true;
          this.onFrozenHit(f, tgt, { dmg: 30, kb: 780 + (f.move.chargeU || 0) * 900, dirX: f.facing, dirY: f.move.dirY || -0.14, chargeU: f.move.chargeU || 0, isHeavy: !!(f.move.d && f.move.d.charge) });
        }
      }

      if (lk.life <= 0) {
        this.detonate(f, 0, 0, true);
      }
    }

    // 3. 時停陷阱圈偵測（敵人或敵方小鬼踩入即自動凍結！）
    for (const [f, tr] of this.traps.entries()) {
      if (!f || f.ko) { this.traps.delete(f); continue; }
      tr.life -= dt;
      tr.rot += dt * 2.2;
      if (tr.life <= 0) { this.traps.delete(f); continue; }
      if (this.locks.has(f)) continue;
      let triggered = false;
      const enemies = g.enemiesOf ? g.enemiesOf(f) : (f.opp ? [f.opp] : []);
      for (const e of enemies) {
        if (!e || e.ko || this.isFrozen(e)) continue;
        if (Math.hypot(e.x - tr.x, (e.y - 24) - tr.y) <= tr.r + 22) {
          this._lockTarget(f, 'fighter', e, e.x, e.y);
          this.traps.delete(f);
          triggered = true;
          break;
        }
      }
      if (triggered) continue;
      for (const s of (g.abilities && g.abilities.shikigami ? g.abilities.shikigami : [])) {
        if (!s || s.owner === f || s.hp <= 0 || this.isFrozen(s)) continue;
        if (Math.hypot(s.x - tr.x, s.y - tr.y) <= tr.r + 18) {
          this._lockTarget(f, 'shikigami', s, s.x, s.y);
          this.traps.delete(f);
          break;
        }
      }
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].t += dt;
      if (this.flashes[i].t >= this.flashes[i].max) this.flashes.splice(i, 1);
    }
  }

  // ---------- 繪製（世界座標） ----------
  draw(ctx) {
    // 0. 地面時停陷阱圈（下 + 術）
    for (const tr of this.traps.values()) {
      const fade = clamp(tr.life / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = fade * (0.65 + 0.2 * Math.sin(this.g.time * 10));
      ctx.translate(tr.x, tr.y);
      ctx.strokeStyle = '#eab308'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, tr.r, tr.r * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(0, 0, tr.r * 0.68, tr.r * 0.19, 0, tr.rot, tr.rot + Math.PI * 1.35); ctx.stroke();
      ctx.restore();
    }

    // 1. 飛行中金青色凝滯光束
    for (const b of this.beams.values()) {
      const tx = b.x - b.ux * Math.min(b.dist, 95), ty = b.y - b.uy * Math.min(b.dist, 95);
      ctx.save();
      ctx.strokeStyle = '#eab308'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.restore();
    }

    // 2. 定格目標旋轉雙層幾何框 ＋ 動能向量漸變發光箭頭
    for (const lk of this.locks.values()) {
      const cx = lk.x, cy = lk.kind === 'fighter' ? lk.y - 44 : lk.y;
      const ratio = clamp(lk.life / lk.max, 0, 1);
      const blink = lk.life < 0.45 ? (Math.sin(this.g.time * 42) > 0 ? 1 : 0.35) : 1;
      const frameR = (lk.kind === 'fighter' ? 54 : 34) * (0.72 + 0.28 * ratio);
      const col = this._arrowColor(lk);

      ctx.save();
      ctx.globalAlpha = blink;
      ctx.translate(cx, cy);
      // 外層旋轉金色方形框
      ctx.save();
      ctx.rotate(lk.rot);
      ctx.strokeStyle = '#eab308'; ctx.lineWidth = 3;
      ctx.strokeRect(-frameR, -frameR, frameR * 2, frameR * 2);
      ctx.restore();
      // 內層反向旋轉青金菱形框
      ctx.save();
      ctx.rotate(-lk.rot * 1.4 + Math.PI / 4);
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2;
      ctx.strokeRect(-frameR * 0.72, -frameR * 0.72, frameR * 1.44, frameR * 1.44);
      ctx.restore();

      // 動能累加漸變發光方向箭頭（長度 65 ~ 195 px，震幅隨動能遞增）
      if (lk.hits >= 1) {
        const sp = Math.hypot(lk.vx, lk.vy) || 1;
        const ang = Math.atan2(lk.vy, lk.vx);
        const p = clamp((lk.hits - 1) / 6, 0, 1);
        const len = lerp(65, 195, p);
        const vib = Math.sin(this.g.time * (32 + lk.hits * 12)) * (1.2 + p * 4.5);
        ctx.save();
        ctx.rotate(ang);
        ctx.translate(0, vib);
        ctx.strokeStyle = '#09090d'; ctx.lineWidth = 10; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(len, 0); ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(len, 0); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(len - 4, 0); ctx.stroke();
        // 銳利箭頭尖端
        ctx.fillStyle = col; ctx.strokeStyle = '#09090d'; ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(len + 18, 0);
        ctx.lineTo(len - 8, -13 - p * 5);
        ctx.lineTo(len - 2, 0);
        ctx.lineTo(len - 8, 13 + p * 5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 3. 引爆碎裂閃光環
    for (const fl of this.flashes) {
      const u = clamp(fl.t / fl.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.85;
      ctx.strokeStyle = fl.col; ctx.lineWidth = 5 * (1 - u);
      ctx.beginPath(); ctx.arc(fl.x, fl.y, lerp(fl.r, fl.maxR, u), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- 原生 Web Audio：凝滯光束 / 定身 / 逐次升調時鐘滴答 / 引爆重砲 ----------
  _ac() { const s = this.g && this.g.sfx; return s && s.ac && !s.muted ? s.ac : null; }
  sfxBeam() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(980, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.10);
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.12);
    } catch (_) {}
  }
  sfxLock() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(1240, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.16);
      g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.19);
    } catch (_) {}
  }
  sfxTick(hits = 1) {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      const freq = Math.min(1850, 560 + hits * 115);
      o.type = 'sine'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 1.18, t + 0.06);
      g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.09);
    } catch (_) {}
  }
  sfxDetonate(overdrive = false) {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = overdrive ? 'sawtooth' : 'sine';
      o.frequency.setValueAtTime(overdrive ? 190 : 150, t);
      o.frequency.exponentialRampToValueAtTime(28, t + 0.36);
      g.gain.setValueAtTime(overdrive ? 0.30 : 0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.39);
    } catch (_) {}
  }
}
