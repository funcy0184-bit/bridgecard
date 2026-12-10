// 斷界之拳 V2｜極性（POLARITY）：磁力脈衝 N 極標記、全場同極磁暴斥開、空中下+術萬物磁吸與 2600 安全鎖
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
    "src/anchor.js", "src/nitro.js", "src/wormhole.js", "src/polarity.js", "src/colossus.js",
    "src/fighter.js", "src/ai.js", "src/game.js",
  ];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");
  const PolaritySystem = get("PolaritySystem");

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
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      if (h.evaporateGrey) def.recoverableHp = 0;
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      if (h.comboTag) this.combo.push(h.comboTag);
      return "hit";
    },
    registerComboHit(att, def, o) { this.combo.push(o.tag); return this.combo.length; },
    odAddHeat() { this.heat++; }, odStealHeat() {},
  };
  g.world = new World(g); g.fx = new FX(g); g.abilities = new AbilitySystem(g);
  g.polarity = new PolaritySystem(g);
  g.fighters = [new Fighter(g, 0, "polarity"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

describe("極性（POLARITY）資料、接線與磁力物理", () => {
  it("tuning、大廳卡片、F2 與腳本接線完整", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    expect(get("ARCHETYPE_TO_CHAR").POLARITY).toBe("polarity");
    expect(read("src/selectScreen.js")).toContain("id: 'POLARITY'");
    expect(read("index.html")).toContain('id="f2PolarityRepelKb"');
  });

  it("磁力脈衝命中貼 N 極標記；未標記時長按不觸發全場斥飛；標記後長按從遠距暴力斥開並蒸發白血", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 未標記時長按只發普通脈衝（內建破綻）
    a.skillHoldT = 0.40;
    const noMark = g.abilities.cast(a, 0.4, 1, 0);
    expect(noMark.kind).toBe("polarityPulse");

    // 脈衝飛向敵人並貼上 N 極標記
    for (let i = 0; i < 40; i++) g.polarity.update(1 / 120);
    expect(g.polarity.marks.has(b)).toBe(true);

    // 即使拉開遠距離，長按 0.35s 立即全場同極排斥、消耗標記並蒸發白血
    b.x = a.x + 560;
    b.recoverableHp = 90;
    a.skillHoldT = 0.38;
    const rep = g.abilities.cast(a, 0.4, 0, 0);
    expect(rep.kind).toBe("polarityRepel");
    expect(g.polarity.marks.has(b)).toBe(false);
    expect(b.vx).toBeGreaterThan(1200);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(2600);
    expect(b.recoverableHp).toBe(0);
    expect(g.combo).toContain("POLARITY REPEL!");
  });

  it("空中 下＋術 將場上敵方小鬼全數磁吸砸向帶標記敵人", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    g.polarity.applyMark(a, b);
    const imp = { owner: b, x: b.x - 180, y: b.y - 44, vx: 0, vy: 0, hp: 100, aiState: "chase", isGiant: false };
    g.abilities.shikigami.push(imp);
    a.onGround = false; a.skillHoldT = 0.05;
    const st = g.abilities.cast(a, 0, 0, 1);
    expect(st.kind).toBe("magneticStorm");
    expect(imp.owner).toBe(a);
    expect(imp.vx).toBeGreaterThan(1000);
    expect(g.combo).toContain("MAGNETIC STORM!");
  });
});
