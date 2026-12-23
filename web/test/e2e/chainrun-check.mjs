// 《CHAINRUN》操作檢查：用真的滑鼠、鍵盤、觸控玩一輪
// 用法：node test/e2e/chainrun-check.mjs [網址，預設自己開一個靜態伺服器] [截圖資料夾]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../public/", import.meta.url)), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let base = process.argv[2], srv; const shots = process.argv[3];
if (!base) { srv = createServer(async (q, r) => { let f = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (f.endsWith("/")) f += "index.html"; try { const b = await readFile(join(root, f)); r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } }); await new Promise(r => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${srv.address().port}`; }
let bad = 0; const ok = (v, n) => { console.log(`${v ? "✓" : "✗"} ${n}`); if (!v) bad++; }, b = await chromium.launch(), url = base.replace(/\/$/, "") + "/chainrun/";
const S = (p, f, a) => p.evaluate(f, a), until = (p, f, a, t = 9000) => p.waitForFunction(f, a, { timeout: t, polling: 16 }).then(() => true, () => false);
const open = async (opt, seen = true) => { const c = await b.newContext(opt), p = await c.newPage(), err = []; p.on("pageerror", e => err.push(e.message)); p.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text())) err.push(m.text()); }); if (seen) await p.addInitScript(() => { if (!localStorage.getItem("chainrun.v1")) localStorage.setItem("chainrun.v1", '{"best":0,"tut":9,"mute":false}'); }); await p.goto(url); await p.waitForFunction(() => window.__chainrun); await S(p, () => { window.G = () => __chainrun.g; window.off = 0; const R = G().R; R.cv.width /= 4; R.cv.height /= 4; /* 測試機沒有顯示卡：輸出縮小，畫面內容和操作都不變 */ const f = R.frame; R.frame = function (dt, s, h, x, cam, o) { const px = (G().rx - cam.x) * cam.z / R.vw, py = (G().ry - cam.y) * cam.z / R.vh; if (!s.dead && s.y < 900 && (px < .02 || px > .7 || py < -.02 || py > 1)) off++; return f.call(this, dt, s, h, x, cam, o); }; }); return { c, p, err }; };
const edge = () => { const s = G().s; return s.state === "" && s.on && s.on.x + s.on.w - s.x < 130 && s.target(); }, gold = () => G().window && G().s.ang > .5;
// 固定種子開一局，才不會每次都測到不一樣的地形
const fixed = (p, seed = 7) => S(p, seed => { const g = G(), r = Math.random; Math.random = () => (seed - .5) / 1e9; g.mode = "run"; g.start(false); Math.random = r; }, seed);
async function swing(p, down, up) { const a = await until(p, edge); await down(); const h = await until(p, () => G().s.state === "swing"); const w = await until(p, gold); await up(); return a && h && w && await until(p, () => G().s.perfects > 0, null, 1500); }

async function desktop() {
  const { c, p, err } = await open({ viewport: { width: 1280, height: 720 } });
  ok(await p.locator("#intro").isVisible(), "電腦：先看到標題"); ok(await until(p, () => G().demo && G().s.x > 700), "標題後面自動示範會自己跑");
  await p.mouse.click(640, 600); ok(await until(p, () => G().mode === "run" && !G().demo && document.body.className === "run"), "點一下就開跑"); ok(await until(p, () => +document.getElementById("m").textContent >= 5), "不用按，自己一直往右跑");
  await fixed(p); ok(await swing(p, () => p.mouse.down(), () => p.mouse.up()), "滑鼠：按住勾到、往前盪，變金色時放開＝完美"); if (shots) await p.screenshot({ path: join(shots, "chainrun-fly.png") });
  ok(await S(p, () => { const s = G().s; return s.speed > s.runV * 1.2 && s.vx > 0 && s.state === ""; }), "放開後往前飛，比跑速快兩成以上"); ok(await until(p, () => G().s.ground), "飛到下一棟屋頂落地"); ok(await S(p, () => G().s.vx > G().s.runV), "落地後慣性還在，比跑速快");
  await fixed(p); ok(await swing(p, () => p.keyboard.down("Space"), () => p.keyboard.up("Space")), "空白鍵也可以");
  await fixed(p); await until(p, edge); await p.mouse.down(); await until(p, () => G().s.state === "swing"); await p.mouse.up(); ok(await until(p, () => /太早放/.test(document.getElementById("say").textContent)), "太早放開會提醒");
  await fixed(p); await p.keyboard.press("KeyP"); const x = await S(p, () => G().s.x); await p.waitForTimeout(300); ok(await S(p, x => G().mode === "pause" && G().s.x === x, x), "P 暫停"); await p.mouse.click(640, 400); ok(await until(p, x => G().mode === "run" && G().s.x > x, x), "點一下繼續"); ok(await S(p, () => !G().s.ring && !G().s.hold), "繼續的那一下不會誤觸鎖鏈");
  await S(p, () => dispatchEvent(new Event("blur"))); ok(await S(p, () => G().mode === "pause"), "切走視窗會自動暫停"); await p.mouse.click(640, 400);
  await fixed(p); ok(await until(p, () => !document.getElementById("over").hidden, null, 12000), "都不按：掉下去，出現結算"); const m = await S(p, () => G().s.m | 0); ok(await S(p, m => __chainrun.save.best >= m && JSON.parse(localStorage.getItem("chainrun.v1")).best >= m, m), `最遠紀錄有存（${m} 公尺）`); if (shots) await p.screenshot({ path: join(shots, "chainrun-over.png") });
  await p.waitForTimeout(500); const t0 = Date.now(); await p.mouse.click(640, 400); ok(await until(p, () => G().mode === "run" && G().s.x < 400) && Date.now() - t0 < 700, `結算點一下馬上再跑（${Date.now() - t0}ms）`);
  await p.click("#mu"); ok(await S(p, () => __chainrun.save.mute && !G().s.ring), "靜音鈕有作用，而且不會誤觸鎖鏈"); await p.reload(); await p.waitForFunction(() => window.__chainrun); ok(await S(p, () => __chainrun.save.mute && __chainrun.save.best > 0), "重新整理後靜音和紀錄都還在"); ok(await p.locator("#home").isVisible(), "右上角有回大廳");
  // 四個世界都畫得出來，黑潮會追上來
  await S(p, () => { window.G = () => __chainrun.g; const g = G(); g.mode = "run"; g.start(false); }); for (const [i, w] of [[1, 700], [2, 1300], [3, 1900], [4, 2500]]) { await S(p, m => { const s = G().s; while (s.level.end < m * 50 + 3000) { s.level.section(); if (s.level.roofs.length > 40) s.level.prune(s.level.end - 5000); } const r = s.level.roofs.find(r => r.x > m * 50); s.x = s.px = r.x + 60; s.y = s.py = r.top - 44; s.vy = 0; s.tide = s.x - 1200; s.dead = ""; }, w); await p.waitForTimeout(260); if (i === 4) ok(await S(p, () => G().R.zones.every(z => !z.steps.length)), "四個世界的圖都準備好"); }
  await fixed(p); await S(p, () => { G().s.tide = G().s.x - 500; }); ok(await until(p, () => !document.getElementById("warn").hidden), "黑潮靠近會警告"); await S(p, () => { G().s.tide = G().s.x + 20; }); ok(await until(p, () => G().s.dead === "tide" && /黑潮/.test(document.getElementById("why").textContent)), "被黑潮追上就結束");
  ok(!err.length, "電腦：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close();
}
async function phone(name, dev) {
  const { c, p, err } = await open({ ...devices[dev], defaultBrowserType: undefined }), cdp = await c.newCDPSession(p), touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ id, x, y })) }), w = await S(p, () => innerWidth), h = await S(p, () => innerHeight);
  await touch("touchStart", [[w / 2, h * .8]]); await touch("touchEnd", []); ok(await until(p, () => G().mode === "run"), `${name}：點一下開跑`); await fixed(p); ok(await swing(p, () => touch("touchStart", [[w / 2, h * .8]]), () => touch("touchEnd", [])), `${name}：按住盪、放開飛`); if (shots) await p.screenshot({ path: join(shots, `chainrun-${name}.png`) });
  ok(await S(p, () => [...document.querySelectorAll("#sys > *, #dist, #orb")].filter(e => e.getClientRects().length).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight; })), `${name}：按鈕和數字都在畫面內`); await until(p, () => !document.getElementById("over").hidden, null, 15000); ok(await S(p, () => { const r = document.getElementById("again").getBoundingClientRect(), q = document.getElementById("os").getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= q.bottom + 8; }), `${name}：結算排得下、不重疊`); ok(await S(p, () => off === 0), `${name}：主角每一格都在畫面裡`); ok(!err.length, `${name}：沒有錯誤 ` + err.slice(0, 2).join(" / ")); await c.close();
}
async function lesson() { const { c, p, err } = await open({ viewport: { width: 1280, height: 720 } }, false); await p.mouse.click(640, 600); ok(await until(p, () => document.getElementById("hint").textContent === "按住！" && !document.getElementById("hint").hidden), "第一次玩：到邊緣會放慢，提示「按住！」"); await p.mouse.down(); ok(await until(p, () => document.getElementById("hint").className === "gold"), "盪到對的角度，提示「放開！」"); await p.mouse.up(); ok(await until(p, () => G().s.perfects === 1 && __chainrun.save.tut === 1), "照提示做就是完美放手"); ok(!err.length, "教學：沒有錯誤 " + err.slice(0, 2).join(" / ")); await c.close(); }
const safe = q => q.catch(e => { bad++; console.log("✗ 腳本中斷：" + e.message.split("\n")[0]); });
await Promise.all([safe(desktop()), safe(lesson()).then(() => safe(phone("直拿", "iPhone 14 Pro"))).then(() => safe(phone("橫拿", "iPhone 14 Pro landscape")))]);
await b.close(); srv?.close(); console.log(bad ? `${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
