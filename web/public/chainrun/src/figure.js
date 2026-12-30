// 火柴人骨架：所有角色共用同一組關節點，站著時由程式動畫擺姿勢，倒地時由物理接手。
import { clamp } from "./base.js";
export const J = { NECK: 0, HIP: 1, HEAD: 2, ELL: 3, HAL: 4, ELR: 5, HAR: 6, KNL: 7, FTL: 8, KNR: 9, FTR: 10 };
export const NJ = 11;
export const LEN = { torso: 32, head: 11, arm: 15, leg: 20.5, hip: 40 };
// 布娃娃的肢段：[父關節, 子關節, 長度]
export const LINKS = [[0, 2, 11], [0, 3, 15], [3, 4, 15], [0, 5, 15], [5, 6, 15], [1, 7, 20.5], [7, 8, 20.5], [1, 9, 20.5], [9, 10, 20.5]];

const put = (o, i, x, y) => { o[i * 2] = x; o[i * 2 + 1] = y; };
function ik(o, joint, end, ax, ay, bx, by, l, bend) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || .01;
  if (d > l * 2 - .1) { const k = (l * 2 - .1) / d; dx *= k; dy *= k; d = l * 2 - .1; }
  const h = Math.sqrt(Math.max(0, l * l - d * d / 4)) * bend;
  put(o, joint, ax + dx / 2 + dy / d * h, ay + dy / 2 - dx / d * h);
  put(o, end, ax + dx, ay + dy);
}
/* p: x, y(腳底), s 體型, f 面向, ph 跑步相位, run 0..1, md 移動方向, air, vy, lean 前傾弧度, crouch 0..1,
      armL / armR: null 或 {a 角度, e 伸長 0..1}
      玩家另外給 lw 世界座標的前傾、uf 上半身朝向 -1..1、stride 步幅、skid 煞車 0..1 */
export function pose(o, p) {
  const { x, y, s, f, ph, run, md = f, air, vy = 0, lean = 0, crouch = 0, t = 0, uf = f, stride = 23, skid = 0 } = p, L = p.lw ?? lean * f;
  const breathe = Math.sin(t * 2.4) * (1 - run) * 1.1;
  const bob = air ? 0 : Math.abs(Math.sin(ph)) * 4 * run;
  const hx = x - Math.sin(L) * 9 * s, hy = y - (LEN.hip - crouch * 17 - run * 2 + bob) * s;
  const nx = hx + Math.sin(L) * LEN.torso * s, ny = hy - Math.cos(L) * (LEN.torso - crouch * 4 + breathe) * s;
  put(o, 1, hx, hy); put(o, 0, nx, ny);
  put(o, 2, nx + Math.sin(L * 1.2 + .12 * uf) * LEN.head * s, ny - Math.cos(L * 1.2) * LEN.head * s);
  const leg = LEN.leg * s;
  if (air) {
    const up = clamp(-vy / 700, -1, 1);
    const rise = Math.max(0, up), drop = Math.max(0, -up); // 上升收腿，下墜伸腿準備落地
    ik(o, 7, 8, hx, hy, hx + f * (14 + rise * 3 - drop * 5) * s, hy + (25 - rise * 9 + drop * 12) * s, leg, f);
    ik(o, 9, 10, hx, hy, hx - f * (11 + rise * 2 + drop * 3) * s, hy + (31 - rise * 4 + drop * 7) * s, leg, f);
  } else for (let i = 0; i < 2; i++) {
    const a = ph + i * Math.PI, st = 1 - run;
    const fx = hx + Math.cos(a) * stride * run * md * s + ((i ? -9 : 9) * f * (1 + crouch * .8) + (i ? -4 : 20) * md * skid) * st * s + Math.sin(L) * 9 * s * st;
    const fy = y - Math.max(0, -Math.sin(a)) * 16 * run * s;
    ik(o, i ? 9 : 7, i ? 10 : 8, hx, hy, fx, fy, leg, f);
  }
  const al = LEN.arm * s;
  for (let i = 0; i < 2; i++) {
    const arm = i ? p.armR : p.armL;
    const sx = nx + (i ? -3.5 : 3.5) * uf * s; let tx, ty; // 肩膀跟著上半身轉
    if (arm) { tx = sx + Math.cos(arm.a) * al * 2 * arm.e; ty = ny + 3 * s + Math.sin(arm.a) * al * 2 * arm.e; }
    else {
      const sw = Math.cos(ph + (i ? 0 : Math.PI)) * 17 * run;
      tx = sx + (f * (i ? -3 : 7) + sw * md) * s; ty = ny + (air ? 8 - vy * .008 : 23 - Math.abs(sw) * .35 + breathe) * s;
      if (air) tx += (i ? -1 : 1) * 12 * f * s;
    }
    ik(o, i ? 5 : 3, i ? 6 : 4, sx, ny + 3 * s, tx, ty, al, uf < 0 ? 1 : -1);
  }
  return o;
}

/* 布娃娃四肢：verlet 點，跟著軀幹兩塊剛體跑。
   muscle 會把四肢往自然姿勢拉一點點，看起來像還在掙扎。 */
export class Limbs {
  constructor() { this.p = new Float32Array(NJ * 2); this.q = new Float32Array(NJ * 2); this.a = new Float32Array(NJ * 2); }
  copy(src) { this.p.set(src); this.q.set(src); }
  kick(vx, vy, h) { for (let i = 0; i < NJ; i++) { this.q[i * 2] = this.p[i * 2] - vx * h; this.q[i * 2 + 1] = this.p[i * 2 + 1] - vy * h; } }
  step(h, s, neck, hip, ang, g, muscle, f, ray) {
    const { p, q } = this, damp = Math.pow(.35, h);
    p[0] = neck.x; p[1] = neck.y; p[2] = hip.x; p[3] = hip.y;
    const bx = this.a; // 這一步開始前的位置：拿來做地形碰撞
    bx.set(p);
    const ca = Math.cos(ang), sa = Math.sin(ang), m = muscle * h * 14;
    for (let i = 2; i < NJ; i++) {
      const k = i * 2, vx = (p[k] - q[k]) * damp, vy = (p[k + 1] - q[k + 1]) * damp;
      q[k] = p[k]; q[k + 1] = p[k + 1];
      p[k] += clamp(vx, -60, 60); p[k + 1] += clamp(vy, -60, 60) + g * h * h;
      const r = REST[i], ox = i > 6 ? hip.x : neck.x, oy = i > 6 ? hip.y : neck.y, rx = r[0] * f * s, ry = r[1] * s;
      p[k] += (ox + rx * ca - ry * sa - p[k]) * m; p[k + 1] += (oy + rx * sa + ry * ca - p[k + 1]) * m;
    }
    const stiff = 1 - Math.pow(.02, h * 10);
    p[4] += (neck.x + sa * 11 * s - p[4]) * stiff; p[5] += (neck.y - ca * 11 * s - p[5]) * stiff; // 脖子
    for (let it = 0; it < 4; it++) for (const [a, b, l0] of LINKS) {
      const l = l0 * s, A = a * 2, B = b * 2, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], d = Math.hypot(dx, dy) || .01, e = (d - l) / d;
      if (a < 2) { p[B] -= dx * e; p[B + 1] -= dy * e; }
      else { p[A] += dx * e * .4; p[A + 1] += dy * e * .4; p[B] -= dx * e * .6; p[B + 1] -= dy * e * .6; }
    }
    if (ray) for (let i = 2; i < NJ; i++) {
      const k = i * 2, dx = p[k] - bx[k], dy = p[k + 1] - bx[k + 1];
      if (dx * dx + dy * dy < .2 && (i & 1)) continue;
      const hit = ray(bx[k], bx[k + 1] - 1, p[k] + Math.sign(dx) * 2, p[k + 1] + 3);
      if (hit) { p[k] = hit.x + hit.nx * 3; p[k + 1] = hit.y + hit.ny * 3; q[k] = p[k] - dx * .3 * Math.abs(hit.ny); q[k + 1] = p[k + 1]; }
    }
  }
}
const REST = [0, 0, [0, -11], [9, 9], [16, 20], [-9, 9], [-14, 20], [10, 17], [7, 36], [-6, 19], [-14, 36]];
