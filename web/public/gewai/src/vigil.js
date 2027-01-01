// 守營地的規則。不碰畫面和聲音，Node 也能跑。座標：x=0 是營火，y 是離地高度（往上為正），單位是像素和秒。
// 一句話：白天抓夥伴、蓋牆；晚上怪來，守住營火。撐過五夜就贏。
export const LIMIT = 1080, WALL = 176, LAMP = 104, DAY = 45, WIN = 5, CREW = 6, HARD = 1.14; // HARD：每過一夜，怪的體力乘多少
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sgn = v => v < 0 ? -1 : 1;
// 夥伴會做什麼。need 是要打中幾下才抓得到
export const GUARD = {
  touchgrass: { k: "bash", dmg: 1, rate: 1, range: 62, hp: 12, need: 1, day: 1, tip: "很耐打，會擋在前面" },
  mochi: { k: "throw", dmg: 1, rate: 1.3, range: 210, slow: 2, hp: 5, need: 1, day: 1, tip: "丟雪球，打中的會變慢" },
  grindrat: { k: "bash", dmg: 1, rate: 0.5, range: 58, hp: 5, need: 2, day: 2, tip: "出手超快" },
  gummybear: { k: "bash", dmg: 1, rate: 1.2, range: 62, push: 210, hp: 9, need: 2, day: 2, tip: "把怪彈飛出去" },
  lanternfox: { k: "throw", dmg: 1, rate: 0.75, range: 280, air: true, hp: 5, need: 2, day: 3, tip: "看得遠，專打會飛的" },
  snoozer: { k: "shout", rate: 4.5, range: 170, stun: 1.6, hp: 6, need: 2, day: 3, tip: "大叫一聲，怪全部愣住" },
  burnout: { k: "throw", dmg: 3, rate: 2, range: 200, hp: 7, need: 3, day: 4, tip: "噴火，一下抵三下" },
  capybuddha: { k: "aura", rate: 1, range: 190, hp: 16, need: 3, day: 4, tip: "牠在的那一邊，怪都走很慢" },
};
export const FOE = {
  crawl: { hp: 4, speed: 38, dmg: 5, r: 12, drop: 1 }, runner: { hp: 3, speed: 84, dmg: 4, r: 11, drop: 1 },
  flyer: { hp: 3, speed: 52, dmg: 5, r: 12, drop: 1, y: 58 }, brute: { hp: 22, speed: 24, dmg: 16, r: 22, drop: 4 }, boss: { hp: 190, speed: 13, dmg: 14, r: 42, drop: 20 },
};
export const PRICE = { wall: [4, 8, 14], lamp: [6, 12], fire: [8, 14] }, WALLHP = [0, 16, 32, 56], FIREHP = [60, 90, 130];
// 每一夜來什麼：[種類, 幾隻, 從第幾秒開始, 每隔幾秒, 哪邊（0 兩邊輪流）]
export function wave(n) {
  const T = { 1: [["crawl", 8, 1, 3, 1]], 2: [["crawl", 13, 1, 2.3, 0], ["runner", 5, 12, 2.6, 0]], 3: [["crawl", 16, 1, 2, 0], ["runner", 9, 7, 2.5, 0], ["flyer", 9, 12, 2.4, 0]], 4: [["crawl", 20, 1, 1.7, 0], ["runner", 12, 7, 2.1, 0], ["flyer", 11, 11, 2.1, 0], ["brute", 4, 12, 7, 0]], 5: [["crawl", 22, 1, 1.7, 0], ["runner", 13, 6, 2.2, 0], ["flyer", 12, 10, 2.2, 0], ["brute", 4, 14, 8, 0], ["boss", 1, 20, 1, 1]] }[n]
    ?? [["crawl", 10 + n * 2, 1, Math.max(0.9, 2.4 - n * 0.08), 0], ["runner", 4 + n, 6, 2.2, 0], ["flyer", 4 + n, 10, 2.2, 0], ["brute", n - 2, 12, Math.max(3, 9 - n * 0.4), 0], ...(n % 5 ? [] : [["boss", n / 5, 20, 14, 1]])];
  return T.flatMap(([k, c, t0, dt, side]) => Array.from({ length: c }, (_, i) => ({ k, t: t0 + i * dt, side: side || (i % 2 ? 1 : -1) }))).sort((a, b) => a.t - b.t);
}
export const fresh = () => ({ day: 1, light: 5, fire: 0, walls: [0, 0], lamps: [0, 0], team: [], won: false });

export class Vigil {
  constructor(save = fresh(), rnd = Math.random) { this.r = rnd; this.ev = []; this.load(save); }
  load(s) {
    this.day = s.day; this.light = s.light; this.won = s.won; this.over = false; this.time = 0; this.hero = { x: 26, y: 0, vx: 0, face: 1, cd: 0, dash: 0, dashCd: 0, stun: 0, inv: 0 };
    this.spots = [{ id: "wallL", kind: "wall", side: -1, x: -WALL, lv: s.walls[0] }, { id: "wallR", kind: "wall", side: 1, x: WALL, lv: s.walls[1] }, { id: "lampL", kind: "lamp", side: -1, x: -LAMP, lv: s.lamps[0] }, { id: "lampR", kind: "lamp", side: 1, x: LAMP, lv: s.lamps[1] }, { id: "fire", kind: "fire", side: 0, x: 0, lv: s.fire }];
    for (const p of this.spots) { p.paid = 0; p.cd = 0; p.hp = p.max = p.kind === "wall" ? WALLHP[p.lv] : p.kind === "fire" ? FIREHP[p.lv] : 0; }
    this.guards = []; for (const id of s.team) this.enlist(id); this.cubes = []; this.shots = []; this.foes = []; this.dawn(true);
  }
  save() { const L = i => this.spots[i].lv; return { day: this.day, light: this.light, fire: L(4), walls: [L(0), L(1)], lamps: [L(2), L(3)], team: this.guards.map(g => g.id), won: this.won }; }
  say(type, o = {}) { this.ev.push({ type, ...o }); }
  get fire() { return this.spots[4]; }
  wallAt(side) { return this.spots[side < 0 ? 0 : 1]; }
  get teaching() { return !this.taught && this.day === 1 && this.phase === "day" && (!this.guards.length || !this.spots[1].lv); } // 第一天：學會之前時間不走
  enlist(id, x = null) { const n = q => this.guards.filter(g => g.side === q).length, side = n(1) <= n(-1) ? 1 : -1, G = GUARD[id], g = { id, side, x: x ?? side * (WALL - 40), y: 0, hp: G.hp, max: G.hp, cd: this.r(), face: side, down: false }; this.guards.push(g); this.post(); return g; }
  post() { for (const side of [-1, 1]) this.guards.filter(g => g.side === side).sort((a, b) => (GUARD[a.id].k === "bash" ? 0 : 1) - (GUARD[b.id].k === "bash" ? 0 : 1)).forEach((g, i) => { g.home = side * (WALL - 20 - i * 24); }); }

  dawn(first) {
    this.phase = "day"; this.t = 0; this.queue = []; this.foes.length = 0; for (const p of this.spots) if (p.max) p.hp = p.kind === "fire" ? Math.min(p.max, p.hp + p.max * 0.5) : p.max; for (const g of this.guards) { g.hp = g.max; g.down = false; }
    this.sparks = this.sparks ?? []; const pool = Object.keys(GUARD).filter(k => GUARD[k].day <= this.day), left = CREW - this.guards.length, n = Math.min(left, 2); this.wild = [];
    for (let i = 0; i < n; i++) { const newest = pool.filter(k => GUARD[k].day === Math.min(this.day, 4)), id = this.day === 1 ? ["touchgrass", "mochi"][i] : (i < 2 ? newest : pool)[this.r() * (i < 2 ? newest : pool).length | 0], side = this.day === 1 ? 1 : i % 2 ? -1 : 1, x = side * (this.day === 1 ? 300 + i * 210 : 330 + this.r() * 520); this.wild.push({ id, x, y: 0, home: x, need: GUARD[id].need, face: -side, flee: 0, stun: 0, wait: this.r() * 2, go: 0, tire: 0 }); }
    this.glows = Array.from({ length: 6 + Math.min(4, this.day) }, (_, i) => ({ x: (i % 2 ? -1 : 1) * (230 + this.r() * 760), n: 1 })); if (!first) { this.say("dawn", { day: this.day }); }
  }
  dusk() { this.phase = "night"; this.t = 0; this.queue = wave(this.day); this.total = this.queue.length; this.wild = []; this.say("night", { day: this.day }); }
  spark(x, n) { for (let i = 0; i < n; i++) this.sparks.push({ x, y: 14, vx: (this.r() - 0.5) * 150, vy: 90 + this.r() * 90, t: 0 }); }

  // ---- 每一步 ----
  step(dt, inp) {
    if (this.over) return; this.time += dt; this.moveHero(dt, inp); this.build(dt, inp); this.fly(dt); this.pickup(dt); this.wildlife(dt); this.guard(dt); this.enemies(dt);
    if (this.phase === "day") { if (!this.teaching) this.t += dt; else if ((this.idle = (this.idle ?? 0) + dt) > 75) this.taught = true; if (this.t >= DAY) this.dusk(); }
    else { this.t += dt; while (this.queue.length && this.queue[0].t <= this.t) { const q = this.queue.shift(), F = FOE[q.k], m = q.k === "boss" ? 1 : HARD ** (this.day - 1); this.foes.push({ k: q.k, side: q.side, x: q.side * (LIMIT - 380 + this.r() * 60), y: F.y ?? 0, hp: F.hp * m, max: F.hp * m, cd: 0, slow: 0, stun: 0, kb: 0, face: -q.side, r: F.r, ph: this.r() * 6, wind: 0, next: 4 }); if (q.k === "boss") this.say("boss"); } if (!this.queue.length && !this.foes.length) this.survive(); }
    if (this.fire.hp <= 0) { this.over = true; this.say("lose", { day: this.day }); }
  }
  survive() { const n = this.day; this.light += 2 + n; this.day++; this.say("clear", { day: n, gift: 2 + n }); if (n === WIN && !this.won) { this.won = true; this.say("win"); } this.dawn(); }
  target(x, face, day) { const L = day ? this.wild.filter(w => !w.caught) : this.foes; let best = null, bd = 300; for (const o of L) { const d = Math.abs(o.x - x) + (sgn(o.x - x) === face ? 0 : 70); if (d < bd) { bd = d; best = o; } } return best; }
  moveHero(dt, { mx = 0, fire = false, aim = null, dash = false }) {
    const h = this.hero; for (const k of ["cd", "dash", "dashCd", "stun", "inv"]) h[k] = Math.max(0, h[k] - dt); if (h.stun > 0) { h.vx *= Math.exp(-dt * 5); }
    else { if (dash && h.dashCd <= 0) { h.dash = 0.2; h.dashCd = 0.9; h.inv = Math.max(h.inv, 0.32); h.vx = (mx ? sgn(mx) : h.face) * 430; this.say("dash", { x: h.x }); } if (h.dash <= 0) h.vx += (mx * 158 - h.vx) * (1 - Math.exp(-dt * 16)); if (mx) h.face = sgn(mx); }
    h.x = clamp(h.x + h.vx * dt, -LIMIT + 30, LIMIT - 30);
    if (fire && h.cd <= 0 && h.stun <= 0) { h.cd = 0.3; const day = this.phase === "day", t = aim ? null : this.target(h.x, h.face, day), x0 = h.x + h.face * 9, y0 = 17; let tx, ty; if (aim) { tx = aim.x; ty = Math.max(4, aim.y); } else if (t) { tx = t.x + (t.vx ?? 0) * 0.3; ty = (t.y ?? 0) + (t.k === "boss" ? 34 : t.k === "brute" ? 20 : 10); } else { tx = h.x + h.face * 220; ty = 12; } const d = Math.max(40, Math.hypot(tx - x0, ty - y0)), tf = d / 470; h.face = sgn(tx - h.x); this.cubes.push({ x: x0, y: y0, vx: (tx - x0) / tf, vy: (ty - y0) / tf + 0.5 * 420 * tf, t: 0 }); this.say("throw", { x: h.x }); }
  }
  // 站在蓋東西的地方按住：一顆一顆把光放進去
  near() { let b = null, bd = 36; for (const p of this.spots) { const d = Math.abs(p.x - this.hero.x); if (d < bd) { bd = d; b = p; } } return b; }
  price(p) { return PRICE[p.kind][p.lv]; }
  build(dt, { use }) { const p = this.near(); this.paying = false; if (!use || !p || this.hero.stun > 0) return; const c = this.price(p); if (c === undefined) return; this.paying = true; if ((p.cd -= dt) > 0) return; p.cd = 0.11; if (this.light <= 0) { if ((this.poor ?? 0) < this.time) { this.poor = this.time + 1.5; this.say("poor", { x: p.x }); } return; } this.light--; p.paid++; this.say("pay", { x: p.x, n: p.paid, of: c }); if (p.paid >= c) { p.paid = 0; p.lv++; if (p.kind === "wall") p.hp = p.max = WALLHP[p.lv]; if (p.kind === "fire") { const m = FIREHP[p.lv]; p.hp += m - p.max; p.max = m; } this.say("built", { p }); } }
  hit(f, n, push = 0, slow = 0) { f.hp -= n; f.white = 0.1; if (f.k !== "boss") { f.kb = f.side * (push || 60) * (f.k === "brute" ? 0.35 : 1); f.stun = Math.max(f.stun, f.k === "brute" ? 0.04 : 0.12); } if (slow) f.slow = Math.max(f.slow, slow); this.say("hit", { x: f.x, y: f.y + 16, n, k: f.k }); if (f.hp <= 0 && !f.dead) { f.dead = true; this.spark(f.x, FOE[f.k].drop); this.say("kill", { x: f.x, y: f.y, k: f.k }); } }
  fly(dt) {
    for (const c of this.cubes) { c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy -= 420 * dt; if (c.y < 0 || c.t > 2) { c.dead = true; this.say("miss", { x: c.x }); continue; }
      if (this.phase === "night") { const f = this.foes.find(f => !f.dead && Math.abs(f.x - c.x) < f.r + 6 && c.y > f.y - 8 && c.y < f.y + f.r * 2 + 10); if (f) { c.dead = true; this.hit(f, 1); } }
      else { const w = this.wild.find(w => !w.caught && Math.abs(w.x - c.x) < 19 && c.y < 36); if (w) { c.dead = true; w.need--; w.stun = 0.45; w.flee = 0; this.say("tag", { w }); if (w.need <= 0) { w.caught = 0.9; this.say("catching", { w }); } } } }
    for (const s of this.shots) { const f = s.f; s.t += dt; const u = Math.min(1, s.t / s.d); s.x = s.x0 + (f.x - s.x0) * u; s.y = s.y0 + (f.y + f.r - s.y0) * u + Math.sin(u * 3.14) * 16; if (u >= 1) { s.dead = true; if (!f.dead) this.hit(f, s.n, 0, s.slow); } }
    this.cubes = this.cubes.filter(c => !c.dead); this.shots = this.shots.filter(s => !s.dead); this.foes = this.foes.filter(f => !f.dead);
  }
  pickup(dt) {
    const h = this.hero; for (const s of this.sparks) { s.t += dt; const d = Math.abs(h.x - s.x); if (s.t > 0.4 && d < 60) { s.x += (h.x - s.x) * Math.min(1, dt * 9); s.y += (16 - s.y) * Math.min(1, dt * 9); if (d < 12) { s.dead = true; this.light++; this.say("light", { x: s.x }); } } else { s.vy -= 420 * dt; s.x = clamp(s.x + s.vx * dt, -LIMIT, LIMIT); s.y += s.vy * dt; if (s.y < 3) { s.y = 3; s.vy = Math.abs(s.vy) > 60 ? -s.vy * 0.4 : 0; s.vx *= 0.6; } } if (s.t > 40) s.dead = true; }
    this.sparks = this.sparks.filter(s => !s.dead); for (const g of this.glows) if (Math.abs(g.x - h.x) < 16) { g.dead = true; this.spark(g.x, 1); this.say("glow", { x: g.x }); } this.glows = this.glows.filter(g => !g.dead);
  }
  // 野生的夥伴：看到你會跑，跑一下就喘
  wildlife(dt) {
    for (const w of this.wild) {
      if (w.caught) { if ((w.caught -= dt) <= 0) { w.gone = true; const g = this.enlist(w.id, w.x); this.say("joined", { g }); } continue; } w.stun -= dt; w.tire -= dt; w.vx = 0; if (w.stun > 0) continue; const d = w.x - this.hero.x;
      if (w.flee > 0) { w.flee -= dt; w.vx = w.dir * 118; if (w.flee <= 0) w.tire = 1.3; } else if (Math.abs(d) < 74 && w.tire <= 0) { w.flee = 1 + this.r() * 0.5; w.dir = Math.abs(w.x) > LIMIT - 130 ? -sgn(w.x) : sgn(d); this.say("spook", { w }); } else if (w.tire <= 0) { if ((w.wait -= dt) < 0) { w.wait = 1 + this.r() * 2; w.go = this.r() < 0.5 ? 0 : sgn(w.home - w.x + (this.r() - 0.5) * 80); } w.vx = w.go * 20; }
      w.x = clamp(w.x + w.vx * dt, -LIMIT + 60, LIMIT - 60); if (Math.abs(w.x) < WALL + 60) w.x = sgn(w.x) * (WALL + 60); if (w.vx) w.face = sgn(w.vx);
    } this.wild = this.wild.filter(w => !w.gone);
  }
  guard(dt) {
    for (const g of this.guards) { const G = GUARD[g.id]; g.vx = 0; if (g.down) continue; const d = g.home - g.x; if (Math.abs(d) > 5) { g.vx = clamp(d * 4, -120, 120); g.x += g.vx * dt; g.face = sgn(d); } else g.face = g.side; if ((g.cd -= dt) > 0) continue;
      let L = this.foes.filter(f => !f.dead && Math.abs(f.x - g.x) < G.range + f.r && (G.k !== "bash" || f.y < 30)); if (!L.length) continue; L.sort((a, b) => (G.air ? (b.y > 30) - (a.y > 30) : 0) || Math.abs(a.x) - Math.abs(b.x)); const f = L[0]; g.cd = G.rate; g.face = sgn(f.x - g.x);
      if (G.k === "throw") this.shots.push({ f, x0: g.x, y0: 14, x: g.x, y: 14, t: 0, d: 0.16 + Math.abs(f.x - g.x) / 520, n: G.dmg, slow: G.slow ?? 0, id: g.id }); else if (G.k === "bash") { this.hit(f, G.dmg, G.push); } else if (G.k === "shout") { for (const q of L) if (q.k !== "boss") q.stun = Math.max(q.stun, G.stun); } else if (G.k === "aura") for (const q of L) q.slow = Math.max(q.slow, 1.3); this.say("guard", { g, k: G.k }); }
    for (const p of this.spots) if (p.kind === "lamp" && p.lv && (p.shot = (p.shot ?? 0) - dt) <= 0) { const f = this.foes.filter(f => !f.dead && Math.abs(f.x - p.x) < 210).sort((a, b) => (b.y > 30) - (a.y > 30) || Math.abs(a.x) - Math.abs(b.x))[0]; if (f) { p.shot = p.lv > 1 ? 0.7 : 1.2; this.shots.push({ f, x0: p.x, y0: 46, x: p.x, y: 46, t: 0, d: 0.12 + Math.abs(f.x - p.x) / 700, n: 1, slow: 0, id: "lamp" }); this.say("zap", { x: p.x }); } }
  }
  hurtHero(x) { const h = this.hero; if (h.inv > 0) return; h.inv = 1.5; h.stun = 0.45; h.vx = sgn(h.x - x) * 260; const n = Math.min(3, this.light); this.light -= n; this.spark(h.x, n); this.say("ouch", { x: h.x, n }); }
  smash(p, n) { p.hp = Math.max(0, p.hp - n); p.white = 0.12; this.say("smash", { p, n }); if (p.hp <= 0 && p.kind === "wall") { p.lv = 0; p.max = 0; p.paid = 0; this.say("broken", { p }); } }
  enemies(dt) {
    const h = this.hero; for (const f of this.foes) {
      const F = FOE[f.k]; f.cd -= dt; f.slow -= dt; f.white = Math.max(0, (f.white ?? 0) - dt); if (f.kb) { f.x += f.kb * dt * 5; f.kb *= Math.exp(-dt * 12); if (Math.abs(f.kb) < 2) f.kb = 0; } if ((f.stun -= dt) > 0) { f.vx = 0; continue; } if (f.wind > 0) { f.vx = 0; if ((f.wind -= dt) <= 0) this.stomp(f); continue; }
      if (f.k === "boss" && (f.next -= dt) <= 0) { f.wind = 1.5; f.next = 6.5; this.say("windup", { f }); continue; }
      if (f.y < 30 && Math.abs(f.x - h.x) < f.r + 8) this.hurtHero(f.x); const w = this.wallAt(f.side), ax = Math.abs(f.x), in_ = f.x * f.side; let hitp = null, hitg = null;
      if (F.y) { f.y = in_ < 90 ? Math.max(12, f.y - 60 * dt) : F.y + Math.sin(this.time * 3 + f.ph) * 7; if (ax < 20) hitp = this.fire; }
      else { if (w.lv && in_ > WALL && in_ < WALL + f.r + 9) hitp = w; else hitg = this.guards.find(g => !g.down && g.side === f.side && in_ > g.x * f.side && Math.abs(g.x - f.x) < f.r + 13 && in_ < WALL + 8); if (!hitp && !hitg && ax < 16 + f.r) hitp = this.fire; }
      if (hitp || hitg) { f.vx = 0; if (f.cd <= 0) { f.cd = f.k === "runner" ? 0.8 : 1.1; f.lunge = 0.15; if (hitp) this.smash(hitp, F.dmg); else { hitg.hp -= Math.ceil(F.dmg / 3); hitg.white = 0.12; this.say("bite", { g: hitg }); if (hitg.hp <= 0) { hitg.down = true; this.say("down", { g: hitg }); } } } continue; }
      f.vx = -f.side * F.speed * (f.slow > 0 ? 0.45 : 1); f.x += f.vx * dt; f.face = -f.side; if (f.x * f.side < 0) f.x = 0;
    }
  }
  stomp(f) { const R = 150; this.say("stomp", { f, r: R }); if (Math.abs(this.hero.x - f.x) < R) this.hurtHero(f.x); for (const p of this.spots) if (p.kind !== "lamp" && p.hp > 0 && Math.abs(p.x - f.x) < R) this.smash(p, 9); for (const g of this.guards) if (!g.down && Math.abs(g.x - f.x) < R) { g.hp -= 3; if (g.hp <= 0) { g.down = true; this.say("down", { g }); } } }
}
