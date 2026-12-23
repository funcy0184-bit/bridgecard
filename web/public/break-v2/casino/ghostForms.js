// 地下賭場｜練滿專屬：素質到 10 會多一招，外型也跟著變。兩項以上練滿＝鬼神化。
// 不加按鍵：招式掛在原本的動作上（第三拳、閃避、放術、瀕死）。只看賭場帶進來的素質，離場就沒了。
import { hookOnce } from './hooks.js';

export const GHOST_CONFIG = {
  pow: { cooldownSec: 4, delaySec: 0.24, dmg: 96, kb: 1500, reach: 210, name: '鬼手崩天' },
  agi: { cooldownSec: 4.2, cuts: 4, gapSec: 0.07, dmg: 17, range: 340, name: '影分身' },
  chi: { cooldownSec: 5, flames: 6, dmg: 22, speed: 980, turn: 9, name: '百鬼夜行' },
  body: { triggerHp: 0.22, heal: 0.28, radius: 240, dmg: 40, name: '不死身' },
  godScale: 1.12, godCooldownMul: 0.7,
};
const COL = { pow: '#ff4a3d', body: '#46e08f', agi: '#3fb6ff', chi: '#b26bff' };

export class GhostForms {
  start(g, builds) {
    this.fx = [];                       // 飛行中的鬼手、斬影、鬼火
    this.time = 0;
    this.st = new WeakMap();
    (g.fighters || []).forEach((f, i) => {
      const s = (builds[i] && builds[i].stats) || {}, m = ['pow', 'body', 'agi', 'chi'].filter(k => s[k] >= 10);
      this.st.set(f, { m: new Set(m), god: m.length >= 2, cd: { pow: 0, agi: 0, chi: 0 }, undying: m.includes('body'), prevState: '', prevSkillCd: 0, trail: [] });
      f.colossusScale = m.length >= 2 ? GHOST_CONFIG.godScale : f.colossusScale === GHOST_CONFIG.godScale ? 1 : f.colossusScale;
      if (m.length >= 2) g.fx?.showBanner('鬼神降臨', `${f.ch.name}已經不是人了`, '#a24fd8', 1.3);
    });
    const self = this;
    // 一拳從兩成血打到零也要救得回來，所以在傷害進來之前先檢查一次
    hookOnce(g, 'applyHit', 'ghost', function (orig, a) { g._casinoGhost?._undying(g, a[1]); return orig.apply(this, a); });
    hookOnce(g.renderer, 'drawShikigami', 'ghost', function (orig, a) { const r = orig.apply(this, a); g._casinoGhost?.drawBack(g, a[0]); return r; });
    hookOnce(g.renderer, 'drawProjectiles', 'ghost', function (orig, a) { const r = orig.apply(this, a); g._casinoGhost?.drawFront(g, a[0]); return r; });
    g._casinoGhost = self;
  }

  stop(g) {
    for (const f of g.fighterPool || []) if (f.colossusScale === GHOST_CONFIG.godScale) f.colossusScale = 1;
    g._casinoGhost = null;
  }

  _say(g, f, key) {
    g.fx?.text(f.x, f.y - 128, GHOST_CONFIG[key].name, 40, COL[key], 0.6, { priority: 2, dx: f.facing, dy: -0.4 });
  }

  _undying(g, f) {
    const s = f && this.st.get(f), C = GHOST_CONFIG.body;
    if (!s || !s.undying || f.ko || g.mode !== 'fight') return;
    const max = f.resolvedConfig?.combat?.hp || 1450;
    if (f.hp > max * C.triggerHp) return;
    s.undying = false;
    f.hp = Math.min(max, f.hp + max * C.heal);
    f.recoverableHp = 0;
    f.invuln = Math.max(f.invuln || 0, 0.9);
    if (g.limbState?.[f.idx]?.lost) g.startFastRegrow?.(f);
    this._say(g, f, 'body');
    g.fx?.ring(f.x, f.y - 44, 20, C.radius, 0.4, COL.body, 7);
    g.cam?.shakeTier(3, 0, -1);
    g.sfx?.earthRise?.(1);
    const o = f.opp;
    if (o && !o.ko && Math.hypot(o.x - f.x, o.y - f.y) < C.radius) {
      this._hit(g, f, o, { dmg: C.dmg, kb: 1200, dirX: Math.sign(o.x - f.x) || 1, dirY: -0.5, grade: 3, comboTag: 'UNDYING' });
    }
  }

  _hit(g, f, o, h) {
    if (g.mode !== 'fight' || !o || o.ko) return;
    g.applyHit(f, o, Object.assign({ px: o.x, py: o.y - 44, chargeU: 0.5, isSkill: true }, h));
  }

  step(g, dt) {
    if (g.mode !== 'fight' || !(dt > 0)) return;
    this.time += dt;
    for (const f of g.fighters || []) {
      const s = this.st.get(f), o = f.opp;
      if (!s || f.ko) continue;
      const rate = s.god ? 1 / GHOST_CONFIG.godCooldownMul : 1;
      for (const k in s.cd) if (s.cd[k] > 0) s.cd[k] -= dt * rate;
      if (s.m.has('body')) this._undying(g, f);
      if (s.m.has('agi') || s.god) { s.trail.push({ x: f.x, y: f.y, t: this.time }); while (s.trail.length && this.time - s.trail[0].t > 0.34) s.trail.shift(); }
      if (o && !o.ko) {
        const m = f.move;
        if (s.m.has('pow') && s.cd.pow <= 0 && m && m.hitAny && (m.d.id === 'jab3' || m.d.charge)) {
          s.cd.pow = GHOST_CONFIG.pow.cooldownSec;
          this.fx.push({ k: 'fist', f, o, x: o.x, y: o.y, dir: f.facing, t: 0 });
          this._say(g, f, 'pow');
        }
        if (s.m.has('agi') && s.cd.agi <= 0 && f.state === 'dodge' && s.prevState !== 'dodge' && Math.hypot(o.x - f.x, o.y - f.y) < GHOST_CONFIG.agi.range) {
          s.cd.agi = GHOST_CONFIG.agi.cooldownSec;
          for (let i = 0; i < GHOST_CONFIG.agi.cuts; i++) this.fx.push({ k: 'cut', f, o, i, t: -0.06 - i * GHOST_CONFIG.agi.gapSec, a: (i * 2.4 + 0.5) % 6.28 });
          this._say(g, f, 'agi');
        }
        if (s.m.has('chi') && s.cd.chi <= 0 && (f.skillCd || 0) > s.prevSkillCd + 0.03) {
          s.cd.chi = GHOST_CONFIG.chi.cooldownSec;
          for (let i = 0; i < GHOST_CONFIG.chi.flames; i++) {
            const a = -Math.PI / 2 + (i - 2.5) * 0.42;
            this.fx.push({ k: 'flame', f, o, x: f.x, y: f.y - 60, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, t: -i * 0.05, life: 2.4, tail: [] });
          }
          this._say(g, f, 'chi');
        }
      }
      s.prevState = f.state;
      s.prevSkillCd = f.skillCd || 0;
    }
    this.fx = this.fx.filter(e => this._stepFx(g, e, dt));
  }

  _stepFx(g, e, dt) {
    const was = e.t;
    e.t += dt;
    if (e.t < 0) return true;
    const { f, o } = e, C = GHOST_CONFIG;
    if (e.k === 'fist') {
      if (was < C.pow.delaySec && e.t >= C.pow.delaySec) {
        g.world?.damageCircle?.(e.x, e.y - 40, 130, 320, { dirX: e.dir, dirY: 0.6 });
        g.fx?.ring(e.x, e.y - 20, 16, 190, 0.32, COL.pow, 7);
        g.fx?.crack(e.x, e.y, 130, COL.pow);
        g.cam?.shakeTier(3, 0, 1);
        g.sfx?.hit?.(3);
        if (Math.hypot(o.x - e.x, o.y - e.y) < C.pow.reach) this._hit(g, f, o, { dmg: C.pow.dmg, kb: C.pow.kb, dirX: e.dir * 0.8, dirY: -0.5, grade: 3, isHeavy: true, destructMult: 3, comboTag: 'GHOST HAND' });
      }
      return e.t < C.pow.delaySec + 0.3;
    }
    if (e.k === 'cut') {
      if (was < 0) {
        const last = e.i === C.agi.cuts - 1;
        this._hit(g, f, o, last ? { dmg: C.agi.dmg * 1.8, kb: 900, dirX: Math.sign(o.x - f.x) || 1, dirY: -0.4, grade: 2, comboTag: 'SHADOW CUT' } : { dmg: C.agi.dmg, kb: 60, dirX: 0, dirY: -0.2, grade: 0, noInterrupt: true });
        e.x = o.x; e.y = o.y - 44;
        g.sfx?.whoosh?.(0.7);
      }
      return e.t < 0.2;
    }
    // 鬼火：先散開再追人
    e.life -= dt;
    const want = Math.atan2(o.y - 44 - e.y, o.x - e.x), cur = Math.atan2(e.vy, e.vx);
    const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)), turn = C.chi.turn * dt * (e.t > 0.25 ? 1 : 0.15);
    const a = cur + Math.max(-turn, Math.min(turn, d)), sp = Math.min(C.chi.speed, Math.hypot(e.vx, e.vy) + 1500 * dt);
    e.vx = Math.cos(a) * sp; e.vy = Math.sin(a) * sp;
    e.tail.push([e.x, e.y]); if (e.tail.length > 7) e.tail.shift();
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (!o.ko && Math.hypot(o.x - e.x, o.y - 44 - e.y) < 38) {
      this._hit(g, f, o, { dmg: C.chi.dmg, kb: 160, dirX: Math.cos(a), dirY: Math.sin(a), grade: 1, noInterrupt: true });
      g.fx?.ring(e.x, e.y, 6, 46, 0.18, COL.chi, 3);
      return false;
    }
    return e.life > 0;
  }

  // ───── 外型 ─────
  drawBack(g, ctx) {
    for (const f of g.fighters || []) {
      const s = this.st.get(f), J = f.J;
      if (!s || !s.m.size || !J.head || f.blastedToSky) continue;
      const T = this.time, fc = f.facing || 1;
      ctx.save();
      if (s.trail.length) for (let i = 0; i < s.trail.length; i += 4) {        // 身法：拖著殘影
        const p = s.trail[i], a = 0.3 * (1 - (T - p.t) / 0.34);
        ctx.globalAlpha = Math.max(0, a); ctx.fillStyle = s.m.has('agi') ? COL.agi : '#6a2bd0';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - 44, 15, 42, 0, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      fitScale(ctx, f);
      if (s.m.has('chi')) {                                                      // 氣：背後一圈鬼火
        for (let i = 0; i < 7; i++) {
          const a = T * 1.3 + i * 0.9, x = J.neck.x + Math.cos(a) * 46, y = J.neck.y + 4 + Math.sin(a) * 40, r = 7 + Math.sin(T * 9 + i * 2) * 2;
          flame(ctx, x, y, r, i % 2 ? COL.chi : '#e6ccff', T + i);
        }
      }
      if (s.m.has('pow')) for (const [h, limb] of [[J.hn, 'leftArm'], [J.hf, 'rightArm']]) {   // 力量：雙手冒火（畫在身體後面，不遮臉）
        if (!h || (f.limbs && f.limbs[limb] === false)) continue;
        flame(ctx, h.x - fc * 5, h.y + 1, 11, '#ff6a2e', T + h.x * 0.01); flame(ctx, h.x - fc * 4, h.y + 2, 6, '#ffd27a', T + 2);
        if (limb === 'leftArm') claw(ctx, h.x, h.y, 11, fc, '#4a0d14', COL.pow);
      }
      if (s.m.has('agi')) {                                                      // 身法：兩條長飄帶
        ctx.lineCap = ctx.lineJoin = 'round';
        for (const k of [0, 1]) for (const [w, c] of [[9, '#0a1a28'], [5, k ? '#8fd8ff' : COL.agi]]) {
          ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(J.neck.x - fc * 3, J.neck.y + 1);
          for (let i = 1; i <= 7; i++) ctx.lineTo(J.neck.x - fc * (3 + i * (8 + Math.min(9, Math.abs(f.vx || 0) * 0.012))), J.neck.y + i * (k ? 3.4 : 0.6) + Math.sin(T * 8 - i * 0.8 + k * 1.6) * i * 1.5);
          ctx.stroke();
        }
      }
      if (s.god) {                                                               // 鬼神化：黑紫披風
        ctx.globalAlpha = 0.82; ctx.fillStyle = '#1b0d33'; ctx.strokeStyle = '#8a3df0'; ctx.lineWidth = 2.5;
        const n = J.neck, w = Math.max(-40, Math.min(40, -(f.vx || 0) * 0.05)) - fc * 16;
        ctx.beginPath(); ctx.moveTo(n.x - 15, n.y); ctx.lineTo(n.x + 15, n.y);
        for (let i = 0; i <= 4; i++) { const u = i / 4; ctx.lineTo(n.x + 28 - u * 56 + w * (1 + Math.sin(T * 6 + i) * 0.25), n.y + 74 + (i % 2 ? -13 : 5) + Math.sin(T * 7 + i * 1.7) * 5); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawFront(g, ctx) {
    const T = this.time;
    for (const f of g.fighters || []) {
      const s = this.st.get(f), J = f.J;
      if (!s || !s.m.size || !J.head || f.blastedToSky) continue;
      const fc = f.facing || 1;
      ctx.save();
      fitScale(ctx, f);
      if (s.m.has('pow') && J.hf && !(f.limbs && f.limbs.rightArm === false)) claw(ctx, J.hf.x, J.hf.y, 13, fc, '#4a0d14', COL.pow);
      ctx.lineJoin = 'round';
      if (s.m.has('body') || s.god) {                                            // 體格／鬼神：往外彎再收尖的惡鬼角
        ctx.fillStyle = s.m.has('body') ? '#8c1d2c' : '#5b2a96'; ctx.strokeStyle = '#12080c'; ctx.lineWidth = 2;
        for (const d of [-1, 1]) {
          const x = J.head.x, y = J.head.y + 5;
          ctx.beginPath(); ctx.moveTo(x + d * 6, y - 9); ctx.quadraticCurveTo(x + d * 25, y - 9, x + d * 20, y - 29);
          ctx.quadraticCurveTo(x + d * 17, y - 17, x + d * 4, y - 13); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = '#e07a6a'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(x + d * 13, y - 14); ctx.lineTo(x + d * 14, y - 10); ctx.moveTo(x + d * 17, y - 18); ctx.lineTo(x + d * 20, y - 15); ctx.stroke();
          ctx.strokeStyle = '#12080c'; ctx.lineWidth = 2;
        }
      }
      if (s.m.has('body') && J.sh) {                                             // 體格：圓肩甲帶刺
        const x = J.sh.x - fc * 1, y = J.sh.y + 9;
        ctx.fillStyle = '#e9dfc4'; ctx.strokeStyle = '#0f1a15'; ctx.lineWidth = 2;
        for (const a of [-2.5, -1.75, -1]) { ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 0.3) * 10, y + Math.sin(a - 0.3) * 9); ctx.lineTo(x + Math.cos(a) * 17, y + Math.sin(a) * 15); ctx.lineTo(x + Math.cos(a + 0.3) * 10, y + Math.sin(a + 0.3) * 9); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#2f7a55'; ctx.beginPath(); ctx.ellipse(x, y + 3, 11, 10, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      if (s.m.size) {                                                            // 發光的眼睛，跑動時拉出光痕
        const ex = J.head.x + fc * 5, ey = J.head.y - 1, len = 6 + Math.min(26, Math.abs(f.vx || 0) * 0.03);
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = s.m.has('agi') ? COL.agi : s.m.has('chi') ? COL.chi : COL.pow; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - fc * len, ey - 2); ctx.stroke();
      }
      ctx.restore();
    }
    for (const e of this.fx) {
      if (e.t < 0) continue;
      ctx.save();
      if (e.k === 'fist') {
        const C = GHOST_CONFIG.pow, u = Math.min(1, e.t / C.delaySec), y = e.y - 60 - (1 - u * u) * 300;
        ctx.globalAlpha = e.t > C.delaySec ? Math.max(0, 1 - (e.t - C.delaySec) / 0.3) : 0.95;
        flame(ctx, e.x, y - 50, 66, '#ff5a30', T); claw(ctx, e.x, y, 62, e.dir, '#3a0a12', COL.pow);
      } else if (e.k === 'cut' && e.x !== undefined) {
        const u = e.t / 0.2, L = 90; ctx.globalAlpha = 1 - u; ctx.translate(e.x, e.y); ctx.rotate(e.a);
        ctx.fillStyle = '#d8f2ff'; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.quadraticCurveTo(0, -11 * (1 - u), L, 0); ctx.quadraticCurveTo(0, 6 * (1 - u), -L, 0); ctx.fill();
        ctx.strokeStyle = COL.agi; ctx.lineWidth = 2.5; ctx.stroke();
      } else if (e.k === 'flame') {
        e.tail.forEach(([x, y], i) => { ctx.globalAlpha = (i + 1) / 10; ctx.fillStyle = COL.chi; ctx.beginPath(); ctx.arc(x, y, 2 + i, 0, 7); ctx.fill(); });
        ctx.globalAlpha = 1; flame(ctx, e.x, e.y, 13, COL.chi, T + e.x); ctx.fillStyle = '#1b0d33'; ctx.fillRect(e.x - 5, e.y - 3, 3, 4); ctx.fillRect(e.x + 2, e.y - 3, 3, 4);
      }
      ctx.restore();
    }
  }
}

// 鬼神化時身體以腳底為準放大，配件要跟著
function fitScale(ctx, f) {
  const k = f.colossusScale || 1;
  if (k > 1.01) { ctx.translate(f.x, f.y); ctx.scale(k, k); ctx.translate(-f.x, -f.y); }
}
function flame(ctx, x, y, r, col, t) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(x - r, y);
  ctx.quadraticCurveTo(x - r, y - r, x - r * 0.3 + Math.sin(t * 11) * r * 0.25, y - r * 2.1);
  ctx.quadraticCurveTo(x + r * 0.2, y - r * 1.1, x + r * 0.5, y - r * 1.5 + Math.cos(t * 9) * r * 0.3);
  ctx.quadraticCurveTo(x + r * 1.1, y - r * 0.6, x + r, y); ctx.arc(x, y, r, 0, Math.PI); ctx.closePath(); ctx.fill();
}
// 鬼爪：掌心＋四根彎指。r 是掌心大小，手上的和天上砸下來的共用
function claw(ctx, x, y, r, fc, fill, line) {
  ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = Math.max(1.8, r * 0.11); ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const a = -0.75 + i * 0.5, c = Math.cos(a), s = Math.sin(a), bx = x + fc * c * r * 0.5, by = y + s * r * 0.6;
    ctx.beginPath(); ctx.moveTo(bx - fc * s * r * 0.24, by + c * r * 0.24 * -1);
    ctx.quadraticCurveTo(x + fc * c * r * 1.5, y + s * r * 1.35 - r * 0.1, x + fc * c * r * 1.55, y + s * r * 1.2 + r * 0.42);
    ctx.quadraticCurveTo(x + fc * c * r * 1.1, y + s * r * 1.05 + r * 0.16, bx + fc * s * r * 0.24, by + c * r * 0.24); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.72, r * 0.8, 0, 0, 7); ctx.fill(); ctx.stroke();
}
