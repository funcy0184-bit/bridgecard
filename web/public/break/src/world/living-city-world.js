import { ChargeEnvironmentVfx } from '../vfx/charge-environment.js';
import { TrackB } from './track-b.js';
import { StructuralCity } from './structural-city.js';
import { Destruction } from '../destruction/impact.js';
import { clamp } from './events.js';
import { sweepAABB } from './spatial.js';

class V44Destruction extends Destruction {
  ResolveWallCollision(entity, energy, normal, blockId) {
    const result = super.ResolveWallCollision(entity, energy, normal, blockId);
    if (result.kind === 'PENETRATE') {
      // V4.4 explicitly defines velocity loss; V4.3 defined energy loss.
      const remaining = 1 - this.config.impact.wallKineticDecay;
      const velocity = entity.velocity || { x: entity.vx || 0, y: entity.vy || 0 };
      result.velocity = { x: velocity.x * remaining, y: velocity.y * remaining };
      result.kineticEnergy = energy * remaining;
    }
    return result;
  }
}

/** Read-only collision snapshots and explicit commands form the Track A bridge.
 * No character input, state machine, combat arbitration or health is owned here. */
export class LivingCityWorld extends TrackB {
  constructor(options) {
    super({ ...options, cityClass: StructuralCity });
    this.destruction = new V44Destruction(this.config, this.bus, this.city);
    this.debris.destruction = this.destruction;
    this.chargeVisual = new ChargeEnvironmentVfx(this.config);
    this.off.push(
      this.bus.on('STRUCTURAL_RUBBLE', event => this.spawnStructuralRubble(event)),
      this.bus.on('STRUCTURAL_DUST', event => this.feedback.impact(event)),
      this.bus.on('STRUCTURAL_LANDED', event => this.present(event)),
    );
  }
  draw(ctx, viewport, drawActors = () => {}) {
    const view = this.camera.view(viewport.width, viewport.height);
    ctx.save(); this.camera.transform(ctx, viewport.width, viewport.height);
    this.city.draw(ctx, view); this.summons.draw(ctx);
    this.chargeVisual.draw(ctx, this.charges, this.time); this.feedback.draw(ctx);
    this.debris.draw(ctx, view); drawActors(ctx); ctx.restore();
  }
  update(dt, viewport) {
    super.update(dt, viewport);
    // A projectile that has settled becomes usable rubble again.
    for (const body of this.debris.pool) if (body.active && body.sleep && body.thrown) {
      body.thrown = false; body.hitIds.clear();
    }
  }
  spawnStructuralRubble(event) {
    if (!this.debris.pool.some(d => !d.active)) {
      const distance = this.config.structural.rubbleReclaimDistance;
      const candidate = this.debris.bodies().filter(d => d.sleep && d.holderId === null && !d.thrown &&
        Math.hypot(d.x - event.position.x, d.y - event.position.y) > distance &&
        this.getActors().every(a => Math.hypot(d.x - a.x, d.y - a.y) > distance))
        .sort((a, b) => Math.hypot(b.x - event.position.x, b.y - event.position.y) - Math.hypot(a.x - event.position.x, a.y - event.position.y))[0];
      if (candidate) {
        this.bus.emit('DEBRIS_INVALIDATED', { debrisId: candidate.id, reason: 'DISTANT_SLEEP_RECLAIM' });
        this.debris.grid.remove(candidate); candidate.active = false;
        candidate.reclaimGeneration = (candidate.reclaimGeneration || 0) + 1;
        candidate.id = `debris-${this.debris.pool.indexOf(candidate)}-r${candidate.reclaimGeneration}`;
      }
    }
    return this.debris.spawn({ x: event.position.x, y: event.position.y, w: event.w, h: event.h }, event);
  }
  isBlockAlive(id) { return this.city.blocks.get(id)?.solid === true; }
  resolveWallCollision(entity, kineticEnergy, normal, blockId) {
    return this.destruction.ResolveWallCollision(entity, kineticEnergy, normal, blockId);
  }
  queryPlatforms(rect) {
    const blocks = this.city.query(rect).map(b => this.platformSnapshot(b, 'BLOCK'));
    const debris = this.debris.platforms(rect).filter(d => !d.thrown && d.vy <= this.config.structural.hopMaxFallSpeed)
      .map(d => this.platformSnapshot(d, 'DEBRIS'));
    return [...blocks, ...debris];
  }
  platformSnapshot(body, kind) {
    return { id: body.id, blockId: kind === 'BLOCK' ? body.id : null, kind,
      x: body.x, y: body.y, w: body.w, h: body.h,
      vx: body.vx || 0, vy: body.vy || 0, delta: { ...(body.motion || { x: 0, y: 0 }) },
      oneWay: kind === 'DEBRIS', revision: body.revision || 0 };
  }
  sweep(body, delta) {
    let hit = this.city.sweep(body, delta);
    // Debris Hop is a top-face-only platform. It must not snag an actor's side.
    if (delta.y > 0) {
      const region = { x: Math.min(body.x, body.x + delta.x), y: body.y,
        w: body.w + Math.abs(delta.x), h: body.h + delta.y };
      for (const debris of this.debris.platforms(region)) {
        if (debris.thrown || debris.vy > this.config.structural.hopMaxFallSpeed || body.y + body.h > debris.y + this.config.structural.platformSkin) continue;
        const candidate = sweepAABB(body, delta, debris);
        if (candidate?.normal.y === -1 && (!hit || candidate.time < hit.time))
          hit = { ...candidate, block: this.platformSnapshot(debris, 'DEBRIS'), debrisId: debris.id };
      }
    }
    return hit ? { ...hit, block: hit.debrisId ? hit.block : this.platformSnapshot(hit.block, 'BLOCK') } : null;
  }
  queryNearestDebris(actor, battleMomentum = 0) {
    const d = this.debris.nearest(actor, battleMomentum);
    return d ? { ...this.platformSnapshot(d, 'DEBRIS'), mass: d.mass } : null;
  }
  pickupDebris(debrisId, actor, battleMomentum = 0) {
    const d = this.debris.pool.find(body => body.active && body.id === debrisId);
    if (!d || !actor?.id) return false;
    const t = this.config.trackB;
    const maxMass = t.pickupBaseMass + (t.pickupMaxMass - t.pickupBaseMass) * clamp(battleMomentum, 0, 1);
    if (d.mass > maxMass || d.thrown || Math.hypot(d.x - actor.x, d.y - actor.y) >= t.pickupRadius) return false;
    if (this.city.sweep({ x: actor.x, y: actor.y, w: 1, h: 1 }, { x: d.x - actor.x, y: d.y - actor.y })) return false;
    return this.debris.acquire(debrisId, actor.id);
  }
  moveHeldDebris(id, holderId, rect) { return this.debris.moveHeld(id, holderId, rect); }
  spawnThrownDebris({ debrisId, holderId, position, velocity, sourceId, w, h }) {
    if (!velocity || !Number.isFinite(velocity.x) || !Number.isFinite(velocity.y)) return null;
    const speed = Math.hypot(velocity.x, velocity.y), factor = Math.min(1, this.config.trackB.maxSpeed / (speed || 1));
    const bounded = { x: velocity.x * factor, y: velocity.y * factor };
    if (debrisId) {
      const body = this.debris.pool.find(d => d.active && d.id === debrisId && d.holderId === holderId);
      if (!body) return null;
      if (position) {
        const rect = { ...body, ...position };
        if (this.city.query(rect).length) return null;
        this.debris.moveHeld(debrisId, holderId, position);
      }
      return this.debris.release(debrisId, holderId, bounded) ? this.platformSnapshot(body, 'DEBRIS') : null;
    }
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    const rect = { ...position, w: w ?? this.config.trackB.debrisSize, h: h ?? this.config.trackB.debrisSize };
    if (!(rect.w > 0 && rect.h > 0) || this.city.query(rect).length) return null;
    const d = this.debris.spawn(rect, { sourceId });
    if (!d) return null;
    Object.assign(d, { vx: bounded.x, vy: bounded.y, thrown: true, ownerId: sourceId });
    return this.platformSnapshot(d, 'DEBRIS');
  }
}
