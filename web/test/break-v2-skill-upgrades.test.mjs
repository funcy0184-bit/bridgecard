// 斷界之拳 V2｜V4.4 全角色技能高度進化與覺醒系統（archetypeSkillUpgrades.js 獨立外掛）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "colossus", "stasis", "fighter", "ai", "renderer", "game"];
const ARCHES = ["OVERCHARGE", "SUMMONER", "EARTH", "PRISM", "ANCHOR", "NITRO", "WORMHOLE", "POLARITY", "COLOSSUS", "STASIS"];

function seededMath(seed = 1) {
  let s = seed >>> 0;
  const M = Object.create(Math);
  M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M;
}
function boot(withUp = true) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: seededMath(11), document });
  for (const f of [...BASE, ...(withUp ? ["archetypeSkillUpgrades"] : [])]) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  const api = withUp ? vm.runInContext("OverdriveSkillUpgrades", ctx) : null;
  return { g, ctx, api, MOVES: vm.runInContext("MOVES", ctx) };
}
function match(p1, p2 = "COLOSSUS", { flow = false, mode = "practice" } = {}) {
  const B = boot(true);
  B.g.startMatch({ mode, p1Archetype: p1, p2Archetype: p2 });
  B.api.config.forceFlow = flow;
  const U = B.api.install(B.g);
  const [a, b] = B.g.fighters;
  return { ...B, U, a, b };
}
const run = (g, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) g.tick(1 / 60); };
const runU = (U, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) U.update(1 / 60); };
const cells = g => g.world.mat.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
const ground = (g, f, x) => { f.x = x; f.y = g.world.surfaceY(x, g.world.groundY - 400); f.vx = 0; f.vy = 0; f.onGround = true; };

describe("技能升級模組：獨立可插拔", () => {
  it("核心檔案一行都沒引用本模組；index.html 在 game.js 之後才載入", () => {
    for (const f of ["abilities", "fighter", "game", "prism", "anchor", "nitro", "wormhole", "polarity", "colossus", "stasis"]) {
      expect(read(`src/${f}.js`)).not.toMatch(/skillUpgrades|OverdriveSkillUpgrades/);
    }
    const html = read("index.html");
    expect(html.indexOf('src="src/archetypeSkillUpgrades.js"')).toBeGreaterThan(html.indexOf('src="src/game.js"'));
    expect(read("src/archetypeSkillUpgrades.mjs")).toMatch(/export default api/);
  });

  it("全域 window.OverdriveSkillUpgrades、原型掛點裝好", () => {
    const { api, ctx } = boot(true);
    expect(api.installed).toBe(true);
    expect(typeof api.getArchetypeVisualState).toBe("function");
    expect(vm.runInContext("Game.prototype.stepSharedAfterFighters.__skillUpgraded", ctx)).toBe(true);
    expect(vm.runInContext("Fighter.prototype.onMoveActive.__skillUpgraded", ctx)).toBe(true);
  });

  it("關掉開關時，整場 AI 對打結果跟沒載入模組一模一樣", () => {
    const play = withUp => {
      const B = boot(withUp);
      if (B.api) B.api.config.enabled = false;
      B.g.startMatch({ mode: "watch", p1Archetype: "EARTH", p2Archetype: "NITRO", aiDifficulty: "hard" });
      run(B.g, 12);
      return B.g.fighters.map(f => [Math.round(f.x), Math.round(f.y), Math.round(f.hp), f.state]);
    };
    expect(play(true)).toEqual(play(false));
  });

  it("10 流派、一般與覺醒各打 20 秒 AI 對戰都不出錯", () => {
    for (const flow of [false, true]) {
      for (let i = 0; i < ARCHES.length; i++) {
        const { g } = match(ARCHES[i], ARCHES[(i + 3) % 10], { flow, mode: "watch" });
        expect(() => run(g, 20), `${ARCHES[i]} flow=${flow}`).not.toThrow();
      }
    }
  }, 25000);
});

describe("OVERDRIVE FLOW 判定與視覺狀態契約", () => {
  it("最後 30 秒才進覺醒；可用 debugElapsedOverride 測", () => {
    const { g, U } = match("NITRO");
    g.mode = "fight";
    g.matchElapsed = 80; expect(U.isFlow()).toBe(false);
    g.matchElapsed = 95; expect(U.isFlow()).toBe(true);
    g.matchElapsed = 10; g.tune.combat.chakra.debugElapsedOverride = 100; expect(U.isFlow()).toBe(true);
  });

  it("getArchetypeVisualState 對 10 流派都回傳完整欄位與合法範圍", () => {
    for (const arch of ARCHES) {
      const { api, a } = match(arch, "COLOSSUS", { flow: true });
      const s = api.getArchetypeVisualState(a);
      expect(Object.keys(s).sort()).toEqual(["accentIntensity", "archetype", "chargeRatio", "isOverdriveFlow", "orbitCount", "skillPhase", "skillProgress", "skillVariant", "synergyTag"]);
      expect(s.archetype).toBe(arch);
      expect(["idle", "startup", "active", "recovery", "overdrive_burst"]).toContain(s.skillPhase);
      for (const k of ["skillProgress", "chargeRatio", "accentIntensity"]) { expect(s[k]).toBeGreaterThanOrEqual(0); expect(s[k]).toBeLessThanOrEqual(1); }
      expect(s.isOverdriveFlow).toBe(true);
      expect(Number.isInteger(s.orbitCount)).toBe(true);
    }
  });

  it("變招進行中＝active，覺醒中＝overdrive_burst，結束後 recovery → idle", () => {
    const { api, U, a } = match("NITRO");
    U.mark(a, "nitro_trail_blast", 0.2);
    expect(api.getArchetypeVisualState(a)).toMatchObject({ skillPhase: "active", skillVariant: "nitro_trail_blast" });
    runU(U, 0.3);
    expect(api.getArchetypeVisualState(a).skillPhase).toBe("recovery");
    runU(U, 0.3);
    expect(api.getArchetypeVisualState(a).skillPhase).toBe("idle");
    api.config.forceFlow = true;
    U.mark(a, "nitro_trail_blast", 0.2, true);
    expect(api.getArchetypeVisualState(a).skillPhase).toBe("overdrive_burst");
  });
});

describe("各流派常態升級", () => {
  it("百鬼：J3 讓存活小鬼瞬閃到對手兩側；小鬼被打爆回查克拉", () => {
    const { g, U, a, b, MOVES } = match("SUMMONER");
    ground(g, a, 600); ground(g, b, 1100);
    g.abilities.castHyakki(a, 0.5, 1);
    for (const s of g.abilities.shikigami) { s.aiState = "pursue"; s.emergeT = 0; }
    a.onMoveActive({ d: MOVES.jab3, t: 0, chargeU: 0, dirX: 0, dirY: 0 });
    const imps = g.abilities.shikigami.filter(s => s.owner === a);
    expect(imps.length).toBe(2);
    for (const s of imps) expect(Math.abs(s.x - b.x)).toBeLessThan(120);
    expect(Math.sign(imps[0].x - b.x)).not.toBe(Math.sign(imps[1].x - b.x));
    // 打爆
    U.update(1 / 60);
    a.chakra = 10;
    imps[0].hp = 0;
    g.abilities.update(1 / 60);
    U.update(1 / 60);
    expect(a.chakra).toBeCloseTo(16);
  });

  it("全鍵蓄力：熱機中蓄力按 Shift 滑步，蓄力不中斷", () => {
    const { g, U, a } = match("OVERCHARGE");
    ground(g, a, 600);
    a.thermalT = 2;
    a.enterCharge("attack");
    let held = false;
    a.c = a.ctrl = { held: k => held && k === "dash", pressed: () => false, dirX: () => 1, dirY: () => 0, update() {} };
    U.update(1 / 60);
    held = true;
    U.update(1 / 60);
    expect(a.state).toBe("chargeAttack");
    expect(a.vx).toBeGreaterThan(1000);
    expect(a.dConsumed).toBe(true);
  });

  it("全鍵蓄力：滿蓄重拳打中大樓，震波往左右連鎖震碎相鄰建築", () => {
    const { g, U, a, MOVES } = match("OVERCHARGE");
    const B = g.world.buildings.map(b => U.bbox(b)).sort((p, q) => p.x0 - q.x0);
    const mid = B[Math.floor(B.length / 2)];
    ground(g, a, mid.x0 - 50);
    a.facing = 1;
    const cellsOf = box => { let n = 0; const cs = g.world.cell; for (let r = box.y0 / cs; r < box.y1 / cs; r++) for (let c = box.x0 / cs; c < box.x1 / cs; c++) if (g.world.mat[g.world.idx(c, r)]) n++; return n; };
    const others = B.filter(b => b !== mid && Math.abs((b.x0 + b.x1) / 2 - (mid.x0 + mid.x1) / 2) <= 560);
    expect(others.length).toBeGreaterThan(0);
    const before = others.map(cellsOf);
    a.onMoveActive({ d: MOVES.heavy, t: 0, chargeU: 1, dirX: 1, dirY: 0 });
    runU(U, 0.5);
    const after = others.map(cellsOf);
    expect(after.some((n, i) => n < before[i])).toBe(true);
  });

  it("地葬：上＋術＝頭頂岩傘（不多召石）、下＋術＝連環地刺打中前方敵人", () => {
    const { g, U, a, b } = match("EARTH");
    ground(g, a, 700); ground(g, b, 800); a.facing = 1;
    g.abilities.spawnOrbitRock(a); g.abilities.spawnOrbitRock(a);
    const r1 = g.abilities.cast(a, 0, 0, -1);
    expect(r1.kind).toBe("earthUmbrella");
    expect(g.abilities.getOrbitRocks(a).length).toBe(2);
    U.update(1 / 60);
    for (const r of g.abilities.getOrbitRocks(a)) expect(r.y).toBeLessThan(a.y - 60);
    a._upUmbrellaT = 0;
    const hp0 = b.hp;
    const r2 = g.abilities.cast(a, 0, 0, 1);
    expect(r2.kind).toBe("earthSpikeWave");
    expect(g.abilities.getOrbitRocks(a).length).toBe(0);
    runU(U, 0.6);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("鏡界：衝刺穿過鏡子 → 從第二面鏡子朝敵人高速射出", () => {
    const { g, a, b } = match("PRISM");
    ground(g, a, 500); ground(g, b, 1300); a.facing = 1;
    const P = g.prism;
    const m1 = P.placeMirror(a, 0);
    a.x = 900; const m2 = P.placeMirror(a, 0);
    a.x = m1.cx + 6; a.y = m1.cy + 44; a.vx = 1500; a.vy = 0; a.state = "dodge";
    P.prev.set(a, { x: m1.cx - 40, y: m1.cy });
    expect(P.tryBounce(a, m1, "fighter")).toBe(true);
    expect(Math.hypot(a.x - m2.cx, a.y - 44 - m2.cy)).toBeLessThan(60);
    expect(Math.sign(a.vx)).toBe(Math.sign(b.x - m2.cx));
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThanOrEqual(1900);
  });

  it("鏡界：敵人連續折射第 3 次 → 稜鏡超載光束沿路貫穿建築", () => {
    const { g, U, a, b } = match("PRISM");
    const m = g.prism.placeMirror(a, 0);
    b.launched = true; b.prismMirrorHits = 2;
    b.vx = -1400; b.vy = 0; b.x = m.cx - 4; b.y = m.cy + 44;
    g.prism.prev.set(b, { x: m.cx + 40, y: m.cy });
    const c0 = cells(g);
    expect(g.prism.tryBounce(b, m, "fighter")).toBe(true);
    expect(b.prismMirrorHits).toBe(3);
    expect(b.kbDestructMult).toBeGreaterThanOrEqual(6);
    expect(U.jobs.length).toBeGreaterThanOrEqual(8);
    runU(U, 0.3);
    expect(cells(g)).toBeLessThanOrEqual(c0);
  });

  it("鎖魂：甩越多圈，最後一甩越快、還會連穿建築", () => {
    const fling = spins => {
      const { g, a, b } = match("ANCHOR");
      ground(g, a, 900); ground(g, b, 1000);
      const ch = { owner: a, target: b, state: "hookEnemy", thrashCount: 0, windowT: 1, hitSet: new Set() };
      g.anchor.chains.set(a, ch);
      for (let i = 0; i < spins; i++) g.anchor.performWhipThrash(a, ch, i % 2 ? -1 : 1, 0);
      if (g.anchor.chains.has(a)) g.anchor.finishWhipSlam(a, ch, 1, -0.16);
      return { sp: Math.hypot(b.vx, b.vy), pierce: b._upPierceT || 0, mult: b.kbDestructMult };
    };
    const s0 = fling(0), s2 = fling(2);
    expect(s2.sp).toBeGreaterThan(s0.sp);
    expect(s2.pierce).toBeGreaterThan(s0.pierce);
    expect(s2.mult).toBeGreaterThan(s0.mult);
  });

  it("鎖魂：飛盪途中按術＝鐘擺重踢橫掃", () => {
    const { g, U, a, b } = match("ANCHOR");
    ground(g, a, 700); ground(g, b, 780); a.facing = 1;
    g.anchor.chains.set(a, { owner: a, state: "zip", x: 1200, y: a.y - 200, ux: 1, uy: 0, t: 0, hitSet: new Set() });
    const r = g.abilities.cast(a, 0, 0, 0);
    expect(r.kind).toBe("pendulumKick");
    expect(g.anchor.chains.has(a)).toBe(false);
    const hp0 = b.hp;
    U.update(1 / 60);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("推進：衝刺留下瓦斯尾跡，引爆時整條路線連環爆炸", () => {
    const { g, U, a, b } = match("NITRO");
    ground(g, a, 400); ground(g, b, 640);
    a.state = "dodge";
    for (let i = 0; i < 12; i++) { a.x += 50; U.update(1 / 60); }
    const tr = U.trails.get(a);
    expect(tr.length).toBeGreaterThanOrEqual(10);
    g.nitro.dashCharge.set(a, { val: 1, idleT: 0, lastX: a.x, lastY: a.y });
    b.x = 2600; // 先讓本體爆炸打不到，只看尾跡
    const res = g.nitro.triggerDashOverblast(a);
    expect(res).toBeTruthy();
    expect(U.trails.get(a).length).toBe(0);
    b.x = 640; b.y = a.y; const hp0 = b.hp;
    runU(U, 0.6);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("裂隙：被打飛的敵人連續穿門 2 次 → 空間震波", () => {
    const { g, U, a, b } = match("WORMHOLE");
    const W = g.wormhole;
    const p1 = { owner: a, slot: "blue", x: 600, y: 700, r: 44, life: 5, pulse: 0, cdMap: new Map() };
    const p2 = { owner: a, slot: "orange", x: 1400, y: 700, r: 44, life: 5, pulse: 0, cdMap: new Map() };
    b.launched = true; b.vx = 1200; b.vy = 0;
    const hp0 = b.hp;
    W._teleportEntity(b, p1, p2, true);
    expect(b.hp).toBe(hp0);
    b.launched = true;
    W._teleportEntity(b, p2, p1, true);
    expect(b.hp).toBeLessThan(hp0);
    expect(U.vis.get(a).variant).toBe("rift_quake");
  });

  it("凝滯：引爆時把鄰近建築碎塊一起齊射", () => {
    const { g, a, b } = match("STASIS");
    ground(g, a, 700); ground(g, b, 900);
    g.stasis.locks.set(a, { kind: "fighter", target: b, x: b.x, y: b.y, vx: 1500, vy: -200, hits: 2, hasHeavy: false, t: 0 });
    for (let i = 0; i < 6; i++) g.debris.spawn(b.x + i * 20, b.y - 40, 16, 16, 0, 0, "#888");
    const n0 = g.abilities.projectiles.length;
    const res = g.stasis.detonate(a, 0, 0, false);
    expect(res.kind).toBe("stasisDetonate");
    expect(g.abilities.projectiles.length - n0).toBe(4);
    // 超時釋放不齊射
    g.stasis.locks.set(a, { kind: "fighter", target: b, x: b.x, y: b.y, vx: 1500, vy: -200, hits: 2, hasHeavy: false, t: 0 });
    for (let i = 0; i < 6; i++) g.debris.spawn(b.x + i * 20, b.y - 40, 16, 16, 0, 0, "#888");
    const n1 = g.abilities.projectiles.length;
    g.stasis.detonate(a, 0, 0, true);
    expect(g.abilities.projectiles.length).toBe(n1);
  });

  it("極性：磁暴彈射把附近殘骸變成追擊彈；J3 打帶標記的人觸發磁軌反彈", () => {
    const { g, U, a, b, MOVES } = match("POLARITY");
    ground(g, a, 700); ground(g, b, 780);
    g.polarity.applyMark(a, b);
    for (let i = 0; i < 3; i++) g.debris.spawn(b.x + 30 + i * 10, b.y - 40, 14, 14, 0, 0, "#888");
    const n0 = g.abilities.projectiles.length;
    g.polarity.polarityRepel(a, b);
    expect(g.abilities.projectiles.length - n0).toBe(3);
    expect(g.abilities.projectiles.at(-1)._upChase).toBe(b);
    const { g: g2, U: U2, a: a2, b: b2 } = match("POLARITY");
    ground(g2, a2, 700); ground(g2, b2, 780);
    g2.polarity.applyMark(a2, b2);
    const hp0 = b2.hp;
    a2.onMoveActive({ d: MOVES.jab3, t: 0, chargeU: 0, dirX: 0, dirY: 0 });
    runU(U2, 0.1);
    expect(b2.hp).toBeLessThan(hp0);
  });

  it("泰坦：1.4 秒內連續震地 → 地面餘震波往兩側推進", () => {
    const { g, U, a, b } = match("COLOSSUS", "NITRO");
    ground(g, a, 900); ground(g, b, 1180);
    g.colossus.groundStomp(a);
    expect(U.jobs.length).toBe(0);
    const hp0 = b.hp;
    U.update(0.3);
    g.colossus.groundStomp(a);
    expect(U.jobs.length).toBeGreaterThan(0);
    runU(U, 0.5);
    expect(b.hp).toBeLessThan(hp0);
  });
});

describe("OVERDRIVE FLOW 覺醒型態", () => {
  it("全鍵蓄力：蓄力直接從 70% 起跳；滿蓄重拳帶絕對霸體突進", () => {
    const { g, U, a, b, MOVES } = match("OVERCHARGE", "COLOSSUS", { flow: true });
    ground(g, a, 400);
    a.enterCharge("attack");
    expect(a.chargeU).toBeGreaterThanOrEqual(0.7);
    a.onMoveActive({ d: MOVES.heavy, t: 0, chargeU: 1, dirX: 1, dirY: 0 });
    expect(a._upHyperT).toBeGreaterThan(0);
    const hp0 = a.hp;
    expect(g.applyHit(b, a, { dmg: 40, kb: 900, dirX: -1, dirY: 0, grade: 3, px: a.x, py: a.y - 44 })).toBe("armor");
    expect(a.hp).toBeCloseTo(hp0 - 20);
    expect(g.applyHit(b, a, { dmg: 40, kb: 900, dirX: -1, dirY: 0, grade: 3, px: a.x, py: a.y - 44, isThrow: true })).not.toBe("armor");
    // 一般時期沒有
    const n = match("OVERCHARGE");
    n.a.enterCharge("attack");
    expect(n.a.chargeU).toBeLessThan(0.7);
  });

  it("地葬：衛星石上限 6 顆、旋轉半徑擴大", () => {
    const { g, U, a } = match("EARTH", "COLOSSUS", { flow: true });
    for (let i = 0; i < 8; i++) g.abilities.spawnOrbitRock(a);
    expect(g.abilities.getOrbitRocks(a).length).toBe(6);
    expect(g.tune.characters.earthking.ability.earthRocks.maxHoverRocks).toBe(4);
    U.update(1 / 60);
    expect(g.abilities.getOrbitRocks(a)[0].orbitRadius).toBe(86);
    const n = match("EARTH");
    for (let i = 0; i < 8; i++) n.g.abilities.spawnOrbitRock(n.a);
    expect(n.g.abilities.getOrbitRocks(n.a).length).toBe(4);
  });

  it("百鬼：長按術＝百鬼夜行齊撲，兩隻小鬼從雙側包抄，對手被夾撞向最近大樓", () => {
    const { g, U, a, b } = match("SUMMONER", "COLOSSUS", { flow: true });
    ground(g, a, 700); ground(g, b, 1000);
    g.abilities.castHyakki(a, 0.5, 1);
    for (const s of g.abilities.shikigami) { s.aiState = "pursue"; s.emergeT = 0; }
    a.skillHoldT = 0.5;
    const r = g.abilities.cast(a, 0.5, 0, 0);
    expect(r.kind).toBe("hyakkiNightParade");
    const imps = g.abilities.shikigami.filter(s => s.owner === a);
    expect(imps.every(s => s.aiState === "missile")).toBe(true);
    const hp0 = b.hp;
    runU(U, 0.25);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("鏡界：碎鏡後留下 1.5 秒殘影折射場，飛進來的敵人被加速", () => {
    const { g, U, a, b } = match("PRISM", "COLOSSUS", { flow: true });
    ground(g, a, 700); ground(g, b, 2000);
    const m = g.prism.placeMirror(a, 0);
    g.prism.shatterNova(a);
    expect(U.fields.length).toBe(1);
    b.launched = true; b.x = m.cx; b.y = m.cy + 44; b.vx = 1000; b.vy = 0;
    U.update(1 / 60);
    expect(b.vx).toBeCloseTo(1300);
    U.update(1 / 60);
    expect(b.vx).toBeCloseTo(1300);       // 同一個場只加速一次
    runU(U, 1.6);
    expect(U.fields.length).toBe(0);
  });

  it("鎖魂：射程變長、扯樓零前搖", () => {
    const { g, U, a } = match("ANCHOR", "COLOSSUS", { flow: true });
    const ch = g.anchor.fire(a, 0, 1, 0);
    expect(ch.maxRange).toBeCloseTo((g.tune.characters.anchor.ability.anchorMaxRange || 480) * 1.2);
    ch.state = "ripCharge"; ch.t = 0;
    U.update(1 / 60);
    expect(ch.t).toBeGreaterThanOrEqual(0.14);
  });

  it("推進：空中噴射次數不耗盡、引爆後補一發音爆震波", () => {
    const { g, U, a, b } = match("NITRO", "COLOSSUS", { flow: true });
    ground(g, a, 700); ground(g, b, 900);
    g.nitro.airBoosts.set(a, 3);
    U.update(1 / 60);
    expect(g.nitro.airBoosts.get(a)).toBe(0);
    g.nitro.dashCharge.set(a, { val: 1, idleT: 0, lastX: a.x, lastY: a.y });
    b.x = 2600;
    g.nitro.triggerDashOverblast(a);
    b.x = a.x + 150; b.y = a.y; b.ko = false; const hp0 = b.hp;
    runU(U, 0.4);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("極性：脈衝一次射三發、磁暴彈射不消耗標記", () => {
    const { g, a, b } = match("POLARITY", "COLOSSUS", { flow: true });
    const n0 = g.polarity.pulses.length;
    g.polarity.firePulse(a, 1, 0);
    expect(g.polarity.pulses.length - n0).toBe(3);
    g.polarity.applyMark(a, b);
    g.polarity.polarityRepel(a, b);
    expect(g.polarity.marks.has(b)).toBe(true);
  });

  it("泰坦：巨化時間 ×1.5；凝滯：齊射數量與半徑擴大", () => {
    const { g, a } = match("COLOSSUS", "NITRO", { flow: true });
    g.colossus.activateGiant(a);
    expect(a.colossusGiantT).toBeCloseTo((g.tune.characters.colossus.ability.colossusGiantDurationSec || 3.2) * 1.5);
    const s = match("STASIS", "COLOSSUS", { flow: true });
    ground(s.g, s.a, 700); ground(s.g, s.b, 900);
    s.g.stasis.locks.set(s.a, { kind: "fighter", target: s.b, x: s.b.x, y: s.b.y, vx: 1500, vy: -200, hits: 2, hasHeavy: false, t: 0 });
    for (let i = 0; i < 10; i++) s.g.debris.spawn(s.b.x + i * 25, s.b.y - 40, 16, 16, 0, 0, "#888");
    const n0 = s.g.abilities.projectiles.length;
    s.g.stasis.detonate(s.a, 0, 0, false);
    expect(s.g.abilities.projectiles.length - n0).toBe(8);
    expect(s.b.kbDestructMult).toBe(6);
  });
});
