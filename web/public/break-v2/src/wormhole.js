'use strict';
// =====================================================================
// 裂隙（WORMHOLE）：藍橘雙向蟲洞無損傳送 × 空間坍縮
// - 方向 + 點按「術」：依序開啟藍門／橘門（最多一對，超過替換最舊）
//   （自己走路不觸發；衝刺、被擊飛、投射物、小鬼穿越時完全保留動能噴出，<= 2600 px/s）
// - 長按「術」0.35s 放開：雙門同時向內吸扯 180px 內敵人／碎石／小鬼後猛然坍縮閉合
// 數值集中於 config/tuning.json → characters.wormhole.ability
// =====================================================================
class WormholeSystem {
  constructor(g) {
    this.g = g;
    this.portals = [];         // { id, owner, slot: 'blue'|'orange', x, y, life, max, pulse, cdMap }
    this.nextId = 1;
    this.tpCount = new Map();  // entity -> { n, lastT } 防無限循環傳送
    this.flashes = [];         // 傳送閃光環
  }

  cfg(f) { return getAbilityConfig(f, 'wormhole', this.g); }
  static isWormhole(f) { return !!f && (f.charId === 'wormhole' || f.archetype === 'WORMHOLE'); }

  reset() {
    this.portals.length = 0;
    this.tpCount.clear();
    this.flashes.length = 0;
  }

  clearOwner(f) {
    this.portals = this.portals.filter(p => p.owner !== f);
  }

  cast(f, u, dirX = 0, dirY = 0) {
    const C = this.cfg(f);
    const hold = f.skillHoldT || 0;
    const mine = this.portals.filter(p => p.owner === f);
    if (hold >= C.wormholeCollapseHoldSec && mine.length >= 2) {
      return this.collapsePortals(f, mine);
    }
    return this.openPortal(f, dirX, dirY);
  }

  openPortal(f, dirX = 0, dirY = 0) {
    const g = this.g, C = this.cfg(f), fc = f.facing || 1;
    const ceilY = getFighterConfig(f, g).physics.ceilY;
    const mine = this.portals.filter(p => p.owner === f);
    let slot = 'blue';
    if (mine.length === 1) slot = mine[0].slot === 'blue' ? 'orange' : 'blue';
    else if (mine.length >= 2) {
      const oldest = mine.shift();
      slot = oldest.slot;
      const idx = this.portals.indexOf(oldest);
      if (idx >= 0) this.portals.splice(idx, 1);
    }

    // 依方向決定開門位置：下＝貼地板、上＝頭頂高空、前／無方向＝前方中距
    let px = f.x + (dirX ? dirX * C.wormholeOffsetPx : fc * C.wormholeOffsetPx);
    let py = f.y - 54;
    if (dirY > 0) {
      px = f.x + (dirX ? dirX * 90 : fc * 90);
      py = Math.min(g.world.groundY - 18, f.y - 16);
    } else if (dirY < 0) {
      px = f.x + (dirX ? dirX * 110 : fc * 80);
      py = Math.max(ceilY + 60, f.y - C.wormholeHighOffsetPx);
    }
    px = clamp(px, 64, g.world.W - 64);
    py = clamp(py, ceilY + 48, g.world.groundY - 14);

    const p = {
      id: this.nextId++,
      owner: f,
      cfg: C,
      slot,
      x: px, y: py,
      r: C.wormholeRadiusPx || 44,
      life: C.wormholeDurationSec || 12.0,
      max: C.wormholeDurationSec || 12.0,
      pulse: 0,
      cdMap: new Map(),
    };
    this.portals.push(p);
    // 內建破綻：開門瞬間極短手勢硬直
    f.skillCd = Math.max(f.skillCd || 0, C.cooldownSec || 0.22);
    const col = slot === 'blue' ? '#38bdf8' : '#fb923c';
    g.fx.ring(px, py, 6, p.r * 1.2, 0.22, col, 3.5);
    this.sfxPortal(slot === 'blue' ? 1.0 : 1.25);
    return { kind: 'wormholeOpen', portal: p };
  }

  collapsePortals(f, mine) {
    const g = this.g, C = this.cfg(f);
    const [p1, p2] = mine.slice(0, 2);
    const mx = (p1.x + p2.x) * 0.5, my = (p1.y + p2.y) * 0.5;
    const R = C.wormholeCollapseRadius || 180;

    // 移除這對門
    for (const p of [p1, p2]) {
      const idx = this.portals.indexOf(p);
      if (idx >= 0) this.portals.splice(idx, 1);
      g.fx.ring(p.x, p.y, R * 0.85, 8, 0.24, p.slot === 'blue' ? '#38bdf8' : '#fb923c', 4);
    }

    // 吸扯兩門 180px 內的敵人、投射物與敵方小鬼往中點對撞
    const o = f.opp;
    if (o && !o.ko) {
      const d1 = Math.hypot(o.x - p1.x, (o.y - 44) - p1.y);
      const d2 = Math.hypot(o.x - p2.x, (o.y - 44) - p2.y);
      if (Math.min(d1, d2) <= R + 20) {
        const dx = (mx - o.x) || f.facing, dy = (my - (o.y - 44)) - 30;
        const dn = Math.hypot(dx, dy) || 1;
        const kb = Math.min(C.wormholeMaxSpeed || 2600, C.wormholeCollapseKb || 1280);
        g.applyHit(f, o, {
          dmg: C.wormholeCollapseDmg || 56,
          kb, dirX: dx / dn, dirY: Math.min(-0.25, dy / dn),
          grade: 2, px: o.x, py: o.y - 44, chargeU: 0.6,
          isSkill: true, comboTag: 'WORMHOLE COLLAPSE!',
        });
      }
    }
    for (const pr of g.abilities.projectiles) {
      if (Math.min(Math.hypot(pr.x - p1.x, pr.y - p1.y), Math.hypot(pr.x - p2.x, pr.y - p2.y)) <= R) {
        const tx = o ? o.x : mx, ty = o ? o.y - 44 : my;
        const dx = tx - pr.x, dy = ty - pr.y, dn = Math.hypot(dx, dy) || 1;
        const sp = Math.min(C.wormholeMaxSpeed || 2600, Math.max(1100, Math.hypot(pr.vx, pr.vy) * 1.15));
        pr.vx = (dx / dn) * sp; pr.vy = (dy / dn) * sp; pr.owner = f;
      }
    }
    for (const s of g.abilities.shikigami) {
      if (s.hp <= 0) continue;
      if (Math.min(Math.hypot(s.x - p1.x, s.y - p1.y), Math.hypot(s.x - p2.x, s.y - p2.y)) <= R) {
        const dx = mx - s.x, dy = my - s.y, dn = Math.hypot(dx, dy) || 1;
        s.vx = (dx / dn) * 1150; s.vy = Math.min(-260, (dy / dn) * 1150);
        s.aiState = 'missile';
      }
    }

    g.impactVfx?.onElement('rift', mx, my);
    this.flashes.push({ x: mx, y: my, r: 16, maxR: 130, t: 0, max: 0.28, col: '#38bdf8' });
    g.hitstop(0.055, f.idx);
    g.cam.shakeTier(2, 0, -1, 11, C.shakeDecay || 0.70);
    g.fx.text(mx, my - 56, '裂!!', 44, '#38bdf8', 0.42, { priority: 2, dx: 0, dy: -1 });
    this.sfxCollapse();
    return { kind: 'wormholeCollapse', x: mx, y: my };
  }

  _canTeleport(ent, portal) {
    const C = this.cfg(portal.owner || portal);
    const last = portal.cdMap.get(ent);
    if (last !== undefined && (this.g.time - last) < (C.perEntityCdSec || 0.14)) return false;
    const rec = this.tpCount.get(ent);
    if (rec && (this.g.time - rec.lastT) < 1.6 && rec.n >= (C.wormholeMaxTeleports || 5)) return false;
    return true;
  }

  _markTeleport(ent, pIn, pOut) {
    const now = this.g.time;
    pIn.cdMap.set(ent, now);
    pOut.cdMap.set(ent, now);
    const rec = this.tpCount.get(ent);
    if (!rec || (now - rec.lastT) >= 1.6) this.tpCount.set(ent, { n: 1, lastT: now });
    else { rec.n++; rec.lastT = now; }
  }

  _teleportEntity(ent, pIn, pOut, isFighter) {
    const g = this.g, C = this.cfg(pIn.owner || pIn);
    const ceilY = getFighterConfig(pIn.owner, g).physics.ceilY;
    this._markTeleport(ent, pIn, pOut);
    const sp = Math.min(C.wormholeMaxSpeed || 2600, Math.hypot(ent.vx || 0, ent.vy || 0));
    const dirX = sp > 1 ? ent.vx / Math.hypot(ent.vx, ent.vy) : (ent.facing || 1);
    const dirY = sp > 1 ? ent.vy / Math.hypot(ent.vx, ent.vy) : 0;

    // 保留原本動能與方向從另一扇門噴出（稍微推出門緣防重覆觸發）
    const push = (pOut.r || 44) * 0.55;
    ent.x = clamp(pOut.x + dirX * push, 48, g.world.W - 48);
    if (isFighter) {
      ent.y = clamp(pOut.y + dirY * push + 44, ceilY + 60, g.world.groundY);
      ent.onGround = false;
    } else {
      ent.y = clamp(pOut.y + dirY * push, ceilY + 24, g.world.groundY - 8);
    }
    if (sp > 1) {
      ent.vx = dirX * sp;
      ent.vy = dirY * sp;
    }

    g.impactVfx?.onElement('rift', pIn.x, pIn.y, 1, 0, .45);
    this.flashes.push({ x: pIn.x, y: pIn.y, r: 8, maxR: 62, t: 0, max: 0.18, col: pIn.slot === 'blue' ? '#38bdf8' : '#fb923c' });
    g.impactVfx?.onElement('prism', pOut.x, pOut.y, dirX, dirY, .45);
    this.flashes.push({ x: pOut.x, y: pOut.y, r: 8, maxR: 68, t: 0, max: 0.20, col: pOut.slot === 'blue' ? '#38bdf8' : '#fb923c' });
    this.sfxWarp();

    // 若是被擊飛中的敵人穿門，計入連段讓重力縮放生效（防無限連）
    if (isFighter && ent.launched && pIn.owner && ent !== pIn.owner && g.registerComboHit) {
      g.registerComboHit(pIn.owner, ent, { speed: sp, tag: 'WORMHOLE DROP!' });
      if (g.odAddHeat) g.odAddHeat(pIn.owner, { grade: 2, chargeU: 0.4 });
    }
  }

  update(dt) {
    const g = this.g;
    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i];
      p.life -= dt; p.pulse += dt * 6;
      if (p.life <= 0) this.portals.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i];
      fl.t += dt;
      if (fl.t >= fl.max) this.flashes.splice(i, 1);
    }

    // 依 owner 分組找成對蟲洞
    for (const owner of g.fighters) {
      const pair = this.portals.filter(p => p.owner === owner);
      if (pair.length < 2) continue;
      const [pA, pB] = pair;

      // 1. 角色：走路不觸發；衝刺／追擊／被擊飛才傳送（對手也可故意衝刺穿門繞背）
      for (const f of g.fighters) {
        if (f.ko) continue;
        const eligible = f.launched || f.state === 'dodge' || f.state === 'chase';
        if (!eligible) continue;
        const cy = f.y - 44;
        if (Math.hypot(f.x - pA.x, cy - pA.y) <= pA.r + 12 && this._canTeleport(f, pA)) {
          this._teleportEntity(f, pA, pB, true);
        } else if (Math.hypot(f.x - pB.x, cy - pB.y) <= pB.r + 12 && this._canTeleport(f, pB)) {
          this._teleportEntity(f, pB, pA, true);
        }
      }

      // 2. 投射物（地葬飛石等）
      for (const pr of g.abilities.projectiles) {
        if (pr.stoneMode === 'HOVER') continue;
        if (Math.hypot(pr.x - pA.x, pr.y - pA.y) <= pA.r + 10 && this._canTeleport(pr, pA)) {
          this._teleportEntity(pr, pA, pB, false);
        } else if (Math.hypot(pr.x - pB.x, pr.y - pB.y) <= pB.r + 10 && this._canTeleport(pr, pB)) {
          this._teleportEntity(pr, pB, pA, false);
        }
      }

      // 3. 式神小鬼（隔空傳送偷襲）
      for (const s of g.abilities.shikigami) {
        if (s.hp <= 0 || s.isGiant) continue;
        if (Math.hypot(s.x - pA.x, s.y - pA.y) <= pA.r + 10 && this._canTeleport(s, pA)) {
          this._teleportEntity(s, pA, pB, false);
        } else if (Math.hypot(s.x - pB.x, s.y - pB.y) <= pB.r + 10 && this._canTeleport(s, pB)) {
          this._teleportEntity(s, pB, pA, false);
        }
      }
    }
  }

  // 一扇門：深色粗框、霓虹環、階梯色塊的漩渦、繞圈跑的白光點
  paintPortal(c, p) {
    const blue = p.slot === 'blue';
    const [neon, light, mid, deep] = blue ? ['#1fb6ff', '#a8f0ff', '#1d4ff0', '#10135e'] : ['#ff8a1f', '#ffe27a', '#e0301e', '#4d0a3a'];
    const r = p.r * (0.94 + 0.06 * Math.sin(p.pulse));
    const oval = (k, col, w) => {
      c.beginPath(); c.ellipse(0, 0, r * 0.76 * k, r * k, 0, 0, Math.PI * 2);
      if (w) { c.strokeStyle = col; c.lineWidth = w; c.stroke(); } else { c.fillStyle = col; c.fill(); }
    };
    c.translate(p.x, p.y);
    oval(1.04, '#120a30', 13);
    oval(1, deep);
    // 漩渦臂：越往中心越細，轉向跟著門的顏色相反
    const turn = (blue ? 1 : -1) * p.pulse * 0.55;
    for (let arm = 0; arm < 3; arm++) {
      const outer = [], inner = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12, a = turn + arm * Math.PI * 2 / 3 + (blue ? 1 : -1) * u * 2.6, d = r * (0.94 - 0.8 * u), h = 0.42 * (1 - u);
        outer.push([Math.cos(a) * d * 0.76, Math.sin(a) * d]);
        inner.unshift([Math.cos(a + h) * d * 0.76, Math.sin(a + h) * d]);
      }
      c.beginPath();
      [...outer, ...inner].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath(); c.fillStyle = arm ? mid : neon; c.fill();
    }
    oval(0.2, '#ffffff');
    oval(1.02, neon, 7);
    c.setLineDash([r * 0.5, r * 0.62]); c.lineDashOffset = -p.pulse * 8;
    oval(1.02, light, 3.4);
    c.setLineDash([]);
  }

  draw(ctx) {
    for (const p of this.portals) {
      ctx.save();
      ctx.globalAlpha = p.life < 1.5 ? clamp(p.life / 1.5, 0.25, 1) : 1;
      const paint = c => this.paintPortal(c, p);
      if (typeof drawPixelFx === 'function') drawPixelFx(ctx, paint); else paint(ctx);
      ctx.restore();
    }
    if (this.g.impactVfx?.config.enabled) return;
    for (const fl of this.flashes) {
      const u = clamp(fl.t / fl.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.8;
      ctx.strokeStyle = fl.col;
      ctx.lineWidth = 4 * (1 - u);
      ctx.beginPath(); ctx.arc(fl.x, fl.y, lerp(fl.r, fl.maxR, u), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  _ac() { const s = this.g && this.g.sfx; return s && s.ac && !s.muted ? s.ac : null; }
  sfxPortal(pitch = 1) {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(320 * pitch, t); o.frequency.exponentialRampToValueAtTime(760 * pitch, t + 0.14);
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.17);
    } catch (_) {}
  }
  sfxWarp() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(640, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.11);
      g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.13);
    } catch (_) {}
  }
  sfxCollapse() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.28);
      g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.31);
    } catch (_) {}
  }
}
