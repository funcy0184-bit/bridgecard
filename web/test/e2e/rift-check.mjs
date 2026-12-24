// 《裂地亂鬥》手機操作檢查：用 Chrome 觸控協定（CDP）真的同時按好幾根手指
//   多點觸控（左手搖桿＋右手按鍵同時）、pointer capture、pointercancel 不卡、點按 vs 長按、禁捲動縮放、直向提示、各手機尺寸版面
//   用法：node test/e2e/rift-check.mjs [網址，預設自己開一個靜態伺服器] [截圖資料夾]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../public/", import.meta.url)), TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
let base = process.argv[2], srv; const shots = process.argv[3];
if (!base) {
  srv = createServer(async (q, r) => { let f = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (f.endsWith("/")) f += "index.html"; try { const b = await readFile(join(root, f)); r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  await new Promise(res => srv.listen(0, "127.0.0.1", res)); base = `http://127.0.0.1:${srv.address().port}`;
}
if (shots) await mkdir(shots, { recursive: true });
const url = base.replace(/\/$/, "") + "/rift/";
let bad = 0; const ok = (v, n) => { console.log(`${v ? "✓" : "✗"} ${n}`); if (!v) bad++; };
const b = await chromium.launch();
const until = (p, f, a, t = 6000) => p.waitForFunction(f, a, { timeout: t, polling: 16 }).then(() => true, () => false);
async function phone(w, h, q = "") {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const p = await c.newPage(), err = [];
  p.on("pageerror", e => err.push(e.message)); p.on("console", m => { if (m.type() === "error") err.push(m.text()); });
  await p.addInitScript(() => {
    localStorage.setItem("rift.coach", "1");
    window.__fs = 0; window.__lock = 0;                     // 全螢幕／鎖橫向：記錄有沒有要求（無頭瀏覽器真的全螢幕會卡住改視窗大小）
    Element.prototype.requestFullscreen = function () { window.__fs++; return Promise.resolve(); };
    if (screen.orientation) screen.orientation.lock = () => { window.__lock++; return Promise.resolve(); };
  });
  await p.goto(url + q); await p.waitForTimeout(300);
  return { c, p, err, cdp: await c.newCDPSession(p) };
}
const center = async (p, sel) => { const r = await p.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const touch = (cdp, type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 })) });
// 開一局、等倒數結束、把電腦換成木樁（測操作時不要被打擾）
async function play(p) {
  await p.tap("#go");
  await until(p, () => __rift.screen === "play" && __rift.S.countdown <= 0, null, 5000);
  await p.evaluate(() => { const s = __rift.sim; s.f[1].x = 760; s.f[0].x = 300; s.settle(s.f[0]); s.settle(s.f[1]); __rift.setAI("dummy"); });
  await until(p, () => __rift.sim.time > 0.05, null, 2000);
}
const F = p => p.evaluate(() => { const f = __rift.sim.f[0], i = __rift.input; return { st: f.state, x: f.x, mv: f.lastMove, charge: f.charge, sx: i.stick.x, sy: i.stick.y, sid: i.stick.id, btn: { ...i.btn }, touching: i.touching(), mana: f.mana }; });

// ---------------- 1. 主要手機橫拿（844×390） ----------------
{
  const { c, p, err, cdp } = await phone(844, 390);
  ok(await p.locator("#title").isVisible() && await p.locator("#go").isVisible(), "844×390：先看到選角畫面、開打鈕");
  ok(await p.evaluate(() => getComputedStyle(document.body).touchAction === "none" && /user-scalable=no/.test(document.querySelector('meta[name=viewport]').content) && /viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content)), "整頁 touch-action:none、禁止縮放、viewport-fit=cover（瀏海安全區）");
  ok(await p.evaluate(() => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); document.getElementById("zone").dispatchEvent(e); return getComputedStyle(document.body).userSelect === "none" && e.defaultPrevented; }) && /body\s*\{[^}]*-webkit-touch-callout:\s*none/.test(await p.evaluate(() => fetch("./style.css").then(r => r.text()))), "禁止長按選單（contextmenu 被擋）、禁止選字、iOS 長按預覽關掉");
  await p.tap('.els [data-el="ice"]'); await p.tap('.lvs [data-lv="easy"]');
  ok(await p.evaluate(() => localStorage.getItem("rift.el") === "ice" && localStorage.getItem("rift.lv") === "easy" && document.querySelector('.els [data-el="ice"]').classList.contains("on")), "點選元素、難度（記住選擇）");
  await play(p);
  const st0 = await p.evaluate(() => ({ el: __rift.sim.f[0].el, body: document.body.className, t: __rift.sim.time, fs: window.__fs, lock: window.__lock }));
  ok(st0.el === "ice" && st0.body === "play" && st0.t > 0, `開打：照選的元素上場、模擬在跑（${JSON.stringify(st0)}）`);
  ok(st0.fs === 1 && st0.lock === 1, "手機開打時：要求全螢幕＋鎖定橫向");
  if (shots) await p.screenshot({ path: shots + "/rift-844x390.png" });

  // 多點觸控：左手搖桿往右 ＋ 右手按住攻（同時）
  const atk = await center(p, "#b-atk"), def = await center(p, "#b-def"), tec = await center(p, "#b-tec"), qi = await center(p, "#b-qi");
  await touch(cdp, "touchStart", [[1, 200, 260]]);
  ok(await p.evaluate(() => { const s = document.getElementById("stick"), m = new DOMMatrix(getComputedStyle(s).transform); return s.classList.contains("on") && Math.abs(m.m41 - 200) < 2 && Math.abs(m.m42 - 260) < 2; }), "浮動搖桿：手指按哪裡，搖桿就出現在哪裡");
  await touch(cdp, "touchMove", [[1, 250, 260]]);
  await touch(cdp, "touchStart", [[1, 250, 260], [2, atk.x, atk.y]]);
  await p.waitForTimeout(450);
  let s = await F(p);
  ok(s.sx > .8 && s.btn.atk !== null && s.sid !== null, `兩根手指同時：搖桿往右（x=${s.sx.toFixed(2)}）＋攻按著`);
  ok(s.st === "charge" && s.charge > .1, `按住攻＝蓄力中（${s.charge.toFixed(2)} 秒），搖桿同時有效`);
  // 第三根手指：防
  await touch(cdp, "touchStart", [[1, 250, 260], [2, atk.x, atk.y], [3, def.x, def.y]]);
  s = await F(p);
  ok(s.btn.atk !== null && s.btn.def !== null && s.sid !== null, "三根手指：搖桿＋攻＋防同時按著，各自追蹤");
  // 來電／系統手勢打斷：pointercancel → 全部放開
  await touch(cdp, "touchCancel", []);
  await p.waitForTimeout(80);
  s = await F(p);
  ok(!s.touching && s.sid === null && s.sx === 0 && Object.values(s.btn).every(v => v === null), "touchcancel（pointercancel）：搖桿和所有按鍵立刻放開");
  ok(await p.evaluate(() => !document.querySelector("#stick").classList.contains("on") && !document.querySelector(".btn.down")), "搖桿收起、按鍵按下的樣子消失");
  await p.waitForTimeout(700);
  s = await F(p);
  ok(!["charge", "guard", "run"].includes(s.st), `角色沒卡在蓄力／格擋／移動（現在：${s.st}）`);

  // 點按 vs 長按
  await p.evaluate(() => { __rift.sim.f[0].lastMove = null; });
  await touch(cdp, "touchStart", [[5, atk.x, atk.y]]); await p.waitForTimeout(40); await touch(cdp, "touchEnd", []);
  await p.waitForTimeout(60);
  s = await F(p);
  ok(s.mv === "jab1", "輕點攻＝普通拳（按下就出）");
  await p.waitForTimeout(500);
  await touch(cdp, "touchStart", [[6, atk.x, atk.y]]);
  ok(await until(p, () => __rift.sim.f[0].state === "charge", null, 1500), "按住攻＝進入蓄力");
  ok(await until(p, () => document.querySelector("#b-atk").classList.contains("showring") && +getComputedStyle(document.querySelector("#b-atk")).getPropertyValue("--fill") > .2, null, 1500), "攻鍵上的蓄力進度圈在跑");
  // pointer capture：手指按著攻鍵滑到畫面中間，還是算按著
  await touch(cdp, "touchMove", [[6, 420, 200]]);
  await p.waitForTimeout(100);
  s = await F(p);
  ok(s.btn.atk !== null && s.st === "charge", "手指從攻鍵滑出去：pointer capture 讓它仍算按著（不會半路斷掉）");
  await touch(cdp, "touchEnd", []);
  ok(await until(p, () => __rift.sim.f[0].lastMove === "heavy", null, 1000), "放開＝蓄力重擊");

  // 術：冷卻遮罩、術力不足提示
  await p.waitForTimeout(500);
  await p.evaluate(() => { __rift.sim.f[0].mana = 100; });
  await touch(cdp, "touchStart", [[7, tec.x, tec.y]]); await p.waitForTimeout(40); await touch(cdp, "touchEnd", []);
  ok(await until(p, () => +getComputedStyle(document.querySelector("#b-tec")).getPropertyValue("--cd") > 0, null, 800), "放術之後：術鍵出現冷卻遮罩");
  await p.waitForTimeout(600);
  await p.evaluate(() => { __rift.sim.f[0].mana = 2; });
  ok(await until(p, () => document.querySelector("#b-tec").classList.contains("low"), null, 800), "術力不夠：術鍵變灰");
  await touch(cdp, "touchStart", [[8, tec.x, tec.y]]); await p.waitForTimeout(40); await touch(cdp, "touchEnd", []);
  ok(await until(p, () => document.querySelector("#b-tec").classList.contains("deny") && /術力不足/.test(document.querySelector("#toast").textContent) && document.querySelector("#toast").classList.contains("show"), null, 800), "硬按：術鍵抖一下＋「術力不足」提示");
  await touch(cdp, "touchStart", [[9, qi.x, qi.y]]); await p.waitForTimeout(40); await touch(cdp, "touchEnd", []);
  ok(await until(p, () => /氣不足/.test(document.querySelector("#toast").textContent), null, 800), "氣不夠時點氣：「氣不足」提示");
  // 終極：氣滿 → 術鍵變金色「極」
  await p.evaluate(() => { __rift.sim.f[0].qi = 100; __rift.sim.f[0].mana = 100; });
  ok(await until(p, () => document.querySelector("#b-tec").classList.contains("ult") && getComputedStyle(document.querySelector("#b-tec b"), "::after").content.includes("極"), null, 800), "氣滿：術鍵進入金色「極」狀態（沒有多一顆鍵）");
  await touch(cdp, "touchStart", [[10, tec.x, tec.y]]);
  ok(await until(p, () => __rift.sim.f[0].stats.ults === 1, null, 2000), "按住「極」＝放出終極術式");
  await touch(cdp, "touchEnd", []);

  // 不捲動、不縮放
  await touch(cdp, "touchStart", [[11, 300, 200]]); for (let k = 0; k < 8; k++) await touch(cdp, "touchMove", [[11, 300, 200 + k * 20]]); await touch(cdp, "touchEnd", []);
  ok(await p.evaluate(() => scrollY === 0 && document.scrollingElement.scrollTop === 0 && visualViewport.scale === 1), "在遊戲區拖來拖去：頁面不捲動、不縮放");
  // 失焦／切到背景：自動暫停、全部放開
  await touch(cdp, "touchStart", [[12, atk.x, atk.y]]);
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  s = await F(p);
  ok(!s.touching && await p.evaluate(() => __rift.paused && !document.getElementById("pause").hidden), "切到背景：自動暫停＋按鍵全部放開");
  await touch(cdp, "touchEnd", []);
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: false, configurable: true }); });
  await p.tap("#resume");
  ok(await p.evaluate(() => !__rift.paused), "點繼續回到戰鬥");
  ok(!err.length, "沒有任何頁面錯誤" + (err.length ? "：" + err.slice(0, 3).join(" | ") : ""));
  await c.close();
}

// ---------------- 2. 直向：提示轉手機、戰鬥中轉直會暫停 ----------------
{
  const { c, p, err } = await phone(390, 844);
  ok(await p.locator("#rotate").isVisible() && /轉成橫的/.test(await p.locator("#rotate").innerText()), "直拿（390×844）：顯示「把手機轉成橫的」");
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(150);
  ok(!(await p.locator("#rotate").isVisible()), "轉成橫的：提示消失");
  await play(p);
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => __rift.paused) && await p.locator("#rotate").isVisible(), "戰鬥中轉成直的：自動暫停＋提示");
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(150);
  ok(await p.locator("#pause").isVisible(), "轉回橫的：停在暫停選單，等玩家按繼續");
  ok(!err.length, "直橫切換沒有頁面錯誤");
  await c.close();
}

// ---------------- 3. 各種手機尺寸：按鍵在畫面內、互不重疊、HUD 不撞 ----------------
for (const [w, h, name] of [[568, 320, "iPhone SE 橫"], [667, 375, "iPhone 8 橫"], [844, 390, "iPhone 14 橫"], [932, 430, "大手機橫"], [1024, 768, "平板橫"], [1280, 720, "電腦"]]) {
  const { c, p, err } = await phone(w, h);
  const goBox = await p.locator("#go").boundingBox(), picks = await p.locator(".lvs").boundingBox();
  ok(goBox && goBox.y + goBox.height <= h && picks.y + picks.height <= h && picks.x + picks.width <= w, `${name} ${w}×${h}：選角畫面整個塞得下（開打鈕、難度都在畫面內）`);
  await play(p);
  const boxes = await p.evaluate(() => ["#b-atk", "#b-def", "#b-tec", "#b-qi", "#c0", "#c1", "#pz"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, r.left, r.top, r.right, r.bottom]; }));
  const inside = boxes.every(([, l, t, r, bt]) => l >= 0 && t >= 0 && r <= w && bt <= h);
  const hit = (a, b) => a[1] < b[3] - 1 && a[3] > b[1] + 1 && a[2] < b[4] - 1 && a[4] > b[2] + 1;
  let overlap = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i], boxes[j])) overlap.push(boxes[i][0] + "×" + boxes[j][0]);
  const atk = boxes[0], small = boxes[1];
  ok(inside && !overlap.length, `${name}：四顆鍵＋兩張狀態卡＋暫停鈕都在畫面內、互不重疊${overlap.length ? "（撞：" + overlap.join(",") + "）" : ""}`);
  ok(small[3] - small[1] >= 44 && atk[3] - atk[1] >= 58, `${name}：按鍵夠大好按（小鍵 ${Math.round(small[3] - small[1])}px、攻 ${Math.round(atk[3] - atk[1])}px）`);
  if (shots) await p.screenshot({ path: `${shots}/rift-${w}x${h}.png` });
  ok(!err.length, `${name}：沒有頁面錯誤`);
  await c.close();
}

// ---------------- 4. 效能分級、鍵盤 ----------------
{
  const { c, p, err } = await phone(844, 390, "?q=3");
  ok(await p.evaluate(() => __rift.tier === 3 && document.getElementById("cv").width <= innerWidth * 0.51 + 1), "省電等級：畫布解析度降到一半");
  await c.close();
  const k = await b.newContext({ viewport: { width: 1280, height: 720 } }), kp = await k.newPage(), kerr = [];
  kp.on("pageerror", e => kerr.push(e.message));
  await kp.addInitScript(() => localStorage.setItem("rift.coach", "1"));
  await kp.goto(url); await kp.click("#go");
  await until(kp, () => __rift.screen === "play" && __rift.S.countdown <= 0, null, 5000);
  await kp.evaluate(() => { __rift.sim.f[1].x = 760; __rift.setAI("dummy"); });
  const x0 = await kp.evaluate(() => __rift.sim.f[0].x);
  await kp.keyboard.down("KeyD"); await kp.waitForTimeout(400); await kp.keyboard.up("KeyD");
  ok(await kp.evaluate(x0 => __rift.sim.f[0].x > x0 + 40, x0), "鍵盤：D 往右走");
  await kp.keyboard.press("KeyJ");
  ok(await until(kp, () => __rift.sim.f[0].lastMove === "jab1", null, 800), "鍵盤：J＝攻");
  ok(!kerr.length, "電腦版沒有頁面錯誤");
  await k.close();
}

await b.close(); srv?.close();
console.log(bad ? `\n✗ ${bad} 項沒過` : "\n✓ 全部通過");
process.exit(bad ? 1 : 0);
