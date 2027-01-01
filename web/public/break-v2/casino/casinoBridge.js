// =====================================================================
// V5.0 OVERDRIVE IMPACT — 地下黑市賭場運行時橋接器（Casino Bridge）
//   - 薄外殼（Thin Wrapper）：將 CasinoManager + TakeoverController +
//     CasinoOverlayUI 無痛串接至 window.BTL2 (Game)，不侵入物理核心
//   - 完整相容 ES Module 與 window.OverdriveCasinoBridge 全域掛載
// =====================================================================

import { CasinoManager, CASINO_STATES, loadCasinoRecords } from './casinoManager.js';
import { setDefaultLv5Config } from './roguelikeDraft.js';
import { GraftCompanions } from './graftCompanions.js';
import { ElementSystem } from './elements.js';
import { StageRules } from './stages.js';
import { Dojo, Opener, DEMOS } from './levelUp.js';
import { Looks } from './looks.js';
import { GhostForms } from './ghostForms.js';
import { Recovery } from './recovery.js';
import { CrewSystem } from './crew.js';
import { installLevelGates, stepLevelGates, clearLevelGates } from './levelGates.js';
import { CasinoOverlayUI } from './casinoOverlayUI.js';

const CORE_ARCHETYPES = ['SUMMONER', 'OVERCHARGE', 'EARTH', 'PRISM'];
const WATCH_SPEEDS = [1.0, 1.5, 2.0];

function mapToCoreArchetype(arch) {
  const up = String(arch || 'OVERCHARGE').toUpperCase();
  if (CORE_ARCHETYPES.includes(up)) return up;
  if (up === 'HYAKKI') return 'SUMMONER';
  if (up === 'BREAKER') return 'OVERCHARGE';
  if (up === 'EARTHKING') return 'EARTH';
  return 'OVERCHARGE';
}

class CasinoBridge {
  constructor() {
    this.active = false;
    this.tuning = null;
    this.casino = null;
    this.ui = null;
    this.rafId = 0;
    this.lastTs = 0;
    this.realClock = 0;
    this.watchSpeed = 1.0;
    this.koWaitT = 0;
    this.settledThisMatch = false;
    this.hudAccum = 0;

    // Active black-market environmental effects (cleaned up on match end / exit)
    this.flowOverrideRem = 0;
    this.gasClouds = []; // { x, y, life, puffT }
    this._liveKeyHandler = null;
  }

  _game() {
    return (typeof window !== 'undefined' && window.BTL2) ? window.BTL2 : null;
  }

  async _ensureReady() {
    if (this.tuning && this.casino && this.ui) return true;
    const g = this._game();
    if (!g) return false;

    if (!this.tuning) {
      const resp = await fetch('./casino/tuning.json');
      if (!resp.ok) throw new Error(`Failed to load casino/tuning.json (${resp.status})`);
      this.tuning = await resp.json();
    }

    const lv5Base = g.defaultLv5Config || (typeof window !== 'undefined' && window.DEFAULT_LV5_CONFIG) || g.tune;
    setDefaultLv5Config(lv5Base);

    const baseResolver = {
      baseConfig: lv5Base,
      resolveFighterConfig: (typeof window !== 'undefined' && typeof window.resolveFighterConfig === 'function')
        ? window.resolveFighterConfig
        : null,
    };

    if (!this.casino) {
      this.casino = new CasinoManager(this.tuning, { baseResolver });
    } else {
      this.casino.baseResolver = baseResolver;
    }

    if (!this.ui) {
      this.ui = new CasinoOverlayUI({
        getChips: () => (this.casino ? this.casino.chips : 0),
        onRefresh: () => this._renderUI(),
        onSwitchArchetype: arch => this._switchArchetype(arch),
        onLockAndFight: wagerPayload => this._lockAndFight(wagerPayload),
        onIntervention: type => this._triggerIntervention(type),
        onTakeover: () => this._triggerTakeover(),
        onReleaseAI: () => this._releaseToAI(),
        onCycleSpeed: () => this._cycleWatchSpeed(),
        onLiveTopUp: amt => this._placeLiveTopUp(amt),
        onAcceptLoan: penId => this._acceptLoan(penId),
        onProceed: () => this._proceedAfterSettlement(),
        onTrain: id => { const r = this.casino ? this.casino.allocateStat(id) : null; if (r && r.ok) this._renderUI(); return r; },
        onLearn: (kind, id) => { const r = this.casino ? this.casino.learnSkill(kind, id) : null; if (r && r.ok) this._renderUI(); return r; },
        onEquip: (slot, id) => { const r = this.casino ? this.casino.equipElement(slot, id) : null; if (r && r.ok) this._renderUI(); return r; },
        onHire: id => { const r = this.casino ? this.casino.hireCrew(id) : null; if (r && r.ok) this._renderUI(); return r; },
        onFeatured: i => this._pickFeatured(i),
        onSkipFeatured: () => { this.casino?.skipFeatured(); this._renderUI(); },
        onMoment: act => this._momentAct(act),
        onDoubleUp: () => { const r = this.casino ? this.casino.doubleUp() : null; if (r && r.ok) this._renderUI(); return r; },
        onPickCard: cardId => this._pickDraftCard(cardId),
        onRestart: () => this._restartRun(),
        onExitLobby: () => this.exitToLobby(),
      });
      this.ui.setTuning(this.tuning);
      this.ui.mount(document.body);
    }
    return true;
  }

  async launch(config = {}) {
    const g = this._game();
    if (!g) return false;
    try {
      await this._ensureReady();
    } catch (err) {
      if (typeof console !== 'undefined') console.error('[CasinoBridge] init failed:', err);
      return false;
    }

    this.active = true;
    this._clearMatchEffects(g);
    g.casinoMode = true;
    g.casinoHumanP1 = false;
    g.paused = true;
    g.input.capture = false;
    g.input.clear();
    if (g.input2) { g.input2.capture = false; g.input2.clear(); }
    g.pad?.show(false);

    const title = document.querySelector('#title');
    const res = document.querySelector('#result');
    const bar = document.querySelector('#hudHint');
    if (title) title.hidden = true;
    if (res) res.hidden = true;
    if (bar) bar.hidden = true;
    if (g.selectScreen && g.selectScreen.hide) g.selectScreen.hide();

    const startArch = mapToCoreArchetype(config.p1Archetype || (g.currentConfig && g.currentConfig.p1Archetype));
    this.casino.startRun({ archetype: startArch, startLevel: 1, skillTree: true });
    this._attachLiveKeys();
    this._renderUI();
    return true;
  }

  exitToLobby() {
    const g = this._game();
    this.active = false;
    this._stopLoop();
    this._endDojo();
    this._detachLiveKeys();
    if (this.ui) this.ui.hide();
    if (g) {
      this._clearMatchEffects(g);
      g.casinoMode = false;
      g.casinoHumanP1 = false;
      g.paused = false;
      g.setBattleTimeScale(0.85);
      this._clearFighterBuilds(g); // 要在 toTitle 前清：它會用乾淨的清單重算角色數值
      g.toTitle();
    }
  }

  _switchArchetype(arch) {
    if (!this.casino || this.casino.state !== CASINO_STATES.PRE_MATCH || this.casino.roundIndex !== 1) return;
    this.casino.startRun({ archetype: mapToCoreArchetype(arch), startLevel: 1, skillTree: true });
    this._renderUI();
  }

  _restartRun() {
    if (!this.casino) return;
    const prevArch = (this.casino.p1Build && this.casino.p1Build.archetype) || 'OVERCHARGE';
    this.casino.startRun({ archetype: prevArch, startLevel: 1, skillTree: true });
    this._renderUI();
  }

  _lockAndFight(wagerPayload) {
    if (!this.casino) return;
    const w = this.casino.placeWager(wagerPayload);
    if (!w.ok) {
      const msgMap = {
        INSUFFICIENT_CHIPS: '籌碼不足，請調低主盤或邊注金額！',
        INVALID_MAIN_AMOUNT: '主盤下注需為至少 50 的整數。',
        PARLAY_UNAVAILABLE: '本場次不開放跨場串關。',
        INVALID_CONTRACTS: '最多加三個條件。',
        SIDE_BET_LOCKED: '這一戰還沒開放這個邊注。',
      };
      this.ui?.showError(msgMap[w.reason] || `下注失敗：${w.reason}`);
      return;
    }
    this._startFight();
  }

  _applyFighterBuild(g, fighter, resolved) {
    if (!fighter || !resolved) return;
    const cfg = resolved.resolvedConfig;
    fighter.baseConfig = g.defaultLv5Config || g.tune;
    fighter.activeModifiers = Array.isArray(resolved.modifiersApplied) ? resolved.modifiersApplied.slice() : [];
    fighter.resolvedConfig = cfg;
    fighter.aiCapabilities = resolved.aiCapabilities;
    if (cfg && cfg.characters && cfg.characters[fighter.charId]) {
      fighter.ch = cfg.characters[fighter.charId];
    }
    const maxHp = (cfg && cfg.combat && cfg.combat.hp) || 1450;
    fighter.hp = maxHp;
    fighter.hpGhost = maxHp;
    fighter.recoverableHp = 0;
    const startCh = (cfg && cfg.combat && cfg.combat.chakra && typeof cfg.combat.chakra.start === 'number')
      ? cfg.combat.chakra.start
      : 35;
    fighter.chakra = startCh;

    // 套用血債高利貸或禁藥開局斷肢懲罰
    const limbPenalties = resolved.startLimbPenalties || [];
    if (limbPenalties.length > 0) {
      fighter.limbs = { rightArm: true, leftArm: true, rightLeg: true, leftLeg: true };
      let lost = 0;
      for (const limbKey of limbPenalties) {
        if (limbKey in fighter.limbs && fighter.limbs[limbKey] !== false) {
          fighter.limbs[limbKey] = false;
          lost += 1;
        }
      }
      fighter.regenProgress = 0;
      g.limbState[fighter.idx] = {
        lost,
        cd: 0,
        regen: false,
        base: fighter.hp,
        prevHp: fighter.hp,
        oocSec: 0,
        oocHeal: 0,
        fastDur: 0,
        fastT: 0,
        guardHeavyCount: 0,
      };
    }
  }

  // 素質練得越高，身上的氣越重：8 點開始冒光，12 點以上變成黑紫色的鬼氣
  _stepAura(g, dt, builds = [this.casino.p1Build, this.casino.p2Build]) {
    if (g.mode !== 'fight' || !g.particles) return;
    (g.fighters || []).slice(0, 2).forEach((f, i) => {
      const total = Object.values((builds[i] && builds[i].stats) || {}).reduce((a, b) => a + b, 0);
      if (total < 8 || f.ko) return;
      const ghost = total >= 12;
      for (let n = Math.random() < dt * (ghost ? 30 + total * 1.6 : 14) ? 1 : 0; n > 0; n--) {
        const col = ghost ? (Math.random() < 0.55 ? '#7b2ff2' : '#1a0f2e') : f.ch.color2 || f.ch.color;
        g.particles.spawn(3, f.x + (Math.random() - 0.5) * 46, f.y - Math.random() * 84, (Math.random() - 0.5) * 26 - f.vx * 0.05, -70 - Math.random() * (ghost ? 130 : 70), ghost ? 0.62 : 0.42, ghost ? 5 : 3, col);
      }
    });
  }

  // 有人打到下注列後面，就讓它變淡
  _fightersNearBar(g) {
    const v = g.cam.view(), bar = this.ui.barTop();
    return g.fighters.slice(0, 2).some(f => (f.y - v.cy) * v.scale + g.H / 2 > bar - 6 && Math.abs(f.x - v.cx) * v.scale < g.W / 2);
  }

  // 收起觸控鍵並放開所有按住的方向，不然手指還壓著時換手會卡鍵
  _hidePad(g) {
    if (!g.pad?.active) return;
    g.pad.releaseAll();
    g.pad.show(false);
  }

  // 賭場的等級弱化、詞條與借款懲罰只屬於賭場，離場時拿掉，不能帶進其他模式
  _clearFighterBuilds(g) {
    this.ghosts?.stop(g);
    this.recovery?.stop(g);
    this.crew?.stop(g);
    this.elements?.stop(g);
    this.stages?.stop(g);
    this.looks?.stop(g);
    this.opener?.stop();
    this.opener = null;
    for (const f of (g.fighterPool || g.fighters || [])) {
      f.activeModifiers = [];
      f.resolvedConfig = null;
      f.aiCapabilities = null;
      f.graftOrbit = false;
      f.graftThermal = false;
    }
    clearLevelGates(g);
  }

  // 賭場各系統一起開：比賽跟道場共用
  _startSystems(g, builds, stage) {
    (this.grafts = new GraftCompanions()).start(g);
    (this.stages = new StageRules()).start(g, stage);
    (this.recovery = new Recovery()).start(g);
    (this.ghosts = new GhostForms()).start(g, builds);
    (this.elements = new ElementSystem()).start(g, builds, this.tuning.elements, { react: !stage || stage.react });
    (this.crew = new CrewSystem()).start(g, builds, this.tuning.crew ? this.tuning.crew.types : {});
    (this.looks = new Looks()).start(g, builds);
    clearLevelGates(g);
    installLevelGates(g);
    stepLevelGates(g);
  }
  _stepSystems(g, dt, builds) {
    stepLevelGates(g);
    this.stages?.step(g);
    this._stepAura(g, dt, builds);
    this.recovery?.step(g, dt);
    this.ghosts?.step(g, dt);
    this.crew?.step(g, dt);
    this.elements?.step(g, dt);
    this.grafts?.step(g, dt);
  }

  // ───── 升級瞬間 ─────
  _pickFeatured(i) {
    const g = this._game(), r = this.casino ? this.casino.pickFeatured(i) : null;
    if (!r || !r.ok || !g) return r;
    const c = this.casino, me = c.previewP1(), D = DEMOS[r.pick.id], builds = [Object.assign({}, c.p1Build, { crew: [] }), {}];
    this._clearFighterBuilds(g);
    this._clearMatchEffects(g);
    g.casinoMode = true;
    g.p1Char = me.charId; g.cpuChar = 'breaker';
    g.newMatch('fight', 'watch');
    g.fx?.reset();
    g.showHud = false;
    this._applyFighterBuild(g, g.fighters[0], me);
    this._startSystems(g, builds, c.nextStage);
    if (this.stages) this.stages.showed = true;      // 「打飛了！」那種大字留給正式比賽
    const place = () => {
      const [a, b] = g.fighters, w = g.world, x = 180 * 16;
      g.abilities.reset(); g.prism?.reset(); g.debris.reset();
      a.reset(x, 1); b.reset(x + D.near, -1);
      this._clearRing(w, x - 420, x + 560);
      for (const f of [a, b]) { f.y = w.groundY; f.limbs = null; }
      if (D.wall) for (let k = 0; k < 2; k++) for (let y = 1; y <= 7; y++) w.place(Math.floor((x + D.wall) / w.cell) + k, w.groundRow - y, 2, 0, 0);
      a.chakra = 100;
      g.input.clear();
    };
    place();
    this.dojo = new Dojo({ g, pick: r.pick, place, onUi: phase => {
      const human = phase === 'try';
      g.input.capture = human; g.input.clear();
      g.pad?.show(human);
      if (human && g.canvas) g.canvas.focus();
      this.ui.momentPhase(phase);
    } });
    this.dojoBuilds = builds;
    g.cam.snap();
    g.setBattleTimeScale(1);
    g.paused = true;                                  // 定格：畫面停住，字砸下來
    g.sfx?.unlock?.();
    this.ui.showMoment(r.pick, c.p1Build, !!g.pad?.on);
    this._startLoop();
    return r;
  }
  // 道場要一塊空地：範圍內的房子整棟拿掉，遠處的留著當背景
  _clearRing(w, x0, x1) {
    const c0 = Math.floor(x0 / w.cell), c1 = Math.floor(x1 / w.cell);
    let a = c0, b = c1;
    w.buildings.forEach(q => { if (q.c1 >= c0 && q.c0 <= c1) { a = Math.min(a, q.c0); b = Math.max(b, q.c1); } });
    for (let r = 0; r < w.groundRow; r++) for (let c = a; c <= b; c++) { const i = w.idx(c, r); w.mat[i] = w.hp[i] = w.maxHp[i] = w.bid[i] = w.oneWay[i] = w.origMat[i] = w.origBid[i] = 0; }
    for (const q of w.buildings) if (q.c1 >= a && q.c0 <= b) q.storeys = [];
    w.pending?.clear?.();
  }
  _momentAct(act) {
    if (!this.dojo) return;
    if (act === 'demo') { this.dojo.demo(); return; }
    if (act === 'try') { this.dojo.tryIt(); return; }
    this._endDojo();
    this._renderUI();
  }
  _endDojo() {
    const g = this._game();
    if (!this.dojo || !g) return;
    this._stopLoop();
    this.dojo.stop();
    this.dojo = null;
    this._clearFighterBuilds(g);
    this._hidePad(g);
    g.input.capture = false; g.input.clear();
    g.paused = true;
    this.ui?.hideMoment();
  }
  _tickDojo(g, realDt) {
    const D = this.dojo, was = D.phase;
    if (was !== 'freeze') this._stepSystems(g, realDt * (g.battleTimeScale || 1), this.dojoBuilds);
    D.step(realDt);
    if (was === 'freeze' && D.phase !== 'freeze') {
      const a = g.fighters[0];
      g.paused = false;
      g.fx?.ring(a.x, a.y - 44, 10, 190, 0.4, a.ch.color, 7); g.fx?.ring(a.x, a.y - 44, 6, 120, 0.3, '#ffffff', 4);
      g.cam?.shakeTier(2, 0, -1); g.sfx?.hit?.(3);
    }
    this.ui.momentDamage(D.dmg);
  }

  _startFight() {
    const g = this._game();
    if (!g || !this.casino) return;

    const live = this.casino.startLiveMatch();
    if (!live.ok) {
      this.ui?.showError(`開戰失敗：${live.reason}`);
      return;
    }

    this._clearMatchEffects(g);
    this.settledThisMatch = false;
    this.koWaitT = 0;
    this.watchSpeed = 1.0;
    this.realClock = 0;
    this.hudAccum = 0;

    g.casinoMode = true;
    g.casinoHumanP1 = false;
    g.p1Char = live.p1.charId;
    g.cpuChar = live.p2.charId;
    g.aiDifficulty = live.roundIndex >= 4 ? 'hard' : live.roundIndex >= 2 ? 'normal' : 'easy';

    g.sfx?.unlock();
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }

    g.input.capture = false;
    g.input.clear();
    if (g.input2) { g.input2.capture = false; g.input2.clear(); }
    g.pad?.show(false);
    g.newMatch('fight', 'watch');

    this._applyFighterBuild(g, g.fighters[0], live.p1);
    this._applyFighterBuild(g, g.fighters[1], live.p2);
    const stage = this.casino.stage, mv = this.casino.newMove;
    this._startSystems(g, [this.casino.p1Build, this.casino.p2Build], stage);
    this.opener = mv ? new Opener(g, mv, this.ui.pickTitle(mv, this.casino.p1Build.archetype)) : null;
    const W = this.casino.activeWager, dare = W.contracts && W.contracts[0];
    if (stage) g.fx?.showBanner(`第 ${live.roundIndex} 戰`, dare ? `「${this.ui.dareLine(dare, W.side, this.casino)}」` : stage.desc, '#ffb52e', 2);

    g.paused = false;
    g.setBattleTimeScale(this.watchSpeed);
    if (g.canvas) g.canvas.focus();

    this._renderUI();
    this._startLoop();
  }

  _cycleWatchSpeed() {
    const g = this._game();
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH) return;
    if (this.casino.takeover.mode === 'HUMAN') return;
    const idx = WATCH_SPEEDS.indexOf(this.watchSpeed);
    this.watchSpeed = WATCH_SPEEDS[(idx + 1) % WATCH_SPEEDS.length];
    g.setBattleTimeScale(this.watchSpeed);
    this._renderUI();
  }

  _placeLiveTopUp(amount = 100) {
    const g = this._game();
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH) return;
    const [p1, p2] = g.fighters;
    const r1 = p1 ? Math.max(0, p1.hp / Math.max(1, (p1.resolvedConfig && p1.resolvedConfig.combat && p1.resolvedConfig.combat.hp) || 1450)) : 1;
    const r2 = p2 ? Math.max(0, p2.hp / Math.max(1, (p2.resolvedConfig && p2.resolvedConfig.combat && p2.resolvedConfig.combat.hp) || 1450)) : 1;
    const amt = Math.min(amount, this.casino.chips);
    const res = this.casino.placeLiveTopUp({
      amount: Math.floor(amt / 50) * 50 || amt,
      currentMatchTime: g.matchElapsed || 0,
      p1HpRatio: r1,
      p2HpRatio: r2,
    });
    if (res.ok) {
      g.fx?.showBanner('💰 滾球追單鎖定!', `+${res.liveTopUp.amount} @ ${res.liveTopUp.odds.toFixed(2)}x`, '#ffd400', 0.9);
      this._renderUI();
    }
  }

  _triggerTakeover() {
    const g = this._game();
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH || g.mode !== 'fight') return;
    const p1 = g.fighters[0];
    const p1Max = (p1 && p1.resolvedConfig && p1.resolvedConfig.combat && p1.resolvedConfig.combat.hp) || 1450;
    const res = this.casino.markManualTakeover({
      matchElapsed: g.matchElapsed || 0,
      matchDuration: (g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120,
      p1Hp: p1 ? p1.hp : p1Max,
      p1MaxHp: p1Max,
      nowSec: this.realClock,
    });
    if (!res.ok || res.alreadyHuman) return;

    this.casino.takeover.flushInputs(g, 0);
    g.setBattleTimeScale(1.0);
    g.paused = true; // 0.35s 漫畫定格演出（走 realDt，不干擾 Hitstop）
    const sub = res.isClutch
      ? `絕境逆轉 1.0x 不扣賠率！獲勝再拿 +${res.winBonus} 籌碼`
      : `賠率鎖定 ${res.effectiveOdds.toFixed(2)}x（${g.pad?.on ? '搖桿＋攻／術／防' : 'WASD + J/K/L/Shift/E'} 親征！）`;
    this.ui?.showTakeoverSplash(res.bannerText || 'PLAYER TAKEOVER!', sub, res.isClutch, Math.round((res.freezeSec || 0.35) * 1000) + 50);
    this._renderUI();
  }

  _releaseToAI() {
    const g = this._game();
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH) return;
    const res = this.casino.releaseTakeoverToAI({ nowSec: this.realClock });
    if (!res.ok || res.alreadyAI) return;
    this.casino.takeover.flushInputs(g, 0);
    g.casinoHumanP1 = false;
    this._hidePad(g);
    g.input.capture = false;
    g.paused = false;
    g.setBattleTimeScale(this.watchSpeed);
    g.fx?.showBanner('🤖 交回 AI 託管', '繼續觀戰並使用黑哨干預', '#2ee6ff', 0.85);
    this._renderUI();
  }

  _triggerIntervention(type) {
    const g = this._game();
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH || g.mode !== 'fight') return;
    if (this.casino.takeover.mode === 'HUMAN') return;

    const res = this.casino.triggerIntervention(type, g.matchElapsed || 0);
    if (!res.ok) return;

    const cmd = res.command || {};
    if (cmd.action === 'FORCE_OVERDRIVE_FLOW') {
      if (g.tune && g.tune.combat && g.tune.combat.chakra) {
        g.tune.combat.chakra.debugElapsedOverride = 105;
      }
      this.flowOverrideRem = Math.max(this.flowOverrideRem, cmd.durationSec || 15);
      g.fx?.showBanner('⚡ 黑市黑哨：OVERDRIVE FLOW!', `查克拉無限解放 ${cmd.durationSec || 15} 秒`, '#ff4d2e', 1.2);
      g.sfx?.hit(3);
    } else if (cmd.action === 'SPAWN_BUILDINGS') {
      this._spawnAirdropBuildings(g, cmd.count || 2);
      g.fx?.showBanner('🏢 黑市空投違建!', '兩棟高樓強降戰場！', '#f59e0b', 1.1);
      g.cam?.shakeTier(2, 0, 1);
      g.sfx?.hit(2);
    } else if (cmd.action === 'MULTIPLY_DISMEMBER_RATE') {
      g._casinoDismemberBoostT = Math.max(g._casinoDismemberBoostT || 0, cmd.durationSec || 20);
      g.fx?.showBanner('🩸 黑市催收：血債雙倍斷肢!', `${cmd.durationSec || 20} 秒內重擊斷肢機率暴增`, '#ef4444', 1.2);
      g.sfx?.hit(2);
    } else if (cmd.action === 'SPAWN_GAS_TRAIL') {
      this._spawnGasClouds(g, cmd.durationSec || 14);
      g.fx?.showBanner('🛢️ 黑市易燃瓦斯鋪設!', '劇烈衝擊將引發連鎖大爆炸！', '#fbbf24', 1.15);
      g.sfx?.hit(2);
    }
    this._renderUI();
  }

  _spawnAirdropBuildings(g, count = 2) {
    const w = g.world;
    if (!w || !w.place) return;
    const [a, b] = g.fighters || [];
    const midX = a && b ? (a.x + b.x) * 0.5 : (w.W * 0.5);
    const midCol = Math.floor(midX / w.cell);
    const offsets = [-16, 12];
    const storeyH = 7;
    const storeys = 4;
    const bw = 10;

    for (let k = 0; k < Math.min(count, offsets.length); k++) {
      let c0 = Math.max(8, Math.min(w.cols - bw - 8, midCol + offsets[k]));
      // 避開角色正上方，避免夾死
      for (const f of (g.fighters || [])) {
        const fc = Math.floor(f.x / w.cell);
        if (fc >= c0 - 2 && fc <= c0 + bw + 2) {
          c0 = fc < midCol ? Math.max(8, fc - bw - 4) : Math.min(w.cols - bw - 8, fc + 5);
        }
      }
      const c1 = c0 + bw - 1;
      const top = w.groundRow - storeys * storeyH;
      const newId = (w.buildings.length ? Math.max(...w.buildings.map(x => x.id)) : 0) + 1;
      const bObj = { id: newId, c0, c1, top, bot: w.groundRow - 1, storeys: [], collapsedFrom: 1e9, dirty: false };
      for (let s = 0; s < storeys; s++) {
        const floorR = w.groundRow - s * storeyH - 1;
        const ceilR = w.groundRow - (s + 1) * storeyH;
        bObj.storeys.push({ ceilR, floorR, origSupport: 2 });
        for (let r = ceilR; r <= floorR; r++) {
          for (let c = c0; c <= c1; c++) {
            const edge = c === c0 || c === c1;
            if (r === ceilR) {
              w.place(c, r, 1, newId, 1); // MAT.CONCRETE oneWay roof
            } else if (edge) {
              const door = s === 0 && r >= floorR - 5;
              w.place(c, r, 2, newId, door ? 2 : 0); // MAT.BRICK
            }
          }
        }
      }
      w.buildings.push(bObj);
      const px = (c0 + bw * 0.5) * w.cell;
      const py = (w.groundRow - 4) * w.cell;
      for (let i = 0; i < 14; i++) {
        g.particles?.spawn(0, px + (Math.random() - 0.5) * bw * w.cell, py, (Math.random() - 0.5) * 260, -140 - Math.random() * 220, 0.45, 7, '#d6d0e0');
      }
    }
  }

  _spawnGasClouds(g, durationSec = 14) {
    const [a, b] = g.fighters || [];
    const midX = a && b ? (a.x + b.x) * 0.5 : (g.world ? g.world.W * 0.5 : 2800);
    const groundY = g.world ? g.world.groundY - 24 : 1100;
    for (let i = -2; i <= 2; i++) {
      this.gasClouds.push({
        x: midX + i * 115,
        y: groundY,
        life: durationSec,
        puffT: 0,
      });
    }
  }

  _stepEnvironmentalEffects(g, dt) {
    if (this.flowOverrideRem > 0) {
      this.flowOverrideRem = Math.max(0, this.flowOverrideRem - dt);
      if (this.flowOverrideRem <= 0 && g.tune && g.tune.combat && g.tune.combat.chakra) {
        g.tune.combat.chakra.debugElapsedOverride = -1;
      }
    }
    if (g._casinoDismemberBoostT > 0) {
      g._casinoDismemberBoostT = Math.max(0, g._casinoDismemberBoostT - dt);
    }

    if (this.gasClouds.length > 0 && g.mode === 'fight') {
      const toDetonate = [];
      for (let i = this.gasClouds.length - 1; i >= 0; i--) {
        const c = this.gasClouds[i];
        c.life -= dt;
        c.puffT -= dt;
        if (c.life <= 0) { this.gasClouds.splice(i, 1); continue; }
        if (c.puffT <= 0) {
          c.puffT = 0.14;
          g.particles?.spawn(0, c.x + (Math.random() - 0.5) * 34, c.y, (Math.random() - 0.5) * 40, -55 - Math.random() * 45, 0.42, 11, '#f59e0b');
        }
        // 高速移動、擊飛或攻擊火花經過瓦斯區即引爆！
        for (const f of (g.fighters || [])) {
          const dist = Math.hypot(f.x - c.x, (f.y - 44) - c.y);
          const spd = Math.hypot(f.vx || 0, f.vy || 0);
          if (dist < 78 && (spd > 520 || f.launched || f.state === 'atk' || f.state === 'hit')) {
            toDetonate.push(c);
            this.gasClouds.splice(i, 1);
            break;
          }
        }
      }
      for (const boom of toDetonate) {
        g.world?.damageCircle(boom.x, boom.y, 130, 165, 0, -1, 1.4);
        g.cam?.shakeTier(2, 0, -1);
        g.sfx?.hit(3);
        g.fx?.burst('peak', boom.x, boom.y, 0, -1, '#ff8800', 145, 0.28);
        for (let k = 0; k < 18; k++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 280 + Math.random() * 680;
          g.particles?.spawn(1, boom.x, boom.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.28, 4, k % 2 ? '#ffd400' : '#ff4d2e');
        }
        for (const f of (g.fighters || [])) {
          const dx = f.x - boom.x;
          const dy = (f.y - 44) - boom.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 175 && !f.ko) {
            const nx = dist > 1 ? dx / dist : (f.idx === 0 ? -1 : 1);
            g.applyHit(null, f, {
              dmg: 75,
              kb: 1180,
              dirX: nx,
              dirY: -0.58,
              grade: 2,
              px: boom.x,
              py: boom.y,
              isHeavy: true,
              comboTag: 'GAS DETONATION!',
            });
          }
        }
      }
    }
  }

  _clearMatchEffects(g) {
    this.flowOverrideRem = 0;
    this.gasClouds.length = 0;
    if (g) {
      g._casinoDismemberBoostT = 0;
      if (g.tune && g.tune.combat && g.tune.combat.chakra) {
        g.tune.combat.chakra.debugElapsedOverride = -1;
      }
    }
  }

  _acceptLoan(penId) {
    if (!this.casino) return;
    const res = this.casino.acceptBloodDebtLoan(penId);
    if (res.ok) this._renderUI();
  }

  _proceedAfterSettlement() {
    if (!this.casino) return;
    const res = this.casino.proceedAfterSettlement();
    if (res.ok) this._renderUI();
  }

  _pickDraftCard(cardId) {
    if (!this.casino) return;
    const res = this.casino.selectDraftCard(cardId);
    if (res.ok) this._renderUI();
  }

  _startLoop() {
    this._stopLoop();
    this.lastTs = performance.now();
    const step = ts => {
      if (!this.active) return;
      const realDt = Math.min(0.1, Math.max(0, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.realClock += realDt;
      this._tick(realDt);
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  _stopLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  _tick(realDt) {
    const g = this._game();
    if (g && this.dojo) { this._tickDojo(g, realDt); return; }
    if (!g || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH) return;

    // 1. 0.35s 漫畫接管定格處理（獨立 realDt，不碰主物理 Hitstop）
    if (this.casino.takeover.freezeRemaining > 0) {
      const fr = this.casino.takeover.stepFreeze(realDt);
      if (fr.justEnded) {
        g.casinoHumanP1 = true;
        g.input.capture = true;
        g.pad?.show(true); // 觸控裝置才會真的顯示
        g.paused = false;
        this.ui?.hideTakeoverSplash();
        if (g.canvas) g.canvas.focus();
        this._renderUI();
      }
      return;
    }

    // 2. 推進黑哨環境特效（依對戰模擬時間）
    if (!g.paused) {
      this._stepEnvironmentalEffects(g, realDt * (g.battleTimeScale || 1));
      const dt = realDt * (g.battleTimeScale || 1);
      this._stepSystems(g, dt);
      this.opener?.step(dt);
    }

    // 3. 偵測 KO / TIME UP（等待 1.55 秒讓 Dramatic Finish 完整演完再結算派彩）
    if (g.mode === 'ko' && !this.settledThisMatch) {
      this.koWaitT += realDt;
      if (this.koWaitT >= 1.55) {
        this.settledThisMatch = true;
        this._finishMatchAndSettle(g);
        return;
      }
    }

    // 4. 定期刷新極簡底部 HUD（10Hz，不吃效能）
    this.hudAccum += realDt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this._renderUI();
    }
  }

  _finishMatchAndSettle(g) {
    this._stopLoop();
    this._clearMatchEffects(g);
    g.paused = true;
    g.casinoHumanP1 = false;
    this._hidePad(g);
    g.input.capture = false;
    g.setBattleTimeScale(1.0);

    let winner = 'draw';
    if (!g.timeUpDraw) {
      if (g.winner === g.fighters[0]) winner = 'p1';
      else if (g.winner === g.fighters[1]) winner = 'p2';
    }
    const reason = (g.matchTimer !== undefined && g.matchTimer <= 0) ? 'time_up' : 'ko';
    const ms = g.matchStats || { severs: 0, parryRegens: 0 };
    const dur = (g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120;

    this.casino.settleMatch({
      winner,
      reason,
      dismemberCount: ms.severs || 0,
      buildingsDestroyed: g.world ? (g.world.collapses || 0) : 0,
      parryRegens: ms.parryRegens || 0,
      matchElapsed: g.matchElapsed || 0,
      matchDuration: dur,
      facts: this._facts(g),
    });
    this._renderUI();
  }

  // 狠話要看的事實：血量、最低血量、斷過幾次手腳
  _facts(g) {
    return Object.fromEntries(['p1', 'p2'].map((k, i) => {
      const f = g.fighters[i], max = f.resolvedConfig?.combat?.hp || 1450;
      return [k, Object.assign({ hp: Math.max(0, f.hp / max) }, this.recovery?.report(f))];
    }));
  }

  _renderUI() {
    if (!this.ui || !this.casino || this.dojo) return;
    const g = this._game();
    const matchElapsed = g ? (g.matchElapsed || 0) : 0;
    const snap = this.casino.getSnapshot(matchElapsed);
    // 讓 takeoverState 的 toggleCooldownRemaining 改用 realClock 計算
    snap.takeoverState = this.casino.takeover.getSnapshot(this.realClock);

    let liveCtx = {
      matchElapsed,
      watchSpeed: this.watchSpeed,
      records: loadCasinoRecords(),
    };

    if (snap.state === CASINO_STATES.LIVE_MATCH && g && g.fighters && g.fighters[0] && g.fighters[1]) {
      const p1 = g.fighters[0];
      const p2 = g.fighters[1];
      const max1 = (p1.resolvedConfig && p1.resolvedConfig.combat && p1.resolvedConfig.combat.hp) || 1450;
      const max2 = (p2.resolvedConfig && p2.resolvedConfig.combat && p2.resolvedConfig.combat.hp) || 1450;
      const r1 = Math.max(0, p1.hp / Math.max(1, max1));
      const r2 = Math.max(0, p2.hp / Math.max(1, max2));
      const dur = (g.tune && g.tune.combat && g.tune.combat.matchDurationSec) || 120;
      liveCtx.dares = this.casino.dareStatus({ facts: this._facts(g), matchElapsed, buildingsDestroyed: g.world ? (g.world.collapses || 0) : 0 });
      liveCtx.takeoverPreview = this.casino.previewTakeoverTier({
        matchElapsed,
        matchDuration: dur,
        p1HpRatio: r1,
      });
      liveCtx.liveOdds = this.casino.computeOdds(this.casino.p1Build, this.casino.p2Build, {
        p1HpRatio: r1,
        p2HpRatio: r2,
      });
    }

    this.ui.render(snap, liveCtx);
    if (snap.state === CASINO_STATES.LIVE_MATCH && g && g.cam && g.fighters) this.ui.dimLive(this._fightersNearBar(g));
  }

  _attachLiveKeys() {
    if (this._liveKeyHandler || typeof window === 'undefined') return;
    this._liveKeyHandler = e => {
      if (!this.active || !this.casino || this.casino.state !== CASINO_STATES.LIVE_MATCH) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.code;
      const isHuman = this.casino.takeover.mode === 'HUMAN';

      if (k === 'F5') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isHuman) this._releaseToAI();
        else this._triggerTakeover();
        return;
      }

      if (!isHuman) {
        if (k === 'Space') {
          e.preventDefault();
          e.stopImmediatePropagation();
          this._triggerTakeover();
          return;
        }
        if (k === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
          this._cycleWatchSpeed();
          return;
        }
        const ivMap = {
          Digit1: 'OVERDRIVE_FLOW',
          Digit2: 'AIRDROP_BUILDINGS',
          Digit3: 'BLOOD_DEBT',
          Digit4: 'FLAMMABLE_GAS',
        };
        if (ivMap[k]) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this._triggerIntervention(ivMap[k]);
        }
      }
    };
    window.addEventListener('keydown', this._liveKeyHandler, true);
  }

  _detachLiveKeys() {
    if (!this._liveKeyHandler || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._liveKeyHandler, true);
    this._liveKeyHandler = null;
  }
}

export const casinoBridge = new CasinoBridge();

export const OverdriveCasinoBridge = {
  version: '2.0.0',
  launch: cfg => casinoBridge.launch(cfg),
  exitToLobby: () => casinoBridge.exitToLobby(),
  isActive: () => casinoBridge.active,
  getInstance: () => casinoBridge,
};

if (typeof globalThis !== 'undefined') {
  globalThis.OverdriveCasinoBridge = OverdriveCasinoBridge;
}
if (typeof window !== 'undefined') {
  window.OverdriveCasinoBridge = OverdriveCasinoBridge;
}

export default OverdriveCasinoBridge;
