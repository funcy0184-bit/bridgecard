'use strict';
// =====================================================================
// AI 會終結（遊玩大問題修正）：對手進「臨界」（臨界擊潰，hp 0）時，AI 主動去拿終結
//   原本 AI 按 K 最長 0.85 秒，蓄力等級最多 ≈ 0.43，永遠到不了終結門檻 0.8（要按 1.6 秒），也從來不灌籃
//   → 對戰中 AI 只能靠偶爾的拼拳決勝終結，觀戰 AI 對 AI 進臨界後可以拖好幾分鐘都結束不了
//   做法（跟玩家一樣走按鍵介面）：
//     1 手上抓著臨界的對手 → 按住 S＋E＝灌籃（終結第 2 類）
//     2 每輪 dunkChance 的機率改走到貼身（dunkGapPx 內）、對手站在地上 → E 抓人，下一步就灌籃
//       這次臨界裡蓄力每被打斷一次，灌籃機率多 dunkChancePerFail（最多 0.9）：對手一直亂打、蓄不滿 → 改去抓人（實測亂按的對手可以讓 AI 蓄力被打斷整整 3 分鐘）
//     3 approachGapPx 內、同一層：先走到 startGapPx 內（不亂打輕拳，免得把臨界的人越打越遠），再按住 K 原地蓄力
//        （蓄力中摩擦力會吃掉 72 px/s 的蓄力前進，玩家也一樣，所以要先走近才蓄）
//        等級 ≥ 門檻＋levelMargin 而且對手在 releaseGapPx／releaseDyPx 內才放開＝滿蓄重擊（終結第 1 類）
//        對手跑出 abortGapPx 外＝取消蓄力（abort，跟觸控拖出去取消同一個輸入）回去追；蓄超過 maxHoldSec 還沒對到＝放掉
//        被打斷或放完 → retrySec 後才再來（中間照原本的 AI 打）；前面有牆擋路／卡住 → 交給繞路（ai-nav.js）
//   蓄力中沒有霸體：玩家看到 AI 蓄滿（0.5／0.8 的拳頭閃光）可以衝上去打斷，這是刻意留的攻防
// 數值：trackA.aiPlus.finish
// 載入：一般 <script>（全域多出 AIFinish）；在 ai-modes.js 之後、character/ai.js 之前；AIController.update 每步呼叫 step
// =====================================================================
const AIFinish = {
  KEYS: ['approachGapPx', 'startGapPx', 'abortGapPx', 'releaseGapPx', 'releaseDyPx', 'levelMargin', 'maxHoldSec', 'retrySec', 'dunkChance', 'dunkChancePerFail', 'dunkGapPx'],
  validate(t) {
    const p = t && t.trackA && t.trackA.aiPlus && t.trackA.aiPlus.finish, bad = [];
    for (const k of AIFinish.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.aiPlus.finish.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.aiPlus.finish; },
  // 對手現在可以被終結嗎（臨界擊潰、hp 0、還沒倒、正在打）
  wants(ai) {
    const g = ai.g, o = ai.f.opp;
    return g.mode === 'fight' && !g.inputLock && typeof Critical !== 'undefined' && Critical.isCritical(o) && !o.ko;
  },
  // 這一輪走灌籃的機率：蓄力被打斷越多次越想抓人
  dunkOdds(ai, P = AIFinish.P()) { return Math.min(0.9, P.dunkChance + (ai.finFails || 0) * P.dunkChancePerFail); },
  stop(ai, cool = 0, interrupted = false) {
    if (ai.fin && interrupted) ai.finFails = (ai.finFails || 0) + 1;   // 蓄力被打斷（被打飛、被抓、被打出蓄力姿勢）
    if (ai.fin) ai.hold.delete('heavy');
    ai.fin = null; ai.finPlan = null; ai.finCool = Math.max(ai.finCool || 0, cool);
    if (ai.dunking) { ai.hold.delete('down'); ai.dunking = false; }
  },
  // 每步呼叫：回傳 true＝這一步由終結邏輯處理（AIController 不再跑一般行為）
  step(ai, dt) {
    const f = ai.f, o = f.opp, P = AIFinish.P();
    if (ai.finCool > 0) ai.finCool -= dt;
    if (!AIFinish.wants(ai)) { if (ai.fin || ai.dunking || ai.finPlan) AIFinish.stop(ai); ai.finFails = 0; return false; }
    // 1 抓著臨界的對手 → 灌籃
    if (f.grabTarget === o) {
      ai.hold.delete('heavy'); ai.setDir(0); ai.hold.add('down');
      if (!ai.dunking) { ai.dunking = true; ai.seq.length = 0; ai.press('object'); }
      ai.act = 'finishDunk'; return true;
    }
    if (ai.dunking) { ai.hold.delete('down'); ai.dunking = false; }
    if (f.launched || f.grabbedBy || f.state === 'embedded' || f.state === 'clashFreeze' || f.state === 'held') { if (ai.fin) AIFinish.stop(ai, P.retrySec, true); return false; }
    const dx = o.x - f.x, gap = Math.abs(dx), dy = o.y - f.y;
    // 3 蓄力中：邊蓄邊靠近，等級夠、對到了才放
    if (ai.fin) {
      ai.fin.t += dt;
      if (f.state === 'chargeHeavy') ai.fin.entered = true;
      else if (ai.fin.entered || ai.fin.t > 0.6) { AIFinish.stop(ai, P.retrySec, true); return false; }   // 被打斷／沒進得去蓄力
      ai.hold.add('heavy');
      const level = f.state === 'chargeHeavy' ? f.charge / C.CHARGE.CAP[f.tier] : 0;
      const ready = level >= TUNE.chargeAndShockwave.shockwaveHeavyThreshold + P.levelMargin;
      const inRange = gap <= P.releaseGapPx && Math.abs(dy) <= P.releaseDyPx;
      ai.setDir(Math.abs(dx) > 4 ? sgn(dx) : 0);   // 只用來轉身面向對手（蓄力中的前進被摩擦力吃掉）
      if (ready && inRange) {
        ai.hold.delete('heavy'); ai.fin = null; ai.finCool = P.retrySec; ai.think = 0.35; ai.act = 'finishRelease';
        return true;
      }
      if (gap > P.abortGapPx || Math.abs(dy) > P.releaseDyPx * 2) {   // 對手跑遠了：取消蓄力回去追，不要對空氣揮
        ai.hold.delete('heavy'); ai.press('abort'); ai.fin = null; ai.finCool = 0.15; ai.think = 0.2; ai.act = 'finishAbort';
        return true;
      }
      if (ai.fin.t > P.maxHoldSec) { ai.hold.delete('heavy'); ai.fin = null; ai.finCool = P.retrySec; ai.think = 0.3; ai.act = 'finishGiveUp'; return true; }
      ai.act = 'finishCharge'; return true;
    }
    if (ai.finCool > 0 || !f.onGround || f.state === 'chargeHeavy' || f.carried) return false;
    const free = ['idle', 'walk', 'run', 'crouch', 'land'].includes(f.state) || f.state === 'dash';
    if (!free || gap > P.approachGapPx || Math.abs(dy) > 80) return false;
    // 這一輪要灌籃還是蓄力（每輪擲一次：dunkOdds 的機率走到貼身抓人）
    if (!ai.finPlan) ai.finPlan = ai.rng() < AIFinish.dunkOdds(ai, P) ? 'dunk' : 'charge';
    const near = ai.finPlan === 'dunk' ? P.dunkGapPx : P.startGapPx;
    // 還太遠：直接走過去（前面有牆或卡住了就交給繞路）
    if (gap > near) {
      const NP = AINav.P();
      if ((ai.navStuck || 0) >= NP.stuckSec * 0.5 || AINav.wallAhead(f, sgn(dx), NP.wallProbePx) !== null) return false;
      ai.hold.delete('heavy'); ai.hold.delete('light'); ai.setDir(sgn(dx)); ai.act = 'finishApproach';
      return true;
    }
    // 2 貼身＋對手站在地上 → 抓人，抓到下一步就灌籃（對手在空中就改蓄力）
    if (ai.finPlan === 'dunk' && o.onGround && !o.launched) {
      ai.finPlan = null; ai.hold.clear(); ai.seq.length = 0; ai.setDir(sgn(dx)); ai.press('object'); ai.finCool = 0.5; ai.think = 0.25; ai.act = 'finishGrab';
      return true;
    }
    ai.finPlan = null;
    // 3 開始蓄力
    ai.hold.clear(); ai.seq.length = 0; ai.hold.add('heavy'); ai.setDir(sgn(dx) || f.facing);
    ai.fin = { t: 0, entered: false }; ai.act = 'finishCharge';
    return true;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(AIFinish.validate);
