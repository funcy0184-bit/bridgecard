// 物理：重力、浮力、摩擦、彈性、互撞。重力可以朝任何一個正方向，所以全部用「下」和「側」來算，不寫死 x/y。
// 單位：世界像素、秒。一格材質＝2 像素。
import { CELL } from "./cells.js";
import { clamp } from "./rng.js";
export const G = 620; // 重力倍率 1 的時候，每秒增加多少速度

// 身體有沒有卡在會擋人的材質裡；有的話回傳是哪種材質
export function boxHit(W, x, y, hw, hh) {
  const C = W.cells, B = W.db.M.block, w = C.w, x0 = Math.floor((x - hw) / CELL), x1 = Math.floor((x + hw - 0.01) / CELL), y0 = Math.floor((y - hh) / CELL), y1 = Math.floor((y + hh - 0.01) / CELL);
  if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= C.h) return C.edge;
  for (let j = y0; j <= y1; j++) for (let i = x0, k = j * w + x0; i <= x1; i++, k++) if (B[C.m[k]]) return C.m[k];
  return 0;
}
const isFlyer = e => e.sp.move.type === "fly" || e.sp.move.type === "float";

export function physics(W, e, dt) {
  const b = e.sp.body, M = W.db.M, st = e.st;
  // --- 重力與方向 ---
  let gs = b.gravity;
  if (isFlyer(e) && e.sp.kind !== "object" && !st.wet && !st.frozen) gs = e.asleep ? (e.sp.move.type === "float" ? gs * 0.15 : gs) : 0;
  if (st.possessed) gs *= -0.12;
  if (e.held) gs = 0;
  let gx = W.g.x * G * gs, gy = W.g.y * G * gs;
  const horiz = Math.abs(W.g.x) > Math.abs(W.g.y), sign = Math.sign((horiz ? W.g.x : W.g.y) * (b.gravity || 1)) || 1;
  const dx = e.dx = horiz ? sign : 0, dy = e.dy = horiz ? 0 : sign;               // 下
  const hw = e.hw = (horiz ? e.h : e.w) / 2, hh = e.hh = (horiz ? e.w : e.h) / 2; // 躺著的時候寬高互換
  // --- 液體 ---
  let wetN = 0, dens = 0, visc = 0, liq = 0;
  for (let k = -2; k <= 2; k++) { const c = W.cells.get((e.x + dx * k * hw * 0.42) / CELL | 0, (e.y + dy * k * hh * 0.42) / CELL | 0); if (M.state[c] === 3) { wetN++; dens += M.dens[c]; visc += M.visc[c]; liq = c; } }
  e.sub = wetN / 5; e.liquid = liq;
  if (wetN) { dens /= wetN; visc /= wetN; const lift = clamp(e.sub * dens / b.density, 0, 2); if (!b.phase) { gx *= 1 - lift; gy *= 1 - lift; } }
  const swim = e.sp.move.type === "swim" && e.sub > 0.3 && !st.frozen && !e.asleep;
  if (swim) gx = gy = 0;
  e.vx += gx * dt; e.vy += gy * dt;
  // --- 自己出力 ---
  const lat = v => horiz ? v.y : v.x, ctl = e.ctl;
  if (!e.held && !st.frozen) {
    if ((isFlyer(e) || swim) && !e.asleep) { const k = 1 - Math.exp(-dt * (swim ? 3.5 : 3)); e.vx += (ctl.x - e.vx) * k; e.vy += (ctl.y - e.vy) * k; }
    else if (ctl.lat || e.grounded) {
      const grip = e.grounded ? clamp(e.fric * (e.sp.move.type === "roll" ? 3 : 14), 0.7, 14) : 2.2, k = 1 - Math.exp(-dt * grip), v = horiz ? e.vy : e.vx, n = v + (ctl.lat * (e.sub > 0.4 ? 0.6 : 1) + (e.on ? lat({ x: e.on.vx, y: e.on.vy }) : 0) - v) * k;
      if (horiz) e.vy = n; else e.vx = n;
    }
    if (ctl.jump && (e.grounded || e.sub > 0.4)) { const j = ctl.jump * (e.sub > 0.4 ? 0.7 : 1); if (horiz) e.vx = -dx * j; else e.vy = -dy * j; e.grounded = false; e.on = null; e.squash = -0.25; }
  } else if (st.frozen && e.grounded) { const k = Math.exp(-dt * 0.3); if (horiz) e.vy *= k; else e.vx *= k; }
  ctl.jump = 0;
  // --- 阻力 ---
  const drag = W.dim.drag + (wetN ? e.sub * visc : 0) + (b.mass < 0.6 ? 0.8 : 0), q = Math.exp(-drag * dt);
  e.vx *= q; e.vy *= q;
  const sp = Math.hypot(e.vx, e.vy); if (sp > 900) { e.vx *= 900 / sp; e.vy *= 900 / sp; }
  if (!Number.isFinite(e.vx + e.vy)) { e.vx = e.vy = 0; }
  // --- 移動 ---
  e.wasGrounded = e.grounded; e.grounded = false; e.blocked = false; e.on = null;
  const mx = e.vx * dt, my = e.vy * dt;
  if (b.phase && !e.held) { e.x = clamp(e.x + mx, hw + 4, W.pw - hw - 4); e.y = clamp(e.y + my, hh + 4, W.ph - hh - 4); }
  else {
    const stuck = boxHit(W, e.x, e.y, hw, hh);
    if (stuck) unbury(W, e, dt);
    else { slide(W, e, horiz ? my : mx, !horiz, dx, dy); fall(W, e, horiz ? mx : my, horiz, sign); }
  }
  if (e.squash) { e.squash *= Math.exp(-dt * 9); if (Math.abs(e.squash) < 0.01) e.squash = 0; }
  // 傾斜角：順著重力站好（重力往上時會頭下腳上）
  const want = Math.atan2(-dx, dy); let d = want - e.rot; d = Math.atan2(Math.sin(d), Math.cos(d)); e.rot += d * (1 - Math.exp(-dt * 10));
}

// 側向：一次走 1 像素，遇到小階梯自動踩上去
function slide(W, e, d, alongX, dx, dy) {
  const s = Math.sign(d); let left = Math.abs(d);
  while (left > 0) {
    const q = Math.min(1, left) * s, nx = e.x + (alongX ? q : 0), ny = e.y + (alongX ? 0 : q); left -= 1;
    if (!boxHit(W, nx, ny, e.hw, e.hh)) { e.x = nx; e.y = ny; continue; }
    let up = 0;
    if (e.wasGrounded || e.sub > 0.2 || e.sp.move.type === "fly" || e.sp.move.type === "float") for (let k = 1; k <= 7; k++) if (!boxHit(W, nx - dx * k, ny - dy * k, e.hw, e.hh)) { up = k; break; }
    if (up) { e.x = nx - dx * up; e.y = ny - dy * up; continue; }
    const v = alongX ? e.vx : e.vy, m = boxHit(W, nx, ny, e.hw, e.hh), r = clamp(e.sp.body.bounce + W.db.M.bounce[m] + W.dim.bounce, 0, 0.9);
    if (alongX) e.vx = Math.abs(v) > 90 ? -v * r : 0; else e.vy = Math.abs(v) > 90 ? -v * r : 0;
    e.blocked = true; if (Math.abs(v) > 260) W.impact(e, Math.abs(v), m);
    return;
  }
}
// 重力方向：落地、彈起來、踩著走下坡
function fall(W, e, d, alongX, sign) {
  const s = Math.sign(d) || sign; let left = Math.abs(d);
  while (left > 0) {
    const q = Math.min(1, left) * s, nx = e.x + (alongX ? q : 0), ny = e.y + (alongX ? 0 : q); left -= 1;
    const m = boxHit(W, nx, ny, e.hw, e.hh);
    if (!m) { e.x = nx; e.y = ny; continue; }
    const v = alongX ? e.vx : e.vy, a = Math.abs(v);
    if (s === sign) {
      const r = e.asleep || e.st.frozen ? 0 : clamp(e.sp.body.bounce + W.db.M.bounce[m] + W.dim.bounce, 0, 0.88);
      e.fric = W.db.M.fric[m] * e.sp.body.friction * (e.st.wet ? 0.7 : 1); e.floor = m;
      if (a > 60 && !e.wasGrounded) { e.squash = clamp(a / 900, 0.05, 0.45); W.impact(e, a, m); }
      const back = a * r > 42 ? -v * r : 0; if (alongX) e.vx = back; else e.vy = back;
      if (!back) e.grounded = true;
    } else if (alongX) e.vx = 0; else e.vy = 0;
    return;
  }
  // 走下坡時貼著地，不要一路騰空
  const vd = (alongX ? e.vx : e.vy) * sign;
  if (e.wasGrounded && vd >= 0 && vd < 120) for (let k = 1; k <= 4; k++) if (boxHit(W, e.x + (alongX ? k * sign : 0), e.y + (alongX ? 0 : k * sign), e.hw, e.hh)) { if (alongX) e.x += (k - 1) * sign; else e.y += (k - 1) * sign; e.grounded = true; if (alongX) e.vx = 0; else e.vy = 0; break; }
}
// 被埋住：往反重力方向鑽出來
function unbury(W, e, dt) {
  for (let k = 1; k <= 12; k++) for (const [sx, sy] of [[-e.dx, -e.dy], [e.dy, e.dx], [-e.dy, -e.dx], [e.dx, e.dy]]) if (!boxHit(W, e.x + sx * k, e.y + sy * k, e.hw, e.hh)) { e.x += sx * k; e.y += sy * k; e.vx *= 0.3; e.vy *= 0.3; return; }
  e.x = clamp(e.x - e.dx * 90 * dt, e.hw + 4, W.pw - e.hw - 4); e.y = clamp(e.y - e.dy * 90 * dt, e.hh + 4, W.ph - e.hh - 4); e.vx = e.vy = 0;
}

// 兩個身體碰在一起：分開、交換動量。回傳有沒有碰到（互動系統要用）
export function collide(W, a, b) {
  if (a.sp.keeper || b.sp.keeper || a.cap || b.cap) return false; // 格主不會擋路
  const ox = a.hw + b.hw - Math.abs(a.x - b.x), oy = a.hh + b.hh - Math.abs(a.y - b.y);
  if (ox <= -2 || oy <= -2) return false;
  if (ox <= 0 || oy <= 0 || a.sp.body.phase || b.sp.body.phase || a.carried || b.carried) return true;
  const ma = a.sp.body.mass * a.scale ** 2, mb = b.sp.body.mass * b.scale ** 2, ia = a.held ? 0 : 1 / ma, ib = b.held ? 0 : 1 / mb, sum = ia + ib; if (!sum) return true;
  const horiz = !!a.dx, alongX = ox < oy, s = alongX ? Math.sign(a.x - b.x) || 1 : Math.sign(a.y - b.y) || 1, o = Math.min(alongX ? ox : oy, 6);
  const isDown = alongX === horiz, k = isDown ? 0.9 : 0.35; // 上下疊要站得穩，左右擠可以慢慢分開
  const shove = (e, d) => { const nx = e.x + (alongX ? d : 0), ny = e.y + (alongX ? 0 : d); if (!boxHit(W, nx, ny, e.hw, e.hh)) { e.x = nx; e.y = ny; return true; } return false; };
  const da = s * o * k * ia / sum, db = -s * o * k * ib / sum;
  const okA = shove(a, da), okB = shove(b, db); if (!okA) shove(b, -s * o * k); if (!okB) shove(a, s * o * k);
  const va = alongX ? a.vx : a.vy, vb = alongX ? b.vx : b.vy, rel = (va - vb) * s;
  if (rel < 0) {
    const e = clamp(Math.max(a.sp.body.bounce, b.sp.body.bounce) + W.dim.bounce * 0.5, 0, 0.95), j = -(1 + (rel < -70 ? e : 0)) * rel / sum;
    if (alongX) { a.vx += s * j * ia; b.vx -= s * j * ib; } else { a.vy += s * j * ia; b.vy -= s * j * ib; }
  }
  if (isDown) { // 站在別人頭上
    const g = alongX ? a.dx : a.dy, top = s * g < 0 ? a : b, base = top === a ? b : a;
    if (!top.held && !(top.sp.move.type === "fly" && !top.asleep)) { top.grounded = true; top.on = base; top.fric = 0.8; }
  }
  return true;
}
