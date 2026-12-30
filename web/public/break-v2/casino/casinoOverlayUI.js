// =====================================================================
// V5.0 OVERDRIVE IMPACT — 地下黑市賭場漫畫風 UI 與 Web Audio 音效模組
//   - 零外部圖檔／字型、純原生 DOM + CSS（odc- 前綴，z-index 8600~9100）
//   - 純表現層：只讀取 casino.getSnapshot() 並透過 callbacks 回報玩家操作
//   - 完整相容 ES Module 與 window.OverdriveCasinoUI 全域掛載
// =====================================================================

import { DEMOS } from './levelUp.js';
import { LOOKS, learnedCount } from './looks.js';
import { reactionKey } from './elements.js';

const P = 'odc';

const ARCH_META = {
  SUMMONER: { zh: '百鬼之主', color: '#a855f7', icon: '😈' },
  OVERCHARGE: { zh: '全鍵蓄力', color: '#ff4d2e', icon: '💥' },
  EARTH: { zh: '地葬操岩', color: '#f59e0b', icon: '🪨' },
  PRISM: { zh: '鏡界', color: '#2dd4bf', icon: '🪞' },
};

const juice = () => (typeof globalThis !== 'undefined' && globalThis.OverdriveJuice) || null;
const icon = name => juice()?.icon(name) || '';
// 流派徽章沿用大廳那一套；單獨載入時退回表情符號
const emblem = id => globalThis.OverdriveSelectScreen?.ART?.[id]?.svg || `<i>${(ARCH_META[id] || {}).icon || ''}</i>`;
const CARD_ICON = {
  med_bandage: 'heart', med_regrow: 'fist', med_vampire: 'skull', med_wind: 'heart', med_transfuse: 'heart', drug_blood_pact: 'skull',
  tac_high_voltage_chakra: 'bolt', tac_heavy_demolition: 'hammer', tac_bloodlust_parry: 'shield', tac_glass_cannon: 'skull',
  tac_titanium_frame: 'heart', tac_sonic_footwork: 'boot', tac_pinball_kinetic: 'fist', tac_rapid_overclock: 'bolt',
  tac_clash_tyrant: 'fist', tac_adrenaline_ooc: 'heart', drug_phantom_limb_pact: 'skull', drug_overclock_adrenal: 'skull', drug_berserk_demolisher: 'skull',
};

const ARCH_ORDER = ['OVERCHARGE', 'SUMMONER', 'EARTH', 'PRISM'];

const SIDE_BET_LABELS = {
  dismember: { title: '斷肢血戰', desc: '至少斷一次手腳' },
  demolition3Plus: { title: '狂拆三棟樓', desc: '至少垮三棟建築' },
  parryRegen: { title: '招架再生', desc: '至少一次精準格擋再生' },
  final30Finish: { title: '終局 30 秒決勝', desc: '最後 30 秒才分勝負' },
};

const PENALTY_LABELS = {
  sever_arm: { name: '開局斷右臂', desc: '下場開局缺失右臂，需靠格擋或脫戰再生' },
  hp_minus_20: { name: '開局血量 -20%', desc: '下場最大血量折損 20%' },
};

const CARD_STYLE = {
  archetype_upgrade: { cls: 'gold', tag: '流派進化' },
  tactical_mod: { cls: 'white', tag: '黑市詞條' },
  forbidden_drug: { cls: 'red', tag: '地下禁藥' },
  cross_slot_graft: { cls: 'neon', tag: '跨流派嫁接' },
};

const CSS = `
.${P}-root{position:fixed;inset:0;z-index:8600;pointer-events:none;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none}
.${P}-root *{box-sizing:border-box}
.${P}-btn{appearance:none;border:2px solid #000;background:#221c30;color:#fff;padding:7px 14px;font:900 13px/1.1 inherit;cursor:pointer;transform:skewX(-10deg);box-shadow:3px 3px 0 #000;transition:transform .08s,filter .08s,background .1s}
.${P}-btn:hover:not(:disabled){filter:brightness(1.14);transform:skewX(-10deg) translateY(-1px)}
.${P}-btn:disabled{opacity:.42;cursor:not-allowed}
.${P}-btn.${P}-on{background:#ffd400;color:#000}
.${P}-btn.${P}-red{background:#ff2e4d;color:#fff}
.${P}-btn.${P}-blue{background:#2ee6ff;color:#000}
.${P}-btn.${P}-cta{background:linear-gradient(135deg,#ffd400,#ff8c00);color:#000;font-size:17px;padding:12px 28px;box-shadow:4px 4px 0 #000,inset 0 -4px 0 #ff2e4d}
.${P}-btn.${P}-ghost{background:rgba(255,255,255,.08);color:#dcd6ea;border-color:rgba(255,255,255,.35)}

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

/* 下注、結算、抽卡、終局的樣式在 ui/juice.css */

/* 手機：資訊移到血條下方、按鈕縮成底部一條，中間戰場留給打架 */
@media (pointer:coarse),(max-width:860px),(max-height:500px){
.${P}-key{display:none}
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
  // 推得越多聲音越高
  sfxChip(u = 0) {
    this.unlock();
    const k = 1 + u * 0.5;
    this._tone(1680 * k, 2120 * k, 0.055, 'triangle', 0.11, 0);
    this._tone(2460 * k, 2240 * k, 0.045, 'sine', 0.07, 0.03);
  }
  sfxDare() {
    this.unlock();
    this._tone(150, 62, 0.2, 'sawtooth', 0.2, 0);
    this._tone(392, 588, 0.14, 'square', 0.06, 0.09);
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
  // 結算逐行：一行比一行高，沒中就悶一聲
  sfxTally(i, hit, delay) {
    this.unlock();
    if (hit) this._tone(620 * Math.pow(1.122, i), 760 * Math.pow(1.122, i), 0.09, 'triangle', 0.13, delay);
    else this._tone(210, 150, 0.1, 'triangle', 0.09, delay);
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
    screen.addEventListener('input', e => { if (e.target.id === `${P}Amt` && this._setBet(Number(e.target.value) * 50)) this.cb.onRefresh?.(); });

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

    const body = document.createElement('div');
    body.className = `${P}-body`;
    screen.appendChild(body);
    this.bodyEl = body;
    this._bg = juice()?.background(screen, 'table') || null;
    juice()?.tilt(screen);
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
    this.hideMoment();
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
      contracts: [],
    };
    this.shopOpen = this.dossierOpen = false;
    this.errorMsg = '';
  }

  render(snap, liveCtx = {}) {
    if (!this.root) this.mount();
    if (!snap) return;
    this.show();

    if (snap.state !== this.lastState) {
      if (snap.state === 'PRE_MATCH') this.resetPreMatchForm(snap);
      if (snap.state === 'DRAFT') this.draftStep = 'train';   // 有三選一時會先擋在修練前面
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
    this.screenEl.style.display = '';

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

  // ───── 戰鬥列縮放：大 → 小 → 收起，記住上次的選擇 ─────
  hudSize() {
    if (this._hud === undefined) {
      try { this._hud = localStorage.getItem('odc-hud') || 'small'; } catch { this._hud = 'small'; }
    }
    return this._hud;
  }
  cycleHud() {
    const order = ['full', 'small', 'tiny'];
    this._hud = order[(order.indexOf(this.hudSize()) + 1) % 3];
    try { localStorage.setItem('odc-hud', this._hud); } catch { /* 無痕模式存不了就算了 */ }
    this.sfx.sfxChip();
    if (this.cb.onRefresh) this.cb.onRefresh();
  }
  barTop() { return this.liveEl ? this.liveEl.getBoundingClientRect().top : Infinity; }
  dimLive(near) { this.liveEl?.classList.toggle(`${P}-near`, !!near); }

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
    const size = this.hudSize();
    for (const k of ['full', 'small', 'tiny']) this.liveEl.classList?.toggle(`${P}-hud-${k}`, k === size);
    const mult = wager.contractMult || 1;
    const html = `
      <div class="${P}-lgrp">
        <div class="${P}-lstat">
          <span>R${snap.roundIndex}/${snap.roundsPerRun}</span>
          <span>籌碼 <b data-count="${snap.chips}" data-count-key="bank">${snap.chips}</b></span>
          <span>押 <b>${wager.side === 'p1' ? '紅1P' : '藍2P'} ${wager.amount}</b> @ ${fmtOdds(effOdds * mult)}</span>
          ${(ctx.dares || []).map(d => `<span class="${P}-livedare ${d.tone}" data-key="${d.id}${d.tone}">狠話：${esc(d.text)}</span>`).join('')}
          ${snap.liveTopUp ? `<span>追單 +${snap.liveTopUp.amount}@${fmtOdds(snap.liveTopUp.odds)}</span>` : ''}
          ${parlayBadge}
        </div>
        <button type="button" class="${P}-btn ${P}-ghost ${P}-hudbtn" data-act="hud" aria-label="縮放戰鬥列">${{ full: '縮小', small: '收起', tiny: '展開' }[size]}<i class="${P}-key"> H</i></button>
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
    const J = juice();
    if (J && this.liveEl.firstElementChild) J.morph(this.liveEl, html);
    else { this.liveEl.innerHTML = html; if (J && this.liveEl.querySelectorAll) J.count(this.liveEl); }
  }

  // ───── 牌桌畫面共用 ─────
  // 同一個畫面只更新有變的地方；換畫面才整個重畫（進場動畫也只在這時播）
  _paint(html, key) {
    const el = this.bodyEl || this.screenEl, J = juice();
    if (!J || !this.bodyEl) { el.innerHTML = html; return true; }
    if (this._screenKey === key) { J.morph(el, html); return false; }
    this._screenKey = key;
    el.innerHTML = html;
    if (this.screenEl) this.screenEl.scrollTop = 0;
    J.count(el);
    return true;
  }

  _tone(name) { this._bg?.set(name); }

  _bankHtml(chips, label = '籌碼') {
    return `<div class="${P}-bank"><small>${label}</small><b data-count="${chips}" data-count-key="bank">${chips}</b></div>`;
  }

  _roundsHtml(snap) {
    let dots = '';
    for (let i = 1; i <= snap.roundsPerRun; i++) dots += `<i class="${i < snap.roundIndex ? 'done' : i === snap.roundIndex ? 'now' : ''}"></i>`;
    return `<div class="${P}-rounds" role="img" aria-label="第 ${snap.roundIndex} 戰，共 ${snap.roundsPerRun} 戰">${dots}</div>`;
  }

  // 手牌：抽到的卡縮成小卡排在鬥士下面，滑過去看效果
  _cardPillsHtml(cards) {
    if (!cards || !cards.length) return `<span class="${P}-nocards">還沒有黑市卡</span>`;
    return cards.map(id => {
      const c = this._cardMap.get(id);
      if (!c) return `<span class="${P}-mini white">${esc(id)}</span>`;
      const st = CARD_STYLE[c.category] || { cls: '' };
      return `<span class="${P}-mini ${st.cls}" title="${esc(c.desc || '')}">${esc(c.name)}</span>`;
    }).join('');
  }

  // 一眼看懂他會什麼：最強的三招＋元素
  _canHtml(b) {
    const T = this._tuning && this._tuning.skills, E = this._tuning && this._tuning.elements;
    if (!T || !b.skills) return `Lv.${b.level}`;
    const got = T.trees[b.archetype].filter(s => b.skills[s.id] > 0).sort((x, y) => b.skills[y.id] - b.skills[x.id]);
    if (!got.length) return '只會拳頭和格擋';
    const els = (b.equip || []).filter(Boolean).map(id => E.list[id].name).join('');
    return `會${got.slice(0, 3).map(s => s.name).join('、')}${got.length > 3 ? `等 ${got.length} 招` : ''}${els ? `，帶${els}` : ''}`;
  }

  _cornerHtml(side, build, odds, extra, line) {
    const m = ARCH_META[build.archetype] || ARCH_META.OVERCHARGE, on = this.form.side === side;
    return `<div class="${P}-corner ${side}${on ? ' on' : ''}" style="--c:${m.color}">
      <button type="button" class="${P}-cside" data-side="${side}" aria-pressed="${on}">
        <span class="${P}-emblem">${emblem(build.archetype)}</span>
        <span class="${P}-who"><small>${side === 'p1' ? '你的人' : '對手'}${build.crew && build.crew.length ? `，帶 ${build.crew.length} 個小弟` : ''}</small><strong>${m.zh}</strong>${on && line ? `<q data-key="${esc(line)}">${esc(line)}</q>` : `<span>${esc(this._canHtml(build))}</span>`}</span>
        <span class="${P}-odds"><small>${on ? '押這邊' : '賠'}</small><b>×${Number(odds).toFixed(2)}</b></span>
      </button>${extra}
    </div>`;
  }

  // 兩邊的底細：素質、招式、卡片、小弟，想看才打開
  _dossierHtml(snap) {
    if (!this.dossierOpen) return '';
    const col = (side, b, info) => {
      const m = ARCH_META[b.archetype];
      return `<div class="${P}-dos ${side}" style="--c:${m.color}"><h3>${side === 'p1' ? '你的人' : '對手'}：${m.zh}<small>Lv.${b.level} ${esc(info ? info.title.replace(/^Lv\d+・/, '') : '')}</small></h3>
        ${this._statsHtml(b.stats)}${this._learnedHtml(b) || '<p>還沒學任何招式</p>'}${this._crewLine(b.crew)}
        ${b.cards.length ? `<ul>${b.cards.map(id => { const c = this._cardMap.get(id); return c ? `<li><b>${esc(c.name)}</b>${esc(c.desc || '')}</li>` : ''; }).join('')}</ul>` : ''}</div>`;
    };
    const e = (snap.odds && snap.odds.matchupEdge) || 0;
    return `<div class="${P}-shop" data-act="dossier-close"><section role="dialog" aria-label="兩邊底細">
      <header><h2>兩邊底細</h2><span>${Math.abs(e) < 0.15 ? '流派互不相剋' : e > 0 ? '你的流派剋他' : '他的流派剋你'}</span><button type="button" class="${P}-b quiet" data-act="dossier-close">關閉</button></header>
      <div class="${P}-dossier">${col('p1', snap.p1Build, snap.p1LevelInfo)}${col('p2', snap.p2Build, snap.p2LevelInfo)}</div>
    </section></div>`;
  }

  // 狠話是對著你沒押的那個人說的
  dareLine(id, side, snap) {
    const D = this._tuning.casinoEconomy.dares, foe = snap[side === 'p1' ? 'p2Build' : 'p1Build'], sig = foe && D.signature[foe.archetype];
    return sig && sig[0] === id ? sig[1] : D.lines[id];
  }

  _statsHtml(stats) {
    const T = this._tuning && this._tuning.training;
    if (!T || !stats) return '';
    return `<div class="${P}-stats">${Object.keys(T.stats).map(id => `<span class="${id}" title="${esc(T.stats[id].name)} ${stats[id]}：${esc(T.stats[id].hint)}"><i>${esc(T.stats[id].name)}</i><u style="--v:${stats[id] / T.max}"></u><b>${stats[id]}</b></span>`).join('')}</div>`;
  }

  // 抽卡畫面的鍛鍊台
  _trainHtml(snap) {
    const T = this._tuning && this._tuning.training, st = snap.p1Build && snap.p1Build.stats;
    if (!T || !st) return '';
    const left = snap.statPoints || 0;
    return `<section class="${P}-gym${left ? ' ready' : ''}">
      <div class="${P}-gymhd"><small>鍛鍊點</small><b data-count="${left}" data-count-key="stat">${left}</b></div>
      ${Object.keys(T.stats).map((id, i) => {
        const s = T.stats[id], n = st[id], next = s.perks.find(p => n < p.at), last = s.perks.filter(p => n >= p.at).pop();
        let pips = '';
        for (let k = 1; k <= T.max; k++) pips += `<i class="${k <= n ? 'on' : ''}${s.perks.some(p => p.at === k) ? ' key' : ''}"></i>`;
        return `<button type="button" class="${P}-stat ${id}" data-stat="${id}" ${left && n < T.max ? '' : 'disabled'} aria-label="${esc(s.name)} 加一點，目前 ${n}">
          <span><strong>${esc(s.name)}</strong><i class="${P}-key">${'QWER'[i]}</i><b>${n}</b></span>
          <span class="${P}-pips">${pips}</span>
          <small>${next ? `練到 ${next.at}「${esc(next.name)}」${esc(next.desc)}` : `「${esc(last.name)}」${esc(last.desc)}`}</small></button>`;
      }).join('')}
    </section>`;
  }

  // 已學的招與裝上的元素（鬥士卡、終局用）
  _learnedHtml(b) {
    const T = this._tuning && this._tuning.skills, E = this._tuning && this._tuning.elements;
    if (!T || !b.skills) return '';
    const got = T.trees[b.archetype].filter(s => b.skills[s.id] > 0);
    if (!got.length) return '';
    const els = (b.equip || []).filter(Boolean), R = els.length === 2 ? E.reactions[reactionKey(els[0], els[1])] : null;
    return `<div class="${P}-learned">${got.map(s => `<span title="${esc(s.desc)}">${esc(s.name)}<i>${'ⅠⅡⅢ'[b.skills[s.id] - 1]}</i></span>`).join('')}${els.map(id => `<span class="el" style="--c:${E.list[id].color}">${E.list[id].name}<i>${'ⅠⅡⅢ'[b.elements[id] - 1]}</i></span>`).join('')}${R ? `<span class="rx">${esc(R.name)}</span>` : ''}</div>`;
  }

  // 修練頁的招式樹與元素台
  _treeHtml(snap) {
    const b = snap.p1Build, T = this._tuning.skills, E = this._tuning.elements;
    const pts = snap.skillPoints || 0, can = (kind, id) => (snap.learnable || []).find(o => o.kind === kind && o.id === id);
    const tree = T.trees[b.archetype], core = tree[0], name = id => tree.find(s => s.id === id).name;
    const pips = n => `<span class="${P}-rank">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
    const node = (kind, id, title, n, text, o, why, color) => `<button type="button" class="${P}-node ${n ? 'got' : ''} ${o ? '' : 'shut'}" data-learn="${kind}:${id}" ${o && o.cost <= pts ? '' : 'disabled'} style="--c:${color}">
      <span><strong>${esc(title)}</strong>${pips(n)}</span><small>${esc(text)}</small>
      <b>${n >= 3 ? '練滿' : !o ? esc(why) : `${n ? '升階' : '解鎖'} ${o.cost} 點`}</b></button>`;
    const skills = tree.map(s => {
      const n = b.skills[s.id] || 0;
      const why = !b.skills[core.id] && s !== core ? `先學${core.name}` : s.need && !b.skills[s.need] ? `先學${name(s.need)}` : '';
      return node('skill', s.id, s.name, n, n === 0 ? s.desc + (s.walls && snap.nextStage && snap.nextStage.walls === 'none' ? '（第三戰起拆得動）' : '') : n < 3 ? `下一階：${s.up[n - 1]}` : s.up[1], can('skill', s.id), why, ARCH_META[b.archetype].color);
    }).join('');
    const els = Object.keys(E.list).map(id => {
      const n = b.elements[id] || 0, d = E.list[id];
      return node('element', id, d.name, n, n ? `${d.desc}，每階更強` : d.desc, can('element', id), `先學${core.name}`, d.color);
    }).join('');
    const eq = b.equip || [null, null], key = reactionKey(eq[0], eq[1]), owned = Object.keys(E.list).filter(id => b.elements[id] > 0);
    const slot = (i, label) => `<div class="${P}-slot"><small>${label}</small><div>${owned.length ? owned.map(id => `<button type="button" data-equip="${i}:${id}" class="${eq[i] === id ? 'on' : ''}" aria-pressed="${eq[i] === id}" style="--c:${E.list[id].color}">${E.list[id].name}</button>`).join('') : '<em>空</em>'}</div></div>`;
    return `<section class="${P}-skills${pts ? ' ready' : ''}" style="--n:${tree.length}">
        <div class="${P}-gymhd"><small>招式點</small><b data-count="${pts}" data-count-key="skill">${pts}</b></div>${skills}
      </section>
      <section class="${P}-elems">
        <div class="${P}-elnodes">${els}</div>
        <div class="${P}-mix">
          <div class="${P}-slots">${slot(0, '拳頭')}<u>＋</u>${slot(1, '重擊與術式')}</div>
          <p>${key ? `<b>${esc(E.reactions[key].name)}</b>${esc(E.reactions[key].desc)}。先用一種打中，再用另一種引爆。${snap.nextStage && !snap.nextStage.react ? '第三戰才解開。' : ''}` : '兩格裝不同元素，先後打中就會爆出反應。'}</p>
          <ul>${Object.keys(E.reactions).map(k => { const [x, y] = k.split('+'); return `<li class="${k === key ? 'on' : ''}" title="${esc(E.reactions[k].desc)}"><i style="color:${E.list[x].color}">${E.list[x].name}</i><i style="color:${E.list[y].color}">${E.list[y].name}</i>${esc(E.reactions[k].name)}</li>`; }).join('')}</ul>
        </div>
      </section>`;
  }

  _crewLine(crew) {
    const T = this._tuning && this._tuning.crew;
    if (!T || !crew || !crew.length) return '';
    const n = {};
    for (const id of crew) n[id] = (n[id] || 0) + 1;
    return `<div class="${P}-crewline">${Object.keys(n).map(id => `<span style="--c:${T.types[id].color}">${esc(T.types[id].name)}${n[id] > 1 ? ` ×${n[id]}` : ''}</span>`).join('')}</div>`;
  }

  // 請小弟的抽屜
  _shopHtml(snap) {
    const T = this._tuning && this._tuning.crew;
    if (!T || !this.shopOpen) return '';
    const crew = snap.p1Build.crew || [], min = (this._tuning.casinoEconomy.minBet || 50);
    return `<div class="${P}-shop" data-act="shop-close"><section role="dialog" aria-label="請小弟">
      <header><h2>請小弟</h2><span>${crew.length}/${T.max}</span>${this._bankHtml(snap.chips)}<button type="button" class="${P}-b quiet" data-act="shop-close">關閉</button></header>
      <p>請了就跟你到這輪結束，會真的上場動手。被打倒的下一戰會自己回來。人越多，下一個越貴。</p>
      <div class="${P}-hires">${Object.keys(T.types).map(id => {
        const d = T.types[id], cost = snap.hireCosts[id], ok = crew.length < T.max && snap.chips - cost >= min;
        return `<button type="button" class="${P}-hire" data-hire="${id}" style="--c:${d.color}" ${ok ? '' : 'disabled'}><i></i><strong>${esc(d.name)}</strong><small>${esc(d.desc)}</small><b>${cost}</b></button>`;
      }).join('')}</div>
      ${this._crewLine(crew)}
    </section></div>`;
  }

  // 桌上的籌碼堆：由大到小疊，最多 10 枚
  _stackHtml(amount) {
    let left = amount, html = '', n = 0;
    for (const v of [500, 100, 50]) while (left >= v && n < 10) { html += `<i class="d${v}" style="--n:${n}"></i>`; left -= v; n++; }
    return `<div class="${P}-stack" aria-hidden="true">${html}</div>`;
  }

  _stakes(snap) {
    let side = 0;
    for (const k of Object.keys(this.form.sideBets)) side += Number(this.form.sideBets[k]) || 0;
    const parlay = this.form.parlayKind ? this.form.parlayAmount : 0;
    return { side, parlay, total: this.form.mainAmount + side + parlay, room: Math.max(0, snap.chips - side - parlay) };
  }

  // 改押注金額：不會超過手上的
  _setBet(want) {
    const room = this._stakes({ chips: this.cb.getChips ? this.cb.getChips() : 1000 }).room, next = Math.max(0, Math.min(room, want));
    if (next === this.form.mainAmount) return false;
    this.form.mainAmount = next;
    this.errorMsg = '';
    this.sfx.sfxChip(room ? next / room : 0);
    return true;
  }

  // 三個動作：選人、推錢、放一句狠話
  _renderPreMatch(snap) {
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1, cards: [] };
    const p2 = snap.p2Build || { archetype: 'SUMMONER', level: 1, cards: [] };
    const odds = snap.odds || { p1: 1.8, p2: 1.8 }, F = this.form;
    const econ = (this._tuning && this._tuning.casinoEconomy) || {}, minBet = econ.minBet || 50, conDefs = econ.contracts || {};
    const st = this._stakes(snap), bet = F.mainAmount, dare = (F.contracts || [])[0];
    const raw = odds[F.side] * (dare ? conDefs[dare].mult : 1), mult = Math.round(raw * 100) / 100, pay = Math.round(bet * raw);   // 跟結算同一條算式，差一枚都不行
    const line = id => this.dareLine(id, F.side, { p1Build: p1, p2Build: p2 });
    const CR = this._tuning && this._tuning.crew, ok = bet >= minBet && st.total <= snap.chips, all = ok && bet === st.room;
    const picker = snap.roundIndex === 1 && !snap.activeWager
      ? `<div class="${P}-picker" role="group" aria-label="選你的鬥士">${ARCH_ORDER.map(id => `<button type="button" data-pick-arch="${id}" class="${p1.archetype === id ? 'on' : ''}" style="--c:${ARCH_META[id].color}" title="${ARCH_META[id].zh}" aria-label="${ARCH_META[id].zh}" aria-pressed="${p1.archetype === id}">${emblem(id)}</button>`).join('')}</div>`
      : '';
    const pen = (snap.activeMatchPenalties || []).map(p => (PENALTY_LABELS[p] && PENALTY_LABELS[p].name) || p).join('、');
    const steps = Math.max(1, Math.ceil(st.room / 50)), at = Math.min(steps, Math.ceil(bet / 50)), win = Math.round((odds.p1WinProb ?? 0.5) * 100);

    this._tone('table');
    this._paint(`
      <header class="${P}-bar">
        <div class="${P}-ttl"><h2>${esc(((snap.schedule && snap.schedule.label) || '地下擂台').replace(/^R\d+・/, ''))}</h2>${this._roundsHtml(snap)}${snap.stage ? `<p class="${P}-verb"><b>${esc(snap.stage.verb)}</b>${esc(snap.stage.desc)}</p>` : ''}</div>
        ${CR && p1.crew && snap.roundIndex >= (snap.crewFrom || CR.fromRound) ? `<button type="button" class="${P}-b gold" data-act="shop">小弟 ${p1.crew.length}/${CR.max}</button>` : ''}
        ${this._bankHtml(snap.chips)}
        <button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
      </header>
      <section class="${P}-corners">
        ${this._cornerHtml('p1', p1, odds.p1, picker, dare && line(dare))}
        <div class="${P}-versus"><b>VS</b><button type="button" class="${P}-b quiet" data-act="dossier">看底細</button></div>
        ${this._cornerHtml('p2', p2, odds.p2, '', dare && line(dare))}
        <div class="${P}-tug" style="--w:${win}%" role="img" aria-label="莊家看好你的人 ${win}%，對手 ${100 - win}%"><span>${win}%</span><i>莊家看好誰贏</i><span>${100 - win}%</span></div>
      </section>
      <p class="${P}-alert" ${pen ? '' : 'hidden'}>血債生效：${esc(pen)}</p>
      <section class="${P}-pot">
        <div class="${P}-sum" aria-live="polite">
          <div class="${P}-box bet">${this._stackHtml(bet)}<span><small>押</small><b data-count="${bet}" data-count-key="bet">${bet}</b></span></div>
          <div class="${P}-box odds${dare ? ' hot' : ''}"><small>${dare ? '賠率 × 狠話' : '賠率'}</small><b data-count="${mult}" data-dec="2" data-count-key="odds">${mult}</b></div>
          <div class="${P}-box pay">${this._stackHtml(pay)}<span><small>贏了拿</small><b data-count="${pay}" data-count-key="pay">${pay}</b></span></div>
        </div>
        <div class="${P}-push">
          <button type="button" class="${P}-b quiet" data-add="-50" aria-label="少押 50" ${bet > minBet ? '' : 'disabled'}>-</button>
          <input type="range" id="${P}Amt" min="1" max="${steps}" step="1" value="${at}" style="--v:${steps > 1 ? (at - 1) / (steps - 1) : 1}" aria-label="推籌碼" aria-valuetext="押 ${bet}">
          <button type="button" class="${P}-b quiet" data-add="50" aria-label="多押 50" ${bet < st.room ? '' : 'disabled'}>+</button>
          <button type="button" class="${P}-b gold" data-amt="ALL" ${bet < st.room ? '' : 'disabled'}>全押</button>
        </div>
      </section>
      ${(snap.dares || []).length ? `<section class="${P}-dares"><p>${dare ? '話放出去了：做到就照上面賠，沒做到，贏了也整注沒收' : '放一句狠話？做到賠更多，沒做到，贏了也整注沒收'}</p>
        ${snap.dares.map((id, i) => `<button type="button" data-dare="${id}" class="${dare === id ? 'on' : ''}" aria-pressed="${dare === id}"><i class="${P}-key">${i + 1}</i><strong>「${esc(line(id))}」</strong><small>${esc(id === 'blitz' && snap.blitzSec ? `${snap.blitzSec} 秒內打完` : conDefs[id].desc)}</small><em>×${conDefs[id].mult}</em></button>`).join('')}</section>` : ''}
      <footer class="${P}-go">
        <span class="${P}-err">${esc(this.errorMsg)}</span>
        <button type="button" class="${P}-b cta${all ? ' all' : ''}" data-act="lock-and-fight" ${ok ? '' : 'disabled'}>${bet < minBet ? '先推籌碼' : st.total > snap.chips ? '籌碼不夠' : `${all ? '全押' : '押'} <b data-count="${st.total}" data-count-key="stake">${st.total}</b> 開打<i class="${P}-key"> Enter</i>`}</button>
      </footer>${this._shopHtml(snap)}${this._dossierHtml(snap)}`, `pre${snap.roundIndex}`);
    const range = this.screenEl.querySelector(`#${P}Amt`);
    if (range) range.value = at;   // 按鈕或鍵盤改金額時，拉桿要跟著走
  }

  _renderSettlement(snap) {
    const s = snap.lastSettlement || {};
    const net = s.netProfit || 0, won = net >= 0;
    const rows = [];
    const add = (label, val, note) => rows.push({ label, val, note });
    add(`主盤押${s.mainSide === 'p1' ? '紅方' : '藍方'}　${s.mainStake} × ${(Number(s.mainOddsUsed || 1) * (s.contractMult || 1)).toFixed(2)}`, s.mainPayout || 0, s.mainResult === 'broken' ? '押中，但沒收' : undefined);
    for (const c of s.contracts || []) add(`狠話「${this.dareLine(c.id, s.mainSide, snap)}」×${c.mult}`, 0, c.hit ? '做到' : s.mainResult === 'broken' ? '沒做到，整注沒收' : '沒做到');
    if (s.clutchBonus > 0) add('絕境接管逆轉小費', s.clutchBonus);
    if (s.topUpStake > 0) add(`開打後追單　本金 ${s.topUpStake}`, s.topUpPayout || 0);
    for (const k of Object.keys(s.sidePayouts || {})) {
      const sp = s.sidePayouts[k];
      add(`${(SIDE_BET_LABELS[k] && SIDE_BET_LABELS[k].title) || k}　${sp.stake} × ${Number(sp.multiplier).toFixed(1)}`, sp.hit ? sp.payout : 0);
    }
    const pr = s.parlayResult;
    if (pr) add(`串關 ${pr.legsCompleted}/${pr.legsNeeded}`, pr.status === 'won' ? s.parlayPayout : 0, pr.status === 'alive' ? '過第一關，下場續' : pr.status === 'push' ? '平手保留' : '');
    if (s.interventionSpend > 0) add('黑哨花費', -s.interventionSpend);
    const STEP = 240, START = 260, endAt = START + rows.length * STEP;

    const loan = s.bloodDebtOffer
      ? `<div class="${P}-loan"><b>籌碼見底了，要借 ${s.bloodDebtOffer.amount} 續命嗎？</b><small>下一場開局要付出一項代價。</small>
          <div>${(s.bloodDebtOffer.penalties || []).map(p => `<button type="button" class="${P}-b red" data-loan="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div></div>`
      : s.bloodDebtAccepted ? `<p class="${P}-alert">已借 ${s.bloodDebtAccepted.amount}，下一場記得還債。</p>` : '';
    const D = this._tuning && this._tuning.casinoEconomy.doubleUp;
    const dbl = D && s.nextState === 'DRAFT' && (s.lastDouble || net > 0)
      ? `<div class="${P}-double ${s.lastDouble || ''}">${s.lastDouble === 'lost' ? '<b>翻車了，這場白打。</b>' : `<span><b>${s.lastDouble === 'won' ? `翻倍成功，現在賺 ${net}` : '要不要翻倍再賭？'}</b><small>拿這場賺的 ${net} 去賭，${Math.round(D.winChance * 100)}% 變兩倍，不然歸零。還能賭 ${D.maxTimes - (s.doubleUps || 0)} 次。</small></span>
          <button type="button" class="${P}-b gold" data-act="double" ${s.doubleUps < D.maxTimes ? '' : 'disabled'}>翻倍</button>`}</div>` : '';
    const next = s.nextState === 'DRAFT' ? (snap.p1Build && snap.p1Build.skills ? '去修練' : '去抽一張卡') : s.nextState === 'RUN_VICTORY' ? '領取冠軍' : '看最後結果';
    const facts = [['斷肢', s.dismemberCount || 0], ['拆樓', s.buildingsDestroyed || 0], ['格擋再生', s.parryRegens || 0], ['秒數', Math.round(s.matchElapsed || 0)]];

    this._tone(won ? 'win' : 'lose');
    const fresh = this._paint(`
      <div class="${P}-receipt ${won ? 'won' : 'lost'}" style="--end:${endAt}ms">
        <header><h2>${s.winner === 'p1' ? '紅方獲勝' : s.winner === 'p2' ? '藍方獲勝' : '平手，退回主盤本金'}</h2><small>${s.reason === 'time_up' ? '時間到判定' : 'KO'}${s.tookOverThisMatch ? '，你親自上場' : ''}</small></header>
        <ul class="${P}-facts">${facts.map(([k, v]) => `<li>${k} <b>${v}</b></li>`).join('')}</ul>
        <ol class="${P}-lines">${rows.map((r, i) => `<li style="--d:${START + i * STEP}ms"><span>${esc(r.label)}</span><b class="${r.val > 0 ? 'up' : r.val < 0 ? 'down' : 'zero'}">${r.note || (r.val > 0 ? `+${r.val}` : r.val < 0 ? r.val : '沒中')}</b></li>`).join('')}</ol>
        <div class="${P}-net"><small>這場${won ? '賺' : '賠'}</small><b data-count="${net}" data-from="0" data-sign data-wait="${endAt}">${net}</b>${this._bankHtml(snap.chips, '手上籌碼')}</div>
        ${s.nextState === 'DRAFT' && snap.nextStage ? `<p class="${P}-stage next"><small>下一戰解開</small><b>${esc(snap.nextStage.verb)}</b>${esc(snap.nextStage.unlock)}</p>` : ''}
        ${dbl}${loan}
        <footer><button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
        <button type="button" class="${P}-b cta" data-act="proceed">${next}<i class="${P}-key"> Enter</i></button></footer>
      </div>`, `set${s.roundIndex}`);
    if (fresh) rows.forEach((r, i) => this.sfx.sfxTally(i, r.val > 0, (START + i * STEP) / 1000));
  }

  // ───── 升級瞬間 ─────
  _pickInfo(c, archetype) {
    const T = this._tuning.skills.trees[archetype], E = this._tuning.elements.list, s = c.kind === 'skill' ? T.find(x => x.id === c.id) : E[c.id];
    return {
      name: s.name, color: c.kind === 'skill' ? ARCH_META[archetype].color : s.color,
      desc: c.kind === 'element' ? (c.rank > 1 ? `${s.desc}，效果更強` : `拳頭帶${s.name}，打中${s.desc}`) : c.rank > 1 ? s.up[c.rank - 2] : s.desc,
      core: c.steps.length > 1 ? T[0].name : '',
    };
  }
  pickTitle(c, archetype) { const p = this._pickInfo(c, archetype); return c.rank > 1 ? `${p.name} ${'ⅠⅡⅢ'[c.rank - 1]}` : p.name; }

  _renderFeatured(snap) {
    const b = snap.p1Build, mid = (snap.featured.length - 1) / 2, n0 = learnedCount(b);
    this._paint(`
      <header class="${P}-bar">
        <div class="${P}-ttl"><h2>選一個新本事</h2>${this._roundsHtml(snap)}</div>
        ${this._bankHtml(snap.chips)}
        <button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
      </header>
      <section class="${P}-hand pick">${snap.featured.map((c, i) => {
        const p = this._pickInfo(c, b.archetype), gain = c.steps.filter(s => s.kind === 'skill' && !b.skills[s.id]).length, look = LOOKS[Math.min(LOOKS.length, n0 + gain) - 1];
        return `<button type="button" class="${P}-card up" data-feat="${i}" data-tilt="12" style="--i:${i};--r:${(i - mid) * 3}deg;--y:${Math.abs(i - mid) * 10}px;--c:${p.color}">
          <span class="${P}-ctag">${c.rank > 1 ? '升階' : c.kind === 'skill' ? '新招' : '新元素'}</span><span class="${P}-cart">${c.kind === 'skill' ? emblem(b.archetype) : `<b class="${P}-glyph">${p.name}</b>`}</span>
          <strong>${esc(this.pickTitle(c, b.archetype))}</strong>
          <span class="${P}-cdesc">${esc(p.desc)}</span>
          ${p.core || gain ? `<span class="${P}-plus">${[p.core && `一起學會${p.core}`, gain && look && `外型多了${look}`].filter(Boolean).map(esc).join('<br>')}</span>` : ''}
          <span class="${P}-cup">${c.cost} 點</span>
        </button>`;
      }).join('')}</section>
      <footer class="${P}-go"><p>選了馬上變身，先示範一次，再換你試打。你有 ${snap.skillPoints} 點招式點，花剩的等等自己分配。</p>
        <button type="button" class="${P}-b quiet" data-act="skip-featured">不選，自己分配</button></footer>`, `feat${snap.roundIndex}`);
  }

  showMoment(c, build, touch) {
    if (!this.root) return;
    this.hideMoment();
    const p = this._pickInfo(c, build.archetype), n = learnedCount(build), look = c.steps.some(s => s.kind === 'skill') && c.rank === 1 || c.steps.length > 1 ? LOOKS[Math.min(LOOKS.length, n) - 1] : '';
    const key = touch ? { J: '攻', K: '術', L: '防', S: '防' } : { J: 'J', K: 'K', L: 'L', S: 'Shift' };
    const el = document.createElement('div');
    el.className = `${P}-moment freeze`;
    el.style.setProperty('--c', p.color);
    el.innerHTML = `<i class="${P}-mflash"></i>
      <div class="${P}-mtop"><h2>${esc(this.pickTitle(c, build.archetype))}</h2><p>${esc(p.desc)}${look ? `<br><em>外型多了${esc(look)}</em>` : ''}</p></div>
      <div class="${P}-mbar"><div><small data-mphase>看好了</small><p>${esc(touch && DEMOS[c.id].touch || DEMOS[c.id].tip).replace(/\{(\w)\}/g, (_, k) => `<kbd>${key[k]}</kbd>`)}</p></div>
        <span class="${P}-mdmg"><small>這套傷害</small><b>0</b></span>
        <button type="button" class="${P}-b quiet" data-moment="demo">再示範</button>
        <button type="button" class="${P}-b red" data-moment="done">繼續${touch ? '' : `<i class="${P}-key"> Enter</i>`}</button></div>`;
    el.addEventListener('click', e => { const b = e.target.closest('[data-moment]'); if (b) { b.blur(); this.sfx.sfxChip(); this.cb.onMoment?.(b.dataset.moment); } });
    this.root.appendChild(el);
    this.momentEl = el;
    this.screenEl.style.display = 'none';
    this.sfx.sfxWin();
  }
  momentPhase(phase) {
    const el = this.momentEl;
    if (!el) return;
    el.classList.remove('freeze');
    el.classList.toggle('try', phase === 'try');
    el.querySelector('[data-mphase]').textContent = phase === 'try' ? '換你試' : '示範中';
    this._mdmg = 0; el.querySelector(`.${P}-mdmg b`).textContent = '0';
  }
  momentDamage(v) {
    const n = Math.round(v);
    if (!this.momentEl || n === this._mdmg) return;
    const b = this.momentEl.querySelector(`.${P}-mdmg b`), up = n > (this._mdmg || 0);
    this._mdmg = n; b.textContent = n;
    if (up) juice()?.pop(b, 1.18);
  }
  hideMoment() { this.momentEl?.remove(); this.momentEl = null; }

  _renderDraft(snap) {
    if (snap.featured && snap.featured.length) { this._tone('draft'); this._renderFeatured(snap); return; }
    const choices = snap.draftChoices || [];
    const slot = snap.p1SlotUsage || { graftUsed: 0, graftMax: 1, modUsed: 0, modMax: 3 };
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1 };
    const mid = (choices.length - 1) / 2;
    const cards = choices.map((c, i) => {
      const st = CARD_STYLE[c.category] || { cls: 'white', tag: '詞條' };
      const src = c.category === 'archetype_upgrade' ? p1.archetype : c.slotOverrides && c.slotOverrides.subSlot && c.slotOverrides.subSlot.sourceArchetype;
      const art = ARCH_META[src] ? emblem(src) : icon(CARD_ICON[c.id]);
      return `<button type="button" class="${P}-card ${st.cls}" data-draft="${esc(c.id)}" data-tilt="12" style="--i:${i};--r:${(i - mid) * 3}deg;--y:${Math.abs(i - mid) * 10}px${ARCH_META[src] ? `;--c:${ARCH_META[src].color}` : ''}">
        <span class="${P}-ctag">${st.tag}</span><span class="${P}-cart">${art}</span>
        <strong>${esc(c.name.replace(/^(嫁接|禁藥)：/, ''))}</strong>
        <span class="${P}-cdesc">${esc(c.nextLevelSummary || c.desc || '')}</span>
        ${c.toLevel ? `<span class="${P}-cup">Lv.${c.fromLevel} → Lv.${c.toLevel}</span>` : ''}
      </button>`;
    }).join('');
    this._tone('draft');
    // 第一步修練、第二步抽卡；沒有招式樹的模式直接抽卡
    if (p1.skills && this.draftStep !== 'card') {
      const left = (snap.statPoints || 0) + (snap.skillPoints || 0);
      this._paint(`
      <header class="${P}-bar">
        <div class="${P}-ttl"><h2>修練</h2>${this._roundsHtml(snap)}</div>
        ${this._bankHtml(snap.chips)}
        <button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
      </header>
      ${this._trainHtml(snap)}
      ${this._treeHtml(snap)}
      <footer class="${P}-go"><p>${left ? '每學一階，傷害和血量也會跟著長。點數沒用完可以留到下一輪。' : '練完了，去抽卡吧。'}</p>
        <button type="button" class="${P}-b cta" data-act="to-cards">去抽一張卡<i class="${P}-key"> Enter</i></button></footer>`, `train${snap.roundIndex}`);
      return;
    }
    this._paint(`
      <header class="${P}-bar">
        <div class="${P}-ttl"><h2>${p1.skills ? `抽一張，帶進第 ${snap.roundIndex + 1} 戰` : '練一練，再抽一張'}</h2>${this._roundsHtml(snap)}</div>
        ${this._bankHtml(snap.chips)}
        ${p1.skills ? `<button type="button" class="${P}-b quiet" data-act="to-train">回去修練</button>` : ''}<button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
      </header>
      ${p1.skills ? '' : this._trainHtml(snap)}
      <section class="${P}-hand">${cards}</section>
      <footer class="${P}-owned"><div>${this._cardPillsHtml(p1.cards)}</div><p>${snap.statPoints && !p1.skills ? `還有 ${snap.statPoints} 點沒練，可以留到下一輪。` : ''}嫁接 ${slot.graftUsed}/${slot.graftMax}，詞條 ${slot.modUsed}/${slot.modMax}。滿了會換掉最舊的那張。</p></footer>`, `draft${snap.roundIndex}`);
  }

  _renderEnd(snap, records) {
    const win = snap.state === 'RUN_VICTORY';
    const p1 = snap.p1Build || { archetype: 'OVERCHARGE', level: 1, cards: [] };
    const m1 = ARCH_META[p1.archetype] || ARCH_META.OVERCHARGE;
    const rec = records || { bestChips: snap.chips, runsWon: win ? 1 : 0, champions: [] };
    const champs = (rec.champions || []).slice(0, 4).map((ch, i) => `<li style="--d:${400 + i * 90}ms"><span>${i + 1}　${(ARCH_META[ch.archetype] || { zh: ch.archetype }).zh} Lv.${ch.level}，${(ch.cards || []).length} 張卡</span><b class="up">${ch.chips}</b></li>`).join('')
      || `<li style="--d:400ms"><span>還沒有人打通五戰，第一個名字留給你。</span></li>`;
    this._tone(win ? 'win' : 'lose');
    this._paint(`
      <div class="${P}-receipt end ${win ? 'won' : 'lost'}" style="--end:300ms;--c:${m1.color}">
        <header><h2>${win ? '地下拳王' : '破產'}</h2><small>${win ? '五戰全部打完，帶著籌碼走人' : '籌碼輸光，被請出場'}</small></header>
        <div class="${P}-champ"><div class="${P}-emblem">${emblem(p1.archetype)}</div><div><b>${m1.zh} Lv.${p1.level}</b><div class="${P}-minis">${this._cardPillsHtml(p1.cards)}</div></div></div>
        <div class="${P}-net"><small>最終籌碼</small><b data-count="${snap.chips}" data-from="0" data-wait="300">${snap.chips}</b><div class="${P}-bank"><small>最高紀錄</small><b>${Math.max(rec.bestChips || 0, snap.chips)}</b></div></div>
        <h3>冠軍榜</h3><ol class="${P}-lines">${champs}</ol>
        <footer><button type="button" class="${P}-b quiet" data-act="exit-lobby">離開<i class="${P}-key"> Esc</i></button>
        <button type="button" class="${P}-b cta" data-act="restart">再來一輪<i class="${P}-key"> Enter</i></button></footer>
      </div>`, 'end');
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
    if (sideBtn) {
      if (this.form.side === sideBtn.dataset.side) return;
      this.sfx.sfxChip();
      this.form.side = sideBtn.dataset.side;
      this.errorMsg = '';
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }

    const dareBtn = t.closest('[data-dare]');
    if (dareBtn) {
      const id = dareBtn.dataset.dare, off = this.form.contracts[0] === id;
      if (off) this.sfx.sfxChip(); else this.sfx.sfxDare();
      this.form.contracts = off ? [] : [id];
      this.cb.onRefresh?.();
      if (!off) { juice()?.pop(dareBtn, 1.06); juice()?.shake(this.screenEl.querySelector(`.${P}-corner:not(.on) .${P}-emblem`)); }   // 被嗆的那個人抖一下
      return;
    }
    const learnBtn = t.closest('[data-learn]');
    if (learnBtn) {
      const [kind, id] = learnBtn.dataset.learn.split(':'), r = this.cb.onLearn && this.cb.onLearn(kind, id);
      if (!r || !r.ok) { juice()?.shake(learnBtn); return; }
      if (r.rank === 1) this.sfx.sfxWin(); else this.sfx.sfxTally(r.rank * 3, true, 0);
      juice()?.pop(learnBtn, r.rank === 1 ? 1.14 : 1.07);
      return;
    }
    const equipBtn = t.closest('[data-equip]');
    if (equipBtn) {
      const [i, id] = equipBtn.dataset.equip.split(':'), r = this.cb.onEquip && this.cb.onEquip(Number(i), id);
      if (!r || !r.ok) return;
      this.sfx.sfxCard();
      juice()?.pop(this.screenEl && this.screenEl.querySelector(`.${P}-mix p b`), 1.3);
      return;
    }
    const hireBtn = t.closest('[data-hire]');
    if (hireBtn) {
      const r = this.cb.onHire && this.cb.onHire(hireBtn.dataset.hire);
      if (!r || !r.ok) { juice()?.shake(hireBtn); return; }
      this.form.mainAmount = Math.min(this.form.mainAmount, this._stakes({ chips: r.chips }).room);
      this.sfx.sfxLoan();
      juice()?.pop(hireBtn, 1.06);
      if (this.cb.onRefresh) this.cb.onRefresh();
      return;
    }
    if (t.closest(`.${P}-shop section`) && !t.closest('[data-act]:not(.' + P + '-shop)')) return;   // 點抽屜裡面的空白不要關掉

    const statBtn = t.closest('[data-stat]');
    if (statBtn) {
      const r = this.cb.onTrain && this.cb.onTrain(statBtn.dataset.stat);
      if (!r || !r.ok) { juice()?.shake(statBtn); return; }
      this.sfx.sfxTally(r.value, true, 0);
      if (r.perk) { this.sfx.sfxWin(); juice()?.pop(statBtn, 1.14); } else juice()?.pop(statBtn.querySelector('b'), 1.5);
      return;
    }

    const addBtn = t.closest('[data-add]');
    const amtBtn = t.closest('[data-amt]');
    if (addBtn || amtBtn) {
      if (this._setBet(addBtn ? this.form.mainAmount + Number(addBtn.dataset.add) : amtBtn.dataset.amt === 'ALL' ? Infinity : Number(amtBtn.dataset.amt))) this.cb.onRefresh?.();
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

    const featBtn = t.closest('[data-feat]');
    if (featBtn) {
      if (this._picking) return;
      const i = Number(featBtn.dataset.feat), J = juice(), go = () => { this._picking = false; const r = this.cb.onFeatured?.(i); if (r && !r.ok && this.cb.onRefresh) this.cb.onRefresh(); };
      this.sfx.sfxCard();
      if (!J || J.reduced() || !featBtn.animate) { go(); return; }
      // 選中的那張衝到眼前，直接接上定格
      this._picking = true;
      const f = { duration: 300, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' };
      for (const c of featBtn.parentElement.children) c.animate(c === featBtn ? [{}, { scale: 0.92, offset: 0.35 }, { scale: 2.6, opacity: 0 }] : [{}, { translate: '0 60vh', rotate: '12deg', opacity: 0 }], f);
      setTimeout(go, 290);
      return;
    }
    const draftBtn = t.closest('[data-draft]');
    if (draftBtn) {
      if (this._picking) return;
      this.sfx.sfxCard();
      const id = draftBtn.dataset.draft, J = juice();
      if (!J || J.reduced() || !draftBtn.animate) { if (this.cb.onPickCard) this.cb.onPickCard(id); return; }
      // 選中的卡彈起來收進手裡，其他兩張掉下桌
      this._picking = true;
      const f = { duration: 340, easing: 'cubic-bezier(.5,-.2,.7,1)', fill: 'forwards' };
      for (const c of draftBtn.parentElement.children) {
        c.animate(c === draftBtn ? [{}, { translate: '0 -34px', scale: 1.1, offset: 0.45 }, { translate: '0 70vh', scale: 0.4 }] : [{}, { translate: '0 80vh', rotate: '14deg', opacity: 0 }], f);
      }
      setTimeout(() => { this._picking = false; if (this.cb.onPickCard) this.cb.onPickCard(id); }, 330);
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
        contracts: (this.form.contracts || []).slice(),
        parlay: this.form.parlayKind ? { kind: this.form.parlayKind, amount: this.form.parlayAmount } : null,
      };
      if (this.cb.onLockAndFight) this.cb.onLockAndFight(payload);
    } else if (act === 'shop' || act === 'shop-close') {
      this.sfx.sfxCard();
      this.shopOpen = act === 'shop';
      if (this.cb.onRefresh) this.cb.onRefresh();
    } else if (act === 'dossier' || act === 'dossier-close') {
      this.sfx.sfxCard();
      this.dossierOpen = act === 'dossier';
      this.cb.onRefresh?.();
    } else if (act === 'skip-featured') {
      this.sfx.sfxCard();
      this.cb.onSkipFeatured?.();
    } else if (act === 'to-cards' || act === 'to-train') {
      this.sfx.sfxCard();
      this.draftStep = act === 'to-cards' ? 'card' : 'train';
      if (this.cb.onRefresh) this.cb.onRefresh();
    } else if (act === 'double') {
      const r = this.cb.onDoubleUp && this.cb.onDoubleUp();
      if (!r || !r.ok) return;
      if (r.won) this.sfx.sfxWin(); else this.sfx.sfxTakeover(false);
      const box = this.screenEl && this.screenEl.querySelector(`.${P}-receipt`);
      if (r.won) juice()?.pop(box, 1.05); else juice()?.shake(box);
    } else if (act === 'hud') {
      this.cycleHud();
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

      if (this.momentEl) {   // 道場裡：Enter／Esc 繼續，其他鍵留給出招
        if (k === 'Enter' || k === 'NumpadEnter' || k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.cb.onMoment?.('done'); }
        return;
      }
      if (st === 'LIVE_MATCH' && k === 'KeyH') { e.preventDefault(); e.stopImmediatePropagation(); this.cycleHud(); return; }
      if (k === 'Escape' && (this.shopOpen || this.dossierOpen)) { e.preventDefault(); e.stopImmediatePropagation(); this.shopOpen = this.dossierOpen = false; if (this.cb.onRefresh) this.cb.onRefresh(); return; }
      if (k === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.cb.onExitLobby) this.cb.onExitLobby();
        return;
      }

      if (st === 'PRE_MATCH') {
        if (this.shopOpen || this.dossierOpen) return;
        const step = { ArrowLeft: -50, ArrowRight: 50 }[k], side = { KeyA: 'p1', KeyD: 'p2' }[k], n = /^Digit[1-3]$/.test(k) ? Number(k.slice(-1)) : 0;
        if (step || side || n) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (step) { if (this._setBet(Math.max(50, this.form.mainAmount + step))) this.cb.onRefresh?.(); }
          else this.screenEl?.querySelectorAll(side ? `[data-side="${side}"]` : '[data-dare]')[side ? 0 : n - 1]?.click();
          return;
        }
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
        const go = (k === 'Enter' || k === 'NumpadEnter') && this.screenEl?.querySelector('[data-act="to-cards"]');
        if (go) { e.preventDefault(); e.stopImmediatePropagation(); go.click(); return; }
        if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') {
          e.preventDefault();
          e.stopImmediatePropagation();
          const idx = Number(k.slice(-1)) - 1;
          const cards = this.screenEl && this.screenEl.querySelectorAll('[data-draft],[data-feat]');
          if (cards && cards[idx]) cards[idx].click();
        }
        const si = ['KeyQ', 'KeyW', 'KeyE', 'KeyR'].indexOf(k);
        if (si >= 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.screenEl?.querySelectorAll('[data-stat]')[si]?.click();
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
