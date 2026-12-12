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
    pixelSize: 3,
    adaptive: true,
    reducedFlash: false,
    highlights: true,
    seed: 45173,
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
      p.vx = vx;
      p.vy = vy;
      p.size = size;
      // Stable variants and glints never consume gameplay or trajectory randomness.
      const stamp = Math.abs(Math.round(vx * 17 + vy * 31 + size * 13));
      const alternate = tones[color];
      p.color = alternate !== undefined && stamp % 3 === 0 ? alternate : color;
      p.shine = stamp % 5 === 0 && color >= 9 && (color < 15 || color >= 24);
      p.star = stamp % 25 === 0 && size >= 5;
      p.life = life;
      p.age = -delay;
      p.drag = drag;
      p.gravity = gravity;
      p.floor = floor;
      p.bounces = 0;
    }
    // Short groups share an axis. Each square has its own speed and expiry,
    // leaving empty lanes between jets and a clear centre after the first beat.
    _burst(x, y, r, a, spread, n, accent, floor, jet = false) {
      const rays = Math.max(4, Math.round(Math.sqrt(n) * 1.13));
      for (let j = 0; j < rays; j++) {
        const angle = a + spread * ((2 * (j + this._r(0.14, 0.86))) / rays - 1);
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
