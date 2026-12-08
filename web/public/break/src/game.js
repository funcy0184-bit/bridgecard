'use strict';
// 從 index.html 原封不動搬出（A1 拆檔）；跟其他 src/ 檔案共用同一個全域，載入順序見 index.html
// =====================================================================
// 14 遊戲主迴圈（固定步長）、流程（標題 → 開場 → 戰鬥 → K.O. → 結算）、破壞事件特效、Debug
// =====================================================================
const $ = s => document.querySelector(s);
// 動態畫質：依實際幀率與每幀耗時升降（降得快、升得慢，降級後一段時間內不升回去，避免來回跳）
class Quality {
  constructor(g) {
    this.g = g;
    const coarse = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4, q = g.settings.quality;
    this.auto = q === undefined || q === 'auto';
    this.lv = this.auto ? (coarse ? (cores >= 8 && mem >= 6 ? 2 : 1) : cores >= 4 ? 3 : 2) : clamp(+q || 0, 0, C.QUALITY.length - 1);
    this.t = 0; this.n = 0; this.cost = 0; this.bad = 0; this.good = 0; this.hold = 2; this.noUp = 0; this.fpsAvg = 60; this.costAvg = 0; this.changes = 0;
  }
  get L() { return C.QUALITY[this.lv]; }
  setMode(m) { this.auto = m === 'auto'; if (!this.auto) this.set(+m); this.noUp = 0; this.g.settings.quality = m; this.g.saveSettings(); }
  set(lv) {
    lv = clamp(lv, 0, C.QUALITY.length - 1); if (lv === this.lv) return;
    this.lv = lv; this.bad = this.good = 0; this.changes++; this.g.particles.keep = this.L.part; this.g.renderer.resize();
  }
  sample(real, cost) {
    if (!this.auto || document.hidden || this.g.paused) { this.t = this.n = this.cost = 0; return; }
    this.t += real; this.n++; this.cost += cost; if (this.hold > 0) this.hold -= real; if (this.noUp > 0) this.noUp -= real;
    if (this.t < 1) return;
    const fps = this.n / this.t, c = this.cost / this.n; this.t = this.n = this.cost = 0; this.fpsAvg = fps; this.costAvg = c;
    if (this.hold > 0) return;
    if (fps < 50 || c > 14) { this.good = 0; if (++this.bad >= 2 && this.lv > 0) { this.set(this.lv - 1); this.hold = 3; this.noUp = 25; } }
    else if (fps >= 57 && c < 6) { this.bad = 0; if (++this.good >= 6 && this.noUp <= 0 && this.lv < C.QUALITY.length - 1) { this.set(this.lv + 1); this.hold = 3; } }
    else { this.bad = 0; this.good = 0; }
  }
}
class Game {
  constructor() {
    Weight.apply(C, TUNE); Jump.apply(C, TUNE); Mobility.apply(C, TUNE); Juice.init(TUNE); Ricochet.apply(C, TUNE); RockCombat.init(TUNE); if (typeof TunePanel !== 'undefined') TunePanel.install(this);   // 物理參數表與路線 A：重量、跳躍、衝刺、O4 回饋、彈射單一真源寫進 C；OVERDRIVE IMPACT：可改的 OI_CONFIG＋建築恢復 18 秒＋F2 調參面板
    this.canvas = $('#game'); this.W = 1280; this.H = 720;
    this.input = new Input(); this.sfx = new Sfx();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.input.clear(); });
    this.canvas.addEventListener('pointerdown', e => {
      const action = e.button === 0 ? 'light' : e.button === 2 ? 'heavy' : null;
      if (e.pointerType === 'mouse' && action && this.input.capture && !this.paused) {
        e.preventDefault(); this.input.device = 'key';
        this.input.setSource('Mouse' + e.button, action, true, e.timeStamp);
      }
    });
    this.settings = { reduceFlash: false, shake: 1, vol: 0.7, vibe: true, quality: 'auto' };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('btl.settings') || '{}')); } catch (e) { /* 無痕模式等情況讀不到設定，用預設值 */ }
    if (this.settings.bindings && typeof this.settings.bindings === 'object') {
      Object.assign(this.input.bindings, this.settings.bindings);
    }
    if (RockCombat.merged()) for (const k of ['ShiftLeft', 'ShiftRight']) if (this.input.bindings[k] === 'dash' || this.input.bindings[k] === undefined) this.input.bindings[k] = 'block';   // L／Shift 合併：舊存檔的 Shift＝衝刺也改過來
    this.sfx.setVol(this.settings.vol);
    this.dbg = { ai: true, aggro: false, auto: false, infHp: false, hit: false, phys: false, aiMode: 'BRAWLER' };   // aiMode：V4.4 AI 三模式（src/ai/ai-modes.js）
    this.clashManager = new ClashManager(this);   // V4.3 中央拼拳仲裁（src/core/clash-manager.js）
    this.bus = new EventBus();   // V4.3：Track A 派發、Track B 訂閱（事件名稱與欄位見 src/core/contracts.js）
    this.tune = TUNE;            // V4.3：config/v43-tuning.json（開機時已讀好、已凍結）
    this.world = new World(this); this.props = new Props(this);
    this.shockwaves = new ShockwaveSystem(this);   // V4.4 C3：蓄力衝擊波（src/combat/shockwave.js），由 Combat.step 推進
    this.worldBridge = new GridWorldBridge(this);   // V4.4：Track A 問場景只走 IWorldPhysicsBridge（src/combat/world-bridge.js）；Track B 好了用 setWorldBridge 換
    this.particles = new Particles(C.POOL.PARTICLES); this.debris = new DebrisSys(this, C.POOL.DEBRIS); this.decals = new Decals(C.POOL.DECALS);
    this.fx = new FX(this); this.cam = new Camera(this); this.objectHits = [];
    this.fighters = [new Fighter(this, 0, 'A'), new Fighter(this, 1, 'B')];
    this.human = new HumanCtrl(this.input); this.ai = [new AIController(this, this.fighters[0]), new AIController(this, this.fighters[1])]; this.training = new TrainingDummy(this);
    this.renderer = new Renderer(this);
    this.safe = { t: 0, r: 0, b: 0, l: 0 }; this.viewH = 720;
    this.quality = new Quality(this); this.particles.keep = this.quality.L.part;
    this.pad = new TouchPad(this);
    if (matchMedia('(pointer: coarse)').matches || /[?&]touch=1/.test(location.search)) this.pad.enable();
    this.combatStamp = performance.now(); this.combatStepMs = C.DT * 1000; this.time = 0; this.step = 0; this.acc = 0; this.hitstopT = 0; this.postSlowPending = null; this.slowT = 0; this.slowScale = 1; this.lastEnvTier = 0;
    this.mode = 'title'; this.playMode = 'attract'; this.p1Char = 'A'; this.paused = false; this.inputLock = false; this.showHud = false;
    this.flowT = 0; this.fps = 60; this.frames = 0; this.fpsT = 0; this.stepsLast = 0; this.statT = 0; this.matchSeed = 1337;
    this.fxBudgetD = 0; this.fxBudgetP = 0;
    window.BTL = this;
    const rs = () => this.renderer.resize();
    rs(); addEventListener('resize', rs); addEventListener('orientationchange', () => setTimeout(rs, 150));
    if (window.visualViewport) visualViewport.addEventListener('resize', rs);
    this.bindUI();
    this.newMatch('attract');
    this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
  }

  summon(f) {
    if (this.time < this.summonNext[f.idx]) return;
    const y = Number(f.c.held('down')) - Number(f.c.held('up')), cs = C.CELL;
    // OVERDRIVE IMPACT：地面完全沒按方向的 Q＝對手腳下 0.26 秒預警後破土石柱（rock-combat.js）
    //   按著左／右的 Q、或對手在 460 px 外 → 照舊在自己前方長牆（AI 鬼魅的「背後立牆」也走這條）
    const xHeld = f.c.held('left') || f.c.held('right');
    if (!y && !xHeld && f.onGround && RockCombat.erupt(this, f)) { this.summonNext[f.idx] = this.time + C.CITY.SUMMON_GAP; return; }
    const width = y ? 8 : 3, height = y ? 2 : 9;
    const cx = Math.floor((f.x + (y > 0 ? 0 : f.facing * 118)) / cs) - Math.floor(width / 2);
    const cy = Math.floor(f.y / cs) - (y < 0 ? 13 : y > 0 ? 3 : height);
    const cells = [];
    for (let r = cy; r < cy + height; r++) for (let c = cx; c < cx + width; c++) {
      if (!this.world.inside(c,r)) return;
      const i = r * C.COLS + c;
      if (this.world.mat[i] || this.cellOccupied(i, y > 0 ? f : null)) return;
      cells.push(i);
    }
    this.summonNext[f.idx] = this.time + C.CITY.SUMMON_GAP;
    this.queueSummon(f, cells, y < 0, C.CITY.SUMMON_WAIT);   // W+Q 空中平台＝單向（O3）
    if (y > 0) { f.vy = -850; f.onGround = false; f.setState('air'); }
  }
  // 召喚的格子排進佇列（Q 的牆／平台、破土石柱共用）：每人最多 C.CITY.LIMIT 個，超過就把最舊的拆成可撿的石頭
  queueSummon(f, cells, air, wait) {
    const cs = C.CELL, queue = this.summons[f.idx];
    if (queue.length >= C.CITY.LIMIT) {
      const old = queue.shift();
      for (const i of old.cells) if (this.world.mat[i]) this.world.destroyIdx(i, { src: f, power: 250 });
      for (const i of old.cells.filter((_, k) => k === 0 || k === 5)) this.debris.interactable({ x: (i % C.COLS + 0.5) * cs, y: (Math.floor(i / C.COLS) + 0.5) * cs, w: 28, h: 22, mat: M.CONCRETE, vy: -100 });
    }
    queue.push({ cells, ready: this.time + wait, solid: false, air: !!air });
  }
  cellOccupied(i, ignore = null) {
    const box = { x: i % C.COLS * C.CELL, y: Math.floor(i / C.COLS) * C.CELL, w: C.CELL, h: C.CELL };
    return this.fighters.some(f => f !== ignore && overlap(box, f.body())) ||
      this.debris.a.some(d => d.on && d.kind === 1 && overlap(box, this.debris.box(d)));
  }
  updateCity(dt) {
    if (!this.cityPending) return;
    for (const queue of this.summons) for (const block of queue) {
      if (block.solid || this.time < block.ready || block.cells.some(i => this.cellOccupied(i))) continue;
      for (const i of block.cells) { this.world.place(i % C.COLS, Math.floor(i / C.COLS), M.CONCRETE); this.world.oneWay[i] = block.air ? 1 : 0; }
      block.solid = true; block.born = this.time;
    }
    this.cityClock -= dt;
    if (this.cityClock > 0) return;
    this.cityClock = C.CITY.REGEN_STEP;
    let budget = 32;
    for (const [i, ready] of [...this.cityPending].sort((a, b) => b[0] - a[0])) {
      if (this.time < ready || this.cellOccupied(i)) continue;
      this.world.place(i % C.COLS, Math.floor(i / C.COLS), this.cityOriginal[i]);
      this.cityPending.delete(i);
      const building = this.world.buildings[this.world.bid[i] - 1];
      if (building && !Array.from(this.cityPending.keys()).some(j => this.world.bid[j] === building.id)) {
        building.collapsedFrom = 1e9; building.dirty = true; this.world.structDirty = true;
      }
      if (--budget <= 0) break;
    }
  }
  drawCity(ctx) {
    ctx.strokeStyle = 'rgba(160,218,233,.35)'; ctx.lineWidth = 1;
    for (const [i, ready] of this.cityPending || []) {
      if (ready - this.time > 2) continue;
      ctx.strokeRect(i % C.COLS * C.CELL, Math.floor(i / C.COLS) * C.CELL, C.CELL, C.CELL);
    }
    for (const queue of this.summons || []) for (const block of queue) if (!block.solid) {
      for (const i of block.cells) ctx.strokeRect(i % C.COLS * C.CELL, Math.floor(i / C.COLS) * C.CELL, C.CELL, C.CELL);
    }
  }

  // ---------------- 流程 ----------------
  // 場地復原（大樓、道具、碎片、特效、拼拳、衝擊波）；newMatch 與練習場 R 重置共用
  resetArena() {
    this.world.generate(this.matchSeed); this.props.generate(this.world); RockCombat.reset();
    if (new URLSearchParams(location.search).has('lab')) {
      this.world.mat.fill(0); this.world.hp.fill(0); this.world.bid.fill(0); this.world.back.fill(0); this.world.buildings = [];
      for (let c = 0; c < C.COLS; c++) this.world.place(c, C.GROUND, M.BEDROCK);
      for (const c of [204, 216, 228]) for (let r = C.GROUND - 14; r < C.GROUND; r++)
        for (let k = 0; k < 2; k++) this.world.place(c + k, r, M.CONCRETE);
      this.world.dirty.fill(1);
    }
    this.cityOriginal = this.world.mat.slice(); this.cityPending = new Map(); this.summons = [[], []];
    this.summonNext = [0, 0]; this.cityClock = 0;
    for (const p of this.particles.a) p.on = false; for (const d of this.debris.a) d.on = false; this.debris.items.clear();
    this.decals.list.length = 0; this.fx.reset(); this.lastClash = null; this.clashManager.reset(); this.shockwaves.reset(); this.lastRushClash = -Infinity; this.collapsedOnce = false; this.maxKbSeen = 0; this.objectHits.length = 0;
  }
  newMatch(mode) {
    this.playMode = mode; this.matchSeed = 1337;
    // V4.4 比賽規則（src/combat/critical.js）：練習場＝無限沙盒、其他＝臨界擊潰；Debug 面板可即時切換。勝場／局數每場重算
    this.matchMode = mode === 'practice' ? V44.MATCH_MODE.SANDBOX : V44.MATCH_MODE.CRITICAL; this.wins = [0, 0]; this.round = 1;
    const dm = $('#dMatch'); if (dm) dm.value = this.matchMode;
    this.resetArena();
    const [a, b] = this.fighters, other = this.p1Char === 'A' ? 'B' : 'A';
    a.setChar(mode === 'attract' ? (Math.random() < 0.5 ? 'A' : 'B') : this.p1Char); b.setChar(mode === 'attract' ? (a.charId === 'A' ? 'B' : 'A') : other);
    a.reset(180 * 16, 1); b.reset(200 * 16, -1);
    for (const [offset, size] of [[-55, 15], [120, 20], [205, 34], [365, 18]]) {
      const x = a.x + offset, y = this.world.surfaceY(x, this.world.groundY - 140) - size * 0.4 - 0.2;
      this.debris.interactable({ x, y, w: size, h: size, mat: M.BRICK, sleep: true });
    }
    for (const ai of this.ai) ai.reset(); this.training.reset(); this.input.clear();
    this.hitstopT = 0; this.postSlowPending = null; this.slowT = 0; this.acc = 0; this.lastEnvTier = 0; this.winner = null;
    this.cam.focus = null; this.cam.focusT = 0; this.cam.tr = this.cam.punch = 0; this.cam.snap();
    if (mode === 'attract') { this.mode = 'title'; this.showHud = false; this.inputLock = false; this.dbg.ai = true; return; }
    if (mode === 'practice') this.dbg.ai = false; else if (mode === 'vs') this.dbg.ai = true;
    $('#dAi').checked = this.dbg.ai;
    this.mode = 'intro'; this.flowT = 0; this.inputLock = true; this.showHud = true;
    this.fx.showBanner(mode === 'practice' ? '練習場' : mode === 'watch' ? '觀戰模式' : '第一戰', `${a.ch.name}（${a.ch.person}） VS ${b.ch.name}（${b.ch.person}）`, '#ff2236', 1.15);
  }
  start(mode) {
    this.sfx.unlock(); this.sfx.ui();
    $('#title').hidden = true; $('#result').hidden = true; $('#pause').hidden = true; this.paused = false;
    $('#dbg').hidden = false; this.input.capture = true; this.canvas.focus();
    this.newMatch(mode);

    this.pad.show(true, mode === 'watch');
    if (this.pad.on) this.tryFullscreen();
    const h = $('#hint'); h.hidden = false; h.classList.remove('fade'); clearTimeout(this.hintTO); this.hintTO = setTimeout(() => h.classList.add('fade'), this.pad.on ? 9000 : 7000);
  }
  // 手機：開打時順手要全螢幕並鎖橫向（瀏覽器不給就算了，不影響遊玩；iPhone Safari 沒有這個功能）
  tryFullscreen() {
    const d = document.documentElement;
    if (document.fullscreenElement || !d.requestFullscreen || document.fullscreenEnabled === false) return;
    try { d.requestFullscreen({ navigationUI: 'hide' }).then(() => { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); }).catch(() => {}); } catch (e) { /* 舊瀏覽器 */ }
  }
  toTitle() {
    $('#result').hidden = true; $('#pause').hidden = true; $('#title').hidden = false; $('#dbg').hidden = true; $('#hint').hidden = true;
    this.paused = false; this.input.capture = false; this.pad.show(false); this.input.clear(); this.newMatch('attract');
  }
  setPause(p) {
    if (p && !['intro', 'fight', 'ko'].includes(this.mode)) return;
    this.paused = p; $('#pause').hidden = !p; this.pad.show(!p && ['intro', 'fight', 'ko'].includes(this.mode), this.playMode === 'watch'); this.input.clear(); this.input.capture = !p;
    if (p) {
      const st = this.settings; $('#optFlash').checked = st.reduceFlash; $('#optShake').value = Math.round(st.shake * 100); $('#optVol').value = Math.round(st.vol * 100);
      $('#optVibe').checked = st.vibe !== false; $('#optQuality').value = this.quality.auto ? 'auto' : String(this.quality.lv);
      if (!this.pad.on) $('#pResume').focus();
    } else this.canvas.focus();
  }
  showResult() {
    const [a, b] = this.fighters, w = this.winner, me = a, human = this.playMode !== 'watch';
    this.mode = 'result'; this.waitingKey = false; this.input.capture = false; this.pad.show(false);
    $('#resTitle').textContent = a.ko && b.ko ? '雙方倒地' : !human ? `${w.ch.name} 勝` : w === me ? '你贏了' : '你輸了';
    $('#resSub').textContent = a.ko && b.ko ? '雙方同時擊倒對手' : `${w.ch.name}（${w.ch.person}）以 ${C.POWER.NAMES[w.tier]} 擊倒對手`;
    const st = f => `${f.ch.name}：造成 ${Math.round(f.stats.dealt)} 傷害・最高擊飛 ${Math.round(f.opp.stats.maxKbTaken || 0)} px/s・對碰 ${f.stats.clashes}・彈反 ${f.stats.parries}・拆掉 ${f.stats.destroyed} 格`;
    $('#resStats').textContent = `${st(a)}\n${st(b)}\n整條街：打壞 ${this.world.destroyedTotal} 格結構、倒塌 ${this.world.collapses} 次`;
    $('#result').hidden = false; $('#rAgain').focus();
  }
  // V4.4 臨界擊潰：終結後雙方歸位、hp 回滿（damageLevel 歸零）、贏的記一勝，直接開下一局
  //   地形不重新生成（城市照原本的速度自己長回來）；戰勢、拼拳、衝擊波、AI 都重來
  nextRound() {
    const [a, b] = this.fighters, w = this.winner;
    if (w) this.wins[w.idx]++;
    this.round++;
    for (const f of this.fighters) f.dropObject();
    a.reset(180 * 16, 1); b.reset(200 * 16, -1);
    this.clashManager.reset(); this.shockwaves.reset(); this.lastClash = null; this.lastRushClash = -Infinity;
    for (const ai of this.ai) ai.reset(); this.input.clear();
    this.hitstopT = 0; this.postSlowPending = null; this.slowT = 0; this.acc = 0; this.winner = null;
    this.cam.focus = null; this.cam.focusT = 0; this.cam.snap();
    this.mode = 'intro'; this.flowT = 0; this.inputLock = true;
    this.fx.showBanner(`第 ${this.round} 戰`, `${a.ch.name} ${this.wins[0]} － ${this.wins[1]} ${b.ch.name}`, '#ff2236', 1.15);
  }
  saveSettings() { try { localStorage.setItem('btl.settings', JSON.stringify(this.settings)); } catch (e) { /* 存不了就算了 */ } }

  // ---------------- 主迴圈 ----------------
  // 一個畫面的模擬推進（從 frame 拆出來，灰盒測試可以用假時鐘直接驅動）：回傳這次跑了幾個模擬步
  // 頓幀＝動作時鐘停住（不跑模擬步），真實時間照走：特效、鏡頭、流程、輸入緩衝的老化都用 real
  advance(real, ts) {
    let n = 0;
    this.fx.updateReal(real);
    const frozen = Math.min(real, this.hitstopT);
    this.hitstopT -= frozen;
    if (real > frozen) {
      let sc = this.dbg.slow ? 0.35 : 1;
      if (this.slowT > 0) { this.slowT -= real; sc = Math.min(sc, this.slowScale); }
      else this.slowScale = 1;
      this.acc += (real - frozen) * sc;
      const t0 = performance.now();
      try {
        while (this.acc >= C.DT && n < C.MAX_STEPS) {
          this.combatStepMs = C.DT * 1000 / sc;
          this.combatStamp = ts - (this.acc - C.DT) * 1000 / sc;
          this.tick(C.DT);
          this.acc -= C.DT; n++;
          if (this.hitstopT > 0) { this.acc = 0; break; }
        }
      }
      catch (e) { console.error(e); this.acc = 0; }   // 單一步出錯不要讓整個遊戲凍住；錯誤照樣印出來給測試抓
      if (n) this.simMs = lerp(this.simMs || 0, performance.now() - t0, 0.1);
      this.actionDeltaTime = n * C.DT;
      if (n >= C.MAX_STEPS) this.acc = 0;
      if (n > 0 && this.hitstopT <= 0 && this.postSlowPending) {
        const ps = this.postSlowPending; this.postSlowPending = null;
        this.slowmo(ps.scale, ps.sec);
      }
    }
    this.cam.update(real); this.flow(real); this.training.frame(real);
    return n;
  }
  frame(ts) {
    const real = Math.min(0.1, Math.max(0, (ts - this.last) / 1000)); this.last = ts;
    this.frames++; this.fpsT += real; if (this.fpsT >= 0.5) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; }
    let n = 0;
    // V4.3 雙時鐘：unscaledDeltaTime＝真實時間（UI、鏡頭、輸入緩衝照走）；actionDeltaTime＝這一畫面動作實際前進的時間（頓幀中為 0）
    this.unscaledDeltaTime = real; this.actionDeltaTime = 0;
    // 手機直拿：遊戲先停住（畫面上有「請轉橫向」提示），手指狀態全部放開
    const portrait = this.pad.on && innerHeight > innerWidth && this.mode !== 'title' && this.mode !== 'result';
    if (portrait && !this.wasPortrait) { this.pad.releaseAll(); this.input.clear(); }
    this.wasPortrait = portrait;
    if (!this.paused && !portrait) n = this.advance(real, ts);
    this.stepsLast = n;
    if (this.pad.active && this.playMode !== 'watch') this.pad.frame(this.fighters[0]);
    const t1 = performance.now();
    try { this.renderer.draw(real); } catch (e) { console.error(e); }
    this.drawMs = lerp(this.drawMs || 0, performance.now() - t1, 0.1);
    this.quality.sample(real, (this.simMs || 0) + this.drawMs);
    this.statT -= real; if (this.statT <= 0) { this.statT = 0.25; this.updateDbg(); }
    requestAnimationFrame(t => this.frame(t));
  }
  flow(dt) {
    this.flowT += dt;
    if (this.mode === 'intro' && this.flowT >= 1.25) {
      this.mode = 'fight'; this.inputLock = false; this.flowT = 0; this.fx.showBanner('開打！', '戰勢 0・肉體格鬥 —— 先把力量打出來', '#ffd400', 0.9); this.sfx.hit(2);
    }
    if (this.mode === 'ko') {
      const lo = this.fighters.find(f => f.ko);
      if (this.playMode === 'attract') {   // 標題畫面背景：照舊換一場新的
        if (this.flowT > 3.4 && (!lo || (lo.onGround && !lo.launched) || this.flowT > 6)) this.newMatch('attract');
      } else if (this.flowT >= Critical.P().nextRoundSec) this.nextRound();   // V4.4 臨界擊潰：終結後 3 秒直接下一局（不進結算畫面）
    }
  }
  tick(dt) {
    this.updateCity(dt);
    this.input.stamp = this.combatStamp; this.input.step++; this.step++; this.input.prune(); this.time += dt;
    const QL = this.quality.L; this.fxBudgetD = Math.round(C.FX_BUDGET.DEBRIS * QL.deb); this.fxBudgetP = Math.round(C.FX_BUDGET.PARTICLES * QL.part);
    const [a, b] = this.fighters, watch = this.playMode === 'attract' || this.playMode === 'watch';
    a.ctrl = watch || this.dbg.auto ? this.ai[0] : this.human;
    b.ctrl = watch || this.dbg.ai || this.dbg.action ? this.ai[1] : this.playMode === 'practice' ? this.training : NULL_CTRL;   // 練習場：訓練假人（src/training/dummy.js）
    if (b.ctrl !== this.training) b.knockdownT = undefined;
    for (const f of this.fighters) if (f.ctrl instanceof AIController && !this.inputLock && this.mode !== 'ko' && this.mode !== 'result') f.ctrl.update(dt);
    if (b.ctrl === this.training && !this.inputLock && this.mode === 'fight') this.training.update(dt);
    for (const f of this.fighters) {
      f.previousHitbox = f.hitbox();
      f.previousHurtbox = f.hurtbox();
    }
    for (const f of this.fighters) f.update(dt);
    this.separate();
    if (this.mode !== 'result') {
      Combat.step(this, dt);
      RockCombat.update(this, dt);   // OVERDRIVE IMPACT：突刺預警、貼地尖岩、懸浮石、下砸震地
      const quakes = [];
      for (const f of this.fighters) {
        const m = f.move;
        if (!m || !f.hitbox()) continue;
        if (m.d.env && !m.envDone) f.envStrike();
        if (m.d.quake && !m.quakeDone && f.onGround) { m.quakeDone = true; quakes.push([f, m.charge]); }
      }
      for (const [f, charge] of quakes) this.quake(f, charge);
    }
    this.particles.update(dt, this); this.decals.update(dt); this.fx.update(dt);
    if (this.step % C.DESTRUCT.STRUCT_EVERY === 0) this.world.updateStructure();
    for (const f of this.fighters) { const t = f.tier; if (t > f.lastTier) this.tierUp(f, t); f.lastTier = t; }
  }
  // V4.4：換掉場景橋接（Track B 的實作）；7 個方法缺一個就不換，回傳缺的方法名單
  setWorldBridge(b) {
    const missing = V44.validateBridge(b);
    if (missing.length) { console.warn('[BTL] setWorldBridge：橋接缺方法，沿用原本的', missing); return missing; }
    this.worldBridge = b; return [];
  }
  clearLine(x, y, tx, ty) {
    const steps = Math.ceil(Math.hypot(tx - x, ty - y) / (C.CELL / 2));
    for (let i = 1; i <= steps; i++) {
      if (this.world.solidAt(lerp(x, tx, i / steps), lerp(y, ty, i / steps))) return false;
    }
    return true;
  }
  separate() {
    if (this.fighters.some(f => f.grabbedBy)) return;
    const [a, b] = this.fighters, w = this.world;
    for (const f of this.fighters) if (f.launched || f.state === 'ko' || f.state === 'chase' || f.state === 'knockdown') return;
    const dx = b.x - a.x, ov = C.F.W + 8 - Math.abs(dx);
    if (ov <= 0 || Math.abs(a.y - b.y) > C.F.H * 0.75) return;
    const d = dx === 0 ? a.facing : sgn(dx);
    const push = (f, s) => { const nx = f.x + s, ex = nx + sgn(s) * C.F.W / 2; if (w.solidAt(ex, f.y - 8) || w.solidAt(ex, f.y - C.F.H + 6)) return false; f.x = nx; return true; };
    if (!push(a, -d * ov / 2)) push(b, d * ov); else if (!push(b, d * ov / 2)) push(a, -d * ov / 2);
  }
  // tier／target 只給畫面用（CharacterRenderState.hitstopTier／hitstopJitter，src/character/render-state.js）；停多久跟以前一樣取較長的那個
  hitstop(t, tier = null, target = -1) {
    const s = Math.min(C.HITSTOP_MAX, t);
    if (s >= this.hitstopT) { this.hitstopSec = s; this.hitstopTier = tier; this.hitstopTarget = target; }
    this.hitstopT = Math.max(this.hitstopT, s);
    const frames = s * 60;
    const ps = typeof Juice !== 'undefined' ? Juice.postSlowFor(frames) : null;
    if (ps) this.postSlowPending = ps;
    const vac = typeof Juice !== 'undefined' ? Juice.vacuumFor(frames) : null;
    if (vac && this.sfx && this.sfx.vacuum) this.sfx.vacuum(vac.sec, vac.duckGain, Math.max(vac.sec, s));
  }
  slowmo(scale, dur) { if (this.slowT <= 0 || scale < this.slowScale) this.slowScale = scale; this.slowT = Math.max(this.slowT, dur); }
  tierUp(f, t) {
    f.aura = 1.2; this.sfx.power(t); this.fx.ring(f.x, f.y - 50, 10, 160, 0.5, TIER_COL[t] === '#ffffff' ? f.ch.color : TIER_COL[t], 6); this.fx.flashScreen(0.12, f.ch.color);
    for (let k = 0; k < 20; k++) { const ang = rnd(Math.PI * 2); this.particles.spawn(P.GLOW, f.x, f.y - 50, Math.cos(ang) * rnd(200, 500), Math.sin(ang) * rnd(200, 500), rnd(0.3, 0.6), rnd(6, 12), f.ch.color, { drag: 3 }); }
    if (this.mode !== 'fight' && this.mode !== 'title') return;
    const sub = t === 1 ? '可搬動更重的物件' : t === 2 ? '重擊可以打穿牆壁' : '高能量撞擊擴大破壞範圍';
    if (this.mode === 'fight') this.fx.showBanner(C.POWER.NAMES[t], sub, f.ch.color, 1.5);
  }
  onKO(att, def) {
    if (this.mode === 'ko' || this.mode === 'result') return;
    this.winner = att || def.opp; const wasTitle = this.mode === 'title';
    if (!wasTitle) { this.mode = 'ko'; this.flowT = 0; } else { this.mode = 'ko'; this.flowT = 0; }
    this.slowmo(0.22, 1.2); this.fx.impactFrame(def.x, def.y - 44, 0.22); this.cam.shake(1.3, 0, 0, 'charge');
    this.sfx.hit(4); this.sfx.rumble(1, 2);
    if (!wasTitle || this.showHud) this.fx.showBanner('K.O.', `${this.winner.ch.name} 擊倒 ${def.ch.name}`, this.winner.ch.color, 2.4);
  }
  cellHasFighter(c, r) {
    const box = { x: c * C.CELL, y: r * C.CELL, w: C.CELL, h: C.CELL };
    return this.fighters.some(f => overlap(box, f.body()));
  }
  onCellDestroyed(c, r, m, o) {
    const index = r * C.COLS + c;
    if (this.cityOriginal?.[index]) this.cityPending.set(index, this.time + C.CITY.REGEN_WAIT);

    const i = r * C.COLS + c;
    const x = (c + 0.5) * C.CELL, y = (r + 0.5) * C.CELL;
    if (o.src && o.src.stats) o.src.stats.destroyed++;
    if (this.fxBudgetD > 0 && (m === M.CONCRETE || m === M.BRICK || m === M.STEEL) && hash(i) < 0.075) {
      this.fxBudgetD--;
      const size = 14 + hash(i + 77) * 38;
      this.debris.interactable({ x, y, w: size, h: size * 0.72, mat: m, vx: o.dirX ? o.dirX * 160 : rnd(-140, 140), vy: -220 });
    }
    let vx, vy;
    if (o.fromX !== undefined) {
      const dx = x - o.fromX, dy = y - o.fromY, d = Math.hypot(dx, dy) || 1, s = clamp((o.power || 300) * 1.6, 160, 950) * rnd(0.6, 1.1);
      vx = dx / d * s; vy = dy / d * s - rnd(60, 200); if (o.implode) { vx *= -0.5; vy *= -0.5; }
    } else { vx = (o.dirX || 0) * rnd(200, 650) + rnd(-140, 140); vy = (o.dirY || 0) * rnd(150, 420) - rnd(80, 320); }
    if (m === M.GLASS) { this.sfx.glass(); if (this.fxBudgetP > 0) { this.fxBudgetP -= 4; for (let k = 0; k < 4; k++) this.particles.spawn(P.GLASS, x + rnd(-6, 6), y + rnd(-6, 6), vx * rnd(0.4, 1) + rnd(-80, 80), vy * rnd(0.4, 1), rnd(0.8, 1.6), rnd(2, 4), '#bfe3ff'); } return; }
    if (this.fxBudgetD > 0) { this.fxBudgetD--; this.debris.spawn({ kind: 2, x, y, w: rnd(6, 13), h: rnd(5, 11), mat: m === M.RUBBLE ? (this.world.sub[r * C.COLS + c] || M.CONCRETE) : m, col: m === M.RUBBLE ? MATS[M.RUBBLE].deb : undefined, vx, vy, owner: o.src || null, life: rnd(1.4, 3) }); }
    if (this.fxBudgetP > 0) {
      this.fxBudgetP -= 3;
      this.particles.spawn(P.DUST, x, y, vx * 0.15, vy * 0.15 - 20, rnd(0.6, 1.3), 8, '#6e6862', { s2: 30, drag: 1.5 });
      for (let k = 0; k < 2; k++) this.particles.spawn(P.ROCK, x, y, vx * rnd(0.5, 1.2) + rnd(-60, 60), vy * rnd(0.5, 1.2), rnd(0.5, 1.1), rnd(1.5, 3.5), MATS[m] ? MATS[m].deb : '#777');
    }
    this.sfx.crack(0.35); if (m === M.GRATE || m === M.STEEL) this.sfx.metal();
  }
  onCellCracked(i, m, st, o) {
    if (st >= 2 && this.fxBudgetP > 0 && Math.random() < 0.5) { this.fxBudgetP--; const x = (i % C.COLS + 0.5) * C.CELL, y = ((i / C.COLS | 0) + 0.5) * C.CELL; this.particles.spawn(P.ROCK, x, y, rnd(-80, 80), rnd(-120, 0), 0.6, 2, MATS[m].deb); }
    if (Math.random() < 0.15) this.sfx.crack(0.15);
  }
  onCollapse(b, k, n, topple) {
    const x = (b.c0 + b.c1 + 1) / 2 * C.CELL, y = C.GROUND * C.CELL;
    this.sfx.rumble(1, 2.6); this.sfx.crack(1); this.sfx.hit(3); this.cam.shake(1.1, topple, 1, 'collapse');
    this.fx.text(x, (b.top + 79) / 2 * C.CELL - 40, 'ゴゴゴゴ！！', 70, '#ffffff', 1.4, { rot: -0.1 * topple, vy: -6 });
    if (this.mode === 'fight') this.fx.warning(`建築倒塌（${n} 塊結構）`, 1.6);
    for (let i = 0; i < 40; i++) this.particles.spawn(P.SMOKE, rnd(b.c0, b.c1 + 1) * C.CELL, y - rnd(0, (79 - b.top) * C.CELL * 0.6), rnd(-120, 120), rnd(-120, -20), rnd(1.8, 3.4), 30, '#3a3532', { s2: 120, drag: 0.8 });
    if (!this.collapsedOnce) { this.collapsedOnce = true; this.slowmo(0.5, 0.5); }
  }
  onDebrisLand(d, vy) {
    if (this.fxBudgetP > 0) { this.fxBudgetP -= 2; this.particles.spawn(P.DUST, d.x, d.y + d.h / 2, rnd(-60, 60), -30, rnd(0.6, 1.2), 10, '#6a645e', { s2: 36 }); }
    const sz = d.w * d.h; if (sz >= 512 && vy > 600) { this.cam.shake(Math.min(0.35, sz / 4000)); this.sfx.crack(0.5); }
  }
  dustFX(x, y, n, s = 0.5, dir = 0) { for (let k = 0; k < n; k++) this.particles.spawn(P.DUST, x + rnd(-10, 10), y - 3, (dir || rnd(-1, 1)) * rnd(40, 200) * s * 2, rnd(-60, -10), rnd(0.4, 0.9), 6, '#6b655f', { s2: 18 + s * 20, drag: 2 }); }
  crashFX(f, x, y, sp, dx, dy, destroyed) {
    const p = clamp((sp - 400) / 2600, 0, 1), col = f.kbFrom ? f.kbFrom.ch.color : '#ffffff'; this.lastEnvTier = f.kbTier;
    if (this.fxBudgetP > 0) { this.fxBudgetP -= 6; for (let k = 0; k < 6; k++) this.particles.spawn(P.SPARK, x, y, dx * rnd(200, 800) + rnd(-300, 300), dy * rnd(200, 800) + rnd(-300, 200), rnd(0.1, 0.3), 2, k % 2 ? '#ffffff' : '#ffd27a'); }
    if (f.impactCd > 0) return; f.impactCd = 0.08;
    this.sfx.crack(0.4 + p * 0.6); if (destroyed) { this.sfx.hit(1 + p * 2.5); if (this.sfx.wallBreak) this.sfx.wallBreak(0.45 + p * 0.55); }
    this.cam.shake(0.2 + p * 0.7, dx, dy, destroyed ? 'collapse' : Juice.wallKind(sp)); this.hitstop(destroyed ? 0.025 + p * 0.05 : 0.02);
    this.decals.radial(x, y, 40 + p * 120, { glow: f.kbTier >= 2 ? col : null });
    this.fx.ring(x, y, 6, 50 + p * 120, 0.28, '#ffffff', 3 + p * 4, { squash: dx ? 1.6 : 0.4 });
    if (p > 0.25) this.fx.text(x, y - 30, p > 0.6 ? 'ドゴォッ！' : 'ドンッ', 30 + p * 40, '#ffffff', 0.6);
    if (destroyed && sp >= OI_CONFIG.speedLines.pierceSpeed) this.fx.speed(f.x, f.y - 44, 0.18 + p * 0.2, 1 + p * 2);   // 速度線只給「≥ 1800 px/s 轟穿建築」（原本每次撞牆都畫）
    if (destroyed >= 2 && this.fxBudgetD > 0) { this.fxBudgetD--; this.debris.spawn({ kind: 1, x: x + dx * 20, y: y + dy * 20, w: 32, h: 16, mat: this.world.matAt(x - dx * 18, y - dy * 18) || M.CONCRETE, vx: dx * sp * 0.4 + rnd(-80, 80), vy: dy * sp * 0.4 - rnd(100, 300), tier: f.kbTier, owner: f.kbFrom, life: 7 }); }
  }
  splatFX(f, x, y, sp, dx, dy) {
    const p = clamp((sp - 500) / 2500, 0, 1), col = f.kbFrom ? f.kbFrom.ch.color : '#ffffff';
    this.sfx.hit(1 + p * 2.5); this.sfx.crack(0.5 + p * 0.5);
    this.cam.shake(0.35 + p * 0.8, dx, dy, Juice.wallKind(sp)); this.hitstop(0.05 + p * 0.06);
    this.decals.radial(x, y, 50 + p * 140, { glow: f.kbTier >= 2 ? col : null, w: 3 + p * 2 });
    this.fx.ring(x, y, 8, 70 + p * 140, 0.3, '#ffffff', 4 + p * 4, { squash: dx ? 1.8 : 0.35 });
    this.fx.text(x - dx * 30, y - 40, p > 0.5 ? 'ドォォン！！' : 'ドッ！', 34 + p * 40, '#ffffff', 0.7);
    if (p > 0.55) this.fx.impactFrame(x, y, 0.07);
    for (let k = 0; k < 10 + p * 20; k++) this.particles.spawn(P.ROCK, x, y, -dx * rnd(100, 500) + rnd(-200, 200), -dy * rnd(100, 500) + rnd(-300, 100), rnd(0.5, 1.2), rnd(2, 5), '#77716b');
    this.dustFX(x, y + 20, 6, 0.8);
  }
  skimFX(f) {
    const d = sgn(f.vx);
    this.decals.skid(f.x, f.y, Math.min(90, Math.abs(f.vx) * 0.04), d); this.dustFX(f.x, f.y, 4, 0.7, -d);
    for (let k = 0; k < 6; k++) this.particles.spawn(P.SPARK, f.x, f.y - 2, -d * rnd(150, 600), -rnd(50, 300), rnd(0.1, 0.25), 2, '#ffd9a0');
    if (f.impactCd <= 0) { f.impactCd = 0.06; this.sfx.crack(0.4); this.cam.shake(0.2, 0, 1); }
  }
  groundHitFX(f, sp) {
    const p = clamp((sp - 300) / 2200, 0, 1), x = f.x, y = f.y, tier = f.kbTier, col = f.kbFrom ? f.kbFrom.ch.color : null; this.lastEnvTier = tier;
    this.sfx.hit(1 + p * 2.6); this.cam.shake(0.2 + p * 0.9, 0, 1, Juice.wallKind(sp)); this.hitstop(0.03 + p * 0.06);
    this.dustFX(x, y, 8 + p * 10, 0.5 + p);
    if (sp > C.DESTRUCT.CRACK_VY) this.decals.groundCrack(x, y, clamp(0.15 + p * 0.55 + tier * 0.1, 0.1, 1), tier >= 2 ? col : null);
    if (sp > C.DESTRUCT.CRATER_VY) {
      this.world.crater(x, y, sp, tier, { mark: f.mark > 0, src: f.kbFrom });
      this.fx.ring(x, y, 10, 70 + p * 200, 0.4, '#ffffff', 4 + p * 4, { squash: 0.22 });
      this.props.impactCircle(x, y - 20, 90 + p * 160, sp * 0.7, tier, f.kbFrom);
      if (p > 0.5) this.fx.impactFrame(x, y - 30, 0.08);
      this.fx.text(x, y - 60, p > 0.6 ? 'ドォォォン！！' : 'ドスン！', 34 + p * 40, '#ffffff', 0.7, { rot: 0 });
      for (let k = 0; k < 8 + p * 22; k++) this.particles.spawn(P.ROCK, x + rnd(-30, 30), y - 4, rnd(-400, 400), -rnd(200, 600 + p * 700), rnd(0.6, 1.4), rnd(2, 6), '#5f5a55');
    }
  }
  envStrike(f, hx, hy, d, charge, level = 0) {
    // 物理參數表：結構破壞倍率 M_dmg(u)＝1＋3.5·u^2.2（前期克制、滿蓄 4.5×），u＝蓄力進度
    const tier = Math.max(f.tier, Math.floor(charge * 4)), coll = d.id === 'collapse', power = d.env * Weight.structMult(level) * C.DESTRUCT.TIER[tier];
    const rad = 16 + charge * 26 + tier * 9 + (coll ? 24 : 0);
    const n = this.world.damageCircle(hx, hy, rad, power, tier, { fromX: f.x - f.facing * 30, fromY: f.y - 50, dirX: f.facing, mark: d.mark, src: f, power });
    this.props.impactCircle(hx, hy, rad + 24, power * 3, tier, f); this.lastEnvTier = tier;
    this.decals.radial(hx, hy, rad * 1.6 + 24, { glow: tier >= 2 ? f.ch.color : null });
    if (coll) this.decals.radial(hx, hy, 110, { space: true });
    this.sfx.crack(0.4 + charge * 0.5); if (n) this.sfx.hit(1 + Math.min(2, n / 6));
    this.cam.shake(0.15 + charge * 0.4 + (n ? 0.2 : 0), f.facing, 0, charge > 0 ? 'charge' : null); this.hitstop(0.02 + charge * 0.04);
    for (let k = 0; k < 8; k++) this.particles.spawn(P.SPARK, hx, hy, -f.facing * rnd(100, 500), rnd(-300, 200), rnd(0.1, 0.3), 2, '#ffe2a0');
  }
  quake(f, charge) {
    const tier = Math.max(f.tier, Math.floor(charge * 4)), x = f.x + f.facing * 30, y = f.y, R = 150 + charge * 160 + tier * 30, o = f.opp;
    this.decals.groundCrack(x, y, clamp(0.3 + charge * 0.5 + tier * 0.1, 0, 1), tier >= 2 ? f.ch.color : null);
    if (tier >= 1) this.world.damageCircle(x, y + 10, 22 + charge * 30 + tier * 10, (120 + charge * 220) * C.DESTRUCT.TIER[tier], tier, { fromX: x, fromY: y - 40, dirY: -1, src: f });
    this.fx.ring(x, y, 10, R, 0.4, '#ffffff', 5, { squash: 0.18 }); this.fx.ring(x, y, 10, R * 0.7, 0.35, f.ch.color, 4, { squash: 0.18 });
    for (const dir of [-1, 1]) this.dustFX(x + dir * 20, y, 8, 0.6 + charge, dir);
    this.cam.shake(0.4 + charge * 0.5, 0, 1, charge > 0 ? 'charge' : null); this.sfx.hit(2); this.sfx.rumble(0.4 + charge * 0.4, 0.8); this.props.impactCircle(x, y, R, 600 + charge * 600, tier, f);
    if (o.onGround && Math.abs(o.x - x) < R && Math.abs(o.y - y) < 40 && !(f.move && f.move.hitSet.has(o)) && o.state !== 'ko') {
      if (f.move) f.move.hitSet.add(o);
      Combat.applyHit(this, f, o, { dmg: 30 + charge * 60, kb: 620 + charge * 320, kbg: 0.2, dirX: sgn(o.x - x) * 0.3, dirY: -1, hs: 0.05, grade: 1, guard: 12, gain: 1.2, ki: 2, px: o.x, py: o.y - 10 });
    }
  }
  chargeFX(f, level, dt) {
    f.chargePulse = (f.chargePulse || 0) - dt;
    if (f.chargePulse <= 0) {
      f.chargePulse = 0.2;
      const pressure = level * level * (0.2 + f.power / 100), radius = 50 + pressure * 180;
      const tier = f.tier >= 3 && level > 0.75 ? 3 : f.tier >= 1 && level > 0.5 ? 1 : 0;
      this.world.damageCircle(f.x, f.y + 8, radius, pressure * 15, tier, { src: f, fromX: f.x, fromY: f.y, power: pressure * 180 });
      this.fx.distort(f.x, f.y - 45, radius * 0.5, 0.2);
      this.cam.shake(pressure * 0.12, 0, 1);
      this.sfx.rumble(pressure * 0.3, 0.25);
      const o = f.opp, distance = Math.hypot(o.x - f.x, o.y - f.y);
      if (distance < radius && Math.abs(o.vx) < C.F.RUN && !o.launched) o.vx += sgn(o.x - f.x) * pressure * 18;
    }
    f.chargeSoundT -= dt; if (f.chargeSoundT <= 0) { f.chargeSoundT = 0.1; this.sfx.charge(Math.min(1, level)); }
    const cx = f.x, cy = f.y - 50;
    if (Math.random() < dt * (18 + level * 40)) { const a = rnd(Math.PI * 2), r = rnd(55, 95); this.particles.spawn(P.GLOW, cx + Math.cos(a) * r, cy + Math.sin(a) * r, -Math.cos(a) * r * 4, -Math.sin(a) * r * 4, 0.24, rnd(4, 8), f.ch.color); }
    if (level > 0.18 && Math.random() < dt * (6 + f.tier * 5)) {
      const x = f.x + rnd(-80, 80), sy = this.world.surfaceY(x, f.y - 30);
      if (Math.abs(sy - f.y) < 40) this.particles.spawn(P.FLOAT, x, sy - 2, 0, -rnd(60, 160), 2.4, rnd(2, 5), '#6b655f', { own: f, hy: f.y - rnd(20, 110 + f.tier * 30) });
    }
    if (level > 0.8 && Math.random() < dt * 9) { const a = rnd(Math.PI * 2); this.fx.bolt(cx, cy, cx + Math.cos(a) * rnd(40, 80), cy + Math.sin(a) * rnd(40, 90), 0.1, f.ch.color, 1.4); this.sfx.zap(); }
    if (f.onGround && level > 0.23 && Math.random() < dt * level * 1.7) {
      this.decals.groundCrack(f.x, f.y, level * 0.65, f.tier >= 2 ? f.ch.color : null);
    }
    if (Math.random() < dt * (3 + 9 * level)) this.dustFX(f.x, f.y, 1, 0.4 + level * 0.3);
  }
  hitFX(att, def, px, py, grade, kb, dx, dy, counter, h) {
    const p = clamp(kb / 3200, 0, 1), col = att ? att.ch.color : '#ffffff', tier = h.tier || 0;
    if (grade >= 2) this.sfx.rumble(clamp(kb / 3200, 0.2, 1), 0.24);
    if (h.impact > 0) this.sfx.rumble(h.impact, 0.10 + h.impact * 0.14);
    this.sfx.hit(Math.min(4, grade + (counter ? 1 : 0) + (kb > 2500 ? 1 : 0)));
    this.cam.shake(0.16 + grade * 0.16 + p * 0.45, dx, dy, h.chargeMove || h.finisher ? 'charge' : null); this.cam.punch = Math.max(this.cam.punch, grade * 0.35 + p);
    if (this.cam.kick) this.cam.kick(dx, dy, 0.35 + grade * 0.25 + p * 0.5);
    const hsFrames = (this.hitstopSec || 0) * 60;
    const mz = typeof Juice !== 'undefined' ? Juice.microZoomFor(hsFrames, !!(h.heavy || h.chargeMove || h.finisher || grade >= 2)) : null;
    if (mz && this.cam.microZoom) this.cam.microZoom(mz.amount, mz.sec);
    const nS = 6 + grade * 7;
    for (let k = 0; k < nS; k++) { const a = Math.atan2(dy, dx) + rnd(-0.7, 0.7), s = rnd(300, 900 + grade * 300); this.particles.spawn(P.SPARK, px, py, Math.cos(a) * s, Math.sin(a) * s, rnd(0.08, 0.22 + grade * 0.04), 1.5 + grade * 0.5, k % 3 ? '#ffffff' : col); }
    this.fx.ring(px, py, 6, 34 + grade * 26 + p * 70, 0.2, '#ffffff', 3 + grade);
    this.fx.ring(px, py, 10, 60 + grade * 40, 0.24, col, 4 + grade, { fan: 0.7, ang: Math.atan2(dy, dx), squash: 0.6 });
    if (grade >= 2) this.fx.distort(px, py, 60 + grade * 24, 0.25);
    const linesOK = h.overdrive || (h.chargeMove && (h.level || 0) >= OI_CONFIG.speedLines.chargeLevel);   // OVERDRIVE IMPACT：速度線只給蓄力 ≥ 75% 的揮擊（原本 grade ≥ 2 的普通重擊、踢、上勾都畫）
    if (linesOK) this.fx.speed(px, py, 0.16 + grade * 0.08, Math.max(grade, h.overdrive ? 3 : 2));
    const imp = typeof Juice !== 'undefined' ? Juice.impactFrameFor(hsFrames) : null;
    if (imp) { this.fx.impactFrame(px, py, imp.dur); if (linesOK) this.fx.speed(px, py, 0.22 + imp.dur, imp.power); }   // O4 衝擊幀照留；速度線仍走白名單
    else if (grade >= 3 || kb > 2600 || (counter && grade >= 2)) this.fx.impactFrame(px, py, 0.06 + grade * 0.02);
    if (grade >= 4) this.fx.flashScreen(0.3, col);
    const ono = ['バシッ', 'ドッ', 'ドゴォッ', 'ドォォン', 'バゴォォン！！'][Math.min(4, grade)];
    this.fx.text(px + rnd(-20, 20), py - 30 - grade * 6, ono, 20 + grade * 11 + p * 16, grade >= 3 ? col : '#ffffff', 0.5 + grade * 0.08);
    if (counter) this.fx.text(px, py - 74, 'ビキッ！！', 22, '#ffd400', 0.6, { rot: -0.08 });
    if (tier >= 1 && grade >= 1) for (let k = 0; k < grade + tier - 1; k++) { const a = rnd(Math.PI * 2), r = rnd(40, 100 + tier * 30); this.fx.bolt(px, py, px + Math.cos(a) * r, py + Math.sin(a) * r, 0.12, col, 1.6); }
    if (h.mark) { this.decals.radial(px, py, 80, { space: true }); this.fx.text(px, py - 100, 'バキィッ！！', 40, col, 0.8, { rot: -0.1 }); }
    if (kb > 2400 && !def.ko) this.slowmo(0.72, 0.10);
  }
  blockFX(def, px, py, kb, h) {
    const p = clamp(kb / 2600, 0, 1);
    this.sfx.block(0.3 + p * 0.7); this.hitstop(0.035 + p * 0.05); this.cam.shake(0.12 + p * 0.4, -def.facing, 0);
    for (let k = 0; k < 6 + p * 12; k++) this.particles.spawn(P.SPARK, px, py, def.facing * rnd(100, 500), rnd(-300, 300), rnd(0.1, 0.25), 2, k % 2 ? '#bfe3ff' : '#ffffff');
    this.fx.ring(px, py, 6, 36 + p * 50, 0.2, '#bfe3ff', 3, { fan: 1.1, ang: def.facing > 0 ? Math.PI : 0, squash: 1.3 });
    if (kb > 800) this.fx.text(px, py - 50, 'ガッ', 28, '#bfe3ff', 0.45);
  }
  parryFX(def, att, px, py) {
    this.sfx.parry(); this.cam.shake(0.3);   // 彈反的頓幀與慢動作在 Combat.parry（第一版數值）
    this.fx.ring(px, py, 8, 120, 0.3, '#ffffff', 5); this.fx.ring(px, py, 8, 80, 0.25, '#7ff3ff', 4); this.fx.flashScreen(0.14, '#e8fbff');
    this.fx.text(px, py - 70, 'キィィン！！', 36, '#7ff3ff', 0.8, { rot: -0.06 });
    for (let k = 0; k < 16; k++) { const a = rnd(Math.PI * 2); this.particles.spawn(P.SPARK, px, py, Math.cos(a) * rnd(300, 800), Math.sin(a) * rnd(300, 800), rnd(0.15, 0.3), 2, '#ffffff'); }
  }
  rushClashFX(x, y, a, b) {
    const first = this.time - this.lastRushClash > 0.42;
    this.lastRushClash = this.time;
    this.hitstop(first ? 0.018 : 0.008);
    this.sfx.clash(first ? 0.9 : 0.62);
    this.sfx.metal();
    this.cam.shake(first ? 0.32 : 0.19);
    this.fx.ring(x, y, 6, first ? 108 : 74, 0.23, '#fff1c8', 3);
    this.fx.ring(x, y, 8, 66, 0.18, a.ch.color2, 3, { fan: 1.05, ang: Math.PI });
    this.fx.ring(x, y, 8, 66, 0.18, b.ch.color2, 3, { fan: 1.05, ang: 0 });
    this.fx.bolt(x - 43, y + 37, x + 43, y - 37, 0.14, a.ch.color2, 4);
    this.fx.bolt(x - 40, y - 33, x + 40, y + 33, 0.14, b.ch.color2, 4);
    if (first) {
      this.fx.text(x, y - 64, 'ガガッ！', 36, '#fff3d4', 0.47, { rot: -0.08 });
      if (!this.settings.reduceFlash) this.fx.impactFrame(x, y, 0.043);
    }
    for (let k = 0; k < 16; k++) {
      const angle = k * Math.PI / 8 + rnd(-0.2, 0.2), speed = rnd(290, 780);
      this.particles.spawn(P.SPARK, x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, rnd(0.11, 0.26), k % 3 ? 2 : 3.6, k % 2 ? '#fff8e9' : '#ffc055');
    }
  }
  clashFX(x, y, s, a, b, big, win) {
    const t = Math.max(a.tier, b.tier);
    this.hitstop(big ? 0.085 : 0.045); this.fx.impactFrame(x, y, big ? 0.15 : 0.09); this.fx.flashScreen(big ? 0.3 : 0.18, '#ffffff'); this.sfx.clash(s / 3);
    this.cam.shake(big ? 1.1 : 0.6); this.cam.punch = 1.4; this.slowmo(0.7, big ? 0.12 : 0.06);
    this.fx.ring(x, y, 10, big ? 300 : 160, 0.4, '#ffffff', 6); this.fx.ring(x, y, 10, big ? 220 : 120, 0.35, a.ch.color, 5, { fan: 1.3, ang: Math.PI }); this.fx.ring(x, y, 10, big ? 220 : 120, 0.35, b.ch.color, 5, { fan: 1.3, ang: 0 });
    for (let k = 0; k < 4; k++) { this.fx.bolt(x, y, x + rnd(-160, 160), y + rnd(-120, 120), 0.2, a.ch.color, 2); this.fx.bolt(x, y, x + rnd(-160, 160), y + rnd(-120, 120), 0.2, b.ch.color, 2); }
    for (let k = 0; k < 40; k++) { const ang = rnd(Math.PI * 2), sp = rnd(300, 1200); this.particles.spawn(P.SPARK, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, rnd(0.1, 0.35), 2, k % 2 ? a.ch.color : b.ch.color); }
    this.fx.text(x, y - 90, big ? 'ドガァァン！！' : 'ガキンッ！', big ? 58 : 40, '#ffffff', 0.9, { rot: -0.05 }); this.fx.distort(x, y, big ? 180 : 110, 0.35);
    if (win) this.fx.text(win.x, win.y - 130, 'ズドン！', 24, win.ch.color, 0.7, { rot: 0 });
    if (big || t >= 1) {
      this.lastEnvTier = t;
      this.world.damageCircle(x, y, 40 + t * 14 + Math.min(80, s * 4), clamp(s * 17, 55, 480) * C.DESTRUCT.TIER[t], t, { fromX: x, fromY: y, src: null, power: 400 });
      const gy = this.world.surfaceY(x, y); if (gy - y < 140) this.decals.groundCrack(x, gy, clamp(0.3 + t * 0.15 + (big ? 0.3 : 0), 0, 1), t >= 2 ? '#ffffff' : null);
      this.props.impactCircle(x, y, big ? 210 : 140, big ? 700 : 420, t, null);
      for (const d of this.debris.a) if (d.on && !d.carrier) { d.sleep = false; const dx = d.x - x, dy = d.y - y, dd = Math.hypot(dx, dy); if (dd < 360 && dd > 1) { d.vx += dx / dd * 900; d.vy += dy / dd * 900 - 200; } }
    }
  }

  // ---------------- 介面與 Debug ----------------
  bindUI() {
    const g = this;
    document.querySelectorAll('.char').forEach(btn => btn.addEventListener('click', () => {
      g.p1Char = btn.dataset.char; g.sfx.unlock(); g.sfx.ui();
      document.querySelectorAll('.char').forEach(b => { b.classList.toggle('sel', b === btn); b.setAttribute('aria-checked', b === btn ? 'true' : 'false'); });
    }));
    document.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => g.start(btn.dataset.mode)));
    document.querySelectorAll('.char canvas').forEach(cv => g.renderer.portrait(cv, cv.parentElement.dataset.char));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => document.querySelectorAll('.char canvas').forEach(cv => g.renderer.portrait(cv, cv.parentElement.dataset.char)));
    $('#pResume').onclick = () => g.setPause(false);
    $('#pRestart').onclick = () => { g.setPause(false); g.start(g.playMode === 'attract' ? 'vs' : g.playMode); };
    $('#pTitle').onclick = () => g.toTitle();
    $('#rAgain').onclick = () => g.start(g.playMode === 'attract' ? 'vs' : g.playMode);
    $('#rTitle').onclick = () => g.toTitle();
    const setFlash = v => { g.settings.reduceFlash = v; $('#optFlash').checked = v; $('#dFlash').checked = v; g.saveSettings(); };
    const setShake = v => { g.settings.shake = v; $('#optShake').value = $('#dShake').value = Math.round(v * 100); g.saveSettings(); };
    $('#optFlash').onchange = e => setFlash(e.target.checked); $('#dFlash').onchange = e => setFlash(e.target.checked);
    $('#optShake').oninput = e => setShake(e.target.value / 100); $('#dShake').oninput = e => setShake(e.target.value / 100);
    $('#optVol').oninput = e => { g.settings.vol = e.target.value / 100; g.sfx.setVol(g.settings.vol); g.saveSettings(); };
    const labels = { left: '左移', right: '右移', up: '向上', down: '向下', jump: '跳躍', light: '快攻',
      heavy: '重擊', block: '防禦', dash: '高速移動', object: '抓取／投擲', summon: '召喚建築' };
    const action = $('#bindAction'), status = $('#bindStatus');
    for (const [value, label] of Object.entries(labels)) action.add(new Option(label, value));
    const showKeys = () => { status.textContent = Object.keys(g.input.bindings).filter(k => g.input.bindings[k] === action.value).join(' / '); };
    action.onchange = showKeys; showKeys();
    $('#bindKey').onclick = () => { g.waitingKey = true; status.textContent = '請按新按鍵（Esc 取消）'; };
    $('#dSlow').onchange = e => { g.dbg.slow = e.target.checked; };
    $('#dAction').onchange = e => { g.dbg.action = e.target.value; g.ai[1].reset(); g.canvas.focus(); };
    $('#dFighters').onclick = () => {
      for (const f of g.fighters) { f.dropObject(); f.reset(f.idx === 0 ? 2880 : 3200, f.idx === 0 ? 1 : -1); }
      for (const ai of g.ai) ai.reset();
      g.canvas.focus();
    };
    $('#dObject').onclick = () => {
      const f = g.fighters[0];
      g.debris.interactable({ x: f.x + f.facing * 43, y: f.y - 30, w: 17, h: 17, mat: M.BRICK });
      g.canvas.focus();
    };
    $('#optVibe').onchange = e => { g.settings.vibe = e.target.checked; g.saveSettings(); };
    $('#optQuality').onchange = e => g.quality.setMode(e.target.value);
    $('#bPause').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); g.setPause(true); });   // 觸控層擋掉了 click，改用 pointerdown
    $('#pDbg').onclick = () => { const d = $('#dbg'); d.classList.toggle('on'); d.classList.remove('closed'); g.setPause(false); };
    $('#dFlash').checked = g.settings.reduceFlash; $('#dShake').value = Math.round(g.settings.shake * 100);
    $('#dbgTab').onclick = () => { const d = $('#dbg'); d.classList.toggle('closed'); $('#dbgTab').textContent = d.classList.contains('closed') ? 'DEBUG ▸' : 'DEBUG ▾'; g.canvas.focus(); };
    for (const [id, key] of [['dAi', 'ai'], ['dAggro', 'aggro'], ['dAuto', 'auto'], ['dHp', 'infHp'], ['dHit', 'hit'], ['dPhys', 'phys']]) {
      $('#' + id).checked = g.dbg[key]; $('#' + id).onchange = e => { g.dbg[key] = e.target.checked; g.canvas.focus(); };
    }
    $('#dMatch').value = g.matchMode || V44.MATCH_MODE.CRITICAL; $('#dMatch').onchange = e => { g.matchMode = e.target.value; g.canvas.focus(); };   // V4.4 比賽規則即時切換
    $('#dAiMode').value = g.dbg.aiMode; $('#dAiMode').onchange = e => { g.dbg.aiMode = e.target.value; for (const ai of g.ai) ai.reset(); g.canvas.focus(); };   // V4.4 AI 模式即時切換
    $('#dPow1').oninput = e => { g.fighters[0].power = +e.target.value; }; $('#dPow2').oninput = e => { g.fighters[1].power = +e.target.value; };
    $('#dClash').onclick = () => { g.debugClash(); g.canvas.focus(); };
    $('#dRush').onclick = () => { g.debugClash('jab'); g.canvas.focus(); };
    $('#dBuild').onclick = () => { g.debugBuilding(); g.canvas.focus(); };
    $('#dReset').onclick = () => { g.newMatch(g.playMode === 'attract' ? 'vs' : g.playMode); g.canvas.focus(); };
    $('#dSwap').onclick = () => { g.p1Char = g.p1Char === 'A' ? 'B' : 'A'; document.querySelectorAll('.char').forEach(b => { b.classList.toggle('sel', b.dataset.char === g.p1Char); b.setAttribute('aria-checked', b.dataset.char === g.p1Char ? 'true' : 'false'); }); g.newMatch(g.playMode === 'attract' ? 'vs' : g.playMode); g.canvas.focus(); };
    // 第一次摸到螢幕就切成觸控介面（筆電觸控螢幕也適用）
    addEventListener('pointerdown', e => {
      g.sfx.unlock();
      if (e.pointerType === 'touch' && !g.pad.on) { g.pad.enable(); if (['intro', 'fight', 'ko'].includes(g.mode) && !g.paused) g.pad.show(true, g.playMode === 'watch'); g.renderer.resize(); }
    }, true);
    const autoPause = () => { if (g.mode === 'fight' && !g.paused && g.playMode !== 'watch') g.setPause(true); };
    addEventListener('blur', autoPause); document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
    this.input.hooks.push(e => {
      g.sfx.unlock();
      if (g.waitingKey) {
        e.preventDefault();
        if (e.repeat) return false;
        g.waitingKey = false;
        if (!['Escape', 'Backquote', 'KeyH', 'Tab', 'Enter'].includes(e.code)) {
          const bindings = g.input.bindings, previous = Object.keys(bindings).find(k => bindings[k] === action.value);
          const displaced = bindings[e.code];
          if (previous && previous !== e.code) bindings[previous] = displaced || null;
          bindings[e.code] = action.value; g.settings.bindings = { ...bindings }; g.saveSettings();
        }
        showKeys(); return false;
      }
      if (g.paused && e.code !== 'Escape') return false;
      const inField = e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range';
      if (e.code === 'Escape') {
        if (!$('#pause').hidden) g.setPause(false); else if (['intro', 'fight', 'ko'].includes(g.mode)) g.setPause(true);
        e.preventDefault(); return false;
      }
      // 練習場訓練假人：Tab／Y／R／T（沒被改鍵綁走的時候）
      if (!inField && !e.repeat && !g.input.bindings[e.code] && g.training.key(e.code)) { e.preventDefault(); return false; }
      if (e.code === 'Backquote' && !$('#dbg').hidden) { $('#dbgTab').click(); e.preventDefault(); return false; }
      if (e.code === 'KeyH' && g.showHud && !g.paused) { const h = $('#hint'); h.hidden = false; h.classList.toggle('fade'); return false; }
      if (e.code === 'Enter' && !inField) {
        if (!$('#result').hidden) { e.preventDefault(); g.start(g.playMode); return false; }
        if (!$('#title').hidden && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); g.start('vs'); return false; }
      }
      return true;
    });
  }
  debugClash(move = 'heavy') {
    if (!['fight', 'ko'].includes(this.mode)) return;
    const w = this.world, [a, b] = this.fighters, cx = clamp((a.x + b.x) / 2, 2700, 3300);
    const halfGap = move === 'jab' ? 42 : 82;
    for (const [f, s] of [[a, -1], [b, 1]]) {
      f.dropObject();
      Object.assign(f, { x: cx + s * halfGap, vx: 0, vy: 0, launched: false, hitstun: 0, invuln: 0, combo: 0, onGround: true, facing: -s, c: NULL_CTRL, move: null });
      f.y = w.surfaceY(f.x, w.groundY - 300); f.setState('idle', 'force');
    }
    for (const ai of this.ai) ai.reset();
    const charge = move === 'jab' ? 0 : 0.55;
    a.startMove(move, { charge }); b.startMove(move, { charge });
    this.fx.text(cx, a.y - 150, move === 'jab' ? '拼拳測試' : '重擊對轟測試', 22, '#ffd400', 1, { rot: 0 });
  }
  debugBuilding() {
    if (!['fight', 'ko'].includes(this.mode)) return;
    const w = this.world, f = this.fighters[1], att = this.fighters[0];
    const walls = [155.5 * 16, 224.5 * 16], wx = Math.abs(f.x - walls[0]) < Math.abs(f.x - walls[1]) ? walls[0] : walls[1], dir = wx < f.x ? -1 : 1;
    f.x = wx - dir * 150; f.y = w.surfaceY(f.x, w.groundY - 200); f.ko = false; if (f.hp <= 0) f.hp = 1;
    Object.assign(f, { vx: dir * 3400, vy: -140, launched: true, launchT: 1, hitstun: 1.2, kbTier: 3, kbFrom: att, onGround: false, spinV: dir * 12, bounces: 0, move: null, invuln: 0, mark: C.DESTRUCT.MARK_T });
    f.setState('launched', 'force');
    this.fx.text(f.x, f.y - 150, '建築破壞測試（天災級撞擊）', 22, '#ffd400', 1.2, { rot: 0 }); this.cam.shake(0.4, dir, 0, 'collapse'); this.sfx.hit(3);
  }
  updateDbg() {
    if ($('#dbg').hidden || $('#dbg').classList.contains('closed')) return;
    const f = x => Math.round(x);
    let maxKb = 0; for (const q of this.fighters) maxKb = Math.max(maxKb, q.launched ? Math.hypot(q.vx, q.vy) : 0);
    this.maxKbSeen = Math.max(this.maxKbSeen || 0, maxKb);
    $('#dbgStats').textContent =
      `FPS ${f(this.fps)}  步數/幀 ${this.stepsLast}\n` +
      `模擬 ${(this.simMs || 0).toFixed(1)}ms  繪製 ${(this.drawMs || 0).toFixed(1)}ms\n` +
      `粒子 ${this.particles.count}  碎片 ${this.debris.count}（大型 ${this.debris.large}）\n` +
      `擊飛速度 ${f(maxKb)}  本場最高 ${f(this.maxKbSeen)} px/s\n` +
      `結構：打壞 ${this.world.destroyedTotal} 格  倒塌 ${this.world.collapses} 次\n` +
      this.fighters.map(q => {
        const m = q.move, phase = !m ? '-' : m.t < m.d.st ? 'Startup' : m.t < m.d.st + m.d.ac ? 'Active' : 'Recovery';
        return `P${q.idx + 1} ${q.state} ${phase} · 戰勢 ${q.power.toFixed(1)} · 蓄力 ${(q.chargeTime || 0).toFixed(2)}s / ${q.charge.toFixed(2)}\n` +
          `對碰 ${q.stats.clashes} · ${q.lastDefense || '防禦'} ${Number.isFinite(q.lastGuardDelta) ? f(q.lastGuardDelta * 1000) : '-'}ms · 無敵 ${f(q.invuln * 1000)}ms · 硬直 ${f(Math.max(0, q.hitstun) * 1000)}ms`;
      }).join('\n') + '\n' +
      `對碰力量 ${(this.lastClash || []).map(n => n.toFixed(2)).join(' / ')} · 可拾取 ${[...this.debris.items].filter(d => d.on).length}\n` +
      this.debris.a.filter(d => d.on && (d.thrown || d.carrier)).map(d => `物件 ${d.mass.toFixed(1)} 質量 · 耐久 ${d.durability.toFixed(1)} · ${f(Math.hypot(d.vx, d.vy))}px/s · 衝擊 ${d.energy.toFixed(2)}\n`).join('') +
      `Hit Stop ${this.hitstopT > 0 ? 'ON' : '-'}  慢動作 ${this.slowT > 0 ? this.slowScale.toFixed(2) : '-'}\n` +
      `畫質 ${this.quality.L.name}${this.quality.auto ? '（自動）' : ''}  解析度 ${this.renderer.dpr}x  輸入 ${this.input.device === 'touch' ? '觸控' : '鍵盤'}`;
    for (const [id, q] of [['dPow1', a], ['dPow2', b]]) if (document.activeElement !== $('#' + id)) $('#' + id).value = Math.round(q.power);
  }
}

// V4.3：先讀 config/v43-tuning.json 再開遊戲；讀不到就在畫面上顯示原因
Tuning.boot(() => new Game());
