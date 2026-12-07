import { clamp, normalized } from '../world/events.js';

/** Presentation only. Never advances attack state, shockwave hitboxes, or RPS adjudication. */
export class SakugaVfxRenderer {
  constructor({ config, bus, audio = null }) {
    this.config = config; this.audio = audio; this.time = 0; this.zoomPunch = 0; this.hitstopAge = Infinity;
    this.hitstopTier = null; this.inHitstop = false; this.activeStops = new Set(); this.clash = null;
    this.waves = Array.from({ length: config.sakuga.waveLimit }, () => ({ life: 0 })); this.cursor = 0;
    this.off = [bus.on('SHOCKWAVE_SPAWN', event => this.spawn(event)),
      bus.on('STRUCTURAL_WARNING', () => this.audio?.warning?.())];
  }
  spawn(event) {
    if (!event?.position || !Number.isFinite(event.position.x) || !Number.isFinite(event.position.y)) return;
    const direction = normalized(event.direction || { x: 1, y: 0 }), t = this.config.sakuga;
    const tier = event.tier || (event.chargeLevel >= this.config.chargeAndShockwave.shockwaveHeavyThreshold ? 'HEAVY' : 'MEDIUM');
    const wave = this.waves[this.cursor++ % this.waves.length];
    Object.assign(wave, { x: event.position.x, y: event.position.y, dx: direction.x, dy: direction.y,
      angle: Math.atan2(direction.y, direction.x), tier, life: t.waveLifeSec, age: 0,
      speed: Number.isFinite(event.speed) ? Math.max(0, event.speed) : t.waveSpeed });
  }
  update(dt, renderStates = []) {
    if (!Number.isFinite(dt) || dt < 0) return;
    const t = this.config.sakuga; dt = Math.min(dt, t.visualMaxDt); this.time += dt;
    const active = renderStates.filter(s => s.isHitstop && ['chargeMid', 'finisherMax'].includes(s.hitstopTier));
    const next = new Set(active.map(s => s.id));
    const newStop = active.find(s => !this.activeStops.has(s.id));
    if (newStop && !this.inHitstop) {
      this.hitstopAge = 0; this.hitstopTier = active.some(s => s.hitstopTier === 'finisherMax') ? 'finisherMax' : 'chargeMid';
      this.zoomPunch = this.hitstopTier === 'finisherMax' ? t.microZoomMax : t.microZoomMid;
      this.audio?.vacuum?.();
    } else if (this.inHitstop && !active.length) this.audio?.release?.(this.hitstopTier);
    else if (active.some(s => s.hitstopTier === 'finisherMax')) {
      this.hitstopTier = 'finisherMax'; this.zoomPunch = Math.max(this.zoomPunch, t.microZoomMax);
    }
    this.activeStops = next; this.inHitstop = active.length > 0;
    this.hitstopAge += dt;
    if (!this.inHitstop) this.zoomPunch *= Math.exp(-t.microZoomRelease * dt);
    for (const wave of this.waves) if (wave.life > 0) {
      wave.life = Math.max(0, wave.life - dt); wave.age += dt;
      wave.x += wave.dx * wave.speed * dt; wave.y += wave.dy * wave.speed * dt;
    }
    const pair = renderStates.filter(s => (s.animState || s.state || '').startsWith('CLASH_')).slice(0, 2);
    this.clash = pair.length === 2 ? {
      x: (pair[0].x + pair[0].w / 2 + pair[1].x + pair[1].w / 2) / 2,
      y: (pair[0].y + pair[0].h / 2 + pair[1].y + pair[1].h / 2) / 2,
      advantage: clamp(pair[0].clashAdvantage || 0, -this.config.clashRps.winAdvantageTarget, this.config.clashRps.winAdvantageTarget),
      direction: Math.sign(pair[1].x - pair[0].x) || 1,
      round: clamp(pair[0].clashRound || 0, 0, this.config.clashRps.maxRounds),
    } : null;
  }
  get microZoom() { return 1 + this.zoomPunch; }
  get impactFrameActive() { return this.inHitstop && this.hitstopAge < this.config.sakuga.impactFlashFrames / this.config.sakuga.visualFps; }
  drawBackground(ctx, viewport) {
    if (!this.impactFrameActive) return;
    const t = this.config.sakuga, frame = Math.floor(this.hitstopAge * t.visualFps), dark = frame % 2 === 0;
    ctx.save(); ctx.fillStyle = dark ? '#03050a' : '#f4f6f7'; ctx.fillRect(0, 0, viewport.width, viewport.height);
    ctx.strokeStyle = dark ? '#ffffff' : '#07090d'; ctx.lineWidth = t.focusLineWidth;
    ctx.translate(viewport.width / 2, viewport.height / 2);
    const outer = Math.hypot(viewport.width, viewport.height);
    for (let i = 0; i < t.focusLines; i++) {
      const angle = i * Math.PI * 2 / t.focusLines, inner = t.focusInnerRadius * (1 + (i % 3) / 3);
      ctx.beginPath(); ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer); ctx.stroke();
    }
    ctx.restore();
  }
  drawWorld(ctx) {
    const t = this.config.sakuga; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const wave of this.waves) if (wave.life > 0) {
      const heavy = wave.tier === 'HEAVY', fade = wave.life / t.waveLifeSec;
      const radius = (heavy ? t.heavyRadius : t.mediumRadius) * (1 - fade / 3);
      ctx.save(); ctx.translate(wave.x, wave.y); ctx.rotate(wave.angle);
      ctx.strokeStyle = heavy ? t.heavyColor : t.mediumColor; ctx.lineWidth = t.waveLineWidth;
      ctx.globalAlpha = fade * t.coneAlpha;
      const count = heavy ? t.coneCount : 2;
      for (let i = 0; i < count; i++) {
        ctx.beginPath(); ctx.ellipse(-i * t.coneSpacing, 0, radius / 3, radius * (1 + i / count), 0, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      }
      ctx.globalAlpha = fade; ctx.strokeStyle = t.coreColor;
      ctx.beginPath(); ctx.ellipse(0, 0, radius / 2, radius, 0, -1.3, 1.3); ctx.stroke();
      if (heavy) {
        const gradient = ctx.createLinearGradient(-t.waveTail, 0, radius / 2, 0);
        gradient.addColorStop(0, 'rgba(255,255,255,0)'); gradient.addColorStop(1, 'rgba(200,235,255,.24)');
        ctx.fillStyle = gradient; ctx.beginPath(); ctx.moveTo(radius / 2, 0);
        ctx.lineTo(-t.waveTail, -radius); ctx.lineTo(-t.waveTail, radius); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = fade * t.coneAlpha; ctx.strokeStyle = t.dustColor;
      for (const sign of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(-t.waveTail, sign * radius); ctx.lineTo(0, sign * radius); ctx.stroke();
      }
      ctx.restore();
    }
    if (this.clash) {
      const c = this.clash, x = c.x + c.advantage * c.direction * t.clashPushPixels;
      const pulse = 1 + Math.sin(this.time * t.clashFlickerHz) * 0.15;
      ctx.translate(x, c.y); ctx.strokeStyle = t.clashColor; ctx.fillStyle = t.coreColor;
      ctx.globalAlpha = 0.9; ctx.lineWidth = t.waveLineWidth;
      ctx.beginPath(); ctx.arc(0, 0, t.clashRadius * pulse, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < t.clashSpokes; i++) {
        const angle = i / t.clashSpokes * Math.PI * 2 + this.time;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(angle + 0.2) * t.clashRadius / 2, Math.sin(angle + 0.2) * t.clashRadius / 2);
        ctx.lineTo(Math.cos(angle) * t.clashRadius * pulse, Math.sin(angle) * t.clashRadius * pulse); ctx.stroke();
      }
      for (let i = 0; i < this.config.clashRps.maxRounds; i++) {
        ctx.globalAlpha = i < c.round ? 1 : 0.25; ctx.beginPath();
        ctx.arc((i - (this.config.clashRps.maxRounds - 1) / 2) * t.clashNodeSpacing, -t.clashNodeOffset, t.clashNodeRadius, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  drawOverlay(ctx, viewport) {
    // Border-only pressure cue never crosses a fighter silhouette.
    if (!this.inHitstop) return;
    const t = this.config.sakuga; ctx.save(); ctx.globalAlpha = t.edgeAlpha;
    ctx.fillStyle = '#060912'; ctx.fillRect(0, 0, viewport.width, t.edgeWidth);
    ctx.fillRect(0, viewport.height - t.edgeWidth, viewport.width, t.edgeWidth); ctx.restore();
  }
  dispose() { for (const off of this.off) off(); this.waves.forEach(w => { w.life = 0; }); this.clash = null; this.activeStops.clear(); }
}
