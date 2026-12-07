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

describe("頓幀（物理參數表：輕 3、重 5、蓄力 5→14、終結 20）", () => {
  const f = (h, counter = false, kb = 0) => Weight.hitstopFrames(h, counter, kb);
  it("輕擊＝light 3，但不低於招式自己的第一版頓幀、不超過 heavy 5", () => {
    expect(f({ hs: 0.045 })).toBe(3);            // 刺拳第一版 2.7 → 3
    expect(f({ hs: 0.07 })).toBeCloseTo(4.2);     // 踢、上勾維持第一版 4.2
    expect(f({ hs: 0.2 })).toBe(5);               // 再大也不超過重擊層
    expect(f({})).toBe(3);
  });
  it("未蓄力重擊、投擲＝5", () => {
    expect(f({ hs: 0.1, chargeMove: true, charge: 0, level: 0 })).toBe(5);
    expect(f({ hs: 0.11, heavy: true })).toBe(5);
  });
  it("蓄力招：隨進度 u 從 5 線性到 14（u＝0.5 → 9.5、滿蓄 14）", () => {
    expect(f({ hs: 0.1, chargeMove: true, level: 0.5 })).toBeCloseTo(9.5, 9);
    expect(f({ hs: 0.1, chargeMove: true, level: 0.75 })).toBeCloseTo(11.75, 9);
    expect(f({ hs: 0.1, chargeMove: true, charge: 0.88, level: 1 })).toBe(14);
  });
  it("俯衝 10、灌籃 14（參數表沒寫，沿用定稿）；終結 20", () => {
    expect(f({ hs: 0.06, dive: true })).toBe(10);
    expect(f({ hs: 0.06, dive: true, heavy: true })).toBe(10);
    expect(f({ hs: 0.11, heavy: true, dunk: true })).toBe(14);
    expect(f({ finisher: true, hs: 0.045 })).toBe(20);
    expect(f({ finisher: true }, true, 9999)).toBe(20);
  });
  it("反擊 ×1.35（第一版）；終結以外上限 14；擊退大小不影響", () => {
    expect(f({ hs: 0.045 }, true)).toBeCloseTo(3 * 1.35);
    expect(f({ hs: 0.045 }, false, 99999)).toBe(3);
    expect(f({ hs: 0.11, heavy: true }, true)).toBeCloseTo(5 * 1.35);
    expect(f({ hs: 0.1, chargeMove: true, level: 1 }, true, 5000)).toBe(14);
  });
  it("頓幀層給畫面：LIGHT／HEAVY／CHARGE_MID／CHARGE_FULL／FINISHER", () => {
    const tier = h => Weight.hitstopTier(h);
    expect([tier({ hs: 0.045 }), tier({ heavy: true }), tier({ chargeMove: true, level: 0.2 }), tier({ dive: true }), tier({ chargeMove: true, level: 0.5 }),
      tier({ chargeMove: true, level: 1 }), tier({ dunk: true, heavy: true }), tier({ finisher: true })])
      .toEqual(["LIGHT", "HEAVY", "HEAVY", "CHARGE_MID", "CHARGE_MID", "CHARGE_FULL", "CHARGE_FULL", "FINISHER"]);
  });
  it("黑白衝擊幀：蓄力進度 ≥ 0.75 才有", () => {
    expect(Weight.impactFrame({ chargeMove: true, level: 0.74 })).toBe(false);
    expect(Weight.impactFrame({ chargeMove: true, level: 0.75 })).toBe(true);
    expect(Weight.impactFrame({ heavy: true, level: 1 })).toBe(false);
  });
  it("數字都從調校檔來：改 heavy／chargeMaxFrames 跟著變", () => {
    const t = JSON.parse(JSON.stringify(tuning)); t.impact.hitstopFrames.heavy = 4; t.trackA.hitstop.chargeMaxFrames = 12;
    expect(Weight.hitstopFrames({ hs: 0.1, chargeMove: true, level: 0 }, false, 0, t)).toBe(4);
    expect(Weight.hitstopFrames({ hs: 0.1, chargeMove: true, level: 1 }, false, 0, t)).toBe(12);
  });
});

describe("蓄力連續曲線（手感精修：2.0 秒滿蓄（原物理參數表 2.4）、擊飛 1＋1.8·u^1.65、破壞 1＋3.5·u^2.2）", () => {
  it("進度 u＝t／2.0，封頂 1", () => {
    expect(tuning.trackA.charge.maxChargeTimeSec).toBe(2.0);
    expect(Weight.chargeLevel(0)).toBe(0);
    expect(Weight.chargeLevel(0.5)).toBeCloseTo(0.25, 9);
    expect(Weight.chargeLevel(1.0)).toBeCloseTo(0.5, 9);
    expect(Weight.chargeLevel(2.0)).toBe(1);
    expect(Weight.chargeLevel(5)).toBe(1);
  });
  it("對照表：0／25／50／75／100% → 擊飛 1.00／1.18／1.57／2.12／2.80、破壞 1.00／1.17／1.76／2.86／4.50", () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(u => Math.round(Weight.kbMult(u) * 100) / 100)).toEqual([1, 1.18, 1.57, 2.12, 2.8]);
    expect([0, 0.25, 0.5, 0.75, 1].map(u => Math.round(Weight.structMult(u) * 100) / 100)).toEqual([1, 1.17, 1.76, 2.86, 4.5]);
  });
  it("提示節點：越過 25／50／75／100% 各回報一次", () => {
    expect(Weight.cuesCrossed(0.2, 0.3)).toEqual([0.25]);
    expect(Weight.cuesCrossed(0.3, 0.4)).toEqual([]);
    expect(Weight.cuesCrossed(0.74, 1)).toEqual([0.75, 1]);
  });
  it("蓄力場挖地照舊曲線 t／(0.85＋t)（製作人決定挖地速度不變）", () => {
    expect(Weight.fieldLevel(0.85)).toBeCloseTo(0.5, 9);
    expect(Weight.fieldLevel(3.4)).toBeCloseTo(0.8, 9);
  });
  it("提示節點壞掉、滿蓄時間 ≤ 0 就不開打", () => {
    const t1 = JSON.parse(JSON.stringify(tuning)); t1.trackA.charge.cueLevels = [0.5, 2];
    expect(Weight.validate(t1).join()).toContain("cueLevels");
    const t2 = JSON.parse(JSON.stringify(tuning)); t2.trackA.charge.maxChargeTimeSec = 0;
    expect(Weight.validate(t2).join()).toContain("maxChargeTimeSec");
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
