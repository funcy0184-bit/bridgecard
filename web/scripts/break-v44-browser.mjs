import assert from 'node:assert/strict';

const target = process.argv[2] || 'http://127.0.0.1:3000/break/showcase/';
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

try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate', {url:target});
  for (let i=0;i<80;i++) { if (await evaluate(()=>Boolean(window.v44Showcase))) break; await new Promise(r=>setTimeout(r,100)); }
  assert(await evaluate(()=>Boolean(window.v44Showcase)), 'Showcase loads: ' + JSON.stringify(errors));
  const results = await evaluate(()=>{
    const m=window.v44Showcase;
    document.querySelector('#pause').click();
    const advance=seconds=>{ for(let i=0;i<Math.ceil(seconds*60);i++) m.update(1/60); };
    for(const state of m.states){m.choose(state);advance(.1);m.draw();}
    m.demo('penetrate');advance(.7);const penetration=m.world.city.pending.size;
    m.demo('fifo');advance(3.5);const fifo={count:m.world.summons.queues.get('hero').length,debris:m.world.debris.bodies().length};
    m.demo('collapse');advance(.7);const warning=[...m.world.city.falls.values()].some(f=>f.phase==='WARNING');
    advance(.15);const moving=m.world.queryPlatforms({x:0,y:0,w:6400,h:1920}).some(p=>p.vy>0);
    advance(2);const rubble=m.world.debris.bodies().length;
    m.demo('regen');advance(14);const block=[...m.world.city.pending][0];const deferred=block && !block.solid && block.state==='REGENERATING';
    document.querySelector('#release').click();advance(1);const restored=block.solid;
    m.demo('medium');advance(.05);m.draw();const medium=m.vfx.waves.some(w=>w.life>0&&w.tier==='MEDIUM');
    m.demo('heavy');advance(.05);m.draw();const heavy=m.vfx.waves.some(w=>w.life>0&&w.tier==='HEAVY');
    m.demo('finisher');advance(1/60);m.draw();const flash=m.vfx.impactFrameActive;
    advance(.4);const released=!m.vfx.inHitstop;
    m.demo('charge');advance(2.7);const chargeReady=m.actors[0].chargeLevel>=m.config.chargeAndShockwave.shockwaveMidThreshold;
    m.demo('chargeBreak');advance(.02);const fieldsReleased=m.world.debris.fields.size===0;
    m.demo('clash');advance(.2);m.draw();const clash=Boolean(m.vfx.clash);
    m.demo('throw');advance(.7);const thrownBreach=m.world.city.pending.size>0;
    m.demo('reset');m.choose('ATTACK_UP_HEAVY');m.draw();
    return {poses:m.states.length,penetration,fifo,warning,moving,rubble,deferred,restored,medium,heavy,flash,released,chargeReady,fieldsReleased,clash,thrownBreach};
  });
  assert.equal(results.poses,31);assert.equal(results.penetration,3);
  assert.equal(results.fifo.count,3);assert.equal(results.fifo.debris,2);
  for(const key of ['warning','moving','deferred','restored','medium','heavy','flash','released','chargeReady','fieldsReleased','clash','thrownBreach']) assert.equal(results[key],true,key);
  assert.ok(results.rubble>0);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate(()=>v44Showcase.draw());
  assert(await evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'mobile layout fits');
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log(JSON.stringify({results,browserErrors:errors},null,2));
} finally { ws.close(); await fetch(debug+'/json/close/'+page.id); }
