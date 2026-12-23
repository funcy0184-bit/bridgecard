'use strict';
// =====================================================================
// 遊戲主迴圈（固定步長、雙時鐘 Hit Stop、拼拳碰撞、3 角色切換、快速重開）
// =====================================================================
const ARCHETYPE_TO_CHAR = {
  OVERCHARGE: 'breaker', BREAKER: 'breaker', breaker: 'breaker',
  SUMMONER: 'hyakki', PUPPETEER: 'hyakki', hyakki: 'hyakki',
  EARTH: 'earthking', TERRAFORMER: 'earthking', earthking: 'earthking',
  PRISM: 'prism', prism: 'prism',
  ANCHOR: 'anchor', anchor: 'anchor',
  NITRO: 'nitro', nitro: 'nitro',
  WORMHOLE: 'wormhole', wormhole: 'wormhole',
  POLARITY: 'polarity', polarity: 'polarity',
  COLOSSUS: 'colossus', colossus: 'colossus',
  STASIS: 'stasis', stasis: 'stasis',
};
const CHAR_TO_ARCHETYPE = {
  breaker: 'OVERCHARGE', hyakki: 'SUMMONER', earthking: 'EARTH',
  prism: 'PRISM', anchor: 'ANCHOR', nitro: 'NITRO',
  wormhole: 'WORMHOLE', polarity: 'POLARITY', colossus: 'COLOSSUS', stasis: 'STASIS',
};

class Game {
  constructor(tune) {
    this.tune = tune;
    this.defaultLv5Config = initDefaultLv5Config(tune);
    this.canvas = document.querySelector('#game');
    this.W = 1280; this.H = 720;
    this.input = new Input(tune);
    this.input2 = typeof P2_KEYS !== 'undefined' ? new Input(tune, P2_KEYS) : new Input(tune);
    this.sfx = new Sfx();
    this.world = new World(this);
    this.particles = new Particles(tune.fx.maxParticles);
    this.debris = new DebrisPool(tune.fx.maxDebris);
    this.fx = new FX(this);
    this.impactVfx = typeof ImpactVfx === 'function' ? new ImpactVfx(this) : null;
    this.brawlVfx = typeof BrawlClarityVfx === 'function' ? new BrawlClarityVfx(this) : null;
    this.abilities = new AbilitySystem(this);
    // 獨立流派系統（鏡界／鎖魂／推進／裂隙／極性／泰坦／凝滯）
    this.prism = typeof PrismSystem !== 'undefined' ? new PrismSystem(this) : null;
    this.anchor = typeof AnchorSystem !== 'undefined' ? new AnchorSystem(this) : null;
    this.nitro = typeof NitroSystem !== 'undefined' ? new NitroSystem(this) : null;
    this.wormhole = typeof WormholeSystem !== 'undefined' ? new WormholeSystem(this) : null;
    this.polarity = typeof PolaritySystem !== 'undefined' ? new PolaritySystem(this) : null;
    this.colossus = typeof ColossusSystem !== 'undefined' ? new ColossusSystem(this) : null;
    this.stasis = typeof StasisSystem !== 'undefined' ? new StasisSystem(this) : null;
    // 角色池固定 4 位：1v1 只用前 2 位；2v2 排法 [隊1-A, 隊2-A, 隊1-B, 隊2-B]（idx % 2 = 隊伍）
    this.fighterPool = [0, 1, 2, 3].map(i => new Fighter(this, i, i % 2 ? 'hyakki' : 'breaker'));
    this.fighters = this.fighterPool.slice(0, 2);
    this.human = new HumanCtrl(this.input);
    this.human2 = new HumanCtrl(this.input2);
    this.ai = this.fighterPool.map(f => new AIController(this, f));
    this.extAI = null;
    this.cam = new Camera(this);
    // 外掛：動態戰鬥音場＋終局演出導演（檔案沒載入就整套略過，不影響遊戲）
    this.od = typeof OverdriveDirector !== 'undefined' ? new OverdriveDirector() : null;
    this.odHeat = [0, 0, 0, 0];
    // 外掛：飛天斷肢＋濺射＋再生演出（純裝飾、零判定；檔案沒載入就整套略過）
    this.limbFX = typeof OverdriveLimbFX === 'function'
      ? new OverdriveLimbFX({ groundY: this.world.groundY, solidAt: (x, y) => this.world.solidAt(x, y), autoCreateAudio: false, volume: 0.28 })
      : null;
    this.limbState = [null, null, null, null];
    this.renderer = new Renderer(this);
    this.stage = typeof CombatStage === 'function' ? new CombatStage(this) : null;
    this.pad = new TouchPad(this);
    if (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || /[?&]touch=1/.test(location.search))) {
      this.pad.enable();
    }

    this.p1Char = 'breaker';
    this.cpuChar = 'hyakki';
    this.aiDifficulty = 'normal'; // 'easy' | 'normal' | 'hard'
    this.playMode = 'vs_ai';      // 'vs_ai' | 'vs_2p' | 'practice' | 'watch'
    this.mode = 'title';          // 'title' | 'fight' | 'ko'
    this.lobbyOpen = true;
    this.currentConfig = { mode: 'vs_ai', aiDifficulty: 'normal', p1Archetype: 'OVERCHARGE', p2Archetype: 'SUMMONER' };
    this.matchBestCombo = [0, 0, 0, 0];
    this.teamMode = false;           // 2v2 組隊大亂鬥
    this.team1Chars = ['breaker', 'nitro'];
    this.team2Chars = ['hyakki', 'wormhole'];
    this.team2v2Control = '1p_ai';   // '1p_ai' | '2p_coop' | 'ai_watch'
    this.selectScreen = null;
    this.showHud = false;
    this.inputLock = false;
    this.paused = false;
    this.battleTimeScale = 0.85;
    this._savedTimeScale = 0.85;
    this.time = 0; this.step = 0; this.acc = 0;
    this.hitstopT = 0; this.hitstopTarget = -1;
    this.postSlow = null; this.slowT = 0; this.slowScale = 1;
    this.koT = 0; this.winner = null;

    if (typeof window !== 'undefined') {
      window.BTL2 = this;
      window.startMatch = cfg => this.startMatch(cfg);
      this.renderer.resize();
      window.addEventListener('resize', () => this.renderer.resize());
      this.bindUI();
      if (typeof OverdriveSelectScreen !== 'undefined') {
        this.selectScreen = OverdriveSelectScreen;
        const titleEl = document.querySelector('#title');
        if (titleEl) titleEl.hidden = true;
        OverdriveSelectScreen.init({
          onStartMatch: cfg => this.startMatch(cfg, true),
          initialConfig: this.currentConfig,
        });
      }
      this.newMatch('title');
      this.last = performance.now();
      requestAnimationFrame(ts => this.frame(ts));
    }
  }

  _normalizeMode(m) {
    if (m === 'training' || m === 'practice') return 'practice';
    if (m === 'vs_2p') return 'vs_2p';
    if (m === 'watch') return 'watch';
    if (m === 'team_2v2') return 'team_2v2';
    return 'vs_ai';
  }

  // 2v2 小工具
  sameTeam(a, b) { return sameTeam(a, b); }
  enemiesOf(f) { return this.fighters.filter(o => o !== f && o.team !== f.team); }
  teamAlive(team) { return this.fighters.filter(f => f.team === team && !f.ko); }
  // 2v2 由誰操控：回傳每位角色的控制來源 'human' | 'human2' | 'ai'
  teamControlOf(f) {
    const c = this.team2v2Control;
    if (c === 'ai_watch') return 'ai';
    if (f.idx === 0) return 'human';
    if (f.idx === 2 && c === '2p_coop') return 'human2';
    return 'ai';
  }

  newMatch(mode = 'fight', playMode = this.playMode) {
    this.mode = mode;
    this.playMode = this._normalizeMode(playMode);
    this.lobbyOpen = mode === 'title';
    this.world.generate(2026);
    this.particles.reset();
    this.debris.reset();
    this.fx.reset();
    this.impactVfx?.reset();
    this.brawlVfx?.reset();
    this.stage?.reset();
    if (this.stage) this.renderer._motionPlayers = new WeakMap();
    this.abilities.reset();
    if (this.prism) this.prism.reset();
    if (this.anchor) this.anchor.reset();
    if (this.nitro) this.nitro.reset();
    if (this.wormhole) this.wormhole.reset();
    if (this.polarity) this.polarity.reset();
    if (this.colossus) this.colossus.reset();
    if (this.stasis) this.stasis.reset();
    // 2v2 只在真的開打時啟用；大廳背景（title）一律回到 1v1
    this.teamMode = this.playMode === 'team_2v2' && mode !== 'title';
    this.fighters = this.fighterPool.slice(0, this.teamMode ? 4 : 2);
    const [a, b] = this.fighters;
    if (this.teamMode) {
      const [t1a, t2a, t1b, t2b] = this.fighters;
      t1a.setChar(this.team1Chars[0]); t1b.setChar(this.team1Chars[1]);
      t2a.setChar(this.team2Chars[0]); t2b.setChar(this.team2Chars[1]);
      t1a.reset(172 * 16, 1); t1b.reset(164 * 16, 1);
      t2a.reset(190 * 16, -1); t2b.reset(198 * 16, -1);
    } else {
      a.setChar(this.p1Char);
      b.setChar(this.cpuChar);
      a.reset(172 * 16, 1);
      b.reset(190 * 16, -1);
    }
    for (const ai of this.ai) { ai.reset(); ai.difficulty = this.aiDifficulty; }
    this.extAI = (!this.teamMode && typeof window !== 'undefined' && window.OverdriveBattleAI && typeof window.OverdriveBattleAI.create === 'function')
      ? window.OverdriveBattleAI.create(this, b, this.aiDifficulty)
      : null;
    this.input.clear();
    if (this.input2) this.input2.clear();
    this.hitstopT = 0; this.postSlow = null; this.slowT = 0; this.acc = 0;
    this.koT = 0; this.winner = null;
    this.timeUpDraw = false;
    this.matchElapsed = 0;
    this.matchTimer = (this.tune.combat && this.tune.combat.matchDurationSec) || 120;
    this.overdriveFlowAnnounced = false;
    this.matchBestCombo = [0, 0, 0, 0];
    this.matchStats = { severs: 0, parryRegens: 0 };
    this.finalOverdriveActive = false;
    this.finalOverdriveT = 0;
    this.dramaticLoser = null;
    this.dramaticStar = null;
    this.cam.dramaticTarget = null;
    for (const f of this.fighterPool) f.blastedToSky = false;
    this.odHeat = [0, 0, 0, 0];
    if (this.od) this.od.reset();
    this.limbFX?.reset();
    if (this.limbFX && this.tune.combat && this.tune.combat.dismemberStyle) {
      this.limbFX.setStyle(this.tune.combat.dismemberStyle);
    }
    this.limbState = [null, null, null, null];
    for (const f of this.fighterPool) { f.limbs = null; f.regenProgress = 0; }
    this.cam.snap();
    this.showHud = mode !== 'title';
    this.inputLock = false;
    if (mode === 'fight') {
      const label = this.playMode === 'practice' ? '訓練場' : this.playMode === 'vs_2p' ? '2P 對戰！' : this.playMode === 'watch' ? 'AI 對戰觀戰' : this.teamMode ? '2v2 組隊大亂鬥！' : '開戰！';
      const sub = this.teamMode
        ? `${this.fighters[0].ch.name}＋${this.fighters[2].ch.name}  VS  ${this.fighters[1].ch.name}＋${this.fighters[3].ch.name}`
        : `${a.ch.name}  VS  ${b.ch.name}`;
      this.fx.showBanner(label, sub, a.ch.color, 1.0);
      this.sfx.hit(2);
    }
  }

  // 統一開局入口（相容 selectScreen.js 與既有 #title 大廳）
  startMatch(config = {}, fromLobby = false) {
    if (config && config.mode === 'casino' && typeof window !== 'undefined' && window.OverdriveCasinoBridge) {
      this.currentConfig = Object.assign({}, this.currentConfig, {
        mode: 'casino',
        p1Archetype: config.p1Archetype || this.currentConfig.p1Archetype || 'OVERCHARGE',
      });
      window.OverdriveCasinoBridge.launch(config);
      return;
    }
    const mode = this._normalizeMode(config.mode || this.currentConfig.mode || this.playMode);
    const aiDifficulty = config.aiDifficulty || this.currentConfig.aiDifficulty || this.aiDifficulty || 'normal';
    const p1Id = ARCHETYPE_TO_CHAR[config.p1Archetype] || this.p1Char;
    const p2Id = ARCHETYPE_TO_CHAR[config.p2Archetype] || this.cpuChar;
    this.p1Char = p1Id;
    this.cpuChar = p2Id;
    this.aiDifficulty = aiDifficulty;
    // 2v2 陣容：沒給就整組沿用上一場（1v1 開局不會改到記住的 2v2 陣容）
    const toIds = (arr, prev) => (Array.isArray(arr) ? [0, 1].map(i => ARCHETYPE_TO_CHAR[arr[i]] || prev[i]) : prev.slice());
    this.team1Chars = toIds(config.team1, this.team1Chars);
    this.team2Chars = toIds(config.team2, this.team2Chars);
    const ctl = config.team2v2Control || this.currentConfig.team2v2Control || this.team2v2Control;
    this.team2v2Control = ['1p_ai', '2p_coop', 'ai_watch'].includes(ctl) ? ctl : '1p_ai';
    this.currentConfig = {
      mode: mode === 'practice' ? 'training' : mode,
      aiDifficulty,
      p1Archetype: CHAR_TO_ARCHETYPE[p1Id] || 'OVERCHARGE',
      p2Archetype: CHAR_TO_ARCHETYPE[p2Id] || 'SUMMONER',
      team1: this.team1Chars.map(id => CHAR_TO_ARCHETYPE[id]),
      team2: this.team2Chars.map(id => CHAR_TO_ARCHETYPE[id]),
      team2v2Control: this.team2v2Control,
    };
    this.sfx.unlock();
    this.sfx.ui();
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    const title = document.querySelector('#title');
    const res = document.querySelector('#result');
    const bar = document.querySelector('#hudHint');
    if (title) title.hidden = true;
    if (res) res.hidden = true;
    if (bar) bar.hidden = false;
    if (!fromLobby && this.selectScreen && this.selectScreen.hide) this.selectScreen.hide();

    // 2P 同機切換不衝突鍵位；單人模式保留方向鍵給 1P
    const twoHumans = mode === 'vs_2p' || (mode === 'team_2v2' && this.team2v2Control === '2p_coop');
    const noHuman = mode === 'watch' || (mode === 'team_2v2' && this.team2v2Control === 'ai_watch');
    if (twoHumans && typeof P1_VS2P_KEYS !== 'undefined') {
      this.input.setBindings(P1_VS2P_KEYS);
      this.input.capture = true;
      this.input2.capture = true;
    } else {
      if (typeof DEFAULT_KEYS !== 'undefined') this.input.setBindings(DEFAULT_KEYS);
      this.input.capture = !noHuman;
      this.input2.capture = false;
      this.input2.clear();
    }
    this.pad.show(!noHuman && !twoHumans);
    this.newMatch('fight', mode);
    if (this.canvas) this.canvas.focus();
  }

  startFight(playMode = this.playMode) {
    this.startMatch({
      mode: playMode,
      aiDifficulty: this.aiDifficulty,
      p1Archetype: CHAR_TO_ARCHETYPE[this.p1Char],
      p2Archetype: CHAR_TO_ARCHETYPE[this.cpuChar],
    });
  }

  toTitle() {
    const title = document.querySelector('#title');
    const res = document.querySelector('#result');
    const bar = document.querySelector('#hudHint');
    if (res) res.hidden = true;
    if (bar) bar.hidden = true;
    this.input.capture = false;
    this.input.clear();
    if (this.input2) { this.input2.capture = false; this.input2.clear(); }
    this.pad.show(false);
    this.newMatch('title');
    if (this.selectScreen && this.selectScreen.show) {
      if (title) title.hidden = true;
      this.selectScreen.show(this.currentConfig);
    } else if (title) {
      title.hidden = false;
    }
  }

  frame(ts) {
    const real = Math.min(0.1, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    if (!this.paused) this.advance(real, ts);
    this.renderer.draw(real);
    requestAnimationFrame(t => this.frame(t));
  }

  setBattleTimeScale(v) {
    const s = clamp(Math.round(Number(v) * 100) / 100, 0, 2.0);
    this.battleTimeScale = s;
    if (s > 0) this._savedTimeScale = s;
    if (typeof document !== 'undefined') {
      const el = document.querySelector('#f2BattleTimeScale');
      const valEl = document.querySelector('#f2BattleTimeScaleVal');
      const quickEl = document.querySelector('#btnQuickSpeed');
      if (el) el.value = String(s);
      if (valEl) valEl.textContent = s === 0 ? '0.00x (暫停)' : `${s.toFixed(2)}x`;
      if (quickEl) quickEl.textContent = s === 0 ? '⏸ 暫停' : `⏱ ${s.toFixed(2)}x`;
    }
    return s;
  }
  stepBattleTimeScale(dir) {
    const steps = [0, 0.1, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5];
    const cur = this.battleTimeScale ?? 1;
    let idx = steps.findIndex(x => x >= cur - 1e-4);
    if (idx < 0) idx = steps.length - 1;
    if (dir < 0 && steps[idx] > cur + 1e-4) idx = Math.max(0, idx - 1);
    const next = steps[clamp(idx + (dir > 0 ? 1 : -1), 0, steps.length - 1)];
    return this.setBattleTimeScale(next);
  }
  toggleTimePause() {
    if ((this.battleTimeScale ?? 1) === 0) return this.setBattleTimeScale(this._savedTimeScale || 1.0);
    this._savedTimeScale = this.battleTimeScale || 1.0;
    return this.setBattleTimeScale(0);
  }
  stepSingleFrame() {
    if (this.mode === 'title') return;
    const dt = this.tune.physics.dt || (1 / 60);
    this.fx.updateReal(dt);
    this.impactVfx?.update(dt);
    this.brawlVfx?.update(dt);
    if (this.hitstopT > 0) this.hitstopT = Math.max(0, this.hitstopT - dt);
    else this.tick(dt);
    this.cam.update(dt);
  }

  advance(real, ts) {
    // 選角大廳開啟期間完全暫停物理更新與戰鬥判定，防止背景互毆或按鍵誤觸
    if (this.mode === 'title') {
      this.cam.update(real);
      return 0;
    }
    const userScale = clamp(this.battleTimeScale ?? 1, 0, 2.0);
    if (userScale <= 0) {
      this.cam.update(real);
      return 0;
    }
    const scaledReal = real * userScale;
    const P = this.tune.physics;
    this.fx.updateReal(scaledReal);
    this.impactVfx?.update(scaledReal);
    this.brawlVfx?.update(scaledReal);
    const frozen = Math.min(scaledReal, this.hitstopT);
    this.hitstopT -= frozen;
    let n = 0;
    if (scaledReal > frozen) {
      let sc = 1;
      if (this.slowT > 0) { this.slowT -= scaledReal; sc = this.slowScale; }
      else this.slowScale = 1;
      // 演出導演的建議倍率取「較慢的那個」，不跟既有慢動作相乘疊加；頓幀（frozen）完全不受影響
      if (this.od) sc = Math.min(sc, this.od.getRecommendedTimeScale());
      this.acc += (scaledReal - frozen) * sc;
      while (this.acc >= P.dt && n < P.maxSteps) {
        this.input.stamp = ts;
        if (this.input2) this.input2.stamp = ts;
        this.tick(P.dt);
        this.acc -= P.dt; n++;
        if (this.hitstopT > 0) { this.acc = 0; break; }
      }
      if (n >= P.maxSteps) this.acc = 0;
      if (n > 0 && this.hitstopT <= 0 && this.postSlow) {
        const ps = this.postSlow; this.postSlow = null;
        this.slowmo(ps.scale, ps.sec);
      }
    }
    this.cam.update(real);
    // 殘血終局廢墟化（FINAL OVERDRIVE）：任一方 HP < 25% 啟動，天空轉血紅、建築停止再生打成焦土
    if (this.mode === 'fight' && this.playMode !== 'practice') {
      if (!this.finalOverdriveActive && this.fighters.some(f => {
        const threshold = getFighterConfig(f, this).combat.hp * 0.25;
        return f.hp > 0 && f.hp < threshold && (!this.teamMode || this.teamAlive(f.team).length === 1);
      })) {
        this.finalOverdriveActive = true;
        this.world.pending.clear();
        this.sfx.rumble(0.55, 0.85);
        this.fx.flashScreen(0.14, '#2a050b');
      }
    }
    if (this.finalOverdriveActive) {
      this.finalOverdriveT = Math.min(1, (this.finalOverdriveT || 0) + real * 1.6);
    }
    if (this.mode === 'ko') {
      this.koT += real;
      if (this.dramaticLoser && !this.dramaticStar) {
        const d = this.dramaticLoser;
        const nearSky = d.y <= this.world.groundY - 460 || d.x <= 88 || d.x >= this.world.W - 88;
        if (this.koT >= 1.15 || nearSky) {
          this.dramaticStar = { sx: d.vx >= 0 ? 0.78 : 0.22, sy: 0.20, t: 0, max: 1.15 };
          d.blastedToSky = true;
          this.cam.dramaticTarget = null;
          if (!this.od) this.sfx.parry();   // 有演出導演時改由它的星芒「叮」，避免兩聲
        }
      }
      if (this.dramaticStar) this.dramaticStar.t += real;
      if (this.koT >= 2.4) {
        const res = document.querySelector('#result');
        const rt = document.querySelector('#resTitle');
        const rs = document.querySelector('#resStats');
        if (res && res.hidden) {
          const ms = this.matchStats || { severs: 0, parryRegens: 0 };
          const collapses = (this.world && this.world.collapses) || 0;
          const extraStats = `拆樓 ${collapses} 棟 · 斷肢 ${ms.severs} · 格擋再生 ${ms.parryRegens}`;
          if (this.timeUpDraw) {
            if (rt) rt.textContent = 'TIME UP · DRAW!';
            const best = Math.max(...this.matchBestCombo);
            if (rs) rs.textContent = `最高連段 ${best} HITS  ｜  ${extraStats}`;
          } else if (this.teamMode) {
            const wt = this.winner ? this.winner.team : 0;
            const names = this.fighters.filter(f => f.team === wt).map(f => f.ch.name).join('＋');
            if (rt) rt.textContent = `TEAM ${wt + 1} WIN! (${names})`;
            const mb = this.matchBestCombo;
            const best = Math.max(...mb);
            if (rs) rs.textContent = `最高連段 ${best} HITS (T1 ${Math.max(mb[0], mb[2])} / T2 ${Math.max(mb[1], mb[3])})  ｜  ${extraStats}`;
          } else {
            const p1Won = this.winner === this.fighters[0];
            const tag1 = this.playMode === 'watch' ? 'AI-1' : '1P';
            const tag2 = this.playMode === 'watch' ? 'AI-2' : (this.playMode === 'vs_2p' ? '2P' : 'CPU');
            if (rt) rt.textContent = p1Won ? `${tag1} WIN! (${this.fighters[0].ch.name})` : `${tag2} WIN! (${this.fighters[1].ch.name})`;
            const best = Math.max(this.matchBestCombo[0], this.matchBestCombo[1]);
            if (rs) rs.textContent = `最高連段 ${best} HITS (${tag1} ${this.matchBestCombo[0]} / ${tag2} ${this.matchBestCombo[1]})  ｜  ${extraStats}`;
          }
          const rk = document.querySelector('#resRank');
          if (rk) {
            const bestAll = Math.max(0, ...this.matchBestCombo);
            const score = bestAll * 12 + collapses * 18 + (ms.severs || 0) * 22 + (ms.parryRegens || 0) * 20;
            const tier = score >= 140 ? { txt: 'SSS · 神作畫', bg: '#ff2442', fg: '#fff' }
              : score >= 85 ? { txt: 'S · 激燃死鬥', bg: '#ffd400', fg: '#000' }
              : score >= 40 ? { txt: 'A · 熱血交鋒', bg: '#2ee6ff', fg: '#000' }
              : { txt: 'B · 試探立回', bg: '#e6e0f0', fg: '#000' };
            rk.textContent = tier.txt;
            rk.style.background = tier.bg;
            rk.style.color = tier.fg;
          }
          res.hidden = false;
          // 結算面板一出來就收掉戰鬥橫幅與狀聲詞：慢動作讓橫幅計時（遊戲時間）拖很長，不收會跟「1P WIN!」疊字
          this.fx.banner = null;
          this.fx.texts.length = 0;
          this.input.capture = false;
          if (this.input2) this.input2.capture = false;
          this.pad.show(false);
          if (this.casinoMode) res.hidden = true;
        }
      }
    }
    this.updateOverdriveDirector(real);
    return n;
  }

  // F2 即時調參同步：先刷新 DEFAULT_LV5_CONFIG，再重算場上所有角色 resolvedConfig（保留各自 activeModifiers）
  syncConfigFromTune() {
    this.defaultLv5Config = syncDefaultLv5FromTune(this.tune);
    const list = this.fighterPool || this.fighters || [];
    for (const f of list) {
      if (f) recomputeResolvedConfig(f, this.defaultLv5Config);
    }
    return this.defaultLv5Config;
  }

  // ---------- 演出導演串接（只餵數字、只收倍率，不碰物理） ----------
  toScreen(x, y) {
    const v = this.cam.view();
    return { x: this.W / 2 + (x - v.cx) * v.scale, y: this.H / 2 + (y - v.cy) * v.scale };
  }
  // 熱度：命中加溫、自然冷卻（隱藏值，只拿來驅動音場，沒有任何 UI）
  odAddHeat(att, h) {
    if (!att || att.idx === undefined) return;
    const add = 0.07 + (h.grade || 0) * 0.03 + ((h.chargeU || 0) >= 0.5 ? 0.08 : 0);
    this.odHeat[att.idx] = Math.min(1, this.odHeat[att.idx] + add);
  }
  // ── 飛天斷肢＋再生（純裝飾）：極限重擊打飛一截肢體 → 脫戰回血時再生 → 長好「鏘」──
  // 再生節奏（製作人回饋：放慢一點）
  //   oocLimbSec／oocLimbHeal：正式對戰脫戰回血多久／回多少就長回 1 截（原 2.0 秒／15%）
  //   practiceMinSec：訓練場木樁至少重建這麼久才長好（原本血一回滿就長好）
  //   fastSec：格擋／拼拳逆轉的極速再生（原 0.35 秒）
  static LIMB_REGEN = { oocLimbSec: 3.5, oocLimbHeal: 0.25, practiceMinSec: 3.5, fastSec: 0.6 };
  limbAudio() {
    const L = this.limbFX;
    if (L && !L.ac && this.sfx.ctx) L.attachAudio(this.sfx.ctx, this.sfx.out);   // 走主音效通道：靜音／音量一起生效
    return L && L.ac ? L : null;
  }
  severLimb(def, dx, dy) {
    const L = this.limbFX;
    if (!L || !def) return;
    const st = this.limbState[def.idx] || (this.limbState[def.idx] = { lost: 0, cd: 0, regen: false, base: 0, prevHp: def.hp });
    if (st.cd > 0 || st.lost >= 2) return;            // 每人最多同時斷 2 截，間隔至少 1 秒
    // 角色身上真的少一截：renderer 的 LimbArt 讀 f.limbs（false＝缺）與 f.regenProgress（0~1 三段重建）
    const all = ['rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
    const limbs = def.limbs || (def.limbs = { rightArm: true, leftArm: true, rightLeg: true, leftLeg: true });
    const left = all.filter(k => limbs[k] !== false && limbs[k] !== 0);
    if (!left.length) return;
    const arms = left.filter(k => k.endsWith('Arm'));
    const pool = arms.length && Math.random() < 0.6 ? arms : left;
    const name = pool[Math.floor(Math.random() * pool.length)];
    limbs[name] = false;
    def.regenProgress = 0;
    st.lost++; st.cd = 1.0; st.regen = false;
    if (this.matchStats) this.matchStats.severs++;
    const isArm = name.endsWith('Arm');
    const dir = dx >= 0 ? 1 : -1;
    const sp = 620 + Math.random() * 380;
    L.spawnSeveredLimb({
      x: def.x + dir * 6, y: def.y - (isArm ? 58 : 26),
      vx: dir * sp + (dx || 0) * 120, vy: -520 - Math.random() * 360 + (dy || 0) * 200,
      limbType: isArm ? 'arm' : 'leg', color: def.ch.color, facing: dir,
    });
    this.limbAudio()?.playDismember();
    this.brawlVfx?.onSeverLimb(def, name, dx, dy);
    // 地面斷腿瞬間直接失衡撲摔進入布娃娃模式！
    if (!isArm && def.onGround && !def.launched && !def.ko && def.triggerRagdoll) {
      def.triggerRagdoll(dir, 0.56, 8.8);
    }
  }
  regrowLimbs(f) {
    const st = this.limbState[f.idx];
    if (st) { st.lost = 0; st.regen = false; st.fastDur = 0; st.fastT = 0; st.oocSec = 0; st.oocHeal = 0; st.guardHeavyCount = 0; }
    f.limbs = null; f.regenProgress = 0;
    this.limbFX?.spawnRegenBurst(f.x, f.y - 50, f.ch.color);
    this.limbAudio()?.playRegenComplete();
  }
  regrowOneLimb(f) {
    const st = this.limbState[f.idx];
    if (!f || !f.limbs) { if (st) st.lost = 0; return; }
    const missing = ['rightArm', 'leftArm', 'rightLeg', 'leftLeg'].filter(k => f.limbs[k] === false || f.limbs[k] === 0);
    if (!missing.length) { this.regrowLimbs(f); return; }
    f.limbs[missing[0]] = true;
    const rem = missing.length - 1;
    if (st) { st.lost = rem; st.regen = false; st.fastDur = 0; st.fastT = 0; st.oocSec = 0; st.oocHeal = 0; }
    if (rem <= 0) f.limbs = null;
    f.regenProgress = 0;
    this.limbFX?.spawnRegenBurst(f.x, f.y - 50, f.ch.color);
    this.limbAudio()?.playRegenComplete();
  }
  startFastRegrow(f, dur = Game.LIMB_REGEN.fastSec) {
    if (!f || f.ko) return false;
    const st = this.limbState[f.idx];
    if (!st || !st.lost) return false;
    st.fastDur = dur;
    st.fastT = 0;
    st.regen = false;
    f.regenProgress = 0.05;
    return true;
  }
  // 格擋再生／拼拳勝出逆轉再生：極速長回 1 截斷肢＋無傷推敵震盪氣浪＋回 12% 白血
  triggerParryRegen(f, opp) {
    const st = this.limbState[f.idx];
    if (!st || !st.lost || f.ko) return false;
    if (this.matchStats) this.matchStats.parryRegens++;
    this.brawlVfx?.onParryRegen(f);
    this.startFastRegrow(f, Game.LIMB_REGEN.fastSec);
    const maxHp = getFighterConfig(f, this).combat.hp;
    const heal = Math.min(f.recoverableHp || (maxHp * 0.12), maxHp * 0.12);
    if (heal > 0) {
      f.hp = Math.min(maxHp, f.hp + heal);
      if (f.recoverableHp > 0) f.recoverableHp = Math.max(0, f.recoverableHp - heal);
    }
    this.fx.ring(f.x, f.y - 44, 16, 175, 0.24, '#e0f7ff', 4.5);
    // 無傷推敵氣浪，幫殘缺玩家搶回喘息空間
    const enemies = this.enemiesOf ? this.enemiesOf(f) : (opp ? [opp] : []);
    for (const e of enemies) {
      if (!e || e.ko) continue;
      const dx = e.x - f.x, dy = (e.y - 44) - (f.y - 44);
      if (Math.hypot(dx, dy) <= 185) {
        const dir = sgn(dx || -f.facing || 1);
        e.vx = dir * 680;
        e.vy = Math.min(e.vy, -240);
        e.onGround = false;
      }
    }
    return true;
  }
  stepLimbFX(dt) {
    const L = this.limbFX;
    if (!L) return;
    L.update(dt);
    let loopP = -1;
    for (const f of this.fighters) {
      const st = this.limbState[f.idx];
      if (!st) continue;
      const fRC = getFighterConfig(f, this);
      const maxHp = fRC.combat.hp, R = fRC.combat.regen || {};
      const greyOnly = getLiveConfigFlag(f, this, 'combat.regen.regenGreyHealthOnly', R.regenGreyHealthOnly);
      if (st.cd > 0) st.cd -= dt;
      const prevHp = st.prevHp;
      const rose = f.hp > prevHp + 1e-6;
      const healed = Math.max(0, f.hp - prevHp);
      st.prevHp = f.hp;
      if (!st.lost || f.ko) { st.regen = false; st.fastDur = 0; continue; }
      // 1. 腎上腺素逆轉極速再生（0.35s 長回 1 截斷肢，不受回血打斷）
      if (st.fastDur > 0) {
        st.fastT = (st.fastT || 0) + dt;
        const p = Math.min(1, st.fastT / st.fastDur);
        f.regenProgress = p;
        loopP = Math.max(loopP, p);
        if (p >= 1) this.regrowOneLimb(f);
        continue;
      }
      // 2. 訓練場木樁／玩家自動回滿；正式模式跟著脫戰回血（isRegenerating）走
      const LR = Game.LIMB_REGEN, practice = this.playMode === 'practice';
      const target = practice ? maxHp
        : greyOnly ? Math.min(maxHp, f.hp + (f.recoverableHp || 0)) : maxHp;
      // 訓練場：血回滿了但重建時間還沒到 → 繼續重建（不算被打斷）
      const regenerating = practice ? (rose || (st.regen && f.hp >= target - 0.5)) : !!f.isRegenerating;
      if (regenerating) {
        if (!st.regen) { st.regen = true; st.base = f.hp; st.oocSec = 0; st.oocHeal = 0; }
        st.oocSec = (st.oocSec || 0) + dt;
        st.oocHeal = (st.oocHeal || 0) + healed;
        const span = Math.max(1, target - st.base);
        const pHp = Math.max(0, Math.min(1, (f.hp - st.base) / span));
        const pOoc = Math.max(st.oocSec / LR.oocLimbSec, st.oocHeal / (maxHp * LR.oocLimbHeal));
        const pT = practice ? st.oocSec / LR.practiceMinSec : 1;
        const p = Math.min(1, Math.max(pHp, pOoc), pT);
        f.regenProgress = p;                          // 交給 renderer：線框 → 外殼 → 實體
        loopP = Math.max(loopP, p);
        if (f.hp >= target - 0.5 && pT >= 1) this.regrowLimbs(f);
        else if (!practice && (st.oocSec >= LR.oocLimbSec || st.oocHeal >= maxHp * LR.oocLimbHeal)) {
          this.regrowOneLimb(f);
        }
      } else if (st.regen) {
        // 回血被打斷（挨打／格擋）→ 重建歸零重來；脫戰回血自然結束（timer 沒歸零）＝長好了
        if (this.playMode !== 'practice' && f.outOfCombatTimer > 0 && f.hp >= target - 0.5) this.regrowLimbs(f);
        else { st.regen = false; st.oocSec = 0; st.oocHeal = 0; f.regenProgress = 0; }
      }
    }
    if (loopP >= 0) this.limbAudio()?.playRegenLoop(loopP);
  }

  // 動能逆轉（彈反、拼拳打破）：反轉方搶走對方的過熱氣場＋逆轉閃光
  odStealHeat(taker, victim, x, y) {
    if (!taker || !victim || !this.odHeat) return;
    const i = taker.idx, j = victim.idx;
    const prevVic = this.odHeat[j] || 0;
    this.odHeat[i] = Math.min(1, Math.max(this.odHeat[i] || 0, prevVic) + 0.14);
    this.odHeat[j] = prevVic * 0.25;
    if (prevVic >= 0.35 && this.fx) {
      this.fx.ring(taker.x, taker.y - 44, 52, 10, 0.22, taker.ch.color2, 3.5);
    }
    if (this.od) {
      const p = this.toScreen(x, y);
      this.od.triggerHeatSteal(p.x, p.y, taker.ch.color);
    }
  }
  odKO(def, dx, dy) {
    if (!this.od) return;
    const p = this.toScreen(def.x, def.y - 44);
    this.od.triggerKO(p.x, p.y, dx, dy);
  }
  // V4.4 物理動能 Combo 追蹤器：每次有效攻擊／環境反彈／貫穿／小鬼回傳／浮石反彈皆延長連段並聯動熱度
  registerComboHit(att, def, { dmg = 0, speed = 0, tag = '', isFinisher = false } = {}) {
    if (!att || !att.comboState || !def) return 0;
    const C = getFighterConfig(att, this).combat.combo || {};
    const cs = att.comboState;
    cs.count++;
    cs.dmg += Math.max(0, dmg);
    if (speed > cs.maxSpeed) cs.maxSpeed = speed;
    cs.active = true;
    cs.graceT = 0;
    cs.settleT = 0;
    cs.popT = 0.20;
    if (tag) {
      cs.tags.push(tag);
      cs.lastTag = tag;
      // 環境互動延長連段 → 額外增加進攻方過熱進度（Heat）強化音場
      if (this.odHeat && att.idx !== undefined) {
        this.odHeat[att.idx] = Math.min(1, this.odHeat[att.idx] + (C.envHeatBonus || 0.14));
      }
    }
    if (isFinisher) cs.hasFinisher = true;
    if (this.matchBestCombo && att.idx !== undefined && cs.count > this.matchBestCombo[att.idx]) {
      this.matchBestCombo[att.idx] = cs.count;
    }
    const startHit = C.gravityScalingStartHit || 6;
    cs.scalingLevel = Math.max(0, cs.count - startHit);
    def.comboScalingLevel = cs.scalingLevel;
    return cs.count;
  }

  stepComboStates(dt) {
    for (const att of this.fighters) {
      const cs = att.comboState;
      if (!cs) continue;
      const C = getFighterConfig(att, this).combat.combo || {};
      const graceMax = C.endGraceSec || 0.50;
      const settleMax = C.settleShowSec || 1.20;
      if (cs.popT > 0) cs.popT = Math.max(0, cs.popT - dt);
      if (cs.active) {
        const def = att.opp;
        const recovered = !def || def.ko || def.justTeched || (!def.launched && def.hitstun <= 0 && def.state !== 'knockdown');
        if (def && def.justTeched) {
          def.justTeched = false;
          cs.active = false;
          cs.settleT = settleMax;
          def.comboScalingLevel = 0;
          def.finisherImmunity = false;
        } else if (recovered) {
          cs.graceT += dt;
          if (cs.graceT >= graceMax) {
            cs.active = false;
            cs.settleT = settleMax;
            if (def) { def.comboScalingLevel = 0; def.finisherImmunity = false; }
          }
        } else {
          cs.graceT = 0;
        }
      } else if (cs.settleT > 0) {
        cs.settleT = Math.max(0, cs.settleT - dt);
        if (cs.settleT <= 0) {
          cs.count = 0; cs.dmg = 0; cs.maxSpeed = 0;
          cs.tags.length = 0; cs.lastTag = '';
          cs.hasFinisher = false; cs.scalingLevel = 0;
        }
      }
    }
  }

  updateOverdriveDirector(real) {
    if (!this.od) return;
    const cool = real * (this.mode === 'fight' ? 0.14 : 0.6);
    for (let i = 0; i < this.odHeat.length; i++) this.odHeat[i] = Math.max(0, this.odHeat[i] - cool);
    const maxCombo = Math.max(0, ...this.fighters.map(f => (f.comboState && f.comboState.active ? f.comboState.count : 0)));
    const comboBoost = Math.min(0.28, maxCombo * 0.03);
    const st = {
      heatLevel: this.mode === 'fight' ? Math.min(1, Math.max(...this.odHeat) + comboBoost) : 0,
      comboCount: maxCombo,
      isFinalPhase: !!this.finalOverdriveActive && this.mode !== 'title',
    };
    if (this.mode === 'ko' && this.dramaticStar) {
      // 遊戲判定「轟飛上天」的那一刻：給一個剛好出上緣的點，星芒跟原本的時機同步炸在天際
      st.loserX = this.W * this.dramaticStar.sx; st.loserY = -24;
    } else if (this.mode === 'ko' && this.dramaticLoser) {
      const p = this.toScreen(this.dramaticLoser.x, this.dramaticLoser.y - 44);
      st.loserX = p.x; st.loserY = p.y;
    }
    this.od.update(real, st);
  }

  tick(dt) {
    this.step++;
    this.time += dt;
    this.input.prune();
    if (this.input2) this.input2.prune();
    const [a, b] = this.fighters;
    if (this.teamMode) {
      // 2v2：依操控方式分配人／AI，四位一起更新
      for (const f of this.fighters) {
        const src = this.teamControlOf(f);
        f.ctrl = src === 'human' ? this.human : src === 'human2' ? this.human2 : this.ai[f.idx];
        if (f.ctrl === this.ai[f.idx]) this.ai[f.idx].update(dt);
      }
      if (this.prism) this.prism.capture();
      for (const f of this.fighters) f.update(dt);
      this.stepSharedAfterFighters(dt);
      return;
    }
    const isWatch = this.mode === 'title' || this.playMode === 'watch';
    a.ctrl = isWatch ? this.ai[0] : this.human;
    if (this.casinoHumanP1 && this.mode === 'fight') a.ctrl = this.human;
    if (this.playMode === 'vs_2p' && this.mode !== 'title') {
      b.ctrl = this.human2;
    } else if (this.playMode === 'practice' && this.mode !== 'title') {
      b.ctrl = NULL_CTRL;
    } else if (this.extAI && this.mode !== 'title') {
      b.ctrl = this.extAI;
    } else {
      b.ctrl = this.ai[1];
    }
    if (a.ctrl === this.ai[0]) this.ai[0].update(dt);
    if (b.ctrl === this.ai[1]) this.ai[1].update(dt);
    else if (b.ctrl === this.extAI && typeof this.extAI.update === 'function') this.extAI.update(dt, b, a, this);
    if (this.mode === 'fight' && this.playMode === 'practice') {
      const maxHpB = getFighterConfig(b, this).combat.hp;
      const maxHpA = getFighterConfig(a, this).combat.hp;
      if (b.state === 'idle' && b.hp < maxHpB) b.hp = Math.min(maxHpB, b.hp + 260 * dt);
      if (a.hp < maxHpA) a.hp = Math.min(maxHpA, a.hp + 260 * dt);
    }

    if (this.prism) this.prism.capture();
    a.update(dt);
    b.update(dt);
    this.stepSharedAfterFighters(dt);
  }

  // 角色更新完之後共用的步驟（1v1／2v2 都走這裡）
  stepSharedAfterFighters(dt) {
    this.separate();
    this.stepCombat();
    this.abilities.update(dt);
    if (this.prism) this.prism.update(dt);
    if (this.anchor) this.anchor.update(dt);
    if (this.nitro) this.nitro.update(dt);
    if (this.wormhole) this.wormhole.update(dt);
    if (this.polarity) this.polarity.update(dt);
    if (this.colossus) this.colossus.update(dt);
    if (this.stasis) this.stasis.update(dt);
    this.stepComboStates(dt);
    this.particles.update(dt, this.world);
    if (this.limbFX) this.stepLimbFX(dt);
    this.debris.update(dt, this.world);
    this.fx.update(dt);
    for (const f of this.fighters) this.fx.trackFlight(f, dt);
    if (this.step % 6 === 0) this.world.updateStructure();
    this.world.updateRegen(dt);
    if (this.world.stepTerrainHazards) this.world.stepTerrainHazards(dt);
    this.stepMatchTimer(dt);
  }

  // 2 分鐘正式對局計時器（02:00 → 00:00，最後 30 秒觸發 OVERDRIVE FLOW，歸零依剩餘血量百分比判定勝負或 DRAW）
  stepMatchTimer(dt) {
    if (this.mode !== 'fight') return;
    const dur = Math.max(30, (this.tune.combat && this.tune.combat.matchDurationSec) || 120);
    this.matchElapsed = (this.matchElapsed || 0) + dt;
    if (this.playMode === 'practice') {
      this.matchTimer = Math.max(0, dur - this.matchElapsed);
      return;
    }
    this.matchTimer = Math.max(0, dur - this.matchElapsed);
    if (!this.overdriveFlowAnnounced && this.matchTimer <= 30 && this.matchTimer > 0) {
      this.overdriveFlowAnnounced = true;
      this.fx.showBanner('OVERDRIVE FLOW', '查克拉無限解放！最後 30 秒全力爆發', '#ff4e24', 1.4);
      if (this.sfx && this.sfx.overdriveFlow) this.sfx.overdriveFlow();
      else if (this.sfx) this.sfx.hit(2);
    }
    if (this.matchTimer <= 0) {
      const ratioOf = f => Math.max(0, f.hp) / Math.max(1, getFighterConfig(f, this).combat.hp);
      const t0 = this.fighters.filter(f => (f.team ?? f.idx) === 0).reduce((s, f) => s + ratioOf(f), 0);
      const t1 = this.fighters.filter(f => (f.team ?? f.idx) === 1).reduce((s, f) => s + ratioOf(f), 0);
      this.mode = 'ko';
      this.koT = 0;
      if (Math.abs(t0 - t1) < 1e-4) {
        this.winner = null;
        this.timeUpDraw = true;
        this.fx.showBanner('TIME UP · DRAW', '雙方平手！按 R / Space 再戰', '#ffffff', 2.4);
      } else {
        this.timeUpDraw = false;
        const winTeam = t0 > t1 ? 0 : 1;
        this.winner = this.fighters.find(f => (f.team ?? f.idx) === winTeam) || this.fighters[winTeam];
        const label = this.teamMode
          ? `TEAM ${winTeam + 1} WIN!`
          : this.playMode === 'watch'
            ? (winTeam === 0 ? 'AI-1 WIN!' : 'AI-2 WIN!')
            : (winTeam === 0 ? '1P WIN!' : (this.playMode === 'vs_2p' ? '2P WIN!' : 'CPU WIN!'));
        this.fx.showBanner(`TIME UP · ${label}`, `${this.winner.ch.name} 血量判定獲勝`, this.winner.ch.color, 2.4);
      }
      this.sfx.hit(3);
    }
  }

  separate() {
    const fs = this.fighters;
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) this.separatePair(fs[i], fs[j]);
  }

  separatePair(a, b) {
    if (a.launched || b.launched || a.state === 'chase' || b.state === 'chase' || a.ko || b.ko) return;
    const dx = b.x - a.x, ov = 34 - Math.abs(dx);
    if (ov <= 0 || Math.abs(a.y - b.y) > 64) return;
    const d = dx === 0 ? a.facing : sgn(dx);
    if (!this.world.solidAt(a.x - d * ov * 0.5 - 14, a.y - 40)) a.x -= d * ov * 0.5;
    if (!this.world.solidAt(b.x + d * ov * 0.5 + 14, b.y - 40)) b.x += d * ov * 0.5;
  }

  stepCombat() {
    const fs = this.fighters;
    // 寬容拼拳判定（只在敵對雙方之間：只要雙方都在出招窗口內且攻擊盒或近身重疊即觸發拼拳！）
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
      const a = fs[i], b = fs[j];
      if (a.team === b.team || a.ko || b.ko) continue;
      const ca = a.clashBox ? a.clashBox() : a.hitbox();
      const cb = b.clashBox ? b.clashBox() : b.hitbox();
      if (ca && cb && !a.move.clashed && !b.move.clashed) {
        const hitClose = overlap(ca, cb) || (Math.hypot(a.x - b.x, a.y - b.y) <= 132 && Math.abs(a.y - b.y) <= 78);
        if (hitClose) {
          this.resolveClash(a, b, ca, cb);
          return;
        }
      }
    }
    for (const att of fs) {
      const box = att.hitbox(), m = att.move;
      if (!box || !m) continue;
      // 流派 A 聯動：主體揮拳打到自家小鬼 → 轟飛成活體飛彈；打到敵方式神 → 扣血彈開／極限重擊消散
      for (const s of this.abilities.shikigami) {
        if (m.hitSet.has(s)) continue;
        const r = s.isGiant ? 48 : 28;
        if (!overlap(box, { x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 })) continue;
        m.hitSet.add(s);
        if (s.owner === att && !s.isGiant && s.aiState !== 'missile') {
          this.abilities.launchShikigamiAsMissile(att, s, att.facing, m.dirY || -0.14, Math.max(0.6, m.chargeU || 0));
        } else if (!sameTeam(s.owner, att)) {
          const u = m.chargeU || 0;
          if (!s.isGiant) {
            // 普通小鬼被任何角色 J1~J3 / K 命中直接一擊打爆，清脆爆散
            s.hp = 0;
            this.fx.ring(s.x, s.y, 6, 62, 0.18, s.col2 || '#ffffff', 3.5);
            this.dustBurst(s.x, s.y, 6, 0.65);
            this.sfx.hit(1);
          } else {
            s.hp -= (m.d.charge ? 110 + u * 160 : 52);
            s.vx = att.facing * (520 + u * 850); s.vy = -260;
            this.fx.ring(s.x, s.y, 6, 56, 0.18, s.col, 3);
            this.sfx.hit(u >= 0.5 ? 2 : 1);
          }
        }
      }
      // 攻擊也能讓地葬之王構築物震動、龜裂甚至打碎；僅地葬操岩系普攻命中石柱／殘骸時轉為飛石（避免全角色揮拳亂噴石頭）
      if (!m.hitSet.has('pillar')) {
        const dmgP = m.d.charge ? (90 + (m.chargeU || 0) * 220) : 38;
        const isEarth = att.charId === 'earthking' || att.archetype === 'EARTH';
        if (this.abilities.damagePillarsInBox(box, dmgP, att.facing)) {
          m.hitSet.add('pillar');
          m.hitAny = true;
          if (!m.d.charge && isEarth) this.abilities.launchEarthStone(att, box.x + box.w * 0.5, box.y + box.h * 0.5, 'DIRECT', 0.25);
        } else if (!m.d.charge && isEarth && this.abilities.popNearbyDebrisAsStones(att, 'DIRECT', 0.2) > 0) {
          m.hitSet.add('pillar');
          m.hitAny = true;
        }
      }
      // 己方浮石三招差異化連段（J 直射／重擊 3 顆散彈／100% 滿蓄破城槌）＋ 敵方飛石拼拳相容
      for (let pi = this.abilities.projectiles.length - 1; pi >= 0; pi--) {
        const pr = this.abilities.projectiles[pi];
        if (!overlap(box, { x: pr.x - pr.size * 0.5, y: pr.y - pr.size * 0.5, w: pr.size, h: pr.size })) continue;
        if (pr.owner === att) {
          if (pr.isEarthRock && !m.hitSet.has(pr) && (pr.stoneMode === 'HOVER' || Math.hypot(pr.vx, pr.vy) < 220)) {
            m.hitSet.add(pr);
            m.hitAny = true;
            m.hitRock = true;
            this.abilities.strikeFriendlyRock(att, pr, m);
          }
          continue;
        }
        if (sameTeam(pr.owner, att)) continue;   // 2v2：隊友的飛石不打掉
        m.hitAny = true;
        if (m.d.charge || (m.chargeU || 0) > 0) {
          pr.owner = att;
          pr.vx = -pr.vx * 1.2; pr.vy = -pr.vy * 1.1;
          pr.life = Math.max(pr.life, 1.2);
          this.sfx.parry();
          this.fx.ring(pr.x, pr.y, 8, 64, 0.2, '#7ff3ff', 3.5);
        } else {
          this.dustBurst(pr.x, pr.y, 5, 0.5);
          this.sfx.crack(0.6);
          this.abilities.projectiles.splice(pi, 1);
        }
      }
      for (const def of fs) {
        if (def === att || def.team === att.team) continue;
        this.meleeHit(att, def, box, m);
      }
    }
  }

  // 近身命中單一敵人（從 stepCombat 拆出來，2v2 時一拳可以同時掃到兩個敵人）
  meleeHit(att, def, box, m) {
    {
      if (m.hitSet.has(def) || def.ko || !overlap(box, def.hurtbox())) return;
      m.hitSet.add(def);
      m.hitAny = true;
      const px = (Math.max(box.x, def.hurtbox().x) + Math.min(box.x + box.w, def.hurtbox().x + def.hurtbox().w)) / 2;
      const py = (Math.max(box.y, def.hurtbox().y) + Math.min(box.y + box.h, def.hurtbox().y + def.hurtbox().h)) / 2;
      const attRC = getFighterConfig(att, this), CB = attRC.combat, CH = attRC.charge, u = m.chargeU || 0;
      const isCharge = !!m.d.charge;
      const kbScale = isCharge
        ? lerp(CH.kbMinMult, CH.kbMaxMult, Math.pow(u, CH.kbExponent)) * att.ch.kbMult
        : m.d.kb * att.ch.kbMult;
      const dmgScale = isCharge
        ? lerp(1, CH.dmgMaxMult, u) * att.ch.powerMult
        : m.d.dmg * att.ch.powerMult;
      const destructMult = lerp(1, CH.destructMaxMult, Math.pow(u, CH.destructExponent)) * att.ch.destructMult;
      const baseDmg = isCharge ? CB.baseHeavyDmg : CB.baseLightDmg;
      // J3 推牆力道：620 是基準值，賭場「彈珠動能核心」會調高它
      const j3Mul = m.d.id === 'jab3' && CB.combo && CB.combo.j3PushKb > 0 ? CB.combo.j3PushKb / 620 : 1;
      const baseKb = isCharge ? CB.baseHeavyKb : CB.baseLightKb * j3Mul;
      const dir = CombatDirector.computeKnockbackDir(att, def, m.d, this.world, m.dirX, m.dirY);
      const grade = isCharge ? (u >= 0.95 ? 4 : u >= 0.55 ? 3 : 2) : m.d.grade;

      this.applyHit(att, def, {
        dmg: baseDmg * dmgScale, kb: baseKb * kbScale,
        dirX: dir.dx, dirY: dir.dy, grade, px, py, chargeU: u,
        destructMult, isHeavy: isCharge || m.d.dive, guardBreak: !!m.guardBreak,
      });
    }
  }

  // 2v2 淘汰：被打倒的人隊友還活著時，只讓他出局（輕量演出），不進 KO 結算；回傳 true 代表已處理
  eliminateInTeam(att, def, dirX) {
    if (!this.teamMode) return false;
    const mates = this.fighters.filter(f => f !== def && f.team === def.team && !f.ko);
    if (!mates.length) return false;
    def.ko = true;
    def.hp = 0;
    def.move = null;
    def.launched = true; def.onGround = false;
    def.vx = dirX * Math.max(Math.abs(def.vx), 1500);
    def.vy = Math.min(def.vy, -720);
    if (def.setState) def.setState('launched');
    this.slowmo(0.35, 0.5);
    this.cam.shakeTier(3, dirX, -0.4);
    this.fx.showBanner('OUT!', `${att ? att.ch.name : ''} 淘汰 ${def.ch.name}`, att ? att.ch.color : '#ffffff', 1.2);
    this.fx.text(def.x, def.y - 110, '出局!!', 46, '#ffffff', 0.5, { priority: 2, dx: dirX, dy: -1 });
    this.sfx.hit(3);
    return true;
  }

  resolveClash(a, b, ha, hb) {
    a.move.clashed = true; b.move.clashed = true;
    a.move.hitSet.add(b); b.move.hitSet.add(a);
    if (a.markCombat) a.markCombat(true);
    if (b.markCombat) b.markCombat(true);
    const x = (Math.max(ha.x, hb.x) + Math.min(ha.x + ha.w, hb.x + hb.w)) / 2;
    const y = (Math.max(ha.y, hb.y) + Math.min(ha.y + ha.h, hb.y + hb.h)) / 2;
    const cMulA = this.colossus ? this.colossus.clashMult(a) : 1;
    const cMulB = this.colossus ? this.colossus.clashMult(b) : 1;
    const sa = (1 + (a.move.chargeU || 0) * 2.5) * a.ch.powerMult * cMulA;
    const sb = (1 + (b.move.chargeU || 0) * 2.5) * b.ch.powerMult * cMulB;
    const ratio = Math.max(sa, sb) / Math.min(sa, sb);
    const clashCB = getFighterConfig(sa >= sb ? a : b, this).combat;
    const breaks = ratio >= clashCB.clashRatioBreak;
    this.hitstop(clashCB.clashHitstopMs / 1000);
    this.sfx.clash(0.95);
    this.cam.shakeTier(breaks ? 3 : 2, 0, 0);
    this.cam.focusPoint(x, y, 0.32);
    if (breaks) this.cam.zoomPulse(this.tune.camera.fullChargeZoomOut, this.tune.camera.fullChargeZoomSec);
    this.stage?.emit('clash', x, y, breaks ? 1.3 : 1, a.ch.color);
    this.impactVfx?.onElement('bolt', x, y, b.x-a.x, b.y-a.y);
    this.fx.burst('clash', x, y, b.x - a.x, b.y - a.y, a.ch.color, breaks ? 155 : 112, 0.22, b.ch.color);
    if (breaks) this.fx.impactFrame(x, y, this.tune.fx.impactFrameMs / 1000, { ang: Math.atan2(b.y - a.y, b.x - a.x), col: a.ch.color, kind: 'clash' });
    else this.fx.impactFrame(x, y, 0.036, { ang: Math.atan2(b.y - a.y, b.x - a.x), col: '#ffffff', kind: 'heavy' });
    const now = this.time || 0;
    this.clashChain = (now - (this.lastClashT ?? -9) <= 1.35) ? ((this.clashChain || 0) + 1) : 1;
    this.lastClashT = now;
    const chainTxt = breaks ? '破!!' : (this.clashChain >= 2 ? `連拼×${this.clashChain}!!` : '彈!!');
    this.fx.text(x, y - 68, chainTxt, breaks ? 48 : (this.clashChain >= 2 ? 44 : 40), this.clashChain >= 2 && !breaks ? '#ffd400' : '#ffffff', 0.42, { priority: 2, dx: 0, dy: -1 });
    this.world.damageCircle(x, y, 85, 220, { power: 360 });
    for (let k = 0; k < 28; k++) {
      const ang = rnd(Math.PI * 2), sp = rnd(320, 1100);
      this.particles.spawn(PK.SPARK, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, rnd(0.12, 0.3), 2.5, k % 2 ? a.ch.color : b.ch.color);
    }
    if (breaks) {
      const win = sa > sb ? a : b, lose = win === a ? b : a;
      const CK = getFighterConfig(win, this).combat.chakra;
      if (CK && win.gainChakra) win.gainChakra(CK.clashWinGain || 25);
      this.triggerParryRegen(win, lose);
      this.odStealHeat(win, lose, x, y);
      this.clashChain = 0;
      this.applyHit(win, lose, { dmg: 110, kb: 1750, dirX: win.facing, dirY: -0.25, grade: 3, px: x, py: y, chargeU: 0.85, isHeavy: true, evaporateGrey: true });
    } else {
      // 互彈後保留較近距離（320 px/s），方便雙方直接連按 J/K 接出熱血「連拼×2、×3」！
      const dir = sgn(b.x - a.x || 1);
      a.vx = -dir * 320; b.vx = dir * 320;
      a.move = null; b.move = null;
      a.skillCd = 0; b.skillCd = 0;
      a.setState(a.onGround ? 'idle' : 'air');
      b.setState(b.onGround ? 'idle' : 'air');
    }
  }

  // 10 流派專屬精準格擋（Just Guard）反擊回饋（不加按鍵、直接串聯各自循環）
  applyArchetypeParryBonus(def, att, h) {
    if (!def || !att) return;
    const cid = def.charId || '';
    const arch = def.archetype || (def.ch && def.ch.archetype) || '';
    const dirToAtt = sgn(att.x - def.x || def.facing || 1);

    if (cid === 'breaker' || arch === 'OVERCHARGE') {
      // 崩壞者：瞬間進入 2.8s 熱機慣性，下一次蓄力直接從 50% 起跳
      def.thermalT = Math.max(def.thermalT || 0, 2.8);
      att.vx = dirToAtt * 680;
    } else if (cid === 'hyakki' || arch === 'SUMMONER') {
      // 百鬼：在攻擊者背後瞬召一隻突襲影獸夾擊
      if (this.abilities && this.abilities.spawnShikigami) {
        this.abilities.spawnShikigami(def, 'hound', att.x + dirToAtt * 58, att.y, 0.35);
      }
    } else if (cid === 'earthking' || arch === 'EARTH') {
      // 地葬：岩盾彈反震出 2 顆懸浮地葬石＋1 顆護身衛星石
      if (this.abilities) {
        if (this.abilities.spawnHoverRock) {
          this.abilities.spawnHoverRock(def, def.x + def.facing * 64, def.y - 16);
          this.abilities.spawnHoverRock(def, def.x - def.facing * 48, def.y - 24);
        }
        if (this.abilities.spawnSatelliteStone) this.abilities.spawnSatelliteStone(def);
      }
    } else if (cid === 'prism' || arch === 'PRISM') {
      // 鏡界：在身前瞬立一面反擊力場鏡
      if (this.prism) this.prism.placeMirror(def, 0);
    } else if (cid === 'anchor' || arch === 'ANCHOR') {
      // 鎖魂：立刻甩出零起手反擊鎖鏈抓人
      if (this.anchor && !this.anchor.hasActive(def)) {
        this.anchor.fire(def, 0, dirToAtt, 0);
      }
    } else if (cid === 'nitro' || arch === 'NITRO') {
      // 推進：補滿 +55% 爆破熱能並炸開反推氣浪
      def.nitroCharge = clamp((def.nitroCharge || 0) + 0.55, 0, 1);
      att.vx = dirToAtt * 680;
      att.vy = -220;
      att.onGround = false;
    } else if (cid === 'wormhole' || arch === 'WORMHOLE') {
      // 裂隙：在攻擊者背後開啟繞背傳送門
      if (this.wormhole) this.wormhole.openPortal(def, dirToAtt, 0);
    } else if (cid === 'polarity' || arch === 'POLARITY') {
      // 極性：順勢為攻擊者烙上 N 極磁場標記
      if (this.polarity) this.polarity.applyMark(def, att);
    } else if (cid === 'colossus' || arch === 'COLOSSUS') {
      // 泰坦：震地反擊挑空，巨化期間延長 +0.8s
      att.vy = -420;
      att.onGround = false;
      att.hitstun = Math.max(att.hitstun || 0, 0.52);
      if (def.giantT > 0) def.giantT += 0.8;
    } else if (cid === 'stasis' || arch === 'STASIS') {
      // 凝滯：將攻擊者直接反制時停 0.75s！
      if (this.stasis && !this.stasis.locks.has(def)) {
        const lk = this.stasis._lockTarget(def, 'fighter', att, att.x, att.y - 44);
        if (lk) { lk.life = 0.75; lk.maxLife = 0.75; }
      }
    }
  }

  applyHit(att, def, h) {
    if (def.invuln > 0 || def.ko) return 'evade';
    const defRC = getFighterConfig(def, this);
    const attRC = att ? getFighterConfig(att, this) : defRC;
    const CB = defRC.combat, attCB = attRC.combat, HS = attRC.hitstopMs, R = CB.regen;
    // 防禦與寬容彈反判定（破防招式直接穿透格擋！地葬操岩系 L 防禦自帶隨身黑金岩盾）
    if (def.state === 'block' || def.state === 'blockstun') {
      const isEarthDef = def.charId === 'earthking' || def.archetype === 'EARTH';
      const since = this.time - def.blockStart;
      const parryWin = Math.max((defRC.input && defRC.input.parryWindowSec) || 0.14, (CB.parryRegenWindowMs || 110) / 1000);
      if (since >= 0 && since <= parryWin && !h.isSkill && !h.guardBreak) {
        if (att && att.markCombat) att.markCombat(true);
        if (def.markCombat) def.markCombat(true);
        this.sfx.parry();
        this.hitstop(CB.parryHitstopMs / 1000, def.idx);
        this.slowmo(CB.parrySlowScale, CB.parrySlowSec);
        this.cam.shakeTier(1, -att.facing, 0);
        this.impactVfx?.onElement('ice', h.px, h.py, -att.facing);
        this.fx.burst('parry', h.px, h.py, -att.facing, 0, isEarthDef ? '#f4b938' : '#7ff3ff', 116, 0.19);
        this.fx.impactFrame(h.px, h.py, 0.040, { ang: att.facing > 0 ? Math.PI : 0, col: isEarthDef ? '#f4b938' : '#6ddfe4', kind: 'heavy' });
        this.fx.flashScreen(0.16, '#e8fbff');
        this.fx.text(h.px, h.py - 64, '彈!!', 40, isEarthDef ? '#f4b938' : '#7ff3ff', 0.40, { priority: 2, dx: -att.facing, dy: -0.3 });
        att.vx = -att.facing * 520; att.hitstun = 0.42; att.move = null; att.setState('hitstun');
        if (CB.chakra && def.gainChakra) def.gainChakra(CB.chakra.parryGain || 25);
        this.triggerParryRegen(def, att);
        this.applyArchetypeParryBonus(def, att, h);
        this.odStealHeat(def, att, h.px, h.py);
        return 'parry';
      }
      if (h.guardBreak) {
        // 破防瞬間（高光 #4）
        this.impactVfx?.onElement('guard', h.px, h.py, def.facing, 0, 1.5);
        this.brawlVfx?.onGuardBreak(def, h.dirX);
        this.fx.impactFrame(h.px, h.py, 0.042, { ang: att.facing > 0 ? 0 : Math.PI, col: '#ff4d2e', kind: 'heavy' });
        if (!this.impactVfx?.config.enabled) this.fx.ring(h.px, h.py, 10, 110, 0.26, '#ffd400', 4.5);
        this.fx.text(h.px, h.py - 68, '破防!!', 40, '#ffd400', 0.42, { priority: 2, dx: h.dirX, dy: -0.3 });
      } else {
        // 普通格擋：重置雙方脫戰計時、Tier 1 微頓點，不彈狀聲詞；地葬岩盾減傷 70%＋剝落 1 顆浮石反擊！
        if (att && att.markCombat) att.markCombat(false);
        if (def.markCombat) def.markCombat(true);
        const chipMul = isEarthDef ? CB.guardChip * 0.30 : CB.guardChip;
        const pushMul = isEarthDef ? CB.guardPush * 0.45 : CB.guardPush;
        def.hp = Math.max(1, def.hp - h.dmg * chipMul);
        def.vx = sgn(h.dirX || -def.facing) * Math.max(isEarthDef ? 80 : 160, h.kb * pushMul);
        def.hitstun = isEarthDef ? 0.12 : 0.16; def.setState('blockstun');
        this.sfx.block(0.6);
        this.hitstop(0.04, def.idx);
        this.cam.shakeTier(1, h.dirX, 0);
        this.impactVfx?.onElement('guard', h.px, h.py, def.facing, 0, 1);
        if (!this.impactVfx?.config.enabled) this.fx.ring(h.px, h.py, 6, isEarthDef ? 64 : 48, 0.2, isEarthDef ? '#f4b938' : '#bfe3ff', 3);
        if (isEarthDef && this.abilities && this.abilities.spawnHoverRock) {
          this.dustBurst(def.x + def.facing * 32, def.y - 44, 5, 0.6);
          this.abilities.spawnHoverRock(def, def.x + def.facing * 68, def.y - 14);
        }
        // 普通防禦擋下重擊累計 3 次同樣觸發長回 1 截斷肢
        const stL = this.limbState[def.idx];
        if (stL && stL.lost > 0 && (h.isHeavy || (h.grade || 0) >= 2 || (h.chargeU || 0) >= 0.35)) {
          stL.guardHeavyCount = (stL.guardHeavyCount || 0) + 1;
          if (stL.guardHeavyCount >= 3) {
            stL.guardHeavyCount = 0;
            this.startFastRegrow(def, Game.LIMB_REGEN.fastSec);
          }
        }
        return 'block';
      }
    }

    // 輕投射物：只削血＋推一把，不打斷招式（打斷權留給近身與重投射物）
    if (h.noInterrupt) {
      if (att && att.markCombat) att.markCombat(false);
      if (def.markCombat) def.markCombat(true);
      const chip = h.dmg;
      def.hp = Math.max(this.playMode === 'practice' ? 1 : 0, def.hp - chip);
      if (R && chip > 0) def.recoverableHp = Math.min(CB.hp - def.hp, (def.recoverableHp || 0) + chip * R.greyHealthRatio);
      def.flash = 0.06;
      def.vx += sgn(h.dirX || 1) * Math.min(260, h.kb * 0.3);
      this.sfx.hit(0);
      this.impactVfx?.onHit(h.px, h.py, h.dirX || 1, h.dirY || 0, 1, att?.ch.color);
      this.fx.burst('hit', h.px, h.py, h.dirX || 1, h.dirY || 0, att?.ch.color || '#fff', 23, 0.09);
      if (def.hp <= 0 && this.mode === 'fight' && this.playMode !== 'practice' && this.eliminateInTeam(att, def, sgn(h.dirX || 1))) {
        return 'chip';
      }
      if (def.hp <= 0 && this.mode === 'fight' && this.playMode !== 'practice') {
        def.ko = true; this.mode = 'ko'; this.winner = att; this.koT = 0;
        this.odKO(def, sgn(h.dirX || 1), -0.5);
        this.slowmo(0.24, 1.1);
        this.fx.showBanner('K.O.', `${att.ch.name} 擊倒 ${def.ch.name}`, att.ch.color, 2.2);
        def.launched = true; def.onGround = false; def.vy = -500; def.setState('launched');
      }
      return 'chip';
    }

    // 凝滯（STASIS）定格中命中攔截：累加動能向量與 Combo，目標在引爆前維持絕對靜止
    if (this.stasis && this.stasis.onFrozenHit(att, def, h)) {
      return 'stasis';
    }

    // EARTH 護身衛星石護體抵消：環繞期間消耗 1 顆衛星石直接抵消單次輕擊（零傷害零硬直）
    if ((def.charId === 'earthking' || def.archetype === 'EARTH' || def.graftOrbit) && (h.grade || 0) <= 1 && !h.guardBreak && (h.chargeU || 0) < 0.5) {
      if (this.abilities && this.abilities.consumeOrbitRock && this.abilities.consumeOrbitRock(def)) {
        return 'orbitBlock';
      }
    }

    // OVERCHARGE 輕型霸體 / COLOSSUS 巨化重裝霸體：吃下輕擊／小鬼騷擾不中斷
    const hasArmor = (def.hasLightArmor && def.hasLightArmor()) || (def.colossusGiantT || 0) > 0;
    if (hasArmor && (h.grade || 0) <= 1 && !h.guardBreak && (h.chargeU || 0) < 0.5) {
      if (att && att.markCombat) att.markCombat(false);
      if (def.markCombat) def.markCombat(true);
      const chip = h.dmg * 0.6;
      def.hp = Math.max(1, def.hp - chip);
      if (R && chip > 0) def.recoverableHp = Math.min(CB.hp - def.hp, (def.recoverableHp || 0) + chip * R.greyHealthRatio);
      def.flash = 0.06;
      this.sfx.block(0.5);
      this.fx.ring(h.px, h.py, 6, 44, 0.16, '#ff6b38', 3);
      return 'armor';
    }

    // 正式命中（蓄力中會被打斷）
    const counter = def.charging();
    const dmg = h.dmg * (counter ? 1.2 : 1);
    const kb = Math.min(defRC.physics.maxSpeed, h.kb * (counter ? 1.18 : 1));
    if (att && att.markCombat) att.markCombat(false);
    // OVERCHARGE 熱機慣性：蓄力技 (u >= 0.5) 命中敵人賦予 2.8s 熱機狀態
    if (att && att.triggerThermalMomentum && (h.chargeU || 0) >= 0.5) att.triggerThermalMomentum();
    const isEvaporate = !!(h.evaporateGrey || (h.chargeU || 0) >= 0.98);
    def.hp = Math.max(0, def.hp - dmg);
    if (isEvaporate) {
      if (def.evaporateGreyHealth) def.evaporateGreyHealth();
    } else {
      if (def.markCombat) def.markCombat(true);
      if (R && dmg > 0) {
        def.recoverableHp = Math.min(CB.hp - def.hp, (def.recoverableHp || 0) + dmg * R.greyHealthRatio);
      }
    }
    def.flash = 0.10;
    def.move = null;
    def.comboHitCount++;
    const comboCnt = this.registerComboHit(att, def, {
      dmg, speed: kb,
      tag: h.comboTag || (h.evaporateGrey && !((h.chargeU || 0) >= 0.98) ? 'CLASH BREAKER' : ''),
      isFinisher: isEvaporate,
    });
    if ((h.chargeU || 0) >= 0.75 || isEvaporate) def.finisherImmunity = true;
    def.kbDestructMult = h.destructMult || (1 + (h.chargeU || 0) * 2.5);
    if (att && att.isOvercharge && att.isOvercharge() && (h.chargeU || 0) >= 0.98) {
      def.kbDestructMult = Math.max(def.kbDestructMult, 6);
    }

    const n = Math.hypot(h.dirX, h.dirY) || 1;
    const dx = h.dirX / n, dy = h.dirY / n;
    def.vx = dx * kb; def.vy = dy * kb;
    def.hitstun = clamp(0.16 + kb * 0.00034, 0.16, 1.35);

    if (this.playMode === 'practice') {
      def.hp = Math.max(1, def.hp);
    } else if (def.hp <= 0 && this.mode === 'fight' && this.eliminateInTeam(att, def, sgn(dx || (att ? att.facing : 1)))) {
      // 2v2：隊友還活著 → 只淘汰這一位，比賽繼續
    } else if (def.hp <= 0 && this.mode === 'fight') {
      def.ko = true;
      this.mode = 'ko'; this.winner = att; this.koT = 0;
      this.finalOverdriveActive = true;
      this.finalOverdriveT = 1;
      this.world.pending.clear();
      // Dramatic Finish：0.15x 極致慢動作，貼著敗者一路貫穿殘樓直飛天際！
      const finKb = Math.max(kb, 2650);
      const finDir = sgn(dx || (att ? att.facing : 1));
      def.vx = finDir * finKb;
      def.vy = Math.min(def.vy, -finKb * 0.36);
      def.kbDestructMult = 8.0;
      def.onGround = false;
      this.dramaticLoser = def;
      this.dramaticStar = null;
      this.cam.dramaticTarget = def;
      this.slowmo(0.15, 1.55);
      this.odKO(def, finDir, -0.36);
      this.fx.impactFrame(h.px, h.py, 0.22, { ang: Math.atan2(-0.36, finDir), col: att ? att.ch.color : '#ff2442', kind: 'ko' });
      this.fx.showBanner('DRAMATIC FINISH', `${att.ch.name} 擊倒 ${def.ch.name}`, att.ch.color, 2.4);
    }

    if (kb >= CB.launchThreshold || def.ko || !def.onGround) {
      def.launched = true; def.launchT = 0; def.bounces = 0;
      def.spin = 0; def.spinV = (dx >= 0 ? 1 : -1) * clamp(kb * 0.012, 6, 22);
      if (dy < 0 || def.ko) def.onGround = false;
      def.setState('launched');
    } else {
      def.launched = false;
      def.setState('hitstun');
    }

    // V4.3.5 極端動態範圍鏡頭震動 + 狀聲詞減法美學
    const u = h.chargeU || 0;
    const isPeak = u >= 0.95 || h.grade >= 4 || def.ko;
    const isHigh = u >= 0.5 || h.grade >= 3;
    const isLight = !h.isHeavy && !h.isSkill && h.grade <= 1 && u < 0.25;
    const hsMs = isPeak ? HS.full : isHigh ? HS.heavy : h.grade >= 2 ? HS.medium : HS.light;
    this.hitstop(hsMs / 1000, def.idx);
    if (hsMs >= HS.heavy) {
      this.postSlow = isPeak
        ? { scale: attRC.slowmo.fullPostScale, sec: attRC.slowmo.fullPostSec }
        : { scale: attRC.slowmo.heavyPostScale, sec: attRC.slowmo.heavyPostSec };
    }
    const hitAng = Math.atan2(dy || 0, dx || (att ? att.facing : 1));
    const hitCol = att ? att.ch.color : '#ff2442';
    if (isPeak) {
      this.fx.impactFrame(h.px, h.py, this.tune.fx.impactFrameMs / 1000, { ang: hitAng, col: hitCol, kind: def.ko ? 'ko' : 'peak' });
      this.sfx.vacuum(this.tune.fx.audioVacuumSec, this.tune.fx.audioDuckGain, hsMs / 1000);
      this.fx.speed(h.px, h.py, 0.36, 3);
      this.cam.zoomPulse(this.tune.camera.fullChargeZoomOut, this.tune.camera.fullChargeZoomSec);
    } else if (isHigh) {
      this.fx.impactFrame(h.px, h.py, 0.045, { ang: hitAng, col: hitCol, kind: 'heavy' });
    }
    this.sfx.hit(h.grade, comboCnt);
    const shakeTier = isLight ? 0 : isPeak ? 3 : isHigh ? 2 : 1;
    this.cam.shakeTier(shakeTier, dx, dy);
    if (shakeTier >= 2) this.cam.kick(dx, dy, shakeTier === 3 ? 1.15 : 0.65);
    if (shakeTier >= 2) {
      this.cam.microZoom(isPeak ? this.tune.camera.microZoomFull : this.tune.camera.microZoomHeavy);
    }

    const col = att ? att.ch.color : '#ffffff';
    if (isLight && att && att.gainChakra && attCB.chakra) att.gainChakra(attCB.chakra.jabHitGain || 4);
    const attCombo = att && this.comboStates ? this.comboStates[att.idx] : null;
    const heavyDismember = isPeak
      || dmg >= CB.hp * 0.16
      || (attCombo && (attCombo.totalDmg || 0) >= CB.hp * 0.22)
      || h.buildingPierce
      || h.comboTag === 'STASIS OVERDRIVE!'
      || h.comboTag === 'NITRO OVERBLAST!'
      || h.comboTag === 'CHAIN RIP SLAM!'
      || (this._casinoDismemberBoostT > 0 && (h.grade >= 2 || u >= 0.45));
    if (heavyDismember && this.limbFX) this.severLimb(def, dx, dy);
    this.stage?.hit(def, h.px, h.py, dx, dy, h.grade <= 1 ? 1 : isPeak ? 4 : isHigh ? 3 : 2, col);
    this.impactVfx?.onHit(h.px, h.py, dx, dy, h.grade <= 1 ? 1 : isPeak ? 4 : isHigh ? 3 : 2, col, att?.ch?.archetype);
    this.brawlVfx?.onHit(att, def, h, dmg);
    if (shakeTier >= 2 && Number.isFinite(h.px) && Number.isFinite(h.py)) this.cam.focusPoint(h.px, h.py, 0.22);
    const size = isPeak ? 185 : isHigh ? 104 : isLight ? 39 : 65;
    this.fx.burst(isPeak ? 'peak' : 'hit', h.px, h.py, dx, dy, col, size, isPeak ? 0.42 : isHigh ? 0.20 : 0.13);
    const nSparks = isLight ? 5 : 6 + h.grade * 3;
    for (let k = 0; k < nSparks; k++) {
      const a = Math.atan2(dy, dx) + rnd(-0.75, 0.75), sp = rnd(280, 950 + h.grade * 260);
      this.particles.spawn(PK.SPARK, h.px, h.py, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.09, 0.24), 2 + h.grade * 0.5, k % 3 ? '#ffffff' : col);
    }
    // 狀聲詞減法：僅在高階／100% 滿蓄重擊命中時登場，輕拳一律不顯示！
    if (isPeak || (u >= 0.75 && h.grade >= 3)) {
      this.fx.text(h.px, h.py - (isPeak ? 113 : 82), isPeak ? '轟!!' : '爆!!', isPeak ? 48 : 40, isPeak ? col : '#ffffff', 0.34, { priority: isPeak ? 3 : 1, dx: -dx, dy: -1 });
    }
    this.odAddHeat(att, h);
    return 'hit';
  }

  fullChargeMoment(f, x, y, dx = 1, dy = 0) {
    this.impactVfx?.onElement('wind', x, y, dx, dy, 1.5);
    this.fx.burst('wind', x, y, dx, dy, f.ch.color, 225, 0.19);
  }

  hitstop(sec, targetIdx = -1) {
    if (sec >= this.hitstopT) this.hitstopTarget = targetIdx;
    this.hitstopT = Math.max(this.hitstopT, sec);
  }
  slowmo(scale, sec) {
    if (this.slowT <= 0 || scale < this.slowScale) this.slowScale = scale;
    this.slowT = Math.max(this.slowT, sec);
  }

  // ---------- 環境與破壞特效 ----------
  dustBurst(x, y, count, scale = 0.6, dir = 0) {
    const n = Math.round(count * this.tune.fx.dustMultiplier);
    for (let k = 0; k < n; k++) {
      this.particles.spawn(PK.DUST, x + rnd(-12, 12), y - 3, (dir || rnd(-1, 1)) * rnd(45, 220) * scale * 1.8, rnd(-70, -10), rnd(0.4, 0.95), 7, '#8c847c', { s2: 22 + scale * 26 });
    }
  }

  chargeEnvironmentFX(f, u, kind) {
    if (u >= 0.99) return; // 滿蓄時收束到手部亮點
    const x = f.x, y = f.y;
    if (u > 0.2 && f.onGround) {
      this.fx.crack(x, y, 28 + u * 72, u > 0.6 ? f.ch.color : null);
      this.dustBurst(x, y, 2, 0.45 + u * 0.4);
    }
    if (u > 0.25) {
      const rx = x + rnd(-90, 90);
      this.particles.spawn(PK.FLOAT, rx, y - 4, 0, -rnd(70, 160), 1.6, rnd(3, 6), f.charId === 'earthking' ? f.ch.color2 : '#7a746e', { own: f, hy: y - rnd(28, 120) });
    }
    for (let k = 0; k < 2 + Math.round(u * 4); k++) {
      const a = rnd(Math.PI * 2), r = rnd(48, 95);
      this.particles.spawn(PK.GLOW, x + Math.cos(a) * r, y - 48 + Math.sin(a) * r, -Math.cos(a) * r * 3.8, -Math.sin(a) * r * 3.8, 0.24, rnd(3, 7), f.ch.color2);
    }
  }

  onCellDestroyed(c, r, m, o) {
    const cs = this.world.cell, x = (c + 0.5) * cs, y = (r + 0.5) * cs, def = MAT_DEF[m];
    const vx = (o.dirX || 0) * rnd(180, 560) + rnd(-140, 140);
    const vy = (o.dirY || 0) * rnd(120, 380) - rnd(80, 260);
    if (Math.random() < 0.45 * this.tune.fx.debrisMultiplier) {
      this.debris.spawn(x, y, rnd(7, 15), rnd(6, 13), vx, vy, def ? def.deb : '#777', rnd(2.2, 4.5), m);
    }
    if (Math.random() < 0.55) {
      this.particles.spawn(m === MAT.GLASS ? PK.GLASS : PK.ROCK, x, y, vx * 0.9, vy * 0.9, rnd(0.5, 1.1), rnd(2, 4.5), def ? def.deb : '#888');
    }
    if (Math.random() < 0.35) {
      this.particles.spawn(PK.DUST, x, y, vx * 0.18, vy * 0.18 - 18, rnd(0.5, 1.1), 9, '#7c756e', { s2: 32 });
    }
  }

  wallCrashFX(f, x, y, sp, dx, dy, destroyed) {
    this.stage?.emit('wall', x, y, clamp(sp / 1900, .3, 1), '#ffbc76', { dx, dy });
    this.impactVfx?.onWallCrash(x, y, dx, dy, sp, destroyed);
    this.brawlVfx?.onWallSlam(f, dx, dy, sp);
    const lowSpd = this.tune.camera.shakeTiers.lowSpeedScrapeThreshold;
    const p = clamp((sp - 600) / 2200, 0, 1);
    const fRC = getFighterConfig(f, this);
    const R = fRC.combat.regen;
    if (f && f.opp && destroyed >= 2) {
      this.registerComboHit(f.opp, f, { speed: sp, tag: 'BREAKTHROUGH', isFinisher: !!(R && sp >= R.wallEvaporateSpeed) });
    }
    this.sfx.wallBreak(0.45 + p * 0.55);
    const tier = sp < lowSpd ? 0 : sp >= 1500 ? 3 : sp >= 1100 ? 2 : 1;
    this.cam.shakeTier(tier, dx, dy);
    if (tier >= 2) this.hitstop(lerp(fRC.hitstopMs.wallMin, fRC.hitstopMs.wallMax, p) / 1000, f.idx);
    this.fx.crack(x, y, 48 + p * 110);
    this.fx.burst('break', x, y, dx, dy, '#ffce87', 64 + p * 123, 0.21);
    this.dustBurst(x, y, 8 + Math.round(p * 10), 0.7 + p * 0.6, -dx);
    if (sp >= lowSpd && destroyed >= 2) {
      this.cam.focusPoint(x + dx * 120, y, 0.38);
      this.fx.text(x, y - 42, sp >= 1350 ? '貫穿!!' : '碎!!', sp >= 1350 ? 44 : 38, '#ffffff', 0.42, { priority: sp >= 1350 ? 2 : 1, dx, dy });
    }
    if (this.nitro) this.nitro.onBuildingImpact(f, x, y, sp);
  }

  wallBounceFX(f, x, y, sp, dx, dy) {
    this.impactVfx?.onWallCrash(x, y, dx, dy, sp, 0);
    const lowSpd = this.tune.camera.shakeTiers.lowSpeedScrapeThreshold;
    const p = clamp((sp - 360) / 1800, 0, 1);
    const fRC = getFighterConfig(f, this);
    const cnt = (f && f.opp) ? this.registerComboHit(f.opp, f, { speed: sp, tag: 'WALL BOUNCE' }) : 0;
    this.sfx.hit(1 + p * 2, cnt);
    const tier = sp < lowSpd ? 0 : sp >= 1300 ? 2 : 1;
    this.cam.shakeTier(tier, dx, dy);
    if (tier >= 1) this.hitstop(lerp(fRC.hitstopMs.wallMin, fRC.hitstopMs.wallMax, p) / 1000, f.idx);
    this.fx.crack(x, y, 40 + p * 90);
    this.fx.burst('break', x, y, -dx, -dy, '#ffce87', 52 + p * 85, 0.16);
    this.dustBurst(x, y, 7, 0.75, -dx);
    if (sp >= 1150) {
      this.fx.text(x, y - 42, '碎!!', 38, '#ffffff', 0.40, { priority: 1, dx: -dx, dy: -0.2 });
    }
    if (this.nitro) this.nitro.onBuildingImpact(f, x, y, sp);
  }

  groundSmashFX(f, sp) {
    this.impactVfx?.onGroundSmash(f.x, f.y, sp);
    const lowSpd = this.tune.camera.shakeTiers.lowSpeedScrapeThreshold;
    const p = clamp((sp - 700) / 1800, 0, 1);
    this.world.crater(f.x, f.y, sp, f.kbDestructMult || 1);
    this.sfx.hit(2 + p * 2);
    this.sfx.wallBreak(0.6 + p * 0.4);
    const tier = sp < lowSpd ? 0 : sp >= 1500 ? 3 : 2;
    this.cam.shakeTier(tier, 0, 1);
    this.fx.crack(f.x, f.y, 75 + p * 130);
    for (const side of [-1, 1]) this.fx.burst('break', f.x, f.y, side, -0.22, '#ffce87', 90 + p * 150, 0.23);
    this.dustBurst(f.x, f.y, 12 + Math.round(p * 12), 0.9 + p * 0.6);
    if (sp >= 1150) {
      this.fx.text(f.x, f.y - 60, '轟!!', 42, '#ffffff', 0.42, { priority: 2, dx: 0, dy: -1, rot: 0 });
    }
  }

  onCollapse(b, count) {
    const cs = this.world.cell;
    const box = { x0:b.c0*cs, x1:(b.c1+1)*cs, y0:b.top*cs, y1:(b.bot+1)*cs };
    this.impactVfx?.onBuildingCollapse(box);
    this.stage?.collapse(box);
    const x = (b.c0 + b.c1 + 1) / 2 * this.world.cell, y = (b.top + b.bot) / 2 * this.world.cell;
    this.sfx.rumble(1, 2.0);
    this.cam.shakeTier(3, 0, 1);
    this.cam.zoomPulse(this.tune.camera.fullChargeZoomOut, this.tune.camera.fullChargeZoomSec);
    this.fx.impactFrame(x, y, 0.045, { ang: Math.PI * 0.5, col: '#ff9234', kind: 'heavy' });
    this.fx.text(x, y, '崩!!', 52, '#ffffff', 0.45, { priority: 2, dx: 0, dy: 1, vy: -8 });
    this.dustBurst(x, this.world.groundY, 24, 1.4);
  }

  bindUI() {
    const g = this;
    document.querySelectorAll('[data-p1]').forEach(btn => btn.addEventListener('click', () => {
      g.p1Char = btn.dataset.p1; g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('[data-p1]').forEach(b => b.classList.toggle('sel', b === btn));
      // 自動挑另一名角色當對手
      const all = ['breaker', 'hyakki', 'earthking', 'prism'].filter(id => id !== g.p1Char);
      if (g.cpuChar === g.p1Char) {
        g.cpuChar = all[0];
        document.querySelectorAll('[data-cpu]').forEach(b => b.classList.toggle('sel', b.dataset.cpu === g.cpuChar));
      }
      g.newMatch('title');
    }));
    document.querySelectorAll('[data-cpu]').forEach(btn => btn.addEventListener('click', () => {
      g.cpuChar = btn.dataset.cpu; g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('[data-cpu]').forEach(b => b.classList.toggle('sel', b === btn));
      g.newMatch('title');
    }));
    document.querySelectorAll('[data-diff]').forEach(btn => btn.addEventListener('click', () => {
      g.aiDifficulty = btn.dataset.diff;
      g.currentConfig.aiDifficulty = g.aiDifficulty;
      g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('[data-diff]').forEach(b => b.classList.toggle('sel', b === btn));
    }));
    document.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => g.startMatch({
      mode: btn.dataset.mode,
      aiDifficulty: g.aiDifficulty,
      p1Archetype: CHAR_TO_ARCHETYPE[g.p1Char],
      p2Archetype: CHAR_TO_ARCHETYPE[g.cpuChar],
    })));
    document.querySelector('#btnAgain')?.addEventListener('click', () => g.startMatch(g.currentConfig));
    document.querySelector('#btnTitle')?.addEventListener('click', () => g.toTitle());
    document.querySelector('#btnQuickSpeed')?.addEventListener('click', () => {
      const seq = [0.85, 0.5, 0.25, 1.0];
      const cur = g.battleTimeScale ?? 0.85;
      const idx = seq.findIndex(x => Math.abs(x - cur) < 0.04);
      g.setBattleTimeScale(seq[(idx + 1) % seq.length]);
    });
    document.querySelector('#btnQuickReset')?.addEventListener('click', () => g.startMatch(g.currentConfig));
    document.querySelector('#btnQuickTitle')?.addEventListener('click', () => g.toTitle());

    const f2 = document.querySelector('#f2Panel');
    const bindRange = (id, getV, setV) => {
      const el = document.querySelector('#' + id), out = document.querySelector('#' + id + 'Val');
      if (!el) return;
      el.value = String(getV());
      if (out) out.textContent = String(getV());
      el.addEventListener('input', () => {
        const v = Number(el.value);
        setV(v);
        g.syncConfigFromTune();
        if (out) out.textContent = String(v);
      });
    };
    if (g.impactVfx) {
      const cfg = g.impactVfx.config;
      document.querySelector('#f2Solid')?.addEventListener('change', e => { cfg.enabled = e.target.checked; });
      document.querySelector('#f2Highlights')?.addEventListener('change', e => { cfg.highlights = e.target.checked; });
      bindRange('f2Density', () => cfg.density, v => { cfg.density = v; });
    }
    bindRange('f2Steer', () => g.tune.combat.stoneHoming.steerRateRad, v => { g.tune.combat.stoneHoming.steerRateRad = v; });
    bindRange('f2PopDelay', () => g.tune.combat.stoneHoming.popDelaySec, v => { g.tune.combat.stoneHoming.popDelaySec = v; });
    bindRange('f2AlleyVy', () => Math.abs(g.tune.characters.hyakki.ability.alleyOop.vy), v => { g.tune.characters.hyakki.ability.alleyOop.vy = -v; });
    bindRange('f2AlleyVx', () => g.tune.characters.hyakki.ability.alleyOop.maxVx, v => { g.tune.characters.hyakki.ability.alleyOop.maxVx = v; });
    bindRange('f2GhostDelay', () => g.tune.destruction.ghostSlideDelaySec, v => { g.tune.destruction.ghostSlideDelaySec = v; });
    bindRange('f2KickCd', () => g.tune.combat.impStoneSynergy.impKickCooldown, v => { g.tune.combat.impStoneSynergy.impKickCooldown = v; });
    bindRange('f2KickSpd', () => g.tune.combat.impStoneSynergy.impKickSpeed, v => { g.tune.combat.impStoneSynergy.impKickSpeed = v; });
    bindRange('f2RicMult', () => g.tune.combat.impStoneSynergy.impRicochetSpeedMult, v => { g.tune.combat.impStoneSynergy.impRicochetSpeedMult = v; });
    bindRange('f2DetRad', () => g.tune.combat.impStoneSynergy.impDetonationRadius, v => { g.tune.combat.impStoneSynergy.impDetonationRadius = v; });
    const BK = g.tune.characters.breaker.allKeyCharge;
    bindRange('f2TapMs', () => BK.tapThresholdMs, v => { BK.tapThresholdMs = v; });
    bindRange('f2JMax', () => BK.jMaxSec, v => { BK.jMaxSec = v; });
    bindRange('f2KMax', () => BK.kMaxSec, v => { BK.kMaxSec = v; });
    bindRange('f2WMax', () => BK.superJumpMaxSec, v => { BK.superJumpMaxSec = v; });
    bindRange('f2DashMax', () => BK.meteorDashMaxSec, v => { BK.meteorDashMaxSec = v; });
    bindRange('f2LMax', () => BK.ironWaveMaxSec, v => { BK.ironWaveMaxSec = v; });
    bindRange('f2EMax', () => BK.throwMaxSec, v => { BK.throwMaxSec = v; });
    bindRange('f2IronRad', () => BK.ironWaveMaxRadius, v => { BK.ironWaveMaxRadius = v; });
    bindRange('f2ThermalSec', () => BK.thermalMomentumSec, v => { BK.thermalMomentumSec = v; });
    bindRange('f2ThermalStart', () => BK.thermalStartCharge, v => { BK.thermalStartCharge = v; });
    const jumpDownEl = document.querySelector('#f2JumpDown');
    if (jumpDownEl) {
      jumpDownEl.checked = !!BK.jumpChargeRequiresDown;
      jumpDownEl.addEventListener('change', () => { BK.jumpChargeRequiresDown = !!jumpDownEl.checked; g.syncConfigFromTune(); });
    }
    const EA = g.tune.characters.earthking.ability;
    const ER = EA.earthRocks;
    bindRange('f2MaxRocks', () => ER.maxHoverRocks, v => { ER.maxHoverRocks = v; });
    bindRange('f2RockHover', () => ER.rockHoverDuration, v => { ER.rockHoverDuration = v; });
    bindRange('f2RockTurn', () => ER.rockHomingTurnRate, v => { ER.rockHomingTurnRate = v; });
    bindRange('f2BarrageSec', () => ER.barrageChargeSec, v => { ER.barrageChargeSec = v; });
    bindRange('f2RockBounce', () => ER.rockRicochetBounce, v => { ER.rockRicochetBounce = v; });
    bindRange('f2PillarWarn', () => EA.earthPillarWarningSec ?? EA.telegraphSec, v => { EA.earthPillarWarningSec = v; EA.telegraphSec = v; });
    const RG = g.tune.combat.regen;
    bindRange('f2RegenDelay', () => RG.regenDelaySec, v => { RG.regenDelaySec = v; });
    bindRange('f2RegenRate', () => Math.round(RG.regenRatePerSec * 100), v => { RG.regenRatePerSec = v / 100; });
    bindRange('f2GreyRatio', () => RG.greyHealthRatio, v => { RG.greyHealthRatio = v; });
    const greyOnlyEl = document.querySelector('#f2RegenGreyOnly');
    if (greyOnlyEl) {
      greyOnlyEl.checked = !!RG.regenGreyHealthOnly;
      greyOnlyEl.addEventListener('change', () => { RG.regenGreyHealthOnly = !!greyOnlyEl.checked; g.syncConfigFromTune(); });
    }
    const CB = g.tune.combat.combo;
    bindRange('f2JComboWin', () => CB.jComboWindowSec, v => { CB.jComboWindowSec = v; });
    bindRange('f2GravStart', () => CB.gravityScalingStartHit, v => { CB.gravityScalingStartHit = v; });
    bindRange('f2GravPerHit', () => CB.gravityScalingPerHit, v => { CB.gravityScalingPerHit = v; });
    const PZ = g.tune.characters.prism && g.tune.characters.prism.ability;
    if (PZ) {
      bindRange('f2PrismSpeedMult', () => PZ.prismSpeedMult, v => { PZ.prismSpeedMult = v; });
      bindRange('f2PrismSmartAimWeight', () => PZ.prismSmartAimWeight, v => { PZ.prismSmartAimWeight = v; });
      bindRange('f2PrismMaxSpeed', () => PZ.prismMaxSpeed, v => { PZ.prismMaxSpeed = v; });
      bindRange('f2PrismMaxCount', () => PZ.prismMaxCount, v => { PZ.prismMaxCount = v; });
      bindRange('f2PrismDurationSec', () => PZ.prismDurationSec, v => { PZ.prismDurationSec = v; });
      bindRange('f2PrismShatterRadius', () => PZ.prismShatterRadius, v => { PZ.prismShatterRadius = v; });
    }
    const AN = g.tune.characters.anchor && g.tune.characters.anchor.ability;
    if (AN) {
      bindRange('f2AnchorMaxRange', () => AN.anchorMaxRange, v => { AN.anchorMaxRange = v; });
      bindRange('f2AnchorZipSpeed', () => AN.anchorZipSpeed, v => { AN.anchorZipSpeed = v; });
      bindRange('f2AnchorRipChargeSec', () => AN.anchorRipChargeSec, v => { AN.anchorRipChargeSec = v; });
      bindRange('f2AnchorWhiffRecoverySec', () => AN.anchorWhiffRecoverySec, v => { AN.anchorWhiffRecoverySec = v; });
    }
    const NT = g.tune.characters.nitro && g.tune.characters.nitro.ability;
    if (NT) {
      bindRange('f2NitroBoostSpeed', () => NT.nitroBoostSpeed, v => { NT.nitroBoostSpeed = v; });
      bindRange('f2NitroBlastRadius', () => NT.nitroBlastRadius, v => { NT.nitroBlastRadius = v; });
      bindRange('f2NitroGasChargeSec', () => NT.nitroGasChargeSec, v => { NT.nitroGasChargeSec = v; });
      bindRange('f2NitroGasExplosionRadius', () => NT.nitroGasExplosionRadius, v => { NT.nitroGasExplosionRadius = v; });
    }
    const WH = g.tune.characters.wormhole && g.tune.characters.wormhole.ability;
    if (WH) {
      bindRange('f2WormholeDurationSec', () => WH.wormholeDurationSec, v => { WH.wormholeDurationSec = v; });
      bindRange('f2WormholeCollapseRadius', () => WH.wormholeCollapseRadius, v => { WH.wormholeCollapseRadius = v; });
      bindRange('f2WormholeMaxTeleports', () => WH.wormholeMaxTeleports, v => { WH.wormholeMaxTeleports = v; });
    }
    const PL = g.tune.characters.polarity && g.tune.characters.polarity.ability;
    if (PL) {
      bindRange('f2PolarityMarkSec', () => PL.polarityMarkSec, v => { PL.polarityMarkSec = v; });
      bindRange('f2PolarityRepelKb', () => PL.polarityRepelKb, v => { PL.polarityRepelKb = v; });
      bindRange('f2PolarityStormSpeed', () => PL.polarityStormSpeed, v => { PL.polarityStormSpeed = v; });
    }
    const CL = g.tune.characters.colossus && g.tune.characters.colossus.ability;
    if (CL) {
      bindRange('f2ColossusGiantDurationSec', () => CL.colossusGiantDurationSec, v => { CL.colossusGiantDurationSec = v; });
      bindRange('f2ColossusScale', () => CL.colossusScale, v => { CL.colossusScale = v; });
      bindRange('f2ColossusBatKb', () => CL.colossusBatKb, v => { CL.colossusBatKb = v; });
      bindRange('f2ColossusShrinkRecoverySec', () => CL.colossusShrinkRecoverySec, v => { CL.colossusShrinkRecoverySec = v; });
    }
    const ST = g.tune.characters.stasis && g.tune.characters.stasis.ability;
    if (ST) {
      bindRange('f2StasisDurationSec', () => ST.stasisDurationSec, v => { ST.stasisDurationSec = v; });
      bindRange('f2StasisMaxRange', () => ST.stasisMaxRange, v => { ST.stasisMaxRange = v; });
      bindRange('f2StasisMaxLaunchSpeed', () => ST.stasisMaxLaunchSpeed, v => { ST.stasisMaxLaunchSpeed = v; });
      bindRange('f2StasisPierceThresholdHits', () => ST.stasisPierceThresholdHits, v => { ST.stasisPierceThresholdHits = v; });
    }
    const CMB = g.tune.combat;
    if (CMB) {
      bindRange('f2HpMultiplier', () => CMB.hpMultiplier || 1.45, v => {
        CMB.hpMultiplier = v;
        CMB.hp = Math.round((CMB.baseHp || 1000) * v);
      });
      bindRange('f2MatchDurationSec', () => CMB.matchDurationSec || 120, v => {
        CMB.matchDurationSec = v;
        g.matchTimer = Math.max(0, v - (g.matchElapsed || 0));
      });
      bindRange('f2ParryRegenWindowMs', () => CMB.parryRegenWindowMs || 110, v => { CMB.parryRegenWindowMs = v; });
      if (CMB.chakra) {
        bindRange('f2ChakraElapsedDebug', () => CMB.chakra.debugElapsedOverride ?? -1, v => { CMB.chakra.debugElapsedOverride = v; });
        const infCb = document.querySelector('#f2TrainingInfiniteChakra');
        if (infCb) {
          infCb.checked = !!CMB.chakra.trainingInfiniteChakra;
          infCb.addEventListener('change', () => { CMB.chakra.trainingInfiniteChakra = infCb.checked; g.syncConfigFromTune(); });
        }
      }
      const styleSel = document.querySelector('#f2DismemberStyle');
      if (styleSel) {
        styleSel.value = CMB.dismemberStyle || 'crimson_gore';
        styleSel.addEventListener('change', () => {
          CMB.dismemberStyle = styleSel.value;
          g.limbFX?.setStyle(styleSel.value);
        });
      }
    }
    const tsEl = document.querySelector('#f2BattleTimeScale');
    if (tsEl) {
      g.setBattleTimeScale(g.battleTimeScale);
      tsEl.addEventListener('input', () => g.setBattleTimeScale(parseFloat(tsEl.value)));
    }
    document.querySelectorAll('[data-timescale]').forEach(btn => {
      btn.addEventListener('click', () => g.setBattleTimeScale(parseFloat(btn.dataset.timescale)));
    });
    const stepBtn = document.querySelector('#f2StepFrame');
    if (stepBtn) stepBtn.addEventListener('click', () => { g.setBattleTimeScale(0); g.stepSingleFrame(); });

    const MOVE_GUIDE = {
      breaker: ['<b>全鍵蓄力</b>：J 破防、K 崩壞重擊、W/S+W 超級跳、Shift 流星衝撞、L 鐵壁反震', '<b>熱機慣性</b>：蓄力命中或破牆後，下一次蓄力直接從 50% 起跳', '<b>反彈重砸</b>：對手撞牆彈回瞬間按 K 觸發超重反彈追砸'],
      hyakki: ['<b>K（短/長按）</b>：召喚影獸／冥鴉／滿蓄喚巨骸總攻', '<b>S + E</b>：直接<b>附身遙控式神</b>（WASD 開鬼／Shift 影閃／J 撲咬／K 導引飛彈／E 切換下一隻鬼）', '<b>上/下/後 + K</b>：全體式神戰術號令（俯衝包夾／回防護主／繞背破防）'],
      earthking: ['<b>K</b>：召喚護身衛星石（最多 4 顆，可擋輕擊與撞爆小鬼）', '<b>J 揮拳 / 長按 K</b>：每拳自動砸射 1 顆衛星石；長按 K 萬石齊發', '<b>下 + K / 空中跳</b>：敵人腳底破土石柱；空中踩自家浮石借力二段跳'],
      prism: ['<b>方向 + K</b>：架設斜角加速力場鏡（撞鏡 1.5x 智慧折射）', '<b>立鏡後按 J</b>：折射瞬閃斬追擊；<b>2 面鏡長按 K</b>：雙鏡雷射對射／碎鏡爆裂'],
      anchor: ['<b>方向 + K</b>：貫穿鎖鏈刺人進入 1.1s 狂暴甩動（連按方向+J/K 瘋狂砸樓）', '<b>鉤建築</b>：短按立體機動飛盪；長按扯下整塊大樓當流星錘砸人'],
      nitro: ['<b>Shift / 方向+K</b>：高速爆破衝刺（邊衝邊蓄能），蓄滿按 K 引爆 185px 瓦斯大爆炸', '<b>衝刺中反向+Shift</b>：折線二次噴射；<b>貼樓長按 K</b>：大樓灌氣連鎖引爆'],
      wormhole: ['<b>方向 + K</b>：開藍／橘雙向蟲洞（動能無損傳送＋無限落體）', '<b>長按 K</b>：雙門空間坍縮吸扯對撞'],
      polarity: ['<b>K</b>：貼上 N 極磁場標記；<b>長按 K</b>：同極全場超音速斥飛撞樓', '<b>上 + K / 下 + K</b>：異極磁吸猛拉；敵人浮空時下+K 觸發<b>磁軌天降</b>垂直砸地'],
      colossus: ['<b>長按 K</b>：2.2 倍巨化霸體降臨；巨化貼樓按 <b>E</b> 徒手拔大樓當球棒全壘打', '<b>巨化下+K / Shift</b>：雙掌音爆拍擊（250px）／鐵山靠霸體肩撞'],
      stasis: ['<b>方向 + K</b>：時空定身鎖凍結目標 1.8s，連灌多拳疊動能箭頭再按 K 一鍵核爆', '<b>下 + K / 凍結中 Shift</b>：地面時停陷阱圈；凍結期間按衝刺<b>時空瞬步繞背</b>'],
    };
    const f1 = document.querySelector('#f1Panel');
    const renderF1 = () => {
      if (!f1) return;
      const p1 = g.fighters && g.fighters[0];
      const p2 = g.fighters && g.fighters[1];
      const cid = p1 ? p1.charId : 'breaker';
      const titleEl = document.querySelector('#f1CharTitle');
      const bodyEl = document.querySelector('#f1CharMoves');
      if (titleEl && p1) titleEl.textContent = g.playMode === 'vs_2p' && p2 ? `1P ${p1.ch.name} / 2P ${p2.ch.name} (F1)` : `${p1.ch.name} 出招表 (F1 關閉)`;
      if (bodyEl) {
        let html = (MOVE_GUIDE[cid] || MOVE_GUIDE.breaker).map(s => `<div>• ${s}</div>`).join('');
        if (g.playMode === 'vs_2p' && p2) {
          const c2 = p2.charId || 'hyakki';
          html += `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.2);color:#7ff3ff;font-weight:900">2P ${p2.ch.name}</div>`
            + (MOVE_GUIDE[c2] || MOVE_GUIDE.hyakki).map(s => `<div>• ${s}</div>`).join('');
        }
        bodyEl.innerHTML = html;
      }
    };
    const toggleF1 = () => { if (!f1) return; f1.hidden = !f1.hidden; if (!f1.hidden) renderF1(); };
    document.querySelector('#btnQuickMoves')?.addEventListener('click', toggleF1);
    document.querySelector('#f1CloseBtn')?.addEventListener('click', () => { if (f1) f1.hidden = true; });

    this.input.hooks.push(e => {
      g.sfx.unlock();
      if (e.code === 'F1' && f1) { e.preventDefault(); toggleF1(); return false; }
      if (e.code === 'F2' && f2) { e.preventDefault(); f2.hidden = !f2.hidden; return false; }
      if (e.code === 'F3' && g.mode !== 'title') { e.preventDefault(); g.cycleArchetype(0); if (f1 && !f1.hidden) renderF1(); return false; }
      if (e.code === 'F4' && g.mode !== 'title') { e.preventDefault(); g.cycleArchetype(1); if (f1 && !f1.hidden) renderF1(); return false; }
      if (e.code === 'BracketLeft' && g.mode !== 'title') { e.preventDefault(); g.stepBattleTimeScale(-1); return false; }
      if (e.code === 'BracketRight' && g.mode !== 'title') { e.preventDefault(); g.stepBattleTimeScale(1); return false; }
      if ((e.code === 'Digit0' || e.code === 'Backslash') && g.mode !== 'title') { e.preventDefault(); g.setBattleTimeScale(0.85); return false; }
      if (e.code === 'KeyP' && g.mode !== 'title') { e.preventDefault(); g.toggleTimePause(); return false; }
      if (e.code === 'KeyN' && g.mode !== 'title' && g.battleTimeScale === 0) { e.preventDefault(); g.stepSingleFrame(); return false; }
      if (e.code === 'KeyR' && g.mode !== 'title' && !g.casinoMode) { e.preventDefault(); g.startMatch(g.currentConfig); return false; }
      if (e.code === 'Space' && g.mode === 'ko' && !g.casinoMode) { e.preventDefault(); g.startMatch(g.currentConfig); return false; }
      if (e.code === 'Escape' && g.mode !== 'title') {
        e.preventDefault();
        if (f1 && !f1.hidden) { f1.hidden = true; return false; }
        if (g.casinoMode && typeof window !== 'undefined' && window.OverdriveCasinoBridge) { window.OverdriveCasinoBridge.exitToLobby(); return false; }
        g.toTitle();
        return false;
      }
      if (e.code === 'Enter' && g.mode === 'ko' && !g.casinoMode) { e.preventDefault(); g.startMatch(g.currentConfig); return false; }
      if (e.code === 'Enter' && g.mode === 'title' && !g.selectScreen) { e.preventDefault(); g.startMatch(g.currentConfig); return false; }
      return true;
    });
  }

  cycleArchetype(idx) {
    const order = ['hyakki', 'breaker', 'earthking', 'prism', 'anchor', 'nitro', 'wormhole', 'polarity', 'colossus', 'stasis'];
    const f = this.fighters && this.fighters[idx];
    if (!f) return null;
    const nextId = order[(order.indexOf(f.charId) + 1) % order.length];
    f.setChar(nextId);
    f.archetype = f.ch.archetype || CHAR_TO_ARCHETYPE[nextId] || 'OVERCHARGE';
    if (this.prism) this.prism.mirrors = this.prism.mirrors.filter(m => m.owner !== f);
    if (this.anchor) this.anchor.clearOwner(f);
    if (this.nitro) this.nitro.clearOwner(f);
    if (this.wormhole) this.wormhole.clearOwner(f);
    if (this.polarity) this.polarity.clearOwner(f);
    if (this.colossus) this.colossus.clearOwner(f);
    if (this.stasis) this.stasis.clearOwner(f);
    f.initTails();
    if (idx === 0) this.p1Char = nextId; else this.cpuChar = nextId;
    this.sfx.ui();
    this.fx.ring(f.x, f.y - 44, 10, 96, 0.28, f.ch.color2, 4);
    this.fx.showBanner(`${idx === 0 ? '1P' : '2P'} ${f.archetype}`, `${f.ch.name} (${f.ch.title})`, f.ch.color, 1.15);
    return f.archetype;
  }
}

if (typeof window !== 'undefined') {
  fetch('config/tuning.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(t => {
      const bad = validateTuning(t);
      if (bad.length) throw new Error(bad.join('、'));
      new Game(t);
    })
    .catch(err => {
      console.error(err);
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;inset:16px;padding:16px;background:#2a0a0e;color:#fff;font:16px/1.6 sans-serif;z-index:99';
      d.textContent = '參數檔 config/tuning.json 載入失敗：' + err.message;
      document.body.appendChild(d);
    });
}
