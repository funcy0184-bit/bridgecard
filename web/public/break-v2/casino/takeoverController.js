// =====================================================================
// V5.0 OVERDRIVE IMPACT — 隨時熱血接管控制器（Takeover Controller）
//   - 0.35 秒漫畫定格防呆演出（走 realDt，不干擾核心 Hitstop）
//   - 接管瞬間全清 AI 虛擬鍵＋同步實體按鍵狀態，杜絕殘留蓄力／亂跑
//   - 動態防逃課接管賠率：
//       0:00~0:45  早接管 0.6x（防開場押冷門直接刷莊家）
//       0:45~1:30  中盤救場 0.8x
//       最後 30 秒 或 己方血量 < 35%  CLUTCH TAKEOVER! 1.0x 不扣賠率＋逆轉小費
//   - 2.0 秒 AI／玩家熱切換冷卻（防連點刷時停）；最早一次接管鎖定賠率（冪等）
// =====================================================================

function round2(n) {
  return Math.round(n * 100) / 100;
}

export const TAKEOVER_DEFAULTS = Object.freeze({
  freezeSec: 0.35,
  toggleCooldownSec: 2.0,
  earlyWindowSec: 45,
  earlyFactor: 0.60,
  midWindowSec: 90,
  midFactor: 0.80,
  clutchLastSec: 30,
  clutchHpRatio: 0.35,
  clutchFactor: 1.00,
  clutchWinBonus: 120,
  minOdds: 1.05,
});

export function evaluateTakeoverTier({
  matchElapsed = 0,
  matchDuration = 120,
  p1HpRatio = 1,
  baseMainOdds = 1.8,
  cfg = TAKEOVER_DEFAULTS,
} = {}) {
  const c = Object.assign({}, TAKEOVER_DEFAULTS, cfg || {});
  const el = Math.max(0, Number(matchElapsed) || 0);
  const dur = Math.max(30, Number(matchDuration) || 120);
  const hpR = Number.isFinite(p1HpRatio) ? p1HpRatio : 1;

  const inFinalWindow = el >= (dur - c.clutchLastSec);
  const inLowHp = hpR > 0 && hpR < c.clutchHpRatio;

  let tier = 'MID';
  let factor = c.midFactor;
  let isClutch = false;
  let label = '中盤救援 0.8x';
  let bannerText = 'PLAYER TAKEOVER!';
  let winBonus = 0;

  if (inFinalWindow || inLowHp) {
    tier = 'CLUTCH';
    factor = c.clutchFactor;
    isClutch = true;
    label = inLowHp ? '殘血絕境 1.0x!' : '終局熱血 1.0x!';
    bannerText = 'CLUTCH TAKEOVER!';
    winBonus = c.clutchWinBonus;
  } else if (el < c.earlyWindowSec) {
    tier = 'EARLY';
    factor = c.earlyFactor;
    label = '早接管 0.6x';
    bannerText = 'PLAYER TAKEOVER!';
  }

  const effectiveOdds = isClutch
    ? round2(baseMainOdds)
    : round2(Math.max(c.minOdds, baseMainOdds * factor));

  return {
    tier,
    factor,
    isClutch,
    label,
    bannerText,
    winBonus,
    baseMainOdds: round2(baseMainOdds),
    effectiveOdds,
  };
}

export class TakeoverController {
  constructor(cfg = {}) {
    this.cfg = Object.assign({}, TAKEOVER_DEFAULTS, cfg || {});
    this.reset();
  }

  reset() {
    this.mode = 'AI';             // 'AI' | 'HUMAN'
    this.tookOverThisMatch = false;
    this.lockedInfo = null;       // 最早一次接管鎖定的 tier / factor / effectiveOdds / winBonus
    this.lastToggleAt = -999;     // real time (seconds)
    this.freezeRemaining = 0;
    this.freezeBanner = '';
    this.freezeClutch = false;
    this.toggleCount = 0;
    this.savedBattleTimeScale = null;
  }

  getCooldownRemaining(nowSec = 0) {
    const rem = (this.lastToggleAt + this.cfg.toggleCooldownSec) - nowSec;
    return rem > 0 ? round2(rem) : 0;
  }

  previewCurrentTier({ matchElapsed = 0, matchDuration = 120, p1HpRatio = 1, baseMainOdds = 1.8 } = {}) {
    if (this.lockedInfo) return Object.assign({}, this.lockedInfo, { locked: true });
    return Object.assign(
      evaluateTakeoverTier({ matchElapsed, matchDuration, p1HpRatio, baseMainOdds, cfg: this.cfg }),
      { locked: false }
    );
  }

  /**
   * 觸發玩家接管（冪等鎖定最早一次接管的動態賠率 + 0.35s 漫畫定格 + 2s 切換冷卻）
   */
  triggerTakeover({
    matchElapsed = 0,
    matchDuration = 120,
    p1Hp = 1000,
    p1MaxHp = 1000,
    baseMainOdds = 1.8,
    nowSec = 0,
    ignoreCooldown = false,
  } = {}) {
    const now = Number(nowSec) || 0;
    if (this.mode === 'HUMAN') {
      return {
        ok: true,
        alreadyHuman: true,
        alreadyApplied: true,
        mode: 'HUMAN',
        tookOverThisMatch: true,
        info: this.lockedInfo,
        effectiveOdds: this.lockedInfo ? this.lockedInfo.effectiveOdds : baseMainOdds,
        freezeSec: 0,
        flushAI: false,
      };
    }

    const cdRem = this.getCooldownRemaining(now);
    if (!ignoreCooldown && cdRem > 0) {
      return {
        ok: false,
        reason: 'ON_TOGGLE_COOLDOWN',
        remainingSec: cdRem,
        mode: this.mode,
      };
    }

    const p1HpRatio = p1MaxHp > 0 ? (p1Hp / p1MaxHp) : 1;
    const alreadyApplied = this.tookOverThisMatch;
    if (!this.tookOverThisMatch) {
      this.tookOverThisMatch = true;
      this.lockedInfo = evaluateTakeoverTier({
        matchElapsed,
        matchDuration,
        p1HpRatio,
        baseMainOdds,
        cfg: this.cfg,
      });
    }

    this.mode = 'HUMAN';
    this.lastToggleAt = now;
    this.toggleCount += 1;
    this.freezeRemaining = this.cfg.freezeSec;
    this.freezeBanner = this.lockedInfo.bannerText;
    this.freezeClutch = this.lockedInfo.isClutch;

    return {
      ok: true,
      mode: 'HUMAN',
      tookOverThisMatch: true,
      alreadyApplied,
      tier: this.lockedInfo.tier,
      isClutch: this.lockedInfo.isClutch,
      factor: this.lockedInfo.factor,
      baseOdds: this.lockedInfo.baseMainOdds,
      effectiveOdds: this.lockedInfo.effectiveOdds,
      winBonus: this.lockedInfo.winBonus,
      bannerText: this.lockedInfo.bannerText,
      freezeSec: this.cfg.freezeSec,
      flushAI: true,
      command: {
        action: 'PLAYER_TAKEOVER',
        freezeSec: this.cfg.freezeSec,
        tier: this.lockedInfo.tier,
        isClutch: this.lockedInfo.isClutch,
      },
    };
  }

  /**
   * 切回 AI 觀戰（同樣套用 2 秒切換冷卻，不改動已鎖定的接管賠率）
   */
  releaseToAI({ nowSec = 0, ignoreCooldown = false } = {}) {
    const now = Number(nowSec) || 0;
    if (this.mode === 'AI') {
      return { ok: true, alreadyAI: true, mode: 'AI' };
    }
    const cdRem = this.getCooldownRemaining(now);
    if (!ignoreCooldown && cdRem > 0) {
      return { ok: false, reason: 'ON_TOGGLE_COOLDOWN', remainingSec: cdRem, mode: this.mode };
    }
    this.mode = 'AI';
    this.lastToggleAt = now;
    this.toggleCount += 1;
    this.freezeRemaining = 0;
    return {
      ok: true,
      mode: 'AI',
      tookOverThisMatch: this.tookOverThisMatch,
      effectiveOdds: this.lockedInfo ? this.lockedInfo.effectiveOdds : null,
      command: { action: 'RELEASE_TO_AI' },
    };
  }

  stepFreeze(realDt) {
    if (this.freezeRemaining <= 0) return { frozen: false, justEnded: false, remaining: 0 };
    this.freezeRemaining = Math.max(0, this.freezeRemaining - Math.max(0, realDt || 0));
    const justEnded = this.freezeRemaining <= 0;
    return { frozen: !justEnded, justEnded, remaining: this.freezeRemaining };
  }

  /**
   * 接管／交回防呆清鍵：清空 AI 虛擬鍵與角色殘留蓄力按鍵，避免切換瞬間人物暴衝或卡鍵。
   */
  flushInputs(game, fighterIdx = 0) {
    if (!game) return;
    const ai = game.ai && game.ai[fighterIdx];
    if (ai && typeof ai.reset === 'function') ai.reset();
    const f = game.fighters && game.fighters[fighterIdx];
    if (f) {
      // 清空暫存按鍵邊緣與長按計時（不中斷物理位置，不改速度）
      f.jDown = false; f.kDown = false; f.wDown = false; f.dDown = false; f.lDown = false; f.eDown = false;
      f.jHoldT = 0; f.kHoldT = 0; f.wHoldT = 0; f.dHoldT = 0; f.lHoldT = 0; f.eHoldT = 0;
    }
    if (game.input) {
      // 只清邊緣緩衝（保留玩家手指正按住的 down 實體鍵，放開定格瞬間無縫接手！）
      if (game.input.buf) game.input.buf.length = 0;
    }
  }

  getSnapshot(nowSec = 0) {
    return {
      mode: this.mode,
      tookOverThisMatch: this.tookOverThisMatch,
      lockedInfo: this.lockedInfo ? Object.assign({}, this.lockedInfo) : null,
      freezeRemaining: this.freezeRemaining,
      freezeBanner: this.freezeBanner,
      freezeClutch: this.freezeClutch,
      toggleCooldownRemaining: this.getCooldownRemaining(nowSec),
      toggleCount: this.toggleCount,
    };
  }
}

export const OverdriveTakeoverController = {
  version: '1.0.0',
  TAKEOVER_DEFAULTS,
  evaluateTakeoverTier,
  TakeoverController,
};

if (typeof globalThis !== 'undefined') {
  globalThis.OverdriveTakeoverController = OverdriveTakeoverController;
}
if (typeof window !== 'undefined') {
  window.OverdriveTakeoverController = OverdriveTakeoverController;
}

export default OverdriveTakeoverController;
