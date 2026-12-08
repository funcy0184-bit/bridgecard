'use strict';
// =====================================================================
// 日系末日動漫風格渲染器：三層視差夕陽城市、高對比角色剪影、式神、岩柱、
//   煙塵粒子、黑白衝擊幀、速度線、減法極簡 HUD
// =====================================================================
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';

class Renderer {
  constructor(g) {
    this.g = g;
    this.cv = g.canvas;
    this.ctx = this.cv.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.layers = [
      { p: 0.08, py: 0.06, cv: this.makeSkyline(11, 2200, 480, '#23111c', [70, 150], [130, 360], '#ff9e68') },
      { p: 0.18, py: 0.14, cv: this.makeSkyline(29, 2400, 560, '#160b14', [90, 190], [180, 460], '#ffd28e') },
      { p: 0.34, py: 0.28, cv: this.makeSkyline(53, 2600, 600, '#0d070d', [110, 230], [210, 520], '#ff6338') },
    ];
    this.embers = Array.from({ length: 55 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(1.2, 2.8), v: rnd(0.015, 0.045), w: rnd(0, 6) }));
  }

  resize() {
    const g = this.g;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    g.W = Math.max(320, window.innerWidth);
    g.H = Math.max(200, window.innerHeight);
    this.cv.width = Math.round(g.W * this.dpr);
    this.cv.height = Math.round(g.H * this.dpr);
  }

  makeSkyline(seed, w, h, col, bw, bh, lightCol) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d'), R = seeded(seed);
    let px = 0;
    while (px < w - 40) {
      const bW = Math.min(lerp(bw[0], bw[1], R()), w - 20 - px);
      const bH = lerp(bh[0], bh[1], R()), top = h - bH;
      x.fillStyle = col;
      x.beginPath(); x.moveTo(px, h); x.lineTo(px, top);
      if (R() < 0.45) {
        const n = 3 + ((R() * 4) | 0);
        for (let k = 1; k <= n; k++) x.lineTo(px + bW * k / n, top + R() * bH * 0.24 * (k % 2 ? 1 : 0.3));
      } else {
        x.lineTo(px + bW, top);
      }
      x.lineTo(px + bW, h); x.fill();
      for (let wy = top + 16; wy < h - 14; wy += 18) {
        for (let wx = px + 10; wx < px + bW - 12; wx += 14) {
          if (R() < 0.055) { x.fillStyle = lightCol; x.globalAlpha = 0.25 + R() * 0.45; x.fillRect(wx, wy, 5, 6); x.globalAlpha = 1; }
        }
      }
      px += bW + R() * 55;
    }
    x.fillStyle = col; x.fillRect(0, h - 18, w, 18);
    return cv;
  }

  draw(realDt) {
    const g = this.g, ctx = this.ctx, dpr = this.dpr, W = g.W, H = g.H;
    const v = g.cam.view(), s = v.scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    this.drawSky(ctx, v, W, H, realDt);

    const wt = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - v.cx * s), dpr * (H / 2 - v.cy * s));
    wt();

    this.drawWorld(ctx, v);
    this.drawCracks(ctx);
    this.drawPillars(ctx);
    this.drawDebris(ctx, v);
    this.drawDust(ctx, v, true);
    for (const f of g.fighters) this.drawShadow(ctx, f);
    this.drawShikigami(ctx);
    const order = g.fighters[0].state === 'attack' ? [1, 0] : [0, 1];
    for (const i of order) this.drawFighterFull(ctx, g.fighters[i]);
    this.drawProjectiles(ctx);
    this.drawDust(ctx, v, false);
    this.drawFXWorld(ctx);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawSpeedLines(ctx, v, W, H);
    if (g.fx.impact) this.drawImpactFrame(ctx, v, W, H, wt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawScreenOverlays(ctx, W, H);
    if (g.showHud) this.drawHUD(ctx, W, H);
    this.drawBanner(ctx, W, H);
  }

  drawSky(ctx, v, W, H, dt) {
    const g = this.g, s = v.scale;
    const gy = H / 2 + (g.world.groundY - v.cy) * s;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(H * 0.65, gy));
    sky.addColorStop(0, '#090714');
    sky.addColorStop(0.45, '#2b1224');
    sky.addColorStop(0.82, '#6b2329');
    sky.addColorStop(1, '#b84c35');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // 末日夕陽／紅月
    const mx = W * 0.76 - v.cx * 0.008, my = H * 0.24 + (v.cy - 900) * 0.015, mr = Math.min(W, H) * 0.095;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 3.4);
    mg.addColorStop(0, 'rgba(255,140,85,.42)');
    mg.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
    ctx.fillStyle = '#ffe2c2'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();

    // 三層視差剪影城市
    const ls = H / g.tune.camera.viewH;
    for (const L of this.layers) {
      const tw = L.cv.width * ls, th = L.cv.height * ls;
      const base = H / 2 + (g.world.groundY - v.cy) * s * L.py + H * 0.10 * (1 - L.py) + 18;
      let ox = -((v.cx * s * L.p) % tw);
      if (ox > 0) ox -= tw;
      for (let x = ox; x < W; x += tw) ctx.drawImage(L.cv, x, base - th, tw + 1, th);
      ctx.fillStyle = L === this.layers[2] ? '#0d070d' : L === this.layers[1] ? '#160b14' : '#23111c';
      if (base < H) ctx.fillRect(0, base - 1, W, H - base + 1);
    }

    // 漂浮餘燼
    ctx.fillStyle = 'rgba(255,195,145,.45)';
    for (const e of this.embers) {
      e.y -= e.v * dt; e.x += Math.sin(g.time * 0.8 + e.w) * 0.004 * dt;
      if (e.y < 0) { e.y = 1; e.x = Math.random(); }
      const x = ((e.x * W - v.cx * s * 0.35) % W + W) % W;
      ctx.fillRect(x, e.y * H, e.s, e.s);
    }
  }

  drawWorld(ctx, v) {
    const w = this.g.world, cs = w.cell;
    const c0 = clamp(Math.floor(v.x0 / cs) - 1, 0, w.cols - 1);
    const c1 = clamp(Math.ceil(v.x1 / cs) + 1, 0, w.cols - 1);
    const r0 = clamp(Math.floor(v.y0 / cs) - 1, 0, w.rows - 1);
    const r1 = clamp(Math.ceil(v.y1 / cs) + 1, 0, w.rows - 1);

    const T = this.g.time;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * w.cols + c, m = w.mat[i];
        if (!m) continue;
        const bid = w.bid[i], bs = bid ? w.buildingShake.get(bid) : null;
        let ox = 0, oy = 0;
        if (bs && bs.t > 0) {
          const a = bs.amp * (bs.t / bs.max);
          ox = Math.sin(T * 190 + bid * 3.1) * a;
          oy = Math.cos(T * 165 + bid * 1.7) * a * 0.55;
        }
        const d = MAT_DEF[m], x = c * cs + ox, y = r * cs + oy;
        ctx.fillStyle = d.col;
        ctx.fillRect(x, y, cs + 0.5, cs + 0.5);
        if (m === MAT.GLASS) {
          ctx.fillStyle = 'rgba(180,232,255,.32)';
          ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
        } else if (r === w.groundRow || !w.solidCell(c, r - 1)) {
          ctx.fillStyle = d.rim;
          ctx.fillRect(x, y, cs, 2.5);
        }
        // 受損裂痕
        if (w.maxHp[i] > 0 && w.hp[i] < w.maxHp[i] * 0.82) {
          ctx.strokeStyle = '#09090d'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x + 2, y + 3); ctx.lineTo(x + cs - 3, y + cs - 2); ctx.stroke();
        }
      }
    }

    // 再生預覽外框（城市逐漸重構）
    if (w.pending.size) {
      ctx.strokeStyle = 'rgba(130,230,255,.38)'; ctx.lineWidth = 1;
      for (const [i, ready] of w.pending) {
        if (ready - this.g.time > 2.2) continue;
        const c = i % w.cols, r = (i / w.cols) | 0;
        if (c < c0 || c > c1 || r < r0 || r > r1) continue;
        ctx.strokeRect(c * cs + 1, r * cs + 1, cs - 2, cs - 2);
      }
    }
  }

  drawCracks(ctx) {
    ctx.lineCap = 'round';
    for (const c of this.g.fx.cracks) {
      const a = Math.min(1, c.life / 3);
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = '#08070a'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < c.segs.length; i += 4) { ctx.moveTo(c.segs[i], c.segs[i + 1]); ctx.lineTo(c.segs[i + 2], c.segs[i + 3]); }
      ctx.stroke();
      if (c.glow) {
        ctx.globalAlpha = a * 0.45; ctx.strokeStyle = c.glow; ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawPillars(ctx) {
    const T = this.g.time;
    for (const p of this.g.abilities.pillars) {
      if (p.delayT > 0) continue;
      // 地面預兆裂紋（可閃避提示）
      if (p.telegraphT > 0) {
        const k = 1 - p.telegraphT / p.telegraphMax;
        ctx.save();
        ctx.strokeStyle = p.col; ctx.lineWidth = 3 + k * 3;
        ctx.globalAlpha = 0.55 + k * 0.45;
        ctx.beginPath(); ctx.ellipse(p.x, p.baseY, p.w * (0.45 + k * 0.45), 9, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        continue;
      }
      if (p.curH <= 2) continue;
      const isGhost = p.ghostPassSet && p.ghostPassSet.size > 0;
      const jx = p.shakeT > 0 ? Math.sin(T * 180 + p.x) * 4.5 : 0;
      ctx.save();
      if (isGhost) ctx.globalAlpha = 0.54;
      ctx.translate(p.x + jx, p.baseY);
      ctx.rotate(p.tilt);
      const x = -p.w / 2, y = -p.curH;
      ctx.fillStyle = p.mode === 'platform' ? '#473728' : '#2e241b';
      ctx.strokeStyle = isGhost ? '#5ee7ff' : '#0a0808';
      ctx.lineWidth = isGhost ? 3 : 4;
      ctx.fillRect(x, y, p.w, p.curH);
      ctx.strokeRect(x, y, p.w, p.curH);
      // 可站立高台頂部亮邊
      ctx.fillStyle = p.col;
      ctx.fillRect(x + 2, y, p.w - 4, 4);
      ctx.fillStyle = p.col2;
      ctx.fillRect(x + 4, y + 6, p.w * 0.24, Math.max(0, p.curH - 10));
      // 金黃地脈裂紋（隨受損加深）
      const dmgRatio = 1 - clamp(p.hp / p.maxHp, 0, 1);
      ctx.strokeStyle = p.col; ctx.lineWidth = 2.2 + dmgRatio * 2;
      ctx.beginPath();
      ctx.moveTo(0, -p.curH + 10); ctx.lineTo(-p.w * 0.18, -p.curH * 0.55); ctx.lineTo(p.w * 0.15, -p.curH * 0.25); ctx.lineTo(0, -6);
      if (dmgRatio > 0.3) {
        ctx.moveTo(-p.w * 0.42, -p.curH * 0.72); ctx.lineTo(p.w * 0.35, -p.curH * 0.48);
      }
      if (dmgRatio > 0.6) {
        ctx.moveTo(p.w * 0.4, -p.curH * 0.25); ctx.lineTo(-p.w * 0.35, -p.curH * 0.14);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  drawShikigami(ctx) {
    const T = this.g.time;
    for (const s of this.g.abilities.shikigami) {
      const a = Math.min(1, s.life * 2.5);
      const r = 24 * s.scale;
      // 陰影爬出演出：從地面墨水影池升起
      const emergeK = s.aiState === 'emerge' ? 1 - clamp(s.emergeT / (s.emergeMax || 0.22), 0, 1) : 1;
      if (emergeK < 1) {
        ctx.save();
        ctx.fillStyle = 'rgba(12,4,26,0.78)';
        ctx.beginPath(); ctx.ellipse(s.x, s.y + r * 0.8, r * 1.4 * emergeK, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.save();
      const bob = s.aiState === 'missile' ? 0 : Math.sin(T * 8 + s.x) * 4;
      ctx.translate(s.x, s.y + bob + (1 - emergeK) * r);
      if (s.aiState === 'missile') {
        ctx.rotate(Math.atan2(s.vy, s.vx));
        ctx.scale(1.45, 0.68);
      } else if (s.squashT > 0) {
        ctx.scale(s.facing * 1.45, 0.45);
      } else if (s.kickWindupT > 0) {
        ctx.rotate(-s.facing * 0.34);
        ctx.scale(s.facing * 0.92, 1.12);
      } else {
        ctx.scale(s.facing, Math.max(0.25, emergeK));
      }
      ctx.globalAlpha = a * 0.94;
      if (s.aiState === 'missile') {
        ctx.strokeStyle = s.col2; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#0e071d';
      ctx.strokeStyle = s.col;
      ctx.lineWidth = s.isGiant ? 5 : 3;
      if (s.species === 'crow') {
        // 冥鴉：展翼黑影＋銳利雙翼
        const flap = Math.sin(T * 22 + s.x) * r * 0.35;
        ctx.beginPath();
        ctx.moveTo(-r * 1.35, -r * 0.2 + flap);
        ctx.quadraticCurveTo(-r * 0.4, -r * 0.9, r * 0.2, -r * 0.35);
        ctx.lineTo(r * 1.15, 0);
        ctx.lineTo(r * 0.2, r * 0.35);
        ctx.quadraticCurveTo(-r * 0.5, r * 0.45, -r * 1.25, r * 0.15 - flap * 0.6);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (s.species === 'golem') {
        // 巨骸：雙角鬼面重裝巨影
        ctx.beginPath();
        ctx.moveTo(-r * 0.95, r * 0.85);
        ctx.lineTo(-r * 1.1, -r * 0.4);
        ctx.lineTo(-r * 0.65, -r * 1.35); // 左角
        ctx.lineTo(-r * 0.25, -r * 0.85);
        ctx.lineTo(r * 0.25, -r * 0.85);
        ctx.lineTo(r * 0.65, -r * 1.35);  // 右角
        ctx.lineTo(r * 1.1, -r * 0.4);
        ctx.lineTo(r * 0.95, r * 0.85);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        // 影獸：伏地流線黑影
        ctx.beginPath();
        ctx.moveTo(-r, r * 0.6);
        ctx.quadraticCurveTo(-r * 1.15, -r * 0.7, 0, -r * 1.1);
        ctx.quadraticCurveTo(r * 1.1, -r * 0.5, r * 0.9, r * 0.55);
        ctx.lineTo(r * 0.3, r * 0.2); ctx.lineTo(0, r * 0.75); ctx.lineTo(-r * 0.35, r * 0.25);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      // 白色／幽藍發光鬼眼
      ctx.fillStyle = s.col2;
      ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.22, r * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(r * 0.34, -r * 0.22, r * 0.09, 0, Math.PI * 2); ctx.fill();
      if (s.strikeAnim > 0) {
        ctx.strokeStyle = s.col2; ctx.lineWidth = 4 * s.scale;
        ctx.beginPath(); ctx.arc(r * 0.6, 0, r * 0.95, -0.9, 0.9); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawProjectiles(ctx) {
    const T = this.g.time;
    for (const p of this.g.abilities.projectiles) {
      // 軟鎖定短促彎曲氣流拖尾（避免雜亂粒子）
      if (p.locked && p.homingT > 0 && p.trail && p.trail.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(120,235,255,0.68)';
        ctx.lineWidth = Math.max(2, p.size * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let k = 1; k < p.trail.length; k++) ctx.lineTo(p.trail[k].x, p.trail[k].y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      }
      if (p.isBatteringRam) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.strokeStyle = '#fff5cc'; ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(p.size * 0.9, 0);
        ctx.lineTo(-p.size * 0.6, -p.size * 0.65);
        ctx.moveTo(p.size * 0.9, 0);
        ctx.lineTo(-p.size * 0.6, p.size * 0.65);
        ctx.stroke();
        ctx.restore();
      } else if (p.isOverloaded) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ff6a2b'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.92, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#5ee7ff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 1.18, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (p.stoneMode === 'HOVER') {
        ctx.save();
        const pulse = 0.55 + 0.35 * Math.sin(T * 10 + p.x);
        ctx.strokeStyle = p.barrageArmed ? '#ffffff' : `rgba(244,185,56,${pulse.toFixed(2)})`;
        ctx.lineWidth = p.barrageArmed ? 3.5 : 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.82, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      const vibX = p.barrageArmed ? Math.sin(T * 180 + p.x) * 3 : 0;
      ctx.save();
      ctx.translate(p.x + vibX, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.col;
      ctx.strokeStyle = p.isBatteringRam || p.isOverloaded ? '#fff4d6' : '#09090d';
      ctx.lineWidth = 3;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.82);
      ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.82);
      ctx.restore();
      // 切換為軟鎖定俯衝瞬間：石頭中心俐落十字光芒
      if (p.lockFlash > 0) {
        const r = p.size * (0.9 + (p.lockFlash / 0.22) * 0.65);
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x + r, p.y);
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x, p.y + r);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawDebris(ctx, v) {
    for (const d of this.g.debris.list) {
      if (d.x < v.x0 - 40 || d.x > v.x1 + 40) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, d.life * 1.4);
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.col;
      ctx.strokeStyle = '#0a0a0f';
      ctx.lineWidth = 2;
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.strokeRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawDust(ctx, v, behind) {
    const cap = this.g.tune.fx.dustAlphaCap;
    for (const p of this.g.particles.list) {
      const isDust = p.kind === PK.DUST || p.kind === PK.SMOKE;
      if (behind !== isDust) continue;
      if (p.x < v.x0 - 60 || p.x > v.x1 + 60) continue;
      const k = 1 - p.life / p.max;
      const sz = lerp(p.size, p.s2, k);
      ctx.save();
      if (isDust) {
        ctx.globalAlpha = (1 - k) * cap * p.alpha;
        ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === PK.SPARK) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - k) * 0.95;
        ctx.strokeStyle = p.col; ctx.lineWidth = sz;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); ctx.stroke();
      } else if (p.kind === PK.GLOW) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - k) * 0.85;
        ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz * 0.8);
      }
      ctx.restore();
    }
  }

  drawShadow(ctx, f) {
    const sy = this.g.world.surfaceY(f.x, f.y - 4), d = sy - f.y;
    if (d > 420 || d < -4) return;
    ctx.fillStyle = `rgba(0,0,0,${0.46 * (1 - d / 420)})`;
    ctx.beginPath(); ctx.ellipse(f.x, sy, 26 * (1 - d / 650), 5.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  drawFighterFull(ctx, f) {
    const g = this.g, T = g.time;
    // 殘影
    if (f.after.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const a of f.after) {
        const p = a.p; ctx.globalAlpha = Math.max(0, a.a) * 0.5;
        ctx.strokeStyle = a.col; ctx.lineWidth = 8.5;
        ctx.beginPath();
        for (const [i, j] of [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5], [6, 8], [8, 9], [6, 10], [10, 11]]) {
          ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[j * 2], p[j * 2 + 1]);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 角色專屬蓄力光環與背影演出
    if (f.charging()) this.drawChargeAura(ctx, f, T);

    // Hitstop 高頻微幅抖動＋擠壓拉伸
    let jx = 0, jy = 0;
    if (g.hitstopT > 0) {
      const amp = (g.hitstopTarget === f.idx ? 5.5 : 2.5);
      jx = Math.sin(g.cam.t * 340 + f.idx * 2) * amp;
      jy = Math.cos(g.cam.t * 280 + f.idx) * amp * 0.6;
    }
    ctx.save();
    ctx.translate(f.x + jx, f.y + jy);
    ctx.scale(f.squashX, f.squashY);
    ctx.translate(-f.x, -f.y);
    this.drawSkeleton(ctx, f, null);
    ctx.restore();
  }

  drawChargeAura(ctx, f, T) {
    const u = f.chargeU, x = f.x, y = f.y - 46;
    ctx.save();
    if (f.charId === 'hyakki') {
      // 百鬼之主：腳下陰影擴散＋身後浮現巨型式神輪廓與亮起鬼眼
      ctx.fillStyle = `rgba(22,8,48,${0.32 + u * 0.45})`;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 44 + u * 110, 10 + u * 14, 0, 0, Math.PI * 2); ctx.fill();
      const sr = 34 + u * 95;
      ctx.fillStyle = `rgba(38,14,76,${0.25 + u * 0.45})`;
      ctx.beginPath(); ctx.arc(f.x - f.facing * 26, f.y - 68 - u * 45, sr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = f.ch.color2;
      ctx.globalAlpha = 0.45 + u * 0.55;
      ctx.beginPath();
      ctx.arc(f.x - f.facing * 26 - 14 * (0.5 + u), f.y - 76 - u * 45, 4 + u * 6, 0, Math.PI * 2);
      ctx.arc(f.x - f.facing * 26 + 14 * (0.5 + u), f.y - 76 - u * 45, 4 + u * 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.charId === 'earthking') {
      // 地葬之王：地表金光隆起＋岩石輪廓浮現
      ctx.strokeStyle = f.ch.color; ctx.lineWidth = 3 + u * 4;
      ctx.globalAlpha = 0.5 + u * 0.45;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 38 + u * 115, 12 + u * 16, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      // 崩壞者：高壓赤紅能量場＋滿蓄拳頭空間扭曲環
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = u >= 0.95 ? '#ffffff' : f.ch.color;
      ctx.lineWidth = 3 + u * 4;
      ctx.globalAlpha = 0.45 + u * 0.45;
      ctx.beginPath(); ctx.arc(x, y, 36 + u * 48 + Math.sin(T * 28) * 4, 0, Math.PI * 2); ctx.stroke();
      if (u >= 0.85 && f.J.hf) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(f.J.hf.x, f.J.hf.y, 18 + Math.sin(T * 42) * 5, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // 頭頂極簡蓄力環（免文字）
    const gy = f.y - f.h - 28, r = 13;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath(); ctx.arc(f.x, gy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = u >= 0.95 ? '#ffffff' : f.ch.color;
    ctx.beginPath(); ctx.arc(f.x, gy, r, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  drawSkeleton(ctx, f, mono) {
    const J = f.J, fc = f.facing, col1 = f.ch.color, col2 = f.ch.color2;
    const bulk = f.charId === 'breaker' ? 1.15 : f.charId === 'earthking' ? 1.18 : 0.96;
    const fl = f.flash > 0 && !mono ? '#ffffff' : null;
    const pick = c => mono || fl || c;
    const seg = (a, b, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    for (let pass = 0; pass < 2; pass++) {
      const o = pass === 0, K = o ? (mono || '#07060a') : null, add = o ? 4.2 : 0;
      // 遠側肢體
      seg(J.hip, J.kf, 11 * bulk + add, K || pick('#1b1a24'));
      seg(J.kf, J.ff, 9.5 * bulk + add, K || pick('#15141c'));
      seg(J.sh, J.ef, 8.5 * bulk + add, K || pick(shade(col1, 0.65)));
      seg(J.ef, J.hf, 7.5 * bulk + add, K || pick('#e8b896'));
      // 飄動頭帶／披風
      for (const t of f.tails) {
        const pts = t.pts;
        ctx.strokeStyle = K || pick(t.col);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineWidth = lerp(t.w0, t.w1, i / (pts.length - 1)) + add;
          ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
        }
      }
      // 軀幹
      const nx = J.neck.x - J.hip.x, ny = J.neck.y - J.hip.y, L = Math.hypot(nx, ny) || 1, px = -ny / L, py = nx / L;
      const ws = 11 * bulk + add / 2, wh = 8 * bulk + add / 2;
      ctx.fillStyle = K || pick(f.charId === 'hyakki' ? '#1c1236' : f.charId === 'earthking' ? '#3a2b1c' : '#26171a');
      ctx.beginPath();
      ctx.moveTo(J.hip.x + px * wh, J.hip.y + py * wh);
      ctx.lineTo(J.neck.x + px * ws, J.neck.y + py * ws);
      ctx.lineTo(J.neck.x - px * ws, J.neck.y - py * ws);
      ctx.lineTo(J.hip.x - px * wh, J.hip.y - py * wh);
      ctx.closePath(); ctx.fill();
      if (!o && !mono && !fl) {
        ctx.strokeStyle = col1; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(J.neck.x, J.neck.y); ctx.lineTo(J.hip.x, J.hip.y); ctx.stroke();
      }
      // 頭部與高對比髮型／亮眼
      const hr = 8.8 + add / 2;
      ctx.fillStyle = K || pick('#f0c29e');
      ctx.beginPath(); ctx.arc(J.head.x, J.head.y, hr, 0, Math.PI * 2); ctx.fill();
      if (!o && !mono && !fl) {
        ctx.fillStyle = f.charId === 'hyakki' ? '#e0dcff' : f.charId === 'earthking' ? '#f4b938' : '#18141c';
        ctx.beginPath(); ctx.arc(J.head.x - fc * 1.5, J.head.y - 2.5, hr * 0.95, Math.PI, Math.PI * 2.1); ctx.fill();
        ctx.fillStyle = col2;
        ctx.fillRect(J.head.x + fc * 3, J.head.y - 1.5, fc * 4.5, 2.4);
      }
      // 近側腿與手
      seg(J.hip, J.kn, 11.5 * bulk + add, K || pick('#262433'));
      seg(J.kn, J.fn, 10 * bulk + add, K || pick('#1b1924'));
      seg(J.sh, J.en, 9 * bulk + add, K || pick(col1));
      seg(J.en, J.hn, 8 * bulk + add, K || pick(col2));
      ctx.fillStyle = K || pick(col2);
      ctx.beginPath(); ctx.arc(J.hn.x, J.hn.y, 5.8 * bulk + add / 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawFXWorld(ctx) {
    ctx.lineCap = 'round';
    // 揮拳拖影（Smear Frame）
    for (const s of this.g.fx.smears) {
      const k = 1 - s.life / s.max;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = s.col; ctx.lineWidth = 18 * (1 - k * 0.6);
      ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, s.ang - s.span * 0.5, s.ang + s.span * 0.5); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6 * (1 - k * 0.5);
      ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, s.ang - s.span * 0.35, s.ang + s.span * 0.35); ctx.stroke();
      ctx.restore();
    }
    // 衝擊波氣環
    for (const r of this.g.fx.rings) {
      const k = 1 - r.life / r.max, rad = lerp(r.r0, r.r1, easeOut(k));
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = r.col; ctx.lineWidth = r.width * (1 - k * 0.65);
      ctx.globalCompositeOperation = r.add ? 'lighter' : 'source-over';
      ctx.beginPath();
      if (r.fan) ctx.ellipse(r.x, r.y, rad, rad * r.sq, 0, r.ang - r.fan, r.ang + r.fan);
      else ctx.ellipse(r.x, r.y, rad, rad * r.sq, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 日文／中文高光狀聲詞（0.08s 彈出 → 定格 → 快速淡出）
    for (const t of this.g.fx.texts) {
      const elapsed = t.max - t.life;
      const popT = t.popIn || 0.08;
      const sc = t.size * (elapsed < popT ? lerp(1.85, 1, easeOut(elapsed / popT)) : 1);
      const fadeA = t.life < t.max * 0.35 ? clamp(t.life / (t.max * 0.35), 0, 1) : 1;
      ctx.save();
      ctx.translate(t.x, t.y); ctx.rotate(t.rot);
      ctx.globalAlpha = fadeA;
      ctx.font = `900 ${sc}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = sc * 0.22; ctx.strokeStyle = '#000'; ctx.strokeText(t.str, 0, 0);
      ctx.fillStyle = t.col; ctx.fillText(t.str, 0, 0);
      ctx.restore();
    }
  }

  drawSpeedLines(ctx, v, W, H) {
    const L = this.g.fx.lines;
    if (!L) return;
    const k = L.life / L.max, cx = (L.x - v.x0) * v.scale, cy = (L.y - v.y0) * v.scale;
    const R = Math.hypot(W, H), r0 = Math.min(W, H) * (0.28 - 0.05 * L.power);
    ctx.save();
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.45 * k;
    ctx.beginPath();
    const n = 44 + L.power * 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hash(i * 17 + ((this.g.time * 24) | 0)) * 0.12;
      const w = 0.006 + hash(i * 9) * 0.011;
      const r1 = r0 + hash(i * 29) * R * 0.16;
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
      ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
    }
    ctx.fill();
    ctx.restore();
  }

  drawImpactFrame(ctx, v, W, H, wt) {
    const g = this.g, imp = g.fx.impact, k = 1 - imp.t / imp.max;
    const inv = k < 0.48;
    const bg = inv ? '#050508' : '#f4f0e8', fg = inv ? '#f4f0e8' : '#050508';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const cx = (imp.x - v.x0) * v.scale, cy = (imp.y - v.y0) * v.scale, R = Math.hypot(W, H);
    ctx.fillStyle = fg; ctx.beginPath();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2 + hash(i * 5) * 0.1, w = 0.004 + hash(i * 11) * 0.009;
      const r1 = Math.min(W, H) * (0.16 + hash(i * 19) * 0.24);
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
      ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
    }
    ctx.fill();
    wt();
    for (const f of g.fighters) this.drawSkeleton(ctx, f, fg);
  }

  drawScreenOverlays(ctx, W, H) {
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.48)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    if (this.g.fx.flash > 0) {
      ctx.globalAlpha = Math.min(0.6, this.g.fx.flash);
      ctx.fillStyle = this.g.fx.flashCol;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  // 極簡減法 HUD：只留雙方生命值、角色名、蓄力進度條（無戰勢條、無耐力條、無多餘文字）
  drawHUD(ctx, W, H) {
    const g = this.g, maxHp = g.tune.combat.hp;
    const s = clamp(W / 1280, 0.62, 1.15);
    const barW = Math.min(430 * s, W * 0.39), barH = 18 * s, top = 20 * s, pad = 24 * s;
    for (let i = 0; i < 2; i++) {
      const f = g.fighters[i];
      const x = i === 0 ? pad : W - pad - barW;
      // 角色名稱與 P1/CPU 標籤
      ctx.font = `900 ${15 * s}px ${FONT}`;
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${f.ch.name}`, i === 0 ? x : x + barW, top + 12 * s);
      ctx.font = `700 ${11 * s}px ${FONT}`;
      ctx.fillStyle = f.ch.color2;
      const tag = g.playMode === 'watch' ? (i === 0 ? 'AI-1' : 'AI-2') : g.playMode === 'practice' ? (i === 0 ? 'P1' : '木樁') : (i === 0 ? 'P1' : 'CPU');
      const arch = f.archetype || f.ch.archetype || '';
      ctx.fillText(arch ? `${tag} · ${arch}` : tag, i === 0 ? x + 64 * s : x + barW - 64 * s, top + 12 * s);

      // HP 條
      const by = top + 20 * s;
      ctx.fillStyle = 'rgba(8,8,14,.76)';
      ctx.fillRect(x - 2, by - 2, barW + 4, barH + 4);
      const ghostR = clamp(f.hpGhost / maxHp, 0, 1), hpR = clamp(f.hp / maxHp, 0, 1);
      ctx.fillStyle = 'rgba(255,215,120,.55)';
      if (i === 0) ctx.fillRect(x, by, barW * ghostR, barH);
      else ctx.fillRect(x + barW * (1 - ghostR), by, barW * ghostR, barH);
      ctx.fillStyle = f.ch.color;
      if (i === 0) ctx.fillRect(x, by, barW * hpR, barH);
      else ctx.fillRect(x + barW * (1 - hpR), by, barW * hpR, barH);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(x, by, barW, barH);

      // 蓄力條（僅蓄力中亮起）
      if (f.charging()) {
        const cy = by + barH + 6 * s, chH = 6 * s;
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(x, cy, barW * 0.65, chH);
        ctx.fillStyle = f.chargeU >= 0.95 ? '#ffffff' : f.ch.color2;
        ctx.fillRect(x, cy, barW * 0.65 * f.chargeU, chH);
      }
    }
  }

  drawBanner(ctx, W, H) {
    const b = this.g.fx.banner;
    if (!b) return;
    const k = 1 - b.t / b.max, inA = Math.min(1, k / 0.14), out = Math.min(1, b.t / 0.25);
    const y = H * 0.36, s = clamp(W / 1280, 0.6, 1.25);
    ctx.save();
    ctx.globalAlpha = out;
    ctx.translate(W / 2, y); ctx.rotate(-0.03);
    const bw = W * 1.15 * inA;
    ctx.fillStyle = 'rgba(6,6,12,.82)'; ctx.fillRect(-bw / 2, -56 * s, bw, 112 * s);
    ctx.fillStyle = b.col; ctx.fillRect(-bw / 2, -56 * s, bw, 5 * s); ctx.fillRect(-bw / 2, 51 * s, bw, 5 * s);
    ctx.font = `900 ${66 * s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 8 * s; ctx.strokeStyle = '#000'; ctx.strokeText(b.big, 0, -6 * s);
    ctx.fillStyle = '#fff'; ctx.fillText(b.big, 0, -6 * s);
    if (b.sub) { ctx.font = `700 ${17 * s}px ${FONT}`; ctx.fillStyle = b.col; ctx.fillText(b.sub, 0, 38 * s); }
    ctx.restore();
  }
}
