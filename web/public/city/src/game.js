// 《治安不太好》規則引擎：一分鐘一步、沒有亂數、不碰畫面，測試直接跑這份
import { beside, route as way, snap } from "./layout.js";
import { CASES, CULPRITS, DISTRICTS, FILES, INCIDENTS, LINKS, MAIL, OFFICERS, SAW, SUSPECTS } from "./data.js";
import { pair } from "./witness.js";

export const RULES = {
  version: 3, days: 7, guesses: 3,
  open: 8, minutes: 720, // 08:00 到 20:00
  mid: { day: 3, score: 70 }, goal: 200,
  need: 4, // 指控要串起幾條推論
  start: { trust: 55, safe: { bank: 60, port: 52, old: 46, night: 55 } },
  drift: 8, // 每晚每區自己變差多少
  rough: 30, // 低於這個，晚上會扣民心
  speed: 1.2, fast: 2, // 一分鐘開多遠；機動組比較快
  skilled: 1.6, tired: .4, // 辦案效率：專長對、累倒
  energy: { work: .26, move: .08, field: .05, home: .22, night: 40 }, // 每分鐘扣／補多少體力
  incidents: [0, 2, 3, 4, 5, 6, 6, 6], window: 170,
  train: [2, 4, 6], drive: 1.35, iron: .6, // 哪幾晚有進修名額；車技、體力加成
  chase: { speed: 1.9, reach: 5, need: 3, clear: 30, stall: 6, cool: 16 }, // 圍捕：老K車速、多近算圍住、要幾台、不能離路口太近、被擋一次停多久、多久內不會再被擋
  tip: { good: .3, bad: 60 }, // 信對人：進度加三成；信錯人：白忙幾人分鐘
  patrol: 80, ticket: 40, // 站崗幾分鐘見效一次
};

// 各種結果的代價，畫面和結算都讀這裡，不會寫的跟算的不一樣
export function effect(how, sev, was) {
  if (how === "quick") return { score: 6 + 3 * sev, trust: -2, safe: 2 + sev };
  if (how === "deep") return { score: 4 + 2 * sev, trust: 2 + sev, safe: 4 + 2 * sev };
  if (how === "bury") return { score: 4 + sev, trust: 0, safe: 0 };
  if (how === "boom") return { score: -(6 + 2 * sev), trust: -(6 + 2 * sev), safe: -(6 + sev) };
  if (how === "expire") return { score: 0, trust: -(2 + sev), safe: -(4 + 2 * sev) };
  if (how === "incident") return { score: 2 + sev, trust: 1, safe: 2 };
  if (how === "missed") return { score: 0, trust: -(1 + sev), safe: -(3 + 2 * sev) };
  if (how === "reopen" && was === "bury") return { score: -(4 + sev), trust: -3, safe: 2 }; // 承認吃案：業績吐回去
  if (how === "reopen") return { score: -2, trust: 2, safe: 2 };
}
// 要花多少「人分鐘」
export const effort = (how, sev) => how === "deep" ? 380 + 130 * sev : how === "quick" ? 110 + 50 * sev : how === "reopen" ? 260 : 50 + 40 * sev;

// ---- 地圖：十字路，總部在路口。每條路夾在兩區中間，沿路十二個停車點，先用外圍的，車才有路可以跑 ----
export { beside, snap };
export const HQ = [66, 66];
const ARMS = [[0, -1, ["bank", "port"]], [-1, 0, ["bank", "old"]], [1, 0, ["port", "night"]], [0, 1, ["old", "night"]]];
// 每區三個出事地點，散在巷子裡
const SIGN = { bank: [-1, -1], port: [1, -1], old: [-1, 1], night: [1, 1] };
export const SLOTS = [[31, 14], [14, 31], [31, 31]].flatMap(([a, b]) => Object.entries(SIGN).map(([d, [x, y]]) => ({ x: 66 + x * a, y: 66 + y * b, by: [d] })));
const route = (u, x, y) => way(u.x, u.y, x, y);

export const caseOf = id => CASES.find(c => c.id === id);
export const officerOf = id => OFFICERS.find(o => o.id === id);
const hash = n => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return (n ^ n >>> 15) >>> 0; };
const cap = n => Math.max(0, Math.min(100, n));

// seed：第幾輪。決定老K是誰、突發狀況怎麼排；同一輪永遠一樣
export function create(seed = 0) {
  const s = {
    v: RULES.version, seed, culprit: Object.keys(CULPRITS)[seed % 4], trains: 0, chase: null, day: 1, time: 0, phase: "day", score: 0, trust: RULES.start.trust, safe: { ...RULES.start.safe },
    crew: Object.fromEntries(OFFICERS.map(o => [o.id, { energy: 100, x: HQ[0], y: HQ[1], path: [], goal: "hq", ticket: false, post: 0 }])),
    cases: {}, incidents: [], files: [], links: [], guesses: 0, log: [], report: null, ending: null, midFail: false,
  };
  open(s);
  return s;
}
function open(s) { s.time = 0; s.dawn = { score: s.score, trust: s.trust, safe: avgSafe(s) }; s.incidents = []; spawn(s); }

// 今天會冒出哪些突發狀況：照日期算好，同一天永遠一樣
export function plan(day, seed = 0) {
  const n = RULES.incidents[day], keys = Object.keys(DISTRICTS);
  return Array.from({ length: n }, (_, i) => { const h = hash(day * 97 + i * 13 + 5 + seed * 1009); return { id: `i${day}${i}`, kind: (day * 5 + i * 7 + seed * 3) % INCIDENTS.length, at: keys[(h >>> 4) % 4], time: 110 + Math.round((RULES.minutes - 280) * (i + (h % 60) / 100) / n) }; });
}
function slot(s, at) {
  const used = new Set(jobs(s).map(j => j.slot)), all = SLOTS.map((_, i) => i).filter(i => !used.has(i));
  return all.find(i => SLOTS[i].by.includes(at)) ?? all[0] ?? 0;
}
function spawn(s) {
  const ev = [];
  for (const c of CASES) if (c.day === s.day && (c.hour - RULES.open) * 60 === s.time) { s.cases[c.id] = { state: "open", day: s.day, slot: slot(s, c.at), how: "deep", work: 0, pro: 0 }; ev.push({ type: "case", id: c.id }); }
  for (const i of plan(s.day, s.seed)) if (i.time === s.time) { s.incidents.push({ id: i.id, kind: i.kind, at: i.at, slot: slot(s, i.at), until: s.time + RULES.window, work: 0, state: "open" }); ev.push({ type: "incident", id: i.id }); }
  return ev;
}

// 地圖上現在可以派人去的地方
export function jobs(s) {
  const list = [];
  for (const c of CASES) { const st = s.cases[c.id]; if (st?.slot != null) list.push({ id: c.id, kind: "case", title: c.title, at: c.at, sev: c.sev, slot: st.slot, need: st.re ? 1 : c.need ?? 1, how: st.re ? "reopen" : st.how, skill: c.skill, st }); }
  for (const i of s.incidents) if (i.state === "open") { const k = INCIDENTS[i.kind]; list.push({ id: i.id, kind: "incident", title: k.title, at: i.at, sev: k.need, slot: i.slot, need: k.need, how: "incident", st: i }); }
  return list;
}
export const jobOf = (s, id) => jobs(s).find(j => j.id === id);
export const present = (s, id) => OFFICERS.filter(o => s.crew[o.id].goal === id && !s.crew[o.id].path.length);
export const heading = (s, id) => OFFICERS.filter(o => s.crew[o.id].goal === id);
export function status(s, id) {
  const u = s.crew[id];
  if (u.path.length) return "move";
  if (u.goal === "hq") return "hq";
  if (u.goal === "road") return u.ticket ? "ticket" : "patrol";
  const j = jobOf(s, u.goal); return j && present(s, j.id).length < j.need ? "wait" : "work";
}
export const has = (s, id, skill) => !!skill && (officerOf(id).skill === skill || s.crew[id].perk === skill);
const skilled = (s, o, j) => has(s, o.id, j.skill);
export const rate = (s, o, j) => (skilled(s, o, j) ? RULES.skilled : 1) * (s.crew[o.id].energy <= 0 ? RULES.tired : 1);
export const progress = j => Math.min(1, j.st.work / effort(j.how, j.sev));
export const distance = (u, x, y) => { let d = 0, a = u.x, b = u.y; for (const [i, j] of route(u, x, y)) { d += Math.abs(i - a) + Math.abs(j - b); a = i; b = j; } return d; };
export const pace = (s, id) => (has(s, id, "force") ? RULES.fast : RULES.speed) * (s.crew[id].perk === "drive" ? RULES.drive : 1) * (s.crew[id].energy <= 0 ? .5 : 1);

// ---- 指令 ----
const live = s => s.phase === "day" && !s.ending, busy = s => ["day", "chase"].includes(s.phase) && !s.ending;
// to："hq"、案件或突發的 id、或路上的 [x, y]（站崗巡邏）
export function order(s, ids, to) {
  if (!busy(s)) return { error: "現在不能派人" };
  if (!ids.length || ids.some(i => !s.crew[i])) return { error: "先選人" };
  if (s.phase === "chase") return deploy(s, ids, to);
  const j = typeof to === "string" && to !== "hq" ? jobOf(s, to) : null;
  if (!Array.isArray(to) && to !== "hq" && !j) return { error: "那邊已經沒事了" };
  const [x, y] = Array.isArray(to) ? snap(...to) : j ? [SLOTS[j.slot].x, SLOTS[j.slot].y] : HQ;
  for (const id of ids) {
    const u = s.crew[id]; u.goal = j ? j.id : to === "hq" ? "hq" : "road"; u.post = 0; u.ticket = false;
    u.path = u.x === x && u.y === y ? [] : route(u, x, y);
  }
  return { ok: true };
}
export function method(s, id, how) { const st = s.cases[id]; if (!live(s) || st?.state !== "open" || !["deep", "quick"].includes(how)) return { error: "現在不能改" }; st.how = how; return { ok: true }; }
export function ticket(s, id, on) { const u = s.crew[id]; if (!live(s) || !u || u.goal !== "road") return { error: "要先到路上站崗" }; u.ticket = !!on; u.post = 0; return { ok: true }; }
export function bury(s, id) {
  const st = s.cases[id]; if (!live(s) || st?.state !== "open") return { error: "這件已經處理過了" };
  const c = caseOf(id), fx = effect("bury", c.sev); close(s, id); st.state = "bury"; st.day = s.day; apply(s, fx, c.at); note(s, "bury", { id });
  return { fx };
}
// 還能重啟的舊案：辦完但沒拿到檔案的、吃掉的、放到爛的。隔天才能重啟，不然「吃案＋馬上重啟」會比深入調查還划算
export const coldCases = s => CASES.filter(c => { const st = s.cases[c.id]; return st && st.state !== "open" && !st.re && st.day < s.day && !s.files.includes(c.file); });
export function reopen(s, id) {
  if (!live(s) || !coldCases(s).some(c => c.id === id)) return { error: "這件今天不能重啟" };
  const st = s.cases[id]; st.slot = slot(s, caseOf(id).at); st.re = true; st.work = 0; st.pro = 0;
  return { ok: true };
}
// ---- 目擊者：新案件才有，要有警員在現場才問得到，每件只能信一個 ----
export const witnesses = (s, id) => pair(s.seed ?? 0, id, SAW[id]);
export const canAsk = (s, id) => { const st = s.cases[id]; return live(s) && st?.state === "open" && st.slot != null && !st.tip; };
export function trust(s, id, who) {
  const st = s.cases[id], w = canAsk(s, id) && witnesses(s, id).find(x => x.who === who);
  if (!w) return { error: "現在問不到" }; if (!present(s, id).length) return { error: "要有警員在現場才問得到" };
  const all = effort(st.how, caseOf(id).sev); st.tip = w.honest ? "good" : "bad"; st.work = w.honest ? Math.min(all - 1, st.work + all * RULES.tip.good) : Math.max(0, st.work - RULES.tip.bad);
  s.tips = (s.tips ?? 0) + (w.honest ? 1 : 0); return { ok: true, honest: w.honest, why: w.why };
}
export const openCases = s => CASES.filter(c => s.cases[c.id]?.state === "open");

function apply(s, fx, at) { s.score = Math.max(0, s.score + fx.score); s.trust = cap(s.trust + fx.trust); s.safe[at] = cap(s.safe[at] + fx.safe); }
function note(s, how, extra) { s.log.push({ day: s.day, how, ...extra }); }
function give(s, id) { if (s.files.includes(id)) return null; s.files.push(id); return id; }
// 事情結束，還在那裡（或正趕過去）的人原地改成站崗
function close(s, id) {
  if (s.cases[id]) { s.cases[id].slot = null; s.cases[id].re = false; }
  for (const o of heading(s, id)) { const u = s.crew[o.id]; u.goal = "road"; u.post = 0; if (u.path.length && u.x === HQ[0] && u.y === HQ[1]) { u.goal = "hq"; u.path = []; } }
}
function over(s) { if (s.ending) return; if (s.trust <= 0) s.ending = "fired"; else if (Object.values(s.safe).every(v => v <= 0)) s.ending = "chaos"; }

const drain = u => u.perk === "iron" ? { ...RULES.energy, work: RULES.energy.work * RULES.iron, move: RULES.energy.move * RULES.iron, field: RULES.energy.field * RULES.iron } : RULES.energy;
function drive(u, go) {
  while (go > 0 && u.path.length) {
    const [x, y] = u.path[0], d = Math.abs(x - u.x) + Math.abs(y - u.y);
    if (d <= go) { u.x = x; u.y = y; go -= d; u.path.shift(); } else { u.x += Math.sign(x - u.x) * go; u.y += Math.sign(y - u.y) * go; go = 0; }
  }
}
// ---- 時間往前一分鐘，回傳這一分鐘發生的事 ----
export function tick(s) {
  if (s.phase === "chase") return pursue(s);
  if (!live(s) || s.time >= RULES.minutes) return [];
  s.time++;
  const ev = spawn(s);
  for (const o of OFFICERS) {
    const u = s.crew[o.id], was = u.energy, E = drain(u);
    if (u.path.length) {
      drive(u, pace(s, o.id));
      u.energy = cap(u.energy - E.move);
      if (!u.path.length) ev.push({ type: "arrive", who: o.id, goal: u.goal });
    } else if (u.goal === "hq") u.energy = cap(u.energy + E.home);
    else if (u.goal === "road") {
      u.energy = cap(u.energy - E.field);
      if (++u.post >= (u.ticket ? RULES.ticket : RULES.patrol)) {
        u.post = 0;
        if (u.ticket) { s.score += 1; s.ticketed = (s.ticketed ?? 0) + 1; if (s.ticketed % 2 === 0) s.trust = cap(s.trust - 1); if (s.log.at(-1)?.how !== "ticket") note(s, "ticket"); }
        else for (const d of beside(u.x, u.y)) s.safe[d] = cap(s.safe[d] + 1);
      }
    }
    if (was > 0 && u.energy <= 0) ev.push({ type: "tired", who: o.id });
  }
  for (const j of jobs(s)) {
    const on = present(s, j.id);
    if (on.length >= j.need && (j.how !== "reopen" || on.some(o => skilled(s, o, j)))) for (const o of on) {
      const E = drain(s.crew[o.id]); j.st.work += rate(s, o, j); s.crew[o.id].energy = cap(s.crew[o.id].energy - E.work);
      if (s.crew[o.id].energy <= 0 && s.crew[o.id].energy + E.work > 0) ev.push({ type: "tired", who: o.id });
      if (skilled(s, o, j)) j.st.pro = (j.st.pro ?? 0) + 1;
    }
    if (j.st.work >= effort(j.how, j.sev)) ev.push(finish(s, j, on));
    else if (j.kind === "incident" && s.time >= j.st.until) { const fx = effect("missed", j.sev); j.st.state = "missed"; close(s, j.id); apply(s, fx, j.at); note(s, "missed", { id: j.id }); ev.push({ type: "missed", title: j.title, at: j.at, fx }); }
  }
  over(s);
  if (s.time >= RULES.minutes) ev.push({ type: "dusk" });
  return ev;
}
function finish(s, j, on) {
  const fx = effect(j.how, j.sev, j.st.state), who = on.map(o => o.id);
  close(s, j.id); apply(s, fx, j.at); note(s, j.how, { id: j.id });
  if (j.kind === "incident") { j.st.state = "done"; return { type: "cleared", title: j.title, at: j.at, fx, who }; }
  // 專長的人至少要在現場待滿半小時，路過不算；問到真的目擊者也找得到檔案
  const matched = j.how === "quick" || (j.st.pro ?? 0) >= 30 || (j.how === "deep" && j.st.tip === "good"), file = j.how !== "quick" && matched ? give(s, caseOf(j.id).file) : null;
  j.st.state = j.how === "reopen" ? "reopened" : j.how; j.st.day = s.day;
  return { type: "solved", id: j.id, how: j.how, fx, file, matched, who };
}

export const avgSafe = s => Math.round(Object.values(s.safe).reduce((a, b) => a + b) / 4);

export function endDay(s) {
  if (!live(s)) return null;
  const news = [], last = s.day === RULES.days, before = s.dawn;
  // 提早收工：還沒處理的突發算漏接，還沒發生的就當沒你的事也照扣，不然提早下班最划算
  for (const j of jobs(s)) if (j.kind === "incident") missed(j.title, j.at, j.sev);
  for (const p of plan(s.day, s.seed)) if (p.time > s.time) missed(INCIDENTS[p.kind].title, p.at, INCIDENTS[p.kind].need);
  function missed(title, at, sev) { const fx = effect("missed", sev); apply(s, fx, at); note(s, "missed"); news.push({ how: "missed", title, fx }); }
  s.incidents = [];
  for (const c of CASES) {
    // 早退的話，今天晚一點才會進來的案子留到明天早上
    if (c.day === s.day && !s.cases[c.id]) s.cases[c.id] = { state: "open", day: s.day, slot: slot(s, c.at), how: "deep", work: 0, pro: 0 };
    const st = s.cases[c.id]; if (!st) continue;
    if (st.re) { st.re = false; st.slot = null; }
    // 吃掉的案子兩天後爆開；最後一天一次清算
    if (st.state === "bury" && (s.day >= st.day + 2 || last)) gone(c, st, "boom");
    else if (st.state === "open" && (s.day > c.day || last)) gone(c, st, "expire");
  }
  function gone(c, st, how) { const fx = effect(how, c.sev); st.state = how; st.slot = null; apply(s, fx, c.at); note(s, how, { id: c.id }); news.push({ how, title: c.title, fx }); }
  for (const d in s.safe) {
    s.safe[d] = cap(s.safe[d] - RULES.drift);
    if (s.safe[d] < RULES.rough) { s.trust = cap(s.trust - 2); news.push({ how: "rough", title: DISTRICTS[d].name, fx: { score: 0, trust: -2, safe: 0 } }); }
  }
  for (const id in s.crew) Object.assign(s.crew[id], { x: HQ[0], y: HQ[1], path: [], goal: "hq", ticket: false, post: 0, energy: cap(s.crew[id].energy + RULES.energy.night) });
  if (s.day === RULES.mid.day) {
    s.midFail = s.score < RULES.mid.score;
    if (s.midFail) for (const id in s.crew) s.crew[id].energy = cap(s.crew[id].energy - 30);
    news.push({ how: s.midFail ? "midFail" : "midPass" });
  }
  if (RULES.train.includes(s.day)) s.trains++;
  const mail = (MAIL[s.day] ?? []).filter(id => give(s, id));
  s.report = { day: s.day, before, news, mail, log: s.log.filter(l => l.day === s.day).map(l => l.how) };
  s.phase = "night"; s.guesses = RULES.guesses;
  over(s);
  return s.report;
}

// 進修：每人一次。what＝另一種專長、"drive" 車技、"iron" 體力
export function train(s, id, what) {
  const u = s.crew[id];
  if (s.phase !== "night" || s.ending || !s.trains || !u || u.perk) return { error: "現在不能進修" };
  if (!["lab", "force", "talk", "drive", "iron"].includes(what) || what === officerOf(id).skill) return { error: "這個他已經會了" };
  u.perk = what; s.trains--; return { ok: true };
}

// 晚上把兩份檔案連起來。猜錯扣一次機會，重複的不扣
export function link(s, a, b) {
  if (s.phase !== "night" || s.ending) return { error: "晚上才有空想事情" };
  if (a === b || !s.files.includes(a) || !s.files.includes(b)) return { error: "要選兩份手上的檔案" };
  if (s.guesses <= 0) return { error: "今晚腦袋已經關機了" };
  const hit = LINKS.find(l => l.pair.includes(a) && l.pair.includes(b));
  if (hit && s.links.includes(hit.id)) return { error: "這條已經連過了" };
  if (hit) { s.links.push(hit.id); return { link: hit }; }
  s.guesses--;
  return { miss: true };
}
// 手上有其中一份檔案，才會冒出疑問
export const questions = s => LINKS.filter(l => !s.links.includes(l.id) && l.pair.some(f => s.files.includes(f)));

export function nextDay(s) {
  if (s.phase !== "night" || s.ending || s.day >= RULES.days) return false;
  s.day++; s.phase = "day";
  open(s);
  return true;
}

// 最後一晚：指控某人，或不指控（null）
export function accuse(s, who) {
  if (s.phase !== "night" || s.day !== RULES.days || s.ending) return null;
  s.accused = who;
  s.ending = who === null ? (s.score >= RULES.goal ? "award" : "desk")
    : who !== s.culprit ? "wrong" : s.links.length >= RULES.need && s.links.includes("slot") ? null : "weak";
  if (!s.ending) ambush(s);
  return s.ending ?? "chase";
}

// ---- 最終圍捕：證據齊了，老K開車逃。先埋伏六台車，再即時攔截 ----
export const EXITS = ARMS.map(([x, y]) => [66 + x * 62, 66 + y * 62]);
function ambush(s) {
  s.phase = "chase"; s.chase = { go: false, time: 0, x: HQ[0], y: HQ[1], exit: 0, stall: 0, cool: 0, hits: 0 };
  for (const u of Object.values(s.crew)) Object.assign(u, { x: HQ[0], y: HQ[1], path: [], goal: "hq", energy: 100, ticket: false });
}
// 被他跑了：證據還在，可以重新埋伏一次
export function retry(s) { if (s.ending !== "escape") return false; s.ending = null; ambush(s); return true; }
const armOf = u => { const x = u.x - 66, y = u.y - 66; return ARMS.findIndex(([a, b]) => Math.abs(x) > Math.abs(y) ? a * x > 0 : b * y > 0); };
export const placed = s => OFFICERS.filter(o => s.crew[o.id].goal !== "hq").length;
function deploy(s, ids, to) {
  const k = s.chase;
  if (!k.go) {
    if (!Array.isArray(to)) return { error: "先把人放到路上埋伏" };
    let [x, y] = snap(...to); const far = v => Math.abs(v - 66) >= RULES.chase.clear ? v : 66 + (v < 66 ? -1 : 1) * RULES.chase.clear;
    if (x === 66) y = far(y); else if (y === 66) x = far(x);
    for (const id of ids) Object.assign(s.crew[id], { x, y, path: [], goal: "road" });
    return { ok: true };
  }
  if (to === "hq") return { error: "現在沒有人想回總部" };
  for (const id of ids) { const u = s.crew[id]; if (to === "k") { u.goal = "k"; u.path = route(u, k.x, k.y); } else if (Array.isArray(to)) { u.goal = "road"; u.path = route(u, ...snap(...to)); } }
  return { ok: true };
}
export function launch(s) {
  if (s.phase !== "chase" || s.ending || s.chase.go) return { error: "現在不能發動" };
  if (placed(s) < OFFICERS.length) return { error: "六個人都要就定位" };
  s.chase.go = true; s.chase.exit = weakest(s); return { ok: true };
}
// 老K挑人最少的路，一樣少就挑近的
function weakest(s) {
  const k = s.chase, cost = EXITS.map(([x, y], i) => Object.values(s.crew).filter(u => armOf(u) === i).length * 22 + distance(k, x, y));
  return cost.indexOf(Math.min(...cost));
}
function pursue(s) {
  const k = s.chase, C = RULES.chase, ev = []; if (!k.go || s.ending) return ev;
  k.time++;
  for (const o of OFFICERS) { const u = s.crew[o.id]; if (u.goal === "k") u.path = distance(u, k.x, k.y) < 1 ? [] : route(u, k.x, k.y); drive(u, pace(s, o.id)); }
  const near = OFFICERS.filter(o => distance(s.crew[o.id], k.x, k.y) <= C.reach).map(o => o.id);
  if (near.length >= C.need) { s.ending = "truth"; ev.push({ type: "caught", who: near }); return ev; }
  if (k.cool > 0) k.cool--;
  if (k.stall > 0) { if (!--k.stall) { const was = k.exit; k.exit = weakest(s); ev.push({ type: "loose", exit: k.exit, turned: was !== k.exit }); } }
  else if (near.length && !k.cool) { k.stall = C.stall * near.length; k.cool = k.stall + C.cool; k.hits++; ev.push({ type: "hit", who: near }); }
  else {
    const c = { x: k.x, y: k.y, path: route(k, ...EXITS[k.exit]) }, mid = c.path.length > 1; drive(c, C.speed); k.x = c.x; k.y = c.y;
    if (mid && c.path.length < 2) { const was = k.exit; k.exit = weakest(s); if (was !== k.exit) ev.push({ type: "loose", exit: k.exit, turned: true }); }
    if (!c.path.length) { s.ending = "escape"; ev.push({ type: "escape", exit: k.exit }); }
  }
  return ev;
}

// 文字裡的 {K} {seat} 這類換成這一輪的老K
export function tell(s, text) {
  const c = CULPRITS[s.culprit], rest = Object.values(CULPRITS).filter(x => x !== c).map((x, i) => `P-0${[2, 3, 5][i]} ${x.seat}`);
  return text.replaceAll("{K}", SUSPECTS.find(x => x.id === s.culprit).name).replaceAll("{seats}", `${rest.join("、")}、<b>P-07 ${c.seat}</b>`).replaceAll("{seat}", c.seat).replaceAll("{gotcha}", c.gotcha).replaceAll("{truth}", c.truth);
}

export const valid = s => !!s && s.v === RULES.version && s.files.every(f => FILES[f]) && Object.keys(s.cases).every(caseOf);
