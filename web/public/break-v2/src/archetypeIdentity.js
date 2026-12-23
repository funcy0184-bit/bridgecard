'use strict';
// =====================================================================
// 斷界之拳 V2｜流派辨識度外掛（archetypeIdentity.js，Zero-Conflict Module）
//   痛點：開局 60 秒大家都在跑、跳、打 J1→J2→J3，10 隻角色摸起來一樣。
//   1. 移動手感分流：跑速／加速／跳高／重力／空中操控，每個流派一套倍率
//   2. 常駐剪影：待機、移動時就看得出是誰（鐵鏈、噴嘴、菱鏡、金環、紅藍電弧…）
//   3. 普攻 J／重攻 K 帶招牌：出招節奏、距離、重量各自不同＋專屬手勢小特效
//   不改任何核心檔：載入後把 Fighter.update／startMove／onMoveActive、
//   Renderer.drawFighterFull 包一層。config.enabled=false 或網址 ?identity=0 → 跟沒載入一樣。
// =====================================================================
(function (root) {
  if (root.OverdriveArchetypeIdentity) return;

  const config = { enabled: true, props: true, moveFeel: true, attackFeel: true };
  try {
    if (typeof location !== 'undefined' && /[?&]identity=0\b/.test(location.search || '')) config.enabled = false;
  } catch (_) { /* 沒有 location 就算了 */ }

  // ── 1. 移動手感（乘在 tune.movement / tune.physics 上，只在該角色自己的 update 期間生效）──
  //   run=跑速 accel=地面加速 jump=起跳 air=空中加速 grav=重力 fall=下墜加成 dodge=閃避速度
  const MOVE = {
    OVERCHARGE: { run: 1.00, accel: 1.20, jump: 1.00, air: 1.00, grav: 1.06, fall: 1.00, dodge: 1.05 },
    SUMMONER:   { run: 0.94, accel: 0.95, jump: 1.06, air: 1.22, grav: 0.80, fall: 0.90, dodge: 1.00 },
    EARTH:      { run: 0.88, accel: 0.82, jump: 0.92, air: 0.85, grav: 1.16, fall: 1.12, dodge: 0.92 },
    PRISM:      { run: 1.08, accel: 1.10, jump: 1.04, air: 1.10, grav: 0.94, fall: 1.00, dodge: 1.10 },
    ANCHOR:     { run: 0.93, accel: 0.90, jump: 0.95, air: 0.92, grav: 1.10, fall: 1.08, dodge: 0.96 },
    NITRO:      { run: 1.24, accel: 1.40, jump: 0.98, air: 1.20, grav: 1.04, fall: 1.00, dodge: 1.18 },
    WORMHOLE:   { run: 1.04, accel: 1.00, jump: 1.02, air: 1.28, grav: 0.88, fall: 0.94, dodge: 1.12 },
    POLARITY:   { run: 1.06, accel: 1.12, jump: 1.00, air: 1.05, grav: 1.00, fall: 1.00, dodge: 1.04 },
    COLOSSUS:   { run: 0.78, accel: 0.70, jump: 0.88, air: 0.78, grav: 1.24, fall: 1.15, dodge: 0.86 },
    STASIS:     { run: 1.00, accel: 1.00, jump: 1.03, air: 1.00, grav: 0.86, fall: 0.88, dodge: 1.00 },
  };

  // ── 3. 普攻／重攻節奏：st/ac/rc=前搖/判定/收招時間 reach=距離 lunge=踏步 dmg/kb=傷害/擊退 ──
  //   all 套用到每一招；其他 key（jab1/jab3/charge…）再疊上去
  const ATTACK = {
    OVERCHARGE: { all: { st: 1.00, rc: 0.95, kb: 1.06 }, charge: { st: 0.92 } },
    SUMMONER:   { all: { reach: 1.12, lunge: 0.85, dmg: 0.96 } },
    EARTH:      { all: { st: 1.14, rc: 1.08, dmg: 1.08, kb: 1.10 } },
    PRISM:      { all: { st: 0.88, rc: 0.90, reach: 1.04, dmg: 0.96 } },
    ANCHOR:     { all: { st: 1.06, kb: 1.06 }, jab3: { reach: 1.85, lunge: 0.4, st: 1.18, kb: 1.12 } },
    NITRO:      { all: { st: 0.80, ac: 0.90, rc: 0.86, lunge: 1.22, dmg: 0.94 } },
    WORMHOLE:   { all: { reach: 1.18, lunge: 0.9 } },
    POLARITY:   { all: { st: 0.94, kb: 1.08 } },
    COLOSSUS:   { all: { st: 1.45, ac: 1.10, rc: 1.22, reach: 1.16, dmg: 1.30, kb: 1.36, lunge: 0.85 } },
    STASIS:     { all: { rc: 0.82, dmg: 0.96 } },
  };

  // ── 2. 常駐剪影配色 ──
  const LOOK = {
    OVERCHARGE: { a: '#ff4e24', b: '#ffd2a0' },
    SUMMONER:   { a: '#9b51ff', b: '#5ee7ff' },
    EARTH:      { a: '#8a5a2b', b: '#f4b938' },
    PRISM:      { a: '#8ff3ff', b: '#ffffff' },
    ANCHOR:     { a: '#59606b', b: '#c9d2dc' },
    NITRO:      { a: '#ff8a1f', b: '#ffe36a' },
    WORMHOLE:   { a: '#5b2bd9', b: '#d6b8ff' },
    POLARITY:   { a: '#ff3b4f', b: '#3b8bff' },
    COLOSSUS:   { a: '#b45309', b: '#fbbf24' },
    STASIS:     { a: '#e8c15a', b: '#fff7d6' },
  };
  const COLOSSUS_BODY_SCALE = 1.1;   // 泰坦常駐大一號（純視覺；巨化時交給 colossus 系統）

  const archOf = f => (f && ((f.ch && f.ch.archetype) || f.archetype)) || '';
  const on = k => config.enabled && config[k] !== false;

  // ───────────────────────────── 移動 ─────────────────────────────
  function movementFor(arch, M0, P0) {
    const p = MOVE[arch];
    if (!p) return null;
    const M = Object.assign({}, M0), P = Object.assign({}, P0);
    M.runSpeed = M0.runSpeed * p.run;
    M.walkSpeed = M0.walkSpeed * p.run;
    M.groundAccel = M0.groundAccel * p.accel;
    M.groundFriction = M0.groundFriction * (0.7 + 0.3 * p.accel);
    M.airAccel = M0.airAccel * p.air;
    M.jumpSpeed = M0.jumpSpeed * p.jump;
    M.airJumpSpeed = M0.airJumpSpeed * p.jump;
    M.dodgeSpeed = M0.dodgeSpeed * p.dodge;
    P.gravity = P0.gravity * p.grav;
    if (P0.fallGravityMul) P.fallGravityMul = P0.fallGravityMul * p.fall;
    // 跳高跟重力一起改 → 用 jump² / grav 維持「跳得多高」可預期（泰坦矮、百鬼飄）
    return { M, P };
  }

  // ───────────────────────────── 招式 ─────────────────────────────
  const defCache = new Map();          // arch → WeakMap(baseDef → variantDef)
  function variantDef(arch, d) {
    const A = ATTACK[arch];
    if (!A || !d) return d;
    let wm = defCache.get(arch);
    if (!wm) { wm = new WeakMap(); defCache.set(arch, wm); }
    let v = wm.get(d);
    if (v) return v;
    v = Object.assign({}, d);
    const layers = [A.all, A[d.id], d.charge ? A.charge : null].filter(Boolean);
    for (const L of layers) for (const k of Object.keys(L)) if (typeof v[k] === 'number') v[k] *= L[k];
    v.identityArch = arch;
    v.identityBase = d;
    wm.set(d, v);
    return v;
  }

  // ───────────────────────────── 視覺狀態 ─────────────────────────────
  const vis = new WeakMap();
  function stateOf(f) {
    let s = vis.get(f);
    if (!s) { s = { t: Math.random() * 10, chain: null, lash: 0, lashX: 0, lashY: 0, puff: 0, pol: 0 }; vis.set(f, s); }
    return s;
  }

  // 出招瞬間：每個流派的招牌手勢小特效（不加速度線、不震鏡頭）
  function onAttack(f, m) {
    const g = f.g, d = m.d, arch = archOf(f), fc = f.facing || 1;
    const u = m.chargeU || 0, heavy = !!d.charge || d.grade >= 2;
    const hx = f.x + fc * Math.max(40, (d.reach || 70) * 0.7), hy = f.y - 48 + (d.dive ? 16 : d.rise ? -16 : 0);
    const S = stateOf(f), fx = g.fx, P = g.particles, PKk = typeof PK !== 'undefined' ? PK : { DUST: 0, SPARK: 1, GLOW: 3, SMOKE: 5, GLASS: 6 };
    const L = LOOK[arch] || { a: '#fff', b: '#fff' };
    const spark = (n, col, sp = 380, life = 0.22, size = 3, kind = PKk.SPARK) => {
      if (!P) return;
      for (let i = 0; i < n; i++) {
        const a = (Math.random() - 0.5) * 1.6 + (fc > 0 ? 0 : Math.PI);
        P.spawn(kind, hx, hy, Math.cos(a) * sp * (0.5 + Math.random()), Math.sin(a) * sp * (0.5 + Math.random()) - 40, life, size, col, 0.2);
      }
    };
    switch (arch) {
      case 'NITRO': {
        // 每拳帶火花＋手肘排氣後座力（身體被往後頂一下）
        spark(heavy ? 9 : 5, L.b, 460);
        if (P) for (let i = 0; i < (heavy ? 4 : 2); i++) P.spawn(PKk.SMOKE, f.x - fc * 22, f.y - 52, -fc * (160 + Math.random() * 120), -30 - Math.random() * 40, 0.4, 7 + Math.random() * 5, '#6b6f78', 0.3);
        f.vx -= fc * (heavy ? 90 : 55);
        S.puff = 0.12;
        break;
      }
      case 'COLOSSUS': {
        // 慢但重：落地拳壓塵土環
        if (fx) fx.ring(f.x + fc * 20, f.y - 4, 10, heavy ? 120 : 78, 0.3, L.b, heavy ? 5 : 3.5, { squash: 0.28 });
        if (g.dustBurst) g.dustBurst(f.x + fc * 30, f.y, heavy ? 10 : 6, heavy ? 0.9 : 0.6);
        break;
      }
      case 'ANCHOR': {
        // J3：鐵鏈抽人（鏈子甩到判定最遠端）
        if (d.id === 'jab3' || heavy) { S.lash = 0.22; S.lashX = f.x + fc * (d.reach || 78) * 0.95; S.lashY = hy; }
        spark(3, L.b, 260, 0.18, 2.5);
        break;
      }
      case 'POLARITY': {
        // J1 紅、J2 藍、J3 紅藍對撞
        S.pol = (S.pol + 1) % 3;
        const col = d.id === 'jab3' || heavy ? null : (S.pol % 2 ? L.b : L.a);
        if (col) spark(5, col, 420, 0.2, 2.6);
        else { spark(4, L.a, 420, 0.24, 2.8); spark(4, L.b, 420, 0.24, 2.8); if (fx) fx.ring(hx, hy, 6, 46, 0.2, '#ffffff', 2.5); }
        break;
      }
      case 'PRISM': spark(heavy ? 7 : 4, L.b, 520, 0.16, 2.4, PKk.GLASS); if (fx) fx.ring(hx, hy, 4, 30, 0.14, L.a, 2); break;
      case 'STASIS': if (fx) { fx.ring(hx, hy, 34, 6, 0.24, L.a, 2.5); if (heavy) fx.ring(f.x, f.y - 50, 20, 70, 0.3, L.b, 2); } break;
      case 'WORMHOLE': if (fx) { fx.ring(hx, hy, 26, 4, 0.2, L.a, 4); fx.ring(hx, hy, 12, 2, 0.16, L.b, 2); } break;
      case 'SUMMONER': if (P) for (let i = 0; i < 4; i++) P.spawn(PKk.GLOW, hx + fc * i * 8, hy + (Math.random() - 0.5) * 14, fc * 120, -20, 0.28, 5, i % 2 ? L.a : L.b, 0.3); break;
      case 'EARTH': if (P) for (let i = 0; i < (heavy ? 6 : 3); i++) P.spawn(PKk.ROCK ?? 2, hx, hy, fc * (200 + Math.random() * 200), -120 - Math.random() * 160, 0.5, 3 + Math.random() * 3, L.a, 0.3); break;
      case 'OVERCHARGE': if (P) for (let i = 0; i < (heavy ? 5 : 3); i++) P.spawn(PKk.SMOKE, f.x + (Math.random() - 0.5) * 20, f.y - 70, (Math.random() - 0.5) * 60, -90 - Math.random() * 60, 0.45, 6 + Math.random() * 4, '#f3efe8', 0.25); break;
    }
    void u;
  }

  // ───────────────────────────── 常駐剪影繪製 ─────────────────────────────
  function J(f) { return f.J && f.J.hip ? f.J : null; }
  const moving = f => Math.abs(f.vx || 0) > 160 || !f.onGround;

  function drawBack(ctx, f, dt, S) {
    const j = J(f); if (!j) return;
    const arch = archOf(f), L = LOOK[arch], fc = f.facing || 1, t = S.t;
    if (!L) return;
    ctx.save();
    switch (arch) {
      case 'NITRO': {
        // 背上雙噴嘴：常駐小火，跑動／空中變長
        const bx = (j.neck.x + j.hip.x) / 2 - fc * 10, by = (j.neck.y + j.hip.y) / 2 - 2;
        const len = (moving(f) ? 30 : 12) + Math.sin(t * 40) * 4 + (S.puff > 0 ? 14 : 0);
        for (const off of [-6, 6]) {
          ctx.fillStyle = '#2b2f36'; ctx.strokeStyle = '#0b0916'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.rect(bx - fc * 10 - 4, by + off - 4, 9, 9); ctx.fill(); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          const fx0 = bx - fc * 14, fy0 = by + off;
          ctx.fillStyle = L.a; ctx.globalAlpha = 0.85;
          ctx.beginPath(); ctx.moveTo(fx0, fy0 - 4); ctx.lineTo(fx0 - fc * len, fy0 + len * 0.25); ctx.lineTo(fx0, fy0 + 4); ctx.fill();
          ctx.fillStyle = L.b; ctx.globalAlpha = 0.9;
          ctx.beginPath(); ctx.moveTo(fx0, fy0 - 2); ctx.lineTo(fx0 - fc * len * 0.5, fy0 + len * 0.12); ctx.lineTo(fx0, fy0 + 2); ctx.fill();
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        }
        break;
      }
      case 'STASIS': {
        // 身後旋轉金環＋刻度
        const cx = j.neck.x - fc * 6, cy = j.neck.y + 4, r = 30;
        ctx.strokeStyle = L.a; ctx.lineWidth = 3; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 2;
        for (let i = 0; i < 12; i++) {
          const a = t * 0.9 + i * Math.PI / 6, r0 = i % 3 ? r - 4 : r - 8;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3)); ctx.stroke();
        }
        ctx.strokeStyle = L.b; ctx.lineWidth = 2.5;
        const ha = t * 2.4;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ha) * (r - 9), cy + Math.sin(ha) * (r - 9)); ctx.stroke();
        break;
      }
      case 'WORMHOLE': {
        // 背後小黑洞漩渦
        const cx = j.neck.x - fc * 16, cy = (j.neck.y + j.hip.y) / 2 - 6;
        ctx.globalAlpha = 0.9;
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = i === 1 ? L.b : L.a; ctx.lineWidth = 3 - i * 0.7;
          ctx.beginPath(); ctx.ellipse(cx, cy, 15 - i * 4, 9 - i * 2.4, t * (2 + i) * (i % 2 ? -1 : 1), 0.3, Math.PI * 1.6); ctx.stroke();
        }
        ctx.fillStyle = '#0b0916'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'SUMMONER': {
        // 兩團鬼火繞身
        for (let i = 0; i < 2; i++) {
          const a = t * 2.2 + i * Math.PI;
          const x = j.hip.x + Math.cos(a) * 30, y = j.neck.y + 6 + Math.sin(a) * 12;
          if (Math.sin(a) > 0) continue;   // 後半圈畫在身後
          ghost(ctx, x, y, i ? L.b : L.a, t + i);
        }
        break;
      }
      case 'COLOSSUS': {
        // 肩甲
        ctx.fillStyle = L.a; ctx.strokeStyle = '#0b0916'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(j.sh.x - fc * 4, j.sh.y + 2, 15, 9, -0.3 * fc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  function ghost(ctx, x, y, col, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const r = 9;
    ctx.globalAlpha = 0.7 + Math.sin(t * 6) * 0.15;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI, 0); ctx.lineTo(x + r, y + r * 1.4); ctx.lineTo(x + r * 0.35, y + r * 0.9); ctx.lineTo(x - r * 0.3, y + r * 1.5); ctx.lineTo(x - r, y + r * 0.9); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.95; ctx.fillStyle = '#0b0916';
    ctx.fillRect(x - 4, y - 2, 3, 3); ctx.fillRect(x + 1, y - 2, 3, 3);
    ctx.restore();
  }

  function stepChain(f, S, dt, hand) {
    const N = 9, seg = 7.5;
    if (!S.chain || Math.hypot(S.chain[0].x - hand.x, S.chain[0].y - hand.y) > 200) {
      S.chain = Array.from({ length: N }, (_, i) => ({ x: hand.x, y: hand.y + i * seg, px: hand.x, py: hand.y + i * seg }));
    }
    const c = S.chain, fc = f.facing || 1, k = Math.min(1, dt * 60);
    c[0].x = c[0].px = hand.x; c[0].y = c[0].py = hand.y;
    for (let i = 1; i < N; i++) {
      const q = c[i], vx = (q.x - q.px) * 0.9, vy = (q.y - q.py) * 0.9;
      q.px = q.x; q.py = q.y;
      q.x += vx - fc * 0.25 * k - (f.vx || 0) * 0.004 * k; q.y += vy + 0.55 * k;
    }
    for (let it = 0; it < 4; it++) for (let i = 1; i < N; i++) {
      const a = c[i - 1], b = c[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, kk = (d - seg) / d;
      b.x -= dx * kk; b.y -= dy * kk;
    }
  }

  function drawChainLinks(ctx, pts, col, col2) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b0916'; ctx.lineWidth = 6;
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 3.5;
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.fillStyle = col2;
    for (let i = 1; i < pts.length; i += 2) { ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 2, 0, Math.PI * 2); ctx.fill(); }
  }

  function drawFront(ctx, f, dt, S, vj) {
    const j = vj || J(f); if (!j || !j.hn) return;
    const arch = archOf(f), L = LOOK[arch], fc = f.facing || 1, t = S.t;
    if (!L) return;
    ctx.save();
    switch (arch) {
      case 'ANCHOR': {
        // 近手常駐拖一條甩動鐵鏈＋鏈錘；J3 抽出去
        const hand = j.hn;
        if (S.lash > 0) {
          const u = S.lash / 0.22, ex = hand.x + (S.lashX - hand.x) * Math.min(1, (1 - u) * 3 + 0.2), ey = hand.y + (S.lashY - hand.y) * Math.min(1, (1 - u) * 3 + 0.2);
          const pts = Array.from({ length: 9 }, (_, i) => ({ x: hand.x + (ex - hand.x) * i / 8, y: hand.y + (ey - hand.y) * i / 8 + Math.sin(i / 8 * Math.PI) * 6 * u }));
          drawChainLinks(ctx, pts, L.a, L.b);
          hook(ctx, ex, ey, fc, L);
          S.chain = null;
        } else {
          stepChain(f, S, dt, hand);
          drawChainLinks(ctx, S.chain, L.a, L.b);
          const e = S.chain[S.chain.length - 1];
          hook(ctx, e.x, e.y, fc, L);
        }
        break;
      }
      case 'PRISM': {
        // 身旁三片懸浮菱鏡
        for (let i = 0; i < 3; i++) {
          const a = t * 1.6 + i * Math.PI * 2 / 3;
          const x = j.hip.x + Math.cos(a) * 34, y = j.neck.y + Math.sin(a * 1.3) * 16 - 4;
          const s = 7 + Math.sin(t * 3 + i) * 1.5;
          ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + i);
          ctx.fillStyle = L.a; ctx.globalAlpha = 0.75; ctx.strokeStyle = L.b; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(0, -s * 1.4); ctx.lineTo(s * 0.7, 0); ctx.lineTo(0, s * 1.4); ctx.lineTo(-s * 0.7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'POLARITY': {
        // 遠手紅弧、近手藍弧（劈啪電弧）
        arc(ctx, j.hf || j.hn, L.a, t, 0);
        arc(ctx, j.hn, L.b, t, 1.7);
        break;
      }
      case 'SUMMONER': {
        for (let i = 0; i < 2; i++) {
          const a = t * 2.2 + i * Math.PI;
          if (Math.sin(a) <= 0) continue;
          ghost(ctx, j.hip.x + Math.cos(a) * 30, j.neck.y + 6 + Math.sin(a) * 12, i ? L.b : L.a, t + i);
        }
        break;
      }
      case 'EARTH':
      case 'COLOSSUS': {
        // 岩石拳套（地葬）／重拳甲（泰坦）
        for (const h of [j.hf, j.hn]) {
          if (!h) continue;
          ctx.fillStyle = arch === 'EARTH' ? L.a : '#7c4a1d'; ctx.strokeStyle = '#0b0916'; ctx.lineWidth = 2;
          const s = arch === 'COLOSSUS' ? 8 : 6.5;
          ctx.beginPath(); ctx.moveTo(h.x - s, h.y - s * 0.6); ctx.lineTo(h.x - s * 0.3, h.y - s); ctx.lineTo(h.x + s, h.y - s * 0.4); ctx.lineTo(h.x + s * 0.7, h.y + s * 0.8); ctx.lineTo(h.x - s * 0.8, h.y + s * 0.6); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        break;
      }
      case 'OVERCHARGE': {
        // 雙拳常駐紅熱＋肩頭冒蒸氣
        ctx.globalCompositeOperation = 'lighter';
        for (const h of [j.hf, j.hn]) {
          if (!h) continue;
          ctx.fillStyle = L.a; ctx.globalAlpha = 0.45 + Math.sin(t * 8) * 0.1;
          ctx.beginPath(); ctx.arc(h.x, h.y, 8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 0.28; ctx.fillStyle = '#fff4e6';
        for (let i = 0; i < 3; i++) {
          const k = ((t * 0.9 + i / 3) % 1);
          ctx.beginPath(); ctx.arc(j.sh.x - fc * (14 + k * 10) + Math.sin(t * 3 + i) * 3, j.sh.y - 2 - k * 22, 2.5 + k * 5, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }

  function hook(ctx, x, y, fc, L) {
    ctx.fillStyle = L.a; ctx.strokeStyle = '#0b0916'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + fc * 9, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - fc * 5, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  function arc(ctx, h, col, t, seed) {
    if (!h) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.globalAlpha = 0.9;
    const n = 2;
    for (let k = 0; k < n; k++) {
      ctx.beginPath();
      let x = h.x, y = h.y;
      ctx.moveTo(x, y);
      const a0 = Math.sin(t * 13 + seed * 7 + k * 2.1) * Math.PI;
      for (let i = 1; i <= 4; i++) {
        x = h.x + Math.cos(a0) * i * 4 + Math.sin(t * 50 + i * 3 + seed) * 3;
        y = h.y + Math.sin(a0) * i * 4 + Math.cos(t * 47 + i * 5 + seed) * 3;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.5; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(h.x, h.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ───────────────────────────── 掛點 ─────────────────────────────
  function wrap(obj, name, fn) {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.__identity) return false;
    const w = fn(orig);
    w.__identity = true;
    w.__orig = orig;
    obj[name] = w;
    return true;
  }

  function installPrototypes() {
    const F = typeof Fighter === 'function' ? Fighter : root.Fighter;
    const R = typeof Renderer === 'function' ? Renderer : root.Renderer;
    if (F && F.prototype) {
      wrap(F.prototype, 'update', orig => function (dt) {
        const T = this.resolvedConfig || (typeof getFighterConfig === 'function' ? getFighterConfig(this, this.g) : (this.g && this.g.tune));
        const mv = on('moveFeel') && T && T.movement && T.physics ? movementFor(archOf(this), T.movement, T.physics) : null;
        if (!mv) return orig.call(this, dt);
        const M0 = T.movement, P0 = T.physics;
        T.movement = mv.M; T.physics = mv.P;
        try { return orig.call(this, dt); } finally { T.movement = M0; T.physics = P0; }
      });
      wrap(F.prototype, 'startMove', orig => function (def, ...rest) {
        const d = on('attackFeel') ? variantDef(archOf(this), def) : def;
        return orig.call(this, d, ...rest);
      });
      wrap(F.prototype, 'onMoveActive', orig => function (m) {
        const r = orig.call(this, m);
        if (on('props') && m && m.d) { try { onAttack(this, m); } catch (_) { /* 純演出 */ } }
        return r;
      });
    }
    if (R && R.prototype) {
      wrap(R.prototype, 'drawFighterFull', orig => function (ctx, f, realDt = 1 / 60) {
        if (!on('props') || !f || f.blastedToSky) return orig.call(this, ctx, f, realDt);
        const S = stateOf(f);
        const dt = Math.min(0.05, realDt || 1 / 60);
        S.t += dt; if (S.lash > 0) S.lash = Math.max(0, S.lash - dt); if (S.puff > 0) S.puff = Math.max(0, S.puff - dt);
        const big = archOf(f) === 'COLOSSUS' && !((f.colossusScale || 1) > 1.01);
        if (big) { ctx.save(); ctx.translate(f.x, f.y); ctx.scale(COLOSSUS_BODY_SCALE, COLOSSUS_BODY_SCALE); ctx.translate(-f.x, -f.y); }
        try {
          try { drawBack(ctx, f, dt, S); } catch (_) { /* 純演出 */ }
          const r = orig.call(this, ctx, f, realDt);
          const vp = this.framePoses && this.framePoses[f.idx];
          try { drawFront(ctx, f, dt, S, vp && vp.J && vp.J.hn ? Object.assign({ sh: f.J.sh }, vp.J) : null); } catch (_) { /* 純演出 */ }
          return r;
        } finally { if (big) ctx.restore(); }
      });
    }
    return !!(F && R);
  }
  const installed = installPrototypes();

  const api = {
    version: '1.0.0',
    config, installed,
    MOVE, ATTACK, LOOK,
    movementFor, variantDef, archOf,
    profile: arch => ({ move: MOVE[arch] || null, attack: ATTACK[arch] || null, look: LOOK[arch] || null }),
  };
  root.OverdriveArchetypeIdentity = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
