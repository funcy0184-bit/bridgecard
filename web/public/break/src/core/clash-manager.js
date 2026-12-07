'use strict';
// =====================================================================
// V4.4 中央拼拳仲裁 ClashManager（Track A）：有來有回的剪刀石頭布（RPS）拉鋸
//
// 大力對碰（雙方力量和夠大，Combat.clash 判斷）由這裡統一處理：
//   - 進場：雙方「同一個模擬步」進 ClashFreeze（任一方進不去就兩邊都不凍）
//   - 最多 clashRps.maxRounds（3）回合；每回合交鋒窗 clashRps.roundWindowsSec（0.45 → 0.40 → 0.35 秒，動作時鐘）
//       K＝POWER 剛拳、J＝SPEED 破勢、L＝COUNTER 化勁（方向不影響）；K 贏 J、J 贏 L、L 贏 K（V44.clashOutcome）
//       選了立刻寫進 clashTell（給畫面畫架勢）；回合開始 feintAllowWindowSec（0.20 秒）內可以改一次（假動作），之後鎖定
//       還沒選的人在交鋒窗結束前都還能選；沒選＝輸給有選的人，兩邊都沒選＝平手
//       雙方都選了而且過了假動作時間 → 提早結算；不然交鋒窗結束結算
//   - 平手（DRAW）：送 CLASH_SHOCKWAVE（雙方總衝擊力）、拉鋸值不變，直接下一回合；第 3 回合平手＝雙方 ClashRecoil 結束
//   - 單回合勝（+1）：重擊層頓幀，輸的被震退、贏的往前逼近（凍結中滑行），無縫進下一回合
//   - 決勝（拉鋸到 ±winAdvantageTarget，或第 3 回合勝出）：雙方離開凍結，贏的用自己進場那招打出終結
//       （擊退 × finisherKbScale、穿透至少 finisherMinTier、finisher 旗標＝20 幀頓幀），送 FINISHER_TRIGGER
//   - 防單邊凍結：任何一方被別的原因帶離 ClashFreeze（重新開局、測試指定），另一方同一步一起放開；
//     每步心跳確認雙方都還在 ClashFreeze
// V4.3 的「Space／Shift 往上脫離」「方向＋L 繞背」照 V4.4 規格拿掉（L 一律是 COUNTER）
// 數值：clashRps（共用）＋ trackA.clash
// 載入：一般 <script>（全域多出 ClashManager）；執行時需要 V44、TUNE、Combat
// =====================================================================
class ClashManager {
  static KEYS = ['recoilPushVx', 'roundKnockVx', 'roundAdvanceVx', 'roundSlideDecel', 'finisherKbScale', 'finisherMinTier'];
  static TELL_FX = Object.freeze({ POWER: ['剛', '#ff5a3c'], SPEED: ['破', '#ffd23c'], COUNTER: ['化', '#46b4ff'] });
  static validate(t) {
    const a = t && t.trackA && t.trackA.clash, bad = [];
    for (const k of ClashManager.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.clash.${k}`);
    return bad;
  }
  constructor(g) { this.g = g; this.active = null; this.seq = 0; this.busy = false; this.log = []; this.last = null; this.lastRound = null; }
  get P() { return TUNE.trackA.clash; }
  get R() { return TUNE.clashRps; }
  // 這一回合的交鋒窗（秒）
  get windowSec() { const c = this.active, w = this.R.roundWindowsSec; return w[Math.min((c ? c.round : 1), w.length) - 1]; }
  reset() { this.active = null; this.busy = false; }
  side(f) { return this.active ? this.active.sides.find(s => s.f === f) || null : null; }
  isFrozen(f) { return !!this.side(f); }
  note(type, extra = {}) {
    const c = this.active;
    this.log.push({ type, id: c && c.id, round: c && c.round, step: this.g.step, t: c ? c.t : 0, ...extra });
    if (this.log.length > 40) this.log.shift();
  }
  // 給 CharacterRenderState：回合（1～3，沒在拼拳＝0）、自己的拉鋸值（-2～2）、架勢、勝負姿勢（滑行中）
  renderInfo(f) {
    const c = this.active, s = this.side(f);
    if (!s) return { clashRound: 0, clashAdvantage: 0, clashTell: null, pose: null };
    return { clashRound: c.round, clashAdvantage: s === c.sides[0] ? c.adv : -c.adv, clashTell: s.choice, pose: s.pose && f.vx ? s.pose : null };
  }

  // 進場：雙方同一步進 ClashFreeze
  begin(a, b, { x, y }) {
    if (this.active) this.cancel('restart');
    const sides = [a, b].map(f => ({ f, move: f.move, choice: null, changed: false, at: null, pose: null, tellFx: null }));
    this.active = { id: ++this.seq, x, y, t: 0, round: 1, adv: 0, rounds: [], sides, startStep: this.g.step };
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

  // 凍結中選招（tell＝POWER／SPEED／COUNTER）：第一次選、或假動作時間內改一次
  record(f, tell) {
    const s = this.side(f), c = this.active;
    if (!s || this.busy || !(tell in V44.CLASH_TELL)) return false;
    const F = this.R.feintAllowWindowSec;
    if (!s.choice) { s.choice = tell; s.at = c.t; }
    else if (tell !== s.choice && !s.changed && c.t < F - 1e-9) { s.choice = tell; s.changed = true; }
    else return false;
    s.pose = null;
    this.note('record', { who: f.idx, tell, feint: s.changed });
    this.tellFX(s);
    if (this.locked()) this.resolveRound('locked');
    return true;
  }
  // 雙方都選了、而且過了假動作時間（沒有人還能改）
  locked() { const c = this.active; return !!c && c.t >= this.R.feintAllowWindowSec - 1e-9 && c.sides.every(s => s.choice); }

  // 每個模擬步（Combat.step 開頭）：心跳、回合勝負的滑行、計時
  update(dt) {
    const c = this.active;
    if (!c || this.busy) return;
    if (c.sides.some(s => s.f.sm.state !== 'ClashFreeze')) { this.cancel('desync'); return; }
    const d = this.P.roundSlideDecel * dt;
    for (const s of c.sides) { const f = s.f; if (f.vx) f.vx = Math.abs(f.vx) <= d ? 0 : f.vx - Math.sign(f.vx) * d; f.vy = 0; }
    c.t += dt;
    if (c.t >= this.windowSec - 1e-9) this.resolveRound('timeout');
    else if (this.locked()) this.resolveRound('locked');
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
    try { for (const s of c.sides) { this.clearTellFX(s); this.release(s.f); } } finally { this.busy = false; }
    this.note('cancel', { reason });
    this.active = null;
  }

  // 結算這一回合
  resolveRound(reason) {
    const c = this.active; if (!c) return null;
    const R = this.R, [A, B] = c.sides, o = V44.clashOutcome(A.choice, B.choice);
    const res = { id: c.id, round: c.round, reason, t: Math.round(c.t * 1000) / 1000, choices: [A.choice, B.choice], feints: [A.changed, B.changed],
      outcome: o === 0 ? 'DRAW' : 'WIN', winner: null, adv: c.adv, decisive: false };
    this.busy = true;
    let end = null;
    try {
      for (const s of c.sides) this.clearTellFX(s);
      if (o === 0) {
        this.drawShock(c, res);
        if (c.round >= R.maxRounds) end = this.finishDraw(c, res);
      } else {
        const win = o > 0 ? A : B, lose = o > 0 ? B : A;
        c.adv = Math.max(-R.winAdvantageTarget, Math.min(R.winAdvantageTarget, c.adv + o));
        res.winner = win.f.idx; res.adv = c.adv;
        if (Math.abs(c.adv) >= R.winAdvantageTarget || c.round >= R.maxRounds) end = this.finisher(c, win, lose, res);
        else this.roundWin(c, win, lose);
      }
    } finally { this.busy = false; }
    c.rounds.push(res); this.lastRound = res;
    this.note('round', res);
    if (end) {
      this.last = { id: c.id, rounds: c.rounds, ...end };
      this.note('end', this.last);
      this.active = null;
    } else this.nextRound(c);
    return res;
  }
  nextRound(c) {
    c.round++; c.t = 0;
    for (const s of c.sides) { s.choice = null; s.changed = false; s.at = null; }
  }
  // 平手：雙方總衝擊力的 CLASH_SHOCKWAVE（場景據此破壞周圍建築）＋現有的大對碰演出
  drawShock(c, res) {
    const g = this.g, totalForce = c.sides.reduce((n, s) => n + Combat.moveData(s.f, s.move, c.x, c.y).kb, 0);
    res.totalForce = totalForce;
    const e = V44.make.clashShockwave({ eventId: `A-clash-${c.id}-${c.round}`, position: { x: c.x, y: c.y }, totalForce });
    if (g.bus) g.bus.emit(V44.EVENTS.CLASH_SHOCKWAVE, e);
    if (g.clashFX) g.clashFX(c.x, c.y, c.sides.reduce((n, s) => n + Combat.strength(s.f, s.move), 0), c.sides[0].f, c.sides[1].f, true, null);
  }
  // 第 3 回合還是平手：雙方 ClashRecoil 結束
  finishDraw(c) {
    for (const s of c.sides) { s.f.clashMove = null; s.f.setState('recoil'); s.f.vx = -s.f.facing * this.P.recoilPushVx; }
    return { winner: null, tie: true, decisive: false };
  }
  // 單回合勝：短頓幀（重擊層），輸的震退、贏的逼近（凍結中滑行，update 減速）
  roundWin(c, win, lose) {
    const g = this.g, P = this.P, dir = Math.sign(lose.f.x - win.f.x) || win.f.facing;
    lose.f.vx = dir * P.roundKnockVx; win.f.vx = dir * P.roundAdvanceVx;
    win.pose = 'WIN_PUSH'; lose.pose = 'LOSE_STAGGER';
    if (g.hitstop) g.hitstop(TUNE.impact.hitstopFrames.heavy / 60);
    if (g.fx && !V44.vfxRenderer) {
      g.fx.text(win.f.x, win.f.y - 150, c.adv ? '壓制' : '扳回', 26, win.f.ch ? win.f.ch.color : '#fff', 0.5, { rot: 0 });
      g.fx.ring(c.x, c.y, 8, 120, 0.25, '#ffffff', 4);
    }
    if (g.sfx && g.sfx.clash) g.sfx.clash(0.7);
  }
  // 決勝：雙方離開凍結，贏的用進場那招打出終結（20 幀頓幀、轟飛穿牆），送 FINISHER_TRIGGER
  finisher(c, win, lose, res) {
    const g = this.g, P = this.P;
    for (const s of c.sides) { s.f.clashMove = null; this.release(s.f); }   // 先離開凍結（Tier 0 擋命中）
    win.f.vx = 0;
    const hit = Combat.moveData(win.f, win.move, lose.f.x, lose.f.y - 44);
    hit.kb *= P.finisherKbScale; hit.tier = Math.max(hit.tier ?? win.f.tier ?? 0, P.finisherMinTier);
    hit.finisher = true; hit.unblockable = true; hit.heavy = true; hit.clashDecisive = true;
    // V4.4 臨界擊潰：輸的人已經在臨界 → 這一擊就是臨界終結（CRITICAL_CLASH，會 KO；src/combat/critical.js）
    const kind = typeof Critical !== 'undefined' && Critical.isCritical(lose.f) ? V44.FINISHER_KIND.CRITICAL_CLASH : V44.FINISHER_KIND.CLASH_DECISIVE;
    const result = Combat.applyHit(g, win.f, lose.f, hit);
    const n = Math.hypot(hit.dirX, hit.dirY) || 1, frames = TUNE.impact.hitstopFrames.finisherMax;
    const e = V44.make.finisherTrigger({ eventId: `A-finisher-${c.id}`, sourceId: win.f.idx, targetId: lose.f.idx, kind,
      position: { x: c.x, y: c.y }, direction: { x: hit.dirX / n, y: hit.dirY / n }, baseForce: hit.kb, hitstopFrames: frames,
      battleMomentum: typeof Momentum !== 'undefined' ? Momentum.normalized(win.f) : 0 });
    if (g.bus) g.bus.emit(V44.EVENTS.FINISHER_TRIGGER, e);
    if (g.fx && !V44.vfxRenderer) g.fx.text(c.x, c.y - 120, '決勝！！', 56, '#ffffff', 0.9, { rot: -0.05 });
    res.decisive = true; res.finisher = { kind, kb: Math.round(hit.kb), tier: hit.tier, result };
    return { winner: win.f.idx, tie: false, decisive: true, kind, result };
  }

  // ---------- 架勢的佔位顯示（Track B 註冊特效插槽之前；之後由 GPT 依 clashTell 畫） ----------
  tellFX(s) {
    const g = this.g; this.clearTellFX(s);
    if (!g.fx || !g.fx.text || V44.vfxRenderer) return;
    const [str, color] = ClashManager.TELL_FX[s.choice];
    g.fx.text(s.f.x, s.f.y - 128, str, 34, color, Math.max(0.1, this.windowSec - this.active.t + 0.05), { rot: 0, vy: 0 });
    s.tellFx = g.fx.texts[g.fx.texts.length - 1];
  }
  clearTellFX(s) { if (s.tellFx) { s.tellFx.life = 0; s.tellFx = null; } }
}
if (typeof Tuning !== 'undefined') Tuning.validators.push(ClashManager.validate);
