// 斷界之拳 V2｜裂隙（WORMHOLE）：藍橘雙向蟲洞無損傳送、無限落體防無限連上限、2600 安全鎖、空間坍縮與接線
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
  const WormholeSystem = get("WormholeSystem");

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
  g.wormhole = new WormholeSystem(g);
  g.fighters = [new Fighter(g, 0, "wormhole"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(190 * 16, -1);
  return { g, get };
}

describe("裂隙（WORMHOLE）資料、接線與雙門物理", () => {
  it("tuning、大廳卡片、F2 與腳本接線完整", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    expect(get("ARCHETYPE_TO_CHAR").WORMHOLE).toBe("wormhole");
    expect(read("src/selectScreen.js")).toContain("id: 'WORMHOLE'");
    expect(read("index.html")).toContain('id="f2WormholeCollapseRadius"');
  });

  it("依序開藍門與橘門（最多一對 FIFO），被擊飛敵人穿門保留動能、計入連段且 <= 2600", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.skillHoldT = 0.05;
    const r1 = g.abilities.cast(a, 0, 0, 1);
    const r2 = g.abilities.cast(a, 0, 0, -1);
    expect(r1.portal.slot).toBe("blue");
    expect(r2.portal.slot).toBe("orange");
    expect(g.wormhole.portals.length).toBe(2);

    // 自己走路不觸發傳送
    const [pBlue, pOrange] = g.wormhole.portals;
    a.x = pBlue.x; a.y = pBlue.y + 44; a.state = "run"; a.launched = false;
    g.wormhole.update(1 / 120);
    expect(Math.hypot(a.x - pBlue.x, (a.y - 44) - pBlue.y)).toBeLessThan(10);

    // 敵人被擊飛穿過藍門 → 從橘門以相同動能噴出並計入 WORMHOLE DROP!
    b.x = pBlue.x; b.y = pBlue.y + 44; b.vx = 0; b.vy = 1400; b.launched = true;
    g.time += 0.2;
    g.wormhole.update(1 / 120);
    expect(Math.abs(b.y - (pOrange.y + 44))).toBeLessThan(60);
    expect(b.vy).toBeGreaterThan(1000);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(2600);
    expect(g.combo).toContain("WORMHOLE DROP!");
  });

  it("長按 0.35s 空間坍縮閉合兩扇門並將範圍內敵人吸撞擊飛", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.skillHoldT = 0.05;
    g.abilities.cast(a, 0, 1, 0);
    g.abilities.cast(a, 0, -1, 0);
    const p1 = g.wormhole.portals[0];
    b.x = p1.x + 50; b.y = p1.y + 44;
    a.skillHoldT = 0.38;
    const col = g.abilities.cast(a, 0.4, 0, 0);
    expect(col.kind).toBe("wormholeCollapse");
    expect(g.wormhole.portals.length).toBe(0);
    expect(g.combo).toContain("WORMHOLE COLLAPSE!");
  });
});
