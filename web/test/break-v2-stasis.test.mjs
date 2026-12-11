// 斷界之拳 V2｜凝滯（STASIS）：440px 定身光束、1.80s 空中定格、動能向量箭頭累加、一鍵引爆核爆與超時懲罰
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));

function bootSim() {
  const ctx = vm.createContext({
    console: { error() {}, log() {}, warn() {} },
    performance: { now: () => 1000 },
    Math,
  });
  const files = [
    "src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js",
    "src/camera.js", "src/director.js", "src/abilities.js", "src/prism.js",
    "src/anchor.js", "src/nitro.js", "src/wormhole.js", "src/polarity.js", "src/colossus.js", "src/stasis.js",
    "src/fighter.js", "src/ai.js", "src/game.js",
  ];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");
  const StasisSystem = get("StasisSystem");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "vs_ai", slowT: 0, slowScale: 1,
    sfx: new Sfx(), particles: new Particles(400), debris: new DebrisPool(100),
    dustBurst() {}, chargeEnvironmentFX() {}, onCellDestroyed() {}, onCollapse() {},
    wallCrashFX() {}, wallBounceFX() {}, groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); }, slowmo() {},
    hits: [], combo: [], heat: 0,
    applyHit(att, def, h) {
      if (this.stasis && this.stasis.onFrozenHit(att, def, h)) return "stasis";
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      if (h.comboTag) this.combo.push(h.comboTag);
      return "hit";
    },
    registerComboHit(att, def, o) { if (o.tag) this.combo.push(o.tag); return this.combo.length; },
    odAddHeat() { this.heat++; }, odStealHeat() {},
  };
  g.world = new World(g); g.fx = new FX(g); g.abilities = new AbilitySystem(g);
  g.stasis = new StasisSystem(g);
  g.fighters = [new Fighter(g, 0, "stasis"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

describe("凝滯（STASIS）角色資料、接線與時空定身核爆", () => {
  it("tuning 通過驗證，powerMult 為 0.85x，大廳卡片與 F2 滑桿接線完整", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    const c = tuning.characters.stasis;
    expect(c.archetype).toBe("STASIS");
    expect(c.powerMult).toBeCloseTo(0.85, 2);
    expect(c.color.toLowerCase()).toBe("#eab308");
    expect(get("ARCHETYPE_TO_CHAR").STASIS).toBe("stasis");
    expect(read("src/selectScreen.js")).toContain("id: 'STASIS'");
    for (const id of ["f2StasisDurationSec", "f2StasisMaxRange", "f2StasisMaxLaunchSpeed", "f2StasisPierceThresholdHits"]) {
      expect(read("index.html")).toContain(`id="${id}"`);
    }
  });

  it("光束命中敵人進入 1.80s 絕對定格 → 連灌 5 擊累積動能零震動 → 一鍵引爆觸發 STASIS OVERDRIVE! 與蒸發白血", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    b.x = a.x + 220; b.y = g.world.groundY - 120; b.recoverableHp = 150;
    g.abilities.cast(a, 0, 1, -0.55);
    for (let k = 0; k < 20; k++) g.stasis.update(1 / 60);
    expect(g.stasis.isFrozen(b)).toBe(true);
    const lockY = b.y;

    // 凍結期間狂灌 5 拳：維持絕對定格、0 全局震動、箭頭顏色進階
    g.cam.shakeAmp = 0;
    for (let h = 0; h < 5; h++) {
      const r = g.applyHit(a, b, { dmg: 22, kb: 700, dirX: 1, dirY: -0.1, grade: 1, px: b.x, py: b.y - 44, chargeU: 0 });
      expect(r).toBe("stasis");
    }
    g.stasis.update(1 / 60);
    expect(b.y).toBeCloseTo(lockY, 1);
    expect(g.cam.shakeAmp).toBe(0);

    // 再次點按術一鍵引爆（附帶方向鍵 25% 微調）
    const det = g.abilities.cast(a, 0, 1, -0.5);
    expect(det.kind).toBe("stasisDetonate");
    expect(det.isOverdrive).toBe(true);
    expect(det.speed).toBeGreaterThanOrEqual(1100);
    expect(det.speed).toBeLessThanOrEqual(2650);
    expect(b.recoverableHp).toBe(0);
    expect(b.kbDestructMult).toBeGreaterThanOrEqual(6);
    expect(g.combo).toContain("STASIS OVERDRIVE!");
  });

  it("1.80s 超時未引爆觸發 80% 威力釋放並彈開貼臉的凝滯；未命中光束有 0.22s 硬直", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 空射未命中
    b.x = a.x - 500;
    g.abilities.cast(a, 0, 1, 0);
    for (let k = 0; k < 20; k++) g.stasis.update(1 / 60);
    expect(a.hitstun).toBeGreaterThanOrEqual(0.20);

    // 定格敵人後貼臉貪刀等到 1.80s 超時
    a.hitstun = 0; b.x = a.x + 80; b.y = a.y;
    g.abilities.cast(a, 0, 1, 0);
    for (let k = 0; k < 10; k++) g.stasis.update(1 / 60);
    expect(g.stasis.isFrozen(b)).toBe(true);
    g.applyHit(a, b, { dmg: 22, kb: 800, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 44, chargeU: 0 });
    for (let k = 0; k < 120; k++) g.stasis.update(1 / 60);
    expect(g.stasis.isFrozen(b)).toBe(false);
    expect(Math.abs(a.vx)).toBeGreaterThan(400); // 被微型時空震波彈開
  });
});
