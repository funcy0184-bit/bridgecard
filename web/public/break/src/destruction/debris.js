import { clamp, normalized, overlap } from '../world/events.js';
import { SpatialGrid, sweepAABB } from '../world/spatial.js';

export class Debris {
  constructor(config, bus, city, destruction, actors) {
    this.config = config; this.bus = bus; this.city = city; this.destruction = destruction; this.actors = actors;
    this.pool = Array.from({ length: config.trackB.debrisLimit }, (_, i) => ({ id: 'debris-' + i, active: false }));
    this.grid = new SpatialGrid(config.trackB.cellSize); this.next = 0; this.fields = new Map();
  }
  bodies() { return this.pool.filter(d => d.active); }
  spawn(rect, event = {}) {
    // Saturation drops additional bodies. Active/carrying objects never change identity under callers.
    const d = this.pool.find(body => !body.active);
    if (!d) return null;
    const t = this.config.trackB, direction = normalized(event.direction || { x: 0, y: -1 });
    const force = Math.min(t.maxSpeed, event.baseForce || this.config.impact.baseForce * 0.15);
    Object.assign(d, rect, { active: true, vx: direction.x * force * 0.3, vy: direction.y * force * 0.3 - 90,
      mass: clamp(rect.w * rect.h / (t.debrisSize ** 2), 1, t.pickupMaxMass), sleep: false, rest: 0,
      holderId: null, ownerId: event.sourceId, hitIds: new Set(), thrown: false, hp: t.wallHp, rotation: 0, lastLand: -Infinity });
    this.grid.insert(d); return d;
  }
  fromBlock({ block, event }) {
    const size = this.config.trackB.debrisSize;
    for (let i = 0; i < 2; i++) this.spawn({ x: block.x + i * size, y: block.y, w: size, h: size }, event);
  }
  nearest(actor, battleMomentum) {
    const t = this.config.trackB, maxMass = t.pickupBaseMass + (t.pickupMaxMass - t.pickupBaseMass) * clamp(battleMomentum, 0, 1);
    let best = null, distance = t.pickupRadius;
    for (const d of this.bodies()) {
      if (d.holderId !== null || d.mass > maxMass || d.thrown) continue;
      const gap = Math.hypot(d.x - actor.x, d.y - actor.y);
      if (gap < distance && !this.city.sweep({ x: actor.x, y: actor.y, w: 1, h: 1 }, { x: d.x - actor.x, y: d.y - actor.y })) {
        distance = gap; best = d;
      }
    }
    return best;
  }
  acquire(id, holderId) {
    const d = this.pool.find(d => d.id === id && d.active);
    if (!d || d.holderId !== null) return false;
    d.holderId = holderId; d.sleep = false; d.vx = d.vy = 0; return true;
  }
  moveHeld(id, holderId, rect) {
    const d = this.pool.find(d => d.id === id && d.active && d.holderId === holderId);
    if (!d) return false;
    d.x = rect.x; d.y = rect.y; this.grid.insert(d); return true;
  }
  release(id, holderId, velocity) {
    const d = this.pool.find(d => d.id === id && d.active && d.holderId === holderId);
    if (!d) return false;
    // Reject release inside a solid block so the host can choose a clear hand anchor.
    if (this.city.query(d).length) return false;
    Object.assign(d, { holderId: null, ownerId: holderId, vx: velocity.x, vy: velocity.y, thrown: true, sleep: false });
    d.hitIds.clear(); return true;
  }
  strike(event) {
    const d = this.pool.find(d => d.id === event.debrisId && d.active);
    if (!d || d.holderId !== null) return;
    const direction = normalized(event.direction), force = Math.min(this.config.trackB.maxSpeed, event.baseForce);
    if (d.ownerId === event.sourceId && d.thrown) {
      d.vx = direction.x * force; d.vy = direction.y * force; d.hitIds.clear(); return;
    }
    d.hp -= force;
    if (d.hp <= 0) {
      d.active = false; this.grid.remove(d); this.bus.emit('DEBRIS_SHATTERED', { debrisId: d.id, position: { x: d.x, y: d.y } });
    } else { d.vx = direction.x * force * 0.3; d.vy = direction.y * force * 0.3; d.sleep = false; }
  }
  update(dt, time, view) {
    const t = this.config.trackB;
    for (const [id, field] of this.fields) if (time - field.time > t.chargeFieldTimeout) this.fields.delete(id);
    for (const d of this.pool) {
      if (!d.active || d.holderId !== null) continue;
      const field = [...this.fields.values()].find(f => Math.hypot(d.x - f.position.x, d.y - f.position.y) < t.chargeRadius * f.chargeLevel);
      const supported = this.city.query({ ...d, y: d.y + 1 }).length > 0;
      if (d.sleep && supported && !field) continue;
      d.sleep = false;
      const oldX = d.x, oldY = d.y;
      if (field && !d.thrown) {
        d.vy += ((field.position.y - t.chargeLiftHeight * field.chargeLevel - d.y) * t.chargeSpring - d.vy * t.chargeDamping) * dt;
      } else d.vy += t.gravity * dt;
      const speed = Math.hypot(d.vx, d.vy);
      if (speed > t.maxSpeed) { d.vx *= t.maxSpeed / speed; d.vy *= t.maxSpeed / speed; }
      let remaining = dt, grounded = false;
      for (let collision = 0; collision < t.maxSteps && remaining > 0; collision++) {
        const delta = { x: d.vx * remaining, y: d.vy * remaining };
        const hit = this.city.sweep(d, delta);
        if (!hit) { d.x += delta.x; d.y += delta.y; break; }
        d.x += delta.x * hit.time; d.y += delta.y * hit.time;
        const energy = Math.hypot(d.vx, d.vy) * Math.sqrt(d.mass);
        const result = this.destruction.ResolveWallCollision(d, energy, hit.normal, hit.block.id);
        if (result.kind === 'PENETRATE') {
          d.vx = result.velocity.x; d.vy = result.velocity.y; remaining *= 1 - hit.time; continue;
        }
        grounded = hit.normal.y < 0;
        if (grounded && time - d.lastLand > t.chargePulseSec && energy > t.debrisSleepSpeed) {
          d.lastLand = time;
          this.bus.emit('DEBRIS_LANDED', { position: { x: d.x + d.w / 2, y: d.y + d.h },
            direction: { x: 0, y: -1 }, baseForce: energy });
        }
        d.x += hit.normal.x * 0.01; d.y += hit.normal.y * 0.01;
        if (hit.normal.x) d.vx *= -t.debrisRestitution;
        if (hit.normal.y) { d.vy *= -t.debrisRestitution; d.vx *= t.debrisFriction; }
        remaining = 0;
      }
      if ((grounded || supported) && !field && Math.hypot(d.vx, d.vy) < t.debrisSleepSpeed) d.rest += dt;
      else d.rest = 0;
      if (d.rest > t.debrisSleepSec) { d.sleep = true; d.vx = d.vy = 0; }
      // Bodies always retain CCD offscreen. Decorative rotation is skipped.
      if (!view || overlap(view, d)) d.rotation += d.vx * dt / t.cellSize;
      this.grid.insert(d);
      if (!field && Math.hypot(d.vx, d.vy) > t.debrisSleepSpeed) {
        const previous = { x: oldX, y: oldY, w: d.w, h: d.h };
        const displacement = { x: d.x - oldX, y: d.y - oldY };
        for (const actor of this.actors()) if (actor.id !== d.ownerId && !d.hitIds.has(actor.id) && sweepAABB(previous, displacement, actor)) {
          d.hitIds.add(actor.id);
          this.bus.emit('DEBRIS_CONTACT', { entityId: actor.id, debrisId: d.id, sourceId: d.ownerId,
            position: { x: d.x, y: d.y }, direction: normalized({ x: d.vx, y: d.vy }),
            baseForce: Math.hypot(d.vx, d.vy) * Math.sqrt(d.mass) });
        }
      }
      if (d.y > t.height || d.x < -t.offscreenMargin || d.x > t.width + t.offscreenMargin) { d.active = false; this.grid.remove(d); }
    }
  }
  platforms(rect) { return this.grid.query(rect).filter(d => d.active && d.holderId === null && d.w >= this.config.trackB.hopMinSize); }
  draw(ctx, view) {
    ctx.save();
    const visual = this.config.visual;
    for (const d of this.grid.query(view)) {
      if (Math.hypot(d.vx, d.vy) > visual.trailSpeed) {
        ctx.strokeStyle = 'rgba(172,205,215,.25)'; ctx.lineWidth = Math.min(d.w, d.h) * 0.4;
        ctx.beginPath(); ctx.moveTo(d.x + d.w / 2, d.y + d.h / 2);
        ctx.lineTo(d.x + d.w / 2 - d.vx * visual.trailLengthSec, d.y + d.h / 2 - d.vy * visual.trailLengthSec); ctx.stroke();
      }
      ctx.fillStyle = '#ada59a'; ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.fillStyle = '#d7caba'; ctx.fillRect(d.x, d.y, d.w, 2);
      ctx.fillStyle = '#6e6966'; ctx.fillRect(d.x + d.w - 4, d.y + 2, 4, d.h - 2);
      ctx.strokeStyle = '#2b2930'; ctx.lineWidth = 1; ctx.strokeRect(d.x, d.y, d.w, d.h);
    }
    ctx.restore();
  }
}
