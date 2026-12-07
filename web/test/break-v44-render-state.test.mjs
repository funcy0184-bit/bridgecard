// 斷界之拳 V4.4 C8：CharacterRenderState（src/character/render-state.js）單元測試——31 個動畫狀態都走得到、21 個欄位都過合約驗證、
// 頓幀層與抖動、壓扁拉伸、進度、瞄準角
// 真遊戲裡的命中頓幀、跳躍落地、拼拳、抓投、渲染插槽在灰盒 scripts/break-v43-greybox.mjs（C8 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/combat/momentum.js", "src/combat/grab.js", "src/character/render-state.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const RS = get("RenderState"), V44 = ctx.V44, C = get("C"), P = tuning.trackA.render, HF = tuning.impact.hitstopFrames;

const NULL_CTRL = { held: () => false, dirX: () => 0 };
const ctrl = (dir = 0, held = []) => ({ held: k => held.includes(k), dirX: () => dir });
function world(o = {}) {
  return { time: 10, hitstopT: 0, hitstopSec: 0, hitstopTier: null, hitstopTarget: -1, clashManager: null, ...o };
}
// 假角色：只放 RenderState 會讀的欄位
function fighter(state, o = {}) {
  const g = o.g || world();
  const f = { g, idx: 0, x: 3000, y: 1189, vx: 0, vy: 0, facing: 1, onGround: true, power: 0, hp: C.HP, tier: 0, charge: 0, move: null, c: NULL_CTRL,
    _st: "idle", stT: 0, hitstun: 0, dashT: 0, walkPh: 0, landAt: -Infinity, landSp: 0, grabAt: 0, grabUntil: 0, grabTarget: null, grabbedBy: null,
    sm: { state, t: 0 }, get state() { return this._st; }, get damageLevel() { return Math.min(1, Math.max(0, 1 - this.hp / C.HP)); }, ...o };
  f.sm = { state, t: o.smT ?? f.stT };
  return f;
}
const clashWorld = (round, adv, sides) => ({
  windowSec: 0.6,
  active: { t: 0.15, round },
  renderInfo: f => { const s = sides[f.idx]; return s ? { clashRound: round, clashAdvantage: f.idx ? -adv : adv, clashTell: s.tell ?? null, pose: s.pose ?? null } : { clashRound: 0, clashAdvantage: 0, clashTell: null, pose: null }; },
});
const move = (id, t, o = {}) => ({ id, t, d: { st: 0.1, ac: 0.05, rc: 0.25, ...o.d }, level: o.level ?? 0, aim: o.aim ?? null });

describe("數值", () => {
  it("trackA.render 齊全、合理才開打", () => {
    expect(RS.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.render.landSquashSec; delete t.trackA.render.hitstopJitterPx.FINISHER;
    expect(RS.validate(t)).toEqual(["缺數值 trackA.render.landSquashSec", "缺數值 trackA.render.hitstopJitterPx.FINISHER"]);
    const w = clone(tuning); w.trackA.render.stretchMax = 1; w.trackA.render.holdRampSec = 0;
    expect(RS.validate(w)).toEqual(["trackA.render.holdRampSec 要 > 0", "trackA.render.stretchMax 要在 0～1 之間（不含 1）"]);
  });
  it("抖動照頓幀層由輕到重", () => {
    const j = P.hitstopJitterPx;
    expect(j.LIGHT).toBeLessThan(j.HEAVY); expect(j.HEAVY).toBeLessThan(j.CHARGE_MID);
    expect(j.CHARGE_MID).toBeLessThan(j.CHARGE_FULL); expect(j.CHARGE_FULL).toBeLessThan(j.FINISHER);
  });
});

describe("animState：主狀態 → 31 個動畫狀態", () => {
  it("每個主狀態都有對應（不會丟錯），結果都在合約的 31 個裡", () => {
    for (const s of Object.keys(V44.STATES)) {
      const a = RS.animOf(fighter(s));
      expect(a in V44.ANIM_STATES, `${s} → ${a}`).toBe(true);
    }
  });
  it("31 個動畫狀態都走得到（含拼拳架勢、勝負姿勢、KO 落地／飛行）", () => {
    const seen = new Set(Object.keys(V44.STATES).map(s => RS.animOf(fighter(s))));
    const M = clashWorld(2, 1, { 0: { tell: "POWER" }, 1: { tell: "SPEED" } });
    seen.add(RS.animOf(fighter("ClashFreeze", { g: world({ clashManager: M }) })));
    seen.add(RS.animOf(fighter("ClashFreeze", { idx: 1, g: world({ clashManager: M }) })));
    seen.add(RS.animOf(fighter("ClashFreeze", { g: world({ clashManager: clashWorld(1, 0, { 0: { tell: "COUNTER" } }) }) })));
    seen.add(RS.animOf(fighter("ClashFreeze", { g: world({ clashManager: clashWorld(1, 0, { 0: {} }) }) })));
    seen.add(RS.animOf(fighter("ClashFreeze", { g: world({ clashManager: clashWorld(2, 1, { 0: { tell: "POWER", pose: "WIN_PUSH" } }) }) })));
    seen.add(RS.animOf(fighter("KO", { onGround: false })));
    expect([...seen].sort()).toEqual(Object.keys(V44.ANIM_STATES).sort());
  });
  it("對照表照規格：起跳／下落、蹬牆跳、二段跳、攜帶、KO、互相彈開", () => {
    const a = s => RS.animOf(fighter(s));
    expect([a("Jump"), a("WallJump"), a("AirFall"), a("DoubleJump"), a("WallSlide")]).toEqual(["JUMP_RISE", "JUMP_RISE", "JUMP_FALL", "DOUBLE_JUMP", "WALL_SLIDE"]);
    expect([a("CarryOpponent"), a("CarryDashDrag"), a("Grabbed"), a("ThrowRelease")]).toEqual(["CARRY_MOVE", "CARRY_DASH_DRAG", "GRABBED", "THROW_RELEASE"]);
    expect([a("KO"), RS.animOf(fighter("KO", { onGround: false })), a("ClashRecoil")]).toEqual(["KNOCKDOWN", "LAUNCH_FLY", "CLASH_LOSE_STAGGER"]);
  });
  it("拼拳：沒選＝CLASH_IDLE、選了＝CLASH_TELL_*、滑行中＝勝負姿勢（勝負姿勢優先於架勢）", () => {
    const g = world({ clashManager: clashWorld(1, 0, { 0: {}, 1: { tell: "COUNTER" } }) });
    expect(RS.animOf(fighter("ClashFreeze", { g }))).toBe("CLASH_IDLE");
    expect(RS.animOf(fighter("ClashFreeze", { g, idx: 1 }))).toBe("CLASH_TELL_COUNTER");
    const g2 = world({ clashManager: clashWorld(2, 1, { 0: { tell: "POWER", pose: "WIN_PUSH" }, 1: { tell: "SPEED", pose: "LOSE_STAGGER" } }) });
    expect(RS.animOf(fighter("ClashFreeze", { g: g2 }))).toBe("CLASH_WIN_PUSH");
    expect(RS.animOf(fighter("ClashFreeze", { g: g2, idx: 1 }))).toBe("CLASH_LOSE_STAGGER");
  });
});

describe("21 個欄位：每種情境都過合約驗證", () => {
  const scenes = () => {
    const M = clashWorld(3, -2, { 0: { tell: "SPEED" }, 1: { tell: "POWER" } });
    const list = Object.keys(V44.STATES).map(s => fighter(s, { stT: 0.07, vx: -300, vy: s === "AirFall" ? 900 : -400, onGround: !/Jump|Air|Fly/.test(s) }));
    list.push(fighter("AttackHeavy", { _st: "attack", move: move("heavy", 0.2, { level: 0.6, aim: { x: 1, y: -1 } }) }));
    list.push(fighter("ChargeHold", { _st: "chargeHeavy", charge: 0.7, tier: 0 }));
    list.push(fighter("ClashFreeze", { _st: "clashFreeze", idx: 1, g: world({ clashManager: M }) }));
    list.push(fighter("Hitstun", { _st: "hitstun", hp: -40, power: 250, g: world({ hitstopT: 0.1, hitstopSec: 0.2, hitstopTier: "FINISHER", hitstopTarget: 0 }) }));
    list.push(fighter("Idle", { landAt: 9.95, landSp: 5000 }));
    list.push(fighter("Run", { _st: "run", walkPh: -17.3 }));
    return list;
  };
  it("欄位剛好 21 個、凍結、validateRenderState 沒有問題", () => {
    for (const f of scenes()) {
      const s = RS.build(f);
      expect(Object.keys(s).sort()).toEqual([...V44.RENDER_STATE_FIELDS].sort());
      expect(Object.isFrozen(s)).toBe(true);
      expect(V44.validateRenderState(s), `${f.sm.state}`).toEqual([]);
    }
  });
  it("基本欄位照抄：id、位置、速度、面向、stateTime＝主狀態時間、damageLevel、battleMomentum（夾在 0～1）、拼拳資訊", () => {
    const M = clashWorld(3, -2, { 1: { tell: "POWER" } });
    const f = fighter("ClashFreeze", { idx: 1, x: 123, y: 456, vx: -7, vy: 9, facing: -1, hp: C.HP / 4, power: 250, smT: 0.33, g: world({ clashManager: M }) });
    expect(RS.build(f)).toMatchObject({ id: 1, x: 123, y: 456, vx: -7, vy: 9, facing: -1, stateTime: 0.33, damageLevel: 0.75, battleMomentum: 1,
      clashRound: 3, clashAdvantage: 2, clashTell: "POWER", animState: "CLASH_TELL_POWER" });
    expect(RS.build(fighter("Idle"))).toMatchObject({ clashRound: 0, clashAdvantage: 0, clashTell: null, isHitstop: false, hitstopTier: "NONE", hitstopJitter: 0 });
  });
});

describe("頓幀層與抖動", () => {
  it("沒有給層：照頓幀幀數換算 3／5／10／14／20 → LIGHT／HEAVY／CHARGE_MID／CHARGE_FULL／FINISHER（物理參數表）", () => {
    expect([HF.light, HF.heavy, HF.chargeMid, tuning.trackA.hitstop.chargeMaxFrames, HF.finisherMax].map(n => RS.tierOfSec(n / 60))).toEqual(["LIGHT", "HEAVY", "CHARGE_MID", "CHARGE_FULL", "FINISHER"]);
    expect(RS.tierOfSec(4.5 / 60)).toBe("HEAVY");
  });
  it("頓幀中：被打的人全量抖動、另一方 × hitstopJitterOtherScale；頓幀結束＝NONE、0", () => {
    const g = world({ hitstopT: 0.05, hitstopSec: 0.133, hitstopTier: "HEAVY", hitstopTarget: 1 });
    const def = fighter("Hitstun", { g, idx: 1 }), att = fighter("AttackHeavy", { g, idx: 0 });
    expect(RS.hitstop(def)).toEqual({ isHitstop: true, hitstopTier: "HEAVY", hitstopJitter: P.hitstopJitterPx.HEAVY });
    expect(RS.hitstop(att)).toEqual({ isHitstop: true, hitstopTier: "HEAVY", hitstopJitter: P.hitstopJitterPx.HEAVY * P.hitstopJitterOtherScale });
    g.hitstopTier = null; g.hitstopSec = HF.finisherMax / 60;
    expect(RS.hitstop(def).hitstopTier).toBe("FINISHER");
    g.hitstopTarget = -1; expect(RS.hitstop(att).hitstopJitter).toBe(P.hitstopJitterPx.FINISHER);
    g.hitstopT = 0; expect(RS.hitstop(def)).toEqual({ isHitstop: false, hitstopTier: "NONE", hitstopJitter: 0 });
  });
});

describe("壓扁拉伸（面積守恆）", () => {
  it("剛落地照落地速度壓扁，landSquashSec 後回 1；落速越快壓越扁（最多 landSquashMax）", () => {
    const at = (since, sp) => RS.squash(fighter("Idle", { landAt: 10 - since, landSp: sp }), "IDLE");
    const hard = at(0, 9999), soft = at(0, P.landSquashSpeed / 2), mid = at(P.landSquashSec / 2, 9999), done = at(P.landSquashSec + 1e-9, 9999);   // 10 −（10 − 0.12）在浮點上會小一點點
    expect(hard.squashY).toBeCloseTo(1 - P.landSquashMax, 9);
    expect(soft.squashY).toBeCloseTo(1 - P.landSquashMax / 2, 9);
    expect(mid.squashY).toBeCloseTo(1 - P.landSquashMax / 2, 9);
    expect(done).toEqual({ squashX: 1, squashY: 1 });
    for (const s of [hard, soft, mid]) expect(s.squashX * s.squashY).toBeCloseTo(1, 9);
  });
  it("起跳、下落照垂直速度拉長（最多 stretchMax）；空中出招、被打飛不拉；站著不動＝1", () => {
    const air = (state, vy) => { const f = fighter(state, { onGround: false, vy }); return RS.squash(f, RS.animOf(f)); };
    expect(air("Jump", -P.stretchSpeed * 2).squashY).toBeCloseTo(1 + P.stretchMax, 9);
    expect(air("AirFall", P.stretchSpeed / 2).squashY).toBeCloseTo(1 + P.stretchMax / 2, 9);
    expect(air("AttackNormal", -900)).toEqual({ squashX: 1, squashY: 1 });
    expect(air("LaunchFly", 1500)).toEqual({ squashX: 1, squashY: 1 });
    expect(RS.squash(fighter("Idle"), "IDLE")).toEqual({ squashX: 1, squashY: 1 });
  });
});

describe("stateNormalized、chargeLevel、aimAngle", () => {
  it("招式＝招式時間 ÷ 全長；蓄力＝蓄力等級（＝chargeLevel）；硬直＝已過 ÷（已過＋剩下）", () => {
    const atk = RS.build(fighter("AttackHeavy", { _st: "attack", move: move("heavy", 0.2, { level: 0.6 }) }));
    expect(atk.stateNormalized).toBeCloseTo(0.5, 9); expect(atk.chargeLevel).toBe(0.6);
    const ch = RS.build(fighter("ChargeHold", { _st: "chargeHeavy", charge: C.CHARGE.CAP[2] * 0.4, tier: 2 }));
    expect(ch.chargeLevel).toBeCloseTo(0.4, 9); expect(ch.stateNormalized).toBeCloseTo(0.4, 9);
    expect(RS.build(fighter("Hitstun", { _st: "hitstun", stT: 0.1, hitstun: 0.3 })).stateNormalized).toBeCloseTo(0.25, 9);
    expect(RS.build(fighter("Idle")).chargeLevel).toBe(0);
  });
  it("一直維持的狀態：holdRampSec 內 0 → 1；跑步＝步伐相位；起跳＝離頂點多近", () => {
    expect(RS.build(fighter("Idle", { smT: P.holdRampSec / 2 })).stateNormalized).toBeCloseTo(0.5, 9);
    expect(RS.build(fighter("Idle", { smT: 99 })).stateNormalized).toBe(1);
    expect(RS.build(fighter("Run", { walkPh: Math.PI * 5 })).stateNormalized).toBeCloseTo(0.5, 9);
    expect(RS.build(fighter("Jump", { onGround: false, vy: -C.F.JUMP })).stateNormalized).toBeCloseTo(0, 9);
    expect(RS.build(fighter("Jump", { onGround: false, vy: -C.F.JUMP / 4 })).stateNormalized).toBeCloseTo(0.75, 9);
  });
  it("攜帶／被抓：同一個攜帶進度（抓到的時間到放手時間）", () => {
    const g = world({ time: 10 }), h = fighter("CarryOpponent", { g, grabAt: 9.7, grabUntil: 10.9 }), v = fighter("Grabbed", { g, idx: 1, grabbedBy: h });
    h.grabTarget = v;
    expect(RS.build(h).stateNormalized).toBeCloseTo(0.25, 9);
    expect(RS.build(v).stateNormalized).toBeCloseTo(0.25, 9);
  });
  it("aimAngle：出招用招式方向；平常用按的方向；沒按＝面向（世界座標、Y 向下）", () => {
    expect(RS.aimAngle(fighter("Idle", { facing: -1 }))).toBeCloseTo(Math.PI, 9);
    expect(RS.aimAngle(fighter("Idle"))).toBe(0);
    expect(RS.aimAngle(fighter("Run", { c: ctrl(1, ["up"]) }))).toBeCloseTo(-Math.PI / 4, 9);
    expect(RS.aimAngle(fighter("AttackUpHeavy", { c: ctrl(1), move: move("heavyUp", 0, { aim: { x: 0, y: -1 } }) }))).toBeCloseTo(-Math.PI / 2, 9);
  });
});
