// 地下賭場｜等級鎖：Lv1～Lv4 還沒「解鎖」的招真的放不出來
// 只看角色身上的 aiCapabilities（賭場開戰時才有、離場就清掉），所以一般模式、線上與訓練場完全不受影響。
// 做法：在招式入口外面包一層檢查，不改招式本身。可以重複呼叫：進階招模組是開打後才建立的，每一步補掛一次。

const locked = (f, flag) => !!(f && f.aiCapabilities && f.aiCapabilities[flag] === false);
const isArch = (f, arch) => !!(f && f.aiCapabilities && f.aiCapabilities.archetype === arch);

// [物件, 方法, 解鎖旗標, 取得施放者, 鎖住時的回傳值]
const GATES = g => [
  [g.abilities, 'triggerAlleyOop', 'canAlleyOop', a => a[0] && a[0].owner, false],
  [g.abilities, 'triggerChainTremor', 'canChainTremor', a => a[0], 0],
  [g.abilities, 'spawnBulldozerSlab', 'canBulldozerSlab', a => a[0], null],
  [g.abilities, 'consumeOrbitRock', 'canOrbitGuard', a => a[0], false],
  [g.skillUpgrades, 'nightParade', 'canNightParade', a => a[0], null],
  [g.skillUpgrades, 'chainShatter', 'canChainShatter', a => a[0], undefined],
  [g.advancedMovesB2, 'triggerSummonerPincer', 'canCrossPincer', a => a[0], undefined],
  [g.v5Moves, 'stoneStep', 'canStoneStep', a => a[0], false],
  [g.v5Moves, 'orbitClamp', 'canOrbitClamp', a => a[0], null],
  [g.v5Moves, 'rubbleGauntlet', 'canRubbleGauntlet', a => a[0], null],
  [g.v5Moves, 'feintWarp', 'canFeintWarp', a => a[0], false],
  [g.v5Moves, 'shatterSnipe', 'canShatterSnipe', a => a[0], null],
  [g.v5Moves, 'alleyDunk', 'canAlleyDunk', a => a[0], null],
];

const done = new WeakMap(); // 物件 → 已經上鎖的方法名（不能靠函式本身認，別的模組可能再包一層）
function wrap(obj, name, fn) {
  const orig = obj && obj[name];
  if (typeof orig !== 'function') return;
  if (!done.has(obj)) done.set(obj, new Set());
  if (done.get(obj).has(name)) return;
  done.get(obj).add(name);
  obj[name] = function (...a) { return fn.call(this, orig, a); };
}

export function installLevelGates(g) {
  for (const [obj, name, flag, who, no] of GATES(g)) {
    wrap(obj, name, function (orig, a) { return locked(who(a), flag) ? no : orig.apply(this, a); });
  }
  // 反震保齡球只管全鍵蓄力系；鏡界碎鏡也會借用同一支函式
  wrap(g.abilities, 'convertImpToBowlingMissile', function (orig, a) {
    return isArch(a[0], 'OVERCHARGE') && locked(a[0], 'canImpBowling') ? false : orig.apply(this, a);
  });
  // 還不會碎鏡：長按就當成一般架鏡，查克拉不會白花
  // 鏡界折角衝刺撞到人時，身體互推會先把兩人隔開 2px，突襲就永遠判定不到。賭場裡讓身體往前貼上去
  wrap(g.prism, 'update', function (orig, a) {
    for (const f of this.g.fighters) {
      const o = f.opp;
      if (f.aiCapabilities && f.prismStrikeT > 0 && f.state === 'dodge' && o && !o.ko && Math.abs(o.y - f.y) < 80 && (o.x - f.x) * f.vx > 0 && Math.abs(o.x - f.x) < (f.w + o.w) / 2 + 12) f.x = o.x - Math.sign(f.vx) * (f.w + o.w) / 2;
    }
    return orig.apply(this, a);
  });
  wrap(g.prism, 'shatterNova', function (orig, a) {
    return locked(a[0], 'canShatterNova') ? this.placeMirror(a[0], 0) : orig.apply(this, a);
  });
  // 還不會叫巨骸：滿蓄降成一般編隊；還不會叫冥鴉：改叫影獸
  wrap(g.abilities, 'castHyakki', function (orig, a) {
    const f = a[0];
    if (locked(f, 'canSummonGiant')) a[1] = Math.min(a[1] || 0, 0.94);
    const had = new Set(this.shikigami), r = orig.apply(this, a), o = f && f.opp;
    // 賭場前幾戰打不高：學了冥鴉，人只要還在空中就叫得出來
    if (f && f.aiCapabilities && f.aiCapabilities.canSummonCrow === true && isArch(f, 'SUMMONER') && o && !o.onGround && o.launched) {
      const s = this.shikigami.find(x => x.owner === f && !had.has(x) && x.species === 'hound');
      if (s) { s.species = s.role = 'crow'; s.y -= 96; }
    }
    if (locked(f, 'canSummonCrow')) {
      for (const s of this.shikigami) if (s.owner === f && s.species === 'crow') s.species = s.role = 'hound';
    }
    return r;
  });
  // 怨念回氣：先把被打爆的小鬼從追蹤名單拿掉，就不會回氣
  wrap(g.skillUpgrades, 'stepSummoner', function (orig, a) {
    for (const s of this.prevMinions) if (locked(s.owner, 'canDeathGrudgeChakra')) this.prevMinions.delete(s);
    return orig.apply(this, a);
  });
  // Lv1 沒有流派：格擋與抓摔都是最普通的版本
  wrap(g, 'applyArchetypeParryBonus', function (orig, a) { return locked(a[0], 'canUseSkill') ? undefined : orig.apply(this, a); });
  wrap(g.abilities, 'throwInteract', function (orig, a) {
    const f = a[0];
    if (!locked(f, 'canUseSkill')) return orig.apply(this, a);
    const id = f.charId, own = Object.prototype.hasOwnProperty.call(f, 'archetype'), arch = f.archetype;
    f.charId = 'nobody'; f.archetype = 'NONE';
    try { return orig.apply(this, a); } finally { f.charId = id; if (own) f.archetype = arch; else delete f.archetype; }
  });
  for (const f of g.fighterPool || []) {
    wrap(f, 'isOvercharge', function (orig, a) { return locked(this, 'canUseSkill') ? false : orig.apply(this, a); });
    // 還沒覺醒：按術就是用力揮一記重拳，不花查克拉
    wrap(f, 'releaseSkill', function (orig, a) {
      if (!locked(this, 'canUseSkill')) return orig.apply(this, a);
      const [u, dirX, dirY] = a, heavy = typeof CombatDirector !== 'undefined' && CombatDirector.pickHeavyMove(this, dirY);
      this.skillCd = 1.1;
      if (heavy) this.startMove(heavy, Math.min(u || 0, 0.3), dirX, dirY, false);
      else this.setState(this.onGround ? 'idle' : 'air');
      return { kind: 'barehand' };
    });
    wrap(f, 'triggerThermalMomentum', function (orig, a) { return locked(this, 'canThermalMomentum') ? undefined : orig.apply(this, a); });
    wrap(f, 'releaseIronWave', function (orig, a) { return locked(this, 'canIronWave') ? undefined : orig.apply(this, a); });
    wrap(f, 'hasLightArmor', function (orig, a) { return locked(this, 'canLightArmor') ? false : orig.apply(this, a); });
  }
}

// 沒有獨立入口、只靠冷卻或計時判斷的招：鎖住期間讓它一直在冷卻
export function stepLevelGates(g) {
  installLevelGates(g);
  for (const f of g.fighters || []) {
    if (!f.aiCapabilities) continue;
    if (locked(f, 'canUseSkill')) { f.thermalT = 0; if (f.chakra < 45) f.chakra = 45; }   // 查克拉還沒用處，電腦也不必停下來聚氣
    if (locked(f, 'canThermalMomentum') && f.thermalT > 0) f.thermalT = 0;
    if (isArch(f, 'OVERCHARGE') && locked(f, 'canThermalCancel')) f._upSlideCd = 1;
    if (isArch(f, 'SUMMONER') && locked(f, 'canCrossPincer')) f._upWarpCd = 1;
    if (isArch(f, 'PRISM') && locked(f, 'canMirrorWarp')) f._upWarpCd = 1;
    if (isArch(f, 'PRISM') && locked(f, 'canCorridorLock') && f.opp) f.opp._v5CorridorCd = 1;
    if (isArch(f, 'EARTH')) f._upRefillCd = locked(f, 'canWallRefillRock') ? Infinity : (f._upRefillCd === Infinity ? 0 : f._upRefillCd);
  }
}

export function clearLevelGates(g) {
  for (const f of g.fighterPool || g.fighters || []) f._upSlideCd = f._upWarpCd = f._v5CorridorCd = f._upRefillCd = 0;
}
