// 斷界之拳 V4.3：共用合約（src/core/contracts.js）與調校檔（config/v43-tuning.json）的單元測試
// 只驗合約本身：事件名稱、必要欄位、建構函式、驗證器、狀態優先權表、調校檔鍵值齊全
// 合約第 2 版：欄位名稱對齊 Track B 的 src/world/CONTRACT.md（battleMomentum／chargeLevel 為 0～1）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// 跟瀏覽器一樣當一般 <script> 執行：在獨立的全域環境跑一次，取出它掛上的 V43C
const sandbox = {};
vm.runInNewContext(readFileSync(new URL("../public/break/src/core/contracts.js", import.meta.url), "utf8"), sandbox, { filename: "contracts.js" });
const V43C = sandbox.V43C;
const tuning = JSON.parse(readFileSync(new URL("../public/break/config/v43-tuning.json", import.meta.url), "utf8"));

describe("事件合約", () => {
  it("Track A 發的 7 種＋Track B 發的 10 種事件都有欄位定義與來源", () => {
    expect(Object.keys(V43C.EVENTS)).toHaveLength(7);
    expect(Object.keys(V43C.SCENE_EVENTS)).toHaveLength(10);
    expect(Object.keys(V43C.ALL_EVENTS).sort()).toEqual(Object.keys(V43C.PAYLOAD_FIELDS).sort());
    for (const k of Object.keys(V43C.EVENTS)) expect(V43C.EVENT_ORIGIN[k]).toBe("A");
    for (const k of Object.keys(V43C.SCENE_EVENTS)) expect(V43C.EVENT_ORIGIN[k]).toBe("B");
  });

  it("IMPACT_EVENT 建出來的內容通過驗證，方向會被正規化", () => {
    const e = V43C.make.impact({ eventId: "A-1", sourceId: 0, entityId: 1, position: { x: 10, y: 20 }, direction: { x: 3, y: -4 }, baseForce: 1800, inheritedSpeed: 400, penetration: 2, hitstopFrames: 8, cameraImpulse: { x: 0.4, y: -0.2 }, battleMomentum: 0.4 });
    expect(V43C.validate("IMPACT_EVENT", e)).toEqual([]);
    expect(e.direction.x).toBeCloseTo(0.6); expect(e.direction.y).toBeCloseTo(-0.8);
    expect(Object.isFrozen(e)).toBe(true);
    // Track A 送出的一律附上選填欄位
    for (const k of V43C.OPTIONAL_FIELDS.IMPACT_EVENT) expect(k in e).toBe(true);
    // Track B 自己的 mock／測試只送四個必要欄位也合格
    expect(V43C.validate("IMPACT_EVENT", { sourceId: "p1", position: { x: 1, y: 2 }, direction: { x: 1, y: 0 }, baseForce: 900 })).toEqual([]);
    // 方向是零向量時不會變成 NaN
    expect(V43C.make.impact({ sourceId: 0, position: { x: 0, y: 0 }, direction: { x: 0, y: 0 }, baseForce: 1 }).direction).toEqual({ x: 1, y: 0 });
  });

  it("缺欄位、型別錯、超出範圍都會被抓到", () => {
    expect(V43C.validate("IMPACT_EVENT", { sourceId: 0 })).toEqual(["IMPACT_EVENT 缺欄位 position", "IMPACT_EVENT 缺欄位 direction", "IMPACT_EVENT 缺欄位 baseForce"]);
    const bad = V43C.make.chargeTick({ sourceId: 0, chargeLevel: 1.4, position: { x: 0, y: 0 } });
    expect(V43C.validate("CHARGE_TICK", bad)).toEqual(["CHARGE_TICK.chargeLevel 超出範圍（1.4）"]);
    // 戰勢在事件裡是 0～1：還用 0～100 送就會被抓
    expect(V43C.validate("CHARGE_TICK", V43C.make.chargeTick({ sourceId: 0, chargeLevel: 0.5, battleMomentum: 40, position: { x: 0, y: 0 } }))).toEqual(["CHARGE_TICK.battleMomentum 超出範圍（40）"]);
    expect(V43C.validate("IMPACT_EVENT", { sourceId: 0, position: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, baseForce: 1, battleMomentum: 40 })).toEqual(["IMPACT_EVENT.battleMomentum 超出範圍（40）"]);
    expect(V43C.validate("NOPE", {})).toEqual(["未知事件 NOPE"]);
  });

  it("SUMMON_REQUEST 只接受三種類型", () => {
    const ok = V43C.make.summonRequest({ sourceId: 1, kind: V43C.SUMMON_TYPES.PLATFORM_AIR, requestId: "A-summon-1" });
    expect(V43C.validate("SUMMON_REQUEST", ok)).toEqual([]);
    expect(V43C.validate("SUMMON_REQUEST", { ...ok, kind: "TOWER" })).toEqual(["SUMMON_REQUEST.kind 不合法（TOWER）"]);
    expect(V43C.validate("SUMMON_REQUEST", { sourceId: 1 })).toEqual(["SUMMON_REQUEST 缺欄位 kind"]);
  });

  it("其他事件的建構結果都合格", () => {
    expect(V43C.validate("CHARGE_BROKEN", V43C.make.chargeBroken({ sourceId: 0, position: { x: 1, y: 2 } }))).toEqual([]);
    expect(V43C.validate("CHARGE_BROKEN", V43C.make.chargeBroken({ sourceId: 0 }))).toEqual([]);
    const scrape = V43C.make.grabDragScrape({ sourceId: 0, entityId: 1, position: { x: 5, y: 6 }, direction: { x: -2, y: 0 }, dt: 1 / 120, speed: 900 });
    expect(V43C.validate("GRAB_DRAG_SCRAPE", scrape)).toEqual([]);
    expect(scrape.direction).toEqual({ x: -1, y: 0 });
    expect(V43C.validate("CLASH_SHOCKWAVE", V43C.make.clashShockwave({ position: { x: 0, y: 0 }, totalForce: 4200 }))).toEqual([]);
    expect(V43C.validate("DEBRIS_STRIKE", V43C.make.debrisStrike({ sourceId: 0, debrisId: 7, direction: { x: 0, y: -3 }, baseForce: 800 }))).toEqual([]);
  });
});

describe("ResolveWallCollision 回傳值", () => {
  it("五種結果各自要附的欄位（格式同 Track B 的 Destruction.ResolveWallCollision）", () => {
    expect(V43C.validateWall(V43C.wall.clear(900, { x: 300, y: 0 }))).toEqual([]);
    expect(V43C.validateWall(V43C.wall.stop())).toEqual([]);
    expect(V43C.validateWall(V43C.wall.penetrate(12, 640, { x: 400, y: 0 }))).toEqual([]);
    expect(V43C.validateWall(V43C.wall.bounce(12, 640, { x: -200, y: 0 }))).toEqual([]);
    expect(V43C.validateWall(V43C.wall.embed(12, 3, 0.75))).toEqual([]);
    expect(V43C.validateWall({ kind: "PENETRATE", kineticEnergy: 1, velocity: { x: 0, y: 0 } })).toEqual(["PENETRATE 要附 hostBlockId"]);
    expect(V43C.validateWall({ kind: "EMBED", hostBlockId: 1, kineticEnergy: 0, velocity: { x: 0, y: 0 } })).toEqual(["EMBED 要附 maxDuration（秒）", "EMBED 要附 revision"]);
    expect(V43C.validateWall({ kind: "STOP" })).toHaveLength(2);
    expect(V43C.validateWall({ kind: "MELT" })).toHaveLength(1);
    expect(V43C.validateWall({ result: "BOUNCE" })).toHaveLength(1);   // 第 1 版的欄位名稱已經不收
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
