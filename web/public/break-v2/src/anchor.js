'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 第五位角色流派：鎖魂（ANCHOR）
// 八方向萬物鎖鏈（Omni-Chain）：
//   ‧ 鉤中敵人：0.38s 黃金處置窗口（前／再按術＝突進拉近、後＋攻/術＝過肩重摔、下＋攻/術＝重力拽落）
//   ‧ 鉤中建築：點按＝立體機動高速飛盪（ODM Zip，附撞飛與越頂動能）；長按 0.38s 鉤龜裂樓＝扯樓流星錘
//   ‧ 鉤中小鬼／浮石／廢墟：借物流星錘（Bola Hijack，奪取歸屬權 1750 px/s 反甩）
//   ‧ 內建破綻與防死鎖：空鉤 0.28s 收鏈硬直、敵人 4 幀內精準格擋斷鏈、目標消失當幀安全脫離
// =====================================================================
class AnchorSystem {
  constructor(g) {
    this.g = g;
    this.chains = new Map(); // fighter -> active chain state
  }

  cfg(f) { return getAbilityConfig(f, 'anchor', this.g); }
  static isAnchor(f) { return !!f && (f.charId === 'anchor' || f.archetype === 'ANCHOR'); }

  reset() {
    this.chains.clear();
  }

  clearOwner(f) {
    if (f) this.chains.delete(f);
  }

  hasActive(f) {
    return this.chains.has(f);
  }

  // 出鏈入口：點按或長按術釋放；若正處於 hookEnemy 窗口則視為決定處置
  fire(f, u = 0, dirX = 0, dirY = 0) {
    const existing = this.chains.get(f);
    if (existing) {
      if (existing.state === 'hookEnemy') {
        const tgt = existing.target;
        const far = !tgt || tgt.ko || Math.hypot(tgt.x - f.x, tgt.y - f.y) > (existing.maxRange || 560) || u >= 0.85;
        if (!far) {
          this.resolveEnemyDecision(f, existing, dirX, dirY, true);
          return existing;
        }
        this.chains.delete(f);
      } else {
        return existing;
      }
    }
    const C = this.cfg(f);
    const dx = (dirX || dirY) ? dirX : (f.facing || 1);
    const dy = (dirX || dirY) ? dirY : 0;
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const ox = f.x + f.facing * 14, oy = f.y - 48;
    const isRipHold = (f.skillHoldT || f.chargeT || 0) >= (C.anchorRipChargeSec || 0.38) || u >= 0.85;
    const ch = {
      owner: f,
      cfg: C,
      state: 'shoot', // 'shoot' | 'hookEnemy' | 'reelIn' | 'zip' | 'ripCharge' | 'bola' | 'whiff'
      x: ox, y: oy, prevX: ox, prevY: oy,
      ux, uy,
      dist: 0,
      maxRange: C.anchorMaxRange || 480,
      isRipHold,
      t: 0,
      windowT: 0,
      parryT: 0,
      target: null,
      targetKind: null,
      wallCell: null,
      hitSet: new Set(),
      tense: false,
    };
    this.chains.set(f, ch);
    this.sfxChainShoot();
    return ch;
  }

  // 玩家在 hookEnemy 1.1s 狂暴甩動窗口內輸入方向＋攻/術
  resolveEnemyDecision(f, ch, dirX, dirY, triggered = false) {
    const g = this.g, C = this.cfg(f || ch), o = ch.target;
    if (!o || o.ko) { this.abortChain(f); return; }
    // 1. 後 + 攻/術 → 過肩狂暴重摔（人形拆樓砲彈 1750+ px/s 砸進身後大樓！）
    if (triggered && dirX && dirX === -f.facing) {
      this.finishWhipSlam(f, ch, -f.facing, -0.16);
      return;
    }
    // 2. 下 + 攻/術 → 重力拽落（垂直砸穿地板高彈跳）
    if (triggered && dirY > 0) {
      const dragVy = C.skyDragVy || 1700;
      g.applyHit(f, o, {
        dmg: 68, kb: dragVy, dirX: sgn(o.x - f.x || f.facing) * 0.14, dirY: 1.0,
        grade: 3, px: o.x, py: o.y - 44, chargeU: 0.8, isSkill: true, isThrow: true,
        destructMult: 6.0, evaporateGrey: true, comboTag: 'CHAIN SLAM',
      });
      o.vy = Math.max(o.vy, dragVy);
      o.kbDestructMult = 6.0;
      o.onGround = false;
      g.cam.shakeTier(2, 0, 1, 12, C.shakeDecay || 0.70);
      g.fx.text(o.x, o.y - 60, '摔!!', 42, '#f97316', 0.40, { priority: 2, dx: 0, dy: 1 });
      if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 0.8 });
      this.sfxChainLatch(0.95);
      this.chains.delete(f);
      return;
    }
    // 3. 若已甩擊多次或時間到 → 人形拆樓砲彈終結甩飛；否則突進拉近
    if ((ch.thrashCount || 0) >= 1) {
      this.finishWhipSlam(f, ch, dirX || f.facing, dirY || -0.16);
      return;
    }
    ch.state = 'reelIn';
    ch.t = 0;
    ch.tense = true;
    f.onGround = false;
    g.sfx.whoosh(0.85);
  }

  // 牽引期間狂暴甩擊（左右來回猛甩、重砸地板或甩向高空，沿途撞碎大樓）
  performWhipThrash(f, ch, dx, dy) {
    const g = this.g, w = g.world, C = this.cfg(f || ch), o = ch.target;
    if (!o || o.ko) { this.abortChain(f); return; }
    const sdx = dx || ((ch.thrashCount % 2 === 0) ? f.facing : -f.facing);
    const sdy = dy || 0;
    const len = Math.hypot(sdx, sdy) || 1;
    const ux = sdx / len, uy = sdy / len;
    const tx = clamp(f.x + ux * 115, 64, w.W - 64);
    const ty = clamp(f.y + (uy > 0 ? 0 : uy < 0 ? -125 : -24), getFighterConfig(f, g).physics.ceilY + 80, w.groundY);
    o.x = tx; o.y = ty; o.vx = 0; o.vy = 0;
    o.hitstun = Math.max(o.hitstun || 0, 0.35);
    if (o.setState) o.setState('hitstun');
    // 沿途把牆壁與敵方小鬼直接甩爆
    w.damageCircle(tx, ty - 44, 72, 260, { dirX: ux, dirY: uy });
    for (const imp of g.abilities.shikigami) {
      if (imp.owner !== f && imp.hp > 0 && !imp.isGiant && Math.hypot(imp.x - tx, imp.y - (ty - 44)) <= 84) {
        imp.hp = 0;
        g.fx.ring(imp.x, imp.y, 4, 48, 0.16, '#f97316', 3);
      }
    }
    g.applyHit(f, o, {
      dmg: 24, kb: 260, dirX: ux, dirY: uy,
      grade: 2, px: tx, py: ty - 44, chargeU: 0.35, isSkill: true, comboTag: 'CHAIN WHIP!',
    });
    o.launched = false; o.vx = 0; o.vy = 0;
    ch.x = tx; ch.y = ty - 44;
    ch.thrashCount = (ch.thrashCount || 0) + 1;
    ch.thrashCd = 0.18;
    g.cam.shakeTier(1, ux, uy, 6, C.shakeDecay || 0.70);
    g.fx.ring(tx, ty - 44, 8, 68, 0.18, '#f97316', 3.5);
    this.sfxChainLatch(1.05 + ch.thrashCount * 0.08);
    if (ch.thrashCount >= 3) {
      this.finishWhipSlam(f, ch, ux, Math.min(-0.14, uy));
    }
  }

  // 最後一甩：1750+ px/s 人形拆樓砲彈狠狠砸進大樓（連環貫穿崩塌＋蒸發白血）
  finishWhipSlam(f, ch, dirX, dirY) {
    const g = this.g, C = this.cfg(f || ch), o = ch.target;
    if (!o || o.ko) { this.abortChain(f); return; }
    const throwDir = dirX ? sgn(dirX) : (f.facing || 1);
    const sp = Math.min(2600, C.whipFinishSpeed || C.overheadSlamSpeed || 1750);
    o.x = clamp(f.x + throwDir * 44, 64, g.world.W - 64);
    o.y = Math.min(o.y, f.y - 24);
    g.applyHit(f, o, {
      dmg: 78, kb: sp, dirX: throwDir, dirY: dirY || -0.16,
      grade: 3, px: o.x, py: o.y - 44, chargeU: 0.90, isSkill: true, isThrow: true,
      destructMult: 6.5, evaporateGrey: true, comboTag: 'BUILDING WRECKER!',
    });
    o.kbDestructMult = 6.5;
    g.cam.shakeTier(3, throwDir, -0.15, 16, C.shakeDecay || 0.70);
    g.fx.text(o.x, o.y - 72, '甩爆!!', 46, '#f97316', 0.44, { priority: 2, dx: throwDir, dy: -0.2 });
    g.fx.ring(f.x, f.y - 54, 12, 110, 0.26, '#f97316', 5);
    if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 0.95 });
    this.sfxChainLatch(1.22);
    this.chains.delete(f);
  }

  abortChain(f) {
    const ch = this.chains.get(f);
    if (!ch) return;
    this.chains.delete(f);
    if (f && !f.ko && (f.state === 'anchorZip' || f.state === 'anchorHold')) {
      f.setState(f.onGround ? 'idle' : 'air');
    }
  }

  // 連續線段交點掃描：貫穿小鬼與碎石優先精準刺穿敵方本體！
  sweepHit(ch) {
    const g = this.g, f = ch.owner, w = g.world, C = this.cfg(f || ch);
    const x0 = ch.prevX, y0 = ch.prevY, x1 = ch.x, y1 = ch.y;
    const segDist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(segDist / 12));

    // 0. 敵方力場鏡：直接震碎並收鏈
    if (g.prism && g.prism.mirrors && g.prism.mirrors.length) {
      for (const m of g.prism.mirrors.slice()) {
        if (sameTeam(m.owner, f)) continue;
        for (let s = 1; s <= steps; s++) {
          const px = lerp(x0, x1, s / steps), py = lerp(y0, y1, s / steps);
          if (g.prism.distToMirror(px, py, m) <= 22) {
            g.prism.breakMirror(m, true);
            ch.x = px; ch.y = py;
            this.chains.delete(f);
            return true;
          }
        }
      }
    }

    // 1. 敵方角色（最高優先級）：鎖鏈具備穿透小鬼判定——若敵方本體在射線上，直接貫穿打爆中途小鬼並精準刺穿敵方本體！
    const o = f.opp;
    if (o && !o.ko) {
      const hb = o.hurtbox();
      for (let s = 1; s <= steps; s++) {
        const px = lerp(x0, x1, s / steps), py = lerp(y0, y1, s / steps);
        if (px >= hb.x - 12 && px <= hb.x + hb.w + 12 && py >= hb.y - 12 && py <= hb.y + hb.h + 12) {
          // 貫穿中途擋路小鬼
          for (const imp of g.abilities.shikigami) {
            if (imp.owner !== f && imp.hp > 0 && !imp.isGiant && Math.hypot(imp.x - px, imp.y - py) <= 90) {
              imp.hp = 0;
              g.fx.ring(imp.x, imp.y, 4, 44, 0.16, '#f97316', 2.5);
            }
          }
          ch.x = o.x; ch.y = o.y - 44;
          ch.state = 'hookEnemy';
          ch.target = o;
          ch.targetKind = 'fighter';
          ch.windowT = C.whipDurationSec || 1.10;
          ch.parryT = (C.parryBreakFrames || 4) / 60;
          ch.thrashCount = 0;
          ch.thrashCd = 0.08;
          ch.whipPhase = 0;
          ch.lastDirKey = '';
          ch.tense = true;
          o.hitstun = Math.max(o.hitstun || 0, 0.35);
          o.vx *= 0.2; o.vy *= 0.2;
          if (o.setState && o.state !== 'block' && o.state !== 'blockstun') o.setState('hitstun');
          g.hitstop(3 / 60, o.idx);
          g.fx.ring(o.x, o.y - 44, 6, 56, 0.2, '#f97316', 3.5);
          this.sfxChainLatch(1.0);
          return true;
        }
      }
    }

    // 2. 敵方本體不在射線上時：鉤中敵方小鬼可借物反甩（不影響本體在射線上的穿透刺殺）
    const enemyOnRay = !!(o && !o.ko && (() => {
      const rx = o.x - ch.owner.x, ry = (o.y - 44) - (ch.owner.y - 48);
      const proj = rx * ch.ux + ry * ch.uy;
      if (proj <= 0 || proj > ch.maxRange) return false;
      const perp = Math.abs(rx * (-ch.uy) + ry * ch.ux);
      return perp <= 46;
    })());
    for (const imp of g.abilities.shikigami) {
      if (sameTeam(imp.owner, f) || imp.hp <= 0 || imp.isGiant) continue;
      for (let s = 1; s <= steps; s++) {
        const px = lerp(x0, x1, s / steps), py = lerp(y0, y1, s / steps);
        if (Math.hypot(px - imp.x, py - imp.y) <= 34) {
          if (enemyOnRay) {
            imp.owner = f; imp.aiState = 'missile';
            imp.vx = ch.ux * (C.bolaHijackSpeed || 1850);
            imp.vy = ch.uy * (C.bolaHijackSpeed || 1850) - 80;
            imp.hp = 0;
            g.fx.ring(imp.x, imp.y, 4, 48, 0.16, '#f97316', 2.5);
            break;
          }
          ch.x = imp.x; ch.y = imp.y;
          ch.state = 'bola'; ch.t = 0; ch.tense = true;
          ch.target = imp; ch.targetKind = 'shikigami';
          imp.owner = f; imp.aiState = 'missile'; imp.vx = 0; imp.vy = 0;
          g.fx.ring(imp.x, imp.y, 6, 52, 0.18, '#f97316', 3.5);
          this.sfxChainLatch(1.1);
          return true;
        }
      }
    }

    // 3. 建築物（區分已龜裂 <= 75% 與完整建築）
    for (let s = 1; s <= steps; s++) {
      const px = lerp(x0, x1, s / steps), py = lerp(y0, y1, s / steps);
      const c = Math.floor(px / w.cell), r = Math.floor(py / w.cell);
      if (w.inside(c, r) && r < w.groundRow && w.solidCell(c, r)) {
        const idx = w.idx(c, r);
        const maxHp = w.maxHp[idx] || 1;
        const hpRatio = w.hp[idx] / maxHp;
        const isCracked = hpRatio <= (C.crackedHpRatio || 0.65);
        ch.x = px; ch.y = py;
        ch.wallCell = { c, r, idx, isCracked };
        ch.t = 0;
        if (ch.isRipHold && isCracked) {
          // 長按術鉤中已龜裂建築 → 扯樓流星錘（Building Rip）
          ch.state = 'ripCharge';
          ch.tense = true;
          g.dustBurst(px, py, 10, 0.85);
          g.sfx.crack(0.85);
        } else {
          // 點按鉤中建築（或長按完整建築）→ 立體機動高速飛盪（ODM Zip）
          ch.state = 'zip';
          ch.tense = true;
          ch.wallBlitz = ch.isRipHold && !isCracked;
          f.onGround = false;
        }
        g.fx.ring(px, py, 6, 46, 0.18, '#f97316', 3);
        this.sfxChainLatch(0.9);
        return true;
      }
    }
    return false;
  }

  update(dt) {
    const g = this.g, w = g.world;
    for (const [f, ch] of [...this.chains.entries()]) {
      // 安全防死鎖：施放者被擊飛／倒地／KO 時立刻解除鎖鏈
      if (!f || f.ko || f.launched || f.state === 'knockdown') {
        this.chains.delete(f);
        continue;
      }
      const C = this.cfg(f || ch);
      ch.t += dt;

      if (ch.state === 'shoot') {
        ch.prevX = ch.x; ch.prevY = ch.y;
        const step = (C.chainSpeed || 2400) * dt;
        ch.x += ch.ux * step;
        ch.y += ch.uy * step;
        ch.dist += step;
        if (this.sweepHit(ch)) continue;
        if (ch.dist >= ch.maxRange || ch.x < 16 || ch.x > w.W - 16 || ch.y < 16 || ch.y > w.groundY) {
          // 空鉤收鏈破綻（0.28s 硬直）
          ch.state = 'whiff';
          ch.t = 0;
          const rec = C.anchorWhiffRecoverySec || 0.28;
          f.hitstun = Math.max(f.hitstun || 0, rec);
          f.setState('hitstun');
        }
      } else if (ch.state === 'whiff') {
        const rec = C.anchorWhiffRecoverySec || 0.28;
        const ox = f.x + f.facing * 14, oy = f.y - 48;
        const k = clamp(ch.t / Math.max(0.05, rec * 0.7), 0, 1);
        ch.x = lerp(ch.x, ox, k);
        ch.y = lerp(ch.y, oy, k);
        if (ch.t >= rec) this.chains.delete(f);
      } else if (ch.state === 'hookEnemy') {
        const o = ch.target;
        if (!o || o.ko) { this.abortChain(f); continue; }
        ch.x = o.x; ch.y = o.y - 44;
        // 敵人 4 幀內精準按 L/Shift 格擋 → 直接彈斷鎖鏈並反震鎖魂！
        if (ch.parryT > 0) {
          ch.parryT -= dt;
          const oppBlocking = o.state === 'block' || o.state === 'blockstun' || (o.c && (o.c.held('defend') || o.c.held('dash')));
          if (oppBlocking) {
            f.vx = -sgn(o.x - f.x || f.facing) * 620;
            f.hitstun = 0.34;
            f.setState('hitstun');
            g.sfx.parry();
            g.fx.ring(o.x, o.y - 44, 10, 110, 0.26, '#7ff3ff', 4.5);
            g.fx.text(o.x, o.y - 72, '斷!!', 40, '#7ff3ff', 0.40, { priority: 2, dx: -f.facing, dy: -0.3 });
            if (g.odStealHeat) g.odStealHeat(o, f, o.x, o.y - 44);
            this.chains.delete(f);
            continue;
          }
        }
        // 1.1 秒狂暴甩動牽引（Ragdoll Whip Slam）：連續輸入方向或按 J/K/術即左右狂甩砸地，最後甩爆大樓！
        ch.windowT -= dt;
        ch.thrashCd = Math.max(0, (ch.thrashCd || 0) - dt);
        ch.whipPhase = (ch.whipPhase || 0) + dt * 11;
        // 敵人被鏈條牢牢鎖住跟隨微幅擺盪
        o.hitstun = Math.max(o.hitstun || 0, 0.25);
        o.vx = 0; o.vy = 0;
        const dx = f.c ? f.c.dirX() : 0;
        const dy = f.c ? f.c.dirY() : 0;
        const dirKey = `${dx},${dy}`;
        const atkPress = f.c && (f.c.pressed('attack', false) || f.c.pressed('skill', false));
        const newDir = (dx !== 0 || dy !== 0) && dirKey !== ch.lastDirKey;
        if (ch.thrashCd <= 0 && (atkPress || newDir)) {
          if (f.c) { f.c.pressed('attack', true); f.c.pressed('skill', true); }
          ch.lastDirKey = dirKey;
          this.performWhipThrash(f, ch, dx, dy);
          continue;
        }
        if (ch.windowT <= 0) {
          this.finishWhipSlam(f, ch, dx || f.facing, dy || -0.16);
        }
      } else if (ch.state === 'reelIn') {
        const o = ch.target;
        if (!o || o.ko) { this.abortChain(f); continue; }
        ch.x = o.x; ch.y = o.y - 44;
        const dx = o.x - f.x, dy = (o.y - 44) - (f.y - 44);
        const dist = Math.hypot(dx, dy) || 1;
        const sp = 1850;
        f.vx = (dx / dist) * sp;
        f.vy = (dy / dist) * sp * 0.85;
        f.facing = sgn(dx || f.facing);
        if (dist <= 78 || ch.t >= 0.36) {
          f.vx *= 0.45; f.vy *= 0.35;
          f.setState(f.onGround ? 'idle' : 'air');
          this.chains.delete(f);
        }
      } else if (ch.state === 'zip') {
        // Anti-Softlock：若建築格已被摧毀，當幀立即脫離
        if (ch.wallCell && !w.solidCell(ch.wallCell.c, ch.wallCell.r)) {
          this.abortChain(f);
          continue;
        }
        const dx = ch.x - f.x, dy = ch.y - (f.y - 44);
        const dist = Math.hypot(dx, dy) || 1;
        const zipSp = C.anchorZipSpeed || 1650;
        f.vx = (dx / dist) * zipSp;
        f.vy = (dy / dist) * zipSp;
        f.facing = sgn(dx || f.facing);
        f.onGround = false;
        // 飛盪衝撞攻擊判定：沿途撞飛敵人與敵方小鬼
        const o = f.opp;
        if (o && !o.ko && !ch.hitSet.has(o) && overlap(f.body(), o.hurtbox())) {
          ch.hitSet.add(o);
          g.applyHit(f, o, {
            dmg: ch.wallBlitz ? 62 : 44, kb: ch.wallBlitz ? 1280 : 940,
            dirX: dx / dist, dirY: -0.35, grade: 2, px: o.x, py: o.y - 44,
            chargeU: 0.45, isSkill: true, comboTag: 'ODM ZIP',
          });
        }
        for (const imp of g.abilities.shikigami) {
          if (!sameTeam(imp.owner, f) && imp.hp > 0 && !ch.hitSet.has(imp) && Math.hypot(imp.x - f.x, imp.y - (f.y - 44)) <= 46) {
            ch.hitSet.add(imp);
            imp.vx = (dx / dist) * 1300; imp.vy = -520; imp.hp = 0;
            g.dustBurst(imp.x, imp.y, 5, 0.6);
          }
        }
        // 快抵達牆面外緣 35px 自動平滑解除＋賦予翻越屋頂與空中衝刺動能（絕不嵌入牆體）
        if (dist <= (C.zipStopOffsetPx || 35) + 28 || ch.t >= 0.42) {
          f.vx = sgn(dx || f.facing) * 520;
          f.vy = Math.min(f.vy, -560);
          f.dodgeCd = 0;
          f.airJumps = Math.max(f.airJumps, 1);
          f.setState('air');
          g.fx.ring(f.x, f.y - 44, 8, 56, 0.2, '#f97316', 3);
          this.chains.delete(f);
        }
      } else if (ch.state === 'ripCharge') {
        // Anti-Softlock：建築格提前消失立即脫離
        if (ch.wallCell && !w.solidCell(ch.wallCell.c, ch.wallCell.r)) {
          this.abortChain(f);
          continue;
        }
        if (Math.random() < 0.65) g.dustBurst(ch.x, ch.y, 3, 0.65);
        if (ch.t >= 0.14) {
          this.executeBuildingRip(f, ch);
          this.chains.delete(f);
        }
      } else if (ch.state === 'bola') {
        // Anti-Softlock：檢查目標是否仍存在
        const alive = ch.targetKind === 'shikigami'
          ? (ch.target && ch.target.hp > 0 && g.abilities.shikigami.includes(ch.target))
          : ch.targetKind === 'projectile'
            ? (ch.target && g.abilities.projectiles.includes(ch.target))
            : (ch.target && ch.target.life > 0);
        if (!alive) { this.abortChain(f); continue; }
        // 順勢揮舞半圈（0.12s）後以 1750 px/s 朝敵方本體臉上高速甩出！
        const swingAng = lerp(Math.atan2(ch.y - (f.y - 44), ch.x - f.x), -f.facing * Math.PI * 0.2, clamp(ch.t / 0.12, 0, 1));
        ch.x = f.x + Math.cos(swingAng) * 68;
        ch.y = (f.y - 48) + Math.sin(swingAng) * 48;
        ch.target.x = ch.x; ch.target.y = ch.y;
        if (ch.t >= 0.12) {
          this.releaseBolaHijack(f, ch);
          this.chains.delete(f);
        }
      }
    }
  }

  executeBuildingRip(f, ch) {
    const g = this.g, C = this.cfg(f || ch), o = f.opp;
    const sp = C.ripChunkSpeed || 1600;
    g.world.damageCircle(ch.x, ch.y, 64, 780, { dirX: -ch.ux, dirY: 0 });
    const tx = o ? o.x : f.x + f.facing * 420;
    const ty = o ? o.y - 44 : f.y - 44;
    const dx = tx - ch.x, dy = ty - ch.y, L = Math.hypot(dx, dy) || 1;
    const chunk = {
      owner: f, x: ch.x, y: ch.y,
      vx: (dx / L) * sp, vy: (dy / L) * sp,
      size: 74, u: 0.9,
      isEarthRock: true,
      isBuildingRip: true,
      isBulldozerSlab: true,
      stoneMode: 'DIRECT',
      trailHistory: [],
      dmg: 108, kb: 1680,
      evaporateGrey: true,
      life: 1.6, pierce: 99,
      rot: 0, vr: f.facing * 8,
      col: '#574a40',
    };
    g.abilities.initRockGeometry(chunk);
    g.abilities.projectiles.push(chunk);
    g.sfx.wallBreak(1.0);
    g.cam.shakeTier(3, dx / L, dy / L, 16, C.shakeDecay || 0.70);
    g.dustBurst(ch.x, ch.y, 16, 1.1);
    g.impactVfx?.onElement('chain', ch.x, ch.y, dx, dy);
    g.fx.ring(ch.x, ch.y, 14, 118, 0.28, '#f97316', 5.5);
    g.fx.text(ch.x, ch.y - 60, '扯!!', 46, '#f97316', 0.44, { priority: 2, dx: dx / L, dy: -0.2 });
    if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 0.9 });
  }

  releaseBolaHijack(f, ch) {
    const g = this.g, C = this.cfg(f || ch), o = f.opp;
    const sp = C.bolaHijackSpeed || 1750;
    const tx = o ? o.x : f.x + f.facing * 420;
    const ty = o ? o.y - 44 : f.y - 44;
    const dx = tx - ch.x, dy = ty - ch.y, L = Math.hypot(dx, dy) || 1;
    if (ch.targetKind === 'shikigami') {
      const s = ch.target;
      s.owner = f; s.aiState = 'missile';
      s.isBowling = true; s.evaporateGrey = false;
      s.homingT = 0.22; s.missilePower = 1.0;
      s.vx = (dx / L) * sp; s.vy = (dy / L) * sp;
      s.col = '#f97316'; s.col2 = '#fed7aa';
      s.life = Math.max(s.life, 2.0);
    } else if (ch.targetKind === 'projectile') {
      const p = ch.target;
      p.owner = f; p.stoneMode = 'DIRECT';
      p.vx = (dx / L) * sp; p.vy = (dy / L) * sp;
      p.dmg = Math.max(p.dmg || 45, 76);
      p.kb = Math.max(p.kb || 900, 1420);
      p.life = Math.max(p.life, 1.6);
    } else if (ch.targetKind === 'debris') {
      ch.target.life = 0;
      const rock = {
        owner: f, x: ch.x, y: ch.y,
        vx: (dx / L) * sp, vy: (dy / L) * sp,
        size: 38, u: 0.75,
        isEarthRock: true, isThrowChunk: true, stoneMode: 'DIRECT',
        trailHistory: [], dmg: 76, kb: 1380, life: 1.5, pierce: 2,
        rot: 0, vr: f.facing * 14, col: '#f97316',
      };
      g.abilities.initRockGeometry(rock);
      g.abilities.projectiles.push(rock);
    }
    g.sfx.whoosh(1.0);
    g.fx.ring(ch.x, ch.y, 10, 74, 0.22, '#f97316', 4);
    if (o && g.registerComboHit) g.registerComboHit(f, o, { speed: sp, tag: 'BOLA HIJACK' });
    if (g.odAddHeat) g.odAddHeat(f, { grade: 2, chargeU: 0.65 });
  }

  // 純視覺渲染：高對比鋼鐵鏈節＋發光三角錨頭（繃緊拉扯時呈現熾熱橘白張力光）
  render(ctx) {
    if (!this.chains.size) return;
    for (const [f, ch] of this.chains.entries()) {
      const x0 = f.J && f.J.hn ? f.J.hn.x : f.x + f.facing * 14;
      const y0 = f.J && f.J.hn ? f.J.hn.y : f.y - 48;
      const x1 = ch.x, y1 = ch.y;
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      const hot = ch.tense || ch.state === 'ripCharge' || ch.state === 'hookEnemy';

      ctx.save();
      // 外層深鐵輪廓
      ctx.strokeStyle = '#120d0a';
      ctx.lineWidth = hot ? 9 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

      // 內層熔鐵暗金／熾橘鏈節（虛線段模擬俐落鏈節）
      ctx.strokeStyle = hot ? '#fff3e0' : '#f97316';
      ctx.lineWidth = hot ? 4.5 : 3.2;
      ctx.setLineDash([11, 6]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);

      // 熾熱張力外緣光線
      if (hot) {
        ctx.strokeStyle = 'rgba(249,115,22,0.85)';
        ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }

      // 發光三角錨頭
      ctx.translate(x1, y1);
      ctx.rotate(ang);
      ctx.fillStyle = hot ? '#ffffff' : '#f97316';
      ctx.strokeStyle = '#120d0a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-9, -9);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-9, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 原生 Web Audio 金屬鏈聲（無外部音檔）
  sfxChainShoot() {
    const sfx = this.g.sfx;
    if (!sfx || !sfx.ctx || sfx.ctx.state !== 'running') return;
    try {
      const ac = sfx.ctx, t = ac.currentTime;
      const len = Math.floor(ac.sampleRate * 0.09);
      const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource(); src.buffer = buf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(3400, t); bp.Q.value = 3.2;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp); bp.connect(g); g.connect(sfx.master || ac.destination);
      src.start(t); src.stop(t + 0.095);
    } catch { /* ignore */ }
  }

  sfxChainLatch(pitch = 1.0) {
    const sfx = this.g.sfx;
    if (!sfx || !sfx.ctx || sfx.ctx.state !== 'running') return;
    try {
      const ac = sfx.ctx, t = ac.currentTime;
      for (const [f0, a] of [[1120, 0.12], [1680, 0.08]]) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f0 * pitch, t);
        o.frequency.exponentialRampToValueAtTime(f0 * pitch * 0.72, t + 0.14);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.connect(g); g.connect(sfx.master || ac.destination);
        o.start(t); o.stop(t + 0.16);
      }
    } catch { /* ignore */ }
  }
}
