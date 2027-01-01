// 世界：一個維度＝一份材質＋一群格靈＋一套物理常數。這個檔案不碰畫面和聲音，只把「發生了什麼」丟進 events。
import { Cells, CELL } from "./cells.js";
import { boxHit, collide, physics } from "./body.js";
import { think } from "./brain.js";
import { matches } from "./db.js";
import { applyStatus, run } from "./effects.js";
import { judge } from "./interact.js";
import { clamp, rng } from "./rng.js";
import { generate } from "./worldgen.js";

export const DAY = 480; // 一天幾秒
const MAX = 170;
let uid = 1;

export class Entity {
  constructor(sp, x, y, scale = 1) {
    Object.assign(this, { uid: uid++, sp, x, y, vx: 0, vy: 0, dx: 0, dy: 1, rot: 0, face: 1, st: {}, ctl: { lat: 0, x: 0, y: 0, jump: 0 }, hunger: 60 + Math.random() * 35, energy: 55 + Math.random() * 45, mood: 60, age: 0, next: Math.random(), hue: 0, squash: 0, fric: 0.8, sub: 0, met: new Map(), quiet: 0, eatT: 0, foodT: 0, homeX: x });
    this.setScale(scale);
  }
  setScale(s) { this.scale = s; this.w = this.sp.box.w * s; this.h = this.sp.box.h * s; this.hw = this.w / 2; this.hh = this.h / 2; }
}

export class World {
  constructor(uni, dim, seed) {
    this.uni = uni; this.db = uni.db; this.dim = structuredClone(dim); this.r = rng(seed * 77 + 5); this.cells = generate(this.db, dim, seed);
    this.pw = this.cells.w * CELL; this.ph = this.cells.h * CELL; this.ents = []; this.events = []; this.time = 0; this.tick = 0; this.clock = DAY * 0.2; this.turn = 0;
    this.base = { x: dim.gravity[0], y: dim.gravity[1] }; this.g = { ...this.base }; this.cursor = null; this.view = { x: 0, y: 0, w: 480, h: 270 }; this.migrate = 0; this.warned = 0; this.sky = "clear"; this.social = false; this.skyT = 100; this.lead = null;
    this.populate();
  }
  // ---- 事件：畫面和聲音只看這個 ----
  emit(e) { if (this.events.length < 400) this.events.push(e); }
  fx(id, x, y, n = 1) { this.emit({ type: "fx", id, x, y, n }); }
  cellFx(cx, cy, m, n) { this.emit({ type: "cell", m, x: cx * CELL, y: cy * CELL, n }); }
  sound(id, x, y, vol = 1) { this.emit({ type: "sound", id, x, y, vol }); }
  voice(e, step = 0) { this.emit({ type: "voice", e, step }); }
  say(e, lines, p = 1) { if (!lines?.length || this.r() > p || (e.sayT ?? 0) > this.time) return; e.sayT = this.time + 3.4; this.emit({ type: "say", e, text: lines[this.r() * lines.length | 0] }); this.voice(e); }
  log(text, extra) { this.emit({ type: "log", text, ...extra }); }
  count(id, v) { this.uni.count(id, v); this.emit({ type: "count", id, v }); }

  // ---- 查詢 ----
  biomeAt(x) { return this.cells.biomeAt(clamp(x / CELL | 0, 0, this.cells.w - 1)); }
  countOf(id) { let n = 0; for (const e of this.ents) if (e.sp.id === id) n++; return n; }
  around(e, r) { return this.ents.filter(o => o !== e && Math.abs(o.x - e.x) < r && Math.abs(o.y - e.y) < r && Math.hypot(o.x - e.x, o.y - e.y) < r); }
  near(e, sel, r) {
    const f = typeof sel === "function" ? sel : o => matches(sel, o.sp, e.sp); let best = null, bd = r;
    for (const o of this.ents) if (o !== e && Math.abs(o.x - e.x) < bd && f(o)) { const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  zoneAt(x, y) { return this.cells.layerAt?.(clamp(x / CELL | 0, 0, this.cells.w - 1), y / CELL | 0) ?? this.biomeAt(x); }
  // 頭上有沒有東西擋雨
  covered(x, y) { const C = this.cells, B = this.db.M.block, id = this.db.matId, cx = x / CELL | 0; for (let j = (y / CELL | 0), n = 0; j > 0 && n < 90; j--, n++) { const c = C.get(cx, j); if (B[c] || c === id.leaf || (C.bg[j * C.w + cx] && n > 3)) return true; } return false; }
  get phase() { const n = this.dim.night; if (n === "always") return "night"; if (n === "never") return "day"; const u = this.clock % DAY / DAY; return u < 0.52 ? "day" : u < 0.64 ? "dusk" : u < 0.94 ? "night" : "dusk"; }
  get dark() { const n = this.dim.night; if (n === "always") return 0.46; if (n === "never") return this.dim.id === "void404" ? 0.3 : 0; const u = this.clock % DAY / DAY; const s = (a, b, x) => clamp((x - a) / (b - a), 0, 1); return 0.46 * (s(0.54, 0.68, u) - s(0.9, 1, u)); }

  // ---- 生與滅 ----
  spawn(id, x, y, scale = 1) {
    const sp = typeof id === "string" ? this.db.species[id] : id; if (!sp || this.ents.length >= MAX) return null;
    const e = new Entity(sp, clamp(x, 20, this.pw - 20), clamp(y, 20, this.ph - 20), scale); if (this.r() < 1 / 64 && sp.kind !== "object") { e.hue = 40 + this.r() * 280; e.shiny = true; }
    this.ents.push(e); if (!sp.boss) this.uni.saw(sp.id); return e;
  }
  remove(e) { e.dead = true; if (e.carry) e.carry.carried = null; if (e.carried) e.carried.carry = null; const i = this.ents.indexOf(e); if (i >= 0) this.ents.splice(i, 1); }
  // 歸格：身體散成像素塵，回到土裡變成草（像素守恆定律）
  dissolve(e, why) { this.cells.scatter(e.x / CELL | 0, e.y / CELL | 0, this.db.matId.dust, Math.round(8 + e.sp.body.mass * 4), 4); this.fx("pixel", e.x, e.y, 12); this.sound("sad", e.x, e.y, 0.5); if (why) this.log(why); this.remove(e); }
  eat(e, food, gift) {
    if (food.dead || food.mate) return; const drink = food.sp.tags.includes("drink");
    e.hunger = clamp(e.hunger + (food.sp.kind === "object" ? 40 : 60), 0, 100); if (drink) e.energy = clamp(e.energy + 35, 0, 100); e.mood = clamp(e.mood + 8, 0, 100); e.squash = 0.25;
    this.meet({ layer: "diet", key: `diet:${e.sp.id}>${food.sp.id}`, name: gift ? "外送到府" : food.held ? "謝謝招待" : drink ? "乾杯" : "食物鏈", text: gift ? `${e.sp.name}收到了${food.sp.name}。` : `${e.sp.name}${drink ? "喝掉了" : "吃掉了"}${food.sp.name}。` }, e, food);
    this.emit({ type: "fed", e, food: food.sp.id }); if (gift?.sp) this.emit({ type: "delivered", e: gift });
    this.sound(drink ? "splash" : "crunch", e.x, e.y); this.fx("pixel", food.x, food.y, 8);
    if (food.sp.kind !== "object") this.cells.scatter(food.x / CELL | 0, food.y / CELL | 0, this.db.matId.dust, 8, 3);
    this.remove(food);
  }
  blink(e, range) {
    for (let i = 0; i < 14; i++) { const x = clamp(e.x + (this.r() - 0.5) * 2 * range, 20, this.pw - 20), y = clamp(e.y + (this.r() - 0.5) * 1.4 * range, 20, this.ph - 20); if (e.sp.body.phase || !boxHit(this, x, y, e.hw, e.hh)) { this.fx("pixel", e.x, e.y, 6); e.x = x; e.y = y; e.vx = e.vy = 0; this.fx("pixel", x, y, 6); this.sound("glitch", x, y, 0.4); return; } }
  }
  warp(e) { if (e.mate || e.boss || (e.sp.kind === "object" && e.sp.tags.includes("portal"))) return; if (e.held) e.held = false; const to = this.uni.sendAway(e, this.dim.id); this.fx("pixel", e.x, e.y, 16); this.sound("whoosh", e.x, e.y); this.log(`${e.sp.name}掉進壞點，去了${to.name}`, { warp: to.id }); this.remove(e); }
  impact(e, v, m) {
    this.sound(this.db.M.bounce[m] > 0.3 || e.sp.body.bounce > 0.5 ? "boing" : v > 260 ? "thud" : "pop", e.x, e.y, clamp(v / 500, 0.08, 1) * (v > 150 ? 1 : 0.35));
    if (v > 330) { e.mood = clamp(e.mood - 3, 0, 100); this.say(e, e.sp.lines.land, 0.5); this.fx("star", e.x + e.dx * e.hw, e.y + e.dy * e.hh, 3); if (e.asleep) e.asleep = false; }
    const id = this.db.matId, cx = (e.x + e.dx * (e.hw + 2)) / CELL | 0, cy = (e.y + e.dy * (e.hh + 2)) / CELL | 0;
    if (v * Math.sqrt(e.sp.body.mass) > 520) { // 夠重又夠快：砸出碎屑
      let n = 0; for (let j = -3; j <= 3; j++) for (let i = -6; i <= 6; i++) { const c = this.cells.get(cx + i, cy + j); if ((c === id.ice || c === id.glass || c === id.candy) && this.cells.set(cx + i, cy + j, 0)) n++; else if ((c === id.grass || c === id.soil) && this.r() < 0.12) { this.cells.set(cx + i, cy + j, id.sand); n++; } }
      if (n) { this.cellFx(cx, cy, m, 10); this.sound("crunch", e.x, e.y); }
    }
  }

  // ---- 找落腳處 ----
  spot(sp, cx) {
    const C = this.cells, M = this.db.M, dy = Math.sign(this.dim.gravity[1]) || 1, H = C.h, col = i => dy > 0 ? i : H - 1 - i, hh = Math.ceil(sp.box.h / 4) + 1, hw = Math.ceil(sp.box.w / 4) + 1;
    cx = clamp(cx | 0, hw + 3, C.w - hw - 3); let ground = -1;
    for (let i = 3; i < H - 3; i++) if (M.block[C.get(cx, col(i))] && !(this.dim.islands && i < C.surf[cx] - 8)) { ground = i; break; }
    if (ground < 0) return null;
    if (sp.move.type === "swim") { for (let t = 0; t < 30; t++) { const x = cx + (this.r() - 0.5) * 80 | 0, i = 4 + this.r() * (H - 10) | 0; if (M.state[C.get(x, col(i))] === 3 && M.state[C.get(x, col(i - 5))] === 3 && !boxHit(this, x * CELL, col(i) * CELL, sp.box.w / 2, sp.box.h / 2)) return { x: x * CELL, y: col(i) * CELL }; } return null; }
    const lift = sp.move.type === "fly" || sp.move.type === "float" ? 14 + this.r() * 40 : 0;
    for (let k = 0; k < 40; k++) { const i = ground - hh - lift - k, y = col(i) * CELL; if (i < 6) return null; if (!boxHit(this, cx * CELL, y, sp.box.w / 2, sp.box.h / 2)) { const s = M.state[C.get(cx, col(i))]; if (sp.kind !== "object" && s === 3 && sp.body.density > 0.95 && this.dim.id !== "buffer") return null; return { x: cx * CELL, y }; } }
    return null;
  }
  // 離 (x, y) 最近、放得下這個身體的空位。會游的優先找水裡
  free(sp, x, y, scale = 1) {
    const hw = sp.box.w * scale / 2, hh = sp.box.h * scale / 2, swim = sp.move?.type === "swim"; x = clamp(x, hw + 6, this.pw - hw - 6); y = clamp(y, hh + 6, this.ph - hh - 6); let dry = null;
    for (let r = 0; r <= 1200; r += 8) for (let i = 0, n = r ? Math.min(40, 8 + (r >> 3)) : 1; i < n; i++) {
      const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / n * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (boxHit(this, px, py, hw, hh)) continue; if (!swim || this.db.M.state[this.cells.get(px / CELL | 0, py / CELL | 0)] === 3) return { x: px, y: py }; dry ??= { x: px, y: py }; if (r > 200) return dry;
    }
    return dry ?? { x, y };
  }
  settle(sp, hidden) { // 找一個符合棲地的位置
    const B = sp.home?.dim === this.dim.id ? this.cells.spans.filter(s => !sp.home.biomes || sp.home.biomes.includes(s.b.id)) : this.cells.spans;
    for (let t = 0; t < 24; t++) { const s = B[this.r() * B.length | 0]; if (!s) return null; const cx = s.x0 + 12 + this.r() * (s.x1 - s.x0 - 24), px = cx * CELL; if (hidden && px > this.view.x - 60 && px < this.view.x + this.view.w + 60) continue; const p = this.spot(sp, cx); if (p) return p; }
    return null;
  }
  populate() {
    for (const sp of Object.values(this.db.species)) if (sp.home?.dim === this.dim.id) { const [a, b] = sp.home.pop ?? [1, 3], n = Math.round((a + b) / 2); for (let i = 0; i < n; i++) { const p = this.settle(sp); if (p) this.spawn(sp, p.x, p.y).age = 60; } }
    const K = this.cells.camp; for (const [id, dx] of this.dim.camp?.props ?? []) this.spawn(id, (K.x + dx) * CELL, (K.y - 5) * CELL);
    for (const l of this.dim.layers ?? []) for (const [id, n] of l.guests ?? []) for (let i = 0; i < n; i++) { const sp = this.db.species[id], x = 40 + this.r() * (this.pw - 80), next = this.dim.layers[this.dim.layers.indexOf(l) + 1]?.depth ?? l.depth + 110, p = this.free(sp, x, (this.cells.surf[x / CELL | 0] + l.depth + 15 + this.r() * (next - l.depth - 30)) * CELL); this.spawn(sp, p.x, p.y).age = 60; }
    for (const s of this.cells.spans) for (const [id, n] of s.b.props ?? []) for (let i = 0; i < n; i++) this.prop(id, s);
    for (let i = 0; i < 2; i++) { const p = this.spot(this.db.species.deadpixel ?? { box: { w: 12, h: 12 }, move: {}, body: {}, kind: "object" }, this.cells.w * (0.3 + i * 0.4 + this.r() * 0.1)); if (p) this.spawn("deadpixel", p.x, p.y - Math.sign(this.base.y || 1) * 34); }
  }
  prop(id, s) { const sp = this.db.species[id]; if (!sp) return; for (let t = 0; t < 8; t++) { const p = this.spot(sp, s.x0 + 15 + this.r() * (s.x1 - s.x0 - 30)); if (p) { const e = this.spawn(sp, p.x, p.y); if (e) e.prop = s.b.id; return; } } }

  // ---- 互動 ----
  meet(o, a, b) { const first = this.uni.found(o.key); this.emit({ type: "meet", first, layer: o.layer, key: o.key, name: o.name, text: o.text, a, b }); }
  touch(a, b) {
    if (a.sp.kind === "object" && b.sp.kind === "object" && !a.held && !b.held && Math.hypot(a.vx, a.vy) + Math.hypot(b.vx, b.vy) < 40) return;
    if (a.sp.boss || b.sp.boss) return; // 大傢伙的事交給 boss.js
    if (a.carried || b.carried || a.quiet > this.time || b.quiet > this.time) return;
    // 用手把吃的送到嘴邊：不餓也會收下
    for (const [f, e] of [[a, b], [b, a]]) if (f.held && f.sp.kind === "object" && e.sp.kind !== "object" && !e.boss && this.likes(e.sp, f.sp)) { if (e.hunger > 97 && e.fullT > this.time) return;
      // 要在嘴邊停一下，而且是離果子最近的那隻，路過的才不會半路攔截
      if (this.near(f, o => o.sp.kind !== "object" && this.likes(o.sp, f.sp), 80) !== e) return; if (f.offer !== e || this.time - f.offerAt > 0.8) { f.offer = e; f.offerT = this.time + 0.2; } f.offerAt = this.time; if (this.time < f.offerT) return;
      e.fullT = this.time + 3; this.eat(e, f); return; }
    if ((a.met.get(b.uid) ?? 0) > this.time) return;
    if ((a.sp.kind === "object") !== (b.sp.kind === "object")) { const o = a.sp.kind === "object" ? a : b; if ((o.busy ?? 0) > this.time && !a.held && !b.held) return; o.busy = this.time + 2.5; }
    const o = judge(this.db, a, b, this.r); if (!o) return;
    const hand = a.held || b.held, wait = this.time + (hand ? 2.2 : 6 + this.r() * 6); a.met.set(b.uid, wait); b.met.set(a.uid, wait); a.quiet = b.quiet = this.time + (hand ? 0.5 : 1.6); if (a.met.size > 40) a.met.clear(); if (b.met.size > 40) b.met.clear();
    const [p, q] = o.flip ? [b, a] : [a, b];
    if (o.layer === "diet") { if (!q.mate && !q.boss) this.eat(p, q); return; }
    this.meet(o, p, q); run(this, o.effects, p, q);
  }
  likes(sp, food) { return sp.dietEnts.some(s => matches(s, food, sp)) || (food.asCell !== undefined && sp.dietCells.has(this.db.matId[food.asCell])); }
  pet(e) {
    this.emit({ type: "pet", e });
    if (e.sp.kind === "object") { e.squash = 0.2; this.voice(e); }
    else { e.mood = clamp(e.mood + 10, 0, 100); e.squash = 0.3; this.emit({ type: "glad", e }); this.fx("heart", e.x, e.y - e.h / 2, 1); e.sayT = 0; this.say(e, e.sp.lines.pet); if (e.asleep && this.r() < 0.3) e.asleep = false; }
    run(this, e.sp.onPet, e);
  }

  // ---- 每一步（固定 1/60 秒） ----
  step(dt) {
    dt *= this.dim.timeScale; this.time += dt; this.clock += dt; this.tick++;
    if (this.dim.rotate) { // 重力輪流轉（正式地圖不用，引擎保留給實驗）
      this.turn += dt; const left = this.dim.rotate - this.turn;
      if (left < 4 && !this.warned) { this.warned = 1; this.log("重力即將重新整理"); this.sound("alarm", this.view.x + this.view.w / 2, this.view.y, 0.5); }
      if (left <= 0) { this.turn = 0; this.warned = 0; const s = [[0, 1], [1, 0], [0, -1], [-1, 0]], m = Math.hypot(this.base.x, this.base.y) || 1, i = this.r() * 4 | 0; this.base = { x: s[i][0] * m, y: s[i][1] * m }; this.g = { ...this.base }; this.sound("whoosh", this.view.x + this.view.w / 2, this.view.y); this.log(`重力現在朝${["下", "右", "上", "左"][i]}`); }
    }
    const E = this.ents, V = this.view;
    if (this.tick % 15 === 0) this.auras();
    for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (!e) continue; if (e.carried) { const c = e.carried; e.x = c.x; e.y = Math.max(e.h / 2 + 4, c.y - c.h / 2 - e.h / 2 + 3); e.vx = c.vx; e.vy = c.vy; continue; } this.live(e, dt); if (e.dead) continue; if (e.sp.kind !== "object" && !e.sp.boss) think(this, e, dt); if (e.held && e.pull) { const k = 14; e.vx = (e.pull.x - e.x) * k; e.vy = (e.pull.y - e.y) * k; } physics(this, e, dt); }
    // 碰撞：先依 x 排序，只比附近的
    const S = E.slice().sort((a, b) => a.x - a.hw - b.x + b.hw);
    for (let i = 0; i < S.length; i++) { const a = S[i]; if (a.dead) continue; for (let j = i + 1; j < S.length && S[j].x - S[j].hw < a.x + a.hw + 2; j++) { const b = S[j]; if (!a.dead && !b.dead && collide(this, a, b)) this.touch(a, b); } }
    // 材質：只算鏡頭附近，每秒 30 次
    if (this.tick % 2 === 0) {
      const gx = Math.abs(this.g.x) > Math.abs(this.g.y) ? Math.sign(this.g.x) : 0, gy = gx ? 0 : Math.sign(this.g.y) || 1;
      if (this.g.x || this.g.y) this.cells.step(V.x / CELL - 40, V.y / CELL - 40, (V.x + V.w) / CELL + 40, (V.y + V.h) / CELL + 40, gx, gy);
      const R = this.cells.reacted; for (let i = 0; i < R.length; i += 3) { const q = this.db.reactions[R[i]]; this.uni.found(`cell:${q.a}+${q.b}`) && this.log(`材質反應：${q.name}`); if (this.r() < 0.06) this.sound(q.a === "spark" ? "zap" : ["fire", "lava", "water"].includes(q.a) ? "sizzle" : "pop", R[i + 1] * CELL, R[i + 2] * CELL, 0.25); } R.length = 0;
      this.weather();
    }
    if (this.tick % 120 === 0) this.ecology();
    if (this.dim.night === "cycle") this.season(dt);
  }
  // 天氣：每 90～150 秒換一次。只有會日夜交替的維度有
  setSky(k) { this.sky = k; this.skyT = 90 + this.r() * 60; this.log({ clear: "天放晴了，草曬得香香的", rain: "下雨了，快找地方躲", mist: "起霧了，平常害羞的也敢出來走走", meteor: "抬頭！今晚有像素流星雨" }[k]); }
  season(dt) {
    if ((this.skyT -= dt) <= 0) { const q = this.r(); this.setSky(this.sky !== "clear" ? "clear" : this.phase === "night" && q < 0.35 ? "meteor" : q < 0.7 ? "rain" : "mist"); }
    const V = this.view, C = this.cells, id = this.db.matId, x = (V.x + this.r() * V.w) / CELL | 0, open = !this.biomeAt(x * CELL).weather && V.y / CELL < C.surf[clamp(x, 0, C.w - 1)] + 20;
    if (this.sky === "rain" && this.tick % 6 === 0) {
      for (let i = 0; i < 40; i++) { const a = (V.x + this.r() * V.w) / CELL | 0, b = (V.y + this.r() * V.h) / CELL | 0, c = C.get(a, b); if (c === id.fire && !this.covered(a * CELL, b * CELL - 6)) C.set(a, b, id.steam); else if (c === id.soil && C.get(a, b - 1) === 0 && this.r() < 0.3) C.set(a, b, id.grass); }
      if (open && this.r() < 0.2 && C.get(x, Math.max(2, V.y / CELL | 0)) === 0) C.set(x, Math.max(2, V.y / CELL | 0), id.water);
      if (this.tick % 60 === 0) for (const e of this.ents) if (e.x > V.x - 100 && e.x < V.x + V.w + 100 && !this.biomeAt(e.x).weather && !this.covered(e.x, e.y - e.hh)) applyStatus(this, e, "wet", 2.5);
    } else if (this.sky === "meteor" && open && this.r() < dt * 0.35) { C.scatter(x, Math.max(4, V.y / CELL | 0), this.r() < 0.2 ? id.crystal : id.dust, 3, 2); this.sound("chime", x * CELL, V.y, 0.4); }
    if (this.sky === "meteor" && this.tick % 120 === 0) for (const e of this.ents) if (e.sp.kind !== "object" && !e.asleep && e.x > V.x && e.x < V.x + V.w) { e.mood = clamp(e.mood + 2, 0, 100); if (this.r() < 0.15) this.fx("heart", e.x, e.y - e.hh, 1); }
  }
  live(e, dt) {
    e.age += dt; if (e.sp.id === "fruit" && !e.held && e.age > 150 && !e.keep) { this.remove(e); return; }
    const s = e.st; for (const k in s) if ((s[k] -= dt) <= 0) delete s[k];
    if ((this.tick + e.uid) % 15 === 0) this.feel(e);
    if (e.sp.kind === "object") return;
    const V = this.view, seen = e.x > V.x - 200 && e.x < V.x + V.w + 200 && e.y > V.y - 200 && e.y < V.y + V.h + 200;
    if (!seen) { if (e.hunger < 60) e.hunger += dt * 2; e.energy = clamp(e.energy + (e.asleep ? 4 : 0) * dt, 20, 100); } // 沒人看的時候會自己照顧自己
    else { e.hunger -= dt * (e.asleep ? 0.12 : 0.34) * Math.min(1.4, 0.7 + e.sp.body.mass * 0.12); e.energy += dt * (e.asleep ? 4.5 : -0.24); }
    if (s.burning) { e.energy -= dt * 4; e.mood -= dt * 3; if (this.r() < dt * 3) this.cells.scatter(e.x / CELL | 0, (e.y - e.h / 2) / CELL | 0, this.db.matId.fire, 1, 2); }
    if (s.hyped) e.energy -= dt * 3; if (s.zen) e.mood += dt * 1.5; if (s.viral) e.mood += dt * 2;
    e.mood += dt * ((e.hunger < 20 ? 20 : e.energy < 15 ? 35 : 58) - e.mood) * 0.02;
    e.hunger = clamp(e.hunger, 0, 100); e.energy = clamp(e.energy, 0, 100); e.mood = clamp(e.mood, 0, 100);
    if (e.scale < 1 && e.age < 90 && !e.held) e.setScale(Math.min(1, e.scale + dt / 90));
    if (e.mate || e.boss) e.hunger = Math.max(e.hunger, 8); // 夥伴會喊餓，但不會餓倒
    e.starve = e.hunger <= 0 ? (e.starve ?? 0) + dt : 0; if (e.starve > 80 && e.sp.home) this.dissolve(e, `${e.sp.name}餓到歸格了，牠的像素會長成新的草`);
    const t = e.sp.trail; if (t && e.grounded && Math.abs(e.vx) + Math.abs(e.vy) > 4 && this.r() < t.chance * dt * 20) { const cx = (e.x + e.dx * (e.hw + 1)) / CELL | 0, cy = (e.y + e.dy * (e.hh + 1)) / CELL | 0; if (this.db.M.block[this.cells.get(cx, cy)] && ["soil", "sand", "ash"].includes(this.db.mats[this.cells.get(cx, cy)].id)) this.cells.set(cx, cy, this.db.matId[t.cell]); }
  }
  // 身體泡在什麼、踩著什麼
  feel(e) {
    const C = this.cells, seen = new Set(); if (e.carried) return;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) seen.add(C.get((e.x - e.hw + (i / 3) * e.hw * 2) / CELL | 0, (e.y - e.hh + (j / 4) * (e.hh * 2 + 2)) / CELL | 0));
    for (const c of seen) { const t = this.db.mats[c].touch; if (t && !(e.sp.body.phase && c !== this.db.matId.glitch)) { const had = !!e.st.burning; run(this, t, e); if (!had && e.st.burning) { this.say(e, e.sp.lines.scared, 0.6); this.sound("sizzle", e.x, e.y, 0.5); } } }
  }
  auras() {
    for (const e of this.ents) for (const a of e.sp.aura) for (const o of this.around(e, a.radius)) {
      const d = Math.hypot(o.x - e.x, o.y - e.y) || 1, k = a.power * (1 - d / a.radius), obj = o.sp.kind === "object", m = 1 / Math.sqrt(o.sp.body.mass);
      if (a.type === "push") { if (Math.sign(o.x - e.x) === e.face && Math.abs(o.y - e.y) < 34 && !o.held) { o.vx += e.face * k * 95 * m; if (o.sp.body.mass < 0.6) o.vy -= k * 60 * (o.dy || 0); } }
      else if (a.type === "pull") { if (!o.held && !(obj && o.sp.body.gravity === 0)) { o.vx -= (o.x - e.x) / d * k * 90 * m; o.vy -= (o.y - e.y) / d * k * 90 * m; } }
      else if (a.type === "heat") { delete o.st.frozen; if (!obj) o.mood = clamp(o.mood + 0.4 * k, 0, 100); if (o.st.wet) o.st.wet -= 0.6; }
      else if (a.type === "chill") delete o.st.burning;
      else if (a.type === "calm") { if (!obj) { o.mood = clamp(o.mood + 0.5 * k, 0, 100); if (o.st.hyped) o.st.hyped -= 0.5; if (o.st.viral) o.st.viral -= 0.3; } }
      else if (a.type === "wake") { if (o.asleep && this.r() < 0.1) o.asleep = false; }
      else if (a.type === "charge") { if (o.sp.elements.includes("volt")) o.energy = clamp(o.energy + k, 0, 100); }
      else if (a.type === "stabilize") { delete o.st.glitched; delete o.st.possessed; }
    }
    for (const e of this.ents) if (e.sp.aura.some(a => a.type === "pull")) for (let i = 0; i < 6; i++) { const x = (e.x / CELL + (this.r() - 0.5) * 16) | 0, y = (e.y / CELL + (this.r() - 0.5) * 16) | 0; if (this.db.M.state[this.cells.get(x, y)] > 1) { this.cellFx(x, y, this.cells.get(x, y), 1); this.cells.set(x, y, 0); } }
  }
  weather() {
    const V = this.view, b = this.biomeAt(V.x + V.w * this.r()), w = b.weather; if (!w || this.r() > w.rate / 30 * (V.w / 480)) return;
    const up = -(Math.sign(this.g.y) || 0), x = (V.x + this.r() * V.w) / CELL | 0, y = up <= 0 ? Math.max(2, V.y / CELL - 6) : Math.min(this.cells.h - 3, (V.y + V.h) / CELL + 6); if (this.biomeAt(x * CELL).weather !== w) return;
    const wall = this.cells.bg[(y | 0) * this.cells.w + x]; if (wall && !(wall & 128)) return; // 洞穴裡不下雪，不然會堆在看不到的天花板上
    const s = this.db.M.state[this.cells.get(x, y | 0)]; if (s === 0 || s === 3) this.cells.set(x, y | 0, this.db.matId[w.cell]);
  }
  ecology() {
    const S = Object.values(this.db.species), n = {}; for (const e of this.ents) (n[e.sp.id] ??= []).push(e);
    // 繁殖：吃飽、心情好、旁邊有同類
    for (const id in n) { const sp = this.db.species[id], max = sp?.home?.pop?.[1]; if (!max || sp.kind === "object" || n[id].length >= max || this.r() > 0.2) continue; const a = n[id].find(e => e.age > 60 && e.hunger > 62 && e.mood > 62 && !e.asleep), b = a && n[id].find(o => o !== a && o.age > 60 && o.hunger > 55 && Math.hypot(o.x - a.x, o.y - a.y) < 70); if (!b) continue; const c = this.spawn(sp, (a.x + b.x) / 2, Math.min(a.y, b.y) - 2, 0.6); if (!c) break; c.hue = this.r() < 0.9 ? a.hue : c.hue; a.hunger -= 25; b.hunger -= 25; this.fx("heart", c.x, c.y - 8, 4); this.sound("chime", c.x, c.y); this.log(`${sp.name}家多了一隻小的`); }
    // 移民：低於最少數量，外面會有人搬進來（不滅絕定律）
    if ((this.migrate += 1) % 3 === 0) for (const sp of S) if (sp.home?.dim === this.dim.id && (n[sp.id]?.length ?? 0) < (sp.home.pop?.[0] ?? 1)) { const p = this.settle(sp, true); if (p) { this.spawn(sp, p.x, p.y).age = 60; break; } }
    if (this.migrate % 10 === 0) for (const s of this.cells.spans) for (const [id, k] of s.b.props ?? []) if (this.ents.filter(e => e.prop === s.b.id && e.sp.id === id).length < k && (s.x1 * CELL < this.view.x || s.x0 * CELL > this.view.x + this.view.w)) { this.prop(id, s); break; }
    this.habitat(S, n);
  }
  // 棲地：鏡頭裡的環境符合誰的喜好，誰就會被吸引過來
  look() { // 數一數鏡頭裡有什麼
    const V = this.view, C = this.cells, H = new Uint32Array(256), x0 = Math.max(1, V.x / CELL | 0), x1 = Math.min(C.w - 1, (V.x + V.w) / CELL | 0), y0 = Math.max(1, V.y / CELL | 0), y1 = Math.min(C.h - 1, (V.y + V.h) / CELL | 0);
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * C.w + x0; x < x1; x++, i++) { H[C.m[i]]++; if (C.bg[i] & 128) H[C.bg[i] & 127]++; }
    return { H, here: this.ents.filter(e => e.x > V.x && e.x < V.x + V.w && e.y > V.y && e.y < V.y + V.h) };
  }
  // 某隻的棲地條件：每一條要多少、現在有多少
  needs(sp, { H, here } = this.look()) {
    const d = sp.discover; if (!d) return null; const L = [];
    if (d.dim) L.push({ k: "dim", v: d.dim, have: +(d.dim === this.dim.id), want: 1 }); if (d.time) L.push({ k: "time", v: d.time, have: +(d.time === this.phase), want: 1 });
    for (const [c, n] of Object.entries(d.cells ?? {})) L.push({ k: "cell", v: c, have: H[this.db.matId[c]], want: n });
    for (const s of d.near ?? []) L.push({ k: "near", v: s, have: +here.some(e => matches(s, e.sp, sp)), want: 1 });
    return L;
  }
  habitat(S, n, force) {
    const V = this.view, seen = this.look();
    for (const sp of S) {
      if (!sp.discover || sp.kind === "object" || (n[sp.id]?.length ?? 0) >= (sp.home?.pop?.[1] ?? 3) || seen.here.some(e => e.sp.id === sp.id)) continue;
      if (this.needs(sp, seen).some(q => q.have < q.want)) continue;
      if (!force && this.r() > (this.social ? 0.5 : 0.16)) continue;
      const side = this.r() < 0.5 ? 0.12 : 0.88, p = this.spot(sp, (V.x + V.w * side) / CELL); if (!p) continue;
      const e = this.spawn(sp, p.x, p.y); if (!e) return null; e.age = 60; this.fx("star", e.x, e.y, 6); this.sound("chime", e.x, e.y); this.log(`遠遠聞到熟悉的味道，${sp.name}找過來了`, { focus: e }); return e;
    }
    return null;
  }
  lure() { const n = {}; for (const e of this.ents) (n[e.sp.id] ??= []).push(e); return this.habitat(Object.values(this.db.species), n, true); }
}

// 宇宙：管所有維度、計數器、圖鑑。沒在看的維度會整個暫停。
export class Universe {
  constructor(db, seed = 1) { this.db = db; this.seed = seed; this.worlds = {}; this.waiting = {}; this.counters = {}; this.dex = new Set(); this.rules = new Set(); this.cur = null; }
  enter(id) {
    const d = this.db.dims[id]; if (!d) return null; const W = this.worlds[id] ??= new World(this, d, this.seed); this.cur = W;
    for (const e of this.waiting[id] ?? []) { const p = W.spot(e.sp, (W.view.x + W.view.w * (0.3 + W.r() * 0.4)) / CELL) ?? W.settle(e.sp); if (p) { const n = W.spawn(e.sp, p.x, p.y, e.scale); if (n) Object.assign(n, { hue: e.hue, mood: e.mood, hunger: e.hunger, energy: e.energy, age: e.age, shiny: e.shiny }); } } this.waiting[id] = [];
    return W;
  }
  sendAway(e, from) { const D = Object.values(this.db.dims).filter(d => d.id !== from), to = D[Math.random() * D.length | 0]; (this.waiting[to.id] ??= []).push(e); return to; }
  count(id, v) { this.counters[id] = (this.counters[id] ?? 0) + v; }
  saw(id) { this.dex.add(id); }
  found(key) { if (this.rules.has(key)) return false; this.rules.add(key); return true; }
}
export { applyStatus, Cells };
