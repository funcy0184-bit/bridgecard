// 原型「第一隻」的規則。不碰畫面，Node 也能跑。
// 你會餓 → 挖到一隻吃石頭、拉香菇的 → 挖出一條路，讓石頭自己滾給牠、香菇自己滾進鍋子 → 不用再找東西吃。
// 圓的東西會一直滾：碰到牆就回頭，遇到洞就掉下去。所以你挖的形狀就是管線。
export const T = 16, W = 48, H = 54, GX = 6, GY = 17; // 一格 16 像素；GX、GY 是舞台在大地圖裡的位置
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sgn = v => v < 0 ? -1 : 1, mid = i => i * T + T / 2;
export const AIR = 0, SOIL = 1, ROCK = 2, BED = 3, GROUND = GY + 15, TOP = GY + 5, CLIFF = GX + 16;

const rough = (x, y) => { let q = Math.imul(x + 5, 374761393) + Math.imul(y + 9, 668265263); q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) % 1000 / 1000; };
export class Seed {
  constructor(rnd = Math.random) {
    this.r = rnd; this.ev = []; this.t = 0; this.tiles = new Uint8Array(W * H); const set = (x, y, v) => { this.tiles[y * W + x] = v; };
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const top = x < CLIFF ? GROUND : TOP; let v = y < top ? AIR : SOIL; if (v && x >= CLIFF && ((y === GY + 10 && x < GX + 34) || (x === GX + 25 && y > GY + 10 && y < GY + 13))) v = ROCK; if (v && y > GROUND + 1 && rough(x >> 1, y >> 1) < 0.16) v = ROCK; if (x < 1 || x >= W - 1 || y >= H - 2) v = BED; set(x, y, v); }
    for (let x = GX + 27; x <= GX + 30; x++) for (let y = GY + 8; y <= GY + 9; y++) set(x, y, AIR); // 一直掉石頭的洞
    for (let x = GX + 21; x <= GX + 24; x++) for (let y = GY + 12; y <= GY + 13; y++) set(x, y, AIR); // 牠被關在這裡
    this.spring = { x: mid(GX + 29), y: (GY + 8) * T, cd: 2 }; set(GX + 29, GY + 7, BED);
    this.me = { x: mid(GX + 6), y: mid(GROUND - 1), face: 1, path: [], vx: 0, vy: 0, work: 0 }; this.pot = { x: mid(GX + 8), y: GROUND * T, n: 0, got: 0, cd: 0 };
    this.bushes = [GX + 2, GX + 13, GX + 19, GX + 32].map((x, i) => ({ x: mid(x), y: (i < 2 ? GROUND : TOP) * T, ripe: true, cd: 0 }));
    this.beast = { x: mid(GX + 22) + 8, y: (GY + 14) * T, vy: 0, vx: 0, face: 1, belly: 0, eat: 0, dig: 0, push: 0, free: false, met: false, fed: 0, auto: 0, look: 1, name: "" }; this.items = []; this.hunger = 62; this.stones = 0; this.dirt = 0; this.queue = []; this.order = null; this.stage = 0; this.hand = 0; this.faints = 0; this.log = []; this.connected = 0;
  }
  at(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? (y < 0 ? AIR : BED) : this.tiles[y * W + x]; }
  px(x, y) { return this.at(Math.floor(x / T), Math.floor(y / T)); }
  say(type, o = {}) { this.ev.push({ type, ...o }); }

  // ---- 你：點哪做哪，會自己爬牆 ----
  hold(x, y) { return !this.at(x, y) && (this.at(x, y + 1) || this.at(x - 1, y) || this.at(x + 1, y)) ? true : false; }
  route(goal) { // 從現在的格子走到第一個符合的格子
    const sx = Math.floor(this.me.x / T), sy = Math.floor(this.me.y / T), key = (x, y) => y * W + x, from = new Map([[key(sx, sy), null]]), Q = [[sx, sy]]; for (let i = 0; i < Q.length; i++) { const [x, y] = Q[i]; if (goal(x, y) && (this.hold(x, y) || (x === sx && y === sy))) { const P = []; for (let k = key(x, y); k !== null; k = from.get(k)) P.unshift([k % W, k / W | 0]); return P.slice(1); }
      const add = (a, b) => { if (a < 1 || b < 1 || a >= W - 1 || b >= H - 1 || this.at(a, b) || from.has(key(a, b))) return; from.set(key(a, b), key(x, y)); Q.push([a, b]); }; if (!this.at(x, y + 1)) add(x, y + 1); if (!this.hold(x, y)) continue; for (const s of [-1, 1]) { add(x + s, y); if (!this.at(x, y - 1)) add(x + s, y - 1); if (!this.at(x + s, y)) add(x + s, y + 1); } if (this.at(x - 1, y) || this.at(x + 1, y)) add(x, y - 1); } return null;
  }
  mark(tx, ty, fill) { const i = this.queue.findIndex(q => q.x === tx && q.y === ty); if (i >= 0) return false; const v = this.at(tx, ty); if (fill ? v !== AIR || ty >= H - 2 : v !== SOIL && v !== ROCK) return false; if (this.queue.length >= 80) return false; this.queue.push({ x: tx, y: ty, fill: !!fill }); return true; }
  unmark(tx, ty) { const i = this.queue.findIndex(q => q.x === tx && q.y === ty); if (i < 0) return false; if (this.job === this.queue[i]) { this.job = null; this.me.path = []; this.me.work = 0; } this.queue.splice(i, 1); return true; }
  tap(x, y, fill = false) { // 回傳做了什麼
    const near = (o, r, dy = 0) => Math.hypot(o.x - x, o.y + dy - y) < r, b = this.beast; if (near(b, 20, -14)) { this.go({ k: "beast" }); return "beast"; } const it = this.items.filter(i => near(i, 14)).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]; if (it) { this.go({ k: "item", it }); return "item"; }
    const u = this.bushes.find(q => near(q, 17, -9)); if (u) { this.go({ k: "bush", u }); return "bush"; } const tx = Math.floor(x / T), ty = Math.floor(y / T); if (this.unmark(tx, ty)) return "unmark"; if (this.mark(tx, ty, fill)) return "mark"; if (this.at(tx, ty)) { this.say("hard", { x, y }); return "hard"; } let f = ty; while (f < H - 2 && !this.hold(tx, f)) f++; this.go({ k: "walk", x: tx, y: f }); return "walk";
  }
  go(o) { this.order = o; this.job = null; this.me.path = []; this.me.work = 0; this.me.think = 0; }
  goalOf(o) { const cell = p => [Math.floor(p.x / T), Math.floor(((p === this.beast || p.ripe !== undefined) ? p.y - 6 : p.y) / T)]; if (o.k === "walk") return (x, y) => x === o.x && y === o.y; const [cx, cy] = cell(o.k === "beast" ? this.beast : o.k === "item" ? o.it : o.u); return (x, y) => Math.abs(x - cx) + Math.abs(y - cy) <= 1; }
  reach(q) { return (x, y) => Math.max(Math.abs(x - q.x), Math.abs(y - q.y)) === 1; }
  walk(dt) { const m = this.me, p = m.path[0]; if (!p) { m.vx = m.vy = 0; return true; } const gx = mid(p[0]), gy = mid(p[1]), dx = gx - m.x, dy = gy - m.y, d = Math.hypot(dx, dy), v = (dy < -2 ? 66 : dy > 6 ? 170 : 92) * (this.hunger < 12 ? 0.55 : 1), s = Math.min(d, v * dt); if (d < 1) { m.x = gx; m.y = gy; m.path.shift(); return !m.path.length; } m.x += dx / d * s; m.y += dy / d * s; m.vx = dx / d * v; m.vy = dy / d * v; if (Math.abs(dx) > 2) m.face = sgn(dx); return false; }
  settle(dt) { const m = this.me, x = Math.floor(m.x / T), y = Math.floor(m.y / T); if (!m.path.length && !this.at(x, y + 1) && !this.hold(x, y)) { m.path = [[x, y + 1]]; } }
  act(dt) {
    const m = this.me; m.think = (m.think ?? 0) - dt; if (this.faint > 0) { this.faint -= dt; m.vx = m.vy = 0; if (this.faint <= 0) { this.hunger = 38; m.x = mid(GX + 6); m.y = mid(GROUND - 1); this.say("wake"); } return; }
    if (this.order) { const o = this.order; if ((o.k === "item" && o.it.dead) || (o.k === "bush" && !o.u.ripe)) { this.order = null; return; } const g = this.goalOf(o), cx = Math.floor(m.x / T), cy = Math.floor(m.y / T); if (g(cx, cy) && (m.path.length <= 0 || o.k !== "walk")) { m.path = []; this.done(o); this.order = null; return; } if (m.think <= 0 && (!m.path.length || o.k === "item" || o.k === "beast")) { m.think = 0.35; const P = this.route(g); if (!P) { this.say("lost", { x: m.x, y: m.y }); this.order = null; return; } const cur = m.path[0]; m.path = cur && P[0] && Math.abs(cur[0] - P[0][0]) + Math.abs(cur[1] - P[0][1]) > 1 ? [cur, ...P] : P; } this.walk(dt); return; }
    if (this.job && !this.queue.includes(this.job)) this.job = null;
    if (!this.job && this.queue.length && m.think <= 0 && !m.path.length) { m.think = 0.12; const ok = this.queue.filter(q => !q.fill || (this.dirt > 0 && !this.busy(q.x, q.y))); const set = new Set(ok.flatMap(q => { const L = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) L.push((q.y + j) * W + q.x + i); return L; })), P = this.route((x, y) => set.has(y * W + x)); if (P) { const [ex, ey] = P.at(-1) ?? [Math.floor(m.x / T), Math.floor(m.y / T)]; this.job = ok.filter(q => this.reach(q)(ex, ey)).sort((a, b) => a.y - b.y || Math.abs(a.x - ex) - Math.abs(b.x - ex))[0]; m.path = P; } else m.think = 0.5; }
    if (this.job) { if (this.walk(dt)) { const q = this.job, fx = Math.floor(m.x / T), fy = Math.floor(m.y / T); if (!this.reach(q)(fx, fy)) { this.job = null; return; } if (q.x !== fx) m.face = sgn(q.x - fx); m.work += dt; this.hunger -= dt * 0.4; const need = q.fill ? 0.18 : this.at(q.x, q.y) === ROCK ? 0.85 : 0.32; q.u = m.work / need; if ((m.tick = (m.tick ?? 0) - dt) <= 0) { m.tick = 0.16; this.say("chip", { x: mid(q.x), y: mid(q.y), rock: this.at(q.x, q.y) === ROCK, fill: q.fill }); } if (m.work >= need) { m.work = 0; this.queue.splice(this.queue.indexOf(q), 1); this.job = null; m.think = 0; q.fill ? this.fill(q.x, q.y) : this.dig(q.x, q.y); } } return; }
    this.settle(dt); this.walk(dt);
  }
  busy(x, y) { const on = o => Math.floor(o.x / T) === x && Math.floor((o.y - 6) / T) === y; return on({ x: this.me.x, y: this.me.y + 6 }) || on(this.beast) || on({ x: this.beast.x - 9, y: this.beast.y }) || on({ x: this.beast.x + 9, y: this.beast.y }) || (y === GROUND - 1 && Math.abs(mid(x) - this.pot.x) < 20); }
  dig(x, y) { const v = this.at(x, y); this.tiles[y * W + x] = AIR; this.dirt = Math.min(99, this.dirt + 1); if (v === ROCK) this.stones = Math.min(20, this.stones + 1); this.say("dug", { x, y, rock: v === ROCK }); const b = this.beast; if (!b.free && this.open()) { b.free = true; this.say("freed"); } }
  fill(x, y) { if (this.busy(x, y) || this.dirt <= 0) return; this.dirt--; this.tiles[y * W + x] = SOIL; for (const i of this.items) if (Math.floor(i.x / T) === x && Math.floor(i.y / T) === y) i.dead = true; this.say("filled", { x, y }); }
  open() { const b = this.beast, S = [[Math.floor(b.x / T), Math.floor((b.y - 6) / T)]], seen = new Set([S[0].join()]); for (let i = 0; i < S.length; i++) { const [x, y] = S[i]; if (S.length > 9) return true; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = [x + a, y + c]; if (!this.at(...k) && !seen.has(k.join())) { seen.add(k.join()); S.push(k); } } } return S.length > 8; }
  done(o) {
    const b = this.beast; if (o.k === "bush" && o.u.ripe) { o.u.ripe = false; o.u.cd = 24; this.hand++; this.eat(22, o.u.x, o.u.y - 10, "berry"); }
    if (o.k === "item" && !o.it.dead) { o.it.dead = true; if (o.it.k === "stone") { this.stones++; this.say("grab", { x: o.it.x, y: o.it.y }); } else { this.hand++; this.eat(30, o.it.x, o.it.y, "shroom"); } }
    if (o.k === "beast") { this.me.face = sgn(b.x - this.me.x); b.face = sgn(this.me.x - b.x); if (this.stones > 0 && b.belly < 3) { this.stones--; this.chomp(false); } else this.say(this.stones ? "full" : "beg"); }
  }
  eat(n, x, y, k) { this.hunger = Math.min(100, this.hunger + n); this.say("ate", { x, y, n, k }); }
  chomp(auto) { const b = this.beast; b.belly++; b.eat = 0.55; b.fed++; if (auto) b.auto++; this.say("chomp", { x: b.x + b.face * 14, y: b.y - 10, auto, first: b.fed === 1 }); }

  // ---- 滾來滾去的東西 ----
  drop(k, x, y, dir) { const L = this.items.filter(i => i.k === k && !i.dead); if (L.length >= 14) L[0].dead = true; const i = { k, x, y, dir, vy: 0, t: 0, rot: 0 }; this.items.push(i); return i; }
  roll(dt) {
    for (const i of this.items) { i.t += dt; const R = 5, tx = Math.floor(i.x / T), under = this.px(i.x, i.y + R + 0.6); if (!under) { i.vy = Math.min(420, i.vy + 620 * dt); i.x += clamp(mid(tx) - i.x, -60 * dt, 60 * dt); i.y += i.vy * dt; if (this.px(i.x, i.y + R)) { i.y = Math.floor((i.y + R) / T) * T - R; if (i.vy > 90) this.say("land", { x: i.x, y: i.y, v: i.vy, k: i.k }); i.vy = i.vy > 170 ? -i.vy * 0.28 : 0; } } else { if (i.vy < 0) { i.y += i.vy * dt; i.vy += 620 * dt; } else { i.vy = 0; i.y = Math.floor((i.y + R + 1) / T) * T - R; } const nx = i.x + i.dir * 36 * dt; if (this.px(nx + i.dir * R, i.y)) { i.dir *= -1; this.say("knock", { x: i.x, y: i.y, k: i.k }); } else i.x = nx; i.rot += i.dir * 36 * dt / R; }
      if (i.t > (i.k === "stone" ? 50 : 80)) { i.dead = true; this.say("crumble", { x: i.x, y: i.y, k: i.k }); }
      const p = this.pot; if (!i.dead && Math.abs(i.x - p.x) < 12 && Math.abs(i.y - (p.y - 5)) < 12) { if (i.k === "shroom") { i.dead = true; p.n = Math.min(99, p.n + 1); p.got++; this.say("pot", { x: p.x, y: p.y - 18, n: p.n }); if (p.got >= 3 && this.beast.auto >= 3 && !this.connected) { this.connected = this.t; this.say("connected"); } } else { i.dir = sgn(i.x - p.x); this.say("knock", { x: i.x, y: i.y, k: i.k }); } } }
    const s = this.spring; if ((s.cd -= dt) <= 0) { s.cd = 4.5; const pen = this.items.filter(i => i.k === "stone" && i.y < (GY + 10) * T).length; if (pen < 4) { this.drop("stone", s.x, s.y + 7, -1); this.say("spring", { x: s.x, y: s.y }); } } this.items = this.items.filter(i => !i.dead);
  }
  creature(dt) {
    const b = this.beast; b.vx = 0; if (!this.px(b.x, b.y + 1)) { b.vy = Math.min(380, b.vy + 620 * dt); b.y += b.vy * dt; if (this.px(b.x, b.y)) { b.y = Math.floor(b.y / T) * T; b.vy = 0; this.say("thump", { x: b.x, y: b.y }); } return; } if (b.eat > 0) { b.eat -= dt; return; } if (b.push > 0) { b.push -= dt; if (b.push <= 0) { b.belly--; const x = b.x - b.face * 15, ok = !this.px(x, b.y - 6); this.drop("shroom", ok ? x : b.x, b.y - 6, -b.face); this.say("plop", { x, y: b.y - 8, n: b.fed }); } return; }
    const S = this.items.filter(i => i.k === "stone" && Math.abs(i.y - (b.y - 5)) < 9), hit = S.find(i => Math.abs(i.x - b.x) < 19); if (hit && b.belly < 3) { hit.dead = true; b.face = sgn(hit.x - b.x) || b.face; this.chomp(true); return; } if (b.belly > 0) { if ((b.dig += dt) > 1.25) { b.dig = 0; b.push = 0.5; } return; }
    const see = S.filter(i => Math.abs(i.x - b.x) < 90 && this.clear(b.x, i.x, b.y - 6)).sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0]; if (see) { b.face = sgn(see.x - b.x); const nx = b.x + b.face * 26 * dt; if (Math.abs(see.x - b.x) > 40 && this.px(nx + b.face * 12, b.y + 2) && !this.px(nx + b.face * 14, b.y - 6)) { b.x = nx; b.vx = b.face * 26; } } else if ((b.look -= dt) <= 0) { b.look = 3 + this.r() * 3; if (!b.fed) this.say("lick", { x: b.x, y: b.y - 26 }); }
  }
  clear(x0, x1, y) { for (let x = Math.min(x0, x1); x < Math.max(x0, x1); x += T / 2) if (this.px(x, y)) return false; return true; }
  step(dt) {
    this.t += dt; if (!(this.faint > 0)) this.hunger -= dt * 1.15; this.act(dt); this.roll(dt); this.creature(dt); for (const u of this.bushes) if (!u.ripe && (u.cd -= dt) <= 0) { u.ripe = true; this.say("ripe", { x: u.x, y: u.y }); } const p = this.pot; if ((p.cd -= dt) <= 0 && p.n > 0 && this.hunger < 66 && !(this.faint > 0)) { p.cd = 1.2; p.n--; this.eat(30, this.me.x, this.me.y - 16, "pot"); }
    if (this.hunger <= 0 && !(this.faint > 0)) { this.hunger = 0; this.faint = 2.4; this.faints++; this.order = null; this.job = null; this.me.path = []; this.say("faint"); }
  }
  // 現在卡在哪一步（給畫面上那一行字用）
  get chapter() { const b = this.beast; return this.connected ? 7 : b.auto >= 1 ? 6 : b.fed >= 2 ? 5 : b.fed ? 4 : b.free ? this.stones ? 3 : 2 : this.hand >= 2 ? 1 : 0; }
}
