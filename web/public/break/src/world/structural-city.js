import { City } from './city.js';
import { overlap } from './events.js';
import { sweepAABB } from './spatial.js';

/** Falling floors retain their IDs and broadphase memberships until impact.
 * Platform motion is axis-aligned (a leaning/shearing building, not a rigid-body
 * polygon). The visible slab and its collision AABB always coincide. */
export class StructuralCity extends City {
  constructor(...args) {
    super(...args);
    this.structures = new Map();
    this.falls = new Map();
    this.fallSequence = 0;
  }
  generate() {
    super.generate();
    const s = this.config.trackB.cellSize;
    this.config.trackB.city.forEach((spec, index) => {
      const id = `structure-${index}`, floors = [];
      for (let floor = 0; floor < spec.floors; floor++) {
        const y = this.config.trackB.groundY - (floor + 1) * s * 2;
        const blocks = [...this.blocks.values()].filter(b => b.x >= spec.x && b.x < spec.x + spec.width && b.y === y);
        const pillars = blocks.filter(b => b.w === s / 2 && b.h === s * 2);
        for (const block of blocks) {
          Object.assign(block, { structureId: id, floor, anchored: true,
            home: { x: block.x, y: block.y, w: block.w, h: block.h },
            motion: { x: 0, y: 0 }, vx: 0, vy: 0, loadBearing: pillars.includes(block) });
        }
        floors.push({ pillars: pillars.map(b => b.id), blocks: blocks.map(b => b.id) });
      }
      this.structures.set(id, { id, ...spec, floors });
    });
  }
  break(block, event = {}, collapsed = false) {
    const wasFalling = block.fallId;
    super.break(block, event, collapsed);
    if (!block.structureId) return;
    if (wasFalling && !block.solid) {
      Object.assign(block, block.home); block.fallId = null; block.vx = block.vy = 0;
      return;
    }
    // Pillar groups, rather than a single parent, own building support.
    for (const id of block.children) if (this.blocks.get(id)?.structureId) this.unsupported.delete(id);
    if (!block.loadBearing || collapsed) return;
    const structure = this.structures.get(block.structureId);
    const level = structure?.floors[block.floor];
    if (!level || level.pillars.some(id => this.blocks.get(id)?.solid)) return;
    if ([...this.falls.values()].some(f => f.structureId === block.structureId && f.floor <= block.floor)) return;
    const members = structure.floors.slice(block.floor).flatMap(f => f.blocks)
      .map(id => this.blocks.get(id)).filter(b => b?.solid && !b.fallId);
    if (!members.length) return;
    const fall = { id: `fall-${++this.fallSequence}`, structureId: structure.id, floor: block.floor,
      blocks: members, phase: 'WARNING', age: 0, offset: 0, velocity: 0, tilt: 0,
      direction: Math.sign(event.direction?.x || 1), pivotY: this.config.trackB.groundY - block.floor * this.config.trackB.cellSize * 2,
      dust: 0, position: { x: structure.x + structure.width / 2, y: block.home.y } };
    for (const b of members) b.fallId = fall.id;
    this.falls.set(fall.id, fall);
    this.bus.emit('STRUCTURAL_WARNING', { structureId: structure.id, floor: block.floor,
      position: fall.position, duration: this.config.worldAndSummon.pillarCollapseWarningSec });
  }
  update(dt) {
    for (const b of this.blocks.values()) if (b.motion) { b.motion.x = 0; b.motion.y = 0; }
    super.update(dt);
    const c = this.config.structural, t = this.config.trackB;
    for (const fall of this.falls.values()) {
      fall.age += dt; fall.dust += dt;
      const alive = fall.blocks.filter(b => b.solid);
      if (!alive.length) { this.falls.delete(fall.id); continue; }
      if (fall.phase === 'WARNING') {
        if (fall.dust >= c.dustIntervalSec) {
          fall.dust = 0;
          this.bus.emit('STRUCTURAL_DUST', { position: fall.position, direction: { x: 0, y: 1 }, baseForce: c.landingForce });
        }
        if (fall.age < this.config.worldAndSummon.pillarCollapseWarningSec) continue;
        fall.phase = 'FALLING'; fall.age = 0;
        this.bus.emit('STRUCTURAL_FALL', { structureId: fall.structureId, position: fall.position, blockIds: alive.map(b => b.id) });
      }
      fall.velocity = Math.min(t.maxSpeed, fall.velocity + t.gravity * dt);
      let deltaY = fall.velocity * dt;
      let collisionFraction = 1, struckSurface = false;
      const proposedTilt = Math.min(c.maxTilt, fall.tilt + c.tiltRate * dt);
      for (const b of alive) {
        const dx = b.home.x + (fall.pivotY - b.home.y) * proposedTilt * fall.direction - b.x;
        const region = { x: Math.min(b.x, b.x + dx), y: b.y, w: b.w + Math.abs(dx), h: b.h + deltaY };
        for (const target of this.query(region)) {
          if (target.fallId === fall.id) continue;
          const hit = sweepAABB(b, { x: dx, y: deltaY }, target);
          if (!hit || hit.overlap) continue;
          if (!target.bedrock && fall.velocity >= this.config.impact.wallBreakThreshold) {
            this.damage(target, fall.velocity, { direction: { x: fall.direction, y: 1 }, baseForce: fall.velocity });
            if (!target.solid) continue;
          }
          if (hit.time <= collisionFraction) { collisionFraction = hit.time; struckSurface = true; }
        }
      }
      deltaY *= collisionFraction;
      const nextOffset = fall.offset + deltaY;
      const nextTilt = fall.tilt + (proposedTilt - fall.tilt) * collisionFraction;
      let obstructed = false;
      // A host that has not applied a safety impulse cannot be buried by a slab.
      // Hold the assembly until the occupant exits; riders move via PLATFORM_MOVED.
      for (const b of alive) {
        const next = { ...b, x: b.home.x + (fall.pivotY - b.home.y) * nextTilt * fall.direction, y: b.home.y + nextOffset };
        for (const occupant of this.occupants()) {
          const rider = Math.abs(occupant.y + occupant.h - b.y) <= c.platformSkin && occupant.x < b.x + b.w && occupant.x + occupant.w > b.x;
          if (rider || !overlap(next, occupant)) continue;
          if (Object.hasOwn(occupant, 'holderId')) {
            // Loose props yield to a falling building; character bodies are read-only.
            if (occupant.holderId === null) { occupant.sleep = false; occupant.vx = fall.direction * c.safePushSpeed; }
            continue;
          }
          obstructed = true;
          this.bus.emit('ENTITY_IMPULSE_REQUEST', { entityId: occupant.id, velocity: { x: fall.direction * c.safePushSpeed, y: -c.safePushSpeed },
            additive: false, reason: 'FALLING_STRUCTURE_SAFETY' });
        }
      }
      if (obstructed) { fall.velocity = 0; continue; }
      fall.offset = nextOffset;
      fall.tilt = nextTilt;
      let landed = struckSurface;
      for (const b of alive) {
        const oldX = b.x, oldY = b.y;
        b.x = b.home.x + (fall.pivotY - b.home.y) * fall.tilt * fall.direction;
        b.y = b.home.y + fall.offset;
        b.motion = { x: b.x - oldX, y: b.y - oldY }; b.vx = b.motion.x / dt; b.vy = b.motion.y / dt;
        // Slabs remain collidable throughout descent; ground stops the assembly.
        if (b.y + b.h >= t.groundY) landed = true;
        this.grid.insert(b);
        this.bus.emit('PLATFORM_MOVED', { blockId: b.id, delta: { ...b.motion }, velocity: { x: b.vx, y: b.vy } });
      }
      if (!landed) continue;
      const overshoot = Math.max(...alive.map(b => b.y + b.h - t.groundY));
      for (const b of alive) {
        b.y -= Math.max(0, overshoot);
        const position = { x: b.x, y: b.y };
        super.break(b, { direction: { x: fall.direction, y: 1 }, baseForce: c.landingForce, suppressDebris: true }, true);
        this.bus.emit('STRUCTURAL_RUBBLE', { blockId: b.id, position,
          w: Math.min(b.w, c.landingDebrisWidth), h: Math.min(b.h, c.landingDebrisHeight),
          direction: { x: fall.direction, y: 1 }, baseForce: c.landingForce });
      }
      for (const b of fall.blocks) {
        // Regeneration owns the original footprint, never the fallen footprint.
        Object.assign(b, b.home); b.fallId = null; b.vx = b.vy = 0; b.motion = { x: 0, y: 0 };
      }
      this.falls.delete(fall.id);
      this.bus.emit('STRUCTURAL_LANDED', { structureId: fall.structureId,
        position: { x: fall.position.x, y: t.groundY }, direction: { x: 0, y: -1 }, baseForce: c.landingForce });
    }
  }
  draw(ctx, view) {
    super.draw(ctx, view);
    const c = this.config.structural;
    ctx.save();
    for (const b of this.blocks.values()) {
      if (!b.solid || !b.loadBearing || !overlap(view, b)) continue;
      const warning = this.falls.get(b.fallId)?.phase === 'WARNING';
      ctx.strokeStyle = warning ? c.warningColor : c.pillarColor;
      ctx.lineWidth = c.pillarStripeWidth;
      ctx.strokeRect(b.x + c.pillarStripeWidth, b.y, b.w - c.pillarStripeWidth * 2, b.h);
      for (let y = b.y; y < b.y + b.h; y += c.pillarStripeSpacing) {
        ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, Math.min(b.y + b.h, y + c.pillarStripeSpacing)); ctx.stroke();
      }
    }
    for (const fall of this.falls.values()) if (fall.phase === 'WARNING') {
      ctx.strokeStyle = c.warningColor;
      ctx.globalAlpha = Math.abs(Math.sin(fall.age * c.warningFrequency));
      for (const b of fall.blocks) if (b.solid && overlap(view, b)) {
        const shake = Math.sin(fall.age * c.warningFrequency) * c.warningShake;
        ctx.strokeRect(b.x + shake, b.y, b.w, b.h);
      }
    }
    ctx.restore();
  }
}
