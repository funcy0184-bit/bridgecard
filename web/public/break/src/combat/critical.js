'use strict';
// =====================================================================
// V4.4 臨界擊潰／無限沙盒（Track A，C7）
//   比賽規則 g.matchMode（V44.MATCH_MODE）：練習場＝SANDBOX（無限沙盒，永遠不倒），對戰／觀戰＝CRITICAL（臨界擊潰）；
//     Debug 面板「比賽規則」可以即時切換
//   受創累積沿用內部 hp（不畫血條）：damageLevel＝1 − hp ÷ C.HP（0～1），交給視覺端畫戰損
//   CRITICAL：hp 打到 0 不會倒，進「臨界」（damageLevel 1）。臨界中只有三種命中會終結：
//     1 吃滿蓄：招式蓄力等級 ≥ chargeAndShockwave.shockwaveHeavyThreshold（0.8，跟 HEAVY 衝擊波同一個門檻），近身或衝擊波都算 → CRITICAL_CHARGE
//     2 灌籃（攜帶中 S＋E）→ CRITICAL_DUNK
//     3 拼拳決勝 → CRITICAL_CLASH（決勝本來就是終結，事件由 ClashManager 送，kind 換成這個）；漏接反抽（h.rally）也算這類（D4 反抽爆裂）
//     終結貫穿：擊退 × finisherKbScale、穿透至少 finisherMinTier、finisher 旗標（20 幀頓幀），送 FINISHER_TRIGGER，然後 KO
//     「吃」＝打中：被擋下來不算；其他攻擊（含撞牆、殘骸）照樣打得到，但打不倒
//   終結後 nextRoundSec（3 秒）雙方歸位、damageLevel 歸零，直接開下一局，畫面角落記勝場（game.js nextRound）
//   SANDBOX：hp 最低 0（damageLevel 最多 1），什麼都打不倒；拼拳決勝照樣是 CLASH_DECISIVE（只是不會 KO）
//   「臨界」不另外存旗標，由 hp 跟比賽規則推出來：切換規則不會留下對不上的狀態
// 數值：trackA.critical
// 載入：一般 <script>（全域多出 Critical）；執行時需要 V44、TUNE、C
// =====================================================================
const Critical = {
  KEYS: ['finisherKbScale', 'finisherMinTier', 'nextRoundSec'],
  validate(t) {
    const p = t && t.trackA && t.trackA.critical, bad = [];
    for (const k of Critical.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.critical.${k}`);
    if (p && Number.isFinite(p.finisherKbScale) && p.finisherKbScale < 1) bad.push('trackA.critical.finisherKbScale 要 ≥ 1（終結比一般命中重）');
    if (p && Number.isFinite(p.nextRoundSec) && p.nextRoundSec <= 0) bad.push('trackA.critical.nextRoundSec 要 > 0');
    return bad;
  },
  P(t = TUNE) { return t.trackA.critical; },
  // 沒設定時當臨界擊潰（對戰的規則）；練習場在 newMatch 設成 SANDBOX
  mode(g) { return (g && g.matchMode) || V44.MATCH_MODE.CRITICAL; },
  damageLevel(f) { return clamp(1 - f.hp / C.HP, 0, 1); },
  isCritical(f) { return Critical.mode(f.g) === V44.MATCH_MODE.CRITICAL && f.hp <= 0 && !f.ko; },
  // 扣血（命中、撞牆共用）：hp 不會低於 floor；臨界擊潰下剛打到 0 ＝進臨界（只提示一次，不會倒）
  damage(f, amount, floor = 0) {
    const before = f.hp;
    f.hp = Math.max(floor, f.hp - amount);
    const entered = before > 0 && f.hp <= 0 && Critical.mode(f.g) === V44.MATCH_MODE.CRITICAL;
    if (entered) Critical.announce(f);
    return entered;
  },
  // 進臨界的提示（佔位：GPT 之後依 damageLevel 畫戰損；這裡只放字）
  announce(f) {
    const g = f.g; if (!g || !g.fx) return;
    if (g.fx.text) g.fx.text(f.x, f.y - f.h - 30, 'ギィィン…', 30, '#ff2236', 0.9, { rot: -0.04 });
    if (g.fx.showBanner && g.mode === 'fight' && g.showHud) g.fx.showBanner('臨界！', `${f.ch.name}：再吃滿蓄重擊、灌籃、拼拳決勝或反抽爆裂就倒`, '#ff2236', 1.4);
  },
  // 這次命中是不是臨界終結：是 → { kind, h }（h 已套上終結貫穿），不是 → null
  //   要在「沒被擋下」之後才問（Combat.applyHit 的命中分支）；拼拳決勝的 h 已經在 ClashManager 套好貫穿
  finisher(g, att, def, h) {
    if (!att || !h || !Critical.isCritical(def)) return null;
    const K = V44.FINISHER_KIND;
    let kind = null;
    if (h.clashDecisive) kind = K.CRITICAL_CLASH;
    else if (h.rally) kind = K.CRITICAL_CLASH;   // D4：反抽爆裂（漏接疊過層的波／殘骸）＝終結第 3 類（定稿 2-11：物理拼拳勝出／反抽爆裂）
    else if (h.dunk) kind = K.CRITICAL_DUNK;
    else if (h.chargeMove && (h.level || 0) >= TUNE.chargeAndShockwave.shockwaveHeavyThreshold - 1e-9) kind = K.CRITICAL_CHARGE;
    if (!kind) return null;
    if (h.clashDecisive) return { kind, h };
    const P = Critical.P();
    return { kind, h: { ...h, kb: h.kb * P.finisherKbScale, tier: Math.max(h.tier ?? att.tier ?? 0, P.finisherMinTier), finisher: true, heavy: true } };
  },
  // 滿蓄／灌籃終結的 FINISHER_TRIGGER（位置、方向、力道照這次命中的撞擊資料 ImpactEvent.create：x、y、direction、baseForce）；拼拳決勝由 ClashManager 自己送
  seq: 0,
  trigger(g, att, def, kind, impact) {
    const e = V44.make.finisherTrigger({ eventId: `A-critical-${++Critical.seq}`, sourceId: att.idx, targetId: def.idx, kind,
      position: { x: impact.x, y: impact.y }, direction: impact.direction, baseForce: impact.baseForce,
      hitstopFrames: TUNE.impact.hitstopFrames.finisherMax,
      battleMomentum: typeof Momentum !== 'undefined' ? Momentum.normalized(att) : 0 });
    if (g.bus) g.bus.emit(V44.EVENTS.FINISHER_TRIGGER, e);
    if (g.fx && g.fx.text && !V44.vfxRenderer) g.fx.text(impact.x, impact.y - 90, 'ドゴォォォン！！', 56, '#ffffff', 0.9, { rot: -0.05 });
    return e;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Critical.validate);
