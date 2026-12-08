'use strict';
// =====================================================================
// V4.4 定稿 06：零猜拳純物理拼拳 ClashManager（Track A，D3 取代剪刀石頭布）
//
// 雙方重擊／蓄力／衝刺拳同一步對碰、而且力量夠大（Combat.clash 判斷）時，由這裡處理：
//   動能＝Combat.moveData(...).kb（招式基礎力 × 蓄力倍率 × 戰勢 × 俯衝，加上衝刺繼承的速度）
//   - 冷卻：上一次拼拳結束後 cooldownSec（4 秒）內不再進拼拳（照一般對碰彈開／壓制，不拖戲）
//   - 懸殊（強的 ÷ 弱的 ≥ evenRatio）：不凍結，強的直接打穿對方拳頭（擊退 × punchThroughKbScale、穿透至少 punchThroughMinTier、
//     不能擋）；對手在臨界＝臨界終結 CRITICAL_CLASH（20 幀、FINISHER_TRIGGER）
//   - 勢均力敵：雙方同一步進 ClashFreeze，微時停 freezeSec（0.35 秒，動作時鐘），不比連打、不猜顏色：
//       按住 K＝硬頂（PUSH）；方向＋L／Space／Shift＝借力拉開（PULL：閃避／高跳上屋頂／衝刺）
//     時間到結算：
//       雙方硬頂 → 中心引爆：CLASH_SHOCKWAVE（雙方總動能），震碎周圍整排建築，雙方各自震退
//       一方硬頂、一方拉開 → 拉開的人照選的方式脫身，硬頂的人撲空往前踉蹌（ClashRecoil）
//       一方硬頂、一方沒反應 → 硬頂的人打穿：拼拳決勝終結 CLASH_DECISIVE（臨界中＝CRITICAL_CLASH）
//       雙方拉開 → 各自脫身；都沒反應 → 雙方彈開
//   - 拼拳對碰頓幀：物理參數表 trackA.hitstop.clashFrames（11 幀）
//   - 防單邊凍結：任何一方被別的原因帶離 ClashFreeze，另一方同一步一起放開；每步心跳確認雙方都還在 ClashFreeze
// 給 CharacterRenderState（合約欄位不變、意義改了）：clashRound＝微時停中 1、其他 0；clashAdvantage＝自己的動能優勢 -1～1；
//   clashTell＝POWER（正在硬頂）／SPEED（選了拉開）／null
// 數值：trackA.clash；共用區段 clashRps 留在調校檔（合約要求），這裡不再讀
// =====================================================================
class ClashManager {
  static KEYS = ['evenRatio', 'freezeSec', 'cooldownSec', 'punchThroughKbScale', 'punchThroughMinTier', 'pushKnockVx', 'pushKnockVy',
    'detonateRadiusPx', 'detonatePowerScale', 'whiffLungeVx', 'pullDodgeVx', 'pullDodgeInvulnSec', 'pullJumpVy', 'recoilPushVx', 'finisherKbScale', 'finisherMinTier'];
  static validate(t) {
    const a = t && t.trackA && t.trackA.clash, bad = [];
    for (const k of ClashManager.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.clash.${k}`);
    if (!bad.length && a.evenRatio <= 1) bad.push('trackA.clash.evenRatio 要 > 1');
    if (!bad.length && a.freezeSec <= 0) bad.push('trackA.clash.freezeSec 要 > 0');
    return bad;
  }
  constructor(g) { this.g = g; this.active = null; this.seq = 0; this.busy = false; this.log = []; this.last = null; this.cooldownUntil = -Infinity; }
  get P() { return TUNE.trackA.clash; }
  // 微時停長度（給 CharacterRenderState 算進度）
  get windowSec() { return this.P.freezeSec; }
  reset() { this.active = null; this.busy = false; this.cooldownUntil = -Infinity; }
  side(f) { return this.active ? this.active.sides.find(s => s.f === f) || null : null; }
  isFrozen(f) { return !!this.side(f); }
  ready() { return !this.active && this.g.time >= this.cooldownUntil - 1e-9; }
  note(type, extra = {}) {
    const c = this.active;
    this.log.push({ type, id: c && c.id, step: this.g.step, t: c ? c.t : 0, ...extra });
    if (this.log.length > 40) this.log.shift();
  }
  // 一招的總動能
  static energy(f, m, x, y) { return Combat.moveData(f, m, x, y).kb; }
  pushing(s) { return !s.pull && !!s.f.c && !!s.f.c.held && s.f.c.held('heavy'); }
  renderInfo(f) {
    const c = this.active, s = this.side(f);
    if (!s) return { clashRound: 0, clashAdvantage: 0, clashTell: null, pose: null };
    const o = c.sides.find(x => x !== s), adv = clamp((s.energy / Math.max(1, o.energy) - 1) / (this.P.evenRatio - 1), -1, 1);
    return { clashRound: 1, clashAdvantage: adv, clashTell: s.pull ? 'SPEED' : this.pushing(s) ? 'POWER' : null, pose: null };
  }

  // Combat.clash 呼叫：大力對碰。回傳 'punch'（懸殊打穿）／'freeze'（勢均力敵進微時停）／null（凍不起來，交回一般對碰）
  collide(a, b, { x, y }) {
    const g = this.g, P = this.P, ea = ClashManager.energy(a, a.move, x, y), eb = ClashManager.energy(b, b.move, x, y);
    const ratio = Math.max(ea, eb) / Math.max(1, Math.min(ea, eb));
    if (g.hitstop) g.hitstop(TUNE.trackA.hitstop.clashFrames / 60, V44.HITSTOP_TIER.CHARGE_MID);   // 物理參數表：拼拳對碰 11 幀
    if (ratio >= P.evenRatio - 1e-9) {
      const win = ea >= eb ? a : b, lose = win === a ? b : a;
      const res = this.punchThrough(win, lose, win.move, { x, y }, 'lopsided');
      this.last = { id: ++this.seq, kind: 'PUNCH_THROUGH', energies: [ea, eb], ratio, winner: win.idx, ...res };
      this.note('punch', this.last);
      this.cooldownUntil = g.time + P.cooldownSec;
      return 'punch';
    }
    return this.begin(a, b, { x, y }, [ea, eb]) ? 'freeze' : null;
  }

  // 勢均力敵：雙方同一步進 ClashFreeze（任一方進不去就兩邊都不凍）
  begin(a, b, { x, y }, energies = null) {
    if (this.active) this.cancel('restart');
    const e = energies || [a, b].map(f => ClashManager.energy(f, f.move, x, y));
    const sides = [a, b].map((f, i) => ({ f, move: f.move, energy: e[i], pull: null }));
    this.active = { id: ++this.seq, x, y, t: 0, sides, startStep: this.g.step, energies: e };
    this.busy = true;
    let ok = true;
    try {
      for (const s of sides) {
        s.f.clashMove = s.move; s.f.move = null; s.f.vx = s.f.vy = 0;
        if (!s.f.setState('clashFreeze', 'external')) { ok = false; break; }
      }
    } finally { this.busy = false; }
    if (!ok) { this.cancel('blocked'); return false; }
    this.note('begin', { energies: e });
    return true;
  }

  // 微時停中選「借力拉開」：kind＝dodge（方向＋L）／jump（Space）／dash（Shift）；dir＝水平方向。第一次選了就鎖定
  pull(f, kind, dir = 0) {
    const s = this.side(f);
    if (!s || this.busy || s.pull || !['dodge', 'jump', 'dash'].includes(kind)) return false;
    s.pull = { kind, dir: Math.sign(dir) || 0, t: this.active.t };
    this.note('pull', { who: f.idx, kind, dir: s.pull.dir });
    return true;
  }

  // 每個模擬步（Combat.step 開頭）：心跳、計時
  update(dt) {
    const c = this.active;
    if (!c || this.busy) return;
    if (c.sides.some(s => s.f.sm.state !== 'ClashFreeze')) { this.cancel('desync'); return; }
    for (const s of c.sides) { s.f.vx = 0; s.f.vy = 0; }
    c.t += dt;
    if (c.t >= this.P.freezeSec - 1e-9) this.resolve();
  }

  onExit(f) { if (!this.busy && this.side(f)) this.cancel('exit'); }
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

  // 微時停結束結算
  resolve() {
    const c = this.active; if (!c) return null;
    const [A, B] = c.sides, intent = s => s.pull ? 'PULL' : this.pushing(s) ? 'PUSH' : 'NONE';
    const ia = intent(A), ib = intent(B), res = { id: c.id, intents: [ia, ib], pulls: [A.pull, B.pull], energies: c.energies, t: Math.round(c.t * 1000) / 1000 };
    this.busy = true;
    let out;
    try {
      if (ia === 'PUSH' && ib === 'PUSH') out = this.detonate(c);
      else if (ia === 'PUSH' && ib === 'NONE') out = this.decisive(c, A, B);
      else if (ib === 'PUSH' && ia === 'NONE') out = this.decisive(c, B, A);
      else {
        for (const s of c.sides) {
          const other = s === A ? B : A;
          if (s.pull) this.escape(s);
          else if (this.pushing(s) && other.pull) this.whiff(s);
          else this.bounce(s);
        }
        out = { kind: ia === 'PULL' && ib === 'PULL' ? 'BOTH_PULL' : ia === 'PULL' || ib === 'PULL' ? 'PULL_AWAY' : 'BOUNCE' };
      }
    } finally { this.busy = false; }
    this.last = { ...res, ...out };
    this.note('end', this.last);
    this.active = null;
    this.cooldownUntil = this.g.time + this.P.cooldownSec;
    return this.last;
  }

  // 雙方硬頂：中心引爆（雙方總動能），震碎周圍建築、雙方各自震退
  detonate(c) {
    const g = this.g, P = this.P, totalForce = c.energies[0] + c.energies[1];
    const e = V44.make.clashShockwave({ eventId: `A-clash-${c.id}`, position: { x: c.x, y: c.y }, totalForce });
    if (g.bus) g.bus.emit(V44.EVENTS.CLASH_SHOCKWAVE, e);
    const strength = c.sides.reduce((n, s) => n + Combat.strength(s.f, s.move), 0);
    if (g.clashFX) g.clashFX(c.x, c.y, strength, c.sides[0].f, c.sides[1].f, true, null);
    const tier = Math.max(2, ...c.sides.map(s => s.f.tier));
    if (g.world && g.world.damageCircle) g.world.damageCircle(c.x, c.y, P.detonateRadiusPx, clamp(totalForce * P.detonatePowerScale, 55, 900) * C.DESTRUCT.TIER[tier], tier, { fromX: c.x, fromY: c.y, src: null, power: totalForce * P.detonatePowerScale });
    for (const s of c.sides) {
      const away = Math.sign(s.f.x - c.x) || -s.f.facing;
      this.release(s.f); s.f.setState('recoil', 'external');
      s.f.vx = away * P.pushKnockVx; s.f.vy = P.pushKnockVy; s.f.onGround = false;
    }
    return { kind: 'DETONATE', totalForce };
  }
  // 硬頂對上沒反應：打穿＝拼拳決勝終結
  decisive(c, win, lose) {
    const res = this.punchThrough(win.f, lose.f, win.move, c, 'decisive');
    return { kind: 'DECISIVE', winner: win.f.idx, ...res };
  }
  // 打穿：懸殊（lopsided，不凍結，臨界中才算終結）或決勝（decisive，一定是終結）
  punchThrough(win, lose, move, pos, why) {
    const g = this.g, P = this.P;
    for (const f of [win, lose]) { f.clashMove = null; if (f.sm.state === 'ClashFreeze') this.release(f); }
    const critical = typeof Critical !== 'undefined' && Critical.isCritical(lose);
    const finisher = why === 'decisive' || critical;
    const hit = Combat.moveData(win, move, lose.x, lose.y - 44);
    hit.kb *= finisher ? P.finisherKbScale : P.punchThroughKbScale;
    hit.tier = Math.max(hit.tier ?? win.tier ?? 0, finisher ? P.finisherMinTier : P.punchThroughMinTier);
    hit.unblockable = true; hit.heavy = true; hit.clashPunch = true;
    if (finisher) { hit.finisher = true; hit.clashDecisive = true; }
    lose.move = null; lose.invuln = 0;
    if (move) { move.hitSet.add(lose); move.hitAny = true; }
    const result = Combat.applyHit(g, win, lose, hit);
    if (g.fx && g.fx.speed) g.fx.speed(pos.x, pos.y, 0.4, 3);   // OVERDRIVE IMPACT：拼拳分出勝負的瞬間＝速度線（三種准許畫速度線的時機之一）
    let kind = null;
    if (finisher) {
      kind = critical ? V44.FINISHER_KIND.CRITICAL_CLASH : V44.FINISHER_KIND.CLASH_DECISIVE;
      const n = Math.hypot(hit.dirX, hit.dirY) || 1;
      const e = V44.make.finisherTrigger({ eventId: `A-finisher-${this.seq}`, sourceId: win.idx, targetId: lose.idx, kind,
        position: { x: pos.x, y: pos.y }, direction: { x: hit.dirX / n, y: hit.dirY / n }, baseForce: hit.kb, hitstopFrames: TUNE.impact.hitstopFrames.finisherMax,
        battleMomentum: typeof Momentum !== 'undefined' ? Momentum.normalized(win) : 0 });
      if (g.bus) g.bus.emit(V44.EVENTS.FINISHER_TRIGGER, e);
      if (g.fx && !V44.vfxRenderer) g.fx.text(pos.x, pos.y - 120, 'ズガァァン！！', 56, '#ffffff', 0.9, { rot: -0.05 });
    } else if (g.fx && !V44.vfxRenderer) g.fx.text(pos.x, pos.y - 110, 'ドゴッ！', 44, '#ffffff', 0.7, { rot: -0.05 });
    return { finisher, finisherKind: kind, kb: Math.round(hit.kb), tier: hit.tier, result };
  }
  // 借力拉開：閃避（方向＋L）／高跳上屋頂（Space）／衝刺（Shift）
  escape(s) {
    const f = s.f, P = this.P, p = s.pull, dir = p.dir || -f.facing;
    this.release(f);
    if (p.kind === 'dodge') {
      f.setState('dodge', 'external'); f.microDodge = false; f.dashT = C.DEFENSE.DODGE_T;
      f.vx = dir * P.pullDodgeVx; f.invuln = P.pullDodgeInvulnSec;
    } else if (p.kind === 'jump') {
      f.vy = P.pullJumpVy; f.vx = dir * 160; f.onGround = false; f.setState('air', 'external');   // 先給速度再切狀態：主狀態才會是 Jump（上升）而不是 AirFall
    } else {
      f.cd.DASH = 0; f.airDash = Math.max(1, f.airDash || 0);
      f.doDash(dir, 0);
    }
    if (f.spawnAfter) f.spawnAfter(0, true);
  }
  // 硬頂撲空：往前踉蹌
  whiff(s) {
    const f = s.f;
    this.release(f); f.setState('recoil', 'external'); f.vx = f.facing * this.P.whiffLungeVx;
  }
  // 都沒反應：彈開
  bounce(s) {
    const f = s.f;
    this.release(f); f.setState('recoil', 'external'); f.vx = -f.facing * this.P.recoilPushVx;
  }
}
if (typeof Tuning !== 'undefined') Tuning.validators.push(ClashManager.validate);
