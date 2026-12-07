'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 05 可破壞世界：16px 結構格子（材質＋耐久），建築分層支撐、倒塌、懸空掉落、瓦礫地形
//    完整 → 裂痕（stage 1~3）→ 局部破洞（格子消失）→ 結構崩塌（整段變碎片）→ 廢墟（碎片落地變瓦礫）
// =====================================================================
const CELLPAL = {
  [M.CONCRETE]: ['#4c5059', '#50545e', '#555a64', '#494c55'],
  [M.BRICK]: ['#6e3427', '#76392b', '#7f3e2f', '#683024'],
  [M.STEEL]: ['#353b47', '#3a404c', '#323843'],
  [M.ASPHALT]: ['#232328', '#26262b', '#29292f'],
  [M.DIRT]: ['#38281e', '#3c2b20', '#33251b', '#402e22'],
  [M.BEDROCK]: ['#111115', '#131317'],
  [M.RUBBLE]: ['#4f4b47', '#57524d', '#5e5852', '#4a4642'],
  [M.GRATE]: ['#2b2f36'],
};
const RUBBLE_BRICK = ['#5e3a30', '#66402f', '#57352b', '#6a4535'];
const BPAL = {
  brick: R => ({ wall: ['#2d2124', '#2a2328', '#30241f'][(R() * 3) | 0], trim: '#1a1214', light: ['#e9b46a', '#d98f4e', '#f0d29a'], dark: '#0c1018', kind: 'paper' }),
  office: () => ({ wall: '#1f2430', trim: '#141821', light: ['#cfe3ff', '#a9c7ff', '#e6f0ff'], dark: '#0a0f18', kind: 'office' }),
  tower: () => ({ wall: '#161b26', trim: '#0e121a', light: ['#8fd3ff', '#c4e7ff', '#9fb8ff'], dark: '#070b12', kind: 'tower' }),
  shop: () => ({ wall: '#2a2026', trim: '#171015', light: ['#ff7aa8', '#ffd36a', '#7affd4'], dark: '#0e0a10', kind: 'shop' }),
};
// 城市配置：8 棟建築、兩個開放地鐵入口、兩個鐵格柵（打穿會掉進地下鐵）
const CITY = [
  { c0: 6, w: 24, n: 6, style: 'brick', door: 'R' },
  { c0: 42, w: 32, n: 8, style: 'office', door: 'R' },
  { c0: 94, w: 18, n: 3, style: 'shop', door: 'both' },
  { c0: 124, w: 32, n: 10, style: 'tower', door: 'R' },
  { c0: 224, w: 24, n: 5, style: 'brick', door: 'L' },
  { c0: 262, w: 34, n: 7, style: 'office', door: 'L' },
  { c0: 312, w: 18, n: 3, style: 'shop', door: 'both' },
  { c0: 344, w: 28, n: 9, style: 'tower', door: 'L' },
];
const TUNNEL = { r0: 88, r1: 100, c0: 60, c1: 340 };
const SHAFTS = [[84, 88, false], [254, 258, false], [160, 163, true], [217, 220, true]];

class World {
  constructor(g) {
    this.g = g; const N = C.COLS * C.ROWS; this.N = N;
    this.mat = new Uint8Array(N); this.hp = new Float32Array(N); this.bid = new Uint8Array(N); this.back = new Uint8Array(N);
    this.stage = new Uint8Array(N); this.oneWay = new Uint8Array(N);   // 手感精修 O3：單向樓板（jump.js）
     this.sub = new Uint8Array(N); this.vis = new Uint8Array(N); this.mark = new Uint8Array(N); this.queue = new Int32Array(N);
    this.W = C.COLS * C.CELL; this.H = C.ROWS * C.CELL; this.groundY = C.GROUND * C.CELL;
    this.ccols = Math.ceil(C.COLS / C.CHUNK); this.crows = Math.ceil(C.ROWS / C.CHUNK);
    this.chunks = new Array(this.ccols * this.crows).fill(null); this.dirty = new Uint8Array(this.ccols * this.crows);
    this.buildings = []; this.structDirty = false; this.destroyedTotal = 0; this.collapses = 0;
  }
  inside(c, r) { return c >= 0 && c < C.COLS && r >= 0 && r < C.ROWS; }
  solidCell(c, r) { if (r < 0) return false; if (c < 0 || c >= C.COLS || r >= C.ROWS) return true; return this.mat[r * C.COLS + c] !== 0; }
  solidAt(x, y) { return this.solidCell(Math.floor(x / C.CELL), Math.floor(y / C.CELL)); }
  matAt(x, y) { const c = Math.floor(x / C.CELL), r = Math.floor(y / C.CELL); return this.inside(c, r) ? this.mat[r * C.COLS + c] : (r < 0 ? 0 : M.BEDROCK); }
  surfaceY(x, y0) { const c = Math.floor(x / C.CELL); for (let r = Math.max(0, Math.floor(y0 / C.CELL)); r < C.ROWS; r++) if (this.solidCell(c, r)) return r * C.CELL; return this.H; }
  buildingAt(x, y) { const c = Math.floor(x / C.CELL), r = Math.floor(y / C.CELL); if (!this.inside(c, r)) return null; const b = this.bid[r * C.COLS + c]; return b ? this.buildings[b - 1] : null; }

  generate(seed = 1337) {
    const R = seeded(seed), G = C.GROUND, COLS = C.COLS, ROWS = C.ROWS;
    this.mat.fill(0); this.hp.fill(0); this.bid.fill(0); this.back.fill(0); this.stage.fill(0); this.sub.fill(0); this.oneWay.fill(0);
    this.buildings = []; this.destroyedTotal = 0; this.collapses = 0;
    for (let r = G; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      this.mat[i] = r >= ROWS - 2 || c < 2 || c >= COLS - 2 ? M.BEDROCK : r >= G + 2 ? M.DIRT : M.ASPHALT; this.back[i] = 3;
    }
    const T = TUNNEL;
    for (let r = T.r0; r <= T.r1; r++) for (let c = T.c0; c <= T.c1; c++) {
      const i = r * COLS + c, edge = r === T.r0 || r === T.r1 || c <= T.c0 + 1 || c >= T.c1 - 1;
      this.mat[i] = edge ? M.CONCRETE : M.AIR; this.back[i] = 2;
    }
    // 地鐵隧道的支撐柱：沒有它們，兩個入口之間的整段馬路在結構上是懸空的
    for (let c = T.c0 + 14; c < T.c1 - 12; c += 20) {
      if (SHAFTS.some(([s0, s1]) => c + 1 >= s0 - 2 && c <= s1 + 2)) continue;
      for (let r = T.r0 + 1; r < T.r1; r++) for (const cc of [c, c + 1]) { const i = r * COLS + cc; this.mat[i] = M.CONCRETE; this.back[i] = 2; }
    }
    for (const [s0, s1, grate] of SHAFTS) {
      for (let r = G; r <= T.r0; r++) for (let c = s0; c <= s1; c++) { const i = r * COLS + c; this.mat[i] = M.AIR; this.back[i] = 2; }
      if (grate) for (let c = s0; c <= s1; c++) this.mat[G * COLS + c] = M.GRATE;
    }
    for (const s of CITY) this.addBuilding(s, R);
    for (let i = 0; i < this.N; i++) if (this.mat[i]) this.hp[i] = MATS[this.mat[i]].hp;
    this.structDirty = false;
    for (let ci = 0; ci < this.chunks.length; ci++) this.paintChunk(ci);
    this.dirty.fill(0);
    this.floatingAtStart = this.countFloating();
    if (this.floatingAtStart) console.warn('[斷界之拳] 地圖生成後有懸空結構：', this.floatingAtStart);
  }
  // 從岩盤往上做連通搜尋（vis=1 代表有接到地）。樓板上的樓梯口（≤4 格）視為有橫樑跨過去
  connect() {
    const N = this.N, COLS = C.COLS, mat = this.mat, vis = this.vis, q = this.queue, bid = this.bid; vis.fill(0); let h = 0, t = 0;
    for (let c = 0; c < COLS; c++) { const i = (C.ROWS - 1) * COLS + c; if (mat[i]) { vis[i] = 1; q[t++] = i; } }
    while (h < t) {
      const i = q[h++], c = i % COLS, r = (i / COLS) | 0;
      let n = i - COLS; if (n >= 0 && mat[n] && !vis[n]) { vis[n] = 1; q[t++] = n; }
      n = i + COLS; if (n < N && mat[n] && !vis[n]) { vis[n] = 1; q[t++] = n; }
      if (c > 0) { n = i - 1; if (mat[n] && !vis[n]) { vis[n] = 1; q[t++] = n; } }
      if (c < COLS - 1) { n = i + 1; if (mat[n] && !vis[n]) { vis[n] = 1; q[t++] = n; } }
      const b = bid[i];
      if (b && r <= 72 && (79 - r) % C.STOREY === 0 && r >= this.buildings[b - 1].top) {
        for (const d of [-1, 1]) {
          const cn = c + d; if (cn < 0 || cn >= COLS || mat[i + d]) continue;
          for (let k = 2; k <= 5; k++) { const cc = c + d * k; if (cc < 0 || cc >= COLS) break; const j = i + d * k; if (mat[j]) { if (bid[j] === b && !vis[j]) { vis[j] = 1; q[t++] = j; } break; } }
        }
      }
    }
  }
  countFloating() { this.connect(); let n = 0; for (let i = 0; i < this.N; i++) if (this.mat[i] && !this.vis[i]) n++; return n; }
  addBuilding(s, R) {
    const COLS = C.COLS, SH = C.STOREY, id = this.buildings.length + 1, c1 = s.c0 + s.w - 1, top = 79 - SH * s.n;
    const b = { id, c0: s.c0, c1, n: s.n, style: s.style, door: s.door, top, st: [], collapsedFrom: 1e9, dirty: false, pal: BPAL[s.style](R), seed: (R() * 1e6) | 0 };
    const wallMat = s.style === 'brick' || s.style === 'shop' ? M.BRICK : M.CONCRETE;
    const set = (c, r, m) => { const i = r * COLS + c; this.mat[i] = m; this.bid[i] = id; };
    for (let k = 0; k < s.n; k++) {
      const ceil = 79 - SH * (k + 1), bottom = k === 0 ? 79 : 79 - SH * k - 1;
      const cells = [], ws = [];
      for (let r = ceil; r <= bottom + (k === 0 ? 0 : 1); r++) for (let c = s.c0; c <= c1; c++) { const i = r * COLS + c; this.back[i] = 1; this.bid[i] = id; }
      const gap0 = k % 2 === 0 ? s.c0 + 3 : c1 - 6;
      for (let c = s.c0; c <= c1; c++) {
        if (c >= gap0 && c <= gap0 + 3) continue;           // 樓梯口（屋頂也留一個天窗）
        set(c, ceil, M.CONCRETE); this.oneWay[ceil * COLS + c] = 1; cells.push(ceil * COLS + c); ws.push(1);   // 每層樓板＝單向（O3）
      }
      for (const side of [0, 1]) {
        const wc = side ? [c1 - 1, c1] : [s.c0, s.c0 + 1];
        const door = k === 0 && (s.door === 'both' || (s.door === 'L' && side === 0) || (s.door === 'R' && side === 1));
        for (let r = ceil + 1; r <= bottom; r++) {
          const lr = r - ceil;
          let m = wallMat;
          if (door && r >= 74) m = M.AIR;
          else if (s.style === 'tower') m = lr === 1 || r === bottom ? M.STEEL : M.GLASS;
          else if (k > 0 && lr >= 2 && lr <= 4) m = M.GLASS;
          for (const c of wc) {
            if (m === M.AIR) continue;
            set(c, r, m); if (m !== M.GLASS) { cells.push(r * COLS + c); ws.push(3); }
          }
        }
      }
      if (k === 0 && s.door === 'both') {                     // 兩側都開門的店面：中間一根承重柱
        const pc = s.c0 + (s.w >> 1) - 1;
        for (let r = ceil + 1; r <= bottom; r++) for (const c of [pc, pc + 1]) { set(c, r, M.CONCRETE); cells.push(r * COLS + c); ws.push(3); }
      }
      b.st.push({ k, ceil, bottom, cells: Int32Array.from(cells), w: Uint8Array.from(ws), init: ws.reduce((a, x) => a + x, 0), ratio: 1 });
    }
    for (const c of [s.c0, c1]) set(c, top - 1, M.CONCRETE);
    if (s.style === 'office' || s.style === 'tower') {
      const hatchLeft = (s.n - 1) % 2 === 0, tc = hatchLeft ? c1 - 9 : s.c0 + 5;
      for (let r = top - 4; r <= top - 1; r++) for (let c = tc; c < tc + 4; c++) set(c, r, M.STEEL);
    }
    this.buildings.push(b);
  }

  // ---------- 破壞 ----------
  markDirty(c, r) {
    const CH = C.CHUNK, cc = (c / CH) | 0, cr = (r / CH) | 0, W = this.ccols;
    this.dirty[cr * W + cc] = 1;
    const lc = c % CH, lr = r % CH;
    if (lc === 0 && cc > 0) this.dirty[cr * W + cc - 1] = 1;
    if (lc === CH - 1 && cc < W - 1) this.dirty[cr * W + cc + 1] = 1;
    if (lr === 0 && cr > 0) this.dirty[(cr - 1) * W + cc] = 1;
    if (lr === CH - 1 && cr < this.crows - 1) this.dirty[(cr + 1) * W + cc] = 1;
  }
  place(c, r, m, sub) {
    const i = r * C.COLS + c; this.mat[i] = m; this.hp[i] = MATS[m].hp * rnd(0.7, 1); this.stage[i] = 0; this.sub[i] = sub || 0;
    this.markDirty(c, r); this.structDirty = true;
  }
  damageIdx(i, dmg, tier, o) {
    const fresh = this.g.summons?.some(queue => queue.some(block => block.solid && this.g.time - block.born < 0.4 && block.cells.includes(i)));
    if (fresh && dmg > 0 && this.mat[i]) { this.destroyIdx(i, o); return true; }
    const m = this.mat[i]; if (!m || m === M.BEDROCK || !(dmg > 0)) return false;
    const D = MATS[m], floor = D.hp * TIER_FLOOR[D.cls][tier];
    let h = this.hp[i] - dmg;
    if (h <= 0 && floor <= 0) { this.destroyIdx(i, o); return true; }
    if (h < floor) h = Math.min(this.hp[i], floor);
    if (h >= this.hp[i]) return false;
    this.hp[i] = h;
    if (this.g.cityPending?.has(i)) this.g.cityPending.set(i, this.g.time + C.CITY.REGEN_WAIT);
    const q = h / D.hp, st = q > 0.75 ? 0 : q > 0.45 ? 1 : q > 0.2 ? 2 : 3;
    if (st !== this.stage[i]) { this.stage[i] = st; this.markDirty(i % C.COLS, (i / C.COLS) | 0); if (st > 0) this.g.onCellCracked(i, m, st, o); }
    return false;
  }
  destroyIdx(i, o) {
    const m = this.mat[i], c = i % C.COLS, r = (i / C.COLS) | 0;
    this.mat[i] = 0; this.hp[i] = 0; this.stage[i] = 0;
    this.markDirty(c, r); this.structDirty = true; this.destroyedTotal++;
    if (this.bid[i]) this.buildings[this.bid[i] - 1].dirty = true;
    this.g.onCellDestroyed(c, r, m, o || {});
  }
  // 角色／碎片撞上一組格子：回傳打穿幾格、要扣多少速度
  impactCells(list, speed, tier, o = {}) {
    let destroyed = 0, absorb = 0, maxOver = 0;
    const mult = C.DESTRUCT.TIER[tier] * (o.mark ? C.DESTRUCT.MARK : 1) * (o.mult || 1) * (o.debris ? C.DESTRUCT.DEBRIS : 1);
    for (const i of list) {
      const m = this.mat[i]; if (!m) { destroyed++; continue; }
      const D = MATS[m];
      if (o.debris && (D.cls === 'ground' || D.cls === 'bedrock' || (D.cls === 'steel' && tier < 3))) continue;   // 落下的碎片只會堆成廢墟，不會把馬路鑽穿
      const over = speed - D.tough * (o.mark ? 0.55 : 1);
      if (over <= 0) continue;
      if (over > maxOver) maxOver = over;
      if (this.damageIdx(i, over * C.DESTRUCT.K * mult, tier, o)) { destroyed++; absorb += D.absorb; }
    }
    if (C.DESTRUCT.AREA[tier] && maxOver > 200 && o.x !== undefined && !o.noArea && !o.debris) {
      this.damageCircle(o.x + (o.dirX || 0) * 12, o.y + (o.dirY || 0) * 12, C.DESTRUCT.AREA[tier] + Math.min(46, maxOver * 0.02),
        maxOver * C.DESTRUCT.K * mult * 0.6, tier, Object.assign({}, o, { noArea: true, fromX: o.x, fromY: o.y }));
    }
    return { destroyed, absorb: list.length ? absorb / list.length : 0, over: maxOver };
  }
  damageCircle(x, y, rad, power, tier, o = {}) {
    const cs = C.CELL;
    const c0 = Math.max(0, Math.floor((x - rad) / cs)), c1 = Math.min(C.COLS - 1, Math.floor((x + rad) / cs));
    const r0 = Math.max(0, Math.floor((y - rad) / cs)), r1 = Math.min(C.ROWS - 1, Math.floor((y + rad) / cs));
    const oo = Object.assign({}, o, { fromX: o.fromX !== undefined ? o.fromX : x, fromY: o.fromY !== undefined ? o.fromY : y, power });
    const mk = o.mark ? C.DESTRUCT.MARK : 1; let n = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * C.COLS + c; if (!this.mat[i]) continue;
      const d = Math.hypot((c + 0.5) * cs - x, (r + 0.5) * cs - y); if (d > rad) continue;
      if (this.damageIdx(i, power * (0.3 + 0.7 * (1 - d / rad)) * mk, tier, oo)) n++;
    }
    return n;
  }
  crater(x, y, speed, tier, o = {}) {
    const rad = Math.min(150, 18 + Math.max(0, speed - 850) * 0.04 + tier * 12);
    const power = Math.max(0, speed - 480) * 0.26 * C.DESTRUCT.TIER[tier] * (o.mark ? C.DESTRUCT.MARK : 1);
    return this.damageCircle(x, y + 8, rad, power, tier, Object.assign({ dirY: -1, crater: true }, o));
  }
  // 黑星：從上往下壓碎每一欄最上面的結構
  crushTop(x0, x1, yMin, power, tier) {
    const c0 = Math.max(0, Math.floor(x0 / C.CELL)), c1 = Math.min(C.COLS - 1, Math.floor(x1 / C.CELL)); let n = 0;
    for (let c = c0; c <= c1; c++) for (let r = Math.max(0, Math.floor(yMin / C.CELL)); r < C.ROWS - 2; r++) {
      const i = r * C.COLS + c; if (!this.mat[i]) continue;
      if (this.damageIdx(i, power * rnd(0.6, 1.2), tier, { dirY: 1, fromX: (c + 0.5) * C.CELL, fromY: r * C.CELL - 30 })) n++;
      break;
    }
    return n;
  }

  // ---------- 結構支撐 ----------
  updateStructure() {
    if (!this.structDirty) return; this.structDirty = false;
    for (const b of this.buildings) {
      if (!b.dirty) continue; b.dirty = false;
      for (const s of b.st) {
        if (s.k >= b.collapsedFrom) break;
        let cur = 0; const cells = s.cells, ws = s.w;
        for (let j = 0; j < cells.length; j++) { const m = this.mat[cells[j]]; if (m && m !== M.RUBBLE && m !== M.GLASS) cur += ws[j]; }
        s.ratio = cur / s.init;
        if (s.ratio < C.DESTRUCT.COLLAPSE) { this.collapseBuilding(b, s.k); break; }
      }
    }
    this.dropFloating();
  }
  collapseBuilding(b, k) {
    b.collapsedFrom = k; this.collapses++;
    const s = b.st[k], rowLimit = s.bottom, list = [];
    for (let r = Math.max(0, b.top - 5); r <= rowLimit; r++) for (let c = b.c0; c <= b.c1; c++) {
      const i = r * C.COLS + c;
      if (this.mat[i] && this.bid[i] === b.id) list.push(i);
      if (this.back[i] === 1 && this.bid[i] === b.id) {
        const depth = rowLimit - r;
        if (depth > 4 || hash(i) < depth / 5) { this.back[i] = 0; this.markDirty(c, r); }
      }
    }
    let left = 0, right = 0;
    for (let j = 0; j < s.cells.length; j++) { const i = s.cells[j], c = i % C.COLS; if (!this.mat[i]) continue; if (c <= b.c0 + 1) left++; else if (c >= b.c1 - 1) right++; }
    const topple = left < right ? -1 : left > right ? 1 : (Math.random() < 0.5 ? -1 : 1);
    this.g.onCollapse(b, k, list.length, topple);
    this.toDebris(list, { topple, tier: Math.max(2, this.g.lastEnvTier || 2), max: 380 });
  }
  dropFloating() {
    const N = this.N, mat = this.mat, vis = this.vis;
    this.connect();
    let list = null;
    const protectedCells = new Set((this.g.summons || []).flatMap(q => q.flatMap(b => b.cells)));
    const rebuilding = new Set(Array.from(this.g.cityPending?.keys() || [], i => this.bid[i]).filter(Boolean));
    for (let i = 0; i < N; i++) if (mat[i] && !vis[i] && !protectedCells.has(i) && !rebuilding.has(this.bid[i])) (list || (list = [])).push(i);
    if (list) this.toDebris(list, { tier: Math.max(2, this.g.lastEnvTier || 2), max: 220 });
  }
  // 一整片格子變成會掉落、旋轉的碎片（3×2 一塊）
  toDebris(list, o) {
    const g = this.g, COLS = C.COLS, mark = this.mark; let spawned = 0;
    for (const i of list) mark[i] = 2;
    for (const i of list) {
      if (mark[i] !== 2) continue;
      const c = i % COLS, r = (i / COLS) | 0, m = this.mat[i];
      let bw = 1; while (bw < 3 && c + bw < COLS && mark[i + bw] === 2) bw++;
      let bh = 1;
      while (bh < 2 && r + bh < C.ROWS) { let ok = true; for (let k = 0; k < bw; k++) if (mark[i + bh * COLS + k] !== 2) { ok = false; break; } if (!ok) break; bh++; }
      for (let rr = 0; rr < bh; rr++) for (let k = 0; k < bw; k++) {
        const j = i + rr * COLS + k;
        if (g.cityOriginal?.[j]) g.cityPending.set(j, g.time + C.CITY.REGEN_WAIT);
        mark[j] = 0; this.mat[j] = 0; this.hp[j] = 0; this.stage[j] = 0; this.markDirty(c + k, r + rr);
        if (this.bid[j]) this.buildings[this.bid[j] - 1].dirty = true;
      }
      const x = (c + bw / 2) * C.CELL, y = (r + bh / 2) * C.CELL;
      if (m === M.GLASS) { for (let k = 0; k < 3; k++) g.particles.spawn(P.GLASS, x, y, rnd(-120, 120), rnd(-100, 40), rnd(0.8, 1.6), rnd(2, 4), '#bfe3ff'); continue; }
      if (spawned < (o.max || 300)) {
        const chunk = { kind: bw * bh >= 2 ? 1 : 2, x, y, w: bw * C.CELL, h: bh * C.CELL, mat: m === M.RUBBLE ? (this.sub[i] || M.CONCRETE) : m,
          col: m === M.RUBBLE ? MATS[M.RUBBLE].deb : undefined,
          vx: (o.topple || 0) * rnd(30, 170) + rnd(-35, 35), vy: rnd(-25, 25), vr: rnd(-1.4, 1.4) + (o.topple || 0) * 0.9, tier: o.tier || 2, life: 9 };
        const candidate = chunk.kind === 1 && hash(i + 201) < 0.05;
        const d = (candidate && g.debris.interactable(chunk)) || g.debris.spawn(chunk);
        if (d) spawned++;
      } else if (Math.random() < 0.3) g.particles.spawn(P.DUST, x, y, rnd(-40, 40), rnd(-40, 10), rnd(1, 2), 14, '#77706a', { s2: 40 });
    }
    this.destroyedTotal += list.length; this.structDirty = true;
  }

  // ---------- 繪製：16×16 格一個區塊，有變動才重畫 ----------
  paintChunk(ci) {
    const CH = C.CHUNK, cs = C.CELL, COLS = C.COLS, cc = ci % this.ccols, cr = (ci / this.ccols) | 0;
    const c0 = cc * CH, r0 = cr * CH, c1 = Math.min(C.COLS, c0 + CH), r1 = Math.min(C.ROWS, r0 + CH);
    let any = false;
    for (let r = r0; r < r1 && !any; r++) for (let c = c0; c < c1; c++) { const i = r * COLS + c; if (this.mat[i] || this.back[i]) { any = true; break; } }
    if (!any) { this.chunks[ci] = null; return; }
    let cv = this.chunks[ci];
    if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = CH * cs; this.chunks[ci] = cv; }
    const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height);
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) this.paintCell(x, c, r, (c - c0) * cs, (r - r0) * cs);
  }
  paintCell(x, c, r, px, py) {
    const COLS = C.COLS, i = r * COLS + c, m = this.mat[i], bk = this.back[i], h = hash(i * 7 + 13);
    if (bk && (m === 0 || m === M.GLASS)) this.paintBack(x, c, r, px, py, bk, i, h);
    if (!m) return;
    const pal = m === M.RUBBLE && this.sub[i] === M.BRICK ? RUBBLE_BRICK : CELLPAL[m];
    if (m !== M.GLASS) { x.fillStyle = pal[(h * pal.length) | 0]; x.fillRect(px, py, 16, 16); }
    switch (m) {
      case M.CONCRETE:
        if (c % 4 === 0) { x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(px, py, 1, 16); }
        if (h < 0.25) { x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(px + 3, py + 5, 5, 3); }
        break;
      case M.BRICK: {
        x.fillStyle = '#2a1712'; x.fillRect(px, py + 7, 16, 1); x.fillRect(px, py + 15, 16, 1);
        const off = r % 2 ? 4 : 12; x.fillRect(px + off, py, 1, 7); x.fillRect(px + ((off + 8) % 16), py + 8, 1, 7);
        break;
      }
      case M.GLASS: {
        x.fillStyle = 'rgba(110,160,220,.26)'; x.fillRect(px, py, 16, 16);
        x.strokeStyle = 'rgba(215,236,255,.38)'; x.lineWidth = 1; x.beginPath(); x.moveTo(px + 3, py + 15); x.lineTo(px + 13, py + 1); x.stroke();
        const up = r > 0 ? this.mat[i - COLS] : 0, dn = this.mat[i + COLS];
        x.fillStyle = '#1b1f27'; if (up !== M.GLASS) x.fillRect(px, py, 16, 2); if (dn !== M.GLASS) x.fillRect(px, py + 14, 16, 2);
        break;
      }
      case M.STEEL:
        x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(px, py + 1, 16, 2);
        x.fillStyle = '#5a6272'; x.fillRect(px + 3, py + 7, 2, 2); x.fillRect(px + 11, py + 7, 2, 2);
        break;
      case M.ASPHALT:
        if (h < 0.45) { x.fillStyle = '#31313a'; x.fillRect(px + ((h * 97) % 1) * 13, py + ((h * 59) % 1) * 13, 2, 1); }
        if (r === C.GROUND && !this.bid[i] && !(r > 0 && this.mat[i - COLS])) {
          x.fillStyle = '#3c3c45'; x.fillRect(px, py, 16, 2);
          if (c % 8 < 4) { x.fillStyle = '#9a8228'; x.fillRect(px, py + 5, 16, 2); }
        }
        break;
      case M.DIRT:
        if (r > 95) { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px, py, 16, 16); }
        if (h < 0.35) { x.fillStyle = '#4a3828'; x.fillRect(px + ((h * 71) % 1) * 12, py + ((h * 43) % 1) * 12, 3, 2); }
        break;
      case M.BEDROCK:
        x.strokeStyle = '#1e1e24'; x.lineWidth = 1; x.beginPath(); x.moveTo(px, py + 16); x.lineTo(px + 16, py); x.stroke();
        break;
      case M.RUBBLE: {
        x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(px + ((h * 5) % 1) * 8, py + 2, 7, 5);
        x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px + 2, py + 9 + ((h * 3) % 1) * 4, 9, 4);
        if (h < 0.2) { x.strokeStyle = '#7a4a2a'; x.lineWidth = 1; x.beginPath(); x.moveTo(px + 1, py + 3); x.lineTo(px + 15, py + 12); x.stroke(); }
        break;
      }
      case M.GRATE:
        x.fillStyle = '#0b0c10'; for (let k = 2; k < 16; k += 5) x.fillRect(px + k, py + 3, 3, 10);
        x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(px, py, 16, 1);
        break;
    }
    const st = this.stage[i];
    if (st) {
      const a = hash(i * 3 + 1), b = hash(i * 5 + 2), d = hash(i * 11 + 3);
      if (st >= 2) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(px, py, 16, 16); }
      x.strokeStyle = 'rgba(6,6,8,.9)'; x.lineWidth = st === 1 ? 1 : 1.6; x.beginPath();
      x.moveTo(px + a * 16, py); x.lineTo(px + 8 + (b - 0.5) * 8, py + 8); x.lineTo(px + d * 16, py + 16);
      if (st >= 2) { x.moveTo(px, py + b * 16); x.lineTo(px + 8, py + 8 + (a - 0.5) * 6); x.lineTo(px + 16, py + d * 16); }
      x.stroke();
      if (st >= 3) { x.fillStyle = '#0b0b0d'; x.beginPath(); const cx = a < 0.5 ? px : px + 16, cy = b < 0.5 ? py : py + 16; x.moveTo(cx, cy); x.lineTo(cx + (a < 0.5 ? 7 : -7), cy); x.lineTo(cx, cy + (b < 0.5 ? 6 : -6)); x.fill(); }
    }
    if (m !== M.GLASS) {
      const up = r > 0 ? this.mat[i - COLS] : 0, dn = r < C.ROWS - 1 ? this.mat[i + COLS] : 1, lf = c > 0 ? this.mat[i - 1] : 1, rt = c < COLS - 1 ? this.mat[i + 1] : 1;
      if (!up || up === M.GLASS) { x.fillStyle = 'rgba(255,255,255,.13)'; x.fillRect(px, py, 16, 2); }
      if (!dn || dn === M.GLASS) { x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(px, py + 13, 16, 3); }
      if (!lf || lf === M.GLASS) { x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(px, py, 2, 16); }
      if (!rt || rt === M.GLASS) { x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(px + 14, py, 2, 16); }
    }
  }
  paintBack(x, c, r, px, py, bk, i, h) {
    if (bk === 3) {
      x.fillStyle = r > 95 ? '#110b08' : '#1a120d'; x.fillRect(px, py, 16, 16);
      if (h < 0.3) { x.fillStyle = '#23180f'; x.fillRect(px + ((h * 37) % 1) * 12, py + ((h * 91) % 1) * 12, 3, 2); }
      return;
    }
    if (bk === 2) {
      x.fillStyle = '#15161b'; x.fillRect(px, py, 16, 16);
      x.fillStyle = '#1d1f26'; if (r % 2 === 0) x.fillRect(px, py, 16, 1); if (c % 3 === 0) x.fillRect(px, py, 1, 16);
      if (r === 96) { x.fillStyle = '#6b5a12'; x.fillRect(px, py + 6, 16, 3); }
      if (r === 90 && c % 18 === 0) { x.fillStyle = '#d6e8ff'; x.fillRect(px + 2, py + 4, 12, 3); }
      if (r >= 90 && r <= 92 && Math.abs((c % 18) - 0.5) < 4) { x.fillStyle = 'rgba(180,210,255,.05)'; x.fillRect(px, py, 16, 16); }
      return;
    }
    const b = this.buildings[this.bid[i] - 1];
    if (!b) { x.fillStyle = '#16141a'; x.fillRect(px, py, 16, 16); return; }
    const pal = b.pal, rg = 79 - r, k = Math.floor(rg / C.STOREY), lr = rg - k * C.STOREY;
    x.fillStyle = pal.wall; x.fillRect(px, py, 16, 16);
    if (pal.kind === 'paper' && c % 2 === 0) { x.fillStyle = 'rgba(255,255,255,.028)'; x.fillRect(px + 7, py, 2, 16); }
    if (lr === C.STOREY - 1 && pal.kind !== 'paper') { x.fillStyle = 'rgba(200,220,255,.09)'; x.fillRect(px, py, 16, 2); }
    const bay = c - b.c0 - 2, bx = ((bay % 6) + 6) % 6, bi = Math.floor(bay / 6), w0 = k === 0 ? 3 : 2, w1 = k === 0 ? 5 : 4;
    if (bay >= 0 && c <= b.c1 - 2 && bx >= 1 && bx <= 3 && lr >= w0 && lr <= w1) {
      const lit = hash(b.seed + k * 97 + bi * 13) < (b.style === 'tower' ? 0.62 : 0.5);
      const lc = pal.light[(hash(b.seed + k * 31 + bi) * pal.light.length) | 0];
      x.globalAlpha = lit ? 0.5 : 1; x.fillStyle = lit ? lc : pal.dark; x.fillRect(px, py, 16, 16); x.globalAlpha = 1;
      x.fillStyle = pal.trim;
      if (bx === 1) x.fillRect(px, py, 2, 16); if (bx === 3) x.fillRect(px + 14, py, 2, 16);
      if (lr === w0) x.fillRect(px, py + 14, 16, 2); if (lr === w1) x.fillRect(px, py, 16, 2); if (bx === 2) x.fillRect(px + 7, py, 2, 16);
      if (!lit && h < 0.5) { x.fillStyle = 'rgba(120,150,200,.08)'; x.fillRect(px + 2, py + 2, 4, 12); }
    }
    if (pal.kind === 'shop' && k === 0 && lr === 6 && bay >= 1 && bay <= 10) {
      x.fillStyle = pal.light[(hash(b.seed) * 3) | 0]; x.globalAlpha = 0.75; x.fillRect(px, py + 6, 16, 3); x.globalAlpha = 1;
    }
    if (lr === (k === 0 ? 0 : 1)) {
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(px, py + 12, 16, 4);
      if (hash(b.seed + c * 3 + k * 1009) < 0.13) { x.fillStyle = '#0d0b10'; x.fillRect(px + 2, py + 3, 12, 9); x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(px + 2, py + 3, 12, 1); }
    }
  }
  draw(ctx, v, budget) {
    const CH = C.CHUNK * C.CELL;
    const cc0 = Math.max(0, Math.floor(v.x0 / CH)), cc1 = Math.min(this.ccols - 1, Math.floor(v.x1 / CH));
    const cr0 = Math.max(0, Math.floor(v.y0 / CH)), cr1 = Math.min(this.crows - 1, Math.floor(v.y1 / CH));
    for (let cr = cr0; cr <= cr1; cr++) for (let cc = cc0; cc <= cc1; cc++) {
      const ci = cr * this.ccols + cc;
      if (this.dirty[ci] && budget > 0) { budget--; this.dirty[ci] = 0; this.paintChunk(ci); }
      const cv = this.chunks[ci]; if (cv) ctx.drawImage(cv, cc * CH, cr * CH, CH + 0.6, CH + 0.6);
    }
    return budget;
  }
  // 物理碰撞區域（Debug）：只畫實心格的外框
  drawPhysics(ctx, v) {
    const cs = C.CELL, c0 = Math.max(0, Math.floor(v.x0 / cs)), c1 = Math.min(C.COLS - 1, Math.floor(v.x1 / cs));
    const r0 = Math.max(0, Math.floor(v.y0 / cs)), r1 = Math.min(C.ROWS - 1, Math.floor(v.y1 / cs));
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(80,255,160,.45)'; ctx.beginPath();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * C.COLS + c; if (!this.mat[i]) continue;
      if (!this.solidCell(c, r - 1)) { ctx.moveTo(c * cs, r * cs); ctx.lineTo(c * cs + cs, r * cs); }
      if (!this.solidCell(c - 1, r)) { ctx.moveTo(c * cs, r * cs); ctx.lineTo(c * cs, r * cs + cs); }
      if (!this.solidCell(c + 1, r)) { ctx.moveTo(c * cs + cs, r * cs); ctx.lineTo(c * cs + cs, r * cs + cs); }
    }
    ctx.stroke();
  }
}

// ---------- 街景道具：路燈、電線桿（有電線）、車輛 ----------
class Props {
  constructor(g) { this.g = g; this.list = []; }
  generate(world) {
    const gy = world.groundY; this.list = [];
    for (const c of [36, 80, 118, 167, 213, 252, 304, 338, 386]) this.list.push({ t: 'lamp', x: c * 16 + 8, y: gy, h: 150, ang: 0, av: 0, state: 0, dir: c < 200 ? 1 : -1 });
    const poles = [172, 199];
    for (const c of poles) this.list.push({ t: 'pole', x: c * 16 + 8, y: gy, h: 232, ang: 0, av: 0, state: 0, spark: 0 });
    this.wires = [[this.list.length - 2, this.list.length - 1]];
    const cars = [[36, '#7d1b22', 1], [164.5, '#c9a227', 1], [212.5, '#d8d5cf', -1], [303, '#1f3c5c', -1], [383, '#3a3a40', 1]];
    for (const [c, col, f] of cars) this.list.push({ t: 'car', x: c * 16, y: gy, w: 104, h: 40, vx: 0, vy: 0, ang: 0, av: 0, state: 0, dent: 0, col, f, owner: null, smoke: 0 });
  }
  box(p) {
    if (p.t === 'car') return { x: p.x - p.w / 2, y: p.y - p.h, w: p.w, h: p.h };
    if (p.state) return null;
    return { x: p.x - 7, y: p.y - p.h, w: 14, h: p.h };
  }
  knock(p, vx, vy, power, tier, owner, hx, hy) {
    const g = this.g;
    if (p.t === 'car') {
      if (power < 260) return;
      p.vx = clamp(p.vx + sgn(vx || 1) * Math.min(1500, power * 0.75), -C.MAX_KB, C.MAX_KB); p.vy = Math.min(p.vy, -Math.min(950, 160 + power * 0.4) + Math.max(0, vy) * 0.3);
      p.state = 1; p.av = sgn(p.vx) * rnd(3, 9) * Math.min(1, power / 1200); p.owner = owner; p.dent = Math.min(1, p.dent + power * 0.00035);
      g.sfx.metal(); g.sfx.glass();
      for (let k = 0; k < 8; k++) g.particles.spawn(P.GLASS, hx, hy, rnd(-200, 200) + vx * 0.2, rnd(-260, 0), rnd(0.6, 1.3), rnd(2, 4), '#cfe8ff');
      for (let k = 0; k < 10; k++) g.particles.spawn(P.SPARK, hx, hy, rnd(-400, 400), rnd(-400, 100), rnd(0.15, 0.35), 2, '#ffd27a');
      return;
    }
    if (p.state !== 0 || power < 200) return;
    p.state = 1; p.av = sgn(vx || (hx - p.x) || 1) * (0.8 + Math.min(3, power / 700));
    g.sfx.metal();
    for (let k = 0; k < 10; k++) g.particles.spawn(P.SPARK, hx, hy, rnd(-300, 300), rnd(-300, 100), rnd(0.15, 0.4), 2, '#ffe08a');
    if (p.t === 'lamp') for (let k = 0; k < 6; k++) g.particles.spawn(P.GLASS, p.x, p.y - p.h, rnd(-150, 150), rnd(-150, 0), rnd(0.6, 1.2), 3, '#fff3c4');
    if (p.t === 'pole') { p.spark = 3; g.sfx.zap(); }
  }
  impactRect(r, vx, vy, power, tier, owner) {
    for (const p of this.list) { const b = this.box(p); if (b && overlap(b, r)) this.knock(p, vx, vy, power, tier, owner, clamp(r.x + r.w / 2, b.x, b.x + b.w), clamp(r.y + r.h / 2, b.y, b.y + b.h)); }
  }
  impactCircle(x, y, rad, power, tier, owner) {
    for (const p of this.list) {
      const b = this.box(p); if (!b) continue;
      const nx = clamp(x, b.x, b.x + b.w), ny = clamp(y, b.y, b.y + b.h), d = Math.hypot(nx - x, ny - y);
      if (d < rad) { const f = 1 - d / rad, dx = (b.x + b.w / 2) - x; this.knock(p, sgn(dx || 1) * power, -power * 0.5, power * (0.4 + 0.6 * f), tier, owner, nx, ny); }
    }
  }
  update(dt) {
    const g = this.g, w = g.world;
    for (const p of this.list) {
      if (p.t !== 'car') {
        if (p.state === 1) {
          p.av += Math.sin(p.ang || sgn(p.av) * 0.05) * 7 * dt; p.ang += p.av * dt;
          if (Math.abs(p.ang) >= 1.5) {
            p.ang = sgn(p.ang) * 1.5; p.state = 2;
            const tx = p.x + Math.sin(p.ang) * p.h;
            for (let k = 0; k < 8; k++) g.particles.spawn(P.DUST, tx + rnd(-30, 30), p.y - 6, rnd(-60, 60), rnd(-50, -10), rnd(0.6, 1.2), 10, '#5d5853', { s2: 30 });
            g.sfx.crack(0.5);
          }
        }
        if (p.spark > 0) {
          p.spark -= dt;
          if (Math.random() < dt * 14) {
            const tx = p.x + Math.sin(p.ang) * (p.h - 14), ty = p.y - Math.cos(p.ang) * (p.h - 14);
            for (let k = 0; k < 4; k++) g.particles.spawn(P.SPARK, tx, ty, rnd(-260, 260), rnd(-260, 60), rnd(0.1, 0.3), 1.6, '#9fdcff');
            if (Math.random() < 0.3) g.sfx.zap();
          }
        }
        continue;
      }
      if (p.state === 1) {
        p.vy = Math.min(p.vy + C.GRAVITY * dt, 2200); p.ang += p.av * dt;
        const nx = p.x + p.vx * dt;
        if (w.solidAt(nx + sgn(p.vx) * p.w * 0.45, p.y - p.h * 0.5)) { p.vx *= -0.3; p.av *= -0.5; g.sfx.metal(); } else p.x = nx;
        const ny = p.y + p.vy * dt;
        if (p.vy > 0 && (w.solidAt(p.x - p.w * 0.3, ny) || w.solidAt(p.x + p.w * 0.3, ny))) {
          p.y = Math.floor(ny / C.CELL) * C.CELL;
          while (w.solidAt(p.x, p.y - 1) && p.y > 0) p.y -= C.CELL;
          if (p.vy > 500) {
            p.dent = Math.min(1, p.dent + p.vy * 0.0002); g.sfx.metal();
            for (let k = 0; k < 6; k++) g.particles.spawn(P.SPARK, p.x + rnd(-40, 40), p.y, rnd(-300, 300), rnd(-200, 0), rnd(0.1, 0.3), 2, '#ffd27a');
            for (let k = 0; k < 5; k++) g.particles.spawn(P.DUST, p.x + rnd(-40, 40), p.y - 4, rnd(-80, 80), rnd(-40, 0), rnd(0.6, 1.1), 12, '#5d5853', { s2: 32 });
            p.vy *= -0.28; p.vx *= 0.6; p.av *= 0.5;
          } else {
            p.vy = 0; p.vx *= 0.5;
            const tgt = Math.abs(Math.sin(p.ang / 2)) > 0.7 ? Math.PI * sgn(p.ang) : 0; p.ang = lerp(p.ang, tgt, 0.3);
            if (Math.abs(p.vx) < 30 && Math.abs(p.ang - tgt) < 0.05) { p.ang = tgt; p.state = 2; p.vx = 0; p.av = 0; }
          }
        } else p.y = ny;
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 420) for (const f of g.fighters) if (f !== p.owner && f.invuln <= 0 && f.state !== 'ko' && overlap(this.box(p), f.hurtbox()) && !(p.hitF === f)) { p.hitF = f; f.takeDebris({ x: p.x, y: p.y - 20, vx: p.vx, vy: p.vy, w: 100, h: 40, tier: 2, kind: 1, prop: true }, sp); }
        if (p.y > w.H) p.state = 2;
      }
      if (p.dent > 0.45 && Math.random() < dt * 3) g.particles.spawn(P.SMOKE, p.x + rnd(-30, 30), p.y - p.h, rnd(-10, 10), rnd(-60, -30), rnd(1.5, 2.5), 10, '#2a2a2e', { s2: 36 });
    }
  }
  drawBack(ctx, v) {
    for (const [a, b] of this.wires) {
      const A = this.list[a], B = this.list[b];
      const ax = A.x + Math.sin(A.ang) * (A.h - 14), ay = A.y - Math.cos(A.ang) * (A.h - 14), bx = B.x + Math.sin(B.ang) * (B.h - 14), by = B.y - Math.cos(B.ang) * (B.h - 14);
      ctx.strokeStyle = '#08080a'; ctx.lineWidth = 1.6;
      if (A.state === 0 && B.state === 0) {
        for (const o of [-18, 18]) { ctx.beginPath(); ctx.moveTo(ax + o, ay); ctx.quadraticCurveTo((ax + bx) / 2 + o, (ay + by) / 2 + 46, bx + o, by); ctx.stroke(); }
      } else {
        const t = this.g.time;
        for (const [px, py, s] of [[ax, ay, 1], [bx, by, -1]]) { ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + s * 30, py + 40, px + s * 10 + Math.sin(t * 3 + s) * 8, py + 90); ctx.stroke(); }
      }
    }
    for (const p of this.list) {
      if (p.t === 'car' || p.x < v.x0 - 300 || p.x > v.x1 + 300) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
      if (p.t === 'lamp') {
        ctx.fillStyle = '#18191e'; ctx.fillRect(-3, -p.h, 6, p.h); ctx.fillRect(-6, -8, 12, 8);
        ctx.strokeStyle = '#18191e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, -p.h + 2); ctx.quadraticCurveTo(0, -p.h - 10, 24 * p.dir, -p.h - 6); ctx.stroke();
        ctx.fillStyle = p.state ? '#2a2a2a' : '#ffe9b0'; ctx.fillRect(24 * p.dir - 9, -p.h - 6, 18, 5);
      } else {
        ctx.fillStyle = '#2b241f'; ctx.fillRect(-4, -p.h, 8, p.h); ctx.fillRect(-26, -p.h + 12, 52, 4);
        ctx.fillStyle = '#9aa0a8'; for (const o of [-20, -6, 6, 20]) ctx.fillRect(o - 1.5, -p.h + 7, 3, 5);
      }
      ctx.restore();
    }
  }
  drawLights(ctx, v, spr) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      if (p.t !== 'lamp' || p.state || p.x < v.x0 - 300 || p.x > v.x1 + 300) continue;
      const hx = p.x + 24 * p.dir, hy = p.y - p.h - 2;
      ctx.globalAlpha = 0.5 + 0.05 * Math.sin(this.g.time * 9 + p.x);
      ctx.drawImage(spr, hx - 60, hy - 40, 120, 80);
      const gr = ctx.createLinearGradient(hx, hy, hx, p.y);
      gr.addColorStop(0, 'rgba(255,220,150,.16)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(hx - 8, hy); ctx.lineTo(hx + 8, hy); ctx.lineTo(hx + 70, p.y); ctx.lineTo(hx - 70, p.y); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCars(ctx, v, mono) {
    for (const p of this.list) {
      if (p.t !== 'car' || p.x < v.x0 - 200 || p.x > v.x1 + 200) continue;
      const w = p.w, d = p.dent, roof = 20 * (1 - d * 0.55);
      ctx.save(); ctx.translate(p.x, p.y - p.h / 2); ctx.rotate(p.ang); ctx.scale(p.f, 1);
      ctx.fillStyle = mono || '#0b0b0d';
      for (const wx of [-w * 0.3, w * 0.3]) { ctx.beginPath(); ctx.arc(wx, p.h / 2 - 8, 9, 0, 6.29); ctx.fill(); }
      ctx.fillStyle = mono || shade(p.col, 1 - d * 0.35);
      ctx.beginPath();
      ctx.moveTo(-w / 2, p.h / 2 - 10); ctx.lineTo(-w / 2 + 2, -2 + d * 4); ctx.lineTo(-w * 0.26, -4 + d * 6);
      ctx.lineTo(-w * 0.16, -4 - roof); ctx.lineTo(w * 0.14 - d * 8, -4 - roof + d * 6); ctx.lineTo(w * 0.27, -4);
      ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2, p.h / 2 - 10); ctx.closePath(); ctx.fill();
      if (!mono) {
        ctx.strokeStyle = '#060607'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = d > 0.3 ? '#15181d' : 'rgba(130,170,210,.55)';
        ctx.beginPath(); ctx.moveTo(-w * 0.22, -6); ctx.lineTo(-w * 0.14, -2 - roof); ctx.lineTo(w * 0.12 - d * 8, -2 - roof + d * 6); ctx.lineTo(w * 0.22, -6); ctx.fill();
        ctx.fillStyle = '#ffeaa0'; ctx.fillRect(w / 2 - 6, 2, 6, 5); ctx.fillStyle = '#c81e28'; ctx.fillRect(-w / 2, 2, 5, 5);
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(-w / 2 + 4, -1 + d * 4, w - 8, 2);
      }
      ctx.restore();
    }
  }
}
