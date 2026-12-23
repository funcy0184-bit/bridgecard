// 《CHAINRUN》核心：不開瀏覽器，直接確認關卡過得去、慣性有留住、準時放手最划算
import { describe, expect, it } from "vitest";
import { Sim, drive, pilot } from "../public/chainrun/src/sim.js";
import { rng } from "../public/chainrun/src/base.js";
const H = 1 / 120;
function run(seed, make, max = 2000) { const s = new Sim(seed), r = rng(seed * 77), g = () => (r() + r() + r() - 1.5) / .5; for (let i = 0; i < 120 * 300 && !s.dead && s.m < max; i++) { drive(s, H, () => make(g)); s.events.length = 0; } return s; }
const pace = make => { let m = 0, t = 0; for (let i = 1; i <= 12; i++) { const s = run(i, make); m += s.m; t += s.t; } return m / t; };
describe("CHAINRUN 自由射鎖鏈", () => {
  const wait = (s, n) => { for (let i = 0; i < n; i++) s.step(H, false); };
  it("點哪裡就射哪裡：勾到的點就在那條線上", () => { for (const deg of [-85, -70, -55, -40, -30, -110, -130]) { const s = new Sim(11); wait(s, 60); const a = deg * Math.PI / 180; s.step(H, false); const x = s.x, y = s.y - 20; s.step(H, true, x + Math.cos(a) * 200, y + Math.sin(a) * 200); for (let i = 0; i < 40 && s.state !== "swing"; i++) s.step(H, true); expect(s.state, `${deg} 度`).toBe("swing"); expect(Math.abs((s.hx - x) * Math.sin(a) - (s.hy - y) * Math.cos(a)), `${deg} 度偏離`).toBeLessThan(12); } });
  it("一路上，往上方任何角度射都勾得到東西", () => { let n = 0, hit = 0; for (let seed = 1; seed <= 6; seed++) { const s = new Sim(seed); for (let k = 0; k < 120 * 40 && !s.dead && s.m < 700; k++) { drive(s, H, () => ({ release: .6, late: 0 })); s.events.length = 0; if (k % 40) continue; for (let d = 25; d <= 85; d += 10) { const a = -d * Math.PI / 180; n++; if (s.look(s.x + Math.cos(a) * 300, s.y - 20 + Math.sin(a) * 300).k !== "none") hit++; } } } expect(n).toBeGreaterThan(1000); expect(hit / n).toBeGreaterThan(.96); });
  it("點地板是跳一下，不會把自己黏住", () => { const s = new Sim(2); wait(s, 60); s.step(H, true, s.x + 200, s.y + 120); expect(s.ground).toBe(false); expect(s.vy).toBeLessThan(-400); expect(s.state).toBe(""); });
  it("射敵人會把他扯過來，射炸藥桶會爆", () => { const s = new Sim(2); wait(s, 30); const foe = { x: s.x + 420, top: 600, heavy: false }, b = { x: s.x + 600, top: 600 }; s.level.foes.push(foe); s.level.barrels.push(b); s.step(H, true, foe.x, 554); wait2(s, 20); expect(foe.hit).toBe(true); expect(s.events.some(e => e.k === "kick" && e.yank)).toBe(true); for (let i = 0; i < 30; i++) s.step(H, false); s.step(H, true, b.x, 575); wait2(s, 20); expect(b.hit).toBe(true); expect(s.events.some(e => e.k === "boom")).toBe(true); });
  it("快掉下去時射前面的牆，會把自己拉上屋頂", () => { let ok = 0; for (let seed = 1; seed <= 8; seed++) { const s = new Sim(seed), r = s.level.roofs[1]; s.x = s.px = r.x - 220; s.y = s.py = r.top + 60; s.vx = 420; s.vy = 200; s.ground = false; for (let i = 0; i < 240 && !s.dead && !(s.ground && s.on === r); i++) s.step(H, s.state !== "back" && i < 90, r.x, r.top + 50); if (s.on === r) ok++; } expect(ok).toBe(8); });
  function wait2(s, n) { for (let i = 0; i < n; i++) s.step(H, true); }
});
describe("CHAINRUN 核心", () => {
  it("準時放手的人，每一種關卡都跑得完 2000 公尺", () => { for (let i = 1; i <= 25; i++) expect(run(i, () => ({ release: .6, late: 0 })).m, `種子 ${i}`).toBeGreaterThanOrEqual(2000); });
  it("時機有誤差的一般人，一半以上跑得過 1000 公尺", () => { const m = Array.from({ length: 21 }, (_, i) => run(i + 1, g => ({ release: .66 + g() * .3, late: Math.abs(g()) * .08 })).m).sort((a, b) => a - b); expect(m[10]).toBeGreaterThan(1000); });
  it("什麼都不按會掉下去，不會自己過關", () => { const s = new Sim(3); for (let i = 0; i < 120 * 20 && !s.dead; i++) s.step(H, false); expect(s.dead).toBe("fall"); expect(s.m).toBeLessThan(60); });
  it("準時放手比太早放、太晚放都快", () => { const good = pace(() => ({ release: .6, late: 0 })); expect(good).toBeGreaterThan(pace(() => ({ release: .15, late: 0 })) * 1.1); expect(good).toBeGreaterThan(pace(() => ({ release: 1.25, late: 0 })) * 1.3); });
  it("在地上勾住的那一刻不會煞車", () => { const s = new Sim(5); while (!(s.on && s.on.x + s.on.w - s.x < 160)) s.step(H, false); const v = s.speed; let low = 1e9; for (let i = 0; i < 40; i++) { s.step(H, true); low = Math.min(low, s.speed); } expect(low).toBeGreaterThan(v * .9); });
  it("高速盪的時候，完美放手的時間也至少有 0.12 秒，人按得到", () => {
    const w = []; for (let i = 1; i <= 25; i++) { const s = new Sim(i); let t = 0, v = 0, n = 0; for (let k = 0; k < 120 * 200 && !s.dead && s.m < 2000; k++) { const plan = () => ({ release: n % 4 === 3 ? 1.32 : .6, late: 0 }), hold = pilot(s, plan), was = s.state; if (s.prime) { if (!t) v = s.tv; t += H; } else if (t) { if (was === "swing" && v > 800) w.push(t); t = 0; } s.step(H, hold, s.bot?.x, s.bot?.y); for (const e of s.events) if (e.k === "hook") n++; else if (e.k === "perfect") t = 0; s.events.length = 0; } }
    expect(w.length).toBeGreaterThan(20); expect(Math.min(...w)).toBeGreaterThan(.12);
  });
  it("完美放手一定比跑步快三成以上", () => { for (let i = 1; i <= 10; i++) { const s = new Sim(i); let n = 0; while (n < 8 && !s.dead) { drive(s, H, () => ({ release: .6, late: 0 })); for (const e of s.events) if (e.k === "perfect") { n++; expect(s.speed).toBeGreaterThan(s.runV * 1.3); } s.events.length = 0; } expect(n).toBe(8); } });
  it("同一顆種子每次關卡都一樣", () => { const a = new Sim(9), b = new Sim(9); expect(a.level.roofs).toEqual(b.level.roofs); expect(a.level.beams).toEqual(b.level.beams); });
  it("魂火護身：掉下去會救一次，第二次就結束", () => { const s = new Sim(3); s.shield = true; let saved = 0; for (let i = 0; i < 120 * 30 && !s.dead; i++) { s.step(H, false); saved += s.events.filter(e => e.k === "saved").length; s.events.length = 0; } expect(saved).toBe(1); expect(s.dead).toBeTruthy(); });
});
