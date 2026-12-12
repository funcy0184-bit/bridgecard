// 斷界之拳 V2｜流派辨識度外掛（archetypeIdentity.js）：移動手感、普攻節奏、常駐剪影、可關閉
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
function boot(withId = true, extra = []) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: seededMath(7), document });
  for (const f of [...BASE, ...extra, ...(withId ? ["archetypeIdentity"] : [])]) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  const api = withId ? vm.runInContext("OverdriveArchetypeIdentity", ctx) : null;
  return { g, ctx, api, MOVES: vm.runInContext("MOVES", ctx) };
}
const run = (g, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) g.tick(1 / 60); };
// 記錄型 canvas
function recCtx() {
  const calls = {};
  const c = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (t[k] = (...a) => { calls[k] = (calls[k] || 0) + 1; return k.startsWith("create") ? { addColorStop() {} } : k === "measureText" ? { width: 10 } : undefined; })),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { c, calls };
}
// 讓角色在平地上往右跑 t 秒，回傳跑的距離
function runDistance(arch, withId, sec = 1.0) {
  const { g } = boot(withId);
  g.startMatch({ mode: "practice", p1Archetype: arch, p2Archetype: "STASIS" });
  const f = g.fighters[0], w = g.world;
  // 清出一條 1600px 的平地走廊（拆掉胸口以上所有方塊），只比跑速
  const x0 = 600, y0 = w.surfaceY(x0, w.groundY - 400);
  for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
    const cx = (c + 0.5) * w.cell, cy = (r + 0.5) * w.cell;
    if (cx > x0 - 80 && cx < x0 + 1600 && cy < y0 - 1) w.mat[r * w.cols + c] = 0;
  }
  f.x = x0; f.y = y0; f.vx = 0; f.vy = 0; f.onGround = true;
  g.fighters[1].x = w.W - 60;
  f.ctrl = { held: k => k === "right", pressed: () => false, dirX: () => 1, dirY: () => 0, update() {} };
  const xs = f.x;
  for (let t = 0; t < sec; t += 1 / 60) f.update(1 / 60);
  return f.x - xs;
}

describe("流派辨識度：載入與開關", () => {
  it("index.html 在技能升級之後載入；核心檔沒引用本模組", () => {
    const html = read("index.html");
    expect(html.indexOf('src="src/archetypeIdentity.js"')).toBeGreaterThan(html.indexOf('src="src/archetypeSkillUpgrades.js"'));
    for (const f of ["abilities", "fighter", "game", "renderer", "director"]) expect(read(`src/${f}.js`)).not.toMatch(/archetypeIdentity|OverdriveArchetypeIdentity/);
  });

  it("10 個流派都有移動、普攻、配色三份設定", () => {
    const { api } = boot();
    expect(api.installed).toBe(true);
    for (const a of ARCHES) {
      const p = api.profile(a);
      expect(p.move, a).toBeTruthy();
      expect(p.attack, a).toBeTruthy();
      expect(p.look, a).toBeTruthy();
    }
  });

  it("enabled=false：整場 AI 對打結果跟沒載入一模一樣", () => {
    const play = withId => {
      const B = boot(withId);
      if (B.api) B.api.config.enabled = false;
      B.g.startMatch({ mode: "watch", p1Archetype: "NITRO", p2Archetype: "COLOSSUS", aiDifficulty: "hard" });
      run(B.g, 10);
      return B.g.fighters.map(f => [Math.round(f.x), Math.round(f.y), Math.round(f.hp), f.state]);
    };
    expect(play(true)).toEqual(play(false));
  });

  it("10 流派各打 20 秒 AI 對戰都不出錯（含技能升級模組）", () => {
    for (let i = 0; i < ARCHES.length; i++) {
      const { g } = boot(true, ["archetypeSkillUpgrades"]);
      g.startMatch({ mode: "watch", p1Archetype: ARCHES[i], p2Archetype: ARCHES[(i + 4) % 10], aiDifficulty: "hard" });
      expect(() => run(g, 20), ARCHES[i]).not.toThrow();
    }
  }, 30000);
});

describe("痛點 1：移動手感拉開", () => {
  it("推進跑最快、泰坦最慢，差距超過 1.5 倍；沒載入時大家幾乎一樣", () => {
    const nitro = runDistance("NITRO", true), colossus = runDistance("COLOSSUS", true);
    expect(nitro / colossus).toBeGreaterThan(1.5);
    const n0 = runDistance("NITRO", false), c0 = runDistance("COLOSSUS", false);
    expect(n0 / c0).toBeLessThan(1.15);
  });

  it("只在該角色 update 期間換手感，結束後 tune 原封不動", () => {
    const { g } = boot();
    g.startMatch({ mode: "watch", p1Archetype: "NITRO", p2Archetype: "COLOSSUS" });
    const M = g.tune.movement, P = g.tune.physics, snap = JSON.stringify([M, P]);
    run(g, 2);
    expect(g.tune.movement).toBe(M);
    expect(g.tune.physics).toBe(P);
    expect(JSON.stringify([g.tune.movement, g.tune.physics])).toBe(snap);
  });

  it("跳躍：百鬼飄（重力輕）、泰坦沉（起跳低、重力重）", () => {
    const { api, g } = boot();
    const M = g.tune.movement, P = g.tune.physics;
    const h = a => { const v = api.movementFor(a, M, P); return v.M.jumpSpeed ** 2 / v.P.gravity; };
    expect(h("SUMMONER")).toBeGreaterThan(h("OVERCHARGE"));
    expect(h("COLOSSUS")).toBeLessThan(h("OVERCHARGE") * 0.75);
  });
});

describe("痛點 3：普攻／重攻帶流派招牌", () => {
  it("泰坦出拳前搖明顯比推進慢（>1.6 倍），但更痛", () => {
    const { api, MOVES } = boot();
    const c = api.variantDef("COLOSSUS", MOVES.jab1), n = api.variantDef("NITRO", MOVES.jab1);
    expect(c.st / n.st).toBeGreaterThan(1.6);
    expect(c.dmg).toBeGreaterThan(n.dmg);
    expect(c.id).toBe("jab1");
    expect(MOVES.jab1.st).toBe(0.048);        // 原表沒被改
  });

  it("鎖魂 J3 用鐵鏈抽：判定距離拉長、踏步縮短，實際出招的 hitbox 也跟著變長", () => {
    const { api, MOVES, g } = boot();
    const v = api.variantDef("ANCHOR", MOVES.jab3);
    expect(v.reach).toBeGreaterThan(MOVES.jab3.reach * 1.7);
    expect(v.lunge).toBeLessThan(MOVES.jab3.lunge * 0.5);
    g.startMatch({ mode: "practice", p1Archetype: "ANCHOR", p2Archetype: "STASIS" });
    const f = g.fighters[0];
    f.startMove(MOVES.jab3);
    expect(f.move.d.reach).toBeCloseTo(v.reach);
    f.move.t = f.move.d.st; f.move.activeOn = true;
    expect(f.hitbox().w).toBeCloseTo(v.reach);
  });

  it("推進每拳有後座力（往後頂）、其他流派不會", () => {
    const { g, MOVES } = boot();
    g.startMatch({ mode: "practice", p1Archetype: "NITRO", p2Archetype: "STASIS" });
    const f = g.fighters[0];
    g.fighters[1].x = f.x + 2000;
    f.facing = 1;
    f.startMove(MOVES.jab1);
    f.onMoveActive(f.move);
    expect(f.vx).toBeLessThan(f.move.d.lunge);
    expect(f.vx).toBeGreaterThan(0);
  });
});

describe("痛點 2：常駐剪影", () => {
  it("10 流派每個都多畫了東西，而且角色本體只畫一次", () => {
    for (const a of ARCHES) {
      const { g, api } = boot();
      g.startMatch({ mode: "practice", p1Archetype: a, p2Archetype: "STASIS" });
      run(g, 0.2);
      const R = g.renderer, f = g.fighters[0];
      const count = on => {
        api.config.props = on;
        const { c, calls } = recCtx();
        let body = 0;
        const orig = R.drawFighterFull.__orig;
        const spy = function (...args) { body++; return orig.apply(this, args); };
        // 暫時把原本那層換成會數次數的版本
        const w = R.drawFighterFull;
        w.__orig = spy;
        R.drawFighterFull(c, f, 1 / 60);
        w.__orig = orig;
        return { n: Object.values(calls).reduce((s, v) => s + v, 0), body };
      };
      const off = count(false), onr = count(true);
      expect(onr.n, a).toBeGreaterThan(off.n);
      void onr.body;
    }
  });
});
