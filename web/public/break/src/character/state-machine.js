'use strict';
// =====================================================================
// V4.3／V4.4 雙層狀態機（Track A）
//
// 主狀態（V44.STATE_TIER 的 28 個＋KO；V4.4 把 Dash 改名 DashOmni、多 AttackUpLight／AttackUpHeavy）只能經由唯一入口 TryChangeState(next, priority, opts) 切換：
//   規則 1 外部打斷（被打、被抓、拼拳）：priority ≤ 目前層級才成立（數字越小越優先）
//   規則 2 自己結束或取消窗口（reason 'self'／'cancel'）：一律可以切
//   規則 3 目前在 Tier 0：只能自己結束，或被另一個 Tier 0 取代（規則 1 自然做到：只有 priority 0 ≤ 0）
//   KO 是終止狀態：除了重新開局（reason 'force'）什麼都不收
// 每次切換一定是「舊.exit → apply → 新.enter」；exit 是唯一做清理的地方。
// hook 裡再要求切換會排進佇列，等這次切換做完才處理，不會跳過任何 exit。
//
// 正交子系統（頓幀、輸入緩衝、戰勢、殘骸持有）不在這裡，由各自模組處理。
// 載入：一般 <script>（全域多出 StateMachine、primaryOf、FIGHTER_STATE_HOOKS）；需要先載入 contracts.js
// =====================================================================
class StateMachine {
  constructor({ initial = 'Idle', tierOf = s => V44.STATE_TIER[s], hooks = {}, owner = null, historyLimit = 40 } = {}) {
    if (tierOf(initial) === undefined) throw new Error(`StateMachine：沒有這個狀態 ${initial}`);
    this.tierOf = tierOf; this.hooks = hooks; this.owner = owner; this.historyLimit = historyLimit;
    this.state = initial; this.t = 0; this.busy = false; this.queue = [];
    this.history = []; this.rejected = 0;
  }
  get tier() { return this.tierOf(this.state); }
  // 只問不切：外部用這個優先權打斷得了現在的狀態嗎（攻擊判定在扣血之前先問）
  canInterrupt(priority) { return this.state !== 'KO' && priority <= this.tier; }
  allows(next, priority, reason) {
    if (reason === 'force') return true;
    if (this.state === 'KO') return false;
    if (reason === 'self' || reason === 'cancel') return true;
    return priority <= this.tier;
  }
  // opts.reason：'external'（預設）／'self'／'cancel'／'force'
  // opts.apply：在 exit 與 enter 之間執行（角色用來同步舊的字串狀態）
  // opts.reenter：同一個主狀態也重跑 exit／enter（例如連續被打，重新進入硬直）
  // 回傳 true＝已切換或已排入佇列；false＝被規則擋下（不會呼叫任何 hook 或 apply）
  TryChangeState(next, priority = this.tierOf(next), opts = {}) {
    if (this.tierOf(next) === undefined) throw new Error(`StateMachine：沒有這個狀態 ${next}`);
    const reason = opts.reason || 'external';
    if (this.busy) { this.queue.push([next, priority, opts]); return true; }
    if (!this.allows(next, priority, reason)) {
      this.rejected++; this.log({ from: this.state, to: next, reason, ok: false, legacy: opts.legacy });
      return false;
    }
    const prev = this.state, change = prev !== next || !!opts.reenter;
    this.busy = true;
    try {
      if (change) this.hooks[prev]?.exit?.(this.owner, next, reason);
      opts.apply?.();
      if (change) {
        this.state = next; this.t = 0;
        this.log({ from: prev, to: next, reason, ok: true, legacy: opts.legacy });
        this.hooks[next]?.enter?.(this.owner, prev, reason);
      }
    } finally { this.busy = false; }
    while (this.queue.length && !this.busy) { const [n, p, o] = this.queue.shift(); this.TryChangeState(n, p, o); }
    return true;
  }
  // 重新開局：所有欄位已經重設，直接回到初始狀態（不跑 hook，佇列清空）
  reset(state = 'Idle') {
    if (this.tierOf(state) === undefined) throw new Error(`StateMachine：沒有這個狀態 ${state}`);
    this.state = state; this.t = 0; this.queue.length = 0; this.busy = false;
    this.log({ from: null, to: state, reason: 'reset', ok: true });
  }
  update(dt) { this.t += dt; this.hooks[this.state]?.update?.(this.owner, dt); }
  log(entry) { this.history.push(entry); if (this.history.length > this.historyLimit) this.history.shift(); }
}

// ---------- 現有 27 個字串狀態 → V4.3 主狀態（計畫書 3.1 對照表） ----------
const LEGACY_PRIMARY = Object.freeze({
  idle: 'Idle', crouch: 'Idle', walk: 'Run', run: 'Run', air: 'AirFall',
  dash: 'DashOmni', chase: 'DashOmni', dodge: 'Dodge',
  attack: 'AttackNormal', chargeHeavy: 'ChargeHold',
  block: 'Guard', blockstun: 'Guard', parry: 'Guard',
  grabStart: 'GrabStartup', pickup: 'GrabStartup', throw: 'ThrowRelease', held: 'Grabbed',
  hitstun: 'Hitstun', launched: 'LaunchFly', tech: 'LaunchFly', embedded: 'WallEmbedded',
  knockdown: 'Knockdown', getup: 'Knockdown',
  clashFreeze: 'ClashFreeze', clash: 'ClashRecoil', recoil: 'ClashRecoil', ko: 'KO',
});
const HEAVY_MOVES = new Set(['heavy', 'heavyUp', 'slam']);
const UP_MOVES = Object.freeze({ upper: 'AttackUpLight', heavyUp: 'AttackUpHeavy' });   // W+J／W+K
const DIVE_MOVES = new Set(['stomp', 'meteor']);   // 空中 S+J／S+K
// 依角色當下的情況決定主狀態（空中上升／下降、哪一招、手上有沒有抓人）
function primaryOf(legacy, f = {}) {
  let p = LEGACY_PRIMARY[legacy];
  if (!p) throw new Error(`primaryOf：沒有這個舊狀態 ${legacy}`);
  if (legacy === 'air') p = f.wallSlide ? 'WallSlide' : f.wallJumpLock > 0 && f.vy < 0 ? 'WallJump' : f.vy < 0 ? (f.airJumps === 0 ? 'DoubleJump' : 'Jump') : 'AirFall';   // V4.4：滑牆、蹬牆跳
  else if (legacy === 'hitstun' && f.chargeBroken) p = 'ChargeBroken';   // 蓄力中被打斷的硬直
  else if (legacy === 'attack') {
    const id = f.move?.id;
    p = DIVE_MOVES.has(id) ? 'AttackDiveSmash' : UP_MOVES[id] || (HEAVY_MOVES.has(id) || f.move?.charge > 0 ? 'AttackHeavy' : 'AttackNormal');
  }
  // 抓著人：Tier 2 以下（防禦、攻擊、機動）都算攜帶中；被打、被抓、拼拳時舊流程會先放手
  if (f.grabTarget && V44.STATE_TIER[p] >= V44.TIER.GRAB_GUARD) p = f.grabDrag && legacy === 'dash' ? 'CarryDashDrag' : 'CarryOpponent';
  return p;
}

// ---------- 角色的 exit／enter（清理只在 exit 做） ----------
// 防卡死鐵律 3：解綁只在持有者的 Carry OnExit 做。Fighter.releaseGrab 在狀態機切換中（busy）才真的解綁，
// 平常呼叫則是請狀態機離開攜帶，再由這個 exit 回頭解綁（src/combat/grab.js）
function carryExit(f, to) {
  if (to === 'CarryOpponent' || to === 'CarryDashDrag') return;
  if (f.grabTarget) f.releaseGrab();     // 不管怎麼離開攜帶，手上的人一定放掉，不會留下單邊引用
}
const FIGHTER_STATE_HOOKS = {
  ChargeHold: {
    exit(f, to) {
      if (to === 'AttackHeavy' || to === 'AttackUpHeavy' || to === 'AttackDiveSmash' || to === 'AttackNormal') return;   // 放開 K 出招：正常結束
      const bus = f.g && f.g.bus;      // 被打、被抓、閃避脫離、取消：浮空碎石全數墜落
      if (bus) bus.emit(V43C.EVENTS.CHARGE_BROKEN, V43C.make.chargeBroken({ sourceId: f.idx, position: { x: f.x, y: f.y } }));
    },
  },
  Grabbed: {
    enter(f) { f.ghost = true; },      // 鐵律 1：被抓期間關掉碰撞，只釘在持有者的錨點上
    exit(f) {                          // 防卡死：不管被什麼方式帶離 Grabbed，雙方的抓握引用都清乾淨
      f.ghost = false;
      const h = f.grabbedBy;
      if (!h) return;
      f.grabbedBy = null;
      // 持有者那邊交給它自己的 Carry exit 解綁；不是完整角色（沒有 releaseGrab）就直接清引用
      if (h.grabTarget === f) { if (typeof h.releaseGrab === 'function') h.releaseGrab(); else { h.grabTarget = null; h.grabDrag = false; } }
      if (h.syncState) h.syncState();
    },
  },
  WallEmbedded: { exit(f) { f.embedHost = null; } },   // 鐵律 4：宿主引用只活在嵌牆期間
  ClashFreeze: { exit(f) { const M = f.g && f.g.clashManager; if (M) M.onExit(f); } },   // 防單邊凍結：被別的原因帶離，另一方同一步一起放開
  CarryOpponent: { exit: carryExit },
  CarryDashDrag: { exit: carryExit },
};
