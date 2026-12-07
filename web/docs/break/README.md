# 斷界之拳 BREAK THE LAW · V4.3 Impact & Living Destruction

2D 側視角格鬥與城市物理破壞。遊戲入口為 `/break/`，直接使用瀏覽器 Canvas 及 Web Audio。此版本以 `305b275` 的既有城市地圖、角色繪製和破壞系統為基礎。赤烈與玄夜共用招式和能力數值。

## 啟動

從儲存庫根目錄啟動靜態伺服器。

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory web/public
```

在瀏覽器開啟本機 4173 埠的 `/break/`。開打為單人對 AI，練習場預設為木樁，觀戰為 AI 對 AI。

比賽規則（V4.4）：畫面上沒有血條、集氣條。對戰／觀戰是「臨界擊潰」——受創累積到底會進臨界（名字旁亮「臨界」），臨界中吃到蓄滿的重擊、灌籃或拼拳決勝才會被擊倒，3 秒後雙方歸位直接下一局，名字下方記勝場。練習場是「無限沙盒」，怎麼打都不會倒。Debug 面板可以即時切換。

## 操作

| 輸入 | 動作 |
| --- | --- |
| A／D、Space | 移動、跳躍與二段跳 |
| W／S | 上下攻擊方向。空中按 S 可快速下墜 |
| J／滑鼠左鍵 | 快攻。按住持續出拳，途中可換方向變招 |
| K／滑鼠右鍵 | 長按蓄力，放開出招。蓄力中按 L 可直接轉入防禦 |
| L | 當下格擋，按住維持。方向＋L 閃避，近身下＋L 微閃避。被擊飛時按 L 可準備受身 |
| Shift | 高速移動。打飛對手後按 Shift 或再按攻會主動跟上，到近身可續打，反方向可取消 |
| E | 貼身抓人優先，其次拾取殘骸。持有時定向投擲；抓人後 Shift 拖行、K 補拳 |
| Q／S+Q／W+Q | 前方厚牆／腳下高台／前上方平台 |
| 臨界 | 對戰中打到臨界後，只有蓄滿的 K（蓄力等級 ≥ 0.8）、攜帶中 S＋E 灌籃、拼拳決勝能擊倒 |
| 拼拳中 K／J／L | 剛拳／破勢／化勁（K 贏 J、J 贏 L、L 贏 K），最多 3 回合，先拉開 2 回合或贏第 3 回合＝決勝終結；回合開始 0.2 秒內可以改一次 |
| Esc／反引號 | 暫停、設定與改鍵／Debug 面板 |

手機橫向使用左側搖桿和「攻、防、跳、物、建、衝」六鍵。攻鍵短按快攻，長按蓄力。打飛對手後再點「攻」可追擊。搖桿同方向連推兩次可衝刺。防禦鍵與搖桿共用桌面防禦判定。

Debug 面板有戰勢滑桿、無限生命、AI 行為、比賽規則（臨界擊潰／無限沙盒）、AI 模式（熱血對轟／立體鬼魅／木樁沙盒，即時切換）、拼拳、重擊對轟、撞樓、生成物件、重置、慢速和判定框顯示。面板中的測試物件只在按下測試按鈕時生成。

V3.1 備份分支為 `backup/break-before-v4`（`1060a76`）。要在另一個目錄執行舊版，可用 `git worktree add --detach ../bridgecard-v31 1060a76`。

## 重跑驗證

用獨立的 Chromium 設定檔啟動瀏覽器，並在靜態伺服器執行期間由儲存庫根目錄執行測試。測試會開啟獨立分頁，自動關閉該分頁。

```sh
chromium --headless --remote-debugging-port=9333 --user-data-dir="$(mktemp -d)" about:blank
node web/scripts/break-smoke.mjs
```

需要支援內建 WebSocket 的 Node.js。使用 `BREAK_CHROMIUM_CDP` 指定其他 CDP 端點，或用第一個參數指定其他測試網址。可用 `BREAK_BASELINE_URL` 指向基線，核對原版能載入。

V4.3 Track A（核心戰鬥、狀態機、抓投、拼拳、取消窗口）另外有三組測試，都在 `web/` 目錄執行，灰盒測試同樣需要靜態伺服器（根目錄 `web/public`，預設 `http://127.0.0.1:4173/`）：

```sh
npx vitest run
node scripts/break-v43-greybox.mjs
node --test scripts/break-track-b.test.mjs
```

- `vitest`：合約、EventBus、狀態機、重量、抓投、拼拳、取消／戰勢的純邏輯單元測試（`test/break-v43-*.test.mjs`）；V4.4 主合約、主調校檔、預設場景橋接、立體機動、升空上勾、蓄力衝擊波、E 抓投擴充、AI 三模式、臨界擊潰、角色渲染狀態（CharacterRenderState）在 `test/break-v44-*.test.mjs`。
- `break-v43-greybox.mjs`：用內建 Playwright Chromium 開真的遊戲，假時鐘逐步推進，驗證頓幀緩衝、抓投強制清理、嵌牆宿主銷毀、拼拳同步進出、取消表與 K 長短按、AI 三模式（真拼拳、丟石頭、下砸、立牆、破防抓人）、臨界擊潰（沙盒不倒、三種終結、3 秒下一局）、角色渲染狀態（AI 互打每一步過合約驗證、頓幀層、壓扁拉伸、拼拳姿勢）與渲染插槽等；任何一項失敗就以非零結束碼結束。
- `break-track-b.test.mjs`：Track B（場景）與 Track A 事件的對接測試。

規格與施工紀錄見 [V4.3 Track A 實作計畫](V43-TRACK-A-PLAN.md)、[V4.4 Track A 實作計畫](V44-TRACK-A-PLAN.md)。

給作畫端（Track B）：每個角色的 `fighter.renderState()` 回傳 21 個欄位的 `CharacterRenderState`（31 種動畫狀態）。用 `V44.registerCharacterRenderer(fn)` 註冊角色繪圖、`V44.registerVfxRenderer(fn)` 註冊特效；沒註冊就畫現在的骨架佔位。欄位算法與插槽規則見 V4.4 計畫 4.9。

- [戰鬥規則與平衡參數](GAME_DESIGN.md)
- [實作進度、驗證與待辦](PROGRESS.md)
- [變更紀錄](CHANGELOG.md)


V4.0 完整備份為 `backup/break-before-v43`（`1d619c3`）。`/break/?lab=1` 為三面牆灰盒場景。正式城市入口仍是 `/break/`。

[本次完整規格](V4.3-SPEC.md) 與 [驗證紀錄](PROGRESS.md)。
