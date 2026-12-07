// 斷界之拳 V4.3：取消窗口（src/combat/cancel.js）、隱藏戰勢（src/combat/momentum.js）、A7 新增的重量鍵單元測試
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
function load() {
  const ctx = vm.createContext({ console: { error() {}, log() {} } });
  for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
    "src/character/state-machine.js", "src/combat/weight.js", "src/combat/grab.js", "src/combat/momentum.js", "src/combat/cancel.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  get("Tuning").use(tuning);
  return { C: get("C"), Cancel: get("Cancel"), Momentum: get("Momentum"), Weight: get("Weight"), Tuning: get("Tuning"), TUNE: get("TUNE"), EventBus: get("EventBus"), V43C: ctx.V43C };
}
const { C, Cancel, Momentum, Weight, Tuning, TUNE, EventBus, V43C } = load();
const clone = () => JSON.parse(JSON.stringify(tuning));
const P = V43C.ATTACK_PHASE;

// 招式替身：st 起手、ac 判定、rc 收招（秒）；charge＝K 類
const move = (o = {}) => ({ d: { st: 0.1, ac: 0.05, rc: 0.2, charge: o.k ? 1 : 0 }, t: o.t ?? 0, hitAny: !!o.hit });
// 輸入替身：pressed(動作, consume) 跟真的一樣，consume=false 只偷看不吃掉
function input({ press = {}, held = [], dirX = 0 } = {}) {
  const q = { ...press };
  return { q, touch: false, dirX: () => dirX, held: a => held.includes(a),
    pressed(a, consume = true) { const e = q[a] || null; if (e && consume) delete q[a]; return e; } };
}
// 角色替身：每個取消動作都記下來，成功就回傳 true
function fighter(c, extra = {}) {
  const log = [];
  const f = { idx: 0, c, log, onGround: true, coyote: 0, airJumps: 1, vy: 0, move: {}, carried: null, cd: { DASH: 0 }, ko: false, grabbedBy: null,
    sm: { state: "Idle" }, state: "idle",
    defend: () => (log.push("defend"), true), beginObject: () => (log.push("grab"), true), tryChase: () => false,
    doDash: () => (log.push("dash"), true), enterChargeHeavy: () => (log.push("charge"), true), tryLight: () => (c.pressed("light") ? (log.push("light"), true) : false),
    setState: (s, why) => log.push(`state:${s}:${why}`), ...extra };
  return f;
}

describe("數值來源", () => {
  it("trackA.cancel／trackA.momentum 少一個鍵就不開打；stage1 要小於 stage2", () => {
    expect(Cancel.validate(tuning)).toEqual([]);
    expect(Momentum.validate(tuning)).toEqual([]);
    for (const [sec, key] of [["cancel", "whiffChainFraction"], ["momentum", "softCapFrom"]]) {
      const t = clone(); delete t.trackA[sec][key];
      expect(() => Tuning.use(t)).toThrow(new RegExp(`trackA\\.${sec}\\.${key}`));
    }
    const t = clone(); t.trackA.momentum.stage1 = 80;
    expect(Momentum.validate(t)).toEqual(["trackA.momentum.stage1 要小於 stage2"]);
    Tuning.use(tuning);
  });
  it("A7 的重量鍵：蓄力常數、短按門檻、俯衝加成、擊退動能都從調校檔來", () => {
    for (const [sec, key] of [["charge", "chargeTimeSec"], ["dive", "refFallPx"], ["dive", "maxBonus"]]) {
      const t = clone(); delete t.trackA[sec][key];
      expect(Weight.validate(t)).toEqual([`缺數值 trackA.${sec}.${key}`]);
    }
    const t = clone(); delete t.trackA.knockbackInheritance;
    expect(Weight.validate(t)).toEqual(["缺數值 trackA.knockbackInheritance"]);
    Weight.apply(C, TUNE);
    expect(C.CHARGE.TIME).toBe(tuning.trackA.charge.chargeTimeSec);
    expect(C.CHARGE.KB).toBe(tuning.chargeAndShockwave.maxChargeMultiplier);
    expect(C.IMPACT.INHERIT).toBe(tuning.trackA.knockbackInheritance);
    expect(C.IMPACT.INHERIT_EVENT).toBe(tuning.mobility.momentumInheritance);
  });
});

describe("攻擊階段與取消表", () => {
  const W = tuning.trackA.cancel.whiffChainFraction, B = 0.1 + 0.05, WEND = B + 0.2 * W;   // 跟程式一樣用 st＋ac 算（浮點數）
  it("起手中什麼都不能取消（命中與否都一樣）", () => {
    expect(Cancel.targets(move({ t: 0.05 })).size).toBe(0);
    expect(Cancel.phase(move({ t: 0.05, hit: true }))).toBe(P.STARTUP);
  });
  it("J 命中／被擋：K、Dash、Grab、Jump、Dodge、Q、J 都行；判定還在也算取消窗口", () => {
    const m = move({ t: 0.12, hit: true });
    expect([...Cancel.targets(m)].sort()).toEqual(["Dash", "Dodge", "Grab", "J", "Jump", "K", "Q"]);
    expect(Cancel.phase(m)).toBe(P.CANCEL);
  });
  it("K 命中／被擋：只有 Dash、Jump、Q", () => {
    expect([...Cancel.targets(move({ k: true, t: 0.2, hit: true }))].sort()).toEqual(["Dash", "Jump", "Q"]);
  });
  it("K 揮空：整段收招不能提前取消", () => {
    for (const t of [0.12, B, B + 0.05, B + 0.19]) expect(Cancel.targets(move({ k: true, t })).size).toBe(0);
    expect(Cancel.phase(move({ k: true, t: 0.12 }))).toBe(P.ACTIVE);
    expect(Cancel.phase(move({ k: true, t: B + 0.05 }))).toBe(P.RECOVERY);
  });
  it("J 揮空：收招前段（rc × whiffChainFraction）只能接 J，之後就是收招", () => {
    expect(Cancel.targets(move({ t: 0.12 })).size).toBe(0);                   // 判定中揮空還不算
    expect([...Cancel.targets(move({ t: B }))]).toEqual(["J"]);
    expect([...Cancel.targets(move({ t: WEND - 1e-6 }))]).toEqual(["J"]);
    expect(Cancel.targets(move({ t: WEND })).size).toBe(0);
    expect(Cancel.phase(move({ t: WEND }))).toBe(P.RECOVERY);
  });
  it("ThrowRelease 只收 K 或 Dash", () => {
    expect([...Cancel.THROW].sort()).toEqual(["Dash", "K"]);
  });
});

describe("Cancel.run：照順序試，沒輪到的指令留在緩衝", () => {
  it("同時有 Dash 跟 J：Dash 先；J 還在緩衝", () => {
    const c = input({ press: { dash: { x: 1 }, light: {} } }), f = fighter(c);
    expect(Cancel.run(f, Cancel.J_CONTACT)).toBe("Dash");
    expect(f.log).toEqual(["dash"]);
    expect(c.q.light).toBeTruthy();
  });
  it("K 類取消表沒有 J：按 J 不會出招，也不會被吃掉", () => {
    const c = input({ press: { light: {} } }), f = fighter(c);
    expect(Cancel.run(f, Cancel.K_CONTACT)).toBe(null);
    expect(f.log).toEqual([]);
    expect(c.q.light).toBeTruthy();
  });
  it("單按 L 不是閃避：不取消、L 留在緩衝；方向＋L 才閃避", () => {
    const c = input({ press: { block: {} } }), f = fighter(c);
    expect(Cancel.run(f, Cancel.J_CONTACT)).toBe(null);
    expect(c.q.block).toBeTruthy();
    const d = input({ press: { block: { x: -1 } } }), g = fighter(d);
    expect(Cancel.run(g, Cancel.J_CONTACT)).toBe("Dodge");
    expect(g.log).toEqual(["defend"]);
  });
  it("Jump 取消：地上走起跳預備，空中用二段跳；沒有二段跳就不取消、Space 留著", () => {
    const c = input({ press: { jump: {} } }), f = fighter(c);
    expect(Cancel.run(f, Cancel.K_CONTACT)).toBe("Jump");
    expect(f.jumpSq).toBe(C.F.JUMP_SQUAT);
    expect(f.log).toEqual(["state:idle:cancel"]);
    const a = input({ press: { jump: {} } }), air = fighter(a, { onGround: false });
    expect(Cancel.run(air, Cancel.K_CONTACT)).toBe("Jump");
    expect([air.airJumps, air.vy]).toEqual([0, -C.F.AIR_JUMP]);
    const n = input({ press: { jump: {} } }), none = fighter(n, { onGround: false, airJumps: 0 });
    expect(Cancel.run(none, Cancel.K_CONTACT)).toBe(null);
    expect(n.q.jump).toBeTruthy();
  });
  it("K 取消：按著 K（不用剛按）也進蓄力；手上拿東西時不行", () => {
    const f = fighter(input({ held: ["heavy"] }));
    expect(Cancel.run(f, Cancel.THROW)).toBe("K");
    const g = fighter(input({ held: ["heavy"] }), { carried: { mass: 1 } });
    expect(Cancel.run(g, Cancel.THROW)).toBe(null);
  });
});

describe("Q：只送 SUMMON_REQUEST", () => {
  const withState = (sm, extra = {}) => fighter(input({ press: { summon: {} }, ...extra.input }), { sm: { state: sm }, ...extra.f });
  it("自由機動、攜帶中可以；受擊、被抓、防禦、蓄力中不行", () => {
    for (const s of ["Idle", "Run", "DashOmni", "AirFall", "CarryOpponent", "CarryDashDrag"]) expect(Cancel.canSummon(withState(s)), s).toBe(true);
    for (const s of ["Hitstun", "LaunchFly", "Guard", "ChargeHold", "GrabStartup", "ClashFreeze", "WallEmbedded"]) expect(Cancel.canSummon(withState(s)), s).toBe(false);
    expect(Cancel.canSummon(withState("Idle", { f: { grabbedBy: {} } }))).toBe(false);
    expect(Cancel.canSummon(withState("Idle", { f: { ko: true } }))).toBe(false);
  });
  it("出招中看取消表：J／K 命中可以，揮空不行", () => {
    const at = m => withState("AttackNormal", { f: { state: "attack", move: m } });
    expect(Cancel.canSummon(at(move({ t: 0.12, hit: true })))).toBe(true);
    expect(Cancel.canSummon(at(move({ k: true, t: 0.2, hit: true })))).toBe(true);
    expect(Cancel.canSummon(at(move({ t: 0.16 })))).toBe(false);      // J 揮空窗口只有 J
    expect(Cancel.canSummon(at(move({ k: true, t: 0.2 })))).toBe(false);
  });
  it("Q＝WALL、S+Q＝PLATFORM_LOW、W+Q＝PLATFORM_AIR；送出合約正確的事件，主狀態不動、舊召喚照跑", () => {
    const bus = new EventBus(), got = [], summoned = [];
    bus.on("SUMMON_REQUEST", e => got.push(e));
    const g = { bus, summon: f => summoned.push(f.idx) };
    for (const [held, kind] of [[[], "WALL"], [["down"], "PLATFORM_LOW"], [["up"], "PLATFORM_AIR"]]) {
      const f = withState("Idle", { input: { held }, f: { g } });
      const e = Cancel.trySummon(f);
      expect(e.kind).toBe(kind);
      expect(f.log).toEqual([]);                    // 沒有 setState
      expect(f.c.q.summon).toBeUndefined();          // 指令吃掉了
    }
    expect(got.map(e => e.kind)).toEqual(["WALL", "PLATFORM_LOW", "PLATFORM_AIR"]);
    expect(new Set(got.map(e => e.requestId)).size).toBe(3);
    expect(got.every(e => e.sourceId === 0 && /^A-summon-\d+$/.test(e.requestId))).toBe(true);
    expect(bus.problems).toEqual([]);
    expect(summoned).toEqual([0, 0, 0]);
  });
  it("不能召喚的時候不送，Q 留在緩衝等（時間到才過期）", () => {
    const bus = new EventBus(), got = []; bus.on("SUMMON_REQUEST", e => got.push(e));
    const f = withState("Hitstun", { f: { g: { bus } } });
    expect(Cancel.trySummon(f)).toBe(null);
    expect(got).toEqual([]);
    expect(f.c.q.summon).toBeTruthy();
  });
});

describe("隱藏戰勢 BattleMomentum", () => {
  const M = tuning.trackA.momentum;
  it("軟上限：softCapFrom 以下全額；到 100 剩 softCapMinScale；中間線性", () => {
    expect(Momentum.gainScale(0)).toBe(1);
    expect(Momentum.gainScale(M.softCapFrom)).toBe(1);
    expect(Momentum.gainScale(100)).toBeCloseTo(M.softCapMinScale);
    expect(Momentum.gainScale((M.softCapFrom + 100) / 2)).toBeCloseTo((1 + M.softCapMinScale) / 2);
  });
  it("gain：增加打折、減少不打折、夾在 0～100；回傳實際變化量", () => {
    const f = { power: 90 };
    const d = Momentum.gain(f, 10);
    expect(d).toBeCloseTo(10 * Momentum.gainScale(90));
    expect(d).toBeLessThan(10);
    const low = { power: 20 }; expect(Momentum.gain(low, 10)).toBe(10);
    const drop = { power: 90 }; expect(Momentum.gain(drop, -10)).toBe(-10);
    const top = { power: 99.9 }; Momentum.gain(top, 50); expect(top.power).toBe(100);
    const bottom = { power: 3 }; Momentum.gain(bottom, -50); expect(bottom.power).toBe(0);
  });
  it("消極衰減：沒出招、沒被打飛、沒蓄力、離對手超過 passiveDistancePx 才掉", () => {
    const base = () => ({ power: 50, move: null, launched: false, state: "idle", x: 0, opp: { x: M.passiveDistancePx + 1 } });
    const far = base(); Momentum.decay(far, 1); expect(far.power).toBeCloseTo(50 - M.passiveDecayPerSec);
    for (const extra of [{ opp: { x: M.passiveDistancePx - 1 } }, { move: {} }, { launched: true }, { state: "chargeHeavy" }]) {
      const f = { ...base(), ...extra }; Momentum.decay(f, 1); expect(f.power).toBe(50);
    }
    const empty = { ...base(), power: 0.1 }; Momentum.decay(empty, 1); expect(empty.power).toBe(0);
  });
  it("三階段：STREET ＜ stage1 ≤ DISTRICT ＜ stage2 ≤ DISASTER；事件用 0～1", () => {
    const S = V43C.MOMENTUM_STAGE;
    expect([0, M.stage1 - 0.01, M.stage1, M.stage2 - 0.01, M.stage2, 100].map(v => Momentum.stage(v)))
      .toEqual([S.STREET, S.STREET, S.DISTRICT, S.DISTRICT, S.DISASTER, S.DISASTER]);
    expect(Momentum.normalized({ power: 42 })).toBeCloseTo(0.42);
    expect(Momentum.normalized(null)).toBe(0);
    expect(Momentum.normalized({ power: 140 })).toBe(1);
  });
});
