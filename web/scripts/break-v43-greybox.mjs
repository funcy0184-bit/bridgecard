// 斷界之拳 V4.3 Track A 灰盒測試：在真遊戲裡用假時鐘逐畫面推進，驗證狀態機、頓幀緩衝等規則
// 用法：node scripts/break-v43-greybox.mjs [網址]（預設 http://127.0.0.1:4173/break/，靜態伺服器根目錄是 web/public）
// 每個情境都有斷言，任何一項失敗就以非零結束碼結束
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const target = process.argv[2] || 'http://127.0.0.1:4173/break/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });
const passed = [];
const check = (ok, name, detail) => { assert.ok(ok, `${name}：${JSON.stringify(detail)}`); passed.push(name); };

async function fresh() {
  await page.goto(target);
  await page.waitForFunction(() => Number.isFinite(window.BTL?.last));
  // 停掉畫面迴圈的模擬推進（畫面照畫），之後全部用假時鐘 g.advance 驅動
  await page.evaluate(() => {
    const g = BTL; g.start('practice'); g.mode = 'fight'; g.inputLock = false; g.dbg.ai = false; g.paused = true;
    window.GB = {
      ts: performance.now(),
      frame(ms = 1000 / 120) { this.ts += ms; return g.advance(ms / 1000, this.ts); },
      run(ms, every = 1000 / 120) { for (let t = 0; t < ms - 1e-6; t += every) this.frame(every); },
      place(ax, bx) { const [a, b] = g.fighters; a.reset(ax, 1); b.reset(bx, -1); g.hitstopT = 0; g.slowT = 0; g.acc = 0; g.input.clear(); this.run(50); },
      tap(code, action) { g.input.setSource(code, action, true, this.ts); g.input.setSource(code, action, false, this.ts); },
    };
  });
}

// ---------------- A3 雙層狀態機 ----------------
await fresh();
const sm = await page.evaluate(() => {
  const g = BTL, out = { steps: 0, mismatch: 0, oneSided: 0, primaries: new Set() };
  g.paused = false; g.start('watch'); g.mode = 'fight'; g.inputLock = false; g.dbg.ai = true; g.paused = true;
  for (let i = 0; i < 120 * 30; i++) {
    g.hitstopT = 0; g.tick(1 / 120); out.steps++;
    for (const f of g.fighters) {
      if (primaryOf(f.state, f) !== f.sm.state) out.mismatch++;
      if ((f.grabTarget && f.grabTarget.grabbedBy !== f) || (f.grabbedBy && f.grabbedBy.grabTarget !== f)) out.oneSided++;
      out.primaries.add(f.sm.state);
    }
    if (g.mode !== 'fight') { g.start('watch'); g.mode = 'fight'; g.inputLock = false; }
  }
  return { ...out, primaries: out.primaries.size };
});
check(sm.mismatch === 0 && sm.oneSided === 0 && sm.primaries >= 10, 'AI 對戰 30 秒：主狀態與舊狀態一致、沒有單邊抓握引用', sm);

await fresh();
const lock = await page.evaluate(() => {
  const g = BTL, [a, d] = g.fighters; GB.place(3000, 3040);
  d.state = 'embedded'; d.wallCell = 0; d.embedTime = 2; d.wallNormal = -1;
  const hp = d.hp, res = Combat.applyHit(g, a, d, { dmg: 50, kb: 900, dirX: 1, dirY: 0, hs: 0.05, grade: 1, tier: 0, melee: true });
  const hit = { res, state: d.sm.state, hpSame: d.hp === hp };
  a.setState('grabStart'); a.stT = 1; a.finishGrab();
  return { hit, grab: { victim: d.sm.state, holder: a.sm.state, bond: a.grabTarget === d && d.grabbedBy === a } };
});
check(lock.hit.res === 'none' && lock.hit.state === 'WallEmbedded' && lock.hit.hpSame, '嵌牆（Tier 0）中一般攻擊不成立、不扣血', lock.hit);
check(lock.grab.victim === 'Grabbed' && lock.grab.holder === 'CarryOpponent' && lock.grab.bond, '嵌牆中被抓：Tier 0 被 Tier 0 取代，雙方綁定', lock.grab);

// ---------------- A4 雙時鐘頓幀＋135 ms 緩衝 ----------------
// 頓幀中按 J：動作時鐘停住（不出招）、緩衝用真實時間老化；頓幀結束後第一個模擬步自動消費還在 135 ms 內的指令
async function bufferCase(hitstopFrames, pressAtMs) {
  return page.evaluate(([frames, pressAt]) => {
    const g = BTL, [a] = g.fighters; GB.place(3000, 3400);
    const hs = frames / 60, time0 = g.time;
    g.hitstop(hs);
    let pressed = false, moveDuringFreeze = false, frozenTimeOk = true, t = 0;
    while (g.hitstopT > 0) {
      if (!pressed && t >= pressAt) { GB.tap('KeyJ', 'light'); pressed = true; }
      GB.frame(); t += 1000 / 120;
      if (g.hitstopT > 0) { if (a.move) moveDuringFreeze = true; if (g.time !== time0) frozenTimeOk = false; }
    }
    // 推進到頓幀結束後的第一個模擬步，看那一步有沒有出招（招式計時 ≤ 1 步＝就是那一步開始的）
    const step0 = g.step; while (g.step === step0) GB.frame();
    const stepsAfter = g.step - step0, resumed = { move: a.move?.id || null, moveT: a.move ? a.move.t : null };
    GB.run(200);
    return { frames, pressAt, msBeforeEnd: Math.round(hs * 1000 - pressAt), moveDuringFreeze, frozenTimeOk, resumed, later: a.move?.id || null, queueLeft: g.input.q.filter(q => q.a === 'light').length, stepsAfter };
  }, [hitstopFrames, pressAtMs]);
}
await fresh();
const live = await bufferCase(8, 30);            // 頓幀 133 ms，頓幀開始 30 ms 按（結束前 103 ms）
check(!live.moveDuringFreeze && live.frozenTimeOk, '頓幀中動作時鐘停住：按了也不會在頓幀裡出招', live);
check(live.resumed.move === 'jab' && live.stepsAfter === 1 && live.resumed.moveT <= 1 / 120 + 1e-9, '頓幀結束後第一個模擬步就消費緩衝裡的 J（結束前 103 ms 按）', live);
const edgeIn = await bufferCase(14, 233 - 120);   // 頓幀 233 ms，結束前 120 ms 按：還在 135 ms 內
check(edgeIn.resumed.move === 'jab', '長頓幀：結束前 120 ms 按的指令有效', edgeIn);
const stale = await bufferCase(14, 10);           // 頓幀 233 ms，開始 10 ms 就按：結束時已過 223 ms
check(stale.resumed.move === null && stale.later === null && stale.queueLeft === 0, '長頓幀：太早按（超過 135 ms）在頓幀中照真實時間過期，不會延後出招', stale);
const edgeOut = await bufferCase(14, 233 - 150);  // 結束前 150 ms 按：超過 135 ms
check(edgeOut.resumed.move === null && edgeOut.later === null, '長頓幀：結束前 150 ms 按的指令已過期', edgeOut);

// 沒有頓幀時：135 ms 內按住的指令有效、超過就丟（不受模擬步數影響）
await fresh();
const plain = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, out = {};
  GB.place(3000, 3400); a.startMove('heavy'); GB.tap('KeyJ', 'light');
  const t0 = GB.ts; while (a.move && a.move.id === 'heavy') GB.frame();
  out.heavyMs = Math.round(GB.ts - t0); GB.frame(); out.afterHeavy = a.move?.id || null;
  return out;
});
check(plain.heavyMs > 135 ? plain.afterHeavy === null : plain.afterHeavy === 'jab', '重擊收招比 135 ms 長：收招前太早按的 J 過期，不會自動出招', plain);

// 第一版重量確實寫進設定，命中頓幀照分層
await fresh();
const weight = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, hit = (move, charge = 0) => {
    GB.place(3000, 3040); b.facing = -1; a.facing = 1;
    a.startMove(move, { charge }); let hs = 0;
    for (let i = 0; i < 80 && !hs; i++) { GB.frame(); if (g.hitstopT > 0) hs = g.hitstopT; }
    return Math.round(hs * 60 * 10) / 10;
  };
  return {
    F: { walk: C.F.WALK, run: C.F.RUN, dash: C.F.DASH, airDash: C.F.AIR_DASH, accel: C.F.ACCEL, squat: C.F.JUMP_SQUAT },
    HITSTUN: C.HITSTUN, buffer: { ms: g.input.bufferMs, aiSteps: C.BUFFER }, max: C.HITSTOP_MAX,
    frames: { jab: hit('jab'), heavy: hit('heavy'), heavyMid: hit('heavy', 0.5), heavyFull: hit('heavy', 1) },
    event: g.bus.last.IMPACT_EVENT && g.bus.last.IMPACT_EVENT.hitstopFrames,
  };
});
check(weight.F.walk === 420 && weight.F.run === 896 && Math.round(weight.F.dash) === 1890 && Math.round(weight.F.airDash) === 1610 && Math.round(weight.F.accel) === 7840 && weight.F.squat === 0.05, '移動＝第一版 × 1.4、起跳預備 0.05 秒', weight.F);
check(weight.HITSTUN.BASE === 0.14 && weight.HITSTUN.PER_KB === 0.00034 && weight.HITSTUN.MAX === 1.5, '受擊硬直恢復第一版曲線', weight.HITSTUN);
check(weight.buffer.ms === 135 && weight.buffer.aiSteps === 16, '玩家緩衝 135 ms、AI 佇列換算 16 步', weight.buffer);
const fr = weight.frames;
check(fr.jab >= 2 && fr.jab <= 4 && fr.heavy >= 5 && fr.heavy <= 8 && fr.heavyMid >= 8 && fr.heavyMid <= 11 && fr.heavyFull >= 12 && fr.heavyFull <= 16, '頓幀分層：普通拳 2～4、重擊 5～8、中階蓄力 8～11、滿蓄 12～16 幀', fr);
check(Math.abs(weight.event - fr.heavyFull) < 0.2, 'IMPACT_EVENT.hitstopFrames 跟實際停的幀數一致', { event: weight.event, applied: fr.heavyFull });

// ---------------- A5 抓投防卡死 ----------------
// 共用：在頁面裡建立抓握、一步一步推進、檢查雙方乾淨
const GRAB_KIT = () => {
  const g = BTL, [a, b] = g.fighters;
  window.GK = {
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); },
    steps(n) { for (let i = 0; i < n; i++) this.step(); },
    bind(victimState = null, ax = 3000, bx = 3040) {
      GB.place(ax, bx); a.facing = 1; b.facing = -1;
      if (victimState) b.state = victimState;
      a.setState('grabStart'); a.stT = 1; a.finishGrab();
      return a.grabTarget === b && b.grabbedBy === a && b.sm.state === 'Grabbed' && CARRY_STATES.has(a.sm.state) && b.ghost === true;
    },
    clean() {
      return { holderRef: a.grabTarget === null, victimRef: b.grabbedBy === null, ghost: b.ghost, victim: b.sm.state, holder: a.sm.state,
        consistent: primaryOf(a.state, a) === a.sm.state && primaryOf(b.state, b) === b.sm.state };
    },
  };
};
await fresh();
await page.evaluate(GRAB_KIT);
const cleanup = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  const hit = (att, def, dmg = 10) => Combat.applyHit(g, att, def, { dmg, kb: 600, dirX: -1, dirY: 0, hs: 0.05, grade: 1, tier: 0, melee: true });
  // 1 持有者被打：Carry exit 解綁
  out.holderHit = { bound: GK.bind() }; hit(b, a); Object.assign(out.holderHit, GK.clean()); GK.steps(30); out.holderHit.after = GK.clean();
  // 2 持有者被打到 KO
  out.holderKO = { bound: GK.bind() }; a.hp = 1; hit(b, a, 50); Object.assign(out.holderKO, GK.clean(), { ko: a.ko });
  // 3 被抓者被強制改狀態（重新開局／測試直接指定）：Grabbed exit → 持有者自己離開攜帶
  out.victimForced = { bound: GK.bind() }; b.setState('idle', 'force'); Object.assign(out.victimForced, GK.clean());
  // 4 持有者那邊的引用壞掉（模擬程式錯誤）：被抓者的心跳下一步自己脫離
  out.holderLost = { bound: GK.bind() }; a.grabTarget = null; a.syncState(); GK.step(); Object.assign(out.holderLost, GK.clean());
  // 5 被抓者那邊的引用壞掉：持有者的心跳下一步放手、被抓者跟著脫離
  out.victimLost = { bound: GK.bind() }; b.grabbedBy = null; GK.step(); Object.assign(out.victimLost, GK.clean(), { victimClear: b.overlapCells().length === 0 });
  // 6 舊字串狀態卡在 held 卻沒有持有者：下一步自己脫離
  GB.place(3000, 3400); b.state = 'held'; GK.step(); out.strayHeld = { state: b.state, sm: b.sm.state };
  return out;
});
for (const [k, v] of Object.entries(cleanup)) if (k !== 'strayHeld') check(v.bound !== false && GK_OK(v), `抓投強制清理：${k}`, v);
function GK_OK(c) { const x = c.after || c; return x.holderRef && x.victimRef && !x.ghost && x.victim !== 'Grabbed' && !['CarryOpponent', 'CarryDashDrag'].includes(x.holder) && x.consistent && c.holderRef && c.victimRef; }
check(cleanup.holderKO.ko, '持有者 KO 時一併放手', cleanup.holderKO);
check(cleanup.victimLost.victimClear, '單邊引用脫離後被抓者不在牆裡', cleanup.victimLost);
check(cleanup.strayHeld.state !== 'held' && cleanup.strayHeld.sm !== 'Grabbed', '沒有持有者的 held 狀態下一步自己脫離', cleanup.strayHeld);

// 攜帶時間：一般 1.2 秒、破防 1.5 秒（時間到雙方引用一起清掉）
const carry = await page.evaluate(() => {
  const g = BTL, measure = state => {
    const bound = GK.bind(state), t0 = g.time;
    while (g.fighters[0].grabTarget && g.time - t0 < 3) GK.step();
    return { bound, sec: Math.round((g.time - t0) * 1000) / 1000, ...GK.clean() };
  };
  return { normal: measure(null), guard: measure('block'), tune: { base: TUNE.chargeAndGrab.carryDurationSec, ext: TUNE.chargeAndGrab.carryExtendedDurationSec } };
});
check(carry.normal.bound && Math.abs(carry.normal.sec - carry.tune.base) <= 2 / 120 && GK_OK(carry.normal), '攜帶時間到自動放手：一般 1.2 秒', carry.normal);
check(carry.guard.bound && Math.abs(carry.guard.sec - carry.tune.ext) <= 2 / 120 && GK_OK(carry.guard), '攜帶時間到自動放手：破防 1.5 秒', carry.guard);

// 鐵律 2：錨點在牆裡時放人，安全射線把人留在牆外、速度背離牆面
const wallRelease = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  const wallUp = () => {
    const col = Math.ceil((a.x + a.w / 2 + 1) / C.CELL), row = Math.floor((a.y - 1) / C.CELL);   // 牆從持有者右緣外開始
    for (let c = col; c < col + 3; c++) for (let r = row - 9; r <= row; r++) g.world.place(c, r, 1);
    out.clearWall = () => { for (let c = col; c < col + 3; c++) for (let r = row - 9; r <= row; r++) g.world.destroyIdx(r * C.COLS + c); };
    return col * C.CELL;
  };
  out.bound = GK.bind(); const wallX = wallUp(); GK.step();
  out.pinnedInWall = b.overlapCells().length > 0;         // 被抓期間關碰撞，錨點可以在牆裡
  out.ghost = b.ghost;
  a.releaseGrab();
  out.release = { clear: b.overlapCells().length === 0, x: b.x, wallX, rightEdge: b.x + b.w / 2, vxAway: b.vx < 0, ...GK.clean() };
  GK.steps(40);
  out.after = { clear: b.overlapCells().length === 0, rightEdge: b.x + b.w / 2, sm: b.sm.state };
  // 同一個位置往上丟：一樣不會卡進牆
  out.clearWall(); out.boundThrow = GK.bind(); wallUp(); GK.step();   // 拆掉牆、同一個位置重抓再蓋牆
  a.throwFighter(); out.thrown = { clear: b.overlapCells().length === 0, launched: b.launched, ...GK.clean() };
  return out;
});
check(wallRelease.bound && wallRelease.pinnedInWall && wallRelease.ghost, '被抓期間關掉碰撞、釘在錨點（錨點在牆裡也照釘）', wallRelease);
check(wallRelease.release.clear && wallRelease.release.rightEdge <= wallRelease.release.wallX + 1e-6 && wallRelease.release.vxAway && GK_OK(wallRelease.release), '錨點在牆裡放人：沿射線退到牆外、速度背離牆面', wallRelease.release);
check(wallRelease.after.clear && wallRelease.after.rightEdge <= wallRelease.release.wallX + 1e-6, '放開後 40 步仍在牆外，沒卡進牆', wallRelease.after);
check(wallRelease.boundThrow && wallRelease.thrown.clear && wallRelease.thrown.launched && GK_OK(wallRelease.thrown), '牆邊投擲：被丟的人不在牆裡、雙方乾淨', wallRelease.thrown);

// 衝刺拖行：每步送 GRAB_DRAG_SCRAPE，衝刺結束自動投出
await fresh();
await page.evaluate(GRAB_KIT);
const drag = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, got = [];
  const off = g.bus.on('GRAB_DRAG_SCRAPE', e => got.push(e));
  const bound = GK.bind(null, 2400, 2440), problems0 = g.bus.problems.length, hp0 = b.hp;
  a.grabDrag = true; a.doDash(1); a.syncState();
  const dragState = a.sm.state; let steps = 0;
  while (a.grabTarget && steps < 120) { GK.step(); steps++; }
  off();
  const e = got[0] || {};
  return { bound, dragState, steps, events: got.length, sample: e, newProblems: g.bus.problems.slice(problems0),
    fieldsOk: e.sourceId === 0 && e.entityId === 1 && e.dt === C.DT && e.direction && e.direction.x === 1 && e.direction.y === 0 && Number.isFinite(e.position.x) && Number.isFinite(e.speed),
    thrown: b.hp < hp0 && ['LaunchFly', 'Hitstun', 'WallEmbedded'].includes(b.sm.state), ...GK.clean() };   // 投出去可能直接撞牆嵌住
});
check(drag.bound && drag.dragState === 'CarryDashDrag', '攜帶中 Shift：進入 CarryDashDrag', drag);
check(drag.events >= 5 && drag.fieldsOk && drag.newProblems.length === 0, '拖行每步送 GRAB_DRAG_SCRAPE，欄位符合合約', drag);
check(drag.thrown && GK_OK(drag), '拖行結束自動投出（扣血、擊飛或撞牆）、雙方引用乾淨', drag);

// ---------------- A5 嵌牆宿主（鐵律 4） ----------------
await fresh();
await page.evaluate(GRAB_KIT);
const embed = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  const embedB = () => {
    GB.place(2400, 3000);
    const col = Math.floor((b.x + 32) / C.CELL), row = Math.floor((b.y - 1) / C.CELL);
    for (let c = col; c < col + 2; c++) for (let r = row - 6; r <= row; r++) g.world.place(c, r, 1);
    Object.assign(b, { vx: 1020, vy: 0, onGround: false, launched: true, launchT: 0, hitstun: 0.5, state: 'launched' });
    for (let i = 0; i < 30 && b.state !== 'embedded'; i++) GK.step();
    return { embedded: b.sm.state === 'WallEmbedded', host: b.embedHost && b.embedHost.id, cell: b.wallCell, embedTime: b.embedTime };
  };
  const popOut = () => {
    let n = 0; while (b.sm.state === 'WallEmbedded' && n < 200) { GK.step(); n++; }
    const h = b.sm.history.filter(x => x.ok && x.from === 'WallEmbedded').at(-1);
    return { steps: n, to: h && h.to, sm: b.sm.state, hostRef: b.embedHost, stT: b.stT };
  };
  // 1 宿主格子被打掉 → 下一步離開
  out.destroyed = embedB(); GK.step(); out.destroyed.stillIn = b.sm.state === 'WallEmbedded';
  g.world.destroyIdx(b.wallCell); out.destroyed.pop = popOut();
  // 2 收到 BLOCK_INVALIDATED（Track B 的方塊失效）→ 下一步離開；別的方塊失效不受影響
  out.invalidated = embedB(); GK.step();
  g.bus.emit('BLOCK_INVALIDATED', { hostBlockId: 'cell:999999', revision: 1 }); GK.step();
  out.invalidated.otherBlockIgnored = b.sm.state === 'WallEmbedded';
  g.bus.emit('BLOCK_INVALIDATED', { hostBlockId: b.embedHost.id, revision: 1 });
  out.invalidated.wallStillSolid = !!g.world.mat[b.wallCell];
  out.invalidated.pop = popOut();
  // 3 什麼都沒發生：最多 wallEmbedMaxSec 就離開
  out.timeout = embedB(); const t0 = g.time; out.timeout.pop = popOut(); out.timeout.sec = Math.round((g.time - t0) * 1000) / 1000;
  out.timeout.max = TUNE.chargeAndGrab.wallEmbedMaxSec;
  // 4 拉牆：嵌牆中被抓 → 攜帶 1.5 秒、宿主引用在 WallEmbedded exit 清掉
  out.pull = embedB(); a.x = b.x - 40; a.y = b.y; a.facing = 1;
  a.setState('grabStart'); a.stT = 1; a.finishGrab();
  out.pull.after = { victim: b.sm.state, holder: a.sm.state, carry: Math.round((a.grabUntil - g.time) * 1000) / 1000, hostRef: b.embedHost };
  return out;
});
for (const k of ['destroyed', 'invalidated', 'timeout', 'pull']) check(embed[k].embedded && embed[k].host === `cell:${embed[k].cell}` && embed[k].embedTime === 0.75, `嵌牆記住宿主、上限 0.75 秒（${k}）`, embed[k]);
check(embed.destroyed.stillIn && embed.destroyed.pop.steps <= 1 && embed.destroyed.pop.to === 'AirFall' && embed.destroyed.pop.hostRef === null, '宿主格子被打掉：下一步彈出成 AirFall', embed.destroyed);
check(embed.invalidated.otherBlockIgnored && embed.invalidated.wallStillSolid && embed.invalidated.pop.steps <= 1 && embed.invalidated.pop.to === 'AirFall', '收到宿主的 BLOCK_INVALIDATED：牆還在也下一步彈出成 AirFall', embed.invalidated);
check(embed.timeout.pop.to === 'AirFall' && embed.timeout.sec >= embed.timeout.max - 2 / 120 && embed.timeout.sec <= embed.timeout.max + 2 / 120, '嵌牆時間到（0.75 秒）彈出成 AirFall', embed.timeout);
check(embed.pull.after.victim === 'Grabbed' && embed.pull.after.holder === 'CarryOpponent' && Math.abs(embed.pull.after.carry - 1.5) < 1e-6 && embed.pull.after.hostRef === null, '拉牆：嵌牆中被抓攜帶 1.5 秒、宿主引用清掉', embed.pull);

// ---------------- A6 中央拼拳仲裁：雙方同一步進出 ClashFreeze ----------------
await fresh();
await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager;
  window.CK = {
    frozen: f => f.sm.state === 'ClashFreeze',
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); },
    // 真的對碰：雙方滿戰勢、蓄力重擊互打，推進到進入凍結；回傳進場那一步雙方的狀態
    setup() {
      GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
      a.startMove('heavy', { charge: 0.9 }); b.startMove('heavy', { charge: 0.9 });
      const trace = [];
      for (let i = 0; i < 40 && !M.active; i++) { this.step(); trace.push([this.frozen(a), this.frozen(b)]); }
      return { started: !!M.active, enteredTogether: trace.every(([x, y]) => x === y), both: this.frozen(a) && this.frozen(b), id: M.active && M.active.id };
    },
    // 推進直到雙方都離開凍結；回傳有沒有出現單邊凍結的步、凍結持續多久
    until(maxSteps = 120) {
      let oneSided = 0, n = 0; const t0 = g.time;
      while ((this.frozen(a) || this.frozen(b)) && n < maxSteps) { this.step(); n++; if (this.frozen(a) !== this.frozen(b)) oneSided++; }
      return { oneSided, steps: n, sec: Math.round((g.time - t0) * 1000) / 1000, a: a.sm.state, b: b.sm.state, active: !!M.active, last: M.last };
    },
  };
});
const clash = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, out = {}, shocks = [];
  const off = g.bus.on('CLASH_SHOCKWAVE', e => shocks.push(e)); const problems0 = g.bus.problems.length;
  // 1 沒人輸入：時間到雙方同一步離開
  out.idle = { ...CK.setup() }; out.idle.run = CK.until(); out.idle.freeze = TUNE.clash.freezeDurationSec;
  // 2 雙方都按 K、力量一樣：平手 → 雙方 ClashRecoil＋CLASH_SHOCKWAVE（雙方總力）
  out.tie = { ...CK.setup() }; const n0 = shocks.length; GB.tap('KeyK', 'heavy'); M.record(b, 'heavy'); CK.step();
  out.tie.run = { a: a.sm.state, b: b.sm.state, active: !!M.active, last: M.last, shock: shocks.slice(n0) };
  // 3 只有 A 按 K：時間到 A 贏，B 被打
  out.kWin = { ...CK.setup() }; const hpB = b.hp; GB.tap('KeyK', 'heavy'); out.kWin.run = CK.until(); out.kWin.bHit = b.hp < hpB;
  // 4 A 按 Space：立刻往上脫離，B 同一步放開；B 先按的 K 揮空進 ClashRecoil
  out.launch = { ...CK.setup() }; M.record(b, 'heavy'); CK.step(); out.launch.stillFrozen = CK.frozen(a) && CK.frozen(b);
  GB.tap('Space', 'jump'); CK.step(); out.launch.run = { a: a.sm.state, vy: a.vy, b: b.sm.state, active: !!M.active, last: M.last };
  // 5 A 方向＋L：繞到 B 背後、轉身面向 B 的背；B 沒輸入就放回中立
  out.circle = { ...CK.setup() }; const side0 = Math.sign(b.x - a.x);
  g.input.setSource('KeyD', 'right', true, GB.ts); GB.tap('KeyL', 'block'); CK.step(); g.input.setSource('KeyD', 'right', false, GB.ts);
  out.circle.run = { a: a.sm.state, b: b.sm.state, behind: Math.sign(b.x - a.x) === -side0, facesB: a.facing === Math.sign(b.x - a.x), bBack: b.facing !== Math.sign(a.x - b.x), invuln: a.invuln > 0, active: !!M.active, last: M.last };
  // 6 一方被強制帶離（重新開局／測試指定）：另一方同一步放開
  out.forced = { ...CK.setup() }; b.setState('idle', 'force'); out.forced.run = { a: a.sm.state, b: b.sm.state, active: !!M.active };
  // 7 心跳：一方的狀態機被直接改掉（不跑 hook），下一步另一方也放開
  out.desync = { ...CK.setup() }; b.sm.reset('Idle'); b._st = 'idle'; CK.step(); out.desync.run = { a: a.sm.state, b: b.sm.state, active: !!M.active, log: M.log.at(-1) };
  // 8 沒有對應拼拳的 clashFreeze：下一步自己脫離
  GB.place(3000, 3400); a.setState('clashFreeze', 'force'); CK.step(); out.stray = { a: a.sm.state };
  off();
  out.problems = g.bus.problems.slice(problems0);
  return out;
});
for (const k of ['idle', 'tie', 'kWin', 'launch', 'circle', 'forced', 'desync']) check(clash[k].started && clash[k].enteredTogether && clash[k].both, `拼拳同步進場：雙方同一步進 ClashFreeze（${k}）`, clash[k]);
check(clash.idle.run.oneSided === 0 && !clash.idle.run.active && Math.abs(clash.idle.run.sec - clash.idle.freeze) <= 2 / 120 && clash.idle.run.a !== 'ClashFreeze' && clash.idle.run.b !== 'ClashFreeze', '沒人輸入：凍結 0.35 秒後雙方同一步離開', clash.idle);
const tieShock = clash.tie.run.shock[0] || {};
check(clash.tie.run.a === 'ClashRecoil' && clash.tie.run.b === 'ClashRecoil' && clash.tie.run.last.tie && !clash.tie.run.active, '雙方都按 K、力量相同：同一步雙方 ClashRecoil', clash.tie.run);
check(clash.tie.run.shock.length === 1 && tieShock.totalForce > 0 && Number.isFinite(tieShock.position.x) && clash.problems.length === 0, '平手送一次 CLASH_SHOCKWAVE（雙方總力），欄位符合合約', { shock: clash.tie.run.shock, problems: clash.problems });
check(clash.kWin.run.oneSided === 0 && clash.kWin.run.last.winner === 0 && clash.kWin.bHit, '只有一方按 K：時間到那方贏、對方被打，雙方同一步離開', clash.kWin);
check(clash.launch.stillFrozen && clash.launch.run.a !== 'ClashFreeze' && clash.launch.run.vy < -900 && clash.launch.run.b === 'ClashRecoil' && !clash.launch.run.active, 'Space 立刻往上脫離；對方同一步放開，先按的 K 揮空進 ClashRecoil', clash.launch);
check(clash.circle.run.a === 'Dodge' && clash.circle.run.behind && clash.circle.run.facesB && clash.circle.run.bBack && clash.circle.run.invuln && clash.circle.run.b !== 'ClashFreeze' && !clash.circle.run.active, '方向＋L：繞到對方背後、對方同一步放開', clash.circle);
check(clash.forced.run.a !== 'ClashFreeze' && clash.forced.run.b === 'Idle' && !clash.forced.run.active, '一方被強制帶離凍結：另一方同一步放開', clash.forced);
check(clash.desync.run.a !== 'ClashFreeze' && !clash.desync.run.active && clash.desync.run.log && clash.desync.run.log.reason === 'desync', '心跳：一方狀態不同步，下一步另一方也放開', clash.desync);
check(clash.stray.a !== 'ClashFreeze', '沒有對應拼拳的 ClashFreeze 下一步自己脫離', clash.stray);

check(pageErrors.length === 0, '整個過程頁面沒有錯誤', pageErrors.slice(0, 5));
await browser.close();
console.log(JSON.stringify({ passed: passed.length, names: passed, detail: { sm, live, edgeIn, stale, edgeOut, plain, weight, cleanup, carry, wallRelease, drag, embed, clash } }, null, 2));
