/**
 * OVERDRIVE IMPACT V5.0 | Canvas 2D | world pixels, dt in seconds.
 * Classic script or side-effect import. For named exports use the .mjs adapter.
 * Pass the same player object across frames. No writes to player or vfxState.
 * renderLayerBack advances the clock exactly once per frame, renderLayerFront never does.
 * renderArchetypeVFX = back layer + drawBody + front layer in one call. Returns the pose.
 * Optional fifth argument drawBody(ctx,pose) runs between back and front layers.
 * J is world-space. offsets are world deltas from referenceJ (neutral rig).
 * Use J directly OR blend offsets into a visual copy of the existing skeleton.
 * false or 0 marks a missing limb. Unknown or absent limbs are treated as present.
 * skillProgress is normalized per phase. startup → active/overdrive_burst → recovery.
 * Variant strings are case insensitive. See variants below for branch names.
 *
 * player:   x y vx vy facing grounded limbs hitstopTimer comboStep
 * vfxState: archetype skillPhase skillVariant skillProgress chargeRatio
 *           isOverdriveFlow orbitCount accentIntensity synergyTag
 * Optional, world pixels: player.vfxAnchors { target, portals[], corridor, beams[], ring, wall, decoys[] }.
 * With it, effects sit on the real gate, mirror or enemy. Without it they use a fixed spot in front of the player.
 */
(function (root) {
  'use strict';
  if (root.OverdriveMotionVFX) return;
  const MOTION_VFX_CONFIG = {
    version: '5.2.0',
    scale: 1,
    ink: '#120a30',
    white: '#ffffff',
    shadow: '#2a1b66',
    steam: '#cfefff',
    hot: '#fff04d',
    // Pixel finish: effects are drawn small, hardened, lit from above, then enlarged with square pixels.
    // The fighter's body is never pixelated. enabled: false goes back to clean vector edges.
    pixel: {
      enabled: true,
      size: 2.6, // one pixel, in world pixels
      minCell: 2, // never finer than this many screen pixels
      cutoff: 0.36, // fainter than this disappears
      solid: 0.62, // stronger than this is fully opaque; in between stays see-through
      saturation: 1.18,
      highlight: 0.62, // white mixed into the lit top edge
      shade: 0.2, // darkening of the bottom edge
      glow: 0.34, // neon bloom behind the pixels, 0 = off
      glowCells: 5, // bloom softness
    },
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
      SUMMONER: ['#A855F7', '#ff7af6', '#3b0f8c', 19, 66, 1, 0.89, 9, [37, 149, 69, 109], 5, 13],
      OVERCHARGE: ['#FF4D2E', '#ffd23f', '#8a0f3c', 14, 43, 7, 1.28, 19, [32, 160, 62, 124], 0, 23],
      EARTH: ['#F59E0B', '#06B6D4', '#6e2a1c', 4, 27, 11, 1.2, 24, [54, 119, -31, 92], 0, 13],
      PRISM: ['#2DD4BF', '#ff3d8b', '#0b4a8f', -6, 38, 0, 0.85, 8, [81, 126, -29, 26], 4, 7],
      ANCHOR: ['#F97316', '#ffe04d', '#7a1436', 26, 60, 6, 1.1, 20, [-58, -20, 47, 105], 0, -62],
      NITRO: ['#F59E0B', '#ff3b30', '#6d123f', 37, 73, 10, 0.92, 17, [-48, -86, 65, 139], 0, 18],
      WORMHOLE: ['#32b5ff', '#ff8a1f', '#1b2bb8', -3, 32, 1, 1, 16, [45, 137, -66, -119], 3, -12],
      STASIS: ['#ffdb62', '#fff7a8', '#8a4b00', 0, 24, 2, 0.86, 9, [50, 167, -15, 35], 0, -8],
      POLARITY: ['#ff355e', '#38d0ff', '#4a16a0', 10, 46, 4, 1.14, 19, [64, 71, -55, -82], 2, -13],
      COLOSSUS: ['#ff8f2e', '#ffd75e', '#6b2440', 16, 36, 12, 1.46, 25, [14, 62, -19, 36], 0, 29],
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
    // V5.0 moves, reactions and awakening. Sizes in pixels (a fighter is about 88 tall).
    v5: {
      enabled: true,
      celFps: 18, // jagged edges are redrawn this many times a second
      colors: {
        anchor: '#F97316', concrete: '#c9cfe6', concreteDark: '#565c86',
        rift: '#38BDF8', riftOut: '#FB923C', riftLight: '#a5e8ff', riftDeep: '#1b2bd6', glass: '#c9fbff',
        nitro: '#F59E0B', nitroRed: '#ff2b3d', nitroDark: '#5a0a2e', smoke: '#6a56a8', smokeDark: '#33246b',
        earth: '#F59E0B', earthCyan: '#06B6D4', stone: '#b8622f', stoneDark: '#64243a', steel: '#a9bcea',
        prism: '#2DD4BF', prismDeep: '#0a8fa6', prismPink: '#ff5ce6', violet: '#8b5cf6',
        ghost: '#A855F7', ghostLight: '#f0a6ff', ghostDark: '#33107a',
        over: '#FF4D2E', overDark: '#8a0f3c', gold: '#EAB308', goldLight: '#fff0a0',
      },
      anchor: {
        steel: '#d3e2ff', steelDark: '#5f74b0', amber: '#ffe04d', linkGap: 15, linkNear: 5, linkFar: 11, maxLinks: 26,
        smearReach: 170, smearWidth: 13, fallbackReach: 118, hitAt: 0.2, ringBase: 26, ringStep: 24, chainSeconds: 2.6,
        grindBand: 230, grindFallback: 190, grindSparks: 11,
      },
      wormhole: { redirectDrop: 128, redirectReach: 118, tear: 48, fist: 36, fistReach: 74, cross: 168, glass: 16 },
      nitro: {
        cancelJet: 128, flashUntil: 0.22, ringRadius: 90, pullPortion: 0.375, pullLines: 14, // 0.15s of the 0.4s mark
        pillar: 430, pillarWidth: 0.62, drill: 118, drillRadius: 46, drillSpin: 6,
      },
      earth: {
        slab: 40, stepDrop: 88, clampOpen: 84, clampRadius: 44, clampBite: 22, clampWidth: 17,
        buildPortion: 0.26, gauntlet: 40, gauntletReach: 92,
      },
      prism: {
        decoySeconds: 1.4, decoyAlpha: 0.62, shatterSeconds: 0.36, shatterPieces: 16,
        corridorSpread: 46, exitSeconds: 0.2, exitLength: 520, exitWidth: 22,
        crossAt: 0.16, overshoot: 200, screenReach: 3200,
      },
      summoner: { palm: 40, claw: 150 },
      overcharge: { ghostGap: 25 },
      stasis: { clock: 58, crackAt: 0.47, arrows: 8, arrowReach: 128 }, // 0.18s of the 0.38s mark
      synergy: {
        IGNITE_CHAIN: { seconds: 0.42, colors: ['#ffb81f', '#ff3b30'], count: 4, gap: 32, size: 74 },
        CROSS_PORTAL_OR_PRISM: { seconds: 0.4, colors: ['#22e6f0', '#ff8a2b'], shift: 7 },
        OBJECT_HIJACK: { seconds: 0.28, colors: ['#ff355e', '#ffe45c'], size: 44 },
        SUPER_COLLISION: { seconds: 4 / 60, colors: ['#ffffff', '#120a30'], size: 78 },
      },
      flow: { pieces: 12, rise: 1.7, width: 25, height: 26, size: 11, eyeStretch: 1.5 },
      // Extra pose on top of the archetype strike: lean in degrees, hip drop in pixels, forearm scale.
      poses: {
        anchor_wall_slam: { lean: -14, drop: 8 },
        anchor_pingpong_slam: { lean: -20, drop: 10 },
        anchor_wall_grind: { lean: 12, drop: 4 },
        nitro_blast_cancel: { lean: -34 },
        nitro_wall_breach: { lean: -8, drop: 2 },
        earth_stone_step: { lean: 6, drop: -6 },
        earth_rubble_gauntlet: { lean: 20, drop: 6, arm: 0.35 },
        summoner_alley_oop: { lean: 34, arm: 0.2 },
        overcharge_dash_cancel: { lean: 4, drop: 3 },
      },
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
      s = { time: 0, heat: 0, skid: 0, dashTime: 0, release: 0, vx: 0, trail: [], sample: 0,
        real: 0, tag: 'NONE', reaction: null, cast: null, wasActive: false, decoys: [], gates: null,
        before: null, orbit: 0, slamN: 0, slamAt: 0 };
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
    const bend = (d.active && isV5(variant) && C.v5.poses[variant]) || {},
      hold = 1 - smooth(sat((d.t - 0.6) / 0.4));
    const tilt =
      rest +
      num(bend.lean) * hold +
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
      -B.hip + drop + num(bend.drop) * hold + breath + coil * 8 - lift + (id === 'EARTH' ? push * 5 : 0),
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
          armScale[side] += num(bend.arm) * hold;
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
  // Hard-edged drawing primitives shared by every painter.
  function makeBrush(ctx, [a, b, dark]) {
    const { white: w, ink: k, outline } = C;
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
    return { path, ring, shard, flare, blade, rock, jet, chain };
  }
  // Paths use local, facing-right coordinates. No changes to the camera or canvas size.
  function paint(ctx, p, d, s, pose, front) {
    const { J, origin: o, ribbon, hand } = pose;
    const { id, variant, t, charge, time, flow, style, dash, valid, power } = d;
    // Basic attacks keep their pose but never get smears, flares or speed lines.
    const basic = /^(jab|light|basic|normal)/.test(variant),
      active = d.active && !basic,
      start = d.start && !basic;
    const [a, b, dark] = style,
      { white: w, ink: k, outline } = C;
    const has = (word) => variant.includes(word);
    const zero = point(0, 0);
    const progress = 1 - (1 - t) ** 4;
    const size = power * (0.32 + 0.68 * progress);
    const length = C.smearLength * size,
      thick = C.smearWidth * power;
    const reduced = 1 - smooth(sat((t - 0.64) / 0.36));
    const B = makeBrush(ctx, style),
      { path, ring, shard, flare, blade, rock, jet, chain } = B;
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
    const v5 = isV5(variant);
    if (front) {
      if (start) flare(o, (5 + 11 * progress) * power, a);
      if (id === 'STASIS' && J['h' + hand]) {
        const q = J['h' + hand];
        path([q, add(q, 2, -7), add(q, active ? 8 : 4, -9)], b, 2, 1);
      }
      if (id === 'EARTH' && J['h' + hand] && (active || start))
        path([add(o, -1, 5), add(o, 2, -7)], b, 4, outline);
      if (active && !v5 && t < 0.24) flare(o, 16 * power * (1 - t / 0.24), w);
      return;
    }
    if (flow || (id === 'NITRO' && s.heat > 0.12)) {
      energyEdge(id === 'NITRO' && s.heat > 0.67 ? w : a);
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
    if (!active || v5 || t >= 1) return; // V5 moves bring their own strike art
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
  // ------------------------------------------------------------------
  // V5.0 OVERDRIVE IMPACT
  // Every painter works in local, facing-right coordinates (same as paint()).
  // e = the running cast: origin captured once at the start, so the art stays where it was thrown.
  // u = 0..1 progress of the active phase, fade = 1..0 during recovery.
  // ------------------------------------------------------------------
  const V = C.v5;
  const hash = (n) => {
    const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const easeOut = (t) => 1 - (1 - sat(t)) ** 4;
  const window01 = (t, from, to) => sat((t - from) / (to - from));
  // Drawn "on twos": jagged edges change shape 12 to 24 times a second, never every frame.
  const cel = (time) => Math.floor(time * V.celFps);
  const variantKey = (v) => String(v.skillVariant ?? '').toLowerCase();
  const isV5 = (name) => V.enabled !== false && Object.hasOwn(V5_PAINTERS, name);

  function copyPoint(q) {
    return q && Number.isFinite(q.x) && Number.isFinite(q.y) ? { ...q } : null;
  }
  function nearest(list, q, far) {
    return (list || []).reduce((best, item) => {
      if (!best || !q) return best || item;
      const closer = Math.hypot(item.x - q.x, item.y - q.y) < Math.hypot(best.x - q.x, best.y - q.y);
      return closer !== !!far ? item : best;
    }, null);
  }
  function beginCast(player, s, name, orbit) {
    const at = player.vfxAnchors || {},
      here = point(num(player.x), num(player.y));
    const chained = s.slamN > 0 && s.time - s.slamAt < V.anchor.chainSeconds;
    if (name === 'anchor_wall_slam') s.slamN = 1;
    if (name === 'anchor_pingpong_slam') s.slamN = Math.min(3, chained ? s.slamN + 1 : 2);
    s.slamAt = s.time;
    const gates = at.portals?.length >= 2 ? at.portals : s.gates;
    s.cast = {
      name,
      n: s.slamN,
      dir: player.facing < 0 ? -1 : 1,
      from: here,
      born: s.time,
      flashed: false,
      last: 0,
      rocks: Math.max(3, Math.min(C.orbitLimit, orbit || s.orbit || 3)),
      target: copyPoint(at.target),
      gates: (gates || []).map(copyPoint).filter(Boolean),
      beams: (at.beams || []).map((q) => ({ ...q })),
      ring: copyPoint(at.ring),
      wall: copyPoint(at.wall),
      bounces: 0,
      endedAt: null,
    };
    if (name === 'prism_feint_warp') {
      const decoy = nearest(at.decoys, here, true),
        old = decoy || s.before || here;
      s.decoys.push({ x: old.x, y: old.y, dir: s.cast.dir, born: s.time, tracked: !!decoy, broken: null, J: null });
      if (s.decoys.length > 3) s.decoys.shift();
    }
  }
  // Follows the contract only. player.vfxAnchors is optional and only makes positions exact.
  function track(player, s, dt, vfxState) {
    const at = player.vfxAnchors || {},
      name = variantKey(vfxState),
      phase = String(vfxState.skillPhase || 'idle').toLowerCase(),
      t = sat(vfxState.skillProgress),
      active = phase === 'active' || phase === 'overdrive_burst';
    if (dt > 0) s.real += Math.min(C.maximumDt, dt);
    const tag = String(vfxState.synergyTag || 'none').toUpperCase();
    if (tag !== s.tag) {
      s.tag = tag;
      s.reaction = Object.hasOwn(V.synergy, tag) ? { tag, born: s.real, dir: Math.sign(num(player.vx)) || 1 } : null;
    }
    if (active && isV5(name)) {
      const e = s.cast;
      if (!e || e.name !== name || !s.wasActive || t < e.last - 0.04)
        beginCast(player, s, name, num(vfxState.orbitCount));
      s.cast.last = t;
    } else if (s.cast && s.cast.name !== name) s.cast = null;
    s.wasActive = active;
    const e = s.cast;
    if (e) {
      if (!e.target && at.target) e.target = copyPoint(at.target);
      if (at.target && ['anchor_wall_slam', 'anchor_pingpong_slam', 'anchor_wall_grind'].includes(e.name))
        e.live = copyPoint(at.target);
      if (at.corridor) {
        e.corridor = { a: copyPoint(at.corridor.a), b: copyPoint(at.corridor.b) };
        e.bounces = Math.max(e.bounces, num(at.corridor.n));
      } else if (e.corridor && e.endedAt === null) {
        e.endedAt = s.time;
        if (e.bounces >= 2) e.bounces = 3;
      }
    }
    if (at.portals?.length >= 2) s.gates = at.portals.map(copyPoint);
    if (num(vfxState.orbitCount) > 0) s.orbit = num(vfxState.orbitCount);
    for (const q of s.decoys) {
      if (q.broken !== null) continue;
      const gone = q.tracked
        ? !(at.decoys || []).some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 4)
        : s.time - q.born > V.prism.decoySeconds;
      if (gone) q.broken = s.time;
    }
    s.decoys = s.decoys.filter((q) => q.broken === null || s.time - q.broken < V.prism.shatterSeconds);
    s.before = point(num(player.x), num(player.y));
  }

  function toolkit(ctx, p, d, s, pose, B) {
    const toLocal = (q) => point(((q.x - num(p.x)) * d.direction) / C.scale, (q.y - num(p.y)) / C.scale);
    const { path, ring, shard, blade } = B,
      { white: w, ink: k, outline } = C;
    const K = { ...B, ctx, p, d, s, J: pose.J, o: pose.origin, toLocal, w, k, outline, frame: cel(s.time) };
    // A closed outline whose far edge is cut into saw teeth. Used by flames, cracks and smoke.
    K.saw = (q, inner, outer, count, seed, color, border = outline, ratio = 1) =>
      path(
        Array.from({ length: count * 2 }, (_, i) => {
          const r = i % 2 ? inner : outer * (0.78 + 0.34 * hash(seed + i));
          const angle = (i * PI) / count + seed;
          return add(q, Math.cos(angle) * r, Math.sin(angle) * r * ratio);
        }),
        color,
        0,
        border,
      );
    K.triangles = (q, count, radius, size, colors, seed = 0, from = 0, to = TAU) => {
      for (let i = 0; i < count; i++) {
        const angle = from + ((to - from) * (i + hash(seed + i) * 0.8)) / count,
          at = polar(q, radius * (0.45 + 0.65 * hash(seed + i * 3)), angle),
          r = size * (0.5 + 0.7 * hash(seed + i * 5)),
          spin = angle + hash(i + seed) * 4;
        path([polar(at, r * 1.5, spin), polar(at, r * 0.6, spin + 2.2), polar(at, r * 0.7, spin - 1.9)], colors[i % colors.length], 0, 1.8);
        path([at, polar(at, r * 1.3, spin)], w, 1.3);
      }
    };
    K.wedge = (from, to, width, color, border = outline) => {
      const z = Math.atan2(to.y - from.y, to.x - from.x) + PI / 2;
      path([polar(from, width, z), to, polar(from, -width, z)], color, 0, border);
    };
    // Body-shaped smear. Missing limbs have no joints in J, so they can never come back here.
    K.ghost = (J, dx, dy, color, thin = 0) => {
      for (const keys of [
        ['hip', 'neck', 'head'],
        ['hip', 'kn', 'fn'],
        ['hip', 'kf', 'ff'],
        ['shN', 'en', 'hn'],
        ['shF', 'ef', 'hf'],
      ]) {
        if (!keys.every((key) => J[key])) continue;
        path(keys.map((key) => add(J[key], dx, dy)), color, (keys[2] === 'head' ? 15 : 9) - thin);
      }
    };
    K.steel = (from, to, hot) => {
      const length = Math.hypot(to.x - from.x, to.y - from.y),
        angle = Math.atan2(to.y - from.y, to.x - from.x);
      const n = Math.min(V.anchor.maxLinks, Math.max(4, Math.round(length / V.anchor.linkGap)));
      path([from, to], K.k, 4);
      path([from, to], hot, 1.6);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n,
          r = V.anchor.linkNear + (V.anchor.linkFar - V.anchor.linkNear) * u * u,
          q = lerpPoint(from, to, u);
        const side = angle + PI / 2,
          flat = i % 2 ? 0.24 : 0.62;
        const corner = (x, y) => polar(polar(q, x * r, angle), y * r * flat, side);
        path([corner(-1.2, 0.5), corner(-0.7, 1), corner(0.7, 1), corner(1.2, 0.5), corner(1.2, -0.5), corner(0.7, -1), corner(-0.7, -1), corner(-1.2, -0.5)], i % 2 ? V.anchor.steelDark : V.anchor.steel, 0, outline + 0.6);
        if (!(i % 2)) {
          path([corner(-0.6, 0.35), corner(0.6, 0.35), corner(0.6, -0.35), corner(-0.6, -0.35)], K.k);
          path([corner(-0.7, -0.8), corner(0.7, -0.8)], w, 1.5);
        }
      }
    };
    // Block-shaped fist seen almost from the front, pointing along +x.
    K.fist = (q, r, dir, main, light, shade) => {
      const at = (x, y) => add(q, x * r * dir, y * r);
      path([at(-0.95, -0.5), at(-0.35, -0.85), at(0.55, -0.8), at(0.95, -0.4), at(0.95, 0.5), at(0.5, 0.82), at(-0.45, 0.8), at(-0.95, 0.45)], main, 0, outline * 2);
      path([at(-0.95, 0.45), at(-0.3, 0.3), at(0.95, 0.5), at(0.5, 0.82), at(-0.45, 0.8)], shade);
      for (let i = 0; i < 4; i++) {
        const y = -0.72 + i * 0.36;
        path([at(0.3, y), at(0.98 - Math.abs(i - 1.3) * 0.07, y + 0.03), at(1.02 - Math.abs(i - 1.3) * 0.07, y + 0.29), at(0.3, y + 0.31)], i % 2 ? main : light, 0, outline);
      }
      path([at(-0.3, 0.34), at(0.5, 0.26), at(0.7, 0.54), at(-0.1, 0.66)], light, 0, outline);
      path([at(-0.5, -0.66), at(0.3, -0.66)], w, Math.max(1.5, r * 0.09));
    };
    K.boot = (q, r, dir, main, light, shade) => {
      const at = (x, y) => add(q, x * r * dir, y * r);
      path([at(-1, -0.42), at(0.1, -0.5), at(0.35, -1), at(0.85, -0.95), at(1, 0.6), at(0.55, 0.72), at(0.3, 0.42), at(-1, 0.4)], main, 0, outline * 2);
      path([at(0.68, -0.95), at(0.85, -0.95), at(1, 0.6), at(0.78, 0.64)], light, 0, outline);
      path([at(-1, 0.4), at(-0.9, 0.12), at(0.34, 0.14), at(0.3, 0.42)], shade);
      path([at(-0.7, -0.26), at(0.1, -0.32)], w, Math.max(1.5, r * 0.09));
    };
    return K;
  }

  function slamBack(K, e, u, fade) {
    const { J, o, d } = K,
      n = e.n || 1,
      color = V.colors.anchor;
    const target = e.live || e.target;
    const tip = target
      ? K.toLocal(target)
      : polar(J.neck, V.anchor.fallbackReach, -2.6 + 2.5 * easeOut(u / 0.35));
    const angle = Math.atan2(tip.y - J.neck.y, tip.x - J.neck.x),
      reach = Math.max(54, Math.min(V.anchor.smearReach, Math.hypot(tip.x - J.neck.x, tip.y - J.neck.y)));
    const sweep = (1.1 + 0.35 * n) * fade * (1 - window01(u, 0.55, 1) * 0.8),
      turn = tip.x < J.neck.x ? 1 : -1;
    if (sweep > 0.08)
      for (let i = 0; i < 1 + Math.min(2, n); i++)
        K.blade(J.neck, reach * (1 - i * 0.17), angle + turn * sweep, angle, (V.anchor.smearWidth + n * 3) * (1 - i * 0.28), i ? V.anchor.amber : color);
    if (d.valid.n || d.valid.f) K.steel(o, tip, color);
    else K.steel(J.neck, tip, color);
    for (const foot of [J.fn, J.ff])
      if (foot && d.p_grounded)
        for (let i = 0; i < 3; i++) K.wedge(add(foot, -4 - i * 5, 2), add(foot, -16 - i * 9, -5 - i * 5 * fade), 3 * fade, i ? V.colors.concrete : color, 1.4);
    e.tip = tip;
  }
  function slamFront(K, e, u, fade) {
    const n = e.n || 1,
      hit = window01(u, V.anchor.hitAt, 1);
    if (!e.tip || hit <= 0) return;
    const grow = easeOut(hit),
      q = e.tip,
      thin = (1 - hit * 0.75) * fade;
    for (let i = 0; i < n; i++) {
      const r = (V.anchor.ringBase + n * V.anchor.ringStep) * grow * (1 - i * 0.24);
      K.ring(q, r * 0.42, r, i % 2 ? K.w : V.colors.anchor, 0, (3 + n * 1.6) * thin);
    }
    if (hit < 0.6) for (let i = 0; i < 4 + n * 3; i++) {
      const z = (i * TAU) / (4 + n * 3) + 0.2;
      K.shard(polar(q, 14 + grow * 26 * n, z), z, (12 + n * 8) * (1 - hit), 3 + n, i % 2 ? K.w : V.colors.anchor);
    }
  }

  function flowCorner(q, dir, fromY, r, width, K, color) {
    // One hard 90 degree turn: drop straight down, leave sideways.
    const wide = width / 2;
    K.path([add(q, -wide * dir, fromY), add(q, wide * dir, fromY), add(q, wide * dir, -wide), add(q, r * dir, -wide), add(q, (r + width * 1.4) * dir, 0), add(q, r * dir, wide), add(q, -wide * dir, wide)], color, 0, K.outline * 1.6);
  }

  const V5_PAINTERS = {
    anchor_wall_slam: { back: slamBack, front: slamFront },
    anchor_pingpong_slam: { back: slamBack, front: slamFront },
    anchor_wall_grind: {
      back(K, e) {
        const tip = e.live || e.target;
        if (tip) K.steel(K.o, K.toLocal(tip), V.colors.anchor);
      },
      front(K, e, u, fade) {
        const start = K.toLocal(e.target || add(e.from, e.dir * 46, -44)),
          now = e.live ? K.toLocal(e.live) : add(start, 0, e.wall ? V.anchor.grindFallback * u : 0);
        const side = e.wall ? num(e.wall.side) * K.d.direction || 1 : e.dir * K.d.direction,
          x = e.wall ? K.toLocal(e.wall).x : now.x + side * 14;
        const top = e.wall || e.live ? Math.max(start.y, now.y - V.anchor.grindBand * fade) : now.y - V.anchor.grindFallback * easeOut(u) * fade,
          h = Math.max(8, now.y - top);
        const zig = (width, seed) => {
          const pts = [point(x, top)];
          for (let i = 1; i < 12; i++) pts.push(point(x - side * width * (0.4 + (0.6 * i) / 12) * (i % 2 ? 1 : 0.3) * (0.7 + 0.5 * hash(seed + i + K.frame)), top + (h * i) / 12));
          return [...pts, point(x, now.y)];
        };
        K.path(zig(38 * fade, 3), V.colors.anchor, 0, K.outline);
        K.path(zig(23 * fade, 9), C.hot);
        K.path([point(x - side * 2, top), point(x - side * 2, now.y)], K.w, 4 * fade);
        for (let i = 0; i < V.anchor.grindSparks; i++) {
          const v = hash(i * 7 + K.frame),
            q = point(x, now.y - v * h * 0.55),
            z = -PI / 2 - side * (0.25 + 0.85 * hash(i * 13 + K.frame)),
            length = (26 + 58 * hash(i * 3 + K.frame)) * fade;
          K.wedge(q, polar(q, length, z), 2.6, i % 3 ? C.hot : K.w, 1.6);
        }
        for (let i = 0; i < 7; i++) {
          const q = point(x - side * (8 + 34 * hash(i + K.frame * 0.5)), top + h * hash(i * 5));
          K.path([q, add(q, side * 5, -13 - 9 * hash(i))], i % 2 ? V.colors.concrete : V.colors.concreteDark, 5 * fade, 2);
        }
      },
    },

    wormhole_90deg_redirect: {
      back(K, e, u, fade) {
        fade *= 1 - 0.75 * smooth(window01(u, 0.45, 1));
        const gate = nearest(e.gates, e.target || e.from);
        const q = gate ? K.toLocal(gate) : point(64, -46),
          dir = gate?.dir ? gate.dir * K.d.direction : e.dir * K.d.direction;
        const grow = easeOut(u / 0.4);
        const [blue, orange] = [V.colors.rift, V.colors.riftOut];
        K.ring(add(q, 0, -V.wormhole.redirectDrop), 40 * grow, 11 * grow, blue, 0, 5 * fade);
        K.ring(q, 13 * grow, 44 * grow, orange, 0, 6 * fade);
        const drop = -V.wormhole.redirectDrop;
        flowCorner(q, dir, drop, V.wormhole.redirectReach * grow, 24 * fade, K, K.k);
        flowCorner(q, dir, drop, V.wormhole.redirectReach * grow, 17 * fade, K, blue);
        flowCorner(q, dir, drop * 0.7, V.wormhole.redirectReach * grow * 1.06, 6 * fade, K, K.w);
      },
      front(K, e, u, fade) {
        fade *= 1 - 0.75 * smooth(window01(u, 0.45, 1));
        const gate = nearest(e.gates, e.target || e.from);
        const q = gate ? K.toLocal(gate) : point(64, -46),
          dir = gate?.dir ? gate.dir * K.d.direction : e.dir * K.d.direction;
        const grow = easeOut(u / 0.55);
        // Nested square ripples: space folds at a right angle, it does not bend.
        for (let i = 0; i < 3; i++) {
          const r = 18 + i * 16 + grow * 34;
          K.path([add(q, -r * 0.55 * dir, -r * 1.25), add(q, -r * 0.55 * dir, r * 0.55), add(q, r * 1.25 * dir, r * 0.55)], i % 2 ? V.colors.riftOut : V.colors.rift, (5 - i) * fade, K.outline);
        }
        // Sonic boom cone: point first, mouth trailing behind.
        const nose = add(q, (70 + V.wormhole.redirectReach * grow) * dir, 0);
        for (const side of [-1, 1]) K.wedge(nose, add(nose, -78 * dir, side * 52 * fade), 5 * fade, side > 0 ? V.colors.riftOut : V.colors.rift);
        for (let i = 1; i < 4; i++) K.ring(add(nose, -i * 24 * dir, 0), i * 4 * fade, i * 15 * fade, i === 2 ? K.w : V.colors.rift, 0, 3 * fade);
      },
    },
    wormhole_portal_punch: {
      back(K, e, u, fade) {
        fade *= 1 - 0.75 * smooth(window01(u, 0.45, 1));
        const gate = nearest(e.gates, e.from, true);
        const q = gate ? K.toLocal(gate) : point(118, -50);
        const r = V.wormhole.tear * easeOut(u / 0.2) * fade;
        K.saw(q, r * 0.5, r, 9, 1.3, K.k, K.outline * 2, 1.5);
        K.saw(q, r * 0.4, r * 0.82, 9, 1.3, V.colors.rift, 0, 1.5);
        K.saw(q, r * 0.27, r * 0.56, 9, 1.3, V.colors.riftDeep, 0, 1.5);
        for (let i = 0; i < 7; i++) {
          const z = i * 0.94 + 0.3,
            a = polar(q, r * 0.8, z),
            b = polar(a, r * 0.42, z + 0.6);
          K.path([a, b, polar(b, r * 0.4, z - 0.5)], K.w, 2 * fade, 2);
        }
      },
      front(K, e, u, fade) {
        fade *= 1 - 0.75 * smooth(window01(u, 0.45, 1));
        const gate = nearest(e.gates, e.from, true);
        const q = gate ? K.toLocal(gate) : point(118, -50),
          dir = gate?.dir ? gate.dir * K.d.direction : e.dir * K.d.direction;
        const out = u < 0.3 ? easeOut(u / 0.3) * 1.12 : 1.12 - 0.12 * window01(u, 0.3, 0.45);
        const r = V.wormhole.fist * (0.35 + 0.65 * out) * (0.35 + 0.65 * fade),
          tip = add(q, V.wormhole.fistReach * out * fade * dir, 0);
        // Forearm widens toward the viewer.
        K.path([add(q, 0, -r * 0.22), add(tip, -r * 0.7 * dir, -r * 0.55), add(tip, -r * 0.7 * dir, r * 0.52), add(q, 0, r * 0.22)], V.colors.rift, 0, K.outline * 2);
        K.path([add(q, 0, -r * 0.12), add(tip, -r * 0.7 * dir, -r * 0.42), add(tip, -r * 0.7 * dir, -r * 0.18)], K.w);
        const armless = !K.d.valid.n && !K.d.valid.f;
        K[armless ? 'boot' : 'fist'](tip, r, dir, V.colors.rift, V.colors.riftLight, V.colors.riftDeep);
        const wave = easeOut(window01(u, 0.12, 0.7));
        if (wave > 0) for (let i = 0; i < 2; i++) {
          const from = dir > 0 ? -1.15 : PI - 1.15;
          K.blade(add(tip, -r * 0.5 * dir, 0), r * (1.35 + wave * (0.7 + i * 0.5)), from, from + 2.3, 13 * (1 - wave * 0.7) * fade + 1, i ? V.colors.riftOut : V.colors.rift);
        }
      },
    },
    wormhole_guillotine: {
      back(K, e, u, fade) {
        const close = 1 - easeOut(u / 0.3);
        const list = e.gates.length >= 2 ? e.gates.slice(0, 2).map(K.toLocal) : [point(30, -50), point(112, -50)];
        list.forEach((q, i) => K.ring(q, 3 + 26 * close, (46 + 20 * (1 - close)) * fade, i ? V.colors.riftOut : V.colors.rift, 0, 6 * fade));
      },
      front(K, e, u, fade) {
        const gate = nearest(e.gates, e.target || e.from);
        const q = gate ? K.toLocal(gate) : e.target ? K.toLocal(e.target) : point(71, -50);
        const cut = easeOut(window01(u, 0.14, 0.4));
        if (cut <= 0) return;
        const thin = (1 - window01(u, 0.45, 1) * 0.85) * fade;
        for (const [z, r] of [[PI / 2, 1], [0, 0.78]]) {
          const length = V.wormhole.cross * r * cut;
          for (const [width, color, border] of [[15, V.colors.rift, K.outline * 2], [8, V.colors.glass, 0], [3.4, K.w, 0]])
            K.path([polar(q, length, z), polar(q, width * thin, z + PI / 2), polar(q, -length, z), polar(q, -width * thin, z + PI / 2)], color, 0, border);
        }
        K.triangles(q, V.wormhole.glass, 24 + 92 * cut + 30 * u, 13 * fade * (1 - u * 0.5), [V.colors.glass, V.colors.rift, K.w], 5);
      },
    },

    nitro_blast_cancel: {
      back(K, e, u, fade) {
        const origin = add(K.toLocal(e.from), 0, -44);
        const go = Math.sign(num(K.p.vx)) * K.d.direction || -1,
          z = go > 0 ? PI : 0;
        const body = add(K.J.neck, 0, 16);
        const size = (1 - u * 0.45) * fade;
        // Black and white impact shadow, two drawings only.
        if (u < V.nitro.flashUntil) {
          K.ghost(K.J, -go * 26, 0, K.k, -7);
          K.ghost(K.J, -go * 15, 0, K.w, -2);
        }
        for (const [scale, color, border] of [[1, V.colors.nitroRed, K.outline * 2], [0.74, V.colors.nitro, 0], [0.42, K.w, 0]]) {
          const pts = [polar(body, 15 * scale * size, z - PI / 2)];
          // Swept-back teeth: each tip leans away from the body, each notch bites back in.
          const tooth = (i, side) => {
            const along = V.nitro.cancelJet * scale * size,
              out = side * (34 - i * 6) * scale * size * (0.85 + 0.3 * hash(i * 2 + side + K.frame));
            const at = (x, y) => polar(polar(body, along * x, z), y, z + PI / 2);
            return [at(0.34 + i * 0.22, out), at(0.2 + i * 0.22, out * 0.42)];
          };
          for (let i = 0; i < 4; i++) pts.push(...tooth(i, -1));
          pts.push(polar(body, V.nitro.cancelJet * 1.25 * scale * size, z));
          for (let i = 3; i >= 0; i--) pts.push(...tooth(i, 1).reverse());
          pts.push(polar(body, 15 * scale * size, z + PI / 2));
          K.path(pts, color, 0, border);
        }
        K.saw(origin, 22 * (1 - u), 58 * easeOut(u / 0.3) * (1 - u * 0.5) * fade, 9, 2, u < V.nitro.flashUntil ? K.w : V.colors.nitro, K.outline * 1.6);
      },
    },
    nitro_ring_detonate: {
      back(K, e, u, fade) {
        const q = e.ring ? K.toLocal(e.ring) : point(0, -44),
          r = e.ring?.r || V.nitro.ringRadius;
        const pull = V.nitro.pullPortion;
        if (u < pull) {
          const v = u / pull;
          for (let i = 0; i < V.nitro.pullLines; i++) {
            const z = (i * TAU) / V.nitro.pullLines + v * 1.3,
              far = r * (1.45 - v * 0.95),
              near = far * (0.52 - 0.32 * v);
            K.path([polar(q, far, z), polar(q, (far + near) / 2, z + 0.2), polar(q, near, z + 0.42), polar(q, (far + near) / 2, z + 0.3)], i % 3 ? V.colors.nitro : K.w, 0, K.outline);
          }
          K.ring(q, r * (1 - v * 0.85), r * (1 - v * 0.85), V.colors.nitroRed, 0, 4);
          return;
        }
        const v = (u - pull) / (1 - pull),
          h = V.nitro.pillar * easeOut(v / 0.32),
          wide = r * V.nitro.pillarWidth * (1 - v ** 3 * 0.7) * fade;
        const foot = add(q, 0, r * 0.75);
        for (const [scale, color, border] of [[1, V.colors.nitroDark, K.outline * 2.4], [0.84, V.colors.nitroRed, 0], [0.6, V.colors.nitro, 0], [0.38, C.hot, 0], [0.18, K.w, 0]]) {
          const left = [],
            right = [];
          for (let i = 0; i <= 8; i++) {
            const y = i / 8,
              flare = i === 0 ? 1.35 : 1 - y * 0.42;
            const bite = (i % 2 ? 1.2 : 0.8) * (0.86 + 0.28 * hash(i + K.frame * 1.7));
            const bite2 = (i % 2 ? 0.8 : 1.2) * (0.86 + 0.28 * hash(i * 3 + K.frame));
            left.push(add(foot, -wide * scale * flare * bite, -h * y * (0.8 + scale * 0.2)));
            right.unshift(add(foot, wide * scale * flare * bite2, -h * Math.max(0, y - 0.03) * (0.8 + scale * 0.2)));
          }
          const crown = -h * (0.96 + scale * 0.2);
          K.path([...left, add(foot, -wide * scale * 0.2, crown * 0.93), add(foot, wide * scale * 0.12, crown), ...right], color, 0, border);
        }
        const wave = easeOut(v);
        K.ring(foot, r * (0.9 + wave * 0.8), 20 * (0.6 + wave * 0.6), v < 0.3 ? K.w : V.colors.nitroRed, 0, 5 * (1 - v) * fade + 0.5);
      },
    },
    nitro_wall_breach: {
      back(K, e, u, fade) {
        for (let i = 5; i >= 0; i--) {
          const v = (K.s.time * 5 + i / 6) % 1,
            q = add(K.J.hip, -26 - (i + v) * 25, -4 + Math.sin(i * 2.7) * 22);
          const r = (13 + (i + v) * 5.5) * fade;
          K.saw(q, r * 0.76, r * 1.06, 7, i * 1.9, i % 2 ? V.colors.smoke : V.colors.smokeDark, K.outline);
          if (i < 2) K.wedge(add(q, 0, 0), add(q, -r * 1.8, -6 + i * 12), r * 0.4, V.colors.nitroRed);
        }
      },
      front(K, e, u, fade) {
        const base = add(K.J.neck, 34, 8),
          length = V.nitro.drill * (0.5 + 0.5 * easeOut(u / 0.15)) * fade,
          r = V.nitro.drillRadius * fade;
        const at = (x, y) => add(base, x * length, y * r * (1 - x));
        // Open cone: only the bands are filled, so the fighter stays readable behind it.
        for (let i = 0; i < 5; i++) {
          const x = ((K.s.time * V.nitro.drillSpin + i / 5) % 1) * 0.86,
            x2 = Math.min(1, x + 0.09);
          K.path([at(x, 1), at(Math.max(0, x - 0.09), 0.2), at(x, -1), at(x2, -1), at(Math.min(1, x2 + 0.02), 0.2), at(x2, 1)], i % 2 ? V.colors.nitro : V.colors.nitroRed, 0, K.outline);
          K.path([at(x, -0.9), at(Math.max(0, x - 0.07), -0.1)], K.w, 2);
        }
        K.path([at(0.74, 1), at(1.16, 0), at(0.74, -1)], K.w, 0, K.outline * 1.6);
        for (const side of [-1, 1]) K.wedge(at(0.95, side), add(at(0.95, side), -44 * fade, side * 34), 4, C.hot);
      },
    },

    earth_stone_step: {
      back(K, e, u, fade) {
        const q = add(K.toLocal(e.from), 0, 6),
          grow = easeOut(u / 0.14) * fade;
        const r = V.earth.slab * grow,
          z = 1 - window01(u, 0.55, 1) * 0.6;
        // The slab forms from hard wedges, then the shock drops straight down.
        for (let i = 0; i < 3; i++) {
          const v = window01(u, 0.1 + i * 0.14, 0.7 + i * 0.14);
          if (v > 0 && v < 1) K.ring(add(q, 0, 16 + V.earth.stepDrop * easeOut(v)), r * (0.7 + v * 0.7), 9 * (1 - v * 0.4), i === 1 ? V.colors.earthCyan : V.colors.earth, 0, 5 * (1 - v) + 0.6);
        }
        for (const x of [-0.55, 0, 0.55]) K.wedge(add(q, x * r, 16), add(q, x * r, 16 + V.earth.stepDrop * 0.8 * easeOut(u)), 4 * z * fade, V.colors.earth);
        K.path([add(q, -r, -3), add(q, -r * 0.72, -10), add(q, r * 0.66, -11), add(q, r, -4), add(q, r * 0.5, 13 * z), add(q, r * 0.05, 25 * z), add(q, -r * 0.52, 12 * z)], V.colors.stone, 0, K.outline * 1.8);
        K.path([add(q, -r, -3), add(q, -r * 0.72, -10), add(q, r * 0.66, -11), add(q, r, -4), add(q, 0, 0)], V.colors.earth);
        K.path([add(q, -r * 0.2, 0), add(q, r * 0.04, 9), add(q, -r * 0.1, 17)], V.colors.earthCyan, 2);
        K.triangles(q, 7, 20 + 46 * easeOut(u), 7 * fade * (1 - u * 0.6), [V.colors.stone, V.colors.earth], 2, 0.1, PI - 0.1);
      },
    },
    earth_orbit_clamp: {
      back() {},
      front(K, e, u, fade) {
        const q = e.target ? K.toLocal(e.target) : point(80, -46),
          shut = easeOut(u / 0.34);
        const thin = (1 - window01(u, 0.5, 1) * 0.85) * fade;
        for (const side of [-1, 1]) {
          const at = add(q, side * (V.earth.clampOpen * (1 - shut) - V.earth.clampBite * shut), 0);
          const mid = side < 0 ? PI : 0;
          K.blade(at, V.earth.clampRadius + 8, mid - 1.25, mid + 1.25, V.earth.clampWidth * thin, V.colors.earth, 1.15);
          K.blade(at, V.earth.clampRadius - 9, mid - 1, mid + 1, V.earth.clampWidth * 0.45 * thin, V.colors.earthCyan, 1.15);
          const stone = add(at, side * (V.earth.clampRadius - 6), 0);
          if (fade > 0.5) K.rock(stone, 12 * thin + 3, side * 0.7);
          for (let i = -1; i <= 1; i++) K.wedge(add(stone, side * 8, i * 9), add(stone, side * (30 + 52 * (1 - shut)) , i * 15), 3.4 * thin, i ? V.colors.earth : K.w);
        }
        const hit = window01(u, 0.26, 0.62);
        if (hit > 0 && hit < 1) K.flare(q, 44 * (1 - hit), K.w);
      },
    },
    earth_rubble_gauntlet: {
      back(K, e, u) {
        const build = u / V.earth.buildPortion;
        if (build >= 1) return;
        for (let i = 0; i < e.rocks; i++) {
          const z = (i * TAU) / e.rocks + 0.4,
            v = easeOut(sat(build * 1.3 - i * 0.05));
          const from = add(K.J.hip, Math.cos(z) * 62, -8 + Math.sin(z) * 46),
            q = lerpPoint(from, K.o, v);
          K.wedge(q, lerpPoint(from, q, 0.2), 6 * (1 - v) + 1, i % 2 ? V.colors.earth : V.colors.earthCyan);
          K.rock(q, 9, z + v * 3);
        }
      },
      front(K, e, u, fade) {
        const build = sat(u / V.earth.buildPortion),
          punch = easeOut(window01(u, V.earth.buildPortion * 0.7, 0.55)) * (1 - 0.7 * smooth(window01(u, 0.7, 1)));
        const size = V.earth.gauntlet * (0.72 + e.rocks * 0.08) * (0.3 + 0.7 * easeOut(build)) * (0.45 + 0.55 * fade) * (1 - 0.45 * smooth(window01(u, 0.6, 1)));
        const at = (x) => add(K.o, 12 + x * V.earth.gauntletReach * fade * (1 - smooth(window01(u, 0.6, 0.9))), -6 * x);
        // Two perspective echoes behind, small and far to big and close.
        if (punch > 0.05 && u < 0.8) for (const v of [0.12, 0.5]) {
          const q = at(punch * v),
            r = size * (0.42 + v * 0.62);
          K.path([add(q, -r, -r * 0.5), add(q, 0, -r * 0.92), add(q, r * 0.9, -r * 0.4), add(q, r * 0.8, r * 0.6), add(q, -r * 0.4, r * 0.85)], v < 0.3 ? V.colors.stoneDark : V.colors.earth, 0, K.outline);
        }
        const q = at(punch),
          r = size * (0.8 + punch * 0.42),
          corner = (x, y) => add(q, x * r, y * r);
        for (const [x, y, z] of [[-0.8, -0.55, 3.6], [-0.9, 0.05, 3.1], [-0.7, 0.6, 2.6], [0.1, -0.85, 4.9]]) {
          const from = corner(x, y);
          K.path([from, polar(from, r * 0.48, z), polar(polar(from, r * 0.48, z), r * 0.16, z + 0.9)], V.colors.steel, 3.4, 2.4);
        }
        K.fist(q, r, 1, V.colors.stone, V.colors.earth, V.colors.stoneDark);
        // Seams between the magnetised stones.
        K.path([corner(-0.7, -0.4), corner(-0.35, -0.1), corner(-0.55, 0.3), corner(-0.2, 0.7)], V.colors.earthCyan, 3, 2);
        K.path([corner(-0.35, -0.1), corner(0.2, -0.2), corner(0.1, -0.8)], K.k, 2.4);
        if (punch > 0.2 && u < 0.85)
          for (const side of [-1, 1]) K.wedge(corner(0.5, side * 0.95), corner(-1.9, side * 1.3), 7 * (1 - u) * fade + 1, side > 0 ? V.colors.earth : K.w);
      },
    },

    prism_feint_warp: {
      back(K, e, u, fade) {
        const q = add(K.J.hip, 0, -8);
        for (let i = 0; i < 2; i++) {
          const r = (26 + i * 20) * (0.4 + easeOut(u)) * fade;
          K.path([add(q, 0, -r * 1.35), add(q, r * 0.72, 0), add(q, 0, r * 1.35), add(q, -r * 0.72, 0), add(q, 0, -r * 1.35)], i ? V.colors.prismPink : V.colors.prism, 3 * (1 - u * 0.7) * fade + 0.5, K.outline);
        }
      },
    },
    prism_corridor_lock: {
      back() {},
      front(K, e, u, fade) {
        const C2 = e.corridor;
        const a = C2 ? K.toLocal(C2.a) : point(28, -96),
          b = C2 ? K.toLocal(C2.b) : point(210, -40);
        const n = C2 ? e.bounces : Math.min(3, Math.floor(u * 3.4));
        const ended = e.endedAt === null ? 0 : (K.s.time - e.endedAt) / V.prism.exitSeconds;
        if (ended >= 1 || (e.endedAt !== null && n < 3)) return;
        const z = Math.atan2(b.y - a.y, b.x - a.x) + PI / 2,
          flick = K.frame % 2;
        const count = 3 + n * 2,
          pts = Array.from({ length: count + 1 }, (_, i) => polar(i % 2 ? b : a, (i / count - 0.5) * V.prism.corridorSpread * (flick ? 1 : -1), z));
        const last = n >= 3;
        if (!last) {
          K.path(pts, V.colors.violet, (7 + n * 2) * fade, K.outline * 1.4);
          K.path(pts, V.colors.prism, (4 + n) * fade);
          K.path(pts, K.w, 1.6 * fade);
        } else {
          // Third bounce: one white-hot beam that leaves through the mirror (n is odd, so it exits at the far one).
          const from = n % 2 ? a : b,
            to = n % 2 ? b : a,
            angle = Math.atan2(to.y - from.y, to.x - from.x);
          const exit = polar(to, V.prism.exitLength, angle),
            thick = V.prism.exitWidth * (1 - ended) * fade;
          K.path([from, exit], V.colors.violet, thick * 1.5, K.outline * 2);
          K.path([from, exit], V.colors.prism, thick * 1.1);
          K.path([from, exit], K.w, thick * 0.7);
          for (let i = 1; i < 4; i++) K.ring(polar(to, i * 44, angle), 7, 20 + i * 11, i % 2 ? K.w : V.colors.prism, angle, 4 * (1 - ended) * fade + 0.5);
        }
        for (const q of [a, b]) K.shard(q, z, 34 * fade, 7, V.colors.prism);
      },
    },
    prism_shatter_snipe: {
      back() {},
      front(K, e, u, fade) {
        const beams = e.beams.length >= 2 ? e.beams.slice(-2) : null;
        const starts = beams ? beams.map((q) => K.toLocal(q)) : [point(40, -150), point(230, -150)];
        const q = beams ? K.toLocal(beams[0].focus) : e.target ? K.toLocal(e.target) : point(135, -48);
        const shot = easeOut(u / V.prism.crossAt),
          thin = (1 - window01(u, 0.4, 1) * 0.8) * fade;
        starts.forEach((from, i) => {
          const angle = Math.atan2(q.y - from.y, q.x - from.x);
          const to = shot < 1 ? lerpPoint(from, q, shot) : polar(q, V.prism.overshoot, angle);
          K.path([from, to], i ? V.colors.prismPink : V.colors.prism, 5.5 * thin, K.outline * 1.4);
          K.path([from, to], K.w, 2.2 * thin);
          K.flare(from, 16 * thin, i ? V.colors.prismPink : V.colors.prism);
        });
        if (u < V.prism.crossAt) return;
        const diamond = (r, color, width) =>
          K.path([add(q, 0, -r), add(q, r * 0.62, 0), add(q, 0, r), add(q, -r * 0.62, 0), add(q, 0, -r)], color, width, K.outline);
        if (!e.flashed) {
          // Exactly one rendered frame. Long lines instead of a filled screen, so nothing strobes.
          e.flashed = true;
          const far = V.prism.screenReach;
          for (const z of [Math.atan2(1, 0.62), Math.atan2(1, -0.62)])
            for (const [width, color] of [[34, K.k], [16, V.colors.prism], [8, K.w]])
              K.path([polar(q, far, z), polar(q, width, z + PI / 2), polar(q, -far, z), polar(q, -width, z + PI / 2)], color);
          diamond(150, K.w, 9);
        }
        diamond(26 + 60 * easeOut(u), V.colors.prism, 4 * thin);
        for (let i = 0; i < 4; i++) K.shard(q, (i * PI) / 2, (i % 2 ? 62 : 40) * thin, 6 * thin, i % 2 ? V.colors.prismPink : V.colors.prism);
        K.triangles(q, 10, 20 + 62 * easeOut(u), 9 * thin, [V.colors.prism, V.colors.prismPink, K.w], 8);
      },
    },

    summoner_alley_oop: {
      back(K, e, u, fade) {
        const drop = easeOut(u / 0.3),
          q = add(K.J.neck, 14, -58 + 46 * drop),
          r = V.summoner.palm * (0.6 + 0.4 * drop) * (0.4 + 0.6 * fade);
        const at = (x, y) => add(q, x * r, y * r);
        // Ghost palm pressing down from behind the fighter.
        K.path([at(-0.75, -0.9), at(0.8, -0.95), at(0.95, 0.1), at(0.6, 0.5), at(-0.6, 0.55), at(-0.95, 0.1)], V.colors.ghostDark, 0, K.outline * 1.6);
        for (let i = 0; i < 4; i++) {
          const x = -0.72 + i * 0.48;
          K.path([at(x - 0.2, 0.3), at(x + 0.2, 0.3), at(x + 0.24, 1), at(x + 0.02, 1.75), at(x - 0.16, 1)], i % 2 ? V.colors.ghostDark : V.colors.ghost, 0, K.outline);
        }
        for (const side of [-1, 1]) K.path([at(side * 0.55, -0.45), at(side * 0.12, -0.18), at(side * 0.5, -0.08)], V.colors.ghostLight);
      },
      front(K, e, u, fade) {
        const start = e.target ? K.toLocal(e.target) : point(26, 10),
          slash = easeOut(window01(u, 0.08, 0.42)),
          thin = (1 - window01(u, 0.5, 1) * 0.9) * fade;
        if (slash <= 0) return;
        for (let i = 0; i < 4; i++) {
          const x = start.x - 36 + i * 24,
            top = start.y - 74 + Math.abs(i - 1.5) * 14,
            length = V.summoner.claw * slash * (1 - Math.abs(i - 1.5) * 0.14);
          const claw = (width, color, border) => K.path([point(x, top), point(x + width + 9, top + length * 0.45), point(x + 2, top + length), point(x - width + 9, top + length * 0.5)], color, 0, border);
          claw(10 * thin, V.colors.ghostDark, K.outline * 1.6);
          claw(6 * thin, i % 2 ? V.colors.ghostLight : V.colors.ghost, 0);
          claw(2 * thin, K.w, 0);
        }
      },
    },
    overcharge_dash_cancel: {
      back(K, e, u, fade) {
        const go = Math.sign(num(K.p.vx)) * K.d.direction || 1;
        for (let i = 3; i > 0; i--) {
          const gap = -go * i * V.overcharge.ghostGap * (0.5 + 0.5 * easeOut(u / 0.3));
          K.ghost(K.J, gap, 0, K.k, i * 1.5 - 3);
          K.ghost(K.J, gap, 0, i === 1 ? C.steam : i === 2 ? V.colors.over : V.colors.overDark, i * 1.5);
        }
        // Steam stays low: flat, sharp wedges sliding along the floor.
        for (let i = 0; i < 6; i++) {
          const v = (K.s.time * 4 + i / 6) % 1,
            x = -go * (8 + (i + v) * 21),
            h = (15 + 13 * hash(i)) * (1 - v * 0.5) * fade;
          K.path([point(x + go * 24, 1), point(x + go * 4, -h * 0.55), point(x - go * 9, -h), point(x - go * 14, -h * 0.4), point(x - go * 40, -h * 0.55), point(x - go * 28, 1)], i % 2 ? C.steam : K.w, 0, K.outline);
        }
      },
    },
    stasis_cluster_detonate: {
      back() {},
      front(K, e, u, fade) {
        const q = e.target ? K.toLocal(e.target) : point(92, -48),
          crack = window01(u, V.stasis.crackAt, 1),
          r = V.stasis.clock * (0.5 + 0.5 * easeOut(u / 0.2));
        const out = easeOut(crack) * 58,
          thin = (1 - crack * 0.7) * fade;
        for (let i = 0; i < 6; i++) {
          const mid = (i * TAU) / 6 + 0.26,
            half = 0.5,
            c = polar(q, out * (0.7 + 0.5 * hash(i)), mid);
          const spin = crack * (hash(i * 4) - 0.5) * 1.6,
            size = r * thin;
          const outer = [-half, 0, half].map((v) => polar(c, size, mid + v + spin));
          const inner = [half, -half].map((v) => polar(c, size * 0.72, mid + v + spin));
          K.path([...outer, ...inner], i % 2 ? V.colors.gold : V.colors.goldLight, 0, K.outline * 1.4);
          K.path([polar(c, size * 0.98, mid + spin), polar(c, size * 0.76, mid + spin)], K.k, 3);
        }
        if (crack <= 0) {
          K.path([polar(q, r * 0.62, -PI / 2), q, polar(q, r * 0.44, -PI / 2 + u * 9)], K.w, 4, K.outline);
          return;
        }
        const jag = Array.from({ length: 7 }, (_, i) => add(q, (i - 3) * r * 0.32, (i % 2 ? 1 : -1) * 9));
        if (crack < 0.45) K.path(jag, K.w, 4 * (1 - crack), K.outline);
        for (let i = 0; i < V.stasis.arrows; i++) {
          const z = (i * TAU) / V.stasis.arrows,
            head = polar(q, 26 + V.stasis.arrowReach * easeOut(crack), z),
            side = z + PI / 2,
            m = 1 - crack * 0.45;
          const arrow = (grow, color, border) => {
            const g = grow * m * fade,
              neck = polar(head, -15 * m, z),
              tail = polar(head, -(28 + 26 * (1 - crack)), z);
            K.path([polar(head, 4 * g, z), polar(neck, 11 * g, side), polar(neck, 4 * g, side), polar(tail, 3 * g, side), polar(tail, -3 * g, side), polar(neck, -4 * g, side), polar(neck, -11 * g, side)], color, 0, border);
          };
          arrow(1.15, V.colors.gold, K.outline * 1.4);
          arrow(0.5, K.w, 0);
        }
      },
    },
  };

  // Crystal stand-in left by the feint. Uses the joints present when it was made.
  function paintDecoys(K) {
    for (const q of K.s.decoys) {
      if (!q.J) q.J = K.J;
      const base = K.toLocal(q),
        turn = q.dir * K.d.direction,
        at = (key) => add(base, q.J[key].x * turn, q.J[key].y);
      if (q.broken !== null) {
        const v = sat((K.s.time - q.broken) / V.prism.shatterSeconds);
        K.triangles(add(base, 0, -46), V.prism.shatterPieces, 18 + 88 * easeOut(v), 15 * (1 - v), [V.colors.prism, V.colors.prismPink, K.w], 4);
        continue;
      }
      const age = K.s.time - q.born;
      K.ctx.save();
      K.ctx.globalAlpha *= V.prism.decoyAlpha * (0.88 + 0.12 * Math.sin(age * 9));
      const crystal = (from, to, width) => {
        const z = Math.atan2(to.y - from.y, to.x - from.x) + PI / 2,
          mid = lerpPoint(from, to, 0.42);
        K.path([from, polar(mid, width, z), to, polar(mid, -width, z)], V.colors.prism, 0, K.outline);
        K.path([from, polar(mid, width, z), to], V.colors.prismDeep);
        K.path([from, mid, to], K.w, 1.3);
      };
      for (const [a, b, width] of [['hip', 'kf', 7], ['kf', 'ff', 6], ['shF', 'ef', 6], ['ef', 'hf', 5], ['hip', 'neck', 13], ['hip', 'kn', 7], ['kn', 'fn', 6], ['shN', 'en', 6], ['en', 'hn', 5]])
        if (q.J[a] && q.J[b]) crystal(at(a), at(b), width);
      const h = at('head');
      K.path([add(h, 0, -14), add(h, 11, -3), add(h, 6, 10), add(h, -6, 10), add(h, -11, -3)], V.colors.prism, 0, K.outline);
      K.path([add(h, 0, -14), add(h, 11, -3), add(h, 0, 1)], V.colors.prismPink);
      K.ctx.restore();
    }
  }

  function paintReaction(K, front) {
    const e = K.s.reaction;
    if (!e) return;
    const S = V.synergy[e.tag],
      u = (K.s.real - e.born) / S.seconds;
    if (u >= 1 - 1e-6) return;
    const q = add(K.J.hip, 0, -10),
      grow = easeOut(u),
      [a, b] = S.colors;
    if (e.tag === 'IGNITE_CHAIN' && !front) {
      for (const side of [-1, 1])
        for (let i = 0; i < S.count; i++) {
          const v = sat(u * 2.1 - i * 0.24);
          if (v <= 0 || v >= 1) continue;
          const x = side * (20 + i * S.gap),
            h = S.size * Math.sin(PI * v) * (1 - i * 0.1);
          for (const [scale, color, border] of [[1, b, K.outline * 1.6], [0.66, a, 0], [0.32, K.w, 0]])
            K.path([point(x - 17 * scale, 2), point(x - 9 * scale, -h * 0.5 * scale), point(x - 3 * scale + side * 2, -h * 0.36 * scale), point(x + side * 13 * scale, -h * scale), point(x + 11 * scale, -h * 0.3 * scale), point(x + 18 * scale, 2)], color, 0, border);
        }
    }
    if (e.tag === 'CROSS_PORTAL_OR_PRISM' && !front) {
      const speed = Math.hypot(num(K.p.vx), num(K.p.vy)),
        back = speed > 60 ? point((-num(K.p.vx) / speed) * K.d.direction, -num(K.p.vy) / speed) : point(-e.dir * K.d.direction, 0);
      const trail = K.s.trail.length > 3 && speed > 60 ? K.s.trail.map((r) => add(K.toLocal(r), 0, -46)) : [0, 1, 2, 3, 4].map((i) => add(q, back.x * i * 22, back.y * i * 22));
      const z = Math.atan2(back.y, back.x) + PI / 2;
      // Colour split: the two halves of one trail slide apart, white stays in register.
      for (const [shift, width, color] of [[-S.shift, 12, a], [S.shift, 12, b], [0, 4, K.w]]) {
        const spine = trail.map((r) => polar(r, shift * (0.5 + grow), z)),
          size = width * (1 - u);
        const edge = (side) => spine.map((r, i) => polar(r, side * size * (1 - i / (spine.length - 1)), z));
        K.path([...edge(1), ...edge(-1).reverse()], color, 0, shift ? K.outline : 0);
      }
    }
    if (e.tag === 'OBJECT_HIJACK' && front) {
      const r = S.size * (1.7 - 0.7 * easeOut(u / 0.45)),
        thin = 1 - window01(u, 0.6, 1);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.path([add(q, x * r, y * r * 0.45), add(q, x * r, y * r), add(q, x * r * 0.45, y * r)], u < 0.45 ? a : b, 5 * thin + 0.5, K.outline * 1.4);
      if (u > 0.4) for (let i = 0; i < 4; i++) K.shard(q, (i * PI) / 2, r * 1.25 * thin, 5 * thin, i % 2 ? a : K.w);
    }
    if (e.tag === 'SUPER_COLLISION' && front) {
      // Four frames: black star, white star, both thrown two ways, gone.
      const step = Math.floor(u * 4),
        size = S.size * [0.75, 1, 0.8, 0.42][step];
      const star = (r, color, border) =>
        K.path(
          Array.from({ length: 20 }, (_, i) => {
            const z = (i * PI) / 10,
              reach = i % 2 ? 0.24 : i % 10 === 0 ? 1.7 : 0.62 + 0.3 * hash(i);
            return add(q, Math.cos(z) * r * reach, Math.sin(z) * r * reach * 0.8);
          }),
          color,
          0,
          border,
        );
      star(size, step % 2 ? K.w : K.k, K.outline * 2);
      star(size * 0.56, step % 2 ? K.k : K.w, 0);
    }
  }

  // Last 30 seconds. Drawn on the outside of the body in the back layer, so the pose stays readable.
  function paintFlow(K) {
    const { J, d, s } = K,
      [a, b, dark] = d.style,
      F = V.flow;
    for (let i = 0; i < F.pieces; i++) {
      const u = (s.time * F.rise + i * 0.37) % 1,
        side = i % 2 ? 1 : -1,
        row = i / F.pieces;
      const q = add(J.hip, side * (F.width * (1 - row * 0.35) + 3 * Math.sin(i * 2 + s.time * 5)), 34 - row * 74 - u * F.height),
        r = F.size * (1 - u) * (0.75 + 0.5 * hash(i)),
        col = i % 3 ? a : b;
      switch (d.id) {
        case 'SUMMONER': // hooked spirit wisps
          K.path([q, add(q, side * r * 0.7, -r * 0.8), add(q, side * r * 0.1, -r * 1.5), add(q, side * r * 0.9, -r * 2.5), add(q, -side * r * 0.5, -r * 1.4)], i % 2 ? dark : col, 0, 1.8);
          break;
        case 'OVERCHARGE': // heavy split flame
          K.path([add(q, -r * 0.7, 0), add(q, -r * 0.8, -r * 1.3), add(q, -r * 0.15, -r * 0.8), add(q, side * r * 0.3, -r * 2.6), add(q, r * 0.8, -r * 0.5), add(q, r * 0.5, 0)], col, 0, 2);
          break;
        case 'EARTH': // lifted slabs
          K.path([add(q, -r * 0.7, 0), add(q, -r * 0.5, -r * 1.1), add(q, r * 0.4, -r * 1.3), add(q, r * 0.8, -r * 0.3), add(q, r * 0.1, r * 0.4)], i % 3 ? V.colors.stone : col, 0, 2);
          K.path([add(q, -r * 0.5, -r * 1.1), add(q, r * 0.4, -r * 1.3)], a, 2);
          break;
        case 'PRISM': // upright crystals
          K.path([add(q, 0, r * 0.5), add(q, r * 0.45, -r * 0.6), add(q, 0, -r * 2), add(q, -r * 0.45, -r * 0.6)], col, 0, 1.8);
          K.path([add(q, 0, r * 0.4), add(q, 0, -r * 1.9)], K.w, 1.2);
          break;
        case 'ANCHOR': // broken links
          K.ring(q, r * 0.42, r * 0.95, col, side * 0.4 + u, 3);
          K.wedge(add(q, 0, -r), add(q, side * 3, -r * 2.2), 2.4, a, 1.6);
          break;
        case 'NITRO': // exhaust spikes
          K.wedge(q, add(q, -r * 1.1, -r * 2.5), r * 0.6, col, 2);
          K.wedge(q, add(q, -r * 0.5, -r * 1.3), r * 0.28, K.w, 0);
          break;
        case 'WORMHOLE': // square folds in both gate colours
          K.path([add(q, -side * r * 0.6, 0), add(q, side * r * 0.6, 0), add(q, side * r * 0.6, -r * 1.9)], i % 2 ? a : b, 3.4 * (1 - u) + 0.6, 2.2);
          break;
        case 'STASIS': // clock ticks standing still, then jumping
          K.path([add(q, 0, 0), add(q, 0, -r * (i % 3 ? 1.2 : 2.1))], i % 3 ? a : b, 3.6, 2);
          break;
        case 'POLARITY': // bolts, red on one side and blue on the other
          K.path([q, add(q, side * r * 0.7, -r * 0.8), add(q, -side * r * 0.2, -r * 1.1), add(q, side * r * 0.5, -r * 2.3)], side > 0 ? a : b, 3, 2);
          break;
        default: // COLOSSUS: thick blocks of heat
          K.path([add(q, -r * 0.8, 0), add(q, -r * 0.8, -r), add(q, -r * 0.2, -r * 1.9), add(q, r * 0.8, -r * 1.3), add(q, r * 0.8, 0)], i % 3 ? dark : col, 0, 2.4);
      }
    }
  }
  function paintEyes(K) {
    const { J, d, p, s } = K,
      eye = add(J.head, 4, -1),
      F = V.flow;
    const speed = sat(Math.hypot(num(p.vx), num(p.vy)) / C.runSpeed),
      length = C.eyeLength * (0.55 + speed * F.eyeStretch);
    const lift = 3 * Math.sin(s.time * 11);
    for (const side of [-1, 1]) {
      const at = add(eye, side * 3, side * 0.35);
      K.path([add(at, 2, 0), add(at, -1, -2), add(at, -length * 0.55, -4 + lift * 0.4 + side), add(at, -length, -6 + lift + side * 3), add(at, -length * 0.5, 1 + side), add(at, -1, 2)], side === 1 ? d.style[0] : d.style[1], 0, 1.2);
      K.path([add(at, -3, -0.6), add(at, 2, 0)], K.w, 2);
    }
  }

  function paintV5(ctx, p, d, s, pose, front, B) {
    const K = toolkit(ctx, p, d, s, pose, B);
    d.p_grounded = p.grounded !== false;
    if (!front) {
      if (d.flow) paintFlow(K);
      paintDecoys(K);
      paintReaction(K, false);
    }
    const e = s.cast;
    if (e && e.name === d.variant && (d.active || d.phase === 'recovery')) {
      const u = d.active ? d.t : 1,
        fade = d.active ? 1 : 1 - smooth(d.t);
      const painter = V5_PAINTERS[e.name][front ? 'front' : 'back'];
      if (painter && fade > 0.03) painter(K, e, u, fade);
    }
    if (front) {
      if (d.flow) paintEyes(K);
      paintReaction(K, true);
    }
  }

  /* ---------- pixel finish: low-res canvas -> hard edges + top light -> square pixels ---------- */
  let pad = null,
    glow = null;
  function makeCanvas(read) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const canvas = document.createElement('canvas'),
      c = canvas.getContext?.('2d', read ? { willReadFrequently: true } : undefined);
    return c && typeof c.getImageData === 'function' ? c : null;
  }
  // Grows the canvas when needed and wipes only what the previous layer touched.
  function fit(c, w, h) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (c.canvas.width < w || c.canvas.height < h) {
      c.canvas.width = Math.max(w, c.canvas.width);
      c.canvas.height = Math.max(h, c.canvas.height);
    } else if (c.used) c.clearRect(...c.used);
    c.used = null;
  }
  // Remembers the box around everything drawn, so only that part is read back, lit and enlarged.
  function measured(c) {
    const box = (c.box = { x0: 0, y0: 0, x1: 0, y1: 0, m: null });
    const grow = (x, y, r) => {
      const m = box.m || (box.m = c.getTransform());
      const X = m.a * x + m.c * y + m.e,
        Y = m.b * x + m.d * y + m.f,
        R = r * Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
      if (X - R < box.x0) box.x0 = X - R;
      if (Y - R < box.y0) box.y0 = Y - R;
      if (X + R > box.x1) box.x1 = X + R;
      if (Y + R > box.y1) box.y1 = Y + R;
    };
    for (const name of ['save', 'restore', 'translate', 'scale', 'rotate', 'transform', 'setTransform']) {
      const native = c[name];
      c[name] = function (...args) {
        box.m = null;
        return native.apply(c, args);
      };
    }
    // Strokes are set after the path, so points carry a margin wider than any stroke with its miter.
    for (const name of ['moveTo', 'lineTo']) {
      const native = c[name];
      c[name] = function (x, y) {
        grow(x, y, 26);
        native.call(c, x, y);
      };
    }
    const ellipse = c.ellipse;
    c.ellipse = function (x, y, rx, ry, ...rest) {
      grow(x, y, Math.max(rx, ry) + 10);
      ellipse.call(c, x, y, rx, ry, ...rest);
    };
    const fillRect = c.fillRect;
    c.fillRect = function (x, y, w, h) {
      for (const px of [x, x + w]) for (const py of [y, y + h]) grow(px, py, 2);
      fillRect.call(c, x, y, w, h);
    };
    for (const name of ['fillText', 'strokeText']) {
      const native = c[name];
      c[name] = function (text, x, y) {
        grow(x, y, c.measureText(text).width + (parseFloat(/([\d.]+)px/.exec(c.font)?.[1]) || 16));
        native.call(c, text, x, y);
      };
    }
    return c;
  }
  // Runs bottom-up so the pixel above is still untouched when it is compared.
  function harden(data, w, h) {
    const P = C.pixel,
      cut = P.cutoff * 255,
      solid = P.solid * 255,
      row = w * 4;
    const dark = (i) => data[i + 3] < cut || data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 62;
    let any = false;
    for (let y = h - 1; y >= 0; y--) {
      for (let i = y * row, end = i + row; i < end; i += 4) {
        const alpha = data[i + 3];
        if (!alpha) continue;
        if (alpha < cut) {
          data[i + 3] = 0;
          continue;
        }
        any = true;
        if (!dark(i)) {
          const up = y > 0 && dark(i - row),
            down = y < h - 1 && dark(i + row);
          const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
          const light = up && !down ? P.highlight : 0,
            keep = down && !up ? 1 - P.shade : 1;
          for (let c = i; c < i + 3; c++) {
            const v = (l + (data[c] - l) * P.saturation) * keep;
            data[c] = v + (255 - v) * light; // clamped by Uint8ClampedArray
          }
        }
        data[i + 3] = alpha >= solid ? 255 : 150;
      }
    }
    return any;
  }
  // Returns false when the canvas cannot be read (tests, odd contexts): the caller then draws plain vectors.
  // draw(c) uses the same coordinates as ctx. Fade with ctx.globalAlpha before the call, not inside draw:
  // faint pixels inside are cut away. size overrides the pixel size (small text needs finer pixels).
  function pixelate(ctx, draw, size = C.pixel.size) {
    const P = C.pixel,
      m = P.enabled && typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const W = ctx.canvas?.width,
      H = ctx.canvas?.height;
    if (!m || !(W > 0) || !(H > 0) || ![m.a, m.b, m.c, m.d, m.e, m.f].every(Number.isFinite)) return false;
    if (!pad) {
      pad = makeCanvas(true);
      if (pad) measured(pad);
    }
    glow = glow || makeCanvas(false);
    if (!pad || !glow) return false;
    const cell = Math.max(P.minCell, Math.round(size * Math.hypot(m.a, m.b)));
    // The grid is pinned to the world, so pixels do not crawl while the camera pans.
    const ox = (((m.e % cell) + cell) % cell) - cell,
      oy = (((m.f % cell) + cell) % cell) - cell;
    const w = Math.ceil(W / cell) + 2,
      h = Math.ceil(H / cell) + 2;
    fit(pad, w, h);
    Object.assign(pad.box, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, m: null });
    pad.save();
    try {
      pad.setTransform(m.a / cell, m.b / cell, m.c / cell, m.d / cell, (m.e - ox) / cell, (m.f - oy) / cell);
      draw(pad);
    } finally {
      pad.restore();
    }
    // Glow cells stay on a fixed grid too, so the box snaps to whole ones.
    const g = P.glowCells,
      x = Math.max(0, Math.floor(pad.box.x0 / g) * g - g),
      y = Math.max(0, Math.floor(pad.box.y0 / g) * g - g),
      bw = Math.min(w, Math.ceil(pad.box.x1 / g) * g + g) - x,
      bh = Math.min(h, Math.ceil(pad.box.y1 / g) * g + g) - y;
    // Wipe next time across the whole canvas, which can be larger than this view.
    if (pad.box.x1 > pad.box.x0) pad.used = [x, y, Math.min(pad.canvas.width, Math.ceil(pad.box.x1)) - x + 1, Math.min(pad.canvas.height, Math.ceil(pad.box.y1)) - y + 1];
    if (!(bw > 0 && bh > 0)) return true; // nothing drawn, or all of it off screen
    const image = pad.getImageData(x, y, bw, bh);
    if (!harden(image.data, bw, bh)) return true;
    pad.putImageData(image, x, y);
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const X = ox + x * cell,
        Y = oy + y * cell;
      if (P.glow > 0) {
        const gw = Math.ceil(bw / g),
          gh = Math.ceil(bh / g),
          alpha = ctx.globalAlpha;
        fit(glow, gw, gh);
        glow.used = [0, 0, gw, gh];
        glow.imageSmoothingEnabled = true;
        glow.drawImage(pad.canvas, x, y, bw, bh, 0, 0, bw / g, bh / g);
        ctx.imageSmoothingEnabled = true;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * P.glow;
        ctx.drawImage(glow.canvas, 0, 0, gw, gh, X, Y, gw * g * cell, gh * g * cell);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pad.canvas, x, y, bw, bh, X, Y, bw * cell, bh * cell);
    } finally {
      ctx.restore();
    }
    return true;
  }

  function layer(ctx, player, d, s, pose, front) {
    const draw = (c) => drawLayer(c, player, d, s, pose, front);
    if (!pixelate(ctx, draw)) draw(ctx);
  }
  function drawLayer(ctx, player, d, s, pose, front) {
    ctx.save();
    try {
      ctx.translate(num(player.x), num(player.y));
      ctx.scale(C.scale * d.direction, C.scale);
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 3;
      ctx.lineCap = 'butt';
      ctx.save();
      try {
        paint(ctx, player, d, s, pose, front);
      } finally {
        ctx.restore(); // paint() may fade globalAlpha
      }
      paintV5(ctx, player, d, s, pose, front, makeBrush(ctx, d.style));
    } finally {
      ctx.restore();
    }
  }
  // Behind the fighter. Call once per frame. dt = 0 redraws the same frame.
  function renderLayerBack(ctx, player, vfxState = {}, dt = 0) {
    const s = stateFor(player);
    advance(player, s, dt, vfxState);
    track(player, s, dt, vfxState);
    const d = describe(player, vfxState, s),
      pose = makePose(player, d, s);
    layer(ctx, player, d, s, pose, false);
    return pose.result;
  }
  // In front of the fighter. Call after the body, same frame.
  function renderLayerFront(ctx, player, vfxState = {}) {
    const s = stateFor(player),
      d = describe(player, vfxState, s),
      pose = makePose(player, d, s);
    layer(ctx, player, d, s, pose, true);
    return pose.result;
  }
  function renderArchetypeVFX(ctx, player, vfxState = {}, dt = 0, drawBody) {
    const result = renderLayerBack(ctx, player, vfxState, dt);
    if (drawBody) {
      ctx.save();
      try {
        drawBody(ctx, result);
      } finally {
        ctx.restore();
      }
    }
    renderLayerFront(ctx, player, vfxState);
    return result;
  }
  function reset(player) {
    memory.delete(player);
  }
  const api = {
    MOTION_VFX_CONFIG,
    V5_VARIANTS: Object.keys(V5_PAINTERS),
    computeArchetypePose,
    renderLayerBack,
    renderLayerFront,
    renderArchetypeVFX,
    pixelate,
    reset,
  };
  root.OverdriveMotionVFX = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
// 載入：<script src="archetypeMotionVFX.js"></script> 後用 window.OverdriveMotionVFX；ES Module 用 import * as VFX from './archetypeMotionVFX.mjs'
// 1. const pose = VFX.computeArchetypePose(player, vfxState);   // 只算姿態，不推進時鐘；renderLayerBack 也會回傳同一份
// 2. VFX.renderLayerBack(ctx, player, vfxState, dt);            // 畫角色「之前」呼叫，每幀一次，dt 秒
// 3. VFX.renderLayerFront(ctx, player, vfxState);               // 畫角色「之後」呼叫（或用 renderArchetypeVFX(ctx, player, vfxState, dt, drawBody) 一次做完 2+3）
// 4. VFX.reset(player);                                         // 重生、換角、新的一局時清掉殘影、假身與時鐘
