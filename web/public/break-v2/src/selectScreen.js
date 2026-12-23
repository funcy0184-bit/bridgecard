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
      line: 'S+E 附身遙控式神 × 上/下/後+K 戰術號令', tags: ['附身開鬼', '戰術號令', '舉球追擊'],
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
    {
      id: 'STASIS', zh: '凝滯', color: '#EAB308', accent: '#22D3EE',
      line: '空中時停定身 × 狂灌十拳疊箭頭核爆', tags: ['空中時停', '動能疊加', '一鍵引爆'],
      // 時空菱形定身框與蓄能方向箭頭
      svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,6 58,32 32,58 6,32" fill="none" stroke="currentColor" stroke-width="4.5"/><path d="M16 32 H44 M36 22 L48 32 L36 42" fill="none" stroke="var(--odss-acc)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
  ];
  const MODES = [
    { id: 'training', zh: '訓練模式', en: 'TRAINING' },
    { id: 'vs_ai', zh: '單人打 AI', en: 'VS AI' },
    { id: 'vs_2p', zh: '雙人同機', en: '2P VERSUS' },
    { id: 'watch', zh: 'AI 對決', en: 'AI VS AI' },
    { id: 'team_2v2', zh: '2v2 組隊大亂鬥', en: 'TEAM BATTLE' },
    { id: 'casino', zh: '地下賭場', en: 'UNDERGROUND' },
  ];
  const DIFFS = [
    { id: 'easy', zh: '新手', en: 'EASY' },
    { id: 'normal', zh: '熱血', en: 'NORMAL' },
    { id: 'hard', zh: '鬼神', en: 'HARD' },
  ];
  // 2v2 操控方式
  const CONTROLS = [
    { id: '1p_ai', zh: '1P＋AI 隊友', en: 'vs 2 AI' },
    { id: '2p_coop', zh: '2P 同機雙打', en: 'vs 2 AI' },
    { id: 'ai_watch', zh: '4 AI 觀戰', en: 'AI WATCH' },
  ];
  const OPP_LABEL = { training: '假人', vs_ai: 'CPU', vs_2p: '2P', watch: 'AI-2', team_2v2: 'TEAM 2', casino: '黑市對手' };
  const SELF_LABEL = { watch: 'AI-1' };
  const TEAM_SELF_LABEL = 'TEAM 1';
  const ARCH_IDS = ARCH.map(a => a.id);
  const RANDOM_IDX = ARCH.length;      // 頭像格最後一格＝RANDOM
  // 主遊戲角色 id 對照（整合時方便用）
  const ARCHETYPE_TO_CHAR = { SUMMONER: 'hyakki', OVERCHARGE: 'breaker', EARTH: 'earthking', PRISM: 'prism', ANCHOR: 'anchor', NITRO: 'nitro', WORMHOLE: 'wormhole', POLARITY: 'polarity', COLOSSUS: 'colossus', STASIS: 'stasis' };
  // 大廳顯示時會吞掉（不讓主遊戲收到）的按鍵；Esc、F 鍵、Ctrl/⌘ 組合鍵一律放行
  const SWALLOW = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Space|Enter|Backspace|Delete|Tab|ShiftLeft|ShiftRight|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash)$/;

  const CSS = `
.${P}-root{position:fixed;inset:0;z-index:9000;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.${P}-root.${P}-inbox{position:absolute}
.${P}-root *{box-sizing:border-box}
.${P}-panel{position:absolute;inset:0;height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px;padding:14px 18px 0;overflow:hidden;background:radial-gradient(ellipse at 50% 40%,rgba(10,8,20,.55),rgba(3,2,8,.88) 70%);backdrop-filter:blur(2px)}
.${P}-panel::before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(-62deg,rgba(255,255,255,.025) 0 2px,transparent 2px 14px)}
.${P}-top{position:relative;display:flex;align-items:center;justify-content:center;gap:10px 18px;flex-wrap:wrap}
.${P}-head{display:flex;align-items:flex-end;gap:8px;transform:skewX(-10deg)}
.${P}-title{font:italic 900 clamp(22px,2.8vw,36px)/1 system-ui,sans-serif;letter-spacing:.02em;color:#fff;-webkit-text-stroke:1.5px #000;text-shadow:3px 3px 0 #000,5px 5px 0 #ff4d2e}
.${P}-ver{font:900 11px/1 system-ui,sans-serif;background:#fff;color:#000;padding:4px 6px 3px;border:2px solid #000;box-shadow:2px 2px 0 #000;margin-bottom:4px}
.${P}-modes{display:flex;gap:7px;flex-wrap:wrap;justify-content:center}
.${P}-btn{appearance:none;border:0;cursor:pointer;font:inherit;color:inherit;background:none;padding:0}
.${P}-home a{display:block;padding:8px 4px;font-weight:700;font-size:14px;white-space:nowrap;color:#cfc9dd;text-decoration:none}
.${P}-home a:hover,.${P}-home a:focus-visible{color:#fff;text-decoration:underline}
.${P}-mode{position:relative;transform:skewX(-14deg);background:#000;padding:2px;transition:transform .08s}
.${P}-mode>span{display:block;background:#1b1824;padding:6px 13px 5px;font-weight:900;font-size:13.5px;letter-spacing:.03em;white-space:nowrap}
.${P}-mode small{display:block;font:italic 900 9.5px/1 system-ui,sans-serif;opacity:.6;margin-top:2px;letter-spacing:.12em}
.${P}-mode.${P}-on{transform:skewX(-14deg) translateY(-2px)}
.${P}-mode.${P}-on>span{background:#fff;color:#000;box-shadow:inset 0 -4px 0 #ff4d2e}
.${P}-mode[data-mode="team_2v2"].${P}-on>span{box-shadow:inset 0 -4px 0 #2ee6ff}
.${P}-mode[data-mode="casino"].${P}-on>span{box-shadow:inset 0 -4px 0 #ffd400}
.${P}-mode:hover>span{outline:2px solid rgba(255,255,255,.5)}
.${P}-sub{min-height:28px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;font-size:12px;color:#cfc9dd;width:100%}
.${P}-pill{transform:skewX(-14deg);border:2px solid #000;background:#2a2535;padding:4px 11px;font-weight:900;font-size:12px;box-shadow:2px 2px 0 #000}
.${P}-pill.${P}-on{background:#ffd400;color:#000}
.${P}-pill[data-diff="hard"].${P}-on{background:#ff2e4d;color:#fff}
.${P}-pill[data-diff="easy"].${P}-on{background:#5ee7ff}
.${P}-kbd{display:inline-block;min-width:17px;padding:2px 4px 1px;border:1.5px solid #000;border-radius:4px;background:#efeaf8;color:#000;font:900 10px/1.3 system-ui,sans-serif;text-align:center;box-shadow:0 2px 0 #000;margin:0 2px}
.${P}-main{position:relative;display:grid;grid-template-columns:minmax(0,1fr) clamp(150px,15vw,210px) minmax(0,1fr);gap:clamp(8px,1.2vw,16px);min-height:0}
.${P}-side{--side:#ff2e4d;position:relative;display:flex;flex-direction:column;gap:8px;min-height:0;background:rgba(10,8,16,.72);border:3px solid #000;box-shadow:5px 5px 0 #000;padding:10px 12px;clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}
.${P}-side[data-side="R"]{--side:#2ee6ff}
.${P}-side.${P}-act{border-color:var(--side)}
.${P}-shead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.${P}-side[data-side="R"] .${P}-shead{flex-direction:row-reverse}
.${P}-who{font:italic 900 18px/1 system-ui,sans-serif;background:var(--side);color:#000;padding:5px 12px 4px;transform:skewX(-14deg);border:2px solid #000;box-shadow:2px 2px 0 #000;white-space:nowrap}
.${P}-side[data-side="L"] .${P}-who{color:#fff}
.${P}-cnt{font:italic 900 11px/1 system-ui,sans-serif;color:#bdb6cc;letter-spacing:.08em}
.${P}-picks{display:flex;flex-direction:column;gap:8px;flex:0 0 auto}
.${P}-two .${P}-picks{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.${P}-pick{--c:#fff;--odss-acc:#fff;position:relative;display:flex;align-items:center;gap:10px;padding:10px 12px;border:2px solid #000;background:linear-gradient(150deg,color-mix(in srgb,var(--c) 28%,#16131f) 0%,#120f1a 70%,#0b0910 100%);cursor:pointer;transition:border-color .1s}
.${P}-pick.${P}-on{border-color:var(--side);box-shadow:0 0 0 2px var(--side)}
.${P}-badge{width:52px;height:52px;flex:0 0 auto;color:var(--c);filter:drop-shadow(3px 3px 0 #000)}
.${P}-two .${P}-badge{width:38px;height:38px}
.${P}-badge svg{width:100%;height:100%;display:block}
.${P}-pinfo{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px;text-align:left}
.${P}-ptop{display:flex;align-items:center;gap:6px;font:italic 900 11px/1 system-ui,sans-serif;color:var(--side)}
.${P}-ptop i{font-style:normal;color:#cfc9dd;font-weight:700}
.${P}-name{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.${P}-zh{font-weight:900;font-size:18px;color:#fff;line-height:1.1}
.${P}-two .${P}-zh{font-size:15px}
.${P}-en{font:italic 900 11px/1 system-ui,sans-serif;color:var(--c);letter-spacing:.04em}
.${P}-line{font-weight:700;font-size:12px;line-height:1.3;color:#d8d2e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${P}-two .${P}-line{display:none}
.${P}-dice{margin-left:auto;transform:skewX(-12deg);border:2px solid #000;background:#221e2c;color:#fff;padding:3px 8px;font:900 11px/1 system-ui,sans-serif;box-shadow:2px 2px 0 #000}
.${P}-dice:hover{background:#342e44}
.${P}-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;flex:1;align-content:start;min-height:0;overflow-y:auto;padding-top:2px}
.${P}-cell{--c:#fff;--odss-acc:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:7px 4px;border:2px solid #000;background:#181522;color:#e8e3f2;cursor:pointer;transition:transform .07s,border-color .08s,background .08s}
.${P}-cell:hover{background:#252035;border-color:rgba(255,255,255,.55);transform:translateY(-1px)}
.${P}-cell.${P}-on{background:color-mix(in srgb,var(--c) 32%,#181522);border-color:var(--c);box-shadow:0 0 0 2px var(--c) inset;color:#fff}
.${P}-cell.${P}-mate{border-color:rgba(255,255,255,.45)}
.${P}-cico{width:28px;height:28px;color:var(--c);filter:drop-shadow(2px 2px 0 #000)}
.${P}-cico svg{width:100%;height:100%;display:block}
.${P}-clbl{font-weight:900;font-size:11.5px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.${P}-mid{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:0;text-align:center}
.${P}-vs{font:italic 900 clamp(48px,6.2vw,84px)/.9 system-ui,sans-serif;color:#ffd400;-webkit-text-stroke:3px #000;text-shadow:5px 5px 0 #000,8px 8px 0 #ff4d2e;transform:skewX(-14deg) rotate(-6deg)}
.${P}-vs::after{content:"";display:block;height:5px;margin:6px -14px 0;background:linear-gradient(90deg,#ff2e4d,#2ee6ff);transform:skewX(-30deg)}
.${P}-fight{position:relative;transform:skewX(-14deg);background:#000;padding:4px}
.${P}-fight>span{display:block;background:#ffd400;color:#000;font:italic 900 clamp(22px,2.4vw,32px)/1 system-ui,sans-serif;padding:11px 22px 9px;letter-spacing:.04em;box-shadow:inset 0 -5px 0 #ff4d2e}
.${P}-fight:hover>span{filter:brightness(1.1);transform:scale(1.03)}
.${P}-fight small{display:block;font:900 10px/1.2 system-ui,sans-serif;letter-spacing:.06em;margin-top:4px;opacity:.78}
.${P}-ctl{display:flex;flex-direction:column;gap:6px;width:100%}
.${P}-ctl b{font:italic 900 11px/1 system-ui,sans-serif;color:#2ee6ff;letter-spacing:.08em}
.${P}-chip{transform:skewX(-14deg);border:2px solid #000;background:#221e2c;padding:5px 8px;font-weight:900;font-size:12px;box-shadow:2px 2px 0 #000;color:#fff;white-space:nowrap}
.${P}-chip small{display:block;font:italic 900 9px/1 system-ui,sans-serif;opacity:.65;margin-top:2px}
.${P}-chip.${P}-on{background:#2ee6ff;color:#000}
.${P}-hint{font-size:11px;color:#cfc9dd;line-height:1.6}
.${P}-keys{position:relative;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;padding:6px 12px 9px;background:linear-gradient(transparent,rgba(0,0,0,.78));font-size:11px;color:#cfc9dd;pointer-events:none;margin:0 -18px}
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
@media (max-width:860px){.${P}-panel{overflow-y:auto;grid-template-rows:repeat(3,max-content)}.${P}-main{grid-template-columns:minmax(0,1fr);grid-auto-rows:max-content}.${P}-mid{flex-direction:row;flex-wrap:wrap}.${P}-vs{font-size:44px}.${P}-ctl{flex-direction:row;flex-wrap:wrap;justify-content:center}}
@media (max-width:860px) and (orientation:portrait){.${P}-mid{order:3;position:sticky;bottom:0;z-index:2;gap:10px;padding:8px 0 10px;background:linear-gradient(transparent,rgba(5,4,10,.94) 28%)}.${P}-vs{font-size:30px}.${P}-mid .${P}-hint{display:none}}
@media (orientation:landscape) and (max-width:960px) and (max-height:500px){.${P}-panel{overflow-y:auto;grid-template-rows:repeat(3,max-content);gap:6px;padding-top:8px}.${P}-main{grid-template-columns:minmax(0,1fr) 128px minmax(0,1fr)}.${P}-mid{flex-direction:column;flex-wrap:nowrap;position:sticky;top:0;align-self:start;gap:8px;padding-top:4px}.${P}-vs{font-size:38px}.${P}-fight>span{font-size:20px;padding:10px 14px 8px}.${P}-mid .${P}-hint{display:none}.${P}-side{padding:7px 8px;gap:6px}.${P}-pick{padding:6px 8px}.${P}-badge{width:36px;height:36px}.${P}-mode>span{padding:5px 9px 4px;font-size:12.5px}.${P}-sub{min-height:0}}
@media (pointer:coarse){.${P}-keys{display:none}.${P}-panel{padding-bottom:12px}}
@media (prefers-reduced-motion:reduce){.${P}-fight>span{animation:none!important}}
`;

  // ───────────────────────────── 狀態 ─────────────────────────────
  const S = {
    inited: false, visible: false, leaving: false,
    rootEl: null, panel: null, trans: null, els: {},
    onStartMatch: null,
    cfg: {
      mode: 'training', aiDifficulty: 'normal', p1Archetype: 'OVERCHARGE', p2Archetype: 'SUMMONER',
      team1: ['OVERCHARGE', 'NITRO'], team2: ['SUMMONER', 'WORMHOLE'], team2v2Control: '1p_ai',
    },
    // 每一側（L＝TEAM 1／1P，R＝TEAM 2／CPU／2P）兩個槽位的游標（頭像格索引，RANDOM_IDX＝隨機）
    sel: { L: [1, 5], R: [0, 6] },
    lock: { L: [false, false], R: [false, false] },
    active: { L: 0, R: 0 },   // 滑鼠點頭像時要填哪一個槽位
    focus: 'L0',              // 單鍵盤流程：L0 → (L1) → R0 → (R1) → ready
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
    syncSelFromCfg();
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
  const isTeam = () => S.cfg.mode === 'team_2v2';
  const slotsOf = () => (isTeam() ? 2 : 1);
  const order = () => (isTeam() ? ['L0', 'L1', 'R0', 'R1'] : ['L0', 'R0']);
  const okArch = a => ARCH_IDS.includes(a);
  function mergeCfg(c) {
    if (!c || typeof c !== 'object') return;
    if (MODES.some(m => m.id === c.mode)) S.cfg.mode = c.mode;
    if (DIFFS.some(d => d.id === c.aiDifficulty)) S.cfg.aiDifficulty = c.aiDifficulty;
    if (okArch(c.p1Archetype)) S.cfg.p1Archetype = c.p1Archetype;
    if (okArch(c.p2Archetype)) S.cfg.p2Archetype = c.p2Archetype;
    if (Array.isArray(c.team1) && c.team1.length === 2 && c.team1.every(okArch)) S.cfg.team1 = c.team1.slice();
    if (Array.isArray(c.team2) && c.team2.length === 2 && c.team2.every(okArch)) S.cfg.team2 = c.team2.slice();
    if (CONTROLS.some(x => x.id === c.team2v2Control)) S.cfg.team2v2Control = c.team2v2Control;
  }
  function syncSelFromCfg() {
    const ix = a => Math.max(0, ARCH_IDS.indexOf(a));
    if (isTeam()) {
      S.sel.L = S.cfg.team1.map(ix);
      S.sel.R = S.cfg.team2.map(ix);
    } else {
      S.sel.L[0] = ix(S.cfg.p1Archetype);
      S.sel.R[0] = ix(S.cfg.p2Archetype);
    }
  }
  const randIdx = () => Math.floor(Math.random() * ARCH.length);
  const resolved = i => (i >= RANDOM_IDX ? randIdx() : i);
  function payload() {
    const L = S.sel.L.map(resolved), R = S.sel.R.map(resolved);
    const id = i => ARCH_IDS[i];
    const team = isTeam();
    return {
      mode: S.cfg.mode,
      aiDifficulty: S.cfg.aiDifficulty,
      p1Archetype: id(L[0]) || S.cfg.p1Archetype,
      p2Archetype: id(R[0]) || S.cfg.p2Archetype,
      team1: team ? [id(L[0]), id(L[1])] : S.cfg.team1.slice(),
      team2: team ? [id(R[0]), id(R[1])] : S.cfg.team2.slice(),
      team2v2Control: S.cfg.team2v2Control,
    };
  }
  function resetLocks() {
    S.lock.L = [false, false]; S.lock.R = [false, false];
    S.active.L = 0; S.active.R = 0;
    S.focus = 'L0';
    clearTimeout(S.autoT);
  }
  const parseSlot = f => ({ side: f[0], i: +f[1] });
  function nextFocus() {
    for (const f of order()) { const { side, i } = parseSlot(f); if (!S.lock[side][i]) return f; }
    return 'ready';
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
  // 有牌桌引擎就只更新有變的地方（選角、切模式不會整塊閃一下）
  const setHtml = (e, html) => { if (root && root.OverdriveJuice) root.OverdriveJuice.morph(e, html); else e.innerHTML = html; };
  const kbd = k => `<span class="${P}-kbd">${k}</span>`;
  const RANDOM_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="8" width="48" height="48" rx="8" fill="none" stroke="currentColor" stroke-width="5"/><text x="32" y="46" text-anchor="middle" font-size="38" font-weight="900" fill="currentColor" font-family="system-ui">?</text></svg>';

  function buildSide(side) {
    const sec = el('section', `${P}-side`);
    sec.dataset.side = side;
    sec.innerHTML = `<div class="${P}-shead"><div class="${P}-who"></div><div class="${P}-cnt"></div></div><div class="${P}-picks"></div><div class="${P}-grid"></div>`;
    return sec;
  }

  function buildDom(container, opts) {
    const rootEl = el('div', `${P}-root`);
    if (container !== document.body && opts.fixed !== true) rootEl.classList.add(`${P}-inbox`);
    if (opts.zIndex) rootEl.style.zIndex = String(opts.zIndex);
    rootEl.setAttribute('role', 'dialog');
    rootEl.setAttribute('aria-label', 'OVERDRIVE IMPACT 選角大廳');
    rootEl.style.display = 'none';

    const panel = el('div', `${P}-panel`);
    const top = el('div', `${P}-top`);
    top.appendChild(el('div', `${P}-home`, '<a href="/">← 回蟲洞遊樂場</a>'));
    top.appendChild(el('div', `${P}-head`, `<div class="${P}-title">OVERDRIVE IMPACT</div><div class="${P}-ver">V4.4</div>`));
    const modes = el('div', `${P}-modes`);
    for (const m of MODES) {
      const b = el('button', `${P}-btn ${P}-mode`, `<span>${m.zh}<small>${m.en}</small></span>`);
      b.type = 'button'; b.dataset.mode = m.id; b.tabIndex = -1;
      modes.appendChild(b);
    }
    top.appendChild(modes);
    const sub = el('div', `${P}-sub`);
    top.appendChild(sub);
    panel.appendChild(top);

    const main = el('div', `${P}-main`);
    const sideL = buildSide('L'), sideR = buildSide('R');
    const mid = el('div', `${P}-mid`);
    mid.innerHTML = `<div class="${P}-vs">VS</div>`;
    const fight = el('button', `${P}-btn ${P}-fight`, `<span>FIGHT!<small>ENTER / SPACE</small></span>`);
    fight.type = 'button'; fight.tabIndex = -1;
    const ctl = el('div', `${P}-ctl`);
    const hint = el('div', `${P}-hint`);
    mid.appendChild(fight); mid.appendChild(ctl); mid.appendChild(hint);
    main.appendChild(sideL); main.appendChild(mid); main.appendChild(sideR);
    panel.appendChild(main);

    panel.appendChild(el('div', `${P}-keys`, [
      `${kbd('WASD')} 移動`,
      `${kbd('J')} 三段攻`,
      `${kbd('K')} 術／蓄力`,
      `${kbd('L')} 按住防禦集氣`,
      `${kbd('Shift')} 衝刺`,
      `${kbd('E')} 貼身抓摔`,
      `${kbd('[')}${kbd(']')} 慢動作`,
      `${kbd('Esc')} 選角`,
    ].map(s => `<span>${s}</span>`).join('')));

    const trans = el('div', `${P}-trans`, `<div class="${P}-flash"></div><div class="${P}-band ${P}-b1">READY</div><div class="${P}-band ${P}-b2">FIGHT!</div>`);

    rootEl.appendChild(panel);
    rootEl.appendChild(trans);
    container.appendChild(rootEl);

    S.rootEl = rootEl; S.panel = panel; S.trans = trans;
    S.els = { modes, sub, sides: { L: sideL, R: sideR }, ctl, hint, fight };

    if (root && root.OverdriveJuice) { root.OverdriveJuice.background(rootEl, 'lobby'); root.OverdriveJuice.tilt(panel); }

    // 滑鼠：事件委派（只在大廳內部，不碰主頁其他元素）
    panel.addEventListener('click', onClick);
  }

  function sideLabel(side) {
    const mode = S.cfg.mode;
    if (side === 'L') return isTeam() ? TEAM_SELF_LABEL : (SELF_LABEL[mode] || '1P');
    return OPP_LABEL[mode];
  }
  // 槽位上的小字：誰在操控
  function slotCtl(side, i) {
    const m = S.cfg.mode;
    if (!isTeam()) {
      if (side === 'L') return m === 'watch' ? 'AI' : '1P';
      return m === 'vs_2p' ? '2P' : m === 'training' ? '假人' : 'AI';
    }
    const c = S.cfg.team2v2Control;
    if (side === 'R' || c === 'ai_watch') return 'AI';
    if (i === 0) return '1P';
    return c === '2p_coop' ? '2P' : 'AI 隊友';
  }
  const slotName = (side, i) => (isTeam() ? `${side === 'L' ? 'P1' : 'CPU'}-${i ? 'B' : 'A'}` : sideLabel(side));

  function renderSide(side) {
    const sec = S.els.sides[side];
    const n = slotsOf(), act = Math.min(S.active[side], n - 1);
    sec.classList.toggle(`${P}-act`, S.focus[0] === side);
    sec.classList.toggle(`${P}-two`, n === 2);
    sec.querySelector(`.${P}-who`).textContent = sideLabel(side);
    sec.querySelector(`.${P}-cnt`).textContent = n === 2 ? '點上方槽位再選角' : '點頭像即選';
    let html = '';
    for (let i = 0; i < n; i++) {
      const slot = `${side}${i}`, idx = S.sel[side][i], a = ARCH[idx];
      const on = i === act;
      const label = slotName(side, i), ctl = slotCtl(side, i);
      html += `<div class="${P}-pick${on ? ` ${P}-on` : ''}" data-pick="${slot}" data-key="${a ? a.id : 'RANDOM'}" data-tilt="6" style="--c:${a ? a.color : '#e8e8ef'};--odss-acc:${a ? a.accent : '#fff'}">
        <div class="${P}-badge">${a ? a.svg : RANDOM_SVG}</div>
        <div class="${P}-pinfo">
          <div class="${P}-ptop">${label}${ctl !== label ? ` <i>${ctl}</i>` : ''}
            <button type="button" tabindex="-1" class="${P}-btn ${P}-dice" data-dice="${slot}">🎲 隨機</button>
          </div>
          <div class="${P}-name"><span class="${P}-zh">${a ? a.zh : '隨機'}</span><span class="${P}-en">${a ? a.id : 'RANDOM'}</span></div>
          ${a ? `<div class="${P}-line">${a.line}</div>` : ''}
        </div>
      </div>`;
    }
    setHtml(sec.querySelector(`.${P}-picks`), html);

    // 5×2 一鍵頭像選擇格（點一下直接選中目前槽位，2v2 點選後自動跳下一槽）
    const curIdx = S.sel[side][act];
    const mateIdx = n === 2 ? S.sel[side][1 - act] : -1;
    let ghtml = '';
    for (let j = 0; j < ARCH.length; j++) {
      const a = ARCH[j];
      const isCur = j === curIdx, isMate = j === mateIdx && !isCur;
      ghtml += `<button type="button" tabindex="-1" class="${P}-btn ${P}-cell${isCur ? ` ${P}-on` : ''}${isMate ? ` ${P}-mate` : ''}" data-pick-char="${side}:${j}" style="--c:${a.color};--odss-acc:${a.accent}">
        <span class="${P}-cico">${a.svg}</span>
        <span class="${P}-clbl">${a.zh}</span>
      </button>`;
    }
    setHtml(sec.querySelector(`.${P}-grid`), ghtml);
  }

  function render() {
    const { modes, sub, ctl, hint, fight } = S.els;
    const mode = S.cfg.mode, team = isTeam();
    for (const b of modes.children) b.classList.toggle(`${P}-on`, b.dataset.mode === mode);

    if (mode === 'vs_ai' || mode === 'watch' || team) {
      sub.innerHTML = `<span style="font-weight:900;margin-right:4px">AI 難度</span>` +
        DIFFS.map(d => `<button type="button" tabindex="-1" class="${P}-btn ${P}-pill${S.cfg.aiDifficulty === d.id ? ` ${P}-on` : ''}" data-diff="${d.id}">${d.zh}</button>`).join('');
    } else if (mode === 'training') {
      sub.innerHTML = `訓練熱鍵：${kbd('R')} 重置　${kbd('T')} 生牆　${kbd('Tab')} 假人　${kbd('F2')} 調參`;
    } else if (mode === 'casino') {
      sub.innerHTML = `<span style="color:#ffd400;font-weight:900">🎰 地下五戰巡迴</span>　Lv1→Lv5 肉鴿進化・看盤下注・盤中黑哨・按 ${kbd('Space')} 隨時掀桌接管！`;
    } else {
      sub.innerHTML = `1P ${kbd('A')}${kbd('D')} 換角　｜　2P ${kbd('←')}${kbd('→')} 換角　｜　按 ${kbd('Enter')} / ${kbd('Space')} 直接開打`;
    }

    renderSide('L');
    renderSide('R');

    ctl.innerHTML = team
      ? `<b>2v2 操控</b>` + CONTROLS.map(c => `<button type="button" tabindex="-1" class="${P}-btn ${P}-chip${S.cfg.team2v2Control === c.id ? ` ${P}-on` : ''}" data-ctl="${c.id}">${c.zh}</button>`).join('')
      : '';

    hint.innerHTML = `點兩側頭像選角<br>按 <b>FIGHT!</b> 或 ${kbd('Enter')} 立刻開打`;
    fight.classList.add(`${P}-ready`);
    fight.classList.remove(`${P}-wait`);
    fight.querySelector('small').textContent = 'ENTER / SPACE';
  }

  // ───────────────────────────── 內部：操作 ─────────────────────────────
  function setMode(id) {
    if (!MODES.some(m => m.id === id) || S.cfg.mode === id) return;
    S.cfg.mode = id;
    syncSelFromCfg();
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
  function setCtl(id) {
    if (!CONTROLS.some(c => c.id === id)) return;
    if (S.cfg.team2v2Control !== id) sfxTick();
    S.cfg.team2v2Control = id;
    render();
  }
  function cycleCtl(d) {
    const i = CONTROLS.findIndex(c => c.id === S.cfg.team2v2Control);
    setCtl(CONTROLS[(i + d + CONTROLS.length) % CONTROLS.length].id);
  }
  // 存回設定（之後切模式、回大廳都記得上次陣容）
  function commitSel() {
    const L = S.sel.L, R = S.sel.R, id = i => ARCH_IDS[i];
    if (isTeam()) {
      if (L.every(i => i < RANDOM_IDX)) S.cfg.team1 = L.map(id);
      if (R.every(i => i < RANDOM_IDX)) S.cfg.team2 = R.map(id);
    } else {
      if (L[0] < RANDOM_IDX) S.cfg.p1Archetype = id(L[0]);
      if (R[0] < RANDOM_IDX) S.cfg.p2Archetype = id(R[0]);
    }
  }
  function move(slot, d) {
    const { side, i } = parseSlot(slot);
    S.active[side] = i;
    const cur = S.sel[side][i] >= RANDOM_IDX ? (d > 0 ? -1 : 0) : S.sel[side][i];
    S.sel[side][i] = (cur + d + ARCH.length) % ARCH.length;
    commitSel();
    sfxTick();
    render();
  }
  function selectChar(side, idx) {
    const n = slotsOf(), i = Math.min(S.active[side], n - 1);
    S.sel[side][i] = idx;
    commitSel();
    if (n === 2) S.active[side] = 1 - i; // 2v2 點完第一位自動切到第二位
    sfxLock(side === 'L' ? 1 : 1.18);
    render();
  }
  // 骰子：直接抽一位顯示出來
  function roll(slot) {
    const { side, i } = parseSlot(slot);
    S.active[side] = i;
    let r = randIdx();
    if (ARCH.length > 1) while (r === S.sel[side][i]) r = randIdx();
    S.sel[side][i] = r;
    commitSel();
    sfxTick(1.3);
    render();
  }
  function pickSlot(slot) {
    const { side, i } = parseSlot(slot);
    S.active[side] = i;
    S.focus = slot;
    sfxTick();
    render();
  }

  function onClick(e) {
    if (!S.visible || S.leaving) return;
    unlockAudio();
    const t = e.target;
    const mb = t.closest(`[data-mode]`); if (mb) { setMode(mb.dataset.mode); return; }
    const db = t.closest(`[data-diff]`); if (db) { setDiff(db.dataset.diff); return; }
    const cb = t.closest(`[data-ctl]`); if (cb) { setCtl(cb.dataset.ctl); return; }
    const dz = t.closest(`[data-dice]`); if (dz) { roll(dz.dataset.dice); return; }
    const pc = t.closest(`[data-pick-char]`);
    if (pc) {
      const [side, idxStr] = pc.dataset.pickChar.split(':');
      selectChar(side, +idxStr);
      return;
    }
    const pk = t.closest(`[data-pick]`); if (pk) { pickSlot(pk.dataset.pick); return; }
    if (t.closest(`.${P}-fight`)) fight();
  }

  function onKey(e) {
    if (!S.visible || S.leaving) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.code;
    if (!SWALLOW.test(k)) return;            // Esc、F 鍵等放行給主程式
    e.preventDefault();
    e.stopImmediatePropagation();
    unlockAudio();
    if (e.repeat && !/^(KeyA|KeyD|KeyW|KeyS|ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(k)) return;

    if (k === 'Digit1' || k === 'Numpad7') return setMode('training');
    if (k === 'Digit2' || k === 'Numpad8') return setMode('vs_ai');
    if (k === 'Digit3' || k === 'Numpad9') return setMode('vs_2p');
    if (k === 'Digit4') return setMode('watch');
    if (k === 'Digit5') return setMode('team_2v2');
    if (k === 'Digit6') return setMode('casino');
    if (k === 'KeyQ') return cycleMode(-1);
    if (k === 'KeyE') return cycleMode(1);
    const hasDiff = S.cfg.mode === 'vs_ai' || S.cfg.mode === 'watch' || S.cfg.mode === 'team_2v2';
    if (hasDiff && k === 'KeyZ') return cycleDiff(-1);
    if (hasDiff && k === 'KeyC') return cycleDiff(1);
    if (isTeam() && k === 'KeyV') return cycleCtl(1);

    // 左側 A/D 換角、右側 ←/→ 換角；Enter / Space 一鍵直接開打
    if (k === 'KeyA') return move(`L${S.active.L}`, -1);
    if (k === 'KeyD') return move(`L${S.active.L}`, 1);
    if (k === 'ArrowLeft') return move(`R${S.active.R}`, -1);
    if (k === 'ArrowRight') return move(`R${S.active.R}`, 1);
    if (k === 'KeyR') { roll(`L${S.active.L}`); roll(`R${S.active.R}`); return; }
    if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') return fight();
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
    // 還停在 RANDOM 的槽位現在抽，並把結果寫回（回大廳時看得到上一場是誰）
    for (const side of ['L', 'R']) S.sel[side] = S.sel[side].map(resolved);
    commitSel();
    const pl = payload();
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

  const ART = Object.fromEntries(ARCH.map(a => [a.id, { svg: a.svg, color: a.color, zh: a.zh }]));
  const API = { init, show, hide, destroy, getConfig, isVisible, ART, ARCHETYPE_TO_CHAR, ARCHETYPES: ARCH_IDS.slice() };
  if (root) root.OverdriveSelectScreen = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);

/* ─────────────────────── 極簡串接小抄（交給整合的人） ───────────────────────
 1. index.html 在 game.js 前加：<script src="src/selectScreen.js"></script>
 2. 開機：OverdriveSelectScreen.init({ onStartMatch: p => game.startFromLobby(p), initialConfig: { mode: 'training' } });
    p = { mode: 'training'|'vs_ai'|'vs_2p'|'watch'|'team_2v2', aiDifficulty: 'easy'|'normal'|'hard', p1Archetype, p2Archetype,
          team1: [A, B], team2: [A, B], team2v2Control: '1p_ai'|'2p_coop'|'ai_watch' }
    流派 → 角色 id：OverdriveSelectScreen.ARCHETYPE_TO_CHAR（SUMMONER→hyakki、OVERCHARGE→breaker、EARTH→earthking、PRISM→prism）
 3. 對戰中按 Esc 回大廳：OverdriveSelectScreen.show(上次的 p)；只想關掉不開打：OverdriveSelectScreen.hide()
 4. 大廳開著時遊戲鍵全被攔（Esc／F 鍵放行）；onStartMatch 觸發前已拆監聽＋blur，主遊戲第一幀就能收鍵
─────────────────────────────────────────────────────────────────────────── */
