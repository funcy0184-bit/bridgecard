import { LivingCityWorld } from '../src/world/living-city-world.js';
import { EventBus, loadTuning } from '../src/world/events.js';
import { NewCharacterRenderer, CHARACTER_ANIM_STATES } from '../src/vfx/new-character-renderer.js';
import { SakugaVfxRenderer } from '../src/vfx/sakuga-vfx-renderer.js';
import { CinematicAudio } from '../src/audio/cinematic-audio.js';
import { CityBackdrop } from '../src/world/city-backdrop.js';

const config = await loadTuning(new URL('../config/v44-master-tuning.json', import.meta.url));
const $ = s => document.querySelector(s), canvas = $('#scene'), ctx = canvas.getContext('2d');
const bus = new EventBus(), renderer = new NewCharacterRenderer(config), backdrop = new CityBackdrop(config);
const audio = new CinematicAudio(config), vfx = new SakugaVfxRenderer({ config, bus, audio });
const t = config.trackB, s = config.showcase;
let world, actors = [], mode = 'animation', demoTime = 0, time = 0, selected = 'IDLE';
let paused = false, auto = false, sequence = 0, last = performance.now(), frameDeltas = [], log = [], job = null;
const names = ['待機','高速奔跑','跳躍上升','空中下落','二段翻身','擦牆滑落','八向突進','騰空上勾','大昇龍拳','普通拳','重拳','向下重砸','壓迫蓄力','蓄力打斷','格擋','微閃避','抓取預警','單手攜帶','貼牆拖行','拋投釋放','受擊','高速擊飛','嵌入牆面','被抓住','倒地','拼拳對峙','剛拳前兆','破勢前兆','化勁前兆','勝勢壓進','敗勢退步'];
const say = text => { log.unshift(text); log = log.slice(0, 7); $('#events').textContent = log.join('\n'); };
function actor(id, x, facing = 1) {
  return { id, x, y: s.stageY, w: s.actorWidth, h: s.actorHeight, vx: 0, vy: 0, facing,
    animState: 'IDLE', stateTime: 0, aimAngle: 0, chargeLevel: .5, damageLevel: .15,
    isHitstop: false, color: id === 'hero' ? '#baffdd' : '#ffb180', groundedId: null };
}
function reset(generateCity = true) {
  if (world) { world.audio = { dispose: async () => {} }; void world.dispose(); }
  actors = [actor('hero', s.stageX), actor('rival', s.stageX + s.stageGap, -1)];
  world = new LivingCityWorld({ config, bus, getActors: () => actors, generateCity });
  world.audio = audio; world.camera.x = s.stageX + s.stageGap / 2; world.camera.y = s.stageY;
  mode = 'animation'; demoTime = 0; job = null; auto = false;
  vfx.update(0, []); vfx.waves.forEach(w => { w.life = 0; });
  $('#demo-status').textContent = '選擇動作或點擊右側情境';
}
function choose(name) {
  selected = name; mode = 'animation'; demoTime = 0; job = null;
  actors[0].animState = name; actors[1].animState = name.startsWith('CLASH_') ? 'CLASH_IDLE' : 'IDLE';
  actors.forEach(a => { a.stateTime = 0; a.isHitstop = false; a.vx = a.vy = 0; });
  $('#scene-title').textContent = names[CHARACTER_ANIM_STATES.indexOf(name)] + ' · ' + name;
  document.querySelectorAll('[data-motion]').forEach(b => b.classList.toggle('active', b.dataset.motion === name));
}
CHARACTER_ANIM_STATES.forEach((name, i) => {
  const button = document.createElement('button'); button.dataset.motion = name;
  button.innerHTML = names[i] + '<small>' + name + '</small>'; button.onclick = () => { auto = false; choose(name); };
  $('#motions').append(button);
});
function event(position, direction = { x: 1, y: 0 }) {
  return { eventId: 'showcase-' + ++sequence, sourceId: 'hero', position, direction, baseForce: config.impact.baseForce };
}
function floor() { world.city.add({ x: 0, y: t.groundY, w: t.width, h: t.cellSize }, { anchored: true, bedrock: true }); }
function launchShockwave(tier) {
  bus.emit('SHOCKWAVE_SPAWN', { ...event({ x: actors[0].x + actors[0].w, y: actors[0].y + actors[0].h / 2 }), tier });
  actors[0].animState = 'ATTACK_HEAVY'; actors[0].stateTime = 0;
}
function demo(kind) {
  if (['WALL','PLATFORM_LOW','PLATFORM_AIR'].includes(kind)) { bus.emit('SUMMON_REQUEST', { requestId: 'manual-' + ++sequence, sourceId: 'hero', kind }); mode = 'summon'; return; }
  if (kind === 'chargeBreak') { bus.emit('CHARGE_BROKEN', { sourceId: 'hero' }); mode = 'animation'; actors[0].animState = 'CHARGE_BROKEN'; actors[0].stateTime = 0; return; }
  if (kind === 'clashWave') { bus.emit('CLASH_SHOCKWAVE', { ...event({ x: actors[0].x, y: actors[0].y }), totalForce: config.impact.baseForce * 2 }); return; }
  if (kind === 'reset') { reset(); choose('IDLE'); return; }
  reset(!['penetrate','fifo','regen','throw'].includes(kind)); mode = kind;
  $('#scene-title').textContent = '世界測試 / ' + kind.toUpperCase();
  say('▶ ' + kind);
  if (kind === 'penetrate') {
    floor();
    for (let i = 0; i < s.fixtureWallCount; i++) world.city.add({ x: s.fixtureX + i * s.fixtureWallGap, y: s.fixtureY, w: t.cellSize / 2, h: s.fixtureWallHeight }, { anchored: true });
    actors[0].x = s.fixtureX - s.stageGap; actors[1].x = s.fixtureX - s.actorWidth * 2;
    actors[1].y -= s.actorHeight; actors[1].vx = config.impact.baseForce; actors[1].energy = config.impact.baseForce; actors[1].animState = 'LAUNCH_FLY';
    actors[0].animState = 'ATTACK_HEAVY';
    job = { penetrated: 0 };
  } else if (kind === 'collapse') {
    const structure = [...world.city.structures.values()][0];
    const roof = structure.floors.at(-1).blocks.map(id => world.city.blocks.get(id)).find(b => !b.loadBearing);
    actors[0].x = roof.x; actors[0].y = roof.y - actors[0].h; actors[0].groundedId = roof.id;
    actors[1].x = roof.x + roof.w; actors[1].y = actors[0].y;
    world.camera.x = structure.x + structure.width / 2; world.camera.y = roof.y;
    for (const id of structure.floors[0].pillars) {
      const b = world.city.blocks.get(id); bus.emit('IMPACT_EVENT', event({ x: b.x + b.w / 2, y: b.y + b.h / 2 }));
    }
  } else if (kind === 'medium' || kind === 'heavy') launchShockwave(kind === 'heavy' ? 'HEAVY' : 'MEDIUM');
  else if (kind === 'finisher') {
    actors[0].animState = 'ATTACK_HEAVY'; actors[1].animState = 'HITSTUN';
    actors.forEach(a => { a.stateTime = config.renderer.poseCycleSec / 3; a.isHitstop = true; a.hitstopTier = 'finisherMax'; a.hitstopJitter = config.renderer.hitstopJitterPx; });
    bus.emit('IMPACT_EVENT', event({ x: actors[1].x, y: actors[1].y + actors[1].h / 2 }));
  } else if (kind === 'charge') {
    const structure = [...world.city.structures.values()][0];
    actors[0].x = structure.x - s.actorWidth * 2; actors[1].x = actors[0].x - s.stageGap;
    world.camera.x = actors[0].x; actors[0].animState = 'CHARGE_HOLD';
    for (let i = 0; i < config.chargeVisual.ringCount; i++) { const size = t.debrisSize; const d = world.debris.spawn({ x: actors[0].x - t.cellSize + i * t.cellSize, y: t.groundY - size, w: size, h: size }); if (d) { d.vx = d.vy = 0; d.sleep = true; } }
  } else if (kind === 'clash') {
    actors[1].x = actors[0].x + s.actorWidth * 2; actors[0].animState = 'CLASH_TELL_POWER'; actors[1].animState = 'CLASH_TELL_COUNTER';
  } else if (kind === 'regen') {
    floor(); const b = world.city.add({ x: s.stageX, y: s.stageY, w: t.cellSize, h: s.actorHeight }, { anchored: true });
    world.city.break(b, event({ x: b.x, y: b.y }));
    actors[0].x = b.x; actors[0].y = b.y; actors[1].x = b.x + s.stageGap;
    job = { blockId: b.id }; say('佔位者留在重構區域；12 秒後只畫骨架，不封牆。');
  } else if (kind === 'fifo') {
    floor(); actors[0].x = s.fixtureX - s.summonDemoGap; actors[1].x = actors[0].x - s.stageGap;
    job = { count: 0, next: 0 };
  } else if (kind === 'throw') {
    floor(); actors[0].x = s.fixtureX - s.stageGap; actors[1].x = s.fixtureX + s.stageGap;
    world.city.add({ x: s.fixtureX + s.fixtureWallGap, y: s.fixtureY, w: t.cellSize / 2, h: s.fixtureWallHeight }, { anchored: true });
    const d = world.spawnThrownDebris({ sourceId: 'hero', position: { x: actors[0].x + t.pickupRadius / 2, y: actors[0].y }, velocity: { x: config.impact.baseForce / 3, y: -t.pressureImpulse } });
    job = { debrisId: d?.id, struck: false }; actors[0].animState = 'THROW_RELEASE';
  }
  world.camera.x = (actors[0].x + actors[1].x) / 2;
  world.camera.y = (actors[0].y + actors[1].y) / 2;
}
for (const button of document.querySelectorAll('[data-demo]')) button.onclick = () => demo(button.dataset.demo);
$('#audio').onclick = async () => { await audio.unlock(); $('#audio').textContent = '音效已開'; };
$('#pause').onclick = () => { paused = !paused; $('#pause').textContent = paused ? '繼續' : '暫停'; };
$('#cycle').onclick = () => { auto = !auto; $('#cycle').textContent = auto ? '停止巡覽' : '自動巡覽'; };
$('#release').onclick = () => { actors[0].x -= t.cellSize * 3; say('已移開佔位者；等待單一區塊安全固化。'); };
$('#charge').oninput = () => { $('#charge-value').textContent = Math.round(Number($('#charge').value) * 100) + '%'; };
bus.on('ENTITY_IMPULSE_REQUEST', e => {
  const a = actors.find(a => a.id === e.entityId); if (!a) return;
  a.vx = (e.additive ? a.vx : 0) + e.velocity.x; a.vy = (e.additive ? a.vy : 0) + e.velocity.y;
});
bus.on('PLATFORM_MOVED', e => { for (const a of actors) if (a.groundedId === e.blockId) { a.x += e.delta.x; a.y += e.delta.y; } });
for (const name of ['STRUCTURAL_WARNING','STRUCTURAL_FALL','STRUCTURAL_LANDED','SUMMON_ACCEPTED','SUMMON_REJECTED','BLOCK_RESTORED','DEBRIS_CONTACT'])
  bus.on(name, e => say(name + ' ' + (e.reason || e.structureId || e.summonId || e.hostBlockId || e.entityId || '')));
function physics(dt) {
  for (const a of actors) {
    if (mode === 'regen' && a.id === 'hero') continue;
    a.vy += t.gravity * dt;
    let remaining = dt;
    for (let i = 0; i < t.maxSteps && remaining > 0; i++) {
      const delta = { x: a.vx * remaining, y: a.vy * remaining }, hit = world.sweep(a, delta);
      a.x += delta.x * (hit?.time ?? 1); a.y += delta.y * (hit?.time ?? 1);
      if (!hit) { a.groundedId = null; break; }
      if (mode === 'penetrate' && a.energy && hit.normal.x) {
        const result = world.resolveWallCollision(a, a.energy, hit.normal, hit.block.id);
        a.vx = result.velocity.x; a.vy = result.velocity.y; a.energy = result.kineticEnergy;
        if (result.kind === 'PENETRATE') { job.penetrated++; say('PENETRATE ×' + job.penetrated + ' / 速度 ' + Math.round(a.vx)); remaining *= 1 - hit.time; continue; }
      }
      if (hit.normal.y) { a.vy = 0; if (hit.normal.y < 0) a.groundedId = hit.block.id; }
      if (hit.normal.x) a.vx = 0;
      remaining *= 1 - hit.time;
      if (!a.vx && !a.vy) break;
    }
  }
}
function update(dt) {
  time += dt; demoTime += dt;
  if (auto && demoTime > s.loopSec) { const index = (CHARACTER_ANIM_STATES.indexOf(selected) + 1) % CHARACTER_ANIM_STATES.length; choose(CHARACTER_ANIM_STATES[index]); }
  for (const a of actors) {
    a.chargeLevel = Number($('#charge').value); a.damageLevel = Number($('#damage').value); a.aimAngle = Number($('#aim').value) * Math.PI / 180;
    a.clashAdvantage = Number($('#advantage').value);
    if (!a.isHitstop) a.stateTime += dt;
  }
  if (mode === 'finisher' && demoTime >= config.impact.hitstopFrames.finisherMax / s.hitstopFps) actors.forEach(a => { a.isHitstop = false; });
  if (mode === 'charge') {
    const a = actors[0]; a.chargeLevel = Math.min(1, demoTime / s.chargeRampSec);
    bus.emit('CHARGE_TICK', { sourceId: a.id, position: { x: a.x, y: a.y + a.h }, chargeLevel: a.chargeLevel, battleMomentum: a.chargeLevel });
  }
  if (mode === 'clash') {
    const round = Math.floor(demoTime / s.loopSec) % config.clashRps.maxRounds;
    actors[0].animState = ['CLASH_TELL_POWER','CLASH_TELL_SPEED','CLASH_TELL_COUNTER'][round];
    actors[0].clashRound = actors[1].clashRound = round;
  }
  if (mode === 'fifo' && job.count < config.worldAndSummon.maxSummonedWallsPerPlayer + 1 && demoTime >= job.next) {
    actors[0].x += s.summonDemoGap;
    bus.emit('SUMMON_REQUEST', { requestId: 'fifo-' + ++sequence, sourceId: 'hero', kind: 'WALL' });
    job.count++; job.next += t.summonIntervalSec + t.summonPreludeSec;
  }
  if (mode === 'throw' && !job.struck && demoTime > t.chargePulseSec) {
    bus.emit('DEBRIS_STRIKE', { debrisId: job.debrisId, sourceId: 'hero', direction: { x: 1, y: 0 }, baseForce: config.impact.baseForce });
    actors[0].animState = 'ATTACK_HEAVY'; actors[0].stateTime = 0; job.struck = true; say('補拳：殘骸加速為貫穿砲彈');
  }
  world.update(dt, { width: canvas.clientWidth, height: canvas.clientHeight });
  if (mode !== 'animation' && !actors.some(a => a.isHitstop)) physics(dt);
  vfx.update(dt, actors);
  if (mode === 'regen') $('#demo-status').textContent = world.isBlockAlive(job.blockId) ? '安全固化完成' : demoTime < config.worldAndSummon.regenDelaySec ? '重構倒數 ' + Math.ceil(config.worldAndSummon.regenDelaySec - demoTime) + 's' : '佔位檢查中 · 按「移開佔位者」';
}
function draw() {
  const viewport = { width: canvas.clientWidth, height: canvas.clientHeight };
  const dpr = Math.min(devicePixelRatio || 1, s.dprLimit);
  if (canvas.width !== Math.round(viewport.width * dpr) || canvas.height !== Math.round(viewport.height * dpr)) { canvas.width = Math.round(viewport.width * dpr); canvas.height = Math.round(viewport.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  backdrop.draw(ctx, viewport, world.camera); vfx.drawBackground(ctx, viewport);
  ctx.save(); ctx.translate(viewport.width / 2, viewport.height / 2); ctx.scale(vfx.microZoom, vfx.microZoom); ctx.translate(-viewport.width / 2, -viewport.height / 2);
  world.draw(ctx, viewport, context => { vfx.drawWorld(context); for (const a of actors) { context.save(); if (vfx.impactFrameActive) context.filter = 'grayscale(1) contrast(8)'; renderer.draw(context, Object.freeze({ ...a }), time); context.restore(); } });
  ctx.restore(); vfx.drawOverlay(ctx, viewport);
  const stats = world.stats(); $('#particles').textContent = stats.particles; $('#debris').textContent = stats.debris;
  $('#frame-label').textContent = actors.some(a => a.isHitstop) ? 'IMPACT / ' + config.impact.hitstopFrames.finisherMax + ' FRAMES' : 'LIVE / 31 POSES';
}
reset(); choose('IDLE');
window.v44Showcase = { get world() { return world; }, get actors() { return actors; }, config, bus, renderer, vfx, demo, choose, update, draw,
  get mode() { return mode; }, states: CHARACTER_ANIM_STATES, get stats() { return world.stats(); } };
function frame(now) {
  const elapsed = (now - last) / 1000; last = now;
  if (elapsed > 0) frameDeltas.push(elapsed); if (frameDeltas.length > s.fpsWindow) frameDeltas.shift();
  if (!paused) update(Math.min(elapsed, t.fixedStep * t.maxSteps));
  draw(); $('#fps').textContent = Math.round(frameDeltas.length / frameDeltas.reduce((a,b) => a+b, 0)) || '—';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
