'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 09 戰鬥判定：命中、對碰（固定流程、不靠連打）、格擋／彈反、霸體、屏障、K.O.
// =====================================================================
const ImpactEvent = {
  create(source, x, y, vx, vy, force, tier, inheritedSpeed = 0, hitstop = 0.05) {
    const length = Math.hypot(vx, vy) || 1;
    const direction = { x: vx / length, y: vy / length };
    return { sourceId: source?.idx ?? null, source, x, y, direction,
      baseForce: clamp(force, 0, C.MAX_KB), inheritedSpeed,
      penetration: clamp(tier, 0, 4), hitstopFrames: hitstop * 60,
      cameraImpulse: { x: direction.x * force / C.MAX_KB, y: direction.y * force / C.MAX_KB } };
  },
  terrain(g, event, cells, debris = false) {
    const e = event;
    const result = g.world.impactCells(cells, e.baseForce, e.penetration, {
      debris, x: e.x, y: e.y, fromX: e.x - e.direction.x * 24, fromY: e.y - e.direction.y * 24,
      dirX: e.direction.x, dirY: e.direction.y, src: e.source, power: e.baseForce * 0.25
    });
    g.lastImpactEvent = e; this.emit(g, e, null);
    g.props.impactCircle(e.x, e.y, 36 + e.baseForce * 0.025, e.baseForce * 0.6, e.penetration, e.source);
    result.remaining = Math.max(0, e.baseForce * (1 - C.IMPACT.LOSS) - result.absorb);
    return result;
  },
  // V4.3：把內部的撞擊資料轉成合約格式送上 EventBus（Track B 的破壞／鏡頭／粒子都從這裡接）
  //   entityId：打到人＝對方編號；打到地形／殘骸＝不附。一次撞擊只送一次，eventId 讓 Track B 去重
  //   battleMomentum：出手者的戰勢，內部 0～100，合約是 0～1
  seq: 0,
  emit(g, e, entityId = null) {
    if (!g.bus) return;
    g.bus.emit(V43C.EVENTS.IMPACT_EVENT, V43C.make.impact({
      eventId: 'A-impact-' + ++this.seq, sourceId: e.sourceId, entityId, position: { x: e.x, y: e.y },
      direction: e.direction, baseForce: e.baseForce,
      inheritedSpeed: Math.max(0, e.inheritedSpeed || 0), penetration: e.penetration,
      hitstopFrames: clamp(e.hitstopFrames, 0, 60), cameraImpulse: e.cameraImpulse,
      battleMomentum: Momentum.normalized(g.fighters && e.sourceId != null ? g.fighters[e.sourceId] : null),   // 出手者的隱藏戰勢（src/combat/momentum.js）
    }));
  },
};

const Combat = {
  step(g, dt) {
    if (g.clashManager) g.clashManager.update(dt);   // 拼拳凍結的計時／心跳（雙方同一步結算）
    const [a, b] = g.fighters, ha = a.hitbox(), hb = b.hitbox();
    if (ha && hb && !a.move.clashed && !b.move.clashed && !a.move.hitAny && !b.move.hitAny && overlap(ha, hb) &&
        g.clearLine(a.x, ha.y + ha.h / 2, b.x, hb.y + hb.h / 2)) {
      this.clash(g, a, b, ha, hb);
    }
    const hits = [];
    for (const [att, def] of [[a, b], [b, a]]) {
      const box = att.hitbox(), m = att.move, hurt = def.hurtbox();
      if (!box || def.grabbedBy === att || m.hitSet.has(def) || def.ko || !overlap(box, hurt)) continue;
      if (!g.clearLine(att.x, box.y + box.h / 2, def.x, box.y + box.h / 2)) continue;
      m.hitSet.add(def);
      const px = (Math.max(box.x, hurt.x) + Math.min(box.x + box.w, hurt.x + hurt.w)) / 2;
      const py = (Math.max(box.y, hurt.y) + Math.min(box.y + box.h, hurt.y + hurt.h)) / 2;
      const h = this.moveData(att, m, px, py);
      const previous = att.previousHitbox, previousHurt = def.previousHurtbox;
      if (!previous && m.t >= m.d.st && m.t - m.d.st < C.DT) {
        h.contactStamp = g.combatStamp - (m.t - m.d.st) / C.DT * g.combatStepMs;
      } else if (previous && previousHurt && !overlap(previous, previousHurt)) {
        h.contactStamp = g.combatStamp - (1 - this.contactFraction(previous, box, previousHurt, hurt)) * g.combatStepMs;
      }
      h.counter = def.state === 'chargeHeavy' || def.state === 'attack' && !def.move?.activeOn;
      h.evaded = def.invuln > 0;
      hits.push({ att, def, m, h });
    }
    if (typeof Rally !== 'undefined') Rally.update(g);   // V4.4 D4 反抽接力：出招判定碰到對手的衝擊波／大型殘骸就原路抽回（src/combat/rally.js）
    if (g.shockwaves) g.shockwaves.update(dt);   // V4.4 C3：衝擊波在近身判定之後推進（共用已命中名單，同一步不會重複打）
    g.props.update(dt);
    g.debris.update(dt);
    hits.push(...g.objectHits);
    g.objectHits.length = 0;
    for (const { att, def, m, h } of hits) {
      if (h.evaded) {
        if (def.state === 'dodge') {
          g.fx.ring(h.px, h.py, 4, 44, 0.23, def.ch.color2, 2);
          g.sfx.whoosh(0.35);
        }
        continue;
      }
      const res = this.applyHit(g, att, def, h);
      if (m) { m.hitAny = res !== 'none'; if (res === 'hit') att.stats.hits++; }
    }
  },
  contactFraction(previous, box, previousHurt, hurt) {
    // Current boxes overlap. Find when the interpolated leading edges first met.
    let entry = 0;
    for (const [axis, size] of [['x', 'w'], ['y', 'h']]) {
      for (const [a, b, c, d] of [[previous, previousHurt, box, hurt], [previousHurt, previous, hurt, box]]) {
        const start = a[axis] + a[size] - b[axis], end = c[axis] + c[size] - d[axis];
        if (start < 0) entry = Math.max(entry, -start / (end - start));
      }
    }
    return entry;
  },
  moveData(att, m, px, py) {
    const d = m.d, ch = m.charge, tier = att.tier, r = d.ang * DEG;
    // 俯衝重砸（空中 S＋J／K）：從這次騰空的最高點算墜落高度，最多加 trackA.dive.maxBonus 倍擊退（角度本來就幾乎垂直）
    const D = TUNE.trackA.dive, fall = DIVE_MOVES.has(d.id) ? Math.max(0, att.y - (m.fallFrom ?? att.y)) : 0;
    const dive = 1 + clamp(fall / D.refFallPx, 0, 1) * D.maxBonus;
    // 物理參數表：蓄力擊飛倍率 M_kb(u)＝1＋1.8·u^1.65（u＝蓄力進度 level，2.4 秒滿蓄），取代舊的 1＋maxChargeMultiplier·蓄力值
    return {
      dmg: d.dmg * (1 + C.CHARGE.DMG * ch) * C.POWER.DMG[tier],
      kb: d.kb * Weight.kbMult(m.level ?? 0) * C.POWER.KB[tier] * dive + m.inheritedSpeed * C.IMPACT.INHERIT, kbg: d.kbg, fallHeight: fall,
      dirX: Math.cos(r) * att.facing, dirY: -Math.sin(r), hs: d.hs, chargeMove: !!d.charge, dive: DIVE_MOVES.has(d.id),
      grade: Math.min(4, d.grade + (ch > 0.8 ? 1 : 0) + (tier >= 3 && d.grade >= 2 ? 1 : 0)),
      guard: d.guard * (1 + ch * 1.6), gain: d.gain * (1 + ch), px, py, tier,
      pw: this.strength(att, m), melee: true, moveId: d.id, charge: ch, level: m.level ?? 0, overdrive: typeof Overdrive !== 'undefined' && Overdrive.is(m), inheritedSpeed: m.inheritedSpeed * C.IMPACT.INHERIT_EVENT,   // level：蓄力等級 0～1（臨界終結看滿蓄）
    };
  },
  strength(f, m) {
    return m.d.pw * (1 + m.charge * 1.6) * C.POWER.KB[f.tier];
  },
  applyHit(g, att, def, h) {
    if (def.invuln > 0 || (def.state === 'ko' && !def.launched)) return 'none';
    // V4.3：Tier 0（被抓、嵌牆、拼拳凍結、K.O.）擋下一般命中；先問狀態機，才不會扣了血卻切不了狀態
    if (!def.sm.canInterrupt(V44.TIER.STUN)) return 'none';
    h = Grab.homeRun(att, def, h) || h;   // V4.4：被自己高拋的對手吃到 K 蓄力招＝全壘打（grab.js）
    const n = Math.hypot(h.dirX, h.dirY) || 1, dx = h.dirX / n, dy = h.dirY / n;
    let tier = h.tier !== undefined ? h.tier : att ? att.tier : 0;
    const px = h.px !== undefined ? h.px : def.x, py = h.py !== undefined ? h.py : def.y - 44;
    const from = h.debris || h.shockwave ? px : att?.x;   // 殘骸、衝擊波：看從哪一邊撞上來
    const frontal = from === undefined || Math.abs(from - def.x) < 6 || sgn(from - def.x) === def.facing;
    const guarding = def.state === 'block' || def.state === 'blockstun';
    if (guarding && frontal && !h.unblockable && !(h.contactStamp < def.guardStamp)) {
      const delay = ((h.contactStamp ?? g.combatStamp) - def.blockStart) / 1000;
      def.lastGuardDelta = delay;
      const perfect = delay >= 0 && delay <= C.DEFENSE.PERFECT;
      if (att && h.melee && perfect && delay <= C.DEFENSE.COUNTER) {
        this.parry(g, att, def, h, px, py);
        return 'parry';
      }
      this.block(g, att, def, h, px, py, dx, perfect);
      return 'block';
    }
    // V4.4 臨界擊潰（src/combat/critical.js）：臨界中吃到滿蓄／灌籃／拼拳決勝 → 終結貫穿；擋下來的不算，所以放在防禦判定之後
    const fin = Critical.finisher(g, att, def, h);
    if (fin) { h = fin.h; tier = h.tier; }   // 終結貫穿的穿透等級要算進這次的撞擊（IMPACT_EVENT.penetration）
    let dmg = h.dmg, kb = h.kb;
    const wasCharging = def.state === 'chargeHeavy';   // 蓄力中被打 → ChargeBroken（沒有霸體）
    const counter = h.counter ?? (def.state === 'chargeHeavy');
    if (counter) { dmg *= C.CHARGE.COUNTER; kb *= C.CHARGE.COUNTER; }
    dmg *= Math.max(0.42, 1 - def.combo * 0.065);
    kb *= 1 + C.LOW_HP_KB * (h.kbg || 0) * (1 - def.hp / C.HP);
    kb = Math.min(kb, C.MAX_KB);
    Critical.damage(def, dmg); def.combo++; def.flash = 0.1;   // hp 打到 0＝臨界（臨界擊潰）或沒事（無限沙盒），不會直接倒
    if (att) {
      Momentum.gain(att, (h.gain || 1) * C.POWER.RATE * C.POWER.DEALT * (counter ? 1.3 : 1));
      att.stats.dealt += dmg; att.comboDealt = def.combo;
    }
    Momentum.gain(def, (h.gain || 1) * C.POWER.RATE * C.POWER.TAKEN);
    if (fin && !def.ko) { def.ko = true; kb = Math.max(kb, 1500); }   // 只有臨界終結會打倒
    // 擊飛
    def.dropObject(); def.move = null; def.charge = 0; def.hang = 0; def.trail.length = 0; UpAttack.interrupted(def);
    def.kbTier = Math.max(tier, Math.floor((h.charge || 0) * 4)); def.kbFrom = att; def.odKeep = h.overdrive ? TUNE.trackA.overdrive.victimSpeedKeep : 0;   // TRUE OVERDRIVE 打飛：穿牆不減速
    // V4.3 分層頓幀（src/combat/weight.js）：實際停的時間跟 IMPACT_EVENT.hitstopFrames 一致
    const hitstop = Weight.hitstopSec(h, counter, kb);
    g.hitstop(hitstop, Weight.hitstopTier(h), def.idx);   // 頓幀層給畫面（CharacterRenderState.hitstopTier）
    const event = ImpactEvent.create(att, px, py, dx, dy, kb, def.kbTier, h.inheritedSpeed || 0, hitstop);
    g.lastImpactEvent = event; ImpactEvent.emit(g, event, def.idx);
    if (fin && !h.clashDecisive) Critical.trigger(g, att, def, fin.kind, event);   // 拼拳決勝的 FINISHER_TRIGGER 由 ClashManager 送
    def.grabbedBy?.releaseGrab(); def.releaseGrab(); def.aura = 0;
    def.vx = event.direction.x * event.baseForce; def.vy = event.direction.y * event.baseForce;
    def.hitstun = Math.min(C.HITSTUN.MAX, C.HITSTUN.BASE + kb * C.HITSTUN.PER_KB);
    if (kb >= C.LAUNCH_KB || def.ko || (!def.onGround && kb > 360)) {
      def.launched = true; def.launchT = 0; def.bounces = 0; def.spin = 0; def.spinV = (dx >= 0 ? 1 : -1) * def.facing * Ricochet.spinRate(kb);   // 物理參數表：布娃娃每 px/s 轉 0.966 度（1056 px/s ≈ 每秒 2.8 圈）
      if (dy < 0 || def.ko) def.onGround = false;
      def.chargeBroken = false; def.setState('launched', 'external'); def.stT = 0;
    } else {
      if (def.onGround && dy > -0.35) def.vy = 0;
      def.chargeBroken = wasCharging; def.launched = false; def.setState('hitstun', 'external'); def.stT = 0;
    }
    if (att && Math.abs(def.x - att.x) > 4) def.facing = sgn(att.x - def.x);
    if (h.melee && UpAttack.isUp(h.moveId)) UpAttack.carry(att, def);   // V4.4 升空上勾：對手跟著升到同一個高度
    def.stats.maxKbTaken = Math.max(def.stats.maxKbTaken || 0, kb);
    g.hitFX(att, def, px, py, h.grade || 0, kb, dx, dy, counter, h);
    if (def.ko) g.onKO(att, def);
    return 'hit';
  },
  block(g, att, def, h, px, py, dx, perfect) {
    const kb = Math.min(h.kb, C.MAX_KB), chip = h.dmg * C.GUARD.CHIP;
    Critical.damage(def, chip, Math.min(def.hp, 1));   // 擋招削血不會削進臨界；已經在臨界（hp 0）也不會因為擋了一下回到 1
    def.blockStart = -Infinity;
    def.lastDefense = perfect ? '精準格擋' : '格擋';
    def.kbTier = h.tier || 0; def.kbFrom = att;
    if (perfect) g.fx.text(px, py - 28, 'キンッ！', 20, '#d4efff', 0.45);
    def.vx = sgn(dx || -def.facing) * Math.max(160, kb * C.GUARD.PUSH); if (!def.onGround) def.vy = Math.min(def.vy, -120);
    def.hitstun = Math.min(0.23, 0.05 + kb * 0.00007) * (perfect ? 0.55 : 1); def.setState('blockstun', 'external'); def.stT = 0;
    if (att && !h.debris) { if (!h.shockwave) att.vx -= att.facing * Math.min(380, kb * 0.18); Momentum.gain(att, (h.gain || 1) * C.POWER.RATE * C.POWER.BLOCKED); }
    Momentum.gain(def, (h.gain || 1) * C.POWER.RATE * C.POWER.BLOCKED);
    g.blockFX(def, px, py, kb, h);
  },
  parry(g, att, def, h, px, py) {
    def.setState('parry'); def.stT = 0; def.vx = 0; def.blockStart = -Infinity; def.lastDefense = '極限反制'; def.stats.parries++;
    Momentum.gain(def, C.POWER.PARRY);
    att.move = null; att.charge = 0; att.setState('recoil', 'external'); att.vx = -att.facing * 420; if (!att.onGround) att.vy = -200;
    const P = TUNE.trackA.parry; g.hitstop(P.hitstopSec); g.slowmo(P.slowmoScale, P.slowmoSec);   // 第一版的彈反定格
    g.parryFX(def, att, px, py);
  },
  clash(g, a, b, ha, hb) {
    const x = (Math.max(ha.x, hb.x) + Math.min(ha.x + ha.w, hb.x + hb.w)) / 2;
    const y = (Math.max(ha.y, hb.y) + Math.min(ha.y + ha.h, hb.y + hb.h)) / 2;
    const sa = this.strength(a, a.move), sb = this.strength(b, b.move);
    g.lastClash = [sa, sb];
    // 手感精修：TRUE OVERDRIVE 絕對拼拳優先——只有一方滿蓄＝直接打穿，不互彈、不進拼拳、不看冷卻
    const od = typeof Overdrive !== 'undefined' && Overdrive.winner(a, b);
    if (od && g.clashManager) {
      for (const f of [a, b]) { f.move.hitSet.add(f.opp); f.move.clashed = true; f.stats.clashes++; }
      const res = g.clashManager.punchThrough(od, od.opp, od.move, { x, y }, 'overdrive');
      g.clashManager.last = { id: ++g.clashManager.seq, kind: 'OVERDRIVE', ratio: Math.max(sa, sb) / Math.max(1e-9, Math.min(sa, sb)), winner: od.idx, ...res };
      g.clashFX(x, y, sa + sb, a, b, true, od);
      return;
    }
    const rush = !a.move.d.charge && !b.move.d.charge;
    const ratio = Math.max(sa, sb) / Math.min(sa, sb);
    const dir = sgn(b.x - a.x);
    for (const [f, away] of [[a, -dir], [b, dir]]) {
      Momentum.gain(f, C.POWER.CLASH); f.stats.clashes++;
      f.move.hitSet.add(f.opp);
      f.move.clashed = true;
      if (rush && ratio < C.CLASH.RUSH_RATIO) {
        f.move = null; f.setState('clash', 'external'); f.vx = away * C.CLASH.RUSH_PUSH;
      }
    }
    if (rush && ratio < C.CLASH.RUSH_RATIO) {
      g.rushClashFX(x, y, a, b);
      return;
    }
    // 大力對碰（V4.4 定稿 06 物理拼拳）：不在 4 秒冷卻內 → 交給 ClashManager 比總動能（懸殊打穿／勢均力敵微時停）
    if (sa + sb >= 7 && g.clashManager.ready()) {
      const r = g.clashManager.collide(a, b, { x, y });
      if (r === 'freeze') { g.clashFX(x, y, sa + sb, a, b, true, null); return; }
      if (r === 'punch') { g.clashFX(x, y, sa + sb, a, b, true, g.clashManager.last && g.fighters[g.clashManager.last.winner]); return; }
    }
    const win = sa > sb ? a : b, lose = win.opp, winnerMove = win.move;
    for (const [f, power, other, away] of [[a, sa, sb, -dir], [b, sb, sa, dir]]) {
      f.move = null; f.setState('recoil', 'external');
      f.vx = away * (230 + 550 * clamp(other / power - 1, 0, 0.5));
      if (!f.onGround) f.vy = -155;
    }
    const breakthrough = clamp((ratio - C.CLASH.EVEN_RATIO) / C.CLASH.BREAK_WIDTH, 0, 1);
    if (breakthrough > 0 && !lose.invuln) {
      const hit = this.moveData(win, winnerMove, x, y);
      hit.dmg *= breakthrough; hit.kb *= breakthrough;
      this.applyHit(g, win, lose, hit);
    }
    g.clashFX(x, y, sa + sb, a, b, sa + sb >= 7, breakthrough > 0 ? win : null);
  },
};

// =====================================================================
// 10 保留區段編號
// =====================================================================
