// 拳刃交鋒・節奏對決 瀏覽器驗收
//   用法：node test/e2e/fist-beat.mjs [網址，預設 http://127.0.0.1:8790/fist/] [截圖資料夾]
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
const inBeat = p => p.waitForFunction(() => __beat.lead <= 0 && __beat.match?.phase === "beat" && __beat.match.t > 0.02, null, { timeout: 8000 });
const toShow = p => p.waitForFunction(() => __beat.match.phase === "show", null, { timeout: 8000 });

// ---- 1. 入口與主流程（橫拿 844×390）----
{
  const p = await phone(844, 390);
  await p.goto(base); await p.waitForTimeout(500);
  ok(await p.locator("#beatLink").isVisible(), "拳刃交鋒主選單有「節奏對決」入口");
  await p.locator("#beatLink").click(); await p.waitForURL(/\/beat(\.html)?(\?|$)/); await p.waitForTimeout(700);   // 正式站會把 beat.html 轉成 /fist/beat
  ok(await p.locator("#title").isVisible() && await p.locator("#start").isVisible(), "進得去，看到標題與「開打！」");
  await p.evaluate(() => __beat.setNoAI(true));
  await p.tap("#start"); await inBeat(p);
  ok(await p.evaluate(() => __beat.match.round === 1 && __beat.match.hp.join() === "5,5"), "開打：第 1 回合、兩邊各 5 顆心");

  // 按下瞬間就登記（不用等放開）
  await p.evaluate(() => __beat.match.pick(1, "scissors"));
  const box = await p.locator('.g[data-g="rock"]').boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  ok(await p.evaluate(() => __beat.match.picks[0] === "rock"), "點 ✊：按下當下就登記石頭");
  ok(await p.locator('.g[data-g="rock"]').evaluate(e => e.classList.contains("sel")), "選到的鍵會亮起來");
  await p.tap('.g[data-g="paper"]');
  ok(await p.evaluate(() => __beat.match.picks[0] === "paper"), "拍子內可以改招，最後按的算數");
  await p.tap('.g[data-g="rock"]');
  await toShow(p);
  ok(await p.evaluate(() => __beat.match.last.win === 0), "第三拍判定：石頭贏剪刀");
  await p.waitForTimeout(500);
  ok(await p.evaluate(() => __beat.match.hp[1] === 4) && (await p.locator("#h1 i.gone").count()) === 1, "電腦扣 1 顆心，HUD 同步");
  ok(await p.locator('.g[data-g="rock"]').evaluate(e => e.classList.contains("shut")), "判定後三顆鍵變暗（這回合不能再按）");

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
    await p.evaluate(() => __beat.match.pick(1, "rock")); await p.tap('.g[data-g="paper"]'); await toShow(p);
  }
  await p.waitForFunction(() => /勝/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "一般勝利跳「勝！」"), () => ok(false, "一般勝利跳「勝！」"));
  await inBeat(p);
  ok(/下一擊 BREAK/.test(await p.locator("#s0").innerText()), "2 連勝：HUD 提示「下一擊 BREAK!」");
  await p.evaluate(() => __beat.match.pick(1, "rock")); await p.tap('.g[data-g="paper"]'); await toShow(p);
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
    await p.evaluate(() => __beat.match.pick(1, "scissors")); await p.tap('.g[data-g="rock"]'); await toShow(p);
  }
  ok(await p.evaluate(() => __beat.match.last.brk && !__beat.match.last.ko && __beat.match.hp[1] === 1), "新局連贏 3 回合：BREAK! 扣 2 顆（電腦剩 1 顆）");
  await p.waitForFunction(() => /BREAK/.test(document.getElementById("msg").textContent), null, { timeout: 3000 }).then(() => ok(true, "畫面跳「BREAK!」大字"), () => ok(false, "畫面跳「BREAK!」大字"));
  if (shots) await p.screenshot({ path: `${shots}/beat-break.png` });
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
    await p.tap(`.g[data-g="${["rock", "scissors", "paper"][r % 3]}"]`);
    await toShow(p);
    if (await p.evaluate(() => __beat.match.winner !== null)) break;
  }
  ok(await p.evaluate(() => __beat.match.stats.rounds >= 3 && __beat.match.stats.timeouts[1] === 0), "高手電腦每回合都在拍子內出招");
  ok(seen.every((v, i) => !i || v < seen[i - 1]), `拍子每回合都更快（${seen.map(v => Math.round(60 / v)).join("→")} BPM）`);
  ok(!p.errs.length, "沒有錯誤 " + p.errs.join(" | "));
  await p.context().close();
}

// ---- 3. 各種螢幕：標題塞得下、三顆鍵夠大、不出畫面 ----
for (const [w, h] of [[390, 844], [844, 390], [568, 320], [667, 375], [1280, 720]]) {
  const p = await phone(w, h);
  await p.goto(base + "beat.html"); await p.waitForTimeout(500);
  const t = await p.evaluate(() => { const r = document.getElementById("start").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  await p.tap("#start"); await inBeat(p);
  const r = await p.evaluate(() => {
    const gs = [...document.querySelectorAll(".g")].map(e => e.getBoundingClientRect()), cv = document.getElementById("cv").getBoundingClientRect();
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
