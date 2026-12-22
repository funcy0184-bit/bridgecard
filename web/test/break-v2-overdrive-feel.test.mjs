// 斷界之拳 V2｜V4.5 手感與平衡總強化（overdriveFeel.js）：瓦斯桶爆破、屋頂結構、煙塵、打擊強弱、追擊衝勁、平衡
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const HTML = read("index.html");
const ALL = [...HTML.matchAll(/src="src\/([A-Za-z0-9]+)\.js"/g)].map(m => m[1]).filter(f => f !== "selectScreen");

function seededMath(seed = 1) {
  let s = seed >>> 0;
  const M = Object.create(Math);
  M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M;
}
function boot({ withFeel = true, seed = 5 } = {}) {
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
    if (!withFeel && f === "overdriveFeel") continue;
    vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  }
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  const api = withFeel ? vm.runInContext("OverdriveFeel", ctx) : null;
  return { g, ctx, api, MAT: vm.runInContext("MAT", ctx) };
}
function match(p1 = "OVERCHARGE", p2 = "STASIS", opts) {
  const B = boot(opts);
  B.g.startMatch({ mode: "practice", p1Archetype: p1, p2Archetype: p2 });
  const [a, b] = B.g.fighters;
  return { ...B, a, b };
}
const tick = (g, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) g.tick(1 / 60); };
const place = (g, f, x, y = null) => { f.x = x; f.y = y ?? g.world.groundY; f.vx = 0; f.vy = 0; f.onGround = y === null; f.launched = false; f.state = "idle"; };
const cellXY = (w, i) => ({ c: i % w.cols, r: (i / w.cols) | 0 });

describe("載入與開關", () => {
  it("index.html 在最後一個進階動作包之後載入；核心檔沒有引用本模組", () => {
    expect(HTML.indexOf('src="src/overdriveFeel.js"')).toBeGreaterThan(HTML.indexOf('src="src/archetypeAdvancedMovesB3.js"'));
    for (const f of ["game", "fighter", "world", "renderer", "nitro", "abilities"]) expect(read(`src/${f}.js`)).not.toMatch(/overdriveFeel|OverdriveFeel/);
  });

  it("enabled=false：地圖、整場 AI 對打結果跟沒載入一模一樣", () => {
    const run = withFeel => {
      const B = boot({ withFeel, seed: 9 });
      if (B.api) B.api.config.enabled = false;
      B.g.startMatch({ mode: "watch", p1Archetype: "NITRO", p2Archetype: "STASIS", aiDifficulty: "hard" });
      tick(B.g, 12);
      return { hp: B.g.fighters.map(f => Math.round(f.hp)), x: B.g.fighters.map(f => Math.round(f.x)), cells: B.g.world.mat.reduce((n, v) => n + (v ? 1 : 0), 0) };
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe("拆樓爆破：瓦斯桶＋屋頂結構", () => {
  it("每棟樓一樓與屋頂都有瓦斯桶，屋頂有水塔／看板，而且算進那棟樓（會一起倒、會長回來）", () => {
    const { g } = match();
    const U = g.odFeel, w = g.world;
    expect(w.buildings.length).toBeGreaterThan(10);
    expect(U.tanks.filter(t => t.ground).length).toBe(w.buildings.length);
    expect(U.tanks.filter(t => !t.ground).length).toBe(w.buildings.length);
    for (const t of U.tanks) for (const i of t.cells) { expect(w.mat[i]).toBeTruthy(); expect(w.origMat[i]).toBe(w.mat[i]); }
    for (const b of w.buildings) {
      let roofCells = 0;
      for (let r = b.top; r < b.top + 6; r++) for (let c = b.c0; c <= b.c1; c++) if (w.mat[w.idx(c, r)] && w.bid[w.idx(c, r)] === b.id) roofCells++;
      expect(roofCells).toBeGreaterThan(4);
    }
    // 一樓的桶子可以走過去（oneWay 2），不會擋路
    for (const t of U.tanks.filter(t => t.ground)) for (const i of t.cells) expect(w.oneWay[i]).toBe(2);
  });

  it("打爆瓦斯桶 → 爆炸：炸開周圍建築、附近角色受傷被炸飛", () => {
    const { g, a, b } = match();
    const w = g.world, t = g.odFeel.tanks.find(t => t.ground);
    const tx = (t.c0 + 1) * w.cell;
    place(g, a, tx - 40); place(g, b, tx + 1600);
    const before = w.mat.reduce((n, v) => n + (v ? 1 : 0), 0), hp0 = a.hp, far0 = b.hp;
    const { c, r } = cellXY(w, t.cells[0]);
    w.destroyCell(c, r, {});
    tick(g, 0.1);
    expect(g.odFeel.stats.explosions).toBe(1);
    expect(before - w.mat.reduce((n, v) => n + (v ? 1 : 0), 0)).toBeGreaterThan(20);
    expect(a.hp).toBeLessThan(hp0);
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(300);
    expect(b.hp).toBe(far0);            // 遠處的人不受影響
  });

  it("相鄰的桶會連鎖爆炸（一顆接一顆，不是同一幀）", () => {
    const { g } = match();
    const w = g.world, U = g.odFeel;
    const t = U.tanks.find(t => t.ground);
    // 在旁邊再放一組桶，模擬兩桶靠在一起
    const c2 = t.c0 + 3, extra = { cells: [], c0: c2, r0: t.r0, w: 1, h: 3, ground: true };
    for (let r = t.r0; r < t.r0 + 3; r++) { if (!w.mat[w.idx(c2, r)]) w.place(c2, r, 2, 0, 2); extra.cells.push(w.idx(c2, r)); }
    U.setTanks([t, extra]);
    const { c, r } = cellXY(w, t.cells[0]);
    w.destroyCell(c, r, {});
    g.tick(1 / 60); g.tick(1 / 60); g.tick(1 / 60);
    expect(U.stats.explosions).toBe(1);
    tick(g, 0.2);
    expect(U.stats.explosions).toBe(2);
    expect(U.stats.chained).toBe(1);
  });

  it("爆炸在一樓炸斷承重 → 整棟倒塌（屋頂水塔一起倒，不會浮在半空）", () => {
    const { g, a, b } = match();
    const w = g.world;
    place(g, a, 200); place(g, b, 5600);
    const t = g.odFeel.tanks.find(t => t.ground);
    const bld = w.buildings.find(B => t.c0 >= B.c0 && t.c0 <= B.c1);
    // 先把這層的承重打到剩一點點，再引爆
    for (let c = bld.c0; c <= bld.c1; c++) { const i = w.idx(c, bld.bot); if (w.mat[i] && !t.cells.includes(i) && c % 3) w.destroyCell(c, bld.bot, {}); }
    const { c, r } = cellXY(w, t.cells[0]);
    w.destroyCell(c, r, {});
    tick(g, 0.6);
    expect(w.collapses).toBeGreaterThan(0);
    let roofLeft = 0;
    for (let r2 = bld.top; r2 < bld.top + 6; r2++) for (let c2 = bld.c0; c2 <= bld.c1; c2++) if (w.mat[w.idx(c2, r2)]) roofLeft++;
    expect(roofLeft).toBe(0);
  });

  it("瓦斯桶會跟著建築長回來，而且可以再爆一次", () => {
    const { g } = match();
    const w = g.world, t = g.odFeel.tanks.find(t => t.ground);
    const { c, r } = cellXY(w, t.cells[0]);
    w.destroyCell(c, r, {});
    tick(g, 0.1);
    expect(t.armed).toBe(false);
    for (const i of t.cells) { w.mat[i] = w.origMat[i]; w.hp[i] = w.maxHp[i] || 50; }   // 模擬再生完成
    tick(g, 0.6);                        // 模組自己發現桶子長齊了 → 重新上膛
    expect(t.armed).toBe(true);
    w.destroyCell(c, r, {});
    tick(g, 0.2);
    expect(g.odFeel.stats.explosions).toBe(2);
  });
});

describe("打擊感：有強有弱＋速度節奏", () => {
  const hs = (on, h) => {
    const B = match("OVERCHARGE", "COLOSSUS");
    B.api.config.rhythm.enabled = on;
    place(B.g, B.a, 3000); place(B.g, B.b, 3060);
    B.g.hitstopT = 0;
    B.g.applyHit(B.a, B.b, { px: B.b.x, py: B.b.y - 44, dirX: 1, dirY: -0.2, ...h });
    B.api.config.rhythm.enabled = true;
    return B.g.hitstopT;
  };
  it("輕拳頓幀變短（更脆），重擊／滿蓄頓幀變長（更沉）", () => {
    const light = { dmg: 10, kb: 300, grade: 0 }, heavy = { dmg: 60, kb: 1200, grade: 3, isHeavy: true, chargeU: 0.6 }, peak = { dmg: 90, kb: 1600, grade: 4, isHeavy: true, chargeU: 1 };
    expect(hs(true, light)).toBeLessThan(hs(false, light) * 0.8);
    expect(hs(true, heavy)).toBeGreaterThan(hs(false, heavy) * 1.1);
    expect(hs(true, peak)).toBeGreaterThan(hs(false, peak) * 1.2);
  });

  it("重擊命中後 0.45s 內衝刺 +15%；輕拳命中或過了時間就沒有", () => {
    const dash = (h, wait) => {
      const B = match("POLARITY", "COLOSSUS");
      const { g, a, b } = B;
      place(g, a, 3000); place(g, b, 3060);
      g.applyHit(a, b, { px: b.x, py: b.y - 44, dirX: 1, dirY: -0.2, ...h });
      g.time += wait;
      a.dodgeCd = 0; a.state = "idle"; a.onGround = true;
      a.doDodge(1, 0);
      return Math.abs(a.vx);
    };
    const heavy = { dmg: 60, kb: 1200, grade: 3, isHeavy: true, chargeU: 0.6 }, light = { dmg: 10, kb: 300, grade: 0 };
    const base = dash(light, 0);
    expect(dash(heavy, 0.2)).toBeCloseTo(base * 1.15, 0);
    expect(dash(heavy, 0.6)).toBeCloseTo(base, 0);
  });
});

describe("煙塵", () => {
  it("被打飛超過 1100px/s 會拖一路煙", () => {
    const { g, a, b } = match();
    place(g, a, 3000); place(g, b, 3200, g.world.groundY - 300);
    const n0 = g.particles.list ? g.particles.list.length : null;
    let spawned = 0;
    const orig = g.particles.spawn.bind(g.particles);
    g.particles.spawn = (...args) => { spawned++; return orig(...args); };
    b.launched = true; b.state = "hitstun"; b.vx = 1500; b.vy = -200;
    g.odFeel.update(1 / 20);
    expect(spawned).toBeGreaterThan(0);
    void n0;
  });

  it("重摔地面與整棟倒塌會掀起往兩側滾的地面煙浪", () => {
    const { g, a } = match();
    let left = 0, right = 0;
    const orig = g.particles.spawn.bind(g.particles);
    g.particles.spawn = (k, x, y, vx, ...r) => { if (vx < -200) left++; if (vx > 200) right++; return orig(k, x, y, vx, ...r); };
    place(g, a, 3000);
    g.groundSmashFX(a, 2200);
    expect(left).toBeGreaterThan(4);
    expect(right).toBeGreaterThan(4);
  });
});

describe("平衡", () => {
  it("推進的貼身瓦斯大爆炸有 3.5 秒冷卻（以前滑過去就炸、沒有冷卻）", () => {
    const { g, a, b } = match("NITRO", "STASIS");
    place(g, a, 3000); place(g, b, 3060);
    const charge = () => g.nitro.dashCharge.set(a, { val: 1, idleT: 0, lastX: a.x, lastY: a.y });
    charge();
    expect(g.nitro.triggerDashOverblast(a)?.kind).toBe("dashOverblast");
    charge(); place(g, a, 3000); place(g, b, 3060);
    expect(g.nitro.triggerDashOverblast(a)).toBe(null);
    expect(g.nitro.dashCharge.get(a).val).toBeLessThan(0.55);   // 冷卻中壓到門檻下，走原本的衝刺撞人
    g.time += 3.6;
    charge(); place(g, a, 3000); place(g, b, 3060);
    expect(g.nitro.triggerDashOverblast(a)?.kind).toBe("dashOverblast");
  });

  it("角色輸出／受傷倍率照表套用（凝滯打推進 = 基礎 × 凝滯輸出 × 推進受傷）", () => {
    const { g, a, b, api } = match("STASIS", "NITRO");
    place(g, a, 3000); place(g, b, 3060);
    a.ko = false; b.ko = false;
    const hp0 = b.hp;
    g.applyHit(a, b, { dmg: 40, kb: 200, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 44 });
    const T = api.config.balance.archetypes;
    expect(hp0 - b.hp).toBeCloseTo(40 * T.STASIS.out * T.NITRO.in, 0);
    // 倍率在合理範圍內：只是微調，不是改掉角色
    for (const k of Object.keys(T)) { expect(T[k].out).toBeGreaterThanOrEqual(0.75); expect(T[k].out).toBeLessThanOrEqual(1.4); expect(T[k].in).toBeGreaterThanOrEqual(0.8); expect(T[k].in).toBeLessThanOrEqual(1.25); }
    expect(Object.keys(T).length).toBe(10);
  });

  it("十隻角色互打 20 秒 AI 對戰都不會壞（含 2v2）", () => {
    const A = ["OVERCHARGE", "SUMMONER", "EARTH", "PRISM", "ANCHOR", "NITRO", "WORMHOLE", "POLARITY", "COLOSSUS", "STASIS"];
    for (let i = 0; i < A.length; i++) {
      const B = boot({ seed: 30 + i });
      B.g.startMatch({ mode: "watch", p1Archetype: A[i], p2Archetype: A[(i + 3) % A.length], aiDifficulty: "hard" });
      expect(() => tick(B.g, 20)).not.toThrow();
      for (const f of B.g.fighters) { expect(Number.isFinite(f.x)).toBe(true); expect(Number.isFinite(f.hp)).toBe(true); }
    }
  }, 60000);
});
