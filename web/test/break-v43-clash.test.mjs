// 斷界之拳 V4.3：中央拼拳仲裁（src/core/clash-manager.js）單元測試——同步進出、輸入結算、防單邊凍結
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
function load() {
  const ctx = vm.createContext({ console: { error() {}, log() {} } });
  for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
    "src/character/state-machine.js", "src/combat/grab.js", "src/core/clash-manager.js"]) vm.runInContext(read(f), ctx, { filename: f });
  // 角色戰鬥的部分用替身：力量＝招式 pw、擊退＝招式 kb、命中記在被打的人身上
  vm.runInContext("var Combat = { strength: (f, m) => m.pw, moveData: (f, m) => ({ kb: m.kb, from: f.idx }), applyHit: (g, a, d, h) => { d.hits.push(h); return 'hit'; } };", ctx);
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), ClashManager: get("ClashManager"), StateMachine: get("StateMachine"), HOOKS: get("FIGHTER_STATE_HOOKS"), primaryOf: get("primaryOf"), EventBus: get("EventBus"), Tuning: get("Tuning"), V43C: ctx.V43C };
}
const { C, ClashManager, StateMachine, HOOKS, primaryOf, EventBus, Tuning, V43C } = load();
const FREEZE = tuning.trackA.clash.freezeDurationSec, DT = 1 / 120;

function fighter(idx, g, x, pw = 10, kb = 2000) {
  const f = { idx, g, x, y: 1600, w: C.F.W, h: C.F.H, vx: 0, vy: 0, facing: idx ? -1 : 1, onGround: true, invuln: 0, dashT: 0, hits: [], _st: "attack", move: { id: "heavy", charge: 0.9, pw, kb } };
  f.sm = new StateMachine({ hooks: HOOKS, owner: f }); f.sm.reset("AttackHeavy");
  Object.defineProperty(f, "state", { get() { return this._st; } });
  f.setState = (s, why = "self") => { const p = primaryOf(s, f); return f.sm.TryChangeState(p, V43C.STATE_TIER[p], { reason: why, apply: () => { f._st = s; } }); };
  return f;
}
function arena({ pwA = 10, pwB = 10, solid = (c, r) => r >= 100 } = {}) {
  const g = { step: 0, time: 0, bus: new EventBus(), world: { solidCell: solid } };
  g.clashManager = new ClashManager(g);
  const a = fighter(0, g, 1000, pwA), b = fighter(1, g, 1072, pwB);
  g.fighters = [a, b];
  return { g, M: g.clashManager, a, b };
}
const frozen = (...fs) => fs.map(f => f.sm.state === "ClashFreeze");
const run = (M, g, seconds) => { for (let t = 0; t < seconds - 1e-9; t += DT) { g.step++; M.update(DT); } };

describe("數值來源", () => {
  it("凍結時間＝trackA.clash.freezeDurationSec（V4.4 過渡）；trackA.clash 少一個鍵就不開打", () => {
    expect(new ClashManager({}).freezeSec).toBe(0.35);
    expect(ClashManager.validate(tuning)).toEqual([]);
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.clash.winRatio;
    expect(ClashManager.validate(t)).toEqual(["缺數值 trackA.clash.winRatio"]);
    expect(() => Tuning.use(t)).toThrow(/trackA\.clash\.winRatio/);
    Tuning.use(tuning);
  });
});

describe("同步進出", () => {
  it("begin：雙方同一次呼叫進 ClashFreeze，招式保留到結算", () => {
    const { M, a, b } = arena();
    expect(M.begin(a, b, { x: 1036, y: 1550 })).toBe(true);
    expect(frozen(a, b)).toEqual([true, true]);
    expect([a.move, b.move, a.clashMove.id, b.clashMove.id]).toEqual([null, null, "heavy", "heavy"]);
  });
  it("一方進不去（例如 KO）：兩邊都不凍", () => {
    const { M, a, b } = arena();
    b.sm.reset("KO"); b._st = "ko";
    expect(M.begin(a, b, { x: 0, y: 0 })).toBe(false);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.active).toBe(null);
  });
  it("沒人輸入：剛好 freezeDurationSec 後雙方同一步離開", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    run(M, g, FREEZE - DT);
    expect(frozen(a, b)).toEqual([true, true]);
    run(M, g, DT);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.active).toBe(null);
  });
  it("一方被別的原因帶離（exit hook）：另一方同一步放開", () => {
    const { M, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    b.sm.TryChangeState("Idle", 4, { reason: "force", apply: () => { b._st = "idle"; } });
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.log.at(-1)).toMatchObject({ type: "cancel", reason: "exit" });
  });
  it("心跳：一方狀態被直接改掉（沒跑 hook），下一步另一方放開", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    b.sm.reset("Idle");
    run(M, g, DT);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.log.at(-1)).toMatchObject({ type: "cancel", reason: "desync" });
  });
});

describe("每人一個輸入", () => {
  it("只記第一個輸入；凍結外的人記不進去", () => {
    const { M, a, b } = arena();
    expect(M.record(a, "heavy")).toBe(false);
    M.begin(a, b, { x: 0, y: 0 });
    expect(M.record(a, "heavy")).toBe(true);
    expect(M.record(a, "launch")).toBe(false);
    expect(frozen(a, b)).toEqual([true, true]);           // 只有一方按 K：等時間到
  });
  it("雙方都按 K、力量一樣：立刻平手 → 雙方 ClashRecoil＋一次 CLASH_SHOCKWAVE（雙方總力）", () => {
    const { M, g, a, b } = arena();
    const got = []; g.bus.on("CLASH_SHOCKWAVE", e => got.push(e));
    M.begin(a, b, { x: 1036, y: 1550 });
    M.record(a, "heavy"); M.record(b, "heavy");
    expect([a.sm.state, b.sm.state]).toEqual(["ClashRecoil", "ClashRecoil"]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ position: { x: 1036, y: 1550 }, totalForce: 4000 });
    expect(g.bus.problems).toEqual([]);
    expect(a.vx).toBe(-tuning.trackA.clash.recoilPushVx);
    expect(b.vx).toBe(tuning.trackA.clash.recoilPushVx);
  });
  it("雙方都按 K、力量差超過 winRatio：強的一方打中對方", () => {
    const { M, a, b } = arena({ pwA: 12, pwB: 10 });
    M.begin(a, b, { x: 0, y: 0 });
    M.record(a, "heavy"); M.record(b, "heavy");
    expect(M.last).toMatchObject({ winner: 0, tie: false });
    expect(b.hits).toHaveLength(1);
    expect(frozen(a, b)).toEqual([false, false]);
  });
  it("只有一方按 K：時間到那方贏", () => {
    const { M, g, a, b } = arena({ pwA: 5, pwB: 10 });
    M.begin(a, b, { x: 0, y: 0 });
    M.record(a, "heavy");
    run(M, g, FREEZE);
    expect(M.last).toMatchObject({ winner: 0, reason: "timeout" });
    expect(b.hits).toHaveLength(1);
  });
  it("Space／Shift：立刻往上脫離；對方先按的 K 揮空進 ClashRecoil", () => {
    const { M, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    M.record(b, "heavy");
    M.record(a, "launch");
    expect([a.sm.state, b.sm.state, a.vy]).toEqual(["Jump", "ClashRecoil", -tuning.trackA.clash.launchVy]);
    expect(b.hits).toHaveLength(0);
  });
  it("方向＋L：繞到對方背後、轉身、短暫無敵；對方沒輸入就放回中立", () => {
    const { M, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    M.record(a, "circle", 1);
    expect(a.sm.state).toBe("Dodge");
    expect(a.x).toBe(b.x + tuning.trackA.clash.circleOffsetPx);
    expect(a.facing).toBe(-1);
    expect(a.invuln).toBe(tuning.trackA.clash.circleInvulnSec);
    expect(b.sm.state).toBe("Idle");
  });
  it("背後是牆：縮短距離；完全沒位置就往後閃，不會卡進牆", () => {
    const wallCol = Math.floor((1072 + 8) / C.CELL) + 2;   // 牆離 B 很近
    const { M, a, b } = arena({ solid: (c, r) => r >= 100 || c >= wallCol });
    M.begin(a, b, { x: 0, y: 0 });
    M.record(a, "circle", 1);
    expect(a.x + C.F.W / 2).toBeLessThanOrEqual(wallCol * C.CELL);
    const blocked = arena({ solid: (c, r) => r >= 100 || c * C.CELL >= 1072 - C.F.W });
    blocked.M.begin(blocked.a, blocked.b, { x: 0, y: 0 });
    expect(blocked.M.record(blocked.a, "circle", 1)).toBe(true);
    expect(blocked.a.x).toBe(1000);
    expect(blocked.a.vx).toBe(-tuning.trackA.clash.fallbackDodgeVx);
  });
});
