'use strict';
// =====================================================================
// 打擊爽感集中設定 JUICE_CONFIG（V4.3 OVERDRIVE IMPACT）
//   數值來源：主調校檔 v44-master-tuning.json 的 trackA.juice 區段；開局時深拷貝一份到 JUICE_CONFIG（可變，F2 調參面板直接改它）
//   震動白名單：只有這幾種會震（其他一律 0，只留頓幀與微推鏡）
//     charge＝蓄力重擊命中／蓄力打建築／滿蓄終結；wall＝被打飛撞牆／撞地速度 ≥ wallShakeMinSpeed；collapse＝建築貫穿、倒塌
// 載入：一般 <script>（全域多出 JUICE_CONFIG、Juice）；在 tuning.js 之後
// =====================================================================
const JUICE_CONFIG = {};
const Juice = {
  KINDS: ['charge', 'wall', 'collapse'],
  LAYERS: {
    camera: { bool: ['enabled', 'lookAheadEnabled', 'microZoomEnabled'], num: ['directionalKickPx', 'directionalKickDecay', 'lookAheadSec', 'lookAheadMaxX', 'lookAheadMaxY', 'microZoomHeavy', 'microZoomFull', 'microZoomSec'] },
    hitstop: { bool: ['enabled', 'postSlowEnabled'], num: ['jitterScale', 'jitterHz', 'postSlowMinFrames', 'postSlowScale', 'postSlowSec'] },
    impactFrame: { bool: ['enabled'], num: ['minFrames', 'frames', 'speedLinePower'] },
    audio: { bool: ['enabled', 'vacuumEnabled'], num: ['subBassScale', 'vacuumMinFrames', 'vacuumSec', 'vacuumDuckGain'] },
    microFeedback: { bool: ['enabled', 'dashRingEnabled', 'chargeFlashEnabled'], num: ['squashStretchScale', 'dustAlphaCap'] },
  },
  init(t = TUNE) {
    for (const k of Object.keys(JUICE_CONFIG)) delete JUICE_CONFIG[k];
    Object.assign(JUICE_CONFIG, JSON.parse(JSON.stringify((t && t.trackA && t.trackA.juice) || {})));
    return JUICE_CONFIG;
  },
  validate(t) {
    const j = t && t.trackA && t.trackA.juice, bad = [];
    const num = v => typeof v === 'number' && Number.isFinite(v);
    for (const k of ['shakeScale', 'shakeDecayPerFrame', 'wallShakeMinSpeed']) if (!j || !num(j[k])) bad.push(`缺數值 trackA.juice.${k}`);
    if (j && j.shakeDecayPerFrame >= 1) bad.push('trackA.juice.shakeDecayPerFrame 要 < 1（每幀衰減）');
    for (const [sec, spec] of Object.entries(Juice.LAYERS)) {
      const o = j && j[sec];
      for (const k of spec.bool) if (!o || typeof o[k] !== 'boolean') bad.push(`缺開關 trackA.juice.${sec}.${k}`);
      for (const k of spec.num) if (!o || !num(o[k])) bad.push(`缺數值 trackA.juice.${sec}.${k}`);
    }
    return bad;
  },
  layer(name) { return (JUICE_CONFIG && JUICE_CONFIG[name]) || {}; },
  enabled(name) { return Juice.layer(name).enabled !== false; },
  micro(key) { return Juice.enabled('microFeedback') && Juice.layer('microFeedback')[key] !== false; },
  // 這一下要震多少：不在白名單＝0；在白名單 × shakeScale
  // classicShake（預設 true）＝製作人實測後要回原本的打擊感：每一下都照原本力道震、原本的線性衰減；false＝手感精修 O1 的白名單收斂版
  classic() { return JUICE_CONFIG.classicShake !== false; },
  shakeAmount(amount, kind) { if (Juice.classic()) return amount; return Juice.KINDS.includes(kind) ? amount * (JUICE_CONFIG.shakeScale ?? 1) : 0; },
  // 每步震動衰減：原本＝每秒線性減 1.7；收斂版＝每幀 × shakeDecayPerFrame
  decay(tr, dt) { if (Juice.classic()) return Math.max(0, tr - dt * 1.7); tr *= Math.pow(JUICE_CONFIG.shakeDecayPerFrame ?? 0.7, dt * 60); return tr < 0.01 ? 0 : tr; },
  // 撞牆／撞地：速度夠才算 wall
  wallKind(sp) { return sp >= (JUICE_CONFIG.wallShakeMinSpeed ?? 900) ? 'wall' : null; },
  // O4 Layer 1：重擊／滿蓄／終結微推鏡（6%~10%）
  microZoomFor(frames, heavy = false) {
    const c = Juice.layer('camera');
    if (!Juice.enabled('camera') || !c.microZoomEnabled) return null;
    if (frames >= 14) return { amount: c.microZoomFull ?? 0.1, sec: c.microZoomSec ?? 0.12 };
    if (frames >= 5 || heavy) return { amount: c.microZoomHeavy ?? 0.06, sec: c.microZoomSec ?? 0.12 };
    return null;
  },
  // O4 Layer 2：頓幀後微慢動作（>= 10 幀頓幀結束當幀銜接 0.06~0.08s 微慢動作）
  postSlowFor(frames) {
    const h = Juice.layer('hitstop');
    if (!Juice.enabled('hitstop') || !h.postSlowEnabled || frames < (h.postSlowMinFrames ?? 10)) return null;
    return { scale: h.postSlowScale ?? 0.45, sec: h.postSlowSec ?? 0.07 };
  },
  // O4 Layer 3：14~20 幀長頓幀黑白抽幀＋放射集中線
  impactFrameFor(frames) {
    const f = Juice.layer('impactFrame');
    if (!Juice.enabled('impactFrame') || frames < (f.minFrames ?? 14)) return null;
    return { dur: (f.frames ?? 3) / 60, power: f.speedLinePower ?? 3 };
  },
  // O4 Layer 4：14~20 幀大重擊／終結 0.1 秒真空抽音
  vacuumFor(frames) {
    const a = Juice.layer('audio');
    if (!Juice.enabled('audio') || !a.vacuumEnabled || frames < (a.vacuumMinFrames ?? 14)) return null;
    return { sec: a.vacuumSec ?? 0.1, duckGain: a.vacuumDuckGain ?? 0.03 };
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Juice.validate);
