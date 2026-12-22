// 斷界之拳 V2｜V5.0 OVERDRIVE IMPACT 自我驗證：全流派新神操、跨流派物理化學反應（physicsSynergyEngine.js）、
// 2600 速限、蟲洞 0.18s 冷卻不死鎖、鏡廊 3 彈後結束、大樓崩塌／小鬼消失安全解鎖、視覺契約 skillVariant／synergyTag 與 reset()
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const HTML = read("index.html");
const ALL = [...HTML.matchAll(/src="src\/([A-Za-z0-9]+)\.js"/g)].map(m => m[1]).filter(f => f !== "selectScreen");
const V5_MARK = "\n// =====================================================================\n// V5.0 OVERDRIVE IMPACT";

function seededMath(seed = 1) {
  let s = seed >>> 0;
  const M = Object.create(Math);
  M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M;
}
// withV5=false：載入 archetypeSkillUpgrades.js 但切掉 V5 段；withSynergy=false：不載入反應引擎
function boot({ withV5 = true, withSynergy = true, seed = 5 } = {}) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : k === Symbol.toPrimitive ? () => 0 : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener() {}, appendChild() {}, getContext: () => nop, focus() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
  const document = { querySelector: s => (s === "#game" ? el() : null), querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), activeElement: null, addEventListener() {}, body: el() };
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: seededMath(seed), document,
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, location: { search: "", hash: "", href: "http://x/" },
    fetch: () => new Promise(() => {}), addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    navigator: { userAgent: "node" }, innerWidth: 1280, innerHeight: 720,
  });
  ctx.window = ctx;
  for (const f of ALL) {
    if (!withSynergy && f === "physicsSynergyEngine") continue;
    let src = read(`src/${f}.js`);
    if (!withV5 && f === "archetypeSkillUpgrades") src = src.slice(0, src.indexOf(V5_MARK));
    vm.runInContext(src, ctx, { filename: `${f}.js` });
  }
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  const get = n => vm.runInContext(`typeof ${n} === 'undefined' ? null : ${n}`, ctx);
  return { g, ctx, V5: get("OverdriveV5Moves"), SE: get("PhysicsSynergyEngine"), SU: get("OverdriveSkillUpgrades"), AM: get("OverdriveAdvancedMoves"), MAT: get("MAT") };
}
function pad() {
  const H = new Set(), P = new Set();
  const c = {
    H, P, dx: 0, dy: 0,
    held: k => H.has(k),
    pressed: (k, consume = true) => { const v = P.has(k); if (v && consume) P.delete(k); return v; },
    dirX: () => c.dx, dirY: () => c.dy, update() {},
  };
  return c;
}
function match(p1 = "NITRO", p2 = "COLOSSUS", opts = {}) {
  const B = boot(opts);
  B.g.startMatch({ mode: "practice", p1Archetype: p1, p2Archetype: p2 });
  const [a, b] = B.g.fighters;
  a.ctrl = pad();
  B.g.human = a.ctrl;       // 1v1 的 tick 每幀會把 a.ctrl 指回 g.human
  B.g.tick(1 / 60);         // 讓各模組 ensure() 建好實例
  const U = B.SU.install(B.g), V = B.V5.install(B.g), E = B.SE.install(B.g);
  return { ...B, a, b, U, V, E };
}
const tick = (g, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) g.tick(1 / 60); };
const ground = (g, f, x) => { f.x = x; f.y = g.world.groundY; f.vx = 0; f.vy = 0; f.onGround = true; f.launched = false; f.hitstun = 0; f.invuln = 0; f.setState("idle"); };
const air = (g, f, x, y) => { f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.onGround = false; f.launched = false; f.hitstun = 0; f.setState("air"); };
const sp = e => Math.hypot(e.vx || 0, e.vy || 0);
const finiteChakra = (g, f, amt) => { g.tune.combat.chakra.trainingInfiniteChakra = false; f.chakra = amt; };
const seenVariants = new Set(), seenTags = new Set();
const look = (B, f) => {
  const s = B.SU.getArchetypeVisualState(f);
  if (s.skillVariant && s.skillVariant !== "none") seenVariants.add(s.skillVariant);
  if (s.synergyTag && s.synergyTag !== "none") seenTags.add(s.synergyTag);
  return s;
};
// 找一個前方 ≤ 140px 有大樓、且自己站的位置是空地的點
function spotBeforeBuilding(B, dir = 1) {
  const g = B.g, w = g.world;
  for (const b of w.buildings) {
    const faceX = dir > 0 ? b.c0 * w.cell : (b.c1 + 1) * w.cell;
    for (let off = 150; off <= 190; off += 10) {
      const x = faceX - dir * off;
      if (x < 80 || x > w.W - 80) continue;
      if (w.solidAt(x, w.groundY - 30) || w.solidAt(x + dir * 60, w.groundY - 30)) continue;
      const hit = B.AM.findNearestBuildingInDir(g, x + dir * 60, w.groundY, dir, 140);
      if (hit) return { x, b };
    }
  }
  return null;
}

// =====================================================================
describe("載入、開關、零衝突", () => {
  it("physicsSynergyEngine.js 在 overdriveFeel.js 之後載入；核心檔不引用 V5／反應引擎", () => {
    expect(HTML.indexOf('src="src/physicsSynergyEngine.js"')).toBeGreaterThan(HTML.indexOf('src="src/overdriveFeel.js"'));
    for (const f of ["game", "fighter", "world", "renderer", "nitro", "abilities", "prism", "anchor", "wormhole", "stasis"]) {
      expect(read(`src/${f}.js`)).not.toMatch(/OverdriveV5Moves|PhysicsSynergyEngine|synergyEngine|v5Moves/);
    }
    const B = boot();
    expect(B.V5.installed).toBe(true);
    expect(B.SE.installed).toBe(true);
    expect(B.V5.version).toBe("5.0.0");
  });

  it("沒有 TODO／省略：V5 段與反應引擎原始碼完整", () => {
    const src = read("src/archetypeSkillUpgrades.js").slice(read("src/archetypeSkillUpgrades.js").indexOf(V5_MARK)) + read("src/physicsSynergyEngine.js");
    expect(src).not.toMatch(/TODO|FIXME|以此類推|\.\.\.\s*$/m);
  });

  it("兩個開關都關掉：整場 AI 對打結果跟沒載入一模一樣", () => {
    const run = loaded => {
      const B = boot({ withV5: loaded, withSynergy: loaded, seed: 11 });
      if (loaded) { B.V5.config.enabled = false; B.SE.config.enabled = false; }
      B.g.startMatch({ mode: "watch", p1Archetype: "PRISM", p2Archetype: "EARTH", aiDifficulty: "hard" });
      tick(B.g, 12);
      return { hp: B.g.fighters.map(f => Math.round(f.hp)), x: B.g.fighters.map(f => Math.round(f.x)), cells: B.g.world.mat.reduce((n, v) => n + (v ? 1 : 0), 0) };
    };
    expect(run(true)).toEqual(run(false));
  });

  it("VARIANTS 清單：13 個 V5 代號，跟既有模組代號不重複", () => {
    const B = boot();
    expect(B.V5.VARIANTS.length).toBe(13);
    const others = [...B.AM.VARIANTS];
    for (const v of B.V5.VARIANTS) expect(others).not.toContain(v);
    expect(B.SE.TAGS).toEqual(["IGNITE_CHAIN", "CROSS_PORTAL_OR_PRISM", "OBJECT_HIJACK", "SUPER_COLLISION"]);
  });
});

// =====================================================================
describe("推進 NITRO", () => {
  it("爆炸命中 0.15s 內 後＋Space：1.4 倍爆退、保留 70% 熱能", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, V } = B;
    ground(g, a, 600); ground(g, b, 700); a.facing = 1;
    a._v5PreBlast = 0.8;
    g.applyHit(a, b, { dmg: 10, kb: 300, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 44, isSkill: true });
    a.ctrl.dx = -1; a.ctrl.H.add("left"); a.ctrl.H.add("jump"); a.ctrl.P.add("jump");
    tick(g, 1 / 60);
    expect(V.stats.nitro_blast_cancel).toBe(1);
    expect(a.state).toBe("dodge");
    expect(a.vx).toBeLessThan(0);
    const M = g.tune.movement;
    expect(Math.abs(a.vx)).toBeGreaterThan(M.dodgeSpeed * 1.28 * 1.3 * 0.95);
    expect(sp(a)).toBeLessThanOrEqual(2600);
    expect(g.nitro.dashCharge.get(a).val).toBeGreaterThanOrEqual(0.56 - 1e-9);
    expect(look(B, a).skillVariant).toBe("nitro_blast_cancel");
  });

  it("超過 0.15s 窗口就不算", () => {
    const { g, a, b, V } = match("NITRO", "COLOSSUS");
    ground(g, a, 600); ground(g, b, 700); a.facing = 1;
    g.applyHit(a, b, { dmg: 10, kb: 300, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 44, isSkill: true });
    tick(g, 0.25);
    a.ctrl.dx = -1; a.ctrl.H.add("left"); a.ctrl.H.add("jump"); a.ctrl.P.add("jump");
    tick(g, 1 / 60);
    expect(V.stats.nitro_blast_cancel).toBe(0);
  });

  it("尾跡繞成閉環：0.15s 內爆吸入 → 垂直沖天爆，尾跡用掉", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, U, V } = B;
    ground(g, a, 300); ground(g, b, 900);
    const cx = 900, cy = g.world.groundY - 60, tr = [];
    for (let i = 0; i <= 12; i++) { const t = (i / 12) * Math.PI * 2; tr.push({ x: cx + Math.cos(t) * 100, y: cy + Math.sin(t) * 100, t: 1.8 }); }
    U.trails.set(a, tr);
    const hp0 = b.hp;
    tick(g, 1 / 60);
    expect(V.stats.nitro_ring_detonate).toBe(1);
    expect(look(B, a).skillVariant).toBe("nitro_ring_detonate");
    expect(U.trails.get(a).length).toBeLessThan(3);
    tick(g, 0.25);
    expect(b.hp).toBeLessThan(hp0);
    expect(b.vy).toBeLessThan(0);
  });

  it("長按術＋E：抓著貼身對手鑽穿整棟大樓，扣 15 查克拉，出來不卡牆", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, V } = B;
    const spot = spotBeforeBuilding(B, 1);
    expect(spot).not.toBeNull();
    finiteChakra(g, a, 20);
    ground(g, a, spot.x); ground(g, b, spot.x + 60); a.facing = 1;
    a.ctrl.H.add("skill");
    tick(g, 0.3);
    a.ctrl.H.add("interact");
    tick(g, 1 / 60);
    expect(V.stats.nitro_wall_breach).toBe(1);
    expect(a.chakra).toBeCloseTo(5, 5);
    expect(look(B, a).skillVariant).toBe("nitro_wall_breach");
    a.ctrl.H.clear();
    const hp0 = b.hp;
    tick(g, 0.7);
    expect(V.breaches.size).toBe(0);
    expect(b.hp).toBeLessThan(hp0);
    expect(a.x).toBeGreaterThan(spot.x + 100);
    expect(g.world.solidAt(a.x, a.y - 30)).toBe(false);
  });

  it("查克拉不夠就不鑽", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, V } = B;
    const spot = spotBeforeBuilding(B, 1);
    finiteChakra(g, a, 5);
    ground(g, a, spot.x); ground(g, b, spot.x + 60); a.facing = 1;
    a.ctrl.H.add("skill"); tick(g, 0.3);
    a.ctrl.H.add("interact"); tick(g, 1 / 60);
    expect(V.stats.nitro_wall_breach).toBe(0);
  });
});

// =====================================================================
describe("地葬 EARTH", () => {
  it("空中有衛星石 下＋Space：踏石二段跳，石頭往下砸", () => {
    const B = match("EARTH", "COLOSSUS"), { g, a, V } = B;
    air(g, a, 600, g.world.groundY - 320);
    g.abilities.spawnOrbitRock(a); g.abilities.spawnOrbitRock(a);
    a.ctrl.dy = 1; a.ctrl.H.add("down"); a.ctrl.H.add("jump"); a.ctrl.P.add("jump");
    tick(g, 1 / 60);
    expect(V.stats.earth_stone_step).toBe(1);
    expect(a.vy).toBeLessThan(-300);
    expect(g.abilities.getOrbitRocks(a).length).toBe(1);
    expect(g.abilities.projectiles.some(p => p.owner === a && p.vy > 1000)).toBe(true);
    expect(look(B, a).skillVariant).toBe("earth_stone_step");
  });

  it("≥3 顆 後＋術：雙石鉗擊把對手拍回自己正前方", () => {
    const B = match("EARTH", "COLOSSUS"), { g, a, b } = B;
    ground(g, a, 600); ground(g, b, 780); a.facing = 1;
    for (let i = 0; i < 3; i++) g.abilities.spawnOrbitRock(a);
    a.skillHoldT = 0;
    const r = g.abilities.cast(a, 0, -1, 0);
    expect(r.kind).toBe("earthOrbitClamp");
    expect(b.x).toBeCloseTo(674, 0);
    expect(b.hitstun).toBeGreaterThanOrEqual(0.5);
    expect(g.abilities.getOrbitRocks(a).length).toBe(1);
    expect(look(B, a).skillVariant).toBe("earth_orbit_clamp");
  });

  it("≥3 顆 長按術 > 0.5s：近身是岩拳（吃光石頭），遠距離維持原本的齊射", () => {
    const B = match("EARTH", "COLOSSUS"), { g, a, b } = B;
    ground(g, a, 600); ground(g, b, 760); a.facing = 1;
    for (let i = 0; i < 4; i++) g.abilities.spawnOrbitRock(a);
    a.skillHoldT = 0.6;
    const hp0 = b.hp;
    const r = g.abilities.cast(a, 0.6, 0, 0);
    expect(r.kind).toBe("earthRubbleGauntlet");
    expect(r.rocks).toBe(4);
    expect(g.abilities.getOrbitRocks(a).length).toBe(0);
    expect(b.hp).toBeLessThan(hp0 - 40);
    expect(look(B, a).skillVariant).toBe("earth_rubble_gauntlet");

    const F = match("EARTH", "COLOSSUS");
    ground(F.g, F.a, 300); ground(F.g, F.b, 1100); F.a.facing = 1;
    for (let i = 0; i < 4; i++) F.g.abilities.spawnOrbitRock(F.a);
    F.a.skillHoldT = 0.6;
    const r2 = F.g.abilities.cast(F.a, 0.6, 0, 0);
    expect(r2 && r2.kind).not.toBe("earthRubbleGauntlet");
  });
});

// =====================================================================
describe("鏡界 PRISM", () => {
  it("出鏡 0.15s 內 L／Shift：瞬返入口、留假身，扣 15 查克拉；碰到假身會炸", () => {
    const B = match("PRISM", "COLOSSUS"), { g, a, b, V } = B;
    finiteChakra(g, a, 30);
    ground(g, a, 700); ground(g, b, 1400);
    a._v5MirrorExit = { t: g.time, x: 500, y: g.world.groundY };
    a.ctrl.H.add("dash");
    tick(g, 1 / 60);
    expect(V.stats.prism_feint_warp).toBe(1);
    expect(a.x).toBeCloseTo(500, 0);
    expect(a.chakra).toBeCloseTo(15, 5);
    expect(V.decoys.length).toBe(1);
    expect(look(B, a).skillVariant).toBe("prism_feint_warp");
    a.ctrl.H.clear();
    const d = V.decoys[0], hp0 = b.hp;
    ground(g, b, d.x + 10);
    tick(g, 2 / 60);
    expect(b.hp).toBeLessThan(hp0);
    expect(V.decoys.length).toBe(0);
  });

  it("出鏡瞬返的入口位置來自真的穿鏡：tryBounce 之後記下 _v5MirrorExit", () => {
    const { g, a } = match("PRISM", "COLOSSUS");
    ground(g, a, 600); a.facing = 1;
    const m = g.prism.placeMirror(a, 0);
    a.setState("dodge"); a.dodgeT = 0.2;
    g.prism.prev.set(a, { x: m.cx - 40, y: m.cy });
    a.x = m.cx + 4; a.y = m.cy + 44; a.vx = 1200; a.vy = 0;
    expect(g.prism.tryBounce(a, m, "fighter")).toBe(true);
    expect(a._v5MirrorExit).toBeTruthy();
    expect(a._v5MirrorExit.x).toBeCloseTo(m.cx + 4, 0);
  });

  it("兩面鏡 ≤ 320px：擊飛的人被鎖進鏡廊，來回彈 3 次後 2600px/s 貫穿出去", () => {
    const B = match("PRISM", "COLOSSUS"), { g, a, b, V } = B;
    ground(g, a, 300); a.facing = 1;
    const Y = g.world.groundY - 200;
    const m1 = g.prism.placeMirror(a, 0), m2 = g.prism.placeMirror(a, 0);
    m1.cx = 600; m1.cy = Y; m2.cx = 880; m2.cy = Y;
    air(g, b, 740, Y + 44); b.launched = true; b.vx = 500; b.setState("launched");
    let maxN = 0, locked = false, variant = "";
    for (let i = 0; i < 90 && (V.corridors.has(b) || !locked); i++) {
      tick(g, 1 / 60);
      const K = V.corridors.get(b);
      if (K) { locked = true; maxN = Math.max(maxN, K.n); if (!variant) variant = look(B, a).skillVariant; }
    }
    expect(locked).toBe(true);
    expect(variant).toBe("prism_corridor_lock");
    expect(V.corridors.has(b)).toBe(false);
    expect(V.stats.prism_corridor_lock).toBe(1);
    expect(maxN).toBe(2);   // 第 3 次撞鏡當幀就放出去，所以鎖住期間最多看到 2
    expect(b._v5CorridorCd).toBeGreaterThan(0);
    expect(b.prismPierceT).toBeGreaterThan(0);
    expect(sp(b)).toBeLessThanOrEqual(2600);
  });

  it("鏡廊中途鏡子被打碎：當幀安全解鎖、往上卸力，不會卡在半空", () => {
    const { g, a, b, V } = match("PRISM", "COLOSSUS");
    ground(g, a, 300); a.facing = 1;
    const Y = g.world.groundY - 200;
    const m1 = g.prism.placeMirror(a, 0), m2 = g.prism.placeMirror(a, 0);
    m1.cx = 600; m1.cy = Y; m2.cx = 880; m2.cy = Y;
    air(g, b, 740, Y + 44); b.launched = true; b.vx = 500; b.setState("launched");
    tick(g, 2 / 60);
    expect(V.corridors.has(b)).toBe(true);
    g.prism.breakMirror(m2, false);
    tick(g, 1 / 60);
    expect(V.corridors.has(b)).toBe(false);
    expect(b.vy).toBeLessThan(0);
  });

  it("鏡廊逾時（1.2s）一定放開", () => {
    const { g, a, b, V } = match("PRISM", "COLOSSUS");
    ground(g, a, 300);
    const Y = g.world.groundY - 200;
    const m1 = g.prism.placeMirror(a, 0), m2 = g.prism.placeMirror(a, 0);
    m1.cx = 600; m1.cy = Y; m2.cx = 880; m2.cy = Y;
    V.corridors.set(b, { owner: a, a: m1, b: m2, target: m2, n: 0, t: 1.19 });
    m1.life = m2.life = 99;
    V.update(1 / 30);
    expect(V.corridors.has(b)).toBe(false);
  });

  it("長按術＋方向放開（≥2 面鏡）：雙鏡交叉切割 PRISM CROSS-CUT!，兩面鏡碎掉", () => {
    const B = match("PRISM", "COLOSSUS"), { g, a, b } = B;
    ground(g, a, 500); a.facing = 1; ground(g, b, 820);
    const Y = g.world.groundY;
    const m1 = g.prism.placeMirror(a, 0), m2 = g.prism.placeMirror(a, 0);
    m1.cx = 640; m1.cy = Y - 260; m2.cx = 1000; m2.cy = Y - 260;
    const hp0 = b.hp;
    a.skillHoldT = 0.5;
    const r = g.abilities.cast(a, 0.6, 1, 0);
    expect(r.kind).toBe("prismShatterSnipe");
    expect(r.cross).toBe(1);
    expect(b.hp).toBeLessThan(hp0 - 60);
    expect(g.prism.mirrors.filter(m => m.owner === a).length).toBe(0);
    expect(look(B, a).skillVariant).toBe("prism_shatter_snipe");
  });

  it("長按術但沒按方向：維持原本的碎鏡爆裂", () => {
    const { g, a } = match("PRISM", "COLOSSUS");
    ground(g, a, 500); a.facing = 1;
    g.prism.placeMirror(a, 0); g.prism.placeMirror(a, 0);
    a.skillHoldT = 0.5;
    const r = g.abilities.cast(a, 0.6, 0, 0);
    expect(r && r.kind).not.toBe("prismShatterSnipe");
  });
});

// =====================================================================
describe("百鬼 SUMMONER／崩壞者 OVERCHARGE／凝滯 STASIS", () => {
  const spawnImp = (g, a) => {
    g.abilities.castHyakki(a, 0, 1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === a && !x.isGiant);
    s.aiState = "pursue"; s.emergeT = 0;
    return s;
  };

  it("小鬼頂人 0.6s 內 下＋術：本體灌籃；覺醒時兩隻小鬼左右夾撲", () => {
    const B = match("SUMMONER", "COLOSSUS"), { g, a, b, V } = B;
    ground(g, a, 500); ground(g, b, 700);
    const s = spawnImp(g, a);
    s.x = b.x; s.y = b.y - 20;
    expect(g.abilities.triggerAlleyOop(s, b)).toBe(true);
    expect(a._v5Alley).toBeTruthy();
    const hp0 = b.hp;
    const r = g.abilities.cast(a, 0, 0, 1);
    expect(r.kind).toBe("summonerAlleyDunk");
    expect(b.hp).toBeLessThan(hp0);
    expect(b.vy).toBeGreaterThan(0);
    expect(look(B, a).skillVariant).toBe("summoner_alley_oop");
    expect(V.stats.summoner_alley_oop).toBe(1);
  });

  it("頂人的小鬼在灌籃前消失：窗口安全作廢，術照原本的走", () => {
    const { g, a, b } = match("SUMMONER", "COLOSSUS");
    ground(g, a, 500); ground(g, b, 700);
    const s = spawnImp(g, a);
    s.x = b.x; s.y = b.y - 20;
    g.abilities.triggerAlleyOop(s, b);
    g.abilities.shikigami.splice(g.abilities.shikigami.indexOf(s), 1);
    const r = g.abilities.cast(a, 0, 0, 1);
    expect(r && r.kind).not.toBe("summonerAlleyDunk");
    expect(a._v5Alley).toBeNull();
  });

  it("灌籃窗口 0.6s 過了就關", () => {
    const { g, a, b } = match("SUMMONER", "COLOSSUS");
    ground(g, a, 500); ground(g, b, 700);
    const s = spawnImp(g, a);
    s.x = b.x; s.y = b.y - 20;
    g.abilities.triggerAlleyOop(s, b);
    tick(g, 0.7);
    expect(a._v5Alley).toBeNull();
  });

  it("崩壞者：非熱機蓄力中 方向＋Shift 滑步保留蓄力（扣 10 查克拉）", () => {
    const B = match("OVERCHARGE", "COLOSSUS"), { g, a, V } = B;
    ground(g, a, 600); a.facing = 1; a.thermalT = 0;
    finiteChakra(g, a, 30);
    a.ctrl.H.add("attack");
    a.enterCharge("attack");
    expect(a.state).toBe("chargeAttack");
    a.ctrl.dx = 1; a.ctrl.H.add("right"); a.ctrl.H.add("dash");
    tick(g, 1 / 60);
    expect(V.stats.overcharge_dash_cancel).toBe(1);
    expect(a.chakra).toBeCloseTo(20, 5);
    expect(a.state).toBe("chargeAttack");
    expect(look(B, a).skillVariant).toBe("overcharge_dash_cancel");
  });

  it("凝滯：齊射打出 ≥2 顆凍石 → 0.18s 後在主目標身上群爆", () => {
    const B = match("STASIS", "COLOSSUS"), { g, a, b, U, V } = B;
    ground(g, a, 500); ground(g, b, 800);
    const list = g.debris && g.debris.list;
    expect(Array.isArray(list)).toBe(true);
    for (let i = 0; i < 3; i++) list.push({ x: 820 + i * 10, y: g.world.groundY - 60, vx: 0, vy: 0, life: 3, w: 10, h: 10, rot: 0, vr: 0, col: "#888" });
    const lk = { x: 800, y: g.world.groundY - 44, hits: 2, tgt: b, kind: "fighter" };
    const n = U.stasisVolley(a, lk, { speed: 1400 });
    expect(n).toBeGreaterThanOrEqual(2);
    expect(look(B, a).skillVariant).toBe("stasis_cluster_detonate");
    const hp0 = b.hp;
    V.update(0.1); V.update(0.1);
    expect(V.stats.stasis_cluster_detonate).toBe(1);
    expect(b.hp).toBeLessThan(hp0);
  });
});

// =====================================================================
describe("斷肢絕境：彈反 +15ms、再生後反擊窗口", () => {
  const blockAt = (g, f, since) => { f.setState("block"); f.blockStart = g.time - since; };
  const parryWin = g => Math.max(g.tune.input.parryWindowSec || 0.14, (g.tune.combat.parryRegenWindowMs || 110) / 1000);

  it("有斷肢：比原窗口晚 10ms 的攻擊也算彈反；沒斷肢就不算", () => {
    const one = lost => {
      const { g, a, b } = match("COLOSSUS", "COLOSSUS");
      ground(g, a, 600); ground(g, b, 680); b.facing = -1;
      g.limbState[a.idx] = { lost, cd: 0, regen: false, base: 0, prevHp: a.hp };
      blockAt(g, a, parryWin(g) + 0.010);
      return g.applyHit(b, a, { dmg: 30, kb: 500, dirX: -1, dirY: 0, grade: 2, px: a.x, py: a.y - 44 });
    };
    expect(one(1)).toBe("parry");
    expect(one(0)).not.toBe("parry");
  });

  it("晚 20ms（超過 +15ms）就算有斷肢也不行；判定完 blockStart 還原", () => {
    const { g, a, b } = match("COLOSSUS", "COLOSSUS");
    ground(g, a, 600); ground(g, b, 680);
    g.limbState[a.idx] = { lost: 1, cd: 0, regen: false, base: 0, prevHp: a.hp };
    blockAt(g, a, parryWin(g) + 0.020);
    const bs = a.blockStart;
    expect(g.applyHit(b, a, { dmg: 30, kb: 500, dirX: -1, dirY: 0, grade: 2, px: a.x, py: a.y - 44 })).not.toBe("parry");
    expect(a.blockStart).toBe(bs);
  });

  it("彈反再生後 0.35s 內的下一擊傷害 ×1.25（反擊），之後恢復", () => {
    const B = match("COLOSSUS", "COLOSSUS"), { g, a, b } = B;
    ground(g, a, 600); ground(g, b, 680);
    g.limbState[a.idx] = { lost: 1, cd: 0, regen: false, base: 0, prevHp: a.hp };
    expect(g.triggerParryRegen(a, b)).toBe(true);
    expect(a._v5CounterUntil).toBeGreaterThan(g.time);
    const ref = (() => { const R = match("COLOSSUS", "COLOSSUS"); ground(R.g, R.a, 600); ground(R.g, R.b, 680); const h0 = R.b.hp; R.g.applyHit(R.a, R.b, { dmg: 40, kb: 300, dirX: 1, dirY: 0, grade: 2, px: R.b.x, py: R.b.y - 44 }); return h0 - R.b.hp; })();
    const h0 = b.hp;
    g.applyHit(a, b, { dmg: 40, kb: 300, dirX: 1, dirY: 0, grade: 2, px: b.x, py: b.y - 44 });
    expect(h0 - b.hp).toBeCloseTo(ref * 1.25, 3);
    expect(look(B, a).skillVariant).toBe("limb_parry_counter");
    const h1 = b.hp;
    b.invuln = 0;
    g.applyHit(a, b, { dmg: 40, kb: 300, dirX: 1, dirY: 0, grade: 2, px: b.x, py: b.y - 44 });
    expect(h1 - b.hp).toBeLessThan(ref * 1.1);
  });
});

// =====================================================================
describe("跨流派物理化學反應 physicsSynergyEngine", () => {
  it("IGNITE_CHAIN：熱機崩壞者的拳點到推進的瓦斯尾跡 → 整條連環爆，算點火者的", () => {
    const B = match("OVERCHARGE", "NITRO"), { g, a, b, U, E } = B;
    ground(g, a, 500); ground(g, b, 640);
    const y = g.world.groundY - 44;
    U.trails.set(b, [0, 1, 2, 3, 4].map(i => ({ x: 560 + i * 48, y, t: 1.8 })));
    a.thermalT = 1.5;
    const hp0 = b.hp;
    g.applyHit(a, b, { dmg: 10, kb: 200, dirX: 1, dirY: 0, grade: 1, px: 580, py: y });
    expect(U.trails.get(b).length).toBe(0);
    expect(look(B, a).synergyTag).toBe("IGNITE_CHAIN");
    expect(E.stats.IGNITE_CHAIN).toBeGreaterThanOrEqual(1);
    E.update(0.1); E.update(0.1);
    expect(b.hp).toBeLessThan(hp0 - 10);
  });

  it("IGNITE_CHAIN：1500+ 高速撞牆火花也會點燃", () => {
    const { g, a, b, U, E } = match("COLOSSUS", "NITRO");
    const y = g.world.groundY - 44;
    U.trails.set(b, [{ x: 900, y, t: 1.8 }, { x: 948, y, t: 1.8 }]);
    g.wallCrashFX(a, 905, y, 1600, 1, 0, 3);
    expect(U.trails.get(b).length).toBe(0);
    g.wallCrashFX(a, 905, y, 900, 1, 0, 3);
    expect(E.getTag(a)).toBe("IGNITE_CHAIN");
  });

  it("CROSS_PORTAL_OR_PRISM：地葬石撞上鏡界的鏡子 → 至少 ×1.5、歸屬轉移、寫 ownerId", () => {
    const B = match("PRISM", "EARTH"), { g, a, b } = B;
    ground(g, a, 500); a.facing = 1; ground(g, b, 1200);
    const m = g.prism.placeMirror(a, 0);
    const p = g.abilities.launchEarthStone(b, m.cx + 40, m.cy, "DIRECT", 0.3);
    p.vx = -1000; p.vy = 0; p.x = m.cx - 4; p.y = m.cy;
    g.prism.prev.set(p, { x: m.cx + 40, y: m.cy });
    expect(g.prism.tryBounce(p, m, "projectile")).toBe(true);
    expect(p.owner).toBe(a);
    expect(p.ownerId).toBe(a.idx);
    expect(sp(p)).toBeGreaterThanOrEqual(1500 - 1e-6);
    expect(sp(p)).toBeLessThanOrEqual(2600);
    expect(p.synergyTag).toBe("CROSS_PORTAL_OR_PRISM");
    expect(look(B, a).synergyTag).toBe("CROSS_PORTAL_OR_PRISM");
  });

  it("CROSS_PORTAL_OR_PRISM：小鬼穿過裂隙蟲洞 → 改道、打標籤、速度不超過 2600", () => {
    const { g, a, b, E } = match("WORMHOLE", "SUMMONER");
    const mk = (x, slot) => ({ id: 90 + x, owner: a, slot, x, y: g.world.groundY - 100, r: 44, life: 9, max: 9, pulse: 0, cdMap: new Map() });
    const pA = mk(400, "blue"), pB = mk(1000, "orange");
    g.wormhole.portals.push(pA, pB);
    g.abilities.castHyakki(b, 0, 1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b && !x.isGiant);
    s.vx = 4000; s.vy = 0; s.x = 400; s.y = pA.y;
    g.wormhole._teleportEntity(s, pA, pB, false);
    expect(s.synergyTag).toBe("CROSS_PORTAL_OR_PRISM");
    expect(Math.abs(s.x - 1000)).toBeLessThan(60);
    expect(sp(s)).toBeLessThanOrEqual(2600);
    expect(E.getTag(a)).toBe("CROSS_PORTAL_OR_PRISM");
  });

  it("OBJECT_HIJACK：鎖鏈飛行中擦到敵方石頭 → 抓過來反射；凝滯定住敵方石頭也記劫持", () => {
    const B = match("ANCHOR", "EARTH"), { g, a, b, E } = B;
    ground(g, a, 500); a.facing = 1; ground(g, b, 1300);
    g.anchor.fire(a, 0, 1, 0);
    const ch = g.anchor.chains.get(a);
    expect(ch && ch.state).toBe("shoot");
    const p = g.abilities.launchEarthStone(b, ch.x + 40, ch.y, "DIRECT", 0.3);
    p.vx = -900; p.vy = 0;
    ch.prevX = ch.x; ch.prevY = ch.y; ch.x += 80;
    E.stepChainHijack();
    expect(p.owner).toBe(a);
    expect(p.ownerId).toBe(a.idx);
    expect(p.vx).toBeGreaterThan(0);
    expect(look(B, a).synergyTag).toBe("OBJECT_HIJACK");

    const S = match("STASIS", "EARTH");
    const p2 = S.g.abilities.launchEarthStone(S.b, 700, S.g.world.groundY - 200, "DIRECT", 0.3);
    S.g.stasis._lockTarget(S.a, "projectile", p2, p2.x, p2.y);
    expect(p2.ownerId).toBe(S.a.idx);
    expect(S.E.getTag(S.a)).toBe("OBJECT_HIJACK");
  });

  it("SUPER_COLLISION：兩人迎面相撞速度和 > 2400 → 卡肉 4 幀＋雙向震波彈開", () => {
    const B = match("COLOSSUS", "NITRO"), { g, a, b, E } = B;
    air(g, a, 700, g.world.groundY - 200); air(g, b, 730, g.world.groundY - 200);
    a.vx = 1400; b.vx = -1400; a.launched = b.launched = true;
    g.hitstopT = 0;
    E.stepCollisions();
    expect(g.hitstopT).toBeGreaterThan(0);
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
    expect(look(B, a).synergyTag).toBe("SUPER_COLLISION");
    expect(look(B, b).synergyTag).toBe("SUPER_COLLISION");
    // 同一對 1s 內不重複
    a.x = 700; b.x = 730; a.vx = 1400; b.vx = -1400;
    const n = E.stats.SUPER_COLLISION;
    E.stepCollisions();
    expect(E.stats.SUPER_COLLISION).toBe(n);
  });

  it("速度慢的擦撞不算對撞", () => {
    const { g, a, b, E } = match("COLOSSUS", "NITRO");
    air(g, a, 700, g.world.groundY - 200); air(g, b, 730, g.world.groundY - 200);
    a.vx = 600; b.vx = -600;
    E.stepCollisions();
    expect(E.stats.SUPER_COLLISION).toBe(0);
  });

  it("兩人都沒被打飛的互衝（拼拳範疇）不算對撞", () => {
    const { g, a, b, E } = match("COLOSSUS", "NITRO");
    air(g, a, 700, g.world.groundY - 200); air(g, b, 730, g.world.groundY - 200);
    a.vx = 1400; b.vx = -1400; a.launched = b.launched = false;
    E.stepCollisions();
    expect(E.stats.SUPER_COLLISION).toBe(0);
  });
});

// =====================================================================
describe("安全：2600 速限、逐段穿牆、蟲洞冷卻、防死鎖", () => {
  it("角色、投射物、小鬼一律 ≤ 2600 px/s", () => {
    const { g, a, b, E } = match("EARTH", "SUMMONER");
    air(g, a, 700, g.world.groundY - 300); a.vx = 5000; a.vy = -3000;
    const p = g.abilities.launchEarthStone(a, 600, g.world.groundY - 300, "DIRECT", 0.3); p.vx = 6000; p.vy = 0;
    g.abilities.castHyakki(b, 0, 1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b); s.vx = -4000; s.vy = 0;
    E.update(1 / 60);
    for (const e of [a, p, s]) expect(sp(e)).toBeLessThanOrEqual(2600 + 1e-6);
  });

  it("1500+ 的小鬼一幀跳過整格牆：退回牆前一段，交給核心處理撞牆", () => {
    const B = match("COLOSSUS", "SUMMONER"), { g, b, E, MAT } = B;
    const w = g.world, r = 6, y = (r + 0.5) * w.cell;
    let c = 0;
    for (let cc = 10; cc < w.cols - 10; cc++) if (!w.mat[r * w.cols + cc - 2] && !w.mat[r * w.cols + cc] && !w.mat[r * w.cols + cc + 2]) { c = cc; break; }
    expect(c).toBeGreaterThan(0);
    w.place(c, r, MAT.CONCRETE, 0, 0);
    g.abilities.castHyakki(b, 0, 1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b);
    const x0 = (c - 2 + 0.5) * w.cell, x1 = (c + 2 + 0.5) * w.cell;
    E.prevPos.set(s, { x: x0, y });
    s.x = x1; s.y = y; s.vx = 2000; s.vy = 0;
    g._synDt = 1 / 60;
    E.stepSafety();
    expect(s.x).toBeLessThan(c * w.cell);
    expect(E.stats.substepped).toBe(1);
  });

  it("蟲洞 0.18s 單門冷卻：剛穿過的那扇門 0.18s 內不能再進，過了就恢復（不死鎖）", () => {
    const { g, a, b } = match("WORMHOLE", "EARTH");
    const mk = (x, slot) => ({ id: 50 + x, owner: a, slot, x, y: g.world.groundY - 100, r: 44, life: 9, max: 9, pulse: 0, cdMap: new Map() });
    const pA = mk(400, "blue"), pB = mk(1000, "orange");
    g.wormhole.portals.push(pA, pB);
    const p = g.abilities.launchEarthStone(b, 400, pA.y, "DIRECT", 0.3); p.vx = 0; p.vy = 0; p.life = 99;
    g.wormhole._teleportEntity(p, pA, pB, false);
    expect(g.wormhole._canTeleport(p, pB)).toBe(false);
    const away = n => { for (let i = 0; i < n; i++) { p.x = 200; p.y = pA.y; p.vx = 0; p.vy = 0; p.life = 99; g.tick(1 / 60); } };
    away(10);   // 0.167s：核心 0.14s 冷卻已過，但 0.18s 單門冷卻還在
    expect(g.wormhole._canTeleport(p, pB)).toBe(false);
    away(2);    // 0.2s：冷卻結束
    expect(g.wormhole._canTeleport(p, pB)).toBe(true);
  });

  it("兩扇門疊在一起的最壞情況：3 秒內傳送次數有上限，遊戲照跑、之後還能再傳", () => {
    const { g, a, b, E } = match("WORMHOLE", "EARTH");
    const Y = g.world.groundY - 300;
    const mk = (slot) => ({ id: slot === "blue" ? 71 : 72, owner: a, slot, x: 700, y: Y, r: 44, life: 99, max: 99, pulse: 0, cdMap: new Map() });
    const pA = mk("blue"), pB = mk("orange");
    g.wormhole.portals.push(pA, pB);
    const p = g.abilities.launchEarthStone(b, 700, Y, "DIRECT", 0.3); p.life = 999;
    let n = 0;
    const orig = g.wormhole._teleportEntity;
    g.wormhole._teleportEntity = function (...args) { n++; return orig.apply(this, args); };
    for (let i = 0; i < 180; i++) { p.x = 700; p.y = Y; p.vx = 0; p.vy = 0; p.life = 999; g.tick(1 / 60); }
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(12);
    expect(g.mode).toBe("fight");
    // 移開 2 秒再回來：可以再傳（沒有永久鎖死）
    E.portalLock.clear();
    for (let i = 0; i < 120; i++) { p.x = 200; p.y = Y; p.life = 999; g.tick(1 / 60); }
    expect(g.wormhole._canTeleport(p, pA)).toBe(true);
  });

  it("鎖鏈套住的小鬼消失／勾住的人倒地：鎖鏈當幀放開", () => {
    const { g, a, b, E } = match("ANCHOR", "SUMMONER");
    ground(g, a, 500);
    g.abilities.castHyakki(b, 0, 1, 0);
    const s = g.abilities.shikigami.find(x => x.owner === b);
    g.anchor.fire(a, 0, 1, 0);
    const ch = g.anchor.chains.get(a);
    ch.state = "bola"; ch.target = s; ch.targetKind = "shikigami";
    g.abilities.shikigami.splice(g.abilities.shikigami.indexOf(s), 1);
    E.stepTethers();
    expect(g.anchor.chains.has(a)).toBe(false);

    g.anchor.fire(a, 0, 1, 0);
    const ch2 = g.anchor.chains.get(a);
    ch2.state = "hookEnemy"; ch2.target = b; ch2.targetKind = "fighter";
    b.ko = true;
    E.stepTethers();
    expect(g.anchor.chains.has(a)).toBe(false);
  });

  it("鎖鏈拉著的牆整棟崩掉：核心鎖鏈放開（V5 不干擾）", () => {
    const { g, a } = match("ANCHOR", "COLOSSUS");
    ground(g, a, 500);
    const w = g.world;
    let cell = null;
    for (let i = 0; i < w.mat.length && !cell; i++) if (w.mat[i] && w.oneWay[i] !== 1 && w.bid[i]) cell = { c: i % w.cols, r: (i / w.cols) | 0, idx: i };
    g.anchor.fire(a, 0, 1, 0);
    const ch = g.anchor.chains.get(a);
    ch.state = "zip"; ch.wallCell = { ...cell, isCracked: false }; ch.x = (cell.c + 0.5) * w.cell; ch.y = (cell.r + 0.5) * w.cell;
    w.mat[cell.idx] = 0;
    tick(g, 2 / 60);
    expect(g.anchor.chains.get(a) && g.anchor.chains.get(a).state === "zip").toBeFalsy();
  });

  it("抓牆鑽樓遇到鑽不動的鋼骨：提早結束、退回空位，不卡在牆裡", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, V, MAT } = B;
    const spot = spotBeforeBuilding(B, 1);
    ground(g, a, spot.x); ground(g, b, spot.x + 60); a.facing = 1;
    const w = g.world, c0 = spot.b.c0;
    for (let c = c0; c <= c0 + 3; c++) for (let r = w.groundRow - 12; r < w.groundRow; r++) w.place(c, r, MAT.BEDROCK, w.bid[r * w.cols + c] || 0, 0);
    a.ctrl.H.add("skill"); tick(g, 0.3);
    a.ctrl.H.add("interact"); tick(g, 1 / 60);
    a.ctrl.H.clear();
    tick(g, 0.8);
    expect(V.breaches.size).toBe(0);
    expect(w.solidAt(a.x, a.y - 30)).toBe(false);
    expect(w.solidAt(b.x, b.y - 30)).toBe(false);
  });
});

// =====================================================================
describe("視覺契約：每個 skillVariant／synergyTag 都送到 vfxState，reset() 清乾淨", () => {
  it("13 個 V5 skillVariant 與 4 個 synergyTag 都曾出現在 getArchetypeVisualState()", () => {
    const B = boot();
    expect([...seenVariants].filter(v => B.V5.VARIANTS.includes(v)).sort()).toEqual([...B.V5.VARIANTS].sort());
    expect([...seenTags].sort()).toEqual([...B.SE.TAGS].sort());
  });

  it("欄位：原本 8 個＋synergyTag，型別與範圍正確", () => {
    const B = match("PRISM", "EARTH");
    const s = look(B, B.a);
    expect(Object.keys(s).sort()).toEqual(["accentIntensity", "archetype", "chargeRatio", "isOverdriveFlow", "orbitCount", "skillPhase", "skillProgress", "skillVariant", "synergyTag"]);
    expect(typeof s.synergyTag).toBe("string");
    expect(["none", ...B.SE.TAGS]).toContain(s.synergyTag);
  });

  it("reset()／新的一局：skillVariant 與 synergyTag 回到 none，內部暫存清空", () => {
    const B = match("NITRO", "COLOSSUS"), { g, a, b, U, V, E } = B;
    ground(g, a, 600); ground(g, b, 700); a.facing = 1;
    g.applyHit(a, b, { dmg: 10, kb: 300, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 44, isSkill: true });
    a.ctrl.dx = -1; a.ctrl.H.add("left"); a.ctrl.H.add("jump"); a.ctrl.P.add("jump");
    tick(g, 1 / 60);
    E.tag(a, "SUPER_COLLISION");
    V.decoys.push({ owner: a, x: 1, y: 1, t: 1, max: 1 });
    expect(look(B, a).skillVariant).toBe("nitro_blast_cancel");
    expect(look(B, a).synergyTag).toBe("SUPER_COLLISION");
    U.reset(); V.reset(); E.reset();
    expect(B.SU.getArchetypeVisualState(a).skillVariant).toBe("none");
    expect(B.SU.getArchetypeVisualState(a).synergyTag).toBe("none");
    expect(V.decoys.length + V.corridors.size + V.breaches.size + V.implodes.length).toBe(0);
    expect(E.tags.size).toBe(0);
    // newMatch 也會自動清
    E.tag(a, "IGNITE_CHAIN");
    g.startMatch({ mode: "practice", p1Archetype: "NITRO", p2Archetype: "COLOSSUS" });
    expect(E.tags.size).toBe(0);
  });
});

// =====================================================================
describe("FLOW 覺醒與整場穩定度", () => {
  it("最後 30 秒：V5 招式查克拉消耗歸零", () => {
    const B = match("PRISM", "COLOSSUS"), { g, a, V } = B;
    B.SU.config.forceFlow = true;
    try {
      finiteChakra(g, a, 0);
      ground(g, a, 700);
      a._v5MirrorExit = { t: g.time, x: 500, y: g.world.groundY };
      a.ctrl.H.add("dash");
      tick(g, 1 / 60);
      expect(V.stats.prism_feint_warp).toBe(1);
      expect(a.chakra).toBe(0);
    } finally { B.SU.config.forceFlow = false; }
  });

  it("10 流派 × AI 對打 20 秒：不丟例外，全程角色速度 ≤ 2600", () => {
    const A = ["OVERCHARGE", "SUMMONER", "EARTH", "PRISM", "ANCHOR", "NITRO", "WORMHOLE", "POLARITY", "COLOSSUS", "STASIS"];
    for (let i = 0; i < A.length; i++) {
      const B = boot({ seed: 20 + i });
      B.g.startMatch({ mode: "watch", p1Archetype: A[i], p2Archetype: A[(i + 3) % A.length], aiDifficulty: "hard" });
      let maxSp = 0;
      for (let t = 0; t < 20 * 60; t++) {
        B.g.tick(1 / 60);
        for (const f of B.g.fighters) maxSp = Math.max(maxSp, sp(f));
      }
      expect(maxSp).toBeLessThanOrEqual(2600 + 1e-6);
      for (const f of B.g.fighters) { expect(Number.isFinite(f.x)).toBe(true); expect(Number.isFinite(f.hp)).toBe(true); }
    }
  }, 120000);
});
