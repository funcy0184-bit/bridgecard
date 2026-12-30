// 《裂地亂鬥》音效：WebAudio 即時合成（沒有音檔、不會 404），第一次點畫面才開聲音（瀏覽器規定）
export class Sfx {
  constructor() { this.ctx = null; this.on = localStorage.getItem("rift.mute") !== "1"; this.last = {}; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    this.ctx = new A(); this.master = this.ctx.createGain(); this.master.gain.value = this.on ? .55 : 0; this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  toggle() { this.on = !this.on; localStorage.setItem("rift.mute", this.on ? "0" : "1"); if (this.master) this.master.gain.value = this.on ? .55 : 0; return this.on; }
  tone(f0, f1, dur, type = "sine", vol = .3, at = 0) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .02);
  }
  hiss(dur, freq, vol = .3, q = 1, at = 0, sweep = 0) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur); f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  }
  play(name, k = 1) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime; if (this.last[name] && now - this.last[name] < .03) return; this.last[name] = now;   // 同一種聲音太密就略過
    switch (name) {
      case "swing": this.hiss(.09, 1800, .12, 1.2, 0, 700); break;
      case "hit": this.tone(160 + 90 * k, 50, .14 + .08 * k, "sine", .45 + .2 * k); this.hiss(.07 + .05 * k, 2200, .3, .8); break;
      case "heavy": this.tone(90, 30, .35, "sine", .7); this.hiss(.25, 900, .45, .6, 0, 200); break;
      case "parry": this.tone(1500, 1400, .35, "triangle", .3); this.tone(2250, 2100, .25, "sine", .16); break;
      case "block": this.tone(420, 300, .08, "square", .12); break;
      case "boom": this.tone(70, 25, .6, "sine", .7); this.hiss(.5, 500, .5, .5, 0, 90); break;
      case "pop": this.hiss(.18, 1200, .25, .7, 0, 300); break;
      case "zap": this.tone(900, 120, .16, "sawtooth", .12); this.hiss(.12, 4000, .2, 2); break;
      case "ice": this.tone(2400, 1200, .12, "triangle", .15); break;
      case "tile": this.hiss(.12, 600 + Math.random() * 400, .22, 1.5); break;
      case "jump": this.tone(300, 520, .1, "triangle", .12); break;
      case "dash": this.hiss(.14, 1200, .18, 1, 0, 3000); break;
      case "charge": this.tone(180, 360, .6, "sawtooth", .05); break;
      case "full": this.tone(880, 880, .18, "triangle", .2); this.tone(1320, 1320, .22, "triangle", .14, .06); break;
      case "burst": this.tone(220, 60, .3, "sine", .5); this.hiss(.3, 800, .35, .6, 0, 2400); break;
      case "deny": this.tone(140, 110, .14, "square", .1); break;
      case "ult": for (let i = 0; i < 4; i++) this.tone(220 * [1, 1.25, 1.5, 2][i], 220 * [1, 1.25, 1.5, 2][i] * 1.02, .5, "sawtooth", .07, i * .07); this.hiss(.8, 300, .3, .4, 0, 3000); break;
      case "ko": this.tone(110, 30, 1, "sine", .8); this.hiss(.9, 700, .5, .4, 0, 80); this.tone(880, 220, .8, "triangle", .15, .1); break;
      case "chase": this.hiss(.1, 3000, .22, 1, 0, 6000); break;
      case "go": this.tone(523, 523, .12, "square", .12); this.tone(784, 784, .25, "square", .12, .12); break;
      case "tick": this.tone(660, 660, .08, "square", .08); break;
      case "ui": this.tone(700, 900, .06, "triangle", .1); break;
    }
  }
}
