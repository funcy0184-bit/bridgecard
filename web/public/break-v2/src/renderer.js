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

// V4.4 J1 / J2 / J3 三段普攻純視覺骨架與 Smear 殘影集中參數（100% 純視覺層，零速度線、零震動）
const J_COMBO_ANIM_CONFIG = {
  // 三拍節奏時間占比：壓縮蓄勢 → Out-Expo 瞬間爆發過衝 → 彈性慣性收招
  anticipationEnd: 0.14,
  burstEnd: 0.36,
  overshootAmp: 0.12,
  // Hit-Cancel 姿態平滑過渡緩衝秒數（0.03 ~ 0.04s，防止關節瞬移抽搐）
  blendSec: 0.035,
  // Hitstop 卡肉期間打擊端與輪廓微震幅（px）
  hitstopJitterPx: 1.5,
  // 三大流派 Smear 外緣主題色（核心維持純白）
  archetypeColors: {
    SUMMONER:   { edge: '#c66bff', mid: '#7d38ff', core: '#ffffff' },
    OVERCHARGE: { edge: '#ff4e24', mid: '#ff9234', core: '#ffffff' },
    EARTH:      { edge: '#f4b938', mid: '#4be8d8', core: '#ffffff' },
    PRISM:      { edge: '#2dd4bf', mid: '#a78bfa', core: '#ffffff' },
    ANCHOR:     { edge: '#f97316', mid: '#fed7aa', core: '#ffffff' },
    NITRO:      { edge: '#f59e0b', mid: '#fef08a', core: '#ffffff' },
    WORMHOLE:   { edge: '#38bdf8', mid: '#fb923c', core: '#ffffff' },
    POLARITY:   { edge: '#ef4444', mid: '#60a5fa', core: '#ffffff' },
    COLOSSUS:   { edge: '#d97706', mid: '#fbbf24', core: '#ffffff' },
    STASIS:     { edge: '#eab308', mid: '#22d3ee', core: '#ffffff' },
  },
  // J1 極速刺拳（Snap Jab）
  j1: {
    pelvisShiftX: 7,
    pelvisDropY: 3,
    shoulderScale: 0.85,          // 胸腔微側轉（肩寬縮 15%）
    armStretch: 1.18,             // 爆發幀打擊手臂拉伸 1.18 倍
    smearStart: 0.16,
    smearEnd: 0.32,
    smearWidth: 11,
    smearLen: 64,
  },
  // J2 轉身擺拳（Pivoting Cross-Hook）
  j2: {
    pelvisShiftX: 16,
    pelvisDropY: 9,
    torsoLeanDeg: 24,
    armStretch: 1.14,
    smearStart: 0.18,
    smearEnd: 0.38,
    smearThickness: 22,
    smearRadius: 56,
    centrifugalWhipPx: 18,        // 轉腰離心力對圍巾／衣擺的視覺橫甩量
  },
  // J3 終結推踢（Thrust Push-Kick）
  j3: {
    pelvisShiftX: 10,
    pelvisDropY: 5,
    leanBackDeg: -38,             // 上半身向後仰倒 35°~45° 反作用力配重
    legStretch: 1.28,             // 小腿與鞋底透視拉長至 1.28 倍
    footScale: 1.42,              // 腳掌透視放大倍率
    smearStart: 0.20,
    smearEnd: 0.40,
    airPopStart: 0.22,
    airPopDur: 0.10,              // 頂點 0.10s 緊湊局部空氣壓縮環
    airPopMaxRadiusRatio: 0.38,   // 嚴格 <= 0.4 倍角色身高
  },
};

// V4.4 · false/0 = missing. Progress may be a scalar or a map keyed like limbs.
// Mirroring preserves limb identity. Swap the mapping here for a reversed rig.
const LIMB_VFX_CONFIG = {
  nearIsRight: true,
  smokeDensity: 1,
  smoke: '#fff9ea',
  vaporShade: '#cec8df',
  highlight: '#ffffff',
  ink: '#100e1c',
  sparks: '#ffae48',
  wireAlpha: 0.9,
  wireWidth: 2.2, // 線框粗細倍率（遊戲鏡頭較遠，1 會細到看不見）
  theme: {}, // Optional overrides by archetype. Defaults to the fighter's primary colour.
  wireEnd: 0.4,
  solidEnd: 0.85,
};
if (typeof window !== 'undefined') window.LIMB_VFX_CONFIG = LIMB_VFX_CONFIG;

const LimbArt = (() => {
  const C = LIMB_VFX_CONFIG;
  const bones = { n: ['shN', 'en', 'hn'], f: ['shF', 'ef', 'hf'] };
  function read(f) {
    if (!f.limbs) return null;
    function progress(name) {
      const flag = f.limbs[name];
      if (flag !== false && flag !== 0) return 1;
      const v = typeof f.regenProgress === 'number' ? f.regenProgress : f.regenProgress?.[name];
      return Number.isFinite(v) ? clamp(v, 0, 1) : 0;
    }
    const near = C.nearIsRight ? 'right' : 'left',
      far = C.nearIsRight ? 'left' : 'right';
    const p = {
      en: progress(near + 'Arm'),
      ef: progress(far + 'Arm'),
      kn: progress(near + 'Leg'),
      kf: progress(far + 'Leg'),
    };
    return Object.values(p).every((v) => v === 1) ? null : p;
  }
  const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const offset = (p, x, y) => ({ x: p.x + x, y: p.y + y });
  // Blend toward the next available stance during the last part of shell formation.
  // Only a limb crossing this short interval needs a second pose evaluation.
  function pose(f, J, p, id, t, time) {
    const start = C.solidEnd - 0.15;
    const changing = ['en', 'ef', 'kn', 'kf'].filter((key) => p[key] > start && p[key] < C.solidEnd);
    const restored = changing.length ? { ...J } : null;
    adapt(f, J, p, id, t, time);
    if (!restored) return;
    const next = { en: p.en, ef: p.ef, kn: p.kn, kf: p.kf };
    for (const key of changing) next[key] = 1;
    adapt(f, restored, next, id, t, time);
    const u = clamp((Math.min(...changing.map((key) => p[key])) - start) / 0.15, 0, 1);
    const blend = u * u * (3 - 2 * u);
    for (const name of Object.keys(J)) J[name] = mix(J[name], restored[name], blend);
    if (p.kick) p.scale = lerp(p.scale, next.scale ?? 1, blend);
  }
  function adapt(f, J, p, id, t, time) {
    const fc = f.facing;
    const armN = p.en < C.solidEnd,
      armF = p.ef < C.solidEnd;
    const legN = p.kn < C.solidEnd,
      legF = p.kf < C.solidEnd;
    const combo = ['jab1', 'jab2', 'jab3'].includes(id);
    const singleLeg = legN !== legF;
    const leg = legN ? 'f' : 'n';
    const peak = t < 0.14 ? 0 : t < 0.36 ? easeOut((t - 0.14) / 0.22) : 1 - easeOut((t - 0.36) / 0.64);
    const coil = Math.sin(Math.PI * clamp(t / 0.21, 0, 1));
    const transform = (point, angle, drop, lift) => {
      const x = point.x - J.hip.x,
        y = point.y - J.hip.y,
        c = Math.cos(angle),
        s = Math.sin(angle);
      return offset(J.hip, x * c - y * s, x * s + y * c + drop - lift);
    };
    function lean(angle, drop = 0, lift = 0) {
      for (const name of ['neck', 'head', 'shN', 'shF', 'en', 'hn', 'ef', 'hf'])
        J[name] = transform(J[name], angle * fc, drop, lift);
      J.hip = offset(J.hip, 0, drop - lift);
    }
    if (singleLeg && f.onGround && ['idle', 'run', 'dodge', 'dash', 'chase'].includes(f.state)) {
      const running = f.state !== 'idle',
        phase = time * (running ? 17 : 5);
      const hop = Math.max(0, Math.sin(phase)) * (running ? 12 : 1.8);
      const compression = Math.max(0, -Math.sin(phase));
      const drop = 7 + compression * (running ? 8 : 3);
      lean(0.29 + compression * 0.1, drop, hop);
      const foot = { x: J.hip.x - fc * (running ? Math.cos(phase) * 7 : 2), y: f.y - 3 - hop };
      const mid = mix(J.hip, foot, 0.5),
        length = Math.hypot(mid.x - foot.x, mid.y - foot.y);
      J['k' + leg] = offset(mid, fc * Math.sqrt(Math.max(0, 400 - length * length)), 0);
      J['f' + leg] = foot;
      for (const side of ['f', 'n'])
        if (p['k' + side] < C.solidEnd) {
          J['k' + side] = offset(J.hip, -fc * 12, 15);
          J['f' + side] = offset(J['k' + side], -fc * 16, 9);
        }
      p.scrape = ['dodge', 'dash', 'chase'].includes(f.state) || Math.abs(f.vx) > 415;
    }
    if (!combo) return;
    if (armN !== armF && id !== 'jab3') {
      const active = armN ? 'f' : 'n',
        source = id === 'jab1' ? 'n' : 'f';
      if (active !== source) {
        for (let i = 0; i < 3; i++) {
          const a = bones.n[i],
            b = bones.f[i];
          [J[a], J[b]] = [J[b], J[a]];
        }
      }
      lean(0.15 * peak - 0.08 * coil);
      for (const key of bones[active]) J[key] = offset(J[key], fc * 4 * peak, -peak);
      p.front = active;
    }
    if ((armN && armF) || (id === 'jab3' && singleLeg)) {
      if (legN && legF) return;
      const knee = id === 'jab1',
        spin = id === 'jab3';
      const weight = clamp(peak + coil * 0.72, 0, 1);
      const lift = (knee ? 12 : spin ? 6 : 3) * peak;
      lean((spin ? -0.49 : knee ? 0.18 : -0.28) * peak + 0.15 * coil, 6 * coil + 3 * peak, lift);
      const support = leg === 'n' ? 'f' : 'n';
      if (f.onGround) {
        J['k' + support] = offset(J.hip, fc * (5 + 8 * coil), 18);
        J['f' + support] = offset(J.hip, -fc * 6, f.y - J.hip.y - 4 - lift);
      }
      const sweep = spin ? 1.35 * Math.sin((t - 0.23) * 9) : 0;
      const thigh = knee ? -0.62 : spin ? 0.43 - sweep : -0.17;
      const shin = knee ? 2.04 : spin ? 0.32 - sweep : 0;
      const bone = (a, r) => ({ x: fc * Math.cos(a) * r, y: Math.sin(a) * r });
      const a = bone(thigh + coil * 0.6, 20),
        b = bone(shin + coil * 0.94, 20);
      const k = mix(J['k' + leg], offset(J.hip, a.x, a.y), weight);
      J['f' + leg] = mix(J['f' + leg], offset(k, b.x, b.y), weight);
      J['k' + leg] = k;
      p.kick = leg;
      p.scale = knee ? 1 : 1 + peak * 0.6;
    }
  }
  function line(ctx, a, b, w, c) {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  function steam(ctx, o, time, theme, hot) {
    const count = Math.min(16, Math.max(0, Math.round((hot ? 10 : 4) * C.smokeDensity)));
    for (let i = 0; i < count; i++) {
      const t = (time * 1.9 + i * 0.618) % 1,
        side = i % 2 ? 1 : -1;
      const size = Math.ceil((1 - t) * (hot ? 5 : 3));
      ctx.fillStyle = i % 3 === 0 ? C.vaporShade : C.smoke;
      ctx.fillRect(
        Math.round(o.x + side * t * (hot ? 16 : 7) + Math.sin(i + t * 6) * 2),
        Math.round(o.y - t * (hot ? 27 : 16)),
        size,
        size,
      );
    }
    for (let i = 0; i < 4; i++) {
      const t = (time * 2.6 + i / 4) % 1;
      ctx.fillStyle = i % 2 ? theme : C.highlight;
      ctx.fillRect(Math.round(o.x + (i % 2 ? 1 : -1) * t * 10), Math.round(o.y - 11 * t + i), 2, 2);
    }
  }
  function render(ctx, f, J, p, time) {
    const theme = C.theme[f.ch.archetype || f.archetype] || f.ch.color;
    ctx.save();
    ctx.lineCap = 'butt';
    try {
      for (const [index, key] of ['kf', 'ef', 'kn', 'en'].entries()) {
        const progress = p[key];
        if (progress >= 1) continue;
        const arm = key[0] === 'e',
          near = key[1] === 'n',
          sign = (near ? 1 : -1) * f.facing;
        const joint = arm ? J[near ? 'shN' : 'shF'] : J.hip;
        const root = offset(joint, sign * (arm ? 9 : 6), arm ? 2 : 7),
          mid = J[key],
          tip = J[(arm ? 'h' : 'f') + key[1]];
        const tick = time + index * 0.137;
        const fill = clamp((progress - C.wireEnd) / (C.solidEnd - C.wireEnd), 0, 1);
        const wire = clamp(progress / C.wireEnd, 0, 1);
        const path = (t) => (t < 0.5 ? mix(root, mid, t * 2) : mix(mid, tip, t * 2 - 1));
        const front = path(fill);
        if (fill < 1) {
          const left = offset(root, -5, sign * 2),
            right = offset(root, 5, -sign * 2);
          line(ctx, left, right, 6, C.ink);
          line(ctx, left, right, 3, theme);
          line(ctx, left, right, 1.4, C.highlight);
          if ((tick * 4) % 1 < 0.42) {
            const a = offset(root, sign * 6, -6),
              b = offset(root, sign * 4, -5),
              c = offset(root, sign * 10, -13);
            for (const [color, w] of [
              [theme, 2.6],
              [C.highlight, 1],
            ]) {
              line(ctx, root, a, w, color);
              line(ctx, a, b, w, color);
              line(ctx, b, c, w, color);
            }
          }
          steam(ctx, front, tick, theme, fill > 0);
          if (!wire) continue;
          ctx.globalAlpha = C.wireAlpha;
          for (const rail of [-1, 1, 0]) {
            let prev = null;
            for (let j = 0; j <= 20; j++) {
              const t = lerp(fill, wire, j / 20),
                point = path(t);
              const u = t < 0.5 ? root : mid,
                v = t < 0.5 ? mid : tip;
              const angle = Math.atan2(v.y - u.y, v.x - u.x);
              const distance = rail ? rail * 4 : Math.sin(t * 23 - tick * 15) * 5;
              const next = offset(point, -Math.sin(angle) * distance, Math.cos(angle) * distance);
              if (prev) line(ctx, prev, next, (rail ? 1.15 : 1.4) * C.wireWidth, rail ? theme : C.highlight);
              if (rail === 1 && j % 5 === 0) line(ctx, next, point, C.wireWidth, C.highlight);
              prev = next;
            }
          }
          ctx.globalAlpha = 1;
          if (fill > 0) line(ctx, offset(front, -3, 0), offset(front, 3, 0), 2, C.highlight);
        } else {
          const u = (progress - C.solidEnd) / (1 - C.solidEnd),
            radius = 6 + easeOut(u) * 19;
          ctx.globalAlpha = 1 - u;
          ctx.strokeStyle = theme;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(tip.x, tip.y, radius, radius * 0.64, -0.4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = C.highlight;
          for (let i = 0; i < 4; i++) {
            const angle = (i * Math.PI) / 2 - 0.28,
              r = (i % 2 ? 12 : 19) * (1 - u);
            ctx.beginPath();
            ctx.moveTo(tip.x + Math.sin(angle) * 2, tip.y - Math.cos(angle) * 2);
            ctx.lineTo(tip.x + Math.cos(angle) * r, tip.y + Math.sin(angle) * r);
            ctx.lineTo(tip.x - Math.sin(angle) * 2, tip.y + Math.cos(angle) * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }
      if (p.scrape)
        for (let i = 0; i < 9; i++) {
          const t = (time * 5 + i * 0.618) % 1;
          ctx.fillStyle = i % 3 ? C.sparks : C.highlight;
          ctx.fillRect(
            Math.round(f.x - Math.sign(f.vx || f.facing) * t * 36),
            Math.round(f.y - 2 - Math.sin(t * Math.PI) * (2 + (i % 5))),
            2,
            2,
          );
        }
    } finally {
      ctx.restore();
    }
  }
  return { read, pose, render, mix };
})();

// 網址加 ?motion=0 或設 OverdriveMotionVFX.MOTION_VFX_CONFIG.enabled = false 可關掉流派動態特效
function motionVfxOn() {
  const MV = typeof window !== 'undefined' ? window.OverdriveMotionVFX : null;
  if (!MV || (MV.MOTION_VFX_CONFIG && MV.MOTION_VFX_CONFIG.enabled === false)) return false;
  if (motionVfxOn.urlOff === undefined) {
    try { motionVfxOn.urlOff = typeof location !== 'undefined' && /[?&]motion=0\b/.test(location.search || ''); } catch (_) { motionVfxOn.urlOff = false; }
  }
  return !motionVfxOn.urlOff;
}
// 用像素風畫一塊東西；像素成品關掉或畫布讀不到像素時，同一份圖直接用平滑線條畫
function drawPixelFx(ctx, draw, size) {
  const MV = typeof window !== 'undefined' ? window.OverdriveMotionVFX : null;
  if (!MV?.pixelate || !motionVfxOn() || !MV.pixelate(ctx, draw, size)) draw(ctx);
}
const PIXEL_TEXT = { size: 1.6, combo: 2, banner: 3, ink: '#120a30' };   // 大字顆粒要細，中文筆畫才讀得出來

class Renderer {
  constructor(g) {
    this.g = g;
    this.cv = g.canvas;
    this.ctx = this.cv.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.framePoses = [];
    this._poseVisualCache = [null, null];
    this.layers = [
      { p: 0.08, py: 0.06, cv: this.makeSkyline(11, 2200, 480, '#23111c', [70, 150], [130, 360], '#ff9e68') },
      { p: 0.18, py: 0.14, cv: this.makeSkyline(29, 2400, 560, '#160b14', [90, 190], [180, 460], '#ffd28e') },
      { p: 0.34, py: 0.28, cv: this.makeSkyline(53, 2600, 600, '#0d070d', [110, 230], [210, 520], '#ff6338') },
    ];
    this.embers = Array.from({ length: 55 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(1.2, 2.8), v: rnd(0.015, 0.045), w: rnd(0, 6) }));
    // FINAL OVERDRIVE 遠景：大片燃燒灰燼（只在終局超載時畫）
    this.flakes = Array.from({ length: 28 }, () => ({
      x: Math.random(), y: Math.random(), s: rnd(4, 9), v: rnd(0.03, 0.07), w: rnd(0, 6), r: rnd(0, 6), spin: rnd(-2.4, 2.4), hot: Math.random() < 0.35,
    }));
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
    // 終局紅窗閃爍候選位：用獨立亂數挑，原本的 R() 序列（城市剪影長相）完全不變
    const RW = seeded(seed * 31 + 7), redWins = [];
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
          else if (redWins.length < 90 && RW() < 0.018) redWins.push(wx, wy, RW() * 6.283, 0.6 + RW() * 1.8);
        }
      }
      px += bW + R() * 55;
    }
    x.fillStyle = col; x.fillRect(0, h - 18, w, 18);
    cv.redWins = redWins;
    return cv;
  }

  draw(realDt) {
    const g = this.g, ctx = this.ctx, dpr = this.dpr, W = g.W, H = g.H;
    const v = g.cam.view(), s = v.scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    g.stage?.begin(realDt);
    this.drawSky(ctx, v, W, H, realDt);
    g.stage?.skyline(ctx, v, W, H);

    const wt = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - v.cx * s), dpr * (H / 2 - v.cy * s));
    wt();

    this.drawWorld(ctx, v);
    g.stage?.city(ctx, v);
    this.drawTerrainHazards(ctx, v);
    this.drawCracks(ctx);
    g.brawlVfx?.drawStains(ctx);
    this.drawPillars(ctx);
    this.drawDebris(ctx, v);
    g.stage?.world(ctx, v);
    this.drawDust(ctx, v, true);
    if (!g.fx.impact) g.impactVfx?.drawWorld(ctx, v);
    for (const f of g.fighters) this.drawShadow(ctx, f);
    this.drawFlight(ctx);
    this.drawBursts(ctx, false);
    this.drawShikigami(ctx);
    // 出招中的角色畫在最上層（1v1 跟原本一樣；2v2 依同樣規則排序）
    const order = g.fighters.length <= 2
      ? (g.fighters[0].state === 'attack' ? [1, 0] : [0, 1])
      : g.fighters.map((f, i) => i).sort((p, q) => (g.fighters[p].state === 'attack') - (g.fighters[q].state === 'attack'));
    for (const i of order) {
      const f = g.fighters[i];
      if (g.stage && (f.x < v.x0-360 || f.x > v.x1+360 || f.y < v.y0-360 || f.y > v.y1+450)) continue;
      const sc = f.colossusScale || 1;
      if (sc > 1.01) {
        ctx.save(); ctx.translate(f.x, f.y); ctx.scale(sc, sc); ctx.translate(-f.x, -f.y);
        this.drawFighterWithMotion(ctx, f, realDt);
        ctx.restore();
      } else {
        this.drawFighterWithMotion(ctx, f, realDt);
      }
    }
    g.limbFX?.render(ctx);   // 飛天斷肢＋濺射＋再生（純裝飾）
    g.brawlVfx?.drawBlood(ctx);
    for (const f of g.fighters) g.brawlVfx?.drawFighterStatus(ctx, f);
    this.drawProjectiles(ctx);
    if (g.prism) g.prism.draw(ctx);
    if (g.anchor) g.anchor.render(ctx);
    if (g.nitro) g.nitro.draw(ctx);
    if (g.wormhole) g.wormhole.draw(ctx);
    if (g.polarity) g.polarity.draw(ctx);
    if (g.colossus) g.colossus.draw(ctx);
    if (g.stasis) g.stasis.draw(ctx);
    this.drawDust(ctx, v, false);
    this.drawBursts(ctx, true);
    this.drawFXWorld(ctx);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawSpeedLines(ctx, v, W, H);
    if (g.fx.impact) this.drawImpactFrame(ctx, v, W, H, wt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.stage?.screen(ctx, W, H, v);
    g.impactVfx?.drawScreen(ctx, W, H);
    this.drawScreenOverlays(ctx, W, H);
    if (g.showHud) this.drawHUD(ctx, W, H);
    this.drawBanner(ctx, W, H);
    // 最後一層：演出導演疊層（終局氣象／逆轉閃光／KO 黑邊與星芒），螢幕座標
    if (g.od) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); g.od.renderOverlay(ctx, W, H); }
    g.stage?.end();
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
      this.drawOverdriveWindows(ctx, v, W, H, fo);
      this.drawOverdriveFlakes(ctx, v, W, H, dt, fo);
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

  // 終局遠景：遠方大樓偶爾閃爍的紅色窗戶（不是 UI、不動鏡頭）
  drawOverdriveWindows(ctx, v, W, H, fo) {
    const g = this.g, s = v.scale, ls = H / g.tune.camera.viewH, T = g.time || 0;
    ctx.save();
    for (let li = 0; li < 2; li++) {
      const L = this.layers[li], wins = L.cv.redWins;
      if (!wins || !wins.length) continue;
      const tw = L.cv.width * ls, th = L.cv.height * ls;
      const base = H / 2 + (g.world.groundY - v.cy) * s * L.py + H * 0.10 * (1 - L.py) + 18;
      let ox = -((v.cx * s * L.p) % tw);
      if (ox > 0) ox -= tw;
      const ww = Math.max(2, 5 * ls), wh = Math.max(2, 6 * ls);
      for (let x0 = ox; x0 < W; x0 += tw) {
        for (let i = 0; i < wins.length; i += 4) {
          // 每扇窗各自的閃爍節奏：大部分時間暗，偶爾亮一下再抖兩下
          const k = Math.sin(T * wins[i + 3] * 2.2 + wins[i + 2]) + 0.35 * Math.sin(T * 17 + wins[i + 2] * 3);
          if (k < 1.05 - 0.25 * fo) continue;
          const x = x0 + wins[i] * ls, y = base - th + wins[i + 1] * ls;
          if (x < -10 || x > W + 10) continue;
          ctx.fillStyle = `rgba(255,40,48,${(0.28 * fo).toFixed(2)})`;
          ctx.fillRect(x - ww * 0.6, y - wh * 0.5, ww * 2.2, wh * 2);
          ctx.fillStyle = k > 1.2 ? '#ff6a5a' : '#e0242c';
          ctx.globalAlpha = Math.min(1, 0.35 + 0.65 * fo);
          ctx.fillRect(x, y, ww, wh);
          ctx.globalAlpha = 1;
        }
      }
    }
    ctx.restore();
  }

  // 終局遠景：緩慢上飄、翻轉的大片燃燒灰燼（深色芯＋橘紅燒邊）
  drawOverdriveFlakes(ctx, v, W, H, dt, fo) {
    const g = this.g, s = v.scale, n = Math.round(this.flakes.length * Math.min(1, fo));
    ctx.save();
    for (let i = 0; i < n; i++) {
      const e = this.flakes[i];
      e.y -= e.v * dt; e.x += Math.sin(g.time * 0.5 + e.w) * 0.006 * dt; e.r += e.spin * dt;
      if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
      const x = ((e.x * W - v.cx * s * 0.12) % W + W) % W, y = e.y * H;
      const sz = e.s * (0.7 + 0.3 * Math.min(1, fo)), squash = 0.35 + 0.65 * Math.abs(Math.cos(e.r));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(x * this.dpr, y * this.dpr); ctx.scale(this.dpr, this.dpr);
      ctx.rotate(e.r * 0.5);
      ctx.fillStyle = e.hot ? '#ff8a3a' : '#c8322c';
      ctx.fillRect(-sz * 0.6, -sz * 0.6 * squash, sz * 1.2, sz * 1.2 * squash);
      ctx.fillStyle = '#2a0d12';
      ctx.fillRect(-sz * 0.35, -sz * 0.35 * squash, sz * 0.7, sz * 0.7 * squash);
    }
    ctx.restore();
  }

  // 拆樓改寫地形：45° 傾倒大樓斜坡 ＋ 柏油路裂開露出的地底高壓電纜彈跳床
  drawTerrainHazards(ctx, v) {
    const w = this.g.world, T = this.g.time;
    if (!w) return;
    // 1. 45° 傾倒大樓斜坡
    if (w.ramps && w.ramps.length) {
      for (const r of w.ramps) {
        const fade = clamp(r.life / 2.0, 0, 1);
        const k = easeOut(clamp(r.tilt, 0, 1));
        const curTopY = lerp(r.baseY - 12, r.topY, k);
        const thick = 26;
        ctx.save();
        ctx.globalAlpha = fade * 0.94;
        // 主斜坡混凝土板（硬邊賽璐珞）
        ctx.fillStyle = r.col || '#4a5568';
        ctx.strokeStyle = '#09090d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(r.x0, r.baseY);
        ctx.lineTo(r.x1, curTopY);
        ctx.lineTo(r.x1, curTopY + thick);
        ctx.lineTo(r.x0, r.baseY + 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 斜坡頂面亮邊（清晰提示可衝刺起飛／彈射）
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(r.x0, r.baseY - 1);
        ctx.lineTo(r.x1, curTopY - 1);
        ctx.stroke();
        // 3 個朝斜坡頂端的方向箭頭提示
        if (k >= 0.7) {
          ctx.strokeStyle = 'rgba(255,224,130,0.75)';
          ctx.lineWidth = 2.2;
          for (let j = 0; j < 3; j++) {
            const u = ((j * 0.33 + T * 0.45) % 0.82) + 0.10;
            const ax = lerp(r.x0, r.x1, u);
            const ay = lerp(r.baseY, curTopY, u) - 7;
            ctx.beginPath();
            ctx.moveTo(ax - r.dir * 6, ay + 5);
            ctx.lineTo(ax + r.dir * 5, ay - 4);
            ctx.lineTo(ax - r.dir * 1, ay - 9);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
    // 2. 地底高壓電纜彈跳床
    if (w.cablePits && w.cablePits.length) {
      for (const pit of w.cablePits) {
        const fade = clamp(pit.life / 2.0, 0, 1);
        const hw = pit.w * 0.5;
        ctx.save();
        ctx.globalAlpha = fade;
        // 焦黑裂開柏油坑口
        ctx.fillStyle = '#0b0c12';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(pit.x - hw, pit.y);
        ctx.lineTo(pit.x - hw + 10, pit.y + 12);
        ctx.lineTo(pit.x + hw - 10, pit.y + 12);
        ctx.lineTo(pit.x + hw, pit.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 滋滋作響的青黃色高壓電弧
        const seed = Math.floor(T * 18);
        for (let a = 0; a < 2; a++) {
          ctx.strokeStyle = a === 0 ? '#38bdf8' : '#fef08a';
          ctx.lineWidth = a === 0 ? 2.8 : 1.5;
          ctx.beginPath();
          ctx.moveTo(pit.x - hw * 0.72, pit.y + 4);
          for (let s = 1; s <= 4; s++) {
            const px = lerp(pit.x - hw * 0.72, pit.x + hw * 0.72, s / 5);
            const jy = -4 - ((hash(seed * 13 + s * 7 + a * 31) * 18) | 0);
            ctx.lineTo(px, pit.y + jy);
          }
          ctx.lineTo(pit.x + hw * 0.72, pit.y + 4);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  drawWorld(ctx, v) {
    const w = this.g.world, cs = w.cell;
    const c0 = clamp(Math.floor(v.x0 / cs) - 1, 0, w.cols - 1);
    const c1 = clamp(Math.ceil(v.x1 / cs) + 1, 0, w.cols - 1);
    const r0 = clamp(Math.floor(v.y0 / cs) - 1, 0, w.rows - 1);
    const r1 = clamp(Math.ceil(v.y1 / cs) + 1, 0, w.rows - 1);

    const T = this.g.time;
    const paint = (ctx, c0, c1, r0, r1) => {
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
    };
    if (this.g.stage) this.g.stage.terrainLayer(ctx, w, c0, c1, r0, r1, paint);
    else paint(ctx, c0, c1, r0, r1);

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
      const isControlled = !!(s.owner && s.owner.puppetTarget === s);
      // 傀儡靈線：遙控式神時，在百鬼之王掌心與該式神之間畫出紫金靈線＋「操控中」鎖定光環
      if (isControlled) {
        const ox = s.owner.x + s.owner.facing * 14, oy = s.owner.y - 46;
        const mx = (ox + s.x) * 0.5, my = Math.min(oy, s.y) - 36 + Math.sin(T * 10) * 6;
        ctx.save();
        ctx.strokeStyle = '#ffd84d';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.quadraticCurveTo(mx, my, s.x, s.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#c66bff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.quadraticCurveTo(mx, my + 8, s.x, s.y); ctx.stroke();
        // 式神頭頂操控菱形光環與標籤
        ctx.strokeStyle = '#ffd84d';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - r - 18); ctx.lineTo(s.x + 12, s.y - r - 8);
        ctx.lineTo(s.x, s.y - r + 2); ctx.lineTo(s.x - 12, s.y - r - 8);
        ctx.closePath(); ctx.stroke();
        ctx.font = `900 11px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#09090d';
        ctx.fillText('操控中', s.x + 1, s.y - r - 23);
        ctx.fillStyle = '#ffd84d';
        ctx.fillText('操控中', s.x, s.y - r - 24);
        ctx.restore();
      }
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

  // All marks are in local coordinates. The long axis follows the impulse.
  // Keep broad shapes behind the fighters and put only the contact glint in front.
  blade(ctx, x, y, angle, length, width, color, bend = 0) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(length * 0.29, bend - width, length, 0);
    ctx.quadraticCurveTo(length * 0.23, bend + width, 0, 0);
    ctx.fill(); ctx.restore();
  }

  drawBursts(ctx, front) {
    for (const b of this.g.fx.bursts) {
      if (this.g.impactVfx?.config.enabled && b.kind !== 'focus') continue;
      const age = clamp(1 - b.life / b.max, 0, 1);
      const t = b.kind === 'peak' ? age * age : age, e = easeOut(t);
      const s = b.size, rand = i => hash(b.seed + i);
      const peak = b.kind === 'peak', clash = b.kind === 'clash';
      const contact = peak || clash || b.kind === 'hit' || b.kind === 'parry';
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ang);
      ctx.globalAlpha = Math.min(1, (1 - t) * 1.65);
      if (front) {
        if (contact || b.kind === 'focus') {
          const r = Math.min(36, s * 0.43) * (1 - t);
          for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + (clash ? 0.1 : -0.42 + rand(1) * 0.4);
            this.blade(ctx, 0, 0, a, r * (i % 2 ? 1.1 : 0.7), r * 0.25, '#fffdeb');
          }
        }
      } else if (b.kind === 'wind') {
        // A hollow cone. Its two torn edges leave the fist and the target visible.
        for (const side of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            const x = s * (0.24 * e + i * 0.04), y = side * (10 + i * 4 + 18 * e);
            this.blade(ctx, x, y, side * (0.12 + i * 0.093), s * (0.48 + e * 0.6 - i * 0.09),
              (i ? 5 : 13) * (1 - t), i % 2 ? b.col : '#fff8df', side * (20 + 12 * e));
          }
        }
      } else if (b.kind === 'break') {
        for (let i = 0; i < 17; i++) {
          const a = (rand(i) - 0.5) * 2.65, d = s * (0.12 + e * (0.3 + rand(i + 21)));
          this.blade(ctx, Math.cos(a) * d, Math.sin(a) * d, a,
            s * (0.12 + rand(i + 40) * 0.4) * (1 - t), 2 + rand(i + 63) * 8, i % 3 ? b.col : '#fff8df');
        }
      } else if (contact) {
        const n = peak ? 23 : clash ? 16 : 10;
        for (let i = 0; i < n; i++) {
          const a = clash ? (i % 2 ? 1 : -1) * (1.57 + rand(i) - 0.5)
            : i % 4 ? (rand(i) - 0.5) * 2.5 : rand(i) * Math.PI * 2;
          const d = s * e * (0.12 + 0.42 * rand(i + 22));
          const len = s * (0.55 + 0.58 * e) * (0.3 + rand(i + 55) * 0.9) * (1 - t * 0.62);
          const w = s * (0.045 + 0.14 * rand(i + 82)) * (1 - t);
          const x = d * Math.cos(a), y = d * Math.sin(a);
          const ink = clash && Math.cos(a) > 0 ? b.accent : b.col;
          this.blade(ctx, x, y, a, len, w + 4, '#120c1c');
          this.blade(ctx, x, y, a, len * 0.96, w, ink);
          this.blade(ctx, x, y, a, len * 0.72, w * 0.44, '#fff9df');
        }
        if (peak) this.drawFracture(ctx, b, e);
        if (clash || b.kind === 'parry') {
          for (const side of [-1, 1]) {
            this.blade(ctx, 0, 0, side * Math.PI / 2 + 0.16, s * (1.15 + e), 10 * (1 - t), '#eaffff');
          }
        }
      }
      ctx.restore();
    }
  }

  drawFracture(ctx, b, e) {
    // The same broken contours survive the cut from monochrome to colour.
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate((i - 2.5) * 0.81 + hash(b.seed + i) * 0.35);
      const r = b.size * (0.92 + e * 0.8) * (0.65 + hash(b.seed + i + 7) * 0.6);
      const sign = i % 2 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(r * 0.46, r * 0.11 * sign);
      ctx.lineTo(r * 0.38, -r * 0.025 * sign); ctx.lineTo(r, r * 0.09 * sign);
      ctx.lineTo(r * 0.49, r * 0.02 * sign); ctx.lineTo(r * 0.6, r * 0.17 * sign);
      ctx.closePath(); ctx.strokeStyle = '#100916'; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = b.col; ctx.fill();
      ctx.restore();
    }
  }

  drawFlight(ctx) {
    for (const path of this.g.fx.wakes) {
      for (let i = 1; i < path.length; i++) {
        const p = path[i], q = path[i - 1];
        if (p.cut) continue;
        const fade = 1 - p.age / 0.16;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
        const len = Math.hypot(q.x - p.x, q.y - p.y) + 1;
        ctx.globalAlpha = fade * (0.35 + p.power * 0.55);
        ctx.fillStyle = p.col;
        const w = (3 + 16 * p.power) * fade;
        ctx.fillRect(0, -w, len, w * 2);
        ctx.fillStyle = '#fff9e8'; ctx.fillRect(0, -w * 0.35, len, w * 0.7);
        if (p.power > 0.3) {
          for (const side of [-1, 1]) {
            ctx.fillRect(0, side * (23 + (1 - fade) * 18), len, 1.4 + p.power);
            if (i === path.length - 1 && p.power > 0.55) {
              this.blade(ctx, -26, side * 13, side * 0.49, 112 * p.power, 10, '#fffcef', side * 16);
            }
          }
        }
        ctx.restore();
      }
    }
  }

  drawDustPuff(ctx, p, t, cap) {
    // Chips lead the dust. Three overlapping lobes share one outline per tone.
    const u = clamp((t - 0.08) / 0.92, 0, 1);
    if (!u) return;
    const r = lerp(p.size, p.s2, easeOut(u)) * (1 - 0.32 * u);
    ctx.translate(p.x, p.y); ctx.scale(r, r * 0.83);
    ctx.rotate(Math.sin(p.rot) * 0.48);
    ctx.globalAlpha = Math.min(0.72, cap * 1.65) * p.alpha * Math.min(1, u * 8) * (1 - u);
    ctx.fillStyle = '#352e3b';
    ctx.beginPath();
    ctx.moveTo(-1, 0.23);
    ctx.quadraticCurveTo(-1.14, -0.35, -0.53, -0.46);
    ctx.bezierCurveTo(-0.35, -1.13, 0.4, -1.02, 0.55, -0.45);
    ctx.bezierCurveTo(1.23, -0.39, 1, 0.55, 0.52, 0.57);
    ctx.quadraticCurveTo(-0.22, 0.96, -1, 0.23); ctx.fill();
    ctx.fillStyle = p.col; ctx.beginPath(); ctx.moveTo(-0.97, 0.04);
    ctx.quadraticCurveTo(-0.92, -0.46, -0.48, -0.39);
    ctx.bezierCurveTo(-0.19, -1.15, 0.48, -0.81, 0.49, -0.31);
    ctx.quadraticCurveTo(0.89, -0.33, 0.88, 0.08);
    ctx.lineTo(0.33, -0.07); ctx.lineTo(0.07, 0.17); ctx.lineTo(-0.35, -0.1); ctx.fill();
    this.blade(ctx, -0.47, -0.45, -0.48, 0.61, 0.093, '#efc69d', -0.13);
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
    // Keep legacy movement dust and debris inexpensive. Simulation and RNG stay untouched.
    if (this.g.impactVfx?.config.enabled) {
      ctx.save();
      let left = behind ? 80 : 48;
      const list = this.g.particles.list;
      for (let i = list.length - 1; i >= 0 && left; i--) {
        const p = list[i], dust = p.kind === PK.DUST || p.kind === PK.SMOKE;
        if (behind !== dust || p.kind === PK.GLOW || p.x < v.x0-12 || p.x > v.x1+12) continue;
        const size = p.life > p.max * 0.45 && dust ? 6 : 3;
        ctx.fillStyle = dust ? '#88617a' : (/^#([a-f0-9]{3}|[a-f0-9]{6})$/i.test(p.col) ? p.col : '#ffe3aa');
        ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size);
        left--;
      }
      ctx.restore();
      return;
    }
    const cap = this.g.tune.fx.dustAlphaCap;
    for (const p of this.g.particles.list) {
      const isDust = p.kind === PK.DUST || p.kind === PK.SMOKE;
      if (behind !== isDust) continue;
      if (p.x < v.x0 - 60 || p.x > v.x1 + 60) continue;
      const k = 1 - p.life / p.max;
      const sz = lerp(p.size, p.s2, k);
      ctx.save();
      if (isDust) {
        this.drawDustPuff(ctx, p, k, cap);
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

  // GPT 流派動態特效（archetypeMotionVFX.js）：後層 → 角色本體 → 前層。
  // 將流派姿態套用到繪製用關節副本。
  drawFighterWithMotion(ctx, f, realDt = 1 / 60) {
    const MV = typeof window !== 'undefined' ? window.OverdriveMotionVFX : null;
    if (!MV || !motionVfxOn() || f.blastedToSky) { this.drawFighterFull(ctx, f, realDt); return; }
    let body = false;
    const drawBody = (_, pose) => { body = true; this.drawFighterFull(ctx, f, realDt, pose); };
    try {
      MV.renderArchetypeVFX(ctx, this.motionPlayer(f), this.motionState(f), realDt, drawBody);
    } catch (e) {
      if (!body) this.drawFighterFull(ctx, f, realDt);
    }
  }

  // 給動態特效看的角色快照（同一個角色每幀沿用同一個物件，模組靠它記殘影與時鐘）
  motionPlayer(f) {
    if (!this._motionPlayers) this._motionPlayers = new WeakMap();
    let p = this._motionPlayers.get(f);
    if (!p) { p = {}; this._motionPlayers.set(f, p); }
    p.x = f.x; p.y = f.y; p.vx = f.vx; p.vy = f.vy;
    p.facing = f.facing || 1;
    p.grounded = !!f.onGround;
    p.comboStep = (f.comboStep || 0) + 1;
    p.limbs = f.limbs || null;
    p.hitstopTimer = this.g.hitstopT || 0;
    return p;
  }

  // 招式狀態：技能升級模組有變招就用它的；沒有就從角色本身的狀態推（普攻、蓄力、衝刺）
  motionState(f) {
    const U = typeof window !== 'undefined' ? window.OverdriveSkillUpgrades : null;
    const arch = f.archetype || (f.ch && f.ch.archetype) || '';
    let s = null;
    try { s = U && U.getArchetypeVisualState ? U.getArchetypeVisualState(f) : null; } catch (_) { s = null; }
    if (!s) s = { archetype: arch, skillPhase: 'idle', skillVariant: '', skillProgress: 0, chargeRatio: 0, isOverdriveFlow: false, orbitCount: 0, accentIntensity: 0.6 };
    if (s.skillPhase !== 'idle') {
      const variants = {
        sat_spike_wave: 'stomp', imp_night_parade: 'summon', prism_overload_beam: 'shatter',
        titan_aftershock: 'stomp', rift_quake: 'collapse', polarity_debris_chase: 'attract',
        stasis_volley: 'freeze', chain_pendulum: 'swing', whip_spin_release: 'slam',
        // Batch 2（崩壞者／百鬼／地葬）動作特效對接
        breaker_wall_rebound_smash: 'slam', breaker_meteor_aftershock: 'stomp', breaker_thermal_follow: 'dash',
        summoner_imp_swap: 'summon', summoner_pincer_blitz: 'summon', summoner_giant_guard_counter: 'slam',
        earth_rock_sandwich: 'stomp', earth_stone_surf: 'dash', earth_pillar_catapult: 'stomp',
        // Batch 3（鏡界／推進／極性／泰坦／凝滯）動作特效對接
        prism_mirror_flick: 'shatter', prism_twin_beam: 'shatter',
        nitro_zigzag_kick: 'dash', nitro_chain_ignition: 'collapse',
        polarity_rail_drop: 'slam', polarity_maglev_dash: 'attract',
        colossus_titan_clap: 'stomp', colossus_siege_shoulder: 'dash',
        stasis_phase_blink: 'freeze', stasis_trap_snap: 'freeze',
      };
      return { ...s, skillVariant: variants[s.skillVariant] || s.skillVariant,
        chargeRatio: Math.max(s.chargeRatio || 0, f.chargeU || 0) };
    }
    const out = Object.assign({}, s);
    if (f.state === 'chargeAttack' || f.state === 'chargeSkill') {
      out.skillPhase = 'startup';
      out.skillProgress = clamp(f.chargeU || 0, 0, 1);
      out.chargeRatio = Math.max(out.chargeRatio || 0, out.skillProgress);
      out.skillVariant = 'charge';
    } else if (f.state === 'attack' && f.move && f.move.d) {
      if (/^jab[123]$/.test(f.move.d.id)) return out;
      const m = f.move, d = m.d, st = d.st || 0.05, ac = d.ac || 0.06, rc = d.rc || 0.12;
      if (m.t < st) { out.skillPhase = 'startup'; out.skillProgress = clamp(m.t / st, 0, 1); }
      else if (m.t < st + ac) { out.skillPhase = s.isOverdriveFlow ? 'overdrive_burst' : 'active'; out.skillProgress = clamp((m.t - st) / ac, 0, 1); }
      else { out.skillPhase = 'recovery'; out.skillProgress = clamp((m.t - st - ac) / rc, 0, 1); }
      out.skillVariant = d.rise || /up/i.test(d.id || '') ? 'uppercut' : (d.id || '');
      if (d.charge) out.chargeRatio = Math.max(out.chargeRatio || 0, m.chargeU || 0);
    } else if (f.state === 'dodge') {
      out.skillPhase = 'dash';
    }
    return out;
  }

  drawFighterFull(ctx, f, realDt = 1 / 60, motionPose = null) {
    if (f.blastedToSky) return;
    const g = this.g, T = g.time;
    const vis = this.computeJComboVisualPose(f, realDt);
    g.stage?.pose(f, vis, motionPose);
    this.framePoses[f.idx] = vis;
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
          const limb = [null,'kf','kf','kn','kn',null,null,null,'ef','ef','en','en'][j];
          if (vis.limbs && vis.limbs[limb] < LIMB_VFX_CONFIG.solidEnd) continue;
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

    // 防禦聚氣查克拉光環（按住 L 防禦且氣力未滿時顯示上升氣場，清晰提示雙方「正在回氣」）
    const CK = getFighterConfig(f, g).combat && getFighterConfig(f, g).combat.chakra;
    if (CK && f.state === 'block' && (f.chakra ?? 0) < (CK.max || 100) - 0.5) {
      const pulse = 0.32 + 0.22 * Math.sin(T * 13);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = f.ch.color2 || '#7ff3ff';
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 3;
      const lift = ((T * 38) % 44);
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - 12 - lift, 28 - lift * 0.15, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 隱藏過熱氣場（Overheat，零 UI 條）：連段／彈射熱度 >= 0.45 時周身燃起熾熱細炎弧，蓄力加速 +35%
    const odH = (g.odHeat && g.odHeat[f.idx]) || 0;
    if (odH >= 0.45 && !f.ko) {
      const k = clamp((odH - 0.45) / 0.55, 0, 1);
      const flick = 0.24 + k * 0.34 + 0.12 * Math.sin(T * 18 + f.idx * 2);
      ctx.save();
      ctx.strokeStyle = k > 0.65 ? '#ff5518' : f.ch.color2;
      ctx.globalAlpha = flick;
      ctx.lineWidth = 2.2 + k * 2.2;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - 46, 24 + k * 10, 44 + k * 10, 0, -Math.PI * 0.85, Math.PI * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // OVERCHARGE 熱機慣性（Thermal Momentum）：熾紅光暈（零 UI 條）
    if (f.thermalT > 0) {
      const pulse = 0.35 + 0.22 * Math.sin(T * 14);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,72,36,${pulse.toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - f.h * 0.5, 30, f.h * 0.58, 0, 0, Math.PI * 2);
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

    // Hitstop 高頻微幅抖動＋擠壓拉伸（J1/J2/J3 攻擊者採俐落 1.5px 受力微震，受擊者維持既有回饋）
    let jx = 0, jy = 0;
    if (g.hitstopT > 0) {
      const amp = vis.isJCombo
        ? J_COMBO_ANIM_CONFIG.hitstopJitterPx
        : (g.hitstopTarget === f.idx ? 5.5 : 2.5);
      jx = Math.sin(g.cam.t * 340 + f.idx * 2) * amp;
      jy = Math.cos(g.cam.t * 280 + f.idx) * amp * 0.6;
    }
    ctx.save();
    ctx.translate(f.x + jx, f.y + jy);
    ctx.scale(f.squashX * vis.squashX, f.squashY * vis.squashY);
    ctx.translate(-f.x, -f.y);
    this.drawSkeleton(ctx, f, null, vis);
    if (vis.smear) this.drawJComboSmear(ctx, f, vis);
    if (f.charging() && f.chargeU >= 0.99) {
      const hand = !vis.limbs || vis.limbs.ef >= LIMB_VFX_CONFIG.solidEnd ? vis.J.hf
        : vis.limbs.en >= LIMB_VFX_CONFIG.solidEnd ? vis.J.hn : vis.J.neck;
      const pulse = 1 + 0.06 * Math.sin(T * 19);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 - 0.21;
        this.blade(ctx, hand.x, hand.y, a, (i % 2 ? 17 : 36) * pulse, 8, f.ch.color);
        this.blade(ctx, hand.x, hand.y, a, (i % 2 ? 13 : 29) * pulse, 4, '#ffffff');
      }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hand.x, hand.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 純視覺層：計算 J1 / J2 / J3 三段普攻的三拍非線性骨架姿態、偽 3D 轉腰、Hit-Cancel 混合與 Smear 規格
  computeJComboVisualPose(f, realDt) {
    const C = J_COMBO_ANIM_CONFIG;
    const g = this.g;
    const m = f.state === 'attack' ? f.move : null;
    const mid = m && m.d ? m.d.id : '';
    const isJCombo = mid === 'jab1' || mid === 'jab2' || mid === 'jab3';
    const fc = f.facing;
    const raw = f.J;
    const keys = ['hip', 'kf', 'ff', 'kn', 'fn', 'neck', 'shF', 'shN', 'head', 'ef', 'hf', 'en', 'hn'];

    const copyRaw = () => ({
      hip: { x: raw.hip.x, y: raw.hip.y },
      kf: { x: raw.kf.x, y: raw.kf.y },
      ff: { x: raw.ff.x, y: raw.ff.y },
      kn: { x: raw.kn.x, y: raw.kn.y },
      fn: { x: raw.fn.x, y: raw.fn.y },
      neck: { x: raw.neck.x, y: raw.neck.y },
      shF: { x: raw.sh.x, y: raw.sh.y },
      shN: { x: raw.sh.x, y: raw.sh.y },
      head: { x: raw.head.x, y: raw.head.y },
      ef: { x: raw.ef.x, y: raw.ef.y },
      hf: { x: raw.hf.x, y: raw.hf.y },
      en: { x: raw.en.x, y: raw.en.y },
      hn: { x: raw.hn.x, y: raw.hn.y },
    });

    const target = copyRaw();
    let swapArms = false;
    let footScale = 1;
    let shoulderWidthScale = 1;
    let squashX = 1, squashY = 1;
    let centrifugalWhip = 0;
    let strikeLimbKey = null;
    let smear = null, comboTime = 0;

    if (isJCombo) {
      const d = m.d;
      const total = Math.max(0.08, (d.st || 0.04) + (d.ac || 0.07) + (d.rc || 0.12));
      let t = clamp((m.t || 0) / total, 0, 1);
      // J3 命中 Hitstop 期間鎖定最具張力的「全力踹出定格（Impact Hold）」
      if (mid === 'jab3' && g.hitstopT > 0 && t >= 0.16 && t <= 0.45) {
        t = 0.28;
      }

      comboTime = t;
      // 三拍非線性動畫節奏曲線：
      // 1) t in [0, 0.14] 壓縮蓄勢（anticipation: 0 → -1）
      // 2) t in [0.14, 0.36] Out-Expo 瞬間爆發過衝（burst: 0 → 1 + overshoot）
      // 3) t in [0.36, 1.00] 彈性慣性緩衝收招（recover: 1 → 0 帶輕微回彈）
      const tA = C.anticipationEnd, tB = C.burstEnd;
      let ant = 0, burst = 0;
      if (t < tA) {
        const u = t / tA;
        ant = Math.sin(u * Math.PI * 0.5);
      } else if (t < tB) {
        const u = (t - tA) / (tB - tA);
        const outExpo = u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
        burst = outExpo + Math.sin(u * Math.PI) * C.overshootAmp;
        ant = (1 - outExpo) * 0.4;
      } else {
        const u = (t - tB) / (1 - tB);
        const settle = Math.pow(1 - u, 2.1);
        const rebound = Math.sin(u * Math.PI * 2.2) * 0.08 * (1 - u);
        burst = Math.max(0, settle + rebound);
      }

      const pt = (o, angDeg, len) => ({
        x: o.x + Math.sin(angDeg * DEG) * len * fc,
        y: o.y + Math.cos(angDeg * DEG) * len,
      });

      const B = (typeof BONES !== 'undefined') ? BONES : { hip: 48, torso: 28, upper: 17, fore: 17, thigh: 24, shin: 24 };
      const arch = f.archetype || (f.charId === 'hyakki' ? 'SUMMONER' : f.charId === 'earthking' ? 'EARTH' : 'OVERCHARGE');
      const pal = C.archetypeColors[arch] || C.archetypeColors.OVERCHARGE;

      if (mid === 'jab1') {
        // ---------- J1：極速刺拳（Snap Jab｜輕快、直線、針刺感） ----------
        const cfg = C.j1;
        const hipX = f.x + (-3 * ant + cfg.pelvisShiftX * burst) * fc;
        const hipY = f.y - B.hip + (4 * ant + cfg.pelvisDropY * burst);
        const lean = (-6 * ant + 13 * burst) * DEG;
        shoulderWidthScale = lerp(1, cfg.shoulderScale, clamp(burst, 0, 1));

        target.hip = { x: hipX, y: hipY };
        target.neck = { x: hipX + Math.sin(lean) * B.torso * fc, y: hipY - Math.cos(lean) * B.torso };
        // 胸腔微側轉：出拳肩（shN）大幅前送，護衛肩（shF）微收
        target.shN = { x: target.neck.x + (5 * burst - 3 * ant) * fc, y: target.neck.y + 3 };
        target.shF = { x: target.neck.x - (5 * burst) * fc, y: target.neck.y + 3.5 };
        target.head = { x: target.neck.x + Math.sin(lean * 0.65) * 11 * fc, y: target.neck.y - Math.cos(lean * 0.65) * 11 };

        // 前腳掌踩實、後腳跟微踮，重心集中於前腳
        target.kn = pt(target.hip, 20 + 18 * burst - 6 * ant, B.thigh);
        target.fn = pt(target.kn, 4 - 4 * burst, B.shin);
        target.kf = pt(target.hip, -18 - 14 * burst, B.thigh);
        target.ff = pt(target.kf, -34 - 16 * burst, B.shin * 0.96);

        // 爆發幀打擊手臂拉伸至原長 1.18 倍，另一手緊收於下巴側邊維持防禦架式
        const stretch = lerp(1, cfg.armStretch, clamp(burst, 0, 1.12));
        const punchAng = lerp(35, 92, clamp(burst, 0, 1.06)) - 25 * ant;
        const foreAng = lerp(115, 90, clamp(burst, 0, 1.04)) - 15 * ant;
        target.en = pt(target.shN, punchAng, B.upper * stretch);
        target.hn = pt(target.en, foreAng, B.fore * stretch);
        target.ef = pt(target.shF, 24 - 8 * burst, B.upper * 0.95);
        target.hf = { x: target.head.x + 8 * fc, y: target.head.y + 9 }; // 護衛手緊貼下巴
        strikeLimbKey = 'hn';

        if (t >= cfg.smearStart && t <= cfg.smearEnd) {
          const sk = (t - cfg.smearStart) / (cfg.smearEnd - cfg.smearStart);
          smear = { type: 'j1', k: sk, pal, tip: target.hn, elbow: target.en, shoulder: target.shN };
        }
      } else if (mid === 'jab2') {
        // ---------- J2：轉身擺拳（Pivoting Cross-Hook｜厚重、橫掃、>120° 偽 3D 轉腰） ----------
        const cfg = C.j2;
        const hipX = f.x + (-8 * ant + cfg.pelvisShiftX * burst) * fc;
        const hipY = f.y - B.hip + (10 * ant + cfg.pelvisDropY * burst);
        const lean = (-10 * ant + cfg.torsoLeanDeg * burst) * DEG;
        // 胸腔橫向甩腰超過 120°：肩寬在轉身中段收窄並反轉層級
        const twist = clamp((burst - 0.15) / 0.85, 0, 1);
        swapArms = twist > 0.32;
        shoulderWidthScale = Math.max(0.32, Math.abs(Math.cos((twist - 0.18) * Math.PI * 0.82)));
        centrifugalWhip = Math.sin(clamp(burst, 0, 1) * Math.PI) * cfg.centrifugalWhipPx;

        target.hip = { x: hipX, y: hipY };
        target.neck = { x: hipX + Math.sin(lean) * B.torso * fc, y: hipY - Math.cos(lean) * B.torso };
        const shSpread = lerp(-10, 11, twist);
        target.shF = { x: target.neck.x + shSpread * fc, y: target.neck.y + 2.5 }; // 後手（遠肩）甩到身前
        target.shN = { x: target.neck.x - shSpread * 0.85 * fc, y: target.neck.y + 4 }; // 前手（近肩）後拉平衡
        // 頭部刻意晚 1 幀跟上視線（用較慢的 twist^1.4 曲線）
        const headLag = Math.pow(twist, 1.45);
        const headAng = lean * lerp(0.35, 0.88, headLag);
        target.head = { x: target.neck.x + Math.sin(headAng) * 11 * fc, y: target.neck.y - Math.cos(headAng) * 11 };

        // 雙腿低跨弓步壓進敵人懷裡
        target.kn = pt(target.hip, 26 + 26 * burst - 8 * ant, B.thigh);
        target.fn = pt(target.kn, -4 - 8 * burst, B.shin);
        target.kf = pt(target.hip, -28 - 22 * burst, B.thigh);
        target.ff = pt(target.kf, -48 - 18 * burst, B.shin);

        // 後手（ef/hf）從身後大幅橫甩至身前；原本前手（en/hn）順勢往後方拉開作反作用力平衡
        const stretch = lerp(1, cfg.armStretch, clamp(burst, 0, 1.1));
        const hookUpper = lerp(-58, 86, clamp(burst, 0, 1.06)) - 22 * ant;
        const hookFore = lerp(-12, 108, clamp(burst, 0, 1.08));
        target.ef = pt(target.shF, hookUpper, B.upper * stretch);
        target.hf = pt(target.ef, hookFore, B.fore * stretch);
        target.en = pt(target.shN, lerp(45, -56, clamp(burst, 0, 1)), B.upper);
        target.hn = pt(target.en, lerp(110, -24, clamp(burst, 0, 1)), B.fore);
        strikeLimbKey = 'hf';

        if (t >= cfg.smearStart && t <= cfg.smearEnd) {
          const sk = (t - cfg.smearStart) / (cfg.smearEnd - cfg.smearStart);
          smear = { type: 'j2', k: sk, pal, center: target.neck, tip: target.hf };
        }
      } else {
        // ---------- J3：終結推踢（Thrust Push-Kick｜後仰 38° 配重、小腿鞋底 1.28x 透視拉伸） ----------
        const cfg = C.j3;
        const hipX = f.x + (-5 * ant + cfg.pelvisShiftX * burst) * fc;
        const hipY = f.y - B.hip + (8 * ant + cfg.pelvisDropY * burst);
        // 上半身大幅向後仰倒約 38° 作為強力配重平衡
        const lean = (8 * ant + cfg.leanBackDeg * burst) * DEG;
        // 支撐腿踩死地面時給極輕微 Squash
        if (burst > 0.55) { squashX = 1.05; squashY = 0.95; }

        target.hip = { x: hipX, y: hipY };
        target.neck = { x: hipX + Math.sin(lean) * B.torso * fc, y: hipY - Math.cos(lean) * B.torso };
        target.shN = { x: target.neck.x - 4 * burst * fc, y: target.neck.y + 3 };
        target.shF = { x: target.neck.x + 3 * burst * fc, y: target.neck.y + 3.5 };
        target.head = { x: target.neck.x + Math.sin(lean * 0.72) * 11 * fc, y: target.neck.y - Math.cos(lean * 0.72) * 11 };

        // 支撐腿（遠側腿 kf/ff）微彎踩死地面
        target.kf = pt(target.hip, -12 - 14 * burst, B.thigh);
        target.ff = pt(target.kf, -6 + 10 * burst, B.shin);

        // 打擊腿（近側腿 kn/fn）：2 幀高提膝緊收蓄力 → 爆發完全繃直前踹，峰值 1.28x 透視拉長＋放大鞋底
        const kickStretch = lerp(1, cfg.legStretch, clamp((t - 0.16) / 0.14, 0, 1) * clamp(burst, 0, 1.08));
        footScale = lerp(1, cfg.footScale, clamp(burst, 0, 1));
        const thighAng = lerp(18, 108, clamp(burst, 0, 1.05)) + 74 * ant; // 蓄勢高提膝
        const shinAng = lerp(8, 96, clamp(burst, 0, 1.08)) - 42 * ant;   // 蓄勢緊收小腿 → 爆發繃直前踹
        target.kn = pt(target.hip, thighAng, B.thigh * (1 + (kickStretch - 1) * 0.35));
        target.fn = pt(target.kn, shinAng, B.shin * kickStretch);

        // 雙臂向後張開平衡重心
        target.en = pt(target.shN, -48 - 28 * burst, B.upper);
        target.hn = pt(target.en, -22 - 20 * burst, B.fore);
        target.ef = pt(target.shF, -26 - 36 * burst, B.upper);
        target.hf = pt(target.ef, 12 - 26 * burst, B.fore);
        strikeLimbKey = 'fn';

        const airPopEnd = cfg.airPopStart + cfg.airPopDur;
        const airPopK = (t >= cfg.airPopStart && t <= airPopEnd) ? (t - cfg.airPopStart) / cfg.airPopDur : -1;
        if ((t >= cfg.smearStart && t <= cfg.smearEnd) || airPopK >= 0) {
          const sk = clamp((t - cfg.smearStart) / Math.max(0.01, cfg.smearEnd - cfg.smearStart), 0, 1);
          smear = {
            type: 'j3',
            k: sk,
            showFan: t >= cfg.smearStart && t <= cfg.smearEnd,
            airPopK,
            pal,
            hip: target.hip,
            knee: target.kn,
            foot: target.fn,
            maxRingR: (f.h || 96) * cfg.airPopMaxRadiusRatio,
          };
        }
      }

      // Hitstop 期間僅讓打擊端肢體做極細微 1.5px 高頻受力抖動
      if (g.hitstopT > 0 && strikeLimbKey && target[strikeLimbKey]) {
        const j = C.hitstopJitterPx;
        target[strikeLimbKey].x += Math.sin(g.cam.t * 460 + f.idx) * j;
        target[strikeLimbKey].y += Math.cos(g.cam.t * 410 + f.idx) * j;
      }
    }

    // 0.035s Hit-Cancel 姿態平滑過渡緩衝（防止 J1→J2→J3 或取消接 K/術/衝刺時關節瞬移抽搐）
    const limbs = LimbArt.read(f);
    if (limbs) {
      LimbArt.pose(f, target, limbs, mid, comboTime, g.time || 0);
      if (limbs.front) swapArms = limbs.front === 'f';
      if (limbs.kick) footScale = limbs.scale;
      if (limbs.front || limbs.kick || (mid === 'jab3' && limbs.kn < LIMB_VFX_CONFIG.solidEnd)) smear = null;
    }
    const moveKey = isJCombo ? `${mid}:${m.t < 0.03 ? 's' : 'm'}` : `${f.state}:${mid}`;
    const idx = f.idx || 0;
    let cache = this._poseVisualCache[idx];
    const dt = clamp(realDt || 1 / 60, 0, 0.05);
    if (!cache) {
      cache = { key: moveKey, prev: target, blendT: 0, last: target };
      this._poseVisualCache[idx] = cache;
    } else {
      const baseKey = moveKey.split(':')[0];
      const prevBase = cache.key.split(':')[0];
      if (baseKey !== prevBase) {
        cache.prev = cache.last;
        cache.blendT = C.blendSec;
        cache.key = moveKey;
      }
    }

    let outJ = target;
    if (cache.blendT > 0) {
      cache.blendT = Math.max(0, cache.blendT - dt);
      const alpha = easeOut(1 - cache.blendT / C.blendSec);
      const blended = {};
      for (const k of keys) {
        const a = cache.prev[k] || target[k], b = target[k];
        blended[k] = { x: lerp(a.x, b.x, alpha), y: lerp(a.y, b.y, alpha) };
      }
      outJ = blended;
    }
    cache.last = outJ;

    return {
      isJCombo,
      J: outJ, limbs,
      swapArms,
      footScale,
      shoulderWidthScale,
      squashX,
      squashY,
      centrifugalWhip,
      smear,
    };
  }

  // 純視覺層：繪製 J1 針狀直線突刺 / J2 賽璐珞新月橫掃 / J3 扇形掀腿＋鞋底局部空氣壓縮環（零速度線、零雜亂粒子）
  drawJComboSmear(ctx, f, vis) {
    const sm = vis.smear;
    if (!sm) return;
    const C = J_COMBO_ANIM_CONFIG;
    const fc = f.facing;
    const { edge, mid, core } = sm.pal;

    ctx.save();
    if (sm.type === 'j1') {
      // J1：針狀直線突刺殘影（Needle Thrust Smear）—— 前粗後尖高對比直線，絕無大弧度與速度線
      const fade = Math.sin(clamp(sm.k, 0, 1) * Math.PI);
      const dx = sm.tip.x - sm.shoulder.x, dy = sm.tip.y - sm.shoulder.y;
      const L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
      const len = C.j1.smearLen * (0.75 + 0.35 * (1 - sm.k));
      const hw = C.j1.smearWidth * 0.5 * (1 - sm.k * 0.45);
      const tipX = sm.tip.x + ux * 8, tipY = sm.tip.y + uy * 8;
      const tailX = tipX - ux * len, tailY = tipY - uy * len;

      ctx.globalAlpha = fade * 0.92;
      // 外緣流派主題色
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - ux * 12 + nx * hw, tipY - uy * 12 + ny * hw);
      ctx.lineTo(tailX, tailY);
      ctx.lineTo(tipX - ux * 12 - nx * hw, tipY - uy * 12 - ny * hw);
      ctx.closePath();
      ctx.fill();
      // 內層純白銳利核心
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.moveTo(tipX - ux * 2, tipY - uy * 2);
      ctx.lineTo(tipX - ux * 13 + nx * hw * 0.48, tipY - uy * 13 + ny * hw * 0.48);
      ctx.lineTo(tipX - ux * (len * 0.78), tipY - uy * (len * 0.78));
      ctx.lineTo(tipX - ux * 13 - nx * hw * 0.48, tipY - uy * 13 - ny * hw * 0.48);
      ctx.closePath();
      ctx.fill();
    } else if (sm.type === 'j2') {
      // J2：厚實新月橫掃弧面（Crescent Arc Smear）—— 內凹銳利、外緣厚實＋兩條撕裂刻痕
      const fade = Math.sin(clamp(sm.k, 0, 1) * Math.PI);
      const R = C.j2.smearRadius;
      const thick = C.j2.smearThickness * (1 - sm.k * 0.32);
      const cx = sm.center.x + fc * 8, cy = sm.center.y + 4;
      const a0 = -1.25 + sm.k * 0.45, a1 = 0.78 + sm.k * 0.22;

      ctx.translate(cx, cy);
      ctx.scale(fc, 1);
      ctx.globalAlpha = fade * 0.94;

      const drawCrescent = (rOut, rIn, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        const steps = 14;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps, a = lerp(a0, a1, u);
          const r = rOut + Math.sin(u * Math.PI) * 5;
          const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.72;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        for (let i = steps; i >= 0; i--) {
          const u = i / steps, a = lerp(a0, a1, u);
          const pinch = Math.sin(u * Math.PI);
          const r = lerp(rOut, rIn, pinch);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.72);
        }
        ctx.closePath();
        ctx.fill();
      };

      drawCrescent(R + 4, R - thick, edge);
      drawCrescent(R + 1, R - thick * 0.68, mid);
      drawCrescent(R - 1, R - thick * 0.42, core);

      // 兩條極細撕裂刻痕（賽璐珞銳利感）
      ctx.strokeStyle = '#09090d';
      ctx.lineWidth = 2.0;
      for (const frac of [0.38, 0.66]) {
        const a = lerp(a0, a1, frac);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (R - thick * 0.85), Math.sin(a) * (R - thick * 0.85) * 0.72);
        ctx.lineTo(Math.cos(a + 0.08) * (R + 3), Math.sin(a + 0.08) * (R + 3) * 0.72);
        ctx.stroke();
      }
    } else if (sm.type === 'j3') {
      // J3：扇形掀腿殘影 ＋ 頂點 0.10s 鞋底緊湊局部空氣壓縮環（Air-Pop Ring <= 0.4x 身高）
      if (sm.showFan) {
        const fade = Math.sin(clamp(sm.k, 0, 1) * Math.PI);
        const dx = sm.foot.x - sm.hip.x, dy = sm.foot.y - sm.hip.y;
        const L = Math.hypot(dx, dy) || 1;
        const aEnd = Math.atan2(dy, dx);
        const aStart = aEnd + fc * 0.72;
        ctx.globalAlpha = fade * 0.86;
        ctx.fillStyle = edge;
        ctx.beginPath();
        ctx.moveTo(sm.hip.x, sm.hip.y);
        ctx.arc(sm.hip.x, sm.hip.y, L * 1.04, Math.min(aStart, aEnd), Math.max(aStart, aEnd));
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.moveTo(sm.knee.x, sm.knee.y);
        ctx.arc(sm.hip.x, sm.hip.y, L * 0.96, Math.min(aStart + (aEnd - aStart) * 0.4, aEnd), Math.max(aStart + (aEnd - aStart) * 0.4, aEnd));
        ctx.closePath();
        ctx.fill();
      }
      if (sm.airPopK >= 0) {
        const k = clamp(sm.airPopK, 0, 1);
        const rad = lerp(8, sm.maxRingR, easeOut(k));
        const rx = sm.foot.x + fc * 10, ry = sm.foot.y;
        ctx.globalAlpha = (1 - k) * 0.95;
        ctx.strokeStyle = edge;
        ctx.lineWidth = lerp(5.5, 1.5, k);
        ctx.beginPath();
        ctx.ellipse(rx, ry, rad * 0.34, rad, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = core;
        ctx.lineWidth = lerp(2.8, 0.8, k);
        ctx.beginPath();
        ctx.ellipse(rx + fc * 2, ry, rad * 0.24, rad * 0.82, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawChargeAura(ctx, f, T) {
    const u = f.chargeU, x = f.x, y = f.y - 46;
    ctx.save();
    const hand = f.J.hf || { x, y };
    // Collapse every silhouette into the same small ready cue at full charge.
    if (u < 0.99 && f.charId === 'hyakki') {
      ctx.translate(x - f.facing * 24, y - 30 - 34 * u);
      const r = 40 + u * 49;
      ctx.globalAlpha = 0.5 + 0.38 * u;
      ctx.fillStyle = '#210e34';
      ctx.beginPath(); ctx.moveTo(-r, -r); ctx.lineTo(-0.36 * r, -0.51 * r);
      ctx.lineTo(0.36 * r, -0.51 * r); ctx.lineTo(r, -r); ctx.lineTo(0.62 * r, 0.27 * r);
      ctx.lineTo(0, r); ctx.lineTo(-0.62 * r, 0.27 * r); ctx.fill();
      for (const side of [-1, 1]) {
        this.blade(ctx, side * r * 0.09, 0, side > 0 ? -0.4 : Math.PI + 0.4, r * 0.39, 8, f.ch.color2);
        for (let i = 0; i < 4; i++) this.blade(ctx, side * r * 0.46, r * 0.4, -1.57 + side * (0.25 + i * 0.09),
          r * (1.13 + 0.22 * Math.sin(T * 6 + i)), 9, '#2a1244', side * 12);
      }
    } else if (u < 0.99 && f.charId === 'earthking') {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const rx = x + side * (34 + 19 * i), ry = f.y - 3 - u * (39 - i * 7) + 3 * Math.sin(T * 5 + i);
          ctx.beginPath(); ctx.moveTo(rx - 10, ry); ctx.lineTo(rx + 3, ry - 22 * u - 8);
          ctx.lineTo(rx + 9, ry + 4); ctx.lineTo(rx, ry + 9); ctx.closePath();
          ctx.fillStyle = '#372730'; ctx.fill(); ctx.strokeStyle = '#130e14'; ctx.lineWidth = 3; ctx.stroke();
          this.blade(ctx, rx - 8, ry, -1.13, 11 + u * 15, 3, '#ffcc64');
        }
      }
    } else if (u < 0.99 && f.charId === 'prism') {
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + T * 0.7, r = 48 + 24 * u;
        ctx.save(); ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.rotate(a + T);
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(0, -18); ctx.lineTo(6, 0); ctx.lineTo(0, 12); ctx.closePath();
        ctx.fillStyle = '#242143'; ctx.fill(); ctx.strokeStyle = f.ch.color2; ctx.lineWidth = 1.7; ctx.stroke();
        this.blade(ctx, 0, -15, 1.57, 25, 3, '#ffa7ef'); ctx.restore();
      }
    } else if (u < 0.99) {
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4 + T * 0.44, phase = (T * (1.8 + u) + hash(i)) % 1;
        const r = 12 + (1 - phase) * (44 + u * 54);
        ctx.globalAlpha = Math.sin(phase * Math.PI);
        this.blade(ctx, hand.x + Math.cos(a) * r, hand.y + Math.sin(a) * r, a,
          18 + 30 * u, 3 + 5 * u, i % 3 ? f.ch.color : '#ffdfba', 8);
      }
    }
    ctx.restore(); ctx.save();
    // 頭頂極簡蓄力環（免文字）
    const gy = f.y - f.h - 28, r = 13;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath(); ctx.arc(f.x, gy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = u >= 0.95 ? '#ffffff' : f.ch.color;
    ctx.beginPath(); ctx.arc(f.x, gy, r, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  drawSkeleton(ctx, f, mono, vis = null) {
    if (!vis && f.limbs) vis = this.computeJComboVisualPose(f, 1/60);
    const limbs = vis?.limbs ?? LimbArt.read(f);
    const J = (vis && vis.J) || f.J;
    const shF = J.shF || J.sh, shN = J.shN || J.sh;
    const swapArms = !!(vis && vis.swapArms);
    const footScale = (vis && vis.footScale) || 1;
    const shScale = (vis && vis.shoulderWidthScale) || 1;
    const whip = (vis && vis.centrifugalWhip) || 0;
    const fc = f.facing, col1 = f.ch.color, col2 = f.ch.color2;
    const bulk = f.charId === 'breaker' ? 1.15 : f.charId === 'earthking' ? 1.18 : 0.96;
    const fl = f.flash > 0 && !mono ? '#ffffff' : null;
    const pick = c => mono || fl || c;
    const config = LIMB_VFX_CONFIG;
    const whole = key => !limbs || limbs[key] >= config.solidEnd;
    const seg = (a,b,w,c,key,part) => {
      if (!whole(key)) {
        const amount = clamp(2*(limbs[key]-config.wireEnd)/(config.solidEnd-config.wireEnd)-part,0,1);
        if (!amount) return;
        if (part === 0) {
          const sign = (key[1] === 'n' ? 1 : -1)*fc;
          const arm = key[0] === 'e';
          a = {x:a.x+sign*(arm?9:6), y:a.y+(arm?2:7)};
        }
        b = LimbArt.mix(a,b,amount);
        if (!mono && c !== '#07060a') c = config.theme[f.ch.archetype || f.archetype] || col1;
      }
      if (part === 1 && key[0] === 'e' && vis?.forearm) w *= vis.forearm[key[1]];
      ctx.strokeStyle=c; ctx.lineWidth=w;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    for (let pass = 0; pass < 2; pass++) {
      const o = pass === 0, K = o ? (mono || '#07060a') : null, add = o ? 4.2 : 0;
      // 遠側腿
      seg(J.hip, J.kf, 11 * bulk + add, K || pick('#1b1a24'), 'kf', 0);
      seg(J.kf, J.ff, 9.5 * bulk + add, K || pick('#15141c'), 'kf', 1);
      // 遠側手臂（J2 轉腰過半時動態切換前後層級）
      if (!swapArms) {
        seg(shF, J.ef, 8.5 * bulk + add, K || pick(shade(col1, 0.65)), 'ef', 0);
        seg(J.ef, J.hf, 7.5 * bulk + add, K || pick('#e8b896'), 'ef', 1);
      } else {
        seg(shN, J.en, 8.5 * bulk + add, K || pick(shade(col1, 0.65)), 'en', 0);
        seg(J.en, J.hn, 7.5 * bulk + add, K || pick('#e8b896'), 'en', 1);
      }
      // 飄動頭帶／披風（J2 轉腰時順著離心力猛烈橫甩）
      for (const t of f.tails) {
        const pts = t.pts;
        ctx.strokeStyle = K || pick(t.col);
        for (let i = 1; i < pts.length; i++) {
          const k0 = (i - 1) / Math.max(1, pts.length - 1);
          const k1 = i / Math.max(1, pts.length - 1);
          ctx.lineWidth = lerp(t.w0, t.w1, k1) + add;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x - fc * whip * k0, pts[i - 1].y - whip * 0.25 * k0);
          ctx.lineTo(pts[i].x - fc * whip * k1, pts[i].y - whip * 0.25 * k1);
          ctx.stroke();
        }
      }
      // 軀幹（雙肩寬度隨偽 3D 轉腰角度動態縮放）
      const nx = J.neck.x - J.hip.x, ny = J.neck.y - J.hip.y, L = Math.hypot(nx, ny) || 1, px = -ny / L, py = nx / L;
      const ws = (11 * shScale) * bulk + add / 2, wh = 8 * bulk + add / 2;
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
      // 近側腿（J3 終結推踢峰值時透視放大鞋底輪廓）
      seg(J.hip, J.kn, 11.5 * bulk + add, K || pick('#262433'), 'kn', 0);
      seg(J.kn, J.fn, 10 * bulk + add, K || pick('#1b1924'), 'kn', 1);
      if (whole('kf') && limbs?.kick === 'f' && footScale > 1.05) {
        ctx.fillStyle = K || pick(col2);
        ctx.beginPath();
        ctx.ellipse(J.ff.x + fc * 3, J.ff.y, 4.8 * footScale + add / 2, 7.6 * footScale + add / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (whole('kn') && limbs?.kick !== 'f' && footScale > 1.05) {
        ctx.fillStyle = K || pick(col2);
        ctx.beginPath();
        ctx.ellipse(J.fn.x + fc * 3, J.fn.y, 4.8 * footScale + add / 2, 7.6 * footScale + add / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 近側手臂（J2 轉腰過半時由甩到身前的後手佔據前景層級）
      if (!swapArms) {
        seg(shN, J.en, 9 * bulk + add, K || pick(col1), 'en', 0);
        seg(J.en, J.hn, 8 * bulk + add, K || pick(col2), 'en', 1);
        ctx.fillStyle = K || pick(col2);
        if (whole('en')) {ctx.beginPath(); ctx.arc(J.hn.x, J.hn.y, 5.8 * bulk + add / 2, 0, Math.PI * 2); ctx.fill();}
      } else {
        seg(shF, J.ef, 9 * bulk + add, K || pick(col1), 'ef', 0);
        seg(J.ef, J.hf, 8 * bulk + add, K || pick(col2), 'ef', 1);
        ctx.fillStyle = K || pick(col2);
        if (whole('ef')) {ctx.beginPath(); ctx.arc(J.hf.x, J.hf.y, 6.2 * bulk + add / 2, 0, Math.PI * 2); ctx.fill();}
      }
    }
    if (!mono && !fl) this.g.brawlVfx?.drawBodyWounds(ctx, f, J);
    if (limbs && !mono) LimbArt.render(ctx,f,J,limbs,this.g.time || 0);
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
      ctx.globalAlpha = fadeA;
      drawPixelFx(ctx, c => {
        c.translate(t.x, t.y); c.rotate(t.rot);
        c.font = `900 ${sc}px ${FONT}`;
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        c.lineWidth = sc * 0.24; c.strokeStyle = PIXEL_TEXT.ink; c.strokeText(t.str, 0, 0);
        c.fillStyle = t.col; c.fillText(t.str, 0, 0);
      }, PIXEL_TEXT.size);
      ctx.restore();
    }
  }

  drawSpeedLines(ctx, v, W, H) {
    const L = this.g.fx.lines;
    if (!L) return;
    const k = L.life / L.max, cx = (L.x - v.x0) * v.scale, cy = (L.y - v.y0) * v.scale;
    const R = Math.hypot(W, H), r0 = Math.min(W, H) * (0.28 - 0.05 * L.power);
    ctx.save();
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.32 * k;
    ctx.beginPath();
    const n = 26 + L.power * 9;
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
    const g = this.g, imp = g.fx.impact, k = clamp(1 - imp.t / Math.max(0.001, imp.max), 0, 1);
    const kind = imp.kind || 'peak';
    const ang = Number.isFinite(imp.ang) ? imp.ang : 0;
    const accent = imp.col || '#ff2442';
    const seed = imp.seed || 17;
    const cx = (imp.x - v.x0) * v.scale, cy = (imp.y - v.y0) * v.scale;
    const R = Math.hypot(W, H) * 1.15;
    const minD = Math.min(W, H);

    // 日系作畫三拍衝擊幀：
    //   heavy（0.045s 輕量衝擊）：單拍「黒ベタ反転」俐落快閃
    //   peak / clash / ko：Beat 1 白抜きベタ → Beat 2 黒ベタ反転＋赤/流派一閃 → Beat 3 雙色余韻
    let beat = 1;
    if (kind === 'heavy') beat = 1;
    else if (k < 0.28) beat = 0;
    else if (k < 0.72) beat = 1;
    else beat = 2;

    const bg = beat === 0 ? '#f7f3ea' : beat === 1 ? '#05050a' : '#120309';
    const fg = beat === 0 ? '#06060b' : beat === 1 ? '#ffffff' : accent;
    const subFg = beat === 0 ? accent : beat === 1 ? accent : '#ffffff';

    ctx.save();
    // 1. 高反差底色
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 2. 日系漫畫「ベタフラッシュ」非對稱放射墨楔（粗墨塊與細針線交錯，避免呆板均分）
    const wedgeCount = kind === 'heavy' ? 44 : 72;
    ctx.fillStyle = fg;
    ctx.beginPath();
    for (let i = 0; i < wedgeCount; i++) {
      const h1 = hash(i * 13 + seed + beat * 31);
      const h2 = hash(i * 29 + seed + beat * 17);
      const h3 = hash(i * 47 + seed);
      const a = (i / wedgeCount) * Math.PI * 2 + (h1 - 0.5) * 0.14;
      const isThick = (i % 7 === 0) || h2 > 0.82;
      const w = isThick ? (0.018 + h2 * 0.026) : (0.003 + h2 * 0.008);
      const r1 = minD * (isThick ? (0.14 + h3 * 0.16) : (0.19 + h3 * 0.25));
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
      ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
    }
    ctx.fill();

    // 3. 強調色副放射針線（在黑底或雙色拍增加作畫層次）
    if (beat >= 1) {
      ctx.fillStyle = subFg;
      ctx.beginPath();
      const subN = kind === 'heavy' ? 12 : 20;
      for (let i = 0; i < subN; i++) {
        const a = ang + ((i / subN) * Math.PI * 2) + hash(i * 19 + seed) * 0.22;
        const w = 0.004 + hash(i * 37 + seed) * 0.009;
        const r1 = minD * (0.11 + hash(i * 23 + seed) * 0.18);
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
        ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
      }
      ctx.fill();
    }

    // 4. 沿著打擊向量的全畫面「一閃斬裂帶」與鋸齒雷電（Sakuga Slash + Lightning）
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const slashHalfW = minD * (beat === 1 ? 0.055 : 0.036) * (kind === 'ko' ? 1.45 : kind === 'heavy' ? 0.72 : 1.0);
    // 外層黑/白鋸齒裂縫底
    ctx.fillStyle = beat === 0 ? '#06060b' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-R * 0.85, 0);
    ctx.lineTo(-minD * 0.12, -slashHalfW * 1.35);
    ctx.lineTo(minD * 0.06, -slashHalfW * 0.78);
    ctx.lineTo(R * 0.95, -slashHalfW * 0.18);
    ctx.lineTo(R, 0);
    ctx.lineTo(R * 0.95, slashHalfW * 0.18);
    ctx.lineTo(minD * 0.06, slashHalfW * 0.78);
    ctx.lineTo(-minD * 0.12, slashHalfW * 1.35);
    ctx.closePath();
    ctx.fill();
    // 內層流派強調色一閃
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-R * 0.72, 0);
    ctx.lineTo(-minD * 0.06, -slashHalfW * 0.62);
    ctx.lineTo(R * 0.9, 0);
    ctx.lineTo(-minD * 0.06, slashHalfW * 0.62);
    ctx.closePath();
    ctx.fill();

    // 5. 日系作畫「不對稱十字星芒」與斷裂雙層衝擊波環
    const starR = minD * (kind === 'ko' ? 0.34 : kind === 'heavy' ? 0.18 : 0.25);
    const starT = starR * 0.13;
    ctx.fillStyle = beat === 0 ? '#06060b' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(starR * 1.45, 0); ctx.lineTo(starT, starT * 0.9);
    ctx.lineTo(0, starR * 0.82); ctx.lineTo(-starT, starT * 0.9);
    ctx.lineTo(-starR * 0.95, 0); ctx.lineTo(-starT, -starT * 0.9);
    ctx.lineTo(0, -starR * 0.82); ctx.lineTo(starT, -starT * 0.9);
    ctx.closePath();
    ctx.fill();

    // 傾斜斷裂衝擊波楕圓環（像一拳超人／咒術迴戰的壓縮空氣圈）
    const ringPush = minD * (0.06 + k * 0.09);
    const rx = minD * (0.045 + k * 0.03);
    const ry = minD * (0.16 + k * 0.10);
    ctx.strokeStyle = beat === 0 ? '#06060b' : '#ffffff';
    ctx.lineWidth = kind === 'heavy' ? 3.5 : 6;
    ctx.beginPath();
    ctx.ellipse(ringPush, 0, rx, ry, 0, -Math.PI * 0.82, Math.PI * 0.74);
    ctx.stroke();
    if (kind !== 'heavy') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ringPush * 1.55, 0, rx * 0.72, ry * 0.74, 0, -Math.PI * 0.68, Math.PI * 0.88);
      ctx.stroke();
    }

    // 6. 墨飛沫菱形碎片（Ink Splatter Diamonds，確定性雜湊不閃爍）
    const splatN = kind === 'heavy' ? 6 : 12;
    ctx.fillStyle = beat === 0 ? '#06060b' : '#ffffff';
    for (let i = 0; i < splatN; i++) {
      const sa = (hash(i * 41 + seed) - 0.5) * 1.55;
      const dist = minD * (0.10 + hash(i * 53 + seed) * 0.26) * (0.8 + k * 0.4);
      const len = minD * (0.018 + hash(i * 61 + seed) * 0.032);
      const wid = len * 0.26;
      const sx = Math.cos(sa) * dist, sy = Math.sin(sa) * dist;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(sa);
      ctx.beginPath();
      ctx.moveTo(len, 0); ctx.lineTo(0, wid); ctx.lineTo(-len * 0.6, 0); ctx.lineTo(0, -wid);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 7. 鋸齒黑閃電（Beat 1/2 專屬，四道從撞擊中心裂出的折線閃電）
    if (beat >= 1 && kind !== 'heavy') {
      const bolts = kind === 'ko' ? 6 : 4;
      for (let i = 0; i < bolts; i++) {
        const ba = ang + (i - (bolts - 1) * 0.5) * 0.72 + (hash(i * 71 + seed) - 0.5) * 0.35;
        const bLen = minD * (0.28 + hash(i * 83 + seed) * 0.26);
        const ca = Math.cos(ba), sa = Math.sin(ba), nx = -sa, ny = ca;
        const p1x = cx + ca * bLen * 0.32 + nx * ((i % 2 ? 1 : -1) * 24);
        const p1y = cy + sa * bLen * 0.32 + ny * ((i % 2 ? 1 : -1) * 24);
        const p2x = cx + ca * bLen * 0.66 + nx * ((i % 2 ? -1 : 1) * 20);
        const p2y = cy + sa * bLen * 0.66 + ny * ((i % 2 ? -1 : 1) * 20);
        const p3x = cx + ca * bLen, p3y = cy + sa * bLen;
        ctx.strokeStyle = beat === 1 ? accent : '#ffffff';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p1x, p1y); ctx.lineTo(p2x, p2y); ctx.lineTo(p3x, p3y); ctx.stroke();
        ctx.strokeStyle = beat === 1 ? '#ffffff' : '#06060b';
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p1x, p1y); ctx.lineTo(p2x, p2y); ctx.lineTo(p3x, p3y); ctx.stroke();
      }
    }
    ctx.restore();

    // 8. 還原至世界座標：繪製衝擊幾何與高反差雙色錯位角色剪影
    wt();
    g.impactVfx?.drawWorld(ctx, v);
    const peak = g.fx.bursts.find(b => b.kind === 'peak' && b.x === imp.x && b.y === imp.y);
    if (peak && !g.impactVfx?.config.enabled) {
      ctx.save(); ctx.translate(peak.x, peak.y); ctx.rotate(peak.ang);
      this.drawFracture(ctx, peak, k); ctx.restore();
    }
    const rimCol = beat === 0 ? accent : beat === 1 ? accent : '#ffffff';
    const bodyCol = beat === 0 ? '#06060b' : beat === 1 ? '#ffffff' : '#06060b';
    const rimOff = beat === 1 ? 4 : 3;
    for (const f of g.fighters) {
      if (f.blastedToSky) continue;
      const vis = this.framePoses[f.idx];
      const sc = f.colossusScale || 1;
      // 錯位殘影輪廓（日系作畫色差張力）
      ctx.save(); ctx.translate(f.x + Math.cos(ang) * rimOff, f.y + Math.sin(ang) * rimOff);
      ctx.scale(sc * f.squashX * (vis?.squashX ?? 1), sc * f.squashY * (vis?.squashY ?? 1));
      ctx.translate(-f.x, -f.y);
      this.drawSkeleton(ctx, f, rimCol, vis); ctx.restore();
      // 主體剪影
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.scale(sc * f.squashX * (vis?.squashX ?? 1), sc * f.squashY * (vis?.squashY ?? 1));
      ctx.translate(-f.x, -f.y);
      this.drawSkeleton(ctx, f, bodyCol, vis); ctx.restore();
    }
  }

  drawScreenOverlays(ctx, W, H) {
    const g = this.g, fo = g.finalOverdriveT || 0;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, fo > 0.05 ? `rgba(${Math.round(lerp(0, 62, fo))},4,8,${lerp(0.48, 0.68, fo).toFixed(2)})` : 'rgba(0,0,0,.48)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // FINAL OVERDRIVE（血量 < 25% 終局死鬥）：畫面最外緣 12% 輕量日系漫畫墨線集中線（絕不遮擋場中戰鬥）
    if (fo > 0.15 && !g.fx.impact) {
      const cx = W * 0.5, cy = H * 0.5, R = Math.hypot(W, H) * 0.62;
      const tick = ((g.time * 12) | 0);
      ctx.save();
      ctx.fillStyle = '#06030a';
      ctx.globalAlpha = clamp((fo - 0.15) * 0.42, 0, 0.36);
      ctx.beginPath();
      const n = 36;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash(i * 17 + tick) * 0.08;
        const w = 0.005 + hash(i * 23 + tick) * 0.011;
        const rIn = R * (0.76 + hash(i * 31 + tick) * 0.14);
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a - w) * R * 1.25, cy + Math.sin(a - w) * R * 1.25);
        ctx.lineTo(cx + Math.cos(a + w) * R * 1.25, cy + Math.sin(a + w) * R * 1.25);
      }
      ctx.fill();
      ctx.restore();
    }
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
    const g = this.g;
    const s = clamp(W / 1280, 0.62, 1.15);
    if (g.teamMode && g.fighters.length > 2) { this.drawTeamHUD(ctx, W, H, s); this.drawComboHUD(ctx, W, H, s); return; }
    const barW = Math.min(410 * s, W * 0.37), barH = 18 * s, top = 20 * s, pad = 24 * s;
    const dur = Math.max(30, g.tune.combat.matchDurationSec || 120);

    for (let i = 0; i < 2; i++) {
      const f = g.fighters[i];
      const fRC = getFighterConfig(f, g);
      const maxHp = Math.max(1, fRC.combat.hp);
      const CK = fRC.combat.chakra;
      const debugEl = getLiveConfigFlag(f, g, 'combat.chakra.debugElapsedOverride', CK && CK.debugElapsedOverride);
      const rawElapsed = (debugEl >= 0) ? debugEl : (g.matchElapsed || 0);
      const overFlow = g.playMode !== 'practice' && rawElapsed >= dur - 30;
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
      // 動態狀態提示（僅在觸發時顯示，平時零雜訊：遙控式神／斷肢限制／防禦集氣中）
      const pen = f.getLimbPenalty ? f.getLimbPenalty() : null;
      let stTxt = '', stCol = '#ffd84d';
      if (f.puppetTarget) { stTxt = '操控式神'; stCol = '#ffd84d'; }
      else if (pen && pen.crawl) { stTxt = '雙腿斷・匍匐'; stCol = '#ff4d4d'; }
      else if (pen && pen.missingLegs === 1) { stTxt = '斷腿・易跌'; stCol = '#ff9234'; }
      else if (pen && pen.noGrab) { stTxt = '雙臂斷・禁抓'; stCol = '#ff6b4a'; }
      else if (f.state === 'block' && CK && (f.chakra ?? 100) < (CK.max || 100) - 0.5) { stTxt = '防禦集氣'; stCol = '#6ddfe4'; }
      if (stTxt) {
        ctx.font = `900 ${11 * s}px ${FONT}`;
        ctx.textAlign = i === 0 ? 'right' : 'left';
        ctx.fillStyle = stCol;
        ctx.fillText(stTxt, i === 0 ? x + barW : x, top + 12 * s);
      }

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

      // 極簡漫畫風斜切查克拉氣力條（緊貼血條下方，標示 35 點放招刻度）
      if (CK) {
        const ckY = by + barH + 5 * s, ckH = 6.5 * s;
        const ckRatio = clamp((f.chakra ?? CK.start) / (CK.max || 100), 0, 1);
        const tickRatio = clamp((CK.skillCost || 35) / (CK.max || 100), 0, 1);
        const rate = f.getChakraRegenRate ? f.getChakraRegenRate() : 8;
        const flowSpeed = clamp(rate / 25, 0.4, 4.5);
        const skew = i === 0 ? -4 * s : 4 * s;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x + Math.max(0, skew), ckY);
        ctx.lineTo(x + barW + Math.min(0, skew), ckY);
        ctx.lineTo(x + barW - Math.max(0, skew), ckY + ckH);
        ctx.lineTo(x - Math.min(0, skew), ckY + ckH);
        ctx.closePath();
        ctx.fillStyle = f.chakraFlashT > 0 ? 'rgba(255,48,48,.82)' : 'rgba(6,6,12,.84)';
        ctx.fill();
        ctx.clip();

        const fillW = barW * ckRatio;
        const fx0 = i === 0 ? x : x + barW - fillW;
        if (overFlow) {
          const p = 0.72 + 0.28 * Math.sin(g.time * 18);
          ctx.fillStyle = `rgba(255,255,255,${p.toFixed(2)})`;
        } else {
          ctx.fillStyle = f.chakraFlashT > 0 ? '#ff3b3b' : (ckRatio >= tickRatio ? f.ch.color2 : shade(f.ch.color, 0.55));
        }
        ctx.fillRect(fx0, ckY, fillW, ckH);

        // 流動光澤條（速度隨回氣加速階段越來越快）
        const sheenPos = ((g.time * 0.55 * flowSpeed) % 1.4) - 0.2;
        const sx = i === 0 ? (x + barW * sheenPos) : (x + barW * (1 - sheenPos));
        ctx.fillStyle = overFlow ? 'rgba(255,230,120,.65)' : 'rgba(255,255,255,.32)';
        ctx.fillRect(sx - 18 * s, ckY, 36 * s, ckH);

        // 35 點放招刻度線
        const tx = i === 0 ? x + barW * tickRatio : x + barW * (1 - tickRatio);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(tx - 1, ckY, 2, ckH);
        ctx.restore();
      }

      // 蓄力條（僅蓄力中亮起）
      if (f.charging()) {
        const cy = by + barH + 15 * s, chH = 5.5 * s;
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(x, cy, barW * 0.65, chH);
        ctx.fillStyle = f.chargeU >= 0.95 ? '#ffffff' : f.ch.color2;
        ctx.fillRect(x, cy, barW * 0.65 * f.chargeU, chH);
      }
    }
    this.drawMatchTimer(ctx, W, s);
    this.drawComboHUD(ctx, W, H, s);
  }

  // 2 分鐘正式對局倒數計時器（02:00 → 00:00，最後 30 秒熾紅脈動＋OVERDRIVE FLOW）
  drawMatchTimer(ctx, W, s) {
    const g = this.g;
    if (g.playMode === 'practice' && g.tune.combat.chakra && g.tune.combat.chakra.trainingInfiniteChakra) return;
    const rem = Math.max(0, Math.ceil(g.matchTimer ?? 120));
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    const isFinal30 = rem <= 30;
    const cx = W / 2, top = 18 * s;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const boxW = 92 * s, boxH = 38 * s;
    ctx.fillStyle = isFinal30 ? 'rgba(42,8,10,.88)' : 'rgba(8,8,14,.82)';
    ctx.strokeStyle = isFinal30 ? `rgba(255,78,36,${(0.75 + 0.25 * Math.sin(g.time * 12)).toFixed(2)})` : 'rgba(255,255,255,.32)';
    ctx.lineWidth = isFinal30 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - boxW / 2 + 6 * s, top);
    ctx.lineTo(cx + boxW / 2, top);
    ctx.lineTo(cx + boxW / 2 - 6 * s, top + boxH);
    ctx.lineTo(cx - boxW / 2, top + boxH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const pulseScale = isFinal30 ? (1 + 0.05 * Math.sin(g.time * 12)) : 1;
    ctx.save();
    ctx.translate(cx, top + 6 * s);
    ctx.scale(pulseScale, pulseScale);
    ctx.font = `900 ${24 * s}px ${FONT}`;
    ctx.fillStyle = isFinal30 ? '#ff5733' : '#ffffff';
    ctx.fillText(`${mm}:${ss}`, 0, 0);
    ctx.restore();

    if (isFinal30) {
      ctx.font = `900 ${9.5 * s}px ${FONT}`;
      ctx.fillStyle = '#ffd166';
      ctx.fillText('OVERDRIVE FLOW', cx, top + boxH + 3 * s);
    }
    const ts = g.battleTimeScale ?? 0.85;
    if (Math.abs(ts - 0.85) > 0.01) {
      const sy = top + boxH + (isFinal30 ? 16 * s : 4 * s);
      const label = ts <= 0 ? '⏸ PAUSED (P 繼續 · N 單幀 · 0 還原)' : `⏱ ${ts.toFixed(2)}x ([ / ] 調速 · 0 還原)`;
      ctx.font = `800 ${10.5 * s}px ${FONT}`;
      ctx.fillStyle = ts <= 0 ? '#ffd166' : '#7ff3ff';
      ctx.fillText(label, cx, sy);
    }
    ctx.restore();
  }

  // 2v2 精簡雙層隊伍血條：左上 TEAM 1 兩條、右上 TEAM 2 兩條，條高只有 1v1 的一半，不遮戰鬥區
  drawTeamHUD(ctx, W, H, s) {
    this.drawMatchTimer(ctx, W, s);
    const g = this.g;
    const barW = Math.min(300 * s, W * 0.3), barH = 9 * s, top = 14 * s, pad = 22 * s, rowH = 30 * s;
    const teamCol = ['#5ab4ff', '#ff5a6e'];
    const tagOf = f => {
      const src = g.teamControlOf ? g.teamControlOf(f) : 'ai';
      return src === 'human' ? '1P' : src === 'human2' ? '2P' : 'AI';
    };
    for (let team = 0; team < 2; team++) {
      const left = team === 0;
      const x = left ? pad : W - pad - barW;
      ctx.font = `900 ${11 * s}px ${FONT}`;
      ctx.textAlign = left ? 'left' : 'right';
      ctx.fillStyle = teamCol[team];
      ctx.fillText(`TEAM ${team + 1}`, left ? x : x + barW, top);
      const members = g.fighters.filter(f => f.team === team);
      members.forEach((f, k) => {
        const fRC = getFighterConfig(f, g);
        const maxHp = Math.max(1, fRC.combat.hp);
        const CK = fRC.combat.chakra;
        const rowY = top + 6 * s + k * rowH;
        ctx.globalAlpha = f.ko ? 0.42 : 1;
        ctx.font = `900 ${12 * s}px ${FONT}`;
        ctx.textAlign = left ? 'left' : 'right';
        ctx.fillStyle = '#ffffff';
        const label = `${f.ch.name}  ${tagOf(f)}${f.ko ? ' · OUT' : ''}`;
        ctx.fillText(label, left ? x : x + barW, rowY + 11 * s);
        if (!f.ko) {
          const pen = f.getLimbPenalty ? f.getLimbPenalty() : null;
          let stTxt = '', stCol = '#ffd84d';
          if (f.puppetTarget) { stTxt = '操控式神'; stCol = '#ffd84d'; }
          else if (pen && pen.crawl) { stTxt = '匍匐'; stCol = '#ff4d4d'; }
          else if (pen && pen.missingLegs === 1) { stTxt = '易跌'; stCol = '#ff9234'; }
          else if (pen && pen.noGrab) { stTxt = '禁抓'; stCol = '#ff6b4a'; }
          else if (f.state === 'block' && (f.chakra ?? 100) < ((CK && CK.max) || 100) - 0.5) { stTxt = '集氣'; stCol = '#6ddfe4'; }
          if (stTxt) {
            ctx.font = `900 ${10 * s}px ${FONT}`;
            ctx.textAlign = left ? 'right' : 'left';
            ctx.fillStyle = stCol;
            ctx.fillText(stTxt, left ? x + barW : x, rowY + 11 * s);
          }
        }
        const by = rowY + 15 * s;
        ctx.fillStyle = 'rgba(8,8,14,.76)';
        ctx.fillRect(x - 2, by - 2, barW + 4, barH + 4);
        const ghostR = clamp(f.hpGhost / maxHp, 0, 1), hpR = clamp(f.hp / maxHp, 0, 1);
        const recR = clamp((f.hp + (f.recoverableHp || 0)) / maxHp, hpR, 1);
        if (recR > hpR + 0.001) {
          ctx.fillStyle = 'rgba(205,255,230,.44)';
          if (left) ctx.fillRect(x + barW * hpR, by, barW * (recR - hpR), barH);
          else ctx.fillRect(x + barW * (1 - recR), by, barW * (recR - hpR), barH);
        }
        ctx.fillStyle = 'rgba(255,215,120,.55)';
        if (left) ctx.fillRect(x, by, barW * ghostR, barH);
        else ctx.fillRect(x + barW * (1 - ghostR), by, barW * ghostR, barH);
        ctx.fillStyle = f.ch.color;
        if (left) ctx.fillRect(x, by, barW * hpR, barH);
        else ctx.fillRect(x + barW * (1 - hpR), by, barW * hpR, barH);
        ctx.strokeStyle = teamCol[team]; ctx.lineWidth = 1.2;
        ctx.strokeRect(x, by, barW, barH);
        if (CK) {
          const ckY = by + barH + 2 * s, ckH = 3.5 * s;
          const ckR = clamp((f.chakra ?? CK.start) / (CK.max || 100), 0, 1);
          const tickR = clamp((CK.skillCost || 35) / (CK.max || 100), 0, 1);
          ctx.fillStyle = f.chakraFlashT > 0 ? 'rgba(255,48,48,.85)' : 'rgba(6,6,12,.8)';
          ctx.fillRect(x, ckY, barW, ckH);
          ctx.fillStyle = f.chakraFlashT > 0 ? '#ff3b3b' : (ckR >= tickR ? f.ch.color2 : shade(f.ch.color, 0.55));
          if (left) ctx.fillRect(x, ckY, barW * ckR, ckH);
          else ctx.fillRect(x + barW * (1 - ckR), ckY, barW * ckR, ckH);
        }
        ctx.globalAlpha = 1;
      });
    }
  }

  // 極簡高張力漫畫風 Combo HUD（count >= 2 淡入，2~4 純白 / 5~8 亮金 / 9+ 熾紅微光，0 額外畫面震動）
  drawComboHUD(ctx, W, H, s) {
    const g = this.g;
    for (let k = 0; k < g.fighters.length; k++) {
      const f = g.fighters[k];
      const cs = f && f.comboState;
      if (!cs || cs.count < 2) continue;
      const fCB = getFighterConfig(f, g).combat;
      const settleMax = (fCB.combo && fCB.combo.settleShowSec) || 1.2;
      // i = 畫在哪一側（0 左／1 右）；2v2 時隊伍決定側邊、第二位隊員往下錯開
      const i = f.team !== undefined ? f.team : k;
      const stackY = k >= 2 ? 86 * s : 0;
      if (!cs.active && cs.settleT <= 0) continue;
      const alpha = cs.active ? 1 : clamp(cs.settleT / Math.min(0.45, settleMax), 0, 1);
      const pop = cs.popT > 0 ? 1 + Math.sin((cs.popT / 0.20) * Math.PI) * 0.34 : 1;
      const x = i === 0 ? 36 * s : W - 36 * s;
      const y = (g.teamMode ? 96 * s : 114 * s) + stackY;
      const [col, back] = cs.count >= 9 ? ['#ff3355', '#7a0f8c'] : cs.count >= 5 ? ['#ffe04d', '#ff6a1f'] : ['#ffffff', '#1f8fff'];

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.textBaseline = 'middle';

      // 大字體斜體彈性數字：像素字＋霓虹厚度。下面兩行小字維持平滑，像素化會讀不出來
      const dir = i === 0 ? 1 : -1;
      drawPixelFx(ctx, c => {
        c.scale(pop, pop);
        c.textAlign = i === 0 ? 'left' : 'right'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        const word = (str, px, tx, ty, fill, depth) => {
          c.font = `italic 900 ${px * s}px ${FONT}`;
          c.lineWidth = px * 0.17 * s + 2; c.strokeStyle = PIXEL_TEXT.ink;
          c.strokeText(str, tx, ty + depth); c.strokeText(str, tx, ty);
          c.fillStyle = back; c.fillText(str, tx, ty + depth);
          c.fillStyle = fill; c.fillText(str, tx, ty);
        };
        word(`${cs.count}`, 48, 0, 0, col, 4 * s);
        word('HITS', 19, dir * (cs.count >= 10 ? 62 : 36) * s, 9 * s, '#ffffff', 2 * s);
        // 若連段以蒸發白血終結技收尾，結算淡出時呈現俐落斜切閃光（用粗細收放，不用透明度）
        if (!cs.active && cs.hasFinisher && cs.settleT > 0) {
          const w = 5 * s * Math.sin(clamp(1 - cs.settleT / settleMax, 0, 1) * Math.PI);
          if (w > 0.6) {
            c.strokeStyle = '#ffffff'; c.lineWidth = w;
            c.beginPath(); c.moveTo(-10 * s * dir, 18 * s); c.lineTo(92 * s * dir, -22 * s); c.stroke();
          }
        }
      }, PIXEL_TEXT.combo * s);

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
    const bw = W * 1.15 * inA;
    const place = c => { c.translate(W / 2, y); c.rotate(-0.03); };
    // 半透明底條自己一層：像素成品只留三階透明度，淡出要靠外層
    ctx.globalAlpha = out * 0.86;
    drawPixelFx(ctx, c => { place(c); c.fillStyle = PIXEL_TEXT.ink; c.fillRect(-bw / 2, -56 * s, bw, 112 * s); }, PIXEL_TEXT.banner * s);
    ctx.globalAlpha = out;
    drawPixelFx(ctx, c => {
      place(c);
      c.fillStyle = b.col; c.fillRect(-bw / 2, -58 * s, bw, 8 * s); c.fillRect(-bw / 2, 50 * s, bw, 8 * s);
      c.font = `900 ${68 * s}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = 12 * s; c.strokeStyle = PIXEL_TEXT.ink;
      c.strokeText(b.big, 0, -1 * s); c.strokeText(b.big, 0, -7 * s);
      c.fillStyle = b.col; c.fillText(b.big, 0, -1 * s);
      c.fillStyle = '#fff'; c.fillText(b.big, 0, -7 * s);
    }, PIXEL_TEXT.banner * s);
    if (b.sub) {   // 小字維持平滑，才讀得出來
      place(ctx);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${17 * s}px ${FONT}`; ctx.fillStyle = b.col; ctx.fillText(b.sub, 0, 37 * s);
    }
    ctx.restore();
  }
}
