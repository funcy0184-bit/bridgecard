# V4.4 Track B integration

這份實作是 Canvas 2D / ES modules。獨立展示入口：`/break/showcase/`。
原本 `/break/` 與 V4.3 `/break/mock/` 保留；沒有改動 Track A 的輸入、狀態機、幀表、抓投、拼拳仲裁或 AI。
所有 V4.4 調校讀取 `config/v44-master-tuning.json`。V4.3 預設仍讀舊檔，避免舊版因 hitstopFrames 型別改變而損壞。

## 契約與初始化

`src/core/v44-master-contract.d.ts` 是本次提供的獨立對接契約；倉庫中尚無 Claude 的 V4.4 契約實作可比對。合併時請對照同名型別與 payload，不要把測試面板的 mock physics 複製到角色狀態機。

- 全部座標為世界像素，AABB 左上角定位，+Y 向下。
- 速度 px/s，時間 seconds；chargeLevel / battleMomentum / damageLevel 為 0..1。
- 動作清單實際有 **31** 項，renderer 與面板均全數保留。
- `CharacterRenderState` 完全唯讀；`stateTime` 由 Track A 提供，hitstop 時 Track A 停止它。視覺時間可繼續走以呈現抖動。
- `hitstopJitter` 為像素振幅；`aimAngle` 為世界方向 radians。
- `clashAdvantage` 以第一位角色的優勢為正，`clashRound` 為 0-based。

```js
import { LivingCityWorld } from './living-city-world.js';
import { EventBus, loadTuning } from './events.js';
import { NewCharacterRenderer } from '../vfx/new-character-renderer.js';
import { SakugaVfxRenderer } from '../vfx/sakuga-vfx-renderer.js';
import { CinematicAudio } from '../audio/cinematic-audio.js';

const config = await loadTuning(new URL('../../config/v44-master-tuning.json', import.meta.url));
const bus = new EventBus();
const world = new LivingCityWorld({ config, bus, getActors: () => actorAabbs });
const actors = new NewCharacterRenderer(config);
const audio = new CinematicAudio(config);
world.audio = audio; // 同一個 mixer 才能對環境撞擊、警告與重擊一起抽音
const vfx = new SakugaVfxRenderer({ config, bus, audio });
// 使用者點擊開始後 await audio.unlock()。
```

## 更新與分層

1. Track A 更新遊戲，讀取 bridge 碰撞結果、apply requested impulses。
2. `world.update(dt, viewport)` 固定步進城市與殘骸；`vfx.update(realDt, renderStates)` 管理視覺時間。
3. 畫天空，然後 `vfx.drawBackground(ctx, viewport)`：僅重擊/終結前 3 幀的黑白集中線背景。
4. 以 viewport 中心套用 `vfx.microZoom`（1.06 / 1.10，平滑釋放）。
5. `world.draw(ctx, viewport, ctx => { vfx.drawWorld(ctx); for (const state of renderStates) actors.draw(ctx, state, visualTime); })`。
6. 還原鏡頭 transform，`vfx.drawOverlay(ctx, viewport)` 只畫邊緣壓迫感。

人物始終在煙塵、環境壓力圈、衝擊波之上；沒有全畫面煙幕蓋住角色。
Showcase 在抽幀時另對人物使用 `grayscale(1) contrast(8)`，正常幀恢復顏色。
`SHOCKWAVE_SPAWN` 只生成視覺波形，**不決定角色傷害**。Track A 用實際接觸派發 `IMPACT_EVENT`，或對牆呼叫 `resolveWallCollision`。
不要同時對同一次牆碰撞呼叫 resolver 與派發第二個 impact，以免重複破壞。

## 世界 bridge

- `resolveWallCollision(entity, energy, normal, blockId?)` 回傳 CLEAR / STOP / EMBED / BOUNCE / PENETRATE。
  - V4.4 依本次規格將**速度**每牆乘 0.70；傳遞的 force/energy 預算亦乘 0.70。它是遊戲衝擊預算，不是焦耳。
  - 3000 → 2100 → 1470 → 1029，可穿三牆。
  - hit normal 為表面向外法線。Track A 將回傳速度套回角色。
- `sweep(entity, delta)` 回傳最早命中；`queryPlatforms(rect)` 回傳獨立快照，包含 `delta`、`vx/vy`、`kind`、`oneWay`。
- `isBlockAlive(id)` 在區塊破壞時立即 false；移動樓板在落地前仍 true。
- `PLATFORM_MOVED { blockId, delta, velocity }` 逐物理子步派發；Track A 只對正在站在該平台的角色套用位移，**不要再重複套用 snapshot.delta**。
- `BLOCK_INVALIDATED { hostBlockId, revision }` 用來解除嵌牆與站立參照。
- `ENTITY_IMPULSE_REQUEST` 用於召喚高台、無傷蓄力風壓與塌樓安全推離。Track A 決定角色狀態，不由世界直接修改角色。
- 再生重構最後一步若偵測角色或大殘骸，就只暫緩該區塊固化。沒有強制傳送角色。

## 抽柱倒塌

每棟樓每層有獨立承重柱群。只斷一根保留樓體；同層全斷後發出 `STRUCTURAL_WARNING`，經配置的 0.8 秒開始 `STRUCTURAL_FALL`。
樓板以連續掃掠碰撞下墜；遇到未搭乘的角色先暫緩並請求安全推離，避免壓進牆裡。落地轉成真實殘骸；原始區塊 ID 與重構位置仍保留。

目前傾斜是**樓層水平錯位＋垂直下墜**，每塊維持 AABB，不是任意旋轉多邊形剛體；畫面與實際碰撞邊界一致。

## 殘骸與召喚

- `queryNearestDebris(actor, momentum)` 回傳可拾取快照。
- `pickupDebris(id, actor, momentum)` 驗證質量、距離、遮擋與持有權。
- `moveHeldDebris(id, holderId, {x,y})` 更新手持物件位置。
- `spawnThrownDebris({debrisId, holderId, position?, velocity})` 釋放已持有物件；錯誤持有人與牆內位置被拒絕。
- `spawnThrownDebris({sourceId, position, velocity, w?, h?})` 供 host / mock 直接建立投擲物。
- `DEBRIS_CONTACT` 通知 Track A 判定角色命中或格擋。`DEBRIS_STRIKE` 可擊碎敵方物件，或將己方飛行物加速。
- 飛行物落定休眠後恢復可拾取；Debris Hop 僅頂面、非投擲狀態且低於配置下落速度，側面不黏角色。
- 96 個大型物件、320 小粒子、24 原始衝擊圈、12 音爆波為固定上限。
- 塌樓飽和時僅回收遠離所有角色的休眠、未持有、非投擲殘骸；派發 `DEBRIS_INVALIDATED` 並換新 ID，舊參照不能操控新物件。
- `SUMMON_REQUEST` 支援 WALL / PLATFORM_LOW / PLATFORM_AIR。出生輪廓與安全固化、每人 3 座 FIFO、0.4 秒初生脆性沿用同套世界碰撞。

## 驗證

```sh
node --test web/scripts/break-track-b.test.mjs web/scripts/break-renderer.test.mjs web/scripts/break-sakuga.test.mjs web/scripts/break-v44-world.test.mjs
```

獨立預覽：從專案根目錄執行 `python3 -m http.server 3000 --bind 0.0.0.0 --directory web/public`。
瀏覽器回歸沿用倉庫的 CDP smoke 方式，需先啟動 Chromium remote debugging 9333：

```sh
node web/scripts/break-v44-browser.mjs http://127.0.0.1:3000/break/showcase/
```

面板與自動檢查涵蓋 31 動作、3000 三牆、承重柱警告/下墜、再生佔位與放行、FIFO、50/80% 波形、20 幀頓幀、蓄力打斷、拼拳視覺、投擲補拳與 390px 版面。
實際 FPS 請看面板 telemetry；頭端瀏覽器驗證不代表所有手機 GPU 均穩定 60fps。
