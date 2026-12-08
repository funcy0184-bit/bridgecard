// 斷界之拳 V4.4 C7：臨界擊潰／無限沙盒（src/combat/critical.js）單元測試——damageLevel、進臨界、三種終結、沙盒不倒、FINISHER_TRIGGER
// 真遊戲裡的命中、KO、3 秒下一局、勝場在灰盒 scripts/break-v43-greybox.mjs（C7 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/combat/critical.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Critical = get("Critical"), V44 = ctx.V44, C = get("C"), EventBus = get("EventBus");
const P = tuning.trackA.critical, FULL = tuning.chargeAndShockwave.shockwaveHeavyThreshold, K = V44.FINISHER_KIND;

function world(matchMode) {
  const texts = [], banners = [];
  const g = { matchMode, mode: "fight", showHud: true, fx: { text: (...a) => texts.push(a), showBanner: (...a) => banners.push(a) } };
  const fighter = (idx, hp = C.HP) => ({ g, idx, hp, ko: false, x: 3000 + idx * 60, y: 1189, h: 88, tier: 2, ch: { name: idx ? "淵" : "崩" } });
  return { g, texts, banners, a: fighter(0), b: fighter(1) };
}
const hit = o => ({ dmg: 100, kb: 2000, tier: 2, dirX: 1, dirY: -0.3, melee: true, chargeMove: false, level: 0, ...o });

describe("數值", () => {
  it("trackA.critical 齊全、合理才開打", () => {
    expect(Critical.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.critical.nextRoundSec;
    expect(Critical.validate(t)).toEqual(["缺數值 trackA.critical.nextRoundSec"]);
    const w = clone(tuning); w.trackA.critical.finisherKbScale = 0.9; w.trackA.critical.nextRoundSec = 0;
    expect(Critical.validate(w)).toEqual(["trackA.critical.finisherKbScale 要 ≥ 1（終結比一般命中重）", "trackA.critical.nextRoundSec 要 > 0"]);
  });
  it("製作人決定：3 秒下一局；終結貫穿至少 Tier 4", () => {
    expect(P.nextRoundSec).toBe(3);
    expect(P.finisherMinTier).toBe(4);
    expect(P.finisherKbScale).toBeGreaterThan(1);
  });
});

describe("damageLevel＝受創累積（不畫血條）", () => {
  it("滿血 0、半血 0.5、打到 0 就是 1，超出範圍會夾住", () => {
    const { a } = world("CRITICAL");
    expect(Critical.damageLevel(a)).toBe(0);
    a.hp = C.HP / 2; expect(Critical.damageLevel(a)).toBe(0.5);
    a.hp = 0; expect(Critical.damageLevel(a)).toBe(1);
    a.hp = -50; expect(Critical.damageLevel(a)).toBe(1);
    a.hp = C.HP * 2; expect(Critical.damageLevel(a)).toBe(0);
  });
});

describe("臨界擊潰：打到 0 不倒、進臨界", () => {
  it("沒設定比賽規則＝臨界擊潰；臨界＝hp 0 而且還沒倒", () => {
    const { a } = world(undefined);
    expect(Critical.mode(a.g)).toBe("CRITICAL");
    a.hp = 0; expect(Critical.isCritical(a)).toBe(true);
    a.ko = true; expect(Critical.isCritical(a)).toBe(false);
  });
  it("扣血跨過 0 那一次提示「臨界」（只一次），之後再扣不會再提示；不會設 ko", () => {
    const { a, texts, banners } = world("CRITICAL");
    a.hp = 150;
    expect(Critical.damage(a, 100)).toBe(false);
    expect(Critical.damage(a, 100)).toBe(true);
    expect(a.hp).toBe(0); expect(a.ko).toBe(false); expect(Critical.isCritical(a)).toBe(true);
    expect(texts.map(t => t[2])).toEqual(["ギィィン…"]); expect(banners.map(b => b[0])).toEqual(["臨界！"]);
    expect(Critical.damage(a, 500)).toBe(false);
    expect(texts).toHaveLength(1);
  });
  it("受身撞牆的保底 1 點：不會被撞進臨界", () => {
    const { a } = world("CRITICAL"); a.hp = 30;
    expect(Critical.damage(a, 500, 1)).toBe(false);
    expect(a.hp).toBe(1); expect(Critical.isCritical(a)).toBe(false);
  });
});

describe("無限沙盒：什麼都打不倒", () => {
  it("hp 停在 0（damageLevel 1），不算臨界、不提示、不會終結", () => {
    const { a, b, texts } = world("SANDBOX"); b.hp = 50;
    expect(Critical.damage(b, 999)).toBe(false);
    expect(b.hp).toBe(0); expect(Critical.damageLevel(b)).toBe(1); expect(Critical.isCritical(b)).toBe(false); expect(texts).toEqual([]);
    for (const h of [hit({ chargeMove: true, level: 1 }), hit({ dunk: true }), hit({ clashDecisive: true })]) expect(Critical.finisher(a.g, a, b, h)).toBe(null);
  });
});

describe("臨界終結：只有吃滿蓄／灌籃／拼拳決勝", () => {
  const crit = () => { const w = world("CRITICAL"); w.b.hp = 0; return w; };
  it("還沒臨界：滿蓄、灌籃都只是普通命中", () => {
    const { a, b } = world("CRITICAL"); b.hp = 1;
    expect(Critical.finisher(a.g, a, b, hit({ chargeMove: true, level: 1 }))).toBe(null);
    expect(Critical.finisher(a.g, a, b, hit({ dunk: true }))).toBe(null);
  });
  it("滿蓄＝蓄力等級 ≥ HEAVY 衝擊波門檻（近身、衝擊波同一個定義）；差一點不算；不是蓄力招不算", () => {
    const { a, b } = crit();
    expect(Critical.finisher(a.g, a, b, hit({ chargeMove: true, level: FULL })).kind).toBe(K.CRITICAL_CHARGE);
    expect(Critical.finisher(a.g, a, b, hit({ chargeMove: true, level: 1, shockwave: "HEAVY", melee: false })).kind).toBe(K.CRITICAL_CHARGE);
    expect(Critical.finisher(a.g, a, b, hit({ chargeMove: true, level: FULL - 0.01 }))).toBe(null);
    expect(Critical.finisher(a.g, a, b, hit({ chargeMove: false, level: 1 }))).toBe(null);
    expect(Critical.finisher(a.g, a, b, hit({ debris: true, melee: false }))).toBe(null);
  });
  it("終結貫穿：擊退 × finisherKbScale、穿透至少 finisherMinTier、finisher 旗標（20 幀）；原本的命中資料不被改到", () => {
    const { a, b } = crit(), h = hit({ dunk: true, tier: 1 });
    const r = Critical.finisher(a.g, a, b, h);
    expect(r.kind).toBe(K.CRITICAL_DUNK);
    expect(r.h).toMatchObject({ kb: 2000 * P.finisherKbScale, tier: P.finisherMinTier, finisher: true, heavy: true, dunk: true });
    expect(h).toMatchObject({ kb: 2000, tier: 1 }); expect(h.finisher).toBeUndefined();
    expect(Critical.finisher(a.g, a, b, hit({ dunk: true, tier: 5 })).h.tier).toBe(5);
  });
  it("拼拳決勝：CRITICAL_CLASH，命中資料原封不動（ClashManager 已經套好貫穿）；優先於灌籃旗標", () => {
    const { a, b } = crit(), h = hit({ clashDecisive: true, dunk: true, finisher: true, kb: 9000 });
    const r = Critical.finisher(a.g, a, b, h);
    expect(r.kind).toBe(K.CRITICAL_CLASH); expect(r.h).toBe(h);
  });
  it("沒有攻擊者（環境傷害）不會終結", () => {
    const { b } = crit();
    expect(Critical.finisher(b.g, null, b, hit({ chargeMove: true, level: 1 }))).toBe(null);
  });
});

describe("FINISHER_TRIGGER（滿蓄／灌籃）", () => {
  it("欄位照這次命中的撞擊資料（ImpactEvent.create 的 x、y、direction、baseForce）、頓幀 finisherMax、通過合約驗證；每次 eventId 不同", () => {
    const { g, a, b, texts } = world("CRITICAL");
    const bus = new EventBus(), seen = []; bus.on("FINISHER_TRIGGER", e => seen.push(e)); g.bus = bus;
    const impact = { x: 3030, y: 1140, direction: { x: 0.8, y: -0.6 }, baseForce: 4200, penetration: 4 };
    a.power = 50;
    Critical.trigger(g, a, b, K.CRITICAL_CHARGE, impact);
    Critical.trigger(g, a, b, K.CRITICAL_DUNK, impact);
    expect(bus.problems).toEqual([]);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ sourceId: 0, targetId: 1, kind: "CRITICAL_CHARGE", position: { x: 3030, y: 1140 }, baseForce: 4200, hitstopFrames: tuning.impact.hitstopFrames.finisherMax });
    expect(seen[0].eventId).not.toBe(seen[1].eventId);
    expect(texts.map(t => t[2])).toEqual(["ドゴォォォン！！", "ドゴォォォン！！"]);
  });
});
