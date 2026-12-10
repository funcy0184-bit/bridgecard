// 斷界之拳 V2｜2v2 組隊大亂鬥：隊伍、最近敵人鎖定、不誤傷隊友、淘汰／全滅 KO、操控分配、鏡頭、相容 1v1
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/tuning.json"));
const FILES = ["util", "sfx", "input", "world", "particles", "camera", "director", "abilities", "prism", "anchor",
  "nitro", "wormhole", "polarity", "colossus", "fighter", "ai", "renderer", "game"];
const ALL = ["OVERCHARGE", "SUMMONER", "EARTH", "PRISM", "ANCHOR", "NITRO", "WORMHOLE", "POLARITY", "COLOSSUS"];

// 啟動「真的」Game 類別（畫布與 DOM 用不做事的替身），測的是遊戲本體行為而不是原始碼字串
function bootGame() {
  const nop = new Proxy(function () {}, { get: (t, k) => (k === "canvas" ? {} : nop), apply: () => nop, set: () => true });
  const el = () => ({ hidden: true, style: {}, addEventListener() {}, getContext: () => nop, focus() {} });
  const document = { querySelector: s => (s === "#game" ? el() : null), createElement: () => el(), activeElement: null };
  const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} }, performance: { now: () => 0 }, Math, document });
  for (const f of FILES) vm.runInContext(read(`src/${f}.js`), ctx, { filename: `${f}.js` });
  const get = n => vm.runInContext(n, ctx);
  const g = new (get("Game"))(JSON.parse(JSON.stringify(tuning)));
  return { g, get };
}

function team(g, extra = {}) {
  g.startMatch({ mode: "team_2v2", aiDifficulty: "normal", team1: ["OVERCHARGE", "NITRO"], team2: ["SUMMONER", "WORMHOLE"], team2v2Control: "ai_watch", ...extra });
  return g.fighters;
}

describe("2v2 開局與設定相容", () => {
  it("team_2v2：場上 4 位、排法 [隊1-A, 隊2-A, 隊1-B, 隊2-B]、隊伍 0/1/0/1、陣容照設定", () => {
    const { g } = bootGame();
    const fs = team(g, { team1: ["NITRO", "WORMHOLE"], team2: ["PRISM", "COLOSSUS"] });
    expect(g.teamMode).toBe(true);
    expect(fs.length).toBe(4);
    expect(fs.map(f => f.team)).toEqual([0, 1, 0, 1]);
    expect(fs.map(f => f.charId)).toEqual(["nitro", "prism", "wormhole", "colossus"]);
    expect(g.currentConfig.team1).toEqual(["NITRO", "WORMHOLE"]);
    expect(g.currentConfig.team2).toEqual(["PRISM", "COLOSSUS"]);
    expect(g.currentConfig.team2v2Control).toBe("ai_watch");
    // 隊伍兩邊分開站
    expect(Math.max(fs[0].x, fs[2].x)).toBeLessThan(Math.min(fs[1].x, fs[3].x));
  });

  it("原本 1v1 格式完全相容：只有 2 位、teamMode 關閉、opp 就是另一位", () => {
    const { g } = bootGame();
    g.startMatch({ mode: "vs_ai", aiDifficulty: "hard", p1Archetype: "PRISM", p2Archetype: "ANCHOR" });
    expect(g.teamMode).toBe(false);
    expect(g.fighters.length).toBe(2);
    const [a, b] = g.fighters;
    expect([a.charId, b.charId]).toEqual(["prism", "anchor"]);
    expect([a.team, b.team]).toEqual([0, 1]);
    expect(a.opp).toBe(b);
    expect(b.opp).toBe(a);
  });

  it("切回 1v1 再切回 2v2：上一場 2v2 陣容與操控方式被記住", () => {
    const { g } = bootGame();
    team(g, { team1: ["EARTH", "PRISM"], team2: ["POLARITY", "ANCHOR"], team2v2Control: "2p_coop" });
    g.startMatch({ mode: "vs_ai", p1Archetype: "OVERCHARGE", p2Archetype: "SUMMONER" });
    expect(g.fighters.length).toBe(2);
    g.startMatch({ mode: "team_2v2" });
    expect(g.fighters.map(f => f.charId)).toEqual(["earthking", "polarity", "prism", "anchor"]);
    expect(g.team2v2Control).toBe("2p_coop");
  });

  it("大廳背景（title）一律回到 1v1，不會在選角畫面跑 4 人", () => {
    const { g } = bootGame();
    team(g);
    g.newMatch("title", "team_2v2");
    expect(g.teamMode).toBe(false);
    expect(g.fighters.length).toBe(2);
  });
});

describe("隊伍判定：最近敵人、同隊辨識", () => {
  it("opp 鎖定最近的存活敵人；被淘汰的敵人跳過", () => {
    const { g } = bootGame();
    const [a, b, a2, b2] = team(g);
    a.x = 2000; b.x = 2600; b2.x = 2150; a2.x = 1800;
    expect(a.opp).toBe(b2);
    b2.ko = true;
    expect(a.opp).toBe(b);
    expect(a.allies).toEqual([a2]);
  });

  it("sameTeam：隊友 true、敵人 false、自己 true；1v1 兩人永遠是敵人", () => {
    const { g, get } = bootGame();
    const sameTeam = get("sameTeam");
    const [a, b, a2, b2] = team(g);
    expect(sameTeam(a, a2)).toBe(true);
    expect(sameTeam(b, b2)).toBe(true);
    expect(sameTeam(a, b)).toBe(false);
    expect(sameTeam(a2, b2)).toBe(false);
    expect(sameTeam(a, a)).toBe(true);
    expect(sameTeam(a, null)).toBe(false);
    g.startMatch({ mode: "vs_ai" });
    expect(sameTeam(g.fighters[0], g.fighters[1])).toBe(false);
  });
});

describe("不誤傷隊友", () => {
  it("近身攻擊：揮拳範圍同時蓋到隊友與兩個敵人 → 只打到兩個敵人", () => {
    const { g } = bootGame();
    const [a, b, a2, b2] = team(g);
    const box = { x: 0, y: 0, w: 10000, h: 10000 };
    a.hitbox = () => box;
    a.move = { hitSet: new Set(), d: { dmg: 1, kb: 1, grade: 1 }, chargeU: 0, clashed: false };
    for (const f of [b, a2, b2]) { f.hitbox = () => null; f.move = null; f.invuln = 0; f.state = "idle"; }
    const hits = [];
    g.applyHit = (att, def) => { hits.push(def); return "hit"; };
    g.stepCombat();
    expect(hits).toContain(b);
    expect(hits).toContain(b2);
    expect(hits).not.toContain(a2);
  });

  it("近身攻擊不會打掉隊友的飛石", () => {
    const { g } = bootGame();
    const [a, , a2] = team(g);
    const box = { x: 0, y: 0, w: 10000, h: 10000 };
    a.hitbox = () => box;
    a.move = { hitSet: new Set(), d: { dmg: 1, kb: 1, grade: 1 }, chargeU: 0, clashed: false };
    const rock = { owner: a2, x: 100, y: 100, vx: 300, vy: 0, size: 20, life: 2 };
    g.abilities.projectiles.push(rock);
    g.applyHit = () => "hit";
    g.stepCombat();
    expect(g.abilities.projectiles.includes(rock)).toBe(true);
    expect(rock.owner).toBe(a2);
  });

  it("鏡界的鏡子：被擊飛的隊友直接穿過、被擊飛的敵人照樣折射", () => {
    const { g } = bootGame();
    const [, b, a2] = team(g, { team1: ["PRISM", "NITRO"] });
    const owner = g.fighters[0];
    owner.facing = 1;
    const m = g.prism.placeMirror(owner, 0);
    const fly = (f, vx) => {
      f.launched = true; f.state = "launched"; f.onGround = false;
      f.x = m.cx + 60; f.y = m.cy + 44;
      g.prism.capture();
      f.x = m.cx + 30; f.vx = vx; f.vy = 0;
      g.prism.update(1 / 120);
    };
    fly(a2, -1000);
    expect(a2.vx).toBe(-1000);
    g.time += 1;
    fly(b, -1000);
    expect(b.vx).toBeGreaterThan(0);
  });

  it("4 AI 全自動大亂鬥（9 角色輪替）：所有命中都打在敵隊身上，沒有任何一下打到隊友", () => {
    const { g } = bootGame();
    let hits = 0, friendly = 0;
    for (let r = 0; r < 3; r++) {
      team(g, { team1: [ALL[r * 3], ALL[r * 3 + 1]], team2: [ALL[r * 3 + 2], ALL[(r * 3 + 4) % 9]], aiDifficulty: "hard" });
      const orig = g.applyHit.bind(g);
      g.applyHit = (att, def, h) => { hits++; if (att && def && att !== def && att.team === def.team) friendly++; return orig(att, def, h); };
      for (let i = 0; i < 120 * 25 && g.mode !== "ko"; i++) g.tick(1 / 120);
    }
    expect(hits).toBeGreaterThan(0);
    expect(friendly).toBe(0);
  });
});

describe("淘汰與全滅 KO", () => {
  it("先倒一位：只出局（OUT）、比賽繼續；同隊兩位都倒 → KO、勝方是另一隊", () => {
    const { g } = bootGame();
    const [a, b, a2, b2] = team(g);
    const hit = (att, def) => g.applyHit(att, def, { dmg: 99999, kb: 900, dirX: 1, dirY: -0.3, grade: 3, px: def.x, py: def.y - 44, chargeU: 0 });
    b.invuln = 0; b.state = "idle";
    hit(a, b);
    expect(b.ko).toBe(true);
    expect(g.mode).toBe("fight");
    expect(g.fx.banner.big).toBe("OUT!");
    expect(a.opp).toBe(b2);
    b2.invuln = 0; b2.state = "idle";
    hit(a2, b2);
    expect(g.mode).toBe("ko");
    expect(g.winner.team).toBe(0);
  });

  it("淘汰後的角色不再吃傷害", () => {
    const { g } = bootGame();
    const [a, b] = team(g);
    b.invuln = 0; b.state = "idle";
    g.applyHit(a, b, { dmg: 99999, kb: 900, dirX: 1, dirY: 0, grade: 3, px: b.x, py: b.y, chargeU: 0 });
    expect(g.applyHit(a, b, { dmg: 10, kb: 100, dirX: 1, dirY: 0, grade: 1, px: b.x, py: b.y, chargeU: 0 })).toBe("evade");
  });
});

describe("操控分配與輸入", () => {
  it("1p_ai：1P 操控隊1-A、隊友與敵隊都是 AI；鍵盤只開 1P", () => {
    const { g } = bootGame();
    team(g, { team2v2Control: "1p_ai" });
    g.tick(1 / 120);
    const [a, b, a2, b2] = g.fighters;
    expect(a.ctrl).toBe(g.human);
    expect(a2.ctrl).toBe(g.ai[2]);
    expect(b.ctrl).toBe(g.ai[1]);
    expect(b2.ctrl).toBe(g.ai[3]);
    expect(g.input.capture).toBe(true);
    expect(g.input2.capture).toBe(false);
  });

  it("2p_coop：隊1-B 交給 2P，兩組鍵盤都開", () => {
    const { g } = bootGame();
    team(g, { team2v2Control: "2p_coop" });
    g.tick(1 / 120);
    expect(g.fighters[0].ctrl).toBe(g.human);
    expect(g.fighters[2].ctrl).toBe(g.human2);
    expect(g.fighters[1].ctrl).toBe(g.ai[1]);
    expect(g.input.capture).toBe(true);
    expect(g.input2.capture).toBe(true);
  });

  it("ai_watch：4 位都是 AI，不接玩家鍵盤", () => {
    const { g } = bootGame();
    team(g, { team2v2Control: "ai_watch" });
    g.tick(1 / 120);
    g.fighters.forEach((f, i) => expect(f.ctrl).toBe(g.ai[i]));
    expect(g.input.capture).toBe(false);
    expect(g.input2.capture).toBe(false);
  });

  it("1v1 AI 對決（watch）照舊雙 AI、不接鍵盤；單人打 AI 照舊接 1P 鍵盤", () => {
    const { g } = bootGame();
    g.startMatch({ mode: "watch" });
    g.tick(1 / 120);
    expect(g.fighters[0].ctrl).toBe(g.ai[0]);
    expect(g.input.capture).toBe(false);
    g.startMatch({ mode: "vs_ai" });
    g.tick(1 / 120);
    expect(g.fighters[0].ctrl).toBe(g.human);
    expect(g.input.capture).toBe(true);
  });
});

describe("鏡頭與 HUD", () => {
  it("鏡頭包住所有存活角色；淘汰的人不再拉寬鏡頭", () => {
    const { g } = bootGame();
    const fs = team(g);
    fs[0].x = 1500; fs[2].x = 1700; fs[1].x = 2100; fs[3].x = 3400;
    for (const f of fs) f.y = g.world.groundY;
    const wide = g.cam.target();
    expect(wide.x).toBeGreaterThan(2200);
    fs[3].ko = true;
    const tight = g.cam.target();
    expect(tight.x).toBeLessThan(wide.x);
    expect(tight.z).toBeGreaterThanOrEqual(wide.z);
  });

  it("2v2 隊伍血條：renderer 有精簡雙層隊伍 HUD，連段 HUD 依隊伍分左右", () => {
    const src = read("src/renderer.js");
    expect(src).toContain("drawTeamHUD(ctx, W, H, s)");
    expect(src).toContain("if (g.teamMode && g.fighters.length > 2) { this.drawTeamHUD(ctx, W, H, s);");
    expect(src).toContain("const i = f.team !== undefined ? f.team : k;");
  });
});

describe("大廳：左右雙邊選角＋2v2", () => {
  it("模式含 2v2 組隊、數字鍵 5 切換、三種操控方式、V 切換、RANDOM 頭像格", () => {
    const src = read("src/selectScreen.js");
    expect(src).toContain("{ id: 'team_2v2', zh: '2v2 組隊大亂鬥', en: 'TEAM BATTLE' }");
    expect(src).toContain("if (k === 'Digit5') return setMode('team_2v2');");
    for (const id of ["1p_ai", "2p_coop", "ai_watch"]) expect(src).toContain(`{ id: '${id}'`);
    expect(src).toContain("if (isTeam() && k === 'KeyV') return cycleCtl(1);");
    expect(src).toContain("const RANDOM_IDX = ARCH.length;");
    // 單一視窗高度、不捲動整頁
    expect(src).toContain("height:100vh");
    for (const a of ALL) expect(src).toContain(`id: '${a}'`);
  });
});
