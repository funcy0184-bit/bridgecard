// 斷界之拳 V4.4 OVERDRIVE IMPACT（src/combat/rock-combat.js）單元測試——調校檢查、恢復時間夾範圍、丟石回報、追擊條件、物件優先
// 真遊戲裡（真的按 J／Q／L／Shift、真的打石頭、真的翻牆）在灰盒 scripts/break-v43-greybox.mjs（OVERDRIVE IMPACT 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/combat/rock-combat.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const RockCombat = get("RockCombat"), Pursuit = get("Pursuit"), C = get("C"), M = get("M"), OI = tuning.trackA.overdriveImpact;
RockCombat.init(get("TUNE"));

// 假世界：只有指定格子是實心
function world(solid = new Set()) {
  const key = (c, r) => `${c},${r}`;
  return {
    mat: new Proxy({}, { get: (_, i) => { const n = Number(i); return solid.has(key(n % C.COLS, Math.floor(n / C.COLS))) ? M.CONCRETE : 0; } }),
    oneWay: null, inside: (c, r) => c >= 0 && r >= 0 && c < C.COLS && r < C.ROWS,
  };
}
function fighters({ oppDx = 400, oppLaunched = true, onGround = false, state = "air", solid, rocks = [] } = {}) {
  const g = { world: world(solid), debris: { items: new Set(rocks) } };
  const a = { g, x: 3000, y: 1200, w: 28, h: 92, facing: 1, onGround, state };
  const b = { g, x: 3000 + oppDx, y: 1200, w: 28, h: 92, launched: oppLaunched, ko: false };
  a.opp = b; b.opp = a; g.fighters = [a, b];
  return { g, a, b };
}
const rock = (x, y = 1188) => ({ on: true, x, y, w: 30, h: 24, vx: 0, vy: 0, carrier: null, thrown: false, hover: 0 });

describe("數值", () => {
  it("掃描 130、追擊 150、翻牆 35、恢復 18（5～40）、地刺 460／0.26 秒／vy −1050、前轟 1450、衝擊波預設關、L／Shift 合併；缺鍵或不合理就不開打", () => {
    expect(OI.pursuit).toEqual({ objectScanPx: 130, maxDistPx: 150 });
    expect(OI.ledge.reachPx).toBe(35);
    expect(OI.regen).toEqual({ delaySec: 18, minSec: 5, maxSec: 40 });
    expect(OI.eruption).toMatchObject({ rangePx: 460, warnSec: 0.26, launchVy: -1050 });
    expect(OI.strike).toMatchObject({ forwardSpeed: 1450, shardCount: 3 });
    expect(OI.shockwaveEnabled).toBe(false);
    expect(OI.defenseKey).toMatchObject({ merged: true, leniencyFrames: 3 });
    expect(OI.speedLines).toEqual({ chargeLevel: 0.75, pierceSpeed: 1800 });
    expect(RockCombat.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.overdriveImpact.pursuit.maxDistPx;
    expect(RockCombat.validate(t)).toEqual(["缺數值 trackA.overdriveImpact.pursuit.maxDistPx"]);
    const t2 = clone(tuning); t2.trackA.overdriveImpact.regen.delaySec = 60;
    expect(RockCombat.validate(t2)).toEqual(["trackA.overdriveImpact.regen.delaySec 要在 minSec～maxSec 之間"]);
    const t3 = clone(tuning); t3.trackA.overdriveImpact.eruption.launchVy = 500;
    expect(RockCombat.validate(t3)).toEqual(["trackA.overdriveImpact.eruption.launchVy 要是負的（往上）"]);
    const t4 = clone(tuning); t4.trackA.overdriveImpact.shockwaveEnabled = "off";
    expect(RockCombat.validate(t4)).toEqual(["trackA.overdriveImpact.shockwaveEnabled 要是 true／false"]);
  });
});

describe("建築恢復時間（F2 面板）", () => {
  it("開機寫進 C.CITY.REGEN_WAIT＝18；setRegen 夾在 5～40", () => {
    expect(C.CITY.REGEN_WAIT).toBe(18);
    expect(RockCombat.setRegen(2)).toBe(5); expect(C.CITY.REGEN_WAIT).toBe(5);
    expect(RockCombat.setRegen(99)).toBe(40); expect(C.CITY.REGEN_WAIT).toBe(40);
    expect(RockCombat.setRegen(12)).toBe(12); expect(get("OI_CONFIG").regen.delaySec).toBe(12);
    RockCombat.setRegen(18);
  });
});

describe("丟石頭有回報", () => {
  it("一般石頭：擊退至少 1500、近水平、grade ≥ 2；重石頭破防；碎片固定往上 1100；沒丟出去的不改", () => {
    const h = RockCombat.payoff({ kb: 300, dirX: 1, dirY: 0, grade: 1 }, { thrown: true, vx: -900, mass: 3, rockShot: "fwd" });
    expect(h).toMatchObject({ kb: 1500, dirX: -1, grade: 2, rock: true }); expect(h.unblockable).toBeUndefined();
    expect(RockCombat.payoff({ kb: 300, dirX: 1, dirY: 0 }, { thrown: true, vx: 900, mass: 6 }).unblockable).toBe(true);
    expect(RockCombat.payoff({ kb: 300, dirX: 1, dirY: 0 }, { thrown: true, vx: 900, mass: 2, rockShot: "shard" })).toMatchObject({ kb: 1100, dirY: -1 });
    // 碎片打得再快也固定 1100（垂直打飛不能飛出地圖頂端；實測照殘骸公式會到 3173）
    expect(RockCombat.payoff({ kb: 3173, dirX: 0, dirY: -1 }, { thrown: true, vx: 300, mass: 2, rockShot: "shard" }).kb).toBe(1100);
    expect(RockCombat.payoff({ kb: 300, dirX: 1, dirY: 0 }, { thrown: false, vx: 0, mass: 6 })).toEqual({ kb: 300, dirX: 1, dirY: 0 });
  });
});

describe("追擊磁鐵（Pursuit.allowed）", () => {
  it("空中＋對手擊飛中＋150 px 內＋前方乾淨 → 可以", () => {
    expect(Pursuit.allowed(fighters({ oppDx: 120 }).a, 1, false)).toBe(true);
  });
  it("地面站著（沒在衝刺、不是衝刺預判）→ 不追；衝刺中可以", () => {
    expect(Pursuit.allowed(fighters({ oppDx: 120, onGround: true, state: "idle" }).a, 1, false)).toBe(false);
    expect(Pursuit.allowed(fighters({ oppDx: 120, onGround: true, state: "dash" }).a, 1, false)).toBe(true);
  });
  it("超過 150 px、對手沒被擊飛 → 不追", () => {
    expect(Pursuit.allowed(fighters({ oppDx: 160 }).a, 1, false)).toBe(false);
    expect(Pursuit.allowed(fighters({ oppDx: 120, oppLaunched: false }).a, 1, false)).toBe(false);
  });
  it("前方有石頭（比對手近）→ 絕不吸", () => {
    expect(Pursuit.allowed(fighters({ oppDx: 140, rocks: [rock(3050)] }).a, 1, false)).toBe(false);
  });
});

describe("物件優先（nearTarget）", () => {
  it("130 px 內的石頭被選中；腳下／背後／太遠的不算", () => {
    expect(RockCombat.nearTarget(fighters({ rocks: [rock(3060)] }).a, 1)).toMatchObject({ type: "rock" });
    expect(RockCombat.nearTarget(fighters({ rocks: [rock(3005)] }).a, 1)).toBeNull();
    expect(RockCombat.nearTarget(fighters({ rocks: [rock(2940)] }).a, 1)).toBeNull();
    expect(RockCombat.nearTarget(fighters({ rocks: [rock(3200)] }).a, 1)).toBeNull();
  });
  it("前方是建築牆面 → 可剝落的牆；地面層、岩盤不算", () => {
    const c = Math.floor(3060 / C.CELL), r = Math.floor((1200 - 50) / C.CELL);
    expect(RockCombat.nearTarget(fighters({ solid: new Set([`${c},${r}`]) }).a, 1)).toMatchObject({ type: "wall", c, r });
  });
  it("對手站在石頭前面（比較近）→ 不搶石頭，照打人", () => {
    expect(RockCombat.nearTarget(fighters({ oppDx: 40, oppLaunched: false, rocks: [rock(3110)] }).a, 1)).toBeNull();
  });
  it("鎖面向：前方有目標時，沒按方向／按後都不轉身；按前照常", () => {
    const { a } = fighters({ rocks: [rock(3060)] });
    expect(RockCombat.lockFacing(a, 0)).toBe(true);
    expect(RockCombat.lockFacing(a, -1)).toBe(true);
    expect(RockCombat.lockFacing(a, 1)).toBe(false);
  });
});
