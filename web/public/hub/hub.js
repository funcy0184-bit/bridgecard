// 蟲洞遊樂場：把 games.js 的清單變成一扇扇傳送門，畫門框能量、星空和跳進門的轉場
import { GAMES } from "./games.js";

if (/^bridgecard-staging\./.test(location.hostname)) document.documentElement.dataset.stage = "staging";
const still = matchMedia("(prefers-reduced-motion: reduce)");
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const dpr = () => Math.min(devicePixelRatio || 1, 2);

// ---------- 門 ----------
const gates = GAMES.map((g, i) => {
  const li = el("li"), gate = el(g.href ? "a" : "div", g.href ? "gate" : "gate shut");
  gate.id = `gate-${g.id}`;
  if (g.href) gate.href = g.href;
  gate.style.setProperty("--c", g.colors[0]);
  gate.style.setProperty("--hi", g.colors[1]);
  const door = el("span", "door"), view = el("span", "view"), ring = el("canvas");
  if (g.art) {
    const img = el("img");
    img.alt = ""; img.width = 480; img.height = 640; img.src = g.art;
    if (g.focus) img.style.objectPosition = g.focus;
    view.append(img);
  }
  door.append(view, ring);
  if (g.badge) door.append(el("span", "badge", g.badge));
  gate.append(door, el("b", "", g.name), el("span", "line", g.line), el("span", "meta", g.meta));
  li.append(gate);
  document.getElementById("gates").append(li);
  const state = { g, gate, ring, ctx: ring.getContext("2d"), seed: i * 7.3, spin: i, speed: 1, hot: false, seen: true };
  for (const [on, off] of [["pointerenter", "pointerleave"], ["focus", "blur"]]) {
    gate.addEventListener(on, () => { state.hot = !!g.href; });
    gate.addEventListener(off, () => { state.hot = false; });
  }
  if (g.href) gate.addEventListener("click", e => jump(e, state));
  return state;
});

// 門框：很多股能量沿著橢圓繞，半徑各自起伏；還沒開的門只有斷斷續續的幾股
const STRANDS = 26, STEPS = 26;
function drawRing(s) {
  const { ctx, ring, g } = s, w = ring.width, h = ring.height;
  if (!w) return;
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const n = g.href ? STRANDS : 9;
  for (let i = 0; i < n; i++) {
    const r = Math.sin(i * 12.9 + s.seed) * .5 + .5, dir = i % 5 ? 1 : -.6;
    const from = i * 2.4 + s.spin * dir * (.5 + r), len = g.href ? 1.6 + r * 2.6 : .5 + r * .7;
    const k = 1.02 + r * r * .2;
    ctx.beginPath();
    for (let j = 0; j <= STEPS; j++) {
      const a = from + len * j / STEPS;
      const q = k + Math.sin(a * 3 + s.spin * 1.3 + i) * .028 + Math.sin(a * 7 - s.spin + i * 2) * .012;
      ctx.lineTo(w / 2 + Math.cos(a) * w * .35 * q, h / 2 + Math.sin(a) * h * .38 * q);
    }
    ctx.strokeStyle = g.colors[i % 3 ? 0 : 1];
    ctx.globalAlpha = i % 3 ? .5 : .7;
    ctx.lineWidth = w * (i % 3 ? .006 + (1 - r) * .02 : .005);
    ctx.stroke();
  }
}

// ---------- 星空 ----------
const sky = document.getElementById("sky"), sctx = sky.getContext("2d");
let stars = [];
function drawSky(t) {
  sctx.clearRect(0, 0, sky.width, sky.height);
  for (const s of stars) {
    sctx.globalAlpha = s.a * (.72 + .28 * Math.sin(t / 900 + s.p));
    sctx.fillStyle = s.c;
    sctx.beginPath(); sctx.arc(s.x, s.y, s.r, 0, 7); sctx.fill();
  }
}
function resize() {
  const d = dpr();
  sky.width = innerWidth * d; sky.height = innerHeight * d;
  stars = Array.from({ length: Math.min(220, innerWidth * innerHeight / 5200) | 0 }, () => {
    const big = Math.random() ** 5;
    return { x: Math.random() * sky.width, y: Math.random() * sky.height, r: (.5 + big * 1.9) * d, a: .35 + Math.random() * .6, p: Math.random() * 7, c: ["#fff", "#cfe4ff", "#ffe2c2"][Math.random() * 3 | 0] };
  });
  for (const s of gates) { s.ring.width = s.ring.clientWidth * d; s.ring.height = s.ring.clientHeight * d; }
  paint(0, performance.now());
}

// ---------- 動畫：約 30 格／秒，只畫看得到的門；減少動態時只畫一張靜止的 ----------
function paint(dt, now) {
  drawSky(now);
  for (const s of gates) {
    if (!s.seen) continue;
    s.speed += ((s.hot ? 4 : 1) - s.speed) * Math.min(1, dt * 5);
    s.spin += dt * .55 * s.speed;
    drawRing(s);
  }
}
let last = 0;
function tick(now) {
  if (still.matches) return;
  requestAnimationFrame(tick);
  if (now - last < 30) return;
  paint(Math.min(.1, (now - last) / 1000), now);
  last = now;
}
const watcher = new IntersectionObserver(list => { for (const e of list) gates.find(s => s.ring === e.target).seen = e.isIntersecting; }, { rootMargin: "80px" });
for (const s of gates) watcher.observe(s.ring);
let wide = 0;
addEventListener("resize", () => { if (innerWidth !== wide) { wide = innerWidth; resize(); } });   // 手機網址列收合只會變高度：不重撒星星
wide = innerWidth;
resize();
requestAnimationFrame(tick);
still.addEventListener("change", () => { if (!still.matches) requestAnimationFrame(tick); });

// ---------- 跳進門 ----------
const warp = document.getElementById("warp");
let leaving = false;
function jump(e, s) {
  // 開新分頁、減少動態：照一般連結走
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || still.matches) return;
  e.preventDefault();
  if (leaving) return;
  leaving = true;
  const b = s.ring.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  for (const [k, v] of [["--x", `${x}px`], ["--y", `${y}px`], ["--s", far / 30], ["--c", s.g.colors[0]], ["--hi", s.g.colors[1]]]) warp.style.setProperty(k, v);
  void warp.offsetWidth;
  warp.classList.add("go");
  setTimeout(() => { location.href = s.g.href; }, 440);
}
// 按上一頁回來（瀏覽器可能直接還原舊畫面）：把轉場收掉
addEventListener("pageshow", () => { leaving = false; warp.classList.remove("go"); });
