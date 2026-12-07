'use strict';
// =====================================================================
// TRUE OVERDRIVE（手感精修 3）：100% 滿蓄（蓄力進度 u ≥ trackA.overdrive.level，0.98）放開的那一招＝前方全清的毀滅級大招
//   1 前方建築全清：判定開始那一步，從拳頭往面向方向一路到畫面邊界（再多 edgeMarginPx），高 corridorHeightPx（180）的走廊內
//     所有建築區塊吃毀滅級破壞（tier 4）、躺著／飛著的殘骸被震飛（不傷人）；被這招打中的人穿牆速度保留率 1.0（不因穿牆減速）
//   2 絕對拼拳優先：跟對手的普通攻擊、未滿蓄重擊對碰＝直接打穿擊飛，不互彈、不進拼拳（雙方都滿蓄＝照一般拼拳）
//   3 演出：釋放瞬間頓 hitstopFrames（16）幀、前 impactFrames（3）幀黑白衝擊幀、鏡頭拉遠到 zoomOut（0.82×）zoomSec 秒、全畫面速度線；
//     打中也是 16 幀（Weight.hitstopFrames 看 h.overdrive；臨界終結照樣 20）
// 數值：trackA.overdrive
// 載入：一般 <script>（全域多出 Overdrive）；在 combat.js 之後、clash-manager.js 之前
// =====================================================================
const Overdrive = {
  KEYS: ['level', 'corridorHeightPx', 'corridorStepPx', 'edgeMarginPx', 'power', 'debrisKickVx', 'debrisKickVy', 'hitstopFrames', 'impactFrames', 'zoomOut', 'zoomSec', 'speedLineSec', 'victimSpeedKeep'],
  validate(t) {
    const p = t && t.trackA && t.trackA.overdrive, bad = [];
    for (const k of Overdrive.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.overdrive.${k}`);
    if (!bad.length && (p.level <= 0 || p.level > 1)) bad.push('trackA.overdrive.level 要在 0～1 之間');
    return bad;
  },
  P(t = TUNE) { return t.trackA.overdrive; },
  // 這一招是不是滿蓄大招（只看蓄力招）
  is(m, t = TUNE) { return !!(m && m.d && m.d.charge && (m.level ?? 0) >= Overdrive.P(t).level - 1e-9); },
  // 走廊：從 x0 往 dir 走到 x1（世界座標），回傳每一段的中心
  corridor(g, f, t = TUNE) {
    const P = Overdrive.P(t), dir = f.facing >= 0 ? 1 : -1, v = g.cam && g.cam.view ? g.cam.view() : null;
    const edge = v ? (dir > 0 ? v.x1 : v.x0) : f.x + dir * 1600;
    const x0 = f.x + dir * 30, x1 = edge + dir * P.edgeMarginPx, y = f.y - P.corridorHeightPx / 2;
    const pts = [];
    for (let x = x0; dir > 0 ? x <= x1 : x >= x1; x += dir * P.corridorStepPx) pts.push({ x, y });
    return { dir, x0, x1, y, h: P.corridorHeightPx, pts };
  },
  // fighter.onActive 呼叫：滿蓄招判定開始
  release(g, f, m, t = TUNE) {
    if (!Overdrive.is(m, t)) return null;
    const P = Overdrive.P(t), cor = Overdrive.corridor(g, f, t), r = cor.h / 2;
    m.overdrive = true;
    let broken = 0;
    if (g.world && g.world.damageCircle) for (const p of cor.pts)
      broken += g.world.damageCircle(p.x, p.y, r, P.power * (C.DESTRUCT ? C.DESTRUCT.TIER[4] : 1), 4, { fromX: f.x, fromY: p.y, dirX: cor.dir, src: f, power: P.power }) || 0;
    if (g.props && g.props.impactCircle) for (const p of cor.pts) g.props.impactCircle(p.x, p.y, r, P.power, 4, f);
    const lo = Math.min(cor.x0, cor.x1), hi = Math.max(cor.x0, cor.x1);
    if (g.debris && g.debris.a) for (const d of g.debris.a) {
      if (!d.on || d.carrier || d.x < lo || d.x > hi || Math.abs(d.y - cor.y) > r) continue;
      d.sleep = false; d.vx = cor.dir * P.debrisKickVx * (0.7 + Math.random() * 0.6); d.vy = P.debrisKickVy * (0.6 + Math.random() * 0.8);
    }
    if (g.hitstop) g.hitstop(P.hitstopFrames / 60, V44.HITSTOP_TIER.CHARGE_FULL, f.idx);
    if (g.fx) {
      if (g.fx.impactFrame) g.fx.impactFrame(f.x + cor.dir * 60, f.y - 60, P.impactFrames / 60);
      if (g.fx.speed) g.fx.speed(f.x, f.y - 60, P.speedLineSec, 3);
      if (g.fx.text && !V44.vfxRenderer) g.fx.text(f.x + cor.dir * 120, f.y - 160, 'TRUE OVERDRIVE', 46, '#ffffff', 1, { rot: -0.05 });
    }
    if (g.cam && g.cam.zoomPulse) g.cam.zoomPulse(P.zoomOut, P.zoomSec);
    if (g.cam && g.cam.shake) g.cam.shake(1.4, cor.dir, 0, 'collapse');
    if (g.sfx && g.sfx.rumble) g.sfx.rumble(1, 1.6);
    return { broken, corridor: cor };
  },
  // Combat.clash 呼叫：只有一方是滿蓄大招 → 回傳贏的人（直接打穿），不然 null
  winner(a, b, t = TUNE) {
    const oa = Overdrive.is(a.move, t), ob = Overdrive.is(b.move, t);
    return oa === ob ? null : oa ? a : b;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Overdrive.validate);
