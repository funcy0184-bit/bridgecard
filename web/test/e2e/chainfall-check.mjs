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
const stage = (p, x = 1240, ex = 1420) => S(p, ([x, ex]) => { const { G, T } = __chainfall; T.ai = false; T.refill = false; G.chain.reset(); G.spear.reset(); for (const e of G.enemies.list) e.remove(); G.enemies.list = []; G.player.body.setTransform({ x, y: 1150 }, 0); G.player.body.setLinearVelocity({ x: 0, y: 0 }); G.player.pushX = 0; G.cam.x = x; G.cam.y = 1090; window.E = G.enemies.spawn(ex, 1150); }, [x, ex]);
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
  await stage(p, 1240, 1360); await p.waitForTimeout(800); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); ok(await until(p, () => E.hp < E.max), "左鍵點一下：長矛刺中");
  await stage(p, 1240, 1520); await p.waitForTimeout(700); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down(); ok(await until(p, () => __chainfall.G.spear.full), "左鍵按住：蓄滿力"); const px = await S(p, () => __chainfall.G.player.x); await p.mouse.up(); ok(await until(p, x => __chainfall.G.player.x > x + 120 && E.hp < E.max, px), "放開左鍵：突進並串到人");
  await stage(p); await p.waitForTimeout(700); a = await at(p); await p.mouse.move(...a.e); await p.mouse.down({ button: "right" }); await until(p, () => __chainfall.G.chain.held); await p.mouse.down({ button: "left" }); ok(await until(p, () => !__chainfall.G.chain.held && E.src === "cannon"), "右鍵拘束時按左鍵：合體砲彈"); await p.mouse.up({ button: "left" }); await p.mouse.up({ button: "right" });
  // 樓：同一層打斷兩根柱子，整棟要自己垮下來
  await stage(p, 1120, 1300); const n = await S(p, () => { const { G } = __chainfall, s = G.destr.storeys[0]; const n = G.destr.pieces.length; G.destr.damage(s.pillars[3], 999, 900, 1130, -400, 0); return n; }); await p.waitForTimeout(400);
  ok(await S(p, () => !__chainfall.G.destr.storeys[0].falling), "斷一根柱子：樓還撐著"); await S(p, () => { const s = __chainfall.G.destr.storeys[0]; __chainfall.G.destr.damage(s.pillars[2], 999, 740, 1130, -400, 0); });
  if (shots) { await p.waitForTimeout(1500); await p.screenshot({ path: join(shots, "chainfall-collapse.png") }); }
  ok(await until(p, n => __chainfall.G.destr.pieces.length < n - 15 && __chainfall.G.destr.debris.length > 20, n, 12000), "斷兩根：連鎖崩塌成碎塊"); await p.keyboard.press("KeyB"); ok(await until(p, n => __chainfall.G.destr.pieces.length === n, n), "B 重建建築");
  await p.keyboard.press("F1"); ok(await p.locator("#dbg").isVisible(), "F1 開調整面板"); await S(p, () => { const i = document.getElementById("t-moveSpeed"); i.value = 600; i.dispatchEvent(new Event("input")); }); ok(await S(p, () => __chainfall.T.moveSpeed === 600), "滑桿即時生效");
  await S(p, () => { document.getElementById("js").value = '{"gravity":3000,"jumpVel":"壞掉","maxVel":99999999}'; document.getElementById("im").click(); }); ok(await S(p, () => __chainfall.T.gravity === 3000 && __chainfall.T.jumpVel === 790 && __chainfall.T.maxVel === 5000), "貼上數值：壞的跳過、超過的夾住"); await S(p, () => document.getElementById("rs").click()); ok(await S(p, () => __chainfall.T.moveSpeed === 380 && __chainfall.T.gravity === 2200), "恢復預設"); await p.keyboard.press("F1");
  await p.keyboard.down("KeyA"); await S(p, () => dispatchEvent(new Event("blur"))); ok(await S(p, () => __chainfall.G.paused && __chainfall.G.input.mx === 0), "切走視窗：暫停並清掉按鍵"); await p.keyboard.up("KeyA"); await p.mouse.click(640, 360); ok(await S(p, () => !__chainfall.G.paused), "點一下繼續"); await p.keyboard.press("KeyR"); ok(await until(p, () => __chainfall.G.enemies.list.length >= 10), "R 重置場景");
  ok(await S(p, () => off === 0), "電腦：玩家每一格都在畫面裡");
  ok(!err.length, "電腦：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close();
}
async function phone() {
  const { c, p, err } = await open({ ...devices["iPhone 14 Pro landscape"], defaultBrowserType: undefined }), cdp = await c.newCDPSession(p); const T = new Map(), send = type => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...T].map(([id, [x, y]]) => ({ id, x, y })) });
  const down = async (id, x, y) => { T.set(id, [x, y]); await send("touchStart"); }, move = async (id, x, y) => { T.set(id, [x, y]); await send("touchMove"); }, up = async id => { T.delete(id); await send("touchEnd"); };
  ok(await p.locator("#ch").isVisible(), "手機：觸控按鈕有出來"); await stage(p); await p.waitForTimeout(900); const vw = await S(p, () => innerWidth), vh = await S(p, () => innerHeight), mid = async s => { const r = await p.locator(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const all = await S(p, () => [...document.querySelectorAll("#pad > *")].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })); ok(all, "手機：按鈕都在畫面內");
  const [cx, cy] = await mid("#ch"), [jx, jy] = await mid(".jump"), [sx, sy] = await mid(".spear"); await down(1, cx, cy); ok(await until(p, () => __chainfall.G.chain.held), "鎖鏈鍵點住：自動勾最近的人");
  const x0 = await S(p, () => __chainfall.G.player.x); await down(2, 140, vh - 110); await move(2, 195, vh - 110); await move(1, cx, cy - 55); await p.waitForTimeout(250); await move(1, cx - 55, cy); await p.waitForTimeout(350);
  ok(await S(p, x => __chainfall.G.player.x > x + 30 && __chainfall.G.chain.held, x0), "一邊走一邊甩（兩指同時）"); ok(await S(p, () => { const t = __chainfall.G.chain.tgt; return t && t.x < __chainfall.G.player.x; }), "搖桿往左：人被甩到左邊");
  await down(3, jx, jy); ok(await until(p, () => __chainfall.G.player.y < 1125), "第三指同時跳"); if (shots) await p.screenshot({ path: join(shots, "chainfall-phone.png") }); await up(3); await up(2); ok(await S(p, () => __chainfall.G.input.mx === 0), "放開走路搖桿就停"); await up(1); ok(await until(p, () => !__chainfall.G.chain.held), "放開鎖鏈：丟出去");
  await stage(p, 1240, 1370); await p.waitForTimeout(800); await down(4, sx, sy); await p.waitForTimeout(60); await up(4); ok(await until(p, () => E.hp < E.max), "矛按鈕：自動刺最近的人"); ok(await S(p, () => off === 0), "手機：玩家每一格都在畫面裡"); ok(!err.length, "手機：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close(); void vw;
  const q = await open({ ...devices["iPhone 14 Pro"], defaultBrowserType: undefined }); ok(await q.p.locator("#turn").isVisible(), "手機直拿：提示轉橫"); await q.c.close();
}
await Promise.all([desktop(), phone()].map(q => q.catch(e => { bad++; console.log("✗ 腳本中斷：" + e.message.split("\n")[0]); })));
await b.close(); srv?.close(); console.log(bad ? `${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
