'use strict';
// =====================================================================
// V4.3 中央拼拳仲裁 ClashManager（Track A）
//
// 大力對碰（雙方力量和夠大）由這裡統一處理，不再由兩個角色各自計時：
//   - 進場：雙方「同一個模擬步」進 ClashFreeze（任一方進不去就兩邊都不凍）
//   - 凍結 clash.freezeDurationSec（0.35 秒，動作時鐘）內，每人只記第一個輸入：
//       K          ＝比力量：雙方都按 K 立刻結算；只有一方按就等時間到，按的那方贏
//       方向＋L    ＝繞到對方背後（背後是牆就往後閃），立刻結算
//       Space／Shift＝往上脫離，立刻結算
//   - 結算：雙方「同一個模擬步」離開 ClashFreeze。有人脫離／繞背時，選了 K 的人揮空進 ClashRecoil；
//     沒人脫離就比力量：贏的打中對方、平手雙方 ClashRecoil 並送 CLASH_SHOCKWAVE（雙方總力）
//   - 防單邊凍結：任何一方被別的原因帶離 ClashFreeze（重新開局、測試指定），另一方同一步一起放開；
//     每步心跳確認雙方都還在 ClashFreeze
// 數值：trackA.clash（V4.4 過渡期；C5 改成 clashRps）
// 載入：一般 <script>（全域多出 ClashManager）；執行時需要 V43C、TUNE、Combat、Grab
// =====================================================================
class ClashManager {
  static KEYS = ['freezeDurationSec', 'winRatio', 'recoilPushVx', 'launchVy', 'circleOffsetPx', 'circleInvulnSec', 'circleDashSec', 'fallbackDodgeVx'];
  static validate(t) {
    const a = t && t.trackA && t.trackA.clash, bad = [];
    for (const k of ClashManager.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.clash.${k}`);
    return bad;
  }
  constructor(g) { this.g = g; this.active = null; this.seq = 0; this.busy = false; this.log = []; }
  get freezeSec() { return TUNE.trackA.clash.freezeDurationSec; }   // 過渡：C5 換成 clashRps 的每回合交鋒窗
  get P() { return TUNE.trackA.clash; }
  reset() { this.active = null; this.busy = false; }
  side(f) { return this.active ? this.active.sides.find(s => s.f === f) || null : null; }
  isFrozen(f) { return !!this.side(f); }
  note(type, extra = {}) {
    const c = this.active;
    this.log.push({ type, id: c && c.id, step: this.g.step, t: c ? c.t : 0, ...extra });
    if (this.log.length > 40) this.log.shift();
  }

  // 進場：雙方同一步進 ClashFreeze
  begin(a, b, { x, y }) {
    if (this.active) this.cancel('restart');
    const sides = [a, b].map(f => ({ f, move: f.move, choice: null, dir: 0, at: null }));
    this.active = { id: ++this.seq, x, y, t: 0, sides, startStep: this.g.step };
    this.busy = true;
    let ok = true;
    try {
      for (const s of sides) {
        s.f.clashMove = s.move; s.f.move = null; s.f.vx = s.f.vy = 0;
        if (!s.f.setState('clashFreeze', 'external')) { ok = false; break; }
      }
    } finally { this.busy = false; }
    if (!ok) { this.cancel('blocked'); return false; }
    this.note('begin');
    return true;
  }

  // 凍結中記輸入（每人只記第一個）；脫離／繞背、或雙方都按 K 就立刻結算
  record(f, choice, dir = 0) {
    const s = this.side(f);
    if (!s || s.choice || this.busy) return false;
    s.choice = choice; s.dir = dir; s.at = this.active.t;
    this.note('record', { who: f.idx, choice });
    if (choice !== 'heavy' || this.active.sides.every(x => x.choice === 'heavy')) this.resolve('input');
    return true;
  }

  // 每個模擬步（Combat.step 開頭）：心跳＋計時
  update(dt) {
    const c = this.active;
    if (!c || this.busy) return;
    if (c.sides.some(s => s.f.sm.state !== 'ClashFreeze')) { this.cancel('desync'); return; }
    c.t += dt;
    if (c.t >= this.freezeSec - 1e-9) this.resolve('timeout');
  }

  // 被別的原因帶離 ClashFreeze（ClashFreeze 的 exit hook 呼叫）：另一方同一步一起放開
  onExit(f) { if (!this.busy && this.side(f)) this.cancel('exit'); }

  // 放回中立（idle／air），清掉凍結中保留的招式
  release(f) {
    f.clashMove = null;
    if (f.sm.state === 'ClashFreeze') f.setState(f.onGround ? 'idle' : 'air');
  }
  cancel(reason) {
    const c = this.active; if (!c) return;
    this.busy = true;
    try { for (const s of c.sides) this.release(s.f); } finally { this.busy = false; }
    this.note('cancel', { reason });
    this.active = null;
  }

  // 繞背：落在對方背後 circleOffsetPx（被牆擋就縮短距離；完全沒位置就往後閃）
  circle(f, o) {
    const P = this.P, side = sgn(o.x - f.x) || f.facing, w = this.g.world;
    let tx = null;
    for (let off = P.circleOffsetPx; off >= 0; off -= 4) {
      const x = o.x + side * off;
      if (Grab.boxClear(w, x, f.y, f.w, f.h)) { tx = x; break; }
    }
    f.invuln = P.circleInvulnSec; f.dashT = P.circleDashSec;
    if (tx !== null) { f.x = tx; f.vx = 0; f.facing = -side; } else f.vx = -side * P.fallbackDodgeVx;
    f.setState('dodge');
    return tx !== null;
  }

  // 結算：雙方同一步離開 ClashFreeze
  resolve(reason) {
    const c = this.active; if (!c) return null;
    const g = this.g, P = this.P, [A, B] = c.sides;
    const escaped = c.sides.filter(s => s.choice === 'launch' || s.choice === 'circle');
    const out = { id: c.id, reason, choices: [A.choice, B.choice], winner: null, tie: false, escaped: escaped.map(s => s.f.idx) };
    this.busy = true;
    try {
      for (const s of c.sides) s.f.clashMove = null;
      if (escaped.length) {
        for (const s of c.sides) {
          const f = s.f, o = s === A ? B.f : A.f;
          if (s.choice === 'launch') { f.vy = -P.launchVy; f.onGround = false; f.setState('air'); }
          else if (s.choice === 'circle') out.circled = this.circle(f, o);
          else if (s.choice === 'heavy') { f.setState('recoil'); f.vx = -f.facing * P.recoilPushVx; }   // 對方跑了，K 揮空（凍結自己結束，直接進 ClashRecoil）
          else this.release(f);
        }
      } else {
        // 比力量：只有一方按 K＝那方贏；都按或都沒按＝力量比例超過 winRatio 才分勝負
        const pa = Combat.strength(A.f, A.move), pb = Combat.strength(B.f, B.move);
        let win = null;
        if (A.choice === 'heavy' && B.choice !== 'heavy') win = A;
        else if (B.choice === 'heavy' && A.choice !== 'heavy') win = B;
        else if (pa > pb * P.winRatio) win = A;
        else if (pb > pa * P.winRatio) win = B;
        out.power = [pa, pb];
        if (win) {
          const lose = win === A ? B : A;
          out.winner = win.f.idx;
          for (const s of c.sides) { this.release(s.f); s.f.vx = -s.f.facing * P.recoilPushVx; }   // 先離開凍結（Tier 0 擋命中）
          Combat.applyHit(g, win.f, lose.f, Combat.moveData(win.f, win.move, lose.f.x, lose.f.y - 44));
        } else {
          out.tie = true;
          for (const s of c.sides) { s.f.setState('recoil'); s.f.vx = -s.f.facing * P.recoilPushVx; }
          const totalForce = c.sides.reduce((n, s) => n + Combat.moveData(s.f, s.move, c.x, c.y).kb, 0);
          const e = V43C.make.clashShockwave({ eventId: `A-clash-${c.id}`, position: { x: c.x, y: c.y }, totalForce });
          out.totalForce = totalForce;
          if (g.bus) g.bus.emit(V43C.EVENTS.CLASH_SHOCKWAVE, e);
        }
      }
      for (const s of c.sides) if (s.f.sm.state === 'ClashFreeze') this.release(s.f);   // 保底：結算完一定雙方都離開
    } finally { this.busy = false; }
    this.note('resolve', out);
    this.active = null; this.last = out;
    return out;
  }
}
if (typeof Tuning !== 'undefined') Tuning.validators.push(ClashManager.validate);
