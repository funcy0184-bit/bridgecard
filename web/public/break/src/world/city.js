import { overlap } from './events.js';
import { SpatialGrid, sweepAABB } from './spatial.js';

export class City {
  constructor(config, bus, occupants) {
    this.config = config; this.bus = bus; this.occupants = occupants;
    this.blocks = new Map(); this.grid = new SpatialGrid(config.trackB.cellSize);
    this.pending = new Set(); this.unsupported = new Set(); this.sequence = 0; this.time = 0;
  }
  add(rect, options = {}) {
    const t = this.config.trackB;
    const block = { ...rect, id: 'block-' + ++this.sequence, hp: t.wallHp, maxHp: t.wallHp,
      state: 'INTACT', solid: true, permanent: true, anchored: false,
      children: new Set(), supportId: null, born: -Infinity, revision: 0, ...options };
    this.blocks.set(block.id, block);
    if (block.supportId) this.blocks.get(block.supportId)?.children.add(block.id);
    if (block.solid) this.grid.insert(block);
    return block;
  }
  generate() {
    const t = this.config.trackB, s = t.cellSize;
    const groundSupports = new Map();
    // Segmented ground can crater. The lowest layer is a permanent bedrock floor.
    for (let x = 0; x < t.width; x += s) {
      this.add({ x, y: t.groundY + s, w: s, h: s }, { anchored: true, bedrock: true });
      const ground = this.add({ x, y: t.groundY, w: s, h: s }, { anchored: true });
      groundSupports.set(Math.floor(x / s), ground.id);
    }
    for (const building of t.city) {
      let supports = [];
      for (let floor = 0; floor < building.floors; floor++) {
        const y = t.groundY - (floor + 1) * s * 2;
        const left = this.add({ x: building.x, y, w: s / 2, h: s * 2 },
          { supportId: supports[0]?.id || groundSupports.get(Math.floor(building.x / s)) });
        const right = this.add({ x: building.x + building.width - s / 2, y, w: s / 2, h: s * 2 },
          { supportId: supports[1]?.id || groundSupports.get(Math.floor((building.x + building.width - s / 2) / s)) });
        // Alternating stair gaps leave a route through the interior.
        for (let col = 0; col < building.width / s; col++) {
          if (col === (floor % 2 ? 1 : building.width / s - 2)) continue;
          this.add({ x: building.x + col * s, y, w: s, h: s / 3 },
            { supportId: col < building.width / s / 2 ? left.id : right.id, hp: t.floorHp, maxHp: t.floorHp });
        }
        supports = [left, right];
      }
    }
    for (const x of [3100, 3500, 5900]) {
      this.add({ x, y: t.groundY - s * 2, w: s / 2, h: s * 2 }, { anchored: true });
      this.add({ x: x + s, y: t.groundY - s / 2, w: s, h: s / 2 }, { anchored: true });
    }
  }
  query(rect) { return this.grid.query(rect); }
  occupied(rect, ignoreId = null) {
    return this.occupants().some(body => body.id !== ignoreId && overlap(rect, body));
  }
  sweep(body, delta) {
    const region = { x: Math.min(body.x, body.x + delta.x), y: Math.min(body.y, body.y + delta.y),
      w: body.w + Math.abs(delta.x) + 0.001, h: body.h + Math.abs(delta.y) + 0.001 };
    let first = null;
    for (const block of this.grid.query(region)) {
      const hit = sweepAABB(body, delta, block);
      if (hit && (!first || hit.time < first.time)) first = { ...hit, block };
    }
    return first;
  }
  damage(block, amount, event = {}) {
    if (!block || block.bedrock || amount <= 0) return;
    if (!block.solid) {
      if (this.pending.has(block)) { block.ready = this.time + this.config.worldAndSummon.regenDelaySec; block.state = 'RUBBLE'; }
      return;
    }
    const fragile = !block.permanent && this.time - block.born < this.config.worldAndSummon.freshWallFragileSec;
    block.hp -= fragile ? block.hp : amount;
    block.state = 'DAMAGED';
    if (block.hp <= 0) this.break(block, event);
  }
  break(block, event = {}, collapsed = false) {
    if (!block.solid || block.bedrock) return;
    block.solid = false; block.revision++; block.state = collapsed ? 'COLLAPSED' : 'BREACHED';
    this.grid.remove(block);
    this.bus.emit('BLOCK_INVALIDATED', { hostBlockId: block.id, revision: block.revision });
    this.bus.emit('BLOCK_BROKEN', { block, event, collapsed });
    for (const child of block.children) this.unsupported.add(child);
    block.ready = this.time + this.config.worldAndSummon.regenDelaySec;
    block.state = 'RUBBLE';
    if (block.permanent) this.pending.add(block);
  }
  removeSummon(block, event) {
    this.break(block, event);
    this.grid.remove(block); this.blocks.delete(block.id); this.pending.delete(block);
    this.unsupported.delete(block.id);
  }
  update(dt) {
    this.time += dt;
    let budget = this.config.trackB.restoreBudget;
    for (const id of this.unsupported) {
      this.unsupported.delete(id);
      const block = this.blocks.get(id);
      if (block?.solid && !block.anchored && !this.blocks.get(block.supportId)?.solid) this.break(block, {}, true);
      if (--budget <= 0) break;
    }
    budget = this.config.trackB.restoreBudget;
    for (const block of this.pending) {
      if (this.time < block.ready) continue;
      block.state = 'REGENERATING';
      const age = this.time - block.ready, t = this.config.trackB;
      if (age < t.outlineSec + t.skeletonSec || this.occupied(block)) continue;
      if (block.supportId && !this.blocks.get(block.supportId)?.solid) continue;
      block.hp = block.maxHp; block.solid = true; block.state = 'INTACT'; block.revision++;
      this.grid.insert(block); this.pending.delete(block);
      this.bus.emit('BLOCK_RESTORED', { hostBlockId: block.id, revision: block.revision });
      if (--budget <= 0) break;
    }
  }
  draw(ctx, view) {
    for (const b of this.blocks.values()) {
      if (!overlap(view, b)) continue;
      if (!b.solid) {
        if (b.state !== 'REGENERATING') continue;
        const t = this.config.trackB, age = this.time - b.ready;
        ctx.strokeStyle = this.config.visual.regenColor; ctx.lineWidth = 1; ctx.globalAlpha = 0.45; ctx.strokeRect(b.x, b.y, b.w, b.h);
        if (age > t.outlineSec) {
          const progress = Math.min(1, (age - t.outlineSec) / t.skeletonSec);
          ctx.beginPath(); ctx.moveTo(b.x, b.y + b.h); ctx.lineTo(b.x, b.y + b.h * (1 - progress));
          ctx.moveTo(b.x + b.w, b.y + b.h); ctx.lineTo(b.x + b.w, b.y + b.h * (1 - progress)); ctx.stroke();
          const scanY = b.y + b.h * (1 - progress);
          ctx.globalAlpha = 0.6; ctx.fillStyle = this.config.visual.regenColor;
          ctx.fillRect(b.x, scanY, b.w, 2);
          ctx.globalAlpha = 0.09; ctx.fillRect(b.x, scanY, b.w, b.h * progress);
        }
        ctx.globalAlpha = 1; continue;
      }
      ctx.fillStyle = b.bedrock ? '#1c2027' : b.permanent ? '#454951' : '#607581';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.permanent ? '#68717b' : '#9cb6c4';
      ctx.fillRect(b.x, b.y, b.w, 2);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(b.x + b.w - 3, b.y + 2, 3, b.h - 2);
      ctx.strokeStyle = '#252a32'; ctx.strokeRect(b.x, b.y, b.w, b.h);
      if (b.hp < b.maxHp) {
        ctx.strokeStyle = '#151820'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(b.x + b.w * 0.2, b.y);
        ctx.lineTo(b.x + b.w * 0.6, b.y + b.h * 0.4); ctx.lineTo(b.x + b.w * 0.35, b.y + b.h); ctx.stroke();
      }
    }
  }
}
