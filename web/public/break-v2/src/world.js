'use strict';
// =====================================================================
// 可破壞與安全再生城市世界（支援局部破裂、貫穿、支撐倒塌、安全再生）
// =====================================================================
const MAT = { AIR: 0, CONCRETE: 1, BRICK: 2, GLASS: 3, STEEL: 4, GROUND: 5, BEDROCK: 6 };
const MAT_DEF = [
  null,
  { name: '混凝土', hp: 88, tough: 440, absorb: 115, col: '#4a4e5c', rim: '#6b7185', deb: '#7b8091' },
  { name: '磚牆', hp: 62, tough: 320, absorb: 85, col: '#6d3932', rim: '#924f44', deb: '#985549' },
  { name: '玻璃', hp: 6, tough: 60, absorb: 18, col: '#4d7da8', rim: '#a8dcff', deb: '#bce4ff' },
  { name: '鋼骨', hp: 185, tough: 760, absorb: 195, col: '#313744', rim: '#6c768c', deb: '#7f899e' },
  { name: '柏油', hp: 120, tough: 580, absorb: 150, col: '#24232a', rim: '#3c3a46', deb: '#45434f' },
  { name: '岩盤', hp: 1e9, tough: 1e9, absorb: 1e9, col: '#111017', rim: '#1d1b26', deb: '#222' },
];

class World {
  constructor(g) {
    this.g = g;
    const D = g.tune.destruction;
    this.cell = D.cell;
    this.cols = D.cols;
    this.rows = D.rows;
    this.groundRow = D.groundRow;
    this.W = this.cols * this.cell;
    this.H = this.rows * this.cell;
    this.groundY = this.groundRow * this.cell;
    const N = this.cols * this.rows;
    this.mat = new Uint8Array(N);
    this.hp = new Float32Array(N);
    this.maxHp = new Float32Array(N);
    this.bid = new Uint16Array(N);
    this.oneWay = new Uint8Array(N);
    this.origMat = new Uint8Array(N);
    this.origBid = new Uint16Array(N);
    this.origOneWay = new Uint8Array(N);
    this.pending = new Map();
    this.buildingShake = new Map();
    this.buildings = [];
    this.destroyedTotal = 0;
    this.collapses = 0;
    this.regenClock = 0;
  }
  inside(c, r) { return c >= 0 && c < this.cols && r >= 0 && r < this.rows; }
  idx(c, r) { return r * this.cols + c; }
  place(c, r, m, bid = 0, oneWay = 0) {
    if (!this.inside(c, r)) return;
    const i = this.idx(c, r);
    this.mat[i] = m;
    const d = MAT_DEF[m];
    this.hp[i] = d ? d.hp : 0;
    this.maxHp[i] = d ? d.hp : 0;
    this.bid[i] = bid;
    this.oneWay[i] = oneWay;
  }
  solidCell(c, r) {
    if (c < 0 || c >= this.cols || r >= this.rows) return true;
    if (r < 0) return false;
    return this.mat[r * this.cols + c] !== 0;
  }
  solidAt(x, y) {
    return this.solidCell(Math.floor(x / this.cell), Math.floor(y / this.cell));
  }
  matAt(x, y) {
    const c = Math.floor(x / this.cell), r = Math.floor(y / this.cell);
    return this.inside(c, r) ? this.mat[r * this.cols + c] : 0;
  }
  surfaceY(x, fromY = 0) {
    const c = clamp(Math.floor(x / this.cell), 0, this.cols - 1);
    const r0 = clamp(Math.floor(fromY / this.cell), 0, this.rows - 1);
    for (let r = r0; r < this.rows; r++) {
      if (this.mat[r * this.cols + c]) return r * this.cell;
    }
    return this.groundY;
  }
  generate(seed = 2026) {
    const R = seeded(seed);
    this.mat.fill(0); this.hp.fill(0); this.maxHp.fill(0); this.bid.fill(0); this.oneWay.fill(0);
    this.pending.clear();
    this.buildingShake.clear();
    this.buildings = [];
    this.destroyedTotal = 0;
    this.collapses = 0;
    this.regenClock = 0;

    // 地面層與岩盤
    for (let c = 0; c < this.cols; c++) {
      for (let r = this.groundRow; r < this.rows; r++) {
        this.place(c, r, r <= this.groundRow + 2 ? MAT.GROUND : MAT.BEDROCK);
      }
    }

    // 在整條街建立密集多棟可破壞高樓（保留中央起手交鋒空間，兩側緊貼起手點就能撞牆、連續貫穿多棟建築！）
    const layouts = [
      { c0: 10,  w: 16, storeys: 6, style: 'office' },
      { c0: 30,  w: 14, storeys: 5, style: 'brick' },
      { c0: 48,  w: 18, storeys: 7, style: 'office' },
      { c0: 70,  w: 14, storeys: 4, style: 'brick' },
      { c0: 88,  w: 18, storeys: 8, style: 'office' },
      { c0: 110, w: 14, storeys: 5, style: 'brick' },
      { c0: 128, w: 16, storeys: 6, style: 'office' },
      { c0: 148, w: 14, storeys: 5, style: 'brick' },
      // 中央開闊交鋒區 c = 162..200（兩位角色生在 172 與 190，身後僅 ~160px 就有高樓與掩體牆）
      { c0: 200, w: 14, storeys: 5, style: 'brick' },
      { c0: 218, w: 16, storeys: 6, style: 'office' },
      { c0: 238, w: 14, storeys: 5, style: 'brick' },
      { c0: 256, w: 18, storeys: 8, style: 'office' },
      { c0: 278, w: 14, storeys: 4, style: 'brick' },
      { c0: 296, w: 18, storeys: 7, style: 'office' },
      { c0: 318, w: 14, storeys: 5, style: 'brick' },
      { c0: 336, w: 16, storeys: 6, style: 'office' },
    ];
    const storeyH = 7;
    let id = 0;
    for (const L of layouts) {
      id++;
      const c0 = L.c0, c1 = L.c0 + L.w - 1;
      const top = this.groundRow - L.storeys * storeyH;
      const wallM = L.style === 'brick' ? MAT.BRICK : MAT.CONCRETE;
      const b = { id, c0, c1, top, bot: this.groundRow - 1, storeys: [], collapsedFrom: 1e9, dirty: false };
      const midCol = Math.floor((c0 + c1) / 2);
      for (let s = 0; s < L.storeys; s++) {
        const floorR = this.groundRow - s * storeyH - 1;
        const ceilR = this.groundRow - (s + 1) * storeyH;
        b.storeys.push({ ceilR, floorR, origSupport: 0 });
        for (let r = ceilR; r <= floorR; r++) {
          for (let c = c0; c <= c1; c++) {
            const edge = c === c0 || c === c1;
            const innerWall = L.w >= 16 && c === midCol && r > ceilR && (r < floorR - 1 || s > 0);
            const pillar = (c - c0) % 5 === 0 && !edge;
            if (r === ceilR) {
              // 樓板與屋頂都是單向（往上可穿、往下可站、蹲下可掉；被打飛照樣撞碎）
              this.place(c, r, MAT.CONCRETE, id, 1);
            } else if (edge) {
              const isWin = r > ceilR + 1 && r < floorR && (s > 0 && R() < 0.38);
              // 一樓外牆下半段是「門」（oneWay 2）：走路直接穿過進出，被打飛撞上照樣是牆、照樣撞碎
              const door = s === 0 && r >= floorR - 5;
              this.place(c, r, isWin ? MAT.GLASS : wallM, id, door ? 2 : 0);
            } else if (innerWall) {
              // 建築內部隔間牆：走路穿過（oneWay 2），被打飛時是一層層撞穿的牆
              this.place(c, r, s % 2 === 0 ? MAT.CONCRETE : MAT.BRICK, id, 2);
            } else if (pillar && s < 3) {
              this.place(c, r, MAT.STEEL, id, 2);
            }
          }
        }
        // 統計該層支撐格數（左右外牆＋內部隔間牆＋鋼柱）
        let sup = 0;
        for (let c = c0; c <= c1; c++) {
          const m = this.mat[this.idx(c, floorR)];
          if (m && m !== MAT.GLASS) sup++;
        }
        b.storeys[b.storeys.length - 1].origSupport = Math.max(2, sup);
      }
      this.buildings.push(b);
    }

    // 街道可破壞掩體矮牆、巷弄立柱與廣場兩側水泥斷牆（提供更多撞牆反彈與碎裂目標）
    const streetWalls = [
      { c0: 27, w: 2, h: 5, m: MAT.BRICK },
      { c0: 45, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 67, w: 2, h: 5, m: MAT.BRICK },
      { c0: 85, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 107, w: 2, h: 5, m: MAT.BRICK },
      { c0: 125, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 145, w: 2, h: 5, m: MAT.BRICK },
      // 中央交鋒區邊緣矮牆（不擋起手 172／190，略退幾步就能撞牆）
      { c0: 164, w: 2, h: 5, m: MAT.CONCRETE },
      { c0: 196, w: 2, h: 5, m: MAT.CONCRETE },
      { c0: 215, w: 2, h: 5, m: MAT.BRICK },
      { c0: 235, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 253, w: 2, h: 5, m: MAT.BRICK },
      { c0: 275, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 293, w: 2, h: 5, m: MAT.BRICK },
      { c0: 315, w: 2, h: 6, m: MAT.CONCRETE },
      { c0: 333, w: 2, h: 5, m: MAT.BRICK },
    ];
    for (const sw of streetWalls) {
      for (let r = this.groundRow - sw.h; r < this.groundRow; r++) {
        for (let c = sw.c0; c < sw.c0 + sw.w; c++) {
          this.place(c, r, sw.m, 0, 0);
        }
      }
    }

    // 高空連通道（單向天橋，連結相鄰高樓，可供空中追擊踏點或一拳打斷）
    const bridges = [
      { c0: 66, c1: 69, r: this.groundRow - 14 },
      { c0: 106, c1: 109, r: this.groundRow - 21 },
      { c0: 144, c1: 147, r: this.groundRow - 14 },
      { c0: 214, c1: 217, r: this.groundRow - 14 },
      { c0: 252, c1: 255, r: this.groundRow - 21 },
      { c0: 292, c1: 295, r: this.groundRow - 14 },
    ];
    for (const br of bridges) {
      for (let c = br.c0; c <= br.c1; c++) {
        this.place(c, br.r, MAT.STEEL, 0, 1);
      }
    }

    this.origMat.set(this.mat);
    this.origBid.set(this.bid);
    this.origOneWay.set(this.oneWay);
  }

  destroyCell(c, r, o = {}) {
    if (!this.inside(c, r)) return false;
    const i = this.idx(c, r), m = this.mat[i];
    if (!m || m === MAT.BEDROCK) return false;
    const bid = this.bid[i];
    this.mat[i] = 0; this.hp[i] = 0; this.oneWay[i] = 0;
    this.destroyedTotal++;
    if (this.origMat[i]) {
      this.pending.set(i, this.g.time + this.g.tune.destruction.regenDelaySec);
    }
    if (bid > 0 && this.buildings[bid - 1]) {
      // 拆樓的成就感：這棟樓只要還在挨打就不長回來，安靜 regenDelaySec 秒後才從底部慢慢長
      const b = this.buildings[bid - 1];
      b.quietUntil = Math.max(b.quietUntil || 0, this.g.time + this.g.tune.destruction.regenDelaySec);
      b.dirty = true;
      this.shakeBuilding(bid, 5.5, 0.22);
    }
    this.g.onCellDestroyed(c, r, m, o);
    return true;
  }

  shakeBuilding(bid, amp = 5, dur = 0.20) {
    if (!bid) return;
    const cur = this.buildingShake.get(bid);
    if (!cur || amp >= cur.amp * 0.8) {
      this.buildingShake.set(bid, { t: Math.max(cur ? cur.t : 0, dur), max: dur, amp: Math.min(9, Math.max(cur ? cur.amp : 0, amp)) });
    }
  }

  damageCircle(cx, cy, rad, power, o = {}) {
    const cs = this.cell;
    const c0 = clamp(Math.floor((cx - rad) / cs), 0, this.cols - 1);
    const c1 = clamp(Math.floor((cx + rad) / cs), 0, this.cols - 1);
    const r0 = clamp(Math.floor((cy - rad) / cs), 0, this.rows - 1);
    const r1 = clamp(Math.floor((cy + rad) / cs), 0, this.rows - 1);
    let broken = 0;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = this.idx(c, r), m = this.mat[i];
        if (!m || m === MAT.BEDROCK) continue;
        const x = (c + 0.5) * cs, y = (r + 0.5) * cs;
        const d = Math.hypot(x - cx, y - cy);
        if (d > rad) continue;
        const falloff = 1 - (d / rad) * 0.65;
        const dmg = power * falloff;
        if (dmg <= 0) continue;
        this.hp[i] -= dmg;
        if (this.hp[i] <= 0) {
          if (this.destroyCell(c, r, { ...o, fromX: cx, fromY: cy, power })) broken++;
        }
      }
    }
    return broken;
  }

  impactCells(cells, speed, mult = 1, o = {}) {
    let absorb = 0, destroyed = 0, touched = 0;
    for (const i of cells) {
      if (i < 0) continue;
      const m = this.mat[i];
      if (!m || m === MAT.BEDROCK) continue;
      const def = MAT_DEF[m];
      touched++;
      const over = Math.max(0, speed - def.tough * 0.65);
      const dmg = over * 0.24 * mult;
      if (dmg <= 0) continue;
      this.hp[i] -= dmg;
      if (this.hp[i] <= 0) {
        const c = i % this.cols, r = (i / this.cols) | 0;
        if (this.destroyCell(c, r, o)) {
          destroyed++;
          absorb += def.absorb * 0.45;
        }
      }
    }
    return { absorb, destroyed, touched };
  }

  crater(x, y, speed, mult = 1) {
    const p = clamp((speed - 650) / 1600, 0.2, 1.4);
    const rad = 34 + p * 74 * Math.min(1.6, mult);
    const power = (140 + p * 340) * mult;
    return this.damageCircle(x, y + 6, rad, power, { dirY: 1 });
  }

  // 結構支撐檢查：某層承重剩不到 collapseSupportRatio → 以上整段連鎖倒塌
  updateStructure() {
    const ratio = this.g.tune.destruction.collapseSupportRatio;
    for (const b of this.buildings) {
      if (!b.dirty) continue;
      b.dirty = false;
      for (const st of b.storeys) {
        if (st.ceilR >= b.collapsedFrom) continue;
        let alive = 0;
        for (let c = b.c0; c <= b.c1; c++) {
          const m = this.mat[this.idx(c, st.floorR)];
          if (m && m !== MAT.GLASS) alive++;
        }
        if (alive / st.origSupport < ratio) {
          b.collapsedFrom = st.ceilR;
          let count = 0;
          for (let r = b.top; r <= st.floorR; r++) {
            for (let c = b.c0; c <= b.c1; c++) {
              if (this.mat[this.idx(c, r)] && this.destroyCell(c, r, { collapse: true, power: 500 })) count++;
            }
          }
          if (count > 8) {
            // 整棟倒塌：多躺 collapseRegenExtraSec 秒，讓廢墟留在場上當戰場
            b.quietUntil = Math.max(b.quietUntil || 0, this.g.time + this.g.tune.destruction.regenDelaySec + (this.g.tune.destruction.collapseRegenExtraSec || 0));
            this.collapses++;
            this.g.onCollapse(b, count);
          }
          break;
        }
      }
    }
  }

  // 安全再生：逐步重建被破壞建築，重建前必查角色位置避免卡死
  updateRegen(dt) {
    for (const [bid, st] of this.buildingShake) {
      st.t -= dt;
      if (st.t <= 0) this.buildingShake.delete(bid);
    }
    if (this.g.finalOverdriveActive) {
      if (this.pending.size) this.pending.clear();
      return;
    }
    if (!this.pending.size) return;
    this.regenClock -= dt;
    if (this.regenClock > 0) return;
    const D = this.g.tune.destruction;
    this.regenClock = D.regenStepSec;
    let budget = D.regenBudget;
    const sorted = [...this.pending.entries()].sort((a, b) => b[0] - a[0]); // 由下往上長回來
    for (const [i, readyAt] of sorted) {
      if (this.g.time < readyAt) continue;
      const qb = this.origBid[i] > 0 ? this.buildings[this.origBid[i] - 1] : null;
      if (qb && this.g.time < (qb.quietUntil || 0)) continue;
      const c = i % this.cols, r = (i / this.cols) | 0;
      if (this.cellOccupied(c, r)) continue;
      this.place(c, r, this.origMat[i], this.origBid[i], this.origOneWay[i]);
      this.g.stage?.restore(c * this.cell, r * this.cell, this.cell);
      this.pending.delete(i);
      const bid = this.origBid[i];
      if (bid > 0 && this.buildings[bid - 1]) {
        const b = this.buildings[bid - 1];
        let anyLeft = false;
        for (const k of this.pending.keys()) if (this.origBid[k] === bid) { anyLeft = true; break; }
        if (!anyLeft) { b.collapsedFrom = 1e9; b.dirty = false; }
      }
      if (--budget <= 0) break;
    }
  }

  cellOccupied(c, r) {
    const box = { x: c * this.cell - 4, y: r * this.cell - 4, w: this.cell + 8, h: this.cell + 8 };
    for (const f of this.g.fighters) {
      if (overlap(box, f.body())) return true;
    }
    return false;
  }

  // 給 Combat Director 與地葬之王查詢最近牆體方向
  findNearestWall(x, y, maxDist = 520) {
    const r = clamp(Math.floor((y - 44) / this.cell), 0, this.groundRow - 1);
    const c0 = clamp(Math.floor(x / this.cell), 0, this.cols - 1);
    const span = Math.ceil(maxDist / this.cell);
    let best = null;
    for (let d = 2; d <= span; d++) {
      for (const dir of [-1, 1]) {
        const c = c0 + dir * d;
        if (!this.inside(c, r)) continue;
        const m = this.mat[this.idx(c, r)];
        if (m && m !== MAT.GLASS && this.oneWay[this.idx(c, r)] !== 1) {
          best = { dir, x: c * this.cell, dist: d * this.cell };
          return best;
        }
      }
    }
    return best;
  }
}
