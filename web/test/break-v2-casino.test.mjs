// 斷界之拳 V2｜地下賭場：模組接得起來，且賭場自己的 15 項規則測試全過
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = new URL("../public/break-v2/casino/", import.meta.url);

describe("地下賭場", () => {
  it("橋接器載得起來（少匯出一個名字，整個模式就會打不開）", async () => {
    const m = await import("../public/break-v2/casino/casinoBridge.js");
    expect(typeof m.OverdriveCasinoBridge.launch).toBe("function");
    expect(globalThis.OverdriveCasinoBridge).toBe(m.OverdriveCasinoBridge);
  });

  it("每個檔案具名匯入的東西，來源檔都真的有匯出", async () => {
    for (const f of readdirSync(dir).filter(n => n.endsWith(".js") && !n.includes(".test."))) {
      for (const [, names, from] of readFileSync(new URL(f, dir), "utf8").matchAll(/import\s*\{([^}]+)\}\s*from\s*'(\.\/[^']+)'/g)) {
        const src = await import(new URL(from, dir).href);
        for (const n of names.split(",").map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) expect(Object.keys(src), `${f} ← ${from}`).toContain(n);
      }
    }
  });

  it("戰鬥中按著按鈕時不重建按鈕列，放開後恢復更新", async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const ui = Object.create(CasinoOverlayUI.prototype);
    ui.liveEl = { innerHTML: "舊按鈕" };
    const snap = { roundIndex: 1, roundsPerRun: 5, chips: 900, interventions: [] };
    ui._liveHeldAt = Date.now(); ui.renderLiveHUD(snap);
    expect(ui.liveEl.innerHTML).toBe("舊按鈕");
    ui._liveHeldAt = 0; ui.renderLiveHUD(snap);
    expect(ui.liveEl.innerHTML).toContain("掀桌接管");
  });

  it("抽卡畫面會寫出每張卡的效果說明", async () => {
    const { CasinoOverlayUI } = await import("../public/break-v2/casino/casinoOverlayUI.js");
    const { generateDraftChoices } = await import("../public/break-v2/casino/roguelikeDraft.js");
    const tuning = JSON.parse(readFileSync(new URL("tuning.json", dir), "utf8"));
    const ui = Object.create(CasinoOverlayUI.prototype); ui.screenEl = { innerHTML: "" };
    const p1Build = { archetype: "OVERCHARGE", level: 1, cards: [] };
    const draftChoices = generateDraftChoices(p1Build, 1, tuning, () => 0.4);
    ui._renderDraft({ draftChoices, p1Build, roundIndex: 1, chips: 1000 });
    expect(draftChoices).toHaveLength(3);
    for (const c of draftChoices) { const t = c.nextLevelSummary || c.desc; expect(t).toBeTruthy(); expect(ui.screenEl.innerHTML).toContain(t); }
    expect(ui.screenEl.innerHTML).toContain("Lv.1 → Lv.2");
  });

  it("離開賭場時，等級弱化與詞條不會跟著角色進其他模式", async () => {
    const { OverdriveCasinoBridge } = await import("../public/break-v2/casino/casinoBridge.js");
    const b = Object.create(Object.getPrototypeOf(OverdriveCasinoBridge.getInstance()));
    const fighterPool = [0, 1, 2, 3].map(() => ({ activeModifiers: [{ path: "combat.hp", op: "mul", value: 0.8 }], resolvedConfig: {}, aiCapabilities: {} }));
    let atTitle = null;
    const g = { fighterPool, setBattleTimeScale() {}, toTitle() { atTitle = fighterPool.map(f => [f.activeModifiers.length, f.resolvedConfig, f.aiCapabilities]); } };
    b._game = () => g; b.gasClouds = [];
    b.exitToLobby();
    expect(atTitle).toEqual(Array(4).fill([0, null, null]));
  });

  it("賭場規則測試（獨立腳本）全部通過", () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL("casino_roguelike.test.js", dir))], { encoding: "utf8" });
    const [, passed, failed] = out.match(/SUMMARY: (\d+) passed, (\d+) failed/);
    expect(+failed).toBe(0); expect(+passed).toBeGreaterThanOrEqual(15);
  });
});
