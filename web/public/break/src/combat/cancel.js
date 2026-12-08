'use strict';
// =====================================================================
// V4.3 攻擊階段與取消窗口（Track A）
//
// 每招分 Startup → Active → CancelWindow → Recovery（V43C.ATTACK_PHASE）：
//   - J 類（沒有 charge 的招，含空中下踩）命中或被擋：可接 J（第一版連段 chain／追擊）、K、Dash、Grab、Jump、Dodge、Q
//   - J 類揮空：只在收招前段（rc × whiffChainFraction，第一版 0.75）可以接 J 連段
//   - K 類（蓄力系的重擊、上勾、下砸、地裂）命中或被擋：只能接 Dash、Jump、Q；揮空不能提前取消
//   - ThrowRelease（投出對手後的 throwRecoverySec）：只能接 K 或 Dash
// 緩衝裡 135 ms 內的指令在窗口打開的第一個模擬步自動消費（每步都會檢查 pressed）
// Q／S+Q／W+Q：只送 SUMMON_REQUEST，不改主狀態；機動中、攜帶中、或取消窗口允許 Q 時才送，其餘時候指令留在緩衝裡等
// 數值：trackA.cancel
// 載入：一般 <script>（全域多出 Cancel）；執行時需要 V43C、TUNE、C、CARRY_STATES
// =====================================================================
const Cancel = {
  KEYS: ['whiffChainFraction', 'throwRecoverySec'],
  J_CONTACT: Object.freeze(new Set(['Dodge', 'Grab', 'Dash', 'Jump', 'K', 'J', 'Q'])),
  K_CONTACT: Object.freeze(new Set(['Dash', 'Jump', 'Q'])),
  J_WHIFF: Object.freeze(new Set(['J'])),
  THROW: Object.freeze(new Set(['K', 'Dash'])),
  NONE: Object.freeze(new Set()),
  seq: 0,
  validate(t) {
    const a = t && t.trackA && t.trackA.cancel, bad = [];
    for (const k of Cancel.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.cancel.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.cancel; },
  kind(m) { return m.d.charge ? 'K' : 'J'; },
  // 這一刻可以取消成哪些動作
  targets(m, t = TUNE) {
    const d = m.d, A = d.st, B = A + d.ac;
    if (m.t < A) return Cancel.NONE;
    if (m.hitAny) return Cancel.kind(m) === 'J' ? Cancel.J_CONTACT : Cancel.K_CONTACT;
    if (Cancel.kind(m) === 'J' && m.t >= B && m.t < B + d.rc * Cancel.P(t).whiffChainFraction) return Cancel.J_WHIFF;
    return Cancel.NONE;
  },
  phase(m, t = TUNE) {
    const d = m.d, A = d.st, B = A + d.ac, P = V43C.ATTACK_PHASE;
    if (m.t < A) return P.STARTUP;
    if (Cancel.targets(m, t).size) return P.CANCEL;
    return m.t < B ? P.ACTIVE : P.RECOVERY;
  },
  // 依序試允許的動作；成立就回傳動作名稱（招式已經被換掉），都沒有就回傳 null
  run(f, set) {
    const c = f.c;
    if (set.has('Dodge')) {
      const e = c.pressed('block', false), vy = Number(c.held('down')) - Number(c.held('up'));
      if (e && ((e.x ?? c.dirX()) || (e.y ?? vy)) && f.defend()) return 'Dodge';   // 只有方向＋L（閃避）；單按 L 留在緩衝
    }
    if (set.has('Grab')) { const e = c.pressed('object'); if (e && f.beginObject(e)) return 'Grab'; }
    if (set.has('Dash')) {
      // L／Shift 合併（OVERDRIVE IMPACT）：方向＋L／Shift 也能取消成閃避／衝刺
      if (typeof RockCombat !== 'undefined' && RockCombat.merged() && !set.has('Dodge')) {
        const b = c.pressed('block', false), vy = Number(c.held('down')) - Number(c.held('up'));
        if (b && ((b.x ?? c.dirX()) || (b.y ?? vy)) && f.defend()) return 'Dash';
      }
      const e = c.pressed('dash', false);
      if (e && (f.tryChase(e.x, true) || (f.cd.DASH <= 0 && f.doDash(e.x ?? c.dirX(), e.y)))) { c.pressed('dash'); return 'Dash'; }
    }
    if (set.has('Jump') && c.pressed('jump', false) && Cancel.jump(f)) { c.pressed('jump'); return 'Jump'; }
    if (set.has('K') && !f.carried && (c.pressed('heavy') || c.held('heavy')) && f.enterChargeHeavy()) return 'K';
    if (set.has('J') && f.tryLight()) return 'J';
    return null;
  },
  // 跳躍取消：地上走第一版的起跳預備，空中用二段跳
  jump(f) {
    const F = C.F;
    if (f.onGround || f.coyote > 0) { f.move = null; f.setState('idle', 'cancel'); f.jumpSq = F.JUMP_SQUAT; return true; }
    if (f.airJumps > 0) { f.airJumps--; f.move = null; f.vy = -F.AIR_JUMP; f.setState('air', 'cancel'); if (typeof Mobility !== 'undefined') Mobility.arm(f); return true; }   // V4.4：二段跳也能放開 Space 截短
    return false;
  },
  // 投出對手後的收招：只收 K 或 Dash，時間到回中立
  updateThrowRecovery(f) {
    if (Cancel.run(f, Cancel.THROW)) return;
    if (f.stT >= Cancel.P().throwRecoverySec) f.setState(f.onGround ? 'idle' : 'air');
  },

  // ---------- Q：只送 SUMMON_REQUEST，不改主狀態 ----------
  canSummon(f) {
    if (f.ko || f.grabbedBy) return false;
    const s = f.sm.state;
    if (V44.STATE_TIER[s] === V44.TIER.FREE || CARRY_STATES.has(s)) return true;
    return f.state === 'attack' && !!f.move && Cancel.targets(f.move).has('Q');
  },
  summonKind(f) {
    const y = Number(f.c.held('down')) - Number(f.c.held('up')), K = V43C.SUMMON_TYPES;
    return y > 0 ? K.PLATFORM_LOW : y < 0 ? K.PLATFORM_AIR : K.WALL;
  },
  // 回傳送出的事件（沒送回傳 null）；舊格子世界的召喚照舊（接上 Track B 後由 SUMMON_REQUEST 取代）
  trySummon(f) {
    const c = f.c;
    if (!c.pressed('summon', false) || !Cancel.canSummon(f)) return null;
    c.pressed('summon');
    const g = f.g, e = V43C.make.summonRequest({ sourceId: f.idx, kind: Cancel.summonKind(f), requestId: `A-summon-${++Cancel.seq}` });
    if (g.bus) g.bus.emit(V43C.EVENTS.SUMMON_REQUEST, e);
    if (typeof g.summon === 'function') g.summon(f);
    return e;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Cancel.validate);
