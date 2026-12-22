/*! Break the Law V2 · solid pixel particles. Classic script, Canvas 2D.
 * All particles are opaque squares. No image sampling, gradients, filters,
 * texture uploads, screen overlays, or gameplay writes. Time is in seconds.
 * Load only one version of impactVfx.js. Integration notes below.
 */
(function (root) {
  'use strict';
  if (root.ImpactVfx || root.IMPACT_VFX_CONFIG) return;
  const C = {
    enabled: true,
    maxParticles: 1200,
    density: 1,
    speed: 1, gravity: 1, life: 1, spread: 1, core: 1,
    pixelSize: 3,
    adaptive: true,
    reducedFlash: false,
    highlights: true,
    seed: 45173,
    // V4.4 硬邊幾何層（紋章／抓摔爆發／拉力線／陷阱鐘面／煙塵／鋼筋電光／焦黑裂紋）
    geometry: true,
    geoMaxGlyphs: 24,
    geoMaxPuffs: 90,
    geoMaxDecals: 10,
    geoMaxRebar: 14,
    geoDecalSec: 6,
    // Original pixel edition ramps, dark to light. Edit before constructing.
    palette: [
      '#171225',
      '#32223d',
      '#58405b',
      '#88617a',
      '#c48a89',
      '#efb789',
      '#ffe3aa',
      '#40162e',
      '#8e1831',
      '#da2530',
      '#ff5518',
      '#ff9711',
      '#ffdb32',
      '#fff38c',
      '#fffde3',
      '#120f21',
      '#201a30',
      '#382842',
      '#594056',
      '#855064',
      '#cf7355',
      '#ffba62',
      '#35253c',
      '#69475b',
      '#ac7575',
      '#f8ba82',
      '#5787ac',
      '#6ddfe4',
      '#fffbea',
      '#2785ed',
      '#edffff',
      '#ffffff',
      '#8353cd',
      '#c493ff',
      '#ff729c',
      '#65dca6',
      '#c2ffac',
      '#ff3255',
      '#ff7846',
      '#ffe24d',
      '#984aff',
      '#ff2993',
      '#ff89d4',
      '#ffe7fc',
      '#007967',
      '#00e7a9',
      '#90ff66',
      '#efffbc',
      '#30faff',
      '#406aff',
      '#cf570b',
      '#fff5bf',
      '#492ac4',
      '#aa3442',
    ],
  };
  const TAU = Math.PI * 2,
    PI = Math.PI;
  const finite = (...a) => a.every(Number.isFinite);
  const dust = [1, 2, 2, 3, 3, 4, 5, 6],
    rock = [0, 22, 22, 23, 24, 25],
    glass = [26, 27, 28],
    arc = [29, 27, 30],
    smoke = [15, 16, 17, 17, 18, 19],
    hot = [10, 11, 12, 13, 14];
  const tones = {
    9: 37,
    10: 38,
    12: 39,
    13: 51,
    26: 49,
    27: 48,
    29: 49,
    32: 40,
    33: 42,
    34: 41,
    35: 45,
    36: 47,
  };
  // ── 幾何層小工具 ──
  const S = (p, c, w = 2.5, closed = false, fill = false) => ({ p, c, w, closed, fill });
  const easeOutQ = (k) => 1 - (1 - k) * (1 - k);
  const easeInQ = (k) => k * k;
  function ringPts(r, n = 28, sy = 1, a0 = 0, a1 = TAU) {
    const out = [];
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; out.push(Math.cos(a) * r, Math.sin(a) * r * sy); }
    return out;
  }
  function polyPts(n, r, rot = 0, sx = 1, sy = 1) {
    const out = [];
    for (let i = 0; i < n; i++) { const a = rot + (i * TAU) / n; out.push(Math.cos(a) * r * sx, Math.sin(a) * r * sy); }
    return out;
  }
  function line(ctx, p) {
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  }
  // 一條線：先畫深色描邊再畫本色；vis < 1 時只畫前段（從尾端收掉）
  function strokeOf(ctx, s, vis, inv) {
    const p = s.p, n = p.length / 2;
    if (s.fill) {
      if (vis < 0.35) return;
      ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]);
      for (let i = 1; i < n; i++) ctx.lineTo(p[2 * i], p[2 * i + 1]);
      ctx.closePath(); ctx.fill();
      return;
    }
    const pts = s.closed && vis >= 1 ? p.concat([p[0], p[1]]) : p;
    const m = Math.max(2, Math.ceil((pts.length / 2) * vis));
    let q = pts.slice(0, m * 2);
    if (n === 2 && vis < 1) q = [p[0], p[1], p[0] + (p[2] - p[0]) * vis, p[1] + (p[3] - p[1]) * vis];
    ctx.lineWidth = (s.w + 2.4) * inv; ctx.strokeStyle = '#120f21'; line(ctx, q);
    ctx.lineWidth = s.w * inv; ctx.strokeStyle = s.c; line(ctx, q);
  }
  // 賽璐珞煙塵配色：[暗面, 亮面, 高光]
  const PUFF_TONES = {
    smoke: ['#382842', '#efb789', '#fff38c'],
    steam: ['#8e1831', '#ff5518', '#ffdb32'],
    heat: ['#32223d', '#58405b', '#88617a'],
  };
  // 精準格擋 10 流派紋章（本地座標，半徑約 34）
  const tick = (a, r0, r1, c, w) => S([Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1], c, w);
  const EMBLEMS = {
    STASIS: () => {
      const st = [S(ringPts(34), '#eab308', 3), S(ringPts(25), '#22d3ee', 2)];
      for (let i = 0; i < 12; i++) st.push(tick((i * TAU) / 12 - PI / 2, i % 3 ? 29 : 25, 34, i % 3 ? '#eab308' : '#fffbea', i % 3 ? 2 : 3));
      st.push(S([0, 0, 0, -20], '#fffbea', 3), S([0, 0, 14, 7], '#fffbea', 3)); // 停格的時針與分針
      return st;
    },
    PRISM: () => [
      S(polyPts(4, 40, 0, 0.78, 1), '#c493ff', 3, true), S(polyPts(4, 22, PI / 4), '#6ddfe4', 2, true),
      S([-16, -10, 16, -22], '#ff729c', 2.5), S([-16, 0, 16, -12], '#fffbea', 2.5), S([-16, 10, 16, -2], '#6ddfe4', 2.5),
    ],
    POLARITY: () => [
      S(ringPts(34, 16, 1, PI / 2, PI * 1.5), '#ff3255', 3.5), S(ringPts(34, 16, 1, -PI / 2, PI / 2), '#2785ed', 3.5),
      S([0, -40, -6, -30, 6, -22, -4, -12], '#fffbea', 2), S([0, 40, 6, 30, -6, 22, 4, 12], '#fffbea', 2),
    ],
    NITRO: () => {
      const st = [S(ringPts(36), '#ff9711', 3.5), S(ringPts(25), '#fffbea', 2.5)];
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8, c = Math.cos(a), s = Math.sin(a), px = -s * 5, py = c * 5;
        st.push(S([c * 46 + px, s * 46 + py, c * 39, s * 39, c * 46 - px, s * 46 - py], i % 2 ? '#ff9711' : '#fffbea', 2.5));
      }
      return st;
    },
    OVERCHARGE: () => [S(polyPts(6, 34, PI / 6), '#da2530', 3.5, true), S([4, -22, -8, 2, 6, 0, -4, 24], '#fffbea', 3)],
    SUMMONER: () => {
      const st = [S(ringPts(24), '#ff89d4', 2.5)];
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6, b = 0.28;
        st.push(S([Math.cos(a - b) * 28, Math.sin(a - b) * 28, Math.cos(a) * 44, Math.sin(a) * 44, Math.cos(a + b) * 28, Math.sin(a + b) * 28], '#984aff', 3));
      }
      return st;
    },
    EARTH: () => {
      const st = [S(polyPts(4, 30, PI / 4), '#00e7a9', 3.5, true)];
      for (let i = 0; i < 4; i++) st.push(tick((i * TAU) / 4, 34, 46, '#007967', 5));
      return st;
    },
    ANCHOR: () => {
      const st = [S(ringPts(32), '#ffdb32', 3.5)];
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 + PI / 6, c = Math.cos(a), s = Math.sin(a);
        st.push(S([c * 38 - s * 4, s * 38 + c * 4, c * 46 - s * 4, s * 46 + c * 4, c * 46 + s * 4, s * 46 - c * 4, c * 38 + s * 4, s * 38 - c * 4], '#ffdb32', 2, true));
      }
      return st;
    },
    WORMHOLE: () => {
      const spiral = (r0, r1, a0, c) => { const p = []; for (let i = 0; i <= 18; i++) { const t = i / 18, a = a0 + t * PI * 1.25, r = r0 + (r1 - r0) * t; p.push(Math.cos(a) * r, Math.sin(a) * r); } return S(p, c, 3); };
      return [spiral(8, 38, 0, '#30faff'), spiral(8, 38, PI, '#ff7846')];
    },
    COLOSSUS: () => {
      const st = [];
      for (let i = 0; i < 5; i++) {
        const a0 = (i * TAU) / 5 + 0.18, a1 = a0 + TAU / 5 - 0.36;
        st.push(S(ringPts(34, 6, 1, a0, a1), '#cf570b', 5));
        st.push(tick(a0 - 0.18, 38, 48, '#ffba62', 5));
      }
      return st;
    },
    DEFAULT: () => [S(ringPts(32), '#6ddfe4', 3)],
  };
  class ImpactVfx {
    // Stable gallery IDs. Particle colours reference the original ramps.
    static effects = [
      ['FX11', 'soul', '幽魂逆升', '百鬼召喚 · 紫焰分兩股交錯升起', [1, 3, 32, 33, 14], 50],
      ['FX12', 'stone', '岩脊連爆', '地葬拔岩 · 岩屑從腳下向兩邊逐段掀起', [22, 23, 24, 25, 11], 86],
      ['FX13', 'prism', '稜光分裂', '鏡面折射與碎鏡 · 三束光依角度分色', [27, 30, 33, 34, 14], 72],
      ['FX14', 'chain', '鎖金斷節', '鎖鏈拆樓 · 成對金屬碎粒沿拉扯方向斷開', [22, 25, 11, 12, 14], 50],
      ['FX15', 'rift', '雙星坍縮', '蟲洞收束 · 冷暖雙臂向中心匯合', [29, 27, 11, 13, 30], 98],
      ['FX16', 'pole', '兩極斥流', '磁暴與斥飛 · 紅藍兩束向相反方向展開', [9, 20, 29, 27, 30], 68],
      ['FX17', 'titan', '重岳震地', '泰坦重踏 · 大塊岩屑落地回彈，細塵沿地面散開', [0, 22, 23, 25, 10], 60],
      ['FX18', 'ice', '霜牙反擊', '精準招架 · 冰晶沿五道尖峰反射', [26, 29, 27, 30], 45],
      ['FX19', 'bolt', '霆裂交鋒', '拼拳 · 電光分岔，從交點逐節亮起', [29, 27, 30, 30], 96],
      ['FX20', 'wind', '切風殘步', '閃避與蓄力風壓 · 三排薄荷白碎風沿動作方向拉開', [26, 27, 30, 35], 32],
      ['FX21', 'tide', '逆潮追擊', '追擊起步 · 水花拋起後分兩層落下', [26, 29, 27, 30], 42],
      ['FX22', 'bloom', '新芽回息', '開始回血 · 三枚薄荷綠十字依序浮起', [35, 36, 13], 15],
      ['FX23', 'guard', '金弧格擋', '格擋 · 金粒在受力側排成弧，破防時向外散開', [11, 12, 13, 14], 34],
      ['FX24', 'solar', '日冕裂拳', '崩壞者 · 赤金日冕穿出白熱拳芯', [37, 38, 11, 39, 14], 118, 'OVERCHARGE'],
      [
        'FX25',
        'specter',
        '百鬼蝶焰',
        '百鬼 · 紫紅雙翼展開，鬼火延遲升起',
        [40, 41, 42, 43, 14],
        116,
        'SUMMONER',
      ],
      ['FX26', 'jade', '翡翠地刺', '地葬 · 翠綠晶簇逐列破土', [44, 45, 46, 47, 30], 108, 'EARTH'],
      [
        'FX27',
        'rainbow',
        '七曜碎鏡',
        '鏡界 · 七道分色稜光朝前迸射',
        [37, 38, 39, 45, 48, 49, 41],
        147,
        'PRISM',
      ],
      [
        'FX28',
        'halo',
        '聖金絞環',
        '鎖魂 · 兩道金環依序撐開，沿軸拋出金屑',
        [50, 11, 39, 51, 14],
        114,
        'ANCHOR',
      ],
      ['FX29', 'plasma', '蒼炎超燃', '推進 · 藍白內焰穿過珊瑚紅外焰', [37, 38, 49, 48, 30], 120, 'NITRO'],
      [
        'FX30',
        'nova',
        '星雲反轉',
        '裂隙 · 靛紫星屑收縮後反向炸出粉白星芒',
        [52, 49, 40, 42, 43],
        132,
        'WORMHOLE',
      ],
      [
        'FX31',
        'aurora',
        '極光交軌',
        '極性 · 桃紅與青綠沿交錯波形分流',
        [41, 42, 45, 48, 30],
        128,
        'POLARITY',
      ],
      [
        'FX32',
        'meteor',
        '熔星墜雨',
        '泰坦 · 銅紅熔岩碎塊上拋，亮金火雨落下',
        [53, 37, 38, 39, 51],
        106,
        'COLOSSUS',
      ],
    ];
    onElement(id, x, y, dx = 1, dy = 0, strength = 1) {
      if (!C.enabled || !finite(x, y, dx, dy, strength)) return;
      const spec = ImpactVfx.effects.find((e) => e[1] === id || e[0] === id);
      if (!spec) return;
      const [, key, , , colors, budget] = spec,
        a = Math.atan2(dy, dx),
        cs = Math.cos(a),
        sn = Math.sin(a);
      const k = Math.max(0.4, Math.min(1.6, strength)),
        floor = this._floor(x, y);
      const n = this._n(budget);
      if (!n) return;
      if (spec[6] && !C.reducedFlash && C.highlights) {
        for (let i = 0; i < this._n(18); i++) {
          const t = i * 2.39996,
            v = 90 + (i % 6) * 75;
          this._put(
            x,
            y,
            Math.cos(t) * v,
            Math.sin(t) * v,
            i % 4 ? 5 : 10,
            31,
            0.075,
            5,
            0,
            Infinity,
            key === 'nova' ? 0.14 : 0,
          );
        }
      }
      if (key === 'titan') this._ground(x, y, 135 * k, 17);
      if (key === 'bloom') {
        // Keep each cross intact even under adaptive density reduction.
        for (let j = 0; j < Math.min(3, Math.ceil(n / 5)); j++)
          for (const [u, v] of [
            [0, 0],
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ])
            this._put(
              x + [-29, 30, -16][j] + u * 6,
              y - j * 11 + v * 6,
              0,
              -70,
              6,
              colors[j],
              0.55,
              0,
              0,
              Infinity,
              j * 0.09,
            );
        return;
      }
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1,
          u = this._rand(),
          jitter = this._r(-1, 1),
          lane = (i % 3) - 1;
        let px = 0,
          py = 0,
          vx = 0,
          vy = 0,
          size = this._r(3, 8),
          col = this._pick(colors),
          life = this._r(0.22, 0.42),
          drag = 4,
          gravity = 0,
          delay = 0,
          base = Infinity,
          local = true;
        switch (key) {
          case 'soul': {
            local = false;
            const t = u * 7,
              offset = side * Math.cos(t);
            px = offset * 27 + jitter * 5;
            py = -u * 55;
            vx = -side * Math.sin(t) * 150;
            vy = -170 - u * 145;
            delay = u * 0.14;
            life = 0.5;
            drag = 2;
            col = colors[Math.floor(u * 4.99)];
            break;
          }
          case 'stone':
          case 'titan': {
            local = false;
            const ridge = key === 'stone',
              step = Math.floor(u * 5);
            px = side * (ridge ? step * 24 : 18 + u * 24);
            py = -4;
            vx = side * (ridge ? 75 + jitter * 68 : 160 + u * 510);
            vy = -this._r(135, 510);
            size = this._r(4, ridge ? 12 : 19);
            delay = ridge ? step * 0.041 : 0;
            drag = 1;
            gravity = 1540;
            base = y;
            life = 0.68;
            break;
          }
          case 'prism':
            vx = 280 + u * 970;
            vy = vx * lane * 0.53 + jitter * 43;
            col = i % 5 === 0 ? 30 : [27, 33, 34][lane + 1];
            break;
          case 'chain': {
            const link = Math.floor(u * 7);
            px = link * 15;
            py = side * (link % 2 ? 6 : 3);
            vx = link * 51;
            vy = side * (30 + jitter * 90);
            delay = link * 0.014;
            gravity = 650;
            size = 5;
            break;
          }
          case 'rift': {
            local = false;
            const t = u * 3.8 + (side * PI) / 2 + jitter * 0.09,
              r = 48 + u * 104;
            px = r * Math.cos(t);
            py = r * Math.sin(t) * 0.72;
            life = 0.28;
            delay = (1 - u) * 0.13;
            drag = 0;
            vx = -px / life;
            vy = -py / life;
            col = side > 0 ? (i % 5 ? 29 : 27) : i % 5 ? 11 : 13;
            break;
          }
          case 'pole':
            vx = side * (270 + u * 950);
            vy = jitter * 220 + side * 80;
            col = side > 0 ? (i % 5 ? 9 : 20) : i % 5 ? 29 : 27;
            break;
          case 'ice': {
            const t = ((i % 5) - 2) * 0.42 + jitter * 0.045,
              v = (300 + u * 770) * (i % 5 === 2 ? 1.3 : 1);
            vx = Math.cos(t) * v;
            vy = Math.sin(t) * v;
            gravity = 460;
            break;
          }
          case 'bolt': {
            const arm = i % 4,
              t = (Math.floor(i / 4) + 0.5) / Math.ceil(n / 4),
              angle = (arm * PI) / 2 + 0.36;
            const d = t * 143,
              bend = 14 * Math.sin(14 * t + arm) * t + jitter * 2;
            px = d * Math.cos(angle) - bend * Math.sin(angle);
            py = d * Math.sin(angle) + bend * Math.cos(angle);
            vx = px * 0.7;
            vy = py * 0.7;
            delay = t * 0.065;
            life = 0.115 + u * 0.08;
            size = 7;
            break;
          }
          case 'wind':
            py = lane * 16 + jitter * 2;
            vx = (220 + u * 550) * (lane ? 1 : 1.45);
            vy = lane * 35;
            life = 0.12 + u * 0.09;
            size = 4;
            break;
          case 'tide':
            vx = 100 + u * 550;
            vy = -this._r(90, side > 0 ? 530 : 270);
            gravity = 1400;
            drag = 1.7;
            base = floor;
            life = 0.5;
            break;
          case 'solar': {
            const t = u * TAU,
              r = 490 + jitter * 72;
            vx = i % 3 ? Math.cos(t) * r : 680 + u * 920;
            vy = i % 3 ? Math.sin(t) * r : jitter * 105;
            col = i % 3 ? colors[i % 2] : colors[2 + Math.floor(u * 3)];
            size = 5 + u * 6;
            break;
          }
          case 'specter': {
            const t = u * PI,
              r = 340 + 480 * Math.abs(Math.cos(t * 2));
            vx = Math.sin(t) * r - 120;
            vy = side * (130 + Math.abs(Math.cos(t)) * r);
            gravity = -560;
            delay = u * 0.08;
            life = 0.44;
            col = colors[Math.floor(u * 5)];
            break;
          }
          case 'jade': {
            local = false;
            const step = i % 5;
            px = (step - 2) * 28 + jitter * 6;
            vx = (step - 2) * 115;
            vy = -u * (1180 - 190 * Math.abs(step - 2));
            gravity = 1320;
            size = 12 - u * 7;
            delay = step * 0.027;
            col = colors[Math.floor(u * 5)];
            life = 0.52;
            break;
          }
          case 'rainbow': {
            const band = i % 7,
              t = (band - 3) * 0.27 + jitter * 0.035,
              r = 270 + u * 1100;
            vx = Math.cos(t) * r;
            vy = Math.sin(t) * r;
            col = colors[band];
            size = 4 + u * 6;
            delay = (band % 2) * 0.025;
            break;
          }
          case 'halo': {
            const t = u * TAU,
              r = 560 + jitter * 48;
            vx = side * 320 + Math.cos(t) * r * 0.42;
            vy = Math.sin(t) * r;
            delay = side > 0 ? 0.035 : 0;
            life = 0.36;
            break;
          }
          case 'plasma': {
            vx = 300 + u * (lane ? 860 : 1480);
            vy = lane * (105 + u * 210) + jitter * 55;
            col = lane ? (u > 0.5 ? 38 : 37) : colors[2 + Math.floor(u * 3)];
            size = 10 - u * 6;
            break;
          }
          case 'nova': {
            const t = u * TAU;
            if (i % 3) {
              px = 108 * Math.cos(t);
              py = 76 * Math.sin(t);
              drag = 0;
              life = 0.16;
              vx = -px / life;
              vy = -py / life;
              col = side > 0 ? 49 : 40;
            } else {
              const r = 850 + jitter * 450;
              vx = Math.cos(t) * r;
              vy = Math.sin(t) * r * 0.63;
              delay = 0.14;
              col = side > 0 ? 42 : 43;
            }
            break;
          }
          case 'aurora': {
            vx = 110 + u * 1180;
            vy = side * 310 * Math.sin(u * TAU) + jitter * 36;
            col = side > 0 ? (u > 0.6 ? 42 : 41) : u > 0.6 ? 48 : 45;
            life = 0.38;
            break;
          }
          case 'meteor': {
            local = false;
            vx = side * (110 + u * 550);
            vy = -410 + jitter * 320;
            gravity = 2050;
            drag = 1.2;
            life = 0.69;
            base = floor;
            size = 4 + u * 11;
            delay = u * 0.06;
            break;
          }
          case 'guard': {
            const t = jitter * 1.22;
            px = 24 * Math.cos(t);
            py = 32 * Math.sin(t);
            vx = px * u * (k > 1 ? 21 : 4);
            vy = py * u * (k > 1 ? 21 : 4);
            life = 0.19 + u * 0.09;
            break;
          }
        }
        const X = local ? px * cs - py * sn : px,
          Y = local ? px * sn + py * cs : py;
        this._put(
          x + X * k,
          y + Y * k,
          (local ? vx * cs - vy * sn : vx) * k,
          (local ? vx * sn + vy * cs : vy) * k,
          size,
          C.reducedFlash && [14, 30, 31].includes(col) ? 25 : col,
          life,
          drag,
          gravity,
          base,
          delay,
        );
      }
    }
    constructor(game) {
      this.game = game;
      this.config = C;
      this.reset();
    }
    reset() {
      const n = Math.min(1200, Math.max(0, C.maxParticles | 0));
      if (this.items?.length !== n) {
        this.items = Array.from({ length: n }, () => ({}));
        this.next = new Int32Array(n);
      }
      this.glints = new Int32Array(72);

      this.first = 0;
      this.count = 0;
      this.quality = 1;
      this.mean = 1 / 60;
      this.seed = C.seed >>> 0;
      // Up to nine opaque character accents in addition to the fixed palette.
      this.colors = C.palette.slice();
      this.head = new Int32Array(this.colors.length + 9);
      this._geoReset();
    }
    // ═══════════ V4.4 硬邊幾何層（純視覺、只讀遊戲狀態、全不透明）═══════════
    // 紋章／爆發／拉力線／陷阱鐘面／賽璐珞煙塵／鋼筋電火花／焦黑裂紋貼花。
    // 淡出一律靠「線段逐截收掉、尺寸縮小」，不用半透明，跟方塊粒子同一套硬邊美術。
    _geoReset() {
      this.geo = { glyphs: [], puffs: [], decals: [], links: [], rebar: [], strikes: [] };
      this._trapSeen = new Map();
      this._lastWallPuff = { x: 0, y: 0, t: -1 };
      this._geoTime = 0;
    }
    // 只觀察的掛點：原方法照常執行、參數與回傳值原封不動，結束後才讀結果放特效。
    installHooks() {
      const g = this.game;
      if (this._hooked || !g || !g.abilities) return false;
      this._hooked = true;
      const vfx = this;
      const wrap = (obj, name, after) => {
        const orig = obj && obj[name];
        if (typeof orig !== 'function' || orig.__vfxObserved) return;
        const observed = function (...args) {
          const res = orig.apply(this, args);
          try { after(res, args); } catch (_) { /* 特效出錯絕不影響戰鬥 */ }
          return res;
        };
        observed.__vfxObserved = true;
        observed.__vfxOriginal = orig;
        obj[name] = observed;
      };
      wrap(g.abilities, 'throwInteract', (res, [f]) => {
        if (res && res.kind === 'wallSlamGrab' && f) vfx.onSignatureGrab(res.tag, f, f.opp);
      });
      if (g.polarity) wrap(g.polarity, 'polarityPull', (res, [f, o]) => {
        if (res && res.kind === 'polarityPull') vfx.onMagnetPull(f, o);
      });
      wrap(g, 'applyArchetypeParryBonus', (res, [def, att]) => vfx.onParryEmblem(def, att));
      return true;
    }
    _observeTraps() {
      const st = this.game?.stasis;
      if (!st || !st.traps) return;
      const seen = this._trapSeen;
      for (const [f, tr] of seen) {
        if (st.traps.get(f) === tr) continue;
        seen.delete(f);
        // 踩中＝陷阱還有壽命就消失，而且主人身上剛多了一個鎖定（_lockTarget）
        if (!st.traps.has(f) && tr.life > 0.02 && st.locks?.has(f)) this.onTrapTrigger(tr.x, tr.y, tr.r);
      }
      for (const [f, tr] of st.traps) seen.set(f, tr);
    }
    _glyph(x, y, strokes, opt = {}) {
      if (!C.enabled || !C.geometry) return null;
      const G = this.geo.glyphs;
      if (G.length >= C.geoMaxGlyphs) G.shift();
      const gl = {
        x, y, strokes, t: -(opt.delay || 0), life: opt.life || 0.18, mode: opt.mode || 'pop',
        rot: opt.rot || 0, tag: opt.tag || '', follow: opt.follow || null, oy: opt.oy || 0,
      };
      G.push(gl);
      return gl;
    }
    _puff(x, y, vx, vy, r, life, tone, delay = 0, rise = 60) {
      if (!C.enabled || !C.geometry) return;
      const P = this.geo.puffs;
      if (P.length >= C.geoMaxPuffs) P.shift();
      const lobes = [];
      for (let i = 0; i < 3; i++) lobes.push(this._r(-0.55, 0.55), this._r(-0.4, 0.3), this._r(0.62, 1));
      P.push({ x, y, vx, vy, r, life, t: -delay, tone, lobes, rise });
    }
    _rebarAt(x, y, a) {
      if (!C.enabled || !C.geometry) return;
      const R = this.geo.rebar;
      if (R.length >= C.geoMaxRebar) R.shift();
      R.push({ x, y, a, len: this._r(14, 26), bend: this._r(-0.9, 0.9), t: 0, life: this._r(0.32, 0.46), seed: (this._rand() * 997) | 0 });
    }
    // 焦黑放射裂紋：同一處連續重擊會疊加裂紋並重新計時
    _decal(x, y, power = 1) {
      if (!C.enabled || !C.geometry || !finite(x, y)) return;
      const D = this.geo.decals;
      const near = D.find(d => Math.abs(d.x - x) < 46 && Math.abs(d.y - y) < 20);
      const addRays = (d, n) => {
        for (let i = 0; i < n && d.rays.length < 14; i++) {
          const a = this._r(0, TAU);
          d.rays.push({ a, len: this._r(26, 62) * power, br: this._r(-0.55, 0.55), bl: this._r(0.3, 0.5) });
        }
      };
      if (near) {
        near.t = 0; near.hot = 0.8; near.power = Math.min(1.8, near.power + 0.3);
        addRays(near, 3);
        return;
      }
      if (D.length >= C.geoMaxDecals) D.shift();
      const d = { x, y, t: 0, life: C.geoDecalSec, hot: 0.8, power, rays: [], smokeT: 0.2 };
      addRays(d, 6);
      D.push(d);
    }

    // ── 精準格擋：依防禦者流派閃 0.18s 專屬幾何紋章（跟著防禦者胸口）──
    onParryEmblem(def, att) {
      if (!def) return;
      const arch = def.archetype || def.ch?.archetype || '';
      const make = EMBLEMS[arch] || EMBLEMS.DEFAULT;
      this._glyph(def.x, def.y - 48, make(), {
        life: 0.18, mode: arch === 'NITRO' ? 'contract' : 'pop', follow: def, oy: -48, tag: 'parry:' + (arch || 'DEFAULT'),
      });
    }
    // ── 專屬 E 抓摔爆發 ──
    onSignatureGrab(tag, f, o) {
      if (!f || !o || !C.enabled || !C.geometry) return;
      const fc = Math.sign(o.x - f.x) || f.facing || 1;
      const ox = o.x, oy = o.y - 44, floor = this._floor(ox, oy);
      if (tag === 'THERMAL SLAM!') {
        // 赤紅蒸氣爆破：蒸氣團圍在對手外圈往外翻（不蓋住身體中心），後方白熱星芒
        for (let i = 0; i < 9; i++) {
          const a = -PI / 2 + this._r(-1.6, 1.6) + (i % 2 ? PI * 0.15 * fc : 0), d = this._r(40, 64);
          this._puff(ox + Math.cos(a) * d, oy + Math.sin(a) * d, Math.cos(a) * this._r(120, 260), Math.sin(a) * this._r(120, 240) - 60,
            this._r(20, 30), this._r(0.42, 0.62), 'steam', this._r(0, 0.04), 90);
        }
        const st = [];
        for (let i = 0; i < 10; i++) {
          const a = i * TAU / 10 + 0.15, r0 = i % 2 ? 34 : 28, r1 = i % 2 ? 58 : 76;
          st.push(S([Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1], i % 2 ? '#ff5518' : '#fffbea', i % 2 ? 3 : 4));
        }
        this._glyph(ox, oy, st, { life: 0.24, mode: 'expand', tag: tag });
        this._spray(ox, oy, -PI / 2, 1.3, 16, 520, hot, 6, floor, 520, 3);
      } else if (tag === 'POINT-BLANK BLAST!') {
        // 貼胸錐形衝擊焰：從推進胸口朝前噴的三層實心錐
        const cx = f.x + fc * 14, cy = f.y - 50, a = Math.atan2(oy - cy, (ox - cx) || fc);
        const cone = (L, w, c) => S([0, -w * 0.25, L, -w, L * 1.08, 0, L, w, 0, w * 0.25], c, 0, true, true);
        this._glyph(cx, cy, [cone(132, 46, '#ff9711'), cone(104, 30, '#ffdb32'), cone(74, 14, '#fffbea'),
          S([0, 0, 150, 0], '#fffbea', 2)], { life: 0.2, mode: 'stretch', rot: a, tag: tag });
        this._spray(cx, cy, a, 0.34, 30, 980, hot, 6, floor, 160, 3);
        for (let i = 0; i < 3; i++) this._puff(cx + Math.cos(a) * 60 * i, cy + Math.sin(a) * 60 * i, Math.cos(a) * 220, -40, 10 + i * 3, 0.4, 'steam', 0.05 + i * 0.03, 40);
      } else if (tag === 'STASIS PALM!') {
        // 掌心金色時停波紋：三圈往外推、第一圈帶鐘面刻度
        const px = ox - fc * 16, py = oy;
        for (let k = 0; k < 3; k++) {
          const st = [S(ringPts(30 + k * 6, 30), k % 2 ? '#22d3ee' : '#eab308', k ? 2 : 3)];
          if (!k) for (let i = 0; i < 12; i++) {
            const a = i * TAU / 12, r0 = i % 3 ? 24 : 19;
            st.push(S([Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * 30, Math.sin(a) * 30], i % 3 ? '#eab308' : '#fffbea', 2));
          }
          this._glyph(px, py, st, { life: 0.3, mode: 'expand', delay: k * 0.05, tag: tag });
        }
      } else if (tag === 'POLARITY BRAND!') {
        // 紅藍磁極烙印十字：烙在對手胸口，外圈一半紅一半藍
        this._glyph(ox, oy, [
          S([-22, -22, 22, 22], '#ff3255', 5), S([22, -22, -22, 22], '#2785ed', 5),
          S(polyPts(4, 15, PI / 4), '#fffbea', 2, true),
          S(ringPts(32, 14, 1, PI * 0.6, PI * 1.4), '#ff3255', 3), S(ringPts(32, 14, 1, -PI * 0.4, PI * 0.4), '#2785ed', 3),
        ], { life: 0.3, mode: 'pop', follow: o, oy: -44, tag: tag });
      }
    }
    // ── 極性磁吸：雙方之間 0.16s 藍色磁力彎曲拉力線（端點跟著兩人走）──
    onMagnetPull(f, o) {
      if (!f || !o || !C.enabled || !C.geometry) return;
      const L = this.geo.links;
      if (L.length >= 6) L.shift();
      L.push({ f, o, t: 0, life: 0.16 });
    }
    // ── 凝滯陷阱被踩中：收縮的金青色時空波紋 ──
    onTrapTrigger(x, y, r = 76) {
      for (let k = 0; k < 3; k++) {
        this._glyph(x, y, [S(ringPts(r * 1.15, 32, 0.32), k % 2 ? '#22d3ee' : '#eab308', k ? 2 : 3)],
          { life: 0.32, mode: 'implode', delay: k * 0.06, tag: 'trap' });
      }
      this._glyph(x, y - 30, [S([0, -34, 0, 34], '#fffbea', 3), S([-26, 0, 26, 0], '#22d3ee', 2)], { life: 0.2, mode: 'pop', tag: 'trap' });
    }
    // ── 撞牆／貫穿：賽璐珞煙塵翻湧＋斷裂鋼筋電火花 ──
    _geoWall(x, y, dx, dy, speed, destroyed, contact) {
      if (!C.geometry || !finite(x, y, dx, dy)) return;
      const lw = this._lastWallPuff;
      const exit = contact?.phase === 'exit';
      const px = exit && finite(contact?.exitX) ? contact.exitX : x, py = exit && finite(contact?.exitY) ? contact.exitY : y;
      // 同一處 60ms 內只翻一次，避免逐格碰撞把煙疊爆
      if (this._geoTime - lw.t < 0.06 && Math.abs(lw.x - px) < 40 && Math.abs(lw.y - py) < 40) return;
      lw.x = px; lw.y = py; lw.t = this._geoTime;
      const a = Math.atan2(dy, dx), back = exit ? a : a + PI;
      const n = Math.min(5, 2 + (destroyed | 0));
      for (let i = 0; i < n; i++) {
        const b = back + this._r(-0.9, 0.9), v = this._r(60, 170) * Math.min(1.5, 0.6 + Math.abs(speed) / 1500);
        this._puff(px, py, Math.cos(b) * v, Math.sin(b) * v - 30, this._r(24, 38), this._r(0.6, 0.95), 'smoke', i * 0.02, 40);
      }
      if (destroyed >= 1 || Math.abs(speed) > 900) {
        const m = destroyed >= 2 ? 3 : 2;
        for (let i = 0; i < m; i++) this._rebarAt(px + this._r(-8, 8), py + this._r(-10, 10), back + this._r(-0.8, 0.8));
      }
    }
    _geoCollapse(x0, x1, y0, y1) {
      if (!C.geometry) return;
      const w = x1 - x0;
      const n = Math.min(14, 6 + Math.round(w / 60));
      for (let i = 0; i < n; i++) {
        const x = x0 + w * (i + this._r(0.1, 0.9)) / n;
        this._puff(x, y1 - this._r(4, 26), this._r(-70, 70), -this._r(40, 110), this._r(38, 62), this._r(1.1, 1.7), 'smoke', this._r(0, 0.25), 60);
      }
      for (let i = 0; i < 3; i++) this._rebarAt(this._r(x0, x1), this._r(y0, y1), this._r(0, TAU));
    }
    _stepGeo(dt) {
      this._geoTime += dt;
      const g = this.geo;
      const compact = (arr) => {
        let k = 0;
        for (let i = 0; i < arr.length; i++) if (arr[i].t < arr[i].life) arr[k++] = arr[i];
        arr.length = k;
      };
      for (let i = 0; i < g.glyphs.length; i++) g.glyphs[i].t += dt;
      compact(g.glyphs);
      const drag = Math.exp(-2.4 * dt);
      for (let i = 0; i < g.puffs.length; i++) {
        const p = g.puffs[i];
        p.t += dt;
        if (p.t <= 0) continue;
        p.vx *= drag; p.vy = p.vy * drag - p.rise * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.r += dt * 6;
      }
      compact(g.puffs);
      for (let i = 0; i < g.rebar.length; i++) g.rebar[i].t += dt;
      compact(g.rebar);
      for (let i = 0; i < g.links.length; i++) g.links[i].t += dt;
      compact(g.links);
      for (let i = 0; i < g.decals.length; i++) {
        const d = g.decals[i];
        d.t += dt; d.hot = Math.max(0, d.hot - dt);
        if (d.t < d.life * 0.6 && (d.smokeT -= dt) <= 0) {
          d.smokeT = this._r(0.45, 0.8);
          const ray = d.rays[(this._rand() * d.rays.length) | 0];
          const L = ray ? ray.len * this._r(0.2, 0.7) : 0;
          this._puff(d.x + (ray ? Math.cos(ray.a) * L : 0), d.y - 3, this._r(-8, 8), -this._r(26, 44), this._r(6, 10), this._r(0.9, 1.3), 'heat', 0, 12);
        }
      }
      compact(g.decals);
      if (g.strikes) {
        for (let i = 0; i < g.strikes.length; i++) g.strikes[i].t += dt;
        compact(g.strikes);
      }
    }
    _spawnHitStrike(x, y, ang, grade, color) {
      if (!C.enabled || !C.geometry || grade < 2) return;
      const list = this.geo.strikes;
      if (list.length >= 10) list.shift();
      const life = grade >= 4 ? 0.22 : grade >= 3 ? 0.17 : 0.12;
      const radius = grade >= 4 ? 132 : grade >= 3 ? 92 : 52;
      list.push({
        x, y, ang, grade,
        col: color || '#ffd166',
        radius, t: 0, life,
        seed: (this._rand() * 9999) | 0,
      });
    }
    _drawStrike(ctx, s) {
      const k = Math.min(1, s.t / s.life);
      const pop = k < 0.18 ? (0.42 + 0.76 * (k / 0.18)) : Math.max(0, 1.18 - (k - 0.18) * 1.44);
      if (pop <= 0.04) return;
      const R = s.radius * pop;
      const tilt = (((s.seed % 11) - 5) * 0.032);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.ang);

      // 1. 日系墨弧衝擊袋（Sumi-Ink Crescent Arc：命中點後側收縮的硬邊黑墨＋白鋒半弧）
      if (k < 0.72) {
        const ak = 1 - k / 0.72;
        const arcR = s.radius * (0.42 + k * 0.48);
        const arcW = Math.max(1.5, (s.grade >= 4 ? 9.5 : s.grade >= 3 ? 7 : 4.5) * ak);
        ctx.strokeStyle = '#07070c';
        ctx.lineWidth = arcW + 4;
        ctx.beginPath(); ctx.arc(-s.radius * 0.14, 0, arcR, -PI * 0.44, PI * 0.44); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = arcW * 0.62;
        ctx.beginPath(); ctx.arc(-s.radius * 0.14, 0, arcR, -PI * 0.39, PI * 0.39); ctx.stroke();
      }

      // 2. 高壓錐形破風音爆環（grade >= 3：雙層斷裂傾斜音爆環往擊飛方向推出）
      if (s.grade >= 3) {
        const push = s.radius * (0.16 + k * 0.76);
        const rx = s.radius * (0.14 + k * 0.17);
        const ry = s.radius * (0.40 + k * 0.56);
        const w = Math.max(1.2, (s.grade >= 4 ? 7 : 4.8) * (1 - k));
        ctx.strokeStyle = '#07070c';
        ctx.lineWidth = w + 3.4;
        ctx.beginPath(); ctx.ellipse(push, 0, rx, ry, 0, -PI * 0.85, PI * 0.78); ctx.stroke();
        ctx.strokeStyle = s.col;
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.ellipse(push, 0, rx, ry, 0, -PI * 0.85, PI * 0.78); ctx.stroke();
        if (s.grade >= 4) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, w * 0.68);
          ctx.beginPath(); ctx.ellipse(push * 1.42, 0, rx * 0.70, ry * 0.74, 0, -PI * 0.72, PI * 0.86); ctx.stroke();
        }
      }

      // 3. 日系手繪傾角「作画十字閃光」（外黑墨框＋流派亮色＋純白針尖核心）
      ctx.save();
      ctx.rotate(tilt);
      const drawStar = (lenX, lenY, thick, fill, stroke) => {
        ctx.beginPath();
        ctx.moveTo(lenX * 1.28, 0); ctx.lineTo(thick, thick * 0.88);
        ctx.lineTo(0, lenY); ctx.lineTo(-thick, thick * 0.88);
        ctx.lineTo(-lenX * 0.72, 0); ctx.lineTo(-thick, -thick * 0.88);
        ctx.lineTo(0, -lenY); ctx.lineTo(thick, -thick * 0.88);
        ctx.closePath();
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 3.6; ctx.stroke(); }
        ctx.fillStyle = fill;
        ctx.fill();
      };
      drawStar(R * 1.18, R * 0.76, Math.max(3, R * 0.13), s.col, '#07070c');
      drawStar(R * 0.80, R * 0.46, Math.max(2, R * 0.075), '#ffffff', null);
      ctx.restore();

      // 4. 黒閃スパーク（Black-Flash Jagged Ink Bolts：grade >= 3 黑墨核心＋亮色電緣鋸齒閃電）
      if (s.grade >= 3 && k < 0.82) {
        const shrink = 1 - k / 0.82;
        const bolts = s.grade >= 4 ? 5 : 3;
        for (let i = 0; i < bolts; i++) {
          const a = (i - (bolts - 1) * 0.5) * 0.56 + (((s.seed + i * 23) % 11) - 5) * 0.035;
          const L = s.radius * (1.15 + (i % 2) * 0.36) * (0.45 + 0.65 * Math.min(1, k * 3.5)) * shrink;
          const ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
          const sgn1 = (i % 2 ? 1 : -1), sgn2 = -sgn1;
          const m1x = ca * L * 0.34 + nx * (11 * sgn1);
          const m1y = sa * L * 0.34 + ny * (11 * sgn1);
          const m2x = ca * L * 0.68 + nx * (9 * sgn2);
          const m2y = sa * L * 0.68 + ny * (9 * sgn2);
          // 亮色外緣
          ctx.strokeStyle = s.grade >= 4 ? s.col : '#ffffff';
          ctx.lineWidth = (s.grade >= 4 ? 7.5 : 5.5) * shrink;
          ctx.beginPath(); ctx.moveTo(-ca * L * 0.18, -sa * L * 0.18); ctx.lineTo(m1x, m1y); ctx.lineTo(m2x, m2y); ctx.lineTo(ca * L, sa * L); ctx.stroke();
          // 漆黑內芯（咒術黑閃招牌反差）
          ctx.strokeStyle = '#07070c';
          ctx.lineWidth = (s.grade >= 4 ? 3.8 : 2.6) * shrink;
          ctx.beginPath(); ctx.moveTo(-ca * L * 0.15, -sa * L * 0.15); ctx.lineTo(m1x, m1y); ctx.lineTo(m2x, m2y); ctx.lineTo(ca * L * 0.94, sa * L * 0.94); ctx.stroke();
        }
      }

      // 5. 墨飛沫菱形碎片（沿擊飛方向飛出的銳利黑墨／白光小菱片）
      if (k < 0.78) {
        const sk = 1 - k / 0.78;
        const n = s.grade >= 4 ? 7 : s.grade >= 3 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const h = ((s.seed * 31 + i * 73) % 100) / 100;
          const sa = (h - 0.5) * 1.45;
          const dist = s.radius * (0.28 + h * 0.62) * (0.4 + k * 1.25);
          const len = (s.grade >= 4 ? 18 : 12) * (0.6 + (i % 3) * 0.25) * sk;
          const wid = len * 0.26;
          ctx.save();
          ctx.translate(Math.cos(sa) * dist, Math.sin(sa) * dist);
          ctx.rotate(sa);
          ctx.fillStyle = i % 2 === 0 ? '#07070c' : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(len, 0); ctx.lineTo(0, wid); ctx.lineTo(-len * 0.55, 0); ctx.lineTo(0, -wid);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }
    _drawGeo(ctx) {
      if (!C.enabled || !C.geometry) return;
      const g = this.geo;
      ctx.save();
      try {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
        for (const d of g.decals) this._drawDecal(ctx, d);
        this._drawTraps(ctx);
        for (const p of g.puffs) this._drawPuff(ctx, p);
        for (const r of g.rebar) this._drawRebar(ctx, r);
        for (const l of g.links) this._drawLink(ctx, l);
        for (const gl of g.glyphs) if (gl.t >= 0) this._drawGlyph(ctx, gl);
        if (g.strikes) for (const s of g.strikes) this._drawStrike(ctx, s);
      } finally {
        ctx.restore();
      }
    }
    _drawGlyph(ctx, gl) {
      const k = Math.min(1, gl.t / gl.life);
      let sc = 1, sx = 1;
      if (gl.mode === 'pop') sc = k < 0.22 ? 0.6 + 0.5 * (k / 0.22) : 1.1 - 0.1 * ((k - 0.22) / 0.78);
      else if (gl.mode === 'contract') sc = 1.35 - 0.45 * easeOutQ(k);
      else if (gl.mode === 'expand') sc = 0.35 + 1.1 * easeOutQ(k);
      else if (gl.mode === 'implode') sc = 1 - 0.92 * easeInQ(k);
      else if (gl.mode === 'stretch') { sx = k < 0.3 ? 0.3 + 0.7 * (k / 0.3) : 1; sc = 1; }
      // 後半段：每條線從尾端逐截收掉（不靠透明度）
      const vis = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      if (vis <= 0.02) return;
      const x = gl.follow ? gl.follow.x : gl.x, y = gl.follow ? gl.follow.y + gl.oy : gl.y;
      ctx.save();
      ctx.translate(x, y);
      if (gl.rot) ctx.rotate(gl.rot);
      ctx.scale(sc * sx, sc);
      const inv = 1 / Math.max(0.2, sc);
      for (const s of gl.strokes) strokeOf(ctx, s, vis, inv);
      ctx.restore();
    }
    _drawPuff(ctx, p) {
      if (p.t < 0) return;
      const k = p.t / p.life;
      const f = k < 0.2 ? 0.55 + 2.25 * k : 1 - Math.pow((k - 0.2) / 0.8, 1.6);
      if (f <= 0.04) return;
      const tone = PUFF_TONES[p.tone] || PUFF_TONES.smoke, r = p.r * f, L = p.lobes;
      // 暗面整團 → 亮面往左上偏 → 一點高光：硬邊雙色賽璐珞
      ctx.fillStyle = tone[0];
      for (let i = 0; i < 9; i += 3) { ctx.beginPath(); ctx.arc(p.x + L[i] * r, p.y + L[i + 1] * r, r * L[i + 2], 0, TAU); ctx.fill(); }
      ctx.fillStyle = tone[1];
      for (let i = 0; i < 9; i += 3) { ctx.beginPath(); ctx.arc(p.x + L[i] * r - r * 0.26, p.y + L[i + 1] * r - r * 0.3, r * L[i + 2] * 0.56, 0, TAU); ctx.fill(); }
      if (k < 0.55) {
        ctx.fillStyle = tone[2];
        ctx.beginPath(); ctx.arc(p.x + L[0] * r - r * 0.32, p.y + L[1] * r - r * 0.36, r * 0.22, 0, TAU); ctx.fill();
      }
    }
    _drawRebar(ctx, r) {
      const k = r.t / r.life, len = r.len * (k < 0.15 ? k / 0.15 : 1);
      const a2 = r.a + r.bend;
      const mx = r.x + Math.cos(r.a) * len * 0.55, my = r.y + Math.sin(r.a) * len * 0.55;
      const tx = mx + Math.cos(a2) * len * 0.45, ty = my + Math.sin(a2) * len * 0.45;
      const bar = [r.x, r.y, mx, my, tx, ty];
      strokeOf(ctx, S(bar, '#69475b', 3), 1, 1);
      // 電光：每 25ms 換一次形狀的鋸齒，最後 30% 只剩零星閃一下
      const frame = ((r.t * 40) | 0) + r.seed;
      if (k > 0.7 && frame % 2) return;
      let s = frame * 9301 + 49297;
      const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      const pts = [tx, ty];
      let x = tx, y = ty;
      for (let i = 0; i < 4; i++) {
        const b = a2 + (rnd() - 0.5) * 2.2, d = 5 + rnd() * 7;
        x += Math.cos(b) * d; y += Math.sin(b) * d; pts.push(x, y);
      }
      strokeOf(ctx, S(pts, '#30faff', 2), 1, 1);
      ctx.fillStyle = '#fffbea';
      ctx.fillRect(tx - 1.5, ty - 1.5, 3, 3);
    }
    _drawLink(ctx, l) {
      const f = l.f, o = l.o, k = l.t / l.life;
      const ax = o.x, ay = o.y - 44, bx = f.x, by = f.y - 48;
      const dx = bx - ax, dy = by - ay, n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n;
      const flow = (k * 14) | 0;
      for (const [bend, col, w] of [[-26, '#406aff', 2.5], [0, '#30faff', 3], [26, '#406aff', 2.5]]) {
        const b = bend * (1 - k * 0.6) + (bend === 0 ? 10 * Math.sin(k * PI) : 0);
        const cx = (ax + bx) / 2 + nx * b, cy = (ay + by) / 2 + ny * b;
        const N = 16;
        let px = ax, py = ay;
        for (let i = 1; i <= N; i++) {
          const t = i / N, u = 1 - t;
          const qx = u * u * ax + 2 * u * t * cx + t * t * bx, qy = u * u * ay + 2 * u * t * cy + t * t * by;
          // 虛線往施術者方向流動＝被拉過去的方向感
          if ((i + flow) % 3 !== 0) strokeOf(ctx, S([px, py, qx, qy], col, w), 1, 1);
          px = qx; py = qy;
        }
      }
    }
    _drawTraps(ctx) {
      const st = this.game?.stasis;
      if (!st || !st.traps || !st.traps.size) return;
      const T = this.game.time || this._geoTime;
      for (const tr of st.traps.values()) {
        const n = tr.life < 0.5 ? Math.max(0, Math.round((12 * tr.life) / 0.5)) : 12;
        const R = tr.r * 0.56, sy = 0.28, rot = -(tr.rot || 0) * 0.6;
        for (let i = 0; i < n; i++) {
          const a = rot + (i * TAU) / 12, ca = Math.cos(a), sa = Math.sin(a);
          const major = i % 3 === 0, r0 = R * (major ? 0.7 : 0.84);
          const glow = Math.sin(T * 6 + i * 1.7) > 0.55;
          const col = glow ? '#fffbea' : major ? '#eab308' : '#fde68a';
          const x0 = tr.x + ca * r0, y0 = tr.y + sa * r0 * sy, x1 = tr.x + ca * R, y1 = tr.y + sa * R * sy;
          if (major) {
            // 羅馬數字式雙槓刻度（XII／III／VI／IX 的意象）
            const ox = -sa * 2.2, oy = ca * 2.2 * sy;
            strokeOf(ctx, S([x0 + ox, y0 + oy, x1 + ox, y1 + oy], col, 1.6), 1, 1);
            strokeOf(ctx, S([x0 - ox, y0 - oy, x1 - ox, y1 - oy], col, 1.6), 1, 1);
          } else {
            strokeOf(ctx, S([x0, y0, x1, y1], col, 1.2), 1, 1);
          }
        }
      }
    }
    _drawDecal(ctx, d) {
      const k = d.t / d.life;
      const shrink = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      if (shrink <= 0.02) return;
      const sy = 0.24, P = d.power;
      // 焦黑中心
      if (k < 0.85) {
        ctx.fillStyle = '#171225';
        ctx.beginPath(); ctx.ellipse(d.x, d.y - 1, 16 * P * shrink, 4.2 * P * shrink, 0, 0, TAU); ctx.fill();
      }
      const hot = d.hot > 0;
      for (const ray of d.rays) {
        const L = ray.len * shrink;
        const ex = d.x + Math.cos(ray.a) * L, ey = d.y - 1 + Math.sin(ray.a) * L * sy;
        const bx = d.x + Math.cos(ray.a) * L * 0.6, by = d.y - 1 + Math.sin(ray.a) * L * 0.6 * sy;
        const ba = ray.a + ray.br, bl = L * ray.bl;
        const pts = [d.x, d.y - 1, bx, by, ex, ey];
        ctx.lineWidth = 3; ctx.strokeStyle = '#120f21';
        line(ctx, pts);
        line(ctx, [bx, by, bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl * sy]);
        if (hot) { ctx.lineWidth = 1.2; ctx.strokeStyle = '#ff5518'; line(ctx, pts); }
      }
    }
    _rand() {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }
    _r(lo, hi) {
      return lo + (hi - lo) * this._rand();
    }
    _pick(a) {
      return a[(this._rand() * a.length) | 0];
    }
    _n(n) {
      return Math.round(n * Math.min(1.5, Math.max(0, C.density)) * this.quality);
    }
    _accent(s) {
      if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) return 10;
      const i = this.colors.indexOf(s);
      if (i >= 0) return i;
      if (this.colors.length >= this.head.length) return 10;
      return this.colors.push(s) - 1;
    }
    _floor(x, y) {
      const w = this.game?.world,
        level = w?.surfaceY?.(x, y + 1) ?? w?.groundY;
      return Number.isFinite(level) ? Math.max(y, level) : y + 90;
    }
    // Ring buffer overwrites the oldest live particle in constant time.
    _put(x, y, vx, vy, size, color, life, drag, gravity, floor = Infinity, delay = 0) {
      const n = this.items.length;
      if (!n) return;
      const p = this.items[(this.first + this.count) % n];
      if (this.count === n) this.first = (this.first + 1) % n;
      else this.count++;
      p.x = x;
      p.y = y;
      p.vx = vx * C.speed;
      p.vy = vy * C.speed;
      p.size = size;
      // Stable variants and glints never consume gameplay or trajectory randomness.
      const stamp = Math.abs(Math.round(vx * 17 + vy * 31 + size * 13));
      const alternate = tones[color];
      p.color = alternate !== undefined && stamp % 3 === 0 ? alternate : color;
      p.shine = stamp % 5 === 0 && color >= 9 && (color < 15 || color >= 24);
      p.star = stamp % 25 === 0 && size >= 5;
      p.life = life * C.life;
      p.age = -delay;
      p.drag = drag;
      p.gravity = gravity * C.gravity;
      p.floor = floor;
      p.bounces = 0;
    }
    // Short groups share an axis. Each square has its own speed and expiry,
    // leaving empty lanes between jets and a clear centre after the first beat.
    _burst(x, y, r, a, spread, n, accent, floor, jet = false) {
      const rays = Math.max(4, Math.round(Math.sqrt(n) * 1.13));
      for (let j = 0; j < rays; j++) {
        const angle = a + C.spread * spread * ((2 * (j + this._r(0.14, 0.86))) / rays - 1);
        const reach = this._r(0.78, 1.34) * (j % 4 === 0 ? 1.22 : 1);
        const count = Math.ceil((n - j) / rays),
          drag = this._r(3.5, 5.2),
          gravity = this._r(490, 980);
        const delay = this._r(0, 0.012);
        for (let i = 0; i < count; i++) {
          const u = (i + this._rand() * 0.58) / count;
          const b = angle + this._r(-1, 1) * (0.13 - 0.105 * u);
          const v = r * reach * (3.25 + u * 7.9);
          const col =
            u > 0.85
              ? 14
              : u > 0.65
                ? this._pick([12, 13, 14])
                : u > 0.36
                  ? this._pick([10, 11, 12])
                  : this._pick([9, 10, accent]);
          const size = r * (0.025 + 0.079 * (1 - u)) * this._r(0.52, 1.35);
          this._put(
            x,
            y,
            Math.cos(b) * v,
            Math.sin(b) * v - (jet ? 0 : 45),
            size,
            col,
            this._r(0.31, 0.79),
            drag,
            gravity,
            floor,
            delay,
          );
        }
      }
      if (!C.reducedFlash)
        for (let i = 0; i < this._n(Math.min(18, n * 0.12)); i++) {
          const b = a + this._r(-spread, spread),
            v = r * this._r(2, 9);
          this._put(
            x,
            y,
            Math.cos(b) * v,
            Math.sin(b) * v,
            r * this._r(0.04, 0.12),
            31,
            this._r(0.032, 0.061),
            3,
            0,
          );
        }
    }
    _spray(x, y, a, spread, n, v, palette, size, floor, gravity = 1250, drag = 1.6, delay = 0) {
      for (let i = 0; i < this._n(n); i++) {
        const b = a + this._r(-spread, spread),
          s = v * this._r(0.32, 1.18);
        this._put(
          x,
          y,
          Math.cos(b) * s,
          Math.sin(b) * s,
          this._r(0.28, 1.3) * size,
          this._pick(palette),
          this._r(0.23, 0.72),
          drag,
          gravity,
          floor,
          delay + this._r(0, 0.025),
        );
      }
    }
    _ground(x, y, r, n) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < this._n(n); i++) {
          const u = this._rand(),
            s = r * (2.1 + u * 8),
            h = this._r(0.24, 1.1);
          this._put(
            x,
            y - 3,
            side * s,
            -r * h * (1.7 - u),
            this._r(3, 17),
            this._pick(dust),
            this._r(0.26, 0.63),
            7,
            320,
            y,
            this._r(0, 0.034),
          );
        }
        this._spray(x, y - 2, side > 0 ? -0.44 : PI + 0.44, 0.41, n * 0.36, r * 4, rock, 7, y);
      }
    }
    onHit(x, y, dirX, dirY, grade, color, archetype) {
      if (!C.enabled || !finite(x, y, dirX, dirY, grade)) return;
      const a = Math.atan2(dirY, dirX),
        accent = this._accent(color),
        floor = this._floor(x, y);
      // 滿級重擊打在地板附近：焦黑放射裂紋（普攻不加任何東西）
      if (grade >= 4 && floor - y < 132) this._decal(x, floor, 1);
      if (grade >= 2) this._spawnHitStrike(x, y, a, grade, color);
      if (grade <= 1) {
        for (let i = 0; i < this._n(10); i++) {
          const b = a + this._r(-0.8, 0.8),
            v = this._r(190, 630);
          this._put(
            x,
            y,
            Math.cos(b) * v,
            Math.sin(b) * v,
            this._r(3, 7),
            this._pick([accent, 12, 14]),
            this._r(0.06, 0.15),
            5,
            95,
          );
        }
        this._spray(x, floor - y < 72 ? floor - 2 : y, -PI / 2, 1.45, 3, 92, dust, 4, floor, 210, 6);
        return;
      }
      const signature = grade >= 3 && archetype && ImpactVfx.effects.find((e) => e[6] === archetype);
      if (signature) {
        this.onElement(signature[1], x, y, dirX, dirY, grade >= 4 ? 1.35 : 1);
        this._spray(x, y, a + PI, 0.9, 12, 410, signature[4], 7, floor, 420, 4);
        if (grade >= 4 && floor - y < 132) this._ground(x, floor, 142, 12);
        return;
      }
      const full = grade >= 4,
        r = full ? 142 : grade >= 3 ? 108 : 75;
      this._burst(x, y, r, a, 1.1, this._n(full ? 103 : grade >= 3 ? 72 : 42), accent, floor);
      this._spray(x, y, a + PI, 0.96, full ? 19 : 9, r * 4, [accent, 11, 14, 3], 7, floor, 640, 4);
      this._spray(x, y, a, 0.73, full ? 20 : 9, r * 5, dust, 12, floor, 310, 7);
      if (full && floor - y < 132) this._ground(x, floor, r, 12);
    }
    onExplosion(x, y, radius, kind, color, direction = null) {
      if (!C.enabled || !finite(x, y, radius) || radius <= 0) return;
      this.game?.stage?.emit('blast', x, y, Math.min(1.4, radius / 130), color || '#ff923d');
      radius *= C.core;
      const r = Math.min(radius, 360),
        jet = kind === 'jet',
        gas = kind === 'gas',
        floor = this._floor(x, y);
      const a = jet && finite(direction?.x, direction?.y) ? Math.atan2(direction.y, direction.x) : -PI / 2;
      this._burst(
        x,
        y,
        r,
        a,
        jet ? 0.4 : PI,
        this._n(gas ? 241 : jet ? 65 : kind === 'overload' ? 168 : 153),
        this._accent(color),
        floor,
        jet,
      );
      // Delayed soot starts outside the origin. No solid fireball or smoke sprite.
      for (let i = 0; i < this._n(gas ? 46 : jet ? 10 : 24); i++) {
        const b = a + this._r(jet ? -0.38 : -1.39, jet ? 0.38 : 1.39),
          d = r * this._r(0.37, 0.83);
        this._put(
          x + Math.cos(b) * d,
          y + Math.sin(b) * d,
          Math.cos(b) * r * 0.65,
          -this._r(45, 138),
          this._r(0.028, 0.094) * r,
          this._pick(smoke),
          this._r(0.24, 0.53),
          2,
          -28,
          Infinity,
          this._r(0.14, 0.29),
        );
      }
      if (gas) this._ground(x, floor, r, 18);
    }
    onWallCrash(x, y, dx, dy, speed, destroyed, contact = null) {
      if (!C.enabled || !finite(x, y, dx, dy, speed, destroyed)) return;
      this._geoWall(x, y, dx, dy, speed, destroyed, contact);
      const a = Math.atan2(dy, dx),
        v = Math.min(1700, 380 + Math.abs(speed) * 0.4),
        exit = contact?.phase === 'exit';
      if (!exit) {
        this._spray(x, y, a + PI, 1.15, 36, v * 0.58, dust, 10, this._floor(x, y), 630, 5);
        this._spray(x, y, a + PI, 0.93, 14, v * 0.45, rock, 8, this._floor(x, y));
      }
      if (contact?.phase === 'entry' || (!exit && destroyed < 2 && !finite(contact?.exitX, contact?.exitY)))
        return;
      const ex = contact?.exitX ?? x + (exit ? 0 : 24 * Math.cos(a)),
        ey = contact?.exitY ?? y + (exit ? 0 : 24 * Math.sin(a));
      const floor = this._floor(ex, ey);
      this._spray(ex, ey, a, 0.56, 53, v, rock, 17, floor);
      this._spray(ex, ey, a, 0.72, 44, v * 1.24, glass, 6, floor);
      this._spray(ex, ey, a, 0.46, 28, v * 0.85, dust, 11, floor, 540, 5);
    }
    onGroundSmash(x, y, speed) {
      if (!C.enabled || !finite(x, y, speed)) return;
      const r = Math.min(265, 93 + Math.abs(speed) * 0.066);
      this._decal(x, y, Math.min(1.4, Math.max(0.6, Math.abs(speed) / 1400)));
      for (let i = 0; i < 3; i++) this._puff(x + this._r(-40, 40), y - 10, this._r(-90, 90), -this._r(50, 120), this._r(20, 30), this._r(0.55, 0.85), 'smoke', i * 0.03, 30);
      this._ground(x, y, r, 40);
      this._spray(x, y, -PI / 2, 1.18, 30, r * 3.2, rock, 11, y);
      this._spray(x, y, -PI / 2, 1.45, 21, r * 4, [5, 6, 13, 14], 5, y);
    }
    onBuildingCollapse(box) {
      if (!C.enabled || !box) return;
      const { x0, x1, y0, y1 } = box;
      if (!finite(x0, x1, y0, y1) || x1 <= x0 || y1 <= y0) return;
      const w = x1 - x0,
        h = y1 - y0,
        x = (x0 + x1) / 2;
      this._geoCollapse(x0, x1, y0, y1);
      for (let i = 0; i < this._n(210); i++) {
        const u = this._rand(),
          v = this._rand(),
          big = i % 5 === 0;
        this._put(
          x0 + w * u,
          y0 + h * v,
          (u - 0.5) * this._r(60, 490),
          this._r(-80, 320),
          big ? this._r(14, 30) : this._r(3, 12),
          this._pick(i % 7 === 0 ? glass : rock),
          this._r(0.55, 1.12),
          1.3,
          1850,
          y1,
          (1 - v) * 0.12,
        );
      }
      this._ground(x, y1, Math.min(320, w * 0.68 + 73), 46);
      for (let i = 0; i < this._n(62); i++) {
        this._put(
          this._r(x0, x1),
          y1 - 6,
          this._r(-130, 130),
          -this._r(130, Math.min(990, h * 2 + 140)),
          this._r(6, 22),
          this._pick(dust),
          this._r(0.35, 0.84),
          4,
          105,
          y1,
          this._r(0.03, 0.22),
        );
      }
      for (let i = 0; i < 3; i++)
        this._spray(this._r(x0, x1), this._r(y0, y1), -PI / 2, PI, 10, 560, arc, 5, y1, 700, 2, i * 0.088);
    }
    update(dt) {
      if (!C.enabled) {
        this.count = 0;
        return;
      }
      if (!(dt > 0 && Number.isFinite(dt))) return;
      if (!this._hooked) this.installHooks();
      this._observeTraps();
      this._stepGeo(dt);
      this.mean += (Math.min(0.08, dt) - this.mean) * 0.065;
      if (!C.adaptive) this.quality = 1;
      else if (this.mean > 0.021) this.quality = Math.max(0.35, this.quality - dt * 1.6);
      else if (this.mean < 0.018) this.quality = Math.min(1, this.quality + dt * 0.27);
      const n = this.items.length;
      let keep = 0;
      for (let i = 0; i < this.count; i++) {
        const idx = (this.first + i) % n,
          p = this.items[idx];
        p.age += dt;
        if (p.age >= p.life) continue;
        const h = Math.min(dt, Math.max(0, p.age));
        if (h) {
          const drag = Math.exp(-p.drag * h),
            d = p.drag ? (1 - drag) / p.drag : h;
          p.x += p.vx * d;
          p.y += p.vy * d + 0.5 * p.gravity * h * h;
          p.vx *= drag;
          p.vy = p.vy * drag + p.gravity * h;
          if (p.y >= p.floor && p.vy > 0) {
            p.y = p.floor;
            if (p.bounces++ >= 2 || p.vy < 60) {
              p.vx = p.vy = p.gravity = 0;
              p.life = Math.min(p.life, p.age + 0.12);
            } else {
              p.vy *= -0.39;
              p.vx *= 0.72;
            }
          }
        }
        const dst = (this.first + keep++) % n;
        if (dst !== idx) {
          this.items[idx] = this.items[dst];
          this.items[dst] = p;
        }
      }
      this.count = keep;
    }
    drawWorld(ctx, view) {
      this._drawGeo(ctx);
      if (!C.enabled || !this.count) return;
      const m = ctx.getTransform(),
        scale = Math.hypot(m.a, m.b),
        dpr = scale / Math.max(0.001, view?.scale || 1);
      const unit = Math.max(1, Math.round(C.pixelSize * dpr)),
        W = ctx.canvas.width,
        H = ctx.canvas.height;
      let lights = 0;
      const shine = C.highlights && !C.reducedFlash,
        limit = Math.round(this.glints.length * this.quality);
      this.head.fill(-1);
      for (let i = 0; i < this.count; i++) {
        const idx = (this.first + i) % this.items.length,
          p = this.items[idx];
        if (p.age < 0) continue;
        const t = p.age / p.life;
        const size = Math.max(unit, unit * Math.round((p.size * scale * Math.min(1, (1 - t) * 1.65)) / unit));
        // Snap edges to backing pixels only. Motion is never quantised to a sprite frame.
        p.left = Math.round(m.a * p.x + m.c * p.y + m.e - size * 0.5);
        p.top = Math.round(m.b * p.x + m.d * p.y + m.f - size * 0.5);
        p.width = size;
        if (p.left >= W || p.top >= H || p.left + size <= 0 || p.top + size <= 0) continue;
        if (shine && p.shine && t < 0.63 && lights < limit) this.glints[lights++] = idx;
        this.next[idx] = this.head[p.color];
        this.head[p.color] = idx;
      }
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = 'none';
        ctx.shadowColor = 'transparent';
        for (let col = 0; col < this.colors.length; col++) {
          if (this.head[col] < 0) continue;
          ctx.fillStyle = this.colors[col];
          for (let i = this.head[col]; i >= 0; i = this.next[i]) {
            const p = this.items[i];
            ctx.fillRect(p.left, p.top, p.width, p.width);
          }
        }
        // One opaque top-edge pixel, with short four-point glints on selected leading shards.
        ctx.fillStyle = '#ffffff';
        for (let j = 0; j < lights; j++) {
          const p = this.items[this.glints[j]],
            x = p.left + (p.vx >= 0 ? p.width - unit : 0),
            y = p.top;
          ctx.fillRect(x, y, unit, unit);
          if (p.star && p.age < 0.16) {
            ctx.fillRect(x - unit, y, unit, unit);
            ctx.fillRect(x + unit, y, unit, unit);
            ctx.fillRect(x, y - unit, unit, unit);
            ctx.fillRect(x, y + unit, unit, unit);
          }
        }
      } finally {
        ctx.restore();
      }
    }
    // Kept for drop-in compatibility. No screen effects in the solid edition.
    drawScreen(ctx, W, H) {}
  }
  ImpactVfx.CONFIG = C;
  root.IMPACT_VFX_CONFIG = C;
  root.ImpactVfx = ImpactVfx;
})(typeof window !== 'undefined' ? window : globalThis);
/* 接線：game.js 在命中、撞牆、砸地與倒樓觸發，重開 reset，每幀 update(實秒)。
renderer.js 在角色後方 drawWorld，純色版 drawScreen 留空。
nitro.js 與 abilities.js 觸發 onExplosion，各技能依 effects 代號呼叫 onElement。 */
