// 材質引擎：世界由一格一格的材質組成，粉末會堆、液體會流、氣體會飄，碰到對的東西就起反應。
// 重力可以朝四個方向（倒頭界往上、404 界會輪流轉），所以「下」一律用 (gx, gy) 表示。
import { rng } from "./rng.js";
export const CELL = 2; // 一格材質＝2×2 世界像素

export class Cells {
  constructor(db, w, h, seed = 1) {
    this.db = db; this.w = w; this.h = h; this.m = new Uint8Array(w * h); this.life = new Uint8Array(w * h); this.stamp = new Uint8Array(w * h);
    this.bg = new Uint8Array(w * h); // 背景牆：低 7 位是材質，最高位＝亮（建築物），否則是洞穴暗牆
    this.t = 0; this.r = rng(seed); this.reacted = []; this.edge = db.matId.bedrock;
  }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? this.edge : this.m[y * this.w + x]; }
  set(x, y, v) {
    if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) return false;
    const i = y * this.w + x, M = this.db.M; this.m[i] = v; this.life[i] = M.life1[v] ? M.life0[v] + this.r() * (M.life1[v] - M.life0[v]) : 0; return true;
  }
  put(i, v) { const M = this.db.M; this.m[i] = v; this.life[i] = M.life1[v] ? M.life0[v] + this.r() * (M.life1[v] - M.life0[v]) : 0; }
  // 在 (x,y) 附近的空位撒 n 格
  scatter(x, y, v, n, spread = 4) {
    const M = this.db.M; let left = n;
    for (let t = 0; t < n * 6 && left > 0; t++) {
      const s = spread + t * 0.15, px = Math.round(x + (this.r() - 0.5) * 2 * s), py = Math.round(y + (this.r() - 0.5) * 2 * s), st = M.state[this.get(px, py)];
      if (st === 0 || st === 4) { if (this.set(px, py, v)) left--; }
    }
    return n - left;
  }
  dig(x, y, r, to = 0) {
    let n = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) { const c = this.get(x + i, y + j); if (c !== this.edge && c && this.set(x + i, y + j, to)) n++; }
    return n;
  }
  // 筆刷：連邊框以外的什麼都蓋過去
  dig2(x, y, r, to) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1 && this.get(x + i, y + j) !== this.edge) this.set(x + i, y + j, to); }
  count(x, y, r, v) { let n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (this.get(x + i, y + j) === v) n++; return n; }

  // 只算 [x0,x1)×[y0,y1) 這一塊：沒人看的地方會暫停（觀測者定律）
  step(x0, y0, x1, y1, gx, gy) {
    x0 = Math.max(1, x0 | 0); y0 = Math.max(1, y0 | 0); x1 = Math.min(this.w - 1, x1 | 0); y1 = Math.min(this.h - 1, y1 | 0);
    const { m, life, stamp, w, r } = this, { M } = this.db, T = this.t = this.t % 250 + 1;
    const D = gy * w + gx, S = gx ? w : 1, flip = T & 1;
    const swap = (i, j) => { const a = m[i], b = life[i]; m[i] = m[j]; life[i] = life[j]; m[j] = a; life[j] = b; stamp[i] = stamp[j] = T; };
    const near = [1, -1, w, -w];
    const yDir = gy > 0 ? -1 : 1, xDir = gx > 0 ? -1 : gx < 0 ? 1 : flip ? 1 : -1;
    for (let yy = 0, ny = y1 - y0; yy < ny; yy++) {
      const y = yDir < 0 ? y1 - 1 - yy : y0 + yy;
      for (let xx = 0, nx = x1 - x0; xx < nx; xx++) {
        const x = xDir < 0 ? x1 - 1 - xx : x0 + xx, i = y * w + x, c = m[i];
        if (!c || stamp[i] === T) continue;
        const st = M.state[c];
        // 深水裡面的水：四周都一樣就不用算，省很多力氣
        if (st === 3 && m[i + D] === c && m[i + S] === c && m[i - S] === c && ((i + T) & 7)) continue;
        // 1. 壽命
        if (M.life1[c]) { if (life[i] <= 1) { this.put(i, M.decay[c]); stamp[i] = T; continue; } life[i]--; }
        else if (M.evap[c] && r() < M.evap[c] && !m[i - D]) { m[i] = 0; continue; }
        // 2. 反應：每次只看一個鄰居
        const rx = M.react[c];
        if (rx && (st !== 1 || ((i + T) & 3) === 0)) {
          const j = i + near[r() * 4 | 0], q = rx[m[j]];
          if (q && r() < q.p) { this.put(i, q.a); this.put(j, q.b); stamp[i] = stamp[j] = T; if (this.reacted.length < 40) this.reacted.push(q.index, j % w, j / w | 0); continue; }
        }
        // 3. 生長
        const gr = M.grow[c];
        if (gr && ((i + T) & 7) === 0) for (const g of gr) {
          if (r() >= g.p * 8) continue;
          const px = x + Math.round((r() - 0.5) * 2 * g.r), py = y + Math.round((r() - 0.5) * 2 * g.r);
          if (this.get(px, py) !== g.on) continue;
          if (g.exposed && M.state[this.get(px - gx, py - gy)] !== 0) continue;
          if (g.max !== undefined && this.count(px, py, 3, g.to) > g.max) continue;
          if (g.near && !this.count(px, py, g.nearR ?? 3, g.near)) continue;
          if (this.set(px, py, g.to)) stamp[py * w + px] = T;
        }
        if (st === 1) continue;
        // 4. 移動
        if (st === 2) {
          const can = j => { const b = M.state[m[j]]; return b === 0 || b === 4 || (b === 3 && M.dens[m[j]] < M.dens[c]); };
          if (can(i + D)) swap(i, i + D);
          else { const s = r() < 0.5 ? S : -S; if (can(i + s) && can(i + D + s)) swap(i, i + D + s); else if (can(i - s) && can(i + D - s)) swap(i, i + D - s); }
        } else if (st === 3) {
          const can = j => { const b = M.state[m[j]]; return b === 0 || b === 4 || (b === 3 && m[j] !== c && M.dens[m[j]] < M.dens[c] && r() < 0.5); };
          if (can(i + D)) { swap(i, i + D); continue; }
          const s = r() < 0.5 ? S : -S;
          if (can(i + D + s)) swap(i, i + D + s); else if (can(i + D - s)) swap(i, i + D - s);
          else for (const q of [s, -s]) { let j = i, k = 0; while (k < M.spread[c] && !m[j + q]) { j += q; k++; if (can(j + D)) break; } if (k) { swap(i, j); break; } }
        } else if (st === 4) {
          const can = j => M.state[m[j]] === 0;
          if (M.dens[c] === 0) { if (r() < 0.35) { const j = i + near[r() * 4 | 0]; if (can(j)) swap(i, j); } continue; }
          const s = r() < 0.5 ? S : -S, k = r();
          if (k < 0.6 && can(i - D)) swap(i, i - D); else if (k < 0.85 && can(i - D + s)) swap(i, i - D + s); else if (can(i + s)) swap(i, i + s);
        }
      }
    }
  }
}
