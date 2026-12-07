// 斷界之拳 V4.4 C2：升空上勾（src/combat/up-attack.js）單元測試——高度、空中抬升次數、頂點滯空、對手同高
// 真遊戲裡的高度與同高在灰盒 scripts/break-v43-greybox.mjs（C2 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/combat/up-attack.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const UpAttack = get("UpAttack"), C = get("C"), H = C.F.H, M = tuning.mobility, U = tuning.trackA.upAttack;

describe("數值", () => {
  it("trackA.upAttack 齊全才開打", () => {
    expect(UpAttack.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.upAttack.airLifts;
    expect(UpAttack.validate(t)).toEqual(["缺數值 trackA.upAttack.airLifts"]);
  });
  it("W+J＝upper（light）、W+K＝heavyUp（heavy），其他招不是", () => {
    expect(UpAttack.kind("upper")).toBe("light");
    expect(UpAttack.kind("heavyUp")).toBe("heavy");
    for (const id of ["jab", "heavy", "meteor", "stomp", undefined]) expect(UpAttack.isUp(id)).toBe(false);
  });
  it("高度：W+J 1.35 倍身高；W+K 2.5 倍身高 ×（1＋蓄力 × 加成）", () => {
    expect(UpAttack.liftPx("light", 1)).toBeCloseTo(H * M.upAttackLightLift);
    expect(UpAttack.liftPx("heavy", 0)).toBeCloseTo(H * M.upAttackHeavyLift);
    expect(UpAttack.liftPx("heavy", 1)).toBeCloseTo(H * M.upAttackHeavyLift * (1 + U.heavyChargeLiftBonus));
    expect(UpAttack.liftPx("heavy", 5)).toBeCloseTo(UpAttack.liftPx("heavy", 1));   // 蓄力上限 1
    // 起跳速度 → 照遊戲的步進剛好升到那個高度；跟公式 √(2gh) 只差一點點（離散步進）
    const v = UpAttack.vyFor(100);
    expect(Math.abs(UpAttack.riseOf(v, false) - 100)).toBeLessThan(0.5);
    expect(Math.abs(v / Math.sqrt(2 * C.GRAVITY * 100) - 1)).toBeLessThan(0.05);
  });
});

describe("出手者升空", () => {
  const fighter = o => ({ onGround: true, vx: 0, vy: 0, facing: 1, upLifts: U.airLifts, hang: 0, ...o });
  it("地面出手：一定升空、不吃空中次數；W+J 往前推", () => {
    const f = fighter({ vx: 50 });
    expect(UpAttack.lift(f, { id: "upper", charge: 0 })).toBe(true);
    expect(f.vy).toBeCloseTo(-UpAttack.vyFor(H * M.upAttackLightLift));
    expect(f.vx).toBe(U.lightForwardVx); expect(f.onGround).toBe(false); expect(f.upLifts).toBe(U.airLifts); expect(f.upRise).toBe("light");
    const back = fighter({ facing: -1, vx: -500 });
    UpAttack.lift(back, { id: "upper", charge: 0 });
    expect(back.vx).toBe(-500);                                   // 本來就往前更快：不減速
  });
  it("空中出手：有次數才升，用完照樣出招但不升；不是上勾回 false", () => {
    const f = fighter({ onGround: false, vy: 300 });
    expect(UpAttack.lift(f, { id: "heavyUp", charge: 0 })).toBe(true);
    expect(f.vy).toBeLessThan(0); expect(f.upLifts).toBe(0);
    f.vy = 300;
    expect(UpAttack.lift(f, { id: "upper", charge: 0 })).toBe(true);
    expect(f.vy).toBe(300);
    expect(UpAttack.lift(f, { id: "jab", charge: 0 })).toBe(false);
  });
  it("落地重置次數；被打取消升空與滯空", () => {
    const f = fighter({ upLifts: 0, upRise: "heavy", apexHang: 0.1 });
    UpAttack.landed(f); expect(f).toMatchObject({ upLifts: U.airLifts, upRise: null, apexHang: 0 });
    f.upRise = "heavy"; f.apexHang = 0.1; UpAttack.interrupted(f); expect(f).toMatchObject({ upRise: null, apexHang: 0 });
  });
  it("頂點滯空：只有 W+K，過頂點才開始，重力 × apexHangGravityScale；被打飛不算", () => {
    const f = { vy: -50, upRise: "heavy", apexHang: 0, launched: false };
    expect(UpAttack.gravityScale(f)).toBe(1);
    f.vy = 0; expect(UpAttack.gravityScale(f)).toBe(U.apexHangGravityScale);
    expect(f.apexHang).toBe(M.upAttackApexHangSec); expect(f.upRise).toBe(null);
    const l = { vy: 0, upRise: "light", apexHang: 0, launched: false };
    expect(UpAttack.gravityScale(l)).toBe(1); expect(l.apexHang).toBe(0);
    f.launched = true; expect(UpAttack.gravityScale(f)).toBe(1); expect(f.apexHang).toBe(0);
  });
});

describe("命中：對手跟到同一個高度", () => {
  it("riseOf／launchVyFor：一般重力跟公式一致；擊飛（前段半重力＋阻力）反推得準", () => {
    expect(Math.abs(UpAttack.riseOf(UpAttack.vyFor(120), false) - 120)).toBeLessThan(0.5);
    for (const rise of [60, 120, 220, 300]) {
      const v = UpAttack.launchVyFor(rise, true);
      expect(Math.abs(UpAttack.riseOf(v, true) - rise)).toBeLessThan(1);
      expect(v).toBeLessThan(UpAttack.vyFor(rise));                  // 前段重力減半：起飛速度比較小
    }
  });
  it("carry：對手頂點＝出手者頂點，水平速度一樣", () => {
    const att = { x: 0, y: 1000, vx: 220, vy: -700 }, def = { y: 1010, vx: 999, vy: -999, launched: true, ko: false };
    expect(UpAttack.carry(att, def)).toBe(true);
    const apexA = att.y - UpAttack.remainingRise(att), apexB = def.y - UpAttack.riseOf(-def.vy, true);
    expect(Math.abs(apexA - apexB)).toBeLessThan(1.5);
    expect(def.vx).toBe(220); expect(def.onGround).toBe(false);
  });
  it("對手已經比頂點高、被 K.O.、沒有出手者：不改", () => {
    const att = { y: 1000, vx: 0, vy: -100 };
    const high = { y: 900, vx: 1, vy: -1, launched: true };
    expect(UpAttack.carry(att, high)).toBe(false); expect(high.vy).toBe(-1);
    expect(UpAttack.carry(att, { y: 1200, vy: 0, ko: true })).toBe(false);
    expect(UpAttack.carry(null, { y: 1200, vy: 0 })).toBe(false);
  });
});
