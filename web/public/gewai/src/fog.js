// 迷霧：把世界切成 32 像素的小塊，記住哪幾塊看過了。純資料，不碰畫面。
export const TILE = 32;
export class Fog {
  constructor(pw, ph, packed) { this.w = Math.ceil(pw / TILE); this.h = Math.ceil(ph / TILE); this.a = new Uint8Array(this.w * this.h); this.n = 0; if (packed) this.unpack(packed); }
  at(x, y) { const i = x / TILE | 0, j = y / TILE | 0; return i >= 0 && j >= 0 && i < this.w && j < this.h && this.a[j * this.w + i] === 1; }
  tile(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.a[j * this.w + i]; }
  reveal(x, y, r) { // 回傳這次新打開幾塊
    let n = 0; for (let j = Math.floor((y - r) / TILE); j <= (y + r) / TILE; j++) for (let i = Math.floor((x - r) / TILE); i <= (x + r) / TILE; i++) if (i >= 0 && j >= 0 && i < this.w && j < this.h && Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - y) <= r && !this.a[j * this.w + i]) { this.a[j * this.w + i] = 1; n++; }
    this.n += n; return n;
  }
  all() { this.a.fill(1); this.n = this.a.length; }
  pack() { let s = ""; for (let i = 0; i < this.a.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) if (this.a[i + k]) b |= 1 << k; s += String.fromCharCode(b); } return `${this.w}x${this.h}:${btoa(s)}`; }
  unpack(t) { try { const [size, d] = t.split(":"); if (size !== `${this.w}x${this.h}`) return false; const s = atob(d); for (let i = 0; i < this.a.length; i++) this.a[i] = s.charCodeAt(i >> 3) >> (i & 7) & 1; this.n = this.a.reduce((p, c) => p + c, 0); return true; } catch { return false; } }
}
