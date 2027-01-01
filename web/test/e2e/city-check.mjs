// 《治安不太好》真的在瀏覽器裡從頭玩到結局：四種螢幕、調車（點選／拖曳／改派）、存檔、連線索、指認
//   用法：先 npx wrangler dev，再 node test/e2e/city-check.mjs [網址] [截圖資料夾]
import { createRequire } from "node:module";
import { create, witnesses } from "../../public/city/src/game.js";
import { CASES, FILES, LINKS } from "../../public/city/src/data.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, ""), shots = process.argv[3];
let bad = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const b = await chromium.launch();
await Promise.all([[390, 844], [1280, 800], [320, 568], [844, 390]].map(async ([w, h]) => {
  const tag = `${w}×${h}`, p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900 })).newPage(), errs = [];
  p.setDefaultTimeout(8000);
  p.on("pageerror", e => errs.push(e.message)); p.on("response", r => { if (r.status() >= 400 && r.url().startsWith(base)) errs.push(r.url()); });
  const snap = async n => { if (shots) { await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${w}-${n}.png` }); } };
  const wide = new Set(), look = async n => { const r = await p.evaluate(() => (document.documentElement.scrollWidth > innerWidth ? "page " : "") + [...document.querySelectorAll("dialog[open], dialog[open] *, .pin, .chip, #bar *, #clock *, #orders *")].filter(e => { if (e.closest(".stamp, #city.near #pins")) return false; const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).map(e => e.className || e.tagName).slice(0, 3)); if (r) wide.add(`${n}:${r}`); };
  // 用 DOM 點，時間在跑、圖釘在跳也點得準；真的滑鼠和觸控另外驗
  const click = q => p.evaluate(q => { const e = document.querySelector(q); e?.click(); return !!e; }, q), has = q => p.evaluate(q => !!document.querySelector(q), q);
  await p.goto(base + "/city/?turbo=10"); await p.waitForTimeout(400); await snap("0-title"); await look("title");
  await p.click("[data-act=new]"); await look("memo"); await p.click("dialog .main"); await snap("2-day"); await look("day");
  // 真的滑鼠：點人 → 點案件；拖曳 → 路上；改派 → 總部
  await p.click(".chip[data-id=fang]"); await p.click(".chip[data-id=man]"); await look("orders"); await p.locator(".pin[data-id=scam]").click({ force: true });
  ok((await p.textContent("#radio")).includes("保證獲利老師"), `${tag}：選兩個人點案件就出發`);
  await p.locator(".chip[data-id=tuo]").scrollIntoViewIfNeeded(); const m = await p.locator("#pins").boundingBox(), c = await p.locator(".chip[data-id=tuo]").boundingBox();
  await p.mouse.move(c.x + 20, c.y + 20); await p.mouse.down(); await p.mouse.move(c.x + 30, c.y - 20, { steps: 3 }); await p.mouse.move(m.x + m.width * .82, m.y + m.height * .6, { steps: 4 }); await snap("3-drag"); await p.mouse.up();
  ok((await p.textContent("#radio")).includes("阿拓去"), `${tag}：把人拖到馬路上會去站崗`);
  await p.click("#clock [data-id='1']"); await p.waitForTimeout(260); await p.click("#clock [data-id='0']"); await snap("4-moving");
  ok(await p.locator(".unit:visible").count() === 3, `${tag}：三台車都在地圖上`);
  await click(".chip[data-id=tuo]"); await click(".hq"); ok((await p.textContent("#radio")).includes("阿拓回總部"), `${tag}：半路叫得回來`);
  // 微觀世界：找路人、看卡片、鏡頭跟著拉近，再拉回全城
  await p.click("[data-act=walk]"); await p.waitForTimeout(900); await snap("w-person"); await look("who"); const near = (await p.locator("#pins").boundingBox()).width;
  ok(near > m.width * 1.8 && /歲/.test(await p.textContent("#who")) && /現在/.test(await p.textContent("#who .now")), `${tag}：看路人會拉近並寫他在幹嘛`);
  const pb = await p.locator("#pins").boundingBox(), cb = await p.locator("#city").boundingBox(); await p.mouse.move(cb.x + cb.width * .15, cb.y + cb.height * .85); await p.mouse.down(); await p.mouse.move(cb.x + cb.width * .15 + 60, cb.y + cb.height * .85 - 30, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200);
  const pc = await p.locator("#pins").boundingBox(); ok(Math.abs(pc.x - pb.x) + Math.abs(pc.y - pb.y) > 20, `${tag}：拉近後可以拖地圖`);
  await p.click("#who button"); for (let i = 0; i < 5; i++) await click("[data-act=zout]"); await p.waitForTimeout(700); ok(Math.abs((await p.locator("#pins").boundingBox()).width - m.width) < 6, `${tag}：拉遠回到全城`);
  // 目擊者：警員在現場 → 圖釘有「證」→ 對照作息，相信說實話的那個
  await p.waitForSelector('.pin[data-id=scam][data-tip="證"]', { state: "attached" }); await click(".pin[data-id=scam]"); await click("dialog [data-act=ask]"); await look("ask"); await snap("y-ask");
  const good = witnesses(create(0), "scam").find(w => w.honest).who; ok(await p.locator("dialog .wit").count() === 2, `${tag}：兩個目擊者說法不同`); await click(`dialog [data-act=believe][data-how="${good}"]`); ok((await p.textContent("dialog .stamp")) === "證詞屬實", `${tag}：抓對唬爛的人`); await look("told"); await click("dialog .main");
  await click(".pin[data-id=fire]"); await snap("5-sheet"); await look("sheet"); await click("dialog [data-act=burySheet]"); await look("bury"); await click("dialog [data-act=job]"); await click("dialog [data-act=close]");

  const main = id => { const c = CASES.find(c => c.id === id); return c && FILES[c.file].main; };
  const assign = async () => {
    const list = await p.evaluate(() => [...document.querySelectorAll(".pin")].map(e => ({ id: e.dataset.id, inc: e.classList.contains("incident"), re: e.classList.contains("reopen"), alone: e.classList.contains("alone") })));
    list.sort((a, b) => b.inc - a.inc || !!main(b.id) - !!main(a.id));
    for (const j of list) if (j.alone) {
      await click(`.pin[data-id=${j.id}]`);
      if (!j.inc && !j.re && !main(j.id)) await click("dialog [data-how=quick]");
      if (await has("dialog [data-act=auto]") && !await p.evaluate(() => document.querySelector("dialog .warn").textContent)) await click("dialog [data-act=auto]"); else await click("dialog [data-act=close]");
    }
    // 累的人回總部
    const tired = await p.evaluate(() => [...document.querySelectorAll(".chip.patrol")].filter(e => parseFloat(e.lastChild.style.getPropertyValue("--v")) < 45).map(e => e.dataset.id));
    for (const id of tired) await click(`.chip[data-id=${id}]`); if (tired.length) await click("[data-act=recall]");
  };
  for (let d = 1; d <= 7; d++) {
    if (d > 1) { await click("#desk [data-act=tab][data-id=files]"); if (d === 3) { await look("cold"); await snap("6-files"); } for (const c of CASES) if (main(c.id) && await has(`#desk [data-act=cold][data-id=${c.id}]`)) { await click(`#desk [data-act=cold][data-id=${c.id}]`); await click("dialog [data-act=close]"); await click("#desk [data-act=tab][data-id=files]"); } await click("#desk [data-act=tab][data-id=cases]"); }
    for (let n = 0; n < 90; n++) {
      if (await p.evaluate(() => document.body.classList.contains("night"))) break;
      if (await has("dialog[open]")) { if (await has("dialog .file")) { await look("result"); await snap("7-result"); } await click("dialog .main"); continue; }
      await click("#clock [data-id='0']"); await assign(); if (n === 6) await look("busy"); if (n === 6 && d === 4) await snap("8-busy");
      if (d === 4 && n === 7) { const t = await p.textContent("#clock strong"); await p.reload(); await click("[data-act=resume]"); ok(await p.textContent("#clock strong") === t, `${tag}：重新整理接得回同一分鐘`); }
      await click("#clock [data-id='3']"); await p.waitForTimeout(260);
    }
    if (d === 2) { await click("dialog [data-act=close]"); await click("[data-act=school]"); await look("school"); await click("dialog [data-act=school][data-id=tuo]"); await look("learn"); await snap("c-school"); await click("dialog [data-act=learn][data-how=talk]"); ok((await p.textContent(".chip[data-id=tuo] mark")) === "機・口", `${tag}：進修學會第二專長`); }
    await look("report"); if (d === 3) await snap("9-report"); await click("dialog [data-act=close]");
    const have = await p.locator("#desk .file").evaluateAll(l => l.map(e => e.dataset.id));
    if (d === 2 && have.length > 1) { await click("#desk [data-id=donate]"); await click("#desk .file:not([data-id=donate])"); ok((await p.textContent("#flash")).length > 0, `${tag}：連錯會說對不起來`); }
    for (const l of LINKS) if (l.pair.every(f => have.includes(f)) && !(await p.locator("#desk .found b").allTextContents()).includes(l.title)) { for (const f of l.pair) await click(`#desk .file[data-id=${f}]`); await click("dialog [data-act=close]"); }
    if (d < 7) { await click("#foot [data-act=next]"); await click("dialog .main"); }
  }
  await p.evaluate(() => scrollTo(0, 9999)); await click("#foot [data-act=accuse]"); await look("accuse"); await click("[data-act=blame][data-id=wei]"); await look("ambush"); await click("dialog [data-act=close]");
  // 圍捕：真的滑鼠點馬路埋伏。先故意擺爛讓他跑，再重新圍捕一次
  const spot = async (ids, x, y) => { for (const i of ids) await click(`.chip[data-id=${i}]`); await p.evaluate(([x, y]) => { const r = document.getElementById("pins").getBoundingClientRect(); document.getElementById("map").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width * (140 + x - y) / 280, clientY: r.top + r.height * (170 + (x + y) * 2) / 750 })); }, [x, y]); };
  const hide = async () => { await spot(["man", "gu"], 66, 36); await spot(["fang", "mai"], 36, 66); await spot(["tuo"], 96, 66); await spot(["rock"], 66, 96); };
  await p.waitForTimeout(150); ok(await p.evaluate(() => { const r = document.querySelector("[data-act=launch]").getBoundingClientRect(); return r.top >= 40 && r.bottom <= innerHeight; }), `${tag}：進圍捕時看得到地圖和發動按鈕`);
  await hide(); await look("hide"); await snap("d-hide"); await click("[data-act=launch]"); await click("#clock [data-id='3']");
  await p.waitForFunction(() => document.querySelector("dialog[open] h2")?.textContent === "只差一個路口"); ok(true, `${tag}：埋伏完不管他，會被他跑掉`); await look("escape");
  await click("dialog [data-act=retry]"); await click("dialog [data-act=close]"); await hide(); await click("[data-act=launch]"); await click("#clock [data-id='0']");
  for (let n = 0; n < 120 && !await has("dialog[open]"); n++) {
    const q = await p.evaluate(() => { const num = (e, v) => parseFloat(e.style.getPropertyValue(v)); const e = document.querySelector(".exit.next"); return { ex: num(e, "--x"), ey: num(e, "--y"), u: [...document.querySelectorAll(".unit")].map(e => ({ id: e.dataset.id, x: num(e, "--x"), y: num(e, "--y") })) }; });
    q.u.sort((a, b) => Math.hypot(a.x - q.ex, a.y - q.ey) - Math.hypot(b.x - q.ex, b.y - q.ey));
    const [x, y] = [[66, 4], [4, 66], [128, 66], [66, 128]][await p.evaluate(() => +document.querySelector(".exit.next").dataset.i)];
    await spot(q.u.slice(0, 3).map(u => u.id), 66 + (x - 66) * .72, 66 + (y - 66) * .72); for (const u of q.u.slice(3)) await click(`.chip[data-id=${u.id}]`); await click(".boss");
    if (n === 4) { await look("chase"); await snap("e-chase"); }
    await click("#clock [data-id='1']"); await p.waitForTimeout(220); await click("#clock [data-id='0']");
  }
  await p.waitForSelector("dialog[open]"); await look("end"); await snap("b-end");
  const end = await p.textContent("dialog h2"); ok(end === "天亮了", `${tag}：玩到結局「${end}」 ${(await p.textContent("dialog table")).replace(/\s+/g, " ")}`);
  await p.keyboard.press("Escape"); ok(await p.locator("dialog[open]").count() === 1, `${tag}：結局按 Esc 不會卡住`);
  await click("dialog [data-act=new]"); ok((await p.textContent("#meters")).includes("第 1") && await p.evaluate(() => JSON.parse(localStorage.getItem("city-save")).culprit) === "bai", `${tag}：重新上任，老K換人了`);
  ok(!wide.size && !errs.length, `${tag}：沒有超出畫面、沒有錯誤 ${[...wide]} ${errs}`);
  await p.context().close();
}).map(p => p.catch(e => ok(false, `中斷：${e.message.slice(0, 400)}`))));
await b.close();
console.log(bad ? `有 ${bad} 項沒過` : "全部通過"); process.exit(bad ? 1 : 0);
