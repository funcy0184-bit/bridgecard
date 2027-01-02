// beat/main.js — 節奏對決：主迴圈、輸入、HUD、流程（標題 → 對戰 → 結算）
//   模式（網址 ?mode=）：ai（單人打電腦，預設）／local2p（同機雙人）／online（線上對戰，?room=XXXX 直接進房）／tutorial（互動教學 4 關）
//     ／dummy（打木樁訓練場：無限血、選速度、木樁亮招、練拼刀、看按鍵時機）
//   ⚔️ 拼刀：同招對碰（平手）累積 2 次 → 下一段進拼刀：先在 3.5 秒內快速輸入五招，輸完五刀一口氣演，砍中比較多刀的人大招扣 2 顆心
//   所有模式都是同一套「拍！拍！出！」規則（rules.js）；線上版的勝負在伺服器（netgame.js），前端用 remote.js 鏡像
import { Match, BeatAI, AI_LEVELS, grade } from "./rules.js";
import { Stage, preload } from "./stage.js";
import { Sound } from "./sound.js";
import { BeatSocket, RemoteMatch, createBeatRoom, beatInvite, isRoomCode } from "./remote.js";
import { LESSONS } from "./lessons.js";

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const MODES = ["ai", "local2p", "online", "tutorial", "dummy"];
const mode = MODES.includes(Q.get("mode")) ? Q.get("mode") : (isRoomCode(Q.get("room")?.toUpperCase()) ? "online" : "ai");
document.body.classList.add("m-" + mode);
if (mode === "local2p") document.body.classList.add("two");

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const stage = new Stage($("cv"), { reduceMotion: reduce, onCue, dummy: mode === "dummy" });
const sfx = new Sound();
const buzz = p => { try { navigator.vibrate?.(p); } catch {} };

let lv = localStorage.getItem("fist.beat.lv") || "normal";
let noAI = false, match = null, ai = null, running = false, paused = false, lead = 0;
let me = mode === "local2p" ? -1 : 0;           // 「你」是幾號（同機雙人沒有「你」）
let names = mode === "local2p" ? ["P1", "P2"] : ["你", "電腦"];
let sock = null, lobby = null;                  // 線上
let lesson = 0, prog = null, roundPicks = 0;    // 教學
// 打木樁：速度、木樁怎麼出、統計
const DSPEED = { slow: { iv: 0.8, accel: 1, label: "慢" }, mid: { iv: 0.62, accel: 1, label: "中" }, fast: { iv: 0.46, accel: 1, label: "快" }, up: { iv: 0.8, accel: 0.95, label: "越來越快" } };
const DMODE = { tell: "先亮招", random: "亂出", none: "不出手" };
let dSpeed = localStorage.getItem("fist.beat.dspeed") || "mid", dMode = localStorage.getItem("fist.beat.dmode") || "tell";
if (!DSPEED[dSpeed]) dSpeed = "mid"; if (!DMODE[dMode]) dMode = "tell";
let dStat = null, dBot = null, dPlan = null;

// ---------- HUD ----------
function hearts(i, hp, popAt = -1) {
  const el = $("h" + i), max = match.C.hearts;
  el.innerHTML = "";
  if (max > 9) return;                          // 教學：無限心，不畫
  for (let k = 0; k < max; k++) { const h = document.createElement("i"); h.textContent = "❤️"; if (k >= hp) h.className = "gone" + (k === popAt || (popAt >= 0 && k > popAt && k < popAt + 2 && k < max) ? " pop" : ""); el.appendChild(h); }
}
function streaks() { for (const i of [0, 1]) $("s" + i).textContent = match.streak[i] >= 2 ? `${match.streak[i]} 連勝${match.streak[i] % 3 === 2 ? "・下一擊 BREAK!" : ""}` : ""; }
function tempo() {
  $("round").textContent = `第 ${match.round} 回合`;
  const bpm = Math.round(60 / match.interval); $("bpm").textContent = `${bpm} BPM`; $("bpm").className = bpm >= 150 ? "hot" : "";
  clashMeter();
}
function clashMeter() {
  const c = match?.clashes ?? 0, el = $("clashM");
  el.textContent = match?.phase === "clash" ? "⚔ 拼刀中" : c > 0 ? `⚔ 同招 ${c}／${match.C.clashAfter}` : "";
  el.className = match?.phase === "clash" || c >= match?.C.clashAfter ? "hot" : "";
}
function nameUI() {
  $("n0").textContent = names[0]; $("n1").textContent = names[1];
  $("n0").classList.toggle("me", me === 0); $("n1").classList.toggle("me", me === 1);
}
function cue(n) {
  const w = $("cueWord"); w.className = ""; void w.offsetWidth;
  w.textContent = n === 2 ? "出！" : "拍"; w.className = "on" + (n === 2 ? " go" : "");
  [...$("dots").children].forEach((d, k) => d.classList.toggle("on", k <= n));
  const r = $("ring");   // 「出！」前的縮圈：第二拍開始往內縮，縮到剛好就是出招時間
  if (n === 1 && !reduce) r.animate([{ transform: "scale(2.4)", opacity: 0.2 }, { transform: "scale(1)", opacity: 1 }, { transform: "scale(.9)", opacity: 0 }], { duration: match.interval * 1000 * 1.15, easing: "linear" });
}
function say(html, cls = "", color = "#fff") {
  const m = $("msg"); m.className = ""; void m.offsetWidth; m.innerHTML = html; m.style.color = color; m.className = "show " + cls;
}
const pads = () => [$("pad"), $("pad2")];
function padOf(who) { return mode === "local2p" ? pads()[who] : $("pad"); }
function setSel(who, g) { const p = padOf(who); if (!p) return; p.querySelectorAll(".g").forEach(b => b.classList.toggle("sel", b.dataset.g === g)); }
function clearSel() { for (const p of pads()) p.querySelectorAll(".g").forEach(b => b.classList.remove("sel")); }
function setOpen(o) { document.querySelectorAll(".g").forEach(b => { b.classList.toggle("shut", !o); b.classList.remove("live"); }); barLive = null; }
// 判定條：每幀更新。拍子中只有判定區間內按鍵才會亮起來（區間外變暗＝按了不算）
let barLive = null;
function timingBar() {
  const bar = $("tbar"), m = match;
  const on = running && m && m.phase === "beat" && lead <= 0;
  bar.style.visibility = on ? "visible" : "hidden";
  if (!on) { if (barLive !== null && m?.phase !== "clash") { barLive = null; } return; }
  const end = m.deadline, pct = v => `${Math.max(0, Math.min(100, v / end * 100))}%`;
  $("tzone").style.left = pct(m.openAt); $("tzone").style.width = `${(end - m.openAt) / end * 100}%`;
  $("tb0").style.left = "0%"; $("tb1").style.left = pct(m.interval); $("tgo").style.left = pct(2 * m.interval);
  $("tmark").style.left = pct(m.t);
  const live = m.open;
  if (live !== barLive) {
    barLive = live; bar.classList.toggle("open", live);
    document.querySelectorAll(".g").forEach(b => { b.classList.toggle("shut", !live); b.classList.toggle("live", live); });
  }
}
// 拼刀輸入畫面：上面提示詞、五格（自己看得到自己輸入的招；同機雙人只顯示填了幾格，不偷看）、剩餘時間條
const GICON = { rock: "✊", scissors: "✌️", paper: "✋" };
let seqKey = "";
function clashUI() {
  const box = $("seq"), m = match, c = m?.clash;
  const on = running && m?.phase === "clash" && c && c.stage === "input";
  if (box.hidden !== !on) box.hidden = !on;
  if (!on) { seqKey = ""; return; }
  const intro = m.t < m.C.clashIntro, two = mode === "local2p";
  const rows = two ? [0, 1] : [mySeat()];
  const seqs = rows.map(i => (c.seq[i] ?? []));
  const key = `${intro}|${seqs.map(q => q.join(",")).join("/")}`;
  if (key !== seqKey) {
    seqKey = key;
    const mine = seqs[0].length, n = m.C.cuts;
    $("seqHint").textContent = intro ? "⚔ 鎖刀！準備連按五招…" : two ? `兩人各輸入五招（${seqs.map(q => q.length).join("／")}）` : mine >= n ? "輸入完成！等對手…" : `快速輸入五招！（${mine}／${n}）`;
    $("seqRows").innerHTML = rows.map((who, r) => `<div class="seqRow${two ? " p" + who : ""}">${Array.from({ length: n }, (_, k) => { const g = seqs[r][k]; return `<b class="${g ? "on" : ""}${k === seqs[r].length && !intro ? " cur" : ""}">${g ? (two ? "●" : GICON[g]) : k + 1}</b>`; }).join("")}</div>`).join("");
    document.querySelectorAll(".g").forEach(b => { const full = !two && mine >= n; b.classList.toggle("shut", intro || full); b.classList.toggle("live", !intro && !full); });
  }
  const left = Math.max(0, m.inputEnd - m.t), tot = m.inputEnd - m.C.clashIntro;
  $("seqTime").firstElementChild.style.width = `${intro ? 100 : left / tot * 100}%`;
}
// 手感評分（只在畫面這邊算，不影響勝負）：每回合最後按的那一下算分，連續「好」以上疊連擊
const PTS = { perfect: 100, good: 60, late: 30 };
const score = [null, null];
function resetScore() { for (const i of [0, 1]) score[i] = { pts: 0, combo: 0, best: 0, n: 0, perfect: 0, ink: 0 }; lastG[0] = lastG[1] = null; scoreHud(); }
const lastG = [null, null], lastD = [null, null];
const localSeat = i => me < 0 || i === me;
function scoreHud(pop) {
  for (const i of [0, 1]) {
    const el = $("sc" + i); if (!el) continue;
    const S = score[i]; if (!S || !running || !localSeat(i) || mode === "tutorial") { el.textContent = ""; continue; }
    el.innerHTML = `手感 <b>${S.pts.toLocaleString()}</b>${S.combo >= 2 ? ` <i>×${S.combo} 連</i>` : ""}`;
    if (pop === i) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
  }
}
function rank(S) { if (!S || !S.n) return "—"; const a = S.pts / S.n; return a >= 120 ? "S" : a >= 85 ? "A" : a >= 55 ? "B" : "C"; }
// 這回合贏家那一拳的手感 → 有機率出「墨雷」（黑色雷光的會心一擊，純演出）
function inkRoll(e) {
  if (e.win === null || e.clash) return false;
  const w = e.win, d = localSeat(w) && lastD[w] !== null ? lastD[w] : (match.pickAt?.[w] != null ? match.pickAt[w] - 2 * match.interval : null);
  if (d === null) return false;
  const g = grade(d, match.C), p = g === "perfect" ? 0.4 : g === "good" ? 0.08 : 0;
  return Math.random() < p;
}
const GRADE = { perfect: ["完美！", "#ffe08a"], good: ["好！", "#bfe3ff"], late: ["壓線！", "#ffb38a"], early: ["太早！等亮起來", "#ff8a7a"] };
function showGrade(k, at) {
  const [txt, col] = GRADE[k], g = $("tgrade"); g.className = ""; void g.offsetWidth; g.textContent = txt; g.style.color = col; g.className = "on";
  if (at !== undefined && match) { const t = $("ttick"); t.style.left = `${Math.max(0, Math.min(100, at / match.deadline * 100))}%`; t.style.background = col; t.className = "on"; }
}

// ---------- 演出時間點（畫面告訴我們：命中、拼刀、落地…）----------
function onCue(kind, r) {
  if (!running) return;        // 標題畫面背景的示範對打：只演動畫，不動 HUD、不出聲
  const hot = match ? Math.min(1, Math.max(0, (0.62 - match.interval) / 0.32)) : 0;
  if (kind === "dash") sfx.play("dash");
  if (kind === "hit" || kind === "break") {
    sfx.play(kind, hot); buzz(kind === "break" ? [50, 30, 70] : 28);
    const l = 1 - r.win; hearts(l, r.hp[l], r.hp[l]); streaks();
    if (r.clash) say(r.ko ? "K.O.!" : me < 0 ? `${names[r.win]} 拼刀勝！` : r.win === me ? "拼刀勝！" : "拼刀輸了…", "brk", me >= 0 && r.win !== me ? "#ff8a7a" : "#fff");
    else if (r.brk || r.ko) say(r.ko ? "K.O.!" : "BREAK!", "brk");
    else if (me < 0) say(`${names[r.win]} 勝！`, "", r.win === 0 ? "#ffcf8a" : "#9ff5c6");
    else say(r.win === me ? "勝！" : "被打中！", "", r.win === me ? "#ffe08a" : "#ff8a7a");
  }
  if (kind === "clash") {
    sfx.play("clash"); buzz(18);
    if (r.clash) say("平分秋色！<small>五刀打平，誰都沒扣血</small>", "", "#dfe8ff");
    else if (r.clashNext) say("同招兩次！<small>下回合拼刀</small>", "brk", "#ffd24a");
    else if (r.clashes) say(`平手！<small>同招 ${r.clashes}／${match.C.clashAfter}，再一次就拼刀</small>`, "", "#dfe8ff");
    else say("平手！<small>拼招彈開</small>", "", "#dfe8ff");
  }
  if (kind === "land") sfx.play("land");
  if (kind === "jab") { sfx.play("hit", 0); buzz(10); }          // 對打中的小拳小刀（不扣血、不跳字）
  if (kind === "block") { sfx.play("clash"); buzz(8); }
  if (kind === "art") { sfx.play("finisher"); buzz([20, 30, 60]); }
  if (kind === "ink") { sfx.play("break", 1); sfx.play("finisher"); buzz([80, 40, 120]); say("墨雷！<small>會心一擊・手感分數 ×2</small>", "brk", "#ff4a4a"); }
  if (kind === "grab") { sfx.play("lock"); buzz([15, 15, 25]); }
  if (kind === "slash") sfx.play("slash");
  if (kind === "lock") { sfx.play("lock"); buzz([20, 20, 40]); }
  if (kind === "cut") { sfx.play("cut", hot); buzz(22); }
  if (kind === "cutclash") { sfx.play("clash"); buzz(12); }
  if (kind === "finisher") { sfx.play("finisher"); buzz([30, 20, 30, 20, 60]); }
}

// ---------- 流程 ----------
function begin(m) {
  sfx.unlock();
  for (const id of ["title", "over", "lobby", "lessonCard", "paused"]) $(id).hidden = true;
  $("top").hidden = false; $("pauseBtn").hidden = mode === "online";
  match = m;
  stage.reset(); hearts(0, match.hp[0]); hearts(1, match.hp[1]); streaks(); tempo(); clearSel(); setOpen(true); nameUI();
  $("cueWord").className = ""; $("msg").className = ""; $("cue").classList.remove("off");
  running = true; paused = false; resetScore();
  say("準備", "", "#dfe8ff");
}
function start() {
  if (mode === "online") return;
  if (mode === "tutorial") return startLesson(lesson);
  if (mode === "dummy") return startDummy();
  ai = mode === "ai" ? new BeatAI(lv) : null;
  names = mode === "ai" ? ["你", `電腦・${AI_LEVELS[lv].label}`] : ["P1", "P2"];
  begin(new Match()); lead = 0.9;
}
function over(e) {
  running = false; $("top").hidden = true; $("netBanner").hidden = true;
  if (mode === "tutorial") return;
  const S = e.stats, w = e.winner;
  let title, sub;
  if (me < 0) { title = `勝負已分・${names[w]} 獲勝！`; sub = `同機雙人・打到第 ${S.rounds} 回合`; sfx.play("win"); }
  else {
    const win = w === me; sfx.play(win ? "win" : "lose");
    const who = mode === "online" ? "對手" : "電腦";
    title = win ? "勝負已分・你贏了！" : `勝負已分・${who}贏了`;
    sub = mode === "online" ? `線上對戰・打到第 ${S.rounds} 回合` : `${AI_LEVELS[lv].label}難度・撐到第 ${S.rounds} 回合`;
    if (e.forced) sub = win ? "對手離開或斷線太久，判你獲勝" : "斷線太久，這局判輸";
  }
  $("oTitle").textContent = title; $("oSub").textContent = sub;
  const a = me < 0 ? 0 : me, b = 1 - a;
  const A = me < 0 ? names[0] : "你", B = me < 0 ? names[1] : (mode === "online" ? "對手" : "電腦");
  const sc = score[a], rows = [...(sc && mode !== "tutorial" ? [[`${A}手感評分`, `${rank(sc)}（${sc.pts.toLocaleString()} 分）`], [`${A}完美／最長連擊`, `${sc.perfect} 次／${sc.best} 連`], [`${A}墨雷`, `${sc.ink} 次`]] : []), ["回合數", S.rounds], ["拼刀", `${S.clashes ?? 0} 次（${A}贏 ${S.clashWins?.[a] ?? 0}）`], ["最快拍速", `${Math.round(60 / S.fastest)} BPM`], [`${A}贏的回合`, S.wins[a]], [`${B}贏的回合`, S.wins[b]], [`${A}最長連勝`, S.best[a]], [`${A} BREAK!`, S.breaks[a]], [`${A}太慢沒出`, S.timeouts[a]], ["平手", S.draws]];
  $("oStats").innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  $("again").textContent = mode === "online" ? "再來一局" : "再來一局";
  $("again").disabled = false;
  $("toTitle").textContent = mode === "ai" ? "換難度" : mode === "online" ? "離開房間" : "回標題";
  setTimeout(() => { $("over").hidden = false; }, 350);
}
function pause() { if (!running || paused || mode === "online") return; paused = true; $("paused").hidden = false; }
function resume() { paused = false; $("paused").hidden = true; last = performance.now(); }

function handle(e) {
  if (e.type === "beat") {
    stage.onBeat(e); cue(e.n);
    const hot = Math.min(1, Math.max(0, (0.62 - e.interval) / 0.32));
    sfx.play(e.n === 2 ? "go" : "clap", hot); buzz(e.n === 2 ? 14 : 6);
  } else if (e.type === "start") {
    $("msg").className = "";
  } else if (e.type === "pick") {
    if (mode === "tutorial" && e.who === 0) roundPicks++;
    const show = me < 0 || e.who === me;          // 電腦／對手按了什麼不能亮
    if (e.cut !== undefined) { if (show) { sfx.play("pick"); buzz(6); } }   // 拼刀輸入：填進下面的五格（clashUI 每幀畫）
    else if (show) { setSel(e.who, e.g); sfx.play("pick"); }
  } else if (e.type === "clash") {
    stage.onClash(e); clearSel(); setOpen(false); clashMeter();
    const w = $("cueWord"); w.className = ""; void w.offsetWidth; w.textContent = "拼刀"; w.className = "on go";
    [...$("dots").children].forEach(d => d.classList.remove("on"));
    say("⚔ 拼刀！<small>快速輸入五招，輸完一起開打</small>", "brk", "#ffe9a8");
    if (mode === "dummy") $("cTip").textContent = "拼刀：趁時間內連按五招（按一下填一格），兩邊輸完就五刀一起開打，砍中比較多刀的人大招扣 2 顆心";
  } else if (e.type === "clashgo") {
    stage.onClashGo(e); setOpen(false); sfx.play("clash"); buzz([30, 20, 50]);
    const w = $("cueWord"); w.className = ""; void w.offsetWidth; w.textContent = "決！"; w.className = "on go";
    $("msg").className = "";
  } else if (e.type === "cut") {
    stage.onCut(e); clearSel(); sfx.play("cutbeat"); buzz(8);
    const w = $("cueWord"); w.className = ""; void w.offsetWidth; w.textContent = ["壹", "貳", "參", "肆", "伍"][e.n] ?? `第 ${e.n + 1} 刀`; w.className = "on go";
  } else if (e.type === "resolve" && e.clash) {
    stage.onResolve(e); setOpen(false); $("cue").classList.add("off"); clashMeter();
    if (mode === "dummy") dummyResolve(e);
  } else if (e.type === "resolve") {
    const ink = inkRoll(e); if (ink) { stage.inkNext = true; if (score[e.win]) score[e.win].ink++; }
    for (const i of [0, 1]) {
      const S = score[i]; if (!S || !localSeat(i)) continue;
      const k = e.timeout[i] ? null : lastG[i];
      if (k) { S.n++; S.combo = k === "late" ? 0 : S.combo + 1; S.best = Math.max(S.best, S.combo); if (k === "perfect") S.perfect++; S.pts += Math.round(PTS[k] * (1 + Math.min(S.combo, 10) * 0.1) * (ink && e.win === i ? 2 : 1)); }
      else { S.n++; S.combo = 0; }
      scoreHud(k ? i : undefined);
    }
    lastG[0] = lastG[1] = null; lastD[0] = lastD[1] = null;
    stage.onResolve(e); ai?.observe(e, 0); setOpen(false); $("cue").classList.add("off"); clashMeter();
    const [t0, t1] = e.timeout;
    if (t0 && t1) say("都沒出！", "", "#ffb1a8");
    else if (me < 0) { if (t0 || t1) { say(`${names[t0 ? 0 : 1]} 太慢了！`, "", "#ff8a7a"); sfx.play("miss"); } }
    else if (e.timeout[me]) { say("太慢了！", "", "#ff8a7a"); sfx.play("miss"); }
    else if (e.timeout[1 - me]) say(mode === "online" ? "對手慢了！" : mode === "tutorial" ? "師兄慢了！" : "電腦慢了！", "", "#ffe08a");
    if (!e.result) streaks();
    if (mode === "tutorial") lessonResolve(e);
    if (mode === "dummy") dummyResolve(e);
  } else if (e.type === "round") {
    stage.onRound(e); clearSel(); setOpen(false); barLive = null; $("ttick").className = ""; $("tgrade").className = ""; tempo(); streaks(); $("cue").classList.remove("off");
    roundPicks = 0;
    if (mode === "dummy") dummyRound();
    if (e.round % 4 === 0 && match.C.accel < 1) say("加速！", "", "#ff9a6a");
  } else if (e.type === "resync") {
    stage.onRound(e); clearSel(); setOpen(e.phase === "beat"); tempo(); streaks(); hearts(0, match.hp[0]); hearts(1, match.hp[1]);
  } else if (e.type === "over") over(e);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running && !paused) {
    if (lead > 0) { lead -= dt; if (lead <= 0) $("msg").className = ""; }
    else if (mode === "online") match.update(dt);                 // 線上：時間跟著伺服器走，不等畫面定格
    // 畫面在定格（hitstop）時，拍子也一起等，演出才不會被下一拍切掉
    else if (!(match.phase === "show" && stage.stop > 0)) { match.update(dt); if (!noAI) { ai?.update(match, 1); tutorBot(); dummyBot(); } }
    for (const e of match.drain()) handle(e);
  }
  if (!paused) stage.update(dt);
  timingBar();
  clashUI();
  stage.draw();
  requestAnimationFrame(loop);
}

// ---------- 輸入（按下當下就算，不等放開）----------
const mySeat = () => (me < 0 ? 0 : me);
function press(g, btn, who = mySeat()) {
  sfx.unlock();
  if (!running || paused) return;
  if (btn) btn.classList.add("down");
  if (lead > 0 || !match.open) {
    btn?.classList.remove("nope"); void btn?.offsetWidth; btn?.classList.add("nope");
    if (lead <= 0 && match.early) { showGrade("early", match.t); sfx.play("miss"); if (mode === "dummy") { dStat.early = (dStat.early ?? 0) + 1; $("cTip").textContent = "太早了！第二聲「拍」之後、判定條亮起來才算"; dummyGoal(); } }
    return;
  }
  const ok = match.pick(who, g);
  if (ok && match.phase === "beat") { const d = match.t - 2 * match.interval, k = grade(d, match.C); showGrade(k, match.t); lastG[who] = k; lastD[who] = d; }
  if (ok && mode === "dummy") dummyTiming();
  for (const e of match.drain()) handle(e);
}
document.querySelectorAll(".g").forEach(b => {
  const who = () => mode === "local2p" ? +(b.closest("[data-p]")?.dataset.p ?? 0) : mySeat();
  b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); press(b.dataset.g, b, who()); });
  const up = () => b.classList.remove("down");
  b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
  b.addEventListener("contextmenu", e => e.preventDefault());
});
// 單人／線上：A S D、J K L、1 2 3 都能按；同機雙人：P1＝A S D（1 2 3），P2＝J K L（7 8 9）
const KEYS = { KeyA: ["rock", 0], KeyS: ["scissors", 0], KeyD: ["paper", 0], Digit1: ["rock", 0], Digit2: ["scissors", 0], Digit3: ["paper", 0], KeyJ: ["rock", 1], KeyK: ["scissors", 1], KeyL: ["paper", 1], Digit7: ["rock", 1], Digit8: ["scissors", 1], Digit9: ["paper", 1] };
const keyWho = k => mode === "local2p" ? k[1] : mySeat();
const keyBtn = (g, p) => padOf(p)?.querySelector(`.g[data-g="${g}"]`);
addEventListener("keydown", e => {
  if (e.repeat || e.target.closest?.("input")) return;
  const k = KEYS[e.code];
  if (k) { e.preventDefault(); const p = keyWho(k); press(k[0], keyBtn(k[0], p), p); }
  else if (e.code === "Escape" || e.code === "KeyP") paused ? resume() : pause();
  else if ((e.code === "Enter" || e.code === "Space") && !$("title").hidden && mode !== "online") start();
});
addEventListener("keyup", e => { const k = KEYS[e.code]; if (k) keyBtn(k[0], keyWho(k))?.classList.remove("down"); });
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
addEventListener("blur", () => pause());
for (const ev of ["gesturestart", "dblclick"]) document.addEventListener(ev, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (!e.target.closest(".card")) e.preventDefault(); }, { passive: false });   // 選單卡片太高時還能滑

// ---------- 標題畫面（依模式換內容）----------
const TITLE = {
  ai: ["單人對戰", "拳刃交鋒・節奏對決"],
  local2p: ["同機雙人", "拳刃交鋒・節奏對決"],
  online: ["線上對戰", "拳刃交鋒・節奏對決"],
  tutorial: ["互動教學", "拳刃交鋒・節奏對決・4 關學會"],
  dummy: ["打木樁訓練場", "拳刃交鋒・節奏對決・無限血慢慢練"],
};
$("tTitle").textContent = TITLE[mode][0]; $("tSub").textContent = TITLE[mode][1]; document.title = `拳刃交鋒・節奏對決・${TITLE[mode][0]}`;
$("lvs").hidden = mode !== "ai";
$("twoHelp").hidden = mode !== "local2p";
$("netBox").hidden = mode !== "online";
$("tutHelp").hidden = mode !== "tutorial";
$("dumBox").hidden = mode !== "dummy";
$("dClash").hidden = mode !== "dummy";
$("start").hidden = mode === "online";
$("start").textContent = mode === "tutorial" ? "從第 1 關開始" : mode === "dummy" ? "開始練！" : "開打！";
document.querySelectorAll("#modes a").forEach(a => a.setAttribute("aria-current", String(a.dataset.m === mode)));
nameUI();

function lvUI() { document.querySelectorAll("#lvs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lv === lv))); }
document.querySelectorAll("#lvs button").forEach(b => b.addEventListener("click", () => { lv = b.dataset.lv; localStorage.setItem("fist.beat.lv", lv); lvUI(); sfx.unlock(); sfx.play("ui"); }));
$("start").addEventListener("click", () => { if (mode === "tutorial") lesson = 0; start(); });
$("again").addEventListener("click", () => {
  if (mode === "online") { sock?.rematch(); $("again").disabled = true; $("again").textContent = "等對手也按「再來一局」…"; return; }
  start();
});
$("toTitle").addEventListener("click", () => {
  if (mode === "online") { leaveRoom(); return; }
  $("over").hidden = true; $("title").hidden = false;
});
$("resume").addEventListener("click", resume);
$("quit").addEventListener("click", () => { running = false; paused = false; $("paused").hidden = true; $("top").hidden = true; $("title").hidden = false; $("coach").hidden = true; stage.reset(); });
$("pauseBtn").addEventListener("click", pause);
const muteUI = () => { $("muteBtn").textContent = sfx.muted ? "聲音：關" : "聲音：開"; };
$("muteBtn").addEventListener("click", () => { sfx.unlock(); sfx.setMute(!sfx.muted); muteUI(); });
lvUI(); muteUI();

// ---------- 線上對戰 ----------
function netMsg(t) { $("netMsg").textContent = t; }
async function hostRoom() {
  sfx.unlock(); $("netErr").textContent = ""; $("mkRoom").disabled = true;
  try { const code = await createBeatRoom(); joinRoom(code); }
  catch (err) { $("netErr").textContent = err instanceof TypeError || /JSON|Unexpected/.test(String(err)) ? "連不上伺服器，稍後再試" : err.message; }
  finally { $("mkRoom").disabled = false; }
}
function joinRoom(raw) {
  const code = String(raw || "").toUpperCase().trim();
  if (!isRoomCode(code)) { $("netErr").textContent = "房號是 4 碼英數字（不會有 0、O、1、I）"; return; }
  sfx.unlock(); $("netErr").textContent = "";
  history.replaceState(null, "", beatInvite(code));
  sock?.close(); match = null; lobby = null;
  sock = new BeatSocket(code, { onLobby, onState, onStatus });
  $("title").hidden = true; $("lobby").hidden = false;
  $("lbCode").textContent = code; $("lbLink").value = beatInvite(code);
  netMsg("連線中…"); renderLobby();
}
function leaveRoom() {
  sock?.leave(); sock = null; lobby = null; match = null; running = false;
  for (const id of ["over", "lobby", "netBanner"]) $(id).hidden = true;
  $("top").hidden = true; $("title").hidden = false; stage.reset();
  history.replaceState(null, "", location.pathname + "?mode=online");
}
function onStatus(s) {
  if (s.state === "joined") { me = s.seat; names = me === 0 ? ["你", "對手"] : ["對手", "你"]; nameUI(); renderLobby(); }
  else if (s.state === "reconnecting") { netMsg(`連線中斷，重新連線中…（第 ${s.retry} 次）`); if (running) { $("netBanner").hidden = false; $("netBanner").textContent = "連線不穩，重新連線中…"; } }
  else if (s.state === "ping") { $("ping").textContent = `${s.rtt} ms`; }
  else if (s.state === "error") { netMsg(s.msg); $("netErr").textContent = s.msg; if (s.code === "no_room" || s.code === "full") { $("lobby").hidden = true; $("title").hidden = false; sock = null; } }
}
function onLobby(l) {
  lobby = l;
  if (l.game && l.game !== "beat") { $("netErr").textContent = "這個房號是經典版的房間，請到「經典版」加入"; sock.close(); sock = null; $("lobby").hidden = true; $("title").hidden = false; return; }
  if (l.status === "countdown") { match = null; $("over").hidden = true; }   // 新的一局要開始了
  if (l.status === "paused") {
    if (match) match.frozen = true;
    $("netBanner").hidden = false; $("netBanner").textContent = l.pauseSeat === me ? "重新連線中…" : "對手斷線了，等他回來（15 秒）…";
  } else { if (match) match.frozen = false; $("netBanner").hidden = true; }
  renderLobby();
}
function onState(m) {
  if (!sock) return;
  if (!match) {
    if (m.view.phase === "over") return;                             // 上一局的尾巴
    begin(new RemoteMatch(sock));
    names = me === 0 ? ["你", "對手"] : ["對手", "你"]; nameUI();
  }
  match.apply(m);
  for (const e of match.drain()) handle(e);
}
let cdTimer = null;
function renderLobby() {
  if (!sock) return;
  const l = lobby, st = l?.status ?? "lobby";
  const showLobby = st === "countdown" || (st === "lobby" && !running);
  $("lobby").hidden = !showLobby;
  if (st === "lobby" && !running) $("over").hidden = true;          // 對手離開：回到等人畫面
  clearInterval(cdTimer);
  if (!l) return;
  const seats = l.seats ?? [];
  $("lbSeats").innerHTML = seats.map((s, i) => `<div class="${i === me ? "me" : ""}"><b>${i === me ? "你" : "對手"}</b><span>${!s.taken ? "還沒進來" : !s.online ? "斷線中" : s.ready ? "✅ 準備好了" : "在房間裡"}</span></div>`).join("");
  const mine = seats[me], other = seats[1 - me];
  $("lbReady").hidden = me < 0 || st === "countdown";
  $("lbReady").textContent = mine?.ready ? "取消準備" : "我準備好了！";
  $("lbReady").classList.toggle("hot", !mine?.ready);
  if (st === "countdown") {
    const tick = () => { const s = Math.max(0, Math.ceil((l.countdownEnd - sock.serverNow()) / 1000)); netMsg(`${s} 秒後開打！`); };
    tick(); cdTimer = setInterval(tick, 200);
  } else if (st === "over") {
    const o = seats[1 - me];
    if ($("again").disabled) $("again").textContent = o?.rematch ? "馬上開始…" : "等對手也按「再來一局」…";
    else if (o?.rematch) $("again").textContent = "對手想再來一局！按這裡";
    if (!o?.taken) { $("again").disabled = true; $("again").textContent = "對手離開房間了"; }
  } else if (!other?.taken) netMsg("把房號或邀請連結傳給朋友，等他進來");
  else if (!mine?.ready) netMsg(other.ready ? "對手準備好了，換你按！" : "兩個人都按「準備」就開打");
  else netMsg("等對手按準備…");
}
$("mkRoom").addEventListener("click", hostRoom);
$("joinBtn").addEventListener("click", () => joinRoom($("roomIn").value));
$("roomIn").addEventListener("input", e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4); });
$("roomIn").addEventListener("keydown", e => { if (e.key === "Enter") joinRoom(e.target.value); });
$("lbReady").addEventListener("click", () => { sfx.unlock(); sfx.play("ui"); sock?.ready(!lobby?.seats?.[me]?.ready); });
$("lbCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("lbLink").value); $("lbCopy").textContent = "✅ 已複製"; } catch { $("lbLink").select(); $("lbCopy").textContent = "請長按複製"; } setTimeout(() => { $("lbCopy").textContent = "📋 複製邀請連結"; }, 1600); });
$("lbLeave").addEventListener("click", leaveRoom);
if (mode === "online") {
  const qr = Q.get("room")?.toUpperCase();
  if (isRoomCode(qr)) { $("roomIn").value = qr; joinRoom(qr); }
}

// ---------- 互動教學 ----------
function startLesson(i) {
  lesson = i; roundPicks = 0; const L = LESSONS[i];
  prog = { wins: 0, changedWins: 0, timeouts: 0, breaks: 0, picked: 0 };
  ai = null; names = ["你", "師兄"];
  begin(new Match({ startInterval: L.interval, accel: L.accel, hearts: 99, clashAfter: 99 }));   // 教學專心練基本功，不進拼刀
  lead = 1.1;
  $("coach").hidden = false; $("cTitle").textContent = L.title; $("cTip").textContent = L.tip;
  coachGoal();
}
function coachGoal() { const L = LESSONS[lesson]; $("cGoal").textContent = `目標：${L.goal}（${Math.min(L.need, L.count(prog))}／${L.need}）`; }
function tutorBot() {
  if (mode !== "tutorial" || !match || match.phase !== "beat") return;
  if (!match.picks[1] && match.open) match.pick(1, LESSONS[lesson].cpu);
}
function lessonResolve(e) {
  const L = LESSONS[lesson];
  if (e.win === 0) { prog.wins++; if (roundPicks >= 2) prog.changedWins++; if (e.brk) prog.breaks++; }
  if (e.timeout[0]) prog.timeouts++; else prog.picked++;
  coachGoal();
  const hint = L.hint?.(e, roundPicks);
  if (hint) $("cTip").textContent = hint;
  if (L.count(prog) < L.need) return;
  const at = lesson;
  setTimeout(() => {
    if (!running || lesson !== at) return;
    running = false; $("top").hidden = true; $("coach").hidden = true;
    const lastOne = lesson === LESSONS.length - 1;
    $("lcTitle").textContent = lastOne ? "🎓 全部過關！" : `✅ ${L.title.split("：")[0]} 過關！`;
    $("lcText").textContent = lastOne ? "拍子、改招、太慢、BREAK! 全都會了。去跟電腦或朋友打一場吧！" : L.done;
    $("lcNext").textContent = lastOne ? "去打電腦" : `下一關：${LESSONS[lesson + 1].title.split("：")[1]}`;
    $("lcNext").onclick = () => { if (lastOne) location.href = "?mode=ai"; else startLesson(lesson + 1); };
    $("lcAgain").onclick = () => startLesson(lesson);
    $("lessonCard").hidden = false; sfx.play("win");
    try { localStorage.setItem("fist.beat.tut", String(Math.max(+(localStorage.getItem("fist.beat.tut") || 0), lesson + 1))); } catch {}
  }, Math.max(600, (e.show ?? 1.2) * 1000 * 0.85));
}
$("tutList").innerHTML = LESSONS.map((L, i) => `<button class="btn" data-l="${i}">${L.title.replace("：", "<br><small>")}</small></button>`).join("");
$("tutList").querySelectorAll("button").forEach(b => b.addEventListener("click", () => startLesson(+b.dataset.l)));

// ---------- 打木樁訓練場 ----------
function startDummy() {
  const S = DSPEED[dSpeed];
  ai = null; names = ["你", "木樁"];
  dBot = new BeatAI("normal"); dPlan = null;
  dStat = { rounds: 0, wins: 0, lose: 0, late: 0, presses: 0, err: 0, perfect: 0 };
  begin(new Match({ startInterval: S.iv, accel: S.accel, hearts: 99 }));
  lead = 0.9;
  $("coach").hidden = false; $("cTitle").textContent = `打木樁・${S.label}・木樁${DMODE[dMode]}`;
  $("cTip").textContent = dMode === "tell" ? "木樁頭上會先亮它要出的招，出剋它的那招！" : dMode === "none" ? "木樁不出手，專心抓「出！」的時機" : "木樁亂出，練反應跟節奏";
  dummyGoal(); dummyRound();
}
function dummyRound() {
  if (mode !== "dummy" || !match) return;
  dPlan = dMode === "none" ? null : { g: ["rock", "scissors", "paper"][Math.floor(Math.random() * 3)], at: match.openAt + (match.deadline - match.openAt) * Math.random() * 0.6 };
  stage.tell = dMode === "tell" && dPlan ? { who: 1, g: dPlan.g } : null;
}
function dummyBot() {
  if (mode !== "dummy" || !match) return;
  if (match.phase === "clash") { if (dMode !== "none") dBot.update(match, 1); return; }
  if (match.phase !== "beat" || !dPlan || match.picks[1]) return;
  if (match.t >= dPlan.at) match.pick(1, dPlan.g);
}
// 按下去的時機：跟「出！」那一拍差多少（負的＝早按，也算；正的＝寬容時間內晚按）
function dummyTiming() {
  if (match.phase !== "beat") return;
  const d = match.t - 2 * match.interval, ms = Math.round(d * 1000);
  dStat.presses++; dStat.err += Math.abs(d);
  let t;
  if (Math.abs(d) <= 0.06) { dStat.perfect++; t = `完美！剛好在「出！」（${ms >= 0 ? "+" : ""}${ms} ms）`; }
  else if (d < 0) t = `早 ${-ms} ms（在判定區間內，有算到；還可以改招）`;
  else t = `晚 ${ms} ms（寬容時間內，有算到）`;
  $("cTip").textContent = t;
  dummyGoal();
}
function dummyResolve(e) {
  dStat.rounds++;
  if (e.win === 0) dStat.wins++; else if (e.win === 1) dStat.lose++;
  if (e.timeout?.[0]) { dStat.late++; $("cTip").textContent = "太慢了！要在「出！」之前（或剛好）按"; }
  dummyGoal();
}
function dummyGoal() {
  const S = dStat, avg = S.presses ? Math.round(S.err / S.presses * 1000) : 0;
  $("cGoal").textContent = `回合 ${S.rounds}・命中 ${S.wins}・被打 ${S.lose}・太早 ${S.early ?? 0}・太慢 ${S.late}・完美 ${S.perfect}・平均誤差 ${avg} ms`;
}
function dumUI() {
  document.querySelectorAll("#dSpeed button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === dSpeed)));
  document.querySelectorAll("#dMode button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === dMode)));
}
document.querySelectorAll("#dSpeed button").forEach(b => b.addEventListener("click", () => { dSpeed = b.dataset.v; localStorage.setItem("fist.beat.dspeed", dSpeed); dumUI(); sfx.unlock(); sfx.play("ui"); }));
document.querySelectorAll("#dMode button").forEach(b => b.addEventListener("click", () => { dMode = b.dataset.v; localStorage.setItem("fist.beat.dmode", dMode); dumUI(); sfx.unlock(); sfx.play("ui"); }));
$("dClash").addEventListener("click", () => {
  if (!running || !match || mode !== "dummy") return;
  sfx.unlock(); match.clashNext = true; say("下一回合直接拼刀！", "", "#ffd24a");
});
dumUI();

// 標題畫面後面放一場電腦對電腦的示範，讓人一進來就看到動起來的樣子
preload().then(() => {
  requestAnimationFrame(loop);
  demo();
});
function demo() {
  const m = new Match({ hearts: 99 }), a = new BeatAI("normal"), b = new BeatAI("normal");
  const tick = () => {
    if (running || ($("title").hidden && $("lobby").hidden)) { setTimeout(tick, 300); return; }   // 對戰中／結算畫面：不要動到台上的角色
    m.update(1 / 30); a.update(m, 0); b.update(m, 1);
    for (const e of m.drain()) { if (e.type === "beat") stage.onBeat(e); else if (e.type === "resolve") stage.onResolve(e); else if (e.type === "clash") stage.onClash(e); else if (e.type === "cut") stage.onCut(e); else if (e.type === "clashgo") stage.onClashGo(e); else if (e.type === "round") { stage.onRound(e); if (m.interval < 0.4) { m.interval = 0.62; } } }
    setTimeout(tick, 1000 / 30);
  };
  tick();
}

window.__beat = {
  get match() { return match; }, stage, start, press, pause, resume, get running() { return running; }, get lead() { return lead; },
  setLv: v => { lv = v; }, setNoAI: v => { noAI = v; },                 // setNoAI：測試用，關掉電腦自己出招
  get mode() { return mode; }, get me() { return me; }, get lobby() { return lobby; }, get sock() { return sock; }, get lesson() { return lesson; }, get prog() { return prog; }, startLesson, LESSONS,
  get dStat() { return dStat; }, get dPlan() { return dPlan; }, setDummy: (sp, md) => { if (sp) dSpeed = sp; if (md) dMode = md; dumUI(); },
};
