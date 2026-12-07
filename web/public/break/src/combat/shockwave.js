'use strict';
// =====================================================================
// V4.4 蓄力衝擊波（Track A，C3）
//   放開 K 的蓄力招（heavy／heavyUp／slam／meteor），在招式判定開始那一步：
//     chargeLevel ≥ chargeAndShockwave.shockwaveHeavyThreshold（0.8）→ HEAVY 空氣炮
//     chargeLevel ≥ chargeAndShockwave.shockwaveMidThreshold（0.5）  → MEDIUM 移動衝擊波
//     不到 0.5 ＝ 只有近身拳（照舊）
//   chargeLevel＝蓄了自己上限的幾成（move.level＝蓄力 ÷ 這個戰勢階的上限 C.CHARGE.CAP）：蓄力曲線照定稿 2-5（Weight.chargeLevel），
//     每個戰勢階都是 0.7 秒到 0.5、1.4 秒到 0.8、1.9 秒滿蓄 1.0；力道照蓄力本身（戰勢高的打比較重）
//   招式本身的前搖／判定／收招完全不動；衝擊波是另外一個實體，跟近身拳一起出
//   方向：放開 K 當下按的 W/A/S/D（八方向）；沒按＝面向；地面上往下的分量不算（跟 DashOmni 一樣，貼著地往前推）
//         沒有放開時的方向（AI、直接 startMove）：照招式（W+K 上、S+K 下、其他面向）
//   推進：每步走 speed × dt，切成 trackA.shockwave.subStepPx 的小步檢查，不會一步跨過薄牆或人；走滿 maxRange 散掉
//   撞人：跟招式共用「已命中」名單（近身拳打到了波就不再打；波先打到，拳也不會再打一次）
//         可以擋、不能彈反（不是近身）；MEDIUM 撞到人就散，HEAVY 繼續往前
//   撞牆：只問場景橋接 g.worldBridge.resolveWallCollision（Track B 換掉橋接也一樣）
//         MEDIUM：碰到第一道牆就停（打裂／打碎最前面那層，看材質與戰勢）
//         HEAVY：PENETRATE 就帶著剩下的能量繼續（穿牆途中每一小步都照橋接扣能量）；橋接回 STOP（能量低於 impact.wallBreakThreshold、打不動）
//                或已經穿過 maxPierce 道牆就停；穿過牆之後打到人，力道照剩下的能量打折（最少 pierceHitFloor）
//         破壞力的戰勢等級：MEDIUM＝出手者戰勢；HEAVY＝至少 heavy.minTier（3，跟滿蓄打飛人的穿透等級一樣，混凝土打得穿）
//   事件：發射送 SHOCKWAVE_SPAWN（給 Track B 畫）；撞進一道牆送一次 IMPACT_EVENT（不附 entityId）；撞人照一般命中送
//   畫面：Track B 還沒註冊 VFX 渲染插槽之前，用現有 g.fx 畫一圈圈的佔位
//   給渲染：g.shockwaves.list 是目前的衝擊波（{ id, tier, x, y, dx, dy, radius, alive, end }）；散掉的那一步還留著（alive＝false，end＝'HIT'／'WALL'／'RANGE'）
// 數值：chargeAndShockwave（製作人）＋ impact.baseForce／wallKineticDecay／wallBreakThreshold（製作人）＋ trackA.shockwave
// 載入：一般 <script>（全域多出 Shockwave、ShockwaveSystem）；執行時需要 C、TUNE、V44、Combat、ImpactEvent、Momentum
// =====================================================================
const Shockwave = {
  KEYS: ['spawnOffsetPx', 'subStepPx', 'liftY', 'chargeBonus', 'wallBoxScale', 'pierceHitFloor'],
  TIER_KEYS: ['speed', 'radius', 'maxRange', 'forceScale', 'dmgScale', 'kbScale', 'minTier', 'maxPierce'],
  validate(t) {
    const a = t && t.trackA && t.trackA.shockwave, bad = [];
    const num = (o, k, path) => { if (!o || typeof o[k] !== 'number' || !Number.isFinite(o[k])) bad.push(`缺數值 ${path}.${k}`); };
    for (const k of Shockwave.KEYS) num(a, k, 'trackA.shockwave');
    for (const tier of ['medium', 'heavy']) for (const k of Shockwave.TIER_KEYS) num(a && a[tier], k, `trackA.shockwave.${tier}`);
    if (a && !(a.subStepPx > 0)) bad.push('trackA.shockwave.subStepPx 要大於 0');
    return bad;
  },
  P(t = TUNE) { return t.trackA.shockwave; },
  // 這一級的數值：tier＝'MEDIUM'／'HEAVY'
  spec(tier, t = TUNE) { return tier === V44.SHOCKWAVE_TIER.HEAVY ? Shockwave.P(t).heavy : Shockwave.P(t).medium; },
  threshold(tier, t = TUNE) { const c = t.chargeAndShockwave; return tier === V44.SHOCKWAVE_TIER.HEAVY ? c.shockwaveHeavyThreshold : c.shockwaveMidThreshold; },
  // 放開時的蓄力等級（0～1，蓄了上限的幾成）→ 哪一級（null＝不發）
  tierFor(level, t = TUNE) {
    const c = t.chargeAndShockwave, T = V44.SHOCKWAVE_TIER;
    return level >= c.shockwaveHeavyThreshold ? T.HEAVY : level >= c.shockwaveMidThreshold ? T.MEDIUM : null;
  },
  // 八方向：dx／dy 是 -1／0／1；地面上往下不算；什麼都沒按＝面向
  aim(dx, dy, facing, onGround) {
    dx = Math.sign(dx || 0); dy = Math.sign(dy || 0);
    if (onGround && dy > 0) dy = 0;
    if (!dx && !dy) dx = facing || 1;
    const n = Math.hypot(dx, dy);
    return { x: dx / n, y: dy / n };
  },
  // 沒有放開時的方向（AI、直接呼叫 startMove）：照招式——W+K 往上、空中 S+K 往下、地面 S+K 貼地往前、其他＝面向
  defaultAim(id) { return id === 'heavyUp' ? { x: 0, y: -1 } : id === 'meteor' || id === 'slam' ? { x: 0, y: 1 } : { x: 0, y: 0 }; },
  // 衝擊能量（給橋接的 kineticEnergy、事件的 baseForce）：impact.baseForce × forceScale，蓄力等級超過門檻的部分 × chargeBonus 加成
  energy(tier, level, t = TUNE) {
    return t.impact.baseForce * Shockwave.spec(tier, t).forceScale * (1 + Math.max(0, level - Shockwave.threshold(tier, t)) * Shockwave.P(t).chargeBonus);
  },
  // 最多能穿幾道牆（只算 wallKineticDecay，不算材質吸收；實際看橋接），封頂 heavy.maxPierce；MEDIUM 一律 0
  pierceBlocks(tier, energy, t = TUNE) {
    if (tier !== V44.SHOCKWAVE_TIER.HEAVY) return 0;
    const I = t.impact, max = Shockwave.spec(tier, t).maxPierce;
    if (energy < I.wallBreakThreshold) return 0;
    const keep = 1 - I.wallKineticDecay;
    if (keep <= 0) return Math.min(1, max);
    if (keep >= 1) return max;
    return Math.min(max, Math.floor(Math.log(I.wallBreakThreshold / energy) / Math.log(keep)) + 1);
  },
  // 圓（衝擊波）跟矩形（受擊框）重疊
  touches(x, y, r, box) {
    const nx = clamp(x, box.x, box.x + box.w), ny = clamp(y, box.y, box.y + box.h);
    return (x - nx) ** 2 + (y - ny) ** 2 <= r * r;
  },
  // 撞人的命中資料：跟近身拳同一套公式（Combat.moveData），不算俯衝加成與出招動能，再乘這一級的倍率；方向＝波的方向往上抬一點
  hitData(att, w, px, py, t = TUNE) {
    const S = Shockwave.spec(w.tier, t), m = w.move;
    const h = Combat.moveData(att, { ...m, charge: w.charge, inheritedSpeed: 0, fallFrom: att.y }, px, py);
    const left = clamp(w.energy / w.energy0, Shockwave.P(t).pierceHitFloor, 1);   // 穿過牆的 HEAVY：剩多少能量就剩多少力道
    h.dmg *= S.dmgScale * left; h.kb *= S.kbScale * left; h.guard *= S.kbScale * left;
    h.dirX = w.dx; h.dirY = w.dy - Shockwave.P(t).liftY;
    h.dive = false; h.fallHeight = 0; h.inheritedSpeed = 0;
    h.melee = false; h.shockwave = w.tier; h.shockwaveId = w.id;
    if (w.rally && typeof Rally !== 'undefined') Rally.stack(h, w.rally);   // D4 反抽過的波：力道、穿透疊層
    return h;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Shockwave.validate);

class ShockwaveSystem {
  constructor(g) { this.g = g; this.list = []; this.seq = 0; }
  reset() { this.list.length = 0; }
  // fighter.onActive 呼叫：m 是剛進判定的蓄力招；回傳發出的衝擊波（沒發＝null）
  spawn(f, m, t = TUNE) {
    if (!m || !m.d.charge) return null;
    const level = clamp(m.level ?? m.charge, 0, 1), tier = Shockwave.tierFor(level, t); if (!tier) return null;
    const S = Shockwave.spec(tier, t), P = Shockwave.P(t), a = m.aim || Shockwave.defaultAim(m.id);
    const dir = Shockwave.aim(a.x, a.y, f.facing, a.ground ?? f.onGround);
    const cx = f.x, cy = f.y - f.h / 2;
    const w = {
      id: 'A-wave-' + ++this.seq, tier, owner: f, move: m, hitSet: m.hitSet,
      x: cx + dir.x * P.spawnOffsetPx, y: cy + dir.y * P.spawnOffsetPx, dx: dir.x, dy: dir.y,
      speed: S.speed, radius: S.radius, range: S.maxRange, travelled: 0, charge: clamp(m.charge, 0, 1), level,
      energy: 0, energy0: Shockwave.energy(tier, level, t), penTier: clamp(Math.max(f.tier, S.minTier), 0, 4),
      pierced: 0, maxPierce: tier === V44.SHOCKWAVE_TIER.HEAVY ? S.maxPierce : 0, inWall: false, alive: true, end: null, age: 0,
    };
    w.energy = w.energy0; w.pierceBlocks = Shockwave.pierceBlocks(tier, w.energy, t);
    this.list.push(w);
    const g = this.g;
    if (g.bus) g.bus.emit(V44.EVENTS.SHOCKWAVE_SPAWN, V44.make.shockwaveSpawn({
      sourceId: f.idx, shockwaveId: w.id, tier, position: { x: w.x, y: w.y }, direction: { x: w.dx, y: w.dy },
      speed: w.speed, baseForce: w.energy, radius: w.radius, maxRange: w.range, chargeLevel: w.level,
      pierceBlocks: w.pierceBlocks, battleMomentum: Momentum.normalized(f),
    }));
    this.draw(w, true);
    return w;
  }
  // Combat.step 呼叫（近身判定之後）：上一步散掉的清掉，其餘往前推
  update(dt, t = TUNE) {
    if (this.list.some(w => !w.alive)) this.list = this.list.filter(w => w.alive);
    for (const w of this.list) this.advance(w, dt, t);
  }
  advance(w, dt, t = TUNE) {
    const step = Shockwave.P(t).subStepPx;
    let left = Math.min(w.speed * dt, w.range - w.travelled);
    w.age += dt;
    while (left > 1e-9 && w.alive) {
      const d = Math.min(step, left); left -= d;
      w.x += w.dx * d; w.y += w.dy * d; w.travelled += d;
      this.hitFighter(w, t); if (!w.alive) break;
      this.hitWall(w, t);
    }
    if (w.alive && w.travelled >= w.range - 1e-6) this.finish(w, 'RANGE');
    if (w.alive) this.draw(w, false);
  }
  hitFighter(w, t) {
    const att = w.owner, def = att.opp;
    if (!def || def.ko || w.hitSet.has(def) || def.grabbedBy === att) return;
    const hurt = def.hurtbox();
    if (!Shockwave.touches(w.x, w.y, w.radius, hurt)) return;
    w.hitSet.add(def);                                  // 閃掉（無敵中）也算經過了：不會回頭再打
    if (def.invuln > 0) return;
    const px = clamp(w.x, hurt.x, hurt.x + hurt.w), py = clamp(w.y, hurt.y, hurt.y + hurt.h);
    const h = Shockwave.hitData(att, w, px, py, t);
    h.counter = def.state === 'chargeHeavy' || def.state === 'attack' && !def.move?.activeOn;
    const res = Combat.applyHit(this.g, att, def, h);
    if (res === 'none') return;
    if (att.move === w.move) w.move.hitAny = true;      // 招式還沒收：算這招打到了（取消窗口照 K 命中）
    if (res === 'hit') att.stats.hits++;
    if (w.tier === V44.SHOCKWAVE_TIER.MEDIUM) this.finish(w, 'HIT');
  }
  hitWall(w, t) {
    const g = this.g, bridge = g.worldBridge; if (!bridge) return;
    const r = w.radius * Shockwave.P(t).wallBoxScale, W = V44.WALL_RESULT;
    const res = bridge.resolveWallCollision({ x: w.x, y: w.y, w: 2 * r, h: 2 * r, tier: w.penTier, owner: w.owner }, w.energy, { x: w.dx, y: w.dy });
    if (!res || res.kind === W.CLEAR) { w.inWall = false; return; }
    const entering = !w.inWall; w.inWall = true;
    if (entering) this.impact(w);                       // 撞進一道牆只送一次（穿牆途中每一小步還是照橋接扣能量）
    if (w.tier !== V44.SHOCKWAVE_TIER.HEAVY || res.kind !== W.PENETRATE) { this.finish(w, 'WALL'); return; }
    if (entering && w.pierced >= w.maxPierce) { this.finish(w, 'WALL'); return; }   // 已經穿了 maxPierce 道：這道只打掉最前面
    if (entering) w.pierced++;
    w.energy = res.kineticEnergy;                       // 能量不夠破下一道牆時，橋接自己會回 STOP
    if (!(w.energy > 0)) this.finish(w, 'WALL');
  }
  impact(w) {
    const g = this.g, e = ImpactEvent.create(w.owner, w.x, w.y, w.dx, w.dy, w.energy, w.penTier, 0, 0);
    g.lastImpactEvent = e; ImpactEvent.emit(g, e, null);
  }
  finish(w, why) {
    if (!w.alive) return;
    w.alive = false; w.end = why;
    this.draw(w, true);
  }
  // 佔位畫面：Track B 註冊了 VFX 渲染插槽就不畫
  draw(w, big) {
    const fx = this.g.fx; if (!fx || V44.vfxRenderer) return;
    const heavy = w.tier === V44.SHOCKWAVE_TIER.HEAVY, color = w.owner.ch?.color || '#fff';
    if (big) fx.ring(w.x, w.y, w.radius * 0.4, w.radius * (heavy ? 2.6 : 1.8), heavy ? 0.3 : 0.22, color, heavy ? 5 : 3);
    else if (Math.round(w.age / C.DT) % 2 === 0) fx.ring(w.x, w.y, w.radius * 0.5, w.radius * 1.1, 0.16, color, heavy ? 4 : 2);
  }
}
