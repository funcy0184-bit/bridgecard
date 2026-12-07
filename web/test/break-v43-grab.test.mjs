// 斷界之拳 V4.3：物理抓投（src/combat/grab.js）單元測試——數值來源、E 仲裁、安全射線、解綁、心跳、嵌牆宿主
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
function load() {
  const ctx = vm.createContext({ console: { error() {}, log() {} } });
  for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
    "src/character/state-machine.js", "src/combat/grab.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), Grab: get("Grab"), CARRY: get("CARRY_STATES"), Tuning: get("Tuning"), StateMachine: get("StateMachine"), HOOKS: get("FIGHTER_STATE_HOOKS"), EventBus: get("EventBus"), V43C: ctx.V43C };
}
const { C, Grab, CARRY, Tuning, StateMachine, HOOKS, EventBus, V43C } = load();

// 小地圖：solid(c, r) 決定哪些格子是實心
const world = solid => ({ solidCell: (c, r) => solid(c, r), mat: new Proxy({}, { get: (_, i) => (solid(Number(i) % C.COLS, Math.floor(Number(i) / C.COLS)) ? 1 : 0) }) });
const ground = (c, r) => r >= 100;
// 有狀態機的角色替身（hook 與 Fighter 同一套）
function fighter(idx, g, extra = {}) {
  const f = { idx, g, x: 1000, y: 1600, w: C.F.W, h: C.F.H, vx: 0, vy: 0, facing: 1, ko: false, grabbedBy: null, grabTarget: null, grabDrag: false, grabSafe: 0, ghost: false, _st: "idle", ...extra };
  f.sm = new StateMachine({ hooks: HOOKS, owner: f });
  Object.defineProperty(f, "state", { get() { return this._st; } });
  f.setState = (s, why = "self") => { const p = s === "held" ? "Grabbed" : s === "air" ? "AirFall" : s === "embedded" ? "WallEmbedded" : f.grabTarget ? "CarryOpponent" : "Idle";
    return f.sm.TryChangeState(p, V43C.STATE_TIER[p], { reason: why, apply: () => { f._st = s; } }); };
  f.syncState = () => { if (f.sm.busy) return; const p = f.grabTarget ? "CarryOpponent" : f._st === "held" ? "Grabbed" : f._st === "air" ? "AirFall" : "Idle"; if (p !== f.sm.state) f.sm.TryChangeState(p, V43C.STATE_TIER[p], { reason: "self" }); };
  // 跟 Fighter.releaseGrab 一樣：平常＝請狀態機離開攜帶；切換中（Carry exit）才解綁
  f.releaseGrab = () => { if (!f.grabTarget) return; if (!f.sm.busy && CARRY.has(f.sm.state)) f.sm.TryChangeState("Idle", 4, { reason: "self" }); if (f.grabTarget) Grab.unbind(f); };
  return f;
}
function pair(solid = ground) {
  const g = { time: 10, world: world(solid), bus: new EventBus() };
  const a = fighter(0, g), b = fighter(1, g, { x: 1036, facing: -1 });
  a.grabTarget = b; b.grabbedBy = a; b.setState("held", "external"); a.syncState();
  return { g, a, b };
}

describe("數值全部來自調校檔", () => {
  it("啟動 5 幀、攜帶 1.2／破防與拉牆 1.5 秒、免疫 0.5 秒、嵌牆上限 0.75 秒", () => {
    expect(Grab.startupSec()).toBeCloseTo(5 / 60);
    expect(Grab.carrySec("idle")).toBe(1.2);
    for (const s of ["block", "blockstun", "parry", "embedded"]) expect(Grab.carrySec(s)).toBe(1.5);
    expect(Grab.immunitySec()).toBe(0.5);
    expect(Grab.embedMaxSec()).toBe(0.75);
  });
  it("trackA.grab 少一個鍵就不開打", () => {
    expect(Grab.validate(tuning)).toEqual([]);
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.grab.rayStepPx;
    expect(Grab.validate(t)).toEqual(["缺數值 trackA.grab.rayStepPx"]);
    expect(() => Tuning.use(t)).toThrow(/trackA\.grab\.rayStepPx/);
    Tuning.use(tuning);
  });
});

describe("E 仲裁：抓人", () => {
  const g = { time: 10 };
  const h = { g, x: 0, y: 0 };
  const o = (x, state, extra = {}) => ({ g, x, y: 0, ko: false, grabbedBy: null, grabSafe: 0, sm: { state }, ...extra });
  it("倒地、已被抓、抓取免疫中、超出範圍都不抓", () => {
    expect(Grab.grabbable(h, o(30, "Idle"))).toBe(true);
    expect(Grab.grabbable(h, o(30, "Idle", { ko: true }))).toBe(false);
    expect(Grab.grabbable(h, o(30, "Idle", { grabbedBy: {} }))).toBe(false);
    expect(Grab.grabbable(h, o(30, "Idle", { grabSafe: 10.2 }))).toBe(false);
    expect(Grab.grabbable(h, o(C.IMPACT.GRAB_RANGE + 1, "Idle"))).toBe(false);
    expect(Grab.grabbable(h, h)).toBe(false);
  });
  it("優先抓防禦／受擊／嵌牆中的，其次最近的", () => {
    const near = o(10, "Idle"), guard = o(50, "Guard"), far = o(60, "Run");
    expect(Grab.pick(h, [near, far])).toBe(near);
    expect(Grab.pick(h, [near, guard, far])).toBe(guard);
    expect(Grab.pick(h, [o(20, "WallEmbedded"), o(5, "Hitstun")]).x).toBe(5);
    expect(Grab.pick(h, [o(500, "Guard")])).toBe(null);
  });
});

describe("鐵律 2：安全射線", () => {
  const h = (w, x = 1000) => ({ g: { world: w }, x, y: 1600, facing: 1 });
  const v = { w: C.F.W, h: C.F.H };
  it("沒有牆：放在錨點", () => {
    const p = Grab.safeReleasePoint(h(world(ground)), v);
    expect(p).toEqual({ x: 1000 + tuning.trackA.grab.anchorX, y: 1600 - tuning.trackA.grab.anchorY, blocked: false });
  });
  it("錨點在牆裡：停在牆前最後一個空的位置，碰撞盒不碰牆", () => {
    const wallCol = Math.ceil((1000 + C.F.W / 2 + 1) / C.CELL), w = world((c, r) => r >= 100 || c >= wallCol);
    const p = Grab.safeReleasePoint(h(w), v);
    expect(p.blocked).toBe(true);
    expect(p.x + C.F.W / 2).toBeLessThanOrEqual(wallCol * C.CELL);
    expect(Grab.boxClear(w, p.x, p.y, v.w, v.h)).toBe(true);
    expect(p.x).toBeGreaterThan(1000);           // 有往前走，不是直接退回原地
  });
  it("不會穿過薄牆跑到另一邊", () => {
    const wallCol = Math.ceil((1000 + C.F.W / 2 + 1) / C.CELL), w = world((c, r) => r >= 100 || c === wallCol);
    const p = Grab.safeReleasePoint(h(w), v);
    expect(p.x + C.F.W / 2).toBeLessThanOrEqual(wallCol * C.CELL);
  });
  it("放人：錨點那頭有牆，速度改成背離牆面", () => {
    const wallCol = Math.ceil((1000 + C.F.W / 2 + 1) / C.CELL), w = world((c, r) => r >= 100 || c >= wallCol);
    const victim = { ...v, x: 0, y: 0, vx: 0, vy: 0, onGround: true };
    Grab.place(victim, h(w));
    expect(victim.vx).toBe(-tuning.trackA.grab.releaseVx);
    expect(victim.vy).toBe(tuning.trackA.grab.releaseVy);
    expect(victim.onGround).toBe(false);
  });
});

describe("鐵律 1＋3：解綁只在 Carry exit、雙向心跳", () => {
  it("被抓：碰撞關掉；持有者自己放手 → Carry exit 解綁、對方 Grabbed 自己結束、碰撞打開", () => {
    const { a, b, g } = pair();
    expect([a.sm.state, b.sm.state, b.ghost]).toEqual(["CarryOpponent", "Grabbed", true]);
    a.releaseGrab();
    expect([a.grabTarget, b.grabbedBy, b.ghost, a.sm.state, b.sm.state]).toEqual([null, null, false, "Idle", "AirFall"]);
    expect(b.grabSafe).toBeCloseTo(g.time + 0.5);
    const exits = a.sm.history.filter(e => e.from === "CarryOpponent");
    expect(exits).toHaveLength(1);
  });
  it("持有者被打（外部打斷 Carry）：一樣在 exit 解綁", () => {
    const { a, b } = pair();
    expect(a.sm.TryChangeState("Hitstun")).toBe(true);
    expect([a.grabTarget, b.grabbedBy, b.sm.state, b.ghost]).toEqual([null, null, "AirFall", false]);
  });
  it("被抓者被強制帶離 Grabbed：請持有者離開攜帶，雙方乾淨", () => {
    const { a, b } = pair();
    b.sm.TryChangeState("Idle", 4, { reason: "force" });
    expect([a.grabTarget, b.grabbedBy, a.sm.state, b.sm.state, b.ghost]).toEqual([null, null, "Idle", "Idle", false]);
  });
  it("心跳：合法被抓回傳 true；持有者引用壞掉 → 被抓者自己脫離", () => {
    const { a, b } = pair();
    expect(Grab.heartbeat(b)).toBe(true);
    a.grabTarget = null; a.syncState();
    expect(Grab.heartbeat(b)).toBe(false);
    expect([b.grabbedBy, b.sm.state, b.ghost]).toEqual([null, "AirFall", false]);
  });
  it("心跳：被抓者引用壞掉 → 持有者放手、被抓者也離開 Grabbed", () => {
    const { a, b } = pair();
    b.grabbedBy = null;
    expect(Grab.heartbeat(a)).toBe(false);
    expect([a.grabTarget, a.sm.state, b.sm.state, b.ghost]).toEqual([null, "Idle", "AirFall", false]);
  });
  it("心跳：沒有持有者卻還在 Grabbed／held → 自己脫離", () => {
    const g = { time: 0, world: world(ground) }, f = fighter(0, g);
    f.setState("held", "external");
    expect(f.sm.state).toBe("Grabbed");
    expect(Grab.heartbeat(f)).toBe(false);
    expect([f.sm.state, f.state]).toEqual(["AirFall", "air"]);
  });
});

describe("鐵律 4：嵌牆宿主", () => {
  const embedded = () => {
    const g = { time: 0, world: world((c, r) => r >= 100 || c === 70), bus: new EventBus() }, f = fighter(0, g);
    g.bus.on("BLOCK_INVALIDATED", e => Grab.onBlockInvalidated(f, e));
    Grab.embed(f, { hostBlockId: "B-7", revision: 3, cell: 99 * C.COLS + 70, normal: -1 });
    f.stT = 0;
    return { g, f };
  };
  it("記住宿主、上限 0.75 秒（外部給更長也一樣被限制）", () => {
    const { f } = embedded();
    expect(f.sm.state).toBe("WallEmbedded");
    expect(f.embedHost).toEqual({ id: "B-7", revision: 3, cell: 99 * C.COLS + 70, gone: false });
    expect(f.embedTime).toBe(0.75);
    Grab.embed(f, { hostBlockId: "B-7", cell: f.wallCell, normal: -1, maxDuration: 5 });
    expect(f.embedTime).toBe(0.75);
    f.embedTime = 9; f.stT = 0.75; expect(Grab.embedOver(f)).toBe(true);
  });
  it("BLOCK_INVALIDATED：只有宿主（且版本不舊）才算失效", () => {
    const { g, f } = embedded();
    g.bus.emit("BLOCK_INVALIDATED", { hostBlockId: "B-8", revision: 9 });
    g.bus.emit("BLOCK_INVALIDATED", { hostBlockId: "B-7", revision: 2 });
    expect(Grab.embedOver(f)).toBe(false);
    g.bus.emit("BLOCK_INVALIDATED", { hostBlockId: "B-7", revision: 3 });
    expect(Grab.embedOver(f)).toBe(true);
  });
  it("彈出成 AirFall（不往上跳），宿主引用在 WallEmbedded exit 清掉", () => {
    const { f } = embedded();
    Grab.popOut(f);
    expect([f.sm.state, f.vy, f.vx, f.embedHost]).toEqual(["AirFall", 0, -tuning.trackA.grab.embedPopVx, null]);
  });
});
