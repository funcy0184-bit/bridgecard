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

    g.fx.crack(f.x, f.y, 60 + u * 150, f.ch.color2);
    g.fx.ring(f.x, f.y, 12, 80 + u * 160, 0.28, f.ch.color, 4 + u * 4, { squash: 0.28 });
    g.dustBurst(f.x, f.y, 8 + Math.round(u * 12), 0.7 + u * 0.7);
    g.sfx.earthRise(u);
    g.cam.shakeTier(u >= 0.95 ? 3 : u >= 0.5 ? 2 : 1, f.facing, 0);
    if (u >= 0.95) {
      g.cam.zoomPulse(g.tune.camera.fullChargeZoomOut, g.tune.camera.fullChargeZoomSec);
      g.fx.impactFrame(f.x, f.y - 48, g.tune.fx.impactFrameMs / 1000);
      g.fx.text(f.x, f.y - 110, '爆!!', 46, f.ch.color2, 0.44, { priority: 2, dx: f.facing, dy: -0.3 });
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

  // ---------- 1B. 互動 E：拾取投擲（環境碎塊超音速粉碎投擲／把自家小鬼當砲彈擲出） ----------
  throwInteract(f, u, dirX, dirY) {
    const g = this.g, uC = clamp(u || 0, 0, 1), o = f.opp;
    const dxIn = dirX || (o ? sgn(o.x - f.x || f.facing) : f.facing);
    const dyIn = dirY || -0.14;
    // 若身旁有自家小鬼，優先抓起小鬼當活體飛彈投擲！
    const nearMinion = this.findNearestShikigami(f, f.x, f.y - 40, 165);
    if (nearMinion && !nearMinion.isGiant) {
      this.launchShikigamiAsMissile(f, nearMinion, dxIn, dyIn, Math.max(0.5, uC));
      return { kind: 'minionMissile', u: uC };
    }
    // 否則從地面／建築殘骸抓起大塊碎石蓄力投擲
    const bk = g.tune.characters.breaker.allKeyCharge;
    const speed = lerp(bk.throwMinSpeed, bk.throwMaxSpeed, uC);
    const size = lerp(24, 48, uC);
    const n = Math.hypot(dxIn, dyIn) || 1;
    this.projectiles.push({
      owner: f, x: f.x + f.facing * 32, y: f.y - 52,
      vx: (dxIn / n) * speed, vy: (dyIn / n) * speed,
      size, u: uC, isThrowChunk: true,
      dmg: 58 + uC * 92,
      kb: 980 + uC * 1350,
      life: 1.6, pierce: uC >= 0.75 ? 5 : 2,
      rot: rnd(Math.PI * 2), vr: f.facing * (12 + uC * 16),
      col: uC >= 0.75 ? f.ch.color2 : '#8d857d',
    });
    g.sfx.whoosh(0.75 + uC * 0.45);
    g.cam.shakeTier(uC >= 0.85 ? 2 : 1, dxIn, dyIn);
    g.fx.ring(f.x + f.facing * 28, f.y - 52, 8, 52 + uC * 70, 0.22, f.ch.color2, 3.5);
    return { kind: 'throwChunk', u: uC };
  }

  // 把自家小鬼以超高速轟飛變成活體飛彈！
  launchShikigamiAsMissile(f, s, dirX, dirY, powerU = 0.6) {
    const g = this.g, cfg = g.tune.characters.hyakki.ability;
    const n = Math.hypot(dirX, dirY) || 1;
    const sp = cfg.missileSpeed * (0.85 + clamp(powerU, 0, 1) * 0.45);
    s.aiState = 'missile';
    s.vx = (dirX / n) * sp;
    s.vy = (dirY / n) * sp;
    s.facing = sgn(s.vx || f.facing);
    s.bounces = 0;
    s.missilePower = clamp(powerU, 0.3, 1);
    s.life = Math.max(s.life, 2.6);
    s.hitCd = 0;
    g.sfx.hit(2);
    g.cam.shakeTier(powerU >= 0.85 ? 2 : 1, dirX, dirY);
    g.fx.ring(s.x, s.y, 8, 72, 0.22, s.col2, 4);
    g.fx.smear(s.x, s.y, Math.atan2(s.vy, s.vx), 46, 1.4, s.col2, 0.11);
  }

  // ---------- 2. 百鬼之主：百鬼召喚（FIFO 上限 4 隻、自主三態 AI、活體彈珠） ----------
  castHyakki(f, u, dirX) {
    const g = this.g, cfg = g.tune.characters.hyakki.ability, o = f.opp;
    const isGiant = u >= 0.95;
    const count = isGiant ? 1 : u >= 0.75 ? cfg.highCount : u >= 0.5 ? cfg.midCount : cfg.smallCount;
    const scale = isGiant ? 2.4 : lerp(0.85, 1.35, u);

    g.sfx.summon(u);
    g.fx.ring(f.x, f.y - 30, 12, 95 + u * 165, 0.34, f.ch.color, 4 + u * 4);
    g.fx.ring(f.x, f.y - 30, 8, 65 + u * 120, 0.28, f.ch.color2, 3);
    g.cam.shakeTier(isGiant ? 3 : u >= 0.5 ? 2 : 1, f.facing, 0);
    if (isGiant) {
      g.cam.zoomPulse(g.tune.camera.fullChargeZoomOut, g.tune.camera.fullChargeZoomSec);
      g.fx.impactFrame(f.x, f.y - 60, g.tune.fx.impactFrameMs / 1000);
      g.fx.speed(f.x, f.y - 60, 0.42, 3);
      g.fx.text(f.x, f.y - 140, '轟!!', 48, f.ch.color2, 0.44, { priority: 2, dx: f.facing, dy: -0.4 });
      g.sfx.vacuum(0.10, 0.03, 0.14);
    }

    const dir = dirX || f.facing;
    for (let i = 0; i < count; i++) {
      // FIFO 先進先出護欄：超過同時存在上限時，最早那隻化成煙霧消散
      while (this.shikigami.filter(s => s.owner === f).length >= cfg.maxActive) {
        const idx = this.shikigami.findIndex(s => s.owner === f);
        if (idx >= 0) {
          const old = this.shikigami[idx];
          g.fx.ring(old.x, old.y, 6, 46, 0.22, old.col, 2.5);
          g.dustBurst(old.x, old.y, 5, 0.5);
          this.shikigami.splice(idx, 1);
        } else break;
      }
      const role = isGiant ? 'giant' : (i === 0 ? 'flank' : i === 1 ? 'intercept' : 'aerial');
      const spawnX = isGiant
        ? f.x - dir * 55
        : clamp(f.x + dir * (68 + i * 52), 80, g.world.W - 80);
      const spawnY = isGiant ? f.y - 110 : g.world.surfaceY(spawnX, f.y - 120) - 24;
      this.shikigami.push({
        owner: f, role, isGiant, u, scale,
        aiState: isGiant ? 'giant' : 'pursue', // 'pursue' | 'harass' | 'missile' | 'giant'
        x: spawnX, y: spawnY, vx: dir * 160, vy: isGiant ? 0 : -180,
        facing: sgn(o.x - spawnX || dir),
        life: isGiant ? cfg.giantLifeSec : cfg.lifeSec,
        maxLife: isGiant ? cfg.giantLifeSec : cfg.lifeSec,
        attackCd: isGiant ? 0.22 : 0.16 + i * 0.10,
        hitCd: 0,
        strikesLeft: isGiant ? 3 : 99,
        strikeAnim: 0,
        squashT: 0,
        bounces: 0,
        missilePower: 0,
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
    g.cam.shakeTier(isFull ? 3 : u >= 0.5 ? 2 : 1, 0, -1);
    if (isFull) {
      g.cam.zoomPulse(g.tune.camera.fullChargeZoomOut, g.tune.camera.fullChargeZoomSec);
      g.fx.impactFrame(o.x, o.y - 60, g.tune.fx.impactFrameMs / 1000);
      g.fx.speed(o.x, o.y - 60, 0.4, 3);
      g.fx.text(o.x, o.y - 135, '轟!!', 48, f.ch.color, 0.44, { priority: 2, dx: 0, dy: -1 });
      g.sfx.vacuum(0.10, 0.03, 0.14);
    }

    const spawned = [];
    const pred = CombatDirector.predictPos(o, 0.16);

    for (let i = 0; i < count; i++) {
      while (this.pillars.length >= cfg.maxPillars) this.pillars.shift();
      let px, tilt = 0, mode = 'wall';
      if (i === 0 && o.launched && Math.abs(o.vx) > 320) {
        px = clamp(pred.x + sgn(o.vx) * 95, 110, g.world.W - 110);
        mode = 'bounceWall';
        tilt = -sgn(o.vx) * 0.12;
      } else if (i === 0 && o.onGround) {
        px = clamp(o.x + rnd(-12, 12), 110, g.world.W - 110);
        mode = 'launchPillar';
      } else {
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
    // 1. 更新崩壞者碎石彈與 E 鍵粉碎投擲塊
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy += (p.isThrowChunk ? 260 : 420) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.life <= 0 || p.x < 0 || p.x > w.W || p.y > w.H) { this.projectiles.splice(i, 1); continue; }
      const opp = p.owner.opp;
      if (opp && !opp.ko) {
        const hb = opp.hurtbox();
        if (overlap({ x: p.x - p.size * 0.5, y: p.y - p.size * 0.5, w: p.size, h: p.size }, hb)) {
          const sp = Math.hypot(p.vx, p.vy) || 1;
          g.applyHit(p.owner, opp, {
            dmg: p.dmg, kb: p.kb, dirX: p.vx / sp, dirY: p.vy / sp - 0.18,
            grade: p.isThrowChunk ? (p.u >= 0.75 ? 4 : 3) : (p.u >= 0.75 ? 3 : p.u >= 0.4 ? 2 : 1),
            px: p.x, py: p.y, chargeU: p.u, isSkill: true, isThrow: !!p.isThrowChunk,
          });
          if (p.isThrowChunk && p.u >= 0.5) {
            g.fx.text(p.x, p.y - 44, '砸!!', 42, '#ffd36b', 0.42, { priority: 2, dx: p.vx / sp, dy: p.vy / sp });
          }
          g.dustBurst(p.x, p.y, 6, 0.7);
          this.projectiles.splice(i, 1);
          continue;
        }
      }
      if (w.solidAt(p.x, p.y)) {
        const broken = w.damageCircle(p.x, p.y, p.size * (p.isThrowChunk ? 1.45 : 1.15), 110 + p.u * 300, { dirX: sgn(p.vx), dirY: sgn(p.vy) });
        g.dustBurst(p.x, p.y, 5, 0.6);
        g.sfx.crack(0.45 + p.u * 0.4);
        if (p.pierce > 0 && broken > 0) {
          p.pierce--;
          p.vx *= 0.88; p.vy *= 0.88;
        } else {
          this.projectiles.splice(i, 1);
        }
      }
    }

    // 2. 更新百鬼之主式神（三態自主 AI ＋ 騷擾不斷招 ＋ 活體飛彈彈射 ＋ 彈射墊腳石）
    const hCfg = g.tune.characters.hyakki.ability;
    for (let i = this.shikigami.length - 1; i >= 0; i--) {
      const s = this.shikigami[i];
      s.life -= dt;
      if (s.attackCd > 0) s.attackCd -= dt;
      if (s.hitCd > 0) s.hitCd -= dt;
      if (s.strikeAnim > 0) s.strikeAnim = Math.max(0, s.strikeAnim - dt);
      if (s.squashT > 0) s.squashT = Math.max(0, s.squashT - dt);
      if (s.life <= 0 || (s.isGiant && s.strikesLeft <= 0 && s.strikeAnim <= 0)) {
        g.fx.ring(s.x, s.y, 8, 42 * s.scale, 0.22, s.col, 2.5);
        g.dustBurst(s.x, s.y, 4, 0.45);
        this.shikigami.splice(i, 1);
        continue;
      }
      const o = s.owner.opp;
      if (!o || o.ko) continue;

      // (A) 活體飛彈模式：超高速飛行 → 撞敵二次彈射、撞牆彈力球反彈＋衝擊波！
      if (s.aiState === 'missile') {
        s.vy += 320 * dt;
        const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
        const sp = Math.hypot(s.vx, s.vy) || 1;
        // 撞對手
        if (s.hitCd <= 0 && overlap({ x: nx - 28, y: ny - 28, w: 56, h: 56 }, o.hurtbox())) {
          s.hitCd = 0.25;
          g.applyHit(s.owner, o, {
            dmg: hCfg.missileDmg * (0.8 + s.missilePower * 0.6),
            kb: hCfg.missileKb * (0.85 + s.missilePower * 0.55),
            dirX: s.vx / sp, dirY: s.vy / sp - 0.25,
            grade: 3, px: o.x, py: o.y - 44, chargeU: s.missilePower, isSkill: true, isThrow: true,
          });
          g.fx.text(o.x, o.y - 72, '砸!!', 42, s.col2, 0.42, { priority: 2, dx: s.vx / sp, dy: -0.3 });
          g.fx.ring(o.x, o.y - 44, 10, 96, 0.24, s.col2, 4.5);
          s.vx = -s.vx * 0.68; s.vy = -Math.abs(s.vy) * 0.55 - 240;
          s.bounces++;
          if (s.bounces > hCfg.missileMaxBounces) s.aiState = 'pursue';
          continue;
        }
        // 撞牆壁或地面：彈力球反彈＋小型衝擊波＋破牆！
        const hitX = w.solidAt(nx + sgn(s.vx) * 18, s.y);
        const hitY = w.solidAt(s.x, ny + sgn(s.vy) * 18);
        if (hitX || hitY) {
          w.damageCircle(nx, ny, 56, 180 + s.missilePower * 180, { dirX: sgn(s.vx), dirY: sgn(s.vy) });
          g.fx.ring(nx, ny, 8, 84, 0.22, s.col, 4);
          g.dustBurst(nx, ny, 7, 0.75);
          g.sfx.wallBreak(0.55);
          g.cam.shakeTier(sp >= 1100 ? 2 : 1, sgn(s.vx), sgn(s.vy));
          if (hitX) s.vx = -s.vx * 0.84;
          if (hitY) s.vy = -s.vy * 0.78;
          s.bounces++;
          if (s.bounces >= hCfg.missileMaxBounces) {
            s.aiState = 'pursue';
            s.vx *= 0.4; s.vy = -220;
          }
        } else {
          s.x = clamp(nx, 48, w.W - 48);
          s.y = clamp(ny, g.tune.physics.ceilY + 40, w.groundY - 12);
        }
        s.facing = sgn(s.vx || s.facing);
        continue;
      }

      // (B) 巨型式神（100% 滿蓄 K）
      if (s.isGiant) {
        const pred = CombatDirector.predictPos(o, o.launched ? 0.10 : 0.04);
        const tx = pred.x - sgn(o.x - s.owner.x || 1) * 84, ty = pred.y - 72;
        const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1;
        const spd = hCfg.speed * 1.45;
        s.vx = lerp(s.vx, (dx / d) * Math.min(spd, d * 10), Math.min(1, dt * 11));
        s.vy = lerp(s.vy, (dy / d) * Math.min(spd, d * 10), Math.min(1, dt * 11));
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.facing = sgn(o.x - s.x || s.facing);
        if (s.attackCd <= 0 && s.strikesLeft > 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 135) {
          s.strikesLeft--; s.attackCd = 0.55; s.strikeAnim = 0.22;
          const kx = sgn(o.x - s.owner.x || s.owner.facing), ky = -0.18;
          g.applyHit(s.owner, o, {
            dmg: hCfg.giantDmg, kb: hCfg.giantKb, dirX: kx, dirY: ky,
            grade: 4, px: o.x, py: o.y - 44, chargeU: 1, isSkill: true,
          });
          g.fx.smear(s.x, s.y, Math.atan2(ky, kx), 42 * s.scale, 1.3, s.col2, 0.12);
          g.fx.ring(o.x, o.y - 44, 8, 65 * s.scale, 0.22, s.col, 3.5);
          w.damageCircle(o.x, o.y - 44, 110, 420, { dirX: kx, dirY: ky });
          g.fx.text(o.x, o.y - 105, '轟!!', 48, s.col2, 0.44, { priority: 2, dx: kx, dy: ky });
        }
        continue;
      }

      // (C) 一般小鬼：彈射墊腳石（敵人被打飛撞到小鬼 → 壓扁小鬼並把敵人往上彈延長追擊！）
      if (o.launched && s.hitCd <= 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 58) {
        s.squashT = 0.24;
        s.hitCd = 0.35;
        o.vy = Math.min(o.vy, hCfg.springboardVy);
        o.vx *= 0.86;
        o.onGround = false;
        g.fx.ring(s.x, s.y, 6, 58, 0.20, s.col2, 3, { squash: 0.35 });
        g.sfx.whoosh(0.8);
        g.cam.shakeTier(1, 0, -1);
        continue;
      }

      // (D) 自主機動追擊（奔跑、遇牆攀爬／跳上屋頂包夾對手）
      const wantBehind = (o.state === 'block' || o.state === 'blockstun') ? -o.facing * 52 : (s.role === 'flank' ? sgn(o.x - s.owner.x || 1) * 42 : 0);
      const tx = clamp(o.x + wantBehind, 64, w.W - 64);
      const ty = o.y - 34;
      const dx = tx - s.x, dy = ty - s.y;
      const moveDir = Math.abs(dx) > 12 ? sgn(dx) : 0;
      const spd = hCfg.speed * (s.role === 'flank' ? 1.08 : 0.96);
      s.vx = lerp(s.vx, moveDir * spd, Math.min(1, dt * 10));
      // 遇前牆或目標在較高樓層時自動起跳攀爬
      const wallAhead = moveDir !== 0 && w.solidAt(s.x + moveDir * 24, s.y - 6);
      const onFloor = w.solidAt(s.x, s.y + 22);
      if (onFloor) {
        s.vy = Math.min(0, s.vy);
        if (wallAhead || dy < -65) s.vy = -720;
      } else {
        s.vy = Math.min(1100, s.vy + 1800 * dt);
        if (wallAhead && dy < 0) s.vy = Math.min(s.vy, -460); // 攀牆躍上屋頂
      }
      const nx = clamp(s.x + s.vx * dt, 48, w.W - 48);
      if (!w.solidAt(nx + sgn(s.vx) * 16, s.y)) s.x = nx;
      const ny = clamp(s.y + s.vy * dt, g.tune.physics.ceilY + 40, w.groundY - 14);
      if (s.vy > 0 && w.solidAt(s.x, ny + 18)) { s.vy = 0; } else { s.y = ny; }
      s.facing = sgn(o.x - s.x || s.facing);

      // (E) 騷擾不斷招：摸到對手觸發極短微僵直＋減速（Tier 0 零震動、不亂打飛）；若對手正在防禦則繞背破防！
      if (s.attackCd <= 0 && !o.launched && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 62) {
        s.attackCd = 0.65;
        s.strikeAnim = 0.18;
        if (o.state === 'block' || o.state === 'blockstun') {
          // 繞背破防！
          o.hitstun = 0.36;
          o.setState('hitstun');
          o.vx = s.facing * 260;
          g.sfx.hit(2);
          g.cam.shakeTier(1, s.facing, 0);
          g.fx.ring(o.x, o.y - 44, 8, 68, 0.22, '#ffd400', 4);
          g.fx.text(o.x, o.y - 80, '破!!', 36, '#ffd400', 0.38, { priority: 1, dx: s.facing, dy: -0.3 });
        } else {
          // 牽制微僵直＋減速（不打飛、零鏡頭震動）
          o.hp = Math.max(g.playMode === 'practice' ? 1 : 0, o.hp - hCfg.harassDmg);
          o.flash = 0.06;
          o.slowT = Math.max(o.slowT || 0, hCfg.harassSlowSec);
          if (o.canAct() || o.charging()) {
            o.hitstun = Math.max(o.hitstun, hCfg.harassStunSec);
            o.setState('hitstun');
          }
          g.sfx.hit(0);
          g.fx.smear(s.x, s.y, s.facing > 0 ? 0 : Math.PI, 32 * s.scale, 1.1, s.col2, 0.09);
          g.fx.ring(o.x, o.y - 44, 4, 34, 0.16, s.col, 2.5);
        }
      }
    }

    // 3. 更新地葬之王石柱與碰撞反彈
    const eCfg = g.tune.characters.earthking.ability;
    const lowSpd = g.tune.camera.shakeTiers.lowSpeedScrapeThreshold;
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
          const sp = Math.hypot(f.vx, f.vy);
          const normalX = f.x < p.x ? -1 : 1;
          p.hp -= sp * 0.14;
          if (p.hp <= 0) {
            f.vx *= 0.82;
            g.cam.shakeTier(sp >= lowSpd ? 2 : 1, -normalX, 0);
            if (sp >= lowSpd) g.fx.text(p.x, f.y - 60, '碎!!', 38, p.col, 0.40, { priority: 2, dx: -normalX, dy: -0.2 });
          } else {
            f.x = p.x + normalX * (p.w / 2 + f.w / 2 + 2);
            f.vx = normalX * Math.min(g.tune.physics.maxSpeed * 0.85, Math.abs(f.vx) * eCfg.bounceBoost);
            f.vy = Math.min(f.vy - 240, -340);
            f.bounces++;
            g.cam.shakeTier(sp >= lowSpd ? 2 : 1, -normalX, 0);
            g.hitstop(g.tune.hitstopMs.wallMax / 1000);
            g.sfx.wallBreak(0.65);
            g.dustBurst(p.x + normalX * p.w * 0.5, f.y - 44, 10, 0.9);
            g.fx.ring(p.x + normalX * p.w * 0.5, f.y - 44, 8, 86, 0.26, p.col, 4);
            if (sp >= lowSpd) g.fx.text(p.x, f.y - 68, '彈!!', 36, p.col, 0.38, { priority: 1, dx: normalX, dy: -0.3 });
          }
        }
      }
    }
  }
}
