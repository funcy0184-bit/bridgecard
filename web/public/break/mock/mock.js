import { TrackB, EventBus, loadTuning } from '../src/world/track-b.js';

const canvas = document.querySelector('#scene'), ctx = canvas.getContext('2d'), status = document.querySelector('#status');
const actors = [{ id: 'red', x: 3200, y: 1400, w: 28, h: 88, vx: 0, vy: 0, facing: 1 },
  { id: 'blue', x: 3420, y: 1400, w: 28, h: 88, vx: 0, vy: 0, facing: -1 }];
let track, selected = { x: 3500, y: 1430 }, charging = false, chargeAge = 0, id = 0, message = '', last = performance.now();
const config = await loadTuning(), bus = new EventBus();
track = new TrackB({ config, bus, getActors: () => actors });
track.camera.x = 3300; track.camera.y = 1300;
window.trackBMock = { track, bus, actors, config, emit: (name, event) => bus.emit(name, event) };
bus.on('ENTITY_IMPULSE_REQUEST', event => {
  const actor = actors.find(a => a.id === event.entityId);
  if (!actor) return;
  if (event.additive) { actor.vx += event.velocity.x; actor.vy += event.velocity.y; }
  else { actor.vx = event.velocity.x; actor.vy = event.velocity.y; }
});
for (const event of ['BLOCK_INVALIDATED', 'WALL_COLLISION_RESOLVED', 'SUMMON_ACCEPTED', 'SUMMON_REJECTED'])
  bus.on(event, value => { message = event + '\n' + JSON.stringify(value); });
function impact() {
  return { eventId: 'mock-' + ++id, sourceId: 'red', entityId: 'blue',
    position: { ...selected }, direction: { x: 1, y: -0.15 },
    baseForce: Number(document.querySelector('#force').value), inheritedSpeed: 0,
    penetration: 1, hitstopFrames: config.impact.hitstopFrames, cameraImpulse: { x: 1, y: 0 } };
}
document.querySelector('#force').oninput = event => { document.querySelector('#forceValue').textContent = event.target.value; };
canvas.onclick = event => {
  const rect = canvas.getBoundingClientRect();
  selected = { x: track.camera.x + (event.clientX - rect.left - rect.width / 2) / track.camera.zoom,
    y: track.camera.y + (event.clientY - rect.top - rect.height / 2) / track.camera.zoom };
};
document.querySelectorAll('[data-action]').forEach(button => button.onclick = async () => {
  await track.audio.unlock();
  const action = button.dataset.action;
  if (action === 'impact') bus.emit('IMPACT_EVENT', impact());
  else if (action === 'clash') bus.emit('CLASH_SHOCKWAVE', { ...impact(), totalForce: impact().baseForce * 2 });
  else if (action === 'scrape') bus.emit('GRAB_DRAG_SCRAPE', { ...impact(), dt: config.trackB.fixedStep * config.trackB.maxSteps });
  else if (action === 'charge') { charging = !charging; chargeAge = 0; if (!charging) bus.emit('CHARGE_BROKEN', { sourceId: 'red' }); }
  else if (action === 'break') { charging = false; bus.emit('CHARGE_BROKEN', { sourceId: 'red' }); }
  else if (action === 'occupy') { actors[0].x = selected.x; actors[0].y = selected.y; actors[0].vx = actors[0].vy = 0; }
  else if (action === 'lab') {
    await track.dispose();
    track = new TrackB({ config, bus, getActors: () => actors, generateCity: false });
    for (const x of [3200, 3400, 3600]) track.city.add({ x, y: 1200, w: 64, h: 300 }, { anchored: true });
    track.city.add({ x: 2500, y: 1500, w: 1600, h: 64 }, { anchored: true, bedrock: true });
    actors[0].x = 3100; actors[0].y = 1400; actors[1].x = 3700; actors[1].y = 1400;
    track.camera.x = 3400; track.camera.y = 1300; window.trackBMock.track = track;
  } else bus.emit('SUMMON_REQUEST', { requestId: 'summon-' + ++id, sourceId: 'red', kind: action });
});
function frame(now) {
  const dt = Math.min((now - last) / 1000, config.trackB.fixedStep * config.trackB.maxSteps); last = now;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  if (charging) {
    chargeAge += dt;
    bus.emit('CHARGE_TICK', { sourceId: 'red', position: { x: actors[0].x, y: actors[0].y + actors[0].h },
      chargeLevel: chargeAge / (1 + chargeAge), battleMomentum: Number(document.querySelector('#momentum').value) });
  }
  for (const actor of actors) {
    actor.vy += config.trackB.gravity * dt;
    const delta = { x: actor.vx * dt, y: actor.vy * dt }, hit = track.city.sweep(actor, delta);
    actor.x += delta.x * (hit ? hit.time : 1); actor.y += delta.y * (hit ? hit.time : 1);
    if (hit?.normal.y) actor.vy = 0;
    if (hit?.normal.x) actor.vx = 0;
  }
  track.update(dt, { width, height });
  ctx.clearRect(0, 0, width, height);
  track.draw(ctx, { width, height }, context => {
    for (const actor of actors) { context.fillStyle = actor.id === 'red' ? '#ff6c65' : '#8ebfff'; context.fillRect(actor.x, actor.y, actor.w, actor.h); }
    context.strokeStyle = '#fff0ba'; context.beginPath(); context.arc(selected.x, selected.y, 8, 0, Math.PI * 2); context.stroke();
  });
  status.textContent = JSON.stringify(track.stats(), null, 2) + '\n' + message;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
