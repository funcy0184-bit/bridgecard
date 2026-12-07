import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EventBus } from '../public/break/src/world/events.js';
import { SakugaVfxRenderer } from '../public/break/src/vfx/sakuga-vfx-renderer.js';
import { CinematicAudio } from '../public/break/src/audio/cinematic-audio.js';
const config = JSON.parse(await readFile(new URL('../public/break/config/v44-master-tuning.json', import.meta.url)));
const body = (id, extra = {}) => Object.freeze({ id, x: 100, y: 100, w: 40, h: 80, ...extra });

test('Sakuga hitstop is presentation-only, bounded flash and single vacuum/release for simultaneous fighters', () => {
  const bus = new EventBus(), calls = [], audio = { vacuum: () => calls.push('vacuum'), release: tier => calls.push(tier) };
  const vfx = new SakugaVfxRenderer({ config, bus, audio });
  const states = [body('a', { isHitstop: true, hitstopTier: 'finisherMax' }), body('b', { isHitstop: true, hitstopTier: 'finisherMax' })];
  vfx.update(1 / 120, states);
  assert.equal(vfx.impactFrameActive, true); assert.equal(vfx.microZoom, 1 + config.sakuga.microZoomMax);
  for (let i = 0; i < 10; i++) vfx.update(1 / 120, states);
  assert.equal(vfx.impactFrameActive, false); assert.deepEqual(calls, ['vacuum']);
  vfx.update(1 / 120, [states[0]]); assert.deepEqual(calls, ['vacuum']);
  vfx.update(1 / 120, []); assert.deepEqual(calls, ['vacuum', 'finisherMax']);
  vfx.update(1 / 120, []); assert.equal(calls.length, 2); assert.ok(vfx.microZoom < 1.1);
  vfx.dispose(); assert.equal(bus.listeners.size, 0);
});

test('Shockwave pool stays capped, accepts tiers and expires without authoritative events', () => {
  const bus = new EventBus(), vfx = new SakugaVfxRenderer({ config, bus });
  let damageEvents = 0; bus.on('IMPACT_EVENT', () => damageEvents++);
  for (let i = 0; i < 1000; i++) bus.emit('SHOCKWAVE_SPAWN', { position: { x: i, y: 0 }, direction: { x: 1, y: 0 }, tier: i % 2 ? 'HEAVY' : 'MEDIUM' });
  assert.equal(vfx.waves.length, config.sakuga.waveLimit); assert.ok(vfx.waves.every(w => w.life > 0));
  for (let i = 0; i < 120; i++) vfx.update(1 / 60);
  assert.ok(vfx.waves.every(w => w.life === 0 && Number.isFinite(w.x))); assert.equal(damageEvents, 0);
});

test('RPS visual reads clamped advantage and render routines balance context state', () => {
  const vfx = new SakugaVfxRenderer({ config, bus: new EventBus() });
  vfx.spawn({ position: { x: 0, y: 0 }, tier: 'HEAVY' });
  vfx.update(1 / 120, [body('a', { animState: 'CLASH_TELL_POWER', clashAdvantage: 99, clashRound: 2, isHitstop: true, hitstopTier: 'chargeMid' }),
    body('b', { x: 200, animState: 'CLASH_TELL_COUNTER' })]);
  assert.equal(vfx.clash.advantage, config.clashRps.winAdvantageTarget);
  let balance = 0;
  const ctx = new Proxy({ save: () => balance++, restore: () => balance--, createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (target, key) => key in target ? target[key] : () => {} });
  vfx.drawBackground(ctx, { width: 800, height: 600 }); vfx.drawWorld(ctx); vfx.drawOverlay(ctx, { width: 800, height: 600 });
  assert.equal(balance, 0);
});

test('Cinematic audio ducks shared mixer for configured vacuum and restores on release', () => {
  const audio = new CinematicAudio(config), calls = [];
  const gain = { value: 1, cancelScheduledValues: t => calls.push(['cancel', t]), setValueAtTime: (v, t) => calls.push(['set', v, t]),
    linearRampToValueAtTime: (v, t) => calls.push(['ramp', v, t]) };
  audio.context = { currentTime: 10, state: 'suspended' }; audio.mix = { gain };
  audio.vacuum();
  assert.ok(calls.some(c => c[0] === 'set' && c[1] === config.sakuga.audioDuckGain && c[2] === 10 + config.sakuga.audioVacuumSec));
  audio.release('finisherMax'); assert.deepEqual(calls.at(-1), ['ramp', 1, 10 + config.sakuga.audioFadeSec]);
});
