// 蟲洞遊樂場（首頁）驗收：每扇門都通、島都有畫出來、舊網址會轉到 /bridge/、跳進門與上一頁、減少動態、不會橫向捲動
//   用法：先 npx wrangler dev，再 node test/e2e/hub-check.mjs [http://127.0.0.1:8787]
import { createRequire } from "node:module";
import { GAMES } from "../../public/hub/games.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
let bad = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const b = await chromium.launch();
const open = async (opt = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, ...opt }); const p = await c.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); return p; };
const at = p => { const u = new URL(p.url()); return u.pathname + u.search; };

await Promise.all([
  (async () => {
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1280, 800], [844, 390]]) {
      const p = await open({ viewport: { width: w, height: h } });
      await p.goto(base + "/"); await p.waitForTimeout(700);
      const r = await p.evaluate(() => {
        const out = id => { const b = document.getElementById(id).getBoundingClientRect(); return b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1; };
        return { over: document.documentElement.scrollWidth - innerWidth, out: ["logo", "name", "prev", "enter", "next"].filter(out), blank: [...document.querySelectorAll(".gate > canvas:nth-of-type(2)")].filter(c => !c.getContext("2d").getImageData(60, 8, 1, 1).data[3]).length, gates: document.querySelectorAll(".gate").length };
      });
      ok(r.over <= 0 && !r.out.length && !r.blank && r.gates === GAMES.length && !p.errs.length, `${w}×${h}：${r.gates} 座島都有畫出來、按鈕和標題都在畫面內、沒有錯誤 ${r.out} ${p.errs}`);
      const dock = await p.evaluate(() => [...document.querySelectorAll("#dock button")].filter(b => { const q = b.getBoundingClientRect(); return q.left < -1 || q.right > innerWidth + 1; }).length + (document.getElementById("dock").scrollWidth > document.getElementById("dock").clientWidth ? 1 : 0));
      ok(!dock, `${w}×${h}：下面那排小門全部看得到，不用捲`);
      await p.context().close();
    }
  })(),
  // 滑動：拖過去、甩、方向鍵、按鈕、點旁邊的島、還沒開的門
  (async () => {
    const p = await open({ viewport: { width: 390, height: 844 } });
    await p.goto(base + "/"); await p.waitForTimeout(500);
    const title = () => p.textContent("#title"), b = await p.locator("#stage").boundingBox(), y = b.y + b.height / 2;
    const swipe = async (from, to) => { await p.mouse.move(from, y); await p.mouse.down(); await p.mouse.move((from + to) / 2, y, { steps: 5 }); await p.mouse.move(to, y, { steps: 5 }); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(700); };
    const n = GAMES.map(g => g.name);
    await swipe(300, 110); ok(await title() === n[1] && at(p) === "/", `往左拖 → ${await title()}（沒有誤觸進門）`);
    await swipe(110, 300); ok(await title() === n[0], `往右拖 → ${await title()}`);
    await p.keyboard.press("ArrowLeft"); ok(await title() === n.at(-1), `方向鍵左：從第一扇繞到最後一扇（${await title()}）`);
    await p.waitForTimeout(900); await p.mouse.click(195, y); await p.waitForTimeout(700);
    ok(at(p) === "/" && await p.getAttribute("#enter", "href") === null, "還沒開的門點不進去");
    await p.click("#next"); ok(await title() === n[0], "下一扇按鈕");
    await p.waitForTimeout(900); await p.mouse.click(375, y); ok(await title() === n[1], "點旁邊露出來的島會滑過去");
    await p.waitForTimeout(900); await p.mouse.click(195, y); await p.waitForURL(base + GAMES[1].href); ok(true, "點中間的島進門");
    await p.goBack(); await p.waitForFunction(t => document.getElementById("title").textContent === t, n[1]); ok(true, "上一頁回來停在同一座島");
    ok(!p.errs.length, `滑動過程沒有錯誤 ${p.errs}`);
  })(),
  ...GAMES.filter(g => g.href).map(async g => {
    const p = await open();
    await p.goto(base + "/"); await p.click(`#pick-${g.id}`); await p.waitForFunction(h => document.getElementById("enter").getAttribute("href") === h, g.href); await p.click("#enter");
    await p.waitForURL(base + g.href);
    ok((await p.title()) !== "蟲洞遊樂場", `「${g.name}」跳得進去 → ${at(p)}（${await p.title()}）`);
    await p.goBack(); await p.waitForSelector("#logo canvas");
    const clear = await p.waitForFunction(() => !document.body.classList.contains("dive") && +getComputedStyle(document.getElementById("veil")).opacity === 0 && !document.getElementById("scene").getAnimations().length, null, { timeout: 3000 }).then(() => true, () => false);
    ok(at(p) === "/" && clear, `「${g.name}」按上一頁回得來，轉場有收掉`);
    // 梭了啦先回橋牌封面，其他遊戲一進去就要看得到、點得到回大廳的連結
    await p.goto(base + g.href);
    if (g.id === "shuo") await p.click("#shuoBack");
    await p.locator('a[href="/"]:visible').first().click({ timeout: 8000 });
    await p.waitForSelector("#logo canvas");
    ok(at(p) === "/", `「${g.name}」裡面點得到回大廳`);
    await p.context().close();
  }),
  (async () => {
    const p = await open();
    for (const [q, sel] of [["?room=ABCDEF", "#online:not([hidden])"], ["?solo=new", "#hand .card"], ["?play=shuo", "#shuo:not([hidden])"]]) {
      await p.goto(base + "/" + q); await p.waitForSelector(sel);
      ok(new URL(p.url()).pathname === "/bridge/", `舊網址 /${q} → ${at(p)}`);
    }
  })(),
  (async () => {
    const p = await open({ reducedMotion: "reduce" });
    await p.goto(base + "/"); await p.focus("#pick-bridge"); await p.keyboard.press("Enter"); await p.focus("#enter"); await p.keyboard.press("Enter"); await p.waitForURL(base + "/bridge/");
    ok(true, "減少動態＋鍵盤 Enter：直接進門");
    await p.click("#goHub"); await p.waitForSelector("#logo canvas");
    ok(at(p) === "/", "橋牌封面的「‹ 蟲洞遊樂場」回得來");
  })(),
]);
await b.close();
console.log(bad ? `${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
