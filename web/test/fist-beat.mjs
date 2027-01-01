// 《拳刃交鋒》節奏對決：規則單元測試（node web/test/fist-beat.mjs）
import { Match, BeatAI, BEAT, judge, showTime } from "../public/fist/src/beat/rules.js";
import { BeatNetGame, NET_GRACE, NET_LEAD } from "../public/fist/src/beat/netgame.js";
import { LESSONS } from "../public/fist/src/beat/lessons.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓ " + m); } else { fail++; console.log("  ✗ " + m); } };
const step = (m, s, dt = 1 / 120) => { for (let t = 0; t < s; t += dt) m.update(dt); };
const untilPhase = (m, ph, max = 10) => { let t = 0; while (m.phase !== ph && t < max) { m.update(1 / 120); t += 1 / 120; } return t; };

console.log("判定");
ok(judge("rock", "scissors") === 1 && judge("scissors", "paper") === 1 && judge("paper", "rock") === 1, "石頭贏剪刀、剪刀贏布、布贏石頭");
ok(judge("scissors", "rock") === 2 && judge("rock", "rock") === 0, "反過來右邊贏、同招平手");
ok(judge(null, "rock") === 2 && judge("paper", null) === 1 && judge(null, null) === 0, "沒出＝直接輸；兩邊都沒出＝平手");

console.log("三拍節奏");
{
  const m = new Match(); step(m, 0.001);
  const b = m.drain().filter(e => e.type === "beat");
  ok(b.length === 1 && b[0].n === 0, "一開始就是第一拍「拍」");
  step(m, m.interval); ok(m.drain().some(e => e.type === "beat" && e.n === 1), "過一拍是第二拍「拍」");
  step(m, m.interval); ok(m.drain().some(e => e.type === "beat" && e.n === 2), "再一拍是「出！」");
  ok(m.phase === "beat" && m.open, "「出！」之後還有寬限可以按");
  step(m, BEAT.grace + 0.01); ok(m.phase === "show" && !m.open, "寬限過了就判定，不能再按");
}
{
  const m = new Match(); step(m, 0.05);
  m.pick(0, "rock"); m.pick(0, "paper"); m.pick(1, "rock");
  untilPhase(m, "show");
  ok(m.last.picks[0] === "paper" && m.last.win === 0, "可以改招，最後按的算數（布贏石頭）");
  ok(!m.pick(0, "scissors") && m.last.picks[0] === "paper", "判定後再按無效");
}
{
  const m = new Match(); step(m, 0.05); m.pick(1, "rock"); untilPhase(m, "show");
  ok(m.last.win === 1 && m.last.timeout[0] && m.hp[0] === BEAT.hearts - 1, "玩家沒出：直接輸、扣一顆心");
}
{
  const m = new Match(); step(m, 2 * m.interval + BEAT.grace - 0.02); m.pick(0, "scissors"); m.pick(1, "paper"); untilPhase(m, "show");
  ok(m.last.win === 0, "「出！」之後寬限內按也算（手機觸控延遲）");
}

console.log("越來越快");
{
  const m = new Match(), seen = [m.interval];
  for (let r = 0; r < 30; r++) { step(m, 0.05); m.pick(0, "rock"); m.pick(1, "rock"); untilPhase(m, "show"); untilPhase(m, "beat"); seen.push(m.interval); }
  ok(seen.every((v, i) => i === 0 || v <= seen[i - 1] + 1e-9), "每回合拍距都不會變慢");
  ok(Math.abs(seen[1] - BEAT.startInterval * BEAT.accel) < 1e-9, "第二回合拍距＝0.62×0.94");
  ok(Math.abs(seen.at(-1) - BEAT.minInterval) < 1e-9, "最快停在 0.3 秒一拍，不會快到不能玩");
  ok(m.hp[0] === BEAT.hearts && m.hp[1] === BEAT.hearts && m.stats.draws === 30, "平手不扣心");
  ok(showTime(BEAT.minInterval) >= BEAT.showMin && showTime(BEAT.startInterval) <= BEAT.showMax, "演出時間跟著拍子縮短，但有下限看得清楚");
}

console.log("連勝與 BREAK!");
{
  const m = new Match(), log = [];
  for (let r = 0; r < 4 && m.phase !== "over"; r++) { step(m, 0.05); m.pick(0, "rock"); m.pick(1, "scissors"); untilPhase(m, "show"); log.push(m.last); untilPhase(m, "beat"); }
  ok(log[0].dmg === 1 && log[1].dmg === 1 && !log[0].brk, "前兩勝各扣 1 顆");
  ok(log[2].brk && log[2].dmg === 2 && log[2].streak === 3, "連贏第 3 回合 BREAK!，扣 2 顆");
  ok(m.hp[1] === 0 && log.at(-1).ko && m.winner === 0, "5 顆心打光＝KO，玩家獲勝");
  untilPhase(m, "over"); ok(m.drain().some(e => e.type === "over" && e.winner === 0), "演完才送出結束事件");
}
{
  const m = new Match();
  const play = (a, b) => { step(m, 0.05); m.pick(0, a); m.pick(1, b); untilPhase(m, "show"); const r = m.last; untilPhase(m, "beat"); return r; };
  play("rock", "scissors"); play("rock", "scissors"); play("rock", "paper");
  ok(m.streak[0] === 0 && m.streak[1] === 1, "輸一次連勝歸零");
  const r = play("rock", "scissors"); ok(!r.brk && r.dmg === 1, "歸零後重新累積，不會直接 BREAK!");
}

console.log("電腦");
{
  const m = new Match(), ai = new BeatAI("normal", () => 0.5);
  let picked = false;
  for (let t = 0; t < m.deadline; t += 1 / 60) { m.update(1 / 60); ai.update(m, 1); if (m.picks[1]) { picked = true; break; } }
  ok(picked && m.pickAt[1] <= m.deadline, "電腦在拍子內出招");
}
{
  // 電腦不看玩家這回合的招：玩家先出或不出，電腦這回合出的都一樣
  const run = first => { const m = new Match(); let s = 1; const ai = new BeatAI("hard", () => ((s = (s * 16807) % 2147483647) / 2147483647)); if (first) m.pick(0, first); for (let i = 0; i < 200; i++) { m.update(1 / 120); ai.update(m, 1); } return m.picks[1]; };
  ok(run(null) === run("rock") && run("rock") === run("paper"), "電腦不偷看玩家這回合出什麼（同亂數種子結果相同）");
}
{
  const ai = new BeatAI("hard", () => 0.1);
  ["rock", "rock", "rock", "rock"].forEach(g => ai.observe({ picks: [g, "paper"] }));
  const m = new Match(); ai.plan_(m);
  ok(ai.plan.g === "paper", "高手會抓慣性：玩家一直出石頭，就出布");
}
{
  let misses = 0; const m = new Match(); m.interval = 0.3;
  for (let i = 0; i < 400; i++) { const ai = new BeatAI("easy"); ai.plan_(m); if (ai.plan.skip) misses++; }
  ok(misses > 0 && misses < 120, `輕鬆電腦在拍子很快時偶爾來不及出（400 回合 ${misses} 次）`);
  const hard = new BeatAI("hard"); hard.plan_(m); ok(!hard.plan.skip && hard.plan.at < m.deadline, "高手電腦再快都來得及");
}

console.log("線上對局（伺服器端）");
{
  const g = new BeatNetGame(); const all = [];
  const run = sec => { for (let i = 0; i < sec * 120; i++) all.push(...g.step(1 / 120)); };
  ok(g.pick(0, "rock").length === 0 && g.m.picks[0] === null, "「準備」時間按的不算");
  run(NET_LEAD + 0.01);
  ok(all.some(e => e.type === "round" && e.first), "準備結束：送出第 1 回合開始");
  ok(!all.some(e => e.type === "beat"), "拍點不廣播（前端自己用伺服器時間數拍）");
  const ev = g.pick(0, "rock");
  ok(ev.length === 1 && ev[0].private === 0, "按招只產生給本人的私密事件");
  ok(g.viewFor(0).myPick === "rock" && g.viewFor(1).myPick === null, "畫面資料：自己看得到自己的招，對手看不到");
  run(2 * g.m.interval + BEAT.grace + NET_GRACE / 2);
  ok(g.m.phase === "beat", `畫面上關窗後，伺服器還多收 ${NET_GRACE}s（網路延遲）`);
  g.pick(1, "paper");
  run(0.2);
  const r = all.find(e => e.type === "resolve");
  ok(r && r.picks.join() === "rock,paper" && r.win === 1, "延遲寬容內抵達的招有算到：布贏石頭");
  const f = new BeatNetGame(); f.step(2);
  const o = f.forceOver(1);
  ok(o[0].type === "over" && o[0].winner === 1 && o[0].forced && f.over && f.forceOver(0).length === 0, "斷線／離開判勝：直接結束，而且只結束一次");
}

console.log("互動教學關卡");
{
  ok(LESSONS.length === 4 && LESSONS.every(L => L.title && L.tip && L.goal && L.need >= 1 && ["rock", "scissors", "paper"].includes(L.cpu)), "4 關，每關都有標題、提示、目標、師兄出的招");
  ok(LESSONS.slice(0, 3).every(L => L.accel === 1) && LESSONS[3].accel < 1, "前 3 關不加速，第 4 關才加速");
  const p = { wins: 0, changedWins: 0, timeouts: 0, breaks: 0 };
  ok(LESSONS.every(L => L.count(p) === 0), "沒玩之前每關進度都是 0");
  ok(LESSONS[3].need === 1 && LESSONS[3].count({ ...p, breaks: 1 }) === 1, "第 4 關：打出 1 次 BREAK! 就過");
}

console.log(`\n${fail ? "✗" : "✓"} 節奏對決規則：${pass} 過、${fail} 沒過`);
process.exit(fail ? 1 : 0);
