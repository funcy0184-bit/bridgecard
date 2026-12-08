'use strict';
// =====================================================================
// 三名角色專屬 K 術式系統（崩壞者碎石衝擊、百鬼之主召喚協同、地葬之王地脈構築）
// =====================================================================
class AbilitySystem {
  constructor(g) {
    this.g = g;
    this.projectiles = []; // 崩壞者碎石彈
    this.shikigami = [];   // 百鬼之主式神實體
    this.pillars = [];     // 地葬之王岩壁／石柱
  }
  reset() {
    this.projectiles.length = 0;
    this.shikigami.length = 0;
    this.pillars.length = 0;
  }

  // 統一觸發入口：f 釋放 K 術式，u 為蓄力程度 0～1
  cast(f, u, dirX, dirY) {
    const uClamped = clamp(u || 0, 0, 1);
    if (f.charId === 'breaker') return this.castBreaker(f, uClamped, dirX, dirY);
    if (f.charId === 'hyakki') return this.castHyakki(f, uClamped, dirX, dirY);
    if (f.charId === 'earthking') return this.castEarthKing(f, uClamped, dirX, dirY);
    return null;
  }

  // ---------- 1. 崩壞者：碎石衝擊 ----------
  castBreaker(f, u, dirX, dirY) {
    const g = this.g, cfg = g.tune.characters.breaker.ability, o = f.opp;
    const count = Math.round(lerp(cfg.minRocks, cfg.maxRocks, u));
    const speed = lerp(cfg.minSpeed, cfg.maxSpeed, u);
    const baseSize = lerp(cfg.minSize, cfg.maxSize, u);
    const pred = CombatDirector.predictPos(o, 0.14);
    const tx = dirX ? f.x + dirX * 420 : pred.x;
    const ty = dirY ? (f.y - 44) + dirY * 260 : pred.y - 44;

    // 震裂腳下地表並震起周圍殘骸
    g.fx.crack(f.x, f.y, 60 + u * 150, f.ch.color2);
    g.fx.ring(f.x, f.y, 12, 80 + u * 160, 0.28, f.ch.color, 4 + u * 4, { squash: 0.28 });
    g.dustBurst(f.x, f.y, 8 + Math.round(u * 12), 0.7 + u * 0.7);
    g.sfx.earthRise(u);
    g.cam.shake(0.28 + u * 0.55, f.facing, 0);
    if (u >= 0.95) {
      g.fx.impactFrame(f.x, f.y - 48, g.tune.fx.impactFrameMs / 1000);
      g.fx.text(f.x + f.facing * 60, f.y - 120, 'ドゴォォン！！', 44, f.ch.color2, 0.75);
    } else {
      g.fx.text(f.x + f.facing * 45, f.y - 95, u >= 0.5 ? 'ガガッ！' : 'ドッ！', 28 + u * 14, '#fff', 0.5);
    }

    for (let i = 0; i < count; i++) {
      const ox = f.x + f.facing * rnd(18, 64) + rnd(-34, 34);
      const oy = f.y - rnd(14, 78);
      const dx = tx - ox, dy = ty - oy, L = Math.hypot(dx, dy) || 1;
      const spread = (i - (count - 1) / 2) * (0.055 - u * 0.015) + rnd(-0.03, 0.03);
      const ang = Math.atan2(dy / L, dx / L) + spread;
      const sz = baseSize * rnd(0.75, 1.25);
      this.projectiles.push({
        owner: f, x: ox, y: oy,
        vx: Math.cos(ang) * speed * rnd(0.92, 1.08),
        vy: Math.sin(ang) * speed * rnd(0.92, 1.08),
        size: sz, u,
        dmg: cfg.dmgBase * (0.7 + u * 1.45) / Math.sqrt(count * 0.55),
        kb: cfg.kbBase * (0.75 + u * 1.55),
        life: 1.45, pierce: u >= 0.75 ? 3 : u >= 0.5 ? 1 : 0,
        rot: rnd(Math.PI * 2), vr: rnd(-14, 14),
        col: i % 3 === 0 ? f.ch.color2 : '#7a7570',
      });
    }
    return { kind: 'rubble', count, u };
  }

  // ---------- 2. 百鬼之主：百鬼召喚 ----------
  castHyakki(f, u, dirX) {
    const g = this.g, cfg = g.tune.characters.hyakki.ability, o = f.opp;
    const isGiant = u >= 0.95;
    const count = isGiant ? 1 : u >= 0.75 ? cfg.highCount : u >= 0.5 ? cfg.midCount : cfg.smallCount;
    const scale = isGiant ? 2.4 : lerp(0.85, 1.55, u);

    g.sfx.summon(u);
    g.fx.ring(f.x, f.y - 30, 12, 95 + u * 165, 0.34, f.ch.color, 4 + u * 4);
    g.fx.ring(f.x, f.y - 30, 8, 65 + u * 120, 0.28, f.ch.color2, 3);
    g.cam.shake(0.22 + u * 0.55, f.facing, 0);
    if (isGiant) {
      g.fx.impactFrame(f.x, f.y - 60, g.tune.fx.impactFrameMs / 1000);
      g.fx.speed(f.x, f.y - 60, 0.42, 3);
      g.fx.text(f.x, f.y - 165, 'ゴォォォン！！', 48, f.ch.color2, 0.85);
      g.sfx.vacuum(0.10, 0.03, 0.14);
    } else {
      g.fx.text(f.x, f.y - 110, u >= 0.5 ? 'ゾワァッ！' : 'シュッ！', 30 + u * 12, f.ch.color2, 0.55);
    }

    const dir = dirX || f.facing;
    for (let i = 0; i < count; i++) {
      while (this.shikigami.filter(s => s.owner === f).length >= cfg.maxActive) {
        const idx = this.shikigami.findIndex(s => s.owner === f);
        if (idx >= 0) this.shikigami.splice(idx, 1); else break;
      }
      // 決定包夾角色：第 1 隻從側面／敵人背後突擊、第 2 隻空中攔截把人打回玩家面前
      const role = isGiant ? 'giant' : (i === 0 ? 'flank' : i === 1 ? 'intercept' : 'aerial');
      const spawnX = isGiant
        ? f.x - dir * 55
        : role === 'flank'
          ? clamp(o.x + sgn(o.x - f.x || dir) * 145, 90, g.world.W - 90)
          : f.x + dir * (70 + i * 45);
      const spawnY = isGiant ? f.y - 110 : (o.y - 65 - i * 48);
      this.shikigami.push({
        owner: f, role, isGiant, u, scale,
        x: spawnX, y: spawnY, vx: 0, vy: 0,
        facing: sgn(o.x - spawnX || dir),
        life: isGiant ? cfg.giantLifeSec : cfg.lifeSec,
        maxLife: isGiant ? cfg.giantLifeSec : cfg.lifeSec,
        attackCd: isGiant ? 0.22 : 0.14 + i * 0.10,
        strikesLeft: isGiant ? 3 : (u >= 0.5 ? 3 : 2),
        strikeAnim: 0,
        col: f.ch.color, col2: f.ch.color2,
      });
    }
    return { kind: 'shikigami', count, isGiant, u };
  }

  // ---------- 3. 地葬之王：地脈構築 ----------
  castEarthKing(f, u, dirX) {
    const g = this.g, cfg = g.tune.characters.earthking.ability, o = f.opp;
    const isFull = u >= 0.95;
    const count = isFull ? 4 : u >= 0.75 ? 3 : u >= 0.5 ? 2 : 1;

    g.sfx.earthRise(u);
    g.cam.shake(0.32 + u * 0.65, 0, -1);
    if (isFull) {
      g.fx.impactFrame(o.x, o.y - 60, g.tune.fx.impactFrameMs / 1000);
      g.fx.speed(o.x, o.y - 60, 0.4, 3);
      g.fx.text(o.x, o.y - 150, 'ドゴォォォン！！', 50, f.ch.color, 0.85);
      g.sfx.vacuum(0.10, 0.03, 0.14);
    } else {
      g.fx.text(o.x, o.y - 115, u >= 0.5 ? 'ゴゴゴッ！' : 'ズン！', 30 + u * 14, f.ch.color, 0.55);
    }

    const spawned = [];
    const pred = CombatDirector.predictPos(o, 0.16);
    const dir = dirX || sgn(o.x - f.x || f.facing);

    for (let i = 0; i < count; i++) {
      while (this.pillars.length >= cfg.maxPillars) this.pillars.shift();
      let px, tilt = 0, mode = 'wall';
      if (i === 0 && o.launched && Math.abs(o.vx) > 320) {
        // 敵人高速飛行中 → 在飛行路徑前方自動升起反彈岩壁！
        px = clamp(pred.x + sgn(o.vx) * 95, 110, g.world.W - 110);
        mode = 'bounceWall';
        tilt = -sgn(o.vx) * 0.12;
      } else if (i === 0 && o.onGround) {
        // 敵人在地面 → 從腳下升起地柱將其頂飛！
        px = clamp(o.x + rnd(-12, 12), 110, g.world.W - 110);
        mode = 'launchPillar';
      } else {
        // 多座石柱形成連續反彈碰撞路線
        const side = i % 2 === 1 ? 1 : -1;
        px = clamp(o.x + side * (165 + Math.floor(i / 2) * 140), 110, g.world.W - 110);
        mode = 'bounceWall';
        tilt = -side * 0.15;
      }
      const groundY = g.world.surfaceY(px, g.world.groundY - 120);
      const w = Math.round(lerp(42, 74, u) * (isFull ? 1.2 : 1));
      const h = Math.round(lerp(135, 290, u) * (isFull ? 1.25 : 1));
      const pil = {
        owner: f, x: px, baseY: groundY, w, h, curH: 12,
        tilt, mode, u,
        hp: lerp(140, 420, u), maxHp: lerp(140, 420, u),
        life: cfg.pillarLifeSec, riseT: 0, riseSec: cfg.riseSec,
        hitOpp: false, col: f.ch.color, col2: f.ch.color2,
      };
      this.pillars.push(pil);
      spawned.push(pil);
      g.fx.crack(px, groundY, 55 + u * 90, f.ch.color);
      g.dustBurst(px, groundY, 8 + Math.round(u * 10), 0.7 + u * 0.6);
    }
    return { kind: 'pillar', count: spawned.length, isFull, u };
  }

  findNearestPillar(x, y, maxDist = 480) {
    let best = null, bd = maxDist;
    for (const p of this.pillars) {
      const d = Math.hypot(p.x - x, (p.baseY - p.curH * 0.5) - y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  findNearestShikigami(owner, x, y, maxDist = 520) {
    let best = null, bd = maxDist;
    for (const s of this.shikigami) {
      if (s.owner !== owner) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  update(dt) {
    const g = this.g, w = g.world;
    // 1. 更新崩壞者碎石彈
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.life <= 0 || p.x < 0 || p.x > w.W || p.y > w.H) { this.projectiles.splice(i, 1); continue; }
      // 命中對手
      const opp = p.owner.opp;
      if (opp && !opp.ko) {
        const hb = opp.hurtbox();
        if (overlap({ x: p.x - p.size * 0.5, y: p.y - p.size * 0.5, w: p.size, h: p.size }, hb)) {
          const sp = Math.hypot(p.vx, p.vy) || 1;
          g.applyHit(p.owner, opp, {
            dmg: p.dmg, kb: p.kb, dirX: p.vx / sp, dirY: p.vy / sp - 0.18,
            grade: p.u >= 0.75 ? 3 : p.u >= 0.4 ? 2 : 1,
            px: p.x, py: p.y, chargeU: p.u, isSkill: true,
          });
          g.dustBurst(p.x, p.y, 6, 0.7);
          this.projectiles.splice(i, 1);
          continue;
        }
      }
      // 撞建築破壊
      if (w.solidAt(p.x, p.y)) {
        const broken = w.damageCircle(p.x, p.y, p.size * 1.15, 110 + p.u * 260, { dirX: sgn(p.vx), dirY: sgn(p.vy) });
        g.dustBurst(p.x, p.y, 5, 0.6);
        g.sfx.crack(0.45 + p.u * 0.4);
        if (p.pierce > 0 && broken > 0) {
          p.pierce--;
          p.vx *= 0.86; p.vy *= 0.86;
        } else {
          this.projectiles.splice(i, 1);
        }
      }
    }

    // 2. 更新百鬼之主式神協同 AI
    const hCfg = g.tune.characters.hyakki.ability;
    for (let i = this.shikigami.length - 1; i >= 0; i--) {
      const s = this.shikigami[i];
      s.life -= dt;
      if (s.attackCd > 0) s.attackCd -= dt;
      if (s.strikeAnim > 0) s.strikeAnim = Math.max(0, s.strikeAnim - dt);
      if (s.life <= 0 || s.strikesLeft <= 0 && s.strikeAnim <= 0) {
        g.fx.ring(s.x, s.y, 8, 42 * s.scale, 0.22, s.col, 2.5);
        this.shikigami.splice(i, 1);
        continue;
      }
      const o = s.owner.opp;
      if (!o || o.ko) continue;
      // 自動計算攔截／包夾目標點
      const pred = CombatDirector.predictPos(o, o.launched ? 0.10 : 0.04);
      let tx = pred.x, ty = pred.y - 46;
      if (s.role === 'flank') {
        tx = pred.x + sgn(o.x - s.owner.x || 1) * 58;
      } else if (s.role === 'aerial') {
        ty = pred.y - 96;
      } else if (s.role === 'giant') {
        tx = pred.x - sgn(o.x - s.owner.x || 1) * 84;
        ty = pred.y - 72;
      }
      const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1;
      const spd = hCfg.speed * (s.isGiant ? 0.85 : 1.12);
      s.vx = lerp(s.vx, (dx / d) * Math.min(spd, d * 10), Math.min(1, dt * 11));
      s.vy = lerp(s.vy, (dy / d) * Math.min(spd, d * 10), Math.min(1, dt * 11));
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.facing = sgn(o.x - s.x || s.facing);

      // 進入攻擊距離自動協同出擊！
      const reach = s.isGiant ? 135 : 74 * s.scale;
      if (s.attackCd <= 0 && s.strikesLeft > 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < reach) {
        s.strikesLeft--;
        s.attackCd = s.isGiant ? 0.55 : 0.42;
        s.strikeAnim = 0.20;
        // 協同擊飛方向：攔截式神把人打回玩家面前或砸向地面；巨型式神與玩家同方向轟飛穿樓！
        let kx, ky;
        if (s.isGiant) {
          kx = sgn(o.x - s.owner.x || s.owner.facing); ky = -0.18;
        } else if (s.role === 'aerial' && !o.onGround) {
          kx = sgn(s.owner.x - o.x || s.facing) * 0.45; ky = 0.88; // 壓回地面
        } else {
          kx = sgn(s.owner.x - o.x || -s.facing); ky = -0.35; // 把敵人打回玩家面前方便連段！
        }
        const dmg = s.isGiant ? hCfg.giantDmg : hCfg.strikeDmg * (0.85 + s.u * 0.55);
        const kb = s.isGiant ? hCfg.giantKb : hCfg.strikeKb * (0.85 + s.u * 0.65);
        g.applyHit(s.owner, o, {
          dmg, kb, dirX: kx, dirY: ky,
          grade: s.isGiant ? 4 : s.u >= 0.5 ? 2 : 1,
          px: o.x, py: o.y - 44, chargeU: s.isGiant ? 1 : s.u, isSkill: true,
        });
        g.fx.smear(s.x, s.y, Math.atan2(ky, kx), 42 * s.scale, 1.3, s.col2, 0.12);
        g.fx.ring(o.x, o.y - 44, 8, 65 * s.scale, 0.22, s.col, 3.5);
        if (s.isGiant) {
          w.damageCircle(o.x, o.y - 44, 110, 420, { dirX: kx, dirY: ky });
          g.fx.text(o.x, o.y - 125, 'バゴォォン！！', 48, s.col2, 0.75);
        }
      }
    }

    // 3. 更新地葬之王石柱與碰撞反彈
    const eCfg = g.tune.characters.earthking.ability;
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.life -= dt;
      if (p.life <= 0 || p.hp <= 0) {
        g.dustBurst(p.x, p.baseY - p.curH * 0.5, 10, 0.8);
        for (let k = 0; k < 7; k++) g.debris.spawn(p.x + rnd(-p.w * 0.4, p.w * 0.4), p.baseY - rnd(0, p.curH), rnd(10, 22), rnd(10, 18), rnd(-240, 240), rnd(-320, -60), p.col2, 2.5);
        g.sfx.wallBreak(0.6);
        this.pillars.splice(i, 1);
        continue;
      }
      if (p.riseT < p.riseSec) {
        p.riseT = Math.min(p.riseSec, p.riseT + dt);
        p.curH = lerp(12, p.h, easeOut(p.riseT / p.riseSec));
      }
      const box = { x: p.x - p.w / 2, y: p.baseY - p.curH, w: p.w, h: p.curH };
      for (const f of g.fighters) {
        if (f.ko || !overlap(box, f.body())) continue;
        // 剛升起的地柱頂飛對手！
        if (p.riseT < p.riseSec && f !== p.owner && !p.hitOpp) {
          p.hitOpp = true;
          g.applyHit(p.owner, f, {
            dmg: eCfg.slamDmg * (0.8 + p.u * 0.9),
            kb: eCfg.slamKb * (0.85 + p.u * 0.85),
            dirX: p.tilt ? sgn(p.tilt) * 0.55 : sgn(f.x - p.x || 1) * 0.25,
            dirY: -0.92,
            grade: p.u >= 0.75 ? 3 : 2,
            px: f.x, py: f.y - 24, chargeU: p.u, isSkill: true,
          });
          f.vy = Math.min(f.vy, eCfg.launchVy * (0.9 + p.u * 0.35));
          f.onGround = false;
        } else if (f.launched && Math.hypot(f.vx, f.vy) > 420) {
          // 高速被打飛的對手撞上岩壁／石柱 → 強力反彈或打碎！
          const sp = Math.hypot(f.vx, f.vy);
          const normalX = f.x < p.x ? -1 : 1;
          p.hp -= sp * 0.14;
          if (p.hp <= 0) {
            f.vx *= 0.82;
            g.fx.text(p.x, f.y - 60, 'バキィッ！！', 38, p.col, 0.65);
          } else {
            f.x = p.x + normalX * (p.w / 2 + f.w / 2 + 2);
            f.vx = normalX * Math.min(g.tune.physics.maxSpeed * 0.85, Math.abs(f.vx) * eCfg.bounceBoost);
            f.vy = Math.min(f.vy - 240, -340);
            f.bounces++;
            g.cam.shake(0.45, -normalX, 0);
            g.hitstop(g.tune.hitstopMs.wallMax / 1000);
            g.sfx.wallBreak(0.65);
            g.dustBurst(p.x + normalX * p.w * 0.5, f.y - 44, 10, 0.9);
            g.fx.ring(p.x + normalX * p.w * 0.5, f.y - 44, 8, 86, 0.26, p.col, 4);
            g.fx.text(p.x, f.y - 72, 'ドガッ！', 34, p.col, 0.55);
          }
        }
      }
    }
  }
}
