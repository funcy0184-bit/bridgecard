// =====================================================================
// V5.0 OVERDRIVE IMPACT — 地下黑市賭場漫畫風 UI 與 Web Audio 音效模組
//   - 零外部圖檔／字型、純原生 DOM + CSS（odc- 前綴，z-index 8600~9100）
//   - 純表現層：只讀取 casino.getSnapshot() 並透過 callbacks 回報玩家操作
//   - 完整相容 ES Module 與 window.OverdriveCasinoUI 全域掛載
// =====================================================================

const P = 'odc';

const ARCH_META = {
  SUMMONER: { zh: '百鬼之主', color: '#a855f7', icon: '😈' },
  OVERCHARGE: { zh: '全鍵蓄力', color: '#ff4d2e', icon: '💥' },
  EARTH: { zh: '地葬操岩', color: '#f59e0b', icon: '🪨' },
  PRISM: { zh: '鏡界', color: '#2dd4bf', icon: '🪞' },
};

const ARCH_ORDER = ['OVERCHARGE', 'SUMMONER', 'EARTH', 'PRISM'];

const SIDE_BET_LABELS = {
  dismember: { title: '斷肢血戰', desc: '本場出現 ≥1 次斷肢' },
  demolition3Plus: { title: '狂拆三棟樓', desc: '本場崩塌 ≥3 棟建築' },
  parryRegen: { title: '招架再生', desc: '觸發 ≥1 次精準格擋再生' },
  final30Finish: { title: '終局 30 秒決勝', desc: '最後 30 秒內分出勝負' },
};

const PENALTY_LABELS = {
  sever_arm: { name: '開局斷右臂', desc: '下場開局缺失右臂，需靠格擋或脫戰再生' },
  hp_minus_20: { name: '開局血量 -20%', desc: '下場最大血量折損 20%' },
};

const CARD_STYLE = {
  archetype_upgrade: { cls: 'gold', tag: '⭐ 流派進化' },
  tactical_mod: { cls: 'white', tag: '⚙️ 黑市詞條' },
  forbidden_drug: { cls: 'red', tag: '☠️ 地下禁藥' },
  cross_slot_graft: { cls: 'neon', tag: '🧬 跨流派嫁接' },
};

const CSS = `
.${P}-root{position:fixed;inset:0;z-index:8600;pointer-events:none;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none}
.${P}-root *{box-sizing:border-box}
.${P}-screen{position:absolute;inset:0;pointer-events:auto;display:flex;flex-direction:column;justify-content:space-between;gap:12px;padding:16px 20px;overflow-y:auto;background:radial-gradient(ellipse at 50% 30%,rgba(22,10,36,.84),rgba(5,4,10,.95) 75%);backdrop-filter:blur(4px)}
.${P}-screen::before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(-60deg,rgba(255,255,255,.022) 0 2px,transparent 2px 14px)}
.${P}-screen>*{position:relative;z-index:1}
.${P}-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-bottom:2px solid rgba(255,212,0,.35);padding-bottom:10px}
.${P}-brand{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.${P}-badge{font:italic 900 18px/1 system-ui,sans-serif;background:#ffd400;color:#000;padding:6px 14px 5px;border:2px solid #000;transform:skewX(-12deg);box-shadow:3px 3px 0 #000}
.${P}-round{font:900 16px/1.1 inherit;color:#fff;text-shadow:2px 2px 0 #000}
.${P}-chips{font:italic 900 20px/1 system-ui,sans-serif;background:#161224;border:2px solid #ffd400;color:#ffd400;padding:6px 14px;transform:skewX(-10deg);box-shadow:3px 3px 0 #000}
.${P}-btn{appearance:none;border:2px solid #000;background:#221c30;color:#fff;padding:7px 14px;font:900 13px/1.1 inherit;cursor:pointer;transform:skewX(-10deg);box-shadow:3px 3px 0 #000;transition:transform .08s,filter .08s,background .1s}
.${P}-btn:hover:not(:disabled){filter:brightness(1.14);transform:skewX(-10deg) translateY(-1px)}
.${P}-btn:disabled{opacity:.42;cursor:not-allowed}
.${P}-btn.${P}-on{background:#ffd400;color:#000}
.${P}-btn.${P}-red{background:#ff2e4d;color:#fff}
.${P}-btn.${P}-blue{background:#2ee6ff;color:#000}
.${P}-btn.${P}-cta{background:linear-gradient(135deg,#ffd400,#ff8c00);color:#000;font-size:17px;padding:12px 28px;box-shadow:4px 4px 0 #000,inset 0 -4px 0 #ff2e4d}
.${P}-btn.${P}-ghost{background:rgba(255,255,255,.08);color:#dcd6ea;border-color:rgba(255,255,255,.35)}
.${P}-vsgrid{display:grid;grid-template-columns:minmax(0,1fr) 128px minmax(0,1fr);gap:14px;align-items:stretch;max-width:1180px;width:100%;margin:0 auto}
.${P}-fcard{background:linear-gradient(160deg,rgba(28,22,42,.92),rgba(12,10,20,.95));border:3px solid #000;box-shadow:5px 5px 0 #000;padding:14px 16px;display:flex;flex-direction:column;gap:8px;position:relative}
.${P}-fcard[data-side="p1"]{border-color:#ff2e4d}
.${P}-fcard[data-side="p2"]{border-color:#2ee6ff}
.${P}-fhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.${P}-ftag{font:italic 900 13px/1 system-ui,sans-serif;padding:4px 10px;border:2px solid #000;transform:skewX(-12deg)}
.${P}-fcard[data-side="p1"] .${P}-ftag{background:#ff2e4d;color:#fff}
.${P}-fcard[data-side="p2"] .${P}-ftag{background:#2ee6ff;color:#000}
.${P}-odds{font:italic 900 32px/1 system-ui,sans-serif;color:#ffd400;text-shadow:3px 3px 0 #000}
.${P}-fname{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.${P}-fname b{font-size:22px;font-weight:900}
.${P}-lv{font:italic 900 13px/1 system-ui,sans-serif;background:#fff;color:#000;padding:3px 8px;border:2px solid #000}
.${P}-fsub{font-size:12px;color:#cfc9dd}
.${P}-chipsrow{display:flex;flex-wrap:wrap;gap:6px}
.${P}-tagpill{font-size:11px;font-weight:800;padding:3px 8px;border:1.5px solid #000;background:#261f38;color:#e7e1f5}
.${P}-tagpill.neon{background:#4c1d95;color:#f0abfc;border-color:#d946ef}
.${P}-tagpill.red{background:#7f1d1d;color:#fecaca;border-color:#ef4444}
.${P}-tagpill.gold{background:#78350f;color:#fde68a;border-color:#f59e0b}
.${P}-vscenter{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center}
.${P}-vsbig{font:italic 900 52px/.9 system-ui,sans-serif;color:#ffd400;-webkit-text-stroke:2.5px #000;text-shadow:4px 4px 0 #000,6px 6px 0 #ff2e4d;transform:skewX(-14deg) rotate(-5deg)}
.${P}-wagerbox{max-width:1180px;width:100%;margin:0 auto;display:grid;grid-template-columns:1.25fr 1fr;gap:14px}
.${P}-panel{background:rgba(14,11,24,.9);border:2px solid rgba(255,255,255,.22);box-shadow:4px 4px 0 #000;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.${P}-ptitle{font-weight:900;font-size:14px;color:#ffd400;letter-spacing:.04em;display:flex;justify-content:space-between;align-items:center}
.${P}-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.${P}-sbet{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;background:rgba(255,255,255,.04);border:1.5px solid rgba(255,255,255,.14)}
.${P}-sbet-info{display:flex;flex-direction:column;gap:2px}
.${P}-sbet-info b{font-size:13px}
.${P}-sbet-info small{font-size:11px;color:#bdb6cc}
.${P}-foot{max-width:1180px;width:100%;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:4px}
.${P}-err{color:#ff6b81;font-weight:900;font-size:13px}
.${P}-warn{background:rgba(220,38,38,.22);border:1.5px solid #ef4444;color:#fecaca;padding:5px 10px;font-size:12px;font-weight:800}

/* LIVE HUD (bottom edge only — keeps 85%+ arena completely unobstructed) */
.${P}-live{position:fixed;left:12px;right:12px;bottom:10px;z-index:8650;pointer-events:none;display:flex;align-items:flex-end;justify-content:space-between;gap:8px;flex-wrap:wrap}
.${P}-lgrp{pointer-events:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:rgba(8,6,16,.84);border:2px solid rgba(255,212,0,.45);padding:6px 10px;box-shadow:3px 3px 0 #000;transition:opacity .18s}
.${P}-lgrp.${P}-dim{opacity:.22;pointer-events:none}
.${P}-lstat{font-size:12px;font-weight:800;display:flex;align-items:center;gap:8px;white-space:nowrap}
.${P}-lstat b{color:#ffd400}
.${P}-ivbtn{appearance:none;border:1.5px solid #000;background:#231b35;color:#fff;padding:5px 9px;font:900 11.5px/1.15 inherit;cursor:pointer;box-shadow:2px 2px 0 #000;display:flex;flex-direction:column;align-items:center;min-width:74px;transition:transform .08s,background .1s}
.${P}-ivbtn:hover:not(:disabled){background:#372a54;transform:translateY(-1px)}
.${P}-ivbtn:disabled{opacity:.38;cursor:not-allowed}
.${P}-ivbtn small{font-size:10px;color:#ffd400;margin-top:2px}
.${P}-takebtn{appearance:none;border:3px solid #000;background:linear-gradient(135deg,#ff2e4d,#ff8800);color:#fff;padding:8px 16px;font:italic 900 15px/1.1 inherit;cursor:pointer;transform:skewX(-12deg);box-shadow:4px 4px 0 #000;display:flex;flex-direction:column;align-items:center;gap:2px}
.${P}-takebtn.${P}-clutch{background:linear-gradient(135deg,#ffd400,#ff2e4d);color:#000;animation:${P}-pulse .75s infinite alternate}
.${P}-takebtn small{font-style:normal;font-size:10.5px;opacity:.92}
.${P}-takebtn:disabled{opacity:.45;cursor:not-allowed}
.${P}-humanpill{background:#ff2e4d;color:#fff;border:2px solid #000;padding:6px 12px;font:italic 900 13px/1 system-ui,sans-serif;transform:skewX(-10deg);box-shadow:3px 3px 0 #000}
@keyframes ${P}-pulse{from{box-shadow:0 0 8px #ffd400,4px 4px 0 #000}to{box-shadow:0 0 22px #ff2e4d,4px 4px 0 #000}}

/* 0.35s TAKEOVER MANGA IMPACT SPLASH */
.${P}-splash{position:fixed;inset:0;z-index:9100;pointer-events:none;display:none;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(255,255,255,.18),rgba(0,0,0,.72))}
.${P}-splash.${P}-show{display:flex}
.${P}-splash-band{width:140%;padding:22px 0;text-align:center;background:#000;border-top:6px solid #fff;border-bottom:6px solid #fff;transform:skewY(-7deg);box-shadow:0 12px 40px rgba(0,0,0,.85)}
.${P}-splash.${P}-clutch .${P}-splash-band{background:#ffd400;border-color:#000}
.${P}-splash-txt{font:italic 900 clamp(34px,6.5vw,82px)/1 system-ui,sans-serif;letter-spacing:.05em;color:#fff;-webkit-text-stroke:2px #000;text-shadow:5px 5px 0 #ff2e4d}
.${P}-splash.${P}-clutch .${P}-splash-txt{color:#000;-webkit-text-stroke:2px #fff;text-shadow:5px 5px 0 #ff2e4d}
.${P}-splash-sub{font:900 16px/1.2 inherit;color:#ffd400;margin-top:6px;letter-spacing:.12em}
.${P}-splash.${P}-clutch .${P}-splash-sub{color:#000}

/* SETTLEMENT & DRAFT & END SCREENS */
.${P}-cardbox{max-width:980px;width:100%;margin:auto;background:rgba(12,10,22,.94);border:3px solid #ffd400;box-shadow:6px 6px 0 #000;padding:20px 24px;display:flex;flex-direction:column;gap:14px}
.${P}-ledger{display:flex;flex-direction:column;gap:6px;border-top:1px solid rgba(255,255,255,.15);border-bottom:1px solid rgba(255,255,255,.15);padding:10px 0;font-size:14px}
.${P}-lrow{display:flex;justify-content:space-between;gap:10px}
.${P}-pos{color:#4ade80;font-weight:900}
.${P}-neg{color:#fb7185;font-weight:900}
.${P}-draftgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;max-width:1120px;width:100%;margin:auto}
.${P}-dcard{text-align:left;cursor:pointer;background:linear-gradient(165deg,#1d172e,#0e0b18);border:3px solid #fff;box-shadow:5px 5px 0 #000;padding:16px;display:flex;flex-direction:column;gap:8px;color:#fff;transition:transform .1s,box-shadow .1s}
.${P}-dcard:hover{transform:translateY(-4px);box-shadow:8px 8px 0 #000}
.${P}-dcard.gold{border-color:#ffd400;background:linear-gradient(165deg,#3b2809,#140f08)}
.${P}-dcard.red{border-color:#ef4444;background:linear-gradient(165deg,#3b0d14,#14080a)}
.${P}-dcard.neon{border-color:#e879f9;background:linear-gradient(165deg,#2e1065,#12091f)}
.${P}-dcard.white{border-color:#38bdf8;background:linear-gradient(165deg,#0f2942,#0a121f)}
.${P}-dtag{font:900 11px/1 inherit;padding:3px 8px;align-self:flex-start;border:1.5px solid #000;background:#fff;color:#000}
.${P}-dcard.gold .${P}-dtag{background:#ffd400}
.${P}-dcard.red .${P}-dtag{background:#ef4444;color:#fff}
.${P}-dcard.neon .${P}-dtag{background:#e879f9;color:#000}
.${P}-dcard.white .${P}-dtag{background:#38bdf8;color:#000}
.${P}-dname{font-size:19px;font-weight:900;line-height:1.2}
.${P}-ddesc{font-size:12.5px;color:#ded8ec;line-height:1.45}
.${P}-ddiff{margin-top:auto;padding-top:8px;border-top:1px dashed rgba(255,255,255,.22);font-size:11.5px;color:#fde68a;line-height:1.45}
.${P}-loanbox{background:rgba(127,29,29,.42);border:2px solid #ef4444;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
@media (max-width:860px){.${P}-vsgrid,.${P}-wagerbox,.${P}-draftgrid{grid-template-columns:1fr}}
@media (orientation:landscape) and (min-width:600px) and (max-width:860px){.${P}-vsgrid{grid-template-columns:minmax(0,1fr) 84px minmax(0,1fr)}.${P}-wagerbox{grid-template-columns:1fr 1fr}.${P}-draftgrid{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}}

/* 手機：資訊移到血條下方、按鈕縮成底部一條，中間戰場留給打架 */
@media (pointer:coarse),(max-width:860px),(max-height:500px){
.${P}-key{display:none}
.${P}-screen{padding:10px 12px;gap:8px}
.${P}-foot:has([data-act="lock-and-fight"]){position:sticky;bottom:-10px;z-index:2;padding:8px 0;background:linear-gradient(transparent,rgba(5,4,10,.95) 25%)}
.${P}-live{left:6px;right:6px;bottom:max(6px,env(safe-area-inset-bottom));flex-wrap:nowrap;gap:5px}
.${P}-lgrp{padding:4px 5px;gap:4px;box-shadow:none;border-width:1px}
.${P}-lgrp:first-child{position:fixed;top:50px;left:50%;transform:translateX(-50%);flex-wrap:nowrap;white-space:nowrap;width:max-content}
.${P}-lstat{font-size:10.5px;gap:6px}
.${P}-lgrp:nth-child(2){flex:1 1 auto;min-width:0}
.${P}-lgrp:nth-child(2) .${P}-btn{min-height:38px}
.${P}-ivbtn{flex:1 1 56px;min-width:0;min-height:40px;padding:4px 3px;font-size:10.5px}
.${P}-takebtn{padding:7px 10px;font-size:13px;min-height:44px}
.${P}-humanlive .${P}-lgrp:nth-child(2){display:none}
.${P}-humanlive .${P}-lgrp:last-child{position:fixed;top:86px;left:50%;transform:translateX(-50%);flex-wrap:nowrap;white-space:nowrap;width:max-content}
}
@media (max-width:600px) and (orientation:portrait){
.${P}-live{flex-direction:column;align-items:stretch}.${P}-takebtn{width:100%}
.${P}-lgrp:first-child{top:122px}.${P}-humanlive .${P}-lgrp:last-child{top:160px}
}
`;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtOdds(v) {
  return `${Number(v || 1).toFixed(2)}x`;
}

// ── Native Web Audio SFX（零外部音檔，使用者互動時自動解鎖） ──
class CasinoAudio {
  constructor() {
    this.ac = null;
    this.out = null;
  }
  unlock() {
    try {
      if (typeof window === 'undefined') return;
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ac = new AC();
        this.out = this.ac.createGain();
        this.out.gain.value = 0.42;
        this.out.connect(this.ac.destination);
      }
      if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    } catch { this.ac = null; }
  }
  ready() { return !!(this.ac && this.ac.state === 'running'); }
  _tone(freq, freqEnd, dur, type = 'triangle', peak = 0.14, delay = 0) {
    if (!this.ready()) return;
    try {
      const ac = this.ac, t = ac.currentTime + delay;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (freqEnd && freqEnd !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.out);
      o.start(t); o.stop(t + dur + 0.02);
    } catch { /* ignore */ }
  }
  sfxChip() {
    this.unlock();
    this._tone(1680, 2120, 0.055, 'triangle', 0.11, 0);
    this._tone(2460, 2240, 0.045, 'sine', 0.07, 0.03);
  }
  sfxSiren() {
    this.unlock();
    this._tone(520, 920, 0.16, 'sawtooth', 0.09, 0);
    this._tone(920, 480, 0.18, 'sawtooth', 0.09, 0.16);
  }
  sfxTakeover(isClutch = false) {
    this.unlock();
    // 唱片煞車下墜 + 心跳低音重擊
    this._tone(isClutch ? 980 : 720, 95, 0.24, 'sawtooth', 0.16, 0);
    this._tone(110, 42, 0.32, 'sine', 0.24, 0.05);
    if (isClutch) this._tone(1320, 1760, 0.22, 'triangle', 0.12, 0.12);
  }
  sfxCard() {
    this.unlock();
    this._tone(660, 990, 0.14, 'triangle', 0.12, 0);
    this._tone(1320, 1760, 0.18, 'sine', 0.09, 0.08);
  }
  sfxWin() {
    this.unlock();
    [523, 659, 784, 1046].forEach((f, i) => this._tone(f, f * 1.02, 0.22, 'triangle', 0.12, i * 0.07));
  }
  sfxLoan() {
    this.unlock();
    this._tone(180, 82, 0.36, 'sawtooth', 0.15, 0);
    this._tone(120, 55, 0.42, 'sine', 0.18, 0.08);
  }
}

export class CasinoOverlayUI {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.sfx = new CasinoAudio();
    this.root = null;
    this.splashEl = null;
    this.liveEl = null;
    this.screenEl = null;
    this.visible = false;
    this.lastState = null;
    this.errorMsg = '';

    // Pre-match interactive form state
    this.form = {
      side: 'p1',
      mainAmount: 200,
      sideBets: {},
      parlayKind: '',      // '' | 'main_win_2' | 'demolition_2'
      parlayAmount: 100,
    };

    this._keyHandler = null;
    this._splashTimer = null;
    this._cardMap = new Map();
    this._tuning = null;
  }

  setTuning(tuningData) {
    this._tuning = tuningData;
    this._cardMap.clear();
    const pool = (tuningData && tuningData.draftPool) || [];
    for (const c of pool) if (c && c.id) this._cardMap.set(c.id, c);
  }

  mount(container) {
    if (typeof document === 'undefined') return this;
    if (this.root) return this;
    if (!document.getElementById(`${P}-style`)) {
      const st = document.createElement('style');
      st.id = `${P}-style`;
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const host = container || document.body;
    const root = document.createElement('div');
    root.className = `${P}-root`;
    root.style.display = 'none';

    const screen = document.createElement('div');
    screen.className = `${P}-screen`;
    screen.style.display = 'none';
    screen.addEventListener('click', e => this._onClick(e));

    const live = document.createElement('div');
    live.className = `${P}-live`;
    live.style.display = 'none';
    // 這排按鈕每 0.1 秒重建一次；按著的時候先不重建，不然按下跟放開不是同一顆按鈕，點擊會被瀏覽器丟掉
    live.addEventListener('pointerdown', () => { this._liveHeldAt = Date.now(); });
    live.addEventListener('click', e => { this._liveHeldAt = 0; this._onClick(e); });
    if (typeof window !== 'undefined') {
      for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { setTimeout(() => { this._liveHeldAt = 0; }, 60); });
    }

    const splash = document.createElement('div');
    splash.className = `${P}-splash`;
    splash.innerHTML = `<div class="${P}-splash-band"><div class="${P}-splash-txt">PLAYER TAKEOVER!</div><div class="${P}-splash-sub">你已奪過控制權！</div></div>`;

    root.append(screen, live, splash);
    host.appendChild(root);
    this.root = root;
    this.screenEl = screen;
    this.liveEl = live;
    this.splashEl = splash;
    return this;
  }

  show() {
    if (!this.root) this.mount();
    if (!this.root) return;
    this.root.style.display = '';
    this.visible = true;
    this._attachKeys();
  }

  hide() {
    if (this.root) this.root.style.display = 'none';
    if (this.screenEl) this.screenEl.style.display = 'none';
    if (this.liveEl) this.liveEl.style.display = 'none';
    this.hideTakeoverSplash();
    this.visible = false;
    this._detachKeys();
  }

  showError(msg) {
    this.errorMsg = msg || '';
    const el = this.screenEl && this.screenEl.querySelector(`.${P}-err`);
    if (el) el.textContent = this.errorMsg;
  }

  showTakeoverSplash(bannerText = 'PLAYER TAKEOVER!', subText = '玩家已奪過控制權', isClutch = false, durationMs = 380) {
    if (!this.splashEl) return;
    this.sfx.sfxTakeover(isClutch);
    this.splashEl.classList.toggle(`${P}-clutch`, !!isClutch);
    const tEl = this.splashEl.querySelector(`.${P}-splash-txt`);
    const sEl = this.splashEl.querySelector(`.${P}-splash-sub`);
    if (tEl) tEl.textContent = bannerText;
    if (sEl) sEl.textContent = subText;
    this.splashEl.classList.add(`${P}-show`);
    clearTimeout(this._splashTimer);
    this._splashTimer = setTimeout(() => this.hideTakeoverSplash(), Math.max(200, durationMs));
  }

  hideTakeoverSplash() {
    clearTimeout(this._splashTimer);
    if (this.splashEl) this.splashEl.classList.remove(`${P}-show`);
  }

  resetPreMatchForm(snap) {
    const minBet = (this._tuning && this._tuning.casinoEconomy && this._tuning.casinoEconomy.minBet) || 50;
    const defaultAmt = Math.max(minBet, Math.min(200, snap ? snap.chips : 200));
    this.form = {
      side: 'p1',
      mainAmount: Math.floor(defaultAmt / 50) * 50 || minBet,
      sideBets: {},
      parlayKind: '',
      parlayAmount: 100,
    };
    this.errorMsg = '';
  }

  render(snap, liveCtx = {}) {
    if (!this.root) this.mount();
    if (!snap) return;
    this.show();

    if (snap.state !== this.lastState) {
      if (snap.state === 'PRE_MATCH') this.resetPreMatchForm(snap);
      if (snap.state === 'SETTLEMENT' && snap.lastSettlement && snap.lastSettlement.totalPayout > 0) this.sfx.sfxWin();
      this.lastState = snap.state;
    }

    if (snap.state === 'LIVE_MATCH') {
      this.screenEl.style.display = 'none';
      this.liveEl.style.display = 'flex';
      this.renderLiveHUD(snap, liveCtx);
      return;
    }

    this.liveEl.style.display = 'none';
    this.screenEl.style.display = 'flex';

    if (snap.state === 'PRE_MATCH') {
      this._renderPreMatch(snap);
    } else if (snap.state === 'SETTLEMENT') {
      this._renderSettlement(snap);
    } else if (snap.state === 'DRAFT') {
      this._renderDraft(snap);
    } else if (snap.state === 'RUN_VICTORY' || snap.state === 'BANKRUPT') {
      this._renderEnd(snap, liveCtx.records || null);
    }
  }

  renderLiveHUD(snap, ctx = {}) {
    if (!this.liveEl || !snap) return;
    if (this._liveHeldAt && Date.now() - this._liveHeldAt < 2000) return; // 2 秒保險，避免漏接放開事件
    const mode = snap.takeoverState ? snap.takeoverState.mode : 'AI';
    const isHuman = mode === 'HUMAN';
    const matchElapsed = Number(ctx.matchElapsed) || 0;
    const watchSpeed = Number(ctx.watchSpeed) || 1.0;
    const wager = snap.activeWager || { side: 'p1', amount: 0, baseMainOdds: 1.5 };
    const effOdds = snap.effectiveMainOdds || wager.baseMainOdds;
    const preview = ctx.takeoverPreview || { tier: 'MID', label: '中盤救援 0.8x', isClutch: false, effectiveOdds: effOdds };
    const toggleCd = snap.takeoverState ? snap.takeoverState.toggleCooldownRemaining : 0;
    const canTopUp = !isHuman && !snap.liveTopUp && matchElapsed <= ((this._tuning && this._tuning.casinoEconomy && this._tuning.casinoEconomy.liveTopUpWindowSec) || 30) && snap.chips >= 50;
    const liveOddsObj = ctx.liveOdds || snap.odds || { p1: effOdds, p2: effOdds };
    const curTopOdds = wager.side === 'p1' ? liveOddsObj.p1 : liveOddsObj.p2;

    const ivBtns = (snap.interventions || []).map(iv => {
      const cdTxt = iv.cooldownRemaining > 0 ? `CD ${Math.ceil(iv.cooldownRemaining)}s` : `${iv.cost} 幣`;
      const dis = isHuman || !iv.ready ? 'disabled' : '';
      return `<button type="button" class="${P}-ivbtn" data-iv="${esc(iv.id)}" ${dis} title="${esc(iv.name)}">
        <span><i class="${P}-key">[${esc(iv.hotkey)}] </i>${esc(iv.shortName)}</span>
        <small>${esc(cdTxt)}</small>
      </button>`;
    }).join('');

    const parlayBadge = snap.activeParlay
      ? `<span>｜串關 ${snap.activeParlay.legsCompleted}/${snap.activeParlay.legsNeeded}</span>`
      : '';

    const rightControls = isHuman
      ? `<span class="${P}-humanpill">🎮 玩家親征中 (${fmtOdds(effOdds)})</span>
         <button type="button" class="${P}-btn ${P}-ghost" data-act="release-ai" ${toggleCd > 0 ? 'disabled' : ''}>
           <i class="${P}-key">[F5] </i>交回 AI${toggleCd > 0 ? ` (${toggleCd.toFixed(1)}s)` : ''}
         </button>`
      : `<button type="button" class="${P}-takebtn${preview.isClutch ? ` ${P}-clutch` : ''}" data-act="takeover" ${toggleCd > 0 ? 'disabled' : ''}>
           <span>⚡ <i class="${P}-key">[SPACE] </i>掀桌接管!</span>
           <small>${esc(preview.label)} → ${fmtOdds(preview.effectiveOdds)}${preview.isClutch ? ` +${preview.winBonus}小費` : ''}</small>
         </button>`;

    this.liveEl.classList?.toggle(`${P}-humanlive`, isHuman);
    this.liveEl.innerHTML = `
      <div class="${P}-lgrp">
        <div class="${P}-lstat">
          <span>R${snap.roundIndex}/${snap.roundsPerRun}</span>
          <span>籌碼 <b>${snap.chips}</b></span>
          <span>押 <b>${wager.side === 'p1' ? '紅1P' : '藍2P'} ${wager.amount}</b> @ ${fmtOdds(effOdds)}</span>
          ${snap.liveTopUp ? `<span>追單 +${snap.liveTopUp.amount}@${fmtOdds(snap.liveTopUp.odds)}</span>` : ''}
          ${parlayBadge}
        </div>
        <button type="button" class="${P}-btn ${P}-ghost" data-act="exit-lobby" style="padding:4px 9px;font-size:11px"><i class="${P}-key">Esc </i>退出</button>
      </div>
      <div class="${P}-lgrp${isHuman ? ` ${P}-dim` : ''}">
        <button type="button" class="${P}-btn" data-act="speed" style="padding:5px 10px;font-size:11.5px"><i class="${P}-key">[Tab] </i>${watchSpeed.toFixed(1)}x</button>
        ${canTopUp ? `<button type="button" class="${P}-btn ${P}-on" data-act="topup" style="padding:5px 10px;font-size:11.5px">滾球追單 +100 @${fmtOdds(curTopOdds)}</button>` : ''}
        ${ivBtns}
      </div>
      <div class="${P}-lgrp">
        ${rightControls}
      </div>
    `;
  }

  _cardPillsHtml(cards) {
    if (!cards || !cards.length) return `<span class="${P}-tagpill">白板菜鳥（無黑市詞條）</span>`;
    return cards.map(id => {
      const c = this._cardMap.get(id);
      if (!c) return `<span class="${P}-tagpill">${esc(id)}</span>`;
      const st = CARD_STYLE[c.category] || { cls: '' };
      return `<span class="${P}-tagpill ${st.cls}" title="${esc(c.desc || '')}">${esc(c.name)}</span>`;
    }).join('');
  }

  _renderPreMatch(snap) {
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1, cards: [] };
    const p2 = snap.p2Build || { archetype: 'SUMMONER', level: 1, cards: [] };
    const m1 = ARCH_META[p1.archetype] || ARCH_META.OVERCHARGE;
    const m2 = ARCH_META[p2.archetype] || ARCH_META.SUMMONER;
    const odds = snap.odds || { p1: 1.8, p2: 1.8, matchupEdge: 0 };
    const sched = snap.schedule || { label: `R${snap.roundIndex} 地下擂台` };
    const slot = snap.p1SlotUsage || { graftUsed: 0, graftMax: 1, modUsed: 0, modMax: 3 };
    const econ = (this._tuning && this._tuning.casinoEconomy) || {};
    const sideDefs = econ.sideBets || {};
    const minBet = econ.minBet || 50;

    // 總下注試算
    let sideTotal = 0;
    for (const k of Object.keys(this.form.sideBets)) sideTotal += Number(this.form.sideBets[k]) || 0;
    const parlayAmt = this.form.parlayKind ? this.form.parlayAmount : 0;
    const totalStake = this.form.mainAmount + sideTotal + parlayAmt;
    const chosenOdds = this.form.side === 'p1' ? odds.p1 : odds.p2;
    const estWin = Math.round(this.form.mainAmount * chosenOdds);

    const canChangeFighter = snap.roundIndex === 1 && !snap.activeWager;
    const fighterPicker = canChangeFighter
      ? `<div class="${P}-row" style="margin-top:4px">
           <span style="font-size:11px;color:#bdb6cc">簽約主力：</span>
           ${ARCH_ORDER.map(id => {
             const am = ARCH_META[id];
             return `<button type="button" class="${P}-btn${p1.archetype === id ? ` ${P}-on` : ''}" data-pick-arch="${id}" style="padding:4px 9px;font-size:11.5px">${am.icon} ${am.zh}</button>`;
           }).join('')}
         </div>`
      : '';

    const featuredKeys = (snap.featuredSideBets && snap.featuredSideBets.length)
      ? snap.featuredSideBets
      : ['dismember', 'demolition3Plus'];

    const sideBetsHtml = featuredKeys.map(k => {
      const def = sideDefs[k] || { multiplier: 2.0 };
      const lbl = SIDE_BET_LABELS[k] || { title: def.name || k, desc: '' };
      const cur = Number(this.form.sideBets[k]) || 0;
      return `<div class="${P}-sbet">
        <div class="${P}-sbet-info">
          <b>${esc(lbl.title)} <span style="color:#ffd400">${fmtOdds(def.multiplier)}</span></b>
          <small>${esc(lbl.desc)}</small>
        </div>
        <div class="${P}-row">
          ${[0, 50, 100, 200].map(amt => `<button type="button" class="${P}-btn${cur === amt ? ` ${P}-on` : ''}" data-sbet="${k}:${amt}" style="padding:4px 8px;font-size:11.5px">${amt === 0 ? '不押' : amt}</button>`).join('')}
        </div>
      </div>`;
    }).join('');

    const parlayEligible = snap.roundIndex >= (econ.parlayEnabledFromRound || 2)
      && (snap.roundsPerRun - snap.roundIndex + 1) >= (econ.parlayLegs || 2)
      && !snap.activeParlay;

    const parlayHtml = snap.activeParlay
      ? `<div class="${P}-sbet" style="border-color:#e879f9">
           <div class="${P}-sbet-info">
             <b style="color:#f0abfc">🔥 進行中跨場串關（${snap.activeParlay.kind === 'demolition_2' ? '連兩場拆樓≥3' : '連贏兩場主盤'}）</b>
             <small>本金 ${snap.activeParlay.stake} ｜ 進度 ${snap.activeParlay.legsCompleted}/${snap.activeParlay.legsNeeded} ｜ 累積倍率 ${fmtOdds(snap.activeParlay.accumulatedMult)}</small>
           </div>
         </div>`
      : parlayEligible
        ? `<div class="${P}-sbet" style="border-color:rgba(232,121,249,.5)">
             <div class="${P}-sbet-info">
               <b style="color:#f0abfc">🔥 跨場 2 關串關（本金 100）</b>
               <small>連續兩場命中倍率相乘暴漲，斷一場全沒收</small>
             </div>
             <div class="${P}-row">
               <button type="button" class="${P}-btn${this.form.parlayKind === '' ? ` ${P}-on` : ''}" data-parlay="" style="padding:4px 8px;font-size:11px">不串</button>
               <button type="button" class="${P}-btn${this.form.parlayKind === 'main_win_2' ? ` ${P}-on` : ''}" data-parlay="main_win_2" style="padding:4px 8px;font-size:11px">連勝主盤</button>
               <button type="button" class="${P}-btn${this.form.parlayKind === 'demolition_2' ? ` ${P}-on` : ''}" data-parlay="demolition_2" style="padding:4px 8px;font-size:11px">連兩場拆3樓</button>
             </div>
           </div>`
        : '';

    const penaltyWarn = (snap.activeMatchPenalties && snap.activeMatchPenalties.length)
      ? `<div class="${P}-warn">🩸 血債懲罰生效中：${snap.activeMatchPenalties.map(p => (PENALTY_LABELS[p] && PENALTY_LABELS[p].name) || p).join('、')}</div>`
      : '';

    const matchupNote = Math.abs(odds.matchupEdge || 0) >= 0.15
      ? (odds.matchupEdge > 0 ? '紅方流派佔優' : '藍方流派佔優')
      : '流派勢均力敵';

    this.screenEl.innerHTML = `
      <div class="${P}-top">
        <div class="${P}-brand">
          <span class="${P}-badge">UNDERGROUND CASINO</span>
          <span class="${P}-round">${esc(sched.label)}（第 ${snap.roundIndex} / ${snap.roundsPerRun} 戰）</span>
        </div>
        <div class="${P}-row">
          <span class="${P}-chips">💰 ${snap.chips} 籌碼</span>
          <button type="button" class="${P}-btn ${P}-ghost" data-act="exit-lobby">Esc 回選角大廳</button>
        </div>
      </div>

      ${penaltyWarn}

      <div class="${P}-vsgrid">
        <div class="${P}-fcard" data-side="p1">
          <div class="${P}-fhead">
            <span class="${P}-ftag">RED 1P・你的簽約鬥士</span>
            <span class="${P}-odds">${fmtOdds(odds.p1)}</span>
          </div>
          <div class="${P}-fname">
            <b style="color:${m1.color}">${m1.icon} ${m1.zh}</b>
            <span class="${P}-lv">Lv.${p1.level}</span>
            <span class="${P}-fsub">${esc(snap.p1LevelInfo ? snap.p1LevelInfo.title : '')}</span>
          </div>
          <div class="${P}-fsub">裝備槽位：🧬 嫁接 ${slot.graftUsed}/${slot.graftMax} ｜ ⚙️ 詞條 ${slot.modUsed}/${slot.modMax}</div>
          <div class="${P}-chipsrow">${this._cardPillsHtml(p1.cards)}</div>
          ${fighterPicker}
        </div>

        <div class="${P}-vscenter">
          <div class="${P}-vsbig">VS</div>
          <div style="font-size:12px;color:#ffd400;font-weight:900">${matchupNote}</div>
          <div style="font-size:11px;color:#bdb6cc">觀戰中按 SPACE<br>可隨時掀桌接管</div>
        </div>

        <div class="${P}-fcard" data-side="p2">
          <div class="${P}-fhead">
            <span class="${P}-ftag">BLUE 2P・地下對手</span>
            <span class="${P}-odds">${fmtOdds(odds.p2)}</span>
          </div>
          <div class="${P}-fname">
            <b style="color:${m2.color}">${m2.icon} ${m2.zh}</b>
            <span class="${P}-lv">Lv.${p2.level}</span>
            <span class="${P}-fsub">${esc(snap.p2LevelInfo ? snap.p2LevelInfo.title : '')}</span>
          </div>
          <div class="${P}-fsub">對手已裝配詞條（${(p2.cards || []).length} 張）</div>
          <div class="${P}-chipsrow">${this._cardPillsHtml(p2.cards)}</div>
        </div>
      </div>

      <div class="${P}-wagerbox">
        <div class="${P}-panel">
          <div class="${P}-ptitle">
            <span>🎰 主盤勝負下注（含 2 分鐘 TIME UP）</span>
            <span style="font-size:12px;color:#e8e3f2">預估回報：<b style="color:#4ade80">${estWin} 籌碼</b></span>
          </div>
          <div class="${P}-row">
            <button type="button" class="${P}-btn${this.form.side === 'p1' ? ` ${P}-red` : ''}" data-side="p1" style="flex:1">押紅方 1P 勝（${fmtOdds(odds.p1)}）</button>
            <button type="button" class="${P}-btn${this.form.side === 'p2' ? ` ${P}-blue` : ''}" data-side="p2" style="flex:1">押藍方 2P 勝（${fmtOdds(odds.p2)}）</button>
          </div>
          <div class="${P}-row">
            ${[50, 100, 200, 300, 500].map(a => `<button type="button" class="${P}-btn${this.form.mainAmount === a ? ` ${P}-on` : ''}" data-amt="${a}" ${a > snap.chips ? 'disabled' : ''}>${a}</button>`).join('')}
            <button type="button" class="${P}-btn${this.form.mainAmount === snap.chips ? ` ${P}-on` : ''}" data-amt="ALL" ${snap.chips < minBet ? 'disabled' : ''}>ALL-IN (${snap.chips})</button>
          </div>
          <div style="font-size:11.5px;color:#cfc9dd">
            💡 <b>動態接管規則</b>：前 45s 接管 0.6x、中盤 0.8x；<b>最後 30s 或殘血 &lt;35% 掀桌 1.0x 不扣賠率＋120 小費！</b>
          </div>
        </div>

        <div class="${P}-panel">
          <div class="${P}-ptitle">
            <span>💥 本場物理邊注（可配黑哨做球）</span>
            <span style="font-size:11px;color:#bdb6cc">獨立派彩</span>
          </div>
          ${sideBetsHtml}
          ${parlayHtml}
        </div>
      </div>

      <div class="${P}-foot">
        <div>
          <span style="font-size:14px;font-weight:900">總下注額：<b style="color:#ffd400">${totalStake}</b> / ${snap.chips} 籌碼</span>
          <span class="${P}-err" style="margin-left:12px">${esc(this.errorMsg)}</span>
        </div>
        <button type="button" class="${P}-btn ${P}-cta" data-act="lock-and-fight" ${totalStake > snap.chips || this.form.mainAmount < minBet ? 'disabled' : ''}>
          🔒 LOCK BET &amp; FIGHT! (Enter)
        </button>
      </div>
    `;
  }

  _renderSettlement(snap) {
    const s = snap.lastSettlement || {};
    const winTxt = s.winner === 'p1' ? 'RED 1P 勝出！' : s.winner === 'p2' ? 'BLUE 2P 勝出！' : '平手（退回主盤本金）';
    const netCls = (s.netProfit || 0) >= 0 ? `${P}-pos` : `${P}-neg`;
    const netSign = (s.netProfit || 0) >= 0 ? '+' : '';

    const sideRows = Object.keys(s.sidePayouts || {}).map(k => {
      const sp = s.sidePayouts[k];
      const lbl = (SIDE_BET_LABELS[k] && SIDE_BET_LABELS[k].title) || k;
      return `<div class="${P}-lrow">
        <span>物理邊注・${esc(lbl)}（押 ${sp.stake} @ ${fmtOdds(sp.multiplier)}）</span>
        <span class="${sp.hit ? `${P}-pos` : `${P}-neg`}">${sp.hit ? `命中 +${sp.payout}` : '未中 0'}</span>
      </div>`;
    }).join('');

    const parlayRow = s.parlayResult
      ? `<div class="${P}-lrow">
           <span>跨場串關（${s.parlayResult.legsCompleted}/${s.parlayResult.legsNeeded}）</span>
           <span class="${s.parlayResult.status === 'won' ? `${P}-pos` : s.parlayResult.status === 'lost' ? `${P}-neg` : ''}">
             ${s.parlayResult.status === 'won' ? `通關派彩 +${s.parlayPayout}` : s.parlayResult.status === 'alive' ? `過第 1 關（延續至下場）` : s.parlayResult.status === 'push' ? '平手保留' : '串關中斷 0'}
           </span>
         </div>`
      : '';

    const loanBlock = s.bloodDebtOffer
      ? `<div class="${P}-loanbox">
           <b style="color:#fca5a5;font-size:15px">🩸 籌碼見底！地下放款人遞來「血債高利貸」契約</b>
           <span style="font-size:12.5px;color:#fee2e2">立即借入 <b>+${s.bloodDebtOffer.amount} 籌碼</b> 續命進下一戰，但下一場開局須承受一項血債代價：</span>
           <div class="${P}-row">
             ${(s.bloodDebtOffer.penalties || []).map(p => `<button type="button" class="${P}-btn ${P}-red" data-loan="${esc(p.id)}">簽約借 ${s.bloodDebtOffer.amount}（${esc(p.name)}）</button>`).join('')}
           </div>
         </div>`
      : (s.bloodDebtAccepted ? `<div class="${P}-warn">🩸 已簽署血債高利貸（+${s.bloodDebtAccepted.amount} 籌碼），準備進入抽卡！</div>` : '');

    const nextBtnLabel = s.nextState === 'DRAFT'
      ? '進入黑市 3 選 1 進化 → (Enter)'
      : s.nextState === 'RUN_VICTORY'
        ? '🏆 查看地下拳王通關結算 → (Enter)'
        : '💀 查看破產結算 → (Enter)';

    this.screenEl.innerHTML = `
      <div class="${P}-cardbox">
        <div class="${P}-top" style="border-bottom-color:rgba(255,255,255,.2)">
          <div class="${P}-brand">
            <span class="${P}-badge">R${s.roundIndex} 派彩結算</span>
            <span class="${P}-round">${winTxt}（${s.reason === 'time_up' ? 'TIME UP 判勝' : 'KO 終結'}）</span>
          </div>
          <span class="${P}-chips">💰 ${snap.chips} 籌碼</span>
        </div>

        <div class="${P}-row" style="font-size:12.5px;color:#cfc9dd">
          <span>🩸 斷肢：<b>${s.dismemberCount || 0}</b></span>
          <span>🏢 拆樓：<b>${s.buildingsDestroyed || 0}</b></span>
          <span>🛡️ 招架再生：<b>${s.parryRegens || 0}</b></span>
          <span>⏱ 用時：<b>${Math.round(s.matchElapsed || 0)}s</b></span>
          ${s.tookOverThisMatch ? `<span style="color:#ffd400">⚡ 本場曾手動接管（${esc(s.takeoverTier || '')}）</span>` : ''}
        </div>

        <div class="${P}-ledger">
          <div class="${P}-lrow">
            <span>主盤（押 ${s.mainSide === 'p1' ? '紅1P' : '藍2P'} ${s.mainStake} @ ${fmtOdds(s.mainOddsUsed)}）</span>
            <span class="${s.mainPayout > 0 ? `${P}-pos` : `${P}-neg`}">${s.mainPayout > 0 ? `+${s.mainPayout}` : '0'}</span>
          </div>
          ${s.clutchBonus > 0 ? `<div class="${P}-lrow"><span>⚡ CLUTCH 絕境接管逆轉小費</span><span class="${P}-pos">+${s.clutchBonus}</span></div>` : ''}
          ${s.topUpStake > 0 ? `<div class="${P}-lrow"><span>30 秒滾球追單（本金 ${s.topUpStake}）</span><span class="${s.topUpPayout > 0 ? `${P}-pos` : `${P}-neg`}">${s.topUpPayout > 0 ? `+${s.topUpPayout}` : '0'}</span></div>` : ''}
          ${sideRows}
          ${parlayRow}
          ${s.interventionSpend > 0 ? `<div class="${P}-lrow"><span>盤中黑哨干預花費</span><span class="${P}-neg">-${s.interventionSpend}</span></div>` : ''}
          <div class="${P}-lrow" style="font-size:17px;padding-top:6px;border-top:1px solid rgba(255,255,255,.18)">
            <b>本場總派彩：${s.totalPayout}（淨損益）</b>
            <span class="${netCls}">${netSign}${s.netProfit} 籌碼</span>
          </div>
        </div>

        ${loanBlock}

        <div class="${P}-foot" style="padding:0">
          <button type="button" class="${P}-btn ${P}-ghost" data-act="exit-lobby">Esc 回選角大廳</button>
          <button type="button" class="${P}-btn ${P}-cta" data-act="proceed">${nextBtnLabel}</button>
        </div>
      </div>
    `;
  }

  _renderDraft(snap) {
    const choices = snap.draftChoices || [];
    const slot = snap.p1SlotUsage || { graftUsed: 0, graftMax: 1, modUsed: 0, modMax: 3 };
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1 };
    const m1 = ARCH_META[p1.archetype] || ARCH_META.OVERCHARGE;

    const cardsHtml = choices.map((c, idx) => {
      const st = CARD_STYLE[c.category] || { cls: 'white', tag: '詞條' };
      const diffs = Array.isArray(c.diffSummary) && c.diffSummary.length
        ? c.diffSummary.map(d => `• ${esc(d)}`).join('<br>')
        : c.toLevel ? `Lv.${c.fromLevel} → Lv.${c.toLevel}　${esc(c.nextLevelTitle || '')}` : '';
      return `<button type="button" class="${P}-dcard ${st.cls}" data-draft="${esc(c.id)}">
        <div style="display:flex;justify-content:space-between;align-items:center;width:100%">
          <span class="${P}-dtag">${st.tag}</span>
          <span style="font:italic 900 12px/1 system-ui,sans-serif;opacity:.75">[${idx + 1}]</span>
        </div>
        <div class="${P}-dname">${esc(c.name)}</div>
        ${c.subtitle ? `<div style="font-size:12px;color:#ffd400;font-weight:800">${esc(c.subtitle)}</div>` : ''}
        <div class="${P}-ddesc">${esc(c.nextLevelSummary || c.desc || '')}</div>
        ${diffs ? `<div class="${P}-ddiff">${diffs}</div>` : ''}
      </button>`;
    }).join('');

    this.screenEl.innerHTML = `
      <div class="${P}-top">
        <div class="${P}-brand">
          <span class="${P}-badge">BLACK MARKET DRAFT</span>
          <span class="${P}-round">黑市 3 選 1 進化強化（${m1.icon} ${m1.zh} Lv.${p1.level}）</span>
        </div>
        <div class="${P}-row">
          <span class="${P}-tagpill neon">🧬 嫁接槽 ${slot.graftUsed}/${slot.graftMax}</span>
          <span class="${P}-tagpill">⚙️ 詞條槽 ${slot.modUsed}/${slot.modMax}</span>
          <span class="${P}-chips">💰 ${snap.chips}</span>
        </div>
      </div>

      <div class="${P}-draftgrid">${cardsHtml}</div>

      <div class="${P}-foot">
        <span style="font-size:12.5px;color:#cfc9dd">點擊卡片或按鍵盤 <b>1 / 2 / 3</b> 裝備並進入第 ${snap.roundIndex + 1} 戰（滿槽時自動覆蓋最舊詞條）</span>
        <button type="button" class="${P}-btn ${P}-ghost" data-act="exit-lobby">Esc 放棄返回大廳</button>
      </div>
    `;
  }

  _renderEnd(snap, records) {
    const win = snap.state === 'RUN_VICTORY';
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1, cards: [] };
    const m1 = ARCH_META[p1.archetype] || ARCH_META.OVERCHARGE;
    const rec = records || { bestChips: snap.chips, runsWon: win ? 1 : 0, champions: [] };
    const champsHtml = (rec.champions || []).slice(0, 4).map((ch, i) => {
      const cm = ARCH_META[ch.archetype] || { zh: ch.archetype, icon: '🥊' };
      return `<div class="${P}-lrow" style="font-size:12.5px">
        <span>#${i + 1} ${cm.icon} ${cm.zh} Lv.${ch.level}（${(ch.cards || []).length} 張詞條）</span>
        <b style="color:#ffd400">${ch.chips} 籌碼 · ${esc(ch.at || '')}</b>
      </div>`;
    }).join('') || `<div style="font-size:12px;color:#bdb6cc">尚無冠軍紀錄</div>`;

    this.screenEl.innerHTML = `
      <div class="${P}-cardbox" style="border-color:${win ? '#ffd400' : '#ef4444'}">
        <div class="${P}-top">
          <div class="${P}-brand">
            <span class="${P}-badge" style="background:${win ? '#ffd400' : '#ef4444'};color:${win ? '#000' : '#fff'}">
              ${win ? '👑 UNDERGROUND CHAMPION' : '💀 BANKRUPT'}
            </span>
            <span class="${P}-round">${win ? '地下五戰全勝稱霸！' : '籌碼耗盡，慘遭黑市驅逐'}</span>
          </div>
          <span class="${P}-chips">最終籌碼 ${snap.chips}</span>
        </div>

        <div class="${P}-row" style="font-size:14px">
          <span>最終陣容：<b style="color:${m1.color}">${m1.icon} ${m1.zh} Lv.${p1.level}</b></span>
          <span>｜ 歷史最高籌碼：<b style="color:#ffd400">${Math.max(rec.bestChips || 0, snap.chips)}</b></span>
          <span>｜ 通關次數：<b>${rec.runsWon || 0}</b></span>
        </div>
        <div class="${P}-chipsrow">${this._cardPillsHtml(p1.cards)}</div>

        <div class="${P}-ledger">
          <div style="font-weight:900;color:#ffd400;margin-bottom:4px">🏆 地下冠軍名人堂（本機紀錄）</div>
          ${champsHtml}
        </div>

        <div class="${P}-foot" style="padding:0">
          <button type="button" class="${P}-btn ${P}-ghost" data-act="exit-lobby">Esc 回選角大廳</button>
          <button type="button" class="${P}-btn ${P}-cta" data-act="restart">🔁 再戰地下賭場 (R / Enter)</button>
        </div>
      </div>
    `;
  }

  _onClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;

    const pickArch = t.closest('[data-pick-arch]');
    if (pickArch) {
      this.sfx.sfxChip();
      if (this.cb.onSwitchArchetype) this.cb.onSwitchArchetype(pickArch.dataset.pickArch);
      return;
    }

    const sideBtn = t.closest('[data-side]');
    if (sideBtn && sideBtn.tagName === 'BUTTON') {
      this.sfx.sfxChip();
      this.form.side = sideBtn.dataset.side;
      this.errorMsg = '';
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }

    const amtBtn = t.closest('[data-amt]');
    if (amtBtn) {
      this.sfx.sfxChip();
      const raw = amtBtn.dataset.amt;
      const chips = this.cb.getChips ? this.cb.getChips() : 1000;
      this.form.mainAmount = raw === 'ALL' ? chips : Number(raw);
      this.errorMsg = '';
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }

    const sbetBtn = t.closest('[data-sbet]');
    if (sbetBtn) {
      this.sfx.sfxChip();
      const [k, v] = sbetBtn.dataset.sbet.split(':');
      const num = Number(v) || 0;
      if (num <= 0) delete this.form.sideBets[k];
      else this.form.sideBets[k] = num;
      this.errorMsg = '';
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }

    const parlayBtn = t.closest('[data-parlay]');
    if (parlayBtn) {
      this.sfx.sfxChip();
      this.form.parlayKind = parlayBtn.dataset.parlay || '';
      this.errorMsg = '';
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }

    const ivBtn = t.closest('[data-iv]');
    if (ivBtn && !ivBtn.disabled) {
      this.sfx.sfxSiren();
      if (this.cb.onIntervention) this.cb.onIntervention(ivBtn.dataset.iv);
      return;
    }

    const loanBtn = t.closest('[data-loan]');
    if (loanBtn) {
      this.sfx.sfxLoan();
      if (this.cb.onAcceptLoan) this.cb.onAcceptLoan(loanBtn.dataset.loan);
      return;
    }

    const draftBtn = t.closest('[data-draft]');
    if (draftBtn) {
      this.sfx.sfxCard();
      if (this.cb.onPickCard) this.cb.onPickCard(draftBtn.dataset.draft);
      return;
    }

    const actBtn = t.closest('[data-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    if (act === 'lock-and-fight') {
      this.sfx.sfxChip();
      const payload = {
        side: this.form.side,
        amount: this.form.mainAmount,
        sideBets: Object.assign({}, this.form.sideBets),
        parlay: this.form.parlayKind ? { kind: this.form.parlayKind, amount: this.form.parlayAmount } : null,
      };
      if (this.cb.onLockAndFight) this.cb.onLockAndFight(payload);
    } else if (act === 'takeover') {
      if (this.cb.onTakeover) this.cb.onTakeover();
    } else if (act === 'release-ai') {
      if (this.cb.onReleaseAI) this.cb.onReleaseAI();
    } else if (act === 'speed') {
      this.sfx.sfxChip();
      if (this.cb.onCycleSpeed) this.cb.onCycleSpeed();
    } else if (act === 'topup') {
      this.sfx.sfxChip();
      if (this.cb.onLiveTopUp) this.cb.onLiveTopUp(100);
    } else if (act === 'proceed') {
      this.sfx.sfxChip();
      if (this.cb.onProceed) this.cb.onProceed();
    } else if (act === 'restart') {
      this.sfx.sfxChip();
      if (this.cb.onRestart) this.cb.onRestart();
    } else if (act === 'exit-lobby') {
      if (this.cb.onExitLobby) this.cb.onExitLobby();
    }
  }

  _attachKeys() {
    if (this._keyHandler || typeof window === 'undefined') return;
    this._keyHandler = e => {
      if (!this.visible) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const st = this.lastState;
      const k = e.code;

      if (k === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.cb.onExitLobby) this.cb.onExitLobby();
        return;
      }

      if (st === 'PRE_MATCH') {
        if (k === 'Enter' || k === 'NumpadEnter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          const btn = this.screenEl && this.screenEl.querySelector('[data-act="lock-and-fight"]');
          if (btn && !btn.disabled) btn.click();
        }
        return;
      }

      if (st === 'SETTLEMENT') {
        if (k === 'Enter' || k === 'Space') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (this.cb.onProceed) this.cb.onProceed();
        }
        return;
      }

      if (st === 'DRAFT') {
        if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') {
          e.preventDefault();
          e.stopImmediatePropagation();
          const idx = Number(k.slice(-1)) - 1;
          const cards = this.screenEl && this.screenEl.querySelectorAll('[data-draft]');
          if (cards && cards[idx]) cards[idx].click();
        }
        return;
      }

      if (st === 'RUN_VICTORY' || st === 'BANKRUPT') {
        if (k === 'KeyR' || k === 'Enter' || k === 'Space') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (this.cb.onRestart) this.cb.onRestart();
        }
      }
    };
    window.addEventListener('keydown', this._keyHandler, true);
  }

  _detachKeys() {
    if (!this._keyHandler || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._keyHandler, true);
    this._keyHandler = null;
  }
}

export const OverdriveCasinoUI = {
  version: '2.0.0',
  CasinoOverlayUI,
  CasinoAudio,
};

if (typeof globalThis !== 'undefined') {
  globalThis.OverdriveCasinoUI = OverdriveCasinoUI;
}
if (typeof window !== 'undefined') {
  window.OverdriveCasinoUI = OverdriveCasinoUI;
}

export default OverdriveCasinoUI;
