// 斷界之拳 手感精修 O1：震動白名單（juice.js）、TRUE OVERDRIVE（overdrive.js）、滿蓄 2.0 秒、OVERDRIVE 命中 16 幀
// 真遊戲裡（落石不傷人、滿蓄全清走廊、拼拳打穿）在灰盒 scripts/break-v43-greybox.mjs（O1 段）
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/juice.js", "src/core/util.js", "src/combat/weight.js", "src/combat/overdrive.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Juice = get("Juice"), Overdrive = get("Overdrive"), Weight = get("Weight"), V44 = get("V44"), OD = tuning.trackA.overdrive;
Juice.init(tuning);

describe("震動：預設回原本的打擊感（製作人實測後）", () => {
  it("classicShake 預設 true：每一下照原本力道、線性每秒 1.7 衰減", () => {
    expect(tuning.trackA.juice.classicShake).toBe(true);
    expect(Juice.classic()).toBe(true);
    for (const k of [null, "light", "charge"]) expect(Juice.shakeAmount(0.8, k)).toBe(0.8);
    expect(Juice.decay(1, 0.1)).toBeCloseTo(0.83, 9); expect(Juice.decay(0.05, 0.1)).toBe(0);
  });
});

describe("震動白名單（手感精修 2，classicShake 關掉時）", () => {
  beforeEach(() => { get("JUICE_CONFIG").classicShake = false; });
  afterEach(() => { get("JUICE_CONFIG").classicShake = true; });
  it("輕攻擊、落地、一般命中＝0；蓄力／撞牆／倒塌才震，而且整體 × 0.65", () => {
    expect(tuning.trackA.juice).toMatchObject({ shakeScale: 0.65, shakeDecayPerFrame: 0.7, wallShakeMinSpeed: 900 });
    expect(Juice.decay(1, 1 / 60)).toBeCloseTo(0.7, 9);
    for (const k of [null, undefined, "light", "land", "block"]) expect(Juice.shakeAmount(1, k)).toBe(0);
    for (const k of ["charge", "wall", "collapse"]) expect(Juice.shakeAmount(1, k)).toBeCloseTo(0.65, 9);
  });
  it("撞牆／撞地速度 < 900 不算 wall（擦牆不震）", () => {
    expect(Juice.wallKind(899)).toBe(null);
    expect(Juice.wallKind(900)).toBe("wall");
  });
  it("衰減要 < 1；缺鍵就不開打", () => {
    const t = clone(tuning); t.trackA.juice.shakeDecayPerFrame = 1; expect(Juice.validate(t)).toEqual(["trackA.juice.shakeDecayPerFrame 要 < 1（每幀衰減）"]);
    const t2 = clone(tuning); delete t2.trackA.juice.shakeScale; expect(Juice.validate(t2)).toEqual(["缺數值 trackA.juice.shakeScale"]);
    expect(Juice.validate(tuning)).toEqual([]);
  });
});

describe("滿蓄 2.0 秒＋TRUE OVERDRIVE（手感精修 3）", () => {
  it("數值照製作人指令：2.0 秒滿蓄、u ≥ 0.98、走廊 180、穿牆保留 1.0、16 幀、3 幀黑白、0.82×", () => {
    expect(tuning.trackA.charge.maxChargeTimeSec).toBe(2.0);
    expect(OD).toMatchObject({ level: 0.98, corridorHeightPx: 180, victimSpeedKeep: 1, hitstopFrames: 16, impactFrames: 3, zoomOut: 0.82 });
    expect(Overdrive.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.overdrive.power; expect(Overdrive.validate(t)).toEqual(["缺數值 trackA.overdrive.power"]);
  });
  it("只有蓄力招、蓄到 0.98 以上才算", () => {
    expect(Overdrive.is({ d: { charge: true }, level: 0.98 })).toBe(true);
    expect(Overdrive.is({ d: { charge: true }, level: 0.97 })).toBe(false);
    expect(Overdrive.is({ d: { charge: false }, level: 1 })).toBe(false);
    expect(Overdrive.is(null)).toBe(false);
    expect(Weight.chargeLevel(1.96)).toBeCloseTo(0.98, 9);   // 按住 1.96 秒就觸發
  });
  it("絕對拼拳優先：只有一方滿蓄＝那一方贏；雙方都滿蓄或都沒有＝照一般拼拳", () => {
    const od = { move: { d: { charge: true }, level: 1 } }, k = { move: { d: { charge: true }, level: 0.9 } }, j = { move: { d: {}, level: 0 } };
    expect(Overdrive.winner(od, k)).toBe(od); expect(Overdrive.winner(j, od)).toBe(od);
    expect(Overdrive.winner(od, { ...od })).toBe(null); expect(Overdrive.winner(k, j)).toBe(null);
  });
  it("命中頓 16 幀（不被一般封頂、反擊倍率影響）；臨界終結照樣 20", () => {
    expect(Weight.hitstopFrames({ chargeMove: true, level: 1, overdrive: true }, true, 0)).toBe(16);
    expect(Weight.hitstopFrames({ chargeMove: true, level: 1, overdrive: true, finisher: true }, false, 0)).toBe(tuning.impact.hitstopFrames.finisherMax);
  });
  it("放出去：走廊從拳頭到畫面邊界外 edgeMarginPx，每段吃毀滅級破壞；殘骸被震飛；頓幀、黑白幀、拉遠、速度線", () => {
    const dmg = [], stops = [], fx = [], cam = { zoom: null, shakes: [] };
    const rock = { on: true, x: 700, y: 520, vx: 0, vy: 0, sleep: true }, far = { on: true, x: 700, y: 100, vx: 0, vy: 0 };
    const g = {
      cam: { view: () => ({ x0: 0, x1: 1000 }), zoomPulse: (z, s) => { cam.zoom = [z, s]; }, shake: (a, dx, dy, k) => cam.shakes.push(k) },
      world: { damageCircle: (x, y, r, p, tier) => { dmg.push({ x, y, r, tier }); return 1; } },
      debris: { a: [rock, far] },
      hitstop: (s, tier, i) => stops.push({ f: Math.round(s * 60), tier, i }),
      fx: { impactFrame: (x, y, d) => fx.push(["impact", Math.round(d * 60)]), speed: () => fx.push(["speed"]), text: () => fx.push(["text"]) },
    };
    const f = { idx: 0, x: 200, y: 600, facing: 1 }, m = { d: { charge: true }, level: 1 };
    const r = Overdrive.release(g, f, m);
    expect(m.overdrive).toBe(true);
    expect(r.corridor.x1).toBe(1000 + OD.edgeMarginPx);
    expect(dmg.length).toBe(r.corridor.pts.length); expect(dmg.every(d => d.tier === 4 && d.r === OD.corridorHeightPx / 2 && d.y === 600 - OD.corridorHeightPx / 2)).toBe(true);
    expect(dmg.at(-1).x).toBeGreaterThan(1000 + OD.edgeMarginPx - OD.corridorStepPx);
    expect(rock.vx).toBeGreaterThan(0); expect(rock.vy).toBeLessThan(0); expect(rock.sleep).toBe(false);
    expect(far.vx).toBe(0);   // 走廊外的不動
    expect(stops).toEqual([{ f: 16, tier: V44.HITSTOP_TIER.CHARGE_FULL, i: 0 }]);
    expect(fx).toContainEqual(["impact", 3]); expect(fx).toContainEqual(["speed"]);
    expect(cam.zoom).toEqual([0.82, OD.zoomSec]); expect(cam.shakes).toEqual(["collapse"]);
    // 往左打，走廊往左
    const l = Overdrive.release(g, { ...f, facing: -1 }, { d: { charge: true }, level: 1 });
    expect(l.corridor.x1).toBe(0 - OD.edgeMarginPx);
  });
  it("沒滿蓄＝什麼都不做", () => {
    const g = { world: { damageCircle: () => { throw new Error("不該破壞"); } } };
    expect(Overdrive.release(g, { x: 0, y: 0, facing: 1 }, { d: { charge: true }, level: 0.9 })).toBe(null);
  });
});
