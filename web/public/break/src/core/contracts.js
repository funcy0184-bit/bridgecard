// =====================================================================
// 斷界之拳 V4.3 共用合約（Track A 角色／戰鬥／輸入  ↔  Track B 場景破壞／再生／召喚／鏡頭特效）
//
// 這個檔案只放「名字、欄位、建構與驗證」，不放任何遊戲邏輯；兩邊都只能透過這裡定義的
// 事件與介面溝通，不直接呼叫對方的內部實作。改欄位＝改合約，兩個 Track 都要同意。
//
// 載入方式（跟現有 index.html 一樣是一般 <script>，不用打包工具）：
//   瀏覽器：<script src="src/core/contracts.js"></script> → 全域只多一個 V43C
//   Node 測試：vm.runInNewContext(檔案內容, sandbox) 後取 sandbox.V43C（跟瀏覽器一樣的執行方式）
// =====================================================================
(function (root) {
  'use strict';

  const VERSION = 'V4.3-IMPACT-FIRST';

  // ---------- 事件名稱（EventBus 只接受這些名字） ----------
  // 由 Track A 派發、Track B 訂閱
  const EVENTS = Object.freeze({
    IMPACT_EVENT: 'IMPACT_EVENT',           // 每次有效攻擊／投擲／撞擊
    CHARGE_TICK: 'CHARGE_TICK',             // 蓄力中每個模擬步一次
    CHARGE_BROKEN: 'CHARGE_BROKEN',         // 蓄力被打斷或被抓（浮空碎石全數墜落）
    SUMMON_REQUEST: 'SUMMON_REQUEST',       // Q／S+Q／W+Q（不打斷移動或抓握）
    GRAB_DRAG_SCRAPE: 'GRAB_DRAG_SCRAPE',   // 抓人衝刺時前方錨點碰到牆／地
    CLASH_SHOCKWAVE: 'CLASH_SHOCKWAVE',     // 拼拳平手：以雙方力量總和震壞周圍
  });

  // 每個事件的必要欄位（驗證用；多的欄位允許，少了就報錯）
  const PAYLOAD_FIELDS = Object.freeze({
    IMPACT_EVENT: ['sourceId', 'targetId', 'direction', 'baseForce', 'inheritedSpeed', 'penetration', 'hitstopFrames', 'cameraImpulse', 'battleMomentum'],
    CHARGE_TICK: ['actorId', 'chargeLevel', 'battleMomentum', 'position'],
    CHARGE_BROKEN: ['actorId', 'position'],
    SUMMON_REQUEST: ['actorId', 'type', 'origin', 'facing'],
    GRAB_DRAG_SCRAPE: ['actorId', 'victimId', 'contactPoint', 'normal', 'speed'],
    CLASH_SHOCKWAVE: ['center', 'totalForce'],
  });

  const SUMMON_TYPES = Object.freeze({ WALL: 'WALL', PLATFORM_LOW: 'PLATFORM_LOW', PLATFORM_AIR: 'PLATFORM_AIR' });

  // ---------- 場景回傳：ResolveWallCollision 的結果 ----------
  const WALL_RESULT = Object.freeze({ PENETRATE: 'PENETRATE', BOUNCE: 'BOUNCE', EMBED: 'EMBED' });

  // ---------- 雙層狀態機：主狀態與優先權（數字越小越優先） ----------
  const TIER = Object.freeze({ LOCK: 0, STUN: 1, GRAB_GUARD: 2, ATTACK: 3, FREE: 4 });
  const STATE_TIER = Object.freeze({
    // Tier 0 全域強制鎖定
    ClashFreeze: 0, Grabbed: 0, WallEmbedded: 0,
    KO: 0,                                   // 擴充：K.O. 後不再接受任何切換（規格沒列，現有遊戲需要）
    // Tier 1 受擊失控
    Hitstun: 1, LaunchFly: 1, ChargeBroken: 1, Knockdown: 1, ClashRecoil: 1,
    // Tier 2 抓投與防禦
    GrabStartup: 2, CarryOpponent: 2, CarryDashDrag: 2, Guard: 2, Dodge: 2,
    // Tier 3 攻擊與蓄力
    ChargeHold: 3, AttackNormal: 3, AttackHeavy: 3, AttackDiveSmash: 3, ThrowRelease: 3,
    // Tier 4 自由機動
    Idle: 4, Run: 4, Jump: 4, DoubleJump: 4, WallSlide: 4, WallJump: 4, AirFall: 4, Dash: 4,
  });
  const STATES = Object.freeze(Object.fromEntries(Object.keys(STATE_TIER).map(k => [k, k])));

  // 攻擊的四個階段（取消窗口規則以這個為準）
  const ATTACK_PHASE = Object.freeze({ STARTUP: 'Startup', ACTIVE: 'Active', CANCEL: 'CancelWindow', RECOVERY: 'Recovery' });

  // 隱藏戰勢三階段（沒有 UI 條，只影響倍率與場景規模）
  const MOMENTUM_STAGE = Object.freeze({ STREET: 0, DISTRICT: 1, DISASTER: 2 });

  // ---------- Track B 要提供給 Track A 的場景介面 ----------
  // Track A 只透過這些方法問場景，不碰建築內部結構。Track B 用 setSceneApi() 註冊實作；
  // 沒註冊前 Track A 用現有地形碰撞當備援，遊戲照樣能玩。
  const SCENE_API = Object.freeze({
    // 規格指定：被擊飛的人撞到牆時由場景決定結果
    //   回傳 { result: 'PENETRATE', remainingSpeed } | { result: 'BOUNCE' } | { result: 'EMBED', hostBlockId }
    resolveWallCollision: '(victim, kineticEnergy, normal) => WallResolution',
    // 補充（Track A 實作規格需要，請 Track B 確認）：
    isBlockIntact: '(hostBlockId) => boolean',                       // WallEmbedded 每幀檢查宿主牆塊還在不在
    requestDebrisPickup: '(actorId, origin, range) => DebrisHandle | null', // 空手按 E 且附近沒人時
    releaseDebris: '(debrisHandle, velocity) => void',                // 投擲殘骸
  });

  // ---------- 小工具 ----------
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const isVec = v => !!v && isNum(v.x) && isNum(v.y);
  const vec = (x, y) => Object.freeze({ x, y });
  const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return vec(x / l, y / l); };

  // ---------- 事件內容建構（所有派發都走這裡，欄位不會漏、不會拼錯） ----------
  const make = Object.freeze({
    impact: p => Object.freeze({
      sourceId: p.sourceId ?? null, targetId: p.targetId ?? null,
      direction: unit(p.direction.x, p.direction.y),
      baseForce: p.baseForce, inheritedSpeed: p.inheritedSpeed || 0, penetration: p.penetration || 0,
      hitstopFrames: p.hitstopFrames, cameraImpulse: vec(p.cameraImpulse.x, p.cameraImpulse.y),
      battleMomentum: p.battleMomentum || 0,
      ...(p.position ? { position: vec(p.position.x, p.position.y) } : {}),   // 選填：命中點
    }),
    chargeTick: p => Object.freeze({ actorId: p.actorId, chargeLevel: p.chargeLevel, battleMomentum: p.battleMomentum || 0, position: vec(p.position.x, p.position.y) }),
    chargeBroken: p => Object.freeze({ actorId: p.actorId, position: vec(p.position.x, p.position.y) }),
    summonRequest: p => Object.freeze({ actorId: p.actorId, type: p.type, origin: vec(p.origin.x, p.origin.y), facing: p.facing }),
    grabDragScrape: p => Object.freeze({ actorId: p.actorId, victimId: p.victimId, contactPoint: vec(p.contactPoint.x, p.contactPoint.y), normal: unit(p.normal.x, p.normal.y), speed: p.speed }),
    clashShockwave: p => Object.freeze({ center: vec(p.center.x, p.center.y), totalForce: p.totalForce }),
  });

  const wall = Object.freeze({
    penetrate: remainingSpeed => Object.freeze({ result: WALL_RESULT.PENETRATE, remainingSpeed }),
    bounce: () => Object.freeze({ result: WALL_RESULT.BOUNCE }),
    embed: hostBlockId => Object.freeze({ result: WALL_RESULT.EMBED, hostBlockId }),
  });

  // ---------- 驗證：回傳問題清單（空陣列＝合格） ----------
  function validate(name, p) {
    const fields = PAYLOAD_FIELDS[name];
    if (!fields) return [`未知事件 ${name}`];
    if (!p || typeof p !== 'object') return [`${name} 內容不是物件`];
    const bad = fields.filter(k => !(k in p)).map(k => `${name} 缺欄位 ${k}`);
    const num = (k, lo, hi) => { if (k in p && (!isNum(p[k]) || p[k] < lo || p[k] > hi)) bad.push(`${name}.${k} 超出範圍（${p[k]}）`); };
    const v = k => { if (k in p && !isVec(p[k])) bad.push(`${name}.${k} 不是 {x,y}`); };
    switch (name) {
      case 'IMPACT_EVENT': v('direction'); v('cameraImpulse'); num('baseForce', 0, Infinity); num('inheritedSpeed', 0, Infinity); num('penetration', 0, Infinity); num('hitstopFrames', 0, 60); num('battleMomentum', 0, 100); break;
      case 'CHARGE_TICK': num('chargeLevel', 0, 1); num('battleMomentum', 0, 100); v('position'); break;
      case 'CHARGE_BROKEN': v('position'); break;
      case 'SUMMON_REQUEST': v('origin'); if (!Object.values(SUMMON_TYPES).includes(p.type)) bad.push(`SUMMON_REQUEST.type 不合法（${p.type}）`); if (p.facing !== 1 && p.facing !== -1) bad.push(`SUMMON_REQUEST.facing 要是 1 或 -1（${p.facing}）`); break;
      case 'GRAB_DRAG_SCRAPE': v('contactPoint'); v('normal'); num('speed', 0, Infinity); break;
      case 'CLASH_SHOCKWAVE': v('center'); num('totalForce', 0, Infinity); break;
    }
    return bad;
  }
  function validateWall(r) {
    if (!r || !Object.values(WALL_RESULT).includes(r.result)) return ['ResolveWallCollision 回傳的 result 不合法'];
    if (r.result === WALL_RESULT.PENETRATE && !(isNum(r.remainingSpeed) && r.remainingSpeed >= 0)) return ['PENETRATE 要附 remainingSpeed（≥ 0）'];
    if (r.result === WALL_RESULT.EMBED && (r.hostBlockId === undefined || r.hostBlockId === null)) return ['EMBED 要附 hostBlockId'];
    return [];
  }

  // ---------- 調校檔：config/v43-tuning.json 的必要鍵（少一個就不開打，避免默默用到預設值） ----------
  const TUNING_KEYS = Object.freeze({
    impact: ['baseForce', 'hitstopFrames', 'cameraShake', 'wallKineticDecay', 'wallBreakThreshold'],
    mobility: ['moveSpeedMultiplier', 'momentumInheritance', 'inputBufferMs'],
    chargeAndGrab: ['maxChargeMultiplier', 'carryDurationSec', 'carryExtendedDurationSec', 'wallEmbedMaxSec', 'grabStartupFrames', 'grabImmunitySec'],
    worldAndSummon: ['regenDelaySec', 'maxSummonedWallsPerPlayer', 'freshWallFragileSec'],
    clash: ['freezeDurationSec'],
  });
  function validateTuning(t) {
    const bad = [];
    if (!t || t.version !== VERSION) bad.push(`version 要是 ${VERSION}（目前 ${t && t.version}）`);
    for (const [sec, keys] of Object.entries(TUNING_KEYS)) for (const k of keys) if (!t || !t[sec] || !isNum(t[sec][k])) bad.push(`缺數值 ${sec}.${k}`);
    return bad;
  }

  const api = Object.freeze({
    VERSION, EVENTS, PAYLOAD_FIELDS, SUMMON_TYPES, WALL_RESULT, TIER, STATE_TIER, STATES, ATTACK_PHASE, MOMENTUM_STAGE,
    SCENE_API, TUNING_KEYS, make, wall, validate, validateWall, validateTuning,
  });
  root.V43C = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
