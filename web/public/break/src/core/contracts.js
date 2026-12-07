// =====================================================================
// 斷界之拳 V4.3 共用合約（Track A 角色／戰鬥／輸入  ↔  Track B 場景破壞／再生／召喚／鏡頭特效）
//
// 這個檔案只放「名字、欄位、建構與驗證」，不放任何遊戲邏輯；兩邊都只能透過這裡定義的
// 事件與介面溝通，不直接呼叫對方的內部實作。改欄位＝改合約，兩個 Track 都要同意。
//
// 合約第 2 版（CONTRACT_REV 2）：欄位名稱對齊 Track B 已實作並測試的 src/world/CONTRACT.md（a5dabad）
//   - 事件裡的 battleMomentum、chargeLevel 一律 0～1（Track A 內部戰勢是 0～100，送出前除以 100）
//   - 座標 Y 向下、速度 px/s、時間秒；position／direction／velocity 都是 {x,y}
//   - 必要欄位＝接收方一定要有的；Track A 用 make.* 建構時會把選填欄位也一起填好
//
// 載入方式（跟現有 index.html 一樣是一般 <script>，不用打包工具）：
//   瀏覽器：<script src="src/core/contracts.js"></script> → 全域只多一個 V43C
//   Node 測試：vm.runInNewContext(檔案內容, sandbox) 後取 sandbox.V43C（跟瀏覽器一樣的執行方式）
// =====================================================================
(function (root) {
  'use strict';

  const VERSION = 'V4.3-IMPACT-FIRST';
  const CONTRACT_REV = 2;

  // ---------- 事件名稱（EventBus 只接受這些名字） ----------
  // Track A 派發、Track B 訂閱
  const EVENTS = Object.freeze({
    IMPACT_EVENT: 'IMPACT_EVENT',           // 每次有效攻擊／投擲／撞擊
    CHARGE_TICK: 'CHARGE_TICK',             // 蓄力中每個模擬步一次
    CHARGE_BROKEN: 'CHARGE_BROKEN',         // 蓄力被打斷或被抓（浮空碎石全數墜落）
    SUMMON_REQUEST: 'SUMMON_REQUEST',       // Q／S+Q／W+Q（不打斷移動或抓握）
    GRAB_DRAG_SCRAPE: 'GRAB_DRAG_SCRAPE',   // 抓人衝刺時前方錨點碰到牆／地，每步一次
    CLASH_SHOCKWAVE: 'CLASH_SHOCKWAVE',     // 拼拳平手：以雙方力量總和震壞周圍
    DEBRIS_STRIKE: 'DEBRIS_STRIKE',         // 打到飛來的殘骸／加速自己丟出的殘骸
  });
  // Track B 派發（Track A 訂閱，或 Track B 自己內部在同一條 bus 上用）
  const SCENE_EVENTS = Object.freeze({
    WALL_COLLISION_RESOLVED: 'WALL_COLLISION_RESOLVED', // 撞擊打到牆的結果
    BLOCK_INVALIDATED: 'BLOCK_INVALIDATED',             // 牆塊被打掉：嵌牆、站立引用要解除
    BLOCK_RESTORED: 'BLOCK_RESTORED',                   // 牆塊再生完成
    ENTITY_IMPULSE_REQUEST: 'ENTITY_IMPULSE_REQUEST',   // 低平台起跳、蓄力風壓：請角色端加速度
    DEBRIS_CONTACT: 'DEBRIS_CONTACT',                   // 殘骸撞到角色：由角色端判格擋／閃避／傷害
    SUMMON_ACCEPTED: 'SUMMON_ACCEPTED',
    SUMMON_REJECTED: 'SUMMON_REJECTED',
    DEBRIS_SHATTERED: 'DEBRIS_SHATTERED',               // 殘骸碎掉：手上拿的引用失效
    BLOCK_BROKEN: 'BLOCK_BROKEN',                       // Track B 內部（產生殘骸、特效）
    DEBRIS_LANDED: 'DEBRIS_LANDED',                     // Track B 內部（落地特效）
  });
  const ALL_EVENTS = Object.freeze({ ...EVENTS, ...SCENE_EVENTS });
  // 誰發的：A＝角色端（內容不合格就不送出）；B＝場景端（內容不合格只記錄，照樣送出，避免擋到場景內部流程）
  const EVENT_ORIGIN = Object.freeze(Object.fromEntries([
    ...Object.keys(EVENTS).map(k => [k, 'A']), ...Object.keys(SCENE_EVENTS).map(k => [k, 'B'])]));

  // 每個事件的必要欄位（多的欄位允許，少了就報錯）
  const PAYLOAD_FIELDS = Object.freeze({
    IMPACT_EVENT: ['sourceId', 'position', 'direction', 'baseForce'],
    CHARGE_TICK: ['sourceId', 'position', 'chargeLevel', 'battleMomentum'],
    CHARGE_BROKEN: ['sourceId'],
    SUMMON_REQUEST: ['sourceId', 'kind'],
    GRAB_DRAG_SCRAPE: ['sourceId', 'position', 'direction', 'dt'],
    CLASH_SHOCKWAVE: ['position', 'totalForce'],
    DEBRIS_STRIKE: ['sourceId', 'debrisId', 'direction', 'baseForce'],
    WALL_COLLISION_RESOLVED: ['kind', 'kineticEnergy', 'velocity'],
    BLOCK_INVALIDATED: ['hostBlockId', 'revision'],
    BLOCK_RESTORED: ['hostBlockId', 'revision'],
    ENTITY_IMPULSE_REQUEST: ['entityId', 'velocity', 'reason'],
    DEBRIS_CONTACT: ['entityId', 'debrisId', 'sourceId', 'position', 'direction', 'baseForce'],
    SUMMON_ACCEPTED: ['requestId', 'sourceId', 'summonId'],
    SUMMON_REJECTED: ['requestId', 'reason'],
    DEBRIS_SHATTERED: ['debrisId', 'position'],
    BLOCK_BROKEN: ['block', 'event'],
    DEBRIS_LANDED: ['position', 'direction', 'baseForce'],
  });
  // 選填欄位（有附就檢查型別）：Track A 送出的事件一律會附上
  const OPTIONAL_FIELDS = Object.freeze({
    IMPACT_EVENT: ['eventId', 'entityId', 'inheritedSpeed', 'penetration', 'hitstopFrames', 'cameraImpulse', 'battleMomentum'],
    CHARGE_BROKEN: ['position'],
    SUMMON_REQUEST: ['requestId'],
    GRAB_DRAG_SCRAPE: ['entityId', 'speed'],
    CLASH_SHOCKWAVE: ['eventId', 'direction'],
  });

  const SUMMON_TYPES = Object.freeze({ WALL: 'WALL', PLATFORM_LOW: 'PLATFORM_LOW', PLATFORM_AIR: 'PLATFORM_AIR' });
  const SUMMON_REJECT = Object.freeze({ INVALID: 'INVALID', INTERVAL: 'INTERVAL', OCCUPIED: 'OCCUPIED' });

  // ---------- 場景回傳：ResolveWallCollision 的結果（kind） ----------
  //   CLEAR＝那裡其實沒牆；STOP＝能量太低、停住不破壞；EMBED＝嵌進牆；BOUNCE＝反彈；PENETRATE＝打穿
  const WALL_RESULT = Object.freeze({ CLEAR: 'CLEAR', STOP: 'STOP', EMBED: 'EMBED', BOUNCE: 'BOUNCE', PENETRATE: 'PENETRATE' });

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

  // ---------- Track B 提供給 Track A 的場景介面（以 Track B 實作為準：src/world/track-b.js） ----------
  // Track A 只透過這些方法問場景，不碰建築內部結構；沒接上 Track B 之前用現有地形碰撞當備援
  const SCENE_API = Object.freeze({
    resolveWallCollision: 'world.ResolveWallCollision(entity, kineticEnergy, normal, hostBlockId?) => WallResolution',
    sweep: 'world.city.sweep(body, displacement) => { time, normal, block } | null',   // 高速角色連續碰撞
    query: 'world.city.query(rect) => Block[]',
    platforms: 'world.debris.platforms(rect) => Debris[]',
    debrisNearest: 'world.debris.nearest(actor, battleMomentum0to1) => Debris | null', // 空手按 E 且附近沒人時
    debrisAcquire: 'world.debris.acquire(debrisId, holderId) => boolean',
    debrisMoveHeld: 'world.debris.moveHeld(debrisId, holderId, rect) => boolean',
    debrisRelease: 'world.debris.release(debrisId, holderId, velocity) => boolean',     // 牆內放手會回 false
    // 嵌牆宿主被打掉：訂閱 BLOCK_INVALIDATED（hostBlockId＋revision），不另外輪詢
  });

  // ---------- 小工具 ----------
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const isVec = v => !!v && isNum(v.x) && isNum(v.y);
  const vec = (x, y) => Object.freeze({ x, y });
  const unit = (x, y) => { const l = Math.hypot(x, y); return l ? vec(x / l, y / l) : vec(1, 0); };
  const opt = (k, v) => (v === undefined || v === null ? {} : { [k]: v });

  // ---------- 事件內容建構（Track A 的派發都走這裡，欄位不會漏、不會拼錯） ----------
  const make = Object.freeze({
    impact: p => Object.freeze({
      sourceId: p.sourceId ?? null, position: vec(p.position.x, p.position.y),
      direction: unit(p.direction.x, p.direction.y), baseForce: p.baseForce,
      ...opt('eventId', p.eventId), ...opt('entityId', p.entityId),
      inheritedSpeed: p.inheritedSpeed || 0, penetration: p.penetration || 0, hitstopFrames: p.hitstopFrames || 0,
      cameraImpulse: p.cameraImpulse ? vec(p.cameraImpulse.x, p.cameraImpulse.y) : vec(0, 0),
      battleMomentum: p.battleMomentum || 0,
    }),
    chargeTick: p => Object.freeze({ sourceId: p.sourceId, position: vec(p.position.x, p.position.y), chargeLevel: p.chargeLevel, battleMomentum: p.battleMomentum || 0 }),
    chargeBroken: p => Object.freeze({ sourceId: p.sourceId, ...(p.position ? { position: vec(p.position.x, p.position.y) } : {}) }),
    summonRequest: p => Object.freeze({ sourceId: p.sourceId, kind: p.kind, ...opt('requestId', p.requestId) }),
    grabDragScrape: p => Object.freeze({ sourceId: p.sourceId, position: vec(p.position.x, p.position.y), direction: unit(p.direction.x, p.direction.y), dt: p.dt, ...opt('entityId', p.entityId), ...opt('speed', p.speed) }),
    clashShockwave: p => Object.freeze({ position: vec(p.position.x, p.position.y), totalForce: p.totalForce, ...opt('eventId', p.eventId), ...(p.direction ? { direction: unit(p.direction.x, p.direction.y) } : {}) }),
    debrisStrike: p => Object.freeze({ sourceId: p.sourceId, debrisId: p.debrisId, direction: unit(p.direction.x, p.direction.y), baseForce: p.baseForce }),
  });

  // 場景回傳的建構（Track A 的灰盒測試用假場景也走這裡，格式跟 Track B 一樣）
  const wall = Object.freeze({
    clear: (kineticEnergy, velocity) => Object.freeze({ kind: WALL_RESULT.CLEAR, kineticEnergy, velocity: vec(velocity.x, velocity.y) }),
    stop: () => Object.freeze({ kind: WALL_RESULT.STOP, kineticEnergy: 0, velocity: vec(0, 0) }),
    bounce: (hostBlockId, kineticEnergy, velocity) => Object.freeze({ kind: WALL_RESULT.BOUNCE, hostBlockId, kineticEnergy, velocity: vec(velocity.x, velocity.y) }),
    penetrate: (hostBlockId, kineticEnergy, velocity) => Object.freeze({ kind: WALL_RESULT.PENETRATE, hostBlockId, kineticEnergy, velocity: vec(velocity.x, velocity.y) }),
    embed: (hostBlockId, revision, maxDuration) => Object.freeze({ kind: WALL_RESULT.EMBED, hostBlockId, revision, maxDuration, kineticEnergy: 0, velocity: vec(0, 0) }),
  });

  // ---------- 驗證：回傳問題清單（空陣列＝合格） ----------
  function validate(name, p) {
    const fields = PAYLOAD_FIELDS[name];
    if (!fields) return [`未知事件 ${name}`];
    if (!p || typeof p !== 'object') return [`${name} 內容不是物件`];
    const bad = fields.filter(k => !(k in p)).map(k => `${name} 缺欄位 ${k}`);
    const has = k => k in p && p[k] !== undefined;
    const num = (k, lo, hi) => { if (has(k) && (!isNum(p[k]) || p[k] < lo || p[k] > hi)) bad.push(`${name}.${k} 超出範圍（${p[k]}）`); };
    const v = k => { if (has(k) && !isVec(p[k])) bad.push(`${name}.${k} 不是 {x,y}`); };
    const oneOf = (k, list) => { if (has(k) && !list.includes(p[k])) bad.push(`${name}.${k} 不合法（${p[k]}）`); };
    switch (name) {
      case 'IMPACT_EVENT': v('position'); v('direction'); v('cameraImpulse'); num('baseForce', 0, Infinity); num('inheritedSpeed', 0, Infinity); num('penetration', 0, Infinity); num('hitstopFrames', 0, 60); num('battleMomentum', 0, 1); break;
      case 'CHARGE_TICK': v('position'); num('chargeLevel', 0, 1); num('battleMomentum', 0, 1); break;
      case 'CHARGE_BROKEN': v('position'); break;
      case 'SUMMON_REQUEST': oneOf('kind', Object.values(SUMMON_TYPES)); break;
      case 'GRAB_DRAG_SCRAPE': v('position'); v('direction'); num('dt', 0, 1); num('speed', 0, Infinity); break;
      case 'CLASH_SHOCKWAVE': v('position'); v('direction'); num('totalForce', 0, Infinity); break;
      case 'DEBRIS_STRIKE': v('direction'); num('baseForce', 0, Infinity); break;
      case 'WALL_COLLISION_RESOLVED': oneOf('kind', Object.values(WALL_RESULT)); num('kineticEnergy', 0, Infinity); v('velocity'); break;
      case 'ENTITY_IMPULSE_REQUEST': v('velocity'); break;
      case 'DEBRIS_CONTACT': v('position'); v('direction'); num('baseForce', 0, Infinity); break;
      case 'SUMMON_REJECTED': oneOf('reason', Object.values(SUMMON_REJECT)); break;
      case 'DEBRIS_SHATTERED': case 'DEBRIS_LANDED': v('position'); break;
    }
    return bad;
  }
  function validateWall(r) {
    if (!r || !Object.values(WALL_RESULT).includes(r.kind)) return ['ResolveWallCollision 回傳的 kind 不合法'];
    const bad = [];
    if (!(isNum(r.kineticEnergy) && r.kineticEnergy >= 0)) bad.push(`${r.kind} 要附 kineticEnergy（≥ 0）`);
    if (!isVec(r.velocity)) bad.push(`${r.kind} 要附 velocity {x,y}`);
    if ([WALL_RESULT.EMBED, WALL_RESULT.BOUNCE, WALL_RESULT.PENETRATE].includes(r.kind) && (r.hostBlockId === undefined || r.hostBlockId === null)) bad.push(`${r.kind} 要附 hostBlockId`);
    if (r.kind === WALL_RESULT.EMBED && !(isNum(r.maxDuration) && r.maxDuration > 0)) bad.push('EMBED 要附 maxDuration（秒）');
    if (r.kind === WALL_RESULT.EMBED && !('revision' in r)) bad.push('EMBED 要附 revision');
    return bad;
  }

  // ---------- 調校檔：config/v43-tuning.json 的必要鍵（少一個就不開打，避免默默用到預設值） ----------
  // trackB 區段由 Track B 自己驗證；這裡只管兩邊共用的五個區段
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
    VERSION, CONTRACT_REV, EVENTS, SCENE_EVENTS, ALL_EVENTS, EVENT_ORIGIN, PAYLOAD_FIELDS, OPTIONAL_FIELDS,
    SUMMON_TYPES, SUMMON_REJECT, WALL_RESULT, TIER, STATE_TIER, STATES, ATTACK_PHASE, MOMENTUM_STAGE,
    SCENE_API, TUNING_KEYS, make, wall, validate, validateWall, validateTuning,
  });
  root.V43C = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
