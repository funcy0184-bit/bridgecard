// 斷界之拳 V2｜V5.0 Step 0：fighter.resolvedConfig 全域設定解耦與 1P/2P 隔離驗證
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));

function bootFullGame({ withHooks = false } = {}) {
  const noop = () => {};
  const mockCtx2d = new Proxy({}, { get: () => noop });
  const mockCanvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => mockCtx2d,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: noop,
  };
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
    document: {
      querySelector: sel => (sel === "#game" ? mockCanvas : null),
      querySelectorAll: () => [],
      createElement: () => ({ width: 1280, height: 720, getContext: () => mockCtx2d, style: {} }),
    },
  });
  ctx.globalThis = ctx;

  const files = [
    "src/util.js",
    "src/configResolver.js",
    "src/sfx.js",
    "src/input.js",
    "src/world.js",
    "src/particles.js",
    "src/camera.js",
    "src/director.js",
    "src/abilities.js",
    "src/prism.js",
    "src/anchor.js",
    "src/nitro.js",
    "src/wormhole.js",
    "src/polarity.js",
    "src/colossus.js",
    "src/stasis.js",
    "src/fighter.js",
    "src/ai.js",
    "src/renderer.js",
    "src/game.js",
  ];
  if (withHooks) {
    files.push("src/archetypeIdentity.js", "src/archetypeSkillUpgrades.js");
  }
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });

  const get = n => vm.runInContext(n, ctx);
  const Game = get("Game");
  const tuneCopy = JSON.parse(JSON.stringify(tuning));
  const g = new Game(tuneCopy);
  g.mode = "fight";
  g.playMode = "vs_2p";
  g.world.generate(2026);
  g.fighters[0].reset(170 * 16, 1);
  g.fighters[1].reset(195 * 16, -1);
  return { g, get, ctx };
}

describe("V5.0 Step 0: configResolver & per-fighter fighter.resolvedConfig", () => {
  it("keeps 100% Lv5 baseline parity with tuning.json when activeModifiers is empty", () => {
    const { g, get } = bootFullGame();
    const resolveFighterConfig = get("resolveFighterConfig");
    const DEFAULT_LV5_CONFIG = get("DEFAULT_LV5_CONFIG");

    expect(DEFAULT_LV5_CONFIG).not.toBe(g.tune);
    expect(DEFAULT_LV5_CONFIG.combat.hp).toBe(tuning.combat.hp);

    const p1 = g.fighters[0];
    const p2 = g.fighters[1];
    expect(p1.activeModifiers).toEqual([]);
    expect(p2.activeModifiers).toEqual([]);
    expect(p1.resolvedConfig).not.toBe(p2.resolvedConfig);
    expect(p1.resolvedConfig).not.toBe(DEFAULT_LV5_CONFIG);

    // Core sections match tuning.json numerically
    expect(p1.resolvedConfig.combat.hp).toBe(tuning.combat.hp);
    expect(p1.resolvedConfig.combat.baseLightDmg).toBe(tuning.combat.baseLightDmg);
    expect(p1.resolvedConfig.combat.baseHeavyKb).toBe(tuning.combat.baseHeavyKb);
    expect(p1.resolvedConfig.combat.chakra.skillCost).toBe(tuning.combat.chakra.skillCost);
    expect(p1.resolvedConfig.combat.regen.regenDelaySec).toBe(tuning.combat.regen.regenDelaySec);
    expect(p1.resolvedConfig.movement.runSpeed).toBe(tuning.movement.runSpeed);
    expect(p1.resolvedConfig.charge.maxSec).toBe(tuning.charge.maxSec);
    expect(p1.resolvedConfig.allKeyCharge.tapThresholdMs).toBe(tuning.characters.breaker.allKeyCharge.tapThresholdMs);

    // All 10 archetypes match tuning.json
    for (const id of ["breaker", "hyakki", "earthking", "prism", "anchor", "nitro", "wormhole", "polarity", "colossus", "stasis"]) {
      expect(p1.resolvedConfig.characters[id].ability).toEqual(tuning.characters[id].ability);
    }

    // Pure function check: resolveFighterConfig never mutates baseConfig
    const snapBefore = JSON.stringify(p1.baseConfig);
    const out = resolveFighterConfig(p1.baseConfig, [
      { path: "maxHp", op: "mul", value: 2 },
      { path: "prismMaxCount", op: "set", value: 1 },
    ]);
    expect(out.combat.hp).toBe(tuning.combat.hp * 2);
    expect(out.prism.prismMaxCount).toBe(1);
    expect(JSON.stringify(p1.baseConfig)).toBe(snapBefore);
  });

  it("strictly isolates P1 and P2 configs and gameplay limits (maxHp, prismMaxCount, earthRocks, anchorMaxRange)", () => {
    const { g, get } = bootFullGame();
    const recomputeResolvedConfig = get("recomputeResolvedConfig");
    const DEFAULT_LV5_CONFIG = get("DEFAULT_LV5_CONFIG");

    const [p1, p2] = g.fighters;
    p1.setChar("prism");
    p2.setChar("prism");

    // Apply modifiers ONLY to P1
    p1.activeModifiers = [
      { path: "maxHp", op: "mul", value: 2 },
      { path: "prismMaxCount", op: "set", value: 1 },
      { path: "prism.speedMult", op: "set", value: 1.85 },
      { path: "movement.runSpeed", op: "mul", value: 1.25 },
      { path: "anchor.maxRange", op: "add", value: 140 },
      { path: "maxHoverRocks", op: "set", value: 1 },
    ];
    recomputeResolvedConfig(p1);
    p1.reset(170 * 16, 1);
    p2.reset(195 * 16, -1);

    // Verify P1 has modified values while P2 & DEFAULT_LV5_CONFIG stay at Lv5 baseline
    expect(p1.hp).toBe(tuning.combat.hp * 2);
    expect(p2.hp).toBe(tuning.combat.hp);
    expect(p1.resolvedConfig.prism.prismMaxCount).toBe(1);
    expect(p2.resolvedConfig.prism.prismMaxCount).toBe(tuning.characters.prism.ability.prismMaxCount);
    expect(p1.resolvedConfig.prism.prismSpeedMult).toBeCloseTo(1.85, 5);
    expect(p2.resolvedConfig.prism.prismSpeedMult).toBe(tuning.characters.prism.ability.prismSpeedMult);
    expect(p1.resolvedConfig.movement.runSpeed).toBeCloseTo(tuning.movement.runSpeed * 1.25, 5);
    expect(p2.resolvedConfig.movement.runSpeed).toBe(tuning.movement.runSpeed);
    expect(p1.resolvedConfig.anchor.anchorMaxRange).toBe(tuning.characters.anchor.ability.anchorMaxRange + 140);
    expect(p2.resolvedConfig.anchor.anchorMaxRange).toBe(tuning.characters.anchor.ability.anchorMaxRange);
    expect(DEFAULT_LV5_CONFIG.combat.hp).toBe(tuning.combat.hp);
    expect(DEFAULT_LV5_CONFIG.characters.prism.ability.prismMaxCount).toBe(tuning.characters.prism.ability.prismMaxCount);

    // Live Prism gameplay check: P1 capped at 1 mirror, P2 capped at 2 mirrors
    g.prism.placeMirror(p1, 0);
    g.prism.placeMirror(p1, 1);
    expect(g.prism.mirrors.filter(m => m.owner === p1).length).toBe(1);

    g.prism.placeMirror(p2, 0);
    g.prism.placeMirror(p2, -1);
    expect(g.prism.mirrors.filter(m => m.owner === p2).length).toBe(tuning.characters.prism.ability.prismMaxCount);

    // Live Earth gameplay check: P1 capped at 1 hover/orbit rock, P2 gets 2+ rocks
    p1.setChar("earthking");
    p2.setChar("earthking");
    g.abilities.spawnOrbitRock(p1);
    g.abilities.spawnOrbitRock(p1);
    expect(g.abilities.getOrbitRocks(p1).length).toBe(1);

    g.abilities.spawnOrbitRock(p2);
    g.abilities.spawnOrbitRock(p2);
    expect(g.abilities.getOrbitRocks(p2).length).toBe(2);
  });

  it("enforces hard safety clamps on extreme speeds, negative durations/cooldowns, and non-positive HP", () => {
    const { g, get } = bootFullGame();
    const resolveFighterConfig = get("resolveFighterConfig");

    const extreme = resolveFighterConfig(g.defaultLv5Config, [
      { path: "maxHp", op: "set", value: -500 },
      { path: "physics.maxSpeed", op: "set", value: 99999 },
      { path: "prismMaxSpeed", op: "set", value: 99999 },
      { path: "anchorZipSpeed", op: "set", value: 99999 },
      { path: "nitroBoostCap", op: "set", value: 99999 },
      { path: "wormholeMaxSpeed", op: "set", value: 99999 },
      { path: "polarityMaxSpeed", op: "set", value: 99999 },
      { path: "colossusMaxSpeed", op: "set", value: 99999 },
      { path: "stasisMaxLaunchSpeed", op: "set", value: 99999 },
      { path: "prismDurationSec", op: "set", value: -10 },
      { path: "anchorWhiffRecoverySec", op: "set", value: -5 },
      { path: "combat.regen.regenDelaySec", op: "set", value: -3 },
      { path: "movement.runSpeed", op: "set", value: 99999 },
    ]);

    expect(extreme.combat.hp).toBeGreaterThanOrEqual(1);
    expect(extreme.physics.maxSpeed).toBeLessThanOrEqual(4000);
    expect(extreme.prism.prismMaxSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.anchor.anchorZipSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.nitro.nitroBoostCap).toBeLessThanOrEqual(2600);
    expect(extreme.wormhole.wormholeMaxSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.polarity.polarityMaxSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.colossus.colossusMaxSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.stasis.stasisMaxLaunchSpeed).toBeLessThanOrEqual(2650);
    expect(extreme.movement.runSpeed).toBeLessThanOrEqual(2600);
    expect(extreme.prism.prismDurationSec).toBeGreaterThanOrEqual(0);
    expect(extreme.anchor.anchorWhiffRecoverySec).toBeGreaterThanOrEqual(0);
    expect(extreme.combat.regen.regenDelaySec).toBeGreaterThanOrEqual(0);
  });

  it("snapshots entity config and safely handles owner changes (Prism reflect & Anchor bola hijack)", () => {
    const { g, get } = bootFullGame();
    const recomputeResolvedConfig = get("recomputeResolvedConfig");
    const [p1, p2] = g.fighters;

    // Give P1 custom prism speedMult & anchor range
    p1.setChar("prism");
    p1.activeModifiers = [{ path: "prismSpeedMult", op: "set", value: 1.7 }];
    recomputeResolvedConfig(p1);
    p2.setChar("earthking");

    // 1. Prism mirror snapshot + projectile reflection (owner switches P2 -> P1)
    const mirror = g.prism.placeMirror(p1, 0);
    expect(mirror).toBeTruthy();
    expect(mirror.cfg.prismSpeedMult).toBeCloseTo(1.7, 5);

    const rock = g.abilities.spawnHoverRock(p2, mirror.cx - 80, mirror.cy);
    expect(rock).toBeTruthy();
    expect(rock.cfg).toBeTruthy();
    rock.stoneMode = "DIRECT";
    rock.vx = 900;
    rock.vy = 0;
    g.prism.prev.set(rock, { x: mirror.cx - 60, y: mirror.cy });
    rock.x = mirror.cx + 60;
    rock.y = mirror.cy;

    expect(() => g.prism.tryBounce(rock, mirror, "projectile")).not.toThrow();
    expect(rock.owner).toBe(p1);
    expect(Number.isFinite(rock.vx)).toBe(true);
    expect(Number.isFinite(rock.vy)).toBe(true);

    // 2. Anchor bola hijack of enemy imp (owner switches P2 -> P1)
    p1.setChar("anchor");
    p2.setChar("hyakki");
    g.abilities.castHyakki(p2, 0.1, -1, 0);
    const imp = g.abilities.shikigami.find(s => s.owner === p2);
    expect(imp).toBeTruthy();
    expect(imp.cfg).toBeTruthy();

    const fakeChain = { owner: p1, x: imp.x, y: imp.y, targetKind: "shikigami", target: imp, cfg: g.anchor.cfg(p1) };
    expect(() => g.anchor.releaseBolaHijack(p1, fakeChain)).not.toThrow();
    expect(imp.owner).toBe(p1);
    expect(() => g.abilities.update(1 / 60)).not.toThrow();
    expect(Number.isFinite(imp.vx)).toBe(true);
    expect(Number.isFinite(imp.vy)).toBe(true);
  });

  it("syncs F2 live tuning edits via syncConfigFromTune() while preserving per-fighter modifiers, and recomputes on F3 cycleArchetype", () => {
    const { g, get } = bootFullGame();
    const recomputeResolvedConfig = get("recomputeResolvedConfig");
    const [p1, p2] = g.fighters;

    p1.setChar("prism");
    p2.setChar("prism");
    p1.activeModifiers = [
      { path: "maxHp", op: "mul", value: 2 },
      { path: "prismMaxCount", op: "set", value: 1 },
    ];
    recomputeResolvedConfig(p1);

    // Simulate F2 slider changes on g.tune
    g.tune.combat.hp = 1800;
    g.tune.characters.prism.ability.prismMaxCount = 3;
    g.syncConfigFromTune();

    // P2 gets new Lv5 baseline immediately; P1 preserves its modifiers on top of the new baseline
    expect(g.defaultLv5Config.combat.hp).toBe(1800);
    expect(p2.resolvedConfig.combat.hp).toBe(1800);
    expect(p2.resolvedConfig.prism.prismMaxCount).toBe(3);
    expect(p1.resolvedConfig.combat.hp).toBe(3600);
    expect(p1.resolvedConfig.prism.prismMaxCount).toBe(1);

    // Simulate F3 archetype cycle on P1
    const prevId = p1.charId;
    const nextArch = g.cycleArchetype(0);
    expect(nextArch).toBeTruthy();
    expect(p1.charId).not.toBe(prevId);
    expect(p1.ch).toBe(p1.resolvedConfig.characters[p1.charId]);
    expect(p1.resolvedConfig.combat.hp).toBe(3600);
    // P2 unaffected by P1's cycle
    expect(p2.charId).toBe("prism");
    expect(p2.resolvedConfig.combat.hp).toBe(1800);
  });

  it("prevents archetypeIdentity and archetypeSkillUpgrades hooks from mutating global g.tune", () => {
    const { g, get } = bootFullGame({ withHooks: true });
    const [p1, p2] = g.fighters;
    p1.setChar("earthking");
    p2.setChar("breaker");

    const origMove = g.tune.movement;
    const origPhys = g.tune.physics;
    const origMaxRocks = g.tune.characters.earthking.ability.earthRocks.maxHoverRocks;

    // Force OVERDRIVE FLOW in skill upgrades
    const U = get("OverdriveSkillUpgrades");
    if (U && U.config) U.config.forceFlow = true;

    // Step fighter updates (exercises archetypeIdentity hook) and spawnOrbitRock (exercises archetypeSkillUpgrades hook)
    p1.update(1 / 60);
    p2.update(1 / 60);
    g.abilities.spawnOrbitRock(p1);

    expect(g.tune.movement).toBe(origMove);
    expect(g.tune.physics).toBe(origPhys);
    expect(g.tune.characters.earthking.ability.earthRocks.maxHoverRocks).toBe(origMaxRocks);
    // Also restored on p1.resolvedConfig after spawnOrbitRock completes
    expect(p1.resolvedConfig.earth.earthRocks.maxHoverRocks).toBe(origMaxRocks);
  });
});
