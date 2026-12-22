'use strict';
// =====================================================================
// Combat Director（自動戰鬥演算系統）：
//   玩家只按 J/K/L＋方向，系統根據距離、高度、敵人擊飛狀態、牆體與構築物位置、
//   以及連段節奏，自動選擇最帥氣的姿勢、角度、突進與空中高速追擊！
// =====================================================================
const MOVES = {
  jab1:      { id: 'jab1',      st: 0.048, ac: 0.06,  rc: 0.12, dmg: 0.92, kb: 0.55, ang: 10,  lunge: 280, reach: 66, h: 48, grade: 0, pose: 'jab1' },
  jab2:      { id: 'jab2',      st: 0.056, ac: 0.068, rc: 0.13, dmg: 1.08, kb: 0.72, ang: 14,  lunge: 460, reach: 72, h: 52, grade: 0, pose: 'jab2' },
  jab3:      { id: 'jab3',      st: 0.068, ac: 0.08,  rc: 0.16, dmg: 1.32, kb: 1.19, ang: 12,  lunge: 500, reach: 78, h: 54, grade: 0, pose: 'airKick' },
  wallDrive: { id: 'wallDrive', st: 0.08,  ac: 0.08,  rc: 0.17, dmg: 1.45, kb: 1.65, ang: 10,  lunge: 620, reach: 78, h: 56, grade: 2, pose: 'heavy' },
  upper:     { id: 'upper',     st: 0.07,  ac: 0.085, rc: 0.18, dmg: 1.25, kb: 1.45, ang: 72,  lunge: 280, reach: 68, h: 74, grade: 2, pose: 'upper', rise: 780 },
  airKick:   { id: 'airKick',   st: 0.055, ac: 0.08,  rc: 0.15, dmg: 1.35, kb: 1.55, ang: 8,   lunge: 460, reach: 74, h: 56, grade: 2, pose: 'airKick' },
  diveSmash: { id: 'diveSmash', st: 0.075, ac: 0.10,  rc: 0.19, dmg: 1.75, kb: 2.05, ang: -64, lunge: 260, reach: 78, h: 66, grade: 3, pose: 'smash', dive: true },
  heavy:     { id: 'heavy',     st: 0.105, ac: 0.095, rc: 0.22, dmg: 1.0,  kb: 1.0,  ang: 14,  lunge: 580, reach: 86, h: 64, grade: 3, pose: 'heavy', charge: true },
  heavyUp:   { id: 'heavyUp',   st: 0.10,  ac: 0.095, rc: 0.22, dmg: 1.05, kb: 1.05, ang: 68,  lunge: 320, reach: 82, h: 82, grade: 3, pose: 'upper', charge: true, rise: 840 },
  heavyDown: { id: 'heavyDown', st: 0.105, ac: 0.10,  rc: 0.23, dmg: 1.15, kb: 1.15, ang: -60, lunge: 300, reach: 86, h: 72, grade: 3, pose: 'smash', charge: true, dive: true },
};

const CombatDirector = {
  // 判斷這次點按 J 是否自動啟動高速追擊（敵人剛被打飛／在空中中遠距離）
  // 玩家面前 range 內最近的「可打環境」距離（自己的浮石、岩柱、胸口高度的牆／建築）；沒有回 Infinity
  envAhead(f, dir, range = 140) {
    if (!dir) return Infinity;
    const g = f.g, w = g.world, cy = f.y - 46;
    let best = Infinity;
    const A = g.abilities;
    if (A) {
      for (const p of A.projectiles || []) {
        if (p.owner !== f || !p.isEarthRock) continue;
        if (!(p.stoneMode === 'HOVER' || Math.hypot(p.vx, p.vy) < 220)) continue;
        const dx = (p.x - f.x) * dir;
        if (dx > -10 && dx < range && Math.abs(p.y - cy) < 90) best = Math.min(best, Math.max(0, dx));
      }
      for (const p of A.pillars || []) {
        const dx = (p.x - f.x) * dir - (p.w || 40) * 0.5;
        const top = p.baseY - p.curH;
        if (dx > -20 && dx < range && cy > top - 30 && cy < p.baseY + 10) best = Math.min(best, Math.max(0, dx));
      }
    }
    if (w && w.inside) {
      for (let d = 12; d < Math.min(range, best); d += w.cell * 0.5) {
        const x = f.x + dir * d, c = Math.floor(x / w.cell);
        let hit = false;
        for (const yy of [cy - 18, cy, cy + 18]) {
          const r = Math.floor(yy / w.cell);
          if (!w.inside(c, r)) continue;
          const i = r * w.cols + c;
          if (w.mat[i] && w.oneWay[i] !== 1) { hit = true; break; }
        }
        if (hit) { best = Math.min(best, d); break; }
      }
    }
    return best;
  },

  // 意圖優先：玩家拉反方向，或面前近距離就有可打的環境而對手更遠 → 這下是「打環境」，不要自作主張衝去打人
  intent(f, o, dirX, tune) {
    tune = tune || getFighterConfig(f, f && f.g);
    const R = (tune && tune.director && tune.director.envIntentRangePx) || 120;
    if (!o || o.ko) return { env: false, dir: 0 };
    const toOpp = sgn(o.x - f.x) || f.facing;
    const oppDist = Math.hypot(o.x - f.x, o.y - f.y);
    if (dirX && dirX !== toOpp && oppDist > 70) return { env: true, dir: dirX };
    const look = dirX || f.facing;
    const e = this.envAhead(f, look, R);
    if (e < R && e + 40 < oppDist * (look === toOpp ? 1 : 99)) return { env: true, dir: look };
    return { env: false, dir: 0 };
  },

  shouldAutoChase(f, o, tune, dirX = 0) {
    if (!o || o.ko || f.chaseCd > 0) return false;
    if (dirX && dirX !== (sgn(o.x - f.x) || f.facing)) return false;   // 拉反方向 = 不追
    tune = tune || getFighterConfig(f, f && f.g);
    const D = tune.director;
    const dist = Math.hypot(o.x - f.x, (o.y - 44) - (f.y - 44));
    if (dist < D.chaseReachPx + 24 || dist > D.chaseMaxDist) return false;
    return o.launched || (!o.onGround && dist > 150) || (dist > D.autoLungeMaxDist && o.hitstun > 0);
  },

  // 預測敵人未來位置與撞牆反彈路徑（短時間軌跡預測）
  predictPos(target, sec) {
    return {
      x: target.x + target.vx * sec,
      y: target.y + target.vy * sec + 0.5 * 1400 * sec * sec * (target.onGround ? 0 : 1),
    };
  },

  predictBounce(target, world, sec = 0.18) {
    const p = this.predictPos(target, sec);
    const vx = target.vx || 0;
    if (Math.abs(vx) < 280) return { willHitWall: false, x: p.x, y: p.y, bounceDir: 0 };
    const dir = sgn(vx);
    const wall = world.findNearestWall(target.x, target.y, Math.min(560, Math.abs(vx) * sec + 80));
    if (wall && wall.dir === dir) {
      return { willHitWall: true, wallX: wall.x, x: wall.x - dir * 24, y: p.y, bounceDir: -dir };
    }
    return { willHitWall: false, x: p.x, y: p.y, bounceDir: 0 };
  },

  // 依據三段普攻節奏（J1 → J2 → J3）、角色權重、歷史多樣性與環境互動評分選出最佳招式
  scoreCandidates(f, o, world, dirX, dirY, tune) {
    tune = tune || getFighterConfig(f, f && f.g);
    const D = tune.director;
    const W = (f.ch && f.ch.directorWeights) || { wallDrive: 1, upper: 1, diveSmash: 1, synergy: 1 };
    const dx = o.x - f.x, dy = o.y - f.y, dist = Math.hypot(dx, dy);
    const heightAboveGround = world.surfaceY(f.x, f.y - 10) - f.y;
    const wall = world.findNearestWall(o.x, o.y, D.wallSeekDist);
    const bounce = this.predictBounce(o, world, 0.18);
    const pillar = f.g.abilities ? f.g.abilities.findNearestPillar(o.x, o.y, D.wallSeekDist) : null;
    const shiki = f.g.abilities ? f.g.abilities.findNearestShikigami(f, o.x, o.y, 480) : null;
    const hasCrow = f.g.abilities && f.g.abilities.shikigami.some(s => s.owner === f && s.species === 'crow');
    const recent = f.recentMoves || [];
    const repPenalty = id => {
      let pen = 0;
      if (recent[recent.length - 1] === id) pen += 38;
      if (recent[recent.length - 2] === id) pen += 18;
      return pen;
    };

    if (!f.onGround) {
      const diveScore = (dirY > 0 ? 120 : 0)
        + (heightAboveGround >= D.smashHeightThreshold ? 58 : 16)
        + (f.comboStep >= 1 ? 36 : 0) * W.diveSmash
        - repPenalty('diveSmash');
      const kickScore = 54 + (f.comboStep === 0 ? 34 : 0)
        + (wall || pillar ? 22 : 0)
        + (shiki ? 26 * W.synergy : 0)
        - repPenalty('airKick');
      return [
        { move: MOVES.diveSmash, score: diveScore },
        { move: MOVES.airKick, score: kickScore },
      ].sort((a, b) => b.score - a.score);
    }

    const cands = [
      { move: MOVES.jab1, score: (f.comboStep === 0 ? 96 : 18) - repPenalty('jab1') },
      { move: MOVES.jab2, score: (f.comboStep === 1 ? 104 : 20) - repPenalty('jab2') },
      {
        move: MOVES.jab3,
        score: (f.comboStep >= 2 ? 112 : 16) + (wall || pillar || shiki ? 18 : 0) - repPenalty('jab3'),
      },
      {
        move: MOVES.wallDrive,
        score: (
          (f.comboStep >= 2 ? 56 : 16)
          + (wall ? 32 : 0)
          + (bounce.willHitWall ? 20 : 0)
          + (pillar ? 36 * W.synergy : 0)
          + (shiki ? 22 * W.synergy : 0)
        ) * W.wallDrive - repPenalty('wallDrive'),
      },
      {
        move: MOVES.upper,
        score: (
          (dirY < 0 ? 148 : 0)
          + (dy < -85 && dist < 170 ? 108 : 0)
          + (f.comboStep >= 2 ? 42 : 14)
          + (hasCrow ? 36 * W.synergy : 0)
          + (f.charId === 'earthking' && pillar && pillar.mode === 'platform' ? 24 : 0)
        ) * W.upper - repPenalty('upper'),
      },
    ];
    return cands.sort((a, b) => b.score - a.score);
  },

  pickLightMove(f, o, world, dirX, dirY, tune) {
    return this.scoreCandidates(f, o, world, dirX, dirY, tune || getFighterConfig(f, f && f.g))[0].move;
  },

  // 長按 J 蓄力釋放：依方向與空中狀態選重擊姿勢
  pickHeavyMove(f, dirY) {
    if (dirY < 0) return MOVES.heavyUp;
    if (dirY > 0 && !f.onGround) return MOVES.heavyDown;
    return MOVES.heavy;
  },

  // 自動微調擊飛方向：優先把敵人打向附近牆體／地葬石柱／式神包夾點，同時尊重玩家方向輸入
  computeKnockbackDir(f, o, move, world, dirX, dirY) {
    let facing = dirX || (Math.abs(o.x - f.x) > 8 ? sgn(o.x - f.x) : f.facing);
    let angDeg = move.ang;
    if (dirY < 0 && !move.dive) angDeg = Math.max(angDeg, 58);
    else if (dirY > 0 && !f.onGround) angDeg = -60;
    else if (!dirX && !move.dive && angDeg < 45) {
      if (f.charId === 'earthking' && f.g.abilities) {
        const pil = f.g.abilities.findNearestPillar(o.x, o.y, 460);
        if (pil) facing = sgn(pil.x - o.x) || facing;
      } else if (f.charId === 'hyakki' && f.g.abilities) {
        const shiki = f.g.abilities.findNearestShikigami(f, o.x, o.y, 480);
        if (shiki) facing = sgn(shiki.x - o.x) || facing;
      }
    }
    const r = angDeg * DEG;
    return { dx: Math.cos(r) * facing, dy: -Math.sin(r), facing };
  },
};
