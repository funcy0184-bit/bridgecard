// 斷界之拳 V4.3：打擊重量（src/combat/weight.js）單元測試——第一版數值寫進設定、頓幀分層、trackA 區段驗證
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v43-tuning.json"));
function load() {
  const ctx = vm.createContext({ console: { error() {}, log() {} } });
  for (const f of ["src/core/contracts.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/combat/weight.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), Weight: get("Weight"), Tuning: get("Tuning"), TUNE: get("TUNE") };
}
const { C, Weight, Tuning, TUNE } = load();

describe("Weight.apply：第一版重量寫進遊戲設定", () => {
  it("移動＝第一版 × moveSpeedMultiplier（加速度一起放大）、起跳預備 0.05 秒", () => {
    Weight.apply(C, TUNE);
    expect(C.F.WALK).toBeCloseTo(300 * 1.4); expect(C.F.RUN).toBeCloseTo(640 * 1.4);
    expect(C.F.DASH).toBeCloseTo(1350 * 1.4); expect(C.F.AIR_DASH).toBeCloseTo(1150 * 1.4);
    expect(C.F.ACCEL).toBeCloseTo(5600 * 1.4); expect(C.F.JUMP_SQUAT).toBe(0.05);
  });
  it("受擊硬直回到第一版曲線；AI 佇列步數＝135 ms 換算；頓幀上限 16 幀", () => {
    Weight.apply(C, TUNE);
    expect(C.HITSTUN).toEqual({ BASE: 0.14, PER_KB: 0.00034, MAX: 1.5 });
    expect(C.BUFFER).toBe(16);
    expect(C.HITSTOP_MAX * 60).toBeCloseTo(16);
  });
  it("重複呼叫結果一樣（不會越乘越大）", () => {
    Weight.apply(C, TUNE); const once = { ...C.F };
    Weight.apply(C, TUNE); expect({ ...C.F }).toEqual(once);
  });
});

describe("頓幀分層（60fps 幀數）", () => {
  const f = (h, counter = false, kb = 0) => Weight.hitstopFrames(h, counter, kb);
  it("沒蓄力＝招式自己的頓幀（第一版招式資料）", () => {
    expect(f({ hs: 0.045 })).toBeCloseTo(2.7);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0 })).toBeCloseTo(6);
  });
  it("蓄力招：中階＝impact.hitstopFrames、滿蓄＝fullChargeFrames，中間線性", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.5 })).toBeCloseTo(TUNE.impact.hitstopFrames);
    expect(f({ hs: 0.1, chargeMove: true, charge: 1 })).toBeCloseTo(14);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.25 })).toBeCloseTo(7);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.75 })).toBeCloseTo(11);
  });
  it("空中下砸至少中階；反擊 ×1.35；擊退加成最多 2.4 幀；總上限 16", () => {
    expect(f({ hs: 0.06, dive: true })).toBeCloseTo(8);
    expect(f({ hs: 0.045 }, true)).toBeCloseTo(2.7 * 1.35);
    expect(f({ hs: 0.045 }, false, 1600)).toBeCloseTo(2.7 + 1.2);
    expect(f({ hs: 0.045 }, false, 99999)).toBeCloseTo(2.7 + 2.4);
    expect(f({ hs: 0.1, chargeMove: true, charge: 1 }, true, 5000)).toBe(16);
  });
  it("hitstopFrames 調成 10，中階跟著變（同一個來源）", () => {
    const t = JSON.parse(JSON.stringify(tuning)); t.impact.hitstopFrames = 10;
    expect(Weight.hitstopFrames({ hs: 0.1, chargeMove: true, charge: 0.5 }, false, 0, t)).toBeCloseTo(10);
  });
});

describe("trackA 區段驗證", () => {
  it("完整的調校檔通過；少一個鍵就不開打", () => {
    expect(Weight.validate(tuning)).toEqual([]);
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.parry.slowmoSec; delete t.trackA.jumpSquatSec;
    expect(Weight.validate(t)).toEqual(["缺數值 trackA.parry.slowmoSec", "缺數值 trackA.jumpSquatSec"]);
    expect(() => Tuning.use(t)).toThrow(/trackA\.parry\.slowmoSec/);
    expect(() => Weight.apply(C, t)).toThrow(/trackA\.jumpSquatSec/);
  });
});
