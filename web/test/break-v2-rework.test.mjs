// 斷界之拳 V2｜V4.4 投射物重製、全員普攻破牆與四大流派重塑（EARTH / ANCHOR / NITRO / SUMMONER）驗證測試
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
      if ((def.charId === "earthking" || def.archetype === "EARTH") && (h.grade || 0) <= 1 && !h.guardBreak && (h.chargeU || 0) < 0.5) {
        if (this.abilities.consumeOrbitRock(def)) return "orbitBlock";
      }
      this.hits.push({ att, def, h });
      def.hp = Math.max(0, def.hp - h.dmg);
      const n = Math.hypot(h.dirX, h.dirY) || 1;
      def.vx = h.dirX / n * h.kb; def.vy = h.dirY / n * h.kb;
      def.launched = h.kb >= this.tune.combat.launchThreshold;
      if (h.comboTag) this.combo.push(h.comboTag);
      return "hit";
    },
    registerComboHit(att, def, o) { this.combo.push(typeof o === "string" ? o : o && o.tag); return this.combo.length; },
    odAddHeat() { this.heat++; }, odStealHeat() {},
  };
  g.world = new World(g); g.fx = new FX(g); g.abilities = new AbilitySystem(g);
  g.anchor = new (get("AnchorSystem"))(g);
  g.nitro = new (get("NitroSystem"))(g);
  g.polarity = new (get("PolaritySystem"))(g);
  g.stasis = new (get("StasisSystem"))(g);
  g.fighters = [new Fighter(g, 0, "breaker"), new Fighter(g, 1, "hyakki")];
  g.cam = new Camera(g);
  g.world.generate(2026);
  g.fighters[0].reset(172 * 16, 1);
  g.fighters[1].reset(184 * 16, -1);
  return { g, get };
}

describe("V4.4 投射物重製、全員普攻破牆與四大流派重塑", () => {
  it("E 鍵徹底廢除通用投射物，改為 <= 95px 貼身抓摔撞牆（空抓零飛行道具）", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    // 遠距離按 E：空抓硬直、場上零投射物
    b.x = a.x + 260;
    const whiff = g.abilities.throwInteract(a, 0, 1, 0);
    expect(whiff.kind).toBe("grabWhiff");
    expect(g.abilities.projectiles.length).toBe(0);

    // 貼身 <= 95px 按 E：貼身抓摔撞牆、零投射物
    b.x = a.x + 70;
    const grab = g.abilities.throwInteract(a, 0.2, 1, 0);
    expect(grab.kind).toBe("wallSlamGrab");
    expect(g.abilities.projectiles.length).toBe(0);
    expect(g.combo).toContain("THERMAL SLAM!");
    expect(a.thermalT).toBeGreaterThan(2);
    expect(b.vx).toBeGreaterThan(1200);
  });

  it("全員普攻 J1/J3 皆可直接破壞眼前建築牆面", () => {
    const { g } = bootSim();
    const a = g.fighters[0];
    // 站在 c0=200 大樓左側貼牆揮 J3
    a.x = 200 * 16 - 28; a.y = g.world.groundY; a.facing = 1;
    const before = g.world.destroyedTotal;
    a.onMoveActive({ d: { id: "jab3", reach: 78, lunge: 0, grade: 2, charge: false }, chargeU: 0, dirX: 1, dirY: 0, envIntent: true });
    expect(g.world.destroyedTotal).toBeGreaterThan(before);
  });

  it("地葬（EARTH）：點按術召最多 4 顆護身衛星石，抵消輕擊＋撞爆小鬼＋J 砸射 1 顆 (1550px/s)＋蓄力 K 齊射", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("earthking");
    a.skillHoldT = 0.05;
    for (let i = 0; i < 5; i++) g.abilities.cast(a, 0, 1, 0);
    expect(g.abilities.getOrbitRocks(a).length).toBe(4);

    // 消耗 1 顆抵消輕擊
    const res = g.applyHit(b, a, { dmg: 30, kb: 400, dirX: -1, dirY: 0, grade: 1, px: a.x, py: a.y - 44, chargeU: 0 });
    expect(res).toBe("orbitBlock");
    expect(g.abilities.getOrbitRocks(a).length).toBe(3);

    // J 普攻自動砸射 1 顆 (1550 px/s)
    a.onMoveActive({ d: { id: "jab1", reach: 74, lunge: 0, grade: 1, charge: false }, chargeU: 0, dirX: 1, dirY: 0 });
    expect(g.abilities.getOrbitRocks(a).length).toBe(2);
    const fired = g.abilities.projectiles.find(p => p.stoneMode === "DIRECT");
    expect(fired).toBeTruthy();
    expect(Math.hypot(fired.vx, fired.vy)).toBeCloseTo(1550, 0);

    // 蓄力 K 齊射剩餘全部 2 顆
    a.onMoveActive({ d: { id: "heavy", reach: 90, lunge: 0, grade: 3, charge: true }, chargeU: 0.7, dirX: 1, dirY: 0 });
    expect(g.abilities.getOrbitRocks(a).length).toBe(0);
  });

  it("鎖魂（ANCHOR）：鎖鏈穿透擋路小鬼精準刺穿敵方本體，進入 1.1s 狂暴甩動並甩出人形拆樓砲彈", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("anchor");
    a.x = 172 * 16; b.x = a.x + 260; a.facing = 1;
    // 在兩人中間放一隻敵方小鬼擋路
    const imp = { owner: b, x: a.x + 120, y: a.y - 44, vx: 0, vy: 0, hp: 100, aiState: "chase", isGiant: false };
    g.abilities.shikigami.push(imp);
    g.anchor.fire(a, 0, 1, 0);
    for (let k = 0; k < 20; k++) g.anchor.update(1 / 60);
    const ch = g.anchor.chains.get(a);
    expect(imp.hp).toBe(0);
    expect(ch && ch.state).toBe("hookEnemy");
    expect(ch.target).toBe(b);
    expect(ch.windowT).toBeGreaterThan(0.6);

    // 連續狂甩 3 次觸發人形拆樓砲彈終結
    g.anchor.performWhipThrash(a, ch, -1, 0);
    g.anchor.performWhipThrash(a, ch, 1, 0);
    g.anchor.performWhipThrash(a, ch, 1, 0);
    expect(g.combo).toContain("CHAIN WHIP!");
    expect(g.combo).toContain("BUILDING WRECKER!");
    expect(b.kbDestructMult).toBeGreaterThanOrEqual(6);
  });

  it("推進（NITRO）：邊衝刺邊蓄能，撞人或按術引爆 185px 瓦斯大爆炸並後空翻滯空，停下 >0.6s 冷卻", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    a.setChar("nitro");
    a.onGround = true; a.facing = 1;
    a.doDodge(1, 0);
    a.doDodge(1, 0);
    expect(g.nitro.getDashCharge(a)).toBeGreaterThanOrEqual(0.55);

    b.x = a.x + 90; b.y = a.y;
    a.skillHoldT = 0.05;
    const blast = g.abilities.cast(a, 0, 1, 0);
    expect(blast.kind).toBe("dashOverblast");
    expect(g.combo).toContain("NITRO OVERBLAST!");
    expect(a.vy).toBeLessThan(-400); // 反作用力瀟灑後空翻滯空
    expect(g.nitro.getDashCharge(a)).toBe(0);
  });

  it("角色深度強化：HP=1450(+45%)、2 分鐘加速查克拉曲線、極性上+術磁吸、凝滯下+術時停陷阱與全角色專屬 E 抓摔", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;
    expect(g.tune.combat.hp).toBe(1450);
    expect(g.tune.combat.hpMultiplier).toBe(1.45);
    expect(g.tune.combat.matchDurationSec).toBe(120);

    // 0. 查克拉放招限制與「開局 0 氣、防禦按住才緩慢聚氣」規則（0~30s: 7/s → 14/s → 28/s → 60/s）
    expect(a.chakra).toBe(0);
    g.matchElapsed = 10;
    expect(a.getChakraRegenRate()).toBeCloseTo(7, 1);
    g.matchElapsed = 60;
    expect(a.getChakraRegenRate()).toBeCloseTo(14, 1);
    g.matchElapsed = 90;
    expect(a.getChakraRegenRate()).toBeCloseTo(28, 1);
    g.matchElapsed = 119;
    expect(a.getChakraRegenRate()).toBeGreaterThan(55);
    // 非防禦狀態不會自動回氣
    g.matchElapsed = 10;
    a.state = "idle"; a.chakra = 0;
    a.stepChakra(1.0);
    expect(a.chakra).toBe(0);
    // 按住防禦（state === 'block'）才恢復查克拉
    a.state = "block";
    a.stepChakra(1.0);
    expect(a.chakra).toBeCloseTo(7, 1);
    a.state = "idle";
    // 斷肢影響移動速度、跳高與衝刺
    a.limbs = { rightArm: true, leftArm: true, rightLeg: false, leftLeg: true };
    const pen1 = a.getLimbPenalty();
    expect(pen1.run).toBeCloseTo(0.68, 2);
    expect(pen1.jump).toBeCloseTo(0.74, 2);
    expect(pen1.dash).toBeCloseTo(0.76, 2);
    a.limbs = { rightArm: true, leftArm: true, rightLeg: false, leftLeg: false };
    const pen2 = a.getLimbPenalty();
    expect(pen2.run).toBeCloseTo(0.30, 2);
    expect(pen2.jump).toBeCloseTo(0.0, 2);
    expect(pen2.crawl).toBe(true);
    a.limbs = null;
    a.chakra = 20;
    const blocked = a.releaseSkill(0, 1, 0);
    expect(blocked.kind).toBe("noChakra");
    expect(a.chakraFlashT).toBeGreaterThan(0);
    a.chakra = 50;
    a.releaseSkill(0, 1, 0);
    expect(a.chakra).toBe(15);

    // 1. POLARITY 上 + 術：異極磁吸猛拉並保留標記
    a.setChar("polarity");
    b.x = a.x + 360; b.y = a.y;
    g.polarity.applyMark(a, b);
    const pull = g.abilities.cast(a, 0, 0, -1);
    expect(pull.kind).toBe("polarityPull");
    expect(b.vx).toBeLessThan(-500);
    expect(g.polarity.marks.has(b)).toBe(true);

    // 2. STASIS 地面 下 + 術：佈置時停陷阱圈，對手踩入自動凍結
    a.setChar("stasis");
    a.onGround = true; a.facing = 1;
    b.x = a.x + 260; b.y = a.y;
    const trapRes = g.abilities.cast(a, 0, 0, 1);
    expect(trapRes.kind).toBe("stasisTrap");
    b.x = trapRes.trap.x + 10; b.y = a.y;
    g.stasis.update(0.016);
    expect(g.stasis.isFrozen(b)).toBe(true);

    // 3. STASIS 零距 E 抓摔（STASIS PALM!）
    g.stasis.reset();
    b.x = a.x + 65; b.y = a.y;
    const palm = g.abilities.throwInteract(a, 0, 1, 0);
    expect(palm.tag).toBe("STASIS PALM!");
    expect(g.stasis.isFrozen(b)).toBe(true);
  });

  it("拆樓改寫地形：45° 傾倒大樓斜坡彈射上天 ＋ 打穿柏油路露出地底高壓電纜彈跳床", () => {
    const { g } = bootSim();
    const [a, b] = g.fighters;

    // 1. 生成 45° 傾倒大樓斜坡並測試被擊飛敵人撞上去 45° 彈射上平流層
    const ramp = g.world.spawnRamp(g.world.buildings[0]);
    ramp.tilt = 1;
    const midX = (ramp.x0 + ramp.x1) * 0.5;
    const midY = (ramp.baseY + ramp.topY) * 0.5;
    b.x = midX; b.y = midY; b.launched = true; b.vx = ramp.dir * 800; b.vy = 0;
    g.world.stepTerrainHazards(0.016);
    expect(b.vy).toBeLessThan(-650);
    expect(g.combo).toContain("RAMP LAUNCH!");

    // 2. 連續重砸柏油路露出地底高壓電纜彈跳床 → 受擊落坑直接高壓電飛
    const pitX = a.x + 120;
    g.world.crater(pitX, g.world.groundY, 1500, 1.0);
    g.world.crater(pitX, g.world.groundY, 1500, 1.0);
    expect(g.world.cablePits.length).toBeGreaterThanOrEqual(1);
    const pit = g.world.cablePits[0];
    b.x = pit.x; b.y = pit.y - 2; b.launched = true; b.vx = 200; b.vy = 320;
    g.world.stepTerrainHazards(0.016);
    expect(b.vy).toBeLessThan(-1000);
    expect(g.combo).toContain("HIGH-VOLTAGE!");
  });
});
