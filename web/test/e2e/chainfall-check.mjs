// 《CHAINFALL》基本操作檢查：用真的滑鼠、鍵盤、多指觸控事件把核心動作走一遍。
// 用法：node test/e2e/chainfall-check.mjs [網址，預設自己開一個靜態伺服器] [截圖資料夾]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../public/", import.meta.url)), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let base = process.argv[2], srv; const shots = process.argv[3];
if (!base) {
  srv = createServer(async (q, r) => { let f = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (f.endsWith("/")) f += "index.html"; try { const b = await readFile(join(root, f)); r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${srv.address().port}`;
}
let bad = 0; const ok = (v, n) => { console.log(`${v ? "✓" : "✗"} ${n}`); if (!v) bad++; };
const b = await chromium.launch(), url = base.replace(/\/$/, "") + "/chainfall/";
const open = async opt => { const c = await b.newContext(opt), p = await c.newPage(), err = []; p.on("pageerror", e => err.push(e.message)); p.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text())) err.push(m.text()); }); await p.goto(url); await p.waitForFunction(() => window.__chainfall);
  await S(p, () => { window.off = 0; const { G } = __chainfall, r = G.render, f = r.frame; r.frame = function (dt) { const c = G.cam, x = (G.player.x - c.x - (c.ox || 0)) * c.z / c.vw, y = (G.player.y - c.y - (c.oy || 0)) * c.z / c.vh; if (!(Math.abs(x) < .47 && Math.abs(y) < .47)) off++; return f.call(this, dt); }; }); return { c, p, err }; };
const until = (p, f, arg, t = 6000) => p.waitForFunction(f, arg, { timeout: t }).then(() => true, () => false);
const S = (p, f, a) => p.evaluate(f, a);
// 把場面擺成固定樣子：玩家在空地，右邊站一個敵人
const stage = (p, x = 1240, ex = 1420) => S(p, ([x, ex]) => { const { G, T } = __chainfall; T.ai = false; T.refill = false; T.armedEnemy = 0; G.combo.reset(); G.chain.drop(); G.chain.reset(); for (const q of G.destr.props) if (q.gear && q.body) q.body.setTransform({ x: 3600, y: 1100 }, 0); for (const e of G.enemies.list) e.remove(); G.enemies.list = []; G.player.body.setTransform({ x, y: 1150 }, 0); G.player.body.setLinearVelocity({ x: 0, y: 0 }); G.player.pushX = 0; G.cam.x = x; G.cam.y = 1090; window.E = G.enemies.spawn(ex, 1150); }, [x, ex]);
const at2 = p => S(p, () => { const { G } = __chainfall, r = G.render, c = G.cam; return [((G.player.x - c.x) * c.z / c.vw + .5) * r.sw, ((G.player.y - c.y) * c.z / c.vh + .5) * r.sh]; });
const at = p => S(p, () => { const { G } = __chainfall, r = G.render, c = G.cam, f = (x, y) => [((x - c.x) * c.z / c.vw + .5) * r.sw, ((y - c.y) * c.z / c.vh + .5) * r.sh]; return { e: f(E.x, E.y), p: f(G.player.x, G.player.y) }; });

async function desktop() {
  const { c, p, err } = await open({ viewport: { width: 1280, height: 720 } });
  ok(await until(p, () => __chainfall.G.player.ground && __chainfall.G.enemies.list.length >= 10), "電腦：進去就能玩，玩家站穩、至少 10 個敵人");
  await stage(p); await p.waitForTimeout(700);
  const x0 = await S(p, () => __chainfall.G.player.x); await p.keyboard.down("KeyD"); ok(await until(p, x => __chainfall.G.player.x > x + 40, x0), "D 往右走"); await p.keyboard.up("KeyD");
  await p.keyboard.down("Space"); ok(await until(p, () => __chainfall.G.player.y < 1120), "空白鍵跳"); await p.keyboard.up("Space"); await until(p, () => __chainfall.G.player.ground);
  await p.keyboard.press("ShiftLeft"); ok(await until(p, () => __chainfall.G.player.dashCd > 0), "Shift 衝刺");
  await stage(p); await p.waitForTimeout(900); let a = await at(p);
  await p.mouse.move(...a.e); await p.waitForTimeout(120); await p.mouse.down({ button: "right" });
  ok(await until(p, () => __chainfall.G.chain.held && E.state === "grab"), "右鍵按住：勾到人並持續拘束");
  await S(p, () => { window.top_ = 0; setInterval(() => { top_ = Math.max(top_, __chainfall.G.chain.speed); }, 10); });
  a = await at(p); for (const [dx, dy] of [[0, -240], [-240, -20], [-250, 40], [0, -240], [240, -10], [250, 50]]) { await p.mouse.move(a.p[0] + dx, a.p[1] + dy, { steps: 3 }); await p.waitForTimeout(170); }
  if (shots) await p.screenshot({ path: join(shots, "chainfall-swing.png") });
  const sw = await S(p, () => ({ v: top_ | 0, held: __chainfall.G.chain.held, hp: E.hp, max: E.max })); ok(sw.v > 1200, `左右甩：最高甩速 ${sw.v}`); ok(sw.held, "砸到地板和牆也沒有脫鉤"); ok(sw.hp < sw.max, "重摔有傷害");
  await p.mouse.move(a.p[0], a.p[1] - 220, { steps: 2 }); await p.mouse.move(a.p[0] + 260, a.p[1] - 60, { steps: 2 }); await p.mouse.up({ button: "right" });
  ok(await until(p, () => !__chainfall.G.chain.held && E.state !== "grab"), "放開右鍵：人飛出去、鎖鏈收回");
  // 只有鎖鏈：空手鞭擊、按住自動接完一套、拘束中過肩摔
  await stage(p, 1240, 1400); await p.waitForTimeout(800); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); ok(await until(p, () => E.hp < E.max && !E.rag), "左鍵點一下：鞭擊打中，只踉蹌不亂彈");
  await stage(p, 1240, 1400); await p.waitForTimeout(500); a = await at(p); await p.mouse.move(...a.e); await S(p, () => { window.seq = []; const C = __chainfall.G.combo, f = C.start; C.start = function () { f.call(this); seq.push(this.mv.n); }; }); await p.mouse.down(); ok(await until(p, () => seq.slice(0, 3).join() === "左抽,反抽,掃圈"), "左鍵按住：自動接完整套鞭擊"); await p.mouse.up();
  await stage(p); await p.waitForTimeout(700); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down({ button: "right" }); await until(p, () => __chainfall.G.chain.held); const side = await S(p, () => Math.sign(E.x - __chainfall.G.player.x)); await p.mouse.down({ button: "left" }); await p.waitForTimeout(50); await p.mouse.up({ button: "left" }); ok(await until(p, s => Math.sign(E.x - __chainfall.G.player.x) === -s && E.hp < E.max - 30 && __chainfall.G.chain.held, side), "右鍵拘束時按左鍵：過肩摔到另一邊，沒有脫鉤"); await p.mouse.up({ button: "right" });
  // 掛武器：按數字鍵叫出來、勾住、轉圈、不脫鉤
  // 中間那段地板會被巨錘砸穿（正常效果），所以站在實心地面測
  for (const [key, type] of [["Digit1", "hammer"], ["Digit2", "axe"], ["Digit3", "shield"]]) {
    await stage(p, 1180, 1500); await S(p, () => { __chainfall.G.game.rebuild(); E.remove(); __chainfall.G.enemies.list = []; for (const q of __chainfall.G.destr.props) if (q.gear) q.body.setTransform({ x: 3600, y: 1100 }, 0); }); await p.waitForTimeout(500); await p.keyboard.press(key); await p.waitForTimeout(700);
    const g = await S(p, t => { const { G } = __chainfall, q = G.destr.props.filter(o => o.type === t).pop(), r = G.render, c = G.cam; window.Q_ = q; const f = (x, y) => [((x - c.x) * c.z / c.vw + .5) * r.sw, ((y - c.y) * c.z / c.vh + .5) * r.sh]; return { q: f(q.x, q.y), p: f(G.player.x, G.player.y) }; }, type);
    await p.mouse.move(...g.q); await p.waitForTimeout(80); await p.mouse.down({ button: "right" }); const got = await until(p, () => __chainfall.G.chain.held && __chainfall.G.chain.tgt === Q_); let top = 0; for (let i = 0; i < 16; i++) { const a = i * .75; await p.mouse.move(g.p[0] + Math.cos(a) * 230, g.p[1] + Math.sin(a) * 230); await p.waitForTimeout(55); top = Math.max(top, await S(p, () => __chainfall.G.chain.speed)); }
    ok(got && top > 900 && await S(p, () => __chainfall.G.chain.held && __chainfall.G.chain.att.type === "Weapon"), `掛 ${type}：勾得到、轉得動（${top | 0}）、不脫鉤`); if (shots && type === "axe") await p.screenshot({ path: join(shots, "chainfall-axe.png") }); await p.mouse.up({ button: "right" }); await p.waitForTimeout(250);
    ok(await S(p, () => __chainfall.G.chain.armed && __chainfall.G.chain.tgt === Q_), `${type}：放開右鍵還掛在鏈子上`);
    await S(p, () => { const { G } = __chainfall; Q_.dur = Q_.max; seq.length = 0; for (const e of G.enemies.list) e.remove(); G.enemies.list = []; const x = G.player.x; window.L_ = [130, 180, 230].map(d => G.enemies.spawn(x + d, G.player.y)); G.input.mouse.x = 0; }); const pp = await at2(p); await p.mouse.move(pp[0] + 220, pp[1]); await p.mouse.down();
    const want = await S(p, async t => (await import("./src/moves.js")).MOVES[t].list.map(m => m.n), type); ok(await until(p, w => seq.slice(0, w.length).join() === w.join(), want), `${type}：連招 ${want.join("→")}`); await p.mouse.up(); await p.waitForTimeout(300);
    ok(await S(p, () => Q_.dur < Q_.max && L_.some(e => e.hp < e.max || e.gone)), `${type}：打中人會扣耐久`);
    if (type === "hammer") { await until(p, () => !__chainfall.G.combo.mv); await S(p, () => { const { G, T } = __chainfall; T.gearField = 0; Q_.dur = 1; G.arms.wear(Q_, 1); for (const e of G.enemies.list) e.remove(); G.enemies.list = [G.enemies.spawn(G.player.x + 330, G.player.y)].slice(0, 1); window.E = G.enemies.list[0]; }); await p.waitForTimeout(500); ok(/裂開/.test(await p.locator("#wn").innerText()), "耐久歸零：HUD 提示裂開"); if (shots) await p.screenshot({ path: join(shots, "chainfall-broken.png") }); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down(); await p.waitForTimeout(50); await p.mouse.up(); ok(await until(p, () => Q_.dead && !__chainfall.G.chain.armed && E.hp < E.max), "最後一擊：丟出去爆掉並傷到人"); await S(p, () => { __chainfall.T.gearField = 3; }); ok(await until(p, () => __chainfall.G.destr.props.filter(q => q.gear && !q.dead && !q.broken).length >= 3, null, 12000), "場上自動補到 3 把武器"); }
    await S(p, () => { const { G } = __chainfall; G.combo.cancel(); G.chain.drop(); });
  }
  // 繳械，再點一下丟出去
  await stage(p, 1240, 1420); await S(p, () => { E.gear = "shield"; }); await p.waitForTimeout(600); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down({ button: "right" }); ok(await until(p, () => __chainfall.G.chain.armed && __chainfall.G.chain.tgt.type === "shield" && !E.gear), "勾帶武器的敵人：先把武器搶過來"); await p.waitForTimeout(260); await p.mouse.up({ button: "right" }); await p.waitForTimeout(200); await p.mouse.down({ button: "right" }); await p.waitForTimeout(40); await p.mouse.up({ button: "right" }); ok(await until(p, () => !__chainfall.G.chain.armed), "點一下右鍵：把武器丟出去");
  // 拿著武器也能勾上面的建築擺盪：指著大樓的牆面就好，路上有敵人也不會勾錯
  await stage(p, 1060, 900); await S(p, () => { const { G } = __chainfall; G.game.rebuild(); window.Q_ = G.arms.drop("axe", G.player.x + 120, 1120); }); await p.waitForTimeout(700);
  const scr = (x, y) => S(p, ([x, y]) => { const { G } = __chainfall, r = G.render, c = G.cam; return [((x - c.x) * c.z / c.vw + .5) * r.sw, ((y - c.y) * c.z / c.vh + .5) * r.sh]; }, [x, y]);
  await p.mouse.move(...await scr(...await S(p, () => [Q_.x, Q_.y]))); await p.waitForTimeout(80); await p.mouse.down({ button: "right" }); await until(p, () => __chainfall.G.chain.armed); await p.mouse.up({ button: "right" }); await p.waitForTimeout(500);
  await p.mouse.move(...await scr(820, 900)); ok(await until(p, () => __chainfall.G.chain.hint?.anchor), "準星：指著大樓就標出會勾到的位置"); if (shots) await p.screenshot({ path: join(shots, "chainfall-hint.png") });
  await p.mouse.down({ button: "right" }); ok(await until(p, () => __chainfall.G.chain.state === "grapple" && __chainfall.G.chain.bag?.o === Q_), "拿著武器：勾得到上面的建築"); const y1 = await S(p, () => __chainfall.G.player.y); ok(await until(p, y => __chainfall.G.player.y < y - 60, y1), "人被拉上去"); await p.waitForTimeout(350); await p.mouse.up({ button: "right" }); ok(await until(p, () => __chainfall.G.chain.armed && __chainfall.G.chain.tgt === Q_), "放手後武器自動回到手上");
  // 放手後的衝勁不會在空中被煞掉
  const keep = await S(p, () => new Promise(done => { const { G } = __chainfall, P = G.player; G.chain.drop(); P.body.setTransform({ x: 2300, y: 500 }, 0); P.body.setLinearVelocity({ x: 800, y: -200 }); P.vx = 800; P.vy = -200; P.fling = true; P.ground = false; const t = G.time; const f = () => G.time - t > .3 ? done(Math.round(P.body.getLinearVelocity().x)) : requestAnimationFrame(f); f(); })); ok(keep > 700, `盪出去不按鍵，0.3 秒後還有 ${keep}（原本 800，V0.3 只剩 122）`);
  // 敵人像沙包：摔到地上不會再彈起來
  await stage(p, 1240, 1900); await p.waitForTimeout(300); const bounce = await S(p, () => new Promise(done => { E.launch(900, 1500, "throw", true); let hit = false, top = 0, t0 = performance.now(); const f = () => { const h = 1200 - E.y; if (h < 34) hit = true; if (hit && E.rag) top = Math.max(top, h); performance.now() - t0 < 2500 ? requestAnimationFrame(f) : done(hit ? Math.round(top) : 999); }; f(); })); ok(bounce < 45, `摔到空地後最多離地 ${bounce}px（V0.2 平均 59px，999＝沒落地）`);
  // 丟進人群：畫面不能長時間停住，鏡頭也不能大跳
  await stage(p, 1150, 1260); await S(p, () => { for (const x of [1500, 1560, 1620, 1690, 1760]) __chainfall.G.enemies.spawn(x, 1150); }); await p.waitForTimeout(700); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down({ button: "right" }); await until(p, () => __chainfall.G.chain.held); await p.mouse.move(a.p[0] - 200, a.p[1] - 60, { steps: 2 }); await p.waitForTimeout(300); await p.mouse.move(a.p[0] + 240, a.p[1] - 20, { steps: 2 }); await p.waitForTimeout(110);
  const calmFx = await S(p, () => new Promise(done => { const { G } = __chainfall, fb = G.fb; let amp = 0; const t0 = performance.now(), s0 = fb.spent || 0; G.chain.release(); const f = () => { const t = performance.now(); amp = Math.max(amp, Math.hypot(fb.ox, fb.oy)); t - t0 < 1200 ? requestAnimationFrame(f) : done({ pct: Math.round((fb.spent - s0) * 1e5 / (t - t0)), amp: +amp.toFixed(1) }); }; requestAnimationFrame(f); })); await p.mouse.up({ button: "right" });
  ok(calmFx.pct <= 12 && calmFx.amp <= 8, `丟進人群：停頓占 ${calmFx.pct}%、震幅最大 ${calmFx.amp}px`);
  await S(p, () => { __chainfall.T.fbStop = __chainfall.T.fbShake = false; __chainfall.G.fb.reset(); __chainfall.G.fb.hit("blast", 0, 0, 1, 0, 1); }); await p.waitForTimeout(40); ok(await S(p, () => __chainfall.G.fb.left <= 0 && __chainfall.G.fb.ox === 0), "震動和頓幀可以完全關掉"); await S(p, () => { __chainfall.T.fbStop = __chainfall.T.fbShake = true; });
  // 樓：同一層打斷兩根柱子，整棟要自己垮下來
  await stage(p, 1120, 1300); const n = await S(p, () => { const { G } = __chainfall; G.game.rebuild(); const s = G.destr.storeys[0], n = G.destr.pieces.length; G.destr.damage(s.pillars[3], 999, 900, 1130, -400, 0); return n; }); await p.waitForTimeout(400);
  ok(await S(p, () => !__chainfall.G.destr.storeys[0].falling), "斷一根柱子：樓還撐著"); await S(p, () => { const s = __chainfall.G.destr.storeys[0]; __chainfall.G.destr.damage(s.pillars[2], 999, 740, 1130, -400, 0); });
  if (shots) { await p.waitForTimeout(1500); await p.screenshot({ path: join(shots, "chainfall-collapse.png") }); }
  ok(await until(p, n => __chainfall.G.destr.pieces.length < n - 15 && __chainfall.G.destr.debris.length > 20, n, 12000), "斷兩根：連鎖崩塌成碎塊"); await p.keyboard.press("KeyB"); ok(await until(p, n => __chainfall.G.destr.pieces.length === n, n), "B 重建建築");
  await p.keyboard.press("F1"); ok(await p.locator("#dbg").isVisible(), "F1 開調整面板"); await S(p, () => { const i = document.getElementById("t-moveSpeed"); i.value = 600; i.dispatchEvent(new Event("input")); }); ok(await S(p, () => __chainfall.T.moveSpeed === 600), "滑桿即時生效");
  await S(p, () => { document.getElementById("js").value = '{"gravity":3000,"jumpVel":"壞掉","maxVel":99999999}'; document.getElementById("im").click(); }); ok(await S(p, () => __chainfall.T.gravity === 3000 && __chainfall.T.jumpVel === 790 && __chainfall.T.maxVel === 5600), "貼上數值：壞的跳過、超過的夾住"); await S(p, () => document.getElementById("rs").click()); ok(await S(p, () => __chainfall.T.moveSpeed === 390 && __chainfall.T.gravity === 2200), "恢復預設");
  await p.selectOption("#ps", "v01"); ok(await S(p, () => __chainfall.T.swingForce === 1 && __chainfall.T.accel === 3200 && __chainfall.T.maxMomentum === 1), "切到 V0.1 舊手感"); await p.selectOption("#ps", "arcade"); ok(await S(p, () => __chainfall.T.throwMode === "precision" && document.getElementById("tm").value === "precision"), "切到爽快手感，投擲模式跟著換"); await p.selectOption("#ps", "responsive"); ok(await S(p, () => __chainfall.T.swingForce === 1.6 && __chainfall.T.throwMode === "hybrid"), "切回預設手感");
  ok(/物理 [\d.]+ms/.test(await p.locator("#rd").innerText()), "面板有效能數據"); await p.keyboard.press("F1");
  await p.keyboard.down("KeyA"); await S(p, () => dispatchEvent(new Event("blur"))); ok(await S(p, () => __chainfall.G.paused && __chainfall.G.input.mx === 0), "切走視窗：暫停並清掉按鍵"); await p.keyboard.up("KeyA"); await p.mouse.click(640, 360); ok(await S(p, () => !__chainfall.G.paused), "點一下繼續"); await p.keyboard.press("KeyR"); ok(await until(p, () => __chainfall.G.enemies.list.length >= 10), "R 重置場景");
  ok(await S(p, () => off === 0), "電腦：玩家每一格都在畫面裡");
  ok(!err.length, "電腦：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close();
}
async function phone() {
  const { c, p, err } = await open({ ...devices["iPhone 14 Pro landscape"], defaultBrowserType: undefined }), cdp = await c.newCDPSession(p); const T = new Map(), send = type => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...T].map(([id, [x, y]]) => ({ id, x, y })) });
  const down = async (id, x, y) => { T.set(id, [x, y]); await send("touchStart"); }, move = async (id, x, y) => { T.set(id, [x, y]); await send("touchMove"); }, up = async id => { T.delete(id); await send("touchEnd"); };
  ok(await p.locator("#ch").isVisible(), "手機：觸控按鈕有出來"); await stage(p); await p.waitForTimeout(900); const vw = await S(p, () => innerWidth), vh = await S(p, () => innerHeight), mid = async s => { const r = await p.locator(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const all = await S(p, () => [...document.querySelectorAll("#pad > *")].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })); ok(all, "手機：按鈕都在畫面內");
  const [cx, cy] = await mid("#ch"), [jx, jy] = await mid(".jump"), [sx, sy] = await mid(".atk"); await down(1, cx, cy); ok(await until(p, () => __chainfall.G.chain.held), "鎖鏈鍵點住：自動勾最近的人");
  const x0 = await S(p, () => __chainfall.G.player.x); await down(2, 140, vh - 110); await move(2, 195, vh - 110); await move(1, cx, cy - 55); await p.waitForTimeout(250); await move(1, cx - 55, cy); await p.waitForTimeout(350);
  ok(await S(p, x => __chainfall.G.player.x > x + 30 && __chainfall.G.chain.held, x0), "一邊走一邊甩（兩指同時）"); ok(await S(p, () => { const t = __chainfall.G.chain.tgt; return t && t.x < __chainfall.G.player.x; }), "搖桿往左：人被甩到左邊");
  await down(3, jx, jy); ok(await until(p, () => __chainfall.G.player.y < 1125), "第三指同時跳"); if (shots) await p.screenshot({ path: join(shots, "chainfall-phone.png") }); await up(3); await up(2); ok(await S(p, () => __chainfall.G.input.mx === 0), "放開走路搖桿就停"); await up(1); ok(await until(p, () => !__chainfall.G.chain.held), "放開鎖鏈：丟出去");
  await stage(p, 1240, 1370); await p.waitForTimeout(800); await down(4, sx, sy); await p.waitForTimeout(60); await up(4); ok(await until(p, () => E.hp < E.max), "攻按鈕：自動打最近的人"); ok(await S(p, () => off === 0), "手機：玩家每一格都在畫面裡"); ok(!err.length, "手機：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close(); void vw;
  const q = await open({ ...devices["iPhone 14 Pro"], defaultBrowserType: undefined }); ok(await q.p.locator("#turn").isVisible(), "手機直拿：提示轉橫"); await q.c.close();
}
await Promise.all([desktop(), phone()].map(q => q.catch(e => { bad++; console.log("✗ 腳本中斷：" + e.message.split("\n")[0]); })));
await b.close(); srv?.close(); console.log(bad ? `${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
