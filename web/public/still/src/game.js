// 規則：九天、九樣東西，每天換一樣。沒有亂數，seed 決定每天哪幾樣壞掉
import { BIRTHDAY, ECHO, FEARS, HABITS, MEMORIES, ORDER, PARTS } from "./data.js";

export const VERSION = 1;
export const create = (seed = 1) => ({ v: VERSION, seed, step: "name", name: "", mark: [], memory: null, fear: null, habit: null, done: [], pick: null, said: null, go: null, mark2: null });
const hash = (a, b) => { let n = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b); n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); return (n ^ n >>> 13) >>> 0; };

export const has = (s, id) => s.done.find(d => d.part === id); // 換過就回傳那一筆
export const left = s => ORDER.filter(id => !has(s, id));
// 今天壞掉的：最多三樣讓你挑
export const offer = s => left(s).map(id => [hash(s.seed * 31 + s.done.length, ORDER.indexOf(id)), id]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]);
export function replace(s, part, sub, slept = false) {
  if (s.pick || !offer(s).includes(part) || !PARTS[part].subs[sub]) return false;
  s.pick = { part, sub, slept, told: null, ans: null }; s.done.push(s.pick); return true;
}
// 不選也會壞：睡著了，醒來已經換好
export function sleep(s) { const o = offer(s); return replace(s, o[hash(s.seed, s.done.length + 50) % o.length], hash(s.seed, s.done.length + 90) % 2, true); }
export function reply(s, told) { if (!s.pick || s.pick.told !== null) return false; s.pick.told = told; return true; }
export function answer(s, ans) { if (!s.pick || s.pick.ans || !["yes", "unsure", "no"].includes(ans)) return false; s.pick.ans = ans; return true; }
export function nextDay(s) { if (!s.pick?.ans) return false; s.pick = null; return true; }

export const oldName = s => s.name;
export const nowName = s => { const d = has(s, "name"); return d ? PARTS.name.subs[d.sub].call : s.name; };
export const oldMemory = s => MEMORIES[s.memory].real;
// 日記第一頁：記憶換掉以後，它會自己變成新的版本，而且不會告訴你
export const toldMemory = s => { const d = has(s, "memory"); return !d ? oldMemory(s) : d.sub ? BIRTHDAY : MEMORIES[s.memory].fixed; };
export const fill = (s, t) => t.replace(/\{(\w+)\}/g, (_, k) => ({ now: nowName(s), old: s.name, memoryTitle: MEMORIES[s.memory].title, memory: oldMemory(s), told: toldMemory(s), fear: FEARS[s.fear], habit: HABITS[s.habit] })[k]);
// 換了聲音以後，你說的話聽起來也不一樣
export const speak = (s, t) => { const d = has(s, "voice"); return d ? t.replace("「", d.sub ? "「咳，" : "「各位聽眾，") : t; };

// 換了手以後，你的記號會走樣：鋼琴老師的手太流暢，工廠的手太方正
export function sign(s, mark = s.mark) {
  const d = has(s, "hand"); if (!d) return mark;
  if (d.sub) return mark.map(l => l.map(([x, y]) => [Math.round(x / 12) * 12, Math.round(y / 12) * 12]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]));
  return mark.map(l => { const q = l.filter((_, i) => i % 5 === 0 || i === l.length - 1); return q.map(([x, y], i) => [x + (50 - y) * .28, y + Math.sin(i * 1.3) * 4]); });
}

const SCORE = { yes: 0, unsure: 1, no: 2 };
export function echo(s) {
  const n = s.done.length, d = s.done[n - 1], p = s.done[n - 2], part = PARTS[d.part].name, say = t => t.replace("{part}", part), same = s.done.filter(x => x.ans === d.ans).length - 1;
  if (d.ans !== "no" && p?.ans === "no" && d.ans === "yes") return ECHO.back;
  if (d.ans === "yes" && n === 9) return ECHO.full; if (n === 8) return ECHO.last; if (d.ans === "yes" && n === 5) return ECHO.half;
  // 前後對不上的地方：換更裡面的東西時說是，換外面的反而不是
  if (d.ans !== "yes" && p?.ans === "yes" && PARTS[d.part].group === "body") { const deep = s.done.slice(0, -1).find(x => x.ans === "yes" && PARTS[x.part].group !== "body"); if (deep) return say(d.ans === "no" ? ECHO.bodyAfterMind : ECHO.tiny).replace("{prev}", PARTS[deep.part].name); }
  return ECHO[d.ans][same % ECHO[d.ans].length];
}

// 看你在哪裡開始遲疑，猜你心裡的「我」是什麼
export function result(s) {
  const a = s.done.map(d => SCORE[d.ans]), sum = { body: 0, mind: 0, ties: 0 }, size = { body: 4, mind: 3, ties: 2 }; let first = null;
  s.done.forEach((d, i) => { const up = Math.max(0, a[i] - (a[i - 1] ?? 0)); if (up && !first) first = d; sum[PARTS[d.part].group] += up; });
  const count = k => s.done.filter(d => d.ans === k).length; let type;
  if (count("yes") >= 8) type = "flow"; else if (count("no") >= 8) type = "whole"; else if (count("unsure") >= 5) type = "bundle";
  else type = Object.keys(sum).sort((x, y) => sum[y] / size[y] - sum[x] / size[x] || (PARTS[first.part].group === y) - (PARTS[first.part].group === x))[0];
  return { type, first: s.done[0].part, last: s.done.at(-1).part, turned: first?.part ?? null, told: s.done.filter(d => d.told).length, slept: s.done.filter(d => d.slept).length };
}
export const ending = s => s.go !== "ask" ? s.go : s.done.filter(d => d.told).length >= 5 ? "askTold" : "askHid";

// 音樂盒九個音，一樣東西管一個音
const TUNE = [74, 78, 81, 78, 74, 71, 69, 71, 74], ALT = [[72, 75, 79, 82, 77, 70, 67, 68, 72], [76, 79, 83, 80, 73, 73, 71, 66, 69]];
export const tune = (s, old) => ORDER.map((id, i) => { const d = !old && has(s, id); return d ? ALT[d.sub][i] : TUNE[i]; });
