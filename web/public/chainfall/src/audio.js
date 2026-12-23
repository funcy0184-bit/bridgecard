// 音效：全部用 Web Audio 即時合成，速度和力量會影響音高與音量。
import { G, clamp, rnd } from "./ctx.js";
import { T } from "./tuning.js";
export class AudioSystem {
  constructor() { this.last = {}; }
  start() { // 要等第一次操作才能出聲
    if (this.c) { if (this.c.state === "suspended") this.c.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.c = new AC(), comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6; comp.release.value = .16;
      this.m = c.createGain(); this.m.connect(comp); comp.connect(c.destination);
      const n = this.nb = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // 熔爐的低鳴
      const o = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); o.buffer = n; o.loop = true; f.type = "lowpass"; f.frequency.value = 120; g.gain.value = .11; o.connect(f).connect(g).connect(this.m); o.start();
      const h = c.createOscillator(), hg = c.createGain(); h.type = "sine"; h.frequency.value = 46; hg.gain.value = .05; h.connect(hg).connect(this.m); h.start();
      this.vol(); c.resume?.().catch(() => {});
    } catch { this.c = null; }
  }
  vol() { if (this.c) this.m.gain.setTargetAtTime(T.mute || G.paused ? 0 : T.volume, this.c.currentTime, .03); }
  ok(k, gap) { if (!this.c || T.mute || this.c.state !== "running") return false; const t = this.c.currentTime; if (t - (this.win ?? -1) > .05) { this.win = t; this.cnt = 0; } if (++this.cnt > 7) return false; /* 50ms 內最多 7 個聲音 */ if (t - (this.last[k] ?? -9) < gap) return false; this.last[k] = t; return true; }
  out(g, x) { if (x !== undefined && this.c.createStereoPanner) { const p = this.c.createStereoPanner(); p.pan.value = clamp((x - G.cam.x) / 800, -.8, .8); g.connect(p).connect(this.m); } else g.connect(this.m); }
  noise(dur, type, f0, f1, v, q = .8, x, at = 0) {
    const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; s.playbackRate.value = rnd(.85, 1.15);
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g); this.out(g, x); s.start(t, rnd(1)); s.stop(t + dur + .02);
  }
  tone(dur, type, f0, f1, v, x, at = 0) {
    const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g); this.out(g, x); o.start(t); o.stop(t + dur + .02);
  }
  thud(k, x) { if (!this.ok("thud" + (k > .7), .045)) return; this.tone(.1 + k * .24, "sine", 150 + k * 40, 34, .5 + k * .5, x); this.noise(.07 + k * .1, "lowpass", 1500 + k * 1400, 180, .28 + k * .4, .7, x); if (k > .8) this.tone(.42, "triangle", 74, 24, .55, x); }
  boom(k, x) { if (!this.ok("boom", .05)) return; this.tone(.8, "sine", 120, 22, 1, x); this.noise(.9, "lowpass", 2600, 60, .95, .5, x); this.noise(.2, "highpass", 1800, 700, .3, .5, x); }
  crack(k, x) { if (!this.ok("crack", .05)) return; this.noise(.09, "bandpass", 1900, 500, .5 * k, 1.2, x); this.noise(.3 * k + .1, "lowpass", 900, 90, .5 * k, .8, x, .02); }
  rubble(k, x) { if (!this.ok("rubble", .06)) return; this.noise(.35 + k * .4, "lowpass", 700, 70, .6 * k, .8, x); this.tone(.3, "sine", 80, 26, .55 * k, x); }
  pebble(k, x) { if (this.ok("pebble", .07)) this.noise(.05, "bandpass", rnd(900, 2100), 500, .14 * k, 2, x); }
  creak(x) { if (!this.ok("creak", .3)) return; this.tone(.7, "sawtooth", 92, 58, .11, x); this.tone(.5, "sawtooth", 137, 80, .07, x, .12); this.noise(.8, "lowpass", 380, 90, .4, 1, x); }
  glass(x) { if (!this.ok("glass", .08)) return; for (let i = 0; i < 4; i++) this.tone(.16, "triangle", rnd(2200, 4600), 1800, .06, x, i * .025); this.noise(.12, "highpass", 4200, 2600, .16, .6, x); }
  wood(k, x) { if (!this.ok("wood", .05)) return; this.noise(.1, "bandpass", 850, 260, .5 * k, 2.4, x); this.tone(.09, "square", 210, 90, .13 * k, x); }
  metal(k, x) { if (!this.ok("metal", .05)) return; for (const f of [1270, 1910, 2830]) this.tone(.12 + k * .3, "triangle", f * rnd(.95, 1.05), f * .97, .1 * k, x); this.noise(.04, "highpass", 3200, 2000, .2 * k, .7, x); }
  sizzle(x) { if (this.ok("siz", .1)) this.noise(.7, "highpass", 3600, 1400, .28, .6, x); }
  kill(x) { if (this.ok("kill", .06)) { this.tone(.22, "square", 340, 70, .13, x); this.noise(.14, "bandpass", 1300, 300, .25, 1, x); } }
  whoosh(k) { if (this.ok("wh", .06)) this.noise(.16 + k * .16, "bandpass", 500 + k * 900, 260, .22 + k * .32, 1.4); }
  swing(k, x, m = 1) { if (!this.ok("sw", .05)) return; const f = 1 / Math.pow(Math.max(1, m), .35); this.noise(.2, "bandpass", (240 + k * 760) * f, (170 + k * 240) * f, .12 + k * .42, 1.7, x); if (m > 2) this.tone(.16, "sine", 90 * f + 20, 40, .2 * k, x); }
  charge(n) { if (this.ok("cg", .05)) { this.tone(.22, "triangle", 260 * (1 + n * .32), 420 * (1 + n * .32), .16); this.tone(.3, "sine", 65 * n, 110 * n, .2); } }
  whip() { if (this.ok("wp", .1)) { this.noise(.06, "highpass", 3800, 1600, .5, .8); this.noise(.2, "bandpass", 1400, 260, .5, 1.2); this.tone(.12, "sine", 170, 50, .5); } }
  chainShot() { if (!this.ok("cs", .04)) return; this.noise(.14, "bandpass", 2600, 900, .28, 1.6); for (let i = 0; i < 5; i++) this.tone(.035, "square", rnd(1500, 2500), 1100, .05, undefined, i * .022); }
  chainHit() { if (!this.ok("ch", .04)) return; this.metal(.8); this.tone(.12, "sine", 190, 60, .55); }
  jump(n) { if (this.ok("j", .04)) { this.tone(.13, "sine", n > 1 ? 330 : 220, n > 1 ? 620 : 430, .13); this.noise(.08, "bandpass", 900, 500, .1, 1); } }
  dash() { if (this.ok("d", .05)) { this.noise(.2, "bandpass", 1500, 320, .42, 1); this.tone(.12, "sine", 170, 60, .3); } }
  land(k) { if (this.ok("l", .06)) { this.tone(.1, "sine", 120, 44, .45 * k); this.noise(.08, "lowpass", 700, 150, .4 * k); } }
  hurt() { if (this.ok("h", .1)) { this.tone(.18, "sawtooth", 230, 70, .22); this.noise(.1, "lowpass", 1300, 300, .4); } }
  thrust(k) { if (this.ok("t", .03)) { this.noise(.11 + k * .06, "bandpass", 2200, 700, .3 + k * .15, 1.4); this.tone(.07, "triangle", 760, 240, .13); } }
  stab() { if (this.ok("st", .03)) { this.noise(.09, "lowpass", 2400, 260, .55); this.tone(.1, "sine", 240, 70, .5); } }
  lunge(k) { if (this.ok("lu", .05)) { this.noise(.32, "bandpass", 1900, 260, .55, .9); this.tone(.28, "sawtooth", 130, 50, .22 * k); } }
  cannon() { if (this.ok("ca", .06)) { this.tone(.34, "sine", 210, 28, 1); this.noise(.26, "lowpass", 3400, 160, .75, .6); this.metal(1); } }
  full() { if (this.ok("fu", .1)) { this.tone(.2, "triangle", 880, 1320, .16); this.tone(.24, "sine", 1320, 1760, .1, undefined, .05); } }
  pop(n) { if (this.ok("pop", .05)) this.tone(.1, "triangle", 420 * Math.pow(1.09, Math.min(n, 14)), 640 * Math.pow(1.09, Math.min(n, 14)), .13); }
}
