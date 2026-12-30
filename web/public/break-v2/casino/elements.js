// 地下賭場｜元素搭配：拳頭裝一種、重擊與術式裝一種。
// 打中會在對手身上留下元素印記，再用另一種元素打中就爆出反應（六種組合）。只在賭場生效。
import { hookOnce } from './hooks.js';

export const ELEMENT_CONFIG = { markSec: 4, reactCooldownSec: 1.3, burnSec: 3, heavyMul: 1.8, armorBreakSec: 5, armorBreakMul: 1.22, freezeSec: 1, freezeImmuneSec: 5 };
const ORDER = ['fire', 'ice', 'bolt', 'wind'];
export const reactionKey = (a, b) => (a && b && a !== b ? [a, b].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y)).join('+') : null);

export class ElementSystem {
  start(g, builds, defs, { react = true } = {}) {
    this.defs = defs;
    this.react = react;   // 賭場前兩戰只有單一元素效果，還不會引爆反應
    this.time = 0;
    this.jobs = [];
    this.fx = [];
    this.busy = false;
    this.st = new WeakMap();
    (g.fighters || []).forEach((f, i) => {
      const b = builds[i] || {}, el = id => (id && b.elements && b.elements[id] > 0 ? { id, rank: b.elements[id] } : null);
      this.st.set(f, { fist: el(b.equip && b.equip[0]), heavy: el(b.equip && b.equip[1]), mark: null, burn: null, cd: 0, armor: 0, freeze: 0, immune: 0 });
    });
    g._casinoElements = this;
    hookOnce(g, 'applyHit', 'elements', function (orig, a) {
      const E = g._casinoElements;
      return E ? E._onHit(g, () => orig.apply(this, a), a) : orig.apply(this, a);
    });
    hookOnce(g.renderer, 'drawProjectiles', 'elements', function (orig, a) { const r = orig.apply(this, a); g._casinoElements?.draw(g, a[0]); return r; });
  }
  stop(g) { g._casinoElements = null; }

  _onHit(g, hit, args) {
    const [att, def, h] = args, D = def && this.st.get(def), A = att && this.st.get(att);
    if (D && D.armor > 0 && h && h.dmg > 0) args[2] = Object.assign({}, h, { dmg: h.dmg * ELEMENT_CONFIG.armorBreakMul });
    const before = def ? def.hp : 0, res = hit();
    if (this.busy || !D || !A || att === def || g.mode !== 'fight' || !(before > def.hp)) return res;   // 沒真的打到（擋下、閃掉）不算
    const heavy = !!(h.isSkill || h.isHeavy || (h.grade || 0) >= 2 || (h.chargeU || 0) >= 0.35), e = heavy ? A.heavy : A.fist;
    if (!e) return res;
    const m = D.mark;
    if (this.react && m && m.by === att && m.id !== e.id && A.cd <= 0) {
      D.mark = null;
      A.cd = ELEMENT_CONFIG.reactCooldownSec;
      this.busy = true;
      try { this._react(g, att, def, D, reactionKey(m.id, e.id), m.rank + e.rank); } finally { this.busy = false; }
    } else {
      D.mark = { id: e.id, rank: e.rank, by: att, t: ELEMENT_CONFIG.markSec };
      this._apply(g, att, def, D, e, heavy ? ELEMENT_CONFIG.heavyMul : 1);
    }
    return res;
  }

  // 單一元素的基本效果。持續傷害不會直接打死人，最後一下要自己補
  _apply(g, att, def, D, e, k) {
    const dir = Math.sign(def.x - att.x) || att.facing || 1;
    if (e.id === 'fire') D.burn = { dps: 5 * e.rank * k, t: ELEMENT_CONFIG.burnSec };
    else if (e.id === 'ice') def.slowT = Math.max(def.slowT || 0, (0.5 + 0.25 * e.rank) * k);
    else if (e.id === 'bolt') { this._chip(def, 4 * e.rank * k); this.fx.push({ k: 'spark', f: def, t: 0, life: 0.16 }); }
    else if (e.id === 'wind') def.vx += dir * 90 * e.rank * k;
  }
  _chip(f, dmg) { if (!f.ko) f.hp = Math.max(1, f.hp - dmg); }

  _hit(g, att, def, h) {
    if (g.mode !== 'fight' || def.ko) return;
    const was = this.busy;
    this.busy = true;
    try { g.applyHit(att, def, Object.assign({ px: def.x, py: def.y - 44, chargeU: 0.3, isSkill: true, dirX: Math.sign(def.x - att.x) || 1, dirY: -0.3 }, h)); } finally { this.busy = was; }
  }
  _later(t, fn) { this.jobs.push({ t, fn }); }

  _react(g, att, def, D, key, ranks) {
    const R = this.defs.reactions[key], C = ELEMENT_CONFIG, m = 0.7 + 0.15 * ranks;   // 1 階＋1 階＝1 倍，滿階＝1.6 倍
    const [a, b] = key.split('+').map(id => this.defs.list[id].color), x = def.x, y = def.y - 44;
    g.fx?.text(x, y - 74, R.name, 44, a, 0.6, { priority: 2, dx: 0, dy: -0.5 });
    g.fx?.ring(x, y, 10, 120 * m, 0.28, a, 6); g.fx?.ring(x, y, 6, 78 * m, 0.22, b, 4);
    g.sfx?.hit?.(3);
    g.cam?.shakeTier?.(2, 0, -1);
    if (key === 'fire+ice') this._hit(g, att, def, { dmg: 62 * m, kb: 1050, dirX: 0.15, dirY: -1, grade: 3, comboTag: 'STEAM BURST' });
    else if (key === 'fire+bolt') {
      this._hit(g, att, def, { dmg: 48 * m, kb: 1500, dirY: -0.35, grade: 3, isHeavy: true, destructMult: 3, comboTag: 'OVERLOAD' });
      g.world?.damageCircle?.(x, y, 120 * m, 240 * m, { dirX: Math.sign(def.x - att.x) || 1, dirY: 0 });
    } else if (key === 'fire+wind') {
      def.vy = Math.min(def.vy, -520); def.onGround = false;
      this.fx.push({ k: 'twister', f: def, t: 0, life: 0.95 });
      for (let i = 0; i < 6; i++) this._later(0.12 + i * 0.13, () => { this._hit(g, att, def, { dmg: 11 * m, kb: 40, dirX: 0, dirY: -0.4, grade: 0, noInterrupt: true }); if (!def.ko) def.vy = Math.min(def.vy, -190); });
    } else if (key === 'ice+bolt') { D.armor = C.armorBreakSec; this._hit(g, att, def, { dmg: 26 * m, kb: 300, grade: 1 }); }
    else if (key === 'ice+wind') {
      if (D.immune > 0) { this._hit(g, att, def, { dmg: 34 * m, kb: 500, grade: 2 }); return; }   // 剛凍過，改吃傷害，不會被凍到死
      D.freeze = C.freezeSec; D.immune = C.freezeImmuneSec;
      this._chip(def, 18 * m);
    } else if (key === 'bolt+wind') {
      for (let i = 0; i < 3; i++) this._later(0.14 + i * 0.2, () => {
        this.fx.push({ k: 'bolt', x: def.x, y: def.y, seed: Math.random() * 9, t: 0, life: 0.2 });
        this._hit(g, att, def, { dmg: 25 * m, kb: i === 2 ? 760 : 80, dirY: i === 2 ? -0.7 : -0.2, grade: i === 2 ? 2 : 0, noInterrupt: i < 2, comboTag: i === 2 ? 'THUNDERSTORM' : '' });
      });
    }
  }

  step(g, dt) {
    if (!(dt > 0)) return;
    this.time += dt;
    for (const e of this.fx) e.t += dt;
    this.fx = this.fx.filter(e => e.t < e.life);
    if (g.mode !== 'fight') { this.jobs.length = 0; return; }
    const due = [];
    this.jobs = this.jobs.filter(j => { j.t -= dt; if (j.t <= 0) { due.push(j); return false; } return true; });
    for (const j of due) j.fn();
    for (const f of g.fighters || []) {
      const s = this.st.get(f);
      if (!s) continue;
      for (const k of ['cd', 'armor', 'immune']) if (s[k] > 0) s[k] -= dt;
      if (s.mark && (s.mark.t -= dt) <= 0) s.mark = null;
      if (s.burn) { this._chip(f, s.burn.dps * dt); if (Math.random() < dt * 16) g.particles?.spawn(3, f.x + (Math.random() - 0.5) * 30, f.y - 20 - Math.random() * 60, 0, -110, 0.35, 4, '#ff8a3d'); if ((s.burn.t -= dt) <= 0) s.burn = null; }
      if (s.freeze > 0) {
        s.freeze -= dt;
        f.vx = 0; if (f.vy < 0) f.vy = 0;
        f.move = null; f.hitstun = Math.max(f.hitstun || 0, 0.08);
        if (f.state !== 'hitstun' && !f.ko) f.setState('hitstun');
        if (s.freeze <= 0) { g.fx?.ring(f.x, f.y - 44, 8, 80, 0.2, '#c8f3ff', 4); g.sfx?.crack?.(0.8); }
      }
    }
  }

  draw(g, ctx) {
    const T = this.time, col = id => this.defs.list[id].color;
    for (const f of g.fighters || []) {
      const s = this.st.get(f), J = f.J || {};
      if (!s || f.blastedToSky) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [e, p, k] of [[s.fist, J.hn, 0], [s.heavy, J.hf, 1]]) {       // 兩隻手各發一種光
        if (!e || !p) continue;
        ctx.globalAlpha = 0.28 + 0.1 * e.rank; ctx.fillStyle = col(e.id);
        ctx.beginPath(); ctx.arc(p.x, p.y, 7 + e.rank * 2 + Math.sin(T * 10 + k * 2) * 1.5, 0, 7); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      if (s.mark && !f.ko) {                                                     // 頭上的印記：剩多久就剩多少圈
        const x = f.x, y = f.y - 122, r = 9;
        ctx.fillStyle = '#10181a'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 7); ctx.fill();
        ctx.fillStyle = col(s.mark.id); ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, s.mark.t / ELEMENT_CONFIG.markSec)); ctx.closePath(); ctx.fill();
      }
      if (s.armor > 0) { ctx.strokeStyle = '#ffe04a'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]); ctx.lineDashOffset = -T * 40; ctx.beginPath(); ctx.ellipse(f.x, f.y - 44, 32, 52, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      if (s.freeze > 0) {
        ctx.fillStyle = 'rgba(150,228,255,.5)'; ctx.strokeStyle = '#eafcff'; ctx.lineWidth = 3;
        ctx.beginPath(); [[-34, 2], [-40, -52], [-18, -104], [16, -108], [38, -60], [33, 2]].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](f.x + x, f.y + y)); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(f.x - 18, f.y - 100); ctx.lineTo(f.x - 8, f.y - 50); ctx.lineTo(f.x - 34, f.y); ctx.moveTo(f.x - 8, f.y - 50); ctx.lineTo(f.x + 36, f.y - 60); ctx.stroke();
      }
      ctx.restore();
    }
    for (const e of this.fx) {
      const a = 1 - e.t / e.life;
      ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
      if (e.k === 'bolt') {
        for (const [w, c] of [[13, '#ffe04a'], [5, '#fffbe0']]) { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w * a; ctx.beginPath(); for (let i = 0; i <= 9; i++) ctx[i ? 'lineTo' : 'moveTo'](e.x + (i === 9 ? 0 : Math.sin(i * 7.3 + e.seed) * 30), e.y - 620 * (1 - i / 9)); ctx.stroke(); }
      } else if (e.k === 'spark') {
        ctx.globalAlpha = a; ctx.strokeStyle = '#ffe04a'; ctx.lineWidth = 3; for (let i = 0; i < 4; i++) { const r = i * 1.6 + 0.4; ctx.beginPath(); ctx.moveTo(e.f.x + Math.cos(r) * 12, e.f.y - 44 + Math.sin(r) * 16); ctx.lineTo(e.f.x + Math.cos(r + 0.4) * 24, e.f.y - 44 + Math.sin(r + 0.4) * 28); ctx.lineTo(e.f.x + Math.cos(r) * 38, e.f.y - 44 + Math.sin(r) * 44); ctx.stroke(); }
      } else if (e.k === 'twister') {
        for (let i = 0; i < 8; i++) { ctx.globalAlpha = Math.min(1, a * 2) * 0.8; ctx.strokeStyle = i % 2 ? '#ff6a2e' : '#ffd27a'; ctx.lineWidth = 6; const w = 16 + i * 7, o = Math.sin(T * 13 + i) * 7; ctx.beginPath(); ctx.ellipse(e.f.x + o, e.f.y + 8 - i * 17, w, 8, 0, T * 15 + i, T * 15 + i + 4.4); ctx.stroke(); }
      }
      ctx.restore();
    }
  }
}
