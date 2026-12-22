'use strict';
// =====================================================================
// V5.0 Step 0: 角色級參數解析器（Per-Fighter Config Resolver）
//   - 將全域 tuning.json 收束為 DEFAULT_LV5_CONFIG（Lv5 基準線）
//   - 每名 Fighter 各自持有獨立深拷貝的 baseConfig / activeModifiers / resolvedConfig
//   - 1P 與 2P 嚴格隔離：修改任一方詞條絕不污染另一方或全域基準
//   - 純函式 resolveFighterConfig(baseConfig, modifiers) + 安全上限防護
// =====================================================================

var DEFAULT_LV5_CONFIG = null;

function deepCloneConfig(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    const arr = new Array(obj.length);
    for (let i = 0; i < obj.length; i++) arr[i] = deepCloneConfig(obj[i]);
    return arr;
  }
  const out = {};
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = deepCloneConfig(obj[k]);
  }
  return out;
}

function initDefaultLv5Config(tune) {
  if (!tune || typeof tune !== 'object') return DEFAULT_LV5_CONFIG;
  DEFAULT_LV5_CONFIG = deepCloneConfig(tune);
  if (typeof globalThis !== 'undefined') globalThis.DEFAULT_LV5_CONFIG = DEFAULT_LV5_CONFIG;
  return DEFAULT_LV5_CONFIG;
}

function syncDefaultLv5FromTune(tune) {
  return initDefaultLv5Config(tune);
}

function _defineAlias(target, alias, realKey) {
  if (!target || typeof target !== 'object') return;
  if (Object.prototype.hasOwnProperty.call(target, alias)) return;
  Object.defineProperty(target, alias, {
    enumerable: false,
    configurable: true,
    get() { return target[realKey]; },
    set(v) { target[realKey] = v; },
  });
}

function _attachResolvedShortcuts(cfg, charId) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const chars = cfg.characters || {};
  const combat = cfg.combat || {};

  // Non-enumerable internal section shortcuts pointing to THIS clone's own sub-objects
  const shortcuts = {
    prism: chars.prism && chars.prism.ability,
    anchor: chars.anchor && chars.anchor.ability,
    nitro: chars.nitro && chars.nitro.ability,
    wormhole: chars.wormhole && chars.wormhole.ability,
    polarity: chars.polarity && chars.polarity.ability,
    colossus: chars.colossus && chars.colossus.ability,
    stasis: chars.stasis && chars.stasis.ability,
    earth: chars.earthking && chars.earthking.ability,
    earthking: chars.earthking && chars.earthking.ability,
    earthRocks: chars.earthking && chars.earthking.ability && chars.earthking.ability.earthRocks,
    hyakki: chars.hyakki && chars.hyakki.ability,
    breaker: chars.breaker && chars.breaker.ability,
    allKeyCharge: chars.breaker && chars.breaker.allKeyCharge,
    chakra: combat.chakra,
    regen: combat.regen,
    combo: combat.combo,
    stoneHoming: combat.stoneHoming,
    impStoneSynergy: combat.impStoneSynergy,
    projectileRole: combat.projectileRole,
    char: (charId && chars[charId]) || chars.breaker || null,
  };

  for (const k of Object.keys(shortcuts)) {
    if (shortcuts[k] !== undefined) {
      Object.defineProperty(cfg, k, {
        value: shortcuts[k],
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  }

  // Live alias for maxHp <-> combat.hp
  if (cfg.combat) {
    Object.defineProperty(cfg, 'maxHp', {
      enumerable: false,
      configurable: true,
      get() { return cfg.combat.hp; },
      set(v) { cfg.combat.hp = v; },
    });
  }

  // Clean shorthand aliases on each archetype ability section (non-enumerable)
  if (shortcuts.prism) {
    _defineAlias(shortcuts.prism, 'speedMult', 'prismSpeedMult');
    _defineAlias(shortcuts.prism, 'maxCount', 'prismMaxCount');
    _defineAlias(shortcuts.prism, 'maxSpeed', 'prismMaxSpeed');
    _defineAlias(shortcuts.prism, 'durationSec', 'prismDurationSec');
    _defineAlias(shortcuts.prism, 'shatterRadius', 'prismShatterRadius');
    _defineAlias(shortcuts.prism, 'smartAimWeight', 'prismSmartAimWeight');
  }
  if (shortcuts.anchor) {
    _defineAlias(shortcuts.anchor, 'maxRange', 'anchorMaxRange');
    _defineAlias(shortcuts.anchor, 'zipSpeed', 'anchorZipSpeed');
    _defineAlias(shortcuts.anchor, 'ripChargeSec', 'anchorRipChargeSec');
    _defineAlias(shortcuts.anchor, 'whiffRecoverySec', 'anchorWhiffRecoverySec');
  }
  if (shortcuts.nitro) {
    _defineAlias(shortcuts.nitro, 'boostSpeed', 'nitroBoostSpeed');
    _defineAlias(shortcuts.nitro, 'boostCap', 'nitroBoostCap');
    _defineAlias(shortcuts.nitro, 'blastRadius', 'nitroBlastRadius');
    _defineAlias(shortcuts.nitro, 'gasChargeSec', 'nitroGasChargeSec');
    _defineAlias(shortcuts.nitro, 'gasExplosionRadius', 'nitroGasExplosionRadius');
    _defineAlias(shortcuts.nitro, 'airBoostMax', 'nitroAirBoostMax');
  }
  if (shortcuts.wormhole) {
    _defineAlias(shortcuts.wormhole, 'durationSec', 'wormholeDurationSec');
    _defineAlias(shortcuts.wormhole, 'collapseRadius', 'wormholeCollapseRadius');
    _defineAlias(shortcuts.wormhole, 'maxSpeed', 'wormholeMaxSpeed');
    _defineAlias(shortcuts.wormhole, 'maxTeleports', 'wormholeMaxTeleports');
  }
  if (shortcuts.polarity) {
    _defineAlias(shortcuts.polarity, 'markSec', 'polarityMarkSec');
    _defineAlias(shortcuts.polarity, 'repelKb', 'polarityRepelKb');
    _defineAlias(shortcuts.polarity, 'stormSpeed', 'polarityStormSpeed');
    _defineAlias(shortcuts.polarity, 'maxSpeed', 'polarityMaxSpeed');
  }
  if (shortcuts.colossus) {
    _defineAlias(shortcuts.colossus, 'giantDurationSec', 'colossusGiantDurationSec');
    _defineAlias(shortcuts.colossus, 'scale', 'colossusScale');
    _defineAlias(shortcuts.colossus, 'batKb', 'colossusBatKb');
    _defineAlias(shortcuts.colossus, 'shrinkRecoverySec', 'colossusShrinkRecoverySec');
    _defineAlias(shortcuts.colossus, 'maxSpeed', 'colossusMaxSpeed');
  }
  if (shortcuts.stasis) {
    _defineAlias(shortcuts.stasis, 'durationSec', 'stasisDurationSec');
    _defineAlias(shortcuts.stasis, 'maxRange', 'stasisMaxRange');
    _defineAlias(shortcuts.stasis, 'maxLaunchSpeed', 'stasisMaxLaunchSpeed');
    _defineAlias(shortcuts.stasis, 'pierceThresholdHits', 'stasisPierceThresholdHits');
  }
  return cfg;
}

// Top-level shorthand modifier paths -> canonical paths
var _MODIFIER_PATH_ALIASES = {
  maxHp: 'combat.hp',
  hp: 'combat.hp',
  hpMultiplier: 'combat.hpMultiplier',
  matchDurationSec: 'combat.matchDurationSec',
  parryRegenWindowMs: 'combat.parryRegenWindowMs',
  powerMult: 'char.powerMult',
  kbMult: 'char.kbMult',
  destructMult: 'char.destructMult',
  speedMult: 'char.speedMult',
  prismSpeedMult: 'prism.prismSpeedMult',
  prismMaxCount: 'prism.prismMaxCount',
  prismMaxSpeed: 'prism.prismMaxSpeed',
  prismDurationSec: 'prism.prismDurationSec',
  prismShatterRadius: 'prism.prismShatterRadius',
  prismSmartAimWeight: 'prism.prismSmartAimWeight',
  anchorMaxRange: 'anchor.anchorMaxRange',
  anchorZipSpeed: 'anchor.anchorZipSpeed',
  anchorRipChargeSec: 'anchor.anchorRipChargeSec',
  anchorWhiffRecoverySec: 'anchor.anchorWhiffRecoverySec',
  nitroBoostSpeed: 'nitro.nitroBoostSpeed',
  nitroBoostCap: 'nitro.nitroBoostCap',
  nitroBlastRadius: 'nitro.nitroBlastRadius',
  nitroGasChargeSec: 'nitro.nitroGasChargeSec',
  nitroGasExplosionRadius: 'nitro.nitroGasExplosionRadius',
  nitroAirBoostMax: 'nitro.nitroAirBoostMax',
  wormholeDurationSec: 'wormhole.wormholeDurationSec',
  wormholeCollapseRadius: 'wormhole.wormholeCollapseRadius',
  wormholeMaxSpeed: 'wormhole.wormholeMaxSpeed',
  wormholeMaxTeleports: 'wormhole.wormholeMaxTeleports',
  polarityMarkSec: 'polarity.polarityMarkSec',
  polarityRepelKb: 'polarity.polarityRepelKb',
  polarityStormSpeed: 'polarity.polarityStormSpeed',
  polarityMaxSpeed: 'polarity.polarityMaxSpeed',
  colossusGiantDurationSec: 'colossus.colossusGiantDurationSec',
  colossusScale: 'colossus.colossusScale',
  colossusBatKb: 'colossus.colossusBatKb',
  colossusShrinkRecoverySec: 'colossus.colossusShrinkRecoverySec',
  colossusMaxSpeed: 'colossus.colossusMaxSpeed',
  stasisDurationSec: 'stasis.stasisDurationSec',
  stasisMaxRange: 'stasis.stasisMaxRange',
  stasisMaxLaunchSpeed: 'stasis.stasisMaxLaunchSpeed',
  stasisPierceThresholdHits: 'stasis.stasisPierceThresholdHits',
  maxHoverRocks: 'earthRocks.maxHoverRocks',
  maxSlots: 'hyakki.maxSlots',
  maxActive: 'hyakki.maxActive',
  jumpChargeRequiresDown: 'allKeyCharge.jumpChargeRequiresDown',
  regenGreyHealthOnly: 'combat.regen.regenGreyHealthOnly',
  trainingInfiniteChakra: 'combat.chakra.trainingInfiniteChakra',
  debugElapsedOverride: 'combat.chakra.debugElapsedOverride',
};

function _normalizeModifierPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (_MODIFIER_PATH_ALIASES[trimmed]) return _MODIFIER_PATH_ALIASES[trimmed];
  return trimmed;
}

function _applyOneOp(cfg, rawOp, modifiedSet) {
  if (!rawOp || typeof rawOp !== 'object') return;
  const rawPath = rawOp.path || rawOp.target || rawOp.key;
  const normPath = _normalizeModifierPath(rawPath);
  if (!normPath) return;
  const op = rawOp.op || 'set';
  const val = rawOp.value;
  const parts = normPath.split('.');
  let cur = cfg;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (!cur || typeof cur !== 'object') return;
    if (cur[seg] === undefined || cur[seg] === null || typeof cur[seg] !== 'object') {
      cur[seg] = {};
    }
    cur = cur[seg];
  }
  const leaf = parts[parts.length - 1];
  if (!cur || typeof cur !== 'object') return;
  const prev = cur[leaf];
  if (op === 'set') {
    cur[leaf] = deepCloneConfig(val);
  } else if (op === 'add') {
    const n = Number(val);
    if (Number.isFinite(n)) cur[leaf] = (Number(prev) || 0) + n;
  } else if (op === 'mul') {
    const n = Number(val);
    if (Number.isFinite(n)) cur[leaf] = (Number(prev) || 0) * n;
  }
  if (modifiedSet) {
    modifiedSet.add(normPath);
    if (rawPath !== normPath) modifiedSet.add(rawPath);
    modifiedSet.add(leaf);
  }
}

function _clampNum(obj, key, minV, maxV, isInt) {
  if (!obj || typeof obj !== 'object') return;
  const v = obj[key];
  if (typeof v !== 'number') return;
  let next = Number.isFinite(v) ? v : (minV !== undefined ? minV : 0);
  if (minV !== undefined && next < minV) next = minV;
  if (maxV !== undefined && next > maxV) next = maxV;
  if (isInt) next = Math.round(next);
  obj[key] = next;
}

function _clampConfigSafety(cfg) {
  const SPEED_CAP = 2600;
  const STASIS_SPEED_CAP = 2650;

  if (cfg.combat) {
    _clampNum(cfg.combat, 'hp', 1, 100000);
    _clampNum(cfg.combat, 'baseHp', 1, 100000);
    _clampNum(cfg.combat, 'hpMultiplier', 0.1, 20);
    _clampNum(cfg.combat, 'matchDurationSec', 10, 3600);
    _clampNum(cfg.combat, 'parryRegenWindowMs', 0, 1000);
    _clampNum(cfg.combat, 'baseLightDmg', 0, 5000);
    _clampNum(cfg.combat, 'baseLightKb', 0, SPEED_CAP);
    _clampNum(cfg.combat, 'baseHeavyDmg', 0, 5000);
    _clampNum(cfg.combat, 'baseHeavyKb', 0, SPEED_CAP);
    _clampNum(cfg.combat, 'launchThreshold', 0, SPEED_CAP);
    _clampNum(cfg.combat, 'guardChip', 0, 1);
    _clampNum(cfg.combat, 'guardPush', 0, 5);
    _clampNum(cfg.combat, 'clashWindowSec', 0, 2);
    _clampNum(cfg.combat, 'clashRatioBreak', 1.0, 10);
    _clampNum(cfg.combat, 'clashHitstopMs', 0, 1000);
    _clampNum(cfg.combat, 'comboWindowSec', 0, 5);
    _clampNum(cfg.combat, 'skillMoveCancelSec', 0, 2);

    if (cfg.combat.chakra) {
      _clampNum(cfg.combat.chakra, 'max', 1, 1000);
      _clampNum(cfg.combat.chakra, 'start', 0, cfg.combat.chakra.max || 100);
      _clampNum(cfg.combat.chakra, 'skillCost', 0, 500);
      _clampNum(cfg.combat.chakra, 'holdSkillCost', 0, 500);
      _clampNum(cfg.combat.chakra, 'heavyChargeCost', 0, 500);
      _clampNum(cfg.combat.chakra, 'heavyChargeThreshold', 0, 1);
      _clampNum(cfg.combat.chakra, 'jabHitGain', 0, 100);
      _clampNum(cfg.combat.chakra, 'parryGain', 0, 100);
      _clampNum(cfg.combat.chakra, 'clashWinGain', 0, 100);
    }
    if (cfg.combat.regen) {
      _clampNum(cfg.combat.regen, 'regenDelaySec', 0, 60);
      _clampNum(cfg.combat.regen, 'regenRatePerSec', 0, 1);
      _clampNum(cfg.combat.regen, 'greyHealthRatio', 0, 1);
      _clampNum(cfg.combat.regen, 'wallEvaporateSpeed', 0, 4000);
    }
    if (cfg.combat.stoneHoming) {
      _clampNum(cfg.combat.stoneHoming, 'directSpeed', 0, SPEED_CAP);
      _clampNum(cfg.combat.stoneHoming, 'homingSpeed', 0, SPEED_CAP);
      _clampNum(cfg.combat.stoneHoming, 'popDelaySec', 0, 5);
      _clampNum(cfg.combat.stoneHoming, 'popHomingSec', 0, 5);
      _clampNum(cfg.combat.stoneHoming, 'airHomingSec', 0, 5);
      _clampNum(cfg.combat.stoneHoming, 'steerRateRad', 0, 30);
    }
    if (cfg.combat.impStoneSynergy) {
      _clampNum(cfg.combat.impStoneSynergy, 'impKickCooldown', 0, 30);
      _clampNum(cfg.combat.impStoneSynergy, 'impKickWindupSec', 0, 5);
      _clampNum(cfg.combat.impStoneSynergy, 'impKickSpeed', 0, SPEED_CAP);
      _clampNum(cfg.combat.impStoneSynergy, 'impRicochetMaxSpeed', 0, SPEED_CAP);
      _clampNum(cfg.combat.impStoneSynergy, 'impDetonationRadius', 0, 800);
      _clampNum(cfg.combat.impStoneSynergy, 'overloadBlastRadius', 0, 800);
    }
    if (cfg.combat.combo) {
      _clampNum(cfg.combat.combo, 'jComboWindowSec', 0, 3);
      _clampNum(cfg.combat.combo, 'j3PushKb', 0, SPEED_CAP);
      _clampNum(cfg.combat.combo, 'endGraceSec', 0, 5);
      _clampNum(cfg.combat.combo, 'settleShowSec', 0, 10);
      _clampNum(cfg.combat.combo, 'gravityScalingStartHit', 1, 99, true);
      _clampNum(cfg.combat.combo, 'gravityScalingPerHit', 0, 1);
      _clampNum(cfg.combat.combo, 'gravityScalingMaxAdd', 0, 5);
    }
  }

  if (cfg.movement) {
    _clampNum(cfg.movement, 'walkSpeed', 0, SPEED_CAP);
    _clampNum(cfg.movement, 'runSpeed', 0, SPEED_CAP);
    _clampNum(cfg.movement, 'jumpSpeed', 0, SPEED_CAP);
    _clampNum(cfg.movement, 'airJumpSpeed', 0, SPEED_CAP);
    _clampNum(cfg.movement, 'dodgeSpeed', 0, SPEED_CAP);
    _clampNum(cfg.movement, 'dodgeSec', 0, 2);
    _clampNum(cfg.movement, 'dodgeInvulnSec', 0, 2);
    _clampNum(cfg.movement, 'dodgeCooldownSec', 0, 10);
    _clampNum(cfg.movement, 'coyoteSec', 0, 2);
  }

  if (cfg.input) {
    _clampNum(cfg.input, 'bufferMs', 0, 1000);
    _clampNum(cfg.input, 'holdThresholdSec', 0.02, 2);
    _clampNum(cfg.input, 'parryWindowSec', 0, 2);
    _clampNum(cfg.input, 'autoTechDelaySec', 0, 5);
  }

  if (cfg.charge) {
    _clampNum(cfg.charge, 'maxTimeSec', 0.05, 10);
    _clampNum(cfg.charge, 'moveSpeed', 0, SPEED_CAP);
    _clampNum(cfg.charge, 'airGravityScale', 0, 3);
    _clampNum(cfg.charge, 'kbMinMult', 0, 10);
    _clampNum(cfg.charge, 'kbMaxMult', 0, 10);
    _clampNum(cfg.charge, 'dmgMaxMult', 0, 10);
    _clampNum(cfg.charge, 'destructMaxMult', 0, 20);
  }

  if (cfg.director) {
    _clampNum(cfg.director, 'autoLungeSpeed', 0, SPEED_CAP);
    _clampNum(cfg.director, 'chaseSpeed', 0, SPEED_CAP);
    _clampNum(cfg.director, 'chaseMaxSec', 0, 5);
  }

  if (cfg.physics) {
    _clampNum(cfg.physics, 'maxSpeed', 100, 4000);
    _clampNum(cfg.physics, 'maxFallSpeed', 100, 4000);
    _clampNum(cfg.physics, 'launchMaxFallSpeed', 100, 4000);
  }

  const chars = cfg.characters || {};
  for (const id of Object.keys(chars)) {
    const ch = chars[id];
    if (!ch) continue;
    _clampNum(ch, 'powerMult', 0, 10);
    _clampNum(ch, 'kbMult', 0, 10);
    _clampNum(ch, 'destructMult', 0, 20);
    _clampNum(ch, 'speedMult', 0.1, 4);
    if (ch.ability) _clampNum(ch.ability, 'cooldownSec', 0, 30);
  }

  if (cfg.allKeyCharge) {
    const BK = cfg.allKeyCharge;
    _clampNum(BK, 'tapThresholdMs', 10, 500);
    _clampNum(BK, 'jMaxSec', 0.05, 5);
    _clampNum(BK, 'jGuardBreakKbMin', 0, SPEED_CAP);
    _clampNum(BK, 'jGuardBreakKbMax', 0, SPEED_CAP);
    _clampNum(BK, 'kMaxSec', 0.05, 5);
    _clampNum(BK, 'superJumpMaxSec', 0.05, 5);
    _clampNum(BK, 'meteorDashMaxSec', 0.05, 5);
    _clampNum(BK, 'meteorDashSpeed', 0, SPEED_CAP);
    _clampNum(BK, 'meteorMaxSpeed', 0, SPEED_CAP);
    _clampNum(BK, 'ironWaveMaxSec', 0.05, 5);
    _clampNum(BK, 'ironWaveKb', 0, SPEED_CAP);
    _clampNum(BK, 'throwMaxSec', 0.05, 5);
    _clampNum(BK, 'throwMinSpeed', 0, SPEED_CAP);
    _clampNum(BK, 'throwMaxSpeed', 0, SPEED_CAP);
    _clampNum(BK, 'impBowlingSpeed', 0, SPEED_CAP);
    _clampNum(BK, 'thermalMomentumSec', 0, 20);
    _clampNum(BK, 'thermalStartCharge', 0, 1);
  }

  if (cfg.breaker) {
    _clampNum(cfg.breaker, 'minRocks', 0, 30, true);
    _clampNum(cfg.breaker, 'maxRocks', 0, 40, true);
    _clampNum(cfg.breaker, 'minSpeed', 0, SPEED_CAP);
    _clampNum(cfg.breaker, 'maxSpeed', 0, SPEED_CAP);
    _clampNum(cfg.breaker, 'kbBase', 0, SPEED_CAP);
  }

  if (cfg.hyakki) {
    _clampNum(cfg.hyakki, 'maxActive', 0, 16, true);
    _clampNum(cfg.hyakki, 'maxSlots', 0, 16, true);
    _clampNum(cfg.hyakki, 'lifeSec', 0, 60);
    _clampNum(cfg.hyakki, 'giantLifeSec', 0, 60);
    _clampNum(cfg.hyakki, 'speed', 0, SPEED_CAP);
    _clampNum(cfg.hyakki, 'crowSpeed', 0, SPEED_CAP);
    _clampNum(cfg.hyakki, 'golemSpeed', 0, SPEED_CAP);
    _clampNum(cfg.hyakki, 'missileSpeed', 0, SPEED_CAP);
    _clampNum(cfg.hyakki, 'missileKb', 0, SPEED_CAP);
    _clampNum(cfg.hyakki, 'giantKb', 0, SPEED_CAP);
    if (cfg.hyakki.alleyOop) {
      _clampNum(cfg.hyakki.alleyOop, 'cooldownSec', 0, 10);
      _clampNum(cfg.hyakki.alleyOop, 'minVx', 0, SPEED_CAP);
      _clampNum(cfg.hyakki.alleyOop, 'maxVx', 0, SPEED_CAP);
    }
  }

  if (cfg.earth) {
    _clampNum(cfg.earth, 'maxPillars', 0, 24, true);
    _clampNum(cfg.earth, 'pillarLifeSec', 0, 60);
    _clampNum(cfg.earth, 'telegraphSec', 0, 5);
    _clampNum(cfg.earth, 'earthPillarWarningSec', 0, 5);
    _clampNum(cfg.earth, 'seismicSpeed', 0, SPEED_CAP);
    _clampNum(cfg.earth, 'bulldozerSpeed', 0, SPEED_CAP);
    _clampNum(cfg.earth, 'slamKb', 0, SPEED_CAP);
    if (cfg.earth.earthRocks) {
      const ER = cfg.earth.earthRocks;
      _clampNum(ER, 'maxHoverRocks', 0, 16, true);
      _clampNum(ER, 'rockHoverDuration', 0, 30);
      _clampNum(ER, 'barrageChargeSec', 0, 5);
      _clampNum(ER, 'barrageSpeed', 0, SPEED_CAP);
      _clampNum(ER, 'directPunchSpeed', 0, SPEED_CAP);
      _clampNum(ER, 'batteringRamSpeed', 0, SPEED_CAP);
      _clampNum(ER, 'rockRicochetMinSpeed', 0, SPEED_CAP);
    }
  }

  if (cfg.prism) {
    _clampNum(cfg.prism, 'prismMaxCount', 0, 10, true);
    _clampNum(cfg.prism, 'prismDurationSec', 0, 60);
    _clampNum(cfg.prism, 'prismSpeedMult', 0.1, 5);
    _clampNum(cfg.prism, 'prismSmartAimWeight', 0, 1);
    _clampNum(cfg.prism, 'prismMaxSpeed', 0, SPEED_CAP);
    _clampNum(cfg.prism, 'minLaunchSpeed', 0, SPEED_CAP);
    _clampNum(cfg.prism, 'floorSpeed', 0, SPEED_CAP);
    _clampNum(cfg.prism, 'perEntityCdSec', 0, 5);
    _clampNum(cfg.prism, 'shatterHoldSec', 0, 5);
    _clampNum(cfg.prism, 'prismShatterRadius', 0, 800);
    _clampNum(cfg.prism, 'dashStrikeKb', 0, SPEED_CAP);
    _clampNum(cfg.prism, 'shatterVx', 0, SPEED_CAP);
  }

  if (cfg.anchor) {
    _clampNum(cfg.anchor, 'anchorMaxRange', 0, 1600);
    _clampNum(cfg.anchor, 'chainSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'decisionWindowSec', 0, 5);
    _clampNum(cfg.anchor, 'whipDurationSec', 0, 10);
    _clampNum(cfg.anchor, 'whipFinishSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'anchorZipSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'anchorRipChargeSec', 0, 5);
    _clampNum(cfg.anchor, 'ripChunkSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'overheadSlamSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'skyDragVy', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'bolaHijackSpeed', 0, SPEED_CAP);
    _clampNum(cfg.anchor, 'anchorWhiffRecoverySec', 0, 5);
  }

  if (cfg.nitro) {
    _clampNum(cfg.nitro, 'nitroBoostSpeed', 0, SPEED_CAP);
    _clampNum(cfg.nitro, 'nitroBoostCap', 0, SPEED_CAP);
    _clampNum(cfg.nitro, 'nitroBlastRadius', 0, 800);
    _clampNum(cfg.nitro, 'nitroBlastKb', 0, SPEED_CAP);
    _clampNum(cfg.nitro, 'nitroGasChargeSec', 0, 5);
    _clampNum(cfg.nitro, 'nitroGasDurationSec', 0, 60);
    _clampNum(cfg.nitro, 'nitroGasMaxBuildings', 0, 10, true);
    _clampNum(cfg.nitro, 'nitroGasExplosionRadius', 0, 1000);
    _clampNum(cfg.nitro, 'nitroGasExplosionKb', 0, SPEED_CAP);
    _clampNum(cfg.nitro, 'nitroAirBoostMax', 0, 10, true);
    _clampNum(cfg.nitro, 'nitroBodyKb', 0, SPEED_CAP);
    _clampNum(cfg.nitro, 'perEntityCdSec', 0, 5);
  }

  if (cfg.wormhole) {
    _clampNum(cfg.wormhole, 'wormholeDurationSec', 0, 60);
    _clampNum(cfg.wormhole, 'wormholeCollapseHoldSec', 0, 5);
    _clampNum(cfg.wormhole, 'wormholeCollapseRadius', 0, 800);
    _clampNum(cfg.wormhole, 'wormholeCollapseKb', 0, SPEED_CAP);
    _clampNum(cfg.wormhole, 'wormholeMaxSpeed', 0, SPEED_CAP);
    _clampNum(cfg.wormhole, 'wormholeMaxTeleports', 0, 30, true);
    _clampNum(cfg.wormhole, 'perEntityCdSec', 0, 5);
  }

  if (cfg.polarity) {
    _clampNum(cfg.polarity, 'polarityPulseSpeed', 0, SPEED_CAP);
    _clampNum(cfg.polarity, 'polarityMarkSec', 0, 60);
    _clampNum(cfg.polarity, 'polarityRepelHoldSec', 0, 5);
    _clampNum(cfg.polarity, 'polarityRepelKb', 0, SPEED_CAP);
    _clampNum(cfg.polarity, 'polarityStormSpeed', 0, SPEED_CAP);
    _clampNum(cfg.polarity, 'polarityMaxSpeed', 0, SPEED_CAP);
  }

  if (cfg.colossus) {
    _clampNum(cfg.colossus, 'colossusStompRadius', 0, 800);
    _clampNum(cfg.colossus, 'colossusStompKb', 0, SPEED_CAP);
    _clampNum(cfg.colossus, 'colossusGiantHoldSec', 0, 5);
    _clampNum(cfg.colossus, 'colossusGiantDurationSec', 0, 30);
    _clampNum(cfg.colossus, 'colossusScale', 0.5, 4.0);
    _clampNum(cfg.colossus, 'colossusBatKb', 0, SPEED_CAP);
    _clampNum(cfg.colossus, 'colossusShrinkRecoverySec', 0, 5);
    _clampNum(cfg.colossus, 'colossusMaxSpeed', 0, SPEED_CAP);
  }

  if (cfg.stasis) {
    _clampNum(cfg.stasis, 'stasisDurationSec', 0, 20);
    _clampNum(cfg.stasis, 'stasisMaxRange', 0, 1600);
    _clampNum(cfg.stasis, 'beamSpeed', 0, SPEED_CAP);
    _clampNum(cfg.stasis, 'whiffRecoverySec', 0, 5);
    _clampNum(cfg.stasis, 'minLaunchSpeed', 0, SPEED_CAP);
    _clampNum(cfg.stasis, 'stasisMaxLaunchSpeed', 0, STASIS_SPEED_CAP);
    _clampNum(cfg.stasis, 'stasisPierceThresholdHits', 1, 50, true);
    _clampNum(cfg.stasis, 'manualSteerWeight', 0, 1);
    _clampNum(cfg.stasis, 'timeoutPowerRatio', 0, 2);
    _clampNum(cfg.stasis, 'timeoutWaveRadius', 0, 800);
  }
}

function buildBaseFighterConfig(charId, lv5Source) {
  const src = lv5Source || DEFAULT_LV5_CONFIG;
  const base = deepCloneConfig(src || {});
  if (charId) {
    Object.defineProperty(base, '_charId', {
      value: charId,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
  return base;
}

function resolveFighterConfig(baseConfig, modifiers) {
  const charId = baseConfig && baseConfig._charId;
  const out = deepCloneConfig(baseConfig || DEFAULT_LV5_CONFIG || {});
  _attachResolvedShortcuts(out, charId);

  const modifiedSet = new Set();
  Object.defineProperty(out, '_modifiedPaths', {
    value: modifiedSet,
    writable: true,
    enumerable: false,
    configurable: true,
  });

  if (Array.isArray(modifiers) && modifiers.length > 0) {
    for (let i = 0; i < modifiers.length; i++) {
      const m = modifiers[i];
      if (!m || typeof m !== 'object') continue;
      if (Array.isArray(m.ops)) {
        for (let j = 0; j < m.ops.length; j++) _applyOneOp(out, m.ops[j], modifiedSet);
      } else if (Array.isArray(m.modifiers)) {
        for (let j = 0; j < m.modifiers.length; j++) _applyOneOp(out, m.modifiers[j], modifiedSet);
      } else {
        _applyOneOp(out, m, modifiedSet);
      }
    }
  }

  _clampConfigSafety(out);
  return out;
}

function recomputeResolvedConfig(fighter, lv5Override) {
  if (!fighter) return null;
  const src = lv5Override
    || DEFAULT_LV5_CONFIG
    || (fighter.g && fighter.g.defaultLv5Config)
    || (fighter.g && fighter.g.tune);
  if (!DEFAULT_LV5_CONFIG && src) initDefaultLv5Config(src);

  const charId = fighter.charId || (fighter.ch && fighter.ch.id) || 'breaker';
  if (!Array.isArray(fighter.activeModifiers)) fighter.activeModifiers = [];
  fighter.baseConfig = buildBaseFighterConfig(charId, src);
  fighter.resolvedConfig = resolveFighterConfig(fighter.baseConfig, fighter.activeModifiers);
  if (fighter.resolvedConfig.characters) {
    fighter.ch = fighter.resolvedConfig.characters[charId] || fighter.resolvedConfig.characters.breaker || fighter.ch;
  }
  return fighter.resolvedConfig;
}

function getFighterConfig(fighter, g) {
  if (fighter && fighter.resolvedConfig) return fighter.resolvedConfig;
  if (fighter && fighter.g && fighter.g.tune) return recomputeResolvedConfig(fighter);
  if (g && g.tune) return g.tune;
  return DEFAULT_LV5_CONFIG;
}

function getAbilityConfig(ownerOrEntity, archKey, g) {
  if (ownerOrEntity) {
    // 1. Direct Fighter with resolvedConfig
    if (ownerOrEntity.resolvedConfig) {
      const rc = ownerOrEntity.resolvedConfig;
      if (rc[archKey]) return rc[archKey];
      if (rc.characters && rc.characters[archKey] && rc.characters[archKey].ability) {
        return rc.characters[archKey].ability;
      }
    }
    // 2. Spawned entity with snapshotted cfg (survives owner hijack/reflection safely)
    if (ownerOrEntity.cfg && typeof ownerOrEntity.cfg === 'object') {
      return ownerOrEntity.cfg;
    }
    // 3. Entity pointing to owner
    if (ownerOrEntity.owner && ownerOrEntity.owner.resolvedConfig) {
      const orc = ownerOrEntity.owner.resolvedConfig;
      if (orc[archKey]) return orc[archKey];
      if (orc.characters && orc.characters[archKey] && orc.characters[archKey].ability) {
        return orc.characters[archKey].ability;
      }
    }
  }
  const game = g || (ownerOrEntity && ownerOrEntity.g);
  const src = (game && game.tune) || DEFAULT_LV5_CONFIG;
  if (src && src.characters) {
    const key = archKey === 'earth' ? 'earthking' : archKey;
    if (src.characters[key] && src.characters[key].ability) return src.characters[key].ability;
  }
  return {};
}

// Reads a global toggle flag (e.g., trainingInfiniteChakra, regenGreyHealthOnly, jumpChargeRequiresDown, debugElapsedOverride)
// respecting per-fighter modifiers first, while preserving legacy test direct mutations on g.tune when unmodified.
function getLiveConfigFlag(fighter, g, dotPath, fallback) {
  const rc = getFighterConfig(fighter, g);
  const parts = dotPath.split('.');
  const leaf = parts[parts.length - 1];
  const isModified = rc && rc._modifiedPaths && (rc._modifiedPaths.has(dotPath) || rc._modifiedPaths.has(leaf));
  const readFrom = obj => {
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
      if (!cur || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  };
  if (isModified) {
    const v = readFrom(rc);
    return v !== undefined ? v : fallback;
  }
  const game = g || (fighter && fighter.g);
  if (game && game.tune) {
    const tv = readFrom(game.tune);
    if (tv !== undefined) return tv;
  }
  const rv = readFrom(rc);
  return rv !== undefined ? rv : fallback;
}

if (typeof globalThis !== 'undefined') {
  globalThis.DEFAULT_LV5_CONFIG = DEFAULT_LV5_CONFIG;
  globalThis.deepCloneConfig = deepCloneConfig;
  globalThis.initDefaultLv5Config = initDefaultLv5Config;
  globalThis.syncDefaultLv5FromTune = syncDefaultLv5FromTune;
  globalThis.buildBaseFighterConfig = buildBaseFighterConfig;
  globalThis.resolveFighterConfig = resolveFighterConfig;
  globalThis.recomputeResolvedConfig = recomputeResolvedConfig;
  globalThis.getFighterConfig = getFighterConfig;
  globalThis.getAbilityConfig = getAbilityConfig;
  globalThis.getLiveConfigFlag = getLiveConfigFlag;
  globalThis.BreakConfigResolver = {
    deepCloneConfig,
    initDefaultLv5Config,
    syncDefaultLv5FromTune,
    buildBaseFighterConfig,
    resolveFighterConfig,
    recomputeResolvedConfig,
    getFighterConfig,
    getAbilityConfig,
    getLiveConfigFlag,
    getDefaultLv5Config: () => DEFAULT_LV5_CONFIG,
  };
}
