// 《格外》規則測試：資料寫對了沒、任兩樣東西是不是真的都有反應、六個維度放著跑會不會壞掉
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { catalog, loadDB, ROOT, vocabMd } from "../scripts/gewai.mjs";
import { addSpecies, matches } from "../public/gewai/src/db.js";
import { CONDITIONS_IMPLEMENTED, VERBS_IMPLEMENTED } from "../public/gewai/src/brain.js";
import { IMPLEMENTED } from "../public/gewai/src/effects.js";
import { boxHit, collide } from "../public/gewai/src/body.js";
import { explain } from "../public/gewai/src/interact.js";
import { SAMPLE } from "../public/gewai/src/sample.js";
import { Fog } from "../public/gewai/src/fog.js";
import { clean, fresh } from "../public/gewai/src/save.js";
import { migrate } from "../public/gewai/src/migrate.js";
import { validateAll, validateBoss, validateSpecies } from "../public/gewai/src/validate.js";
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

describe("立體世界", () => {
  const W = new Universe(db, 1).enter("ingrid"), C = W.cells, id = db.matId;
  it("營地在正中央而且是平的，飛船立在那裡", () => { const K = C.camp; expect(K.x).toBe(C.w / 2); for (let x = K.x - 50; x <= K.x + 50; x += 5) expect(db.M.block[C.get(x, K.y + 1)] && !db.M.block[C.get(x, K.y - 4)], `x=${x}`).toBeTruthy(); let n = 0; for (let y = K.y - 48; y < K.y; y++) for (let x = K.x - 10; x < K.x + 10; x++) if (C.bg[y * C.w + x] & 128) n++; expect(n).toBeGreaterThan(400); });
  it("往下有三層，直井真的通到底", () => {
    const at = d => W.zoneAt(C.camp.x * 2, (C.camp.y + d) * 2).id; expect([at(-20), at(100), at(240), at(370)]).toEqual(["alley", "crystalmine", "hotspring", "abyss"]);
    for (const s of C.shafts) { const seen = new Set(), q = [[s, C.surf[s] - 6]]; let deep = 0; while (q.length) { const [x, y] = q.pop(), k = y * C.w + x; if (seen.has(k) || db.M.block[C.get(x, y)] || Math.abs(x - s) > 500) continue; seen.add(k); if (y > C.surf[s]) deep = Math.max(deep, y - C.surf[s]); if (deep > 360) break; if (y > C.surf[s] - 8) q.push([x, y - 1]); q.push([x + 1, y], [x - 1, y], [x, y + 1]); } expect(deep, `直井 ${s}`).toBeGreaterThan(330); }
  });
});
describe("天氣", () => {
  it("下雨：外面會濕、火會熄；屋簷下不會濕，被單鬼會去躲", () => {
    const W = arena("ingrid"), C = W.cells, id = db.matId, X = C.camp.x + 200; for (let j = 60; j < 160; j++) for (let i = X - 150; i < X + 150; i++) { C.set(i, j, j > 140 ? id.stone : 0); C.bg[j * C.w + i] = 0; } for (let i = X + 40; i < X + 80; i++) C.set(i, 90, id.stone);
    W.view.x = X * 2 - 240; W.view.y = 120; W.setSky("rain"); const out = W.spawn("mochi", X * 2 - 80, 270), under = W.spawn("mochi", X * 2 + 120, 270), g = W.spawn("sheetghost", X * 2, 200); for (const e of [out, under, g]) { e.hunger = e.energy = 95; e.asleep = false; }
    expect(W.covered(under.x, under.y)).toBe(true); expect(W.covered(out.x, out.y)).toBe(false); W.step(1 / 60); let a = false; for (let i = 0; i < 70; i++) { W.step(1 / 60); a ||= !!out.st.wet; } expect(a).toBe(true); expect(!!under.st.wet).toBe(false); let dry = false; for (let i = 0; i < 1500 && !dry; i++) { W.skyT = 99; W.step(1 / 60); dry = W.covered(g.x, g.y - g.hh); } expect(dry).toBe(true);
  });
});
describe("夥伴與餵食", () => {
  it("用手把果子拿到嘴邊，不餓也會吃；不吃果子的不會收", () => { const W = arena("ingrid"); const feed = id => { const e = W.spawn(id, 2200, 60), f = W.spawn("fruit", 2202, 60); e.hunger = 90; f.held = true; W.touch(f, e); expect(f.dead, "路過碰一下不算").toBeUndefined(); for (let i = 0; i < 30 && !f.dead; i++) { W.time += 1 / 60; W.touch(f, e); } const ok = f.dead; W.remove(e); if (!f.dead) W.remove(f); return !!ok; }; expect(feed("mochi")).toBe(true); expect(feed("touchgrass")).toBe(true); expect(feed("notfound")).toBe(false); });
  it("夥伴不會被吃、不會餓倒、不會自己掉進壞點", () => { const W = arena("ingrid"), m = W.spawn("grindrat", 2200, 60), b = W.spawn("burnout", 2202, 60), p = W.spawn("deadpixel", 2204, 60); m.mate = 1; b.hunger = 5; m.hunger = 0; for (let i = 0; i < 20; i++) { W.time += 20; W.touch(b, m); W.touch(p, m); } W.eat(b, m); expect(m.dead).toBeUndefined(); run(W, 3); expect(m.hunger).toBeGreaterThan(5); });
});
describe("存檔", () => {
  it("壞掉的存檔洗乾淨，不會讓遊戲開不起來", () => {
    for (const x of [null, 5, "x", [], {}, { v: 9 }]) expect(clean(x, db)).toEqual(fresh());
    const s = clean({ v: 1, step: 99, mode: "??", dex: ["mochi", "nobody", 3], owned: [{ n: 1, id: "mochi", party: true, hunger: "a" }, { n: 1, id: "mochi" }, { n: 2, id: "nobody" }, null, ...[3, 4, 5].map(n => ({ n, id: "touchgrass", party: true }))], dims: ["flipside"], mats: ["grass", "love"], fog: { ingrid: 5 }, counters: { a: NaN, b: 2 } }, db);
    expect(s.step).toBe(3); expect(s.mode).toBe("player"); expect(s.dex).toEqual(["mochi"]); expect(s.owned.map(o => o.n)).toEqual([1, 3, 4, 5]); expect(s.owned.filter(o => o.party).length).toBe(3); expect(s.next).toBe(6); expect(s.dims).toEqual(["ingrid"]); expect(s.mats).toEqual(["grass"]); expect(s.fog).toEqual({}); expect(s.counters).toEqual({ b: 2 }); expect(clean(JSON.parse(JSON.stringify(s)), db)).toEqual(s);
  });
  it("迷霧存了再讀一模一樣；大小不對或亂碼就當沒去過", () => { const f = new Fog(8192, 1520); expect(f.reveal(4000, 600, 300)).toBeGreaterThan(100); const g = new Fog(8192, 1520, f.pack()); expect(Buffer.compare(Buffer.from(g.a), Buffer.from(f.a))).toBe(0); expect(g.at(4000, 600)).toBe(true); expect(g.at(100, 100)).toBe(false); expect(new Fog(640, 640, f.pack()).n).toBe(0); expect(new Fog(640, 640, "!!").n).toBe(0); });
});

describe("收服與舊資料", () => {
  const T = S.filter(s => s.kind !== "object");
  it("21 隻都有個性、喜惡、收服步驟、熟了的台詞、能按的招式和帶回來的東西", () => { expect(T.length).toBe(21); for (const s of T) { for (const k of ["personality", "likes", "dislikes", "tame", "produce"]) expect(s[k], `${s.name} ${k}`).toBeTruthy(); for (const k of ["shy", "warm", "buddy", "trip"]) expect(s.lines[k]?.length, `${s.name} ${k}`).toBeGreaterThan(0); expect(s.skill.cool, s.name).toBeGreaterThan(0); } });
  it("要餵的東西牠真的會吃，要碰的反應真的碰得出來", () => { const W = arena("ingrid"); for (const s of T) for (const t of s.tame) { if (t.type === "feed" && t.target !== "any") expect(t.target.startsWith("cell:") ? s.dietCells.has(db.matId[t.target.slice(5)]) : S.some(o => o.kind === "object" && W.likes(s, o) && (t.target === `id:${o.id}` || o.tags.includes(t.target.slice(4)))), `${s.name} ${t.label}`).toBe(true); if (t.type === "react") expect(S.some(o => explain(db, s, o).some(r => r.key === t.key)), `${s.name} ${t.key}`).toBe(true); } });
  it("五個元素、十五種反應，藍屏和冷笑話還在", () => { expect(Object.keys(db.elements).length).toBe(5); expect(Object.keys(db.interactions.elements).length).toBe(15); for (const n of ["藍屏", "冷笑話", "炎上", "去碰草", "CPU 燒了"]) expect(db.interactions.tags.some(r => r.name === n), n).toBe(true); });
  it("舊版自己造的格靈會自動搬家，搬完放得進來", () => { const o = structuredClone(SAMPLE); o.elements = ["machine", "meme"]; o.home = { dim: "flipside", biomes: ["rootgarden"], pop: [1, 2] }; o.brain.unshift({ when: ["near:elem:frost"], do: "approach", with: { to: "elem:meme" } }); expect(validateSpecies(o, db).errors.length).toBeGreaterThan(0); expect(migrate(o)).toBe(true); expect(validateSpecies(o, db).errors).toEqual([]); expect(o.elements).toEqual(["volt", "spirit"]); expect(o.home.dim).toBe("jellydream"); expect(migrate(o)).toBe(false); expect(migrate(null)).toBe(false); });
});

describe("守關的大傢伙與飛船", () => {
  const B = Object.values(db.bosses);
  it("四隻、四個零件，順著打一定去得了每一個世界", () => {
    expect(B.length).toBe(4); expect(new Set(B.map(b => b.part.id)).size).toBe(4); const open = new Set(["ingrid"]);
    for (const b of B) { expect(open.has(b.dim), b.name).toBe(true); b.opens.forEach(d => open.add(d)); } expect([...open].sort()).toEqual(Object.keys(db.dims).sort());
  });
  it("輪到牠的時候，去得了的地方至少有三隻剋得住牠", () => {
    const open = new Set(["ingrid"]), live = () => S.filter(s => s.kind !== "object" && open.has(s.home?.dim));
    for (const b of B) { const L = live(); expect(L.filter(s => b.keys.some(k => matches(k[0], s))).length, b.name).toBeGreaterThanOrEqual(3); b.opens.forEach(d => open.add(d)); }
    for (const id of ["mochi", "touchgrass"]) expect(B[0].keys.some(k => matches(k[0], db.species[id])), "第一隻的弱點，開場兩隻都剋得到").toBe(true);
  });
  it("驗收員擋得住壞掉的守關資料", () => {
    const bad = f => { const b = structuredClone({ ...B[0], dietCells: 0, box: 0 }); f(b); return validateBoss(b, db).join(); };
    expect(bad(() => {})).toBe(""); expect(bad(b => { b.keys = b.keys.slice(0, 1); })).toMatch(/卡關/); expect(bad(b => { b.moves[0].warn = 0.5; })).toMatch(/1.8 秒/); expect(bad(b => { b.hp = 5; })).toMatch(/hp/); expect(bad(b => { b.keys[0][0] = "id:nobody"; })).toMatch(/nobody/); expect(bad(b => { b.sprite.poses.down.rows.pop(); })).toMatch(/一樣大/); expect(bad(b => { b.lines.end = []; })).toMatch(/end/);
  });
  it("大傢伙不進圖鑑、不會被撞出怪事、不受重力", () => {
    const U = new Universe(db, 1), W = U.enter("ingrid"); W.ents.length = 0; W.view.x = 2000; W.view.y = 100; const e = W.spawn(B[0], 2200, 200), m = W.spawn("boba", 2200, 200); e.boss = true; run(W, 2); expect(Math.abs(e.y - 200)).toBeLessThan(1); expect(U.dex.has("overlord")).toBe(false); expect(m.dead).toBeUndefined(); expect(e.act).toBeUndefined();
  });
  it("修好的飛船跟原本一樣大，零件的格子都在圖裡而且真的有變化", () => { const a = db.stamps.stamps.ship.rows, b = db.stamps.stamps.shipfixed.rows; expect(b.map(r => r.length)).toEqual(a.map(r => r.length)); for (const { part: { box: [x0, y0, x1, y1] }, name } of B) { let n = 0; for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (a[j][i] !== b[j][i]) n++; expect(n, name).toBeGreaterThan(3); } });
  it("存檔的零件只認得真的、不會重複", () => { expect(clean({ v: 1, parts: ["overlord", "overlord", "moon", 3], flown: "x" }, db)).toMatchObject({ parts: ["overlord"], flown: 0 }); });
  it("格主會走路，但不進圖鑑、不擋路、不被撞出反應", () => { const U = new Universe(db, 1), W = U.enter("ingrid"); W.ents.length = 0; W.view.x = 2000; W.view.y = 100; const k = W.spawn(db.keeper, 2200, 60), m = W.spawn("boba", 2200, 60); k.boss = true; run(W, 3); expect(k.grounded).toBe(true); expect(U.dex.has("keeper")).toBe(false); expect(m.dead).toBeUndefined(); expect(collide(W, k, m)).toBe(false); });
});
