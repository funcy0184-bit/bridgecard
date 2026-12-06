import { clamp } from '../world/events.js';

export class Camera {
  constructor(config) { this.config = config; this.x = 0; this.y = 0; this.zoom = 1; this.shakeX = 0; this.shakeY = 0; this.time = 0; }
  impact(event) {
    const t = this.config.trackB, force = event.baseForce ?? this.config.impact.baseForce;
    const amplitude = clamp(force / this.config.impact.baseForce, 0, 2) * this.config.impact.cameraShake * t.cameraShakePixels;
    this.shakeX = clamp(this.shakeX + event.direction.x * amplitude, -t.cameraShakePixels * 2, t.cameraShakePixels * 2);
    this.shakeY = clamp(this.shakeY + event.direction.y * amplitude, -t.cameraShakePixels * 2, t.cameraShakePixels * 2);
  }
  update(dt, actors, width, height) {
    this.time += dt;
    const t = this.config.trackB, points = actors.length ? actors : [{ x: this.x, y: this.y, w: 0, h: 0 }];
    const left = Math.min(...points.map(a => a.x)), right = Math.max(...points.map(a => a.x + a.w));
    const top = Math.min(...points.map(a => a.y)), bottom = Math.max(...points.map(a => a.y + a.h));
    const fastest = points.reduce((best, a) => Math.hypot(a.vx || 0, a.vy || 0) > Math.hypot(best.vx || 0, best.vy || 0) ? a : best);
    const lookX = clamp((fastest.vx || 0) * t.cameraLeadSec, -t.cameraLeadMax, t.cameraLeadMax);
    const lookY = clamp((fastest.vy || 0) * t.cameraLeadSec, -t.cameraLeadMax, t.cameraLeadMax);
    const follow = 1 - Math.exp(-dt * t.cameraFollow);
    this.x += ((left + right) / 2 + lookX - this.x) * follow;
    this.y += ((top + bottom) / 2 + lookY - this.y) * follow;
    const targetZoom = clamp(Math.min(width / (right - left + t.cameraPad * 2), height / (bottom - top + t.cameraPad * 2)), t.cameraMinZoom, t.cameraMaxZoom);
    this.zoom += (targetZoom - this.zoom) * (1 - Math.exp(-dt * t.cameraZoomFollow));
    this.shakeX *= Math.exp(-dt * t.cameraShakeDecay); this.shakeY *= Math.exp(-dt * t.cameraShakeDecay);
  }
  view(width, height) { return { x: this.x - width / this.zoom / 2, y: this.y - height / this.zoom / 2, w: width / this.zoom, h: height / this.zoom }; }
  transform(ctx, width, height) {
    ctx.translate(width / 2 + this.shakeX * Math.sin(this.time * 70), height / 2 + this.shakeY * Math.sin(this.time * 80));
    ctx.scale(this.zoom, this.zoom); ctx.translate(-this.x, -this.y);
  }
}
