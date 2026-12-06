import { overlap } from './events.js';

export class Summons {
  constructor(config, bus, city, debris, actors) {
    this.config = config; this.bus = bus; this.city = city; this.debris = debris; this.actors = actors;
    this.queues = new Map(); this.next = new Map(); this.sequence = 0;
  }
  request(request) {
    const actor = this.actors().find(a => a.id === request.sourceId);
    if (!actor || !['WALL', 'PLATFORM_LOW', 'PLATFORM_AIR'].includes(request.kind)) return this.reject(request, 'INVALID');
    if (this.city.time < (this.next.get(actor.id) || 0)) return this.reject(request, 'INTERVAL');
    const t = this.config.trackB, low = request.kind === 'PLATFORM_LOW', wall = request.kind === 'WALL';
    const rect = { x: actor.x + (low ? -t.cellSize / 2 : (actor.facing || 1) * t.summonOffset),
      y: actor.y + actor.h - (wall ? t.cellSize * 3 : t.platformRise), w: wall ? t.cellSize : t.cellSize * 3,
      h: wall ? t.cellSize * 3 : t.cellSize / 2 };
    const reserved = [...this.queues.values()].flat().some(b => overlap(rect, b.rect));
    if (rect.x < 0 || rect.x + rect.w > t.width || rect.y < 0 || rect.y + rect.h > t.height ||
        reserved || this.city.query(rect).length || this.city.occupied(rect, low ? actor.id : null))
      return this.reject(request, 'OCCUPIED');
    const queue = this.queues.get(actor.id) || [];
    if (queue.length >= this.config.worldAndSummon.maxSummonedWallsPerPlayer) {
      const old = queue.shift();
      // Suppress per-cell bodies here. FIFO retirement creates exactly two pickup chunks.
      for (const block of old.blocks) this.city.removeSummon(block, { sourceId: actor.id, suppressDebris: true });
      this.debris.spawn({ x: old.rect.x, y: old.rect.y, w: t.debrisSize, h: t.debrisSize }, { sourceId: actor.id });
      this.debris.spawn({ x: old.rect.x + t.debrisSize, y: old.rect.y, w: t.debrisSize, h: t.debrisSize }, { sourceId: actor.id });
    }
    const item = { id: 'summon-' + ++this.sequence, rect, blocks: [], ready: this.city.time + t.summonPreludeSec, solid: false };
    queue.push(item); this.queues.set(actor.id, queue); this.next.set(actor.id, this.city.time + t.summonIntervalSec);
    if (low) this.bus.emit('ENTITY_IMPULSE_REQUEST', { entityId: actor.id, velocity: { x: 0, y: -t.platformLift }, reason: 'SUMMON_PLATFORM' });
    this.bus.emit('SUMMON_ACCEPTED', { requestId: request.requestId, sourceId: actor.id, summonId: item.id });
    return item;
  }
  reject(request, reason) { this.bus.emit('SUMMON_REJECTED', { requestId: request.requestId, reason }); return null; }
  update() {
    const s = this.config.trackB.cellSize;
    for (const queue of this.queues.values()) for (const item of queue) {
      if (item.solid || this.city.time < item.ready || this.city.occupied(item.rect) || this.city.query(item.rect).length) continue;
      for (let y = item.rect.y; y < item.rect.y + item.rect.h; y += s)
        for (let x = item.rect.x; x < item.rect.x + item.rect.w; x += s)
          item.blocks.push(this.city.add({ x, y, w: Math.min(s, item.rect.x + item.rect.w - x), h: Math.min(s, item.rect.y + item.rect.h - y) },
            { permanent: false, anchored: true, born: this.city.time }));
      item.solid = true;
    }
  }
  draw(ctx) {
    ctx.strokeStyle = 'rgba(164,224,243,.55)';
    for (const queue of this.queues.values()) for (const item of queue) if (!item.solid)
      ctx.strokeRect(item.rect.x, item.rect.y, item.rect.w, item.rect.h);
  }
}
