'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 肢解飛肢物理、漫畫濺射與再生音效導演（Zero-Conflict 獨立外掛模組）
// ---------------------------------------------------------------------
// ‧ 純裝飾：斷肢、濺血、濺痕、蒸汽、閃光「全部沒有攻擊判定、也不擋人」，只讀不寫遊戲狀態。
// ‧ 零外部素材：畫面全用 Canvas 2D 畫，聲音全用 Web Audio 現場合成。
// ‧ 整檔包在 IIFE 裡，只對外暴露一個名字：
//     - 一般 <script>：window.OverdriveLimbFX（類別），用 new OverdriveLimbFX(opts)
//     - ES Module：import './limbRegenFX.js'（副作用載入）後用 globalThis.OverdriveLimbFX
//     - CommonJS／測試：require('./limbRegenFX.js').OverdriveLimbFX
//   刻意不寫 export 關鍵字：寫了就不能當一般 <script> 載入（break-v2 全部是一般 script）。
// ‧ 上限保護：飛肢最多 8 截、粒子最多 180 顆、地面濺痕最多 28 片、閃光最多 6 個，超過就淘汰最舊的。
// ‧ render(ctx) 畫在「世界座標」：請在相機變換套上之後、角色畫完之後呼叫。
// =====================================================================
(function (root) {

const TAU = Math.PI * 2;
const STYLES = {
  // 高對比暗紅＋純白高光閃裂
  crimson_gore: {
    drop: ['#7a0c16', '#a3121f', '#c81e2e', '#e0303c'],
    highlight: '#ffffff',
    stain: [120, 10, 20],
    stump: '#b0141f',
    stumpRim: '#ffffff',
    limbOutline: '#14080a',
    trail: 'rgba(170,20,32,',
    smoke: 'rgba(60,40,44,',
    dropOutline: null,
  },
  // 純黑白漫畫墨汁（遊戲背景偏暗，所以墨滴一律描白邊才看得見）
  manga_ink: {
    drop: ['#000000', '#0b0b0b', '#141414', '#1c1c1c'],
    highlight: '#ffffff',
    stain: [0, 0, 0],
    stump: '#000000',
    stumpRim: '#ffffff',
    limbOutline: '#ffffff',
    trail: 'rgba(0,0,0,',
    smoke: 'rgba(235,235,235,',
    dropOutline: '#ffffff',
  },
};

class OverdriveLimbFX {
  constructor(opts = {}) {
    this.opts = Object.assign({
      styleMode: 'crimson_gore', // 'crimson_gore' | 'manga_ink'
      groundY: 640,              // 沒有 solidAt 時的地板高度（世界座標）
      solidAt: null,             // 選配：(x, y) => bool，接上地圖的 solidAt 就會撞建築／樓板
      worldMinX: -Infinity,      // 選配：左右邊界（碰到就反彈）
      worldMaxX: Infinity,
      gravity: 2200,             // px/s²
      airDrag: 0.9,              // 每秒保留比例的對數係數（越大越黏）
      restitution: 0.38,         // 落地反彈係數
      friction: 0.62,            // 落地時水平速度保留
      limbRestSec: 6,            // 靜止躺地多久後化灰
      ashSec: 0.7,               // 化灰消散動畫長度
      maxLimbs: 8,
      maxParticles: 180,
      maxStains: 28,
      stainSec: 3.2,             // 地面濺痕淡出時間
      scale: 1,                  // 斷肢大小倍率（角色高 88px 時 1 剛好）
      volume: 0.5,
      audioContext: null,        // 想跟主遊戲共用 AudioContext 就傳進來
      autoCreateAudio: true,     // false＝不自己開 AudioContext，等主程式 attachAudio() 再出聲
      seed: 20261211,
    }, opts);
    if (!STYLES[this.opts.styleMode]) this.opts.styleMode = 'crimson_gore';
    this.muted = false;
    this.ac = null;
    this.master = null;
    this._noise = null;
    this._loop = null;
    this._loopIdle = 0;
    this._lastDismemberAt = -1;
    this._rng = mulberry32(this.opts.seed >>> 0);
    this.reset();
    if (this.opts.audioContext) this._initAudio(this.opts.audioContext);
  }

  // ───────────────────────────── 公開 API ─────────────────────────────

  /** 生成一截飛天斷肢（純裝飾零傷害），同時在斷口噴一次濺射。回傳斷肢物件（唯讀用）。
   *  limbType: 'arm' | 'leg'；color：角色主色（#rrggbb）；facing：1 右／-1 左 */
  spawnSeveredLimb({ x = 0, y = 0, vx = 0, vy = -600, limbType = 'arm', color = '#d0d0d0', facing = 1 } = {}) {
    const R = () => this._rng();
    const isLeg = limbType === 'leg';
    const s = this.opts.scale;
    if (this.limbs.length >= this.opts.maxLimbs) {
      // 先淘汰已經躺地最久的，沒有才淘汰最舊的
      let k = this.limbs.findIndex(l => l.state !== 'fly');
      if (k < 0) k = 0;
      this.limbs.splice(k, 1);
    }
    const limb = {
      type: isLeg ? 'leg' : 'arm',
      x, y, vx, vy,
      ang: Math.atan2(vy, vx || 0.0001) + (R() - 0.5) * 0.8,
      av: (facing >= 0 ? 1 : -1) * (14 + R() * 12),  // 高速自轉 rad/s
      color: /^#?[0-9a-f]{6}$/i.test(color || '') ? color : '#d0d0d0',
      facing: facing >= 0 ? 1 : -1,
      len: (isLeg ? 40 : 34) * s,
      thick: (isLeg ? 10 : 8) * s,
      state: 'fly',      // fly → rest → ash
      restT: 0, ashT: 0,
      trail: [],         // 斷口軌跡點（每截最多 14 點，不吃粒子額度）
      trailT: 0, bleedT: 0, bounces: 0,
    };
    this.limbs.push(limb);
    this._burstAt(x, y, vx, vy, 1);
    return limb;
  }

  /** 只噴肢解濺射、不生斷肢（例如斷肢上限滿了、或想多補一次血霧） */
  spawnDismemberBurst(x, y, vx = 0, vy = -300, power = 1) { this._burstAt(x, y, vx, vy, power); }

  /** 再生完成瞬間：向上翻騰的白色高溫蒸汽＋向外擴散的銳利十字閃光＋短電弧 */
  spawnRegenBurst(x, y, color = '#9fe8ff') {
    const R = () => this._rng();
    const col = /^#?[0-9a-f]{6}$/i.test(color || '') ? color : '#9fe8ff';
    for (let i = 0; i < 14; i++) {
      this._push({
        k: 'steam', x: x + (R() - 0.5) * 30, y: y + (R() - 0.5) * 16,
        vx: (R() - 0.5) * 120, vy: -(140 + R() * 220),
        r: 6 + R() * 8, grow: 38 + R() * 30, life: 0.7 + R() * 0.5, t: 0,
      });
    }
    for (let i = 0; i < 6; i++) {
      const a = R() * TAU;
      this._push({ k: 'arc', x, y, a, len: 26 + R() * 34, seed: R() * 1000, col, life: 0.16 + R() * 0.1, t: 0, vx: 0, vy: 0 });
    }
    for (let i = 0; i < 10; i++) {
      const a = R() * TAU, sp = 380 + R() * 420;
      this._push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, col, life: 0.22 + R() * 0.16, t: 0 });
    }
    if (this.flashes.length >= 6) this.flashes.shift();
    this.flashes.push({ x, y, col, t: 0, life: 0.34, rot: R() * 0.4 - 0.2 });
  }

  /** 每幀呼叫一次（模擬 dt，跟著慢動作走沒關係） */
  update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const o = this.opts, R = () => this._rng();
    // ── 斷肢 ──
    for (let i = this.limbs.length - 1; i >= 0; i--) {
      const L = this.limbs[i];
      if (L.state === 'fly') {
        // 子步進：一步最多走 8px，高速飛行也不會穿過薄樓板
        const n = Math.max(1, Math.min(8, Math.ceil(Math.max(Math.abs(L.vx), Math.abs(L.vy)) * dt / 8)));
        for (let s = 0; s < n && L.state === 'fly'; s++) this._stepLimb(L, dt / n);
        L.ang += L.av * dt;
        // 斷口拖煙＋高反差滴落
        L.trailT += dt;
        if (L.trailT >= 0.018) {
          L.trailT = 0;
          const st = stumpPos(L);
          L.trail.push({ x: st.x, y: st.y, t: 0 });
          if (L.trail.length > 14) L.trail.shift();
        }
        L.bleedT += dt;
        if (L.bleedT >= 0.07 && L.bounces < 3) {
          L.bleedT = 0;
          const st = stumpPos(L);
          this._push(this._drop(st.x, st.y, L.vx * 0.2 + (R() - 0.5) * 80, L.vy * 0.2 - R() * 60, 0.6 + R() * 0.8));
        }
      } else if (L.state === 'rest') {
        L.restT += dt;
        if (L.restT >= o.limbRestSec) { L.state = 'ash'; L.ashT = 0; }
      } else if (L.state === 'ash') {
        L.ashT += dt;
        if (R() < dt * 40) {
          const t = R(), c = Math.cos(L.ang), sn = Math.sin(L.ang);
          this._push({ k: 'ash', x: L.x + c * L.len * (t - 0.5), y: L.y + sn * L.len * (t - 0.5) - 3,
            vx: (R() - 0.5) * 40, vy: -(30 + R() * 70), r: 1.2 + R() * 1.8, life: 0.8 + R() * 0.6, t: 0, spin: R() * TAU });
        }
        if (L.ashT >= o.ashSec) { this.limbs.splice(i, 1); continue; }
      }
      for (const p of L.trail) p.t += dt;
      while (L.trail.length && L.trail[0].t > 0.32) L.trail.shift();
    }
    // ── 粒子 ──
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.t += dt;
      if (p.t >= p.life) { this.parts.splice(i, 1); continue; }
      if (p.k === 'drop' || p.k === 'shard') {
        p.vy += o.gravity * dt * 0.9;
        p.vx *= Math.exp(-1.2 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.vy > 0 && this._solidBelow(p.x, p.y)) {
          this._stain(p.x, this._floorAt(p.x, p.y), p.r * (p.k === 'shard' ? 1.6 : 2.2));
          this.parts.splice(i, 1);
        }
      } else if (p.k === 'steam') {
        p.vy *= Math.exp(-1.6 * dt); p.vx *= Math.exp(-1.6 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt - 30 * dt;
        p.r += p.grow * dt;
      } else if (p.k === 'ash') {
        p.vy *= Math.exp(-0.8 * dt);
        p.x += (p.vx + Math.sin(p.t * 6 + p.spin) * 18) * dt; p.y += p.vy * dt;
        p.spin += dt * 4;
      } else if (p.k === 'spark') {
        p.vx *= Math.exp(-5 * dt); p.vy *= Math.exp(-5 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
    }
    // ── 濺痕／閃光 ──
    for (let i = this.stains.length - 1; i >= 0; i--) {
      if ((this.stains[i].t += dt) >= o.stainSec) this.stains.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      if ((this.flashes[i].t += dt) >= this.flashes[i].life) this.flashes.splice(i, 1);
    }
    // ── 再生循環音：一陣子沒被呼叫就自動收掉 ──
    if (this._loop) {
      this._loopIdle += dt;
      if (this._loopIdle > 0.25) this.stopRegenLoop();
    }
  }

  /** 畫在世界座標（相機變換已套上）。順序：濺痕 → 斷肢與拖煙 → 粒子 → 十字閃光 */
  render(ctx) {
    if (!ctx) return;
    const S = STYLES[this.opts.styleMode] || STYLES.crimson_gore;
    ctx.save();
    // 地面濺痕：扁橢圓＋飛濺尖刺，慢慢淡出
    for (const st of this.stains) {
      const a = (1 - st.t / this.opts.stainSec) * 0.7;
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgb(${S.stain[0]},${S.stain[1]},${S.stain[2]})`;
      ctx.beginPath(); ctx.ellipse(st.x, st.y - 1, st.r, st.r * 0.28, 0, 0, TAU); ctx.fill();
      for (const sp of st.spikes) {
        ctx.beginPath();
        ctx.moveTo(st.x + sp.dx * 0.5, st.y - 1);
        ctx.lineTo(st.x + sp.dx, st.y - 1 - sp.h);
        ctx.lineTo(st.x + sp.dx * 0.5 + sp.w, st.y - 1);
        ctx.fill();
      }
      if (S.dropOutline) {
        ctx.globalAlpha = a * 0.8; ctx.strokeStyle = S.dropOutline; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(st.x, st.y - 1, st.r, st.r * 0.28, 0, 0, TAU); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // 斷肢
    for (const L of this.limbs) this._drawLimb(ctx, L, S);
    // 粒子
    for (const p of this.parts) this._drawPart(ctx, p, S);
    // 十字閃光
    for (const f of this.flashes) {
      const k = f.t / f.life, a = 1 - k;
      const len = 26 + 120 * easeOut(k), w = 7 * (1 - k) + 1;
      ctx.save();
      ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      for (let q = 0; q < 4; q++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, -w); ctx.lineTo(len, 0); ctx.lineTo(0, w); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = a * 0.85; ctx.fillStyle = f.col;
      ctx.rotate(Math.PI / 4);
      for (let q = 0; q < 4; q++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, -w * 0.5); ctx.lineTo(len * 0.45, 0); ctx.lineTo(0, w * 0.5); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 2.5 * (1 - k) + 0.5;
      ctx.beginPath(); ctx.arc(0, 0, 10 + 70 * easeOut(k), 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /** 按 R 重置／新局：清空所有畫面元素並收掉再生循環音 */
  reset() {
    this.limbs = [];
    this.parts = [];
    this.stains = [];
    this.flashes = [];
    if (this._loop) this.stopRegenLoop(true);
  }

  /** 共用主遊戲的 AudioContext；dest 給主音效的輸出節點，全域靜音／音量就會一起生效 */
  attachAudio(ac, dest = null) {
    if (!ac || this.ac) return !!this.ac;
    try { this._initAudio(ac, dest); } catch (_) { this.ac = null; return false; }
    return true;
  }

  setStyle(mode) { if (STYLES[mode]) this.opts.styleMode = mode; return this.opts.styleMode; }
  setMuted(m) { this.muted = !!m; if (this.muted) this.stopRegenLoop(true); }
  setVolume(v) {
    this.opts.volume = Math.max(0, Math.min(1, +v || 0));
    if (this.master && this.ac) this.master.gain.setTargetAtTime(this.opts.volume, this.ac.currentTime, 0.02);
  }
  /** 給 HUD／測試看的數量 */
  counts() { return { limbs: this.limbs.length, particles: this.parts.length, stains: this.stains.length, flashes: this.flashes.length }; }

  // ───────────────────────────── 音效 ─────────────────────────────

  /** 斷裂：低頻重擊＋撕裂白噪音濾波掃頻＋短促清脆骨裂（克制、有節流） */
  playDismember() {
    const ac = this._audio(); if (!ac) return;
    const t = ac.currentTime;
    if (t - this._lastDismemberAt < 0.06) return;
    this._lastDismemberAt = t;
    const out = this.master;
    // 1) 低頻重擊
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.8, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.26);
    // 2) 撕裂：白噪音過帶通、中心頻率由高往下掃
    const n = this._noiseSrc(ac), bp = ac.createBiquadFilter(), ng = ac.createGain();
    bp.type = 'bandpass'; bp.Q.value = 1.3;
    bp.frequency.setValueAtTime(2800, t); bp.frequency.exponentialRampToValueAtTime(700, t + 0.2);
    ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.32, t + 0.012);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    n.connect(bp).connect(ng).connect(out); n.start(t, Math.random() * 0.5); n.stop(t + 0.24);
    // 3) 骨裂：三下極短高通噪音喀嚓＋一下方波 blip
    const clicks = [0.004, 0.021, 0.043];
    for (let i = 0; i < clicks.length; i++) {
      const ct = t + clicks[i];
      const cn = this._noiseSrc(ac), hp = ac.createBiquadFilter(), cg = ac.createGain();
      hp.type = 'highpass'; hp.frequency.value = 3200;
      cg.gain.setValueAtTime(0.0001, ct); cg.gain.exponentialRampToValueAtTime(0.42 - i * 0.1, ct + 0.0015);
      cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.012);
      cn.connect(hp).connect(cg).connect(out); cn.start(ct, Math.random() * 0.5); cn.stop(ct + 0.015);
    }
    const b = ac.createOscillator(), bg = ac.createGain();
    b.type = 'square'; b.frequency.setValueAtTime(1900, t + 0.01); b.frequency.exponentialRampToValueAtTime(900, t + 0.03);
    bg.gain.setValueAtTime(0.0001, t + 0.01); bg.gain.exponentialRampToValueAtTime(0.06, t + 0.012);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    b.connect(bg).connect(out); b.start(t + 0.01); b.stop(t + 0.04);
  }

  /** 再生中每幀呼叫：progress 0~1。高溫嘶嘶蒸汽＋音調逐漸升高的能量編織共鳴。
   *  停止呼叫 0.25 秒後自動淡出；也可以手動 stopRegenLoop()。 */
  playRegenLoop(progress = 0) {
    const ac = this._audio(); if (!ac) return;
    const p = Math.max(0, Math.min(1, +progress || 0));
    this._loopIdle = 0;
    const t = ac.currentTime;
    if (!this._loop) {
      const g = ac.createGain(); g.gain.value = 0.0001; g.connect(this.master);
      // 嘶嘶蒸汽
      const n = this._noiseSrc(ac); n.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3800;
      const hg = ac.createGain(); hg.gain.value = 0.0;
      n.connect(hp).connect(hg).connect(g);
      // 能量共鳴：三角波＋微走音正弦，過低通
      const o1 = ac.createOscillator(), o2 = ac.createOscillator();
      o1.type = 'triangle'; o2.type = 'sine'; o2.detune.value = 9;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
      const rg = ac.createGain(); rg.gain.value = 0.0;
      o1.connect(lp); o2.connect(lp); lp.connect(rg).connect(g);
      // 顫音 LFO（越接近完成越快）
      const lfo = ac.createOscillator(), lg = ac.createGain();
      lfo.frequency.value = 5; lg.gain.value = 0.02;
      lfo.connect(lg).connect(rg.gain);
      n.start(t); o1.start(t); o2.start(t); lfo.start(t);
      g.gain.setTargetAtTime(1, t, 0.05);
      this._loop = { g, n, hissHp: hp, hg, o1, o2, lp, rg, lfo, lg };
    }
    const L = this._loop;
    const f = 170 + 560 * p * p + 120 * p;
    L.o1.frequency.setTargetAtTime(f, t, 0.05);
    L.o2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
    L.lp.frequency.setTargetAtTime(600 + 3200 * p, t, 0.05);
    L.rg.gain.setTargetAtTime(0.025 + 0.05 * p, t, 0.05);           // 再生持續音放輕（原 0.05+0.1p）
    L.hg.gain.setTargetAtTime(0.02 + 0.02 * (1 - p), t, 0.05);      // 嘶嘶聲放輕（原 0.06+0.05(1-p)）
    L.hissHp.frequency.setTargetAtTime(3800 + 2200 * p, t, 0.05);
    L.lfo.frequency.setTargetAtTime(5 + 12 * p, t, 0.05);
  }

  stopRegenLoop(immediate = false) {
    const L = this._loop; if (!L) return;
    this._loop = null;
    const ac = this.ac; if (!ac) return;
    const t = ac.currentTime, end = t + (immediate ? 0.03 : 0.18);
    try {
      L.g.gain.cancelScheduledValues(t);
      L.g.gain.setTargetAtTime(0.0001, t, immediate ? 0.008 : 0.05);
      for (const node of [L.n, L.o1, L.o2, L.lfo]) node.stop(end + 0.05);
    } catch (_) { /* 已停止就算了 */ }
  }

  /** 長好瞬間「鏘！」：不和諧泛音金屬鈴＋向上彈的音高＋短噪音起音 */
  playRegenComplete() {
    const ac = this._audio(); if (!ac) return;
    this.stopRegenLoop();
    const t = ac.currentTime + 0.005, out = this.master;
    const base = 1320;
    const partials = [[1, 0.22, 0.55], [2.76, 0.11, 0.32], [5.4, 0.06, 0.18], [0.5, 0.08, 0.4]];
    for (const [ratio, amp, dec] of partials) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = base * ratio;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.02);
    }
    const up = ac.createOscillator(), ug = ac.createGain();
    up.type = 'triangle';
    up.frequency.setValueAtTime(520, t); up.frequency.exponentialRampToValueAtTime(1500, t + 0.07);
    ug.gain.setValueAtTime(0.0001, t); ug.gain.exponentialRampToValueAtTime(0.14, t + 0.01);
    ug.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    up.connect(ug).connect(out); up.start(t); up.stop(t + 0.13);
    const n = this._noiseSrc(ac), hp = ac.createBiquadFilter(), ng = ac.createGain();
    hp.type = 'highpass'; hp.frequency.value = 5000;
    ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.18, t + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(hp).connect(ng).connect(out); n.start(t, Math.random() * 0.5); n.stop(t + 0.06);
  }

  // ───────────────────────────── 內部：粒子 ─────────────────────────────

  _stepLimb(L, h) {
    const o = this.opts;
    const drag = Math.exp(-o.airDrag * h * 0.35);
    L.vx *= drag; L.vy = L.vy * drag + o.gravity * h;
    L.av *= Math.exp(-0.25 * h);
    const half = L.thick * 0.5;
    const nx = L.x + L.vx * h, ny = L.y + L.vy * h;
    // 撞牆（建築外緣／左右邊界）：水平反彈
    const edge = nx + Math.sign(L.vx || 1) * L.len * 0.35;
    if (this._solid(edge, L.y) || nx < o.worldMinX || nx > o.worldMaxX) {
      L.vx = -L.vx * 0.5; L.av = -L.av * 0.7;
      this._smallSplat(L.x, L.y, 2);
    } else L.x = nx;
    // 撞地／樓板：垂直反彈＋翻滾
    if (L.vy > 0 && this._solid(L.x, ny + half)) {
      L.y = this._floorAt(L.x, ny + half) - half;
      const impact = L.vy;
      L.vy = -impact * o.restitution;
      L.vx *= o.friction;
      L.av = L.av * 0.55 + L.vx * 0.035;
      L.bounces++;
      if (impact > 260) this._smallSplat(L.x, L.y + half, Math.min(5, 1 + Math.round(impact / 300)), true);
      if (Math.abs(L.vy) < 90 && Math.abs(L.vx) < 40) {
        L.state = 'rest'; L.vx = L.vy = 0; L.av = 0;
        L.ang = snapFlat(L.ang);
      }
    } else if (L.vy < 0 && this._solid(L.x, ny - half)) {
      L.vy = -L.vy * 0.3;   // 撞天花板
    } else L.y = ny;
  }

  _push(p) {
    if (this.parts.length >= this.opts.maxParticles) this.parts.shift();
    this.parts.push(p);
  }

  _drop(x, y, vx, vy, size = 1) {
    const S = STYLES[this.opts.styleMode] || STYLES.crimson_gore, R = this._rng();
    return { k: 'drop', x, y, vx, vy, r: (1.6 + R * 2.6) * size, life: 1.6, t: 0,
      col: S.drop[(R * S.drop.length) | 0], hi: R < 0.3 };
  }

  _burstAt(x, y, vx, vy, power) {
    const R = () => this._rng();
    const dir = Math.atan2(vy || -1, vx || 0.0001);
    const nDrops = Math.round(26 * power), nShards = Math.round(10 * power);
    for (let i = 0; i < nDrops; i++) {
      const a = dir + (R() - 0.5) * 2.4, sp = 180 + R() * 620 * power;
      this._push(this._drop(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 120, 0.6 + R() * 1.4));
    }
    const S = STYLES[this.opts.styleMode] || STYLES.crimson_gore;
    for (let i = 0; i < nShards; i++) {
      const a = R() * TAU, sp = 260 + R() * 520 * power;
      this._push({ k: 'shard', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 160,
        r: 2.5 + R() * 4, life: 0.9, t: 0, rot: R() * TAU, col: S.drop[(R() * S.drop.length) | 0] });
    }
    // 白色閃裂（高光短線）
    for (let i = 0; i < 6; i++) {
      const a = dir + (R() - 0.5) * 3.2, sp = 700 + R() * 500;
      this._push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, col: '#ffffff', life: 0.12 + R() * 0.08, t: 0 });
    }
  }

  _smallSplat(x, y, n, toGround = false) {
    const R = () => this._rng();
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (R() - 0.5) * 2.2, sp = 90 + R() * 200;
      this._push(this._drop(x, y - 2, Math.cos(a) * sp, Math.sin(a) * sp, 0.5 + R() * 0.7));
    }
    if (toGround) this._stain(x, y, 5 + n * 2);
  }

  _stain(x, y, r) {
    const R = () => this._rng();
    if (this.stains.length >= this.opts.maxStains) this.stains.shift();
    const spikes = [];
    const k = 2 + ((R() * 3) | 0);
    for (let i = 0; i < k; i++) spikes.push({ dx: (R() - 0.5) * r * 2.6, h: 1 + R() * 2.5, w: 1.5 + R() * 2 });
    this.stains.push({ x, y, r: Math.min(14, r), t: 0, spikes });
  }

  // ───────────────────────────── 內部：碰撞 ─────────────────────────────

  _solid(x, y) {
    if (y >= this.opts.groundY) return true;
    const f = this.opts.solidAt;
    if (typeof f !== 'function') return false;
    try { return !!f(x, y); } catch (_) { return false; }
  }
  _solidBelow(x, y) { return this._solid(x, y); }
  /** 從 y 往上找到第一個非實心點（就是表面），最多往上找 40px */
  _floorAt(x, y) {
    if (typeof this.opts.solidAt !== 'function') return Math.min(y, this.opts.groundY);
    let yy = Math.min(y, this.opts.groundY);
    for (let i = 0; i < 40 && this._solid(x, yy - 1); i++) yy -= 1;
    return yy;
  }

  // ───────────────────────────── 內部：繪圖 ─────────────────────────────

  _drawLimb(ctx, L, S) {
    const ashK = L.state === 'ash' ? Math.min(1, L.ashT / this.opts.ashSec) : 0;
    const alpha = 1 - ashK;
    if (alpha <= 0) return;
    // 斷口拖煙：細長，越舊越淡
    if (L.trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < L.trail.length; i++) {
        const a = L.trail[i - 1], b = L.trail[i], k = 1 - b.t / 0.32;
        if (k <= 0) continue;
        ctx.globalAlpha = k * 0.45 * alpha;
        ctx.strokeStyle = S.smoke + '1)'; ctx.lineWidth = 5 * k + 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.globalAlpha = k * 0.9 * alpha;
        ctx.strokeStyle = S.trail + '1)'; ctx.lineWidth = 1.6 * k + 0.4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(L.x, L.y);
    ctx.rotate(L.ang);
    if (L.facing < 0) ctx.scale(1, -1);
    ctx.translate(-L.len / 2, 0);
    ctx.globalAlpha = alpha;
    const len = L.len, th = L.thick;
    const manga = this.opts.styleMode === 'manga_ink';
    const fill = ashK > 0 ? mix(L.color, '#4a4a4a', ashK) : (manga ? '#0a0a0a' : shade(L.color, -0.18));
    ctx.fillStyle = fill;
    ctx.strokeStyle = S.limbOutline; ctx.lineWidth = manga ? 1.6 : 1.4; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (L.type === 'arm') {
      // 前臂：斷口在 0，往 len 延伸，尾端是拳頭
      roundRectPath(ctx, 0, -th / 2, len - th * 0.9, th, th * 0.35);
      ctx.fill(); ctx.stroke();
      // 拳頭（略大方塊＋指節線）
      const fx = len - th * 1.2, fs = th * 1.45;
      ctx.beginPath(); roundRectPath(ctx, fx, -fs / 2, fs, fs, fs * 0.3);
      ctx.fill(); ctx.stroke();
      ctx.globalAlpha = alpha * 0.55; ctx.lineWidth = 1;
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(fx + fs * 0.62, -fs / 2 + (fs / 3) * i); ctx.lineTo(fx + fs * 0.95, -fs / 2 + (fs / 3) * i); ctx.stroke();
      }
      ctx.globalAlpha = alpha;
    } else {
      // 小腿：斷口在 0，尾端腳掌朝下（-y 往上；facing 已鏡像）
      roundRectPath(ctx, 0, -th / 2, len - th * 0.4, th, th * 0.4);
      ctx.fill(); ctx.stroke();
      const ax = len - th * 0.55;
      ctx.beginPath();
      ctx.moveTo(ax - th * 0.2, -th * 0.6);
      ctx.lineTo(ax + th * 0.75, -th * 0.6);
      ctx.quadraticCurveTo(ax + th * 0.95, th * 0.6, ax + th * 0.7, th * 1.5);
      ctx.lineTo(ax - th * 0.05, th * 1.5);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    // 斷口：鋸齒撕裂面（暗紅／墨黑）＋白色高光閃裂
    if (ashK < 0.6) {
      ctx.fillStyle = S.stump;
      ctx.beginPath();
      ctx.moveTo(2, -th / 2 - 1);
      const teeth = 4;
      for (let i = 0; i <= teeth; i++) {
        const yy = -th / 2 - 1 + ((th + 2) * i) / teeth;
        ctx.lineTo(i % 2 ? -3.5 : 0.5, yy);
      }
      ctx.lineTo(3, th / 2 + 1);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = S.stumpRim; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-2.5, -th * 0.25); ctx.lineTo(0.5, 0); ctx.lineTo(-2, th * 0.3); ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  _drawPart(ctx, p, S) {
    const k = p.t / p.life;
    if (p.k === 'drop') {
      // 水滴：沿速度方向拉長的淚滴形
      const sp = Math.hypot(p.vx, p.vy), a = Math.atan2(p.vy, p.vx);
      const stretch = 1 + Math.min(2.2, sp / 380);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      ctx.globalAlpha = Math.min(1, (1 - k) * 1.6);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.moveTo(p.r * stretch * 1.4, 0);
      ctx.quadraticCurveTo(0, -p.r, -p.r, 0);
      ctx.quadraticCurveTo(0, p.r, p.r * stretch * 1.4, 0);
      ctx.fill();
      if (S.dropOutline) { ctx.strokeStyle = S.dropOutline; ctx.lineWidth = 0.9; ctx.stroke(); }
      if (p.hi) { ctx.fillStyle = S.highlight; ctx.globalAlpha *= 0.9; ctx.fillRect(-p.r * 0.3, -p.r * 0.45, p.r * 0.7, Math.max(0.8, p.r * 0.3)); }
      ctx.restore();
    } else if (p.k === 'shard') {
      // 撕裂狀碎片：不規則三角
      p.rot += 0.3;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = 1 - k; ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.moveTo(p.r * 1.6, 0); ctx.lineTo(-p.r * 0.6, -p.r * 0.7); ctx.lineTo(-p.r * 0.2, p.r * 0.9); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = S.highlight; ctx.lineWidth = 0.8; ctx.globalAlpha = (1 - k) * 0.7;
      ctx.beginPath(); ctx.moveTo(p.r * 1.6, 0); ctx.lineTo(-p.r * 0.6, -p.r * 0.7); ctx.stroke();
      ctx.restore();
    } else if (p.k === 'spark') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = p.col; ctx.lineWidth = 2 * (1 - k) + 0.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
    } else if (p.k === 'steam') {
      const a = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * 0.75;
      ctx.globalAlpha = a; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = a * 0.5; ctx.fillStyle = '#e8f4ff';
      ctx.beginPath(); ctx.arc(p.x + p.r * 0.35, p.y - p.r * 0.3, p.r * 0.6, 0, TAU); ctx.fill();
    } else if (p.k === 'arc') {
      // 電弧：閃爍的鋸齒折線
      if (((p.t * 60) | 0) % 3 === 2) return;
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      const segs = 5, c = Math.cos(p.a), s = Math.sin(p.a);
      let rs = p.seed + ((p.t * 30) | 0);
      for (let i = 1; i <= segs; i++) {
        rs = (rs * 9301 + 49297) % 233280;
        const off = (rs / 233280 - 0.5) * 12, d = (p.len * i) / segs;
        ctx.lineTo(p.x + c * d - s * off, p.y + s * d + c * off);
      }
      ctx.stroke();
      ctx.strokeStyle = p.col; ctx.lineWidth = 3.5; ctx.globalAlpha = (1 - k) * 0.35; ctx.stroke();
    } else if (p.k === 'ash') {
      ctx.globalAlpha = (1 - k) * 0.8; ctx.fillStyle = k < 0.3 ? '#ff8a3a' : '#8a8a8a';
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin);
      ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ───────────────────────────── 內部：音訊 ─────────────────────────────

  _audio() {
    if (this.muted) return null;
    if (this.ac) { if (this.ac.state === 'suspended' && this.ac.resume) this.ac.resume().catch(() => {}); return this.ac; }
    if (!this.opts.autoCreateAudio) return null;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try { this._initAudio(new AC()); } catch (_) { return null; }
    return this.ac;
  }
  _initAudio(ac, dest = null) {
    this.ac = ac;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.12;
    this.master = ac.createGain();
    this.master.gain.value = this.opts.volume;
    this.master.connect(comp).connect(dest || ac.destination);
  }
  _noiseSrc(ac) {
    if (!this._noise) {
      const len = Math.floor(ac.sampleRate * 1);
      const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    const s = ac.createBufferSource(); s.buffer = this._noise; return s;
  }
}

// ───────────────────────────── 小工具（全在 IIFE 內，不污染全域） ─────────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function easeOut(k) { return 1 - (1 - k) * (1 - k); }
/** 斷口位置：斷肢以中心為原點自轉，斷口在長軸的 -len/2 那端 */
function stumpPos(L) { const h = L.len / 2; return { x: L.x - Math.cos(L.ang) * h, y: L.y - Math.sin(L.ang) * h }; }
/** 躺平：把角度吸到最近的水平方向（0 或 π），讓斷肢「躺」在地上 */
function snapFlat(a) {
  a = ((a % TAU) + TAU) % TAU;
  return Math.abs(a - Math.PI) < Math.PI / 2 ? Math.PI : 0;
}
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xd0d0d0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, amt) {
  const [r, g, b] = hexRgb(hex), f = amt < 0 ? 0 : 255, k = Math.abs(amt);
  return `rgb(${Math.round(r + (f - r) * k)},${Math.round(g + (f - g) * k)},${Math.round(b + (f - b) * k)})`;
}
function mix(a, b, k) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(A[1] + (B[1] - A[1]) * k)},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
}

if (root) root.OverdriveLimbFX = OverdriveLimbFX;
if (typeof module !== 'undefined' && module.exports) module.exports = { OverdriveLimbFX };
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);

/* ─────────────────────── 5 行極簡串接小抄（交給整合的人） ───────────────────────
 1. index.html 在 game.js 前加 <script src="src/limbRegenFX.js"></script>；Game 建構時 this.limbFX = new OverdriveLimbFX({ groundY: this.world.groundY, solidAt: (x, y) => this.world.solidAt(x, y) });
 2. 每幀：this.limbFX.update(dt)；畫完角色、相機變換還沒還原前：this.limbFX.render(ctx)
 3. 受傷斷肢：this.limbFX.spawnSeveredLimb({ x, y, vx, vy, limbType: 'arm' 或 'leg', color: f.color, facing: f.facing }); this.limbFX.playDismember();
 4. 再生中每幀：this.limbFX.playRegenLoop(進度 0~1)；長好：this.limbFX.spawnRegenBurst(x, y, f.color); this.limbFX.playRegenComplete();
 5. 按 R 重置／新局：this.limbFX.reset();   （選配：this.limbFX.setStyle('manga_ink') 切黑白漫畫墨汁風）
─────────────────────────────────────────────────────────────────────────── */
