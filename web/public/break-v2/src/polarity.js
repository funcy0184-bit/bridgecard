'use strict';
// =====================================================================
// 極性（POLARITY）：磁極標記 × 同極超音速彈開 × 異極萬物磁吸
// - 點按「術」：發射磁力脈衝，給敵人貼上紅色 N 極標記（維持 5 秒，紅藍電流辨識）
// - 長按「術」0.35s 放開：極性反轉・磁暴彈射！不論敵人在場上哪裡，只要帶標記即暴力同極排斥
// - 空中「下 + 術」：萬物磁吸鐵球！把場上飛石、殘骸與敵方小鬼全吸向帶標記敵人
// 數值集中於 config/tuning.json → characters.polarity.ability
// =====================================================================
class PolaritySystem {
  constructor(g) {
    this.g = g;
    this.marks = new Map();    // targetFighter -> { owner, life, max, pulse }
    this.pulses = [];          // { owner, x, y, vx, vy, r, life }
    this.waves = [];           // 視覺磁場波紋
  }

  cfg(f) { return getAbilityConfig(f, 'polarity', this.g); }
  static isPolarity(f) { return !!f && (f.charId === 'polarity' || f.archetype === 'POLARITY'); }

  reset() {
    this.marks.clear();
    this.pulses.length = 0;
    this.waves.length = 0;
  }

  clearOwner(f) {
    for (const [tgt, m] of this.marks.entries()) {
      if (m.owner === f) this.marks.delete(tgt);
    }
    this.pulses = this.pulses.filter(p => p.owner !== f);
  }

  cast(f, u, dirX = 0, dirY = 0) {
    const C = this.cfg(f);
    const hold = f.skillHoldT || 0;
    const o = f.opp;
    const hasMark = !!(o && !o.ko && this.marks.has(o) && this.marks.get(o).owner === f);

    // 1. 空中 下 + 術：萬物磁吸鐵球（需有標記或對著敵人吸扯周圍物件）
    if (!f.onGround && dirY > 0 && hasMark) {
      return this.magneticStorm(f, o);
    }
    // 2. 長按 0.35s：極性反轉・磁暴彈射（需先成功貼上標記，否則內建破綻只發普通脈衝）
    if (hold >= C.polarityRepelHoldSec && hasMark) {
      return this.polarityRepel(f, o);
    }
    // 3. 上 + 術（有標記）：異極磁吸猛拉 — 把遠處標記敵人扯進懷裡接連段（保留標記！）
    if (dirY < 0 && hasMark) {
      return this.polarityPull(f, o);
    }
    // 4. 點按：發射磁力脈衝貼 N 極標記
    return this.firePulse(f, dirX, dirY);
  }

  firePulse(f, dirX = 0, dirY = 0) {
    const g = this.g, C = this.cfg(f), fc = f.facing || 1;
    let dx = dirX || fc, dy = dirY || 0;
    const dn = Math.hypot(dx, dy) || 1;
    dx /= dn; dy /= dn;
    const sp = C.polarityPulseSpeed || 1550;
    const p = {
      owner: f,
      cfg: C,
      x: f.x + dx * 34,
      y: f.y - 46 + dy * 24,
      vx: dx * sp,
      vy: dy * sp,
      r: 22,
      life: 0.42,
    };
    this.pulses.push(p);
    g.fx.ring(p.x, p.y, 6, 48, 0.16, '#ef4444', 2.5);
    this.sfxPulse();
    return { kind: 'polarityPulse', pulse: p };
  }

  applyMark(owner, target) {
    const C = this.cfg(owner);
    const dur = C.polarityMarkSec || 5.0;
    this.marks.set(target, { owner, cfg: C, life: dur, max: dur, pulse: 0 });
    this.g.impactVfx?.onElement('pole', target.x, target.y-44, owner.facing || 1, 0, .5);
    this.waves.push({ x: target.x, y: target.y - 44, r: 14, maxR: 84, t: 0, max: 0.22, col: '#ef4444' });
  }

  polarityRepel(f, o) {
    const g = this.g, C = this.cfg(f);
    const dx = (o.x - f.x) || f.facing;
    const dy = (o.y - f.y) - 36;
    const dn = Math.hypot(dx, dy) || 1;
    const kb = Math.min(C.polarityMaxSpeed || 2600, C.polarityRepelKb || 1680);

    // 消耗標記，避免無限遠程連推
    this.marks.delete(o);
    g.applyHit(f, o, {
      dmg: C.polarityRepelDmg || 52,
      kb, dirX: dx / dn, dirY: Math.min(-0.18, dy / dn),
      grade: 3, px: o.x, py: o.y - 44, chargeU: 0.8,
      destructMult: 3.4, evaporateGrey: true, isSkill: true, comboTag: 'POLARITY REPEL!',
    });
    if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 0.85 });

    g.impactVfx?.onElement('pole', f.x, f.y-44, f.facing);
    this.waves.push({ x: f.x, y: f.y - 44, r: 18, maxR: 210, t: 0, max: 0.26, col: '#3b82f6' });
    this.waves.push({ x: o.x, y: o.y - 44, r: 18, maxR: 170, t: 0, max: 0.26, col: '#ef4444' });
    g.hitstop(0.065, f.idx);
    g.cam.shakeTier(2, dx / dn, dy / dn, 12, C.shakeDecay || 0.70);
    g.fx.text(o.x, o.y - 96, '斥!!', 46, '#ef4444', 0.42, { priority: 2, dx: dx / dn, dy: -0.4 });
    this.sfxRepel();
    return { kind: 'polarityRepel', kb };
  }

  // 異極磁吸猛拉（上 + 術，保留標記以便馬上接 J 連段或磁暴彈射）
  polarityPull(f, o) {
    const g = this.g;
    const tx = f.x + sgn(o.x - f.x || f.facing || 1) * 58;
    const dx = tx - o.x, dy = (f.y - 48) - (o.y - 44);
    const dn = Math.hypot(dx, dy) || 1;
    const pullSp = clamp(dn * 3.1, 680, 1280);
    o.vx = (dx / dn) * pullSp;
    o.vy = Math.min(-260, (dy / dn) * pullSp * 0.72 - 180);
    o.onGround = false;
    o.launched = true;
    o.hitstun = Math.max(o.hitstun || 0, 0.34);
    if (o.setState) o.setState('launched');
    if (g.registerComboHit) g.registerComboHit(f, o, 14, pullSp, 'MAGNETIC PULL!');
    this.waves.push({ x: o.x, y: o.y - 44, r: 96, maxR: 16, t: 0, max: 0.20, col: '#3b82f6' });
    g.fx.ring(f.x, f.y - 44, 52, 12, 0.18, '#60a5fa', 3);
    g.hitstop(0.03, f.idx);
    this.sfxPulse(1.45);
    return { kind: 'polarityPull', speed: pullSp };
  }

  magneticStorm(f, o) {
    const g = this.g, C = this.cfg(f);
    const tx = o.x, ty = o.y - 44;
    const sp = Math.min(C.polarityMaxSpeed || 2600, C.polarityStormSpeed || 1450);
    let pulled = 0;

    // 把場上飛石／殘骸與敵方小鬼全吸向有磁極標記的敵人
    for (const pr of g.abilities.projectiles) {
      const dx = tx - pr.x, dy = ty - pr.y, dn = Math.hypot(dx, dy) || 1;
      pr.owner = f;
      pr.stoneMode = 'DIRECT';
      pr.vx = (dx / dn) * sp; pr.vy = (dy / dn) * sp;
      pulled++;
    }
    for (const s of g.abilities.shikigami) {
      if (s.hp <= 0 || s.isGiant) continue;
      const dx = tx - s.x, dy = ty - s.y, dn = Math.hypot(dx, dy) || 1;
      s.owner = f;
      s.aiState = 'missile';
      s.vx = (dx / dn) * sp; s.vy = (dy / dn) * sp;
      pulled++;
    }
    // 若場上沒有現成飛石，也從附近地面拔出 2 顆鋼筋碎岩磁吸砸向敵人
    if (pulled < 2 && g.abilities.launchEarthStone) {
      for (const side of [-1, 1]) {
        const st = g.abilities.launchEarthStone(f, tx + side * 140, ty - 70, 'DIRECT', 0.45);
        if (st) pulled++;
      }
    }
    g.impactVfx?.onElement('pole', tx, ty);
    this.waves.push({ x: tx, y: ty, r: 170, maxR: 20, t: 0, max: 0.24, col: '#3b82f6' });
    g.cam.shakeTier(1, 0, 1, 5, C.shakeDecay || 0.70);
    if (g.registerComboHit) g.registerComboHit(f, o, { speed: sp, tag: 'MAGNETIC STORM!' });
    this.sfxPulse(1.3);
    return { kind: 'magneticStorm', pulled };
  }

  update(dt) {
    const g = this.g;
    for (const [tgt, m] of this.marks.entries()) {
      m.life -= dt; m.pulse += dt * 9;
      if (m.life <= 0 || tgt.ko) this.marks.delete(tgt);
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0 || p.x < 0 || p.x > g.world.W) { this.pulses.splice(i, 1); continue; }
      const o = p.owner.opp;
      if (o && !o.ko && Math.hypot(o.x - p.x, (o.y - 44) - p.y) <= p.r + 34) {
        this.applyMark(p.owner, o);
        g.applyHit(p.owner, o, {
          dmg: 14, kb: 220, dirX: sgn(p.vx || p.owner.facing), dirY: -0.1,
          grade: 1, px: o.x, py: o.y - 44, noInterrupt: true, isSkill: true,
        });
        this.pulses.splice(i, 1);
      }
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.t += dt;
      if (w.t >= w.max) this.waves.splice(i, 1);
    }
  }

  draw(ctx) {
    // 1. 磁極標記（紅色 N 極電流環，零 UI 條）
    for (const [tgt, m] of this.marks.entries()) {
      const cx = tgt.x, cy = tgt.y - 48;
      const p = 0.5 + 0.5 * Math.sin(m.pulse);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.55 + p * 0.4).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -m.pulse * 6;
      ctx.beginPath(); ctx.ellipse(cx, cy, 34, 48, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      // 頭頂小 N 極徽章
      ctx.fillStyle = '#ef4444';
      ctx.strokeStyle = '#09090d';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy - 58, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 12px system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('N', cx, cy - 57);
      ctx.restore();
    }
    // 2. 飛行中磁力脈衝
    for (const p of this.pulses) {
      ctx.save();
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 3. 磁暴波紋
    if (this.g.impactVfx?.config.enabled) return;
    for (const w of this.waves) {
      const u = clamp(w.t / w.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.78;
      ctx.strokeStyle = w.col; ctx.lineWidth = 4.5 * (1 - u);
      ctx.beginPath(); ctx.arc(w.x, w.y, lerp(w.r, w.maxR, u), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  _ac() { const s = this.g && this.g.sfx; return s && s.ac && !s.muted ? s.ac : null; }
  sfxPulse(pitch = 1) {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(520 * pitch, t); o.frequency.exponentialRampToValueAtTime(240 * pitch, t + 0.12);
      g.gain.setValueAtTime(0.11, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.14);
    } catch (_) {}
  }
  sfxRepel() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.18);
      g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.23);
    } catch (_) {}
  }
}
