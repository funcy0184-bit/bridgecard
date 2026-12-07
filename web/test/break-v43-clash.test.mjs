// 斷界之拳 V4.3／V4.4：中央拼拳仲裁（src/core/clash-manager.js）單元測試——同步進出、防單邊凍結、物理拼拳
// V4.4 定稿 06（D3）把 C5 的剪刀石頭布三回合整套拿掉，換成「比總動能：懸殊打穿／勢均力敵 0.35 秒微時停 → 硬頂或拉開」；
// RPS 的斷言（剋制表、回合、拉鋸、假動作）隨功能移除，換成物理拼拳的同等斷言；同步進出、防單邊凍結的斷言不變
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
  vm.runInContext("var Combat = { strength: (f, m) => m.pw, moveData: (f, m) => ({ kb: m.kb, from: f.idx, dirX: f.facing, dirY: -0.2 }), applyHit: (g, a, d, h) => { d.hits.push(h); return 'hit'; } };", ctx);
  vm.runInContext("var Critical = { isCritical: f => !!f.critical };", ctx);
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), ClashManager: get("ClashManager"), StateMachine: get("StateMachine"), HOOKS: get("FIGHTER_STATE_HOOKS"), primaryOf: get("primaryOf"), EventBus: get("EventBus"), Tuning: get("Tuning"), V43C: ctx.V43C };
}
const { C, ClashManager, StateMachine, HOOKS, primaryOf, EventBus, Tuning, V43C } = load();
const P = tuning.trackA.clash, DT = 1 / 120;

function fighter(idx, g, x, pw = 10, kb = 2000) {
  const keys = new Set();
  const f = { idx, g, x, y: 1600, w: C.F.W, h: C.F.H, vx: 0, vy: 0, facing: idx ? -1 : 1, onGround: true, invuln: 0, dashT: 0, hits: [], _st: "attack", tier: 0, cd: { DASH: 0 }, airDash: 1,
    keys, c: { held: a => keys.has(a) }, dashes: [], doDash(dir) { this.dashes.push(dir); this._st = "dash"; this.vx = dir * 1600; return true; }, spawnAfter() {},
    move: { id: "heavy", charge: 0.9, pw, kb, hitSet: new Set() } };
  f.sm = new StateMachine({ hooks: HOOKS, owner: f }); f.sm.reset("AttackHeavy");
  Object.defineProperty(f, "state", { get() { return this._st; } });
  f.setState = (s, why = "self") => { const p = primaryOf(s, f); return f.sm.TryChangeState(p, V43C.STATE_TIER[p], { reason: why, apply: () => { f._st = s; } }); };
  return f;
}
function arena({ pwA = 10, pwB = 10, kbA = 2000, kbB = 2000, solid = (c, r) => r >= 100 } = {}) {
  const circles = [];
  const g = { step: 0, time: 0, bus: new EventBus(), world: { solidCell: solid, damageCircle: (...a) => circles.push(a) }, circles, hitstops: [], hitstop(s) { this.hitstops.push(s); } };
  g.clashManager = new ClashManager(g);
  const a = fighter(0, g, 1000, pwA, kbA), b = fighter(1, g, 1072, pwB, kbB);
  g.fighters = [a, b];
  return { g, M: g.clashManager, a, b };
}
const frozen = (...fs) => fs.map(f => f.sm.state === "ClashFreeze");
const run = (M, g, seconds) => { for (let t = 0; t < seconds - 1e-9; t += DT) { g.step++; g.time += DT; M.update(DT); } };

describe("數值來源", () => {
  it("trackA.clash：懸殊門檻、0.35 秒微時停、4 秒冷卻；少一個鍵就不開打；RPS 的鍵已經拿掉", () => {
    expect([P.evenRatio, P.freezeSec, P.cooldownSec]).toEqual([1.35, 0.35, 4]);
    expect(ClashManager.validate(tuning)).toEqual([]);
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.clash.finisherKbScale;
    expect(ClashManager.validate(t)).toEqual(["缺數值 trackA.clash.finisherKbScale"]);
    expect(() => Tuning.use(t)).toThrow(/trackA\.clash\.finisherKbScale/);
    Tuning.use(tuning);
    for (const k of ["roundKnockVx", "roundAdvanceVx", "roundSlideDecel"]) expect(k in tuning.trackA.clash).toBe(false);
    const { M } = arena(); expect(M.windowSec).toBe(P.freezeSec);
  });
});

describe("同步進出", () => {
  it("begin：雙方同一次呼叫進 ClashFreeze，招式保留到結算；微時停中 clashRound＝1、優勢 0", () => {
    const { M, a, b } = arena();
    expect(M.begin(a, b, { x: 1036, y: 1550 })).toBe(true);
    expect(frozen(a, b)).toEqual([true, true]);
    expect([a.move, b.move, a.clashMove.id, b.clashMove.id]).toEqual([null, null, "heavy", "heavy"]);
    expect(M.renderInfo(a)).toEqual({ clashRound: 1, clashAdvantage: 0, clashTell: null, pose: null });   // 動能一樣＝優勢 0
  });
  it("一方進不去（例如 KO）：兩邊都不凍", () => {
    const { M, a, b } = arena();
    b.sm.reset("KO"); b._st = "ko";
    expect(M.begin(a, b, { x: 0, y: 0 })).toBe(false);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.active).toBe(null);
  });
  it("沒人輸入：0.35 秒微時停到就雙方同一步離開、彈開（ClashRecoil），沒有引爆、沒有命中", () => {
    const { M, g, a, b } = arena();
    const got = []; g.bus.on("CLASH_SHOCKWAVE", e => got.push(e));
    M.begin(a, b, { x: 0, y: 0 });
    run(M, g, P.freezeSec - DT); expect(frozen(a, b)).toEqual([true, true]);
    run(M, g, DT);
    expect(frozen(a, b)).toEqual([false, false]);
    expect([a.sm.state, b.sm.state]).toEqual(["ClashRecoil", "ClashRecoil"]);
    expect(M.active).toBe(null);
    expect(M.last).toMatchObject({ kind: "BOUNCE", intents: ["NONE", "NONE"] });
    expect(got).toHaveLength(0);
    expect([a.hits.length, b.hits.length]).toEqual([0, 0]);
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


describe("比總動能（collide）", () => {
  it("懸殊（強 ÷ 弱 ≥ 1.35）：不凍結，強的直接打穿（擊退 × punchThroughKbScale、穿透 ≥ punchThroughMinTier、不能擋），不是終結", () => {
    const { M, g, a, b } = arena({ kbA: 3000, kbB: 2000 });
    expect(M.collide(a, b, { x: 1036, y: 1550 })).toBe("punch");
    expect(frozen(a, b)).toEqual([false, false]);
    expect(b.hits).toHaveLength(1); expect(a.hits).toHaveLength(0);
    expect(b.hits[0]).toMatchObject({ kb: 3000 * P.punchThroughKbScale, unblockable: true, clashPunch: true });
    expect(b.hits[0].tier).toBeGreaterThanOrEqual(P.punchThroughMinTier);
    expect(b.hits[0].finisher).toBeUndefined();
    expect(M.last).toMatchObject({ kind: "PUNCH_THROUGH", winner: 0, finisher: false });
    expect(g.hitstops[0] * 60).toBeCloseTo(tuning.trackA.hitstop.clashFrames, 9);   // 物理參數表：拼拳對碰 11 幀
  });
  it("懸殊而且弱的那方在臨界：打穿＝臨界終結 CRITICAL_CLASH（20 幀旗標、FINISHER_TRIGGER）", () => {
    const { M, g, a, b } = arena({ kbA: 2000, kbB: 2800 }); a.critical = true;
    const fins = []; g.bus.on("FINISHER_TRIGGER", e => fins.push(e));
    expect(M.collide(a, b, { x: 1036, y: 1550 })).toBe("punch");
    expect(a.hits[0]).toMatchObject({ finisher: true, kb: 2800 * P.finisherKbScale });
    expect(fins).toHaveLength(1);
    expect(fins[0]).toMatchObject({ sourceId: 1, targetId: 0, kind: "CRITICAL_CLASH", hitstopFrames: tuning.impact.hitstopFrames.finisherMax });
  });
  it("勢均力敵（< 1.35）：雙方同一步進 0.35 秒微時停；優勢照動能比", () => {
    const { M, a, b } = arena({ kbA: 2200, kbB: 2000 });
    expect(M.collide(a, b, { x: 0, y: 0 })).toBe("freeze");
    expect(frozen(a, b)).toEqual([true, true]);
    const ia = M.renderInfo(a), ib = M.renderInfo(b);
    expect(ia.clashAdvantage).toBeGreaterThan(0); expect(ib.clashAdvantage).toBeLessThan(0);
    expect(ia.clashAdvantage).toBeCloseTo((2200 / 2000 - 1) / (P.evenRatio - 1), 9);
  });
  it("冷卻：拼拳結束後 4 秒內 ready() 為 false，之後恢復", () => {
    const { M, g, a, b } = arena();
    M.collide(a, b, { x: 0, y: 0 }); run(M, g, P.freezeSec);
    expect(M.active).toBe(null); expect(M.ready()).toBe(false);
    run(M, g, P.cooldownSec - 0.05); expect(M.ready()).toBe(false);
    run(M, g, 0.06); expect(M.ready()).toBe(true);
  });
});

describe("微時停結算：硬頂或拉開", () => {
  const freeze = (o = {}) => { const s = arena(o); s.M.collide(s.a, s.b, { x: 1036, y: 1550 }); return s; };
  it("雙方按住 K 硬頂：中心引爆（CLASH_SHOCKWAVE＝雙方總動能）、震碎周圍、雙方各自震退", () => {
    const { M, g, a, b } = freeze();
    const got = []; g.bus.on("CLASH_SHOCKWAVE", e => got.push(e));
    a.keys.add("heavy"); b.keys.add("heavy");
    expect(M.renderInfo(a).clashTell).toBe("POWER");
    run(M, g, P.freezeSec);
    expect(M.last).toMatchObject({ kind: "DETONATE", intents: ["PUSH", "PUSH"], totalForce: 4000 });
    expect(got).toHaveLength(1); expect(got[0].totalForce).toBe(4000);
    expect(g.circles).toHaveLength(1); expect(g.circles[0][2]).toBe(P.detonateRadiusPx);
    expect([a.sm.state, b.sm.state]).toEqual(["ClashRecoil", "ClashRecoil"]);
    expect(a.vx).toBe(-P.pushKnockVx); expect(b.vx).toBe(P.pushKnockVx);
    expect([a.hits.length, b.hits.length]).toEqual([0, 0]);
  });
  it("一方硬頂、一方沒反應：硬頂的人打穿＝拼拳決勝終結 CLASH_DECISIVE（20 幀旗標、擊退 × finisherKbScale、穿透 ≥ finisherMinTier）", () => {
    const { M, g, a, b } = freeze();
    const fins = []; g.bus.on("FINISHER_TRIGGER", e => fins.push(e));
    b.keys.add("heavy");
    run(M, g, P.freezeSec);
    expect(M.last).toMatchObject({ kind: "DECISIVE", winner: 1, intents: ["NONE", "PUSH"] });
    expect(a.hits).toHaveLength(1);
    expect(a.hits[0]).toMatchObject({ finisher: true, clashDecisive: true, kb: 2000 * P.finisherKbScale });
    expect(a.hits[0].tier).toBeGreaterThanOrEqual(P.finisherMinTier);
    expect(fins).toHaveLength(1); expect(fins[0]).toMatchObject({ sourceId: 1, targetId: 0, kind: "CLASH_DECISIVE" });
  });
  it("一方硬頂、一方方向＋L 拉開：拉開的人閃避（無敵），硬頂的人往前撲空踉蹌；沒有命中", () => {
    const { M, g, a, b } = freeze();
    a.keys.add("heavy"); expect(M.pull(b, "dodge", 1)).toBe(true);
    expect(M.renderInfo(b).clashTell).toBe("SPEED");
    run(M, g, P.freezeSec);
    expect(M.last).toMatchObject({ kind: "PULL_AWAY", intents: ["PUSH", "PULL"] });
    expect(b.state).toBe("dodge"); expect(b.vx).toBe(P.pullDodgeVx); expect(b.invuln).toBe(P.pullDodgeInvulnSec);
    expect(a.sm.state).toBe("ClashRecoil"); expect(a.vx).toBe(a.facing * P.whiffLungeVx);
    expect([a.hits.length, b.hits.length]).toEqual([0, 0]);
  });
  it("Space 拉開＝往上高跳（上屋頂）；Shift 拉開＝衝刺；選了就鎖定、不能再改", () => {
    const { M, g, a, b } = freeze();
    expect(M.pull(a, "jump", -1)).toBe(true); expect(M.pull(a, "dash", 1)).toBe(false);
    expect(M.pull(b, "dash", 1)).toBe(true);
    run(M, g, P.freezeSec);
    expect(M.last.kind).toBe("BOTH_PULL");
    expect(a.state).toBe("air"); expect(a.vy).toBe(P.pullJumpVy); expect(a.onGround).toBe(false);
    expect(b.dashes).toEqual([1]);
  });
  it("拉開壓過硬頂：選了拉開以後再按住 K 也不算硬頂", () => {
    const { M, g, a, b } = freeze();
    M.pull(a, "jump"); a.keys.add("heavy"); b.keys.add("heavy");
    run(M, g, P.freezeSec);
    expect(M.last.intents).toEqual(["PULL", "PUSH"]);
  });
  it("不認得的拉開方式不記；凍結外的人記不進去", () => {
    const { M, a, b } = freeze();
    expect(M.pull(a, "teleport")).toBe(false);
    M.cancel("test");
    expect(M.pull(b, "jump")).toBe(false);
  });
});
