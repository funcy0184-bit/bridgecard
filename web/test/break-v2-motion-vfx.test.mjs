// 斷界之拳 V2｜GPT 流派動態特效（archetypeMotionVFX.js）接進渲染器
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "colossus", "stasis", "fighter", "ai", "renderer", "game"];

function boot({ motion = true, upgrades = false } = {}) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math, document });
  const files = [...BASE, ...(upgrades ? ["archetypeSkillUpgrades"] : []), ...(motion ? ["archetypeMotionVFX"] : [])];
  for (const f of files) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  g.startMatch({ mode: "practice", p1Archetype: "NITRO", p2Archetype: "EARTH" });
  ctx.window = ctx; // 開好局才掛 window（否則 game.js 會跑瀏覽器流程）；渲染器每幀才去讀 window.OverdriveMotionVFX
  return { g, ctx, R: g.renderer, MV: motion ? vm.runInContext("OverdriveMotionVFX", ctx) : null, nop };
}
// 記錄型 canvas：所有方法都能呼叫，數一下畫了幾次
function recCtx() {
  const calls = {};
  const c = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (t[k] = (...a) => { calls[k] = (calls[k] || 0) + 1; return k === "createLinearGradient" || k === "createRadialGradient" ? { addColorStop() {} } : k === "measureText" ? { width: 10 } : undefined; })),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { c, calls };
}
function spyBody(R) {
  let n = 0;
  const orig = R.drawFighterFull.bind(R);
  R.drawFighterFull = (...a) => { n++; return orig(...a); };
  return () => n;
}

describe("動態特效接進遊戲：載入與開關", () => {
  it("index.html 在核心與技能升級之前就載入 archetypeMotionVFX.js；GPT 原檔沒被改動", () => {
    const html = read("index.html");
    const at = html.indexOf('src="src/archetypeMotionVFX.js"');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(html.indexOf('src="src/game.js"'));
    expect(read("src/archetypeMotionVFX.js")).not.toMatch(/drawFighterWithMotion|Renderer/);
    expect(read("src/renderer.js")).toMatch(/this\.drawFighterWithMotion\(ctx, f, realDt\)/);
  });

  it("有模組：每個角色每幀本體只畫一次，特效前後層都有呼叫", () => {
    const { R, MV, g } = boot();
    let calls = 0;
    const orig = MV.renderArchetypeVFX;
    MV.renderArchetypeVFX = (...a) => { calls++; return orig(...a); };
    const bodies = spyBody(R);
    const { c, calls: cc } = recCtx();
    for (const f of g.fighters) R.drawFighterWithMotion(c, f, 1 / 60);
    expect(calls).toBe(2);
    expect(bodies()).toBe(2);
    expect(cc.save).toBeGreaterThan(0);
  });

  it("沒載入模組、或 enabled=false：走原本的 drawFighterFull，不碰特效", () => {
    const a = boot({ motion: false });
    const na = spyBody(a.R);
    for (const f of a.g.fighters) a.R.drawFighterWithMotion(recCtx().c, f, 1 / 60);
    expect(na()).toBe(2);

    const b = boot();
    b.MV.MOTION_VFX_CONFIG.enabled = false;
    let calls = 0;
    b.MV.renderArchetypeVFX = () => { calls++; };
    const nb = spyBody(b.R);
    for (const f of b.g.fighters) b.R.drawFighterWithMotion(recCtx().c, f, 1 / 60);
    expect(calls).toBe(0);
    expect(nb()).toBe(2);
  });

  it("特效模組丟錯：角色本體照樣畫出來，而且不會畫兩次", () => {
    const { R, MV, g } = boot();
    const f = g.fighters[0];
    MV.renderArchetypeVFX = () => { throw new Error("boom"); };
    const n1 = spyBody(R);
    expect(() => R.drawFighterWithMotion(recCtx().c, f, 1 / 60)).not.toThrow();
    expect(n1()).toBe(1);

    const b = boot();
    b.MV.renderArchetypeVFX = (ctx, p, s, dt, drawBody) => { drawBody(ctx, {}); throw new Error("after body"); };
    const n2 = spyBody(b.R);
    b.R.drawFighterWithMotion(recCtx().c, b.g.fighters[0], 1 / 60);
    expect(n2()).toBe(1);
  });

  it("整場渲染 3 秒（含技能升級模組）不出錯", () => {
    const { g, R } = boot({ upgrades: true });
    g.startMatch({ mode: "watch", p1Archetype: "ANCHOR", p2Archetype: "SUMMONER", aiDifficulty: "hard" });
    const { c } = recCtx();
    expect(() => { for (let i = 0; i < 180; i++) { g.tick(1 / 60); for (const f of g.fighters) R.drawFighterWithMotion(c, f, 1 / 60); } }).not.toThrow();
  });
});

describe("給特效的角色快照與招式狀態", () => {
  it("motionPlayer：同一角色每幀沿用同一物件，欄位對應正確", () => {
    const { R, g } = boot();
    const f = g.fighters[0];
    const p1 = R.motionPlayer(f);
    f.x += 50; f.onGround = false; f.comboStep = 2;
    const p2 = R.motionPlayer(f);
    expect(p2).toBe(p1);
    expect(p2.x).toBe(f.x);
    expect(p2.grounded).toBe(false);
    expect(p2.comboStep).toBe(3);
    expect(R.motionPlayer(g.fighters[1])).not.toBe(p1);
  });

  it("motionState：普攻依時間軸分 startup / active / recovery，上勾拳變招、衝刺、蓄力", () => {
    const { R, g } = boot();
    const f = g.fighters[0];
    expect(R.motionState(f).skillPhase).toBe("idle");
    const d = { id: "jab", st: 0.1, ac: 0.1, rc: 0.2 };
    f.state = "attack";
    f.move = { d, t: 0.05 };
    expect(R.motionState(f)).toMatchObject({ skillPhase: "startup", skillVariant: "jab" });
    expect(R.motionState(f).skillProgress).toBeCloseTo(0.5);
    f.move.t = 0.15;
    expect(R.motionState(f).skillPhase).toBe("active");
    f.move.t = 0.3;
    expect(R.motionState(f)).toMatchObject({ skillPhase: "recovery" });
    expect(R.motionState(f).skillProgress).toBeCloseTo(0.5);
    f.move = { d: { id: "j3", rise: true, st: 0.1, ac: 0.1, rc: 0.1 }, t: 0.15 };
    expect(R.motionState(f).skillVariant).toBe("uppercut");
    f.move = null; f.state = "dodge";
    expect(R.motionState(f).skillPhase).toBe("dash");
    f.state = "chargeAttack"; f.chargeU = 0.4;
    expect(R.motionState(f)).toMatchObject({ skillPhase: "startup", skillVariant: "charge" });
    expect(R.motionState(f).chargeRatio).toBeCloseTo(0.4);
  });
});
