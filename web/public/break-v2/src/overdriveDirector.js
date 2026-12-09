'use strict';
// =====================================================================
// V4.4 OVERDRIVE — 動態戰鬥音場與終局演出導演（Zero-Conflict 獨立外掛模組）
// ---------------------------------------------------------------------
// ‧ 不讀寫任何角色／建築／相機狀態，只吃主程式餵進來的數字，只畫在最上層。
// ‧ 零外部素材：所有聲音用 Web Audio 現場合成，所有畫面用 Canvas 2D 畫。
// ‧ 全域類別（跟 Sfx／FX 同風格）；也支援 CommonJS 匯出，方便測試。
// ‧ 所有時間都用「真實時間 rawDt」：主程式慢動作時，氛圍與演出不會被一起拖慢。
// ‧ 整檔包在 IIFE 裡：只對外暴露 OverdriveDirector 一個名字，不會跟 util.js 的 easeOut 等全域撞名。
// =====================================================================
(function (root) {
class OverdriveDirector {
  constructor(opts = {}) {
    this.opts = Object.assign({
      volume: 0.55,          // 本模組總音量（跟遊戲主音效分開）
      heatThreshold: 0.5,    // 熱度超過這個值才開始淡入鼓點
      heartBpm: 75,          // 終局心跳
      koDuration: 1.6,       // 終結演出總長（秒）
      koSlowHoldSec: 0.45,   // 前段極致慢動作時間
      koSlowScale: 0.15,     // 前段時間倍率
      maxEmbers: 34,         // 終局飛掠碎屑上限（克制！）
      audioContext: null,    // 想跟主遊戲共用 AudioContext 就傳進來
    }, opts);
    this.muted = false;
    this.ac = null;
    this.nodes = null;
    this._seed = 20261209;
    this._unlockBound = null;
    this._resetVisual();
    this._resetAudioClock();
    if (this.opts.audioContext) this._initAudio(this.opts.audioContext);
    this._installUnlock();
  }

  // ───────────────────────────── 公開 API ─────────────────────────────

  /** 每幀呼叫一次。rawDt＝真實經過秒數（不要乘慢動作倍率）。
   *  state: { heatLevel: 0~1, isFinalPhase: bool, loserX?, loserY? }
   *  loserX／loserY＝KO 演出期間敗者的「螢幕座標」（選填；沒給就用 triggerKO 的方向推估飛行路徑） */
  update(rawDt, state = {}) {
    const dt = Math.max(0, Math.min(0.1, Number(rawDt) || 0));
    this.time += dt;
    const heat = clamp01(Number(state.heatLevel) || 0);
    this.heatLevel = heat;
    this.isFinalPhase = !!state.isFinalPhase;

    // 平滑包絡：熱度層快一點跟（~0.3s），終局層慢慢壓進來（~1.2s）
    const th = this.opts.heatThreshold;
    const heatTarget = heat > th ? smooth((heat - th) / (1 - th)) : 0;
    this.heatEnv = approachExp(this.heatEnv, heatTarget, dt, 3.2);
    this.finalAmt = approachExp(this.finalAmt, this.isFinalPhase ? 1 : 0, dt, 0.9);
    if (this.isFinalPhase && !this._wasFinal) this.windDir = rand(this) < 0.5 ? -1 : 1;
    this._wasFinal = this.isFinalPhase;

    this._updateEmbers(dt);
    this._updateSteals(dt);
    this._updateKO(dt, state);
    this._updateAudio();
  }

  /** 在主畫面「相機變換已還原、回到螢幕座標」之後呼叫。只疊加，不清畫面。 */
  renderOverlay(ctx, width, height) {
    if (!ctx) return;
    this.lastW = width; this.lastH = height;
    ctx.save();
    try {
      if (this.finalAmt > 0.01) this._drawFinalWeather(ctx, width, height);
      for (const s of this.steals) this._drawSteal(ctx, s);
      if (this.ko) this._drawKO(ctx, width, height);
    } finally {
      ctx.restore();
    }
  }

  /** 搶走熱度的瞬間（螢幕座標）。預設會順便播 playHeatSteal()；不要聲音就傳 { silent: true } */
  triggerHeatSteal(x, y, color = '#5ee7ff', o = {}) {
    if (this.steals.length >= 4) this.steals.shift();
    const rays = [];
    for (let i = 0; i < 8; i++) rays.push({ a: (i / 8) * Math.PI * 2 + rand(this) * 0.35, len: 0.6 + rand(this) * 0.6 });
    this.steals.push({ x, y, color, t: 0, life: 0.46, rays });
    if (!o.silent) this.playHeatSteal();
  }

  /** KO 致命一擊（敗者螢幕座標＋飛行方向）。預設會順便播 playDramaticKO()；不要聲音就傳 { silent: true } */
  triggerKO(loserX, loserY, dirX = 1, dirY = -0.4, o = {}) {
    const n = Math.hypot(dirX, dirY) || 1;
    const seed = (this._seed = (this._seed * 1103515245 + 12345) >>> 0);
    const rng = mulberry32(seed);
    const lines = [];
    for (let i = 0; i < 46; i++) {
      lines.push({ a: rng() * Math.PI * 2, w: 6 + rng() * 22, inner: 0.16 + rng() * 0.22 });
    }
    const tears = [];
    for (let k = 0; k < 2; k++) {
      const ang = Math.atan2(dirY / n, dirX / n) + (k ? 1.9 : -0.35) + (rng() - 0.5) * 0.4;
      const pts = [];
      for (let s = -6; s <= 6; s++) pts.push({ d: s / 6, off: (rng() - 0.5) * 34 });
      tears.push({ ang, pts });
    }
    this.ko = {
      t: 0, frame: 0, x: loserX, y: loserY, dx: dirX / n, dy: dirY / n,
      gx: loserX, gy: loserY, lines, tears, star: null, exited: false,
    };
    if (!o.silent) this.playDramaticKO();
  }

  /** 主程式每幀乘上這個倍率就能得到終結慢動作（沒有 KO 演出時回傳 1） */
  getRecommendedTimeScale() {
    const k = this.ko;
    if (!k) return 1;
    const hold = this.opts.koSlowHoldSec, dur = this.opts.koDuration, lo = this.opts.koSlowScale;
    if (k.t < hold) return lo;
    const u = clamp01((k.t - hold) / Math.max(0.01, dur - hold));
    return lo + (1 - lo) * smooth(u);
  }

  isKOActive() { return !!this.ko; }

  /** 按 R 重開時呼叫：清空所有氛圍、演出、殘留聲音 */
  reset() {
    this._resetVisual();
    if (this.ac && this.nodes) {
      const now = this.ac.currentTime, N = this.nodes;
      for (const g of [N.heatBus, N.finalBus]) {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(0, now);
      }
      N.duck.gain.cancelScheduledValues(now);
      N.duck.gain.setValueAtTime(1, now);
      // 已排程的單發音效全部掐掉
      for (const src of this._live) { try { src.stop(now); } catch { /* 已結束 */ } }
      this._live.clear();
    }
    this._resetAudioClock();
  }

  setVolume(v) {
    this.opts.volume = clamp01(v);
    if (this.nodes && !this.muted) this.nodes.master.gain.setTargetAtTime(this.opts.volume, this.ac.currentTime, 0.05);
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.nodes) this.nodes.master.gain.setTargetAtTime(this.muted ? 0 : this.opts.volume, this.ac.currentTime, 0.05);
  }

  /** 手動解鎖（通常不用叫：建構時已掛好「第一次按鍵／點擊自動解鎖」） */
  unlockAudio() {
    if (!this.ac) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return false;
      try { this._initAudio(new AC()); } catch { return false; }
    }
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    return true;
  }

  dispose() {
    this.reset();
    this._removeUnlock();
    if (this.ac && !this.opts.audioContext) { try { this.ac.close(); } catch { /* ignore */ } }
    this.ac = null; this.nodes = null;
  }

  // ───────────────────────── 高光瞬態音效 ─────────────────────────

  /** 能量抽吸（帶通濾波雜訊從高頻吸到低頻）→ 俐落反轉音（三角波往上翻） */
  playHeatSteal() {
    if (!this._ready()) return;
    const ac = this.ac, N = this.nodes, t = ac.currentTime + 0.005;
    // 1. 抽吸：漸強後瞬間切斷，像倒帶吸走
    const src = this._noiseSrc();
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 5;
    bp.frequency.setValueAtTime(3200, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + 0.16);
    const g1 = ac.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.exponentialRampToValueAtTime(0.32, t + 0.15);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.172);
    src.connect(bp); bp.connect(g1); g1.connect(N.sfxBus);
    this._play(src, t, t + 0.2, rand(this) * 1.5);
    // 2. 反轉：短促上揚，告訴耳朵「換我了」
    const o = ac.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t + 0.16);
    o.frequency.exponentialRampToValueAtTime(1250, t + 0.235);
    const g2 = ac.createGain();
    g2.gain.setValueAtTime(0.0001, t + 0.16);
    g2.gain.exponentialRampToValueAtTime(0.22, t + 0.168);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.33);
    o.connect(g2); g2.connect(N.sfxBus); g2.connect(N.revSend);
    this._play(o, t + 0.16, t + 0.36);
    // 3. 底下墊一記小重心，讓反轉有「咚」的落點
    this._thump(N.sfxBus, t + 0.16, 95, 55, 0.35, 0.14);
  }

  /** KO：0.08s 真空靜音 → 110Hz→24Hz 超低頻重砲 → 長尾殘響 */
  playDramaticKO() {
    if (!this._ready()) return;
    const ac = this.ac, N = this.nodes, t0 = ac.currentTime + 0.003;
    // 真空：整個模組輸出瞬間抽空（只影響本模組，不碰遊戲主音效）
    const d = N.duck.gain;
    d.cancelScheduledValues(t0);
    d.setValueAtTime(Math.max(0.0001, d.value), t0);
    d.linearRampToValueAtTime(0.0001, t0 + 0.012);
    d.setValueAtTime(0.0001, t0 + 0.08);
    d.linearRampToValueAtTime(1, t0 + 0.088);
    const t1 = t0 + 0.08;
    // 重砲本體：正弦 110→24Hz
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t1);
    o.frequency.exponentialRampToValueAtTime(24, t1 + 0.95);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t1);
    g.gain.exponentialRampToValueAtTime(0.95, t1 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t1 + 1.55);
    o.connect(g); g.connect(N.sfxBus);
    this._play(o, t1, t1 + 1.6);
    // 小喇叭聽得到的泛音層（避免筆電喇叭只剩一片空白）
    const o2 = ac.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(220, t1);
    o2.frequency.exponentialRampToValueAtTime(46, t1 + 0.5);
    const g2 = ac.createGain();
    g2.gain.setValueAtTime(0.0001, t1);
    g2.gain.exponentialRampToValueAtTime(0.22, t1 + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.55);
    o2.connect(g2); g2.connect(N.sfxBus); g2.connect(N.revSend);
    this._play(o2, t1, t1 + 0.6);
    // 撞擊破裂：低通雜訊短爆，送進殘響拖出長尾
    const n = this._noiseSrc();
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400, t1); lp.frequency.exponentialRampToValueAtTime(180, t1 + 0.4);
    const g3 = ac.createGain();
    g3.gain.setValueAtTime(0.0001, t1);
    g3.gain.exponentialRampToValueAtTime(0.55, t1 + 0.004);
    g3.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.45);
    n.connect(lp); lp.connect(g3); g3.connect(N.sfxBus); g3.connect(N.revSend);
    this._play(n, t1, t1 + 0.5, rand(this) * 1.5);
  }

  // ───────────────────────── 內部：狀態 ─────────────────────────

  _resetVisual() {
    this.time = 0;
    this.heatLevel = 0; this.heatEnv = 0;
    this.isFinalPhase = false; this._wasFinal = false; this.finalAmt = 0;
    this.windDir = 1;
    this.embers = []; this._emberAcc = 0;
    this.steals = [];
    this.ko = null;
    this.lastW = 1280; this.lastH = 720;
  }
  _resetAudioClock() {
    this._nextStep = 0; this._step = 0;
    this._nextHeart = 0;
    if (!this._live) this._live = new Set();
  }

  _updateEmbers(dt) {
    const W = this.lastW, H = this.lastH;
    if (this.finalAmt > 0.05) {
      this._emberAcc += dt * 16 * this.finalAmt;
      while (this._emberAcc >= 1 && this.embers.length < this.opts.maxEmbers) {
        this._emberAcc -= 1;
        const spark = rand(this) < 0.38;
        const vx = this.windDir * (560 + rand(this) * 420);
        this.embers.push({
          x: this.windDir > 0 ? -30 : W + 30,
          y: H * (0.04 + rand(this) * 0.78),
          vx, vy: 18 + rand(this) * 60,
          len: 10 + rand(this) * 18,
          ph: rand(this) * 6.28,
          spark,
          life: 0, max: (W + 80) / Math.abs(vx),
        });
      }
      if (this._emberAcc > 1) this._emberAcc = 1;
    }
    for (const e of this.embers) {
      e.life += dt;
      e.x += e.vx * dt;
      e.y += (e.vy + Math.sin(this.time * 5 + e.ph) * 26) * dt;
    }
    this.embers = this.embers.filter(e => e.life < e.max && e.x > -60 && e.x < W + 60);
  }

  _updateSteals(dt) {
    for (const s of this.steals) s.t += dt;
    this.steals = this.steals.filter(s => s.t < s.life);
  }

  _updateKO(dt, state) {
    const k = this.ko;
    if (!k) return;
    k.t += dt;
    const W = this.lastW, H = this.lastH;
    // 敗者螢幕位置：主程式有給就用，沒給就沿 triggerKO 方向推估（演出用，不回寫任何物理）
    if (Number.isFinite(state.loserX) && Number.isFinite(state.loserY)) {
      k.gx = state.loserX; k.gy = state.loserY;
    } else {
      const sp = k.t < this.opts.koSlowHoldSec ? 260 : 1500;
      k.gx += k.dx * sp * dt;
      k.gy += (k.dy * sp - 120) * dt;
    }
    const m = 8;
    if (!k.exited && (k.gx < -m || k.gx > W + m || k.gy < -m || k.gy > H + m)) {
      k.exited = true;
      // 星點貼著出界的那一側，但一律抬到天空帶（上方 18%）
      const sx = Math.max(40, Math.min(W - 40, k.gx));
      const sy = Math.max(26, Math.min(H * 0.18, k.gy));
      k.star = { x: sx, y: sy, t: 0 };
      this._twinkle();
    }
    if (k.star) k.star.t += dt;
    const end = this.opts.koDuration + (k.star ? Math.max(0, 0.75 - k.star.t) : 0);
    if (k.t >= end) this.ko = null;
  }

  // ───────────────────────── 內部：音場 ─────────────────────────

  _installUnlock() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    this._unlockBound = () => { if (this.unlockAudio() && this.ac && this.ac.state === 'running') this._removeUnlock(); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, this._unlockBound, { passive: true });
  }
  _removeUnlock() {
    if (!this._unlockBound || typeof window === 'undefined') return;
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(ev, this._unlockBound);
    this._unlockBound = null;
  }

  _initAudio(ac) {
    this.ac = ac;
    const N = {};
    N.master = ac.createGain();
    N.master.gain.value = this.muted ? 0 : this.opts.volume;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5;
    comp.attack.value = 0.003; comp.release.value = 0.22;
    N.master.connect(comp); comp.connect(ac.destination);
    N.duck = ac.createGain(); N.duck.gain.value = 1; N.duck.connect(N.master);
    N.heatBus = ac.createGain(); N.heatBus.gain.value = 0; N.heatBus.connect(N.duck);
    N.finalBus = ac.createGain(); N.finalBus.gain.value = 0; N.finalBus.connect(N.duck);
    N.sfxBus = ac.createGain(); N.sfxBus.gain.value = 1; N.sfxBus.connect(N.duck);
    // 程序生成殘響（衰減雜訊脈衝）
    N.rev = ac.createConvolver();
    N.rev.buffer = this._impulse(2.6, 2.4);
    N.revSend = ac.createGain(); N.revSend.gain.value = 0.55;
    const revOut = ac.createGain(); revOut.gain.value = 0.42;
    N.revSend.connect(N.rev); N.rev.connect(revOut); revOut.connect(N.duck);
    // 共用白噪音
    const len = Math.floor(ac.sampleRate * 2);
    N.noise = ac.createBuffer(1, len, ac.sampleRate);
    const ch = N.noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    // 終局狂風：循環噪音 → 帶通（緩慢游移）→ 低通 → 左右橫掃
    const wind = ac.createBufferSource(); wind.buffer = N.noise; wind.loop = true;
    N.windBp = ac.createBiquadFilter(); N.windBp.type = 'bandpass'; N.windBp.frequency.value = 480; N.windBp.Q.value = 0.8;
    const windLp = ac.createBiquadFilter(); windLp.type = 'lowpass'; windLp.frequency.value = 1700;
    const windG = ac.createGain(); windG.gain.value = 0.5;
    N.windPan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    wind.connect(N.windBp); N.windBp.connect(windLp); windLp.connect(windG);
    if (N.windPan) { windG.connect(N.windPan); N.windPan.connect(N.finalBus); } else windG.connect(N.finalBus);
    wind.start();
    N.wind = wind;
    this.nodes = N;
  }

  _ready() {
    if (!this.ac || !this.nodes) return false;
    if (this.ac.state === 'suspended') { this.ac.resume().catch(() => {}); }
    return this.ac.state !== 'closed';
  }

  _updateAudio() {
    if (!this.ac || !this.nodes || this.ac.state !== 'running') return;
    const ac = this.ac, N = this.nodes, now = ac.currentTime;
    // KO 演出期間兩層環境音都壓到 25%，讓重砲獨佔
    const koDuck = this.ko ? 0.25 : 1;
    const heatGain = this.heatEnv * 0.3 * koDuck;
    const finalGain = this.finalAmt * 0.46 * koDuck;
    N.heatBus.gain.setTargetAtTime(heatGain, now, 0.08);
    N.finalBus.gain.setTargetAtTime(finalGain, now, 0.25);
    // 狂風：帶通頻率緩慢游移＋左右橫掃（跟畫面風向一致）
    if (this.finalAmt > 0.01) {
      const tt = this.time;
      N.windBp.frequency.setTargetAtTime(420 + 240 * Math.sin(tt * 0.37) + 110 * Math.sin(tt * 1.13), now, 0.3);
      if (N.windPan) N.windPan.pan.setTargetAtTime(this.windDir * (0.25 + 0.4 * Math.sin(tt * 0.21)), now, 0.4);
    }
    const ahead = now + 0.14;
    // 熱度鼓點：八分音符網格，BPM 隨熱度 118→146 微幅加速
    if (this.heatEnv > 0.01) {
      if (this._nextStep < now - 0.25 || this._nextStep === 0) { this._nextStep = now + 0.02; this._step = 0; }
      while (this._nextStep < ahead) {
        this._drumStep(this._nextStep, this._step);
        const bpm = 118 + 28 * this.heatLevel;
        this._nextStep += 60 / bpm / 2;
        this._step = (this._step + 1) % 8;
      }
    } else this._nextStep = 0;
    // 終局心跳 75 BPM（lub-dub）
    if (this.finalAmt > 0.02) {
      if (this._nextHeart < now - 0.25 || this._nextHeart === 0) this._nextHeart = now + 0.05;
      while (this._nextHeart < ahead) {
        this._thump(N.finalBus, this._nextHeart, 58, 38, 0.85, 0.22);
        this._thump(N.finalBus, this._nextHeart + 0.2, 50, 34, 0.5, 0.2);
        this._nextHeart += 60 / this.opts.heartBpm;
      }
    } else this._nextHeart = 0;
  }

  _drumStep(t, step) {
    const N = this.nodes, h = this.heatLevel;
    if (step % 2 === 0) this._kick(t, step === 0 ? 0.9 : 0.72);
    else if (step === 7 && h > 0.72) this._kick(t, 0.38);           // 熱到頂多一記切分，推進感
    if (step % 2 === 1) this._tick(t, 0.05 + 0.08 * h);
    void N;
  }

  _kick(t, amp) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
    o.connect(g); g.connect(this.nodes.heatBus);
    this._play(o, t, t + 0.24);
  }

  _tick(t, amp) {
    const ac = this.ac, src = this._noiseSrc(), hp = ac.createBiquadFilter(), g = ac.createGain();
    hp.type = 'highpass'; hp.frequency.value = 7200;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    src.connect(hp); hp.connect(g); g.connect(this.nodes.heatBus);
    this._play(src, t, t + 0.05, rand(this) * 1.8);
  }

  _thump(dest, t, f0, f1, amp, dur) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    this._play(o, t, t + dur + 0.02);
  }

  _twinkle() {
    if (!this._ready()) return;
    const ac = this.ac, t = ac.currentTime + 0.01;
    for (const [f, d] of [[2093, 0], [2637, 0.05]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.06, t + d + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.35);
      o.connect(g); g.connect(this.nodes.sfxBus); g.connect(this.nodes.revSend);
      this._play(o, t + d, t + d + 0.4);
    }
  }

  _noiseSrc() {
    const s = this.ac.createBufferSource();
    s.buffer = this.nodes.noise;
    return s;
  }

  _play(src, t0, t1, offset) {
    this._live.add(src);
    src.onended = () => this._live.delete(src);
    if (offset !== undefined) src.start(t0, offset); else src.start(t0);
    src.stop(t1);
  }

  _impulse(sec, decay) {
    const ac = this.ac, len = Math.floor(ac.sampleRate * sec), buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // ───────────────────────── 內部：畫面 ─────────────────────────

  _drawFinalWeather(ctx, W, H) {
    const a = this.finalAmt;
    // 1. 邊緣暗角：中央 38% 完全透明，邊緣壓成低飽和血紅＋暴風暮色
    const cx = W / 2, cy = H * 0.52, r0 = Math.min(W, H) * 0.38, r1 = Math.hypot(W, H) * 0.62;
    const vg = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    vg.addColorStop(0, 'rgba(40,10,18,0)');
    vg.addColorStop(0.55, `rgba(52,12,22,${0.26 * a})`);
    vg.addColorStop(1, `rgba(18,6,16,${0.62 * a})`);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    // 天空一抹暮色（上緣），不碰中段
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.3);
    sky.addColorStop(0, `rgba(78,28,52,${0.22 * a})`);
    sky.addColorStop(1, 'rgba(78,28,52,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.3);
    // 2. 橫向狂風飛掠：細長火星（加亮）＋灰燼（一般疊色）
    ctx.lineCap = 'round';
    for (const e of this.embers) {
      const fade = Math.min(1, e.life * 4, (e.max - e.life) * 3) * a;
      if (fade <= 0) continue;
      const nx = e.vx / Math.hypot(e.vx, e.vy), ny = e.vy / Math.hypot(e.vx, e.vy);
      ctx.globalCompositeOperation = e.spark ? 'lighter' : 'source-over';
      ctx.strokeStyle = e.spark ? `rgba(255,170,90,${0.75 * fade})` : `rgba(150,140,150,${0.45 * fade})`;
      ctx.lineWidth = e.spark ? 1.6 : 1.2;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x - nx * e.len, e.y - ny * e.len);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  _drawSteal(ctx, s) {
    const IN = 0.14;                                   // 前 0.14s 向內收縮，之後向外爆開
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    if (s.t < IN) {
      const u = s.t / IN, r = 96 * (1 - easeIn(u)) + 8;
      ring(ctx, s.x, s.y, r, s.color, 3 + u * 3, 0.85);
      ring(ctx, s.x, s.y, r * 0.72, '#ffffff', 2, 0.7 * u);
      // 被吸進來的殘影光線
      ctx.strokeStyle = hexA(s.color, 0.6 * u); ctx.lineWidth = 2;
      ctx.beginPath();
      for (const ray of s.rays) {
        const L = 70 * ray.len * (1 - u);
        ctx.moveTo(s.x + Math.cos(ray.a) * (r + L), s.y + Math.sin(ray.a) * (r + L));
        ctx.lineTo(s.x + Math.cos(ray.a) * r, s.y + Math.sin(ray.a) * r);
      }
      ctx.stroke();
    } else {
      const u = (s.t - IN) / (s.life - IN), e = easeOut(u), r = 8 + 150 * e, fade = 1 - u;
      ring(ctx, s.x, s.y, r, '#ffffff', 5 * fade + 1, fade);
      ring(ctx, s.x, s.y, r * 0.82, s.color, 7 * fade + 1, fade * 0.9);
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * fade})`; ctx.lineWidth = 2.5 * fade + 0.5;
      ctx.beginPath();
      for (const ray of s.rays) {
        const a = ray.a + 0.2, r1 = r * 0.9, r2 = r * 0.9 + 46 * ray.len * fade;
        ctx.moveTo(s.x + Math.cos(a) * r1, s.y + Math.sin(a) * r1);
        ctx.lineTo(s.x + Math.cos(a) * r2, s.y + Math.sin(a) * r2);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  _drawKO(ctx, W, H) {
    const k = this.ko, dur = this.opts.koDuration;
    const frame = k.frame++;
    // 1. 前 3 幀：高反差黑白漫畫衝擊幀（灰階 → 反相 / 原相交錯）
    if (frame < 3) {
      ctx.globalCompositeOperation = 'saturation';
      if (ctx.globalCompositeOperation === 'saturation') { ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); }
      if (frame !== 1) {
        ctx.globalCompositeOperation = 'difference';
        if (ctx.globalCompositeOperation === 'difference') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); }
      }
      ctx.globalCompositeOperation = 'source-over';
      // 撕裂線：粗黑鋸齒＋白芯
      for (const tr of k.tears) {
        const c = Math.cos(tr.ang), s = Math.sin(tr.ang), L = Math.hypot(W, H) * 0.6;
        ctx.beginPath();
        tr.pts.forEach((p, i) => {
          const x = k.x + c * p.d * L - s * p.off, y = k.y + s * p.d * L + c * p.off;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.strokeStyle = '#000'; ctx.lineWidth = 11; ctx.lineJoin = 'miter'; ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
      }
    }
    // 2. 粗獷筆刷集中線（前 0.55s，從畫面外緣尖刺指向敗者）
    if (k.t < 0.55) {
      const fade = frame < 3 ? 1 : 1 - k.t / 0.55;
      const R = Math.hypot(W, H);
      ctx.fillStyle = frame < 3 && frame !== 1 ? `rgba(255,255,255,${fade})` : `rgba(0,0,0,${0.85 * fade})`;
      ctx.beginPath();
      for (const l of k.lines) {
        const ca = Math.cos(l.a), sa = Math.sin(l.a);
        const inner = Math.min(W, H) * l.inner;
        const ox = k.x + ca * R, oy = k.y + sa * R;
        ctx.moveTo(k.x + ca * inner, k.y + sa * inner);
        ctx.lineTo(ox - sa * l.w, oy + ca * l.w);
        ctx.lineTo(ox + sa * l.w, oy - ca * l.w);
        ctx.closePath();
      }
      ctx.fill();
    }
    // 3. 電影黑邊：0.22s 壓進來，最後 0.25s 收回
    const inU = clamp01(k.t / 0.22), outU = clamp01((dur - k.t) / 0.25);
    const bar = H * 0.11 * easeOut(Math.min(inU, outU));
    if (bar > 0.5) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, bar);
      ctx.fillRect(0, H - bar, W, bar);
    }
    // 4. 飛天星芒：敗者出界那一刻，天空邊緣「叮」一顆十字閃光
    if (k.star) this._drawStar(ctx, k.star);
  }

  _drawStar(ctx, st) {
    const t = st.t, LIFE = 0.75;
    if (t > LIFE) return;
    const pop = t < 0.08 ? easeOut(t / 0.08) * 1.25 : 1.25 - 0.45 * easeOut(Math.min(1, (t - 0.08) / 0.2));
    const shrink = t > 0.3 ? 1 - easeIn((t - 0.3) / (LIFE - 0.3)) : 1;
    const s = 26 * pop * shrink, rot = t * 1.2;
    if (s <= 0.3) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(rot);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.6);
    glow.addColorStop(0, `rgba(255,255,255,${0.9 * shrink})`);
    glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, s * 1.6, 0, Math.PI * 2); ctx.fill();
    // 四芒十字（長軸＋短斜軸）
    ctx.fillStyle = '#ffffff';
    for (const [L, wdt, a0] of [[s * 2.2, s * 0.16, 0], [s * 1.1, s * 0.1, Math.PI / 4]]) {
      for (let q = 0; q < 4; q++) {
        const a = a0 + (q * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(c * L, sn * L);
        ctx.lineTo(-sn * wdt, c * wdt);
        ctx.lineTo(sn * wdt, -c * wdt);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    if (t < 0.25) ring(ctx, st.x, st.y, 6 + 60 * easeOut(t / 0.25), '#ffffff', 2, 1 - t / 0.25);
    ctx.globalCompositeOperation = 'source-over';
  }
}

// ───────────────────────── 小工具（模組私有，避免跟 util.js 撞名） ─────────────────────────
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
function easeOut(t) { t = clamp01(t); return 1 - (1 - t) * (1 - t) * (1 - t); }
function easeIn(t) { t = clamp01(t); return t * t * t; }
function approachExp(cur, target, dt, perSec) { return target + (cur - target) * Math.exp(-dt * perSec); }
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rand(dir) { if (!dir._rng) dir._rng = mulberry32(dir._seed ^ 0x9e3779b9); return dir._rng(); }
function ring(ctx, x, y, r, col, lw, alpha) {
  if (alpha <= 0 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.strokeStyle = col; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
}
function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

if (root) root.OverdriveDirector = OverdriveDirector;
if (typeof module !== 'undefined' && module.exports) module.exports = { OverdriveDirector };
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);

/* ─────────────────────── 5 行極簡串接小抄（交給整合的人） ───────────────────────
 1. index.html 在 game.js 前加：<script src="src/overdriveDirector.js"></script>；Game 建構時 this.od = new OverdriveDirector();
 2. 每幀（真實時間）：this.od.update(rawDt, { heatLevel: 0~1, isFinalPhase: 任一方血量 < 25% });  模擬 dt 再乘 this.od.getRecommendedTimeScale()
 3. 畫完整個遊戲、相機變換還原後：this.od.renderOverlay(ctx, this.W, this.H);
 4. 事件：搶熱度 → this.od.triggerHeatSteal(螢幕x, 螢幕y, 顏色)；KO 一擊 → this.od.triggerKO(敗者螢幕x, 螢幕y, dirX, dirY)（兩個都自帶音效）
 5. 按 R 重開：this.od.reset();   （選配：KO 演出期間每幀在 update 的 state 加 loserX／loserY 螢幕座標，星點會精準炸在出界點）
─────────────────────────────────────────────────────────────────────────── */
