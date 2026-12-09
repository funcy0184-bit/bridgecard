'use strict';
// =====================================================================
// 日系末日動漫風格渲染器：三層視差夕陽城市、高對比角色剪影、式神、岩柱、
//   煙塵粒子、黑白衝擊幀、速度線、減法極簡 HUD
// =====================================================================
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';

// 地葬操岩系（EARTH）集中視覺特效參數（純視覺層，方便隨時微調）
const EARTH_VFX_CONFIG = {
  crossFlashSec: 0.14,          // 鎖定十字閃光總秒數
  crossFlashPeakSec: 0.04,      // 瞬間膨脹至最大秒數
  crossFlashTiltRad: (12 * Math.PI) / 180, // 12° 動漫手繪傾角
  veinHoverOuter: 'rgba(244,185,56,0.52)', // 一般懸浮裂紋外暈（琥珀金）
  veinHoverCore: '#ffe28a',                // 一般懸浮裂紋核心
  veinHoverRim: 'rgba(255,224,130,0.45)',  // 懸浮浮石可踩／可反彈細輪廓光
  veinOverloadOuter: 'rgba(255,122,28,0.88)', // 齊射／過載破城槌裂紋高飽和橘金外暈
  veinOverloadCore: '#ffffff',                // 過載裂紋純白核心
  rockLitFace: '#8c7e6e',       // 賽璐珞受光面
  rockDarkFace: '#3e352e',      // 賽璐珞斜切暗面
  rockOutline: '#09090d',       // 高對比深色粗外框
  trailMaxLen: 12,              // 氣流拖尾歷史點數（10 ~ 14）
  machConeMinSpeed: 1200,       // 俯衝超過此速度顯示破風音爆罩
  satelliteCountMin: 2,
  satelliteCountMax: 3,
};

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
    // 最後一層：演出導演疊層（終局氣象／逆轉閃光／KO 黑邊與星芒），螢幕座標
    if (g.od) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); g.od.renderOverlay(ctx, W, H); }
  }

  drawSky(ctx, v, W, H, dt) {
    const g = this.g, s = v.scale, fo = g.finalOverdriveT || 0;
    const gy = H / 2 + (g.world.groundY - v.cy) * s;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(H * 0.65, gy));
    sky.addColorStop(0, '#090714');
    sky.addColorStop(0.45, '#2b1224');
    sky.addColorStop(0.82, '#6b2329');
    sky.addColorStop(1, '#b84c35');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // 終局廢墟化（FINAL OVERDRIVE）：天空撕裂轉為低飽和血紅／暴風暗色
    if (fo > 0.005) {
      const fsky = ctx.createLinearGradient(0, 0, 0, Math.max(H * 0.72, gy));
      fsky.addColorStop(0, `rgba(12,3,7,${(0.92 * fo).toFixed(2)})`);
      fsky.addColorStop(0.48, `rgba(54,8,15,${(0.88 * fo).toFixed(2)})`);
      fsky.addColorStop(0.85, `rgba(116,16,22,${(0.86 * fo).toFixed(2)})`);
      fsky.addColorStop(1, `rgba(42,8,12,${(0.90 * fo).toFixed(2)})`);
      ctx.fillStyle = fsky; ctx.fillRect(0, 0, W, H);
      // 天空撕裂暴風斜紋
      ctx.save();
      ctx.strokeStyle = `rgba(210,36,44,${(0.22 * fo).toFixed(2)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const bx = ((i * 270 - g.time * 95) % (W + 300) + W + 300) % (W + 300) - 150;
        ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx - 160, H * 0.58); ctx.stroke();
      }
      ctx.restore();
    }

    // 末日夕陽／終局血月
    const mx = W * 0.76 - v.cx * 0.008, my = H * 0.24 + (v.cy - 900) * 0.015, mr = Math.min(W, H) * 0.095;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 3.4);
    mg.addColorStop(0, fo > 0.3 ? 'rgba(220,28,38,.55)' : 'rgba(255,140,85,.42)');
    mg.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
    ctx.fillStyle = fo > 0.3 ? '#ff4a4a' : '#ffe2c2';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();

    // 三層視差剪影城市（終局時進一步壓暗以突顯高對比霓虹角色）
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
    if (fo > 0.01) {
      ctx.fillStyle = `rgba(10,3,6,${(0.42 * fo).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 漂浮餘燼
    ctx.fillStyle = fo > 0.3 ? 'rgba(255,70,65,.62)' : 'rgba(255,195,145,.45)';
    for (const e of this.embers) {
      e.y -= e.v * (1 + fo * 1.1) * dt; e.x += Math.sin(g.time * 0.8 + e.w) * 0.004 * dt;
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
        const door = w.oneWay[i] === 2;
        if (door) ctx.globalAlpha = 0.5;   // 門／隔間：半透明＝走得過去（被打飛時才是實牆）
        ctx.fillStyle = d.col;
        ctx.fillRect(x, y, cs + 0.5, cs + 0.5);
        if (door) ctx.globalAlpha = 1;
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
    const T = this.g.time, V = EARTH_VFX_CONFIG;
    for (const p of this.g.abilities.projectiles) {
      const sp = Math.hypot(p.vx || 0, p.vy || 0);
      const isOverload = !!(p.isOverloaded || p.isBatteringRam || p.barrageArmed);
      const isHoming = p.stoneMode === 'POP_HOMING' || p.stoneMode === 'AIR_HOMING';
      const trail = p.trailHistory || p.trail;

      // 1. 漸細彎曲氣流拖尾（Ribbon）與直射破風雙細線
      if (trail && trail.length >= 2 && p.stoneMode !== 'HOVER') {
        if (isHoming && (p.locked || p.homingT > 0)) {
          this.drawTaperedAirflowRibbon(ctx, p, trail, isOverload);
        } else if (p.stoneMode === 'DIRECT' && sp > 420) {
          this.drawDirectSpeedTail(ctx, p, trail, isOverload);
        }
      }

      // 2. 俯衝高速破風音爆罩（Mach Cone，速度 > 1200 px/s）
      if ((isHoming || p.isBatteringRam) && sp >= V.machConeMinSpeed) {
        this.drawMachCone(ctx, p, Math.atan2(p.vy, p.vx), isOverload);
      }

      // 3. 伴生微型浮石（僅 HOVER 狀態，預存座標確定性正弦浮動）
      const R = p.size * 0.56;
      const hoverBob = p.stoneMode === 'HOVER' ? Math.sin(T * 4.5 + p.x * 0.04) * 3.5 : 0;
      const vibX = isOverload ? Math.sin(T * 210 + p.x) * (p.isBatteringRam ? 3.5 : 2.5) : 0;
      const vibY = isOverload ? Math.cos(T * 190 + p.y) * 2.0 : 0;
      const rx = p.x + vibX, ry = p.y + hoverBob + vibY;

      if (p.stoneMode === 'HOVER' && p.geo && p.geo.satellites) {
        ctx.save();
        for (const sat of p.geo.satellites) {
          const sx = rx + sat.ox * R;
          const sy = ry + sat.oy * R + Math.sin(T * sat.speed + sat.phase) * 4.5;
          const sr = Math.max(2.5, sat.r * R);
          ctx.fillStyle = V.rockLitFace;
          ctx.strokeStyle = V.rockOutline;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sx - sr, sy); ctx.lineTo(sx, sy - sr * 0.85);
          ctx.lineTo(sx + sr, sy + sr * 0.2); ctx.lineTo(sx - sr * 0.2, sy + sr * 0.9);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }

      // 4. 硬邊賽璐珞多邊形岩體（使用預存頂點，嚴禁每幀 Math.random）
      if (p.geo && p.geo.verts && p.geo.verts.length >= 3) {
        this.drawCelRock(ctx, rx, ry, R, p.rot, p.geo, p.stoneMode === 'HOVER', isOverload, T);
      } else {
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.col || V.rockLitFace;
        ctx.strokeStyle = isOverload ? '#fff4d6' : V.rockOutline;
        ctx.lineWidth = 3;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.82);
        ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.82);
        ctx.restore();
      }

      // 5. 動漫風十字閃光（Anime Cross-Flash，0.14s：前 0.04s 膨脹、後 0.10s 橫軸收細＋向內收縮鎖定光環）
      if (p.lockFlash > 0) {
        this.drawAnimeCrossFlash(ctx, rx, ry, R, p.lockFlash, p.lockFlashMax || V.crossFlashSec, p.geo ? p.geo.glintTilt : V.crossFlashTiltRad);
      }
    }
  }

  drawCelRock(ctx, rx, ry, R, rot, geo, isHover, isOverload, T) {
    const V = EARTH_VFX_CONFIG, verts = geo.verts, n = verts.length;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(rot);

    // 懸浮待命外緣細輪廓光（提示可撞反彈或踏石借力）
    if (isHover || isOverload) {
      const breath = 0.72 + 0.28 * Math.sin(T * (isOverload ? 22 : 6));
      ctx.save();
      ctx.globalAlpha = breath;
      ctx.strokeStyle = isOverload ? V.veinOverloadOuter : V.veinHoverRim;
      ctx.lineWidth = isOverload ? 6.5 : 3.2;
      ctx.beginPath();
      ctx.moveTo(verts[0].x * R * 1.07, verts[0].y * R * 1.07);
      for (let i = 1; i < n; i++) ctx.lineTo(verts[i].x * R * 1.07, verts[i].y * R * 1.07);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 受光面主多邊形
    ctx.beginPath();
    ctx.moveTo(verts[0].x * R, verts[0].y * R);
    for (let i = 1; i < n; i++) ctx.lineTo(verts[i].x * R, verts[i].y * R);
    ctx.closePath();
    ctx.fillStyle = V.rockLitFace;
    ctx.fill();

    // 硬邊斜切暗面陰影（賽璐珞風格，裁切於岩體內）
    ctx.save();
    ctx.clip();
    const s0 = geo.shadowStart % n;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.15);
    for (let k = 0; k <= Math.ceil(n * 0.55); k++) {
      const v = verts[(s0 + k) % n];
      ctx.lineTo(v.x * R * 1.12, v.y * R * 1.12);
    }
    ctx.closePath();
    ctx.fillStyle = V.rockDarkFace;
    ctx.fill();

    // 預存 3~5 條中心往邊緣折線裂紋（雙層線寬模擬 Glow，免用耗效能 shadowBlur）
    const pulse = isOverload ? 1 : (0.65 + 0.35 * Math.sin(T * 5.2 + rx * 0.03));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const seg of geo.cracks) {
      ctx.moveTo(seg[0].x * R, seg[0].y * R);
      for (let j = 1; j < seg.length; j++) ctx.lineTo(seg[j].x * R, seg[j].y * R);
    }
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = isOverload ? V.veinOverloadOuter : V.veinHoverOuter;
    ctx.lineWidth = isOverload ? 5.2 : 3.2;
    ctx.stroke();
    ctx.strokeStyle = isOverload ? V.veinOverloadCore : V.veinHoverCore;
    ctx.lineWidth = isOverload ? 2.1 : 1.3;
    ctx.stroke();
    ctx.restore();

    // 高對比深色粗外框
    ctx.beginPath();
    ctx.moveTo(verts[0].x * R, verts[0].y * R);
    for (let i = 1; i < n; i++) ctx.lineTo(verts[i].x * R, verts[i].y * R);
    ctx.closePath();
    ctx.strokeStyle = V.rockOutline;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // 過載／齊射時從裂縫滲出的少量細銳確定性電弧折線
    if (isOverload && geo.cracks.length) {
      const cIdx = Math.floor(T * 18) % geo.cracks.length;
      const tip = geo.cracks[cIdx][geo.cracks[cIdx].length - 1];
      ctx.strokeStyle = '#fff6d1'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tip.x * R, tip.y * R);
      ctx.lineTo(tip.x * R * 1.28 + Math.sin(T * 90) * 4, tip.y * R * 1.28 - 4);
      ctx.lineTo(tip.x * R * 1.48, tip.y * R * 1.48 + 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTaperedAirflowRibbon(ctx, p, trail, isOverload) {
    const pts = trail.concat({ x: p.x, y: p.y });
    const m = pts.length;
    if (m < 2) return;
    const left = [], right = [];
    const maxW = p.size * (isOverload ? 0.42 : 0.30);
    for (let i = 0; i < m; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(m - 1, i + 1)];
      const dx = next.x - prev.x, dy = next.y - prev.y, L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L;
      const w = (i / (m - 1)) * maxW;
      left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
      right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < m; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = m - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fillStyle = isOverload ? 'rgba(255,190,95,0.42)' : 'rgba(130,235,255,0.34)';
    ctx.fill();
    // 邊緣高速螺旋風壓細線
    ctx.strokeStyle = isOverload ? 'rgba(255,248,220,0.82)' : 'rgba(220,250,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < m; i++) {
      const k = i / (m - 1), side = Math.sin(i * 1.45) * 0.85;
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(m - 1, i + 1)];
      const dx = next.x - prev.x, dy = next.y - prev.y, L = Math.hypot(dx, dy) || 1;
      const wx = pts[i].x + (-dy / L) * maxW * k * side;
      const wy = pts[i].y + (dx / L) * maxW * k * side;
      if (i === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawDirectSpeedTail(ctx, p, trail, isOverload) {
    const tail = trail[0];
    const dx = p.x - tail.x, dy = p.y - tail.y, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L, hw = p.size * (isOverload ? 0.42 : 0.26);
    ctx.save();
    ctx.fillStyle = isOverload ? 'rgba(255,220,130,0.48)' : 'rgba(255,242,205,0.32)';
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x + nx * hw, p.y + ny * hw);
    ctx.lineTo(p.x - nx * hw, p.y - ny * hw);
    ctx.closePath();
    ctx.fill();
    // 2 條平行破風細線
    ctx.strokeStyle = isOverload ? '#ffffff' : 'rgba(255,248,225,0.72)';
    ctx.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(tail.x + nx * hw * 0.72 * s, tail.y + ny * hw * 0.72 * s);
      ctx.lineTo(p.x + nx * hw * 1.15 * s, p.y + ny * hw * 1.15 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawMachCone(ctx, p, ang, isOverload) {
    const R = p.size * 0.65;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    ctx.fillStyle = isOverload ? 'rgba(255,245,210,0.28)' : 'rgba(210,248,255,0.24)';
    ctx.strokeStyle = isOverload ? '#fff7d6' : 'rgba(220,252,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(R * 1.35, 0);
    ctx.lineTo(-R * 0.55, -R * 1.05);
    ctx.quadraticCurveTo(R * 0.1, 0, -R * 0.55, R * 1.05);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-R * 0.55, -R * 1.05);
    ctx.lineTo(R * 1.35, 0);
    ctx.lineTo(-R * 0.55, R * 1.05);
    ctx.stroke();
    ctx.restore();
  }

  drawAnimeCrossFlash(ctx, x, y, R, timer, maxSec, tiltRad) {
    const V = EARTH_VFX_CONFIG;
    const elapsed = clamp(maxSec - timer, 0, maxSec);
    const peak = Math.min(V.crossFlashPeakSec, maxSec * 0.4);
    let lenK, thinK;
    if (elapsed <= peak) {
      lenK = easeOut(elapsed / Math.max(0.001, peak));
      thinK = lenK;
    } else {
      lenK = 1.0; // 後 0.10s 保持橫軸長度，急速收細消失
      thinK = Math.max(0, 1 - (elapsed - peak) / Math.max(0.001, maxSec - peak));
    }
    const hLen = R * 2.8 * lenK;
    const vLen = hLen * 0.50;
    const hThick = Math.max(1.2, R * 0.28 * thinK);
    const vThick = Math.max(1.0, R * 0.22 * thinK);

    // 外圍快速向內收縮的細銳鎖定光環
    const ringK = clamp(elapsed / maxSec, 0, 1);
    const ringR = R * lerp(2.2, 0.72, easeOut(ringK));
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = (1 - ringK) * 0.9;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, ringR, 0, Math.PI * 2); ctx.stroke();

    // 非對稱菱形十字星芒（帶 12° 手繪微傾角）
    ctx.translate(x, y);
    ctx.rotate(tiltRad);
    ctx.globalAlpha = clamp(thinK * 1.15, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-hLen, 0); ctx.lineTo(0, -hThick); ctx.lineTo(hLen, 0); ctx.lineTo(0, hThick);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -vLen); ctx.lineTo(vThick, 0); ctx.lineTo(0, vLen); ctx.lineTo(-vThick, 0);
    ctx.closePath();
    ctx.fill();
    // 中心純白高光圓點
    ctx.beginPath(); ctx.arc(0, 0, Math.max(2, R * 0.24 * thinK), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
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
    if (f.blastedToSky) return;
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

    // 脫戰回血微光演出（淡淡翠綠／青白柔和呼吸光暈，不搶戲、0 震動）
    if (f.isRegenerating) {
      const pulse = 0.24 + 0.16 * Math.sin(T * 5.2);
      ctx.save();
      ctx.strokeStyle = `rgba(130,255,208,${pulse.toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - f.h * 0.52, 26, f.h * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 角色專屬蓄力光環與背影演出
    if (f.charging()) this.drawChargeAura(ctx, f, T);

    // 地葬操岩系（EARTH）L 防禦：隨身黑金岩盾（硬邊賽璐珞＋發光琥珀裂紋）
    if ((f.charId === 'earthking' || f.archetype === 'EARTH') && (f.state === 'block' || f.state === 'blockstun')) {
      const sx = f.x + f.facing * 26, sy = f.y - 48;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(f.facing, 1);
      ctx.fillStyle = '#2d251f';
      ctx.strokeStyle = '#09090d';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-6, -34); ctx.lineTo(12, -26); ctx.lineTo(16, 4);
      ctx.lineTo(10, 34); ctx.lineTo(-8, 30); ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 岩盾受光斜面與琥珀金裂紋
      ctx.fillStyle = '#5c4c3d';
      ctx.beginPath();
      ctx.moveTo(-5, -32); ctx.lineTo(11, -24); ctx.lineTo(8, -2); ctx.lineTo(-4, -8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = EARTH_VFX_CONFIG.veinHoverCore;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-2, -16); ctx.lineTo(9, -6); ctx.lineTo(4, 14); ctx.lineTo(10, 22);
      ctx.stroke();
      ctx.restore();
    }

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
      // 地葬操岩系：地表金光隆起＋向內收縮的細銳引力風環（萬石齊發蓄力）
      ctx.strokeStyle = f.ch.color; ctx.lineWidth = 3 + u * 4;
      ctx.globalAlpha = 0.5 + u * 0.45;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 38 + u * 115, 12 + u * 16, 0, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 2; k++) {
        const ph = (T * 2.4 + k * 0.5) % 1;
        const rad = lerp(96 + u * 36, 22, easeOut(ph));
        ctx.strokeStyle = ph > 0.7 ? '#ffffff' : EARTH_VFX_CONFIG.veinHoverCore;
        ctx.lineWidth = 1.6 + (1 - ph) * 1.4;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * (0.55 + u * 0.4);
        ctx.beginPath();
        ctx.arc(x, y, rad, ph * 4, ph * 4 + Math.PI * 1.35);
        ctx.stroke();
      }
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
    const g = this.g, fo = g.finalOverdriveT || 0;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, fo > 0.05 ? `rgba(${Math.round(lerp(0, 62, fo))},4,8,${lerp(0.48, 0.68, fo).toFixed(2)})` : 'rgba(0,0,0,.48)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // Dramatic Finish 天際閃光星點（敗者轟飛出天際化為十字星芒）
    if (g.dramaticStar && g.dramaticStar.t < g.dramaticStar.max && !g.od) {   // 有演出導演時星芒交給它，只留一顆
      const st = g.dramaticStar, k = st.t / st.max;
      const sx = W * st.sx, sy = H * st.sy;
      const pulse = k < 0.2 ? easeOut(k / 0.2) : Math.max(0, 1 - (k - 0.2) / 0.8);
      const len = Math.min(W, H) * 0.14 * pulse;
      const th = Math.max(1.5, len * 0.10);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(0.18 + k * 0.45);
      ctx.globalAlpha = clamp(pulse * 1.2, 0, 1);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-len, 0); ctx.lineTo(0, -th); ctx.lineTo(len, 0); ctx.lineTo(0, th);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -len * 0.72); ctx.lineTo(th, 0); ctx.lineTo(0, len * 0.72); ctx.lineTo(-th, 0);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, Math.max(3, th * 1.8), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (g.fx.flash > 0) {
      ctx.globalAlpha = Math.min(0.6, g.fx.flash);
      ctx.fillStyle = g.fx.flashCol;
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
      const tag = g.playMode === 'watch'
        ? (i === 0 ? 'AI-1' : 'AI-2')
        : g.playMode === 'practice'
          ? (i === 0 ? '1P' : '木樁')
          : g.playMode === 'vs_2p'
            ? (i === 0 ? '1P' : '2P')
            : (i === 0 ? '1P' : 'CPU');
      const arch = f.archetype || f.ch.archetype || '';
      ctx.fillText(arch ? `${tag} · ${arch}` : tag, i === 0 ? x + 64 * s : x + barW - 64 * s, top + 12 * s);

      // HP 條（含可回復白血區間與脫戰回血呼吸閃爍）
      const by = top + 20 * s;
      ctx.fillStyle = 'rgba(8,8,14,.76)';
      ctx.fillRect(x - 2, by - 2, barW + 4, barH + 4);
      const ghostR = clamp(f.hpGhost / maxHp, 0, 1), hpR = clamp(f.hp / maxHp, 0, 1);
      const recR = clamp((f.hp + (f.recoverableHp || 0)) / maxHp, hpR, 1);
      if (recR > hpR + 0.001) {
        const pulse = f.isRegenerating ? (0.52 + 0.28 * Math.sin(g.time * 8)) : 0.44;
        ctx.fillStyle = f.regenInterruptFlash > 0
          ? `rgba(255,255,255,${clamp(f.regenInterruptFlash * 3.5, 0.3, 0.9).toFixed(2)})`
          : `rgba(205,255,230,${pulse.toFixed(2)})`;
        if (i === 0) ctx.fillRect(x + barW * hpR, by, barW * (recR - hpR), barH);
        else ctx.fillRect(x + barW * (1 - recR), by, barW * (recR - hpR), barH);
      }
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
    this.drawComboHUD(ctx, W, H, s);
  }

  // 極簡高張力漫畫風 Combo HUD（count >= 2 淡入，2~4 純白 / 5~8 亮金 / 9+ 熾紅微光，0 額外畫面震動）
  drawComboHUD(ctx, W, H, s) {
    const g = this.g;
    const settleMax = (g.tune.combat.combo && g.tune.combat.combo.settleShowSec) || 1.2;
    for (let i = 0; i < 2; i++) {
      const f = g.fighters[i];
      const cs = f && f.comboState;
      if (!cs || cs.count < 2) continue;
      if (!cs.active && cs.settleT <= 0) continue;
      const alpha = cs.active ? 1 : clamp(cs.settleT / Math.min(0.45, settleMax), 0, 1);
      const pop = cs.popT > 0 ? 1 + Math.sin((cs.popT / 0.20) * Math.PI) * 0.34 : 1;
      const x = i === 0 ? 36 * s : W - 36 * s;
      const y = 114 * s;
      const col = cs.count >= 9 ? '#ff3b30' : cs.count >= 5 ? '#ffd84d' : '#ffffff';

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.textBaseline = 'middle';

      // 大字體斜體彈性數字
      ctx.save();
      ctx.scale(pop, pop);
      ctx.font = `italic 900 ${46 * s}px ${FONT}`;
      ctx.lineWidth = 6 * s;
      ctx.strokeStyle = cs.count >= 9 ? '#4a0606' : '#09090d';
      const numStr = `${cs.count}`;
      ctx.strokeText(numStr, 0, 0);
      ctx.fillStyle = col;
      ctx.fillText(numStr, 0, 0);
      ctx.font = `italic 900 ${15 * s}px ${FONT}`;
      const hitOff = (i === 0 ? 1 : -1) * (cs.count >= 10 ? 58 : 34) * s;
      ctx.strokeText('HITS', hitOff, 10 * s);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('HITS', hitOff, 10 * s);

      // 若連段以蒸發白血終結技收尾，結算淡出時呈現俐落斜切閃光
      if (!cs.active && cs.hasFinisher && cs.settleT > 0) {
        const sl = clamp(1 - cs.settleT / settleMax, 0, 1);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * s;
        ctx.globalAlpha = alpha * Math.sin(sl * Math.PI);
        const dir = i === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(-10 * s * dir, 18 * s);
        ctx.lineTo(74 * s * dir, -20 * s);
        ctx.stroke();
      }
      ctx.restore();

      // 單行精簡特技標籤（同時間只顯示最新 1 條）
      let rowY = 30 * s;
      if (cs.lastTag) {
        ctx.font = `italic 900 ${13 * s}px ${FONT}`;
        ctx.lineWidth = 3.5 * s; ctx.strokeStyle = '#09090d';
        const tagText = `${cs.lastTag}!`;
        ctx.strokeText(tagText, 0, rowY);
        ctx.fillStyle = '#5ee7ff';
        ctx.fillText(tagText, 0, rowY);
        rowY += 17 * s;
      }

      // 累計總傷害與最高撞擊速
      ctx.font = `700 ${11 * s}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,.82)';
      const stats = cs.maxSpeed > 0
        ? `${Math.round(cs.dmg)} DMG · ${Math.round(cs.maxSpeed)} px/s`
        : `${Math.round(cs.dmg)} DMG`;
      ctx.fillText(stats, 0, rowY);
      ctx.restore();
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
