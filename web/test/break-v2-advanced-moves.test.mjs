// 斷界之拳 V2｜進階動作包（archetypeAdvancedMoves.js）：鎖魂抓人摔樓 × 裂隙傳送門神操 × 通用牆反追擊
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const BASE = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "colossus", "stasis", "fighter", "ai", "renderer", "limbRegenFX", "game", "archetypeSkillUpgrades"];

function seededMath(seed = 1) {
  let s = seed >>> 0;
  const M = Object.create(Math);
  M.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M;
}
function boot(withAdv = true) {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math: seededMath(5), document });
  for (const f of [...BASE, ...(withAdv ? ["archetypeAdvancedMoves"] : [])]) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const g = new (vm.runInContext("Game", ctx))(JSON.parse(JSON.stringify(tuning)));
  const api = withAdv ? vm.runInContext("OverdriveAdvancedMoves", ctx) : null;
  const UP = vm.runInContext("OverdriveSkillUpgrades", ctx);
  return { g, ctx, api, UP, MOVES: vm.runInContext("MOVES", ctx), MAT: vm.runInContext("MAT", ctx) };
}
// 可程式控制的假手把
function pad() {
  const H = new Set(), P = new Set();
  const c = {
    H, P, dx: 0, dy: 0,
    held: k => H.has(k),
    pressed: (k, consume = true) => { const v = P.has(k); if (v && consume) P.delete(k); return v; },
    dirX: () => c.dx, dirY: () => c.dy, update() {},
  };
  return c;
}
// 清空地面以上所有方塊，再蓋指定的樓（x0~x1 像素、從地面往上 hPx）
function arena(B, towers = []) {
  const w = B.g.world;
  for (let r = 0; r < w.groundRow; r++) for (let c = 0; c < w.cols; c++) w.place(c, r, 0);
  for (const [x0, x1, hPx] of towers) {
    for (let c = Math.floor(x0 / w.cell); c < Math.ceil(x1 / w.cell); c++) {
      for (let r = w.groundRow - Math.ceil(hPx / w.cell); r < w.groundRow; r++) w.place(c, r, B.MAT.CONCRETE, 99);
    }
  }
}
function match(p1, p2 = "OVERCHARGE", B = boot()) {
  B.g.startMatch({ mode: "practice", p1Archetype: p1, p2Archetype: p2 });
  B.api && B.api.install(B.g);
  const [a, b] = B.g.fighters;
  a.ctrl = pad(); b.ctrl = pad();
  B.g.human = a.ctrl;   // 1v1 的 tick 每幀會把 a.ctrl 指回 g.human
  return { ...B, a, b };
}
const place = (g, f, x, y = null) => { f.x = x; f.y = y ?? g.world.groundY; f.vx = 0; f.vy = 0; f.onGround = y === null; f.launched = false; f.state = "idle"; };
const tick = (g, sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) g.tick(1 / 60); };
// 鎖魂真的鉤中敵人（走原本的出鏈→掃描流程）
function hook(B) {
  const { g, a, b } = B;
  a.facing = 1;
  g.anchor.fire(a, 0, 1, 0);
  for (let i = 0; i < 30 && g.anchor.chains.get(a)?.state !== "hookEnemy"; i++) g.anchor.update(1 / 60);
  expect(g.anchor.chains.get(a)?.state).toBe("hookEnemy");
}
const cells = g => g.world.mat.reduce((n, v, i) => n + (v && Math.floor(i / g.world.cols) < g.world.groundRow ? 1 : 0), 0);

describe("進階動作包：載入、開關、契約", () => {
  it("index.html 在技能升級之後載入；核心檔沒引用本模組", () => {
    const html = read("index.html");
    expect(html.indexOf('src="src/archetypeAdvancedMoves.js"')).toBeGreaterThan(html.indexOf('src="src/archetypeSkillUpgrades.js"'));
    for (const f of ["abilities", "fighter", "game", "anchor", "wormhole", "renderer"]) expect(read(`src/${f}.js`)).not.toMatch(/archetypeAdvancedMoves|OverdriveAdvancedMoves/);
  });

  it("新 skillVariant 代號齊全；視覺接口欄位跟原本一樣", () => {
    const { api, UP, g } = boot();
    for (const v of ["anchor_wall_slam", "anchor_pingpong_slam", "anchor_wall_grind", "wormhole_90deg_redirect", "wormhole_portal_punch", "wormhole_wall_snap", "wormhole_guillotine"]) expect(api.VARIANTS).toContain(v);
    g.startMatch({ mode: "practice", p1Archetype: "ANCHOR", p2Archetype: "WORMHOLE" });
    const keys = Object.keys(UP.getArchetypeVisualState(g.fighters[0])).sort();
    expect(keys).toEqual(["accentIntensity", "archetype", "chargeRatio", "isOverdriveFlow", "orbitCount", "skillPhase", "skillProgress", "skillVariant", "synergyTag"]);
    expect(UP.getArchetypeVisualState.__advMoves).toBe(true);
  });

  it("enabled=false：整場 AI 對打跟沒載入一模一樣", () => {
    const play = withAdv => {
      const B = boot(withAdv);
      if (B.api) B.api.config.enabled = false;
      B.g.startMatch({ mode: "watch", p1Archetype: "ANCHOR", p2Archetype: "WORMHOLE", aiDifficulty: "hard" });
      tick(B.g, 10);
      return B.g.fighters.map(f => [Math.round(f.x), Math.round(f.y), Math.round(f.hp), f.state]);
    };
    expect(play(true)).toEqual(play(false));
  });

  it("鎖魂／裂隙各打 20 秒 AI 對戰（含覺醒）不出錯", () => {
    for (const flow of [false, true]) {
      for (const [p1, p2] of [["ANCHOR", "WORMHOLE"], ["WORMHOLE", "ANCHOR"], ["ANCHOR", "COLOSSUS"]]) {
        const B = boot();
        B.UP.config.forceFlow = flow;
        B.g.startMatch({ mode: "watch", p1Archetype: p1, p2Archetype: p2, aiDifficulty: "hard" });
        expect(() => tick(B.g, 20), `${p1} vs ${p2} flow=${flow}`).not.toThrow();
      }
    }
  }, 40000);

  it("音效函式在沒有聲音環境也不會丟錯", () => {
    const { api, g } = boot();
    expect(() => { api.playAnchorBuildingSlam(g, 3); api.playPortalPunch(g); api.playPortalGuillotine(g); }).not.toThrow();
  });
});

describe("⛓️ 鎖魂：抓人摔樓", () => {
  it("建築查詢：findNearestBuildingInDir 找得到右邊那棟、左邊沒有就回 null", () => {
    const B = match("ANCHOR");
    arena(B, [[2200, 2400, 400]]);
    const y = B.g.world.groundY;
    const r = B.api.findNearestBuildingInDir(B.g, 1900, y, 1, 420);
    expect(r).toBeTruthy();
    expect(r.x).toBe(Math.floor(2200 / B.g.world.cell) * B.g.world.cell);   // 牆面＝第一格的左緣
    expect(B.api.findNearestBuildingInDir(B.g, 1900, y, -1, 420)).toBe(null);
  });

  it("智慧尋樓重摔：方向＋K → 凌空甩舉 → 1850 px/s 砸進那棟樓（卡肉＋拆樓＋扣血）", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[2150, 2350, 420]]);
    place(g, a, 1700); place(g, b, 1840);
    hook(B);
    const before = cells(g), hp0 = b.hp;
    const r = a.releaseSkill(0, 1, 0);
    expect(r.kind).toBe("anchorWallSlam");
    expect(B.UP.getArchetypeVisualState(a).skillVariant).toBe("anchor_wall_slam");
    expect(g.anchor.chains.get(a).state).toBe("advTether");     // 鏈子不收
    tick(g, 0.12);
    const sp = Math.hypot(b.vx, b.vy);
    expect(sp).toBeGreaterThan(1500);
    let S = null;
    for (let i = 0; i < 60; i++) { g.tick(1 / 60); S = g.advancedMoves.slams.get(a); if (!S || S.wallT !== null) break; }
    expect(cells(g)).toBeLessThan(before);
    expect(b.hp).toBeLessThan(hp0);
  });

  it("目標方向沒有樓 → 自動改判垂直砸地重摔，對手往上彈", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, []);
    place(g, a, 1700); place(g, b, 1840);
    hook(B);
    const r = a.releaseSkill(0, 1, 0);
    expect(r.kind).toBe("anchorPileDriver");
    expect(b.vy).toBeLessThan(-600);
    expect(g.anchor.chains.has(a)).toBe(false);
  });

  it("連環拍擊：撞牆 0.75s 內反向＋術 → 扯去另一棟（扣 5 查克拉），第 3 摔必肢解", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[1300, 1500, 500], [2150, 2350, 500]]);
    place(g, a, 1800); place(g, b, 1920);
    a.chakra = 100;
    hook(B);
    expect(a.releaseSkill(0, 1, 0).kind).toBe("anchorWallSlam");
    const waitWall = () => { for (let i = 0; i < 90; i++) { g.tick(1 / 60); const S = g.advancedMoves.slams.get(a); if (S && S.wallT !== null) return S; } return null; };
    let S = waitWall();
    expect(S).toBeTruthy();
    const ck = a.chakra;
    a.skillCd = 0;
    const r2 = a.releaseSkill(0, -1, 0);
    expect(r2.kind).toBe("anchorPingPongSlam");
    expect(r2.n).toBe(2);
    expect(a.chakra).toBeCloseTo(ck - 5, 5);
    expect(B.UP.getArchetypeVisualState(a).skillVariant).toBe("anchor_pingpong_slam");
    S = waitWall();
    expect(S).toBeTruthy();
    a.skillCd = 0;
    const lost0 = g.limbState[b.idx]?.lost || 0;
    const r3 = a.releaseSkill(0, 1, 0);
    expect(r3.n).toBe(3);
    tick(g, 0.12);   // 甩舉完成 → 第 3 摔發射（貫穿拆樓＝肢解判定）
    expect((g.limbState[b.idx]?.lost || 0)).toBeGreaterThan(lost0);
    // 已經 3 摔：不能再連
    S = waitWall();
    a.skillCd = 0;
    const r4 = a.releaseSkill(0, -1, 0);
    expect(r4 && r4.kind).not.toBe("anchorPingPongSlam");
  });

  it("乒乓摔窗口放寬到 0.75s：撞牆後 0.7s 才按反向＋術也接得上", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    expect(B.api.config.anchor.pingWindowSec).toBe(0.75);
    arena(B, [[1300, 1500, 500], [2150, 2350, 500]]);
    place(g, a, 1800); place(g, b, 1920);
    a.chakra = 100;
    hook(B);
    a.releaseSkill(0, 1, 0);
    for (let i = 0; i < 90; i++) { g.tick(1 / 60); const S = g.advancedMoves.slams.get(a); if (S && S.wallT !== null) break; }
    expect(g.advancedMoves.slams.get(a)?.wallT).not.toBe(null);
    tick(g, 0.7);
    a.skillCd = 0;
    const r = a.releaseSkill(0, -1, 0);
    expect(r && r.kind).toBe("anchorPingPongSlam");
  });

  it("錯過黃金時機就不能連；同方向也不行", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[1300, 1500, 500], [2150, 2350, 500]]);
    place(g, a, 1800); place(g, b, 1920);
    a.chakra = 100;
    hook(B);
    a.releaseSkill(0, 1, 0);
    for (let i = 0; i < 90; i++) { g.tick(1 / 60); const S = g.advancedMoves.slams.get(a); if (S && S.wallT !== null) break; }
    a.skillCd = 0;
    const same = a.releaseSkill(0, 1, 0);
    expect(same.kind).not.toBe("anchorPingPongSlam");
    tick(g, B.api.config.anchor.pingWindowSec + 0.05);
    a.skillCd = 0;
    const late = a.releaseSkill(0, -1, 0);
    expect(late && late.kind).not.toBe("anchorPingPongSlam");
  });

  it("安全防呆：目標樓半路先倒 → 敵人維持高速水平飛出、自動解除鎖鏈", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[2150, 2350, 420]]);
    place(g, a, 1700); place(g, b, 1840);
    hook(B);
    a.releaseSkill(0, 1, 0);
    arena(B, []);                        // 樓在甩的途中整棟沒了
    tick(g, 0.2);
    expect(g.advancedMoves.slams.has(a)).toBe(false);
    expect(g.anchor.chains.has(a)).toBe(false);
    expect(Math.abs(b.vx)).toBeGreaterThan(1000);
  });

  it("摩天樓刷牆拖拽：高空貼牆＋下＋術 → 一路刮到地面（削牆、連擊、最後重砸彈起）", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[2000, 2200, 700]]);
    const gy = g.world.groundY;
    place(g, a, 1700); place(g, b, 1975, gy - 520);
    b.launched = true;
    // 直接做成「鎖鏈剛鉤中敵人」的狀態（跟 sweepHit 鉤中時設的欄位一樣）
    a.facing = 1;
    const ch = g.anchor.fire(a, 0, 1, -1);
    Object.assign(ch, { state: "hookEnemy", target: b, targetKind: "fighter", x: b.x, y: b.y - 44, windowT: g.anchor.cfg().whipDurationSec, parryT: 0, thrashCount: 0, thrashCd: 0.08, lastDirKey: "", tense: true });
    const before = cells(g), hp0 = b.hp;
    const r = a.releaseSkill(0, 0, 1);
    expect(r.kind).toBe("anchorWallGrind");
    expect(B.UP.getArchetypeVisualState(a).skillVariant).toBe("anchor_wall_grind");
    tick(g, 0.6);
    expect(g.advancedMoves.grinds.has(a)).toBe(false);
    expect(cells(g)).toBeLessThan(before);
    expect(b.hp).toBeLessThan(hp0);
    expect(b.vy).toBeLessThan(0);        // 最後重砸彈起
  });

  it("方向＋E 也能觸發尋樓重摔（不加新鍵）", () => {
    const B = match("ANCHOR");
    const { g, a, b } = B;
    arena(B, [[2150, 2350, 420]]);
    place(g, a, 1700); place(g, b, 1840);
    hook(B);
    a.ctrl.dx = 1; a.ctrl.H.add("interact");
    g.tick(1 / 60);
    expect(g.advancedMoves.slams.has(a)).toBe(true);
    expect(g.anchor.chains.get(a).state).toBe("advTether");
  });
});

describe("🌀 裂隙：傳送門神操", () => {
  const portal = (g, f, slot, x, y) => { const p = { id: g.wormhole.nextId++, owner: f, slot, x, y, r: 54, life: 14, max: 14, pulse: 0, cdMap: new Map() }; g.wormhole.portals.push(p); return p; };

  it("90° 音爆改道砲：雙門間垂直落體 → 前＋術 → 垂直速度完全轉成水平", () => {
    const B = match("WORMHOLE");
    const { g, a, b } = B;
    arena(B, []);
    place(g, a, 1500);
    portal(g, a, "blue", 2000, g.world.groundY - 40);
    portal(g, a, "orange", 2000, 200);
    place(g, b, 2000, 600);
    b.launched = true; b.vx = 0; b.vy = 2100; b.state = "hitstun";
    a.chakra = 100;
    const r = a.releaseSkill(0, 1, 0);
    expect(r.kind).toBe("wormholeRedirect");
    expect(r.speed).toBeCloseTo(2100, 0);
    expect(b.vx).toBeCloseTo(2100, 0);
    expect(Math.abs(b.vy)).toBeLessThan(100);
    expect(B.UP.getArchetypeVisualState(a).skillVariant).toBe("wormhole_90deg_redirect");
  });

  it("沒有在落體就照原本開門（不搶原功能）", () => {
    const B = match("WORMHOLE");
    const { g, a } = B;
    arena(B, []);
    place(g, a, 1500);
    a.chakra = 100;
    const r = a.releaseSkill(0, 1, 0);
    expect(r.kind).toBe("wormholeOpen");
  });

  it("跨門隔空偷拳：對著身前的門揮 J3 → 從遠方另一扇門打出來", () => {
    const B = match("WORMHOLE");
    const { g, a, b, MOVES } = B;
    arena(B, []);
    place(g, a, 1200); a.facing = 1;
    portal(g, a, "blue", 1270, g.world.groundY - 46);
    portal(g, a, "orange", 2400, g.world.groundY - 46);
    place(g, b, 2460);
    const hp0 = b.hp;
    a.startMove(MOVES.jab3);
    a.onMoveActive(a.move);
    expect(b.hp).toBeLessThan(hp0);
    expect(b.vx).toBeGreaterThan(0);
    expect(B.UP.getArchetypeVisualState(a).skillVariant).toBe("wormhole_portal_punch");
  });

  it("建築貼牆開門：樓側 140px 內開門會吸附在牆面；敵人被轟過去直接穿牆傳送", () => {
    const B = match("WORMHOLE");
    const { g, a, b } = B;
    arena(B, [[1800, 2000, 500], [3000, 3200, 500]]);
    place(g, a, 1720); a.facing = 1; a.chakra = 200;
    const r1 = a.releaseSkill(0, 1, 0);
    expect(r1.portal.wallSnap).toBeTruthy();
    expect(Math.abs(r1.portal.x - 1800)).toBeLessThan(30);
    place(g, a, 2930); a.facing = 1; a.skillCd = 0;
    const r2 = a.releaseSkill(0, 1, 0);
    expect(r2.portal.wallSnap).toBeTruthy();
    // 敵人從左邊被轟向第一面牆
    place(g, b, 1600, r1.portal.y + 44);
    b.launched = true; b.state = "hitstun"; b.vx = 1600; b.vy = 0;
    const before = cells(g);
    tick(g, 0.2);
    expect(b.x).toBeGreaterThan(2500);       // 從另一棟的牆面噴出來
    expect(cells(g)).toBe(before);           // 沒有撞爛第一棟
  });

  it("空間斷頭台：敵人卡在門的切面時長按術 → 雙門閉合、高額傷害、肢解", () => {
    const B = match("WORMHOLE");
    const { g, a, b } = B;
    arena(B, []);
    place(g, a, 1500);
    const p = portal(g, a, "blue", 1800, g.world.groundY - 46);
    portal(g, a, "orange", 2400, 300);
    place(g, b, 1800);
    a.chakra = 100;
    a.chargeKind = "skill"; a.chargeT = 0.5;
    const hp0 = b.hp;
    const r = a.releaseSkill(0.5, 0, 0);
    expect(r.kind).toBe("wormholeGuillotine");
    expect(g.wormhole.portals.filter(q => q.owner === a).length).toBe(0);
    expect(hp0 - b.hp).toBeGreaterThan(60);
    expect(g.limbState[b.idx]?.lost || 0).toBeGreaterThan(0);
    void p;
  });

  it("單門冷卻 0.18s 防鬼畜", () => {
    const B = match("WORMHOLE");
    const { g, a, b } = B;
    const p = portal(g, a, "blue", 1800, 500);
    p.cdMap.set(b, g.time - 0.16);
    expect(g.wormhole._canTeleport(b, p)).toBe(false);
    p.cdMap.set(b, g.time - 0.2);
    expect(g.wormhole._canTeleport(b, p)).toBe(true);
  });
});

describe("通用：牆面反彈極速追擊", () => {
  it("把人打到牆反彈後 0.25s 內按 Shift → 零硬直衝刺、速度 +20%；過了時機就沒有", () => {
    const run = late => {
      const B = match("OVERCHARGE", "STASIS");
      const { g, a, b } = B;
      arena(B, []);
      place(g, a, 1500); place(g, b, 1800, g.world.groundY - 100);
      a.state = "attack";
      g.applyHit(a, b, { dmg: 10, kb: 900, dirX: 1, dirY: -0.2, grade: 2, px: b.x, py: b.y - 44 });
      g.wallBounceFX(b, b.x, b.y - 44, 900, 1, 0);
      if (late) tick(g, 0.3);
      a.ctrl.dx = 1; a.ctrl.H.add("dash");
      a.dodgeCd = 0;
      a.update(1 / 60);
      return a;
    };
    const fast = run(false);
    expect(fast.state).toBe("dodge");
    const base = tuning.movement.dodgeSpeed;
    expect(Math.abs(fast.vx)).toBeGreaterThan(base * 1.15);
    const slow = run(true);
    expect(Math.abs(slow.vx)).toBeLessThan(base * 1.15);
  });
});
