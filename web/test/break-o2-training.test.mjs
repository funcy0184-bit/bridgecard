// 斷界之拳 手感精修 O2：訓練假人（src/training/dummy.js）單元測試——數值、按鍵、四模式的判斷
// 真遊戲裡（真的按 Tab／Y／R／T、真的打）在灰盒 scripts/break-v43-greybox.mjs（O2 段）
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = p => readFileSync(new URL(`../public/break/${p}`, import.meta.url), "utf8");
const tuning = JSON.parse(read("config/v44-master-tuning.json"));
const clone = o => JSON.parse(JSON.stringify(o));
const ctx = vm.createContext({ console: { error() {}, log() {}, warn() {} } });
for (const f of ["src/core/contracts.js", "src/core/v44-master-contract.js", "src/core/tuning.js", "src/core/config.js", "src/core/util.js", "src/training/dummy.js"]) vm.runInContext(read(f), ctx, { filename: f });
const get = n => vm.runInContext(n, ctx);
get("Tuning").use(tuning);
const TD = get("TrainingDummy"), P = tuning.trackA.training;

const fighter = (o = {}) => ({ x: 0, y: 500, vx: 0, vy: 0, launched: false, state: "idle", move: null, techLock: 0, ...o });
function game(o = {}) {
  const a = fighter({ x: 0 }), b = fighter({ x: 200 });
  b.opp = a; a.opp = b;
  const g = { playMode: "practice", mode: "fight", dbg: {}, step: 100, fighters: [a, b], shockwaves: { list: [] }, debris: { items: new Set() },
    world: { solidAt: () => false }, ...o };
  return { g, a, b, d: new TD(g) };
}

describe("數值", () => {
  it("躺 0.5 秒、HUD 停 2 秒；缺鍵就不開打", () => {
    expect(P).toMatchObject({ restSec: 0.5, hudHoldSec: 2 });
    expect(TD.validate(tuning)).toEqual([]);
    const t = clone(tuning); delete t.trackA.training.restSec; expect(TD.validate(t)).toEqual(["缺數值 trackA.training.restSec"]);
  });
});

describe("按鍵", () => {
  it("Tab 輪換四模式、Y 切反擊類型；只在練習場開打中有效", () => {
    const { d, g } = game();
    const seen = []; for (let i = 0; i < 4; i++) { seen.push(d.mode); expect(d.key("Tab")).toBe(true); }
    expect(seen).toEqual(["COMBO", "TECH", "GUARD", "COUNTER"]); expect(d.mode).toBe("COMBO");
    d.key("KeyY"); expect(d.counterCharged).toBe(true);
    g.playMode = "vs"; expect(d.key("Tab")).toBe(false); expect(d.mode).toBe("COMBO");
    g.playMode = "practice"; g.mode = "title"; expect(d.key("KeyR")).toBe(false);
    g.mode = "fight"; expect(d.key("KeyX")).toBe(false);
  });
});

describe("四模式", () => {
  it("連段沙包：倒地時間改成 restSec；擊飛中不受身", () => {
    const { d, b } = game();
    b.launched = true; b.vx = 900; d.g.world.solidAt = () => true;
    d.update(1 / 120);
    expect(b.knockdownT).toBe(P.restSec); expect(d.pressed("block")).toBe(false);
  });
  it("自動受身：快撞牆按 L；不是連段沙包就不改倒地時間", () => {
    const { d, b } = game(); d.mode = "TECH";
    b.launched = true; b.vx = 900; d.g.world.solidAt = () => true;
    d.update(1 / 120);
    expect(d.pressed("block")).toBeTruthy(); expect(b.knockdownT).toBeUndefined();
  });
  it("自動防禦：全程按住 L；被打完回到待機沒舉手 → 放開一步再按（重新舉手）", () => {
    const { d, b } = game(); d.mode = "GUARD";
    d.update(1 / 120); expect(d.held("block")).toBe(true); expect(d.pressed("block")).toBeTruthy();
    b.state = "block"; d.update(1 / 120); expect(d.held("block")).toBe(true);
    b.state = "hitstun"; d.update(1 / 120); expect(d.held("block")).toBe(true);    // 硬直中照按著
    b.state = "idle"; d.update(1 / 120); expect(d.held("block")).toBe(false);      // 硬直結束沒回防禦：放開一步
    d.update(1 / 120); expect(d.held("block")).toBe(true); expect(d.pressed("block")).toBeTruthy();   // 再按
  });
  it("威脅判斷：對手在範圍內出招／蓄力、或他的衝擊波飛過來", () => {
    const { d, a, b, g } = game();
    expect(d.threat(b, a)).toBe(false);
    a.move = { activeOn: false }; expect(d.threat(b, a)).toBe(true);
    a.move = null; a.x = -2000; g.shockwaves.list.push({ alive: true, owner: a, x: b.x - 100, y: b.y - 40 }); expect(d.threat(b, a)).toBe(true);
  });
  it("自動反擊（普通）：對手出招前搖、在範圍內 → 按 J", () => {
    const { d, a } = game(); d.mode = "COUNTER";
    a.move = { activeOn: false }; d.update(1 / 120);
    expect(d.pressed("light")).toBeTruthy();
  });
  it("自動反擊（蓄力）：對手蓄就跟著按住 K，對手放開出招就放；對手直接出快招＝短按 K", () => {
    const { d, a } = game(); d.mode = "COUNTER"; d.counterCharged = true;
    a.state = "chargeHeavy"; d.update(1 / 120); expect(d.held("heavy")).toBe(true);
    for (let i = 0; i < 60; i++) d.update(1 / 120); expect(d.held("heavy")).toBe(true);      // 對手還在蓄＝一直按著
    a.state = "attack"; a.move = { activeOn: false }; d.update(1 / 120); expect(d.held("heavy")).toBe(false);
    const q = game(); q.d.mode = "COUNTER"; q.d.counterCharged = true;
    q.a.state = "attack"; q.a.move = { activeOn: false }; q.d.update(1 / 120); expect(q.d.held("heavy")).toBe(true);
    q.a.move = { activeOn: true }; q.d.update(1 / 120); expect(q.d.held("heavy")).toBe(true);   // 短按：至少按 counterTapSec
    for (let i = 0; i < Math.ceil(P.counterTapSec * 120) + 1; i++) q.d.update(1 / 120);
    expect(q.d.held("heavy")).toBe(false);
  });
});
