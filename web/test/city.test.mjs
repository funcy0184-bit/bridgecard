// 《治安不太好》：規則、劇本完整性，還有幾種打法的平衡
import { describe, expect, it } from "vitest";
import { CASES, CULPRIT, DISTRICTS, FILES, LINKS, MAIL, MEMOS, OFFICERS, SKILLS, SUSPECTS } from "../public/city/src/data.js";
import * as G from "../public/city/src/game.js";

const pick = (s, n, skill) => {
  const f = OFFICERS.filter(o => G.free(s, o.id)).sort((a, b) => (b.skill === skill) - (a.skill === skill) || s.crew[b.id].energy - s.crew[a.id].energy);
  return f.length >= n ? f.slice(0, n).map(o => o.id) : null;
};
const hasSkill = (ids, k) => ids?.some(i => G.officerOf(i).skill === k);
// 會讀檔案的玩家：有的推論就連，指控兇手
function play(turn, detective = true) {
  const s = G.create();
  while (!s.ending) {
    turn(s);
    if (s.ending) break;
    G.endDay(s);
    if (s.ending) break;
    if (detective) for (const l of LINKS) if (l.pair.every(f => s.files.includes(f)) && !s.links.includes(l.id)) G.link(s, ...l.pair);
    if (!G.nextDay(s)) G.accuse(s, detective ? CULPRIT : null);
  }
  return s;
}
const quickAll = s => { for (const c of G.openCases(s)) { const p = pick(s, 1); if (p) G.act(s, "quick", c.id, p); } };
const buryAll = s => { for (const c of G.openCases(s)) G.act(s, "bury", c.id); };
const nothing = () => {};
const thoughtful = s => { // 主線深入、其他快速結案、剩下的人補舊案
  for (const c of G.openCases(s)) if (FILES[c.file].main) { const p = pick(s, 2, c.skill); if (hasSkill(p, c.skill)) G.act(s, "deep", c.id, p); }
  for (const c of G.openCases(s)) { const p = pick(s, 1); if (p) G.act(s, "quick", c.id, p); }
};
const deepOnly = s => { for (const c of G.openCases(s)) { const p = pick(s, 2, c.skill); if (hasSkill(p, c.skill)) G.act(s, "deep", c.id, p); } };

describe("劇本", () => {
  it("每個案子的地點、專長、檔案都存在，檔案不重複", () => {
    for (const c of CASES) { expect(DISTRICTS[c.at]).toBeTruthy(); expect(SKILLS[c.skill]).toBeTruthy(); expect(FILES[c.file]).toBeTruthy(); }
    expect(new Set(CASES.map(c => c.file)).size).toBe(CASES.length);
  });
  it("每份檔案都拿得到，每天都有案子和早安訊息", () => {
    const got = [...CASES.map(c => c.file), ...Object.values(MAIL).flat()];
    expect(got.sort()).toEqual(Object.keys(FILES).sort());
    for (let d = 1; d <= G.RULES.days; d++) { expect(CASES.some(c => c.day === d)).toBe(true); expect(MEMOS[d]).toBeTruthy(); }
  });
  it("每條推論的兩份檔案真的寫了同一個線索", () => {
    const clue = { front: "晨光基金會", evict: "明日開發", thursday: "週四", car: "左後燈", slot: "P-07", seal: "右上角" };
    for (const l of LINKS) for (const f of l.pair) expect(FILES[f].text, `${l.id}/${f}`).toContain(clue[l.id]);
  });
  it("兇手在嫌疑人名單裡", () => expect(SUSPECTS.some(x => x.id === CULPRIT)).toBe(true));
});

describe("規則", () => {
  it("深入調查沒派對專長就拿不到檔案，之後能重啟", () => {
    const s = G.create();
    expect(G.act(s, "deep", "scam", ["tuo", "rock"]).file).toBe(null);
    expect(G.act(s, "reopen", "scam", ["fang"]).error, "當天不能重啟").toBeTruthy();
    G.endDay(s); G.nextDay(s);
    expect(G.act(s, "reopen", "scam", ["man"]).error).toBeTruthy();
    expect(G.act(s, "reopen", "scam", ["fang"]).file).toBe("phone");
    expect(G.coldCases(s).some(c => c.id === "scam")).toBe(false);
  });
  it("同一個人一天只能出勤一次，連續出勤會累倒，休息會恢復", () => {
    const s = G.create();
    G.act(s, "patrol", "bank", ["tuo"]);
    expect(G.act(s, "patrol", "port", ["tuo"]).error).toBeTruthy();
    G.endDay(s); G.nextDay(s); G.act(s, "patrol", "bank", ["tuo"]); G.endDay(s); G.nextDay(s);
    expect(G.free(s, "tuo")).toBe(false);
    G.endDay(s); G.nextDay(s);
    expect(G.free(s, "tuo")).toBe(true);
  });
  it("吃案兩天後爆開；先重啟就不會爆", () => {
    const boom = fix => { const s = G.create(); G.act(s, "bury", "scam"); G.endDay(s); G.nextDay(s); if (fix) G.act(s, "reopen", "scam", ["mai"]); G.endDay(s); G.nextDay(s); G.endDay(s); return s.cases.scam.state; };
    expect(boom(false)).toBe("boom"); expect(boom(true)).toBe("reopened");
  });
  it("日結報表比的是早上到晚上", () => {
    const s = G.create(); G.act(s, "quick", "claw", ["tuo"]);
    expect(G.endDay(s).before).toEqual({ score: 0, trust: 55, safe: 53 }); expect(s.score).toBe(9);
  });
  it("失敗的指令不會改到任何東西", () => {
    const s = G.create(), before = JSON.stringify(s);
    G.act(s, "quick", "scam", []); G.act(s, "deep", "scam", ["man", "man"]); G.act(s, "quick", "flow", ["man"]); G.act(s, "fly", "scam", []); G.link(s, "phone", "bill"); G.accuse(s, "wei");
    expect(JSON.stringify(s)).toBe(before);
  });
  it("連錯扣機會，連對不扣", () => {
    const s = G.create(); G.act(s, "deep", "scam", ["fang", "tuo"]); G.act(s, "deep", "fire", ["man", "gu"]); G.endDay(s);
    expect(G.link(s, "phone", "receipt").miss).toBe(true); expect(s.guesses).toBe(2);
    s.files.push("bill"); expect(G.link(s, "bill", "phone").link.id).toBe("front"); expect(s.guesses).toBe(2);
  });
  it("存檔轉一圈還是同一局", () => { const s = G.create(); G.act(s, "quick", "claw", ["tuo"]); expect(G.valid(JSON.parse(JSON.stringify(s)))).toBe(true); });
});

// 想鑽漏洞的玩家：主線全部先吃掉，隔天再重啟拿檔案
const launder = s => {
  for (const c of G.coldCases(s)) if (FILES[c.file].main) { const p = pick(s, 1, c.skill); if (hasSkill(p, c.skill)) G.act(s, "reopen", c.id, p); }
  for (const c of G.openCases(s)) { const p = FILES[c.file].main ? null : pick(s, 1); if (FILES[c.file].main) G.act(s, "bury", c.id); else if (p) G.act(s, "quick", c.id, p); }
};
describe("平衡：沒有無腦解", () => {
  const runs = { thoughtful: play(thoughtful), deepOnly: play(deepOnly), quickAll: play(quickAll, false), buryAll: play(buryAll, false), nothing: play(nothing, false), launder: play(launder) };
  it("印出來看", () => { for (const [k, s] of Object.entries(runs)) console.log(k.padEnd(11), "第", s.day, "天", s.ending, "業績", s.score, "民心", s.trust, "治安", G.avgSafe(s), "推論", s.links.length); });
  it("用心查得到真相", () => expect(runs.thoughtful.ending).toBe("truth"));
  it("只衝結案會拿獎，但拿不到真相", () => { expect(runs.quickAll.ending).toBe("award"); expect(runs.quickAll.files.some(f => f === "phone")).toBe(false); });
  it("先吃案再重啟，業績和民心都輸給認真查", () => { expect(runs.launder.score).toBeLessThan(runs.thoughtful.score); expect(runs.launder.trust).toBeLessThan(runs.thoughtful.trust - 20); });
  it("全部吃案或擺爛都沒有好下場", () => { expect(["fired", "desk", "chaos"]).toContain(runs.buryAll.ending); expect(["fired", "desk", "chaos"]).toContain(runs.nothing.ending); });
});
