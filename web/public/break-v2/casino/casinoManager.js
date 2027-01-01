// =====================================================================
// V5.0 OVERDRIVE IMPACT — 地下黑市賭盤與 5 戰巡迴賽狀態機（Casino Manager）
//   - 純資料驅動狀態機，不直接操作 DOM 或 Canvas
//   - 完整相容 ES Module 與 window.OverdriveCasino 全域掛載
//   - 狀態流轉：IDLE -> PRE_MATCH -> LIVE_MATCH -> SETTLEMENT -> DRAFT -> PRE_MATCH
//              (完成全部場次 -> RUN_VICTORY；籌碼低於最低下注可簽血債高利貸續命或進 BANKRUPT)
//   - 內建防逃課動態接管賠率（0.6x / 0.8x / 1.0x CLUTCH）、同場黑哨通膨稅 + 共用 12s 冷卻、
//     30 秒滾球追單、跨場串關（Parlay）與 4 種物理邊注
// =====================================================================

import {
  buildFighterFromState,
  normalizeStats,
  generateDraftChoices,
  applyDraftChoice,
} from './roguelikeDraft.js';
import { rollFeatured } from './levelUp.js';
import {
  TakeoverController,
  evaluateTakeoverTier,
} from './takeoverController.js';

export const CASINO_STATES = Object.freeze({
  IDLE: 'IDLE',
  PRE_MATCH: 'PRE_MATCH',
  LIVE_MATCH: 'LIVE_MATCH',
  SETTLEMENT: 'SETTLEMENT',
  DRAFT: 'DRAFT',
  RUN_VICTORY: 'RUN_VICTORY',
  BANKRUPT: 'BANKRUPT',
});

const STORAGE_KEY_RECORDS = 'overdrive_underground_casino_records_v1';

function round2(n) {
  return Math.round(n * 100) / 100;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function randInt(min, max, rng) {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function deepClone(obj) {
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
}

function getCardRarityMap(tuningData) {
  const map = new Map();
  const pool = (tuningData && tuningData.draftPool) || [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    if (c && c.id) map.set(c.id, c.rarity || 'common');
  }
  return map;
}

function scoreFighterBuild(build, tuningData) {
  const econ = (tuningData && tuningData.casinoEconomy) || {};
  const bonusMap = econ.rarityRatingBonus || { common: 0.25, rare: 0.45, epic: 0.70, upgrade: 0 };
  const rarityMap = getCardRarityMap(tuningData);

  const lv = clamp(Number(build && build.level) || 1, 1, 5);
  let score = lv * 1.0;
  const T = tuningData && tuningData.skills;
  if (T && build && build.skills) {
    const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
    score = 1 + sum(build.skills) * T.ratingPer + sum(build.elements) * tuningData.elements.ratingPer;
  }
  const cards = Array.isArray(build && build.cards) ? build.cards : [];
  for (let i = 0; i < cards.length; i++) {
    const id = typeof cards[i] === 'string' ? cards[i] : (cards[i] && cards[i].id);
    const rarity = rarityMap.get(id) || 'common';
    score += bonusMap[rarity] ?? 0.3;
  }
  // 鍛鍊素質也算戰力（沒帶素質的正規選手不加分）
  const per = (tuningData && tuningData.training && tuningData.training.ratingPerPoint) || 0;
  // 練滿的那項會多一招，實測每項約值 0.5 級
  for (const v of Object.values((build && build.stats) || {})) score += (Number(v) || 0) * per + (Number(v) >= 10 ? 0.5 : 0);
  score += ((build && build.crew) || []).length * ((tuningData && tuningData.crew && tuningData.crew.ratingPer) || 0);
  return score;
}

/**
 * 動態賠率計算：綜合雙方等級差、流派相剋矩陣與黑市詞條稀有度，
 * 支援選配的即時血量比例差（用於前 30 秒滾球追單），硬夾在 [1.15x, 4.50x]。
 */
export function computeOdds(p1Build, p2Build, tuningData, liveAdjust = null) {
  const econ = (tuningData && tuningData.casinoEconomy) || {};
  const clampCfg = econ.oddsClamp || { min: 1.15, max: 4.50, houseEdge: 0.04 };
  const minOdds = clampCfg.min ?? 1.15;
  const maxOdds = clampCfg.max ?? 4.50;
  const houseEdge = clampCfg.houseEdge ?? 0.04;

  const matrix = econ.matchupMatrix || {};
  const a1 = String((p1Build && p1Build.archetype) || 'OVERCHARGE').toUpperCase();
  const a2 = String((p2Build && p2Build.archetype) || 'SUMMONER').toUpperCase();
  const matchupEdge = (matrix[a1] && typeof matrix[a1][a2] === 'number') ? matrix[a1][a2] : 0;

  const s1 = scoreFighterBuild(p1Build, tuningData);
  const s2 = scoreFighterBuild(p2Build, tuningData);
  let hpShift = 0;
  if (liveAdjust && typeof liveAdjust.p1HpRatio === 'number' && typeof liveAdjust.p2HpRatio === 'number') {
    hpShift = clamp((liveAdjust.p1HpRatio - liveAdjust.p2HpRatio) * 2.2, -2.0, 2.0);
  }
  const diff = (s1 - s2) + matchupEdge + hpShift;

  const p1WinProb = clamp(1 / (1 + Math.exp(-diff * 0.85)), 0.14, 0.86);
  const p2WinProb = 1 - p1WinProb;

  const p1Odds = round2(clamp((1 - houseEdge) / p1WinProb, minOdds, maxOdds));
  const p2Odds = round2(clamp((1 - houseEdge) / p2WinProb, minOdds, maxOdds));

  return {
    p1: p1Odds,
    p2: p2Odds,
    p1WinProb: round2(p1WinProb),
    p2WinProb: round2(p2WinProb),
    ratingDiff: round2(diff),
    matchupEdge: round2(matchupEdge),
  };
}

// 這一戰能放的狠話：對手流派的專屬那句一定在；開始拆樓斷手之後，至少有一句跟這有關
export function pickDares(ids, foeArchetype, D, rng) {
  const pool = ids.slice(), out = [], take = f => { const c = pool.filter(f); if (c.length) out.push(pool.splice(pool.indexOf(c[Math.floor(rng() * c.length)]), 1)[0]); };
  const sig = (D.signature[foeArchetype] || [])[0];
  take(id => id === sig);
  take(id => D.hot.includes(id));
  while (out.length < D.perMatch && pool.length) take(() => true);
  return out;
}

// 五戰階梯：這一戰做得到的事。只有招式樹開局才有，其他開法照原本全開
export function stageFor(round, tuningData) {
  const L = tuningData && tuningData.stages && tuningData.stages.list;
  return L ? L[clamp(round, 1, L.length) - 1] : null;
}

function pickFeaturedSideBets(tuningData, rng, allow = null) {
  const econ = (tuningData && tuningData.casinoEconomy) || {};
  const sideDefs = econ.sideBets || {};
  const keys = Object.keys(sideDefs).filter(k => !allow || allow.includes(k));
  const count = Math.min(keys.length, econ.sideBetsPerMatch || 2);
  const bag = keys.slice();
  const out = [];
  while (out.length < count && bag.length > 0) {
    const idx = Math.floor(rng() * bag.length);
    out.push(bag.splice(idx, 1)[0]);
  }
  return out;
}

// 對手的素質：依流派有偏好，其餘隨機，總點數看第幾戰
const OPPONENT_FOCUS = { SUMMONER: 'chi', OVERCHARGE: 'pow', EARTH: 'body', PRISM: 'agi' };
function rollOpponentStats(archetype, points, tuningData, rng) {
  const T = tuningData && tuningData.training;
  if (!T) return null;
  const ids = Object.keys(T.stats), out = Object.fromEntries(ids.map(id => [id, 0]));
  for (let i = 0; i < Math.min(points, ids.length * T.max); i++) {
    const open = ids.filter(id => out[id] < T.max), fav = OPPONENT_FOCUS[archetype];
    const id = open.includes(fav) && rng() < 0.3 ? fav : open[Math.floor(rng() * open.length)];
    out[id] += 1;
  }
  return out;
}

// 對手也是一招一招學：先學本命招，再隨機挑買得起的
function rollOpponentSkills(build, points, tuningData, rng) {
  const tree = tuningData.skills.trees[build.archetype], els = Object.keys(tuningData.elements.list);
  build.skills = Object.fromEntries(tree.map(s => [s.id, 0]));
  build.elements = Object.fromEntries(els.map(id => [id, 0]));
  build.equip = [null, null];
  for (let guard = 0; points > 0 && guard < 60; guard++) {
    const opts = learnOptions(build, tuningData).filter(o => o.cost <= points && !(o.kind === 'element' && !build.elements[o.id] && els.filter(e => build.elements[e]).length >= 2));
    if (!opts.length) break;
    const o = opts[Math.floor(rng() * opts.length)];
    points -= o.cost;
    learn(build, o.kind, o.id);
  }
}

// 現在能學、能升的東西和價錢
export function learnOptions(build, tuningData) {
  const T = tuningData.skills, out = [];
  const tree = T.trees[build.archetype], core = tree[0].id;
  for (const s of tree) {
    const n = build.skills[s.id];
    if (n < 3 && (s.id === core || build.skills[core]) && (!s.need || build.skills[s.need])) out.push({ kind: 'skill', id: s.id, cost: T.cost[n] });
  }
  if (build.skills[core]) for (const id of Object.keys(build.elements)) if (build.elements[id] < 3) out.push({ kind: 'element', id, cost: tuningData.elements.cost[build.elements[id]] });
  return out;
}

function learn(build, kind, id) {
  if (kind === 'skill') { build.skills[id] += 1; return; }
  build.elements[id] += 1;
  if (build.elements[id] === 1) { const i = build.equip.indexOf(null); if (i >= 0) build.equip[i] = id; }   // 新元素先裝進空格
}

function generateOpponentForRound(roundIndex, playerArchetype, tuningData, rng, tree = false) {
  const econ = (tuningData && tuningData.casinoEconomy) || {};
  const schedules = econ.roundSchedules || [
    { round: 1, label: 'R1・街頭熱身賽', opponentLevelMin: 1, opponentLevelMax: 2, opponentCardsMin: 0, opponentCardsMax: 0, forceGraft: false },
    { round: 2, label: 'R2・拆遷混戰', opponentLevelMin: 2, opponentLevelMax: 3, opponentCardsMin: 1, opponentCardsMax: 1, forceGraft: false },
    { round: 3, label: 'R3・菁英血戰', opponentLevelMin: 3, opponentLevelMax: 3, opponentCardsMin: 1, opponentCardsMax: 1, forceGraft: false },
    { round: 4, label: 'R4・黑市縫合賽', opponentLevelMin: 3, opponentLevelMax: 4, opponentCardsMin: 1, opponentCardsMax: 2, forceGraft: true },
    { round: 5, label: 'R5・地下拳王壓軸戰', opponentLevelMin: 5, opponentLevelMax: 5, opponentCardsMin: 2, opponentCardsMax: 2, forceGraft: false },
  ];
  const sched = schedules[Math.min(Math.max(0, roundIndex - 1), schedules.length - 1)];
  const core = (tuningData && tuningData.coreArchetypes) || ['SUMMONER', 'OVERCHARGE', 'EARTH', 'PRISM'];

  const nonMirror = core.filter(a => a !== playerArchetype);
  const poolArch = (nonMirror.length > 0 && rng() < 0.78) ? nonMirror : core;
  const archetype = poolArch[Math.floor(rng() * poolArch.length)] || core[0];

  const level = randInt(sched.opponentLevelMin, sched.opponentLevelMax, rng);
  const cardCount = randInt(sched.opponentCardsMin, sched.opponentCardsMax, rng);
  const charMap = (tuningData && tuningData.archetypeToCharId) || {};
  const charId = charMap[archetype] || 'hyakki';

  const eligibleCards = ((tuningData && tuningData.draftPool) || []).filter(c =>
    c.category !== 'archetype_upgrade'
    && !(Array.isArray(c.excludeArchetypes) && c.excludeArchetypes.includes(archetype))
    && (typeof c.minLevel !== 'number' || level >= c.minLevel)
  );

  const cards = [];
  const bag = eligibleCards.slice();

  // R4 黑市縫合賽：強制包含 1 張跨流派嫁接卡
  if (sched.forceGraft && cardCount > 0) {
    const grafts = bag.filter(c => c.category === 'cross_slot_graft');
    if (grafts.length > 0) {
      const gPick = grafts[Math.floor(rng() * grafts.length)];
      cards.push(gPick.id);
      const bi = bag.indexOf(gPick);
      if (bi >= 0) bag.splice(bi, 1);
    }
  }

  while (cards.length < cardCount && bag.length > 0) {
    const idx = Math.floor(rng() * bag.length);
    const picked = bag.splice(idx, 1)[0];
    if (picked && picked.id && !cards.includes(picked.id)) cards.push(picked.id);
  }

  const build = { archetype, charId, level, cards };
  const pts = tuningData && tuningData.training && tuningData.training.opponentPoints;
  if (pts) build.stats = rollOpponentStats(archetype, pts[Math.min(roundIndex, pts.length) - 1] || 0, tuningData, rng);
  if (tree) rollOpponentSkills(build, tuningData.skills.opponentPoints[Math.min(roundIndex, 5) - 1] || 0, tuningData, rng);
  const C = tuningData && tuningData.crew;
  if (C) {
    const n = tree && tuningData.stages && roundIndex < tuningData.stages.crewFrom ? 0 : C.opponent[Math.min(roundIndex, C.opponent.length) - 1] || 0, ids = Object.keys(C.types);
    build.crew = Array.from({ length: n }, () => ids[Math.floor(rng() * ids.length)]);
  }
  return { schedule: deepClone(sched), build };
}

export function loadCasinoRecords() {
  try {
    if (typeof localStorage === 'undefined') return { bestChips: 0, runsWon: 0, champions: [] };
    const raw = localStorage.getItem(STORAGE_KEY_RECORDS);
    if (!raw) return { bestChips: 0, runsWon: 0, champions: [] };
    const parsed = JSON.parse(raw);
    return {
      bestChips: Number(parsed.bestChips) || 0,
      runsWon: Number(parsed.runsWon) || 0,
      champions: Array.isArray(parsed.champions) ? parsed.champions.slice(0, 8) : [],
    };
  } catch {
    return { bestChips: 0, runsWon: 0, champions: [] };
  }
}

export function saveCasinoChampion(record) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const prev = loadCasinoRecords();
    const next = {
      bestChips: Math.max(prev.bestChips, Number(record.chips) || 0),
      runsWon: prev.runsWon + (record.victory ? 1 : 0),
      champions: prev.champions.slice(),
    };
    if (record.victory && record.p1Build) {
      next.champions.unshift({
        archetype: record.p1Build.archetype,
        level: record.p1Build.level,
        cards: (record.p1Build.cards || []).slice(),
        chips: record.chips,
        at: new Date().toISOString().slice(0, 10),
      });
      next.champions = next.champions.slice(0, 8);
    }
    localStorage.setItem(STORAGE_KEY_RECORDS, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export class CasinoManager {
  constructor(tuningData, options = {}) {
    if (!tuningData || !tuningData.casinoEconomy) {
      throw new Error('CasinoManager requires valid tuningData with casinoEconomy.');
    }
    this.tuningData = tuningData;
    this.econ = tuningData.casinoEconomy;
    this.baseResolver = options.baseResolver || null;
    this.rng = typeof options.rng === 'function' ? options.rng : Math.random;
    this.takeover = new TakeoverController(this.econ.takeover || {});
    this.resetRun();
  }

  resetRun() {
    this.state = CASINO_STATES.IDLE;
    this.chips = this.econ.startingChips ?? 1000;
    this.roundIndex = 0;
    this.roundsPerRun = this.econ.roundsPerRun ?? 5;
    this.p1Build = null;
    this.p2Build = null;
    this.p1Resolved = null;
    this.p2Resolved = null;
    this.currentSchedule = null;
    this.currentOdds = null;
    this.featuredSideBets = [];
    this.activeWager = null;
    this.liveTopUp = null;
    this.activeParlay = null;
    this.tookOverThisMatch = false;
    this.effectiveMainOdds = null;
    this.takeover.reset();
    this.interventionLastUsedAt = {};
    this.lastGlobalInterventionAt = -999;
    this.interventionUsesThisMatch = 0;
    this.interventionSpendThisMatch = 0;
    this.interventionLog = [];
    this.loansUsedThisRun = 0;
    this.pendingMatchPenalties = [];
    this.activeMatchPenalties = [];
    this.lastSettlement = null;
    this.draftChoices = [];
    this.statPoints = 0;
    this.skillPoints = 0;
    this.featured = [];
    this.newMove = null;
    this.history = [];
    return this.getSnapshot();
  }

  startRun(config = {}) {
    this.resetRun();
    if (typeof config.rng === 'function') this.rng = config.rng;
    if (typeof config.roundsPerRun === 'number' && config.roundsPerRun >= 1) {
      this.roundsPerRun = Math.round(config.roundsPerRun);
    }
    const arch = String(config.archetype || 'OVERCHARGE').toUpperCase();
    const startLevel = clamp(Number(config.startLevel) || 1, 1, 5);
    const charMap = this.tuningData.archetypeToCharId || {};
    const initialCards = Array.isArray(config.cards) ? config.cards.slice() : [];

    this.p1Build = {
      archetype: arch,
      charId: charMap[arch] || 'breaker',
      level: startLevel,
      cards: initialCards,
    };
    // 從零開始：四項素質全 0。直接指定高等級開局（測試、展示）就當正規選手
    if (this.tuningData.training && startLevel === 1) { this.p1Build.stats = normalizeStats({}, this.tuningData); this.p1Build.crew = []; }
    if (config.skillTree && this.tuningData.skills) Object.assign(this.p1Build, { skills: {}, elements: {}, equip: [null, null] });
    this.roundIndex = 1;
    this._prepareMatch(config.opponentBuild || null);
    return this.getSnapshot();
  }

  /** 這一戰的階梯（沒有招式樹的開局回傳 null＝不限制） */
  get stage() { return this.p1Build && this.p1Build.skills ? stageFor(this.roundIndex, this.tuningData) : null; }
  // 這一戰開放哪些邊注／條件／黑哨；回傳 null＝全部
  _allowed(kind) { const s = this.stage; return (s && s[kind]) || null; }
  contractIds() { const ok = this._allowed('contracts'); return Object.keys(this.econ.contracts || {}).filter(id => !ok || ok.includes(id)); }

  // 比賽進行中，放出去的狠話做到哪了。tone：ok 目前算數、todo 還沒做到、fail 沒救了
  dareStatus({ facts = {}, matchElapsed = 0, buildingsDestroyed = 0 } = {}) {
    const w = this.activeWager;
    if (!w) return [];
    const me = facts[w.side] || {}, foe = facts[w.side === 'p1' ? 'p2' : 'p1'] || {}, hp = Math.round((me.hp ?? 1) * 100), left = Math.ceil(this.blitzSec() - matchElapsed), n = Math.min(2, buildingsDestroyed);
    const S = {
      blitz: () => (left > 0 ? ['todo', `剩 ${left} 秒`] : ['fail', '超過時間了']),
      intact: () => (me.limbsLost > 0 ? ['fail', '手腳斷過了'] : ['ok', '手腳都在']),
      healthy: () => [hp >= 50 ? 'ok' : 'todo', `血 ${hp}%，要留 50%`],
      maim: () => (foe.limbsLost > 0 ? ['ok', '打斷了'] : ['todo', '還沒打斷手腳']),
      wreck: () => [n >= 2 ? 'ok' : 'todo', `拆樓 ${n}/2`],
      clean: () => (this.tookOverThisMatch || this.interventionUsesThisMatch ? ['fail', '你出手了'] : ['ok', '沒插手']),
      comeback: () => ((me.minHp ?? 1) <= 0.2 ? ['ok', '夠慘了，贏回來'] : ['todo', `血 ${hp}%，要先掉到 20%`]),
    };
    return (w.contracts || []).map(id => { const [tone, text] = S[id](); return { id, tone, text }; });
  }

  blitzSec() { return (this.stage && this.stage.blitzSec) || 15; }
  crewFrom() { return this.stage ? this.tuningData.stages.crewFrom : this.tuningData.crew.fromRound; }

  _prepareMatch(forcedOpponentBuild = null) {
    this.activeWager = null;
    this.liveTopUp = null;
    this.tookOverThisMatch = false;
    this.effectiveMainOdds = null;
    this.takeover.reset();
    this.interventionLastUsedAt = {};
    this.lastGlobalInterventionAt = -999;
    this.interventionUsesThisMatch = 0;
    this.interventionSpendThisMatch = 0;
    this.interventionLog = [];
    this.lastSettlement = null;
    this.draftChoices = [];
    this.activeMatchPenalties = this.pendingMatchPenalties.slice();
    this.pendingMatchPenalties = [];
    this.featuredSideBets = pickFeaturedSideBets(this.tuningData, this.rng, this._allowed('sideBets'));

    if (forcedOpponentBuild) {
      const scheds = this.econ.roundSchedules || [];
      this.currentSchedule = deepClone(scheds[Math.min(Math.max(0, this.roundIndex - 1), Math.max(0, scheds.length - 1))] || { round: this.roundIndex });
      this.p2Build = deepClone(forcedOpponentBuild);
    } else {
      const gen = generateOpponentForRound(this.roundIndex, this.p1Build.archetype, this.tuningData, this.rng, !!this.p1Build.skills);
      this.currentSchedule = gen.schedule;
      this.p2Build = gen.build;
    }

    const p1Input = Object.assign({}, this.p1Build, { matchPenalties: this.activeMatchPenalties });
    this.p1Resolved = buildFighterFromState(p1Input, this.tuningData, this.baseResolver);
    this.p2Resolved = buildFighterFromState(this.p2Build, this.tuningData, this.baseResolver);
    this.p1Build = deepClone(this.p1Resolved.build);
    this.p2Build = deepClone(this.p2Resolved.build);
    this.currentOdds = computeOdds(this.p1Build, this.p2Build, this.tuningData);
    const con = this.econ.contracts || {};
    this.dares = this.econ.dares ? pickDares(this.contractIds(), this.p2Build.archetype, this.econ.dares, this.rng).sort((a, b) => con[a].mult - con[b].mult) : [];
    this.state = CASINO_STATES.PRE_MATCH;
  }

  computeOdds(p1Build = this.p1Build, p2Build = this.p2Build, liveAdjust = null) {
    return computeOdds(p1Build, p2Build, this.tuningData, liveAdjust);
  }

  /**
   * 3. 賽前下注：主盤 (p1/p2) + 物理邊注 + 選配跨場串關 (R2 起開放)
   */
  placeWager({ side, amount, sideBets = {}, parlay = null, contracts = [] } = {}) {
    if (this.state !== CASINO_STATES.PRE_MATCH) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state, chips: this.chips };
    }
    if (this.activeWager) {
      return { ok: false, reason: 'WAGER_ALREADY_PLACED', state: this.state, chips: this.chips };
    }
    if (side !== 'p1' && side !== 'p2') {
      return { ok: false, reason: 'INVALID_SIDE', chips: this.chips };
    }
    const minBet = this.econ.minBet ?? 50;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || !Number.isInteger(amount) || amount < minBet) {
      return { ok: false, reason: 'INVALID_MAIN_AMOUNT', minBet, chips: this.chips };
    }

    // 加條件：每條都要做到才算贏，倍率相乘
    const conDefs = this.econ.contracts || {};
    const picked = Array.isArray(contracts) ? [...new Set(contracts)] : [];
    if (picked.length > (this.econ.maxContracts ?? 3) || picked.some(id => !conDefs[id] || (this._allowed('contracts') && !this._allowed('contracts').includes(id)))) {
      return { ok: false, reason: 'INVALID_CONTRACTS', chips: this.chips };
    }

    const sideDefs = this.econ.sideBets || {};
    const validatedSideBets = {};
    let sideTotal = 0;

    if (sideBets !== null && sideBets !== undefined) {
      if (typeof sideBets !== 'object' || Array.isArray(sideBets)) {
        return { ok: false, reason: 'INVALID_SIDE_BETS', chips: this.chips };
      }
      const keys = Object.keys(sideBets);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const raw = sideBets[k];
        if (raw === 0 || raw === undefined || raw === null) continue;
        const def = sideDefs[k];
        if (!def) {
          return { ok: false, reason: 'UNKNOWN_SIDE_BET', key: k, chips: this.chips };
        }
        if (this._allowed('sideBets') && !this._allowed('sideBets').includes(k)) return { ok: false, reason: 'SIDE_BET_LOCKED', key: k, chips: this.chips };
        const sMin = def.minBet ?? minBet;
        if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw) || raw < sMin) {
          return { ok: false, reason: 'INVALID_SIDE_AMOUNT', key: k, minBet: sMin, chips: this.chips };
        }
        validatedSideBets[k] = raw;
        sideTotal += raw;
      }
    }

    // 選配跨場串關（Parlay）：R2 起且剩餘至少 2 場、目前沒有未結算串關時開放
    let parlayStake = 0;
    let newParlay = null;
    if (parlay && parlay.amount) {
      const fromR = this.econ.parlayEnabledFromRound ?? 2;
      const legsNeeded = this.econ.parlayLegs ?? 2;
      if (this.roundIndex < fromR || (this.roundsPerRun - this.roundIndex + 1) < legsNeeded) {
        return { ok: false, reason: 'PARLAY_UNAVAILABLE', chips: this.chips };
      }
      if (this.activeParlay) {
        return { ok: false, reason: 'PARLAY_ALREADY_ACTIVE', chips: this.chips };
      }
      const pAmt = parlay.amount;
      if (typeof pAmt !== 'number' || !Number.isFinite(pAmt) || !Number.isInteger(pAmt) || pAmt < minBet) {
        return { ok: false, reason: 'INVALID_PARLAY_AMOUNT', minBet, chips: this.chips };
      }
      const kind = parlay.kind === 'demolition_2' ? 'demolition_2' : 'main_win_2';
      if (kind === 'demolition_2' && this._allowed('sideBets')) return { ok: false, reason: 'PARLAY_UNAVAILABLE', chips: this.chips };
      parlayStake = pAmt;
      newParlay = {
        kind,
        stake: pAmt,
        legsNeeded,
        legsCompleted: 0,
        accumulatedMult: 1.0,
        startedRound: this.roundIndex,
      };
    }

    const totalStake = amount + sideTotal + parlayStake;
    if (totalStake > this.chips) {
      return { ok: false, reason: 'INSUFFICIENT_CHIPS', totalStake, chips: this.chips };
    }

    this.chips -= totalStake;
    const baseMainOdds = side === 'p1' ? this.currentOdds.p1 : this.currentOdds.p2;
    this.effectiveMainOdds = baseMainOdds;
    this.activeWager = {
      side,
      amount,
      baseMainOdds,
      sideBets: validatedSideBets,
      sideTotal,
      parlayStake,
      totalStake,
      contracts: picked,
      contractMult: round2(picked.reduce((m, id) => m * conDefs[id].mult, 1)),
    };
    if (newParlay) this.activeParlay = newParlay;

    return {
      ok: true,
      wager: deepClone(this.activeWager),
      parlay: deepClone(this.activeParlay),
      chips: this.chips,
      state: this.state,
    };
  }

  startLiveMatch() {
    if (this.state !== CASINO_STATES.PRE_MATCH) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    if (!this.activeWager) {
      return { ok: false, reason: 'NO_WAGER', state: this.state };
    }
    this.state = CASINO_STATES.LIVE_MATCH;
    return {
      ok: true,
      state: this.state,
      roundIndex: this.roundIndex,
      p1: this.p1Resolved,
      p2: this.p2Resolved,
      odds: deepClone(this.currentOdds),
      wager: deepClone(this.activeWager),
      activeMatchPenalties: this.activeMatchPenalties.slice(),
    };
  }

  /**
   * 30 秒滾球追單（開局前 30 秒依血量浮動賠率允許追加一次盤中加碼，過 0:30 封盤）
   */
  placeLiveTopUp({ amount, currentMatchTime = 0, p1HpRatio = 1, p2HpRatio = 1 } = {}) {
    if (this.state !== CASINO_STATES.LIVE_MATCH || !this.activeWager) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state, chips: this.chips };
    }
    if (this.liveTopUp) {
      return { ok: false, reason: 'TOPUP_ALREADY_USED', chips: this.chips };
    }
    const winSec = this.econ.liveTopUpWindowSec ?? 30;
    if ((Number(currentMatchTime) || 0) > winSec) {
      return { ok: false, reason: 'TOPUP_WINDOW_CLOSED', windowSec: winSec, chips: this.chips };
    }
    const minBet = this.econ.minBet ?? 50;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || !Number.isInteger(amount) || amount < minBet) {
      return { ok: false, reason: 'INVALID_TOPUP_AMOUNT', minBet, chips: this.chips };
    }
    if (amount > this.chips) {
      return { ok: false, reason: 'INSUFFICIENT_CHIPS', amount, chips: this.chips };
    }

    const liveOddsObj = computeOdds(this.p1Build, this.p2Build, this.tuningData, { p1HpRatio, p2HpRatio });
    const liveOdds = this.activeWager.side === 'p1' ? liveOddsObj.p1 : liveOddsObj.p2;
    this.chips -= amount;
    this.liveTopUp = {
      side: this.activeWager.side,
      amount,
      odds: liveOdds,
      atSec: round2(Number(currentMatchTime) || 0),
    };
    return {
      ok: true,
      liveTopUp: deepClone(this.liveTopUp),
      chips: this.chips,
    };
  }

  /**
   * 計算某項黑市干預的當下價格（套用同場通膨稅：baseCost * 2^usesThisMatch）
   */
  getInterventionCost(type) {
    const def = this.econ.interventions && this.econ.interventions[type];
    if (!def) return 0;
    const base = def.cost ?? 0;
    const mult = this.econ.interventionInflationMult ?? 2;
    return Math.round(base * Math.pow(mult, this.interventionUsesThisMatch));
  }

  getInterventionStatus(type, currentMatchTime = 0) {
    const def = this.econ.interventions && this.econ.interventions[type];
    if (!def) return null;
    const now = Number(currentMatchTime) || 0;
    const cost = this.getInterventionCost(type);
    const sharedCd = this.econ.interventionSharedCooldownSec ?? 12;
    const sharedRem = Math.max(0, (this.lastGlobalInterventionAt + sharedCd) - now);
    const indCd = def.cooldownSec ?? 0;
    const lastAt = this.interventionLastUsedAt[type];
    const indRem = lastAt !== undefined ? Math.max(0, (lastAt + indCd) - now) : 0;
    const cooldownRemaining = round2(Math.max(sharedRem, indRem));
    return {
      id: type,
      hotkey: def.hotkey || '',
      name: def.name,
      shortName: def.shortName || def.name,
      cost,
      cooldownRemaining,
      canAfford: this.chips >= cost,
      ready: this.state === CASINO_STATES.LIVE_MATCH && cooldownRemaining <= 0 && this.chips >= cost,
    };
  }

  /**
   * 4. 盤中黑市干預：同場通膨稅 (1x -> 2x -> 4x) + 全場共用 12s 冷卻 + 個別冷卻 + 餘額檢查
   */
  triggerIntervention(type, currentMatchTime = 0) {
    if (this.state !== CASINO_STATES.LIVE_MATCH) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state, chips: this.chips };
    }
    const defs = this.econ.interventions || {};
    const def = defs[type];
    if (!def) {
      return { ok: false, reason: 'UNKNOWN_INTERVENTION', type, chips: this.chips };
    }
    if (this._allowed('interventions') && !this._allowed('interventions').includes(type)) return { ok: false, reason: 'LOCKED', type, chips: this.chips };
    const now = Number(currentMatchTime);
    if (!Number.isFinite(now) || now < 0) {
      return { ok: false, reason: 'INVALID_MATCH_TIME', chips: this.chips };
    }

    const sharedCd = this.econ.interventionSharedCooldownSec ?? 12;
    if ((now - this.lastGlobalInterventionAt) < sharedCd) {
      return {
        ok: false,
        reason: 'ON_SHARED_COOLDOWN',
        type,
        remainingSec: round2(sharedCd - (now - this.lastGlobalInterventionAt)),
        chips: this.chips,
      };
    }

    const lastAt = this.interventionLastUsedAt[type];
    const cd = def.cooldownSec ?? 0;
    if (lastAt !== undefined && (now - lastAt) < cd) {
      return {
        ok: false,
        reason: 'ON_COOLDOWN',
        type,
        remainingSec: round2(cd - (now - lastAt)),
        chips: this.chips,
      };
    }

    const cost = this.getInterventionCost(type);
    if (this.chips < cost) {
      return { ok: false, reason: 'INSUFFICIENT_CHIPS', type, cost, chips: this.chips };
    }

    this.chips -= cost;
    this.interventionLastUsedAt[type] = now;
    this.lastGlobalInterventionAt = now;
    this.interventionUsesThisMatch += 1;
    this.interventionSpendThisMatch += cost;

    let command;
    if (type === 'OVERDRIVE_FLOW') {
      command = { action: 'FORCE_OVERDRIVE_FLOW', durationSec: def.durationSec ?? 15 };
    } else if (type === 'AIRDROP_BUILDINGS') {
      command = { action: 'SPAWN_BUILDINGS', count: def.count ?? 2 };
    } else if (type === 'BLOOD_DEBT') {
      command = { action: 'MULTIPLY_DISMEMBER_RATE', multiplier: def.multiplier ?? 2.0, durationSec: def.durationSec ?? 20 };
    } else if (type === 'FLAMMABLE_GAS') {
      command = { action: 'SPAWN_GAS_TRAIL', durationSec: def.durationSec ?? 14 };
    } else {
      command = { action: def.action || type, durationSec: def.durationSec ?? 0 };
    }

    const record = { type, at: now, cost, command: deepClone(command) };
    this.interventionLog.push(record);

    return {
      ok: true,
      type,
      cost,
      nextInflationMult: Math.pow(this.econ.interventionInflationMult ?? 2, this.interventionUsesThisMatch),
      chips: this.chips,
      cooldownSec: cd,
      sharedCooldownSec: sharedCd,
      command,
    };
  }

  /**
   * 5. 手動接管記帳（委派給 TakeoverController，冪等鎖定最早一次動態賠率）
   *    未傳上下文時預設中盤救援（0.8x）以相容簡易呼叫。
   */
  markManualTakeover(context = {}) {
    if (this.state !== CASINO_STATES.LIVE_MATCH || !this.activeWager) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    const baseOdds = this.activeWager.baseMainOdds;
    const res = this.takeover.triggerTakeover({
      matchElapsed: context.matchElapsed !== undefined ? context.matchElapsed : 60,
      matchDuration: context.matchDuration !== undefined ? context.matchDuration : 120,
      p1Hp: context.p1Hp !== undefined ? context.p1Hp : 1000,
      p1MaxHp: context.p1MaxHp !== undefined ? context.p1MaxHp : 1000,
      baseMainOdds: baseOdds,
      nowSec: context.nowSec !== undefined ? context.nowSec : 0,
      ignoreCooldown: context.ignoreCooldown !== undefined ? context.ignoreCooldown : false,
    });
    if (!res.ok) return res;
    this.tookOverThisMatch = true;
    this.effectiveMainOdds = res.effectiveOdds;
    return res;
  }

  releaseTakeoverToAI(context = {}) {
    if (this.state !== CASINO_STATES.LIVE_MATCH) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    return this.takeover.releaseToAI({
      nowSec: context.nowSec !== undefined ? context.nowSec : 0,
      ignoreCooldown: context.ignoreCooldown !== undefined ? context.ignoreCooldown : false,
    });
  }

  previewTakeoverTier(context = {}) {
    const baseMainOdds = this.activeWager ? this.activeWager.baseMainOdds : (this.currentOdds ? this.currentOdds.p1 : 1.8);
    return this.takeover.previewCurrentTier({
      matchElapsed: context.matchElapsed ?? 0,
      matchDuration: context.matchDuration ?? 120,
      p1HpRatio: context.p1HpRatio ?? 1,
      baseMainOdds,
    });
  }

  /**
   * 6. 賽後精確結算：主盤（含動態接管賠率與 CLUTCH 小費）＋ 30s 滾球追單 ＋ 4 邊注 ＋ 跨場串關 ＋ 血債高利貸判定
   */
  settleMatch({
    winner,
    reason = 'ko',
    dismemberCount = 0,
    buildingsDestroyed = 0,
    parryRegens = 0,
    matchElapsed = 0,
    matchDuration = 120,
    facts = {},
  } = {}) {
    if (this.state !== CASINO_STATES.LIVE_MATCH || !this.activeWager) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    if (winner !== 'p1' && winner !== 'p2' && winner !== 'draw') {
      return { ok: false, reason: 'INVALID_WINNER', state: this.state };
    }

    const wager = this.activeWager;
    const lockedTakeover = this.takeover.lockedInfo;
    const mainOddsUsed = this.tookOverThisMatch && this.effectiveMainOdds !== null
      ? this.effectiveMainOdds
      : wager.baseMainOdds;

    let mainPayout = 0;
    let mainResult = 'loss';
    let clutchBonus = 0;
    if (winner === 'draw') {
      mainPayout = wager.amount;
      mainResult = 'refund';
    } else if (winner === wager.side) {
      mainPayout = Math.round(wager.amount * mainOddsUsed * (wager.contractMult || 1));
      mainResult = 'win';
      if (this.tookOverThisMatch && lockedTakeover && lockedTakeover.isClutch && winner === 'p1') {
        clutchBonus = lockedTakeover.winBonus || 0;
      }
    }

    const mine = facts[wager.side] || {}, foe = facts[wager.side === 'p1' ? 'p2' : 'p1'] || {};
    const check = {
      blitz: () => reason === 'ko' && (Number(matchElapsed) || 0) <= this.blitzSec(),
      intact: () => !(mine.limbsLost > 0),
      healthy: () => (mine.hp ?? 0) >= 0.5,
      maim: () => foe.limbsLost > 0,
      wreck: () => (Number(buildingsDestroyed) || 0) >= 2,
      clean: () => !this.tookOverThisMatch && !this.interventionUsesThisMatch,
      comeback: () => (mine.minHp ?? 1) <= 0.2,
    };
    const conDefs = this.econ.contracts || {};
    const contracts = (wager.contracts || []).map(id => ({ id, name: conDefs[id].name, mult: conDefs[id].mult, hit: mainResult === 'win' && !!check[id]() }));
    // 人贏了但條件沒做到，主盤照樣沒收
    if (mainResult === 'win' && contracts.some(c => !c.hit)) {
      mainPayout = 0;
      mainResult = 'broken';
      clutchBonus = 0;
    }

    // 30 秒滾球追單結算
    let topUpPayout = 0;
    let topUpStake = 0;
    if (this.liveTopUp) {
      topUpStake = this.liveTopUp.amount;
      if (winner === 'draw') topUpPayout = topUpStake;
      else if (winner === this.liveTopUp.side) {
        const effTopOdds = this.tookOverThisMatch && lockedTakeover && !lockedTakeover.isClutch
          ? round2(Math.max(this.takeover.cfg.minOdds, this.liveTopUp.odds * lockedTakeover.factor))
          : this.liveTopUp.odds;
        topUpPayout = Math.round(topUpStake * effTopOdds);
      }
    }

    // 物理邊注獨立結算（即使主盤平手，邊注仍照常派彩）
    const sideDefs = this.econ.sideBets || {};
    const sidePayouts = {};
    let sidePayoutTotal = 0;
    const elSec = Number(matchElapsed) || 0;
    const durSec = Math.max(30, Number(matchDuration) || 120);

    for (const key of Object.keys(wager.sideBets)) {
      const stake = wager.sideBets[key];
      const def = sideDefs[key] || {};
      const mult = def.multiplier ?? 2.0;
      let hit = false;
      if (key === 'dismember') {
        hit = (Number(dismemberCount) || 0) >= 1;
      } else if (key === 'demolition3Plus') {
        hit = (Number(buildingsDestroyed) || 0) >= (def.threshold ?? 3);
      } else if (key === 'parryRegen') {
        hit = (Number(parryRegens) || 0) >= 1;
      } else if (key === 'final30Finish') {
        hit = winner !== 'draw' && elSec >= (durSec - 30);
      }
      const payout = hit ? Math.round(stake * mult) : 0;
      sidePayouts[key] = { stake, multiplier: mult, hit, payout };
      sidePayoutTotal += payout;
    }

    // 跨場串關（Parlay）推進與結算
    let parlayResult = null;
    let parlayPayout = 0;
    if (this.activeParlay) {
      const P = this.activeParlay;
      const legHit = P.kind === 'demolition_2'
        ? (Number(buildingsDestroyed) || 0) >= 3
        : (winner === wager.side);
      if (winner === 'draw' && P.kind === 'main_win_2') {
        // 平手不斷串關，直接保留至下一場
        parlayResult = { status: 'push', kind: P.kind, legsCompleted: P.legsCompleted, legsNeeded: P.legsNeeded, payout: 0 };
      } else if (legHit) {
        const legMult = P.kind === 'demolition_2' ? ((sideDefs.demolition3Plus && sideDefs.demolition3Plus.multiplier) || 2.0) : mainOddsUsed;
        P.legsCompleted += 1;
        P.accumulatedMult = round2(P.accumulatedMult * legMult);
        if (P.legsCompleted >= P.legsNeeded) {
          parlayPayout = Math.round(P.stake * P.accumulatedMult);
          parlayResult = { status: 'won', kind: P.kind, legsCompleted: P.legsCompleted, legsNeeded: P.legsNeeded, mult: P.accumulatedMult, payout: parlayPayout };
          this.activeParlay = null;
        } else {
          parlayResult = { status: 'alive', kind: P.kind, legsCompleted: P.legsCompleted, legsNeeded: P.legsNeeded, mult: P.accumulatedMult, payout: 0 };
        }
      } else {
        parlayResult = { status: 'lost', kind: P.kind, legsCompleted: P.legsCompleted, legsNeeded: P.legsNeeded, payout: 0 };
        this.activeParlay = null;
      }
    }

    const totalPayout = mainPayout + clutchBonus + topUpPayout + sidePayoutTotal + parlayPayout;
    this.chips += totalPayout;
    const totalOutlay = wager.totalStake + topUpStake + this.interventionSpendThisMatch;
    const netProfit = totalPayout - totalOutlay;
    const betNetProfit = totalPayout - (wager.totalStake + topUpStake);

    const minBet = this.econ.minBet ?? 50;
    const loanCfg = this.econ.bloodDebtLoan || { amount: 500, maxPerRun: 2, penalties: [] };
    const canOfferBloodDebt = this.chips < minBet
      && this.roundIndex < this.roundsPerRun
      && this.loansUsedThisRun < (loanCfg.maxPerRun ?? 2);

    let nextState;
    if (this.chips < minBet) {
      nextState = CASINO_STATES.BANKRUPT;
    } else if (this.roundIndex >= this.roundsPerRun) {
      nextState = CASINO_STATES.RUN_VICTORY;
    } else {
      nextState = CASINO_STATES.DRAFT;
    }

    this.state = CASINO_STATES.SETTLEMENT;
    this.lastSettlement = {
      ok: true,
      roundIndex: this.roundIndex,
      winner,
      reason,
      dismemberCount: Number(dismemberCount) || 0,
      buildingsDestroyed: Number(buildingsDestroyed) || 0,
      parryRegens: Number(parryRegens) || 0,
      matchElapsed: round2(elSec),
      tookOverThisMatch: this.tookOverThisMatch,
      takeoverTier: lockedTakeover ? lockedTakeover.tier : null,
      clutchBonus,
      mainSide: wager.side,
      mainStake: wager.amount,
      mainOddsUsed,
      mainResult,
      mainPayout,
      contracts,
      contractMult: wager.contractMult || 1,
      doubleUps: 0,
      topUpStake,
      topUpPayout,
      sidePayouts,
      sidePayoutTotal,
      parlayResult,
      parlayPayout,
      interventionSpend: this.interventionSpendThisMatch,
      totalPayout,
      betNetProfit,
      netProfit,
      newChips: this.chips,
      bloodDebtOffer: canOfferBloodDebt ? deepClone(loanCfg) : null,
      nextState,
    };

    this.history.push(deepClone(this.lastSettlement));
    if (nextState === CASINO_STATES.RUN_VICTORY) {
      saveCasinoChampion({ victory: true, chips: this.chips, p1Build: this.p1Build });
    }
    return deepClone(this.lastSettlement);
  }

  /**
   * 簽署「地下血債高利貸」續命：籌碼不足最低額時借 500 續命，下場開局附加斷一臂或血量 -20% 懲罰。
   */
  acceptBloodDebtLoan(penaltyId = 'sever_arm') {
    if (this.state !== CASINO_STATES.SETTLEMENT || !this.lastSettlement || !this.lastSettlement.bloodDebtOffer) {
      return { ok: false, reason: 'LOAN_UNAVAILABLE', state: this.state, chips: this.chips };
    }
    const offer = this.lastSettlement.bloodDebtOffer;
    const validIds = (offer.penalties || []).map(p => p.id);
    const chosen = validIds.includes(penaltyId) ? penaltyId : (validIds[0] || 'sever_arm');

    this.chips += offer.amount || 500;
    this.loansUsedThisRun += 1;
    this.pendingMatchPenalties.push(chosen);
    this.lastSettlement.bloodDebtOffer = null;
    this.lastSettlement.bloodDebtAccepted = { amount: offer.amount || 500, penalty: chosen };
    this.lastSettlement.newChips = this.chips;
    this.lastSettlement.nextState = CASINO_STATES.DRAFT;

    return {
      ok: true,
      amount: offer.amount || 500,
      penalty: chosen,
      chips: this.chips,
      loansUsedThisRun: this.loansUsedThisRun,
      nextState: CASINO_STATES.DRAFT,
    };
  }

  /**
   * 從 SETTLEMENT 推進至下個階段（DRAFT / RUN_VICTORY / BANKRUPT）
   */
  proceedAfterSettlement() {
    if (this.state !== CASINO_STATES.SETTLEMENT || !this.lastSettlement) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    const target = this.lastSettlement.nextState;
    if (target === CASINO_STATES.BANKRUPT) {
      this.state = CASINO_STATES.BANKRUPT;
      saveCasinoChampion({ victory: false, chips: this.chips, p1Build: this.p1Build });
      return { ok: true, state: this.state, chips: this.chips };
    }
    if (target === CASINO_STATES.RUN_VICTORY) {
      this.state = CASINO_STATES.RUN_VICTORY;
      return { ok: true, state: this.state, chips: this.chips, history: deepClone(this.history), records: loadCasinoRecords() };
    }
    this.state = CASINO_STATES.DRAFT;
    const T = this.tuningData.training;
    if (T && this.p1Build.stats) this.statPoints += T.pointsPerRound + (this.lastSettlement.mainResult === 'win' ? T.winBonus : 0);
    const K = this.tuningData.skills;
    if (K && this.p1Build.skills) this.skillPoints += K.pointsPerRound + (this.lastSettlement.mainResult === 'win' ? K.winBonus : 0);
    this.draftChoices = generateDraftChoices(this.p1Build, this.roundIndex, this.tuningData, this.rng);
    this.featured = this.p1Build.skills ? rollFeatured(this.p1Build, this.skillPoints, this.tuningData, this.rng, this.learnOptions(), this.nextStage) : [];
    this.newMove = null;
    return {
      ok: true,
      state: this.state,
      choices: deepClone(this.draftChoices),
      slotUsage: this.p1Resolved ? deepClone(this.p1Resolved.slotUsage) : null,
    };
  }

  // ── 學招、升階、裝元素 ──
  learnOptions() { return this.p1Build && this.p1Build.skills ? learnOptions(this.p1Build, this.tuningData) : []; }

  learnSkill(kind, id) {
    if (this.state !== CASINO_STATES.DRAFT || !this.p1Build || !this.p1Build.skills) return { ok: false, reason: 'INVALID_STATE' };
    const o = this.learnOptions().find(x => x.kind === kind && x.id === id);
    if (!o) return { ok: false, reason: 'LOCKED' };
    if (o.cost > this.skillPoints) return { ok: false, reason: 'NO_POINTS' };
    this.skillPoints -= o.cost;
    learn(this.p1Build, kind, id);
    return { ok: true, kind, id, rank: this.p1Build[kind === 'skill' ? 'skills' : 'elements'][id], left: this.skillPoints };
  }

  /** 升級瞬間的三選一：把那張卡的東西一次學完，價錢跟自己點一樣 */
  pickFeatured(i) {
    const c = this.featured && this.featured[i];
    if (this.state !== CASINO_STATES.DRAFT || !c) return { ok: false, reason: 'INVALID_STATE' };
    if (c.cost > this.skillPoints) return { ok: false, reason: 'NO_POINTS' };
    for (const s of c.steps) { const r = this.learnSkill(s.kind, s.id); if (!r.ok) return r; }
    this.featured = [];
    this.newMove = c;     // 下一戰開場要用給你看
    return { ok: true, pick: deepClone(c), left: this.skillPoints };
  }
  skipFeatured() { this.featured = []; }

  /** 道場用：照現在的樣子算一次數值（還沒選下一場的卡，也不帶借款懲罰） */
  previewP1() { return buildFighterFromState(deepClone(this.p1Build), this.tuningData, this.baseResolver); }
  get nextStage() { return this.p1Build && this.p1Build.skills && this.roundIndex < this.roundsPerRun ? stageFor(this.roundIndex + 1, this.tuningData) : null; }

  /** 換元素：slot 0＝拳頭、1＝重擊與術式。同一種不能裝兩格，會自動對調 */
  equipElement(slot, id) {
    const b = this.p1Build;
    if (this.state !== CASINO_STATES.DRAFT || !b || !b.equip || (slot !== 0 && slot !== 1) || !(b.elements[id] > 0)) return { ok: false, reason: 'INVALID' };
    if (b.equip[1 - slot] === id) b.equip[1 - slot] = b.equip[slot];
    b.equip[slot] = id;
    return { ok: true, equip: b.equip.slice() };
  }

  // ── 請小弟 ──
  hireCost(id) {
    const C = this.tuningData.crew, d = C && C.types[id];
    return d ? Math.round(d.cost * Math.pow(C.priceGrowth, ((this.p1Build && this.p1Build.crew) || []).length) / 10) * 10 : null;
  }

  /** 開打前花籌碼請人，請了就跟到這輪結束；至少要留一注的錢 */
  hireCrew(id) {
    const C = this.tuningData.crew, crew = this.p1Build && this.p1Build.crew, cost = this.hireCost(id);
    if (this.state !== CASINO_STATES.PRE_MATCH || this.activeWager || !crew || cost === null) return { ok: false, reason: 'INVALID_STATE' };
    if (this.roundIndex < this.crewFrom()) return { ok: false, reason: 'TOO_EARLY' };
    if (crew.length >= C.max) return { ok: false, reason: 'CREW_FULL' };
    if (this.chips - cost < (this.econ.minBet ?? 50)) return { ok: false, reason: 'INSUFFICIENT_CHIPS' };
    this.chips -= cost;
    crew.push(id);
    this.currentOdds = computeOdds(this.p1Build, this.p2Build, this.tuningData);
    return { ok: true, id, cost, chips: this.chips, crew: crew.slice() };
  }

  /** 翻倍再賭：把這場賺的拿去再賭一次，贏了多賺一倍，輸了吐回去 */
  doubleUp() {
    const s = this.lastSettlement, D = this.econ.doubleUp;
    if (this.state !== CASINO_STATES.SETTLEMENT || !s || !D || s.nextState !== CASINO_STATES.DRAFT || s.doubleOver || s.doubleUps >= D.maxTimes || !(s.netProfit > 0)) return { ok: false, reason: 'UNAVAILABLE' };
    const stake = s.netProfit, won = this.rng() < D.winChance;
    this.chips += won ? stake : -stake;
    s.netProfit = won ? stake * 2 : 0;
    s.doubleUps += 1;
    s.doubleOver = !won;
    s.lastDouble = won ? 'won' : 'lost';
    s.newChips = this.chips;
    if (this.chips < (this.econ.minBet ?? 50)) s.nextState = CASINO_STATES.BANKRUPT;
    return { ok: true, won, stake, chips: this.chips, left: D.maxTimes - s.doubleUps };
  }

  /** 鍛鍊：抽卡階段把點數加到素質上，沒用完可以留到下一輪 */
  allocateStat(id) {
    const T = this.tuningData.training, st = this.p1Build && this.p1Build.stats;
    if (this.state !== CASINO_STATES.DRAFT || !T || !st || !(id in st)) return { ok: false, reason: 'INVALID_STATE' };
    if (this.statPoints <= 0) return { ok: false, reason: 'NO_POINTS' };
    if (st[id] >= T.max) return { ok: false, reason: 'STAT_MAXED' };
    st[id] += 1;
    this.statPoints -= 1;
    const perk = T.stats[id].perks.find(p => p.at === st[id]) || null;
    return { ok: true, id, value: st[id], left: this.statPoints, perk: perk ? { name: perk.name, desc: perk.desc } : null };
  }

  /**
   * 在 DRAFT 階段三選一卡片，更新 1P 構築並自動推進到下一場 PRE_MATCH。
   */
  selectDraftCard(cardId, nextOpponentBuild = null) {
    if (this.state !== CASINO_STATES.DRAFT) {
      return { ok: false, reason: 'INVALID_STATE', state: this.state };
    }
    if (!this.draftChoices.some(c => c.id === cardId)) {
      return { ok: false, reason: 'CARD_NOT_IN_CHOICES', cardId, state: this.state };
    }
    const applied = applyDraftChoice(this.p1Build, cardId, this.tuningData, this.baseResolver);
    this.p1Build = deepClone(applied.fighterBuild);
    this.roundIndex += 1;
    this._prepareMatch(nextOpponentBuild);

    return {
      ok: true,
      state: this.state,
      roundIndex: this.roundIndex,
      appliedCard: applied.appliedCard,
      diffSummary: applied.diffSummary,
      slotUsage: applied.slotUsage,
      p1: this.p1Resolved,
      p2: this.p2Resolved,
      odds: deepClone(this.currentOdds),
    };
  }

  getSnapshot(currentMatchTime = 0) {
    const ivOk = this._allowed('interventions'), ivKeys = Object.keys(this.econ.interventions || {}).filter(k => !ivOk || ivOk.includes(k));
    const interventions = ivKeys.map(k => this.getInterventionStatus(k, currentMatchTime));
    return {
      state: this.state,
      chips: this.chips,
      roundIndex: this.roundIndex,
      roundsPerRun: this.roundsPerRun,
      schedule: deepClone(this.currentSchedule),
      stage: this.stage,
      nextStage: this.nextStage,
      featured: this.state === CASINO_STATES.DRAFT ? deepClone(this.featured || []) : [],
      contractIds: this.contractIds(),
      dares: (this.dares || []).slice(),
      blitzSec: this.blitzSec(),
      crewFrom: this.tuningData.crew ? this.crewFrom() : 0,
      p1Build: deepClone(this.p1Build),
      p2Build: deepClone(this.p2Build),
      p1SlotUsage: this.p1Resolved ? deepClone(this.p1Resolved.slotUsage) : null,
      p1LevelInfo: this.p1Resolved ? deepClone(this.p1Resolved.levelInfo) : null,
      p2LevelInfo: this.p2Resolved ? deepClone(this.p2Resolved.levelInfo) : null,
      odds: deepClone(this.currentOdds),
      featuredSideBets: this.featuredSideBets.slice(),
      activeWager: deepClone(this.activeWager),
      liveTopUp: deepClone(this.liveTopUp),
      activeParlay: deepClone(this.activeParlay),
      activeMatchPenalties: this.activeMatchPenalties.slice(),
      loansUsedThisRun: this.loansUsedThisRun,
      tookOverThisMatch: this.tookOverThisMatch,
      effectiveMainOdds: this.effectiveMainOdds,
      takeoverState: this.takeover.getSnapshot(currentMatchTime),
      interventions,
      draftChoices: deepClone(this.draftChoices),
      statPoints: this.statPoints,
      skillPoints: this.skillPoints,
      learnable: this.state === CASINO_STATES.DRAFT ? this.learnOptions() : [],
      hireCosts: this.tuningData.crew ? Object.fromEntries(Object.keys(this.tuningData.crew.types).map(id => [id, this.hireCost(id)])) : {},
      lastSettlement: deepClone(this.lastSettlement),
      historyCount: this.history.length,
    };
  }
}

export function createCasinoManager(tuningData, options = {}) {
  return new CasinoManager(tuningData, options);
}

export const OverdriveCasino = {
  version: '2.0.0',
  CASINO_STATES,
  CasinoManager,
  createCasinoManager,
  computeOdds,
  evaluateTakeoverTier,
  loadCasinoRecords,
  saveCasinoChampion,
};

if (typeof globalThis !== 'undefined') {
  globalThis.OverdriveCasino = OverdriveCasino;
}
if (typeof window !== 'undefined') {
  window.OverdriveCasino = OverdriveCasino;
}

export default OverdriveCasino;
