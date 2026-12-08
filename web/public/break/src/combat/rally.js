'use strict';
// =====================================================================
// V4.4 定稿 06：反抽接力 Rally（Track A，D4）
//   對手的衝擊波（MEDIUM／HEAVY＝蓄力 50% 以上才有）或丟過來的大型殘骸（質量 ≥ debrisMinMass）飛到身前時，
//   自己 J／K 的攻擊判定（hitbox，出招有判定的那幾幀＝「精準按」）碰到它（往外多算 reachPx）→ 原路抽回去：
//     - 方向反過來、歸抽的人所有（打的是原本的主人）；飛行速度 × speedMul（+25%），鎖在 maxSpeed
//     - 每抽一次疊一層：命中力道（傷害、擊退）× (1 + powerPerLayer × 層數)，穿透等級 + 層數（最多 4）
//     - 衝擊波：射程重新算、能量（破牆）一起疊；殘骸：tier 跟著疊，而且至少往上 debrisLiftVy（貼地滑過來的也抽成拋物線）
//     - 最多抽 maxRallies 次，再來就抽不動（照原本的規則：被殘骸撞、被波打）
//   漏接＝被疊過層的東西打中：連人帶身後大樓一起炸穿（擊退大、穿透高，撞牆照彈射／嵌牆物理）
//     對手在臨界中＝終結第 3 類（CRITICAL_CLASH：物理拼拳勝出／反抽爆裂，定稿 2-11），由 Critical.finisher 判斷 h.rally
//   抽到的瞬間頓 hitstopFrames 幀；沒有新的匯流排事件（合約事件表不動），畫面用 g.fx 佔位字
// 數值：trackA.rally
// 載入：一般 <script>（全域多出 Rally）；執行時需要 TUNE、Shockwave、overlap、V44
// =====================================================================
const Rally = {
  KEYS: ['reachPx', 'speedMul', 'maxSpeed', 'powerPerLayer', 'maxRallies', 'debrisMinMass', 'debrisLiftVy', 'hitstopFrames'],
  validate(t) {
    const p = t && t.trackA && t.trackA.rally, bad = [];
    for (const k of Rally.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.rally.${k}`);
    if (bad.length) return bad;
    if (p.speedMul < 1) bad.push('trackA.rally.speedMul 要 ≥ 1（越抽越快）');
    if (p.powerPerLayer < 0) bad.push('trackA.rally.powerPerLayer 要 ≥ 0');
    if (p.maxRallies < 1) bad.push('trackA.rally.maxRallies 要 ≥ 1');
    return bad;
  },
  P(t = TUNE) { return t.trackA.rally; },
  // 疊 n 層的力道倍率
  power(n, t = TUNE) { return 1 + Rally.P(t).powerPerLayer * Math.max(0, n || 0); },
  tier(base, n) { return Math.min(4, (base || 0) + Math.max(0, n || 0)); },
  // 攻擊判定往外多算 reachPx
  reach(box, t = TUNE) { const r = Rally.P(t).reachPx; return { x: box.x - r, y: box.y - r, w: box.w + 2 * r, h: box.h + 2 * r }; },
  // Combat.step 呼叫（近身判定之後、衝擊波與殘骸推進之前）：每個正在出招的人檢查身前的波與殘骸；回傳這一步抽了幾個
  update(g, t = TUNE) {
    let n = 0;
    for (const f of g.fighters) {
      const box = f.hitbox(), m = f.move; if (!box || !m || f.ko) continue;
      const area = Rally.reach(box, t);
      if (g.shockwaves) for (const w of g.shockwaves.list) if (Rally.canWave(w, f, t) && Shockwave.touches(w.x, w.y, w.radius, area)) { Rally.wave(g, f, w, t); n++; }
      if (g.debris) for (const d of g.debris.items) if (Rally.canDebris(d, f, t) && overlap(area, g.debris.box(d))) { Rally.debris(g, f, d, t); n++; }
    }
    return n;
  },
  canWave(w, f, t = TUNE) { return w.alive && w.owner !== f && (w.rally || 0) < Rally.P(t).maxRallies; },
  canDebris(d, f, t = TUNE) {
    return d.on && d.thrown && !d.carrier && d.owner && d.owner !== f && d.mass >= Rally.P(t).debrisMinMass && (d.rally || 0) < Rally.P(t).maxRallies;
  },
  // 速度 × speedMul，鎖在 maxSpeed
  faster(sp, t = TUNE) { return Math.min(Rally.P(t).maxSpeed, sp * Rally.P(t).speedMul); },
  wave(g, f, w, t = TUNE) {
    const n = (w.rally || 0) + 1, sp = Rally.faster(w.speed, t), k = sp / Math.max(1, w.speed);
    w.rally = n; w.owner = f; w.dx = -w.dx; w.dy = -w.dy; w.speed = sp;
    w.hitSet = new Set([f]); w.travelled = 0; w.inWall = false;
    w.energy0 *= Rally.P(t).speedMul; w.energy = w.energy0; w.penTier = Rally.tier(w.penTier, 1);
    w.range = Math.max(w.range, w.range * k);
    Rally.feedback(g, f, w.x, w.y, n, t);
    return w;
  },
  debris(g, f, d, t = TUNE) {
    const n = (d.rally || 0) + 1, sp = Math.hypot(d.vx, d.vy), out = Rally.faster(sp, t), k = sp > 0 ? out / sp : 0;
    d.rally = n; d.owner = f; d.vx = -d.vx * k; d.vy = Math.min(-d.vy * k, Rally.P(t).debrisLiftVy); d.vr = -(d.vr || 0);   // 至少往上 debrisLiftVy：貼地滑過來的石頭也抽得成拋物線，不會在地上磨停
    d.strikeId = f.move.uid;   // 抽的這一下不要再被當成「自己的東西被自己打到」
    d.hitT = 0; d.tier = Rally.tier(Math.max(d.tier || 0, f.tier || 0), n);
    Rally.feedback(g, f, d.x, d.y, n, t);
    return d;
  },
  feedback(g, f, x, y, n, t = TUNE) {
    if (g.hitstop) g.hitstop(Rally.P(t).hitstopFrames / 60, V44.HITSTOP_TIER.HEAVY, f.idx);
    if (f.move) f.move.hitAny = true;   // 抽到也算這招有打到東西（取消窗口照命中）
    if (g.fx && g.fx.text && !V44.vfxRenderer) g.fx.text(x, y - 60, n > 1 ? `バシィッ ×${n}` : 'バシィッ！', 30 + Math.min(4, n) * 6, '#ffffff', 0.6, { rot: -0.05 });
    if (g.sfx && g.sfx.hit) g.sfx.hit(2);
  },
  // 命中資料加上疊層（衝擊波 hitData、殘骸 takeDebris 共用）
  stack(h, n) {
    if (!n) return h;
    const k = Rally.power(n);
    h.dmg *= k; h.kb *= k; if (h.guard !== undefined) h.guard *= k;
    h.tier = Rally.tier(h.tier, n); h.rally = n; h.heavy = true;
    return h;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Rally.validate);
