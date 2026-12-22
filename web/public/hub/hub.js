// 蟲洞遊樂場：把 games.js 的清單畫成一座座像素浮空島，加上背景宇宙、標題和跳進門的轉場
import { GAMES } from "./games.js";
import { box, canvas, crisp, dice, oval, piece, poly } from "./pixel.js";
import { WORLDS } from "./worlds.js";

if (/^bridgecard-staging\./.test(location.hostname)) document.documentElement.dataset.stage = "staging";
const still = matchMedia("(prefers-reduced-motion: reduce)");
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const INK = "#120a30", W = 120, H = 140, CX = 60, CY = 52, RX = 29, RY = 40;

// ---------- 島 ----------
function island([mid, light, dark], seed) {
  const deep = "#241a4a";
  return piece(W, H, [INK, deep, dark, mid, light], 20, c => {
    const r = dice(seed), edge = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12 * 2 - 1; edge.push(CX + u * 53, 104 + (1 - Math.abs(u) ** 1.4) * 27 + (i % 2 ? r() * 7 : -r() * 3)); }
    poly(c, INK, 5, 100, ...edge.map((v, i) => i % 2 ? v + 2 : v), 115, 100);
    const g = c.createLinearGradient(0, 100, 0, 134); g.addColorStop(0, mid); g.addColorStop(.35, dark); g.addColorStop(1, deep);
    poly(c, g, 7, 101, ...edge, 113, 101);
    for (let i = 0; i < 9; i++) { const x = 20 + r() * 76, y = 110 + r() * 10; box(c, INK, x, y, 4 + r() * 6 | 0, 1); }
    oval(c, INK, CX, 99, 56, 9); oval(c, mid, CX, 99, 54.5, 7.5); oval(c, light, CX, 97.5, 50, 5.5); oval(c, mid, CX, 99, 48, 5);
  });
}
const inOval = (x, y, k = 0) => ((x + .5 - CX) / (RX + k)) ** 2 + ((y + .5 - CY) / (RY + k)) ** 2 <= 1;
// 門框的每一點：記住角度和離中心幾圈，之後只要換顏色就會轉
const RING = [], HOLE = canvas(W, H);
for (let y = 0; y < 100; y++) for (let x = 15; x < 105; x++) {
  if (inOval(x, y)) { box(HOLE.getContext("2d"), "#000", x, y, 1, 1); continue; }
  for (let k = 1; k <= 8; k++) if (inOval(x, y, k)) { RING.push([x, y, Math.atan2((y - CY) / RY, (x - CX) / RX), k]); break; }
}
function drawRing(c, [dark, main, light], t, shut) {
  for (const [x, y, a, k] of RING) {
    let col = k < 2 || k > 7 ? INK : k > 5 ? dark : main;
    const wave = Math.sin(a * 3 - t * 2.4 + k * .35);
    if (k > 1 && k < 6 && wave > .72 - (k === 3 ? .25 : 0)) col = light;
    else if (k > 1 && k < 6 && wave < -.8) col = dark;
    if (shut && Math.sin(a * 5 + 1) > .55) continue;      // 還沒蓋好的門框：缺幾塊
    c.fillStyle = col; c.fillRect(x, y, 1, 1);
  }
  // 被吸進去的光點
  for (let i = 0; i < 12; i++) {
    const u = (t * .22 + i / 12) % 1, a = i * 2.4 + u * 1.8, d = 9 + (1 - u) * 13;
    box(c, i % 3 ? main : light, CX + Math.cos(a) * (RX + d), Math.min(94, CY + Math.sin(a) * (RY + d - 3)), u < .5 ? 2 : 1, u < .5 ? 2 : 1);
  }
}

const gates = GAMES.map((g, i) => {
  const li = el("li"), gate = el(g.href ? "a" : "div", g.href ? "gate" : "gate shut"), art = canvas(W, H), name = el("b", "", g.name);
  gate.id = `gate-${g.id}`;
  if (g.href) gate.href = g.href;
  art.setAttribute("aria-hidden", "true");
  if (g.badge) name.append(" ", el("em", "", g.badge));
  gate.append(art, name, el("span", "meta", g.meta));
  li.append(gate);
  $("gates").append(li);
  const w = WORLDS[g.world] ?? WORLDS.plain, ctx = art.getContext("2d");
  const inside = canvas(W, H), ic = inside.getContext("2d");
  const masked = (c, draw) => { const m = canvas(W, H), mc = m.getContext("2d"); mc.drawImage(HOLE, 0, 0); mc.globalCompositeOperation = "source-in"; mc.drawImage(draw, CX - 32, CY - 43); c.drawImage(m, 0, 0); };
  masked(ic, w.inside());
  const ground = island(w.top, i * 77 + 5), front = piece(W, H, w.palette ?? [INK, "#fff6df", ...w.top, "#8f7a86", "#c7aeb0", "#a997ac", "#ffe08a", "#8d7cc0", "#cfc2f2"], 0, w.front);
  const s = { g, gate, art, seen: true, hot: false, t: i * 1.9 };
  s.draw = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(ground, 0, 0); ctx.drawImage(inside, 0, 0);
    if (!g.href) w.live(ctx, s.t, draw => { const m = canvas(64, 86); draw(m.getContext("2d")); masked(ctx, m); });
    drawRing(ctx, g.ring, s.t, !g.href);
    ctx.drawImage(front, 0, 0);
    if (g.href) w.live(ctx, s.t);
  };
  for (const [on, off] of [["pointerenter", "pointerleave"], ["focus", "blur"]]) {
    gate.addEventListener(on, () => { s.hot = !!g.href; });
    gate.addEventListener(off, () => { s.hot = false; });
  }
  if (g.href) gate.addEventListener("click", e => jump(e, s));
  return s;
});

// ---------- 背景宇宙：小畫布放大，星雲用網點混色 ----------
const space = $("sky"), sc = space.getContext("2d");
const DARKS = ["#0b0824", "#140e3a", "#211552", "#35207a", "#54309a", "#8a3f9e", "#c9568f", "#ff8a7a"];
let scene, stars = [];
function planet(c, x, y, r, [a, b, d], ring) {
  if (ring) { c.strokeStyle = ring; c.lineWidth = r * .16; c.beginPath(); c.ellipse(x, y, r * 1.75, r * .42, -.35, Math.PI, 7); c.stroke(); }
  const g = c.createRadialGradient(x - r * .45, y - r * .5, r * .1, x - r * .2, y - r * .2, r * 1.35); g.addColorStop(0, a); g.addColorStop(.5, b); g.addColorStop(1, d);
  oval(c, g, x, y, r);
  if (ring) { c.strokeStyle = ring; c.lineWidth = r * .16; c.beginPath(); c.ellipse(x, y, r * 1.75, r * .42, -.35, 0, Math.PI); c.stroke(); }
}
function buildSpace() {
  const w = space.width = Math.ceil(innerWidth / 3), h = space.height = Math.ceil(innerHeight / 3), r = dice(42), small = w < 220;
  scene = piece(w, h, DARKS, 20, c => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#0b0824"); g.addColorStop(.55, "#140e3a"); g.addColorStop(1, "#211552"); c.fillStyle = g; c.fillRect(0, 0, w, h);
    // 斜斜一條銀河
    for (let i = 0; i < 46; i++) {
      const u = i / 45, x = u * w * 1.1 - w * .05, y = h * (.92 - u * .78) + (r() - .5) * h * .26, q = Math.max(w, h) * (.06 + r() * .1);
      const n = c.createRadialGradient(x, y, 0, x, y, q); n.addColorStop(0, ["#54309a66", "#8a3f9e55", "#35207a88", "#c9568f33"][i % 4]); n.addColorStop(1, "#35207a00");
      c.fillStyle = n; c.fillRect(0, 0, w, h);
    }
  });
  const c = scene.getContext("2d");
  c.drawImage(piece(w, h, [INK, "#5c2a7a", "#c9568f", "#ff8a7a", "#ffc48a", "#ffe9b8", "#2b6f8f", "#5cc7c0", "#c6fbe0"], 34, p => {
    planet(p, w * (small ? .93 : .9), h * (small ? .1 : .2), small ? 17 : 34, ["#ffe9b8", "#ff8a7a", "#5c2a7a"], "#ffc48a");
    planet(p, w * .05, h * (small ? .95 : .78), small ? 12 : 26, ["#c6fbe0", "#5cc7c0", "#2b6f8f"]);
  }), 0, 0);
  stars = Array.from({ length: w * h / 420 | 0 }, () => [r() * w | 0, r() * h | 0, r(), ["#ffffff", "#c9f6ff", "#ffe9b8", "#ffb3d1"][r() * 4 | 0]]);
}
function drawSpace(t) {
  sc.drawImage(scene, 0, 0);
  for (const [x, y, k, col] of stars) {
    const on = Math.sin(t * (1 + k * 2) + k * 40);
    if (on < -.7) continue;
    box(sc, col, x, y, 1, 1);
    if (k > .93 && on > 0) { box(sc, col, x - 1, y, 3, 1); box(sc, col, x, y - 1, 1, 3); if (on > .7) { box(sc, col, x - 2, y, 5, 1); box(sc, col, x, y - 2, 1, 5); } }
  }
  const m = t % 9; if (m < .8) for (let i = 0; i < 14; i++) box(sc, i < 4 ? "#ffffff" : "#ffb3d1", sc.canvas.width * (.2 + m * .5) - i * 2, sc.canvas.height * (.08 + m * .25) - i, 2, 1);
}

// ---------- 標題：黃到橘的色帶、深色粗框、往下長的厚度 ----------
async function drawTitle() {
  const text = document.querySelector("h1").textContent, F = 68, pad = 6;
  try { await document.fonts.load(`900 ${F}px "Noto Sans TC"`, text); } catch { /* 沒有網路字型就用系統粗黑體 */ }
  const font = `900 ${F}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  const w = F * text.length + pad * 2 + 8, h = F + 26;
  const glyphs = color => piece(w, h, [color], 0, c => { c.font = font; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = color; [...text].forEach((ch, i) => c.fillText(ch, pad + 4 + F * (i + .5), F / 2 + pad + [3, -2, 2, -3, 3][i % 5])); });
  const out = $("logo"), c = out.getContext("2d"), ink = glyphs(INK), side = glyphs("#d1356b"), face = glyphs("#ffffff"), fc = face.getContext("2d");
  out.width = w; out.height = h;
  for (let y = 0; y <= 11; y++) for (let x = -3; x <= 3; x++) if ((y > 0 && y < 11) || Math.abs(x) < 3) c.drawImage(ink, x, y - 3);
  for (let y = 1; y <= 6; y++) c.drawImage(side, 0, y);
  fc.globalCompositeOperation = "source-in";
  const g = fc.createLinearGradient(0, pad, 0, F + pad); g.addColorStop(0, "#fffbe0"); g.addColorStop(.45, "#ffe08a"); g.addColorStop(1, "#ff9a3d"); fc.fillStyle = g; fc.fillRect(0, 0, w, h);
  crisp(fc, ["#fffbe0", "#fff0b8", "#ffd35c", "#ffb03d", "#ff8f3a"], 18);
  c.drawImage(face, 0, 0);
  document.documentElement.classList.add("logo-ready");
}

// ---------- 動畫：一秒 12 格（像素感），只畫看得到的島 ----------
let last = 0, clock = 0;
function paint(dt) { clock += dt; drawSpace(clock); for (const s of gates) if (s.seen) { s.t += dt * (s.hot ? 2.2 : 1); s.draw(); } }
function tick(now) {
  if (still.matches) return;
  requestAnimationFrame(tick);
  if (now - last < 80) return;
  paint(Math.min(.2, (now - last) / 1000)); last = now;
}
const watcher = new IntersectionObserver(list => { for (const e of list) gates.find(s => s.art === e.target).seen = e.isIntersecting; }, { rootMargin: "80px" });
for (const s of gates) watcher.observe(s.art);
let size = "";
// 手機網址列收合只會讓高度小變：不重畫宇宙
function fit() { const k = `${innerWidth}/${Math.round(innerHeight / 200)}`; if (k !== size) { size = k; buildSpace(); paint(0); } }
addEventListener("resize", fit);
fit(); drawTitle(); requestAnimationFrame(tick);
addEventListener("load", () => paint(0));             // 角色圖載好後補畫一次（減少動態時只有這一張）
still.addEventListener("change", () => requestAnimationFrame(tick));

// ---------- 跳進門：方格狀的洞從門中心擴大，蓋滿就換頁 ----------
const warp = $("warp");
let leaving = false;
function jump(e, s) {
  // 開新分頁、減少動態：照一般連結走
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || still.matches) return;
  e.preventDefault();
  if (leaving) return;
  leaving = true;
  const b = s.art.getBoundingClientRect(), k = 10, c = warp.getContext("2d");
  const x = (b.left + b.width * CX / W) / k, y = (b.top + b.height * CY / H) / k, r0 = b.width * RX / W / k;
  warp.width = Math.ceil(innerWidth / k); warp.height = Math.ceil(innerHeight / k); warp.hidden = false;
  const far = Math.hypot(Math.max(x, warp.width - x), Math.max(y, warp.height - y)) + 4, start = performance.now();
  const step = now => {
    if (!leaving) return;
    const u = Math.min(1, (now - start) / 420), r = r0 + (far - r0) * u * u;
    c.clearRect(0, 0, warp.width, warp.height);
    [[4, s.g.ring[0]], [2.6, s.g.ring[1]], [1.2, s.g.ring[2]], [0, INK]].forEach(([add, col]) => oval(c, col, x, y, r + add, r * 1.2 + add));
    crisp(c, [...s.g.ring, INK]);
    if (u < 1) requestAnimationFrame(step); else location.href = s.g.href;
  };
  requestAnimationFrame(step);
}
// 按上一頁回來（瀏覽器可能直接還原舊畫面）：把轉場收掉
addEventListener("pageshow", () => { leaving = false; warp.hidden = true; });
