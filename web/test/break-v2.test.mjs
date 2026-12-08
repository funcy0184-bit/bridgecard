// 斷界之拳 V2（半自動動漫物理戰鬥）核心系統單元測試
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
  for (const f of ["src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js", "src/camera.js", "src/director.js", "src/abilities.js", "src/fighter.js", "src/ai.js"]) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");

  const g = {
    tune: JSON.parse(JSON.stringify(tuning)),
    W: 1280, H: 720, time: 0, inputLock: false, hitstopT: 0, hitstopTarget: -1,
    sfx: new Sfx(),
    particles: new Particles(400),
    debris: new DebrisPool(100),
    dustBurst() {},
    chargeEnvironmentFX() {},
    onCellDestroyed() {},
    onCollapse() {},
    wallCrashFX() {},
    wallBounceFX() {},
    groundSmashFX() {},
    hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); },
    slowmo() {},
    applyHit(att, def, h) {
      def.hp = Math.max(0, def.hp - h.dmg);
      def.vx = h.dirX * h.kb; def.vy = h.dirY * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      return "hit";
    },
  };
  g.world = new World(g);
  g.fx = new FX(g);
  g.abilities = new AbilitySystem(g);
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

describe("Break V2｜集中參數與減法設計", () => {
  it("tuning.json 通過驗證、戰勢停用、開場即可 100% 蓄力、包含三名角色", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    expect(tuning.momentumEnabled).toBe(false);
    expect(tuning.charge.allowFullAtStart).toBe(true);
    expect(Object.keys(tuning.characters).sort()).toEqual(["breaker", "earthking", "hyakki"]);
  });

  it("鍵位綁定符合 J 攻擊、K 術式、L 防禦、W 跳、S 向下", () => {
    const { get } = bootSim();
    const I = new (get("Input"))(tuning);
    expect(I.bindings.KeyJ).toBe("attack");
    expect(I.bindings.KeyK).toBe("skill");
    expect(I.bindings.KeyL).toBe("defend");
    expect(I.bindings.KeyW).toBe("jump");
    expect(I.bindings.KeyS).toBe("down");
  });
});

describe("Break V2｜三鍵長短按與 Combat Director", () => {
  it("J 點按觸發普攻、長按超過門檻進入蓄力並可蓄至 100% 放開釋放", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    let holdJ = true;
    a.ctrl = { held: k => k === "attack" && holdJ, pressed: () => false, dirX: () => 0, dirY: () => 0, update() {} };
    for (let i = 0; i < 30; i++) a.update(1 / 120);
    expect(a.state).toBe("chargeAttack");
    // 持續長按到滿蓄 100%
    for (let i = 0; i < 200; i++) a.update(1 / 120);
    expect(a.chargeU).toBeCloseTo(1, 5);
    holdJ = false;
    a.update(1 / 120);
    expect(a.state).toBe("attack");
    expect(a.move.chargeU).toBeCloseTo(1, 5);
  });

  it("L 點按觸發閃避、長按進入格擋", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    let holdL = true;
    a.ctrl = { held: k => k === "defend" && holdL, pressed: () => false, dirX: () => 1, dirY: () => 0, update() {} };
    a.update(1 / 120);
    holdL = false;
    a.update(1 / 120);
    expect(a.state).toBe("dodge");
    expect(a.invuln).toBeGreaterThan(0);

    a.reset(172 * 16, 1);
    holdL = true;
    for (let i = 0; i < 20; i++) a.update(1 / 120);
    expect(a.state).toBe("block");
  });

  it("Combat Director：敵人被打飛時點按 J 自動高速追擊，連段依狀態變化招式", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const [a, b] = g.fighters;
    b.x = a.x + 360; b.launched = true;
    expect(CD.shouldAutoChase(a, b, g.tune)).toBe(true);
    a.triggerLightOrChase(0, 0);
    expect(a.state).toBe("chase");

    // 地面連段第 0/1/2 下變化
    a.reset(172 * 16, 1); b.reset(176 * 16, -1);
    a.comboStep = 0; expect(CD.pickLightMove(a, b, g.world, 0, 0, g.tune).id).toBe("jab1");
    a.comboStep = 1; expect(CD.pickLightMove(a, b, g.world, 0, 0, g.tune).id).toBe("jab2");
    a.comboStep = 2; expect(["wallDrive", "upper"]).toContain(CD.pickLightMove(a, b, g.world, 0, 0, g.tune).id);
  });
});

describe("Break V2｜三名角色專屬 K 術式與場景再生", () => {
  it("崩壞者碎石衝擊：隨蓄力增加碎石數量與飛行速度", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    const r0 = g.abilities.cast(a, 0, 1, 0);
    const r1 = g.abilities.cast(a, 1, 1, 0);
    expect(r0.kind).toBe("rubble");
    expect(r1.count).toBeGreaterThan(r0.count);
    expect(g.abilities.projectiles.length).toBe(r0.count + r1.count);
  });

  it("百鬼之主百鬼召喚：低蓄喚小式神包夾，100% 喚巨型式神", () => {
    const { g } = bootSim();
    const a = g.fighters[0]; a.setChar("hyakki");
    const r0 = g.abilities.cast(a, 0.5, 1, 0);
    expect(r0.kind).toBe("shikigami");
    expect(r0.count).toBe(2);
    const rFull = g.abilities.cast(a, 1.0, 1, 0);
    expect(rFull.isGiant).toBe(true);
    expect(g.abilities.shikigami.some(s => s.isGiant)).toBe(true);
  });

  it("地葬之王地脈構築：自動在敵人飛行路徑升起反彈牆，100% 喚多座巨柱", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("earthking");
    b.launched = true; b.vx = 1200; b.onGround = false;
    const r0 = g.abilities.cast(a, 0.5, 1, 0);
    expect(r0.kind).toBe("pillar");
    expect(g.abilities.pillars[0].mode).toBe("bounceWall");
    const rFull = g.abilities.cast(a, 1.0, 1, 0);
    expect(rFull.isFull).toBe(true);
    expect(rFull.count).toBe(4);
  });

  it("場景破壞後會安全再生，且不會把正在格子內的角色卡死", () => {
    const { g } = bootSim();
    const w = g.world, a = g.fighters[0];
    const c = 148, r = w.groundRow - 2;
    expect(w.mat[w.idx(c, r)]).toBeGreaterThan(0);
    w.destroyCell(c, r, {});
    expect(w.mat[w.idx(c, r)]).toBe(0);
    // 把角色站到該格：即使時間到也必須延後再生
    a.x = (c + 0.5) * w.cell; a.y = (r + 1) * w.cell;
    g.time = 20;
    w.updateRegen(0.1);
    expect(w.mat[w.idx(c, r)]).toBe(0);
    // 角色離開後立即安全重建
    a.x = 172 * 16;
    w.regenClock = 0;
    w.updateRegen(0.1);
    expect(w.mat[w.idx(c, r)]).toBeGreaterThan(0);
  });

  it("密集城市佈局：包含至少 16 棟建築、街道矮牆，且不擋住起手站位", () => {
    const { g } = bootSim();
    const w = g.world;
    expect(w.buildings.length).toBeGreaterThanOrEqual(16);
    // 中央交鋒區邊緣矮牆存在
    expect(w.mat[w.idx(164, w.groundRow - 2)]).toBeGreaterThan(0);
    expect(w.mat[w.idx(196, w.groundRow - 2)]).toBeGreaterThan(0);
    // 兩名角色起手站位（172、190）上方保持暢通
    for (const sc of [172, 190]) {
      for (let r = w.groundRow - 5; r < w.groundRow; r++) {
        expect(w.mat[w.idx(sc, r)]).toBe(0);
      }
    }
  });
});
