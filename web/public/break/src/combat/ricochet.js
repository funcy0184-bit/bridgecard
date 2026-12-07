'use strict';
// =====================================================================
// 彈射 Ricochet（Track A，物理參數表 2026-12-07）：被打飛的人撞牆／撞地怎麼彈
//   世界比例照現行（角色 88 px），參數表的 px 類數值 × trackA.ricochet.pxScale（0.88）後寫進調校檔
//   撞牆：法線速度 × 反彈係數（水泥 0.65／鋼骨 0.78）× decayPerBounce^已彈次數，鎖在 maxBounceSpeed；
//         再補 wallLiftVy 的向上初速（好接招的拋物線）；低於 minBounceSpeed 或已經彈滿 maxBounces 次＝不彈
//   撞地：法線速度 × restitutionGround × 衰減，一樣鎖上限；不彈就照原本的滑行／倒地
//   受身：擊飛速度 ≥ techUnlockSpeed 而且還沒彈滿 techUnlockBounces 次＝鎖住不能受身
//   速度：所有人（追擊衝刺除外，它本來就是 3300 的短衝）速度鎖在 maxGlobalSpeed
//   擊飛空氣阻力：每幀 knockbackAirDragPerFrame（0.008）換算成每秒（C.LAUNCH_DRAG）
//   撞牆／撞地小頓幀：依撞擊速度 wallImpactSpeedMin～Max 線性 2～5 幀（trackA.hitstop.wallImpactMin／MaxFrames）
//   布娃娃旋轉：每 px/s 轉 spinDegPerSpeed 度，每次反彈反轉方向
//   CCD：fighter.collide 本來就每 6 px 一個子步（比參數表的 16 px 細），不另外加
//   建築耐久／貫穿／結構階段修正屬 Track B（見 docs/break/V44-PHYSICS-TUNING-IMPL.md）
// =====================================================================
const Ricochet = {
  KEYS: ['pxScale', 'restitutionConcrete', 'restitutionSteel', 'restitutionGround', 'decayPerBounce', 'maxBounces', 'wallLiftVy', 'maxBounceSpeed', 'minBounceSpeed',
    'maxGlobalSpeed', 'techUnlockSpeed', 'techUnlockBounces', 'knockbackAirDragPerFrame', 'spinDegPerSpeed', 'wallImpactSpeedMin', 'wallImpactSpeedMax', 'embedAfterBounces'],
  P(t = TUNE) { return t.trackA.ricochet; },
  validate(t) {
    const p = t && t.trackA && t.trackA.ricochet, bad = [];
    const ok = v => typeof v === 'number' && Number.isFinite(v);
    for (const k of Ricochet.KEYS) if (!p || !ok(p[k])) bad.push(`缺數值 trackA.ricochet.${k}`);
    if (bad.length) return bad;
    for (const k of ['restitutionConcrete', 'restitutionSteel', 'restitutionGround', 'decayPerBounce']) if (p[k] <= 0 || p[k] >= 1) bad.push(`trackA.ricochet.${k} 要在 0～1 之間`);
    if (p.minBounceSpeed >= p.maxBounceSpeed) bad.push('trackA.ricochet.minBounceSpeed 要小於 maxBounceSpeed');
    if (p.wallImpactSpeedMin >= p.wallImpactSpeedMax) bad.push('trackA.ricochet.wallImpactSpeedMin 要小於 wallImpactSpeedMax');
    if (p.knockbackAirDragPerFrame < 0 || p.knockbackAirDragPerFrame >= 1) bad.push('trackA.ricochet.knockbackAirDragPerFrame 要在 0～1 之間');
    return bad;
  },
  // 開機寫進 C：擊飛空氣阻力（每幀係數 → 每秒指數衰減率）
  apply(c, t = TUNE) { c.LAUNCH_DRAG = -60 * Math.log(1 - Ricochet.P(t).knockbackAirDragPerFrame); return c; },
  restitution(mat, t = TUNE) { const p = Ricochet.P(t); return typeof M !== 'undefined' && mat === M.STEEL ? p.restitutionSteel : p.restitutionConcrete; },
  // 這次撞擊彈回去的速度；null＝不彈（彈滿次數或太慢）
  bounceSpeed(sp, rest, bounces, t = TUNE) {
    const p = Ricochet.P(t);
    if (bounces >= p.maxBounces) return null;
    const out = Math.min(p.maxBounceSpeed, sp * rest * Math.pow(p.decayPerBounce, bounces));
    return out >= p.minBounceSpeed ? out : null;
  },
  // 撞牆：dir＝撞牆前的水平方向；成功彈回回傳 true
  wall(f, sp, dir, mat, t = TUNE) {
    const out = Ricochet.bounceSpeed(sp, Ricochet.restitution(mat, t), f.bounces, t); if (out === null) return false;
    f.vx = -dir * out; f.vy = Math.min(f.vy, 0) + Ricochet.P(t).wallLiftVy;
    f.bounces++; Ricochet.spin(f, out, -dir, t); f.wallAt = f.g.time; f.wallNormal = -dir;
    Ricochet.impactHitstop(f, sp, t);
    return true;
  },
  // 撞地：sp＝撞地法線速度；成功彈起回傳 true
  ground(f, sp, t = TUNE) {
    const out = Ricochet.bounceSpeed(sp, Ricochet.P(t).restitutionGround, f.bounces, t); if (out === null) return false;
    f.vy = -out; f.bounces++; f.onGround = false; Ricochet.spin(f, Math.hypot(f.vx, out), -sgn(f.spinV || 1), t);
    Ricochet.impactHitstop(f, sp, t);
    return true;
  },
  // 布娃娃旋轉速度（弧度／秒）：速度 × spinDegPerSpeed 度；sign＝方向
  spinRate(speed, t = TUNE) { return speed * Ricochet.P(t).spinDegPerSpeed * Math.PI / 180; },
  spin(f, speed, sign, t = TUNE) { f.spinV = (sign >= 0 ? 1 : -1) * Ricochet.spinRate(speed, t); },
  // 撞牆／撞地的小頓幀：比直接命中短，不拖彈射節奏
  impactFrames(sp, t = TUNE) {
    const p = Ricochet.P(t), H = t.trackA.hitstop;
    if (sp < p.wallImpactSpeedMin) return 0;
    return lerp(H.wallImpactMinFrames, H.wallImpactMaxFrames, clamp((sp - p.wallImpactSpeedMin) / (p.wallImpactSpeedMax - p.wallImpactSpeedMin), 0, 1));
  },
  impactHitstop(f, sp, t = TUNE) { const fr = Ricochet.impactFrames(sp, t); if (fr > 0 && f.g.hitstop) f.g.hitstop(fr / 60, V44.HITSTOP_TIER.LIGHT, f.idx); },
  // 受身解鎖：速度降到 techUnlockSpeed 以下，或已經彈射 techUnlockBounces 次
  techAllowed(f, sp, t = TUNE) { const p = Ricochet.P(t); return sp < p.techUnlockSpeed || f.bounces >= p.techUnlockBounces; },
  // 嵌牆：彈射鏈打到第 embedAfterBounces 次以後的撞牆才會嵌進去（第一下一定先彈）
  canEmbed(f, t = TUNE) { return f.bounces >= Ricochet.P(t).embedAfterBounces; },
  // 絕對速度上限（追擊衝刺除外）
  capSpeed(f, t = TUNE) {
    if (f.state === 'chase') return;
    const m = Ricochet.P(t).maxGlobalSpeed, s = Math.hypot(f.vx, f.vy);
    if (s > m) { const k = m / s; f.vx *= k; f.vy *= k; }
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Ricochet.validate);
