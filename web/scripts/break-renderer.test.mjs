import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CHARACTER_ANIM_STATES, NewCharacterRenderer } from '../public/break/src/vfx/new-character-renderer.js';
const config = JSON.parse(await readFile(new URL('../public/break/config/v44-master-tuning.json', import.meta.url)));
function canvasSpy() {
  const calls = []; let depth = 0;
  const ctx = new Proxy({}, { get(_t, key) {
    if (key === 'depth') return depth;
    if (key === 'calls') return calls;
    return (...args) => {
      if (key === 'save') depth++;
      if (key === 'restore') depth--;
      assert.ok(depth >= 0, 'balanced canvas saves');
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), key + ' receives finite coordinates');
      if (key === 'ellipse' || key === 'arc') assert.ok(args[2] >= 0, 'positive radii');
      calls.push([key, ...args]);
    };
  }, set() { return true; } });
  return ctx;
}
test('all 31 specified animations render finite geometry without mutating actor state', () => {
  const renderer = new NewCharacterRenderer(config);
  assert.equal(CHARACTER_ANIM_STATES.length, 31);
  assert.equal(new Set(CHARACTER_ANIM_STATES).size, 31);
  for (const animState of CHARACTER_ANIM_STATES) for (const facing of [-1, 1]) {
    const state = Object.freeze({ id: 'actor', x: 100, y: 100, w: 45, h: 100, vx: 800, vy: -300,
      facing, animState, stateTime: .2, chargeLevel: .8, damageLevel: .8, isHitstop: true, hitstopTier: 'finisherMax' });
    const ctx = canvasSpy(); renderer.draw(ctx, state, 1.1);
    assert.equal(ctx.depth, 0, animState); assert.ok(ctx.calls.length > 50, animState);
  }
});
test('RPS power/speed/counter have different silhouettes and configured tell colors', () => {
  const renderer = new NewCharacterRenderer(config);
  const poses = ['POWER', 'SPEED', 'COUNTER'].map(kind => renderer.pose({ animState: 'CLASH_TELL_' + kind }, 1));
  assert.equal(new Set(poses.map(p => JSON.stringify([p.neck, p.frontHand, p.hip]))).size, 3);
  assert.deepEqual(poses.map(p => p.accent), [config.renderer.powerColor, config.renderer.speedColor, config.renderer.counterColor]);
});
test('charge readiness adds fist flash exactly at configured threshold', () => {
  const renderer = new NewCharacterRenderer(config);
  const ctx = canvasSpy(); const state = { animState: 'CHARGE_HOLD', chargeLevel: config.chargeAndShockwave.shockwaveMidThreshold - .001 };
  renderer.body(ctx, renderer.pose(state, 0), 0, false); const before = ctx.calls.length;
  const ready = canvasSpy(); renderer.body(ready, renderer.pose({ ...state, chargeLevel: config.chargeAndShockwave.shockwaveMidThreshold }, 0), 0, false);
  assert.ok(ready.calls.length > before);
});
test('unknown animation and missing optional render fields are safe', () => {
  const ctx = canvasSpy(); new NewCharacterRenderer(config).draw(ctx, { animState: 'FUTURE_STATE' });
  assert.equal(ctx.depth, 0);
});
