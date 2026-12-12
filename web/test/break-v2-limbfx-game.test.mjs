// 斷界之拳 V2｜飛天斷肢外掛接進遊戲：極限重擊斷肢、每人上限、再生長好、重置、檔案沒載入也不影響
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "colossus", "fighter", "ai", "renderer"];

function bootGame(withLimb = true) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math, document });
  const files = [...BASE, ...(withLimb ? ["limbRegenFX"] : []), "game"];
  for (const f of files) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  return g;
}
const peak = b => ({ dmg: 40, kb: 900, dirX: 1, dirY: -0.3, grade: 4, px: b.x, py: b.y - 40, chargeU: 1, isHeavy: true });
const light = b => ({ dmg: 8, kb: 120, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y - 40, chargeU: 0 });
const run = (g, sec) => { for (let t = 0; t < sec; t += 1 / 60) g.stepLimbFX(1 / 60); };

describe("飛天斷肢外掛接進遊戲", () => {
  it("index.html 在 game.js 之前載入模組；renderer 在角色之後畫", () => {
    const html = read("index.html");
    expect(html.indexOf('src="src/limbRegenFX.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="src/limbRegenFX.js"')).toBeLessThan(html.indexOf('src="src/game.js"'));
    const r = read("src/renderer.js");
    // 角色迴圈改走 drawFighterWithMotion（裡面一定呼叫 drawFighterFull，見 break-v2-motion-vfx.test.mjs）
    expect(r.indexOf("this.drawFighterWithMotion(ctx, f, realDt);")).toBeGreaterThan(-1);
    expect(r.indexOf("g.limbFX?.render(ctx)")).toBeGreaterThan(r.lastIndexOf("this.drawFighterWithMotion(ctx, f, realDt);"));
  });

  it("極限重擊（isPeak）打飛一截斷肢；輕攻擊不會", () => {
    const g = bootGame();
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g.fighters;
    expect(g.limbFX).toBeTruthy();
    g.applyHit(a, b, light(b));
    expect(g.limbFX.limbs.length).toBe(0);
    g.applyHit(a, b, peak(b));
    expect(g.limbFX.limbs.length).toBe(1);
    expect(g.limbState[b.idx].lost).toBe(1);
    expect(g.limbFX.limbs[0].color).toBe(b.ch.color);
    // 角色身上真的少一截（給 renderer 的 LimbArt 畫缺肢姿態），而且飛出去的種類跟少掉的一致
    const missing = Object.entries(b.limbs).filter(([, v]) => v === false).map(([k]) => k);
    expect(missing.length).toBe(1);
    expect(missing[0].endsWith("Arm") ? "arm" : "leg").toBe(g.limbFX.limbs[0].type);
    expect(b.regenProgress).toBe(0);
    expect(a.limbs ?? null).toBe(null);
  });

  it("每人最多同時斷 2 截，且兩次斷肢至少間隔 1 秒", () => {
    const g = bootGame();
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g.fighters;
    g.applyHit(a, b, peak(b)); g.applyHit(a, b, peak(b));
    expect(g.limbState[b.idx].lost).toBe(1);          // 冷卻中
    run(g, 1.05); g.applyHit(a, b, peak(b));
    run(g, 1.05); g.applyHit(a, b, peak(b));
    expect(g.limbState[b.idx].lost).toBe(2);
    expect(g.limbFX.limbs.length).toBe(2);
    expect(Object.values(b.limbs).filter(v => v === false).length).toBe(2);
  });

  it("斷肢不改血量以外的戰鬥結果：同一擊有沒有外掛，傷害與擊退一樣", () => {
    const hit = withLimb => {
      const g = bootGame(withLimb);
      g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
      const [a, b] = g.fighters;
      g.applyHit(a, b, peak(b));
      return { hp: b.hp, vx: b.vx, vy: b.vy, state: b.state };
    };
    expect(hit(true)).toEqual(hit(false));
  });

  it("訓練場：自動回滿時跑再生循環，長滿那一刻噴再生閃光、斷肢狀態清掉", () => {
    const g = bootGame();
    g.startMatch({ mode: "practice", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g.fighters;
    g.applyHit(a, b, peak(b));
    expect(g.limbState[b.idx].lost).toBe(1);
    // 模擬木樁自動回血（遊戲本體 260 HP/秒）；重建進度單調往上給 renderer 畫三段
    let last = 0, sawMid = false;
    for (let i = 0; i < 600 && g.limbState[b.idx].lost; i++) {
      b.hp = Math.min(g.tune.combat.hp, b.hp + 260 / 60);
      g.stepLimbFX(1 / 60);
      if (g.limbState[b.idx].lost) {
        expect(b.regenProgress).toBeGreaterThanOrEqual(last);
        last = b.regenProgress;
        if (last > 0.4 && last < 0.85) sawMid = true;
      }
    }
    expect(sawMid).toBe(true);
    expect(g.limbState[b.idx].lost).toBe(0);
    expect(b.limbs).toBe(null);
    expect(g.limbFX.flashes.length).toBe(1);
  });

  it("一般對戰：跟著脫戰回血 isRegenerating 走；回血被打斷不算長好，自然回完才長好", () => {
    const g = bootGame();
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g.fighters;
    g.applyHit(a, b, peak(b));
    const max = g.tune.combat.hp;
    b.hp = max - 100; b.recoverableHp = g.tune.combat.regen?.regenGreyHealthOnly ? 100 : 0;
    // 回到一半被打斷
    b.isRegenerating = true; b.outOfCombatTimer = 5;
    for (let i = 0; i < 10; i++) { b.hp += 5; if (b.recoverableHp) b.recoverableHp -= 5; g.stepLimbFX(1 / 60); }
    expect(b.regenProgress).toBeGreaterThan(0);
    b.isRegenerating = false; b.outOfCombatTimer = 0; g.stepLimbFX(1 / 60);
    expect(g.limbState[b.idx].lost).toBe(1);
    expect(b.regenProgress).toBe(0);          // 被打斷：重建歸零
    expect(Object.values(b.limbs).includes(false)).toBe(true);
    expect(g.limbFX.flashes.length).toBe(0);
    // 重新開始回，一路回滿
    b.isRegenerating = true; b.outOfCombatTimer = 5;
    while (b.hp < max) { b.hp = Math.min(max, b.hp + 5); if (b.recoverableHp) b.recoverableHp = Math.max(0, b.recoverableHp - 5); g.stepLimbFX(1 / 60); }
    expect(g.limbState[b.idx].lost).toBe(0);
    expect(g.limbFX.flashes.length).toBe(1);
    expect(b.limbs).toBe(null);
  });

  it("再生放慢：訓練場血秒回滿也要重建 3.5 秒；正式對戰脫戰 2 秒還沒長、3.5 秒才長回 1 截；極速再生 0.6 秒", () => {
    const LR = (g => g.constructor.LIMB_REGEN)(bootGame());
    expect(LR).toEqual({ oocLimbSec: 3.5, oocLimbHeal: 0.25, practiceMinSec: 3.5, fastSec: 0.6 });
    // 訓練場：一幀就回滿，但 3 秒時還在重建、3.6 秒才長好
    let g = bootGame();
    g.startMatch({ mode: "practice", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    let [a, b] = g.fighters;
    g.applyHit(a, b, peak(b));
    b.hp = g.tune.combat.hp; g.stepLimbFX(1 / 60);
    run(g, 3.0);
    expect(g.limbState[b.idx].lost).toBe(1);
    expect(b.regenProgress).toBeGreaterThan(0.8);
    expect(b.regenProgress).toBeLessThan(1);
    run(g, 0.6);
    expect(g.limbState[b.idx].lost).toBe(0);
    expect(b.limbs).toBe(null);
    // 正式對戰：脫戰回血慢慢回（不到 25%），2 秒還沒長，3.5 秒長回
    g = bootGame();
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    [a, b] = g.fighters;
    g.applyHit(a, b, peak(b));
    const max = g.tune.combat.hp;
    b.hp = max * 0.5; b.recoverableHp = max * 0.4; b.isRegenerating = true; b.outOfCombatTimer = 5;
    const tick = sec => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) { b.hp += max * 0.01 / 60; b.recoverableHp -= max * 0.01 / 60; g.stepLimbFX(1 / 60); } };
    tick(2.0);
    expect(g.limbState[b.idx].lost).toBe(1);
    tick(1.6);
    expect(g.limbState[b.idx].lost).toBe(0);
    // 極速再生（格擋逆轉）：0.5 秒還沒好、0.6 秒長好
    g.applyHit(a, b, peak(b));
    g.limbState[b.idx].cd = 0;
    expect(g.startFastRegrow(b)).toBe(true);
    b.isRegenerating = false;
    run(g, 0.5);
    expect(g.limbState[b.idx].lost).toBe(1);
    run(g, 0.15);
    expect(g.limbState[b.idx].lost).toBe(0);
  });

  it("再生音效放輕：斷肢模組總音量 0.28，持續音與嘶嘶聲都降一半以上", () => {
    const g = bootGame();
    expect(g.limbFX.opts.volume).toBeCloseTo(0.28);
    const src = read("src/limbRegenFX.js");
    expect(src).toMatch(/L\.rg\.gain\.setTargetAtTime\(0\.025 \+ 0\.05 \* p/);
    expect(src).toMatch(/L\.hg\.gain\.setTargetAtTime\(0\.02 \+ 0\.02 \* \(1 - p\)/);
  });

  it("R 重開／新局：斷肢、粒子、狀態全清", () => {
    const g = bootGame();
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g.fighters;
    g.applyHit(a, b, peak(b));
    expect(g.limbFX.counts().limbs).toBe(1);
    g.startMatch(g.currentConfig);
    expect(g.limbFX.counts()).toEqual({ limbs: 0, particles: 0, stains: 0, flashes: 0 });
    expect(g.limbState).toEqual([null, null, null, null]);
    expect(g.fighterPool.every(f => !f.limbs)).toBe(true);
  });

  it("2v2 也能斷肢；模組檔沒載入時遊戲照跑、什麼都不做", () => {
    const g = bootGame();
    g.startMatch({ mode: "team_2v2", team1: ["OVERCHARGE", "NITRO"], team2: ["SUMMONER", "WORMHOLE"], team2v2Control: "ai_watch" });
    const fs = g.fighters;
    g.applyHit(fs[0], fs[3], peak(fs[3]));
    expect(g.limbState[3].lost).toBe(1);
    const g2 = bootGame(false);
    expect(g2.limbFX).toBe(null);
    g2.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    const [a, b] = g2.fighters;
    expect(() => { g2.applyHit(a, b, peak(b)); run(g2, 0.5); }).not.toThrow();
  });
});
