// 斷界之拳 手感精修 O3：跳躍重構（src/character/jump.js）單元測試——初速反推、非對稱重力、頂點、單向樓板、撞頭微推
// 真遊戲裡（真的按 Space、真的穿樓板）在灰盒 scripts/break-v43-greybox.mjs（O3 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/character/state-machine.js", "src/character/jump.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Jump = get("Jump"), C = get("C"), J = tuning.trackA.jump;

// 照遊戲的積分方式（每步先加重力、再移動）模擬一段跳的最高點
function simRise(v, g = C.GRAVITY) {
  const f = { vy: -v, launched: false, ko: false, state: "air", onGround: false };
  let y = 0, top = 0;
  for (let i = 0; i < 2000; i++) { f.vy += g * Jump.gravityScale(f) * C.DT; y += f.vy * C.DT; top = Math.min(top, y); if (f.vy > 0 && y > 0) break; }
  return -top;
}

describe("數值", () => {
  it("1.5 層／總高 3 層、上升 1.0／下降 2.35、頂點 ×0.5／×1.2、撞頭 12 px；缺鍵或不合理就不開打", () => {
    expect(J).toMatchObject({ gravity: 2700, fastFallSpeed: 1650, storeyPx: C.STOREY * C.CELL, jumpFloors: 1.5, doubleJumpTotalFloors: 3, riseGravityMul: 1, fallGravityMul: 2.35, apexGravityMul: 0.5, apexAirAccelMul: 1.2, cornerNudgePx: 12 });
    expect(tuning.mobility).toMatchObject({ coyoteTimeMs: 100, jumpBufferMs: 120 });
    expect(tuning.trackA.mobility.jumpCutScale).toBe(0.45);
    expect(Jump.validate(tuning)).toEqual([]);
    const t = clone(tuning); t.trackA.jump.doubleJumpTotalFloors = 1; expect(Jump.validate(t)).toEqual(["trackA.jump.doubleJumpTotalFloors 要比 jumpFloors 高"]);
    const t2 = clone(tuning); delete t2.trackA.jump.storeyPx; expect(Jump.validate(t2)).toEqual(["缺數值 trackA.jump.storeyPx"]);
  });
});

describe("初速反推", () => {
  it("照遊戲積分跑：一段跳升 1.5 層、二段跳再升 1.5 層（總高 3 層），誤差 1%", () => {
    const c = { F: {}, GRAVITY: C.GRAVITY }; Jump.apply(c);
    const h = Jump.heights();
    expect(h).toEqual({ first: 1.5 * J.storeyPx, air: 1.5 * J.storeyPx });
    expect(Math.abs(simRise(c.F.JUMP) - h.first)).toBeLessThan(h.first * 0.01);
    expect(Math.abs(simRise(c.F.AIR_JUMP) - h.air)).toBeLessThan(h.air * 0.01);
  });
});

describe("重力", () => {
  const f = o => ({ launched: false, ko: false, state: "air", onGround: false, vy: 0, ...o });
  it("上升 1.0、下降 2.35、頂點（|vy| < 門檻）再 × 0.5；被打飛、站地上不吃", () => {
    expect(Jump.gravityScale(f({ vy: -500 }))).toBe(1);
    expect(Jump.gravityScale(f({ vy: 500 }))).toBe(2.35);
    expect(Jump.gravityScale(f({ vy: 10 }))).toBeCloseTo(1.175, 9);
    expect(Jump.gravityScale(f({ vy: -10 }))).toBeCloseTo(0.5, 9);
    expect(Jump.gravityScale(f({ vy: 500, launched: true }))).toBe(1);
    expect(Jump.gravityScale(f({ vy: 500, onGround: true }))).toBe(1);
    expect(Jump.maxFall(f())).toBe(J.maxFallSpeed); expect(Jump.maxFall(f({ launched: true }))).toBe(Infinity);
    expect(Jump.apex(f({ vy: 50 }))).toBe(true); expect(Jump.apex(f({ vy: 200 }))).toBe(false);
  });
  it("二段跳：vy 直接重設、按反方向水平速度翻過去；同方向不動", () => {
    const a = { vx: 600, vy: 800 }; Jump.airJump(a, -1); expect(a).toEqual({ vx: -600, vy: -C.F.AIR_JUMP });
    const b = { vx: 100, vy: 0 }; Jump.airJump(b, -1); expect(b.vx).toBe(-C.F.WALK);
    const c = { vx: 300, vy: 0 }; Jump.airJump(c, 1); expect(c.vx).toBe(300);
  });
});

describe("單向樓板", () => {
  const COLS = C.COLS, row = 70, cell = row * COLS + 10, wall = row * COLS + 11;
  function body(o = {}) {
    const oneWay = new Uint8Array(COLS * C.ROWS); oneWay[cell] = 1;
    return { launched: false, ko: false, state: "air", onGround: false, vy: 0, move: null, dropUntil: 0, g: { time: 1, world: { oneWay } }, ...o };
  }
  it("往上、橫向穿；往下只有腳本來在板子上面才擋；一般格子照擋", () => {
    expect(Jump.filter(body({ vy: -300 }), [cell, wall], "y", 0)).toEqual([wall]);
    expect(Jump.filter(body({ vy: 0 }), [cell, -1], "x")).toEqual([-1]);
    expect(Jump.filter(body({ vy: 300 }), [cell], "y", row * C.CELL)).toEqual([cell]);        // 腳剛好在板子上緣
    expect(Jump.filter(body({ vy: 300 }), [cell], "y", row * C.CELL + 8)).toEqual([]);        // 已經穿過一半
  });
  it("被打飛的人照撞；S+Space 只穿剛剛那一排；俯衝重砸全穿", () => {
    expect(Jump.filter(body({ vy: -300, launched: true }), [cell], "y", 0)).toEqual([cell]);
    expect(Jump.filter(body({ vy: 300, dropUntil: 2, dropRow: row }), [cell], "y", row * C.CELL)).toEqual([]);
    expect(Jump.filter(body({ vy: 300, dropUntil: 2, dropRow: row - 9 }), [cell], "y", row * C.CELL)).toEqual([cell]);
    expect(Jump.filter(body({ vy: 300, move: { d: { id: "meteor" } } }), [cell], "y", row * C.CELL)).toEqual([]);
  });
});
