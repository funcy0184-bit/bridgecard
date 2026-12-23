// 聲音全部即時合成；節奏會跟著速度和連擊一層一層疊上去
import { clamp, rnd } from "./base.js";
const N = n => 55 * Math.pow(2, n / 12); // 以 A1 為 0
const BASS = [0, 0, 12, 0, 0, 7, 0, 10, 0, 0, 12, 0, 3, 0, 5, 7], ROOT = [0, 0, -4, -2], ARP = [24, 27, 31, 34, 36, 34, 31, 27];
export class Sound {
  constructor() { this.last = {}; this.mute = false; this.vol = .7; this.level = 0; this.step = 0; }
  start() {
    if (this.c) { if (this.c.state === "suspended") this.c.resume().catch(() => {}); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.c = new AC(), comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6; comp.release.value = .16; this.m = c.createGain(); this.m.connect(comp); comp.connect(c.destination); this.mu = c.createGain(); this.mu.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 900; this.mu.connect(this.lp).connect(this.m);
      const n = this.nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const w = c.createBufferSource(); this.wf = c.createBiquadFilter(); this.wg = c.createGain(); w.buffer = n; w.loop = true; this.wf.type = "bandpass"; this.wf.Q.value = .7; this.wf.frequency.value = 400; this.wg.gain.value = 0; w.connect(this.wf).connect(this.wg).connect(this.m); w.start(); // 風聲
      this.next = c.currentTime + .1; this.set(); c.resume?.().catch(() => {});
    } catch { this.c = null; }
  }
  set() { if (this.c) this.m.gain.setTargetAtTime(this.mute || this.paused ? 0 : this.vol, this.c.currentTime, .03); }
  ok(k, gap = .04) { if (!this.c || this.mute || this.c.state !== "running") return false; const t = this.c.currentTime; if (t - (this.last[k] ?? -9) < gap) return false; this.last[k] = t; return true; }
  noise(dur, type, f0, f1, v, q = .8, at = 0, to = this.m) { const c = this.c, t = (at > 1 ? at : c.currentTime + at), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(to); s.start(t, rnd(.8)); s.stop(t + dur + .02); }
  tone(dur, type, f0, f1, v, at = 0, to = this.m) { const c = this.c, t = (at > 1 ? at : c.currentTime + at), o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + .02); }
  shoot() { if (!this.ok("s")) return; this.noise(.12, "bandpass", 2800, 900, .26, 1.6); for (let i = 0; i < 4; i++) this.tone(.03, "square", rnd(1500, 2500), 1100, .045, i * .018); }
  hook() { if (!this.ok("h")) return; for (const f of [1270, 1910, 2830]) this.tone(.22, "triangle", f * rnd(.96, 1.04), f * .97, .08); this.tone(.12, "sine", 190, 60, .5); }
  perfect(n) { if (!this.ok("p")) return; const k = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24][Math.min(10, n - 1)]; this.tone(.34, "triangle", N(36 + k), N(36 + k), .2); this.tone(.4, "sine", N(43 + k), N(43 + k), .13, .05); this.tone(.5, "sine", N(48 + k), N(48 + k), .1, .1); this.noise(.3, "bandpass", 700, 2600, .3, 1.1); }
  let() { if (this.ok("l")) this.noise(.2, "bandpass", 1100, 300, .26, 1.2); }
  hop() { if (this.ok("j")) this.tone(.12, "sine", 230, 430, .13); }
  land(k) { if (this.ok("d")) { this.tone(.1, "sine", 120, 44, .5 * k); this.noise(.08, "lowpass", 800, 150, .4 * k); } }
  foot(k) { if (this.ok("f", .06)) this.noise(.035, "lowpass", 900, 260, .1 + k * .06, 1); }
  orb(n) { if (this.ok("o", .03)) { const k = [0, 3, 5, 7, 10][n % 5] + 12 * ((n / 5 | 0) % 2); this.tone(.09, "square", N(48 + k), N(48 + k), .035); } }
  kick(big) { if (!this.ok("k")) return; this.tone(big ? .3 : .16, "sine", 190, 34, big ? 1 : .7); this.noise(big ? .2 : .1, "lowpass", 2400, 180, .5, .7); if (big) this.noise(.4, "lowpass", 900, 70, .5); }
  boom() { if (!this.ok("b")) return; this.tone(.7, "sine", 120, 22, 1); this.noise(.8, "lowpass", 2600, 60, .9, .5); }
  bonk() { if (this.ok("n", .15)) { this.tone(.16, "square", 150, 50, .2); this.noise(.12, "lowpass", 700, 120, .5); } }
  save() { if (this.ok("v")) for (let i = 0; i < 5; i++) this.tone(.3, "triangle", N(36 + [0, 3, 7, 12, 15][i]), N(36 + [0, 3, 7, 12, 15][i]), .14, i * .06); }
  die() { if (this.ok("x")) { this.tone(.9, "sawtooth", 220, 40, .16); this.noise(.6, "lowpass", 1200, 60, .4); } }
  // 每格呼叫：k＝速度 0～1，n＝連擊，on＝正在跑
  update(k, n, on, air) {
    const c = this.c; if (!c || c.state !== "running") return; const t = c.currentTime; this.level += ((on ? clamp(.25 + k * .6 + Math.min(n, 6) * .06, 0, 1) : .12) - this.level) * .02;
    this.wg.gain.setTargetAtTime(on ? k * k * (air ? .32 : .16) : 0, t, .08); this.wf.frequency.setTargetAtTime(300 + k * 1500, t, .08); this.mu.gain.setTargetAtTime(on ? .5 : .28, t, .2); this.lp.frequency.setTargetAtTime(on ? 500 + this.level ** 2 * 9000 : 420, t, .12);
    if (this.next < t - .3) this.next = t + .05; const s16 = 60 / 142 / 4; while (this.next < t + .12) { this.beat(this.step++, this.next, s16); this.next += s16; }
  }
  beat(i, t, d) {
    if (this.mute) return; const L = this.level, b = i % 16, root = ROOT[(i >> 5) % 4], to = this.mu;
    if (b % 4 === 0) this.tone(.16, "sine", 130, 38, .95, t, to); if (b % 8 === 4 && L > .3) this.noise(.13, "bandpass", 1700, 900, .5, .8, t, to); if (b % 2 === 0 ? L > .38 : L > .7) this.noise(b % 4 === 2 ? .06 : .03, "highpass", 7500, 6500, b % 4 === 2 ? .22 : .12, .7, t, to);
    if (L > .18 && (b % 2 === 0 || L > .55)) this.tone(d * 1.7, "sawtooth", N(BASS[b] + root), N(BASS[b] + root), .3, t, to); if (L > .6) this.tone(d * 1.4, "square", N(ARP[(i + (i >> 4)) % 8] + root), N(ARP[(i + (i >> 4)) % 8] + root), .055 + (L - .6) * .1, t, to);
    if (b === 0 && (i >> 4) % 2 === 0) for (const q of [12, 15, 19]) this.tone(d * 28, "triangle", N(q + root), N(q + root), .07, t, to);
  }
}
