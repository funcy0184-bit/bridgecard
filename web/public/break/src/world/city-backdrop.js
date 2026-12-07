/** Cached deterministic skyline: no simulation, colliders, or per-frame particle allocation. */
export class CityBackdrop {
  constructor(config) {
    this.config = config;
    const v = config.backdrop;
    this.towers = Array.from({ length: v.towerCount }, (_, i) => ({
      x: i * v.towerGap, width: v.towerWidth + (i % 3) * v.widthVariation,
      height: v.towerHeight + ((i * 7) % 11) * v.heightVariation,
    }));
  }
  draw(ctx, viewport, camera) {
    const v = this.config.backdrop, { width, height } = viewport;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, v.skyTop); sky.addColorStop(1, v.skyBottom);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.fillStyle = v.moonColor; ctx.globalAlpha = v.moonAlpha;
    ctx.beginPath(); ctx.arc(width * v.moonX, height * v.moonY, v.moonRadius, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    const horizon = height * v.horizon + (this.config.trackB.groundY - camera.y) * camera.zoom * v.verticalParallax;
    for (const [layer, color] of v.skylineColors.entries()) {
      const shift = camera.x * v.parallax * (layer + 1), period = this.towers.length * v.towerGap;
      ctx.fillStyle = color;
      for (const tower of this.towers) {
        const x = ((tower.x - shift) % period + period) % period - v.towerGap;
        if (x > width) continue;
        const h = tower.height * (1 + layer * v.layerHeight);
        ctx.fillRect(x, horizon - h, tower.width, h + height);
        ctx.fillRect(x + tower.width * .4, horizon - h - v.antennaHeight, v.antennaWidth, v.antennaHeight);
      }
    }
    ctx.restore();
  }
}
