import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function make() {
  const env = vm.createContext({});
  vm.runInContext("Math.random = () => { throw Error('shared RNG'); }", env);
  vm.runInContext(readFileSync(new URL('../public/break-v2/src/impactVfx.js', import.meta.url), 'utf8'), env);
  return new env.ImpactVfx();
}
function sample(fx) {
  const rects = [];
  fx.drawWorld(
    {
      canvas: { width: 1280, height: 720 },
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      save() {},
      restore() {},
      setTransform() {},
      fillRect(x, y, w, h) {
        expect(this.globalAlpha).toBe(1);
        expect(this.fillStyle).toMatch(/^#[\da-f]{6}$/i);
        expect([x, y, w, h].every(Number.isInteger) && w === h && w > 0).toBe(true);
        rects.push([x, y, w, this.fillStyle]);
      },
    },
    { scale: 1 },
  );
  return rects;
}
it('FX11–32 resolve by ID and key to reproducible opaque pixels', () => {
  const fx = make(),
    list = fx.constructor.effects;
  expect(new Set(list.map((e) => e[1])).size).toBe(22);
  list.forEach(([tag, key], i) => {
    expect(tag).toBe('FX' + (11 + i));
    const frames = [tag, key].map((id) => {
      fx.reset();
      fx.onElement(id, 640, 360);
      fx.update(0.09);
      return sample(fx);
    });
    expect(frames[0].length).toBeGreaterThan(0);
    expect(frames[0]).toEqual(frames[1]);
  });
});
it('bounds overlapping collapses, expires delayed particles and scales down under load', () => {
  const fx = make();
  for (let i = 0; i < 90; i++) {
    fx.onBuildingCollapse({ x0: 20, x1: 440, y0: 30, y1: 480 });
    fx.update(0.04);
    expect(fx.count).toBeLessThanOrEqual(1200);
  }
  expect(new Set(fx.items).size).toBe(1200);
  expect(fx.quality).toBeLessThan(1);
  fx.update(3);
  expect(fx.count).toBe(0);
});
it('keeps light hits sparse and clears on disable', () => {
  const fx = make();
  fx.onHit(50, 80, 1, 0, 1, '#fff');
  expect(fx.count).toBeGreaterThan(0);
  expect(fx.count).toBeLessThanOrEqual(13);
  fx.config.enabled = false;
  fx.update(0.016);
  fx.onElement('bolt', 50, 80);
  expect(fx.count).toBe(0);
});
it('routes all nine signatures and keeps highlights independent of trajectories', () => {
  const fx = make();
  for (const [tag, , , , , , role] of fx.constructor.effects.slice(13)) {
    const render = (enabled) => {
      fx.config.highlights = enabled;
      fx.reset();
      fx.onHit(640, 360, 1, 0, 3, '#ffffff', role);
      fx.update(0.18);
      return sample(fx);
    };
    expect(render(true).length, tag).toBeGreaterThan(render(false).length);
  }
});
