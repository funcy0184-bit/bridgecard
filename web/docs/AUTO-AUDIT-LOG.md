# Bridgecard 網站自動巡檢與優化紀錄

> 本檔案供 **Antigravity 每三天排程優化 Agent** 與 **GitHub Actions 自動巡檢** 共用。
> - Antigravity 排程每次執行前，會先檢查「最新一筆紀錄時間」：若距離上次成功巡檢未滿 70 小時，自動跳過。
> - 每次完成巡檢與優化（建立 PR 到 `feature/web-online-v1`）後，請把新紀錄插在「巡檢紀錄」最上方。

## 排程監控目標
- 線上主站：`https://bridgecard.funcy0184.workers.dev/`
- 監控清單：自動讀取 `web/public/hub/games.js` 內所有已開門的遊戲（目前含首頁大廳＋11 款遊戲）。
- 檢查腳本：`cd web && node scripts/site-audit.mjs --live`、`npm run typecheck`、`npm test`。

---

## 巡檢紀錄

### 2026-12-31（正式巡檢優化｜UTC 01:11 / GMT+8 09:11）
- **類型**：正式巡檢優化
- **狀態**：✅ 已完成 2 項手機版遮擋與排版修復（已建 PR，待合併）
- **檢查結果**：
  - `node scripts/site-audit.mjs`（本地靜態＋《格外》資料）：**0 錯誤、1 警告**（11 個頁面、122 條資源參照；警告為既有 `/bridge/` 參照 Worker 動態路由 `/app.js`）；`gewai.mjs --check` 通過（32 種格靈、40 種材質、5 個維度、4 隻守關）。
  - 線上站 `--live`、`npm ci`、`npm run typecheck`、`npm test`：本環境網路隔離（無法解析 `bridgecard.funcy0184.workers.dev` 與 `registry.npmjs.org`），**未於本地執行成功**；另以 `gh run list` 核對最近正式分支 `feature/web-online-v1`（`0a9d5c5`）之 GitHub Actions「規則測試」為 **success**、目前無未關閉 Issue。
  - 原生 Node 測試：`node test/rift-sim.mjs`、`node test/fist-engine.mjs`、`node test/fist-tutorial.mjs`、`node test/fist-v2.mjs` 全數通過（未跑 `fist-sim.mjs`，遵守 `CLAUDE.md`）。
  - 無頭 Chrome 實機檢視（本機靜態伺服器 `127.0.0.1:8787` 覆蓋大廳與 10 個靜態入口，多尺寸截圖）：零本地 404、零 JS/Console 錯誤（僅外部 Google Fonts 因隔離無法連線）。
- **本次修改（2 項）**：
  1. **《格外》`/gewai/` 手機橫放遮擋與標題說明跑版**（`web/public/gewai/style.css`、`web/docs/gewai/STATUS.md`）：
     - 橫放手機（`max-height: 480px`、`min-width: 560px`）將 `#camp .tip` 移至左右虛擬按鍵之間的底部水域中央，解決原本蓋住主角與營火的問題（已於 `844×390` 與 `568×320` 驗證零重疊）。
     - 調整 `#camp .big` 位置與字級，避免貼近上方目標進度條。
     - `#campmenu .how li` 改用 flex 對齊並調整橫放欄距與標籤最小寬度，解決「站在蓋東西的地方按\n住」折行跑到左欄標籤底下的問題。
  2. **《斷界之拳 V2》`/break-v2/` 手機直拿選角畫面遮擋與折行**（`web/public/break-v2/ui/juice.css`）：
     - 手機直拿（`<= 860px` portrait）的底部 sticky `VS / FIGHT!` 列改為實心深底（`#0d1315`）＋上邊框陰影，消除半透明底疊字殘影；加上 `scroll-padding-bottom` 方便捲動瀏覽。
     - 收緊 `<= 600px` 邊距與卡片內距並同步修正 `.odss-keys` 負邊界（`panelOvX` 歸零）；`390×844` 下「全鍵蓄力系／地葬操岩系」不再斷成孤字 `系`（`<= 375px` 保留換行避免裁切）。
- **下次建議優先項目**：
  1. **大廳 `/` 橫放手機（`844×390`）背景門片溢位**：`#stage` 在橫放兩欄排版缺少 `overflow: hidden`，右側相鄰傳送門會透出在「跳進去」按鈕與 `#panel` 後方；另 `web/public/index.html` 的 `<noscript>` 尚未補上 `chainfall`、`chainrun`、`gewai`、`shuo`。
  2. **《斷界之拳》初代 `/break/` 手機直拿標題對比**：標題「斷界之拳」黑字壓在深色夜空背景上辨識度偏低，僅剩紅色位移陰影較清楚。
  3. **《CHAINFALL》`/chainfall/` 手機介面**：右上 `‹ 大廳` 與上方血條間距略緊，且底部操作說明目前只列鍵盤／滑鼠操作。
  4. **《格外》`/gewai/` 營火費用視覺**：營火升級的 8 顆空心方格點（7+1 排列）在無光時外觀類似缺字框 `□□□□□□□ / □`，可考慮改成圓點或加上小圖示提示。
  5. **《格外》守營地大廳返回鍵與 `#boot` 等待時間**：確認實機上 `hub-check.mjs` 從大廳點進 `/gewai/` 再返回是否穩定（目前首次進頁等字型載入約 2.2s）。

### 2026-12-30（初始化建立｜GMT+8 16:15）
- **類型**：自動化基礎設施建置（非例行優化）
- **狀態**：✅ 初始化完成
- **內容**：
  - 建立 `web/scripts/site-audit.mjs`（靜態檔案完整性檢查＋線上站全入口 HTTP 健檢＋`gewai.mjs --check`）。
  - 建立 `.github/workflows/site-audit.yml`（台灣時間每 3 天早上 9:00 自動執行全站巡檢＋`typecheck`＋`vitest`，有錯自動開 GitHub Issue 通知）。
  - 準備就緒，等待 Antigravity 排程第一次正式巡檢優化。
- **下次建議優先項目**：
  1. 實機檢視首頁大廳與近期更新的遊戲（`gewai`、`city`、`still`、`break-v2`）在手機與桌機的版面與 Console 錯誤。
  2. 挑選 1～2 個最有感的手感、引導或文案小優化並建立 PR。
