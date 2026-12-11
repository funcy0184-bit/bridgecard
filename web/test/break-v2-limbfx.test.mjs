import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const SRC = new URL('../public/break-v2/src/limbRegenFX.js', import.meta.url);
// web/ 是 "type":"module"，.js 不能直接 require；照一般 <script> 的方式執行原始碼（module 參數模擬 CommonJS）
const cjs = { exports: {} };
new Function('module', readFileSync(SRC, 'utf8'))(cjs);
const { OverdriveLimbFX } = cjs.exports;

// 什麼都不做的 2D context：render 只要不丟錯就好
const noopCtx = () => new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : () => {}),
  set: (t, k, v) => { t[k] = v; return true; },
});
const run = (fx, sec, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) fx.update(dt); };

describe('OverdriveLimbFX（獨立外掛：斷肢、濺射、再生）', () => {
  it('同時支援 CommonJS 與一般 <script> 全域，且沒有 export 關鍵字（break-v2 全是一般 script）', () => {
    const src = readFileSync(SRC, 'utf8');
    expect(typeof OverdriveLimbFX).toBe('function');
    expect(globalThis.OverdriveLimbFX).toBe(OverdriveLimbFX);
    expect(/^\s*export\s/m.test(src)).toBe(false);
    expect(src).toContain('5 行極簡串接小抄');
  });

  it('斷肢落地會彈跳後靜止，躺 6 秒才化灰，化灰結束就消失', () => {
    const fx = new OverdriveLimbFX({ groundY: 400 });
    const L = fx.spawnSeveredLimb({ x: 100, y: 300, vx: 300, vy: -500, limbType: 'arm', color: '#ff0000', facing: 1 });
    run(fx, 2.5);
    expect(L.state).toBe('rest');
    expect(L.bounces).toBeGreaterThanOrEqual(1);
    expect(L.y + L.thick / 2).toBeLessThanOrEqual(400 + 0.001);
    run(fx, 5.0);           // 累計躺地 < 6 秒（落地時間 < 2.5 秒）
    expect(fx.limbs).toContain(L);
    run(fx, 2.0);
    expect(L.state === 'ash' || !fx.limbs.includes(L)).toBe(true);
    run(fx, 1.0);
    expect(fx.limbs.length).toBe(0);
  });

  it('接 solidAt 會撞建築：落在屋頂上、撞到牆會反彈', () => {
    const roof = (x, y) => x >= 300 && x <= 400 && y >= 200;
    const fx = new OverdriveLimbFX({ groundY: 500, solidAt: roof });
    const a = fx.spawnSeveredLimb({ x: 350, y: 100, vx: 0, vy: 0, limbType: 'leg' });
    const b = fx.spawnSeveredLimb({ x: 250, y: 420, vx: 600, vy: -50, limbType: 'arm' });
    run(fx, 3);
    expect(a.state).toBe('rest');
    expect(a.y).toBeLessThan(200);
    expect(b.x).toBeLessThan(300);   // 被牆彈回，不會穿進建築
  });

  it('上限保護：斷肢 8、粒子 180、閃光 6', () => {
    const fx = new OverdriveLimbFX({ groundY: 400 });
    for (let i = 0; i < 40; i++) {
      fx.spawnSeveredLimb({ x: i * 10, y: 100, vx: 50, vy: -300, limbType: i % 2 ? 'arm' : 'leg' });
      fx.spawnRegenBurst(200, 200, '#00ffff');
      fx.update(1 / 60);
      const c = fx.counts();
      expect(c.limbs).toBeLessThanOrEqual(8);
      expect(c.particles).toBeLessThanOrEqual(180);
      expect(c.flashes).toBeLessThanOrEqual(6);
    }
  });

  it('render 兩種風格都不丟錯；reset 清空一切', () => {
    for (const mode of ['crimson_gore', 'manga_ink']) {
      const fx = new OverdriveLimbFX({ groundY: 400, styleMode: mode });
      fx.spawnSeveredLimb({ x: 100, y: 200, vx: 200, vy: -400, limbType: 'arm', color: '#123456', facing: -1 });
      fx.spawnRegenBurst(100, 300);
      for (let i = 0; i < 90; i++) { fx.update(1 / 60); fx.render(noopCtx()); }
      run(fx, 7); fx.render(noopCtx());  // 化灰階段也畫一次
      fx.reset();
      expect(fx.counts()).toEqual({ limbs: 0, particles: 0, stains: 0, flashes: 0 });
    }
    const fx = new OverdriveLimbFX({ styleMode: 'not-a-style' });
    expect(fx.opts.styleMode).toBe('crimson_gore');
    expect(fx.setStyle('manga_ink')).toBe('manga_ink');
  });

  it('沒有 AudioContext 的環境（Node／被擋）呼叫音效 API 會安靜略過', () => {
    const fx = new OverdriveLimbFX();
    expect(() => {
      fx.playDismember();
      fx.playRegenLoop(0.5);
      fx.playRegenComplete();
      fx.stopRegenLoop();
      fx.setVolume(0.3);
      fx.setMuted(true);
    }).not.toThrow();
  });

  it('純裝飾：模組不碰任何遊戲物件（只吃座標數字）', () => {
    const src = readFileSync(SRC, 'utf8');
    const body = src.split('5 行極簡串接小抄')[0];
    for (const banned of [/\bfighters\b/, /\.hp\b/, /takeHit/, /applyDamage|\.damage\(/, /\bworld\./, /\bBTL2?\b/]) {
      expect(banned.test(body), String(banned)).toBe(false);
    }
  });
});
