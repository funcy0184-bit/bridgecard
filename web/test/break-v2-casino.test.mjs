// 斷界之拳 V2｜地下賭場：模組接得起來，且賭場自己的 15 項規則測試全過
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const dir = new URL("../public/break-v2/casino/", import.meta.url);

describe("地下賭場", () => {
  it("橋接器載得起來（少匯出一個名字，整個模式就會打不開）", async () => {
    const m = await import("../public/break-v2/casino/casinoBridge.js");
    expect(typeof m.OverdriveCasinoBridge.launch).toBe("function");
    expect(globalThis.OverdriveCasinoBridge).toBe(m.OverdriveCasinoBridge);
  });

  it("每個檔案具名匯入的東西，來源檔都真的有匯出", async () => {
    for (const f of readdirSync(dir).filter(n => n.endsWith(".js") && !n.includes(".test."))) {
      for (const [, names, from] of readFileSync(new URL(f, dir), "utf8").matchAll(/import\s*\{([^}]+)\}\s*from\s*'(\.\/[^']+)'/g)) {
        const src = await import(new URL(from, dir).href);
        for (const n of names.split(",").map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) expect(Object.keys(src), `${f} ← ${from}`).toContain(n);
      }
    }
  });

  it("戰鬥中按著按鈕時不重建按鈕列，放開後恢復更新", async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const ui = Object.create(CasinoOverlayUI.prototype);
    ui.liveEl = { innerHTML: "舊按鈕" };
    const snap = { roundIndex: 1, roundsPerRun: 5, chips: 900, interventions: [] };
    ui._liveHeldAt = Date.now(); ui.renderLiveHUD(snap);
    expect(ui.liveEl.innerHTML).toBe("舊按鈕");
    ui._liveHeldAt = 0; ui.renderLiveHUD(snap);
    expect(ui.liveEl.innerHTML).toContain("掀桌接管");
  });

  it("抽卡畫面會寫出每張卡的效果說明", async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const { generateDraftChoices } = await import("../public/break-v2/casino/roguelikeDraft.js");
    const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
    const ui = Object.create(CasinoOverlayUI.prototype); ui.screenEl = { innerHTML: "" };
    const p1Build = { archetype: "OVERCHARGE", level: 1, cards: [] };
    const draftChoices = generateDraftChoices(p1Build, 1, tuning, () => 0.4);
    ui._renderDraft({ draftChoices, p1Build, roundIndex: 1, chips: 1000 });
    expect(draftChoices).toHaveLength(3);
    for (const c of draftChoices) { const t = c.nextLevelSummary || c.desc; expect(t).toBeTruthy(); expect(ui.screenEl.innerHTML).toContain(t); }
    expect(ui.screenEl.innerHTML).toContain("Lv.1 → Lv.2");
  });

  it("離開賭場時，等級弱化與詞條不會跟著角色進其他模式", async () => {
    const { OverdriveCasinoBridge } = await import("../public/break-v2/casino/casinoBridge.js");
    const b = Object.create(Object.getPrototypeOf(OverdriveCasinoBridge.getInstance()));
    const fighterPool = [0, 1, 2, 3].map(() => ({ activeModifiers: [{ path: "combat.hp", op: "mul", value: 0.8 }], resolvedConfig: {}, aiCapabilities: {} }));
    let atTitle = null;
    const g = { fighterPool, setBattleTimeScale() {}, toTitle() { atTitle = fighterPool.map(f => [f.activeModifiers.length, f.resolvedConfig, f.aiCapabilities]); } };
    b._game = () => g; b.gasClouds = [];
    b.exitToLobby();
    expect(atTitle).toEqual(Array(4).fill([0, null, null]));
  });

  it("賭場規則測試（獨立腳本）全部通過", () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL("casino_roguelike.test.js", dir))], { encoding: "utf8" });
    const [, passed, failed] = out.match(/SUMMARY: (\d+) passed, (\d+) failed/);
    expect(+failed).toBe(0); expect(+passed).toBeGreaterThanOrEqual(15);
  });
});

// 用真的遊戲程式（世界、術式、鏡面、角色）跑嫁接卡
function bootSim() {
  const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 1000 }, Math });
  for (const f of ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "fighter", "ai", "game"]) vm.runInContext(read(`src/${f}.js`), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const g = {
    tune: JSON.parse(read("config/tuning.json")), W: 1280, H: 720, time: 0, hitstopT: 0, hitstopTarget: -1, mode: "fight", playMode: "watch", slowT: 0, slowScale: 1,
    dustBurst() {}, chargeEnvironmentFX() {}, onCellDestroyed() {}, onCollapse() {}, wallCrashFX() {}, wallBounceFX() {}, groundSmashFX() {}, hitstop() {}, slowmo() {},
    applyHit() { return "hit"; }, registerComboHit() {}, odAddHeat() {}, odStealHeat() {},
  };
  g.sfx = new (get("Sfx"))(); g.particles = new (get("Particles"))(400); g.debris = new (get("DebrisPool"))(100);
  g.world = new (get("World"))(g); g.fx = new (get("FX"))(g); g.abilities = new (get("AbilitySystem"))(g); g.prism = new (get("PrismSystem"))(g);
  const Fighter = get("Fighter");
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "breaker")];
  g.cam = new (get("Camera"))(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1); g.fighters[1].reset(190 * 16, -1);
  return g;
}
async function graftSim(cap) {
  const { GraftCompanions, GRAFT_CONFIG } = await import("../public/break-v2/casino/graftCompanions.js");
  const g = bootSim(), [a, b] = g.fighters, gc = new GraftCompanions();
  a.aiCapabilities = cap ? { [cap]: true } : {};
  a.resolvedConfig.characters.earthking.ability.earthRocks.maxHoverRocks = 2;
  gc.start(g);
  const run = sec => { for (let t = 0; t < sec; t += 1 / 60) gc.step(g, 1 / 60); };
  return { g, a, b, run, C: GRAFT_CONFIG };
}

describe("地下賭場｜嫁接卡真的有效果", () => {
  it("沒有嫁接的角色什麼都不會生成", async () => {
    const { g, a, run } = await graftSim(null);
    run(8);
    expect([g.abilities.shikigami.length, g.prism.mirrors.length, g.abilities.projectiles.length]).toEqual([0, 0, 0]);
    expect(a.graftOrbit).toBe(false);
  });

  it("小鬼：自動召喚一隻影獸，不會疊加，消失後等冷卻才補", async () => {
    const { g, a, run, C } = await graftSim("hasGraftedImp");
    run(4);
    expect(g.abilities.shikigami.map(s => [s.owner === a, s.species])).toEqual([[true, "hound"]]);
    g.abilities.shikigami.length = 0;
    run(C.imp.respawnSec - 0.5); expect(g.abilities.shikigami.length).toBe(0);
    run(1); expect(g.abilities.shikigami.length).toBe(1);
  });

  it("力場鏡：對手被打飛才架鏡，真的把人往回彈，而且有冷卻", async () => {
    const { g, a, b, run } = await graftSim("hasGraftedMirror");
    run(2); expect(g.prism.mirrors.length).toBe(0);
    Object.assign(b, { x: a.x + 150, y: g.world.surfaceY(a.x, 0) - 200, vx: 1200, vy: -200, launched: true, onGround: false });
    const w = g.world; w.mat.fill(0); // 清空場地，確定路上沒有牆
    run(0.03);
    expect(g.prism.mirrors.length).toBe(1);
    expect(g.prism.mirrors[0].owner).toBe(a);
    for (let i = 0; i < 60 && b.vx > 0; i++) { g.prism.capture(); b.x += b.vx / 120; b.y += b.vy / 120; g.prism.update(1 / 120); g.time += 1 / 120; }
    expect(b.vx).toBeLessThan(-300); expect(b.vy).toBeLessThan(-300);
    g.prism.mirrors.length = 0; b.vx = 1200;
    run(1); expect(g.prism.mirrors.length).toBe(0);
  });

  it("衛星石：開場兩顆、不會自己過期、用掉一顆慢慢補一顆，並交給核心的出拳／抵消規則", async () => {
    const { g, a, run, C } = await graftSim("hasGraftedOrbitRocks");
    run(0.1);
    expect(a.graftOrbit).toBe(true);
    expect(g.abilities.getOrbitRocks(a).length).toBe(2);
    for (let i = 0; i < 20 * 60; i++) { g.abilities.update(1 / 60); run(1 / 60); }
    expect(g.abilities.getOrbitRocks(a).length).toBe(2);
    expect(g.abilities.consumeOrbitRock(a)).toBe(true);
    run(C.orbit.refillSec - 0.5); expect(g.abilities.getOrbitRocks(a).length).toBe(1);
    run(1); expect(g.abilities.getOrbitRocks(a).length).toBe(2);
  });

  it("地葬 Lv1 的地柱上限是 0：放術不會讓遊戲凍結，也不長石柱", () => {
    const g = bootSim(), a = g.fighters[0];
    a.setChar("earthking"); a.reset(172 * 16, 1);
    a.resolvedConfig.characters.earthking.ability.maxPillars = 0;
    expect(g.abilities.castEarthKing(a, 1, 1).count).toBe(0);
    expect(g.abilities.pillars.length).toBe(0);
  });
});

describe("地下賭場｜手機接管", () => {
  it("交回 AI 時收起觸控鍵並放開按住的方向；沒開觸控鍵就不動", async () => {
    const { OverdriveCasinoBridge } = await import("../public/break-v2/casino/casinoBridge.js");
    const b = Object.create(Object.getPrototypeOf(OverdriveCasinoBridge.getInstance()));
    const calls = [], pad = { active: true, releaseAll: () => calls.push("release"), show: v => calls.push(v) };
    b._hidePad({ pad }); expect(calls).toEqual(["release", false]);
    pad.active = false; b._hidePad({ pad }); b._hidePad({}); expect(calls).toHaveLength(2);
  });
});

describe("地下賭場｜等級鎖", () => {
  const setup = async caps => {
    const { installLevelGates, stepLevelGates, clearLevelGates } = await import("../public/break-v2/casino/levelGates.js");
    const g = bootSim(), a = g.fighters[0];
    g.fighterPool = g.fighters;
    installLevelGates(g); installLevelGates(g);
    a.aiCapabilities = caps;
    return { g, a, stepLevelGates, clearLevelGates };
  };

  it("鎖住的招放不出來；解鎖或不在賭場時照常", async () => {
    const { g, a } = await setup({ archetype: "OVERCHARGE", canThermalMomentum: false, canBulldozerSlab: false });
    a.triggerThermalMomentum(); expect(a.thermalT || 0).toBe(0);
    expect(g.abilities.spawnBulldozerSlab(a, 0.5)).toBe(null);
    a.aiCapabilities = { archetype: "OVERCHARGE", canThermalMomentum: true };
    a.triggerThermalMomentum(); expect(a.thermalT).toBeGreaterThan(0);
    a.thermalT = 0; a.aiCapabilities = null;
    a.triggerThermalMomentum(); expect(a.thermalT).toBeGreaterThan(0);
  });

  it("開打後才建立的進階招模組也會補上鎖，而且不會重複包", async () => {
    const { g, a, stepLevelGates } = await setup({ archetype: "EARTH", canStoneStep: false });
    let n = 0; g.v5Moves = { stoneStep() { n++; return true; } };
    stepLevelGates(g); const once = g.v5Moves.stoneStep; stepLevelGates(g);
    expect(g.v5Moves.stoneStep).toBe(once);
    expect(g.v5Moves.stoneStep(a)).toBe(false);
    a.aiCapabilities = null; expect(g.v5Moves.stoneStep(a)).toBe(true); expect(n).toBe(1);
  });

  it("鏡界還不會碎鏡時，長按改成架鏡，不會白花查克拉", async () => {
    const { g, a } = await setup({ archetype: "PRISM", canShatterNova: false });
    a.setChar("prism"); a.reset(172 * 16, 1);
    g.prism.shatterNova(a);
    expect(g.prism.mirrors.filter(m => m.owner === a)).toHaveLength(1);
  });

  it("百鬼 Lv1 叫不出巨骸和冥鴉", async () => {
    const { g, a, } = await setup({ archetype: "SUMMONER", canSummonGiant: false, canSummonCrow: false });
    g.abilities.castHyakki(a, 1, 1, 0);
    expect(g.abilities.shikigami.length).toBeGreaterThan(0);
    expect(new Set(g.abilities.shikigami.map(s => s.species))).toEqual(new Set(["hound"]));
  });

  it("冷卻型的鎖離場後會清掉", async () => {
    const { g, a, stepLevelGates, clearLevelGates } = await setup({ archetype: "EARTH", canWallRefillRock: false });
    stepLevelGates(g); expect(a._upRefillCd).toBe(Infinity);
    clearLevelGates(g); expect(a._upRefillCd).toBe(0);
  });
});

describe("地下賭場｜熱機、岩盾、彈珠卡", () => {
  it("熱機反應爐：非崩壞系也能進熱機，下次蓄力從 45% 起跳", () => {
    const a = bootSim().fighters[0];
    a.setChar("prism"); a.reset(172 * 16, 1);
    a.resolvedConfig.characters.breaker.allKeyCharge.thermalStartCharge = 0.45;
    a.triggerThermalMomentum(); expect(a.thermalT || 0).toBe(0);
    a.graftThermal = true; a.triggerThermalMomentum(); expect(a.thermalT).toBeGreaterThan(0);
    a.enterCharge("attack"); expect(a.chargeU).toBeGreaterThanOrEqual(0.449);
  });

  it("岩盾震波：擋下攻擊才震，範圍外不打，有冷卻", async () => {
    const { GraftCompanions, GRAFT_CONFIG } = await import("../public/break-v2/casino/graftCompanions.js");
    const g = bootSim(), [a, b] = g.fighters, hits = [];
    g.applyHit = (att, def, h) => hits.push(h.comboTag);
    a.aiCapabilities = { slotOverrides: { subSlot: { abilityId: "earth_seismic_shield" } } };
    const gc = new GraftCompanions(); gc.start(g);
    b.x = a.x + 60; b.y = a.y;
    gc.step(g, 0.016); expect(hits).toEqual([]);
    a.state = "blockstun";
    gc.step(g, 0.016); gc.step(g, 0.016); expect(hits).toEqual(["SEISMIC GUARD"]);
    for (let t = 0; t < GRAFT_CONFIG.seismic.cooldownSec; t += 0.1) gc.step(g, 0.1);
    b.x = a.x + 400; gc.step(g, 0.1); expect(hits).toHaveLength(1);
  });
});

describe("牌桌介面", () => {
  const makeUI = async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const ui = Object.create(CasinoOverlayUI.prototype);
    ui.screenEl = { innerHTML: "", querySelector: () => null };
    ui.sfx = { sfxChip() {} }; ui._cardMap = new Map(); ui.errorMsg = "";
    ui._tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
    ui.form = { side: "p1", mainAmount: 200, sideBets: { dismember: 100 }, parlayKind: "", parlayAmount: 100 };
    ui.cb = { getChips: () => 1000 };
    return ui;
  };
  const click = (ui, key, val) => ui._onClick({ target: { closest: s => (s === `[data-${key}]` ? { dataset: { [key]: val } } : null) } });

  it("下注是一條算式：押注 × 賠率 = 拿回", async () => {
    const ui = await makeUI();
    ui._renderPreMatch({ roundIndex: 1, roundsPerRun: 5, chips: 1000, odds: { p1: 2.5, p2: 1.5 } });
    expect(ui.screenEl.innerHTML).toContain('data-count="200" data-count-key="bet"');
    expect(ui.screenEl.innerHTML).toContain('data-count="2.5"');
    expect(ui.screenEl.innerHTML).toContain('data-count="500" data-count-key="pay"');
    expect(ui.screenEl.innerHTML).toContain('data-count="300" data-count-key="stake"');
  });

  it("籌碼一枚一枚往上加，永遠不會押超過手上的（邊注先扣掉）", async () => {
    const ui = await makeUI();
    click(ui, "add", "500"); expect(ui.form.mainAmount).toBe(700);
    click(ui, "add", "500"); expect(ui.form.mainAmount).toBe(900);
    click(ui, "amt", "0"); expect(ui.form.mainAmount).toBe(0);
    click(ui, "amt", "ALL"); expect(ui.form.mainAmount).toBe(900);
  });

  it("推錢只到手上有的，最少留在 50；狠話一次一句，再按一次收回", async () => {
    const ui = await makeUI(); ui.form.sideBets = {}; ui.form.contracts = []; ui.sfx.sfxDare = () => {};
    expect(ui._setBet(5000)).toBe(true); expect(ui.form.mainAmount).toBe(1000); expect(ui._setBet(5000)).toBe(false);
    click(ui, "add", "-50"); expect(ui.form.mainAmount).toBe(950);
    click(ui, "dare", "blitz"); click(ui, "dare", "comeback"); expect(ui.form.contracts).toEqual(["comeback"]);
    click(ui, "dare", "comeback"); expect(ui.form.contracts).toEqual([]);
  });

  it("畫面上的「贏了拿」就是結算真的給的（含狠話）", async () => {
    const { CasinoManager } = await import("../public/break-v2/casino/casinoManager.js");
    const ui = await makeUI(), base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    const m = new CasinoManager(ui._tuning, { baseResolver: { baseConfig: base, resolveFighterConfig: null }, rng: () => 0.5 });
    m.startRun({ archetype: "PRISM", startLevel: 1 });
    ui.form = { side: "p1", mainAmount: 350, sideBets: {}, parlayKind: "", contracts: ["blitz"] };
    ui._renderPreMatch(m.getSnapshot());
    const shown = Number(/data-count="(\d+)" data-count-key="pay"/.exec(ui.screenEl.innerHTML)[1]);
    expect(m.placeWager({ side: "p1", amount: 350, contracts: ["blitz"] }).ok).toBe(true); m.startLiveMatch();
    expect(m.settleMatch({ winner: "p1", matchElapsed: 3, facts: { p1: { hp: 1 }, p2: {} } }).mainPayout).toBe(shown);
  });

  it("引擎沒有 DOM 也能載入，而且排在大廳前面；字型與授權都在", async () => {
    await import("../public/break-v2/ui/juice.js");
    expect(typeof globalThis.OverdriveJuice.morph).toBe("function");
    const el = { innerHTML: "" }; globalThis.OverdriveJuice.morph(el, "<b>x</b>"); expect(el.innerHTML).toBe("<b>x</b>");
    delete globalThis.OverdriveJuice;
    const base = new URL("../public/break-v2/", import.meta.url), html = readFileSync(new URL("index.html", base), "utf8");
    expect(html.indexOf("ui/juice.js")).toBeGreaterThan(0);
    expect(html.indexOf("ui/juice.js")).toBeLessThan(html.indexOf("src/selectScreen.js"));
    expect(readFileSync(new URL("ui/pixel-tc.woff2", base)).subarray(0, 4).toString()).toBe("wOF2");
    expect(readFileSync(new URL("ui/pixel-tc.LICENSE.txt", base), "utf8")).toContain("SIL OPEN FONT LICENSE");
  });
});

describe("地下賭場｜從零養成", () => {
  const load = async () => {
    const M = await import("../public/break-v2/casino/casinoManager.js"), D = await import("../public/break-v2/casino/roguelikeDraft.js");
    const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
    const base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    return { ...M, ...D, tuning, resolver: { baseConfig: base, resolveFighterConfig: null } };
  };
  const zero = { pow: 0, body: 0, agi: 0, chi: 0 }, full = { pow: 10, body: 10, agi: 10, chi: 10 };

  it("開局兩邊都是 Lv1、素質全 0，而且沒有術式", async () => {
    const { CasinoManager, tuning, resolver } = await load();
    const m = new CasinoManager(tuning, { baseResolver: resolver });
    for (const archetype of tuning.coreArchetypes) {
      m.startRun({ archetype, startLevel: 1 });
      for (const [b, r] of [[m.p1Build, m.p1Resolved], [m.p2Build, m.p2Resolved]]) {
        expect(b.level).toBe(1); expect(b.stats).toEqual(zero); expect(r.aiCapabilities.canUseSkill).toBe(false);
      }
    }
  });

  it("素人比正常角色弱、練滿比正常角色強；沒帶素質就跟正常角色一模一樣", async () => {
    const { buildFighterFromState, tuning, resolver } = await load();
    const get = stats => buildFighterFromState({ archetype: "PRISM", level: 5, cards: [], ...(stats ? { stats } : {}) }, tuning, resolver).resolvedConfig;
    const lo = get(zero), mid = get(null), hi = get(full);
    expect(mid.combat.hp).toBe(resolver.baseConfig.combat.hp); expect(mid.combat.attackSpeed).toBeUndefined();
    for (const f of [c => c.combat.hp, c => c.characters.prism.powerMult, c => c.movement.runSpeed, c => -c.combat.chakra.skillCost]) {
      expect(f(lo)).toBeLessThan(f(mid)); expect(f(mid)).toBeLessThan(f(hi));
    }
    expect(lo.combat.attackSpeed).toBeLessThan(1); expect(hi.combat.attackSpeed).toBeGreaterThan(1.5);
  });

  it("打完才有鍛鍊點，押中多一點；花完不能再加、每項最多 10、抽卡後素質會帶走", async () => {
    const { CasinoManager, tuning, resolver } = await load();
    const m = new CasinoManager(tuning, { baseResolver: resolver });
    m.startRun({ archetype: "EARTH", startLevel: 1 });
    expect(m.allocateStat("pow").ok).toBe(false);
    m.placeWager({ side: "p1", amount: 100 }); m.startLiveMatch(); m.settleMatch({ winner: "p1" }); m.proceedAfterSettlement();
    expect(m.statPoints).toBe(tuning.training.pointsPerRound + tuning.training.winBonus);
    m.statPoints = 5; let perk; for (let i = 0; i < 5; i++) perk = m.allocateStat("pow").perk;
    expect(perk.name).toBe("鐵拳"); expect(m.allocateStat("pow").reason).toBe("NO_POINTS");
    m.statPoints = 9; for (let i = 0; i < 5; i++) m.allocateStat("pow"); expect(m.allocateStat("pow").reason).toBe("STAT_MAXED");
    expect(m.allocateStat("nope").ok).toBe(false);
    m.selectDraftCard(m.draftChoices[0].id);
    expect(m.p1Build.stats).toEqual({ ...zero, pow: 10 }); expect(m.statPoints).toBe(4);
    expect(Object.values(m.p2Build.stats).reduce((a, b) => a + b)).toBe(tuning.training.opponentPoints[1]);
    m.resetRun(); expect(m.statPoints).toBe(0);
  });

  it("素質高的那邊賠率低", async () => {
    const { computeOdds, tuning } = await load();
    const b = stats => ({ archetype: "PRISM", level: 3, cards: [], stats });
    const o = computeOdds(b(full), b(zero), tuning); expect(o.p1).toBeLessThan(o.p2);
  });

  it("Lv1 按術不會放招也不花查克拉；抓摔只有普通版，流派身分會還回來", async () => {
    const { installLevelGates } = await import("../public/break-v2/casino/levelGates.js");
    const g = bootSim(), a = g.fighters[0]; g.fighterPool = g.fighters;
    installLevelGates(g);
    a.setChar("earthking"); a.reset(172 * 16, 1); a.chakra = 50;
    a.aiCapabilities = { archetype: "EARTH", canUseSkill: false };
    expect(a.releaseSkill(1, 1, 0).kind).toBe("barehand");
    expect([a.chakra, g.abilities.projectiles.length, g.abilities.pillars.length]).toEqual([50, 0, 0]);
    g.fighters[1].x = a.x + 40; g.fighters[1].y = a.y;
    g.abilities.throwInteract(a, 0.5, 1, 0);
    expect(g.abilities.projectiles.length).toBe(0); expect(a.charId).toBe("earthking");
    a.aiCapabilities = null; a.skillCd = 0; a.releaseSkill(0, 1, 0);
    expect(g.abilities.projectiles.length).toBeGreaterThan(0);
  });
});

describe("地下賭場｜條件、翻倍、小弟、恢復、練滿", () => {
  const manager = async (rng = () => 0.5) => {
    const { CasinoManager } = await import("../public/break-v2/casino/casinoManager.js");
    const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
    const base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    const m = new CasinoManager(tuning, { baseResolver: { baseConfig: base, resolveFighterConfig: null }, rng });
    m.startRun({ archetype: "PRISM", startLevel: 1 });
    return { m, tuning, C: tuning.casinoEconomy.contracts };
  };
  const play = (m, contracts, r) => { expect(m.placeWager({ side: "p1", amount: 200, contracts }).ok).toBe(true); m.startLiveMatch(); return m.settleMatch(r); };

  it("條件全做到才乘倍率；差一個，押中也沒收", async () => {
    const ok = { winner: "p1", matchElapsed: 10, facts: { p1: { hp: 0.8, limbsLost: 0, minHp: 0.6 }, p2: { limbsLost: 1 } } };
    let { m, C } = await manager(); const odds = m.currentOdds.p1;
    let s = play(m, ["blitz", "maim"], ok);
    expect(s.mainPayout).toBe(Math.round(200 * odds * Math.round(C.blitz.mult * C.maim.mult * 100) / 100));
    ({ m } = await manager());
    s = play(m, ["blitz", "comeback"], ok);
    expect(s.mainPayout).toBe(0); expect(s.mainResult).toBe("broken"); expect(s.contracts.map(c => c.hit)).toEqual([true, false]);
  });

  it("每場三句狠話：不重複、這一戰做得到、對手的專屬那句一定在，能斷手拆樓後至少有一句", async () => {
    const { pickDares } = await import("../public/break-v2/casino/casinoManager.js");
    const { tuning, C } = await manager(), D = tuning.casinoEconomy.dares, early = ["blitz", "healthy", "clean", "comeback"], ids = Object.keys(C);
    expect(Object.keys(D.lines).sort()).toEqual(ids.slice().sort());
    for (const pool of [early, ids]) for (const [arch, [sig]] of Object.entries(D.signature)) for (let i = 0; i < 40; i++) {
      const d = pickDares(pool, arch, D, Math.random);
      expect(new Set(d).size).toBe(3); expect(d.every(x => pool.includes(x))).toBe(true); expect(d).toContain(sig);
      if (pool === ids) expect(d.some(x => D.hot.includes(x))).toBe(true);
    }
  });

  it("開打後看得到狠話做到哪，跟結算的判定一致", async () => {
    const cases = { blitz: { matchElapsed: 99 }, intact: { facts: { p1: { limbsLost: 1 } } }, maim: { facts: { p2: { limbsLost: 1 } } }, wreck: { buildingsDestroyed: 2 }, comeback: { facts: { p1: { hp: 0.4, minHp: 0.1 } } }, healthy: { facts: { p1: { hp: 0.3 } } }, clean: {} };
    for (const [id, r] of Object.entries(cases)) {
      const { m } = await manager(); m.placeWager({ side: "p1", amount: 100, contracts: [id] }); m.startLiveMatch();
      const [d] = m.dareStatus(r), s = m.settleMatch({ winner: "p1", ...r });
      expect([id, d.tone === "ok"]).toEqual([id, s.contracts[0].hit]);
    }
  });

  it("條件最多三個，亂填的不收", async () => {
    const { m } = await manager();
    expect(m.placeWager({ side: "p1", amount: 50, contracts: ["blitz", "intact", "maim", "wreck"] }).reason).toBe("INVALID_CONTRACTS");
    expect(m.placeWager({ side: "p1", amount: 50, contracts: ["hack"] }).reason).toBe("INVALID_CONTRACTS");
    expect(m.chips).toBe(1000);
  });

  it("翻倍：贏了多賺一倍、輸了吐回去就停，賠錢的場次不能賭", async () => {
    let { m } = await manager(() => 0.1); let s = play(m, [], { winner: "p1" }); const c0 = m.chips;
    expect(m.doubleUp()).toMatchObject({ ok: true, won: true }); expect(m.chips).toBe(c0 + s.netProfit);
    m.rng = () => 0.9; m.doubleUp(); expect(m.chips).toBe(c0 - s.netProfit); expect(m.doubleUp().ok).toBe(false);
    ({ m } = await manager()); play(m, [], { winner: "p2" }); expect(m.doubleUp().ok).toBe(false);
  });

  it("請小弟：第一戰不能請、越請越貴、留得住一注、抽卡後還在、開新局清空", async () => {
    const { m, tuning } = await manager();
    expect(m.hireCrew("thug").reason).toBe("TOO_EARLY");
    play(m, [], { winner: "p1" }); m.proceedAfterSettlement(); m.selectDraftCard(m.draftChoices[0].id);
    const a = m.hireCost("thug"), before = m.chips;
    expect(m.hireCrew("thug").ok).toBe(true); expect(m.chips).toBe(before - a); expect(m.hireCost("thug")).toBeGreaterThan(a);
    m.chips = m.hireCost("thug") + 10; expect(m.hireCrew("thug").reason).toBe("INSUFFICIENT_CHIPS");
    m.chips = 99999; while (m.hireCrew("knife").ok); expect(m.p1Build.crew).toHaveLength(tuning.crew.max);
    play(m, [], { winner: "p1" }); m.proceedAfterSettlement(); m.selectDraftCard(m.draftChoices[0].id);
    expect(m.p1Build.crew).toHaveLength(tuning.crew.max);
    m.startRun({ archetype: "PRISM", startLevel: 1 }); expect(m.p1Build.crew).toEqual([]);
  });

  const fightSim = () => {
    const g = bootSim(), [a, b] = g.fighters; g.fighterPool = g.fighters; g.limbState = [null, null]; g.regrown = 0; g.startFastRegrow = f => { g.regrown++; g.limbState[f.idx].lost = 0; };
    g.applyHit = (att, def, h) => { def.hp -= h.dmg; (g.tags ||= []).push(h.comboTag); return "hit"; };
    a.resolvedConfig = JSON.parse(JSON.stringify(a.resolvedConfig)); return { g, a, b };
  };

  it("恢復：沒挨打會回血但有上限，斷肢會長回來，吸血卡把傷害變成血", async () => {
    const { Recovery, RECOVERY } = await import("../public/break-v2/casino/recovery.js");
    const { g, a, b } = fightSim(), r = new Recovery(), max = a.resolvedConfig.combat.hp;
    a.resolvedConfig.combat.lifesteal = 0.5; r.start(g);
    a.hp = max * 0.3; r.step(g, 0.1); const h0 = a.hp; r.step(g, 1); expect(a.hp).toBe(h0);
    for (let i = 0; i < 900; i++) r.step(g, 0.1); expect(a.hp).toBeCloseTo(max * RECOVERY.healCap, 3);
    g.limbState[0] = { lost: 1 }; for (let i = 0; i < 70; i++) r.step(g, 0.1); expect(g.regrown).toBe(1); expect(r.report(a).limbsLost).toBe(1);
    a.hp = 500; g.applyHit(a, b, { dmg: 100 }); expect(a.hp).toBe(550);
    r.stop(g); g.applyHit(a, b, { dmg: 100 }); expect(a.hp).toBe(550);
  });

  it("練滿專屬：四招都會出，不死身每場一次，沒練滿什麼都沒有，離場還原體型", async () => {
    const { GhostForms, GHOST_CONFIG } = await import("../public/break-v2/casino/ghostForms.js");
    const run = stats => {
      const { g, a, b } = fightSim(), G = new GhostForms(); G.start(g, [{ stats }, {}]); b.x = a.x + 60; b.y = a.y; b.hp = 1e6;
      const step = n => { for (let i = 0; i < n; i++) G.step(g, 1 / 60); };
      a.move = { d: { id: "jab3" }, hitAny: true }; step(1); a.move = null; a.state = "dodge"; step(1); a.state = "idle"; a.skillCd = 0.3; step(1); a.skillCd = 0;
      const kinds = new Set(G.fx.map(e => e.k)); step(180);
      const max = a.resolvedConfig.combat.hp; a.hp = max * 0.1; step(1); const once = a.hp; a.hp = max * 0.1; step(1);
      return { g, a, G, kinds: [...kinds].sort(), once: once / max, twice: a.hp / max, dealt: 1e6 - b.hp };
    };
    const full = run({ pow: 10, body: 10, agi: 10, chi: 10 });
    expect(full.kinds).toEqual(["cut", "fist", "flame"]); expect(full.dealt).toBeGreaterThan(200);
    expect(full.once).toBeCloseTo(0.1 + GHOST_CONFIG.body.heal, 3); expect(full.twice).toBeCloseTo(0.1, 3);
    expect(full.a.colossusScale).toBe(GHOST_CONFIG.godScale); full.G.stop(full.g); expect(full.a.colossusScale).toBe(1);
    const none = run({ pow: 9, body: 9, agi: 9, chi: 9 }); expect(none.kinds).toEqual([]); expect(none.dealt).toBe(0); expect(none.once).toBeCloseTo(0.1, 3);
  });

  it("小弟會走過去打人、被打倒會退場；郎中補自己老闆", async () => {
    const { CrewSystem } = await import("../public/break-v2/casino/crew.js");
    const types = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8")).crew.types;
    const { g, a, b } = fightSim(), c = new CrewSystem(); g.world.mat.fill(0); a.y = b.y = g.world.groundY; b.x = a.x + 300;
    c.start(g, [{ crew: ["thug", "medic"] }, {}], types);
    a.hp = 500; const h = b.hp; for (let i = 0; i < 300; i++) c.step(g, 1 / 60);
    expect(b.hp).toBeLessThan(h); expect(a.hp).toBeGreaterThan(500);
    c.units.forEach(u => (u.hp = 0)); for (let i = 0; i < 120; i++) c.step(g, 1 / 60); expect(c.units).toHaveLength(0);
  });

  it("戰鬥列三段縮放循環", async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const ui = Object.create(CasinoOverlayUI.prototype); ui.sfx = { sfxChip() {} }; ui.cb = {}; ui._hud = "full";
    const seen = [1, 2, 3].map(() => (ui.cycleHud(), ui.hudSize())); expect(seen).toEqual(["small", "tiny", "full"]);
  });
});

describe("百鬼 AI 會養小鬼", () => {
  const setup = (chakra, have = 0) => {
    const g = bootSim(), a = g.fighters[0]; a.setChar("hyakki"); a.reset(172 * 16, 1); a.chakra = chakra;
    for (let i = 0; i < have; i++) g.abilities.shikigami.push({ owner: a, slots: 1, hp: 50, life: 9, x: a.x, y: a.y, aiState: "pursue" });
    const AI = a.constructor.constructor("return AIController")(), ai = new AI(g, a);
    return { g, a, ai };
  };
  const plans = (s, n = 60) => { const out = {}; for (let i = 0; i < n; i++) { s.ai.reset(); s.a.skillCd = 0; s.ai.thinkT = 0; s.ai.planT = 0; s.ai.update(1 / 60); out[s.ai.plan] = (out[s.ai.plan] || 0) + 1; } return out; };

  it("沒小鬼又缺氣時多半在存錢；有氣就召喚；不會氣不夠還按長按", () => {
    expect(plans(setup(0)).chakraCharge).toBeGreaterThan(30);
    const mid = plans(setup(38)); expect(mid.chargeK).toBeUndefined();   // 38 點只夠短按，長按要 45
    expect(mid.chakraCharge).toBeGreaterThan(20);
    const rich = plans(setup(60)); expect((rich.chargeK || 0) + (rich.skill || 0)).toBeGreaterThan(30);
  });

  it("小鬼夠了就不再硬存，也不會把下次召喚的錢花在號令上", () => {
    const s = plans(setup(40, 2)); expect(s.skill).toBeUndefined(); expect(s.chargeK).toBeUndefined();
  });
});

describe("地下賭場｜招式樹與元素", () => {
  const load = async () => {
    const M = await import("../public/break-v2/casino/casinoManager.js"), D = await import("../public/break-v2/casino/roguelikeDraft.js");
    const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8")), base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    const resolver = { baseConfig: base, resolveFighterConfig: null }, m = new M.CasinoManager(tuning, { baseResolver: resolver });
    const next = () => { m.placeWager({ side: "p1", amount: 50 }); m.startLiveMatch(); m.settleMatch({ winner: "p1" }); m.proceedAfterSettlement(); };
    return { ...M, ...D, tuning, resolver, m, next };
  };
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

  it("開局兩邊都沒有任何招式、元素；四流派的每個解鎖旗標都是關的", async () => {
    const { m, tuning } = await load();
    for (const archetype of tuning.coreArchetypes) {
      m.startRun({ archetype, startLevel: 1, skillTree: true });
      for (const [b, r] of [[m.p1Build, m.p1Resolved], [m.p2Build, m.p2Resolved]]) {
        expect(sum(b.skills) + sum(b.elements)).toBe(0); expect(b.equip).toEqual([null, null]);
        for (const list of tuning.skills.trees[b.archetype].flatMap(s => s.flags)) for (const f of list) expect(r.levelInfo.featureFlags[f], f).toBe(false);
        expect(r.aiCapabilities.canUseSkill).toBe(false);
      }
    }
  });

  it("每流派所有高階旗標都有一招負責解鎖，前置招也都存在", async () => {
    const { tuning } = await load();
    for (const a of tuning.coreArchetypes) {
      const tree = tuning.skills.trees[a], have = new Set(tree.flatMap(s => s.flags.flat()));
      for (const f of Object.keys(tuning.evolutionCurves[a].levels["5"].featureFlags)) expect(have.has(f), `${a} ${f}`).toBe(true);
      for (const s of tree) { expect(s.flags).toHaveLength(3); expect(s.ranks).toHaveLength(3); expect(s.up).toHaveLength(2); if (s.need) expect(tree.some(x => x.id === s.need)).toBe(true); }
    }
  });

  it("要先學本命招；一次只開一招；升階照價扣點；抽卡不會再跳級，學過的帶到下一戰", async () => {
    const { m, next, tuning } = await load();
    m.startRun({ archetype: "EARTH", startLevel: 1, skillTree: true });
    expect(m.learnSkill("skill", "stone").ok).toBe(false); next();
    expect(m.skillPoints).toBe(tuning.skills.pointsPerRound + tuning.skills.winBonus);
    expect(m.draftChoices.every(c => c.category !== "archetype_upgrade")).toBe(true);
    expect(m.learnSkill("skill", "guard").reason).toBe("LOCKED"); expect(m.learnSkill("element", "fire").reason).toBe("LOCKED");
    expect(m.learnSkill("skill", "stone")).toMatchObject({ ok: true, rank: 1 });
    expect(m.learnSkill("skill", "slab").reason).toBe("LOCKED");   // 還沒學石柱
    m.learnSkill("skill", "stone"); expect(m.skillPoints).toBe(3); m.learnSkill("skill", "stone"); expect(m.skillPoints).toBe(1);
    expect(m.learnSkill("skill", "stone").ok).toBe(false);
    m.learnSkill("skill", "pillar"); expect(m.learnSkill("skill", "slab").reason).toBe("NO_POINTS");
    m.selectDraftCard(m.draftChoices[0].id);
    expect(m.p1Build.skills).toMatchObject({ stone: 3, pillar: 1, slab: 0 });
    expect(m.p1Resolved.aiCapabilities).toMatchObject({ canUseSkill: true, canEarthPillar: true, canBulldozerSlab: false });
    expect(sum(m.p2Build.skills)).toBeGreaterThan(0);
  });

  it("學越多越強、賠率越低", async () => {
    const { buildFighterFromState, computeOdds, tuning, resolver } = await load();
    const b = (n, e = 0) => ({ archetype: "PRISM", cards: [], skills: Object.fromEntries(tuning.skills.trees.PRISM.map(s => [s.id, n])), elements: { fire: e, ice: e }, equip: ["fire", "ice"] });
    const pw = x => buildFighterFromState(x, tuning, resolver).resolvedConfig.characters.prism.powerMult;
    expect(pw(b(0))).toBeLessThan(pw(b(1))); expect(pw(b(1))).toBeLessThan(pw(b(3))); expect(pw(b(3))).toBeLessThan(pw(b(3, 3)));
    expect(computeOdds(b(3, 3), b(1), tuning).p1).toBeLessThan(computeOdds(b(1), b(1), tuning).p1);
  });

  it("元素：學了自動裝進空格，換到同一種會對調，沒學的裝不了", async () => {
    const { m, next } = await load();
    m.startRun({ archetype: "PRISM", startLevel: 1, skillTree: true }); next(); m.skillPoints = 9;
    m.learnSkill("skill", "mirror"); m.learnSkill("element", "bolt"); m.learnSkill("element", "wind"); m.learnSkill("element", "ice");
    expect(m.p1Build.equip).toEqual(["bolt", "wind"]);
    expect(m.equipElement(0, "wind").equip).toEqual(["wind", "bolt"]); expect(m.equipElement(1, "ice").equip).toEqual(["wind", "ice"]);
    expect(m.equipElement(0, "fire").ok).toBe(false);
  });

  const elemSim = async (a, b) => {
    const { ElementSystem, ELEMENT_CONFIG } = await import("../public/break-v2/casino/elements.js"), { tuning } = await load();
    const g = bootSim(), [p, o] = g.fighters, names = []; g.hits = [];
    g.applyHit = (att, def, h) => { g.hits.push(h.dmg); def.hp -= h.dmg; return "hit"; }; g.fx.text = (x, y, s) => names.push(s);
    const E = new ElementSystem(); E.start(g, [{ elements: { [a]: 1, [b]: 1 }, equip: [a, b] }, {}], tuning.elements);
    const light = () => g.applyHit(p, o, { dmg: 5, grade: 0 }), heavy = () => g.applyHit(p, o, { dmg: 5, grade: 2, isHeavy: true }), run = s => { for (let t = 0; t < s; t += 1 / 60) E.step(g, 1 / 60); };
    o.hp = 5000; return { g, p, o, E, names, light, heavy, run, C: ELEMENT_CONFIG };
  };

  it("六種搭配都會爆出自己的反應；同一種連打不會；反應有冷卻", async () => {
    const { tuning } = await load();
    for (const key of Object.keys(tuning.elements.reactions)) {
      const [a, b] = key.split("+"), s = await elemSim(a, b);
      s.light(); s.light(); expect(s.names).toEqual([]);
      const hp = s.o.hp; s.heavy(); expect(s.names, key).toEqual([tuning.elements.reactions[key].name]);
      s.light(); s.heavy(); expect(s.names).toHaveLength(1);
      s.run(1.4); expect(s.o.hp, key).toBeLessThan(hp - 15); s.light(); s.run(0.05); s.heavy(); expect(s.names.length, key).toBe(2);
      s.E.stop(s.g); s.run(5); s.light(); s.heavy(); expect(s.names).toHaveLength(2);
    }
  });

  it("碎甲讓傷害變高、冰封會結束而且不能一直凍、燃燒燒不死人", async () => {
    let s = await elemSim("ice", "bolt"); s.light(); s.heavy(); s.light(); expect(s.g.hits.at(-1)).toBeCloseTo(5 * s.C.armorBreakMul);
    s = await elemSim("ice", "wind"); s.light(); s.heavy(); expect(s.E.st.get(s.o).freeze).toBeGreaterThan(0); s.run(1.5); expect(s.E.st.get(s.o).freeze).toBeLessThanOrEqual(0);
    s.light(); s.heavy(); expect(s.names).toHaveLength(2); expect(s.E.st.get(s.o).freeze).toBeLessThanOrEqual(0);
    s = await elemSim("fire", "wind"); s.o.hp = 8; s.light(); s.run(4); expect(s.o.hp).toBe(1);
  });
});

describe("地下賭場｜五戰階梯", () => {
  const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8")), L = tuning.stages.list;
  const sim = async (round, applyHit) => {
    const { StageRules } = await import("../public/break-v2/casino/stages.js");
    const g = bootSim(), [a, b] = g.fighters, seen = [];
    g.fighterPool = g.fighters; g.slowed = 0; g.slowmo = () => { g.slowed++; }; g.severLimb = () => { g.severed = (g.severed || 0) + 1; };
    g.applyHit = applyHit || ((att, def, h) => { seen.push(h); const n = Math.hypot(h.dirX, h.dirY) || 1; def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb; def.hitstun = 1; def.launched = h.kb >= 640; def.setState(def.launched ? "launched" : "hitstun"); return "hit"; });
    const S = new StageRules(); S.start(g, round ? L[round - 1] : null);
    return { g, a, b, S, seen };
  };
  const HIT = { dmg: 90, kb: 2200, dirX: 1, dirY: -0.5, grade: 3, px: 0, py: 0, chargeU: 0.8 };
  // 找一棟樓的一格牆（不是承重的底列）與底列
  const wallOf = w => { for (const b of w.buildings) for (const s of b.storeys) for (let r = s.ceilR + 1; r < s.floorR; r++) for (let c = b.c0; c <= b.c1; c++) if (w.mat[w.idx(c, r)] && w.mat[w.idx(c, r)] !== 3) return { b, s, c, r }; };

  it("第一戰：再大力也只會踉蹌，打不破牆、斷不了手，鏡頭幾乎不晃", async () => {
    const { g, a, b, S, seen } = await sim(1), w = g.world;
    g.applyHit(a, b, HIT);
    expect(b.launched).toBe(false); expect(b.state).toBe("hitstun"); expect(Math.abs(b.vx)).toBeLessThanOrEqual(L[0].kbCap); expect(b.vy).toBeGreaterThanOrEqual(-120); expect(b.hitstun).toBeLessThanOrEqual(0.34);
    expect(seen[0].dmg).toBe(90);   // 傷害不變，只壓效果
    b.launched = true; b.vx = 3000; S.step(g); expect(b.launched).toBe(false); expect(b.vx).toBeLessThanOrEqual(L[0].kbCap);   // 抓摔等其他來源也壓住
    const n = w.mat.filter(Boolean).length; w.damageCircle(w.W / 2, w.groundY - 100, 900, 99999); w.crater(w.W / 2, w.groundY, 3000, 5); expect(w.mat.filter(Boolean).length).toBe(n);
    g.severLimb(b, 1, 0); expect(g.severed).toBeUndefined();
    g.cam.shakeAmp = 0; g.cam.shakeTier(3, 1, 0); expect(g.cam.shakeAmp).toBeGreaterThan(0); expect(g.cam.shakeAmp).toBeLessThan(2);
  });

  it("第一戰沒有第三拳、上勾與下砸；大家體質一樣、不算流派；打完原樣還回來", async () => {
    const seen = [], { g, a, b } = await sim(1, (x, y) => { seen.push(x.charId, y.ch.archetype); return "hit"; });
    const mv = id => { a.startMove({ id, charge: false, st: 1, ac: 1, rc: 1 }); return a.move.d.id; };
    a.onGround = true;
    if (typeof MOVES !== "undefined") throw new Error("測試環境不該有全域 MOVES");
    globalThis.MOVES = { jab1: { id: "jab1" }, airKick: { id: "airKick" }, heavy: { id: "heavy" } };
    try { expect(["jab1", "jab2", "jab3", "upper", "wallDrive"].map(mv)).toEqual(["jab1", "jab2", "jab1", "jab1", "jab1"]); } finally { delete globalThis.MOVES; }
    expect([a.ch.powerMult, a.ch.kbMult]).toEqual([b.ch.powerMult, b.ch.kbMult]);
    g.applyHit(a, b, HIT); expect(seen).toEqual(["nobody", "NONE"]); expect(a.charId).toBe("breaker"); expect(b.ch.archetype).toBe("OVERCHARGE");
  });

  it("第二戰：第三拳會把人打離地，第一次打飛有慢動作，一場只演一次；牆還是打不破", async () => {
    const { g, a, b, seen } = await sim(2), w = g.world;
    g.applyHit(a, b, { ...HIT, kb: 380 }); expect(b.launched).toBe(false); expect(g.slowed).toBe(0);
    a.move = { d: { id: "jab3" }, activeOn: true }; g.applyHit(a, b, { ...HIT, kb: 380, dirY: -0.2 });
    expect(b.launched).toBe(true); expect(b.vy).toBeLessThan(-300); expect(g.slowed).toBe(1); expect(g.fx.banner.big).toBe("打飛了！");
    g.applyHit(a, b, HIT); expect(g.slowed).toBe(1); expect(seen[2].kb).toBeLessThanOrEqual(L[1].kbCap);
    const { c, r } = wallOf(w); expect(w.destroyCell(c, r, {})).toBe(false);
  });

  it("第三戰：牆打得穿，但整棟不會垮；第四戰什麼都拆得掉、手會斷", async () => {
    const s3 = await sim(3), w = s3.g.world, { c, r } = wallOf(w);
    expect(w.destroyCell(c, r, {})).toBe(true); expect(s3.g.fx.banner.big).toBe("打穿了！");
    for (const b of w.buildings) for (let y = b.top; y <= b.bot; y++) for (let x = b.c0; x <= b.c1; x++) w.destroyCell(x, y, {});
    w.updateStructure(); expect(w.collapses).toBe(0);
    s3.g.severLimb(); expect(s3.g.severed).toBeUndefined();
    const s4 = await sim(4), w4 = s4.g.world, b4 = w4.buildings[0];
    for (let x = b4.c0; x <= b4.c1; x++) w4.destroyCell(x, b4.storeys[0].floorR, {});
    w4.updateStructure(); expect(w4.collapses).toBe(1); s4.g.severLimb(); expect(s4.g.severed).toBe(1);
  });

  it("擊飛力道、鏡頭一戰比一戰大；離場後完全恢復原本規則", async () => {
    for (let i = 1; i < 5; i++) { expect(L[i].kb).toBeGreaterThan(L[i - 1].kb); expect(L[i].shake).toBeGreaterThan(L[i - 1].shake); }
    const { g, a, b, S, seen } = await sim(1); S.stop(g);
    g.applyHit(a, b, HIT); expect(seen[0]).toBe(HIT); expect(b.launched).toBe(true); S.step(g); expect(b.launched).toBe(true);
    const { c, r } = wallOf(g.world); expect(g.world.destroyCell(c, r, {})).toBe(true); g.severLimb(); expect(g.severed).toBe(1);
  });

  it("前三戰 KO 只是撂倒，不會飛上天；第四戰開始才會", async () => {
    for (const [n, sky] of [[1, false], [2, false], [3, false], [4, true]]) {
      const { g, a, b } = await sim(n, (x, y) => { y.ko = true; y.vx = 2650; y.vy = -950; g0.dramaticLoser = y; return "hit"; }), g0 = g;
      g.applyHit(a, b, HIT); expect(g.dramaticLoser === b, `R${n}`).toBe(sky); if (!sky) expect(b.vx).toBe(L[n - 1].koKb);
    }
  });

  it("做不到的事不能拿來賭：前三戰沒有斷肢、拆樓的注和條件，小弟第四戰才來", async () => {
    const { CasinoManager } = await import("../public/break-v2/casino/casinoManager.js"), base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    const m = new CasinoManager(tuning, { baseResolver: { baseConfig: base, resolveFighterConfig: null } }); m.startRun({ archetype: "PRISM", startLevel: 1, skillTree: true }); m.chips = 9999;
    const bet = x => m.placeWager({ side: "p1", amount: 50, ...x });
    for (const r of [1, 2, 3]) {
      m.roundIndex = r; m._prepareMatch(); const s = m.getSnapshot();
      expect(s.featuredSideBets).toEqual(["final30Finish"]); expect(s.contractIds).not.toContain("maim"); expect(s.interventions.map(i => i.id)).not.toContain("BLOOD_DEBT"); expect(m.p2Build.crew).toEqual([]);
      expect(bet({ sideBets: { dismember: 100 } }).reason).toBe("SIDE_BET_LOCKED"); expect(bet({ contracts: ["wreck"] }).reason).toBe("INVALID_CONTRACTS"); expect(m.hireCrew("thug").reason).toBe("TOO_EARLY");
      expect(m.chips).toBe(9999);
    }
    expect(bet({ parlay: { kind: "demolition_2", amount: 50 } }).reason).toBe("PARLAY_UNAVAILABLE");
    bet({}); m.startLiveMatch(); expect(m.triggerIntervention("BLOOD_DEBT", 1).reason).toBe("LOCKED"); expect(m.chips).toBe(9949);
    m.roundIndex = 4; m._prepareMatch(); expect(m.getSnapshot().contractIds).toContain("maim"); expect(m.hireCrew("thug").ok).toBe(true); expect(bet({ sideBets: { dismember: 100 }, contracts: ["wreck"] }).ok).toBe(true);
  });

  it("速戰的秒數跟著這一戰的節奏走", async () => {
    const { CasinoManager } = await import("../public/break-v2/casino/casinoManager.js"), base = JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
    for (const [r, sec, hit] of [[5, 8, true], [5, 9, false], [2, 15, true]]) {
      const m = new CasinoManager(tuning, { baseResolver: { baseConfig: base, resolveFighterConfig: null } }); m.startRun({ archetype: "PRISM", startLevel: 1, skillTree: true }); m.roundIndex = r; m._prepareMatch();
      m.placeWager({ side: "p1", amount: 50, contracts: ["blitz"] }); m.startLiveMatch(); expect(m.settleMatch({ winner: "p1", matchElapsed: sec }).contracts[0].hit).toBe(hit);
    }
  });

  it("元素反應第三戰才會引爆", async () => {
    expect(L.map(s => s.react)).toEqual([false, false, true, true, true]);
    const { ElementSystem } = await import("../public/break-v2/casino/elements.js"), g = bootSim(), [p, o] = g.fighters, names = [];
    g.applyHit = (x, y, h) => { y.hp -= h.dmg; return "hit"; }; g.fx.text = (x, y, s) => names.push(s);
    const E = new ElementSystem(); E.start(g, [{ elements: { fire: 1, ice: 1 }, equip: ["fire", "ice"] }, {}], tuning.elements, { react: false });
    g.applyHit(p, o, { dmg: 5, grade: 0 }); g.applyHit(p, o, { dmg: 5, isHeavy: true }); expect(names).toEqual([]); E.stop(g);
  });
});

describe("地下賭場｜升級瞬間", () => {
  const dir = new URL("../public/break-v2/casino/", import.meta.url), tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
  const ARCH = Object.keys(tuning.skills.trees), base = () => JSON.parse(readFileSync(new URL("../config/tuning.json", dir), "utf8"));
  const boot = async (archetype, skillTree = true) => {
    const { CasinoManager } = await import("../public/break-v2/casino/casinoManager.js");
    const m = new CasinoManager(tuning, { baseResolver: { baseConfig: base(), resolveFighterConfig: null } });
    m.startRun({ archetype, startLevel: 1, skillTree });
    const next = () => { m.placeWager({ side: "p1", amount: 50 }); m.startLiveMatch(); m.settleMatch({ winner: "p1" }); m.proceedAfterSettlement(); };
    return { m, next };
  };

  it("每一招、每個元素都有示範，而且腳本讀得懂", async () => {
    const { DEMOS, parseSeq } = await import("../public/break-v2/casino/levelUp.js");
    const ids = [...ARCH.flatMap(a => tuning.skills.trees[a].map(s => s.id)), ...Object.keys(tuning.elements.list)];
    expect(ids.length).toBe(27);
    for (const id of ids) {
      const D = DEMOS[id]; expect(D, id).toBeTruthy(); expect(D.near, id).toBeGreaterThan(30); expect(D.tip.length, id).toBeGreaterThan(4);
      const steps = parseSeq(D.seq); expect(steps.length, id).toBeGreaterThan(0);
      for (const s of steps) { expect(["act", "wait", "close", "foe"], id).toContain(s.k); if (s.k !== "close") expect(Number.isFinite(s.t), id).toBe(true); }
    }
  });

  it("打完一戰給三張不同的卡，都買得起；第一次每張都附本命招", async () => {
    for (const a of ARCH) {
      const { m, next } = await boot(a); expect(m.getSnapshot().featured).toEqual([]);
      next(); const f = m.getSnapshot().featured, core = tuning.skills.trees[a][0].id;
      expect(f.length, a).toBe(3); expect(new Set(f.map(c => c.id)).size).toBe(3);
      for (const c of f) { expect(c.cost).toBeLessThanOrEqual(m.skillPoints); expect(c.steps[0]).toEqual({ kind: "skill", id: core }); expect(tuning.skills.trees[a].find(s => s.id === c.id)?.walls).toBeFalsy(); }
      expect(f.some(c => c.kind === "skill")).toBe(true); expect(f.some(c => c.kind === "element")).toBe(true);
    }
  });

  it("選一張：扣的點跟自己點一樣，學得到、不能選第二次；下一戰記得這招，跳過就沒有", async () => {
    const { m, next } = await boot("EARTH"); next();
    const c = m.getSnapshot().featured.find(x => x.kind === "skill"), pts = m.skillPoints, r = m.pickFeatured(m.featured.indexOf(m.featured.find(x => x.id === c.id)));
    expect(r.ok).toBe(true); expect(m.skillPoints).toBe(pts - c.cost); expect(m.p1Build.skills.stone).toBe(1); expect(m.p1Build.skills[c.id]).toBe(1);
    expect(m.newMove.id).toBe(c.id); expect(m.getSnapshot().featured).toEqual([]); expect(m.pickFeatured(0).ok).toBe(false);
    const s = await boot("EARTH"); s.next(); const p2 = s.m.skillPoints; s.m.skipFeatured();
    expect([s.m.skillPoints, s.m.newMove, s.m.getSnapshot().featured.length]).toEqual([p2, null, 0]);
    m.startRun({ archetype: "EARTH", startLevel: 1, skillTree: true }); expect(m.newMove).toBe(null); expect(m.getSnapshot().featured).toEqual([]);
  });

  it("元素格都滿了就不再推新元素；沒開招式樹的舊玩法沒有三選一", async () => {
    const { rollFeatured } = await import("../public/break-v2/casino/levelUp.js"), { m, next } = await boot("PRISM"); next();
    m.p1Build.skills.mirror = 1; m.p1Build.elements.fire = m.p1Build.elements.ice = 1; m.p1Build.equip = ["fire", "ice"]; m.skillPoints = 20;
    for (let i = 0; i < 30; i++) for (const c of rollFeatured(m.p1Build, 20, tuning, Math.random, m.learnOptions())) expect(["bolt", "wind"]).not.toContain(c.id);
    const o = await boot("PRISM", false); o.next(); expect(o.m.getSnapshot().featured || []).toEqual([]);
  });

  it("學了就要用得出來：穿鏡有兩面鏡、石夾殺叫得到三顆石頭", async () => {
    const { m } = await boot("PRISM"); m.p1Build.skills.mirror = 1; expect(m.previewP1().resolvedConfig.characters.prism.ability.prismMaxCount).toBe(1);
    for (const r of [1, 2, 3]) { m.p1Build.skills.warp = r; expect(m.previewP1().resolvedConfig.characters.prism.ability.prismMaxCount).toBe(2); }
    const e = (await boot("EARTH")).m; e.p1Build.skills.stone = 1; e.p1Build.skills.guard = 1; e.p1Build.skills.clamp = 1;
    expect(e.previewP1().resolvedConfig.characters.earthking.ability.earthRocks.maxHoverRocks).toBeGreaterThanOrEqual(3);
  });

  it("開場破綻只演一次，玩家接手就停手；道場關掉後電腦照常思考", async () => {
    const { Opener, Dojo, OPENER } = await import("../public/break-v2/casino/levelUp.js"), g = bootSim(), [a, b] = g.fighters, real = [0, 0];
    g.ai = [0, 1].map(i => ({ f: g.fighters[i], state: {}, edges: {}, dx: 0, dy: 0, _clear() { this.state = {}; this.edges = {}; this.dx = this.dy = 0; }, update() { real[i]++; } }));
    g.renderer = { drawFighterWithMotion() { return "人"; } }; g.fx.showBanner = () => {}; const tick = () => g.ai.forEach(x => x.update(1 / 60));
    tick(); expect(real).toEqual([1, 1]);
    const pick = { kind: "skill", id: "core", steps: [] }, O = new Opener(g, pick, "蓄力爆發");
    O.step(OPENER.at + 0.01); expect(b.state).toBe("idle");                       // 還太遠：先不演
    b.x = a.x + 110; a.chakra = 40; O.step(0.01); expect(b.state).toBe("hitstun"); expect(a.chakra).toBeGreaterThanOrEqual(70); tick(); expect(real).toEqual([1, 2]);
    g.casinoHumanP1 = true; O.step(0.01); tick(); expect(real).toEqual([2, 3]); g.casinoHumanP1 = false;
    b.setState("idle"); O.step(5); expect(b.state).toBe("idle");
    const D = new Dojo({ g, pick, place() {}, onUi() {} }); D.demo(); tick(); expect(real).toEqual([2, 3]);
    D.stop(); tick(); expect(real).toEqual([3, 4]); expect(g.renderer.drawFighterWithMotion(null, b)).toBe("人"); expect(g.casinoHumanP1).toBe(false); expect(a.ko).toBeFalsy();
  });

  it("外型跟著學會的招數長：沒學是空的，最多六件", async () => {
    const { LOOKS, learnedCount } = await import("../public/break-v2/casino/looks.js");
    expect(LOOKS.length).toBe(6); expect(learnedCount({})).toBe(0); expect(learnedCount({ skills: { a: 0, b: 3, c: 1 } })).toBe(2);
    for (const a of ARCH) expect(tuning.skills.trees[a].length).toBeLessThanOrEqual(6);
  });
});
