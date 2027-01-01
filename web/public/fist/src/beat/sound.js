// beat/sound.js — 節奏對決的即時合成音效（沒有音檔）。第一次觸控才解鎖（手機瀏覽器規定）
export class Sound {
  constructor() { this.ctx = null; this.muted = localStorage.getItem("fist.beat.mute") === "1"; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 0.5, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
  }
  setMute(m) { this.muted = m; localStorage.setItem("fist.beat.mute", m ? "1" : "0"); }
  get ok() { return this.ctx && !this.muted; }
  noise(t, dur, f, q, vol, type = "bandpass", f2) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.02);
  }
  tone(t, dur, f0, f1, vol, type = "sine") {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  play(name, hot = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case "clap": this.noise(t, 0.07, 1400 + hot * 600, 1.2, 0.9); this.noise(t + 0.008, 0.05, 2400, 2, 0.4); break;
      case "go": this.noise(t, 0.09, 1800, 1, 1); this.tone(t, 0.16, 150 + hot * 80, 60, 0.7, "triangle"); this.tone(t, 0.08, 880 + hot * 440, 660, 0.18, "square"); break;
      case "pick": this.tone(t, 0.05, 660, 900, 0.12, "triangle"); break;
      case "dash": this.noise(t, 0.12, 600, 0.8, 0.35, "bandpass", 3200); break;
      case "hit": this.noise(t, 0.12, 900, 0.7, 0.9); this.tone(t, 0.18, 220, 55, 0.8); break;
      case "break": this.noise(t, 0.3, 500, 0.5, 1); this.tone(t, 0.45, 140, 35, 1, "sawtooth"); this.tone(t + 0.02, 0.3, 880, 220, 0.25, "square"); break;
      case "clash": this.tone(t, 0.25, 1320, 1250, 0.25, "square"); this.tone(t, 0.3, 1980, 1900, 0.15, "square"); this.noise(t, 0.1, 3000, 1, 0.6); break;
      case "land": this.tone(t, 0.12, 120, 50, 0.5); this.noise(t, 0.08, 400, 0.6, 0.3); break;
      case "miss": this.tone(t, 0.25, 300, 120, 0.3, "triangle"); break;
      case "win": [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.09, 0.22, f, f, 0.22, "square")); break;
      case "lose": [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.14, 0.26, f, f * 0.98, 0.2, "triangle")); break;
      // ⚔️ 拼刀
      case "slash": this.noise(t, 0.07, 5200, 1.4, 0.55, "bandpass", 1800); this.tone(t, 0.09, 2400 + Math.random() * 600, 1400, 0.08, "square"); break;
      case "lock": this.noise(t, 0.35, 2600, 3, 0.5, "bandpass", 900); this.tone(t, 0.4, 1560, 1500, 0.16, "square"); this.tone(t, 0.5, 98, 60, 0.6, "triangle"); break;
      case "cutbeat": this.tone(t, 0.16, 110 + hot * 40, 48, 0.9, "sine"); this.noise(t, 0.05, 300, 0.7, 0.5); break;
      case "cut": this.noise(t, 0.08, 4200, 1.2, 0.7, "bandpass", 1400); this.noise(t + 0.02, 0.1, 800, 0.7, 0.6); this.tone(t, 0.12, 200, 70, 0.6); break;
      case "finisher": this.noise(t, 0.35, 400, 0.6, 0.6, "bandpass", 6000); this.tone(t, 0.35, 180, 900, 0.18, "sawtooth"); break;
      case "ui": this.tone(t, 0.05, 520, 700, 0.12, "triangle"); break;
    }
  }
}
