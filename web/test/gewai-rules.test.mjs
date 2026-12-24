// 《格外》規則測試：資料寫對了沒、任兩樣東西是不是真的都有反應、六個維度放著跑會不會壞掉
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { catalog, loadDB, ROOT, vocabMd } from "../scripts/gewai.mjs";
import { addSpecies } from "../public/gewai/src/db.js";
import { CONDITIONS_IMPLEMENTED, VERBS_IMPLEMENTED } from "../public/gewai/src/brain.js";
import { IMPLEMENTED } from "../public/gewai/src/effects.js";
import { boxHit } from "../public/gewai/src/body.js";
import { explain } from "../public/gewai/src/interact.js";
import { SAMPLE } from "../public/gewai/src/sample.js";
import { validateAll, validateSpecies } from "../public/gewai/src/validate.js";
import { CONDITIONS, EFFECTS, VERBS } from "../public/gewai/src/vocab.js";
import { Universe } from "../public/gewai/src/world.js";

const db = await loadDB(), S = Object.values(db.species);
const run = (W, sec) => { for (let i = 0; i < sec * 60; i++) { W.step(1 / 60); W.events.length = 0; } };
const arena = id => { const W = new Universe(db, 1).enter(id); W.ents.length = 0; W.view.x = 2000; W.view.y = 100; return W; };

describe("資料", () => {
  it("全部通過驗收員", () => { expect(validateAll(db)).toEqual([]); });
  it("詞彙表寫的都有實作，實作的都有寫進詞彙表", () => {
    expect([...VERBS_IMPLEMENTED].sort()).toEqual(Object.keys(VERBS).sort());
    expect([...IMPLEMENTED].sort()).toEqual(Object.keys(EFFECTS).sort());
    expect([...CONDITIONS_IMPLEMENTED].sort()).toEqual(Object.keys(CONDITIONS).map(k => k.split(":")[0]).sort());
  });
  it("目錄和 AGENTS.md 的詞彙表是最新的", () => {
    expect(readFileSync(ROOT + "docs/CATALOG.md", "utf8")).toBe(catalog(db));
    expect(readFileSync(ROOT + "AGENTS.md", "utf8")).toContain(vocabMd(db));
  });
  it("AGENTS.md 裡的完整範例真的放得進去", () => {
    const ex = JSON.parse(readFileSync(ROOT + "AGENTS.md", "utf8").match(/```json species\n([\s\S]*?)```/)[1]);
    expect(validateSpecies(ex, db).errors).toEqual([]);
  });
  it("驗收員擋得住壞資料，而且講得出哪裡錯", () => {
    const bad = (f, word) => { const s = structuredClone(SAMPLE); f(s); expect(validateSpecies(s, db).errors.join("\n")).toContain(word); };
    expect(validateSpecies(SAMPLE, db).errors).toEqual([]);
    bad(s => { s.elements = ["love"]; }, "love"); bad(s => { s.sprite.frames[0][3] += "b"; }, "第 4 列"); bad(s => { s.brain.pop(); }, "always"); bad(s => { s.brain[0].do = "fly"; }, "fly"); bad(s => { s.diet = []; }, "diet"); bad(s => { s.id = "A B"; }, "id"); bad(s => { s.sprite.palette.b = "blue"; }, "#rrggbb"); bad(s => { s.body.mass = 9999; }, "body.mass"); bad(s => { s.home.biomes = ["moon"]; }, "moon");
    expect(validateSpecies({ ...SAMPLE, superpower: 9 }, db).warnings.join()).toContain("superpower"); for (const s of S) expect(validateSpecies(JSON.parse(readFileSync(`${ROOT}data/species/${s.id}.json`, "utf8")), db, { existing: false }).warnings, s.name).toEqual([]);
    expect(validateSpecies(null, db).errors.length).toBeGreaterThan(0); expect(validateSpecies([], db).errors.length).toBeGreaterThan(0); expect(validateSpecies({}, db).errors.length).toBeGreaterThan(3);
  });
});

describe("互動", () => {
  it("任兩種格靈（包含自己碰自己）都至少有一條反應", () => {
    let n = 0; for (let i = 0; i < S.length; i++) for (let j = i; j < S.length; j++) { const R = explain(db, S[i], S[j]).filter(r => r.effects.length); expect(R.length, `${S[i].name} × ${S[j].name}`).toBeGreaterThan(0); n++; }
    expect(n).toBe(S.length * (S.length + 1) / 2);
  });
  it("糰糰碰營火會膨起來", () => {
    const W = arena("ingrid"); let grew = false;
    for (let k = 0; k < 12 && !grew; k++) { const a = W.spawn("mochi", 2200, 60), b = W.spawn("campfire", 2208, 60); a.hunger = 90; W.touch(a, b); grew = a.scale > 1.05; W.remove(a); if (!b.dead) W.remove(b); }
    expect(grew).toBe(true);
  });
  it("碰到壞點會去別的維度，而且狀態跟著過去", () => {
    const U = new Universe(db, 1), W = U.enter("ingrid"), e = W.spawn("mochi", 2200, 60), p = W.spawn("deadpixel", 2204, 60); e.hue = 123; W.touch(p, e);
    expect(e.dead).toBe(true); const to = Object.keys(U.waiting).find(k => U.waiting[k].length); const N = U.enter(to); expect(N.ents.some(o => o.sp.id === "mochi" && o.hue === 123)).toBe(true);
  });
});

describe("物理", () => {
  const drop = (W, id, sec = 4) => { const e = W.spawn(id, 2240, W.ph / 2); W.cells.dig2(1120, W.cells.h / 2 | 0, 40, 0); e.asleep = false; e.sp.kind !== "object" && (e.act = { do: "idle", t: 999, with: {} }); const y = e.y; run(W, sec); return e.y - y; };
  it("重力朝下往下掉、重力朝上往上掉、壞點不會掉", () => { expect(drop(arena("ingrid"), "boba")).toBeGreaterThan(20); const up = arena("ingrid"); up.base = { x: 0, y: -1 }; up.g = { x: 0, y: -1 }; expect(drop(up, "boba")).toBeLessThan(-20); expect(Math.abs(drop(arena("ingrid"), "deadpixel"))).toBeLessThan(4); });
  it("正式地圖的重力都朝下、不會自己亂轉，也沒有整張顛倒", () => { for (const d of Object.values(db.dims)) { expect(d.gravity[0], d.name).toBe(0); expect(d.gravity[1], d.name).toBeGreaterThan(0); expect(d.rotate ?? d.flip, d.name).toBeUndefined(); } });
  it("找空位：叫在石頭裡面，也會站到外面的空地", () => { const W = arena("ingrid"), C = W.cells; for (let j = 60; j < 140; j++) for (let i = 1050; i < 1150; i++) C.set(i, j, db.matId.stone); for (const s of S) { const p = W.free(s, 2200, 200); expect(boxHit(W, p.x, p.y, s.box.w / 2, s.box.h / 2), s.name).toBe(0); } });
  it("輕的浮在水上、重的沉下去", () => {
    const y = id => { const W = arena("ingrid"); for (let j = 100; j < 175; j++) for (let i = 1050; i < 1200; i++) W.cells.set(i, j, j < 125 ? 0 : i < 1055 || i > 1194 || j > 169 ? db.matId.stone : db.matId.water); const e = W.spawn(id, 2240, 270); run(W, 5); return e.y; };
    expect(y("cardbox")).toBeLessThan(270); expect(y("blackholecan")).toBeGreaterThan(315);
  });
  it("沙會往下堆、水會滅火", () => {
    const W = arena("ingrid"), C = W.cells, id = db.matId; for (let j = 60; j < 120; j++) for (let i = 1050; i < 1150; i++) C.set(i, j, j > 115 ? id.stone : 0);
    C.dig2(1100, 70, 5, id.sand); run(W, 3); let hi = 0, lo = 0; for (let j = 60; j < 116; j++) for (let i = 1050; i < 1150; i++) if (C.get(i, j) === id.sand) j < 95 ? hi++ : lo++; expect(hi).toBe(0); expect(lo).toBeGreaterThan(60);
    C.dig2(1070, 108, 5, id.leaf); C.dig2(1070, 108, 2, id.fire); C.dig2(1070, 92, 10, id.water); run(W, 4); expect(C.count(1070, 108, 12, id.fire)).toBe(0);
  });
});

describe("習性", () => {
  it("反骨仔：你盯著牠，牠就離開你的游標，旁邊有別人也一樣", () => {
    for (const side of [-1, 1]) { const W = arena("midnight"), C = W.cells; W.view.x = 2000; for (let j = 40; j < 110; j++) for (let i = 900; i < 1300; i++) C.set(i, j, j > 100 ? db.matId.stone : 0);
      const e = W.spawn("contrabone", 2200, 190), o = W.spawn("cardbox", 2200 - side * 60, 190); e.hunger = e.energy = 90; o.quiet = 1e9; run(W, 0.5); let d = 0;
      for (let i = 0; i < 180; i++) { W.cursor = { x: e.x + side * 40, y: e.y }; const x = e.x; W.step(1 / 60); d += e.x - x; } expect(d * side, `游標在${side > 0 ? "右" : "左"}`).toBeLessThan(-15); }
  });
});

describe("生態", () => {
  it.each(Object.keys(db.dims))("%s 放著跑 90 秒：沒有壞掉、沒有滅絕、沒有爆量", id => {
    const W = new Universe(db, 1).enter(id), e0 = W.ents.find(e => e.sp.kind !== "object"); W.view.x = Math.max(0, Math.min(W.pw - 480, e0.x - 240)); W.view.y = Math.max(0, Math.min(W.ph - 270, e0.y - 135)); run(W, 90);
    for (const e of W.ents) { expect(Number.isFinite(e.x + e.y + e.vx + e.vy + e.hunger + e.energy + e.mood), e.sp.name).toBe(true); expect(e.x > 0 && e.x < W.pw && e.y > 0 && e.y < W.ph, e.sp.name).toBe(true); }
    expect(W.ents.length).toBeLessThan(170); for (const s of S) if (s.home?.dim === id) expect(W.countOf(s.id), s.name).toBeGreaterThan(0);
  }, 60000);
  it("同一個種子長出同一個世界", () => { const a = new Universe(db, 7).enter("void404").cells.m, b = new Universe(db, 7).enter("void404").cells.m; expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0); });
  it("新生物放進來就會自己活", () => { const d = { ...db, species: { ...db.species } }; addSpecies(d, structuredClone(SAMPLE)); const W = new Universe(d, 1).enter("ingrid"); expect(W.countOf(SAMPLE.id)).toBeGreaterThan(0); run(W, 20); expect(W.countOf(SAMPLE.id)).toBeGreaterThan(0); });
});
