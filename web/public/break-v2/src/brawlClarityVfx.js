'use strict';
// =====================================================================
// V5.1 OVERDRIVE IMPACT — 拳拳到肉視覺清晰化模組（Brawl Clarity VFX）
//   1. 吐血弧線＆動脈噴濺（高對比漫畫血弧，絕非模糊圓點湯）＋ 地面／牆面暫留血漬
//   2. 階段性身體可見戰損（<75% 擦傷鼻血、<45% 胸腹血痕＋滴血＋白氣喘息、<25% 重創裂紋）
//   3. 一眼看懂的極簡頭側狀態徽章（每名角色同時間最多 1 常駐傷勢 + 1 快閃事件，絕不疊彈幕）
//   * 100% 純視覺層：不修改任何物理座標、傷害、判定或狀態機
// =====================================================================
(function (root) {
  const MAX_DROPS = 140;
  const MAX_STAINS = 64;
  const MAX_BREATH = 28;

  const BLOOD_DARK = '#7f0a16';
  const BLOOD_MAIN = '#d9162a';
  const BLOOD_BRIGHT = '#ff3b4e';

  class BrawlClarityVfx {
    constructor(g) {
      this.g = g;
      this.drops = [];       // { x, y, px, py, vx, vy, r, life, max, col, streak }
      this.stains = [];      // { x, y, rx, ry, life, max, seed, onWall }
      this.breaths = [];     // { x, y, vx, vy, r, life, max }
      this.tags = new Map(); // fighter -> { text, col, bg, life, max }
      this.dripT = new Map();
      this.breathT = new Map();
    }

    reset() {
      this.drops.length = 0;
      this.stains.length = 0;
      this.breaths.length = 0;
      this.tags.clear();
      this.dripT.clear();
      this.breathT.clear();
    }

    pushTag(f, text, col = '#ffffff', bg = '#150c18', dur = 1.35) {
      if (!f || !text) return;
      this.tags.set(f, { text, col, bg, life: dur, max: dur });
    }

    // 吐血／打擊噴血（intensity: 1=輕擊血珠, 2=重拳吐血弧, 3=滿蓄/撞牆大吐血, 4=斷肢噴濺）
    spawnBloodSpit(f, dx, dy, intensity = 1, hitX = null, hitY = null) {
      if (!f) return;
      const dirX = Math.abs(dx) > 0.08 ? (dx >= 0 ? 1 : -1) : -(f.facing || 1);
      // 吐血源頭：重擊與大吐血從口鼻（頭前側）噴出，其餘從受擊點噴出
      const mouthX = f.x + (f.facing || 1) * 7;
      const mouthY = f.y - (f.h || 96) + 17;
      const sx = intensity >= 2 ? mouthX : (hitX ?? mouthX);
      const sy = intensity >= 2 ? mouthY : (hitY ?? (f.y - 54));

      const count = intensity >= 4 ? 22 : intensity === 3 ? 16 : intensity === 2 ? 10 : 4;
      const baseAng = Math.atan2(dy * 0.45 - (intensity >= 2 ? 0.32 : 0.15), dirX);

      for (let i = 0; i < count; i++) {
        const spread = intensity >= 2 ? 0.58 : 0.82;
        const ang = baseAng + (Math.random() - 0.5) * spread;
        const spd = (intensity >= 3 ? 340 : intensity === 2 ? 240 : 150) + Math.random() * (intensity * 115);
        const r = (intensity >= 3 ? 3.2 : intensity === 2 ? 2.5 : 1.8) * (0.65 + Math.random() * 0.75);
        const life = 0.42 + Math.random() * 0.45;
        this.drops.push({
          x: sx + (Math.random() - 0.5) * 6,
          y: sy + (Math.random() - 0.5) * 6,
          px: sx,
          py: sy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (intensity >= 2 ? 75 : 25),
          r,
          life,
          max: life,
          col: i % 4 === 0 ? BLOOD_BRIGHT : i % 3 === 0 ? BLOOD_DARK : BLOOD_MAIN,
          streak: intensity >= 2 && i < Math.ceil(count * 0.65),
        });
      }
      if (this.drops.length > MAX_DROPS) {
        this.drops.splice(0, this.drops.length - MAX_DROPS);
      }
    }

    onHit(att, def, h, dmg) {
      if (!def) return;
      const dx = h.dirX ?? (att ? Math.sign(def.x - att.x) || att.facing : 1);
      const dy = h.dirY ?? -0.15;
      const grade = h.grade || 1;
      const u = h.chargeU || 0;
      const maxHp = (def.resolvedConfig && def.resolvedConfig.combat && def.resolvedConfig.combat.hp) || 1450;
      const heavyRatio = dmg / Math.max(1, maxHp);

      let intensity = 1;
      if (grade >= 3 || u >= 0.75 || heavyRatio >= 0.12) intensity = 3;
      else if (grade >= 2 || u >= 0.35 || heavyRatio >= 0.06) intensity = 2;

      this.spawnBloodSpit(def, dx, dy, intensity, h.px, h.py);

      // 顯著狀態快閃（克制，只在重擊吐血或特殊重創出現）
      if (intensity >= 3 && !def.ko) {
        this.pushTag(def, '🩸重創吐血!', '#ff5e6c', '#260810', 1.25);
      }
    }

    onGuardBreak(def, dx) {
      if (!def) return;
      this.spawnBloodSpit(def, dx || 1, -0.2, 2);
      this.pushTag(def, '💥破防硬直!', '#ffd400', '#2b1606', 1.35);
    }

    onSeverLimb(def, limbName, dx, dy) {
      if (!def) return;
      this.spawnBloodSpit(def, dx || 1, dy || -0.35, 4);
      const map = {
        rightArm: '🩸斷右臂!',
        leftArm: '🩸斷左臂!',
        rightLeg: '🩸斷右腿!',
        leftLeg: '🩸斷左腿!',
      };
      this.pushTag(def, map[limbName] || '🩸斷肢!', '#ff3b4e', '#2d060d', 1.65);
    }

    onParryRegen(f) {
      if (!f) return;
      this.pushTag(f, '✨招架再生!', '#6ef7ff', '#07222b', 1.45);
    }

    onWallSlam(f, nx, ny, speed) {
      if (!f || speed < 750) return;
      this.spawnBloodSpit(f, -nx, -ny, speed >= 1350 ? 3 : 2);
      if (speed >= 1200) {
        this.pushTag(f, '🧱砸穿牆壁!', '#ff9d42', '#261206', 1.2);
      }
    }

    _addStain(x, y, r, onWall = false) {
      this.stains.push({
        x,
        y,
        rx: onWall ? r * 1.4 : r * (2.6 + Math.random() * 1.8),
        ry: onWall ? r * (2.2 + Math.random() * 1.4) : r * (0.75 + Math.random() * 0.45),
        life: 11.5,
        max: 11.5,
        seed: Math.random() * 6.28,
        onWall,
      });
      if (this.stains.length > MAX_STAINS) this.stains.shift();
    }

    update(dt) {
      if (!dt || dt <= 0) return;
      const g = this.g;
      const w = g && g.world;
      const groundY = w ? w.groundY : 1248;

      // 更新飛行血滴＆落地血漬
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.px = d.x;
        d.py = d.y;
        d.vy += 1520 * dt;
        d.vx *= Math.exp(-dt * 1.8);
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt;

        if (d.y >= groundY - 2) {
          this._addStain(d.x, groundY - 1, d.r, false);
          this.drops.splice(i, 1);
          continue;
        }
        if (w && w.solidAt && w.solidAt(d.x, d.y)) {
          this._addStain(d.px, d.py, d.r, true);
          this.drops.splice(i, 1);
          continue;
        }
        if (d.life <= 0) this.drops.splice(i, 1);
      }

      // 血漬緩慢淡出
      for (let i = this.stains.length - 1; i >= 0; i--) {
        this.stains[i].life -= dt;
        if (this.stains[i].life <= 0) this.stains.splice(i, 1);
      }

      // 白氣喘息（重傷角色呼氣）
      for (let i = this.breaths.length - 1; i >= 0; i--) {
        const b = this.breaths[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += 14 * dt;
        b.life -= dt;
        if (b.life <= 0) this.breaths.splice(i, 1);
      }

      // 頭側快閃標籤倒數
      for (const [f, tag] of this.tags.entries()) {
        tag.life -= dt;
        if (tag.life <= 0) this.tags.delete(f);
      }

      // 持續戰損環境滴血＋喘息（HP < 50% 或斷肢角色）
      if (g && g.fighters) {
        for (const f of g.fighters) {
          if (!f || f.ko) continue;
          const maxHp = (f.resolvedConfig && f.resolvedConfig.combat && f.resolvedConfig.combat.hp) || 1450;
          const hpR = f.hp / Math.max(1, maxHp);
          const hasMissing = !!(f.limbs && Object.values(f.limbs).some(v => v === false || v === 0));

          if (hpR < 0.5 || hasMissing) {
            const nextDrip = (this.dripT.get(f) || 0) - dt;
            if (nextDrip <= 0) {
              this.dripT.set(f, hasMissing ? 0.34 : hpR < 0.25 ? 0.40 : 0.65);
              this.drops.push({
                x: f.x + (Math.random() - 0.5) * 14,
                y: f.y - (hasMissing ? 54 : 68),
                px: f.x,
                py: f.y - 60,
                vx: (f.vx || 0) * 0.15 + (Math.random() - 0.5) * 28,
                vy: 30,
                r: 2.0,
                life: 0.75,
                max: 0.75,
                col: BLOOD_MAIN,
                streak: false,
              });
              if (this.drops.length > MAX_DROPS) this.drops.shift();
            } else {
              this.dripT.set(f, nextDrip);
            }
          }

          if (hpR < 0.45 && f.onGround && Math.abs(f.vx || 0) < 280) {
            const nextB = (this.breathT.get(f) || 0) - dt;
            if (nextB <= 0) {
              this.breathT.set(f, hpR < 0.25 ? 0.72 : 1.15);
              const fc = f.facing || 1;
              this.breaths.push({
                x: f.x + fc * 9,
                y: f.y - (f.h || 96) + 18,
                vx: fc * (32 + Math.random() * 18),
                vy: -16 - Math.random() * 12,
                r: 3.5,
                life: 0.52,
                max: 0.52,
              });
              if (this.breaths.length > MAX_BREATH) this.breaths.shift();
            } else {
              this.breathT.set(f, nextB);
            }
          }
        }
      }
    }

    // 在角色下方地面繪製暫留血漬
    drawStains(ctx) {
      if (!this.stains.length) return;
      ctx.save();
      for (const s of this.stains) {
        const a = Math.min(1, s.life / 2.4) * 0.78;
        ctx.globalAlpha = a;
        ctx.fillStyle = BLOOD_DARK;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = BLOOD_MAIN;
        ctx.beginPath();
        ctx.ellipse(s.x - s.rx * 0.18, s.y - s.ry * 0.12, s.rx * 0.62, s.ry * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 繪製飛行中的高對比漫畫吐血弧線與喘息白氣
    drawBlood(ctx) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const d of this.drops) {
        const a = Math.min(1, (d.life / d.max) * 1.4);
        ctx.globalAlpha = a;
        if (d.streak) {
          ctx.strokeStyle = '#180408';
          ctx.lineWidth = d.r * 2.1;
          ctx.beginPath();
          ctx.moveTo(d.px - d.vx * 0.012, d.py - d.vy * 0.012);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();

          ctx.strokeStyle = d.col;
          ctx.lineWidth = d.r * 1.35;
          ctx.beginPath();
          ctx.moveTo(d.px - d.vx * 0.012, d.py - d.vy * 0.012);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();
        } else {
          ctx.fillStyle = d.col;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (const b of this.breaths) {
        const k = 1 - b.life / b.max;
        ctx.globalAlpha = (1 - k) * 0.42;
        ctx.fillStyle = '#e8eef7';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 直接在火柴人骨架上繪製可見戰損（擦傷、嘴角血絲、胸腹血痕、瀕死裂紋）
    drawBodyWounds(ctx, f, J) {
      if (!f || !J || !J.head || !J.neck || !J.hip) return;
      const maxHp = (f.resolvedConfig && f.resolvedConfig.combat && f.resolvedConfig.combat.hp) || 1450;
      const hpR = f.hp / Math.max(1, maxHp);
      if (hpR >= 0.78 && !f.ko) return;

      const fc = f.facing || 1;
      ctx.save();
      ctx.lineCap = 'round';

      // 輕傷 (<78%)：嘴角血絲＋額角擦傷
      ctx.strokeStyle = BLOOD_MAIN;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(J.head.x + fc * 4.5, J.head.y + 3.2);
      ctx.lineTo(J.head.x + fc * 3.8, J.head.y + 8.5);
      ctx.stroke();

      ctx.strokeStyle = BLOOD_DARK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(J.head.x - fc * 2.5, J.head.y - 4.5);
      ctx.lineTo(J.head.x + fc * 1.8, J.head.y - 1.8);
      ctx.stroke();

      // 中重傷 (<48%)：胸腹明顯斜切血痕＋頸側血跡
      if (hpR < 0.48 || f.ko) {
        const mx = (J.neck.x + J.hip.x) * 0.5;
        const my = (J.neck.y + J.hip.y) * 0.5;
        ctx.strokeStyle = '#1c0509';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(mx - 6 * fc, my - 9);
        ctx.lineTo(mx + 6 * fc, my + 7);
        ctx.stroke();

        ctx.strokeStyle = BLOOD_BRIGHT;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(mx - 5.5 * fc, my - 8.5);
        ctx.lineTo(mx + 5.5 * fc, my + 6.5);
        ctx.stroke();
      }

      // 瀕死 (<26%)：第二道交叉血痕＋暗紅傷口外暈（一眼看懂殘血）
      if (hpR < 0.26 || f.ko) {
        const mx = (J.neck.x + J.hip.x) * 0.5;
        const my = (J.neck.y + J.hip.y) * 0.5;
        ctx.strokeStyle = BLOOD_MAIN;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(mx + 5 * fc, my - 6);
        ctx.lineTo(mx - 5 * fc, my + 8);
        ctx.stroke();

        const pulse = 0.25 + 0.18 * Math.sin((this.g ? this.g.time : 0) * 10);
        ctx.strokeStyle = `rgba(255, 42, 68, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(J.head.x, J.head.y, 12.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 頭側極簡狀態與傷勢提示（每人最多 1 常駐狀態徽章 + 1 最新快閃事件，絕不疊滿畫面）
    drawFighterStatus(ctx, f) {
      if (!f || f.blastedToSky) return;
      const g = this.g;
      if (g && g.mode === 'title') return;

      const maxHp = (f.resolvedConfig && f.resolvedConfig.combat && f.resolvedConfig.combat.hp) || 1450;
      const hpR = f.hp / Math.max(1, maxHp);
      const limbs = f.limbs;
      const lostArms = limbs ? ((limbs.leftArm === false || limbs.leftArm === 0 ? 1 : 0) + (limbs.rightArm === false || limbs.rightArm === 0 ? 1 : 0)) : 0;
      const lostLegs = limbs ? ((limbs.leftLeg === false || limbs.leftLeg === 0 ? 1 : 0) + (limbs.rightLeg === false || limbs.rightLeg === 0 ? 1 : 0)) : 0;

      // 1) 決定唯一 1 條常駐關鍵狀態徽章（優先級：倒地 > 斷肢 > 脫戰再生 > 防禦蓄氣 > 瀕死）
      let perm = null;
      if (f.ragdoll && f.ragdoll.active) {
        perm = { text: '💫倒地', fg: '#ffd400', bg: 'rgba(20,12,8,0.88)', bd: '#ffd400' };
      } else if (lostArms >= 2 || lostLegs >= 2 || (lostArms >= 1 && lostLegs >= 1)) {
        const parts = [];
        if (lostArms >= 2) parts.push('斷雙臂');
        else if (lostArms === 1) parts.push('斷臂');
        if (lostLegs >= 2) parts.push('斷雙腿');
        else if (lostLegs === 1) parts.push('斷腿');
        perm = { text: `🩸${parts.join('・')}`, fg: '#ff6b7b', bg: 'rgba(36,6,12,0.9)', bd: '#ff3b4e' };
      } else if (lostArms === 1) {
        perm = { text: '🩸斷一臂', fg: '#ff6b7b', bg: 'rgba(36,6,12,0.88)', bd: '#ff3b4e' };
      } else if (lostLegs === 1) {
        perm = { text: '🦵斷一腿・失衡', fg: '#ff8a5b', bg: 'rgba(36,12,6,0.88)', bd: '#ff6b35' };
      } else if (f.isRegenerating) {
        perm = { text: '✚脫戰回血', fg: '#7dffb3', bg: 'rgba(6,30,18,0.84)', bd: '#34d399' };
      } else if (f.state === 'block' && (f.chakra ?? 100) < 98) {
        perm = { text: '🛡️防禦集氣', fg: '#7be8ff', bg: 'rgba(6,24,34,0.84)', bd: '#38bdf8' };
      } else if (hpR < 0.25 && !f.ko) {
        perm = { text: '🩸重傷瀕死', fg: '#ff4d6d', bg: 'rgba(34,6,12,0.86)', bd: '#ef4444' };
      }

      const flash = this.tags.get(f) || null;
      if (!perm && !flash) return;

      const baseX = f.x;
      let baseY = f.y - (f.h || 96) - 24;

      const drawPill = (x, y, text, fg, bg, bd, alpha = 1, scale = 1) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.font = '900 11.5px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
        const tw = ctx.measureText(text).width;
        const pw = tw + 12;
        const ph = 18;
        ctx.fillStyle = bg;
        ctx.strokeStyle = bd;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0.5);
        ctx.restore();
      };

      if (perm) {
        drawPill(baseX, baseY, perm.text, perm.fg, perm.bg, perm.bd, 0.94, 1);
        baseY -= 22;
      }
      if (flash) {
        const el = flash.max - flash.life;
        const pop = el < 0.08 ? (1.35 - 0.35 * (el / 0.08)) : 1;
        const alpha = flash.life < 0.35 ? Math.max(0, flash.life / 0.35) : 1;
        drawPill(baseX, baseY - Math.min(8, el * 14), flash.text, flash.col, flash.bg, flash.col, alpha, pop);
      }
    }
  }

  if (root) root.BrawlClarityVfx = BrawlClarityVfx;
  if (typeof module !== 'undefined' && module.exports) module.exports = BrawlClarityVfx;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);
