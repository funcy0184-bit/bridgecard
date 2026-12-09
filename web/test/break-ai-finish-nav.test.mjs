// 斷界之拳 遊玩大問題修正：AI 會終結（src/ai/ai-finish.js）、AI 繞路（src/ai/ai-nav.js）單元測試——數值齊全、材質要幾階才打得穿、要蓄幾秒、洞要不要跳
// 真遊戲裡的「AI 走近蓄滿 K／抓人灌籃終結臨界對手、蓄到一半對手跑掉會取消、從單向樓板下樓、打穿地鐵支撐柱爬出地鐵口、跳過街上的地鐵口」在灰盒 scripts/break-v43-greybox.mjs（AI 終結／繞路段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/event-bus.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js",
  "src/ai/ai-modes.js", "src/ai/ai-finish.js", "src/ai/ai-nav.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const AIFinish = get("AIFinish"), AINav = get("AINav"), C = get("C"), M = get("M");
const cs = C.CELL;

// 假世界：fill(c0, c1, r0, r1, mat) 填格子；街面在 GROUND 列
const world = () => {
  const mat = new Uint8Array(C.COLS * C.ROWS), oneWay = new Uint8Array(C.COLS * C.ROWS);
  const w = {
    mat, oneWay,
    inside: (c, r) => c >= 0 && c < C.COLS && r >= 0 && r < C.ROWS,
    solidCell: (c, r) => (r < 0 ? false : c < 0 || c >= C.COLS || r >= C.ROWS ? true : mat[r * C.COLS + c] !== 0),
    solidAt: (x, y) => w.solidCell(Math.floor(x / cs), Math.floor(y / cs)),
    matAt: (x, y) => { const c = Math.floor(x / cs), r = Math.floor(y / cs); return w.inside(c, r) ? mat[r * C.COLS + c] : (r < 0 ? 0 : M.BEDROCK); },
    fill(c0, c1, r0, r1, m) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) mat[r * C.COLS + c] = m; return w; },
  };
  return w.fill(0, C.COLS - 1, C.GROUND, C.ROWS - 1, M.ASPHALT);
};
const fighter = (w, x, o = {}) => ({ x, y: C.GROUND * cs, w: 28, h: 96, tier: 0, g: { world: w }, ...o });

describe("數值", () => {
  it("trackA.aiPlus.finish／nav 齊全才開打（Tuning 驗證器）", () => {
    expect(AIFinish.validate(tuning)).toEqual([]);
    expect(AINav.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.aiPlus.finish.abortGapPx; delete t.trackA.aiPlus.nav.holeJumpMaxPx;
    expect(AIFinish.validate(t)).toEqual(["缺數值 trackA.aiPlus.finish.abortGapPx"]);
    expect(AINav.validate(t)).toEqual(["缺數值 trackA.aiPlus.nav.holeJumpMaxPx"]);
    const u = clone(tuning); delete u.trackA.aiPlus;
    expect(AIFinish.validate(u)).toHaveLength(AIFinish.KEYS.length);
    expect(AINav.validate(u)).toHaveLength(AINav.KEYS.length);
  });
  it("終結距離前後一致：先走到 startGapPx 才蓄、放開範圍 releaseGapPx 涵蓋 startGapPx、對手跑出 abortGapPx 才取消", () => {
    const P = tuning.trackA.aiPlus.finish;
    expect(P.startGapPx).toBeLessThanOrEqual(P.releaseGapPx);
    expect(P.abortGapPx).toBeGreaterThan(P.releaseGapPx);
    expect(P.dunkGapPx).toBeLessThanOrEqual(tuning.trackA.aiPlus.finish.startGapPx);
    expect(P.approachGapPx).toBeGreaterThan(P.abortGapPx);
    // 蓄到終結門檻＋余裕要按多久，要比放棄時間短（不然永遠放不出來）
    const need = (tuning.chargeAndShockwave.shockwaveHeavyThreshold + P.levelMargin) * tuning.trackA.charge.maxChargeTimeSec;
    expect(need).toBeLessThan(P.maxHoldSec);
  });
});

describe("打穿：材質要幾階、要蓄幾秒", () => {
  const w = world();
  const at = m => { w.fill(10, 10, 10, 10, m); return AINav.needTier(w, 10 * cs + 4, 10 * cs + 4); };
  it("TIER_FLOOR 歸零的最低階：玻璃 0、磚 2、混凝土 2、柏油 2、鐵格柵 2、鋼骨 3、岩盤打不穿、空氣 0", () => {
    expect([at(M.GLASS), at(M.BRICK), at(M.CONCRETE), at(M.ASPHALT), at(M.GRATE), at(M.STEEL), at(M.BEDROCK), at(M.AIR)]).toEqual([0, 2, 2, 2, 2, 3, null, 0]);
  });
  it("戰勢階夠就短按；不夠就蓄到 floor(蓄力值×4) 夠（混凝土 0 階要蓄 ≈ 1.2 秒）；蓄滿也不夠＝null", () => {
    const f0 = { tier: 0 }, f2 = { tier: 2 };
    expect(AINav.breachHold(f0, 0)).toBe(0.06);
    expect(AINav.breachHold(f2, 2)).toBe(0.06);
    const hold = AINav.breachHold(f0, 2), cap = C.CHARGE.CAP[0], T = tuning.trackA.charge.maxChargeTimeSec;
    expect(hold).toBeCloseTo((2 / 4 / cap + 0.03) * T, 6);
    expect(Math.floor(cap * (hold / T) * 4)).toBeGreaterThanOrEqual(2);   // 照 game.envStrike 的算法真的到 2 階
    expect(AINav.breachHold(f0, 3)).toBeLessThan(tuning.trackA.charge.maxChargeTimeSec);
    expect(AINav.breachHold(f0, 4)).toBeNull();
    expect(AINav.breachHold(f0, null)).toBeNull();
  });
});

describe("牆、洞、通道判斷", () => {
  it("單向樓板不算牆；實心格算", () => {
    const w = world().fill(50, 52, 60, 60, M.CONCRETE);
    expect(AINav.wall(w, 51 * cs + 4, 60 * cs + 4)).toBe(true);
    w.oneWay[60 * C.COLS + 51] = 1;
    expect(AINav.wall(w, 51 * cs + 4, 60 * cs + 4)).toBe(false);
  });
  it("前方是 80 px 寬的洞（地鐵口）→ 回傳寬度；平地 → null；下一階 2 格不算洞；只有懸崖沒對岸 → Infinity", () => {
    const w = world().fill(100, 104, C.GROUND, C.ROWS - 3, M.AIR);   // 5 格＝80 px 的直井
    const f = fighter(w, 100 * cs - 30);
    const hole = AINav.holeAhead(f, 1, 56, 200);
    expect(hole).toBeGreaterThanOrEqual(80); expect(hole).toBeLessThanOrEqual(96);
    expect(AINav.holeAhead(f, -1, 56, 200)).toBeNull();
    const step = world().fill(100, 140, C.GROUND, C.GROUND + 1, M.AIR);
    expect(AINav.holeAhead(fighter(step, 100 * cs - 30), 1, 56, 200)).toBeNull();
    const cliff = world().fill(100, 200, C.GROUND, C.ROWS - 3, M.AIR);
    expect(AINav.holeAhead(fighter(cliff, 100 * cs - 30), 1, 56, 200)).toBe(Infinity);
  });
  it("前面一面 3 格高的矮牆：要升 ≈ 48 px；頭上有天花板 → 跳不過（null）", () => {
    const w = world().fill(60, 61, C.GROUND - 3, C.GROUND - 1, M.BRICK);
    const f = fighter(w, 60 * cs - 20), wx = AINav.wallAhead(f, 1, 30);
    expect(wx).not.toBeNull();
    const h = AINav.hopHeight(f, wx, 300);
    expect(h).toBeGreaterThanOrEqual(48); expect(h).toBeLessThanOrEqual(64);
    w.fill(55, 62, C.GROUND - 9, C.GROUND - 9, M.CONCRETE);   // 低天花板
    expect(AINav.hopHeight(f, wx, 300)).toBeNull();
  });
  it("往上的直通道：通到頂才算（中間是單向樓板也算通，實心擋住不算）", () => {
    const w = world().fill(0, C.COLS - 1, 70, 70, M.CONCRETE).fill(30, 34, 70, 70, M.AIR);
    const feet = C.GROUND * cs, top = 69 * cs;
    expect(AINav.shaftClear(w, 32 * cs, feet, top, 96)).toBe(true);
    expect(AINav.shaftClear(w, 20 * cs, feet, top, 96)).toBe(false);
    w.fill(30, 34, 70, 70, M.CONCRETE); for (let c = 30; c <= 34; c++) w.oneWay[70 * C.COLS + c] = 1;
    expect(AINav.shaftClear(w, 32 * cs, feet, top, 96)).toBe(true);
  });
});

describe("打穿的決定：打不穿就停、打不動就先放棄、有進度就繼續", () => {
  const N = tuning.trackA.aiPlus.nav;
  const mkAi = w => {
    const f = fighter(w, 60 * cs - 20, { g: { world: w, time: 0 } });
    return { f, hold: new Set(), seq: [], think: 0, setDir() {}, after(t, fn) { this.seq.push({ t, fn }); } };
  };
  it("岩盤 → 'hard'（停下來不硬推）；前面根本沒牆 → false；混凝土 → true，並按住 K 排好放開", () => {
    const rock = world().fill(60, 61, C.GROUND - 6, C.GROUND - 1, M.BEDROCK), a1 = mkAi(rock);
    expect(AINav.breach(a1, 1, 60 * cs + 2)).toBe("hard");
    const air = world(), a2 = mkAi(air);
    expect(AINav.breach(a2, 1, 60 * cs + 2)).toBe(false);
    const wall = world().fill(60, 61, C.GROUND - 6, C.GROUND - 1, M.CONCRETE), a3 = mkAi(wall);
    expect(AINav.breach(a3, 1, 60 * cs + 2)).toBe(true);
    expect(a3.hold.has("heavy")).toBe(true);
    expect(a3.seq[0].t).toBeCloseTo(AINav.breachHold(a3.f, 2), 6);
  });
  it(`同一處連打 ${N.breachTries} 次實心格都沒變少 → 放棄 giveUpSec；中間有打掉格子＝有進度，次數重算`, () => {
    const w = world().fill(60, 61, C.GROUND - 6, C.GROUND - 1, M.CONCRETE), ai = mkAi(w), wx = 60 * cs + 2;
    for (let i = 0; i < N.breachTries; i++) expect(AINav.breach(ai, 1, wx)).toBe(true);
    expect(AINav.breach(ai, 1, wx)).toBe(false);
    expect(ai.navGiveUp.until).toBe(N.giveUpSec);
    expect(AINav.breach(ai, 1, wx)).toBe(false);            // 放棄期間不再打這裡
    const w2 = world().fill(60, 61, C.GROUND - 6, C.GROUND - 1, M.CONCRETE), b = mkAi(w2);
    for (let i = 0; i < N.breachTries + 3; i++) {
      expect(AINav.breach(b, 1, wx)).toBe(true);
      w2.fill(61, 61, C.GROUND - 6 + i, C.GROUND - 6 + i, M.AIR);   // 每次都打掉一格
    }
  });
});

describe("洞要比身體寬才算", () => {
  it("1 格寬（16 px）的縫不算洞；2 格寬（32 px）而且至少 2 格深才算；只有 1 格深的凹痕不算", () => {
    const narrow = world().fill(100, 100, C.GROUND, C.GROUND + 4, M.AIR);
    expect(AINav.holeAt(narrow, 100 * cs + 8, C.GROUND * cs)).toBe(false);
    const wide = world().fill(100, 101, C.GROUND, C.GROUND + 4, M.AIR);
    expect(AINav.holeAt(wide, 101 * cs, C.GROUND * cs)).toBe(true);
    const dent = world().fill(100, 101, C.GROUND, C.GROUND, M.AIR);
    expect(AINav.holeAt(dent, 101 * cs, C.GROUND * cs)).toBe(false);
    wide.oneWay[C.GROUND * C.COLS + 100] = 1;
    expect(AINav.holeAt(wide, 101 * cs, C.GROUND * cs)).toBe(false);
  });
});


describe("對付亂打的對手：蓄力一直被打斷 → 改去抓人灌籃", () => {
  const P = tuning.trackA.aiPlus.finish;
  it("沒被打斷＝dunkChance；每被打斷一次多 dunkChancePerFail；最多 0.9", () => {
    expect(AIFinish.dunkOdds({ finFails: 0 })).toBeCloseTo(P.dunkChance, 6);
    expect(AIFinish.dunkOdds({ finFails: 1 })).toBeCloseTo(P.dunkChance + P.dunkChancePerFail, 6);
    expect(AIFinish.dunkOdds({ finFails: 99 })).toBe(0.9);
    expect(AIFinish.dunkOdds({ finFails: 2 })).toBeGreaterThan(0.75);   // 被打斷兩次以後大多改抓人
  });
  it("蓄力中被打斷才算一次（stop 帶 interrupted）；正常收手、沒在蓄不算", () => {
    const ai = { fin: { t: 1 }, hold: new Set(["heavy"]), finFails: 0 };
    AIFinish.stop(ai, 0.8, true);
    expect(ai.finFails).toBe(1);
    expect(ai.hold.has("heavy")).toBe(false);
    AIFinish.stop(ai, 0.8, true);   // 已經不在蓄了：不重複算
    expect(ai.finFails).toBe(1);
    ai.fin = { t: 1 }; AIFinish.stop(ai, 0);
    expect(ai.finFails).toBe(1);
  });
});

describe("上下樓的耐心上限：同一層繞太久就先交回一般打法", () => {
  const N = tuning.trackA.aiPlus.nav;
  const mk = () => { const g = { time: 0 }; return { g, ai: { f: { y: 200, g } } }; };
  it(`同一層連續想上下樓超過 patienceSec（${N.patienceSec} 秒）→ 暫停 giveUpSec（${N.giveUpSec} 秒），之後重新計時`, () => {
    const { g, ai } = mk();
    for (; g.time <= N.patienceSec; g.time += 0.25) expect(AINav.patience(ai)).toBe(true);
    g.time += 0.25; expect(AINav.patience(ai)).toBe(false);
    const until = ai.navPause;
    expect(until).toBeCloseTo(g.time + N.giveUpSec, 6);
    g.time = until - 0.1; expect(AINav.patience(ai)).toBe(false);
    g.time = until + 0.1; expect(AINav.patience(ai)).toBe(true);   // 暫停結束：重新給一次機會
  });
  it("換了一層（高度變超過 40 px）、或超過 1 秒沒想上下樓 → 重新計時，不會誤判", () => {
    const { g, ai } = mk();
    for (; g.time < N.patienceSec * 1.6; g.time += 0.25) {   // 沒重新計時的話過了 patienceSec 就會變 false
      if (Math.abs(g.time - N.patienceSec * 0.75) < 0.01) ai.f.y -= 120;   // 爬上一層了
      expect(AINav.patience(ai)).toBe(true);
    }
    const b = mk();
    for (; b.g.time < N.patienceSec * 1.6; b.g.time += 0.25) {
      if (Math.abs(b.g.time - N.patienceSec * 0.75) < 0.01) b.g.time += 1.5;   // 中間有一段沒在上下樓（跟對手同一層在打）
      expect(AINav.patience(b.ai)).toBe(true);
    }
  });
});

describe("擋路的處理順序：跳得過就跳 → 打穿 → 打不動就退一步助跑跳 → 交回一般打法", () => {
  const N = tuning.trackA.aiPlus.nav;
  const mkAi = w => {
    const f = fighter(w, 60 * cs - 20, { g: { world: w, time: 0 } });
    return { f, hold: new Set(), seq: [], think: 0, act: null, dirs: [], presses: [],
      setDir(d) { this.dirs.push(d); }, press(k) { this.presses.push(k); }, after(t, fn) { this.seq.push({ t, fn }); } };
  };
  it("前面 3 格高的碎塊堆、頭上是空的 → 跳過去（navHop），不是蓄力打", () => {
    const w = world().fill(60, 64, C.GROUND - 3, C.GROUND - 1, M.RUBBLE), ai = mkAi(w);
    expect(AINav.obstacle(ai, 1, AINav.wallAhead(ai.f, 1, 30))).toBe(true);
    expect(ai.act).toBe("navHop");
    expect(ai.presses).toContain("jump");
    expect(ai.hold.has("heavy")).toBe(false);
  });
  it(`跳不過的牆連打 ${N.breachTries} 次都沒少 → 退後一步助跑跳一次（navBackHop）；giveUpSec 內再遇到 → 交回一般打法`, () => {
    const w = world().fill(60, 61, C.GROUND - 40, C.GROUND - 1, M.CONCRETE), ai = mkAi(w), wx = AINav.wallAhead(ai.f, 1, 30);
    for (let i = 0; i < N.breachTries; i++) { expect(AINav.obstacle(ai, 1, wx)).toBe(true); expect(ai.act).toBe("navBreach"); }
    ai.seq.length = 0; ai.presses.length = 0;
    expect(AINav.obstacle(ai, 1, wx)).toBe(true);
    expect(ai.act).toBe("navBackHop");
    expect(ai.dirs[ai.dirs.length - 1]).toBe(-1);   // 先往後退
    for (const s of ai.seq) s.fn();
    expect(ai.dirs[ai.dirs.length - 1]).toBe(1);    // 再朝牆
    expect(ai.presses.filter(k => k === "jump")).toHaveLength(2);   // 跳＋二段跳
    ai.f.g.time = 1;
    expect(AINav.obstacle(ai, 1, wx)).toBe(false);   // 助跑也試過了：交回一般打法
    ai.f.g.time = N.giveUpSec + 1;
    expect(AINav.obstacle(ai, 1, wx)).toBe(true);    // 放棄時間過了：再打一次
    expect(ai.act).toBe("navBreach");
  });
});
