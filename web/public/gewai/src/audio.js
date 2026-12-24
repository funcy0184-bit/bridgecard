// 聲音全部用程式合成，沒有音檔。叫聲寫在每隻格靈的 voice；背景音樂照維度的 music 音階慢慢隨機長出來。
let ac = null, out = null, noise = null, music = null, dim = null, last = {}, on = true, nextNote = 0, step = 0;
export function start() {
  if (ac) { if (ac.state === "suspended") ac.resume().catch(() => {}); return; }
  const A = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!A) return;
  ac = new A(); const lim = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = on ? 0.5 : 0; out.connect(lim).connect(ac.destination); music = ac.createGain(); music.gain.value = 0.16; music.connect(out);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
// 環境音：一段雜訊過三種濾波器，變成風、雨、水聲；營火的劈啪和晚上的蟲叫是一顆一顆撒的
let amb = null;
export function ambient(v) {
  if (!ac || !out) return; if (!amb) { amb = {}; for (const [k, type, f, q] of [["wind", "lowpass", 320, 0.6], ["rain", "highpass", 2600, 0.3], ["water", "lowpass", 620, 1.4]]) { const s = ac.createBufferSource(), F = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; s.playbackRate.value = k === "water" ? 0.6 : 1; F.type = type; F.frequency.value = f; F.Q.value = q; g.gain.value = 0; s.connect(F).connect(g).connect(out); s.start(); amb[k] = g; } }
  const t = ac.currentTime, sway = 0.7 + Math.sin(t * 0.4) * 0.3; for (const [k, m] of [["wind", 0.05 * sway], ["rain", 0.07], ["water", 0.06]]) amb[k].gain.setTargetAtTime((v[k] ?? 0) * m, t, 0.8);
  if (Math.random() < (v.fire ?? 0) * 0.6) tone({ wave: "noise", f: 1400 + Math.random() * 2200, to: 500, len: 0.03, vol: 0.09 * v.fire });
  if (Math.random() < (v.bugs ?? 0) * 0.22) { const f = 3600 + Math.random() * 900, p = Math.random() * 1.6 - 0.8; for (let i = 0; i < 4; i++) tone({ wave: "sine", f, t: i * 0.055, len: 0.035, vol: 0.018, pan: p }); }
}
export function mute(m) { on = !m; if (out) out.gain.linearRampToValueAtTime(on ? 0.5 : 0, ac.currentTime + 0.1); }
export function setDim(d) { dim = d; step = 0; }
function tone({ wave = "square", f = 440, to = f, t = 0, len = 0.1, vol = 0.2, pan = 0, dest = out, attack = 0.004 }) {
  if (!ac || !on) return; const at = ac.currentTime + t, g = ac.createGain(), p = ac.createStereoPanner(); let s;
  if (wave === "noise") { s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const q = ac.createBiquadFilter(); q.type = "bandpass"; q.frequency.setValueAtTime(f, at); q.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + len); q.Q.value = 1.2; s.connect(q).connect(g); }
  else { s = ac.createOscillator(); s.type = wave; s.frequency.setValueAtTime(f, at); s.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len); s.connect(g); }
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0008, at + len); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(dest); s.start(at); s.stop(at + len + 0.03);
}
const N = (f, to, len, vol) => ({ wave: "noise", f, to, len, vol }), S = (wave, f, to, len, vol, t = 0) => ({ wave, f, to, len, vol, t });
const BANK = {
  pop: [S("sine", 520, 880, 0.07, 0.2)], sizzle: [N(5200, 2600, 0.28, 0.12)], zap: [S("sawtooth", 1400, 120, 0.12, 0.13), N(4000, 900, 0.1, 0.1)], chime: [S("triangle", 1046, 1046, 0.3, 0.13), S("triangle", 1568, 1568, 0.4, 0.1, 0.09)],
  boing: [S("sine", 180, 520, 0.18, 0.24)], splash: [N(900, 300, 0.22, 0.22), S("sine", 500, 200, 0.1, 0.08)], glitch: [S("square", 90, 1800, 0.05, 0.09), S("square", 1300, 70, 0.06, 0.08, 0.06), N(3000, 500, 0.08, 0.07)], thud: [S("sine", 130, 45, 0.16, 0.4), N(300, 120, 0.08, 0.14)],
  coin: [S("square", 988, 988, 0.07, 0.09), S("square", 1319, 1319, 0.22, 0.09, 0.07)], ding: [S("sine", 1760, 1760, 0.5, 0.15)], whoosh: [N(300, 2400, 0.4, 0.2)], crunch: [N(1800, 700, 0.05, 0.2), N(1500, 500, 0.05, 0.16, 0.07)], wood: [S("sine", 420, 300, 0.09, 0.42), S("triangle", 840, 600, 0.04, 0.12)],
  alarm: [0, 1, 2, 3, 4, 5].map(i => S("square", i % 2 ? 1175 : 1480, i % 2 ? 1175 : 1480, 0.07, 0.07, i * 0.09)), sad: [S("triangle", 392, 330, 0.18, 0.13), S("triangle", 294, 247, 0.32, 0.13, 0.18)],
};
export function play(id, vol = 1, pan = 0) { if (!ac || !BANK[id] || vol < 0.03) return; const now = ac.currentTime; if (now - (last[id] ?? -1) < 0.045) return; last[id] = now; for (const p of BANK[id]) tone({ ...p, len: p.len, vol: p.vol * vol, pan }); }
export function voice(sp, vol = 1, pan = 0, up = 0, pitch = 1) { if (!ac || vol < 0.04) return; const v = sp.voice, now = ac.currentTime, k = `v${sp.id}`; if (now - (last[k] ?? -1) < 0.12) return; last[k] = now; v.shape.forEach((n, i) => { const f = v.base * pitch * 2 ** ((n + up) / 12); tone({ wave: v.wave, f, to: f * 1.03, t: i * v.speed, len: v.speed * 1.3 + 0.03, vol: (v.wave === "square" || v.wave === "sawtooth" ? 0.06 : 0.14) * vol, pan }); }); }
export function tick(dark) { // 背景音樂：先排好接下來半秒的音
  if (!ac || !dim || !on) return; const m = dim.music, beat = 60 / m.bpm / 2; if (nextNote < ac.currentTime) nextNote = ac.currentTime + 0.05;
  while (nextNote < ac.currentTime + 0.4) {
    const r = Math.random(), deg = m.scale[(step * 5 + (r * 3 | 0)) % m.scale.length], f = m.root * 2 ** (deg / 12), t = nextNote - ac.currentTime;
    if (step % 8 === 0) tone({ wave: "sine", f: m.root / 2 * (step % 16 ? 2 ** (m.scale[2] / 12) : 1), t, len: beat * 7, vol: 0.5, dest: music, attack: 0.2 });
    if (r < (dark > 0.4 ? 0.34 : 0.5)) tone({ wave: m.wave, f: f * (step % 3 ? 1 : 2), t, len: beat * 2.2, vol: m.wave === "square" ? 0.1 : 0.34, dest: music, pan: Math.sin(step) * 0.5, attack: 0.02 });
    nextNote += beat; step++;
  }
}
