'use strict';
// =====================================================================
// 煙塵、碎片、裂痕、衝擊波、速度線、黑白衝擊幀與漫畫狀聲詞系統
// =====================================================================
const PK = { DUST: 0, SPARK: 1, ROCK: 2, GLOW: 3, FLOAT: 4, SMOKE: 5, GLASS: 6 };

class Particles {
  constructor(max = 1600) {
    this.max = max;
    this.list = [];
  }
  reset() { this.list.length = 0; }
  spawn(kind, x, y, vx, vy, life, size, col, o = {}) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      kind, x, y, vx, vy, life, max: life, size, s2: o.s2 || size, col,
      rot: rnd(Math.PI * 2), vr: rnd(-8, 8), drag: o.drag ?? (kind === PK.DUST ? 2.2 : 0.4),
      grav: o.grav ?? (kind === PK.ROCK || kind === PK.GLASS ? 1700 : kind === PK.SPARK ? 240 : -35),
      alpha: o.alpha ?? 1, own: o.own || null, hy: o.hy || 0,
    });
  }
  update(dt, world) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      if (p.kind === PK.FLOAT && p.own && p.own.charging()) {
        p.vy += (p.hy - p.y) * 5 * dt;
        p.vy *= 0.92;
        p.x += Math.sin(p.life * 6) * 18 * dt;
        p.y += p.vy * dt;
      } else {
        const dk = Math.exp(-p.drag * dt);
        p.vx *= dk;
        p.vy = p.vy * dk + p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if ((p.kind === PK.ROCK || p.kind === PK.GLASS) && p.vy > 0 && world.solidAt(p.x, p.y)) {
          p.y -= p.vy * dt;
          p.vy = -p.vy * 0.42;
          p.vx *= 0.72;
        }
      }
      p.rot += p.vr * dt;
    }
  }
}

class DebrisPool {
  constructor(max = 260) { this.max = max; this.list = []; }
  reset() { this.list.length = 0; }
  spawn(x, y, w, h, vx, vy, col, life = 4.5, mat = 1) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ x, y, w, h, vx, vy, col, life, max: life, mat, rot: rnd(Math.PI * 2), vr: rnd(-10, 10), sleep: false });
  }
  update(dt, world) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.life -= dt;
      if (d.life <= 0) { this.list.splice(i, 1); continue; }
      if (d.sleep) continue;
      d.vy += 2000 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vr * dt;
      if (d.vy > 0 && world.solidAt(d.x, d.y + d.h * 0.45)) {
        d.y = Math.floor((d.y + d.h * 0.45) / world.cell) * world.cell - d.h * 0.45;
        if (Math.abs(d.vy) < 120) {
          d.vy = 0; d.vx *= 0.6; d.vr = 0;
          if (Math.abs(d.vx) < 25) { d.vx = 0; d.sleep = true; }
        } else {
          d.vy = -d.vy * 0.36; d.vx *= 0.72; d.vr *= 0.65;
        }
      }
    }
  }
}

class FX {
  constructor(g) { this.g = g; this.reset(); }
  reset() {
    this.bursts = [];
    this.wakes = [[], [], [], []];
    this.serial = 0;
    this.rings = [];
    this.cracks = [];
    this.texts = [];
    this.smears = [];
    this.lines = null;
    this.impact = null;
    this.flash = 0;
    this.flashCol = '#fff';
    this.banner = null;
  }
  // Seeds stay fixed across frames.
  burst(kind, x, y, dx, dy, col, size, life, accent = null) {
    if (this.bursts.length >= 32) this.bursts.shift();
    this.bursts.push({ kind, x, y, ang: Math.atan2(dy, dx), col, size, life, max: life,
      accent, seed: ++this.serial * 37 });
  }
  trackFlight(f, dt) {
    const path = this.wakes[f.idx];
    for (const p of path) p.age += dt;
    while (path.length && path[0].age > 0.16) path.shift();
    const speed = Math.hypot(f.vx, f.vy);
    if (!f.launched || f.blastedToSky || speed < 600) return;
    const last = path[path.length - 1], x = f.x, y = f.y - 44;
    const gap = last ? Math.hypot(x - last.x, y - last.y) : Infinity;
    if (gap < 6 && last.age < 0.025) return;
    path.push({ x, y, age: 0, cut: !last || gap > 130 || last.age > 0.045,
      power: clamp((speed - 600) / 1900, 0, 1), col: f.ch.color });
    if (path.length > 32) path.shift();
  }
  ring(x, y, r0, r1, life, col, width = 3, o = {}) {
    this.rings.push({ x, y, r0, r1, life, max: life, col, width, sq: o.squash || 1, fan: o.fan || 0, ang: o.ang || 0, add: o.add !== false });
  }
  smear(x, y, ang, radius, span, col, life = 0.09) {
    this.smears.push({ x, y, ang, radius, span, col, life, max: life });
  }
  crack(x, y, rad, glow = null) {
    const segs = [];
    const rays = 6 + ((Math.random() * 4) | 0);
    for (let k = 0; k < rays; k++) {
      let a = (k / rays) * Math.PI * 2 + rnd(-0.25, 0.25);
      let px = x, py = y, L = rad * rnd(0.55, 1.0);
      while (L > 0) {
        const st = rnd(10, 18), nx = px + Math.cos(a) * st, ny = py + Math.sin(a) * st;
        segs.push(px, py, nx, ny);
        px = nx; py = ny; L -= st; a += rnd(-0.35, 0.35);
      }
    }
    if (this.cracks.length > 60) this.cracks.shift();
    this.cracks.push({ segs, life: 12, max: 12, glow });
  }
  text(x, y, str, size, col, life = 0.42, o = {}) {
    const cfg = (this.g && this.g.tune && this.g.tune.fx && this.g.tune.fx.ono) || { maxOnScreen: 2, popInSec: 0.08, maxLifeSec: 0.45 };
    const priority = o.priority ?? 1;
    const clampedLife = Math.min(life, cfg.maxLifeSec);
    // 稀缺才有份量：小字（priority 1）畫面上有任何字、或 1 秒內剛跳過小字就不跳；
    // 同等級大字 0.3 秒內只留第一個；priority 3（100% 滿蓄）永遠插隊並清場
    const now = this.clock || 0;
    if (priority <= 1) {
      if (this.texts.length > 0 || now - (this.lastSmallTextT ?? -99) < 1.0) return;
      this.lastSmallTextT = now;
    } else if (priority === 2) {
      if (this.texts.some(t => t.priority >= 2 && t.max - t.life < 0.3)) return;
    } else {
      this.texts.length = 0;
    }
    // 同屏上限鎖死 1~2 個：若已滿，高階事件覆蓋最低優先級（或最舊）的文字
    if (this.texts.length >= cfg.maxOnScreen) {
      let lowIdx = 0;
      for (let i = 1; i < this.texts.length; i++) {
        if (this.texts[i].priority < this.texts[lowIdx].priority) lowIdx = i;
      }
      if (priority < this.texts[lowIdx].priority) return;
      this.texts.splice(lowIdx, 1);
    }
    const dx = o.dx || 0, dy = o.dy || 0, dn = Math.hypot(dx, dy);
    const nx = dn > 0.01 ? dx / dn : 0, ny = dn > 0.01 ? dy / dn : 0;
    // 貼近撞擊向量邊緣生成，避免擋住角色剪影
    const sx = x + nx * 46, sy = y + ny * 24;
    this.texts.push({
      x: sx, y: sy, str, size, col, life: clampedLife, max: clampedLife,
      popIn: cfg.popInSec, priority,
      rot: o.rot !== undefined ? o.rot : rnd(-0.14, 0.14),
      vx: o.vx !== undefined ? o.vx : nx * 54,
      vy: o.vy !== undefined ? o.vy : (ny * 36 - 18),
    });
  }
  speed(x, y, life, power = 2) {
    if (!this.lines || this.lines.life < life) this.lines = { x, y, life, max: life, power };
  }
  impactFrame(x, y, dur, opts = null) {
    if (!this.impact || this.impact.t < dur) {
      this.impact = {
        x, y, t: dur, max: dur,
        ang: (opts && Number.isFinite(opts.ang)) ? opts.ang : 0,
        col: (opts && opts.col) ? opts.col : '#ff2442',
        kind: (opts && opts.kind) ? opts.kind : 'peak',
        seed: ((Math.abs(x * 13 + y * 29) | 0) + (((this.clock || 0) * 97) | 0)) & 0x7fff,
      };
    }
  }
  flashScreen(a, col = '#fff') {
    if (a > this.flash) { this.flash = a; this.flashCol = col; }
  }
  showBanner(big, sub, col, dur = 1.4) {
    this.banner = { big, sub, col, t: dur, max: dur };
  }
  update(dt) {
    this.clock = (this.clock || 0) + dt;
    for (const r of this.rings) r.life -= dt;
    for (const s of this.smears) s.life -= dt;
    for (const c of this.cracks) c.life -= dt;
    for (const t of this.texts) { t.life -= dt; t.x += (t.vx || 0) * dt; t.y += (t.vy || 0) * dt; }
    this.rings = this.rings.filter(r => r.life > 0);
    this.smears = this.smears.filter(s => s.life > 0);
    this.cracks = this.cracks.filter(c => c.life > 0);
    this.texts = this.texts.filter(t => t.life > 0);
    this.flash = Math.max(0, this.flash - dt * 4.5);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
  }
  updateReal(dt) {
    // Repeated wall hitstop must not stack old flashes over the next collision.
    for (const b of this.bursts) b.life -= dt;
    this.bursts = this.bursts.filter(b => b.life > 0);
    if (this.lines && (this.lines.life -= dt) <= 0) this.lines = null;
    if (this.impact && (this.impact.t -= dt) <= 0) this.impact = null;
  }
}
