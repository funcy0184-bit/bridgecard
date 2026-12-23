// 蟲洞遊樂場：可以滑動的宇宙舞台。像素畫一秒重畫 12 次（保留像素味），位置、傾斜、視差每一格都更新（手感要順）
import { GAMES } from "./games.js";
import { box, canvas, crisp, dice, oval, piece, poly, rgb } from "./pixel.js";
import { WORLDS } from "./worlds.js";

if (/^bridgecard-staging\./.test(location.hostname)) document.documentElement.dataset.stage = "staging";
const still = matchMedia("(prefers-reduced-motion: reduce)");
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mod = (v, m) => ((v % m) + m) % m;
const memo = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 無痕模式 */ } } };
const INK = "#120a30", W = 120, H = 140, CX = 60, CY = 52, RX = 29, RY = 40, N = GAMES.length;
const stage = $("stage"), enter = $("enter"), dock = $("dock"), frame = $("frame");
dock.style.setProperty("--n", N); // 窄手機：有幾扇門就分幾格，全部看得到

// ================= 島：四層疊起來，各層跟著手指移動的量不同，門裡就有深度 =================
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
  for (let i = 0; i < 12; i++) {                          // 被吸進去的光點
    const u = (t * .22 + i / 12) % 1, a = i * 2.4 + u * 1.8, d = 9 + (1 - u) * 13;
    box(c, i % 3 ? main : light, CX + Math.cos(a) * (RX + d), Math.min(94, CY + Math.sin(a) * (RY + d - 3)), u < .5 ? 2 : 1, u < .5 ? 2 : 1);
  }
}
function masked(c, img) { const m = canvas(W, H), mc = m.getContext("2d"); mc.drawImage(HOLE, 0, 0); mc.globalCompositeOperation = "source-in"; mc.drawImage(img, CX - 32, CY - 43); c.drawImage(m, 0, 0); }

const gates = GAMES.map((g, i) => {
  const w = WORLDS[g.world] ?? WORLDS.plain, node = el("div", "gate"), hole = el("div", "hole");
  const ground = island(w.top, i * 77 + 5), inside = w.inside(), ring = canvas(W, H), fg = canvas(W, H);
  const front = piece(W, H, w.palette ?? [INK, "#fff6df", ...w.top, "#8f7a86", "#c7aeb0", "#a997ac", "#ffe08a", "#8d7cc0", "#cfc2f2"], 0, w.front);
  hole.append(inside);
  node.append(ground, hole, ring, fg);
  stage.append(node);
  const rc = ring.getContext("2d"), fc = fg.getContext("2d");
  // 下面那排小門
  const pick = el("button"), mini = canvas(W, 104), m = mini.getContext("2d");
  pick.type = "button"; pick.id = `pick-${g.id}`; pick.setAttribute("aria-label", g.name);
  masked(m, inside); drawRing(m, g.ring, 1, !g.href);
  pick.append(mini); dock.append(pick);
  pick.addEventListener("click", () => go(i, true));
  const s = { g, node, inside, ring, fg, pick, t: i * 1.9, lift: 0, liftV: 0, hot: false };
  s.draw = () => {
    rc.clearRect(0, 0, W, H); fc.clearRect(0, 0, W, H);
    if (!g.href) w.live(rc, s.t, draw => { const x = canvas(64, 86); draw(x.getContext("2d")); masked(rc, x); });
    drawRing(rc, g.ring, s.t, !g.href);
    fc.drawImage(front, 0, 0);
    if (g.href) w.live(fc, s.t);
  };
  s.draw();
  node.addEventListener("pointerenter", () => { s.hot = true; });
  node.addEventListener("pointerleave", () => { s.hot = false; });
  return s;
});

// ================= 宇宙：每款遊戲一片自己顏色的星雲，換遊戲時交叉淡入；星星和行星分遠近 =================
const mix = (a, b, u) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * u).toString(16).padStart(2, "0")).join("");
let nebulas = {};
function nebula(i) {
  return nebulas[i] ??= (() => {
    const w = Math.ceil(innerWidth / 4), h = Math.ceil(innerHeight / 4), r = dice(42 + i * 9), [dark, main] = GAMES[i].ring, base = "#0b0824";
    const pal = [base, mix(base, dark, .14), mix(base, dark, .3), mix(base, dark, .5), mix(base, dark, .72), mix(dark, main, .16)];
    const out = piece(w, h, pal, 20, c => {
      c.fillStyle = pal[0]; c.fillRect(0, 0, w, h);
      const lamp = c.createRadialGradient(w / 2, h * .46, 0, w / 2, h * .46, Math.max(w, h) * .56);
      lamp.addColorStop(0, mix(dark, main, .1)); lamp.addColorStop(.35, pal[3]); lamp.addColorStop(1, base); c.fillStyle = lamp; c.fillRect(0, 0, w, h);
      for (let k = 0; k < 26; k++) {
        const u = k / 25, x = u * w, y = h * (.95 - u * .85) + (r() - .5) * h * .3, q = Math.max(w, h) * (.05 + r() * .1), n = c.createRadialGradient(x, y, 0, x, y, q);
        n.addColorStop(0, (k % 3 ? pal[4] : pal[1]) + "77"); n.addColorStop(1, pal[1] + "00"); c.fillStyle = n; c.fillRect(0, 0, w, h);
      }
    });
    out.className = "neb"; $("sky").append(out);
    return out;
  })();
}
function showNebula(i) {
  const next = nebula(i); void next.offsetWidth;             // 剛放進畫面的也要從透明開始淡入
  for (const n of Object.values(nebulas)) n.classList.toggle("on", n === next);
}
const stars = $("stars"), st = stars.getContext("2d");
const field = (() => { const r = dice(7); return Array.from({ length: 230 }, () => { const z = r(); return { x: r(), y: r(), z: .15 + z * z * .85, p: r() * 40, c: ["#ffffff", "#c9f6ff", "#ffe9b8", "#ffb3d1"][r() * 4 | 0] }; }); })();
const ball = (r, pal, cols, ring) => piece(r * 4, r * 3, [INK, ...pal], 34, c => {
  const x = r * 2, y = r * 1.5, arc = (a, b) => { c.strokeStyle = ring; c.lineWidth = r * .16; c.beginPath(); c.ellipse(x, y, r * 1.75, r * .42, -.35, a, b); c.stroke(); };
  if (ring) arc(Math.PI, 7);
  const g = c.createRadialGradient(x - r * .45, y - r * .5, r * .1, x - r * .2, y - r * .2, r * 1.35); cols.forEach((k, i) => g.addColorStop(i / 2, k)); oval(c, g, x, y, r);
  if (ring) arc(0, Math.PI);
});
const planets = [
  { img: ball(30, ["#5c2a7a", "#c9568f", "#ff8a7a", "#ffc48a", "#ffe9b8"], ["#ffe9b8", "#ff8a7a", "#5c2a7a"], "#ffc48a"), x: .86, y: .2, z: .42 },
  { img: ball(20, ["#2b6f8f", "#5cc7c0", "#c6fbe0"], ["#c6fbe0", "#5cc7c0", "#2b6f8f"]), x: .1, y: .56, z: .6 },
  { img: ball(11, ["#38406e", "#6d7bb0", "#c3cdf2"], ["#c3cdf2", "#6d7bb0", "#38406e"]), x: .25, y: .16, z: .25 },
];
function drawStars(t) {
  const w = stars.width, h = stars.height, slide = pos * 260, small = w < 700;
  st.clearRect(0, 0, w, h);
  st.imageSmoothingEnabled = false;
  for (const p of planets) {
    const k = small ? 1.7 : 3, pw = p.img.width * k, span = w + pw * 2;
    st.drawImage(p.img, mod(p.x * w - slide * p.z - look.x * 46 * p.z + pw / 2, span) - pw, p.y * h - look.y * 30 * p.z - p.img.height * k / 2, pw, p.img.height * k);
  }
  const speed = clamp(Math.abs(vel) * 9, 0, 60);            // 滑得快：星星拉成光條
  for (const s of field) {
    const on = Math.sin(t * (1 + s.z * 2) + s.p); if (on < -.75) continue;
    const x = mod(s.x * w - slide * s.z - look.x * 60 * s.z, w + 60) - 30, y = mod(s.y * h - look.y * 40 * s.z, h), q = s.z > .6 ? 4 : s.z > .3 ? 3 : 2, len = q + speed * s.z;
    st.fillStyle = s.c;
    st.fillRect(vel > 0 ? x : x - len + q, y, len, q);
    if (s.z > .8 && on > .2 && speed < 6) { st.fillRect(x - q, y, q * 3, q); st.fillRect(x, y - q, q, q * 3); }
  }
}

// ================= 像素字：標題和遊戲名字，一個字一張，才能一個一個彈 =================
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
function letters(text, F, [hi, mid, low, side], size) {
  return [...text].map(ch => {
    const slim = /[ -~]/.test(ch), w = Math.round(F * (ch === " " ? .3 : slim ? .62 : 1)) + 8, h = F + 18, glyph = color => piece(w, h, [color], 0, c => { c.font = `900 ${F}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = color; c.fillText(ch, w / 2, F / 2 + 6); });
    const out = canvas(w, h), c = out.getContext("2d"), ink = glyph(INK), edge = glyph(side), face = glyph("#ffffff"), f = face.getContext("2d"), deep = Math.round(F / 12);
    for (let y = 0; y <= deep + 6; y++) for (let x = -3; x <= 3; x++) if ((y > 0 && y < deep + 6) || Math.abs(x) < 3) c.drawImage(ink, x, y - 3);
    for (let y = 1; y <= deep; y++) c.drawImage(edge, 0, y);
    f.globalCompositeOperation = "source-in";
    const g = f.createLinearGradient(0, 6, 0, F + 6); g.addColorStop(0, hi); g.addColorStop(.45, mid); g.addColorStop(1, low); f.fillStyle = g; f.fillRect(0, 0, w, h);
    crisp(f, [hi, mix(hi, mid, .5), mid, mix(mid, low, .5), low], 18);
    c.drawImage(face, 0, 0);
    out.style.width = `${size * w / F}px`; out.style.margin = `0 ${-size * 4 / F}px`;
    return out;
  });
}
// 字一個接一個彈進來
function pop(host, from, gap = 32) {
  if (still.matches) return;
  [...host.children].forEach((n, i) => n.animate([
    { transform: `translate(${from * 26}px, 26px) scale(.6)`, opacity: 0 }, { transform: "translate(0, -9px) scale(1.06)", opacity: 1, offset: .5 }, { transform: "translate(0, 2px) scale(.99)", offset: .76 }, { transform: "none" },
  ], { duration: 460, delay: i * gap, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" }));
}

// ================= 火花：滑鼠拖尾、按下去、換到新的島 =================
const fx = $("fx"), fc = fx.getContext("2d");
let sparks = [];
const spark = (x, y, n, force, cols) => {
  if (still.matches) return;
  for (let i = 0; i < n && sparks.length < 160; i++) { const a = Math.random() * 7, v = force * (.3 + Math.random()); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: 1.4 + Math.random() * 1.6, s: 3 + Math.random() * 6 | 0, c: cols[Math.random() * cols.length | 0] }); }
};
let dirty = false;
function drawSparks(dt) {
  if (!sparks.length && !dirty) return;
  fc.clearRect(0, 0, fx.width, fx.height);
  sparks = sparks.filter(p => (p.life -= dt * p.fade) > 0);
  dirty = sparks.length > 0;
  for (const p of sparks) { p.vx *= 1 - dt * 3; p.vy = p.vy * (1 - dt * 3) + 60 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const s = Math.ceil(p.s * p.life); fc.fillStyle = p.c; fc.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
}

// ================= 滑動：手指直接拖，放開後用彈簧帶著原本的速度停到最近的島 =================
const start = Math.max(0, GAMES.findIndex(g => g.id === memo.get("hub.at")));
let pos = start, vel = 0, target = start, current = -1, size = 300, spread = 300;
let mouse = { x: 0, y: 0 }, look = { x: 0, y: 0 }, drag = null, lean = 0, press = 0, slot = start, leaving = false;
const idx = () => mod(target, N);
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* 不支援 */ } };

function go(i, byIndex) {
  if (leaving) return;
  // 指定第幾扇門：走比較近的那一邊
  if (byIndex) { const d = mod(i - target + N / 2, N) - N / 2; target += Math.round(d); } else target = i;
  if (still.matches) { pos = target; vel = 0; }
  arrive();
}
function arrive() {
  const i = idx(); if (i === current) return;
  const first = current < 0, from = Math.sign(target - pos) || 1, g = GAMES[i];
  current = i; memo.set("hub.at", g.id);
  const [dark, main, light] = g.ring, root = document.documentElement.style;
  root.setProperty("--dark", dark); root.setProperty("--main", main); root.setProperty("--light", light);
  $("title").textContent = g.name; $("meta").textContent = g.meta;
  $("badge").textContent = g.badge ?? ""; $("badge").hidden = !g.badge;
  nameFit(); pop($("name"), from, 26);
  enter.textContent = g.href ? "跳進去" : "施工中";
  if (g.href) { enter.href = g.href; enter.removeAttribute("aria-disabled"); } else { enter.removeAttribute("href"); enter.setAttribute("aria-disabled", "true"); }
  gates.forEach((s, k) => k === i ? s.pick.setAttribute("aria-current", "true") : s.pick.removeAttribute("aria-current"));
  const b = gates[i].pick; dock.scrollTo({ left: b.offsetLeft + b.offsetWidth / 2 - dock.clientWidth / 2, behavior: still.matches || first ? "auto" : "smooth" });
  showNebula(i);
  if (!first) { gates[i].liftV -= 5; buzz(8); const r = stage.getBoundingClientRect(); spark(r.left + r.width / 2, r.top + r.height * .45, 26, 420, g.ring); }
}
let plates = {};
function plate(i) {
  return plates[i] ??= (() => {
    const g = GAMES[i], n = [...g.name].reduce((s, ch) => s + (ch === " " ? .3 : /[!-~]/.test(ch) ? .62 : 1), 0);
    return letters(g.name, 48, ["#fffdf0", mix(g.ring[2], "#ffffff", .25), g.ring[1], g.ring[0]], Math.min(innerHeight < 520 ? 34 : 54, $("panel").clientWidth * .94 / n));
  })();
}
const nameFit = () => $("name").replaceChildren(...plate(current));
// 名字和星雲都是現畫的：趁沒事的時候一次先備好一樣，換島那一瞬間才不會頓
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(f, 60);
let warmId = 0;
function warm() {
  const id = ++warmId, jobs = [];
  for (let k = 1; k < N; k++) { const i = mod(current + (k % 2 ? (k + 1) / 2 : -k / 2), N); jobs.push(() => nebula(i), () => plate(i)); }
  const next = () => { if (id !== warmId || !jobs.length) return; if (!drag && !vel) jobs.shift()(); idle(next); };
  idle(next);
}

stage.addEventListener("pointerdown", e => {
  if (e.button || leaving) return;
  drag = { id: e.pointerId, x: e.clientX, pos, moved: false, at: e.timeStamp, last: e.clientX, v: 0 }; press = 1;
});
addEventListener("pointermove", e => {
  if (e.pointerType === "mouse") {
    mouse = { x: e.clientX / innerWidth * 2 - 1, y: e.clientY / innerHeight * 2 - 1 };
    if (Math.hypot(e.movementX, e.movementY) > 5) spark(e.clientX, e.clientY, 1, 40, GAMES[current].ring);
  }
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) > 7) { drag.moved = true; drag.x = e.clientX; drag.pos = pos; stage.setPointerCapture(e.pointerId); stage.classList.add("grab"); return; }
  if (!drag.moved) return;
  pos = drag.pos - (e.clientX - drag.x) / spread;
  const dt = Math.max(1, e.timeStamp - drag.at) / 1000;
  drag.v = drag.v * .6 + (-(e.clientX - drag.last) / spread / dt) * .4; drag.last = e.clientX; drag.at = e.timeStamp; vel = drag.v;
  target = Math.round(pos); arrive();                       // 拖到一半，名字和宇宙的顏色就跟著換
});
function release(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null; press = 0; stage.classList.remove("grab");
  if (d.moved) {
    if (e.timeStamp - d.at > 90) vel = 0;                   // 停住才放手：不甩
    vel = clamp(vel, -14, 14);
    target = clamp(Math.round(pos + vel * .16), Math.round(pos) - 2, Math.round(pos) + 2);
    if (still.matches) { pos = target; vel = 0; }
    arrive(); return;
  }
  if (e.type === "pointercancel") return;
  // 點一下：點中間＝進門，點旁邊的島＝滑過去
  const r = stage.getBoundingClientRect(), off = (e.clientX - r.left - r.width / 2) / spread;
  if (Math.abs(off) < .45) jump(e); else go(target + Math.sign(off));
}
addEventListener("pointerup", release); addEventListener("pointercancel", release);
let wheelAt = 0;
addEventListener("wheel", e => {
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(d) < 8 || e.ctrlKey || e.timeStamp - wheelAt < 260) return;
  wheelAt = e.timeStamp; go(target + Math.sign(d));
}, { passive: true });
addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go(target + (e.key === "ArrowRight" ? 1 : -1)); }
});
$("prev").addEventListener("click", () => go(target - 1));
$("next").addEventListener("click", () => go(target + 1));
enter.addEventListener("click", jump);

// ================= 每一格 =================
let last = 0, clock = 0, art = 0;
function place(dt) {
  if (!drag?.moved) { // 彈簧：稍微超過一點再回來
    for (let n = 0; n < 2; n++) { const h = dt / 2; vel += ((target - pos) * 120 - vel * 16) * h; pos += vel * h; }
    if (Math.abs(target - pos) < .0004 && Math.abs(vel) < .004) { pos = target; vel = 0; }
  }
  const ease = 1 - Math.exp(-dt * 7);
  look.x += (mouse.x - look.x) * ease; look.y += (mouse.y - look.y) * ease;
  lean += (clamp(vel * -2.6, -13, 13) - lean) * (1 - Math.exp(-dt * 10));
  gates.forEach((s, i) => {
    const d = mod(i - pos + N / 2, N) - N / 2, a = Math.abs(d), near = Math.max(0, 1 - a), n = s.node;
    const show = a < 2.4; n.style.visibility = show ? "visible" : "hidden"; if (!show) return;
    const want = s.hot && !drag ? -.05 : 0;
    s.liftV += ((want - s.lift) * 170 - s.liftV * 13) * dt; s.lift += s.liftV * dt;
    const bob = still.matches ? 0 : Math.sin(clock * 1.25 + i * 1.4) * .012;
    const x = Math.sign(d) * spread * a ** .92, y = (a * a * .05 + bob + s.lift * .5) * size, k = (1 - Math.min(a, 2) * .3) * (1 - s.lift * .5) * (1 - press * near * .035);
    n.style.transform = `translate3d(${x - look.x * 10 * near}px, ${y - look.y * 7 * near}px, 0) rotate(${lean * (.4 + near * .6)}deg) scale(${k})`;
    n.style.opacity = clamp(1.5 - a * .72, 0, 1); n.style.zIndex = 10 - Math.round(a * 3);
    // 視差：門裡的世界往反方向、前景往前多一點
    const p = size / 100, px = look.x + clamp(d * 1.4, -1.4, 1.4), py = look.y;
    s.inside.style.transform = `translate3d(${px * 3.4 * p}px, ${py * 2.2 * p}px, 0) scale(1.18)`;
    s.fg.style.transform = `translate3d(${-px * 3 * p}px, ${-py * 1.6 * p}px, 0)`;
  });
  slot += (idx() - slot) * (1 - Math.exp(-dt * 13));
  frame.style.transform = `translate3d(${pickX + slot * pickStep}px, 0, 0)`;
}
function step(dt) {
  clock += dt; place(dt); drawStars(clock); drawSparks(dt);
  art += dt;
  if (art > .08) { gates.forEach((s, i) => { const a = Math.abs(mod(i - pos + N / 2, N) - N / 2); if (a < 1.7) { s.t += art * (s.hot || drag ? 2.2 : 1); s.draw(); } }); art = 0; }
}
function tick(now) {
  requestAnimationFrame(tick);
  if (document.hidden) { last = now; return; }
  const dt = Math.min(.034, (now - last) / 1000); last = now;
  if (still.matches) { place(dt); drawStars(1); } else step(dt);
}

let sized = "", pickX = 0, pickStep = 64;
function fit() {
  const key = `${innerWidth}/${Math.round(innerHeight / 120)}`;
  size = Math.min(stage.clientHeight * 120 / 140, stage.clientWidth * .84, 620); spread = Math.min(stage.clientWidth * (innerHeight < 520 ? .42 : .5), size * .98);
  pickX = gates[0].pick.offsetLeft; pickStep = gates[1] ? gates[1].pick.offsetLeft - pickX : 0;
  document.documentElement.style.setProperty("--size", `${size}px`);
  for (const c of [stars, fx]) { c.width = innerWidth; c.height = innerHeight; }
  if (key === sized) return;                                 // 手機網址列收合：不重畫整片宇宙
  sized = key; nebulas = {}; $("sky").replaceChildren(); plates = {};
  $("logo").replaceChildren(...letters(document.querySelector("h1").textContent, 60, ["#fffbe0", "#ffd35c", "#ff8f3a", "#d1356b"], innerHeight < 520 ? 26 : clamp(innerWidth * .115, 38, Math.min(66, innerHeight * .075))));
  if (current >= 0) { nameFit(); showNebula(current); warm(); }
}
addEventListener("resize", fit);

// ================= 進門：鏡頭衝進門裡；回來時從門裡退出來 =================
const veil = $("veil"), scene = $("scene");
const lens = () => { const r = stage.getBoundingClientRect(); return `${r.left + r.width / 2}px ${r.top + r.height / 2 + size * 140 / 120 * (CY / H - .5)}px`; };
function jump(e) {
  // 開新分頁：照一般連結走
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { if (e.type === "pointerup" && GAMES[idx()].href) window.open(GAMES[idx()].href, "_blank", "noopener"); return; }
  const s = gates[idx()];
  if (!s.g.href) { e.preventDefault(); s.node.firstChild.parentNode.animate([0, -9, 8, -5, 3, 0].map(x => ({ translate: `${x}px` })), { duration: 380 }); buzz([12, 40, 12]); return; }
  if (still.matches) { if (e.type === "pointerup") location.href = s.g.href; return; }
  e.preventDefault();
  if (leaving) return;
  leaving = true; buzz(18); memo.set("hub.back", "1");
  const r = stage.getBoundingClientRect(); spark(r.left + r.width / 2, r.top + r.height * .4, 60, 900, s.g.ring);
  document.body.classList.add("dive");
  scene.style.transformOrigin = lens();
  scene.animate([{ transform: "scale(1)" }, { transform: "scale(.94)", offset: .22, easing: "cubic-bezier(.6,0,.9,.4)" }, { transform: "scale(7)" }], { duration: 640, easing: "ease-out", fill: "forwards" });
  s.fg.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0, offset: .75 }, { opacity: 0 }], { duration: 640, fill: "forwards" });
  veil.animate([{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 }], { duration: 640, fill: "forwards" });
  setTimeout(() => { location.href = s.g.href; }, 630);
}
addEventListener("pageshow", e => {
  if (e.persisted) { leaving = false; document.body.classList.remove("dive"); for (const n of [scene, veil, ...gates.map(s => s.fg)]) n.getAnimations().forEach(a => a.cancel()); }
  if (memo.get("hub.back") !== "1" || still.matches) return;
  memo.set("hub.back", "");
  scene.style.transformOrigin = lens();
  scene.animate([{ transform: "scale(3.4)" }, { transform: "scale(.97)", offset: .72 }, { transform: "scale(1)" }], { duration: 760, easing: "cubic-bezier(.15,.75,.3,1)" });
  veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-out" });
});

// 字型先到再寫字；等不到就用系統字，不讓畫面空著
const names = document.querySelector("h1").textContent + GAMES.map(g => g.name).join("");
const ready = document.fonts.load(`900 60px "Noto Sans TC"`, names).catch(() => {});
fit(); arrive(); requestAnimationFrame(t => { last = t; tick(t); });
document.documentElement.classList.add("ready");
pop($("logo"), 0, 55);
ready.then(() => { sized = ""; fit(); });
