// 斷界之拳 路線 A 原地精修：2.35x 俐落跳躍、八方向衝刺與超級跳（Wavedash）、O4 五層打擊回饋感（JUICE_CONFIG）單元測試
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));

const ctx = vm.createContext({
  console: { error() {}, log() {}, warn() {} },
  window: {},
});
for (const f of [
  "src/core/contracts.js",
  "src/core/v44-master-contract.js",
  "src/core/tuning.js",
  "src/core/config.js",
  "src/core/juice.js",
  "src/core/util.js",
  "src/fx/sfx.js",
  "src/character/state-machine.js",
  "src/character/mobility.js",
  "src/character/jump.js",
  "src/combat/weight.js",
  "src/combat/cancel.js",
  "src/camera/game-camera.js",
]) {
  vm.runInContext(read(f), ctx, { filename: f });
}
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const C = get("C"), Jump = get("Jump"), Mobility = get("Mobility"), Juice = get("Juice"), Camera = get("Camera"), Sfx = get("Sfx");
get("Weight").apply(C, tuning);
Jump.apply(C, tuning);
Mobility.apply(C, tuning);
Juice.init(tuning);

afterEach(() => {
  Juice.init(tuning);
});

describe("Step 2｜2.35x 俐落跳躍與單一真源", () => {
  it("Jump.apply 單一真源覆寫 GRAVITY、FAST_FALL、JUMP、AIR_JUMP，且維持 1.5／3 層跳高", () => {
    const c = { GRAVITY: 1, F: { FAST_FALL: 1, JUMP: 1, AIR_JUMP: 1 } };
    const r = Jump.apply(c, tuning);
    expect(r.GRAVITY).toBe(2700);
    expect(r.FAST_FALL).toBe(1650);
    expect(r.JUMP).toBeGreaterThan(900);
    expect(r.AIR_JUMP).toBeGreaterThan(900);
    expect(tuning.trackA.jump.fallGravityMul).toBe(2.35);
    expect(tuning.trackA.jump.cornerNudgePx).toBe(12);
  });

  it("缺 gravity 或 fastFallSpeed 時 Jump.validate 拒絕啟動", () => {
    const t = clone(tuning);
    delete t.trackA.jump.gravity;
    delete t.trackA.jump.fastFallSpeed;
    expect(Jump.validate(t)).toEqual(["缺數值 trackA.jump.gravity", "缺數值 trackA.jump.fastFallSpeed"]);
  });
});

describe("Step 3｜八方向衝刺調教與超級跳（Wavedash）", () => {
  it("trackA.dash 驗證完整，Mobility.apply 同步寫進 C.F", () => {
    expect(Mobility.validate(tuning)).toEqual([]);
    expect(tuning.trackA.dash).toMatchObject({
      startupFreezeMs: 25,
      endCarryRatio: 0.55,
      gravityMult: 0,
      jumpBoost: 1.25,
    });
    expect(Mobility.dashStartupSec()).toBeCloseTo(0.025, 9);
    expect(Mobility.dashGravityMult()).toBe(0);
    const t = clone(tuning);
    delete t.trackA.dash.jumpBoost;
    expect(Mobility.validate(t)).toEqual(["缺數值 trackA.dash.jumpBoost"]);
  });

  it("水平與斜下衝刺可觸發超級跳取消（1.25x 水平加速＋安全速度閥＋推進氣浪）；向上衝刺不觸發超級跳", () => {
    const rings = [], dusts = [], whooshes = [], states = [];
    const mkFighter = (o = {}) => ({
      x: 500, y: 1000, vx: 1200, vy: 0, facing: 1, onGround: true, coyote: 0, airJumps: 1,
      dashDir: 1, dashVecY: 0, dashAir: false, dashStartup: 0, dashT: 0.1,
      setState: s => states.push(s),
      g: {
        fx: { ring: (...a) => rings.push(a) },
        dustFX: (...a) => dusts.push(a),
        sfx: { whoosh: p => whooshes.push(p) },
      },
      ...o,
    });

    const f1 = mkFighter({ vx: 1200, dashDir: 1, dashVecY: 0 });
    expect(Mobility.canWavedash(f1)).toBe(true);
    expect(Mobility.wavedashJump(f1)).toBe(true);
    expect(f1.vx).toBeCloseTo(1500, 9); // 1200 * 1.25
    expect(f1.vy).toBeCloseTo(-C.F.JUMP * tuning.trackA.dash.jumpBoostVyScale, 9);
    expect(f1.onGround).toBe(false);
    expect(f1.jumpCutArmed).toBe(true);
    expect(rings.length).toBe(1);
    expect(dusts.length).toBe(1);
    expect(whooshes.length).toBe(1);

    // 速度上限受安全速度閥 jumpBoostMaxVx 保護
    const fCap = mkFighter({ vx: 2000, dashDir: 1, dashVecY: 0 });
    Mobility.wavedashJump(fCap);
    expect(fCap.vx).toBe(tuning.trackA.dash.jumpBoostMaxVx);

    // 斜下衝刺可觸發超級跳；向上衝刺不行
    expect(Mobility.canWavedash(mkFighter({ dashDir: 1, dashVecY: Math.SQRT1_2, dashAir: true }))).toBe(true);
    expect(Mobility.canWavedash(mkFighter({ dashDir: 1, dashVecY: -Math.SQRT1_2, dashAir: true }))).toBe(false);
  });

  it("地面衝刺結束放開按鍵依 endCarryRatio（0.55）保留慣性，按著衝刺＋方向無縫接奔跑", () => {
    const s1 = [];
    const fIdle = { onGround: true, vx: 1000, vy: 0, c: { held: () => false, dirX: () => 0 }, setState: s => s1.push(s) };
    Mobility.dashEnd(fIdle);
    expect(s1).toEqual(["idle"]);
    expect(fIdle.vx).toBeCloseTo(550, 9);

    const s2 = [];
    const fRun = { onGround: true, vx: 1890, vy: 0, c: { held: a => a === "dash", dirX: () => 1 }, setState: s => s2.push(s) };
    Mobility.dashEnd(fRun);
    expect(s2).toEqual(["run"]);
    expect(fRun.vx).toBe(C.F.RUN);
  });
});

describe("Step 4｜O4 五層打擊回饋感系統（JUICE_CONFIG）", () => {
  it("五層設定齊全且驗證嚴格，並保留 classicShake: true 預設相容", () => {
    expect(Juice.validate(tuning)).toEqual([]);
    expect(Juice.classic()).toBe(true);
    const t = clone(tuning);
    delete t.trackA.juice.camera.microZoomEnabled;
    delete t.trackA.juice.audio.vacuumSec;
    expect(Juice.validate(t)).toEqual([
      "缺開關 trackA.juice.camera.microZoomEnabled",
      "缺數值 trackA.juice.audio.vacuumSec",
    ]);
  });

  it("Layer 1 鏡頭：方向性衝擊偏移、高速飛行預判、重擊／滿蓄微推鏡（不蓋掉 OVERDRIVE 拉遠）", () => {
    const g = {
      W: 1280, H: 720, viewH: 720,
      settings: { shake: 1 },
      world: { W: 6400, H: 1760 },
      fighters: [
        { x: 2000, y: 1200, h: 88, vx: 0, vy: 0, launched: false },
        { x: 2200, y: 1200, h: 88, vx: 2000, vy: -400, launched: true },
      ],
    };
    const cam = new Camera(g);
    cam.snap();
    const baseView = cam.view();

    // 飛行預判（look-ahead）往飛行方向偏移
    const tOn = cam.target();
    get("JUICE_CONFIG").camera.lookAheadEnabled = false;
    const tOff = cam.target();
    expect(tOn.x).toBeGreaterThan(tOff.x + 100);
    get("JUICE_CONFIG").camera.lookAheadEnabled = true;

    // 方向性衝擊偏移
    cam.kick(1, 0, 1);
    expect(cam.kickX).toBeCloseTo(tuning.trackA.juice.camera.directionalKickPx, 9);
    const kickedView = cam.view();
    expect(kickedView.cx).toBeGreaterThan(baseView.cx);
    cam.update(0.2);
    expect(Math.abs(cam.kickX)).toBeLessThan(tuning.trackA.juice.camera.directionalKickPx * 0.2);

    // 微推鏡 6% / 10%
    expect(Juice.microZoomFor(6, true).amount).toBeCloseTo(0.06, 9);
    expect(Juice.microZoomFor(16, true).amount).toBeCloseTo(0.10, 9);
    cam.microZoom(0.10, 0.12);
    expect(cam.view().scale).toBeGreaterThan(baseView.scale * 1.05);

    // 不覆蓋 TRUE OVERDRIVE 拉遠
    cam.mz = 0; cam.mzT = 0;
    cam.zoomPulse(0.82, 0.45);
    cam.microZoom(0.10, 0.12);
    expect(cam.mzT).toBe(0);
  });

  it("Layer 2／3／4：>= 10 幀頓幀後微慢動作；>= 14 幀黑白抽幀＋0.1 秒真空抽音", () => {
    expect(Juice.postSlowFor(5)).toBe(null);
    expect(Juice.postSlowFor(10)).toEqual({ scale: 0.45, sec: 0.07 });
    expect(Juice.impactFrameFor(10)).toBe(null);
    expect(Juice.impactFrameFor(14)).toEqual({ dur: 3 / 60, power: 3 });
    expect(Juice.vacuumFor(10)).toBe(null);
    expect(Juice.vacuumFor(16)).toEqual({ sec: 0.1, duckGain: 0.03 });

    const sfx = new Sfx();
    expect(sfx.vacuum(0.1, 0.03, 0.25)).toBe(true);
    expect(sfx.lastVacuum).toEqual({ sec: 0.1, duckGain: 0.03, releaseDelay: 0.25 });
    get("JUICE_CONFIG").audio.vacuumEnabled = false;
    expect(sfx.vacuum(0.1, 0.03, 0.25)).toBe(false);
  });

  it("Layer 5 微回饋開關可獨立控制", () => {
    expect(Juice.micro("dashRingEnabled")).toBe(true);
    expect(Juice.micro("chargeFlashEnabled")).toBe(true);
    get("JUICE_CONFIG").microFeedback.enabled = false;
    expect(Juice.micro("dashRingEnabled")).toBe(false);
    expect(Juice.micro("chargeFlashEnabled")).toBe(false);
  });
});
