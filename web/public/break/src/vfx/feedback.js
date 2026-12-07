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
    Object.assign(wave, { ...event.position, life: t.particleLife, radius: t.impactRadius * strength, age: 0 });
    for (let i = 0; i < t.particlesPerImpact; i++) {
      const p = this.particles[this.cursor++ % this.particles.length], angle = i * Math.PI * 2 / t.particlesPerImpact;
      Object.assign(p, { ...event.position, vx: event.direction.x * 180 * strength + Math.cos(angle) * 90,
        vy: event.direction.y * 180 * strength + Math.sin(angle) * 90, life: t.particleLife, size: 3 + i % 3 });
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
    // Host renders characters AFTER this pass. Dust never covers a fighter.
    ctx.fillStyle = '#9a9389';
    for (const p of this.particles) if (p.life > 0) {
      ctx.globalAlpha = Math.min(0.25, p.life); ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.strokeStyle = '#d6e3e5'; ctx.lineWidth = 2;
    for (const w of this.waves) if (w.life > 0) {
      ctx.globalAlpha = Math.min(0.45, w.life);
      ctx.beginPath(); ctx.ellipse(w.x, w.y, w.radius * w.age / this.config.trackB.particleLife, w.radius * w.age / this.config.trackB.particleLife * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
