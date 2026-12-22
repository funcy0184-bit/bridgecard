'use strict';
// =====================================================================
// Web Audio 程序合成音效（免外部音檔：超低頻悶響、真空抽音、蓄力共鳴、破牆、式神、岩柱）
// =====================================================================
class Sfx {
  constructor() {
    this.ctx = null;
    this.vol = 0.72;
    this.mute = false;
    this.live = 0;
    this.last = {};
    this.duck = null;
    this.lastVacuum = null;
  }
  unlock() {
    if (!this.ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      const c = this.ctx;
      this.out = c.createGain();
      this.out.gain.value = this.mute ? 0 : this.vol;
      this.duck = c.createGain();
      this.duck.gain.value = 1;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      this.out.connect(this.duck);
      this.duck.connect(comp);
      comp.connect(c.destination);
      const len = c.sampleRate * 1.5;
      this.nb = c.createBuffer(1, len, c.sampleRate);
      const d = this.nb.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setVol(v) { this.vol = v; if (this.out) this.out.gain.value = this.mute ? 0 : v; }
  setMute(m) { this.mute = m; this.setVol(this.vol); }
  ok(key, gap) {
    if (!this.ctx || this.mute || this.vol <= 0 || this.live > 32 || this.ctx.state !== 'running') return false;
    if (key) {
      const t = this.ctx.currentTime;
      if (this.last[key] && t - this.last[key] < gap) return false;
      this.last[key] = t;
    }
    return true;
  }
  _env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  noise({ dur = 0.2, type = 'lowpass', f0 = 1000, f1 = f0, q = 0.8, gain = 0.4, a = 0.004, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + a + dur);
    const g = c.createGain(); this._env(g, t, a, gain, dur);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
    this.live++; s.onended = () => this.live--;
  }
  tone({ f0 = 200, f1 = f0, dur = 0.2, type = 'sine', gain = 0.3, a = 0.003, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dur);
    const g = c.createGain(); this._env(g, t, a, gain, dur);
    o.connect(g); g.connect(this.out);
    o.start(t); o.stop(t + a + dur + 0.05);
    this.live++; o.onended = () => this.live--;
  }
  whoosh(p = 0.5) {
    if (!this.ok('wh', 0.045)) return;
    this.noise({ dur: 0.09 + p * 0.14, type: 'bandpass', f0: 520 + p * 280, f1: 1900 + p * 1400, q: 1.1, gain: 0.07 + p * 0.12 });
  }
  hit(grade, comboCount = 0) {
    if (!this.ok()) return;
    const p = clamp(grade / 4, 0, 1);
    const pitch = 1 + Math.min(0.28, Math.max(0, comboCount - 1) * 0.025);
    this.tone({ f0: (165 - p * 48) * pitch, f1: 36 * pitch, dur: 0.11 + p * 0.36, gain: 0.34 + p * 0.52 });
    this.noise({ dur: 0.05 + p * 0.24, type: 'lowpass', f0: (2700 - p * 850) * pitch, f1: 170, gain: 0.24 + p * 0.38 });
    if (grade >= 2) this.tone({ f0: 84 * pitch, f1: 28, dur: 0.22 + p * 0.22, type: 'sine', gain: 0.30 + p * 0.30, a: 0.002 });
    if (grade >= 3) this.noise({ dur: 0.65 + p * 0.5, type: 'lowpass', f0: 360, f1: 36, gain: 0.34, a: 0.01 });
  }
  vacuum(sec = 0.1, duckGain = 0.03, releaseDelay = sec) {
    this.lastVacuum = { sec, duckGain, releaseDelay };
    if (!this.ok('vac', 0.08) || !this.duck) return true;
    const c = this.ctx, t = c.currentTime, g = this.duck.gain, fade = 0.008;
    const hold = Math.max(fade, sec), rel = Math.max(hold, releaseDelay);
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.001, g.value), t);
    g.exponentialRampToValueAtTime(Math.max(0.001, duckGain), t + fade);
    g.setValueAtTime(Math.max(0.001, duckGain), t + hold);
    g.exponentialRampToValueAtTime(1, t + rel + 0.02);
    this.tone({ f0: 96, f1: 26, dur: 0.45, type: 'sine', gain: 0.62, a: 0.003, delay: rel });
    this.noise({ dur: 0.28, type: 'lowpass', f0: 540, f1: 45, gain: 0.44, a: 0.004, delay: rel });
    return true;
  }
  chargeHum(u) {
    if (!this.ok('ch', 0.09)) return;
    this.tone({ f0: 105 + u * 480, f1: 140 + u * 540, dur: 0.10, type: 'sawtooth', gain: 0.024 + u * 0.024 });
  }
  chargeCue(u) {
    if (!this.ok('cc', 0.04)) return;
    const hi = u >= 0.74;
    this.tone({ f0: hi ? 1175 : 880, f1: hi ? 1760 : 1320, dur: hi ? 0.19 : 0.13, type: 'triangle', gain: hi ? 0.15 : 0.1 });
    if (u >= 0.99) this.tone({ f0: 2350, f1: 2640, dur: 0.2, type: 'sine', gain: 0.08, delay: 0.015 });
  }
  block(p = 0.5) {
    if (!this.ok()) return;
    this.tone({ f0: 420, f1: 250, dur: 0.08, type: 'square', gain: 0.07 + p * 0.06 });
    this.noise({ dur: 0.08 + p * 0.1, type: 'bandpass', f0: 1400, f1: 500, q: 1.5, gain: 0.16 + p * 0.16 });
  }
  parry() {
    if (!this.ok()) return;
    this.tone({ f0: 1560, f1: 1500, dur: 0.35, type: 'triangle', gain: 0.14 });
    this.tone({ f0: 2340, f1: 2200, dur: 0.28, type: 'sine', gain: 0.09, delay: 0.01 });
    this.tone({ f0: 3120, f1: 2980, dur: 0.2, type: 'sine', gain: 0.05, delay: 0.015 });
    this.noise({ dur: 0.05, type: 'highpass', f0: 4000, gain: 0.15 });
  }
  clash(p = 0.8) {
    if (!this.ok()) return;
    this.tone({ f0: 880, f1: 580, dur: 0.45, type: 'square', gain: 0.07 });
    this.tone({ f0: 1320, f1: 960, dur: 0.40, type: 'triangle', gain: 0.09 });
    this.noise({ dur: 0.28, type: 'bandpass', f0: 4800, f1: 1300, q: 1.8, gain: 0.22 });
    this.hit(clamp(1 + p, 1, 4));
  }
  wallBreak(p = 0.7) {
    if (!this.ok('wb', 0.045)) return;
    const k = clamp(p, 0.2, 1);
    this.noise({ dur: 0.18 + k * 0.22, type: 'bandpass', f0: 1450, f1: 220, q: 0.7, gain: 0.25 + k * 0.25 });
    this.noise({ dur: 0.09 + k * 0.1, type: 'highpass', f0: 2500, f1: 800, gain: 0.15 + k * 0.12 });
    this.tone({ f0: 92, f1: 30, dur: 0.24 + k * 0.16, type: 'sine', gain: 0.24 + k * 0.26 });
  }
  crack(p = 0.4) {
    if (!this.ok('cr', 0.04)) return;
    this.noise({ dur: 0.06 + p * 0.12, type: 'highpass', f0: 2100 - p * 900, f1: 500, gain: 0.09 + p * 0.18 });
    this.tone({ f0: 155, f1: 58, dur: 0.08 + p * 0.09, gain: 0.08 + p * 0.12 });
  }
  rumble(p = 0.6, dur = 1.0) {
    if (!this.ok('ru', 0.22)) return;
    this.noise({ dur, type: 'lowpass', f0: 260, f1: 38, gain: 0.22 + p * 0.34, a: 0.04 });
    this.tone({ f0: 54, f1: 30, dur: dur * 0.85, gain: 0.16 + p * 0.24, a: 0.03 });
  }
  summon(u = 0.5) {
    if (!this.ok('sm', 0.08)) return;
    this.tone({ f0: 260 - u * 90, f1: 540 + u * 220, dur: 0.28 + u * 0.22, type: 'triangle', gain: 0.12 + u * 0.12 });
    this.noise({ dur: 0.22 + u * 0.2, type: 'bandpass', f0: 900, f1: 2400, q: 2.2, gain: 0.12 + u * 0.12 });
  }
  earthRise(u = 0.5) {
    if (!this.ok('er', 0.08)) return;
    this.rumble(0.5 + u * 0.5, 0.45 + u * 0.35);
    this.wallBreak(0.5 + u * 0.5);
  }
  ui() {
    if (!this.ok('ui', 0.04)) return;
    this.tone({ f0: 660, f1: 990, dur: 0.06, type: 'square', gain: 0.045 });
  }
  regenStart() {
    if (!this.ok('rg', 0.25)) return;
    this.tone({ f0: 523.25, f1: 528, dur: 0.18, type: 'sine', gain: 0.042, a: 0.015 });
    this.tone({ f0: 659.25, f1: 664, dur: 0.20, type: 'sine', gain: 0.038, a: 0.015, delay: 0.045 });
    this.tone({ f0: 783.99, f1: 790, dur: 0.24, type: 'triangle', gain: 0.032, a: 0.015, delay: 0.09 });
  }
  overdriveFlow() {
    if (!this.ok('odf', 0.5)) return;
    // 最後 30 秒 OVERDRIVE FLOW：低頻重壓＋高能電湧爬升和弦
    this.tone({ f0: 72, f1: 38, dur: 0.42, type: 'sine', gain: 0.28, a: 0.01 });
    this.tone({ f0: 330, f1: 660, dur: 0.34, type: 'sawtooth', gain: 0.08, a: 0.02, delay: 0.04 });
    this.tone({ f0: 495, f1: 990, dur: 0.38, type: 'triangle', gain: 0.07, a: 0.02, delay: 0.09 });
    this.noise({ dur: 0.26, type: 'bandpass', f0: 700, f1: 2800, q: 1.8, gain: 0.14 });
  }
  noChakra() {
    if (!this.ok('nck', 0.09)) return;
    this.tone({ f0: 175, f1: 92, dur: 0.075, type: 'triangle', gain: 0.09, a: 0.004 });
    this.noise({ dur: 0.055, type: 'lowpass', f0: 420, f1: 160, gain: 0.06 });
  }
  ragdollThud(p = 0.7) {
    if (!this.ok('rag', 0.14)) return;
    const k = clamp(p, 0.35, 1.2);
    this.tone({ f0: 105 * k, f1: 36, dur: 0.14, type: 'sine', gain: 0.22 * k, a: 0.003 });
    this.noise({ dur: 0.11, type: 'lowpass', f0: 520, f1: 160, gain: 0.13 * k });
  }
}
