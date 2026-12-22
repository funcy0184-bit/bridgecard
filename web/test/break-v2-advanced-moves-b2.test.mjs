// 斷界之拳 V2｜進階動作包第二彈（崩壞者 × 百鬼之主 × 地葬之王）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));

function bootSim() {
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
  });
  const files = [
    "src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js",
    "src/camera.js", "src/director.js", "src/abilities.js", "src/prism.js",
    "src/anchor.js", "src/nitro.js", "src/wormhole.js", "src/polarity.js", "src/colossus.js", "src/stasis.js",
    "src/fighter.js", "src/ai.js", "src/game.js",
    "src/archetypeAdvancedMovesB2.js",
  ];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "vs_ai", slowT: 0, slowScale: 1, matchElapsed: 0,
    sfx: new Sfx(), particles: new Particles(400), debris: new DebrisPool(100),
    dustBurst() {}, chargeEnvironmentFX() {}, onCellDestroyed() {}, onCollapse() {},
    wallCrashFX() {}, wallBounceFX() {}, groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); }, slowmo() {},
    hits: [], combo: [], heat: 0,
    applyHit(att, def, h) {
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      if (h.comboTag) this.combo.push(h.comboTag);
      return "hit";
    },
    registerComboHit(att, def, o) { this.combo.push(typeof o === "string" ? o : o && o.tag); return this.combo.length; },
    odAddHeat() {}, odStealHeat() {},
  };
  g.world = new World(g); g.fx = new FX(g); g.abilities = new AbilitySystem(g);
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  const api = ctx.OverdriveAdvancedMovesB2;
  const B2 = api.install(g);
  return { g, B2, api };
}

describe("V4.4 進階動作包第二彈：崩壞者 × 百鬼之主 × 地葬之王", () => {
  it("index.html 在 archetypeAdvancedMoves.js 後載入第二彈外掛且掛載 9 組新變招", () => {
    const html = read("index.html");
    const i1 = html.indexOf("src/archetypeAdvancedMoves.js");
    const i2 = html.indexOf("src/archetypeAdvancedMovesB2.js");
    expect(i1).toBeGreaterThan(0);
    expect(i2).toBeGreaterThan(i1);
    const { api } = bootSim();
    expect(api.VARIANTS.length).toBe(9);
  });

  it("崩壞者：撞牆反方向蹬牆折返火箭拳、高空隕石踏地二段震、穿樓熱機追擊", () => {
    const { g, B2 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("breaker");

    // 1. 撞牆折返重擊
    a.meteorActive = true; a.vx = 1200; a.onGround = false;
    B2.onBreakerWallHit(a);
    expect(B2.tryBreakerWallRebound(a, -1)).toBe(true);
    expect(a.vx).toBeLessThan(-1500);
    expect(B2.visualOverride(a).skillVariant).toBe("breaker_wall_rebound_smash");

    // 2. 超級跳高空隕石踏地二段震
    a.onGround = false; a.superJumpActive = true; a.y = g.world.groundY - 220;
    expect(B2.tryBreakerMeteorDive(a, 1)).toBe(true);
    expect(a.vy).toBeGreaterThan(1500);
    a.y = g.world.groundY; a.onGround = true;
    b.x = a.x + 160; b.y = g.world.groundY;
    B2.step(1 / 60);
    expect(g.combo).toContain("METEOR AFTERSHOCK!");
    expect(b.vy).toBeLessThan(-500);

    // 3. 穿樓熱機追擊
    a.thermalT = 2.0;
    B2.openBreakerThermalFollow(a, b, 6);
    expect(B2.tryBreakerThermalFollow(a)).toBe(true);
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(1400);
  });

  it("百鬼之主：影獸換位閃身（扣 15 氣）、三鬼圍殺夾擊陣、巨骸護主反震", () => {
    const { g, B2 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("hyakki");
    a.chakra = 50;

    // 召喚 2 隻小鬼
    g.abilities.cast(a, 0.5, 1, 0);
    const imps = g.abilities.shikigami.filter(s => s.owner === a && !s.isGiant);
    expect(imps.length).toBeGreaterThanOrEqual(2);
    imps[0].x = b.x + 40; imps[0].y = b.y - 30;
    const oldX = a.x;

    // 1. 下 + L 影獸換位閃身
    expect(B2.trySummonerImpSwap(a, 1)).toBe(true);
    expect(a.x).toBeCloseTo(b.x + 40, 1);
    expect(imps[0].x).toBeCloseTo(oldX, 1);
    expect(a.chakra).toBe(35);

    // 2. J3 命中觸發三鬼圍殺夾擊陣
    B2.triggerSummonerPincer(a, b, "jab3", false);
    B2.step(0.2);
    expect(g.combo).toContain("PINCER BLITZ!");

    // 3. 巨骸護主反震
    g.abilities.cast(a, 1.0, 1, 0);
    b.x = a.x + 80; b.y = a.y;
    B2.triggerGiantGuardCounter(a, b);
    expect(g.combo).toContain("GIANT GUARD COUNTER!");
  });

  it("地葬之王：雙石夾心粉碎、空中浮石衝浪、岩柱彈射台", () => {
    const { g, B2 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("earthking");

    // 補 3 顆護身衛星石
    g.abilities.spawnOrbitRock(a);
    g.abilities.spawnOrbitRock(a);
    g.abilities.spawnOrbitRock(a);

    // 1. 撞牆後雙石夾心粉碎
    B2.openEarthSandwich(a, b, b.x + 20, 1);
    expect(B2.tryEarthSandwich(a)).toBe(true);
    expect(g.combo).toContain("ROCK SANDWICH!");

    // 2. 空中浮石衝浪滑行並撞飛敵人
    a.onGround = false; a.y = g.world.groundY - 120;
    b.x = a.x + 40; b.y = a.y;
    expect(B2.tryEarthStoneSurf(a, 1)).toBe(true);
    expect(a.vy).toBe(0);
    B2.step(0.05);
    expect(g.combo).toContain("STONE SURF!");

    // 3. 岩柱彈射台
    a.onGround = true; a.y = g.world.groundY - 80;
    g.abilities.pillars.push({ owner: a, x: a.x, w: 64, topY: a.y, life: 5 });
    const prevProj = g.abilities.projectiles.length;
    expect(B2.tryEarthPillarCatapult(a)).toBe(true);
    expect(a.vy).toBeLessThan(-900);
    expect(g.abilities.projectiles.length).toBe(prevProj + 2);
  });
});
