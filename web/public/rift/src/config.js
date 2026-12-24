// 《裂地亂鬥》可調參數：手感、招式、術式、資源全部在這裡，改數字不用動程式
//   單位：長度 px（邏輯畫面 960×540）、時間秒、速度 px/秒
export const CONFIG = {
  W: 960, H: 540, T: 20,                 // 邏輯畫面寬高、地形一格 20px（48×27 格）
  STEP: 1 / 60,                          // 模擬固定步長
  STOCKS: 3,                             // 每人幾條命
  BLAST: { left: -140, right: 1100, top: -260, bottom: 680 },   // 飛出這個範圍＝KO

  // ---- 移動 ----
  move: {
    gravity: 1900, maxFall: 880, fastFall: 1250,
    run: 270, airControl: 1500, groundAccel: 3200, friction: 2600,
    jump: 640, doubleJump: 580, jumps: 2,
    dash: 640, dashDur: 0.17, dashCd: 0.32, flickWindow: 0.28,   // 同方向快速推兩下＝衝刺
    stickDead: 0.22, flickOn: 0.6, flickOff: 0.3, jumpOn: -0.55, jumpOff: -0.3,
  },
  body: { w: 20, h: 38 },

  // ---- 按鍵：點按 vs 長按 ----
  holdAt: 0.17,                           // 按住超過這麼久＝長按

  // ---- 攻 ----
  //   startup 前搖、active 判定、recovery 收招；box 判定框（前方 x、相對腳底 y、寬、高）
  //   kb 擊飛：base＋growth×(對手損傷%/100)；angle 預設擊飛角（度，0＝正前、90＝正上、-90＝正下）；aim＝用搖桿方向決定擊飛方向
  attack: {
    magnet: { range: 96, dy: 56, stopAt: 28, max: 50, speed: 950 },          // 近距離吸附：自動滑到對手面前
    chainWindow: 0.38,                                           // 連段：打中後這段時間內再點＝自動接下一下
    jab1: { startup: 0.05, active: 0.06, recovery: 0.13, dmg: 3, box: [6, -30, 34, 22], kb: [140, 0], angle: 10, hitstun: 0.3, next: "jab2", chargeCancel: true },
    jab2: { startup: 0.05, active: 0.06, recovery: 0.14, dmg: 3, box: [6, -30, 36, 22], kb: [150, 0], angle: 10, hitstun: 0.32, next: "jab3", chargeCancel: true },
    jab3: { startup: 0.08, active: 0.08, recovery: 0.26, dmg: 6, box: [4, -34, 42, 30], kb: [300, 430], angle: 35, aim: true, launcher: true, breakTiles: 18 },
    upper: { startup: 0.07, active: 0.1, recovery: 0.26, dmg: 7, box: [-6, -62, 36, 56], kb: [380, 500], angle: 84, aim: true, launcher: true, breakTiles: 18 },
    sweep: { startup: 0.07, active: 0.08, recovery: 0.24, dmg: 5, box: [4, -16, 44, 18], kb: [320, 360], angle: 22, aim: true, launcher: true, breakTiles: 14 },
    dashAtk: { startup: 0.04, active: 0.12, recovery: 0.24, dmg: 6, box: [2, -34, 38, 30], kb: [340, 420], angle: 25, aim: true, launcher: true, breakTiles: 20 },
    stomp: { startup: 0.06, active: 0.5, recovery: 0.22, dmg: 8, box: [-14, -10, 28, 22], kb: [300, 380], angle: -80, aim: false, launcher: true, dive: 980, quake: { r: 46, power: 45, dmg: 5 } },
    heavy: { startup: 0.06, active: 0.1, recovery: 0.34, dmg: 10, dmgFull: 22, box: [2, -42, 50, 40], kb: [260, 380], kbFull: [340, 560], angle: 30, aim: true, launcher: true, breakTiles: 30, breakFull: 95,
      chargeFull: 0.95, chargeMax: 1.6, walk: 0.25 },
    chaseHit: { startup: 0, active: 0, recovery: 0.2, dmg: 0, box: [0, 0, 0, 0], kb: [0, 0], angle: 0 },   // 追擊命中後的收招（傷害在 chase 裡算）
    chase: { window: 1.05, minSpeed: 300, dmg: 5, kb: [380, 300], angle: 40, perCombo: 2, blink: 0.1 },   // 擊飛後再按攻＝高速追擊
  },
  hitstop: { base: 0.035, perDmg: 0.0045, max: 0.15 },
  hitstunPerSpeed: 0.00092,              // 擊飛硬直＝速度×這個
  launch: { drag: 0.99, gravityMul: 0.82 },

  // ---- 撞地形（物理碰撞）：飛很快撞到方塊 → 方塊受損、角色多吃傷害、反彈；方塊撞碎就鑽過去 ----
  crash: { speed: 470, tileDmg: 0.075, selfDmg: [2, 7], bounce: 0.42, drillKeep: 0.8 },

  // ---- 防 ----
  defend: {
    parryWin: 0.15, parryCd: 0.5, parryStun: 0.75, parrySlowmo: 0.22, parryQi: 20, parryMana: 8,
    guardMax: 100, guardRegen: 28, guardDmgMul: 0.2, guardDrain: 5, guardBreakStun: 1.0, guardPush: 120,
  },

  // ---- 術（焰剋霜、霜剋雷、雷剋焰）----
  tech: {
    cost: 18, costPlus: 40, cd: 0.45, chargePlus: 0.5, ultHold: 0.55,
    counterMul: 1.4,                     // 剋制對手屬性：術式傷害 ×1.4
    elements: {
      fire: { name: "焰", beats: "ice", color: ["#ff5a1f", "#ffd34a"],
        shot: { speed: 470, r: 8, dmg: 6, kb: [210, 230], life: 1.3, blast: { r: 26, power: 36 } },
        plus: { speed: 360, r: 16, dmg: 13, kb: [380, 540], life: 1.6, blast: { r: 58, power: 85 }, launcher: true },
        ult: { name: "焚天隕", r: 112, power: 130, dmg: 22, kb: [620, 700], delay: 0.7 } },
      ice: { name: "霜", beats: "volt", color: ["#38d6ff", "#e8fbff"],
        shot: { speed: 560, r: 6, dmg: 5, kb: [170, 160], life: 1.1, chill: 1.4 },
        plus: { wallW: 2, wallH: 4, spikeDmg: 9, kb: [360, 420], melt: 7 },
        ult: { name: "絕對零度", r: 150, dmg: 12, freeze: 1.7, kb: [520, 620] } },
      volt: { name: "雷", beats: "fire", color: ["#ffe94a", "#b884ff"],
        shot: { dist: 132, dmg: 6, stun: 0.34, kb: [200, 120] },
        plus: { delay: 0.45, w: 38, dmg: 14, kb: [430, 560], power: 62 },
        ult: { name: "萬雷天降", strikes: 5, every: 0.24, dmg: 6, kb: [560, 620], w: 44, power: 50 } },
    },
    chillMul: 0.6, frozenDmgMul: 1.3,
  },

  // ---- 氣 ----
  qi: {
    max: 100, burstCost: 30, burstCd: 2.4, burst: { r: 96, dmg: 4, kb: [430, 220] },
    gainHit: 5, gainHurt: 4, gainBlock: 2,
  },
  mana: { max: 100, start: 60, regen: 6, gather: 42 },

  // ---- 地形 ----
  tiles: {
    // 1 土 2 石 3 岩盤（打不壞）4 冰（術式造的，會融）5 浮台（單向）
    hp: { 1: 30, 2: 70, 3: Infinity, 4: 22, 5: 40 },
    regrow: 12,                         // 打碎的土石幾秒後長回來（角色站在那格就等一下）
  },
  respawnInvuln: 1.6,
};

// 地圖：. 空  d 土  s 石  B 岩盤  p 浮台（單向）
export const MAP = [
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "..........pppppp..................pppppp........",
  "................................................",
  "................................................",
  "................................................",
  "................................................",
  "......dddddddddddddddddddddddddddddddddddd......",
  "......dddddddddddddddddddddddddddddddddddd......",
  "......ssssssssssssssssssssssssssssssssssss......",
  "........ssssssssssssBBBBBBBBssssssssssss........",
  "..........ssssssssssBBBBBBBBssssssssss..........",
  "..............ssssssBBBBBBBBssssss..............",
  "......................BBBB......................",
  "................................................",
  "................................................",
];

export const ELEMENTS = ["fire", "ice", "volt"];
export const LEVELS = {
  dummy: { name: "木樁", desc: "不還手，練招用" },
  easy: { name: "簡單", react: 0.42, aggro: 0.35, parry: 0.05, guard: 0.25, tech: 0.25, chase: 0, breaker: 0 },
  normal: { name: "普通", react: 0.28, aggro: 0.6, parry: 0.18, guard: 0.4, tech: 0.45, chase: 0.4, breaker: 0.25 },
  hard: { name: "困難", react: 0.17, aggro: 0.85, parry: 0.38, guard: 0.5, tech: 0.6, chase: 0.85, breaker: 0.6 },
};
