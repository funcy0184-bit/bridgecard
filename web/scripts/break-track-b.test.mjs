import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TrackB, EventBus } from '../public/break/src/world/track-b.js';

const config = JSON.parse(await readFile(new URL('../public/break/config/v43-tuning.json', import.meta.url), 'utf8'));
function setup(actors = [], generateCity = false) {
  const bus = new EventBus(), track = new TrackB({ config, bus, getActors: () => actors, generateCity });
  return { track, bus, actors };
}
function advance(track, seconds) {
  for (let t = 0; t < seconds; t += 1 / 60) track.update(1 / 60);
}
const rectangle = { x: 500, y: 500, w: 64, h: 64 };
function strike(bus, force, position = { x: 510, y: 510 }) {
  bus.emit('IMPACT_EVENT', { sourceId: 'p1', position, direction: { x: 1, y: 0 }, baseForce: force });
}
test('configuration is the single tuning source', () => {
  assert.equal(config.impact.baseForce, 3000);
  assert.equal(config.impact.wallKineticDecay, 0.3);
  assert.equal(config.worldAndSummon.regenDelaySec, 12);
});
test('three walls consume energy independently, CCD returns earliest contact', () => {
  const { track } = setup();
  const walls = [500, 700, 900].map(x => track.city.add({ ...rectangle, x }, { anchored: true }));
  const body = { id: 'p1', x: 400, y: 510, w: 28, h: 40, velocity: { x: 3000, y: 0 } };
  assert.equal(track.city.sweep(body, { x: 1000, y: 0 }).block.id, walls[0].id);
  let energy = 3000;
  for (const wall of walls) {
    const hit = track.ResolveWallCollision(body, energy, { x: -1, y: 0 }, wall.id);
    assert.equal(hit.kind, 'PENETRATE'); assert.ok(hit.velocity.x < body.velocity.x);
    assert.ok(Math.abs(hit.kineticEnergy - energy * 0.7) < 1e-8);
    energy = hit.kineticEnergy; body.velocity = hit.velocity;
  }
  assert.ok(walls.every(w => !w.solid));
});
test('low impact embeds in a valid host and invalidation releases its reference', () => {
  const { track, bus } = setup(), block = track.city.add(rectangle);
  const invalid = []; bus.on('BLOCK_INVALIDATED', e => invalid.push(e));
  const hit = track.ResolveWallCollision({ ...rectangle, vx: 300, vy: 0 }, 300, { x: -1, y: 0 }, block.id);
  assert.equal(hit.kind, 'EMBED'); assert.equal(hit.hostBlockId, block.id); assert.equal(block.state, 'DAMAGED');
  strike(bus, 3000); assert.equal(invalid[0].hostBlockId, block.id);
  assert.equal(track.city.query(rectangle).length, 0);
});
test('medium impact makes a local hole and returns a reflected velocity', () => {
  const { track } = setup(), block = track.city.add(rectangle);
  const hit = track.ResolveWallCollision({ ...rectangle, vx: 600, vy: 10 }, 600, { x: -1, y: 0 }, block.id);
  assert.equal(hit.kind, 'BOUNCE'); assert.ok(hit.velocity.x < 0); assert.equal(block.solid, false);
});
test('only unsupported descendants collapse', () => {
  const { track, bus } = setup(), base = track.city.add(rectangle);
  const child = track.city.add({ ...rectangle, y: 400 }, { supportId: base.id });
  const separate = track.city.add({ ...rectangle, x: 800 }, { anchored: true });
  strike(bus, 3000); advance(track, 0.1);
  assert.equal(child.solid, false); assert.equal(separate.solid, true);
});
test('regeneration waits, renders a non-solid phase, and defers occupied blocks', () => {
  const actor = { id: 'p1', ...rectangle }, { track, bus } = setup([actor]), block = track.city.add(rectangle);
  strike(bus, 3000);
  for (const d of track.debris.bodies()) { d.active = false; track.debris.grid.remove(d); }
  advance(track, 12.2); assert.equal(block.state, 'REGENERATING'); assert.equal(block.solid, false);
  advance(track, 2); assert.equal(block.solid, false);
  actor.x = 100; advance(track, 0.1); assert.equal(block.state, 'INTACT');
});
test('impact interrupts a ghost reconstruction and repeated lifecycle remains bounded', () => {
  const { track, bus } = setup(), block = track.city.add(rectangle);
  for (let round = 0; round < 3; round++) {
    strike(bus, 3000); advance(track, 12.1); strike(bus, 3000);
    advance(track, 1); assert.equal(block.solid, false);
    for (const d of track.debris.bodies()) { d.active = false; track.debris.grid.remove(d); }
    advance(track, 13.4); assert.equal(block.solid, true);
  }
  assert.equal(track.city.blocks.size, 1); assert.equal(track.city.pending.size, 0);
});
test('three summon types, legal space and FIFO retirement', () => {
  const actor = { id: 'p1', x: 1000, y: 1000, w: 28, h: 88, facing: 1 };
  const { track, bus } = setup([actor]); const impulses = [];
  bus.on('ENTITY_IMPULSE_REQUEST', e => impulses.push(e));
  for (const [i, kind] of ['WALL', 'PLATFORM_AIR', 'PLATFORM_LOW', 'WALL'].entries()) {
    actor.x = 1000 + i * 400; actor.y = 1000;
    bus.emit('SUMMON_REQUEST', { sourceId: 'p1', kind, requestId: 's' + i });
    if (kind === 'PLATFORM_LOW') { assert.equal(impulses.at(-1).reason, 'SUMMON_PLATFORM'); actor.y -= 300; }
    advance(track, 0.7);
  }
  const queue = track.summons.queues.get('p1');
  assert.equal(queue.length, 3); assert.ok(queue.every(s => s.solid));
  assert.equal(track.debris.bodies().length, 2);
  const rejected = []; bus.on('SUMMON_REJECTED', e => rejected.push(e));
  actor.x = queue[2].rect.x - config.trackB.summonOffset; actor.y = 1000;
  bus.emit('SUMMON_REQUEST', { sourceId: 'p1', kind: 'WALL' });
  assert.equal(rejected.at(-1).reason, 'OCCUPIED');
});
test('summon never solidifies into an opponent and fresh structures break to light hits', () => {
  const actor = { id: 'p1', x: 100, y: 400, w: 28, h: 88, facing: 1 };
  const enemy = { id: 'p2', x: 1500, y: 400, w: 28, h: 88 };
  const { track, bus } = setup([actor, enemy]);
  bus.emit('SUMMON_REQUEST', { sourceId: 'p1', kind: 'WALL' });
  const item = track.summons.queues.get('p1')[0]; enemy.x = item.rect.x; enemy.y = item.rect.y;
  advance(track, 1); assert.equal(item.solid, false);
  enemy.x = 1500; advance(track, 0.02); assert.equal(item.solid, true);
  const block = item.blocks[0];
  strike(bus, 1, { x: block.x + 1, y: block.y + 1 }); assert.equal(block.solid, false);
});
test('equal clash total force destroys local blocks without declaring a winner', () => {
  const { track, bus } = setup(), block = track.city.add(rectangle);
  bus.emit('CLASH_SHOCKWAVE', { position: { x: 510, y: 510 }, totalForce: 6000, sourceId: null });
  assert.equal(block.solid, false); assert.ok(track.feedback.waves.some(w => w.life > 0));
});
test('charge pulses accumulate, momentum gates collapse, break releases debris immediately', () => {
  const { track, bus } = setup();
  const block = track.city.add({ x: 500, y: 1500, w: 64, h: 64 });
  const d = track.debris.spawn({ x: 510, y: 1430, w: 28, h: 28 }); d.vx = d.vy = 0;
  for (let i = 0; i < 120; i++) {
    bus.emit('CHARGE_TICK', { sourceId: 'p1', position: { x: 510, y: 1500 }, chargeLevel: 0.9, battleMomentum: 0.1 });
    track.update(1 / 60);
  }
  assert.ok(block.hp < block.maxHp); assert.ok(block.solid); assert.ok(d.y < 1430);
  bus.emit('CHARGE_BROKEN', { sourceId: 'p1' });
  assert.equal(track.debris.fields.size, 0);
  const old = d.vy; track.update(1 / 60); assert.ok(d.vy > old);
});
test('pickup ownership, released shell strike and hop query', () => {
  const { track, bus } = setup(), actor = { id: 'p1', x: 100, y: 100, w: 28, h: 88 };
  const d = track.debris.spawn({ x: 140, y: 100, w: 28, h: 28 });
  assert.equal(track.debris.nearest(actor, 1), d);
  assert.equal(track.debris.acquire(d.id, 'p1'), true);
  assert.equal(track.debris.acquire(d.id, 'p2'), false);
  assert.equal(track.debris.release(d.id, 'p2', { x: 1000, y: 0 }), false);
  assert.equal(track.debris.release(d.id, 'p1', { x: 1000, y: 0 }), true);
  bus.emit('DEBRIS_STRIKE', { debrisId: d.id, sourceId: 'p1', direction: { x: 1, y: 0 }, baseForce: 3000 });
  assert.equal(d.vx, 3000); assert.equal(track.debris.platforms({ x: 100, y: 80, w: 100, h: 60 })[0], d);
});
test('sleep is stable and destruction wakes its support', () => {
  const { track } = setup(), floor = track.city.add({ x: 0, y: 400, w: 1000, h: 64 }, { anchored: true });
  const d = track.debris.spawn({ x: 150, y: 370, w: 28, h: 28 }); d.vx = d.vy = 0;
  advance(track, 8); assert.equal(d.sleep, true); const old = d.y;
  track.city.break(floor); advance(track, 0.1); assert.ok(d.y > old); assert.equal(d.sleep, false);
});
test('pool caps, event deduplication, finite city simulation and disposal', async () => {
  const { track, bus } = setup([], true);
  for (let i = 0; i < 500; i++) {
    track.debris.spawn({ x: 3000, y: 900, w: 28, h: 28 });
    bus.emit('IMPACT_EVENT', { eventId: String(i), position: { x: 3000, y: 1000 }, direction: { x: 1, y: 0 }, baseForce: 100 });
    track.update(1 / 60);
  }
  for (let round = 0; round < 40; round++) {
    bus.emit('CLASH_SHOCKWAVE', { position: { x: 900 + (round % 4) * 900, y: 1300 }, totalForce: 6000 });
    advance(track, 15);
  }
  assert.ok(track.stats().debris <= config.trackB.debrisLimit);
  assert.ok(track.stats().particles <= config.trackB.particleLimit);
  assert.ok(track.seen.size <= config.trackB.eventHistoryLimit);
  assert.equal(track.city.blocks.size, 468);
  const event = { eventId: 'dedup-test', sourceId: 'p1', position: { x: 3000, y: 800 }, direction: { x: 1, y: 0 }, baseForce: 3000 };
  bus.emit('IMPACT_EVENT', event);
  const waveCursor = track.feedback.waveCursor;
  bus.emit('IMPACT_EVENT', event);
  assert.equal(track.feedback.waveCursor, waveCursor);
  assert.ok(track.debris.bodies().every(d => [d.x, d.y, d.vx, d.vy].every(Number.isFinite)));
  await track.dispose(); assert.equal(bus.listeners.size, 0);
});
