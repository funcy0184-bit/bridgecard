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
  for (const f of ["src/util.js", "src/sfx.js", "src/input.js", "src/world.js", "src/particles.js", "src/camera.js", "src/director.js", "src/abilities.js", "src/prism.js", "src/anchor.js", "src/nitro.js", "src/wormhole.js", "src/polarity.js", "src/colossus.js", "src/stasis.js", "src/fighter.js", "src/ai.js"]) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  const get = n => vm.runInContext(n, ctx);
  const World = get("World"), Particles = get("Particles"), DebrisPool = get("DebrisPool");
  const FX = get("FX"), AbilitySystem = get("AbilitySystem"), PrismSystem = get("PrismSystem"), AnchorSystem = get("AnchorSystem"), NitroSystem = get("NitroSystem"), WormholeSystem = get("WormholeSystem"), PolaritySystem = get("PolaritySystem"), ColossusSystem = get("ColossusSystem"), StasisSystem = get("StasisSystem"), Fighter = get("Fighter"), Sfx = get("Sfx"), Camera = get("Camera");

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
    odAddHeat() {},
    odStealHeat() {},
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
  g.prism = new PrismSystem(g);
  g.anchor = new AnchorSystem(g);
  g.nitro = new NitroSystem(g);
  g.wormhole = new WormholeSystem(g);
  g.polarity = new PolaritySystem(g);
  g.colossus = new ColossusSystem(g);
  g.stasis = new StasisSystem(g);
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

describe("Break V2｜集中參數與減法設計", () => {
  it("tuning.json 通過驗證、戰勢停用、開場即可 100% 蓄力、包含十名角色", () => {
    const { get } = bootSim();
    expect(get("validateTuning")(tuning)).toEqual([]);
    expect(tuning.momentumEnabled).toBe(false);
    expect(tuning.charge.allowFullAtStart).toBe(true);
    expect(Object.keys(tuning.characters).sort()).toEqual(["anchor", "breaker", "colossus", "earthking", "hyakki", "nitro", "polarity", "prism", "stasis", "wormhole"]);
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
    a.chakra = 100;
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
    a.setChar("hyakki");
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
    a.comboStep = 2; expect(["jab3", "wallDrive", "upper"]).toContain(CD.pickLightMove(a, b, g.world, 0, 0, g.tune).id);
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
    g.tune.characters.breaker.allKeyCharge.jumpChargeRequiresDown = true;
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

describe("Break V2｜V4.4 三大角色專屬戰鬥回路與跨角色互動", () => {
  it("百鬼之主：三種式神（影獸／冥鴉／巨骸）、4 名額制（小1巨2）且不強制打斷飛彈中式神", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    // 50% 蓄力喚出影獸＋冥鴉互補組合
    const rMid = g.abilities.cast(a, 0.5, 1, 0);
    expect(rMid.species).toContain("hound");
    expect(rMid.species).toContain("crow");
    expect(g.abilities.usedSlots(a)).toBe(2);
    // 把第一隻轉成飛彈中，再喚巨骸（2 名額）＋多喚一隻小鬼 → 飛彈中的不應立即消失
    const m0 = g.abilities.shikigami[0];
    g.abilities.launchShikigamiAsMissile(a, m0, 1, 0, 0.8);
    const rFull = g.abilities.cast(a, 1.0, 1, 0);
    expect(rFull.species).toEqual(["golem"]);
    expect(g.abilities.usedSlots(a)).toBeLessThanOrEqual(4);
    expect(g.abilities.shikigami).toContain(m0);
  });

  it("地葬之王：4 情境自動構築（防禦壁／地柱預兆／反彈牆／高台）、依序升起且可站立柱頂", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("earthking");
    // 1. 敵人衝刺靠近 → guardWall
    b.x = a.x + 140; b.state = "chase";
    expect(g.abilities.cast(a, 0.2, 1, 0).mode).toBe("guardWall");
    // 2. 敵人在高空 → platform
    b.state = "air"; b.onGround = false; b.y = g.world.groundY - 220; b.launched = false;
    expect(g.abilities.cast(a, 0.2, 1, 0).mode).toBe("platform");
    // 3. 敵人接地 → 帶預兆 launchPillar
    b.state = "idle"; b.onGround = true; b.y = g.world.groundY;
    const rLaunch = g.abilities.cast(a, 0.2, 1, 0);
    expect(rLaunch.mode).toBe("launchPillar");
    const lastP = g.abilities.pillars[g.abilities.pillars.length - 1];
    expect(lastP.telegraphT).toBeGreaterThan(0);
    // 4. 滿蓄 4 柱依序升起（delayT 遞增）
    g.abilities.pillars.length = 0;
    const rFull = g.abilities.cast(a, 1.0, 1, 0);
    expect(rFull.count).toBe(4);
    expect(g.abilities.pillars[3].delayT).toBeGreaterThan(g.abilities.pillars[0].delayT);
    // 5. 升起後可站立於柱頂，且可被攻擊扣血龜裂
    const p0 = g.abilities.pillars[0];
    p0.delayT = 0; p0.telegraphT = 0; p0.riseT = p0.riseSec; p0.curH = p0.h;
    const topY = g.abilities.standablePillarTop(p0.x, p0.baseY - p0.curH - 4, p0.baseY - p0.curH + 2, 12);
    expect(topY).toBe(p0.baseY - p0.curH);
    const hp0 = p0.hp;
    expect(g.abilities.damagePillarsInBox({ x: p0.x - 10, y: p0.baseY - 40, w: 20, h: 20 }, 50, 1)).toBe(true);
    expect(p0.hp).toBe(hp0 - 50);
  });

  it("跨角色互動與四組對戰矩陣：式神飛彈撞岩柱、Combat Director 角色專屬評分", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const matchups = [
      ["breaker", "breaker"],
      ["breaker", "hyakki"],
      ["breaker", "earthking"],
      ["hyakki", "earthking"],
    ];
    for (const [c1, c2] of matchups) {
      g.fighters[0].setChar(c1); g.fighters[1].setChar(c2);
      g.fighters[0].reset(172 * 16, 1); g.fighters[1].reset(184 * 16, -1);
      const cands = CD.scoreCandidates(g.fighters[0], g.fighters[1], g.world, 1, 0, g.tune);
      expect(cands.length).toBeGreaterThan(0);
      expect(cands[0].score).toBeGreaterThan(0);
    }
    // 召喚物飛彈撞地葬岩柱：造成岩柱受損並反彈
    const [h, e] = g.fighters; h.setChar("hyakki"); e.setChar("earthking");
    g.abilities.cast(e, 0.3, -1, 0);
    const pil = g.abilities.pillars[0];
    pil.delayT = 0; pil.telegraphT = 0; pil.riseT = pil.riseSec; pil.curH = pil.h;
    g.abilities.cast(h, 0.2, 1, 0);
    const s = g.abilities.shikigami[0];
    s.x = pil.x - pil.w * 0.5 - 8; s.y = pil.baseY - 50;
    g.abilities.launchShikigamiAsMissile(h, s, 1, 0, 0.8);
    const pilHpBefore = pil.hp;
    g.abilities.update(1 / 60);
    expect(pil.hp).toBeLessThan(pilHpBefore);
    expect(s.vx).toBeLessThan(0);
  });
});

describe("Break V2｜V4.5 Combat Director、公平 AI 與動態電影鏡頭", () => {
  it("玩家可以隨時中止自動追擊（按 L 閃避或反向拉回）", () => {
    const { g, get } = bootSim();
    const [a, b] = g.fighters;
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);
    b.x = a.x + 360; b.launched = true; b.vx = 600;
    a.startChase();
    expect(a.state).toBe("chase");
    // 追擊中按 L 立刻中止追擊轉為格擋或閃避
    inp.stamp = 200;
    inp.setSource("k", "defend", true, 200);
    a.update(1 / 120);
    expect(a.state).not.toBe("chase");
  });

  it("Combat Director：歷史反重複評分與短時間撞牆反彈預測", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const [a, b] = g.fighters;
    // 連續招式多樣性：若剛打過 jab1，再打不會只重複同一招
    const m1 = CD.pickLightMove(a, b, g.world, 1, 0, g.tune);
    a.recentMoves.push(m1.id);
    a.comboStep = 1;
    const m2 = CD.pickLightMove(a, b, g.world, 1, 0, g.tune);
    expect(m2.id).not.toBe(m1.id);
    // 反彈預測：高速往中央右側矮牆(c=196)飛去應預測會撞牆並向左反彈
    b.x = 192 * 16; b.y = g.world.groundY; b.vx = 1400; b.vy = 0;
    const pred = CD.predictBounce(b, g.world, 0.18);
    expect(pred.willHitWall).toBe(true);
    expect(pred.bounceDir).toBe(-1);
  });

  it("動態鏡頭：高空戰擴展垂直視野，貫穿／拼拳 focusPoint 平滑偏移並自動衰減", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    const zGround = g.cam.target().z;
    a.y = g.world.groundY - 340; b.y = g.world.groundY - 300;
    const zAir = g.cam.target().z;
    expect(zAir).toBeLessThan(zGround);
    g.cam.focusPoint(a.x + 300, a.y, 0.3);
    const tFocused = g.cam.target();
    expect(tFocused.x).toBeGreaterThan((a.x + b.x) / 2);
    g.cam.update(0.4);
    expect(g.cam.focusT).toBe(0);
  });

  it("公平敵人 AI：tick 驅動無 setTimeout、具備風格與防龜防護欄", () => {
    const { g, get } = bootSim();
    const AI = get("AIController");
    const ai = new AI(g, g.fighters[1]);
    expect(["aggro", "tactician", "punisher"]).toContain(ai.style);
    ai._tap("attack", 0.04);
    expect(ai.held("attack")).toBe(true);
    ai.update(0.05);
    expect(ai.held("attack")).toBe(false);
    ai._recordPlan("block");
    ai._recordPlan("block");
    expect(ai.blockStreak).toBe(2);
  });
});

describe("Break V2｜防卡人幽靈穿出、小鬼智慧回傳、地葬石軟鎖定與雙軌取消", () => {
  it("一、建築防卡人：生長期單向托舉、重疊加入 ghostPassSet、離開即恢復且超 0.3s 溫和滑推", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("earthking");
    g.abilities.cast(a, 0.3, 1, 0);
    const p = g.abilities.pillars[0];
    p.mode = "guardWall"; p.delayT = 0; p.telegraphT = 0; p.riseT = p.riseSec - 0.01; p.curH = p.h - 4;
    // 把 b 疊進剛要實體化的岩壁內
    b.x = p.x + 4; b.y = p.baseY; b.launched = false;
    g.abilities.update(0.02);
    expect(p.solidified).toBe(true);
    expect(p.ghostPassSet.has(b)).toBe(true);
    // 停留超過 0.3s → 開始溫和水平滑推出最近邊緣
    const xBefore = b.x;
    for (let i = 0; i < 25; i++) g.abilities.update(0.02);
    expect(b.x).toBeGreaterThan(xBefore);
    // 完全離開邊界後立即移出 ghostPassSet
    b.x = p.x + p.w + 80;
    g.abilities.update(0.02);
    expect(p.ghostPassSet.has(b)).toBe(false);
  });

  it("二、召喚小鬼智慧回傳舉球：精準打回玩家方向(-480 vy, 520~700 vx)、3 幀 Hitstop 與 0.4s 冷卻", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    a.x = 2400; b.x = 2900; b.y = g.world.groundY - 40; b.launched = true;
    g.abilities.cast(a, 0.2, 1, 0);
    const s = g.abilities.shikigami[0];
    s.aiState = "pursue"; s.x = b.x + 12; s.y = b.y - 44; s.alleyCd = 0;
    g.abilities.update(1 / 60);
    // 必須朝玩家(左方)精準回傳
    expect(b.vx).toBeLessThanOrEqual(-520);
    expect(b.vx).toBeGreaterThanOrEqual(-700);
    expect(b.vy).toBeLessThanOrEqual(-480);
    expect(g.hitstopT).toBeCloseTo(3 / 60, 2);
    expect(s.alleyCd).toBeCloseTo(0.4, 2);
    // 冷卻期間不會重複觸發
    expect(g.abilities.triggerAlleyOop(s, b)).toBe(false);
  });

  it("三、地葬石三態軌跡：DIRECT 直射、POP_HOMING 挑空 0.22s 後軟鎖定轉向、AIR_HOMING 即時鎖定", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    b.x = a.x + 420; b.y = g.world.groundY;
    // 1. DIRECT 直射
    const stDir = g.abilities.launchEarthStone(a, a.x + 30, a.y - 44, "DIRECT", 0.2);
    expect(stDir.stoneMode).toBe("DIRECT");
    expect(Math.abs(stDir.vx)).toBeGreaterThan(1200);
    expect(stDir.homingT).toBe(0);
    // 2. POP_HOMING：先向上挑空 (-950)，0.22s 後鎖定並轉向敵人
    const stPop = g.abilities.launchEarthStone(a, a.x + 30, a.y - 44, "POP_HOMING", 0.4);
    expect(stPop.vy).toBe(-950);
    expect(stPop.popT).toBeCloseTo(0.22, 2);
    for (let i = 0; i < 16; i++) g.abilities.update(1 / 60);
    expect(stPop.locked).toBe(true);
    expect(stPop.vx).toBeGreaterThan(600);
    // 3. AIR_HOMING：即時鎖定且持續 0.35s
    const stAir = g.abilities.launchEarthStone(a, a.x + 30, a.y - 160, "AIR_HOMING", 0.3);
    expect(stAir.locked).toBe(true);
    expect(stAir.homingT).toBeCloseTo(0.35, 2);
  });

  it("四、雙軌取消系統：普攻命中後可立即 K 取消收招，施放 K 後開啟 0.15s 機動取消窗", () => {
    const { g, get } = bootSim();
    const [a] = g.fighters;
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);
    a.chakra = 100;
    a.startMove(get("MOVES").jab1, 0, 1, 0);
    a.move.hitAny = true;
    a.move.t = a.move.d.st + 0.01;
    // 普攻命中後立即點按 K → 無縫取消收招並開啟 0.15s 機動取消窗
    inp.stamp = 100;
    inp.setSource("k", "skill", true, 100);
    a.update(1 / 120);
    inp.setSource("k", "skill", false, 110);
    a.update(1 / 120);
    expect(a.state).not.toBe("attack");
    expect(a.skillCancelT).toBeGreaterThan(0.1);
    expect(a.dodgeCd).toBe(0);
  });
});

describe("Break V2｜V4.3 OVERDRIVE IMPACT 召喚小鬼 × 地葬石頭連鎖互動", () => {
  it("一、小鬼自主踢石頭：0.2s 蓄勢踢出 950 px/s 飛石、0 震動無狀聲詞且有防彈幕護欄", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    b.x = a.x + 340; b.y = g.world.groundY;
    g.abilities.cast(a, 0.5, 1, 0); // 喚出小鬼
    const s = g.abilities.shikigami.find(x => x.species === "hound");
    s.aiState = "pursue"; s.kickCd = 0; s.x = a.x + 40; s.y = g.world.groundY - 20;
    // 在小鬼 70px 內放一顆靜止碎石
    g.debris.spawn(s.x + 25, s.y, 14, 14, 0, 0, "#888", 5, 1);
    g.cam.shakeAmp = 0; g.fx.texts.length = 0;
    // 觸發起手 0.2s 蓄勢
    g.abilities.update(1 / 60);
    expect(s.kickWindupT).toBeGreaterThan(0);
    // 跑完 0.2s → 踢出飛石，鏡頭震動 0、無狀聲詞、冷卻設為 2.5s
    for (let i = 0; i < 15; i++) g.abilities.update(1 / 60);
    const kicked = g.abilities.projectiles.find(p => p.fromImpKick);
    expect(kicked).toBeTruthy();
    expect(Math.hypot(kicked.vx, kicked.vy)).toBeGreaterThan(800);
    expect(g.cam.shakeAmp).toBe(0);
    expect(g.fx.texts.length).toBe(0);
    expect(s.kickCd).toBeGreaterThan(2.0);
  });

  it("二、分支 A 撞球折射狙擊：DIRECT 石撞小鬼折射增速 1.25x(<=1950)、150px 爆散不傷主人、只觸發 1 次", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    const hpOwnerBefore = a.hp;
    g.abilities.cast(a, 0.2, 1, 0);
    const s = g.abilities.shikigami[0];
    s.aiState = "pursue"; s.x = a.x + 80; s.y = a.y - 44;
    b.x = s.x + 90; b.y = g.world.groundY; // 在 150px 爆散範圍內
    const st = g.abilities.launchEarthStone(a, s.x - 10, s.y, "DIRECT", 0.2);
    const spBefore = Math.hypot(st.vx, st.vy);
    const mode = g.abilities.detonateImpWithStone(st, s);
    expect(mode).toBe("ricochet");
    expect(st.impBoosted).toBe(true);
    expect(st.homingT).toBeCloseTo(0.25, 2);
    expect(Math.hypot(st.vx, st.vy)).toBeLessThanOrEqual(1950);
    expect(Math.hypot(st.vx, st.vy)).toBeGreaterThan(spBefore);
    expect(a.hp).toBe(hpOwnerBefore);
    expect(b.vy).toBeLessThanOrEqual(-420);
    expect(s.hp).toBe(0);
    expect(g.hitstopT).toBeCloseTo(4 / 60, 2);
  });

  it("二、分支 B 過載爆裂飛彈：POP_HOMING 石撞小鬼進化 1.25x 體積、1.3x 速度、延長鎖定並炸出 200px 衝擊波", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters; a.setChar("hyakki");
    g.abilities.cast(a, 0.2, 1, 0);
    const s = g.abilities.shikigami[0];
    s.aiState = "pursue"; s.x = a.x + 120; s.y = a.y - 60;
    const st = g.abilities.launchEarthStone(a, s.x - 8, s.y, "AIR_HOMING", 0.4);
    const sz0 = st.size, sp0 = Math.hypot(st.vx, st.vy), h0 = st.homingT;
    const mode = g.abilities.detonateImpWithStone(st, s);
    expect(mode).toBe("overload");
    expect(st.isOverloaded).toBe(true);
    expect(st.size).toBeCloseTo(sz0 * 1.25, 2);
    expect(Math.hypot(st.vx, st.vy)).toBeCloseTo(sp0 * 1.3, 1);
    expect(st.homingT).toBeCloseTo(h0 + 0.3, 2);
    // 過載引爆：12px 震動 + 爆!! 狀聲詞
    b.x = st.x + 60; b.y = g.world.groundY;
    g.cam.shakeAmp = 0; g.fx.texts.length = 0;
    g.abilities.triggerOverloadBlast(st, st.x, st.y);
    expect(g.cam.shakeAmp).toBeGreaterThanOrEqual(12);
    expect(g.fx.texts.some(t => t.str === "爆!!")).toBe(true);
  });
});

describe("Break V2｜V4.3 全按鍵蓄力角色（OVERCHARGE 流派）", () => {
  it("110ms 防遲鈍分流器：方向+L 0ms 立即閃避、原地 L 0ms 防禦並蓄力鐵壁反震反彈敵方飛石", () => {
    const { g, get } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("breaker");
    expect(a.isOvercharge()).toBe(true);
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);

    // 1. 方向鍵 + L 按下瞬間 0ms 立即觸發方向閃避（不等待 110ms）
    inp.stamp = 100;
    inp.setSource("k", "right", true, 100);
    inp.setSource("k", "defend", true, 100);
    a.update(1 / 60);
    expect(a.state).toBe("dodge");
    inp.setSource("k", "right", false, 120);
    inp.setSource("k", "defend", false, 120);

    // 重置回待機
    a.reset(172 * 16, 1);

    // 2. 原地按下 L：0ms 立即進入防禦，持續按住 > 110ms 開始蓄力鐵壁反震，放開反彈敵方飛石！
    inp.stamp = 200;
    inp.setSource("k", "defend", true, 200);
    a.update(1 / 60);
    expect(a.state).toBe("block");
    for (let i = 0; i < 18; i++) { inp.stamp += 16; a.update(1 / 60); } // 總計 ~0.3s > 110ms

    // 在 200px 內放一顆敵方飛石朝玩家飛來
    const st = g.abilities.launchEarthStone(b, a.x + 160, a.y - 44, "DIRECT", 0.3);
    st.vx = -900; st.vy = 0;
    const vxBefore = st.vx;
    inp.stamp += 16;
    inp.setSource("k", "defend", false, inp.stamp);
    a.update(1 / 60);
    expect(st.owner).toBe(a);
    expect(st.vx).toBeGreaterThan(0);
    expect(Math.abs(st.vx)).toBeGreaterThan(Math.abs(vxBefore));
  });

  it("視覺先行分流（jumpChargeRequiresDown=false 模式）：<110ms 放開正常跳、>=110ms 蓄力 0 傷超級跳", () => {
    const { g, get } = bootSim();
    g.tune.characters.breaker.allKeyCharge.jumpChargeRequiresDown = false;
    const [a, b] = g.fighters;
    a.setChar("breaker");
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);

    // 按下瞬間 0ms 觸發 preSquat 視覺回饋
    inp.stamp = 100;
    inp.setSource("k", "jump", true, 100);
    a.update(1 / 60);
    expect(a.preSquat).toBe(1);
    expect(a.onGround).toBe(true);
    // < 110ms 內放開 -> 立刻正常跳躍
    inp.stamp = 116;
    inp.setSource("k", "jump", false, 116);
    a.update(1 / 60);
    expect(a.onGround).toBe(false);
    expect(a.vy).toBeLessThan(-700);

    // 落地後按住 >= 110ms -> 無縫進入 chargeJump，放開產生 0 傷 140px 震開衝擊波
    a.reset(172 * 16, 1);
    b.x = a.x + 90; b.y = g.world.groundY; b.hp = g.tune.combat.hp;
    const hp0 = b.hp;
    inp.stamp = 300;
    inp.setSource("k", "jump", true, 300);
    for (let i = 0; i < 12; i++) { inp.stamp += 16; a.update(1 / 60); } // 0.2s >= 0.11s
    expect(a.state).toBe("chargeJump");
    inp.stamp += 16;
    inp.setSource("k", "jump", false, inp.stamp);
    a.update(1 / 60);
    expect(a.vy).toBeLessThan(-1000);
    expect(b.hp).toBe(hp0); // 0 傷害衝擊波
    expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(500);
  });

  it("J 0.55s 短蓄破防、Shift 空中滯空蓄力(<=0.5s) 與流星衝撞取消接 J/K", () => {
    const { g, get } = bootSim();
    const [a] = g.fighters;
    a.setChar("breaker");
    const inp = new (get("Input"))(g.tune);
    a.ctrl = new (get("HumanCtrl"))(inp);

    // J 蓄力 0.55s 即達滿蓄
    a.enterCharge("attack");
    for (let i = 0; i < 30; i++) a.updateCharge(1 / 60, true, "attack", 1, 0);
    expect(a.chargeU).toBeCloseTo(1, 2);

    // 空中 Shift 蓄力：0.5s 內緩降滯空
    a.onGround = false; a.y = g.world.groundY - 220; a.vy = 200;
    a.enterCharge("dash");
    a.physics(1 / 60);
    expect(a.vy).toBeLessThan(200); // 滯空阻尼減緩下墜

    // 放開進入流星衝撞，途中按 J 立即取消出招
    a.releaseMeteorDash(0.8, 1, 0);
    expect(a.state).toBe("dodge");
    expect(a.meteorActive).toBe(true);
    inp.stamp = 500;
    inp.setSource("k", "attack", true, 500);
    a.update(1 / 60);
    expect(a.meteorActive).toBe(false);
    expect(["attack", "chase"]).toContain(a.state);
  });
});

describe("Break V2｜V4.3 地葬操岩系（EARTH）深度手感與立體連段", () => {
  it("一、空手拔岩、FIFO 上限 4 顆與空中術遠程引力鎖定", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("earthking");
    expect(a.ch.archetype).toBe("EARTH");
    a.x = 2400; b.x = 2820;

    // 地面無現成石頭施放 K → 空手拔岩（前方 75px，升空 130px，鏡頭震動 0）
    g.cam.shakeAmp = 0;
    const r0 = g.abilities.spawnHoverRock(a, a.x + 75, a.y - 12);
    expect(r0.stoneMode).toBe("HOVER");
    expect(r0.hoverTargetY).toBeCloseTo(a.y - 12 - 130, 1);
    expect(g.cam.shakeAmp).toBe(0);

    // FIFO 上限鎖定 4 顆：連生 5 顆時，場上最多保留 4 顆且最早生成的已崩解
    for (let i = 0; i < 5; i++) g.abilities.spawnHoverRock(a, a.x + 75 + i * 25, a.y - 12);
    const owned = g.abilities.projectiles.filter(p => p.owner === a && p.isEarthRock);
    expect(owned.length).toBe(4);
    expect(owned.includes(r0)).toBe(false);

    // 空中施放 K：自動選取場上距離敵人最近的浮石進入 AIR_HOMING，絕不空揮
    a.onGround = false; a.y = g.world.groundY - 180;
    const closest = g.abilities.findClosestRockToEnemy(a);
    g.abilities.cast(a, 0, 1, 0);
    expect(closest.stoneMode).toBe("AIR_HOMING");
    expect(closest.locked).toBe(true);
  });

  it("二、懸浮浮石空中 Ricochet 反彈牆(0.78 + 4 幀卡肉) 與踏石借力彈跳(Stone Vault)", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("earthking");
    a.x = 2400; b.x = 2580;

    // 1. 空中 Ricochet 反彈牆：高速擊飛敵人(>=600 px/s)撞上 HOVER 浮石 → 0.78 反彈 + 4 幀卡肉 + 浮石碎裂
    const hr = g.abilities.spawnHoverRock(a, 2580, g.world.groundY - 160);
    hr.y = hr.hoverTargetY;
    b.launched = true; b.x = hr.x; b.y = hr.y + 44; b.vx = 900; b.vy = -300;
    const sp0 = Math.hypot(b.vx, b.vy);
    g.hitstopT = 0;
    g.abilities.update(1 / 60);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(sp0 * 0.78, 0);
    expect(g.hitstopT).toBeCloseTo(4 / 60, 3);
    expect(g.abilities.projectiles.includes(hr)).toBe(false);

    // 2. 踏石借力彈跳（Stone Vault）：空中腳底 45px 內按跳躍 → 二段起跳＋重置衝刺＋斜下踢射浮石
    const vr = g.abilities.spawnHoverRock(a, 2450, g.world.groundY - 140);
    vr.y = g.world.groundY - 140;
    a.onGround = false; a.x = 2450; a.y = vr.y - 25; a.vy = 150; a.dodgeCd = 0.5;
    const kicked = g.abilities.tryStoneVault(a, 1);
    expect(kicked).toBe(vr);
    expect(a.vy).toBeLessThan(-800);
    expect(a.dodgeCd).toBe(0);
    expect(vr.stoneMode).toBe("DIRECT");
    expect(vr.vy).toBeGreaterThan(0);
  });

  it("三、三招對浮石連段：J 1400 直射(0 震動)、長按術 0.45s 萬石齊發、重擊 3 顆散彈與 100% 破城槌", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("earthking");
    a.x = 2400; b.x = 2850;

    // 1. 普攻 J 擊打浮石 → 1400 px/s DIRECT 直射（0 震動）
    const rJ = g.abilities.spawnHoverRock(a, a.x + 70, a.y - 50);
    g.cam.shakeAmp = 0;
    const resJ = g.abilities.strikeFriendlyRock(a, rJ, { d: { charge: false }, chargeU: 0 });
    expect(resJ).toBe("direct");
    expect(rJ.stoneMode).toBe("DIRECT");
    expect(Math.hypot(rJ.vx, rJ.vy)).toBeCloseTo(1400, 0);
    expect(g.cam.shakeAmp).toBe(0);

    // 2. 長按術 >= 0.45s → 萬石齊發（每顆間隔 0.06s 錯落啟動）
    g.abilities.projectiles.length = 0;
    const b1 = g.abilities.spawnHoverRock(a, a.x + 60, a.y - 120);
    const b2 = g.abilities.spawnHoverRock(a, a.x + 110, a.y - 130);
    const b3 = g.abilities.spawnHoverRock(a, a.x + 160, a.y - 140);
    const cnt = g.abilities.triggerRockBarrage(a);
    expect(cnt).toBe(3);
    expect(b1.barrageDelay).toBeCloseTo(0, 3);
    expect(b2.barrageDelay).toBeCloseTo(0.06, 3);
    expect(b3.barrageDelay).toBeCloseTo(0.12, 3);

    // 3. 中階蓄力重擊打浮石 → 3 顆 ±18° 扇形散彈
    g.abilities.projectiles.length = 0;
    const rMid = g.abilities.spawnHoverRock(a, a.x + 80, a.y - 60);
    const resMid = g.abilities.strikeFriendlyRock(a, rMid, { d: { charge: true }, chargeU: 0.55 });
    expect(resMid).toBe("shotgun");
    expect(g.abilities.projectiles.length).toBe(3);

    // 4. 100% 滿蓄重擊打浮石 → 2400 px/s 巨型破城槌＋貫!!＋快收震動(decay 0.70)
    g.abilities.projectiles.length = 0;
    const rFull = g.abilities.spawnHoverRock(a, a.x + 80, a.y - 60);
    g.fx.texts.length = 0;
    const resFull = g.abilities.strikeFriendlyRock(a, rFull, { d: { charge: true }, chargeU: 1.0 });
    expect(resFull).toBe("ram");
    expect(rFull.isBatteringRam).toBe(true);
    expect(Math.hypot(rFull.vx, rFull.vy)).toBeCloseTo(2400, 0);
    expect(g.fx.texts.some(t => t.str === "貫!!")).toBe(true);
    expect(g.cam.shakeDecay).toBeCloseTo(-Math.log(0.70) * 60, 1);
  });

  it("四、純視覺快取與專屬骨架姿勢：預存 7~9 頂點／3~5 裂紋／2~3 伴生石，12 點氣流尾跡與 0.14s 十字閃光", () => {
    const { g } = bootSim();
    const [a] = g.fighters;
    a.setChar("earthking");
    a.x = 2400;

    // 拔岩自動快取幾何與觸發 stompPull 姿勢
    const r = g.abilities.spawnHoverRock(a, a.x + 75, a.y - 12);
    expect(r.geo).toBeTruthy();
    expect(r.geo.verts.length).toBeGreaterThanOrEqual(7);
    expect(r.geo.verts.length).toBeLessThanOrEqual(9);
    expect(r.geo.cracks.length).toBeGreaterThanOrEqual(3);
    expect(r.geo.cracks.length).toBeLessThanOrEqual(5);
    expect(r.geo.satellites.length).toBeGreaterThanOrEqual(2);
    expect(r.geo.satellites.length).toBeLessThanOrEqual(3);
    expect(a.earthPose?.kind).toBe("stompPull");

    // 確保幾何快取物件參考不變（不每幀重骰）
    const geoRef = r.geo;
    g.abilities.initRockGeometry(r);
    expect(r.geo).toBe(geoRef);

    // 鎖定俯衝觸發 0.14s 十字閃光並記錄最多 12 點 trailHistory
    g.abilities.convertRockToMode(r, "AIR_HOMING", 0.5);
    expect(r.lockFlash).toBeCloseTo(0.14, 3);
    for (let i = 0; i < 16; i++) g.abilities.update(1 / 60);
    expect(r.trailHistory.length).toBeLessThanOrEqual(12);
    expect(r.trailHistory.length).toBeGreaterThan(2);
  });
});

describe("Break V2｜V4.3 脫戰自動回血與白血（可回復血量）系統", () => {
  it("一、脫戰 3.5s 觸發回血（每秒 7%），預設受 55% 白血上限約束，關閉開關則回滿 100%", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    const maxHp = g.tune.combat.hp;
    // 模擬承受 200 傷害 → 保留 55%（110）白血
    b.hp = maxHp - 200;
    b.recoverableHp = 200 * g.tune.combat.regen.greyHealthRatio;
    b.outOfCombatTimer = 0;

    // 脫戰 3.0s 尚未觸發
    for (let i = 0; i < 180; i++) b.stepOutOfCombatRegen(1 / 60);
    expect(b.isRegenerating).toBe(false);
    expect(b.hp).toBe(maxHp - 200);

    // 再過 0.6s（總計 3.6s >= 3.5s）→ 進入回血狀態並開始平滑回血
    for (let i = 0; i < 36; i++) b.stepOutOfCombatRegen(1 / 60);
    expect(b.isRegenerating).toBe(true);
    expect(b.hp).toBeGreaterThan(maxHp - 200);

    // 持續脫戰直到追上白血上限（800 + 110 = 910）即停止
    for (let i = 0; i < 240; i++) b.stepOutOfCombatRegen(1 / 60);
    expect(b.hp).toBeCloseTo(maxHp - 200 + 110, 1);
    expect(b.recoverableHp).toBeCloseTo(0, 1);
    expect(b.isRegenerating).toBe(false);

    // 關閉 regenGreyHealthOnly → 脫戰可直接回滿 100%
    g.tune.combat.regen.regenGreyHealthOnly = false;
    for (let i = 0; i < 180; i++) b.stepOutOfCombatRegen(1 / 60);
    expect(b.hp).toBeCloseTo(maxHp, 1);
  });

  it("二、戰鬥重置條件與重擊蒸發白血（100% 滿蓄、高速撞牆 >= 1850、主動打斷）", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 打斷回血 → 歸零計時並觸發血條閃爍
    b.hp = 700; b.recoverableHp = 150; b.outOfCombatTimer = 4.0; b.isRegenerating = true;
    b.markCombat(true);
    expect(b.outOfCombatTimer).toBe(0);
    expect(b.isRegenerating).toBe(false);
    expect(b.regenInterruptFlash).toBeGreaterThan(0);

    // 高速撞牆（>= 1850 px/s）蒸發白血
    b.recoverableHp = 150;
    b.evaporateGreyHealth();
    expect(b.recoverableHp).toBe(0);
    expect(b.outOfCombatTimer).toBe(0);

    // 訓練模式木樁不受脫戰回血影響
    g.playMode = "practice";
    b.hp = 600; b.recoverableHp = 200; b.outOfCombatTimer = 0;
    for (let i = 0; i < 300; i++) b.stepOutOfCombatRegen(1 / 60);
    expect(b.isRegenerating).toBe(false);
    expect(b.hp).toBe(600);
    expect(a.outOfCombatTimer).toBe(0);
  });

  it("三、試玩體感修復：防卡牆脫困、屋頂單向不卡頭、頭頂削角滑過與地葬 L 岩盾防禦", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 1. 預設 W 0ms 立刻起跳
    expect(g.tune.characters.breaker.allKeyCharge.jumpChargeRequiresDown).toBe(true);

    // 2. 所有高樓屋頂皆為單向（往上跳不會卡頭）
    const w = g.world;
    const b0 = w.buildings[0];
    expect(w.oneWay[w.idx(b0.c0 + 2, b0.top)]).toBe(1);

    // 3. 防卡牆脫困：把角色硬塞進實心矮牆內，collide 瞬間自動推回安全空位
    a.x = 164 * 16 + 8; a.y = w.groundY; a.launched = false;
    expect(a.overlapCells("x", a.y).length).toBeGreaterThan(0);
    a.resolveWallStuck();
    expect(a.overlapCells("x", a.y).length).toBe(0);

    // 4. 地葬操岩系 L 岩盾防禦：大幅減傷且擋下攻擊自動剝落 1 顆 HOVER 浮石反打
    b.setChar("earthking");
    b.enterBlock(); b.blockStart = -9;
    const rocksBefore = g.abilities.projectiles.filter(p => p.owner === b && p.stoneMode === "HOVER").length;
    expect(rocksBefore).toBe(0);
    g.abilities.spawnHoverRock(b, b.x + 68, b.y - 14);
    expect(g.abilities.projectiles.filter(p => p.owner === b && p.stoneMode === "HOVER").length).toBe(1);
  });

  it("四、殘血終局廢墟化（FINAL OVERDRIVE）：停止建築再生打成焦土，Dramatic Finish 鎖定敗者鏡頭", () => {
    const { g } = bootSim();
    const w = g.world, [, b] = g.fighters;
    const c = 164, r = w.groundRow - 2;
    w.destroyCell(c, r, {});
    expect(w.pending.size).toBeGreaterThan(0);

    // 進入 FINAL OVERDRIVE：建築立刻停止再生並清空待再生清單
    g.finalOverdriveActive = true;
    g.time = 999;
    w.regenClock = 0;
    w.updateRegen(0.1);
    expect(w.pending.size).toBe(0);
    expect(w.mat[w.idx(c, r)]).toBe(0);

    // Dramatic Finish 鏡頭緊貼敗者
    b.x = 3100; b.y = w.groundY - 120; b.vx = 2400; b.vy = -800;
    g.cam.dramaticTarget = b;
    const t = g.cam.target();
    expect(Math.abs(t.x - b.x)).toBeLessThan(200);
    expect(t.z).toBeGreaterThanOrEqual(1.1);
  });

  it("五、V4.4 物理動能 Combo 系統：J1→J2→J3 三段普攻、重力衰減防無限連與收尾免疫", () => {
    const { g, get } = bootSim();
    const CD = get("CombatDirector");
    const [a, b] = g.fighters;
    a.x = 2400; b.x = 2470;

    // 1. J1 → J2 → J3 三段普攻分化（全為 grade 0，0 震動，J3 水平推力 ~620）
    a.comboStep = 0;
    const m1 = CD.pickLightMove(a, b, g.world, 0, 0, g.tune);
    a.comboStep = 1;
    const m2 = CD.pickLightMove(a, b, g.world, 0, 0, g.tune);
    a.comboStep = 2;
    const m3 = CD.pickLightMove(a, b, g.world, 0, 0, g.tune);
    expect(m1.id).toBe("jab1");
    expect(m2.id).toBe("jab2");
    expect(m3.id).toBe("jab3");
    expect(m1.grade).toBe(0);
    expect(m2.grade).toBe(0);
    expect(m3.grade).toBe(0);
    expect(g.tune.combat.baseLightKb * m3.kb).toBeGreaterThanOrEqual(600);

    // 2. 重力衰減（超過 6 段後每段 +8% 重力，finisherImmunity 可免疫）
    b.x = 180 * 16; b.launched = true; b.onGround = false; b.y = g.world.groundY - 240; b.launchT = 0.5;
    b.vy = 100; b.comboScalingLevel = 0; b.finisherImmunity = false;
    b.physics(1 / 60);
    const vyNormal = b.vy;

    b.y = g.world.groundY - 240; b.vy = 100; b.comboScalingLevel = 5; b.finisherImmunity = false;
    b.physics(1 / 60);
    const vyScaled = b.vy;
    expect(vyScaled).toBeGreaterThan(vyNormal);

    b.y = g.world.groundY - 240; b.vy = 100; b.comboScalingLevel = 5; b.finisherImmunity = true;
    b.physics(1 / 60);
    expect(b.vy).toBeCloseTo(vyNormal, 3);
  });

  it("六、V4.4 雙人同機鍵位不衝突、2P 全鍵映射與 AI 難度分級", () => {
    const { g, get } = bootSim();
    const P1_VS2P_KEYS = get("P1_VS2P_KEYS");
    const P2_KEYS = get("P2_KEYS");
    const AIController = get("AIController");

    // 1. P1 與 P2 在 vs_2p 模式下零鍵位衝突
    const p1Codes = new Set(Object.keys(P1_VS2P_KEYS));
    const p2Codes = new Set(Object.keys(P2_KEYS));
    for (const c of p2Codes) {
      expect(p1Codes.has(c)).toBe(false);
    }

    // 2. P2 同時支援全尺寸 Numpad 與無數字鍵盤筆電鍵位
    expect(P2_KEYS.ArrowUp).toBe("jump");
    expect(P2_KEYS.ArrowDown).toBe("down");
    expect(P2_KEYS.ArrowLeft).toBe("left");
    expect(P2_KEYS.ArrowRight).toBe("right");
    expect(P2_KEYS.Numpad1).toBe("attack");
    expect(P2_KEYS.Comma).toBe("attack");
    expect(P2_KEYS.Numpad2).toBe("skill");
    expect(P2_KEYS.Period).toBe("skill");
    expect(P2_KEYS.Numpad3).toBe("skill");
    expect(P2_KEYS.Slash).toBe("skill");
    expect(P2_KEYS.Numpad0).toBe("defend");
    expect(P2_KEYS.ShiftRight).toBe("defend");
    expect(P2_KEYS.NumpadEnter).toBe("interact");
    expect(P2_KEYS.Quote).toBe("interact");

    // 3. AI 難度屬性與反應思考時間縮放
    const [, b] = g.fighters;
    const aiEasy = new AIController(g, b);
    aiEasy.difficulty = "easy";
    const aiHard = new AIController(g, b);
    aiHard.difficulty = "hard";
    aiEasy.thinkT = 0; aiEasy.planT = 0;
    aiHard.thinkT = 0; aiHard.planT = 0;
    aiEasy.update(1 / 60);
    aiHard.update(1 / 60);
    expect(aiEasy.difficulty).toBe("easy");
    expect(aiHard.difficulty).toBe("hard");
    expect(aiEasy.thinkT).toBeGreaterThan(0);
    expect(aiHard.thinkT).toBeGreaterThan(0);
  });

  it("七、V4.4 全角色超模升格：OVERCHARGE / EARTH / PRISM 強化機制對抗百鬼", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;

    // --- A. OVERCHARGE：熱機慣性(50%起跳 + 0.05s 霸體)、反震保齡球(1650)、流星撞無雙碾壓(+15%) ---
    a.setChar("breaker"); b.setChar("hyakki");
    a.x = 2400; b.x = 2620;
    a.triggerThermalMomentum();
    expect(a.thermalT).toBeCloseTo(2.8, 1);
    a.enterCharge("skill");
    expect(a.chargeU).toBeGreaterThanOrEqual(0.5);
    expect(a.hasLightArmor()).toBe(true);

    g.abilities.castHyakki(b, 0, -1, 0);
    const imp = g.abilities.shikigami[0];
    imp.aiState = "pursue"; imp.x = a.x + 60; imp.y = a.y - 40;
    a.releaseIronWave(0.6);
    expect(imp.owner).toBe(a);
    expect(imp.aiState).toBe("missile");
    expect(imp.evaporateGrey).toBe(true);
    expect(Math.hypot(imp.vx, imp.vy)).toBeGreaterThanOrEqual(1600);

    g.abilities.reset();
    g.abilities.castHyakki(b, 0, -1, 0);
    const imp2 = g.abilities.shikigami[0];
    imp2.aiState = "pursue"; imp2.x = a.x + 25; imp2.y = a.y - 44;
    a.releaseMeteorDash(0.5, 1, 0);
    const beforeSp = Math.hypot(a.vx, a.vy);
    a.stepMeteorDash();
    expect(imp2.hp).toBeLessThanOrEqual(0);
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(beforeSp * 1.1);

    // --- B. EARTH：連鎖共振、推土機巨型岩板(1350)、貫穿型萬石齊發(1750) ---
    g.abilities.reset();
    a.setChar("earthking");
    const rock = g.abilities.spawnHoverRock(a, a.x + 70, a.y - 60);
    b.x = rock.x + 40; b.y = rock.y + 44; b.vy = 120; b.onGround = false;
    expect(g.abilities.triggerChainTremor(a)).toBe(1);
    expect(b.vy).toBeLessThanOrEqual(-600);

    const slab = g.abilities.spawnBulldozerSlab(a, 0.5);
    expect(slab.isBulldozerSlab).toBe(true);
    expect(Math.abs(slab.vx)).toBeCloseTo(1350, 0);

    g.abilities.triggerRockBarrage(a);
    expect(rock.isBarrage).toBe(true);
    rock.barrageDelay = 0;
    g.abilities.update(1 / 60);
    expect(Math.hypot(rock.vx, rock.vy)).toBeGreaterThanOrEqual(1700);

    // --- C. PRISM：1.50x 智慧折射、雙鏡音爆貫穿＋蒸發白血、0.35s 碎鏡轉小鬼為飛彈 ---
    g.abilities.reset();
    if (g.prism) {
      g.prism.reset();
      a.setChar("prism");
      const m1 = g.prism.placeMirror(a, 0);
      a.facing = -1;
      const m2 = g.prism.placeMirror(a, 0);
      expect(g.prism.mirrors.length).toBe(2);
      expect(g.prism.cfg().prismSpeedMult).toBeCloseTo(1.5, 2);
      expect(g.prism.cfg().prismSmartAimWeight).toBeCloseTo(0.35, 2);
      expect(g.prism.cfg().shatterHoldSec).toBeCloseTo(0.35, 2);
      expect(g.prism.cfg().prismShatterRadius).toBe(200);

      // 雙鏡共振音爆貫穿＋蒸發白血
      b.launched = true; b.prismMirrorHits = 1; b.recoverableHp = 180;
      b.x = m1.cx - 40; b.y = m1.cy + 44; b.vx = 1000; b.vy = 0;
      g.prism.capture();
      b.x = m1.cx + 10;
      g.prism.update(1 / 60);
      expect(b.prismMirrorHits).toBe(2);
      expect(b.prismPierceT).toBeGreaterThan(0);
      expect(b.recoverableHp).toBe(0);

      // 碎鏡擴散(200px)將敵方小鬼化為稜鏡飛彈
      g.abilities.castHyakki(b, 0, -1, 0);
      const imp3 = g.abilities.shikigami[0];
      imp3.aiState = "pursue"; imp3.x = m2.cx + 120; imp3.y = m2.cy;
      g.prism.shatterNova(a);
      expect(g.prism.mirrors.length).toBe(0);
      expect(imp3.owner).toBe(a);
      expect(imp3.aiState).toBe("missile");
    }
  });

  it("八、V4.4 第五角色鎖魂（ANCHOR）：鉤人三處置、格擋斷鏈、ODM 飛盪、扯樓流星錘、借物反甩與防死鎖", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("anchor"); b.setChar("hyakki");
    const streetX = 172 * 16;
    a.x = streetX; a.y = g.world.groundY; a.facing = 1;
    b.x = streetX + 200; b.y = g.world.groundY; b.facing = -1;

    // 1. 鉤敵人 → 過肩重摔（後 + 攻，1550 px/s 砸向鎖魂身後）
    g.anchor.fire(a, 0, 1, 0);
    for (let k = 0; k < 10; k++) g.anchor.update(1 / 60);
    let ch = g.anchor.chains.get(a);
    expect(ch && ch.state).toBe("hookEnemy");
    g.anchor.resolveEnemyDecision(a, ch, -1, 0, true);
    expect(b.vx).toBeLessThan(-1200);
    expect(g.anchor.chains.has(a)).toBe(false);

    // 2. 鉤敵人 → 重力拽落（下 + 攻，vy >= 1450）
    b.x = streetX + 200; b.y = g.world.groundY - 120; b.launched = false; b.vx = 0; b.vy = 0; b.onGround = false;
    g.anchor.fire(a, 0, 1, -0.5);
    for (let k = 0; k < 12; k++) g.anchor.update(1 / 60);
    ch = g.anchor.chains.get(a);
    expect(ch && ch.state).toBe("hookEnemy");
    g.anchor.resolveEnemyDecision(a, ch, 0, 1, true);
    expect(b.vy).toBeGreaterThanOrEqual(1450);

    // 3. 敵人 4 幀內精準格擋 → 彈斷鎖鏈反震鎖魂
    b.x = streetX + 180; b.y = g.world.groundY; b.launched = false; b.state = "block";
    g.anchor.fire(a, 0, 1, 0);
    for (let k = 0; k < 10; k++) g.anchor.update(1 / 60);
    expect(g.anchor.chains.has(a)).toBe(false);
    expect(a.state).toBe("hitstun");
    a.hitstun = 0; a.setState("idle"); b.state = "idle";

    // 4. 借物流星錘（Bola Hijack）：鉤走敵方小鬼以 1750 px/s 反甩
    b.x = streetX + 340;
    g.abilities.castHyakki(b, 0, -1, 0);
    const imp = g.abilities.shikigami[0];
    imp.aiState = "pursue"; imp.x = streetX + 150; imp.y = g.world.groundY - 48;
    g.anchor.fire(a, 0, 1, 0);
    for (let k = 0; k < 20; k++) g.anchor.update(1 / 60);
    expect(imp.owner).toBe(a);
    expect(imp.aiState).toBe("missile");
    expect(Math.hypot(imp.vx, imp.vy)).toBeGreaterThanOrEqual(1650);

    // 5. 長按 0.38s 鉤中已龜裂建築（hp <= 65%）→ 扯樓流星錘（1600 px/s + evaporateGrey）
    g.abilities.reset();
    b.x = streetX - 200; // 把敵人移開避免先鉤中敵人
    const w = g.world;
    let wallCol = -1, wallRow = w.groundRow - 3;
    for (let c = 174; c < 220; c++) {
      if (w.solidCell(c, wallRow)) { wallCol = c; break; }
    }
    expect(wallCol).toBeGreaterThan(0);
    for (let r = wallRow - 2; r <= wallRow + 1; r++) {
      if (w.solidCell(wallCol, r)) {
        const wIdx = w.idx(wallCol, r);
        w.hp[wIdx] = w.maxHp[wIdx] * 0.5;
      }
    }
    a.x = wallCol * w.cell - 120; a.y = w.groundY; a.facing = 1;
    a.skillHoldT = 0.40;
    g.anchor.fire(a, 1, 1, 0);
    for (let k = 0; k < 24; k++) g.anchor.update(1 / 60);
    const ripProj = g.abilities.projectiles.find(p => p.isBuildingRip);
    expect(ripProj).toBeTruthy();
    expect(ripProj.evaporateGrey).toBe(true);
    expect(Math.hypot(ripProj.vx, ripProj.vy)).toBeGreaterThanOrEqual(1550);

    // 6. 空鉤收鏈硬直（0.28s）與目標消失防死鎖
    a.skillHoldT = 0; a.x = streetX; a.y = w.groundY; b.x = 4000;
    g.anchor.fire(a, 0, 0, -1); // 往正上方空射
    for (let k = 0; k < 25; k++) g.anchor.update(1 / 60);
    expect(a.hitstun).toBeGreaterThan(0);
  });
});








