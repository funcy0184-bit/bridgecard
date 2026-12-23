// 地下賭場｜受傷會好：沒挨打一陣子就調息回血、斷掉的手腳會長回來；治療卡讓它更快。
// 數值放在角色自己的 combat.*（卡片直接改），一般模式不會跑這支。
import { hookOnce } from './hooks.js';

export const RECOVERY = { calmSec: 2.2, healPerSec: 0.012, healCap: 0.7, limbSec: 6 };

export class Recovery {
  start(g) {
    this.st = new WeakMap();
    for (const f of g.fighters || []) this.st.set(f, { hp: f.hp, calm: 0, wind: false, lost: 0, lostEver: 0, minHp: 1 });
    g._casinoRecovery = this;
    // 吸血：打掉多少，回一部分給自己
    hookOnce(g, 'applyHit', 'lifesteal', function (orig, a) {
      const [att, def] = a, ls = g._casinoRecovery && att?.resolvedConfig?.combat?.lifesteal, before = def?.hp;
      const r = orig.apply(this, a);
      if (ls > 0 && before > def.hp && !att.ko) att.hp = Math.min(att.resolvedConfig.combat.hp, att.hp + (before - def.hp) * ls);
      return r;
    });
  }
  stop(g) { g._casinoRecovery = null; }

  step(g, dt) {
    if (g.mode !== 'fight' || !(dt > 0)) return;
    for (const f of g.fighters || []) {
      const s = this.st.get(f), C = f.resolvedConfig?.combat;
      if (!s || !C || f.ko) continue;
      const max = C.hp;
      s.calm = f.hp < s.hp - 0.5 ? 0 : s.calm + dt;
      s.minHp = Math.min(s.minHp, f.hp / max);
      const lost = g.limbState?.[f.idx]?.lost || 0;
      if (lost > s.lost) s.lostEver += lost - s.lost;
      s.lost = lost;
      if (s.calm >= RECOVERY.calmSec) {
        const cap = max * (C.recHealCap ?? RECOVERY.healCap);
        if (f.hp < cap) {
          f.hp = Math.min(cap, f.hp + max * (C.recHealRate ?? RECOVERY.healPerSec) * dt);
          if (Math.random() < dt * 9) g.particles?.spawn(3, f.x + (Math.random() - 0.5) * 34, f.y - Math.random() * 60, 0, -70, 0.5, 3.2, '#6dffb0');
        }
      }
      // 斷肢倒數不要求完全沒挨打，只要不是正在被連
      if (lost) {
        s.limbT = (s.limbT || 0) + (f.hitstun > 0 ? 0 : dt);
        if (s.limbT >= (C.recLimbSec ?? RECOVERY.limbSec)) { s.limbT = 0; g.startFastRegrow?.(f); g.fx?.text(f.x, f.y - 118, '長回來了', 28, '#6dffb0', 0.5, { priority: 1, dx: 0, dy: -0.6 }); }
      } else s.limbT = 0;
      if (C.secondWind > 0 && !s.wind && f.hp < max * 0.25) {
        s.wind = true;
        f.hp = Math.min(max, f.hp + max * C.secondWind);
        g.fx?.text(f.x, f.y - 128, '回馬槍', 38, '#6dffb0', 0.6, { priority: 2, dx: 0, dy: -0.5 });
        g.fx?.ring(f.x, f.y - 44, 12, 120, 0.3, '#6dffb0', 5);
      }
      s.hp = f.hp;
    }
  }

  // 結算用：這場誰斷過、誰曾經快死
  report(f) { const s = this.st.get(f); return s ? { limbsLost: s.lostEver, minHp: s.minHp } : { limbsLost: 0, minHp: 1 }; }
}
