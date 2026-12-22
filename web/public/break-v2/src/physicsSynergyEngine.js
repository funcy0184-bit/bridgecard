'use strict';
// =====================================================================
// V5.0 OVERDRIVE IMPACT — 跨流派物理化學反應引擎（Zero-Conflict 外掛模組）
//
// 四種反應（synergyTag）：
//   IGNITE_CHAIN          熱能拳／鎖鏈摩擦火花／高速撞牆火花 點燃推進留下的瓦斯尾跡 → 整條連環爆
//                         （點火的人是誰，爆炸就算誰的：敵人可以引爆你的尾跡炸你自己）
//   CROSS_PORTAL_OR_PRISM 地葬石／百鬼小鬼／凝滯碎岩 撞上鏡子（×1.5 折射、改歸屬）或穿過蟲洞（改道）
//   OBJECT_HIJACK         鎖鏈／凝滯 抓住敵方的小鬼、石頭、碎岩 → 歸屬權轉移
//   SUPER_COLLISION       兩個高速物體對撞（速度相加 > 2400）→ 卡肉 4 幀＋雙向震波
//
// 安全：全部物體硬上限 2600 px/s；超過 1500 的小鬼／投射物逐段（≤ 24px）檢查穿牆；
//       鎖鏈／鏡廊／蟲洞迴圈／凝滯 都有逾時與「目標消失就放開」的防死鎖。
// 所有轉移都寫 ent.owner 與 ent.ownerId（= 新主人的 idx），給連線同步與視覺用。
// 不改核心檔案、不加按鍵、不畫 UI 條。關閉：PhysicsSynergyEngine.config.enabled = false 或 ?synergy=0
// =====================================================================
(function (root) {
  if (root.PhysicsSynergyEngine) return;

  const config = {
    enabled: true,
    speedCap: 2600,           // 全物體硬上限
    substepAbove: 1500,       // 超過這速度逐段檢查穿牆
    substepPx: 24,
    tagSec: 0.6,              // synergyTag 留多久給視覺讀
    ignite: { radius: 70, chainDelaySec: 0.035, boomRadius: 62, dmg: 24, kb: 1050, wallSparkSpeed: 1500, cdSec: 0.6 },
    prism: { refractMult: 1.5 },
    hijack: { chainRadius: 32, minSpeed: 1400, speedMult: 1.2 },
    collision: { sumSpeed: 2400, closingSpeed: 1800, minEach: 300, hitstopFrames: 4, radius: 95, power: 700, dmg: 22, pairCdSec: 1.0 },
    portalLoop: { maxPerSec: 4, lockoutSec: 0.6 },
    tether: { maxSec: 6 },
  };
  try {
    if (typeof location !== 'undefined' && /[?&]synergy=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 非瀏覽器環境 */ }

  const TAGS = ['IGNITE_CHAIN', 'CROSS_PORTAL_OR_PRISM', 'OBJECT_HIJACK', 'SUPER_COLLISION'];
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sg = v => (v < 0 ? -1 : 1);
  const same = (a, b) => !!a && !!b && (a === b || (a.team !== undefined && a.team === b.team));
  const archOf = f => (f && (f.archetype || (f.ch && f.ch.archetype))) || '';
  const foes = (g, f) => (g.fighters || []).filter(o => o && o !== f && !o.ko && !same(o, f));
  const speed = e => Math.hypot(e.vx || 0, e.vy || 0);

  function capSpeed(e, cap = config.speedCap) {
    const sp = speed(e);
    if (sp > cap) { e.vx *= cap / sp; e.vy *= cap / sp; return true; }
    return false;
  }
  // 高速物體逐段推進：每段 ≤ maxStep px，fn(x, y, i) 回傳 true 就停在那一段
  function substep(x0, y0, x1, y1, maxStep, fn) {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / Math.max(1, maxStep)));
    for (let i = 1; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
      if (fn(x, y, i, n)) return { x, y, i, n, stopped: true };
    }
    return { x: x1, y: y1, i: n, n, stopped: false };
  }

  function wrap(obj, name, pre, post) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__synergy) return false;
    const w = function (...args) {
      let c;
      if (pre) {
        const r = pre.call(this, args, orig);
        if (r && r.__replace) return r.value;
        if (r && r.__ctx !== undefined) c = r.__ctx;
      }
      const res = orig.apply(this, args);
      if (post) post.call(this, res, args, c);
      return res;
    };
    for (const k of Object.keys(orig)) if (k.startsWith('__') && !(k in w)) w[k] = orig[k];
    w.__synergy = true;
    w.__synergyOriginal = orig;
    obj[name] = w;
    return true;
  }
  const withCtx = c => ({ __ctx: c });

  // =====================================================================
  class SynergyEngine {
    constructor(g) {
      this.g = g;
      this.reset();
      this.installInstanceHooks();
    }

    reset() {
      this.tags = new Map();          // fighter → { tag, t }
      this.owners = new Map();        // 投射物／小鬼 → 上一幀的 owner（偵測歸屬轉移）
      this.prevPos = new Map();       // 投射物／小鬼 → 這一幀開始前的位置（穿牆逐段檢查）
      this.pairCd = new Map();        // 'a|b' → 剩餘冷卻
      this.igniteCd = new Map();      // 尾跡主人 → 冷卻
      this.tpLog = new Map();         // 實體 → 最近的傳送時間
      this.portalLock = new Map();    // 實體 → 蟲洞迴圈鎖定剩餘
      this.hijacked = new WeakSet();
      this.jobs = [];
      this.time = 0;
      this.stats = { IGNITE_CHAIN: 0, CROSS_PORTAL_OR_PRISM: 0, OBJECT_HIJACK: 0, SUPER_COLLISION: 0, capped: 0, substepped: 0, unlocks: 0 };
    }

    getTag(f) {
      const r = f && this.tags.get(f);
      return r && r.t > 0 ? r.tag : 'none';
    }
    tag(f, tag, sec = config.tagSec) {
      if (!f || TAGS.indexOf(tag) < 0) return;
      this.tags.set(f, { tag, t: sec });
      this.stats[tag]++;
    }
    setOwner(ent, owner, tag) {
      if (!ent || !owner) return;
      ent.owner = owner;
      ent.ownerId = owner.idx;
      if (tag) { ent.synergyTag = tag; ent._synStamp = this.g.time; }
      this.owners.set(ent, owner);
    }
    later(sec, fn) { this.jobs.push({ t: sec, fn }); }
    ring(x, y, r, col, life = 0.22, w = 4) { const fx = this.g.fx; if (fx && fx.ring) fx.ring(x, y, 8, r, life, col, w); }
    text(x, y, s, col, size = 36) { const fx = this.g.fx; if (fx && fx.text) fx.text(x, y, s, size, col, 0.4, { priority: 2, dy: -0.3 }); }
    sfx(kind) {
      const V = root.OverdriveV5Moves;
      if (V && V.playSound) V.playSound(this.g, kind);
    }

    installInstanceHooks() {
      const g = this.g, E = this;
      // ---- 鏡子折射非角色物體：確保 ×1.5、改歸屬、打標籤 ----
      if (g.prism) {
        wrap(g.prism, 'tryBounce', function ([e, m, kind]) {
          if (kind === 'fighter' || !config.enabled) return null;
          return withCtx({ sp: speed(e), owner: e.owner });
        }, function (ok, [e, m, kind], c) {
          if (!ok || !c || !config.enabled) return;
          E.onRefract(e, m, kind, c);
        });
      }
      // ---- 蟲洞改道：投射物／小鬼穿門打標籤；同一物體 1 秒內穿 4 次以上 → 鎖 0.6s 防迴圈 ----
      if (g.wormhole) {
        wrap(g.wormhole, '_canTeleport', function ([ent]) {
          if (!config.enabled) return null;
          const lk = E.portalLock.get(ent);
          return lk > 0 ? { __replace: true, value: false } : null;
        });
        wrap(g.wormhole, '_teleportEntity', null, function (res, [ent, pIn, pOut, isFighter]) {
          if (!config.enabled) return;
          E.onTeleport(ent, pIn, isFighter);
        });
      }
      // ---- 凝滯定住敵方的小鬼／石頭 → 劫持（引爆時核心會把 owner 交給凝滯方）----
      if (g.stasis) {
        wrap(g.stasis, '_lockTarget', null, function (res, [owner, kind, target]) {
          if (!config.enabled || !target || kind === 'fighter' || kind === 'debris') return;
          if (target.owner && !same(target.owner, owner)) {
            target.ownerId = owner.idx;
            target.synergyTag = 'OBJECT_HIJACK'; target._synStamp = g.time;
            E.hijacked.add(target);
            E.tag(owner, 'OBJECT_HIJACK');
            E.text(target.x, target.y - 40, '劫!!', '#eab308');
          }
        });
      }
    }

    onRefract(e, m, kind, c) {
      const g = this.g, owner = m.owner;
      // 核心已經做了反射與 ×prismSpeedMult；這裡保證倍率至少 1.5 且不超過上限
      const want = Math.min(config.speedCap, c.sp * config.prism.refractMult), now = speed(e);
      if (now > 1 && now < want - 1) { e.vx *= want / now; e.vy *= want / now; }
      capSpeed(e);
      const transferred = c.owner && !same(c.owner, owner);
      if (transferred) this.setOwner(e, owner, 'CROSS_PORTAL_OR_PRISM');
      else { e.synergyTag = 'CROSS_PORTAL_OR_PRISM'; e._synStamp = g.time; }
      // 跨流派物體（別的流派生出來的石頭、小鬼、凝滯碎岩）才算化學反應
      const srcArch = archOf(c.owner);
      if (srcArch && srcArch !== 'PRISM' || transferred) {
        this.tag(owner, 'CROSS_PORTAL_OR_PRISM');
        if (c.owner && c.owner !== owner) this.tag(c.owner, 'CROSS_PORTAL_OR_PRISM');
      }
    }

    onTeleport(ent, pIn, isFighter) {
      const g = this.g;
      capSpeed(ent);
      // 迴圈偵測：1 秒內穿門超過 maxPerSec 次 → 暫停這個物體的傳送
      const log = (this.tpLog.get(ent) || []).filter(t => g.time - t <= 1);
      log.push(g.time);
      this.tpLog.set(ent, log);
      if (log.length >= config.portalLoop.maxPerSec) {
        this.portalLock.set(ent, config.portalLoop.lockoutSec);
        this.tpLog.set(ent, []);
        this.stats.unlocks++;
      }
      if (isFighter || !pIn || !pIn.owner) return;
      ent.synergyTag = 'CROSS_PORTAL_OR_PRISM'; ent._synStamp = g.time;
      ent.ownerId = ent.owner ? ent.owner.idx : ent.ownerId;
      if (archOf(ent.owner) !== 'WORMHOLE') this.tag(pIn.owner, 'CROSS_PORTAL_OR_PRISM');
    }

    // -----------------------------------------------------------------
    // IGNITE_CHAIN
    // -----------------------------------------------------------------
    igniteNear(x, y, igniter) {
      const g = this.g, U = g.skillUpgrades, C = config.ignite;
      if (!U || !U.trails || !igniter) return 0;
      let lit = 0;
      for (const [owner, tr] of U.trails) {
        if (!tr || !tr.length || (this.igniteCd.get(owner) || 0) > 0) continue;
        let k = -1, bd = C.radius;
        tr.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; k = i; } });
        if (k < 0) continue;
        const pts = tr.slice();
        U.trails.set(owner, []);
        this.igniteCd.set(owner, C.cdSec);
        // 從點火點往兩端燒過去；爆炸算點火者的
        const order = pts.map((p, i) => ({ p, d: Math.abs(i - k) })).sort((a, b) => a.d - b.d);
        const hitSet = new Set();
        order.forEach(({ p, d }) => this.later(C.chainDelaySec * (d + 1), () => {
          const w = g.world;
          if (w && w.damageCircle) w.damageCircle(p.x, p.y, C.boomRadius, 300, { dirX: 0, dirY: -1 });
          this.ring(p.x, p.y, C.boomRadius * 1.3, d % 2 ? '#e11d48' : '#fef08a', 0.2, 4);
          if (igniter.ko) return;
          for (const o of foes(g, igniter)) {
            if (hitSet.has(o) || Math.hypot(o.x - p.x, (o.y - 44) - p.y) > C.boomRadius + 24) continue;
            hitSet.add(o);
            g.applyHit(igniter, o, { dmg: C.dmg, kb: C.kb, dirX: sg(o.x - p.x || igniter.facing) * 0.4, dirY: -0.9, grade: 2, px: p.x, py: p.y, chargeU: 0.5, isSkill: true, comboTag: 'IGNITE CHAIN!' });
          }
        }));
        this.tag(igniter, 'IGNITE_CHAIN');
        if (owner !== igniter) this.tag(owner, 'IGNITE_CHAIN');
        this.text(pts[k].x, pts[k].y - 40, '引燃!!', '#fb923c', 40);
        this.sfx('ringBlast');
        lit++;
      }
      return lit;
    }
    onHit(att, def, h, res) {
      if (!att || !h || res === 'evade' || res === 'parry') return;
      // 熱能拳：崩壞者熱機中／覺醒中的拳；或任何帶火屬性的招
      const heat = (archOf(att) === 'OVERCHARGE' && ((att.thermalT || 0) > 0 || (att.chargeU || h.chargeU || 0) >= 0.95)) || h.fire || h.ignite;
      if (heat) this.igniteNear(h.px ?? def.x, h.py ?? (def.y - 44), att);
    }
    onWallCrash(f, x, y, sp) {
      if (!f || !(sp >= config.ignite.wallSparkSpeed)) return;
      // 被打飛撞牆：火花算把他打飛的人；自己衝撞就算自己
      const igniter = (f._advLastAtt && !f._advLastAtt.ko) ? f._advLastAtt : (f.launched && f.opp ? f.opp : f);
      this.igniteNear(x, y, igniter);
    }
    stepGrindSparks() {
      const g = this.g, U = g.skillUpgrades;
      if (!U || !U.vis) return;
      for (const f of g.fighters || []) {
        const v = U.vis.get(f), AM = g.advancedMoves, av = AM && AM.vis && AM.vis.get(f);
        const grinding = (v && v.variant === 'anchor_wall_grind' && v.t <= v.dur) || (av && av.variant === 'anchor_wall_grind' && av.t <= av.dur);
        if (!grinding) continue;
        const ch = g.anchor && g.anchor.chains.get(f), tg = ch && ch.target;
        const x = tg && tg.x !== undefined ? tg.x : f.x, y = tg && tg.y !== undefined ? tg.y - 44 : f.y - 44;
        this.igniteNear(x, y, f);
      }
    }

    // -----------------------------------------------------------------
    // OBJECT_HIJACK：鎖鏈飛行中擦到敵方的石頭／碎岩 → 抓過來反射出去
    // -----------------------------------------------------------------
    stepChainHijack() {
      const g = this.g, A = g.abilities, C = config.hijack;
      if (!g.anchor || !A) return;
      for (const [f, ch] of g.anchor.chains) {
        if (!f || f.ko || ch.state !== 'shoot') continue;
        for (const p of A.projectiles) {
          if (!p.owner || same(p.owner, f) || p.stoneMode === 'HOVER' || p.stoneMode === 'ORBIT' || this.hijacked.has(p)) continue;
          const px0 = ch.prevX ?? ch.x, py0 = ch.prevY ?? ch.y;
          const vx = ch.x - px0, vy = ch.y - py0, L2 = vx * vx + vy * vy || 1;
          const t = cl(((p.x - px0) * vx + (p.y - py0) * vy) / L2, 0, 1);
          if (Math.hypot(p.x - (px0 + vx * t), p.y - (py0 + vy * t)) > C.chainRadius) continue;
          const o = foes(g, f)[0];
          const tx = o ? o.x - p.x : (f.facing || 1), ty = o ? (o.y - 44) - p.y : 0, tl = Math.hypot(tx, ty) || 1;
          const sp = Math.min(config.speedCap, Math.max(C.minSpeed, speed(p) * C.speedMult));
          p.vx = (tx / tl) * sp; p.vy = (ty / tl) * sp;
          p.stoneMode = 'DIRECT'; p.homingT = 0; p.life = Math.max(p.life || 0, 1.2);
          this.hijacked.add(p);
          this.setOwner(p, f, 'OBJECT_HIJACK');
          this.tag(f, 'OBJECT_HIJACK');
          this.ring(p.x, p.y, 48, '#f97316', 0.16, 3);
          this.text(p.x, p.y - 40, '劫!!', '#f97316');
        }
      }
    }
    // 其他任何「敵方物體換到我方」的轉移（鎖鏈套小鬼、凝滯引爆…）：沒被別的反應標過就算劫持
    stepOwnerTransfers() {
      const g = this.g, A = g.abilities;
      if (!A) return;
      const seen = new Set();
      const check = e => {
        seen.add(e);
        const prev = this.owners.get(e);
        if (prev && e.owner && !same(prev, e.owner) && e._synStamp !== g.time) {
          e.ownerId = e.owner.idx;
          e.synergyTag = 'OBJECT_HIJACK'; e._synStamp = g.time;
          this.tag(e.owner, 'OBJECT_HIJACK');
        }
        if (e.owner) { this.owners.set(e, e.owner); if (e.ownerId === undefined) e.ownerId = e.owner.idx; }
      };
      for (const p of A.projectiles) check(p);
      for (const s of A.shikigami) check(s);
      for (const e of [...this.owners.keys()]) if (!seen.has(e)) this.owners.delete(e);
    }

    // -----------------------------------------------------------------
    // SUPER_COLLISION：兩個高速物體對撞
    // -----------------------------------------------------------------
    bodies() {
      const g = this.g, A = g.abilities, out = [];
      for (const f of g.fighters || []) if (f && !f.ko) out.push({ e: f, x: f.x, y: f.y - 44, r: 28, owner: f, fighter: true });
      if (A) {
        for (const p of A.projectiles) if (p.stoneMode !== 'HOVER' && p.stoneMode !== 'ORBIT' && p.owner) out.push({ e: p, x: p.x, y: p.y, r: Math.max(10, (p.size || 20) * 0.5), owner: p.owner });
        for (const s of A.shikigami) if (s.hp > 0 && !s.isGiant && s.owner) out.push({ e: s, x: s.x, y: s.y, r: 22 * (s.scale || 1), owner: s.owner });
      }
      return out;
    }
    stepCollisions() {
      const g = this.g, C = config.collision, list = this.bodies();
      for (let i = 0; i < list.length; i++) {
        const a = list[i], sa = speed(a.e);
        if (sa < C.minEach) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (same(a.owner, b.owner)) continue;
          const sb = speed(b.e);
          if (sb < C.minEach || sa + sb < C.sumSpeed) continue;
          // 兩個角色：至少一邊是被打飛的（兩人互衝屬於核心的拼拳，不算對撞）
          if (a.fighter && b.fighter && !a.e.launched && !b.e.launched) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
          // 必須是迎面或交錯（相對速度朝彼此）
          const nx = b.x - a.x, ny = b.y - a.y, rv = (a.e.vx - b.e.vx) * nx + (a.e.vy - b.e.vy) * ny;
          if (rv <= 0) continue;
          // 角色對角色：要真的迎面撞（沿連線的接近速度 ≥ closingSpeed），擦身而過不算
          if (a.fighter && b.fighter && rv / (Math.hypot(nx, ny) || 1) < C.closingSpeed) continue;
          const key = (a.e.__synId || (a.e.__synId = ++SynergyEngine.uid)) + '|' + (b.e.__synId || (b.e.__synId = ++SynergyEngine.uid));
          if ((this.pairCd.get(key) || 0) > 0) continue;
          this.pairCd.set(key, C.pairCdSec);
          this.superCollide(a, b, sa + sb);
        }
      }
    }
    superCollide(a, b, sum) {
      const g = this.g, C = config.collision;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nx = b.x - a.x, ny = b.y - a.y, nl = Math.hypot(nx, ny) || 1, ux = nx / nl, uy = ny / nl;
      if (g.hitstop) g.hitstop(C.hitstopFrames / 60);
      const w = g.world;
      if (w && w.damageCircle) w.damageCircle(mx, my, C.radius, C.power, { dirX: 0, dirY: 0 });
      // 雙向震波：兩邊沿法線各自彈開
      const push = Math.min(config.speedCap, sum * 0.45);
      for (const [s, sign] of [[a, -1], [b, 1]]) {
        const e = s.e;
        e.vx = ux * sign * push; e.vy = uy * sign * push - 120;
        capSpeed(e);
        if (s.fighter) {
          const other = s === a ? b : a;
          if (other.owner && !other.owner.ko && !same(other.owner, e)) {
            g.applyHit(other.owner, e, { dmg: C.dmg, kb: push, dirX: ux * sign, dirY: uy * sign - 0.2, grade: 3, px: mx, py: my, chargeU: 0.8, isSkill: true, comboTag: 'SUPER COLLISION!' });
          }
        }
      }
      this.ring(mx, my, C.radius * 1.5, '#ffffff', 0.26, 6);
      this.ring(mx, my, C.radius, '#fde047', 0.2, 4);
      this.text(mx, my - 50, '對撞!!', '#fde047', 46);
      if (g.cam && g.cam.shakeTier) g.cam.shakeTier(3, ux, uy);
      this.tag(a.owner, 'SUPER_COLLISION');
      if (b.owner !== a.owner) this.tag(b.owner, 'SUPER_COLLISION');
      this.sfx('gauntlet');
    }

    // -----------------------------------------------------------------
    // 安全：速度上限、逐段穿牆檢查、鎖鏈防死鎖
    // -----------------------------------------------------------------
    recordPositions() {
      const A = this.g.abilities;
      this.prevPos.clear();
      if (!A) return;
      for (const p of A.projectiles) this.prevPos.set(p, { x: p.x, y: p.y });
      for (const s of A.shikigami) this.prevPos.set(s, { x: s.x, y: s.y });
    }
    stepSafety() {
      const g = this.g, A = g.abilities, w = g.world, C = config;
      for (const f of g.fighters || []) if (f && capSpeed(f)) this.stats.capped++;
      if (!A) return;
      const ents = [...A.projectiles.filter(p => p.stoneMode !== 'HOVER' && p.stoneMode !== 'ORBIT'), ...A.shikigami.filter(s => s.hp > 0)];
      for (const e of ents) {
        if (capSpeed(e)) this.stats.capped++;
        const p0 = this.prevPos.get(e);
        if (!p0 || !w || !w.solidAt) continue;
        // 本來就設計成穿樓的（攻城錘、貫穿光束）不擋；起點在牆裡、終點在牆裡的交給核心處理
        if (e.isBatteringRam || e.buildingPierce || e.evaporateGrey) continue;
        if (w.solidAt(p0.x, p0.y) || w.solidAt(e.x, e.y)) continue;
        const moved = Math.hypot(e.x - p0.x, e.y - p0.y), dt = g._synDt || 1 / 60;
        if (moved / dt <= C.substepAbove || moved <= C.substepPx) continue;
        // 這一幀跨太遠：逐段看中間有沒有整格牆被直接跳過去
        // 取樣間距不超過半格，薄牆（1 格）也不會被跳過
        const hit = substep(p0.x, p0.y, e.x, e.y, Math.min(C.substepPx, (w.cell || 16) * 0.5), (x, y) => {
          if (!w.solidAt(x, y)) return false;
          const c = Math.floor(x / w.cell), r = Math.floor(y / w.cell), i = r * w.cols + c;
          return !(w.oneWay && w.oneWay[i] === 1);
        });
        if (hit.stopped && (hit.x !== e.x || hit.y !== e.y)) {
          // 停在撞到的那一格前面，下一幀交給核心處理撞牆（撞爆／反彈）
          const back = Math.max(0, hit.i - 1) / hit.n;
          e.x = p0.x + (e.x - p0.x) * back; e.y = p0.y + (e.y - p0.y) * back;
          this.stats.substepped++;
        }
      }
    }
    stepTethers() {
      const g = this.g, A = g.abilities;
      if (g.anchor && g.anchor.chains) {
        for (const [f, ch] of [...g.anchor.chains]) {
          const tg = ch.target;
          const gone = (ch.targetKind === 'fighter' && tg && tg.ko)
            || (ch.targetKind === 'shikigami' && tg && A && !A.shikigami.includes(tg) && ch.state !== 'shoot')
            || (ch.t || 0) > config.tether.maxSec;
          if (gone) { g.anchor.abortChain(f); this.stats.unlocks++; }
        }
      }
    }

    update(dt) {
      if (!config.enabled || !(dt > 0)) return;
      const g = this.g;
      g._synDt = dt;
      this.time += dt;
      if (this.jobs.length) {
        const due = [];
        for (const j of this.jobs) { j.t -= dt; if (j.t <= 0) due.push(j); }
        if (due.length) {
          this.jobs = this.jobs.filter(j => j.t > 0);
          for (const j of due) { try { j.fn(); } catch (_) { /* 單一事件失敗不拖垮戰鬥 */ } }
        }
      }
      for (const m of [this.pairCd, this.igniteCd, this.portalLock]) for (const [k, v] of [...m]) { if (v - dt <= 0) m.delete(k); else m.set(k, v - dt); }
      for (const [f, r] of [...this.tags]) { r.t -= dt; if (r.t <= 0) this.tags.delete(f); }
      this.stepGrindSparks();
      this.stepChainHijack();
      this.stepOwnerTransfers();
      this.stepCollisions();
      this.stepTethers();
      this.stepSafety();
    }
  }
  SynergyEngine.uid = 0;

  // =====================================================================
  function ensure(g) {
    if (!g || !config.enabled) return g ? g.synergyEngine || null : null;
    if (!g.synergyEngine) { try { g.synergyEngine = new SynergyEngine(g); } catch (_) { return null; } }
    return g.synergyEngine;
  }

  function installPrototypes() {
    const G = typeof Game === 'function' ? Game : root.Game;
    if (!G || !G.prototype) return false;
    wrap(G.prototype, 'newMatch', null, function () { if (this.synergyEngine) this.synergyEngine.reset(); });
    wrap(G.prototype, 'startMatch', null, function () { if (this.synergyEngine) this.synergyEngine.reset(); });
    wrap(G.prototype, 'stepSharedAfterFighters', function () {
      const E = ensure(this);
      if (E) { try { E.recordPositions(); } catch (_) { /* 不影響戰鬥 */ } }
      return null;
    }, function (res, [dt]) {
      const E = config.enabled && this.synergyEngine;
      if (E) { try { E.update(dt); } catch (_) { /* 不影響戰鬥 */ } }
    });
    wrap(G.prototype, 'applyHit', null, function (res, [att, def, h]) {
      const E = config.enabled && this.synergyEngine;
      if (E) { try { E.onHit(att, def, h, res); } catch (_) { /* 不影響戰鬥 */ } }
    });
    wrap(G.prototype, 'wallCrashFX', null, function (res, [f, x, y, sp]) {
      const E = config.enabled && this.synergyEngine;
      if (E) { try { E.onWallCrash(f, x, y, sp); } catch (_) { /* 不影響戰鬥 */ } }
    });
    return true;
  }
  const installed = installPrototypes();

  const api = {
    version: '5.0.0',
    config, installed, TAGS,
    SynergyEngine,
    install: g => ensure(g),
    capSpeed, substep,
    getTag: f => (f && f.g && f.g.synergyEngine ? f.g.synergyEngine.getTag(f) : 'none'),
  };
  root.PhysicsSynergyEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
