// =====================================================================
// 斷界之拳 V4.4 統一主合約（Track A 邏輯／物理／狀態機／AI  ↔  Track B 作畫級角色、城市破壞、VFX／鏡頭）
//
// 只放「名字、欄位、建構與驗證」，不放遊戲邏輯。兩邊只透過這裡定義的事件、渲染狀態與場景介面溝通。
// V4.3 合約（src/core/contracts.js，全域 V43C）的事件、欄位與牆面回傳格式全部沿用；這裡只加 V4.4 新的：
//   1. CharacterRenderState（21 個欄位）＋ 31 個 CharacterAnimState
//   2. 新事件 SHOCKWAVE_SPAWN、FINISHER_TRIGGER（EventBus 改用 V44 驗證）
//   3. 場景橋接介面 IWorldPhysicsBridge（7 個方法）＋ 渲染插槽 registerCharacterRenderer／registerVfxRenderer
//   4. V4.4 主狀態表（Dash → DashOmni，新增 AttackUpLight、AttackUpHeavy）
//   5. config/v44-master-tuning.json 的必要鍵
// 單位跟 V4.3 一樣：Y 向下、px／秒、秒；position／direction／velocity 都是 {x,y}；chargeLevel、battleMomentum、damageLevel 都是 0～1
//
// 載入：一般 <script>，要在 contracts.js 之後 → 全域多一個 V44；Node 測試用 vm 先跑 contracts.js 再跑這支
// =====================================================================
(function (root) {
  'use strict';
  const B = root.V43C;
  if (!B) throw new Error('v44-master-contract.js 要在 contracts.js（V43C）之後載入');

  const VERSION = 'V4.4-UNIFIED-MASTER';
  const CONTRACT_REV = 1;
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const isVec = v => !!v && isNum(v.x) && isNum(v.y);
  const vec = (x, y) => Object.freeze({ x, y });
  const unit = (x, y) => { const l = Math.hypot(x, y); return l ? vec(x / l, y / l) : vec(1, 0); };
  const opt = (k, v) => (v === undefined || v === null ? {} : { [k]: v });
  const enumOf = list => Object.freeze(Object.fromEntries(list.map(k => [k, k])));

  // ---------- 1. 角色渲染狀態 ----------
  // 31 個動畫狀態（規格寫 30 個，實際列了 31 個；全部收）。Track B 只看這個畫角色，不看 Track A 內部狀態
  const ANIM_STATES = enumOf([
    'IDLE', 'RUN', 'JUMP_RISE', 'JUMP_FALL', 'DOUBLE_JUMP', 'WALL_SLIDE', 'DASH_OMNI',
    'ATTACK_LIGHT', 'ATTACK_HEAVY', 'ATTACK_UP_LIGHT', 'ATTACK_UP_HEAVY', 'ATTACK_DIVE_SMASH',
    'CHARGE_HOLD', 'CHARGE_BROKEN', 'GUARD', 'DODGE',
    'GRAB_STARTUP', 'CARRY_MOVE', 'CARRY_DASH_DRAG', 'THROW_RELEASE',
    'HITSTUN', 'LAUNCH_FLY', 'WALL_EMBEDDED', 'GRABBED', 'KNOCKDOWN',
    'CLASH_IDLE', 'CLASH_TELL_POWER', 'CLASH_TELL_SPEED', 'CLASH_TELL_COUNTER', 'CLASH_WIN_PUSH', 'CLASH_LOSE_STAGGER',
  ]);
  const RENDER_STATE_FIELDS = Object.freeze([
    'id', 'x', 'y', 'vx', 'vy', 'facing', 'aimAngle', 'animState', 'stateTime', 'stateNormalized',
    'chargeLevel', 'damageLevel', 'isHitstop', 'hitstopTier', 'hitstopJitter', 'squashX', 'squashY',
    'battleMomentum', 'clashRound', 'clashAdvantage', 'clashTell',
  ]);
  // 頓幀層（給畫面決定抖動、定格強度）；NONE＝沒有頓幀
  const HITSTOP_TIER = enumOf(['NONE', 'LIGHT', 'HEAVY', 'CHARGE_MID', 'CHARGE_FULL', 'FINISHER']);

  // ---------- 拼拳（RPS） ----------
  // K＝POWER 剛拳、J＝SPEED 破勢、L＝COUNTER 化勁；K 贏 J、J 贏 L、L 贏 K
  const CLASH_TELL = enumOf(['POWER', 'SPEED', 'COUNTER']);
  const CLASH_BEATS = Object.freeze({ POWER: 'SPEED', SPEED: 'COUNTER', COUNTER: 'POWER' });
  const CLASH_INPUT = Object.freeze({ heavy: 'POWER', light: 'SPEED', block: 'COUNTER' });
  // 回傳 1＝a 贏、-1＝b 贏、0＝平手（同招，或兩邊都沒選）；只有一方選＝有選的贏
  function clashOutcome(a, b) {
    if (a === b) return 0;
    if (!a) return -1;
    if (!b) return 1;
    return CLASH_BEATS[a] === b ? 1 : -1;
  }

  // ---------- 衝擊波、終結 ----------
  const SHOCKWAVE_TIER = enumOf(['MEDIUM', 'HEAVY']);
  const FINISHER_KIND = enumOf(['CLASH_DECISIVE', 'CRITICAL_CHARGE', 'CRITICAL_DUNK', 'CRITICAL_CLASH']);
  const MATCH_MODE = enumOf(['SANDBOX', 'CRITICAL']);   // 無限沙盒／臨界擊潰
  const AI_MODE = enumOf(['DUMMY', 'BRAWLER', 'PHANTOM']);   // 木樁沙盒型／熱血對轟型／立體鬼魅型

  // ---------- 2. 事件 ----------
  const NEW_EVENTS = Object.freeze({
    SHOCKWAVE_SPAWN: 'SHOCKWAVE_SPAWN',     // 放開 K（chargeLevel ≥ 0.5）發出實體衝擊波
    FINISHER_TRIGGER: 'FINISHER_TRIGGER',   // 拼拳決勝、臨界終結：20 幀作畫級抽幀＋轟飛穿牆
  });
  const EVENTS = Object.freeze({ ...B.EVENTS, ...NEW_EVENTS });
  const SCENE_EVENTS = B.SCENE_EVENTS;
  const ALL_EVENTS = Object.freeze({ ...EVENTS, ...SCENE_EVENTS });
  const EVENT_ORIGIN = Object.freeze({ ...B.EVENT_ORIGIN, SHOCKWAVE_SPAWN: 'A', FINISHER_TRIGGER: 'A' });
  const PAYLOAD_FIELDS = Object.freeze({
    ...B.PAYLOAD_FIELDS,
    SHOCKWAVE_SPAWN: ['sourceId', 'shockwaveId', 'tier', 'position', 'direction', 'speed', 'baseForce', 'radius', 'maxRange', 'chargeLevel'],
    FINISHER_TRIGGER: ['sourceId', 'targetId', 'kind', 'position', 'direction', 'baseForce', 'hitstopFrames'],
  });
  const OPTIONAL_FIELDS = Object.freeze({
    ...B.OPTIONAL_FIELDS,
    SHOCKWAVE_SPAWN: ['pierceBlocks', 'battleMomentum'],
    FINISHER_TRIGGER: ['eventId', 'battleMomentum'],
  });
  function validate(name, p) {
    if (!(name in NEW_EVENTS)) return B.validate(name, p);
    if (!p || typeof p !== 'object') return [`${name} 內容不是物件`];
    const bad = PAYLOAD_FIELDS[name].filter(k => !(k in p)).map(k => `${name} 缺欄位 ${k}`);
    const has = k => k in p && p[k] !== undefined;
    const num = (k, lo, hi) => { if (has(k) && (!isNum(p[k]) || p[k] < lo || p[k] > hi)) bad.push(`${name}.${k} 超出範圍（${p[k]}）`); };
    const v = k => { if (has(k) && !isVec(p[k])) bad.push(`${name}.${k} 不是 {x,y}`); };
    const oneOf = (k, list) => { if (has(k) && !list.includes(p[k])) bad.push(`${name}.${k} 不合法（${p[k]}）`); };
    if (name === 'SHOCKWAVE_SPAWN') {
      oneOf('tier', Object.values(SHOCKWAVE_TIER)); v('position'); v('direction');
      num('speed', 0, Infinity); num('baseForce', 0, Infinity); num('radius', 0, Infinity); num('maxRange', 0, Infinity);
      num('chargeLevel', 0, 1); num('pierceBlocks', 0, Infinity); num('battleMomentum', 0, 1);
    } else {
      oneOf('kind', Object.values(FINISHER_KIND)); v('position'); v('direction');
      num('baseForce', 0, Infinity); num('hitstopFrames', 0, 60); num('battleMomentum', 0, 1);
    }
    return bad;
  }

  // ---------- 3. 場景橋接介面 IWorldPhysicsBridge ----------
  // Track A 只透過這 7 個方法問場景；沒接上 Track B 之前用 src/combat/world-bridge.js 的 GridWorldBridge（包住現有格子世界）
  const WORLD_BRIDGE = Object.freeze({
    resolveWallCollision: '(entity, kineticEnergy, normal{x,y}, hostBlockId?) => WallResolution（格式同 V43C.wall）',
    checkPlatformGround: '(rect{x,y,w,h}) => { y, hostBlockId } | null    // 腳下最近的可站表面',
    raycastSafeRelease: '(from{x,y}, to{x,y}, size{w,h}) => { x, y, blocked }  // 抓投放人：from／to 為腳底中心，回傳最後一個不在牆裡的點',
    queryNearestDebris: '(actor, battleMomentum0to1) => { debrisId, x, y, mass } | null',
    pickupDebris: '(debrisId, holderId) => boolean',
    spawnThrownDebris: '(debrisId, holderId, velocity{x,y}) => boolean   // 牆內放手會回 false',
    isBlockAlive: '(hostBlockId, revision?) => boolean   // 嵌牆宿主還在不在',
  });
  const WORLD_BRIDGE_METHODS = Object.freeze(Object.keys(WORLD_BRIDGE));
  function validateBridge(b) {
    if (!b || typeof b !== 'object') return ['場景橋接不是物件'];
    return WORLD_BRIDGE_METHODS.filter(k => typeof b[k] !== 'function').map(k => `場景橋接缺方法 ${k}`);
  }

  // ---------- 渲染插槽 ----------
  // fn(ctx, renderState, view)：view＝{ x0, y0, scale, time, fighter }；回傳 true＝畫好了（不畫預設骨架）
  // 沒註冊或回傳 false＝用現在的程序骨架角色（佔位）；特效插槽每畫面呼叫一次 fn(ctx, view)
  const slots = { character: null, vfx: null };
  function registerCharacterRenderer(fn) { if (fn !== null && typeof fn !== 'function') throw new Error('registerCharacterRenderer 要給函式或 null'); slots.character = fn; }
  function registerVfxRenderer(fn) { if (fn !== null && typeof fn !== 'function') throw new Error('registerVfxRenderer 要給函式或 null'); slots.vfx = fn; }

  // ---------- 4. 主狀態表（Tier 數字越小越優先） ----------
  const TIER = B.TIER;
  const STATE_TIER = Object.freeze({
    ClashFreeze: 0, Grabbed: 0, WallEmbedded: 0, KO: 0,
    Hitstun: 1, LaunchFly: 1, ChargeBroken: 1, Knockdown: 1, ClashRecoil: 1,
    GrabStartup: 2, CarryOpponent: 2, CarryDashDrag: 2, Guard: 2, Dodge: 2,
    ChargeHold: 3, AttackNormal: 3, AttackHeavy: 3, AttackUpLight: 3, AttackUpHeavy: 3, AttackDiveSmash: 3, ThrowRelease: 3,
    Idle: 4, Run: 4, Jump: 4, DoubleJump: 4, WallSlide: 4, WallJump: 4, AirFall: 4, DashOmni: 4,
  });
  const STATES = enumOf(Object.keys(STATE_TIER));

  // ---------- 建構 ----------
  const make = Object.freeze({
    ...B.make,
    shockwaveSpawn: p => Object.freeze({
      sourceId: p.sourceId, shockwaveId: p.shockwaveId, tier: p.tier, position: vec(p.position.x, p.position.y),
      direction: unit(p.direction.x, p.direction.y), speed: p.speed, baseForce: p.baseForce, radius: p.radius, maxRange: p.maxRange,
      chargeLevel: p.chargeLevel, pierceBlocks: p.pierceBlocks || 0, battleMomentum: p.battleMomentum || 0,
    }),
    finisherTrigger: p => Object.freeze({
      sourceId: p.sourceId, targetId: p.targetId, kind: p.kind, position: vec(p.position.x, p.position.y),
      direction: unit(p.direction.x, p.direction.y), baseForce: p.baseForce, hitstopFrames: p.hitstopFrames,
      ...opt('eventId', p.eventId), battleMomentum: p.battleMomentum || 0,
    }),
    // 角色渲染狀態：一次給齊 21 個欄位（沒給的用中性值），凍結後交給畫面
    renderState: p => Object.freeze({
      id: p.id, x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, facing: p.facing < 0 ? -1 : 1, aimAngle: p.aimAngle || 0,
      animState: p.animState, stateTime: p.stateTime || 0, stateNormalized: p.stateNormalized || 0,
      chargeLevel: p.chargeLevel || 0, damageLevel: p.damageLevel || 0,
      isHitstop: !!p.isHitstop, hitstopTier: p.hitstopTier || HITSTOP_TIER.NONE, hitstopJitter: p.hitstopJitter || 0,
      squashX: p.squashX ?? 1, squashY: p.squashY ?? 1, battleMomentum: p.battleMomentum || 0,
      clashRound: p.clashRound || 0, clashAdvantage: p.clashAdvantage || 0, clashTell: p.clashTell ?? null,
    }),
  });
  function validateRenderState(s) {
    if (!s || typeof s !== 'object') return ['CharacterRenderState 不是物件'];
    const bad = RENDER_STATE_FIELDS.filter(k => !(k in s)).map(k => `CharacterRenderState 缺欄位 ${k}`);
    const num = (k, lo = -Infinity, hi = Infinity) => { if (k in s && (!isNum(s[k]) || s[k] < lo || s[k] > hi)) bad.push(`CharacterRenderState.${k} 不合法（${s[k]}）`); };
    for (const k of ['x', 'y', 'vx', 'vy', 'aimAngle', 'stateTime', 'hitstopJitter', 'squashX', 'squashY']) num(k);
    for (const k of ['stateNormalized', 'chargeLevel', 'damageLevel', 'battleMomentum']) num(k, 0, 1);
    num('clashRound', 0, 3); num('clashAdvantage', -2, 2);
    if ('facing' in s && s.facing !== 1 && s.facing !== -1) bad.push('CharacterRenderState.facing 要是 1 或 -1');
    if ('animState' in s && !(s.animState in ANIM_STATES)) bad.push(`CharacterRenderState.animState 不合法（${s.animState}）`);
    if ('hitstopTier' in s && !(s.hitstopTier in HITSTOP_TIER)) bad.push(`CharacterRenderState.hitstopTier 不合法（${s.hitstopTier}）`);
    if ('isHitstop' in s && typeof s.isHitstop !== 'boolean') bad.push('CharacterRenderState.isHitstop 要是 true／false');
    if ('clashTell' in s && s.clashTell !== null && !(s.clashTell in CLASH_TELL)) bad.push(`CharacterRenderState.clashTell 不合法（${s.clashTell}）`);
    return bad;
  }

  // ---------- 5. 調校檔 config/v44-master-tuning.json 的必要鍵（少一個就不開打） ----------
  // trackA 區段由 Track A 各模組自己驗證（Tuning.validators）；trackB 區段由 Track B 自己驗證
  const TUNING_KEYS = Object.freeze({
    impact: ['baseForce', 'cameraShake', 'wallKineticDecay', 'wallBreakThreshold'],
    'impact.hitstopFrames': ['light', 'heavy', 'chargeMid', 'finisherMax'],
    mobility: ['moveSpeedMultiplier', 'momentumInheritance', 'inputBufferMs', 'coyoteTimeMs', 'jumpBufferMs', 'upAttackLightLift', 'upAttackHeavyLift', 'upAttackApexHangSec'],
    chargeAndShockwave: ['chargeHoldThresholdSec', 'maxChargeMultiplier', 'shockwaveMidThreshold', 'shockwaveHeavyThreshold'],
    grabAndEmbed: ['grabStartupFrames', 'carryDurationSec', 'carryExtendedDurationSec', 'grabImmunitySec', 'wallEmbedMaxSec'],
    clashRps: ['maxRounds', 'winAdvantageTarget', 'feintAllowWindowSec'],
    worldAndSummon: ['regenDelaySec', 'maxSummonedWallsPerPlayer', 'freshWallFragileSec', 'pillarCollapseWarningSec'],
  });
  function validateTuning(t) {
    const bad = [];
    if (!t || t.version !== VERSION) bad.push(`version 要是 ${VERSION}（目前 ${t && t.version}）`);
    const at = path => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), t);
    for (const [sec, keys] of Object.entries(TUNING_KEYS)) for (const k of keys) if (!isNum(at(`${sec}.${k}`))) bad.push(`缺數值 ${sec}.${k}`);
    const r = t && t.clashRps, w = r && r.roundWindowsSec;
    if (!Array.isArray(w) || !w.every(x => isNum(x) && x > 0)) bad.push('clashRps.roundWindowsSec 要是正數陣列');
    else if (r && isNum(r.maxRounds) && w.length < r.maxRounds) bad.push(`clashRps.roundWindowsSec 至少要 ${r.maxRounds} 個`);
    const c = t && t.chargeAndShockwave;
    if (c && isNum(c.shockwaveMidThreshold) && isNum(c.shockwaveHeavyThreshold) && !(c.shockwaveMidThreshold < c.shockwaveHeavyThreshold)) bad.push('chargeAndShockwave.shockwaveMidThreshold 要小於 shockwaveHeavyThreshold');
    const h = t && t.impact && t.impact.hitstopFrames;
    if (h && [h.light, h.heavy, h.chargeMid, h.finisherMax].every(isNum) && !(h.light <= h.heavy && h.heavy <= h.chargeMid && h.chargeMid <= h.finisherMax)) bad.push('impact.hitstopFrames 要 light ≤ heavy ≤ chargeMid ≤ finisherMax');
    return bad;
  }

  root.V44 = Object.freeze({
    VERSION, CONTRACT_REV, V43C: B,
    ANIM_STATES, RENDER_STATE_FIELDS, HITSTOP_TIER, CLASH_TELL, CLASH_BEATS, CLASH_INPUT, clashOutcome,
    SHOCKWAVE_TIER, FINISHER_KIND, MATCH_MODE, AI_MODE,
    EVENTS, SCENE_EVENTS, ALL_EVENTS, EVENT_ORIGIN, PAYLOAD_FIELDS, OPTIONAL_FIELDS,
    SUMMON_TYPES: B.SUMMON_TYPES, WALL_RESULT: B.WALL_RESULT, ATTACK_PHASE: B.ATTACK_PHASE, MOMENTUM_STAGE: B.MOMENTUM_STAGE, wall: B.wall,
    TIER, STATE_TIER, STATES,
    WORLD_BRIDGE, WORLD_BRIDGE_METHODS, validateBridge,
    registerCharacterRenderer, registerVfxRenderer, get characterRenderer() { return slots.character; }, get vfxRenderer() { return slots.vfx; },
    make, validate, validateRenderState, validateWall: B.validateWall, TUNING_KEYS, validateTuning,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
