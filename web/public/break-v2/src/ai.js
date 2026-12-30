'use strict';
// =====================================================================
// V4.5 公平、有節奏、不作弊的動漫決鬥者 AI：
//   只讀取可見物理狀態（絕不偷讀玩家未執行輸入），具備風格變化、防重複、
//   受身反擊、屋頂／高台利用、三角色專屬戰術與自然失誤
// =====================================================================
class AIController {
  constructor(g, f) {
    this.g = g;
    this.f = f;
    this.human = false;
    this.difficulty = (g && g.aiDifficulty) || 'normal';
    this.reset();
  }
  reset() {
    this.state = {};
    this.edges = {};
    this.taps = {}; // action -> remaining sec (tick-deterministic, no setTimeout)
    this.dx = 0; this.dy = 0;
    this.thinkT = 0.22;
    this.plan = 'feint';
    this.planT = 0.25;
    this.recentPlans = [];
    this.blockStreak = 0;
    this.retreatStreak = 0;
    this.style = ['aggro', 'tactician', 'punisher'][(Math.random() * 3) | 0];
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
  _tap(a, dur = 0.05) {
    this._set(a, true);
    this.taps[a] = dur;
  }
  _clear() {
    this.dx = 0; this.dy = 0;
    for (const k in this.state) this.state[k] = false;
    for (const k in this.taps) delete this.taps[k];
  }
  _recordPlan(p) {
    this.plan = p;
    this.recentPlans.push(p);
    if (this.recentPlans.length > 4) this.recentPlans.shift();
    if (p === 'block') this.blockStreak++; else this.blockStreak = 0;
    if (p === 'retreat') this.retreatStreak++; else this.retreatStreak = 0;
  }
  _wasRecent(p) {
    return this.recentPlans[this.recentPlans.length - 1] === p;
  }

  // 百鬼的帳本：想養幾隻、現在有幾隻、短按／長按各要多少查克拉（不是百鬼或還不會召喚就回 null）
  _impBudget() {
    const f = this.f, A = this.g.abilities;
    if (f.charId !== 'hyakki' || !A || !A.usedSlots || (f.aiCapabilities && f.aiCapabilities.canUseSkill === false)) return null;
    const CK = getFighterConfig(f, this.g).combat.chakra;
    if (!CK) return null;
    const want = Math.min(2, getAbilityConfig(f, 'hyakki', this.g).maxSlots || 2), have = A.usedSlots(f);
    const tap = CK.skillCost || 35, hold = CK.holdSkillCost || 45, ck = f.chakra ?? CK.start;
    const goal = want - have >= 2 ? hold : tap;   // 一次補兩隻要長按，比較貴
    return { want, have, tap, hold, ck, goal, short: have < want && ck < goal };
  }

  update(dt) {
    const f = this.f, o = f.opp;
    // 更新點按計時器
    for (const k in this.taps) {
      this.taps[k] -= dt;
      if (this.taps[k] <= 0) { this.state[k] = false; delete this.taps[k]; }
    }
    if (!o || o.ko || f.ko) { this._clear(); return; }
    this.thinkT -= dt;
    this.planT -= dt;
    const dx = o.x - f.x, dy = o.y - f.y, dist = Math.hypot(dx, dy);
    const toward = dx >= 0 ? 1 : -1;

    const fRC = getFighterConfig(f, this.g);
    // 被打飛一段時間後：自然受身並視距反擊
    if (f.state === 'launched' && f.launchT >= fRC.input.autoTechDelaySec + 0.08 && this.thinkT <= 0) {
      this._tap('defend');
      this.thinkT = 0.25;
      return;
    }

    // 進行中蓄力動作（J / K / Shift）
    if (this.plan === 'chargeJ' || this.plan === 'chargeK' || this.plan === 'chargeD') {
      if (this.plan !== 'chargeD') this.dx = 0;
      this.dy = 0;
      const act = this.plan === 'chargeJ' ? 'attack' : this.plan === 'chargeD' ? 'dash' : 'skill';
      this._set(act, this.planT > 0);
      if (this.planT <= 0) { this._recordPlan('pause'); this.planT = rnd(0.24, 0.48); }
      return;
    }
    // 進行中格擋（不可長期龜防）
    if (this.plan === 'block') {
      this.dx = 0; this.dy = 0;
      this._set('defend', this.planT > 0);
      if (this.planT <= 0) { this._recordPlan('approach'); this.planT = 0.22; }
      return;
    }
    // 防禦按住聚氣查克拉（對手貼近抓摔距離或氣力 >= 55 立刻中斷進攻）
    if (this.plan === 'chakraCharge') {
      this.dx = 0; this.dy = 0;
      const imp = this._impBudget();
      // 百鬼邊擋邊存：對手在揮拳就繼續擋（擋得住還可能彈反回氣），只有貼身又沒出拳（要抓摔了）才鬆手
      const done = imp ? this.planT <= 0 || !imp.short || (dist < 80 && o.state !== 'attack' && f.state !== 'blockstun')
        : this.planT <= 0 || dist < 105 || (f.chakra ?? 100) >= 58;
      this._set('defend', !done);
      if (done) { this._recordPlan('approach'); this.planT = 0.20; }
      return;
    }

    if (this.thinkT > 0 && this.planT > 0) {
      if (this.plan === 'approach' || this.plan === 'rush') this.dx = dist > 86 ? toward : 0;
      else if (this.plan === 'retreat') this.dx = -toward;
      else if (this.plan === 'feint') this.dx = Math.sin(this.g.time * 6) > 0 ? toward : -toward;
      else this.dx = 0;
      // 防 AI 卡牆：前方有實心牆壁阻擋時自動起跳翻越（空中則直接破牆或二段跳）
      if (this.dx !== 0 && this.g.world && this.g.world.solidAt(f.x + this.dx * 26, f.y - 36)) {
        this._tap('jump');
      }
      return;
    }

    this._clear();
    const diff = this.difficulty || 'normal';
    const diffAggro = diff === 'hard' ? 1.28 : diff === 'easy' ? 0.72 : 1.0;
    const diffThink = diff === 'hard' ? 0.68 : diff === 'easy' ? 1.55 : 1.0;
    const diffFeint = diff === 'hard' ? 0.03 : diff === 'easy' ? 0.22 : 0.08;
    const dur = Math.max(30, (fRC.combat && fRC.combat.matchDurationSec) || 120);
    const isFlow = (this.g.matchElapsed || 0) >= dur - 30;
    const aggroMul = (this.style === 'aggro' ? 1.2 : this.style === 'tactician' ? 0.92 : 1.0) * diffAggro * (isFlow ? 1.32 : 1.0);
    this.thinkT = rnd(0.22, 0.42) * diffThink * (isFlow ? 0.78 : 1.0);

    // 偶發合理失誤／停頓（保持對戰像真人對決）
    if (Math.random() < diffFeint) {
      this._recordPlan('feint'); this.planT = rnd(0.18, 0.30);
      return;
    }

    const saving = this._impBudget()?.short;   // 百鬼缺兵時不跟人對拳，先擋先存
    // 迎拳對拚本能：對手近距離揮拳時，AI 有高機率主動出拳對拚觸發熱血連拼！
    if (!saving && o.state === 'attack' && dist <= 145 && Math.abs(dy) < 66 && f.canAct() && !this._wasRecent('clashSwing')) {
      const clashProb = diff === 'hard' ? 0.52 : diff === 'easy' ? 0.24 : 0.38;
      if (Math.random() < clashProb) {
        this.dx = toward; this._tap('attack');
        this._recordPlan('clashSwing'); this.planT = 0.20;
        return;
      }
    }

    // 貼身專屬 E 抓摔（免費、破防、直接觸發 10 流派招牌摔技連段！）
    if (dist <= 86 && Math.abs(dy) < 52 && !this._wasRecent('grab')) {
      const grabProb = (o.state === 'block' || o.state === 'blockstun') ? 0.62 : 0.24 * aggroMul;
      if (Math.random() < grabProb) {
        this.dx = toward; this._tap('interact');
        this._recordPlan('grab'); this.planT = 0.28;
        return;
      }
    }

    // 查克拉檢查與斷肢狀態感知（氣力不足時不空按術，斷肢時提高格擋再生意願）
    const CK = fRC.combat && fRC.combat.chakra;
    const infCk = getLiveConfigFlag(f, this.g, 'combat.chakra.trainingInfiniteChakra', CK && CK.trainingInfiniteChakra);
    const hasSkillChakra = !CK
      || (this.g.playMode === 'practice' && infCk)
      || (f.chakra ?? 100) >= (CK.skillCost || 35)
      || (this.g.stasis && this.g.stasis.locks && this.g.stasis.locks.has(f))
      || (this.g.anchor && this.g.anchor.hasActive && this.g.anchor.hasActive(f));
    const isDismembered = !!(f.limbs && Object.values(f.limbs).some(v => v === false || v === 0));

    // 百鬼沒小鬼就等於空手：缺兵又缺氣時優先存錢，太近就先閃開拉距離
    const imp = this._impBudget();
    if (imp && imp.short && f.onGround) {
      if ((dist > 92 || o.state === 'attack') && Math.random() < 0.9) {
        this._recordPlan('chakraCharge');
        this.planT = rnd(2.0, 3.6);
        this._set('defend', true);
        return;
      }
      if (dist <= 92 && f.dodgeCd <= 0 && this.retreatStreak < 1 && Math.random() < 0.42) {
        this.dx = -toward; this._tap('dash');
        this._recordPlan('retreat'); this.planT = 0.24;
        return;
      }
    }

    // 查克拉不足且距離安全時，主動按住防禦聚氣（開局前 15 秒偏重拳腳立回，之後提高聚氣意願）
    const chargeProb = (this.g.matchElapsed || 0) < 15 ? 0.22 : 0.52;
    if (!hasSkillChakra && f.onGround && dist > 145 && !this._wasRecent('chakraCharge') && Math.random() < chargeProb) {
      this._recordPlan('chakraCharge');
      this.planT = rnd(0.55, 1.15);
      this._set('defend', true);
      return;
    }

    // 角色專屬戰術判斷（需具備足夠查克拉才嘗試放術）
    // 賭場裡還沒學任何招的素人：不走流派戰術，大家同一套拳腳
    const rookie = !!(f.aiCapabilities && f.aiCapabilities.canUseSkill === false);
    if (hasSkillChakra && !rookie) {
    if (f.charId === 'hyakki' && this.g.abilities) {
      const nearM = this.g.abilities.findNearestShikigami(f, f.x, f.y - 40, 155);
      // 僅在敵人遠距浮空時偶爾把小鬼當飛彈丟，平時跟小鬼一起貼身圍毆
      if (nearM && !nearM.isGiant && nearM.aiState !== 'missile' && dist > 260 && o.launched && Math.random() < 0.14) {
        this.dx = toward; this._tap('interact');
        this._recordPlan('minionThrow'); this.planT = 0.25;
        return;
      }
      if (imp && f.skillCd <= 0) {
        // 缺兵先補兵：夠長按又有空檔就一次叫兩隻，不然短按先叫一隻
        if (imp.have < imp.want && Math.random() < 0.86) {
          if (imp.want - imp.have >= 2 && imp.ck >= imp.hold && dist > 150) {
            const maxSec = (fRC.charge && fRC.charge.maxTimeSec) || 1.55;
            this._recordPlan('chargeK'); this.planT = maxSec * 0.5;
            this._set('skill', true);
          } else {
            this.dx = 0; this.dy = 0;
            this._tap('skill');
            this._recordPlan('skill'); this.planT = 0.24;
          }
          return;
        }
        // 兵夠了才花錢下號令，而且要留得住下一次召喚的錢：俯衝包夾／回防護主／繞背破防
        if (imp.have >= imp.want && imp.ck >= imp.tap * 2 && dist < 280 && !this._wasRecent('skill') && Math.random() < 0.34 * aggroMul) {
          if (o.state === 'block' || o.state === 'blockstun') { this.dx = -f.facing; this.dy = 0; }
          else if (dist < 130) { this.dx = 0; this.dy = 1; }
          else { this.dx = 0; this.dy = -1; }
          this._tap('skill');
          this._recordPlan('skill'); this.planT = 0.28;
          return;
        }
      }
    } else if (f.charId === 'earthking' && f.skillCd <= 0 && !this._wasRecent('skill')) {
      const orbitN = this.g.abilities && this.g.abilities.getOrbitRocks ? this.g.abilities.getOrbitRocks(f).length : 0;
      if (orbitN < 3 && Math.random() < 0.48 * aggroMul) {
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.22;
        return;
      }
      // 只有敵人浮空或近中距破綻才齊射，避免遠遠一直丟石頭
      if (orbitN >= 3 && dist < 240 && (o.launched || o.hitstun > 0) && Math.random() < 0.26) {
        this._recordPlan('chargeK'); this.planT = 0.36;
        this._set('skill', true);
        return;
      }
    } else if (f.charId === 'prism' && f.skillCd <= 0 && this.g.prism && !this._wasRecent('skill') && !this._wasRecent('chargeK')) {
      const mine = this.g.prism.mirrors.filter(m => m.owner === f);
      const nearMirror = mine.some(m => Math.hypot(o.x - m.cx, (o.y - 44) - m.cy) < 160);
      // 雙鏡雷射對射（2 面鏡子時長按 K 引爆高能雷射）
      if (mine.length >= 2 && dist < 440 && Math.random() < 0.46 * aggroMul) {
        this._recordPlan('chargeK'); this.planT = rnd(0.28, 0.44);
        this._set('skill', true);
        return;
      }
      if (nearMirror && Math.random() < 0.52) {
        this._recordPlan('chargeK'); this.planT = rnd(0.46, 0.6);
        this._set('skill', true);
        return;
      }
      if (mine.length < 2 && dist < 380 && Math.random() < 0.44 * aggroMul) {
        this.dy = (o.launched && o.y < f.y - 90) ? 1 : 0;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.22;
        return;
      }
    } else if (f.charId === 'anchor' && this.g.anchor && f.skillCd <= 0) {
      const ch = this.g.anchor.chains.get(f);
      if (ch && ch.state === 'hookEnemy') {
        // 牽引期間左右上下狂暴甩擊砸樓！
        this.dx = (ch.thrashCount % 2 === 0) ? -f.facing : f.facing;
        this.dy = ch.thrashCount === 1 ? 1 : 0;
        this._tap('attack');
        this._recordPlan('skill'); this.planT = 0.20;
        return;
      }
      // 中距離貫穿鎖鏈直接刺穿敵人（無視中途小鬼）
      if (dist > 110 && dist < 500 && Math.random() < 0.50 * aggroMul) {
        this.dx = toward;
        this.dy = dy < -70 ? -1 : 0;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.26;
        return;
      }
    } else if (f.charId === 'nitro' && this.g.nitro && f.skillCd <= 0 && !this._wasRecent('skill') && !this._wasRecent('chargeK')) {
      // 推進：衝刺蓄能 >= 0.55 且靠近敵人立即引爆 185px 瓦斯大爆炸！
      if (this.g.nitro.getDashCharge(f) >= 0.55 && dist < 210) {
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.26;
        return;
      }
      if (dist > 140 && dist < 440 && Math.random() < 0.46 * aggroMul) {
        if (dy < -85) { this.dx = 0; this.dy = 1; }
        else { this.dx = -toward; this.dy = 0; }
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
    } else if (f.charId === 'wormhole' && this.g.wormhole && f.skillCd <= 0 && !this._wasRecent('skill') && !this._wasRecent('chargeK')) {
      const mine = this.g.wormhole.portals.filter(p => p.owner === f);
      if (mine.length >= 2 && mine.some(p => Math.hypot(o.x - p.x, (o.y - 44) - p.y) < 170) && Math.random() < 0.5) {
        this._recordPlan('chargeK'); this.planT = rnd(0.40, 0.50);
        this._set('skill', true);
        return;
      }
      if (mine.length < 2 && dist < 420 && Math.random() < 0.42 * aggroMul) {
        this.dy = mine.length === 0 ? 1 : -1;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.26;
        return;
      }
    } else if (f.charId === 'polarity' && this.g.polarity && f.skillCd <= 0 && !this._wasRecent('skill') && !this._wasRecent('chargeK')) {
      const hasMark = this.g.polarity.marks.has(o);
      // 標記敵人在空中：下+K 磁軌天降垂直吸砸入地！
      if (hasMark && !o.onGround && Math.random() < 0.58 * aggroMul) {
        this.dx = 0; this.dy = 1;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
      if (hasMark && dist > 175 && Math.random() < 0.45 * aggroMul) {
        // 異極磁吸猛拉（上 + 術）把遠處標記敵人扯進懷裡接連段！
        this.dx = 0; this.dy = -1;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
      if (hasMark && Math.random() < 0.54 * aggroMul) {
        this._recordPlan('chargeK'); this.planT = rnd(0.40, 0.50);
        this._set('skill', true);
        return;
      }
      if (!hasMark && dist < 460 && Math.random() < 0.46 * aggroMul) {
        this.dx = toward; this.dy = 0;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
    } else if (f.charId === 'colossus' && this.g.colossus && f.skillCd <= 0 && !this._wasRecent('skill') && !this._wasRecent('chargeK')) {
      // 巨化期間主動使出「下+K 雙掌音爆拍擊」與「鐵山靠霸體撞」
      if ((f.colossusGiantT || 0) > 0 && dist < 240 && Math.random() < 0.46) {
        this.dx = 0; this.dy = 1;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.28;
        return;
      }
      if ((f.colossusGiantT || 0) > 0 && dist >= 140 && dist < 340 && f.dodgeCd <= 0 && Math.random() < 0.42) {
        this.dx = toward; this._tap('dash');
        this._recordPlan('rush'); this.planT = 0.26;
        return;
      }
      if ((f.colossusGiantT || 0) > 0 && dist < 230 && Math.random() < 0.55) {
        this._tap('interact');
        this._recordPlan('skill'); this.planT = 0.28;
        return;
      }
      if (!(f.colossusGiantT > 0) && dist < 340 && Math.random() < 0.36 * aggroMul) {
        this._recordPlan('chargeK'); this.planT = rnd(0.40, 0.50);
        this._set('skill', true);
        return;
      }
      if (dist < 150 && Math.random() < 0.45) {
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
    } else if (f.charId === 'stasis' && this.g.stasis && f.skillCd <= 0) {
      const lk = this.g.stasis.locks.get(f);
      if (lk) {
        // 已定格敵人：累積 >= 5 擊或剩餘時間 < 0.35s 主動按術引爆；初段可按衝刺觸發「時空瞬步繞背」！
        if (lk.hits >= 5 || lk.life <= 0.35) {
          this.dx = toward; this.dy = 0;
          this._tap('skill');
          this._recordPlan('skill'); this.planT = 0.24;
          return;
        }
        if ((dist > 95 || lk.hits === 0) && f.dodgeCd <= 0) {
          this.dx = toward; this._tap('dash');
          this._recordPlan('rush'); this.planT = 0.16;
          return;
        }
        this.dx = toward; this._tap('attack');
        this._recordPlan('rush'); this.planT = 0.14;
        return;
      }
      // 地面中距離佈置時停陷阱圈（下 + 術）抓衝過來的對手
      if (f.onGround && dist > 105 && dist < 240 && !this.g.stasis.traps.has(f) && !this._wasRecent('skill') && Math.random() < 0.30 * aggroMul) {
        this.dx = 0; this.dy = 1;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.24;
        return;
      }
      if (dist > 90 && dist < 420 && !this._wasRecent('skill') && Math.random() < 0.48 * aggroMul) {
        this.dx = toward; this.dy = dy < -60 ? -1 : 0;
        this._tap('skill');
        this._recordPlan('skill'); this.planT = 0.26;
        return;
      }
    } else if (f.charId === 'breaker' && dist > 170 && dist < 440 && f.dodgeCd <= 0 && !this._wasRecent('chargeD') && Math.random() < 0.26 * aggroMul) {
      this.dx = toward; this._recordPlan('chargeD'); this.planT = rnd(0.26, 0.55);
      this._set('dash', true);
      return;
    }
    } // end hasSkillChakra

    // 看到對手已進入蓄力態（可見狀態）→ 嘗試逼近打斷，仍保留玩家反制與蓄滿空檔
    if (o.charging() && dist < 340 && Math.random() < 0.52) {
      this.dx = toward;
      if (dist < 130) this._tap('attack');
      else if (hasSkillChakra && f.skillCd <= 0 && Math.random() < 0.42) this._tap('skill');
      this._recordPlan('rush'); this.planT = 0.22;
      return;
    }

    // 面對近身攻擊 → 偶爾格擋或閃避（斷肢時提高格擋再生意願；blockStreak >= 2 時強制改進攻不龜防）
    const defendProb = isDismembered ? 0.56 : 0.30;
    if (o.state === 'attack' && dist < 130 && this.blockStreak < 2 && Math.random() < defendProb) {
      if (!isDismembered && Math.random() < 0.52) {
        this.dx = -toward; this._tap('defend');
        this._recordPlan('dodge'); this.planT = 0.22;
      } else {
        this._recordPlan('block'); this.planT = rnd(0.18, 0.34);
        this._set('defend', true);
      }
      return;
    }

    // 中遠距離：優先貼近肉搏、空中追擊或高速突襲（禁止遠距離原地狂按 K 亂丟投射物！）
    if (dist > 140) {
      const r = Math.random();
      if (o.launched && dist < 620 && r < 0.65) {
        this.dx = toward; this._tap('attack');
        this._recordPlan('chase'); this.planT = 0.24;
      } else if (f.dodgeCd <= 0 && r < 0.52 * aggroMul && !this._wasRecent('rush')) {
        this.dx = toward; this._tap('dash');
        this._recordPlan('rush'); this.planT = 0.22;
      } else {
        this.dx = toward;
        this._recordPlan('approach'); this.planT = rnd(0.24, 0.40);
        // 利用建築與屋頂：若前方有牆或敵人在高處，主動起跳躍上
        const wallAhead = this.g.world.solidAt(f.x + toward * 36, f.y - 24);
        if (f.onGround && (dy < -95 || wallAhead) && Math.random() < 0.62) this._tap('jump');
      }
      return;
    }

    // 近距離交鋒：以拳腳連段與蓄力重拳為主，需有查克拉才偶爾穿插術式（崩壞者不原地丟碎石）
    const r = Math.random();
    if (r < 0.54 * aggroMul) {
      this.dx = toward; this._tap('attack');
      this._recordPlan('combo'); this.planT = 0.16;
    } else if (r < 0.78 && !this._wasRecent('chargeJ')) {
      this._recordPlan('chargeJ'); this.planT = rnd(0.28, 0.78);
      this._set('attack', true);
    } else if (r < 0.88 && hasSkillChakra && (rookie || f.charId !== 'breaker') && !imp && f.skillCd <= 0 && !this._wasRecent('skill')) {
      this._tap('skill');
      this._recordPlan('skill'); this.planT = 0.28;
    } else if (this.retreatStreak < 1) {
      this.dx = -toward;
      this._recordPlan('retreat'); this.planT = rnd(0.16, 0.28);
    } else {
      this.dx = toward; this._tap('attack');
      this._recordPlan('combo'); this.planT = 0.18;
    }
  }
}
