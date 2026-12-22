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
    for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1280, 860]]) {
      const p = await open({ viewport: { width: w, height: h } });
      await p.goto(base + "/", { waitUntil: "load" });
      const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, imgs: [...document.querySelectorAll("#gates canvas")].filter(c => !c.getContext("2d").getImageData(60, 52, 1, 1).data[3]).length, gates: document.querySelectorAll("#gates li").length }));
      ok(r.over <= 0 && !r.imgs && r.gates === GAMES.length && !p.errs.length, `${w}×${h}：${r.gates} 扇門、每座島都有畫出來、不橫向捲動、沒有錯誤 ${p.errs}`);
      await p.context().close();
    }
  })(),
  ...GAMES.filter(g => g.href).map(async g => {
    const p = await open();
    await p.goto(base + "/"); await p.click(`#gate-${g.id}`);
    await p.waitForURL(base + g.href);
    ok((await p.title()) !== "蟲洞遊樂場", `「${g.name}」跳得進去 → ${at(p)}（${await p.title()}）`);
    await p.goBack(); await p.waitForSelector("#gates li");
    ok(at(p) === "/" && !(await p.evaluate(() => !document.getElementById("warp").hidden)), `「${g.name}」按上一頁回得來，轉場有收掉`);
    // 梭了啦先回橋牌封面，其他遊戲一進去就要看得到、點得到回大廳的連結
    await p.goto(base + g.href);
    if (g.id === "shuo") await p.click("#shuoBack");
    await p.locator('a[href="/"]:visible').first().click({ timeout: 8000 });
    await p.waitForSelector("#gates li");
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
    await p.goto(base + "/"); await p.focus("#gate-bridge"); await p.keyboard.press("Enter"); await p.waitForURL(base + "/bridge/");
    ok(true, "減少動態＋鍵盤 Enter：直接進門");
    await p.click("#goHub"); await p.waitForSelector("#gates li");
    ok(at(p) === "/", "橋牌封面的「‹ 蟲洞遊樂場」回得來");
  })(),
]);
await b.close();
console.log(bad ? `${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
