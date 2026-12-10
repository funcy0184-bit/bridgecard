// 斷界之拳 V2｜推進（NITRO）：反作用力噴射、尾焰炸小鬼、2600 速度安全鎖、大樓灌氣瓦斯炸彈、二次大爆炸與 F2/大廳接線
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const NT = tuning.characters.nitro.ability;

function bootSim() {
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
  });
  const files = [
    "src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js",
    "src/camera.js", "src/director.js", "src/abilities.js", "src/prism.js",
    "src/anchor.js", "src/nitro.js", "src/fighter.js", "src/ai.js", "src/game.js",
  ];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");
  const NitroSystem = get("NitroSystem");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "vs_ai", slowT: 0, slowScale: 1,
    sfx: new Sfx(),
    particles: new Particles(400),
    debris: new DebrisPool(100),
    dustBurst() {}, chargeEnvironmentFX() {}, onCellDestroyed() {}, onCollapse() {},
    wallCrashFX() {}, wallBounceFX() {}, groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); },
    slowmo() {},
    hits: [], combo: [], heat: 0,
    applyHit(att, def, h) {
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      if (h.evaporateGrey) def.recoverableHp = 0;
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      if (h.comboTag) this.combo.push(h.comboTag);
      return "hit";
    },
    registerComboHit(att, def, o) { this.combo.push(o.tag); return this.combo.length; },
    odAddHeat() { this.heat++; },
    odStealHeat() {},
  };
  g.world = new World(g);
  g.fx = new FX(g);
  g.abilities = new AbilitySystem(g);
  g.nitro = new NitroSystem(g);
  g.fighters = [new Fighter(g, 0, "nitro"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(190 * 16, -1);
  return { g, get };
}

describe("推進（NITRO）角色資料與接線", () => {
  it("tuning 有 nitro 且通過 validateTuning，數值與配色正確", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    const c = tuning.characters.nitro;
    expect(c.archetype).toBe("NITRO");
    expect(c.color.toLowerCase()).toBe("#f59e0b");
    expect(NT.cooldownSec).toBeGreaterThan(0);
    expect(NT.nitroBoostCap).toBeLessThanOrEqual(2600);
    expect(NT.nitroGasChargeSec).toBeCloseTo(0.35, 2);
  });

  it("大廳 NITRO 對應到 nitro；F3/F4、F2 滑桿與腳本順序皆已接線", () => {
    const { get } = bootSim();
    expect(get("ARCHETYPE_TO_CHAR").NITRO).toBe("nitro");
    expect(get("CHAR_TO_ARCHETYPE").nitro).toBe("NITRO");
    const gameSrc = read("src/game.js");
    expect(gameSrc).toContain("'nitro'");
    expect(gameSrc).toContain("if (this.nitro) this.nitro.reset();");
    const html = read("index.html");
    for (const id of ["f2NitroBoostSpeed", "f2NitroBlastRadius", "f2NitroGasChargeSec", "f2NitroGasExplosionRadius"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html.indexOf("src/abilities.js")).toBeLessThan(html.indexOf("src/nitro.js"));
    expect(html.indexOf("src/nitro.js")).toBeLessThan(html.indexOf("src/game.js"));
    expect(read("src/selectScreen.js")).toContain("id: 'NITRO'");
  });
});

describe("推進（NITRO）核心機制：反作用力噴射", () => {
  it("下＋術往地板轟 → 自己像火箭一樣垂直噴上高空；速度不超過 2600", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    a.skillHoldT = 0.05;
    const res = g.abilities.cast(a, 0, 0, 1);
    expect(res.kind).toBe("nitroBoost");
    expect(a.vy).toBeLessThan(-1000);
    expect(Math.hypot(a.vx, a.vy)).toBeLessThanOrEqual(2600);
    expect(a.onGround).toBe(false);
    expect(a.invuln).toBe(0); // 內建破綻：不給無敵
  });

  it("後＋術往背後轟 → 朝面向前方貼地噴射突進；空中連續噴射受次數上限保護", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    a.facing = 1;
    a.skillHoldT = 0.05;
    const res = g.abilities.cast(a, 0, -1, 0);
    expect(res.kind).toBe("nitroBoost");
    expect(a.vx).toBeGreaterThan(1000);

    // 空中噴射達上限後被擋下，避免無限飛天
    a.onGround = false;
    g.abilities.cast(a, 0, 0, 1);
    g.abilities.cast(a, 0, 0, 1);
    const capped = g.abilities.cast(a, 0, 0, 1);
    expect(capped.kind).toBe("nitroAirCap");
  });

  it("噴射尾焰可將貼臉敵方小鬼直接炸飛，並可體撞命中敵人計入 NITRO ROCKET!", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.facing = 1;
    // 在噴射口（身後）放一隻敵方小鬼
    const imp = { owner: b, x: a.x - 40, y: a.y - 44, vx: 0, vy: 0, hp: 100, aiState: "chase", isGiant: false };
    g.abilities.shikigami.push(imp);
    a.skillHoldT = 0.05;
    g.abilities.cast(a, 0, -1, 0);
    expect(imp.hp).toBeLessThan(100);
    expect(Math.hypot(imp.vx, imp.vy)).toBeGreaterThan(500);

    // 人肉砲彈撞到對手 → 觸發 NITRO ROCKET!
    b.x = a.x + 8; b.y = a.y;
    g.time += 0.2;
    g.nitro.update(1 / 120);
    expect(g.combo).toContain("NITRO ROCKET!");
  });
});

describe("推進（NITRO）核心機制：建築灌氣瓦斯炸彈", () => {
  it("長按術 >= 0.35s 貼近大樓灌氣，FIFO 上限 2 棟；敵人被轟進瓦斯樓觸發二次大爆炸並蒸發白血", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 取第一棟鄰近中央的建築（c0 = 200）
    const b1 = g.world.buildings.find(x => x.c0 === 200);
    const b2 = g.world.buildings.find(x => x.c0 === 148);
    const b3 = g.world.buildings.find(x => x.c0 === 218);
    expect(b1 && b2 && b3).toBeTruthy();

    // 貼近 b1 長按灌氣
    a.x = b1.c0 * 16 - 24;
    a.y = g.world.groundY;
    a.skillHoldT = 0.38;
    const inf1 = g.abilities.cast(a, 0.4, 0, 0);
    expect(inf1.kind).toBe("gasInfuse");
    expect(g.nitro.gasBuildings.has(b1.id)).toBe(true);

    // 灌第 2、3 棟驗證 FIFO 上限 2 棟
    a.x = b2.c1 * 16 + 24;
    a.skillHoldT = 0.38;
    g.abilities.cast(a, 0.4, 0, 0);
    a.x = b3.c0 * 16 - 24;
    a.skillHoldT = 0.38;
    g.abilities.cast(a, 0.4, 0, 0);
    expect(g.nitro.gasBuildings.size).toBe(2);
    expect(g.nitro.gasBuildings.has(b1.id)).toBe(false);

    // 把敵人高速轟進已灌氣的 b3 → 觸發 GAS DETONATION! 且蒸發白血、速度 <= 2600
    b.recoverableHp = 120;
    b.x = (b3.c0 + 2) * 16;
    b.y = g.world.groundY - 40;
    b.vx = 900; b.vy = -120; b.launched = true;
    g.nitro.update(1 / 120);
    expect(g.nitro.gasBuildings.has(b3.id)).toBe(false);
    expect(g.combo).toContain("GAS DETONATION!");
    expect(b.recoverableHp).toBe(0);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(2600);
  });

  it("R 重置（nitro.reset()）清空所有瓦斯大樓與活躍噴射狀態", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    const b1 = g.world.buildings.find(x => x.c0 === 200);
    a.x = b1.c0 * 16 - 24; a.y = g.world.groundY; a.skillHoldT = 0.40;
    g.abilities.cast(a, 0.4, 0, 0);
    expect(g.nitro.gasBuildings.size).toBe(1);
    g.nitro.reset();
    expect(g.nitro.gasBuildings.size).toBe(0);
    expect(g.nitro.rockets.size).toBe(0);
  });
});
