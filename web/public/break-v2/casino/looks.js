// 地下賭場｜外型：學會幾招，身上就多幾件東西。兩邊同規則，一眼看得出誰練得比較深。純繪圖，不影響戰鬥。
import { hookOnce } from './hooks.js';

export const LOOKS = ['纏手帶', '飄帶頭巾', '破披風', '尖刺肩甲', '背後光輪', '雙層光輪'];
export const learnedCount = b => Object.values((b && b.skills) || {}).filter(n => n > 0).length;

export class Looks {
  start(g, builds) {
    this.st = new WeakMap();
    (g.fighters || []).forEach((f, i) => {
      const b = builds[i];
      if (b && b.skills) this.st.set(f, { n: Math.min(LOOKS.length, learnedCount(b)), born: -9, sway: 0 });
    });
    g._casinoLooks = this;
    hookOnce(g.renderer, 'drawShikigami', 'looks', function (orig, a) { const r = orig.apply(this, a); g._casinoLooks?.draw(g, a[0], true); return r; });
    hookOnce(g.renderer, 'drawProjectiles', 'looks', function (orig, a) { g._casinoLooks?.draw(g, a[0], false); return orig.apply(this, a); });
  }
  stop(g) { g._casinoLooks = null; }

  draw(g, ctx, back) {
    for (const f of g.fighters || []) {
      const s = this.st.get(f), J = f.J;
      if (!s || !s.n || !J || !J.head || !J.hf || f.blastedToSky) continue;
      const T = g.time || 0, d = f.facing || 1, C = f.ch.color, C2 = f.ch.color2 || C, L = f.limbs || {};
      ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
      if (back) {
        s.sway += (Math.max(-1, Math.min(1, -(f.vx * d) / 620)) - s.sway) * 0.14;   // 布料跟著速度飄
        if (s.n >= 5) this._halo(ctx, J.neck.x - d * 4, J.neck.y + 4, s.n >= 6, C, C2, T);
        if (s.n >= 3) this._cape(ctx, J, d, s.sway, C, T, f.vy);
      } else {
        if (s.n >= 2) this._band(ctx, J, d, s.sway, C, T);
        if (s.n >= 4) this._pad(ctx, J, d, C2);
        for (const [e, h, ok] of [[J.en, J.hn, L.leftArm], [J.ef, J.hf, L.rightArm]]) if (e && h && ok !== false && ok !== 0) this._wrap(ctx, e, h, C2);
      }
      ctx.restore();
    }
  }
  _wrap(ctx, e, h, c) {
    const dx = h.x - e.x, dy = h.y - e.y, n = Math.hypot(dx, dy) || 1, px = -dy / n * 5.5, py = dx / n * 5.5;
    ctx.strokeStyle = c; ctx.lineWidth = 3;
    for (const k of [0.4, 0.64, 0.88]) { const x = e.x + dx * k, y = e.y + dy * k; ctx.beginPath(); ctx.moveTo(x - px, y - py); ctx.lineTo(x + px + dx / n * 3, y + py + dy / n * 3); ctx.stroke(); }
  }
  _band(ctx, J, d, sway, c, T) {
    const { x, y } = J.head;
    ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - d * 9, y - 3); ctx.lineTo(x + d * 9, y - 5); ctx.stroke();
    ctx.lineWidth = 3.5;
    for (const k of [0, 1]) { const w = Math.sin(T * 9 + k * 1.7) * 5; ctx.beginPath(); ctx.moveTo(x - d * 9, y - 3); ctx.quadraticCurveTo(x - d * 22, y + 2 + k * 5 + w, x - d * (30 - sway * 10), y + 12 + k * 8 + sway * 16 - w); ctx.stroke(); }
  }
  _cape(ctx, J, d, sway, c, T, vy) {
    const a = J.neck, len = 54, fly = Math.max(0, -sway), lift = Math.max(-26, Math.min(26, vy * 0.03));
    const tip = i => ({ x: a.x - d * (12 + i * 11 + fly * 34) + Math.sin(T * 7 + i) * 3, y: a.y + len - i * 5 - fly * 26 - lift + Math.cos(T * 6 + i * 2) * 3 });
    ctx.fillStyle = '#1b1520'; ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(a.x + d * 5, a.y);
    for (let i = 0; i < 4; i++) { const p = tip(i); ctx.lineTo(p.x, p.y); if (i < 3) ctx.lineTo(p.x - d * 5, p.y - 11); }
    ctx.lineTo(a.x - d * 9, a.y - 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  _pad(ctx, J, d, c) {
    const { x, y } = J.sh;
    ctx.fillStyle = '#20262b'; ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - 11, y + 4); ctx.lineTo(x - d * 17, y - 13); ctx.lineTo(x - d * 4, y - 7); ctx.lineTo(x + d * 3, y - 15); ctx.lineTo(x + 11, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  _halo(ctx, x, y, two, c, c2, T) {
    ctx.globalCompositeOperation = 'lighter';
    for (const [r, n, w, col] of two ? [[38, 8, 1, c], [52, 12, -0.7, c2]] : [[38, 8, 1, c]]) {
      ctx.strokeStyle = col; ctx.globalAlpha = 0.75; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
      for (let i = 0; i < n; i++) { const q = T * w + i / n * Math.PI * 2; ctx.beginPath(); ctx.moveTo(x + Math.cos(q) * (r + 3), y + Math.sin(q) * (r + 3)); ctx.lineTo(x + Math.cos(q) * (r + 11), y + Math.sin(q) * (r + 11)); ctx.stroke(); }
    }
  }
}
