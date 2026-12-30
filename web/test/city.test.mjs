// 《治安不太好》：規則、劇本完整性，還有幾種打法的平衡
import { describe, expect, it } from "vitest";
import { CASES, CULPRITS, DISTRICTS, ENDINGS, FILES, LINKS, MAIL, MEMOS, OFFICERS, SKILLS, SUSPECTS } from "../public/city/src/data.js";
import { onRoad } from "../public/city/src/layout.js";
import { personOf } from "../public/city/src/witness.js";
import * as G from "../public/city/src/game.js";

// ---- 程式玩家：每十分鐘看一次地圖，跟真人一樣只能下指令 ----
const idle = s => OFFICERS.map(o => o.id).filter(id => ["hq", "patrol", "ticket"].includes(G.status(s, id)));
function send(s, j, n) {
  const missing = n - G.heading(s, j.id).length; if (missing <= 0) return;
  const { x, y } = G.SLOTS[j.slot], score = id => G.distance(s.crew[id], x, y) / G.pace(s, id) - (G.officerOf(id).skill === j.skill ? 120 : 0) - s.crew[id].energy * .6;
  const pool = idle(s).filter(id => s.crew[id].energy > 12).sort((a, b) => score(a) - score(b));
  if (pool.length >= Math.min(missing, j.need)) G.order(s, pool.slice(0, missing), j.id);
}
const main = j => FILES[G.caseOf(j.id).file].main;
const rest = s => { for (const id of idle(s)) if (s.crew[id].energy < 45 && s.crew[id].goal !== "hq") G.order(s, [id], "hq"); };
// 一半的人繞到老K前面堵，另一半在後面追
const pincer = s => {
  const [ex, ey] = G.EXITS[s.chase.exit], ids = OFFICERS.map(o => o.id).sort((a, b) => G.distance(s.crew[a], ex, ey) - G.distance(s.crew[b], ex, ey));
  G.order(s, ids.slice(0, 3), [66 + (ex - 66) * .72, 66 + (ey - 66) * .72]); G.order(s, ids.slice(3), "k");
};
const chase = s => {
  [[66, 36], [66, 36], [36, 66], [36, 66], [96, 66], [66, 96]].forEach((at, i) => G.order(s, [OFFICERS[i].id], at));
  G.launch(s); for (let n = 0; !s.ending; n++) { if (n % 4 === 0) pincer(s); G.tick(s); }
};
function play(turn, detective = true, seed = 0) {
  const s = G.create(seed);
  while (!s.ending) {
    while (!s.ending && s.time < G.RULES.minutes) { if (s.time % 10 === 0) turn(s); G.tick(s); }
    if (s.ending) break;
    G.endDay(s);
    if (s.ending) break;
    if (detective) for (const l of LINKS) if (l.pair.every(f => s.files.includes(f)) && !s.links.includes(l.id)) G.link(s, ...l.pair);
    if (!G.nextDay(s)) { G.accuse(s, detective ? s.culprit : null); if (s.phase === "chase") chase(s); }
  }
  return s;
}
const byKind = s => { const js = G.jobs(s); return [js.filter(j => j.kind === "incident"), js.filter(j => j.kind === "case")]; };
const thoughtful = s => { // 主線深入、其他速結、突發先救、累了回總部
  const [inc, cases] = byKind(s); rest(s);
  for (const j of inc) send(s, j, j.need);
  for (const j of cases.filter(main)) send(s, j, Math.max(2, j.need));
  for (const j of cases.filter(j => !main(j))) { if (j.how === "deep") G.method(s, j.id, "quick"); send(s, j, j.need); }
  for (const c of G.coldCases(s)) if (FILES[c.file].main) G.reopen(s, c.id);
};
const casual = s => { // 新手：全部深入、每件丟兩個人、不管專長也不管累
  for (const j of G.jobs(s)) { const m = Math.max(2, j.need) - G.heading(s, j.id).length, p = idle(s); if (m > 0 && p.length >= m) G.order(s, p.slice(0, m), j.id); }
};
const quickAll = s => { const [inc, cases] = byKind(s); rest(s); for (const j of inc) send(s, j, j.need); for (const j of cases) { if (j.how === "deep") G.method(s, j.id, "quick"); send(s, j, j.need); } };
const buryAll = s => { for (const c of G.openCases(s)) G.bury(s, c.id); };
const launder = s => { // 想鑽漏洞：主線先吃掉，隔天再重啟拿檔案
  const [inc, cases] = byKind(s); rest(s);
  for (const j of inc) send(s, j, j.need);
  for (const j of cases) if (main(j) && j.how !== "reopen") G.bury(s, j.id); else { if (j.how === "deep") G.method(s, j.id, "quick"); send(s, j, j.need); }
  for (const c of G.coldCases(s)) if (FILES[c.file].main) G.reopen(s, c.id);
};
const run = (s, n) => { const ev = []; while (n-- > 0) ev.push(...G.tick(s)); return ev; };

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
    for (const l of LINKS) for (const f of l.pair) for (let n = 0; n < 4; n++) expect(G.tell(G.create(n), FILES[f].text), `${l.id}/${f}`).toContain(clue[l.id]);
  });
  it("四個嫌疑人輪流當老K，P-07 都寫對人，文字沒有漏換的記號", () => {
    expect(Object.keys(CULPRITS).sort()).toEqual(SUSPECTS.map(x => x.id).sort());
    for (let n = 0; n < 4; n++) {
      const s = G.create(n), c = CULPRITS[s.culprit], text = G.tell(s, FILES.parking.text);
      expect(text).toContain(`P-07 ${c.seat}`); for (const x of Object.values(CULPRITS)) expect(text.split(x.seat)).toHaveLength(2);
      for (const x of [...Object.values(FILES), ...LINKS, ...Object.values(ENDINGS)]) expect(G.tell(s, x.title + x.text)).not.toMatch(/[{}]/);
    }
  });
});

describe("調度", () => {
  it("派出去要花時間開車，機動組先到", () => {
    const s = G.create(); G.order(s, ["man", "tuo"], "scam");
    const ev = run(s, 60).filter(e => e.type === "arrive").map(e => e.who);
    expect(ev).toEqual(["tuo", "man"]); expect(s.cases.scam.work).toBeGreaterThan(0);
  });
  it("半路可以改派，也可以叫回總部", () => {
    const s = G.create(); G.order(s, ["man"], "scam"); run(s, 10); const x = [s.crew.man.x, s.crew.man.y];
    expect(x).not.toEqual(G.HQ); G.order(s, ["man"], "hq"); run(s, 12); expect(G.status(s, "man")).toBe("hq");
  });
  it("車永遠在路上，不會穿過房子", () => {
    const s = G.create(); G.order(s, ["man", "gu", "tuo"], [10, 60]); run(s, 80); G.order(s, ["man"], [66, 120]); G.order(s, ["gu"], [120, 66]);
    for (let i = 0; i < 200; i++) { G.tick(s); for (const u of Object.values(s.crew)) expect(onRoad(u.x, u.y)).toBe(true); }
  });
  it("人不夠就壓不住場面，補到夠才會動", () => {
    const s = G.create(); G.order(s, ["man"], "fire"); run(s, 90); expect(s.cases.fire.work).toBe(0); expect(G.status(s, "man")).toBe("wait");
    G.order(s, ["tuo"], "fire"); run(s, 60); expect(s.cases.fire.work).toBeGreaterThan(0);
  });
  it("人越多辦越快", () => {
    const t = ids => { const s = G.create(); G.order(s, ids, "scam"); while (s.cases.scam.state === "open") G.tick(s); return s.time; };
    expect(t(["fang", "mai", "man", "gu"])).toBeLessThan(t(["fang", "mai"]));
  });
  it("站崗會讓兩邊的治安變好，開罰單換業績扣民心", () => {
    const s = G.create(); G.order(s, ["man"], [66, 20]); G.order(s, ["gu"], [120, 66]); run(s, 60); G.ticket(s, "gu", true); const b = { ...s.safe }, tr = s.trust; run(s, 85);
    expect(s.safe.bank).toBeGreaterThan(b.bank); expect(s.score).toBeGreaterThan(0); expect(s.trust).toBeLessThan(tr);
  });
  it("突發時間到沒人理就漏接，有人到就解決", () => {
    const go = help => { const s = G.create(), ev = []; while (s.time < 720) { if (help) for (const j of G.jobs(s)) if (j.kind === "incident" && !G.heading(s, j.id).length) G.order(s, idle(s).slice(0, j.need), j.id); ev.push(...G.tick(s)); } return ev.map(e => e.type); };
    expect(go(false).filter(t => t === "missed")).toHaveLength(2); expect(go(true).filter(t => t === "cleared")).toHaveLength(2);
  });
  it("每個時間點，每件事都有自己的停車點", () => {
    const s = G.create(); while (!s.ending && s.day < 7) { while (s.time < 720 && !s.ending) { G.tick(s); const k = G.jobs(s).map(j => j.slot); expect(new Set(k).size).toBe(k.length); } G.endDay(s); s.trust = 90; s.ending = null; G.nextDay(s); }
  });
});

describe("規則", () => {
  it("深入調查沒有專長在場就拿不到檔案，隔天能重啟", () => {
    const s = G.create(); G.order(s, ["tuo", "rock", "man"], "scam"); const e = run(s, 720).find(e => e.type === "solved");
    expect(e.file).toBe(null); expect(G.reopen(s, "scam").error, "當天不能重啟").toBeTruthy();
    G.endDay(s); G.nextDay(s); expect(G.reopen(s, "scam").ok).toBe(true); G.order(s, ["fang"], "scam"); expect(run(s, 400).find(e => e.type === "solved").file).toBe("phone");
  });
  it("沒辦完的案子隔天接著辦，進度留著", () => {
    const s = G.create(); run(s, 500); G.order(s, ["fang"], "scam"); run(s, 220); const w = s.cases.scam.work; expect(w).toBeGreaterThan(0); G.endDay(s); G.nextDay(s); expect(s.cases.scam).toMatchObject({ state: "open", work: w });
  });
  it("一直操會累倒變慢，回總部會恢復", () => {
    const s = G.create(); s.crew.man.energy = 1; G.order(s, ["man"], "scam"); const ev = run(s, 60); expect(ev.some(e => e.type === "tired")).toBe(true); expect(G.pace(s, "man")).toBe(G.RULES.speed / 2);
    G.order(s, ["man"], "hq"); run(s, 200); expect(s.crew.man.energy).toBeGreaterThan(20);
  });
  it("吃案兩天後爆開；先重啟就不會爆", () => {
    const boom = fix => { const s = G.create(); G.bury(s, "scam"); G.endDay(s); G.nextDay(s); if (fix) { G.reopen(s, "scam"); G.order(s, ["mai"], "scam"); run(s, 400); } G.endDay(s); G.nextDay(s); G.endDay(s); return s.cases.scam.state; };
    expect(boom(false)).toBe("boom"); expect(boom(true)).toBe("reopened");
  });
  it("提早收工不會躲掉突發，也不會弄丟下午的案子", () => {
    const s = G.create(); const r = G.endDay(s); expect(r.news.filter(n => n.how === "missed")).toHaveLength(2); expect(s.cases.claw.state).toBe("open");
  });
  it("失敗的指令不會改到任何東西", () => {
    const s = G.create(), before = JSON.stringify(s);
    G.order(s, [], "scam"); G.order(s, ["nobody"], "scam"); G.order(s, ["man"], "flow"); G.ticket(s, "man", true); G.method(s, "scam", "fly"); G.bury(s, "flow"); G.reopen(s, "scam"); G.link(s, "phone", "bill"); G.accuse(s, "wei");
    expect(JSON.stringify(s)).toBe(before);
  });
  it("連錯扣機會，連對不扣", () => {
    const s = G.create(); s.files.push("phone", "receipt", "bill"); G.endDay(s);
    expect(G.link(s, "phone", "receipt").miss).toBe(true); expect(s.guesses).toBe(2);
    expect(G.link(s, "bill", "phone").link.id).toBe("front"); expect(s.guesses).toBe(2);
  });
  it("存檔讀回來，接下去發生的事一模一樣", () => {
    const s = G.create(); G.order(s, ["fang", "tuo"], "scam"); run(s, 33); const k = JSON.parse(JSON.stringify(s)); expect(G.valid(k)).toBe(true); run(s, 300); run(k, 300); expect(k).toEqual(s);
  });
});

describe("進修", () => {
  it("每人一次，用掉名額；第二專長真的能找到檔案", () => {
    const s = G.create(); expect(G.train(s, "tuo", "talk").error).toBeTruthy(); G.endDay(s); G.nextDay(s); G.endDay(s); expect(s.trains).toBe(1);
    expect(G.train(s, "tuo", "force").error).toBeTruthy(); expect(G.train(s, "tuo", "talk").ok).toBe(true); expect(G.train(s, "man", "iron").error).toBeTruthy();
    G.nextDay(s); G.order(s, ["tuo", "rock"], "threat") ; run(s, 60); G.order(s, ["tuo", "rock"], "threat"); expect(run(s, 660).find(e => e.type === "solved" && e.id === "threat")?.file).toBe("letter");
  });
  it("車技開更快，體力撐更久", () => {
    const s = G.create(), a = G.pace(s, "man"); s.crew.man.perk = "drive"; s.crew.gu.perk = "iron"; expect(G.pace(s, "man")).toBeGreaterThan(a);
    G.order(s, ["gu", "fang"], "scam"); run(s, 200); expect(s.crew.gu.energy).toBeGreaterThan(s.crew.fang.energy);
  });
});

describe("目擊者", () => {
  const all = [0, 1, 2, 3, 4, 5].flatMap(n => CASES.map(c => [n, c.id]));
  it("每件案子兩個人，一真一假，破綻一定在作息，真的一定對得上", () => {
    let first = 0; for (const [n, id] of all) {
      const list = G.witnesses(G.create(n), id); expect(list).toHaveLength(2); expect(list.filter(w => w.honest)).toHaveLength(1); if (list[0].honest) first++;
      const [a, b] = list.map(w => personOf(w.who)); expect(a.job).not.toBe(b.job); expect(G.witnesses(G.create(n), id)).toEqual(list);
      for (const w of list) { expect(w.text).toMatch(/^昨天(早上|中午|下午|晚上)\d+點，我.+，看到.+。$/); expect(w.text + w.why).not.toMatch(/undefined|NaN/); expect(w.why.includes("對得上")).toBe(w.honest); }
    }
    expect(first / all.length).toBeGreaterThan(.3); expect(first / all.length).toBeLessThan(.7);
  });
  it("要有人在現場、只能信一個；信對加進度，信錯倒扣", () => {
    const at = (who) => { const s = G.create(); const w = G.witnesses(s, "scam").find(x => x.honest === who).who; expect(G.trust(s, "scam", w).error).toBeTruthy(); G.order(s, ["tuo", "rock"], "scam"); run(s, 130); const was = s.cases.scam.work, r = G.trust(s, "scam", w); expect(r.honest).toBe(who); expect(G.trust(s, "scam", w).error).toBeTruthy(); return [s, s.cases.scam.work - was]; };
    const [s, up] = at(true), [, down] = at(false); expect(up).toBeGreaterThan(100); expect(down).toBeLessThan(0);
    expect(s.cases.scam.state).toBe("open"); expect(run(s, 580).find(e => e.type === "solved")?.file).toBe(CASES.find(c => c.id === "scam").file); // 沒有專長也拿得到檔案
  });
  it("會抓唬爛的人過得比較好，亂信的比較差，但都不會壞掉", () => {
    const with_ = pick => s => { thoughtful(s); for (const c of G.openCases(s)) if (G.canAsk(s, c.id) && G.present(s, c.id).length) G.trust(s, c.id, G.witnesses(s, c.id).find(w => w.honest === pick).who); };
    const good = play(with_(true)), bad = play(with_(false)); console.log("目擊者 信對", good.ending, "業績", good.score, "民心", good.trust, "／信錯", bad.ending, "業績", bad.score, "民心", bad.trust); expect(good.ending).toBe("truth"); expect(good.score).toBeGreaterThanOrEqual(bad.score); expect(["truth", "weak"]).toContain(bad.ending);
  });
});

describe("最終圍捕", () => {
  const ready = spots => { const s = G.create(); s.day = 7; s.phase = "night"; s.links = ["front", "evict", "car", "slot"]; expect(G.accuse(s, "wei")).toBe("chase"); OFFICERS.forEach((o, i) => G.order(s, [o.id], spots[i])); return s; };
  const go = (s, turn = () => {}) => { G.launch(s); let n = 0; while (!s.ending && n++ < 999) { turn(s, n); G.tick(s); } return s; };
  const N = [66, 36], W = [36, 66], E = [96, 66], S = [66, 96], all = OFFICERS.map(o => o.id);
  it("六個人都就定位才能發動，路口附近不能埋伏", () => {
    const s = ready([N, N, W, W, E, S]); expect(G.order(s, ["man"], [66, 60]).ok).toBe(true); expect(s.crew.man.y).toBeLessThanOrEqual(36);
    const t = G.create(); t.day = 7; t.phase = "night"; t.links = ["front", "evict", "car", "slot"]; G.accuse(t, "wei"); G.order(t, ["man"], N); expect(G.launch(t).error).toBeTruthy();
  });
  it("擺好不管他會跑掉，全部擠一條路也抓不到", () => {
    expect(go(ready([N, N, W, W, E, S])).ending).toBe("escape");
    expect(go(ready([N, N, N, N, N, N]), s => G.order(s, all, "k")).ending).toBe("escape");
  });
  it("無腦全部追在後面會被鑽掉，跑了可以重新圍捕", () => {
    const s = go(ready([N, N, W, W, E, S]), s => G.order(s, all, "k")); expect(s.ending).toBe("escape");
    expect(G.retry(s)).toBe(true); expect(s.phase).toBe("chase"); expect(s.ending).toBe(null); expect(G.retry(s)).toBe(false);
  });
  it("一半追、一半去前面堵，抓得到", () => {
    for (const spots of [[N, W, E, S, N, W], [N, N, N, W, E, S]]) expect(go(ready(spots), (s, n) => n % 4 === 1 && pincer(s)).ending).toBe("truth");
    const s = go(ready([N, N, W, W, E, S]), (s, n) => n % 4 === 1 && pincer(s)); expect(s.ending).toBe("truth"); console.log("圍捕花了", s.chase.time, "分鐘，撞了", s.chase.hits, "次");
  });
  it("不管怎麼擺都會有結果，不會無限繞圈", () => {
    const P = [N, W, E, S, [66, 10], [10, 66], [120, 66], [66, 120]], n = { truth: 0, escape: 0 };
    for (let i = 0; i < 400; i++) { const s = go(ready(all.map((_, k) => P[(i * 7 + k * k * 3 + (i >> k)) % 8])), i % 2 ? s => G.order(s, all, "k") : undefined); expect(s.ending).toBeTruthy(); n[s.ending]++; }
    console.log("隨便擺 400 次", n);
  });
});

describe("平衡：沒有無腦解", () => {
  const runs = { thoughtful: play(thoughtful), casual: play(casual), quickAll: play(quickAll, false), launder: play(launder), buryAll: play(buryAll, false), nothing: play(() => {}, false) };
  it("印出來看", () => { for (const [k, s] of Object.entries(runs)) console.log(k.padEnd(11), "第", s.day, "天", s.ending, "業績", s.score, "民心", s.trust, "治安", G.avgSafe(s), "推論", s.links.length, "漏接", s.log.filter(l => l.how === "missed").length, "放爛", s.log.filter(l => l.how === "expire").length); });
  it("用心查得到真相", () => expect(runs.thoughtful.ending).toBe("truth"));
  it("換一輪、換老K，用心查一樣贏得了，擺爛一樣下台", () => { for (let n = 1; n < 9; n++) { const s = play(thoughtful, true, n); console.log("第", n + 1, "輪", s.culprit, s.ending, "業績", s.score, "民心", s.trust); expect(s.ending).toBe("truth"); expect(play(() => {}, false, n).ending).toBe("fired"); } });
  it("新手亂派也撐得到第七天", () => expect(runs.casual.day).toBe(7));
  it("只衝結案會拿獎，但一份主線證物都沒有", () => { expect(runs.quickAll.ending).toBe("award"); expect(runs.quickAll.files).not.toContain("phone"); });
  it("先吃案再重啟，業績和民心都輸給認真查", () => { expect(runs.launder.score).toBeLessThan(runs.thoughtful.score); expect(runs.launder.trust).toBeLessThan(runs.thoughtful.trust); });
  it("全部吃案或擺爛都沒有好下場", () => { for (const k of ["buryAll", "nothing"]) expect(["fired", "desk", "chaos"]).toContain(runs[k].ending); });
});
