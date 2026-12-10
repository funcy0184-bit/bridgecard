// 斷界之拳 V2｜選角大廳：四種模式（含 AI 對決觀戰）與遊戲端模式對應
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = p => readFileSync(new URL(`../public/break-v2/${p}`, import.meta.url), "utf8");

describe("選角大廳模式", () => {
  it("大廳有 AI 對決（watch）模式：數字鍵 4 切換、雙方 AI 標記、可選難度", () => {
    const src = read("src/selectScreen.js");
    expect(src).toContain("{ id: 'watch', zh: 'AI 對決', en: 'AI VS AI' }");
    expect(src).toContain("if (k === 'Digit4') return setMode('watch');");
    expect(src).toContain("watch: 'AI-2'");
    expect(src).toContain("SELF_LABEL = { watch: 'AI-1' }");
    // 2v2 組隊也有 AI 難度（隊友與敵隊共用）
    expect(src).toContain("const hasDiff = S.cfg.mode === 'vs_ai' || S.cfg.mode === 'watch' || S.cfg.mode === 'team_2v2';");
  });

  it("遊戲端把 watch 對應到雙 AI 觀戰（不接玩家輸入）", () => {
    const game = read("src/game.js");
    expect(game).toContain("if (m === 'watch') return 'watch';");
    expect(game).toContain("const isWatch = this.mode === 'title' || this.playMode === 'watch';");
    // 不接鍵盤：watch 與 2v2 四 AI 觀戰都算（行為另由 break-v2-team.test.mjs 啟動真遊戲驗證 input.capture）
    expect(game).toContain("const noHuman = mode === 'watch' || (mode === 'team_2v2' && this.team2v2Control === 'ai_watch');");
    expect(game).toContain("this.input.capture = !noHuman;");
  });

  it("KO 結算面板出現時收掉戰鬥橫幅與狀聲詞，不跟「1P WIN!」疊字", () => {
    const game = read("src/game.js");
    const i = game.indexOf("res.hidden = false;");
    const block = game.slice(i, i + 400);
    expect(block).toContain("this.fx.banner = null;");
    expect(block).toContain("this.fx.texts.length = 0;");
  });
});
