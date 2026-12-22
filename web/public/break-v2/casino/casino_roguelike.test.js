// =====================================================================
// V5.0 OVERDRIVE IMPACT — 地下賭盤 & Roguelike 進化核心引擎自動化邊界測試
// 執行方式：node web/public/break-v2/casino/casino_roguelike.test.js
// =====================================================================

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import {
  OverdriveRoguelikeDraft,
  buildFighterFromState,
  generateDraftChoices,
  applyDraftChoice,
} from './roguelikeDraft.js';
import {
  OverdriveCasino,
  CASINO_STATES,
  CasinoManager,
  computeOdds,
} from './casinoManager.js';

const casinoTuning = JSON.parse(readFileSync(new URL('./tuning.json', import.meta.url), 'utf8'));
const liveLv5Tuning = JSON.parse(readFileSync(new URL('../config/tuning.json', import.meta.url), 'utf8'));
const configResolverCode = readFileSync(new URL('../src/configResolver.js', import.meta.url), 'utf8');

// 載入專案真實的 configResolver.js，取得 DEFAULT_LV5_CONFIG 與 resolveFighterConfig
function loadRealConfigResolver() {
  const sandbox = { globalThis: null, Math, Object, Array, Number, String, Set, Map };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(configResolverCode, sandbox, { filename: 'configResolver.js' });
  const defaultLv5 = sandbox.initDefaultLv5Config(liveLv5Tuning);
  return {
    baseConfig: defaultLv5,
    resolveFighterConfig: sandbox.resolveFighterConfig,
    sandbox,
  };
}

// 可重現確定性偽亂數（Mulberry32）
function makeRng(seed = 20260501) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const realResolver = loadRealConfigResolver();
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS | ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL | ${name}`);
    console.error('      ', err && err.stack ? err.stack : err);
  }
}

// =====================================================================
// 1. Lv5 零退化驗證
// =====================================================================
test('1. Lv5 零退化驗證：四大流派 Lv5 解析結果 100% 等於專案 DEFAULT_LV5_CONFIG', () => {
  assert.ok(globalThis.OverdriveRoguelikeDraft === OverdriveRoguelikeDraft, 'window/globalThis.OverdriveRoguelikeDraft 應正確掛載');
  assert.ok(globalThis.OverdriveCasino === OverdriveCasino, 'window/globalThis.OverdriveCasino 應正確掛載');
  assert.ok(casinoTuning.draftPool.length >= 16, `draftPool 應至少 16 張，實際 ${casinoTuning.draftPool.length}`);

  const expectedLv5 = JSON.parse(JSON.stringify(realResolver.baseConfig));
  const expectedLv5Json = JSON.stringify(expectedLv5);
  assert.deepStrictEqual(expectedLv5, liveLv5Tuning, 'DEFAULT_LV5_CONFIG 應與 config/tuning.json 完全一致');
  for (const arch of ['SUMMONER', 'OVERCHARGE', 'EARTH', 'PRISM']) {
    const built = buildFighterFromState({ archetype: arch, level: 5, cards: [] }, casinoTuning, realResolver);
    assert.strictEqual(built.level, 5);
    assert.deepStrictEqual(built.modifiersApplied, []);
    // 完整結構與全部數值 100% 一致
    assert.deepStrictEqual(JSON.parse(JSON.stringify(built.resolvedConfig)), expectedLv5);
    assert.notStrictEqual(built.resolvedConfig, realResolver.baseConfig, 'resolvedConfig 必須是獨立深拷貝');
  }
  assert.strictEqual(JSON.stringify(realResolver.baseConfig), expectedLv5Json, 'DEFAULT_LV5_CONFIG 絕不可被汙染');
});

// =====================================================================
// 2. P1 / P2 深拷貝絕對隔離
// =====================================================================
test('2. P1 / P2 深拷貝絕對隔離：同流派 Lv1 vs Lv5 改動與抽卡互不污染', () => {
  const p1Init = { archetype: 'PRISM', level: 1, cards: [] };
  const p2Init = { archetype: 'PRISM', level: 5, cards: [] };

  const p1Built = buildFighterFromState(p1Init, casinoTuning, realResolver);
  const p2Built = buildFighterFromState(p2Init, casinoTuning, realResolver);

  assert.notStrictEqual(p1Built.resolvedConfig, p2Built.resolvedConfig);
  assert.strictEqual(p1Built.resolvedConfig.characters.prism.ability.prismMaxCount, 1);
  assert.strictEqual(p1Built.resolvedConfig.characters.prism.ability.prismSpeedMult, 1.15);
  assert.strictEqual(p2Built.resolvedConfig.characters.prism.ability.prismMaxCount, 2);
  assert.strictEqual(p2Built.resolvedConfig.characters.prism.ability.prismSpeedMult, 1.50);

  // 模擬對 P1 套用抽卡，驗證不可變性與 P2 / DEFAULT_LV5 零影響
  const p2Snap = JSON.stringify(p2Built.resolvedConfig);
  const lv5Snap = JSON.stringify(realResolver.baseConfig);
  const draftRes = applyDraftChoice(p1Init, 'tac_glass_cannon', casinoTuning, realResolver);

  assert.deepStrictEqual(p1Init.cards, [], 'applyDraftChoice 不可原地改寫原始 fighterBuild');
  assert.deepStrictEqual(draftRes.fighterBuild.cards, ['tac_glass_cannon']);
  assert.ok(draftRes.diffSummary.length > 0, '應產出數值對比摘要 diffSummary');
  assert.strictEqual(JSON.stringify(p2Built.resolvedConfig), p2Snap, 'P2 設定不可受 P1 抽卡影響');
  assert.strictEqual(JSON.stringify(realResolver.baseConfig), lv5Snap, 'DEFAULT_LV5_CONFIG 不可受抽卡影響');
});

// =====================================================================
// 3. 極端疊卡速度安全上限
// =====================================================================
test('3. 極端疊卡速度安全上限：疊滿加速詞條後所有折射／衝刺／投射速度嚴格 <= 2600 px/s', () => {
  const speedCards = [
    'tac_sonic_footwork',
    'tac_heavy_demolition',
    'tac_pinball_kinetic',
    'graft_hyper_boost_coil',
  ];

  for (const arch of ['SUMMONER', 'OVERCHARGE', 'EARTH', 'PRISM']) {
    const built = buildFighterFromState({ archetype: arch, level: 5, cards: speedCards }, casinoTuning, realResolver);
    const rc = built.resolvedConfig;
    const speeds = [
      rc.movement.runSpeed,
      rc.movement.dodgeSpeed,
      rc.director.chaseSpeed,
      rc.characters.prism.ability.prismMaxSpeed,
      rc.characters.breaker.allKeyCharge.meteorDashSpeed,
      rc.characters.breaker.allKeyCharge.meteorMaxSpeed,
      rc.characters.breaker.allKeyCharge.impBowlingSpeed,
      rc.characters.earthking.ability.earthRocks.barrageSpeed,
      rc.characters.earthking.ability.earthRocks.batteringRamSpeed,
      rc.characters.earthking.ability.earthRocks.directPunchSpeed,
      rc.characters.hyakki.ability.missileSpeed,
      rc.characters.hyakki.ability.speed,
    ];
    for (const sp of speeds) {
      assert.ok(Number.isFinite(sp) && sp >= 0 && sp <= 2600, `${arch} 速度超標或非法: ${sp}`);
    }
    assert.ok(rc.combat.hp >= 1 && Number.isFinite(rc.combat.hp), `${arch} 血量必須 >= 1`);
  }
});

// =====================================================================
// 4. Lv1 AI 能力鎖正確性
// =====================================================================
test('4. Lv1 AI 能力鎖正確性：Lv1 關閉高階招式，Lv5 完整解鎖', () => {
  const sum1 = buildFighterFromState({ archetype: 'SUMMONER', level: 1, cards: [] }, casinoTuning, realResolver).aiCapabilities;
  assert.strictEqual(sum1.maxSummons, 1);
  assert.strictEqual(sum1.canAlleyOop, false);
  assert.strictEqual(sum1.canDeathGrudgeChakra, false);
  assert.strictEqual(sum1.canCrossPincer, false);
  assert.strictEqual(sum1.canAlleyDunk, false);
  assert.strictEqual(sum1.canNightParade, false);

  const oc1 = buildFighterFromState({ archetype: 'OVERCHARGE', level: 1, cards: [] }, casinoTuning, realResolver).aiCapabilities;
  assert.strictEqual(oc1.canLightArmor, false);
  assert.strictEqual(oc1.canIronWave, false);
  assert.strictEqual(oc1.canThermalMomentum, false);
  assert.strictEqual(oc1.canImpBowling, false);
  assert.strictEqual(oc1.canThermalCancel, false);

  const earth1 = buildFighterFromState({ archetype: 'EARTH', level: 1, cards: [] }, casinoTuning, realResolver).aiCapabilities;
  assert.strictEqual(earth1.maxOrbits, 2);
  assert.strictEqual(earth1.maxPillars, 0);
  assert.strictEqual(earth1.canOrbitGuard, false);
  assert.strictEqual(earth1.canBulldozerSlab, false);
  assert.strictEqual(earth1.canChainTremor, false);
  assert.strictEqual(earth1.canStoneStep, false);
  assert.strictEqual(earth1.canRubbleGauntlet, false);

  const prism1 = buildFighterFromState({ archetype: 'PRISM', level: 1, cards: [] }, casinoTuning, realResolver).aiCapabilities;
  assert.strictEqual(prism1.maxMirrors, 1);
  assert.strictEqual(prism1.prismSpeedMult, 1.15);
  assert.strictEqual(prism1.canSmartAim, false);
  assert.strictEqual(prism1.canShatterNova, false);
  assert.strictEqual(prism1.canMirrorWarp, false);
  assert.strictEqual(prism1.canCorridorLock, false);
  assert.strictEqual(prism1.canFeintWarp, false);

  // 驗證 Lv5 完整解鎖
  const prism5 = buildFighterFromState({ archetype: 'PRISM', level: 5, cards: [] }, casinoTuning, realResolver).aiCapabilities;
  assert.strictEqual(prism5.maxMirrors, 2);
  assert.strictEqual(prism5.canSmartAim, true);
  assert.strictEqual(prism5.canMirrorWarp, true);
  assert.strictEqual(prism5.canCorridorLock, true);
  assert.strictEqual(prism5.canFeintWarp, true);
  assert.strictEqual(prism5.canShatterSnipe, true);
});

// =====================================================================
// 5. 抽卡防呆
// =====================================================================
test('5. 抽卡防呆：Lv5 絕不出 Lv6、已持有不重複、每次必出 3 張且 Lv<5 保底升階卡', () => {
  const rng = makeRng(777);

  // Lv1 必出 3 張且含 1 張同流派升階卡
  const owned = ['tac_high_voltage_chakra', 'tac_heavy_demolition'];
  const lv1Choices = generateDraftChoices({ archetype: 'EARTH', level: 1, cards: owned }, 1, casinoTuning, rng);
  assert.strictEqual(lv1Choices.length, 3);
  assert.strictEqual(new Set(lv1Choices.map(c => c.id)).size, 3, '選項不可重複');
  assert.ok(lv1Choices.some(c => c.id === 'upg_earth' && c.toLevel === 2), 'Lv<5 應保底出現同流派升階卡');
  for (const c of lv1Choices) {
    assert.ok(!owned.includes(c.id), `已持有卡牌不應重複出現: ${c.id}`);
    assert.ok(!(c.excludeArchetypes || []).includes('EARTH'), `不應抽出禁用於 EARTH 的卡: ${c.id}`);
  }

  // Lv5 抽 50 次絕不出任何升階卡（零 Lv6）
  const lv5Owned = ['tac_glass_cannon', 'graft_imp_familiar'];
  for (let i = 0; i < 50; i++) {
    const ch = generateDraftChoices({ archetype: 'PRISM', level: 5, cards: lv5Owned }, 2, casinoTuning, rng);
    assert.strictEqual(ch.length, 3);
    assert.strictEqual(new Set(ch.map(c => c.id)).size, 3);
    for (const c of ch) {
      assert.notStrictEqual(c.category, 'archetype_upgrade', 'Lv5 絕不可再出升階卡');
      assert.ok(!lv5Owned.includes(c.id), 'Lv5 抽卡不可重複抽出已持有卡牌');
      assert.ok(!(c.excludeArchetypes || []).includes('PRISM'));
    }
  }

  // 嘗試硬塞升階卡給 Lv5 必須直接拋錯攔截
  assert.throws(() => applyDraftChoice({ archetype: 'PRISM', level: 5, cards: [] }, 'upg_prism', casinoTuning, realResolver));
});

// =====================================================================
// 6. 下注防護
// =====================================================================
test('6. 下注防護：負數、非整數、低於最低額、超額、非法階段與重複下注全數攔截且不扣籌碼', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(101) });

  // IDLE 階段不可下注
  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 100 }).ok, false);
  assert.strictEqual(mgr.chips, 1000);

  mgr.startRun({ archetype: 'OVERCHARGE' });
  assert.strictEqual(mgr.state, CASINO_STATES.PRE_MATCH);

  const invalidCases = [
    { side: 'p1', amount: -100 },
    { side: 'p1', amount: 0 },
    { side: 'p1', amount: 49 },
    { side: 'p1', amount: 100.5 },
    { side: 'p1', amount: Number.NaN },
    { side: 'p3', amount: 100 },
    { side: 'p1', amount: 1050 },
    { side: 'p1', amount: 800, sideBets: { dismember: 300 } }, // 總額 1100 > 1000
    { side: 'p1', amount: 200, sideBets: { dismember: -50 } },
    { side: 'p1', amount: 200, sideBets: { dismember: 20 } },  // 低於邊注最低額 50
    { side: 'p1', amount: 200, sideBets: { unknownBet: 100 } },
  ];
  for (const payload of invalidCases) {
    const res = mgr.placeWager(payload);
    assert.strictEqual(res.ok, false, `非法下注應被拒絕: ${JSON.stringify(payload)}`);
    assert.strictEqual(mgr.chips, 1000, '非法下注絕不可扣除籌碼');
  }

  // 合法下注一次成功，重複下注必須拒絕
  const okRes = mgr.placeWager({ side: 'p1', amount: 200, sideBets: { dismember: 100 } });
  assert.strictEqual(okRes.ok, true);
  assert.strictEqual(mgr.chips, 700);

  const dupRes = mgr.placeWager({ side: 'p2', amount: 100 });
  assert.strictEqual(dupRes.ok, false);
  assert.strictEqual(dupRes.reason, 'WAGER_ALREADY_PLACED');
  assert.strictEqual(mgr.chips, 700);
});

// =====================================================================
// 7. 平手退款與邊注獨立結算
// =====================================================================
test('7. 平手退款與邊注獨立結算：主盤 DRAW 全退本金，斷肢 2.2x 與拆 3 棟 2.0x 邊注照常派彩', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(202) });
  mgr.startRun({ archetype: 'EARTH' });

  const wagerRes = mgr.placeWager({
    side: 'p1',
    amount: 300,
    sideBets: { dismember: 100, demolition3Plus: 150 },
  });
  assert.strictEqual(wagerRes.ok, true);
  assert.strictEqual(mgr.chips, 450); // 1000 - (300 + 100 + 150)

  assert.strictEqual(mgr.startLiveMatch().ok, true);
  const settle = mgr.settleMatch({
    winner: 'draw',
    reason: 'time_up',
    dismemberCount: 2,
    buildingsDestroyed: 4,
  });

  assert.strictEqual(settle.mainResult, 'refund');
  assert.strictEqual(settle.mainPayout, 300);
  assert.strictEqual(settle.sidePayouts.dismember.hit, true);
  assert.strictEqual(settle.sidePayouts.dismember.payout, 220);       // 100 * 2.2
  assert.strictEqual(settle.sidePayouts.demolition3Plus.hit, true);
  assert.strictEqual(settle.sidePayouts.demolition3Plus.payout, 300); // 150 * 2.0
  assert.strictEqual(settle.newChips, 450 + 300 + 220 + 300);         // 1270
  assert.strictEqual(settle.netProfit, 270);
  assert.strictEqual(settle.nextState, CASINO_STATES.DRAFT);
});

// =====================================================================
// 8. 接管折讓冪等性
// =====================================================================
test('8. 接管折讓冪等性：同場連續呼叫 markManualTakeover() 3 次，賠率僅折讓一次 0.8x', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(303) });
  // 故意安排 Lv1 打 Lv4，確保主盤原始賠率高於 1.5x（不會撞到 1.05x 下限）
  mgr.startRun({
    archetype: 'SUMMONER',
    startLevel: 1,
    opponentBuild: { archetype: 'PRISM', charId: 'prism', level: 4, cards: ['tac_glass_cannon'] },
  });
  const baseOdds = mgr.currentOdds.p1;
  assert.ok(baseOdds >= 2.0 && baseOdds <= 4.5, `預期高賠率範圍 [2.0, 4.5]，實際 ${baseOdds}`);

  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 200 }).ok, true);
  assert.strictEqual(mgr.startLiveMatch().ok, true);

  const t1 = mgr.markManualTakeover();
  const t2 = mgr.markManualTakeover();
  const t3 = mgr.markManualTakeover();

  const expectedDiscounted = Math.round(Math.max(1.05, baseOdds * 0.8) * 100) / 100;
  assert.strictEqual(t1.ok, true);
  assert.strictEqual(t1.alreadyApplied, false);
  assert.strictEqual(t1.effectiveOdds, expectedDiscounted);
  assert.strictEqual(t2.alreadyApplied, true);
  assert.strictEqual(t2.effectiveOdds, expectedDiscounted);
  assert.strictEqual(t3.alreadyApplied, true);
  assert.strictEqual(t3.effectiveOdds, expectedDiscounted);

  const settle = mgr.settleMatch({ winner: 'p1', reason: 'ko' });
  assert.strictEqual(settle.tookOverThisMatch, true);
  assert.strictEqual(settle.mainOddsUsed, expectedDiscounted);
  assert.strictEqual(settle.mainPayout, Math.round(200 * expectedDiscounted));
});

// =====================================================================
// 9. 黑市干預通膨稅（1x -> 2x -> 4x）＋全場共用 12s 冷卻＋4 種黑哨指令
// =====================================================================
test('9. 黑市干預：同場通膨稅 (1x→2x→4x)、全場 12s 共用冷卻、餘額不足攔截與 4 種黑哨指令', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(404) });
  mgr.startRun({ archetype: 'OVERCHARGE' });

  // 下注 300，剩餘 700 籌碼拿來測試黑哨通膨與冷卻
  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 300 }).ok, true);
  assert.strictEqual(mgr.chips, 700);

  // PRE_MATCH 階段不可干預
  assert.strictEqual(mgr.triggerIntervention('OVERDRIVE_FLOW', 0).ok, false);
  assert.strictEqual(mgr.startLiveMatch().ok, true);

  // 1) 第一次買黑哨：OVERDRIVE_FLOW（原價 150 * 1x = 150，餘 550）
  const iv1 = mgr.triggerIntervention('OVERDRIVE_FLOW', 10);
  assert.strictEqual(iv1.ok, true);
  assert.strictEqual(iv1.cost, 150);
  assert.strictEqual(iv1.nextInflationMult, 2);
  assert.deepStrictEqual(iv1.command, { action: 'FORCE_OVERDRIVE_FLOW', durationSec: 15 });
  assert.strictEqual(mgr.chips, 550);

  // 全場共用 12s 冷卻內（t=18，距 t=10 僅 8s < 12s）買別的黑哨也應攔截
  const ivShared = mgr.triggerIntervention('AIRDROP_BUILDINGS', 18);
  assert.strictEqual(ivShared.ok, false);
  assert.strictEqual(ivShared.reason, 'ON_SHARED_COOLDOWN');
  assert.strictEqual(mgr.chips, 550);

  // 2) 共用 12s 冷卻結束（t=23），買 AIRDROP_BUILDINGS（原價 120 * 2x = 240，餘 310）
  const iv2 = mgr.triggerIntervention('AIRDROP_BUILDINGS', 23);
  assert.strictEqual(iv2.ok, true);
  assert.strictEqual(iv2.cost, 240);
  assert.strictEqual(iv2.nextInflationMult, 4);
  assert.deepStrictEqual(iv2.command, { action: 'SPAWN_BUILDINGS', count: 2 });
  assert.strictEqual(mgr.chips, 310);

  // 3) 第三次買黑哨套用 4x 通膨：BLOOD_DEBT 原價 180 * 4x = 720 > 310 → 餘額不足攔截
  const ivPoor = mgr.triggerIntervention('BLOOD_DEBT', 40);
  assert.strictEqual(ivPoor.ok, false);
  assert.strictEqual(ivPoor.reason, 'INSUFFICIENT_CHIPS');
  assert.strictEqual(ivPoor.cost, 720);
  assert.strictEqual(mgr.chips, 310);

  // 4) 測試 BLOOD_DEBT 與 FLAMMABLE_GAS 指令正確性（新開一場資金充足）
  const mgr2 = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(405) });
  mgr2.startRun({ archetype: 'PRISM' });
  mgr2.placeWager({ side: 'p1', amount: 100 });
  mgr2.startLiveMatch();
  const ivBlood = mgr2.triggerIntervention('BLOOD_DEBT', 5);
  assert.strictEqual(ivBlood.ok, true);
  assert.deepStrictEqual(ivBlood.command, { action: 'MULTIPLY_DISMEMBER_RATE', multiplier: 2.0, durationSec: 20 });
  assert.strictEqual(mgr2.chips, 720); // 1000 - 100 - 180

  const ivGas = mgr2.triggerIntervention('FLAMMABLE_GAS', 20); // 原價 140 * 2x = 280
  assert.strictEqual(ivGas.ok, true);
  assert.strictEqual(ivGas.cost, 280);
  assert.deepStrictEqual(ivGas.command, { action: 'SPAWN_GAS_TRAIL', durationSec: 14 });
  assert.strictEqual(mgr2.chips, 440);
});

// =====================================================================
// 10. 完整 5 場地下巡迴賽進 RUN_VICTORY ＋ 血債高利貸續命 ＋ 破產與 resetRun()
// =====================================================================
test('10. 完整 5 場巡迴賽 (R1→R5 Lv5 Boss) 進 RUN_VICTORY ＋ 血債續命 / 破產與 resetRun() 清空', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(999) });
  mgr.startRun({ archetype: 'OVERCHARGE', startLevel: 1 });
  assert.strictEqual(mgr.roundsPerRun, 5);

  for (let round = 1; round <= 5; round++) {
    assert.strictEqual(mgr.state, CASINO_STATES.PRE_MATCH);
    assert.strictEqual(mgr.roundIndex, round);
    assert.ok(mgr.currentOdds.p1 >= 1.15 && mgr.currentOdds.p1 <= 4.50);
    assert.ok(mgr.currentOdds.p2 >= 1.15 && mgr.currentOdds.p2 <= 4.50);

    // 驗證每輪排程（R4 強制帶跨流派嫁接卡，R5 必為 Lv5 雙詞條拳王 Boss）
    if (round === 1) assert.ok(mgr.p2Build.level >= 1 && mgr.p2Build.level <= 2);
    if (round === 4) {
      assert.ok(mgr.p2Build.cards.some(id => id.startsWith('graft_')), `R4 黑市縫合對手應帶嫁接卡，實際 ${mgr.p2Build.cards}`);
    }
    if (round === 5) {
      assert.strictEqual(mgr.p2Build.level, 5);
      assert.strictEqual(mgr.p2Build.cards.length, 2);
    }

    assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 200 }).ok, true);
    assert.strictEqual(mgr.startLiveMatch().ok, true);
    const settle = mgr.settleMatch({ winner: 'p1', reason: 'ko', dismemberCount: 1, buildingsDestroyed: 3 });
    assert.strictEqual(mgr.state, CASINO_STATES.SETTLEMENT);

    const adv = mgr.proceedAfterSettlement();
    assert.strictEqual(adv.ok, true);
    if (round < 5) {
      assert.strictEqual(settle.nextState, CASINO_STATES.DRAFT);
      assert.strictEqual(mgr.state, CASINO_STATES.DRAFT);
      assert.strictEqual(adv.choices.length, 3);
      // 挑選第 1 張（保底升階卡）進化到 Lv5
      const pick = mgr.selectDraftCard(adv.choices[0].id);
      assert.strictEqual(pick.ok, true);
      assert.strictEqual(pick.state, CASINO_STATES.PRE_MATCH);
      assert.strictEqual(mgr.p1Build.level, round + 1);
    } else {
      assert.strictEqual(settle.nextState, CASINO_STATES.RUN_VICTORY);
      assert.strictEqual(mgr.state, CASINO_STATES.RUN_VICTORY);
      assert.ok(mgr.chips > 1000, `5 連勝後籌碼應高於起手 1000，實際 ${mgr.chips}`);
    }
  }

  // 血債高利貸續命分支：R1 All-in 輸光 -> 提供血債高利貸 -> 簽約借 500（斷臂懲罰）進入 DRAFT 與 R2
  const loanMgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(556) });
  loanMgr.startRun({ archetype: 'EARTH' });
  loanMgr.placeWager({ side: 'p1', amount: 1000 });
  loanMgr.startLiveMatch();
  const s1 = loanMgr.settleMatch({ winner: 'p2', reason: 'ko' });
  assert.strictEqual(s1.newChips, 0);
  assert.ok(s1.bloodDebtOffer && s1.bloodDebtOffer.amount === 500, 'R1 輸光應提供 500 血債高利貸');
  const loanRes = loanMgr.acceptBloodDebtLoan('sever_arm');
  assert.strictEqual(loanRes.ok, true);
  assert.strictEqual(loanMgr.chips, 500);
  const advDraft = loanMgr.proceedAfterSettlement();
  assert.strictEqual(advDraft.state, CASINO_STATES.DRAFT);
  const nextM = loanMgr.selectDraftCard(advDraft.choices[0].id);
  assert.strictEqual(nextM.state, CASINO_STATES.PRE_MATCH);
  assert.ok(nextM.p1.startLimbPenalties.includes('rightArm'), 'R2 開局應套用斷右臂血債懲罰');

  // 破產分支：拒絕高利貸直接 proceedAfterSettlement -> BANKRUPT，再 resetRun 徹底清空
  const broke = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(555) });
  broke.startRun({ archetype: 'EARTH' });
  assert.strictEqual(broke.placeWager({ side: 'p1', amount: 1000 }).ok, true);
  assert.strictEqual(broke.startLiveMatch().ok, true);
  const lossSettle = broke.settleMatch({ winner: 'p2', reason: 'ko' });
  assert.strictEqual(lossSettle.nextState, CASINO_STATES.BANKRUPT);
  assert.strictEqual(broke.proceedAfterSettlement().state, CASINO_STATES.BANKRUPT);

  const snap = broke.resetRun();
  assert.strictEqual(snap.state, CASINO_STATES.IDLE);
  assert.strictEqual(snap.chips, 1000);
  assert.strictEqual(snap.roundIndex, 0);
  assert.strictEqual(snap.p1Build, null);
  assert.strictEqual(snap.p2Build, null);
  assert.strictEqual(snap.activeWager, null);
  assert.strictEqual(snap.tookOverThisMatch, false);
  assert.strictEqual(snap.historyCount, 0);
  assert.deepStrictEqual(snap.draftChoices, []);
});

// =====================================================================
// 11. 賠率邊界檢查
// =====================================================================
test('11. 賠率邊界檢查：極端等級與詞條差下雙邊賠率嚴格夾在 [1.15x, 4.50x]', () => {
  const odds = computeOdds(
    { archetype: 'SUMMONER', level: 1, cards: [] },
    { archetype: 'PRISM', level: 5, cards: ['tac_glass_cannon', 'graft_hyper_boost_coil', 'graft_thermal_core'] },
    casinoTuning
  );
  assert.ok(odds.p1 >= 1.15 && odds.p1 <= 4.50, `p1 odds 超出範圍: ${odds.p1}`);
  assert.ok(odds.p2 >= 1.15 && odds.p2 <= 4.50, `p2 odds 超出範圍: ${odds.p2}`);
  assert.ok(odds.p1 > odds.p2, `弱勢方 p1 賠率(${odds.p1}) 應高於強勢方 p2(${odds.p2})`);
});

// =====================================================================
// 12. 動態接管防逃課（0.6x / 0.8x / 1.0x CLUTCH + 120 小費 + 2s 切換冷卻）
// =====================================================================
test('12. 動態接管防逃課：早接管 0.6x、殘血/終局 1.0x CLUTCH + 120 小費、2s 切換冷卻與最早鎖定', () => {
  // 12A: 前 45 秒早接管 -> 0.6x，切回 AI 後 2s 內再切被攔截，切回來仍鎖住 0.6x
  const mEarly = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(601) });
  mEarly.startRun({
    archetype: 'SUMMONER',
    startLevel: 1,
    opponentBuild: { archetype: 'PRISM', charId: 'prism', level: 4, cards: ['tac_glass_cannon'] },
  });
  const baseEarly = mEarly.currentOdds.p1;
  mEarly.placeWager({ side: 'p1', amount: 200 });
  mEarly.startLiveMatch();

  const tkEarly = mEarly.markManualTakeover({ matchElapsed: 18, p1Hp: 1200, p1MaxHp: 1450, nowSec: 18 });
  assert.strictEqual(tkEarly.ok, true);
  assert.strictEqual(tkEarly.tier, 'EARLY');
  assert.strictEqual(tkEarly.factor, 0.6);
  const expEarly = Math.round(Math.max(1.05, baseEarly * 0.6) * 100) / 100;
  assert.strictEqual(tkEarly.effectiveOdds, expEarly);

  // 2s 切換冷卻內交回 AI 應被攔截
  const relBlocked = mEarly.releaseTakeoverToAI({ nowSec: 19 });
  assert.strictEqual(relBlocked.ok, false);
  assert.strictEqual(relBlocked.reason, 'ON_TOGGLE_COOLDOWN');

  // 2.5s 後交回 AI 成功；到殘血終局再接管，仍必須鎖定最早的 0.6x（防洗掉早接管懲罰）
  assert.strictEqual(mEarly.releaseTakeoverToAI({ nowSec: 20.5 }).ok, true);
  const tkAgain = mEarly.markManualTakeover({ matchElapsed: 105, p1Hp: 200, p1MaxHp: 1450, nowSec: 25 });
  assert.strictEqual(tkAgain.ok, true);
  assert.strictEqual(tkAgain.effectiveOdds, expEarly, '二次接管不可覆蓋最早鎖定的 0.6x 賠率');

  // 12B: 殘血 < 35% 絕境接管 -> CLUTCH 1.0x 不扣賠率＋獲勝 +120 小費
  const mClutch = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(602) });
  mClutch.startRun({
    archetype: 'SUMMONER',
    startLevel: 1,
    opponentBuild: { archetype: 'PRISM', charId: 'prism', level: 4, cards: [] },
  });
  const baseClutch = mClutch.currentOdds.p1;
  mClutch.placeWager({ side: 'p1', amount: 200 });
  mClutch.startLiveMatch();
  const tkClutch = mClutch.markManualTakeover({ matchElapsed: 35, p1Hp: 400, p1MaxHp: 1450, nowSec: 35 });
  assert.strictEqual(tkClutch.ok, true);
  assert.strictEqual(tkClutch.tier, 'CLUTCH');
  assert.strictEqual(tkClutch.isClutch, true);
  assert.strictEqual(tkClutch.effectiveOdds, baseClutch);
  const sClutch = mClutch.settleMatch({ winner: 'p1', reason: 'ko' });
  assert.strictEqual(sClutch.clutchBonus, 120);
  assert.strictEqual(sClutch.mainPayout, Math.round(200 * baseClutch));
  assert.strictEqual(sClutch.totalPayout, Math.round(200 * baseClutch) + 120);
});

// =====================================================================
// 13. 3+1 槽位上限與紅色禁藥（startLimbPenalties）
// =====================================================================
test('13. 3+1 槽位上限（1 嫁接 + 3 詞條）與紅色禁藥開局斷腿旗標', () => {
  let b = { archetype: 'OVERCHARGE', level: 2, cards: [] };
  // 裝入 3 張詞條 + 1 張跨流派嫁接
  b = applyDraftChoice(b, 'tac_glass_cannon', casinoTuning, realResolver).fighterBuild;
  b = applyDraftChoice(b, 'tac_heavy_demolition', casinoTuning, realResolver).fighterBuild;
  b = applyDraftChoice(b, 'drug_phantom_limb_pact', casinoTuning, realResolver).fighterBuild;
  b = applyDraftChoice(b, 'graft_imp_familiar', casinoTuning, realResolver).fighterBuild;

  const built = buildFighterFromState(b, casinoTuning, realResolver);
  assert.strictEqual(built.slotUsage.graftUsed, 1);
  assert.strictEqual(built.slotUsage.modUsed, 3);
  assert.ok(built.startLimbPenalties.includes('rightLeg'), '禁藥卡應記錄 rightLeg 開局斷肢懲罰');

  // 裝第 2 張嫁接卡時，自動替換最舊嫁接卡，保持 graftUsed === 1
  const swapped = applyDraftChoice(b, 'graft_pocket_prism', casinoTuning, realResolver);
  assert.strictEqual(swapped.slotUsage.graftUsed, 1);
  assert.ok(swapped.fighterBuild.cards.includes('graft_pocket_prism'));
  assert.ok(!swapped.fighterBuild.cards.includes('graft_imp_familiar'));
});

// =====================================================================
// 14. 30 秒滾球追單（前 30s 可追單，過 0:30 封盤，結算正確派彩）
// =====================================================================
test('14. 30 秒滾球追單：0:15 依即時血量賠率加碼成功，0:35 封盤攔截', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(701) });
  mgr.startRun({ archetype: 'OVERCHARGE' });
  mgr.placeWager({ side: 'p1', amount: 200 });
  mgr.startLiveMatch();

  // 超過 30 秒必被拒絕
  const late = mgr.placeLiveTopUp({ amount: 100, currentMatchTime: 35, p1HpRatio: 0.5, p2HpRatio: 1.0 });
  assert.strictEqual(late.ok, false);
  assert.strictEqual(late.reason, 'TOPUP_WINDOW_CLOSED');

  // 15 秒內合法追單，且重複追單被拒
  const ok = mgr.placeLiveTopUp({ amount: 100, currentMatchTime: 15, p1HpRatio: 0.6, p2HpRatio: 1.0 });
  assert.strictEqual(ok.ok, true);
  assert.ok(ok.liveTopUp.odds >= 1.15 && ok.liveTopUp.odds <= 4.50);
  assert.strictEqual(mgr.placeLiveTopUp({ amount: 50, currentMatchTime: 20 }).reason, 'TOPUP_ALREADY_USED');

  const settle = mgr.settleMatch({ winner: 'p1', reason: 'ko' });
  assert.strictEqual(settle.topUpStake, 100);
  assert.strictEqual(settle.topUpPayout, Math.round(100 * ok.liveTopUp.odds));
});

// =====================================================================
// 15. 跨場 2 關串關（Parlay）＋ 四種物理邊注（含招架再生 2.8x、終局 30s 2.5x）
// =====================================================================
test('15. R2 起開放跨場 2 關串關（倍率相乘暴漲）與全部 4 種物理邊注結算', () => {
  const mgr = new CasinoManager(casinoTuning, { baseResolver: realResolver, rng: makeRng(801) });
  mgr.startRun({ archetype: 'PRISM' });

  // R1 不可開串關
  const r1Parlay = mgr.placeWager({ side: 'p1', amount: 100, parlay: { kind: 'main_win_2', amount: 100 } });
  assert.strictEqual(r1Parlay.ok, false);
  assert.strictEqual(r1Parlay.reason, 'PARLAY_UNAVAILABLE');

  // R1 測試 parryRegen (2.8x) 與 final30Finish (2.5x)
  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 100, sideBets: { parryRegen: 100, final30Finish: 100 } }).ok, true);
  mgr.startLiveMatch();
  const s1 = mgr.settleMatch({ winner: 'p1', reason: 'ko', parryRegens: 1, matchElapsed: 98, matchDuration: 120 });
  assert.strictEqual(s1.sidePayouts.parryRegen.payout, 280);
  assert.strictEqual(s1.sidePayouts.final30Finish.payout, 250);
  const d1 = mgr.proceedAfterSettlement();
  mgr.selectDraftCard(d1.choices[0].id);

  // R2 開啟 2 關主盤串關（本金 100）
  assert.strictEqual(mgr.roundIndex, 2);
  const r2Odds = mgr.currentOdds.p1;
  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 100, parlay: { kind: 'main_win_2', amount: 100 } }).ok, true);
  mgr.startLiveMatch();
  const s2 = mgr.settleMatch({ winner: 'p1', reason: 'ko' });
  assert.strictEqual(s2.parlayResult.status, 'alive');
  assert.strictEqual(s2.parlayResult.legsCompleted, 1);
  const d2 = mgr.proceedAfterSettlement();
  mgr.selectDraftCard(d2.choices[0].id);

  // R3 第二關命中 -> 兩關倍率相乘一次派彩！
  const r3Odds = mgr.currentOdds.p1;
  assert.strictEqual(mgr.placeWager({ side: 'p1', amount: 100 }).ok, true);
  mgr.startLiveMatch();
  const s3 = mgr.settleMatch({ winner: 'p1', reason: 'ko' });
  const expectedMult = Math.round(r2Odds * r3Odds * 100) / 100;
  assert.strictEqual(s3.parlayResult.status, 'won');
  assert.strictEqual(s3.parlayPayout, Math.round(100 * expectedMult));
  assert.strictEqual(mgr.activeParlay, null);
});

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);

