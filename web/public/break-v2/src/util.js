'use strict';
// =====================================================================
// 共用數學與輔助工具
// =====================================================================
const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sgn = v => (v < 0 ? -1 : 1);
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const approach = (v, target, delta) => (v < target ? Math.min(target, v + delta) : Math.max(target, v - delta));
// 2v2 組隊：同一隊（含自己）回傳 true。1v1 時 team 就是 idx（0／1），行為跟原本「owner === f」一樣
const sameTeam = (a, b) => !!a && !!b && (a === b || (a.team !== undefined && a.team === b.team));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function normAng(a) {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
function seeded(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * k), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * k), 0, 255);
  const b = clamp(Math.round((n & 255) * k), 0, 255);
  return `rgb(${r},${g},${b})`;
}

// 集中參數驗證器：缺鍵即回傳錯誤清單
function validateTuning(t) {
  const bad = [];
  if (!t || typeof t !== 'object') return ['tuning 不是物件'];
  const reqSections = ['physics', 'movement', 'input', 'charge', 'combat', 'director', 'hitstopMs', 'slowmo', 'camera', 'destruction', 'fx', 'characters'];
  for (const s of reqSections) if (!t[s] || typeof t[s] !== 'object') bad.push(`缺少區段 ${s}`);
  if (t.characters) {
    for (const id of ['breaker', 'hyakki', 'earthking']) {
      if (!t.characters[id]) bad.push(`缺少角色 ${id}`);
    }
  }
  if (t.charge && !(t.charge.maxTimeSec > 0)) bad.push('charge.maxTimeSec 要 > 0');
  if (t.input && !(t.input.holdThresholdSec > 0)) bad.push('input.holdThresholdSec 要 > 0');
  if (t.camera && !t.camera.shakeTiers) bad.push('缺少 camera.shakeTiers');
  if (t.fx && (!t.fx.ono || !(t.fx.ono.maxOnScreen >= 1))) bad.push('缺少 fx.ono');
  if (t.combat && !t.combat.stoneHoming) bad.push('缺少 combat.stoneHoming');
  if (t.combat && !t.combat.impStoneSynergy) bad.push('缺少 combat.impStoneSynergy');
  if (t.characters && t.characters.breaker && !t.characters.breaker.allKeyCharge) bad.push('缺少 breaker.allKeyCharge');
  if (t.characters && t.characters.hyakki && !t.characters.hyakki.ability.alleyOop) bad.push('缺少 hyakki.ability.alleyOop');
  return bad;
}

// Guarded fallback when a legacy test harness loads util.js without configResolver.js.
// In index.html and modern tests, configResolver.js loads immediately after util.js and replaces these.
if (typeof globalThis !== 'undefined' && typeof globalThis.getFighterConfig !== 'function') {
  const _fbClone = o => (o === null || typeof o !== 'object' ? o : Array.isArray(o) ? o.map(_fbClone) : Object.fromEntries(Object.keys(o).map(k => [k, _fbClone(o[k])])));
  const _fbAttach = (cfg, charId) => {
    if (!cfg || typeof cfg !== 'object') return cfg;
    const ch = cfg.characters || {}, cb = cfg.combat || {};
    const sc = {
      prism: ch.prism && ch.prism.ability, anchor: ch.anchor && ch.anchor.ability,
      nitro: ch.nitro && ch.nitro.ability, wormhole: ch.wormhole && ch.wormhole.ability,
      polarity: ch.polarity && ch.polarity.ability, colossus: ch.colossus && ch.colossus.ability,
      stasis: ch.stasis && ch.stasis.ability, earth: ch.earthking && ch.earthking.ability,
      earthking: ch.earthking && ch.earthking.ability,
      earthRocks: ch.earthking && ch.earthking.ability && ch.earthking.ability.earthRocks,
      hyakki: ch.hyakki && ch.hyakki.ability, breaker: ch.breaker && ch.breaker.ability,
      allKeyCharge: ch.breaker && ch.breaker.allKeyCharge,
      chakra: cb.chakra, regen: cb.regen, combo: cb.combo,
      stoneHoming: cb.stoneHoming, impStoneSynergy: cb.impStoneSynergy, projectileRole: cb.projectileRole,
      char: (charId && ch[charId]) || ch.breaker || null,
    };
    for (const k of Object.keys(sc)) if (sc[k] !== undefined) Object.defineProperty(cfg, k, { value: sc[k], writable: true, enumerable: false, configurable: true });
    if (cb) Object.defineProperty(cfg, 'maxHp', { enumerable: false, configurable: true, get() { return cb.hp; }, set(v) { cb.hp = v; } });
    return cfg;
  };
  globalThis.initDefaultLv5Config = tune => { globalThis.DEFAULT_LV5_CONFIG = _fbClone(tune); return globalThis.DEFAULT_LV5_CONFIG; };
  globalThis.syncDefaultLv5FromTune = tune => globalThis.initDefaultLv5Config(tune);
  globalThis.recomputeResolvedConfig = (f, lv5) => {
    if (!f) return null;
    const src = lv5 || globalThis.DEFAULT_LV5_CONFIG || (f.g && f.g.tune);
    if (!Array.isArray(f.activeModifiers)) f.activeModifiers = [];
    const charId = f.charId || (f.ch && f.ch.id) || 'breaker';
    f.baseConfig = _fbClone(src || {});
    f.resolvedConfig = _fbAttach(_fbClone(f.baseConfig), charId);
    if (f.resolvedConfig.characters) f.ch = f.resolvedConfig.characters[charId] || f.resolvedConfig.characters.breaker || f.ch;
    return f.resolvedConfig;
  };
  globalThis.getFighterConfig = (f, g) => (f && f.resolvedConfig) || (f && f.g && f.g.tune ? globalThis.recomputeResolvedConfig(f) : ((g && g.tune) || globalThis.DEFAULT_LV5_CONFIG));
  globalThis.getAbilityConfig = (ent, k, g) => {
    if (ent && ent.resolvedConfig) return ent.resolvedConfig[k] || (ent.resolvedConfig.characters && ent.resolvedConfig.characters[k] && ent.resolvedConfig.characters[k].ability) || {};
    if (ent && ent.cfg && typeof ent.cfg === 'object') return ent.cfg;
    if (ent && ent.owner && ent.owner.resolvedConfig) return ent.owner.resolvedConfig[k] || (ent.owner.resolvedConfig.characters && ent.owner.resolvedConfig.characters[k] && ent.owner.resolvedConfig.characters[k].ability) || {};
    const src = (g && g.tune) || (ent && ent.g && ent.g.tune) || globalThis.DEFAULT_LV5_CONFIG;
    const key = k === 'earth' ? 'earthking' : k;
    return (src && src.characters && src.characters[key] && src.characters[key].ability) || {};
  };
  globalThis.getLiveConfigFlag = (f, g, dotPath, fallback) => {
    const game = g || (f && f.g);
    const read = obj => dotPath.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), obj);
    const v = game && game.tune ? read(game.tune) : undefined;
    if (v !== undefined) return v;
    const rv = read(globalThis.getFighterConfig(f, g));
    return rv !== undefined ? rv : fallback;
  };
}

