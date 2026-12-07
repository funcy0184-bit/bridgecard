// 斷界之拳 V4.4 C6／D3：AI 三模式與物理拼拳傾向（src/ai/ai-modes.js）單元測試——傾向固定可讀、鬼魅假硬頂、木樁不動
// D3 照定稿 06 拿掉剪刀石頭布：RPS 傾向（落後出化勁、平手後變招、剋專家）的斷言隨功能移除，換成「硬頂／拉開」的同等斷言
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
const AIModes = get("AIModes"), V44 = ctx.V44, A = tuning.trackA.ai;
const always = v => () => v;
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
// 簡單的固定種子亂數（統計用，結果每次一樣）
const mulberry = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const base = { adv: 0, level: 0 };
const plan = (mode, x, rng = always(0.5)) => AIModes.clashPlan(mode, { ...base, ...x }, rng);

describe("數值", () => {
  it("trackA.ai 齊全才開打", () => {
    expect(AIModes.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.ai.phantomFeintChance;
    expect(AIModes.validate(t)).toEqual(["缺數值 trackA.ai.phantomFeintChance"]);
  });
  it("三個模式跟合約的 AI_MODE 一致；RPS 的「誰剋誰」已經拿掉", () => {
    expect([...AIModes.MODES].sort()).toEqual(Object.keys(V44.AI_MODE).sort());
    expect(AIModes.beatenBy).toBeUndefined(); expect(AIModes.INPUT).toBeUndefined();
  });
});

describe("物理拼拳傾向：固定、看得懂", () => {
  const T = always(0);   // rng 0 ＜ 0.8 → 照傾向
  it("熱血：一律硬頂（不管優勢、蓄力）", () => {
    for (const x of [{}, { adv: -1 }, { adv: 1 }, { level: 1 }]) expect(plan("BRAWLER", x, T)).toMatchObject({ tend: "PUSH", act: "PUSH", why: "habit" });
  });
  it("鬼魅：平常 Space 拉開上屋頂；動能明顯佔優（≥ 0.5）或高蓄力進場 → 硬頂", () => {
    expect(plan("PHANTOM", {}, always(0.99 * A.phantomFeintChance + 0.001 * 0))).toMatchObject({ tend: "PULL", pullKind: "jump" });
    expect(plan("PHANTOM", { adv: 0.5 }, T)).toMatchObject({ tend: "PUSH", act: "PUSH", why: "strong" });
    expect(plan("PHANTOM", { level: A.clashHighChargeLevel }, T)).toMatchObject({ tend: "PUSH", why: "highCharge" });
    expect(plan("PHANTOM", { adv: 0.49, level: A.clashHighChargeLevel - 0.01 }, always(0.99)).tend).toBe("PULL");
  });
  it("提早動作：clashTellDelaySec 遠早於 0.35 秒微時停結束（玩家看得到、來得及反應）", () => {
    expect(A.clashTellDelaySec).toBeLessThan(tuning.trackA.clash.freezeSec / 2);
    expect(A.phantomFeintAtSec).toBeGreaterThan(A.clashTellDelaySec);
    expect(A.phantomFeintAtSec).toBeLessThan(tuning.trackA.clash.freezeSec);
  });
});

describe("偏離傾向＝反過來（不是亂出）", () => {
  it("沒照傾向時：硬頂 ↔ 拉開", () => {
    expect(plan("BRAWLER", {}, always(0.99))).toMatchObject({ tend: "PUSH", act: "PULL", why: "habit+deviate" });
    expect(plan("PHANTOM", { adv: 1 }, always(0.99))).toMatchObject({ tend: "PUSH", act: "PULL" });
  });
  it("統計（固定種子 2000 次）：熱血照傾向的比例 ≈ clashTendencyChance", () => {
    const rng = mulberry(7); let tend = 0;
    for (let i = 0; i < 2000; i++) if (plan("BRAWLER", {}, rng).act === "PUSH") tend++;
    expect(Math.abs(tend / 2000 - A.clashTendencyChance)).toBeLessThan(0.03);
  });
  it("鬼魅拉開時有 phantomFeintChance 的機率先假裝硬頂（統計）", () => {
    const rng = mulberry(11); let feints = 0, n = 0;
    for (let i = 0; i < 2000; i++) { const p = plan("PHANTOM", {}, rng); n++; if (p.feint) feints++; }
    expect(Math.abs(feints / n - A.phantomFeintChance)).toBeLessThan(0.03);
  });
});

describe("微時停中照計畫按鍵（跟玩家同一套按鍵）", () => {
  function scene(mode, rng = always(0), adv = 0) {
    const f = { idx: 1, tier: 4 };
    const s = { f, move: { level: 0 }, pull: null };
    const c = { id: 7, t: 0, sides: [{ f: { idx: 0 } }, s] };
    const pressed = [];
    const ai = { f, mode, rng, clashKey: null, clashPlan: null, clashLog: [], hold: new Set(["heavy", "light"]), press: a => { pressed.push([Math.round(c.t * 1000) / 1000, a]); if (a === "jump") s.pull = { kind: "jump" }; },
      g: { clashManager: { active: c, side: x => (x === f ? s : null), renderInfo: () => ({ clashAdvantage: adv }) } } };
    return { ai, c, s, pressed };
  }
  const tick = (sc, dt = 1 / 120) => { AIModes.clashStep(sc.ai); sc.c.t += dt; };
  it("熱血：一進微時停先放掉手上所有鍵；clashTellDelaySec 起按住 K 硬頂到結束", () => {
    const sc = scene("BRAWLER");
    tick(sc); expect(sc.ai.hold.size).toBe(0);
    while (sc.c.t < A.clashTellDelaySec - 1e-9) tick(sc);
    expect(sc.ai.hold.has("heavy")).toBe(false);
    tick(sc); expect([...sc.ai.hold]).toEqual(["heavy"]);
    for (let i = 0; i < 30; i++) tick(sc);
    expect([...sc.ai.hold]).toEqual(["heavy"]); expect(sc.pressed).toEqual([]);
    expect(sc.ai.clashLog.at(-1)).toMatchObject({ act: "PUSH", why: "habit" });
  });
  it("鬼魅假動作：先按住 K，phantomFeintAtSec 放開並按 Space 拉開（只按一次）", () => {
    const sc = scene("PHANTOM", seq(0));   // rng 0 ＜ phantomFeintChance → 假動作
    for (let i = 0; i < 50; i++) tick(sc);
    expect(sc.pressed.map(p => p[1])).toEqual(["jump"]);
    expect(sc.pressed[0][0]).toBeGreaterThanOrEqual(A.phantomFeintAtSec - 1e-9);
    expect(sc.ai.hold.has("heavy")).toBe(false);
    expect(sc.ai.clashPlan).toMatchObject({ tend: "PULL", feint: true });
  });
  it("鬼魅不假動作：clashTellDelaySec 直接 Space 拉開；新的拼拳重新決定", () => {
    const sc = scene("PHANTOM", seq(0.99, 0));   // 不假動作、照傾向；之後一律照傾向
    for (let i = 0; i < 50; i++) tick(sc);
    expect(sc.pressed).toHaveLength(1); expect(sc.pressed[0][1]).toBe("jump");
    expect(sc.pressed[0][0]).toBeGreaterThanOrEqual(A.clashTellDelaySec - 1e-9);
    sc.c.id = 8; sc.c.t = 0; sc.s.pull = null; sc.ai.g.clashManager.renderInfo = () => ({ clashAdvantage: 1 });
    tick(sc); expect(sc.ai.clashPlan).toMatchObject({ tend: "PUSH", why: "strong" });
  });
  it("木樁不動作；沒在拼拳就什麼都不做", () => {
    const sc = scene("DUMMY");
    for (let i = 0; i < 60; i++) tick(sc);
    expect(sc.pressed).toEqual([]); expect(sc.ai.hold.size).toBe(0);
    const idle = scene("BRAWLER"); idle.ai.g.clashManager.active = null;
    expect(AIModes.clashStep(idle.ai)).toBe(null);
  });
});
