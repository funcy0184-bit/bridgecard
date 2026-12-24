// 《裂地亂鬥》戰鬥模擬：純邏輯、固定步長、不碰畫面
//   每一步吃兩個人的指令 cmd = { x, y, atk, def, tec, qi }（x/y 是搖桿 -1～1，y 往上是負；四顆鍵是「現在有沒有按著」）
//   點按／長按、連段、衝刺、跳躍都在這裡用「按著多久、什麼時候放開」判斷 → 玩家、電腦、測試走同一套規則
import { CONFIG as C, MAP } from "./config.js";

export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const RAD = Math.PI / 180;
const FREE = new Set(["idle", "run", "air"]);
const HURT = new Set(["hitstun", "launched"]);
const BTN = ["atk", "def", "tec", "qi"];
const EL = C.tech.elements;

// ---------------- 地形：一格一格、可以打碎、會長回來 ----------------
//   1 土 2 石 3 岩盤（打不壞）4 冰（術式造的，會融）5 浮台（單向：從下面穿得過、從上面站得住、按下可落下）
export class Terrain {
  constructor(map = MAP) {
    this.cols = map[0].length; this.rows = map.length; const n = this.cols * this.rows;
    this.t = new Uint8Array(n); this.orig = new Uint8Array(n); this.hp = new Float32Array(n); this.back = new Float32Array(n); this.melt = new Float32Array(n);
    const kind = { d: 1, s: 2, B: 3, p: 5 };
    map.forEach((row, y) => [...row].forEach((ch, x) => { const k = kind[ch] || 0, i = y * this.cols + x; this.t[i] = this.orig[i] = k; this.hp[i] = C.tiles.hp[k] ?? 0; }));
    this.broken = 0;
  }
  idx(cx, cy) { return cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows ? -1 : cy * this.cols + cx; }
  get(cx, cy) { const i = this.idx(cx, cy); return i < 0 ? 0 : this.t[i]; }
  at(x, y) { return this.get(Math.floor(x / C.T), Math.floor(y / C.T)); }
  // 打方塊：回傳 true＝打碎了
  hit(cx, cy, power, now, ev, src = "hit") {
    const i = this.idx(cx, cy); if (i < 0) return false;
    const k = this.t[i]; if (!k || k === 3) return false;
    this.hp[i] -= power * (k === 4 && src === "fire" ? 3 : 1);
    if (this.hp[i] > 0) { ev.push({ type: "crack", cx, cy, k }); return false; }
    this.t[i] = 0; this.hp[i] = 0; this.broken++;
    this.back[i] = this.orig[i] && this.orig[i] !== 4 ? now + C.tiles.regrow : 0;
    ev.push({ type: "tile", cx, cy, k, x: (cx + .5) * C.T, y: (cy + .5) * C.T });
    return true;
  }
  blast(x, y, r, power, now, ev, src) {
    let n = 0; const T = C.T, x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T), y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const d = Math.hypot((cx + .5) * T - x, (cy + .5) * T - y); if (d > r) continue;
      if (this.hit(cx, cy, power * (1 - d / r * .55), now, ev, src)) n++;
    }
    return n;
  }
  rect(x, y, w, h, power, now, ev) {
    let n = 0; const T = C.T;
    for (let cy = Math.floor(y / T); cy <= Math.floor((y + h - .01) / T); cy++) for (let cx = Math.floor(x / T); cx <= Math.floor((x + w - .01) / T); cx++) if (this.hit(cx, cy, power, now, ev)) n++;
    return n;
  }
  place(cx, cy, k, now, until = 0) {
    const i = this.idx(cx, cy); if (i < 0 || this.t[i]) return false;
    this.t[i] = k; this.hp[i] = C.tiles.hp[k]; this.melt[i] = until; this.back[i] = 0; return true;
  }
  update(now, bodies, ev) {
    const T = C.T;
    for (let i = 0; i < this.t.length; i++) {
      if (this.t[i] === 4 && this.melt[i] && now >= this.melt[i]) { this.t[i] = 0; this.melt[i] = 0; this.back[i] = this.orig[i] ? now + C.tiles.regrow : 0; ev.push({ type: "melt", cx: i % this.cols, cy: (i / this.cols) | 0 }); }
      if (!this.t[i] && this.back[i] && now >= this.back[i]) {
        const cx = i % this.cols, cy = (i / this.cols) | 0;
        const busy = bodies.some(b => b.x + C.body.w / 2 > cx * T && b.x - C.body.w / 2 < (cx + 1) * T && b.y > cy * T && b.y - C.body.h < (cy + 1) * T);
        if (busy) { this.back[i] = now + .5; continue; }
        this.t[i] = this.orig[i]; this.hp[i] = C.tiles.hp[this.orig[i]]; this.back[i] = 0; ev.push({ type: "regrow", cx, cy });
      }
    }
  }
}

// ---------------- 角色 ----------------
export class Fighter {
  constructor(i, el, x) {
    Object.assign(this, { i, el, x, y: 360, vx: 0, vy: 0, face: i ? -1 : 1, ground: false, jumps: C.move.jumps, airDash: 1,
      dmg: 0, stocks: C.STOCKS, mana: C.mana.start, qi: 0, guard: C.defend.guardMax,
      state: "air", t: 0, timer: 0, move: null, mt: 0, hitList: new Set(), queued: null, chainT: 0, lastMove: null,
      charge: 0, techT: 0, aim: 0, hitstop: 0, invuln: 0, chill: 0, frozen: 0, stunned: 0,
      chaseT: 0, chaseTarget: null, chaseN: 0, combo: 0, comboT: 0,
      cd: { parry: 0, tech: 0, burst: 0, dash: 0 }, btn: {}, buf: [], sx: 0, sy: 0, psx: 0, psy: 0, flick: { s: 0, t: -9 }, wantJump: -9, wantDash: -9, dropT: 0, dashDir: 1, tileHit: false, heavy: null, magnet: 0,
      stats: { hits: 0, maxCombo: 0, parries: 0, tiles: 0, chases: 0, ults: 0 }, deny: null });
    for (const b of BTN) this.btn[b] = { down: false, t: 0, pressed: false, released: false, tap: false, long: false };
  }
  get cx() { return this.x; } get cy() { return this.y - C.body.h / 2; }
  free() { return FREE.has(this.state); }
  ultReady() { return this.qi >= C.qi.max; }
}

// ---------------- 整場戰鬥 ----------------
export class Sim {
  constructor({ p0 = "fire", p1 = "ice", seed = 1 } = {}) {
    this.terrain = new Terrain(); this.time = 0; this.rand = rng(seed);
    this.f = [new Fighter(0, p0, 300), new Fighter(1, p1, 660)];
    this.shots = []; this.fx = []; this.events = []; this.slowmo = 0; this.over = -1; this.shake = 0;
    for (const f of this.f) this.settle(f);
  }
  settle(f) { f.y = Math.round(f.y); while (!this.solidUnder(f) && f.y < C.H) f.y += 1; f.ground = true; f.state = "idle"; }
  solidUnder(f) { const T = C.T, y = Math.floor((f.y + .5) / T); for (let x = f.x - C.body.w / 2 + 1; x < f.x + C.body.w / 2; x += T / 2) if (this.terrain.get(Math.floor(x / T), y)) return true; return false; }
  emit(e) { this.events.push(e); }
  foe(f) { return this.f[1 - f.i]; }

  step(cmds, dt = C.STEP) {
    if (this.over >= 0) return;
    const real = dt; if (this.slowmo > 0) { this.slowmo -= real; dt *= .3; }
    this.time += dt; this.shake = Math.max(0, this.shake - real * 2.5);
    for (const f of this.f) this.input(f, cmds[f.i] || {}, real);
    for (const f of this.f) this.updateFighter(f, dt);
    this.updateShots(dt); this.updateFx(dt);
    this.terrain.update(this.time, this.f.filter(f => f.state !== "out"), this.events);
    for (const f of this.f) this.checkKO(f);
  }

  // ---- 按鍵：點按 / 長按 / 放開 ----
  input(f, cmd, dt) {
    for (const b of BTN) {
      const s = f.btn[b], now = !!cmd[b];
      s.pressed = now && !s.down; s.released = !now && s.down;
      if (s.pressed) s.t = 0;
      const was = s.t; if (now) s.t += dt;
      s.tap = s.released && s.t < C.holdAt;
      s.long = now && s.t >= C.holdAt && was < C.holdAt;
      s.down = now;
      if (b === "atk" ? s.pressed : s.tap) f.buf.push({ b, at: this.time });
      if (b === "def" && s.pressed) f.buf.push({ b: "defPress", at: this.time });
    }
    f.buf = f.buf.filter(e => this.time - e.at < .2);
    const M = C.move; f.psx = f.sx; f.psy = f.sy;
    f.sx = clamp(+cmd.x || 0, -1, 1); f.sy = clamp(+cmd.y || 0, -1, 1);
    if (Math.hypot(f.sx, f.sy) < M.stickDead) f.sx = f.sy = 0;
    if (f.sy <= M.jumpOn && f.psy > M.jumpOff) f.wantJump = this.time;                    // 搖桿往上推＝跳
    if (Math.abs(f.sx) >= M.flickOn && Math.abs(f.psx) < M.flickOff) {                   // 同方向快速推兩下＝衝刺
      const s = Math.sign(f.sx);
      if (f.flick.s === s && this.time - f.flick.t < M.flickWindow) { f.wantDash = this.time; f.dashDir = s; f.flick.t = -9; }
      else f.flick = { s, t: this.time };
    }
  }
  take(f, b) { const i = f.buf.findIndex(e => e.b === b); if (i < 0) return false; f.buf.splice(i, 1); return true; }
  want(f, key) { if (this.time - f[key] < .12) { f[key] = -9; return true; } return false; }
  set(f, state, timer = 0) { f.state = state; f.t = 0; f.timer = timer; }
  deny(f, what) { f.deny = { what, at: this.time }; this.emit({ type: "deny", i: f.i, what }); }

  // 搖桿方向（相對面向）：0＝前、90＝上、-90＝下；沒推＝招式預設角度
  aimRel(f, def) {
    if (Math.hypot(f.sx, f.sy) < .35) return def;
    let a = Math.round(Math.atan2(-f.sy, f.sx * f.face) / (Math.PI / 4)) * 45;
    if (a === 0) a = 18; if (Math.abs(a) === 180) a = 162;
    return a;
  }
  // 術式瞄準（絕對方向）：沒推＝朝對手水平射
  aimAbs(f) {
    if (Math.hypot(f.sx, f.sy) < .35) return [f.face, 0];
    const a = Math.round(Math.atan2(f.sy, f.sx) / (Math.PI / 4)) * (Math.PI / 4);
    return [Math.cos(a), Math.sin(a)];
  }

  updateFighter(f, dt) {
    if (f.state === "out") return;
    for (const k in f.cd) f.cd[k] = Math.max(0, f.cd[k] - dt);
    f.dropT = Math.max(0, f.dropT - dt); f.invuln = Math.max(0, f.invuln - dt); f.chill = Math.max(0, f.chill - dt); f.chainT = Math.max(0, f.chainT - dt);
    if (f.chaseT > 0) { f.chaseT -= dt; if (f.chaseT <= 0 || !HURT.has(f.chaseTarget?.state)) f.chaseT = 0; }
    if (f.state !== "guard") f.guard = Math.min(C.defend.guardMax, f.guard + C.defend.guardRegen * dt);
    f.mana = Math.min(C.mana.max, f.mana + C.mana.regen * dt);
    if (f.hitstop > 0) { f.hitstop -= dt; return; }
    const foe = this.foe(f);
    f.t += dt;
    // 自動面向敵人（出招中、被打飛時不轉）
    if (["idle", "run", "air", "charge", "guard", "techCharge", "gather", "parry", "dash"].includes(f.state) && Math.abs(foe.x - f.x) > 4 && foe.state !== "out") f.face = Math.sign(foe.x - f.x);
    const st = f.state;
    if (FREE.has(st)) this.freeState(f, dt);
    else if (st === "attack") this.attackState(f, dt);
    else if (st === "charge") this.chargeState(f, dt);
    else if (st === "parry") {
      if (f.t >= C.defend.parryWin) { f.cd.parry = C.defend.parryCd; if (f.btn.def.down) this.set(f, "guard"); else this.set(f, "recover", .1); }
    } else if (st === "guard") { if (!f.btn.def.down) this.set(f, f.ground ? "idle" : "air"); }
    else if (st === "techCharge") this.techChargeState(f);
    else if (st === "gather") {
      f.mana = Math.min(C.mana.max, f.mana + C.mana.gather * dt);
      if (!f.btn.qi.down || !f.ground) this.set(f, f.ground ? "idle" : "air");
    } else if (HURT.has(st)) {
      if (this.take(f, "qi")) this.burst(f, true);                                       // 被連段時爆氣＝脫身
      else if ((f.timer -= dt) <= 0) { this.set(f, f.ground ? "idle" : "air"); f.combo = 0; foe.chaseN = 0; }
    } else if (st === "dash") {
      if (this.take(f, "atk")) this.startMove(f, "dashAtk");
      else if (f.t >= C.move.dashDur) { this.set(f, f.ground ? "idle" : "air"); f.vx *= .45; }
    } else if (st === "respawn") { if (f.t >= .9) { this.set(f, "air"); } }
    else if ((f.timer -= dt) <= 0) {                                                     // stun / frozen / recover / cast / blink / burst / ult
      if (st === "frozen" && f.shatter) { const s = f.shatter; f.shatter = null; this.set(f, "air"); this.hurt(s.by, f, s.hit); }
      else this.set(f, f.ground ? "idle" : "air");
    }
    this.physics(f, dt);
  }

  freeState(f, dt) {
    const M = C.move, A = C.attack;
    // 擊飛追擊：對手被打飛時再按攻 → 瞬間追上去再打一下
    if (f.chaseT > 0 && this.take(f, "atk")) return this.chase(f);
    if (f.btn.qi.down && f.btn.qi.t >= C.holdAt && f.ground) return this.set(f, "gather");
    if (this.take(f, "defPress") || (f.btn.def.down && f.btn.def.t >= C.holdAt)) {
      if (f.cd.parry <= 0 && f.btn.def.t < .12) { this.set(f, "parry"); this.emit({ type: "parryStart", i: f.i }); }
      else this.set(f, "guard");
      return;
    }
    if (f.btn.atk.down && f.btn.atk.t >= C.holdAt) { f.charge = 0; this.set(f, "charge"); this.emit({ type: "charge", i: f.i }); return; }
    if (f.btn.tec.down && f.btn.tec.t >= C.holdAt) { this.set(f, "techCharge"); return; }
    if (this.take(f, "atk")) return this.attackTap(f);
    if (this.take(f, "tec")) return this.castBasic(f);
    if (this.take(f, "qi")) return this.burst(f, false);
    if (this.want(f, "wantDash") && f.cd.dash <= 0 && (f.ground || f.airDash > 0)) {
      if (!f.ground) f.airDash--;
      f.cd.dash = M.dashCd; this.set(f, "dash"); f.vx = f.dashDir * M.dash * (f.chill ? C.tech.chillMul : 1); f.vy = 0; f.invuln = Math.max(f.invuln, .06);
      this.emit({ type: "dash", i: f.i, dir: f.dashDir }); return;
    }
    if (this.want(f, "wantJump") && f.jumps > 0) {
      f.vy = -(f.ground ? M.jump : M.doubleJump); f.jumps--; f.ground = false; this.set(f, "air");
      this.emit({ type: "jump", i: f.i, double: f.jumps < M.jumps - 1 }); return;
    }
    // 移動
    const target = f.sx * M.run * (f.chill ? C.tech.chillMul : 1);
    const acc = f.ground ? (target ? M.groundAccel : M.friction) : M.airControl;
    f.vx += clamp(target - f.vx, -acc * dt, acc * dt);
    if (!f.ground && f.sy > .6 && f.vy > 0) f.vy = Math.max(f.vy, M.fastFall * .8);
    if (f.ground && f.sy > .7 && Math.abs(f.sx) < .5 && !this.boxSolid(f.x, f.y + 2) && this.platformCross(f.x, f.y, f.y + 1) !== null) { f.dropT = .22; f.ground = false; f.y += 1; }
    f.state = f.ground ? (Math.abs(f.vx) > 20 ? "run" : "idle") : "air";
  }

  // ---- 攻：點按＝依搖桿方向出招；連點＝自動接連段 ----
  pickMove(f) {
    if (f.state === "dash") return "dashAtk";
    if (!f.ground && f.sy > .5) return "stomp";
    if (f.sy < -.5) return "upper";
    if (f.ground && f.sy > .5) return "sweep";
    if (f.chainT > 0 && f.lastMove && C.attack[f.lastMove].next) return C.attack[f.lastMove].next;
    return "jab1";
  }
  attackTap(f) { this.startMove(f, this.pickMove(f)); }
  startMove(f, id) {
    const m = C.attack[id], foe = this.foe(f), A = C.attack.magnet;
    if (Math.abs(foe.x - f.x) > 2 && foe.state !== "out") f.face = Math.sign(foe.x - f.x);
    this.set(f, "attack"); f.move = id; f.mt = 0; f.hitList.clear(); f.queued = null; f.lastMove = id; f.tileHit = false;
    f.aim = this.aimRel(f, m.angle);
    // 近距離吸附：對手在前方不遠 → 出招前搖時自動滑過去
    const dx = (foe.x - f.x) * f.face, dy = Math.abs(foe.y - f.y);
    f.magnet = dx > A.stopAt && dx < A.range && dy < A.dy && foe.state !== "out" ? Math.min(A.max, dx - A.stopAt) : 0;
    if (m.dive) { f.vy = m.dive; f.vx *= .3; }
    this.emit({ type: "swing", i: f.i, move: id });
  }
  attackState(f, dt) {
    const m = C.attack[f.move]; f.mt += dt;
    if (this.take(f, "atk")) f.queued = true;                                            // 連點：先記下來，這招收招時接下一招
    if (f.mt < m.startup + m.active && f.magnet) { const s = Math.min(f.magnet, C.attack.magnet.speed * dt); if (!this.boxSolid(f.x + s * f.face, f.y)) f.x += s * f.face; f.magnet -= s; }
    const act = f.mt >= m.startup && f.mt < m.startup + m.active;
    if (f.move === "stomp") {
      if (act || f.mt < m.startup) f.vy = Math.max(f.vy, m.dive);
      if (f.ground && act) { this.quake(f, m.quake); f.mt = m.startup + m.active; }        // 落地震一次就收招（不會一路往下挖）
    }
    if (act) this.meleeHit(f, m);
    if (f.mt >= m.startup + m.active) {
      if (f.queued && (m.next || f.chaseT > 0)) { f.queued = false; if (f.chaseT > 0) return this.chase(f); f.chainT = C.attack.chainWindow; return this.startMove(f, m.next); }
      // 攻按著不放：輕拳收招直接轉蓄力（按下先出拳＝不延遲；按住＝重擊）
      if (m.chargeCancel && f.btn.atk.down && f.btn.atk.t >= C.holdAt) { f.charge = 0; this.set(f, "charge"); this.emit({ type: "charge", i: f.i }); return; }
    }
    if (f.mt >= m.startup + m.active + m.recovery) { f.chainT = C.attack.chainWindow; this.set(f, f.ground ? "idle" : "air"); }
    if (f.move !== "stomp" && f.move !== "dashAtk") f.vx *= f.ground ? .82 : .96;
  }
  hitbox(f, b) { const x = f.face > 0 ? f.x + b[0] : f.x - b[0] - b[2]; return [x, f.y + b[1], b[2], b[3]]; }
  hurtbox(f) { return [f.x - C.body.w / 2, f.y - C.body.h, C.body.w, C.body.h]; }
  meleeHit(f, m) {
    const foe = this.foe(f), hb = this.hitbox(f, m.box);
    if (!f.hitList.has(foe) && overlap(hb, this.hurtbox(foe))) {
      f.hitList.add(foe);
      const hv = f.move === "heavy" && f.heavy;
      this.hurt(f, foe, { dmg: hv ? hv.dmg : m.dmg, kb: hv ? hv.kb : m.kb, angle: f.aim, hitstun: m.hitstun, launcher: m.launcher, melee: true, move: f.move, k: hv ? f.heavyK : 0 });
    }
    if (m.breakTiles && !f.tileHit) { f.tileHit = true; const n = this.terrain.rect(hb[0], hb[1], hb[2], hb[3], f.move === "heavy" && f.heavy ? f.heavy.brk : m.breakTiles, this.time, this.events); f.stats.tiles += n; }
  }
  quake(f, q) {
    const n = this.terrain.blast(f.x, f.y + 4, q.r, q.power, this.time, this.events); f.stats.tiles += n;
    const foe = this.foe(f); this.shake = Math.max(this.shake, .5);
    this.emit({ type: "quake", i: f.i, x: f.x, y: f.y });
    if (Math.hypot(foe.x - f.x, foe.y - f.y) < q.r + 10 && !f.hitList.has(foe)) { f.hitList.add(foe); this.hurt(f, foe, { dmg: q.dmg, kb: [300, 240], angle: 70, launcher: true, melee: true }); }
  }

  // ---- 長按攻：蓄力重擊，放開時搖桿往哪、就往哪打飛 ----
  chargeState(f, dt) {
    const H = C.attack.heavy;
    f.charge = Math.min(H.chargeMax, f.charge + dt);
    if (f.charge >= H.chargeFull && f.charge - dt < H.chargeFull) this.emit({ type: "chargeFull", i: f.i });
    f.vx += clamp(f.sx * C.move.run * H.walk - f.vx, -2000 * dt, 2000 * dt);
    if (!f.ground) f.vy = Math.min(f.vy, 160);
    if (!f.btn.atk.down || f.charge >= H.chargeMax) this.releaseHeavy(f);
  }
  releaseHeavy(f) {
    const H = C.attack.heavy, k = clamp(f.charge / H.chargeFull, 0, 1);
    this.startMove(f, "heavy");
    f.heavyK = k; f.heavy = { dmg: H.dmg + (H.dmgFull - H.dmg) * k, kb: [H.kb[0] + (H.kbFull[0] - H.kb[0]) * k, H.kb[1] + (H.kbFull[1] - H.kb[1]) * k], brk: H.breakTiles + (H.breakFull - H.breakTiles) * k };
    this.emit({ type: "heavy", i: f.i, k });
  }

  // ---- 擊飛後追擊 ----
  chase(f) {
    const P = C.attack.chase, tg = f.chaseTarget; if (!tg || !HURT.has(tg.state)) { f.chaseT = 0; return this.attackTap(f); }
    const dir = Math.sign(tg.vx) || -f.face, ox = f.x, oy = f.y;
    f.x = tg.x - dir * 26; f.y = tg.y + 2; f.vx = tg.vx * .6; f.vy = tg.vy * .6; f.face = Math.sign(tg.x - f.x) || f.face; f.ground = false;
    this.unstick(f);
    this.set(f, "attack"); f.move = "chaseHit"; f.mt = 0; f.hitList.clear(); f.lastMove = null; f.magnet = 0; f.queued = null;
    f.chaseT = 0; f.chaseN++; f.stats.chases++;
    this.emit({ type: "chase", i: f.i, x0: ox, y0: oy - 19, x1: f.x, y1: f.y - 19 });
    const angle = this.aimRel(f, P.angle);
    tg.hitstop = 0;
    this.hurt(f, tg, { dmg: P.dmg, kb: P.kb, angle, launcher: true, melee: true, chase: true });
  }

  // ---- 防：點按＝彈反（成功時對手僵直）／長按＝格擋 ----
  // ---- 術：點按＝基本術、長按＝強化術、氣滿時長按＝終極術式 ----
  techChargeState(f) {
    const T = C.tech, ult = f.ultReady(), need = ult ? T.ultHold : T.chargePlus;
    if (ult && f.t >= need) return this.castUlt(f);
    if (f.t >= need && f.t - C.STEP < need) this.emit({ type: "techReady", i: f.i });
    if (!f.btn.tec.down) { if (!ult && f.t >= need) this.castPlus(f); else this.castBasic(f); }
    f.vx *= .85;
  }
  pay(f, cost, kind = "mana") {
    if (kind === "mana") { if (f.mana < cost) { this.deny(f, "mana"); this.set(f, f.ground ? "idle" : "air"); return false; } f.mana -= cost; return true; }
    if (f.qi < cost) { this.deny(f, "qi"); return false; } f.qi -= cost; return true;
  }
  castBasic(f) {
    const T = C.tech, e = EL[f.el];
    if (f.cd.tech > 0) { this.deny(f, "cd"); this.set(f, f.ground ? "idle" : "air"); return; }
    if (!this.pay(f, T.cost)) return;
    f.cd.tech = T.cd;
    const [dx, dy] = this.aimAbs(f);
    if (f.el === "volt") return this.blink(f, dx, dy);
    const s = e.shot;
    this.shots.push({ owner: f.i, el: f.el, kind: "shot", x: f.x + dx * 18, y: f.y - 22 + dy * 10, vx: dx * s.speed, vy: dy * s.speed, r: s.r, life: s.life, dmg: s.dmg, kb: s.kb, blast: s.blast, chill: s.chill });
    this.set(f, "cast", .16); this.emit({ type: "cast", i: f.i, el: f.el, kind: "shot" });
  }
  castPlus(f) {
    const T = C.tech, e = EL[f.el], foe = this.foe(f);
    if (!this.pay(f, T.costPlus)) return;
    f.cd.tech = T.cd;
    const [dx, dy] = this.aimAbs(f);
    if (f.el === "fire") {
      const p = e.plus;
      this.shots.push({ owner: f.i, el: "fire", kind: "plus", x: f.x + dx * 22, y: f.y - 24 + dy * 12, vx: dx * p.speed, vy: dy * p.speed, r: p.r, life: p.life, dmg: p.dmg, kb: p.kb, blast: p.blast, launcher: true });
    } else if (f.el === "ice") this.iceWall(f);
    else this.fx.push({ kind: "strike", owner: f.i, x: foe.x, t: 0, delay: e.plus.delay, ...e.plus, el: "volt" });
    this.set(f, "cast", .26); this.emit({ type: "cast", i: f.i, el: f.el, kind: "plus" });
  }
  // 霜・強化：前面長出一道冰牆（擋飛行道具、撞上去會痛），牆裡的人被冰刺頂飛
  iceWall(f) {
    const P = EL.ice.plus, T = C.T, foe = this.foe(f);
    const c0 = Math.floor((f.x + f.face * 34) / T), base = Math.floor((f.y - 1) / T);
    let placed = 0;
    for (let w = 0; w < P.wallW; w++) for (let h = 0; h < P.wallH; h++) if (this.terrain.place(c0 + w * f.face, base - h, 4, this.time, this.time + P.melt)) placed++;
    const box = [Math.min(c0, c0 + (P.wallW - 1) * f.face) * T, (base - P.wallH + 1) * T, P.wallW * T, P.wallH * T];
    if (overlap(box, this.hurtbox(foe))) { foe.y = box[1] - 1; this.hurt(f, foe, { dmg: P.spikeDmg, kb: P.kb, angle: 80, launcher: true, el: "ice" }); }
    this.emit({ type: "iceWall", i: f.i, x: box[0], y: box[1], w: box[2], h: box[3], placed });
  }
  // 雷・基本：瞬間閃過去一段距離，路上碰到的人被電到
  blink(f, dx, dy) {
    const S = EL.volt.shot, foe = this.foe(f), x0 = f.x, y0 = f.y;
    let d = 0;
    for (; d < S.dist; d += 4) {
      const nx = x0 + dx * (d + 4), ny = y0 + dy * (d + 4);
      if (this.boxSolid(nx, ny)) break;
    }
    f.x = x0 + dx * d; f.y = y0 + dy * d; if (dy) { f.vy = 0; f.ground = false; }
    const seg = [Math.min(x0, f.x) - 10, Math.min(y0, f.y) - C.body.h, Math.abs(f.x - x0) + 20, Math.abs(f.y - y0) + C.body.h];
    if (overlap(seg, this.hurtbox(foe))) this.hurt(f, foe, { dmg: S.dmg, kb: S.kb, angle: 20, stun: S.stun, el: "volt" });
    this.set(f, "blink", .14); this.emit({ type: "bolt", i: f.i, x0, y0: y0 - 19, x1: f.x, y1: f.y - 19 });
  }
  castUlt(f) {
    const e = EL[f.el], foe = this.foe(f);
    f.qi = 0; f.stats.ults++; f.invuln = Math.max(f.invuln, .6);
    this.set(f, "ult", .5); this.slowmo = .35; this.shake = 1;
    this.emit({ type: "ult", i: f.i, el: f.el, name: e.ult.name });
    if (f.el === "fire") this.fx.push({ kind: "meteor", owner: f.i, x: foe.x, y: -80, t: 0, ...e.ult });
    else if (f.el === "ice") this.fx.push({ kind: "freeze", owner: f.i, t: 0, delay: .3, ...e.ult });
    else this.fx.push({ kind: "storm", owner: f.i, t: 0, n: 0, ...e.ult });
  }

  // ---- 氣：點按＝爆氣（被連段時也能用來脫身）、長按＝聚氣回術力 ----
  burst(f, breaker) {
    const Q = C.qi;
    if (f.cd.burst > 0) { this.deny(f, "cd"); return; }
    if (!this.pay(f, Q.burstCost, "qi")) return;
    f.cd.burst = Q.burstCd; f.invuln = Math.max(f.invuln, .15); f.vx *= .2; f.vy = Math.min(f.vy, 0) * .2;
    this.set(f, "burst", .24); f.combo = 0;
    this.emit({ type: "burst", i: f.i, x: f.x, y: f.y - 19, breaker });
    const foe = this.foe(f), d = Math.hypot(foe.x - f.x, foe.cy - f.cy);
    if (d < Q.burst.r + 12) { const a = Math.atan2(-(foe.cy - f.cy), (foe.x - f.x) * (Math.sign(foe.x - f.x) || 1)) / RAD; this.hurt(f, foe, { dmg: Q.burst.dmg, kb: Q.burst.kb, angle: clamp(a, 15, 75), launcher: false, noQi: true, dir: Math.sign(foe.x - f.x) || f.face }); }
    for (const s of this.shots) if (s.owner !== f.i && Math.hypot(s.x - f.x, s.y - f.cy) < Q.burst.r) s.life = 0;
  }

  // ---- 受傷：彈反、格擋、屬性相剋、擊飛 ----
  hurt(att, tg, h) {
    if (tg.state === "out" || tg.state === "respawn" || tg.invuln > 0) return "miss";
    const D = C.defend;
    if (tg.state === "parry" && !h.unparry) {
      tg.stats.parries++; tg.qi = Math.min(C.qi.max, tg.qi + D.parryQi); tg.mana = Math.min(C.mana.max, tg.mana + D.parryMana);
      tg.cd.parry = 0; this.set(tg, "recover", .08); this.slowmo = D.parrySlowmo;
      if (h.melee) { this.set(att, "stun", D.parryStun); att.vx = -att.face * 160; att.combo = 0; }
      this.emit({ type: "parry", i: tg.i, x: (att.x + tg.x) / 2, y: tg.cy });
      return "parried";
    }
    if (tg.state === "guard" && !h.unblock) {
      const dmg = h.dmg * D.guardDmgMul; tg.dmg += dmg; tg.guard -= h.dmg * D.guardDrain;
      tg.qi = Math.min(C.qi.max, tg.qi + C.qi.gainBlock);
      tg.vx = (h.dir ?? att.face) * D.guardPush;
      if (tg.guard <= 0) { tg.guard = 0; this.set(tg, "stun", D.guardBreakStun); this.emit({ type: "guardBreak", i: tg.i, x: tg.x, y: tg.cy }); }
      else this.emit({ type: "block", i: tg.i, x: tg.x, y: tg.cy });
      att.hitstop = tg.hitstop = .03;
      return "blocked";
    }
    let dmg = h.dmg; const counter = h.el && EL[h.el].beats === tg.el;
    if (counter) dmg *= C.tech.counterMul;
    if (tg.state === "frozen") { dmg *= C.tech.frozenDmgMul; tg.shatter = null; this.emit({ type: "shatter", i: tg.i, x: tg.x, y: tg.cy }); }
    tg.dmg = Math.min(999, tg.dmg + dmg);
    if (h.chill) tg.chill = h.chill;
    // 擊飛：方向＝角度（相對攻擊方面向），速度隨損傷% 變大
    const dir = h.dir ?? att.face, sp = h.kb[0] + h.kb[1] * tg.dmg / 100, a = h.angle * RAD;
    tg.vx = Math.cos(a) * sp * dir; tg.vy = -Math.sin(a) * sp;
    if (tg.ground && tg.vy > 0) tg.vy = -tg.vy * .5;                                     // 往下打到站在地上的人：彈起來
    tg.ground = false;
    if (h.stun) { this.set(tg, "hitstun", h.stun); tg.vx *= .3; tg.vy = Math.min(tg.vy, -60); }
    else this.set(tg, sp >= 300 ? "launched" : "hitstun", Math.max(h.hitstun || 0, sp * C.hitstunPerSpeed));
    tg.timer = Math.max(tg.timer, .12);
    const hs = Math.min(C.hitstop.max, C.hitstop.base + dmg * C.hitstop.perDmg);
    tg.hitstop = hs; if (h.melee) att.hitstop = hs;
    if (!h.noQi) { att.qi = Math.min(C.qi.max, att.qi + C.qi.gainHit * Math.max(.6, dmg / 6)); tg.qi = Math.min(C.qi.max, tg.qi + C.qi.gainHurt); }
    tg.combo++; tg.comboT = 0; att.stats.hits++; att.stats.maxCombo = Math.max(att.stats.maxCombo, tg.combo);
    if (h.launcher && sp >= C.attack.chase.minSpeed && att.chaseN < C.attack.chase.perCombo && tg.state === "launched") { att.chaseT = C.attack.chase.window; att.chaseTarget = tg; this.emit({ type: "chaseReady", i: att.i }); }
    if (sp > 600) this.shake = Math.max(this.shake, Math.min(1, sp / 1400));
    this.emit({ type: "hit", i: att.i, to: tg.i, x: tg.x, y: tg.cy, dmg, sp, counter, el: h.el, move: h.move, chase: h.chase });
    if (counter) this.emit({ type: "counter", i: att.i, x: tg.x, y: tg.y - 50 });
    return "hit";
  }

  // ---- 飛行道具、延遲術式 ----
  updateShots(dt) {
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      const tg = this.f[1 - s.owner];
      const k = this.terrain.at(s.x, s.y); if (k && k !== 5) { this.explode(s); continue; }
      if (tg.state !== "out" && circleRect(s.x, s.y, s.r, this.hurtbox(tg))) {
        if (tg.state === "parry") {                                                       // 彈反飛行道具：反射回去
          s.owner = tg.i; s.vx = -s.vx * 1.15; s.vy = -s.vy; s.life = 1.2; s.reflected = true;
          this.hurt(this.f[1 - tg.i], tg, { dmg: 0, kb: [0, 0], angle: 0 });
          this.emit({ type: "reflect", i: tg.i, x: s.x, y: s.y }); continue;
        }
        const r = this.hurt(this.f[s.owner], tg, { dmg: s.dmg, kb: s.kb, angle: s.vy < -1 ? 60 : 22, dir: Math.sign(s.vx) || 1, launcher: s.launcher, el: s.el, chill: s.chill });
        if (r !== "miss") { this.explode(s, true); continue; }
      }
    }
    // 飛行道具互撞：剋制的一方穿過去
    for (const a of this.shots) for (const b of this.shots) {
      if (a === b || a.owner === b.owner || a.life <= 0 || b.life <= 0) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
      if (EL[a.el].beats === b.el) b.life = 0; else if (EL[b.el].beats === a.el) a.life = 0; else a.life = b.life = 0;
      this.emit({ type: "clash", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, win: EL[a.el].beats === b.el ? a.el : EL[b.el].beats === a.el ? b.el : null });
    }
    this.shots = this.shots.filter(s => {
      if (s.life > 0 && s.x > -200 && s.x < C.W + 200 && s.y > -300 && s.y < C.H + 200) return true;
      if (s.life <= 0 && !s.done && s.blast) this.explode(s);
      return false;
    });
  }
  explode(s, hitAlready = false) {
    s.life = 0; s.done = true;
    if (s.blast) {
      const n = this.terrain.blast(s.x, s.y, s.blast.r, s.blast.power, this.time, this.events, s.el); this.f[s.owner].stats.tiles += n;
      if (s.kind === "plus") {
        this.shake = Math.max(this.shake, .6);
        const tg = this.f[1 - s.owner];
        if (!hitAlready && Math.hypot(tg.x - s.x, tg.cy - s.y) < s.blast.r + 14) this.hurt(this.f[s.owner], tg, { dmg: s.dmg * .75, kb: s.kb, angle: 55, dir: Math.sign(tg.x - s.x) || 1, launcher: true, el: s.el });
      }
    }
    this.emit({ type: "pop", el: s.el, kind: s.kind, x: s.x, y: s.y, r: s.blast?.r || s.r * 2 });
  }
  updateFx(dt) {
    for (const e of this.fx) {
      e.t += dt; const owner = this.f[e.owner], tg = this.f[1 - e.owner];
      if (e.kind === "strike") {
        if (e.t >= e.delay && !e.done) { e.done = true; this.column(owner, e.x, e.w, e.power, { dmg: e.dmg, kb: e.kb, angle: 82, launcher: true, el: "volt" }); }
      } else if (e.kind === "meteor") {
        if (e.t < e.delay * .7) e.x += clamp(tg.x - e.x, -500 * dt, 500 * dt);
        const k = Math.min(1, e.t / e.delay); e.y = -80 + (this.groundY(e.x) + 80) * k * k;
        if (e.t >= e.delay && !e.done) {
          e.done = true; const gy = this.groundY(e.x);
          const n = this.terrain.blast(e.x, gy, e.r, e.power, this.time, this.events, "fire"); owner.stats.tiles += n; this.shake = 1;
          this.emit({ type: "boom", el: "fire", x: e.x, y: gy, r: e.r });
          if (Math.hypot(tg.x - e.x, tg.cy - gy) < e.r + 20) this.hurt(owner, tg, { dmg: e.dmg, kb: e.kb, angle: 70, dir: Math.sign(tg.x - e.x) || 1, launcher: true, el: "fire", unblock: true, unparry: true });
        }
      } else if (e.kind === "freeze") {
        if (e.t >= e.delay && !e.done) {
          e.done = true;
          if (tg.state !== "out" && tg.state !== "respawn") {
            this.set(tg, "frozen", e.freeze); tg.vx = 0; tg.vy = Math.min(tg.vy, 0) * .2;
            tg.shatter = { by: owner, hit: { dmg: e.dmg, kb: e.kb, angle: 78, launcher: true, el: "ice", unblock: true, unparry: true } };
            this.emit({ type: "frozen", i: tg.i, x: tg.x, y: tg.cy });
          }
        }
      } else if (e.kind === "storm") {
        while (e.n < e.strikes && e.t >= e.n * e.every + .2) {
          const last = e.n === e.strikes - 1; e.n++;
          this.column(owner, tg.x, e.w, e.power, { dmg: e.dmg, kb: last ? e.kb : [180, 60], angle: last ? 80 : 70, launcher: last, el: "volt", unblock: true, unparry: true });
        }
        if (e.n >= e.strikes) e.done = true;
      }
    }
    this.fx = this.fx.filter(e => !e.done || (e.kind === "strike" && e.t < e.delay + .3));
  }
  groundY(x) { const cx = Math.floor(x / C.T); for (let cy = 0; cy < this.terrain.rows; cy++) if (this.terrain.get(cx, cy)) return cy * C.T; return C.H + 40; }
  // 一道雷柱：從天上劈到地面，地面頭兩格被打壞
  column(owner, x, w, power, hit) {
    const gy = this.groundY(x), tg = this.f[1 - owner.i];
    const cx = Math.floor(x / C.T);
    for (let d = 0; d < 2; d++) for (let o = -1; o <= 1; o++) { const cy = Math.floor(gy / C.T) + d; if (this.terrain.hit(cx + o, cy, power * (o ? .5 : 1), this.time, this.events)) owner.stats.tiles++; }
    this.emit({ type: "strike", x, y: gy, w });
    if (Math.abs(tg.x - x) < w / 2 + C.body.w / 2 && tg.y <= gy + 4) this.hurt(owner, tg, { ...hit, dir: Math.sign(tg.x - x) || owner.face });
    for (const s of this.shots) if (s.owner !== owner.i && Math.abs(s.x - x) < w / 2 && s.el === "fire") s.life = 0;
  }

  // ---- 物理：重力、地形碰撞、高速撞地形（撞碎就鑽過去，撞不碎就反彈）----
  physics(f, dt) {
    const M = C.move, st = f.state;
    if (st === "dash" || st === "ult" || st === "respawn" || st === "blink" || f.hitstop > 0) { if (st === "dash") this.moveBody(f, dt); return; }
    const launched = st === "launched";
    const g = st === "frozen" ? M.gravity : launched ? M.gravity * C.launch.gravityMul : M.gravity;
    f.vy = Math.min(f.vy + g * dt, f.sy > .6 && FREE.has(st) ? M.fastFall : launched ? 1400 : st === "attack" && f.move === "stomp" ? 1400 : M.maxFall);
    if (launched) { const d = Math.pow(C.launch.drag, dt * 60); f.vx *= d; }
    if (f.ground && !FREE.has(st) && st !== "attack") f.vx -= clamp(f.vx, -M.friction * .6 * dt, M.friction * .6 * dt);
    this.moveBody(f, dt);
  }
  boxSolid(x, y) {
    const T = C.T, hw = C.body.w / 2;
    for (let cy = Math.floor((y - C.body.h + .5) / T); cy <= Math.floor((y - .5) / T); cy++) for (let cx = Math.floor((x - hw + .5) / T); cx <= Math.floor((x + hw - .5) / T); cx++) { const k = this.terrain.get(cx, cy); if (k && k !== 5) return [cx, cy]; }
    return null;
  }
  // 腳底從 y0 往下移到 y1 時，有沒有踩到浮台頂面（回傳那一排的 y）
  platformCross(x, y0, y1) {
    const T = C.T, hw = C.body.w / 2;
    for (let cy = Math.floor(y0 / T) + (y0 % T === 0 ? 0 : 1); cy * T <= y1; cy++) {
      if (cy * T < y0) continue;
      for (let cx = Math.floor((x - hw + .5) / T); cx <= Math.floor((x + hw - .5) / T); cx++) if (this.terrain.get(cx, cy) === 5) return cy * T;
    }
    return null;
  }
  standing(f) { return !!this.boxSolid(f.x, f.y + 1) || (f.dropT <= 0 && this.platformCross(f.x, f.y, f.y + 1) !== null); }
  unstick(f) { for (let i = 0; i < 40 && this.boxSolid(f.x, f.y); i++) f.y -= 2; }
  moveBody(f, dt) {
    const CR = C.crash, T = C.T;
    const fastNow = () => f.state === "launched" && Math.hypot(f.vx, f.vy) > CR.speed;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(f.vx), Math.abs(f.vy)) * dt / 6));
    for (let s = 0; s < steps; s++) {                                                    // 水平
      const nx = f.x + f.vx * dt / steps, hit = this.boxSolid(nx, f.y);
      if (!hit) { f.x = nx; continue; }
      if (fastNow()) { if (this.crash(f, hit)) { if (!this.boxSolid(nx, f.y)) f.x = nx; continue; } f.vx = -f.vx * CR.bounce; break; }
      if (f.ground && FREE.has(f.state) && this.stepUp(f, nx)) continue;                  // 一格高的小台階自動走上去
      f.vx = 0; break;
    }
    const wasGround = f.ground; f.ground = false;
    for (let s = 0; s < steps; s++) {                                                    // 垂直
      const ny = f.y + f.vy * dt / steps, hit = this.boxSolid(f.x, ny);
      const plat = f.vy > 0 && f.dropT <= 0 ? this.platformCross(f.x, f.y, ny) : null;
      if (!hit && plat === null) { f.y = ny; continue; }
      if (hit && fastNow()) { if (this.crash(f, hit)) { if (!this.boxSolid(f.x, ny)) f.y = ny; continue; } }
      if (f.vy > 0) {
        f.y = hit ? hit[1] * T : plat;
        if (fastNow() && hit) { f.vy = -f.vy * CR.bounce; break; }
        f.vy = 0; this.land(f);
      } else if (hit) { f.y = (hit[1] + 1) * T + C.body.h; f.vy = fastNow() ? -f.vy * CR.bounce : 0; }
      break;
    }
    if (!f.ground && f.vy >= 0 && this.standing(f)) this.land(f);
    if (wasGround && !f.ground && FREE.has(f.state)) f.state = "air";
  }
  land(f) {
    f.ground = true; f.jumps = C.move.jumps; f.airDash = 1;
    if (f.state === "air") f.state = "idle";
    if (f.state === "launched" && f.timer < .25) { this.set(f, "recover", .12); f.combo = 0; }
  }
  stepUp(f, nx) { if (this.boxSolid(nx, f.y - C.T)) return false; f.y -= C.T; f.x = nx; return true; }
  // 高速撞上方塊：方塊受損；撞碎＝鑽過去（速度打折），撞不碎＝反彈、自己比較痛
  crash(f, [cx, cy]) {
    const CR = C.crash, sp = Math.hypot(f.vx, f.vy);
    const broke = this.terrain.hit(cx, cy, sp * CR.tileDmg, this.time, this.events);
    if (broke) this.foe(f).stats.tiles++;
    const hurt = (CR.selfDmg[0] + (CR.selfDmg[1] - CR.selfDmg[0]) * clamp((sp - CR.speed) / 900, 0, 1)) * (broke ? .4 : 1);
    f.dmg = Math.min(999, f.dmg + hurt); this.shake = Math.max(this.shake, broke ? .35 : .5);
    this.emit({ type: "crash", i: f.i, x: f.x, y: f.cy, sp, broke, dmg: hurt });
    if (broke) { f.vx *= CR.drillKeep; f.vy *= CR.drillKeep; }
    return broke;
  }

  checkKO(f) {
    if (f.state === "out") return;
    const B = C.BLAST;
    if (f.x > B.left && f.x < B.right && f.y > B.top && f.y < B.bottom) return;
    f.stocks--; this.emit({ type: "ko", i: f.i, x: clamp(f.x, 0, C.W), y: clamp(f.y, 0, C.H) }); this.shake = 1;
    const foe = this.foe(f); foe.chaseT = 0; foe.chaseN = 0;
    if (f.stocks <= 0) { f.state = "out"; this.over = foe.i; this.emit({ type: "over", winner: foe.i }); return; }
    Object.assign(f, { x: C.W / 2 + (f.i ? 40 : -40), y: 150, vx: 0, vy: 0, dmg: 0, combo: 0, invuln: C.respawnInvuln, chill: 0, shatter: null, guard: C.defend.guardMax });
    this.set(f, "respawn"); this.emit({ type: "respawn", i: f.i });
  }
}
export function overlap(a, b) { return a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]; }
function circleRect(x, y, r, b) { const cx = clamp(x, b[0], b[0] + b[2]), cy = clamp(y, b[1], b[1] + b[3]); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; }
