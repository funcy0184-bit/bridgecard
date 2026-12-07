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

check(pageErrors.length === 0, '整個過程頁面沒有錯誤', pageErrors.slice(0, 5));
await browser.close();
console.log(JSON.stringify({ passed: passed.length, names: passed, detail: { sm, live, edgeIn, stale, edgeOut, plain, weight } }, null, 2));
