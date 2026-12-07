'use strict';
// =====================================================================
// V4.4 狂戰宿敵 AI 三模式（Track A，C6）：Debug 面板「AI 模式」即時切換（g.dbg.aiMode）
//   DUMMY   木樁沙盒型：只受擊、不反攻（被打飛照樣會受身），拼拳不選招
//   BRAWLER 熱血對轟型：主動拼拳——對手出重擊／蓄力就用 K 對轟，距離剛好自己先蓄力；
//           對手在遠處蓄力 → 撿石頭砸過去打斷（會算拋物線：水平丟會掉到對手腳下就斜上拋；撿不到就衝上去打）
//   PHANTOM 立體鬼魅型：中距離起跳＋二段跳到對手頭上 S＋K 下砸；貼身時 Q 在對手背後立牆、接 K 把人打進牆；
//           對手防禦 → E 抓人（可破防）、攜帶中 Shift 往最近的牆拖（刷牆）
//   沒列到的情況照原本的 AI（AIController 的經典行為）
//
// 拼拳（三模式共用，木樁除外）：禁止純隨機，傾向固定、看得懂，而且提早亮架勢（clashTellDelaySec）
//   1 落後一回合 → COUNTER（L 化勁）
//   2 上一回合平手 → SPEED（J 變招）
//   3 第 1 回合、進場那招蓄力等級 ≥ clashHighChargeLevel → POWER（K 剛拳）
//   4 上一回合贏了 → 再出一樣的
//   5 其他 → 熱血出 POWER、鬼魅出 SPEED（個性）
//   clashTendencyChance（0.8）照傾向出；其他時候直接出「剋專家」那招（專家會出剋傾向的招 → 再剋回去）。
//   鬼魅改成先亮傾向、phantomFeintAtSec 再假動作換成剋專家那招（機率 phantomFeintChance）——看到最後再出就破得了
// 數值：trackA.ai
// 載入：一般 <script>（全域多出 AIModes）；執行時需要 V44、TUNE、C、AIController 的按鍵介面
// =====================================================================
const AIModes = {
  KEYS: ['clashTellDelaySec', 'clashTendencyChance', 'clashHighChargeLevel', 'phantomFeintChance', 'phantomFeintAtSec',
    'brawlerThrowMinGapPx', 'brawlerHeavyChance', 'brawlerChargeSec', 'phantomDiveMinGapPx', 'phantomDiveMaxGapPx',
    'phantomDiveRangePx', 'phantomWallGapPx', 'phantomScrapeScanPx'],
  MODES: ['DUMMY', 'BRAWLER', 'PHANTOM'],
  INPUT: Object.freeze({ POWER: 'heavy', SPEED: 'light', COUNTER: 'block' }),
  HEAVY_IDS: new Set(['heavy', 'heavyUp', 'slam', 'meteor']),
  validate(t) {
    const a = t && t.trackA && t.trackA.ai, bad = [];
    for (const k of AIModes.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.ai.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.ai; },
  // RPS：誰剋 t（K 剋 J → beatenBy('SPEED') = 'POWER'）
  beatenBy(t) { for (const k in V44.CLASH_BEATS) if (V44.CLASH_BEATS[k] === t) return k; return null; },
  // 進場那招的蓄力等級（蓄了上限的幾成，跟衝擊波同一個定義）
  levelOf(m, f) { if (!m) return 0; return m.level ?? clamp((m.charge || 0) / C.CHARGE.CAP[f.tier], 0, 1); },

  // ---------- 拼拳：這一回合要出什麼（純函式，方便測） ----------
  // x：{ own（自己的拉鋸值）, last（上一回合結果或 null）, round, selfIdx, sideIdx, level }
  clashPlan(mode, x, rng = Math.random, P = AIModes.P()) {
    let tend, why;
    if (x.own < 0) { tend = 'COUNTER'; why = 'behind'; }
    else if (x.last && x.last.outcome === 'DRAW') { tend = 'SPEED'; why = 'afterDraw'; }
    else if (x.round === 1 && x.level >= P.clashHighChargeLevel) { tend = 'POWER'; why = 'highCharge'; }
    else if (x.last && x.last.winner === x.selfIdx && x.last.choices[x.sideIdx]) { tend = x.last.choices[x.sideIdx]; why = 'repeatWin'; }
    else { tend = mode === 'PHANTOM' ? 'SPEED' : 'POWER'; why = 'habit'; }
    const counter = AIModes.beatenBy(tend), deviate = AIModes.beatenBy(counter);   // 專家出 counter → 再剋回去
    const plan = { mode, tend, why, tell: tend, at: P.clashTellDelaySec, feint: null, feintAt: P.phantomFeintAtSec };
    if (mode === 'PHANTOM' && rng() < P.phantomFeintChance) plan.feint = deviate;
    else if (rng() >= P.clashTendencyChance) { plan.tell = deviate; plan.why += '+deviate'; }
    return plan;
  },
  // 每步（凍結中）：照計畫按鍵；跟玩家一樣走按鍵介面（K／J／L），由 fighter 的 clashFreeze 記下來
  clashStep(ai) {
    const f = ai.f, M = ai.g.clashManager, c = M && M.active, s = M && M.side(f);
    ai.hold.clear();
    if (!c || !s || ai.mode === 'DUMMY') return null;
    const key = c.id + ':' + c.round;
    if (ai.clashKey !== key) {
      const sideIdx = c.sides.indexOf(s), last = c.rounds[c.rounds.length - 1] || null;
      ai.clashKey = key;
      ai.clashPlan = AIModes.clashPlan(ai.mode, { own: sideIdx ? -c.adv : c.adv, last, round: c.round, selfIdx: f.idx, sideIdx, level: AIModes.levelOf(s.move, f) }, ai.rng);
      ai.clashLog.push(ai.clashPlan); if (ai.clashLog.length > 60) ai.clashLog.shift();
    }
    const p = ai.clashPlan, F = TUNE.clashRps.feintAllowWindowSec;
    if (!s.choice && c.t >= p.at - 1e-9) ai.press(AIModes.INPUT[p.tell]);
    else if (p.feint && s.choice === p.tell && !s.changed && c.t >= p.feintAt - 1e-9 && c.t < F - 1e-9) ai.press(AIModes.INPUT[p.feint]);
    return p;
  },

  // ---------- 模式：回傳 true＝這次思考由模式處理了（不跑經典行為） ----------
  think(ai, o, k) {
    if (ai.mode === 'BRAWLER') return AIModes.brawler(ai, o, k);
    if (ai.mode === 'PHANTOM') return AIModes.phantom(ai, o, k);
    return false;
  },
  brawler(ai, o, k) {
    const f = ai.f, g = ai.g, P = AIModes.P();
    // 對手在蓄力：手上有東西就朝他丟；離得遠就去撿石頭；不然衝上去打斷
    if (o.state === 'chargeHeavy') {
      if (f.carried) {
        const lob = AIModes.lobThrow(f, o, k.gap);
        ai.setDir(k.dir); if (lob.up) ai.hold.add('up');
        ai.press('object'); ai.think = lob.t + 0.1; ai.act = 'throwAtCharge'; return true;   // 丟完先看石頭飛，不要衝到石頭前面
      }
      if (k.gap > P.brawlerThrowMinGapPx && g.worldBridge && g.worldBridge.queryNearestDebris(f)) { ai.press('object'); ai.act = 'pickRock'; return true; }
      ai.setDir(k.dir);
      if (k.gap > 90 && f.cd.DASH <= 0) { ai.press('dash'); ai.after(0.12, () => ai.hold.add('light')); }
      else ai.hold.add('light');
      ai.act = 'rushCharge'; return true;
    }
    if (f.carried) return false;
    // 對手重擊起手：K 短按迎上去對轟
    if (k.gap <= 190 && o.startup && AIModes.HEAVY_IDS.has(o.move)) {
      ai.setDir(k.dir); ai.hold.add('heavy'); ai.after(0.06, () => ai.hold.delete('heavy')); ai.think = 0.3; ai.act = 'meetHeavy'; return true;
    }
    // 距離剛好：自己先蓄力，逼對手拼拳
    if (k.gap >= 80 && k.gap <= 220 && f.onGround && ai.rng() < P.brawlerHeavyChance) {
      ai.setDir(k.dir); ai.hold.add('heavy'); ai.after(P.brawlerChargeSec, () => ai.hold.delete('heavy')); ai.think = P.brawlerChargeSec + 0.15; ai.act = 'chargeIn'; return true;
    }
    return false;
  },
  phantom(ai, o, k) {
    const f = ai.f, g = ai.g, P = AIModes.P();
    // 空中下砸：到對手頭上就 S＋K（短按＝下砸）；還沒到就往對手飄
    if (ai.diving) {
      if (f.onGround || f.launched) { ai.diving = false; return false; }
      const dx = o.x - f.x;
      if (Math.abs(dx) < P.phantomDiveRangePx && f.y < o.y - 40) {
        ai.hold.add('down'); ai.hold.add('heavy');
        ai.after(0.06, () => ai.hold.delete('heavy')); ai.after(0.12, () => ai.hold.delete('down'));
        ai.diving = false; ai.think = 0.3; ai.act = 'dive'; return true;
      }
      ai.setDir(sgn(dx)); return true;
    }
    if (f.carried) return false;
    // 破防：對手在防禦而且貼身 → E 抓（可破 L），攜帶中往最近的牆拖（刷牆）
    if ((o.state === 'block' || o.state === 'blockstun') && k.gap < C.IMPACT.GRAB_RANGE - 6) {
      const wd = AIModes.wallDir(g, f, P.phantomScrapeScanPx) || f.facing;
      ai.press('object'); ai.after(0.14, () => { ai.setDir(wd); ai.press('dash'); });
      ai.think = 0.5; ai.act = 'guardGrab'; return true;
    }
    // 貼身：在對手背後立牆（Q 往面向 118 px），接 K 把人打進牆
    //   牆 3 格寬、對齊格線：牆的內緣離自己 86～102 px（最近＝118 − 2×16）；對手半身 14 px → 距離 ≤ 72 才保證不蓋到人（phantomWallGapPx 70）
    if (k.gap < P.phantomWallGapPx && f.onGround && g.time >= g.summonNext[f.idx] && !AIModes.wallDir(g, f.opp, 64)) {
      // 按住方向一下＝面向對手叫牆，馬上放開站定：一直往前走會把對手擠進牆的格子，牆就長不出來
      ai.setDir(k.dir); ai.press('summon'); ai.after(1 / 60, () => ai.setDir(0));
      // 召喚的牆 SUMMON_WAIT（0.35 秒）後才變實心：等它長好再揮 K，不然人飛過去時那裡還是空的
      ai.after(C.CITY.SUMMON_WAIT, () => { ai.setDir(0); ai.hold.add('heavy'); ai.after(0.06, () => ai.hold.delete('heavy')); });
      ai.think = C.CITY.SUMMON_WAIT + 0.3; ai.act = 'wallSlam'; return true;
    }
    // 中距離：起跳＋二段跳到對手頭上
    if (f.onGround && k.gap >= P.phantomDiveMinGapPx && k.gap <= P.phantomDiveMaxGapPx) {
      ai.setDir(k.dir); ai.press('jump'); ai.after(0.26, () => ai.press('jump'));
      ai.diving = true; ai.think = 0.3; ai.act = 'leap'; return true;
    }
    return false;
  },
  // 手上的殘骸要不要往上拋：水平丟出去，飛到對手那裡時會掉多少（殘骸受重力）；會掉到對手腳下就按住 W 斜上 45 度
  //   回傳 { up, t }：t＝大約幾秒飛到（丟完先等這麼久再想下一步）
  lobThrow(f, o, gap) {
    const d = f.carried, v = f.throwSpeed(d), grav = C.GRAVITY * (d.g ?? 1);
    const tFlat = gap / v, drop = 0.5 * grav * tFlat * tFlat;
    if (d.y + drop <= o.y - 10) return { up: false, t: tFlat };
    return { up: true, t: gap / (v * Math.SQRT1_2) };
  },
  // 胸口高度往左右掃，最近的牆在哪一邊（-1／1）；maxPx 內都沒有＝0
  wallDir(g, f, maxPx) {
    const y = f.y - f.h / 2, w = g.world;
    for (let d = 0; d <= maxPx; d += C.CELL / 2) {
      for (const s of [f.facing, -f.facing]) if (w.solidAt(f.x + s * (f.w / 2 + d), y)) return s;
    }
    return 0;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(AIModes.validate);
