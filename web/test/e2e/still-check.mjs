// 《還是你嗎》四種螢幕從頭玩到結果。用法：node test/e2e/still-check.mjs <網址> [截圖資料夾]
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, ""), shots = process.argv[3]; let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const b = await chromium.launch(), PLANS = [[390, 844, "both", () => "yes", 1], [320, 568, "ask", d => d < 4 ? "yes" : "no", 0], [1280, 800, "ask", () => "unsure", 1], [844, 390, "old", d => ["yes", "unsure", "no"][d % 3], 0]];
await Promise.all(PLANS.map(async ([w, h, home, ans, told]) => {
  const tag = `${w}×${h}`, p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 900 }), errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error" && !/Failed to load|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.emulateMedia({ reducedMotion: "reduce" }); await p.goto(base + "/still/"); await p.waitForSelector("[data-act=fresh]");
  const snap = n => shots && p.screenshot({ path: `${shots}/still-${w}-${n}.png` }), act = (a, arg) => p.click(`#text [data-act=${a}]${arg === undefined ? "" : `[data-arg="${arg}"]`}`), text = () => p.textContent("#text");
  const fits = async n => { const r = await p.evaluate(() => { const t = document.getElementById("text").getBoundingClientRect(), wide = [...document.querySelectorAll("#text *, #bar *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest("svg") && (q.left < -1 || q.right > innerWidth + 1); }).length, small = [...document.querySelectorAll("button")].filter(e => e.offsetParent && e.offsetHeight < 43).length; return { over: document.documentElement.scrollWidth - innerWidth, wide, small, th: t.height }; }); ok(r.over <= 0 && !r.wide && !r.small && r.th > 120, `${tag}：${n} 沒有超出畫面、按鈕夠大 ${JSON.stringify(r)}`); };
  await snap("0-title"); await fits("標題"); await act("fresh"); await p.fill("#nm", "阿豆"); await p.click("#nameform button"); await act("marked"); ok(await p.locator("#pad").count() === 1, `${tag}：沒畫記號不會跳過`);
  await p.locator("#pad").scrollIntoViewIfNeeded(); const r = await p.locator("#pad").boundingBox(); await p.mouse.move(r.x + r.width * .2, r.y + r.height * .3); await p.mouse.down(); for (const [x, y] of [[.5, .15], [.8, .3], [.65, .6], [.35, .8], [.2, .5], [.5, .4]]) await p.mouse.move(r.x + r.width * x, r.y + r.height * y, { steps: 6 }); await p.mouse.up(); await snap("1-mark"); await act("marked");
  await snap("2-memory"); await act("set", "memory:0"); await act("set", "fear:1"); await act("set", "habit:2"); await act("go");
  for (let d = 0; d < 9; d++) {
    if (d === 0 || d === 5) { await snap(`3-choose${d}`); await fits(`第 ${d + 1} 天`); }
    if (d === 3 && home === "old") await act("sleep"); else { await p.click("#text [data-act=part]"); if (d === 0) await snap("4-sub"); await p.click(`#text [data-act=sub][data-arg="${d % 2}"]`); }
    if (d === 1 || d === 8) await snap(`5-after${d}`); await act("go"); if (d % 3 === 0) await snap(`6-scene${d}`); await act("reply", told); await act("go"); if (d === 0) await snap("7-night"); await act("answer", ans(d)); if (d === 4) { await p.reload(); await p.click("[data-act=resume]"); ok(/你在日記寫下/.test(await text()), `${tag}：重新整理可以接著玩`); }
    if (d === 8) { await snap("8-echo"); await p.click("#book"); await p.waitForSelector("#diary[open]"); ok(!(await p.textContent("#diary")).includes("手電筒"), `${tag}：日記第一頁被改寫了`); await snap("9-book"); await p.click("#diary button"); } await act("tomorrow");
  }
  await act("go"); await snap("a-meet"); await act("go"); await snap("b-proof"); ok((await text()).includes("手電筒"), `${tag}：另一個你記得原本的事`); await act("go"); await act("say", "who"); await act("go"); await snap("c-door"); await act("home", home); await snap("d-end");
  await act("go"); await act("circle"); await act("marked2"); await snap("e-result"); await fits("結果"); const want = { both: "河", ask: null, old: null }[home]; ok(await p.locator(".path li").count() === 9 && (!want || (await p.textContent("h1")).includes(want)), `${tag}：結果「${await p.textContent("h1")}」`);
  await p.evaluate(() => { const t = document.getElementById("text"); t.scrollTop = t.scrollHeight; }); await snap("f-result2"); ok(await p.locator("#home").getAttribute("href") !== null && !errs.length, `${tag}：沒有錯誤 ${errs}`); await p.close();
}));
await b.close(); console.log(bad ? `有 ${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
