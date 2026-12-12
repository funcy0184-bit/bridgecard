/**
 * OVERDRIVE IMPACT V4.4 | Canvas 2D | world pixels, dt in seconds.
 * Classic script or side-effect import. For named exports use the .mjs adapter.
 * Pass the same player object across frames. No writes to player or vfxState.
 * renderArchetypeVFX advances the clock exactly once and returns the pose.
 * Optional fifth argument drawBody(ctx,pose) runs between back and front layers.
 * J is world-space. offsets are world deltas from referenceJ (neutral rig).
 * Use J directly OR blend offsets into a visual copy of the existing skeleton.
 * false or 0 marks a missing limb. Unknown or absent limbs are treated as present.
 * skillProgress is normalized per phase. startup → active/overdrive_burst → recovery.
 * Variant strings are case insensitive. See variants below for branch names.
 */
(function (root) {
  'use strict';
  if (root.OverdriveMotionVFX) return;
  const MOTION_VFX_CONFIG = {
    scale: 1,
    ink: '#0b0916',
    white: '#fffdf4',
    shadow: '#211932',
    steam: '#d2e7f4',
    hot: '#ffec70',
    outline: 2.5,
    smearWidth: 11,
    smearLength: 104,
    ringWidth: 2.4,
    chainWidth: 5,
    rayWidth: 4,
    eyeLength: 18,
    auraHeight: 20,
    trailLength: 64,
    orbitRadius: 33,
    orbitLimit: 6,
    trailPoints: 9,
    idleHz: 1.05,
    runSpeed: 330,
    dashSpeed: 455,
    skidSeconds: 0.2,
    heatSeconds: 0.68,
    maximumDt: 0.066,
    rig: { hip: 44, torso: 25, head: 11, upper: 16, fore: 15, thigh: 20, shin: 20, shoulder: 7 },
    beats: { compress: 0.14, extend: 0.36, overshoot: 0.12, rebound: 0.09 },
    // Per style: primary, secondary, shadow, rest lean, dash lean, hip drop,
    // shoulder scale, foot separation, near/far arm angles (down=0), float, strike lean.
    styles: {
      SUMMONER: ['#A855F7', '#f595ff', '#32144e', 19, 66, 1, 0.89, 9, [37, 149, 69, 109], 5, 13],
      OVERCHARGE: ['#FF4D2E', '#ffbc43', '#64182a', 14, 43, 7, 1.28, 19, [32, 160, 62, 124], 0, 23],
      EARTH: ['#F59E0B', '#06B6D4', '#583424', 4, 27, 11, 1.2, 24, [54, 119, -31, 92], 0, 13],
      PRISM: ['#2DD4BF', '#ff456a', '#164660', -6, 38, 0, 0.85, 8, [81, 126, -29, 26], 4, 7],
      ANCHOR: ['#F97316', '#ffcf64', '#56212a', 26, 60, 6, 1.1, 20, [-58, -20, 47, 105], 0, -62],
      NITRO: ['#F59E0B', '#ff5224', '#4b2335', 37, 73, 10, 0.92, 17, [-48, -86, 65, 139], 0, 18],
      WORMHOLE: ['#32b5ff', '#ff8736', '#172870', -3, 32, 1, 1, 16, [45, 137, -66, -119], 3, -12],
      STASIS: ['#ffdb62', '#fff5bc', '#624925', 0, 24, 2, 0.86, 9, [50, 167, -15, 35], 0, -8],
      POLARITY: ['#ff355e', '#42caff', '#43215b', 10, 46, 4, 1.14, 19, [64, 71, -55, -82], 2, -13],
      COLOSSUS: ['#e88939', '#ffc973', '#503039', 16, 36, 12, 1.46, 25, [14, 62, -19, 36], 0, 29],
    },
    variants: {
      SUMMONER: 'claw / summon',
      OVERCHARGE: 'punch / uppercut',
      EARTH: 'launch / stomp',
      PRISM: 'refract / shatter',
      ANCHOR: 'swing / slam',
      NITRO: 'jet / gas',
      WORMHOLE: 'portal / collapse',
      STASIS: 'snap / freeze',
      POLARITY: 'repel / attract',
      COLOSSUS: 'smash / stomp',
    },
  };
  const C = MOTION_VFX_CONFIG,
    memory = new WeakMap(),
    PI = Math.PI,
    TAU = PI * 2,
    rad = PI / 180;
  const sat = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const point = (x, y) => ({ x, y }),
    add = (p, x, y) => point(p.x + x, p.y + y);
  const polar = (p, r, a) => add(p, r * Math.cos(a), r * Math.sin(a));
  const lerpPoint = (a, b, t) => add(a, (b.x - a.x) * t, (b.y - a.y) * t);
  const bone = (p, r, a) => add(p, r * Math.sin(a * rad), r * Math.cos(a * rad));
  const smooth = (t) => t * t * (3 - 2 * t);
  function stateFor(player) {
    let s = memory.get(player);
    if (!s) {
      s = { time: 0, heat: 0, skid: 0, dashTime: 0, release: 0, vx: 0, trail: [], sample: 0 };
      memory.set(player, s);
    }
    return s;
  }
  function advance(player, s, dt, vfxState) {
    if (player.hitstopTimer > 0 || !(dt > 0)) return;
    dt = Math.min(C.maximumDt, dt);
    const vx = num(player.vx),
      speed = Math.abs(vx);
    const rushing = speed >= C.dashSpeed || ['dash', 'dodge'].includes(vfxState.skillPhase);
    if (rushing) {
      s.dashTime += dt;
      s.release = 0;
    } else if (s.dashTime > 0) {
      s.release = 1;
      s.dashTime = 0;
    } else s.release = sat(s.release - dt / 0.18);
    if (Math.abs(s.vx) > C.dashSpeed && (speed < C.runSpeed * 0.45 || vx * s.vx < 0)) s.skid = 1;
    else s.skid = sat(s.skid - dt / C.skidSeconds);
    s.time += dt;
    s.heat = sat(s.heat + (dt * (speed > C.dashSpeed ? 1 : -2)) / C.heatSeconds);
    s.vx = vx;
    s.sample += dt;
    const last = s.trail[0],
      here = point(num(player.x), num(player.y));
    if (last && Math.hypot(last.x - here.x, last.y - here.y) > C.trailLength * 2) s.trail.length = 0;
    if (s.sample >= 0.025) {
      s.sample %= 0.025;
      s.trail.unshift(here);
      s.trail.length = Math.min(s.trail.length, C.trailPoints);
    }
  }
  function beat(phase, t) {
    const b = C.beats;
    if (phase === 'startup') return -0.33 * smooth(t);
    if (phase === 'recovery') return b.rebound * Math.sin(t * TAU) * (1 - t);
    if (!['active', 'overdrive_burst'].includes(phase)) return 0;
    if (t < b.compress) return -0.33 - 0.09 * Math.sin((PI * t) / b.compress);
    if (t < b.extend) {
      const u = (t - b.compress) / (b.extend - b.compress);
      return -0.33 + (1.33 * (1 - 2 ** (-10 * u))) / (1 - 2 ** -10) + b.overshoot * Math.sin(PI * u);
    }
    const u = (t - b.extend) / (1 - b.extend);
    return (1 - u) ** 2 + b.rebound * Math.sin(u * TAU) * (1 - u);
  }
  function describe(p, v, s) {
    const id = Object.hasOwn(C.styles, v.archetype) ? v.archetype : 'OVERCHARGE';
    const phase = String(v.skillPhase || 'idle').toLowerCase(),
      variant = String(v.skillVariant ?? '').toLowerCase();
    const t = sat(v.skillProgress),
      charge = sat(v.chargeRatio),
      accent = sat(v.accentIntensity ?? 1);
    const dash = phase === 'dash' || phase === 'dodge' || Math.abs(num(p.vx)) >= C.dashSpeed;
    const active = phase === 'active' || phase === 'overdrive_burst',
      start = phase === 'startup';
    const direction = p.facing < 0 ? -1 : 1;
    const power = (0.7 + 0.47 * charge) * (phase === 'overdrive_burst' ? 1.32 : 1) * (0.78 + 0.22 * accent);
    const present = (key) => p.limbs?.[key] !== false && p.limbs?.[key] !== 0;
    const valid = {
      n: present('rightArm'),
      f: present('leftArm'),
      kn: present('rightLeg'),
      kf: present('leftLeg'),
    };
    return {
      id,
      phase,
      variant,
      t,
      charge,
      accent,
      dash,
      active,
      start,
      direction,
      power,
      valid,
      style: C.styles[id],
      time: s.time,
      flow: !!v.isOverdriveFlow,
    };
  }
  function makePose(p, d, s) {
    const { id, direction, style, valid, dash, time, phase, charge, variant } = d;
    const [primary, secondary, shade, rest, rush, drop, width, stance, angles, float, drive] = style;
    const B = C.rig,
      cycle = time * TAU * C.idleHz,
      breath = Math.sin(cycle),
      speed = sat(Math.abs(num(p.vx)) / C.runSpeed);
    const sign = Math.sign(num(p.vx)) * direction || 1;
    const stride = Math.sin(time * 15) * speed,
      air = p.grounded === false;
    const action = beat(phase, d.t),
      push = Math.max(0, action),
      coil = Math.max(0, -action);
    const kick = !valid.n && !valid.f,
      step = Math.max(1, Math.min(3, Math.round(num(p.comboStep))));
    const hand = valid.n && (!valid.f || step !== 2) ? 'n' : 'f';
    const leg = valid.kn ? 'n' : 'f',
      oneLeg = valid.kn !== valid.kf;
    const u = sat(s.dashTime / 0.19);
    const pulse =
      u < 0.14
        ? -0.11 * Math.sin((PI * u) / 0.14)
        : 1 - 2 ** (-12 * (u - 0.14)) + 0.15 * Math.sin((PI * (u - 0.14)) / 0.86);
    const drift = dash
      ? s.dashTime
        ? pulse
        : 1
      : smooth(speed) * 0.48 + s.release ** 3 - 0.08 * Math.sin(s.release * TAU);
    const skid = id === 'NITRO' ? s.skid ** 2 : 0;
    const sway = id === 'OVERCHARGE' ? Math.sin(cycle * 0.66) * 6 : breath * 1.7;
    const tilt =
      rest +
      (rush - rest) * drift +
      drive * action +
      sway -
      54 * skid +
      (oneLeg ? 11 : 0) -
      (kick && step === 3 ? 27 * push : 0);
    const lift =
      float * (1.4 + 0.6 * breath) +
      (oneLeg && !air ? (4 + speed * 8) * Math.max(0, Math.sin(time * 14)) : 0);
    const J = {};
    J.hip = point(
      action * 7 + skid * 9,
      -B.hip + drop + breath + coil * 8 - lift + (id === 'EARTH' ? push * 5 : 0),
    );
    J.neck = bone(J.hip, B.torso, 180 - tilt);
    J.head = bone(J.neck, B.head, 180 - tilt * 0.42);
    const yaw = direction * (step === 2 ? -1 : 1) * (action * 59 + stride * 15);
    const shoulderScale =
      width * (1 - 0.32 * Math.abs(Math.sin(yaw * rad))) * (id === 'OVERCHARGE' ? 1 + 0.2 * charge : 1);
    const armScale = { n: 1, f: 1 },
      tips = {};
    for (const side of ['n', 'f']) {
      const near = side === 'n',
        sideSign = near ? 1 : -1,
        front = side === hand,
        swivel = (front ? 1 : -1) * action;
      const sh = add(
        J.neck,
        sideSign * B.shoulder * shoulderScale + swivel * 6,
        3 + sideSign * stride * 2 - swivel * 2,
      );
      if (valid[side]) {
        J[near ? 'shN' : 'shF'] = sh;
        const i = near ? 0 : 2;
        let upper = angles[i] + breath * 4 + sideSign * stride * 22,
          fore = angles[i + 1] + breath * 5;
        if (dash || s.release) {
          upper += ((near ? -72 : angles[i] + 12) - upper) * drift;
          fore += ((near ? -95 : fore + 10) - fore) * drift;
        }
        if (front) {
          const goal =
            id === 'ANCHOR'
              ? 142
              : id === 'PRISM'
                ? 113
                : id === 'STASIS'
                  ? 145
                  : variant.includes('upper')
                    ? 140
                    : 93;
          upper += (goal - upper) * push - coil * 80;
          fore += (goal - fore) * push + coil * 54;
          armScale[side] += id === 'OVERCHARGE' ? 0.34 * charge + 0.77 * push : 0.14 * push;
        } else {
          upper -= push * 58;
          fore -= push * 41;
        }
        J['e' + side] = bone(sh, B.upper, upper);
        J['h' + side] = bone(J['e' + side], B.fore * (1 + 0.28 * (armScale[side] - 1)), fore);
        tips[side] = J['h' + side];
      }
      if (!valid['k' + side]) continue;
      const tuck = air ? 8 + sat(-num(p.vy) / 540) * 9 : 0;
      let foot = point(
        sideSign * (stance + stride * 16 * sign),
        -lift - tuck - Math.max(0, sideSign * stride) * 13,
      );
      if (oneLeg) foot = point(-stride * 5, -lift - tuck);
      let knee = add(lerpPoint(J.hip, foot, 0.5), sideSign * (id === 'EARTH' ? 10 : 4) + 5 + coil * 9, 0);
      if (kick && leg === side) {
        const swing = step === 3 ? Math.sin((d.t - 0.22) * 9) * 64 : 0;
        knee = lerpPoint(knee, bone(J.hip, B.thigh, step === 1 ? 138 : 98 + swing), push);
        foot = lerpPoint(foot, bone(knee, B.shin, step === 1 ? -27 : 94 + swing), push);
      }
      J['k' + side] = knee;
      J['f' + side] = foot;
    }
    const origin = kick ? J[(step === 1 ? 'k' : 'f') + leg] || J.hip : tips[hand];
    const ribbon = [J.neck];
    for (let i = 1; i <= 6; i++)
      ribbon.push(
        add(
          J.neck,
          -i * (4 + drift * 4 + push * 2),
          Math.sin(cycle - i * 0.77) * i * 0.9 + i * (2 - 3 * drift),
        ),
      );
    const world = (q) => point(num(p.x) + direction * q.x * C.scale, num(p.y) + q.y * C.scale);
    const reference = {
      hip: [0, -44],
      neck: [0, -69],
      head: [0, -80],
      shN: [7, -66],
      shF: [-7, -66],
      en: [13, -51],
      ef: [-13, -51],
      hn: [22, -39],
      hf: [-4, -39],
      kn: [9, -22],
      kf: [-9, -22],
      fn: [10, 0],
      ff: [-10, 0],
    };
    const result = {
      J: {},
      referenceJ: {},
      offsets: {},
      spineTilt: tilt * direction,
      shoulderYaw: yaw,
      shoulderScale,
      forearmScale: armScale,
      ribbon: ribbon.map(world),
      tip: world(origin),
      strikeLimb: kick ? (valid['k' + leg] ? (step === 1 ? 'k' : 'f') + leg : 'hip') : 'h' + hand,
    };
    for (const key of Object.keys(J)) {
      const ref = world(point(...reference[key])),
        pos = world(J[key]);
      result.referenceJ[key] = ref;
      result.J[key] = pos;
      result.offsets[key] = point(pos.x - ref.x, pos.y - ref.y);
    }
    return { result, J, ribbon, origin, hand, action };
  }
  function computeArchetypePose(player, vfxState = {}) {
    const s = stateFor(player);
    return makePose(player, describe(player, vfxState, s), s).result;
  }
  // Paths use local, facing-right coordinates. No changes to the camera or canvas size.
  function paint(ctx, p, d, s, pose, front) {
    const { J, origin: o, ribbon, hand } = pose;
    const { id, variant, active, start, t, charge, time, flow, style, dash, valid, power } = d;
    const [a, b, dark] = style,
      { white: w, ink: k, outline } = C;
    const has = (word) => variant.includes(word);
    const zero = point(0, 0);
    const progress = 1 - (1 - t) ** 4;
    const size = power * (0.32 + 0.68 * progress);
    const length = C.smearLength * size,
      thick = C.smearWidth * power;
    const reduced = 1 - smooth(sat((t - 0.64) / 0.36));
    function path(pts, color, width = 0, border = 0) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (!width) ctx.closePath();
      if (border) {
        ctx.strokeStyle = k;
        ctx.lineWidth = width + border;
        ctx.stroke();
      }
      if (width) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    function ring(q, x, y, color, angle = 0, width = C.ringWidth) {
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, Math.abs(x), Math.abs(y), angle, 0, TAU);
      ctx.strokeStyle = k;
      ctx.lineWidth = width + outline;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function shard(q, angle, r, width, col) {
      const h = polar(q, r, angle),
        side = angle + PI / 2;
      path([polar(q, -r * 0.34, angle), polar(q, width, side), h, polar(q, -width, side)], col, 0, outline);
      path([q, polar(q, -width * 0.8, side), h], w);
    }
    function flare(q, r, col) {
      for (let i = 0; i < 4; i++) shard(q, (i * PI) / 2 - 0.25, r * (i % 2 ? 1 : 0.64), r * 0.13, col);
    }
    function blade(q, r, from, to, width, col, ratio = 1) {
      const sample = (j, layer) => {
        const u = j / 16,
          angle = from + (to - from) * u;
        const radius = r + layer * width * Math.sin(PI * u) * (0.5 + u);
        return add(q, Math.cos(angle) * radius, Math.sin(angle) * radius * ratio);
      };
      function surface(inner, outer, color, edge) {
        const pts = [];
        for (let j = 0; j <= 16; j++) pts.push(sample(j, outer));
        for (let j = 16; j >= 0; j--) pts.push(sample(j, inner));
        path(pts, color, 0, edge);
      }
      surface(-1, 0.5, col, outline);
      surface(0, 0.37, w, 0);
    }
    function rock(q, r, angle) {
      const corners = [0, 1.23, 2.74, 3.61, 5.42].map((v, i) =>
        polar(q, r * (i === 0 ? 1.38 : 0.9), angle + v),
      );
      path(corners, dark, 0, outline);
      path([corners[0], corners[1], q, corners[4]], a);
      path([corners[4], q, corners[3]], b);
      path([corners[4], corners[0]], w, 1.3);
    }
    function jet(q, r, angle) {
      for (const [fraction, color] of [
        [1, k],
        [0.86, b],
        [0.62, a],
        [0.41, w],
      ]) {
        const v = r * fraction;
        path(
          [
            [0, -0.16],
            [0.69, -0.22],
            [0.49, -0.06],
            [1, 0],
            [0.48, 0.08],
            [0.73, 0.23],
            [0, 0.14],
          ].map(([x, y]) => polar(polar(q, x * v, angle), y * v, angle + PI / 2)),
          color,
        );
      }
    }
    function chain(from, to) {
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const n = Math.min(16, Math.max(3, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 9)));
      for (let i = 0; i < n; i++) {
        const u = i / n,
          v = lerpPoint(from, to, u),
          r = C.chainWidth * (0.78 + 0.62 * u);
        ring(v, r, i % 2 ? r * 0.55 : r * 0.19, i % 3 ? a : b, angle, 1.6);
      }
      shard(to, angle, 14, 6, a);
    }
    function energyEdge(col) {
      for (const keys of [
        ['hip', 'neck', 'head'],
        ['hip', 'kn', 'fn'],
        ['hip', 'kf', 'ff'],
        ['shN', 'en', 'hn'],
        ['shF', 'ef', 'hf'],
      ]) {
        if (!J[keys[2]]) continue;
        const pts = keys.map((key) => J[key]);
        path(pts, col, keys[0] === 'hip' ? 16 : 12);
        path(pts, k, keys[0] === 'hip' ? 12 : 8);
      }
    }
    if (front) {
      if (flow) {
        const eye = add(J.head, 4, -1),
          trail = C.eyeLength * (0.4 + sat(Math.abs(num(p.vx)) / C.runSpeed));
        for (const side of [-1, 1]) {
          const at = add(eye, side * 3, side * 0.35);
          path(
            [add(at, 2, 0), add(at, -1, -1.6), add(at, -trail, -2 + side * 3), add(at, -1, 1.6)],
            side === 1 ? a : b,
          );
          path([add(at, -2, -0.5), add(at, 2, 0)], w, 1.7);
        }
      }
      if (start) flare(o, (5 + 11 * progress) * power, a);
      if (id === 'STASIS' && J['h' + hand]) {
        const q = J['h' + hand];
        path([q, add(q, 2, -7), add(q, active ? 8 : 4, -9)], b, 2, 1);
      }
      if (id === 'EARTH' && J['h' + hand] && (active || start))
        path([add(o, -1, 5), add(o, 2, -7)], b, 4, outline);
      if (active && t < 0.24) flare(o, 16 * power * (1 - t / 0.24), w);
      return;
    }
    if (flow || (id === 'NITRO' && s.heat > 0.12)) {
      energyEdge(id === 'NITRO' && s.heat > 0.67 ? w : a);
      if (flow)
        for (let i = 0; i < 7; i++) {
          const u = (time * 1.9 + i * 0.37) % 1,
            side = i % 2 ? 1 : -1;
          const q = add(J.hip, side * (14 + 4 * Math.sin(i + time * 5)), 22 - i * 7 - u * 12);
          path(
            [
              q,
              add(q, side * 6, -9),
              add(q, side * 4, -6),
              add(q, side * 6, -C.auraHeight * (1 - u * 0.7)),
              add(q, -side * 2, -8),
            ],
            i % 3 ? a : b,
            0,
            1,
          );
        }
    }
    if (id === 'SUMMONER' || id === 'OVERCHARGE') {
      path(ribbon, dark, 6, outline);
      path(ribbon, a, 2);
      if (id === 'SUMMONER') {
        for (const q of [J.hn, J.hf])
          if (q) for (let j = 0; j < 3; j++) path([q, add(q, 5 + j, -7 + j * 3)], b, 1.4, 1);
        if (dash)
          for (let i = 0; i < 4; i++) {
            const q = add(J.neck, -4, 4 + i * 6);
            path(
              [
                q,
                add(q, -C.trailLength * (0.78 + 0.19 * Math.sin(i + time * 13)), i * 3 - 12),
                add(q, -21, 3),
                add(q, -43, 6),
                add(q, 0, 9),
              ],
              i % 2 ? a : dark,
              0,
              outline,
            );
          }
      }
    }
    if (id === 'OVERCHARGE' && charge > 0) {
      for (const q of [J.en, J.ef])
        if (q) ring(q, 6 + charge * 2, 8 + charge * 3, b, -0.45, 2 + charge * 2);
    }
    if (id === 'OVERCHARGE' && (start || charge > 0.05 || (d.accent > 0.7 && active))) {
      for (let i = 0; i < 6; i++) {
        const u = (time * 3 + i / 6) % 1,
          q = add(J.neck, -6 - u * 21, (i % 3) * 9 - 22 * u);
        shard(q, -2.2, (1 - u) * (9 + charge * 15), 3 * (1 - u), C.steam);
      }
    }
    if (id === 'EARTH') {
      const count = Math.min(C.orbitLimit, Math.max(0, Math.floor(num(d.orbitCount))));
      for (let i = 0; i < count; i++) {
        const z = time * 1.9 + (TAU * i) / count;
        const q = add(J.hip, Math.cos(z) * C.orbitRadius, -9 + Math.sin(z) * 22);
        rock(q, 6 + charge * 2, start ? z * (1 - progress) : z);
      }
    }
    if (id === 'PRISM' && (dash || active || (has('refract') && start))) {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 7 - 6, side * 2);
        energyEdge(side > 0 ? a : b);
        ctx.restore();
      }
    }
    if (id === 'ANCHOR' && !active && (valid.n || valid.f)) {
      const end = add(o, -34, Math.min(34, -o.y - 6));
      chain(o, end);
      if (start) flare(end, 13 * power, a);
    }
    if (id === 'NITRO') {
      const thrust = (dash ? 41 : 15) * (1 + 0.16 * Math.sin(time * 34) + s.heat * 0.6);
      jet(add(J.neck, -6, 10), thrust, PI - 0.24);
      for (const foot of [J.ff, J.fn]) if (foot) jet(foot, thrust * 0.7, PI + 0.12);
      if (dash || s.heat > 0 || has('gas'))
        s.trail.forEach((q, i) => {
          const x = ((q.x - num(p.x)) * d.direction) / C.scale,
            y = (q.y - num(p.y)) / C.scale - 11;
          const r = (1 - i / (C.trailPoints + 1)) * 14;
          const cloud = Array.from({ length: 12 }, (_, j) =>
            polar(point(x, y), r * (j % 2 ? 0.74 : 1.15), (j * PI) / 6),
          );
          path(cloud, dark, 0, outline);
          path(cloud.slice(6), i % 2 ? a : b);
        });
    }
    if (id === 'WORMHOLE')
      for (const [q, col] of [
        [J.hn, a],
        [J.hf, b],
      ])
        if (q) ring(q, 5, 12, col, time * 2);
    if (id === 'STASIS') {
      const center = add(J.neck, -18, 0),
        r = active ? 42 * size : 19;
      ring(center, r, r, a);
      for (let i = 0; i < 12; i++) {
        const z = (i * PI) / 6 + (active ? 0 : time * 0.42);
        path([polar(center, r, z), polar(center, r * 0.8, z)], b, 2);
      }
      path([polar(center, r * 0.6, -1.4), center, polar(center, r * 0.81, active ? 1 : time * 3)], w, 1.5);
    }
    if (id === 'POLARITY')
      for (const [q, col] of [
        [J.hn, a],
        [J.hf, b],
      ])
        if (q) shard(q, time * 4, 9, 4, col);
    if (id === 'COLOSSUS') for (const q of [J.shN, J.shF]) if (q) rock(add(q, -4, -1), 11, -1);
    if (start) {
      const r = (37 - 26 * progress) * power;
      if (id === 'NITRO' || id === 'OVERCHARGE') ring(o, r * 0.46, r, w);
      for (let i = 0; i < 5; i++) {
        const z = (i * TAU) / 5 + time * 1.7;
        shard(polar(o, r, z), z + PI, 7 + charge * 5, 2, i % 2 ? a : b);
      }
    }
    if (!active || t >= 1) return;
    ctx.globalAlpha *= reduced;
    const end = add(o, length, 0);
    switch (id) {
      case 'SUMMONER':
        for (let i = -1; i <= 1; i++) {
          const q = add(o, i * 11, -9 + i * 9);
          blade(q, length * 0.61, -1.88, 1.22, thick * 1.42, dark);
          blade(q, length * 0.61 + 5, -1.76, 1.16, thick * 0.54, i ? a : b);
        }
        if (has('summon'))
          for (let i = 0; i < 5; i++) jet(add(end, i * 7 - 20, -2), 42 * size, -PI / 2 + i * 0.12);
        break;
      case 'OVERCHARGE':
        ctx.save();
        ctx.translate(o.x, o.y);
        if (has('upper')) ctx.rotate(-0.85);
        for (const side of [-1, 1])
          path(
            [
              zero,
              point(length, side * 34 * size),
              point(length * 0.64, side * 10),
              point(length * 0.86, side * 11),
            ],
            a,
            0,
            outline,
          );
        for (let i = 1; i <= 3; i++)
          ring(point(length * i * 0.29, 0), i * 4 * size, i * 14 * size, i === 3 ? w : b, 0, 4);
        shard(zero, 0, length * 0.71, thick * 0.54, w);
        ctx.restore();
        break;
      case 'EARTH':
      case 'COLOSSUS': {
        const down = has('stomp') || id === 'COLOSSUS';
        if (id === 'COLOSSUS') {
          const center = has('stomp') ? J.hip : o;
          for (let j = 0; j < 3; j++)
            blade(center, length * (0.41 + j * 0.19), -0.95, 2.23, thick * 0.62, j === 1 ? w : b, 0.62);
        }
        if (down) ring(zero, length, length * 0.19, b, 0, 4);
        for (let i = 0; i < 9; i++) {
          const q = down
            ? point((i - 4) * length * 0.23, -Math.abs(Math.sin(i * 7)) * size * 45)
            : add(o, length * (0.54 + i * 0.06), Math.sin(i * 4) * size * 26);
          if (!down) jet(q, length * 0.62, PI);
          rock(q, (id === 'COLOSSUS' ? 14 : 8) * size, down ? time + i : i * 0.1 - 0.4);
        }
        for (const side of [-1, 1])
          path(
            Array.from({ length: 10 }, (_, j) => point(side * j * length * 0.12, Math.sin(j * 4) * 5 + 2)),
            a,
            2,
            outline,
          );
        break;
      }
      case 'PRISM': {
        const beam = [
          o,
          add(o, length * 0.35, -32 * size),
          add(o, length * 0.7, 16 * size),
          add(o, length * 1.35, -18 * size),
        ];
        for (const [dy, color] of [
          [-4, b],
          [4, a],
          [0, w],
        ])
          path(
            beam.map((q) => add(q, 0, dy)),
            color,
            C.rayWidth,
            outline,
          );
        for (let i = 0; i < (has('shatter') ? 17 : 9); i++) {
          const q = polar(end, (15 + (i % 5) * 9) * size, i * 2.4);
          path([polar(q, 13, i), polar(q, 6, i + 2), polar(q, 5, i - 2)], i % 3 ? a : b, 0, outline);
          path([q, polar(q, 11, i)], w, 1.6);
        }
        break;
      }
      case 'ANCHOR': {
        const angle = has('slam') ? -0.9 + progress * 1.55 : -2.3 + progress * 3;
        const tip = polar(o, length, angle);
        if (has('slam')) {
          tip.y = Math.min(0, tip.y + Math.abs(o.y) * smooth(sat((t - 0.18) / 0.22)));
        }
        blade(o, length * 0.92, angle - 2.3, angle, thick * 1.5, a);
        if (valid.n || valid.f) chain(o, tip);
        flare(tip, 15, b);
        if (has('slam') && tip.y === 0) ring(point(tip.x, 0), length * 0.66, length * 0.15, w);
        break;
      }
      case 'NITRO':
        if (has('gas') || has('blast') || has('deton') || d.phase === 'overdrive_burst') {
          for (let i = 0; i < 4; i++) {
            const u = sat((t - i * 0.105) / 0.57);
            if (!u || u >= 1) continue;
            const base = point((30 + i * 34) * power, 0),
              h = 126 * Math.sin(PI * u) * power;
            for (const side of [-1, 1]) jet(add(base, side * 7, 0), h * (side > 0 ? 1 : 0.79), -PI / 2);
            ring(base, 24 * size, 6 * size, u < 0.26 ? w : a);
            if (u < 0.22) flare(add(base, 0, -h * 0.4), 30, w);
          }
        } else {
          jet(o, length * 1.26, 0);
          ring(end, 9, 32 * size, w);
        }
        break;
      case 'WORMHOLE':
      case 'POLARITY': {
        const inward = has('collapse') || has('attract');
        for (const side of [-1, 1]) {
          const q = add(o, length * 0.42 + side * 48 * (inward ? 1 - progress : progress), side * 13);
          for (let j = 0; j < 3; j++)
            blade(
              q,
              (21 + j * 9) * size,
              side * time * 5 + j,
              side * time * 5 + j + 4.1,
              thick * 0.44,
              side > 0 ? a : b,
              id === 'WORMHOLE' ? 0.55 : 1,
            );
        }
        if (id === 'POLARITY')
          path(
            Array.from({ length: 13 }, (_, j) => add(o, (length * j) / 12, Math.sin(j * 8) * 12)),
            w,
            2,
            outline,
          );
        break;
      }
      case 'STASIS':
        for (let i = 0; i < 12; i++) {
          const z = (i * TAU) / 12;
          shard(polar(o, length * 0.56, z), z, has('freeze') ? 23 : 13, 3, i % 2 ? a : w);
        }
        break;
    }
  }
  function renderArchetypeVFX(ctx, player, vfxState = {}, dt = 0, drawBody) {
    const s = stateFor(player);
    advance(player, s, dt, vfxState);
    const d = describe(player, vfxState, s),
      pose = makePose(player, d, s);
    function layer(front) {
      ctx.save();
      try {
        ctx.translate(num(player.x), num(player.y));
        ctx.scale(C.scale * d.direction, C.scale);
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 3;
        ctx.lineCap = 'butt';
        paint(ctx, player, d, s, pose, front);
      } finally {
        ctx.restore();
      }
    }
    layer(false);
    if (drawBody) {
      ctx.save();
      try {
        drawBody(ctx, pose.result);
      } finally {
        ctx.restore();
      }
    }
    layer(true);
    return pose.result;
  }
  function reset(player) {
    memory.delete(player);
  }
  root.OverdriveMotionVFX = { MOTION_VFX_CONFIG, computeArchetypePose, renderArchetypeVFX, reset };
})(typeof window === 'undefined' ? globalThis : window);
// 1. 在主迴圈之前載入 <script src="archetypeMotionVFX.js"></script>，或 import VFX from './archetypeMotionVFX.mjs'
// 2. const VFX = window.OverdriveMotionVFX;  // 全域版使用，ESM 略過此行
// 3. const drawBody = (ctx, pose) => drawVisualRig(ctx, pose.J, pose.forearmScale);  // 換成你的骨架繪製器
// 4. const pose = VFX.renderArchetypeVFX(ctx, player, vfxState, dt, drawBody);  // 世界座標，每幀一次，dt 秒
// 5. VFX.reset(player);  // 只在重生或換角時清除殘影與時鐘
