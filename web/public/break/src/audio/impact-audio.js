import { clamp } from '../world/events.js';

export class ImpactAudio {
  constructor(config) { this.config = config; this.context = null; this.last = -Infinity; }
  async unlock() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return;
    this.context ||= new AudioContext();
    await this.context.resume();
  }
  impact(event) {
    const c = this.context, t = this.config.trackB;
    if (!c || c.state !== 'running' || c.currentTime - this.last < t.audioIntervalSec) return;
    this.last = c.currentTime;
    const strength = clamp((event.baseForce ?? this.config.impact.baseForce) / this.config.impact.baseForce, 0.1, 2);
    const oscillator = c.createOscillator(), gain = c.createGain(), start = c.currentTime, end = start + t.audioDurationSec;
    oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(100 - strength * 18, start);
    oscillator.frequency.exponentialRampToValueAtTime(32, end);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(t.audioVolume * strength, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain); gain.connect(c.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(start); oscillator.stop(end);
  }
  async dispose() { if (this.context) await this.context.close(); this.context = null; }
}
