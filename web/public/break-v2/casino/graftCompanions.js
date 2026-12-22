// 地下賭場｜嫁接卡的戰鬥效果（小鬼／力場鏡／衛星石）
// 式神、鏡面、衛星石本來就只認「主人」不認流派，所以這裡只負責「什麼時候生成」，物理與傷害全部沿用原系統。
// 全自動觸發，不加按鍵；每位角色讀自己的 resolvedConfig，賭場外不會啟動。

export const GRAFT_CONFIG = {
  imp: { firstSec: 0.8, respawnSec: 6, color: '#9b51ff', color2: '#5ee7ff' },
  mirror: {
    cooldownSec: 7,       // 兩次架鏡的間隔
    minSpeed: 620,        // 對手飛得夠快才架，輕輕碰一下不算
    leadSec: 0.12,        // 架在對手飛行路線前方這麼久的位置
    minLeadPx: 110, maxLeadPx: 230,
    returnUp: 0.62,       // 彈回角度：越大越往上
  },
  orbit: { max: 2, refillSec: 4.5 },
};

const freshTimers = () => ({ imp: GRAFT_CONFIG.imp.firstSec, mirror: 0, orbit: 0, orbitReady: false });

export class GraftCompanions {
  constructor() { this.timers = new WeakMap(); }

  // 開戰時呼叫：記下誰有嫁接。graftOrbit 讓核心的「出拳砸石／輕擊抵消」也認得這位角色
  start(g) {
    this.timers = new WeakMap();
    for (const f of g.fighters || []) {
      this.timers.set(f, freshTimers());
      f.graftOrbit = !!(f.aiCapabilities && f.aiCapabilities.hasGraftedOrbitRocks);
    }
  }

  step(g, dt) {
    if (g.mode !== 'fight' || !(dt > 0)) return;
    for (const f of g.fighters || []) {
      const cap = f.aiCapabilities, T = this.timers.get(f);
      if (!cap || !T || f.ko || !f.opp || f.opp.ko) continue;
      if (cap.hasGraftedImp) this._imp(g, f, T, dt);
      if (cap.hasGraftedMirror) this._mirror(g, f, T, dt);
      if (cap.hasGraftedOrbitRocks) this._orbit(g, f, T, dt);
    }
  }

  // 影獸使魔：場上沒有自己的式神就倒數，到了補一隻
  _imp(g, f, T, dt) {
    const A = g.abilities;
    if (A.usedSlots(f) > 0) { T.imp = GRAFT_CONFIG.imp.respawnSec; return; }
    T.imp -= dt;
    if (T.imp > 0) return;
    T.imp = GRAFT_CONFIG.imp.respawnSec;
    A.castHyakki(f, 0, 0, 0);
    for (const s of A.shikigami) {
      if (s.owner !== f) continue;
      s.species = s.role = 'hound';   // 固定是會舉球的影獸
      s.col = GRAFT_CONFIG.imp.color; s.col2 = GRAFT_CONFIG.imp.color2;
    }
  }

  // 袖珍力場鏡：把對手打飛時，架在他的飛行路線上，斜斜彈回主人這邊
  _mirror(g, f, T, dt) {
    if (T.mirror > 0) { T.mirror -= dt; return; }
    const C = GRAFT_CONFIG.mirror, o = f.opp, P = g.prism;
    const sp = Math.hypot(o.vx, o.vy);
    if (!P || !o.launched || o.onGround || sp < C.minSpeed) return;
    const away = Math.sign(o.x - f.x) || f.facing || 1;
    if (o.vx * away < sp * 0.35) return;   // 要是往外飛才需要彈回來
    const ix = o.vx / sp, iy = o.vy / sp;
    const lead = Math.min(C.maxLeadPx, Math.max(C.minLeadPx, sp * C.leadSec));
    const cx = o.x + ix * lead, cy = o.y - 44 + iy * lead;
    if (cy > g.world.groundY - 40) return;
    for (let k = 1; k <= 6; k++) {          // 中間有牆就先不架，不然鏡子會卡在建築裡
      if (g.world.solidAt(o.x + ix * lead * k / 6, o.y - 44 + iy * lead * k / 6)) return;
    }
    const m = P.placeMirror(f, 0);
    if (!m) return;
    // 想要的出射方向 → 反推鏡面法線（反射定律：n ∥ 出 − 入）
    const ol = Math.hypot(1, C.returnUp), ox = -away / ol, oy = -C.returnUp / ol;
    const nl = Math.hypot(ox - ix, oy - iy) || 1;
    m.cx = cx; m.cy = cy;
    m.nx = (ox - ix) / nl; m.ny = (oy - iy) / nl;
    m.tx = -m.ny; m.ty = m.nx;
    m.chevX = ox; m.chevY = oy;
    T.mirror = C.cooldownSec;
  }

  // 雙聯衛星石：開場兩顆，砸出去或擋掉後慢慢補
  _orbit(g, f, T, dt) {
    const A = g.abilities, C = GRAFT_CONFIG.orbit, mine = A.getOrbitRocks(f);
    for (const r of mine) { r.life = Math.max(r.life, 2); r.hoverT = Math.max(r.hoverT || 0, 2); } // 不會自己過期
    if (!T.orbitReady) {
      T.orbitReady = true;
      for (let i = mine.length; i < C.max; i++) A.spawnOrbitRock(f);
      T.orbit = C.refillSec;
      return;
    }
    if (mine.length >= C.max) { T.orbit = C.refillSec; return; }
    T.orbit -= dt;
    if (T.orbit > 0) return;
    T.orbit = C.refillSec;
    A.spawnOrbitRock(f);
  }
}
