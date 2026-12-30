// 《治安不太好》規則引擎：純資料、沒有亂數、不碰畫面，測試直接跑這份
import { CASES, CULPRIT, DISTRICTS, FILES, LINKS, MAIL, OFFICERS } from "./data.js";

export const RULES = {
  version: 1, days: 7, energy: 2, guesses: 3,
  mid: { day: 3, score: 45 }, goal: 110,
  need: 4, // 指控要串起幾條推論
  start: { trust: 55, safe: { bank: 60, port: 52, old: 46, night: 55 } },
  drift: 4, // 每晚每區自己變差多少
  rough: 30, // 低於這個，晚上會扣民心
};

// 三種辦法的代價，畫面和結算都讀這裡，不會寫的跟算的不一樣
export function effect(how, sev, was) {
  if (how === "quick") return { score: 6 + 3 * sev, trust: -2, safe: 2 + sev };
  if (how === "deep") return { score: 4 + 2 * sev, trust: 2 + sev, safe: 4 + 2 * sev };
  if (how === "bury") return { score: 4 + sev, trust: 0, safe: 0 };
  if (how === "boom") return { score: -(6 + 2 * sev), trust: -(6 + 2 * sev), safe: -(6 + sev) };
  if (how === "expire") return { score: 0, trust: -(2 + sev), safe: -(4 + 2 * sev) };
  if (how === "patrol") return { score: 1, trust: 1, safe: 9 };
  if (how === "ticket") return { score: 7, trust: -5, safe: 1 };
  if (how === "reopen" && was === "bury") return { score: -(4 + sev), trust: -3, safe: 2 }; // 承認吃案：業績吐回去
  if (how === "reopen") return { score: -2, trust: 2, safe: 2 };
}
export const caseOf = id => CASES.find(c => c.id === id);
export const officerOf = id => OFFICERS.find(o => o.id === id);

export function create() {
  const s = {
    v: RULES.version, day: 1, phase: "day", score: 0, trust: RULES.start.trust, safe: { ...RULES.start.safe },
    crew: Object.fromEntries(OFFICERS.map(o => [o.id, { energy: RULES.energy, busy: false }])),
    cases: {}, files: [], links: [], guesses: 0, done: {}, log: [], report: null, ending: null, midFail: false,
  };
  open(s);
  return s;
}
function open(s) { s.dawn = { score: s.score, trust: s.trust, safe: avgSafe(s) }; for (const c of CASES) if (c.day === s.day) s.cases[c.id] = { state: "open", day: s.day }; }

const cap = n => Math.max(0, Math.min(100, n));
function apply(s, fx, at) { s.score = Math.max(0, s.score + fx.score); s.trust = cap(s.trust + fx.trust); s.safe[at] = cap(s.safe[at] + fx.safe); }
function send(s, ids) { for (const id of ids) { s.crew[id].busy = true; s.crew[id].energy--; } }
function give(s, id) { if (!id || s.files.includes(id)) return null; s.files.push(id); return id; }
function note(s, how, extra) { s.log.push({ day: s.day, how, ...extra }); }

export const free = (s, id) => !s.crew[id].busy && s.crew[id].energy > 0;
export const openCases = s => CASES.filter(c => s.cases[c.id]?.state === "open");
// 還能重啟的舊案：辦完但沒拿到檔案的、吃掉的、放到爛的。隔天才能重啟，不然「吃案＋馬上重啟」會比深入調查還划算
export const coldCases = s => CASES.filter(c => s.cases[c.id] && s.cases[c.id].state !== "open" && s.cases[c.id].day < s.day && !s.files.includes(c.file));

// how：quick 1 人、deep 2 人、bury 0 人、reopen 1 人（要對專長）
export function check(s, how, target, ids) {
  if (s.phase !== "day" || s.ending) return "現在不能派人";
  const need = { quick: 1, deep: 2, bury: 0, reopen: 1, patrol: 1, ticket: 1 }[how];
  if (need === undefined) return "沒有這種辦法";
  if (new Set(ids).size !== ids.length || ids.length !== need) return `要派 ${need} 個人`;
  if (ids.some(id => !s.crew[id] || !free(s, id))) return "有人今天沒辦法出勤";
  if (how === "patrol" || how === "ticket") {
    if (!DISTRICTS[target]) return "沒有這一區";
    return s.done[target] ? "這區今天派過人了" : null;
  }
  const c = caseOf(target), st = s.cases[target];
  if (!c || !st) return "沒有這個案子";
  if (how === "reopen") {
    if (!coldCases(s).includes(c)) return "這件今天不能重啟";
    return ids.some(id => officerOf(id).skill === c.skill) ? null : "重啟舊案要派對專長的人";
  }
  return st.state === "open" ? null : "這件已經處理過了";
}

export function act(s, how, target, ids = []) {
  const bad = check(s, how, target, ids);
  if (bad) return { error: bad };
  send(s, ids);
  if (how === "patrol" || how === "ticket") {
    const fx = effect(how); s.done[target] = how; apply(s, fx, target); note(s, how, { at: target });
    return over(s, { how, fx });
  }
  const c = caseOf(target), st = s.cases[target], fx = effect(how, c.sev, st.state);
  let file = null, matched = true;
  if (how === "deep") { matched = ids.some(id => officerOf(id).skill === c.skill); if (matched) file = give(s, c.file); }
  if (how === "reopen") file = give(s, c.file);
  st.state = how === "reopen" ? "reopened" : how; st.day = s.day;
  apply(s, fx, c.at); note(s, how, { id: c.id });
  return over(s, { how, fx, file, matched });
}
function over(s, r) {
  if (s.trust <= 0) s.ending = "fired";
  else if (Object.values(s.safe).every(v => v <= 0)) s.ending = "chaos";
  return r;
}

export const avgSafe = s => Math.round(Object.values(s.safe).reduce((a, b) => a + b) / 4);

export function endDay(s) {
  if (s.phase !== "day" || s.ending) return null;
  const before = s.dawn, news = [];
  const last = s.day === RULES.days;
  for (const c of CASES) {
    const st = s.cases[c.id]; if (!st) continue;
    // 吃掉的案子兩天後爆開；最後一天一次清算
    if (st.state === "bury" && (s.day >= st.day + 2 || last)) { st.state = "boom"; apply(s, effect("boom", c.sev), c.at); note(s, "boom", { id: c.id }); news.push({ how: "boom", id: c.id, fx: effect("boom", c.sev) }); }
    else if (st.state === "open" && (s.day > c.day || last)) { st.state = "expire"; apply(s, effect("expire", c.sev), c.at); note(s, "expire", { id: c.id }); news.push({ how: "expire", id: c.id, fx: effect("expire", c.sev) }); }
  }
  for (const d in s.safe) {
    s.safe[d] = cap(s.safe[d] - RULES.drift);
    if (s.safe[d] < RULES.rough) { s.trust = cap(s.trust - 2); news.push({ how: "rough", at: d, fx: { score: 0, trust: -2, safe: 0 } }); }
  }
  if (s.day === RULES.mid.day) {
    s.midFail = s.score < RULES.mid.score;
    if (s.midFail) for (const id in s.crew) s.crew[id].energy = Math.max(0, s.crew[id].energy - 1);
    news.push({ how: s.midFail ? "midFail" : "midPass" });
  }
  const mail = (MAIL[s.day] ?? []).filter(id => give(s, id));
  for (const id in s.crew) { const o = s.crew[id]; if (!o.busy) o.energy = Math.min(RULES.energy, o.energy + 1); }
  s.report = { day: s.day, before, news, mail, log: s.log.filter(l => l.day === s.day).map(l => l.how) };
  s.phase = "night"; s.guesses = RULES.guesses;
  over(s, null);
  return s.report;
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
  s.day++; s.phase = "day"; s.done = {};
  for (const id in s.crew) s.crew[id].busy = false;
  open(s);
  return true;
}

// 最後一晚：指控某人，或不指控（null）
export function accuse(s, who) {
  if (s.phase !== "night" || s.day !== RULES.days || s.ending) return null;
  const nailed = s.links.includes("slot") || s.links.includes("seal");
  s.accused = who;
  s.ending = who === null ? (s.score >= RULES.goal ? "award" : "desk")
    : who !== CULPRIT ? "wrong" : s.links.length >= RULES.need && nailed ? "truth" : "weak";
  return s.ending;
}

export const valid = s => !!s && s.v === RULES.version && Object.keys(FILES).length > 0 && s.files.every(f => FILES[f]) && Object.keys(s.cases).every(caseOf);
