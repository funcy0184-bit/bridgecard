'use strict';
// =====================================================================
// V4.4 OVERDRIVE IMPACT：緣攀翻（Ledge Mantle）——上完整建築不卡牆角
//   空中、按著朝牆的方向、身體旁邊是牆，而且牆頂離頭頂不到 reachPx（35 px）→ 直接翻上牆頂站好
//   牆頂上面要有一個人站得下的空間才翻；樓板（單向板）邊緣一樣可以翻上去
//   下建築：樓板與屋頂都是單向板（O3），站上面按 S＋Space 往下穿；貼牆往下＝滑牆（mobility.js）
// 數值：trackA.overdriveImpact.ledge
// 載入：一般 <script>（全域多出 Ledge）；在 jump.js 之後；fighter.locomotion 呼叫
// =====================================================================
const Ledge = {
  // 回傳翻上去的牆頂 y（腳底）；沒翻回傳 null
  tryMantle(f, dir) {
    if (!dir || f.onGround || f.launched || f.grabTarget || f.carried || f.ko) return null;
    const P = (typeof RockCombat !== 'undefined' ? RockCombat.P() : TUNE.trackA.overdriveImpact).ledge;
    const w = f.g.world, cs = C.CELL, px = f.x + dir * (f.w / 2 + P.probePx), head = f.y - f.h;
    // 身體旁邊要有牆（胸口或腰的高度）
    let y0 = null;
    for (const y of [f.y - 30, f.y - 50, f.y - 70]) if (w.solidAt(px, y)) { y0 = y; break; }
    if (y0 === null) return null;
    // 從那裡往上找牆頂（第一個空格的下緣）；超過頭頂 reachPx 還沒到頂＝牆太高，不翻
    let top = null;
    for (let y = y0; y >= head - P.reachPx - cs; y -= 4) if (!w.solidAt(px, y)) { top = (Math.floor(y / cs) + 1) * cs; break; }
    if (top === null || top < head - P.reachPx || top > f.y - 8) return null;
    // 牆頂上站得下：新位置的身體範圍全空
    const nx = px + dir * (f.w / 2 - P.probePx + 2);
    for (let y = top - f.h + 2; y <= top - 2; y += 8) for (const x of [nx - f.w / 2 + 1, nx, nx + f.w / 2 - 1]) if (w.solidAt(x, y)) return null;
    f.x = nx; f.y = top; f.vx = 0; f.vy = 0; f.onGround = true; f.airJumps = 1; f.airDash = 1; f.coyote = 0; f.wallSlide = false;
    f.setState('idle');
    if (f.g.dustFX) f.g.dustFX(f.x, f.y, 4, 0.4);
    f.mantledAt = f.g.time;
    return top;
  },
};
