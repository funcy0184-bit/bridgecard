// 地下賭場｜小弟：花籌碼請來的人會真的上場。被打倒的這場躺平，下一戰自己爬回來。
import { hookOnce } from './hooks.js';

const G = 2300;

export class CrewSystem {
  start(g, builds, defs) {
    this.units = [];
    this.knives = [];
    this.time = 0;
    (g.fighters || []).slice(0, 2).forEach((f, side) => {
      ((builds[side] && builds[side].crew) || []).forEach((id, i) => {
        const d = defs[id];
        if (!d) return;
        const x = f.x - (side ? -1 : 1) * (70 + i * 34);
        this.units.push({ id, d, f, side, x, y: g.world.surfaceY(x, f.y - 60), vx: 0, vy: 0, hp: d.hp, cd: 0.6 + i * 0.25, face: side ? -1 : 1, swing: 0, hurt: 0, down: 0, seed: i * 1.7 + side });
      });
    });
    hookOnce(g.renderer, 'drawShikigami', 'crew', function (orig, a) { const r = orig.apply(this, a); g._casinoCrew?.draw(a[0]); return r; });
    g._casinoCrew = this;
  }
  stop(g) { g._casinoCrew = null; this.units = []; }

  step(g, dt) {
    if (!(dt > 0) || !this.units) return;
    this.time += dt;
    for (const u of this.units) this._unit(g, u, Math.min(dt, 0.05));
    this.units = this.units.filter(u => u.down < 1.4);
    this.knives = this.knives.filter(k => {
      k.x += k.vx * dt; k.y += k.vy * dt; k.life -= dt;
      const o = k.o;
      if (!o.ko && Math.hypot(o.x - k.x, o.y - 44 - k.y) < 34) { this._strike(g, k.u, o); return false; }
      return k.life > 0 && !g.world.solidAt(k.x, k.y);
    });
  }

  _strike(g, u, o) {
    if (g.mode !== 'fight' || o.ko) return;
    const dir = Math.sign(o.x - u.x) || u.face;
    g.applyHit(u.f, o, { dmg: u.d.dmg, kb: u.d.kb || 180, dirX: dir, dirY: -0.2, grade: u.d.kb ? 1 : 0, noInterrupt: !u.d.kb, px: o.x - dir * 14, py: o.y - 40, chargeU: 0 });
  }

  _unit(g, u, dt) {
    const W = g.world, o = u.f.opp, d = u.d;
    u.cd -= dt; u.swing = Math.max(0, u.swing - dt); u.hurt = Math.max(0, u.hurt - dt);
    const floor = W.surfaceY(u.x, u.y - 34), ground = u.y >= floor - 2 && u.vy >= 0;
    if (u.hp <= 0) u.down += dt;
    else if (g.mode === 'fight' && o && !o.ko) {
      // 對手的拳頭掃到就會受傷；重擊直接飛出去
      const m = o.move;
      if (m && m.activeOn && o.state === 'attack' && m._crewHit !== u && Math.abs(u.x - o.x) < 92 && (u.x - o.x) * o.facing > -14 && Math.abs(u.y - o.y) < 76) {
        m._crewHit = u;
        u.hp -= 34 + (m.chargeU || 0) * 90; u.hurt = 0.32; u.vx = o.facing * (260 + (m.chargeU || 0) * 700); u.vy = -260;
        g.dustBurst?.(u.x, u.y - 30, 4, 0.5);
        if (u.hp <= 0) g.fx?.text(u.x, u.y - 80, '躺平', 26, '#cfd8da', 0.5, { priority: 1, dx: 0, dy: -0.5 });
      } else if (!u.hurt) {
        const heal = d.heal > 0, tgt = heal ? u.f : o, dx = tgt.x - u.x, dist = Math.abs(dx), near = d.range || 46;
        u.face = Math.sign(dx) || u.face;
        const want = dist > near ? u.face * d.speed : dist < near * 0.45 && d.range ? -u.face * d.speed * 0.7 : 0;
        u.vx += (want - u.vx) * Math.min(1, dt * 9);
        const wall = W.solidAt(u.x + u.face * 20, u.y - 26);
        if (ground && ((want && wall) || (tgt.y < u.y - 70 && dist < 160 && Math.random() < dt * 2))) u.vy = -860;
        if (u.cd <= 0 && dist <= near + 14 && Math.abs(tgt.y - u.y) < (d.range ? 260 : 70)) {
          u.cd = d.cooldown; u.swing = 0.2;
          if (heal) {
            const max = u.f.resolvedConfig?.combat?.hp || 1450;
            if (u.f.hp < max) { u.f.hp = Math.min(max, u.f.hp + max * d.heal); g.fx?.ring(u.f.x, u.f.y - 44, 8, 52, 0.25, '#6dffb0', 3); }
          } else if (d.range) {
            const a = Math.atan2(o.y - 44 - (u.y - 34), o.x - u.x);
            this.knives.push({ u, o, x: u.x, y: u.y - 34, vx: Math.cos(a) * 1150, vy: Math.sin(a) * 1150, life: 0.7 });
          } else this._strike(g, u, o);
        }
      }
      if (Math.abs(u.f.x - u.x) > 1500) { u.x = u.f.x - u.f.facing * 60; u.y = u.f.y - 40; }   // 跟丟了就趕上來
    } else u.vx *= 1 - Math.min(1, dt * 6);
    u.vy = ground && u.vy >= 0 ? 0 : Math.min(1500, u.vy + G * dt);
    const nx = u.x + u.vx * dt;
    if (!W.solidAt(nx + Math.sign(u.vx) * 14, u.y - 26)) u.x = Math.max(60, Math.min(W.W - 60, nx));
    u.y += u.vy * dt;
    const f2 = W.surfaceY(u.x, u.y - 34 - Math.max(0, u.vy * dt));
    if (u.y >= f2 && u.vy >= 0) { u.y = f2; u.vy = 0; }
  }

  draw(ctx) {
    for (const u of this.units) {
      const c = u.d.color, side = u.side ? '#2196e3' : '#f0483e', run = Math.abs(u.vx) > 40 ? Math.sin(this.time * 15 + u.seed) : 0, dead = u.hp <= 0;
      ctx.save(); ctx.translate(u.x, u.y);
      if (dead) { ctx.globalAlpha = Math.max(0, 1 - u.down / 1.4); ctx.rotate(-u.face * Math.min(1.5, u.down * 7)); }
      ctx.scale(u.face * (u.d.size || 1), u.d.size || 1);
      const line = (w, col, ...p) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke(); };
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const [w, col, ccol] of [[11, '#0b1012', '#0b1012'], [6.5, '#26303a', c]]) {   // 先描黑邊再上色
        line(w, col, 0, -26, -5 - run * 9, -13, -6 - run * 13, 0); line(w, col, 0, -26, 5 + run * 9, -13, 6 + run * 13, 0);
        line(w + 4, ccol, 0, -28, 1, -44);
        const p = u.swing > 0 ? 24 : 9; line(w - 1, ccol, 1, -42, p * 0.6, -36, p + 3, u.swing > 0 ? -41 : -30);
      }
      ctx.fillStyle = '#0b1012'; ctx.beginPath(); ctx.arc(2, -54, 10, 0, 7); ctx.fill();
      ctx.fillStyle = u.hurt ? '#fff' : '#f1c9a0'; ctx.beginPath(); ctx.arc(2, -54, 7.6, 0, 7); ctx.fill();
      ctx.fillStyle = side; ctx.fillRect(-6, -60, 16, 5); ctx.fillRect(-13 - Math.abs(run) * 3, -59, 8, 3.5);
      if (u.d.heal) { ctx.fillStyle = '#fff'; ctx.fillRect(-1.5, -40, 5, 11); ctx.fillRect(-4.5, -37, 11, 5); }
      ctx.restore();
      if (!dead && u.hp < u.d.hp) { ctx.fillStyle = '#0b1012'; ctx.fillRect(u.x - 16, u.y - 76, 32, 5); ctx.fillStyle = side; ctx.fillRect(u.x - 15, u.y - 75, 30 * u.hp / u.d.hp, 3); }
    }
    ctx.save(); ctx.strokeStyle = '#e8f2f5'; ctx.lineWidth = 3;
    for (const k of this.knives) { const n = Math.hypot(k.vx, k.vy) || 1; ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(k.x - k.vx / n * 17, k.y - k.vy / n * 17); ctx.stroke(); }
    ctx.restore();
  }
}
