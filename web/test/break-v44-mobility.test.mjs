// 斷界之拳 V4.4 C1：立體機動（src/character/mobility.js）與輸入（src/input/input.js）的單元測試
// 只驗數學與規則；真的遊戲裡的手感（土狼、緩衝、短跳、八方向衝刺、滑牆）在灰盒 scripts/break-v43-greybox.mjs
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
function load() {
  let now = 1000;
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, addEventListener() {}, performance: { now: () => now, timeOrigin: 0 } });
  for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
    "src/character/state-machine.js", "src/character/mobility.js", "src/combat/cancel.js", "src/combat/weight.js", "src/input/input.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { get, ctx, setNow: t => { now = t; } };
}
const env = load();
const Mobility = env.get("Mobility"), C = env.get("C"), Weight = env.get("Weight"), primaryOf = env.get("primaryOf");
Weight.apply(C, env.get("TUNE"));
const P = tuning.trackA.mobility;

describe("數值來自調校檔", () => {
  it("trackA.mobility 齊全才開打；jumpCutScale 要在 (0, 1]", () => {
    expect(Mobility.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.mobility.airBrake; t.trackA.mobility.jumpCutScale = 1.5;
    expect(Mobility.validate(t)).toEqual(["缺數值 trackA.mobility.airBrake", "trackA.mobility.jumpCutScale 要在 (0, 1]"]);
  });
  it("土狼 100 ms、跳躍緩衝 120 ms（手感精修 O3 覆蓋原本 80／100；AI 換算 14 步）、閃避寬容 3 幀＝50 ms", () => {
    expect(Mobility.coyoteSec()).toBe(0.1);
    expect(C.CONTROL.COYOTE).toBe(0.1);
    expect(Mobility.jumpBufferMs()).toBe(120);
    expect(C.JUMP_BUFFER).toBe(14);
    expect(C.BUFFER).toBe(16);
    expect(Mobility.dodgeGraceMs()).toBeCloseTo(50);
  });
});

describe("可變跳高", () => {
  it("上升中放開才截斷，而且只截一次", () => {
    const f = { vy: -1000, jumpCutArmed: false };
    expect(Mobility.jumpCut(f, false)).toBe(false);          // 沒起跳過：不截
    Mobility.arm(f);
    expect(Mobility.jumpCut(f, true)).toBe(false);           // 還按著
    expect(f.vy).toBe(-1000);
    expect(Mobility.jumpCut(f, false)).toBe(true);
    expect(f.vy).toBeCloseTo(-1000 * P.jumpCutScale);
    expect(Mobility.jumpCut(f, false)).toBe(false);          // 一次就好
  });
  it("已經在往下掉：不截，並解除", () => {
    const f = { vy: 50 }; Mobility.arm(f);
    expect(Mobility.jumpCut(f, false)).toBe(false);
    expect(f.vy).toBe(50); expect(f.jumpCutArmed).toBe(false);
  });
});

describe("空中水平", () => {
  const dt = 1 / 120;
  it("同向 airAccel、反向 airBrake、沒按 airDrag", () => {
    const f = { vx: 0 };
    Mobility.airSteer(f, dt, 1, 420); expect(f.vx).toBeCloseTo(P.airAccel * dt);
    f.vx = 420; Mobility.airSteer(f, dt, -1, 420); expect(f.vx).toBeCloseTo(420 - P.airBrake * dt);
    f.vx = 420; Mobility.airSteer(f, dt, 0, 420); expect(f.vx).toBeCloseTo(420 - P.airDrag * dt);
  });
  it("同向超過極速不再加（保留衝刺／被打飛的速度），反向照樣煞", () => {
    const f = { vx: 1500 };
    Mobility.airSteer(f, dt, 1, 420); expect(f.vx).toBe(1500);
    Mobility.airSteer(f, dt, -1, 420); expect(f.vx).toBeCloseTo(1500 - P.airBrake * dt);
  });
  it("剛蹬牆：往牆那邊按先不算（只有空氣阻力）", () => {
    const f = { vx: -660, wallJumpLock: 0.1, wallJumpFrom: 1 };
    Mobility.airSteer(f, dt, 1, 420); expect(f.vx).toBeCloseTo(-660 + P.airDrag * dt);
    const v = f.vx;
    Mobility.airSteer(f, dt, -1, 420); expect(f.vx).toBe(v);      // 往外按：已經超過極速，不加
    f.wallJumpLock = 0; Mobility.airSteer(f, dt, 1, 420); expect(f.vx).toBeCloseTo(v + P.airBrake * dt);   // 鎖解開：往牆按＝反向煞車
  });
});

describe("牆", () => {
  const world = solid => ({ solidAt: (x, y) => solid(x, y) });
  it("wallSide：地面上不算；兩側探測 wallProbePx", () => {
    const f = { x: 100, y: 500, h: 88, onGround: false, g: { world: world(x => x >= 100 + P.wallProbePx) } };
    expect(Mobility.wallSide(f)).toBe(1);
    f.g.world = world(x => x <= 100 - P.wallProbePx); expect(Mobility.wallSide(f)).toBe(-1);
    f.onGround = true; expect(Mobility.wallSide(f)).toBe(0);
  });
  it("wallSlide：往牆按、往下掉才算；剛蹬牆不算", () => {
    const f = { vy: 900, wallJumpLock: 0 };
    expect(Mobility.wallSlide(f, 1, 1)).toBe(true); expect(f.vy).toBe(P.wallSlideMaxFall);
    expect(Mobility.wallSlide(f, -1, 1)).toBe(false);
    f.vy = -100; expect(Mobility.wallSlide(f, 1, 1)).toBe(false);
    f.vy = 300; f.wallJumpLock = 0.05; expect(Mobility.wallSlide(f, 1, 1)).toBe(false);
  });
  it("wallJump：往外彈、恢復二段跳、上鎖、可以截短", () => {
    const f = { vx: 0, vy: 200, airJumps: 0, facing: 1 };
    Mobility.wallJump(f, 1);
    expect(f).toMatchObject({ vx: -P.wallJumpVx, vy: -C.F.JUMP, airJumps: 1, wallJumpLock: P.wallJumpLockSec, wallJumpFrom: 1, jumpCutArmed: true, wallSlide: false });
  });
});

describe("DashOmni 八方向", () => {
  it("空中八方向都正規化；什麼都沒按＝面向", () => {
    const f = { onGround: false, facing: -1 };
    for (const [dx, dy] of [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]]) {
      const v = Mobility.dashVector(f, dx, dy);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
      expect(Math.sign(v.x)).toBe(Math.sign(dx)); expect(Math.sign(v.y)).toBe(Math.sign(dy));
      expect(v.air).toBe(true);
    }
    expect(Mobility.dashVector(f, 0, 0)).toEqual({ x: -1, y: 0, air: true });
  });
  it("地面：往下＝水平、往上＝離地斜衝", () => {
    const f = { onGround: true, facing: 1 };
    expect(Mobility.dashVector(f, 1, 1)).toEqual({ x: 1, y: 0, air: false });
    expect(Mobility.dashVector(f, 0, 1)).toEqual({ x: 1, y: 0, air: false });
    const up = Mobility.dashVector(f, -1, -1);
    expect(up.air).toBe(true); expect(up.x).toBeCloseTo(-Math.SQRT1_2); expect(up.y).toBeCloseTo(-Math.SQRT1_2);
  });
  it("衝刺結束依 trackA.dash.endCarryRatio（0.55）保留慣性、空中 vy × 0.35；地面按著衝刺＋方向無縫接奔跑", () => {
    const states = [];
    const f = { onGround: false, vx: 1000, vy: -1000, c: { held: () => false, dirX: () => 0 }, setState: s => states.push(s) };
    Mobility.dashEnd(f);
    expect(f.vx).toBeCloseTo(550); expect(f.vy).toBeCloseTo(-350); expect(states).toEqual(["air"]);
    const g = { onGround: true, vx: -1890, vy: 0, c: { held: a => a === "dash", dirX: () => -1 }, setState: s => states.push(s) };
    Mobility.dashEnd(g);
    expect(g.vx).toBe(-C.F.RUN); expect(states.at(-1)).toBe("run");
  });
});

describe("主狀態：滑牆、蹬牆跳", () => {
  it("air 依情況對到 WallSlide／WallJump／Jump／DoubleJump／AirFall", () => {
    expect(primaryOf("air", { vy: 100, wallSlide: true })).toBe("WallSlide");
    expect(primaryOf("air", { vy: -500, wallJumpLock: 0.1 })).toBe("WallJump");
    expect(primaryOf("air", { vy: 100, wallJumpLock: 0.1 })).toBe("AirFall");
    expect(primaryOf("air", { vy: -500, airJumps: 1 })).toBe("Jump");
    expect(primaryOf("air", { vy: -500, airJumps: 0 })).toBe("DoubleJump");
  });
});

describe("輸入：跳躍緩衝 120 ms（O3）、方向＋L 閃避寬容", () => {
  function input() {
    const e = load(), I = new (e.get("Input"))(), H = new (e.get("HumanCtrl"))(I);
    return { I, H, e };
  }
  it("跳只吃 120 ms 內的，其他指令照 135 ms", () => {
    const { I, H } = input();
    I.setSource("Space", "jump", true, 1000); I.setSource("Space", "jump", false, 1000);
    I.setSource("KeyJ", "light", true, 1000); I.setSource("KeyJ", "light", false, 1000);
    I.stamp = 1119; expect(!!H.pressed("jump", false)).toBe(true);
    I.stamp = 1121; expect(H.pressed("jump", false)).toBe(false);
    expect(!!H.pressed("light", false)).toBe(true);
    I.stamp = 1136; expect(H.pressed("light", false)).toBe(false);
  });
  it("放開方向 50 ms 內按 L，那次 L 帶著剛放開的方向；超過就不帶", () => {
    const { I } = input();
    I.setSource("KeyD", "right", true, 1000); I.setSource("KeyD", "right", false, 1200);
    I.setSource("KeyL", "block", true, 1240);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 1, y: 0 });
    I.setSource("KeyL", "block", false, 1250);
    I.setSource("KeyL", "block", true, 1300);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 0 });
  });
  it("寬容只給 L；其他指令照當下按著的方向", () => {
    const { I } = input();
    I.setSource("KeyA", "left", true, 1000); I.setSource("KeyA", "left", false, 1100);
    I.setSource("ShiftLeft", "dash", true, 1110);
    expect(I.q.at(-1)).toMatchObject({ a: "dash", x: 0 });
    I.setSource("KeyL", "block", true, 1120);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: -1 });
  });
  it("兩個方向都剛放開：取比較晚放開的；按著的方向優先", () => {
    const { I } = input();
    I.setSource("KeyA", "left", true, 1000); I.setSource("KeyD", "right", true, 1000);
    I.setSource("KeyA", "left", false, 1100); I.setSource("KeyD", "right", false, 1120);
    I.setSource("KeyL", "block", true, 1130);
    expect(I.q.at(-1).x).toBe(1);
    I.setSource("KeyL", "block", false, 1131); I.setSource("KeyS", "down", true, 1132); I.setSource("KeyW", "up", false, 1133);
    I.setSource("KeyL", "block", true, 1134);
    expect(I.q.at(-1)).toMatchObject({ x: 1, y: 1 });
  });
  it("系統取消（指標被取消、失焦清來源、觸控搖桿被系統收回）不算放開：沒有閃避寬容", () => {
    const { I } = input();
    I.setSource("KeyD", "right", true, 1000); I.setSource("KeyD", "right", false, 1010, true);
    I.setSource("KeyL", "block", true, 1020);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 0 });
    I.setSource("KeyL", "block", false, 1021);
    I.setSource("MouseX", "left", true, 1030); I.clearSources("Mouse"); I.setSource("KeyL", "block", true, I.stamp);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 0 });
    I.setSource("KeyL", "block", false, I.stamp);
    I.padSet("right", true, 1040); I.padSet("right", false, undefined, true); I.padSet("block", true, I.stamp);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 0 });
    I.padSet("block", false); I.padSet("left", true, 1050); I.padSet("left", false);   // 手指真的放開：照樣有寬容
    I.padSet("block", true);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: -1 });
  });
  it("clear（失焦）清掉放開紀錄", () => {
    const { I } = input();
    I.setSource("KeyD", "right", true, 1000); I.setSource("KeyD", "right", false, 1010);
    I.clear(); I.setSource("KeyL", "block", true, 1020);
    expect(I.q.at(-1)).toMatchObject({ a: "block", x: 0 });
  });
});
