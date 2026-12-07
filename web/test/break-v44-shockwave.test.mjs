// 斷界之拳 V4.4 C3：蓄力衝擊波（src/combat/shockwave.js）單元測試——門檻、方向、能量、推進、撞人、撞牆貫穿、事件
// 真遊戲裡（真的放開 K、真的牆）在灰盒 scripts/break-v43-greybox.mjs（C3 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js"]) vm.runInContext(read(f), ctx, { filename: f });
// 戰鬥本體換成記錄用的替身：這裡只測衝擊波自己的規則
vm.runInContext(`
  var calls = { hits: [], impacts: [] };
  var Combat = {
    moveData(att, m, px, py) { return { dmg: 100 * (1 + m.charge), kb: 1000 * (1 + m.charge), guard: 10, dirX: 1, dirY: 0, px, py, tier: att.tier, melee: true, dive: true, fallHeight: 50, inheritedSpeed: m.inheritedSpeed, chargeMove: true, charge: m.charge, moveId: m.d.id }; },
    applyHit(g, att, def, h) { calls.hits.push({ def: def.idx, h }); return def.result || 'hit'; },
  };
  var ImpactEvent = { create: (src, x, y, vx, vy, force, tier) => ({ x, y, force, tier }), emit: (g, e, id) => calls.impacts.push({ e, id }) };
  var Momentum = { normalized: f => (f ? f.power / 100 : 0) };
`, ctx);
vm.runInContext(read("src/combat/shockwave.js"), ctx, { filename: "src/combat/shockwave.js" });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const Shockwave = get("Shockwave"), ShockwaveSystem = get("ShockwaveSystem"), V44 = get("V44"), C = get("C"), calls = get("calls");
const CS = tuning.chargeAndShockwave, SW = tuning.trackA.shockwave, I = tuning.impact;

// 假場景：fighters 兩個；牆由 walls(x,y) 決定，橋接照規格回 CLEAR／STOP／PENETRATE
function scene({ wallAt = () => null, oppAt = { x: 2000, y: 1000 } } = {}) {
  const events = [];
  const bridgeCalls = [];
  const g = {
    bus: { emit: (name, p) => { events.push({ name, p, problems: V44.validate(name, p) }); return true; } },
    worldBridge: {
      resolveWallCollision(ent, ke, n) {
        bridgeCalls.push({ ent, ke, n });
        const kind = wallAt(ent.x, ent.y, ke);
        if (!kind) return V44.wall.clear(ke, { x: n.x * ke, y: n.y * ke });
        if (kind === "STOP") return V44.wall.stop();
        const left = ke * (1 - I.wallKineticDecay) - 100;
        return V44.wall.penetrate("cell:1", left, { x: n.x * left, y: n.y * left });
      },
    },
  };
  const mk = (idx, x, y) => ({ idx, x, y, h: C.F.H, w: C.F.W, facing: 1, tier: 0, power: 40, onGround: true, invuln: 0, ko: false, state: "idle", stats: { hits: 0 },
    hurtbox() { return { x: this.x - 20, y: this.y - 88, w: 40, h: 88 }; } });
  const a = mk(0, 1000, 1000), b = mk(1, oppAt.x, oppAt.y);
  a.opp = b; b.opp = a; g.fighters = [a, b];
  const sys = new ShockwaveSystem(g);
  // level 沒給＝跟 charge 一樣（戰勢滿階：上限 1）
  const move = (charge, aim = { x: 0, y: 0, ground: true }, id = "heavy", level) => ({ id, d: { id, charge: true }, charge, level, aim, hitSet: new Set(), hitAny: false, inheritedSpeed: 300, fallFrom: 0 });
  const run = (w, steps = 400) => { for (let i = 0; i < steps && sys.list.includes(w) && w.alive; i++) sys.update(C.DT); };
  return { g, a, b, sys, move, run, events, bridgeCalls };
}

describe("數值與門檻", () => {
  it("trackA.shockwave 齊全才開打", () => {
    expect(Shockwave.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.shockwave.heavy.maxPierce; t.trackA.shockwave.subStepPx = 0;
    expect(Shockwave.validate(t)).toEqual(["缺數值 trackA.shockwave.heavy.maxPierce", "trackA.shockwave.subStepPx 要大於 0"]);
  });
  it("chargeLevel：< 0.5 不發、0.5～0.8 MEDIUM、≥ 0.8 HEAVY（門檻照製作人的 chargeAndShockwave）", () => {
    expect(Shockwave.tierFor(CS.shockwaveMidThreshold - 0.001)).toBe(null);
    expect(Shockwave.tierFor(CS.shockwaveMidThreshold)).toBe("MEDIUM");
    expect(Shockwave.tierFor(CS.shockwaveHeavyThreshold - 0.001)).toBe("MEDIUM");
    expect(Shockwave.tierFor(CS.shockwaveHeavyThreshold)).toBe("HEAVY");
    expect(Shockwave.tierFor(1)).toBe("HEAVY");
  });
  it("八方向：放開時按的方向；沒按＝面向；地面上往下不算", () => {
    const r = Math.SQRT1_2;
    expect(Shockwave.aim(0, 0, -1, true)).toEqual({ x: -1, y: 0 });
    expect(Shockwave.aim(1, -1, 1, true)).toMatchObject({ x: expect.closeTo(r), y: expect.closeTo(-r) });
    expect(Shockwave.aim(0, -1, 1, true)).toEqual({ x: 0, y: -1 });
    expect(Shockwave.aim(0, 1, 1, true)).toEqual({ x: 1, y: 0 });        // 地面 S：貼地往前
    expect(Shockwave.aim(-1, 1, 1, true)).toEqual({ x: -1, y: 0 });
    expect(Shockwave.aim(0, 1, 1, false)).toEqual({ x: 0, y: 1 });       // 空中 S：往下
  });
  it("沒有放開時的方向（AI、直接出招）：照招式決定", () => {
    const { sys, a, move } = scene();
    const dir = id => { const m = move(0.6, undefined, id); m.aim = null; return sys.spawn(a, m); };
    expect(dir("heavyUp")).toMatchObject({ dx: 0, dy: -1 });
    expect(dir("meteor")).toMatchObject({ dx: 1, dy: 0 });               // 替身站在地上：往下不算
    a.onGround = false; expect(dir("meteor")).toMatchObject({ dx: 0, dy: 1 });
    expect(dir("heavy")).toMatchObject({ dx: 1, dy: 0 });
  });
  it("能量＝impact.baseForce × forceScale，門檻以上多蓄多一點；HEAVY 估計能穿幾道（封頂 maxPierce）", () => {
    expect(Shockwave.energy("MEDIUM", CS.shockwaveMidThreshold)).toBeCloseTo(I.baseForce * SW.medium.forceScale);
    expect(Shockwave.energy("HEAVY", 1)).toBeCloseTo(I.baseForce * SW.heavy.forceScale * (1 + (1 - CS.shockwaveHeavyThreshold) * SW.chargeBonus));
    expect(Shockwave.pierceBlocks("MEDIUM", 99999)).toBe(0);
    const e = Shockwave.energy("HEAVY", CS.shockwaveHeavyThreshold);
    let n = 0; for (let k = e; k >= I.wallBreakThreshold; k *= 1 - I.wallKineticDecay) n++;
    expect(Shockwave.pierceBlocks("HEAVY", e)).toBe(Math.min(n, SW.heavy.maxPierce));
    expect(Shockwave.pierceBlocks("HEAVY", I.wallBreakThreshold - 1)).toBe(0);
    expect(Shockwave.pierceBlocks("HEAVY", 1e12)).toBe(SW.heavy.maxPierce);
  });
});

describe("發射", () => {
  it("蓄不到 0.5、不是蓄力招：不發", () => {
    const { sys, a, move, events } = scene();
    expect(sys.spawn(a, move(0.49))).toBe(null);
    expect(sys.spawn(a, { ...move(0.9), d: { id: "jab", charge: false } })).toBe(null);
    expect(sys.list.length).toBe(0); expect(events.length).toBe(0);
  });
  it("送 SHOCKWAVE_SPAWN：欄位齊全、合約驗得過；位置在胸口往前 spawnOffsetPx", () => {
    const { sys, a, move, events } = scene();
    const w = sys.spawn(a, move(0.85, { x: 1, y: -1, ground: true }));
    expect(w.tier).toBe("HEAVY");
    expect(events.length).toBe(1);
    const { name, p, problems } = events[0];
    expect(name).toBe("SHOCKWAVE_SPAWN"); expect(problems).toEqual([]);
    expect(p).toMatchObject({ sourceId: 0, shockwaveId: w.id, tier: "HEAVY", speed: SW.heavy.speed, radius: SW.heavy.radius, maxRange: SW.heavy.maxRange, chargeLevel: 0.85, battleMomentum: 0.4 });
    expect(p.baseForce).toBeCloseTo(Shockwave.energy("HEAVY", 0.85));
    expect(p.pierceBlocks).toBe(Shockwave.pierceBlocks("HEAVY", p.baseForce));
    expect(p.direction.x).toBeCloseTo(Math.SQRT1_2); expect(p.direction.y).toBeCloseTo(-Math.SQRT1_2);
    expect(p.position.x).toBeCloseTo(a.x + Math.SQRT1_2 * SW.spawnOffsetPx);
    expect(p.position.y).toBeCloseTo(a.y - a.h / 2 - Math.SQRT1_2 * SW.spawnOffsetPx);
    expect(w.penTier).toBe(SW.heavy.minTier);                           // HEAVY 至少滿蓄的穿透等級
    const m = sys.spawn(a, move(0.6)); expect(m.tier).toBe("MEDIUM"); expect(m.penTier).toBe(a.tier);
  });
});

describe("蓄力等級（蓄了上限的幾成）決定級數，力道看蓄力本身", () => {
  it("戰勢 0（上限 0.88）蓄到 0.71＝八成 → HEAVY；事件的 chargeLevel 是等級；打人的力道照蓄力 0.71", () => {
    calls.hits.length = 0;
    const s = scene({ oppAt: { x: 1300, y: 1000 } });
    const w = s.sys.spawn(s.a, s.move(0.71, undefined, "heavy", 0.71 / 0.88));
    expect(w.tier).toBe("HEAVY"); expect(s.events[0].p.chargeLevel).toBeCloseTo(0.71 / 0.88);
    expect(w.energy0).toBeCloseTo(Shockwave.energy("HEAVY", 0.71 / 0.88));
    s.run(w);
    expect(calls.hits[0].h.charge).toBeCloseTo(0.71);
    expect(s.sys.spawn(s.a, s.move(0.71, undefined, "heavy", 0.49))).toBe(null);   // 等級不到五成：不發
  });
});

describe("推進", () => {
  it("每步走 speed × dt，走滿 maxRange 散掉（散掉那一步還留在清單裡，下一步清掉）", () => {
    const { sys, a, move } = scene({ oppAt: { x: -5000, y: 1000 } });
    const w = sys.spawn(a, move(0.6)), x0 = w.x;
    sys.update(C.DT);
    expect(w.x - x0).toBeCloseTo(SW.medium.speed * C.DT);
    const steps = Math.ceil(SW.medium.maxRange / (SW.medium.speed * C.DT));
    for (let i = 1; i < steps; i++) sys.update(C.DT);
    expect(w.alive).toBe(false); expect(w.end).toBe("RANGE");
    expect(w.x - x0).toBeCloseTo(SW.medium.maxRange);
    expect(sys.list).toContain(w);
    sys.update(C.DT); expect(sys.list).not.toContain(w);
  });
});

describe("撞人", () => {
  it("MEDIUM：打到就散；擋得住、不能彈反（melee false）；方向＝波的方向往上抬", () => {
    calls.hits.length = 0;
    const { sys, a, b, move, run } = scene({ oppAt: { x: 1300, y: 1000 } });
    const m = move(0.6), w = sys.spawn(a, m);
    a.move = m; run(w);
    expect(calls.hits.length).toBe(1);
    const { h } = calls.hits[0];
    expect(h).toMatchObject({ melee: false, shockwave: "MEDIUM", dive: false, inheritedSpeed: 0, dirX: 1 });
    expect(h.dirY).toBeCloseTo(-SW.liftY);
    expect(h.dmg).toBeCloseTo(100 * 1.6 * SW.medium.dmgScale); expect(h.kb).toBeCloseTo(1000 * 1.6 * SW.medium.kbScale);
    expect(w.end).toBe("HIT"); expect(m.hitAny).toBe(true); expect(m.hitSet.has(b)).toBe(true); expect(a.stats.hits).toBe(1);
  });
  it("HEAVY：打到人繼續往前；同一招的近身拳已經打到 → 波不再打", () => {
    calls.hits.length = 0;
    const s1 = scene({ oppAt: { x: 1300, y: 1000 } });
    const w = s1.sys.spawn(s1.a, s1.move(0.9)); s1.run(w);
    expect(calls.hits.length).toBe(1); expect(w.end).toBe("RANGE");
    calls.hits.length = 0;
    const s2 = scene({ oppAt: { x: 1300, y: 1000 } });
    const m = s2.move(0.9); m.hitSet.add(s2.b);
    s2.run(s2.sys.spawn(s2.a, m));
    expect(calls.hits.length).toBe(0);
  });
  it("閃掉（無敵中）：不打、也不回頭再打；被擋：一樣算碰到", () => {
    calls.hits.length = 0;
    const s = scene({ oppAt: { x: 1300, y: 1000 } }); s.b.invuln = 1;
    const w = s.sys.spawn(s.a, s.move(0.9));
    for (let i = 0; i < 60 && !w.hitSet.has(s.b); i++) s.sys.update(C.DT);
    expect(w.hitSet.has(s.b)).toBe(true);
    s.b.invuln = 0; s.run(w);
    expect(calls.hits.length).toBe(0); expect(w.hitSet.has(s.b)).toBe(true);
    const t = scene({ oppAt: { x: 1300, y: 1000 } }); t.b.result = "block";
    const m = t.move(0.6), v = t.sys.spawn(t.a, m); t.run(v);
    expect(v.end).toBe("HIT"); expect(t.a.stats.hits).toBe(0);
  });
});

describe("撞牆（只走橋接）", () => {
  const wallFrom = x0 => (x, y, ke) => (x >= x0 ? (ke >= I.wallBreakThreshold ? "PENETRATE" : "STOP") : null);
  it("MEDIUM：碰到第一道牆就停；送一次 IMPACT_EVENT（不附 entityId）", () => {
    calls.impacts.length = 0;
    const s = scene({ wallAt: wallFrom(1200), oppAt: { x: -5000, y: 1000 } });
    const w = s.sys.spawn(s.a, s.move(0.6)); s.run(w);
    expect(w.end).toBe("WALL"); expect(w.pierced).toBe(0);
    expect(calls.impacts.length).toBe(1); expect(calls.impacts[0].id).toBe(null);
    const last = s.bridgeCalls.at(-1);
    expect(last.ent.w).toBeCloseTo(2 * SW.medium.radius * SW.wallBoxScale); expect(last.ent.tier).toBe(0);
    expect(last.n).toEqual({ x: 1, y: 0 });
  });
  it("HEAVY：厚牆裡每一小步照橋接扣能量，扣到打不動（橋接回 STOP）才停；同一道牆只送一次 IMPACT_EVENT", () => {
    calls.impacts.length = 0;
    const s = scene({ wallAt: wallFrom(1200), oppAt: { x: -5000, y: 1000 } });
    const w = s.sys.spawn(s.a, s.move(0.8)); const e0 = w.energy; s.run(w);
    expect(w.end).toBe("WALL"); expect(w.pierced).toBe(1);
    const kes = s.bridgeCalls.filter(c => c.ent.x >= 1200).map(c => c.ke);
    let n = 0; for (let k = e0; k >= I.wallBreakThreshold; k = k * (1 - I.wallKineticDecay) - 100) n++;
    expect(kes.length).toBe(n + 1);                                    // n 次打穿＋最後一次打不動
    for (let i = 1; i < kes.length; i++) expect(kes[i]).toBeLessThan(kes[i - 1]);
    expect(kes.at(-1)).toBeLessThan(I.wallBreakThreshold);
    expect(calls.impacts.length).toBe(1);
  });
  it("HEAVY：隔開的兩道薄牆各算一道、各送一次 IMPACT_EVENT；橋接回 STOP 就停；最多穿 maxPierce 道", () => {
    calls.impacts.length = 0;
    const s = scene({ wallAt: (x, y, ke) => (x >= 1150 && x < 1170 || x >= 1300 && x < 1320 ? "PENETRATE" : null), oppAt: { x: -5000, y: 1000 } });
    const w = s.sys.spawn(s.a, s.move(1)); s.run(w);
    expect(calls.impacts.length).toBe(2); expect(w.pierced).toBe(2); expect(w.end).toBe("RANGE");
    const stop = scene({ wallAt: x => (x >= 1200 ? "STOP" : null), oppAt: { x: -5000, y: 1000 } });
    const v = stop.sys.spawn(stop.a, stop.move(1)); stop.run(v);
    expect(v.end).toBe("WALL"); expect(v.pierced).toBe(0);
    const t = clone(tuning); t.trackA.shockwave.heavy.maxPierce = 1; get("Tuning").use(t);
    try {
      const cap = scene({ wallAt: (x, y, ke) => (x >= 1150 && x < 1170 || x >= 1300 && x < 1320 ? "PENETRATE" : null), oppAt: { x: -5000, y: 1000 } });
      const u = cap.sys.spawn(cap.a, cap.move(1)); cap.run(u);
      expect(u.pierced).toBe(1); expect(u.end).toBe("WALL"); expect(u.x).toBeLessThan(1320);
    } finally { get("Tuning").use(tuning); }
  });
  it("穿過牆再打到人：力道照剩下的能量打折（最少 pierceHitFloor）", () => {
    calls.hits.length = 0;
    const s = scene({ wallAt: (x, y, ke) => (x >= 1150 && x < 1170 ? "PENETRATE" : null), oppAt: { x: 1400, y: 1000 } });
    const w = s.sys.spawn(s.a, s.move(1)); s.run(w);
    expect(calls.hits.length).toBe(1);
    const scale = Math.max(SW.pierceHitFloor, w.energy / w.energy0);
    expect(scale).toBeLessThan(1);
    expect(calls.hits[0].h.kb).toBeCloseTo(1000 * 2 * SW.heavy.kbScale * scale);
  });
});
