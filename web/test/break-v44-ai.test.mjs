// 斷界之拳 V4.4 C6：AI 三模式與拼拳傾向（src/ai/ai-modes.js）單元測試——傾向固定可讀、提早亮架勢、鬼魅假動作、木樁不選
// 真遊戲裡的模式切換、熱血丟石頭、鬼魅下砸／立牆／抓人刷牆在灰盒 scripts/break-v43-greybox.mjs（C6 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/ai/ai-modes.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const AIModes = get("AIModes"), V44 = ctx.V44, A = tuning.trackA.ai, F = tuning.clashRps.feintAllowWindowSec;
const always = v => () => v;
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
// 簡單的固定種子亂數（統計用，結果每次一樣）
const mulberry = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const base = { own: 0, last: null, round: 1, selfIdx: 1, sideIdx: 1, level: 0 };
const plan = (mode, x, rng = always(0.5)) => AIModes.clashPlan(mode, { ...base, ...x }, rng);

describe("數值", () => {
  it("trackA.ai 齊全才開打", () => {
    expect(AIModes.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.ai.phantomFeintChance;
    expect(AIModes.validate(t)).toEqual(["缺數值 trackA.ai.phantomFeintChance"]);
  });
  it("三個模式跟合約的 AI_MODE 一致；RPS 的「誰剋誰」", () => {
    expect([...AIModes.MODES].sort()).toEqual(Object.keys(V44.AI_MODE).sort());
    expect(AIModes.beatenBy("SPEED")).toBe("POWER");
    expect(AIModes.beatenBy("COUNTER")).toBe("SPEED");
    expect(AIModes.beatenBy("POWER")).toBe("COUNTER");
    expect(AIModes.INPUT).toEqual({ POWER: "heavy", SPEED: "light", COUNTER: "block" });
    for (const [act, tell] of Object.entries(V44.CLASH_INPUT)) expect(AIModes.INPUT[tell]).toBe(act);
  });
});

describe("拼拳傾向：固定、看得懂（照傾向那一次）", () => {
  const T = always(0);   // 熱血：rng 0 ＜ 0.8 → 照傾向
  it("落後一回合 → COUNTER（L 化勁）；平手後 → SPEED（J 變招）；高蓄力進場第 1 回合 → POWER（K 剛拳）", () => {
    expect(plan("BRAWLER", { own: -1, round: 2 }, T)).toMatchObject({ tell: "COUNTER", why: "behind" });
    expect(plan("BRAWLER", { round: 2, last: { outcome: "DRAW", winner: null, choices: ["POWER", "POWER"] } }, T)).toMatchObject({ tell: "SPEED", why: "afterDraw" });
    expect(plan("BRAWLER", { level: A.clashHighChargeLevel }, T)).toMatchObject({ tell: "POWER", why: "highCharge" });
  });
  it("優先順序：落後 ＞ 平手後 ＞ 高蓄力；高蓄力只看第 1 回合", () => {
    expect(plan("BRAWLER", { own: -1, round: 3, level: 1, last: { outcome: "DRAW", winner: null, choices: [null, null] } }, T).tell).toBe("COUNTER");
    expect(plan("BRAWLER", { round: 2, level: 1, last: { outcome: "DRAW", winner: null, choices: [null, null] } }, T).tell).toBe("SPEED");
    expect(plan("PHANTOM", { round: 2, level: 1 }, seq(0.9, 0)).why).toBe("habit");
  });
  it("上一回合贏了 → 再出一樣的；其他 → 個性（熱血 POWER、鬼魅 SPEED）", () => {
    const won = { outcome: "WIN", winner: 1, choices: ["SPEED", "COUNTER"] };
    expect(plan("BRAWLER", { own: 1, round: 2, last: won }, T)).toMatchObject({ tell: "COUNTER", why: "repeatWin" });
    expect(plan("BRAWLER", {}, T)).toMatchObject({ tell: "POWER", why: "habit" });
    expect(plan("PHANTOM", {}, seq(0.9, 0))).toMatchObject({ tell: "SPEED", why: "habit", feint: null });
  });
  it("提早亮架勢：clashTellDelaySec 遠早於假動作時間（玩家看得到、來得及反應）", () => {
    expect(plan("BRAWLER", {}, T).at).toBe(A.clashTellDelaySec);
    expect(A.clashTellDelaySec).toBeLessThan(F / 2);
  });
});

describe("偏離傾向＝剋專家那招（不是亂出）", () => {
  it("沒照傾向時出的是「剋『剋傾向那招』」的招", () => {
    for (const x of [{ own: -1, round: 2 }, { round: 2, last: { outcome: "DRAW", winner: null, choices: [null, null] } }, { level: 1 }, {}]) {
      const p = plan("BRAWLER", x, always(0.99));
      const expert = AIModes.beatenBy(p.tend);
      expect(p.tell).not.toBe(p.tend);
      expect(V44.clashOutcome(p.tell, expert)).toBe(1);
      expect(p.why).toMatch(/\+deviate$/);
    }
  });
  it("統計（固定種子 2000 次）：熱血照傾向的比例 ≈ clashTendencyChance，其餘全是剋專家那招", () => {
    const rng = mulberry(7); let tend = 0, dev = 0;
    for (let i = 0; i < 2000; i++) { const p = plan("BRAWLER", { own: -1, round: 2 }, rng); if (p.tell === "COUNTER") tend++; else if (p.tell === "POWER") dev++; }
    expect(tend + dev).toBe(2000);
    expect(Math.abs(tend / 2000 - A.clashTendencyChance)).toBeLessThan(0.03);
  });
  it("鬼魅：先亮傾向、phantomFeintAtSec 再假動作換成剋專家那招（在 0.20 秒內）；不假動作時跟熱血一樣", () => {
    const p = plan("PHANTOM", { own: -1, round: 2 }, always(0));
    expect(p).toMatchObject({ tell: "COUNTER", feint: "POWER", feintAt: A.phantomFeintAtSec });   // 專家出 SPEED 剋化勁 → 換剛拳剋回去
    expect(V44.clashOutcome(p.feint, AIModes.beatenBy(p.tell))).toBe(1);
    expect(A.phantomFeintAtSec).toBeGreaterThan(A.clashTellDelaySec);
    expect(A.phantomFeintAtSec).toBeLessThan(F);
    expect(plan("PHANTOM", { own: -1, round: 2 }, seq(0.9, 0))).toMatchObject({ tell: "COUNTER", feint: null });
    expect(plan("PHANTOM", { own: -1, round: 2 }, seq(0.9, 0.95))).toMatchObject({ tell: "POWER", feint: null });
    const rng = mulberry(11); let feints = 0;
    for (let i = 0; i < 2000; i++) if (plan("PHANTOM", {}, rng).feint) feints++;
    expect(Math.abs(feints / 2000 - A.phantomFeintChance)).toBeLessThan(0.03);
  });
});

describe("凍結中照計畫按鍵（跟玩家同一套按鍵）", () => {
  function scene(mode, rng = always(0), sideIdx = 1) {
    const f = { idx: 1, tier: 4 }, other = { idx: 0 };
    const s = { f, move: { level: 0.9 }, choice: null, changed: false };
    const c = { id: 7, round: 1, t: 0, adv: 0, rounds: [], sides: sideIdx ? [{ f: other }, s] : [s, { f: other }] };
    const pressed = [];
    const ai = { f, mode, rng, clashKey: null, clashPlan: null, clashLog: [], hold: new Set(["heavy"]), press: a => pressed.push([Math.round(c.t * 1000) / 1000, a]),
      g: { clashManager: { active: c, side: x => (x === f ? s : null) } } };
    return { ai, c, s, pressed };
  }
  const tick = (sc, dt = 1 / 120) => { AIModes.clashStep(sc.ai); sc.c.t += dt; };
  it("熱血：高蓄力進場 → clashTellDelaySec 就按 K（只按一次），按住的鍵全部放掉", () => {
    const sc = scene("BRAWLER");
    tick(sc);
    expect(sc.ai.hold.size).toBe(0);
    while (sc.c.t < A.clashTellDelaySec - 1e-9) tick(sc);
    expect(sc.pressed).toEqual([]);
    tick(sc); expect(sc.pressed.map(p => p[1])).toEqual(["heavy"]);
    sc.s.choice = "POWER";
    for (let i = 0; i < 40; i++) tick(sc);
    expect(sc.pressed).toHaveLength(1);
    expect(sc.ai.clashLog.at(-1)).toMatchObject({ tell: "POWER", why: "highCharge" });
  });
  it("鬼魅：先按傾向，phantomFeintAtSec 再按假動作；新回合重新決定", () => {
    const sc = scene("PHANTOM");
    for (let i = 0; i < 30 && sc.c.t < F; i++) { tick(sc); if (sc.pressed.length === 1 && !sc.s.choice) sc.s.choice = "POWER"; if (sc.pressed.length === 2) sc.s.changed = true; }
    expect(sc.pressed.map(p => p[1])).toEqual(["heavy", "light"]);
    expect(sc.pressed[1][0]).toBeGreaterThanOrEqual(A.phantomFeintAtSec - 1e-9);
    expect(sc.pressed[1][0]).toBeLessThan(F);
    sc.c.round = 2; sc.c.t = 0; sc.s.choice = null; sc.s.changed = false; sc.c.rounds.push({ outcome: "DRAW", winner: null, choices: ["POWER", "POWER"] });
    tick(sc);
    expect(sc.ai.clashPlan).toMatchObject({ why: "afterDraw", tell: "SPEED" });
  });
  it("木樁不選招；沒在拼拳就什麼都不做", () => {
    const sc = scene("DUMMY");
    for (let i = 0; i < 60; i++) tick(sc);
    expect(sc.pressed).toEqual([]);
    const idle = scene("BRAWLER"); idle.ai.g.clashManager.active = null;
    expect(AIModes.clashStep(idle.ai)).toBe(null);
  });
  it("拉鋸值從自己的角度看（站在左邊的拉鋸值要反過來）", () => {
    const left = scene("BRAWLER", always(0), 0); left.c.adv = -1; left.c.round = 2;
    tick(left); expect(left.ai.clashPlan.why).toBe("behind");
    const right = scene("BRAWLER", always(0), 1); right.c.adv = -1; right.c.round = 2;
    tick(right); expect(right.ai.clashPlan.why).not.toBe("behind");
  });
});
