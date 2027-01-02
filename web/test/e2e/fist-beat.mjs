// 拳刃交鋒・節奏對決 瀏覽器驗收
//   用法：node test/e2e/fist-beat.mjs [網址，預設 http://127.0.0.1:8790/fist/] [截圖資料夾]（線上那段要有後端：wrangler dev 或正式站）
//   檢查：主選單入口、標題在各尺寸塞得下、按下瞬間就出招、最後按的算數、沒出＝太慢了、拍子越來越快、
//         BREAK!／K.O. 演出、結算畫面與再來一局、切背景自動暫停、三顆鍵夠大不出畫面、沒有錯誤
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] || "http://127.0.0.1:8790/fist/").replace(/\/?$/, "/");
const shots = process.argv[3];
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? "✓" : "✗"} ${m}`); };
const b = await chromium.launch();
async function phone(w, h) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => m.type() === "error" && p.errs.push(m.text()));
  return p;
}
// 開場慢拍的演出拉長到 2.6 秒（含完整對打），中間又可能插一段拼刀，所以等下一拍的上限給 15 秒
// 2027-01 加了判定區間（「出！」前 3/4 拍才收招，太早按不算）：要按招就等到區間開
const inBeat = p => p.waitForFunction(() => __beat.lead <= 0 && __beat.match?.phase === "beat" && __beat.match.open, null, { timeout: 15000 });
const toShow = p => p.waitForFunction(() => __beat.match.phase === "show", null, { timeout: 8000 });

// ---- 1. 入口與主流程（橫拿 844×390）----
{
  const p = await phone(844, 390);
  await p.goto(base); await p.waitForTimeout(500);
  ok(await p.locator("#bm").isVisible(), "拳刃交鋒主選單＝節奏版選單");
  const links = await p.$$eval("#bm a[data-m]", as => as.map(a => a.dataset.m + "→" + a.getAttribute("href")));
  ok(["tutorial", "ai", "local2p", "online"].every(m => links.includes(`${m}→beat.html?mode=${m}`)), "四個模式（教學／AI／同機／線上）全部通往節奏版：" + links.join("、"));
  ok(links.includes("dummy→beat.html?mode=dummy"), "選單還有「打木樁訓練場」");
  ok(await p.locator("#toClassic").isVisible(), "選單底部有「經典版」入口");
  await p.locator('#bm a[data-m="ai"]').click(); await p.waitForURL(/\/beat(\.html)?\?mode=ai/); await p.waitForTimeout(700);   // 正式站會把 beat.html 轉成 /fist/beat
  ok(await p.locator("#title").isVisible() && await p.locator("#start").isVisible(), "進得去，看到標題與「開打！」");
  await p.evaluate(() => __beat.setNoAI(true));
  await p.tap("#start"); await inBeat(p);
  ok(await p.evaluate(() => __beat.match.round === 1 && __beat.match.hp.join() === "5,5"), "開打：第 1 回合、兩邊各 5 顆心");

  // 按下瞬間就登記（不用等放開）
  await p.evaluate(() => __beat.match.pick(1, "scissors"));
  const box = await p.locator('#pad .g[data-g="rock"]').boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  ok(await p.evaluate(() => __beat.match.picks[0] === "rock"), "點 ✊：按下當下就登記石頭");
  ok(await p.locator('#pad .g[data-g="rock"]').evaluate(e => e.classList.contains("sel")), "選到的鍵會亮起來");
  await p.tap('#pad .g[data-g="paper"]');
  ok(await p.evaluate(() => __beat.match.picks[0] === "paper"), "拍子內可以改招，最後按的算數");
  await p.tap('#pad .g[data-g="rock"]');
  await toShow(p);
  ok(await p.evaluate(() => __beat.match.last.win === 0), "第三拍判定：石頭贏剪刀");
  // 開場是完整對打，扣心的那一擊大約 1.3 秒才打中：等到打中再檢查（判斷條件不變）
  await p.waitForFunction(() => document.querySelectorAll("#h1 i.gone").length > 0, null, { timeout: 3000 }).catch(() => {});
  ok(await p.evaluate(() => __beat.match.hp[1] === 4) && (await p.locator("#h1 i.gone").count()) === 1, "電腦扣 1 顆心，HUD 同步");
  ok(await p.locator('#pad .g[data-g="rock"]').evaluate(e => e.classList.contains("shut")), "判定後三顆鍵變暗（這回合不能再按）");

  // 沒出＝太慢了
  await inBeat(p);
  await p.evaluate(() => __beat.match.pick(1, "rock"));
  await toShow(p);
  ok(await p.evaluate(() => __beat.match.last.win === 1 && __beat.match.last.timeout[0]), "玩家沒出：直接輸");
  ok(/太慢了/.test(await p.locator("#msg").innerText()), "畫面跳「太慢了！」");

  // 拍子越來越快
  const i1 = await p.evaluate(() => __beat.match.interval);
  await inBeat(p);
  const i2 = await p.evaluate(() => __beat.match.interval);
  ok(i2 < i1, `下一回合拍子變快（${(60 / i1).toFixed(0)} → ${(60 / i2).toFixed(0)} BPM）`);
  ok(/BPM/.test(await p.locator("#bpm").innerText()), "HUD 顯示目前拍速");

  // 切背景自動暫停
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  const t0 = await p.evaluate(() => __beat.match.t); await p.waitForTimeout(400);
  ok(await p.locator("#paused").isVisible() && (await p.evaluate(() => __beat.match.t)) === t0, "切到背景：自動暫停，拍子停住");
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: false, configurable: true }); });
  await p.tap("#resume");
  await p.waitForTimeout(150);
  ok(!(await p.locator("#paused").isVisible()) && (await p.evaluate(() => __beat.match.t)) > t0, "按繼續：拍子接著走");

  // 連贏 3 回合＝BREAK!（電腦剩 4 顆：1＋1＋2＝剛好 K.O.，第 3 擊同時是 BREAK! 和 K.O.）
  for (let k = 0; k < 2; k++) {
    if (k) await inBeat(p);
    await p.evaluate(() => __beat.match.pick(1, "rock")); await p.tap('#pad .g[data-g="paper"]'); await toShow(p);
  }
  await p.waitForFunction(() => /勝/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "一般勝利跳「勝！」"), () => ok(false, "一般勝利跳「勝！」"));
  await inBeat(p);
  ok(/下一擊 BREAK/.test(await p.locator("#s0").innerText()), "2 連勝：HUD 提示「下一擊 BREAK!」");
  await p.evaluate(() => __beat.match.pick(1, "rock")); await p.tap('#pad .g[data-g="paper"]'); await toShow(p);
  ok(await p.evaluate(() => __beat.match.last.brk && __beat.match.last.dmg === 2 && __beat.match.last.ko), "連贏第 3 回合：BREAK!，扣 2 顆，剛好 K.O.");
  await p.waitForFunction(() => /K\.O\./.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "畫面跳「K.O.!」大字"), () => ok(false, "畫面跳「K.O.!」大字"));
  if (shots) await p.screenshot({ path: `${shots}/beat-ko.png` });
  ok(await p.evaluate(() => __beat.match.winner === 0), "電腦心打光：玩家獲勝");
  await p.waitForSelector("#over:not([hidden])", { timeout: 8000 });
  ok(/你贏了/.test(await p.locator("#oTitle").innerText()) && /最快拍速/.test(await p.locator("#oStats").innerText()), "結算畫面：勝負、回合數、最快拍速、連勝、BREAK 次數");
  await p.tap("#again"); await inBeat(p);
  ok(await p.evaluate(() => __beat.match.round === 1 && __beat.match.hp.join() === "5,5"), "再來一局：重新開始");
  // 新的一局連贏 3 回合（1＋1＋2＝4，還沒 K.O.）：單純的 BREAK!
  for (let k = 0; k < 3; k++) {
    if (k) await inBeat(p);
    await p.evaluate(() => __beat.match.pick(1, "scissors")); await p.tap('#pad .g[data-g="rock"]'); await toShow(p);
  }
  ok(await p.evaluate(() => __beat.match.last.brk && !__beat.match.last.ko && __beat.match.hp[1] === 1), "新局連贏 3 回合：BREAK! 扣 2 顆（電腦剩 1 顆）");
  await p.waitForFunction(() => /BREAK/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "畫面跳「BREAK!」大字"), () => ok(false, "畫面跳「BREAK!」大字"));
  if (shots) await p.screenshot({ path: `${shots}/beat-break.png` });
  ok(!p.errs.length, "整段沒有任何錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 1b. 判定區間：太早按不算、區間亮起來、按下去給評語 ----
{
  const p = await phone(844, 390);
  await p.goto(base + "beat.html"); await p.waitForTimeout(500);
  await p.evaluate(() => __beat.setNoAI(true)); await p.tap("#start");
  await p.waitForFunction(() => __beat.lead <= 0 && __beat.match.phase === "beat" && __beat.match.t > 0.1 && __beat.match.t < __beat.match.openAt - 0.15, null, { timeout: 15000 });
  ok(await p.locator("#tbar").isVisible() && !(await p.locator("#tbar").evaluate(e => e.classList.contains("open"))), "拍子中看得到判定條，區間還沒開");
  ok(await p.locator('#pad .g[data-g="rock"]').evaluate(e => e.classList.contains("shut") && !e.classList.contains("live")), "區間外按鍵是暗的");
  await p.tap('#pad .g[data-g="rock"]');
  ok(await p.evaluate(() => __beat.match.picks[0] === null), "太早按（第二聲「拍」附近、區間開之前）：不算");
  ok(/太早/.test(await p.locator("#tgrade").textContent()), "太早按會跳「太早！」");
  await p.waitForFunction(() => __beat.match.open, null, { timeout: 3000 });
  await p.waitForTimeout(40);
  ok(await p.locator("#tbar").evaluate(e => e.classList.contains("open")) && await p.locator('#pad .g[data-g="rock"]').evaluate(e => e.classList.contains("live")), "區間一開：判定條亮起來、按鍵發亮");
  await p.tap('#pad .g[data-g="rock"]');
  ok(await p.evaluate(() => __beat.match.picks[0] === "rock"), "區間內按：有算到");
  ok(/完美|好|壓線/.test(await p.locator("#tgrade").textContent()) && await p.locator("#ttick.on").count() === 1, "按下去給時機評語，判定條上標出按的位置：" + await p.locator("#tgrade").textContent());
  if (shots) await p.screenshot({ path: `${shots}/beat-window.png` });
  ok(!p.errs.length, "整段沒有任何錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 2. 真的跟電腦打：電腦會出招、拍子一路加速 ----
{
  const p = await phone(844, 390);
  await p.goto(base + "beat.html"); await p.waitForTimeout(500);
  await p.evaluate(() => __beat.setLv("hard")); await p.tap("#start");
  const seen = [];
  for (let r = 0; r < 6; r++) {
    await inBeat(p); seen.push(await p.evaluate(() => __beat.match.interval));
    await p.tap(`#pad .g[data-g="${["rock", "scissors", "paper"][r % 3]}"]`);
    await toShow(p);
    if (await p.evaluate(() => __beat.match.winner !== null)) break;
  }
  ok(await p.evaluate(() => __beat.match.stats.rounds >= 3 && __beat.match.stats.timeouts[1] === 0), "高手電腦每回合都在拍子內出招");
  ok(seen.every((v, i) => !i || v < seen[i - 1]), `拍子每回合都更快（${seen.map(v => Math.round(60 / v)).join("→")} BPM）`);
  ok(!p.errs.length, "沒有錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 2b. 經典版入口：舊規則的選單還在 ----
{
  const p = await phone(844, 390);
  await p.goto(base + "?classic=1"); await p.waitForTimeout(600);
  ok(!(await p.locator("#bm").isVisible()) && await p.locator('#menu [data-go="local2p"]').isVisible(), "?classic=1：直接是經典版選單（舊規則四模式＋訓練場）");
  await p.goto(base + "?room=ZZZZ"); await p.waitForTimeout(500);
  ok(!(await p.locator("#bm").isVisible()), "經典版的邀請連結（?room=）不會被節奏選單擋住");
  await p.context().close();
}

// ---- 2c. 同機雙人：兩組鍵、各按各的 ----
for (const [w, h] of [[390, 844], [844, 390]]) {
  const p = await phone(w, h);
  await p.goto(base + "beat.html?mode=local2p"); await p.waitForTimeout(500);
  ok(!(await p.locator("#lvs").isVisible()) && await p.locator("#twoHelp").isVisible(), `${w}×${h} 同機：沒有難度選擇、有兩人操作說明`);
  await p.tap("#start"); await inBeat(p);
  ok(await p.evaluate(() => document.getElementById("n0").textContent === "P1" && document.getElementById("n1").textContent === "P2"), "HUD 顯示 P1／P2");
  // 兩人同時按（多指）
  const b1 = await p.locator('#pad .g[data-g="scissors"]').boundingBox(), b2 = await p.locator('#pad2 .g[data-g="rock"]').boundingBox();
  const cdp = await p.context().newCDPSession(p);
  const pt = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...pt(b1), id: 0 }, { ...pt(b2), id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ok(await p.evaluate(() => __beat.match.picks.join() === "scissors,rock"), "兩人同時按（兩指）：P1 剪刀、P2 石頭，各算各的");
  ok(await p.evaluate(() => document.querySelector('#pad .g.sel')?.dataset.g === "scissors" && document.querySelector('#pad2 .g.sel')?.dataset.g === "rock"), "兩組鍵各自亮自己選的");
  await toShow(p);
  ok(await p.evaluate(() => __beat.match.last.win === 1), "判定：P2 石頭贏 P1 剪刀");
  await p.waitForFunction(() => /P2 勝/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "畫面跳「P2 勝！」"), () => ok(false, "畫面跳「P2 勝！」"));
  const r = await p.evaluate(() => { const q = s => [...document.querySelectorAll(s + " .g")].map(e => e.getBoundingClientRect()); const all = [...q("#pad"), ...q("#pad2")]; return { big: all.every(g => g.width >= 44 && g.height >= 44), inside: all.every(g => g.left >= 0 && g.top >= 0 && g.right <= innerWidth + 1 && g.bottom <= innerHeight + 1), overlap: all.some((a, i) => all.some((c, j) => i < j && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom)) }; });
  ok(r.big && r.inside && !r.overlap, `${w}×${h} 同機：6 顆鍵都 ≥44px、不重疊、不出畫面`);
  // 鍵盤：P1 A S D、P2 J K L
  await inBeat(p);
  await p.keyboard.press("KeyD"); await p.keyboard.press("KeyK");
  ok(await p.evaluate(() => __beat.match.picks.join() === "paper,scissors"), "鍵盤：D＝P1 布、K＝P2 剪刀");
  ok(!p.errs.length, "沒有錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 2d. 互動教學：4 關打通 ----
{
  const p = await phone(390, 844);
  await p.goto(base + "beat.html?mode=tutorial"); await p.waitForTimeout(500);
  ok(await p.locator("#tutList button").count() === 4, "教學：4 關列表");
  await p.tap("#start"); await inBeat(p);
  ok(await p.locator("#coach").isVisible() && /第 1 關/.test(await p.locator("#cTitle").innerText()), "第 1 關：有教練提示框");
  ok(await p.evaluate(() => __beat.match.C.accel === 1), "前 3 關拍子不加速");
  const playRound = async g => { await inBeat(p); if (g) { for (const x of [].concat(g)) await p.tap(`#pad .g[data-g="${x}"]`); } await toShow(p); };
  await playRound("rock"); await playRound("rock");
  await p.waitForSelector("#lessonCard:not([hidden])", { timeout: 5000 });
  ok(/過關/.test(await p.locator("#lcTitle").innerText()), "第 1 關：用石頭贏 2 次 → 過關");
  await p.tap("#lcNext"); await inBeat(p);
  ok(await p.evaluate(() => __beat.lesson === 1), "進第 2 關");
  await playRound("paper");
  ok(await p.evaluate(() => __beat.prog.changedWins === 0), "第 2 關：沒改招就贏不算數");
  await playRound(["scissors", "paper"]);
  await p.waitForSelector("#lessonCard:not([hidden])", { timeout: 5000 });
  ok(true, "第 2 關：先按剪刀再改布贏 → 過關");
  await p.tap("#lcNext");
  await playRound(null);
  await p.waitForSelector("#lessonCard:not([hidden])", { timeout: 5000 });
  ok(await p.evaluate(() => __beat.lesson === 2 && __beat.prog.timeouts === 1), "第 3 關：故意不出 → 過關");
  await p.tap("#lcNext"); await inBeat(p);
  ok(await p.evaluate(() => __beat.match.C.accel < 1), "第 4 關：拍子會加速");
  for (let k = 0; k < 3; k++) await playRound("scissors");
  await p.waitForSelector("#lessonCard:not([hidden])", { timeout: 6000 });
  ok(/全部過關/.test(await p.locator("#lcTitle").innerText()), "第 4 關：連贏 3 回合 BREAK! → 全部過關");
  ok(!p.errs.length, "教學沒有錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 2e. 線上對戰：兩支手機從建房打到結算 ----
{
  const A = await phone(390, 844), B = await phone(844, 390);
  await A.goto(base + "beat.html?mode=online"); await A.waitForTimeout(400);
  ok(await A.locator("#mkRoom").isVisible() && !(await A.locator("#start").isVisible()), "線上：有「建立房間」、沒有單機開打鈕");
  await A.tap("#mkRoom");
  await A.waitForFunction(() => __beat.lobby?.game === "beat", null, { timeout: 8000 });
  const code = (await A.locator("#lbCode").innerText()).trim(), link = await A.locator("#lbLink").inputValue();
  ok(/^[A-Z2-9]{4}$/.test(code) && link.includes("room=" + code), `建房 ${code}、邀請連結帶房號`);
  await B.goto(link);
  await B.waitForFunction(() => __beat.me === 1 && __beat.lobby?.seats?.[0]?.taken, null, { timeout: 8000 });
  ok(true, "朋友點邀請連結：直接進同一間、坐 1 號");
  await A.waitForFunction(() => __beat.lobby?.seats?.[1]?.taken);
  await A.tap("#lbReady"); await B.tap("#lbReady");
  await A.waitForFunction(() => __beat.lobby?.status === "countdown", null, { timeout: 5000 });
  ok(/秒後開打/.test(await A.locator("#netMsg").innerText()), "兩人都準備：倒數");
  const onlineBeat = q => q.waitForFunction(() => __beat.running && __beat.match?.phase === "beat" && __beat.match.lead <= 0 && __beat.match.open && __beat.match.t < __beat.match.deadline - 0.12, null, { timeout: 15000 });
  await onlineBeat(A); await onlineBeat(B);
  ok(await A.evaluate(() => document.getElementById("n0").textContent === "你") && await B.evaluate(() => document.getElementById("n1").textContent === "你"), "各自的 HUD 把自己標成「你」");
  // 第 1 回合：A 布、B 石頭
  await A.tap('#pad .g[data-g="paper"]'); await B.tap('#pad .g[data-g="rock"]');
  await A.waitForTimeout(150);
  ok(await B.evaluate(() => __beat.match.picks[0] === null) && await A.evaluate(() => __beat.match.picks[1] === null), "藏招：判定前雙方畫面都看不到對手出什麼");
  await A.waitForFunction(() => __beat.match.phase === "show", null, { timeout: 4000 }); await B.waitForFunction(() => __beat.match.phase === "show", null, { timeout: 4000 });
  const ra = await A.evaluate(() => __beat.match.last), rb = await B.evaluate(() => __beat.match.last);
  ok(ra.picks.join() === "paper,rock" && ra.win === 0 && rb.win === 0 && rb.picks.join() === "paper,rock", "判定：兩支手機同時看到「布 贏 石頭」");
  await A.waitForFunction(() => /勝/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "贏的那支跳「勝！」"), () => ok(false, "贏的那支跳「勝！」"));
  await B.waitForFunction(() => /被打中/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "輸的那支跳「被打中！」"), () => ok(false, "輸的那支跳「被打中！」"));
  // 打到結束：A 一直贏（4 顆心：1+1+2）
  for (let k = 0; k < 3; k++) {
    await onlineBeat(A); await onlineBeat(B);
    await A.tap('#pad .g[data-g="paper"]'); await B.tap('#pad .g[data-g="rock"]');
    await A.waitForFunction(() => __beat.match.phase !== "beat", null, { timeout: 4000 });
  }
  await A.waitForSelector("#over:not([hidden])", { timeout: 10000 }); await B.waitForSelector("#over:not([hidden])", { timeout: 10000 });
  ok(/你贏了/.test(await A.locator("#oTitle").innerText()) && /對手贏了/.test(await B.locator("#oTitle").innerText()), "結算：一邊「你贏了」、一邊「對手贏了」");
  // 再來一局
  await A.tap("#again"); await B.tap("#again");
  await onlineBeat(A);
  ok(await A.evaluate(() => __beat.match.round === 1 && __beat.match.hp.join() === "5,5"), "兩人都按「再來一局」：重新開打");
  // 對手離開
  await B.evaluate(() => __beat.sock.leave());
  await A.waitForSelector("#over:not([hidden])", { timeout: 8000 });
  ok(/判你獲勝/.test(await A.locator("#oSub").innerText()), "對手中途離開：判你獲勝");
  ok(!A.errs.length && !B.errs.length, "兩支手機都沒有錯誤 " + [...A.errs, ...B.errs].join(" | "));
  await A.context().close(); await B.context().close();
}

// ---- 2f. 打木樁訓練場＋拼刀（畫面上真的走一遍）----
{
  const p = await phone(844, 390);
  await p.goto(new URL("beat.html?mode=dummy", base).href); await p.waitForTimeout(700);
  ok(await p.locator("#dumBox").isVisible() && await p.locator("#dSpeed button").count() === 4 && await p.locator("#dMode button").count() === 3, "木樁標題：速度 4 種、木樁出招 3 種");
  await p.tap('#dSpeed button[data-v="slow"]'); await p.tap('#dMode button[data-v="tell"]');
  await p.tap("#start"); await inBeat(p);
  ok(await p.evaluate(() => __beat.match.C.hearts === 99 && Math.abs(__beat.match.interval - 0.8) < 1e-9 && __beat.stage.a[1].dummy), "開練：無限血、慢速 0.8 秒一拍、右邊是木樁");
  ok(await p.locator("#coach").isVisible() && await p.locator("#dClash").isVisible(), "有訓練資訊框、有「⚔ 練拼刀」鈕");
  const tell = await p.evaluate(() => __beat.stage.tell?.g);
  ok(["rock", "scissors", "paper"].includes(tell), `木樁先亮招：頭上亮 ${tell}`);
  const beat = { rock: "paper", scissors: "rock", paper: "scissors" };
  await p.waitForFunction(() => __beat.match.t > __beat.match.interval * 1.9, null, { timeout: 5000 });
  await p.tap(`#pad .g[data-g="${beat[tell]}"]`);
  ok(/完美|早|晚/.test(await p.locator("#cTip").textContent()), "按下去就告訴你時機：" + await p.locator("#cTip").textContent());
  await p.waitForFunction(() => __beat.dStat.rounds >= 1, null, { timeout: 5000 });
  ok(await p.evaluate(() => __beat.dStat.wins === 1 && __beat.match.hp[1] === 98), "出剋它的招：命中木樁");
  ok(/回合 1・命中 1/.test(await p.locator("#cGoal").textContent()), "統計有更新：" + await p.locator("#cGoal").textContent());
  // 練拼刀
  await p.tap("#dClash");
  await p.waitForFunction(() => __beat.match.phase === "clash", null, { timeout: 8000 });
  ok(await p.locator("#clashM").textContent() === "⚔ 拼刀中", "按「練拼刀」→ 下一段直接進拼刀，上方顯示拼刀中");
  await p.waitForFunction(() => __beat.match.open, null, { timeout: 3000 });
  // 2027-01 拼刀改成先輸入五招：上面有提示詞＋五格，按一下填一格，輸完才開打
  ok(await p.locator("#seq").isVisible() && /快速輸入五招/.test(await p.locator("#seqHint").textContent()), "拼刀輸入：上方出現提示詞「快速輸入五招」");
  ok(await p.locator("#seqRows b").count() === 5, "拼刀輸入：有五格");
  const seq = ["rock", "scissors", "paper", "rock", "paper"];
  for (let i = 0; i < 5; i++) {
    await p.tap(`#pad .g[data-g="${seq[i]}"]`);
    ok(await p.evaluate(n => __beat.match.clash?.seq[0].length === n + 1 || __beat.match.clash?.stage === "play", i), `第 ${i + 1} 下：填進第 ${i + 1} 格`);
  }
  ok(await p.evaluate(() => __beat.match.clash?.seq[0].join() === "rock,scissors,paper,rock,paper" || __beat.match.clash?.stage === "play"), "五格照按的順序填滿");
  await p.waitForFunction(() => __beat.match.clash?.stage === "play" || __beat.match.phase !== "clash", null, { timeout: 6000 });
  ok(await p.locator("#seq").isHidden(), "輸入完開打：五格收起來");
  await p.waitForFunction(() => __beat.match.phase !== "clash", null, { timeout: 5000 });
  ok(await p.evaluate(() => __beat.match.stats.clashes === 1 && __beat.match.last.clash && __beat.match.last.cuts.length === 5 && __beat.match.last.cuts.map(c => c.picks[0]).join() === "rock,scissors,paper,rock,paper"), "五刀照輸入順序砍完、結算拼刀");
  await p.waitForTimeout(1500);
  ok(!p.errs.length, "整段沒有錯誤 " + p.errs.join(" "));
  await p.close();
}
// ---- 2g. 對電腦：同招兩次自動進拼刀，電腦也會出刀 ----
{
  const p = await phone(390, 844);
  await p.goto(new URL("beat.html?mode=ai", base).href); await p.waitForTimeout(600);
  ok(await p.locator(".clashRule").isVisible(), "標題有寫拼刀規則");
  await p.evaluate(() => __beat.setNoAI(true));
  await p.tap("#start"); await inBeat(p);
  for (const g of ["rock", "paper"]) {
    await p.waitForFunction(() => __beat.match.phase === "beat" && __beat.lead <= 0 && __beat.match.open, null, { timeout: 15000 });
    await p.evaluate(g => { __beat.press(g); __beat.match.pick(1, g); }, g);
    await p.waitForFunction(() => __beat.match.phase === "show", null, { timeout: 4000 });
    if (g === "rock") ok(/同招 1／2/.test(await p.locator("#clashM").textContent()), "同招一次：上方顯示「⚔ 同招 1／2」");
  }
  ok(await p.waitForFunction(() => /下回合拼刀/.test(document.getElementById("msg").textContent), null, { timeout: 2000 }).then(() => true, () => false), "同招兩次：碰撞那一下提示「下回合拼刀」");
  await p.evaluate(() => __beat.setNoAI(false));
  await p.waitForFunction(() => __beat.match.phase === "clash", null, { timeout: 6000 });
  ok(true, "自動進拼刀");
  await p.waitForFunction(() => __beat.match.phase !== "clash", null, { timeout: 12000 });
  const L = await p.evaluate(() => __beat.match.last);
  ok(L.clash && L.cuts.some(c => c.picks[1]), `電腦拼刀有出刀（${L.cuts.map(c => c.picks[1] ?? "-").join(" ")}）`);
  ok(!p.errs.length, "沒有錯誤 " + p.errs.join(" "));
  await p.close();
}

// ---- 2h. 手感評分、墨雷、結算評級 ----
{
  const p = await phone(390, 844);
  await p.goto(new URL("beat.html?mode=ai", base).href); await p.waitForTimeout(600);
  await p.evaluate(() => __beat.setNoAI(true));
  await p.tap("#start"); await inBeat(p);
  ok((await p.locator("#sc0").textContent()).includes("手感 0"), "開打：左上顯示手感分數 0");
  ok(await p.locator("#sc1").textContent() === "", "對電腦：電腦那邊不顯示手感分數");
  // 在「出！」附近按 → 完美／好 → 有分數
  await p.waitForFunction(() => __beat.match.phase === "beat" && __beat.match.t > 2 * __beat.match.interval - 0.03, null, { timeout: 15000 });
  await p.tap('#pad .g[data-g="rock"]');
  await p.evaluate(() => __beat.match.pick(1, "scissors"));
  await p.waitForFunction(() => __beat.match.phase !== "beat", null, { timeout: 5000 });
  const sc = await p.locator("#sc0").textContent();
  ok(/手感 [1-9]/.test(sc), `按在出！附近：手感加分（${sc.trim()}）`);
  // 強制下一擊出墨雷：畫面要跑黑雷、黑白閃，不能出錯
  await p.waitForFunction(() => __beat.match.phase === "beat" && __beat.match.open, null, { timeout: 15000 });
  await p.evaluate(() => { __beat.stage.inkNext = true; __beat.match.pick(0, "paper"); __beat.match.pick(1, "rock"); });
  ok(await p.waitForFunction(() => __beat.stage.glow.some(f => f.kind === "bolt"), null, { timeout: 5000 }).then(() => true, () => false), "墨雷：命中時炸出黑色雷光");
  ok(await p.waitForFunction(() => !!__beat.stage.mono, null, { timeout: 2000 }).then(() => true, () => false), "墨雷：同時黑白閃");
  // 一般（非 K.O.、非墨雷）命中不黑白閃
  await p.waitForFunction(() => __beat.match.phase === "beat" && __beat.match.open, null, { timeout: 15000 });
  await p.evaluate(() => { __beat.stage.inkNext = false; window.__mono = false; __beat.match.pick(0, "rock"); __beat.match.pick(1, "scissors"); });
  let sawMono = false;
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(40); if (await p.evaluate(() => !!__beat.stage.mono && __beat.match.hp[1] > 0)) sawMono = true; }
  ok(!sawMono || await p.evaluate(() => __beat.match.last.ko), "普通命中不黑白閃（黑白閃只留給 K.O.／拼刀決勝／墨雷）");
  // 打到結束：結算有手感評級
  await p.evaluate(() => { __beat.match.hp[1] = 1; });
  await p.waitForFunction(() => __beat.match.phase === "beat" && __beat.match.open, null, { timeout: 15000 });
  await p.evaluate(() => { __beat.match.pick(0, "rock"); __beat.match.pick(1, "scissors"); });
  await p.waitForSelector("#over:not([hidden])", { timeout: 20000 });
  ok(/手感評分[SABC]/.test((await p.locator("#oStats").textContent()).replace(/\s/g, "")), "結算畫面有手感評級（S／A／B／C）");
  ok(!p.errs.length, "沒有錯誤 " + p.errs.join(" "));
  await p.close();
}

// ---- 3. 各種螢幕：標題塞得下、三顆鍵夠大、不出畫面 ----
for (const [w, h] of [[390, 844], [844, 390], [568, 320], [667, 375], [1280, 720]]) {
  const p = await phone(w, h);
  await p.goto(base + "beat.html"); await p.waitForTimeout(500);
  const t = await p.evaluate(() => { const r = document.getElementById("start").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  await p.tap("#start"); await inBeat(p);
  const r = await p.evaluate(() => {
    const gs = [...document.querySelectorAll("#pad .g")].map(e => e.getBoundingClientRect()), cv = document.getElementById("cv").getBoundingClientRect();
    const overlap = gs.some((a, i) => gs.some((q, j) => i < j && a.left < q.right && q.left < a.right && a.top < q.bottom && q.top < a.bottom));
    return { big: gs.every(g => g.width >= 44 && g.height >= 44), inside: gs.every(g => g.left >= 0 && g.right <= innerWidth + 1 && g.bottom <= innerHeight + 1), overlap, cv: cv.width > 200 && cv.bottom <= innerHeight + 1, scroll: document.documentElement.scrollWidth > innerWidth };
  });
  ok(t && r.big && r.inside && !r.overlap && r.cv && !r.scroll && !p.errs.length, `${w}×${h}：開打鈕看得到、三顆鍵 ≥44px 不重疊不出畫面、畫面不橫捲 ${p.errs.join(" ")}`);
  if (shots) await p.screenshot({ path: `${shots}/beat-${w}x${h}.png` });
  await p.context().close();
}

await b.close();
console.log(`\n${fail ? "✗" : "✓"} 節奏對決：${pass} 過、${fail} 沒過`);
process.exit(fail ? 1 : 0);
