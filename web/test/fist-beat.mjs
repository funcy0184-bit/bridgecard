// 《拳刃交鋒》節奏對決：規則單元測試（node web/test/fist-beat.mjs）
import { Match, BeatAI, BEAT, judge, showTime, windowAt, grade } from "../public/fist/src/beat/rules.js";
import { BeatNetGame, NET_GRACE, NET_LEAD } from "../public/fist/src/beat/netgame.js";
import { LESSONS } from "../public/fist/src/beat/lessons.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓ " + m); } else { fail++; console.log("  ✗ " + m); } };
const step = (m, s, dt = 1 / 120) => { for (let t = 0; t < s; t += dt) m.update(dt); };
// 2027-01 加了判定區間（「出！」前 3/4 拍才開始收招）：測試要按招時先走到區間裡
const toWindow = m => { let t = 0; while (!m.open && t < 5) { m.update(1 / 120); t += 1 / 120; } };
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
  const m = new Match(); toWindow(m);
  m.pick(0, "rock"); m.pick(0, "paper"); m.pick(1, "rock");
  untilPhase(m, "show");
  ok(m.last.picks[0] === "paper" && m.last.win === 0, "可以改招，最後按的算數（布贏石頭）");
  ok(!m.pick(0, "scissors") && m.last.picks[0] === "paper", "判定後再按無效");
}
{
  const m = new Match(); toWindow(m); m.pick(1, "rock"); untilPhase(m, "show");
  ok(m.last.win === 1 && m.last.timeout[0] && m.hp[0] === BEAT.hearts - 1, "玩家沒出：直接輸、扣一顆心");
}
{
  const m = new Match(); step(m, 2 * m.interval + BEAT.grace - 0.02); m.pick(0, "scissors"); m.pick(1, "paper"); untilPhase(m, "show");
  ok(m.last.win === 0, "「出！」之後寬限內按也算（手機觸控延遲）");
}

console.log("判定區間");
{
  const m = new Match(), o = windowAt(m.interval);
  ok(Math.abs(m.openAt - o) < 1e-9 && Math.abs(o - (2 * m.interval - m.interval * BEAT.windowLead)) < 1e-9, "判定區間從「出！」前 3/4 拍開始");
  step(m, o - 0.05);
  ok(m.early && !m.open && !m.pick(0, "rock") && m.picks[0] === null, "太早按（第二拍附近）：不算、沒登記");
  step(m, 0.06);
  ok(m.open && m.pick(0, "rock") && m.picks[0] === "rock", "區間一開就能按");
  ok(m.pick(0, "paper") && m.picks[0] === "paper", "區間內可以改招，最後按的算");
  const f = new Match({ startInterval: BEAT.minInterval });
  ok(Math.abs(2 * f.interval - f.openAt - BEAT.windowMin) < 1e-9, `拍子最快時「出！」前也至少有 ${BEAT.windowMin}s 可以按`);
  ok(grade(0.01) === "perfect" && grade(-0.12) === "good" && grade(0.08) === "late", "按下時機評語：完美／好／壓線");
  const g = new BeatNetGame();
  ok(g.m.openAt < o && Math.abs(o - g.m.openAt - NET_GRACE) < 1e-9, `伺服器的判定區間提早 ${NET_GRACE}s 開（網路時間差不會誤判太早）`);
}
{
  let inWin = 0, n = 0;
  for (const lv of ["easy", "normal", "hard"]) for (let k = 0; k < 20; k++) {
    const m = new Match(), ai = new BeatAI(lv);
    for (let t = 0; t < m.deadline + 0.05 && m.phase === "beat"; t += 1 / 120) { m.update(1 / 120); ai.update(m, 1); }
    if (m.last?.picks[1]) { n++; if (m.pickAt[1] >= m.openAt - 1e-9 && m.pickAt[1] <= m.deadline) inWin++; }
  }
  ok(n >= 55 && inWin === n, `電腦三種難度都在判定區間內出招（60 回合出了 ${n} 次，${inWin} 次在區間內）`);
}

console.log("越來越快");
{
  const m = new Match({ clashAfter: 99 }), seen = [m.interval];   // 2027-01 加了拼刀（同招兩次就拼刀）；這段只測加速，關掉拼刀，拼刀另有一段測
  for (let r = 0; r < 30; r++) { toWindow(m); m.pick(0, "rock"); m.pick(1, "rock"); untilPhase(m, "show"); untilPhase(m, "beat"); seen.push(m.interval); }
  ok(seen.every((v, i) => i === 0 || v <= seen[i - 1] + 1e-9), "每回合拍距都不會變慢");
  ok(Math.abs(seen[1] - BEAT.startInterval * BEAT.accel) < 1e-9, "第二回合拍距＝0.62×0.94");
  ok(Math.abs(seen.at(-1) - BEAT.minInterval) < 1e-9, "最快停在 0.3 秒一拍，不會快到不能玩");
  ok(m.hp[0] === BEAT.hearts && m.hp[1] === BEAT.hearts && m.stats.draws === 30, "平手不扣心");
  ok(showTime(BEAT.minInterval) >= BEAT.showMin && showTime(BEAT.startInterval) <= BEAT.showMax, "演出時間跟著拍子縮短，但有下限看得清楚");
}

console.log("連勝與 BREAK!");
{
  const m = new Match(), log = [];
  for (let r = 0; r < 4 && m.phase !== "over"; r++) { toWindow(m); m.pick(0, "rock"); m.pick(1, "scissors"); untilPhase(m, "show"); log.push(m.last); untilPhase(m, "beat"); }
  ok(log[0].dmg === 1 && log[1].dmg === 1 && !log[0].brk, "前兩勝各扣 1 顆");
  ok(log[2].brk && log[2].dmg === 2 && log[2].streak === 3, "連贏第 3 回合 BREAK!，扣 2 顆");
  ok(m.hp[1] === 0 && log.at(-1).ko && m.winner === 0, "5 顆心打光＝KO，玩家獲勝");
  untilPhase(m, "over"); ok(m.drain().some(e => e.type === "over" && e.winner === 0), "演完才送出結束事件");
}
{
  const m = new Match();
  const play = (a, b) => { toWindow(m); m.pick(0, a); m.pick(1, b); untilPhase(m, "show"); const r = m.last; untilPhase(m, "beat"); return r; };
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
  const run = first => { const m = new Match(); let s = 1; const ai = new BeatAI("hard", () => ((s = (s * 16807) % 2147483647) / 2147483647)); for (let i = 0; i < 200; i++) { m.update(1 / 120); if (first && m.open && !m.picks[0]) m.pick(0, first); ai.update(m, 1); } return m.picks[1]; };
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

console.log("⚔️ 拼刀（同招對碰兩次）");
{
  const m = new Match(); const ev = [];
  const run = (sec, f) => { for (let i = 0; i < sec * 240; i++) { m.update(1 / 240); f?.(); ev.push(...m.drain()); } };
  const playRound = (a, b) => { run(3, () => { if (m.phase === "beat" && m.open) { if (!m.picks[0]) m.pick(0, a); if (!m.picks[1]) m.pick(1, b); } }); };
  // 跑到第 1 回合判定 → 同招
  const until = (cond, f) => { for (let i = 0; i < 240 * 20 && !cond(); i++) { m.update(1 / 240); f?.(); ev.push(...m.drain()); } };
  const picker = (a, b) => () => { if (m.phase === "beat" && m.open) { if (!m.picks[0]) m.pick(0, a); if (!m.picks[1]) m.pick(1, b); } };
  until(() => ev.some(e => e.type === "resolve"), picker("rock", "rock"));
  const r1 = ev.find(e => e.type === "resolve");
  ok(r1.result === 0 && r1.clashes === 1 && !r1.clashNext, "第一次同招：平手，同招計數 1");
  until(() => ev.filter(e => e.type === "resolve").length === 2, picker("paper", "paper"));
  const r2 = ev.filter(e => e.type === "resolve")[1];
  ok(r2.clashes === 2 && r2.clashNext, "第二次同招（不一定要同一招）：宣告下回合拼刀");
  until(() => m.phase === "clash");
  ok(ev.some(e => e.type === "clash" && e.cuts === BEAT.cuts), `進拼刀：${BEAT.cuts} 刀`);
  ok(!m.open, "拼刀開場「鎖刀」那段不能按");
  m.pick(0, "rock"); ok(m.clash.seq[0].length === 0, "鎖刀時按的不算");
  // 2027-01 拼刀改成「先輸入五招、再一口氣演」：你 剪刀贏、石頭贏、布平手、（第 4 刀兩邊都沒輸入）、布贏 → 你 3 刀、對手 0 刀
  until(() => m.open);
  ok(m.clash.stage === "input", "鎖刀後進入輸入階段");
  for (const g of ["scissors", "rock", "paper"]) m.pick(0, g);
  for (const g of ["paper", "scissors", "paper"]) m.pick(1, g);
  ok(m.clash.seq[0].join() === "scissors,rock,paper" && !ev.some(e => e.type === "cut"), "輸入中：按一下填一格，還沒開始砍");
  until(() => m.clash?.stage === "play");
  const goAt = m.t;
  ok(Math.abs(goAt - m.inputEnd) < 0.01, "兩邊都沒填滿：輸入時間到才開打");
  ok(!m.open && !m.pick(0, "rock"), "開打後不能再輸入");
  ok(ev.some(e => e.type === "clashgo"), "開打有「決！」事件");
  until(() => m.phase !== "clash");
  const cuts = ev.filter(e => e.type === "cut");
  ok(cuts.length === 5 && cuts.map(c => c.win).join() === "0,0,,,", "每刀照輸入順序各自判定：贏／贏／平／都沒出／都沒出 " + cuts.map(c => c.win).join());
  const fin = ev.filter(e => e.type === "resolve").at(-1);
  ok(fin.clash && fin.win === 0 && fin.cutWins.join() === "2,0" && fin.dmg === BEAT.clashDmg && m.hp[1] === BEAT.hearts - BEAT.clashDmg, `拼刀勝：砍中比較多刀的人扣對手 ${BEAT.clashDmg} 顆心`);
  ok(fin.g === "rock", "收尾大招用最後一刀砍中的招");
  ok(m.clashes === 0 && m.stats.clashes === 1 && m.stats.clashWins[0] === 1, "拼刀後同招計數歸零，統計有記");
  until(() => m.phase === "beat");
  ok(m.phase === "beat" && m.round === 3 && m.stats.rounds === 3, "拼刀完回到一般回合（拼刀算在第 2 回合裡，統計算一回合）");
  // 兩邊都填滿五招 → 馬上開打；第六下不算；播放時一刀一刀照順序
  const f = new Match(); f.clashNext = true; f.phase = "show"; f.t = 0; f.showFor = 0; const fe = [];
  const fu = cond => { for (let i = 0; i < 240 * 10 && !cond(); i++) { f.update(1 / 240); fe.push(...f.drain()); } };
  fu(() => f.open);
  const mine = ["scissors", "rock", "paper", "paper", "rock"], his = ["paper", "paper", "paper", "rock", "rock"];
  mine.forEach(g => f.pick(0, g)); his.forEach(g => f.pick(1, g));
  ok(!f.pick(0, "scissors") && f.clash.seq[0].length === 5, "填滿五格後再按不算");
  fu(() => f.clash?.stage === "play");
  ok(f.t < f.inputEnd - 1, `兩邊都輸完就提早開打（${f.t.toFixed(2)} 秒，不用等到 ${f.inputEnd.toFixed(2)}）`);
  fu(() => f.phase !== "clash");
  const fc = fe.filter(e => e.type === "cut");
  ok(fc.map(c => c.picks.join("-")).join() === mine.map((g, i) => g + "-" + his[i]).join(), "播放的五刀就是兩邊輸入的順序");
  ok(fc.map(c => c.win).join() === "0,1,,0,", "每刀各自判定：剪刀>布、石頭<布、平、布>石頭、平");
  ok(fc.map(c => c.n).join() === "0,1,2,3,4", "五刀依序播放（第 1 到第 5 刀）");
  // 平手的拼刀：誰都不扣
  const q = new Match(); q.clashNext = true; q.phase = "show"; q.t = 0; q.showFor = 0;
  for (let i = 0; i < 240 * 10 && q.phase !== "beat"; i++) { q.update(1 / 240); if (q.phase === "clash" && q.open) { q.pick(0, "rock"); q.pick(1, "rock"); } q.drain(); }
  ok(q.hp.join() === "5,5" && q.stats.clashes === 1, "五刀都刀碰刀：平分秋色，誰都不扣血");
  // 電腦在拼刀也會輸入
  for (const lv of ["easy", "normal", "hard"]) {
    let full = 0, tot = 0;
    for (let k = 0; k < 20; k++) {
      const c = new Match(); c.clashNext = true; c.phase = "show"; c.t = 0; c.showFor = 0; let sd = k * 7919 + 13; const ai = new BeatAI(lv, () => ((sd = (sd * 16807) % 2147483647) / 2147483647)); let n = 0;
      for (let i = 0; i < 240 * 10 && c.phase !== "beat"; i++) { c.update(1 / 240); ai.update(c, 1); for (const e of c.drain()) if (e.type === "cut" && e.picks[1]) n++; }
      tot += n; if (n === 5) full++;
    }
    ok(tot / 20 >= 4 && full >= 10, `電腦（${lv}）拼刀也會輸入五招（平均 ${(tot / 20).toFixed(1)} 刀、填滿 ${full}/20 次）`);
  }
  // 伺服器版：拼刀的按鍵也只給本人
  const g = new BeatNetGame(); g.m.clashNext = true; g.m.phase = "show"; g.m.t = 0; g.m.showFor = 0; g.lead = 0;
  let out = []; for (let i = 0; i < 240 * 2 && g.m.phase !== "clash"; i++) out.push(...g.step(1 / 240));
  for (let i = 0; i < 240 * 1; i++) out.push(...g.step(1 / 240));
  const pk = g.pick(1, "rock");
  ok(out.some(e => e.type === "clash") && !out.some(e => e.type === "cutbeat") && pk.length === 1 && pk[0].private === 1 && pk[0].cut !== undefined, "線上拼刀：拼刀開始會廣播、刀拍不廣播、出刀只給本人");
  ok(g.viewFor(1).clash?.mySeq.join() === "rock" && g.viewFor(0).clash?.mySeq.length === 0, "線上拼刀畫面資料：看不到對手輸入了什麼");
  let out2 = []; for (let i = 0; i < 240 * 8; i++) out2.push(...g.step(1 / 240));
  ok(out2.some(e => e.type === "clashgo") && out2.filter(e => e.type === "cut").length === 5, "線上拼刀：輸入時間到廣播開打，五刀都有判定");
}

console.log("線上對局（伺服器端）");
{
  const g = new BeatNetGame(); const all = [];
  const run = sec => { for (let i = 0; i < sec * 120; i++) all.push(...g.step(1 / 120)); };
  ok(g.pick(0, "rock").length === 0 && g.m.picks[0] === null, "「準備」時間按的不算");
  run(NET_LEAD + 0.01);
  ok(all.some(e => e.type === "round" && e.first), "準備結束：送出第 1 回合開始");
  ok(!all.some(e => e.type === "beat"), "拍點不廣播（前端自己用伺服器時間數拍）");
  run(g.m.openAt - g.m.t + 0.01);                  // 走到判定區間（2027-01 起太早按不算）
  const ev = g.pick(0, "rock");
  ok(ev.length === 1 && ev[0].private === 0, "按招只產生給本人的私密事件");
  ok(g.viewFor(0).myPick === "rock" && g.viewFor(1).myPick === null, "畫面資料：自己看得到自己的招，對手看不到");
  run(2 * g.m.interval + BEAT.grace + NET_GRACE / 2 - g.m.t);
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
