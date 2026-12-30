// 《治安不太好》畫面：所有狀態在 game.js，這裡只負責畫和按
import { CHATTER, DISTRICTS, ENDINGS, FILES, INCIDENTS, LINKS, MEMOS, OFFICERS, RADIO, SKILLS, SUSPECTS } from "./data.js";
import * as G from "./game.js";
import { CENTER, drawCity, face, paintCity, place, unplace } from "./art.js";

const $ = id => document.getElementById(id), KEY = "city-save", R = G.RULES;
const dlg = $("dlg"), calm = matchMedia("(prefers-reduced-motion: reduce)");
let store; try { store = localStorage; } catch { /* 無痕模式：不存檔照樣能玩 */ }
const read = k => { try { return JSON.parse(store?.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { store?.setItem(k, JSON.stringify(v)); } catch { /* 滿了就算了 */ } };

let s = null, tab = "cases", picked = [], sel = new Set(), speed = 0, wanted = 1, radio = [], flash = "", muted = read("city-mute") === true;
const saved = read(KEY); let resume = null;
try { if (G.valid(saved)) resume = saved; } catch { /* 壞掉的存檔當作沒有 */ }

const TRY = { get runs() { return read("city-runs") ?? 0; }, get ends() { return (read("city-endings") ?? []).filter(e => ENDINGS[e]); } };

// ---- 聲音：短短幾個音，即時合成 ----
let ac;
function beep(notes, type = "square", vol = .04) {
  if (muted) return;
  try {
    ac ??= new AudioContext(); ac.resume();
    notes.forEach(([f, at, len]) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); });
  } catch { /* 沒聲音也能玩 */ }
}
const SFX = { stamp: () => beep([[120, 0, .12], [80, .03, .16]], "triangle", .2), file: () => beep([[520, 0, .08], [780, .08, .14]]), link: () => beep([[523, 0, .1], [659, .09, .1], [784, .18, .1], [1047, .27, .3]]), miss: () => beep([[200, 0, .12], [150, .1, .2]], "sawtooth"), tap: () => beep([[440, 0, .04]], "square", .02), go: () => beep([[660, 0, .05], [880, .06, .06]], "square", .025), alarm: () => beep([[740, 0, .12], [560, .13, .12], [740, .26, .12]], "square", .035), clear: () => beep([[587, 0, .08], [880, .08, .12]]) };

// ---- 小零件 ----
const sign = n => n > 0 ? `+${n}` : `${n}`;
const fxChips = fx => [["業績", fx.score], ["民心", fx.trust], ["治安", fx.safe]].filter(([, n]) => n).map(([k, n]) => `<span class="fx ${n > 0 ? "up" : "down"}">${k} ${sign(n)}</span>`).join("");
const pic = p => `<img class="face" alt="" src="${face(p.id, p.look)}">`;
const hhmm = m => `${String(R.open + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const names = ids => ids.map(i => G.officerOf(i).name).join("、");
const btn = (act, label, cls = "", attr = "") => `<button type="button" class="btn ${cls}" data-act="${act}" ${attr}>${label}</button>`;
const say = list => list[(s.day * 7 + s.log.length * 3) % list.length];
const save = () => write(KEY, s.ending && s.ending !== "escape" ? null : s);
const onMap = () => s?.phase === "day" || s?.phase === "chase";
const doc = id => ({ ...FILES[id], text: G.tell(s, FILES[id].text) });
const PERK = { lab: ["搜證專長", "可以找搜證類的檔案，辦這類案子更快"], force: ["機動專長", "開車更快，辦機動類的案子更快"], talk: ["口才專長", "可以找口才類的檔案，辦這類案子更快"], drive: ["開車技術", "開車快三成五"], iron: ["鐵人體力", "出勤少累四成"] };
const fill = t => t.replace("{mid}", R.mid.score).replace("{goal}", R.goal);

// ---- 畫面 ----
function render() {
  document.body.className = s ? s.phase === "chase" ? "day chase" : s.phase : "title";
  $("mute").textContent = muted ? "靜音" : "有聲"; $("mute").setAttribute("aria-pressed", muted);
  if (!s) { $("meters").innerHTML = $("foot").innerHTML = ""; $("desk").innerHTML = titleView(); paintOps(); return; }
  meters(); paintOps();
  $("desk").innerHTML = s.phase === "chase" ? chaseView() : s.phase === "day" ? dayView() : nightView();
  $("foot").innerHTML = onMap() ? "" : s.day < R.days ? btn("next", `睡覺，迎接第 ${s.day + 1} 天`, "main") : btn("accuse", "攤牌：指認老K", "main red");
}
function meters() {
  const goal = s.day <= R.mid.day ? R.mid.score : R.goal, meter = (k, v, max, txt, low) => `<div class="meter ${low ? "low" : ""}"><span>${k}<b>${txt}</b></span><i style="--v:${Math.min(100, v / max * 100)}%"></i></div>`;
  $("meters").innerHTML = `<strong>第 ${s.day}<small>/${R.days}</small> ${s.phase === "day" ? "天" : "夜"}</strong>` + meter("業績", s.score, goal, `${s.score}<small>/${goal}</small>`) + meter("民心", s.trust, 100, s.trust, s.trust < 25) + meter("治安", G.avgSafe(s), 100, G.avgSafe(s), G.avgSafe(s) < 30);
}

// ---- 指揮台：圖釘、警員、時鐘。元素只建一次、之後只改內容，時間在跑也不會吃掉點擊 ----
const node = (tag, props, html = "") => { const e = document.createElement(tag); for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.innerHTML = html; return e; };
const put = (e, k, v) => { if (e["_" + k] !== v) { e["_" + k] = v; if (k.startsWith("--")) e.style.setProperty(k, v); else if (k === "html") e.innerHTML = v; else if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v); } };
const at = (e, { left, top }, dx = 0, dy = 0) => { put(e, "--x", `${left.toFixed(2)}%`); put(e, "--y", `${top.toFixed(2)}%`); put(e, "--dx", `${dx}px`); put(e, "--dy", `${dy}px`); };
const areas = {}, pins = new Map(), dots = {}, chips = {};
for (const k in DISTRICTS) { areas[k] = node("span", { className: "area" }); at(areas[k], CENTER[k]); $("pins").append(areas[k]); }
const hq = node("button", { type: "button", className: "hq", "data-act": "hq" }, "總部"); at(hq, place(50, 50, 6)); $("pins").append(hq);
const boss = node("button", { type: "button", className: "boss", "data-act": "boss", "aria-label": "老K的車" }, "K"); $("pins").append(boss);
G.EXITS.forEach(([x, y], i) => { const e = node("span", { className: "exit" }, "出城"); e.dataset.i = i; at(e, place(x, y)); $("pins").append(e); });
for (const o of OFFICERS) {
  dots[o.id] = node("button", { type: "button", className: "unit", "data-act": "unit", "data-id": o.id, "aria-label": o.name }, pic(o)); $("pins").append(dots[o.id]);
  chips[o.id] = node("button", { type: "button", className: "chip", "data-act": "unit", "data-id": o.id }, `${pic(o)}<b>${o.name}</b><mark class="${o.skill}">${SKILLS[o.skill]}</mark><small></small><i></i>`); $("squad").append(chips[o.id]);
}
const DOING = { hq: "待命", move: "趕路中", work: "辦案中", wait: "等支援", patrol: "巡邏中", ticket: "開單中" };
const MARK = { deep: "案", quick: "案", reopen: "舊", incident: "急" };
function paintOps() {
  const day = onMap(), hunt = s?.phase === "chase", ks = s?.chase;
  boss.hidden = !hunt || !ks.go; if (!boss.hidden) { at(boss, place(ks.x, ks.y), 0, -22); put(boss, "class", `boss ${ks.stall ? "stuck" : ""}`); }
  document.querySelectorAll(".exit").forEach(e => { e.hidden = !hunt; put(e, "class", `exit ${hunt && ks.go && ks.exit === +e.dataset.i ? "next" : ""}`); });
  for (const k in DISTRICTS) { const v = s?.safe[k]; put(areas[k], "html", s ? `${DISTRICTS[k].name} <b>${v}</b>` : ""); put(areas[k], "class", `area ${v < R.rough ? "bad" : ""}`); }
  const js = day && !hunt ? G.jobs(s) : [], ids = new Set(js.map(j => j.id));
  for (const [id, e] of pins) if (!ids.has(id)) { e.remove(); pins.delete(id); }
  for (const j of js) {
    let e = pins.get(j.id); if (!e) { e = node("button", { type: "button", "data-act": "job", "data-id": j.id }, "<b></b><small></small>"); pins.set(j.id, e); $("pins").append(e); }
    const here = G.present(s, j.id).length, left = j.kind === "incident" ? (j.st.until - s.time) / R.window : G.progress(j);
    at(e, place(G.SLOTS[j.slot].x, G.SLOTS[j.slot].y)); put(e, "class", `pin ${j.how} ${j.kind === "incident" && left < .35 ? "late" : ""} ${G.heading(s, j.id).length ? "" : "alone"}`);
    put(e, "--v", `${Math.round(left * 100)}%`); put(e.firstChild, "text", MARK[j.how]); put(e.lastChild, "text", `${here}/${j.need}`);
    put(e, "aria-label", `${j.title}，${DISTRICTS[j.at].name}，現場 ${here} 人，需要 ${j.need} 人`);
  }
  const crowd = {};
  for (const o of OFFICERS) {
    const u = s?.crew[o.id], st = s && G.status(s, o.id), chip = chips[o.id], tired = u && u.energy <= 0, on = sel.has(o.id);
    dots[o.id].hidden = !day || st === "hq";
    if (!s) continue;
    if (st !== "hq") { const key = u.path.length ? o.id : `${u.x},${u.y}`; (crowd[key] ??= []).push(o.id); }
    put(dots[o.id], "class", `unit ${st} ${on ? "on" : ""}`);
    put(chip, "class", `chip ${st} ${on ? "on" : ""} ${tired ? "tired" : ""}`); put(chip, "aria-pressed", String(on)); put(chip.querySelector("small"), "text", hunt ? (st === "hq" ? "等命令" : !ks.go ? "埋伏中" : u.goal === "k" ? "追車中" : u.path.length ? "趕路中" : "攔截中") : tired ? "累倒了" : DOING[st]); put(chip.querySelector("mark"), "text", u.perk && SKILLS[u.perk] ? `${SKILLS[o.skill][0]}・${SKILLS[u.perk][0]}` : SKILLS[o.skill] + (u.perk ? "＋" : "")); put(chip.lastChild, "--v", `${Math.round(u.energy)}%`);
    put(chip, "aria-label", `${o.name}，${SKILLS[o.skill]}，${DOING[st]}，體力 ${Math.round(u.energy)}`);
  }
  for (const list of Object.values(crowd)) list.forEach((id, i) => { const u = s.crew[id], go = u.path.length; at(dots[id], place(u.x, u.y), go ? 0 : (i - (list.length - 1) / 2) * 25, go ? -21 : 17); });
  if (!day) { put($("clock"), "html", ""); put($("orders"), "html", ""); put($("radio"), "html", ""); return; }
  const run = speed && !dlg.open;
  if (hunt) {
    const n = G.placed(s), any = sel.size;
    put($("clock"), "html", ks.go ? `<strong>圍捕中</strong><i style="--v:0%"></i>${[[0, "暫停"], [1, "1×"], [3, "3×"]].map(([v, n]) => `<button type="button" data-act="speed" data-id="${v}" aria-pressed="${speed === v}" class="${!speed && v === wanted ? "nudge" : ""}">${v && !speed && v === wanted ? "開始 " : ""}${n}</button>`).join("")}` : `<strong>埋伏</strong><i style="--v:${n / 6 * 100}%"></i><button type="button" data-act="launch" class="${n === 6 ? "nudge" : ""}" ${n === 6 ? "" : "disabled"}>${n === 6 ? "發動圍捕" : `就位 ${n}/6`}</button>`);
    put($("orders"), "html", `<p>${any ? ks.go ? "點 K 就是追，點馬路就是去那裡堵" : "點馬路，把他們藏在那裡" : ks.go ? "點警員選人，再點 K 或馬路" : "點警員，再點馬路埋伏"}</p>${any ? btn("none", "取消") : btn("all", "全選")}`);
    put($("radio"), "html", radio.slice(-3).map(r => `<p class="${r.kind ?? ""}">${r.text}</p>`).join("")); return;
  }
  put($("clock"), "html", `<strong>${hhmm(s.time)}</strong><i style="--v:${s.time / R.minutes * 100}%"></i>${[[0, "暫停"], [1, "1×"], [3, "3×"]].map(([v, n]) => `<button type="button" data-act="speed" data-id="${v}" aria-pressed="${speed === v}" class="${!speed && v === wanted ? "nudge" : ""}">${v && !speed && v === wanted ? "開始 " : ""}${n}</button>`).join("")}`);
  const green = s.day === 1 && !s.seed && OFFICERS.every(o => s.crew[o.id].goal === "hq") && s.time < 60; $("ops").classList.toggle("teach-pick", green && !sel.size); $("ops").classList.toggle("teach-go", green && !!sel.size);
  const mine = [...sel], road = mine.length && mine.every(i => ["patrol", "ticket"].includes(G.status(s, i)));
  put($("orders"), "html", mine.length ? `<p>點案件、馬路或總部，${mine.length > 1 ? `這 ${mine.length} 個人` : G.officerOf(mine[0]).name}就出發</p>${road ? btn("ticket", mine.every(i => s.crew[i].ticket) ? "改回巡邏" : "狂開罰單") : ""}${btn("recall", "回總部")}${btn("none", "取消")}`
    : `<p>${run ? "點警員選人，可以選很多個" : "先點警員，再點地圖上要去的地方"}</p>${btn("all", "全員集合")}`);
  put($("radio"), "html", radio.slice(-3).map(r => `<p class="${r.kind ?? ""}"><time>${r.at}</time>${r.text}</p>`).join(""));
}
const call = (text, kind) => { radio.push({ at: hhmm(s.time), text, kind }); if (radio.length > 30) radio.shift(); };

const titleView = () => `<div class="intro"><h1>治安<br>不太好</h1>
  <p>你是霧港市新上任的治安指揮官。手下六個人，城裡四個區，任期七天。</p>
  <p>白天派人辦案顧業績，晚上翻檔案庫把線索連起來。有人一直在幫你「結案」，你最好搞清楚是誰。</p>
  <div class="row">${resume ? btn("resume", resume.phase === "chase" ? "繼續圍捕" : `繼續第 ${resume.day} 天`, "main") + btn("new", "重新上任") : btn("new", TRY.runs ? `第 ${TRY.runs + 1} 次上任` : "上任", "main")}</div>${TRY.ends.length ? `<p class="hint">結局收集 ${TRY.ends.length}/${Object.keys(ENDINGS).length}：${TRY.ends.map(e => ENDINGS[e].title).join("、")}</p>` : ""}</div>`;

const chaseView = () => `<div class="board"><h2>${s.chase.go ? "他在找出口" : "先埋伏，再收網"}</h2><p>老K會從總部地下停車場衝出來，往<b>警車最少</b>的那條路跑。開到路的盡頭就出城了。</p>
  <ul><li>要 <b>${R.chase.need} 台車同時</b>靠近他，才圍得住</li><li>一兩台車擋得住他一下，但他會繞路再衝</li><li>全部追在後面會被甩掉，要有人先去<b>他前面</b>堵</li><li>地圖上閃紅光的出口，就是他現在要去的地方</li></ul></div>`;
const tabs = () => `<nav class="tabs">${[["cases", "案件", G.jobs(s).length], ["files", "檔案庫", s.files.length]].map(([k, n, c]) => `<button type="button" data-act="tab" data-id="${k}" aria-pressed="${tab === k}">${n} <b>${c}</b></button>`).join("")}</nav>`;
function dayView() {
  if (tab === "files") return tabs() + coldView() + filesView(false);
  const list = G.jobs(s);
  return tabs() + (list.length ? list.map(j => {
    const c = G.caseOf(j.id), late = j.kind === "case" && j.how !== "reopen" && c.day < s.day, go = G.heading(s, j.id);
    return `<button type="button" class="case ${j.how}" data-act="job" data-id="${j.id}"><span class="lab">${DISTRICTS[j.at].name}<i>${"●".repeat(j.sev)}<u>${"●".repeat(3 - j.sev)}</u></i>${late ? "<em>今天不辦完就放爛了</em>" : j.kind === "incident" ? `<em>${hhmm(j.st.until)} 前要處理</em>` : j.how === "reopen" ? "<em>重啟中</em>" : ""}</span><b>${j.title}</b>${c ? `<p>${c.text}</p>` : ""}<p class="who">${j.need > 1 ? `要 ${j.need} 個人才壓得住。` : ""}${go.length ? `${names(go.map(o => o.id))}負責` : "還沒派人"}</p></button>`;
  }).join("") : `<p class="empty">目前沒事。把人放在路上站崗，兩邊的治安會慢慢變好，也能更快趕到下一個現場。</p>`) + `<div class="off">${btn("end", "提早收工")}</div>`;
}
function coldView() {
  const list = G.coldCases(s); if (!list.length) return "";
  const why = { quick: "草草結案", deep: "專長不對，沒找到東西", bury: "被你吃掉了", boom: "吃案爆開了", expire: "放到爛" };
  return `<h2>可以重啟的舊案</h2><div class="cold">${list.map(c => `<button type="button" data-act="cold" data-id="${c.id}"><b>${c.title}</b><small>${why[s.cases[c.id].state]}，要有「${SKILLS[c.skill]}」的人。${[["業績", "score"], ["民心", "trust"]].map(([n, k]) => `${n} ${sign(G.effect("reopen", c.sev, s.cases[c.id].state)[k])}`).join("、")}</small></button>`).join("")}</div>`;
}
const done = () => s.links.length ? `<h2>已經連起來的</h2>${s.links.map(id => { const l = LINKS.find(x => x.id === id); return `<div class="found"><b>${G.tell(s, l.title)}</b><p>${G.tell(s, l.text)}</p></div>`; }).join("")}` : "";
function filesView(pickable) {
  if (!s.files.length) return `<h2>檔案庫</h2><p class="empty">空的。「深入調查」才會留下檔案，速速結案只會留下業績。</p>` + done();
  return `<h2>檔案庫</h2><div class="files">${[...s.files].reverse().map(id => { const f = doc(id), on = picked.includes(id); return `<${pickable ? "button type=button" : "div"} class="file ${on ? "on" : ""}" ${pickable ? `data-act="pick" data-id="${id}" aria-pressed="${on}"` : ""}><i>${f.kind}</i><b>${f.title}</b><p>${f.text}</p></${pickable ? "button" : "div"}>`; }).join("")}</div>` + done();
}
function nightView() {
  const q = G.questions(s);
  return `${s.trains ? `<div class="board gift"><h2>進修名額 ${s.trains} 個</h2><p>讓一個人去上課，學一樣新本事，之後都會。每人只能去一次。</p>${btn("school", "選人去進修", "main")}</div>` : ""}<div class="board"><h2>把兩份檔案連起來</h2><p>點兩份提到同一件事的檔案。今晚還能猜錯 <b>${s.guesses}</b> 次，已經串起 <b>${s.links.length}/${LINKS.length}</b> 條。</p>
    ${q.length ? `<ul>${q.map(l => `<li>${l.ask}</li>`).join("")}</ul>` : ""}<p id="flash" role="status">${flash}</p></div>` + filesView(true);
}

// ---- 彈出的紙 ----
function show(html, cls = "") { dlg.className = cls; dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const close = () => { if (dlg.open) dlg.close(); };
const HOW = { deep: "深入調查", quick: "速速結案" };
// 就近派人：先挑專長對的，再挑最快到的
function nearest(j) {
  const n = Math.max(j.how === "deep" ? 2 : 1, j.need) - G.heading(s, j.id).length, { x, y } = G.SLOTS[j.slot], eta = id => Math.ceil(G.distance(s.crew[id], x, y) / G.pace(s, id));
  if (n <= 0) return { ids: [], eta: 0 };
  const pro = id => ["deep", "reopen"].includes(j.how) && G.has(s, id, j.skill) ? 0 : 1;
  const pool = OFFICERS.map(o => o.id).filter(id => ["hq", "patrol", "ticket"].includes(G.status(s, id)) && s.crew[id].energy > 10).sort((a, b) => pro(a) - pro(b) || eta(a) - eta(b));
  const has = G.heading(s, j.id).some(o => G.has(s, o.id, j.skill)), ids = (has ? [...pool].sort((a, b) => eta(a) - eta(b)) : pool).slice(0, n);
  return { ids, eta: Math.max(0, ...ids.map(eta)) };
}
function jobSheet(id) {
  const j = G.jobOf(s, id), c = G.caseOf(id); if (!j) return;
  const near = nearest(j), on = G.heading(s, id), total = G.effort(j.how, j.sev), team = [...on.map(o => o.id), ...near.ids], pw = team.reduce((a, i) => a + G.rate(s, G.officerOf(i), j), 0), mins = pw ? Math.ceil((total - j.st.work) / pw) : 0;
  const dur = m => m >= 60 ? `${(m / 60).toFixed(1).replace(".0", "")} 小時` : `${m} 分鐘`;
  const warn = ["deep", "reopen"].includes(j.how) && team.length && !team.some(i => G.has(s, i, j.skill)) ? `現在有空的人都沒有「${SKILLS[j.skill]}」專長，去了也找不到檔案。` : team.length && team.length < j.need ? `人手還差 ${j.need - team.length} 個，到了也只能先等。` : "";
  show(`<span class="lab">${DISTRICTS[j.at].name}</span><h2>${j.title}</h2>${c ? `<p>${c.text}</p>` : `<p>${hhmm(j.st.until)} 前沒人處理就算漏接。</p>`}
    <p>${j.need > 1 ? `現場要同時有 <b>${j.need} 個人</b>。` : ""}${j.how === "reopen" || c ? `專長 <mark class="${j.skill}">${SKILLS[j.skill]}</mark>` : ""}${on.length ? `　已派：${names(on.map(o => o.id))}` : ""}</p>
    ${c && j.how !== "reopen" ? `<div class="ways" role="group" aria-label="辦法">${["deep", "quick"].map(h => `<button type="button" class="way ${h}" data-act="method" data-how="${h}" data-id="${id}" aria-pressed="${j.how === h}"><b>${HOW[h]}</b><small>${h === "deep" ? "比較久，但專長在場就會留下檔案。" : "很快、業績最高，不會留下檔案。"}</small><span>${fxChips(G.effect(h, c.sev))}</span></button>`).join("")}</div>` : `<p>${fxChips(G.effect(j.how, j.sev, j.st.state))}</p>`}
    <p class="warn" role="status">${warn}</p>
    ${sel.size ? btn("send", `派選好的：${names([...sel])}`, "main", `data-id="${id}"`) : ""}
    ${near.ids.length ? `<button type="button" class="btn ${sel.size ? "" : "main"}" data-act="auto" data-id="${id}"><span>就近派${names(near.ids)}</span><small>${near.eta} 分鐘到，大約辦 ${dur(mins)}</small></button>` : on.length ? "" : `<p>現在沒有人有空。可以在地圖上點警員，把他們從別的地方調過來。</p>`}
    <div class="row">${btn("close", on.length ? "好" : "先放著")}${c && j.how !== "reopen" ? btn("burySheet", "吃案", "bad", `data-id="${id}"`) : ""}</div>`, "folder");
}
function burySheet(id) {
  const c = G.caseOf(id);
  show(`<h2>要吃掉「${c.title}」？</h2><p>業績馬上入帳，不用派半個人：${fxChips(G.effect("bury", c.sev))}</p><p>兩天後會爆開，連本帶利還回去：${fxChips(G.effect("boom", c.sev))}</p><div class="row">${btn("bury", "吃下去", "main red", `data-id="${id}"`)}${btn("job", "我再想想", "", `data-id="${id}"`)}</div>`, "folder");
}
function result(how, id, r) {
  const c = G.caseOf(id), f = r.file && doc(r.file), stamp = { quick: "已結案", deep: "偵破", bury: "查無此案", reopen: "重啟" }[how];
  SFX[f ? "file" : "stamp"]();
  show(`<div class="stamp ${how}">${stamp}</div><h2>${c.title}</h2>${r.who ? `<div class="team">${r.who.map(i => pic(G.officerOf(i))).join("")}<span>${names(r.who)}</span></div>` : ""}<p>${fxChips(r.fx)}</p>
    ${f ? `<div class="file"><i>新檔案・${f.kind}</i><b>${f.title}</b><p>${f.text}</p></div>` : how === "deep" ? `<p>人抓到了，但現場的東西沒人看得懂。明天起可以到檔案庫重啟這件。</p>` : how === "quick" ? `<p>報告三行，乾淨俐落。至於為什麼會發生，報告沒寫。明天起可以到檔案庫重啟。</p>` : how === "bury" ? `<p>你把報案單放進最下面的抽屜。抽屜看了你一眼。</p>` : ""}
    <p class="chat">「${say(CHATTER[how === "reopen" ? "deep" : how])}」<small>路過網友</small></p>${btn(s.ending ? "ending" : "close", "知道了", "main")}`, "folder");
}
function report() {
  const r = s.report, now = { score: s.score, trust: s.trust, safe: G.avgSafe(s) };
  const line = n => n.how === "midPass" ? `<li class="up">期中業績達標，上面說「還不錯」，已經是最高評價。</li>` : n.how === "midFail" ? `<li class="down">期中業績沒到 ${R.mid.score}，全隊被叫去寫檢討報告，每人少 30 體力。</li>`
    : n.how === "rough" ? `<li class="down">${n.title}太亂了 ${fxChips(n.fx)}</li>` : `<li class="down">${{ boom: "吃案爆開", expire: "放到爛", missed: "漏接" }[n.how]}：${n.title} ${fxChips(n.fx)}</li>`;
  const mood = ["boom", "expire", "ticket", "bury", "missed", "deep", "incident", "quick"].find(k => r.log.includes(k) || r.news.some(n => n.how === k)) ?? "calm";
  show(`<h2>第 ${r.day} 天結束</h2><table>${[["業績", "score"], ["民心", "trust"], ["治安", "safe"]].map(([n, k]) => `<tr><th>${n}</th><td>${r.before[k]}</td><td>→</td><td><b>${now[k]}</b></td></tr>`).join("")}</table>
    ${r.news.length ? `<ul>${r.news.map(line).join("")}</ul>` : `<p>今晚沒有壞消息。大家都不太習慣。</p>`}
    ${r.mail.map(id => doc(id)).map(f => `<div class="file"><i>信箱・${f.kind}</i><b>${f.title}</b><p>${f.text}</p></div>`).join("")}
    <p class="chat">「${say(CHATTER[mood])}」<small>路過網友</small></p>${s.ending ? btn("ending", "接受現實", "main red") : btn("close", "打開檔案庫", "main")}`, "folder");
}
function memo() {
  const wei = SUSPECTS.find(x => x.id === "wei");
  show(`<h2>第 ${s.day} 天早上</h2><div class="memo">${pic(wei)}<div><b>魏副局長</b><p>${fill(MEMOS[s.day])}</p></div></div>${s.day === 1 ? `<p>點警員選人，再點地圖上的案件，警車就會開過去，也可以直接用拖的。準備好了按「開始」，時間才會走。</p><p>第 ${R.mid.day} 天晚上看期中業績，要有 ${R.mid.score}。民心歸零就下台。</p>` : ""}${btn("close", "開工", "main")}`, "folder");
}
function accuseSheet() {
  show(`<h2>誰是老K？</h2><p>你串起了 <b>${s.links.length}/${LINKS.length}</b> 條推論。${s.links.length < R.need ? "證據還很薄，回去再連連看也可以。" : !s.links.includes("slot") ? "還沒查出那個車位是誰的，現在指認只能靠猜。" : ""}只能指認一次。</p>
    <div class="crew">${SUSPECTS.map(p => `<button type="button" class="cop" data-act="blame" data-id="${p.id}">${pic(p)}<span><b>${p.name}</b><small>${p.job}</small><small>${p.line}</small></span></button>`).join("")}</div>
    <div class="row">${btn("blame", "誰都不指認，交報表就好", "", 'data-id=""')}${btn("close", "再看一下檔案")}</div>`, "folder");
}
function schoolSheet(id) {
  const o = id && G.officerOf(id);
  show(o ? `<h2>${o.name}要學什麼？</h2><div class="ways">${Object.entries(PERK).filter(([k]) => k !== o.skill).map(([k, [n, d]]) => `<button type="button" class="way" data-act="learn" data-id="${id}" data-how="${k}"><b>${n}</b><small>${d}</small></button>`).join("")}</div>${btn("school", "換一個人")}`
    : `<h2>派誰去進修？</h2><div class="crew">${OFFICERS.map(o => { const k = s.crew[o.id].perk; return `<button type="button" class="cop" data-act="school" data-id="${o.id}" ${k ? "disabled" : ""}>${pic(o)}<span><b>${o.name}</b> <mark class="${o.skill}">${SKILLS[o.skill]}</mark><small>${k ? `已經學了${PERK[k][0]}` : o.line}</small></span></button>`; }).join("")}</div>${btn("close", "晚點再說")}`, "folder");
}
function chaseSheet() {
  show(`<div class="stamp deep">證據確鑿</div><h2>${G.tell(s, "{K}")}要跑了</h2><p>證據全部對上。消息走漏，他正衝向地下停車場那台深藍轎車。</p><p>先把六個人藏到路上埋伏，路口附近不能停，他會起疑。準備好就發動，他會挑警車最少的那條路衝，<b>要三台車同時靠近才圍得住</b>。</p>${btn("close", "全員出動", "main")}`, "folder");
}
function ending() {
  if (s.ending !== "escape" && !s.counted) { s.counted = true; write("city-runs", TRY.runs + 1); }
  write("city-endings", [...new Set([...TRY.ends, s.ending])]);
  const e = ENDINGS[s.ending], n = Object.values(s.cases).reduce((m, c) => (m[c.state] = (m[c.state] ?? 0) + 1, m), {});
  SFX[s.ending === "truth" ? "link" : "stamp"]();
  show(`<div class="stamp ${s.ending === "truth" ? "deep" : "bury"}">${e.stamp}</div><h2>${e.title}</h2><p>${G.tell(s, e.text)}</p>
    <table><tr><th>業績</th><td>${s.score}</td><th>民心</th><td>${s.trust}</td></tr><tr><th>推論</th><td>${s.links.length}/${LINKS.length}</td><th>檔案</th><td>${s.files.length}/${Object.keys(FILES).length}</td></tr><tr><th>深入</th><td>${(n.deep ?? 0) + (n.reopened ?? 0)}</td><th>速結</th><td>${n.quick ?? 0}</td></tr><tr><th>突發</th><td>${s.log.filter(l => l.how === "incident").length}</td><th>漏接</th><td>${s.log.filter(l => l.how === "missed").length}</td></tr></table>
    ${s.ending === "truth" ? "" : `<p class="chat">${s.ending === "escape" ? "他還沒跑遠。" : "老K還在這座城市裡。"}</p>`}<p class="chat">結局收集 ${TRY.ends.length}/${Object.keys(ENDINGS).length}。下一輪的老K會換人，突發狀況也不一樣。</p><div class="row">${s.ending === "escape" ? btn("retry", "重新圍捕", "main") : ""}${btn("new", "重新上任", s.ending === "escape" ? "" : "main")}<a class="btn" href="/">回大廳</a></div>`, "folder end");
}

// ---- 操作 ----
const last = {}; // 同一個人不要一直講話
function send(ids, to) {
  const r = G.order(s, ids, to); if (r.error) { call(r.error, "bad"); return; }
  if (s.phase === "chase") { SFX.go(); if (s.chase.go) call(`<b>${names(ids)}</b>${to === "k" ? "追上去" : "去前面堵"}。「${RADIO.chase[ids.at(-1)]}」`); sel.clear(); save(); return; }
  SFX.go(); const j = typeof to === "string" && G.jobOf(s, to), who = ids[ids.length - 1];
  call(`<b>${names(ids)}</b>${to === "hq" ? "回總部" : j ? `前往「${j.title}」` : `去${G.beside(...G.snap(...to)).map(d => DISTRICTS[d].name).join("和")}中間站崗`}。${last[who] === s.time ? "" : `「${RADIO[to === "hq" ? "home" : "go"][who]}」`}`);
  last[who] = s.time; sel.clear(); save();
}
const setSpeed = v => { speed = v; if (v) wanted = v; else if (s) save(); };
// 切走或關掉分頁：先存檔、先暫停，回來不會發現城市已經燒了
addEventListener("pagehide", () => { if (s) save(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && onMap() && !s.ending) { setSpeed(0); paintOps(); } });
function finishDay() { G.endDay(s); setSpeed(0); picked = []; flash = ""; sel.clear(); save(); report(); }
const ACT = {
  new() { s = G.create(TRY.runs); tab = "cases"; picked = []; flash = ""; radio = []; sel.clear(); setSpeed(0); close(); save(); call("報到完畢，六台車都在總部。"); memo(); },
  resume() { s = resume; radio = []; setSpeed(0); close(); if (s.ending) return ending(); if (onMap()) call("回到崗位。按「開始」繼續。"); },
  tab(d) { tab = d.id; }, close,
  unit(d) { if (dlg.open || !onMap()) return; if (sel.has(d.id)) sel.delete(d.id); else sel.add(d.id); SFX.tap(); },
  all() { OFFICERS.forEach(o => sel.add(o.id)); SFX.tap(); }, none() { sel.clear(); }, recall() { send([...sel], "hq"); },
  boss() { if (sel.size) send([...sel], "k"); else { OFFICERS.forEach(o => sel.add(o.id)); SFX.tap(); } },
  launch() { const r = G.launch(s); if (r.error) return call(r.error, "bad"); sel.clear(); SFX.alarm(); call("深藍轎車衝出來了！左後燈是破的，就是他！", "bad"); setSpeed(1); },
  retry() { G.retry(s); radio = []; sel.clear(); setSpeed(0); save(); chaseSheet(); },
  school(d) { schoolSheet(d.id); }, learn(d) { const r = G.train(s, d.id, d.how); save(); if (r.error) return close(); SFX.clear(); show(`<div class="stamp deep">結訓</div><h2>${G.officerOf(d.id).name}學會${PERK[d.how][0]}了</h2><p>${PERK[d.how][1]}。明天就派得上用場。</p>${btn("close", "很好", "main")}`, "folder"); },
  hq() { if (s.phase === "chase") return; if (sel.size) send([...sel], "hq"); else call("總部：點警員選人，再點這裡，就能叫他們回來休息。"); },
  job(d, onMap) { if (sel.size && onMap) send([...sel], d.id); else jobSheet(d.id); },
  method(d) { G.method(s, d.id, d.how); save(); jobSheet(d.id); dlg.querySelector(`[data-how=${d.how}]`)?.focus(); },
  send(d) { close(); send([...sel], d.id); }, auto(d) { const { ids } = nearest(G.jobOf(s, d.id)); close(); if (ids.length) send(ids, d.id); },
  burySheet(d) { burySheet(d.id); }, bury(d) { const r = G.bury(s, d.id); save(); if (r.error) close(); else result("bury", d.id, r); },
  ticket() { const on = ![...sel].every(i => s.crew[i].ticket); for (const i of sel) G.ticket(s, i, on); call(on ? `<b>${names([...sel])}</b>開始狂開罰單，業績會漲，民心會掉。` : `<b>${names([...sel])}</b>改回巡邏。`); sel.clear(); },
  cold(d) { const r = G.reopen(s, d.id); if (r.error) return; tab = "cases"; call(`「${G.caseOf(d.id).title}」重啟，地圖上多了一個舊案。`); save(); jobSheet(d.id); },
  speed(d) { setSpeed(+d.id); },
  end() { const left = G.jobs(s).length; if (!dlg.open) return show(`<h2>現在就收工？</h2><p>${left ? `還有 ${left} 件事沒處理，` : ""}今天還沒發生的突發狀況也會算漏接。沒辦完的案子進度會留著，放第二天就爛了。</p><div class="row">${btn("end", "收工", "main")}${btn("close", "再撐一下")}</div>`, "folder"); finishDay(); },
  next() { G.nextDay(s); tab = "cases"; radio = []; save(); call(`第 ${s.day} 天，全員到齊。`); memo(); },
  pick(d) {
    const i = picked.indexOf(d.id); flash = "";
    if (i >= 0) picked.splice(i, 1); else picked.push(d.id);
    if (picked.length < 2) return SFX.tap();
    const r = G.link(s, ...picked); picked = [];
    if (r.link) { SFX.link(); save(); show(`<div class="stamp deep">連上了</div><h2>${G.tell(s, r.link.title)}</h2><p>${G.tell(s, r.link.text)}</p><p>推論 <b>${s.links.length}/${LINKS.length}</b></p>${btn("close", "記下來", "main")}`, "folder"); }
    else { SFX.miss(); save(); flash = r.error ?? "這兩份對不起來。你盯著它們看，它們也盯著你看。"; }
  },
  accuse: accuseSheet, blame(d) { const r = G.accuse(s, d.id || null); save(); if (r === "chase") { radio = []; sel.clear(); setSpeed(0); chaseSheet(); } else ending(); }, ending,
};
// 地圖空白處：有選人就派去最近的馬路站崗
function mapSpot(x, y) { const r = $("map").getBoundingClientRect(); return unplace((x - r.left) / r.width, (y - r.top) / r.height); }
let dragged = false;
document.addEventListener("click", e => {
  if (dragged) { dragged = false; e.preventDefault(); return; }
  const b = e.target.closest("[data-act]");
  if (!b) { if (sel.size && onMap() && $("city").contains(e.target)) { send([...sel], mapSpot(e.clientX, e.clientY)); render(); } return; }
  if (b.disabled) return;
  const act = b.dataset.act, id = b.dataset.id, inDesk = $("desk").contains(b);
  ACT[act]({ ...b.dataset }, $("city").contains(b));
  render();
  if (inDesk && !dlg.open) $("desk").querySelector(`[data-act="${act}"][data-id="${id}"]`)?.focus({ preventScroll: true });
  if (flash) $("flash")?.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  if (["next", "end", "new", "resume", "blame", "retry"].includes(act)) scrollTo(0, 0), $("desk").scrollTop = 0;
});
// 拖曳派人：從頭像拖到地圖上放開。拖的人有被選到，就整隊一起去
let drag = null, held = false;
document.addEventListener("pointerdown", e => { held = true; dragged = false; const b = e.target.closest?.(".chip, .unit"); if (b && onMap() && e.button === 0) drag = { id: b.dataset.id, x: e.clientX, y: e.clientY, p: e.pointerId }; });
document.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.p) return;
  if (!drag.ghost) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return; drag.ids = sel.has(drag.id) ? [...sel] : [drag.id]; drag.ghost = node("div", { className: "ghost" }, drag.ids.map(i => pic(G.officerOf(i))).join("")); document.body.append(drag.ghost); }
  drag.ghost.style.translate = `${e.clientX}px ${e.clientY}px`;
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pin, .hq, .boss"); if (drag.over !== over) { drag.over?.classList.remove("aim"); over?.classList.add("aim"); drag.over = over; }
});
const drop = e => {
  held = false; if (!drag || e.pointerId !== drag.p) return; const d = drag; drag = null; if (!d.ghost) return;
  d.ghost.remove(); d.over?.classList.remove("aim"); dragged = true; setTimeout(() => dragged = false, 60);
  if (e.type === "pointercancel") return;
  const r = $("city").getBoundingClientRect();
  if (d.over) send(d.ids, d.over === hq ? "hq" : d.over === boss ? "k" : d.over.dataset.id); else if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) send(d.ids, mapSpot(e.clientX, e.clientY));
  render();
};
document.addEventListener("pointerup", drop); document.addEventListener("pointercancel", drop);
document.addEventListener("keydown", e => {
  if (!onMap() || dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key >= "1" && e.key <= "6") ACT.unit({ id: OFFICERS[e.key - 1].id }); else if (e.key === "Escape") sel.clear(); else if (e.key === " " && !e.target.closest("button, a")) { e.preventDefault(); if (s.phase === "day" || s.chase.go) setSpeed(speed ? 0 : wanted); } else return;
  render();
});
// 結局不能用 Esc 關掉，不然會卡在沒有下一步的畫面
dlg.addEventListener("cancel", e => { if (s?.ending) e.preventDefault(); });
$("mute").onclick = () => { muted = !muted; write("city-mute", muted); render(); SFX.tap(); };

// ---- 時間在走：每分鐘問引擎發生了什麼 ----
function happen(ev) {
  const where = e => DISTRICTS[e.at].name;
  if (ev.type === "case") { SFX.alarm(); setSpeed(0); call(`新案件：<b>${G.caseOf(ev.id).title}</b>，${DISTRICTS[G.caseOf(ev.id).at].name}。時間先幫你暫停。`, "bad"); }
  if (ev.type === "incident") { const j = G.jobOf(s, ev.id); SFX.alarm(); call(`突發：<b>${j.title}</b>，${where(j)}，要 ${j.need} 個人，${hhmm(j.st.until)} 前。`, "bad"); }
  if (ev.type === "cleared") { SFX.clear(); call(`<b>${ev.title}</b>解決了，辛苦${names(ev.who)}。`, "good"); }
  if (ev.type === "missed") { SFX.miss(); call(`<b>${ev.title}</b>沒人到場，${where(ev)}的人很不爽。`, "bad"); }
  if (ev.type === "tired") call(`<b>${G.officerOf(ev.who).name}</b>：「${RADIO.tired}」`, "bad");
  if (ev.type === "arrive" && ev.goal !== "road" && ev.goal !== "hq" && G.status(s, ev.who) === "wait") call(`<b>${G.officerOf(ev.who).name}</b>到了，但人手不夠，等支援。`, "bad");
  const way = i => G.beside(...G.EXITS[i]).map(d => DISTRICTS[d].name).join("和");
  if (ev.type === "hit") { SFX.stamp(); call(`<b>${names(ev.who)}</b>擋住他了！快，還差 ${R.chase.need - ev.who.length} 台！`, "good"); }
  if (ev.type === "loose") { SFX.alarm(); call(ev.turned ? `他轉向了，往${way(ev.exit)}中間衝！` : "他撞開缺口，繼續往前衝！", "bad"); }
  if (ev.type === "caught") { SFX.link(); call(`<b>${names(ev.who)}</b>圍住了！`, "good"); }
  if (ev.type === "escape") SFX.miss();
  if (ev.type === "solved") { call(`<b>${G.caseOf(ev.id).title}</b>處理完畢。`, "good"); result(ev.how, ev.id, ev); }
}
const turbo = Math.min(20, +new URLSearchParams(location.search).get("turbo") || 1); // 測試用快轉
let due = 0, stale = false;
function advance(dt) {
  if (!onMap() || s.ending || !speed || dlg.open) return;
  due += dt * (s.phase === "chase" ? speed === 3 ? 4 : 1.7 : speed === 3 ? 20 : 7) * turbo;
  while (due >= 1 && speed && !dlg.open) {
    due--; const list = G.tick(s); list.forEach(happen); if (list.length) stale = true;
    if (s.phase === "day" && s.time % 30 === 0) save();
    if (s.ending) { save(); if (!dlg.open) ending(); stale = true; return; }
    if (s.phase === "day" && s.time >= R.minutes && !dlg.open) { finishDay(); stale = true; return; }
  }
}
// 最後一分鐘剛好有結案報告：關掉報告才收工
dlg.addEventListener("close", () => { if (s?.phase === "day" && !s.ending && s.time >= R.minutes) { finishDay(); render(); } });

// ---- 地圖動畫：一秒二十格，省電 ----
const city = drawCity(), ctx = $("map").getContext("2d"), idle = { bank: 70, port: 55, old: 45, night: 80 };
let prev = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (t - prev < 48 || document.hidden) return;
  const dt = Math.min(.25, (t - prev) / 1000); prev = t; advance(dt);
  const day = onMap(), hunt = s?.phase === "chase";
  if (day) { paintOps(); meters(); if (stale && !held) { stale = false; render(); } }
  const crowd = {}, cars = !day ? [] : OFFICERS.filter(o => G.status(s, o.id) !== "hq").map(o => { const u = s.crew[o.id], k = `${u.x},${u.y}`, n = u.path.length ? 0 : crowd[k] = (crowd[k] ?? -1) + 1; return { x: u.x, y: u.y, path: u.path, on: sel.has(o.id), busy: G.status(s, o.id) === "work", dx: n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 9 : 0, dy: 0 }; });
  if (hunt && s.chase.go) cars.push({ ...s.chase, path: [], boss: true, busy: s.chase.stall });
  paintCity(ctx, city, calm.matches ? 0 : t / 1000, s?.safe ?? idle, hunt ? s.chase.go ? [{ x: G.EXITS[s.chase.exit][0], y: G.EXITS[s.chase.exit][1], urgent: true }] : [] : day ? G.jobs(s).map(j => ({ ...G.SLOTS[j.slot], urgent: j.kind === "incident" })) : [], day && !hunt ? Math.max(0, (s.time - 480) / 240) : 1, cars);
}
requestAnimationFrame(frame);
render();
