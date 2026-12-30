// 《治安不太好》真的在瀏覽器裡從頭玩到結局：手機／電腦排版、存檔、連線索、指認
//   用法：先 npx wrangler dev，再 node test/e2e/city-check.mjs [網址] [截圖資料夾]
import { createRequire } from "node:module";
import { CASES, FILES, LINKS } from "../../public/city/src/data.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, ""), shots = process.argv[3];
let bad = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const b = await chromium.launch();
for (const [w, h] of [[390, 844], [1280, 800], [320, 568], [844, 390]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("response", r => { if (r.status() >= 400 && r.url().startsWith(base)) errs.push(r.url()); });
  const snap = async n => { if (shots) { await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${w}-${n}.png` }); } };
  const wide = new Set(); const look = async n => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("dialog[open], dialog[open] *, .pin, #bar *")].some(e => { if (e.closest(".stamp")) return false; const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }))) wide.add(n); };
  const tap = async q => { await p.locator(q).first().click(); };
  await p.goto(base + "/city/"); await p.waitForTimeout(400); await snap("0-title"); await look("title");
  await tap("[data-act=new]"); await snap("1-memo"); await look("memo"); await tap("dialog .main"); await snap("2-day");
  for (let d = 1; d <= 7; d++) {
    for (const c of CASES.filter(c => c.day === d && FILES[c.file].main)) {
      await tap(`#desk [data-act=case][data-id=${c.id}]`); await look("case"); if (c.id === "scam") await snap("3-case");
      await tap("[data-how=deep]");
      const pros = p.locator(`dialog .cop:not(:disabled):has(mark.${c.skill})`);
      if (await pros.count()) { await pros.first().click(); const rest = p.locator("dialog .cop:not(:disabled):not(.on)"); if (await rest.count()) { await rest.last().click(); await look("crew"); if (c.id === "scam") await snap("4-crew"); await tap("[data-act=go]"); if (c.id === "scam") await snap("5-result"); await look("result"); } }
      await tap("dialog [data-act=close]");
    }
    // 之前沒拿到的主線證物，派對的人去重啟
    await tap("#desk [data-act=tab][data-id=files]");
    for (const c of CASES.filter(c => FILES[c.file].main)) {
      const cold = p.locator(`#desk [data-act=cold][data-id=${c.id}]`); if (!await cold.count()) continue;
      await cold.click(); const pro = p.locator(`dialog .cop:not(:disabled):has(mark.${c.skill})`);
      if (await pro.count()) { await pro.first().click(); await tap("[data-act=go]"); }
      await tap("dialog [data-act=close]");
    }
    await tap("#desk [data-act=tab][data-id=cases]");
    // 不夠人的時候，剩下的速速結案
    for (;;) {
      const c = p.locator("#desk [data-act=case]").first(); if (!await c.count()) break;
      await c.click(); await tap("[data-how=quick]"); const f = p.locator("dialog .cop:not(:disabled)");
      if (!await f.count()) { await tap("dialog [data-act=close]"); break; }
      await f.first().click(); await tap("[data-act=go]"); await tap("dialog [data-act=close]");
    }
    if (d === 2) { await tap("#desk [data-act=tab][data-id=files]"); await look("cold"); await snap("6-files"); }
    await tap("#foot [data-act=end]"); if (await p.locator("dialog [data-act=end]").count()) await tap("dialog [data-act=end]");
    await look("report"); if (d === 3) await snap("7-report"); await tap("dialog [data-act=close]"); if (d === 3) await snap("8-night");
    const have = await p.locator("#desk .file").evaluateAll(l => l.map(e => e.dataset.id));
    if (d === 2) { await tap(`#desk [data-id=donate]`); await tap(`#desk .file:not([data-id=donate])`); ok((await p.textContent("#flash")).length > 0, `${w}×${h}：連錯會說對不起來`); }
    for (const l of LINKS) if (l.pair.every(f => have.includes(f)) && !(await p.locator("#desk .found b").allTextContents()).includes(l.title)) { for (const f of l.pair) await tap(`#desk .file[data-id=${f}]`); if (l.id === "seal") await snap("9-link"); await tap("dialog [data-act=close]"); }
    if (d === 4) { const before = await p.textContent("#meters"); await p.reload(); await tap("[data-act=resume]"); ok(await p.textContent("#meters") === before, `${w}×${h}：重新整理接得回同一局`); }
    if (d < 7) { await tap("#foot [data-act=next]"); await tap("dialog .main"); }
  }
  await tap("#foot [data-act=accuse]"); await look("accuse"); await snap("a-accuse"); await tap("[data-act=blame][data-id=wei]"); await look("end"); await snap("b-end");
  const end = await p.textContent("dialog h2"); ok(end === "天亮了", `${w}×${h}：玩到結局「${end}」`);
  await p.keyboard.press("Escape"); ok(await p.locator("dialog[open]").count() === 1, `${w}×${h}：結局按 Esc 不會卡住`);
  await tap("dialog [data-act=new]"); ok((await p.textContent("#meters")).includes("第 1"), `${w}×${h}：可以重新上任`);
  ok(!wide.size && !errs.length, `${w}×${h}：沒有超出畫面、沒有錯誤 ${[...wide]} ${errs}`);
  await p.context().close();
}
await b.close();
console.log(bad ? `有 ${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
