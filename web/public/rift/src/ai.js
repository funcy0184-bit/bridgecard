// 《裂地亂鬥》電腦對手：跟玩家吃同一套指令（搖桿 x/y＋四顆鍵按著沒），不直接改戰鬥狀態
//   想法：每隔「反應時間」決定一個小劇本（連打、蓄力、放術、衝刺、跳、防），劇本一步步按鍵放鍵
import { CONFIG as C, LEVELS } from "./config.js";

const BTN = ["atk", "def", "tec", "qi"];
const STAGE = { l: 128, r: 832 };   // 主地板左右緣

export class AI {
  constructor(level = "normal", i = 1, rand = Math.random) {
    this.lv = level; this.L = LEVELS[level] || LEVELS.normal; this.i = i; this.rand = rand;
    this.hold = { atk: 0, def: 0, tec: 0, qi: 0 }; this.gap = { atk: 0, def: 0, tec: 0, qi: 0 };
    this.script = []; this.stepT = 0; this.think = 0; this.dodge = 0; this.idle = 0;
  }
  run(steps) { this.script = steps; this.stepT = 0; this.fresh = true; }
  busy() { return this.script.length > 0; }

  update(sim, dt) {
    const me = sim.f[this.i], foe = sim.f[1 - this.i], L = this.L, R = this.rand;
    const cmd = { x: 0, y: 0, atk: false, def: false, tec: false, qi: false };
    for (const b of BTN) {
      if (this.hold[b] > 0) { this.hold[b] -= dt; cmd[b] = true; if (this.hold[b] <= 0) this.gap[b] = .05; }
      else this.gap[b] = Math.max(0, this.gap[b] - dt);
    }
    if (me.state === "out" || sim.over >= 0) return cmd;
    const dx = foe.x - me.x, dy = foe.y - me.y, dist = Math.abs(dx), dir = Math.sign(dx) || me.face;
    const offStage = me.x < STAGE.l || me.x > STAGE.r;

    // ---- 救場：被打出平台外 → 往中間、二段跳、衝刺 ----
    if (offStage && me.free() && this.lv !== "dummy") {
      const home = me.x < STAGE.l ? 1 : -1;
      if (!this.busy()) {
        if (me.vy > -60 && me.jumps > 0) this.run([{ x: home, y: -1, t: .05 }, { x: home, y: 0, t: .12 }]);
        else if (me.vy > 120 && me.airDash > 0 && me.cd.dash <= 0) this.run([{ x: home, t: .04 }, { x: 0, t: .04 }, { x: home, t: .16 }]);
        else if (me.el === "volt" && me.vy > 200 && me.mana >= C.tech.cost && me.cd.tech <= 0) this.run([{ x: home * .7, y: -.7, b: "tec", d: .05, t: .2 }]);
      }
      if (!this.busy()) { cmd.x = home; return cmd; }
    }
    if (this.lv === "dummy") return this.play(cmd, dt, dir);

    // ---- 被連段：氣夠就爆氣脫身 ----
    if ((me.state === "hitstun" || me.state === "launched") && me.combo >= 2 && me.qi >= C.qi.burstCost && me.cd.burst <= 0 && R() < L.breaker * dt * 6) this.press("qi", .05);

    // ---- 追擊：對手被打飛時再按攻 ----
    if (me.chaseT > 0 && me.chaseT < C.attack.chase.window - L.react * .6 && R() < L.chase * dt * 12) { this.script = []; this.press("atk", .05); }

    // ---- 防守：對手出招／蓄力／飛行道具靠近 ----
    if (me.free() && !this.busy()) {
      const threat = sim.shots.find(s => s.owner !== this.i && Math.abs(s.x - me.x) < 90 && Math.sign(me.x - s.x) === Math.sign(s.vx) && Math.abs(s.y - me.cy) < 40);
      const swing = foe.state === "attack" && dist < 76 && foe.mt < .12;
      const charging = foe.state === "charge" && dist < 110 && foe.charge > .25;
      if ((threat || swing || charging) && (this.dodge -= dt) <= 0) {
        this.dodge = L.react;
        const r = R();
        if (r < L.parry) this.run([{ b: "def", d: .05, t: .22 }]);
        else if (r < L.parry + L.guard * .6) this.run([{ b: "def", d: .35 + R() * .3, t: .7 }]);
        else if (charging && r < .85) this.run([{ x: dir, t: .04 }, { x: 0, t: .04 }, { x: dir, t: .1 }, { b: "atk", d: .04, t: .3 }]);   // 衝過去打斷蓄力
        else if (threat && r < .9) this.run([{ y: -1, t: .05 }, { y: 0, t: .3 }]);
      }
    }

    // ---- 進攻：每隔反應時間決定下一個劇本 ----
    if (me.free() && !this.busy() && (this.think -= dt) <= 0) {
      this.think = L.react * (.6 + R() * .8);
      const r = R(), near = dist < 58 && Math.abs(dy) < 50, foeHurt = ["stun", "recover", "frozen"].includes(foe.state);
      if (me.qi >= C.qi.max && r < .5) this.run([{ b: "tec", d: .8, t: .95 }]);                                    // 終極：按住術
      else if (foeHurt && dist < 90 && r < .7) this.run([{ x: dir * .3, b: "atk", d: .35 + R() * .5, t: 1.1 }]);    // 對手僵直 → 蓄力重擊
      else if (near && r < L.aggro) {
        const k = R();
        if (k < .5) this.run([{ b: "atk", d: .04, t: .11 }, { b: "atk", d: .04, t: .12 }, { x: R() < .5 ? dir : 0, y: R() < .3 ? -.4 : 0, b: "atk", d: .04, t: .34 }]);
        else if (k < .65) this.run([{ y: 1, x: 0, b: "atk", d: .04, t: .32 }]);                                       // 下＋攻：掃腿
        else if (k < .8) this.run([{ y: -.9, x: 0, b: "atk", d: .04, t: .36 }]);                                     // 上＋攻：上勾
        else if (k < .9 && me.qi >= C.qi.burstCost) this.run([{ b: "qi", d: .05, t: .3 }]);
        else this.run([{ b: "atk", d: .35 + R() * .4, t: .9 }]);
      } else if (dy < -70 && dist < 120 && r < L.aggro) this.run([{ x: dir, y: -1, t: .05 }, { x: dir, y: 0, t: .12 }, { x: 0, y: -.9, b: "atk", d: .04, t: .35 }]);
      else if (dist > 150 && me.mana >= C.tech.costPlus && r < L.tech * .45) this.run([this.aim(me, foe, { b: "tec", d: .72, t: .9 })]);
      else if (dist > 110 && me.mana >= C.tech.cost && r < L.tech) this.run([this.aim(me, foe, { b: "tec", d: .05, t: .3 })]);
      else if (dist > 90 && dist < 240 && r < L.aggro * .5) this.run([{ x: dir, t: .04 }, { x: 0, t: .04 }, { x: dir, t: .1 }, { b: "atk", d: .04, t: .3 }]);
      else if (dist > 260 && me.mana < 45 && me.ground && r < .4) this.run([{ b: "qi", d: .9, t: 1 }]);              // 遠遠的 → 聚氣回術力
      else if (dy < -40 && dist < 170) this.run([{ x: dir, y: -1, t: .05 }, { x: dir, y: 0, t: .14 }, ...(dy < -110 ? [{ x: dir, y: -1, t: .05 }, { x: dir, y: 0, t: .1 }] : [])]);   // 對手在上面：跳上去
      else if (dy > 40 && dist < 90) this.run(me.ground ? [{ x: dir * .6, y: -1, t: .05 }, { x: dir * .6, y: 0, t: .2 }, { x: 0, y: 1, b: "atk", d: .04, t: .5 }] : [{ x: 0, y: 1, b: "atk", d: .04, t: .5 }]);   // 對手在下面：下踩
      else if (++this.idle > 3) { this.idle = 0; this.run([{ x: dir, y: -1, t: .05 }, { x: dir, y: 0, t: .3 }]); }   // 發呆太久：跳過去
      if (this.busy()) this.idle = 0;
    }
    return this.play(cmd, dt, dir, me, foe, dist);
  }
  aim(me, foe, step) {
    const dx = foe.x - me.x, dy = foe.cy - me.cy, a = Math.atan2(dy, dx), snap = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
    const y = Math.abs(dy) < 50 ? 0 : Math.sin(snap) * .9;
    return { ...step, x: Math.cos(snap) * .9, y: y < -.5 ? -.5 : y };   // 不要推太上面（會跳）
  }
  press(b, d) { if (this.hold[b] > 0 || this.gap[b] > 0) return false; this.hold[b] = d; return true; }
  // 執行劇本；沒劇本時走路（保持距離、別走下平台）
  play(cmd, dt, dir, me, foe, dist) {
    const s = this.script[0];
    if (s) {
      if (this.fresh) { this.fresh = false; if (s.b) { this.hold[s.b] = s.d; cmd[s.b] = true; } }
      cmd.x = s.x ?? 0; cmd.y = s.y ?? 0;
      if ((this.stepT += dt) >= s.t) { this.script.shift(); this.stepT = 0; this.fresh = true; }
      return cmd;
    }
    if (!me || this.lv === "dummy") return cmd;
    const want = this.L.aggro > .5 ? 40 : 90;
    if (dist > want) cmd.x = dir; else if (dist < 26) cmd.x = -dir * .5;
    if ((me.x < STAGE.l + 24 && cmd.x < 0) || (me.x > STAGE.r - 24 && cmd.x > 0)) cmd.x = 0;
    if (me.chill || this.rand() < .02) cmd.x *= .5;
    return cmd;
  }
}
