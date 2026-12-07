import { EventBus, clamp, normalized, overlap } from './events.js';
import { City } from './city.js';
import { Summons } from './summon.js';
import { Destruction } from '../destruction/impact.js';
import { Debris } from '../destruction/debris.js';
import { Camera } from '../camera/camera.js';
import { Feedback } from '../vfx/feedback.js';
import { ImpactAudio } from '../audio/impact-audio.js';

export class TrackB {
  constructor({ config, bus = new EventBus(), getActors = () => [], generateCity = true, cityClass = City }) {
    this.config = config; this.bus = bus; this.getActors = getActors; this.accumulator = 0;
    this.time = 0; this.charges = new Map(); this.seen = new Map(); this.disposed = false;
    this.city = new cityClass(config, bus, () => [...getActors(), ...(this.debris?.bodies() || [])]);
    this.destruction = new Destruction(config, bus, this.city);
    this.debris = new Debris(config, bus, this.city, this.destruction, getActors);
    this.summons = new Summons(config, bus, this.city, this.debris, getActors);
    this.camera = new Camera(config); this.feedback = new Feedback(config); this.audio = new ImpactAudio(config);
    const on = (type, callback) => bus.on(type, event => { if (!this.disposed) callback(event); });
    this.off = [
      on('IMPACT_EVENT', event => {
        if (!this.once(event)) return;
        this.destruction.impact(event); this.present(event);
      }),
      on('CLASH_SHOCKWAVE', event => {
        if (!this.once(event)) return;
        this.destruction.shockwave(event);
        this.present({ ...event, baseForce: event.totalForce, direction: event.direction || { x: 0, y: -1 } });
      }),
      on('GRAB_DRAG_SCRAPE', event => {
        this.destruction.scrape(event);
        this.present({ ...event, baseForce: config.trackB.scrapeDamagePerSec, direction: event.direction || { x: 1, y: 0 } });
      }),
      on('SUMMON_REQUEST', event => { if (this.once(event)) this.summons.request(event); }),
      on('CHARGE_TICK', event => {
        const charge = { ...event, pulse: this.charges.get(event.sourceId)?.pulse || 0, chargeLevel: clamp(event.chargeLevel, 0, 1),
          battleMomentum: clamp(event.battleMomentum, 0, 1), time: this.time };
        this.charges.set(event.sourceId, charge);
        if (charge.chargeLevel > config.trackB.lowRatio) this.debris.fields.set(event.sourceId, charge);
        else this.debris.fields.delete(event.sourceId);
      }),
      on('CHARGE_BROKEN', event => { this.charges.delete(event.sourceId); this.debris.fields.delete(event.sourceId); }),
      on('DEBRIS_STRIKE', event => this.debris.strike(event)),
      on('DEBRIS_LANDED', event => this.present(event)),
      on('BLOCK_BROKEN', event => {
        if (!event.event.suppressDebris) this.debris.fromBlock(event);
        this.present({ position: { x: event.block.x, y: event.block.y },
          direction: event.event.direction || { x: 0, y: 1 }, baseForce: event.event.baseForce || config.impact.wallBreakThreshold });
      }),
    ];
    if (generateCity) {
      this.city.generate();
      for (const seed of config.trackB.debrisSeeds) {
        const body = this.debris.spawn({ x: seed.x, y: config.trackB.groundY - seed.size, w: seed.size, h: seed.size });
        body.vx = body.vy = 0; body.sleep = true;
      }
    }
  }
  once(event) {
    const id = event.eventId || event.requestId;
    if (!id) return true;
    if (this.seen.has(id)) return false;
    this.seen.set(id, true);
    if (this.seen.size > this.config.trackB.eventHistoryLimit) this.seen.delete(this.seen.keys().next().value);
    return true;
  }
  present(event) {
    const value = { ...event, direction: normalized(event.direction), baseForce: event.baseForce ?? this.config.impact.baseForce };
    this.feedback.impact(value); this.camera.impact(value); this.audio.impact(value);
  }
  ResolveWallCollision(entity, kineticEnergy, normal, blockId) {
    return this.destruction.ResolveWallCollision(entity, kineticEnergy, normal, blockId);
  }
  update(realDt, viewport = { width: 1280, height: 720 }) {
    if (this.disposed || !Number.isFinite(realDt) || realDt < 0) return;
    const t = this.config.trackB;
    this.accumulator += Math.min(realDt, t.fixedStep * t.maxSteps);
    this.camera.update(realDt, this.getActors(), viewport.width, viewport.height);
    const view = this.camera.view(viewport.width, viewport.height);
    while (this.accumulator + Number.EPSILON >= t.fixedStep) {
      this.time += t.fixedStep; this.city.update(t.fixedStep); this.summons.update();
      this.updateCharges(t.fixedStep); this.debris.update(t.fixedStep, this.time, view);
      this.feedback.update(t.fixedStep, view); this.accumulator -= t.fixedStep;
    }
  }
  updateCharges(dt) {
    const t = this.config.trackB;
    for (const [id, field] of this.charges) {
      if (this.time - field.time > t.chargeFieldTimeout) { this.charges.delete(id); this.debris.fields.delete(id); continue; }
      field.pulse = (field.pulse || 0) + dt;
      if (field.pulse < t.chargePulseSec) continue;
      field.pulse -= t.chargePulseSec;
      const level = field.chargeLevel, momentum = field.battleMomentum, radius = t.chargeRadius * level;
      const rect = { x: field.position.x - radius, y: field.position.y - radius, w: radius * 2, h: radius * 2 };
      for (const block of this.city.query(rect)) {
        const distance = Math.hypot(clamp(field.position.x, block.x, block.x + block.w) - field.position.x,
          clamp(field.position.y, block.y, block.y + block.h) - field.position.y);
        if (distance > radius) continue;
        const damage = t.chargeDamagePerSec * t.chargePulseSec * level * level * (1 - distance / Math.max(radius, 1));
        const canCollapse = momentum >= t.chargeHighMomentum && level >= t.chargeHighMomentum;
        const canCrack = momentum >= t.chargeMidMomentum || block.y >= t.groundY;
        if (canCrack) this.city.damage(block, canCollapse ? damage : Math.min(damage, Math.max(0, block.hp - 1)),
          { sourceId: id, direction: normalized({ x: block.x - field.position.x, y: block.y - field.position.y }), baseForce: damage });
      }
      this.present({ position: field.position, direction: { x: 0, y: -1 }, baseForce: this.config.impact.baseForce * level * level * 0.2 });
      if (level >= t.mediumRatio && momentum >= t.chargeMidMomentum) {
        for (const actor of this.getActors()) if (actor.id !== id && overlap(rect, actor))
          this.bus.emit('ENTITY_IMPULSE_REQUEST', { entityId: actor.id,
            velocity: { x: Math.sign(actor.x - field.position.x) * t.pressureImpulse * level, y: 0 },
            reason: 'CHARGE_PRESSURE', additive: true });
      }
    }
  }
  draw(ctx, viewport, drawActors = () => {}) {
    const view = this.camera.view(viewport.width, viewport.height);
    ctx.save(); this.camera.transform(ctx, viewport.width, viewport.height);
    this.city.draw(ctx, view); this.summons.draw(ctx); this.feedback.draw(ctx);
    this.debris.draw(ctx, view); drawActors(ctx); ctx.restore();
  }
  stats() {
    return { blocks: this.city.blocks.size, solidBlocks: this.city.grid.memberships.size, pending: this.city.pending.size,
      debris: this.debris.bodies().length, sleeping: this.debris.bodies().filter(d => d.sleep).length,
      particles: this.feedback.particles.filter(p => p.life > 0).length, rememberedEvents: this.seen.size };
  }
  async dispose() {
    this.disposed = true; for (const off of this.off) off();
    this.charges.clear(); this.debris.fields.clear(); this.seen.clear(); await this.audio.dispose();
  }
}
export { EventBus, loadTuning } from './events.js';
