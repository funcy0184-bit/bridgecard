'use strict';
// =====================================================================
// 可讀、好玩且保留蓄力空檔的敵人 AI
// =====================================================================
class AIController {
  constructor(g, f) {
    this.g = g;
    this.f = f;
    this.human = false;
    this.reset();
  }
  reset() {
    this.state = {};
    this.edges = {};
    this.dx = 0; this.dy = 0;
    this.thinkT = 0.25;
    this.plan = 'approach';
    this.planT = 0;
  }
  held(a) { return !!this.state[a]; }
  pressed(a, consume = true) {
    if (!this.edges[a]) return false;
    const e = this.edges[a];
    if (consume) this.edges[a] = null;
    return e;
  }
  dirX() { return this.dx; }
  dirY() { return this.dy; }
  _set(a, on) {
    if (on && !this.state[a]) this.edges[a] = { a, x: this.dx, y: this.dy };
    this.state[a] = !!on;
  }
  update(dt) {
    const f = this.f, o = f.opp;
    if (!o || o.ko || f.ko) { this._clear(); return; }
    this.thinkT -= dt;
    this.planT -= dt;
    const dx = o.x - f.x, dy = o.y - f.y, dist = Math.hypot(dx, dy);
    const toward = dx >= 0 ? 1 : -1;

    // 正在蓄力中：到達隨機目標時間後釋放
    if (this.plan === 'chargeJ' || this.plan === 'chargeK' || this.plan === 'chargeD') {
      if (this.plan !== 'chargeD') this.dx = 0;
      this.dy = 0;
      const act = this.plan === 'chargeJ' ? 'attack' : this.plan === 'chargeD' ? 'dash' : 'skill';
      this._set(act, this.planT > 0);
      if (this.planT <= 0) { this.plan = 'pause'; this.planT = rnd(0.28, 0.55); }
      return;
    }
    // 正在格擋或閃避
    if (this.plan === 'block') {
      this.dx = 0; this.dy = 0;
      this._set('defend', this.planT > 0);
      if (this.planT <= 0) { this.plan = 'approach'; this.planT = 0.2; }
      return;
    }

    if (this.thinkT > 0 && this.planT > 0) {
      if (this.plan === 'approach') this.dx = dist > 95 ? toward : 0;
      else if (this.plan === 'retreat') this.dx = -toward;
      else this.dx = 0;
      return;
    }

    this._clear();
    this.thinkT = rnd(0.16, 0.34);

    // 角色專屬 AI 戰術判斷
    if (f.charId === 'hyakki' && this.g.abilities) {
      const nearM = this.g.abilities.findNearestShikigami(f, f.x, f.y - 40, 150);
      if (nearM && !nearM.isGiant && nearM.aiState !== 'missile' && Math.random() < 0.45) {
        this.dx = toward; this._tap('interact'); // 把自家小鬼當砲彈擲出！
        this.plan = 'pause'; this.planT = 0.25;
        return;
      }
      if (f.skillCd <= 0 && this.g.abilities.usedSlots(f) < 2 && Math.random() < 0.52) {
        this.plan = 'chargeK'; this.planT = rnd(0.22, 0.72);
        this._set('skill', true);
        return;
      }
    } else if (f.charId === 'earthking' && f.skillCd <= 0) {
      if ((o.launched && Math.abs(o.vx) > 360 && Math.random() < 0.65) || (o.charging() && dist < 320 && Math.random() < 0.55)) {
        this._tap('skill'); // 反彈牆攔截或防禦岩壁擋招
        this.plan = 'pause'; this.planT = 0.25;
        return;
      }
    } else if (f.charId === 'breaker' && dist > 170 && dist < 440 && f.dodgeCd <= 0 && Math.random() < 0.24) {
      this.dx = toward; this.plan = 'chargeD'; this.planT = rnd(0.28, 0.55);
      this._set('dash', true);
      return;
    }

    // 看到玩家蓄力 → 主動衝過去嘗試打斷，但也保留玩家反制與蓄滿的空間
    if (o.charging() && dist < 340 && Math.random() < 0.55) {
      this.dx = toward;
      if (dist < 130) this._tap('attack');
      else if (f.skillCd <= 0 && Math.random() < 0.45) this._tap('skill');
      this.plan = 'approach'; this.planT = 0.22;
      return;
    }

    // 面對玩家重擊 → 偶爾格擋或閃避
    if (o.state === 'attack' && dist < 130 && Math.random() < 0.32) {
      if (Math.random() < 0.5) {
        this.dx = -toward; this._tap('defend');
        this.plan = 'pause'; this.planT = 0.22;
      } else {
        this.plan = 'block'; this.planT = rnd(0.22, 0.38);
        this._set('defend', true);
      }
      return;
    }

    if (dist > 140) {
      const r = Math.random();
      if (o.launched && dist < 560 && r < 0.55) {
        this.dx = toward; this._tap('attack');
      } else if (f.skillCd <= 0 && r < 0.28) {
        this.plan = 'chargeK'; this.planT = rnd(0.32, 0.95);
        this._set('skill', true);
      } else {
        this.dx = toward;
        this.plan = 'approach'; this.planT = rnd(0.25, 0.45);
        if (dy < -110 && f.onGround && Math.random() < 0.4) this._tap('jump');
      }
      return;
    }

    // 近距離交鋒
    const r = Math.random();
    if (r < 0.48) {
      this.dx = toward; this._tap('attack');
      this.plan = 'approach'; this.planT = 0.16;
    } else if (r < 0.66) {
      this.plan = 'chargeJ'; this.planT = rnd(0.35, 0.95);
      this._set('attack', true);
    } else if (r < 0.82 && f.skillCd <= 0) {
      this._tap('skill');
      this.plan = 'pause'; this.planT = 0.3;
    } else {
      this.dx = -toward;
      this.plan = 'retreat'; this.planT = rnd(0.22, 0.40);
    }
  }
  _tap(a) { this._set(a, true); setTimeout(() => { this.state[a] = false; }, 45); }
  _clear() {
    this.dx = 0; this.dy = 0;
    for (const k in this.state) this.state[k] = false;
  }
}
