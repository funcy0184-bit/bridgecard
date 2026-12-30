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
