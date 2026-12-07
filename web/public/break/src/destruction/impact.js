import { normalized, clamp } from '../world/events.js';

export class Destruction {
  constructor(config, bus, city) { this.config = config; this.bus = bus; this.city = city; }
  ResolveWallCollision(entity, kineticEnergy, impactNormal, hostBlockId) {
    const c = this.config, t = c.trackB;
    const block = this.city.blocks.get(hostBlockId) || this.city.query({ x: entity.x - 0.01, y: entity.y - 0.01, w: entity.w + 0.02, h: entity.h + 0.02 })[0];
    const normal = normalized(impactNormal), velocity = entity.velocity || { x: entity.vx || 0, y: entity.vy || 0 };
    if (!block?.solid) return { kind: 'CLEAR', kineticEnergy, velocity };
    const event = { sourceId: entity.ownerId ?? entity.id, position: { x: entity.x + entity.w / 2, y: entity.y + entity.h / 2 },
      direction: normalized({ x: -normal.x, y: -normal.y }), baseForce: kineticEnergy };
    const remainingEnergy = Math.max(0, kineticEnergy * (1 - c.impact.wallKineticDecay));
    const ratio = Math.sqrt(1 - c.impact.wallKineticDecay);
    if (!block.bedrock && kineticEnergy >= c.impact.wallBreakThreshold) {
      this.city.break(block, event);
      return { kind: 'PENETRATE', hostBlockId: block.id, kineticEnergy: remainingEnergy,
        velocity: { x: velocity.x * ratio, y: velocity.y * ratio } };
    }
    const fragile = !block.permanent && this.city.time - block.born < c.worldAndSummon.freshWallFragileSec;
    if (kineticEnergy >= c.impact.wallBreakThreshold * t.lowRatio || fragile) this.city.damage(block, kineticEnergy, event);
    const dot = velocity.x * normal.x + velocity.y * normal.y;
    const reflected = { x: (velocity.x - 2 * dot * normal.x) * t.bounceRetention,
      y: (velocity.y - 2 * dot * normal.y) * t.bounceRetention };
    if (kineticEnergy >= c.impact.wallBreakThreshold * t.mediumRatio || block.bedrock) {
      if (!block.bedrock) this.city.break(block, event);
      return { kind: 'BOUNCE', hostBlockId: block.id, kineticEnergy: remainingEnergy, velocity: reflected };
    }
    if (block.solid && kineticEnergy >= c.impact.wallBreakThreshold * t.lowRatio)
      return { kind: 'EMBED', hostBlockId: block.id, revision: block.revision, maxDuration: (c.grabAndEmbed ?? c.chargeAndGrab).wallEmbedMaxSec,
        kineticEnergy: 0, velocity: { x: 0, y: 0 } };
    return { kind: 'STOP', kineticEnergy: 0, velocity: { x: 0, y: 0 } };
  }
  impact(event) {
    const force = event.baseForce ?? this.config.impact.baseForce;
    const region = { x: event.position.x - 1, y: event.position.y - 1, w: 2, h: 2 };
    const blocks = this.city.query(region);
    const direction = normalized(event.direction);
    for (const block of blocks) {
      const result = this.ResolveWallCollision({ ...region, id: event.sourceId,
        velocity: { x: direction.x * force, y: direction.y * force } }, force,
      { x: -direction.x, y: -direction.y }, block.id);
      this.bus.emit('WALL_COLLISION_RESOLVED', { eventId: event.eventId, entityId: event.entityId, ...result });
    }
    // Attacks can reset the timer of a visible reconstruction before it becomes solid.
    for (const block of this.city.pending) {
      if (event.position.x >= block.x && event.position.x <= block.x + block.w &&
          event.position.y >= block.y && event.position.y <= block.y + block.h) this.city.damage(block, force, event);
    }
  }
  shockwave(event) {
    const t = this.config.trackB, scale = clamp(event.totalForce / this.config.impact.baseForce, 0, 3);
    const radius = t.clashRadius * Math.sqrt(scale);
    const region = { x: event.position.x - radius, y: event.position.y - radius, w: radius * 2, h: radius * 2 };
    for (const block of this.city.query(region)) {
      const x = clamp(event.position.x, block.x, block.x + block.w);
      const y = clamp(event.position.y, block.y, block.y + block.h);
      const distance = Math.hypot(x - event.position.x, y - event.position.y);
      if (distance >= radius) continue;
      this.city.damage(block, event.totalForce * (1 - distance / radius), {
        ...event, baseForce: event.totalForce,
        direction: normalized({ x: x - event.position.x, y: y - event.position.y }) });
    }
  }
  scrape(event) {
    const t = this.config.trackB;
    for (const block of this.city.query({ x: event.position.x - 2, y: event.position.y - 2, w: 4, h: 4 }))
      this.city.damage(block, t.scrapeDamagePerSec * Math.min(event.dt, t.fixedStep * t.maxSteps), event);
  }
}
