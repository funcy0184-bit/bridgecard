// 《格外》操作檢查：用真的滑鼠和觸控玩一輪
// 用法：node test/e2e/gewai-check.mjs [網址，預設自己開一個靜態伺服器] [截圖資料夾]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../public/", import.meta.url)), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2" };
let base = process.argv[2], srv; const shots = process.argv[3];
if (!base) { srv = createServer(async (q, r) => { let f = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (f.endsWith("/")) f += "index.html"; try { const b = await readFile(join(root, f)); r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } }); await new Promise(r => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${srv.address().port}`; }
const url = base.replace(/\/$/, "") + "/gewai/", b = await chromium.launch(); let bad = 0; const ok = (v, n) => { console.log(`${v ? "✓" : "✗"} ${n}`); if (!v) bad++; };
const open = async (opt, hash = "") => { const c = await b.newContext(opt), p = await c.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (m.type() === "error" && !/favicon/.test(m.text())) p.errs.push(m.text()); }); await p.goto(url + hash); await p.waitForFunction(() => window.__gewai?.W && !document.getElementById("boot"), null, { timeout: 30000 }); return p; };
const until = (p, f, a, t = 8000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
// 在畫面中央清一塊空地放一隻，回傳牠在螢幕上的位置
const stage = (p, id) => p.evaluate(id => { const { W, cam, R } = __gewai, x = cam.x + innerWidth / R.zoom / 2, y = cam.y + innerHeight / R.zoom * 0.42; for (const e of W.ents.slice()) if (Math.abs(e.x - x) < 200 && Math.abs(e.y - y) < 160) W.remove(e); W.cells.dig2(x / 2 | 0, y / 2 | 0, 40, 0); for (let i = -40; i < 40; i++) for (let j = 0; j < 4; j++) W.cells.set((x / 2 | 0) + i, (y / 2 | 0) + 14 + j, __gewai.db.matId.stone); const e = window.pet = W.spawn(id, x, y + 14); e.hunger = e.energy = 90; e.mood = 50; e.asleep = false; return true; }, id);
const at = p => p.evaluate(() => { const { cam, R } = __gewai; return [(pet.x - cam.x) * R.zoom, (pet.y - cam.y) * R.zoom]; });

async function desktop() {
  const p = await open({ viewport: { width: 1280, height: 760 } });
  ok(await p.locator("#home").isVisible(), "左上角附近有回大廳"); ok(await p.evaluate(() => __gewai.W.ents.length > 20), "一進來就有一整個世界的格靈");
  await stage(p, "mochi"); await p.waitForTimeout(500); let [x, y] = await at(p); await p.mouse.click(x, y);
  ok(await until(p, () => pet.mood > 55) && await p.locator("#card").isVisible() && (await p.textContent("#card h2")) === "糰糰", "點一下：摸到了，心情變好，跳出觀察卡");
  [x, y] = await at(p); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 40, y - 120, { steps: 6 }); ok(await until(p, () => pet.held && pet.grounded === false), "拖著：抓起來了"); await p.mouse.move(x + 220, y - 200, { steps: 4 }); await p.mouse.up(); ok(await p.evaluate(() => !pet.held && Math.hypot(pet.vx, pet.vy) > 80), "放手：飛出去"); if (shots) await p.screenshot({ path: join(shots, "gewai-throw.png") });
  const c0 = await p.evaluate(() => __gewai.cam.x); await p.mouse.move(900, 130); await p.mouse.down(); await p.mouse.move(600, 130, { steps: 6 }); await p.mouse.up(); ok(await p.evaluate(c => __gewai.cam.x > c + 60, c0), "拖空白的地方：畫面跟著移動");
  await p.click("#t-paint"); await p.click('#tray .strip button:has-text("沙")'); const n0 = await p.evaluate(() => { const C = __gewai.W.cells, s = __gewai.db.matId.sand; let n = 0; for (const m of C.m) if (m === s) n++; return n; }); await p.mouse.move(640, 200); await p.mouse.down(); await p.mouse.move(760, 210, { steps: 8 }); await p.waitForTimeout(500); await p.mouse.up(); ok(await p.evaluate(n => { const C = __gewai.W.cells, s = __gewai.db.matId.sand; let k = 0; for (const m of C.m) if (m === s) k++; return k > n + 30; }, n0), "畫沙：世界裡真的多了沙");
  await p.click("#t-put"); await p.click('#tray .strip button:has-text("營火")'); const e0 = await p.evaluate(() => __gewai.W.countOf("campfire")); await p.mouse.click(640, 180); ok(await p.evaluate(n => __gewai.W.countOf("campfire") === n + 1, e0), "放：點哪裡就放哪裡"); await p.keyboard.press("1");
  await p.click('[data-p="lab"]'); await p.selectOption("#labA", "catbox"); await p.selectOption("#labB", "cardbox"); ok(/回家/.test(await p.textContent("#labout")), "反應表查得到薛貓和紙箱"); await p.click("#smash"); ok(await until(p, () => [...__gewai.uni.rules].some(k => /catbox/.test(k) || k.startsWith("elem") || k.startsWith("tag"))), "撞一次：真的發生反應"); if (shots) await p.screenshot({ path: join(shots, "gewai-lab.png") });
  await p.click('[data-p="law"]'); await p.click("#gup"); ok(await p.evaluate(() => __gewai.W.g.y === -1), "重力可以倒過來"); const m = await p.evaluate(() => __gewai.W.ents.length); await p.click("#rain"); ok(await p.evaluate(m => __gewai.W.ents.length > m + 10, m), "丟 20 隻下來");
  await p.click('[data-p="make"]'); await p.fill("#json", "{ 壞掉的 }"); await p.click("#birth"); ok(/不是完整的 JSON/.test(await p.textContent("#msgs")), "貼壞的 JSON：講得出哪裡錯，不會當掉"); await p.click("#sample"); await p.click("#birth"); ok(await p.evaluate(() => __gewai.W.countOf("umbrellabat") > 0), "貼好的 JSON：新格靈當場出生");
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]); await p.fill("#wish", "會飛的鞋子"); await p.click("#ask"); await p.waitForTimeout(200); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(/會飛的鞋子/.test(t) && /sprite/.test(t) && /forage/.test(t), `複製給 AI 的指令有願望、格式和詞彙（${t.length} 字）`);
  await p.reload(); await p.waitForFunction(() => window.__gewai?.W && !document.getElementById("boot")); ok(await p.evaluate(() => !!__gewai.db.species.umbrellabat), "重新整理後，自己造的還在");
  await p.click("#where"); await p.click("#dim-flipside"); ok(await until(p, () => __gewai.W.dim.id === "flipside" && document.getElementById("dimname").textContent === "倒頭界"), "換到倒頭界");
  await p.evaluate(() => { const { W, cam, R } = __gewai; for (const e of W.ents.slice()) W.remove(e); window.pet = W.spawn("deadpixel", cam.x + innerWidth / R.zoom / 2, cam.y + innerHeight / R.zoom * 0.7); }); await p.waitForTimeout(200); [x, y] = await at(p); await p.mouse.click(x, y); ok(await until(p, () => __gewai.W.dim.id !== "flipside"), "點壞點：跟著掉到別的宇宙");
  await p.click('#speed [data-v="0"]'); const t0 = await p.evaluate(() => __gewai.W.time); await p.waitForTimeout(300); ok(await p.evaluate(t => __gewai.W.time === t, t0), "按停，時間真的停了"); ok(!p.errs.length, `電腦全程沒有錯誤 ${p.errs.slice(0, 3)}`); await p.context().close();
}
async function phone() {
  for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) {
    const p = await open({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const out = () => p.evaluate(() => ["top", "sys", "tools", "tabs", "mapbar", "mute", "home"].filter(i => { const r = document.getElementById(i).getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1); }).concat(document.documentElement.scrollWidth > innerWidth ? ["overflow"] : []));
    const hitting = () => p.evaluate(() => { const R = ["tools", "tabs", "top", "sys"].map(i => [i, document.getElementById(i).getBoundingClientRect()]); const bad = []; R.forEach(([a, r], i) => R.slice(i + 1).forEach(([b, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) bad.push(`${a}×${b}`); })); return bad; });
    const o = await out(), k = await hitting(); ok(!o.length && !k.length, `${w}×${h}：按鈕都在畫面裡，也沒有互相擋到 ${o} ${k}`);
    await stage(p, "mochi"); await p.waitForTimeout(400); const [x, y] = await at(p); await p.touchscreen.tap(x, y); ok(await until(p, () => pet.mood > 55) && await p.locator("#card").isVisible(), `${w}×${h}：手指摸得到`);
    const cover = await p.evaluate(([x, y]) => { const r = document.getElementById("card").getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; }, [x, y]); ok(!cover, `${w}×${h}：觀察卡沒有擋住牠`); if (shots) await p.screenshot({ path: join(shots, `gewai-${w}.png`) });
    for (const t of ["dex", "lab", "law", "make"]) { await p.tap(`[data-p="${t}"]`); const over = await p.evaluate(() => { const g = document.getElementById("page"); return g.scrollWidth - g.clientWidth; }); if (over > 1) ok(false, `${w}×${h}：${t} 會橫向捲動 ${over}`); } await p.tap("#shut"); ok(await p.locator("#drawer").isHidden(), `${w}×${h}：四個資料夾都開得起來、關得掉`); ok(!p.errs.length, `${w}×${h}：沒有錯誤 ${p.errs.slice(0, 3)}`); await p.context().close();
  }
}
async function dims() { await Promise.all(["buffer", "jellydream", "void404", "midnight"].map(async d => { const p = await open({ viewport: { width: 1000, height: 640 } }, `#${d}`); await p.waitForTimeout(1200); const r = await p.evaluate(() => { const c = document.getElementById("view"), x = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < x.length; i += 4 * 997) s.add(x[i] << 16 | x[i + 1] << 8 | x[i + 2]); return { id: __gewai.W.dim.id, colors: s.size }; }); ok(r.id === d && r.colors > 12 && !p.errs.length, `${d} 畫得出來（取樣到 ${r.colors} 種顏色）${p.errs.slice(0, 2)}`); if (shots) await p.screenshot({ path: join(shots, `gewai-${d}.png`) }); await p.context().close(); })); }
await Promise.all([desktop(), phone(), dims()]); await b.close(); srv?.close(); console.log(bad ? `✗ ${bad} 項沒過` : "✓ 全部通過"); process.exit(bad ? 1 : 0);
