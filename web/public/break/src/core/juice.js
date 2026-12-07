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
  init(t = TUNE) {
    for (const k of Object.keys(JUICE_CONFIG)) delete JUICE_CONFIG[k];
    Object.assign(JUICE_CONFIG, JSON.parse(JSON.stringify((t && t.trackA && t.trackA.juice) || {})));
    return JUICE_CONFIG;
  },
  validate(t) {
    const j = t && t.trackA && t.trackA.juice, bad = [];
    for (const k of ['shakeScale', 'shakeDecayPerFrame', 'wallShakeMinSpeed']) if (!j || typeof j[k] !== 'number' || !Number.isFinite(j[k])) bad.push(`缺數值 trackA.juice.${k}`);
    if (j && j.shakeDecayPerFrame >= 1) bad.push('trackA.juice.shakeDecayPerFrame 要 < 1（每幀衰減）');
    return bad;
  },
  // 這一下要震多少：不在白名單＝0；在白名單 × shakeScale
  // classicShake（預設 true）＝製作人實測後要回原本的打擊感：每一下都照原本力道震、原本的線性衰減；false＝手感精修 O1 的白名單收斂版
  classic() { return JUICE_CONFIG.classicShake !== false; },
  shakeAmount(amount, kind) { if (Juice.classic()) return amount; return Juice.KINDS.includes(kind) ? amount * (JUICE_CONFIG.shakeScale ?? 1) : 0; },
  // 每步震動衰減：原本＝每秒線性減 1.7；收斂版＝每幀 × shakeDecayPerFrame
  decay(tr, dt) { if (Juice.classic()) return Math.max(0, tr - dt * 1.7); tr *= Math.pow(JUICE_CONFIG.shakeDecayPerFrame ?? 0.7, dt * 60); return tr < 0.01 ? 0 : tr; },
  // 撞牆／撞地：速度夠才算 wall
  wallKind(sp) { return sp >= (JUICE_CONFIG.wallShakeMinSpeed ?? 900) ? 'wall' : null; },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Juice.validate);
