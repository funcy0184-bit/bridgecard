// 《治安不太好》畫面：所有狀態在 game.js，這裡只負責畫和按
import { CHATTER, DISTRICTS, ENDINGS, FILES, LINKS, MEMOS, OFFICERS, SKILLS, SUSPECTS } from "./data.js";
import * as G from "./game.js";
import { CENTER, drawCity, face, paintCity } from "./art.js";

const $ = id => document.getElementById(id), KEY = "city-save", R = G.RULES;
const dlg = $("dlg"), calm = matchMedia("(prefers-reduced-motion: reduce)");
let store; try { store = localStorage; } catch { /* 無痕模式：不存檔照樣能玩 */ }
const read = k => { try { return JSON.parse(store?.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { store?.setItem(k, JSON.stringify(v)); } catch { /* 滿了就算了 */ } };

let s = null, tab = "cases", picked = [], order = null, flash = "", muted = read("city-mute") === true;
const saved = read(KEY); let resume = null;
try { if (G.valid(saved)) resume = saved; } catch { /* 壞掉的存檔當作沒有 */ }

// ---- 聲音：短短幾個音，即時合成 ----
let ac;
function beep(notes, type = "square", vol = .04) {
  if (muted) return;
  try {
    ac ??= new AudioContext(); ac.resume();
    notes.forEach(([f, at, len]) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); });
  } catch { /* 沒聲音也能玩 */ }
}
const SFX = { stamp: () => beep([[120, 0, .12], [80, .03, .16]], "triangle", .2), file: () => beep([[520, 0, .08], [780, .08, .14]]), link: () => beep([[523, 0, .1], [659, .09, .1], [784, .18, .1], [1047, .27, .3]]), miss: () => beep([[200, 0, .12], [150, .1, .2]], "sawtooth"), tap: () => beep([[440, 0, .04]], "square", .02) };

// ---- 小零件 ----
const sign = n => n > 0 ? `+${n}` : `${n}`;
const fxChips = fx => [["業績", fx.score], ["民心", fx.trust], ["治安", fx.safe]].filter(([, n]) => n).map(([k, n]) => `<span class="fx ${n > 0 ? "up" : "down"}">${k} ${sign(n)}</span>`).join("");
const pic = p => `<img class="face" alt="" src="${face(p.id, p.look)}">`;
const pips = n => `<span class="pips" aria-label="體力 ${n}">${"<i class=on></i>".repeat(n)}${"<i></i>".repeat(R.energy - n)}</span>`;
const btn = (act, label, cls = "", attr = "") => `<button type="button" class="btn ${cls}" data-act="${act}" ${attr}>${label}</button>`;
const say = list => list[(s.day * 7 + s.log.length * 3) % list.length];
const save = () => write(KEY, s.ending ? null : s);
const fill = t => t.replace("{mid}", R.mid.score).replace("{goal}", R.goal);

// ---- 畫面 ----
function render() {
  document.body.className = s ? s.phase : "title";
  $("mute").textContent = muted ? "靜音" : "有聲"; $("mute").setAttribute("aria-pressed", muted);
  if (!s) { $("meters").innerHTML = ""; $("pins").innerHTML = ""; $("foot").innerHTML = ""; $("desk").innerHTML = titleView(); return; }
  const goal = s.day <= R.mid.day ? R.mid.score : R.goal, meter = (k, v, max, txt, low) => `<div class="meter ${low ? "low" : ""}"><span>${k}<b>${txt}</b></span><i style="--v:${Math.min(100, v / max * 100)}%"></i></div>`;
  $("meters").innerHTML = `<strong>第 ${s.day}<small>/${R.days}</small> ${s.phase === "day" ? "天" : "夜"}</strong>` + meter("業績", s.score, goal, `${s.score}<small>/${goal}</small>`) + meter("民心", s.trust, 100, s.trust, s.trust < 25) + meter("治安", G.avgSafe(s), 100, G.avgSafe(s), G.avgSafe(s) < 30);
  $("pins").innerHTML = Object.entries(DISTRICTS).map(([k, d]) => {
    const n = G.openCases(s).filter(c => c.at === k).length;
    return `<button type="button" class="pin ${n ? "hot" : ""} ${s.safe[k] < R.rough ? "bad" : ""}" style="left:${CENTER[k].left}%;top:${CENTER[k].top}%" data-act="area" data-id="${k}" aria-label="${d.name}，治安 ${s.safe[k]}，${n} 件案子">${d.name}<b>${s.safe[k]}</b>${n && s.phase === "day" ? `<em>${n}</em>` : ""}</button>`;
  }).join("");
  $("desk").innerHTML = s.phase === "day" ? dayView() : nightView();
  $("foot").innerHTML = s.phase === "day"
    ? btn("end", "收工，結束今天", "main") : s.day < R.days ? btn("next", `睡覺，迎接第 ${s.day + 1} 天`, "main") : btn("accuse", "攤牌：指認老K", "main red");
}
const titleView = () => `<div class="intro"><h1>治安<br>不太好</h1>
  <p>你是霧港市新上任的治安指揮官。手下六個人，城裡四個區，任期七天。</p>
  <p>白天派人辦案顧業績，晚上翻檔案庫把線索連起來。有人一直在幫你「結案」，你最好搞清楚是誰。</p>
  <div class="row">${resume ? btn("resume", `繼續第 ${resume.day} 天`, "main") + btn("new", "重新上任") : btn("new", "上任", "main")}</div></div>`;

const tabs = () => `<nav class="tabs">${[["cases", "案件", G.openCases(s).length], ["crew", "警員", OFFICERS.filter(o => G.free(s, o.id)).length], ["files", "檔案庫", s.files.length]].map(([k, n, c]) => `<button type="button" data-act="tab" data-id="${k}" aria-pressed="${tab === k}">${n} <b>${c}</b></button>`).join("")}</nav>`;
function dayView() {
  if (tab === "crew") return tabs() + `<p class="hint">出勤一次扣一格體力，沒出勤的人晚上回一格。</p><div class="crew">${OFFICERS.map(o => crewCard(o)).join("")}</div>`;
  if (tab === "files") return tabs() + coldView() + filesView(false);
  const list = G.openCases(s);
  return tabs() + (s.day === 1 && !s.log.length ? `<p class="hint">點一件案子，決定怎麼辦。地圖上的四個區也能點，可以派人巡邏。</p>` : "")
    + (list.length ? list.map(c => `<button type="button" class="case" data-act="case" data-id="${c.id}"><span class="lab">${DISTRICTS[c.at].name}<i>${"●".repeat(c.sev)}<u>${"●".repeat(3 - c.sev)}</u></i>${c.day < s.day ? `<em>今天不處理就放爛了</em>` : ""}</span><b>${c.title}</b><p>${c.text}</p></button>`).join("") : `<p class="empty">桌上清空了。可以派人去巡邏，或是到檔案庫補查舊案。</p>`);
}
const crewCard = (o, on) => { const c = s.crew[o.id], ok = G.free(s, o.id), tag = order ? "button" : "div"; return `<${tag} class="cop ${ok ? "" : "off"} ${on ? "on" : ""}" ${order ? `type="button" data-act="cop" data-id="${o.id}" aria-pressed="${!!on}" ${ok ? "" : "disabled"}` : ""}>${pic(o)}<span><b>${o.name}</b> <mark class="${o.skill}">${SKILLS[o.skill]}</mark>${order ? "" : `<small>${o.line}</small>`}<small>${c.busy ? "今天出勤過了" : c.energy ? "" : "累倒了，休息一天"}</small></span>${pips(c.energy)}</${tag}>`; };
function coldView() {
  const list = G.coldCases(s); if (!list.length) return "";
  const why = { quick: "草草結案", deep: "專長不對，沒找到東西", bury: "被你吃掉了", boom: "吃案爆開了", expire: "放到爛" };
  return `<h2>可以重啟的舊案</h2><div class="cold">${list.map(c => `<button type="button" data-act="cold" data-id="${c.id}"><b>${c.title}</b><small>${why[s.cases[c.id].state]}，要派「${SKILLS[c.skill]}」。${[["業績", "score"], ["民心", "trust"]].map(([n, k]) => `${n} ${sign(G.effect("reopen", c.sev, s.cases[c.id].state)[k])}`).join("、")}</small></button>`).join("")}</div>`;
}
const done = () => s.links.length ? `<h2>已經連起來的</h2>${s.links.map(id => { const l = LINKS.find(x => x.id === id); return `<div class="found"><b>${l.title}</b><p>${l.text}</p></div>`; }).join("")}` : "";
function filesView(pickable) {
  if (!s.files.length) return `<h2>檔案庫</h2><p class="empty">空的。「深入調查」才會留下檔案，速速結案只會留下業績。</p>` + done();
  return `<h2>檔案庫</h2><div class="files">${[...s.files].reverse().map(id => { const f = FILES[id], on = picked.includes(id); return `<${pickable ? "button type=button" : "div"} class="file ${on ? "on" : ""}" ${pickable ? `data-act="pick" data-id="${id}" aria-pressed="${on}"` : ""}><i>${f.kind}</i><b>${f.title}</b><p>${f.text}</p></${pickable ? "button" : "div"}>`; }).join("")}</div>` + done();
}
function nightView() {
  const q = G.questions(s);
  return `<div class="board"><h2>把兩份檔案連起來</h2><p>點兩份提到同一件事的檔案。今晚還能猜錯 <b>${s.guesses}</b> 次，已經串起 <b>${s.links.length}/${LINKS.length}</b> 條。</p>
    ${q.length ? `<ul>${q.map(l => `<li>${l.ask}</li>`).join("")}</ul>` : ""}<p id="flash" role="status">${flash}</p></div>` + filesView(true);
}

// ---- 彈出的紙 ----
function show(html, cls = "") { dlg.className = cls; dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const close = () => { order = null; if (dlg.open) dlg.close(); };
const HOW = { quick: ["速速結案", "派 1 人。業績最好看，但不會留下檔案。"], deep: ["深入調查", "派 2 人。其中一個專長對了，才找得到檔案。"], bury: ["吃案", "不用派人。兩天後會爆開，連本帶利還回去。"], reopen: ["重啟舊案", "派 1 個專長對的人，把當初漏掉的檔案找回來。"], patrol: ["巡邏", "派 1 人。這一區治安回升最多。"], ticket: ["狂開罰單", "派 1 人。業績直接進帳，市民直接炎上。"] };
function caseSheet(id) {
  const c = G.caseOf(id);
  show(`<span class="lab">${DISTRICTS[c.at].name}</span><h2>${c.title}</h2><p>${c.text}</p><p>這件需要的專長：<mark class="${c.skill}">${SKILLS[c.skill]}</mark></p>
    <div class="ways">${["deep", "quick", "bury"].map(h => `<button type="button" class="way ${h}" data-act="way" data-how="${h}" data-id="${id}"><b>${HOW[h][0]}</b><small>${HOW[h][1]}</small><span>${fxChips(G.effect(h, c.sev))}</span>${h === "bury" ? `<small>爆開時</small><span>${fxChips(G.effect("boom", c.sev))}</span>` : ""}</button>`).join("")}</div>${btn("close", "先放著")}`, "folder");
}
function areaSheet(k) {
  const d = DISTRICTS[k], was = s.done[k], list = G.openCases(s).filter(c => c.at === k);
  show(`<h2>${d.name}</h2><p>${d.line}。目前治安 <b>${s.safe[k]}</b>${s.safe[k] < R.rough ? "，已經亂到每晚都在扣民心" : ""}。</p>
    ${s.phase !== "day" ? "" : `${list.map(c => btn("case", c.title, "wide", `data-id="${c.id}"`)).join("")}
    ${was ? `<p>今天已經派人來${HOW[was][0]}了。</p>` : `<div class="ways">${["patrol", "ticket"].map(h => `<button type="button" class="way ${h}" data-act="way" data-how="${h}" data-id="${k}"><b>${HOW[h][0]}</b><small>${HOW[h][1]}</small><span>${fxChips(G.effect(h))}</span></button>`).join("")}</div>`}`}${btn("close", "關掉")}`, "folder");
}
function crewSheet() {
  const { how, id, ids } = order, c = G.caseOf(id), need = how === "deep" ? 2 : 1, skill = how === "deep" || how === "reopen" ? c.skill : null;
  const ready = ids.length === need, good = skill && ids.some(i => G.officerOf(i).skill === skill), bad = ready ? G.check(s, how, id, ids) : null;
  show(`<h2>${HOW[how][0]}：派誰去？</h2><p>${c ? c.title : DISTRICTS[id].name}，要 ${need} 個人${skill ? `，需要 <mark class="${skill}">${SKILLS[skill]}</mark>` : ""}。</p>
    <div class="crew">${OFFICERS.map(o => crewCard(o, ids.includes(o.id))).join("")}</div>
    <p class="warn" role="status">${bad ?? (ready && skill && !good ? "沒有人專長對，案子能結，但找不到檔案。" : "")}</p>
    <div class="row">${btn("go", "出動", "main", ready && !bad ? "" : "disabled")}${btn("close", "算了")}</div>`, "folder");
}
function result(how, id, r) {
  const c = G.caseOf(id), f = r.file && FILES[r.file], stamp = { quick: "已結案", deep: "偵破", bury: "查無此案", reopen: "重啟", patrol: "巡邏中", ticket: "已開單" }[how];
  SFX[f ? "file" : "stamp"]();
  show(`<div class="stamp ${how}">${stamp}</div><h2>${c ? c.title : DISTRICTS[id].name}</h2><p>${fxChips(r.fx)}</p>
    ${f ? `<div class="file"><i>新檔案・${f.kind}</i><b>${f.title}</b><p>${f.text}</p></div>` : how === "deep" ? `<p>人抓到了，但現場的東西沒人看得懂。明天起可以到檔案庫重啟這件。</p>` : how === "quick" ? `<p>報告三行，乾淨俐落。至於為什麼會發生，報告沒寫。明天起可以到檔案庫重啟。</p>` : how === "bury" ? `<p>你把報案單放進最下面的抽屜。抽屜看了你一眼。</p>` : ""}
    <p class="chat">「${say(CHATTER[how === "reopen" ? "deep" : how])}」<small>路過網友</small></p>${btn(s.ending ? "ending" : "close", "知道了", "main")}`, "folder");
}
function report() {
  const r = s.report, now = { score: s.score, trust: s.trust, safe: G.avgSafe(s) };
  const line = n => n.how === "midPass" ? `<li class="up">期中業績達標，上面說「還不錯」，已經是最高評價。</li>` : n.how === "midFail" ? `<li class="down">期中業績沒到 ${R.mid.score}，全隊被叫去寫檢討報告，每人少一格體力。</li>`
    : n.how === "rough" ? `<li class="down">${DISTRICTS[n.at].name}太亂了 ${fxChips(n.fx)}</li>` : `<li class="down">${n.how === "boom" ? "吃案爆開" : "放到爛"}：${G.caseOf(n.id).title} ${fxChips(n.fx)}</li>`;
  const mood = ["boom", "expire", "ticket", "bury", "deep", "patrol", "quick"].find(k => r.log.includes(k) || r.news.some(n => n.how === k)) ?? "calm";
  show(`<h2>第 ${r.day} 天結束</h2><table>${[["業績", "score"], ["民心", "trust"], ["治安", "safe"]].map(([n, k]) => `<tr><th>${n}</th><td>${r.before[k]}</td><td>→</td><td><b>${now[k]}</b></td></tr>`).join("")}</table>
    ${r.news.length ? `<ul>${r.news.map(line).join("")}</ul>` : `<p>今晚沒有壞消息。大家都不太習慣。</p>`}
    ${r.mail.map(id => `<div class="file"><i>信箱・${FILES[id].kind}</i><b>${FILES[id].title}</b><p>${FILES[id].text}</p></div>`).join("")}
    <p class="chat">「${say(CHATTER[mood])}」<small>路過網友</small></p>${s.ending ? btn("ending", "接受現實", "main red") : btn("close", "打開檔案庫", "main")}`, "folder");
}
function memo() {
  const wei = SUSPECTS.find(x => x.id === "wei");
  show(`<h2>第 ${s.day} 天早上</h2><div class="memo">${pic(wei)}<div><b>魏副局長</b><p>${fill(MEMOS[s.day])}</p></div></div>${s.day === 1 ? `<p>第 ${R.mid.day} 天晚上看期中業績，要有 ${R.mid.score}。民心歸零就下台。</p>` : ""}${btn("close", "開工", "main")}`, "folder");
}
function accuseSheet() {
  show(`<h2>誰是老K？</h2><p>你串起了 <b>${s.links.length}/${LINKS.length}</b> 條推論。${s.links.length < R.need ? "證據還很薄，回去再連連看也可以。" : ""}只能指認一次。</p>
    <div class="crew">${SUSPECTS.map(p => `<button type="button" class="cop" data-act="blame" data-id="${p.id}">${pic(p)}<span><b>${p.name}</b><small>${p.job}</small><small>${p.line}</small></span></button>`).join("")}</div>
    <div class="row">${btn("blame", "誰都不指認，交報表就好", "", 'data-id=""')}${btn("close", "再看一下檔案")}</div>`, "folder");
}
function ending() {
  const e = ENDINGS[s.ending], n = Object.values(s.cases).reduce((m, c) => (m[c.state] = (m[c.state] ?? 0) + 1, m), {});
  SFX[s.ending === "truth" ? "link" : "stamp"]();
  show(`<div class="stamp ${s.ending === "truth" ? "deep" : "bury"}">${e.stamp}</div><h2>${e.title}</h2><p>${e.text}</p>
    <table><tr><th>業績</th><td>${s.score}</td><th>民心</th><td>${s.trust}</td></tr><tr><th>推論</th><td>${s.links.length}/${LINKS.length}</td><th>檔案</th><td>${s.files.length}/${Object.keys(FILES).length}</td></tr><tr><th>深入</th><td>${(n.deep ?? 0) + (n.reopened ?? 0)}</td><th>速結</th><td>${n.quick ?? 0}</td></tr></table>
    ${s.ending === "truth" ? "" : `<p class="chat">老K 還在這座城市裡。</p>`}<div class="row">${btn("new", "重新上任", "main")}<a class="btn" href="/">回大廳</a></div>`, "folder end");
}

// ---- 操作 ----
const ACT = {
  new() { s = G.create(); tab = "cases"; picked = []; flash = ""; close(); save(); memo(); },
  resume() { s = resume; close(); },
  tab(d) { tab = d.id; }, case(d) { caseSheet(d.id); }, area(d) { areaSheet(d.id); }, close,
  cold(d) { order = { how: "reopen", id: d.id, ids: [] }; crewSheet(); },
  way(d) { if (d.how === "bury") return ACT.go(d, { how: "bury", id: d.id, ids: [] }); order = { how: d.how, id: d.id, ids: [] }; crewSheet(); },
  cop(d) {
    const need = order.how === "deep" ? 2 : 1, i = order.ids.indexOf(d.id);
    if (i >= 0) order.ids.splice(i, 1); else { if (order.ids.length >= need) order.ids.shift(); order.ids.push(d.id); }
    crewSheet(); dlg.querySelector(`[data-act=cop][data-id="${d.id}"]`)?.focus();
  },
  go(_, o = order) { const r = G.act(s, o.how, o.id, o.ids); order = null; if (r.error) return close(); save(); result(o.how, o.id, r); },
  end() { const left = G.openCases(s).filter(c => c.day < s.day || s.day === R.days); if (left.length && !ACT.sure) { ACT.sure = true; return show(`<h2>確定收工？</h2><p>還有 ${left.length} 件今天不處理就會放爛：${left.map(c => c.title).join("、")}。</p><div class="row">${btn("end", "收工", "main")}${btn("close", "再撐一下")}</div>`, "folder"); }
    G.endDay(s); picked = []; flash = ""; save(); report(); },
  next() { G.nextDay(s); tab = "cases"; save(); memo(); },
  pick(d) {
    const i = picked.indexOf(d.id); flash = "";
    if (i >= 0) picked.splice(i, 1); else picked.push(d.id);
    if (picked.length < 2) return SFX.tap();
    const r = G.link(s, ...picked); picked = [];
    if (r.link) { SFX.link(); save(); show(`<div class="stamp deep">連上了</div><h2>${r.link.title}</h2><p>${r.link.text}</p><p>推論 <b>${s.links.length}/${LINKS.length}</b></p>${btn("close", "記下來", "main")}`, "folder"); }
    else { SFX.miss(); save(); flash = r.error ?? "這兩份對不起來。你盯著它們看，它們也盯著你看。"; }
  },
  accuse: accuseSheet, blame(d) { G.accuse(s, d.id || null); save(); ending(); }, ending,
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const act = b.dataset.act, id = b.dataset.id, inDesk = $("desk").contains(b);
  if (act !== "end") ACT.sure = false;
  ACT[act]({ ...b.dataset });
  if (act !== "end") ACT.sure = false;
  render();
  if (inDesk && !dlg.open) $("desk").querySelector(`[data-act="${act}"][data-id="${id}"]`)?.focus({ preventScroll: true });
  if (flash) $("flash")?.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  if (["next", "end", "new", "resume"].includes(act)) scrollTo(0, 0), $("desk").scrollTop = 0;
});
// 結局不能用 Esc 關掉，不然會卡在沒有下一步的畫面
dlg.addEventListener("cancel", e => { if (s?.ending) e.preventDefault(); else order = null; });
$("mute").onclick = () => { muted = !muted; write("city-mute", muted); render(); SFX.tap(); };

// ---- 地圖動畫：十二格就夠，省電 ----
const city = drawCity(), ctx = $("map").getContext("2d"), idle = { bank: 70, port: 55, old: 45, night: 80 };
let last = 0;
function frame(t) {
  if (t - last > 80 && !document.hidden) { last = t; paintCity(ctx, city, calm.matches ? 0 : t / 1000, s?.safe ?? idle, s ? s.phase === "day" ? new Set(G.openCases(s).map(c => c.at)) : [] : ["night", "bank"], !s || s.phase === "night"); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
render();
