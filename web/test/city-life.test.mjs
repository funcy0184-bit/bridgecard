// 《治安不太好》的城市和居民：路走得通、地點不重疊、習性真的會發生
import { describe, expect, it } from "vitest";
import * as L from "../public/city/src/layout.js";
import { JOBS, QUIRKS, bio, doing, live, populate } from "../public/city/src/life.js";

const run = (w, hour, sec, opt, watch) => { for (let t = 0; t < sec; t += .1) { live(w, .1, hour, opt); watch?.(w); } return w; };
const at = (hour, sec = 90, opt) => run(populate(3), hour, sec, opt);

describe("城市", () => {
  it("任兩點之間都沿著馬路走，而且不繞遠路", () => {
    const r = L.dice(5); for (let i = 0; i < 3000; i++) {
      const a = L.snap(r() * 132, r() * 132), b = L.snap(r() * 132, r() * 132); let [x, y] = a, d = 0;
      for (const [u, v] of L.route(...a, ...b)) { expect(u === x || v === y).toBe(true); expect((u === x && L.ROADS.includes(x)) || (v === y && L.ROADS.includes(y))).toBe(true); d += Math.abs(u - x) + Math.abs(v - y); x = u; y = v; }
      expect([x, y]).toEqual(b); expect(d).toBeLessThanOrEqual(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + 32);
    }
  });
  it("房子不會蓋在馬路上，每種地點都有", () => {
    for (const l of L.LOTS) for (const v of L.ROADS) { expect(l.x > v + 2 || l.x + l.w < v - 2).toBe(true); expect(l.y > v + 2 || l.y + l.d < v - 2).toBe(true); }
    for (const J of Object.values(JOBS)) for (const [, k] of J.day) if (!["errand", "road", "stroll", "wander", "lap"].includes(k)) expect(L.SPOTS[k]?.length, k).toBeGreaterThan(0);
    for (const s of Object.values(L.SPOTS).flat()) expect(L.onRoad(s.gx, s.gy)).toBe(true);
  });
});
describe("車流", () => {
  it("車永遠在馬路上，不會開出地圖，也不會全部塞死", () => {
    const w = populate(2), from = w.cars.map(q => [q.x, q.y]); run(w, 10, 240, {}, w => { for (const q of w.cars) { expect(L.ROADS.some(v => Math.abs(v - (q.axis ? q.x : q.y)) < 1.2)).toBe(true); expect(q.x > 1 && q.x < 131 && q.y > 1 && q.y < 131).toBe(true); } });
    let moved = 0; const b = w.cars.map(q => [q.x, q.y]); run(w, 10, 8); w.cars.forEach((q, i) => { if (Math.abs(q.x - b[i][0]) + Math.abs(q.y - b[i][1]) > 3) moved++; }); expect(moved).toBeGreaterThan(20); expect(from.length).toBe(34);
  });
});
describe("居民", () => {
  it("兩百多人，名字都不重複，每個人都有工作和怪癖", () => {
    const w = populate(1); expect(w.people.length).toBeGreaterThan(220); expect(new Set(w.people.map(p => p.name)).size).toBe(w.people.length);
    for (const p of w.people) { const b = bio(p); expect(b.habit && b.quirk).toBeTruthy(); } expect(new Set(w.people.map(p => p.quirk)).size).toBe(Object.keys(QUIRKS).length);
  });
  it("照時間過日子：早上跳舞、中午排隊、晚上在家", () => {
    const n = (w, a) => w.people.filter(p => p.act === a).length;
    const am = at(8.4), noon = run(at(11), 12.6, 90), late = run(at(17), 23.5, 200);
    expect(n(am, "dance")).toBeGreaterThan(8); expect(n(am, "fish")).toBeGreaterThan(4); expect(n(noon, "eat")).toBeGreaterThan(5); expect(n(late, "in") / late.people.length).toBeGreaterThan(.75);
  });
  it("垃圾車來了大家會出來，倒完就回家", () => {
    const w = run(at(17), 17.7, 30), seen = new Set(); run(w, 18.3, 120, {}, w => w.people.forEach(p => p.dumped && seen.add(p.id))); expect(w.truck.on).toBe(true); expect(seen.size).toBeGreaterThan(5);
  });
  it("出事時愛看熱鬧的會來，膽小的會跑，結束就散了", () => {
    const w = at(10), scenes = [{ id: "a", x: 35, y: 90 }]; run(w, 10, 60, { scenes }); const near = w.people.filter(p => p.act === "watch"); expect(near.some(p => p.quirk === "nosy")).toBe(true); expect(near.some(p => p.quirk === "timid")).toBe(false);
    run(w, 10, 5, {}); expect(w.people.some(p => p.act === "watch")).toBe(false);
  });
  it("被點名的目擊者會走到現場等，問完就回去過日子", () => {
    const w = at(10, 30), calls = new Map([[5, { id: "a", x: 97, y: 80, dx: 3, dy: 4 }], [90, { id: "a", x: 97, y: 80, dx: -3, dy: 4 }]]); run(w, 10, 70, { calls }); for (const [i, c] of calls) { const p = w.people[i]; expect([p.x, p.y]).toEqual([c.x + c.dx, c.y + c.dy]); expect(p.called).toBe("a"); }
    run(w, 10, 5, {}); expect(w.people[5].called).toBe(null); expect(w.people[5].path.length).toBeGreaterThan(0);
  });
  it("怪癖真的看得到", () => {
    const seen = new Set(), w = at(9, 1); run(w, 9, 240, {}, w => w.people.forEach(p => { if (p.bubble && p.act === "go") seen.add(`${p.quirk}:${p.bubble}`); if (p.run > 0) seen.add(`${p.quirk}:run`); }));
    for (const k of ["phone:phone", "selfie:flash", "hum:note", "sneeze:sneeze", "greet:hi", "cat:heart", "scared:run", "pigeon:run"]) expect([...seen], k).toContain(k);
  });
  it("不會有人走到地圖外或卡成 NaN，說得出自己在幹嘛", () => {
    const w = populate(9); for (let h = 7; h < 24; h += .5) run(w, h, 15, { rain: h > 14, scenes: h % 2 ? [{ id: "s" + h, x: 97, y: 50 }] : [] });
    for (const p of w.people) { expect(p.x > -3 && p.x < 136 && p.y > -3 && p.y < 136, JSON.stringify([p.name, p.x, p.y])).toBe(true); expect(doing(p)).toBeTruthy(); }
  });
});
