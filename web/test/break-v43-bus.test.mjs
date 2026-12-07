// 斷界之拳 V4.3：EventBus（src/core/event-bus.js）與調校檔載入（src/core/tuning.js）的單元測試
// 跟瀏覽器一樣當一般 <script> 依序執行在同一個全域：contracts → event-bus → tuning
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = f => readFileSync(new URL(`../public/break/src/core/${f}`, import.meta.url), "utf8");
const tuningJson = readFileSync(new URL("../public/break/config/v44-master-tuning.json", import.meta.url), "utf8");

function load({ fetchImpl } = {}) {
  const errors = [];
  const ctx = vm.createContext({ console: { error: (...a) => errors.push(a.map(String).join(" ")), log() {} }, fetch: fetchImpl });
  for (const f of ["contracts.js", "v44-master-contract.js", "event-bus.js", "tuning.js"]) vm.runInContext(src(f), ctx, { filename: f });
  // class／let／const 宣告在全域詞法範圍，不是 ctx 的屬性，要在同一個環境裡取出來
  return { ctx, errors, V43C: ctx.V43C, EventBus: vm.runInContext("EventBus", ctx), Tuning: vm.runInContext("Tuning", ctx), TUNE: () => vm.runInContext("TUNE", ctx) };
}
const impact = V43C => V43C.make.impact({ sourceId: 0, entityId: 1, position: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, baseForce: 900, inheritedSpeed: 0, penetration: 1, hitstopFrames: 3, cameraImpulse: { x: 0.2, y: 0 }, battleMomentum: 0 });

describe("EventBus", () => {
  it("訂閱、派發、取消訂閱", () => {
    const { V43C, EventBus } = load(); const bus = new EventBus(), got = [];
    const off = bus.on("IMPACT_EVENT", p => got.push(p.baseForce));
    expect(bus.emit("IMPACT_EVENT", impact(V43C))).toBe(true);
    off();
    expect(bus.emit("IMPACT_EVENT", impact(V43C))).toBe(true);
    expect(got).toEqual([900]);
    expect(bus.count.IMPACT_EVENT).toBe(2);
    expect(bus.listeners("IMPACT_EVENT")).toBe(0);
  });

  it("不認識的事件：訂閱直接丟錯，派發被擋下並記錄", () => {
    const { EventBus, errors } = load(); const bus = new EventBus();
    expect(() => bus.on("BUILDING_FELL", () => {})).toThrow(/沒有這個事件/);
    expect(bus.emit("BUILDING_FELL", {})).toBe(false);
    expect(bus.problems).toHaveLength(1);
    expect(errors.length).toBe(1);
  });

  it("內容不合合約就不送出，監聽者不會收到壞資料", () => {
    const { EventBus } = load(); const bus = new EventBus(), fn = vi.fn();
    bus.on("CHARGE_TICK", fn);
    expect(bus.emit("CHARGE_TICK", { sourceId: 0, chargeLevel: 3, battleMomentum: 0, position: { x: 0, y: 0 } })).toBe(false);
    expect(fn).not.toHaveBeenCalled();
    expect(bus.problems[0]).toContain("chargeLevel");
  });

  it("Track B 發的事件內容有問題：記錄下來但照樣送出，不擋場景內部流程", () => {
    const { EventBus } = load(); const bus = new EventBus(), fn = vi.fn();
    bus.on("SUMMON_REJECTED", fn);
    expect(bus.emit("SUMMON_REJECTED", { requestId: "x", reason: "TOO_TALL" })).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(bus.problems).toEqual(["SUMMON_REJECTED.reason 不合法（TOO_TALL）"]);
  });

  it("Track B 實際送出的事件形狀都能通過（含 requestId 是 undefined 的情況）", () => {
    const { EventBus } = load(); const bus = new EventBus();
    bus.emit("BLOCK_INVALIDATED", { hostBlockId: 4, revision: 2 });
    bus.emit("BLOCK_BROKEN", { block: { id: 4 }, event: {}, collapsed: false });
    bus.emit("WALL_COLLISION_RESOLVED", { eventId: undefined, entityId: undefined, kind: "STOP", kineticEnergy: 0, velocity: { x: 0, y: 0 } });
    bus.emit("ENTITY_IMPULSE_REQUEST", { entityId: 1, velocity: { x: 0, y: -900 }, reason: "SUMMON_PLATFORM" });
    bus.emit("SUMMON_ACCEPTED", { requestId: undefined, sourceId: 1, summonId: "summon-1" });
    bus.emit("DEBRIS_CONTACT", { entityId: 1, debrisId: 3, sourceId: undefined, position: { x: 1, y: 1 }, direction: { x: 1, y: 0 }, baseForce: 40 });
    bus.emit("DEBRIS_SHATTERED", { debrisId: 3, position: { x: 1, y: 1 } });
    bus.emit("DEBRIS_LANDED", { position: { x: 1, y: 1 }, direction: { x: 0, y: -1 }, baseForce: 60 });
    expect(bus.problems).toEqual([]);
    expect(Object.values(bus.count).reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("一個監聽者出錯不影響其他監聽者，也不會讓派發的一方炸掉", () => {
    const { V43C, EventBus } = load(); const bus = new EventBus(), after = vi.fn();
    bus.on("IMPACT_EVENT", () => { throw new Error("特效壞了"); });
    bus.on("IMPACT_EVENT", after);
    expect(() => bus.emit("IMPACT_EVENT", impact(V43C))).not.toThrow();
    expect(after).toHaveBeenCalledTimes(1);
    expect(bus.errors).toHaveLength(1);
  });

  it("監聽者在回呼中取消訂閱，同一輪的其他監聽者照樣收到", () => {
    const { V43C, EventBus } = load(); const bus = new EventBus(), order = [];
    const offA = bus.on("IMPACT_EVENT", () => { order.push("A"); offA(); });
    bus.on("IMPACT_EVENT", () => order.push("B"));
    bus.emit("IMPACT_EVENT", impact(V43C)); bus.emit("IMPACT_EVENT", impact(V43C));
    expect(order).toEqual(["A", "B", "B"]);
  });

  it("事件互相觸發超過深度上限會被擋下，不會無窮迴圈", () => {
    const { V43C, EventBus } = load(); const bus = new EventBus({ maxDepth: 4 }); let n = 0;
    bus.on("IMPACT_EVENT", () => { n++; bus.emit("IMPACT_EVENT", impact(V43C)); });
    bus.emit("IMPACT_EVENT", impact(V43C));
    expect(n).toBe(4);
    expect(bus.problems.some(p => p.includes("超過 4 層"))).toBe(true);
    expect(bus.depth).toBe(0);
  });
});

describe("調校檔載入", () => {
  it("讀到正確的檔案：全域 TUNE 有值且整份凍結", async () => {
    const { Tuning, TUNE } = load({ fetchImpl: async () => ({ ok: true, json: async () => JSON.parse(tuningJson) }) });
    expect(TUNE()).toBe(null);
    const t = await Tuning.load();
    expect(TUNE()).toBe(t);
    expect(t.mobility.inputBufferMs).toBe(135);
    expect(Object.isFrozen(t) && Object.isFrozen(t.impact)).toBe(true);
  });

  it("少鍵、版本錯、HTTP 失敗、不是 JSON：一律不開打並說明原因", async () => {
    const broken = JSON.parse(tuningJson); delete broken.impact.hitstopFrames;
    await expect(load({ fetchImpl: async () => ({ ok: true, json: async () => broken }) }).Tuning.load()).rejects.toThrow(/impact\.hitstopFrames/);
    await expect(load({ fetchImpl: async () => ({ ok: true, json: async () => ({ ...JSON.parse(tuningJson), version: "V4.2" }) }) }).Tuning.load()).rejects.toThrow(/version/);
    await expect(load({ fetchImpl: async () => ({ ok: false, status: 404 }) }).Tuning.load()).rejects.toThrow(/HTTP 404/);
    await expect(load({ fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError("Unexpected token"); } }) }).Tuning.load()).rejects.toThrow(/不是合法的 JSON/);
    const env = load({ fetchImpl: async () => ({ ok: false, status: 500 }) });
    await expect(env.Tuning.load()).rejects.toThrow();
    expect(env.TUNE()).toBe(null);
  });
});
