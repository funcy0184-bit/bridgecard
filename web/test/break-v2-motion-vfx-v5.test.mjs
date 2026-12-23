// 斷界之拳 V2｜V5.0 純視覺作畫：archetypeMotionVFX.js 的新招、化學反應、覺醒與斷肢
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const SRC = read("src/archetypeMotionVFX.js");
const load = () => { const c = vm.createContext({ console }); vm.runInContext(SRC, c); return c.OverdriveMotionVFX; };

const SPEC = {
  ANCHOR: ["anchor_wall_slam", "anchor_pingpong_slam", "anchor_wall_grind"],
  WORMHOLE: ["wormhole_90deg_redirect", "wormhole_portal_punch", "wormhole_guillotine"],
  NITRO: ["nitro_blast_cancel", "nitro_ring_detonate", "nitro_wall_breach"],
  EARTH: ["earth_stone_step", "earth_orbit_clamp", "earth_rubble_gauntlet"],
  PRISM: ["prism_feint_warp", "prism_corridor_lock", "prism_shatter_snipe"],
  SUMMONER: ["summoner_alley_oop"], OVERCHARGE: ["overcharge_dash_cancel"], STASIS: ["stasis_cluster_detonate"],
};
const TAGS = ["IGNITE_CHAIN", "CROSS_PORTAL_OR_PRISM", "OBJECT_HIJACK", "SUPER_COLLISION"];
const LIMBS = ["rightArm", "leftArm", "rightLeg", "leftLeg"];

// 記錄每一筆座標與繪圖；座標出現 NaN 會讓那一筆默默消失，所以要抓出來
function canvas() {
  const log = [], st = { depth: 0, minDepth: 0, bad: 0 };
  const c = new Proxy({ globalAlpha: 1 }, {
    get(t, k) {
      if (k in t) return t[k];
      return (...a) => {
        if (k === "save") st.depth++;
        if (k === "restore") { st.depth--; st.minDepth = Math.min(st.minDepth, st.depth); }
        if (a.some(v => typeof v === "number" && !Number.isFinite(v))) st.bad++;
        log.push(k + ":" + a.map(v => (typeof v === "number" ? v.toFixed(2) : v)).join(","));
      };
    },
    set(t, k, v) { t[k] = v; if (/Style|lineWidth|Alpha/.test(k)) { log.push(`${k}=${v}`); if (typeof v === "number" && !(v >= 0)) st.bad++; } return true; },
  });
  return { c, log, st, draws: () => log.filter(l => /^(fill|stroke):/.test(l)).length };
}
const player = (o = {}) => ({ x: 500, y: 800, vx: 0, vy: 0, facing: 1, grounded: true, limbs: null, hitstopTimer: 0, comboStep: 1, ...o });
const state = (o = {}) => ({ archetype: "ANCHOR", skillPhase: "active", skillVariant: "none", skillProgress: 0, chargeRatio: 0.5, isOverdriveFlow: false, orbitCount: 0, accentIntensity: 1, synergyTag: "none", ...o });
const freeze = o => { Object.values(o).forEach(v => v && typeof v === "object" && freeze(v)); return Object.freeze(o); };

function play(VFX, p, v, { from = 0, to = 1, steps = 20, dt = 1 / 60, each } = {}) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const cv = canvas();
    VFX.renderArchetypeVFX(cv.c, p, { ...v, skillProgress: from + ((to - from) * i) / steps }, dt);
    out.push(cv); each?.(cv, i);
  }
  return out;
}

describe("模組介面", () => {
  it("window 與 ES Module 兩種用法拿到同一組函式；四個入口都在、檔尾有四行串接說明", async () => {
    const VFX = load();
    for (const k of ["renderLayerBack", "renderLayerFront", "computeArchetypePose", "reset", "renderArchetypeVFX"]) expect(typeof VFX[k]).toBe("function");
    const esm = await import("../public/break-v2/src/archetypeMotionVFX.mjs");
    expect(esm.renderLayerBack).toBe(globalThis.OverdriveMotionVFX.renderLayerBack);
    expect(esm.default).toBe(globalThis.OverdriveMotionVFX);
    const tail = SRC.trimEnd().split("\n").slice(-4);
    ["computeArchetypePose", "renderLayerBack", "renderLayerFront", "reset"].forEach((k, i) => { expect(tail[i]).toMatch(new RegExp(`^// ${i + 1}\\. `)); expect(tail[i]).toContain(k); });
    expect(SRC).not.toMatch(/TODO|以此類推/);
  });

  it("規格書 18 個招式、4 種反應全部都有；遊戲邏輯會送出的 V5 招式名稱對得上", () => {
    const VFX = load();
    expect([...VFX.V5_VARIANTS].sort()).toEqual(Object.values(SPEC).flat().sort());
    expect(Object.keys(VFX.MOTION_VFX_CONFIG.v5.synergy).sort()).toEqual([...TAGS].sort());
    const logic = read("src/archetypeSkillUpgrades.js") + read("src/archetypeAdvancedMoves.js");
    for (const n of VFX.V5_VARIANTS) expect(logic).toContain(`'${n}'`);
    for (const t of TAGS) expect(read("src/physicsSynergyEngine.js")).toContain(t);
  });

  it("後層＋前層分開叫，跟 renderArchetypeVFX 一次叫完畫出一模一樣的東西", () => {
    const A = load(), B = load(), a = canvas(), b = canvas();
    const v = state({ skillVariant: "anchor_wall_slam", skillProgress: 0.4 });
    A.renderArchetypeVFX(a.c, player(), v, 1 / 60);
    const p = player();
    B.renderLayerBack(b.c, p, v, 1 / 60); B.renderLayerFront(b.c, p, v);
    expect(b.log).toEqual(a.log);
  });
});

describe("純繪製：不寫回、不炸、不留殘值", () => {
  const cases = Object.entries(SPEC).flatMap(([a, list]) => list.map(n => [a, n]));
  it.each(cases)("%s %s：從頭到收招都有畫、沒有 NaN、save/restore 平衡、輸入物件唯讀也能跑", (arch, name) => {
    for (const facing of [1, -1]) for (const vx of [0, 1700]) {
      const VFX = load(), p = freeze(player({ facing, vx: vx * facing })), v = freeze(state({ archetype: arch, skillVariant: name }));
      const base = canvas(); load().renderArchetypeVFX(base.c, player({ facing, vx: vx * facing }), state({ archetype: arch, skillPhase: "idle" }), 1 / 60);
      const act = play(VFX, p, v), rec = play(VFX, p, { ...v, skillPhase: "recovery" });
      for (const f of [...act, ...rec]) { expect(f.st.bad).toBe(0); expect(f.st.depth).toBe(0); expect(f.st.minDepth).toBe(0); }
      expect(act[8].draws()).toBeGreaterThan(base.draws());
      expect(act[8].draws()).toBeLessThan(420);
    }
  });

  it("每招都有自己的畫面，沒有兩招長一樣", () => {
    const seen = new Map();
    for (const [a, n] of cases) {
      const sig = play(load(), player(), state({ archetype: a, skillVariant: n }))[8].log.join("|");
      expect(seen.get(sig)).toBeUndefined(); seen.set(sig, n);
    }
  });

  it("畫面拒絕圓點：V5 沒有用 arc、漸層或陰影糊邊", () => {
    expect(SRC).not.toMatch(/\.arc\(|Gradient\(|shadowBlur/);
  });

  it("v5.enabled = false 就不走 V5 招式畫法", () => {
    const VFX = load(); VFX.MOTION_VFX_CONFIG.v5.enabled = false;
    const f = play(VFX, player(), state({ archetype: "PRISM", skillVariant: "prism_shatter_snipe" }));
    expect(f.some(x => x.log.some(l => l.includes("3200")))).toBe(false);
    expect(f.every(x => x.st.bad === 0)).toBe(true);
  });
});

describe("節奏規格", () => {
  const ringWidths = f => f.log.filter(l => l.startsWith("ellipse")).map(l => +l.split(",")[3]);
  it("乒乓摔第 2、3 摔的衝擊環逐次變大變多", () => {
    const VFX = load(), p = player();
    const shot = n => { const f = play(VFX, p, state({ skillVariant: n }), { to: 0.95 })[14]; return Math.max(...ringWidths(f)); };
    const a = shot("anchor_wall_slam"), b = shot("anchor_pingpong_slam"), c = shot("anchor_pingpong_slam");
    expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b);
  });

  it("閉環爆：前 0.15 秒只收縮，之後才出火柱", () => {
    const height = f => -Math.min(...f.log.filter(l => /^(moveTo|lineTo)/.test(l)).map(l => +l.split(",")[1]));
    const f = play(load(), player(), state({ archetype: "NITRO", skillVariant: "nitro_ring_detonate" }), { steps: 24 }); // 0.4 秒
    expect(height(f[8])).toBeLessThan(200);
    expect(height(f[14])).toBeGreaterThan(350);
  });

  it("交叉切割的全畫面斬切線只出現一幀；同一招再放一次才會再出現", () => {
    const VFX = load(), p = player(), v = state({ archetype: "PRISM", skillVariant: "prism_shatter_snipe" });
    const flashes = fs => fs.filter(f => f.log.some(l => /^(moveTo|lineTo)/.test(l) && Math.abs(+l.split(":")[1].split(",")[0]) > 1200)).length;
    expect(flashes(play(VFX, p, v))).toBe(1);
    expect(flashes(play(VFX, p, v))).toBe(1);
  });

  it("鏡廊：第 3 彈才變成白熱粗光束，結束後收掉", () => {
    const VFX = load(), corridor = n => ({ a: { x: 520, y: 700 }, b: { x: 760, y: 700 }, n }), p = player();
    const v = state({ archetype: "PRISM", skillVariant: "prism_corridor_lock" });
    const wide = f => Math.max(...f.log.filter(l => l.startsWith("lineWidth")).map(l => +l.split("=")[1]));
    const at = (n, prog) => { p.vfxAnchors = n === null ? {} : { corridor: corridor(n) }; const c = canvas(); VFX.renderArchetypeVFX(c.c, p, { ...v, skillProgress: prog }, 1 / 60); return wide(c); };
    const early = Math.max(at(0, 0.1), at(1, 0.2), at(2, 0.3));
    expect(at(null, 0.35)).toBeGreaterThan(early + 10);
    for (let i = 0; i < 15; i++) at(null, 0.4 + i * 0.02);
    expect(at(null, 0.8)).toBeLessThanOrEqual(early);
  });

  it("SUPER_COLLISION 剛好 4 幀就收；頓幀期間也不會卡在畫面上", () => {
    for (const hitstopTimer of [0, 0.1]) {
      const VFX = load(), p = player({ hitstopTimer }), q = player({ hitstopTimer }), ref = load(), n = [];
      for (let i = 0; i < 10; i++) {
        const a = canvas(), b = canvas(), v = state({ archetype: "COLOSSUS", skillPhase: "idle" });
        VFX.renderArchetypeVFX(a.c, p, { ...v, synergyTag: i ? "SUPER_COLLISION" : "none" }, 1 / 60);
        ref.renderArchetypeVFX(b.c, q, v, 1 / 60);
        n.push(a.draws() - b.draws());
      }
      expect(n.filter(x => x > 0)).toHaveLength(4);
      expect(n.slice(5).every(x => x === 0)).toBe(true);
    }
  });

  it.each(TAGS)("%s：有疊層、會自己結束", tag => {
    const VFX = load(), p = player({ vx: 900 }), v = state({ archetype: "NITRO", skillPhase: "idle" });
    const ref = load(), q = player({ vx: 900 });
    const extra = [];
    for (let i = 0; i < 40; i++) {
      const a = canvas(), b = canvas();
      VFX.renderArchetypeVFX(a.c, p, { ...v, synergyTag: tag }, 1 / 60); ref.renderArchetypeVFX(b.c, q, v, 1 / 60);
      expect(a.st.bad).toBe(0); extra.push(a.draws() - b.draws());
    }
    expect(Math.max(...extra)).toBeGreaterThan(0);
    expect(extra.at(-1)).toBe(0);
  });
});

describe("普攻、斷肢、假身、覺醒", () => {
  it("普攻零速度線：jab 不會比待機多畫任何弧光或線條", () => {
    for (const arch of Object.keys(load().MOTION_VFX_CONFIG.styles)) for (const phase of ["startup", "active", "recovery"]) {
      const a = canvas(), b = canvas();
      load().renderArchetypeVFX(a.c, player(), state({ archetype: arch, skillPhase: phase, skillVariant: "jab2", skillProgress: 0.2, chargeRatio: 0 }), 1 / 60);
      load().renderArchetypeVFX(b.c, player(), state({ archetype: arch, skillPhase: "idle", chargeRatio: 0 }), 1 / 60);
      // 鎖魂垂在手上的鏈子長度跟著手的高度變（鏈節是橢圓），所以只數多邊形：弧光、星芒、速度線都是多邊形
      const polygons = f => f.log.filter(l => l.startsWith("moveTo")).length;
      expect(polygons(a), `${arch} ${phase}`).toBeLessThanOrEqual(polygons(b));
    }
  });

  it("斷肢 16 種組合 × 全部招式 × 覺醒：缺的關節不回來、不出錯", () => {
    const joints = { rightArm: ["shN", "en", "hn"], leftArm: ["shF", "ef", "hf"], rightLeg: ["kn", "fn"], leftLeg: ["kf", "ff"] };
    for (let mask = 0; mask < 16; mask++) {
      const limbs = Object.fromEntries(LIMBS.map((k, i) => [k, mask & (1 << i) ? (i % 2 ? 0 : false) : true]));
      for (const [arch, list] of Object.entries(SPEC)) for (const name of list) {
        const VFX = load(), p = player({ limbs, vx: 700 }), v = state({ archetype: arch, skillVariant: name, isOverdriveFlow: true, synergyTag: TAGS[mask % 4] });
        for (const f of play(VFX, p, v, { steps: 6 })) expect(f.st.bad).toBe(0);
        const J = VFX.computeArchetypePose(p, { ...v, skillProgress: 0.4 }).J;
        for (const k of LIMBS) for (const j of joints[k]) expect(!!J[j]).toBe(limbs[k] === true);
      }
    }
  });

  it("斷肢的殘影與結晶假人比四肢完整時少畫", () => {
    for (const [arch, name] of [["PRISM", "prism_feint_warp"], ["OVERCHARGE", "overcharge_dash_cancel"]]) {
      const n = limbs => play(load(), player({ limbs, vx: 500 }), state({ archetype: arch, skillVariant: name }), { steps: 6 })[4].draws();
      expect(n({ rightArm: false, leftLeg: false })).toBeLessThan(n(null));
    }
  });

  it("假身：留在原地、招式結束後還在；被打破會碎，碎完清掉", () => {
    const VFX = load(), p = player(), idle = state({ archetype: "PRISM", skillPhase: "idle" });
    const draw = v => { const c = canvas(); VFX.renderArchetypeVFX(c.c, p, v, 1 / 60); return c.draws(); };
    p.vfxAnchors = { decoys: [] };
    const base = draw(idle);
    p.vfxAnchors = { decoys: [{ x: 500, y: 800 }] }; p.x = 300;
    draw(state({ archetype: "PRISM", skillVariant: "prism_feint_warp" }));
    for (let i = 0; i < 30; i++) draw(idle);
    expect(draw(idle)).toBeGreaterThan(base + 15);
    p.vfxAnchors = { decoys: [] };
    expect(draw(idle)).toBeGreaterThan(base + 15);          // 碎片
    for (let i = 0; i < 30; i++) draw(idle);
    expect(draw(idle)).toBe(base);
    p.vfxAnchors = undefined;
    draw(state({ archetype: "PRISM", skillVariant: "prism_feint_warp" }));
    VFX.reset(p);
    expect(draw(idle)).toBe(base);                          // reset 立刻清掉
  });

  it("覺醒：10 流派都有氣焰與眼睛拖尾，形狀各自不同", () => {
    const shapes = new Set();
    for (const arch of Object.keys(load().MOTION_VFX_CONFIG.styles)) {
      const a = canvas(), b = canvas(), v = state({ archetype: arch, skillPhase: "idle" });
      const pa = player(), A = load();
      A.renderLayerBack(a.c, pa, { ...v, isOverdriveFlow: true }, 1 / 60);
      load().renderLayerBack(b.c, player(), v, 1 / 60);
      expect(a.draws()).toBeGreaterThan(b.draws());
      const front = canvas(), off = canvas();
      A.renderLayerFront(front.c, pa, { ...v, isOverdriveFlow: true }); A.renderLayerFront(off.c, pa, v);
      expect(front.draws() - off.draws()).toBeGreaterThanOrEqual(4);
      expect(front.draws() - off.draws()).toBeLessThanOrEqual(8); // 前層只有眼睛，不蓋身體
      shapes.add(a.log.slice(0, 400).map(l => l.replace(/#\w+/g, "")).join("|"));
    }
    expect(shapes.size).toBe(10);
  });
});

describe("接進遊戲：落點對上真正的門、對手與鏡子", () => {
  function boot(p1, seed = 7) {
    const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : k === Symbol.toPrimitive ? () => 0 : nop), apply: () => nop, set: () => true });
    const el = () => ({ hidden: true, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, appendChild() {}, getContext: () => nop, focus() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
    let s = seed; const M = Object.create(Math); M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: M, document: { querySelector: q => (q === "#game" ? el() : null), querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), addEventListener() {}, body: el() }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, location: { search: "", hash: "", href: "http://x/" }, fetch: () => new Promise(() => {}), addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, navigator: { userAgent: "node" }, innerWidth: 1280, innerHeight: 720 });
    ctx.window = ctx;
    for (const m of read("index.html").matchAll(/src="src\/([A-Za-z0-9]+)\.js"/g)) if (m[1] !== "selectScreen") vm.runInContext(read(`src/${m[1]}.js`), ctx);
    const g = new (vm.runInContext("Game", ctx))(JSON.parse(read("config/tuning.json")));
    g.startMatch({ mode: "watch", aiDifficulty: "hard", p1Archetype: p1, p2Archetype: "COLOSSUS" });
    g.tick(1 / 60);
    return { g, ctx, MV: ctx.OverdriveMotionVFX };
  }

  it("傳送門與打擊大字走像素畫法；讀不到像素時照樣畫出來，不改門與文字的資料", () => {
    const { g, ctx, MV } = boot("WORMHOLE"), [a] = g.fighters, sizes = [];
    g.wormhole.portals.push(Object.freeze({ owner: a, slot: "blue", x: 100, y: 200, r: 44, life: 5, pulse: 1 }), Object.freeze({ owner: a, slot: "orange", x: 300, y: 200, r: 44, life: 0.5, pulse: 2 }));
    g.fx.texts.length = 0; g.fx.texts.push(freeze({ str: "轟!!", col: "#38bdf8", size: 40, x: 0, y: 0, rot: 0, life: 1, max: 1 }));
    const original = MV.pixelate; MV.pixelate = (c, draw, size) => { sizes.push(size); return original(c, draw, size); };
    const gate = canvas(), text = canvas();
    g.wormhole.draw(gate.c); g.renderer.drawFXWorld(text.c);
    expect(sizes).toEqual([undefined, undefined, 1.6]);
    expect(gate.draws()).toBeGreaterThan(10); expect(gate.st.bad).toBe(0); expect(gate.st.depth).toBe(0);
    expect(text.log.some(l => l.startsWith("fillText:轟!!"))).toBe(true); expect(text.st.depth).toBe(0);
  });

  it("裂隙：落點包含自己的兩扇門與最近的對手", () => {
    const { g } = boot("WORMHOLE"), [a, b] = g.fighters;
    g.wormhole.portals.push({ owner: a, x: 100, y: 200, exitDir: -1 }, { owner: b, x: 1, y: 1 }, { owner: a, x: 300, y: 400, exitDir: 1 });
    const q = g.renderer.motionPlayer(a).vfxAnchors;
    expect(q.portals.map(o => [o.x, o.y, o.dir])).toEqual([[100, 200, -1], [300, 400, 1]]);
    expect([q.target.x, q.target.y]).toEqual([b.x, b.y - 44]);
  });

  it("連擊數字與 KO 橫幅走像素畫法；小字留在主畫布保持清楚，淡出都設在外層", () => {
    const { g, MV } = boot("NITRO"), [f, o] = g.fighters, calls = [];
    const original = MV.pixelate;
    MV.pixelate = (c, draw, size) => { const inner = canvas(); calls.push({ size, alpha: c.globalAlpha, inner }); draw(inner.c); return true; };
    Object.assign(f.comboState, { count: 12, active: false, settleT: 0.2, popT: 0, dmg: 99, maxSpeed: 0, lastTag: "BREAK", hasFinisher: true }); o.comboState.count = 0;
    const hud = canvas(); g.renderer.drawComboHUD(hud.c, 1280, 720, 1);
    expect(calls).toHaveLength(1);
    const words = c => c.log.filter(l => l.startsWith("fillText")).map(l => l.slice(9).split(",")[0]);
    expect(new Set(words(calls[0].inner))).toEqual(new Set(["12", "HITS"]));
    expect(words(hud)).toEqual(["BREAK!", "99 DMG"]);
    expect(calls[0].alpha).toBeLessThan(1);

    calls.length = 0; g.fx.banner = { big: "K.O.", sub: "擊倒", col: "#ff4d2e", t: 0.125, max: 2 };
    const ban = canvas(); g.renderer.drawBanner(ban.c, 1280, 720);
    expect(calls).toHaveLength(2);
    expect(words(calls[1].inner)).toContain("K.O."); expect(words(ban)).toEqual(["擊倒"]);
    expect(calls[1].alpha).toBeCloseTo(0.5); expect(calls[0].alpha).toBeLessThan(calls[1].alpha);
    for (const c of [hud, ban, ...calls.map(x => x.inner)]) { expect(c.st.bad).toBe(0); expect(c.st.depth).toBe(0); expect(c.log.some(l => l.startsWith("globalAlpha") && calls.some(x => x.inner === c))).toBe(false); }

    MV.pixelate = original; const plain = canvas(); g.renderer.drawBanner(plain.c, 1280, 720); // 讀不到像素：平滑版照畫
    expect(words(plain)).toEqual(["K.O.", "K.O.", "擊倒"]);
  });

  it("畫不畫特效，戰鬥結果完全一樣（同一組亂數跑 10 秒）", () => {
    const run = draw => {
      const { g } = boot("NITRO");
      for (let i = 0; i < 600; i++) {
        g.tick(1 / 60);
        if (draw) for (const f of g.fighters) { const p = g.renderer.motionPlayer(f); draw.renderArchetypeVFX(canvas().c, p, g.renderer.motionState(f), 1 / 60); }
      }
      return g.fighters.map(f => [f.x, f.y, f.vx, f.vy, f.hp, f.chakra, f.state]);
    };
    expect(run(load())).toEqual(run(null));
  }, 30000);

  it("簡易版假身／光束只在動態特效關掉時才畫，不會疊兩層", () => {
    const { g, MV } = boot("PRISM"), [a] = g.fighters;
    g.v5Moves.decoys.push({ owner: a, x: 10, y: 10, t: 1, max: 1, col: "#fff", facing: 1 });
    const n = () => { const c = canvas(); g.v5Moves.draw(c.c); return c.log.filter(l => l.startsWith("fillRect")).length; };
    expect(n()).toBe(0);
    MV.MOTION_VFX_CONFIG.enabled = false;
    expect(n()).toBe(1);
  });
});

describe("像素成品：低解析、硬邊、頂光高光，角色本體不動", () => {
  // 假畫布：讀回一塊「上下深色、中間三排橘色、外圍半透明」的像素，看成品怎麼處理
  function pixelWorld() {
    const reads = [], made = [];
    const surface = () => {
      const log = [], canvas = { width: 300, height: 150 };
      let m = { a: 1, b: 0, c: 0, d: 1, e: 640, f: 600 }; const stack = [];
      const c = new Proxy({ canvas, globalAlpha: 1, log, used: null }, {
        get(t, k) {
          if (k in t) return t[k];
          if (k === "getTransform") return () => ({ ...m });
          if (k === "setTransform") return (a, b, c2, d, e, f) => { m = { a, b, c: c2, d, e, f }; log.push([k]); };
          if (k === "getImageData") return (x, y, w, h) => {
            const data = new Uint8ClampedArray(w * h * 4);
            const put = (px, py, rgba) => data.set(rgba, (py * w + px) * 4);
            put(2, 1, [18, 10, 48, 255]); for (const y2 of [2, 3, 4]) put(2, y2, [249, 115, 22, 230]);
            put(5, 1, [249, 115, 22, 40]); put(7, 1, [249, 115, 22, 120]);
            reads.push({ x, y, w, h, data }); return { data };
          };
          return (...a) => { if (k === "save") stack.push(m); if (k === "restore") m = stack.pop(); log.push([k, ...a]); };
        },
        set(t, k, v) { t[k] = v; log.push([k, v]); return true; },
      });
      canvas.getContext = () => c; return c;
    };
    const ctx = vm.createContext({ console, document: { createElement: () => { const c = surface(); made.push(c); return c.canvas; } } });
    vm.runInContext(SRC, ctx);
    const main = surface(); main.canvas.width = 1280; main.canvas.height = 720;
    return { VFX: ctx.OverdriveMotionVFX, main, reads, made };
  }
  const v = state({ archetype: "NITRO", skillVariant: "nitro_blast_cancel", skillProgress: 0.4 });

  it("主畫布只收到放大後的像素塊，沒有向量筆畫；最後一次放大不做平滑", () => {
    const { VFX, main, reads } = pixelWorld();
    VFX.renderLayerBack(main, player({ x: 0, y: 0 }), v, 1 / 60);
    const names = main.log.map(l => l[0]);
    expect(names).not.toContain("lineTo");
    expect(names.filter(n => n === "drawImage")).toHaveLength(2); // 光暈＋像素
    expect(main.log.filter(l => l[0] === "imageSmoothingEnabled").at(-1)[1]).toBe(false);
    expect(names.filter(n => n === "save").length).toBe(names.filter(n => n === "restore").length);
    expect(reads[0].w * reads[0].h).toBeLessThan((1280 / 3) * (720 / 3) * 0.6); // 只讀特效佔到的範圍
  });

  it("透明度只剩三階；上緣變亮、下緣變暗", () => {
    const { VFX, main, reads } = pixelWorld();
    VFX.renderLayerBack(main, player({ x: 0, y: 0 }), v, 1 / 60);
    const { data, w } = reads[0], at = (x, y) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
    const sum = p => p[0] + p[1] + p[2];
    expect(at(5, 1)[3]).toBe(0); expect(at(7, 1)[3]).toBe(150); expect(at(2, 3)[3]).toBe(255);
    expect(sum(at(2, 2))).toBeGreaterThan(sum(at(2, 3)) + 100);
    expect(sum(at(2, 4))).toBeLessThan(sum(at(2, 3)));
  });

  it("pixel.enabled = false，或畫布讀不到像素時，自動退回乾淨向量線條", () => {
    const { VFX, main } = pixelWorld(); VFX.MOTION_VFX_CONFIG.pixel.enabled = false;
    VFX.renderLayerBack(main, player(), v, 1 / 60);
    expect(main.log.map(l => l[0])).toContain("lineTo");
    const c = canvas(); load().renderLayerBack(c.c, player(), v, 1 / 60);
    expect(c.draws()).toBeGreaterThan(0);
  });

  it("pixelate 給別的模組用：圖畫在低解析畫布，淡出由外層透明度決定；大字用更細的顆粒", () => {
    const { VFX, main, reads } = pixelWorld();
    main.measureText = () => ({ width: 10 }); main.globalAlpha = 0.3;
    let on = null, alpha = null;
    const box = c => { on = c; alpha = c.globalAlpha; c.moveTo(-60, -60); c.lineTo(60, 60); c.fill(); };
    expect(VFX.pixelate(main, box)).toBe(true);
    expect(on).not.toBe(main); expect(alpha).toBe(1);
    expect(main.log.filter(l => l[0] === "globalAlpha").at(-1)[1]).toBe(0.3);
    expect(VFX.pixelate(main, box, 1.6)).toBe(true);
    expect(reads[1].w).toBeGreaterThan(reads[0].w);
    VFX.MOTION_VFX_CONFIG.pixel.enabled = false; on = null;
    expect(VFX.pixelate(main, box)).toBe(false); expect(on).toBe(null);
  });

  it("角色本體由 drawBody 直接畫在主畫布，不會被像素化", () => {
    const { VFX, main } = pixelWorld(); let got = null;
    VFX.renderArchetypeVFX(main, player(), v, 1 / 60, c => { got = c; });
    expect(got).toBe(main);
  });
});
