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

describe("頓幀五層（V4.4 定稿 2-6：3／6／10／14／20）", () => {
  const f = (h, counter = false, kb = 0) => Weight.hitstopFrames(h, counter, kb);
  it("輕擊＝light 3，但不低於招式自己的第一版頓幀、不超過 heavy 6", () => {
    expect(f({ hs: 0.045 })).toBe(3);            // 刺拳第一版 2.7 → 3
    expect(f({ hs: 0.07 })).toBeCloseTo(4.2);     // 踢、上勾維持第一版 4.2
    expect(f({ hs: 0.2 })).toBe(6);               // 再大也不超過重擊層
    expect(f({})).toBe(3);
  });
  it("6：短按 K（蓄力等級不到 0.5）、投擲（heavy 旗標）", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0, level: 0 })).toBe(6);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.4, level: 0.49 })).toBe(6);
    expect(f({ hs: 0.11, heavy: true })).toBe(6);
  });
  it("10：中階蓄力（等級 ≥ 0.5）、俯衝重砸", () => {
    expect(f({ hs: 0.1, chargeMove: true, level: 0.5 })).toBe(10);
    expect(f({ hs: 0.1, chargeMove: true, level: 0.79 })).toBe(10);
    expect(f({ hs: 0.06, dive: true })).toBe(10);
    expect(f({ hs: 0.06, dive: true, heavy: true })).toBe(10);
  });
  it("14：高階蓄力／衝擊波（等級 ≥ 0.8）、灌籃", () => {
    expect(f({ hs: 0.1, chargeMove: true, level: 0.8 })).toBe(14);
    expect(f({ hs: 0.1, chargeMove: true, level: 0.95, shockwave: "HEAVY" })).toBe(14);
    expect(f({ hs: 0.11, heavy: true, dunk: true })).toBe(14);
  });
  it("20：極限滿蓄（等級 1.0，看等級不看蓄力值，每個戰勢階都摸得到）、終結", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.88, level: 1 })).toBe(20);
    expect(f({ finisher: true, hs: 0.045 })).toBe(20);
    expect(f({ finisher: true }, true, 9999)).toBe(20);
  });
  it("反擊 ×1.35（第一版）；20 以外上限 14；擊退大小不影響", () => {
    expect(f({ hs: 0.045 }, true)).toBeCloseTo(3 * 1.35);
    expect(f({ hs: 0.045 }, false, 99999)).toBe(3);
    expect(f({ hs: 0.11, heavy: true }, true)).toBeCloseTo(6 * 1.35);
    expect(f({ hs: 0.1, chargeMove: true, level: 0.8 }, true, 5000)).toBe(14);
    expect(f({ hs: 0.1, chargeMove: true, level: 1 }, true, 5000)).toBe(20);
  });
  it("頓幀層給畫面：LIGHT／HEAVY／CHARGE_MID／CHARGE_FULL／FINISHER", () => {
    const tier = h => Weight.hitstopTier(h);
    expect([tier({ hs: 0.045 }), tier({ heavy: true }), tier({ chargeMove: true, level: 0.2 }), tier({ dive: true }), tier({ chargeMove: true, level: 0.5 }),
      tier({ chargeMove: true, level: 0.8 }), tier({ dunk: true, heavy: true }), tier({ chargeMove: true, charge: 0.88, level: 1 }), tier({ finisher: true })])
      .toEqual(["LIGHT", "HEAVY", "HEAVY", "CHARGE_MID", "CHARGE_MID", "CHARGE_FULL", "CHARGE_FULL", "FINISHER", "FINISHER"]);
  });
  it("分層數字都從調校檔來：改 chargeMid／highFrames 跟著變", () => {
    const t = JSON.parse(JSON.stringify(tuning)); t.impact.hitstopFrames.chargeMid = 9; t.trackA.hitstop.highFrames = 13;
    expect(Weight.hitstopFrames({ hs: 0.1, chargeMove: true, level: 0.5 }, false, 0, t)).toBe(9);
    expect(Weight.hitstopFrames({ hs: 0.1, chargeMove: true, level: 0.8 }, false, 0, t)).toBe(13);
  });
});

describe("蓄力曲線（V4.4 定稿 2-5：0.7 秒 0.5、1.4 秒 0.8、1.9 秒 1.0）", () => {
  it("三個點準確，中間折線內插，之後封頂 1", () => {
    expect(Weight.chargeLevel(0)).toBe(0);
    expect(Weight.chargeLevel(0.7)).toBeCloseTo(0.5, 9);
    expect(Weight.chargeLevel(1.4)).toBeCloseTo(0.8, 9);
    expect(Weight.chargeLevel(1.9)).toBe(1);
    expect(Weight.chargeLevel(0.35)).toBeCloseTo(0.25, 9);
    expect(Weight.chargeLevel(1.05)).toBeCloseTo(0.65, 9);
    expect(Weight.chargeLevel(5)).toBe(1);
  });
  it("蓄力場挖地照舊曲線 t／(0.85＋t)（製作人決定挖地速度不變）", () => {
    expect(Weight.fieldLevel(0.85)).toBeCloseTo(0.5, 9);
    expect(Weight.fieldLevel(3.4)).toBeCloseTo(0.8, 9);
  });
  it("折線壞掉（不遞增、長度不同、最後不是 1）就不開打", () => {
    for (const bad of [{ curveSec: [0.7, 0.6, 1.9] }, { curveLevel: [0.5, 0.8] }, { curveLevel: [0.5, 0.8, 0.9] }]) {
      const t = JSON.parse(JSON.stringify(tuning)); Object.assign(t.trackA.charge, bad);
      expect(Weight.validate(t).join()).toContain("curveSec");
    }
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
