'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 00 CONFIG：所有可調數值集中在這裡（速度單位 px/s、時間單位秒）
// =====================================================================
const C = {
  VIEW_H: 720,                 // 鏡頭縮放 1 時，畫面垂直看得到的世界高度
  DT: 1 / 120, MAX_STEPS: 14,  // 固定時間步長物理
  BUFFER: 24, JUMP_BUFFER: 12,                  // AI 指令佇列（步數）；V4.3 開機時由 Weight.apply 依 mobility.inputBufferMs 換算覆寫。玩家的緩衝改用真實時間（input.js）
  CELL: 16, COLS: 400, ROWS: 110, GROUND: 80, CHUNK: 16, STOREY: 7,
  GRAVITY: 2700, MAX_FALL: 2000, CEIL_Y: -1000, EDGE: 40,   // GRAVITY 開機時由 Jump.apply 依 trackA.jump.gravity 覆寫（單一真源）
  F: {
    W: 28, H: 88, CROUCH_H: 58, WALK: 420, RUN: 840, ACCEL: 6800, AIR_ACCEL: 2800, FRICTION: 4600,
    JUMP: 959, AIR_JUMP: 959, FAST_FALL: 1650, DASH: 1600, DASH_T: 0.16, DASH_CD: 0.18,
    AIR_DASH: 1500, AIR_DASH_T: 0.15, STEP_UP: 18,
    JUMP_SQUAT: 0.025,          // V4.3/V4.4：WALK／RUN／DASH／AIR_DASH／ACCEL／JUMP_SQUAT 由 Weight.apply 覆寫；JUMP／AIR_JUMP／FAST_FALL 由 Jump.apply 覆寫；DASH_T／AIR_DASH_T／DASH_CD 由 Mobility.apply 覆寫
  },
  HP: 3000,
  CITY: { REGEN_WAIT: 15, REGEN_STEP: 0.08, SUMMON_WAIT: 0.35, SUMMON_GAP: 0.65, LIMIT: 3 },
  IMPACT: { INHERIT: 0.32, LOSS: 0.16, GRAB_RANGE: 64 },   // INHERIT 開機時改成 trackA.knockbackInheritance、另加 INHERIT_EVENT＝mobility.momentumInheritance（weight.js）；抓取數值在 grabAndEmbed（grab.js）

  CHASE: { COOLDOWN: 0.09, SPEED: 3300, TIME: 0.52, MIN_GAP: 58, REACH: 56, LEAD: 0.064 },
  DEFENSE: { PERFECT: 0.065, COUNTER: 0.010, RETRY: 0.32, MICRO_RANGE: 105, MICRO_T: 0.09, DODGE_T: 0.14 },
  CONTROL: { COYOTE: 0.085, IMPACT_SPEED: 800, IMPACT_DAMAGE: 0.045, IMPACT_MAX: 105 },
  PICKUP: { MAX: 24, RANGE: 85, BASE_MASS: 2.5, MAX_MASS: 18 },
  HITSTUN: { BASE: 0.09, PER_KB: 0.00016, MAX: 0.46 },   // V4.3：開機時由 Weight.apply 換成第一版曲線（trackA.hitstun）
  LAUNCH_KB: 700,              // 擊飛速度超過這個值就進入「擊飛」狀態（會撞壞東西）
  MAX_KB: 5200,
  LOW_HP_KB: 0.85,             // 累積傷害越多飛越遠：滿傷時 +85%（乘上招式的 kbg）
  LAUNCH_DRAG: 0.75, LAUNCH_GRAV: 0.5, LAUNCH_GRAV_T: 0.35,
  TECH_WINDOW: 0.12, TECH_LOCK: 0.4, TECH_INV: 0.35,
  KNOCKDOWN_T: 0.24, GETUP_T: 0.12,
  CHARGE: { TIME: 0.85, KB: 2.6, DMG: 1.15, ENV: 2.0, CAP: [0.88, 0.91, 0.94, 0.97, 1], COUNTER: 1.25 },   // TIME、KB 開機時由 weight.js 依調校檔改寫（trackA.charge.chargeTimeSec、maxChargeMultiplier）
  POWER: {
    TIERS: [0, 25, 50, 75, 100],
    NAMES: ['肉體格鬥', '力量提升', '超限解放', '天災級', '法則解放'],
    KB: [1, 1.13, 1.28, 1.48, 1.75], DMG: [1, 1.05, 1.1, 1.18, 1.28],
    RATE: 1.6, DEALT: 1, TAKEN: 0.45, PARRY: 3, CLASH: 1.1, BLOCKED: 0.35,
  },
  GUARD: { CHIP: 0.14, PUSH: 0.55, SLIDE_FRIC: 1900 },
  CLASH: { RUSH_RATIO: 1.5, EVEN_RATIO: 1.15, BREAK_WIDTH: 0.55, RUSH_LOCK: 0.017, RUSH_END: 0.05, RUSH_PUSH: 14 },
  DESTRUCT: {
    K: 0.2,                               // 撞擊傷害 = (速度 - 材質韌性) × K × 戰勢倍率
    TIER: [0.6, 1, 1.5, 2.3, 3.4],        // 戰勢等級對結構傷害的倍率
    AREA: [0, 0, 0, 22, 44],              // 天災級以上：撞擊附帶範圍破壞半徑
    BOUNCE: 0.38, SPLAT: 520,             // 撞牆反彈係數／撞牆演出門檻
    CRACK_VY: 600, CRATER_VY: 950, BOUNCE_VY: 1150, GROUND_BOUNCE: 0.42,
    COLLAPSE: 0.45,                       // 某層支撐剩不到 45% → 以上整段倒塌
    STRUCT_EVERY: 6, MARK: 2.4, MARK_T: 1.8, PROP_SPEED: 380,
    DEBRIS: 0.55,                         // 碎片撞擊的破壞力倍率（而且打不壞地面層）
    SKIM: 900,                            // 水平速度高於這個值碰到地面會彈跳滑行
  },
  CAM: { ZMIN: 0.4, ZMAX: 1.12, PAD_X: 440, PAD_Y: 380, PAD_Y_SHORT: 230, FOLLOW: 10, ZOUT: 9, ZIN: 2.2, SHAKE: 34 },   // PAD_Y_SHORT：手機橫向這種矮螢幕，上下留白少一點，角色才不會太小
  POOL: { PARTICLES: 2800, DEBRIS: 520, DECALS: 140 },
  FX_BUDGET: { DEBRIS: 26, PARTICLES: 260 },   // 每一步最多生成多少碎片／粒子，避免大爆炸卡頓
  // 手機觸控（以 CSS 像素計；時間單位秒）
  TOUCH: {
    STICK_R: 56,                 // 搖桿最大推動半徑
    DEAD: 0.28, UP: 0.55,        // 死區；往上要推超過這個比例才算「跳」，避免斜推時誤跳
    TAP_T: 0.14,                 // 攻：按住超過這個時間＝蓄力，不到＝普通連擊
    DTAP: 0.28,                  // 同方向兩次輸入的間隔上限＝衝刺
  },
  // 畫質分級：自動模式會依實際幀率升降；dpr＝渲染解析度上限、part／deb＝粒子／碎片數量比例、fx＝額外特效等級
  QUALITY: [
    { name: '省電', dpr: 0.75, part: 0.35, deb: 0.45, fx: 0 },
    { name: '標準', dpr: 1, part: 0.6, deb: 0.7, fx: 1 },
    { name: '高', dpr: 1.5, part: 0.85, deb: 0.9, fx: 2 },
    { name: '極致', dpr: 2, part: 1, deb: 1, fx: 2 },
  ],
};

// 材質：耐久 hp、韌性 tough（低於這個撞擊速度不會受損）、吸收 absorb（貫穿一層要扣掉的速度）
const M = { AIR: 0, CONCRETE: 1, BRICK: 2, GLASS: 3, STEEL: 4, ASPHALT: 5, DIRT: 6, BEDROCK: 7, RUBBLE: 8, GRATE: 9 };
const MATS = [
  null,
  { name: '混凝土', hp: 100, tough: 520, absorb: 150, cls: 'concrete', col: '#5a5e68', deb: '#767a85' },
  { name: '磚牆', hp: 70, tough: 400, absorb: 110, cls: 'brick', col: '#7a3a2c', deb: '#8e4a38' },
  { name: '玻璃', hp: 4, tough: 60, absorb: 25, cls: 'glass', col: '#5a8cc8', deb: '#a9d6ff' },
  { name: '鋼骨', hp: 240, tough: 900, absorb: 260, cls: 'steel', col: '#3a404c', deb: '#8a93a6' },
  { name: '柏油', hp: 130, tough: 650, absorb: 170, cls: 'ground', col: '#26262b', deb: '#3e3e45' },
  { name: '土層', hp: 110, tough: 560, absorb: 150, cls: 'ground', col: '#3a2a20', deb: '#5c4636' },
  { name: '岩盤', hp: 1e9, tough: 1e9, absorb: 1e9, cls: 'bedrock', col: '#121216', deb: '#222' },
  { name: '瓦礫', hp: 55, tough: 330, absorb: 90, cls: 'rubble', col: '#5a5550', deb: '#7a746e' },
  { name: '鐵格柵', hp: 45, tough: 420, absorb: 80, cls: 'grate', col: '#2b2f36', deb: '#59606c' },
];
// 各戰勢等級打不掉的耐久下限（比例）：例如混凝土在 0 級最多被打到剩 45%（只會裂）
const TIER_FLOOR = {
  glass: [0, 0, 0, 0, 0], brick: [0.3, 0.1, 0, 0, 0], concrete: [0.45, 0.18, 0, 0, 0],
  ground: [0.6, 0.22, 0, 0, 0], steel: [0.85, 0.6, 0.25, 0, 0], rubble: [0.15, 0, 0, 0, 0],
  grate: [0.4, 0.15, 0, 0, 0], bedrock: [1, 1, 1, 1, 1],
};
