// 拳刃交鋒・節奏對決 線上對戰：伺服器協定驗收（兩條真的 WebSocket）
//   先起後端：cd web && npx wrangler dev --port 8790
//   再跑：node test/fist-beat-online.mjs http://127.0.0.1:8790/fist/
//   檢查：建節奏房、大廳標示 game=beat、READY → 倒數 → 開打、藏招（對手在判定前收不到你的招）、判定一起公佈、
//         回合加速、太晚的按鍵不算、重連回原座位、經典房不收節奏按鍵、離開判勝、拼刀（同招兩次、五刀、藏刀）
import { windowAt } from "../public/fist/src/beat/rules.js";
// 2027-01 加了判定區間：「出！」前半拍才開始收招，太早送的不算。送招前先等到區間開（回合開始後幾毫秒）
const toWin = iv => sleep(Math.round(windowAt(iv) * 1000) + 30);
const BASE = (process.argv[2] ?? "http://127.0.0.1:8790/fist/").replace(/\/?$/, "/");
const WS = BASE.replace(/^http/, "ws");
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? "✓" : "✗"} ${m}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function room(game) { const r = await fetch(new URL("api/rooms" + (game ? "?game=" + game : ""), BASE), { method: "POST" }); return (await r.json()).room; }

function player(code, token) {
  const p = { msgs: [], seat: -1, token, lobby: null, view: null, events: [] };
  p.ws = new WebSocket(`${WS}ws/${code}`);
  p.opened = new Promise((res, rej) => { p.ws.onopen = res; p.ws.onerror = rej; });
  p.ws.onmessage = ev => {
    const m = JSON.parse(ev.data); p.msgs.push(m);
    if (m.t === "welcome") { p.seat = m.seat; p.token = m.token; }
    if (m.t === "lobby") p.lobby = m;
    if (m.t === "state") { p.view = m.view; p.events.push(...m.events); }
  };
  p.send = o => p.ws.send(JSON.stringify(o));
  p.join = async () => { await p.opened; p.send({ t: "join", token: p.token, name: "" }); await until(() => p.seat >= 0); };
  return p;
}
async function until(f, ms = 6000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("等太久：" + f); await sleep(15); } }
const has = (p, f) => p.events.some(f);

const code = await room("beat");
ok(/^[A-Z2-9]{4}$/.test(code), `建立節奏房：${code}`);
const a = player(code), b = player(code);
await a.join(); await b.join();
ok(a.seat === 0 && b.seat === 1, "兩人入座（0 號、1 號）");
await until(() => a.lobby && b.lobby?.seats?.[1]?.taken);
ok(a.lobby.game === "beat", "大廳標示這是節奏房（game=beat）");
a.send({ t: "ready", on: true }); b.send({ t: "ready", on: true });
await until(() => a.lobby.status === "countdown");
ok(true, "兩人都準備 → 倒數");
await until(() => a.lobby.status === "playing", 6000);
await until(() => a.view?.game === "beat");
ok(a.view.lead > 0 && a.view.hp.join() === "5,5", "開打：先「準備」、兩邊 5 顆心");

// 第 1 回合：a 出石頭、b 出剪刀
await until(() => has(a, e => e.type === "round"), 4000);
ok(true, "準備結束，第 1 回合開始（round 事件）");
await toWin(a.events.find(e => e.type === "round").interval);
a.send({ t: "pick", g: "paper" }); await sleep(40); a.send({ t: "pick", g: "rock" });
await until(() => has(a, e => e.type === "pick" && e.g === "rock"));
ok(a.view.myPick === "rock" || has(a, e => e.type === "pick" && e.g === "rock"), "自己收到自己按了什麼（改招，最後按的算）");
await sleep(150);
ok(!has(b, e => e.type === "pick") && b.view.myPick === null, "藏招：對手在判定前收不到你的招、畫面也看不到");
b.send({ t: "pick", g: "scissors" });
await until(() => has(a, e => e.type === "resolve"), 3000);
const r1 = a.events.find(e => e.type === "resolve");
ok(r1.picks.join() === "rock,scissors" && r1.win === 0 && r1.hp.join() === "5,4", "判定：兩邊的招一起公佈，石頭贏剪刀，對手扣 1");
ok(b.events.some(e => e.type === "resolve" && e.win === 0), "兩邊收到同一個判定");
ok(!b.events.some(e => e.type === "pick" && e.who === 0), "整回合對手都沒收到你的 pick 事件");

// 第 2 回合：比第 1 回合快；兩人都不出 → 都沒出（平手）；判定後才按的不算
await until(() => a.events.filter(e => e.type === "round").length >= 2, 4000);
const rounds = a.events.filter(e => e.type === "round");
ok(rounds[1].interval < rounds[0].interval, `第 2 回合拍子更快（${Math.round(60 / rounds[0].interval)} → ${Math.round(60 / rounds[1].interval)} BPM）`);
await until(() => a.events.filter(e => e.type === "resolve").length >= 2, 4000);
const r2 = a.events.filter(e => e.type === "resolve")[1];
ok(r2.timeout[0] && r2.timeout[1] && r2.result === 0, "兩人都沒出：都算太慢、平手不扣心");
b.send({ t: "pick", g: "rock" });                 // 判定後才按
await sleep(120);
ok(b.view.myPick === null, "判定後（演出中）按的不算");

// 重連：b 斷線 → 暫停 → 用同一個 token 回來 → 回到 1 號座位、接著打
const tok = b.token; b.ws.close();
await until(() => a.lobby.status === "paused", 3000);
ok(a.lobby.pauseSeat === 1, "對手斷線：對局暫停，標示是 1 號斷線");
const b2 = player(code, tok); await b2.join();
ok(b2.seat === 1, "帶同一個 token 回來：回到原座位");
await until(() => a.lobby.status === "playing" && b2.view?.game === "beat", 3000);
ok(b2.view.hp.join() === "5,4", "重連後立刻拿到目前畫面（心數接得上）");

// 離開：b2 離開 → a 獲勝
b2.send({ t: "leave" });
await until(() => a.lobby.status === "lobby" || a.lobby.status === "over", 3000);
await until(() => has(a, e => e.type === "over"), 3000);
ok(a.events.find(e => e.type === "over").winner === 0, "對手離開：判留下的人獲勝");

// ⚔️ 拼刀：同招對碰兩次 → 伺服器開拼刀，五刀各自判定，出刀一樣藏起來
{
  const c3 = await room("beat"), p = player(c3), q = player(c3);
  await p.join(); await q.join();
  await until(() => p.lobby?.seats?.[1]?.taken);
  p.send({ t: "ready", on: true }); q.send({ t: "ready", on: true });
  await until(() => p.view?.game === "beat", 9000);
  for (const [n, g] of [[1, "rock"], [2, "paper"]]) {
    await until(() => p.events.filter(e => e.type === "round").length >= n, 5000); await toWin(p.events.filter(e => e.type === "round")[n - 1].interval);
    p.send({ t: "pick", g }); q.send({ t: "pick", g });
    await until(() => p.events.filter(e => e.type === "resolve").length >= n, 4000);
  }
  const rr = p.events.filter(e => e.type === "resolve");
  ok(rr[0].clashes === 1 && rr[1].clashes === 2 && rr[1].clashNext, "線上：同招兩次，伺服器宣告下回合拼刀");
  await until(() => has(p, e => e.type === "clash") && has(q, e => e.type === "clash"), 5000);
  ok(p.view.phase === "clash" || has(p, e => e.type === "clash"), "兩邊都收到拼刀開始");
  await sleep(900 + 150);
  let leak = false;
  for (let i = 0; i < 5; i++) {
    p.send({ t: "pick", g: "scissors" }); await sleep(60);
    if (q.events.some(e => e.type === "pick" && e.who === 0)) leak = true;
    q.send({ t: "pick", g: "paper" });
    await sleep(440);
  }
  await until(() => p.events.some(e => e.type === "resolve" && e.clash), 4000);
  const cuts = p.events.filter(e => e.type === "cut"), fin = p.events.find(e => e.type === "resolve" && e.clash);
  ok(!leak && !q.events.some(e => e.type === "pick" && e.who === 0), "拼刀時對手也收不到你這刀出什麼");
  ok(cuts.length === 5 && cuts.every(c => c.wins), `五刀都有公佈判定（${cuts.map(c => c.win ?? "平").join(" ")}）`);
  ok(fin.win === 0 && fin.cutWins[0] > fin.cutWins[1] && fin.hp[1] === 3, `拼刀勝：剪刀砍布 ${fin.cutWins.join(":")}，對手扣 2 顆心（剩 ${fin.hp[1]}）`);
  ok(q.events.some(e => e.type === "resolve" && e.clash && e.win === 0), "兩邊收到同一個拼刀結果");
  for (const x of [p, q]) x.ws.close();
}

// 經典房不收節奏按鍵
const c2 = await room(); const x = player(c2); await x.join();
await until(() => x.lobby);
ok(x.lobby.game === "classic", "沒帶 game 的房間還是經典版（舊的線上對戰不受影響）");
x.send({ t: "pick", g: "rock" }); await sleep(100);
ok(!x.msgs.some(m => m.t === "state"), "經典房不理節奏按鍵");
for (const p of [a, x]) p.ws.close();

console.log(`\n${fail ? "✗" : "✓"} 節奏對決線上協定：${pass} 過、${fail} 沒過`);
process.exit(fail ? 1 : 0);
