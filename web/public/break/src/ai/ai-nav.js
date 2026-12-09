'use strict';
// =====================================================================
// AI 繞路（遊玩大問題修正）：原本 AI 只會「朝對手按方向」，地形一擋就原地狂打
//   實測：掉進地鐵隧道（y 1424～1600，每 320 px 一根頂天立地的支撐柱）後一直撞柱子、對手在樓下只會對空揮拳，
//   觀戰 AI 對 AI 有 40～80% 的時間待在地下層，常常 12 秒以上一動也不動
//   每次思考（AIController.update，模式行為之前）照順序看：
//     （對手「站在哪一層」：站著看現在；跳在空中看 floorMemorySec 內最後站的那層）
//     1 下樓：對手那層在下面 belowTrigPx 以上 → 站在單向樓板上就 S＋Space 往下穿；不然找旁邊的洞（要比身體寬）走過去掉下去；
//        洞在腳下卻沒掉（碎塊卡著）→ S＋K 往下砸
//     2 上樓：對手那層在上面 aboveTrigPx 以上 → 往兩邊 exitScanPx 內找一條往上通的直通道（地鐵口、破洞、
//        單向樓板算通），走到底下就跳＋二段跳，起跳後按著朝對手的方向（緣攀翻自動翻上去）；
//        通道被牆／柱子隔開 → 走到牆前面再照 3 處理（打穿）；往洞口／通道走卻 stuckSec 秒沒前進（腳邊台階等）→ 也照 3 處理
//     3 擋路：同一層追人、前面是 holeJumpMaxPx 內的洞（街上的地鐵口）→ 跳過去（track 每步看）；朝對手的方向 wallProbePx 內有實心牆（單向板不算），或按著方向 stuckSec 秒都沒前進 →
//        牆頂 hopMaxPx 內、頭上沒天花板 → 跳（高的再二段跳）過去；不然按住 K 蓄到夠打穿那種材質再放（混凝土要穿透 2 階＝蓄 1.2 秒）；
//        岩盤／蓄滿也打不穿 → 停下來不硬推；同一處連打 breachTries 次、前面實心格數都沒變少 → giveUpSec 內不再打那裡，
//        先退後一步助跑跳一次（頭上被雨遮蓋著原地跳不起來、腳邊太矮的碎塊重擊打不到），再交回一般打法
//     1、2 往洞口／出口走的路上被擋住，也照 3 的順序（先跳、再打穿），不是直接打
//   1、2 有耐心上限：在同一層繞路（找洞、找出口、爬）patienceSec 秒還在同一層 → giveUpSec 內不再上下樓、交回一般打法
//     （任何沒想到的地形死循環——例如屋頂上對著碎塊卡住的洞來回走——最多卡 patienceSec 秒）
//   只在 AI 自己站在地上、雙方都沒被打飛時介入；其他情況照原本的模式行為
// 數值：trackA.aiPlus.nav
// 載入：一般 <script>（全域多出 AINav）；在 ai-modes.js 之後、character/ai.js 之前；需要 Jump（jump.js）
// =====================================================================
const AINav = {
  KEYS: ['aboveTrigPx', 'belowTrigPx', 'exitScanPx', 'wallProbePx', 'hopMaxPx', 'stuckSec', 'stuckMovePx', 'doubleJumpDelaySec', 'breachTries', 'giveUpSec', 'holeProbePx', 'holeJumpMaxPx', 'floorMemorySec', 'patienceSec'],
  validate(t) {
    const p = t && t.trackA && t.trackA.aiPlus && t.trackA.aiPlus.nav, bad = [];
    for (const k of AINav.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.aiPlus.nav.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.aiPlus.nav; },
  // 擋得住身體的格子（單向樓板只擋從上面下來的，不算牆）
  wall(w, x, y) {
    const c = Math.floor(x / C.CELL), r = Math.floor(y / C.CELL);
    if (!w.solidCell(c, r)) return false;
    return !(w.inside(c, r) && w.oneWay && w.oneWay[r * C.COLS + c]);
  },
  bedrock(w, x, y) { return w.matAt(x, y) === M.BEDROCK; },
  // 身體這一直條要檢查的高度：腳上 6 px 起每 15 px 一格到頭頂（只看三個高度會漏掉被打得坑坑洞洞的柱子、腳邊的台階）
  bodyYs(feet, h) { const ys = []; for (let y = feet - 6; y > feet - h + 4; y -= 15) ys.push(y); ys.push(feet - h + 4); return ys; },
  // 站在 x、腳底 feet 的身體範圍有沒有被牆擋
  bodyBlocked(w, x, feet, h) { for (const y of AINav.bodyYs(feet, h)) if (AINav.wall(w, x, y)) return true; return false; },
  // 朝 dir 方向 probe 內有沒有牆；有就回傳那個 x
  wallAhead(f, dir, probe) {
    const w = f.g.world;
    for (let d = 2; d <= probe; d += 4) { const x = f.x + dir * (f.w / 2 + d); if (AINav.bodyBlocked(w, x, f.y, f.h)) return x; }
    return null;
  },
  // 前方 probe 內是不是洞（腳下沒地、往下 48 px 也沒地＝不是下階梯）；是 → 回傳洞多寬（找不到對岸＝Infinity），不是 → null
  holeAhead(f, dir, probe, maxW) {
    const w = f.g.world, ground = x => w.solidAt(x, f.y + 6) || w.solidAt(x, f.y + 48);
    for (let d = f.w / 2 + 4; d <= probe; d += 6) {
      const x0 = f.x + dir * d;
      if (ground(x0)) continue;
      for (let e = 8; e <= maxW + 8; e += 8) if (w.solidAt(x0 + dir * e, f.y + 6)) return e;
      return Infinity;
    }
    return null;
  },
  // 前方的牆要升多高才過得去（腳底要到的高度差）；頭上有天花板、或超過 hopMaxPx＋40 → null（跳不過）
  hopHeight(f, wallX, maxPx) {
    const w = f.g.world;
    for (let up = 8; up <= maxPx + 40; up += 8) {
      const feet = f.y - up;
      if (AINav.wall(w, f.x, feet - f.h)) return null;                  // 自己頭上撞到天花板
      const clear = x => !AINav.bodyBlocked(w, x, feet, f.h) && !AINav.wall(w, x, feet - 2);   // 腳底也要過得去（bodyBlocked 最低只看到腳上 20 px）
      if (clear(wallX) && clear(wallX + Math.sign(wallX - f.x) * f.w / 2)) return up;
    }
    return null;
  },
  // x 這一直條，從腳底 feet 往上到 topFeet（腳要到的高度）身體都過得去嗎（單向樓板算通）
  shaftClear(w, x, feet, topFeet, h) {
    for (let y = feet - h - 2; y >= topFeet - h; y -= 8) for (const dx of [-10, 0, 10]) if (AINav.wall(w, x + dx, y)) return false;
    return true;
  },
  // x 這裡是不是掉得下去的洞：整個身體寬（±14 px）腳下 2 格都空、也不是單向樓板（比身體窄的縫掉不下去）
  holeAt(w, x, feet) {
    const cs = C.CELL;
    for (const dx of [-14, -7, 0, 7, 14]) {
      if (AINav.wall(w, x + dx, feet + 6) || AINav.wall(w, x + dx, feet + 22)) return false;
      if (w.oneWay && w.oneWay[Math.floor((feet + 6) / cs) * C.COLS + Math.floor((x + dx) / cs)]) return false;
    }
    return true;
  },
  // 往兩邊找：要上樓的通道（mode 'up'）或要掉下去的洞（mode 'down'）
  //   回傳 { x, blockX }：x＝目標；blockX＝走過去的路上先碰到的牆（要先打穿），沒有＝null
  findPath(f, mode, targetFeet, maxPx) {
    const w = f.g.world, cs = C.CELL; let best = null;
    for (const s of [-1, 1]) {
      let blockX = null;
      for (let d = 0; d <= maxPx; d += cs / 2) {
        const x = f.x + s * d;
        if (x < 3 * cs || x > (C.COLS - 3) * cs) break;
        if (d > 0 && blockX === null && AINav.bodyBlocked(w, x + s * f.w / 2, f.y, f.h)) {
          if (AINav.bedrock(w, x + s * f.w / 2, f.y - f.h / 2)) break;   // 岩盤：這邊走不通
          blockX = x;
        }
        let ok;
        if (mode === 'up') ok = AINav.shaftClear(w, x, f.y, targetFeet, f.h);
        else ok = AINav.holeAt(w, x, f.y);
        if (!ok) continue;
        const cost = d + (blockX !== null ? 400 : 0) + Math.abs(x - f.opp.x) * 0.3;
        if (!best || cost < best.cost) best = { x, blockX, cost };
        break;   // 這一邊最近的就好
      }
    }
    return best;
  },
  // 每步：按著方向卻沒前進多久了（卡牆偵測）；回傳 true＝這一步起跳過洞
  //       ＋同一層追人、前面 holeProbePx 內是洞（街上的地鐵口）→ 馬上跳過去（思考間隔 0.13 秒，走／跑的會在兩次思考之間直接走進洞裡，所以每步看）
  track(ai, dt) {
    const f = ai.f, P = AINav.P(), d = ai.dirX(), o = f.opp;
    if (o.onGround) { ai.oppFloorY = o.y; ai.oppFloorT = f.g.time; }   // 對手最後站在哪一層（一直跳的人也看得出他在樓上還樓下）
    if (d) ai.navDir = d;   // 思考時按鍵已經清掉了，卡住的方向記在這裡
    if (!d || !f.onGround || f.state === 'chargeHeavy' || f.state === 'attack') { ai.navStuck = 0; ai.navX = f.x; return false; }
    if (ai.navX === undefined || Math.abs(f.x - ai.navX) > P.stuckMovePx) { ai.navX = f.x; ai.navStuck = 0; }
    else ai.navStuck = (ai.navStuck || 0) + dt;
    if (!ai.seq.length && !f.launched && !f.grabTarget && !o.launched && Math.abs(o.y - f.y) < 60 && Math.abs(o.x - f.x) > 60 && sgn(o.x - f.x) === d) {
      const hole = AINav.holeAhead(f, d, P.holeProbePx, P.holeJumpMaxPx);
      if (hole !== null && hole <= P.holeJumpMaxPx) {
        ai.press('jump'); if (hole > 110) ai.after(P.doubleJumpDelaySec, () => ai.press('jump'));
        ai.think = Math.max(ai.think, 0.45); ai.act = 'navLeap';
        return true;   // 這一步就是起跳，AIController 不再跑別的
      }
    }
    return false;
  },
  climb(ai, dir) {
    const P = AINav.P();
    ai.setDir(0); ai.press('jump');
    ai.after(P.doubleJumpDelaySec, () => { ai.press('jump'); ai.setDir(dir); });
    ai.think = P.doubleJumpDelaySec + 0.45;
  },
  // 打穿這格要多少穿透階（TIER_FLOOR 歸零的最低階：混凝土／柏油／鐵格柵 2、鋼骨 3）；空氣 0、岩盤 null
  needTier(w, x, y) {
    const m = w.matAt(x, y); if (!m) return 0;
    const fl = TIER_FLOOR[MATS[m].cls]; if (!fl) return 0;
    for (let t = 0; t < fl.length; t++) if (fl[t] === 0) return t;
    return null;
  },
  // 打穿要按住 K 幾秒：重擊打到牆的穿透階＝max(戰勢階, floor(蓄力值 × 4))（game.envStrike）；0＝短按；蓄滿也不夠＝null
  breachHold(f, need) {
    if (need === null) return null;
    if (need <= f.tier) return 0.06;
    const u = need / 4 / C.CHARGE.CAP[f.tier] + 0.03;
    if (u > 1) return null;
    return Math.max(u * TUNE.trackA.charge.maxChargeTimeSec, TUNE.chargeAndShockwave.chargeHoldThresholdSec + 0.05);
  },
  // 身體前面兩直條（wx 跟再往前一格）還有幾格實心：打牆有沒有進度看這個
  solidAhead(w, wx, dir, feet, h) { let n = 0; for (const x of [wx, wx + dir * C.CELL]) for (const y of AINav.bodyYs(feet, h)) if (AINav.wall(w, x, y)) n++; return n; },
  // 打穿：朝牆按住 K 到夠打穿那種材質（短按 K 打不穿混凝土，只會裂）
  //   同一個地方連打 breachTries 次、前面的實心格數都沒變少（打不動）→ 回傳 false，giveUpSec 內不再打這裡；有變少＝有進度，次數重算
  //   打不穿（岩盤、蓄滿也不夠）→ 'hard'
  breach(ai, dir, wx) {
    const f = ai.f, w = f.g.world, P = AINav.P(), now = f.g.time;
    if (ai.navGiveUp && now < ai.navGiveUp.until && Math.abs(ai.navGiveUp.x - wx) < 40 && Math.abs(ai.navGiveUp.y - f.y) < 48) return false;
    let need = 0, any = false;
    for (const y of AINav.bodyYs(f.y, f.h)) if (AINav.wall(w, wx, y)) { any = true; const n = AINav.needTier(w, wx, y); if (n === null) return 'hard'; need = Math.max(need, n); }
    if (!any) return false;   // 這裡根本沒牆（卡住的是別的東西）：打空氣沒用
    const hold = AINav.breachHold(f, need);
    if (hold === null) return 'hard';
    const m = ai.navBreach, solid = AINav.solidAhead(w, wx, dir, f.y, f.h);
    if (m && Math.abs(m.x - wx) < 40 && Math.abs(m.y - f.y) < 48 && now - m.t < 8) { if (solid < m.solid) m.n = 1; else m.n++; m.t = now; m.solid = solid; }
    else ai.navBreach = { x: wx, y: f.y, n: 1, t: now, solid };
    if (ai.navBreach.n > P.breachTries) { ai.navGiveUp = { x: wx, y: f.y, until: now + P.giveUpSec }; ai.navBreach = null; return false; }
    ai.setDir(dir); ai.hold.add('heavy');
    ai.after(hold, () => ai.hold.delete('heavy'));
    ai.after(hold + 0.08, () => ai.setDir(0));
    ai.think = hold + 0.45;
    return true;
  },
  // 擋在 dir 方向（wx 處）的東西：跳得過就跳（高的二段跳），不然蓄力打穿，打不穿就停下來（不原地硬推）
  obstacle(ai, dir, wx) {
    const f = ai.f, P = AINav.P();
    ai.navStuck = 0; ai.navX = f.x;
    const h = AINav.hopHeight(f, wx, P.hopMaxPx);
    if (h !== null && h <= P.hopMaxPx) {
      ai.setDir(dir); ai.press('jump');
      if (h > 150) ai.after(P.doubleJumpDelaySec, () => ai.press('jump'));
      ai.think = h > 150 ? P.doubleJumpDelaySec + 0.3 : 0.35; ai.act = 'navHop'; return true;
    }
    if (!AINav.bodyBlocked(f.g.world, wx, f.y, f.h)) {   // 卡住了但身體前面看不到牆（角色、斜坡碎塊之類）：小跳一下
      ai.setDir(dir); ai.press('jump'); ai.think = 0.35; ai.act = 'navHop'; return true;
    }
    const b = AINav.breach(ai, dir, wx);
    if (b === true) { ai.act = 'navBreach'; return true; }
    if (b === 'hard') { ai.setDir(0); ai.think = 0.35; ai.act = 'navWait'; return true; }   // 打不穿（岩盤、蓄滿也不夠）：停下來，不要原地硬推
    // 同一處打不動、先放棄一陣子：giveUpSec 內退後一步助跑跳一次（原地跳不起來的地方：頭上被蓋著、腳邊太矮打不到的碎塊）
    const now = f.g.time;
    if (ai.navBackAt === undefined || ai.navBackAt === null || now - ai.navBackAt > P.giveUpSec) {
      ai.navBackAt = now;
      ai.setDir(-dir);
      ai.after(0.3, () => { ai.setDir(dir); ai.press('jump'); });
      ai.after(0.3 + P.doubleJumpDelaySec, () => ai.press('jump'));
      ai.think = 0.3 + P.doubleJumpDelaySec + 0.35; ai.act = 'navBackHop'; return true;
    }
    return false;   // 助跑也試過了：交回一般打法（出拳、跳也會順便削牆），不要站著發呆
  },
  // 往 dir 走：按著方向 stuckSec 秒都沒前進（牆、腳邊的台階、偵測不到的東西擋著）→ 當成擋路處理；回傳 true＝處理了
  stuckWalk(ai, dir) {
    const f = ai.f, P = AINav.P();
    if ((ai.navStuck || 0) < P.stuckSec || ai.navDir !== dir) return false;
    return AINav.obstacle(ai, dir, AINav.wallAhead(f, dir, P.wallProbePx) ?? f.x + dir * (f.w / 2 + 4));
  },
  // 上下樓的耐心：同一層（高度差 40 px 內）連續想上下樓超過 patienceSec → 暫停 giveUpSec；回傳 false＝這次不要上下樓
  //   換了一層、或超過 1 秒沒想上下樓 → 重新計時
  patience(ai) {
    const f = ai.f, P = AINav.P(), now = f.g.time, m = ai.navPat;
    if (ai.navPause && now < ai.navPause) return false;
    if (!m || Math.abs(m.y - f.y) > 40 || now - m.last > 1) { ai.navPat = { y: f.y, t0: now, last: now }; return true; }
    m.last = now;
    if (now - m.t0 > P.patienceSec) { ai.navPause = now + P.giveUpSec; ai.navPat = null; return false; }
    return true;
  },
  // 回傳 true＝這次思考由繞路處理了
  think(ai, o) {
    const f = ai.f, opp = f.opp, P = AINav.P();
    if (!f.onGround || f.launched || f.grabTarget || opp.launched || opp.ko || f.state === 'chargeHeavy') return false;
    const dx = o.x - f.x, dy = o.y - f.y, dir = sgn(dx) || f.facing;
    // 對手站在哪一層：track 每步記的「最後站著的位置」，floorMemorySec 內有效（不然對一直跳的人永遠不上樓、不下樓）
    //   不能拿 o（反應延遲 0.17 秒的快照）的高度配現在的 onGround：兩邊同時落地時快照還在空中 → 誤判對手在樓上 → 兩個 AI 互相「上樓」跳一整場
    const floorY = ai.oppFloorT !== undefined && f.g.time - ai.oppFloorT <= P.floorMemorySec ? ai.oppFloorY : null;
    const fdy = floorY === null ? 0 : floorY - f.y;
    // 1 下樓
    if (fdy > P.belowTrigPx && AINav.patience(ai)) {
      if (Jump.onOneWay(f)) { ai.hold.add('down'); ai.press('jump'); ai.after(0.12, () => ai.hold.delete('down')); ai.think = 0.3; ai.act = 'navDrop'; return true; }
      const p = AINav.findPath(f, 'down', floorY, P.exitScanPx);
      if (p) {
        const near = p.blockX !== null && Math.abs(p.blockX - f.x) < P.wallProbePx + f.w;
        if (near) { const bd = sgn(p.blockX - f.x); if (AINav.obstacle(ai, bd, p.blockX + bd * f.w / 2)) return true; }   // 往洞走的路上被擋：先跳、再打穿
        if (!near) {
          // 洞就在腳下卻沒掉下去（碎塊卡著、邊緣撐住）→ S＋K 往下砸開；腳下是岩盤就不砸
          if (Math.abs(p.x - f.x) <= 6) {
            if (AINav.needTier(ai.g.world, f.x, f.y + 6) === null) return false;
            const now = f.g.time, m = ai.navDigAt;   // 同一處砸了 breachTries 次還在 → giveUpSec 內交回一般打法
            if (m && Math.abs(m.x - f.x) < 24 && Math.abs(m.y - f.y) < 24 && now - m.t < P.giveUpSec) { if (m.n >= P.breachTries) return false; m.n++; }
            else ai.navDigAt = { x: f.x, y: f.y, t: now, n: 1 };
            ai.setDir(0); ai.hold.add('down'); ai.hold.add('heavy');
            ai.after(0.06, () => ai.hold.delete('heavy')); ai.after(0.12, () => ai.hold.delete('down'));
            ai.think = 0.5; ai.act = 'navDig'; return true;
          }
          const d = p.x > f.x ? 1 : -1;   // 注意 sgn(0) 是 1：洞在正下方時不能拿它決定方向
          if (AINav.stuckWalk(ai, d)) return true;
          ai.setDir(d); ai.act = 'navToHole'; return true;
        }
      }
    }
    // 2 上樓
    if (fdy < -P.aboveTrigPx && AINav.patience(ai)) {
      const target = Math.max(floorY, f.y - P.hopMaxPx - 60);   // 一次最多爬這麼高（中間有單向樓板就分段爬）
      const p = AINav.findPath(f, 'up', target, P.exitScanPx);
      if (p) {
        const near = p.blockX !== null && Math.abs(p.blockX - f.x) < P.wallProbePx + f.w;
        if (near) { const bd = sgn(p.blockX - f.x); if (AINav.obstacle(ai, bd, p.blockX + bd * f.w / 2)) return true; }   // 往出口走的路上被擋：先跳、再打穿
        if (!near) {
          if (Math.abs(p.x - f.x) <= 10) { AINav.climb(ai, dir); ai.act = 'navClimb'; return true; }
          const d = sgn(p.x - f.x); if (AINav.stuckWalk(ai, d)) return true;
          ai.setDir(d); ai.act = 'navToExit'; return true;
        }
      }
    }
    // 3 擋路（同一層的洞在 track 每步看）
    if (Math.abs(dx) > 60 && Math.abs(dy) < 220) {
      let wx = AINav.wallAhead(f, dir, P.wallProbePx);
      if (wx === null && (ai.navStuck || 0) >= P.stuckSec) wx = f.x + dir * (f.w / 2 + 4);
      if (wx !== null) return AINav.obstacle(ai, dir, wx);
    }
    return false;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(AINav.validate);
