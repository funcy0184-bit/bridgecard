// 斷界之拳 V2｜V4.4 OVERDRIVE IMPACT 視覺層：觀察式掛點不改物理、10 流派精防紋章、
// 專屬 E 抓摔爆發、磁吸拉力線、時停陷阱鐘面與踩中波紋、拆樓煙塵／鋼筋電光／焦黑裂紋上限、終局遠景
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "stasis", "colossus", "fighter", "ai", "renderer"];
const ARCHES = ["OVERCHARGE", "SUMMONER", "EARTH", "PRISM", "ANCHOR", "NITRO", "WORMHOLE", "POLARITY", "COLOSSUS", "STASIS"];

function seededMath(seed = 1) {
  let s = seed >>> 0;
  const M = Object.create(Math);
  M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M;
}
function bootGame(withVfx = true) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {}, width: 2400, height: 560 });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: seededMath(7), document });
  const files = [...BASE, ...(withVfx ? ["impactVfx"] : []), "game"];
  for (const f of files) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  return { g, ctx, nop };
}
function match(withVfx, p1, p2 = "SUMMONER") {
  const { g, nop } = bootGame(withVfx);
  g.startMatch({ mode: "practice", p1Archetype: p1, p2Archetype: p2 });
  if (withVfx) g.impactVfx.installHooks();
  return { g, nop, a: g.fighters[0], b: g.fighters[1] };
}
const grabAt = (g, a, b) => { b.x = a.x + 60; b.y = a.y; return g.abilities.throwInteract(a, 1, 1, 0); };
const snap = f => ({ x: f.x, y: f.y, vx: f.vx, vy: f.vy, hp: f.hp, state: f.state });
const tags = g => g.impactVfx.geo.glyphs.map(x => x.tag);

describe("V4.4 視覺層：觀察式掛點", () => {
  it("掛點只包一層：原方法照跑、回傳值原封不動，物理結果跟沒載入特效一模一樣", () => {
    for (const arch of ["OVERCHARGE", "NITRO", "STASIS", "POLARITY"]) {
      const run = withVfx => {
        const { g, a, b } = match(withVfx, arch);
        const res = grabAt(g, a, b);
        return { res: JSON.parse(JSON.stringify(res)), a: snap(a), b: snap(b) };
      };
      expect(run(true)).toEqual(run(false));
    }
    const { g } = match(true, "POLARITY");
    expect(g.abilities.throwInteract.__vfxObserved).toBe(true);
    expect(g.polarity.polarityPull.__vfxObserved).toBe(true);
    expect(g.applyArchetypeParryBonus.__vfxObserved).toBe(true);
    // 重複安裝不會套兩層
    g.impactVfx._hooked = false; g.impactVfx.installHooks();
    expect(g.abilities.throwInteract.__vfxOriginal.__vfxObserved).toBeUndefined();
  });

  it("精準格擋加成的物理跟沒特效一致（10 流派）", () => {
    for (const arch of ARCHES) {
      const run = withVfx => {
        const { g, a, b } = match(withVfx, arch, "COLOSSUS");
        b.x = a.x + 80;
        g.applyArchetypeParryBonus(a, b, { px: a.x, py: a.y - 40 });
        return { a: snap(a), b: snap(b), thermal: a.thermalT ?? null };
      };
      expect(run(true)).toEqual(run(false));
    }
  });

  it("特效出錯不會影響戰鬥：觀察端丟例外，原方法照常回傳", () => {
    const { g, a, b } = match(true, "OVERCHARGE");
    g.impactVfx.onSignatureGrab = () => { throw new Error("boom"); };
    const res = grabAt(g, a, b);
    expect(res.kind).toBe("wallSlamGrab");
    expect(res.tag).toBe("THERMAL SLAM!");
  });
});

describe("V4.4 視覺層：流派專屬特效", () => {
  it("10 流派精準格擋各自閃一個 0.18s 紋章，跟著防禦者", () => {
    for (const arch of ARCHES) {
      const { g, a, b } = match(true, arch);
      g.applyArchetypeParryBonus(a, b, { px: a.x, py: a.y - 40 });
      const gl = g.impactVfx.geo.glyphs.find(x => x.tag === `parry:${arch}`);
      expect(gl, arch).toBeTruthy();
      expect(gl.life).toBeCloseTo(0.18);
      expect(gl.follow).toBe(a);
      expect(gl.strokes.length).toBeGreaterThan(1);
    }
    const nitro = match(true, "NITRO");
    nitro.g.applyArchetypeParryBonus(nitro.a, nitro.b, {});
    expect(nitro.g.impactVfx.geo.glyphs.at(-1).mode).toBe("contract");
  });

  it("四種專屬 E 抓摔各有自己的爆發；普通抓摔、揮空不加幾何特效", () => {
    const cases = { OVERCHARGE: "THERMAL SLAM!", NITRO: "POINT-BLANK BLAST!", STASIS: "STASIS PALM!", POLARITY: "POLARITY BRAND!" };
    for (const [arch, tag] of Object.entries(cases)) {
      const { g, a, b } = match(true, arch);
      const res = grabAt(g, a, b);
      expect(res.tag).toBe(tag);
      expect(tags(g)).toContain(tag);
    }
    const t = match(true, "OVERCHARGE");
    grabAt(t.g, t.a, t.b);
    expect(t.g.impactVfx.geo.puffs.some(p => p.tone === "steam")).toBe(true);
    // 揮空：距離太遠
    const w = match(true, "NITRO");
    w.b.x = w.a.x + 400;
    expect(w.g.abilities.throwInteract(w.a, 1, 1, 0).kind).toBe("grabWhiff");
    expect(w.g.impactVfx.geo.glyphs.length).toBe(0);
  });

  it("極性磁吸：雙方之間 0.16s 拉力線，端點綁兩人", () => {
    const { g, a, b } = match(true, "POLARITY");
    b.x = a.x + 300;
    const res = g.polarity.polarityPull(a, b);
    expect(res.kind).toBe("polarityPull");
    const L = g.impactVfx.geo.links;
    expect(L.length).toBe(1);
    expect(L[0].f).toBe(a); expect(L[0].o).toBe(b);
    expect(L[0].life).toBeCloseTo(0.16);
    g.impactVfx.update(0.2);
    expect(g.impactVfx.geo.links.length).toBe(0);
  });

  it("時停陷阱：踩中（陷阱消失＋主人多一個鎖定）才放收縮波紋；過期或被清掉不放", () => {
    const { g, a } = match(true, "STASIS");
    const st = g.stasis, vfx = g.impactVfx;
    const ripples = () => vfx.geo.glyphs.filter(x => x.tag === "trap" && x.mode === "implode").length;
    // 踩中
    st.traps.set(a, { owner: a, x: 300, y: 600, r: 76, life: 3, max: 4.5, rot: 0 });
    vfx._observeTraps();
    st.traps.delete(a); st.locks.set(a, { kind: "fighter" });
    vfx._observeTraps();
    expect(ripples()).toBe(3);
    // 過期
    vfx.geo.glyphs.length = 0; st.locks.clear();
    const tr = { owner: a, x: 300, y: 600, r: 76, life: 0.01, max: 4.5, rot: 0 };
    st.traps.set(a, tr); vfx._observeTraps();
    tr.life = 0; st.traps.delete(a); vfx._observeTraps();
    expect(ripples()).toBe(0);
    // clearOwner（同時刪掉鎖定）
    st.traps.set(a, { owner: a, x: 300, y: 600, r: 76, life: 3, max: 4.5, rot: 0 }); vfx._observeTraps();
    st.clearOwner(a); vfx._observeTraps();
    expect(ripples()).toBe(0);
  });

  it("陷阱鐘面刻度直接讀 stasis.traps 畫，畫法全不透明", () => {
    const { g, a } = match(true, "STASIS");
    g.stasis.traps.set(a, { owner: a, x: 300, y: 600, r: 76, life: 3, max: 4.5, rot: 0.4 });
    let strokes = 0, alphaSet = [];
    const ctx = new Proxy({}, {
      get: (t, k) => (k === "stroke" ? () => strokes++ : () => {}),
      set: (t, k, v) => { if (k === "globalAlpha") alphaSet.push(v); return true; },
    });
    g.impactVfx._drawGeo(ctx);
    expect(strokes).toBeGreaterThanOrEqual(12 * 2);
    expect(alphaSet.every(v => v === 1)).toBe(true);
  });
});

describe("V4.4 視覺層：拆樓與地面", () => {
  it("撞牆貫穿：賽璐珞煙塵＋鋼筋電光；60ms 內同一點不重複翻煙", () => {
    const { g } = match(true, "OVERCHARGE");
    const v = g.impactVfx;
    v.onWallCrash(500, 500, 1, 0, 1600, 2, { phase: "exit", exitX: 540, exitY: 500 });
    const p0 = v.geo.puffs.length;
    expect(p0).toBeGreaterThan(0);
    expect(v.geo.puffs.every(p => p.tone === "smoke")).toBe(true);
    expect(v.geo.rebar.length).toBeGreaterThan(0);
    v.onWallCrash(500, 500, 1, 0, 1600, 2, { phase: "exit", exitX: 540, exitY: 500 });
    expect(v.geo.puffs.length).toBe(p0);
  });

  it("重砸地面留焦黑放射裂紋，同處連砸會合併；6 秒後淡掉；上限守住", () => {
    const { g } = match(true, "EARTH");
    const v = g.impactVfx;
    v.onGroundSmash(400, 900, 1600);
    v.onGroundSmash(420, 900, 1600);
    expect(v.geo.decals.length).toBe(1);
    expect(v.geo.decals[0].rays.length).toBeGreaterThan(6);
    for (let i = 0; i < 60; i++) v.onGroundSmash(100 + i * 80, 900, 1800);
    for (let i = 0; i < 80; i++) v.onWallCrash(i * 50, 500, 1, 0, 1800, 2, null);
    v.onBuildingCollapse({ x0: 0, x1: 900, y0: 200, y1: 900 });
    expect(v.geo.decals.length).toBeLessThanOrEqual(v.config.geoMaxDecals);
    expect(v.geo.puffs.length).toBeLessThanOrEqual(v.config.geoMaxPuffs);
    expect(v.geo.rebar.length).toBeLessThanOrEqual(v.config.geoMaxRebar);
    for (let t = 0; t < 6.2; t += 1 / 30) v.update(1 / 30);
    expect(v.geo.decals.length).toBe(0);
  });

  it("普攻（低級命中）不加任何幾何特效；滿級重擊打在地板附近才留裂紋", () => {
    const { g, b } = match(true, "OVERCHARGE");
    const v = g.impactVfx, floor = v._floor(b.x, b.y - 40);
    v.onHit(b.x, b.y - 40, 1, 0, 1, "#fff");
    v.onHit(b.x, b.y - 40, 1, 0, 2, "#fff");
    expect(v.geo.decals.length + v.geo.glyphs.length + v.geo.puffs.length).toBe(0);
    v.onHit(b.x, floor - 30, 1, 0, 4, "#fff");
    expect(v.geo.decals.length).toBe(1);
  });

  it("reset（新的一局）清空幾何層", () => {
    const { g, a, b } = match(true, "OVERCHARGE");
    grabAt(g, a, b);
    g.impactVfx.onGroundSmash(400, 900, 1600);
    g.impactVfx.reset();
    const G = g.impactVfx.geo;
    expect(G.glyphs.length + G.puffs.length + G.decals.length + G.links.length + G.rebar.length).toBe(0);
  });
});

describe("V4.4 終局遠景（renderer）", () => {
  it("城市剪影長相不變（亮窗沿用原亂數）；紅窗候選位另外記錄", () => {
    const src = read("src/renderer.js");
    expect(src).toContain("const RW = seeded(seed * 31 + 7)");
    expect(src).toMatch(/if \(R\(\) < 0\.055\) \{ x\.fillStyle = lightCol;[^\n]*\}\n\s*else if \(redWins\.length < 90 && RW\(\)/);
  });

  it("FINAL OVERDRIVE 時畫大片灰燼與紅窗閃爍，不出錯；平常不畫", () => {
    const { g, nop } = match(true, "OVERCHARGE");
    const r = g.renderer || new (vm.runInContext("Renderer", bootGame(true).ctx))(g);
    const v = g.cam.view();
    let calls = 0;
    const of = r.drawOverdriveFlakes.bind(r), ow = r.drawOverdriveWindows.bind(r);
    r.drawOverdriveFlakes = (...a) => { calls++; return of(...a); };
    r.drawOverdriveWindows = (...a) => { calls++; return ow(...a); };
    g.finalOverdriveT = 0;
    r.drawSky(nop, v, 1280, 720, 1 / 60);
    expect(calls).toBe(0);
    g.finalOverdriveT = 1;
    const y0 = r.flakes.map(f => f.y);
    for (let i = 0; i < 5; i++) expect(() => r.drawSky(nop, v, 1280, 720, 1 / 60)).not.toThrow();
    expect(calls).toBe(10);
    expect(r.flakes.some((f, i) => f.y !== y0[i])).toBe(true);
  });
});
