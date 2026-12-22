'use strict';
// =====================================================================
// 泰坦（COLOSSUS）：2.2 倍瞬間巨化 × 重裝霸體拼拳壓制 × 徒手拔樓當球棒
// - 點按「術」：震地重踏，震起近身碎石波將貼臉敵人彈飛起手
// - 長按「術」0.35s 放開：瞬間膨脹成 2.2 倍巨人（維持 3.2s，無倒數條）
//   ‧ 免疫輕攻擊與小鬼騷擾、拼拳角力壓倒性優勢
//   ‧ 巨化期間按 E：直接連根拔起鄰近大樓當巨型球棒橫掃全壘打！
//   ‧ 內建破綻：受擊盒同步放大 2.2 倍；3.2s 結束瞬間強制 0.45s 縮小喘氣硬直
// 數值集中於 config/tuning.json → characters.colossus.ability
// =====================================================================
class ColossusSystem {
  constructor(g) {
    this.g = g;
    this.swings = []; // 巨型大樓球棒橫掃殘影 { x, y, fc, t, max, len }
  }

  cfg(f) { return getAbilityConfig(f, 'colossus', this.g); }
  static isColossus(f) { return !!f && (f.charId === 'colossus' || f.archetype === 'COLOSSUS'); }
  static isGiant(f) { return !!f && (f.colossusGiantT || 0) > 0; }

  reset() {
    this.swings.length = 0;
    for (const f of this.g.fighters) this.clearOwner(f);
  }

  clearOwner(f) {
    if (!f) return;
    f.colossusGiantT = 0;
    f.colossusScale = 1;
  }

  clashMult(f) {
    if (!ColossusSystem.isGiant(f)) return 1;
    return this.cfg(f).colossusClashMult || 1.85;
  }

  cast(f, u, dirX = 0, dirY = 0) {
    const C = this.cfg(f);
    const hold = f.skillHoldT || 0;
    if (hold >= C.colossusGiantHoldSec && !ColossusSystem.isGiant(f)) {
      return this.activateGiant(f);
    }
    return this.groundStomp(f);
  }

  // ---------- 點按「術」：震地重踏 ----------
  groundStomp(f) {
    const g = this.g, C = this.cfg(f);
    const sc = ColossusSystem.isGiant(f) ? 1.35 : 1.0;
    const R = (C.colossusStompRadius || 155) * sc;
    g.world.damageCircle(f.x, f.y, R * 0.55, 55 * sc, { dirX: 0, dirY: 1 });
    g.fx.crack(f.x, f.y, R * 0.75, '#d97706');
    g.impactVfx?.onElement('titan', f.x, f.y, 1, 0, sc);
    g.fx.ring(f.x, f.y, 10, R, 0.22, '#d97706', 4, { squash: 0.35 });
    g.dustBurst(f.x, f.y, 10, 0.9);

    const o = f.opp;
    if (o && !o.ko && Math.hypot(o.x - f.x, (o.y - 44) - (f.y - 36)) <= R + 16) {
      const side = sgn(o.x - f.x || f.facing);
      const kb = Math.min(C.colossusMaxSpeed || 2600, (C.colossusStompKb || 960) * sc);
      g.applyHit(f, o, {
        dmg: (C.colossusStompDmg || 38) * sc,
        kb, dirX: side * 0.55, dirY: -0.83,
        grade: 2, px: o.x, py: o.y - 44, chargeU: 0.4,
        isSkill: true, comboTag: 'TITAN STOMP!',
      });
    }
    for (const s of g.abilities.shikigami) {
      if (sameTeam(s.owner, f) || s.hp <= 0) continue;
      if (Math.hypot(s.x - f.x, s.y - f.y) <= R + 20) {
        s.hp -= 65; s.vx = sgn(s.x - f.x || 1) * 900; s.vy = -520;
      }
    }
    g.cam.shakeTier(1, 0, 1, 5, C.shakeDecay || 0.70);
    this.sfxStomp(sc);
    return { kind: 'colossusStomp', radius: R };
  }

  // ---------- 長按 0.35s：瞬間巨化降臨（2.2 倍體型，維持 3.2 秒） ----------
  activateGiant(f) {
    const g = this.g, C = this.cfg(f);
    f.colossusGiantT = C.colossusGiantDurationSec || 3.2;
    f.colossusScale = C.colossusScale || 2.2;
    f.squashX = 1.3; f.squashY = 0.75; f.squashT = 0.14;
    g.fx.ring(f.x, f.y - 60, 14, 155, 0.28, '#d97706', 5);
    g.dustBurst(f.x, f.y, 14, 1.15);
    g.cam.shakeTier(2, 0, 1, 10, C.shakeDecay || 0.70);
    g.fx.text(f.x, f.y - 165, '巨!!', 46, '#fbbf24', 0.42, { priority: 2, dx: 0, dy: -1 });
    this.sfxRoar();
    return { kind: 'colossusGiant', duration: f.colossusGiantT, scale: f.colossusScale };
  }

  // ---------- 巨化期間按 E：徒手拔樓當巨型球棒橫掃 ----------
  tryBuildingBat(f) {
    if (!ColossusSystem.isGiant(f)) return false;
    const g = this.g, C = this.cfg(f), w = g.world;
    const fc = f.facing || 1;
    const reach = C.colossusBatReachPx || 240;

    // 扯掉身旁或前方建築的大塊結構當球棒
    const ripX = f.x + fc * 76, ripY = f.y - 72;
    let tore = w.damageCircle(ripX, ripY, 96, 150, { dirX: fc, dirY: -0.3 });
    if (tore === 0) tore = w.damageCircle(f.x - fc * 64, ripY, 96, 150, { dirX: fc, dirY: -0.3 });
    // 揮棒同時橫掃前方建築
    w.damageCircle(f.x + fc * 150, f.y - 72, 110, 185, { dirX: fc, dirY: -0.25 });

    this.swings.push({ x: f.x, y: f.y - 78, fc, t: 0, max: 0.26, len: reach });
    const o = f.opp;
    if (o && !o.ko) {
      const dx = (o.x - f.x) * fc;
      const dy = Math.abs((o.y - 44) - (f.y - 76));
      if (dx >= -36 && dx <= reach && dy <= 145) {
        const kb = Math.min(C.colossusMaxSpeed || 2600, C.colossusBatKb || 2050);
        g.applyHit(f, o, {
          dmg: C.colossusBatDmg || 92,
          kb, dirX: fc * 0.92, dirY: -0.38,
          grade: 3, px: o.x, py: o.y - 44, chargeU: 0.96,
          destructMult: 4.5, evaporateGrey: true, guardBreak: true, isSkill: true,
          comboTag: 'COLOSSUS HOMERUN!',
        });
        if (g.odAddHeat) g.odAddHeat(f, { grade: 3, chargeU: 1.0 });
      }
    }
    for (const s of g.abilities.shikigami) {
      if (sameTeam(s.owner, f) || s.hp <= 0) continue;
      if (Math.hypot(s.x - (f.x + fc * 110), s.y - (f.y - 60)) <= reach * 0.75) {
        s.hp = 0;
        g.fx.ring(s.x, s.y, 4, 48, 0.18, '#fbbf24', 3);
      }
    }
    g.hitstop(0.08, f.idx);
    g.cam.shakeTier(3, fc, -0.3, 18, C.shakeDecay || 0.70);
    g.fx.text(f.x + fc * 110, f.y - 140, '轟!!', 48, '#fbbf24', 0.44, { priority: 2, dx: fc, dy: -0.3 });
    this.sfxStomp(1.5);
    return true;
  }

  update(dt) {
    const g = this.g;
    for (const f of g.fighters) {
      if (f.colossusGiantT > 0) {
        const C = this.cfg(f);
        f.colossusGiantT -= dt;
        f.colossusScale = C.colossusScale || 2.2;
        if (f.colossusGiantT <= 0) {
          // 內建破綻：3.2s 巨化結束瞬間強制 0.45s 縮小喘氣硬直
          f.colossusGiantT = 0;
          f.colossusScale = 1;
          if (!f.ko) {
            f.move = null;
            f.hitstun = Math.max(f.hitstun || 0, C.colossusShrinkRecoverySec || 0.45);
            f.setState('hitstun');
            g.dustBurst(f.x, f.y, 8, 0.75);
          }
        }
      } else {
        f.colossusScale = 1;
      }
    }
    for (let i = this.swings.length - 1; i >= 0; i--) {
      this.swings[i].t += dt;
      if (this.swings[i].t >= this.swings[i].max) this.swings.splice(i, 1);
    }
  }

  draw(ctx) {
    // 1. 巨化黑紅戰神霸氣外輪廓（無倒數條）
    for (const f of this.g.fighters) {
      if (!ColossusSystem.isGiant(f) || f.ko) continue;
      const sc = f.colossusScale || 2.2;
      const p = 0.5 + 0.5 * Math.sin(this.g.time * 12);
      ctx.save();
      ctx.strokeStyle = `rgba(217, 119, 6, ${(0.45 + p * 0.35).toFixed(2)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - f.h * sc * 0.5, f.w * sc * 0.65, f.h * sc * 0.54, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 2. 拔樓球棒橫掃弧影
    for (const sw of this.swings) {
      const u = clamp(sw.t / sw.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.88;
      ctx.translate(sw.x, sw.y);
      ctx.scale(sw.fc, 1);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 28 * (1 - u * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, sw.len * 0.75, -0.75, 0.55);
      ctx.stroke();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 9 * (1 - u * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, sw.len * 0.78, -0.65, 0.45);
      ctx.stroke();
      ctx.restore();
    }
  }

  _ac() { const s = this.g && this.g.sfx; return s && s.ac && !s.muted ? s.ac : null; }
  sfxStomp(scale = 1) {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(115 / Math.max(0.8, scale * 0.8), t); o.frequency.exponentialRampToValueAtTime(28, t + 0.25);
      g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.28);
    } catch (_) {}
  }
  sfxRoar() {
    const ac = this._ac(); if (!ac) return;
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(78, t); o.frequency.exponentialRampToValueAtTime(145, t + 0.14); o.frequency.exponentialRampToValueAtTime(42, t + 0.34);
      g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.37);
    } catch (_) {}
  }
}
