# 專案協作規則（Claude 每次都要遵守）

## 《拳刃交鋒》（web/public/fist/）
- **每完成一個階段的開發或改動，順手更新 `web/docs/fist/STATUS.md`：**
  1. 跑 `node web/scripts/fist-status.mjs`（自動更新版本、美術掛載表、數值快照）
  2. 手動更新「✅ 功能進度表」與「📝 待我實測清單與已知小問題」
  3. 跟程式改動一起 commit
- 規格與分工見 `web/docs/fist/README.md`（GPT 美術／Gemini 企劃／Claude 程式）。
- v2.0 新規則一律先做成 `CONFIG.V2_EXPERIMENTS` 開關，只在訓練場開啟；開關全關時正式模式（AI／同機／線上／教學）行為必須跟原本一致。
- 不要跑 AI 模擬對戰（`test/fist-sim.mjs`），手感由製作人實測。
- 開發分支 `feature/fist-duel-proto`；正式站 `feature/web-online-v1`，合併／部署前要製作人同意，先備份 `backup/web-online-v1-<sha>`、只快轉、不強推。
- 美術 PNG 有任何更新：把 `config.js` 的 `ASSET_VERSION` 改成新值（預載網址帶 `?v=`，避免瀏覽器吃舊圖），並跑 `node web/scripts/fist-art-check.mjs`
- 缺美術圖時不要寫死導致 404：選配圖靠 `CONFIG.ART_PACKS` 開關，缺圖走程式繪製。
- 測試原則：不刪既有測試、不放寬斷言、沒跑的不能說通過、真機驗收不能用模擬取代。

## 《格外》（web/public/gewai/）
- **主要遊戲是「守營地」**（`src/vigil.js`＋`src/camp.js`），以前的沙盒在 `?free=1`。改守營地要跑 `npx vitest run test/gewai-camp.test.mjs`。只准四個動作、一種錢，不要再疊系統。
- **V0.2 續作必讀**：接手開發前先讀 `web/docs/gewai/QA-AND-VISION-V02.md`（14 項實測 Bug／輕量版《缺氧》中心向外探索／簡化 5 元素／動態天氣／文案與氛圍回饋）、`web/docs/gewai/HANDOFF-V02.md`（總藍圖／廢除倒頭界／縮放／養成）、`web/docs/gewai/CREATURES-ROSTER.md`（21 種生物檔案＋Boss）與 `web/docs/gewai/PLAYER-SOP.md`（開局 SOP 與製作人修改器規格）。
- 要加生物、物品、反應、維度，先讀 `web/public/gewai/AGENTS.md`；世界規則在 `web/public/gewai/docs/RULES.md`。加內容只改 `data/`，不用動引擎。
- 改完一定要跑 `cd web && node scripts/gewai.mjs`（檢查＋更新目錄）和 `npx vitest run test/gewai-rules.test.mjs`，並更新 `web/docs/gewai/STATUS.md`。
