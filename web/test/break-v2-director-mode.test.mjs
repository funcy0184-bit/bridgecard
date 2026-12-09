// 斷界之拳 V2｜Game Feel Director Mode 改造：建築門板／意圖優先／投射物分工／地裂追蹤／蓄力霸體／空間回血／畫面減法
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));

// 與 break-v2.test.mjs 相同的無頭模擬；realGame=true 時改掛真正的 Game.applyHit／fullChargeMoment
function bootSim({ realGame = false } = {}) {
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
  });
  const files = ["src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js", "src/camera.js", "src/director.js", "src/abilities.js", "src/fighter.js", "src/ai.js"];
  if (realGame) files.push("src/game.js");
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "vs", slowT: 0, slowScale: 1,
    sfx: new Sfx(),
    particles: new Particles(400),
    debris: new DebrisPool(100),
    dustBurst() {},
    chargeEnvironmentFX() {},
    onCellDestroyed() {},
    onCollapse() {},
    wallCrashFX() {},
    wallBounceFX() {},
    groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); },
    slowmo() {},
    hits: [],
    applyHit(att, def, h) {
      this.hits.push(h);
      def.hp = Math.max(0, def.hp - h.dmg);
      def.vx = h.dirX * h.kb; def.vy = h.dirY * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      return "hit";
    },
  };
  if (realGame) {
    g.odHeat = [0, 0];
    const Game = get("Game");
    for (const k of ["applyHit", "fullChargeMoment", "hitstop", "slowmo", "registerComboHit", "odAddHeat"]) g[k] = Game.prototype[k].bind(g);
  }
  g.world = new World(g);
  g.fx = new FX(g);
  g.abilities = new AbilitySystem(g);
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

// 在開闊地面上清出一塊空地（避免地圖隨機建築干擾）
function clearArea(g, c0, c1) {
  const w = g.world;
  for (let r = 0; r < w.groundRow; r++) for (let c = c0; c <= c1; c++) {
    const i = r * w.cols + c;
    w.mat[i] = 0; w.oneWay[i] = 0;
  }
}

describe("建築：門板走得過、被打飛才是牆；屋頂可蹲下穿過；拆樓後安靜期才開始長回來", () => {
  it("門格（oneWay 2）：走路角色不會被擋，被打飛的角色會撞上", () => {
    const { g } = bootSim();
    const w = g.world, [a] = g.fighters;
    const c = 150, r = w.groundRow - 2;
    clearArea(g, 140, 160);
    w.mat[r * w.cols + c] = 1; w.oneWay[r * w.cols + c] = 2;
    a.x = c * w.cell + w.cell / 2; a.y = w.groundY; a.launched = false;
    expect(a.overlapCells("x").length).toBe(0);
    a.launched = true;
    expect(a.overlapCells("x").length).toBeGreaterThan(0);
  });

  it("站在單向屋頂上按住 S（不按左右）0.18 秒 → 往下穿過去", () => {
    const { g } = bootSim();
    const w = g.world, [a] = g.fighters;
    clearArea(g, 140, 160);
    const r = w.groundRow - 12;
    for (let c = 145; c <= 155; c++) { w.mat[r * w.cols + c] = 1; w.oneWay[r * w.cols + c] = 1; }
    a.x = 150 * w.cell + w.cell / 2; a.y = r * w.cell; a.vy = 0; a.onGround = true; a.state = "idle";
    expect(a.standingOnOneWay()).toBe(true);
    a.ctrl = { held: k => k === "down", pressed: () => false, dirX: () => 0, dirY: () => 1, update() {} };
    for (let i = 0; i < 40; i++) a.update(1 / 120);
    expect(a.y).toBeGreaterThan(r * w.cell + 4);
  });

  it("打壞建築後在安靜期內不會長回來", () => {
    const { g } = bootSim();
    const w = g.world;
    const i = w.mat.findIndex((m, k) => m && w.origBid[k] > 0);
    expect(i).toBeGreaterThanOrEqual(0);
    const c = i % w.cols, r = (i / w.cols) | 0;
    g.time = 1;
    w.destroyCell(c, r);
    const b = w.buildings[w.origBid[i] - 1];
    expect(b.quietUntil).toBeGreaterThanOrEqual(1 + g.tune.destruction.regenDelaySec - 0.001);
  });
});

describe("意圖優先：玩家想打環境時不自作主張衝去打人", () => {
  it("對手被打飛在遠處，但玩家拉反方向點 J → 不追擊、原地朝反方向出拳", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const [a, b] = g.fighters;
    clearArea(g, 160, 200);
    b.x = a.x + 360; b.launched = true;
    expect(CD.shouldAutoChase(a, b, g.tune, -1)).toBe(false);
    a.triggerLightOrChase(-1, 0);
    expect(a.state).not.toBe("chase");
    expect(a.facing).toBe(-1);
    // 不拉方向時仍照舊追擊（保留打飛後追擊的爽感）
    a.reset(172 * 16, 1);
    b.x = a.x + 360; b.launched = true;
    a.triggerLightOrChase(0, 0);
    expect(a.state).toBe("chase");
  });

  it("面前 120px 內有自己的浮石、對手在更遠處 → 判定為打環境", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const [a, b] = g.fighters; a.setChar("earthking");
    clearArea(g, 160, 200);
    b.x = a.x + 400; b.y = g.world.groundY;
    const rock = g.abilities.spawnHoverRock(a, a.x + 60, a.y - 46);
    rock.y = a.y - 46; rock.vy = 0;
    const it1 = CD.intent(a, b, 0, g.tune);
    expect(it1.env).toBe(true);
    expect(it1.dir).toBe(1);
  });
});

describe("投射物分工：輕＝不打斷的釘子、重＝撞牆大砲", () => {
  it("輕碎石打到人：noInterrupt 只削血推一把，不進硬直、蓄力不中斷", () => {
    const { g } = bootSim({ realGame: true });
    const [a, b] = g.fighters;
    clearArea(g, 160, 220);
    b.x = a.x + 300; b.y = g.world.groundY;
    b.chargeU = 0.4; b.setState("chargeAttack");
    const stateBefore = b.state, hpBefore = b.hp;
    const res = g.abilities.projectileHit({ owner: a, x: b.x, y: b.y - 44, vx: 1200, vy: 0, size: 18, u: 0.1, dmg: 20, kb: 680 }, b, 1200);
    expect(res).toBe("chip");
    expect(b.state).toBe(stateBefore);
    expect(b.hp).toBeLessThan(hpBefore);
    expect(b.launched).toBeFalsy();
  });

  it("輕碎石＋對手背後有牆 → 釘牆（硬直、不打飛）", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    const w = g.world;
    clearArea(g, 160, 220);
    b.x = 200 * w.cell; b.y = w.groundY; b.launched = false;
    const wc = Math.floor((b.x + 60) / w.cell);
    for (let r = w.groundRow - 8; r < w.groundRow; r++) w.mat[r * w.cols + wc] = 1;
    const res = g.abilities.projectileHit({ owner: a, x: b.x - 10, y: b.y - 44, vx: 1200, vy: 0, size: 18, u: 0.1, dmg: 20, kb: 680 }, b, 1200);
    expect(res).toBe("pin");
    expect(b.hitstun).toBeGreaterThanOrEqual(0.44);
  });

  it("重投射物：擊退加大 1.35 倍、角度壓平、帶建築破壞倍率", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    g.hits.length = 0;
    const res = g.abilities.projectileHit({ owner: a, x: b.x, y: b.y - 44, vx: 1500, vy: -300, size: 40, u: 0.6, dmg: 40, kb: 1000 }, b, 1530);
    expect(res).toBe("heavy");
    const h = g.hits[0];
    expect(h.kb).toBeCloseTo(1350, 0);
    expect(h.dirY).toBeCloseTo(-0.22, 2);
    expect(h.destructMult).toBeGreaterThan(2);
  });
});

describe("石頭：方向決定打法；地柱會追人", () => {
  it("W+J 挑高吊球、S+J 貼地滾石、背向 J 水平射出", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("earthking");
    b.x = a.x + 420; b.y = g.world.groundY;
    const r1 = g.abilities.spawnHoverRock(a, a.x + 60, a.y - 60);
    expect(g.abilities.strikeFriendlyRock(a, r1, { d: {}, chargeU: 0, dirX: 0, dirY: -1 })).toBe("lob");
    expect(r1.stoneMode).toBe("POP_HOMING");
    a.onGround = true;
    const r2 = g.abilities.spawnHoverRock(a, a.x + 60, a.y - 60);
    expect(g.abilities.strikeFriendlyRock(a, r2, { d: {}, chargeU: 0, dirX: 0, dirY: 1 })).toBe("skim");
    expect(r2.skim).toBe(true);
    expect(r2.vy).toBe(0);
    const r3 = g.abilities.spawnHoverRock(a, a.x + 60, a.y - 60);
    expect(g.abilities.strikeFriendlyRock(a, r3, { d: {}, chargeU: 0, dirX: -1, dirY: 0 })).toBe("away");
    expect(r3.vx).toBeLessThan(0);
  });

  it("貼地滾石命中 → 把人絆到半空", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    g.abilities.projectileHit({ owner: a, skim: true, x: b.x, y: b.y - 10, vx: 1000, vy: 0, size: 32, u: 0.25, dmg: 30, kb: 700 }, b, 1000);
    expect(b.vy).toBeLessThan(-600);
    expect(b.launched).toBe(true);
  });

  it("launchPillar：地裂從施放者腳前出發，一路追到對手腳下才開始預兆", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("earthking");
    clearArea(g, 150, 220);
    b.state = "idle"; b.onGround = true; b.y = g.world.groundY; b.x = a.x + 600;
    g.abilities.cast(a, 0.2, 1, 0);
    const p = g.abilities.pillars[g.abilities.pillars.length - 1];
    expect(p.mode).toBe("launchPillar");
    expect(Math.abs(p.x - a.x)).toBeLessThan(120);
    expect(p.seekT).toBeGreaterThan(0);
    const tel0 = p.telegraphT;
    b.x += 80; // 對手移動，地裂會跟著修正
    for (let i = 0; i < 60 && p.seekT > 0; i++) g.abilities.update(1 / 60);
    expect(Math.abs(p.x - b.x)).toBeLessThan(30);
    expect(p.telegraphT).toBeCloseTo(tel0, 5);
  });
});

describe("蓄力型角色 vs 召喚小鬼", () => {
  it("蓄力中被小鬼咬：不硬直、只扣一半、小鬼被彈開且冷卻變長", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; b.setChar("hyakki"); a.setChar("breaker");
    clearArea(g, 160, 200);
    a.y = g.world.groundY; a.onGround = true;
    a.chargeU = 0.5; a.setState("chargeAttack");
    expect(a.charging()).toBe(true);
    g.abilities.cast(b, 0.2, -1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b);
    s.aiState = "pursue"; s.attackCd = 0; s.x = a.x + 20; s.y = a.y - 40; s.kickCd = 99;
    const hp0 = a.hp;
    g.abilities.update(1 / 60);
    expect(a.state).toBe("chargeAttack");
    const hCfg = g.tune.characters.hyakki.ability.harass || {};
    if (hCfg.harassDmg) expect(hp0 - a.hp).toBeLessThanOrEqual(hCfg.harassDmg * 0.5 + 1e-6);
    expect(s.repelT).toBeGreaterThan(0);
    expect(s.attackCd).toBeGreaterThan(1);
  });

  it("蓄力放招瞬間把身邊敵方小鬼震飛", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; b.setChar("hyakki");
    g.abilities.cast(b, 0.2, -1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b);
    s.x = a.x + 60; s.y = a.y - 40;
    expect(g.abilities.repelShikigami(a, 200, 0.8)).toBe(1);
    expect(s.vx).toBeGreaterThan(600);
    expect(s.repelT).toBeGreaterThan(0.5);
  });
});

describe("脫戰喘口氣：離得遠或躲起來回得更快", () => {
  it("距離 ≥ safeDistPx 時：延遲 ×0.6、回復速率 ×2.2", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    const R = g.tune.combat.regen;
    clearArea(g, 100, 260);
    a.hp = 400; a.recoverableHp = 200;
    b.x = a.x + R.safeDistPx + 40; b.y = a.y;
    a.outOfCombatTimer = R.regenDelaySec * R.safeDelayMult + 0.01;
    const hp0 = a.hp;
    a.stepOutOfCombatRegen(0.1);
    expect(a.regenSafe).toBe(true);
    const maxHp = g.tune.combat.hp;
    expect(a.hp - hp0).toBeCloseTo(maxHp * R.regenRatePerSec * R.safeRegenMult * 0.1, 3);
  });
});

describe("畫面減法：狀聲詞稀缺、震動不疊、滿蓄命中才放大場面", () => {
  it("小字 1 秒內只跳一個；priority 3 清場插隊", () => {
    const { g } = bootSim();
    g.fx.text(0, 0, "碎!!", 38, "#fff", 0.4, { priority: 1 });
    g.fx.update(0.5);
    g.fx.text(0, 0, "碎2!!", 38, "#fff", 0.4, { priority: 1 });
    expect(g.fx.texts.some(t => t.str === "碎2!!")).toBe(false);
    g.fx.text(0, 0, "爆!!", 44, "#fff", 0.4, { priority: 2 });
    g.fx.text(0, 0, "全力!!", 68, "#fff", 0.45, { priority: 3 });
    expect(g.fx.texts.map(t => t.str)).toEqual(["全力!!"]);
  });

  it("畫面還在晃時重複的小震不會一直重置振幅", () => {
    const { g } = bootSim();
    g.cam.shakeAmp = 0;
    g.cam.shakeTier(2, 1, 0);
    g.cam.shakeAmp = 8.5;
    g.cam.shakeTier(2, 1, 0);
    expect(g.cam.shakeAmp).toBe(8.5);
    g.cam.shakeTier(3, 1, 0);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(18);
  });

  it("滿蓄揮空只有拳風，確認命中才有衝擊幀與震動", () => {
    const { g } = bootSim({ realGame: true });
    const [a, b] = g.fighters;
    g.cam.shakeAmp = 0;
    g.fullChargeMoment(a, a.x, a.y - 48, -1, 0);
    expect(g.fx.bursts[0]).toMatchObject({ kind: "wind", ang: Math.PI });
    expect(g.fx.impact).toBeNull();
    expect(g.fx.lines).toBeNull();
    expect(g.cam.shakeAmp).toBe(0);
    expect(g.fx.texts).toHaveLength(0);
    expect(g.slowT || 0).toBe(0);
    g.applyHit(a, b, { dmg: 20, kb: 1500, dirX: 1, dirY: 0, grade: 4,
      px: b.x, py: b.y - 48, chargeU: 1, isHeavy: true });
    expect(g.fx.impact).toBeTruthy();
    expect(g.fx.lines.power).toBe(3);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(18);
    expect(g.fx.bursts.at(-1).kind).toBe("peak");
    expect(g.fx.texts.at(-1).priority).toBe(3);
    g.fx.updateReal(0.5);
    expect(g.fx.bursts).toHaveLength(0);
    expect(g.fx.lines).toBeNull();
  });

  it("輕拳依擊退方向顯示短星芒，不產生大圈或衝擊幀", () => {
    const { g } = bootSim({ realGame: true });
    const [a, b] = g.fighters;
    g.applyHit(a, b, { dmg: 5, kb: 180, dirX: 0, dirY: -1, grade: 1, px: b.x, py: b.y });
    expect(g.fx.bursts[0]).toMatchObject({ kind: "hit", ang: -Math.PI / 2 });
    expect(g.fx.rings).toHaveLength(0);
    expect(g.fx.impact).toBeNull();
  });

  it("高速尾跡保留反彈折角，瞬移不連線，重開清除", () => {
    const { g } = bootSim();
    const f = g.fighters[0];
    f.launched = true;
    f.vx = 1800;
    for (const x of [10, 40, 20, 700]) {
      f.x = x;
      g.fx.trackFlight(f, 1 / 60);
    }
    expect(g.fx.wakes[0].map(p => p.cut)).toEqual([true, false, false, true]);
    g.fx.reset();
    expect(g.fx.wakes[0]).toHaveLength(0);
  });

  it("輕拳不畫刀光、不放速度線", () => {
    const { g, get } = bootSim();
    const [a, b] = g.fighters;
    b.x = a.x + 60;
    a.startMove(get("MOVES").jab1, 0, 1, 0);
    a.move.t = a.move.d.st + 0.001;
    a.onMoveActive(a.move);
    expect(g.fx.smears.length).toBe(0);
    expect(g.fx.lines).toBeFalsy();
  });
});
