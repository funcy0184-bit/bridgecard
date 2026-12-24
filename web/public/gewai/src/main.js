// 進入點：讀資料、開宇宙、處理手指和滑鼠、每一格呼叫世界和畫面。
import { CELL } from "./cells.js";
import { addSpecies, buildDB } from "./db.js";
import { loadRaw } from "./load.js";
import { minimap, Renderer } from "./render.js";
import { migrate } from "./migrate.js";
import { clamp } from "./rng.js";
import { makePlayer } from "./player.js";
import { $, makeUI, store } from "./ui.js";
import { validateSpecies } from "./validate.js";
import { Universe } from "./world.js";
import * as audio from "./audio.js";

$("home").hidden = !location.pathname.startsWith("/gewai"); // 放在自己網站上才有大廳可以回
const fail = t => { $("boott").textContent = t; };

async function boot() {
  const raw = await loadRaw(async p => { const r = await fetch(`./${p}`); if (!r.ok) throw new Error(p); return r.json(); }, (n, t) => { $("bar").value = n / t; }).catch(e => { fail(location.protocol === "file:" ? "直接點開檔案讀不到資料，請在 web 資料夾執行 npm run dev" : `資料讀不到（${e.message}），重新整理試試`); throw e; });
  const db = buildDB(raw); await Promise.race([document.fonts.load('24px GewaiPixel', "格外").catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
  const mine = store.get("custom", {}); if (Object.values(mine).map(migrate).some(Boolean)) store.set("custom", mine);
  for (const s of Object.values(mine)) if (!validateSpecies(s, db, { existing: false }).errors.length) addSpecies(db, s);
  const uni = new Universe(db, 1), R = new Renderer($("view"), db), cam = { x: 0, y: 0, vx: 0, vy: 0 };
  const app = window.__gewai = { db, uni, R, cam, W: null, speed: 1, follow: null, picked: null }; const ui = app.ui = makeUI(app), player = app.player = makePlayer(app), F = () => player.on ? player.fog() : null;

  // ---- 鏡頭 ----
  // R.zoom 是現在的倍率，aim 是想去的倍率；每一格往 aim 靠近，錨點（游標指著的地方）在畫面上不動
  const autoZoom = () => snap(innerWidth < 760 || innerHeight < 480 ? 1.6 : innerWidth > 1900 ? 3 : 2), dots = () => Math.min(3, devicePixelRatio || 1), snap = z => dots() < 1.5 && z < 1.75 ? 1.5 : Math.max(1, Math.round(z * dots())) / dots(), // 每個像素都對齊螢幕的整數倍，邊緣才會乾淨
     calm = matchMedia("(prefers-reduced-motion: reduce)"); let aim = autoZoom(), wish = aim, anchor = null, byHand = false; R.zoom = aim;
  const pad = () => innerWidth < 760 ? 90 : 26, minZoom = () => Math.max(dots() < 1.5 ? 1.5 : 1, Math.min(3, Math.max(innerHeight / ((app.W?.ph ?? 640) + pad()), Math.sqrt(innerWidth * innerHeight / 6.4e5)))), top = () => 6, fair = z => { let q = snap(clamp(z, minZoom(), top())); while (q < minZoom() - 0.001) q += 1 / dots(); return Math.min(q, top()); }; // 縮到剛好看滿整個世界的高度，不露出世界外面
  function fit() { const dpr = Math.min(3, devicePixelRatio || 1); R.resize(innerWidth, innerHeight, dpr); hold(); }
  function hold() { const W = app.W; if (!W) return; const vw = innerWidth / R.zoom, vh = innerHeight / R.zoom; cam.x = clamp(cam.x, 0, Math.max(0, W.pw - vw)); cam.y = vh > W.ph + pad() ? (W.ph - vh) / 2 : clamp(cam.y, 0, W.ph - vh + pad()); }
  const look = (x, y) => { cam.x = x - innerWidth / R.zoom / 2; cam.y = y - innerHeight / R.zoom / 2; cam.vx = cam.vy = 0; hold(); };
  const world = (x, y) => ({ x: cam.x + x / R.zoom, y: cam.y + y / R.zoom });
  addEventListener("resize", () => { const p = world(innerWidth / 2, innerHeight / 2); aim = fair(byHand ? aim : autoZoom()); R.zoom = aim; anchor = null; fit(); look(p.x, p.y); showZoom(); }); // 手機網址列收合也會觸發，自己調過的倍率要留著
  function zoomTo(z, px = innerWidth / 2, py = innerHeight / 2) { const p = world(px, py); wish = clamp(z, minZoom(), top()); aim = fair(z); byHand = true; anchor = { px, py, x: p.x, y: p.y }; cam.vx = cam.vy = 0; if (calm.matches) easeZoom(9); showZoom(); }
  const zoomStep = d => { const g = Math.max(1, Math.round(dots() / 2)) / dots(); zoomTo(aim + d * (dots() < 1.5 ? 1 : g)); };
  const pin = () => { cam.x = anchor.x - anchor.px / R.zoom; cam.y = anchor.y - anchor.py / R.zoom; hold(); };
  function easeZoom(dt) { if (R.zoom === aim) { anchor = null; return; } const k = 1 - Math.exp(-dt * 16); R.zoom *= (aim / R.zoom) ** k; if (Math.abs(R.zoom / aim - 1) < 0.004) R.zoom = aim; fit(); if (anchor && !app.follow) pin(); }
  const stopZoom = () => { aim = R.zoom; anchor = null; showZoom(); };
  function showZoom() { $("znow").textContent = `${+aim.toFixed(aim < 2 ? 2 : 1)}x`; $("zout").disabled = fair(aim - 1 / dots()) >= aim - 0.001; $("zin").disabled = aim >= top() - 0.001; }
  $("zin").addEventListener("click", () => zoomStep(1)); $("zout").addEventListener("click", () => zoomStep(-1)); $("znow").addEventListener("click", () => { zoomTo(autoZoom()); byHand = false; });
  Object.assign(app, { auto: autoZoom, zoomTo, zoomStep, lookAt(x, y, z) { if (z) { aim = R.zoom = fair(z); fit(); showZoom(); } anchor = null; look(x, y); } }); Object.defineProperty(app, "aim", { get: () => aim });

  app.travel = (id, at) => {
    if (!db.dims[id]) return; const W = app.W = uni.enter(id); ui.calmStamps(); app.follow = null; app.pick(null); $("dimname").textContent = W.dim.name; audio.setDim(W.dim); R.ridge = null; R.bubbles = []; R.fxs = [];
    const b = W.cells.spans.find(s => s.b.id === at) ?? W.cells.spans[W.cells.camp ? W.cells.spans.findIndex(s => W.cells.camp.x < s.x1) : 0], cx = (!at && W.cells.camp?.x) || (b.x0 + (b.x1 - b.x0) * 0.5) | 0, p = W.spot({ box: { w: 8, h: 8 }, move: {}, body: {}, kind: "object" }, cx); aim = R.zoom = fair(aim); anchor = null; fit(); showZoom(); W.view.w = innerWidth / R.zoom; W.view.h = innerHeight / R.zoom;
    // 開場站在這個生態系最熱鬧的地方；地面放在畫面偏下
    const live = W.ents.filter(e => W.biomeAt(e.x) === b.b && !e.sp.tags.includes("portal")), score = e => live.filter(o => Math.abs(o.x - e.x) < 220).length + (e.sp.kind === "object" ? 0 : 0.5), star = live.sort((q, r) => score(r) - score(q))[0], sx = !at && W.cells.camp ? cx * CELL : star?.x ?? cx * CELL, g = W.spot({ box: { w: 8, h: 8 }, move: {}, body: {}, kind: "object" }, sx / CELL), up = Math.sign(W.dim.gravity[1]) || 1; look(sx, (g?.y ?? W.ph / 2) - up * innerHeight / R.zoom * (W.dim.id === "buffer" ? 0.26 : 0.2)); mapAt = 0; player.enter(false); if (!player.on || player.S.step === "done") ui.stamp(W.dim.name, W.dim.text); if (ui.page === "law") ui.open("law");
  };
  app.pick = e => { if (e?.sp.boss) return; app.picked = e; if (!e) app.follow = null; ui.card(e); };
  const center = () => world(document.body.classList.contains("open") && innerWidth > 760 ? innerWidth * 0.3 : innerWidth / 2, innerHeight * (document.body.classList.contains("open") && innerWidth <= 760 ? 0.18 : 0.35));
  app.call = id => { if (!db.species[id]) return null; const p = center(), W = app.W, sp = db.species[id], q = W.free(sp, p.x + (Math.random() - 0.5) * 30, p.y), e = W.spawn(sp, q.x, q.y); if (!e) { ui.log("這裡已經熱鬧到站不下啦，先請幾位去別的地方走走吧"); return; } e.age = 60; W.fx("star", e.x, e.y, 6); W.sound("chime", e.x, e.y); W.voice(e); app.pick(e); return e; };
  app.smash = (a, b) => { const c = center(), W = app.W, sa = db.species[a].box, sb = db.species[b].box, p = W.free({ box: { w: 56 + sa.w + sb.w, h: Math.max(sa.h, sb.h) } }, c.x, c.y), A = W.spawn(a, p.x - 24 - sb.w / 4, p.y), B = W.spawn(b, p.x + 24 + sa.w / 4, p.y); if (!A || !B) return ui.log("這裡已經熱鬧到站不下啦，先請幾位去別的地方走走吧"); for (const [e, s] of [[A, 1], [B, -1]]) { e.age = 60; e.vx = s * 130; e.quiet = 0; } A.hunger = B.hunger = 80; setTimeout(() => { if (!A.dead && !B.dead && !A.met.size) { B.x = A.x + (A.w + B.w) / 2 - 2; B.y = A.y; } }, 700); app.pick(A); };
  app.rain = n => { const p = center(), S = Object.values(db.species).filter(s => s.id !== "deadpixel"); for (let i = 0; i < n; i++) { const sp = S[Math.random() * S.length | 0], q = app.W.free(sp, p.x + (Math.random() - 0.5) * 260, p.y - 60 - Math.random() * 60); app.W.spawn(sp, q.x, q.y); } };
  app.clear = () => { const V = app.W.view; for (const e of app.W.ents.slice()) if (e.x > V.x && e.x < V.x + V.w && e.y > V.y && e.y < V.y + V.h) { app.W.fx("pixel", e.x, e.y, 4); app.W.remove(e); } app.pick(null); };
  app.birth = (s, live) => { const old = db.species[s.id], n = addSpecies(db, structuredClone(s)); n.rev = (old?.rev ?? 0) + 1; for (const W of Object.values(uni.worlds)) for (const e of W.ents) if (e.sp.id === s.id) { e.sp = n; e.setScale(e.scale); e.act = null; } if (live) { ui.sp = s.id; ui.tray(); ui.stamp(`${s.name}誕生`, "從格子外面掉進來了"); } return n; };

  // ---- 手指與滑鼠 ----
  const V = $("view"), P = new Map(); let act = null, pinch = null;
  const hit = p => { let best = null, bd = 1e9; const pad = matchMedia("(pointer: coarse)").matches ? 9 : 4; for (const e of app.W.ents) if (Math.abs(p.x - e.x) < e.w / 2 + pad && Math.abs(p.y - e.y) < e.h / 2 + pad) { if (e.sp.keeper || e.cap || (F() && !F().at(e.x, e.y))) continue; const d = Math.hypot(p.x - e.x, p.y - e.y) + (e.sp.kind === "object" ? 5 : e.sp.boss ? 80 : 0); if (d < bd) { bd = d; best = e; } } return best; };
  app.hover = () => app.mouse && !act && ui.tool === "hand" ? hit(app.mouse) : null;
  const grab = (e, p) => { act.e = e; e.held = true; act.dx = e.x - p.x; act.dy = e.y - p.y; e.pull = { x: e.x, y: e.y }; if (e.asleep) e.asleep = false; V.classList.add("hold"); };
  V.addEventListener("pointerdown", ev => {
    audio.start(); ui.closeDims(); V.setPointerCapture(ev.pointerId); P.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); const p = world(ev.clientX, ev.clientY), W = app.W; W.cursor = p;
    if (P.size === 2) { drop(); const [a, b] = [...P.values()], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, w = world(x, y); pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z: R.zoom, x: w.x, y: w.y }; app.follow = null; act = null; return; }
    act = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: performance.now(), moved: false, cx: cam.x, cy: cam.y, lx: ev.clientX, ly: ev.clientY, lt: ev.timeStamp };
    if (ui.tool === "hand" && ev.button !== 1) { const e = hit(p) ?? pluck(p); if (player.on && e?.boss) { act.aim = e; act.pan = true; player.catch.hold(e); } else if (player.on && player.catch.wild(e)) { act.aim = e; act.dog = e; player.catch.hold(e); } else if (e) grab(e, p); else act.pan = true; }
    else if (ui.tool === "hand" || ev.button === 1) act.pan = true;
    else if (ui.tool === "put") act.put = true;
    else { const e = ui.tool === "erase" && hit(p); if (e) { W.fx("pixel", e.x, e.y, 10); W.sound("pop", e.x, e.y); W.remove(e); if (app.picked === e) app.pick(null); act = null; } else act.brush = true; }
  });
  // 玩家模式：樹上的果子可以直接摘
  function pluck(p) { const W = app.W; if (!player.on || F() && !F().at(p.x, p.y)) return null; const id = db.matId, cx = p.x / CELL | 0, cy = p.y / CELL | 0; for (let r = 0; r <= 2; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (W.cells.get(cx + i, cy + j) === id.berry) { if (W.countOf("fruit") >= 12) return null; const e = W.spawn("fruit", p.x, p.y); if (!e) return null; W.cells.set(cx + i, cy + j, id.leaf); W.sound("pop", p.x, p.y); return e; } return null; }
  function drop() { player.catch.drop(); if (act?.e) { act.e.held = false; act.e.pull = null; act.e.next = 0; } V.classList.remove("hold"); }
  V.addEventListener("pointermove", ev => {
    const p = world(ev.clientX, ev.clientY); if (app.W) app.W.cursor = p; app.mouse = ev.pointerType === "mouse" ? p : null; if (P.has(ev.pointerId)) P.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && P.size === 2) { const [a, b] = [...P.values()]; aim = R.zoom = fair(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); byHand = true; fit(); anchor = { px: (a.x + b.x) / 2, py: (a.y + b.y) / 2, x: pinch.x, y: pinch.y }; pin(); anchor = null; showZoom(); return; }
    if (!act || ev.pointerId !== act.id) return; const mx = ev.clientX - act.x, my = ev.clientY - act.y; if (Math.hypot(mx, my) > (act.aim ? 12 : 6)) act.moved = true; if (act.aim && act.moved) { player.catch.drop(); if (act.dog && !act.dog.dead && !act.dog.cap) grab(act.dog, p); act.aim = act.dog = null; }
    if (act.pan && act.moved) { if (aim !== R.zoom) { stopZoom(); act.x = ev.clientX; act.y = ev.clientY; act.cx = cam.x; act.cy = cam.y; return; } app.follow = null; cam.x = act.cx - mx / R.zoom; cam.y = act.cy - my / R.zoom; const dt = Math.max(8, ev.timeStamp - act.lt) / 1000; cam.vx = -(ev.clientX - act.lx) / R.zoom / dt; cam.vy = -(ev.clientY - act.ly) / R.zoom / dt; act.lx = ev.clientX; act.ly = ev.clientY; act.lt = ev.timeStamp; hold(); }
    if (act.e && act.moved) { act.e.pull = { x: p.x + act.dx * 0.4, y: p.y + act.dy * 0.4 }; if (!act.said) { act.said = true; act.e.sayT = 0; app.W.say(act.e, act.e.sp.lines.grab); } }
  });
  const end = ev => {
    P.delete(ev.pointerId); if (ev.pointerType !== "mouse" && app.W) queueMicrotask(() => { if (!P.size && app.W) app.W.cursor = null; }); // 手指離開就沒有在看了
    if (P.size < 2) pinch = null; if (!act || ev.pointerId !== act.id) return; const a = act, W = app.W, p = world(ev.clientX, ev.clientY); if (a.aim && !a.moved && ev.type !== "pointercancel") { act = null; player.catch.fling(a.aim); return; } drop(); act = null; if (ev.type === "pointercancel") return;
    if (a.e) { const e = a.e; if (!a.moved) { if (e.sp.id === "fruit") return; if (e.sp.tags.includes("portal")) { if (player.on && player.S.step !== "done") { ui.log("另一邊有風吹過來，等準備好再去吧"); return; } const open = Object.keys(db.dims).filter(k => k !== W.dim.id && (!player.on || player.S.dims.includes(k))), fresh = open.filter(k => !uni.worlds[k]), D = fresh.length ? fresh : open; if (!D.length) { ui.log("另一邊只有雜訊。先讓這個世界的大傢伙安靜下來，路才會通"); W.sound("glitch", e.x, e.y, 0.5); return; } W.sound("whoosh", e.x, e.y); flushEvents(); app.travel(D[Math.random() * D.length | 0]); return; } W.pet(e); app.pick(e); } else { const v = Math.hypot(e.vx, e.vy); if (v > 640) { e.vx *= 640 / v; e.vy *= 640 / v; } if (v > 200) W.sound("whoosh", e.x, e.y, 0.5); W.emit({ type: "thrown", e, v }); } return; }
    if (a.put) { const q = W.free(db.species[ui.sp], p.x, p.y), e = W.spawn(ui.sp, q.x, q.y); if (!e) ui.log("這裡已經熱鬧到站不下啦，先請幾位去別的地方走走吧"); else { e.age = 60; W.fx("star", p.x, p.y, 4); W.voice(e); if (db.species[ui.sp].kind !== "object") W.say(e, e.sp.lines.happy, 0.5); } return; }
    if (a.pan && !a.moved) { cam.vx = cam.vy = 0; const s = player.on && player.ship(); if (s && Math.abs(p.x - s.x) < s.w && Math.abs(p.y - s.y) < s.h / 2 + 8) { player.shipCard(); return; } app.pick(null); } else if (a.pan && ev.timeStamp - a.lt > 70) cam.vx = cam.vy = 0;
  };
  V.addEventListener("pointerup", end); V.addEventListener("pointercancel", end); V.addEventListener("pointerleave", () => { app.mouse = null; if (!act && app.W) app.W.cursor = null; });
  // 滾輪＝縮放，指著哪裡就以哪裡為中心。觸控板左右滑、Shift＋滾輪＝左右移動
  V.addEventListener("wheel", ev => {
    ev.preventDefault(); const u = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1, dx = (ev.shiftKey ? ev.deltaX || ev.deltaY : ev.deltaX) * u, dy = ev.shiftKey ? 0 : ev.deltaY * u;
    if (Math.abs(dx) > Math.abs(dy)) { app.follow = null; stopZoom(); cam.x += dx / R.zoom; hold(); return; }
    // 滾一格一定要有反應，就算離下一級還差一點
    if (Math.abs(dy) >= 60) { const g = -Math.sign(dy), z = (Math.abs(wish - aim) > 0.6 ? aim : wish) * Math.exp(-clamp(dy, -240, 240) * 0.0018); zoomTo(fair(z) === aim ? aim + g / Math.max(1, dots() / 2) * (aim + g < 2 && dots() < 1.5 ? 0.5 : 1) : z, ev.clientX, ev.clientY); }
    else if (dy) zoomTo((Math.abs(wish - aim) > 0.6 ? aim : wish) * Math.exp(-clamp(dy, -240, 240) * (ev.ctrlKey && Math.abs(dy) < 40 ? 0.01 : 0.0018)), ev.clientX, ev.clientY);
  }, { passive: false });
  V.addEventListener("mousedown", ev => { if (ev.button === 1) ev.preventDefault(); }); // 中鍵拖曳是移動，不要跳出瀏覽器的自動捲動
  const keys = new Set(), typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener("keydown", ev => { if (typing(ev) || ev.ctrlKey || ev.metaKey || ev.altKey) return; const k = ev.key.toLowerCase(); if (/^arrow/.test(k)) ev.preventDefault(); keys.add(k); if ("1234".includes(k)) ui.setTool(["hand", "paint", "put", "erase"][k - 1]); else if (k === " " && ev.target.tagName !== "BUTTON") { ev.preventDefault(); setSpeed(app.speed ? 0 : 1); } else if (k === "=" || k === "+") zoomStep(1); else if (k === "-") zoomStep(-1); else if (k === "escape") { ui.open(null); app.pick(null); ui.closeDims(); } });
  addEventListener("keyup", ev => keys.delete(ev.key.toLowerCase())); addEventListener("blur", () => { keys.clear(); drop(); act = null; P.clear(); });
  const M = $("mapbar"), jump = ev => { const r = $("map").getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width * app.W.pw, y = clamp((ev.clientY - r.top) / r.height, 0, 1) * app.W.ph; if (F() && !F().at(x, y)) { if (ev.type === "pointerdown") ui.log("那裡還在霧裡，帶著夥伴走過去看看"); return; } app.follow = null; stopZoom(); look(x, y); }; M.addEventListener("pointerdown", ev => { M.setPointerCapture(ev.pointerId); jump(ev); }); M.addEventListener("pointermove", ev => { if (ev.buttons) jump(ev); });
  const setSpeed = app.setSpeed = v => { app.speed = v; for (const b of $("speed").children) b.setAttribute("aria-pressed", +b.dataset.v === v); }; for (const b of $("speed").children) b.addEventListener("click", () => setSpeed(+b.dataset.v));
  const setMute = m => { audio.start(); audio.mute(m); store.set("mute", m); $("mute").setAttribute("aria-pressed", !m); }; $("mute").addEventListener("click", () => setMute($("mute").getAttribute("aria-pressed") === "true")); $("mute").setAttribute("aria-pressed", !store.get("mute", false)); audio.mute(store.get("mute", false));

  // ---- 事件：世界說發生了什麼，這裡決定怎麼呈現 ----
  function flushEvents() {
    const W = app.W, vw = R.vw, near = (x, y) => { const d = Math.max(Math.abs(x - cam.x - vw / 2) / vw, Math.abs(y - cam.y - R.vh / 2) / R.vh); return player.fogged(x, y) ? 0 : clamp(1.5 - d * 1.9, 0, 1); }, pan = x => (x - cam.x - vw / 2) / vw * 1.4;
    for (const v of W.events) player.event(v);
    for (const v of W.events) switch (v.type) {
      case "fx": if (near(v.x, v.y)) R.fx(v.id, v.x, v.y, v.n); break; case "cell": if (near(v.x, v.y)) R.cell(v.m, v.x, v.y, v.n); break;
      case "sound": audio.play(v.id, near(v.x, v.y) * v.vol, pan(v.x)); break; case "voice": audio.voice(v.e.sp, near(v.e.x, v.e.y) * 0.8, pan(v.e.x), v.step, 2 - Math.min(1.3, v.e.scale)); break;
      case "glad": v.e.gladT = R.t + 1.4; break; case "say": if (near(v.e.x, v.e.y) > 0.4) R.say(v.e, v.text); break; case "log": if (!(player.on && v.warp)) ui.log(v.text); break;
      case "meet": if (near(v.a.x, v.a.y) > 0.3 && !player.fights.on) { if (v.first && v.layer === "pair" && (!player.on || player.S.step === "done")) ui.stamp(v.name, `${v.text}　${ui.foundCount()}/${ui.total}`); else ui.log(`${v.a.sp.name} × ${v.b.sp.name}：${v.name}`, v.first && v.layer !== "diet", player.on && !v.first); } break;
    } W.events.length = 0;
  }
  // ---- 每一格 ----
  const colors = Uint32Array.from(db.mats, m => { const c = parseInt(m.colors[0].slice(1), 16); return (0xff000000 | (c & 255) << 16 | c & 0xff00 | c >> 16) >>> 0; }); let last = performance.now(), acc = 0, mapAt = 0, slow = 0;
  function tick(now) {
    requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (document.hidden) return; const W = app.W;
    const kx = (keys.has("arrowright") || keys.has("d")) - (keys.has("arrowleft") || keys.has("a")), ky = (keys.has("arrowdown") || keys.has("s")) - (keys.has("arrowup") || keys.has("w")); if (kx || ky) { app.follow = null; if (aim !== R.zoom) stopZoom(); cam.x += kx * 1260 / R.zoom * dt; cam.y += ky * 960 / R.zoom * dt; hold(); }
    easeZoom(dt);
    if (!act?.pan && (cam.vx || cam.vy)) { cam.x += cam.vx * dt; cam.y += cam.vy * dt; cam.vx *= Math.exp(-dt * 5); cam.vy *= Math.exp(-dt * 5); if (Math.abs(cam.vx) + Math.abs(cam.vy) < 4) cam.vx = cam.vy = 0; hold(); }
    if (app.follow && !app.follow.dead) { const f = app.follow, k = 1 - Math.exp(-dt * 4); cam.x += (f.x - innerWidth / R.zoom / 2 - cam.x) * k; cam.y += (f.y - innerHeight / R.zoom / 2 - cam.y) * k; hold(); }
    if (act?.brush && W.cursor && !player.fogged(W.cursor.x, W.cursor.y)) { const x = W.cursor.x / CELL | 0, y = W.cursor.y / CELL | 0, r = ui.size, m = ui.tool === "erase" ? 0 : db.matId[ui.mat], loose = m && db.M.state[m] !== 1; const pr = act.last ?? { x, y }, n = Math.max(1, Math.ceil(Math.hypot(x - pr.x, y - pr.y) / Math.max(1, r))); for (let q = 1; q <= n; q++) { const px = Math.round(pr.x + (x - pr.x) * q / n), py = Math.round(pr.y + (y - pr.y) * q / n); if (loose) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (i * i + j * j <= r * r + 1 && Math.random() < 0.35 && W.cells.get(px + i, py + j) === 0) W.cells.set(px + i, py + j, m); } else W.cells.dig2(px, py, r, m); } act.last = { x, y }; }
    // 世界用固定步長跑；電腦太慢就少跑幾步，不要越積越多
    acc += dt * app.speed; let n = 0; const t0 = performance.now(); while (acc >= 1 / 60 && n < 12) { W.step(1 / 60); acc -= 1 / 60; n++; if (performance.now() - t0 > 24) { acc = 0; break; } }
    flushEvents(); player.tick(dt * Math.min(1, app.speed)); if (app.W !== W) return;
    const m = app.mouse; R.frame(W, cam, dt, { picked: app.picked, fog: F(), hint: player.on ? player.hint : null, brush: m && (ui.tool === "paint" || ui.tool === "erase") ? { ...m, r: ui.size } : null, ghost: m && ui.tool === "put" ? { ...m, sp: db.species[ui.sp] } : null });
    if ((slow += dt) > 0.25) { slow = 0; if (app.picked) { if (app.picked.dead) app.pick(null); else ui.card(app.picked); } const mx = cam.x + R.vw / 2, b = W.zoneAt(mx, cam.y + R.vh / 2), up = !W.dim.layers || (cam.y + R.vh / 2) / CELL < W.cells.surf[clamp(mx / CELL | 0, 0, W.cells.w - 1)] + 60, cyc = W.dim.night === "cycle"; let wet = 0; for (let i = 0; i < 30; i++) if (W.cells.get((cam.x + Math.random() * R.vw) / CELL | 0, (cam.y + Math.random() * R.vh) / CELL | 0) === db.matId.water) wet++; audio.ambient({ wind: up && W.dim.id !== "buffer" ? 1 : 0.15, rain: up && cyc && W.sky === "rain" ? 1 : 0, water: Math.min(1, wet / 12), bugs: up && W.phase === "night" && W.sky !== "rain" ? 1 : 0, fire: W.ents.some(e => e.sp.id === "campfire" && Math.abs(e.x - mx) < R.vw / 2 && Math.abs(e.y - cam.y - R.vh / 2) < R.vh / 2) ? 1 : 0 }); if ($("biome").textContent !== b.name) $("biome").textContent = b.name; audio.tick(W.dark); }
    if ((mapAt -= dt) <= 0) { mapAt = 3; minimap(W, $("map"), colors, F()); M.style.backgroundColor = W.dim.sky[W.dark > 0.4 ? "night" : W.phase === "dusk" ? "dusk" : "day"][0]; } const L = $("lens"), r = $("map"), kw = r.clientWidth / W.pw, kh = r.clientHeight / W.ph; L.style.cssText = `left:${Math.max(0, cam.x * kw)}px;top:${Math.max(0, cam.y * kh)}px;width:${innerWidth / R.zoom * kw}px;height:${Math.min(r.clientHeight, innerHeight / R.zoom * kh)}px`;
  }
  fit(); ui.setMode(player.S.mode); ui.setMats(player.on ? player.S.mats : null); const hash = location.hash.slice(1); app.travel(!player.on && db.dims[hash] ? hash : "ingrid"); player.enter(true); $("boot").classList.add("done"); setTimeout(() => $("boot").remove(), 400); requestAnimationFrame(tick);
  cheatDoors(app);
}

// ---- 製作人修改器的三個入口：網址 ?cheat=1（或 ?dev=1）、F9 或 Ctrl+Shift+G、連點招牌 5 下。沒開就完全不下載 ----
function cheatDoors(app) {
  let load = null; const ask = new URLSearchParams(location.search), toggle = show => (load ??= import("./cheat.js").then(m => m.mount(app))).then(c => { app.cheat = c; c.open(show ?? !c.shown); return c; }).catch(() => { load = null; app.ui.log("修改器載入失敗，重新整理試試"); });
  addEventListener("keydown", ev => { if (ev.key === "F9" || (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "g")) { ev.preventDefault(); toggle(); } });
  let taps = []; document.querySelector("h1").addEventListener("click", ev => { taps = [...taps.filter(t => ev.timeStamp - t < 2000), ev.timeStamp]; if (taps.length >= 5) { taps = []; toggle(true).then(() => app.ui.log("已開啟製作人修改器")); } });
  if (ask.get("cheat") === "1" || ask.get("dev") === "1") toggle(true);
}
// 主要的遊戲是守營地（camp.js）。以前的自由沙盒留在 ?free=1，修改器和 #維度 的網址也走沙盒
if (/[?&](free|cheat|dev)=1/.test(location.search) || location.hash.length > 1) boot(); else import("./camp.js").then(m => m.boot());
