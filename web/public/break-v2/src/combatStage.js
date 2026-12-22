// View-only layer. World and fighter objects remain owned by the simulation.
(function (root) {
  'use strict';
  const motion = root.OverdriveMotionVFX.MOTION_VFX_CONFIG;
  const particles = root.IMPACT_VFX_CONFIG;
  const storageKey = 'break-v2.studio.1';
  const ranges = {
    density: [0.35, 1.5, 0.05, 1, '粒子密度'],
    pixelSize: [1, 6, 1, 3, '像素尺寸'],
    speed: [0.3, 2, 0.05, 1, '初速'],
    gravity: [0.1, 2.5, 0.1, 1, '重力'],
    life: [0.4, 1.7, 0.05, 1, '壽命'],
    spread: [0.25, 1.7, 0.05, 1, '擴散角度'],
    core: [0.3, 2, 0.1, 1, '爆心尺度'],
    blend: [0, 1, 0.05, 0.68, '流派姿態'],
    shoulder: [0.65, 1.45, 0.05, 1, '肩寬'],
    lean: [-20, 20, 1, 0, '軀幹前傾 °'],
    elbow: [-30, 30, 1, 0, '前臂角度 °'],
    perspective: [0.6, 1.6, 0.05, 1, '前臂透視'],
    compress: [0.06, 0.24, 0.01, 0.14, '蓄勢時間'],
    extend: [0.26, 0.6, 0.01, 0.36, '爆發峰值'],
    overshoot: [0, 0.3, 0.01, 0.12, '過衝'],
    rebound: [0, 0.25, 0.01, 0.09, '收招回彈'],
    smearWidth: [3, 22, 1, 11, '弧光寬度'],
    city: [0, 1.5, 0.1, 1, '城市反應'],
    finish: [0, 1, 0.1, 1, '終結特寫'],
  };
  const defaults = Object.fromEntries(Object.entries(ranges).map(([k, v]) => [k, v[3]]));
  const slots = { primary: 10, dark: 8, light: 14, ember: 11 };
  for (const [k, i] of Object.entries(slots)) defaults[k] = particles.palette[i];
  const settings = { ...defaults };
  const clamp01 = (n) => Math.max(0, Math.min(1, n));
  function apply(values, fx) {
    for (const k of Object.keys(defaults)) {
      const v = values?.[k],
        r = ranges[k];
      if (r && Number.isFinite(v)) settings[k] = Math.max(r[0], Math.min(r[1], v));
      if (!r && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) settings[k] = v;
    }
    for (const k of ['density', 'pixelSize', 'speed', 'gravity', 'life', 'spread', 'core'])
      particles[k] = settings[k];
    for (const k of ['compress', 'extend', 'overshoot', 'rebound']) motion.beats[k] = settings[k];
    motion.smearWidth = settings.smearWidth;
    for (const [k, i] of Object.entries(slots)) {
      particles.palette[i] = settings[k];
      if (fx) fx.colors[i] = settings[k];
    }
  }
  function load() {
    try {
      return JSON.parse(localStorage.getItem(storageKey)) || {};
    } catch {
      return {};
    }
  }
  apply(load());
  function sync(v) {
    apply(v, root.BTL2?.impactVfx);
    for (const id of ['f2Density', 'f2DensityVal']) {
      const el = document.getElementById(id);
      if (el) el.value = settings.density;
    }
  }
  root.addEventListener('storage', (e) => {
    if (e.key === storageKey) sync({ ...defaults, ...load() });
  });
  function tune(vis, pose, weight, fc) {
    const J = vis.J;
    for (const [key, to] of Object.entries(pose.J)) {
      const from = J[key];
      if (!from) continue;
      J[key] = { x: from.x + (to.x - from.x) * weight, y: from.y + (to.y - from.y) * weight };
    }
    const shift = fc * Math.tan((settings.lean * Math.PI) / 180) * (J.hip.y - J.neck.y) * weight;
    for (const k of ['head', 'neck', 'shF', 'shN', 'ef', 'en', 'hf', 'hn']) if (J[k]) J[k].x += shift;
    const angle = ((fc * settings.elbow * Math.PI) / 180) * weight;
    for (const side of ['f', 'n']) {
      const e = J['e' + side],
        h = J['h' + side];
      if (!h || !e) continue;
      const x = h.x - e.x,
        y = h.y - e.y;
      h.x = e.x + x * Math.cos(angle) + y * Math.sin(angle);
      h.y = e.y + y * Math.cos(angle) - x * Math.sin(angle);
    }
    vis.shoulderWidthScale = 1 + (pose.shoulderScale * settings.shoulder - 1) * weight;
    vis.forearm = {};
    for (const k of ['n', 'f'])
      vis.forearm[k] = 1 + (pose.forearmScale[k] * settings.perspective - 1) * weight;
  }
  function line(c, x, y, X, Y, color, width = 1) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  }
  function ring(c, x, y, r, ratio, color, width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.ellipse(x, y, r, r * ratio, 0, 0, Math.PI * 2);
    c.stroke();
  }
  class CombatStage {
    constructor(g) {
      this.g = g;
      this.reset();
    }
    reset() {
      this.events = [];
      this.actors = new WeakMap();
      this.time = 0;
      this.finish = null;
      this.terrain = new Map();
      this.fps = 60;
      this.drawMs = 0;
      this.rebuilt = [];
    }
    actor(f) {
      if (!this.actors.has(f))
        this.actors.set(f, {
          ground: f.onGround,
          vx: f.vx,
          vy: f.vy,
          land: -10,
          brake: -10,
          hurt: -10,
          lastTrail: 0,
        });
      return this.actors.get(f);
    }
    emit(kind, x, y, power, color, extra = {}) {
      if (!Number.isFinite(x + y)) return;
      if (this.events.length >= 48) this.events.shift();
      this.events.push({ kind, x, y, power, color, age: 0, life: 0.38, ...extra });
    }
    hit(f, x, y, dx, dy, grade, col) {
      const a = this.actor(f);
      a.hurt = this.time;
      a.dx = dx;
      a.dy = dy;
      a.zone = y < f.y - 63 ? 'head' : y < f.y - 34 ? 'chest' : 'low';
      a.power = grade >= 3 ? 1 : grade >= 2 ? 0.65 : 0.26;
      if (grade >= 2) this.emit('hit', x, y, a.power, col, { dx, dy });
      if (this.g.mode === 'ko' && f.ko) this.finish = { x, y, col, at: this.time };
    }
    collapse(box) {
      const { x0, x1, y0, y1 } = box;
      this.emit('collapse', (x0 + x1) / 2, y1, 1, '#ffba68', { x0, x1, y0, y1, life: 1.55 });
    }
    restore(x, y, cell) {
      if (this.rebuilt.length >= 64) this.rebuilt.shift();
      this.rebuilt.push({ x, y, cell, at: this.time });
    }
    begin(dt) {
      this.start = performance.now();
      this.time += dt;
      const now = this.time;
      let n = 0;
      for (const e of this.events) {
        e.age += dt;
        if (e.age >= e.life) continue;
        this.events[n++] = e;
      }
      this.events.length = n;
      for (const f of this.g.fighters) {
        const a = this.actor(f);
        if (!a.ground && f.onGround && a.vy > 90) {
          a.land = now;
          this.emit('land', f.x, f.y, Math.min(1, a.vy / 650), '#ffa464', { life: 0.22 });
        }
        if (Math.abs(a.vx) > 300 && a.vx * f.vx <= 0) {
          a.brake = now;
          a.sign = Math.sign(a.vx);
        }
        a.vx = f.vx;
        a.vy = f.vy;
        a.ground = f.onGround;
        if (f.launched && Math.abs(f.vx) > 650 && now - a.lastTrail > 0.04) {
          a.lastTrail = now;
          const floor = this.g.world.surfaceY(f.x, f.y - 14);
          if (Math.abs(floor - f.y) < 31)
            this.emit('scrape', f.x, floor, 0.8, f.ch.color, { dir: Math.sign(f.vx), life: 0.32 });
        }
      }
    }
    pose(f, vis, pose) {
      if (vis.isJCombo || vis.limbs) return;
      const a = this.actor(f),
        J = (vis.J = { ...vis.J }),
        now = this.time;
      if (
        pose &&
        !vis.isJCombo &&
        !vis.limbs &&
        !f.launched &&
        !f.ko &&
        ['idle', 'run', 'chargeAttack', 'chargeSkill', 'dodge', 'chase', 'skill'].includes(f.state)
      ) {
        tune(vis, pose, settings.blend, f.facing);
      }
      if (f.launched && !f.ko) {
        const roll = Math.sin((f.stT || 0) * 13) * Math.min(0.24, Math.abs(f.vx) / 8000) * Math.sign(f.vx);
        const co = Math.cos(roll),
          si = Math.sin(roll),
          pivot = J.hip;
        for (const key of Object.keys(J)) {
          const x = J[key].x - pivot.x,
            y = J[key].y - pivot.y;
          J[key] = { x: pivot.x + x * co - y * si, y: pivot.y + x * si + y * co };
        }
      }
      const won = this.g.mode === 'ko' && this.g.winner === f;
      const shrug = f.state === 'idle' && f.stT > 3 ? Math.max(0, Math.sin((f.stT - 3) * 2)) ** 6 : 0;
      if (won || shrug) {
        const amount = won ? clamp01((this.g.koT - 0.35) * 3) : shrug * 0.45;
        const far = ['SUMMONER', 'ANCHOR', 'PRISM', 'STASIS'].includes(f.ch.archetype);
        const elbow = far ? 'ef' : 'en',
          hand = far ? 'hf' : 'hn',
          sh = far ? J.shF : J.shN;
        const reach = far ? 18 : 8;
        for (const [key, x, y] of [
          [elbow, reach, -9],
          [hand, reach + 3, -25],
        ]) {
          const pt = J[key];
          J[key] = { x: pt.x + (sh.x + x * f.facing - pt.x) * amount, y: pt.y + (sh.y + y - pt.y) * amount };
        }
      }
      const hit = clamp01(1 - (now - a.hurt) / 0.2) ** 2;
      const land = clamp01(1 - (now - a.land) / 0.21);
      const brake = clamp01(1 - (now - a.brake) / 0.2);
      const fMaxHp = (typeof getFighterConfig === 'function' ? getFighterConfig(f, this.g) : this.g.tune).combat.hp;
      const low = f.hp < fMaxHp * 0.24 && f.state === 'idle';
      const breath = low ? 3 + 2 * Math.sin(now * 10) : 0;
      const x = (a.sign || 0) * brake * brake * 9;
      vis.centrifugalWhip += x * f.facing * 1.3;
      const dip = land * Math.sin(land * Math.PI) * 9;
      for (const key of Object.keys(J)) {
        const q = J[key],
          upper = ['head', 'neck', 'shN', 'shF', 'hn', 'hf', 'en', 'ef'].includes(key);
        let weight = upper ? 1 : key === 'hip' ? 0.72 : key[0] === 'k' ? 0.3 : 0;
        if (!weight) continue;
        let kick = 0;
        if (hit)
          kick =
            hit *
            a.power *
            (a.zone === 'head'
              ? key === 'head'
                ? 12
                : 3
              : a.zone === 'low'
                ? key === 'hip'
                  ? 9
                  : -3
                : upper
                  ? 8
                  : 2);
        J[key] = {
          x: q.x + weight * (x + breath * f.facing) + kick * (a.dx || 0),
          y: q.y + weight * (dip + breath) + kick * (a.dy || 0),
        };
      }
      if (hit) {
        vis.squashX *= 1 - 0.09 * hit * a.power;
        vis.squashY *= 1 + 0.06 * hit * a.power;
      }
    }
    // Cache visible 12x12 terrain blocks. Geometry, rim and damage changes are
    // sampled from the existing grid. A shaking block uses the live renderer.
    terrainLayer(ctx, w, c0, c1, r0, r1, paint) {
      const span = 12,
        side = span * w.cell;
      for (let row = Math.floor(r0 / span) * span; row <= r1; row += span) {
        for (let col = Math.floor(c0 / span) * span; col <= c1; col += span) {
          const endC = Math.min(w.cols - 1, col + span - 1),
            endR = Math.min(w.rows - 1, row + span - 1);
          const id = row * w.cols + col;
          let block = this.terrain.get(id);
          if (!block) {
            if (this.terrain.size >= 96) this.terrain.delete(this.terrain.keys().next().value);
            block = { cells: new Uint8Array(span * span) };
            this.terrain.set(id, block);
          }
          let dirty = false,
            moving = false,
            used = false,
            index = 0;
          for (let r = row; r <= endR; r++)
            for (let x = col; x <= endC; x++) {
              const i = r * w.cols + x,
                m = w.mat[i];
              let code = 0;
              if (m) {
                used = true;
                if (w.bid[i] && w.buildingShake.has(w.bid[i])) moving = true;
                code =
                  m +
                  (w.oneWay[i] === 2 ? 8 : 0) +
                  (w.hp[i] < w.maxHp[i] * 0.82 ? 16 : 0) +
                  (!w.mat[i - w.cols] ? 32 : 0);
              }
              if (block.cells[index] !== code) {
                block.cells[index] = code;
                dirty = true;
              }
              index++;
            }
          if (dirty) block.dirty = true;
          if (!used) continue;
          if (moving) {
            paint(ctx, col, endC, row, endR);
            continue;
          }
          const x = col * w.cell,
            y = row * w.cell;
          if (!block.cv) {
            block.cv = document.createElement('canvas');
            block.cv.width = block.cv.height = side;
            block.dirty = true;
          }
          if (block.dirty) {
            const tile = block.cv.getContext('2d');
            tile.setTransform(1, 0, 0, 1, -x, -y);
            tile.clearRect(x, y, side, side);
            paint(tile, col, endC, row, endR);
            block.dirty = false;
          }
          ctx.drawImage(block.cv, x, y, side + 0.35, side + 0.35);
        }
      }
    }
    skyline(c, v, W, H) {
      if (!settings.city) return;
      c.save();
      for (let i = 0; i < 6; i++) {
        const x = ((this.time * 48 + i * 19 + W * 3 - v.cx * 0.04) % (W + 230)) - 38;
        const y = H * 0.18 + Math.sin(i * 4) * 16 + 6 * Math.sin(this.time + i);
        const wing = Math.sin(this.time * 11 + i) * 4;
        line(c, x - 6, y - wing, x, y, '#190f23', 1.6);
        line(c, x, y, x + 5, y - wing, '#190f23', 1.6);
      }
      c.restore();
    }
    city(c, v) {
      if (!settings.city) return;
      const w = this.g.world,
        cs = w.cell,
        t = this.time;
      c.save();
      const lights = this.events.filter(
        (e) => e.age < 0.29 && ['hit', 'clash', 'blast', 'wall'].includes(e.kind),
      );
      for (const b of w.buildings) {
        const x = b.c0 * cs,
          y = b.top * cs,
          width = (b.c1 - b.c0 + 1) * cs;
        if (x > v.x1 || x + width < v.x0 || y > v.y1) continue;
        const shake = w.buildingShake.get(b.id);
        const lamp = x + width * 0.5;
        if (w.mat[w.groundRow * w.cols + b.c0]) {
          const pole = x - 18,
            base = w.groundY;
          line(c, pole, base, pole, base - 78, '#181321', 4);
          line(c, pole, base - 78, pole + 13, base - 78, '#181321', 4);
          c.fillStyle = shake && Math.floor(t * 19) % 3 ? '#7c4842' : '#ffcb73';
          c.fillRect(pole + 5, base - 77, 12, 4);
        }
        if (w.mat[b.top * w.cols + b.c0] && w.bid[b.top * w.cols + b.c0] === b.id) {
          line(c, x, y, x, y - 24, '#131224', 3);
          c.strokeStyle = '#160f21';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(x, y - 20);
          c.quadraticCurveTo(lamp, y + 4 + (shake ? Math.sin(t * 43) * 10 : 0), x + width, y - 5);
          c.stroke();
          c.fillStyle = shake && Math.floor(t * 15) % 2 ? '#ff5339' : '#63eae9';
          c.fillRect(x - 3, y - 27, 7, 5);
        }
        for (const f of this.g.fighters) {
          if (!(f.chargeU > 0.6) || Math.abs(f.x - lamp) > width / 2 + 185) continue;
          for (let row = Math.max(b.top, Math.floor((f.y - 130) / cs)); row <= b.bot; row++) {
            for (let col = b.c0; col <= b.c1; col++) {
              if (w.mat[row * w.cols + col] !== MAT.GLASS) continue;
              c.fillStyle = '#bcf5ff';
              c.fillRect(col * cs + Math.sin(t * 60 + row) * 2, row * cs + 2, cs - 4, 2);
            }
          }
        }
        for (const e of lights) {
          if (e.x < x - 260 || e.x > x + width + 260) continue;
          c.fillStyle = e.color;
          for (
            let row = Math.max(b.top, Math.floor((e.y - 210) / cs));
            row <= Math.min(b.bot, Math.ceil((e.y + 210) / cs));
            row++
          ) {
            for (let col = b.c0; col <= b.c1; col++) {
              if (!w.mat[row * w.cols + col] || w.bid[row * w.cols + col] !== b.id) continue;
              const X = col * cs,
                Y = row * cs,
                dist = Math.abs(X - e.x) + Math.abs(Y - e.y);
              if (dist > 240) continue;
              c.globalAlpha = clamp01((1 - dist / 240) * (1 - e.age / 0.29) * settings.city * e.power * 0.86);
              c.fillRect(X, Y, cs, cs);
              if (Math.abs(dist - e.age * 970) < 20) c.fillRect(X + 1, Y + 1, cs - 2, 3);
            }
          }
          c.globalAlpha = 1;
        }
      }
      for (const f of this.g.fighters) {
        if (!['chargeAttack', 'chargeSkill'].includes(f.state) || f.chargeU < 0.28) continue;
        for (let i = 0; i < 12; i++) {
          const u = (t * 1.8 + i * 0.618) % 1,
            dx = (i % 2 ? 1 : -1) * (22 + i * 5);
          c.fillStyle = i % 3 ? '#ad8582' : f.ch.color;
          c.fillRect(f.x + dx * (1 - u * 0.25), f.y - 5 - u * u * 84 * f.chargeU, 3 + (i % 5), 3 + (i % 5));
        }
        ring(c, f.x, f.y - 2, 24 + 50 * f.chargeU, 0.14, f.ch.color, 1.5);
      }
      while (this.rebuilt.length && t - this.rebuilt[0].at > 0.34) this.rebuilt.shift();
      for (const q of this.rebuilt) {
        const u = (t - q.at) / 0.34;
        c.strokeStyle = '#92ffff';
        c.lineWidth = 1.5;
        c.globalAlpha = 1 - u;
        c.strokeRect(q.x, q.y, q.cell, q.cell);
        c.fillStyle = '#b6fff8';
        c.fillRect(q.x, q.y + q.cell * (1 - u), q.cell, 2);
      }
      c.restore();
    }
    world(c, v) {
      c.save();
      for (const e of this.events) {
        const { x, y, kind, age, life, power, color } = e;
        if (kind !== 'collapse' && (x < v.x0 - 300 || x > v.x1 + 300 || y < v.y0 - 300 || y > v.y1 + 300))
          continue;
        const u = age / life,
          s = 1 - (1 - u) ** 3;
        c.save();
        c.translate(x, y);
        if (kind === 'collapse') {
          const height = e.y1 - e.y0,
            width = e.x1 - e.x0;
          const levels = Math.min(12, Math.ceil(height / 44));
          for (let j = 0; j < levels; j++) {
            const k = clamp01((age - j * 0.034) / 0.58);
            if (k >= 1) continue;
            const Y = ((-(j + 1) * height) / levels) * (1 - k * k);
            for (let i = 0; i < 5; i++) {
              const X = -width / 2 + (i * width) / 5;
              c.save();
              c.translate(X, Y);
              c.rotate(Math.sin(j * 7 + i) * k * 0.66);
              c.fillStyle = '#292334';
              c.fillRect(0, 0, width / 5 - 3, 9);
              c.fillStyle = '#997879';
              c.fillRect(0, 0, width / 5 - 3, 2);
              line(c, 2, 6, 11, 16, '#151320', 2);
              line(c, 11, 16, 16, 13, '#151320', 2);
              c.fillStyle = '#95effa';
              c.fillRect(7, k * 24, 4, 5);
              c.restore();
            }
          }
          for (let i = 0; i < 18; i++) {
            c.fillStyle = i % 2 ? '#fc7830' : '#ffdb77';
            c.fillRect((i / 18 - 0.5) * width, -(age * 48 + i * 9) % 44, 4 * (1 - u), 6 * (1 - u));
          }
        } else if (kind === 'scrape' || kind === 'land') {
          const sign = e.dir || 1;
          for (let i = 0; i < 8; i++) {
            const dx = (kind === 'land' ? (i % 2 ? 1 : -1) : -sign) * s * (12 + i * 9);
            line(c, dx, 0, dx + 4, -Math.sin(u * Math.PI) * (4 + i), i % 2 ? color : '#ffe5a3', 2 * (1 - u));
          }
        } else {
          c.rotate(Math.atan2(e.dy || 0, e.dx || 1));
          const clash = kind === 'clash';
          if (clash) {
            for (const sign of [-1, 1]) {
              c.beginPath();
              c.moveTo(0, 42);
              for (let j = 1; j < 9; j++) c.lineTo(sign * j * s * 14, 42 + Math.sin(j * 12.9) * 5);
              c.strokeStyle = '#160f22';
              c.lineWidth = 4 * (1 - u);
              c.stroke();
            }
          }
          if (clash)
            for (const sign of [-1, 1]) {
              c.beginPath();
              c.moveTo(0, 0);
              for (let i = 1; i < 9; i++) c.lineTo(Math.sin(i * 42) * 13, sign * i * 18 * s);
              c.strokeStyle = sign < 0 ? color : '#ffdd80';
              c.lineWidth = 5 * (1 - u);
              c.stroke();
            }
          for (let j = 0; j < 2; j++) {
            const q = clamp01((age - j * 0.065) / 0.23);
            if (q <= 0 || q >= 1) continue;
            c.globalAlpha = 1 - q;
            const r = power * (22 + 87 * (1 - (1 - q) ** 3));
            ring(c, clash ? 0 : r * 0.39, 0, r, clash ? 0.81 : 1.48, j ? color : '#fffbe8', (1 - q) * 4);
          }
        }
        c.restore();
      }
      c.restore();
    }
    screen(c, W, H, v) {
      if (!this.finish || !settings.finish) return;
      const u = (this.time - this.finish.at) / 0.49;
      if (u >= 1) {
        this.finish = null;
        return;
      }
      const { x, y, col } = this.finish;
      const cx = (x - v.cx) * v.scale + W / 2,
        cy = (y - v.cy) * v.scale + H / 2;
      if (cx < 0 || cx > W || cy < 0 || cy > H) return;
      const zoom = 1 + settings.finish * 0.69 * (1 - u) ** 3;
      const bw = c.canvas.width,
        bh = c.canvas.height;
      c.save();
      c.drawImage(
        c.canvas,
        ((bw - bw / zoom) * cx) / W,
        ((bh - bh / zoom) * cy) / H,
        bw / zoom,
        bh / zoom,
        0,
        0,
        W,
        H,
      );
      const size = Math.min(H * 0.11, 56) * (1 - u) * settings.finish;
      c.fillStyle = '#0b0710';
      c.fillRect(0, 0, W, size);
      c.fillRect(0, H - size, W, size);
      line(c, 0, H - size, W, H - size, col, 2);
      c.restore();
    }
    end() {
      const now = performance.now();
      this.drawMs += (now - this.start - this.drawMs) * 0.08;
      if (this.last && now > this.last)
        this.fps += 0.08 * (Math.min(240, 1000 / (now - this.last)) - this.fps);
      this.last = now;
      if (now - (this.report || 0) > 350) {
        this.report = now;
        const el = document.getElementById('stageStats');
        if (el && el.offsetWidth)
          el.textContent =
            Math.round(this.fps) +
            ' FPS  ·  ' +
            this.drawMs.toFixed(1) +
            ' ms  ·  ' +
            (this.g.impactVfx?.count || 0) +
            ' 粒';
      }
    }
  }
  root.CombatStage = CombatStage;
  root.BattleStudio = { settings, defaults, ranges, apply, tune, storageKey };
})(window);
