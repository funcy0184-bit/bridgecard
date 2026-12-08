'use strict';
// =====================================================================
// Combat Director（自動戰鬥演算系統）：
//   玩家只按 J/K/L＋方向，系統根據距離、高度、敵人擊飛狀態、牆體與構築物位置、
//   以及連段節奏，自動選擇最帥氣的姿勢、角度、突進與空中高速追擊！
// =====================================================================
const MOVES = {
  jab1:      { id: 'jab1',      st: 0.055, ac: 0.065, rc: 0.13, dmg: 1.0,  kb: 0.72, ang: 14,  lunge: 320, reach: 66, h: 48, grade: 0, pose: 'jab1' },
  jab2:      { id: 'jab2',      st: 0.06,  ac: 0.07,  rc: 0.14, dmg: 1.15, kb: 0.92, ang: 20,  lunge: 440, reach: 72, h: 52, grade: 1, pose: 'jab2' },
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
  shouldAutoChase(f, o, tune) {
    if (!o || o.ko || f.chaseCd > 0) return false;
    const D = tune.director;
    const dist = Math.hypot(o.x - f.x, (o.y - 44) - (f.y - 44));
    if (dist < D.chaseReachPx + 24 || dist > D.chaseMaxDist) return false;
    return o.launched || (!o.onGround && dist > 150) || (dist > D.autoLungeMaxDist && o.hitstun > 0);
  },

  // 依據當下物理與戰場情境，自動決定點按 J 的招式（確保連按三次 J 打出不同變化的動漫連段）
  pickLightMove(f, o, world, dirX, dirY, tune) {
    const D = tune.director;
    const dx = o.x - f.x, dy = o.y - f.y;
    const dist = Math.hypot(dx, dy);
    const heightAboveGround = world.surfaceY(f.x, f.y - 10) - f.y;

    // 1. 明確向下意圖 S，或在空中高於地面且連段第 3 段 → 向下重砸
    if (!f.onGround && (dirY > 0 || (f.comboStep >= 2 && heightAboveGround >= D.smashHeightThreshold))) {
      return MOVES.diveSmash;
    }
    // 2. 空中交鋒：依連段交替空中踢擊與下砸
    if (!f.onGround) {
      return f.comboStep % 2 === 1 && heightAboveGround > 90 ? MOVES.diveSmash : MOVES.airKick;
    }
    // 3. 敵人在上方或按著 W → 升空上勾拳
    if (dirY < 0 || (dy < -85 && dist < 170)) {
      return MOVES.upper;
    }
    // 4. 地面連段第 3 下：如果附近有牆或構築物 → 把人打向牆壁；否則升空挑飛準備空中追擊
    if (f.comboStep >= 2) {
      const wall = world.findNearestWall(o.x, o.y, D.wallSeekDist);
      const pillar = f.g.abilities ? f.g.abilities.findNearestPillar(o.x, o.y, D.wallSeekDist) : null;
      if (wall || pillar) return MOVES.wallDrive;
      return MOVES.upper;
    }
    return f.comboStep === 1 ? MOVES.jab2 : MOVES.jab1;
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
      // 地葬之王優先打向自己的石柱；百鬼之主優先打向式神方向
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

  // 預測敵人未來位置（給空中追擊、式神攔截、地脈構築使用）
  predictPos(target, sec) {
    return {
      x: target.x + target.vx * sec,
      y: target.y + target.vy * sec + 0.5 * 1400 * sec * sec * (target.onGround ? 0 : 1),
    };
  },
};
