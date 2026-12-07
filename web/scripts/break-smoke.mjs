import assert from 'node:assert/strict';

const target = process.argv[2] || 'http://127.0.0.1:4173/break/';
const debug = process.env.BREAK_CHROMIUM_CDP || 'http://127.0.0.1:9333';
const page = await fetch(debug + '/json/new?about:blank', { method: 'PUT' }).then(response => response.json());
assert(page, 'Start a Chromium instance with a remote debugging port first');

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const errors = [];
let id = 0;
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description);
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map(arg => arg.description || arg.value));
  }
  if (message.id) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
function send(method, params = {}) {
  const request = ++id;
  return new Promise((resolve, reject) => {
    pending.set(request, { resolve, reject });
    ws.send(JSON.stringify({ id: request, method, params }));
  });
}
async function evaluate(fn, ...args) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}
async function open(url) {
  const unique = new URL(url); unique.searchParams.set('smoke', Date.now().toString()); url = unique.href;
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    if (await evaluate(expected => location.href === expected && Number.isFinite(window.BTL?.last), url)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Game failed to initialize at ' + url + '\n' + JSON.stringify(errors));
}

try {
  await send('Runtime.enable');
  const baseline = process.env.BREAK_BASELINE_URL;
  if (baseline) {
    await open(baseline);
    console.log('Baseline', await evaluate(() => ({ title: document.title, fighters: BTL.fighters.length, mode: BTL.mode })));
  }
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.savedRAF = requestAnimationFrame; window.requestAnimationFrame = () => 0;',
  });
  await open(target);
  const checks = await evaluate(() => {
    const g = window.BTL, [a, b] = g.fighters, names = [], dt = 1 / 120;
    const ok = (value, name) => { if (!value) throw new Error(name + ' (' + a.state + ', ' + b.state + ')'); names.push(name); };
    const key = (code, on = true, repeat = false) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, repeat, cancelable: true }));
    const steps = n => {
      for (let i = 0; i < n; i++) {
        g.combatStamp = Math.max(performance.now(), g.combatStamp + dt * 1000);
        g.tick(dt);
      }
    };
    const reset = (distance = 72, origin = 2850) => {
      g.start('practice'); g.mode = 'fight'; g.inputLock = false;
      a.reset(origin, 1); b.reset(origin + distance, -1);
      g.combatStamp = performance.now();
      steps(1);
    };
    const attack = (f, id) => {
      f.startMove(id); f.move.t = f.move.d.st; f.move.activeOn = true;
    };

    reset();
    ok(a.power === 0 && a.ch.moves.heavy.kb === b.ch.moves.heavy.kb, 'Equal fighters and zero starting momentum');
    key('Space'); steps(12); key('Space', false);
    const vertical = a.vy;
    steps(12); key('Space'); steps(1);
    ok(!a.onGround && a.airJumps === 0 && a.vy < vertical + 150, 'Space jump and double jump');
    reset();
    key('KeyW'); key('KeyJ'); steps(1);
    ok(a.move?.id === 'upper', 'Direction selects an up attack');
    reset();
    key('KeyL'); steps(1);
    ok(a.state === 'block', 'L blocks on press');
    key('KeyD'); steps(12);
    ok(a.state === 'block', 'Held L does not dodge when direction changes');
    reset();
    key('KeyD'); key('KeyL'); steps(1);
    ok(a.state === 'dodge' && a.vx > 0 && a.invuln > 0, 'Direction plus L dodges');
    reset();
    key('KeyS'); key('KeyL'); steps(1);
    ok(a.state === 'dodge' && Math.abs(a.vx) < 400, 'Close down plus L micrododges');
    reset();
    key('ShiftLeft'); steps(1);
    ok(a.state === 'dash' && !a.invuln, 'Shift rush has no invulnerability');
    reset(50);
    attack(b, 'jab'); key('KeyL'); g.input.q.at(-1).stamp = g.combatStamp + 2; steps(1);
    ok(a.stats.parries === 1 && b.state === 'recoil', 'Extreme counter when L lands right at contact');
    const lock = a.parryLock;
    key('KeyL', true, true); steps(1);
    ok(a.parryLock < lock, 'Keyboard repeat cannot refresh defense timing');
    reset(50);
    // V4.4 定稿 2-3：原本「10 ms 彈反＋65 ms 精準格擋」合併成 80 ms 彈反，按住超過 80 ms＝普通格擋
    key('KeyL'); steps(5); attack(b, 'jab'); steps(1);
    ok(a.stats.parries === 1 && a.lastDefense === '極限反制' && b.state === 'recoil', 'L about 42 ms before the hit is inside the 80 ms parry window');
    key('KeyL', false); reset(50);
    key('KeyL'); steps(12); attack(b, 'jab'); steps(1);
    ok(a.stats.parries === 0 && a.lastDefense === '格擋' && a.state === 'blockstun', 'L held over 80 ms before the hit is a plain block');
    reset(50);
    key('KeyL'); steps(14); attack(b, 'jab'); steps(1);
    ok(a.lastDefense === '格擋' && a.state === 'blockstun' && a.vx < 0, 'Ordinary block retains physical push');
    reset();
    g.hitstop(0.08); key('KeyJ'); key('KeyJ', false);
    if (!Number.isFinite(g.last) || !Number.isFinite(g.cam.t)) throw Error(JSON.stringify([g.last, g.cam.t, g.time]));
    g.frame(g.last + 16);
    ok(g.input.q.some(entry => entry.a === 'light'), 'Hitstop retains a complete press/release');
    steps(1);
    ok(a.move?.id === 'jab', 'Buffered quick attack executes');
    reset();
    g.dbg.action = 'light'; g.ai[1].hold.add('light');
    key('KeyJ'); steps(600);
    ok(a.stats.clashes >= 40 && a.hp === 3000 && b.hp === 3000, `Sustained real clashes: ${a.stats.clashes}`);
    g.dbg.action = '';
    ok(g.fx.bolts.length >= 2 && g.lastRushClash > 0, 'A real punch clash produces crossing sparks');
    reset(47, 2920);
    const until = (condition, limit, label) => {
      for (let i = 0; i < limit && !condition(); i++) steps(1);
      ok(condition(), label + ' [gap ' + Math.round(b.x-a.x) + ', height ' + Math.round(a.y-b.y) + ', move ' + a.move?.id + ', hits ' + a.stats.hits + ']');
    };
    key('KeyJ');
    until(() => a.stats.hits >= 2, 48, 'Two connected ground punches');
    key('KeyW');
    until(() => b.launched, 36, 'Held rush changes into a launcher');
    key('KeyW', false); key('KeyJ', false);
    key('ShiftLeft'); steps(1); key('ShiftLeft', false); key('KeyJ');
    until(() => !a.onGround && a.move?.id === 'air' && a.move.hitAny, 65, 'Shift follows the actual launcher into an aerial hit');
    const aerialHits = a.stats.hits;
    until(() => a.stats.hits > aerialHits && a.move?.id === 'air', 45, 'Second aerial punch connects');
    key('KeyS');
    until(() => a.move?.id === 'stomp' && a.move.hitAny, 50, 'Down input converts the air string into a stomp');
    key('KeyS', false); key('KeyJ', false);
    until(() => b.bounces > 0, 60, 'Stomp produces a ground bounce');
    key('ShiftLeft'); steps(1); key('ShiftLeft', false);
    ok(a.state === 'chase', 'Follow the ground rebound with Shift');
    // 物理參數表：擊飛速度 ≥ techUnlockSpeed（572）而且還沒彈 2 次＝還不能受身；第一下按太早要被擋，之後連按直到解鎖
    g.dbg.action = 'block';
    const R = TUNE.trackA.ricochet, sp0 = Math.hypot(b.vx, b.vy), locked = sp0 >= R.techUnlockSpeed && b.bounces < R.techUnlockBounces;
    g.ai[1].press('block'); steps(1);
    ok(!locked || b.launched, 'L pressed above the tech unlock speed does not recover [speed ' + Math.round(sp0) + ', bounces ' + b.bounces + ']');
    let tries = 0;
    until(() => { if (b.launched && ++tries % 4 === 0) g.ai[1].press('block'); return !b.launched && b.invuln > 0; }, 65, 'Defender uses L to recover once the knockback slows down');
    g.dbg.action = ''; g.ai[1].reset();
    until(() => a.onGround && b.onGround, 150, 'Both fighters land');
    const toward = b.x > a.x ? 'KeyD' : 'KeyA';
    key(toward);
    until(() => Math.abs(a.x - b.x) < 61, 160, 'Close distance after recovery');
    key(toward, false);
    b.faceOpp(); g.dbg.action = 'light'; g.ai[1].hold.add('light'); key('KeyJ');
    until(() => a.stats.clashes >= 3, 75, 'Both fighters re-enter rush clashes');
    key('KeyJ', false); key('KeyS'); key('KeyL');
    until(() => a.microDodge && a.state === 'dodge', 15, 'Slip out of the clash with a micrododge');
    key('KeyS', false); key('KeyL', false); g.dbg.action = ''; g.ai[1].reset();
    key('KeyK');
    until(() => a.charge > 0.76, 720, 'Micrododge into a charged counter');
    const intact = g.world.destroyedTotal;
    key('KeyK', false);
    until(() => b.launched, 40, 'Heavy counter launches the opponent');
    until(() => g.world.destroyedTotal > intact + 10, 160, 'Opponent breaks through city structure');
    reset(230);
    Object.assign(b, { y: b.y - 115, vx: 650, vy: -80, launched: true, kbFrom: a, onGround: false, state: 'launched', hitstun: 0.15 });
    key('KeyJ'); steps(1);
    ok(a.state === 'chase' && a.vx > 0 && a.vy < 0, 'Pressing attack pursues a launched opponent into the air');
    steps(24);
    ok(a.state !== 'chase' && b.hp < 3000, 'Holding attack follows the pursuit with a real hitbox');
    reset(220);
    Object.assign(b, { y: b.y - 115, vx: 720, vy: -80, launched: true, kbFrom: a, onGround: false, state: 'launched', hitstun: 0.32 });
    key('ShiftLeft'); steps(1);
    ok(a.state === 'chase' && !a.invuln, 'Shift starts a pursuit without invulnerability');
    key('KeyA'); steps(1);
    ok(a.state !== 'chase' && b.hp === 3000 && b.vx > 600, 'Steering away cancels pursuit without slowing or hitting the opponent');
    reset(150);
    key('KeyJ'); steps(1); b.startMove('jab'); steps(13);
    ok(a.stats.clashes === 0, 'Simultaneous attacks outside hitbox overlap do not clash');
    reset(48);
    attack(a, 'jab'); attack(b, 'sweep');
    steps(1);
    ok(a.hp < 3000 && b.hp < 3000 && !a.stats.clashes, 'Disjoint hitboxes trade damage on the same step');
    reset(72);
    key('KeyS'); key('KeyL'); steps(1); key('KeyS', false); key('KeyL', false);
    key('KeyK'); steps(8);
    ok(a.state === 'chargeHeavy' && a.invuln === 0, 'Micrododge ends invulnerability and buffers a heavy counter');
    reset(50);
    key('KeyK'); steps(1); attack(b, 'jab'); steps(1);
    ok(a.state === 'hitstun' && a.charge === 0, 'Quick attack interrupts charge');
    reset(150);
    // V4.4 定稿 2-5：蓄力 0.7／1.4／1.9 秒到 0.5／0.8／1.0，滿蓄後停在上限（原本三秒後還在長、永遠到不了上限）
    key('KeyK'); steps(80); const early = a.charge, cap = C.CHARGE.CAP[a.tier];
    steps(80); const mid = a.charge;          // 約 1.33 秒：還沒滿
    steps(340); const late = a.charge; key('KeyK', false); steps(1);
    ok(early < mid && mid < cap && late === cap && a.move?.d.charge && a.move.level === 1, 'Charge grows, reaches the cap by 1.9 s and releases at level 1.0 ' + JSON.stringify({ early, mid, late, cap, tier: a.tier, level: a.move?.level, t: a.chargeTime }));
    reset(200);
    key('KeyK'); steps(12); key('KeyK', false); steps(20);
    key('KeyJ'); steps(1);
    ok(a.move?.id === 'heavy' && !a.move.hitAny, 'Whiffed heavy keeps its recovery');
    reset(200);
    g.debris.interactable({ x: a.x + 40, y: a.y - 12, w: 17, h: 17, sleep: true, mat: 2 });
    key('KeyE'); steps(22); key('KeyE', false);
    const object = a.carried;
    ok(object && object.carrier === a, 'Acquire nearby physics object with one owner');
    key('KeyW'); key('KeyE'); steps(22);
    ok(!a.carried && object.thrown && object.vy < 0 && object.owner === a, 'Directional upward throw releases the same object');
    key('KeyW', false); key('KeyE', false); key('ShiftLeft'); steps(1);
    ok(a.state === 'dash', 'Throw flows directly into a dash');
    reset(90);
    b.x = a.x + 135;
    const shot = g.debris.interactable({ x: b.x - 31, y: b.y - 52, w: 18, h: 18, vx: 950, mat: 2 });
    shot.thrown = true; shot.owner = a;
    b.c = g.ai[1]; b.enterChargeHeavy();
    steps(8);
    const hp = b.hp;
    ok(hp < 3000 && b.state !== 'chargeHeavy', 'Thrown object interrupts charge on contact');
    steps(10);
    ok(b.hp === hp, 'A single object contact is not repeated on adjacent steps');
    reset(110);
    attack(a, 'jab');
    const softball = g.debris.interactable({ x: a.x + 42, y: a.y - 66, w: 12, h: 12, vx: -650, mat: 2 });
    softball.thrown = true; softball.owner = b;
    steps(1);
    ok(!softball.on && a.hp === 3000, 'An active fist shatters a weak thrown object');
    reset(100);
    key('KeyL'); steps(10);
    const blockedShot = g.debris.interactable({ x: a.x + 34, y: a.y - 50, w: 18, h: 18, vx: -900, mat: 2 });
    blockedShot.owner = b; blockedShot.thrown = true; steps(7);
    ok(a.lastDefense === '格擋' && a.hp > 2980, 'L guards an incoming projectile with chip damage');
    reset(160);
    key('KeyA'); key('KeyL'); steps(1);
    const dodgedShot = g.debris.interactable({ x: a.x + 19, y: a.y - 45, w: 19, h: 19, vx: -1300, mat: 2 });
    dodgedShot.owner = b; dodgedShot.thrown = true; steps(8);
    ok(a.hp === 3000, 'Projectile can pass a dodge during its invulnerability');
    reset(250);
    const c = Math.floor((a.x + 110) / 16), r = Math.floor((a.y - 42) / 16);
    g.world.place(c, r, 3);
    const breaker = g.debris.interactable({ x: c * 16 - 43, y: r * 16 + 7, w: 30, h: 13, vx: 1460, mat: 4, tier: 4 });
    breaker.owner = a; breaker.thrown = true; steps(18);
    ok(g.world.mat[r * 400 + c] === 0 && Math.abs(breaker.vx) < 1460,
      'Thrown object destroys a terrain cell and loses velocity');
    reset(200);
    g.debris.interactable({ x: a.x + 42, y: a.y - 22, w: 52, h: 48, sleep: true, mat: 4 });
    const heavy = [...g.debris.items].find(d => d.mass >= 9);
    ok(g.debris.nearest(a) !== heavy, 'Opening momentum cannot lift a heavy object');
    a.power = 100;
    for (const d of g.debris.items) if (d !== heavy) d.on = false;
    ok(g.debris.nearest(a) === heavy, 'High momentum allows heavy pickup');
    key('KeyE'); steps(45);
    b.x = a.x + 49;
    attack(b, 'jab'); steps(1);
    ok(!a.carried && !heavy.carrier && heavy.on, 'A hit drops the held physics object without duplication');
    reset(90);
    const wall = Math.floor((b.x + 32) / 16), row = Math.floor((b.y - 1) / 16);
    for (let r = row - 5; r <= row; r++) g.world.place(wall, r, 1);
    // 物理參數表：彈射鏈第一下一定先彈，嵌牆發生在鏈的後段 → 直接從「已經彈了 embedAfterBounces 次」開始
    Object.assign(b, { vx: 1020, vy: 0, onGround: false, launched: true, launchT: 0, hitstun: 0.5, state: 'launched', bounces: TUNE.trackA.ricochet.embedAfterBounces });
    steps(7);
    ok(b.state === 'embedded', 'Mid-energy impact embeds a fighter at a wall');
    g.dbg.action = 'block'; g.ai[1].press('block'); steps(1);
    ok(!b.launched && b.state === 'air' && b.vx < 0, 'A defense input releases wall control');
    g.dbg.action = '';
    reset(90);
    g.debugBuilding(); steps(130);
    ok(g.world.destroyedTotal > 0 && g.debris.a.some(d => d.on), 'Impact destroys structure and produces debris');
    const building = g.world.buildings.find(b => b.st.length > 3);
    g.world.collapseBuilding(building, building.st.length - 2);
    steps(420);
    ok(g.world.mat.includes(8), 'Destroyed structures leave persistent solid rubble');
    // 物理參數表：撞地速度 ≥ 572 而且還沒彈 2 次＝不能受身（會彈起來）；慢下來才受得了身
    reset();
    b.y -= 34; b.vy = 900; b.onGround = false; b.launched = true; b.state = 'launched'; b.hitstun = 0.3;
    g.dbg.action = 'block'; g.ai[1].press('block'); steps(8);
    ok(b.state !== 'tech' && b.bounces === 1, 'L at a 900 px/s ground impact is locked out and the body bounces');
    g.dbg.action = '';
    reset();
    b.y -= 20; b.vy = 500; b.onGround = false; b.launched = true; b.state = 'launched'; b.hitstun = 0.3;
    g.dbg.action = 'block'; g.ai[1].press('block'); steps(8);
    ok(b.state === 'tech', 'L timing produces grounded tech below the unlock speed');
    g.dbg.action = '';
    reset(45);
    g.dbg.action = 'block'; g.ai[1].hold.add('block');
    key('KeyE'); steps(14); key('KeyE', false);
    ok(a.grabTarget === b && b.grabbedBy === a, 'E grabs through guard after startup');
    key('KeyW'); key('KeyE'); steps(1); key('KeyE', false); key('KeyW', false);
    ok(!a.grabTarget && !b.grabbedBy && b.launched && b.vy < -900, 'Up throw restores independent physics and injects velocity');
    g.dbg.action = '';
    reset(45);
    key('KeyE'); steps(14); key('KeyE', false); steps(185);
    ok(!a.grabTarget && !b.grabbedBy, 'Hold timeout releases both ownership references');
    reset(45);
    key('KeyE'); g.dbg.action = 'object'; g.ai[1].press('object'); steps(14);
    ok(!a.grabTarget && !b.grabTarget, 'Simultaneous grabs separate without ownership cycle');
    g.dbg.action = '';
    reset(400);
    b.x = 4000;
    key('KeyQ'); steps(85); key('KeyQ', false);
    ok(g.summons[0][0]?.solid, 'Q creates solid forward wall');
    const wallCells = g.summons[0][0].cells;
    for (let n=0;n<3;n++) {
      a.x = 2800 + n * 140; a.y = 550; a.vy = 0; key('KeyQ'); steps(85); key('KeyQ', false);
    }
    ok(g.summons[0].length === 3 && wallCells.every(i => g.world.mat[i] !== 1), 'Fourth summon converts oldest structure into debris '+g.summons[0].length+' '+wallCells.filter(i=>g.world.mat[i]).length);
    reset(400);
    key('KeyS'); key('KeyQ'); steps(1); key('KeyQ', false); key('KeyS', false);
    ok(a.vy < 0 && g.summons[0].length === 1, 'Down Q lifts caster clear of platform footprint');
    steps(70);
    ok(g.summons[0][0].solid && g.summons[0][0].cells.every(i => g.world.mat[i]), 'Platform safely solidifies after caster clears it');
    reset(400);
    const cell = 80 * 400 + 190;
    g.world.destroyIdx(cell, {});
    a.x = 190.5 * 16; a.y = 81 * 16; a.onGround = true;
    g.cityPending.set(cell, g.time - 1); g.cityClock = 0;
    g.updateCity(1/120);
    ok(g.world.mat[cell] === 0, 'Regeneration postpones occupied cell');
    a.x -= 100; g.cityClock = 0; g.updateCity(1/120);
    ok(g.world.mat[cell] !== 0, 'Regeneration restores cell after actor leaves');
    reset(90);
    a.power = 90;
    const floating = g.debris.interactable({x:a.x-35,y:a.y-15,w:30,h:22,mat:1});
    key('KeyK'); steps(420);
    ok(a.charge > 0.7 && floating.y < a.y - 25, 'Long charge levitates physical debris');
    b.x = a.x + 45; attack(b,'jab'); steps(1);
    ok(a.state !== 'chargeHeavy' && a.aura === 0, 'Quick hit dissipates charge field');
    const fallVelocity = floating.vy; steps(8);
    ok(floating.vy > fallVelocity, 'Unsupported charged debris falls under gravity');
    reset(45);
    b.state = 'embedded'; b.wallCell = 0; b.embedTime = 2;
    key('KeyE'); steps(14); key('KeyE',false);
    ok(a.grabTarget === b, 'E pulls the embedded opponent into a carry');
    key('ShiftLeft'); steps(28); key('ShiftLeft',false);
    ok(!a.grabTarget && b.launched, 'Carry dash releases opponent at the end of the drag');
    reset(300);
    a.y -= 160; a.onGround=false; a.airJumps=0;
    const wc=Math.floor((a.x+22)/16), wr=Math.floor((a.y-40)/16);
    g.world.place(wc,wr,1);
    key('Space'); steps(1);
    ok(a.vy < -900 && a.vx < 0 && a.airJumps===1, 'Wall jump pushes away and restores aerial jump');
    reset(400);
    key('KeyW'); key('KeyQ'); steps(60); key('KeyQ',false); key('KeyW',false);
    ok(g.summons[0][0]?.solid && g.summons[0][0].cells.every(i => g.world.mat[i]) && g.summons[0][0].cells.every(i => Math.floor(i/400)<75), 'Up Q creates elevated platform');
    reset(72);
    a.power = b.power = 100;
    a.startMove('heavy',{charge:0.9}); b.startMove('heavy',{charge:0.9});
    steps(12);
    ok(a.state === 'clashFreeze' && b.state === 'clashFreeze', 'High force clash opens a real-time choice window');
    // D3（定稿 06）：拼拳拿掉 RPS，勢均力敵進 0.35 秒微時停——按住 K＝硬頂（POWER）；Space＝拉開，等微時停結束才高跳脫身
    key('KeyK'); steps(1);
    ok(a.state === 'clashFreeze' && g.clashManager.renderInfo(a).clashTell === 'POWER' && g.clashManager.renderInfo(a).clashRound === 1,
      'Physics clash: holding K shows the PUSH (POWER) stance');
    key('KeyK', false); key('Space'); steps(1); key('Space', false);
    ok(a.state === 'clashFreeze' && g.clashManager.renderInfo(a).clashTell === 'SPEED', 'Physics clash: Space locks a pull-away and waits for the freeze to end');
    steps(Math.ceil(TUNE.trackA.clash.freezeSec * 120) + 2);
    ok(a.state !== 'clashFreeze' && a.vy < 0 && g.clashManager.last && g.clashManager.last.kind === 'PULL_AWAY' && g.clashManager.ready() === false,
      'Physics clash: pull-away jumps clear after 0.35 s and starts the 4 s cooldown');
    reset();
    g.dbg.ai = g.dbg.auto = g.dbg.infHp = true;
    const start = performance.now(); steps(9000); const ms = performance.now() - start;
    ok(g.fighters.every(f => [f.x, f.y, f.hp, f.power].every(Number.isFinite)), '75 simulated seconds remain finite');
    ok(g.debris.items.size <= 24, 'Physics pickup budget remains bounded');
    g.renderer.draw(dt);
    return { names, simulationMs: Math.round(ms), steps: 9000 };
  });
  console.log(JSON.stringify(checks, null, 2));

  const lab = new URL(target); lab.searchParams.set('lab', '1');
  await open(lab.href);
  console.log('Three-wall lab', await evaluate(() => {
    const g=BTL; g.start('practice');g.mode='fight';g.inputLock=false;
    const [a,b]=g.fighters;
    a.reset(3180,1); b.reset(3225,-1);a.power=100;
    a.startMove('heavy',{charge:0.95});
    let peak=0;
    for(let i=0;i<160;i++) {g.combatStamp=performance.now()+i*1000/120;g.tick(1/120);peak=Math.max(peak,Math.abs(b.vx));}
    const walls=[204,216,228].map(c=>Array.from({length:14},(_,r)=>g.world.mat[(66+r)*400+c]).filter(Boolean).length);
    if (!walls.every(n=>n<14) || !(peak>3000) || Math.abs(b.vx)>=peak) throw Error('Lab penetration failed '+JSON.stringify({walls,peak,vx:b.vx}));
    return {remainingWallCells:walls,peakSpeed:Math.round(peak),finalSpeed:Math.round(Math.abs(b.vx))};
  }));
  await open(target);
  await evaluate(() => {
    BTL.start('practice'); BTL.mode = 'fight'; BTL.inputLock = false; BTL.dbg.auto = false;
  });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'right', x: 250, y: 210, buttons: 2, clickCount: 1 });
  // 偶發失敗時把當下狀態一起印出來（斷言不變）：分頁在不在前景、有沒有焦點、模式、角色狀態
  const mouseState = () => { const f = BTL.fighters[0]; return { state: f.state, sm: f.sm.state, mode: BTL.mode, lock: BTL.inputLock, hidden: document.hidden, focus: document.hasFocus(), heavy: BTL.input.held ? BTL.input.held('heavy') : null }; };
  const pressed = await evaluate(probe => {
    BTL.combatStamp = performance.now();
    BTL.tick(1 / 120);
    return { ok: BTL.fighters[0].state === 'chargeHeavy', at: (0, eval)(probe)() };
  }, mouseState.toString());
  assert(pressed.ok, 'Real right mouse press starts charge ' + JSON.stringify(pressed.at));
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'right', x: 250, y: 210, buttons: 0, clickCount: 1 });
  const released = await evaluate(probe => {
    BTL.combatStamp = performance.now();
    BTL.tick(1 / 120);
    return { ok: !!BTL.fighters[0].move?.d.charge, at: (0, eval)(probe)() };
  }, mouseState.toString());
  assert(released.ok, 'Real right mouse release starts heavy attack ' + JSON.stringify(released.at));
  console.log('Desktop CDP mouse input passes press and release');
  const mobile = new URL(target); mobile.searchParams.set('touch', '1');
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 4 });
  await open(mobile.href);
  const positions = await evaluate(() => {
    BTL.tryFullscreen = () => {};
    BTL.start('practice'); BTL.mode = 'fight'; BTL.inputLock = false; BTL.dbg.auto = false;
    const point = sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    return { stick: point('#stickZone'), jump: point('[data-k=jump]'), def: point('[data-k=def]') };
  });
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ ...p, id: i + 1 })) });
  await touch('touchStart', [positions.stick]);
  const right = { x: positions.stick.x + 44, y: positions.stick.y };
  await touch('touchMove', [right]);
  await touch('touchStart', [right, positions.jump]);
  assert(await evaluate(() => BTL.input.has('right') && BTL.input.has('jump')), 'Two-finger stick + jump');
  await touch('touchCancel', []);
  assert(await evaluate(() => !BTL.input.has('right') && !BTL.input.has('jump')), 'Touch cancellation releases both sources');
  await touch('touchStart', [positions.def]);
  const mobileBlock = await evaluate(() => {
    BTL.combatStamp = performance.now();
    BTL.tick(1 / 120);
    return BTL.fighters[0].state;
  });
  await touch('touchEnd', []);
  assert.equal(mobileBlock, 'block', 'Mobile defense starts on pointerdown');
  console.log('844×390 touch checks: multitouch, cancellation, immediate defense');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const perf = [];
  for (const test of [{ url: mobile.href, label: '844×390 touch' }, { url: target, label: '1280×720 desktop' }]) {
    if (test.url === target) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
    await open(test.url);
    const sample = await evaluate(async () => {
      const g = BTL;
      g.tryFullscreen = () => {};
      g.start('watch'); g.mode = 'fight'; g.inputLock = false;
      g.debugBuilding();
      const building = g.world.buildings.find(b => b.st.length > 3);
      g.world.collapseBuilding(building, building.st.length - 2);
      const start = performance.now();
      const intervals = [];
      let last = start, peakDebris = 0;
      await new Promise(resolve => {
        function frame(now) {
          intervals.push(now - last); last = now;
          peakDebris = Math.max(peakDebris, g.debris.count);
          if (now - start < 2200) requestAnimationFrame(frame); else resolve();
        }
        requestAnimationFrame(frame);
      });
      intervals.shift();
      intervals.sort((a, b) => a - b);
      return { frames: intervals.length, meanFPS: +(1000 * intervals.length / intervals.reduce((sum, n) => sum + n, 0)).toFixed(1),
        p95FrameMs: +intervals[Math.floor(intervals.length * 0.95)].toFixed(1),
        peakDebris };
    });
    assert(sample.frames > 5, 'Live rendering produced measurable frames');
    perf.push({ viewport: test.label, ...sample });
  }
  console.table(perf);
  assert.deepEqual(errors, [], 'Browser console errors and unhandled exceptions');
} finally {
  ws.close();
  await fetch(debug + '/json/close/' + page.id);
}
