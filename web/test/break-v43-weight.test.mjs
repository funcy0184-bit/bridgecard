// 斷界之拳 V4.3：打擊重量（src/combat/weight.js）單元測試——第一版數值寫進設定、頓幀分層、trackA 區段驗證
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
function load() {
  const ctx = vm.createContext({ console: { error() {}, log() {} } });
  for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/combat/weight.js"]) vm.runInContext(read(f), ctx, { filename: f });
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
  it("受擊硬直回到第一版曲線；AI 佇列步數＝135 ms 換算；頓幀總上限＝終結 20 幀", () => {
    Weight.apply(C, TUNE);
    expect(C.HITSTUN).toEqual({ BASE: 0.14, PER_KB: 0.00034, MAX: 1.5 });
    expect(C.BUFFER).toBe(16);
    expect(C.HITSTOP_MAX * 60).toBeCloseTo(20);
  });
  it("重複呼叫結果一樣（不會越乘越大）", () => {
    Weight.apply(C, TUNE); const once = { ...C.F };
    Weight.apply(C, TUNE); expect({ ...C.F }).toEqual(once);
  });
});

describe("頓幀分層（V4.4：impact.hitstopFrames 3／8／12，滿蓄 16，終結 20）", () => {
  const f = (h, counter = false, kb = 0) => Weight.hitstopFrames(h, counter, kb);
  it("輕擊＝light 3，但不低於招式自己的第一版頓幀、不超過 heavy", () => {
    expect(f({ hs: 0.045 })).toBe(3);            // 刺拳第一版 2.7 → 3
    expect(f({ hs: 0.07 })).toBeCloseTo(4.2);     // 踢、上勾維持第一版 4.2
    expect(f({ hs: 0.2 })).toBe(8);               // 再大也不超過重擊層
    expect(f({})).toBe(3);
  });
  it("重擊層＝heavy 8：K 短按、俯衝下砸、投擲（heavy 旗標）", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0 })).toBe(8);
    expect(f({ hs: 0.06, dive: true })).toBe(8);
    expect(f({ hs: 0.11, heavy: true })).toBe(8);
  });
  it("蓄力招：heavy 8 → 中段（0.5）chargeMid 12 → 滿蓄 16，中間線性", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.5 })).toBe(12);
    expect(f({ hs: 0.1, chargeMove: true, charge: 1 })).toBe(16);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.25 })).toBeCloseTo(10);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.75 })).toBeCloseTo(14);
  });
  it("反擊 ×1.35（第一版）；非終結上限 16；擊退大小不影響；終結固定 20", () => {
    expect(f({ hs: 0.045 }, true)).toBeCloseTo(3 * 1.35);
    expect(f({ hs: 0.045 }, false, 99999)).toBe(3);
    expect(f({ hs: 0.1, chargeMove: true, charge: 1 }, true, 5000)).toBe(16);
    expect(f({ finisher: true, hs: 0.045 })).toBe(20);
    expect(f({ finisher: true }, true, 9999)).toBe(20);
  });
  it("頓幀層給畫面：LIGHT／HEAVY／CHARGE_MID／CHARGE_FULL／FINISHER", () => {
    const tier = h => Weight.hitstopTier(h);
    expect([tier({ hs: 0.045 }), tier({ dive: true }), tier({ chargeMove: true, charge: 0.2 }), tier({ chargeMove: true, charge: 0.5 }), tier({ chargeMove: true, charge: 1 }), tier({ finisher: true })])
      .toEqual(["LIGHT", "HEAVY", "HEAVY", "CHARGE_MID", "CHARGE_FULL", "FINISHER"]);
  });
  it("分層數字都從調校檔來：改 chargeMid 中段跟著變", () => {
    const t = JSON.parse(JSON.stringify(tuning)); t.impact.hitstopFrames.chargeMid = 10;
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
