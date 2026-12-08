'use strict';
// =====================================================================
// 手感精修 O3：跳躍重構（數值全部在 trackA.jump；土狼／緩衝在 mobility.coyoteTimeMs／jumpBufferMs）
//   1 起跳初速由「樓層高度」反推：一段跳升 jumpFloors（1.5）層、在一段跳頂點二段跳＝總高 doubleJumpTotalFloors（3）層
//     一層＝storeyPx（112 px＝大樓一層 7 格 × 16）；有頂點滯空，初速用 v＝√(2gh − a²) 補回滯空多出來的高度（a＝apexVyThreshold）
//   2 非對稱重力：上升 × riseGravityMul（1.0）、下降 × fallGravityMul（2.35）；自己控制的身體下墜鎖在 maxFallSpeed（被打飛不受影響，照彈射物理）
//   3 Jump cut：上升中放開 Space → vy × trackA.mobility.jumpCutScale（0.45，沿用）
//   4 頂點微滯空：|vy| < apexVyThreshold 時重力 × apexGravityMul（0.5）、空中水平加速 × apexAirAccelMul（1.2）
//   5 二段跳當步：vy 直接設成二段跳初速（清掉下墜）；按著反方向就瞬間把水平速度翻過去
//   6 單向樓板：大樓每一層的樓板、W+Q 召喚的空中平台＝單向（world.oneWay）
//     - 往上：穿過去不撞頭；橫向：不擋；往下：腳本來在板子上面才站得住
//     - 站在單向板上按 S+Space＝往下穿（dropThroughSec 內不站）；俯衝重砸（空中 S+J／S+K）也直接穿
//     - 被打飛的人照舊撞樓板（破壞、彈射不變）
//   7 撞頭微推：往上撞到的東西只擦到頭頂邊緣 cornerNudgePx（12 px）內 → 橫向推開繼續往上
// 載入：一般 <script>（全域多出 Jump）；在 mobility.js 之後；game.js 開局 Jump.apply(C, TUNE) 把重力與初速寫進 C.GRAVITY／C.F.JUMP／AIR_JUMP／FAST_FALL
// =====================================================================
const Jump = {
  KEYS: ['gravity', 'fastFallSpeed', 'storeyPx', 'jumpFloors', 'doubleJumpTotalFloors', 'riseGravityMul', 'fallGravityMul', 'maxFallSpeed', 'apexVyThreshold', 'apexGravityMul', 'apexAirAccelMul', 'cornerNudgePx', 'dropThroughSec'],
  validate(t) {
    const p = t && t.trackA && t.trackA.jump, bad = [];
    for (const k of Jump.KEYS) if (!p || typeof p[k] !== 'number' || !Number.isFinite(p[k])) bad.push(`缺數值 trackA.jump.${k}`);
    if (bad.length) return bad;
    if (p.gravity <= 0) bad.push('trackA.jump.gravity 要 > 0');
    if (p.fastFallSpeed <= 0) bad.push('trackA.jump.fastFallSpeed 要 > 0');
    if (p.doubleJumpTotalFloors <= p.jumpFloors) bad.push('trackA.jump.doubleJumpTotalFloors 要比 jumpFloors 高');
    if (p.fallGravityMul < 1) bad.push('trackA.jump.fallGravityMul 要 ≥ 1（下降比上升重）');
    return bad;
  },
  P(t = TUNE) { return t.trackA.jump; },
  // 升 h px 要的初速（上升重力 g × riseGravityMul，頂點 |vy| < a 半重力）
  speedFor(h, g, t = TUNE) {
    const P = Jump.P(t), ge = g * P.riseGravityMul, a = Math.min(P.apexVyThreshold, Math.sqrt(2 * ge * h));
    // 0 → a 的那段用 apexGravityMul：高度 a²/(2·ge·k)；其餘 a → v 照常：(v² − a²)/(2·ge)
    const hApex = a * a / (2 * ge * P.apexGravityMul), v0 = Math.sqrt(Math.max(0, 2 * ge * (h - hApex) + a * a));
    // 逐步積分（每步先加重力再移動）會比連續解少升大約 v·dt/2：補回來，實際高度才會「穩定」到 h
    const dt = typeof C !== 'undefined' && C.DT ? C.DT : 1 / 120;
    return Math.sqrt(Math.max(0, 2 * ge * (h + v0 * dt / 2 - hApex) + a * a));
  },
  heights(t = TUNE) { const P = Jump.P(t); return { first: P.jumpFloors * P.storeyPx, air: (P.doubleJumpTotalFloors - P.jumpFloors) * P.storeyPx }; },
  apply(c, t = TUNE) {
    const P = Jump.P(t), h = Jump.heights(t);
    c.GRAVITY = P.gravity;
    c.F.FAST_FALL = P.fastFallSpeed;
    c.F.JUMP = Jump.speedFor(h.first, c.GRAVITY, t); c.F.AIR_JUMP = Jump.speedFor(h.air, c.GRAVITY, t);
    return { GRAVITY: c.GRAVITY, JUMP: c.F.JUMP, AIR_JUMP: c.F.AIR_JUMP, FAST_FALL: c.F.FAST_FALL };
  },
  // 自己控制的身體（不是被打飛、不在特殊狀態）才吃新重力
  controlled(f) { return !f.launched && !f.ko && f.state !== 'embedded' && f.state !== 'clashFreeze'; },
  apex(f, t = TUNE) { return Jump.controlled(f) && !f.onGround && Math.abs(f.vy) < Jump.P(t).apexVyThreshold; },
  // physics 每步：重力倍率
  gravityScale(f, t = TUNE) {
    if (!Jump.controlled(f) || f.onGround) return 1;
    const P = Jump.P(t);
    let k = f.vy > 0 ? P.fallGravityMul : P.riseGravityMul;
    if (Math.abs(f.vy) < P.apexVyThreshold) k *= P.apexGravityMul;
    return k;
  },
  maxFall(f, t = TUNE) { return Jump.controlled(f) ? Jump.P(t).maxFallSpeed : Infinity; },
  // 二段跳那一步：vy 重設、反方向瞬間翻
  airJump(f, dir) {
    f.vy = -C.F.AIR_JUMP;
    if (dir && Math.sign(f.vx) !== dir) f.vx = dir * Math.max(Math.abs(f.vx), C.F.WALK);
  },

  // ---------- 單向樓板 ----------
  // 這一步要不要把單向格當空氣（往上、橫向、往下穿）
  passOneWay(f) { return Jump.controlled(f); },
  // 這一格現在穿不穿：俯衝重砸全穿；S+Space 只穿「剛剛站的那一排」（不會一路穿好幾層）
  dropping(f, row) {
    if (f.move && f.move.d && typeof DIVE_MOVES !== 'undefined' && DIVE_MOVES.has(f.move.d.id)) return true;
    return f.g.time < (f.dropUntil || 0) && row === f.dropRow;
  },
  // 過濾碰撞格：axis 'x'／'y'；oldFeet＝這一小步之前的腳底 y
  filter(f, cells, axis, oldFeet) {
    const w = f.g.world; if (!w.oneWay || !Jump.passOneWay(f)) return cells;
    let hit = false; for (const i of cells) if (i >= 0 && w.oneWay[i]) { hit = true; break; }
    if (!hit) return cells;
    const down = axis === 'y' && f.vy > 0;
    return cells.filter(i => {
      if (i < 0 || !w.oneWay[i]) return true;
      if (!down) return false;                                   // 往上、橫向：穿
      const row = (i / C.COLS) | 0;
      return !Jump.dropping(f, row) && oldFeet <= row * C.CELL + 0.5;   // 往下：腳本來就在板子上面才擋
    });
  },
  // 站在腳下的格子是不是擋得住（地面探測用）
  standable(f, x, y) {
    const w = f.g.world, c = Math.floor(x / C.CELL), r = Math.floor(y / C.CELL);
    if (!w.solidCell(c, r)) return false;
    if (!w.oneWay || !w.inside(c, r) || !w.oneWay[r * C.COLS + c] || !Jump.passOneWay(f)) return true;
    return !Jump.dropping(f, r);
  },
  // S+Space 往下穿：腳下全是單向板才行
  onOneWay(f) {
    const w = f.g.world; if (!w.oneWay || !f.onGround) return false;
    const r = Math.floor((f.y + 1) / C.CELL); let any = false;
    for (const x of [f.x - f.w / 2 + 2, f.x, f.x + f.w / 2 - 2]) {
      const c = Math.floor(x / C.CELL); if (!w.solidCell(c, r)) continue;
      if (!w.inside(c, r) || !w.oneWay[r * C.COLS + c]) return false; any = true;
    }
    return any;
  },
  dropThrough(f, t = TUNE) {
    if (!Jump.onOneWay(f)) return false;
    f.dropUntil = f.g.time + Jump.P(t).dropThroughSec; f.dropRow = Math.floor((f.y + 1) / C.CELL); f.onGround = false; f.coyote = 0; f.y += 2; f.vy = Math.max(f.vy, 120);
    f.setState('air');
    return true;
  },
  // 往上撞頭：擋住的格子只在身體左右邊緣 cornerNudgePx 內 → 推開；回傳 true＝推開了，繼續往上
  nudge(f, cells, t = TUNE) {
    if (!Jump.controlled(f) || f.vy >= 0 || cells.includes(-1)) return false;
    const N = Jump.P(t).cornerNudgePx, L = f.x - f.w / 2, R = f.x + f.w / 2;
    let c0 = 1e9, c1 = -1e9; for (const i of cells) { const c = i % C.COLS; c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
    const x0 = c0 * C.CELL, x1 = (c1 + 1) * C.CELL, ox = f.x;
    if (x1 - L <= N + 1e-6 && x0 <= L) f.x += x1 - L + 0.01;          // 擦到左上角 → 往右推
    else if (R - x0 <= N + 1e-6 && x1 >= R) f.x -= R - x0 + 0.01;     // 擦到右上角 → 往左推
    else return false;
    if (Jump.filter(f, f.overlapCells().slice(), 'y', f.y).length) { f.x = ox; return false; }
    return true;
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Jump.validate);
