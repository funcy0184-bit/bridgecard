// 斷界之拳 V4.3／V4.4：中央拼拳仲裁（src/core/clash-manager.js）單元測試——同步進出、防單邊凍結、RPS 三回合拉鋸
// V4.4（C5）照規格把 V4.3 的「K 比力量／Space 脫離／方向＋L 繞背」換成 RPS（K＞J＞L＞K、最多 3 回合、+2 或第 3 回合勝出＝決勝終結），
// 這裡對應的斷言跟著改；同步進出、防單邊凍結的斷言不變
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
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), ClashManager: get("ClashManager"), StateMachine: get("StateMachine"), HOOKS: get("FIGHTER_STATE_HOOKS"), primaryOf: get("primaryOf"), EventBus: get("EventBus"), Tuning: get("Tuning"), V43C: ctx.V43C };
}
const { C, ClashManager, StateMachine, HOOKS, primaryOf, EventBus, Tuning, V43C } = load();
const R = tuning.clashRps, P = tuning.trackA.clash, W = R.roundWindowsSec, F = R.feintAllowWindowSec, DT = 1 / 120;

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
  it("交鋒窗＝clashRps.roundWindowsSec（0.45 → 0.40 → 0.35）；trackA.clash 少一個鍵就不開打", () => {
    const { M, a, b } = arena();
    expect(W).toEqual([0.45, 0.40, 0.35]); expect(F).toBe(0.2); expect(R.maxRounds).toBe(3); expect(R.winAdvantageTarget).toBe(2);
    M.begin(a, b, { x: 0, y: 0 });
    expect(M.windowSec).toBe(0.45); M.active.round = 2; expect(M.windowSec).toBe(0.40); M.active.round = 3; expect(M.windowSec).toBe(0.35);
    expect(ClashManager.validate(tuning)).toEqual([]);
    const t = JSON.parse(JSON.stringify(tuning)); delete t.trackA.clash.finisherKbScale;
    expect(ClashManager.validate(t)).toEqual(["缺數值 trackA.clash.finisherKbScale"]);
    expect(() => Tuning.use(t)).toThrow(/trackA\.clash\.finisherKbScale/);
    Tuning.use(tuning);
    // V4.3 過渡用的鍵已經拿掉（凍結時間改成每回合交鋒窗、比力量／脫離／繞背不再使用）
    for (const k of ["freezeDurationSec", "winRatio", "launchVy", "circleOffsetPx"]) expect(k in tuning.trackA.clash).toBe(false);
  });
});

describe("同步進出", () => {
  it("begin：雙方同一次呼叫進 ClashFreeze，招式保留到結算；第 1 回合、拉鋸 0", () => {
    const { M, a, b } = arena();
    expect(M.begin(a, b, { x: 1036, y: 1550 })).toBe(true);
    expect(frozen(a, b)).toEqual([true, true]);
    expect([a.move, b.move, a.clashMove.id, b.clashMove.id]).toEqual([null, null, "heavy", "heavy"]);
    expect(M.renderInfo(a)).toEqual({ clashRound: 1, clashAdvantage: 0, clashTell: null, pose: null });
  });
  it("一方進不去（例如 KO）：兩邊都不凍", () => {
    const { M, a, b } = arena();
    b.sm.reset("KO"); b._st = "ko";
    expect(M.begin(a, b, { x: 0, y: 0 })).toBe(false);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.active).toBe(null);
  });
  it("沒人輸入：每回合交鋒窗到就平手進下一回合，三回合都平手後雙方同一步離開（ClashRecoil）", () => {
    const { M, g, a, b } = arena();
    const got = []; g.bus.on("CLASH_SHOCKWAVE", e => got.push(e));
    M.begin(a, b, { x: 0, y: 0 });
    run(M, g, W[0] - DT); expect([M.active.round, ...frozen(a, b)]).toEqual([1, true, true]);
    run(M, g, DT); expect([M.active.round, ...frozen(a, b)]).toEqual([2, true, true]);
    run(M, g, W[1]); expect(M.active.round).toBe(3);
    run(M, g, W[2] - DT); expect(frozen(a, b)).toEqual([true, true]);
    run(M, g, DT);
    expect(frozen(a, b)).toEqual([false, false]);
    expect([a.sm.state, b.sm.state]).toEqual(["ClashRecoil", "ClashRecoil"]);
    expect(M.active).toBe(null);
    expect(M.last).toMatchObject({ winner: null, tie: true, decisive: false });
    expect(M.last.rounds.map(r => r.outcome)).toEqual(["DRAW", "DRAW", "DRAW"]);
    expect(got).toHaveLength(3);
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

// 在第 t 秒讓 f 選 tell（從回合開始算）
const at = (M, g, t, pairs) => { for (const [f, tell] of pairs) { run(M, g, Math.max(0, t - M.active.t)); M.record(f, tell); } };

describe("選招（RPS）", () => {
  it("POWER／SPEED／COUNTER 才記；凍結外的人記不進去；選了立刻寫進 clashTell", () => {
    const { M, a, b } = arena();
    expect(M.record(a, "POWER")).toBe(false);
    M.begin(a, b, { x: 0, y: 0 });
    expect(M.record(a, "heavy")).toBe(false);
    expect(M.record(a, "POWER")).toBe(true);
    expect(M.renderInfo(a).clashTell).toBe("POWER");
    expect(M.renderInfo(b).clashTell).toBe(null);
    expect(frozen(a, b)).toEqual([true, true]);           // 只有一方選：等交鋒窗
  });
  it("克制表：K（POWER）贏 J（SPEED）、J 贏 L（COUNTER）、L 贏 K；贏一回合＝拉鋸 +1，輸的震退、贏的逼近，無縫下一回合", () => {
    for (const [ta, tb, win] of [["POWER", "SPEED", 0], ["SPEED", "COUNTER", 0], ["COUNTER", "POWER", 0], ["SPEED", "POWER", 1], ["COUNTER", "SPEED", 1], ["POWER", "COUNTER", 1]]) {
      const { M, g, a, b } = arena();
      M.begin(a, b, { x: 0, y: 0 });
      at(M, g, 0.05, [[a, ta], [b, tb]]);
      run(M, g, F - M.active.t);
      expect(M.lastRound).toMatchObject({ round: 1, outcome: "WIN", winner: win, reason: "locked" });
      const [w, l] = win ? [b, a] : [a, b], dir = Math.sign(l.x - w.x);
      expect(M.active.round).toBe(2);
      expect(M.renderInfo(w)).toMatchObject({ clashRound: 2, clashAdvantage: 1, clashTell: null, pose: "WIN_PUSH" });
      expect(M.renderInfo(l)).toMatchObject({ clashAdvantage: -1, pose: "LOSE_STAGGER" });
      expect(l.vx).toBe(dir * P.roundKnockVx); expect(w.vx).toBe(dir * P.roundAdvanceVx);
      expect(frozen(a, b)).toEqual([true, true]);
      expect([a.hits.length, b.hits.length]).toEqual([0, 0]);   // 單回合勝不打人，只震退
      run(M, g, 0.3);                                            // 凍結中滑行會停下來
      expect([a.vx, b.vx]).toEqual([0, 0]); expect(M.renderInfo(w).pose).toBe(null);
    }
  });
  it("同招平手：送 CLASH_SHOCKWAVE（雙方總力）、拉鋸值不變、直接下一回合", () => {
    const { M, g, a, b } = arena();
    const got = []; g.bus.on("CLASH_SHOCKWAVE", e => got.push(e));
    M.begin(a, b, { x: 1036, y: 1550 });
    at(M, g, 0.05, [[a, "POWER"], [b, "POWER"]]);
    run(M, g, F - M.active.t);
    expect(M.lastRound).toMatchObject({ outcome: "DRAW", adv: 0, totalForce: 4000 });
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ position: { x: 1036, y: 1550 }, totalForce: 4000 });
    expect(g.bus.problems).toEqual([]);
    expect([M.active.round, M.active.adv, ...frozen(a, b)]).toEqual([2, 0, true, true]);
  });
  it("只有一方選：交鋒窗結束時有選的贏（沒選＝輸）", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    at(M, g, 0.3, [[b, "COUNTER"]]);
    run(M, g, W[0] - M.active.t - DT); expect(M.active.round).toBe(1);
    run(M, g, DT);
    expect(M.lastRound).toMatchObject({ outcome: "WIN", winner: 1, reason: "timeout", choices: [null, "COUNTER"] });
  });
  it("雙方都選了：過了假動作時間（0.20 秒）就提早結算；過了之後才選的當下結算", () => {
    const early = arena();
    early.M.begin(early.a, early.b, { x: 0, y: 0 });
    at(early.M, early.g, 0.05, [[early.a, "POWER"], [early.b, "SPEED"]]);
    run(early.M, early.g, F - early.M.active.t - DT); expect(early.M.active.round).toBe(1);
    run(early.M, early.g, DT); expect(early.M.lastRound).toMatchObject({ round: 1, reason: "locked" });
    expect(Math.abs(early.M.lastRound.t - F)).toBeLessThanOrEqual(DT);
    const late = arena();
    late.M.begin(late.a, late.b, { x: 0, y: 0 });
    at(late.M, late.g, 0.25, [[late.a, "COUNTER"], [late.b, "SPEED"]]);
    expect(late.M.lastRound).toMatchObject({ round: 1, reason: "locked", winner: 1 });
    expect(Math.abs(late.M.lastRound.t - 0.25)).toBeLessThanOrEqual(DT);
  });
  it("假動作：回合開始 0.20 秒內可以改一次（之後鎖定），對手看到的架勢跟著變", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    at(M, g, 0.05, [[a, "POWER"]]);
    at(M, g, 0.08, [[b, "COUNTER"]]);                          // 看到剛拳 → 出化勁
    run(M, g, 0.12 - M.active.t);
    expect(M.record(a, "SPEED")).toBe(true);                    // 假動作：改成破勢
    expect(M.renderInfo(a).clashTell).toBe("SPEED");
    expect(M.record(a, "COUNTER")).toBe(false);                 // 只能改一次
    run(M, g, F - M.active.t);
    expect(M.lastRound).toMatchObject({ winner: 0, choices: ["SPEED", "COUNTER"], feints: [true, false] });
    // 過了 0.20 秒：已經選的不能改，還沒選的照樣可以選
    run(M, g, 0.25);
    const r2 = M.active.round;
    at(M, g, 0.22, [[a, "POWER"]]);
    expect(M.record(a, "SPEED")).toBe(false);
    expect([M.active.round, M.renderInfo(a).clashTell]).toEqual([r2, "POWER"]);
  });
  it("V4.3 的脫離／繞背拿掉了（V4.4 規格）：不認得的選項不記、不會離開凍結", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    expect(M.record(a, "launch")).toBe(false);
    expect(M.record(a, "circle")).toBe(false);
    run(M, g, DT);
    expect(frozen(a, b)).toEqual([true, true]);
    expect([a.vy, a.x]).toEqual([0, 1000]);
  });
});

describe("決勝終結", () => {
  const win2 = ({ M, g, a, b }) => {
    for (let r = 0; r < 2; r++) { at(M, g, 0.05, [[a, "POWER"], [b, "SPEED"]]); run(M, g, F - M.active.t); }
  };
  it("拉鋸到 +2：雙方同一步離開凍結，贏的用進場那招打出終結（20 幀旗標、擊退 × finisherKbScale、穿透 ≥ finisherMinTier），送 FINISHER_TRIGGER", () => {
    const A = arena(), { M, g, a, b } = A;
    const got = []; g.bus.on("FINISHER_TRIGGER", e => got.push(e));
    M.begin(a, b, { x: 1036, y: 1550 });
    win2(A);
    expect(frozen(a, b)).toEqual([false, false]);
    expect(M.active).toBe(null);
    expect(M.last).toMatchObject({ winner: 0, decisive: true, kind: "CLASH_DECISIVE" });
    expect(M.last.rounds.map(r => [r.outcome, r.adv])).toEqual([["WIN", 1], ["WIN", 2]]);
    expect(b.hits).toHaveLength(1); expect(a.hits).toHaveLength(0);
    expect(b.hits[0]).toMatchObject({ finisher: true, unblockable: true, kb: 2000 * P.finisherKbScale });
    expect(b.hits[0].tier).toBeGreaterThanOrEqual(P.finisherMinTier);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ sourceId: 0, targetId: 1, kind: "CLASH_DECISIVE", position: { x: 1036, y: 1550 }, baseForce: 2000 * P.finisherKbScale, hitstopFrames: tuning.impact.hitstopFrames.finisherMax });
    expect(g.bus.problems).toEqual([]);
  });
  it("第 3 回合勝出＝決勝（拉鋸只有 +1 也一樣）", () => {
    const { M, g, a, b } = arena();
    M.begin(a, b, { x: 0, y: 0 });
    at(M, g, 0.05, [[a, "POWER"], [b, "SPEED"]]); run(M, g, F - M.active.t);     // A +1
    at(M, g, 0.05, [[a, "POWER"], [b, "COUNTER"]]); run(M, g, F - M.active.t);   // B 扳回 0
    expect([M.active.round, M.active.adv]).toEqual([3, 0]);
    at(M, g, 0.05, [[a, "SPEED"], [b, "POWER"]]); run(M, g, F - M.active.t);     // 第 3 回合 B 贏
    expect(M.last).toMatchObject({ winner: 1, decisive: true });
    expect(M.last.rounds.map(r => r.winner)).toEqual([0, 1, 1]);
    expect(a.hits).toHaveLength(1); expect(a.hits[0].finisher).toBe(true);
  });
  it("第 3 回合平手：雙方 ClashRecoil 結束、沒有終結", () => {
    const { M, g, a, b } = arena();
    const fin = []; g.bus.on("FINISHER_TRIGGER", e => fin.push(e));
    M.begin(a, b, { x: 0, y: 0 });
    at(M, g, 0.05, [[a, "POWER"], [b, "SPEED"]]); run(M, g, F - M.active.t);
    at(M, g, 0.05, [[a, "POWER"], [b, "COUNTER"]]); run(M, g, F - M.active.t);
    at(M, g, 0.05, [[a, "SPEED"], [b, "SPEED"]]); run(M, g, F - M.active.t);
    expect([a.sm.state, b.sm.state]).toEqual(["ClashRecoil", "ClashRecoil"]);
    expect(M.last).toMatchObject({ winner: null, tie: true, decisive: false });
    expect(a.vx).toBe(-P.recoilPushVx); expect(b.vx).toBe(P.recoilPushVx);
    expect(fin).toHaveLength(0); expect([a.hits.length, b.hits.length]).toEqual([0, 0]);
  });
});
