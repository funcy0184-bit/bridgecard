// 地下賭場｜五戰階梯：第一戰是街頭互毆，每一戰多解開一件「做得到的事」。兩邊同規則，離場就失效。
// 數值在 tuning.json 的 stages；這裡只負責把擊飛、拆牆、斷肢、鏡頭照場次收放。
import { hookOnce } from './hooks.js';

const LIFT_KB = 760;   // 能打飛之後，第三拳至少這麼大力（門檻是 640）
const PLAIN = ['jab1', 'jab2', 'airKick', 'heavy'];   // 還打不飛的時候會的拳腳

// 大家都還是素人：結算這一拳時不算流派（岩盾、輕霸體、流派傷害加成都不生效）
function plain(f, fn) {
  if (!f) return fn();
  const { charId, ch } = f, own = Object.prototype.hasOwnProperty.call(f, 'archetype'), arch = f.archetype;
  f.charId = 'nobody'; f.archetype = 'NONE'; f.ch = Object.assign({}, ch, { archetype: 'NONE' });
  try { return fn(); } finally { f.charId = charId; f.ch = ch; if (own) f.archetype = arch; else delete f.archetype; }
}

export class StageRules {
  start(g, def) {
    this.def = def;
    this.showed = false;
    if (def && !def.launch) for (const f of (g.fighters || []).slice(0, 2)) f.ch = Object.assign({}, f.ch, def.body);   // 體質一樣，勝負看打法
    g._casinoStage = this;
    const on = (obj, name, fn) => hookOnce(obj, name, 'stage', function (orig, a) { const S = g._casinoStage; return S && S.def ? fn.call(this, S, orig, a) : orig.apply(this, a); });

    on(g, 'applyHit', function (S, orig, a) {
      a[2] = S.scaleHit(a[0], a[2]);
      const res = S.def.launch ? orig.apply(this, a) : plain(a[0], () => plain(a[1], () => orig.apply(this, a)));
      S.afterHit(g, a[0], a[1], a[2], res);
      return res;
    });
    on(g, 'severLimb', (S, orig, a) => (S.def.sever ? orig.apply(g, a) : undefined));
    on(g, 'onCollapse', function (S, orig, a) { const r = orig.apply(this, a); S.moment(g, 'collapse'); return r; });
    on(g.world, 'crater', function (S, orig, a) { return S.def.walls === 'all' ? orig.apply(this, a) : 0; });
    on(g.world, 'destroyCell', function (S, orig, a) {
      if (!S.mayBreak(this, a[0], a[1], a[2] || {})) {
        const i = this.inside(a[0], a[1]) ? this.idx(a[0], a[1]) : -1;
        if (i >= 0 && this.hp[i] <= 0) this.hp[i] = 1;   // 只留裂痕，不會碎
        return false;
      }
      const r = orig.apply(this, a);
      if (r && this.bid[this.idx(a[0], a[1])] > 0) S.moment(g, 'wall');
      return r;
    });
    on(g.cam, 'shakeTier', function (S, orig, a) {
      const was = this.shakeAmp;
      a[0] = Math.min(a[0], S.def.shakeTier);
      orig.apply(this, a);
      if (this.shakeAmp > was) this.shakeAmp = Math.max(was, this.shakeAmp * S.def.shake);
    });
    on(g.cam, 'kick', function (S, orig, a) { a[2] = (a[2] ?? 1) * S.def.shake; return orig.apply(this, a); });
    for (const f of g.fighterPool || g.fighters || []) {
      on(f, 'startMove', function (S, orig, a) {
        if (!S.def.launch && typeof MOVES !== 'undefined' && !PLAIN.includes(a[0].id)) a[0] = a[0].charge ? MOVES.heavy : this.onGround ? MOVES.jab1 : MOVES.airKick;
        return orig.apply(this, a);
      });
    }
  }

  stop(g) { this.def = null; g._casinoStage = null; }

  scaleHit(att, h) {
    const D = this.def;
    if (!h || typeof h.kb !== 'number') return h;
    const out = Object.assign({}, h, { kb: Math.min(D.kbCap, h.kb * D.kb) });
    if (D.walls !== 'all') out.destructMult = 1;
    if (!D.launch) { out.dirY = 0; out.dirX = h.dirX || (att ? att.facing : 1); }
    else if (att && att.move && att.move.d.id === 'jab3' && att.move.activeOn && !h.isSkill) {
      out.kb = Math.max(out.kb, LIFT_KB);
      out.dirY = Math.min(h.dirY, -0.55 * Math.abs(h.dirX || 1));
    }
    return out;
  }

  afterHit(g, att, def, h, res) {
    const D = this.def;
    if (def.ko) {
      if (D.walls === 'all' || g.dramaticLoser !== def) return;
      // 前三戰的 KO 只是把人打倒，還不到飛上天那種程度
      const dir = Math.sign(def.vx) || (att ? att.facing : 1);
      def.vx = dir * D.koKb; def.vy = -D.koKb * 0.4; def.kbDestructMult = 1;
      g.dramaticLoser = null; g.cam.dramaticTarget = null;
      if (att) g.fx?.showBanner('K.O.', `${att.ch.name} 撂倒 ${def.ch.name}`, att.ch.color, 2);
      return;
    }
    if (res !== 'hit') return;
    if (!D.launch) this.ground(def, 0.34);
    else if (def.launched && Math.hypot(def.vx, def.vy) >= 640) this.moment(g, 'launch');
  }

  // 還打不飛：只會往後踉蹌一步
  ground(f, stun) {
    f.launched = false; f.spin = 0;
    f.vx = Math.max(-this.def.kbCap, Math.min(this.def.kbCap, f.vx));
    f.vy = Math.max(-120, f.vy);
    f.hitstun = Math.min(f.hitstun || 0, stun);
    f.setState('hitstun');
  }

  mayBreak(w, c, r, o) {
    const mode = this.def.walls;
    if (mode === 'all') return true;
    if (mode === 'none' || o.collapse || !w.inside(c, r)) return false;
    // 打得穿牆，但不能把房子打垮：會讓整棟塌下來的那一格打不掉
    const b = w.buildings[w.bid[w.idx(c, r)] - 1];
    if (!b) return r < w.groundRow;
    const st = b.storeys.find(s => s.floorR === r);
    if (!st) return true;
    let alive = 0;
    for (let x = b.c0; x <= b.c1; x++) { const m = w.mat[w.idx(x, r)]; if (m && m !== 3) alive++; }   // 3＝玻璃，不承重
    return w.mat[w.idx(c, r)] === 3 || (alive - 1) / st.origSupport >= w.g.tune.destruction.collapseSupportRatio;
  }

  // 這一戰的新本事第一次用出來：慢動作加大字，一場只演一次
  moment(g, kind) {
    const D = this.def;
    if (this.showed || D.moment !== kind || g.mode !== 'fight') return;
    this.showed = true;
    g.slowmo(0.28, 0.7);
    g.fx?.showBanner(`${D.verb}了！`, D.brag, '#ffb52e', 1.3);
    g.sfx?.hit?.(3);
  }

  step(g) {
    const D = this.def;
    if (!D) return;
    if (D.walls !== 'all') g.finalOverdriveT = 0;   // 末日紅天留給後面的場次
    if (D.launch) return;
    // 抓摔、彈反這些不經過 applyHit 的擊飛，也一起壓回地面
    for (const f of g.fighters || []) if (f.launched && !f.ko) this.ground(f, 0.2);
  }
}
