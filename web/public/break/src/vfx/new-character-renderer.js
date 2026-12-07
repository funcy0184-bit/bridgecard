/** Presentation only: poses never mutate CharacterRenderState or advance gameplay. */
export const CHARACTER_ANIM_STATES = Object.freeze([
  'IDLE', 'RUN', 'JUMP_RISE', 'JUMP_FALL', 'DOUBLE_JUMP', 'WALL_SLIDE', 'DASH_OMNI',
  'ATTACK_UP_LIGHT', 'ATTACK_UP_HEAVY', 'ATTACK_LIGHT', 'ATTACK_HEAVY', 'ATTACK_DIVE_SMASH',
  'CHARGE_HOLD', 'CHARGE_BROKEN', 'GUARD', 'DODGE', 'GRAB_STARTUP', 'CARRY_MOVE', 'CARRY_DASH_DRAG', 'THROW_RELEASE',
  'HITSTUN', 'LAUNCH_FLY', 'WALL_EMBEDDED', 'GRABBED', 'KNOCKDOWN',
  'CLASH_IDLE', 'CLASH_TELL_POWER', 'CLASH_TELL_SPEED', 'CLASH_TELL_COUNTER', 'CLASH_WIN_PUSH', 'CLASH_LOSE_STAGGER',
]);
const supported = new Set(CHARACTER_ANIM_STATES);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const point = (x, y) => [x, y];

export class NewCharacterRenderer {
  constructor(config) {
    if (!config.renderer) throw new Error('NewCharacterRenderer requires v44-master-tuning.json renderer settings');
    this.config = config;
  }
  /** Each pose is a tiny 2D rig: hip, neck, elbows/hands, knees/boots in height units. */
  pose(state, visualTime) {
    const r = this.config.renderer;
    const anim = supported.has(state.animState) ? state.animState : 'IDLE';
    const t = Math.max(0, finite(state.stateTime));
    const phase = (t % r.poseCycleSec) / r.poseCycleSec;
    const beat = Math.sin(phase * Math.PI * 2);
    const charge = clamp(finite(state.chargeLevel), 0, r.maxVisualCharge);
    const damage = clamp(finite(state.damageLevel), 0, r.maxVisualDamage);
    const breath = Math.sin(visualTime * (r.breathHz + damage * r.damageBreathHz)) * (0.008 + damage * 0.014);
    const p = { hip: point(0, -.41), neck: point(.025, -.73 + breath),
      backElbow: point(-.19, -.53), backHand: point(-.12, -.35), frontElbow: point(.16, -.57), frontHand: point(.21, -.69),
      backKnee: point(-.12, -.20), backFoot: point(-.19, 0), frontKnee: point(.12, -.23), frontFoot: point(.18, 0),
      rotation: 0, stretch: 1, squash: 1, accent: state.color || r.accent, anim, phase, charge, damage };
    const set = values => Object.assign(p, values);
    const attack = anim.startsWith('ATTACK_');
    // A visible anticipation compresses into an extension and returns, purely as a pose.
    const extension = Math.sin(clamp(phase / .68, 0, 1) * Math.PI);
    if (anim === 'RUN') set({ neck: point(.22, -.66), hip: point(-.06, -.38),
      frontKnee: point(beat * .24, -.22), frontFoot: point(beat * .38, -.02 - Math.max(0, beat) * .15),
      backKnee: point(-beat * .24, -.22), backFoot: point(-beat * .38, -.02 - Math.max(0, -beat) * .15),
      frontElbow: point(.1 - beat * .18, -.52), frontHand: point(.28 - beat * .28, -.64),
      backElbow: point(.02 + beat * .18, -.49), backHand: point(.12 + beat * .3, -.65) });
    if (anim === 'JUMP_RISE') set({ neck: point(.08, -.78), frontKnee: point(.21, -.34), frontFoot: point(.12, -.19), backFoot: point(-.2, -.08), frontHand: point(.12, -.96) });
    if (anim === 'JUMP_FALL') set({ neck: point(-.03, -.7), frontElbow: point(.25, -.62), frontHand: point(.31, -.78), backHand: point(-.3, -.72), frontKnee: point(.15, -.18), backKnee: point(-.16, -.22) });
    if (anim === 'DOUBLE_JUMP') set({ rotation: phase * Math.PI * 2, frontKnee: point(.2, -.4), frontFoot: point(.02, -.25), backKnee: point(-.18, -.4), backFoot: point(-.12, -.23), frontHand: point(.18, -.81), backHand: point(-.19, -.76) });
    if (anim === 'WALL_SLIDE') set({ neck: point(.16, -.71), frontHand: point(.29, -.8), frontElbow: point(.24, -.57), frontKnee: point(.25, -.24), frontFoot: point(.29, -.13), backFoot: point(-.08, -.03) });
    if (anim === 'DASH_OMNI') set({ rotation: finite(state.aimAngle) * (state.facing === -1 ? -1 : 1) + Math.PI / 2,
      stretch: 1.22, squash: .74, frontHand: point(.05, -.99), frontElbow: point(.1, -.84), backHand: point(-.1, -.3), frontFoot: point(.05, -.05), backFoot: point(-.08, 0) });
    if (attack) {
      set({ hip: point(-.04, -.39 + .045 * (1 - extension)), neck: point(.06 + .12 * extension, -.7),
        frontElbow: point(.15 + .14 * extension, -.6), frontHand: point(-.12 + .74 * extension, -.64),
        backHand: point(-.08, -.65), backFoot: point(-.28, 0), frontFoot: point(.28, 0) });
      if (anim === 'ATTACK_HEAVY') set({ frontHand: point(-.24 + .96 * extension, -.62), neck: point(-.04 + .29 * extension, -.67), backFoot: point(-.34, 0), frontKnee: point(.25, -.2) });
      if (anim === 'ATTACK_UP_LIGHT' || anim === 'ATTACK_UP_HEAVY') {
        const heavy = anim === 'ATTACK_UP_HEAVY';
        set({ frontHand: point(.2, -.52 - extension * (heavy ? .63 : .48)), frontElbow: point(.29, -.56 - extension * .3),
          neck: point(.08, -.65 - extension * .12), hip: point(-.04, -.34 - extension * .1),
          frontKnee: point(.23, -.29), frontFoot: point(.09, -.1), backFoot: point(-.18, 0), rotation: heavy ? -.26 * extension : -.1 * extension });
      }
      if (anim === 'ATTACK_DIVE_SMASH') set({ rotation: -.3, neck: point(.14, -.62), frontHand: point(.39, -.15 - .34 * (1 - extension)),
        backHand: point(.36, -.2 - .34 * (1 - extension)), frontKnee: point(.17, -.38), frontFoot: point(.01, -.16), backFoot: point(-.28, -.05) });
    }
    if (anim === 'CHARGE_HOLD' || anim === 'CLASH_TELL_POWER') {
      const c = anim === 'CLASH_TELL_POWER' ? 1 : charge;
      set({ hip: point(-.07, -.39 + .08 * c), neck: point(-.03, -.68 + .1 * c), frontElbow: point(-.2, -.48), frontHand: point(-.22, -.62),
        backHand: point(.21, -.58), frontKnee: point(.2, -.18), frontFoot: point(.3, 0), backFoot: point(-.3, 0), accent: anim === 'CLASH_TELL_POWER' ? r.powerColor : p.accent });
    }
    if (anim === 'CHARGE_BROKEN') set({ neck: point(-.18, -.7), frontHand: point(.32, -.49), backHand: point(-.35, -.69), rotation: -.12 });
    if (anim === 'GUARD' || anim === 'CLASH_IDLE') set({ neck: point(.03, -.7), frontElbow: point(.18, -.59), frontHand: point(.16, -.83), backElbow: point(.22, -.58), backHand: point(.24, -.77), frontFoot: point(.22, 0) });
    if (anim === 'DODGE') set({ hip: point(-.1, -.27), neck: point(-.25, -.48), frontHand: point(-.06, -.51), backHand: point(-.39, -.4), frontFoot: point(.27, 0), backFoot: point(-.31, 0) });
    if (anim === 'GRAB_STARTUP') set({ hip: point(.02, -.36), neck: point(.22, -.66), frontElbow: point(.36, -.62), frontHand: point(.53, -.68), backHand: point(.4, -.48), backFoot: point(-.3, 0) });
    if (anim === 'CARRY_MOVE') set({ frontElbow: point(.25, -.63), frontHand: point(.44, -.65), frontFoot: point(.18 + beat * .1, 0), backFoot: point(-.17 - beat * .1, 0) });
    if (anim === 'CARRY_DASH_DRAG') set({ hip: point(-.03, -.27), neck: point(.25, -.51), frontElbow: point(.35, -.37), frontHand: point(.5, -.25), backFoot: point(-.34, 0), frontFoot: point(.3, -.04) });
    if (anim === 'THROW_RELEASE') set({ rotation: -.15 + .3 * extension, frontHand: point(.68 * extension, -.85 + .15 * extension), frontElbow: point(.25, -.8), backHand: point(-.25, -.5), backFoot: point(-.32, 0) });
    if (anim === 'HITSTUN' || anim === 'CLASH_LOSE_STAGGER') set({ neck: point(-.2, -.65), hip: point(-.02, -.4), frontHand: point(.2, -.46), backHand: point(-.35, -.58), frontFoot: point(.25, 0), backFoot: point(-.3, 0), rotation: -.1 });
    if (anim === 'LAUNCH_FLY') set({ rotation: Math.atan2(finite(state.vy), finite(state.vx)) + visualTime * 4,
      stretch: 1.15, squash: .8, frontHand: point(.25, -.82), backHand: point(-.25, -.73), frontFoot: point(.2, -.05), backFoot: point(-.2, 0) });
    if (anim === 'WALL_EMBEDDED') set({ frontElbow: point(.28, -.64), frontHand: point(.4, -.78), backElbow: point(-.28, -.64), backHand: point(-.4, -.78), frontFoot: point(.32, -.02), backFoot: point(-.32, -.02) });
    if (anim === 'GRABBED') set({ neck: point(.03, -.68), frontHand: point(.2, -.4), backHand: point(-.15, -.4), frontFoot: point(.15, .05), backFoot: point(-.1, .08), rotation: -.18 });
    if (anim === 'KNOCKDOWN') set({ rotation: -Math.PI / 2, hip: point(0, -.14), neck: point(.02, -.43), frontHand: point(.12, -.22), backHand: point(-.12, -.24), frontKnee: point(.14, .02), frontFoot: point(.15, .15), backFoot: point(-.09, .2) });
    if (anim === 'CLASH_TELL_SPEED') set({ hip: point(-.08, -.29), neck: point(.21, -.53), frontHand: point(.37, -.57), frontElbow: point(.2, -.48), backHand: point(-.23, -.42), backFoot: point(-.33, 0), frontFoot: point(.29, 0), accent: r.speedColor });
    if (anim === 'CLASH_TELL_COUNTER') set({ hip: point(-.03, -.36), neck: point(-.04, -.67), frontElbow: point(.18, -.58), frontHand: point(.32, -.72), backElbow: point(-.19, -.53), backHand: point(-.02, -.47), frontFoot: point(.23, 0), backFoot: point(-.23, 0), accent: r.counterColor });
    if (anim === 'CLASH_WIN_PUSH') set({ hip: point(.03, -.35), neck: point(.22, -.67), frontHand: point(.51, -.65), frontElbow: point(.35, -.63), backHand: point(.41, -.54), backFoot: point(-.33, 0), frontFoot: point(.3, 0) });
    return p;
  }
  draw(ctx, state, visualTime = 0) {
    const r = this.config.renderer, p = this.pose(state, visualTime);
    const h = Math.max(1, finite(state.h, 100)), w = Math.max(1, finite(state.w, h * .45));
    const facing = state.facing === -1 ? -1 : 1;
    const jitter = state.isHitstop ? finite(state.hitstopJitter, r.hitstopJitterPx) : p.anim === 'WALL_EMBEDDED' ? r.embedJitterPx : 0;
    ctx.save();
    ctx.translate(finite(state.x) + w / 2 + Math.sin(visualTime * r.flashHz * 3) * jitter,
      finite(state.y) + h + Math.cos(visualTime * r.flashHz * 4) * jitter);
    ctx.scale(h * facing, h);
    // Ground halo, motion lines and aura are behind the opaque silhouette.
    this.effects(ctx, p, state, visualTime);
    const speed = Math.hypot(finite(state.vx), finite(state.vy));
    const trailing = ['RUN', 'DASH_OMNI', 'ATTACK_UP_HEAVY', 'LAUNCH_FLY', 'DODGE', 'CLASH_TELL_SPEED'].includes(p.anim);
    if (trailing) for (let i = r.trailCount; i > 0; i--) {
      ctx.save(); ctx.globalAlpha = r.trailAlpha * (1 - i / (r.trailCount + 1));
      const dx = clamp(finite(state.vx) * facing, -r.maxTrailSpeed, r.maxTrailSpeed) / h;
      const dy = clamp(finite(state.vy), -r.maxTrailSpeed, r.maxTrailSpeed) / h;
      const fallback = speed < r.motionThreshold;
      ctx.translate(-(fallback ? 1.2 : dx) * r.trailSpacing * i, -(fallback && p.anim === 'ATTACK_UP_HEAVY' ? -2 : dy) * r.trailSpacing * i);
      this.body(ctx, p, visualTime, true); ctx.restore();
    }
    this.body(ctx, p, visualTime, false);
    ctx.restore();
  }
  body(ctx, p, time, ghost) {
    const r = this.config.renderer;
    ctx.save(); ctx.translate(p.hip[0], p.hip[1]); ctx.rotate(p.rotation); ctx.scale(p.squash, p.stretch); ctx.translate(-p.hip[0], -p.hip[1]);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const stroke = (points, color, width) => { ctx.beginPath(); points.forEach((v, i) => i ? ctx.lineTo(...v) : ctx.moveTo(...v)); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
    // Two ribbons have fixed sample counts and follow visual time, never physics state.
    for (let strand = 0; strand < 2; strand++) {
      const ribbon = [point(p.neck[0] - .04, p.neck[1] + .03)];
      for (let i = 1; i <= 4; i++) ribbon.push(point(p.neck[0] - i * .1, p.neck[1] + Math.sin(time * r.ribbonHz - i + strand) * .055 + strand * .04));
      stroke(ribbon, p.accent, strand ? .018 : .035);
    }
    const limb = (a, b, c, back = false) => {
      stroke([a, b, c], ghost ? p.accent : r.rim, r.rimWidth);
      stroke([a, b, c], ghost ? p.accent : back ? r.ink : r.cloth, r.lineWidth);
    };
    limb(p.hip, p.backKnee, p.backFoot, true);
    limb(p.neck, p.backElbow, p.backHand, true);
    // Tapered jacket and split coat hem create a recognizable fighter silhouette.
    ctx.beginPath(); ctx.moveTo(p.neck[0] - .105, p.neck[1] + .025); ctx.lineTo(p.neck[0] + .11, p.neck[1] + .015);
    ctx.lineTo(p.hip[0] + .105, p.hip[1] + .04); ctx.lineTo(p.hip[0] + .16, p.hip[1] + .16);
    ctx.lineTo(p.hip[0] - .03, p.hip[1] + .105); ctx.lineTo(p.hip[0] - .16, p.hip[1] + .15);
    ctx.lineTo(p.hip[0] - .10, p.hip[1]); ctx.closePath();
    ctx.fillStyle = ghost ? p.accent : r.ink; ctx.fill(); ctx.strokeStyle = ghost ? p.accent : r.rim; ctx.lineWidth = .014; ctx.stroke();
    stroke([point(p.neck[0] + .055, p.neck[1] + .06), point(p.hip[0] + .045, p.hip[1])], p.accent, .025);
    limb(p.hip, p.frontKnee, p.frontFoot);
    limb(p.neck, p.frontElbow, p.frontHand);
    // Boot soles and wraps preserve leg/hand readability at small zoom.
    stroke([p.frontFoot, point(p.frontFoot[0] + .065, p.frontFoot[1])], ghost ? p.accent : r.rim, .04);
    ctx.fillStyle = ghost ? p.accent : r.skin;
    ctx.beginPath(); ctx.arc(p.frontHand[0], p.frontHand[1], .043, 0, Math.PI * 2); ctx.fill();
    const head = point(p.neck[0] + .016, p.neck[1] - .09);
    ctx.beginPath(); ctx.arc(...head, r.headRadius, 0, Math.PI * 2); ctx.fill();
    // Angular swept hair, eye slit, neck scarf.
    ctx.beginPath(); ctx.moveTo(head[0] - .1, head[1] + .005); ctx.lineTo(head[0] - .13, head[1] - .1);
    ctx.lineTo(head[0] - .045, head[1] - .075); ctx.lineTo(head[0] - .015, head[1] - .155);
    ctx.lineTo(head[0] + .045, head[1] - .09); ctx.lineTo(head[0] + .12, head[1] - .11);
    ctx.lineTo(head[0] + .085, head[1] - .015); ctx.lineTo(head[0] + .015, head[1] - .04); ctx.closePath();
    ctx.fillStyle = ghost ? p.accent : r.ink; ctx.fill();
    stroke([point(head[0] + .035, head[1] + .005), point(head[0] + .085, head[1] - .003)], ghost ? p.accent : r.ink, .014);
    stroke([point(p.neck[0] - .08, p.neck[1]), point(p.neck[0] + .07, p.neck[1] + .025)], p.accent, .045);
    if (!ghost && (p.anim === 'CLASH_TELL_COUNTER' || p.anim === 'GRAB_STARTUP')) {
      for (let i = 0; i < 3; i++) stroke([p.frontHand, point(p.frontHand[0] + .06, p.frontHand[1] - .055 + i * .035)], r.skin, .018);
    }
    if (!ghost && p.anim === 'CHARGE_HOLD' && p.charge >= this.config.chargeAndShockwave.shockwaveMidThreshold) {
      ctx.globalAlpha = .6 + Math.abs(Math.sin(time * r.flashHz)) * .4;
      stroke([point(p.frontHand[0] - .11, p.frontHand[1]), point(p.frontHand[0] + .11, p.frontHand[1])], r.rim, .025);
      stroke([point(p.frontHand[0], p.frontHand[1] - .12), point(p.frontHand[0], p.frontHand[1] + .12)], r.rim, .025);
    }
    ctx.restore();
  }
  effects(ctx, p, state, time) {
    const r = this.config.renderer;
    ctx.save(); ctx.strokeStyle = p.accent; ctx.lineCap = 'round';
    const arc = (x, y, rx, ry, rotation, start, end, alpha = r.arcAlpha, width = .018) => {
      ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rotation, start, end); ctx.stroke();
    };
    if (p.anim.startsWith('ATTACK_')) {
      const upper = p.anim.includes('UP'), heavy = p.anim.includes('HEAVY');
      const power = Math.sin(p.phase * Math.PI);
      if (upper) {
        arc(.05, -.57, heavy ? .56 : .39, .64, -.4, Math.PI * 1.05, Math.PI * (1.4 + .55 * power), r.arcAlpha, heavy ? .065 : .035);
        if (heavy) for (let i = 0; i < r.ringCount; i++) arc(0, -.02 - i * .05, .44 + i * .13, .08, 0, 0, Math.PI * 2, r.arcAlpha / (i + 1));
      } else {
        arc(.15, -.61, .56, .16, p.anim === 'ATTACK_DIVE_SMASH' ? 1.1 : -.15, -1.2, 1.25, r.arcAlpha * power, heavy ? r.smearWidth : r.smearWidth / 2);
      }
    }
    if (p.anim === 'DOUBLE_JUMP') arc(0, -.4, .56, .19, -p.phase * Math.PI, 0, Math.PI * 2);
    if (p.anim === 'CHARGE_HOLD' || p.anim.startsWith('CLASH_TELL_')) {
      const power = p.anim === 'CHARGE_HOLD' ? p.charge : 1;
      for (let i = 0; i < r.ringCount; i++) {
        const phase = (time * .7 + i / r.ringCount) % 1;
        const counter = p.anim === 'CLASH_TELL_COUNTER';
        const radius = (counter ? .18 + phase * .44 : .65 - phase * .43) * power;
        arc(counter ? .18 : 0, -.42, Math.max(.02, radius), .4 * power + .025, -.35, time + i, time + i + Math.PI * 1.4, r.auraAlpha * (1 - phase));
      }
      if (p.anim === 'CLASH_TELL_SPEED') for (let i = 0; i < r.dustCount; i++) {
        ctx.globalAlpha = r.auraAlpha; ctx.beginPath(); ctx.moveTo(-.8, -.2 - i * .08); ctx.lineTo(-.1, -.25 - i * .08); ctx.stroke();
      }
    }
    if (p.anim === 'CLASH_IDLE') {
      ctx.globalAlpha = r.arcAlpha; ctx.lineWidth = .015; ctx.beginPath();
      for (let i = 0; i < r.dustCount; i++) { const x = .2 + i * .04, y = -.7 + Math.sin(time * r.flashHz + i * 3) * .09; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    }
    if (p.anim === 'GRAB_STARTUP') { ctx.strokeStyle = r.rim; arc(.52, -.68, .13, .13, 0, 0, Math.PI * 2, .8); }
    if (p.anim === 'CHARGE_BROKEN') arc(0, -.45, .2 + p.phase * .65, .1 + p.phase * .35, -.3, 0, Math.PI * 2, r.auraAlpha * (1 - p.phase));
    if (p.anim === 'WALL_SLIDE' || p.anim === 'CARRY_DASH_DRAG' || p.anim === 'CLASH_LOSE_STAGGER') {
      ctx.strokeStyle = r.powerColor;
      for (let i = 0; i < r.dustCount; i++) {
        const a = (time * 3 + i / r.dustCount) % 1;
        ctx.globalAlpha = (1 - a) * r.arcAlpha; ctx.lineWidth = .012; ctx.beginPath();
        const x = p.anim === 'WALL_SLIDE' ? .3 : -.2, y = p.anim === 'WALL_SLIDE' ? -.2 : 0;
        ctx.moveTo(x - a * .25, y + a * .1); ctx.lineTo(x - a * .35, y + a * .2); ctx.stroke();
      }
    }
    if (p.damage > .3 || p.anim === 'CHARGE_BROKEN' || p.anim === 'CLASH_LOSE_STAGGER') {
      ctx.fillStyle = r.damageSmoke;
      for (let i = 0; i < r.smokeCount; i++) {
        const a = (time * .6 + i / r.smokeCount) % 1;
        ctx.globalAlpha = r.smokeAlpha * (p.anim === 'IDLE' ? p.damage : Math.max(.5, p.damage)) * (1 - a); ctx.beginPath();
        ctx.ellipse(-.15 - a * .14 + Math.sin(i) * .1, -.5 - a * .6, .025 + a * .04, .04 + a * .08, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}
