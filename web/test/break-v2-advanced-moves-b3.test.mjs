// 斷界之拳 V2｜進階動作包第三彈（鏡界 × 推進 × 極性 × 泰坦 × 凝滯）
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
    "src/archetypeAdvancedMovesB3.js",
  ];
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    mode: "fight", playMode: "vs_ai", slowT: 0, slowScale: 1, matchElapsed: 0,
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
    registerComboHit(att, def, o) { this.combo.push(typeof o === "string" ? o : o && o.tag); return this.combo.length; },
    odAddHeat() {}, odStealHeat() {},
  };
  g.world = new World(g); g.fx = new FX(g); g.abilities = new AbilitySystem(g);
  g.prism = new (get("PrismSystem"))(g);
  g.nitro = new (get("NitroSystem"))(g);
  g.polarity = new (get("PolaritySystem"))(g);
  g.colossus = new (get("ColossusSystem"))(g);
  g.stasis = new (get("StasisSystem"))(g);
  g.fighters = [new Fighter(g, 0, "prism"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  const api = ctx.OverdriveAdvancedMovesB3;
  const B3 = api.install(g);
  return { g, B3, api };
}

describe("V4.4 進階動作包第三彈：鏡界 × 推進 × 極性 × 泰坦 × 凝滯", () => {
  it("index.html 在 archetypeAdvancedMovesB2.js 後載入第三彈且註冊 10 組新變招", () => {
    const html = read("index.html");
    const i2 = html.indexOf("src/archetypeAdvancedMovesB2.js");
    const i3 = html.indexOf("src/archetypeAdvancedMovesB3.js");
    expect(i2).toBeGreaterThan(0);
    expect(i3).toBeGreaterThan(i2);
    const { api } = bootSim();
    expect(api.VARIANTS.length).toBe(10);
  });

  it("鏡界：光刃穿鏡追擊 (PRISM FLICK!) 與雙鏡聚焦雷射 (TWIN PRISM BEAM!)", () => {
    const { g, B3 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("prism");
    a.chakra = 60;

    // 1. 光刃穿鏡追擊
    const m1 = g.prism.placeMirror(a, 0);
    B3.openPrismFlick(a, b, m1);
    expect(B3.tryPrismFlick(a)).toBe(true);
    expect(g.combo).toContain("PRISM FLICK!");

    // 2. 雙鏡聚焦雷射（夾在兩鏡之間）
    a.x += 220;
    const m2 = g.prism.placeMirror(a, 0);
    b.x = (m1.cx + m2.cx) * 0.5;
    b.y = m1.cy + 44;
    a.onGround = true;
    expect(B3.tryPrismTwinBeam(a, 1)).toBe(true);
    expect(g.combo).toContain("TWIN PRISM BEAM!");
    expect(a.chakra).toBe(40);
  });

  it("推進：滯空折線火箭踢 (ZIGZAG KICK!) 與引爆連鎖火藥桶 (CHAIN IGNITION!)", () => {
    const { g, B3 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("nitro");
    a.onGround = false; a.state = "dodge"; a.y = g.world.groundY - 120;
    b.x = a.x + 48; b.y = a.y + 10;

    expect(B3.tryNitroZigzagKick(a, 1)).toBe(true);
    B3.step(0.02);
    expect(g.combo).toContain("ZIGZAG KICK!");

    a.nitroCharge = 0;
    b.x = a.x + 150; b.y = a.y;
    B3.onNitroGasDetonate(a, a.x + 120, a.y - 40);
    expect(g.combo).toContain("CHAIN IGNITION!");
    expect(a.nitroCharge).toBeCloseTo(0.4, 2);
  });

  it("極性：磁軌天降壓殺 (RAIL DROP!) 與雙極磁浮加速衝刺 (MAGLEV DASH!)", () => {
    const { g, B3 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("polarity");
    g.polarity.applyMark(a, b);

    // 1. 磁軌天降壓殺
    a.onGround = false; a.y = g.world.groundY - 180;
    b.onGround = false; b.y = g.world.groundY - 120;
    expect(B3.tryPolarityRailDrop(a, 1)).toBe(true);
    b.y = g.world.groundY; b.onGround = true;
    B3.step(0.02);
    expect(g.combo).toContain("RAIL DROP!");

    // 2. 磁浮加速衝刺
    b.x = a.x + 40; b.y = a.y;
    a.vx = 600;
    B3.onPolarityMaglevDash(a, 1);
    expect(a.vx).toBeGreaterThan(750);
    B3.step(0.02);
    expect(g.combo).toContain("MAGLEV DASH!");
  });

  it("泰坦：巨人雙手拍蒼蠅 (TITAN CLAP!) 與破城肩撞 (SIEGE SHOULDER!)", () => {
    const { g, B3 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("colossus");
    a.colossusGiantT = 3.0;
    b.x = a.x + 140; b.y = a.y;

    expect(B3.tryColossusTitanClap(a, 1)).toBe(true);
    expect(g.combo).toContain("TITAN CLAP!");

    b.x = a.x + 45; b.y = a.y;
    B3.onColossusSiegeShoulder(a, 1);
    B3.step(0.02);
    expect(g.combo).toContain("SIEGE SHOULDER!");
  });

  it("凝滯：時停閃現繞背 (PHASE BLINK!) 與時停陷阱瞬爆 (TRAP SNAP!)", () => {
    const { g, B3 } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("stasis");

    // 1. 時停閃現繞背
    b.x = a.x + 120; b.y = a.y;
    g.stasis._lockTarget(a, "fighter", b, b.x, b.y);
    expect(B3.tryStasisPhaseBlink(a)).toBe(true);
    expect(a.x).toBeGreaterThan(b.x);
    expect(g.combo).toContain("PHASE BLINK!");

    // 2. 時停陷阱瞬爆抓空中敵人
    g.stasis.reset();
    a.onGround = true; a.facing = 1;
    const tr = g.stasis.placeTrap(a).trap;
    b.x = tr.x + 20; b.y = tr.y - 90; b.onGround = false;
    expect(B3.tryStasisTrapSnap(a, 1)).toBe(true);
    expect(g.stasis.isFrozen(b)).toBe(true);
    expect(g.combo).toContain("TRAP SNAP!");
  });
});
