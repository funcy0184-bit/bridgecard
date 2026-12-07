// 斷界之拳：彈射 Ricochet（src/combat/ricochet.js）單元測試——物理參數表（px × 0.88）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const ctx = vm.createContext({ console: { error() {}, log() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/combat/weight.js", "src/combat/ricochet.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const R = get("Ricochet"), C = get("C"), M = get("M"), P = tuning.trackA.ricochet;
const fighter = (o = {}) => { const hs = []; return { vx: 0, vy: 0, bounces: 0, spinV: 1, idx: 1, state: "launched", hs, g: { time: 5, hitstop: (s, tier) => hs.push({ f: s * 60, tier }) }, ...o }; };

describe("換算：參數表 px 值 × 0.88（角色 88 px）", () => {
  it("反彈上下限、上挑、速度上限、受身門檻、撞牆頓幀速度帶", () => {
    const s = P.pxScale;
    expect(s).toBe(0.88);
    for (const [k, raw] of [["maxBounceSpeed", 900], ["minBounceSpeed", 380], ["wallLiftVy", -260], ["maxGlobalSpeed", 3000], ["techUnlockSpeed", 650], ["wallImpactSpeedMin", 500], ["wallImpactSpeedMax", 1850]])
      expect(Math.abs(P[k] - raw * s)).toBeLessThan(1);
  });
  it("係數照參數表原值", () => {
    expect([P.restitutionConcrete, P.restitutionSteel, P.restitutionGround, P.decayPerBounce]).toEqual([0.65, 0.78, 0.72, 0.78]);
  });
  it("擊飛空氣阻力每幀 0.008 → 每秒衰減率", () => {
    R.apply(C);
    expect(Math.pow(Math.exp(-C.LAUNCH_DRAG / 60), 1)).toBeCloseTo(0.992, 9);
  });
});

describe("撞牆", () => {
  it("水泥：速度 × 0.65，往反方向彈、補向上初速、彈射次數 +1、旋轉反向", () => {
    const f = fighter({ vx: 800, vy: 100, spinV: 5 });
    expect(R.wall(f, 800, 1, M.CONCRETE)).toBe(true);
    expect(f.vx).toBeCloseTo(-800 * 0.65, 9);
    expect(f.vy).toBe(P.wallLiftVy);
    expect(f.bounces).toBe(1);
    expect(f.spinV).toBeLessThan(0);
    expect(f.wallNormal).toBe(-1); expect(f.wallAt).toBe(5);
  });
  it("鋼骨 0.78；第二次起再 × 0.78；鎖在 maxBounceSpeed", () => {
    const a = fighter(); R.wall(a, 900, -1, M.STEEL); expect(a.vx).toBeCloseTo(Math.min(P.maxBounceSpeed, 900 * 0.78), 9);
    const b = fighter({ bounces: 1 }); R.wall(b, 900, 1, M.CONCRETE); expect(b.vx).toBeCloseTo(-900 * 0.65 * 0.78, 9);
    const c = fighter(); R.wall(c, 2600, 1, M.CONCRETE); expect(c.vx).toBe(-P.maxBounceSpeed);
  });
  it("太慢（低於 minBounceSpeed）或彈滿 maxBounces 次＝不彈", () => {
    expect(R.wall(fighter(), P.minBounceSpeed / 0.65 - 5, 1, M.CONCRETE)).toBe(false);
    expect(R.wall(fighter({ bounces: P.maxBounces }), 2000, 1, M.CONCRETE)).toBe(false);
  });
  it("連續彈射一定會停：不管多快，最多彈 maxBounces 次", () => {
    const f = fighter(); let n = 0;
    for (let i = 0; i < 10; i++) if (R.wall(f, 2640, i % 2 ? -1 : 1, M.STEEL)) n++;
    expect(n).toBeLessThanOrEqual(P.maxBounces);
  });
});

describe("撞地", () => {
  it("× 0.72，鎖上限，往上彈", () => {
    const f = fighter({ vx: 100, vy: 900 });
    expect(R.ground(f, 900)).toBe(true);
    expect(f.vy).toBeCloseTo(-Math.min(P.maxBounceSpeed, 900 * 0.72), 9);
    expect(f.onGround).toBe(false);
  });
  it("下砸 1276 px/s（1450 × 0.88）撞地：反彈被鎖在 792", () => {
    const f = fighter(); R.ground(f, 1276); expect(f.vy).toBe(-P.maxBounceSpeed);
  });
  it("太慢不彈", () => { expect(R.ground(fighter(), 400)).toBe(false); });
});

describe("頓幀、受身、速度上限、嵌牆", () => {
  it("撞擊小頓幀：440 以下沒有；440～1628 線性 2～5 幀", () => {
    expect(R.impactFrames(400)).toBe(0);
    expect(R.impactFrames(P.wallImpactSpeedMin)).toBe(2);
    expect(R.impactFrames(P.wallImpactSpeedMax)).toBe(5);
    expect(R.impactFrames(3000)).toBe(5);
    const f = fighter(); R.wall(f, 1034, 1, M.CONCRETE);
    expect(f.hs.length).toBe(1); expect(f.hs[0].f).toBeCloseTo(3.5, 1); expect(f.hs[0].f).toBeLessThan(5.0001);
  });
  it("受身：速度 ≥ 572 而且還沒彈 2 次＝鎖住；降速或彈過 2 次就解鎖", () => {
    expect(R.techAllowed(fighter(), 900)).toBe(false);
    expect(R.techAllowed(fighter(), 500)).toBe(true);
    expect(R.techAllowed(fighter({ bounces: 2 }), 900)).toBe(true);
  });
  it("絕對速度上限 2640（方向不變）；追擊衝刺不鎖", () => {
    const f = fighter({ vx: 3000, vy: 4000 }); R.capSpeed(f);
    expect(Math.hypot(f.vx, f.vy)).toBeCloseTo(P.maxGlobalSpeed, 6); expect(f.vy / f.vx).toBeCloseTo(4 / 3, 9);
    const c = fighter({ state: "chase", vx: 3300 }); R.capSpeed(c); expect(c.vx).toBe(3300);
  });
  it("嵌牆只在彈射鏈第 embedAfterBounces 次以後（第一下一定先彈）", () => {
    expect(R.canEmbed(fighter())).toBe(false);
    expect(R.canEmbed(fighter({ bounces: P.embedAfterBounces }))).toBe(true);
  });
  it("布娃娃：1056 px/s（1200 × 0.88）約每秒 2.8 圈", () => {
    expect(R.spinRate(1056) / (2 * Math.PI)).toBeCloseTo(2.83, 1);
  });
  it("調校檔缺鍵、係數超出範圍就不開打", () => {
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.ricochet.maxBounces; t.trackA.ricochet.restitutionGround = 1.2;
    expect(R.validate(t)).toEqual(["缺數值 trackA.ricochet.maxBounces"]);
    delete t.trackA.ricochet; expect(R.validate(t).length).toBe(R.KEYS.length);
    const t2 = JSON.parse(JSON.stringify(tuning)); t2.trackA.ricochet.restitutionGround = 1.2;
    expect(R.validate(t2)).toEqual(["trackA.ricochet.restitutionGround 要在 0～1 之間"]);
    expect(R.validate(tuning)).toEqual([]);
  });
});
