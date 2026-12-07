import { clamp, overlap } from '../world/events.js';

export class Feedback {
  constructor(config) {
    this.config = config; this.cursor = 0; this.waveCursor = 0;
    this.particles = Array.from({ length: config.trackB.particleLimit }, () => ({ life: 0 }));
    this.waves = Array.from({ length: config.trackB.waveLimit }, () => ({ life: 0 }));
  }
  impact(event) {
    const t = this.config.trackB, strength = clamp((event.baseForce ?? this.config.impact.baseForce) / this.config.impact.baseForce, 0.1, 2);
    const wave = this.waves[this.waveCursor++ % this.waves.length];
    const angle = Math.atan2(event.direction.y, event.direction.x);
    Object.assign(wave, { ...event.position, life: t.particleLife, radius: t.impactRadius * strength, age: 0, angle, strength });
    for (let i = 0; i < t.particlesPerImpact; i++) {
      const p = this.particles[this.cursor++ % this.particles.length];
      const visual = this.config.visual, spark = i % 3 !== 0;
      const spread = angle + Math.sin(i * 2.399) * visual.sparkSpread;
      const speed = visual.sparkSpeed * strength * (0.45 + (i % 5) / 8);
      Object.assign(p, { ...event.position, vx: Math.cos(spread) * speed,
        vy: Math.sin(spread) * speed, life: t.particleLife, size: 2 + i % 3, spark });

    }
  }
  update(dt, view) {
    for (const p of this.particles) if (p.life > 0) {
      p.life -= dt;
      if (!view || overlap(view, { x: p.x, y: p.y, w: p.size, h: p.size })) { p.x += p.vx * dt; p.y += p.vy * dt; }
    }
    for (const w of this.waves) if (w.life > 0) { w.life -= dt; w.age += dt; }
  }
  draw(ctx) {
    // This entire pass remains behind the interactive bodies and characters.
    const v = this.config.visual, lifetime = this.config.trackB.particleLife;
    ctx.save();
    ctx.lineCap = 'round';
    for (const p of this.particles) if (p.life > 0) {
      const fade = clamp(p.life / lifetime, 0, 1);
      if (p.spark) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.8; ctx.strokeStyle = v.sparkColor; ctx.lineWidth = p.size / 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * v.sparkTailSec * fade, p.y - p.vy * v.sparkTailSec * fade); ctx.stroke();
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = fade * v.dustAlpha; ctx.fillStyle = '#8d8982';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * (3 - fade), p.size * (2 - fade), 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.waves) if (w.life > 0) {
      const progress = clamp(w.age / lifetime, 0, 1), radius = Math.max(1, w.radius * Math.sqrt(progress));
      ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.angle);
      ctx.globalAlpha = (1 - progress) ** 2 * v.waveAlpha;
      ctx.strokeStyle = v.waveColor; ctx.lineWidth = 1 + w.strength * (1 - progress);
      ctx.beginPath(); ctx.ellipse(radius * 0.18, 0, radius, radius * v.waveSquash, 0, -1.4, 1.4); ctx.stroke();
      ctx.globalAlpha *= 0.45;
      ctx.beginPath(); ctx.ellipse(0, 0, radius * 0.76, radius * v.waveSquash * 0.76, 0, 0, Math.PI * 2); ctx.stroke();
      if (w.age < v.coreDurationSec) {
        const fade = 1 - w.age / v.coreDurationSec, core = v.coreRadius * w.strength;
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, core);
        glow.addColorStop(0, v.coreColor); glow.addColorStop(0.2, v.sparkColor); glow.addColorStop(1, 'rgba(255,160,70,0)');
        ctx.globalAlpha = fade * 0.65; ctx.fillStyle = glow; ctx.fillRect(-core, -core, core * 2, core * 2);
        ctx.strokeStyle = v.coreColor; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-core, 0); ctx.lineTo(core * 1.5, 0); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
