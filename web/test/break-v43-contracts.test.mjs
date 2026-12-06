// 斷界之拳 V4.3：共用合約（src/core/contracts.js）與調校檔（config/v43-tuning.json）的單元測試
// 只驗合約本身：事件名稱、必要欄位、建構函式、驗證器、狀態優先權表、調校檔鍵值齊全
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// 跟瀏覽器一樣當一般 <script> 執行：在獨立的全域環境跑一次，取出它掛上的 V43C
const sandbox = {};
vm.runInNewContext(readFileSync(new URL("../public/break/src/core/contracts.js", import.meta.url), "utf8"), sandbox, { filename: "contracts.js" });
const V43C = sandbox.V43C;
const tuning = JSON.parse(readFileSync(new URL("../public/break/config/v43-tuning.json", import.meta.url), "utf8"));

describe("事件合約", () => {
  it("六個事件都有欄位定義", () => {
    expect(Object.keys(V43C.EVENTS).sort()).toEqual(Object.keys(V43C.PAYLOAD_FIELDS).sort());
  });

  it("IMPACT_EVENT 建出來的內容通過驗證，方向會被正規化", () => {
    const e = V43C.make.impact({ sourceId: 0, targetId: 1, direction: { x: 3, y: -4 }, baseForce: 1800, inheritedSpeed: 400, penetration: 2, hitstopFrames: 8, cameraImpulse: { x: 0.4, y: -0.2 }, battleMomentum: 40 });
    expect(V43C.validate("IMPACT_EVENT", e)).toEqual([]);
    expect(e.direction.x).toBeCloseTo(0.6); expect(e.direction.y).toBeCloseTo(-0.8);
    expect(Object.isFrozen(e)).toBe(true);
  });

  it("缺欄位、型別錯、超出範圍都會被抓到", () => {
    expect(V43C.validate("IMPACT_EVENT", { sourceId: 0 }).length).toBeGreaterThan(5);
    const bad = V43C.make.chargeTick({ actorId: 0, chargeLevel: 1.4, position: { x: 0, y: 0 } });
    expect(V43C.validate("CHARGE_TICK", bad)).toEqual(["CHARGE_TICK.chargeLevel 超出範圍（1.4）"]);
    expect(V43C.validate("NOPE", {})).toEqual(["未知事件 NOPE"]);
  });

  it("SUMMON_REQUEST 只接受三種類型與 ±1 朝向", () => {
    const ok = V43C.make.summonRequest({ actorId: 1, type: V43C.SUMMON_TYPES.PLATFORM_AIR, origin: { x: 10, y: 20 }, facing: -1 });
    expect(V43C.validate("SUMMON_REQUEST", ok)).toEqual([]);
    expect(V43C.validate("SUMMON_REQUEST", { ...ok, type: "TOWER" })).toHaveLength(1);
    expect(V43C.validate("SUMMON_REQUEST", { ...ok, facing: 0 })).toHaveLength(1);
  });

  it("其他事件的建構結果都合格", () => {
    expect(V43C.validate("CHARGE_BROKEN", V43C.make.chargeBroken({ actorId: 0, position: { x: 1, y: 2 } }))).toEqual([]);
    expect(V43C.validate("GRAB_DRAG_SCRAPE", V43C.make.grabDragScrape({ actorId: 0, victimId: 1, contactPoint: { x: 5, y: 6 }, normal: { x: -2, y: 0 }, speed: 900 }))).toEqual([]);
    expect(V43C.validate("CLASH_SHOCKWAVE", V43C.make.clashShockwave({ center: { x: 0, y: 0 }, totalForce: 4200 }))).toEqual([]);
  });
});

describe("ResolveWallCollision 回傳值", () => {
  it("三種結果各自要附的欄位", () => {
    expect(V43C.validateWall(V43C.wall.penetrate(640))).toEqual([]);
    expect(V43C.validateWall(V43C.wall.bounce())).toEqual([]);
    expect(V43C.validateWall(V43C.wall.embed("b-12"))).toEqual([]);
    expect(V43C.validateWall({ result: "PENETRATE" })).toHaveLength(1);
    expect(V43C.validateWall({ result: "EMBED" })).toHaveLength(1);
    expect(V43C.validateWall({ result: "MELT" })).toHaveLength(1);
  });
});

describe("雙層狀態機優先權表", () => {
  it("規格列的 26 個主狀態都在，層級正確", () => {
    const T = V43C.STATE_TIER;
    for (const s of ["ClashFreeze", "Grabbed", "WallEmbedded"]) expect(T[s]).toBe(0);
    for (const s of ["Hitstun", "LaunchFly", "ChargeBroken", "Knockdown", "ClashRecoil"]) expect(T[s]).toBe(1);
    for (const s of ["GrabStartup", "CarryOpponent", "CarryDashDrag", "Guard", "Dodge"]) expect(T[s]).toBe(2);
    for (const s of ["ChargeHold", "AttackNormal", "AttackHeavy", "AttackDiveSmash", "ThrowRelease"]) expect(T[s]).toBe(3);
    for (const s of ["Idle", "Run", "Jump", "DoubleJump", "WallSlide", "WallJump", "AirFall", "Dash"]) expect(T[s]).toBe(4);
  });

  it("正交子系統不在主狀態裡", () => {
    for (const s of ["Hitstop", "InputBuffer", "BattleMomentum", "DebrisCarrySlot"]) expect(V43C.STATE_TIER[s]).toBeUndefined();
  });
});

describe("config/v43-tuning.json", () => {
  it("版本與全部必要數值齊全", () => {
    expect(V43C.validateTuning(tuning)).toEqual([]);
  });

  it("少一個鍵就會被擋下", () => {
    const t = JSON.parse(JSON.stringify(tuning)); delete t.clash.freezeDurationSec;
    expect(V43C.validateTuning(t)).toEqual(["缺數值 clash.freezeDurationSec"]);
  });

  it("數值跟製作人給的版本一致", () => {
    expect(tuning.mobility.inputBufferMs).toBe(135);
    expect(tuning.chargeAndGrab.carryDurationSec).toBe(1.2);
    expect(tuning.chargeAndGrab.carryExtendedDurationSec).toBe(1.5);
    expect(tuning.chargeAndGrab.wallEmbedMaxSec).toBe(0.75);
    expect(tuning.clash.freezeDurationSec).toBe(0.35);
  });
});
