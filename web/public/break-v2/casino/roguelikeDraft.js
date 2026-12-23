// =====================================================================
// V5.0 OVERDRIVE IMPACT — Roguelike 構築解析與 3 選 1 抽卡引擎
//   - 零衝突獨立模組：不修改主戰鬥迴圈，完整相容 ES Module 與 window.* 全域掛載
//   - 優先串接 configResolver.js 的 resolveFighterConfig / DEFAULT_LV5_CONFIG
//   - 內建同規格 Deep Clone 解析器與安全上限夾緊（<= 2600 px/s，無負數／無 NaN）
// =====================================================================

const SPEED_CAP = 2600;
const STASIS_SPEED_CAP = 2650;

const ARCHETYPE_TO_CHAR = {
  SUMMONER: 'hyakki',
  OVERCHARGE: 'breaker',
  EARTH: 'earthking',
  PRISM: 'prism',
};

const MODIFIER_PATH_ALIASES = {
  maxHp: 'combat.hp',
  hp: 'combat.hp',
  prismSpeedMult: 'characters.prism.ability.prismSpeedMult',
  prismMaxCount: 'characters.prism.ability.prismMaxCount',
  prismMaxSpeed: 'characters.prism.ability.prismMaxSpeed',
  prismDurationSec: 'characters.prism.ability.prismDurationSec',
  prismShatterRadius: 'characters.prism.ability.prismShatterRadius',
  prismSmartAimWeight: 'characters.prism.ability.prismSmartAimWeight',
  maxHoverRocks: 'characters.earthking.ability.earthRocks.maxHoverRocks',
  maxSlots: 'characters.hyakki.ability.maxSlots',
  maxActive: 'characters.hyakki.ability.maxActive',
};

let _cachedDefaultLv5 = null;

export function setDefaultLv5Config(lv5Config) {
  _cachedDefaultLv5 = lv5Config ? deepClone(lv5Config) : null;
  return _cachedDefaultLv5;
}

function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepClone);
  const out = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) {
    out[keys[i]] = deepClone(value[keys[i]]);
  }
  return out;
}

function normalizeArchetype(arch) {
  const up = String(arch || 'OVERCHARGE').toUpperCase();
  if (up === 'HYAKKI' || up === 'PUPPETEER') return 'SUMMONER';
  if (up === 'BREAKER') return 'OVERCHARGE';
  if (up === 'EARTHKING' || up === 'TERRAFORMER') return 'EARTH';
  return ARCHETYPE_TO_CHAR[up] ? up : 'OVERCHARGE';
}

function resolveCharId(archetype, tuningData) {
  const norm = normalizeArchetype(archetype);
  const map = (tuningData && tuningData.archetypeToCharId) || ARCHETYPE_TO_CHAR;
  return map[norm] || ARCHETYPE_TO_CHAR[norm] || 'breaker';
}

function readPath(obj, dotPath) {
  if (!obj || typeof obj !== 'object' || !dotPath) return undefined;
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

function expandPath(rawPath, charId) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (MODIFIER_PATH_ALIASES[trimmed]) return MODIFIER_PATH_ALIASES[trimmed];
  if (trimmed.startsWith('char.')) return `characters.${charId}.${trimmed.slice(5)}`;
  if (trimmed.startsWith('hyakki.')) return `characters.hyakki.ability.${trimmed.slice(7)}`;
  if (trimmed.startsWith('breaker.')) return `characters.breaker.ability.${trimmed.slice(8)}`;
  if (trimmed.startsWith('allKeyCharge.')) return `characters.breaker.allKeyCharge.${trimmed.slice(13)}`;
  if (trimmed.startsWith('earth.')) return `characters.earthking.ability.${trimmed.slice(6)}`;
  if (trimmed.startsWith('earthRocks.')) return `characters.earthking.ability.earthRocks.${trimmed.slice(11)}`;
  if (trimmed.startsWith('prism.')) return `characters.prism.ability.${trimmed.slice(6)}`;
  return trimmed;
}

function applyOpToObject(cfg, opDef, charId) {
  if (!opDef || typeof opDef !== 'object') return;
  const fullPath = expandPath(opDef.path || opDef.target || opDef.key, charId);
  if (!fullPath) return;
  const parts = fullPath.split('.');
  let cur = cfg;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (cur[seg] === undefined || cur[seg] === null || typeof cur[seg] !== 'object') {
      cur[seg] = {};
    }
    cur = cur[seg];
  }
  const leaf = parts[parts.length - 1];
  const prev = cur[leaf];
  const op = opDef.op || 'set';
  const val = opDef.value;
  if (op === 'set') {
    cur[leaf] = deepClone(val);
  } else if (op === 'add') {
    const n = Number(val);
    if (Number.isFinite(n)) cur[leaf] = (Number(prev) || 0) + n;
  } else if (op === 'mul') {
    const n = Number(val);
    if (Number.isFinite(n)) cur[leaf] = (Number(prev) || 0) * n;
  }
}

function clampField(obj, key, minV, maxV, asInt = false) {
  if (!obj || typeof obj !== 'object') return;
  const v = obj[key];
  if (typeof v !== 'number') return;
  let next = Number.isFinite(v) ? v : (minV !== undefined ? minV : 0);
  if (minV !== undefined && next < minV) next = minV;
  if (maxV !== undefined && next > maxV) next = maxV;
  if (asInt) next = Math.round(next);
  obj[key] = next;
}

function enforceSafetyClamps(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg;

  if (cfg.combat) {
    clampField(cfg.combat, 'hp', 1, 100000);
    clampField(cfg.combat, 'baseHp', 1, 100000);
    clampField(cfg.combat, 'baseLightDmg', 0, 5000);
    clampField(cfg.combat, 'baseLightKb', 0, SPEED_CAP);
    clampField(cfg.combat, 'baseHeavyDmg', 0, 5000);
    clampField(cfg.combat, 'baseHeavyKb', 0, SPEED_CAP);
    clampField(cfg.combat, 'launchThreshold', 0, SPEED_CAP);
    clampField(cfg.combat, 'guardChip', 0, 1);
    clampField(cfg.combat, 'guardPush', 0, 5);
    clampField(cfg.combat, 'clashRatioBreak', 1.0, 10);
    clampField(cfg.combat, 'parryRegenWindowMs', 0, 1000);
    if (cfg.combat.chakra) {
      clampField(cfg.combat.chakra, 'max', 1, 1000);
      clampField(cfg.combat.chakra, 'start', 0, cfg.combat.chakra.max || 100);
      clampField(cfg.combat.chakra, 'skillCost', 0, 500);
      clampField(cfg.combat.chakra, 'holdSkillCost', 0, 500);
      clampField(cfg.combat.chakra, 'heavyChargeCost', 0, 500);
      clampField(cfg.combat.chakra, 'jabHitGain', 0, 100);
      clampField(cfg.combat.chakra, 'parryGain', 0, 100);
      clampField(cfg.combat.chakra, 'clashWinGain', 0, 100);
    }
    if (cfg.combat.regen) {
      clampField(cfg.combat.regen, 'regenDelaySec', 0, 60);
      clampField(cfg.combat.regen, 'regenRatePerSec', 0, 1);
      clampField(cfg.combat.regen, 'greyHealthRatio', 0, 1);
    }
    if (cfg.combat.combo) {
      clampField(cfg.combat.combo, 'jComboWindowSec', 0, 3);
      clampField(cfg.combat.combo, 'j3PushKb', 0, SPEED_CAP);
      clampField(cfg.combat.combo, 'envHeatBonus', 0, 1);
    }
    if (cfg.combat.stoneHoming) {
      clampField(cfg.combat.stoneHoming, 'directSpeed', 0, SPEED_CAP);
      clampField(cfg.combat.stoneHoming, 'homingSpeed', 0, SPEED_CAP);
    }
    if (cfg.combat.impStoneSynergy) {
      clampField(cfg.combat.impStoneSynergy, 'impKickCooldown', 0, 30);
      clampField(cfg.combat.impStoneSynergy, 'impKickSpeed', 0, SPEED_CAP);
      clampField(cfg.combat.impStoneSynergy, 'impRicochetMaxSpeed', 0, SPEED_CAP);
    }
  }

  if (cfg.movement) {
    clampField(cfg.movement, 'walkSpeed', 0, SPEED_CAP);
    clampField(cfg.movement, 'runSpeed', 0, SPEED_CAP);
    clampField(cfg.movement, 'jumpSpeed', 0, SPEED_CAP);
    clampField(cfg.movement, 'airJumpSpeed', 0, SPEED_CAP);
    clampField(cfg.movement, 'dodgeSpeed', 0, SPEED_CAP);
    clampField(cfg.movement, 'dodgeCooldownSec', 0, 10);
  }

  if (cfg.charge) {
    clampField(cfg.charge, 'maxTimeSec', 0.05, 10);
    clampField(cfg.charge, 'moveSpeed', 0, SPEED_CAP);
  }

  if (cfg.director) {
    clampField(cfg.director, 'autoLungeSpeed', 0, SPEED_CAP);
    clampField(cfg.director, 'chaseSpeed', 0, SPEED_CAP);
  }

  const chars = cfg.characters || {};
  for (const id of Object.keys(chars)) {
    const ch = chars[id];
    if (!ch) continue;
    clampField(ch, 'powerMult', 0, 10);
    clampField(ch, 'kbMult', 0, 10);
    clampField(ch, 'destructMult', 0, 20);
    clampField(ch, 'speedMult', 0.1, 4);
    if (ch.ability) clampField(ch.ability, 'cooldownSec', 0, 30);
  }

  if (chars.breaker && chars.breaker.allKeyCharge) {
    const BK = chars.breaker.allKeyCharge;
    clampField(BK, 'jMaxSec', 0.05, 5);
    clampField(BK, 'kMaxSec', 0.05, 5);
    clampField(BK, 'jGuardBreakKbMin', 0, SPEED_CAP);
    clampField(BK, 'jGuardBreakKbMax', 0, SPEED_CAP);
    clampField(BK, 'meteorDashSpeed', 0, SPEED_CAP);
    clampField(BK, 'meteorMaxSpeed', 0, SPEED_CAP);
    clampField(BK, 'ironWaveKb', 0, SPEED_CAP);
    clampField(BK, 'ironWaveMaxRadius', 0, 800);
    clampField(BK, 'throwMinSpeed', 0, SPEED_CAP);
    clampField(BK, 'throwMaxSpeed', 0, SPEED_CAP);
    clampField(BK, 'impBowlingSpeed', 0, SPEED_CAP);
    clampField(BK, 'thermalMomentumSec', 0, 20);
    clampField(BK, 'thermalStartCharge', 0, 1);
  }

  if (chars.breaker && chars.breaker.ability) {
    clampField(chars.breaker.ability, 'minSpeed', 0, SPEED_CAP);
    clampField(chars.breaker.ability, 'maxSpeed', 0, SPEED_CAP);
  }

  if (chars.hyakki && chars.hyakki.ability) {
    const H = chars.hyakki.ability;
    clampField(H, 'maxActive', 0, 16, true);
    clampField(H, 'maxSlots', 0, 16, true);
    clampField(H, 'speed', 0, SPEED_CAP);
    clampField(H, 'crowSpeed', 0, SPEED_CAP);
    clampField(H, 'golemSpeed', 0, SPEED_CAP);
    clampField(H, 'missileSpeed', 0, SPEED_CAP);
    clampField(H, 'missileKb', 0, SPEED_CAP);
    clampField(H, 'lifeSec', 0, 60);
  }

  if (chars.earthking && chars.earthking.ability) {
    const E = chars.earthking.ability;
    clampField(E, 'maxPillars', 0, 24, true);
    clampField(E, 'seismicSpeed', 0, SPEED_CAP);
    clampField(E, 'bulldozerSpeed', 0, SPEED_CAP);
    clampField(E, 'chainTremorRadius', 0, 600);
    if (E.earthRocks) {
      clampField(E.earthRocks, 'maxHoverRocks', 0, 16, true);
      clampField(E.earthRocks, 'directPunchSpeed', 0, SPEED_CAP);
      clampField(E.earthRocks, 'barrageSpeed', 0, SPEED_CAP);
      clampField(E.earthRocks, 'batteringRamSpeed', 0, SPEED_CAP);
    }
  }

  if (chars.prism && chars.prism.ability) {
    const P = chars.prism.ability;
    clampField(P, 'prismMaxCount', 0, 10, true);
    clampField(P, 'prismSpeedMult', 0.1, 5);
    clampField(P, 'prismSmartAimWeight', 0, 1);
    clampField(P, 'prismMaxSpeed', 0, SPEED_CAP);
    clampField(P, 'prismDurationSec', 0, 60);
    clampField(P, 'prismShatterRadius', 0, 800);
    clampField(P, 'dashStrikeKb', 0, SPEED_CAP);
  }

  if (chars.stasis && chars.stasis.ability) {
    clampField(chars.stasis.ability, 'stasisMaxLaunchSpeed', 0, STASIS_SPEED_CAP);
  }

  return cfg;
}

function attachConfigShortcuts(cfg, charId) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const chars = cfg.characters || {};
  const combat = cfg.combat || {};
  const shortcuts = {
    prism: chars.prism && chars.prism.ability,
    earth: chars.earthking && chars.earthking.ability,
    earthRocks: chars.earthking && chars.earthking.ability && chars.earthking.ability.earthRocks,
    hyakki: chars.hyakki && chars.hyakki.ability,
    breaker: chars.breaker && chars.breaker.ability,
    allKeyCharge: chars.breaker && chars.breaker.allKeyCharge,
    chakra: combat.chakra,
    regen: combat.regen,
    combo: combat.combo,
    char: (charId && chars[charId]) || chars.breaker || null,
  };
  for (const k of Object.keys(shortcuts)) {
    if (shortcuts[k] !== undefined && !Object.prototype.hasOwnProperty.call(cfg, k)) {
      Object.defineProperty(cfg, k, {
        value: shortcuts[k],
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  }
  if (cfg.combat && !Object.prototype.hasOwnProperty.call(cfg, 'maxHp')) {
    Object.defineProperty(cfg, 'maxHp', {
      enumerable: false,
      configurable: true,
      get() { return cfg.combat.hp; },
      set(v) { cfg.combat.hp = v; },
    });
  }
  return cfg;
}

function builtinResolveFighterConfig(baseConfig, modifiers, charId) {
  const out = deepClone(baseConfig || {});
  if (Array.isArray(modifiers)) {
    for (let i = 0; i < modifiers.length; i++) {
      applyOpToObject(out, modifiers[i], charId);
    }
  }
  enforceSafetyClamps(out);
  attachConfigShortcuts(out, charId);
  return out;
}

function resolveLv5Source(tuningData, baseResolver) {
  if (baseResolver && typeof baseResolver === 'object') {
    if (baseResolver.baseConfig) return baseResolver.baseConfig;
    if (baseResolver.lv5Config) return baseResolver.lv5Config;
    if (typeof baseResolver.getDefaultLv5Config === 'function') {
      const v = baseResolver.getDefaultLv5Config();
      if (v) return v;
    }
  }
  if (typeof globalThis !== 'undefined' && globalThis.DEFAULT_LV5_CONFIG) {
    return globalThis.DEFAULT_LV5_CONFIG;
  }
  if (tuningData && tuningData.defaultLv5Config) return tuningData.defaultLv5Config;
  if (_cachedDefaultLv5) return _cachedDefaultLv5;
  throw new Error('Missing DEFAULT_LV5_CONFIG: pass { baseConfig, resolveFighterConfig } or initialize DEFAULT_LV5_CONFIG first.');
}

function resolveResolverFn(baseResolver) {
  if (typeof baseResolver === 'function') return baseResolver;
  if (baseResolver && typeof baseResolver === 'object') {
    if (typeof baseResolver.resolveFighterConfig === 'function') return baseResolver.resolveFighterConfig;
    if (typeof baseResolver.resolve === 'function') return baseResolver.resolve;
  }
  if (typeof globalThis !== 'undefined' && typeof globalThis.resolveFighterConfig === 'function') {
    return globalThis.resolveFighterConfig;
  }
  return null;
}

function getCardMap(tuningData) {
  const map = new Map();
  const pool = (tuningData && tuningData.draftPool) || [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    if (c && c.id) map.set(c.id, c);
  }
  return map;
}

function normalizeBuild(fighterBuild, tuningData) {
  const archetype = normalizeArchetype(fighterBuild && fighterBuild.archetype);
  const rawLevel = Number(fighterBuild && fighterBuild.level);
  const level = Math.max(1, Math.min(5, Number.isFinite(rawLevel) ? Math.round(rawLevel) : 1));
  const rawCards = Array.isArray(fighterBuild && fighterBuild.cards) ? fighterBuild.cards : [];
  const cards = [];
  for (let i = 0; i < rawCards.length; i++) {
    const entry = rawCards[i];
    const id = typeof entry === 'string' ? entry : (entry && entry.id);
    if (id && !cards.includes(id)) cards.push(id);
  }
  const build = {
    archetype,
    charId: resolveCharId(archetype, tuningData),
    level,
    cards,
  };
  // 鍛鍊素質只有賭場巡迴賽會帶；沒帶就是正規選手，數值跟一般模式完全一樣
  if (fighterBuild && fighterBuild.stats) build.stats = normalizeStats(fighterBuild.stats, tuningData);
  if (fighterBuild && Array.isArray(fighterBuild.crew)) build.crew = fighterBuild.crew.slice();
  // 招式樹模式：帶了 skills 就不看等級表，每一招各自解鎖、各自升階
  if (fighterBuild && fighterBuild.skills && tuningData && tuningData.skills) {
    build.skills = {};
    for (const s of tuningData.skills.trees[archetype] || []) build.skills[s.id] = clampRank(fighterBuild.skills[s.id]);
    build.elements = {};
    for (const id of Object.keys(tuningData.elements.list)) build.elements[id] = clampRank(fighterBuild.elements && fighterBuild.elements[id]);
    build.equip = [0, 1].map(i => { const id = fighterBuild.equip && fighterBuild.equip[i]; return id && build.elements[id] ? id : null; });
    const total = Object.values(build.skills).reduce((a, b) => a + b, 0);
    build.level = 1 + Math.min(4, Math.floor(total / 3));
  }
  return build;
}

const clampRank = v => Math.max(0, Math.min(3, Math.round(Number(v) || 0)));

// 招式樹 → 解鎖旗標＋數值：沒學的套 locked，學了的套目前那一階
export function skillEffects(build, tuningData) {
  const flags = {}, mods = [];
  for (const s of tuningData.skills.trees[build.archetype] || []) {
    const n = build.skills[s.id] || 0;
    s.flags.forEach((list, i) => list.forEach(f => { flags[f] = !!flags[f] || n > i; }));
    for (const m of (n ? s.ranks[n - 1] : s.locked) || []) mods.push(deepClone(m));
  }
  // 每學一階都長功力，本命招另外加成，學招一定比不學強
  const P = tuningData.skills.power, total = [...Object.values(build.skills), ...Object.values(build.elements || {})].reduce((a, b) => a + b, 0);
  if (total) {
    const coreRank = build.skills[(tuningData.skills.trees[build.archetype][0] || {}).id] || 0, core = coreRank > 0 ? 1 : 0;
    if (coreRank) mods.push({ path: 'combat.chakra.start', op: 'add', value: P.startChakra[coreRank - 1] });   // 開場就放得出第一招
    mods.push({ path: 'char.powerMult', op: 'mul', value: 1 + P.core * core + P.dmgPer * total }, { path: 'combat.hp', op: 'mul', value: 1 + P.core * core + P.hpPer * total });
  }
  return { flags, mods };
}

export function normalizeStats(stats, tuningData) {
  const T = (tuningData && tuningData.training) || { stats: {}, max: 10 }, out = {};
  for (const id of Object.keys(T.stats)) out[id] = Math.max(0, Math.min(T.max, Math.round(Number(stats && stats[id]) || 0)));
  return out;
}

// 素質 → 數值修正：每點線性成長，練到 5／10 再加突破
export function statModifiers(stats, tuningData) {
  const T = tuningData && tuningData.training, mods = [];
  if (!T || !stats) return mods;
  for (const id of Object.keys(T.stats)) {
    const n = stats[id] || 0;
    for (const s of T.stats[id].scale) mods.push({ path: s.path, op: s.op, value: Math.round((s.base + s.per * n) * 1000) / 1000 });
    for (const p of T.stats[id].perks) if (n >= p.at) for (const m of p.modifiers) mods.push(deepClone(m));
  }
  return mods;
}

function computeAiCapabilities(archetype, charId, level, resolvedConfig, featureFlags, slotOverrides, capabilityGrants) {
  const flags = Object.assign({}, featureFlags || {}, capabilityGrants || {});
  const hyakki = (resolvedConfig.characters && resolvedConfig.characters.hyakki && resolvedConfig.characters.hyakki.ability) || {};
  const earth = (resolvedConfig.characters && resolvedConfig.characters.earthking && resolvedConfig.characters.earthking.ability) || {};
  const earthRocks = earth.earthRocks || {};
  const prism = (resolvedConfig.characters && resolvedConfig.characters.prism && resolvedConfig.characters.prism.ability) || {};
  const bk = (resolvedConfig.characters && resolvedConfig.characters.breaker && resolvedConfig.characters.breaker.allKeyCharge) || {};
  const combat = resolvedConfig.combat || {};
  const chakra = combat.chakra || {};

  return {
    archetype,
    charId,
    level,
    maxHp: combat.hp || 1450,
    canUseSkill: 'canUseSkill' in flags ? flags.canUseSkill : level >= 2,   // 還沒覺醒：只有拳腳
    skillCost: chakra.skillCost ?? 35,
    // SUMMONER capabilities
    maxSummons: archetype === 'SUMMONER'
      ? Math.max(0, Math.round(hyakki.maxActive ?? 1))
      : (flags.hasGraftedImp ? Math.max(1, Math.round(hyakki.maxActive ?? 1)) : 0),
    canAlleyOop: !!flags.canAlleyOop,
    canDeathGrudgeChakra: !!flags.canDeathGrudgeChakra,
    canCrossPincer: !!flags.canCrossPincer,
    canAlleyDunk: !!flags.canAlleyDunk,
    canNightParade: !!flags.canNightParade,
    canSummonCrow: !!flags.canSummonCrow,
    canSummonGiant: !!flags.canSummonGiant,
    // OVERCHARGE capabilities
    canLightArmor: !!flags.canLightArmor && (bk.lightArmorDelaySec ?? 9) < 2,
    canIronWave: !!flags.canIronWave && (bk.ironWaveKb ?? 0) > 0,
    canThermalMomentum: !!flags.canThermalMomentum && (bk.thermalMomentumSec ?? 0) > 0,
    canImpBowling: !!flags.canImpBowling && (bk.impBowlingSpeed ?? 0) > 0,
    canMeteorTrample: !!flags.canMeteorTrample && (bk.meteorImpSpeedBoost ?? 0) > 0,
    canThermalCancel: !!flags.canThermalCancel,
    canChainShatter: !!flags.canChainShatter,
    // EARTH capabilities
    maxOrbits: archetype === 'EARTH'
      ? Math.max(0, Math.round(earthRocks.maxHoverRocks ?? 2))
      : (flags.hasGraftedOrbitRocks ? Math.max(1, Math.round(earthRocks.maxHoverRocks ?? 2)) : 0),
    maxPillars: archetype === 'EARTH' ? Math.max(0, Math.round(earth.maxPillars ?? 0)) : 0,
    canOrbitGuard: !!flags.canOrbitGuard,
    canEarthPillar: !!flags.canEarthPillar && (earth.maxPillars ?? 0) > 0,
    canBulldozerSlab: !!flags.canBulldozerSlab && (earth.bulldozerSpeed ?? 0) > 0,
    canWallRefillRock: !!flags.canWallRefillRock,
    canChainTremor: !!flags.canChainTremor && (earth.chainTremorRadius ?? 0) > 0,
    canStoneStep: !!flags.canStoneStep,
    canOrbitClamp: !!flags.canOrbitClamp,
    canRubbleGauntlet: !!flags.canRubbleGauntlet,
    // PRISM capabilities
    maxMirrors: archetype === 'PRISM'
      ? Math.max(0, Math.round(prism.prismMaxCount ?? 1))
      : (flags.hasGraftedMirror ? Math.max(1, Math.round(prism.prismMaxCount ?? 1)) : 0),
    prismSpeedMult: prism.prismSpeedMult ?? 1.15,
    canSmartAim: !!flags.canSmartAim && (prism.prismSmartAimWeight ?? 0) > 0,
    canShatterNova: !!flags.canShatterNova && (prism.prismShatterRadius ?? 0) > 0,
    canMirrorWarp: !!flags.canMirrorWarp,
    canCorridorLock: !!flags.canCorridorLock,
    canFeintWarp: !!flags.canFeintWarp,
    canShatterSnipe: !!flags.canShatterSnipe,
    // Cross-slot grafts
    hasGraftedImp: !!flags.hasGraftedImp,
    hasGraftedMirror: !!flags.hasGraftedMirror,
    hasGraftedOrbitRocks: !!flags.hasGraftedOrbitRocks,
    slotOverrides: deepClone(slotOverrides),
  };
}

function getSlotLimits(tuningData) {
  const lim = (tuningData && tuningData.slotLimits) || {};
  return {
    graftSlots: typeof lim.graftSlots === 'number' ? lim.graftSlots : 1,
    modSlots: typeof lim.modSlots === 'number' ? lim.modSlots : 3,
  };
}

function countSlots(cards, cardMap) {
  let graftUsed = 0;
  let modUsed = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cardMap.get(cards[i]);
    if (!c) continue;
    if (c.category === 'cross_slot_graft') graftUsed++;
    else if (c.category === 'tactical_mod' || c.category === 'forbidden_drug') modUsed++;
  }
  return { graftUsed, modUsed };
}

/**
 * 1. buildFighterFromState(fighterBuild, tuningData, baseResolver)
 *    依 { archetype, level, cards, matchPenalties } 合併 Lv1~Lv5 曲線、3+1 槽位卡片與單場懲罰，
 *    產出完全隔離的 resolvedConfig、slotOverrides、slotUsage 與 aiCapabilities。
 */
export function buildFighterFromState(fighterBuild, tuningData, baseResolver = null) {
  if (!tuningData || !tuningData.evolutionCurves) {
    throw new Error('Invalid tuningData: missing evolutionCurves.');
  }
  const build = normalizeBuild(fighterBuild, tuningData);
  const matchPenalties = Array.isArray(fighterBuild && fighterBuild.matchPenalties)
    ? fighterBuild.matchPenalties.slice()
    : [];
  const curve = tuningData.evolutionCurves[build.archetype];
  if (!curve || !curve.levels || !curve.levels[String(build.level)]) {
    throw new Error(`Unsupported archetype/level: ${build.archetype} Lv${build.level}`);
  }
  const tree = build.skills ? skillEffects(build, tuningData) : null;
  const levelInfo = tree
    ? { title: `Lv${build.level}・${tuningData.skills.titles[build.level - 1]}`, summary: '', modifiers: tree.mods.map(m => Object.assign(m, { path: expandPath(m.path, build.charId) })), featureFlags: tree.flags }
    : curve.levels[String(build.level)];
  const cardMap = getCardMap(tuningData);
  const limits = getSlotLimits(tuningData);

  // Collect ordered modifiers: level curve first, then chosen cards, then single-match blood-debt penalties
  const combinedModifiers = [];
  const levelMods = Array.isArray(levelInfo.modifiers) ? levelInfo.modifiers : [];
  for (let i = 0; i < levelMods.length; i++) {
    combinedModifiers.push(deepClone(levelMods[i]));
  }

  for (const mod of statModifiers(build.stats, tuningData)) {
    mod.path = expandPath(mod.path, build.charId);
    combinedModifiers.push(mod);
  }

  const slotOverrides = {};
  const capabilityGrants = {};
  const startLimbPenalties = [];
  const resolvedCards = [];
  for (let i = 0; i < build.cards.length; i++) {
    const card = cardMap.get(build.cards[i]);
    if (!card || card.category === 'archetype_upgrade') continue;
    resolvedCards.push(deepClone(card));
    if (card.startLimbPenalty) startLimbPenalties.push(card.startLimbPenalty);
    if (Array.isArray(card.modifiers)) {
      for (let j = 0; j < card.modifiers.length; j++) {
        const mod = deepClone(card.modifiers[j]);
        mod.path = expandPath(mod.path, build.charId);
        combinedModifiers.push(mod);
      }
    }
    if (card.slotOverrides && typeof card.slotOverrides === 'object') {
      Object.assign(slotOverrides, deepClone(card.slotOverrides));
    }
    if (card.capabilityGrants && typeof card.capabilityGrants === 'object') {
      Object.assign(capabilityGrants, card.capabilityGrants);
    }
  }

  // Blood-Debt single-match penalties (e.g. hp_minus_20 or sever_arm)
  for (let i = 0; i < matchPenalties.length; i++) {
    const pen = matchPenalties[i];
    if (pen === 'hp_minus_20') {
      combinedModifiers.push({ path: 'combat.hp', op: 'mul', value: 0.80 });
    } else if (pen === 'sever_arm') {
      startLimbPenalties.push('rightArm');
    }
  }

  const lv5Source = resolveLv5Source(tuningData, baseResolver);
  const baseClone = deepClone(lv5Source);
  Object.defineProperty(baseClone, '_charId', {
    value: build.charId,
    writable: true,
    enumerable: false,
    configurable: true,
  });

  const externalResolver = resolveResolverFn(baseResolver);
  let resolvedConfig;
  if (externalResolver) {
    resolvedConfig = externalResolver(baseClone, combinedModifiers);
    enforceSafetyClamps(resolvedConfig);
    attachConfigShortcuts(resolvedConfig, build.charId);
  } else {
    resolvedConfig = builtinResolveFighterConfig(baseClone, combinedModifiers, build.charId);
  }

  // Attach non-enumerable roguelike metadata onto resolvedConfig so combat/AI layers can inspect cleanly
  const counts = countSlots(build.cards, cardMap);
  const slotUsage = {
    graftUsed: counts.graftUsed,
    graftMax: limits.graftSlots,
    modUsed: counts.modUsed,
    modMax: limits.modSlots,
  };
  Object.defineProperty(resolvedConfig, '_roguelikeMeta', {
    value: {
      archetype: build.archetype,
      charId: build.charId,
      level: build.level,
      cards: build.cards.slice(),
      slotOverrides: deepClone(slotOverrides),
      slotUsage: deepClone(slotUsage),
      startLimbPenalties: startLimbPenalties.slice(),
    },
    writable: true,
    enumerable: false,
    configurable: true,
  });

  const aiCapabilities = computeAiCapabilities(
    build.archetype,
    build.charId,
    build.level,
    resolvedConfig,
    levelInfo.featureFlags,
    slotOverrides,
    capabilityGrants
  );

  return {
    build,
    archetype: build.archetype,
    charId: build.charId,
    level: build.level,
    levelInfo: {
      title: levelInfo.title,
      summary: levelInfo.summary,
      featureFlags: deepClone(levelInfo.featureFlags || {}),
    },
    cards: resolvedCards,
    modifiersApplied: combinedModifiers,
    slotOverrides,
    slotUsage,
    startLimbPenalties,
    resolvedConfig,
    aiCapabilities,
  };
}

function isCardEligible(card, build, tuningData, cardMap) {
  if (!card || !card.id) return false;
  if (card.category === 'archetype_upgrade') {
    return !build.skills && build.level < 5 && card.archetype === build.archetype;
  }
  if (build.cards.includes(card.id)) return false;
  if (Array.isArray(card.excludeArchetypes) && card.excludeArchetypes.includes(build.archetype)) {
    return false;
  }
  if (typeof card.minLevel === 'number' && build.level < card.minLevel) {
    return false;
  }
  if (typeof card.maxLevel === 'number' && build.level > card.maxLevel) {
    return false;
  }
  // 3 + 1 slot enforcement: 1 cross_slot_graft + 3 tactical/drug mods (if limits configured)
  if (tuningData && tuningData.slotLimits && cardMap) {
    const limits = getSlotLimits(tuningData);
    const counts = countSlots(build.cards, cardMap);
    if (card.category === 'cross_slot_graft' && counts.graftUsed >= limits.graftSlots) {
      return false;
    }
    if ((card.category === 'tactical_mod' || card.category === 'forbidden_drug') && counts.modUsed >= limits.modSlots) {
      return false;
    }
  }
  return true;
}

function weightedPickIndex(items, weights, rng) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  if (total <= 0) return 0;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return items.length - 1;
}

/**
 * 2. generateDraftChoices(fighterBuild, roundIndex, tuningData, rng)
 *    固定產出 3 張不重複合法選項：
 *    - level < 5：保底 1 張同流派升階卡 + 2 張未持有戰術／禁藥／跨流派拼裝卡
 *    - level === 5：絕不產出升階卡（零 Lv6），改出 3 張未持有戰術／禁藥／拼裝卡
 */
export function generateDraftChoices(fighterBuild, roundIndex = 1, tuningData, rng = Math.random) {
  if (!tuningData || !Array.isArray(tuningData.draftPool)) {
    throw new Error('Invalid tuningData: missing draftPool.');
  }
  const build = normalizeBuild(fighterBuild, tuningData);
  const cardMap = getCardMap(tuningData);
  const rand = typeof rng === 'function' ? rng : Math.random;
  const choices = [];
  const chosenIds = new Set();

  // 1. Guaranteed archetype upgrade card when level < 5
  if (build.level < 5 && !build.skills) {
    const upg = tuningData.draftPool.find(c => isCardEligible(c, build, tuningData, cardMap) && c.category === 'archetype_upgrade');
    if (upg) {
      const nextLv = build.level + 1;
      const curve = tuningData.evolutionCurves && tuningData.evolutionCurves[build.archetype];
      const nextInfo = curve && curve.levels && curve.levels[String(nextLv)];
      const enriched = deepClone(upg);
      enriched.fromLevel = build.level;
      enriched.toLevel = nextLv;
      enriched.nextLevelTitle = nextInfo ? nextInfo.title : `Lv${nextLv}`;
      enriched.nextLevelSummary = nextInfo ? nextInfo.summary : upg.desc;
      choices.push(enriched);
      chosenIds.add(enriched.id);
    }
  }

  // 2. Remaining slots from eligible non-upgrade tactical_mod / forbidden_drug / cross_slot_graft cards
  let pool = tuningData.draftPool.filter(c =>
    c.category !== 'archetype_upgrade'
    && !chosenIds.has(c.id)
    && isCardEligible(c, build, tuningData, cardMap)
  );
  // If 3+1 slots are completely full on Lv5, allow replacement cards from unowned pool so 3 choices are always offered
  if (pool.length < (3 - choices.length)) {
    const fallback = tuningData.draftPool.filter(c =>
      c.category !== 'archetype_upgrade'
      && !chosenIds.has(c.id)
      && !build.cards.includes(c.id)
      && !(Array.isArray(c.excludeArchetypes) && c.excludeArchetypes.includes(build.archetype))
      && !pool.some(p => p.id === c.id)
    );
    pool = pool.concat(fallback.map(c => Object.assign(deepClone(c), { replacesSlot: true })));
  }

  const wantGraft = build.level >= 5 || roundIndex >= 2;
  const weightOf = c => {
    let w = c.rarity === 'epic' ? (build.level >= 4 || roundIndex >= 2 ? 2.4 : 1.3)
      : c.rarity === 'rare' ? 1.8
      : 1.2;
    if (wantGraft && c.category === 'cross_slot_graft') w *= 1.45;
    return w;
  };

  const working = pool.slice();
  while (choices.length < 3 && working.length > 0) {
    const weights = working.map(weightOf);
    const idx = weightedPickIndex(working, weights, rand);
    const picked = working.splice(idx, 1)[0];
    if (!chosenIds.has(picked.id)) {
      choices.push(deepClone(picked));
      chosenIds.add(picked.id);
    }
  }

  return choices;
}

const DIFF_TRACK_PATHS = [
  { key: 'combat.hp', label: '最大血量' },
  { key: 'char.powerMult', label: '攻擊倍率' },
  { key: 'char.kbMult', label: '擊飛倍率' },
  { key: 'char.destructMult', label: '拆樓倍率' },
  { key: 'movement.runSpeed', label: '奔跑速度' },
  { key: 'movement.dodgeSpeed', label: '閃避速度' },
  { key: 'charge.maxTimeSec', label: '蓄力上限(s)' },
  { key: 'combat.chakra.skillCost', label: '術式耗氣' },
  { key: 'combat.chakra.parryGain', label: '彈反回氣' },
  { key: 'characters.hyakki.ability.maxActive', label: '小鬼上限' },
  { key: 'characters.hyakki.ability.speed', label: '小鬼移速' },
  { key: 'characters.breaker.allKeyCharge.kMaxSec', label: 'K 滿蓄(s)' },
  { key: 'characters.breaker.allKeyCharge.thermalMomentumSec', label: '熱機時間(s)' },
  { key: 'characters.earthking.ability.earthRocks.maxHoverRocks', label: '衛星石上限' },
  { key: 'characters.earthking.ability.bulldozerSpeed', label: '推土機岩板速' },
  { key: 'characters.prism.ability.prismMaxCount', label: '鏡面上限' },
  { key: 'characters.prism.ability.prismSpeedMult', label: '折射倍率' },
  { key: 'characters.prism.ability.prismSmartAimWeight', label: '智慧修正' },
];

function computeDiffSummary(beforeCfg, afterCfg, charId) {
  const diffs = [];
  for (let i = 0; i < DIFF_TRACK_PATHS.length; i++) {
    const entry = DIFF_TRACK_PATHS[i];
    const p = expandPath(entry.key, charId);
    const bVal = readPath(beforeCfg, p);
    const aVal = readPath(afterCfg, p);
    if (typeof bVal === 'number' && typeof aVal === 'number' && Math.abs(bVal - aVal) > 1e-6) {
      diffs.push({
        label: entry.label,
        path: p,
        before: Number(bVal.toFixed(3)),
        after: Number(aVal.toFixed(3)),
      });
    }
  }
  return diffs;
}

/**
 * 3. applyDraftChoice(fighterBuild, cardId, tuningData, baseResolver)
 *    驗證卡牌合法性（含 3+1 槽位滿載替換保護），回傳不可變的新 fighterBuild 與重算後的 resolvedConfig。
 */
export function applyDraftChoice(fighterBuild, cardId, tuningData, baseResolver = null) {
  if (!tuningData || !Array.isArray(tuningData.draftPool)) {
    throw new Error('Invalid tuningData: missing draftPool.');
  }
  const prevBuild = normalizeBuild(fighterBuild, tuningData);
  const cardMap = getCardMap(tuningData);
  const card = cardMap.get(cardId);
  if (!card) {
    throw new Error(`Unknown draft card: ${cardId}`);
  }
  // Check base eligibility (archetype/level/duplicate); allow slot replacement when slots are full
  if (card.category === 'archetype_upgrade') {
    if (prevBuild.level >= 5 || card.archetype !== prevBuild.archetype) {
      throw new Error(`Card "${cardId}" is not eligible for ${prevBuild.archetype} Lv${prevBuild.level}`);
    }
  } else {
    if (prevBuild.cards.includes(card.id)) {
      throw new Error(`Card "${cardId}" is already owned.`);
    }
    if (Array.isArray(card.excludeArchetypes) && card.excludeArchetypes.includes(prevBuild.archetype)) {
      throw new Error(`Card "${cardId}" is excluded for ${prevBuild.archetype}`);
    }
  }

  const nextBuild = {
    archetype: prevBuild.archetype,
    charId: prevBuild.charId,
    level: prevBuild.level,
    cards: prevBuild.cards.slice(),
  };
  if (prevBuild.stats) nextBuild.stats = Object.assign({}, prevBuild.stats);
  if (prevBuild.crew) nextBuild.crew = prevBuild.crew.slice();
  for (const k of ['skills', 'elements']) if (prevBuild[k]) nextBuild[k] = Object.assign({}, prevBuild[k]);
  if (prevBuild.equip) nextBuild.equip = prevBuild.equip.slice();

  if (card.category === 'archetype_upgrade') {
    nextBuild.level = Math.min(5, prevBuild.level + (card.levelDelta || 1));
  } else {
    const limits = getSlotLimits(tuningData);
    const counts = countSlots(nextBuild.cards, cardMap);
    // If slot is full, replace oldest card of same slot group (3+1 cap maintained cleanly)
    if (card.category === 'cross_slot_graft' && counts.graftUsed >= limits.graftSlots) {
      const oldIdx = nextBuild.cards.findIndex(id => {
        const c = cardMap.get(id);
        return c && c.category === 'cross_slot_graft';
      });
      if (oldIdx >= 0) nextBuild.cards.splice(oldIdx, 1);
    } else if ((card.category === 'tactical_mod' || card.category === 'forbidden_drug') && counts.modUsed >= limits.modSlots) {
      const oldIdx = nextBuild.cards.findIndex(id => {
        const c = cardMap.get(id);
        return c && (c.category === 'tactical_mod' || c.category === 'forbidden_drug');
      });
      if (oldIdx >= 0) nextBuild.cards.splice(oldIdx, 1);
    }
    nextBuild.cards.push(card.id);
  }

  const beforeBuilt = buildFighterFromState(prevBuild, tuningData, baseResolver);
  const afterBuilt = buildFighterFromState(nextBuild, tuningData, baseResolver);
  const diffSummary = computeDiffSummary(beforeBuilt.resolvedConfig, afterBuilt.resolvedConfig, nextBuild.charId);

  return {
    fighterBuild: afterBuilt.build,
    resolvedConfig: afterBuilt.resolvedConfig,
    aiCapabilities: afterBuilt.aiCapabilities,
    slotOverrides: afterBuilt.slotOverrides,
    slotUsage: afterBuilt.slotUsage,
    startLimbPenalties: afterBuilt.startLimbPenalties,
    levelInfo: afterBuilt.levelInfo,
    appliedCard: {
      id: card.id,
      name: card.name,
      category: card.category,
      rarity: card.rarity,
      cardColor: card.cardColor || 'white',
      desc: card.desc,
    },
    diffSummary,
  };
}

export const OverdriveRoguelikeDraft = {
  version: '1.0.0',
  SPEED_CAP,
  STASIS_SPEED_CAP,
  setDefaultLv5Config,
  buildFighterFromState,
  generateDraftChoices,
  applyDraftChoice,
};

if (typeof globalThis !== 'undefined') {
  globalThis.OverdriveRoguelikeDraft = OverdriveRoguelikeDraft;
}
if (typeof window !== 'undefined') {
  window.OverdriveRoguelikeDraft = OverdriveRoguelikeDraft;
}

export default OverdriveRoguelikeDraft;
