// 斷界之拳 V4.3：雙層狀態機（src/character/state-machine.js）單元測試
// 跟瀏覽器一樣依序執行 contracts → v44-master-contract → event-bus → state-machine，在同一個全域裡測（主狀態表照 V4.4：V44.STATE_TIER）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/src/${p}`, import.meta.url), "utf8");
function load() {
  const errors = [];
  const ctx = vm.createContext({ console: { error: (...a) => errors.push(a.map(String).join(" ")), log() {} } });
  for (const f of ["core/contracts.js", "core/v44-master-contract.js", "core/event-bus.js", "character/state-machine.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  return { V43C: ctx.V44, StateMachine: get("StateMachine"), primaryOf: get("primaryOf"), HOOKS: get("FIGHTER_STATE_HOOKS"), EventBus: get("EventBus"), LEGACY: get("LEGACY_PRIMARY"), errors };
}
const env = load();
const { V43C, StateMachine } = env;
const ALL = Object.keys(V43C.STATE_TIER);
const at = state => { const sm = new StateMachine(); sm.reset(state); return sm; };

describe("TryChangeState 優先權規則", () => {
  it("外部打斷：priority ≤ 目前層級才成立（全部狀態兩兩組合）", () => {
    let checked = 0;
    for (const from of ALL) for (const to of ALL) {
      const sm = at(from), ok = sm.TryChangeState(to);
      const expected = from !== "KO" && V43C.STATE_TIER[to] <= V43C.STATE_TIER[from];
      expect([from, to, ok]).toEqual([from, to, expected]);
      expect(sm.state).toBe(ok ? to : from);
      checked++;
    }
    expect(checked).toBe(ALL.length ** 2);
  });

  it("具體例：被抓（Tier 0）打斷蓄力（Tier 3），反過來不行", () => {
    const charging = at("ChargeHold");
    expect(charging.TryChangeState("Grabbed")).toBe(true);
    const grabbed = at("Grabbed");
    expect(grabbed.TryChangeState("ChargeHold")).toBe(false);
    expect(grabbed.TryChangeState("Hitstun")).toBe(false);
  });

  it("Tier 0 只能自己結束，或被另一個 Tier 0 取代", () => {
    for (const lock of ["ClashFreeze", "Grabbed", "WallEmbedded"]) {
      for (const to of ALL.filter(s => V43C.STATE_TIER[s] > 0)) expect(at(lock).TryChangeState(to)).toBe(false);
      expect(at(lock).TryChangeState("AirFall", 4, { reason: "self" })).toBe(true);
    }
    expect(at("WallEmbedded").TryChangeState("Grabbed")).toBe(true);   // 嵌牆中被抓（牆邊拉人）
    expect(at("Grabbed").TryChangeState("WallEmbedded")).toBe(true);   // 被丟進牆
  });

  it("自己結束／取消窗口一律可以切；KO 之後只有重新開局能改", () => {
    expect(at("Hitstun").TryChangeState("Idle", 4, { reason: "self" })).toBe(true);
    expect(at("AttackNormal").TryChangeState("DashOmni", 4, { reason: "cancel" })).toBe(true);
    const ko = at("KO");
    for (const reason of ["external", "self", "cancel"]) expect(ko.TryChangeState("Idle", 4, { reason })).toBe(false);
    expect(ko.TryChangeState("Idle", 4, { reason: "force" })).toBe(true);
  });

  it("沒有的狀態直接丟錯", () => {
    expect(() => at("Idle").TryChangeState("Teleport")).toThrow(/沒有這個狀態/);
    expect(() => new StateMachine({ initial: "Nope" })).toThrow();
  });
});

describe("OnExit → OnEnter 一定成對、順序固定", () => {
  const traced = () => {
    const log = [];
    const hooks = Object.fromEntries(ALL.map(s => [s, { exit: (o, to) => log.push(`exit ${s}→${to}`), enter: (o, from) => log.push(`enter ${s}←${from}`) }]));
    return { log, sm: new StateMachine({ hooks }) };
  };

  it("exit → apply → enter", () => {
    const { log, sm } = traced();
    sm.TryChangeState("DashOmni", 4, { reason: "self", apply: () => log.push("apply") });
    expect(log).toEqual(["exit Idle→DashOmni", "apply", "enter DashOmni←Idle"]);
    expect(sm.t).toBe(0);
  });

  it("被擋下時不呼叫任何 hook 也不跑 apply", () => {
    const { log, sm } = traced();
    sm.reset("Grabbed");
    expect(sm.TryChangeState("Hitstun", 1, { apply: () => log.push("apply") })).toBe(false);
    expect(log).toEqual([]);
    expect(sm.rejected).toBe(1);
    expect(sm.history.at(-1)).toMatchObject({ from: "Grabbed", to: "Hitstun", ok: false });
  });

  it("同一個主狀態：一般不重跑 hook；reenter 才重跑（連續被打重新進入硬直）", () => {
    const { log, sm } = traced();
    sm.reset("Hitstun");
    sm.TryChangeState("Hitstun", 1, { apply: () => log.push("apply") });
    expect(log).toEqual(["apply"]);
    sm.TryChangeState("Hitstun", 1, { reenter: true });
    expect(log).toEqual(["apply", "exit Hitstun→Hitstun", "enter Hitstun←Hitstun"]);
  });

  it("hook 裡再切換會排隊：先把這次做完，下一次一樣跑完整的 exit／enter", () => {
    const log = [];
    const sm = new StateMachine({ hooks: {
      Idle: { exit: () => log.push("exit Idle") },
      ChargeHold: { enter: () => { log.push("enter ChargeHold"); sm.TryChangeState("ChargeBroken", 1); log.push("queued"); }, exit: (o, to) => log.push(`exit ChargeHold→${to}`) },
      ChargeBroken: { enter: () => log.push("enter ChargeBroken") },
    } });
    sm.TryChangeState("ChargeHold", 3, { reason: "self" });
    expect(log).toEqual(["exit Idle", "enter ChargeHold", "queued", "exit ChargeHold→ChargeBroken", "enter ChargeBroken"]);
    expect(sm.state).toBe("ChargeBroken");
    expect(sm.busy).toBe(false);
  });

  it("hook 丟錯也不會讓狀態機卡在忙碌中", () => {
    const sm = new StateMachine({ hooks: { Idle: { exit: () => { throw new Error("boom"); } } } });
    expect(() => sm.TryChangeState("Run", 4, { reason: "self" })).toThrow("boom");
    expect(sm.busy).toBe(false);
    sm.hooks = {};
    expect(sm.TryChangeState("Run", 4, { reason: "self" })).toBe(true);
  });
});

describe("現有 27 個狀態對應到 V4.3 主狀態", () => {
  const { primaryOf, LEGACY } = env;
  it("每個舊狀態都對得到合約裡的主狀態", () => {
    expect(Object.keys(LEGACY)).toHaveLength(27);
    for (const s of Object.keys(LEGACY)) expect(V43C.STATE_TIER[primaryOf(s, {})]).toBeDefined();
    expect(() => primaryOf("suspended", {})).toThrow();
  });
  it("空中：上升＝Jump、二段跳上升＝DoubleJump、下降＝AirFall", () => {
    expect(primaryOf("air", { vy: -300, airJumps: 1 })).toBe("Jump");
    expect(primaryOf("air", { vy: -300, airJumps: 0 })).toBe("DoubleJump");
    expect(primaryOf("air", { vy: 50, airJumps: 0 })).toBe("AirFall");
  });
  it("攻擊：輕招、重招、空中下砸", () => {
    expect(primaryOf("attack", { move: { id: "jab", charge: 0 } })).toBe("AttackNormal");
    expect(primaryOf("attack", { move: { id: "heavy", charge: 0 } })).toBe("AttackHeavy");
    expect(primaryOf("attack", { move: { id: "kick", charge: 0.4 } })).toBe("AttackHeavy");
    expect(primaryOf("attack", { move: { id: "meteor", charge: 0 } })).toBe("AttackDiveSmash");
    expect(primaryOf("attack", { move: { id: "stomp", charge: 0 } })).toBe("AttackDiveSmash");
  });
  it("抓著人：機動／防禦／攻擊都算攜帶，衝刺拖行另外算；被打類狀態不算", () => {
    const holding = { grabTarget: {}, grabDrag: false };
    for (const s of ["idle", "walk", "air", "block", "attack"]) expect(primaryOf(s, { ...holding, move: { id: "jab" } })).toBe("CarryOpponent");
    expect(primaryOf("dash", { grabTarget: {}, grabDrag: true })).toBe("CarryDashDrag");
    expect(primaryOf("hitstun", holding)).toBe("Hitstun");
    expect(primaryOf("held", holding)).toBe("Grabbed");
  });
});

describe("角色 exit hook（清理只在 exit 做）", () => {
  const { HOOKS, EventBus } = env;
  const fighter = (idx, extra = {}) => ({ idx, x: 100 + idx, y: 200, grabbedBy: null, grabTarget: null, grabDrag: false, ...extra });

  it("Grabbed 不管怎麼離開，雙方的抓握引用都清掉（防卡死）", () => {
    const holder = fighter(0, { synced: 0, syncState() { this.synced++; } }), victim = fighter(1);
    holder.grabTarget = victim; holder.grabDrag = true; victim.grabbedBy = holder;
    const sm = new StateMachine({ hooks: HOOKS, owner: victim }); sm.reset("Grabbed");
    expect(sm.TryChangeState("Idle", 4, { reason: "force" })).toBe(true);
    expect(victim.grabbedBy).toBe(null);
    expect(holder.grabTarget).toBe(null);
    expect(holder.grabDrag).toBe(false);
    expect(holder.synced).toBe(1);
  });

  it("離開攜帶（例如持有者被打）一定放開手上的人；攜帶↔拖行之間不放", () => {
    let released = 0;
    const holder = fighter(0, { releaseGrab() { released++; this.grabTarget = null; } });
    holder.grabTarget = fighter(1);
    const sm = new StateMachine({ hooks: HOOKS, owner: holder }); sm.reset("CarryOpponent");
    sm.TryChangeState("CarryDashDrag", 2, { reason: "self" });
    expect(released).toBe(0);
    sm.TryChangeState("Hitstun");
    expect(released).toBe(1);
    expect(holder.grabTarget).toBe(null);
  });

  it("蓄力被打斷／被抓送出 CHARGE_BROKEN；放開 K 出招不送", () => {
    const bus = new EventBus(), got = [];
    bus.on("CHARGE_BROKEN", e => got.push(e));
    const f = fighter(0, { g: { bus } });
    const sm = new StateMachine({ hooks: HOOKS, owner: f });
    sm.reset("ChargeHold"); sm.TryChangeState("AttackHeavy", 3, { reason: "self" });
    expect(got).toHaveLength(0);
    sm.reset("ChargeHold"); sm.TryChangeState("Grabbed");
    sm.reset("ChargeHold"); sm.TryChangeState("Hitstun");
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ sourceId: 0, position: { x: 100, y: 200 } });
    expect(bus.problems).toEqual([]);
  });
});
