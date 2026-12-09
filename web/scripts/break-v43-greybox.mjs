// 斷界之拳 V4.3 Track A 灰盒測試：在真遊戲裡用假時鐘逐畫面推進，驗證狀態機、頓幀緩衝、抓投防卡死、嵌牆宿主、拼拳同步、取消窗口與 K 長短按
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

// OVERDRIVE IMPACT 起「蓄力衝擊波」預設關（trackA.overdriveImpact.shockwaveEnabled）；開關還在，舊的衝擊波／拼波／Rally 情境把它打開繼續驗
let legacyWave = false;
async function fresh() {
  await page.goto(target);
  await page.waitForFunction(() => Number.isFinite(window.BTL?.last));
  // 停掉畫面迴圈的模擬推進（畫面照畫），之後全部用假時鐘 g.advance 驅動
  await page.evaluate(() => {
    const g = BTL;
    window.GB = {
      // 重開練習場（地形重新生成、碎塊／召喚牆／拼拳狀態清空），不重新載入頁面
      arena() { g.start('practice'); g.mode = 'fight'; g.inputLock = false; g.dbg.ai = false; g.paused = true; },
      ts: performance.now(),
      frame(ms = 1000 / 120) { this.ts += ms; return g.advance(ms / 1000, this.ts); },
      run(ms, every = 1000 / 120) { for (let t = 0; t < ms - 1e-6; t += every) this.frame(every); },
      // OVERDRIVE IMPACT 起：出招會優先打前方 130 px 內的石頭，練習場地上原本散落的石頭會干擾跟石頭無關的情境 → 預設清掉（要石頭的情境放好人之後自己生）
      clearRocks() { for (const d of g.debris.items) d.on = false; g.debris.items.clear(); if (typeof RockCombat !== 'undefined') RockCombat.reset(); },
      place(ax, bx, o = {}) { const [a, b] = g.fighters; if (!o.keepRocks) this.clearRocks(); a.reset(ax, 1); b.reset(bx, -1); g.hitstopT = 0; g.slowT = 0; g.acc = 0; g.input.clear(); this.run(50); },
      tap(code, action) { g.input.setSource(code, action, true, this.ts); g.input.setSource(code, action, false, this.ts); },
    };
    GB.arena();
  });
  if (legacyWave) await page.evaluate(() => { OI_CONFIG.shockwaveEnabled = true; });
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
  const g = BTL, [a, b] = g.fighters, hit = (move, level = 0) => {
    GB.place(3000, 3040); b.facing = -1; a.facing = 1;
    a.startMove(move, { charge: level * C.CHARGE.CAP[a.tier], level }); let hs = 0;
    for (let i = 0; i < 80 && !hs; i++) { GB.frame(); if (g.hitstopT > 0) hs = g.hitstopT; }
    return Math.round(hs * 60 * 10) / 10;
  };
  return {
    F: { walk: C.F.WALK, run: C.F.RUN, dash: C.F.DASH, airDash: C.F.AIR_DASH, accel: C.F.ACCEL, squat: C.F.JUMP_SQUAT },
    HITSTUN: C.HITSTUN, buffer: { ms: g.input.bufferMs, aiSteps: C.BUFFER }, max: C.HITSTOP_MAX,
    frames: { jab: hit('jab'), heavy: hit('heavy'), heavyMid: hit('heavy', 0.5), heavyHigh: hit('heavy', 0.8), heavyFull: hit('heavy', 1) },
    event: g.bus.last.IMPACT_EVENT && g.bus.last.IMPACT_EVENT.hitstopFrames,
  };
});
check(weight.F.walk === 420 && weight.F.run === 896 && Math.round(weight.F.dash) === 1890 && Math.round(weight.F.airDash) === 1610 && Math.round(weight.F.accel) === 7840 && weight.F.squat === 0.05, '移動＝第一版 × 1.4、起跳預備 0.05 秒', weight.F);
check(weight.HITSTUN.BASE === 0.14 && weight.HITSTUN.PER_KB === 0.00034 && weight.HITSTUN.MAX === 1.5, '受擊硬直恢復第一版曲線', weight.HITSTUN);
check(weight.buffer.ms === 135 && weight.buffer.aiSteps === 16, '玩家緩衝 135 ms、AI 佇列換算 16 步', weight.buffer);
const fr = weight.frames, TUNE_OD_HS = 16;
const near = (v, t) => Math.abs(v - t) <= 0.5;
// 物理參數表改了頓幀（輕 3、重 5、蓄力隨進度 5→14、終結 20），斷言跟著參數表改；
// 手感精修：滿蓄（u ≥ 0.98）＝TRUE OVERDRIVE 命中 16 幀（製作人指令覆蓋舊表的 14）
check(fr.jab >= 3 && fr.jab < 5 && near(fr.heavy, 5) && near(fr.heavyMid, 9.5) && near(fr.heavyHigh, 12.2) && near(fr.heavyFull, TUNE_OD_HS) && Math.round(weight.max * 60) === 20, '頓幀（物理參數表＋手感精修）：普通拳 3 起、短按 K 5、蓄力 5→14（50% 9.5、80% 12.2）、滿蓄 TRUE OVERDRIVE 16、上限 20 留給終結', { ...fr, max: weight.max * 60 });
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
  const hit = (att, def, dmg = 10, o = {}) => Combat.applyHit(g, att, def, { dmg, kb: 600, dirX: -1, dirY: 0, hs: 0.05, grade: 1, tier: 0, melee: true, ...o });
  // 1 持有者被打：Carry exit 解綁
  out.holderHit = { bound: GK.bind() }; hit(b, a); Object.assign(out.holderHit, GK.clean()); GK.steps(30); out.holderHit.after = GK.clean();
  // 2 持有者被打到 KO（V4.4 C7：hp 歸零只會進臨界，KO 要靠臨界終結——這裡用臨界擊潰規則、臨界中吃滿蓄）
  g.matchMode = V44.MATCH_MODE.CRITICAL;
  out.holderKO = { bound: GK.bind() }; a.hp = 0; hit(b, a, 50, { chargeMove: true, level: 1 }); Object.assign(out.holderKO, GK.clean(), { ko: a.ko });
  GB.arena();   // KO 之後 3 秒會自動開下一局（重設角色）：重開練習場，後面的情境（含攜帶計時）不受影響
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
  return { normal: measure(null), guard: measure('block'), tune: { base: TUNE.grabAndEmbed.carryDurationSec, ext: TUNE.grabAndEmbed.carryExtendedDurationSec } };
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
    // 物理參數表：彈射鏈第一下一定先彈，嵌牆發生在鏈的後段 → 直接從「已經彈了 embedAfterBounces 次」開始
    Object.assign(b, { vx: 1020, vy: 0, onGround: false, launched: true, launchT: 0, hitstun: 0.5, state: 'launched', bounces: TUNE.trackA.ricochet.embedAfterBounces });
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
  out.timeout.max = TUNE.grabAndEmbed.wallEmbedMaxSec;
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
    //   每個情境先重開練習場：上一個情境的決勝終結會把 3000 附近的地形轟掉（破壞有亂數），不重開的話偶爾兩人會掉進坑裡碰不到
    setup() {
      GB.arena(); GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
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
// V4.4 D3（定稿 06）：拼拳拿掉剪刀石頭布，改比總動能——懸殊直接打穿；勢均力敵 0.35 秒微時停，按住 K 硬頂／Space、Shift、方向＋L 拉開；冷卻 4 秒
//   原本 C5 的 RPS 情境（POWER/SPEED/COUNTER、三回合交鋒窗、假動作改招）隨功能移除，換成下面同等範圍的物理拼拳情境
const clash = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, I = g.input, out = {}, shocks = [], fins = [], imps = [];
  const offs = [g.bus.on('CLASH_SHOCKWAVE', e => shocks.push(e)), g.bus.on('FINISHER_TRIGGER', e => fins.push(e)), g.bus.on('IMPACT_EVENT', e => imps.push(e))];
  const problems0 = g.bus.problems.length, P = TUNE.trackA.clash;
  const info = f => ({ ...M.renderInfo(f), sm: f.sm.state });
  const holdK = on => I.setSource('KeyK', 'heavy', on, GB.ts);
  // B 用 AI 控制器當「第二支手把」：關掉它自己的思考，只照測試按鍵（跟玩家同一套 held／pressed 介面）
  const B = g.ai[1], upd = B.update; B.update = () => {};
  const setup = () => { const r = CK.setup(); g.dbg.ai = true; return r; };   // 開練習場會把 dbg.ai 關掉，每次重開後再打開
  const finish = () => { const id = M.active && M.active.id; let n = 0; while (M.active && M.active.id === id && n < 200) { CK.step(); n++; } return n; };
  // 1 勢均力敵、沒人輸入：微時停 freezeSec 後雙方同一步彈開（ClashRecoil），沒有單邊凍結
  out.idle = { ...setup() }; out.idle.adv = [M.renderInfo(a).clashAdvantage, M.renderInfo(b).clashAdvantage];
  out.idle.run = CK.until(200); out.idle.cooldown = Math.round((M.cooldownUntil - g.time) * 1000) / 1000;
  // 2 雙方按住 K：中心引爆（CLASH_SHOCKWAVE＝雙方總動能）、雙方往外震退
  out.det = { ...setup() }; let n0 = shocks.length;
  holdK(true); B.hold.add('heavy'); CK.step(); out.det.tell = [M.renderInfo(a).clashTell, M.renderInfo(b).clashTell];
  finish(); holdK(false); B.hold.delete('heavy');
  out.det.end = { last: M.last, a: a.sm.state, b: b.sm.state, avx: Math.round(a.vx), bvx: Math.round(b.vx), shock: shocks.slice(n0) };
  // 3 A 按住 K、B 沒反應：打穿＝拼拳決勝終結 CLASH_DECISIVE（20 幀、穿透 ≥ finisherMinTier）
  out.dec = { ...setup() }; const fin0 = fins.length, imp0 = imps.length, hpB = b.hp;
  holdK(true); let hs = 0; { const id = M.active && M.active.id; for (let i = 0; i < 200 && M.active && M.active.id === id; i++) { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); hs = g.hitstopT; } } holdK(false);
  const fImp = imps.slice(imp0).find(e => e.sourceId === 0);
  out.dec.end = { last: M.last, a: a.sm.state, b: b.sm.state, fins: fins.slice(fin0), hitstopFrames: Math.round(hs * 60), bHit: b.hp < hpB, bSpeed: Math.round(Math.hypot(b.vx, b.vy)), impactHitstop: fImp && fImp.hitstopFrames, impactPen: fImp && fImp.penetration };
  // 4 A 按住 K、B 按 Space 拉開：B 高跳脫身、A 撲空往前踉蹌
  out.pull = { ...setup() }; holdK(true); CK.step(); B.press('jump'); CK.step();
  out.pull.mid = { a: info(a), b: info(b), pull: M.side(b) && M.side(b).pull };
  finish(); holdK(false);
  out.pull.end = { last: M.last, a: a.sm.state, b: b.sm.state, avx: Math.round(a.vx * a.facing), bvy: Math.round(b.vy) };
  // 5 真按鍵 Shift（A）：拉開＝衝刺脫身；B 沒反應＝彈開
  out.dash = { ...setup() }; GB.tap('ShiftLeft', 'dash'); CK.step(); out.dash.pull = M.side(a) && M.side(a).pull;
  finish(); out.dash.end = { last: M.last, a: a.sm.state, b: b.sm.state };
  // 6 冷卻：剛結算完 cooldownSec 內再對碰，不進微時停（照一般對碰）
  GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
  a.startMove('heavy', { charge: 0.9 }); b.startMove('heavy', { charge: 0.9 });
  let froze = false; for (let i = 0; i < 40; i++) { CK.step(); if (M.active) froze = true; }
  out.cool = { ready: M.ready(), froze, left: Math.round((M.cooldownUntil - g.time) * 100) / 100 };
  // 7 懸殊（滿蓄力 vs 不蓄力，動能比 ≥ evenRatio）：不凍結，強的直接打穿（不是終結）
  GB.arena(); g.dbg.ai = true; GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
  a.startMove('heavy', { charge: TUNE.trackA.charge.maxChargeTimeSec * 0.95, level: 0.95 }); b.startMove('heavy', { charge: 0.9, level: 0 });   // 0.95＝沒到 TRUE OVERDRIVE（0.98 會被絕對優先直接打穿），測一般懸殊打穿
  const fin1 = fins.length; let frozeL = false, hpB2 = b.hp;
  for (let i = 0; i < 40 && !(M.last && M.last.kind === 'PUNCH_THROUGH'); i++) { CK.step(); if (M.active) frozeL = true; }
  out.lop = { last: M.last && { kind: M.last.kind, ratio: M.last.ratio, winner: M.last.winner, finisher: M.last.finisher, tier: M.last.tier }, frozeL, bHit: b.hp < hpB2, fins: fins.length - fin1, a: a.sm.state, b: b.sm.state };
  // 8 一方被強制帶離：另一方同一步放開
  out.forced = { ...setup() }; b.setState('idle', 'force'); out.forced.run = { a: a.sm.state, b: b.sm.state, active: !!M.active };
  // 9 心跳：一方的狀態機被直接改掉（不跑 hook），下一步另一方也放開
  out.desync = { ...setup() }; b.sm.reset('Idle'); b._st = 'idle'; CK.step(); out.desync.run = { a: a.sm.state, b: b.sm.state, active: !!M.active, log: M.log.at(-1) };
  // 10 沒有對應拼拳的 clashFreeze：下一步自己脫離
  GB.place(3000, 3400); a.setState('clashFreeze', 'force'); CK.step(); out.stray = { a: a.sm.state };
  B.update = upd; g.dbg.ai = false; B.hold.clear();
  offs.forEach(off => off());
  out.problems = g.bus.problems.slice(problems0);
  out.tune = { P, finisherMax: TUNE.impact.hitstopFrames.finisherMax };
  return out;
});
for (const k of ['idle', 'det', 'dec', 'pull', 'dash', 'forced', 'desync']) check(clash[k].started && clash[k].enteredTogether && clash[k].both, `拼拳同步進場：勢均力敵雙方同一步進 ClashFreeze（${k}）`, clash[k]);
const CT = clash.tune, CI = clash.idle;
check(CI.adv.every(v => Math.abs(v) < 1) && CI.run.oneSided === 0 && !CI.run.active && CI.run.a === 'ClashRecoil' && CI.run.b === 'ClashRecoil' && CI.run.last.kind === 'BOUNCE' && Math.abs(CI.run.last.t - CT.P.freezeSec) <= 1.5 / 120 && Math.abs(CI.cooldown - CT.P.cooldownSec) <= 0.05,
  '勢均力敵沒人輸入：微時停 0.35 秒後雙方同一步彈開、沒有單邊凍結，進 4 秒冷卻', CI);
const CD = clash.det, shock = CD.end.shock[0] || {};
check(CD.tell.join() === 'POWER,POWER' && CD.end.last.kind === 'DETONATE' && CD.end.shock.length === 1 && Math.abs(shock.totalForce - (CD.end.last.energies[0] + CD.end.last.energies[1])) < 1e-6 && CD.end.avx < 0 && CD.end.bvx > 0 && CD.end.a === 'ClashRecoil' && CD.end.b === 'ClashRecoil' && clash.problems.length === 0,
  '雙方按住 K：中心引爆，CLASH_SHOCKWAVE 帶雙方總動能，雙方往外震退', CD);
const CE = clash.dec.end, FE = CE.fins[0] || {};
check(CE.last.kind === 'DECISIVE' && CE.last.winner === 0 && CE.last.finisher && CE.bHit && CE.bSpeed > 1500 && CE.a !== 'ClashFreeze' && CE.b !== 'ClashFreeze',
  'A 按住 K、B 沒反應：打穿＝決勝終結，B 被轟飛', CE);
check(CE.fins.length === 1 && FE.kind === 'CLASH_DECISIVE' && FE.sourceId === 0 && FE.targetId === 1 && FE.hitstopFrames === CT.finisherMax && CE.hitstopFrames === CT.finisherMax && CE.impactHitstop === CT.finisherMax && CE.impactPen >= CT.P.finisherMinTier && clash.problems.length === 0,
  '決勝送一次 FINISHER_TRIGGER；實際頓幀 20 幀、IMPACT_EVENT 一樣 20 幀、穿透 ≥ Tier 4', CE);
const CP = clash.pull;
check(CP.mid.a.clashTell === 'POWER' && CP.mid.b.clashTell === 'SPEED' && CP.mid.pull && CP.mid.pull.kind === 'jump' && CP.mid.b.sm === 'ClashFreeze' && CP.end.last.kind === 'PULL_AWAY' && CP.end.bvy <= CT.P.pullJumpVy + 60 && CP.end.a === 'ClashRecoil' && CP.end.avx > 0,
  'A 硬頂、B 按 Space 拉開：B 等微時停結束才高跳脫身，A 撲空往前踉蹌', CP);
check(clash.dash.pull && clash.dash.pull.kind === 'dash' && clash.dash.end.last.kind === 'PULL_AWAY' && clash.dash.end.a === 'DashOmni' && clash.dash.end.b === 'ClashRecoil',
  '真按鍵 Shift：拉開＝衝刺脫身；沒反應的一方彈開', clash.dash);
check(!clash.cool.froze && !clash.cool.ready && clash.cool.left > 0, '冷卻 4 秒內再對碰：不進微時停', clash.cool);
const LP = clash.lop;
check(LP.last && LP.last.kind === 'PUNCH_THROUGH' && LP.last.ratio >= CT.P.evenRatio && LP.last.winner === 0 && !LP.last.finisher && LP.last.tier >= CT.P.punchThroughMinTier && !LP.frozeL && LP.bHit && LP.fins === 0,
  '懸殊（動能比 ≥ 1.35）：不凍結，強的直接打穿（對手不在臨界＝不是終結）', LP);
check(clash.forced.run.a !== 'ClashFreeze' && clash.forced.run.b === 'Idle' && !clash.forced.run.active, '一方被強制帶離凍結：另一方同一步放開', clash.forced);
check(clash.desync.run.a !== 'ClashFreeze' && !clash.desync.run.active && clash.desync.run.log && clash.desync.run.log.reason === 'desync', '心跳：一方狀態不同步，下一步另一方也放開', clash.desync);
check(clash.stray.a !== 'ClashFreeze', '沒有對應拼拳的 ClashFreeze 下一步自己脫離', clash.stray);

// ---------------- A7 取消窗口、K 長短按、ChargeBroken、俯衝重砸、戰勢、Q ----------------
await fresh();
await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters;
  window.MV = {
    // GB.place 會 input.clear()（模擬失焦，塞一個 abort 進緩衝）；等緩衝過期再開始，免得第一次蓄力被它打斷
    place(ax, bx) { GB.place(ax, bx); GB.run(g.input.bufferMs + 10); },
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); },
    steps(n) { for (let i = 0; i < n; i++) this.step(); },
    // A 出招打中 B（B 站著不動），推進到命中那一步；回傳命中時的招式
    hitWith(id, o = {}) {
      MV.place(3000, 3040); a.facing = 1; b.facing = -1; b.invuln = 0;
      a.startMove(id, o);
      for (let i = 0; i < 60 && a.move && !a.move.hitAny; i++) this.step();
      return a.move && a.move.hitAny ? a.move : null;
    },
    // A 出招打空（B 很遠），推進到判定結束
    whiff(id) {
      MV.place(3000, 3600); a.facing = 1;
      a.startMove(id);
      const m = a.move; while (a.move === m && m.t < m.d.st + m.d.ac) this.step();
      return a.move === m ? m : null;
    },
    held(code, action, on) { g.input.setSource(code, action, on, GB.ts); },
  };
});
const cancel = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  const after = (setup, press) => { const m = setup(); const before = { id: m && m.id, phase: m && Cancel.phase(m) }; press(); MV.step(); return { ...before, state: a.state, sm: a.sm.state, move: a.move && a.move.id, same: a.move === m }; };
  // J 命中 → K／Jump／Dash／Dodge／Grab 都能取消；單按 L 不行
  out.jK = after(() => MV.hitWith('jab'), () => GB.tap('KeyK', 'heavy'));
  out.jJump = after(() => MV.hitWith('jab'), () => GB.tap('Space', 'jump'));
  out.jDash = after(() => MV.hitWith('jab'), () => GB.tap('ShiftLeft', 'dash'));
  out.jDodge = after(() => MV.hitWith('jab'), () => { MV.held('KeyA', 'left', true); GB.tap('KeyL', 'block'); });
  MV.held('KeyA', 'left', false);
  out.jGrab = after(() => MV.hitWith('jab'), () => GB.tap('KeyE', 'object'));
  out.jBlock = after(() => MV.hitWith('jab'), () => GB.tap('KeyL', 'block'));
  // K 命中 → 只有 Dash／Jump（J、E 都不行）
  out.kJ = after(() => MV.hitWith('heavy'), () => GB.tap('KeyJ', 'light'));
  out.kGrab = after(() => MV.hitWith('heavy'), () => GB.tap('KeyE', 'object'));
  out.kDash = after(() => MV.hitWith('heavy'), () => GB.tap('ShiftLeft', 'dash'));
  out.kJump = after(() => MV.hitWith('heavy'), () => GB.tap('Space', 'jump'));
  // K 揮空：收招中按 Dash 不會提前取消，整段收招跑完
  { const m = MV.whiff('heavy'); GB.tap('ShiftLeft', 'dash'); MV.step(); out.kWhiff = { phase: Cancel.phase(m), same: a.move === m, state: a.state }; }
  // J 揮空：收招前段可以接 J 連段，Dash 不行
  { const m = MV.whiff('jab'); MV.step(); out.jWhiffPhase = Cancel.phase(m); GB.tap('ShiftLeft', 'dash'); MV.step(); out.jWhiffDash = { same: a.move === m, state: a.state };
    GB.tap('KeyJ', 'light'); MV.step(); out.jWhiffChain = { move: a.move && a.move.id, kind: a.move && Cancel.kind(a.move), same: a.move === m }; }
  return out;
});
const cancelled = r => !r.same && r.state !== 'attack';
check(cancel.jK.phase === 'CancelWindow' && cancel.jK.sm === 'ChargeHold', 'J 命中：取消窗口內按 K 進蓄力', cancel.jK);
check(cancelled(cancel.jJump) && cancelled(cancel.jDash) && cancel.jDash.sm === 'DashOmni' && cancel.jDodge.sm === 'Dodge' && cancel.jGrab.sm === 'GrabStartup', 'J 命中：Jump／Dash／方向＋L 閃避／E 抓都能取消', { jJump: cancel.jJump, jDash: cancel.jDash, jDodge: cancel.jDodge, jGrab: cancel.jGrab });
check(cancel.jBlock.same && cancel.jBlock.state === 'attack', 'J 命中：單按 L（格擋）不是取消選項', cancel.jBlock);
check(cancel.kJ.same && cancel.kGrab.same && cancel.kJ.phase === 'CancelWindow', 'K 命中：J、E 不能取消', { kJ: cancel.kJ, kGrab: cancel.kGrab });
check(cancel.kDash.sm === 'DashOmni' && cancelled(cancel.kJump), 'K 命中：Dash、Jump 可以取消', { kDash: cancel.kDash, kJump: cancel.kJump });
check(cancel.kWhiff.same && cancel.kWhiff.phase === 'Recovery' && cancel.kWhiff.state === 'attack', 'K 揮空：收招中按 Dash 不能提前取消', cancel.kWhiff);
check(cancel.jWhiffPhase === 'CancelWindow' && cancel.jWhiffDash.same && cancel.jWhiffChain.kind === 'J' && !!cancel.jWhiffChain.move && !cancel.jWhiffChain.same, 'J 揮空：收招前段只能接 J 連段，Dash 不行', cancel);

// ThrowRelease：投出對手後只收 K 或 Dash，時間到回中立
await page.evaluate(GRAB_KIT);
const throwRel = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, out = {};
  const thrown = () => { GK.bind(); a.throwFighter(); return { state: a.state, sm: a.sm.state }; };
  out.enter = thrown(); GB.tap('KeyJ', 'light'); MV.step(); out.j = { state: a.state, move: a.move && a.move.id };
  thrown(); GB.tap('KeyK', 'heavy'); MV.step(); out.k = { sm: a.sm.state };
  thrown(); GB.tap('ShiftLeft', 'dash'); MV.step(); out.dash = { sm: a.sm.state };
  thrown(); const t0 = g.time; while (a.state === 'throw' && g.time - t0 < 1) MV.step(); out.recover = { sec: Math.round((g.time - t0) * 1000) / 1000, sm: a.sm.state, max: TUNE.trackA.cancel.throwRecoverySec };
  return out;
});
check(throwRel.enter.sm === 'ThrowRelease' && throwRel.j.state === 'throw' && !throwRel.j.move, '投出對手 → ThrowRelease；按 J 不能取消', throwRel);
check(throwRel.k.sm === 'ChargeHold' && throwRel.dash.sm === 'DashOmni', 'ThrowRelease：K、Dash 可以取消', throwRel);
check(Math.abs(throwRel.recover.sec - throwRel.recover.max) <= 2 / 120 && throwRel.recover.sm !== 'ThrowRelease', 'ThrowRelease 時間到回中立', throwRel.recover);

// K 短按＝普通重擊（不送 CHARGE_TICK）；長按＝每步 CHARGE_TICK，放開帶蓄力出招
const charge = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, ticks = [], out = {};
  const off = g.bus.on('CHARGE_TICK', e => ticks.push({ ...e, step: g.step }));
  MV.place(3000, 3600); a.power = 40;
  MV.held('KeyK', 'heavy', true); MV.steps(10); MV.held('KeyK', 'heavy', false); MV.step();
  out.tap = { move: a.move && a.move.id, charge: a.move && a.move.charge, ticks: ticks.length };
  MV.place(3000, 3600); a.power = 40; ticks.length = 0;
  const p0 = g.bus.problems.length;
  MV.held('KeyK', 'heavy', true); MV.steps(60); out.holdSm = a.sm.state; const lvl = a.charge, lastHeld = g.step, heldSec = a.chargeTime, cap = C.CHARGE.CAP[a.tier];
  MV.held('KeyK', 'heavy', false); MV.step();
  out.hold = { move: a.move && a.move.id, charge: a.move && a.move.charge, lvl, expect: cap * Weight.chargeLevel(heldSec), oneStep: cap * C.DT / TUNE.trackA.charge.maxChargeTimeSec, ticks: ticks.length, tapSteps: Math.ceil(TUNE.chargeAndShockwave.chargeHoldThresholdSec * 120),
    everyStep: ticks.every((e, i) => i === 0 || e.step === ticks[i - 1].step + 1), lastOnRelease: ticks.at(-1) && ticks.at(-1).step === lastHeld + 1, lastTick: ticks.at(-1) && ticks.at(-1).step, lastHeld,
    rising: ticks.every((e, i) => i === 0 || e.chargeLevel >= ticks[i - 1].chargeLevel), momentum: ticks.at(-1) && ticks.at(-1).battleMomentum, problems: g.bus.problems.slice(p0) };
  off();
  return out;
});
check(charge.tap.move === 'heavy' && charge.tap.charge === 0 && charge.tap.ticks === 0, 'K 短按（< 0.15 秒）＝普通重擊、蓄力 0、不送 CHARGE_TICK', charge.tap);
check(charge.holdSm === 'ChargeHold' && charge.hold.move === 'heavy' && charge.hold.charge > 0 && Math.abs(charge.hold.charge - charge.hold.expect) <= charge.hold.oneStep + 1e-9 && charge.hold.everyStep && charge.hold.lastOnRelease && charge.hold.ticks >= 60 - charge.hold.tapSteps - 3 && charge.hold.ticks <= 60 - charge.hold.tapSteps + 1 && charge.hold.rising, 'K 長按：ChargeHold 每步送 CHARGE_TICK（不漏步、蓄力只增不減，放開那一步送最後一次），放開帶蓄力出招（蓄力＝上限 × 按住秒數／maxChargeTimeSec 2.0，手感精修）', charge.hold);
check(Math.abs(charge.hold.momentum - 0.4) < 0.005 && charge.hold.problems.length === 0, 'CHARGE_TICK.battleMomentum＝出手者戰勢 ÷ 100，欄位符合合約', charge.hold);

// 蓄力中被打 → ChargeBroken＋CHARGE_BROKEN（沒有霸體）；被抓 → Grabbed＋CHARGE_BROKEN
const broken = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, got = [], out = {};
  const off = g.bus.on('CHARGE_BROKEN', e => got.push(e));
  MV.place(3000, 3040); a.facing = 1; b.facing = -1; a.invuln = 0;
  MV.held('KeyK', 'heavy', true); MV.steps(30); out.charging = a.sm.state;
  Combat.applyHit(g, b, a, { dmg: 20, kb: 200, dirX: 1, dirY: 0, hs: 0.04, grade: 0, tier: 0, melee: true });
  out.hit = { sm: a.sm.state, state: a.state, events: got.length, sourceId: got[0] && got[0].sourceId };
  MV.held('KeyK', 'heavy', false);
  while (a.state === 'hitstun') MV.step();
  out.after = { sm: a.sm.state, flag: a.chargeBroken };
  MV.place(3000, 3040); a.facing = 1; got.length = 0;
  a.enterChargeHeavy(); out.aCharging = a.sm.state;
  b.setState('grabStart'); b.stT = 1; b.facing = -1; b.finishGrab();
  out.grabbed = { sm: a.sm.state, events: got.length, sourceId: got[0] && got[0].sourceId };
  off();
  return out;
});
check(broken.charging === 'ChargeHold' && broken.hit.sm === 'ChargeBroken' && broken.hit.state === 'hitstun' && broken.hit.events === 1 && broken.hit.sourceId === 0, '蓄力中被打：ChargeBroken＋一次 CHARGE_BROKEN', broken);
check(broken.after.sm !== 'ChargeBroken' && broken.after.flag === false, 'ChargeBroken 結束後旗標清掉、回到一般狀態', broken.after);
check(broken.aCharging === 'ChargeHold' && broken.grabbed.sm === 'Grabbed' && broken.grabbed.events === 1 && broken.grabbed.sourceId === 0, '蓄力中被抓：Grabbed＋一次 CHARGE_BROKEN', broken.grabbed);

// 俯衝重砸：從越高的地方摔下來，擊退越大；IMPACT_EVENT 帶出手者戰勢
const dive = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, D = TUNE.trackA.dive;
  const smash = fall => {
    MV.place(3000, 3010); a.facing = 1; b.facing = -1; a.power = b.power = 30;
    a.onGround = false; a.y = b.y - 30; a.vx = a.vy = 0; a.airTop = a.y - fall;
    a.startMove('stomp'); let ev = null; const off = g.bus.on('IMPACT_EVENT', e => { if (e.entityId === 1 && !ev) ev = { ...e, atkPower: a.power }; });
    for (let i = 0; i < 40 && !ev; i++) MV.step();
    off(); return ev && { force: ev.baseForce, momentum: ev.battleMomentum, atkPower: ev.atkPower };
  };
  return { flat: smash(0), half: smash(D.refFallPx / 2), full: smash(D.refFallPx), over: smash(D.refFallPx * 2), maxBonus: D.maxBonus };
});
const ratio = (x, y) => x && y ? x.force / y.force : NaN;
check(dive.flat && dive.half && dive.full && ratio(dive.half, dive.flat) > 1.2 && ratio(dive.full, dive.half) > 1.15, '俯衝重砸：墜落越高擊退越大', dive);
check(Math.abs(ratio(dive.over, dive.full) - 1) < 0.02 && ratio(dive.full, dive.flat) < 1 + dive.maxBonus + 0.1, '俯衝重砸：加成到 refFallPx 封頂（最多 1＋maxBonus 倍）', dive);
check(Math.abs(dive.flat.momentum - dive.flat.atkPower / 100) < 1e-9 && dive.flat.momentum > 0.3, 'IMPACT_EVENT.battleMomentum＝出手者送出當下的戰勢 ÷ 100（已含這一下的增加）', dive.flat);

// Q：只送 SUMMON_REQUEST，不改主狀態；被打時不送（留在緩衝）
const summon = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, got = [], out = {};
  const off = g.bus.on('SUMMON_REQUEST', e => got.push(e));
  const press = (code, action, hold) => { MV.place(3000, 3600); got.length = 0; if (hold) MV.held(...hold, true); MV.step(); const before = a.sm.state; GB.tap(code, action); MV.step(); if (hold) MV.held(hold[0], hold[1], false); return { before, after: a.sm.state, kind: got[0] && got[0].kind, n: got.length, requestId: got[0] && got[0].requestId }; };
  out.wall = press('KeyQ', 'summon');
  out.low = press('KeyQ', 'summon', ['KeyS', 'down']);
  out.air = press('KeyQ', 'summon', ['KeyW', 'up']);
  MV.place(3000, 3600); got.length = 0; a.doDash(1); out.dashBefore = a.sm.state; GB.tap('KeyQ', 'summon'); MV.step(); out.dash = { sm: a.sm.state, n: got.length };
  MV.place(3000, 3600); got.length = 0; a.hitstun = 0.5; a.setState('hitstun', 'external'); GB.tap('KeyQ', 'summon'); MV.step(); out.stunned = { sm: a.sm.state, n: got.length };
  off(); out.problems = g.bus.problems.length;
  return out;
});
check(summon.wall.kind === 'WALL' && summon.low.kind === 'PLATFORM_LOW' && summon.air.kind === 'PLATFORM_AIR' && summon.wall.n === 1 && /^A-summon-/.test(summon.wall.requestId), 'Q／S+Q／W+Q 送 SUMMON_REQUEST（WALL／PLATFORM_LOW／PLATFORM_AIR）', summon);
check(summon.wall.before === summon.wall.after && summon.dashBefore === 'DashOmni' && summon.dash.sm === 'DashOmni' && summon.dash.n === 1, 'Q 不打斷目前動作（待機、衝刺中都一樣）', summon);
check(summon.stunned.sm === 'Hitstun' && summon.stunned.n === 0, '受擊硬直中按 Q 不送', summon.stunned);

// ===================== V4.4 C0：合約與場景橋接在真遊戲裡接好 =====================
await fresh();
const v44 = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, br = g.worldBridge, out = {};
  out.contract = typeof V44 !== 'undefined' && V44.VERSION;
  out.tuning = g.tune.version;
  out.bridgeOk = V44.validateBridge(br).length === 0 && br instanceof GridWorldBridge;
  // 腳下就是地面：checkPlatformGround 拿到的表面跟角色站的高度一樣
  GB.place(3000, 3600); for (let i = 0; i < 30; i++) GB.frame();   // 站穩
  out.onGround = a.onGround;
  const gr = br.checkPlatformGround({ x: a.x - a.w / 2, y: a.y - a.h, w: a.w, h: a.h });
  out.ground = gr && { y: gr.y, feet: a.y, alive: br.isBlockAlive(gr.hostBlockId) };
  // 安全射線：往地底下拉會停在地面上、blocked
  const ray = br.raycastSafeRelease({ x: a.x, y: a.y }, { x: a.x, y: a.y + 200 }, { w: a.w, h: a.h });
  out.ray = { y: ray.y, feet: a.y, blocked: ray.blocked };
  // 空中撞空氣：CLEAR
  out.air = br.resolveWallCollision({ x: a.x, y: a.y - 400, w: 20, h: 20 }, 1500, { x: 1, y: 0 }).kind;
  // 換橋接：缺方法不換，齊全才換
  const missing = g.setWorldBridge({ isBlockAlive() { return true; } });
  out.rejected = missing.length === 6 && g.worldBridge === br;
  const fake = Object.fromEntries(V44.WORLD_BRIDGE_METHODS.map(k => [k, br[k].bind(br)]));
  out.swapped = g.setWorldBridge(fake).length === 0 && g.worldBridge === fake;
  g.setWorldBridge(br);
  // 製作人實測後用回原本角色：角色插槽預設空（畫骨架角色），網址 ?art=1 才接 Track B 作畫；特效插槽還沒接＝空
  out.slots = V44.characterRenderer === null && V44.vfxRenderer === null;
  out.problems = g.bus.problems.length;
  return out;
});
check(v44.contract === 'V4.4-UNIFIED-MASTER' && v44.tuning === 'V4.4-UNIFIED-MASTER', 'V4.4：合約與主調校檔都載入了', v44);
check(v44.bridgeOk && v44.ground && Math.abs(v44.ground.y - v44.ground.feet) < 1 && v44.ground.alive, 'V4.4：預設場景橋接接上格子世界（腳下地面、宿主方塊活著）', v44.ground);
check(v44.ray.blocked && v44.ray.y <= v44.ray.feet + 1 && v44.air === 'CLEAR', 'V4.4：安全射線不會把人放進地裡、空中撞擊回 CLEAR', { ray: v44.ray, air: v44.air });
check(v44.rejected && v44.swapped && v44.slots && v44.problems === 0, 'V4.4：setWorldBridge 缺方法不換、齊全才換；角色插槽預設空（原本的角色，?art=1 才接新作畫）、特效插槽空的', v44);

// ===================== V4.4 C1：立體機動 =====================
await fresh();
const mob = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, I = g.input, F = C.F, P = TUNE.trackA.mobility, out = {};
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  const steps = n => { for (let i = 0; i < n; i++) GB.frame(); };
  const N = msec => Math.round(msec * 120 / 1000);
  const place = () => { GB.place(3000, 3900); steps(20); return a.y; };
  // 放到空中（腳底離地 up px、靜止、空中跳次數清零）
  const air = up => { const y0 = place(); a.y = y0 - up; a.vx = 0; a.vy = 0; a.onGround = false; a.airJumps = 0; a.setState('air'); return y0; };

  // 1 土狼時間 100 ms（手感精修 O3，原 80）：離地 80 ms 按跳還跳得起來（起跳預備中不會過期）；120 ms 才按就不行
  // 按住 Space（點一下會被可變跳高截短，這裡只看有沒有跳）
  const coyote = after => { air(260); steps(N(after)); hold('Space', 'jump', true); steps(N(120)); const r = { vy: Math.round(a.vy), sm: a.sm.state }; hold('Space', 'jump', false); return r; };
  out.coyote = { ok: coyote(80), late: coyote(120), sec: C.CONTROL.COYOTE };

  // 2 跳躍緩衝 120 ms（O3，原 100）：落地前 95 ms 按＝落地就跳；130 ms 前按＝過期（一般指令的 135 ms 還沒過，證明跳是獨立的 120 ms）
  air(150); let land = 0; while (!a.onGround && land < 200) { GB.frame(); land++; }
  const buffered = early => { air(150); steps(land - N(early)); hold('Space', 'jump', true); steps(N(early) + N(120)); const r = { vy: Math.round(a.vy), y: Math.round(a.y), onGround: a.onGround }; hold('Space', 'jump', false); return r; };
  out.jumpBuffer = { land, ok: buffered(95), late: buffered(130), ms: I.jumpBufferMs, general: I.bufferMs };

  // 3 可變跳高：按住＝跳滿；點一下＝上升第一步就截斷
  const apex = holdMs => {
    const y0 = place(); hold('Space', 'jump', true); let top = y0, t = 0;
    for (let i = 0; i < 160; i++) { GB.frame(); t += 1000 / 120; if (holdMs !== null && t >= holdMs) { hold('Space', 'jump', false); holdMs = null; } top = Math.min(top, a.y); if (i > 20 && a.onGround) break; }
    hold('Space', 'jump', false); return Math.round(y0 - top);
  };
  out.jumpH = { full: apex(10000), tap: apex(1), mid: apex(150), theory: Math.round(F.JUMP * F.JUMP / (2 * C.GRAVITY)), cut: P.jumpCutScale };

  // 4 空中水平：反向煞車 airBrake、同向加速 airAccel、沒按 airDrag
  // O3 頂點微滯空（|vy| < apexVyThreshold）會把空中加速 × 1.2：一般量法在下墜中量（vy 400），頂點另外量
  const rate = (vx0, code, action, n, vy = 400) => { air(400); a.vx = vx0; a.vy = vy; if (code) hold(code, action, true); steps(n); const v = a.vx; if (code) hold(code, action, false); return Math.round(Math.abs(v - vx0) / (n / 120)); };
  out.air = { brake: rate(F.WALK, 'KeyA', 'left', 3), accel: rate(0, 'KeyD', 'right', 3), drag: rate(F.WALK, null, null, 12), apexAccel: rate(0, 'KeyD', 'right', 3, 0), apexMul: TUNE.trackA.jump.apexAirAccelMul, P: { brake: P.airBrake, accel: P.airAccel, drag: P.airDrag } };

  // 5 DashOmni 八方向
  const dash = (keys, up) => {
    if (up) air(up); else place();
    a.airDash = 1; for (const [c, act] of keys) hold(c, act, true); GB.frame();
    GB.tap('ShiftLeft', 'dash'); GB.frame();
    const r = { sm: a.sm.state, vx: Math.round(a.vx), vy: Math.round(a.vy), onGround: a.onGround, air: a.dashAir };
    for (const [c, act] of keys) hold(c, act, false);
    return r;
  };
  out.dash = {
    airUR: dash([['KeyW', 'up'], ['KeyD', 'right']], 300), groundUp: dash([['KeyW', 'up']]), groundDown: dash([['KeyS', 'down']]),
    airDown: dash([['KeyS', 'down']], 300), speed: { ground: Math.round(F.DASH), air: Math.round(F.AIR_DASH) },
  };
  // 空中衝刺結束照第一版：vx × 0.6、vy × 0.35
  air(500); a.airDash = 1; hold('KeyW', 'up', true); GB.tap('ShiftLeft', 'dash'); GB.frame(); hold('KeyW', 'up', false);
  let before = null; for (let i = 0; i < 60 && a.state === 'dash'; i++) { before = { vx: a.vx, vy: a.vy }; GB.frame(); }
  out.dashEnd = { before: before && { vx: Math.round(before.vx), vy: Math.round(before.vy) }, after: { vx: Math.round(a.vx), vy: Math.round(a.vy) }, sm: a.sm.state, grav: C.GRAVITY / 120 };

  // 6 衝刺取消：跳（帶著衝刺速度起跳）、反向衝刺（一次）、攻擊
  place(); GB.tap('ShiftLeft', 'dash'); steps(N(50)); GB.tap('Space', 'jump'); steps(N(80));
  out.dashJump = { sm: a.sm.state, vx: Math.round(a.vx), vy: Math.round(a.vy), run: Math.round(F.RUN) };
  place(); GB.tap('ShiftLeft', 'dash'); steps(N(50));
  hold('KeyA', 'left', true); GB.tap('ShiftLeft', 'dash'); GB.frame(); hold('KeyA', 'left', false);
  const rev1 = { sm: a.sm.state, vx: Math.round(a.vx), reversed: a.dashReversed };
  steps(N(50)); hold('KeyD', 'right', true); GB.tap('ShiftLeft', 'dash'); GB.frame(); hold('KeyD', 'right', false);
  out.dashReverse = { rev1, rev2: { vx: Math.round(a.vx), reversed: a.dashReversed } };
  place(); GB.tap('ShiftLeft', 'dash'); steps(N(50)); GB.tap('KeyJ', 'light'); GB.frame();
  out.dashAttack = { sm: a.sm.state, state: a.state };

  // 7 著地零硬直：空中招碰地當步回待機
  air(24); a.startMove('air'); let landed = null;
  for (let i = 0; i < 60; i++) { GB.frame(); if (a.onGround) { landed = { state: a.state, move: a.move && a.move.id, sm: a.sm.state }; break; } }
  out.landing = landed;

  // 8 滑牆＋蹬牆跳：用 Q 召喚的實心牆
  GB.place(3300, 3900); steps(20); a.facing = 1; g.summonNext[0] = 0; g.summon(a); steps(N(450));   // 3300 前方是空地（3000 前面有道具，召喚不出來）
  const q = g.summons[0].at(-1), cols = q.cells.map(i => i % C.COLS), wallX = Math.min(...cols) * C.CELL;
  // OVERDRIVE IMPACT 起：牆頂離頭頂 35 px 內會直接緣攀翻上去 → 這裡要測「高牆」的滑牆／蹬牆跳，把牆往上加高 12 格
  { const top = Math.min(...q.cells.map(i => Math.floor(i / C.COLS))); for (let r = top - 12; r < top; r++) for (const c of new Set(cols)) g.world.place(c, r, M.CONCRETE); }
  const ground = a.y; a.x = wallX - a.w / 2 - 4; a.y = ground - 100; a.vx = 0; a.vy = 0; a.onGround = false; a.airJumps = 0; a.setState('air');
  hold('KeyD', 'right', true); steps(24);
  out.wall = { solid: q.cells.every(i => g.world.mat[i]), slide: a.wallSlide, sm: a.sm.state, vy: Math.round(a.vy), max: P.wallSlideMaxFall };
  hold('Space', 'jump', true); GB.frame();
  out.wallJump = { sm: a.sm.state, vx: Math.round(a.vx), vy: Math.round(a.vy), airJumps: a.airJumps };
  steps(N(80)); out.wallJump.vxLater = Math.round(a.vx); hold('KeyD', 'right', false); hold('Space', 'jump', false);

  // 9 方向＋L 閃避寬容：放開方向 2 幀內按 L 還是閃避；5 幀後按＝格擋
  const graceL = afterFrames => {
    place(); hold('KeyD', 'right', true); steps(10); hold('KeyD', 'right', false);
    GB.ts += afterFrames * 1000 / 60; hold('KeyL', 'block', true); GB.frame();
    const r = { sm: a.sm.state, state: a.state, vx: Math.round(a.vx) }; hold('KeyL', 'block', false); return r;
  };
  out.dodgeGrace = { in2: graceL(2), out5: graceL(5), frames: P.dodgeDirGraceFrames };
  out.problems = g.bus.problems.length;
  return out;
});
const M = mob;
check(M.coyote.ok.vy < -500 && M.coyote.late.vy > 0 && Math.abs(M.coyote.sec - 0.1) < 1e-9, '土狼時間 100 ms（O3）：離地 80 ms 還能跳、120 ms 不行', M.coyote);
check(M.jumpBuffer.ok.vy < -500 && M.jumpBuffer.late.onGround && M.jumpBuffer.late.vy === 0 && M.jumpBuffer.ms === 120 && M.jumpBuffer.general === 135, '跳躍緩衝 120 ms（O3）：落地前 95 ms 按會跳、130 ms 前按過期（一般指令仍是 135 ms）', M.jumpBuffer);
check(Math.abs(M.jumpH.full - M.jumpH.theory) <= M.jumpH.theory * 0.1 && M.jumpH.tap < M.jumpH.full * 0.4 && M.jumpH.mid > M.jumpH.tap && M.jumpH.mid < M.jumpH.full, 'V4.4 可變跳高：按住跳滿、點一下短跳、按一半介於中間', M.jumpH);
check(Math.abs(M.air.brake - M.air.P.brake) <= M.air.P.brake * 0.05 && Math.abs(M.air.accel - M.air.P.accel) <= M.air.P.accel * 0.05 && Math.abs(M.air.drag - M.air.P.drag) <= M.air.P.drag * 0.05, 'V4.4 空中：反向高煞車、同向高加速、沒按慢慢減速（數值照調校檔）', M.air);
check(Math.abs(M.air.apexAccel - M.air.P.accel * M.air.apexMul) <= M.air.P.accel * M.air.apexMul * 0.05 && Math.abs(M.air.P.accel - 7840 * 0.9) < 1e-6, '跳躍頂點空中加速 × 1.2；空中加速＝地面 7840 × 0.9（O3）', M.air);
const D = M.dash, close = (x, y) => Math.abs(x - y) <= Math.max(2, Math.abs(y) * 0.02);
check(D.airUR.sm === 'DashOmni' && D.airUR.vx > 0 && D.airUR.vy < 0 && close(Math.hypot(D.airUR.vx, D.airUR.vy), D.speed.air) && close(D.airUR.vx, -D.airUR.vy), '空中 W+D+Shift：右上 45° 衝刺、速度＝空中衝刺', D.airUR);
check(D.groundUp.sm === 'DashOmni' && !D.groundUp.onGround && D.groundUp.vy < -D.speed.air * 0.9 && D.groundUp.air, '地面 W+Shift：直接離地往上衝', D.groundUp);
check(D.groundDown.sm === 'DashOmni' && D.groundDown.onGround && D.groundDown.vy === 0 && close(Math.abs(D.groundDown.vx), D.speed.ground), '地面 S+Shift：維持水平衝刺', D.groundDown);
check(D.airDown.vy > 0 && D.airDown.vx === 0 && close(D.airDown.vy, D.speed.air), '空中 S+Shift：往下衝', D.airDown);
check(M.dashEnd.before && close(M.dashEnd.after.vy, M.dashEnd.before.vy * 0.35 + M.dashEnd.grav) && M.dashEnd.sm !== 'DashOmni', '空中衝刺結束找回第一版：vy × 0.35（不會往上衝太高）', M.dashEnd);
check(M.dashJump.vy < 0 && M.dashJump.vx > M.dashJump.run && M.dashJump.sm !== 'DashOmni', '衝刺中按 Space 取消成跳躍，起跳帶著衝刺速度', M.dashJump);
check(M.dashReverse.rev1.sm === 'DashOmni' && M.dashReverse.rev1.vx < 0 && M.dashReverse.rev1.reversed && M.dashReverse.rev2.vx < 0, '衝刺中反向衝刺取消，一次衝刺只能反向一次', M.dashReverse);
check(M.dashAttack.state === 'attack', '衝刺中按 J 取消成攻擊', M.dashAttack);
check(M.landing && M.landing.state === 'idle' && M.landing.move === null && M.landing.sm === 'Idle', '著地零硬直：空中招碰地當步回待機（找回第一版）', M.landing);
check(M.wall.solid && M.wall.slide && M.wall.sm === 'WallSlide' && M.wall.vy > 0 && M.wall.vy <= M.wall.max, '貼牆往牆按＝WallSlide，下落速度有上限', M.wall);
check(M.wallJump.sm === 'WallJump' && M.wallJump.vx < -600 && M.wallJump.vy < -900 && M.wallJump.airJumps === 1 && M.wallJump.vxLater < -500, '蹬牆跳：往外彈、恢復二段跳，剛蹬完繼續按牆也不會黏回去', M.wallJump);
check(M.dodgeGrace.in2.sm === 'Dodge' && M.dodgeGrace.in2.vx > 0 && M.dodgeGrace.out5.sm === 'Guard', '方向＋L 閃避寬容：放開方向 2 幀內按 L 仍是閃避，5 幀後是格擋', M.dodgeGrace);
check(M.problems === 0, 'C1 全程事件內容都符合合約', M.problems);

// ===================== V4.4 C2：升空上勾 =====================
await fresh();
const up = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input, H = C.F.H, M = TUNE.mobility, U = TUNE.trackA.upAttack, out = {};
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  const steps = n => { for (let i = 0; i < n; i++) GB.frame(); };
  // 追蹤一段時間：雙方最高點（腳底）、出手者過頂點後 apexHangSec 的速度
  const track = (n = 150) => {
    const r = { a0: a.y, b0: b.y, aTop: a.y, bTop: b.y, sms: new Set(), apexVy: null, apexT: null, lift: null, vxLift: null };
    let t = 0, prevVy = a.vy;
    for (let i = 0; i < n; i++) {
      GB.frame(); t += 1 / 120; r.sms.add(a.sm.state);
      if (r.lift === null && a.vy < -300) { r.lift = Math.round(a.vy); r.vxLift = Math.round(a.vx); }
      r.aTop = Math.min(r.aTop, a.y); r.bTop = Math.min(r.bTop, b.y);
      if (r.apexT === null && r.lift !== null && prevVy < 0 && a.vy >= 0) r.apexT = t;
      if (r.apexT !== null && r.apexVy === null && t - r.apexT >= M.upAttackApexHangSec - 1e-9) r.apexVy = Math.round(a.vy);
      prevVy = a.vy;
    }
    return { rise: Math.round(r.a0 - r.aTop), bRise: Math.round(r.b0 - r.bTop), aTop: Math.round(r.aTop), bTop: Math.round(r.bTop), sms: [...r.sms], apexVy: r.apexVy, lift: r.lift, vxLift: r.vxLift, upLifts: a.upLifts };
  };
  // 前一個情境打飛的電線桿／路燈還在飛，會隨機砸中剛傳送過來的 A（原本就有的不穩定）：每個情境開始先把道具重新擺好（跟重開練習場一樣）
  const place = (bx = 3900) => { g.props.generate(g.world); GB.place(3000, bx); steps(20); };
  const wj = () => { hold('KeyW', 'up', true); GB.tap('KeyJ', 'light'); GB.frame(); hold('KeyW', 'up', false); };
  const wk = () => { hold('KeyW', 'up', true); GB.tap('KeyK', 'heavy'); steps(3); hold('KeyW', 'up', false); };

  // 1 W+J：升 1.35 倍身高、往前推
  place(); wj(); out.light = track();
  // 2 W+K 短按：升 2.5 倍身高、頂點 0.15 秒半重力
  place(); wk(); out.heavy = track();
  // 3 W+K 滿蓄：高度照蓄力加成
  place(); a.startMove('heavyUp', { charge: 1 }); out.heavyFull = track();
  // 4 空中抬升一次：W+K 升空後在空中 W+J 會再升；第二次不升；落地重置
  const moveEnd = () => { for (let i = 0; i < 120 && a.state === 'attack'; i++) GB.frame(); };
  place(); wk(); moveEnd();                              // W+K 收完招，人還在空中
  const before1 = a.upLifts, air1 = !a.onGround; wj(); steps(13); const lift1 = Math.round(a.vy);   // 空中 W+J：判定開始那步升空
  const after1 = a.upLifts; moveEnd();
  const vy2 = a.vy; wj(); steps(13); const lift2 = { air: !a.onGround, vyBefore: Math.round(vy2), vyAfter: Math.round(a.vy), state: a.state };
  for (let i = 0; i < 200 && !a.onGround; i++) GB.frame();
  out.airLift = { before1, air1, lift1, after1, lift2, landed: a.onGround, reset: a.upLifts, lightVy: -Math.round(Math.sqrt(2 * C.GRAVITY * H * M.upAttackLightLift)) };
  // 5 命中：對手跟著升到同一個頂點
  place(3040); b.facing = -1; wj(); out.carryLight = track(160); out.carryLight.bLaunched = b.state;
  place(3040); b.facing = -1; wk(); out.carryHeavy = track(160);
  // 6 招式幀數完全沒動（第一版 st／ac／rc）
  const mv = a.ch.moves; out.frames = { upper: [mv.upper.st, mv.upper.ac, mv.upper.rc], heavyUp: [mv.heavyUp.st, mv.heavyUp.ac, mv.heavyUp.rc] };
  out.expect = { light: Math.round(H * M.upAttackLightLift), heavy: Math.round(H * M.upAttackHeavyLift), heavyFull: Math.round(H * M.upAttackHeavyLift * (1 + U.heavyChargeLiftBonus)),
    hangVy: Math.round(C.GRAVITY * U.apexHangGravityScale * M.upAttackApexHangSec), forward: U.lightForwardVx };
  out.problems = g.bus.problems.length;
  return out;
});
const UPX = up.expect, within = (v, t, f = 0.08) => Math.abs(v - t) <= t * f;
check(within(up.light.rise, UPX.light) && up.light.vxLift >= UPX.forward && up.light.sms.includes('AttackUpLight'), 'W+J：出手者升約 1.35 倍身高、往前微推（AttackUpLight）', { got: up.light, want: UPX.light });
check(within(up.heavy.rise, UPX.heavy) && up.heavy.sms.includes('AttackUpHeavy'), 'W+K 短按：升約 2.5 倍身高（AttackUpHeavy）', { got: up.heavy, want: UPX.heavy });
check(up.heavy.apexVy !== null && within(up.heavy.apexVy, UPX.hangVy, 0.2), 'W+K：過頂點後 0.15 秒重力減半（頂點滯空）', { apexVy: up.heavy.apexVy, want: UPX.hangVy });
check(within(up.heavyFull.rise, UPX.heavyFull), 'W+K 滿蓄：升空高度隨蓄力加成', { got: up.heavyFull.rise, want: UPX.heavyFull });
check(up.airLift.air1 && up.airLift.before1 === 1 && within(-up.airLift.lift1, -up.airLift.lightVy, 0.06) && up.airLift.after1 === 0 && up.airLift.lift2.air && up.airLift.lift2.state === 'attack' && up.airLift.lift2.vyAfter > up.airLift.lift2.vyBefore && up.airLift.landed && up.airLift.reset === 1, '空中再抬升一次：第二次只出招不升；落地重置', up.airLift);
check(Math.abs(up.carryLight.aTop - up.carryLight.bTop) <= 14 && up.carryLight.bRise > 60, 'W+J 命中：對手被帶到跟出手者同一個高度', up.carryLight);
check(Math.abs(up.carryHeavy.aTop - up.carryHeavy.bTop) <= 14 && up.carryHeavy.bRise > 150, 'W+K 命中：對手被帶到跟出手者同一個高度', up.carryHeavy);
check(JSON.stringify(up.frames) === JSON.stringify({ upper: [0.1, 0.08, 0.24], heavyUp: [0.08, 0.1, 0.32] }) && up.problems === 0, '升空上勾的前搖／判定／收招跟第一版一樣（沒有靠縮短出招假裝爽快）', up.frames);

// ===================== V4.4 C3：蓄力衝擊波 =====================
legacyWave = true;
// 每個情境重新載入（召喚牆、打壞的牆、衝擊波都不會留到下一個情境）
const waveScene = async fn => { await fresh(); return page.evaluate(fn); };
const wave = {};
// 1 真的按住 K：蓄力等級（蓄了上限的幾成）到 0.5／0.8 的時間，戰勢 0 跟高戰勢一樣；三秒後還在長、碰不到上限；放開 → 判定開始那一步發 HEAVY
//   時間用蓄力自己的計時（模擬秒；升階演出的慢動作不算進去），按到等級 0.82 為止；兩種戰勢各自重新載入
const holdScene = power => waveScene(new Function(`
  const g = BTL, [a] = g.fighters, I = g.input, ev = [];
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  g.bus.on('SHOCKWAVE_SPAWN', e => ev.push({ e, step: g.step }));
  GB.place(3000, 4400); a.power = ${power};
  hold('KeyK', 'heavy', true);
  let mid = null, heavy = null, full = null, at3 = null; GB.frame(); GB.frame(); const cap = C.CHARGE.CAP[a.tier], tier = a.tier;
  for (let i = 0; i < 120 * 8; i++) {
    GB.frame(); if (i > 10 && a.state !== 'chargeHeavy') break;   // 剛改戰勢那一步會跳出蓄力一下，緩衝的 K 下一步又接回來
    const lv = a.charge / cap, t = a.chargeTime;
    if (mid === null && lv >= 0.5) mid = t; if (heavy === null && lv >= 0.8) heavy = t; if (full === null && lv >= 1 - 1e-9) full = t; if (at3 === null && t >= 3) at3 = a.charge;
    if (lv >= 0.82 && t > 3.2) break;
  }
  const out = { tier, cap, mid, heavy, full, at3, end: a.charge, state: a.state, curve: TUNE.trackA.charge.curveSec };
  const rel = g.step; hold('KeyK', 'heavy', false);
  for (let i = 0; i < 40 && !ev.length; i++) GB.frame();
  const e = ev[0];
  return { ...out, T: C.CHARGE.TIME, n: ev.length, tierOut: e?.e.tier, dir: e?.e.direction, delaySteps: e ? e.step - rel : null,
    stSteps: Math.round(a.ch.moves.heavy.st * 120), move: a.move?.id, problems: g.bus.problems.length, chargeLevel: e?.e.chargeLevel };
`));
wave.hold = await holdScene(0);
wave.holdTop = await holdScene(100);
// 2 方向：蓄到 MEDIUM 後按住 W＋D 放開 → W+K 升空上勾＋往右上的衝擊波
wave.aim = await waveScene(() => {
  const g = BTL, [a] = g.fighters, I = g.input, ev = [];
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  g.bus.on('SHOCKWAVE_SPAWN', e => ev.push(e));
  GB.place(3000, 4400); a.power = 0;
  // 蓄到進度 0.6（MEDIUM 區間）：時間照調校檔的滿蓄秒數算
  hold('KeyK', 'heavy', true); const n06 = Math.ceil(TUNE.trackA.charge.maxChargeTimeSec * 0.6 / C.DT); for (let i = 0; i < n06; i++) GB.frame();
  const charge = a.charge;
  hold('KeyW', 'up', true); hold('KeyD', 'right', true); GB.frame();
  hold('KeyK', 'heavy', false); for (let i = 0; i < 40 && !ev.length; i++) GB.frame();
  hold('KeyW', 'up', false); hold('KeyD', 'right', false);
  return { charge, move: a.move?.id, tier: ev[0]?.tier, dir: ev[0]?.direction, n: ev.length };
});
// 3 MEDIUM 打人：離 400 px 的對手被打中、波散掉；IMPACT_EVENT 附對手編號
wave.hit = await waveScene(() => {
  const g = BTL, [a, b] = g.fighters, imp = [];
  g.bus.on('IMPACT_EVENT', e => imp.push(e));
  GB.place(3000, 3400); a.power = 0; const hp0 = b.hp;
  a.startMove('heavy', { charge: 0.6, aim: { x: 0, y: 0, ground: true } });
  let w = null, melee = null;
  for (let i = 0; i < 120; i++) { GB.frame(); w = w || g.shockwaves.list[0]; if (w && !w.alive) break; }
  return { end: w?.end, tier: w?.tier, hp: hp0 - b.hp, state: b.state, imp: imp.filter(e => e.entityId === 1).length, dist: 400 };
});
// 4 打到正在擋的人（玩家擋、木樁出招）：擋得住、就算擋在彈反時機也不會彈反（不是近身），出手者也不會被擋退
wave.guard = await waveScene(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input;
  GB.place(3000, 3400); b.power = 0;
  b.startMove('heavy', { charge: 0.6, aim: { x: 0, y: 0, ground: true } });
  let w = null, held = false;
  for (let i = 0; i < 120; i++) {
    if (w && !held && Math.abs(w.x - a.x) < 70) { I.setSource('KeyL', 'block', true, GB.ts); held = true; }
    GB.frame(); w = w || g.shockwaves.list[0]; if (w && !w.alive) break;
  }
  const r = { end: w?.end, state: a.state, defense: a.lastDefense, bState: b.state, parries: a.stats.parries, hp: Math.round(C.HP - a.hp) };
  I.setSource('KeyL', 'block', false, GB.ts);
  return r;
});
// 5、6 撞牆：先在 3300 召喚一道混凝土牆（3 × 9 格），人退到 3100（近身拳碰不到牆，只看波）
const wallShot = charge => waveScene(new Function(`
  const g = BTL, [a, b] = g.fighters, imp = [];
  const steps = n => { for (let i = 0; i < n; i++) GB.frame(); };
  GB.place(3300, 4400); a.facing = 1; g.summonNext[0] = 0; g.summon(a); steps(120);
  const q = g.summons[0].at(-1), cells = q.cells.slice(), wallX = Math.min(...cells.map(i => i % C.COLS)) * C.CELL;
  a.reset(3100, 1); b.reset(4400, -1); g.acc = 0; steps(30); a.power = 0;
  g.bus.on('IMPACT_EVENT', e => imp.push(e));
  const before = cells.filter(i => g.world.mat[i]).length;
  a.startMove('heavy', { charge: ${charge}, aim: { x: 0, y: 0, ground: true } });
  let w = null; for (let i = 0; i < 160; i++) { GB.frame(); w = w || g.shockwaves.list[0]; if (w && !w.alive) break; }
  return { solid: q.solid, before, alive: cells.filter(i => g.world.mat[i]).length, cracked: cells.filter(i => g.world.mat[i] && g.world.stage[i] > 0).length,
    end: w?.end, x: w && Math.round(w.x), wallX, pierced: w?.pierced, energy: w && Math.round(w.energy), e0: w && Math.round(w.energy0),
    wallImpacts: imp.filter(e => e.entityId === undefined).length, tier: a.tier };
`));
wave.medWall = await wallShot(0.6);
wave.heavyWall = await wallShot(0.85);

const WH = wave.hold, WT = wave.holdTop, nearT = (v, x, tol = 0.02) => v !== null && Math.abs(v - x) <= tol;
// 物理參數表換了蓄力曲線（進度 u＝t／maxChargeTimeSec）；製作人手感精修把滿蓄從 2.4 改成 2.0 秒，斷言跟著改（新指令覆蓋舊表）
check(WH.tier === 0 && WT.tier >= 3 && nearT(WH.mid, 1.0) && nearT(WT.mid, 1.0) && nearT(WH.heavy, 1.6) && nearT(WT.heavy, 1.6) && nearT(WH.full, 2.0) && nearT(WT.full, 2.0),
  '蓄力進度：戰勢 0 跟高戰勢一樣，1.0 秒到 0.5（MEDIUM）、1.6 秒到 0.8（HEAVY）、2.0 秒滿蓄 1.0', { base: WH, top: WT });
check(WH.end === WH.cap && WH.at3 === WH.cap && WT.end === WT.cap, '滿蓄後停在上限（蓄力值＝上限，等級 1.0）', { base: WH, top: WT });
check(WH.n === 1 && WH.tierOut === 'HEAVY' && WH.dir.x === 1 && WH.dir.y === 0 && WH.chargeLevel >= 0.8 && WH.problems === 0 && WT.n === 1 && WT.tierOut === 'HEAVY',
  '放開 K（等級 ≥ 0.8）發一次 SHOCKWAVE_SPAWN：HEAVY、沒按方向＝面向、欄位符合合約', { base: WH, top: WT });
check(WH.move === 'heavy' && Math.abs(WH.delaySteps - WH.stSteps) <= 2, '衝擊波在招式判定開始那一步才出（前搖跟第一版一樣，沒有縮短）', { delay: WH.delaySteps, st: WH.stSteps });
const WA = wave.aim;
check(WA.n === 1 && WA.tier === 'MEDIUM' && WA.move === 'heavyUp' && Math.abs(WA.dir.x - Math.SQRT1_2) < 1e-6 && Math.abs(WA.dir.y + Math.SQRT1_2) < 1e-6, '蓄到 0.5～0.8 按 W＋D 放開：W+K 升空上勾＋往右上的 MEDIUM（八方向）', WA);
check(wave.hit.end === 'HIT' && wave.hit.tier === 'MEDIUM' && wave.hit.hp > 0 && ['hitstun', 'launched'].includes(wave.hit.state) && wave.hit.imp === 1, 'MEDIUM 打中 400 px 外的對手：中段擊退、波撞到人就散', wave.hit);
check(wave.guard.end === 'HIT' && wave.guard.state === 'blockstun' && /格擋/.test(wave.guard.defense) && wave.guard.parries === 0 && wave.guard.bState !== 'recoil', '衝擊波擋得住、不會被彈反、出手者不會被擋退', wave.guard);
const MW = wave.medWall, HW = wave.heavyWall;
check(MW.solid && MW.before === 27 && MW.end === 'WALL' && MW.x < MW.wallX + 16 && MW.alive === 27 && MW.cracked > 0 && MW.wallImpacts === 1, 'MEDIUM 撞混凝土牆（戰勢 0）：停在牆上、只打裂不打穿，送一次 IMPACT_EVENT', MW);
check(HW.solid && HW.before === 27 && HW.pierced >= 1 && HW.x > HW.wallX + 3 * 16 && HW.alive < 27 && HW.energy < HW.e0 && HW.wallImpacts >= 1, 'HEAVY 空氣炮：貫穿混凝土牆、帶著剩下的能量繼續飛', HW);

legacyWave = false;
// ===================== V4.4 C4：E 抓投擴充 =====================
// 攜帶中：方向＋E 八方向猛擲、W＋E 高拋→K 全壘打、S＋E 灌籃（越高越重）、超時爆氣彈開；殘骸撿／丟走場景橋接
await fresh();
await page.evaluate(GRAB_KIT);
const grab4 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input, out = {}, kinds = [], homeRuns = [];
  const KEY = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS' };
  const hold = (x, y, on) => {
    if (x) I.setSource(x > 0 ? KEY.right : KEY.left, x > 0 ? 'right' : 'left', on, GB.ts);
    if (y) I.setSource(y > 0 ? KEY.down : KEY.up, y > 0 ? 'down' : 'up', on, GB.ts);
  };
  // 只偷看、不改：每次投擲命中的種類與力道、每次全壘打改了什麼
  const applyHit = Combat.applyHit, homeRun = Grab.homeRun;
  Combat.applyHit = function (g_, att, def, h) { if (h.throwKind) kinds.push({ kind: h.throwKind, kb: h.kb, dunk: !!h.dunk }); return applyHit.apply(this, arguments); };
  Grab.homeRun = function (att, def, h) { const r = homeRun.apply(this, arguments); if (r) homeRuns.push({ kb0: h.kb, kb: r.kb, tier0: h.tier ?? att.tier, tier: r.tier }); return r; };
  const throwWith = (x, y) => { const bound = GK.bind(); a.vx = a.vy = 0; hold(x, y, true); a.throwFighter(); hold(x, y, false); return bound; };
  // 1 八方向（加沒按方向）
  out.dirs = [];
  for (const [x, y] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, 0]]) {
    const bound = throwWith(x, y), k = kinds.at(-1);
    out.dirs.push({ x, y, bound, kind: k && k.kind, vx: Math.round(b.vx), vy: Math.round(b.vy), sm: a.sm.state, ...GK.clean() });
    GK.steps(2);
  }
  // 2 灌籃：地上 vs 離地 300 px（持有者在空中）
  const dunk = high => {
    const bound = GK.bind(); a.vx = a.vy = 0;
    if (high) { a.y -= high; a.onGround = false; }
    hold(0, 1, true); a.throwFighter(); hold(0, 1, false);
    const k = kinds.at(-1), r = { bound, kind: k.kind, flag: k.dunk, kb: Math.round(k.kb), vy: Math.round(b.vy), vx: Math.round(b.vx) };
    GK.steps(90); return r;
  };
  out.dunkGround = dunk(0); out.dunkHigh = dunk(300);
  out.dunkTune = { scale: TUNE.trackA.grab.dunkKbScale, ref: TUNE.trackA.dive.refFallPx, bonus: TUNE.trackA.dive.maxBonus };
  // 3 高拋 → 原地按住 K → 對手掉回來時放開：全壘打
  const toss = release => {
    GK.bind(); const ground = a.y;
    hold(0, -1, true); a.throwFighter(); hold(0, -1, false);
    const r = { kind: kinds.at(-1).kind, tossedBy: b.tossedBy === a, vx: Math.round(b.vx), vy0: Math.round(b.vy), top: 0 };
    I.setSource('KeyK', 'heavy', true, GB.ts);
    for (let i = 0; i < release; i++) { GK.step(); r.top = Math.max(r.top, Math.round(ground - b.y)); }
    r.sm = a.sm.state; I.setSource('KeyK', 'heavy', false, GB.ts);
    const n0 = homeRuns.length, hp0 = b.hp;
    for (let i = 0; i < 40 && homeRuns.length === n0; i++) GK.step();
    Object.assign(r, { home: homeRuns.length > n0, hit: b.hp < hp0, airborneAtHit: !b.onGround, bvx: Math.round(b.vx), bvy: Math.round(b.vy), facing: a.facing, cleared: b.tossedBy === null });
    GK.steps(200); return r;
  };
  out.tossHit = toss(85);            // 高拋後 0.71 秒放開 K（下降重力 2.35x 下對手更快掉回打擊區）
  out.tossEarly = toss(40);          // 太早放：對手還在頭頂，揮空
  out.homeRuns = homeRuns.slice();
  out.tossTune = { rise: TUNE.trackA.grab.tossRisePx, kb: TUNE.trackA.grab.homeRunKbScale, deg: TUNE.trackA.grab.homeRunAngleDeg, tier: TUNE.trackA.grab.homeRunMinTier };
  // 4 攜帶時間到：爆氣彈開（雙方推開，不是無聲放手）
  {
    const bound = GK.bind(), t0 = g.time;
    while (a.grabTarget && g.time - t0 < 3) GK.step();
    out.burst = { bound, sec: Math.round((g.time - t0) * 1000) / 1000, a: a.state, avx: Math.round(a.vx), bvx: Math.round(b.vx), bvy: Math.round(b.vy), gap0: Math.round(b.x - a.x), ...GK.clean() };
    GK.steps(30); out.burst.gap30 = Math.round(b.x - a.x);
  }
  Combat.applyHit = applyHit; Grab.homeRun = homeRun;
  return out;
});
// 5 殘骸：撿、丟都經過場景橋接；殘骸卡在牆裡時橋接拒絕＝留在手上（新頁面，避免前面情境留下的碎塊被撿走）
await fresh();
grab4.debris = await page.evaluate(() => {
  const g = BTL, [a] = g.fighters, I = g.input, B = g.worldBridge, calls = [], orig = {};
  for (const k of ['pickupDebris', 'spawnThrownDebris']) { const f = orig[k] = B[k]; B[k] = function (...args) { const r = f.apply(this, args); calls.push({ k, r }); return r; }; }
  const step = () => { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); };
  const tapE = (code, action) => { if (code) I.setSource(code, action, true, GB.ts); GB.tap('KeyE', 'object'); for (let i = 0; i < 22; i++) step(); if (code) I.setSource(code, action, false, GB.ts); };
  const res = k => calls.filter(c => c.k === k).map(c => c.r);
  // 練習場本來就擺著可撿的道具：先收掉，只留測試自己生的那塊
  for (const q of g.debris.items) q.on = false;
  // 持有者右緣剛好貼著第 188 格左邊（之後在那裡蓋牆，牆不碰人、只碰到手上的殘骸）
  GB.place(188 * C.CELL - 0.5 - a.w / 2, 3800);
  const d = g.debris.interactable({ x: a.x + 40, y: a.y - 12, w: 17, h: 17, sleep: true, mat: 2 });
  tapE();
  const out = { picked: a.carried === d && d.carrier === a, pickCalls: res('pickupDebris') };
  tapE('KeyW', 'up');
  out.thrown = { free: !a.carried && d.carrier === null && d.thrown && d.vy < 0 && d.owner === a, throwCalls: res('spawnThrownDebris') };
  calls.length = 0; GB.place(188 * C.CELL - 0.5 - a.w / 2, 3800);
  const d2 = g.debris.interactable({ x: a.x + 40, y: a.y - 12, w: 17, h: 17, sleep: true, mat: 2 });
  tapE();
  const row = Math.floor((a.y - 1) / C.CELL), cells = [];
  for (let c = 188; c < 191; c++) for (let r = row - 9; r <= row; r++) { g.world.place(c, r, 1); cells.push(r * C.COLS + c); }
  const overlap = g.debris.cells(d2).length;
  tapE('KeyD', 'right');
  out.stuck = { picked2: a.carried === d2, overlap, refused: res('spawnThrownDebris'), still: a.carried === d2 && d2.carrier === a && !d2.thrown, wallUp: cells.every(i => g.world.mat[i]) };
  Object.assign(B, orig);
  return out;
});
const D4 = grab4.dirs, dirOk = (r, kind, sx, sy) => r.bound && r.kind === kind && Math.sign(r.vx) === sx && Math.sign(r.vy) === sy && r.sm === 'ThrowRelease' && GK_OK(r);
check(dirOk(D4[0], 'THROW', 1, -1) && dirOk(D4[1], 'THROW', -1, -1) && dirOk(D4[8], 'THROW', 1, -1) && D4[0].vx === -D4[1].vx,
  '方向＋E：左右猛擲（沒按方向＝面向），對稱、雙方乾淨、進 ThrowRelease', D4);
check(dirOk(D4[4], 'THROW', 1, -1) && dirOk(D4[5], 'THROW', -1, -1) && dirOk(D4[6], 'THROW', 1, 1) && dirOk(D4[7], 'THROW', -1, 1) && D4.slice(4, 8).every(r => Math.abs(Math.abs(r.vx) - Math.abs(r.vy)) <= 1),
  '方向＋E：四個斜角猛擲，45 度', D4.slice(4, 8));
check(D4[2].kind === 'TOSS' && D4[2].vy < -1000 && Math.abs(D4[2].vx) <= 40 && D4[3].kind === 'DUNK' && D4[3].vy > 0 && D4[3].vx === 0 && GK_OK(D4[2]) && GK_OK(D4[3]),
  'W＋E＝高拋（直直往上）、S＋E＝灌籃（往正下方）', { toss: D4[2], dunk: D4[3] });
const DG = grab4.dunkGround, DH = grab4.dunkHigh, dt4 = grab4.dunkTune;
check(DG.kind === 'DUNK' && DG.flag && DH.flag && Math.abs(DH.kb / DG.kb - (1 + Math.min(300 / dt4.ref, 1) * dt4.bonus)) < 0.01 && DH.vy > DG.vy,
  'S＋E 灌籃：離地越高越重（跟俯衝重砸同一套加成），命中標記 dunk', { ground: DG, high: DH, tune: dt4 });
const TH = grab4.tossHit, TE = grab4.tossEarly, HR = grab4.homeRuns[0] || {}, tt4 = grab4.tossTune, ang4 = Math.atan2(-TH.bvy, TH.bvx * TH.facing) * 180 / Math.PI;
check(TH.kind === 'TOSS' && TH.tossedBy && Math.abs(TH.top - tt4.rise) <= 24 && TH.sm === 'ChargeHold', 'W＋E 高拋：對手升到 tossRisePx、持有者可以原地按住 K 蓄力', TH);
check(TH.home && TH.hit && TH.airborneAtHit && grab4.homeRuns.length === 1 && Math.abs(HR.kb / HR.kb0 - tt4.kb) < 1e-6 && HR.tier >= tt4.tier && Math.abs(ang4 - tt4.deg) <= 3 && TH.cleared,
  '高拋後放開 K 打中掉回來的對手＝全壘打：擊退 × homeRunKbScale、往前上 32 度飛、穿透至少 Tier 3、一次性', { TH, HR, angle: Math.round(ang4 * 10) / 10 });
check(!TE.home && !TE.hit, '太早放開 K（對手還在頭頂）：揮空，不會自動吸過去', TE);
const BU = grab4.burst;
check(BU.bound && BU.a === 'recoil' && BU.avx < 0 && BU.bvx > 0 && BU.bvy < 0 && BU.gap30 > BU.gap0 + 100 && GK_OK(BU),
  '攜帶時間到：對手爆氣往前彈開、持有者往後退進 recoil，雙方引用乾淨', BU);
const DB = grab4.debris;
check(DB.picked && DB.pickCalls.length === 1 && DB.pickCalls[0] === true && DB.thrown.free && DB.thrown.throwCalls.length === 1 && DB.thrown.throwCalls[0] === true,
  '殘骸撿起、往上丟都經過場景橋接（pickupDebris／spawnThrownDebris）', DB);
check(DB.stuck.picked2 && DB.stuck.overlap > 0 && DB.stuck.wallUp && DB.stuck.refused.length >= 1 && DB.stuck.refused.every(r => r === false) && DB.stuck.still, '殘骸卡在牆裡：橋接拒絕丟出，留在手上', DB.stuck);

// ===================== V4.4 C6：AI 三模式＋看得懂的拼拳傾向 =====================
// Debug 面板「AI 模式」即時切換；AI 跟玩家同一套按鍵介面。亂數換成固定值（g.ai[1].rng），結果每次一樣
const AI_KIT = () => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, ai = g.ai[1];
  window.AK = {
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); },
    // GB.place 會 input.clear()（塞一個 abort 進緩衝）；等緩衝過期再開始，免得玩家第一次蓄力被它打斷
    place(ax, bx) { GB.place(ax, bx); GB.run(g.input.bufferMs + 10); a.facing = 1; b.facing = -1; },
    mode(m, rng) { const s = document.querySelector('#dAiMode'); s.value = m; s.dispatchEvent(new Event('change')); if (rng !== undefined) ai.rng = () => rng; g.dbg.ai = true; },
    // 真的對碰進拼拳（AI 先關著，進凍結後才打開，免得 AI 在出招前亂按）
    // lv＝雙方那招的蓄力等級（同等級＝動能一樣＝一定勢均力敵進微時停）
    clash(lv) {
      GB.arena(); GB.place(3000, 3072);   // 每次重開練習場（同 CK.setup：上一場決勝會把地形轟掉）
      a.facing = 1; b.facing = -1; a.power = b.power = 100;
      a.startMove('heavy', { charge: 0.9, level: lv }); b.startMove('heavy', { charge: 0.9, level: lv });
      for (let i = 0; i < 40 && !M.active; i++) this.step();
      return !!M.active && a.sm.state === 'ClashFreeze' && b.sm.state === 'ClashFreeze';
    },
    // 推進到 AI 那邊的 clashTell 變成 want（或微時停結束）；回傳當時的微時停時間
    tellAt(want) { const id = M.active && M.active.id; while (M.active && M.active.id === id && M.renderInfo(b).clashTell !== want) this.step(); return M.active && M.active.id === id ? Math.round(M.active.t * 1000) / 1000 : null; },
    finish() { const id = M.active && M.active.id; for (let i = 0; i < 200 && M.active && M.active.id === id; i++) this.step(); },
  };
};
await fresh();
await page.evaluate(AI_KIT);
const ai6 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, ai = g.ai[1], I = g.input, out = {};
  const P = TUNE.trackA.ai;
  out.tune = { P };
  // 1 Debug 面板：選項＝三模式、切換即時生效並重置 AI
  const sel = document.querySelector('#dAiMode');
  out.select = { options: [...sel.options].map(o => o.value), initial: g.dbg.aiMode };
  ai.clashKey = 'stale'; ai.diving = true; ai.hold.add('heavy');
  AK.mode('PHANTOM');
  out.select.after = { mode: g.dbg.aiMode, aiMode: ai.mode, reset: ai.clashKey === null && !ai.diving && ai.hold.size === 0 };
  // 2 熱血真拼拳（D3 物理拼拳，照傾向）：clashTellDelaySec 按住 K 硬頂（clashTell＝POWER）；玩家沒反應 → AI 打穿＝決勝終結
  const I6 = g.input, holdK = on => I6.setSource('KeyK', 'heavy', on, GB.ts);
  out.brawler = { started: AK.clash(0.9) }; AK.mode('BRAWLER', 0);
  out.brawler.tellAt = AK.tellAt('POWER'); out.brawler.plan = ai.clashPlan && { act: ai.clashPlan.act, why: ai.clashPlan.why };
  AK.finish(); out.brawler.end = { last: M.last && { kind: M.last.kind, winner: M.last.winner, intents: M.last.intents }, a: a.sm.state };
  // 3 鬼魅真拼拳（假動作）：先按住 K 裝硬頂，phantomFeintAtSec 放開改 Space 拉開；玩家被騙也硬頂 → 撲空，AI 跳上去
  out.phantom = { started: AK.clash(0) }; AK.mode('PHANTOM', 0); holdK(true);
  out.phantom.tellAt = AK.tellAt('POWER'); out.phantom.feintAt = AK.tellAt('SPEED');
  out.phantom.plan = ai.clashPlan && { tend: ai.clashPlan.tend, feint: ai.clashPlan.feint, pullKind: ai.clashPlan.pullKind };
  AK.finish(); holdK(false);
  out.phantom.end = { last: M.last && { kind: M.last.kind, intents: M.last.intents }, a: a.sm.state, bvy: Math.round(b.vy) };
  // 4 木樁：拼拳不動作（玩家按住 K → 打穿決勝）
  out.dummy = { started: AK.clash(0.9) }; AK.mode('DUMMY'); const log0 = ai.clashLog.length; holdK(true);
  AK.finish(); holdK(false);
  out.dummy.clash = { last: M.last && { kind: M.last.kind, winner: M.last.winner, intents: M.last.intents }, planned: ai.clashLog.length - log0 };
  for (let i = 0; i < 60; i++) AK.step();
  return out;
});
// 5 木樁：站著 4 秒不出招不移動；被打飛還是會受身（新頁面）
await fresh();
await page.evaluate(AI_KIT);
ai6.dummyIdle = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], presses = [];
  const press = ai.press; ai.press = function (x) { presses.push([b.launched ? 'launched' : b.state, x]); return press.apply(this, arguments); };
  AK.place(3000, 3100); AK.mode('DUMMY'); const x0 = b.x;
  let moved = false; for (let i = 0; i < 480; i++) { AK.step(); if (b.move) moved = true; }
  const idle = { presses: presses.length, attacked: moved, dx: Math.round(Math.abs(b.x - x0)), sm: b.sm.state, hold: ai.hold.size };
  // 在空中被往下打飛、高速砸向地面：落地前會按 L 受身（跟其他模式同一段）
  b.y -= 220; b.onGround = false;
  Combat.applyHit(g, a, b, { dmg: 10, kb: 1100, dirX: 0.35, dirY: 0.95, hs: 0.05, grade: 2, tier: 0, melee: true });
  const seen = new Set(); for (let i = 0; i < 240; i++) { AK.step(); seen.add(b.sm.state); }
  ai.press = press;
  return { idle, launchedPresses: presses.filter(p => p[0] === 'launched').map(p => p[1]), seen: [...seen] };
});
// 6 熱血：玩家在遠處按住 K 蓄力 → AI 撿腳邊的石頭朝玩家丟、砸斷蓄力（新頁面，練習場原本的道具先收掉）
await fresh();
await page.evaluate(AI_KIT);
ai6.rock = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], B = g.worldBridge, calls = [], acts = [], rockHits = [];
  for (const q of g.debris.items) q.on = false;
  const orig = {}; for (const k of ['pickupDebris', 'spawnThrownDebris']) { const f = orig[k] = B[k]; B[k] = function (...args) { const r = f.apply(this, args); calls.push({ k, r, by: args[1] }); return r; }; }
  const take = a.takeDebris; a.takeDebris = function (d) { rockHits.push({ t: Math.round(g.time * 1000), owner: d.owner === b ? 'AI' : d.owner ? 'other' : null, state: a.state, sm: a.sm.state }); return take.apply(this, arguments); };
  AK.place(3000, 3320); AK.mode('BRAWLER', 0.99);
  const d = g.debris.interactable({ x: b.x - 10, y: b.y - 12, w: 17, h: 17, sleep: true, mat: 2 });
  g.input.setSource('KeyK', 'heavy', true, GB.ts);
  const t0 = g.time; let charging = 0;
  for (let i = 0; i < 180 && !rockHits.length; i++) { AK.step(); if (a.state === 'chargeHeavy') charging++; if (ai.act && acts.at(-1) !== ai.act) acts.push(ai.act); }
  for (let i = 0; i < 3; i++) AK.step();
  const after = { state: a.state, sm: a.sm.state };
  g.input.setSource('KeyK', 'heavy', false, GB.ts);
  Object.assign(B, orig); a.takeDebris = take;
  return { acts, calls, rockHits, chargingSec: Math.round(charging / 120 * 1000) / 1000, sec: Math.round((g.time - t0) * 1000) / 1000, after, rockWasPicked: calls.some(c => c.k === 'pickupDebris' && c.r && c.by === 1) };
});
// 7 鬼魅：中距離起跳＋二段跳到頭上 S＋K 下砸（meteor）
await fresh();
await page.evaluate(AI_KIT);
ai6.dive = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], acts = [], sms = [];
  AK.place(3000, 3230); AK.mode('PHANTOM', 0.99);
  let meteor = null;
  for (let i = 0; i < 300 && !meteor; i++) {
    AK.step();
    if (ai.act && acts.at(-1) !== ai.act) acts.push(ai.act);
    if (sms.at(-1) !== b.sm.state) sms.push(b.sm.state);
    if (b.move && b.move.id === 'meteor') meteor = { above: Math.round(a.y - b.y), dx: Math.round(Math.abs(b.x - a.x)), onGround: b.onGround };
  }
  return { acts, sms, meteor };
});
// 8 鬼魅：貼身 Q 在玩家背後立牆，接 K 把人打進牆
await fresh();
await page.evaluate(AI_KIT);
ai6.wall = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], acts = [], hits = [];
  const apply = Combat.applyHit; Combat.applyHit = function (g_, att, def, h) { if (att === b && def === a) hits.push({ t: Math.round(g.time * 1000), move: b.move && b.move.id, wallSolid: !!(g.summons[1].at(-1) && g.summons[1].at(-1).solid) }); return apply.apply(this, arguments); };
  AK.place(3000, 3000 + TUNE.trackA.ai.phantomWallGapPx - 4); AK.mode('PHANTOM', 0.99);
  const n0 = g.summons[1].length; let wall = null;
  for (let i = 0; i < 160 && !hits.length; i++) {
    AK.step(); if (ai.act && acts.at(-1) !== ai.act) acts.push(ai.act);
    if (!wall && g.summons[1].length > n0) {
      const cells = g.summons[1].at(-1).cells, xs = cells.map(i => i % C.COLS * C.CELL), body = a.body();
      wall = { t: Math.round(g.time * 1000), n: cells.length, behind: Math.max(...xs) + C.CELL <= body.x, side: Math.sign(xs[0] - a.x) * -Math.sign(b.x - a.x), gapToBack: Math.round(body.x - Math.max(...xs) - C.CELL), cells };
    }
  }
  // 打中之後：人撞上牆（嵌牆或把牆撞壞），不會穿過牆飛到另一邊
  const seen = new Set(); let minX = a.x;
  for (let i = 0; i < 40; i++) { AK.step(); seen.add(a.sm.state); minX = Math.min(minX, a.x); }
  Combat.applyHit = apply;
  if (wall) { wall.broken = wall.cells.filter(i => !g.world.mat[i]).length; wall.left = Math.min(...wall.cells.map(i => i % C.COLS * C.CELL)); wall.right = wall.left + 3 * C.CELL; delete wall.cells; }
  return { acts, wall, hits, seen: [...seen], minX: Math.round(minX) };
});
// 9 鬼魅：玩家按住 L 防禦 → E 抓人（破防）→ 攜帶中 Shift 往最近的牆拖（CarryDashDrag）
await fresh();
await page.evaluate(AI_KIT);
ai6.guard = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], acts = [], pairs = [];
  AK.place(3000, 3050); g.input.setSource('KeyL', 'block', true, GB.ts); AK.mode('PHANTOM', 0.99);
  let guarding = false;
  for (let i = 0; i < 140; i++) {
    AK.step(); if (a.sm.state === 'Guard') guarding = true;
    if (ai.act && acts.at(-1) !== ai.act) acts.push(ai.act);
    const p = b.sm.state + '/' + a.sm.state; if (pairs.at(-1) !== p) pairs.push(p);
  }
  g.input.setSource('KeyL', 'block', false, GB.ts);
  for (let i = 0; i < 200; i++) AK.step();
  return { acts, pairs, guarding, clean: { holder: b.grabTarget === null, victim: a.grabbedBy === null, ghost: a.ghost } };
});
const A6 = ai6, P6 = A6.tune.P, T6 = (t, at) => t !== null && t >= at - 1e-9 && t <= at + 2 / 120;
check(A6.select.options.join() === 'BRAWLER,PHANTOM,DUMMY' && A6.select.initial === 'BRAWLER' && A6.select.after.mode === 'PHANTOM' && A6.select.after.aiMode === 'PHANTOM' && A6.select.after.reset,
  'Debug「AI 模式」：三個選項、預設熱血對轟，切換即時生效並重置 AI', A6.select);
const BR = A6.brawler;
check(BR.started && T6(BR.tellAt, P6.clashTellDelaySec) && BR.plan.act === 'PUSH' && BR.plan.why === 'habit' && BR.end.last && BR.end.last.kind === 'DECISIVE' && BR.end.last.winner === 1 && BR.end.last.intents.join() === 'NONE,PUSH',
  '熱血真拼拳：0.06 秒就按住 K 硬頂（看得懂），玩家沒反應就被打穿決勝', BR);
const PH = A6.phantom;
check(PH.started && T6(PH.tellAt, P6.clashTellDelaySec) && PH.feintAt !== null && PH.feintAt >= P6.phantomFeintAtSec - 1e-9 && PH.feintAt <= P6.phantomFeintAtSec + 2 / 120 && PH.plan.tend === 'PULL' && PH.plan.feint && PH.end.last.kind === 'PULL_AWAY' && PH.end.last.intents.join() === 'PUSH,PULL' && PH.end.a === 'ClashRecoil' && PH.end.bvy < 0,
  '鬼魅真拼拳：先裝硬頂、0.14 秒改 Space 拉開（假動作），玩家照第一眼硬頂就撲空、AI 跳走', PH);
const DM = A6.dummy.clash;
check(A6.dummy.started && DM.planned === 0 && DM.last && DM.last.kind === 'DECISIVE' && DM.last.winner === 0 && DM.last.intents.join() === 'PUSH,NONE',
  '木樁拼拳不動作：玩家按住 K 就打穿決勝', A6.dummy);
const DI = A6.dummyIdle;
check(DI.idle.presses === 0 && !DI.idle.attacked && DI.idle.dx <= 2 && DI.idle.hold === 0 && DI.launchedPresses.length >= 1 && DI.launchedPresses.every(x => x === 'block'),
  '木樁：站 4 秒不出招不移動；被打飛還是會按 L 受身', DI);
const RK = A6.rock, RH = RK.rockHits[0] || {};
check(RK.acts.join().startsWith('pickRock,throwAtCharge') && RK.rockWasPicked && RK.calls.some(c => c.k === 'spawnThrownDebris' && c.r === true && c.by === 1) && RH.owner === 'AI' && RH.state === 'chargeHeavy' && RK.after.state !== 'chargeHeavy',
  '熱血：玩家遠處蓄力 → AI 撿石頭（場景橋接）朝玩家丟，砸中、蓄力被打斷', RK);
const DV = A6.dive;
check(DV.acts.join().startsWith('leap,dive') && DV.sms.includes('Jump') && DV.sms.includes('DoubleJump') && DV.meteor && DV.meteor.above > 40 && DV.meteor.dx < P6.phantomDiveRangePx + 30 && !DV.meteor.onGround,
  '鬼魅：中距離起跳＋二段跳到玩家頭上，S＋K 下砸（meteor）', DV);
const WL = A6.wall;
check(WL.acts[0] === 'wallSlam' && WL.wall && WL.wall.n === 27 && WL.wall.behind && WL.wall.side === 1 && WL.wall.gapToBack >= 0 && WL.wall.gapToBack <= 32 && WL.hits.length >= 1 && WL.hits[0].move === 'heavy' && WL.hits[0].wallSolid && WL.seen.includes('LaunchFly') && WL.minX - 14 > WL.wall.left && (WL.wall.broken > 0 || WL.seen.includes('WallEmbedded') || WL.minX - 14 >= WL.wall.right - 2),
  '鬼魅：貼身 Q 在玩家背後立牆（不蓋到人、叫完站定），等牆長好才揮 K，把人打飛撞上牆（撞壞／嵌牆／擋住，沒穿到另一邊）', WL);
const GD = A6.guard;
check(GD.guarding && GD.acts[0] === 'guardGrab' && GD.pairs.includes('CarryOpponent/Grabbed') && GD.pairs.includes('CarryDashDrag/Grabbed') && GD.clean.holder && GD.clean.victim && !GD.clean.ghost,
  '鬼魅：玩家防禦 → E 抓人破防、攜帶中 Shift 拖行（刷牆），最後雙方引用乾淨', GD);

// ===================== V4.4 C7：臨界擊潰／無限沙盒 =====================
legacyWave = true;
// 練習場＝無限沙盒（永遠不倒）；臨界擊潰：hp 打到 0 進臨界，只有吃滿蓄／灌籃／拼拳決勝會終結，3 秒後直接下一局、記勝場
const CRIT_KIT = () => {
  const g = BTL, [a, b] = g.fighters;
  window.CR = {
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); },
    steps(n) { for (let i = 0; i < n; i++) this.step(); },
    place(ax = 3000, bx = 3040) { GB.place(ax, bx); GB.run(g.input.bufferMs + 10); a.facing = 1; b.facing = -1; b.invuln = 0; },
    rule(m) { const s = document.querySelector('#dMatch'); s.value = m; s.dispatchEvent(new Event('change')); },
    fins: [], imps: [],
    listen() { g.bus.on('FINISHER_TRIGGER', e => this.fins.push(e)); g.bus.on('IMPACT_EVENT', e => this.imps.push(e)); },
    // 真的按住 K 蓄到「滿蓄」（蓄力等級 ≥ HEAVY 衝擊波門檻 0.8；曲線只會逼近上限，0.8 要按 3.4 秒）再放開，推進到打中或 0.6 秒
    fullCharge() {
      const FULL = TUNE.chargeAndShockwave.shockwaveHeavyThreshold;
      g.input.setSource('KeyK', 'heavy', true, GB.ts);
      for (let i = 0; i < 600 && !(a.state === 'chargeHeavy' && a.charge / C.CHARGE.CAP[a.tier] >= FULL); i++) this.step();
      const level = a.charge / C.CHARGE.CAP[a.tier];
      g.input.setSource('KeyK', 'heavy', false, GB.ts);
      const hp = b.hp; let hs = 0;
      for (let i = 0; i < 72 && !(a.move && a.move.hitAny) && b.hp === hp && !b.ko; i++) { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); hs = g.hitstopT; }
      return { level: Math.round(level * 1000) / 1000, hitstopFrames: Math.round(hs * 60) };
    },
  };
};
await fresh();
await page.evaluate(CRIT_KIT);
const crit7 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = { full: TUNE.chargeAndShockwave.shockwaveHeavyThreshold };
  CR.listen();
  const sel = document.querySelector('#dMatch');
  out.rule = { options: [...sel.options].map(o => o.value), practice: g.matchMode, select: sel.value };
  // 1 無限沙盒：hp 1 吃滿蓄 → hp 0、damageLevel 1，不倒、沒有終結；撞牆傷害也打不倒
  CR.place(); b.hp = 1; const s1 = CR.fullCharge();
  out.sandbox = { ...s1, hp: b.hp, dl: b.damageLevel, ko: b.ko, mode: g.mode, fins: CR.fins.length, crit: Critical.isCritical(b) };
  b.hp = 5; b.lastImpact = -Infinity; b.impactDamage(5000, false); out.sandbox.wall = { hp: b.hp, ko: b.ko };
  CR.steps(120);
  // 2 切成臨界擊潰：hp 打到 0 進臨界（提示一次、不倒），之後的輕拳、撞牆都打不倒
  CR.rule('CRITICAL'); out.rule.after = g.matchMode;
  CR.place(); b.hp = 60; const banner0 = g.fx.banner;
  Combat.applyHit(g, a, b, { dmg: 80, kb: 300, dirX: 1, dirY: 0, hs: 0.05, grade: 1, tier: 0, melee: true });
  out.enter = { hp: b.hp, dl: b.damageLevel, crit: Critical.isCritical(b), ko: b.ko, banner: g.fx.banner !== banner0 && g.fx.banner && g.fx.banner.big };
  for (let i = 0; i < 6; i++) { CR.place(); b.hp = 0; a.startMove('jab'); for (let k = 0; k < 40 && !(a.move && a.move.hitAny); k++) CR.step(); }
  b.lastImpact = -Infinity; b.impactDamage(5000, false);
  out.enter.after = { ko: b.ko, crit: Critical.isCritical(b), mode: g.mode, fins: CR.fins.length };
  // 3 臨界中滿蓄被擋下（對手按住 L）：不算「吃到」
  CR.place(); b.hp = 0; g.dbg.action = 'block'; CR.steps(20);
  const blocked = CR.fullCharge();
  out.blocked = { ...blocked, defense: b.lastDefense, ko: b.ko, fins: CR.fins.length, crit: Critical.isCritical(b) };
  g.dbg.action = ''; g.ai[1].reset(); CR.steps(60);
  // 4 臨界中吃滿蓄（真的按住 K）：CRITICAL_CHARGE 終結、20 幀、穿透 ≥ 4、KO
  CR.place(); b.hp = 0; const f0 = CR.fins.length, i0 = CR.imps.length;
  const full = CR.fullCharge(), imp = CR.imps.slice(i0).find(e => e.entityId === 1 && e.sourceId === 0);
  out.charge = { ...full, fins: CR.fins.slice(f0).map(e => ({ kind: e.kind, src: e.sourceId, tgt: e.targetId, frames: e.hitstopFrames })), ko: b.ko, mode: g.mode, winner: g.winner && g.winner.idx,
    impHitstop: imp && imp.hitstopFrames, pen: imp && imp.penetration, speed: Math.round(Math.hypot(b.vx, b.vy)) };
  // 5 終結後 3 秒（真實時間）直接下一局：贏的記一勝、hp 回滿、雙方歸位、先 intro 再開打
  const t0 = GB.ts; let ko29 = null;
  while (g.mode === 'ko' && GB.ts - t0 < 5000) { GB.frame(); if (ko29 === null && GB.ts - t0 >= 2900) ko29 = g.mode; }
  out.next = { ms: Math.round(GB.ts - t0), stillKoAt29: ko29, mode: g.mode, wins: [...g.wins], round: g.round, hp: [a.hp, b.hp], dl: [a.damageLevel, b.damageLevel], ko: [a.ko, b.ko],
    x: [Math.round(a.x), Math.round(b.x)], lock: g.inputLock, banner: g.fx.banner && g.fx.banner.big };
  GB.run(1400); out.next.fight = g.mode;
  return out;
});
// 6 灌籃終結、拼拳決勝終結（新頁面）
await fresh();
await page.evaluate(GRAB_KIT);
await page.evaluate(CRIT_KIT);
Object.assign(crit7, await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, I = g.input, out = {};
  CR.listen(); CR.rule('CRITICAL');
  // 灌籃：攜帶中 S＋E
  GK.bind(); b.hp = 0; const f0 = CR.fins.length;
  I.setSource('KeyS', 'down', true, GB.ts); a.throwFighter(); I.setSource('KeyS', 'down', false, GB.ts);
  out.dunk = { fins: CR.fins.slice(f0).map(e => e.kind), ko: b.ko, mode: g.mode, winner: g.winner && g.winner.idx };
  // 等下一局開打，再來一場拼拳：B 在臨界，A 在微時停按住 K 硬頂、B 沒反應 → 打穿＝CRITICAL_CLASH，事件只送一次（D3 物理拼拳）
  const t0 = GB.ts; while (g.mode !== 'fight' && GB.ts - t0 < 8000) GB.frame();
  out.dunk.nextWins = [...g.wins];
  GB.arena(); CR.rule('CRITICAL');
  GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
  a.startMove('heavy', { charge: 0.9 }); b.startMove('heavy', { charge: 0.9 });
  for (let i = 0; i < 40 && !M.active; i++) CR.step();
  out.clash = { started: !!M.active }; b.hp = 0; const f1 = CR.fins.length;
  I.setSource('KeyK', 'heavy', true, GB.ts);
  for (let i = 0; i < 60 && M.active; i++) CR.step();
  I.setSource('KeyK', 'heavy', false, GB.ts);
  Object.assign(out.clash, { fins: CR.fins.slice(f1).map(e => e.kind), lastKind: M.last && M.last.finisherKind, ko: b.ko, mode: g.mode });
  return out;
}));
const R7 = crit7;
check(R7.rule.options.join() === 'CRITICAL,SANDBOX' && R7.rule.practice === 'SANDBOX' && R7.rule.select === 'SANDBOX' && R7.rule.after === 'CRITICAL',
  'Debug「比賽規則」：練習場預設無限沙盒，可即時切成臨界擊潰', R7.rule);
check(R7.sandbox.level >= R7.full && R7.sandbox.hp === 0 && R7.sandbox.dl === 1 && !R7.sandbox.ko && !R7.sandbox.crit && R7.sandbox.mode === 'fight' && R7.sandbox.fins === 0 && R7.sandbox.wall.hp === 0 && !R7.sandbox.wall.ko,
  '無限沙盒：hp 1 吃滿蓄也不倒（damageLevel 1、沒有終結），撞牆也打不倒', R7.sandbox);
check(R7.enter.hp === 0 && R7.enter.dl === 1 && R7.enter.crit && !R7.enter.ko && R7.enter.banner === '臨界！' && !R7.enter.after.ko && R7.enter.after.crit && R7.enter.after.mode === 'fight' && R7.enter.after.fins === 0,
  '臨界擊潰：hp 打到 0 進臨界（提示、不倒），之後輕拳、撞牆都打不倒', R7.enter);
check(R7.blocked.level >= R7.full && R7.blocked.defense && R7.blocked.defense.includes('格擋') && !R7.blocked.ko && R7.blocked.fins === 0 && R7.blocked.crit,
  '臨界中滿蓄被 L 擋下：不算吃到，不會終結', R7.blocked);
const RC = R7.charge;
check(RC.level >= R7.full && RC.fins.length === 1 && RC.fins[0].kind === 'CRITICAL_CHARGE' && RC.fins[0].src === 0 && RC.fins[0].tgt === 1 && RC.fins[0].frames === 20 && RC.hitstopFrames === 20 && RC.impHitstop === 20 && RC.pen >= 4 && RC.ko && RC.mode === 'ko' && RC.winner === 0,
  '臨界中吃滿蓄（真的按住 K）：CRITICAL_CHARGE 終結一次、實際頓幀 20 幀、穿透 ≥ 4、KO', RC);
const RN = R7.next;
check(Math.abs(RN.ms - 3000) <= 10 && RN.stillKoAt29 === 'ko' && RN.mode === 'intro' && RN.wins.join() === '1,0' && RN.round === 2 && RN.hp.every(h => h === 3000) && RN.dl.every(d => d === 0) && RN.ko.every(k => !k) && RN.x.join() === '2880,3200' && RN.lock && RN.banner === '第 2 戰' && RN.fight === 'fight',
  '終結後 3 秒直接下一局：勝場 1－0、hp 回滿（damageLevel 0）、雙方歸位，intro 後開打', RN);
check(R7.dunk.fins.join() === 'CRITICAL_DUNK' && R7.dunk.ko && R7.dunk.mode === 'ko' && R7.dunk.winner === 0 && R7.dunk.nextWins.join() === '1,0',
  '臨界中被灌籃（攜帶中 S＋E）：CRITICAL_DUNK 終結、KO、下一局記勝', R7.dunk);
check(R7.clash.started && R7.clash.fins.join() === 'CRITICAL_CLASH' && R7.clash.lastKind === 'CRITICAL_CLASH' && R7.clash.ko && R7.clash.mode === 'ko',
  '臨界中輸掉拼拳決勝：CRITICAL_CLASH 終結（事件只送一次）、KO', R7.clash);

legacyWave = false;
// ===================== 回歸：被打過的人站在地上，過了免疫時間就要抓得到（真的按 E） =====================
// 以前 land() 站在地上每步都把抓取免疫重設成 0.5 秒：對手被打過一次就永遠抓不到（正式站對 AI 按 30 次 E 只抓到 1 次）
await fresh();
const regrab = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  GB.place(3000, 3040); a.facing = 1; b.facing = -1;
  Combat.applyHit(g, a, b, { dmg: 20, kb: 200, dirX: 1, dirY: 0, hs: 0.03, grade: 0, tier: 0, melee: true });
  GB.run(1500);   // 硬直、落地、免疫都過完
  b.x = a.x + 40; b.vx = 0; a.facing = 1;   // 走回貼身
  out.standing = { state: b.state, onGround: b.onGround };
  out.immunityLeft = Math.round((b.grabSafe - g.time) * 1000);
  GB.run(200); out.immunityLater = Math.round((b.grabSafe - g.time) * 1000);
  GB.tap('KeyE', 'object'); GB.run(250);
  out.after = { a: a.sm.state, b: b.sm.state, target: a.grabTarget === b };
  return out;
});
check(regrab.immunityLeft <= 0 && regrab.immunityLater <= 0 && regrab.after.target && regrab.after.b === 'Grabbed',
  '回歸：被打過、已經站穩的對手，抓取免疫不會每步重設，真的按 E 抓得到', regrab);

// ===================== 物理參數表：彈射 Ricochet（px × 0.88） =====================
await fresh();
const ric = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {}, R = TUNE.trackA.ricochet;
  const wall = x => { const col = Math.floor(x / C.CELL), row = Math.floor((b.y - 1) / C.CELL); for (let c = col; c < col + 2; c++) for (let r = row - 10; r <= row; r++) g.world.place(c, r, 1); return col * C.CELL; };
  // 1 真的出短按 K 把木樁打進牆：第一下一定彈回（不嵌牆），速度 ≤ 反彈上限、補向上初速、撞牆壓扁
  GB.place(2400, 2440); a.facing = 1; b.facing = -1; const wx = wall(2560);
  a.startMove('heavy'); let hitV = 0, back = null;
  for (let i = 0; i < 300 && !back; i++) { GB.frame(); if (b.launched) hitV = Math.max(hitV, b.vx); if (b.wallAt > 0 && g.time - b.wallAt < 0.02) back = { vx: b.vx, vy: b.vy, bounces: b.bounces, sm: b.sm.state, sq: b.renderState().squashX }; }
  out.wall = { hitV: Math.round(hitV), back, wx };
  // 2 高速下砸撞地（1450 × 0.88＝1276）：反彈鎖在 792
  GB.arena(); GB.place(2400, 3000); Object.assign(b, { y: b.y - 200, vx: 0, vy: 1276, onGround: false, launched: true, launchT: 1, hitstun: 1, state: 'launched', bounces: 0 });
  let gb = null; for (let i = 0; i < 120 && !gb; i++) { const vy = b.vy; GB.frame(); if (vy > 0 && b.vy < 0) gb = { vy: Math.round(b.vy), bounces: b.bounces }; }
  out.ground = gb;
  // 3 受身鎖：高速撞牆（≥ 572、還沒彈 2 次）按 L 也受不了身；慢速可以
  const techAt = (vx, bounces) => {
    GB.arena(); GB.place(2400, 2440); const w2 = wall(2560);
    Object.assign(b, { x: w2 - 60, vx, vy: 0, onGround: false, launched: true, launchT: 1, hitstun: 1, state: 'launched', bounces, invuln: 0 });
    let r = null; for (let i = 0; i < 60 && !r; i++) { b.techInputTime = g.time; GB.frame(); if (b.wallAt > 0 && g.time - b.wallAt < 0.02 || !b.launched) r = { launched: b.launched, state: b.state, invuln: b.invuln > 0 }; }
    return r;
  };
  out.techFast = techAt(1000, 0); out.techSlow = techAt(450, 0); out.techAfter2 = techAt(1000, 2);
  out.R = { maxBounce: R.maxBounceSpeed, lift: R.wallLiftVy, wallSq: TUNE.trackA.render.wallSquashX };
  return out;
});
check(ric.wall.back && ric.wall.back.vx < 0 && ric.wall.back.bounces === 1 && ric.wall.back.sm !== 'WallEmbedded' && -ric.wall.back.vx <= ric.R.maxBounce && ric.wall.back.vy <= ric.R.lift + 1 && ric.wall.back.sq < 1,
  '彈射：短按 K 把人打進牆＝第一下彈回（不嵌牆），速度 ≤ 792、補向上初速、撞牆瞬間壓扁', ric.wall);
check(ric.ground && ric.ground.vy === -ric.R.maxBounce && ric.ground.bounces === 1, '彈射：1276 px/s 下砸撞地彈起，反彈鎖在 792', ric.ground);
check(ric.techFast && ric.techFast.launched && ric.techSlow && !ric.techSlow.launched && ric.techSlow.invuln && ric.techAfter2 && !ric.techAfter2.launched,
  '受身鎖：1000 px/s 撞牆按 L 受不了身；450 px/s 可以；已經彈 2 次也可以', { fast: ric.techFast, slow: ric.techSlow, after2: ric.techAfter2 });

// ===================== V4.4 定稿 D1：彈反 80 ms、L 優先序、抓取前搖可被 J 打斷 =====================
await fresh();
const d1 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input, out = { window: Math.round(C.DEFENSE.COUNTER * 1000), perfect: Math.round(C.DEFENSE.PERFECT * 1000) };
  const setup = () => { GB.place(3000, 3060); a.facing = 1; b.facing = -1; b.invuln = 0; a.invuln = 0; GB.run(g.input.bufferMs + 10); };
  // 先量木樁的快攻幾毫秒後打到人（玩家不防）
  // 用重擊（前搖夠長），才量得到「打到前 120 ms 就按著」
  setup(); const t0 = GB.ts, hp0 = a.hp; b.startMove('heavy');
  while (a.hp === hp0 && GB.ts - t0 < 800) GB.frame();
  out.hitMs = Math.round(GB.ts - t0);
  // 在打到前 leadMs 按下 L（真的按鍵，按住）
  const guard = leadMs => {
    setup(); const p0 = a.stats.parries; let pressed = false;
    // 提早量比前搖還長：先按住 L，等到「打到前 leadMs」那一刻才讓木樁出招
    if (leadMs > out.hitMs) { I.setSource('KeyL', 'block', true, GB.ts); pressed = true; const w = GB.ts; while (GB.ts - w < leadMs - out.hitMs) GB.frame(); }
    const t = GB.ts; b.startMove('heavy');
    for (let i = 0; i < 200 && b.move; i++) { if (!pressed && GB.ts - t >= out.hitMs - leadMs) { I.setSource('KeyL', 'block', true, GB.ts); pressed = true; } GB.frame(); }
    const r = { lead: leadMs, parry: a.stats.parries - p0, defense: a.lastDefense, delayMs: Math.round(a.lastGuardDelta * 1000) };
    I.setSource('KeyL', 'block', false, GB.ts); GB.run(300); return r;
  };
  out.at40 = guard(40); out.at70 = guard(70); out.at150 = guard(150);
  // L 優先序：近身地面 S+L＝微閃避；近身但在空中 S+L＝八方向衝刺往下（OVERDRIVE IMPACT：L／Shift 合併，空中方向＋L＝衝刺）；方向＋L＝閃避；原地 L＝格擋
  const press = (keys) => { for (const [code, act] of keys) I.setSource(code, act, true, GB.ts); GB.frame(); GB.tap('KeyL', 'block'); GB.frame(); const r = { state: a.state, micro: !!a.microDodge, vy: Math.round(a.vy) }; for (const [code, act] of keys) I.setSource(code, act, false, GB.ts); GB.run(400); return r; };
  setup(); out.groundSL = press([['KeyS', 'down']]);
  setup(); a.y -= 120; a.onGround = false; a.vy = 0; a.setState('air'); out.airSL = press([['KeyS', 'down']]);
  setup(); out.dL = press([['KeyA', 'left']]);
  setup(); GB.tap('KeyL', 'block'); GB.frame(); out.L = { state: a.state }; GB.run(300);
  // 擊飛中按 L：先算受身準備（不會變成閃避或格擋）
  setup(); Combat.applyHit(g, b, a, { dmg: 10, kb: 1400, dirX: -1, dirY: -0.6, hs: 0.03, grade: 1, tier: 0, melee: true }); GB.run(60);
  I.setSource('KeyA', 'left', true, GB.ts); GB.tap('KeyL', 'block'); GB.frame(); I.setSource('KeyA', 'left', false, GB.ts);
  out.launchedL = { state: a.state, techArmed: a.techLock > 0 };
  // 抓取前搖可被 J 打斷：玩家按 E 同一刻木樁出快攻（快攻 0.07 秒出判定，比抓取前搖 5 幀＝0.083 秒早）
  GB.arena(); GB.place(3000, 3040); a.facing = 1; b.facing = -1; GB.run(g.input.bufferMs + 10);
  b.startMove('jab'); GB.tap('KeyE', 'object'); GB.run(400);
  out.grabCut = { a: a.sm.state, b: b.sm.state, target: !!a.grabTarget, hit: a.combo > 0 || a.state === 'hitstun' || C.HP - a.hp > 0 };
  return out;
});
check(d1.window === 80 && d1.perfect === 80, 'D1：彈反窗口 80 ms（彈反＝完美格擋，合併成一個）', d1);
check(d1.at40.parry === 1 && d1.at70.parry === 1 && d1.at150.parry === 0 && d1.at150.defense === '格擋' && d1.at150.delayMs > 80,
  'D1：被打前 40／70 ms 按 L＝彈反；150 ms 前就按著＝普通格擋', { hitMs: d1.hitMs, at40: d1.at40, at70: d1.at70, at150: d1.at150 });
check(d1.groundSL.state === 'dodge' && d1.groundSL.micro && d1.airSL.state === 'dash' && d1.airSL.vy > 0 && d1.dL.state === 'dodge' && !d1.dL.micro && d1.L.state === 'block' && d1.launchedL.state === 'launched' && d1.launchedL.techArmed,
  'D1：L 優先序——擊飛中＝受身、近身地面 S+L＝微閃避（空中 S+L＝往下衝刺）、方向＋L＝閃避、原地 L＝格擋', d1);
check(!d1.grabCut.target && d1.grabCut.b !== 'Grabbed' && d1.grabCut.hit, 'D1：抓取 5 幀前搖中被快攻打到＝抓取取消', d1.grabCut);

// ===================== V4.4 C8：CharacterRenderState＋渲染插槽 =====================
// 21 個欄位每一步都過合約驗證；頓幀層照命中分層、抖動被打的人全量；跳躍拉長、落地壓扁；拼拳架勢／勝負姿勢；攜帶／被抓；插槽（角色、特效）接線與出錯保護
await fresh();
await page.evaluate(GRAB_KIT);
await page.evaluate(CRIT_KIT);
const rs8 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, M = g.clashManager, I = g.input, out = {};
  const rs = f => f.renderState();
  const bad = [], seen = new Set();
  let samples = 0;
  const audit = () => { for (const f of g.fighters) { const s = rs(f); samples++; seen.add(s.animState);
    const p = V44.validateRenderState(s); if (Object.keys(s).length !== 21 || !Object.isFrozen(s)) p.push('欄位數或凍結不對');
    if (p.length && bad.length < 5) bad.push({ idx: f.idx, sm: f.sm.state, st: f.state, p }); } };
  // 1 雙方都交給 AI 打 25 秒（模擬時間），每一步兩個人的渲染狀態都驗一次
  GB.arena(); g.dbg.auto = true; g.dbg.ai = true; g.matchMode = V44.MATCH_MODE.SANDBOX;
  for (let i = 0; i < 25 * 120; i++) { GB.frame(); audit(); }
  out.soak = { samples, bad, seen: [...seen].sort() };
  g.dbg.auto = false; g.dbg.ai = false; GB.arena();
  // 2 頓幀層：輕拳命中 → LIGHT（被打的全量抖、出手的一半）；頓幀結束 → NONE
  const hitWith = (id, o) => { CR.place(); a.startMove(id, o); for (let k = 0; k < 60 && !(a.move && a.move.hitAny); k++) CR.step(); return { def: rs(b), att: rs(a), sec: g.hitstopT }; };
  const J = hitWith('jab');
  out.jab = { tier: J.def.hitstopTier, on: J.def.isHitstop, defJ: J.def.hitstopJitter, attJ: J.att.hitstopJitter, attTier: J.att.hitstopTier, frames: Math.round(J.sec * 60), anim: J.def.animState };
  CR.step(); out.jab.after = { on: rs(b).isHitstop, tier: rs(b).hitstopTier, j: rs(b).hitstopJitter };
  const H = hitWith('heavy');
  out.heavy = { tier: H.def.hitstopTier, frames: Math.round(H.sec * 60), defJ: H.def.hitstopJitter };
  // 臨界中吃滿蓄 → FINISHER（20 幀、抖最大）
  CR.rule('CRITICAL'); CR.place(); b.hp = 0; const full = CR.fullCharge();
  out.fin = { ...full, tier: rs(b).hitstopTier, j: rs(b).hitstopJitter, ko: b.ko, anim: rs(b).animState, dl: rs(b).damageLevel };
  GB.arena();
  // 3 跳躍：起跳拉長（JUMP_RISE）→ 下落（JUMP_FALL）→ 落地當下壓扁、landSquashSec 後回 1
  CR.place(3000, 3600); I.setSource('Space', 'jump', true, GB.ts);
  const jump = { rise: null, fall: null, land: null, back: null, path: [] };
  for (let i = 0; i < 240; i++) {
    CR.step(); const s = rs(a);
    if (jump.path[jump.path.length - 1] !== s.animState) jump.path.push(s.animState);
    if (!jump.rise && s.animState === 'JUMP_RISE') jump.rise = { sy: s.squashY, sx: s.squashX, n: s.stateNormalized };
    if (!jump.fall && s.animState === 'JUMP_FALL' && s.vy > 600) jump.fall = { sy: s.squashY, n: s.stateNormalized };
    if (jump.rise && !jump.land && a.onGround) { jump.land = { sy: s.squashY, sx: s.squashX, anim: s.animState, sp: Math.round(a.landSp) }; break; }
  }
  I.setSource('Space', 'jump', false, GB.ts);
  for (let i = 0; i < Math.ceil(TUNE.trackA.render.landSquashSec * 120) + 2; i++) CR.step();
  jump.back = { sy: rs(a).squashY, sx: rs(a).squashX };
  out.jump = jump;
  // 4 蓄力：按住 K → CHARGE_HOLD，chargeLevel＝蓄力等級、stateNormalized 跟著走；放開 → ATTACK_HEAVY，進度一路往上
  CR.place(3000, 3600); I.setSource('KeyK', 'heavy', true, GB.ts); CR.steps(90);
  const c1 = rs(a); out.charge = { anim: c1.animState, level: c1.chargeLevel, expect: a.charge / C.CHARGE.CAP[a.tier], norm: c1.stateNormalized, aim: c1.aimAngle };
  I.setSource('KeyK', 'heavy', false, GB.ts); const prog = [];
  for (let i = 0; i < 80 && a.state !== 'attack'; i++) CR.step();
  for (let i = 0; i < 80 && a.state === 'attack'; i++) { const s = rs(a); prog.push({ a: s.animState, n: s.stateNormalized, c: s.chargeLevel, m: a.move.level }); CR.step(); }
  out.charge.attack = { anims: [...new Set(prog.map(p => p.a))], mono: prog.every((p, i) => !i || p.n >= prog[i - 1].n), first: prog[0], last: prog[prog.length - 1], n: prog.length };
  // 5 瞄準角：按住 A → 朝左（π）；按住 W → 朝上（−π／2）；沒按 → 面向
  CR.place(3000, 3600); a.facing = 1; out.aim = { none: rs(a).aimAngle };
  I.setSource('KeyA', 'left', true, GB.ts); out.aim.left = rs(a).aimAngle; I.setSource('KeyA', 'left', false, GB.ts);
  I.setSource('KeyW', 'up', true, GB.ts); out.aim.up = rs(a).aimAngle; I.setSource('KeyW', 'up', false, GB.ts);
  // 6 拼拳（D3 物理拼拳）：進場 CLASH_IDLE（clashRound 1、動能一樣＝優勢 0）；A 按住 K → CLASH_TELL_POWER；B 選拉開 → CLASH_TELL_SPEED；
  //   進度＝微時停時間 ÷ 0.35 秒；結算後 A 撲空（ClashRecoil）→ CLASH_LOSE_STAGGER、clashRound 回 0
  GB.arena(); GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
  a.startMove('heavy', { charge: 0.9 }); b.startMove('heavy', { charge: 0.9 });
  for (let i = 0; i < 40 && !M.active; i++) CR.step();
  const pick = f => { const s = rs(f); return { anim: s.animState, round: s.clashRound, adv: s.clashAdvantage, tell: s.clashTell, n: s.stateNormalized }; };
  out.clash = { start: [pick(a), pick(b)] };
  M.pull(b, 'jump', 1); out.clash.bTell = pick(b);
  I.setSource('KeyK', 'heavy', true, GB.ts); CR.step(); out.clash.aTell = pick(a);
  const ns = []; for (let i = 0; i < 160 && M.active; i++) { ns.push(pick(a).n); CR.step(); }
  I.setSource('KeyK', 'heavy', false, GB.ts);
  out.clash.mono = ns.every((n, i) => !i || n >= ns[i - 1]) && ns.length > 5; out.clash.end = [pick(a), pick(b)];
  // 7 攜帶／被抓：CARRY_MOVE ↔ GRABBED，同一個進度、越抓越接近 1；按 Shift 拖行 → CARRY_DASH_DRAG
  GB.arena(); GK.bind(); const g1 = [rs(a), rs(b)]; CR.steps(30); const g2 = [rs(a), rs(b)];
  out.grab = { a: g1[0].animState, b: g1[1].animState, n1: [g1[0].stateNormalized, g1[1].stateNormalized], n2: [g2[0].stateNormalized, g2[1].stateNormalized] };
  I.setSource('KeyD', 'right', true, GB.ts); GB.tap('ShiftLeft', 'dash'); CR.step(); out.grab.drag = rs(a).animState; I.setSource('KeyD', 'right', false, GB.ts);
  return out;
});
// 8 渲染插槽：真的畫一張圖（renderer.draw），看插槽有沒有被叫到、拿到什麼、回傳 true／false／丟錯的結果
const slot8 = await page.evaluate(() => {
  const g = BTL, R = g.renderer, out = {};
  GB.arena(); GB.place(3000, 3200);
  const orig = R.drawFighterFull; let skeleton = 0;
  R.drawFighterFull = function (...x) { skeleton++; return orig.apply(this, x); };
  const calls = [], vfx = [];
  const draw = () => { skeleton = 0; calls.length = 0; vfx.length = 0; R.draw(1 / 60); };
  // 製作人實測後用回原本角色：主遊戲預設不接 Track B 作畫（?art=1 才接）＝插槽空、兩個角色都畫骨架、沒有錯誤
  const errs0 = [], ce0 = console.error; console.error = (...x) => errs0.push(String(x[0]));
  const art = V44.characterRenderer; draw(); out.art = { installed: typeof art === 'function', skeleton, still: V44.characterRenderer === art, errs: errs0.length };
  console.error = ce0;
  V44.registerCharacterRenderer(null);   // 下面測插槽本身：先拔掉，從「沒註冊」開始
  out.none = (draw(), { skeleton, calls: calls.length, slot: V44.characterRenderer });
  let ret = true;
  V44.registerCharacterRenderer((ctx, s, view) => { calls.push({ id: s.id, ok: V44.validateRenderState(s).length === 0 && Object.isFrozen(s), view: Object.keys(view).sort().join(), fighter: view.fighter === g.fighters[s.id], scale: view.scale > 0, time: view.time === g.time, ctx: typeof ctx.fillRect }); return ret; });
  V44.registerVfxRenderer((ctx, view) => { vfx.push({ fighter: view.fighter, keys: Object.keys(view).sort().join() }); });
  draw(); out.yes = { skeleton, calls: calls.map(c => ({ ...c })), vfx: vfx.map(v => ({ ...v })) };
  ret = false; draw(); out.no = { skeleton, calls: calls.length, vfx: vfx.length };
  // 插槽丟錯：記一次錯誤、拔掉改回骨架；下一張照常
  const errs = [], ce = console.error; console.error = (...x) => errs.push(String(x[0]));
  V44.registerCharacterRenderer(() => { throw new Error('壞掉的插槽'); });
  V44.registerVfxRenderer(() => { throw new Error('壞掉的特效'); });
  try { draw(); out.throws = { skeleton, errs: [...errs], charSlot: V44.characterRenderer, vfxSlot: V44.vfxRenderer }; draw(); out.throws.next = { skeleton, errs: errs.length }; }
  finally { console.error = ce; R.drawFighterFull = orig; V44.registerCharacterRenderer(null); V44.registerVfxRenderer(null); }
  return out;
});
const S8 = rs8.soak, ALL31 = await page.evaluate(() => Object.keys(V44.ANIM_STATES).length);
check(S8.samples >= 6000 && S8.bad.length === 0 && S8.seen.length >= 8,
  'CharacterRenderState：雙方交給 AI 打 25 秒，每一步兩人 21 個欄位都過合約驗證（凍結、範圍、列舉）', { samples: S8.samples, bad: S8.bad, seen: S8.seen, of: ALL31 });
const JB = rs8.jab, T8 = await page.evaluate(() => TUNE.trackA.render), JX = T8.hitstopJitterPx;
check(JB.on && JB.tier === 'LIGHT' && JB.attTier === 'LIGHT' && JB.defJ === JX.LIGHT && JB.attJ === JX.LIGHT * T8.hitstopJitterOtherScale && JB.anim === 'HITSTUN' && !JB.after.on && JB.after.tier === 'NONE' && JB.after.j === 0,
  '頓幀層：輕拳命中 LIGHT（被打的人全量抖、出手的一半），頓幀結束回 NONE', JB);
check(rs8.heavy.tier === 'HEAVY' && rs8.heavy.defJ === JX.HEAVY, '頓幀層：重擊命中 HEAVY', rs8.heavy);
check(rs8.fin.tier === 'FINISHER' && rs8.fin.j === JX.FINISHER && rs8.fin.hitstopFrames === 20 && rs8.fin.ko && rs8.fin.dl === 1,
  '頓幀層：臨界終結 FINISHER（20 幀、抖最大），damageLevel 1', rs8.fin);
const JP = rs8.jump;
check(JP.rise && JP.rise.sy > 1 && Math.abs(JP.rise.sx * JP.rise.sy - 1) < 1e-9 && JP.fall && JP.fall.sy > 1 && JP.land && JP.land.sy < 1 && JP.land.sp > 0 && JP.back.sy === 1 && JP.back.sx === 1 &&
  JP.path.indexOf('JUMP_RISE') >= 0 && JP.path.indexOf('JUMP_FALL') > JP.path.indexOf('JUMP_RISE'),
  '跳躍：起跳 JUMP_RISE 拉長 → 下落 JUMP_FALL → 落地當下壓扁（面積守恆），之後回 1', JP);
const CH = rs8.charge;
check(CH.anim === 'CHARGE_HOLD' && Math.abs(CH.level - CH.expect) < 1e-9 && CH.level > 0 && CH.norm === CH.level && CH.attack.anims.join() === 'ATTACK_HEAVY' && CH.attack.mono && CH.attack.n > 5 && CH.attack.last.n > 0.9 && CH.attack.first.c === CH.attack.first.m && CH.attack.first.c >= CH.level,
  '蓄力：按住 K＝CHARGE_HOLD（chargeLevel＝蓄力等級）；放開＝ATTACK_HEAVY，進度一路往上、chargeLevel＝這招的蓄力等級', CH);
const AM = rs8.aim;
check(AM.none === 0 && Math.abs(AM.left - Math.PI) < 1e-9 && Math.abs(AM.up + Math.PI / 2) < 1e-9, 'aimAngle：沒按＝面向、按 A＝π、按 W＝−π／2（世界座標、Y 向下）', AM);
const CL8 = rs8.clash;
check(CL8.start.every(s => s.anim === 'CLASH_IDLE' && s.round === 1 && s.adv === 0 && s.tell === null) && CL8.bTell.anim === 'CLASH_TELL_SPEED' && CL8.bTell.tell === 'SPEED' &&
  CL8.aTell.anim === 'CLASH_TELL_POWER' && CL8.aTell.tell === 'POWER' && CL8.mono && CL8.end[0].anim === 'CLASH_LOSE_STAGGER' && CL8.end[0].round === 0 && CL8.end[1].round === 0,
  '拼拳（物理）：進場 CLASH_IDLE（回合 1、優勢 0）→ 按住 K＝CLASH_TELL_POWER、拉開＝CLASH_TELL_SPEED，進度隨微時停往上 → 撲空的一方 CLASH_LOSE_STAGGER', CL8);
const GR8 = rs8.grab;
check(GR8.a === 'CARRY_MOVE' && GR8.b === 'GRABBED' && Math.abs(GR8.n1[0] - GR8.n1[1]) < 1e-9 && GR8.n2[0] > GR8.n1[0] && Math.abs(GR8.n2[0] - GR8.n2[1]) < 1e-9 && GR8.drag === 'CARRY_DASH_DRAG',
  '攜帶：持有者 CARRY_MOVE、被抓者 GRABBED，同一個攜帶進度；Shift 拖行＝CARRY_DASH_DRAG', GR8);
check(!slot8.art.installed && slot8.art.skeleton === 2 && slot8.art.still && slot8.art.errs === 0, '主遊戲預設用原本的骨架角色（Track B 作畫要網址加 ?art=1）：兩個角色都畫骨架、沒有錯誤', slot8.art);
check(slot8.none.skeleton === 2 && slot8.none.calls === 0 && slot8.none.slot === null &&
  slot8.yes.skeleton === 0 && slot8.yes.calls.length === 2 && slot8.yes.calls.every(c => c.ok && c.fighter && c.scale && c.time && c.view === 'fighter,scale,time,x0,y0' && c.ctx === 'function') &&
  slot8.yes.calls.map(c => c.id).sort().join() === '0,1' && slot8.yes.vfx.length === 1 && slot8.yes.vfx[0].fighter === null && slot8.yes.vfx[0].keys === 'fighter,scale,time,x0,y0' &&
  slot8.no.skeleton === 2 && slot8.no.calls === 2 && slot8.no.vfx === 1,
  '渲染插槽：沒註冊＝骨架；角色插槽回 true＝不畫骨架（拿到合法的渲染狀態＋view）、回 false＝照畫骨架；特效插槽每張圖叫一次', slot8);
check(slot8.throws.skeleton === 2 && slot8.throws.errs.length === 2 && slot8.throws.charSlot === null && slot8.throws.vfxSlot === null && slot8.throws.next.skeleton === 2 && slot8.throws.next.errs === 2,
  '渲染插槽丟錯：各記一次錯誤、拔掉改回骨架，下一張照常（畫面不當掉）', slot8.throws);

// ===================== V4.4 定稿 D4：反抽接力 Rally（真的出拳抽回去） =====================
legacyWave = true;
await fresh();
const rally = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {}, fins = [];
  g.bus.on('FINISHER_TRIGGER', e => fins.push(e));
  const R = TUNE.trackA.rally, step = () => { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); };
  const stOf = id => a.ch.moves[id].st;
  // B 對 A 發 MEDIUM 衝擊波；A 在「波到身前 ≈ 出招前搖時間」那一刻按 key（null＝不按）
  const waveScene = (key, id) => {
    GB.arena(); GB.place(3000, 3420); a.facing = 1; b.facing = -1; a.power = b.power = 0;
    b.startMove('heavy', { charge: 0.6, level: 0.6, aim: { x: 0, y: 0, ground: true } });
    let w = null, pressed = false, rallied = null; const hpA = a.hp, hpB = b.hp;
    for (let i = 0; i < 240; i++) {
      w = w || g.shockwaves.list[0];
      if (w && key && !pressed && w.alive && Math.abs(w.x - a.x) - w.radius <= w.speed * stOf('jab') + 50) { GB.tap(key, id); pressed = true; }
      step();
      if (w && !rallied && w.rally) rallied = { owner: w.owner.idx, rally: w.rally, speed: Math.round(w.speed), dx: w.dx, travelled: Math.round(w.travelled) };
      if (w && !w.alive) break;
    }
    return { spawned: !!w, speed0: w && Math.round(TUNE.trackA.shockwave.medium.speed), rallied, end: w && w.end, aHit: a.hp < hpA, bHit: b.hp < hpB, bLaunched: b.launched || b.state === 'hitstun', bTier: b.kbTier };
  };
  out.waveJ = waveScene('KeyJ', 'light');   // J＝jab（前搖 st）
  out.waveNone = waveScene(null);
  // 大殘骸：B 丟過來（橋接丟出、照真的投擲），A 按 J 抽回去 → 打中 B
  const rockScene = (key, crit) => {
    GB.arena(); if (crit) CR_RULE(); GB.place(3000, 3360); a.facing = 1; b.facing = -1;
    for (const o of g.debris.items) { o.on = false; } g.debris.items.clear();   // 場上原本躺著的石頭會擋路（被丟的石頭撞到會彈回去），先清掉
    const d = g.debris.interactable({ x: b.x - 30, y: b.y - 50, w: 30, h: 30, sleep: true, mat: 2 });
    d.carrier = b; b.carried = d; d.sleep = false; const id = g.worldBridge.debrisId(d);
    g.worldBridge.spawnThrownDebris(id, b.idx, { x: -1500, y: -60 });
    if (crit) b.hp = 0;
    let pressed = false, rallied = null; const hpA = a.hp, hpB = b.hp, f0 = fins.length, trace = [];
    for (let i = 0; i < 200; i++) {
      if (key && !pressed && d.on && Math.abs(d.x - a.x) <= Math.abs(d.vx) * stOf('jab') + 60) { GB.tap(key, 'light'); pressed = true; }
      const vx0 = d.vx; step();
      if (!rallied && d.rally) rallied = { owner: d.owner && d.owner.idx, rally: d.rally, vxBefore: Math.round(vx0), vx: Math.round(d.vx), tier: d.tier };
      else if (rallied && trace.length < 40) trace.push([Math.round(d.x), Math.round(d.y), Math.round(d.vx), d.on, d.thrown, Math.round(b.x), b.state]);
      if (rallied && (b.hp < hpB || b.ko)) break;
    }
    return { trace, mass: d.mass, rallied, aHit: a.hp < hpA, bHit: b.hp < hpB, bKo: b.ko, fins: fins.slice(f0).map(e => e.kind) };
  };
  const CR_RULE = () => { g.matchMode = V44.MATCH_MODE.CRITICAL; };
  out.rockJ = rockScene('KeyJ');
  out.rockNone = rockScene(null);
  out.rockCrit = rockScene('KeyJ', true);
  out.R = R;
  return out;
});
const RW = rally.waveJ;
check(RW.spawned && RW.rallied && RW.rallied.owner === 0 && RW.rallied.rally === 1 && RW.rallied.dx > 0 && Math.abs(RW.rallied.speed - RW.speed0 * rally.R.speedMul) <= 1 && !RW.aHit && RW.bHit && RW.end === 'HIT',
  '反抽衝擊波：波到身前按 J，原路抽回（速度 +25%、歸 A），漏接的 B 被自己的波打中', RW);
check(rally.waveNone.spawned && !rally.waveNone.rallied && rally.waveNone.aHit && !rally.waveNone.bHit, '沒按：照常被衝擊波打中，波不會回頭', rally.waveNone);
const RJ = rally.rockJ;
check(RJ.mass >= rally.R.debrisMinMass && RJ.rallied && RJ.rallied.owner === 0 && RJ.rallied.rally === 1 && Math.abs(RJ.rallied.vx + RJ.rallied.vxBefore * rally.R.speedMul) <= 1 && RJ.rallied.vx > 0 && !RJ.aHit && RJ.bHit,
  '反抽大殘骸：丟過來的大石頭按 J 抽回去（速度 +25%），丟的人自己吃到', RJ);
check(!rally.rockNone.rallied && rally.rockNone.aHit && !rally.rockNone.bHit, '沒按：照常被殘骸砸到', rally.rockNone);
check(rally.rockCrit.rallied && rally.rockCrit.bKo && rally.rockCrit.fins.join() === 'CRITICAL_CLASH', '臨界中漏接反抽：反抽爆裂＝終結第 3 類 CRITICAL_CLASH、KO', rally.rockCrit);

legacyWave = false;
// ===================== 手感精修 O1：被動落石無傷、震動白名單、TRUE OVERDRIVE =====================
await fresh();
const o1 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, out = {};
  const step = () => { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); };
  // 1 建築掉下來的碎塊（沒人丟）砸在頭上：不扣血、不硬直、不被擊退
  GB.arena(); GB.place(3000, 3600); a.facing = 1;
  for (const o of g.debris.items) o.on = false; g.debris.items.clear();
  const hp0 = a.hp, d = g.debris.interactable({ x: a.x, y: a.y - 140, w: 40, h: 36, vy: 1400, mat: 2 });
  const small = g.debris.spawn({ x: a.x + 4, y: a.y - 120, w: 10, h: 10, vy: 1500, mat: 2 });
  let hurt = false, maxVx = 0;
  for (let i = 0; i < 40; i++) { step(); if (a.state === 'hitstun' || a.launched) hurt = true; maxVx = Math.max(maxVx, Math.abs(a.vx)); }
  out.passive = { spawned: !!d && !!small, thrown: d && d.thrown, hp: a.hp === hp0, hurt, maxVx: Math.round(maxVx) };
  // 2 震動白名單：輕拳打中＝0 震；撞牆慢速＝0
  // 預設＝原本的打擊感（classicShake：每一下照原本力道震）；關掉＝O1 白名單收斂版
  const lightShake = () => { GB.arena(); GB.place(3000, 3060); a.facing = 1; b.facing = -1; g.cam.tr = 0;
    GB.tap('KeyJ', 'light'); let trMax = 0, hitJ = false; const hpB = b.hp;
    for (let i = 0; i < 40; i++) { step(); trMax = Math.max(trMax, g.cam.tr); if (b.hp < hpB) hitJ = true; }
    return { hitJ, trMax }; };
  out.classic = { on: Juice.classic(), ...lightShake() };
  JUICE_CONFIG.classicShake = false;
  out.light = lightShake();
  g.cam.tr = 0; g.cam.shake(0.8, 1, 0); const noKind = g.cam.tr; g.cam.shake(0.8, 1, 0, 'charge'); const charge = g.cam.tr;
  out.shake = { noKind, charge, scale: JUICE_CONFIG.shakeScale };
  JUICE_CONFIG.classicShake = true;
  // 3 TRUE OVERDRIVE：滿蓄放出去，前方走廊（高 180）到畫面邊界的建築全清
  const T = g.world.buildings.find(x => x.style === 'tower'), CELL = C.CELL;
  GB.arena(); GB.place(T.c0 * CELL - 220, (T.c1 + 1) * CELL + 500); a.facing = 1; g.cam.snap();   // 對手在大樓另一邊＝A 面向大樓
  const OD = TUNE.trackA.overdrive, v = g.cam.view(), ax = a.x, ay = a.y;
  const inCor = () => { let n = 0; const y1 = ay, y0 = ay - OD.corridorHeightPx + 30;
    for (let x = ax + 60; x <= Math.min(v.x1, (T.c1 + 1) * CELL); x += CELL) for (let y = y0; y < y1 - 10; y += CELL) { const c = Math.floor(x / CELL), r = Math.floor(y / CELL), i = r * C.COLS + c; if (g.world.bid[i] && g.world.mat[i]) n++; }
    return n; };
  const before = inCor();
  const stops = []; const hs = g.hitstop.bind(g); g.hitstop = (s, t, i) => { stops.push(Math.round(s * 60)); return hs(s, t, i); };
  a.startMove('heavy', { charge: TUNE.trackA.charge.maxChargeTimeSec, level: 1 });
  let od = false, zp = 0;
  for (let i = 0; i < 30; i++) { GB.frame(); if (a.move && a.move.overdrive) od = true; zp = Math.max(zp, g.cam.zpT > 0 ? g.cam.zp : 0); }
  g.hitstop = hs;
  for (let i = 0; i < 30; i++) GB.frame();
  out.od = { before, after: inCor(), od, zp, stops };
  // 3b 沒滿蓄（0.9）＝不觸發
  GB.arena(); GB.place(T.c0 * CELL - 220, (T.c1 + 1) * CELL + 500); a.facing = 1;
  a.startMove('heavy', { charge: 1.8, level: 0.9 }); let od9 = false;
  for (let i = 0; i < 30; i++) { GB.frame(); if (a.move && a.move.overdrive) od9 = true; }
  out.od9 = od9;
  // 4 絕對拼拳優先：滿蓄 vs 未滿蓄重擊＝直接打穿，不凍結、不進拼拳
  GB.arena(); GB.place(3000, 3072); a.facing = 1; b.facing = -1; a.power = b.power = 100;
  const M = g.clashManager; M.cooldownUntil = 0; M.last = null;
  a.startMove('heavy', { charge: TUNE.trackA.charge.maxChargeTimeSec, level: 1 }); b.startMove('heavy', { charge: 1.8, level: 0.95 });
  let froze = false, bKeep = null; const hpB4 = b.hp;
  const pt = M.punchThrough.bind(M); M.punchThrough = (...args) => { const r = pt(...args); bKeep = args[1].odKeep; return r; };   // 打穿那一刻（同一步 B 自己的波可能被反抽回來再打一下，那一下是普通命中）
  for (let i = 0; i < 60 && !(M.last && M.last.kind === 'OVERDRIVE'); i++) { step(); if (M.active) froze = true; }
  M.punchThrough = pt;
  out.clash = { last: M.last && { kind: M.last.kind, winner: M.last.winner }, froze, bHit: b.hp < hpB4, bLaunched: b.launched, bKeep };
  return out;
});
check(o1.passive.spawned && !o1.passive.thrown && o1.passive.hp && !o1.passive.hurt && o1.passive.maxVx < 50, '被動落石（建築碎塊、小碎石）砸到頭：不扣血、不硬直、不擊退', o1.passive);
check(o1.classic.on && o1.classic.hitJ && o1.classic.trMax > 0, '預設＝原本的打擊感：輕拳打中照原本那樣震', o1.classic);
check(o1.light.hitJ && o1.light.trMax === 0, '關掉原本打擊感（收斂版）：輕拳打中鏡頭 0 震動', o1.light);
check(o1.shake.noKind === 0 && Math.abs(o1.shake.charge - 0.8 * o1.shake.scale * 1.15) < 1e-6, '收斂版震動白名單：沒標種類＝0；蓄力類 × 0.65', o1.shake);
check(o1.od.od && o1.od.before > 20 && o1.od.after <= o1.od.before * 0.1 && Math.abs(o1.od.zp - 0.82) < 1e-9 && o1.od.stops[0] === 16,
  'TRUE OVERDRIVE：滿蓄放出去，前方走廊建築全清、頓 16 幀、鏡頭拉遠 0.82×', o1.od);
check(o1.od9 === false, '蓄 0.9 不觸發 TRUE OVERDRIVE', o1.od9);
check(o1.clash.last && o1.clash.last.kind === 'OVERDRIVE' && o1.clash.last.winner === 0 && !o1.clash.froze && o1.clash.bHit && o1.clash.bLaunched && o1.clash.bKeep === 1,
  '絕對拼拳優先：滿蓄對未滿蓄重擊＝直接打穿擊飛（不凍結），被打的人穿牆速度保留 1.0', o1.clash);

// ===================== 手感精修 O2：訓練假人（真的按鍵） =====================
await fresh();
const o2 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, T = g.training, out = {};
  const step = () => { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); };
  const key = code => { g.paused = false; dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); g.paused = true; };
  const mode = m => { while (T.mode !== m) key('Tab'); };
  out.ctrl = b.ctrl === T || (GB.frame(), b.ctrl === T);
  // Tab 輪換、Y 切換
  const seen = []; for (let i = 0; i < 4; i++) { seen.push(T.mode); key('Tab'); } out.cycle = { seen, back: T.mode };
  key('KeyY'); out.y = T.counterCharged; key('KeyY');
  // R：打壞大樓 → 復原；黃金位置（假人背後貼大樓）
  const C0 = g.cityOriginal.slice(); for (let i = 0; i < g.world.N; i += 7) if (g.world.bid[i]) g.world.mat[i] = 0;
  const broken = g.world.mat.some((m, i) => m !== C0[i]);
  key('KeyR');
  const behind = (() => { for (let x = b.x; x < b.x + 300; x += 8) { const c = Math.floor(x / C.CELL), r = Math.floor((b.y - 40) / C.CELL); if (g.world.bid[r * C.COLS + c] && g.world.mat[r * C.COLS + c]) return Math.round(x - b.x); } return null; })();
  out.reset = { broken, restored: g.world.mat.every((m, i) => m === C0[i]), gap: Math.round(b.x - a.x), behind, aFace: a.facing, bFace: b.facing };
  // T：空地上蓋一棟在假人背後
  GB.place(3000, 3260); const nb = g.world.buildings.length; key('KeyT');
  const nw = g.world.buildings.at(-1);
  out.spawn = { added: g.world.buildings.length - nb, c0: nw && nw.c0 * C.CELL, bx: Math.round(b.x), cells: nw ? g.world.bid.reduce((n, id, i) => n + (id === nw.id && g.world.mat[i] ? 1 : 0), 0) : 0 };
  // 1 COMBO：打倒在地躺 0.5 秒才起來；撞牆不受身
  mode('COMBO'); GB.place(3000, 3260);
  b.y -= 60; Object.assign(b, { vx: 0, vy: -200, launched: true, launchT: 1, hitstun: 1.2, onGround: false, bounces: 9, kbFrom: a }); b.setState('launched', 'force');   // 跟 debugBuilding 一樣的擊飛狀態，彈滿不再彈
  let kd = null, up = null; const sts = []; for (let i = 0; i < 240 && up === null; i++) { step(); if (sts.at(-1) !== b.state) sts.push(b.state); if (b.state === 'knockdown' && kd === null) kd = g.time; if (kd !== null && b.state === 'getup') up = g.time; }
  out.combo = { rest: up !== null && kd !== null ? Math.round((up - kd) * 100) / 100 : null, sts, kdT: b.knockdownT };
  const wallShot = m => { mode(m); GB.place(3000, 3260); key('KeyR'); b.y -= 50; Object.assign(b, { vx: 500, vy: -40, launched: true, launchT: 1, hitstun: 1.2, onGround: false, bounces: 0, kbFrom: a, techInputTime: -9 }); b.setState('launched', 'force');
    let teched = false; for (let i = 0; i < 120; i++) { step(); if (b.state === 'tech' || (b.invuln > 0 && !b.launched && b.state === 'air')) teched = true; if (b.onGround && !b.launched && i > 30) break; } return { teched, wall: Math.round(b.lastWallSp || 0) }; };
  out.noTech = wallShot('COMBO');
  // 2 TECH：一樣的撞牆會受身
  out.tech = wallShot('TECH');
  // HUD：撞牆速度有記到
  // 3 GUARD：對手近身出拳 → 舉手防禦、沒被打到
  mode('GUARD'); GB.place(3000, 3070); a.facing = 1; const hp3 = b.hp;
  for (let i = 0; i < 6; i++) step();   // 全程按住 L：開打前就舉手
  const pre = b.state; GB.tap('KeyJ', 'light'); let blocked = false, stunned = false;
  for (let i = 0; i < 60; i++) { step(); if (b.state === 'block' || b.state === 'blockstun') blocked = true; if (b.state === 'hitstun' || b.launched) stunned = true; }
  out.guard = { pre, blocked, stunned, defense: b.lastDefense, chip: Math.round(hp3 - b.hp) };   // 一般格擋會削一點血（擋招削血），所以看有沒有進硬直，不看血
  // 4 COUNTER（J）：對手出拳 → 同步出拳（招式對碰或打到）
  mode('COUNTER'); T.counterCharged = false; GB.place(3000, 3080); a.facing = 1; g.lastClash = null;
  a.startMove('heavy', { charge: 0, level: 0 }); let jab = false; const cs = []; for (let i = 0; i < 60; i++) { step(); const k = `${a.state}/${a.move && a.move.id}/${a.move && a.move.activeOn}|${b.state}/${b.move && b.move.id}`; if (cs.at(-1) !== k) cs.push(k); if (b.move && b.move.id === 'jab') jab = true; }
  out.counterJ = { jab, clash: !!g.lastClash, cs, q: T.q.length, mode: T.mode, ctrl: b.ctrl === T };
  // 4 COUNTER（蓄力 K）：對手按住 K 蓄力 → 假人也蓄；對手放開 → 假人也放
  key('KeyY'); GB.place(3000, 3150); a.facing = 1; g.lastClash = null;
  g.input.setSource('KeyK', 'heavy', true, GB.ts); let bCharge = false;
  for (let i = 0; i < 100; i++) { step(); if (b.state === 'chargeHeavy') bCharge = true; }
  g.input.setSource('KeyK', 'heavy', false, GB.ts); let bHeavy = false;
  for (let i = 0; i < 60; i++) { step(); if (b.move && b.move.d && b.move.d.charge) bHeavy = true; }
  out.counterK = { charged: T.counterCharged, bCharge, bHeavy, clash: !!g.lastClash };
  // HUD：連段數、最高速度
  mode('COMBO'); key('KeyR'); GB.place(3000, 3070); a.facing = 1;
  GB.tap('KeyJ', 'light'); for (let i = 0; i < 40; i++) step();
  const el = document.getElementById('trainHud'); T.frame(0.01);
  out.hud = { shown: !el.hidden, combo: T.stat.combo, text: el.textContent.slice(0, 60) };
  // 正式模式不經過假人
  g.playMode = 'vs'; g.dbg.ai = false; step(); out.vs = b.ctrl !== T; g.playMode = 'practice';
  return out;
});
check(o2.ctrl && o2.cycle.seen.join() === 'COMBO,TECH,GUARD,COUNTER' && o2.cycle.back === 'COMBO' && o2.y === true, '練習場 B＝訓練假人；Tab 輪換四模式、Y 切反擊類型', o2);
check(o2.reset.broken && o2.reset.restored && o2.reset.gap === 260 && o2.reset.behind !== null && o2.reset.behind <= 120 && o2.reset.aFace === 1 && o2.reset.bFace === -1, 'R：大樓全部復原、黃金位置（相距 260、假人背後貼大樓）', o2.reset);
check(o2.spawn.added === 1 && o2.spawn.c0 > o2.spawn.bx && o2.spawn.cells > 50, 'T：假人背後召喚一棟大樓', o2.spawn);
check(o2.combo.rest !== null && Math.abs(o2.combo.rest - 0.5) <= 0.02, '連段沙包：倒地躺 0.5 秒才起身', o2.combo);
check(!o2.noTech.teched && o2.noTech.wall > 0 && o2.tech.teched, '連段沙包撞牆不受身；自動受身模式一樣的撞牆會受身', { noTech: o2.noTech, tech: o2.tech });
check(o2.guard.pre === 'block' && o2.guard.blocked && !o2.guard.stunned && /格擋/.test(o2.guard.defense), '自動防禦：全程舉手，對手近身出拳被擋下（沒進硬直）', o2.guard);
check(o2.counterJ.jab, '自動反擊（普通）：對手出招就同步出 J', o2.counterJ);
check(o2.counterK.charged && o2.counterK.bCharge && o2.counterK.bHeavy, '自動反擊（蓄力）：對手蓄就跟著蓄、對手放就放', o2.counterK);
check(o2.hud.shown && o2.hud.combo >= 1 && o2.hud.text.includes('連段'), '左上 HUD：顯示模式與連段數', o2.hud);
check(o2.vs, '對戰模式 B 不經過訓練假人', o2.vs);

// ===================== 手感精修 O3：跳躍重構（真的按鍵） =====================
await fresh();
const o3 = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input, J = TUNE.trackA.jump, out = {}, CELL = C.CELL;
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  const steps = n => { for (let i = 0; i < n; i++) GB.frame(); };
  const place = x => { g.props.generate(g.world); GB.place(x, x + 900); steps(20); return a.y; };
  // 1 一段跳 1.5 層、頂點二段跳總高 3 層；下降比上升快（重力 1.8）
  let y0 = place(3000), top = y0, tUp = 0, tDown = 0, t = 0, apexT = null; hold('Space', 'jump', true);
  let t0 = null; for (let i = 0; i < 300; i++) { GB.frame(); t++; if (a.y < top) top = a.y; if (t0 === null && a.vy < 0) t0 = t; if (t0 !== null && apexT === null && a.vy >= 0) apexT = t; if (apexT !== null && a.onGround) break; }
  hold('Space', 'jump', false); tUp = apexT - t0; tDown = t - apexT;   // 起跳預備那幾步 vy＝0，從真的離地算
  out.first = { rise: Math.round(y0 - top), want: J.jumpFloors * J.storeyPx, tUp, tDown };
  y0 = place(3000); top = y0; hold('Space', 'jump', true); let dj = false;
  for (let i = 0; i < 400; i++) { GB.frame(); if (a.y < top) top = a.y; if (!dj && i > 5 && a.vy >= 0) { hold('Space', 'jump', false); GB.frame(); hold('Space', 'jump', true); dj = true; } if (dj && i > 40 && a.onGround) break; }
  hold('Space', 'jump', false);
  out.double = { rise: Math.round(y0 - top), want: J.doubleJumpTotalFloors * J.storeyPx };
  // 2 二段跳：按著反方向，水平速度當步翻過去；vy 直接重設
  place(3000); a.y -= 200; a.onGround = false; a.airJumps = 1; a.coyote = 0; a.vx = 600; a.vy = 500; a.setState('air');   // 土狼時間清掉，不然算一段跳
  hold('KeyA', 'left', true); hold('Space', 'jump', true); GB.frame(); hold('KeyA', 'left', false);   // 按住 Space（點一下會被 jump cut 截成 0.45）
  out.flip = { vx: Math.round(a.vx), vy: Math.round(a.vy), want: -Math.round(C.F.AIR_JUMP) }; hold('Space', 'jump', false);
  // 3 單向樓板：大樓一樓往上跳穿過天花板、站上二樓地板；S+Space 往下穿回一樓
  const B = g.world.buildings.find(x => x.style === 'office'), st = B.st[0], slabY = st.ceil * CELL;
  const xin = (B.c0 + Math.floor((B.c1 - B.c0) / 2) + 4) * CELL;
  const gy = place(xin); hold('Space', 'jump', true);
  for (let i = 0; i < 200; i++) { GB.frame(); if (i > 10 && a.onGround) break; }
  hold('Space', 'jump', false); steps(10);
  const above = Math.max(...B.st.map(q => q.ceil * CELL).filter(y => y < gy - 1)), aboveRow = above / CELL;   // 站的那層的上一片樓板
  out.up = { y: Math.round(a.y), slabY: above, ground: Math.round(gy), onGround: a.onGround, oneWay: g.world.oneWay[aboveRow * C.COLS + Math.floor(xin / CELL)] };
  hold('KeyS', 'down', true); GB.tap('Space', 'jump'); steps(60); hold('KeyS', 'down', false); steps(10);
  out.drop = { y: Math.round(a.y), ground: Math.round(gy), onGround: a.onGround };
  // 被打飛的人照舊撞樓板（慢速往上：頭頂停在板子底下）
  place(xin); Object.assign(a, { vx: 0, vy: -260, launched: true, launchT: 1, hitstun: 1, onGround: false }); a.setState('launched', 'force');
  let minHead = 1e9; for (let i = 0; i < 40; i++) { GB.frame(); minHead = Math.min(minHead, a.y - a.h); }
  out.launchedHead = { minHead: Math.round(minHead), slabBottom: Math.max(...B.st.map(q => q.ceil * CELL).filter(y => y < a.y - a.h)) + CELL };
  // 4 撞頭微推：頭頂只擦到 8 px → 推開繼續往上；擦到 14 px → 撞頭
  const nudgeTry = overlapPx => {
    const gy2 = place(3000), r = Math.floor((gy2 - a.h - 40) / CELL), c = Math.floor((a.x - a.w / 2 + overlapPx) / CELL) - 1;
    a.x = (c + 1) * CELL - overlapPx + a.w / 2;
    // 懸空的格子會被結構檢查拆掉：c-2 那一排一路蓋到地面當柱子撐著（離身體左緣 24 px，不會碰到）
    const pillar = []; for (let rr = r + 1; rr < C.GROUND; rr++) if (!g.world.mat[rr * C.COLS + c - 2]) { g.world.place(c - 2, rr, M.CONCRETE); pillar.push(rr); }
    for (let k = 0; k < 3; k++) { g.world.place(c - k, r, M.CONCRETE); g.world.oneWay[r * C.COLS + c - k] = 0; }
    const x0 = a.x; let top2 = gy2; hold('Space', 'jump', true);
    for (let i = 0; i < 80; i++) { GB.frame(); top2 = Math.min(top2, a.y); }
    hold('Space', 'jump', false);
    const res = { dx: Math.round((a.x - x0) * 10) / 10, rise: Math.round(gy2 - top2), cellBottom: Math.round(gy2 - (r + 1) * CELL - a.h), alive: g.world.mat[r * C.COLS + c] };
    for (let k = 0; k < 3; k++) { g.world.mat[r * C.COLS + c - k] = 0; g.world.markDirty(c - k, r); }
    for (const rr of pillar) { g.world.mat[rr * C.COLS + c - 2] = 0; g.world.markDirty(c - 2, rr); }
    return res;
  };
  out.nudge8 = nudgeTry(8); out.nudge14 = nudgeTry(14);
  return out;
});
const nearPct = (v, w, k = 0.06) => Math.abs(v - w) <= w * k;
check(nearPct(o3.first.rise, o3.first.want) && o3.first.tDown < o3.first.tUp * 0.85, '一段跳升 1.5 層（168 px）；下降重力 1.8 → 落下比上升快', o3.first);
check(nearPct(o3.double.rise, o3.double.want), '頂點二段跳：總高 3 層（336 px）', o3.double);
check(o3.flip.vx < 0 && o3.flip.vy <= o3.flip.want + 30, '二段跳當步：vy 重設成二段跳初速、按反方向水平速度直接翻過去', o3.flip);
check(o3.up.oneWay === 1 && o3.up.onGround && Math.abs(o3.up.y - o3.up.slabY) <= 1, '單向樓板：樓裡往上跳穿過天花板，站上樓上那層的地板', o3.up);
check(o3.drop.onGround && Math.abs(o3.drop.y - o3.drop.ground) <= 1, 'S+Space：從單向樓板往下穿回原本那層', o3.drop);
check(o3.launchedHead.minHead >= o3.launchedHead.slabBottom - 1, '被打飛的人照舊撞樓板（不穿）', o3.launchedHead);
check(o3.nudge8.dx > 7 && o3.nudge8.rise > 120 && Math.abs(o3.nudge14.dx) < 1 && o3.nudge14.rise < 60, '撞頭微推：頭頂只擦 8 px 推開繼續跳；擦 14 px 照樣撞頭', { n8: o3.nudge8, n14: o3.nudge14 });

// ===================== V4.4 OVERDRIVE IMPACT：追擊磁鐵、建築上下、L／Shift 合併、石頭方向戰鬥、速度線（真的按鍵） =====================
await fresh();
const oi = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, I = g.input, out = {}, P = OI_CONFIG;
  const hold = (code, action, on) => I.setSource(code, action, on, GB.ts);
  const step = () => { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); };
  const steps = n => { for (let i = 0; i < n; i++) step(); };
  const setup = (ax = 3000, bx = 3400) => { GB.arena(); GB.place(ax, bx); a.facing = 1; b.facing = -1; a.invuln = b.invuln = 0; a.power = b.power = 0; GB.run(I.bufferMs + 10); };
  const rock = (x, y = a.y - 12) => { const d = g.debris.interactable({ x, y, w: 30, h: 24, mat: M.CONCRETE }); d.vx = d.vy = d.vr = 0; d.sleep = true; return d; };
  const launch = (dx, dy = -40) => { Object.assign(b, { x: a.x + dx, y: a.y + dy, vx: 0, vy: 0, onGround: false, launched: true, launchT: 1, hitstun: 1, kbFrom: a, bounces: 0 }); b.setState('launched'); };
  const airborne = () => { a.y -= 60; a.onGround = false; a.vy = 0; a.setState('air'); };
  out.cfg = { scan: P.pursuit.objectScanPx, max: P.pursuit.maxDistPx, regen: P.regen.delaySec, wave: P.shockwaveEnabled };
  // ---- 一、追擊磁鐵 ----
  // 1 地面站著按 J、對手被打飛在 120 px：不追（地面不吸）
  setup(); launch(120); a.cd.CHASE = 0; GB.tap('KeyJ', 'light'); step(); out.groundJ = { state: a.state };
  // 2 空中、對手被打飛在 120 px、前方乾淨：J＝追擊
  setup(); airborne(); launch(120); a.cd.CHASE = 0; GB.tap('KeyJ', 'light'); step(); out.airNear = { state: a.state };
  // 3 空中、對手在 300 px（超過 150）：不追
  setup(); airborne(); launch(300); a.cd.CHASE = 0; GB.tap('KeyJ', 'light'); step(); out.airFar = { state: a.state };
  // 4 空中、對手 120 px，但前方 40 px 有石頭（比對手近）：不追，J 打石頭
  setup(); airborne(); launch(140); a.cd.CHASE = 0; const r4 = rock(a.x + 50, a.y - 30); r4.g = 0; GB.tap('KeyJ', 'light'); step(); out.airRock = { state: a.state, allowed: Pursuit.allowed(a, 1, false) };
  // 5 前方有石頭、對手在背後：出招不轉身（不自動面向敵人）
  setup(3000, 2800); a.facing = 1; const r5 = rock(a.x + 60); GB.tap('KeyJ', 'light'); step(); out.noTurn = { facing: a.facing, move: a.move && a.move.id, rock: !!(a.move && a.move.rock) };
  // 6 對手站在石頭前面（比石頭近）：照打人，不搶石頭
  setup(3000, 3040); rock(a.x + 110); out.oppFirst = { target: RockCombat.nearTarget(a, 1) };
  // ---- 四、方向打石 ----
  const strike = (keys, opts = {}) => {
    setup(3000, 3800); if (opts.air) airborne();
    const d = rock(a.x + 60, opts.air ? a.y - 12 : undefined); if (opts.air) d.g = 0;
    for (const [c, act] of keys) hold(c, act, true);
    GB.tap('KeyJ', 'light'); let hit = null, shards = null, waves0 = RockCombat.waves.length, maxWave = 0;
    for (let i = 0; i < 60; i++) { step(); if (!hit && a.move && a.move.rock && a.move.rock.done) { hit = { kind: a.move.rock.kind, vx: Math.round(d.vx), vy: Math.round(d.vy), hover: d.hover, on: d.on, shot: d.rockShot }; shards = (a.move.rockShards || []).map(s => ({ vx: Math.round(s.vx), vy: Math.round(s.vy), shot: s.rockShot })); } maxWave = Math.max(maxWave, RockCombat.waves.length - waves0); if (hit) break; }
    for (const [c, act] of keys) hold(c, act, false);
    return { hit, shards, waves: maxWave, facing: a.facing };
  };
  out.fwd = strike([]);
  out.up = strike([['KeyW', 'up']]);
  out.downGround = strike([['KeyS', 'down']]);
  out.downAir = strike([['KeyS', 'down']], { air: true });
  out.back = strike([['KeyA', 'left']]);
  // 剝牆：前方 60 px 是建築外牆 → 打掉一格、生一塊石頭往前轟
  setup(3000, 3800);
  { const col = Math.floor((a.x + 60) / C.CELL), gr = Math.floor(a.y / C.CELL); for (let c = col; c < col + 2; c++) for (let r = gr - 8; r < gr; r++) { g.world.place(c, r, M.CONCRETE); g.world.oneWay[r * C.COLS + c] = 0; }
    const before = g.world.mat.reduce((n, v, i) => n + (v && i % C.COLS >= col && i % C.COLS < col + 2 ? 1 : 0), 0);
    GB.tap('KeyJ', 'light'); let flew = null;
    for (let i = 0; i < 60 && !flew; i++) { step(); const r = a.move && a.move.rock; if (r && r.done && r.v) flew = { kind: r.kind, type: r.target.type, vx: Math.round(r.v.vx) }; }
    steps(30);
    const after = g.world.mat.reduce((n, v, i) => n + (v && i % C.COLS >= col && i % C.COLS < col + 2 ? 1 : 0), 0);
    out.chip = { before, after, flew }; }
  // ---- 四、Q 地刺 ----
  setup(3000, 3300); b.onGround = true;
  { const hp = b.hp; GB.tap('KeyQ', 'summon'); step(); const e = RockCombat.eruptions[0]; out.erupt = { pending: !!e, warn: e && Math.round(e.max * 1000), under: e && Math.abs(e.x - b.x) < C.CELL * 2 };
    let firedAt = null, vy = 0; const t0 = g.time;
    for (let i = 0; i < 120; i++) { step(); if (firedAt === null && !RockCombat.eruptions.length) firedAt = Math.round((g.time - t0 + C.DT) * 1000); if (b.launched) vy = Math.min(vy, b.vy); }
    steps(120);
    const col = Math.floor(e.x / C.CELL); let solid = 0; for (let r = 0; r < C.ROWS; r++) if (g.world.mat[r * C.COLS + col]) solid++;
    out.erupt.firedMs = firedAt; out.erupt.launchVy = Math.round(vy); out.erupt.dmg = hp - b.hp > 0; out.erupt.pillarCells = e.cells.filter(i => g.world.mat[i]).length; out.erupt.want = e.cells.length; }
  // 落空：預警期間對手跑掉 → 石柱照樣長出來當牆
  setup(3000, 3300); b.onGround = true;
  { GB.tap('KeyQ', 'summon'); step(); const e = RockCombat.eruptions[0]; b.x += 200; steps(160);
    out.eruptMiss = { hit: b.launched, pillar: e ? e.cells.filter(i => g.world.mat[i]).length : 0, want: e ? e.cells.length : -1 }; }
  // 按著方向的 Q／對手在 460 px 外：照舊自己前方長牆
  setup(3000, 3700); GB.tap('KeyQ', 'summon'); step(); out.eruptFar = { pending: RockCombat.eruptions.length, queued: g.summons[0].length };
  // ---- 四、丟石頭有回報 ----
  setup(3000, 3060);
  { const d = rock(b.x - 30, b.y - 40); Object.assign(d, { thrown: true, owner: a, vx: 900, vy: 0, sleep: false, mass: 7 }); const h = { kb: 300, dirX: 1, dirY: 0, grade: 1 }; RockCombat.payoff(h, d);
    out.payoff = { kb: h.kb, unblockable: !!h.unblockable, grade: h.grade, dirY: h.dirY }; }
  // ---- 三、L／Shift 合併 ----
  out.bind = { shiftL: I.bindings.ShiftLeft, shiftR: I.bindings.ShiftRight, l: I.bindings.KeyL };
  const defense = (code, act, keys, air) => { setup(); if (air) airborne(); for (const [c, x] of keys) hold(c, x, true); GB.tap(code, act); step(); step(); const r = { state: a.state, invuln: a.invuln > 0, vx: Math.round(a.vx), vy: Math.round(a.vy) }; for (const [c, x] of keys) hold(c, x, false); GB.run(400); return r; };
  out.shiftNone = defense('ShiftLeft', I.bindings.ShiftLeft, []);
  out.shiftGround = defense('ShiftLeft', I.bindings.ShiftLeft, [['KeyD', 'right']]);
  out.lGround = defense('KeyL', 'block', [['KeyD', 'right']]);
  out.shiftAir = defense('ShiftLeft', I.bindings.ShiftLeft, [['KeyW', 'up'], ['KeyD', 'right']], true);
  // 寬容：先按 L（還沒方向），2 步內補按方向 → 改成閃避
  setup(); hold('KeyL', 'block', true); step(); hold('KeyD', 'right', true); step(); step(); out.lenient = { state: a.state }; hold('KeyL', 'block', false); hold('KeyD', 'right', false); GB.run(400);
  // 太慢（過了寬容時間）才按方向 → 照樣格擋
  setup(); hold('KeyL', 'block', true); steps(12); hold('KeyD', 'right', true); step(); out.late = { state: a.state }; hold('KeyL', 'block', false); hold('KeyD', 'right', false); GB.run(400);
  // ---- 二、建築上下 ----
  out.regen = { wait: C.CITY.REGEN_WAIT };
  RockCombat.setRegen(2); out.regen.lo = C.CITY.REGEN_WAIT; RockCombat.setRegen(99); out.regen.hi = C.CITY.REGEN_WAIT; RockCombat.setRegen(18); out.regen.back = C.CITY.REGEN_WAIT;
  { const ev = new KeyboardEvent('keydown', { code: 'F2', bubbles: true }); dispatchEvent(ev); const el = document.querySelector('#tunePanel'); out.panel = { exists: !!el, shown: el && !el.hidden, min: el && el.querySelector('#tpRegen').min, max: el && el.querySelector('#tpRegen').max }; dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', bubbles: true })); out.panel.hiddenAgain = el && el.hidden; }
  // 緣攀翻：身旁一面 4 格高的牆，跳起來按著朝牆方向 → 翻上牆頂站好
  const ledge = rows => {
    setup(3000, 3800); const col = Math.floor((a.x + a.w / 2 + 2) / C.CELL) + 1, gr = Math.floor(a.y / C.CELL), cells = [];
    for (let r = gr - rows; r < gr; r++) { g.world.place(col, r, M.CONCRETE); g.world.place(col + 1, r, M.CONCRETE); g.world.place(col + 2, r, M.CONCRETE); }
    const top = (gr - rows) * C.CELL;
    hold('KeyD', 'right', true); hold('Space', 'jump', true); let mantled = null;
    for (let i = 0; i < 120 && !mantled; i++) { step(); if (a.mantledAt && a.onGround && a.y <= top + 1) mantled = { y: Math.round(a.y), top, onGround: a.onGround }; }
    hold('KeyD', 'right', false); hold('Space', 'jump', false);
    return mantled || { y: Math.round(a.y), top, onGround: a.onGround, none: true };
  };
  out.ledgeLow = ledge(9); out.ledgeTall = ledge(30);
  // ---- 五、速度線 ----
  setup(3000, 3060); g.fx.lines = null; let lines = false;
  GB.tap('KeyJ', 'light'); for (let i = 0; i < 40; i++) { step(); lines = lines || !!g.fx.lines; }
  out.linesJab = lines;
  setup(3000, 3060); g.fx.lines = null; lines = false; GB.tap('KeyK', 'heavy'); for (let i = 0; i < 60; i++) { step(); lines = lines || !!g.fx.lines; }
  out.linesHeavy = lines;
  setup(3000, 3800); g.fx.lines = null; hold('KeyK', 'heavy', true); let at = null;
  for (let i = 0; i < 600 && !at; i++) { step(); if (g.fx.lines) at = Math.round(a.charge / C.CHARGE.CAP[a.tier] * 100) / 100; }
  hold('KeyK', 'heavy', false); GB.run(600);
  out.linesCharge = at;
  return out;
});
check(oi.cfg.scan === 130 && oi.cfg.max === 150 && oi.cfg.regen === 18 && oi.cfg.wave === false, 'OVERDRIVE IMPACT 調校：物件掃描 130 px、追擊 150 px、恢復 18 秒、蓄力衝擊波預設關', oi.cfg);
check(oi.groundJ.state !== 'chase', '追擊：地面站著按 J，被打飛的對手在 120 px 也不吸過去', oi.groundJ);
check(oi.airNear.state === 'chase', '追擊：空中、對手被打飛在 120 px、前方乾淨 → J＝追擊', oi.airNear);
check(oi.airFar.state !== 'chase', '追擊：對手在 300 px（超過 150）不吸', oi.airFar);
check(oi.airRock.state !== 'chase' && !oi.airRock.allowed, '追擊：前方 130 px 內有石頭（比對手近）→ 絕不吸向敵人', oi.airRock);
check(oi.noTurn.facing === 1 && oi.noTurn.rock, '前方有石頭、敵人在背後：出招不自動轉向敵人，打石頭', oi.noTurn);
check(oi.oppFirst.target === null, '對手站在石頭前面（比較近）：照打人，不搶石頭', oi.oppFirst);
check(oi.fwd.hit && oi.fwd.hit.kind === 'fwd' && oi.fwd.hit.vx === 1450 && oi.fwd.hit.shot === 'fwd', '打石頭：沒方向＝水平 1450 px/s 轟出去', oi.fwd);
check(oi.up.hit && oi.up.hit.kind === 'up' && oi.up.shards.length === 3 && oi.up.shards.every(s => s.vy < 0 && s.vx > 0 && s.shot === 'shard'), '打石頭：W＝碎成 3 片往上扇形噴', oi.up);
check(oi.downGround.hit && oi.downGround.hit.kind === 'down' && oi.downGround.waves === 1, '打石頭：地面 S＝地刺波沿地面推過去', oi.downGround);
check(oi.downAir.hit && oi.downAir.hit.kind === 'down' && oi.downAir.hit.vy >= 2000 && oi.downAir.hit.vy < 2050 && oi.downAir.hit.shot === 'quake', '打石頭：空中 S＝垂直 2000 px/s 砸下、落地震波', oi.downAir);
check(oi.back.hit && oi.back.hit.kind === 'back' && oi.back.hit.hover > 0 && oi.back.facing === 1, '打石頭：按後＝不轉身，把石頭挑到身前上方懸浮', oi.back);
check(oi.chip.after < oi.chip.before && oi.chip.flew && oi.chip.flew.type === 'wall' && oi.chip.flew.vx === 1450, '打建築外牆：剝下一格變石頭，往前 1450 轟進牆裡', oi.chip);
check(oi.erupt.pending && oi.erupt.warn === 260 && oi.erupt.under && oi.erupt.firedMs >= 250 && oi.erupt.firedMs <= 275 && oi.erupt.launchVy <= -1000 && oi.erupt.dmg && oi.erupt.pillarCells === oi.erupt.want, 'Q 地刺：對手腳下 0.26 秒紅色預警 → 石柱破土，打中 vy −1050 升空，石柱留下來', oi.erupt);
check(!oi.eruptMiss.hit && oi.eruptMiss.pillar === oi.eruptMiss.want && oi.eruptMiss.want > 0, 'Q 地刺落空：石柱照樣長出來當牆', oi.eruptMiss);
check(oi.eruptFar.pending === 0 && oi.eruptFar.queued === 1, 'Q：對手在 460 px 外 → 照舊在自己前方長牆', oi.eruptFar);
check(oi.payoff.kb >= 1500 && oi.payoff.unblockable && oi.payoff.grade >= 2, '丟石頭有回報：至少 1500 擊飛（撞牆就彈射），重石頭破防', oi.payoff);
check(oi.bind.shiftL === 'block' && oi.bind.shiftR === 'block' && oi.bind.l === 'block', 'L 與 Shift 綁同一個動作', oi.bind);
check(oi.shiftNone.state === 'block', 'Shift 沒方向＝格擋（跟 L 一樣）', oi.shiftNone);
check(oi.shiftGround.state === 'dodge' && oi.shiftGround.invuln && oi.lGround.state === 'dodge', '地面方向＋Shift／L＝閃避滑步（無敵）', { shift: oi.shiftGround, l: oi.lGround });
check(oi.shiftAir.state === 'dash' && oi.shiftAir.vx > 0 && oi.shiftAir.vy < 0, '空中方向＋Shift＝八方向衝刺（右上）', oi.shiftAir);
check(oi.lenient.state === 'dodge' && oi.late.state === 'block', 'L 先按、2 步內補方向＝閃避；過了寬容才按方向＝格擋', { lenient: oi.lenient, late: oi.late });
check(oi.regen.wait === 18 && oi.regen.lo === 5 && oi.regen.hi === 40 && oi.regen.back === 18, '建築恢復 18 秒，F2 面板可調 5～40 秒', oi.regen);
check(oi.panel.exists && oi.panel.shown && oi.panel.min === '5' && oi.panel.max === '40' && oi.panel.hiddenAgain, 'F2 開關調參面板（恢復時間滑桿 5～40）', oi.panel);
check(!oi.ledgeLow.none && oi.ledgeLow.onGround && oi.ledgeLow.y === oi.ledgeLow.top, '緣攀翻：跳起來按著朝牆方向，牆頂在頭頂 35 px 內 → 翻上去站好', oi.ledgeLow);
check(oi.ledgeTall.none, '緣攀翻：牆太高（構不到）就不翻', oi.ledgeTall);
check(!oi.linesJab && !oi.linesHeavy, '速度線：普通 J／K 命中不畫', { jab: oi.linesJab, heavy: oi.linesHeavy });
check(oi.linesCharge !== null && oi.linesCharge >= 0.75, '速度線：蓄力到 75% 才開始畫', oi.linesCharge);


// ===================== 遊玩大問題修正：AI 會終結（src/ai/ai-finish.js）、AI 繞路（src/ai/ai-nav.js） =====================
// 探針實測：AI 對 AI 進臨界後好幾分鐘終結不了（AI 按 K 最長 0.85 秒，到不了滿蓄 0.8、也不灌籃）；
// 掉進地鐵隧道撞支撐柱、站在單向樓板上對樓下的人空揮、走路掉進街上的地鐵口。真的跑 AI（同一套按鍵介面），AI 的亂數換成固定值，玩家那邊站著不動
legacyWave = false;
const NAV_KIT = () => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1];
  window.NK = {
    acts: [], fins: [],
    step() { g.hitstopT = 0; const s0 = g.step; while (g.step === s0) GB.frame(); if (ai.act && ai.act !== this.acts[this.acts.length - 1]) this.acts.push(ai.act); },
    rule(m) { const s = document.querySelector('#dMatch'); s.value = m; s.dispatchEvent(new Event('change')); },
    mode(m, rng) { const s = document.querySelector('#dAiMode'); s.value = m; s.dispatchEvent(new Event('change')); ai.rng = () => rng; g.dbg.ai = true; ai.reset(); },
    listen() { g.bus.on('FINISHER_TRIGGER', e => this.fins.push({ kind: e.kind, src: e.sourceId })); },
    // 放好兩個人（腳底 y），AI 那邊先釘住 x 讓他落地站穩
    put(ax, ay, bx, by) {
      GB.clearRocks(); g.dbg.ai = false; a.reset(ax, 1); b.reset(bx, -1); a.y = ay; b.y = by; a.vy = b.vy = 0; a.onGround = b.onGround = false; g.input.clear();
      for (let i = 0; i < 60; i++) { this.step(); b.x = bx; b.vx = 0; }
      this.acts.length = 0;
    },
    lv() { return b.state === 'chargeHeavy' ? b.charge / C.CHARGE.CAP[b.tier] : 0; },
  };
};
await fresh();
await page.evaluate(NAV_KIT);
const aiFix = await page.evaluate(() => {
  const g = BTL, [a, b] = g.fighters, ai = g.ai[1], out = {}, FULL = TUNE.chargeAndShockwave.shockwaveHeavyThreshold;
  NK.listen(); NK.rule('CRITICAL');
  out.cfg = { finish: { ...TUNE.trackA.aiPlus.finish }, nav: { ...TUNE.trackA.aiPlus.nav } };
  // 1 滿蓄終結：對手臨界、站在 260 px 外 → 走近、原地蓄到 ≥ 0.8＋余裕、對手在範圍內才放 → CRITICAL_CHARGE
  NK.put(3000, 1280, 3260, 1280); NK.mode('BRAWLER', 0.99); a.hp = 0;
  let t0 = g.time, rel = null, startGap = null;
  for (let i = 0; i < 120 * 10 && !a.ko; i++) {
    const lv = NK.lv(), was = ai.act; NK.step();
    if (startGap === null && b.state === 'chargeHeavy') startGap = Math.round(Math.abs(a.x - b.x));
    if (rel === null && ai.act === 'finishRelease' && was !== 'finishRelease') rel = { lv: Math.round(lv * 1000) / 1000, gap: Math.round(Math.abs(a.x - b.x)) };
  }
  out.charge = { acts: NK.acts.slice(0, 8), fins: NK.fins.slice(), ko: a.ko, sec: Math.round((g.time - t0) * 100) / 100, rel, startGap, full: FULL };
  // 2 灌籃終結：這輪擲到灌籃 → 走到貼身、E 抓人、S＋E → CRITICAL_DUNK
  GB.arena(); NK.rule('CRITICAL'); NK.fins.length = 0;
  NK.put(3000, 1280, 3400, 1280); NK.mode('BRAWLER', 0); a.hp = 0; t0 = g.time;
  for (let i = 0; i < 120 * 6 && !a.ko; i++) NK.step();
  out.dunk = { acts: NK.acts.slice(0, 8), fins: NK.fins.slice(), ko: a.ko, sec: Math.round((g.time - t0) * 100) / 100 };
  // 3 蓄到一半對手跑掉：取消蓄力（不對空氣揮）、回去追，最後還是終結
  GB.arena(); NK.rule('CRITICAL'); NK.fins.length = 0;
  NK.put(3000, 1280, 3080, 1280); NK.mode('BRAWLER', 0.99); a.hp = 0;
  for (let i = 0; i < 240 && b.state !== 'chargeHeavy'; i++) NK.step();
  const charging = b.state === 'chargeHeavy';
  for (let i = 0; i < 40; i++) NK.step();
  a.x = 3420; a.vx = 0;
  let abortAt = null, swung = false;
  for (let i = 0; i < 120 && abortAt === null; i++) { NK.step(); if (b.state === 'attack') swung = true; if (ai.act === 'finishAbort') abortAt = Math.round(Math.abs(a.x - b.x)); }
  const after = b.state;
  for (let i = 0; i < 120 * 10 && !a.ko; i++) NK.step();
  out.abort = { charging, abortAt, swung, after, acts: NK.acts.slice(0, 10), ko: a.ko, fins: NK.fins.map(f => f.kind) };
  // 4 單向樓板：AI 站在樓上的單向樓板、對手在樓下街上 → S＋Space 穿下去／走到洞口掉下去，追到同一層
  NK.rule('SANDBOX'); GB.arena(); g.dbg.ai = false;
  const W = g.world, cs = C.CELL; let slab = null;
  for (let r = 20; r < C.GROUND - 12 && !slab; r++) for (let c = 40; c < C.COLS - 40 && !slab; c++) {
    const i = r * C.COLS + c; if (!W.oneWay[i] || !W.oneWay[i - 1] || !W.oneWay[i + 1]) continue;
    let room = true; for (let k = 1; k <= 7; k++) for (const cc of [c - 1, c, c + 1]) if (W.solidCell(cc, r - k)) room = false;
    if (room) slab = { x: c * cs + 8, y: r * cs };
  }
  if (slab) {
    NK.put(slab.x + 300, C.GROUND * cs, slab.x, slab.y); NK.mode('BRAWLER', 0.5); const y0 = b.y, ts0 = g.time; let reach = null;
    for (let i = 0; i < 120 * 8 && reach === null; i++) { a.hp = Math.max(a.hp, 500); NK.step(); if (Math.abs(b.y - a.y) < 60 && Math.abs(b.x - a.x) < 160) reach = Math.round((g.time - ts0) * 100) / 100; }
    out.drop = { slab, y0: Math.round(y0), acts: NK.acts.slice(0, 8), reach, by: Math.round(b.y), ay: Math.round(a.y) };
  } else out.drop = { slab: null };
  // 5 地鐵隧道：AI 在隧道裡（3700）、對手在上面街上 → 蓄力打穿擋路的混凝土支撐柱（短按打不穿）、走到地鐵口、跳＋二段跳爬出去
  GB.arena(); NK.rule('SANDBOX');
  const pillar = () => { let n = 0; for (let r = 89; r < 100; r++) for (const c of [234, 235]) if (W.solidCell(c, r)) n++; return n; };
  NK.put(3300, 1280, 3700, 1600); NK.mode('BRAWLER', 0.5);
  const p0 = pillar(); let out5 = null, tStart = g.time, minY = b.y;
  for (let i = 0; i < 120 * 12 && out5 === null; i++) { a.hp = Math.max(a.hp, 500); NK.step(); minY = Math.min(minY, b.y); if (b.onGround && b.y <= 1290) out5 = Math.round((g.time - tStart) * 100) / 100; }
  out.tunnel = { acts: NK.acts.slice(0, 10), pillarBefore: p0, pillarAfter: pillar(), outSec: out5, by: Math.round(b.y), bx: Math.round(b.x) };
  // 6 街上的地鐵口（84～88 列＝1344～1424 px 的洞）：走過去要終結臨界的對手、中間是洞 → 跳過去，不掉進隧道
  //   （一般對打距離 AI 常常直接衝刺打過去，用「走過去終結」的路線才每次都是用走的碰到洞口）
  GB.arena(); NK.rule('CRITICAL');
  NK.put(1220, 1280, 1480, 1280); NK.mode('BRAWLER', 0.99); a.hp = 0;
  let maxY = b.y, topY = b.y, crossed = null; tStart = g.time;
  for (let i = 0; i < 120 * 5 && crossed === null; i++) { a.x = 1220; a.vx = 0; NK.step(); maxY = Math.max(maxY, b.y); topY = Math.min(topY, b.y); if (b.x < 1340) crossed = Math.round((g.time - tStart) * 100) / 100; }
  out.leap = { acts: NK.acts.slice(0, 6), crossed, maxY: Math.round(maxY), minY: Math.round(topY), bx: Math.round(b.x) };
  return out;
});
const AF = aiFix;
check(AF.charge.ko && AF.charge.fins.length === 1 && AF.charge.fins[0].kind === 'CRITICAL_CHARGE' && AF.charge.fins[0].src === 1 && AF.charge.acts.join().startsWith('finishApproach,finishCharge,finishRelease')
  && AF.charge.startGap <= AF.cfg.finish.startGapPx + 4 && AF.charge.rel && AF.charge.rel.lv >= AF.charge.full + AF.cfg.finish.levelMargin - 0.005 && AF.charge.rel.gap <= AF.cfg.finish.releaseGapPx && AF.charge.sec < 6,
  'AI 終結：對手臨界在 260 px 外 → 走近到 startGapPx 才原地蓄力，蓄到 ≥ 滿蓄門檻＋余裕、對手在範圍內才放 → 滿蓄終結（6 秒內）', AF.charge);
check(AF.dunk.ko && AF.dunk.fins.length === 1 && AF.dunk.fins[0].kind === 'CRITICAL_DUNK' && AF.dunk.fins[0].src === 1 && AF.dunk.acts.join().startsWith('finishApproach,finishGrab,finishDunk') && AF.dunk.sec < 3,
  'AI 終結：擲到灌籃 → 走到貼身 E 抓人，抓到就 S＋E 灌籃終結（3 秒內）', AF.dunk);
check(AF.abort.charging && AF.abort.abortAt !== null && AF.abort.abortAt > AF.cfg.finish.abortGapPx && !AF.abort.swung && AF.abort.after !== 'chargeHeavy' && AF.abort.ko && AF.abort.fins.length === 1,
  'AI 終結：蓄到一半對手跑出 abortGapPx → 取消蓄力（沒對空氣揮）回去追，最後還是終結', AF.abort);
check(AF.drop.slab && AF.drop.acts[0] === 'navDrop' && AF.drop.reach !== null && AF.drop.reach < 8 && Math.abs(AF.drop.by - AF.drop.ay) < 60,
  'AI 繞路：站在樓上單向樓板、對手在樓下 → 先 S＋Space 穿下去，8 秒內追到同一層', AF.drop);
check(AF.tunnel.acts.includes('navBreach') && AF.tunnel.acts.includes('navClimb') && AF.tunnel.pillarAfter < AF.tunnel.pillarBefore && AF.tunnel.outSec !== null && AF.tunnel.outSec < 9,
  'AI 繞路：掉在地鐵隧道、對手在街上 → 蓄力打穿擋路的混凝土支撐柱、走到地鐵口跳出去（9 秒內回到街上）', AF.tunnel);
check(AF.leap.acts.join().startsWith('finishApproach,navLeap') && AF.leap.crossed !== null && AF.leap.minY < 1240 && AF.leap.maxY <= 1290,
  'AI 繞路：走過去終結對手、中間是街上的地鐵口 → 跳過去，沒掉進隧道', AF.leap);

check(pageErrors.length === 0, '整個過程頁面沒有錯誤', pageErrors.slice(0, 5));
await browser.close();
console.log(JSON.stringify({ passed: passed.length, names: passed, detail: { aiFix, oi, o3, o2, o1, rally, v44, mob, up, wave, grab4, ai6, crit7, rs8, slot8, sm, live, edgeIn, stale, edgeOut, plain, weight, cleanup, carry, wallRelease, drag, embed, clash, cancel, throwRel, charge, broken, dive, summon } }, null, 2));
