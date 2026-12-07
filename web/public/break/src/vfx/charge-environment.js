/** Fixed-count ground cracks and pressure rings, always drawn below actor silhouettes. */
export class ChargeEnvironmentVfx {
  constructor(config) { this.config = config; }
  draw(ctx, fields, time) {
    const c = this.config.chargeVisual;
    ctx.save();
    for (const field of fields.values()) {
      const level = field.chargeLevel, momentum = field.battleMomentum;
      const radius = this.config.trackB.chargeRadius * level;
      const grounded = Math.min(level, momentum);
      ctx.translate(field.position.x, field.position.y);
      ctx.strokeStyle = c.dustColor; ctx.lineWidth = c.lineWidth;
      for (let i = 0; i < c.ringCount; i++) {
        const age = (time * c.pulseHz + i / c.ringCount) % 1;
        ctx.globalAlpha = c.dustAlpha * level * (1 - age);
        ctx.beginPath(); ctx.ellipse(0, 0, Math.max(1, radius * age), Math.max(1, radius * age * c.groundSquash), 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (level >= this.config.trackB.lowRatio) {
        ctx.strokeStyle = c.crackColor; ctx.globalAlpha = c.crackAlpha * level;
        for (let i = 0; i < c.crackCount; i++) {
          const angle = i / c.crackCount * Math.PI * 2, length = radius * (c.minimumCrack + grounded * (1 - c.minimumCrack));
          ctx.beginPath(); ctx.moveTo(Math.cos(angle) * c.coreGap, Math.sin(angle) * c.coreGap * c.groundSquash);
          for (let segment = 1; segment <= c.crackSegments; segment++) {
            const distance = length * segment / c.crackSegments;
            const bend = Math.sin(i * c.branchSeed + segment) * c.crackBend;
            ctx.lineTo(Math.cos(angle) * distance + bend, Math.sin(angle) * distance * c.groundSquash + bend);
          }
          ctx.stroke();
        }
      }
      ctx.translate(-field.position.x, -field.position.y);
    }
    ctx.restore();
  }
}
