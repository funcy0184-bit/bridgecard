// 斷界之拳 V2｜斷肢布娃娃跌倒模式、百鬼式神遙控與戰術號令、日系作畫衝擊幀回歸測試
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = [
  "util", "sfx", "input", "world", "particles", "camera", "director", "abilities",
  "prism", "anchor", "nitro", "wormhole", "polarity", "stasis", "colossus",
  "fighter", "ai", "renderer", "game",
];

function boot(p1 = "OVERCHARGE", p2 = "SUMMONER") {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {}, width: 1280, height: 720 });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math, document });
  for (const f of BASE) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  g.startMatch({ mode: "practice", p1Archetype: p1, p2Archetype: p2 });
  return { g, a: g.fighters[0], b: g.fighters[1] };
}

describe("斷肢布娃娃跌倒模式（Ragdoll Mode）", () => {
  it("預設戰鬥時間速度為 0.85x，且可隨時調整", () => {
    const { g } = boot();
    expect(g.battleTimeScale).toBeCloseTo(0.85);
    g.setBattleTimeScale(0.5);
    expect(g.battleTimeScale).toBeCloseTo(0.5);
  });

  it("斷 1 條腿高處硬落地會直接絆倒進 ragdoll，並在結束後起身帶無敵", () => {
    const { a } = boot();
    a.limbs = { leftArm: true, rightArm: true, leftLeg: false, rightLeg: true };
    a.onGround = false;
    a.wasGround = false;
    a.tripCd = 0;
    a.land(560);
    expect(a.state).toBe("ragdoll");
    expect(a.ragdoll).toBeTruthy();
    // 落地後的 ragdoll hurtbox 會貼平地面
    a.onGround = true;
    expect(a.hurtbox().h).toBeLessThan(35);
    // 跑過最大時間會自動爬起並給起身無敵
    a.ragdoll.t = a.ragdoll.maxT + 0.05;
    a.think(1 / 60, { lTap: false });
    expect(a.state).toBe("idle");
    expect(a.invuln).toBeGreaterThan(0.1);
  });

  it("斷雙腿無法正常跳躍（按跳會往前撲摔成布娃娃）且移動改為匍匐", () => {
    const { a } = boot();
    a.limbs = { leftArm: true, rightArm: true, leftLeg: false, rightLeg: false };
    const pen = a.getLimbPenalty();
    expect(pen.crawl).toBe(true);
    expect(pen.jump).toBe(0);
    expect(pen.run).toBeCloseTo(0.30);
    a._doNormalJump(1);
    expect(a.state).toBe("ragdoll");
  });

  it("斷雙臂無法使用 E 貼身抓摔（回傳 noArms）", () => {
    const { g, a, b } = boot("OVERCHARGE", "EARTH");
    a.limbs = { leftArm: false, rightArm: false, leftLeg: true, rightLeg: true };
    b.x = a.x + 50; b.y = a.y;
    const res = g.abilities.throwInteract(a, 0, 1, 0);
    expect(res.kind).toBe("grabWhiff");
    expect(res.reason).toBe("noArms");
  });
});

describe("百鬼之王：式神直接操控與戰術號令", () => {
  it("S+E 切換附身遙控後，WASD 直接移動式神、J 撲咬、K 射飛彈並自動切回本體", () => {
    const { g, a, b } = boot("SUMMONER", "OVERCHARGE");
    a.chakra = 100;
    g.abilities.castHyakki(a, 0.2, 1, 0);
    expect(g.abilities.shikigami.length).toBeGreaterThan(0);

    expect(g.abilities.togglePuppetControl(a)).toBe(true);
    const ps = a.puppetTarget;
    expect(ps).toBeTruthy();

    const startX = ps.x;
    g.abilities.controlShikigami(a, ps, 0.05, 1, 0, { jTap: false, kTap: false, wTap: false });
    expect(ps.x).toBeGreaterThan(startX);

    // 鏡頭會自動把遙控中的式神包進視野
    ps.x = a.x + 650;
    const camTarget = g.cam.target();
    expect(camTarget.x).toBeGreaterThan(a.x + 150);

    // K 發射導引飛彈並自動切回本體
    g.abilities.controlShikigami(a, ps, 0.016, 1, 0, { jTap: false, kTap: true, wTap: false });
    expect(a.puppetTarget).toBeNull();
    expect(ps.aiState).toBe("missile");
    expect(b).toBeTruthy();
  });

  it("遙控中按 Shift 觸發式神影閃突進，按 E 可在多隻式神間一鍵切換", () => {
    const { g, a } = boot("SUMMONER", "OVERCHARGE");
    a.chakra = 100;
    g.abilities.castHyakki(a, 0.5, 1, 0); // 召喚 2 隻（hound + crow）
    expect(g.abilities.togglePuppetControl(a)).toBe(true);
    const first = a.puppetTarget;
    const x0 = first.x;
    g.abilities.controlShikigami(a, first, 0.016, 1, 0, { dTap: true, jTap: false, kTap: false, wTap: false });
    expect(first.x).toBeGreaterThan(x0 + 90);
    expect(g.abilities.cyclePuppetTarget(a)).toBe(true);
    expect(a.puppetTarget).not.toBe(first);
  });

  it("場上已有式神時，上／下／後 + K 下達全體戰術號令（dive / guard / flank）", () => {
    const { g, a } = boot("SUMMONER", "OVERCHARGE");
    a.chakra = 100;
    g.abilities.castHyakki(a, 0.5, 1, 0);
    const r1 = g.abilities.castHyakki(a, 0.1, 0, -1);
    expect(r1.kind).toBe("shikigamiOrder");
    expect(r1.order).toBe("dive");
    const r2 = g.abilities.castHyakki(a, 0.1, 0, 1);
    expect(r2.order).toBe("guard");
    const r3 = g.abilities.castHyakki(a, 0.1, -a.facing, 0);
    expect(r3.order).toBe("flank");
  });
});

describe("日系作畫三拍衝擊幀", () => {
  it("fx.impactFrame 保留打擊角度、流派色、衝擊種類與確定性種子", () => {
    const { g } = boot();
    g.fx.impactFrame(400, 300, 0.14, { ang: 0.4, col: "#ff2442", kind: "peak" });
    expect(g.fx.impact.ang).toBeCloseTo(0.4);
    expect(g.fx.impact.col).toBe("#ff2442");
    expect(g.fx.impact.kind).toBe("peak");
    expect(Number.isFinite(g.fx.impact.seed)).toBe(true);
  });

  it("寬容拼拳：一方還在起手前搖（未進 activeOn）也能觸發拼拳，連續拼拳會累計 clashChain", () => {
    const { g, a, b } = boot("OVERCHARGE", "OVERCHARGE");
    a.x = 500; b.x = 590; a.y = b.y = g.world.groundY;
    a.facing = 1; b.facing = -1;
    const d = { st: 0.08, ac: 0.08, rc: 0.14, reach: 78, h: 52, dmg: 38, kb: 520, grade: 1 };
    a.state = "attack"; a.move = { d, t: 0.09, activeOn: true, clashed: false, hitSet: new Set(), chargeU: 0 };
    // b 還在起手前搖（t = 0.02, activeOn = false），但因 clashWindowSec=0.16 仍可觸發拼拳！
    b.state = "attack"; b.move = { d, t: 0.02, activeOn: false, clashed: false, hitSet: new Set(), chargeU: 0 };
    g.stepCombat();
    expect(g.clashChain).toBe(1);
    expect(a.state).toBe("idle");
    // 0.3 秒內再對揮一次 → 觸發連拼 ×2
    g.time += 0.3;
    a.x = 500; b.x = 590;
    a.state = "attack"; a.move = { d, t: 0.09, activeOn: true, clashed: false, hitSet: new Set(), chargeU: 0 };
    b.state = "attack"; b.move = { d, t: 0.03, activeOn: false, clashed: false, hitSet: new Set(), chargeU: 0 };
    g.stepCombat();
    expect(g.clashChain).toBe(2);
  });
});
