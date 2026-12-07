'use strict';
// =====================================================================
// V4.4 場景橋接介面 IWorldPhysicsBridge 的預設實作（Track A 這邊的佔位）
//
// Track A 只透過 V44.WORLD_BRIDGE 定義的 7 個方法問場景；這支用現有的格子世界（g.world）與殘骸系統（g.debris）實作，
// 只呼叫它們已經公開的方法，不改 src/world 裡的任何東西。Track B 的實作好了，用 g.setWorldBridge(bridge) 換掉。
//   - 方塊 id：格子世界一格一個 id，寫成 `cell:<索引>`，revision 固定 0（格子世界沒有再生版本號）
//   - 殘骸 id：第一次被查到時配一個數字（WeakMap），同一個殘骸 id 不變
// 載入：一般 <script>（全域多出 GridWorldBridge）；執行時需要 C、V44、TUNE、Grab
// =====================================================================
class GridWorldBridge {
  constructor(g) { this.g = g; this.ids = new WeakMap(); this.byId = new Map(); this.seq = 0; }
  get world() { return this.g.world; }
  static cellId(i) { return `cell:${i}`; }
  static cellOf(hostBlockId) { const m = /^cell:(\d+)$/.exec(String(hostBlockId)); return m ? Number(m[1]) : -1; }
  // 矩形蓋到的實心格子（地圖外圍不算，打不壞）
  cellsIn(rect) {
    const w = this.world, cs = C.CELL, out = [];
    const c0 = Math.floor(rect.x / cs), c1 = Math.floor((rect.x + rect.w - 0.001) / cs);
    const r0 = Math.floor(rect.y / cs), r1 = Math.floor((rect.y + rect.h - 0.001) / cs);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (w.inside(c, r) && w.mat[r * C.COLS + c]) out.push(r * C.COLS + c);
    return out;
  }

  // entity：{ x, y（中心）, w, h, tier?, owner?, mark? }；kineticEnergy：撞擊速度（px/s）；normal：前進方向
  // 回傳格式同 V43C.wall：CLEAR（沒牆）、STOP（打不穿，留下裂痕）、PENETRATE（打穿，剩下的能量 × (1 − wallKineticDecay) − 材質吸收）
  resolveWallCollision(entity, kineticEnergy, normal, hostBlockId) {
    const n = normal && (normal.x || normal.y) ? normal : { x: 1, y: 0 }, len = Math.hypot(n.x, n.y) || 1, dx = n.x / len, dy = n.y / len;
    const rect = { x: entity.x - entity.w / 2, y: entity.y - entity.h / 2, w: entity.w, h: entity.h };
    const cells = hostBlockId !== undefined && hostBlockId !== null && this.isBlockAlive(hostBlockId) ? [GridWorldBridge.cellOf(hostBlockId)] : this.cellsIn(rect);
    if (!cells.length) return V44.wall.clear(kineticEnergy, { x: dx * kineticEnergy, y: dy * kineticEnergy });
    const host = GridWorldBridge.cellId(cells[0]);
    const r = this.world.impactCells(cells, kineticEnergy, entity.tier || 0, { x: entity.x, y: entity.y, dirX: dx, dirY: dy, mark: entity.mark, mult: entity.mult });
    const cleared = cells.every(i => !this.world.mat[i]);
    if (!cleared || kineticEnergy < TUNE.impact.wallBreakThreshold) return V44.wall.stop();
    // 材質吸收：world.impactCells 回傳的 absorb 是能量（打碎那幾格的 MATS.absorb 平均，混凝土 150），跟 ImpactEvent.terrain 一樣直接扣
    const left = Math.max(0, kineticEnergy * (1 - TUNE.impact.wallKineticDecay) - (r.absorb || 0));
    return V44.wall.penetrate(host, left, { x: dx * left, y: dy * left });
  }
  // 腳下最近的可站表面（從矩形底往下找）
  checkPlatformGround(rect) {
    const w = this.world, x = rect.x + rect.w / 2, y0 = rect.y + rect.h;
    const y = w.surfaceY(x, y0);
    if (!Number.isFinite(y) || y >= w.H) return null;   // 一路掉到地圖底：沒有可站的地
    const c = Math.floor(x / C.CELL), r = Math.floor(y / C.CELL);
    return { y, hostBlockId: w.inside(c, r) ? GridWorldBridge.cellId(r * C.COLS + c) : null };
  }
  // 抓投放人：from／to 是腳底中心；從 from 往 to 每 rayStepPx 走一步，回傳最後一個整個身體都不在牆裡的點（防卡死鐵律 2）
  raycastSafeRelease(from, to, size) {
    const step = TUNE.trackA.grab.rayStepPx, dx = to.x - from.x, dy = to.y - from.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
    let last = null;
    for (let i = 0; i <= n; i++) {
      const x = from.x + dx * i / n, y = from.y + dy * i / n;
      if (!Grab.boxClear(this.world, x, y, size.w, size.h)) break;
      last = { x, y };
    }
    if (!last) return { x: from.x, y: from.y, blocked: true };
    return { x: last.x, y: last.y, blocked: last.x !== to.x || last.y !== to.y };
  }
  // ---- 殘骸 ----
  debrisId(d) { if (!this.ids.has(d)) { const id = ++this.seq; this.ids.set(d, id); this.byId.set(id, new WeakRef(d)); } return this.ids.get(d); }
  debris(id) { const d = this.byId.get(id)?.deref(); return d && d.on ? d : null; }
  queryNearestDebris(actor) {
    const d = this.g.debris.nearest(actor);
    return d ? { debrisId: this.debrisId(d), x: d.x, y: d.y, mass: d.mass, ref: d } : null;
  }
  pickupDebris(debrisId, holderId) {
    const d = this.debris(debrisId), f = this.g.fighters[holderId];
    if (!d || !f || d.carrier || d.thrown) return false;
    d.reserved = null; d.carrier = f; d.sleep = false; d.vx = d.vy = 0; f.carried = d;
    return true;
  }
  spawnThrownDebris(debrisId, holderId, velocity) {
    const d = this.debris(debrisId), f = this.g.fighters[holderId];
    if (!d || !f || d.carrier !== f) return false;
    if (this.g.debris.cells(d).length) return false;      // 殘骸卡在牆裡：不丟，留在手上
    d.carrier = null; f.carried = null; d.owner = f; d.tier = f.tier; d.rally = 0;
    d.vx = velocity.x; d.vy = velocity.y; d.thrown = true; d.hitT = 0; d.vr = 6 + d.mass * 0.4;
    return true;
  }
  isBlockAlive(hostBlockId) {
    const i = GridWorldBridge.cellOf(hostBlockId);
    return i >= 0 && !!this.world.mat[i];
  }
}
