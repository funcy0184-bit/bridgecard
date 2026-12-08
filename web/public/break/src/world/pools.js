'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 04 物件池：粒子（純視覺：火花、灰塵、碎石、玻璃、能量）與碎片（有碰撞的大／中型殘骸）
// =====================================================================
const P = { SPARK: 0, DUST: 1, ROCK: 2, GLASS: 3, GLOW: 4, SMOKE: 5, EMBER: 6, FLOAT: 7 };
const NO_PARTICLE = { on: false };
class Particles {
  constructor(n) { this.a = Array.from({ length: n }, () => ({ on: false })); this.i = 0; this.count = 0; this.sprites = new Map(); this.keep = 1; }
  spawn(t, x, y, vx, vy, life, size, color, o) {
    if (this.keep < 1 && Math.random() > this.keep) return NO_PARTICLE;   // 畫質較低時按比例少生一些（純視覺，不影響判定）
    const a = this.a; let p = null;
    for (let k = 0; k < 48; k++) { const q = a[this.i]; this.i = (this.i + 1) % a.length; if (!q.on) { p = q; break; } }
    if (!p) { p = a[this.i]; this.i = (this.i + 1) % a.length; }
    p.on = true; p.t = t; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.s = size; p.c = color;
    p.s2 = o && o.s2 !== undefined ? o.s2 : size;
    p.rot = Math.random() * 6.28; p.vr = o && o.vr !== undefined ? o.vr : rnd(-9, 9);
    p.g = o && o.g !== undefined ? o.g : (t === P.ROCK || t === P.GLASS || t === P.FLOAT ? 1 : 0);
    p.drag = o && o.drag !== undefined ? o.drag : 0;
    p.add = o && o.add !== undefined ? o.add : (t === P.SPARK || t === P.GLOW || t === P.EMBER);
    p.bounce = t === P.ROCK || t === P.GLASS || t === P.FLOAT;
    p.own = (o && o.own) || null; p.hy = (o && o.hy) || 0;
    return p;
  }
  sprite(color) {
    let s = this.sprites.get(color);
    if (!s) {
      s = document.createElement('canvas'); s.width = s.height = 64;
      const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, rgba(color, 1)); g.addColorStop(0.4, rgba(color, 0.55)); g.addColorStop(1, rgba(color, 0));
      x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.sprites.set(color, s);
    }
    return s;
  }
  update(dt, g) {
    let n = 0; const w = g.world;
    for (const p of this.a) {
      if (!p.on) continue;
      p.life -= dt; if (p.life <= 0) { p.on = false; continue; }
      n++;
      if (p.t === P.FLOAT && p.own && p.own.state === 'chargeHeavy' && p.own.charge > 0.2) {
        p.vy += ((p.hy - p.y) * 7 - p.vy * 2.2) * dt; p.vx += (rnd(-40, 40) - p.vx * 2) * dt; if (p.life < 0.4) p.life = 0.4;
      } else if (p.g) p.vy += C.GRAVITY * p.g * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.bounce && w.solidAt(p.x, p.y)) {
        p.y -= p.vy * dt; p.x -= p.vx * dt * 0.5; p.vy *= -0.3; p.vx *= 0.6; p.vr *= 0.5;
        if (Math.abs(p.vy) < 60) p.vy = 0;
      }
    }
    this.count = n;
  }
  draw(ctx, v, mono) {
    for (let pass = 0; pass < 2; pass++) {
      if (mono && pass === 1) break;
      ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (const p of this.a) {
        if (!p.on || (!mono && p.add !== !!pass)) continue;
        if (p.x < v.x0 - 80 || p.x > v.x1 + 80 || p.y < v.y0 - 80 || p.y > v.y1 + 80) continue;
        const k = p.life / p.max;
        switch (p.t) {
          case P.SPARK: {
            ctx.globalAlpha = mono ? 1 : Math.min(1, k * 1.6); ctx.strokeStyle = mono || p.c; ctx.lineWidth = p.s;
            ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022); ctx.lineTo(p.x, p.y); ctx.stroke(); break;
          }
          case P.DUST: case P.SMOKE: {
            if (mono) break;
            const s = lerp(p.s2, p.s, k); ctx.globalAlpha = k * (p.t === P.SMOKE ? 0.6 : 0.42);
            ctx.drawImage(this.sprite(p.c), p.x - s, p.y - s, s * 2, s * 2); break;
          }
          case P.GLOW: {
            if (mono) break;
            const s = p.s * (0.35 + 0.65 * k); ctx.globalAlpha = Math.min(1, k * 1.4);
            ctx.drawImage(this.sprite(p.c), p.x - s, p.y - s, s * 2, s * 2); break;
          }
          case P.EMBER: { if (mono) break; ctx.globalAlpha = k; ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); break; }
          case P.ROCK: case P.FLOAT: case P.GLASS: {
            ctx.globalAlpha = mono ? 1 : Math.min(1, k * 3); ctx.fillStyle = mono || p.c;
            const s = p.s, c = Math.cos(p.rot) * s, d = Math.sin(p.rot) * s;
            ctx.beginPath();
            if (p.t === P.GLASS) { ctx.moveTo(p.x + c, p.y + d); ctx.lineTo(p.x - d * 0.6, p.y + c * 0.6); ctx.lineTo(p.x - c * 0.7, p.y - d * 0.7); }
            else { ctx.moveTo(p.x + c, p.y + d); ctx.lineTo(p.x - d, p.y + c); ctx.lineTo(p.x - c * 0.8, p.y - d * 0.8); ctx.lineTo(p.x + d * 0.9, p.y - c * 0.9); }
            ctx.fill(); break;
          }
        }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

class DebrisSys {
  constructor(g, n) { this.g = g; this.a = Array.from({ length: n }, () => ({ on: false })); this.i = 0; this.count = 0; this.large = 0; this.items = new Set(); this._cells = []; }
  spawn(o) {
    const a = this.a; let d = null;
    for (let k = 0; k < a.length; k++) { const q = a[this.i]; this.i = (this.i + 1) % a.length; if (!q.on) { d = q; break; } }
    if (!d) return null;
    this.items.delete(d);
    d.on = true; d.kind = o.kind || 2; d.x = o.x; d.y = o.y; d.vx = o.vx || 0; d.vy = o.vy || 0;
    d.w = o.w || 8; d.h = o.h || 8; d.rot = o.rot || 0; d.vr = o.vr !== undefined ? o.vr : rnd(-6, 6);
    d.mat = o.mat || M.CONCRETE; d.col = o.col || MATS[d.mat].deb; d.life = o.life || (d.kind === 1 ? 7 : rnd(2, 4.5));
    d.tier = o.tier || 0; d.owner = o.owner || null; d.hitT = 0; d.last = null; d.rest = 0; d.g = o.g !== undefined ? o.g : 1;
    d.pickable = Boolean(o.pickable);
    if (d.pickable) this.items.add(d);
    d.carrier = null; d.reserved = null; d.thrown = false; d.sleep = Boolean(o.sleep); d.strikeId = 0;
    d.hover = 0; d.rockShot = null; d.quakeArmed = false; d.chipped = false; d.rally = 0;   // OVERDRIVE IMPACT 石頭戰鬥的狀態（池子重用時清掉）
    const density = d.mat === M.STEEL ? 1.8 : d.mat === M.BRICK ? 0.8 : 1;
    d.mass = clamp(d.w * d.h / 190 * density, 0.7, C.PICKUP.MAX_MASS);
    d.durability = 1.2 + d.mass * 0.17;
    d.energy = 0;
    d.seed = (Math.random() * 1e9) | 0;
    if (!d.shape) d.shape = new Float32Array(12);
    for (let i = 0; i < 6; i++) { const ang = i / 6 * Math.PI * 2 + rnd(-0.3, 0.3), r = rnd(0.72, 1.05); d.shape[i * 2] = Math.cos(ang) * r * d.w / 2; d.shape[i * 2 + 1] = Math.sin(ang) * r * d.h / 2; }
    return d;
  }
  interactable(o) {
    for (const d of this.items) if (!d.on) this.items.delete(d);
    if (this.items.size >= C.PICKUP.MAX) return null;
    return this.spawn({ ...o, kind: 1, pickable: true });
  }
  nearest(f) {
    let best = C.PICKUP.RANGE, target = null;
    const maxMass = lerp(C.PICKUP.BASE_MASS, C.PICKUP.MAX_MASS, f.power / 100);
    for (const d of this.items) {
      if (!d.on || d.reserved || d.carrier || d.thrown || d.mass > maxMass) continue;
      if (Math.abs(d.vx) + Math.abs(d.vy) > 130) continue;
      const distance = Math.hypot(d.x - f.x, d.y - (f.y - 38));
      if (distance < best && this.g.clearLine(f.x, f.y - 38, d.x, d.y)) {
        best = distance; target = d;
      }
    }
    return target;
  }
  impactPower(d, speed) {
    return d.mass * (speed / 750) ** 2 * 0.46;
  }
  box(d, s = 0.8) { const w = d.w * s, h = d.h * s; return { x: d.x - w / 2, y: d.y - h / 2, w, h }; }
  cells(d) {
    const w = this.g.world, b = this.box(d), cs = C.CELL, out = this._cells; out.length = 0;
    const c0 = Math.floor(b.x / cs), c1 = Math.floor((b.x + b.w - 0.01) / cs), r0 = Math.floor(b.y / cs), r1 = Math.floor((b.y + b.h - 0.01) / cs);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (w.solidCell(c, r)) out.push(w.inside(c, r) ? r * C.COLS + c : -1); }
    return out;
  }
  crash(d, dx, dy, speed) {
    const list = this.cells(d).filter(i => i >= 0);
    if (!list.length) return false;
    if (d.pickable) {
      d.energy = this.impactPower(d, speed);
      d.durability -= d.energy * 0.18;
      if (d.durability <= 0) { this.shatter(d); return false; }
    }
    const effective = d.thrown ? speed * Math.sqrt(d.mass / 2) : speed;
    const r = ImpactEvent.terrain(this.g, ImpactEvent.create(d.owner, d.x, d.y, dx, dy, effective, d.tier), list, true);
    if (r.destroyed === list.length) { const k = Math.max(0, r.remaining) / effective; d.vx *= k; d.vy *= k; return true; }
    return false;
  }
  update(dt) {
    const g = this.g, w = g.world; let n = 0, nl = 0;
    for (const d of this.a) {
      if (!d.on) continue;
      if (d.carrier) {
        const f = d.carrier;
        d.x = f.x + f.facing * (19 + d.w * 0.35); d.y = f.y - 57; d.rot = f.facing * 0.17;
        n++; nl++; continue;
      }
      const field = g.fighters.find(f => f.state === 'chargeHeavy' && f.charge > 0.25 &&
        Math.hypot(d.x - f.x, d.y - f.y + 40) < 80 + f.charge * 170);
      d.chargeLift = Boolean(field && !d.thrown);
      if (d.chargeLift) {
        d.sleep = false; d.vy += ((field.y - 45 - field.charge * 55 - d.y) * 12 - d.vy * 4 - C.GRAVITY * d.g) * dt;
        d.vx += Math.sin(g.time * 9 + d.seed) * 50 * dt;
      }
      if (d.sleep && w.solidAt(d.x, d.y + d.h * 0.4 + 3)) { n++; nl++; continue; }
      d.sleep = false;
      d.life -= dt;
      if (!d.pickable && d.life <= 0) {
        if (d.kind === 1 && this.stamp(d)) { d.on = false; continue; }
        if (d.kind === 1) { d.kind = 2; d.life = 1.2; } else { d.on = false; continue; }
      }
      n++; if (d.kind === 1) nl++;
      d.vy = Math.min(d.vy + C.GRAVITY * d.g * dt, 2600);
      if (d.hitT > 0) d.hitT -= dt;
      const sp = Math.hypot(d.vx, d.vy);
      const steps = Math.max(1, Math.ceil(sp * dt / 7)), sdt = dt / steps;
      let landed = false;
      for (let s = 0; s < steps; s++) {
        d.x += d.vx * sdt;
        if (this.cells(d).length) {
          const through = d.kind === 1 && Math.abs(d.vx) > 520 && this.crash(d, sgn(d.vx), 0, Math.abs(d.vx));
          if (!through) { d.x -= d.vx * sdt; d.vx *= -0.3; d.vr *= -0.6; }
        }
        if (!d.on) break;
        d.y += d.vy * sdt;
        if (this.cells(d).length) {
          const through = d.kind === 1 && Math.abs(d.vy) > 560 && this.crash(d, 0, sgn(d.vy), Math.abs(d.vy));
          if (!through) {
            d.y -= d.vy * sdt;
            if (d.vy > 0) {
              if (d.kind === 1 && d.vy < 320) landed = true;
              if (d.kind === 1 && d.vy > 380) g.onDebrisLand(d, d.vy);
              d.vy *= -0.22; d.vx *= 0.72; d.vr *= 0.55; if (Math.abs(d.vy) < 50) d.vy = 0;
            } else d.vy *= -0.2;
          }
        }
        if (!d.on) break;
        if (d.kind === 1 && d.thrown) this.hitActors(d, Math.hypot(d.vx, d.vy));
      }
      if (!d.on) continue;
      d.rot += d.vr * dt;
      if (d.kind === 1) {
        if (landed || (Math.abs(d.vy) < 40 && Math.abs(d.vx) < 50 && w.solidAt(d.x, d.y + d.h * 0.4 + 3))) d.rest += dt; else d.rest = 0;
        if (d.rest > 0.04 && d.pickable && Math.abs(d.vx) < 65) {
          d.vx = d.vy = d.vr = 0; d.thrown = false; d.owner = null; d.sleep = true;
          continue;
        }
        if (d.rest > 0.04 && !d.pickable) {
          if (this.stamp(d)) { d.on = false; continue; }
          d.kind = 2; d.life = 1.4;
        }
        if (!d.thrown && sp > 300) this.hitActors(d, sp);
      }
      if (d.y > w.H + 300 || d.x < -300 || d.x > w.W + 300) d.on = false;
    }
    this.count = n; this.large = nl;
  }
  // 大型殘骸落定 → 變成「瓦礫」格子，留在原地當新地形
  stamp(d) {
    const g = this.g, w = g.world, cs = C.CELL;
    const cw = Math.max(1, Math.round(d.w / cs)), ch = Math.max(1, Math.round(d.h / cs));
    const c0 = Math.round((d.x - cw * cs / 2) / cs); let rb = Math.floor((d.y + d.h * 0.4 - 1) / cs);
    let placed = 0;
    for (let tries = 0; tries < 2 && !placed; tries++, rb--) {
      for (let dr = 0; dr < ch; dr++) for (let dc = 0; dc < cw; dc++) {
        const c = c0 + dc, r = rb - dr;
        if (!w.inside(c, r) || w.mat[r * C.COLS + c] !== M.AIR || g.cellHasFighter(c, r)) continue;
        w.place(c, r, M.RUBBLE, d.mat); placed++;
      }
    }
    if (placed) g.particles.spawn(P.DUST, d.x, d.y + d.h * 0.3, rnd(-30, 30), -20, 0.8, 10, '#6c6660', { s2: 26 });
    return placed > 0;
  }
  shatter(d) {
    d.on = false; d.thrown = false; this.items.delete(d);
    const g = this.g;
    g.sfx.crack(0.55);
    g.fx.ring(d.x, d.y, 4, 36 + d.mass * 4, 0.22, '#eee0d1', 2);
    for (let i = 0; i < 9; i++) g.particles.spawn(P.ROCK, d.x, d.y, d.vx * 0.4 + rnd(-170, 170), d.vy * 0.4 + rnd(-210, 80), 0.5, 4, d.col);
  }
  hitActors(d, sp) {
    if (sp < 300 || d.hitT > 0 || d.chargeLift) return;
    const g = this.g, box = this.box(d, 0.9);
    if (d.thrown) {
      d.energy = this.impactPower(d, sp);
      for (const other of this.items) {
        if (other === d || !other.on || !other.sleep || !overlap(box, this.box(other))) continue;
        other.durability -= d.energy * 0.55;
        if (other.durability <= 0) this.shatter(other);
        else { other.sleep = false; other.vx = d.vx * 0.24; other.vy = -110; }
        d.vx *= -0.36; d.vy *= 0.45; d.hitT = 0.04;
        return;
      }
      for (const f of g.fighters) {
        const h = f.hitbox(), m = f.move;
        if (!h || d.strikeId === m.uid || !overlap(box, h)) continue;
        d.strikeId = m.uid;
        if (f === d.owner) {
          d.vx = f.facing * Math.min(4200, sp + 650 + m.charge * 1700);
          d.vy = -Math.sin(m.d.ang * DEG) * Math.abs(d.vx); d.tier = f.tier;
          g.hitstop(0.06); g.sfx.hit(2); return;
        }
        const strength = Combat.strength(f, m);
        if (strength >= d.energy * 1.35) { this.shatter(d); g.hitstop(0.022); return; }
        if (strength >= d.energy * 0.68) {
          d.vx *= -0.32; d.vy *= 0.34; d.hitT = 0.08;
          f.vx -= f.facing * 135; g.sfx.clash(0.3); return;
        }
      }
    }
    for (const f of g.fighters) {
      if (f === d.owner || f.ko || !overlap(box, f.hurtbox())) continue;
      if (f.invuln > 0) continue;
      f.takeDebris(d, sp);
      d.hitT = 0.35;
      const retained = d.thrown ? clamp((d.mass - 5) / (d.mass + 5), -0.34, 0.6) : 0.45;
      d.vx *= retained; d.vy *= retained;
      if (d.thrown) d.vr *= -0.55;
      break;
    }
    if (sp > C.DESTRUCT.PROP_SPEED) g.props.impactRect(box, d.vx, d.vy, sp * 0.6, d.tier, d.owner);
  }
  draw(ctx, v, mono) {
    for (const d of this.a) {
      if (!d.on || d.x < v.x0 - 60 || d.x > v.x1 + 60 || d.y < v.y0 - 60 || d.y > v.y1 + 60) continue;
      ctx.globalAlpha = d.kind === 2 && !mono ? Math.min(1, d.life * 2) : 1;
      if (d.thrown && !mono && Math.hypot(d.vx, d.vy) > 420) {
        ctx.beginPath(); ctx.moveTo(d.x - d.vx * 0.035, d.y - d.vy * 0.035);
        ctx.lineTo(d.x, d.y); ctx.strokeStyle = 'rgba(235,224,207,.4)';
        ctx.lineWidth = Math.min(8, d.h * 0.22); ctx.stroke();
      }
      const c = Math.cos(d.rot), s = Math.sin(d.rot), sh = d.shape;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const px = sh[i * 2], py = sh[i * 2 + 1], X = d.x + px * c - py * s, Y = d.y + px * s + py * c; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
      ctx.closePath();
      ctx.fillStyle = mono || d.col; ctx.fill();
      if (!mono && d.kind === 1) {
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(d.x + sh[0] * c - sh[1] * s, d.y + sh[0] * s + sh[1] * c); ctx.lineTo(d.x, d.y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}
