'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 03 音效：Web Audio 當場合成（低頻撞擊、碎裂、玻璃、金屬、隆隆聲）
// =====================================================================
class Sfx {
  constructor() { this.ctx = null; this.vol = 0.7; this.mute = false; this.live = 0; this.last = {}; this.duck = null; this.lastVacuum = null; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx;
      this.out = c.createGain(); this.out.gain.value = this.mute ? 0 : this.vol;
      this.duck = c.createGain(); this.duck.gain.value = 1;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.002;
      this.out.connect(this.duck); this.duck.connect(comp); comp.connect(c.destination);
      const len = c.sampleRate * 1.5; this.nb = c.createBuffer(1, len, c.sampleRate);
      const d = this.nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setVol(v) { this.vol = v; if (this.out) this.out.gain.value = this.mute ? 0 : v; }
  setMute(m) { this.mute = m; this.setVol(this.vol); }
  ok(key, gap) {
    if (!this.ctx || this.mute || this.vol <= 0 || this.live > 30 || this.ctx.state !== 'running') return false;
    if (key) { const t = this.ctx.currentTime; if (this.last[key] && t - this.last[key] < gap) return false; this.last[key] = t; }
    return true;
  }
  _env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  noise({ dur = 0.2, type = 'lowpass', f0 = 1000, f1 = f0, q = 0.8, gain = 0.4, a = 0.004, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + a + dur);
    const g = c.createGain(); this._env(g, t, a, gain, dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
    this.live++; s.onended = () => this.live--;
  }
  tone({ f0 = 200, f1 = f0, dur = 0.2, type = 'sine', gain = 0.3, a = 0.003, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dur);
    const g = c.createGain(); this._env(g, t, a, gain, dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + a + dur + 0.05);
    this.live++; o.onended = () => this.live--;
  }
  _subScale() { return typeof Juice !== 'undefined' && Juice.enabled('audio') ? (Juice.layer('audio').subBassScale ?? 1) : 1; }
  whoosh(p = 0.5) { if (!this.ok('wh', 0.05)) return; this.noise({ dur: 0.1 + p * 0.14, type: 'bandpass', f0: 500 + p * 300, f1: 1800 + p * 1400, q: 1.1, gain: 0.07 + p * 0.12 }); }
  hit(grade) {
    if (!this.ok()) return; const p = clamp(grade / 4, 0, 1), sub = this._subScale();
    this.tone({ f0: 170 - p * 50, f1: 40, dur: 0.1 + p * 0.38, gain: 0.32 + p * 0.5 });
    this.noise({ dur: 0.05 + p * 0.22, type: 'lowpass', f0: 2800 - p * 900, f1: 180, gain: 0.22 + p * 0.38 });
    if (grade <= 1) this.noise({ dur: 0.035, type: 'highpass', f0: 3200, gain: 0.1 });
    if (grade >= 2 && sub > 0) this.tone({ f0: 88, f1: 30, dur: 0.18 + p * 0.22, type: 'sine', gain: (0.28 + p * 0.28) * sub, a: 0.002 });
    if (grade >= 3) this.noise({ dur: 0.7 + p * 0.6, type: 'lowpass', f0: 360, f1: 38, gain: 0.32, a: 0.012 });
  }
  // O4 Layer 4：0.1 秒真空抽音（Audio Vacuum）— 前段瞬間壓低環境製造耳鳴留白，結束瞬間炸出全額超低頻音爆
  vacuum(sec = 0.1, duckGain = 0.03, releaseDelay = sec) {
    if (typeof Juice !== 'undefined' && (!Juice.enabled('audio') || !Juice.layer('audio').vacuumEnabled)) return false;
    this.lastVacuum = { sec, duckGain, releaseDelay };
    if (!this.ok('vac', 0.08) || !this.duck) return true;
    const c = this.ctx, t = c.currentTime, g = this.duck.gain, fade = 0.008;
    const hold = Math.max(fade, sec), rel = Math.max(hold, releaseDelay);
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.001, g.value), t);
    g.exponentialRampToValueAtTime(Math.max(0.001, duckGain), t + fade);
    g.setValueAtTime(Math.max(0.001, duckGain), t + hold);
    g.exponentialRampToValueAtTime(1, t + rel + 0.02);
    const sub = this._subScale();
    if (sub > 0) {
      this.tone({ f0: 96, f1: 26, dur: 0.44, type: 'sine', gain: 0.62 * sub, a: 0.003, delay: rel });
      this.noise({ dur: 0.28, type: 'lowpass', f0: 520, f1: 48, gain: 0.42 * sub, a: 0.004, delay: rel });
    }
    return true;
  }
  // O4 Layer 4：蓄力跨過 0.50／0.80 衝擊波就緒清脆提示音
  chargeCue(level = 0.5) {
    if (!this.ok('ccue', 0.04)) return;
    const hi = level >= 0.79;
    this.tone({ f0: hi ? 1175 : 880, f1: hi ? 1760 : 1320, dur: hi ? 0.18 : 0.13, type: 'triangle', gain: hi ? 0.14 : 0.1 });
    if (hi) this.tone({ f0: 2350, f1: 2640, dur: 0.16, type: 'sine', gain: 0.07, delay: 0.015 });
  }
  // O4 Layer 4：破牆水泥炸裂噪訊
  wallBreak(p = 0.7) {
    if (!this.ok('wb', 0.045)) return;
    const k = clamp(p, 0.2, 1), sub = this._subScale();
    this.noise({ dur: 0.18 + k * 0.2, type: 'bandpass', f0: 1400, f1: 240, q: 0.7, gain: 0.24 + k * 0.24 });
    this.noise({ dur: 0.09 + k * 0.1, type: 'highpass', f0: 2400, f1: 800, gain: 0.14 + k * 0.12 });
    if (sub > 0) this.tone({ f0: 92, f1: 32, dur: 0.22 + k * 0.16, type: 'sine', gain: (0.22 + k * 0.24) * sub });
  }
  block(p = 0.5) { if (!this.ok()) return; this.tone({ f0: 420, f1: 260, dur: 0.08, type: 'square', gain: 0.06 + p * 0.06 }); this.noise({ dur: 0.08 + p * 0.1, type: 'bandpass', f0: 1400, f1: 500, q: 1.5, gain: 0.16 + p * 0.16 }); }
  parry() { if (!this.ok()) return; this.tone({ f0: 1560, f1: 1500, dur: 0.35, type: 'triangle', gain: 0.13 }); this.tone({ f0: 2340, f1: 2200, dur: 0.28, type: 'sine', gain: 0.08, delay: 0.01 }); this.tone({ f0: 3120, f1: 2980, dur: 0.2, type: 'sine', gain: 0.05, delay: 0.015 }); this.noise({ dur: 0.05, type: 'highpass', f0: 4000, gain: 0.15 }); }
  clash(p) {
    if (!this.ok()) return;
    this.tone({ f0: 880, f1: 600, dur: 0.55, type: 'square', gain: 0.06 }); this.tone({ f0: 1320, f1: 980, dur: 0.45, type: 'triangle', gain: 0.08 });
    this.noise({ dur: 0.3, type: 'bandpass', f0: 5200, f1: 1400, q: 2, gain: 0.2 }); this.hit(clamp(1 + p, 1, 4));
  }
  crack(p = 0.5) { if (!this.ok('cr', 0.035)) return; this.noise({ dur: 0.05 + p * 0.14, type: 'highpass', f0: 2000 - p * 1000, f1: 500, gain: 0.1 + p * 0.2 }); this.tone({ f0: 160, f1: 60, dur: 0.08 + p * 0.1, gain: 0.08 + p * 0.12 }); }
  glass() { if (!this.ok('gl', 0.07)) return; this.noise({ dur: 0.2, type: 'highpass', f0: 5200, f1: 3200, gain: 0.13 }); for (let i = 0; i < 3; i++) this.tone({ f0: rnd(2600, 5600), dur: 0.12, type: 'triangle', gain: 0.035, delay: i * 0.035 }); }
  metal() { if (!this.ok('mt', 0.08)) return; this.tone({ f0: 320, f1: 180, dur: 0.25, type: 'square', gain: 0.07 }); this.tone({ f0: 760, f1: 520, dur: 0.3, type: 'triangle', gain: 0.07 }); }
  rumble(p = 0.5, dur = 1.2) { if (!this.ok('ru', 0.25)) return; this.noise({ dur, type: 'lowpass', f0: 280, f1: 40, gain: 0.2 + p * 0.35, a: 0.05 }); this.tone({ f0: 55, f1: 32, dur: dur * 0.8, gain: 0.15 + p * 0.25, a: 0.03 }); }
  charge(level) { if (!this.ok('ch', 0.1)) return; this.tone({ f0: 110 + level * 520, f1: 150 + level * 580, dur: 0.11, type: 'sawtooth', gain: 0.025 + level * 0.02 }); }
  zap() { if (!this.ok('zp', 0.06)) return; for (let i = 0; i < 3; i++) this.noise({ dur: 0.03, type: 'bandpass', f0: rnd(2500, 6000), q: 3, gain: 0.09, delay: i * 0.025 }); }
  power(t) { if (!this.ok()) return; this.tone({ f0: 220, f1: 660, dur: 0.5, type: 'sawtooth', gain: 0.05 }); this.tone({ f0: 330 * (1 + t * 0.12), f1: 990, dur: 0.6, type: 'square', gain: 0.035, delay: 0.05 }); this.noise({ dur: 0.4, type: 'bandpass', f0: 600, f1: 3000, gain: 0.1 }); }
  deny() { if (!this.ok('dn', 0.15)) return; this.tone({ f0: 220, f1: 180, dur: 0.12, type: 'square', gain: 0.05 }); }
  ui() { if (!this.ok('ui', 0.04)) return; this.tone({ f0: 660, f1: 990, dur: 0.06, type: 'square', gain: 0.045 }); }
}
