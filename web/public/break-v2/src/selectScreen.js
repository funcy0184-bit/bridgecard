'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT — 極簡漫畫風「開局選角與模式大廳」（Zero-Conflict 獨立外掛模組）
// ---------------------------------------------------------------------
// ‧ 單一檔案、零外部圖檔／字型：CSS 自動注入（全部 odss- 前綴），徽章是內聯 SVG。
// ‧ 整檔 IIFE，只對外暴露 window.OverdriveSelectScreen（也支援 CommonJS）。
// ‧ 鍵盤只在大廳「顯示中」才監聽（window 捕獲階段，先於遊戲 input.js 收到並攔下）；
//   一按 FIGHT! 立刻拆掉所有監聽、blur 焦點、面板 display:none + pointer-events:none，
//   只留一層不吃滑鼠的 0.35 秒斜切過場，之後整個大廳完全退場。
// ‧ 選單音效：Web Audio 現場合成，只在使用者操作大廳時才建立 AudioContext，失敗就安靜略過。
// =====================================================================
(function (root) {
  const P = 'odss';
  const ARCH = [
    {
      id: 'SUMMONER', zh: '召喚系', color: '#A855F7', accent: '#E9D5FF',
      line: '小鬼群體包夾 × 排球舉球回傳（小鬼可被打爆）', tags: ['雙鬼夾擊', '舉球追擊', '可擊破式神'],
      // 兩隻小鬼（角）夾著一顆球
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 46 L14 22 L20 32 L26 20 L30 46 Z" fill="currentColor"/><path d="M58 46 L50 22 L44 32 L38 20 L34 46 Z" fill="currentColor"/><circle cx="32" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="4"/><path d="M4 54 H60" stroke="currentColor" stroke-width="4"/></svg>',
    },
    {
      id: 'OVERCHARGE', zh: '全鍵蓄力系', color: '#FF4D2E', accent: '#FFD2C7',
      line: '全身按鍵皆可蓄氣 × 霸體反震拆樓', tags: ['全鍵蓄力', '0.25s 霸體', '鐵壁反震'],
      // 六角護盾裡的閃電
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3 L57 17 L57 47 L32 61 L7 47 L7 17 Z" fill="none" stroke="currentColor" stroke-width="5"/><path d="M36 10 L18 36 L30 36 L26 54 L46 26 L33 26 Z" fill="currentColor"/></svg>',
    },
    {
      id: 'EARTH', zh: '地葬操岩系', color: '#F59E0B', accent: '#06B6D4',
      line: '護身衛星石環繞 × 普攻聯動砸射齊發', tags: ['4 顆衛星石', '護體抵消', '拳石齊射'],
      // 破土而出的三根石柱＋一顆浮石
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M8 58 L12 30 L20 26 L22 58 Z" fill="currentColor"/><path d="M26 58 L28 16 L36 10 L40 58 Z" fill="currentColor"/><path d="M44 58 L46 34 L54 30 L58 58 Z" fill="currentColor"/><path d="M48 8 L56 12 L54 20 L46 18 Z" fill="var(--odss-acc)"/><path d="M2 58 H62" stroke="currentColor" stroke-width="4"/></svg>',
    },
    {
      id: 'PRISM', zh: '鏡界', color: '#2DD4BF', accent: '#A78BFA',
      line: '斜角加速力場鏡 × 超音速彈珠台', tags: ['斜角立鏡', '1.50x 加速', '碎鏡爆裂'],
      // 一面斜鏡＋一道被折角的光
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 54 L50 10" stroke="currentColor" stroke-width="7" stroke-linecap="square"/><path d="M4 32 H30 L30 6" fill="none" stroke="var(--odss-acc)" stroke-width="4"/><path d="M24 12 L30 4 L36 12" fill="none" stroke="var(--odss-acc)" stroke-width="4"/><path d="M44 40 L60 40 M52 32 L52 48" stroke="#fff" stroke-width="3"/></svg>',
    },
    {
      id: 'ANCHOR', zh: '鎖魂', color: '#F97316', accent: '#FED7AA',
      line: '貫穿鎖鏈刺人 × 1.1s 狂暴甩人拆大樓', tags: ['貫穿鎖鏈', '狂暴甩砸', '人形拆樓彈'],
      // 鎖鏈與發光三角錨頭
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><line x1="10" y1="54" x2="42" y2="22" stroke="currentColor" stroke-width="5" stroke-dasharray="8 5" stroke-linecap="round"/><polygon points="56,8 46,32 41,23 32,18" fill="var(--odss-acc)" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>',
    },
    {
      id: 'NITRO', zh: '推進', color: '#F59E0B', accent: '#FEF08A',
      line: '高速爆破衝刺 × 邊衝邊蓄能引爆後空翻', tags: ['爆破衝刺', '邊衝邊蓄能', '瓦斯大爆炸'],
      // 爆破噴射火箭與高壓火焰尾翼
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M52 10 C38 12 24 22 18 36 L28 46 C42 40 52 26 52 10 Z" fill="currentColor"/><circle cx="38" cy="26" r="5" fill="#09090d"/><path d="M18 36 L6 58 L28 46 Z" fill="var(--odss-acc)"/><path d="M14 26 L6 28 L16 36 Z M38 50 L36 58 L28 48 Z" fill="currentColor"/></svg>',
    },
    {
      id: 'WORMHOLE', zh: '裂隙', color: '#38BDF8', accent: '#FB923C',
      line: '藍橘蟲洞無損傳送 × 空間坍縮對撞', tags: ['雙向蟲洞', '無限落體', '空間坍縮'],
      // 藍橘雙蟲洞對穿軌跡
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="18" cy="36" rx="11" ry="18" fill="none" stroke="currentColor" stroke-width="5"/><ellipse cx="46" cy="28" rx="11" ry="18" fill="none" stroke="var(--odss-acc)" stroke-width="5"/><path d="M18 36 L46 28" stroke="#fff" stroke-width="3.5" stroke-dasharray="5 4"/></svg>',
    },
    {
      id: 'POLARITY', zh: '極性', color: '#EF4444', accent: '#60A5FA',
      line: '磁極標記 × 同極超音速彈開／萬物磁吸', tags: ['N極標記', '全場斥飛', '萬物磁吸'],
      // 紅藍 U 型磁鐵與磁力波
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M16 14 V36 C16 48 48 48 48 36 V14" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="square"/><rect x="10" y="10" width="12" height="10" fill="#fff"/><rect x="42" y="10" width="12" height="10" fill="var(--odss-acc)"/></svg>',
    },
    {
      id: 'COLOSSUS', zh: '泰坦', color: '#D97706', accent: '#FBBF24',
      line: '2.2 倍巨化怪獸 × 徒手拔樓當球棒', tags: ['2.2x 巨化', '霸體拼拳', '拔樓全壘打'],
      // 戰神巨拳與皇冠稜角
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 48 L16 16 L28 28 L32 10 L36 28 L48 16 L54 48 Z" fill="currentColor" stroke="#09090d" stroke-width="3" stroke-linejoin="round"/><rect x="12" y="50" width="40" height="7" fill="var(--odss-acc)"/></svg>',
    },
  ];
  const MODES = [
    { id: 'training', zh: '訓練模式', en: 'TRAINING' },
    { id: 'vs_ai', zh: '單人打 AI', en: 'VS AI' },
    { id: 'vs_2p', zh: '雙人同機', en: '2P VERSUS' },
    { id: 'watch', zh: 'AI 對決', en: 'AI VS AI' },
  ];
  const DIFFS = [
    { id: 'easy', zh: '新手', en: 'EASY' },
    { id: 'normal', zh: '熱血', en: 'NORMAL' },
    { id: 'hard', zh: '鬼神', en: 'HARD' },
  ];
  const OPP_LABEL = { training: '假人', vs_ai: 'CPU', vs_2p: '2P', watch: 'AI-2' };
  const SELF_LABEL = { watch: 'AI-1' };
  const ARCH_IDS = ARCH.map(a => a.id);
  // 主遊戲角色 id 對照（整合時方便用）
  const ARCHETYPE_TO_CHAR = { SUMMONER: 'hyakki', OVERCHARGE: 'breaker', EARTH: 'earthking', PRISM: 'prism', ANCHOR: 'anchor', NITRO: 'nitro', WORMHOLE: 'wormhole', POLARITY: 'polarity', COLOSSUS: 'colossus' };
  // 大廳顯示時會吞掉（不讓主遊戲收到）的按鍵；Esc、F 鍵、Ctrl/⌘ 組合鍵一律放行
  const SWALLOW = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Space|Enter|Backspace|Delete|Tab|ShiftLeft|ShiftRight|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash)$/;

  const CSS = `
.${P}-root{position:fixed;inset:0;z-index:9000;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.${P}-root.${P}-inbox{position:absolute}
.${P}-root *{box-sizing:border-box}
.${P}-panel{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;gap:14px;padding:22px 20px 58px;overflow-y:auto;background:radial-gradient(ellipse at 50% 40%,rgba(10,8,20,.55),rgba(3,2,8,.86) 70%);backdrop-filter:blur(2px)}
.${P}-panel::before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(-62deg,rgba(255,255,255,.025) 0 2px,transparent 2px 14px)}
.${P}-head{display:flex;align-items:flex-end;gap:12px;transform:skewX(-10deg);margin-top:4px}
.${P}-title{font:italic 900 clamp(30px,5.4vw,62px)/1 system-ui,sans-serif;letter-spacing:.02em;color:#fff;-webkit-text-stroke:2px #000;text-shadow:4px 4px 0 #000,7px 7px 0 #ff4d2e}
.${P}-ver{font:900 13px/1 system-ui,sans-serif;background:#fff;color:#000;padding:5px 8px 4px;border:2px solid #000;box-shadow:3px 3px 0 #000;margin-bottom:8px}
.${P}-modes{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.${P}-btn{appearance:none;border:0;cursor:pointer;font:inherit;color:inherit;background:none;padding:0}
.${P}-mode{position:relative;transform:skewX(-14deg);background:#000;padding:3px;transition:transform .08s}
.${P}-mode>span{display:block;background:#1b1824;padding:9px 20px 8px;font-weight:900;font-size:16px;letter-spacing:.04em;white-space:nowrap}
.${P}-mode small{display:block;font:italic 900 11px/1 system-ui,sans-serif;opacity:.6;margin-top:3px;letter-spacing:.12em}
.${P}-mode.${P}-on{transform:skewX(-14deg) translateY(-3px)}
.${P}-mode.${P}-on>span{background:#fff;color:#000;box-shadow:inset 0 -5px 0 #ff4d2e}
.${P}-mode:hover>span{outline:2px solid rgba(255,255,255,.5)}
.${P}-sub{min-height:34px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:12px;color:#cfc9dd}
.${P}-pill{transform:skewX(-14deg);border:2px solid #000;background:#2a2535;padding:6px 14px;font-weight:900;font-size:13px;box-shadow:3px 3px 0 #000}
.${P}-pill.${P}-on{background:#ffd400;color:#000}
.${P}-pill[data-diff="hard"].${P}-on{background:#ff2e4d;color:#fff}
.${P}-pill[data-diff="easy"].${P}-on{background:#5ee7ff}
.${P}-kbd{display:inline-block;min-width:18px;padding:2px 5px 1px;border:1.5px solid #000;border-radius:4px;background:#efeaf8;color:#000;font:900 10px/1.3 system-ui,sans-serif;text-align:center;box-shadow:0 2px 0 #000;margin:0 2px}
.${P}-cards{display:flex;gap:clamp(8px,1.6vw,18px);justify-content:center;flex-wrap:wrap;width:100%;max-width:1220px}
.${P}-card{--c:#fff;--odss-acc:#fff;position:relative;flex:1 1 230px;max-width:300px;min-height:268px;background:#000;padding:4px;clip-path:polygon(9% 0,100% 0,91% 100%,0 100%);cursor:pointer;transition:transform .1s}
.${P}-card .${P}-in{position:relative;height:100%;min-height:260px;clip-path:polygon(9% 0,100% 0,91% 100%,0 100%);background:#16131f;background:linear-gradient(160deg,color-mix(in srgb,var(--c) 30%,#16131f) 0%,#14111c 55%,#0c0a12 100%);padding:16px 34px 16px 38px;display:flex;flex-direction:column;gap:8px}
.${P}-card .${P}-in::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.07) 48%,transparent 56%);pointer-events:none}
.${P}-card.${P}-cur1,.${P}-card.${P}-cur2{transform:translateY(-6px)}
.${P}-card.${P}-cur1{background:var(--c)}
.${P}-card.${P}-cur2:not(.${P}-cur1){background:#e8e8ef}
.${P}-badge{width:58px;height:58px;color:var(--c);filter:drop-shadow(3px 3px 0 #000)}
.${P}-badge svg{width:100%;height:100%;display:block}
.${P}-en{font:italic 900 26px/1 system-ui,sans-serif;letter-spacing:.03em;color:#fff;text-shadow:3px 3px 0 #000;-webkit-text-stroke:1px #000}
.${P}-zh{display:inline-block;align-self:flex-start;background:var(--c);color:#000;font-weight:900;font-size:13px;padding:3px 10px;transform:skewX(-14deg);border:2px solid #000}
.${P}-line{font-weight:900;font-size:15px;line-height:1.35;color:#fff;margin-top:2px}
.${P}-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}
.${P}-tag{font-size:11.5px;font-weight:900;padding:3px 8px;background:rgba(0,0,0,.55);border:1.5px solid var(--c);color:#fff;transform:skewX(-12deg)}
.${P}-mk{position:absolute;top:10px;font:italic 900 13px/1 system-ui,sans-serif;padding:5px 9px 4px;border:2px solid #000;box-shadow:2px 2px 0 #000;display:none;z-index:2;transform:skewX(-12deg)}
.${P}-mk1{left:30px;background:#ff2e4d;color:#fff}
.${P}-mk2{right:30px;background:#2ee6ff;color:#000}
.${P}-cur1 .${P}-mk1,.${P}-cur2 .${P}-mk2{display:block}
.${P}-mk.${P}-lock::after{content:" LOCK";font-size:10px}
.${P}-mk.${P}-focus{animation:${P}-blink .5s steps(2) infinite}
@keyframes ${P}-blink{50%{opacity:.35}}
.${P}-opp{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:13px;font-weight:900}
.${P}-opp b{transform:skewX(-12deg);background:#2ee6ff;color:#000;padding:4px 10px;border:2px solid #000}
.${P}-chip{transform:skewX(-14deg);border:2px solid #000;background:#221e2c;padding:6px 12px;font-weight:900;font-size:13px;box-shadow:3px 3px 0 #000;color:#fff}
.${P}-chip.${P}-on{background:var(--c);color:#000}
.${P}-bottom{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;max-width:1220px;flex-wrap:wrap}
.${P}-hint{font-size:12.5px;color:#d6d0e4;line-height:1.7;max-width:640px}
.${P}-fight{position:relative;transform:skewX(-14deg);background:#000;padding:4px;margin-left:auto}
.${P}-fight>span{display:block;background:#ffd400;color:#000;font:italic 900 34px/1 system-ui,sans-serif;padding:12px 40px 10px;letter-spacing:.04em;box-shadow:inset 0 -6px 0 #ff4d2e}
.${P}-fight.${P}-ready>span{animation:${P}-pulse .7s ease-in-out infinite}
.${P}-fight.${P}-wait>span{background:#4a4556;color:#cfc9dd;box-shadow:none}
.${P}-fight small{display:block;font:900 11px/1 system-ui,sans-serif;letter-spacing:.08em;margin-top:5px;opacity:.75}
@keyframes ${P}-pulse{50%{filter:brightness(1.18);transform:scale(1.04)}}
.${P}-keys{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:14px;flex-wrap:wrap;padding:8px 12px 10px;background:linear-gradient(transparent,rgba(0,0,0,.75));font-size:11.5px;color:#bdb6cc;pointer-events:none}
.${P}-keys span{white-space:nowrap}
.${P}-trans{position:absolute;inset:0;pointer-events:none;overflow:hidden;display:none}
.${P}-trans.${P}-go{display:block}
.${P}-band{position:absolute;left:-20%;width:140%;height:30%;display:flex;align-items:center;justify-content:center;font:italic 900 clamp(48px,9vw,120px)/1 system-ui,sans-serif;letter-spacing:.06em;-webkit-text-stroke:3px #000;text-shadow:6px 6px 0 #000;transform:skewY(-8deg) translateX(-110%)}
.${P}-b1{top:24%;background:#000;color:#fff}
.${P}-b2{top:46%;background:#ffd400;color:#fff;border-top:6px solid #000;border-bottom:6px solid #000}
.${P}-go .${P}-b1{animation:${P}-sweep .35s cubic-bezier(.2,.9,.3,1) forwards}
.${P}-go .${P}-b2{animation:${P}-sweep .35s cubic-bezier(.2,.9,.3,1) .05s forwards}
@keyframes ${P}-sweep{0%{transform:skewY(-8deg) translateX(-110%)}38%{transform:skewY(-8deg) translateX(0)}66%{transform:skewY(-8deg) translateX(0)}100%{transform:skewY(-8deg) translateX(110%)}}
.${P}-flash{position:absolute;inset:0;background:#fff;opacity:0}
.${P}-go .${P}-flash{animation:${P}-fl .35s linear forwards}
@keyframes ${P}-fl{0%{opacity:.0}10%{opacity:.55}30%{opacity:0}100%{opacity:0}}
@media (max-width:720px){.${P}-card{min-height:0;flex-basis:100%}.${P}-card .${P}-in{min-height:0}.${P}-fight>span{font-size:26px;padding:10px 26px 8px}}
@media (prefers-reduced-motion:reduce){.${P}-fight.${P}-ready>span,.${P}-mk.${P}-focus{animation:none}}
`;

  // ───────────────────────────── 狀態 ─────────────────────────────
  const S = {
    inited: false, visible: false, leaving: false,
    rootEl: null, panel: null, trans: null, els: {},
    onStartMatch: null,
    cfg: { mode: 'training', aiDifficulty: 'normal', p1Archetype: 'OVERCHARGE', p2Archetype: 'SUMMONER' },
    cur: { p1: 1, p2: 0 },
    lock: { p1: false, p2: false },
    focus: 'p1',          // 單人模式的鍵盤焦點：p1 → p2 → ready
    autoT: 0, leaveT: 0,
    ac: null,
    keyHandler: null, ctxHandler: null,
  };

  // ───────────────────────────── 公開 API ─────────────────────────────
  function init(opts = {}) {
    if (typeof document === 'undefined') return API;
    if (S.inited) destroy();
    S.onStartMatch = typeof opts.onStartMatch === 'function' ? opts.onStartMatch : null;
    mergeCfg(opts.initialConfig);
    injectCss();
    buildDom(opts.container || document.body, opts);
    S.inited = true;
    if (opts.autoShow !== false) show();
    return API;
  }

  function show(currentConfig) {
    if (!S.inited) return API;
    mergeCfg(currentConfig);
    clearTimeout(S.leaveT); clearTimeout(S.autoT);
    S.leaving = false;
    S.cur.p1 = ARCH_IDS.indexOf(S.cfg.p1Archetype);
    S.cur.p2 = ARCH_IDS.indexOf(S.cfg.p2Archetype);
    resetLocks();
    S.rootEl.style.display = '';
    S.rootEl.style.pointerEvents = '';
    S.panel.style.display = '';
    S.trans.classList.remove(`${P}-go`);
    S.visible = true;
    attachKeys();
    render();
    return API;
  }

  function hide() {
    if (!S.inited) return API;
    detachKeys();
    clearTimeout(S.autoT); clearTimeout(S.leaveT);
    S.visible = false; S.leaving = false;
    S.rootEl.style.display = 'none';
    S.rootEl.style.pointerEvents = 'none';
    S.trans.classList.remove(`${P}-go`);
    return API;
  }

  function destroy() {
    hide();
    if (S.rootEl && S.rootEl.parentNode) S.rootEl.parentNode.removeChild(S.rootEl);
    S.rootEl = null; S.inited = false;
  }

  function getConfig() { return payload(); }
  function isVisible() { return S.visible; }

  // ───────────────────────────── 內部：設定 ─────────────────────────────
  function mergeCfg(c) {
    if (!c || typeof c !== 'object') return;
    if (MODES.some(m => m.id === c.mode)) S.cfg.mode = c.mode;
    if (DIFFS.some(d => d.id === c.aiDifficulty)) S.cfg.aiDifficulty = c.aiDifficulty;
    if (ARCH_IDS.includes(c.p1Archetype)) S.cfg.p1Archetype = c.p1Archetype;
    if (ARCH_IDS.includes(c.p2Archetype)) S.cfg.p2Archetype = c.p2Archetype;
  }
  function payload() {
    return {
      mode: S.cfg.mode,
      aiDifficulty: S.cfg.aiDifficulty,
      p1Archetype: ARCH_IDS[S.cur.p1] || S.cfg.p1Archetype,
      p2Archetype: ARCH_IDS[S.cur.p2] || S.cfg.p2Archetype,
    };
  }
  function resetLocks() {
    S.lock.p1 = false; S.lock.p2 = false; S.focus = 'p1';
    clearTimeout(S.autoT);
  }

  // ───────────────────────────── 內部：DOM ─────────────────────────────
  function injectCss() {
    if (document.getElementById(`${P}-style`)) return;
    const st = document.createElement('style');
    st.id = `${P}-style`;
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  const kbd = k => `<span class="${P}-kbd">${k}</span>`;

  function buildDom(container, opts) {
    const rootEl = el('div', `${P}-root`);
    if (container !== document.body && opts.fixed !== true) rootEl.classList.add(`${P}-inbox`);
    if (opts.zIndex) rootEl.style.zIndex = String(opts.zIndex);
    rootEl.setAttribute('role', 'dialog');
    rootEl.setAttribute('aria-label', 'OVERDRIVE IMPACT 選角大廳');
    rootEl.style.display = 'none';

    const panel = el('div', `${P}-panel`);
    panel.appendChild(el('div', `${P}-head`, `<div class="${P}-title">OVERDRIVE IMPACT</div><div class="${P}-ver">V4.4</div>`));

    const modes = el('div', `${P}-modes`);
    for (const m of MODES) {
      const b = el('button', `${P}-btn ${P}-mode`, `<span>${m.zh}<small>${m.en}</small></span>`);
      b.type = 'button'; b.dataset.mode = m.id; b.tabIndex = -1;
      modes.appendChild(b);
    }
    panel.appendChild(modes);

    const sub = el('div', `${P}-sub`);
    panel.appendChild(sub);

    const cards = el('div', `${P}-cards`);
    ARCH.forEach((a, i) => {
      const c = el('div', `${P}-card`);
      c.dataset.idx = String(i);
      c.style.setProperty('--c', a.color);
      c.style.setProperty('--odss-acc', a.accent);
      c.innerHTML = `<div class="${P}-in">
        <span class="${P}-mk ${P}-mk1">1P</span><span class="${P}-mk ${P}-mk2">CPU</span>
        <div class="${P}-badge">${a.svg}</div>
        <div class="${P}-en">${a.id}</div>
        <span class="${P}-zh">${a.zh}</span>
        <div class="${P}-line">${a.line}</div>
        <div class="${P}-tags">${a.tags.map(t => `<span class="${P}-tag">${t}</span>`).join('')}</div>
      </div>`;
      cards.appendChild(c);
    });
    panel.appendChild(cards);

    const opp = el('div', `${P}-opp`);
    panel.appendChild(opp);

    const bottom = el('div', `${P}-bottom`);
    const hint = el('div', `${P}-hint`);
    const fight = el('button', `${P}-btn ${P}-fight`, `<span>FIGHT!<small></small></span>`);
    fight.type = 'button'; fight.tabIndex = -1;
    bottom.appendChild(hint); bottom.appendChild(fight);
    panel.appendChild(bottom);

    panel.appendChild(el('div', `${P}-keys`, [
      `${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')} 移動`,
      `${kbd('J')} 三段輕攻`,
      `${kbd('K')} 蓄力重擊`,
      `${kbd('術')} 流派技`,
      `${kbd('L')}/${kbd('Shift')} 防禦閃避`,
      `${kbd('E')} 抓投廢墟`,
    ].map(s => `<span>${s}</span>`).join('')));

    const trans = el('div', `${P}-trans`, `<div class="${P}-flash"></div><div class="${P}-band ${P}-b1">READY</div><div class="${P}-band ${P}-b2">FIGHT!</div>`);

    rootEl.appendChild(panel);
    rootEl.appendChild(trans);
    container.appendChild(rootEl);

    S.rootEl = rootEl; S.panel = panel; S.trans = trans;
    S.els = { modes, sub, cards, opp, hint, fight };

    // 滑鼠：事件委派（只在大廳內部，不碰主頁其他元素）
    panel.addEventListener('click', onClick);
    S.ctxHandler = e => {
      const card = e.target.closest && e.target.closest(`.${P}-card`);
      if (!card || !S.visible || S.leaving) return;
      e.preventDefault();
      pickP2(+card.dataset.idx, true);
    };
    panel.addEventListener('contextmenu', S.ctxHandler);
  }

  function render() {
    const { modes, sub, cards, opp, hint, fight } = S.els;
    const mode = S.cfg.mode, two = mode === 'vs_2p';
    for (const b of modes.children) b.classList.toggle(`${P}-on`, b.dataset.mode === mode);

    if (mode === 'vs_ai' || mode === 'watch') {
      sub.innerHTML = `<span style="font-weight:900;margin-right:4px">${mode === 'watch' ? '雙方 AI 難度' : 'AI 難度'}</span>` +
        DIFFS.map(d => `<button type="button" tabindex="-1" class="${P}-btn ${P}-pill${S.cfg.aiDifficulty === d.id ? ` ${P}-on` : ''}" data-diff="${d.id}">${d.zh} ${d.en}</button>`).join('') +
        `<span style="margin-left:8px">${kbd('Z')}${kbd('C')} 切難度${mode === 'watch' ? `　觀戰中 ${kbd('Esc')} 回大廳` : ''}</span>`;
    } else if (mode === 'training') {
      sub.innerHTML = `訓練熱鍵：${kbd('R')} 重置　${kbd('T')} 生牆　${kbd('Tab')} 假人　${kbd('F2')} 調參`;
    } else {
      sub.innerHTML = `1P ${kbd('A')}${kbd('D')} 選角 ${kbd('J')} 鎖定 ${kbd('K')} 取消　｜　2P ${kbd('←')}${kbd('→')} 選角 ${kbd('Enter')} 鎖定 ${kbd('Del')} 取消`;
    }

    const lbl = OPP_LABEL[mode], selfLbl = SELF_LABEL[mode] || '1P';
    [...cards.children].forEach((c, i) => {
      c.classList.toggle(`${P}-cur1`, S.cur.p1 === i);
      c.classList.toggle(`${P}-cur2`, S.cur.p2 === i);
      const m1 = c.querySelector(`.${P}-mk1`), m2 = c.querySelector(`.${P}-mk2`);
      m2.textContent = lbl;
      m1.textContent = selfLbl;
      m1.classList.toggle(`${P}-lock`, S.lock.p1);
      m2.classList.toggle(`${P}-lock`, S.lock.p2);
      m1.classList.toggle(`${P}-focus`, !two && S.focus === 'p1' || two && !S.lock.p1);
      m2.classList.toggle(`${P}-focus`, !two && S.focus === 'p2' || two && !S.lock.p2);
    });

    opp.innerHTML = `<b>${lbl === '2P' ? '2P 流派' : lbl === 'CPU' ? 'AI 對手' : lbl === 'AI-2' ? 'AI-2 流派' : '假人流派'}</b>` +
      ARCH.map((a, i) => `<button type="button" tabindex="-1" class="${P}-btn ${P}-chip${S.cur.p2 === i ? ` ${P}-on` : ''}" style="--c:${a.color}" data-p2="${i}">${a.zh}</button>`).join('') +
      `<span style="font-weight:400;font-size:11.5px;color:#bdb6cc;margin-left:6px">（卡片：左鍵 ${selfLbl}／右鍵 ${lbl}）</span>`;

    if (two) {
      hint.innerHTML = `${kbd('1')}${kbd('2')}${kbd('3')}${kbd('4')} 或 ${kbd('Q')}${kbd('E')} 切模式　雙方都 LOCK 後自動開打`;
    } else {
      const step = S.focus === 'p1' ? `選 ${selfLbl} 流派` : S.focus === 'p2' ? `選${lbl}流派` : '準備開打';
      hint.innerHTML = `${kbd('1')}${kbd('2')}${kbd('3')}${kbd('4')} 或 ${kbd('Q')}${kbd('E')} 切模式　${kbd('A')}${kbd('D')} 選角　${kbd('J')}/${kbd('Space')} 確定　${kbd('K')} 返回　<b style="color:#ffd400">▶ ${step}</b>`;
    }
    const ready = two ? (S.lock.p1 && S.lock.p2) : S.focus === 'ready';
    fight.classList.toggle(`${P}-ready`, ready);
    fight.classList.toggle(`${P}-wait`, two && !ready);
    fight.querySelector('small').textContent = two
      ? (ready ? '雙方鎖定！' : `等待鎖定 ${S.lock.p1 ? '1P✔' : '1P…'} ${S.lock.p2 ? '2P✔' : '2P…'}`)
      : (ready ? 'J / SPACE / ENTER' : '連按 J 三下直接開打');
  }

  // ───────────────────────────── 內部：操作 ─────────────────────────────
  function setMode(id) {
    if (!MODES.some(m => m.id === id) || S.cfg.mode === id) return;
    S.cfg.mode = id;
    resetLocks();
    sfxTick();
    render();
  }
  function cycleMode(d) {
    const i = MODES.findIndex(m => m.id === S.cfg.mode);
    setMode(MODES[(i + d + MODES.length) % MODES.length].id);
  }
  function setDiff(id) {
    if (!DIFFS.some(x => x.id === id)) return;
    if (S.cfg.aiDifficulty !== id) sfxTick();
    S.cfg.aiDifficulty = id;
    render();
  }
  function cycleDiff(d) {
    const i = DIFFS.findIndex(x => x.id === S.cfg.aiDifficulty);
    setDiff(DIFFS[(i + d + DIFFS.length) % DIFFS.length].id);
  }
  function move(who, d) {
    if (S.lock[who]) return;
    S.cur[who] = (S.cur[who] + d + ARCH.length) % ARCH.length;
    sfxTick();
    render();
  }
  function lockP(who) {
    if (S.lock[who]) return;
    S.lock[who] = true;
    sfxLock(who === 'p1' ? 1 : 1.25);
    afterLock();
  }
  function unlockP(who) {
    if (!S.lock[who]) return;
    S.lock[who] = false;
    clearTimeout(S.autoT);
    sfxTick(0.7);
    render();
  }
  function afterLock() {
    if (S.cfg.mode === 'vs_2p') {
      clearTimeout(S.autoT);
      if (S.lock.p1 && S.lock.p2) S.autoT = setTimeout(() => { if (S.lock.p1 && S.lock.p2) fight(); }, 450);
    } else {
      S.focus = !S.lock.p1 ? 'p1' : !S.lock.p2 ? 'p2' : 'ready';
    }
    render();
  }
  function pickP1(i, lockIt) {
    S.cur.p1 = i; S.lock.p1 = false;
    if (lockIt) lockP('p1'); else { sfxTick(); render(); }
  }
  function pickP2(i, lockIt) {
    S.cur.p2 = i; S.lock.p2 = false;
    if (lockIt) lockP('p2'); else { sfxTick(); render(); }
  }

  function onClick(e) {
    if (!S.visible || S.leaving) return;
    unlockAudio();
    const t = e.target;
    const mb = t.closest(`[data-mode]`); if (mb) { setMode(mb.dataset.mode); return; }
    const db = t.closest(`[data-diff]`); if (db) { setDiff(db.dataset.diff); return; }
    const pb = t.closest(`[data-p2]`); if (pb) { pickP2(+pb.dataset.p2, true); return; }
    const card = t.closest(`.${P}-card`); if (card) { pickP1(+card.dataset.idx, true); return; }
    if (t.closest(`.${P}-fight`)) fight();
  }

  function onKey(e) {
    if (!S.visible || S.leaving) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.code;
    if (!SWALLOW.test(k)) return;            // Esc、F 鍵等放行給主程式
    // 一律攔下，主遊戲在大廳開著時收不到任何遊戲按鍵
    e.preventDefault();
    e.stopImmediatePropagation();
    unlockAudio();
    if (e.repeat && !/^(KeyA|KeyD|ArrowLeft|ArrowRight)$/.test(k)) return;
    const two = S.cfg.mode === 'vs_2p';

    if (k === 'Digit1' || k === 'Numpad7') return setMode('training');
    if (k === 'Digit2' || k === 'Numpad8') return setMode('vs_ai');
    if (k === 'Digit3' || k === 'Numpad9') return setMode('vs_2p');
    if (k === 'Digit4') return setMode('watch');
    if (k === 'KeyQ') return cycleMode(-1);
    if (k === 'KeyE') return cycleMode(1);
    const hasDiff = S.cfg.mode === 'vs_ai' || S.cfg.mode === 'watch';
    if (hasDiff && k === 'KeyZ') return cycleDiff(-1);
    if (hasDiff && k === 'KeyC') return cycleDiff(1);

    if (two) {
      if (k === 'KeyA') return move('p1', -1);
      if (k === 'KeyD') return move('p1', 1);
      if (k === 'KeyJ' || k === 'Space') return lockP('p1');
      if (k === 'KeyK' || k === 'Backspace') return unlockP('p1');
      if (k === 'ArrowLeft') return move('p2', -1);
      if (k === 'ArrowRight') return move('p2', 1);
      if (k === 'Enter' || k === 'NumpadEnter' || k === 'Numpad1') return lockP('p2');
      if (k === 'Delete' || k === 'Numpad2' || k === 'Numpad0') return unlockP('p2');
      return;
    }
    // 單人（訓練／打 AI）：J 三下流程 p1 → 對手 → FIGHT
    const left = k === 'KeyA' || k === 'ArrowLeft', right = k === 'KeyD' || k === 'ArrowRight';
    if (left || right) {
      if (S.focus === 'ready') { S.focus = 'p2'; S.lock.p2 = false; }
      return move(S.focus, left ? -1 : 1);
    }
    if (k === 'KeyJ' || k === 'Space' || k === 'Enter' || k === 'NumpadEnter') {
      if (S.focus === 'ready') return fight();
      return lockP(S.focus);
    }
    if (k === 'KeyK' || k === 'Backspace') {
      if (S.focus === 'ready') unlockP('p2');
      else if (S.focus === 'p2') unlockP('p1');
      S.focus = !S.lock.p1 ? 'p1' : !S.lock.p2 ? 'p2' : 'ready';
      render();
    }
  }

  function attachKeys() {
    if (S.keyHandler || typeof window === 'undefined') return;
    S.keyHandler = onKey;
    // 捕獲階段：比主遊戲 input.js（window 冒泡階段）更早收到，大廳開著時把遊戲鍵攔下
    window.addEventListener('keydown', S.keyHandler, true);
  }
  function detachKeys() {
    if (!S.keyHandler || typeof window === 'undefined') return;
    window.removeEventListener('keydown', S.keyHandler, true);
    S.keyHandler = null;
  }

  // 開打：先釋放一切，再交棒，最後 0.35 秒過場自動退場
  function fight() {
    if (!S.visible || S.leaving) return;
    clearTimeout(S.autoT);
    const pl = payload();
    S.cfg.p1Archetype = pl.p1Archetype;
    S.cfg.p2Archetype = pl.p2Archetype;
    S.leaving = true;
    S.visible = false;
    detachKeys();
    try { if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch { /* ignore */ }
    S.panel.style.display = 'none';
    S.rootEl.style.pointerEvents = 'none';
    S.trans.classList.remove(`${P}-go`);
    void S.trans.offsetWidth;                       // 重新觸發動畫
    S.trans.classList.add(`${P}-go`);
    sfxFight();
    S.leaveT = setTimeout(() => {
      S.trans.classList.remove(`${P}-go`);
      S.rootEl.style.display = 'none';
      S.leaving = false;
    }, 360);
    if (S.onStartMatch) {
      try { S.onStartMatch({ ...pl }); } catch (err) { if (typeof console !== 'undefined') console.error(err); }
    }
  }

  // ───────────────────────────── 內部：選單音效 ─────────────────────────────
  function unlockAudio() {
    try {
      if (!S.ac) {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return;
        S.ac = new AC();
        S.out = S.ac.createGain();
        S.out.gain.value = 0.5;
        S.out.connect(S.ac.destination);
      }
      if (S.ac.state === 'suspended') S.ac.resume().catch(() => {});
    } catch { S.ac = null; }
  }
  function ready() { return !!(S.ac && S.ac.state === 'running'); }
  function env(g, t, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  // 游標「喀」：極短方波＋帶通
  function sfxTick(pitch = 1) {
    if (!ready()) return;
    try {
      const ac = S.ac, t = ac.currentTime, o = ac.createOscillator(), bp = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 1800 * pitch;
      bp.type = 'bandpass'; bp.frequency.value = 2400 * pitch; bp.Q.value = 3;
      env(g, t, 0.06, 0.035);
      o.connect(bp); bp.connect(g); g.connect(S.out);
      o.start(t); o.stop(t + 0.05);
    } catch { /* 安靜略過 */ }
  }
  // 鎖定「鏘」：兩個略失諧三角波＋金屬高頻
  function sfxLock(pitch = 1) {
    if (!ready()) return;
    try {
      const ac = S.ac, t = ac.currentTime;
      for (const [f, a] of [[880, 0.07], [1328, 0.05], [2637, 0.025]]) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.value = f * pitch;
        env(g, t, a, 0.26);
        o.connect(g); g.connect(S.out);
        o.start(t); o.stop(t + 0.3);
      }
    } catch { /* 安靜略過 */ }
  }
  // 開打「轟」：低頻下滑＋低通雜訊
  function sfxFight() {
    if (!ready()) return;
    try {
      const ac = S.ac, t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.42);
      env(g, t, 0.22, 0.5);
      o.connect(g); g.connect(S.out);
      o.start(t); o.stop(t + 0.55);
      const len = Math.floor(ac.sampleRate * 0.3), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const n = ac.createBufferSource(), lp = ac.createBiquadFilter(), g2 = ac.createGain();
      n.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = 900;
      env(g2, t, 0.12, 0.3);
      n.connect(lp); lp.connect(g2); g2.connect(S.out);
      n.start(t); n.stop(t + 0.32);
    } catch { /* 安靜略過 */ }
  }

  const API = { init, show, hide, destroy, getConfig, isVisible, ARCHETYPE_TO_CHAR, ARCHETYPES: ARCH_IDS.slice() };
  if (root) root.OverdriveSelectScreen = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);

/* ─────────────────────── 極簡串接小抄（交給整合的人） ───────────────────────
 1. index.html 在 game.js 前加：<script src="src/selectScreen.js"></script>
 2. 開機：OverdriveSelectScreen.init({ onStartMatch: p => game.startFromLobby(p), initialConfig: { mode: 'training' } });
    p = { mode: 'training'|'vs_ai'|'vs_2p'|'watch', aiDifficulty: 'easy'|'normal'|'hard', p1Archetype, p2Archetype }
    流派 → 角色 id：OverdriveSelectScreen.ARCHETYPE_TO_CHAR（SUMMONER→hyakki、OVERCHARGE→breaker、EARTH→earthking、PRISM→prism）
 3. 對戰中按 Esc 回大廳：OverdriveSelectScreen.show(上次的 p)；只想關掉不開打：OverdriveSelectScreen.hide()
 4. 大廳開著時遊戲鍵全被攔（Esc／F 鍵放行）；onStartMatch 觸發前已拆監聽＋blur，主遊戲第一幀就能收鍵
─────────────────────────────────────────────────────────────────────────── */
