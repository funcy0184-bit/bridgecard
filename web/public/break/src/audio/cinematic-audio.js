import { clamp } from '../world/events.js';

/** Shared scene mix: route world impact calls through this instance to duck ALL its voices. */
export class CinematicAudio {
  constructor(config) { this.config = config; this.context = null; this.mix = null; this.voices = new Set(); this.last = -Infinity; }
  async unlock() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return;
    if (!this.context) {
      this.context = new AudioContext(); this.mix = this.context.createGain(); this.mix.connect(this.context.destination);
    }
    await this.context.resume();
  }
  tone({ from, to, duration, volume, type = 'sine' }) {
    const c = this.context, t = this.config.sakuga;
    if (!c || c.state !== 'running' || this.voices.size >= t.audioMaxVoices) return;
    const oscillator = c.createOscillator(), gain = c.createGain(), now = c.currentTime;
    oscillator.type = type; oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), now + t.audioFadeSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain); gain.connect(this.mix); this.voices.add(oscillator);
    oscillator.onended = () => { this.voices.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(now); oscillator.stop(now + duration);
  }
  impact(event) {
    const c = this.context, t = this.config.trackB;
    if (!c || c.currentTime - this.last < t.audioIntervalSec) return;
    this.last = c.currentTime;
    const strength = clamp((event.baseForce ?? this.config.impact.baseForce) / this.config.impact.baseForce, 0.1, 2);
    this.tone({ from: this.config.sakuga.audioStartHz, to: this.config.sakuga.audioLowHz,
      duration: t.audioDurationSec, volume: t.audioVolume * strength });
  }
  vacuum() {
    if (!this.context || !this.mix) return;
    const now = this.context.currentTime, t = this.config.sakuga, gain = this.mix.gain;
    gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(t.audioDuckGain, now + t.audioFadeSec);
    gain.setValueAtTime(t.audioDuckGain, now + t.audioVacuumSec);
    gain.linearRampToValueAtTime(1, now + t.audioVacuumSec + t.audioFadeSec);
  }
  release(tier) {
    const t = this.config.sakuga;
    if (this.context && this.mix) {
      const now = this.context.currentTime; this.mix.gain.cancelScheduledValues(now);
      this.mix.gain.setValueAtTime(this.mix.gain.value, now); this.mix.gain.linearRampToValueAtTime(1, now + t.audioFadeSec);
    }
    this.tone({ from: t.audioStartHz, to: t.audioLowHz, duration: t.audioReleaseSec,
      volume: this.config.trackB.audioVolume * (tier === 'finisherMax' ? 1 : 0.75) });
  }
  warning() {
    const t = this.config.sakuga;
    this.tone({ from: t.warningHz, to: t.warningHz / 2, duration: t.warningDurationSec, volume: t.warningVolume, type: 'triangle' });
  }
  async dispose() {
    for (const voice of this.voices) { try { voice.stop(); } catch {} voice.disconnect(); }
    this.voices.clear(); this.mix?.disconnect();
    if (this.context) await this.context.close(); this.context = null; this.mix = null;
  }
}
