// 斷界之拳 V2｜鏡界（PRISM）：斜角加速力場鏡、1.45x 掃掠折射、防穿牆、防鬼畜冷卻、碎鏡爆裂、暴力破鏡
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const PZ = tuning.characters.prism.ability;

function bootSim() {
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
  });
  const files = ["src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js", "src/camera.js", "src/director.js", "src/abilities.js", "src/prism.js", "src/fighter.js", "src/ai.js", "src/game.js"];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");
  const PrismSystem = get("PrismSystem");

  const tuneCopy = JSON.parse(JSON.stringify(tuning));
  if (tuneCopy.combat && tuneCopy.combat.chakra) tuneCopy.combat.chakra.trainingInfiniteChakra = true;
  const g = {
    tune: tuneCopy,
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "practice", slowT: 0, slowScale: 1,
    sfx: new Sfx(),
    particles: new Particles(400),
    debris: new DebrisPool(100),
    dustBurst() {}, chargeEnvironmentFX() {}, onCellDestroyed() {}, onCollapse() {},
    wallCrashFX() {}, wallBounceFX() {}, groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); },
    slowmo() {},
    hits: [], combo: [], heat: 0, steals: 0,
    applyHit(att, def, h) {
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      return "hit";
    },
    registerComboHit(att, def, o) { this.combo.push(o.tag); return this.combo.length; },
    odAddHeat() { this.heat++; },
    odStealHeat() { this.steals++; },
  };
  g.world = new World(g);
  g.fx = new FX(g);
  g.abilities = new AbilitySystem(g);
  g.prism = new PrismSystem(g);
  g.fighters = [new Fighter(g, 0, "prism"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(190 * 16, -1);
  return { g, get };
}

function clearArea(g, c0, c1) {
  const w = g.world;
  for (let r = 0; r < w.groundRow; r++) for (let c = c0; c <= c1; c++) {
    const i = r * w.cols + c;
    w.mat[i] = 0; w.oneWay[i] = 0;
  }
}

// 讓一個實體在一個 tick 內從 from 移到 to（模擬物理位移），再跑鏡面掃掠
function sweep(g, e, from, to, vx, vy, isFighter = false) {
  const off = isFighter ? 44 : 0;
  e.x = from.x; e.y = from.y + off;
  g.prism.capture();
  e.x = to.x; e.y = to.y + off; e.vx = vx; e.vy = vy;
  g.prism.update(1 / 120);
  g.time += 1 / 120;
}

describe("鏡界角色資料與接線", () => {
  it("tuning 有 prism，F2 參數照 super-buff 後的規格；本體 J/K 倍率 1.24", () => {
    const c = tuning.characters.prism;
    expect(c.archetype).toBe("PRISM");
    expect(c.color.toLowerCase()).toBe("#2dd4bf");
    expect(c.powerMult).toBe(1.24);
    expect(PZ.prismSpeedMult).toBe(1.5);
    expect(PZ.prismMaxSpeed).toBe(2600);
    expect(PZ.prismMaxCount).toBe(2);
    expect(PZ.prismDurationSec).toBe(9.0);
    expect(PZ.prismShatterRadius).toBe(200);
    expect(PZ.offsetPx).toBe(110);
    expect(PZ.lengthPx).toBe(148);
    expect(PZ.thickPx).toBe(16);
    expect(PZ.shatterHoldSec).toBe(0.35);
    expect(PZ.perEntityCdSec).toBe(0.12);
  });

  it("大廳 PRISM 對應到 prism；F3/F4 在九流派間循環", () => {
    const { get } = bootSim();
    expect(get("ARCHETYPE_TO_CHAR").PRISM).toBe("prism");
    expect(get("CHAR_TO_ARCHETYPE").prism).toBe("PRISM");
    const src = read("src/game.js");
    expect(src).toContain("const order = ['hyakki', 'breaker', 'earthking', 'prism', 'anchor', 'nitro', 'wormhole', 'polarity', 'colossus', 'stasis']");
    const html = read("index.html");
    for (const id of ["f2PrismSpeedMult", "f2PrismMaxSpeed", "f2PrismMaxCount", "f2PrismDurationSec", "f2PrismShatterRadius"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html.indexOf("src/prism.js")).toBeLessThan(html.indexOf("src/game.js"));
    expect(read("src/selectScreen.js")).toContain("id: 'PRISM'");
  });
});

describe("架鏡：三向角度、面前 110px、FIFO 2 面、9 秒消散", () => {
  it("無方向＝垂直鏡（打回施放者那側）、上＝45° 上折、下＝45° 下折", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    a.facing = 1;
    const v = g.prism.placeMirror(a, 0);
    expect(v.cx - a.x).toBeCloseTo(110);
    expect(v.half * 2).toBeCloseTo(148);
    expect(v.chevX).toBeCloseTo(-1); expect(v.chevY).toBeCloseTo(0);
    const up = g.prism.placeMirror(a, -1);
    expect(up.chevX).toBeCloseTo(0); expect(up.chevY).toBeCloseTo(-1);
    g.prism.reset();
    const dn = g.prism.placeMirror(a, 1);
    expect(dn.chevX).toBeCloseTo(0); expect(dn.chevY).toBeCloseTo(1);
  });

  it("架第 3 面時最舊的碎掉；8 秒後自動消散", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    const m1 = g.prism.placeMirror(a, 0);
    const m2 = g.prism.placeMirror(a, -1);
    const m3 = g.prism.placeMirror(a, 1);
    expect(g.prism.mirrors).toEqual([m2, m3]);
    expect(g.prism.mirrors.includes(m1)).toBe(false);
    for (let i = 0; i < 9.05 * 120; i++) g.prism.update(1 / 120);
    expect(g.prism.mirrors.length).toBe(0);
  });

  it("點按術（放開時按住不到 0.4s）架鏡；按滿 0.4s 放開且有鏡 → 碎鏡爆裂", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    a.chargeKind = "skill"; a.state = "chargeSkill"; a.chargeT = 0.3;
    a.releaseSkill(0.2, 0, 0);
    expect(g.prism.mirrors.length).toBe(1);
    a.skillCd = 0;
    a.chargeKind = "skill"; a.state = "chargeSkill"; a.chargeT = 0.42;
    a.releaseSkill(0.3, 0, 0);
    expect(g.prism.mirrors.length).toBe(0);
  });

  it("R 重置（abilities/prism reset）清空所有鏡面", () => {
    const { g } = bootSim();
    g.prism.placeMirror(g.fighters[0], 0);
    g.prism.reset();
    expect(g.prism.mirrors.length).toBe(0);
    expect(read("src/game.js")).toContain("if (this.prism) this.prism.reset();");
  });
});

describe("1.45x 折射物理：掃掠判定、保底初速、2600 上限、0.12s 冷卻", () => {
  function setup() {
    const ctx = bootSim(), { g } = ctx;
    const [a, b] = g.fighters;
    a.x = 2000; a.y = g.world.groundY; a.facing = 1;
    const m = g.prism.placeMirror(a, 0);   // 鏡心 x = 2110
    b.launched = true; b.state = "launched"; b.hitstun = 0.5; b.onGround = false;
    return { g, a, b, m };
  }

  it("被擊飛的敵人撞垂直鏡：速度反向 ×1.45、計入 PRISM BOUNCE、熱度、3 幀頓幀", () => {
    const { g, b, m } = setup();
    sweep(g, b, { x: m.cx + 60, y: m.cy }, { x: m.cx + 30, y: m.cy }, -1000, 0, true);
    expect(b.vx).toBeCloseTo(1500, 0);
    expect(Math.abs(b.vy)).toBeLessThan(1);
    expect(g.combo).toContain("PRISM BOUNCE");
    expect(g.heat).toBeGreaterThan(0);
    expect(g.hitstopT).toBeCloseTo(3 / 60, 3);
  });

  it("撞鏡前太慢（< 750）給保底 950；太快鎖死 2600", () => {
    let s = setup();
    sweep(s.g, s.b, { x: s.m.cx + 50, y: s.m.cy }, { x: s.m.cx + 30, y: s.m.cy }, -400, 0, true);
    expect(Math.hypot(s.b.vx, s.b.vy)).toBeCloseTo(1120, 0);
    s = setup();
    sweep(s.g, s.b, { x: s.m.cx + 80, y: s.m.cy }, { x: s.m.cx + 25, y: s.m.cy }, -2400, 0, true);
    expect(Math.hypot(s.b.vx, s.b.vy)).toBeCloseTo(2600, 0);
  });

  it("防穿鏡：一個 tick 內整個人從鏡子一側跳到另一側（單幀不重疊）仍然會被折射", () => {
    const { g, b, m } = setup();
    // 起點在鏡右 80px、終點在鏡左 80px：兩個端點都不碰鏡面帶，只有線段穿過
    sweep(g, b, { x: m.cx + 80, y: m.cy }, { x: m.cx - 80, y: m.cy }, -2400, 0, true);
    expect(b.vx).toBeGreaterThan(0);
    expect(b.x).toBeGreaterThan(m.cx);   // 被放回進來的那一側
  });

  it("45° 上折鏡把水平衝來的敵人折向上方；下折鏡折向下方", () => {
    let { g, a, b } = setup();
    g.prism.reset();
    let m = g.prism.placeMirror(a, -1);
    sweep(g, b, { x: m.cx - 70, y: m.cy }, { x: m.cx - 10, y: m.cy }, 1200, 0, true);
    expect(b.vy).toBeLessThan(-1500);
    expect(Math.abs(b.vx)).toBeLessThan(5);
    ({ g, a, b } = setup());
    g.prism.reset();
    m = g.prism.placeMirror(a, 1);
    sweep(g, b, { x: m.cx - 70, y: m.cy }, { x: m.cx - 10, y: m.cy }, 1200, 0, true);
    expect(b.vy).toBeGreaterThan(1500);
  });

  it("同一面鏡對同一實體 0.12s 冷卻：卡在邊緣也不會每幀狂彈", () => {
    const { g, b, m } = setup();
    sweep(g, b, { x: m.cx + 60, y: m.cy }, { x: m.cx + 30, y: m.cy }, -1000, 0, true);
    const n1 = g.combo.length;
    sweep(g, b, { x: m.cx + 60, y: m.cy }, { x: m.cx + 30, y: m.cy }, -1000, 0, true);
    expect(g.combo.length).toBe(n1);
    g.time += 0.13;
    sweep(g, b, { x: m.cx + 60, y: m.cy }, { x: m.cx + 30, y: m.cy }, -1000, 0, true);
    expect(g.combo.length).toBe(n1 + 1);
  });

  it("沒被打飛的敵人走過鏡子不受影響；鏡界自己走路跳躍完全穿過", () => {
    const { g, a, b, m } = setup();
    b.launched = false; b.state = "run";
    sweep(g, b, { x: m.cx + 30, y: m.cy }, { x: m.cx - 30, y: m.cy }, -400, 0, true);
    expect(b.vx).toBe(-400);
    a.state = "run";
    sweep(g, a, { x: m.cx - 30, y: m.cy }, { x: m.cx + 30, y: m.cy }, 400, 0, true);
    expect(a.vx).toBe(400);
    a.state = "air";
    sweep(g, a, { x: m.cx - 30, y: m.cy }, { x: m.cx + 30, y: m.cy }, 300, -600, true);
    expect(a.vx).toBe(300);
  });

  it("鏡界自己 L/Shift 衝刺撞鏡：折角 ×1.45、延長衝刺、開啟突襲判定", () => {
    const { g, a, m } = setup();
    a.state = "dodge"; a.dodgeT = 0.05;
    sweep(g, a, { x: m.cx - 40, y: m.cy }, { x: m.cx - 15, y: m.cy }, 1220, 0, true);
    expect(a.vx).toBeCloseTo(-1220 * 1.5, 0);
    expect(a.dodgeT).toBeGreaterThanOrEqual(PZ.dashExtendSec);
    expect(a.prismStrikeT).toBeGreaterThan(0);
  });

  it("敵方飛石撞鏡：反射加速、改判歸鏡界、0.2s 朝原主人修正、觸發逆轉熱度", () => {
    const { g, a, b, m } = setup();
    const p = { owner: b, x: m.cx + 40, y: m.cy, vx: -900, vy: 0, size: 22, u: 0.2, dmg: 40, kb: 700, life: 1, rot: 0, vr: 0 };
    g.abilities.projectiles.push(p);
    sweep(g, p, { x: m.cx + 40, y: m.cy }, { x: m.cx + 10, y: m.cy }, -900, 0);
    expect(p.owner).toBe(a);
    expect(p.vx).toBeCloseTo(1350, 0);
    expect(p.dmg).toBeCloseTo(40 * PZ.boostDmgMult);
    expect(g.prism.steer.some(s => s.e === p)).toBe(true);
    expect(g.steals).toBe(1);
  });

  it("敵方小鬼（自主移動中）撞鏡：變成鏡界的飛彈、保底 950", () => {
    const { g, a, b, m } = setup();
    const s = { owner: b, x: m.cx + 40, y: m.cy, vx: -640, vy: 0, scale: 1, hp: 30, life: 9, aiState: "pursue", species: "hound" };
    g.abilities.shikigami.push(s);
    sweep(g, s, { x: m.cx + 40, y: m.cy }, { x: m.cx + 15, y: m.cy }, -640, 0);
    expect(s.owner).toBe(a);
    expect(s.aiState).toBe("missile");
    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(1120, 0);
    expect(s.life).toBeLessThanOrEqual(PZ.turnedImpLifeSec);
  });
});

describe("暴力破鏡：滿蓄貫穿飛塊／滿蓄投擲巨石／TRUE OVERDRIVE 擊飛直接把鏡子震碎", () => {
  it("敵方破城槌飛塊穿過 → 鏡子碎、飛塊不被反射", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.x = 2000; a.facing = 1;
    const m = g.prism.placeMirror(a, 0);
    const p = { owner: b, x: m.cx + 40, y: m.cy, vx: -2400, vy: 0, size: 30, u: 1, dmg: 90, kb: 1600, life: 1, isBatteringRam: true, rot: 0, vr: 0 };
    g.abilities.projectiles.push(p);
    sweep(g, p, { x: m.cx + 40, y: m.cy }, { x: m.cx - 10, y: m.cy }, -2400, 0);
    expect(g.prism.mirrors.length).toBe(0);
    expect(p.vx).toBe(-2400);
    expect(p.owner).toBe(b);
  });

  it("被 100% 滿蓄轟飛（kbDestructMult ≥ 6）的敵人撞上 → 鏡子碎、不折射", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.x = 2000; a.facing = 1;
    const m = g.prism.placeMirror(a, 0);
    b.launched = true; b.state = "launched"; b.kbDestructMult = 6;
    sweep(g, b, { x: m.cx + 60, y: m.cy }, { x: m.cx + 20, y: m.cy }, -2000, 0, true);
    expect(g.prism.mirrors.length).toBe(0);
    expect(b.vx).toBe(-2000);
  });
});

describe("碎鏡爆裂（Shatter Nova）", () => {
  it("每面鏡 200px 爆開：敵人向外斜上（vy -780）、敵方小鬼轉成鏡界飛彈、不傷自己、震建築", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    clearArea(g, 110, 150);
    a.x = 2000; a.y = g.world.groundY; a.facing = 1;
    const m = g.prism.placeMirror(a, 0);
    b.x = m.cx + 60; b.y = m.cy + 44;
    const imp = { owner: b, x: m.cx - 50, y: m.cy, vx: 0, vy: 0, hp: 30, life: 9, aiState: "pursue" };
    g.abilities.shikigami.push(imp);
    const hpA = a.hp;
    const n = g.prism.shatterNova(a);
    expect(n).toBe(1);
    expect(g.prism.mirrors.length).toBe(0);
    // super-buff 後：範圍內敵方小鬼不再直接消失，而是被震成鏡界的飛彈反砸
    expect(imp.owner).toBe(a);
    expect(imp.aiState).toBe("missile");
    expect(a.hp).toBe(hpA);
    expect(g.hits.length).toBe(1);
    expect(g.hits[0].def).toBe(b);
    expect(b.vx).toBeCloseTo(PZ.shatterVx, 0);
    expect(b.vy).toBeCloseTo(-780, 0);
  });
});

describe("防穿樓：高速投射物子步進", () => {
  it("2600 px/s 的飛石對一格厚的牆：不會一個 tick 穿到牆後面", () => {
    const { g } = bootSim();
    const w = g.world, [a, b] = g.fighters;
    clearArea(g, 100, 160);
    const r = w.groundRow - 4, c = 130;
    w.mat[r * w.cols + c] = 1; w.hp[r * w.cols + c] = 99999;
    b.x = 155 * w.cell; a.x = 105 * w.cell;
    const y = r * w.cell + w.cell / 2;
    const x0 = c * w.cell - 6;
    const p = { owner: a, x: x0, y, vx: 2600, vy: 0, size: 10, u: 0, dmg: 10, kb: 100, life: 2, pierce: 0, rot: 0, vr: 0 };
    g.abilities.projectiles.push(p);
    g.abilities.update(1 / 60);
    // 要嘛停在牆格裡（觸發撞牆被移除），要嘛還在牆前；絕不能出現在牆後
    const still = g.abilities.projectiles.includes(p);
    if (still) expect(p.x).toBeLessThan((c + 1) * w.cell);
    else expect(p.x).toBeLessThan((c + 1) * w.cell + 1);
  });
});
