import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LivingCityWorld } from '../public/break/src/world/living-city-world.js';
import { EventBus } from '../public/break/src/world/events.js';
const config = JSON.parse(await readFile(new URL('../public/break/config/v44-master-tuning.json', import.meta.url)));
function make(actors = []) { return new LivingCityWorld({ config: structuredClone(config), bus: new EventBus(), getActors: () => actors }); }
function advance(w, seconds) { for (let i = 0; i < Math.ceil(seconds / config.trackB.fixedStep); i++) w.update(config.trackB.fixedStep); }

test('V4.4 penetration removes 30% velocity on every successive wall', async () => {
  const w = make();
  const walls = [3100, 3500].map(x => [...w.city.blocks.values()].find(b => b.x === x && b.h === config.trackB.cellSize * 2));
  let velocity = { x: 3000, y: 0 }, energy = 3000;
  for (const wall of walls) {
    const result = w.resolveWallCollision({ x: wall.x, y: wall.y, w: 20, h: 40, velocity }, energy, { x: -1, y: 0 }, wall.id);
    assert.equal(result.kind, 'PENETRATE'); assert.equal(result.velocity.x, velocity.x * 0.7);
    velocity = result.velocity; energy = result.kineticEnergy;
    assert.equal(w.isBlockAlive(wall.id), false);
  }
  assert.equal(w.debris.destruction, w.destruction);
  await w.dispose();
});

test('a single pillar cannot erase a tower; all pillars warn then move collidable floors', async () => {
  const w = make(), structure = [...w.city.structures.values()][0];
  const pillars = structure.floors[0].pillars.map(id => w.city.blocks.get(id));
  const roof = w.city.blocks.get(structure.floors.at(-1).blocks.at(-1));
  const original = { x: roof.x, y: roof.y };
  let warnings = 0, moves = 0;
  w.bus.on('STRUCTURAL_WARNING', () => warnings++); w.bus.on('PLATFORM_MOVED', () => moves++);
  w.city.break(pillars[0]); advance(w, 0.3);
  assert.equal(warnings, 0); assert.equal(roof.solid, true); assert.equal(roof.y, original.y);
  w.city.break(pillars[1]); advance(w, config.worldAndSummon.pillarCollapseWarningSec - 0.1);
  assert.equal(warnings, 1); assert.equal(roof.y, original.y);
  advance(w, 0.14);
  assert.ok(roof.y > original.y); assert.ok(roof.x > original.x); assert.equal(roof.solid, true);
  assert.ok(w.city.query(roof).includes(roof)); assert.ok(moves > 0);
  const snapshot = w.queryPlatforms(roof).find(p => p.id === roof.id);
  assert.ok(snapshot.delta.y > 0); snapshot.x = -999;
  assert.notEqual(roof.x, snapshot.x);
  advance(w, 2);
  assert.equal(roof.solid, false); assert.equal(roof.y, original.y); assert.equal(roof.x, original.x);
  assert.ok(w.debris.bodies().length > 0); assert.equal(w.city.falls.size, 0);
  await w.dispose();
});

test('original footprints regenerate safely and occupied blocks wait', async () => {
  const actors = [], w = make(actors), structure = [...w.city.structures.values()][0];
  const pillar = w.city.blocks.get(structure.floors[0].pillars[0]);
  w.city.break(pillar);
  actors.push({ id: 'standing-inside', x: pillar.x, y: pillar.y, w: 24, h: 48 });
  advance(w, config.worldAndSummon.regenDelaySec + config.trackB.outlineSec + config.trackB.skeletonSec + 1);
  assert.equal(pillar.state, 'REGENERATING'); assert.equal(pillar.solid, false);
  actors.length = 0;
  // Fallen props also defer solidification until their footprint is cleared.
  for (const d of w.debris.bodies()) { d.x = 3300; d.y = 1400; w.debris.grid.insert(d); }
  advance(w, 0.1); assert.equal(pillar.solid, true);
  await w.dispose();
});

test('mid-fall damage cannot leave regeneration at displaced position', async () => {
  const w = make(), structure = [...w.city.structures.values()][0];
  const roof = w.city.blocks.get(structure.floors.at(-1).blocks.at(-1));
  for (const id of structure.floors[0].pillars) w.city.break(w.city.blocks.get(id));
  advance(w, config.worldAndSummon.pillarCollapseWarningSec + 0.05);
  assert.notEqual(roof.y, roof.home.y);
  w.city.break(roof);
  assert.equal(roof.y, roof.home.y); assert.equal(roof.solid, false);
  await w.dispose();
});

test('debris bridge enforces ownership, mass, thrown velocity cap and top-only hops', async () => {
  const actor = { id: 'red', x: 3200, y: 1300, w: 24, h: 48 }, w = make([actor]);
  const d = w.debris.spawn({ x: 3220, y: 1300, w: 28, h: 28 });
  assert.equal(w.pickupDebris(d.id, actor), true);
  assert.equal(w.spawnThrownDebris({ debrisId: d.id, holderId: 'blue', velocity: { x: 20, y: 0 } }), null);
  assert.ok(w.spawnThrownDebris({ debrisId: d.id, holderId: actor.id, velocity: { x: 99999, y: 0 } }));
  assert.equal(d.vx, config.trackB.maxSpeed);
  d.thrown = false; d.vx = d.vy = 0;
  assert.equal(w.sweep({ x: d.x, y: d.y - 50, w: 20, h: 20 }, { x: 0, y: 60 }).debrisId, d.id);
  assert.equal(w.sweep({ x: d.x - 50, y: d.y, w: 20, h: 20 }, { x: 60, y: 0 }), null);
  await w.dispose();
});


test('falling slabs defer movement instead of burying a non-riding actor', async () => {
  const actors = [], w = make(actors), structure = [...w.city.structures.values()][0];
  for (const id of structure.floors[0].pillars) w.city.break(w.city.blocks.get(id));
  const slab = w.city.blocks.get(structure.floors[0].blocks.at(-1));
  actors.push({ id: 'trapped', x: slab.x, y: slab.y + slab.h + 0.01, w: slab.w, h: 40 });
  const y = slab.y; let safetyRequests = 0;
  w.bus.on('ENTITY_IMPULSE_REQUEST', e => { if (e.reason === 'FALLING_STRUCTURE_SAFETY') safetyRequests++; });
  advance(w, config.worldAndSummon.pillarCollapseWarningSec + 0.1);
  assert.equal(slab.y, y); assert.ok(safetyRequests > 0);
  actors.length = 0; advance(w, 0.05); assert.ok(slab.y > y);
  await w.dispose();
});

test('full rubble pool reclaims only distant sleeping unheld bodies with a new identity', async () => {
  const w = make();
  while (w.debris.pool.some(d => !d.active)) {
    const d = w.debris.spawn({ x: 6000, y: 1400, w: 28, h: 28 }); d.sleep = true;
  }
  let retired = null;
  w.bus.on('DEBRIS_INVALIDATED', e => { retired = e.debrisId; });
  const d = w.spawnStructuralRubble({ position: { x: 500, y: 1400 }, w: 56, h: 24, direction: { x: 1, y: -1 }, baseForce: 1000 });
  assert.ok(retired); assert.ok(d); assert.notEqual(d.id, retired);
  assert.equal(w.debris.bodies().length, config.trackB.debrisLimit);
  await w.dispose();
});


test('middle-floor collapse lands on lower collidable structure without ghosting', async () => {
  const w = make(), structure = [...w.city.structures.values()][0];
  const lower = w.city.blocks.get(structure.floors[0].pillars[0]);
  for (const id of structure.floors[2].pillars) w.city.break(w.city.blocks.get(id));
  advance(w, config.worldAndSummon.pillarCollapseWarningSec + 1);
  assert.equal(w.city.falls.size, 0);
  assert.equal(lower.solid, true);
  for (const id of structure.floors[3].blocks) assert.equal(w.city.blocks.get(id).solid, false);
  await w.dispose();
});

test('repeated destruction and safe reconstruction keeps original block IDs and bounded pools', async () => {
  const w = make(), structure = [...w.city.structures.values()][0];
  const originalCount = w.city.blocks.size;
  for (let cycle = 0; cycle < 2; cycle++) {
    for (const id of structure.floors[0].pillars) w.city.break(w.city.blocks.get(id));
    advance(w, 3);
    // The caller clears the reconstruction footprint; safety never teleports actors.
    for (const d of w.debris.bodies()) { d.x = 3300; d.y = config.trackB.groundY - d.h; d.vx = d.vy = 0; d.sleep = true; w.debris.grid.insert(d); }
    advance(w, config.worldAndSummon.regenDelaySec + config.trackB.outlineSec + config.trackB.skeletonSec + 1);
    for (const floor of structure.floors) for (const id of floor.blocks) assert.equal(w.isBlockAlive(id), true);
    assert.equal(w.city.blocks.size, originalCount); assert.equal(w.city.falls.size, 0);
    assert.ok(w.debris.bodies().length <= config.trackB.debrisLimit);
  }
  await w.dispose();
});
