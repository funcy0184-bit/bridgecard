// 原型「第一隻」的規則。不碰畫面，Node 也能跑。
// 你會餓 → 挖到一隻吃石頭、拉香菇的 → 挖出一條路，讓石頭自己滾給牠、香菇自己滾進鍋子 → 不用再找東西吃。
// 第二段：天黑會冷 → 火要煤，煤在很下面 → 第二隻吃香菇、噗出往上飄的泡泡，把煤送回家。
// 圓的東西會一直滾：碰到牆就回頭，遇到洞就掉下去。所以你挖的形狀就是管線。
export const T = 16, W = 48, H = 54, GX = 6, GY = 17; // 一格 16 像素；GX、GY 是舞台在大地圖裡的位置
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sgn = v => v < 0 ? -1 : 1, mid = i => i * T + T / 2;
export const AIR = 0, SOIL = 1, ROCK = 2, BED = 3, COAL = 9, GROUND = GY + 15, TOP = GY + 5, CLIFF = GX + 16;

const rough = (x, y) => { let q = Math.imul(x + 5, 374761393) + Math.imul(y + 9, 668265263); q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) % 1000 / 1000; };
export const BAG = 30, FOOD = { berry: 22, shroom: 30 }, POTMAX = 8, BURN = 24, FIRE = BURN * 4, NIGHT = 60, DAYT = 40;
const RX = 2, UP = 3, DOWN = 2; // 手伸得到多遠（格）
export class Seed {
  constructor(rnd = Math.random) {
    this.r = rnd; this.ev = []; this.t = 0; this.tiles = new Uint8Array(W * H); const set = (x, y, v) => { this.tiles[y * W + x] = v; };
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const top = x < CLIFF ? GROUND : TOP; let v = y < top ? AIR : SOIL; if (v && x >= CLIFF && ((y === GY + 10 && x < GX + 34) || (x === GX + 25 && y > GY + 10 && y < GY + 13))) v = ROCK; if (v && y > GROUND + 1 && rough(x >> 1, y >> 1) < 0.16) v = ROCK; if (x < 1 || x >= W - 1 || y >= H - 2) v = BED; set(x, y, v); }
    for (let x = GX + 27; x <= GX + 30; x++) for (let y = GY + 8; y <= GY + 9; y++) set(x, y, AIR); // 一直掉石頭的洞
    for (let x = GX + 21; x <= GX + 24; x++) for (let y = GY + 12; y <= GY + 13; y++) set(x, y, AIR); // 牠被關在這裡
    for (let x = GX + 9; x <= GX + 19; x++) for (let y = GROUND + 3; y <= GROUND + 10; y++) if (rough(x, y + 40) < 0.62) set(x, y, COAL); for (let x = GX + 12; x <= GX + 15; x++) for (let y = GROUND + 5; y <= GROUND + 6; y++) set(x, y, AIR); // 一直掉煤的洞
    for (let x = GX + 2; x <= GX + 6; x++) for (let y = GROUND; y <= GROUND + 9; y++) if (this.at(x, y) === ROCK) set(x, y, SOIL); for (let x = GX + 3; x <= GX + 6; x++) for (let y = GROUND + 7; y <= GROUND + 8; y++) set(x, y, AIR); // 第二隻在這裡
    this.vein = { x: mid(GX + 14), y: (GROUND + 5) * T, cd: 3 }; set(GX + 14, GROUND + 4, BED); this.puff = { x: mid(GX + 4) + 8, y: (GROUND + 9) * T, vy: 0, vx: 0, face: 1, belly: 0, cd: 0, eat: 0, free: false, fed: 0, auto: 0, lifts: 0, look: 2, name: "" }; this.bubbles = []; this.fire = 0; this.lit = 0; this.coalIn = 0; this.clock = 0; this.cold = false; this.connected2 = 0;
    this.spring = { x: mid(GX + 29), y: (GY + 8) * T, cd: 2 }; set(GX + 29, GY + 7, BED);
    this.me = { x: mid(GX + 6), y: mid(GROUND - 1), face: 1, path: [], vx: 0, vy: 0, work: 0 }; this.pot = { x: mid(GX + 8), y: GROUND * T, n: 0, got: 0, cd: 0 };
    this.bushes = [GX + 2, GX + 13, GX + 19, GX + 32].map((x, i) => ({ x: mid(x), y: (i < 2 ? GROUND : TOP) * T, ripe: true, cd: 0 }));
    this.beast = { x: mid(GX + 22) + 8, y: (GY + 14) * T, vy: 0, vx: 0, face: 1, belly: 0, eat: 0, dig: 0, push: 0, free: false, met: false, fed: 0, auto: 0, look: 1, name: "" }; this.items = []; this.hunger = 62; this.bag = { dirt: 0, stone: 0, berry: 0, shroom: 0, coal: 0 }; this.queue = []; this.orders = []; this.stage = 0; this.hand = 0; this.faints = 0; this.log = []; this.connected = 0;
  }
  at(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? (y < 0 ? AIR : BED) : this.tiles[y * W + x]; }
  px(x, y) { return this.at(Math.floor(x / T), Math.floor(y / T)); }
  // ---- 包包：撿到、挖到的都進來 ----
  get stones() { return this.bag.stone; } set stones(v) { this.bag.stone = v; } get dirt() { return this.bag.dirt; } set dirt(v) { this.bag.dirt = v; } get order() { return this.orders[0] ?? null; }
  put(k, x, y) { if (this.bag[k] >= BAG) { this.say("bagfull", { k, x, y }); return false; } this.bag[k]++; this.say("got", { k, x, y }); return true; }
  use(k) { // 點包包裡的東西：吃的就吃，石頭就滾出去
    if (!this.bag[k] || this.faint > 0) return false; if (k === "berry" || k === "shroom") { if (this.hunger > 92) { this.say("stuffed"); return false; } this.bag[k]--; this.eat(FOOD[k], this.me.x, this.me.y - 16, k); return true; }
    if (k === "stone" || k === "coal") { const m = this.me, ok = !this.px(m.x + m.face * 12, m.y); this.bag[k]--; this.drop(k, ok ? m.x + m.face * 12 : m.x, m.y, m.face).t = 0; this.say("roll", { x: m.x, y: m.y }); return true; } return false;
  }
  say(type, o = {}) { this.ev.push({ type, ...o }); }

  // ---- 你：點哪做哪，會自己爬牆 ----
  hold(x, y) { return !this.at(x, y) && (this.at(x, y + 1) || this.at(x - 1, y) || this.at(x + 1, y)) ? true : false; }
  route(goal) { // 從現在的格子走到第一個符合的格子
    const sx = Math.floor(this.me.x / T), sy = Math.floor(this.me.y / T), key = (x, y) => y * W + x, from = new Map([[key(sx, sy), null]]), Q = [[sx, sy]]; for (let i = 0; i < Q.length; i++) { const [x, y] = Q[i]; if (goal(x, y) && (this.hold(x, y) || (x === sx && y === sy))) { const P = []; for (let k = key(x, y); k !== null; k = from.get(k)) P.unshift([k % W, k / W | 0]); return P.slice(1); }
      const add = (a, b) => { if (a < 1 || b < 1 || a >= W - 1 || b >= H - 1 || this.at(a, b) || from.has(key(a, b))) return; from.set(key(a, b), key(x, y)); Q.push([a, b]); }; if (!this.at(x, y + 1)) add(x, y + 1); if (!this.hold(x, y)) continue; for (const s of [-1, 1]) { add(x + s, y); if (!this.at(x, y - 1)) add(x + s, y - 1); if (!this.at(x + s, y)) add(x + s, y + 1); } if (this.at(x - 1, y) || this.at(x + 1, y)) add(x, y - 1); for (let j = 1; j <= 3 && !this.at(x, y - j); j++) if (j > 1 && this.hold(x, y - j)) { add(x, y - j); break; } } // 最後這段：跳起來抓住上面的洞口 return null;
  }
  mark(tx, ty, fill) { if (this.queue.some(q => q.x === tx && q.y === ty)) return false; const v = this.at(tx, ty); if (fill ? v !== AIR || ty >= H - 2 : v !== SOIL && v !== ROCK && v !== COAL) return false; if (this.queue.length >= 260) return false; this.queue.push({ x: tx, y: ty, fill: !!fill }); this.me.think = 0; return true; }
  unmark(tx, ty) { const i = this.queue.findIndex(q => q.x === tx && q.y === ty); if (i < 0) return false; if (this.job === this.queue[i]) { this.job = null; this.me.path = []; this.me.work = 0; } this.queue.splice(i, 1); return true; }
  // 拖一個框，整區下令。kind：dig、fill、cancel
  area(x0, y0, x1, y1, kind) { let n = 0; const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)]; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (kind === "cancel" ? this.unmark(x, y) : this.mark(x, y, kind === "fill")) n++; if (kind === "cancel") this.orders = this.orders.filter(o => { const p = this.spot(o); return p.x / T < a || p.x / T >= b + 1 || p.y / T < c || p.y / T >= d + 1; }); return n; }
  spot(o) { return o.k === "puff" ? { x: this.puff.x, y: this.puff.y - 10 } : o.k === "pot" ? { x: this.pot.x, y: this.pot.y - 12 } : o.k === "beast" ? { x: this.beast.x, y: this.beast.y - 12 } : o.k === "item" ? o.it : o.k === "bush" ? { x: o.u.x, y: o.u.y - 8 } : { x: mid(o.x), y: mid(o.y) }; }
  tap(x, y, kind = "dig") { // 點一下。回傳做了什麼
    const near = (o, r, dy = 0) => Math.hypot(o.x - x, o.y + dy - y) < r, b = this.beast, tx = Math.floor(x / T), ty = Math.floor(y / T); if (kind === "cancel") return this.area(tx, ty, tx, ty, kind) ? "unmark" : "none"; if (near(b, 20, -14)) return this.go({ k: "beast" }); if (near(this.puff, 18, -10)) return this.go({ k: "puff" }); const it = this.items.filter(i => near(i, 14)).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]; if (it) return this.go({ k: "item", it });
    if (near(this.pot, 16, -9)) return this.go({ k: "pot" }); const u = this.bushes.find(q => near(q, 17, -9)); if (u) { if (u.ripe) return this.go({ k: "bush", u }); this.say("unripe", { x: u.x, y: u.y - 20 }); return "none"; } if (this.unmark(tx, ty)) return "unmark"; if (kind !== "hand" && this.mark(tx, ty, kind === "fill")) return "mark"; if (this.at(tx, ty) && kind !== "hand") { this.say("hard", { x, y }); return "hard"; } if (this.at(tx, ty)) return "none"; let f = ty; while (f < H - 2 && !this.hold(tx, f)) f++; return this.go({ k: "walk", x: tx, y: f });
  }
  // 指令排隊做。走路是馬上去，其他的照順序
  go(o) { const same = this.orders.findIndex(q => q.k === o.k && q.it === o.it && q.u === o.u && o.k !== "walk"); if (same >= 0) { this.orders.splice(same, 1); if (same === 0) this.me.path = []; return "unmark"; } if (o.k === "walk") { this.orders = [o]; this.me.path = this.me.path.slice(0, 1); } else { if (this.orders[0]?.k === "walk") this.orders.shift(); this.orders.push(o); } this.job = null; this.me.work = 0; this.me.think = 0; return o.k; }
  goalOf(o) { const cell = p => [Math.floor(p.x / T), Math.floor(((p === this.beast || p === this.puff || p === this.pot || p.ripe !== undefined) ? p.y - 6 : p.y) / T)]; if (o.k === "walk") return (x, y) => x === o.x && y === o.y; const [cx, cy] = cell(o.k === "beast" ? this.beast : o.k === "puff" ? this.puff : o.k === "pot" ? this.pot : o.k === "item" ? o.it : o.u); return (x, y) => Math.abs(x - cx) + Math.abs(y - cy) <= 1; }
  // 手伸得到，而且那一格有一面露在外面
  reach(q) { return (x, y) => Math.abs(x - q.x) <= RX && y - q.y <= UP && q.y - y <= DOWN && !(x === q.x && y === q.y) && this.sees(x, y, q); }
  bare(q) { return !this.at(q.x - 1, q.y) || !this.at(q.x + 1, q.y) || !this.at(q.x, q.y - 1) || !this.at(q.x, q.y + 1); }
  sees(x, y, q) { const dx = q.x - x, dy = q.y - y, n = Math.max(Math.abs(dx), Math.abs(dy)); for (let i = 1; i < n; i++) if (this.at(Math.round(x + dx * i / n), Math.round(y + dy * i / n))) return false; return true; }
  walk(dt) { // 一口氣走完這一刻能走的距離，轉彎也不停頓
    const m = this.me; m.vx = m.vy = 0; let left = dt; while (left > 1e-5 && m.path.length) { const p = m.path[0], dx = mid(p[0]) - m.x, dy = mid(p[1]) - m.y, d = Math.hypot(dx, dy); if (d < 0.01) { m.path.shift(); continue; } const v = (dy < -2 ? 104 : dy > 6 && !dx ? 230 : 132) * (this.hunger < 12 ? 0.55 : 1) * (this.freezing ? 0.75 : 1), s = Math.min(d, v * left); m.x += dx / d * s; m.y += dy / d * s; m.vx = dx / d * v; m.vy = dy / d * v; if (Math.abs(dx) > 2) m.face = sgn(dx); left -= s / v; if (s >= d - 0.01) m.path.shift(); } return !m.path.length;
  }
  settle() { const m = this.me, x = Math.floor(m.x / T), y = Math.floor(m.y / T); if (!m.path.length && !this.at(x, y + 1) && !this.hold(x, y)) m.path = [[x, y + 1]]; }
  steer(P) { const m = this.me, c = m.path[0]; m.path = c && P[0] && Math.abs(mid(c[0]) - m.x) + Math.abs(mid(c[1]) - m.y) > 0.5 && Math.abs(c[0] - P[0][0]) + Math.abs(c[1] - P[0][1]) > 0 && Math.max(Math.abs(c[0] - P[0][0]), Math.abs(c[1] - P[0][1])) <= 1 && !this.at(c[0], c[1]) ? P.some(q => q[0] === c[0] && q[1] === c[1]) ? P.slice(P.findIndex(q => q[0] === c[0] && q[1] === c[1])) : P : P; }
  act(dt) {
    const m = this.me; m.think = (m.think ?? 0) - dt; if (this.faint > 0) { this.faint -= dt; m.vx = m.vy = 0; if (this.faint <= 0) { this.hunger = 38; m.x = mid(GX + 6); m.y = mid(GROUND - 1); this.say("wake"); } return; }
    const cx = Math.floor(m.x / T), cy = Math.floor(m.y / T), o = this.orders[0]; if (o) { m.work = 0; if ((o.k === "item" && o.it.dead) || (o.k === "bush" && !o.u.ripe)) { this.orders.shift(); return; } const g = this.goalOf(o); if (o.k === "walk" ? g(cx, cy) && !m.path.length : g(cx, cy)) { m.path = m.path.slice(0, 1); this.orders.shift(); this.done(o); return; } if (m.think <= 0 && (!m.path.length || o.k !== "walk")) { m.think = 0.25; const P = this.route(g); if (!P) { this.say("lost", { x: m.x, y: m.y }); this.orders.shift(); return; } this.steer(P); } this.walk(dt); return; }
    if (this.job && !this.queue.includes(this.job)) this.job = null; if (!this.job && this.queue.length && m.think <= 0) this.pick(cx, cy);
    if (this.job) { const q = this.job; if (!this.reach(q)(Math.floor(m.x / T), Math.floor(m.y / T))) { if (this.walk(dt) && !this.reach(q)(Math.floor(m.x / T), Math.floor(m.y / T))) { this.job = null; m.think = 0; } return; } m.path = m.path.slice(0, 1); this.walk(dt); if (m.path.length) return; if (q.fill && this.busy(q.x, q.y)) { this.job = null; m.think = 0.2; return; } if (q.x !== cx) m.face = sgn(q.x - cx); m.work += dt; this.hunger -= dt * 0.3; const need = q.fill ? 0.14 : this.at(q.x, q.y) === ROCK ? 0.5 : this.at(q.x, q.y) === COAL ? 0.3 : 0.2; q.u = m.work / need; if ((m.tick = (m.tick ?? 0) - dt) <= 0) { m.tick = 0.12; this.say("chip", { x: mid(q.x), y: mid(q.y), rock: this.at(q.x, q.y) === ROCK, fill: q.fill }); } if (m.work >= need) { m.work = 0; this.queue.splice(this.queue.indexOf(q), 1); this.job = null; m.think = 0; q.fill ? this.fill(q.x, q.y) : this.dig(q.x, q.y); } return; }
    this.settle(); this.walk(dt);
  }
  // 下一個挖哪格：站著就搆得到的先做，再找最近的
  pick(cx, cy) {
    const m = this.me, ok = this.queue.filter(q => (q.fill ? this.bag.dirt > 0 && !this.busy(q.x, q.y) : this.bare(q))), cost = q => Math.hypot(q.x - cx, q.y - cy) + (q.x === cx && q.y === cy + 1 ? 4 : 0) + (q.fill ? -q.y * 0.01 : q.y * 0.01), now = ok.filter(q => this.reach(q)(cx, cy)).sort((a, b) => cost(a) - cost(b))[0]; if (now) { this.job = now; for (const q of this.queue) q.no = q.no && !ok.includes(q); return; }
    const P = ok.length && this.route((x, y) => ok.some(q => Math.abs(x - q.x) <= RX && this.reach(q)(x, y))); if (!P) { m.think = 0.6; for (const q of this.queue) q.no = true; return; } for (const q of this.queue) q.no = false; const [ex, ey] = P.at(-1) ?? [cx, cy]; this.job = ok.filter(q => this.reach(q)(ex, ey))[0]; this.steer(P);
  }
  busy(x, y) { const on = o => Math.floor(o.x / T) === x && Math.floor((o.y - 6) / T) === y; return on({ x: this.me.x, y: this.me.y + 6 }) || on(this.beast) || on(this.puff) || on({ x: this.beast.x - 9, y: this.beast.y }) || on({ x: this.beast.x + 9, y: this.beast.y }) || (y === GROUND - 1 && Math.abs(mid(x) - this.pot.x) < 20); }
  dig(x, y) { const v = this.at(x, y); this.tiles[y * W + x] = AIR; this.say("dug", { x, y, rock: v === ROCK, coal: v === COAL }); this.put(v === ROCK ? "stone" : v === COAL ? "coal" : "dirt", mid(x), mid(y)); for (const k of ["beast", "puff"]) if (!this[k].free && this.open(this[k])) { this[k].free = true; this.say("freed", { k }); } }
  fill(x, y) { if (this.busy(x, y) || this.dirt <= 0) return; this.dirt--; this.tiles[y * W + x] = SOIL; for (const i of this.items) if (Math.floor(i.x / T) === x && Math.floor(i.y / T) === y) i.dead = true; this.say("filled", { x, y }); }
  open(b) { const S = [[Math.floor(b.x / T), Math.floor((b.y - 6) / T)]], seen = new Set([S[0].join()]); for (let i = 0; i < S.length; i++) { const [x, y] = S[i]; if (S.length > 9) return true; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = [x + a, y + c]; if (!this.at(...k) && !seen.has(k.join())) { seen.add(k.join()); S.push(k); } } } return S.length > 8; }
  done(o) {
    const b = this.beast; if (o.k === "pot") { const p = this.pot; let n = 0; while (this.bag.coal > 0 && this.fire < FIRE - BURN * 0.5) { this.bag.coal--; this.stoke(); n++; } if (!n || (this.puff.free && this.bag.shroom < 2)) { let k = 0; while (p.n > 0 && k < 3 && this.put("shroom", p.x, p.y - 16)) { p.n--; k++; } if (!k && !n) this.say("potempty", { x: p.x, y: p.y - 34 }); } }
    if (o.k === "puff") { const q = this.puff; this.me.face = sgn(q.x - this.me.x); q.face = sgn(this.me.x - q.x); if (this.bag.shroom > 0 && q.belly < 5) { this.bag.shroom--; this.gulp(false); } else this.say(this.bag.shroom ? "full2" : "beg2"); } if (o.k === "bush" && o.u.ripe && this.put("berry", o.u.x, o.u.y - 10)) { o.u.ripe = false; o.u.cd = 24; this.hand++; }
    if (o.k === "item" && !o.it.dead && this.put(o.it.k, o.it.x, o.it.y)) { o.it.dead = true; if (o.it.k === "shroom") this.hand++; }
    if (o.k === "beast") { this.me.face = sgn(b.x - this.me.x); b.face = sgn(this.me.x - b.x); if (this.bag.stone > 0 && b.belly < 3) { while (this.bag.stone > 0 && b.belly < 3) { this.bag.stone--; this.chomp(false); } } else this.say(this.bag.stone ? "full" : "beg"); }
  }
  eat(n, x, y, k) { this.hunger = Math.min(100, this.hunger + n); this.say("ate", { x, y, n, k }); }
  chomp(auto) { const b = this.beast; b.belly++; b.eat = 0.55; b.fed++; if (auto) b.auto++; this.say("chomp", { x: b.x + b.face * 14, y: b.y - 10, auto, first: b.fed === 1 }); }

  stoke() { this.fire = Math.min(FIRE, this.fire + BURN); this.lit++; this.say("stoke", { x: this.pot.x, y: this.pot.y - 4, first: this.lit === 1 }); }
  gulp(auto) { const q = this.puff; q.belly += 2; q.eat = 0.6; q.fed++; if (auto) q.auto++; this.say("gulp", { x: q.x, y: q.y - 10, auto }); if (q.fed === 1) q.cd = 1; }
  get freezing() { return this.cold && this.night && this.fire <= 0; } get night() { return this.cold && this.clock < NIGHT; }

  // ---- 滾來滾去的東西 ----
  drop(k, x, y, dir) { const L = this.items.filter(i => i.k === k && !i.dead); if (L.length >= 14) L[0].dead = true; const i = { k, x, y, dir, vy: 0, t: 0, rot: 0 }; this.items.push(i); return i; }
  roll(dt) {
    for (const i of this.items) { i.t += dt; const R = 5, tx = Math.floor(i.x / T), under = this.px(i.x, i.y + R + 0.6); if (!under) { i.vy = Math.min(420, i.vy + 620 * dt); i.x += clamp(mid(tx) - i.x, -60 * dt, 60 * dt); i.y += i.vy * dt; if (this.px(i.x, i.y + R)) { i.y = Math.floor((i.y + R) / T) * T - R; if (i.vy > 90) this.say("land", { x: i.x, y: i.y, v: i.vy, k: i.k }); i.vy = i.vy > 170 ? -i.vy * 0.28 : 0; } } else { if (i.vy < 0) { i.y += i.vy * dt; i.vy += 620 * dt; } else { i.vy = 0; i.y = Math.floor((i.y + R + 1) / T) * T - R; } const nx = i.x + i.dir * 36 * dt; if (this.px(nx + i.dir * R, i.y)) { i.dir *= -1; this.say("knock", { x: i.x, y: i.y, k: i.k }); } else i.x = nx; i.rot += i.dir * 36 * dt / R; }
      if (i.t > (i.k === "shroom" ? 80 : 50)) { i.dead = true; this.say("crumble", { x: i.x, y: i.y, k: i.k }); }
      if (i.k === "shroom" && !i.over && !i.lost && i.y > GROUND * T + 10 && i.x > this.pot.x) { i.lost = true; this.leak = this.t; this.say("leak", { x: i.x, y: i.y }); }
      const p = this.pot; if (!i.dead && Math.abs(i.x - p.x) < 12 && Math.abs(i.y - (p.y - 5)) < 12) { if (i.k === "coal") { if (this.fire < FIRE - BURN * 0.5) { i.dead = true; this.stoke(); if (i.up) { this.coalIn++; if (this.coalIn >= 3 && this.puff.auto >= 2 && !this.connected2) { this.connected2 = this.t; this.say("connected2"); } } } } else if (i.k === "shroom") { if (p.n >= POTMAX) { if (!i.over) { i.over = true; this.say("over", { x: i.x, y: i.y }); } } else { i.dead = true; p.n++; p.got++; this.say("pot", { x: p.x, y: p.y - 18, n: p.n }); if (p.got >= 3 && this.beast.auto >= 3 && !this.connected) { this.connected = this.t; this.say("connected"); } } } else { i.dir = sgn(i.x - p.x); this.say("knock", { x: i.x, y: i.y, k: i.k }); } } }
    const c = this.vein; if ((c.cd -= dt) <= 0) { c.cd = 7; if (this.items.filter(i => i.k === "coal" && !i.up).length < 4) this.drop("coal", c.x, c.y + 7, -1); }
    const s = this.spring; if ((s.cd -= dt) <= 0) { s.cd = 4.5; const pen = this.items.filter(i => i.k === "stone" && i.y < (GY + 10) * T).length; if (pen < 4) { this.drop("stone", s.x, s.y + 7, -1); this.say("spring", { x: s.x, y: s.y }); } } this.items = this.items.filter(i => !i.dead);
  }
  creature(dt) {
    const b = this.beast; b.vx = 0; if (!this.px(b.x, b.y + 1)) { b.vy = Math.min(380, b.vy + 620 * dt); b.y += b.vy * dt; if (this.px(b.x, b.y)) { b.y = Math.floor(b.y / T) * T; b.vy = 0; this.say("thump", { x: b.x, y: b.y }); } return; } if (b.eat > 0) { b.eat -= dt; return; } if (b.push > 0) { b.push -= dt; if (b.push <= 0) { b.belly--; const x = b.x - b.face * 15, ok = !this.px(x, b.y - 6); this.drop("shroom", ok ? x : b.x, b.y - 6, -b.face); this.say("plop", { x, y: b.y - 8, n: b.fed }); } return; }
    const S = this.items.filter(i => i.k === "stone" && Math.abs(i.y - (b.y - 5)) < 9), hit = S.find(i => Math.abs(i.x - b.x) < 19); if (hit && b.belly < 3) { hit.dead = true; b.face = sgn(hit.x - b.x) || b.face; this.chomp(true); return; } if (b.belly > 0) { if ((b.dig += dt) > 1.25) { b.dig = 0; b.push = 0.5; } return; }
    const see = S.filter(i => Math.abs(i.x - b.x) < 90 && this.clear(b.x, i.x, b.y - 6)).sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0]; if (see) { b.face = sgn(see.x - b.x); const nx = b.x + b.face * 26 * dt; if (Math.abs(see.x - b.x) > 40 && this.px(nx + b.face * 12, b.y + 2) && !this.px(nx + b.face * 14, b.y - 6)) { b.x = nx; b.vx = b.face * 26; } } else if ((b.look -= dt) <= 0) { b.look = 3 + this.r() * 3; if (!b.fed) this.say("lick", { x: b.x, y: b.y - 26 }); }
  }
  // 第二隻：吃香菇。旁邊有石頭或煤滾過來，就噗一顆泡泡把它包起來
  puffer(dt) {
    const q = this.puff; q.vx = 0; q.cd -= dt; if (!this.px(q.x, q.y + 1)) { q.vy = Math.min(380, q.vy + 620 * dt); q.y += q.vy * dt; if (this.px(q.x, q.y)) { q.y = Math.floor(q.y / T) * T; q.vy = 0; this.say("thump", { x: q.x, y: q.y }); } return; } if (q.eat > 0) { q.eat -= dt; return; }
    const near = this.items.filter(i => !i.dead && Math.abs(i.y - (q.y - 5)) < 12), s = near.find(i => i.k === "shroom" && Math.abs(i.x - q.x) < 15); if (s && q.belly < 5) { s.dead = true; q.face = sgn(s.x - q.x); this.gulp(true); return; }
    if (q.belly > 0 && q.cd <= 0) { const h = near.find(i => i.k !== "shroom" && i.t > 0.6 && Math.abs(i.x - q.x) < 16); if (h || q.fed === 1 && !q.lifts && !this.demo) { if (h) { h.dead = true; q.lifts++; } else this.demo = true; q.belly--; q.cd = 0.9; q.puffT = 0.35; const x = h ? h.x : q.x; q.face = sgn(x - q.x) || 1; this.bubbles.push({ x, y: q.y - 9, dir: q.face, t: 0, k: h?.k ?? null }); this.say("puff", { x, y: q.y - 22, k: h?.k ?? null }); return; } } if (q.puffT > 0) q.puffT -= dt;
    const food = q.belly < 4 && near.filter(i => i.k === "shroom" && Math.abs(i.x - q.x) < 80 && this.clear(q.x, i.x, q.y - 6)).sort((a, b) => Math.abs(a.x - q.x) - Math.abs(b.x - q.x))[0]; if (food) { q.face = sgn(food.x - q.x); const nx = q.x + q.face * 20 * dt; if (this.px(nx + q.face * 9, q.y + 2) && !this.px(nx + q.face * 10, q.y - 6)) { q.x = nx; q.vx = q.face * 20; } } else if ((q.look -= dt) <= 0) { q.look = 3 + this.r() * 3; if (!q.fed) this.say("sniff", { x: q.x, y: q.y - 24 }); }
  }
  // 泡泡＝倒過來的石頭：一直往上，碰到天花板就貼著滑，找到洞再往上；見到天空就破，東西落在鍋子那一邊
  float(dt) {
    for (const b of this.bubbles) { b.t += dt; const tx = Math.floor(b.x / T), line = tx < CLIFF ? GROUND : TOP; if (b.y < line * T - 5) { b.dead = true; let s = sgn(this.pot.x - b.x); if (this.px(b.x + s * T, line * T - 6) || !this.px(b.x + s * T, line * T + 2)) s = -s; if (b.k) { const i = this.drop(b.k, b.x + s * T * 0.95, line * T - 6, s); i.up = true; } this.say("burst", { x: b.x, y: b.y, k: b.k }); continue; }
      if (!this.px(b.x, b.y - 8)) { b.x += clamp(mid(tx) - b.x, -50 * dt, 50 * dt); b.y -= 52 * dt; } else { const nx = b.x + b.dir * 34 * dt; if (this.px(nx + b.dir * 7, b.y)) b.dir *= -1; else b.x = nx; } if (b.t > 26) { b.dead = true; if (b.k) this.drop(b.k, b.x, b.y, b.dir); this.say("burst", { x: b.x, y: b.y, k: b.k }); } } this.bubbles = this.bubbles.filter(b => !b.dead);
  }
  // 直接從第二段開始：第一隻已經接好了
  skip() { const cut = (x, y) => { this.tiles[y * W + x] = AIR; }; for (let x = GX + 20; x >= CLIFF; x--) cut(x, GY + 13); for (let y = GY + 10; y <= GY + 13; y++) cut(GX + 27, y); cut(GX + 26, GY + 13); cut(GX + 25, GY + 13); Object.assign(this.beast, { free: true, fed: 6, auto: 4 }); this.pot.n = 5; this.pot.got = 5; this.hand = 4; this.hunger = 90; this.bag.dirt = 10; this.connected = 0.01; this.t = 4; }
  clear(x0, x1, y) { for (let x = Math.min(x0, x1); x < Math.max(x0, x1); x += T / 2) if (this.px(x, y)) return false; return true; }
  step(dt) {
    this.t += dt; if (!(this.faint > 0)) this.hunger -= dt * 1.15 * (this.freezing ? 2 : 1); this.act(dt); this.roll(dt); this.creature(dt); this.puffer(dt); this.float(dt); if (this.connected) { if (!this.cold && this.t > this.connected + 10) { this.cold = true; this.clock = 0; this.say("night", { first: true }); } else if (this.cold) { const was = this.night; this.clock = (this.clock + dt) % (NIGHT + DAYT); if (was !== this.night) this.say(this.night ? "night" : "dawn"); } if (this.fire > 0) { this.fire -= dt; if (this.fire <= 0) { this.fire = 0; if (this.night) this.say("fireout", { x: this.pot.x, y: this.pot.y - 30 }); } } } for (const u of this.bushes) if (!u.ripe && (u.cd -= dt) <= 0) { u.ripe = true; this.say("ripe", { x: u.x, y: u.y }); } const p = this.pot; if ((p.cd -= dt) <= 0 && p.n > 0 && this.hunger < 66 && !(this.faint > 0)) { p.cd = 1.2; p.n--; this.eat(30, this.me.x, this.me.y - 16, "pot"); }
    if (this.hunger < 40 && !(this.faint > 0) && (this.nom = (this.nom ?? 0) - dt) <= 0) { const k = this.bag.berry ? "berry" : this.bag.shroom ? "shroom" : null; if (k) { this.nom = 0.8; this.use(k); } } // 餓了自己會從包包拿來吃
    if (this.hunger <= 0 && !(this.faint > 0)) { this.hunger = 0; this.faint = 2.4; this.faints++; this.orders = []; this.job = null; this.me.path = []; this.say("faint"); }
  }
  // 現在卡在哪一步（給畫面上那一行字用）
  get leaking() { return !!this.connected && this.leak > 0 && this.t - this.leak < 14 && this.pot.n < POTMAX - 2; }
  get chapter() { if (this.leaking) return 15; const b = this.beast, q = this.puff; if (this.cold) return this.connected2 ? 14 : q.lifts ? 13 : q.fed ? 12 : q.free ? 11 : this.lit ? 10 : this.bag.coal ? 9 : 8; return this.connected ? 7 : b.auto >= 1 ? 6 : b.fed >= 2 ? 5 : b.fed ? 4 : b.free ? this.bag.stone ? 3 : 2 : this.hand >= 2 ? 1 : 0; }
}
