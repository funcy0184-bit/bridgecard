// 斷界之拳 V2｜泰坦（COLOSSUS）：震地重踏、2.2x 巨化體型與受擊盒、E 鍵拔樓全壘打、結束 0.45s 縮小硬直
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
  const ColossusSystem = get("ColossusSystem");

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
  g.colossus = new ColossusSystem(g);
  g.fighters = [new Fighter(g, 0, "colossus"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(180 * 16, -1);
  return { g, get };
}

describe("泰坦（COLOSSUS）資料、接線與巨化怪獸物理", () => {
  it("tuning、大廳卡片、F2 與腳本接線完整", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    expect(get("ARCHETYPE_TO_CHAR").COLOSSUS).toBe("colossus");
    expect(read("src/selectScreen.js")).toContain("id: 'COLOSSUS'");
    expect(read("index.html")).toContain('id="f2ColossusGiantDurationSec"');
  });

  it("點按術震地重踏彈飛近身敵人", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    b.x = a.x + 90; b.y = a.y;
    a.skillHoldT = 0.05;
    const st = g.abilities.cast(a, 0, 0, 0);
    expect(st.kind).toBe("colossusStomp");
    expect(b.vy).toBeLessThan(-500);
    expect(g.combo).toContain("TITAN STOMP!");
  });

  it("長按 0.35s 巨化 2.2x（受擊盒放大 2.2x、拼拳優勢、E 鍵拔樓全壘打），3.2s 結束進入 0.45s 縮小硬直", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    const baseHurt = a.hurtbox();
    a.skillHoldT = 0.38;
    const gi = g.abilities.cast(a, 0.4, 0, 0);
    expect(gi.kind).toBe("colossusGiant");
    expect(a.colossusScale).toBeCloseTo(2.2, 2);
    expect(a.hurtbox().w).toBeCloseTo(baseHurt.w * 2.2, 1);
    expect(g.colossus.clashMult(a)).toBeGreaterThan(1.5);

    // 巨化期間按 E 拔樓橫掃全壘打
    b.x = a.x + 140; b.y = a.y; b.recoverableHp = 110;
    const bat = g.abilities.throwInteract(a, 0, 1, 0);
    expect(bat.kind).toBe("colossusBat");
    expect(g.combo).toContain("COLOSSUS HOMERUN!");
    expect(b.recoverableHp).toBe(0);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(2600);

    // 3.2s 結束瞬間恢復原體型並強制進入 0.45s 縮小喘氣硬直
    for (let i = 0; i < 3.25 * 120; i++) g.colossus.update(1 / 120);
    expect(a.colossusScale).toBe(1);
    expect(a.state).toBe("hitstun");
    expect(a.hitstun).toBeGreaterThanOrEqual(0.4);
  });
});
