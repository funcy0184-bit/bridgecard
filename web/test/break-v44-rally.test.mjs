// 斷界之拳 V4.4 D4：反抽接力 Rally（src/combat/rally.js）單元測試——抽波、抽殘骸、越抽越快、疊層、上限、終結種類
// 真遊戲裡（真的出拳抽、真的漏接）在灰盒 scripts/break-v43-greybox.mjs（D4 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js"]) vm.runInContext(read(f), ctx, { filename: f });
vm.runInContext(`var Momentum = { normalized: () => 0 };`, ctx);
for (const f of ["src/combat/critical.js", "src/combat/shockwave.js", "src/combat/rally.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Rally = get("Rally"), Critical = get("Critical"), V44 = get("V44"), R = tuning.trackA.rally;

const fighter = (idx, o = {}) => ({ idx, tier: 1, ko: false, move: { uid: 40 + idx, hitAny: false }, box: null, hitbox() { return this.box; }, ...o });
function scene() {
  const stops = [], texts = [];
  const a = fighter(0), b = fighter(1);
  const g = { fighters: [a, b], hitstop: (s, tier, i) => stops.push({ f: s * 60, tier, i }), fx: { text: (x, y, t) => texts.push(t) },
    shockwaves: { list: [] }, debris: { items: new Set(), box: d => ({ x: d.x - d.w / 2, y: d.y - d.h / 2, w: d.w, h: d.h }) } };
  return { g, a, b, stops, texts };
}
const wave = (owner, o = {}) => ({ alive: true, owner, x: 1000, y: 500, dx: -1, dy: 0, radius: 30, speed: 1600, range: 900, travelled: 600, energy0: 4000, energy: 3000, penTier: 2, hitSet: new Set(), ...o });
const rock = (owner, o = {}) => ({ on: true, thrown: true, carrier: null, owner, mass: 8, x: 1000, y: 500, w: 30, h: 30, vx: -1500, vy: -200, vr: 4, tier: 1, strikeId: 0, hitT: 0.2, ...o });

describe("數值", () => {
  it("每抽一次 +25%；調校檔缺鍵就不開打", () => {
    expect(R.speedMul).toBe(1.25);
    const t = clone(tuning); delete t.trackA.rally.reachPx; expect(Rally.validate(t)).toEqual(["缺數值 trackA.rally.reachPx"]);
    const t2 = clone(tuning); t2.trackA.rally.speedMul = 0.9; expect(Rally.validate(t2)).toEqual(["trackA.rally.speedMul 要 ≥ 1（越抽越快）"]);
    expect(Rally.validate(tuning)).toEqual([]);
  });
  it("疊層：力道 × (1 + powerPerLayer × 層數)，穿透 + 層數、封頂 4", () => {
    expect(Rally.power(0)).toBe(1); expect(Rally.power(2)).toBeCloseTo(1 + 2 * R.powerPerLayer, 9);
    const h = Rally.stack({ dmg: 100, kb: 1000, guard: 10, tier: 2 }, 3);
    expect(h).toMatchObject({ rally: 3, tier: 4, heavy: true });
    expect(h.kb).toBeCloseTo(1000 * (1 + 3 * R.powerPerLayer), 6); expect(h.dmg).toBeCloseTo(100 * (1 + 3 * R.powerPerLayer), 6);
    const same = { dmg: 5, kb: 5, tier: 1 }; expect(Rally.stack(same, 0)).toEqual({ dmg: 5, kb: 5, tier: 1 });
  });
});

describe("抽衝擊波", () => {
  it("出招判定（往外 reachPx）碰到對手的波＝原路抽回、歸自己、+25% 速度、射程重算、頓幀", () => {
    const { g, a, b, stops, texts } = scene();
    const w = wave(b); g.shockwaves.list.push(w);
    a.box = { x: 1000 - 30 - R.reachPx - 40 + 1, y: 480, w: 40, h: 40 };   // 判定框外緣 + reach 剛好碰到波的邊
    expect(Rally.update(g)).toBe(1);
    expect(w).toMatchObject({ owner: a, dx: 1, rally: 1, travelled: 0, penTier: 3 });
    expect(w.dy === 0).toBe(true);
    expect(w.speed).toBeCloseTo(1600 * R.speedMul, 9); expect(w.energy).toBeCloseTo(4000 * R.speedMul, 9);
    expect([...w.hitSet]).toEqual([a]); expect(a.move.hitAny).toBe(true);
    expect(stops).toEqual([{ f: R.hitstopFrames, tier: V44.HITSTOP_TIER.HEAVY, i: 0 }]); expect(texts).toEqual(["バシィッ！"]);
  });
  it("沒出招（沒有判定）、自己的波、碰不到＝不抽", () => {
    const { g, a, b } = scene();
    g.shockwaves.list.push(wave(b), wave(a, { x: 100 }));
    expect(Rally.update(g)).toBe(0);                                      // a 沒判定
    a.box = { x: 0, y: 480, w: 40, h: 40 }; expect(Rally.update(g)).toBe(0);   // 太遠；自己的波也不會碰
    expect(g.shockwaves.list[1].owner).toBe(a); expect(g.shockwaves.list[1].rally).toBeUndefined();
  });
  it("來回互抽：每抽一次再 +25%、疊一層；鎖在 maxSpeed；抽滿 maxRallies 次就抽不動", () => {
    const { g, a, b } = scene();
    const w = wave(b); let who = a;
    for (let i = 0; i < R.maxRallies; i++) { expect(Rally.canWave(w, who)).toBe(true); Rally.wave(g, who, w); who = who === a ? b : a; }
    expect(w.rally).toBe(R.maxRallies); expect(w.speed).toBe(Math.min(R.maxSpeed, 1600 * R.speedMul ** R.maxRallies));
    expect(w.speed).toBeLessThanOrEqual(R.maxSpeed);
    expect(Rally.canWave(w, who)).toBe(false);
  });
  it("抽回去的波打人：Shockwave.hitData 疊層", () => {
    const { a, b } = scene();
    vm.runInContext(`var Combat = { moveData: (att, m, px, py) => ({ dmg: 100, kb: 1000, guard: 10, dirX: 1, dirY: 0, tier: 1 }) };`, ctx);
    const S = get("Shockwave"), w = wave(a, { rally: 2, tier: "MEDIUM", move: { charge: 0.6 }, charge: 0.6, energy: 3000, energy0: 3000 });
    const h = S.hitData(a, w, 0, 0);
    const base = S.hitData(a, { ...w, rally: 0 }, 0, 0);
    expect(h.rally).toBe(2); expect(h.kb / base.kb).toBeCloseTo(Rally.power(2), 9); expect(h.tier).toBe(3);
  });
});

describe("抽殘骸", () => {
  it("丟過來的大殘骸：速度反向 +25%、歸自己、tier 疊層、記住這一拳（不會被當成自己打自己的東西）", () => {
    const { g, a, b } = scene();
    const d = rock(b); g.debris.items.add(d);
    a.box = { x: 1000 - 15 - 40, y: 480, w: 40, h: 40 };
    expect(Rally.update(g)).toBe(1);
    expect(d).toMatchObject({ owner: a, rally: 1, strikeId: a.move.uid, hitT: 0, vr: -4, tier: 2 });
    expect(d.vx).toBeCloseTo(1500 * R.speedMul, 6); expect(d.vy).toBeCloseTo(Math.min(200 * R.speedMul, R.debrisLiftVy), 6);
  });
  it("貼地滑過來（vy≈0）也至少往上 debrisLiftVy：抽成拋物線；往下掉的反過來往上", () => {
    const { g, a, b } = scene();
    const flat = rock(b, { vy: 0 }), fall = rock(b, { vy: 500, x: 1000 });
    Rally.debris(g, a, flat); expect(flat.vy).toBe(R.debrisLiftVy);
    Rally.debris(g, a, fall); expect(fall.vy).toBeCloseTo(Math.min(-500 * R.speedMul, R.debrisLiftVy), 9);
    expect(R.debrisLiftVy).toBeLessThan(0);
  });
  it("小石頭（質量 < debrisMinMass）、沒在飛、被拿著、自己丟的＝不抽", () => {
    const { g, a, b } = scene();
    for (const d of [rock(b, { mass: R.debrisMinMass - 0.1 }), rock(b, { thrown: false }), rock(b, { carrier: b }), rock(a)]) g.debris.items.add(d);
    a.box = { x: 1000 - 15 - 40, y: 480, w: 40, h: 40 };
    expect(Rally.update(g)).toBe(0);
  });
});

describe("漏接＝反抽爆裂", () => {
  it("臨界中被疊過層的東西打中：終結第 3 類 CRITICAL_CLASH（物理拼拳勝出／反抽爆裂）", () => {
    const g = { matchMode: V44.MATCH_MODE.CRITICAL };
    const att = { idx: 0, tier: 1, g }, def = { idx: 1, hp: 0, ko: false, g };
    const fin = Critical.finisher(g, att, def, { kb: 1000, tier: 2, rally: 1 });
    expect(fin.kind).toBe(V44.FINISHER_KIND.CRITICAL_CLASH);
    expect(fin.h).toMatchObject({ finisher: true, tier: Math.max(2, tuning.trackA.critical.finisherMinTier) });
    expect(Critical.finisher(g, att, def, { kb: 1000, tier: 2 })).toBe(null);           // 沒抽過的一般命中打不倒
    expect(Critical.finisher(g, att, { ...def, hp: 10 }, { kb: 1000, rally: 3 })).toBe(null);   // 不在臨界：只是疊層重擊
  });
});
