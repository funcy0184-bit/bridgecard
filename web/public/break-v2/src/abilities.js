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
    const o = f.opp;
    // 鏡界（PRISM）：點按架鏡；長按 0.40s 放開且場上有鏡 → 碎鏡爆裂
    if (this.g.prism && typeof PrismSystem !== 'undefined' && PrismSystem.isPrism(f)) {
      const PZ = this.g.prism;
      if ((f.skillHoldT || 0) >= PZ.cfg().shatterHoldSec && PZ.mirrors.some(m => m.owner === f)) return PZ.shatterNova(f);
      // 方向以「放開時還按著的」為準，放開前已鬆開就用「按下術那一刻」的方向（W+K 點按時 W 常常先放）
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return PZ.placeMirror(f, dy);
    }
    // 鎖魂（ANCHOR）：八方向萬物鎖鏈（Omni-Chain）
    if (this.g.anchor && typeof AnchorSystem !== 'undefined' && AnchorSystem.isAnchor(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.anchor.fire(f, uClamped, dirX, dy);
    }
    // 推進（NITRO）：反作用力噴射 × 建築灌氣瓦斯炸彈
    if (this.g.nitro && typeof NitroSystem !== 'undefined' && NitroSystem.isNitro(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.nitro.cast(f, uClamped, dirX, dy);
    }
    // 裂隙（WORMHOLE）：藍橘蟲洞無損傳送 × 空間坍縮
    if (this.g.wormhole && typeof WormholeSystem !== 'undefined' && WormholeSystem.isWormhole(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.wormhole.cast(f, uClamped, dirX, dy);
    }
    // 極性（POLARITY）：磁極標記 × 同極彈射 × 萬物磁吸
    if (this.g.polarity && typeof PolaritySystem !== 'undefined' && PolaritySystem.isPolarity(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.polarity.cast(f, uClamped, dirX, dy);
    }
    // 泰坦（COLOSSUS）：震地重踏 × 2.2x 巨化降臨
    if (this.g.colossus && typeof ColossusSystem !== 'undefined' && ColossusSystem.isColossus(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.colossus.cast(f, uClamped, dirX, dy);
    }
    // 凝滯（STASIS）：空中時停定身 × 動能箭頭核爆
    if (this.g.stasis && typeof StasisSystem !== 'undefined' && StasisSystem.isStasis(f)) {
      const dy = dirY || f.kPressDirY || 0;
      f.kPressDirY = 0;
      return this.g.stasis.cast(f, uClamped, dirX, dy);
    }
    const isEarth = f.charId === 'earthking' || f.archetype === 'EARTH';
    if (isEarth) {
      const ER = getAbilityConfig(f, 'earth', this.g).earthRocks;
      const orbitRocks = this.getOrbitRocks(f);
      const hoverCount = this.projectiles.filter(p => p.owner === f && p.stoneMode === 'HOVER' && !p.barrageArmed).length;
      const hold = f.skillHoldT || f.chargeT || 0;
      // 長按術 >= barrageChargeSec：將剩餘所有護身衛星石（與浮石）一次性朝目標齊射轟炸！
      if ((uClamped > 0 || hold >= ER.barrageChargeSec) && hold >= ER.barrageChargeSec && (orbitRocks.length > 0 || hoverCount > 0)) {
        if (orbitRocks.length > 0) this.fireAllOrbitRocks(f, dirX, dirY, Math.max(uClamped, 0.7));
        if (hoverCount > 0) this.triggerRockBarrage(f);
        return this.castEarthKing(f, uClamped, dirX, dirY);
      }
      // 點按術：空中若有現成懸浮石則遠程鎖定，其餘一律召喚護身衛星石（最多 4 顆 FIFO 環繞角色）
      if (!f.onGround) {
        const remote = this.findClosestRockToEnemy(f);
        if (remote && remote.stoneMode === 'HOVER') {
          this.convertRockToMode(remote, 'AIR_HOMING', uClamped);
          if (f.triggerEarthPose) f.triggerEarthPose('airCast', 0.22, 2.0);
          return this.castEarthKing(f, uClamped, dirX, dirY);
        }
      }
      this.spawnOrbitRock(f);
      if (f.triggerEarthPose) f.triggerEarthPose(f.onGround ? 'stompPull' : 'airCast', 0.22, f.onGround ? 5.0 : 2.0);
      return this.castEarthKing(f, uClamped, dirX, dirY);
    }
    // 非 EARTH 角色維持既有術式分化（不把場上殘骸亂轉為追蹤飛石）
    if (f.onGround) {
      if (o && !o.ko && !o.launched && Math.hypot(o.x - f.x, o.y - f.y) < 118) {
        o.vy = Math.min(o.vy, -620 - uClamped * 220);
        o.onGround = false;
        o.hitstun = Math.max(o.hitstun, 0.28);
      }
    }
    if (f.charId === 'breaker') return this.castBreaker(f, uClamped, dirX, dirY);
    if (f.charId === 'hyakki') return this.castHyakki(f, uClamped, dirX, dirY);
    return null;
  }

  // 生成時預先快取岩塊多邊形（7~9 頂點）、3~5 條裂紋折線與 2~3 顆伴生浮石（嚴禁每幀 Math.random）
  initRockGeometry(rock) {
    if (rock.geo) return rock.geo;
    const nVerts = 7 + Math.floor(Math.random() * 3); // 7 ~ 9 頂點
    const verts = [];
    for (let i = 0; i < nVerts; i++) {
      const baseA = (i / nVerts) * Math.PI * 2;
      const a = baseA + (Math.random() - 0.5) * (Math.PI / nVerts) * 0.55;
      const r = 0.78 + Math.random() * 0.38;
      verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.88 });
    }
    const nCracks = 3 + Math.floor(Math.random() * 3); // 3 ~ 5 條中心往邊緣折線裂紋
    const cracks = [];
    for (let c = 0; c < nCracks; c++) {
      const ang = (c / nCracks) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const midR = 0.36 + Math.random() * 0.22;
      const endR = 0.72 + Math.random() * 0.22;
      const bend = (Math.random() - 0.5) * 0.5;
      cracks.push([
        { x: (Math.random() - 0.5) * 0.14, y: (Math.random() - 0.5) * 0.14 },
        { x: Math.cos(ang + bend) * midR, y: Math.sin(ang + bend) * midR * 0.88 },
        { x: Math.cos(ang) * endR, y: Math.sin(ang) * endR * 0.88 },
      ]);
    }
    const nSat = 2 + Math.floor(Math.random() * 2); // 2 ~ 3 顆伴生碎石
    const satellites = [];
    for (let s = 0; s < nSat; s++) {
      satellites.push({
        ox: (s - (nSat - 1) * 0.5) * 1.15 + (Math.random() - 0.5) * 0.25,
        oy: 0.95 + Math.random() * 0.45,
        r: 0.14 + Math.random() * 0.10,
        phase: Math.random() * Math.PI * 2,
        speed: 4.0 + Math.random() * 2.5,
      });
    }
    rock.geo = {
      verts,
      shadowStart: Math.floor(nVerts * 0.35),
      cracks,
      satellites,
      glintTilt: (12 * Math.PI) / 180,
    };
    return rock.geo;
  }

  // FIFO 浮石控場：單一角色同時在場活躍浮石／地葬石上限為 4 顆，超過則最早生成的崩解為無害塵土
  enforceRockFifo(owner) {
    const ER = getAbilityConfig(owner, 'earth', this.g).earthRocks;
    const cap = ER ? ER.maxHoverRocks : 4;
    const owned = [];
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i].owner === owner && this.projectiles[i].isEarthRock) owned.push(i);
    }
    while (owned.length >= cap) {
      const idx = owned.shift();
      const old = this.projectiles[idx];
      this.g.dustBurst(old.x, old.y, 6, 0.55);
      this.projectiles.splice(idx, 1);
      for (let k = 0; k < owned.length; k++) if (owned[k] > idx) owned[k]--;
    }
  }

  // 空手拔岩：生成一顆上升 130px 後懸浮 1.8s 的地葬浮石（鏡頭震動 = 0）
  spawnHoverRock(owner, x, y) {
    const g = this.g, eCfg = getAbilityConfig(owner, 'earth', g), ER = eCfg.earthRocks;
    this.enforceRockFifo(owner);
    const rock = {
      owner, cfg: eCfg, x, y, vx: 0, vy: -1150,
      size: 34, u: 0.25,
      isEarthRock: true,
      stoneMode: 'HOVER',
      hoverTargetY: y - ER.pullLiftPx,
      hoverT: ER.rockHoverDuration,
      barrageArmed: false, barrageDelay: 0,
      popT: 0, homingT: 0, locked: false, lockFlash: 0, lockFlashMax: 0.14,
      trailHistory: [], impBoosted: false, isOverloaded: false, isBatteringRam: false,
      dmg: 44, kb: 820,
      life: ER.rockHoverDuration + 0.35,
      pierce: 2, rot: rnd(Math.PI * 2), vr: owner.facing * 1.4,
      col: '#786c60',
    };
    this.initRockGeometry(rock);
    this.projectiles.push(rock);
    if (owner.triggerEarthPose) owner.triggerEarthPose('stompPull', 0.26, 7.5);
    g.impactVfx?.onElement('stone', owner.x, owner.y);
    g.fx.crack(owner.x, owner.y, 52, '#f4b938');
    g.dustBurst(x, y, 6, 0.6);
    g.sfx.earthRise(0.25);
    return rock;
  }

  // ---------- 地葬操岩（EARTH）護身衛星石（最多 4 顆 FIFO 環繞角色） ----------
  getOrbitRocks(owner) {
    return this.projectiles.filter(p => p.owner === owner && p.isEarthRock && p.stoneMode === 'ORBIT');
  }

  _redistributeOrbitAngles(owner) {
    const list = this.getOrbitRocks(owner);
    const n = list.length || 1;
    for (let i = 0; i < list.length; i++) {
      list[i].orbitPhase = (i / n) * Math.PI * 2;
    }
  }

  spawnOrbitRock(owner) {
    const g = this.g, eCfg = getAbilityConfig(owner, 'earth', g), ER = eCfg.earthRocks;
    const maxOrbit = Math.max(1, Math.round(ER.maxHoverRocks || 4));
    const mine = this.getOrbitRocks(owner);
    while (mine.length >= maxOrbit) {
      const old = mine.shift();
      const idx = this.projectiles.indexOf(old);
      if (idx >= 0) this.projectiles.splice(idx, 1);
    }
    const rock = {
      owner,
      cfg: eCfg,
      x: owner.x + (owner.facing || 1) * 58,
      y: owner.y - 46,
      vx: 0, vy: 0,
      size: 28, u: 0.35,
      isEarthRock: true,
      stoneMode: 'ORBIT',
      orbitRadius: 62,
      orbitSpeed: 4.4,
      orbitPhase: 0,
      orbitClock: g.time || 0,
      hoverT: 12.0,
      barrageArmed: false, barrageDelay: 0,
      popT: 0, homingT: 0, locked: false, lockFlash: 0, lockFlashMax: 0.14,
      trailHistory: [], impBoosted: false, isOverloaded: false, isBatteringRam: false,
      dmg: 46, kb: 780,
      life: 12.0,
      pierce: 2, rot: rnd(Math.PI * 2), vr: (owner.facing || 1) * 3.2,
      col: '#8c7e6e',
    };
    this.initRockGeometry(rock);
    this.projectiles.push(rock);
    this._redistributeOrbitAngles(owner);
    g.fx.ring(owner.x, owner.y - 46, 12, 72, 0.20, '#f4b938', 3);
    g.sfx.earthRise(0.28);
    return rock;
  }

  // 消耗 1 顆衛星石（抵消敵方輕擊或撞爆敵方小鬼）
  consumeOrbitRock(owner) {
    const list = this.getOrbitRocks(owner);
    if (!list.length) return false;
    const rock = list[0];
    const idx = this.projectiles.indexOf(rock);
    if (idx >= 0) this.projectiles.splice(idx, 1);
    this._redistributeOrbitAngles(owner);
    this.g.fx.ring(rock.x, rock.y, 8, 62, 0.20, '#f4b938', 3.5);
    this.g.dustBurst(rock.x, rock.y, 6, 0.65);
    this.g.sfx.crack(0.75);
    return true;
  }

  // 普攻 J1/J2/J3 聯動：每揮一拳自動砸射 1 顆衛星石（1550 px/s）
  fireOneOrbitRock(owner, dirX = 0, dirY = 0) {
    const list = this.getOrbitRocks(owner);
    if (!list.length) return null;
    const rock = list[0];
    const g = this.g, o = owner.opp;
    let dx = dirX || owner.facing || 1;
    let dy = dirY || 0;
    if (!dirX && !dirY && o && !o.ko) {
      const tx = o.x - rock.x, ty = (o.y - 44) - rock.y;
      if (tx * (owner.facing || 1) > -20) { dx = tx; dy = ty; }
    }
    const n = Math.hypot(dx, dy) || 1;
    const sp = 1550;
    rock.stoneMode = 'DIRECT';
    rock.vx = (dx / n) * sp;
    rock.vy = (dy / n) * sp;
    rock.dmg = 44;
    rock.kb = 740;
    rock.life = 1.4;
    rock.pierce = 2;
    rock.lockFlash = 0.12;
    this._redistributeOrbitAngles(owner);
    g.fx.ring(rock.x, rock.y, 6, 42, 0.14, '#f4b938', 2.5);
    return rock;
  }

  // 蓄力 K 或長按術聯動：將剩餘全部衛星石一次性齊射轟炸！
  fireAllOrbitRocks(owner, dirX = 0, dirY = 0, u = 0.7) {
    const list = this.getOrbitRocks(owner);
    if (!list.length) return 0;
    const g = this.g, o = owner.opp;
    const sp = Math.min(2400, 1850 + u * 400);
    let fired = 0;
    for (let i = 0; i < list.length; i++) {
      const rock = list[i];
      let dx = dirX || owner.facing || 1;
      let dy = dirY || 0;
      if (!dirX && !dirY && o && !o.ko) { dx = o.x - rock.x; dy = (o.y - 44) - rock.y; }
      const baseAng = Math.atan2(dy, dx) + (i - (list.length - 1) * 0.5) * 0.07;
      rock.stoneMode = 'AIR_HOMING';
      rock.vx = Math.cos(baseAng) * sp;
      rock.vy = Math.sin(baseAng) * sp;
      rock.homingT = 0.35;
      rock.u = Math.max(0.75, u);
      rock.dmg = 58 + u * 24;
      rock.kb = 1150 + u * 450;
      rock.pierce = 4;
      rock.isOverloaded = true;
      rock.isBarrage = true;
      rock.lockFlash = 0.14;
      rock.life = 1.8;
      fired++;
    }
    g.cam.shakeTier(2, owner.facing || 1, 0, 10, 0.70);
    g.fx.text(owner.x + (owner.facing || 1) * 44, owner.y - 96, '齊射!!', 42, '#f4b938', 0.40, { priority: 2, dx: owner.facing || 1, dy: -0.2 });
    return fired;
  }

  findFrontEarthRock(owner, maxDist = 120) {
    let best = null, bd = maxDist;
    for (const p of this.projectiles) {
      if (p.owner !== owner || !p.isEarthRock) continue;
      if (p.stoneMode !== 'HOVER' && Math.hypot(p.vx, p.vy) >= 180) continue;
      const dx = (p.x - owner.x) * owner.facing;
      if (dx < -24 || dx > maxDist) continue;
      const d = Math.hypot(p.x - owner.x, p.y - (owner.y - 44));
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  findClosestRockToEnemy(owner) {
    const o = owner.opp;
    const tx = o ? o.x : owner.x + owner.facing * 320;
    const ty = o ? o.y - 44 : owner.y - 44;
    let best = null, bd = 1e9;
    for (const p of this.projectiles) {
      if (p.owner !== owner || !p.isEarthRock) continue;
      if (p.stoneMode !== 'HOVER' && p.stoneMode !== 'POP_HOMING' && Math.hypot(p.vx, p.vy) >= 240) continue;
      const d = Math.hypot(p.x - tx, p.y - ty);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  convertRockToMode(p, mode, u = 0.3) {
    const g = this.g, pCfg = getFighterConfig(p.owner, g);
    const SH = pCfg.combat.stoneHoming, ER = getAbilityConfig(p.owner || p, 'earth', g).earthRocks;
    const o = p.owner.opp;
    const tx = o ? o.x : p.x + p.owner.facing * 360;
    const ty = o ? o.y - 44 : p.y;
    const dx = tx - p.x, dy = ty - p.y, L = Math.hypot(dx, dy) || 1;
    p.stoneMode = mode;
    p.u = Math.max(p.u || 0, u);
    p.barrageArmed = false;
    p.trailHistory = [];
    this.initRockGeometry(p);
    if (mode === 'POP_HOMING') {
      p.popT = SH.popDelaySec;
      p.homingT = SH.popHomingSec;
      p.vx = sgn(dx || p.owner.facing) * SH.popForwardVx;
      p.vy = SH.popVy;
      p.locked = false; p.lockFlash = 0.14; p.lockFlashMax = 0.14;
      p.life = Math.max(p.life, 1.85);
    } else if (mode === 'AIR_HOMING') {
      const sp = (p.isBarrage && ER && ER.barrageSpeed) ? ER.barrageSpeed : SH.homingSpeed;
      p.popT = 0;
      p.homingT = ER ? ER.barrageHomingSec : SH.airHomingSec;
      p.vx = (dx / L) * sp;
      p.vy = (dy / L) * sp;
      p.locked = true; p.lockFlash = 0.14; p.lockFlashMax = 0.14;
      p.life = Math.max(p.life, 1.85);
      g.fx.ring(p.x, p.y, 4, 48, 0.18, '#5ee7ff', 3);
    } else {
      const sp = ER ? ER.directPunchSpeed : SH.directSpeed;
      p.popT = 0; p.homingT = 0; p.locked = false;
      p.vx = (dx / L) * sp;
      p.vy = (dy / L) * sp;
      p.life = Math.max(p.life, 1.6);
      p.col = '#948678';
    }
    p.vr = p.owner.facing * 14;
    return p;
  }

  // 貫穿型萬石齊發（Rock Barrage）：1750 px/s 錯落俯衝軟鎖定，撞飛敵方小鬼後繼續鎖定敵方本體
  triggerRockBarrage(owner) {
    const g = this.g, ER = getAbilityConfig(owner, 'earth', g).earthRocks;
    const rocks = this.projectiles.filter(p => p.owner === owner && p.stoneMode === 'HOVER' && !p.barrageArmed);
    if (!rocks.length) return 0;
    if (owner.triggerEarthPose) owner.triggerEarthPose('barrageRelease', 0.22, 3.0);
    rocks.forEach((p, idx) => {
      p.barrageArmed = true;
      p.isBarrage = true;
      p.barrageDelay = idx * (ER.barrageStaggerSec || 0.06);
      p.lockFlash = 0.14; p.lockFlashMax = 0.14;
      p.life = Math.max(p.life, 2.2);
      g.fx.ring(p.x, p.y, 4, 44, 0.18, '#ffffff', 3);
    });
    g.sfx.chargeCue(0.75);
    return rocks.length;
  }

  // 踏石借力彈跳（Stone Vault）：空中腳底 45px 內有己方浮石並按跳躍 → 二段高機動起跳＋重置空中衝刺＋斜下踢射浮石
  tryStoneVault(f, dirX) {
    const g = this.g, fCfg = getFighterConfig(f, g), ER = getAbilityConfig(f, 'earth', g).earthRocks;
    const rad = ER ? ER.vaultRadiusPx : 45;
    for (const p of this.projectiles) {
      if (p.owner !== f || p.stoneMode !== 'HOVER' || p.barrageArmed) continue;
      if (Math.abs(f.x - p.x) <= 58 && p.y - f.y >= -20 && p.y - f.y <= rad) {
        f.vy = ER ? ER.vaultVy : -920;
        if (dirX) f.vx = dirX * Math.max(Math.abs(f.vx), fCfg.movement.runSpeed * 0.9);
        f.onGround = false;
        f.dodgeCd = 0;
        f.airJumps = Math.max(f.airJumps, 1);
        if (f.triggerEarthPose) f.triggerEarthPose('stoneVault', 0.24, 5.0);
        // 順勢將腳下浮石朝斜下方敵人方向踢射出去
        const o = f.opp;
        const dx = o ? (o.x - p.x) : f.facing * 260;
        const dy = o ? Math.max(120, (o.y - 36) - p.y) : 220;
        const L = Math.hypot(dx, dy) || 1;
        const sp = ER ? ER.directPunchSpeed : 1400;
        p.stoneMode = 'DIRECT';
        p.trailHistory = [];
        p.vx = (dx / L) * sp;
        p.vy = (dy / L) * sp;
        p.life = Math.max(p.life, 1.5);
        g.fx.ring(p.x, p.y, 6, 56, 0.2, '#f4b938', 3.5, { squash: 0.35 });
        g.dustBurst(p.x, p.y, 5, 0.55);
        g.sfx.crack(0.6);
        return p;
      }
    }
    return null;
  }

  // 三招對浮石差異化連段：普攻 J → 1400 直射（0 震動）；蓄力重擊 → 3 顆 ±18° 散彈；100% 滿蓄 → 2400 破城槌！
  strikeFriendlyRock(att, p, m) {
    const g = this.g, ER = getAbilityConfig(att || p, 'earth', g).earthRocks;
    const u = m.chargeU || 0;
    const isHeavy = !!m.d.charge;
    const o = att.opp;
    const tx = o ? o.x : p.x + att.facing * 420;
    const ty = o ? o.y - 44 : p.y;
    const baseAng = Math.atan2(ty - p.y, tx - p.x);

    if (!isHeavy) {
      // 方向 × 石頭：同一顆石頭，按住不同方向打出不同東西（手感深度，不加任何數值）
      const dY = m.dirY || 0, dX = m.dirX || 0;
      const toOpp = o ? sgn(o.x - att.x || att.facing) : att.facing;
      if (dY < 0) {
        // W+J：挑高吊球，繞過掩體從頭頂追下去
        this.convertRockToMode(p, 'POP_HOMING', 0.35);
        if (att.triggerEarthPose) att.triggerEarthPose('punchRock', 0.14, 1.5);
        g.sfx.crack(0.5);
        return 'lob';
      }
      if (dY > 0 && att.onGround) {
        // S+J：貼地滾石，沿地面一路滑過去鏟腳——跳得過、站著就被絆飛到空中，正好接追擊
        this.convertRockToMode(p, 'DIRECT', 0.25);
        const sp = (ER && ER.skimSpeed) || 1050;
        p.skim = true;
        p.vx = (dX || toOpp) * sp; p.vy = 0;
        p.y = g.world.surfaceY(p.x, p.y - 20) - p.size * 0.5 - 2;
        p.life = Math.max(p.life, 1.6);
        g.dustBurst(p.x, p.y + p.size * 0.5, 5, 0.5);
        g.sfx.crack(0.5);
        return 'skim';
      }
      if (dX && dX !== toOpp) {
        // 背向對手打：純水平射出去拆建築、清路、或打給自己的小鬼／柱子做彈射
        this.convertRockToMode(p, 'DIRECT', 0.25);
        const sp = Math.hypot(p.vx, p.vy) || 1400;
        p.vx = dX * sp; p.vy = -40;
        g.sfx.crack(0.55);
        return 'away';
      }
      // 1. 普攻 J：超高速直射（1400 px/s，0 鏡頭震動）
      this.convertRockToMode(p, 'DIRECT', 0.25);
      if (att.triggerEarthPose) att.triggerEarthPose('punchRock', 0.14, 1.5);
      g.sfx.crack(0.55);
      g.dustBurst(p.x, p.y, 4, 0.45);
      return 'direct';
    }
    if (u >= 0.98) {
      // 3. 100% 滿蓄 TRUE OVERDRIVE：2400 px/s 巨型破城槌連人帶建築貫穿！
      const sp = ER ? ER.batteringRamSpeed : 2400;
      p.stoneMode = 'DIRECT';
      p.isBatteringRam = true;
      p.isOverloaded = true;
      p.hitOppRam = false;
      p.trailHistory = [];
      p.u = 1.0;
      p.size = Math.max(p.size * 1.65, 52);
      p.vx = Math.cos(baseAng) * sp;
      p.vy = Math.sin(baseAng) * sp;
      p.dmg = 115; p.kb = 2150;
      p.pierce = 99; p.life = 1.6;
      p.col = '#9c8668';
      g.sfx.wallBreak(0.95);
      g.cam.shakeTier(3, Math.cos(baseAng), Math.sin(baseAng), 18, ER ? ER.ramShakeDecay : 0.70);
      g.fx.ring(p.x, p.y, 12, 130, 0.28, '#ffffff', 5.5);
      g.fx.text(p.x, p.y - 54, '貫!!', 46, '#ffd36b', 0.44, { priority: 2, dx: Math.cos(baseAng), dy: Math.sin(baseAng) });
      return 'ram';
    }
    // 2. 一般／中階蓄力重擊：轟碎成 3 顆 ±18° 扇形高速碎岩散彈！
    const spread = ((ER ? ER.shotgunSpreadDeg : 18) * Math.PI) / 180;
    const sp = 1320 + u * 440;
    const idx = this.projectiles.indexOf(p);
    if (idx >= 0) this.projectiles.splice(idx, 1);
    for (const off of [-spread, 0, spread]) {
      const ang = baseAng + off;
      const shard = {
        owner: att, x: p.x, y: p.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        size: 18 + u * 6, u, isEarthRock: false, stoneMode: 'DIRECT',
        popT: 0, homingT: 0, locked: false, lockFlash: 0, lockFlashMax: 0.14, trailHistory: [],
        impBoosted: false, isOverloaded: false, isBatteringRam: false,
        dmg: 32 + u * 24, kb: 720 + u * 360,
        life: 1.25, pierce: 1, rot: rnd(Math.PI * 2), vr: att.facing * 18,
        col: '#8a7a68',
      };
      this.initRockGeometry(shard);
      this.projectiles.push(shard);
    }
    g.sfx.wallBreak(0.65);
    g.dustBurst(p.x, p.y, 8, 0.75);
    g.fx.ring(p.x, p.y, 8, 86, 0.22, '#f4b938', 4);
    g.cam.shakeTier(1, Math.cos(baseAng), Math.sin(baseAng));
    return 'shotgun';
  }

  // 三態地葬石／殘骸發射：DIRECT（直射）、POP_HOMING（挑空0.22s→0.45s軟鎖定）、AIR_HOMING（空中0.35s即時軟鎖定）
  launchEarthStone(owner, x, y, mode = 'DIRECT', u = 0.3) {
    const g = this.g, oCfg = getFighterConfig(owner, g), SH = oCfg.combat.stoneHoming, o = owner.opp;
    this.enforceRockFifo(owner);
    const tx = o ? o.x : x + owner.facing * 360;
    const ty = o ? o.y - 44 : y;
    const dx = tx - x, dy = ty - y, L = Math.hypot(dx, dy) || 1;
    let vx, vy, popT = 0, homingT = 0;
    if (mode === 'POP_HOMING') {
      popT = SH.popDelaySec;
      homingT = SH.popHomingSec;
      vx = sgn(dx || owner.facing) * SH.popForwardVx;
      vy = SH.popVy;
    } else if (mode === 'AIR_HOMING') {
      homingT = SH.airHomingSec;
      vx = (dx / L) * SH.homingSpeed;
      vy = (dy / L) * SH.homingSpeed;
    } else {
      // DIRECT 直射模式：水平高初速直線平射，無向上挑飛
      vx = (dx / L) * SH.directSpeed;
      vy = (dy / L) * SH.directSpeed * 0.22;
    }
    const stone = {
      owner, cfg: getAbilityConfig(owner, 'earth', g), x, y, vx, vy,
      size: mode === 'DIRECT' ? 22 : 26 + u * 12,
      u, isEarthRock: true, stoneMode: mode,
      popT, homingT, locked: mode === 'AIR_HOMING',
      lockFlash: mode === 'AIR_HOMING' ? 0.14 : 0, lockFlashMax: 0.14,
      trailHistory: [], impBoosted: false, isOverloaded: false, isBatteringRam: false,
      dmg: mode === 'DIRECT' ? 38 : 48 + u * 45,
      kb: mode === 'DIRECT' ? 680 : 880 + u * 560,
      life: 1.85, pierce: mode === 'DIRECT' ? 1 : 2,
      rot: rnd(Math.PI * 2), vr: owner.facing * 14,
      col: mode === 'DIRECT' ? '#8c8074' : '#7a6c5e',
    };
    this.initRockGeometry(stone);
    this.projectiles.push(stone);
    g.fx.ring(x, y, 6, 44, 0.18, mode === 'DIRECT' ? '#ffffff' : '#f4b938', 3);
    return stone;
  }

  // 地葬石撞擊己方小鬼 — 雙模式引爆彈射（分支 A：撞球折射狙擊；分支 B：過載爆裂飛彈）
  detonateImpWithStone(p, s) {
    const g = this.g, SY = getFighterConfig(p.owner, g).combat.impStoneSynergy, o = p.owner.opp;
    const sp = Math.hypot(p.vx, p.vy) || 1;
    p.impBoosted = true;
    s.squashT = 0.22;
    s.hp = 0; // 小鬼爆散／被吸收消散
    g.hitstop((SY.detonationHitstopFrames || 4) / 60, o ? o.idx : -1);
    g.sfx.clash(0.75);
    g.cam.shakeTier(1, p.vx / sp, p.vy / sp, SY.detonationShakePx || 7);

    if (p.stoneMode === 'DIRECT') {
      // 分支 A：撞球折射狙擊（Billiard Ricochet）
      const tx = o ? o.x : s.x + p.owner.facing * 400;
      const ty = o ? o.y - 44 : s.y;
      const dx = tx - s.x, dy = ty - s.y, L = Math.hypot(dx, dy) || 1;
      const newSp = Math.min(SY.impRicochetMaxSpeed, sp * SY.impRicochetSpeedMult);
      p.vx = (dx / L) * newSp;
      p.vy = (dy / L) * newSp;
      p.homingT = SY.impRicochetHomingSec;
      p.locked = true;
      p.lockFlash = 0.18;
      p.col = '#5ee7ff';
      // 小鬼原地爆散 150px 衝擊波（僅影響敵人與建築，對召喚者零傷害零硬直）
      g.fx.ring(s.x, s.y, 10, SY.impDetonationRadius, 0.24, '#5ee7ff', 4.5);
      g.world.damageCircle(s.x, s.y, SY.impDetonationRadius, SY.impDetonationWallDmg, { dirX: dx / L, dirY: dy / L });
      if (o && !o.ko && Math.hypot(o.x - s.x, (o.y - 44) - s.y) <= SY.impDetonationRadius) {
        o.vy = Math.min(o.vy, SY.impDetonationLiftVy);
        o.onGround = false;
      }
      g.fx.text(s.x, s.y - 48, '折!!', 38, '#5ee7ff', 0.40, { priority: 1, dx: dx / L, dy: dy / L });
      return 'ricochet';
    } else {
      // 分支 B：過載爆裂飛彈（Overload Meteor）
      p.isOverloaded = true;
      p.size *= SY.overloadSizeMult;
      p.vx *= SY.overloadSpeedMult;
      p.vy *= SY.overloadSpeedMult;
      p.homingT = Math.max(0, p.homingT) + SY.overloadHomingAddSec;
      p.locked = true;
      p.lockFlash = 0.22;
      p.pierce = Math.max(p.pierce, 4);
      p.dmg *= 1.35;
      p.kb *= 1.35;
      p.col = '#ff6a2b';
      g.fx.ring(s.x, s.y, 12, 120, 0.26, '#ff6a2b', 5);
      return 'overload';
    }
  }

  // 過載爆裂飛彈命中敵人或建築時的 200px 強力衝擊波
  triggerOverloadBlast(p, hx, hy) {
    const g = this.g, SY = getFighterConfig(p.owner, g).combat.impStoneSynergy, o = p.owner.opp;
    const sp = Math.hypot(p.vx, p.vy) || 1;
    const dx = p.vx / sp, dy = p.vy / sp;
    g.world.damageCircle(hx, hy, SY.overloadBlastRadius, SY.overloadBlastWallDmg, { dirX: dx, dirY: dy });
    g.impactVfx?.onExplosion(hx, hy, SY.overloadBlastRadius, 'overload', '#ff6a2b');
    g.fx.ring(hx, hy, 14, SY.overloadBlastRadius, 0.30, '#ff6a2b', 6);
    g.fx.ring(hx, hy, 10, SY.overloadBlastRadius * 0.72, 0.24, '#ffffff', 4);
    g.dustBurst(hx, hy, 12, 1.0);
    g.sfx.wallBreak(0.85);
    g.cam.shakeTier(2, dx, dy, SY.overloadImpactShakePx || 12);
    g.fx.text(hx, hy - 54, '爆!!', 44, '#ff6a2b', 0.42, { priority: 2, dx, dy });
    if (o && !o.ko && Math.hypot(o.x - hx, (o.y - 44) - hy) <= SY.overloadBlastRadius) {
      g.applyHit(p.owner, o, {
        dmg: 52, kb: 1450, dirX: sgn(o.x - hx || dx), dirY: -0.35,
        grade: 3, px: o.x, py: o.y - 44, chargeU: 0.85, isSkill: true,
      });
    }
  }

  // 把角色附近的可破壞碎塊／地葬柱碎石轉換為指定模式的飛石
  popNearbyDebrisAsStones(owner, mode, u = 0.2) {
    const g = this.g;
    let launched = 0;
    for (let i = g.debris.list.length - 1; i >= 0 && launched < 2; i--) {
      const d = g.debris.list[i];
      if (Math.hypot(d.x - owner.x, d.y - (owner.y - 36)) < 150) {
        g.debris.list.splice(i, 1);
        this.launchEarthStone(owner, d.x, d.y, mode, u);
        launched++;
      }
    }
    if (launched === 0 && (owner.charId === 'earthking' || mode !== 'DIRECT')) {
      const pil = this.findNearestPillar(owner.x, owner.y - 40, 170);
      if (pil) {
        this.launchEarthStone(owner, pil.x, pil.baseY - Math.min(pil.curH, 60), mode, u);
        launched++;
      }
    }
    return launched;
  }

  // 召喚小鬼「智慧回傳舉球（Alley-Oop Bounce）」：精準把敵人挑高打回玩家面前！
  triggerAlleyOop(s, o) {
    const g = this.g, alley = getAbilityConfig(s.owner || s, 'hyakki', g).alleyOop;
    if (s.alleyCd > 0) return false;
    const toOwner = s.owner.x - o.x;
    const dirX = Math.abs(toOwner) > 12 ? sgn(toOwner) : -s.facing;
    const vxMag = clamp(Math.abs(toOwner) * 1.45, alley.minVx, alley.maxVx);
    o.vx = dirX * vxMag;
    o.vy = Math.min(o.vy, alley.vy);
    if (o.vy > alley.vy) o.vy = alley.vy;
    o.onGround = false;
    o.launched = true;
    o.hitstun = Math.max(o.hitstun, 0.42);
    s.squashT = 0.24;
    s.alleyCd = alley.cooldownSec;
    s.hitCd = alley.cooldownSec;
    if (g.registerComboHit) g.registerComboHit(s.owner, o, { speed: Math.hypot(o.vx, o.vy), tag: 'ALLEY-OOP' });
    g.hitstop((alley.hitstopFrames || 3) / 60, o.idx);
    g.sfx.hit(1, s.owner?.comboState?.count || 0);
    g.cam.shakeTier(1, dirX, -0.5);
    g.fx.ring(s.x, s.y, 8, 66, 0.22, s.col2, 3.5, { squash: 0.38 });
    g.fx.ring(o.x, o.y - 44, 6, 48, 0.18, '#ffffff', 2.5);
    return true;
  }

  // ---------- 1. 崩壞者：碎石衝擊 ----------
  castBreaker(f, u, dirX, dirY) {
    const g = this.g, cfg = getAbilityConfig(f, 'breaker', g), o = f.opp;
    const count = Math.round(lerp(cfg.minRocks, cfg.maxRocks, u));
    const speed = lerp(cfg.minSpeed, cfg.maxSpeed, u);
    const baseSize = lerp(cfg.minSize, cfg.maxSize, u);
    const pred = CombatDirector.predictPos(o, 0.14);
    const tx = dirX ? f.x + dirX * 420 : pred.x;
    const ty = dirY ? (f.y - 44) + dirY * 260 : pred.y - 44;

    if (u >= 0.5) g.impactVfx?.onExplosion(f.x, f.y - 40, 70 + 76*u, 'fire', f.ch.color);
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

  // ---------- 1B. 互動 E：全角色「專屬貼身抓摔撞牆（Signature Wall-Slam Grab）」（<= 95px 純近身，絕不產生通用飛行道具） ----------
  throwInteract(f, u, dirX, dirY) {
    const g = this.g, uC = clamp(u || 0, 0, 1), o = f.opp;
    if (g.colossus && g.colossus.tryBuildingBat(f)) return { kind: 'colossusBat' };
    // 百鬼專屬：身旁有自家小鬼時可把自家小鬼轟出當活體飛彈（不影響其他角色，絕不產生通用廢墟投射物）
    if (f.charId === 'hyakki' || f.archetype === 'SUMMONER') {
      const nearMinion = this.findNearestShikigami(f, f.x, f.y - 40, 165);
      if (nearMinion && !nearMinion.isGiant) {
        const dxIn = dirX || (o ? sgn(o.x - f.x || f.facing) : f.facing);
        this.launchShikigamiAsMissile(f, nearMinion, dxIn, dirY || -0.14, Math.max(0.5, uC));
        return { kind: 'minionMissile', u: uC };
      }
    }
    const fc = dirX ? sgn(dirX) : (f.facing || 1);
    f.facing = fc;
    // 斷雙臂無法使用 E 貼身抓摔：直接踉蹌空揮
    if (f.getLimbPenalty && f.getLimbPenalty().noGrab) {
      f.hitstun = Math.max(f.hitstun || 0, 0.18);
      return { kind: 'grabWhiff', reason: 'noArms' };
    }
    // 僅在貼身距離 <= 95px 有效：依各角色流派觸發專屬貼身抓摔連段起手
    if (o && !o.ko && Math.hypot(o.x - f.x, (o.y - 44) - (f.y - 44)) <= 95) {
      const arch = f.archetype || (f.ch && f.ch.archetype) || '';
      const cid = f.charId || '';
      let kb = Math.min(2600, 1450 + uC * 550);
      let dmg = 54 + uC * 32;
      let throwDx = fc, throwDy = -0.16;
      let destructMult = 3.4;
      let comboTag = 'WALL-SLAM GRAB!';
      let skipStandardHit = false;

      o.x = f.x + fc * 34;
      o.y = Math.min(o.y, f.y - 16);

      if (cid === 'breaker' || arch === 'OVERCHARGE') {
        // 崩壞者：熱機裂牆摔 — 額外衝力＋立刻賦予 2.8s 熱機慣性
        kb = Math.min(2650, kb + 240);
        destructMult = 4.2;
        f.thermalT = Math.max(f.thermalT || 0, 2.8);
        comboTag = 'THERMAL SLAM!';
      } else if (cid === 'hyakki' || arch === 'SUMMONER') {
        // 百鬼：舉球回傳摔 — 若場上有自家小鬼，直接把對手精準甩向小鬼觸發舉球回傳！
        const targetImp = this.findNearestShikigami(f, f.x + fc * 180, f.y - 40, 560);
        if (targetImp) {
          const dx = targetImp.x - o.x, dy = (targetImp.y - 24) - (o.y - 44);
          const L = Math.hypot(dx, dy) || 1;
          throwDx = dx / L; throwDy = clamp(dy / L - 0.12, -0.7, 0.45);
          comboTag = 'IMP ALLEY-OOP!';
        }
      } else if (cid === 'earthking' || arch === 'EARTH') {
        // 地葬：破土岩柱摔 — 砸飛對手同時補 1 顆護身衛星石並在落點召喚破土石柱
        if (this.spawnSatelliteStone) this.spawnSatelliteStone(f);
        if (this.spawnEarthPillar) this.spawnEarthPillar(f, o.x + fc * 140, g.world.groundY, 0.55);
        throwDy = -0.34;
        comboTag = 'PILLAR SLAM!';
      } else if (cid === 'prism' || arch === 'PRISM') {
        // 鏡界：稜鏡彈珠摔 — 朝最近力場鏡甩出，若無鏡則先在前方瞬立一面鏡子
        if (g.prism) {
          let m = g.prism.mirrors.find(mm => mm.owner === f);
          if (!m) m = g.prism.placeMirror(f, 0);
          if (m) {
            const dx = m.cx - o.x, dy = m.cy - (o.y - 44), L = Math.hypot(dx, dy) || 1;
            throwDx = dx / L; throwDy = dy / L;
          }
        }
        comboTag = 'PRISM PINBALL!';
      } else if (cid === 'anchor' || arch === 'ANCHOR') {
        // 鎖魂：鎖鏈拆樓摔 — 賦予人形拆樓砲彈屬性，撞樓直接連環崩塌
        o.anchorSlamT = Math.max(o.anchorSlamT || 0, 1.15);
        kb = Math.min(2600, kb + 180);
        destructMult = 4.6;
        comboTag = 'CHAIN RIP SLAM!';
      } else if (cid === 'nitro' || arch === 'NITRO') {
        // 推進：貼胸零距爆破 — 炸飛對手同時自身反作用力後躍並補充 +45% 爆破熱能
        f.vx = -fc * 480;
        f.vy = -340;
        f.onGround = false;
        if (g.nitro && g.nitro.onDashBurst) g.nitro.onDashBurst(f, o.x, o.y - 44);
        f.nitroCharge = clamp((f.nitroCharge || 0) + 0.45, 0, 1);
        kb = Math.min(2600, kb + 180);
        comboTag = 'POINT-BLANK BLAST!';
      } else if (cid === 'wormhole' || arch === 'WORMHOLE') {
        // 裂隙：蟲洞灌籃摔 — 朝場上最近傳送門精準灌籃（若無門則在前方開一扇）
        if (g.wormhole) {
          let p = g.wormhole.portals.find(pp => pp.owner === f);
          if (!p) {
            const res = g.wormhole.openPortal(f, fc, 0);
            p = res && res.portal;
          }
          if (p) {
            const dx = p.x - o.x, dy = p.y - (o.y - 44), L = Math.hypot(dx, dy) || 1;
            throwDx = dx / L; throwDy = dy / L;
          }
        }
        comboTag = 'PORTAL DUNK!';
      } else if (cid === 'polarity' || arch === 'POLARITY') {
        // 極性：磁極烙印摔 — 甩飛瞬間直接烙上 N 極標記，立刻可接空中磁暴彈射
        if (g.polarity) g.polarity.applyMark(f, o);
        comboTag = 'POLARITY BRAND!';
      } else if (cid === 'colossus' || arch === 'COLOSSUS') {
        // 泰坦：地震重摔 — 超高建築破壞倍率，巨化時額外引爆地裂震波
        kb = Math.min(2650, kb + 260);
        dmg += 18;
        destructMult = 4.8;
        if (g.colossus && f.giantT > 0) g.colossus.groundStomp(f);
        comboTag = 'TITAN QUAKE!';
      } else if (cid === 'stasis' || arch === 'STASIS') {
        // 凝滯：零距定身拍掌 — 直接凍結對手並預存 2 層動能箭頭！
        if (g.stasis && !g.stasis.locks.has(f)) {
          g.stasis._lockTarget(f, 'fighter', o, o.x, o.y - 44);
          g.stasis.onFrozenHit(f, o, { dmg: 38, kb: 780, dirX: fc, dirY: -0.18, chargeU: 0.35 });
          g.stasis.onFrozenHit(f, o, { dmg: 38, kb: 780, dirX: fc, dirY: -0.18, chargeU: 0.35 });
          g.hitstop(0.05, o.idx);
          g.cam.shakeTier(1, fc, 0, 5, 0.72);
          g.fx.ring(o.x, o.y - 44, 10, 84, 0.22, '#eab308', 4);
          skipStandardHit = true;
        }
        comboTag = 'STASIS PALM!';
      }

      if (!skipStandardHit) {
        g.applyHit(f, o, {
          dmg, kb, dirX: throwDx, dirY: throwDy,
          grade: 3, px: o.x, py: o.y - 44, chargeU: Math.max(0.5, uC),
          destructMult, guardBreak: true, isThrow: true, isSkill: true,
          comboTag,
        });
        g.hitstop(0.06, o.idx);
        g.cam.shakeTier(2, fc, -0.15, 11, 0.70);
        g.fx.ring(o.x, o.y - 44, 10, 88, 0.22, f.ch.color2, 4);
      }
      g.sfx.whoosh(1.0);
      return { kind: 'wallSlamGrab', u: uC, tag: comboTag };
    }
    // 未抓到人：短收招硬直，絕不產生飛行道具
    f.hitstun = Math.max(f.hitstun || 0, 0.16);
    if (f.onGround && f.setState) f.setState('hitstun');
    g.sfx.whoosh(0.5);
    return { kind: 'grabWhiff', u: uC };
  }

  // 把自家小鬼以超高速轟飛變成活體飛彈！
  launchShikigamiAsMissile(f, s, dirX, dirY, powerU = 0.6) {
    const g = this.g, cfg = getAbilityConfig(f || s, 'hyakki', g);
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

  // ---------- 2. 百鬼之主：三種實體式神（影獸 hound／冥鴉 crow／巨骸 golem）＋ 4 名額制 ----------
  usedSlots(owner) {
    let n = 0;
    for (const s of this.shikigami) if (s.owner === owner && !s.evictPending) n += (s.slots || 1);
    return n;
  }

  freeSlotsFor(owner, needed) {
    const g = this.g, maxSlots = getAbilityConfig(owner, 'hyakki', g).maxSlots || 4;
    while (this.usedSlots(owner) + needed > maxSlots) {
      // 優先替換閒置或最早召喚、且非重要碰撞／飛彈中的式神
      let idx = this.shikigami.findIndex(s => s.owner === owner && !s.evictPending && s.aiState !== 'missile' && s.strikeAnim <= 0);
      if (idx >= 0) {
        const old = this.shikigami[idx];
        g.fx.ring(old.x, old.y, 6, 46, 0.22, old.col, 2.5);
        g.dustBurst(old.x, old.y, 5, 0.5);
        this.shikigami.splice(idx, 1);
      } else {
        // 正在進行重要動作的式神標記延後消散
        const busy = this.shikigami.find(s => s.owner === owner && !s.evictPending);
        if (busy) busy.evictPending = true;
        else break;
      }
    }
  }

  castHyakki(f, u, dirX, dirY = 0) {
    const g = this.g, cfg = getAbilityConfig(f, 'hyakki', g), o = f.opp;
    // 場上已有式神時，短按「上/下/後 + K」直接下達全體式神戰術號令（俯衝包夾／回防護主／繞背夾擊）
    const owned = this.shikigami.filter(s => s.owner === f && s.hp > 0 && s.life > 0 && s.aiState !== 'missile');
    if (u < 0.35 && owned.length > 0 && (dirY < 0 || dirY > 0 || (dirX && dirX === -f.facing))) {
      const order = dirY < 0 ? 'dive' : dirY > 0 ? 'guard' : 'flank';
      for (const s of owned) {
        s.order = order;
        s.orderT = 2.2;
        s.coordTimer = 2.2;
        s.attackCd = Math.min(s.attackCd || 0, 0.12);
        g.fx.ring(s.x, s.y, 6, 46 * s.scale, 0.22, s.col2, 2.5);
      }
      g.sfx.summon(0.35);
      g.fx.ring(f.x, f.y - 44, 10, 74, 0.22, f.ch.color2, 3);
      return { kind: 'shikigamiOrder', order, count: owned.length };
    }
    const isGiant = u >= 0.95;
    // 連續蓄力決定編隊與體型：0% 依戰況喚 1 隻影獸或冥鴉；50% 喚互補組合；100% 喚巨骸＋聯合總攻
    const specs = [];
    if (isGiant) {
      specs.push('golem');
    } else if (u >= 0.72) {
      specs.push('hound', 'crow', 'hound');
    } else if (u >= 0.45) {
      specs.push('hound', 'crow');
    } else {
      specs.push(!o.onGround && o.y < g.world.groundY - 90 ? 'crow' : 'hound');
    }

    g.sfx.summon(u);
    g.fx.ring(f.x, f.y - 30, 12, 95 + u * 165, 0.34, f.ch.color, 4 + u * 4);
    g.fx.ring(f.x, f.y - 30, 8, 65 + u * 120, 0.28, f.ch.color2, 3);
    g.cam.shakeTier(isGiant ? 3 : u >= 0.5 ? 2 : 1, f.facing, 0);
    if (isGiant) {
      g.cam.zoomPulse(g.tune.camera.fullChargeZoomOut, g.tune.camera.fullChargeZoomSec);
      g.fx.impactFrame(f.x, f.y - 60, g.tune.fx.impactFrameMs / 1000, { ang: f.facing > 0 ? 0 : Math.PI, col: f.ch.color, kind: 'peak' });
      g.fx.speed(f.x, f.y - 60, 0.42, 3);
      g.fx.text(f.x, f.y - 140, '轟!!', 48, f.ch.color2, 0.44, { priority: 2, dx: f.facing, dy: -0.4 });
      g.sfx.vacuum(0.10, 0.03, 0.14);
      // 100% 滿蓄同時安排場上其餘式神進入聯合攻擊狀態
      for (const s of this.shikigami) if (s.owner === f) { s.coordTimer = 1.8; s.attackCd = 0; }
    }

    const dir = dirX || f.facing;
    for (let i = 0; i < specs.length; i++) {
      const species = specs[i];
      const slots = species === 'golem' ? 2 : 1;
      this.freeSlotsFor(f, slots);
      const scale = species === 'golem' ? lerp(1.9, 2.45, u) : lerp(0.85, 1.38, u);
      const spawnX = species === 'golem'
        ? clamp(f.x + dir * 65, 80, g.world.W - 80)
        : clamp(f.x + dir * (64 + i * 52), 80, g.world.W - 80);
      const groundY = g.world.surfaceY(spawnX, f.y - 120);
      const spawnY = species === 'crow' ? groundY - 120 : species === 'golem' ? groundY - 64 : groundY - 24;
      g.impactVfx?.onElement('soul', spawnX, spawnY);
      this.shikigami.push({
        owner: f, cfg, species, role: species, slots,
        isGiant: species === 'golem', u, scale,
        aiState: 'emerge', // 'emerge' | 'pursue' | 'guard' | 'intercept' | 'missile'
        emergeT: cfg.emergeSec || 0.22, emergeMax: cfg.emergeSec || 0.22,
        x: spawnX, y: spawnY, vx: dir * 120, vy: species === 'crow' ? -120 : -140,
        facing: sgn(o.x - spawnX || dir),
        hp: species === 'golem' ? 240 + u * 120 : 80 + u * 60,
        life: species === 'golem' ? cfg.giantLifeSec : cfg.lifeSec,
        maxLife: species === 'golem' ? cfg.giantLifeSec : cfg.lifeSec,
        attackCd: species === 'golem' ? 0.22 : 0.18 + i * 0.10,
        hitCd: 0, alleyCd: 0, kickCd: 0, kickWindupT: 0, kickTarget: null, coordTimer: isGiant ? 1.8 : 0,
        order: null, orderT: 0, controlledT: 0,
        strikesLeft: species === 'golem' ? 4 : 99,
        strikeAnim: 0, squashT: 0, bounces: 0, missilePower: 0, evictPending: false,
        col: f.ch.color, col2: f.ch.color2,
      });
    }
    return { kind: 'shikigami', count: specs.length, isGiant, species: specs, u };
  }

  // 百鬼之王：一鍵切換「直接操控式神（附身遙控）」
  togglePuppetControl(f) {
    const g = this.g;
    const owned = this.shikigami.filter(s => s.owner === f && s.hp > 0 && s.life > 0 && s.aiState !== 'missile');
    if (owned.length === 0) {
      f.puppetTarget = null;
      return false;
    }
    if (f.puppetTarget) {
      f.puppetTarget.controlledT = 0;
      f.puppetTarget = null;
      g.fx.ring(f.x, f.y - 44, 8, 52, 0.18, f.ch.color2, 2.5);
      return true;
    }
    // 優先選巨骸，其次最新召喚的式神
    const pick = owned.find(s => s.isGiant) || owned[owned.length - 1];
    f.puppetTarget = pick;
    pick.aiState = pick.isGiant ? 'guard' : 'pursue';
    pick.emergeT = 0;
    pick.controlledT = 0.12;
    g.sfx.summon(0.25);
    g.fx.ring(pick.x, pick.y, 8, 58 * pick.scale, 0.22, pick.col2, 3);
    return true;
  }

  // 百鬼之王：遙控中點按 E 切換操控場上下一隻活著的式神
  cyclePuppetTarget(f) {
    const g = this.g;
    const owned = this.shikigami.filter(s => s.owner === f && s.hp > 0 && s.life > 0 && s.aiState !== 'missile');
    if (owned.length <= 1) return false;
    const idx = owned.indexOf(f.puppetTarget);
    const next = owned[(idx + 1) % owned.length];
    if (f.puppetTarget) f.puppetTarget.controlledT = 0;
    f.puppetTarget = next;
    next.emergeT = 0;
    next.controlledT = 0.12;
    g.sfx.ui();
    g.fx.ring(next.x, next.y, 6, 52 * next.scale, 0.2, next.col2, 2.8);
    return true;
  }

  // 百鬼之王：直接以 WASD + Shift + J + K 遙控式神移動、影閃、跳躍／飛行、撲咬與自爆飛彈
  controlShikigami(f, s, dt, dirX, dirY, inp) {
    const g = this.g, w = g.world, o = f.opp;
    const fCfg = getFighterConfig(f, g);
    const hCfg = getAbilityConfig(f || s, 'hyakki', g);
    const ceilY = fCfg.physics.ceilY;
    s.controlledT = 0.10;
    s.emergeT = 0;
    if (s.dashCd > 0) s.dashCd = Math.max(0, s.dashCd - dt);
    if (dirX) s.facing = sgn(dirX);
    const fly = s.species === 'crow' || s.species === 'golem';
    // Shift：式神影閃突進（瞬間穿位繞背或閃招）
    if (inp.dTap && !(s.dashCd > 0)) {
      const dx = dirX || s.facing || 1;
      const dy = fly ? dirY : 0;
      const n = Math.hypot(dx, dy) || 1;
      g.fx.ring(s.x, s.y, 6, 40 * s.scale, 0.18, s.col, 2.5);
      s.x = clamp(s.x + (dx / n) * 135, 52, w.W - 52);
      if (fly) s.y = clamp(s.y + (dy / n) * 115, ceilY + 48, w.groundY - 24);
      s.vx = (dx / n) * 480;
      s.dashCd = 0.28;
      g.sfx.whoosh(0.7);
      g.fx.ring(s.x, s.y, 8, 48 * s.scale, 0.18, s.col2, 2.5);
    }
    if (fly) {
      const spd = s.isGiant ? 540 : 650;
      const n = Math.hypot(dirX, dirY) || 1;
      const tx = dirX ? (dirX / n) * spd : 0;
      const ty = dirY ? (dirY / n) * spd : 0;
      s.vx = lerp(s.vx, tx, Math.min(1, dt * 14));
      s.vy = lerp(s.vy, ty, Math.min(1, dt * 14));
      s.x = clamp(s.x + s.vx * dt, 52, w.W - 52);
      s.y = clamp(s.y + s.vy * dt, ceilY + 48, w.groundY - 24);
    } else {
      // 影獸：地面疾奔 + W/Space 跳躍
      const spd = 680;
      s.vx = lerp(s.vx, dirX * spd, Math.min(1, dt * 16));
      const surf = w.surfaceY(s.x, s.y - 28);
      const onFloor = s.y >= surf - 22 && s.vy >= 0;
      if ((inp.wTap || f.c.pressed('jump', false) || dirY < 0) && onFloor) {
        s.vy = -760;
        g.dustBurst(s.x, surf, 4, 0.45);
      }
      s.vy = Math.min(1250, s.vy + 1950 * dt);
      const nx = clamp(s.x + s.vx * dt, 52, w.W - 52);
      if (!w.solidAt(nx + sgn(s.vx) * 16, s.y - 10)) s.x = nx;
      s.y = Math.min(surf - 18, s.y + s.vy * dt);
      if (s.y >= surf - 18 && s.vy > 0) s.vy = 0;
    }

    // J：操控式神立即發動前撲咬擊／巨骸重砸
    if ((inp.jTap || f.c.pressed('attack', false)) && s.attackCd <= 0) {
      const fc = dirX ? sgn(dirX) : (s.facing || 1);
      s.facing = fc;
      s.attackCd = s.isGiant ? 0.50 : 0.34;
      s.strikeAnim = 0.20;
      s.vx = fc * (s.isGiant ? 520 : 820);
      if (!fly) s.vy = Math.min(s.vy, -180);
      g.fx.smear(s.x + fc * 24, s.y, fc > 0 ? 0 : Math.PI, 44 * s.scale, 1.25, s.col2, 0.12);
      g.sfx.whoosh(0.8);
      const reach = s.isGiant ? 148 : 112;
      if (o && !o.ko && Math.hypot(o.x - s.x, (o.y - 44) - s.y) <= reach) {
        const dmg = s.isGiant ? hCfg.giantDmg * 0.9 : 54;
        const kb = s.isGiant ? hCfg.giantKb * 0.9 : 660;
        g.applyHit(f, o, {
          dmg, kb, dirX: fc, dirY: -0.35,
          grade: s.isGiant ? 3 : 2, px: o.x, py: o.y - 44, chargeU: s.isGiant ? 0.85 : 0.35, isSkill: true,
          comboTag: 'PUPPET STRIKE',
        });
        g.fx.ring(o.x, o.y - 44, 8, 62 * s.scale, 0.22, s.col2, 3.2);
      }
    }

    // K：把正在操控的式神直接當導引靈彈高速轟出，並自動切回本體！
    if (inp.kTap || f.c.pressed('skill', false)) {
      const dxm = dirX || (o ? sgn(o.x - s.x || s.facing) : s.facing);
      const dym = dirY || -0.15;
      s.controlledT = 0;
      f.puppetTarget = null;
      this.launchShikigamiAsMissile(f, s, dxm, dym, 0.85);
    }
  }

  // ---------- 3. 地葬之王：4 情境自動構築（防禦壁／地柱／反彈牆／高台）＋安全防卡死＋依序升起 ----------
  safePillarX(px, w, allowUnderOpp = false, opp = null) {
    const g = this.g;
    let x = clamp(px, 100, g.world.W - 100);
    for (const f of g.fighters) {
      if (allowUnderOpp && f === opp) continue;
      const minSep = w * 0.5 + f.w * 0.5 + 14;
      if (Math.abs(x - f.x) < minSep) {
        x = clamp(f.x + sgn(x - f.x || f.facing) * minSep, 100, g.world.W - 100);
      }
    }
    return x;
  }

  castEarthKing(f, u, dirX) {
    const g = this.g, cfg = getAbilityConfig(f, 'earth', g), o = f.opp;
    // 上限 0＝還沒解鎖地柱（賭場 Lv1）：只出石頭。不擋的話下面的 while 會對空陣列刪個沒完，整頁凍結
    if (!(cfg.maxPillars > 0)) return { kind: 'pillar', count: 0, isFull: false, u };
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
    const dirToOpp = dirX || sgn(o.x - f.x || f.facing);
    const oppDist = Math.abs(o.x - f.x);
    const oppRushing = (o.state === 'attack' || o.state === 'chase' || o.meteorActive) && oppDist < 260;
    const oppHighAir = !o.onGround && o.y < g.world.groundY - 130;

    for (let i = 0; i < count; i++) {
      while (this.pillars.length >= cfg.maxPillars) this.pillars.shift();
      let rawX, tilt = 0, mode = 'bounceWall', wMul = 1, hMul = 1, telegraph = 0.06;
      if (i === 0 && o.launched && Math.hypot(o.vx, o.vy) > 320) {
        // 敵人高速飛行中 → 預測路徑前方生成反彈牆
        rawX = pred.x + sgn(o.vx || dirToOpp) * 95;
        mode = 'bounceWall';
        tilt = -sgn(o.vx || dirToOpp) * 0.12;
      } else if (i === 0 && oppRushing) {
        // 敵人正在衝刺／攻擊靠近 → 在主人前方生成防禦岩壁
        rawX = f.x + dirToOpp * 78;
        mode = 'guardWall';
        wMul = 1.25;
      } else if (i === 0 && oppHighAir) {
        // 敵人在高空 → 生成可站立跳躍的高台階梯
        rawX = (f.x + o.x) * 0.5;
        mode = 'platform';
        wMul = 1.65; hMul = 0.62;
      } else if (i === 0 && o.onGround) {
        // 敵人在地面 → 帶地裂預兆的挑空地柱（可閃避）
        rawX = o.x + rnd(-10, 10);
        mode = 'launchPillar';
        telegraph = cfg.telegraphSec || 0.20;
      } else {
        // 多座石柱依序升起形成連環彈射陣列
        const side = i % 2 === 1 ? 1 : -1;
        rawX = o.x + side * (165 + Math.floor(i / 2) * 140);
        mode = 'bounceWall';
        tilt = -side * 0.14;
      }
      const w = Math.round(lerp(44, 74, u) * (isFull ? 1.18 : 1) * wMul);
      const h = Math.round(lerp(135, 285, u) * (isFull ? 1.22 : 1) * hMul);
      const px = this.safePillarX(rawX, w, mode === 'launchPillar', o);
      const groundY = g.world.surfaceY(px, g.world.groundY - 120);
      const pil = {
        owner: f, cfg, x: px, baseY: groundY, w, h, curH: 0,
        tilt, mode, u,
        hp: lerp(150, 440, u) * (mode === 'guardWall' ? 1.35 : 1),
        maxHp: lerp(150, 440, u) * (mode === 'guardWall' ? 1.35 : 1),
        life: cfg.pillarLifeSec,
        delayT: i * (cfg.staggerSec || 0.085),
        telegraphT: telegraph,
        telegraphMax: Math.max(0.01, telegraph),
        riseT: 0, riseSec: cfg.riseSec,
        solidified: false,
        ghostPassSet: new Set(),
        ghostTimers: new Map(),
        shakeT: 0, hitOpp: false, col: f.ch.color, col2: f.ch.color2,
      };
      if (mode === 'launchPillar') {
        // 地裂追蹤：裂縫從腳前竄出、沿地面「追著」對手跑過去，到了才開始預兆倒數——
        // 對手看得到它來（可以跳／閃），但站著不動一定吃到；比原本「長在原地等人走開」有威脅多了
        const sx = clamp(f.x + dirToOpp * 70, 100, g.world.W - 100);
        const sp = cfg.seismicSpeed || 1250;
        pil.seekT = cfg.seismicMaxSec || 0.75;   // 上限時間；追到對手腳下就提早停
        pil.seekSpeed = sp;
        pil.seekTarget = o;
        pil.x = sx;
        pil.baseY = g.world.surfaceY(sx, g.world.groundY - 120);
        pil.telegraphT = pil.telegraphMax = cfg.seismicTelegraphSec || 0.14;
      }
      this.pillars.push(pil);
      spawned.push(pil);
      if (!pil.seekT) g.fx.crack(pil.x, pil.baseY, 55 + u * 85, f.ch.color);
    }
    return { kind: 'pillar', count: spawned.length, isFull, mode: spawned[0]?.mode, u };
  }

  // 讓角色（含對手）可站立於地葬之王構築的高台與石柱頂端！
  standablePillarTop(x, oldFeet, newFeet, halfW = 12) {
    let bestY = null;
    for (const p of this.pillars) {
      if (p.curH < 24 || p.delayT > 0 || p.telegraphT > 0) continue;
      if (x + halfW < p.x - p.w * 0.5 || x - halfW > p.x + p.w * 0.5) continue;
      const topY = p.baseY - p.curH;
      if (oldFeet <= topY + 10 && newFeet >= topY - 2) {
        if (bestY === null || topY < bestY) bestY = topY;
      }
    }
    return bestY;
  }

  // 普通攻擊或重擊也能使地葬岩柱震動、龜裂甚至打碎！
  damagePillarsInBox(box, dmg, dirX = 1) {
    let hit = false;
    for (const p of this.pillars) {
      if (p.curH < 16) continue;
      const pBox = { x: p.x - p.w / 2, y: p.baseY - p.curH, w: p.w, h: p.curH };
      if (!overlap(box, pBox)) continue;
      p.hp -= dmg;
      p.shakeT = 0.16;
      hit = true;
      this.g.dustBurst(p.x - dirX * p.w * 0.4, p.baseY - p.curH * 0.5, 4, 0.55);
      this.g.sfx.crack(0.5);
    }
    return hit;
  }

  // 投射物分工：輕的＝「釘子」（不打斷，但背後有牆就把人釘在牆上，給你衝過去接的時間）；
  // 重的＝「大砲」（壓平角度、加大擊退，直接變成撞牆彈射的開球）
  isHeavyProjectile(p) {
    const PR = getFighterConfig(p && p.owner, this.g).combat.projectileRole || {};
    return !!(p.isBatteringRam || p.isThrowChunk || p.isOverloaded || p.impBoosted || (p.isEarthRock && p.stoneMode !== 'HOVER')
      || (p.u || 0) >= (PR.heavyMinU ?? 0.4) || (p.size || 0) >= (PR.heavyMinSize ?? 34));
  }
  wallBehind(o, dir, range) {
    const w = this.g.world, y = o.y - 44, r = Math.floor(y / w.cell);
    for (let d = o.w * 0.5; d <= range; d += w.cell * 0.5) {
      const c = Math.floor((o.x + dir * d) / w.cell);
      if (!w.inside(c, r)) return null;
      const i = r * w.cols + c;
      if (w.mat[i] && w.mat[i] !== MAT.GLASS && w.oneWay[i] !== 1) return { x: o.x + dir * d, dist: d };
    }
    return null;
  }
  projectileHit(p, o, sp) {
    const g = this.g, PR = getFighterConfig(p && p.owner, g).combat.projectileRole || {};
    const dx = p.vx / sp, dir = sgn(p.vx);
    if (p.skim) {
      // 鏟腳：輕傷但一定把人絆到半空（剛好接追擊／小鬼回傳）
      g.applyHit(p.owner, o, { dmg: p.dmg * 0.7, kb: (PR.skimKb ?? 820), dirX: dir * 0.25, dirY: -1, grade: 2, px: p.x, py: p.y, chargeU: 0, isSkill: true });
      return 'trip';
    }
    const grade = p.isBatteringRam ? 4 : p.isThrowChunk ? (p.u >= 0.75 ? 4 : 3) : (p.u >= 0.75 ? 3 : p.u >= 0.4 ? 2 : 1);
    if (this.isHeavyProjectile(p)) {
      g.applyHit(p.owner, o, {
        dmg: p.dmg, kb: p.isBatteringRam ? p.kb : p.kb * (PR.heavyKbMult ?? 1.35),
        dirX: dir, dirY: p.isBatteringRam ? -0.08 : (PR.heavyDirY ?? -0.22),
        grade, px: p.x, py: p.y, chargeU: p.u, isSkill: true, isThrow: !!p.isThrowChunk,
        destructMult: p.isBatteringRam ? 6.5 : p.isBuildingRip ? 5.5 : (PR.heavyDestructMult ?? 3.2),
        evaporateGrey: !!p.evaporateGrey,
        comboTag: p.isBuildingRip ? 'BUILDING RIP' : '',
      });
      return 'heavy';
    }
    const wall = this.wallBehind(o, dir, PR.pinRangePx ?? 120);
    if (wall && !o.launched) {
      // 釘牆：短硬直＋貼牆，牆面龜裂；這 0.45 秒就是你衝上去的邀請函
      g.applyHit(p.owner, o, { dmg: p.dmg, kb: 300, dirX: dir, dirY: 0, grade: 2, px: p.x, py: p.y, chargeU: 0, isSkill: true });
      if (!o.ko) {
        o.launched = false; o.vx = dir * 360; o.vy = 0;
        o.hitstun = Math.max(o.hitstun || 0, PR.pinStunSec ?? 0.45);
        if (o.setState) o.setState('hitstun');
      }
      g.world.damageCircle(wall.x, o.y - 44, 22, 70, { dirX: dir, dirY: 0 });
      if (g.fx.crack) g.fx.crack(wall.x, o.y - 44, 34, '#ffffff');
      g.sfx.crack(0.6);
      g.fx.text(o.x, o.y - 96, '釘!!', 40, '#ffffff', 0.4, { priority: 2, dx: -dir, dy: -0.4 });
      return 'pin';
    }
    g.applyHit(p.owner, o, {
      dmg: p.dmg * (PR.lightChipMult ?? 0.6), kb: p.kb, dirX: dx, dirY: 0,
      grade: 1, px: p.x, py: p.y, chargeU: 0, isSkill: true, noInterrupt: true,
    });
    return 'chip';
  }

  // 蓄力放招的瞬間把身邊的敵方小鬼全部震飛（u 越高範圍越大、飛越遠）——蓄力流對召喚流的解答
  repelShikigami(f, radius, u = 0.5) {
    const g = this.g;
    let n = 0;
    for (const s of this.shikigami) {
      if (sameTeam(s.owner, f) || s.hp <= 0 || s.isGiant || s.aiState === 'missile') continue;
      const dx = s.x - f.x, dy = s.y - (f.y - 44);
      if (Math.hypot(dx, dy) > radius) continue;
      s.repelT = 0.5 + u * 0.35;
      s.vx = sgn(dx || f.facing) * (700 + u * 500);
      s.vy = -420 - u * 220;
      s.attackCd = Math.max(s.attackCd || 0, 1.1 + u * 0.6);
      g.particles.spawn(PK.SPARK, s.x, s.y, s.vx * 0.3, -120, 0.2, 3, '#ffffff');
      n++;
    }
    if (n > 0) g.fx.ring(f.x, f.y - 44, 14, radius, 0.26, '#ffffff', 3.5);
    return n;
  }

  // OVERCHARGE 反震保齡球 / PRISM 碎鏡稜鏡飛彈：將敵方小鬼轉化為高速軟鎖定貫穿砲彈倒射回召喚師本體（命中蒸發白血）
  convertImpToBowlingMissile(attacker, s, speedOverride = null, homingSec = null) {
    if (!attacker || !s || s.hp <= 0) return false;
    const g = this.g, BK = getFighterConfig(attacker, g).allKeyCharge;
    const sp = speedOverride || BK.impBowlingSpeed || 1650;
    const o = attacker.opp;
    const tx = o ? o.x : s.x + attacker.facing * 420;
    const ty = o ? o.y - 44 : s.y;
    const dx = tx - s.x, dy = ty - s.y, L = Math.hypot(dx, dy) || 1;
    s.owner = attacker;
    s.aiState = 'missile';
    s.isBowling = true;
    s.evaporateGrey = true;
    s.homingT = homingSec ?? (BK.impBowlingHomingSec || 0.25);
    s.missilePower = 1.0;
    s.vx = (dx / L) * sp;
    s.vy = (dy / L) * sp;
    s.bounces = 0;
    s.hitCd = 0;
    s.col = attacker.ch.color;
    s.col2 = attacker.ch.color2;
    s.life = Math.max(s.life, 2.2);
    g.fx.ring(s.x, s.y, 8, 62, 0.2, attacker.ch.color2, 4);
    g.sfx.whoosh(0.9);
    return true;
  }

  // EARTH 連鎖共振（Chain Tremor）：破土石柱頂中敵人／小鬼／浮石時，全場 HOVER 浮石同步原地炸開 140px 震盪波
  triggerChainTremor(owner) {
    const g = this.g, eCfg = getAbilityConfig(owner, 'earth', g);
    const rad = eCfg.chainTremorRadius || 140;
    const o = owner.opp;
    let count = 0;
    for (const p of this.projectiles) {
      if (p.owner !== owner || p.stoneMode !== 'HOVER') continue;
      count++;
      g.fx.ring(p.x, p.y, 12, rad, 0.24, '#f4b938', 4.5);
      g.dustBurst(p.x, p.y, 6, 0.7);
      for (const s of this.shikigami) {
        if (!sameTeam(s.owner, owner) && s.hp > 0 && Math.hypot(s.x - p.x, s.y - p.y) <= rad) {
          const d = sgn(s.x - p.x || owner.facing);
          s.vx = d * 1100; s.vy = -620;
          s.repelT = 0.7;
          s.hp -= 35;
        }
      }
      if (o && !o.ko && Math.hypot(o.x - p.x, (o.y - 44) - p.y) <= rad) {
        o.vy = Math.min(o.vy, -620);
        o.onGround = false;
        o.launched = true;
        o.hitstun = Math.max(o.hitstun, 0.36);
        if (g.registerComboHit) g.registerComboHit(owner, o, { dmg: 18, speed: Math.hypot(o.vx, o.vy), tag: 'CHAIN TREMOR' });
        o.hp = Math.max(1, o.hp - 18);
      }
    }
    if (count > 0) {
      g.sfx.earthRise(0.65);
      g.cam.shakeTier(1, 0, -1);
    }
    return count;
  }

  // EARTH 蓄力 K 打牆「推土機巨型岩板（Bulldozer Slab）」：撕下巨型鋼筋水泥岩板 1350 px/s 無損碾碎小鬼與投射物
  spawnBulldozerSlab(owner, u = 0.5) {
    const g = this.g, eCfg = getAbilityConfig(owner, 'earth', g);
    const sp = eCfg.bulldozerSpeed || 1350;
    const sx = owner.x + owner.facing * 56, sy = owner.y - 46;
    g.world.damageCircle(sx, sy, 52, 520, { dirX: owner.facing, dirY: 0 });
    const slab = {
      owner, cfg: eCfg, x: sx, y: sy,
      vx: owner.facing * sp, vy: 0,
      size: 66, u,
      isEarthRock: true,
      isBulldozerSlab: true,
      stoneMode: 'DIRECT',
      trailHistory: [],
      dmg: 84 + u * 48,
      kb: 1520 + u * 360,
      life: 1.55,
      pierce: 99,
      rot: 0, vr: 0,
      col: '#5e5347',
    };
    this.initRockGeometry(slab);
    this.projectiles.push(slab);
    g.sfx.wallBreak(0.95);
    g.cam.shakeTier(2, owner.facing, 0);
    g.dustBurst(sx, sy, 12, 1.0, owner.facing);
    g.fx.ring(sx, sy, 12, 92, 0.24, '#f4b938', 5);
    g.fx.text(sx, sy - 58, '裂!!', 42, '#ffd36b', 0.40, { priority: 2, dx: owner.facing, dy: -0.2 });
    return slab;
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
    // 1. 更新碎石彈、E 投擲塊、懸浮浮石、三態軟鎖定地葬石與小鬼聯動引爆
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;   // 連鎖引爆會一次拿掉好幾顆，後面的位置可能已經空了
      const pRC = getFighterConfig(p.owner, g);
      const SH = pRC.combat.stoneHoming, SY = pRC.combat.impStoneSynergy;
      const ER = getAbilityConfig(p.owner || p, 'earth', g).earthRocks;
      p.life -= dt;
      if (p.lockFlash > 0) p.lockFlash = Math.max(0, p.lockFlash - dt);
      const opp = p.owner.opp;

      // 護身衛星石（ORBIT）：環繞地葬本體旋轉；敵方小鬼衝入直接撞爆並消耗 1 顆衛星石
      if (p.stoneMode === 'ORBIT') {
        if (!p.owner || p.owner.ko || p.life <= 0) {
          this.projectiles.splice(i, 1);
          continue;
        }
        p.orbitClock = (p.orbitClock || 0) + dt * (p.orbitSpeed || 4.4);
        const ang = p.orbitClock + (p.orbitPhase || 0);
        const rx = p.orbitRadius || 62, ry = (p.orbitRadius || 62) * 0.72;
        p.x = p.owner.x + Math.cos(ang) * rx;
        p.y = (p.owner.y - 46) + Math.sin(ang) * ry;
        p.rot += (p.vr || 3) * dt;
        // 護體撞碎敵方小鬼
        let crushed = false;
        for (const s of this.shikigami) {
          if (s.owner === p.owner || s.hp <= 0 || s.isGiant) continue;
          if (Math.hypot(s.x - p.x, s.y - p.y) <= 38) {
            s.hp = 0;
            g.fx.ring(s.x, s.y, 6, 56, 0.18, '#f4b938', 3.5);
            g.dustBurst(s.x, s.y, 6, 0.65);
            g.sfx.crack(0.8);
            crushed = true;
            break;
          }
        }
        if (crushed) {
          this.projectiles.splice(i, 1);
          this._redistributeOrbitAngles(p.owner);
        }
        continue;
      }

      // 懸浮待命浮石（HOVER）：上浮 130px → 微重力懸浮 1.8s → 萬石齊發錯落啟動 → 空中彈射牆
      if (p.stoneMode === 'HOVER') {
        if (p.barrageArmed) {
          p.barrageDelay -= dt;
          if (p.barrageDelay <= 0) {
            this.convertRockToMode(p, 'AIR_HOMING', Math.max(p.u || 0.4, 0.55));
          } else {
            p.vx = 0; p.vy = 0; p.rot += dt * 10;
            continue;
          }
        } else {
          if (p.y > p.hoverTargetY + 4) {
            p.vy = clamp((p.hoverTargetY - p.y) * 11, -720, -140);
            p.y += p.vy * dt;
          } else {
            p.vy = Math.sin(g.time * 5 + p.x * 0.05) * 16;
            p.y += p.vy * dt;
            p.hoverT -= dt;
          }
          p.rot += p.vr * dt;
          if (p.hoverT <= 0 || p.life <= 0) {
            g.dustBurst(p.x, p.y, 5, 0.5);
            this.projectiles.splice(i, 1);
            continue;
          }
          // 微型空中 Ricochet 牆壁：高速擊飛中（>= 600 px/s）敵人撞上 HOVER 浮石 → 反彈係數 0.78 + 4 幀卡肉 + 浮石碎裂
          if (opp && !opp.ko && opp.launched) {
            const osp = Math.hypot(opp.vx, opp.vy);
            if (osp >= ER.rockRicochetMinSpeed && Math.hypot(opp.x - p.x, (opp.y - 44) - p.y) <= p.size * 0.5 + 28) {
              const toOwn = p.owner.x - opp.x;
              const rx = Math.abs(toOwn) > 16 ? sgn(toOwn) : -sgn(opp.vx || 1);
              const ry = opp.y < p.owner.y - 55 ? 0.55 : -0.35;
              const rn = Math.hypot(rx, ry) || 1;
              const newSp = osp * ER.rockRicochetBounce;
              opp.vx = (rx / rn) * newSp;
              opp.vy = (ry / rn) * newSp;
              opp.bounces = (opp.bounces || 0) + 1;
              opp.hitstun = Math.max(opp.hitstun, 0.42);
              if (g.registerComboHit) g.registerComboHit(p.owner, opp, { speed: newSp, tag: 'ROCK RICOCHET' });
              g.hitstop((ER.rockRicochetHitstopFrames || 4) / 60, opp.idx);
              g.sfx.crack(0.88);
              g.cam.shakeTier(1, rx / rn, ry / rn);
              g.fx.ring(p.x, p.y, 8, 72, 0.22, '#f4b938', 4);
              g.dustBurst(p.x, p.y, 8, 0.75);
              this.projectiles.splice(i, 1);
              continue;
            }
          }
          continue;
        }
      }

      if (p.stoneMode === 'POP_HOMING' && p.popT > 0) {
        p.popT -= dt;
        p.vy += 1200 * dt;
        if (p.popT <= 0 && opp && !opp.ko) {
          p.locked = true;
          p.lockFlash = 0.14; p.lockFlashMax = 0.14;
          const dx = opp.x - p.x, dy = (opp.y - 44) - p.y, L = Math.hypot(dx, dy) || 1;
          p.vx = (dx / L) * SH.homingSpeed;
          p.vy = (dy / L) * SH.homingSpeed;
          g.fx.ring(p.x, p.y, 4, 46, 0.18, '#5ee7ff', 3);
        }
      } else if ((p.stoneMode === 'POP_HOMING' || p.stoneMode === 'AIR_HOMING' || p.impBoosted) && p.homingT > 0 && opp && !opp.ko) {
        p.homingT -= dt;
        const curAng = Math.atan2(p.vy, p.vx);
        const desAng = Math.atan2((opp.y - 44) - p.y, opp.x - p.x);
        const diff = normAng(desAng - curAng);
        const turnRate = (p.isEarthRock && ER) ? ER.rockHomingTurnRate : SH.steerRateRad;
        const maxTurn = turnRate * dt;
        const nextAng = curAng + clamp(diff, -maxTurn, maxTurn);
        const spd = Math.max(SH.homingSpeed, Math.hypot(p.vx, p.vy));
        p.vx = Math.cos(nextAng) * spd;
        p.vy = Math.sin(nextAng) * spd;
      } else if (p.skim) {
        // 貼地滾：黏著地表走，遇到牆才撞
        p.vy = 0;
        const sy = g.world.surfaceY(p.x + p.vx * dt, p.y - 30) - p.size * 0.5 - 2;
        if (Math.abs(sy - p.y) < 40) p.y = sy;
        if (Math.random() < 0.4) g.particles.spawn(PK.SPARK, p.x - sgn(p.vx) * p.size * 0.4, p.y + p.size * 0.4, -p.vx * 0.1, rnd(-140, -40), 0.18, 2.4, '#c9a57a');
      } else if (p.stoneMode === 'DIRECT') {
        if (!p.isBatteringRam) p.vy += 90 * dt;
      } else {
        p.vy += (p.isThrowChunk ? 260 : 420) * dt;
      }
      if (p.stoneMode && p.stoneMode !== 'HOVER') {
        if (!p.trailHistory) p.trailHistory = [];
        p.trailHistory.push({ x: p.x, y: p.y });
        if (p.trailHistory.length > 12) p.trailHistory.shift();
      }
      // 防穿樓：速度 > 1500 px/s 的投射物切 3 步以上子步進，碰到第一格實心就停在那裡交給下面的撞牆判定
      const pSp = Math.hypot(p.vx, p.vy);
      if (pSp > 1500) {
        const nSub = Math.max(3, Math.ceil(pSp * dt / (w.cell * 0.5)));
        for (let k = 0; k < nSub; k++) {
          p.x += p.vx * dt / nSub; p.y += p.vy * dt / nSub;
          if (w.solidAt(p.x, p.y)) break;
        }
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
      if (p.isOverloaded && Math.random() < 0.65) {
        g.particles.spawn(PK.SPARK, p.x, p.y, -p.vx * 0.15 + rnd(-60, 60), -p.vy * 0.15 + rnd(-60, 60), 0.16, 2.8, Math.random() < 0.5 ? '#5ee7ff' : '#ff6a2b');
      }
      if (p.life <= 0 || p.x < 0 || p.x > w.W || p.y > w.H) { this.projectiles.splice(i, 1); continue; }

      // 高速地葬石（>= 650 px/s 且 !impBoosted）撞上己方小鬼 → 雙模式引爆彈射！
      if (p.stoneMode && !p.impBoosted && Math.hypot(p.vx, p.vy) >= SY.minTriggerSpeed) {
        for (const s of this.shikigami) {
          if (s === p.kicker || s.owner !== p.owner || s.isGiant || s.aiState === 'missile' || s.hp <= 0) continue;
          if (Math.hypot(p.x - s.x, p.y - s.y) <= p.size * 0.5 + 30) {
            this.detonateImpWithStone(p, s);
            break;
          }
        }
      }

      // EARTH 推土機巨型岩板（無損碾碎所有敵方小鬼與敵方投射物不減速）＋ 貫穿型萬石齊發（撞飛敵方小鬼並繼續飛行鎖定）
      if (p.isBulldozerSlab || p.isBarrage) {
        for (const s of this.shikigami) {
          if (s.owner === p.owner || s.hp <= 0) continue;
          if (Math.hypot(p.x - s.x, p.y - s.y) <= p.size * 0.5 + 34) {
            s.vx = sgn(p.vx || p.owner.facing) * 1250;
            s.vy = -540;
            s.hp = 0;
            g.dustBurst(s.x, s.y, 5, 0.6);
            g.fx.ring(s.x, s.y, 6, 48, 0.16, '#f4b938', 3);
          }
        }
        if (p.isBulldozerSlab) {
          for (let j = this.projectiles.length - 1; j >= 0; j--) {
            if (j === i) continue;
            const other = this.projectiles[j];
            if (other.owner === p.owner || other.isBulldozerSlab) continue;
            if (Math.hypot(p.x - other.x, p.y - other.y) <= (p.size + other.size) * 0.55) {
              g.dustBurst(other.x, other.y, 4, 0.5);
              this.projectiles.splice(j, 1);
              if (j < i) i--;
            }
          }
        }
      }

      if (opp && !opp.ko && !(p.isBatteringRam && p.hitOppRam) && !(p.isBulldozerSlab && p.hitOppSlab)) {
        const hb = opp.hurtbox();
        if (overlap({ x: p.x - p.size * 0.5, y: p.y - p.size * 0.5, w: p.size, h: p.size }, hb)) {
          if (p.isOverloaded) {
            this.triggerOverloadBlast(p, p.x, p.y);
          } else {
            const sp = Math.hypot(p.vx, p.vy) || 1;
            this.projectileHit(p, opp, sp);
            if (p.isBatteringRam) {
              p.hitOppRam = true;
              g.cam.shakeTier(3, p.vx / sp, p.vy / sp, 18, ER ? ER.ramShakeDecay : 0.70);
              g.fx.text(p.x, p.y - 52, '碎!!', 46, '#ffd36b', 0.44, { priority: 2, dx: p.vx / sp, dy: p.vy / sp });
            } else if (p.isBulldozerSlab) {
              p.hitOppSlab = true;
              g.cam.shakeTier(3, p.vx / sp, 0);
              g.fx.text(p.x, p.y - 56, '轟!!', 46, '#ffd36b', 0.44, { priority: 2, dx: p.vx / sp, dy: -0.1 });
            } else if (p.isThrowChunk && p.u >= 0.5) {
              g.fx.text(p.x, p.y - 44, '砸!!', 42, '#ffd36b', 0.42, { priority: 2, dx: p.vx / sp, dy: p.vy / sp });
            }
          }
          g.dustBurst(p.x, p.y, 6, 0.7);
          if (!p.isBatteringRam && !p.isBulldozerSlab) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      }
      if (this.damagePillarsInBox({ x: p.x - p.size * 0.5, y: p.y - p.size * 0.5, w: p.size, h: p.size }, (p.isBatteringRam || p.isBulldozerSlab) ? 600 : p.dmg * 1.4, sgn(p.vx))) {
        if (p.isOverloaded) this.triggerOverloadBlast(p, p.x, p.y);
        if (p.isBatteringRam || p.isBulldozerSlab) { /* 無損貫穿 */ }
        else if (p.pierce > 0) { p.pierce--; p.vx *= 0.85; } else { this.projectiles.splice(i, 1); continue; }
      }
      if (w.solidAt(p.x, p.y)) {
        if (p.isOverloaded) this.triggerOverloadBlast(p, p.x, p.y);
        const broken = w.damageCircle(p.x, p.y, p.size * ((p.isBatteringRam || p.isBulldozerSlab) ? 1.55 : p.isThrowChunk ? 1.45 : 1.15), (p.isBatteringRam || p.isBulldozerSlab) ? 900 : 110 + p.u * 300, { dirX: sgn(p.vx), dirY: sgn(p.vy) });
        g.dustBurst(p.x, p.y, 5, 0.6);
        g.sfx.crack(0.45 + p.u * 0.4);
        if ((p.isBatteringRam || p.isBulldozerSlab) && broken > 0) {
          g.cam.shakeTier(2, sgn(p.vx), sgn(p.vy), 13, ER ? ER.ramShakeDecay : 0.70);
        } else if (p.pierce > 0 && broken > 0) {
          p.pierce--;
          p.vx *= 0.88; p.vy *= 0.88;
        } else {
          this.projectiles.splice(i, 1);
        }
      }
    }

    // 2. 更新百鬼之主三種式神（含智慧回傳舉球 Alley-Oop ＋ 小鬼自主踢石頭 Imp Rock Kick）
    for (let i = this.shikigami.length - 1; i >= 0; i--) {
      const s = this.shikigami[i];
      const sRC = getFighterConfig(s.owner, g);
      const hCfg = getAbilityConfig(s.owner || s, 'hyakki', g);
      const SY = sRC.combat.impStoneSynergy;
      const sCeilY = sRC.physics.ceilY;
      s.life -= dt;
      if (s.attackCd > 0) s.attackCd -= dt;
      if (s.hitCd > 0) s.hitCd -= dt;
      if (s.alleyCd > 0) s.alleyCd = Math.max(0, s.alleyCd - dt);
      if (s.kickCd > 0) s.kickCd = Math.max(0, s.kickCd - dt);
      if (s.coordTimer > 0) s.coordTimer = Math.max(0, s.coordTimer - dt);
      if (s.strikeAnim > 0) s.strikeAnim = Math.max(0, s.strikeAnim - dt);
      if (s.squashT > 0) s.squashT = Math.max(0, s.squashT - dt);
      if (s.controlledT > 0) s.controlledT = Math.max(0, s.controlledT - dt);
      if (s.orderT > 0) { s.orderT = Math.max(0, s.orderT - dt); if (s.orderT <= 0) s.order = null; }

      const busy = s.aiState === 'missile' || s.strikeAnim > 0;
      if (s.hp <= 0 || (s.evictPending && !busy) || s.life <= 0 || (s.isGiant && s.strikesLeft <= 0 && s.strikeAnim <= 0)) {
        if (s.owner && s.owner.puppetTarget === s) s.owner.puppetTarget = null;
        g.fx.ring(s.x, s.y, 8, 44 * s.scale, 0.22, s.col, 2.5);
        g.dustBurst(s.x, s.y, 6, 0.55);
        this.shikigami.splice(i, 1);
        continue;
      }

      // 玩家正在直接操控這隻式神：跳過自動 AI，由 controlShikigami 全權驅動
      if (s.controlledT > 0) continue;

      if (s.aiState === 'emerge') {
        s.emergeT -= dt;
        if (s.emergeT <= 0) s.aiState = s.isGiant ? 'guard' : 'pursue';
        continue;
      }

      const o = s.owner.opp;
      if (!o || o.ko) continue;

      // 戰術號令（上+K 俯衝包夾／下+K 回防護主／後+K 繞背夾擊）
      if (s.order && s.orderT > 0 && s.aiState !== 'missile') {
        let tx = o.x, ty = o.y - 44, spd = s.isGiant ? 560 : 720;
        if (s.order === 'guard') {
          tx = s.owner.x + sgn(o.x - s.owner.x || s.owner.facing) * 62;
          ty = s.owner.y - (s.species === 'crow' ? 92 : 44);
        } else if (s.order === 'flank') {
          tx = o.x - sgn(o.facing || 1) * 68;
          ty = o.y - (s.species === 'crow' ? 86 : 36);
        } else if (s.order === 'dive') {
          tx = o.x;
          ty = o.y - (s.orderT > 1.7 ? 155 : 40);
          spd = 820;
        }
        const ddx = tx - s.x, ddy = ty - s.y, dd = Math.hypot(ddx, ddy) || 1;
        s.vx = lerp(s.vx, (ddx / dd) * Math.min(spd, dd * 10), Math.min(1, dt * 13));
        s.vy = lerp(s.vy, (ddy / dd) * Math.min(spd, dd * 10), Math.min(1, dt * 13));
        s.x = clamp(s.x + s.vx * dt, 52, w.W - 52);
        s.y = clamp(s.y + s.vy * dt, sCeilY + 48, w.groundY - 20);
        s.facing = sgn(o.x - s.x || s.facing);
        if (s.attackCd <= 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < (s.isGiant ? 130 : 88)) {
          s.attackCd = 0.55; s.strikeAnim = 0.18;
          const kx = s.order === 'guard' ? sgn(o.x - s.owner.x || s.facing) : sgn(s.owner.x - o.x || s.facing);
          const ky = s.order === 'dive' ? 0.85 : -0.32;
          g.applyHit(s.owner, o, {
            dmg: s.isGiant ? hCfg.giantDmg * 0.85 : 44,
            kb: s.isGiant ? hCfg.giantKb * 0.85 : 580,
            dirX: kx, dirY: ky, grade: s.isGiant ? 3 : 2, px: o.x, py: o.y - 44, chargeU: 0.4, isSkill: true,
            comboTag: s.order === 'flank' ? 'FLANK AMBUSH' : s.order === 'dive' ? 'SPIRIT DIVE' : 'GUARD INTERCEPT',
          });
          g.fx.ring(o.x, o.y - 44, 8, 56 * s.scale, 0.2, s.col2, 3);
        }
        continue;
      }

      if (s.aiState === 'missile') {
        if (s.homingT > 0) {
          s.homingT = Math.max(0, s.homingT - dt);
          const curAng = Math.atan2(s.vy, s.vx);
          const desAng = Math.atan2((o.y - 44) - s.y, o.x - s.x);
          const diff = normAng(desAng - curAng);
          const nextAng = curAng + clamp(diff, -6.5 * dt, 6.5 * dt);
          const spd = Math.hypot(s.vx, s.vy) || 1650;
          s.vx = Math.cos(nextAng) * spd;
          s.vy = Math.sin(nextAng) * spd;
        } else {
          s.vy += 320 * dt;
        }
        let nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
        // 防穿樓：超過 1500 px/s 的小鬼飛彈沿線段取樣，第一個碰牆的點就當這一步的終點
        const mSp = Math.hypot(s.vx, s.vy);
        if (mSp > 1500) {
          const nSub = Math.max(3, Math.ceil(mSp * dt / (w.cell * 0.5)));
          for (let k = 1; k <= nSub; k++) {
            const sx = s.x + s.vx * dt * k / nSub, sy = s.y + s.vy * dt * k / nSub;
            if (w.solidAt(sx + sgn(s.vx) * 18, sy) || w.solidAt(sx, sy + sgn(s.vy) * 18)) { nx = sx; ny = sy; break; }
          }
        }
        const sp = Math.hypot(s.vx, s.vy) || 1;
        if (s.hitCd <= 0 && overlap({ x: nx - 28, y: ny - 28, w: 56, h: 56 }, o.hurtbox())) {
          s.hitCd = 0.25;
          g.applyHit(s.owner, o, {
            dmg: hCfg.missileDmg * (0.8 + s.missilePower * 0.6) * (s.isBowling ? 1.25 : 1),
            kb: hCfg.missileKb * (0.85 + s.missilePower * 0.55) * (s.isBowling ? 1.25 : 1),
            dirX: s.vx / sp, dirY: s.vy / sp - 0.25,
            grade: 3, px: o.x, py: o.y - 44, chargeU: s.missilePower, isSkill: true, isThrow: true,
            evaporateGrey: !!s.evaporateGrey,
            comboTag: s.isBowling ? 'IMP BOWLING' : '',
          });
          g.fx.text(o.x, o.y - 72, '砸!!', 42, s.col2, 0.42, { priority: 2, dx: s.vx / sp, dy: -0.3 });
          g.fx.ring(o.x, o.y - 44, 10, 96, 0.24, s.col2, 4.5);
          s.vx = -s.vx * 0.66; s.vy = -Math.abs(s.vy) * 0.52 - 220;
          s.bounces++;
          if (s.bounces > hCfg.missileMaxBounces) s.aiState = 'pursue';
          continue;
        }
        const hitPillar = this.damagePillarsInBox({ x: nx - 20, y: ny - 20, w: 40, h: 40 }, 110 + s.missilePower * 120, sgn(s.vx));
        const hitX = hitPillar || w.solidAt(nx + sgn(s.vx) * 18, s.y);
        const hitY = w.solidAt(s.x, ny + sgn(s.vy) * 18);
        if (hitX || hitY) {
          w.damageCircle(nx, ny, 56, 180 + s.missilePower * 180, { dirX: sgn(s.vx), dirY: sgn(s.vy) });
          g.fx.ring(nx, ny, 8, 84, 0.22, s.col, 4);
          g.dustBurst(nx, ny, 7, 0.75);
          g.sfx.wallBreak(0.55);
          g.cam.shakeTier(sp >= 1100 ? 2 : 1, sgn(s.vx), sgn(s.vy));
          if (hitX) s.vx = -s.vx * 0.80;
          if (hitY) s.vy = -s.vy * 0.76;
          s.bounces++;
          if (s.bounces >= hCfg.missileMaxBounces) {
            s.aiState = s.isGiant ? 'guard' : 'pursue';
            s.vx *= 0.4; s.vy = -200;
          }
        } else {
          s.x = clamp(nx, 48, w.W - 48);
          s.y = clamp(ny, sCeilY + 40, w.groundY - 12);
        }
        s.facing = sgn(s.vx || s.facing);
        continue;
      }

      if (s.species === 'golem') {
        const pred = CombatDirector.predictPos(o, o.launched ? 0.12 : 0.04);
        const guardMode = s.owner.charging() && Math.abs(o.x - s.owner.x) < 380;
        const tx = guardMode
          ? s.owner.x + sgn(o.x - s.owner.x || s.owner.facing) * 76
          : pred.x - sgn(o.x - s.owner.x || 1) * 78;
        const ty = guardMode ? s.owner.y - 68 : pred.y - 72;
        const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1;
        const spd = hCfg.golemSpeed * (o.launched || s.coordTimer > 0 ? 1.45 : 1.0);
        s.vx = lerp(s.vx, (dx / d) * Math.min(spd, d * 10), Math.min(1, dt * 10));
        s.vy = lerp(s.vy, (dy / d) * Math.min(spd, d * 10), Math.min(1, dt * 10));
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.facing = sgn(o.x - s.x || s.facing);
        if (s.attackCd <= 0 && s.strikesLeft > 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 135) {
          s.strikesLeft--; s.attackCd = 0.62; s.strikeAnim = 0.22;
          const kx = o.launched ? sgn(s.owner.x - o.x || -s.facing) : sgn(o.x - s.owner.x || s.owner.facing);
          const ky = -0.22;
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

      if (s.species === 'crow') {
        const pred = CombatDirector.predictPos(o, 0.08);
        const hoverY = (!o.onGround || o.launched) ? pred.y - 84 : pred.y - 135;
        const tx = clamp(pred.x + sgn(s.x - pred.x || 1) * 32, 60, w.W - 60);
        const dx = tx - s.x, dy = hoverY - s.y, d = Math.hypot(dx, dy) || 1;
        const spd = hCfg.crowSpeed * (s.coordTimer > 0 ? 1.25 : 1);
        s.vx = lerp(s.vx, (dx / d) * Math.min(spd, d * 9), Math.min(1, dt * 11));
        s.vy = lerp(s.vy, (dy / d) * Math.min(spd, d * 9), Math.min(1, dt * 11));
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.facing = sgn(o.x - s.x || s.facing);
        if (o.launched && s.alleyCd <= 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 62) {
          this.triggerAlleyOop(s, o);
          continue;
        }
        const canDive = (!o.onGround || o.launched || s.coordTimer > 0) && !(s.owner.state === 'attack' && !o.launched);
        if (s.attackCd <= 0 && canDive && Math.hypot(o.x - s.x, (o.y - 54) - s.y) < 105) {
          s.attackCd = 0.72; s.strikeAnim = 0.20;
          const kx = sgn(s.owner.x - o.x || s.facing) * 0.35, ky = 0.92;
          g.applyHit(s.owner, o, {
            dmg: hCfg.crowDiveDmg * (0.85 + s.u * 0.45),
            kb: hCfg.crowDiveKb * (0.85 + s.u * 0.45),
            dirX: kx, dirY: ky, grade: 2, px: o.x, py: o.y - 44, chargeU: s.u, isSkill: true,
          });
          g.fx.smear(s.x, s.y, Math.PI * 0.45, 44, 1.3, s.col2, 0.12);
          g.fx.ring(o.x, o.y - 44, 6, 62, 0.2, s.col2, 3);
        }
        continue;
      }

      // (D) 影獸（hound）：智慧回傳舉球 ＋ 小鬼自主踢石頭（Imp Rock Kick）
      if ((o.launched || o.hitstun > 0) && s.alleyCd <= 0 && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 62) {
        if (this.triggerAlleyOop(s, o)) continue;
      }

      // 小鬼自主踢石頭起手蓄勢中（0.2s 視覺預警 → 950 px/s 踢出，0 震動無狀聲詞）
      if (s.kickWindupT > 0) {
        s.vx = 0;
        s.facing = sgn(o.x - s.x || s.facing);
        s.kickWindupT -= dt;
        if (s.kickWindupT <= 0) {
          const kt = s.kickTarget; s.kickTarget = null;
          s.kickCd = SY.impKickCooldown;
          s.strikeAnim = 0.16;
          if (kt && kt.debris) {
            const di = g.debris.list.indexOf(kt.debris);
            if (di >= 0) g.debris.list.splice(di, 1);
          }
          const kx = kt ? kt.x : s.x + s.facing * 20;
          const ky = kt ? kt.y : s.y;
          const dxk = o.x - kx, dyk = (o.y - 44) - ky, Lk = Math.hypot(dxk, dyk) || 1;
          const stone = this.launchEarthStone(s.owner, kx, ky, 'DIRECT', 0.15);
          stone.vx = (dxk / Lk) * SY.impKickSpeed;
          stone.vy = (dyk / Lk) * SY.impKickSpeed * 0.25 + SY.impKickVy;
          stone.fromImpKick = true;
          stone.kicker = s;
          g.sfx.whoosh(0.65);
          g.dustBurst(s.x, s.y + 14, 5, 0.5, -s.facing);
        }
        continue;
      }

      // 檢測觸發小鬼自主踢石頭（防彈幕護欄：同時間場上僅允許 1 隻小鬼起手）
      const oppDist = Math.hypot(o.x - s.x, (o.y - 44) - s.y);
      if (s.kickCd <= 0 && oppDist >= SY.impKickMinOppDist && oppDist <= SY.impKickMaxOppDist) {
        const anotherKicking = this.shikigami.some(other => other !== s && other.owner === s.owner && other.kickWindupT > 0);
        if (!anotherKicking) {
          let found = null;
          for (const d of g.debris.list) {
            if (Math.hypot(d.vx, d.vy) < 150 && Math.hypot(d.x - s.x, d.y - s.y) <= SY.impKickSearchRadius) {
              found = { x: d.x, y: d.y, debris: d };
              break;
            }
          }
          if (found) {
            s.kickWindupT = SY.impKickWindupSec;
            s.kickTarget = found;
            s.vx = 0;
            continue;
          }
        }
      }

      // 被震飛中：純拋物線飛走，不追人也不咬人
      if (s.repelT > 0) {
        s.repelT -= dt;
        s.vy = Math.min(1100, s.vy + 1800 * dt);
        s.vx *= Math.exp(-dt * 2.2);
        const rx = clamp(s.x + s.vx * dt, 48, w.W - 48);
        if (!w.solidAt(rx + sgn(s.vx) * 16, s.y)) s.x = rx; else s.vx = -s.vx * 0.4;
        const ry = clamp(s.y + s.vy * dt, sCeilY + 40, w.groundY - 14);
        if (s.vy > 0 && w.solidAt(s.x, ry + 18)) s.vy = 0; else s.y = ry;
        continue;
      }
      const guardOwner = s.owner.charging() && Math.abs(o.x - s.owner.x) < 280;
      const wantOffset = guardOwner
        ? (s.owner.x + sgn(o.x - s.owner.x || s.owner.facing) * 58) - o.x
        : (o.state === 'block' || o.state === 'blockstun') ? -o.facing * 52 : sgn(o.x - s.owner.x || 1) * 42;
      const tx = clamp(o.x + wantOffset, 64, w.W - 64);
      const ty = o.y - 34;
      const dx = tx - s.x, dy = ty - s.y;
      const moveDir = Math.abs(dx) > 12 ? sgn(dx) : 0;
      s.vx = lerp(s.vx, moveDir * hCfg.speed, Math.min(1, dt * 10));
      const wallAhead = moveDir !== 0 && w.solidAt(s.x + moveDir * 24, s.y - 6);
      const onFloor = w.solidAt(s.x, s.y + 22);
      if (onFloor) {
        s.vy = Math.min(0, s.vy);
        if (wallAhead || dy < -65) s.vy = -720;
      } else {
        s.vy = Math.min(1100, s.vy + 1800 * dt);
        if (wallAhead && dy < 0) s.vy = Math.min(s.vy, -460);
      }
      const nx = clamp(s.x + s.vx * dt, 48, w.W - 48);
      if (!w.solidAt(nx + sgn(s.vx) * 16, s.y)) s.x = nx;
      const ny = clamp(s.y + s.vy * dt, sCeilY + 40, w.groundY - 14);
      if (s.vy > 0 && w.solidAt(s.x, ny + 18)) { s.vy = 0; } else { s.y = ny; }
      s.facing = sgn(o.x - s.x || s.facing);

      const ownerComboing = s.owner.state === 'attack' && o.hitstun > 0;
      if (s.attackCd <= 0 && !o.launched && !ownerComboing && Math.hypot(o.x - s.x, (o.y - 44) - s.y) < 62) {
        s.attackCd = 0.68;
        s.strikeAnim = 0.18;
        if (o.state === 'block' || o.state === 'blockstun') {
          o.hitstun = 0.36; o.setState('hitstun'); o.vx = s.facing * 260;
          g.sfx.hit(2); g.cam.shakeTier(1, s.facing, 0);
          g.fx.ring(o.x, o.y - 44, 8, 68, 0.22, '#ffd400', 4);
          g.fx.text(o.x, o.y - 80, '破!!', 36, '#ffd400', 0.38, { priority: 1, dx: s.facing, dy: -0.3 });
        } else {
          if (o.charging()) {
            // 蓄力霸體：小鬼咬得到肉但咬不斷氣——只削一半血，自己被彈開、要隔久一點才能再咬
            o.hp = Math.max(g.playMode === 'practice' ? 1 : 0, o.hp - hCfg.harassDmg * 0.5);
            o.flash = 0.05;
            s.repelT = 0.42; s.vx = -s.facing * 560; s.vy = -380; s.attackCd = 1.3;
            g.sfx.block(0.4);
            g.fx.ring(o.x, o.y - 44, 6, 46, 0.18, '#ffffff', 2.5);
            continue;
          }
          o.hp = Math.max(g.playMode === 'practice' ? 1 : 0, o.hp - hCfg.harassDmg);
          o.flash = 0.06;
          o.slowT = Math.max(o.slowT || 0, hCfg.harassSlowSec);
          if (o.canAct()) {
            o.hitstun = Math.max(o.hitstun, hCfg.harassStunSec);
            o.setState('hitstun');
          }
          g.sfx.hit(0);
          g.fx.smear(s.x, s.y, s.facing > 0 ? 0 : Math.PI, 32 * s.scale, 1.1, s.col2, 0.09);
          g.fx.ring(o.x, o.y - 44, 4, 34, 0.16, s.col, 2.5);
        }
      }
    }

    // 3. 更新地葬之王石柱（生長期單向托舉 One-Way Lift ＋ 重疊延後實體化 ghostPassSet ＋ 0.3s 溫和滑推）
    const lowSpd = g.tune.camera.shakeTiers.lowSpeedScrapeThreshold;
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      const pRC = getFighterConfig(p.owner, g);
      const eCfg = getAbilityConfig(p.owner || p, 'earth', g);
      const D = pRC.destruction;
      p.life -= dt;
      if (p.shakeT > 0) p.shakeT = Math.max(0, p.shakeT - dt);
      if (p.life <= 0 || p.hp <= 0) {
        g.dustBurst(p.x, p.baseY - p.curH * 0.5, 10, 0.8);
        for (let k = 0; k < 7; k++) g.debris.spawn(p.x + rnd(-p.w * 0.4, p.w * 0.4), p.baseY - rnd(0, Math.max(20, p.curH)), rnd(10, 22), rnd(10, 18), rnd(-240, 240), rnd(-320, -60), p.col2, 2.5);
        g.sfx.wallBreak(0.6);
        this.pillars.splice(i, 1);
        continue;
      }
      if (p.delayT > 0) { p.delayT = Math.max(0, p.delayT - dt); continue; }
      if (p.seekT > 0 && p.mode === 'launchPillar') {
        // 地裂一路追過去：每幀朝對手目前 x 前進，留下一串裂縫與塵土
        p.seekT = Math.max(0, p.seekT - dt);
        const tgt = p.seekTarget && !p.seekTarget.ko ? p.seekTarget.x : p.x;
        const step = p.seekSpeed * dt;
        const ddx = tgt - p.x;
        p.x = Math.abs(ddx) <= step ? tgt : p.x + sgn(ddx) * step;
        p.x = clamp(p.x, 100, g.world.W - 100);
        p.baseY = g.world.surfaceY(p.x, g.world.groundY - 120);
        p.trailT = (p.trailT || 0) - dt;
        if (p.trailT <= 0) {
          p.trailT = 0.03;   // 只留短命火花當「地底有東西在跑」的提示，裂痕只在到站那一下畫一次（畫面減法）
          g.particles.spawn(PK.SPARK, p.x, p.baseY - 4, rnd(-60, 60), rnd(-300, -140), 0.16, 3, p.col);
        }
        if (Math.abs(ddx) <= step) p.seekT = 0;
        if (p.seekT <= 0) { g.dustBurst(p.x, p.baseY, 6, 0.6); g.sfx.crack(0.5); g.fx.crack(p.x, p.baseY, 40, p.col); }
        continue;
      }
      if (p.telegraphT > 0) {
        p.telegraphT = Math.max(0, p.telegraphT - dt);
        if (p.telegraphT <= 0) g.dustBurst(p.x, p.baseY, 8, 0.75);
        continue;
      }
      const prevTop = p.baseY - p.curH;
      const wasRising = p.riseT < p.riseSec;
      if (wasRising) {
        p.riseT = Math.min(p.riseSec, p.riseT + dt);
        p.curH = lerp(12, p.h, easeOut(p.riseT / p.riseSec));
      }
      const newTop = p.baseY - p.curH;
      const box = { x: p.x - p.w / 2, y: newTop, w: p.w, h: p.curH };

      // (1) 生長期單向托舉：屋頂上方角色平滑往上抬升，不卡住也不暴力彈飛
      if (wasRising && p.mode !== 'launchPillar') {
        for (const f of g.fighters) {
          if (f.ko || f.launched) continue;
          if (f.x + f.w * 0.45 >= box.x && f.x - f.w * 0.45 <= box.x + box.w && f.y <= prevTop + 14 && f.y >= newTop - 8) {
            f.y = newTop;
            f.vy = Math.min(0, f.vy);
            f.onGround = true;
          }
        }
      }

      // (2) 生成完成瞬間：重疊角色進入 ghostPassSet，延後實體化防夾死
      if (!p.solidified && p.riseT >= p.riseSec) {
        p.solidified = true;
        for (const f of g.fighters) {
          if (!f.ko && overlap(box, f.body()) && f.y > newTop + 14) {
            p.ghostPassSet.add(f);
            p.ghostTimers.set(f, 0);
          }
        }
      }

      // (3) 維護 ghostPassSet：離開即恢復實心；停留超過 0.3s 溫和水平滑推出最近邊緣
      for (const f of [...p.ghostPassSet]) {
        if (!overlap(box, f.body()) || f.y <= newTop + 14) {
          p.ghostPassSet.delete(f);
          p.ghostTimers.delete(f);
        } else {
          const t = (p.ghostTimers.get(f) || 0) + dt;
          p.ghostTimers.set(f, t);
          if (t >= (D.ghostSlideDelaySec || 0.30)) {
            const slideDir = f.x < p.x ? -1 : 1;
            f.x += slideDir * (D.ghostSlideSpeed || 380) * dt;
          }
        }
      }

      // EARTH 連鎖共振（Chain Tremor）：破土石柱頂中敵方小鬼或既有浮石時亦觸發全場浮石 140px 震盪波
      if (wasRising && p.mode === 'launchPillar' && !p.chainTremorFired) {
        let hitEntity = false;
        for (const s of this.shikigami) {
          if (s.hp > 0 && overlap(box, { x: s.x - 24, y: s.y - 24, w: 48, h: 48 })) {
            s.vy = -880; s.vx = sgn(s.x - p.x || 1) * 420;
            hitEntity = true;
          }
        }
        for (const pr of this.projectiles) {
          if (pr.stoneMode === 'HOVER' && overlap(box, { x: pr.x - pr.size * 0.5, y: pr.y - pr.size * 0.5, w: pr.size, h: pr.size })) {
            hitEntity = true;
          }
        }
        if (hitEntity) {
          p.chainTremorFired = true;
          this.triggerChainTremor(p.owner);
        }
      }

      for (const f of g.fighters) {
        if (f.ko || !overlap(box, f.body())) continue;
        if (p.ghostPassSet.has(f)) continue; // 幽靈穿出期間不阻擋
        if (f.y <= newTop + 14 && !f.launched) continue; // 站立在柱頂
        if (wasRising && !sameTeam(f, p.owner) && !p.hitOpp && p.mode === 'launchPillar') {
          p.hitOpp = true;
          g.applyHit(p.owner, f, {
            dmg: eCfg.slamDmg * (0.8 + p.u * 0.9),
            kb: eCfg.slamKb * (0.85 + p.u * 0.85),
            dirX: p.tilt ? sgn(p.tilt) * 0.55 : sgn(f.x - p.x || 1) * 0.25,
            dirY: -0.92,
            grade: p.u >= 0.75 ? 3 : 2,
            px: f.x, py: f.y - 24, chargeU: p.u, isSkill: true, comboTag: 'EARTH SPIKE',
          });
          f.vy = Math.min(f.vy, eCfg.launchVy * (0.9 + p.u * 0.35));
          f.onGround = false;
          if (!p.chainTremorFired) {
            p.chainTremorFired = true;
            this.triggerChainTremor(p.owner);
          }
        } else if (!wasRising && f.launched && Math.hypot(f.vx, f.vy) > 420) {
          const sp = Math.hypot(f.vx, f.vy);
          const normalX = f.x < p.x ? -1 : 1;
          p.hp -= sp * 0.14;
          p.shakeT = 0.18;
          if (p.hp <= 0) {
            f.vx *= 0.82;
            g.cam.shakeTier(sp >= lowSpd ? 2 : 1, -normalX, 0);
            if (sp >= lowSpd) g.fx.text(p.x, f.y - 60, '碎!!', 38, p.col, 0.40, { priority: 2, dx: -normalX, dy: -0.2 });
          } else {
            f.x = p.x + normalX * (p.w / 2 + f.w / 2 + 2);
            f.vx = normalX * Math.min(pRC.physics.maxSpeed * 0.85, Math.abs(f.vx) * eCfg.bounceBoost);
            f.vy = Math.min(f.vy - 240, -340);
            f.bounces++;
            g.cam.shakeTier(sp >= lowSpd ? 2 : 1, -normalX, 0);
            g.hitstop(pRC.hitstopMs.wallMax / 1000);
            g.sfx.wallBreak(0.65);
            g.dustBurst(p.x + normalX * p.w * 0.5, f.y - 44, 10, 0.9);
            g.fx.ring(p.x + normalX * p.w * 0.5, f.y - 44, 8, 86, 0.26, p.col, 4);
            if (sp >= lowSpd) g.fx.text(p.x, f.y - 68, '彈!!', 36, p.col, 0.38, { priority: 1, dx: normalX, dy: -0.3 });
          }
        } else if (!wasRising && p.mode === 'guardWall' && !sameTeam(f, p.owner)) {
          const normalX = f.x < p.x ? -1 : 1;
          f.x = p.x + normalX * (p.w / 2 + f.w / 2 + 1);
          if (sgn(f.vx) === -normalX) f.vx = 0;
        }
      }
    }
  }
}
