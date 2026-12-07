// 斷界之拳：主遊戲接 Track B 角色作畫（src/render/track-b-slots.js）——座標換算、每個動作都畫得出來、插槽註冊
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { adaptState, install } from "../public/break/src/render/track-b-slots.js";
import { CHARACTER_ANIM_STATES } from "../public/break/src/vfx/new-character-renderer.js";

const tune = JSON.parse(readFileSync(new URL("../public/break/config/v44-master-tuning.json", import.meta.url), "utf8"));
const ANIM = readFileSync(new URL("../public/break/src/core/v44-master-contract.js", import.meta.url), "utf8");
// 記錄用的假 canvas：所有方法都收下，屬性隨便設
const fakeCtx = () => { const calls = []; return new Proxy({ calls }, { get: (t, k) => k in t ? t[k] : (...a) => { calls.push(k); return { addColorStop() {} }; }, set: (t, k, v) => { t[k] = v; return true; } }); };
const fighter = { x: 3000, y: 1500, w: 40, h: 88, ch: { color: "#f80" } };
const state = anim => ({ id: 0, x: 3000, y: 1500, vx: 300, vy: -200, facing: 1, aimAngle: 0, animState: anim, stateTime: 0.2, stateNormalized: 0.5,
  chargeLevel: 0.6, damageLevel: 0.3, isHitstop: false, hitstopTier: "NONE", hitstopJitter: 0, squashX: 1, squashY: 1, battleMomentum: 0, clashRound: 0, clashAdvantage: 0, clashTell: null });

describe("座標換算", () => {
  it("Track A 的腳底中心 → Track B 的 AABB 左上角＋寬高；顏色帶角色色；凍結", () => {
    const s = adaptState(state("IDLE"), fighter);
    expect(s).toMatchObject({ x: 2980, y: 1412, w: 40, h: 88, color: "#f80", animState: "IDLE" });
    expect(Object.isFrozen(s)).toBe(true);
  });
});
describe("作畫", () => {
  it("合約的動作清單跟 Track B 作畫的 31 個動作一模一樣", () => {
    for (const a of CHARACTER_ANIM_STATES) expect(ANIM.includes(`'${a}'`)).toBe(true);
    expect(CHARACTER_ANIM_STATES.length).toBe(31);
  });
  it("插槽：每個動作都畫得出來（回傳 true、真的有畫）；沒有角色就交回骨架", () => {
    let reg = null; const fn = install(tune, { registerCharacterRenderer: f => { reg = f; } });
    expect(reg).toBe(fn);
    for (const a of CHARACTER_ANIM_STATES) {
      const ctx = fakeCtx();
      expect(fn(ctx, state(a), { fighter, time: 1.5 })).toBe(true);
      expect(ctx.calls.length).toBeGreaterThan(5);
    }
    expect(fn(fakeCtx(), state("IDLE"), { fighter: null, time: 0 })).toBe(false);
  });
  it("調校檔沒有 renderer 區段：不接（照舊骨架）", () => {
    expect(install({}, { registerCharacterRenderer() { throw new Error("不該註冊"); } })).toBe(null);
  });
});
