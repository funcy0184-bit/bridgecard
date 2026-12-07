// 斷界之拳 V4.4：統一主合約（src/core/v44-master-contract.js）、主調校檔（config/v44-master-tuning.json）、
// 預設場景橋接（src/combat/world-bridge.js）的單元測試
// 只驗合約本身與橋接的回傳格式；遊戲裡的實際手感交給灰盒（scripts/break-v43-greybox.mjs）與製作人實測
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
function load(files = ["src/core/contracts.js", "src/core/v44-master-contract.js"]) {
  const errors = [];
  const ctx = vm.createContext({ console: { error: (...a) => errors.push(a.map(String).join(" ")), log() {}, warn() {} } });
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return { ctx, errors, get: n => vm.runInContext(n, ctx) };
}
const { ctx } = load();
const V44 = ctx.V44, V43C = ctx.V43C;
const clone = o => JSON.parse(JSON.stringify(o));

describe("載入順序與版本", () => {
  it("沒先載 contracts.js 就直接報錯，不會半套掛上", () => {
    expect(() => load(["src/core/v44-master-contract.js"])).toThrow(/contracts\.js/);
  });
  it("版本、凍結、沿用 V43C", () => {
    expect(V44.VERSION).toBe("V4.4-UNIFIED-MASTER");
    expect(V44.CONTRACT_REV).toBe(1);
    expect(Object.isFrozen(V44)).toBe(true);
    expect(V44.V43C).toBe(V43C);
    expect(V44.wall).toBe(V43C.wall);
    expect(V44.SUMMON_TYPES).toBe(V43C.SUMMON_TYPES);
  });
});

describe("1. 角色渲染狀態 CharacterRenderState", () => {
  it("31 個動畫狀態（規格列出的全部）、21 個欄位", () => {
    expect(Object.keys(V44.ANIM_STATES)).toHaveLength(31);
    for (const s of ["IDLE", "DASH_OMNI", "ATTACK_UP_LIGHT", "ATTACK_UP_HEAVY", "CARRY_DASH_DRAG", "WALL_EMBEDDED",
      "CLASH_TELL_POWER", "CLASH_TELL_SPEED", "CLASH_TELL_COUNTER", "CLASH_WIN_PUSH", "CLASH_LOSE_STAGGER"]) expect(V44.ANIM_STATES[s]).toBe(s);
    expect(V44.RENDER_STATE_FIELDS).toEqual(["id", "x", "y", "vx", "vy", "facing", "aimAngle", "animState", "stateTime", "stateNormalized",
      "chargeLevel", "damageLevel", "isHitstop", "hitstopTier", "hitstopJitter", "squashX", "squashY",
      "battleMomentum", "clashRound", "clashAdvantage", "clashTell"]);
  });
  it("make.renderState 一次給齊 21 欄、沒給的用中性值、凍結、通過驗證", () => {
    const s = V44.make.renderState({ id: 0, x: 100, y: 200, animState: "IDLE", facing: -3 });
    expect(Object.keys(s).sort()).toEqual([...V44.RENDER_STATE_FIELDS].sort());
    expect(Object.isFrozen(s)).toBe(true);
    expect(s).toMatchObject({ vx: 0, vy: 0, facing: -1, squashX: 1, squashY: 1, isHitstop: false, hitstopTier: "NONE", clashTell: null, clashRound: 0, clashAdvantage: 0 });
    expect(V44.validateRenderState(s)).toEqual([]);
    // squash 給 0 要保留 0（不是被當成沒給）
    expect(V44.make.renderState({ id: 0, x: 0, y: 0, animState: "IDLE", squashX: 0 }).squashX).toBe(0);
  });
  it("缺欄位、範圍錯、列舉錯都會被抓", () => {
    expect(V44.validateRenderState(null)).toEqual(["CharacterRenderState 不是物件"]);
    const ok = V44.make.renderState({ id: 1, x: 0, y: 0, animState: "RUN" });
    const { clashTell, ...noTell } = ok;
    expect(V44.validateRenderState(noTell)).toEqual(["CharacterRenderState 缺欄位 clashTell"]);
    const bad = { ...ok, facing: 0, chargeLevel: 1.2, damageLevel: -0.1, animState: "FLY", hitstopTier: "HUGE", isHitstop: 1, clashRound: 4, clashAdvantage: 3, clashTell: "ROCK" };
    const got = V44.validateRenderState(bad).join("\n");
    for (const k of ["facing", "chargeLevel", "damageLevel", "animState", "hitstopTier", "isHitstop", "clashRound", "clashAdvantage", "clashTell"]) expect(got).toContain(k);
  });
});

describe("拼拳 RPS 勝負表", () => {
  it("K（POWER）贏 J（SPEED）、J 贏 L（COUNTER）、L 贏 K；同招平手", () => {
    const T = V44.CLASH_TELL;
    expect(V44.CLASH_INPUT).toEqual({ heavy: "POWER", light: "SPEED", block: "COUNTER" });
    expect(V44.clashOutcome(T.POWER, T.SPEED)).toBe(1);
    expect(V44.clashOutcome(T.SPEED, T.COUNTER)).toBe(1);
    expect(V44.clashOutcome(T.COUNTER, T.POWER)).toBe(1);
    expect(V44.clashOutcome(T.SPEED, T.POWER)).toBe(-1);
    expect(V44.clashOutcome(T.COUNTER, T.SPEED)).toBe(-1);
    expect(V44.clashOutcome(T.POWER, T.COUNTER)).toBe(-1);
    for (const t of Object.values(T)) expect(V44.clashOutcome(t, t)).toBe(0);
  });
  it("只有一方出招＝出招的贏；兩邊都沒出＝平手", () => {
    expect(V44.clashOutcome("POWER", null)).toBe(1);
    expect(V44.clashOutcome(null, "COUNTER")).toBe(-1);
    expect(V44.clashOutcome(null, null)).toBe(0);
  });
  it("勝負表是一個圈：每招剛好贏一招、輸一招", () => {
    const tells = Object.values(V44.CLASH_TELL);
    for (const a of tells) {
      const results = tells.filter(b => b !== a).map(b => V44.clashOutcome(a, b)).sort();
      expect(results).toEqual([-1, 1]);
    }
  });
});

describe("2. 事件：SHOCKWAVE_SPAWN、FINISHER_TRIGGER", () => {
  it("V4.3 事件全部保留，新加的兩個是 Track A 發的", () => {
    for (const k of Object.keys(V43C.EVENTS)) expect(V44.EVENTS[k]).toBe(k);
    expect(Object.keys(V44.EVENTS)).toHaveLength(Object.keys(V43C.EVENTS).length + 2);
    expect(V44.SCENE_EVENTS).toBe(V43C.SCENE_EVENTS);
    expect(V44.EVENT_ORIGIN.SHOCKWAVE_SPAWN).toBe("A");
    expect(V44.EVENT_ORIGIN.FINISHER_TRIGGER).toBe("A");
    expect(Object.keys(V44.ALL_EVENTS).sort()).toEqual(Object.keys(V44.PAYLOAD_FIELDS).sort());
  });
  const wave = (o = {}) => V44.make.shockwaveSpawn({ sourceId: 0, shockwaveId: "A-sw-1", tier: "HEAVY", position: { x: 10, y: 20 }, direction: { x: 0, y: -2 },
    speed: 1800, baseForce: 4200, radius: 40, maxRange: 900, chargeLevel: 0.9, pierceBlocks: 6, ...o });
  it("SHOCKWAVE_SPAWN：建出來的通過驗證、方向正規化、選填欄位都有", () => {
    const e = wave();
    expect(V44.validate("SHOCKWAVE_SPAWN", e)).toEqual([]);
    expect(e.direction).toEqual({ x: 0, y: -1 });
    expect(Object.isFrozen(e)).toBe(true);
    for (const k of V44.OPTIONAL_FIELDS.SHOCKWAVE_SPAWN) expect(k in e).toBe(true);
    expect(V44.make.shockwaveSpawn({ ...e, direction: { x: 0, y: 0 } }).direction).toEqual({ x: 1, y: 0 });
  });
  it("SHOCKWAVE_SPAWN：層級、蓄力、向量錯都會被抓", () => {
    expect(V44.validate("SHOCKWAVE_SPAWN", { sourceId: 0 })).toContain("SHOCKWAVE_SPAWN 缺欄位 tier");
    const got = V44.validate("SHOCKWAVE_SPAWN", { ...wave(), tier: "LIGHT", chargeLevel: 1.5, position: { x: 1 } }).join("\n");
    for (const k of ["tier", "chargeLevel", "position"]) expect(got).toContain(k);
  });
  it("FINISHER_TRIGGER：四種終結、頓幀 0～60", () => {
    const e = V44.make.finisherTrigger({ sourceId: 0, targetId: 1, kind: "CLASH_DECISIVE", position: { x: 0, y: 0 }, direction: { x: 3, y: 4 }, baseForce: 9000, hitstopFrames: 20 });
    expect(V44.validate("FINISHER_TRIGGER", e)).toEqual([]);
    expect(e.direction.x).toBeCloseTo(0.6);
    expect(Object.keys(V44.FINISHER_KIND)).toEqual(["CLASH_DECISIVE", "CRITICAL_CHARGE", "CRITICAL_DUNK", "CRITICAL_CLASH"]);
    const got = V44.validate("FINISHER_TRIGGER", { ...e, kind: "KO", hitstopFrames: 99 }).join("\n");
    expect(got).toContain("kind"); expect(got).toContain("hitstopFrames");
  });
  it("舊事件還是交給 V43C 驗證（結果一模一樣）", () => {
    const p = { sourceId: 0 };
    expect(V44.validate("IMPACT_EVENT", p)).toEqual(V43C.validate("IMPACT_EVENT", p));
  });
  it("EventBus 改用 V44：新事件能訂閱派發，內容不合格就擋下", () => {
    const { get, errors } = load(["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js"]);
    const EventBus = get("EventBus"), bus = new EventBus(), got = [];
    expect(EventBus.contract).toBe(get("V44"));
    bus.on("SHOCKWAVE_SPAWN", p => got.push(p.tier));
    bus.on("FINISHER_TRIGGER", p => got.push(p.kind));
    expect(bus.emit("SHOCKWAVE_SPAWN", get("V44").make.shockwaveSpawn({ ...wave(), direction: { x: 1, y: 0 } }))).toBe(true);
    expect(bus.emit("FINISHER_TRIGGER", { sourceId: 0 })).toBe(false);
    expect(got).toEqual(["HEAVY"]);
    expect(errors.join("\n")).toContain("FINISHER_TRIGGER 缺欄位");
  });
});

describe("3. 場景橋接介面與渲染插槽", () => {
  it("7 個方法，validateBridge 會列出缺的", () => {
    expect(V44.WORLD_BRIDGE_METHODS).toEqual(["resolveWallCollision", "checkPlatformGround", "raycastSafeRelease", "queryNearestDebris", "pickupDebris", "spawnThrownDebris", "isBlockAlive"]);
    expect(V44.validateBridge(null)).toEqual(["場景橋接不是物件"]);
    const full = Object.fromEntries(V44.WORLD_BRIDGE_METHODS.map(k => [k, () => null]));
    expect(V44.validateBridge(full)).toEqual([]);
    const { isBlockAlive, ...partial } = full;
    expect(V44.validateBridge(partial)).toEqual(["場景橋接缺方法 isBlockAlive"]);
  });
  it("渲染插槽：預設是空的（用程序骨架），可註冊、可清掉，亂給會報錯", () => {
    const { ctx: c } = load();
    expect(c.V44.characterRenderer).toBe(null);
    expect(c.V44.vfxRenderer).toBe(null);
    const fn = () => true;
    c.V44.registerCharacterRenderer(fn); c.V44.registerVfxRenderer(fn);
    expect(c.V44.characterRenderer).toBe(fn); expect(c.V44.vfxRenderer).toBe(fn);
    c.V44.registerCharacterRenderer(null);
    expect(c.V44.characterRenderer).toBe(null);
    expect(() => c.V44.registerVfxRenderer("draw")).toThrow();
  });
});

describe("4. V4.4 主狀態表", () => {
  it("Dash 換成 DashOmni（Tier 4），新增升空上勾兩個 Tier 3，KO 仍是 Tier 0", () => {
    expect("Dash" in V44.STATE_TIER).toBe(false);
    expect(V44.STATE_TIER.DashOmni).toBe(4);
    expect(V44.STATE_TIER.AttackUpLight).toBe(3);
    expect(V44.STATE_TIER.AttackUpHeavy).toBe(3);
    expect(V44.STATE_TIER.KO).toBe(0);
    expect(V44.TIER).toBe(V43C.TIER);
    // 其他狀態跟 V4.3 一樣
    for (const [s, t] of Object.entries(V43C.STATE_TIER)) if (s !== "Dash") expect(V44.STATE_TIER[s]).toBe(t);
    expect(Object.keys(V44.STATES).sort()).toEqual(Object.keys(V44.STATE_TIER).sort());
  });
});

describe("5. 主調校檔", () => {
  it("製作人給的數值一字不差", () => {
    expect(tuning.version).toBe("V4.4-UNIFIED-MASTER");
    expect(tuning.impact).toEqual({ baseForce: 3000, cameraShake: 1.0, wallKineticDecay: 0.30, wallBreakThreshold: 900, hitstopFrames: { light: 3, heavy: 5, chargeMid: 10, finisherMax: 20 } });   // 物理參數表：輕 3、重 5，終結 20
    expect(tuning.mobility).toEqual({ moveSpeedMultiplier: 1.4, momentumInheritance: 0.45, inputBufferMs: 135, coyoteTimeMs: 100, jumpBufferMs: 120, upAttackLightLift: 1.35, upAttackHeavyLift: 2.5, upAttackApexHangSec: 0.15 });   // 手感精修 O3：製作人把土狼 80→100、跳躍緩衝 100→120
    expect(tuning.chargeAndShockwave).toEqual({ chargeHoldThresholdSec: 0.15, maxChargeMultiplier: 2.6, shockwaveMidThreshold: 0.50, shockwaveHeavyThreshold: 0.80 });
    expect(tuning.grabAndEmbed).toEqual({ grabStartupFrames: 5, carryDurationSec: 1.2, carryExtendedDurationSec: 1.5, grabImmunitySec: 0.5, wallEmbedMaxSec: 0.75 });
    expect(tuning.clashRps).toEqual({ maxRounds: 3, winAdvantageTarget: 2, roundWindowsSec: [0.45, 0.40, 0.35], feintAllowWindowSec: 0.20 });
    expect(tuning.worldAndSummon).toEqual({ regenDelaySec: 12, maxSummonedWallsPerPlayer: 3, freshWallFragileSec: 0.4, pillarCollapseWarningSec: 0.8 });
  });
  it("主調校檔通過驗證", () => {
    expect(V44.validateTuning(tuning)).toEqual([]);
  });
  it("缺鍵、版本錯、交鋒窗不夠、門檻顛倒、頓幀順序錯都會被抓", () => {
    const t1 = clone(tuning); delete t1.mobility.coyoteTimeMs; t1.version = "V4.3";
    const g1 = V44.validateTuning(t1).join("\n");
    expect(g1).toContain("version"); expect(g1).toContain("mobility.coyoteTimeMs");
    const t2 = clone(tuning); t2.clashRps.roundWindowsSec = [0.45, 0.40];
    expect(V44.validateTuning(t2)).toEqual(["clashRps.roundWindowsSec 至少要 3 個"]);
    const t3 = clone(tuning); t3.clashRps.roundWindowsSec = [0.45, -1, 0.35];
    expect(V44.validateTuning(t3)).toEqual(["clashRps.roundWindowsSec 要是正數陣列"]);
    const t4 = clone(tuning); t4.chargeAndShockwave.shockwaveMidThreshold = 0.9;
    expect(V44.validateTuning(t4)).toEqual(["chargeAndShockwave.shockwaveMidThreshold 要小於 shockwaveHeavyThreshold"]);
    const t5 = clone(tuning); t5.impact.hitstopFrames.heavy = 13;
    expect(V44.validateTuning(t5)).toEqual(["impact.hitstopFrames 要 light ≤ heavy ≤ chargeMid ≤ finisherMax"]);
    const t6 = clone(tuning); delete t6.impact.hitstopFrames;
    expect(V44.validateTuning(t6).join("\n")).toContain("impact.hitstopFrames.light");
    expect(V44.validateTuning(null)[0]).toContain("version");
  });
  it("物理參數表：蓄力 5→14、拼拳 11、撞牆 2～5，終結 20", () => {
    expect(tuning.trackA.hitstop).toMatchObject({ chargeMaxFrames: 14, clashFrames: 11, wallImpactMinFrames: 2, wallImpactMaxFrames: 5, impactFrameLevel: 0.75, maxFrames: 14 });
    expect(tuning.impact.hitstopFrames.finisherMax).toBe(20);
  });
});

// ---------- 預設場景橋接：用假的格子世界驗回傳格式 ----------
function bridgeEnv() {
  const { get } = load(["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
    "src/character/state-machine.js", "src/combat/grab.js", "src/combat/world-bridge.js"]);
  get("Tuning").use(tuning);
  const C = get("C"), GridWorldBridge = get("GridWorldBridge"), V = get("V44");
  const mat = new Uint8Array(C.COLS * C.ROWS), tough = new Map();
  const world = {
    mat, H: C.ROWS * C.CELL, calls: [],
    inside: (c, r) => c >= 0 && c < C.COLS && r >= 0 && r < C.ROWS,
    solidCell(c, r) { if (r < 0) return false; if (c < 0 || c >= C.COLS || r >= C.ROWS) return true; return mat[r * C.COLS + c] !== 0; },
    surfaceY(x, y0) { const c = Math.floor(x / C.CELL); for (let r = Math.max(0, Math.floor(y0 / C.CELL)); r < C.ROWS; r++) if (this.solidCell(c, r)) return r * C.CELL; return this.H; },
    impactCells(list, speed, tier, o) { this.calls.push({ list: [...list], speed, tier, o }); for (const i of list) if (speed > (tough.get(i) ?? 500)) mat[i] = 0; return { destroyed: 0, absorb: 150 }; },   // 跟真的 world.impactCells 一樣：absorb 是能量（打碎那幾格的 MATS.absorb 平均）
  };
  const items = [];
  const fighters = [{ idx: 0, x: 0, y: 0, carried: null, tier: 1 }, { idx: 1, x: 0, y: 0, carried: null, tier: 0 }];
  const debris = { nearest: f => items.find(d => d.on && !d.carrier && Math.abs(d.x - f.x) < 100) || null, cells: d => (d.stuck ? [1] : []) };
  const g = { world, debris, fighters };
  const fill = (c0, c1, r0, r1, t) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { mat[r * C.COLS + c] = 1; if (t !== undefined) tough.set(r * C.COLS + c, t); } };
  return { C, V, GridWorldBridge, g, world, items, fill, bridge: new GridWorldBridge(g), TUNE: get("TUNE") };
}

describe("預設場景橋接 GridWorldBridge", () => {
  it("七個方法齊全，通過 validateBridge", () => {
    const { V, bridge } = bridgeEnv();
    expect(V.validateBridge(bridge)).toEqual([]);
  });
  it("resolveWallCollision：沒牆＝CLEAR、打不穿＝STOP、打穿＝PENETRATE（剩下的能量 × (1 − wallKineticDecay) 再扣材質吸收）", () => {
    const { C, bridge, fill, world, TUNE } = bridgeEnv();
    const ent = { x: 50 * C.CELL, y: 50 * C.CELL, w: 20, h: 20, tier: 1 };
    const clear = bridge.resolveWallCollision(ent, 1200, { x: 1, y: 0 });
    expect(clear.kind).toBe("CLEAR");
    fill(49, 51, 49, 51, 5000);                                  // 硬牆
    expect(bridge.resolveWallCollision(ent, 1200, { x: 1, y: 0 }).kind).toBe("STOP");
    world.mat.fill(0); fill(49, 51, 49, 51, 100);                // 軟牆，但能量不到破牆門檻
    expect(bridge.resolveWallCollision(ent, TUNE.impact.wallBreakThreshold - 1, { x: 1, y: 0 }).kind).toBe("STOP");
    world.mat.fill(0); fill(49, 51, 49, 51, 100);
    const pen = bridge.resolveWallCollision(ent, 2000, { x: 3, y: 4 });
    expect(pen.kind).toBe("PENETRATE");
    expect(pen.hostBlockId).toMatch(/^cell:\d+$/);
    expect(pen.kineticEnergy).toBeCloseTo(2000 * (1 - TUNE.impact.wallKineticDecay) - 150);
    expect(pen.velocity.x / pen.velocity.y).toBeCloseTo(3 / 4);
    expect(world.calls.at(-1).o.dirX).toBeCloseTo(0.6);
  });
  it("resolveWallCollision：給了還活著的宿主方塊，只打那一格", () => {
    const { C, bridge, fill, world } = bridgeEnv();
    fill(10, 12, 10, 12, 100);
    const host = `cell:${11 * C.COLS + 11}`;
    expect(bridge.isBlockAlive(host)).toBe(true);
    bridge.resolveWallCollision({ x: 0, y: 0, w: 4, h: 4 }, 2000, { x: 1, y: 0 }, host);
    expect(world.calls.at(-1).list).toEqual([11 * C.COLS + 11]);
    expect(bridge.isBlockAlive(host)).toBe(false);
    expect(bridge.isBlockAlive("block:7")).toBe(false);
  });
  it("checkPlatformGround：回傳腳下表面與宿主方塊；底下沒地回 null", () => {
    const { C, bridge, fill } = bridgeEnv();
    expect(bridge.checkPlatformGround({ x: 100, y: 100, w: 20, h: 40 })).toBe(null);
    fill(0, 40, 80, 80);
    const g = bridge.checkPlatformGround({ x: 100, y: 100, w: 20, h: 40 });
    expect(g.y).toBe(80 * C.CELL);
    expect(g.hostBlockId).toBe(`cell:${80 * C.COLS + Math.floor(110 / C.CELL)}`);
  });
  it("raycastSafeRelease：一路空＝到終點不擋；中途有牆＝停在牆前、blocked", () => {
    const { C, bridge, fill } = bridgeEnv();
    const size = { w: C.F.W, h: C.F.H };
    const free = bridge.raycastSafeRelease({ x: 800, y: 800 }, { x: 900, y: 800 }, size);
    expect(free).toEqual({ x: 900, y: 800, blocked: false });
    fill(55, 60, 30, 60);                                        // x 880～975 有牆
    const hit = bridge.raycastSafeRelease({ x: 800, y: 800 }, { x: 900, y: 800 }, size);
    expect(hit.blocked).toBe(true);
    expect(hit.x + size.w / 2).toBeLessThanOrEqual(55 * C.CELL);
    expect(hit.x).toBeGreaterThanOrEqual(800);
    // 起點就在牆裡：原地、blocked
    expect(bridge.raycastSafeRelease({ x: 900, y: 800 }, { x: 950, y: 800 }, size)).toEqual({ x: 900, y: 800, blocked: true });
  });
  it("殘骸：查詢配固定 id、撿起、丟出；卡在牆裡不丟", () => {
    const { bridge, items, g } = bridgeEnv();
    const d = { on: true, x: 30, y: 0, mass: 4, vx: 5, vy: 5 };
    items.push(d);
    const q1 = bridge.queryNearestDebris(g.fighters[0]), q2 = bridge.queryNearestDebris(g.fighters[0]);
    expect(q1.debrisId).toBe(q2.debrisId);
    expect(q1).toMatchObject({ x: 30, y: 0, mass: 4 });
    expect(bridge.pickupDebris(q1.debrisId, 0)).toBe(true);
    expect(d.carrier).toBe(g.fighters[0]); expect(g.fighters[0].carried).toBe(d);
    expect(bridge.pickupDebris(q1.debrisId, 1)).toBe(false);     // 已經在別人手上
    d.stuck = true;
    expect(bridge.spawnThrownDebris(q1.debrisId, 0, { x: 900, y: -100 })).toBe(false);
    expect(d.carrier).toBe(g.fighters[0]);
    d.stuck = false;
    expect(bridge.spawnThrownDebris(q1.debrisId, 1, { x: 900, y: -100 })).toBe(false);   // 不是拿的人
    expect(bridge.spawnThrownDebris(q1.debrisId, 0, { x: 900, y: -100 })).toBe(true);
    expect(d).toMatchObject({ carrier: null, thrown: true, vx: 900, vy: -100, owner: g.fighters[0], tier: 1 });
    expect(g.fighters[0].carried).toBe(null);
    d.on = false;
    expect(bridge.pickupDebris(q1.debrisId, 0)).toBe(false);     // 消失的殘骸
    expect(bridge.queryNearestDebris(g.fighters[1])).toBe(null);
  });
});
