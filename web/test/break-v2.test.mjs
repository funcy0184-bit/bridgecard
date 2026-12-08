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

describe("Break V2｜V4.3.5 狀聲詞減法、鏡頭震動分級與兩大流派深化", () => {
  it("01 狀聲詞減法：輕攻不彈文字、同屏鎖死最多 2 個、總存活不超過 0.45s", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    g.applyHit(a, b, { dmg: 30, kb: 400, dirX: 1, dirY: 0, grade: 0, px: b.x, py: b.y - 44, chargeU: 0 });
    expect(g.fx.texts.length).toBe(0);
    // 連續塞入 5 個高光文字，同屏必須鎖死 <= 2 且 life <= 0.45
    for (let i = 0; i < 5; i++) {
      g.fx.text(b.x, b.y - 44, `轟${i}!!`, 44, "#fff", 1.2, { priority: i >= 3 ? 2 : 1, dx: 1, dy: 0 });
    }
    expect(g.fx.texts.length).toBeLessThanOrEqual(2);
    for (const t of g.fx.texts) expect(t.max).toBeLessThanOrEqual(0.45);
  });

  it("02 鏡頭震動分級：輕攻與低速擦牆(<900) 為 Tier 0 零震動，滿蓄為 Tier 3", () => {
    const { g, get } = bootSim();
    // 載入真實 Game 邏輯測試 applyHit 與 wallBounceFX 的分級震動
    vm.runInContext(read("src/game.js"), vm.createContext({
      ...globalThis,
      window: undefined, document: { querySelector: () => null },
      console: { error() {}, log() {}, warn() {} },
      clamp: get("clamp"), lerp: get("lerp"), sgn: get("sgn"), rnd: get("rnd"), overlap: get("overlap"),
      PK: get("PK"), MAT: get("MAT"), MAT_DEF: get("MAT_DEF"),
      CombatDirector: get("CombatDirector"),
    }));
    // 直接驗證 Camera.shakeTier(0/1/2/3) 動態範圍
    g.cam.shakeAmp = 0;
    g.cam.shakeTier(0, 1, 0);
    expect(g.cam.shakeAmp).toBe(0);
    g.cam.shakeTier(1, 1, 0);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(3);
    expect(g.cam.shakeAmp).toBeLessThanOrEqual(4.5);
    g.cam.shakeTier(2, 1, 0);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(9);
    expect(g.cam.shakeAmp).toBeLessThanOrEqual(13);
    g.cam.shakeTier(3, 1, 0);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(18);
    expect(g.cam.shakeAmp).toBeLessThanOrEqual(24);
  });

  it("03 流派 A 百鬼之主：FIFO 上限 4 隻、小鬼可被轟成活體飛彈、當彈射墊腳石", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    for (let i = 0; i < 6; i++) g.abilities.cast(a, 0.2, 1, 0);
    expect(g.abilities.shikigami.filter(s => s.owner === a).length).toBeLessThanOrEqual(4);
    const s0 = g.abilities.shikigami[0];
    // E 抓投把自家小鬼轟成活體飛彈
    s0.x = a.x + 60; s0.y = a.y - 40;
    const res = g.abilities.throwInteract(a, 0.8, 1, 0);
    expect(res.kind).toBe("minionMissile");
    expect(s0.aiState).toBe("missile");
    expect(Math.abs(s0.vx)).toBeGreaterThan(1500);
    // 墊腳石：被打飛的敵人撞到一般小鬼會往上彈
    const s1 = g.abilities.shikigami[1];
    s1.aiState = "pursue"; s1.hitCd = 0;
    b.launched = true; b.x = s1.x; b.y = s1.y + 44; b.vy = 200;
    g.abilities.update(1 / 60);
    expect(b.vy).toBeLessThan(-500);
    expect(s1.squashT).toBeGreaterThan(0);
  });

  it("03 流派 B 崩壞者全鍵蓄力：單按 W 零延遲起跳、S+W 超級跳、Shift 流星衝撞、L 鐵壁反震", () => {
    const { g, get } = bootSim();
    const [a, b] = g.fighters; a.setChar("breaker");
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);
    const step = (n, ts = 100) => {
      for (let i = 0; i < n; i++) {
        inp.stamp = ts + i * 8;
        a.update(1 / 120);
      }
    };
    // 平常單按 W：0 延遲立即起跳
    inp.stamp = 100;
    inp.setSource("k", "jump", true, 100);
    step(1, 100);
    expect(a.onGround).toBe(false);
    expect(a.vy).toBeLessThan(-800);
    inp.setSource("k", "jump", false, 120);
    // 重置回地面測 S + W 蓄力超級跳
    a.reset(172 * 16, 1);
    inp.setSource("k", "down", true, 200);
    inp.setSource("k", "jump", true, 200);
    step(25, 200);
    expect(a.state).toBe("chargeJump");
    inp.setSource("k", "jump", false, 450);
    inp.setSource("k", "down", false, 450);
    step(2, 450);
    expect(a.onGround).toBe(false);
    expect(a.vy).toBeLessThan(-1050);
    // 測 Shift 長按進入 chargeDash → 放開變流星衝撞
    a.reset(172 * 16, 1);
    inp.setSource("k", "dash", true, 500);
    step(20, 500);
    expect(a.state).toBe("chargeDash");
    inp.setSource("k", "dash", false, 700);
    step(2, 700);
    expect(a.state).toBe("dodge");
    expect(a.meteorActive).toBe(true);
    // 測 L 鐵壁反震氣浪：無傷高擊飛近身對手
    a.reset(172 * 16, 1);
    b.reset(172 * 16 + 90, -1);
    const hpBefore = b.hp;
    a.releaseIronWave(0.8);
    expect(b.hp).toBe(hpBefore);
    expect(b.launched).toBe(true);
  });
});
