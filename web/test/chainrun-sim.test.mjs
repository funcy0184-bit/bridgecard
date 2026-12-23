// 《CHAINRUN》核心：不開瀏覽器，直接確認關卡過得去、慣性有留住、準時放手最划算
import { describe, expect, it } from "vitest";
import { Sim, pilot } from "../public/chainrun/src/sim.js";
import { rng } from "../public/chainrun/src/base.js";
const H = 1 / 120;
function run(seed, make, max = 2000) { const s = new Sim(seed), r = rng(seed * 77), g = () => (r() + r() + r() - 1.5) / .5; for (let i = 0; i < 120 * 300 && !s.dead && s.m < max; i++) { s.step(H, pilot(s, () => make(g))); s.events.length = 0; } return s; }
const pace = make => { let m = 0, t = 0; for (let i = 1; i <= 12; i++) { const s = run(i, make); m += s.m; t += s.t; } return m / t; };
describe("CHAINRUN 核心", () => {
  it("準時放手的人，每一種關卡都跑得完 2000 公尺", () => { for (let i = 1; i <= 25; i++) expect(run(i, () => ({ release: .6, late: 0 })).m, `種子 ${i}`).toBeGreaterThanOrEqual(2000); });
  it("時機有誤差的一般人，一半以上跑得過 1000 公尺", () => { const m = Array.from({ length: 21 }, (_, i) => run(i + 1, g => ({ release: .66 + g() * .3, late: Math.abs(g()) * .08 })).m).sort((a, b) => a - b); expect(m[10]).toBeGreaterThan(1000); });
  it("什麼都不按會掉下去，不會自己過關", () => { const s = new Sim(3); for (let i = 0; i < 120 * 20 && !s.dead; i++) s.step(H, false); expect(s.dead).toBe("fall"); expect(s.m).toBeLessThan(60); });
  it("準時放手比太早放、太晚放都快", () => { const good = pace(() => ({ release: .6, late: 0 })); expect(good).toBeGreaterThan(pace(() => ({ release: .15, late: 0 })) * 1.1); expect(good).toBeGreaterThan(pace(() => ({ release: 1.25, late: 0 })) * 1.3); });
  it("在地上勾住的那一刻不會煞車", () => { const s = new Sim(5); while (!(s.on && s.on.x + s.on.w - s.x < 160)) s.step(H, false); const v = s.speed; let low = 1e9; for (let i = 0; i < 40; i++) { s.step(H, true); low = Math.min(low, s.speed); } expect(low).toBeGreaterThan(v * .9); });
  it("高速盪的時候，完美放手的時間也至少有 0.12 秒，人按得到", () => {
    const w = []; for (let i = 1; i <= 25; i++) { const s = new Sim(i); let t = 0, v = 0, n = 0; for (let k = 0; k < 120 * 200 && !s.dead && s.m < 2000; k++) { const hold = pilot(s, () => ({ release: n % 4 === 3 ? 1.32 : .6, late: 0 })), was = s.state; if (s.prime) { if (!t) v = s.tv; t += H; } else if (t) { if (was === "swing" && v > 800) w.push(t); t = 0; } s.step(H, hold); for (const e of s.events) if (e.k === "hook") n++; else if (e.k === "perfect") t = 0; s.events.length = 0; } }
    expect(w.length).toBeGreaterThan(20); expect(Math.min(...w)).toBeGreaterThan(.12);
  });
  it("同一顆種子每次關卡都一樣", () => { const a = new Sim(9), b = new Sim(9); expect(a.level.roofs.map(r => [r.x, r.w, r.top])).toEqual(b.level.roofs.map(r => [r.x, r.w, r.top])); });
  it("魂火護身：掉下去會救一次，第二次就結束", () => { const s = new Sim(3); s.shield = true; let saved = 0; for (let i = 0; i < 120 * 30 && !s.dead; i++) { s.step(H, false); saved += s.events.filter(e => e.k === "saved").length; s.events.length = 0; } expect(saved).toBe(1); expect(s.dead).toBeTruthy(); });
});
