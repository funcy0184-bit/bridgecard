# V4.3 Track B 事件與介面

本模組由 /break/src/world/track-b.js 載入。設定唯一來源為本遊戲根目錄下的 config/v43-tuning.json，完整網址為 /break/config/v43-tuning.json。網路讀取發生在初始化載入模組及設定時。

既有 /break/index.html 的角色程式由 Track A 維護。Track B 以注入的 EventBus 與唯讀角色矩形對接，Mock 頁位於 /break/mock/。現有另一款 fist 遊戲的事件表與本介面分開維護。

## 初始化

    import { TrackB, EventBus, loadTuning } from './src/world/track-b.js';
    const bus = new EventBus();
    const config = await loadTuning();
    const world = new TrackB({
      config,
      bus,
      getActors: () => fighters.map(f => ({
        id: f.id, x: f.x - f.width / 2, y: f.y - f.height,
        w: f.width, h: f.height, vx: f.vx, vy: f.vy, facing: f.facing
      }))
    });

矩形使用左上角座標，Y 向下，速度為 px/s，時間為秒。battleMomentum 與 chargeLevel 為 0 到 1，來源若使用 0 到 100 戰勢，應先除以 100。EventBus 是同步事件配送，支援 on(type, listener) 和 emit(type, payload)。外部 EventBus 可注入，on 必須回傳取消訂閱函式。

update(realDeltaSeconds, {width,height}) 使用設定中的固定步長與追趕上限。角色端可自行維持同一固定步長，並透過場景碰撞查詢移動角色。

## Track A 發送

| 事件 | 必要欄位 | 行為 |
| --- | --- | --- |
| IMPACT_EVENT | sourceId, position, direction, baseForce | 單點定向衝擊、破壞及鏡頭音效 |
| CLASH_SHOCKWAVE | position, totalForce | 以雙方總力計算範圍損壞 |
| GRAB_DRAG_SCRAPE | sourceId, position, direction, dt | 接觸點累積裂痕、碎屑和方向回饋 |
| SUMMON_REQUEST | sourceId, kind | WALL、PLATFORM_LOW、PLATFORM_AIR |
| CHARGE_TICK | sourceId, position, chargeLevel, battleMomentum | 每幀更新蓄力場 |
| CHARGE_BROKEN | sourceId | 當步撤除物理支撐及氣壓場 |
| DEBRIS_STRIKE | sourceId, debrisId, direction, baseForce | 擊碎來物或加速自己擲出的殘骸 |

position 和 direction 使用 {x,y}。IMPACT_EVENT 可附 inheritedSpeed、penetration、hitstopFrames、cameraImpulse，baseForce 應已包含角色端動能與蓄力計算。停格由 Track A 控制。Track B 使用傳入衝擊數值進行場景回饋。

IMPACT_EVENT、CLASH_SHOCKWAVE、SUMMON_REQUEST 可附全域唯一 eventId 或 requestId，以抑制近期重送。歷史上限由設定決定。連續 CHARGE_TICK 與刮擦事件每步配送。CHARGE_TICK 中斷超過設定期限會自動釋放場。

## Track B 回報

| 事件 | 欄位 | Track A 用途 |
| --- | --- | --- |
| WALL_COLLISION_RESOLVED | eventId, entityId, kind, velocity, kineticEnergy, hostBlockId | 套用接觸結果 |
| BLOCK_INVALIDATED | hostBlockId, revision | 解除失效嵌牆與站立引用 |
| BLOCK_RESTORED | hostBlockId, revision | 新碰撞版本已啟用 |
| ENTITY_IMPULSE_REQUEST | entityId, velocity, additive, reason | 高台起跳或無傷害蓄力風壓 |
| DEBRIS_CONTACT | entityId, debrisId, sourceId, position, direction, baseForce | 由角色端判定格擋、閃避及傷害 |
| SUMMON_ACCEPTED | requestId, sourceId, summonId | 顯示前兆 |
| SUMMON_REJECTED | requestId, reason | INVALID、INTERVAL 或 OCCUPIED |
| DEBRIS_SHATTERED | debrisId, position | 物件引用已失效 |

低平台起跳應即時套用 ENTITY_IMPULSE_REQUEST。安全檢查會繼續等待佔用者離開，前兆本身沒有碰撞。風壓是速度增量請求，Track A 可依當前衝刺／受擊狀態接受；這段氣壓程式只發出無傷害推力事件。

## 碰撞與殘骸接口

world.city.sweep(body, displacement) 回傳最早的 {time, normal, block}。time 是 0 到 1 的本次位移比例。高速角色應在接觸處呼叫下列接口，穿透後繼續剩餘位移。

    const result = world.ResolveWallCollision(entity, kineticEnergy, normal, block.id);

第四個 hostBlockId 為可選，已由 sweep 得到接觸區塊時傳入能避免鄰近牆角歧義。entity 包含矩形、id、velocity 或 vx/vy。此接口使用遊戲衝擊單位作動能門檻；貫穿後動能乘 0.70，速度乘 sqrt(0.70)。結果為 CLEAR、STOP、EMBED、BOUNCE、PENETRATE。EMBED 包含設定中的最長嵌牆秒數和 hostBlockId/revision。介面回傳結果，角色狀態由 Track A 決定。

world.city.query(rect) 查詢完整區塊碰撞，破壞當步即移除。world.debris.platforms(rect) 查詢可用踏板，Track A 使用上一幀腳底與當前頂面交越判斷落地。

world.debris.nearest(actor, momentum) 回傳可拾取物件。透過 acquire(id, holderId)、moveHeld(id, holderId, rect)、release(id, holderId, velocity) 維持單一持有者。錯誤持有者或實體牆內釋放回傳 false。成功拋出後送 DEBRIS_STRIKE 可追加方向與力量。

## 繪製與清理

world.draw(ctx, viewport, drawActors) 依序繪製城市、再生前兆、低對比效果、互動殘骸，最後呼叫角色繪製 callback。攝影機支援平滑縮放與速度前視。AudioContext 在使用者操作時呼叫 world.audio.unlock()。

await world.dispose() 取消所有模組訂閱並關閉音訊。新場景應建立新實例。

## 驗證

在儲存庫根目錄執行 node --test web/scripts/break-track-b.test.mjs。靜態伺服器以 web/public 為根目錄，開啟 /break/mock/。

實體殘骸與視覺粒子使用固定容量。殘骸池滿時新增碎塊受限，既有被持有或飛行物件保持穩定引用。視野外保留實體 CCD 與支撐檢查，省略裝飾旋轉和粒子移動。再生以區塊輪廓、升起的側邊骨架與逐塊固化呈現。


## 本次驗證結果

14 項 Node 測試全部通過，包含三牆連續貫穿、低能嵌入、中能反彈、支撐失效連鎖、再生前兆與佔用延後、再生被打斷、三型召喚、FIFO、初生脆性、平手衝擊波、蓄力潰散、持有權、殘骸休眠與解除支撐。

壓力情境累計模擬十分鐘，每 15 秒觸發街區衝擊波。靜態區塊數維持 468，殘骸、粒子、去重紀錄均受設定上限約束。Chromium 已載入 Mock 頁並派發事件，未觀察到 JavaScript 例外。這些量測涵蓋功能與模擬穩定性；實體手機 GPU 幀率仍待整合角色渲染後量測。
