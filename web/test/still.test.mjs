// 《還是你嗎》：規則、文字完整、結果判斷
import { describe, expect, it } from "vitest";
import { FEARS, FINALE, HABITS, KEEPER, MEMORIES, ORDER, PARTS, TYPES } from "../public/still/src/data.js";
import * as G from "../public/still/src/game.js";
import { home, icon, rain, shop, two } from "../public/still/src/art.js";

const start = (seed = 1) => Object.assign(G.create(seed), { name: "小明", mark: [[[0, 0], [30, 40], [80, 20], [90, 90]]], memory: 0, fear: 1, habit: 2 });
const play = (ans, { seed = 1, pick = o => o[0], told = () => true } = {}) => { const s = start(seed); for (let d = 0; d < 9; d++) { const id = pick(G.offer(s)); G.replace(s, id, d % 2); G.reply(s, told(d)); G.answer(s, ans(id, d)); if (d < 8) G.nextDay(s); } return s; };

describe("還是你嗎", () => {
  it("九天剛好換完九樣，每天最多挑三樣，一天只能換一樣", () => {
    for (let seed = 1; seed < 40; seed++) { const s = start(seed); for (let d = 0; d < 9; d++) { const o = G.offer(s); expect(o).toHaveLength(Math.min(3, 9 - d)); expect(o.every(id => !G.has(s, id))).toBe(true); expect(G.offer(s)).toEqual(o); expect(G.nextDay(s)).toBe(false); expect(G.replace(s, o[0], 0)).toBe(true); expect(G.replace(s, o[1] ?? o[0], 0)).toBe(false); expect(G.answer(s, "yes")).toBe(true); expect(G.answer(s, "no")).toBe(false); expect(G.nextDay(s)).toBe(true); } expect(G.left(s)).toEqual([]); }
  });
  it("選不出來就睡著，醒來一樣會換掉", () => { const s = start(); for (let d = 0; d < 9; d++) { expect(G.sleep(s)).toBe(true); expect(s.pick.slept).toBe(true); G.answer(s, "unsure"); G.nextDay(s); } expect(s.done).toHaveLength(9); });
  it("換掉的東西真的會變：名字、日記、記號、說話、旋律", () => {
    const s = start(), old = G.tune(s); expect(G.nowName(s)).toBe("小明"); expect(G.toldMemory(s)).toBe(MEMORIES[0].real); expect(G.sign(s)).toBe(s.mark);
    for (const [part, sub] of [["name", 1], ["memory", 0], ["hand", 1], ["voice", 0]]) s.done.push({ part, sub, ans: "yes" });
    expect(G.nowName(s)).toBe("小舟"); expect(G.toldMemory(s)).toBe(MEMORIES[0].fixed); expect(G.oldMemory(s)).toBe(MEMORIES[0].real); expect(G.sign(s)).not.toEqual(s.mark); expect(G.speak(s, "「嗨。」")).toBe("「各位聽眾，嗨。」");
    expect(G.tune(s).filter((n, i) => n !== old[i])).toHaveLength(4); expect(G.tune(s, true)).toEqual(old); expect(s.mark).toEqual(start().mark);
  });
  it("全部換完，九個音一個都不剩", () => { for (const sub of [0, 1]) { const s = start(), old = G.tune(s); s.done = ORDER.map(part => ({ part, sub })); expect(G.tune(s).every((n, i) => n !== old[i])).toBe(true); } });
  it("文字都填得滿，沒有漏掉的空格", () => {
    expect(KEEPER).toHaveLength(9); for (let m = 0; m < 4; m++) for (let f = 0; f < 4; f++) { const s = Object.assign(start(), { memory: m, fear: f, habit: f }); s.done = ORDER.map((part, i) => ({ part, sub: i % 2 })); for (const t of [...ORDER.flatMap(id => [PARTS[id].scene, PARTS[id].lost]), ...FINALE.meet, ...FINALE.proof]) expect(G.fill(s, t)).not.toMatch(/[{}]|undefined/); }
    for (const id of ORDER) { const p = PARTS[id]; expect(p.subs).toHaveLength(2); expect(p.tell).toHaveLength(2); expect(p.hide).toHaveLength(2); } expect([MEMORIES, FEARS, HABITS].map(a => a.length)).toEqual([4, 4, 4]);
  });
  it("六種結果都走得到，而且說得出理由", () => {
    const g = k => id => PARTS[id].group === k ? "no" : "yes", type = s => G.result(s).type;
    expect(type(play(() => "yes"))).toBe("flow"); expect(type(play(() => "no"))).toBe("whole"); expect(type(play(() => "unsure"))).toBe("bundle");
    for (const k of ["body", "mind", "ties"]) for (let seed = 1; seed < 20; seed++) expect(type(play(g(k), { seed }))).toBe(k);
    for (let seed = 1; seed < 200; seed++) { const s = play((id, d) => ["yes", "unsure", "no"][(seed * 7 + d * d + d * seed) % 3], { seed }), r = G.result(s); expect(TYPES[r.type]).toBeTruthy(); expect(r.last).toBe(s.done[8].part); }
  });
  it("每晚的回話都接得上，不會空白", () => { for (let seed = 1; seed < 60; seed++) { const s = start(seed); for (let d = 0; d < 9; d++) { const o = G.offer(s); G.replace(s, o[seed % o.length], 0); G.answer(s, ["yes", "unsure", "no"][(seed + d * seed) % 3]); expect(G.echo(s)).toMatch(/^[^{}]{6,}$/); expect(G.echo(s)).not.toContain("undefined"); G.nextDay(s); } } });
  it("前後對不上會被點出來", () => { const s = start(); s.done = [{ part: "memory", ans: "yes" }, { part: "hand", ans: "no" }]; expect(G.echo(s)).toContain("一段記憶"); s.done.push({ part: "eyes", ans: "yes" }); expect(G.echo(s)).toContain("昨天你說不是了"); });
  it("問阿澄：平常有說實話的人，阿澄認得", () => { const a = play(() => "yes"), b = play(() => "yes", { told: () => false }); a.go = b.go = "ask"; expect(G.ending(a)).toBe("askTold"); expect(G.ending(b)).toBe("askHid"); b.go = "old"; expect(G.ending(b)).toBe("old"); for (const k of ["me", "old", "both", "askTold", "askHid"]) expect(FINALE.go[k].end).toHaveLength(3); });
  it("圖都畫得出來，名字不會變成程式碼", () => { const s = play(() => "yes"); s.name = "<b>&"; for (const t of [shop(s), shop(start()), ...["room", "street", "cinema", "counter"].map(w => home(s, true, w)), two(s), rain(s, "both"), rain(s, "old"), rain(s, "askHid"), ...ORDER.flatMap(id => [null, 0, 1].flatMap(v => [0, 1, 2, 3].map(k => icon(id, v, id === "name" ? "名" : k))))]) { expect(t).not.toMatch(/undefined|NaN|\[object/); expect(t).not.toContain("<b>"); } });
});
