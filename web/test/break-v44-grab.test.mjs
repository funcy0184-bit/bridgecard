// 斷界之拳 V4.4 C4：E 抓投擴充（src/combat/grab.js）單元測試——投擲種類、高拋、全壘打、灌籃高度加成、超時爆氣彈開
// 真遊戲裡的實際投擲、全壘打、灌籃、爆氣與殘骸走橋接在灰盒 scripts/break-v43-greybox.mjs（C4 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/combat/up-attack.js", "src/combat/grab.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Grab = get("Grab"), UpAttack = get("UpAttack"), G = tuning.trackA.grab, D = tuning.trackA.dive;

describe("數值", () => {
  it("trackA.grab 齊全才開打（含 V4.4 新增 10 個）", () => {
    expect(Grab.validate(tuning)).toEqual([]);
    for (const k of ["tossRisePx", "tossVx", "tossWindowSec", "homeRunKbScale", "homeRunAngleDeg", "homeRunMinTier", "dunkKbScale", "burstVx", "burstVy", "burstRecoilVx"]) {
      const t = clone(tuning); delete t.trackA.grab[k];
      expect(Grab.validate(t)).toEqual([`缺數值 trackA.grab.${k}`]);
    }
  });
});

describe("投擲種類（放開當下的方向）", () => {
  it("K＝零距離爆轟，不管方向", () => {
    for (const [x, y] of [[0, 0], [1, 0], [0, -1], [0, 1], [-1, 1]]) expect(Grab.throwKind(x, y, true)).toBe("BLAST");
  });
  it("只按上＝高拋、只按下＝灌籃，其他六個方向（含沒方向）＝猛擲", () => {
    expect(Grab.throwKind(0, -1, false)).toBe("TOSS");
    expect(Grab.throwKind(0, 1, false)).toBe("DUNK");
    for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]]) expect(Grab.throwKind(x, y, false)).toBe("THROW");
  });
});

describe("高拋 → 全壘打", () => {
  const holder = (o = {}) => ({ facing: 1, tier: 1, g: { time: 10 }, ...o });
  it("高拋：照擊飛的步進剛好升 tossRisePx、微微往前、記住是誰拋的與時間窗", () => {
    const h = holder({ facing: -1 }), v = { vx: 999, vy: 0, onGround: true };
    Grab.toss(h, v);
    expect(v.vx).toBe(-G.tossVx);
    expect(v.vy).toBeCloseTo(-UpAttack.launchVyFor(G.tossRisePx, true));
    expect(Math.abs(UpAttack.riseOf(-v.vy, true) - G.tossRisePx)).toBeLessThan(0.5);
    expect(v.onGround).toBe(false); expect(v.tossedBy).toBe(h); expect(v.tossUntil).toBeCloseTo(10 + G.tossWindowSec);
  });
  const tossed = (h, o = {}) => ({ tossedBy: h, tossUntil: h.g.time + 1, onGround: false, ...o });
  const hit = (o = {}) => ({ kb: 1000, dmg: 50, dirX: 1, dirY: 0, tier: 1, chargeMove: true, ...o });
  it("被自己高拋、還在空中、還在時間內的對手吃到 K 蓄力招＝全壘打：擊退放大、固定角度、穿透至少 homeRunMinTier", () => {
    const h = holder({ facing: -1 }), v = tossed(h), base = hit();
    const r = Grab.homeRun(h, v, base), a = G.homeRunAngleDeg * Math.PI / 180;
    expect(r.homeRun).toBe(true);
    expect(r.kb).toBeCloseTo(1000 * G.homeRunKbScale);
    expect(r.dirX).toBeCloseTo(-Math.cos(a)); expect(r.dirY).toBeCloseTo(-Math.sin(a));
    expect(r.tier).toBe(G.homeRunMinTier);
    expect(r.dmg).toBe(50);
    expect(base).toEqual(hit());                       // 原本的命中資料不被改
    expect(v.tossedBy).toBeNull();                     // 一次性：再打一下就是普通命中
    expect(Grab.homeRun(h, v, hit())).toBeNull();
    expect(Grab.homeRun(h, tossed(h), hit({ tier: 4 })).tier).toBe(4);   // 本來就更高的穿透不降
  });
  it("不是全壘打：不是蓄力招、別人拋的、已經落地、時間過了、沒有出手者", () => {
    const h = holder(), other = holder();
    expect(Grab.homeRun(h, tossed(h), hit({ chargeMove: false }))).toBeNull();
    expect(Grab.homeRun(h, tossed(other), hit())).toBeNull();
    expect(Grab.homeRun(h, tossed(h, { onGround: true }), hit())).toBeNull();
    expect(Grab.homeRun(h, tossed(h, { tossUntil: 9.99 }), hit())).toBeNull();
    expect(Grab.homeRun(null, tossed(h), hit())).toBeNull();
  });
});

describe("灌籃：持有者離地越高越重", () => {
  const holder = (onGround, groundY) => ({ onGround, x: 100, y: 500, w: 30, h: 80,
    g: { worldBridge: groundY === undefined ? undefined : { checkPlatformGround: () => (groundY === null ? null : { y: groundY }) } } });
  it("地上灌籃＝dunkKbScale；空中照俯衝重砸同一套（refFallPx、maxBonus）加成，超過參考高度不再加", () => {
    expect(Grab.dunkScale(holder(true, 500 + D.refFallPx))).toBeCloseTo(G.dunkKbScale);
    expect(Grab.dunkScale(holder(false, 500 + D.refFallPx / 2))).toBeCloseTo(G.dunkKbScale * (1 + 0.5 * D.maxBonus));
    expect(Grab.dunkScale(holder(false, 500 + D.refFallPx))).toBeCloseTo(G.dunkKbScale * (1 + D.maxBonus));
    expect(Grab.dunkScale(holder(false, 500 + D.refFallPx * 3))).toBeCloseTo(G.dunkKbScale * (1 + D.maxBonus));
  });
  it("下面沒地、沒有場景橋接：不加成（不會變成 NaN）", () => {
    expect(Grab.dunkScale(holder(false, null))).toBeCloseTo(G.dunkKbScale);
    expect(Grab.dunkScale(holder(false))).toBeCloseTo(G.dunkKbScale);
  });
});

describe("攜帶超時：對手爆氣彈開", () => {
  // releaseGrab 的替身：照真的解綁那樣，把對手放到安全位置（速度往前，或背離牆）
  function pair({ facing = 1, releaseVx, stolen = false, ko = false } = {}) {
    const states = [], fxRings = [];
    const v = { vx: 0, vy: 0, onGround: true, grabbedBy: null, ch: { color: "#f00" }, x: 140, y: 500 };
    const h = { facing, vx: 50, ko, move: { id: "jab" }, x: 100, y: 500, grabTarget: v,
      g: { fx: { ring: (...a) => fxRings.push(a) }, sfx: { whoosh() {} } },
      setState: s => states.push(s),
      releaseGrab() { this.grabTarget = null; v.grabbedBy = stolen ? {} : null; if (!stolen) v.vx = releaseVx ?? facing * G.releaseVx; } };
    v.grabbedBy = h;
    return { h, v, states, fxRings };
  }
  it("往前彈：對手 burstVx／burstVy、持有者往後退 burstRecoilVx 並進 recoil", () => {
    const { h, v, states, fxRings } = pair({ facing: -1 });
    expect(Grab.burst(h)).toBe(true);
    expect(v.vx).toBe(-G.burstVx); expect(v.vy).toBe(G.burstVy); expect(v.onGround).toBe(false);
    expect(h.vx).toBe(G.burstRecoilVx); expect(h.move).toBeNull();
    expect(states).toEqual(["recoil"]); expect(fxRings).toHaveLength(1);
  });
  it("錨點那頭是牆（放人速度背離牆）：照放人的方向彈，不往牆裡彈", () => {
    const { h, v } = pair({ facing: 1, releaseVx: -G.releaseVx });
    Grab.burst(h);
    expect(v.vx).toBe(-G.burstVx); expect(h.vx).toBe(G.burstRecoilVx);
  });
  it("放人後速度剛好是 0：照持有者面向彈（不能被 sgn(0)=1 帶偏）", () => {
    const { h, v } = pair({ facing: -1, releaseVx: 0 });
    Grab.burst(h);
    expect(v.vx).toBe(-G.burstVx);
  });
  it("對手已經在別人手上：不動他、回 false；持有者倒了不進 recoil", () => {
    const a = pair({ stolen: true });
    expect(Grab.burst(a.h)).toBe(false);
    expect(a.v.vx).toBe(0); expect(a.states).toEqual([]);
    const b = pair({ ko: true });
    expect(Grab.burst(b.h)).toBe(true); expect(b.states).toEqual([]);
  });
});
