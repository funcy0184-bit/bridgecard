'use strict';
// =====================================================================
// 鏡界（PRISM）：斜角加速力場鏡 × 超音速折射
// - 點按「術」：在面前 110px 架一面力場鏡（無方向／前後＝垂直鏡、上＝45° 上折、下＝45° 下折）
// - 長按「術」0.40s 放開：場上所有己方鏡面同時引爆（碎鏡爆裂）
// - 折射採「上一刻位置 → 這一刻位置」的線段掃掠判定，再高速也不會穿鏡漏判
// 數值都在 tuning.json → characters.prism.ability；F2 面板可即時改
// =====================================================================
class PrismSystem {
  constructor(g) {
    this.g = g;
    this.mirrors = [];
    this.prev = new Map();     // 實體 → 這一 tick 開始前的位置（掃掠線段起點）
    this.steer = [];           // 被反打回去的投射物／小鬼：0.2s 朝新目標微修正
    this.flares = [];          // 十字稜光（純視覺）
    this.shards = [];          // 銳角三角碎晶（純視覺）
    this.nextId = 1;
    this.chainN = 0;           // 連續撞鏡計數（音高逐次上揚）
    this.chainT = 0;
    this.lastStealT = -9;
  }

  cfg(f) { return getAbilityConfig(f, 'prism', this.g); }
  static isPrism(f) { return !!f && (f.charId === 'prism' || f.archetype === 'PRISM'); }

  reset() {
    this.mirrors.length = 0;
    this.prev.clear();
    this.steer.length = 0;
    this.flares.length = 0;
    this.shards.length = 0;
    this.chainN = 0; this.chainT = 0;
  }

  // ---------- 架鏡 ----------
  // dirY < 0（上）＝45° 上折鏡；dirY > 0（下）＝45° 下折鏡；其他＝垂直鏡
  placeMirror(f, dirY = 0) {
    const C = this.cfg(f), fc = f.facing || 1;
    const kind = dirY < 0 ? 'up' : dirY > 0 ? 'down' : 'v';
    let nx, ny;
    if (kind === 'up') { nx = -fc / Math.SQRT2; ny = -1 / Math.SQRT2; }
    else if (kind === 'down') { nx = -fc / Math.SQRT2; ny = 1 / Math.SQRT2; }
    else { nx = -fc; ny = 0; }
    const cx = f.x + fc * C.offsetPx;
    const cy = f.y - C.heightPx;
    // 從施放者那側順著面向打進來的東西會被送往哪裡 → 鏡心小箭頭
    const vin = { x: fc, y: 0 };
    const dot = vin.x * nx + vin.y * ny;
    const chev = { x: vin.x - 2 * dot * nx, y: vin.y - 2 * dot * ny };
    const m = {
      id: this.nextId++, owner: f, cfg: C, kind,
      cx, cy, nx, ny, tx: -ny, ty: nx,
      half: C.lengthPx / 2, thick: C.thickPx,
      life: C.prismDurationSec, max: C.prismDurationSec,
      chevX: chev.x, chevY: chev.y,
      lastBounce: new Map(), pulse: 0, born: 0,
    };
    // FIFO：超過上限，最舊的那面碎掉
    const mine = this.mirrors.filter(o => o.owner === f);
    while (mine.length >= Math.max(1, Math.round(C.prismMaxCount))) {
      const old = mine.shift();
      this.breakMirror(old, false);
    }
    this.mirrors.push(m);
    const g = this.g;
    g.fx.ring(cx, cy, 6, C.lengthPx * 0.55, 0.2, f.ch.color, 3, { squash: 0.5 });
    this.sfxPlace();
    return m;
  }

  // 碎鏡（loud=true：被暴力震碎，給玻璃爆裂聲與碎晶）
  breakMirror(m, loud = true) {
    const i = this.mirrors.indexOf(m);
    if (i >= 0) this.mirrors.splice(i, 1);
    this.spawnShards(m.cx, m.cy, loud ? 12 : 5, m.owner.ch.color, loud ? 520 : 260, m);
    if (loud) {
      this.sfxShatter(0.9);
      this.g.fx.ring(m.cx, m.cy, 8, 90, 0.2, '#ffffff', 3);
    }
  }

  // ---------- 碎鏡爆裂（Shatter Nova） ----------
  shatterNova(f) {
    const g = this.g, C = this.cfg(f), o = f.opp, R = C.prismShatterRadius;
    const mine = this.mirrors.filter(m => m.owner === f);
    if (!mine.length) return 0;
    let hitOpp = false;
    for (const m of mine) {
      this.mirrors.splice(this.mirrors.indexOf(m), 1);
      g.impactVfx?.onElement('prism', m.cx, m.cy, f.facing);
      g.fx.ring(m.cx, m.cy, 10, R, 0.26, f.ch.color, 5);
      g.fx.ring(m.cx, m.cy, 6, R * 0.7, 0.2, '#ffffff', 3);
      this.addFlare(m.cx, m.cy, 1.4, f.ch.color);
      this.spawnShards(m.cx, m.cy, 10, f.ch.color, 640, m);
      // 建築震盪破壞（只打建築，不傷自己）
      g.world.damageCircle(m.cx, m.cy, R * 0.55, C.shatterDestruct, { dirX: 0, dirY: -1 });
      // 碎鏡擴散（200px）：範圍內的敵方小鬼直接被震飛化為稜鏡飛彈反砸召喚師！
      for (const s of g.abilities.shikigami) {
        if (sameTeam(s.owner, f) || s.hp <= 0) continue;
        if (Math.hypot(s.x - m.cx, s.y - m.cy) <= R) {
          if (g.abilities.convertImpToBowlingMissile) {
            g.abilities.convertImpToBowlingMissile(f, s, 1600, 0.28);
          } else {
            s.hp = 0;
          }
          g.fx.ring(s.x, s.y, 4, 48, 0.18, '#ffffff', 2.5);
        }
      }
      // 敵人：向外斜上方擊飛（每次爆裂只吃一下）
      if (!hitOpp && o && !o.ko && Math.hypot(o.x - m.cx, (o.y - 44) - m.cy) <= R + 20) {
        hitOpp = true;
        const side = sgn(o.x - m.cx || f.facing);
        const vx = side * C.shatterVx, vy = C.shatterVy;
        g.applyHit(f, o, {
          dmg: C.shatterDmg, kb: Math.hypot(vx, vy), dirX: vx, dirY: vy,
          grade: 2, px: o.x, py: o.y - 44, chargeU: 0.5, isSkill: true, comboTag: 'PRISM NOVA',
        });
      }
    }
    this.sfxShatter(1.1);
    g.cam.shakeTier(2, 0, -1, 10, 0.7);
    if (mine.length >= 2) g.fx.text(f.x, f.y - 120, '碎!!', 42, '#ffffff', 0.42, { priority: 2, dy: -1 });
    return mine.length;
  }

  // ---------- 每 tick：先記位置，物理跑完再掃 ----------
  capture() {
    this.prev.clear();
    if (!this.mirrors.length) return;
    const g = this.g;
    for (const f of g.fighters) this.prev.set(f, { x: f.x, y: f.y - 44 });
    for (const p of g.abilities.projectiles) this.prev.set(p, { x: p.x, y: p.y });
    for (const s of g.abilities.shikigami) this.prev.set(s, { x: s.x, y: s.y });
  }

  update(dt) {
    const g = this.g;
    if (this.chainT > 0) { this.chainT -= dt; if (this.chainT <= 0) this.chainN = 0; }
    for (let i = this.mirrors.length - 1; i >= 0; i--) {
      const m = this.mirrors[i];
      m.life -= dt; m.born += dt;
      if (m.pulse > 0) m.pulse = Math.max(0, m.pulse - dt);
      if (m.life <= 0) { this.breakMirror(m, false); continue; }
    }
    // 被反打的東西：0.2s 微修正朝新目標
    for (let i = this.steer.length - 1; i >= 0; i--) {
      const st = this.steer[i];
      st.t -= dt;
      const e = st.e, tgt = st.owner.opp;
      if (st.t <= 0 || !tgt || tgt.ko) { this.steer.splice(i, 1); continue; }
      const sp = Math.hypot(e.vx, e.vy);
      if (sp < 1) continue;
      const C = this.cfg(st.owner);
      const cur = Math.atan2(e.vy, e.vx);
      const des = Math.atan2((tgt.y - 44) - e.y, tgt.x - e.x);
      const turn = clamp(normAng(des - cur), -C.steerRadPerSec * dt, C.steerRadPerSec * dt);
      e.vx = Math.cos(cur + turn) * sp; e.vy = Math.sin(cur + turn) * sp;
    }
    if (this.mirrors.length) this.sweepAll();
    // 鏡界借鏡衝刺：折角後 0.35s 內撞到敵人＝超音速突襲
    for (const f of g.fighters) {
      if (!(f.prismStrikeT > 0)) continue;
      f.prismStrikeT -= dt;
      const o = f.opp;
      if (o && !o.ko && f.state === 'dodge' && overlap(f.body(), o.hurtbox())) {
        f.prismStrikeT = 0;
        const C = this.cfg(f);
        const sp = Math.hypot(f.vx, f.vy) || 1;
        g.applyHit(f, o, {
          dmg: C.dashStrikeDmg, kb: C.dashStrikeKb, dirX: f.vx / sp, dirY: f.vy / sp - 0.2,
          grade: 3, px: o.x, py: o.y - 44, chargeU: 0.5, isSkill: true, comboTag: 'PRISM BOUNCE',
        });
      }
    }
    for (let i = this.flares.length - 1; i >= 0; i--) { const fl = this.flares[i]; fl.life -= dt; if (fl.life <= 0) this.flares.splice(i, 1); }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt; s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      if (s.life <= 0) this.shards.splice(i, 1);
    }
  }

  sweepAll() {
    const g = this.g, A = g.abilities;
    for (const f of g.fighters) {
      for (const m of this.mirrors.slice()) {
        const self = f === m.owner;
        if (self) {
          if (f.state !== 'dodge') continue;          // 自己只有衝刺時才借鏡折角，走路跳躍完全穿過
        } else if (sameTeam(f, m.owner)) {
          continue;                                   // 2v2：隊友不會被自家鏡子折射
        } else if (!f.launched) {
          if (this.isOverdriveBreaker(f, m)) this.breakMirror(m, true);
          continue;
        }
        if (!self && (f.kbDestructMult || 0) >= 6 && this.crosses(f, m, { x: f.x, y: f.y - 44 }, 26)) {
          this.breakMirror(m, true);   // TRUE OVERDRIVE 轟過來的人：鏡子撐不住
          continue;
        }
        this.tryBounce(f, m, 'fighter');
      }
    }
    for (const p of A.projectiles.slice()) {
      if (p.stoneMode === 'HOVER') continue;
      for (const m of this.mirrors.slice()) {
        if (this.isHeavyBreaker(p) && !sameTeam(p.owner, m.owner)) {
          if (this.crosses(p, m, p, (p.size || 20) * 0.5)) this.breakMirror(m, true);
          continue;
        }
        if (this.tryBounce(p, m, 'projectile')) break;
      }
    }
    for (const s of A.shikigami) {
      if (s.isGiant || s.aiState === 'emerge' || s.hp <= 0) continue;
      for (const m of this.mirrors.slice()) {
        if (sameTeam(s.owner, m.owner) && s.aiState !== 'missile') continue;
        if (this.tryBounce(s, m, 'shikigami')) break;
      }
    }
  }

  // 暴力破鏡：100% 滿蓄招式／滿蓄流星衝撞的本體貼到鏡面
  isOverdriveBreaker(f, m) {
    const full = (f.move && (f.move.chargeU || 0) >= 0.98 && f.state === 'attack') || (f.meteorActive && (f.meteorU || 0) >= 0.98);
    if (!full) return false;
    return this.distToMirror(f.x, f.y - 44, m) <= 60;
  }
  isHeavyBreaker(p) {
    return !!(p.isBatteringRam || (p.isThrowChunk && (p.u || 0) >= 0.95) || p.isOverloaded);
  }

  distToMirror(x, y, m) {
    const rx = x - m.cx, ry = y - m.cy;
    const along = clamp(rx * m.tx + ry * m.ty, -m.half, m.half);
    const px = m.cx + m.tx * along, py = m.cy + m.ty * along;
    return Math.hypot(x - px, y - py);
  }

  // 掃掠判定：上一刻 → 這一刻的運動線段是否穿過（或貼進）鏡面帶；回傳接觸點資訊
  crosses(e, m, cur, r) {
    const p0 = this.prev.get(e);
    if (!p0) return null;
    const band = r + m.thick * 0.5;
    const d0 = (p0.x - m.cx) * m.nx + (p0.y - m.cy) * m.ny;
    const d1 = (cur.x - m.cx) * m.nx + (cur.y - m.cy) * m.ny;
    const mvx = cur.x - p0.x, mvy = cur.y - p0.y;
    const vn = mvx * m.nx + mvy * m.ny;
    if (Math.abs(vn) < 1e-6) return null;
    // 從哪一側進來：起點在帶外看起點，起點已在帶內就看運動方向
    const side = Math.abs(d0) > band ? sgn(d0) : -sgn(vn);
    if (vn * side >= 0) return null;                    // 不是朝鏡面走
    const target = side * band;
    if ((d1 - target) * side > 0) return null;          // 還沒碰到帶
    const t = clamp((d0 - target) / (d0 - d1), 0, 1);
    const hx = p0.x + mvx * t, hy = p0.y + mvy * t;
    const along = (hx - m.cx) * m.tx + (hy - m.cy) * m.ty;
    if (Math.abs(along) > m.half + r * 0.5) return null;
    return { t, hx, hy, side };
  }

  tryBounce(e, m, kind) {
    const g = this.g, C = this.cfg(m.owner || m);
    const now = g.time;
    const last = m.lastBounce.get(e);
    if (last !== undefined && now - last < C.perEntityCdSec) return false;
    const r = kind === 'fighter' ? 26 : kind === 'shikigami' ? 22 * (e.scale || 1) : Math.max(8, (e.size || 20) * 0.5);
    const cur = kind === 'fighter' ? { x: e.x, y: e.y - 44 } : { x: e.x, y: e.y };
    const hit = this.crosses(e, m, cur, r);
    if (!hit) return false;
    m.lastBounce.set(e, now);

    // 智慧獵殺折射：標準向量反射 × 1.50（上限 2600），並混入 35% 朝向敵方本體當前位置的智慧角度修正
    const vx = e.vx, vy = e.vy, inSp = Math.hypot(vx, vy);
    const dot = vx * m.nx + vy * m.ny;
    let ox = vx - 2 * dot * m.nx, oy = vy - 2 * dot * m.ny;
    const on = Math.hypot(ox, oy) || 1;
    ox /= on; oy /= on;
    const owner = m.owner, opp = owner.opp;
    const wAim = C.prismSmartAimWeight ?? 0.35;
    // 被折射的本身就是敵方角色時不瞄（不然是朝自己瞄）；只修正飛石／小鬼的軌跡
    if (e !== owner && kind !== 'fighter' && opp && !opp.ko && wAim > 0) {
      const tx = opp.x - hit.hx, ty = (opp.y - 44) - hit.hy;
      const tl = Math.hypot(tx, ty) || 1;
      ox = ox * (1 - wAim) + (tx / tl) * wAim;
      oy = oy * (1 - wAim) + (ty / tl) * wAim;
      const fl = Math.hypot(ox, oy) || 1;
      ox /= fl; oy /= fl;
    }
    let outSp = inSp * C.prismSpeedMult;
    if (kind === 'fighter' && e !== owner && inSp < C.minLaunchSpeed) outSp = C.floorSpeed;
    if (kind === 'shikigami' && outSp < C.floorSpeed) outSp = C.floorSpeed;
    outSp = Math.min(outSp, C.prismMaxSpeed);
    ox *= outSp; oy *= outSp;
    e.vx = ox; e.vy = oy;
    // 放回接觸點外側一點點（剩下的位移交給下一 tick，避免一幀內又穿回去）
    const px = hit.hx + m.nx * hit.side * 2, py = hit.hy + m.ny * hit.side * 2;
    if (kind === 'fighter') { e.x = px; e.y = py + 44; } else { e.x = px; e.y = py; }
    this.prev.set(e, { x: px, y: py });

    if (kind === 'fighter') {
      if (e === owner) {
        e.dodgeT = Math.max(e.dodgeT, C.dashExtendSec);
        e.prismStrikeT = C.dashStrikeWindowSec;
        if (oy < 0) e.onGround = false;
        if (ox) e.facing = sgn(ox);
      } else {
        e.launched = true; e.onGround = false;
        e.launchT = 0;
        e.hitstun = Math.max(e.hitstun || 0, C.bounceHitstunSec);
        e.prismMirrorHits = (e.prismMirrorHits || 0) + 1;
        const ownerMirrors = this.mirrors.filter(mm => mm.owner === owner).length;
        const dualSonic = ownerMirrors >= 2 && e.prismMirrorHits >= 2;
        if (dualSonic) {
          // 雙鏡共振「音爆貫穿」：閃現高能虹光、賦予建築貫穿屬性並蒸發白血！
          m.pulse = 0.45;
          e.prismPierceT = 1.25;
          e.kbDestructMult = Math.max(e.kbDestructMult || 1, 6.0);
          if (e.evaporateGreyHealth) e.evaporateGreyHealth();
          else e.recoverableHp = 0;
          this.addFlare(hit.hx, hit.hy, 1.8, '#ff5ce6');
          g.fx.ring(hit.hx, hit.hy, 12, 130, 0.3, '#ff5ce6', 5);
          g.fx.text(hit.hx, hit.hy - 56, '貫!!', 46, '#2dd4bf', 0.44, { priority: 2, dx: sgn(ox), dy: -0.2 });
          if (g.registerComboHit) g.registerComboHit(owner, e, { speed: outSp, tag: 'PRISM SONIC', isFinisher: true });
        } else {
          e.kbDestructMult = Math.max(e.kbDestructMult || 1, C.boostDestructMult);
          if (g.registerComboHit) g.registerComboHit(owner, e, { speed: outSp, tag: 'PRISM BOUNCE' });
        }
        e.spinV = sgn(ox || 1) * 16;
        if (e.setState && e.state !== 'launched') e.setState('launched');
        g.odAddHeat(owner, { grade: dualSonic ? 3 : 2, chargeU: dualSonic ? 0.9 : 0.5 });
        if (e.markCombat) e.markCombat(true);
      }
    } else if (kind === 'projectile') {
      if (!sameTeam(e.owner, owner)) {   // 隊友的飛石：只加速、不搶歸屬
        const victim = e.owner;
        e.owner = owner;
        this.steer.push({ e, owner, t: C.steerSec });
        this.reverseFX(owner, victim, e.x, e.y);
      }
      if (!e.prismBoosted) {
        e.prismBoosted = true;
        e.dmg = (e.dmg || 0) * C.boostDmgMult; e.kb = (e.kb || 0) * C.boostDmgMult;
      }
      e.homingT = 0; e.popT = 0;
      e.life = Math.max(e.life || 0, 1.0);
    } else if (kind === 'shikigami') {
      if (!sameTeam(e.owner, owner)) {
        const victim = e.owner;
        e.owner = owner;
        e.life = Math.min(e.life, C.turnedImpLifeSec);
        this.reverseFX(owner, victim, e.x, e.y);
      }
      e.aiState = 'missile';
      e.bounces = 0; e.hitCd = 0;
      e.missilePower = clamp(outSp / 1800, 0.4, 1);
      e.facing = sgn(ox || 1);
      this.steer.push({ e, owner, t: C.steerSec });
    }
    this.refractFX(m, hit.hx, hit.hy, ox, oy, outSp, kind === 'fighter' ? e : null, e === owner);
    return true;
  }

  // 敵方的東西被鏡子反打回去：這就是動能逆轉，交給演出導演（0.5s 內只觸發一次）
  reverseFX(owner, victim, x, y) {
    const g = this.g;
    if (!victim || victim === owner) return;
    if (g.time - this.lastStealT < 0.5) return;
    this.lastStealT = g.time;
    g.odStealHeat(owner, victim, x, y);
  }

  refractFX(m, x, y, vx, vy, sp, fighter, selfDash) {
    const g = this.g, C = this.cfg(m.owner || m);
    const n = Math.hypot(vx, vy) || 1, dx = vx / n, dy = vy / n;
    g.impactVfx?.onElement('prism', x, y, vx, vy);
    m.pulse = 0.18;
    g.hitstop(C.hitstopFrames / 60, fighter ? fighter.idx : -1);
    this.addFlare(x, y, 1, m.owner.ch.color);
    this.spawnShards(x, y, 4, m.owner.ch.color, 380, m);
    const k = clamp((sp - C.floorSpeed) / Math.max(1, C.prismMaxSpeed - C.floorSpeed), 0, 1);
    g.cam.shakeTier(2, dx, dy, lerp(C.shakeMinPx, C.shakeMaxPx, k), C.shakeDecay);
    if (sp >= C.speedLineSpeed) {
      g.fx.speed(x, y, 0.3, 2);
      g.fx.text(x, y - 40, selfDash ? '閃!!' : '折!!', 42, '#ffffff', 0.4, { priority: 2, dx, dy });
    }
    this.chainN = Math.min(this.chainN + 1, 10);
    this.chainT = 1.2;
    this.sfxRefract(this.chainN, k);
  }

  addFlare(x, y, scale, col) { this.flares.push({ x, y, life: 0.16, max: 0.16, scale, col }); }
  spawnShards(x, y, n, col, sp, m) {
    if (this.shards.length > 80) this.shards.splice(0, this.shards.length - 60);
    for (let k = 0; k < n; k++) {
      const a = rnd(Math.PI * 2), v = rnd(sp * 0.4, sp);
      const along = m ? rnd(-m.half, m.half) : 0;
      this.shards.push({
        x: x + (m ? m.tx * along * 0.4 : 0), y: y + (m ? m.ty * along * 0.4 : 0),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
        rot: rnd(Math.PI * 2), vr: rnd(-18, 18), size: rnd(4, 9),
        life: rnd(0.22, 0.42), max: 0.42, col: k % 3 ? '#e6fffb' : col,
      });
    }
  }

  // ---------- 繪製（世界座標） ----------
  draw(ctx) {
    const g = this.g, T = g.time;
    for (const m of this.mirrors) {
      const C = this.cfg(m.owner || m);
      const col = m.owner.ch.color, edge = m.owner.ch.color2 || '#a78bfa';
      const fade = m.life < C.blinkSec ? (Math.sin(T * 26) > 0 ? 0.35 : 0.85) : 1;
      const own = m.owner;
      const charging = own && own.state === 'chargeSkill' && PrismSystem.isPrism(own);
      const ready = charging && (own.chargeT || 0) >= C.shatterHoldSec;
      const jx = charging ? rnd(-1, 1) * (ready ? 2.6 : 1.0) : 0, jy = charging ? rnd(-1, 1) * (ready ? 2.6 : 1.0) : 0;
      const ang = Math.atan2(m.ty, m.tx);
      ctx.save();
      ctx.translate(m.cx + jx, m.cy + jy);
      ctx.rotate(ang);
      ctx.globalAlpha = Math.min(1, m.born * 8) * fade;
      const L = m.half, t = m.thick * 0.5;
      // 雙色折射邊緣（青紫）
      ctx.fillStyle = rgba(edge, 0.35);
      ctx.fillRect(-L, -t - 2, L * 2, 3);
      ctx.fillStyle = rgba(col, 0.35);
      ctx.fillRect(-L, t - 1, L * 2, 3);
      // 鏡身
      ctx.fillStyle = rgba(col, ready ? 0.62 : 0.42 + m.pulse * 1.6);
      ctx.fillRect(-L, -t, L * 2, t * 2);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L, 0); ctx.stroke();
      // 高光掃過
      const sh = ((T * 0.8 + m.id * 0.37) % 1) * 2 - 1;
      ctx.fillStyle = `rgba(255,255,255,${ready ? 0.9 : 0.5})`;
      ctx.fillRect(sh * L - 6, -t, 6, t * 2);
      ctx.restore();
      // 鏡心方向小箭頭（世界座標，指向被彈出去的方向）
      ctx.save();
      ctx.globalAlpha = fade * 0.95;
      ctx.translate(m.cx + jx, m.cy + jy);
      ctx.rotate(Math.atan2(m.chevY, m.chevX));
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.lineJoin = 'miter';
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(4, 0); ctx.lineTo(-3, 6); ctx.stroke();
      ctx.restore();
    }
    if (this.g.impactVfx?.config.enabled) return;
    for (const fl of this.flares) {
      const a = fl.life / fl.max, L = (26 + (1 - a) * 50) * fl.scale;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(fl.x - L, fl.y); ctx.lineTo(fl.x + L, fl.y); ctx.moveTo(fl.x, fl.y - L); ctx.lineTo(fl.x, fl.y + L); ctx.stroke();
      ctx.strokeStyle = fl.col; ctx.lineWidth = 1.2;
      const d = L * 0.5;
      ctx.beginPath(); ctx.moveTo(fl.x - d, fl.y - d); ctx.lineTo(fl.x + d, fl.y + d); ctx.moveTo(fl.x - d, fl.y + d); ctx.lineTo(fl.x + d, fl.y - d); ctx.stroke();
      ctx.restore();
    }
    for (const s of this.shards) {
      ctx.save();
      ctx.globalAlpha = clamp(s.life / s.max, 0, 1);
      ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.fillStyle = s.col;
      ctx.beginPath(); ctx.moveTo(0, -s.size); ctx.lineTo(s.size * 0.45, s.size * 0.6); ctx.lineTo(-s.size * 0.45, s.size * 0.6); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  // ---------- 水晶音效（正弦＋高次泛音、短衰減；連續撞鏡音高逐次上揚） ----------
  sfxRefract(chain, k) {
    const s = this.g.sfx;
    if (!s || !s.ok('prism', 0.03)) return;
    const base = 1320 * Math.pow(2, Math.min(chain - 1, 8) / 12);
    s.tone({ f0: base, f1: base * 0.995, dur: 0.22, type: 'sine', gain: 0.16 + k * 0.06 });
    s.tone({ f0: base * 2.76, f1: base * 2.7, dur: 0.12, type: 'sine', gain: 0.07 });
    s.tone({ f0: base * 5.4, dur: 0.06, type: 'sine', gain: 0.035 });
    s.noise({ dur: 0.04, type: 'highpass', f0: 6000, gain: 0.05 });
  }
  sfxPlace() {
    const s = this.g.sfx;
    if (!s || !s.ok('prismPlace', 0.05)) return;
    s.tone({ f0: 880, f1: 1760, dur: 0.12, type: 'sine', gain: 0.08 });
    s.tone({ f0: 2640, dur: 0.08, type: 'sine', gain: 0.03 });
  }
  sfxShatter(p = 1) {
    const s = this.g.sfx;
    if (!s || !s.ok('prismShatter', 0.04)) return;
    s.noise({ dur: 0.22 * p, type: 'highpass', f0: 3200, f1: 1800, gain: 0.22 * p });
    for (let k = 0; k < 4; k++) s.tone({ f0: 1800 + k * 730, f1: 1500 + k * 600, dur: 0.1 + k * 0.03, type: 'sine', gain: 0.06, delay: k * 0.018 });
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { PrismSystem };
