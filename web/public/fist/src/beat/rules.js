// beat/rules.js — 《拳刃交鋒》節奏對決：純規則（不碰畫面，Node 測試可直接跑）
//   一回合三拍：「拍」「拍」「出！」，第三拍判定。拍子一回合比一回合快。
//   沒過熱、沒走位，只有剪刀石頭布。沒出＝直接輸。
//   判定區間：只有「出！」前一小段到「出！」後寬限內按的才算（太早按無效），區間內可以改招，最後按的算數。

export const BEAT = {
  startInterval: 0.62,   // 第一回合一拍幾秒
  accel: 0.94,           // 每回合拍距 ×0.94（越來越快）
  minInterval: 0.30,     // 最快一拍 0.3 秒
  grace: 0.14,           // 第三拍之後還收招的寬限（手機觸控延遲；2027-01 從 0.10 放寬）
  windowLead: 0.75,      // 判定區間從「出！」前 3/4 拍開始（第二聲「拍」之後一點點；太早按不算。2027-01 從半拍放寬）
  windowMin: 0.24,       // 拍子再快，「出！」前至少還有 0.24 秒可以按（從 0.16 放寬）
  openSlack: 0,          // 伺服器多開一點點（網路時間差），單機是 0
  perfect: 0.06,         // 「出！」前後 60ms 內＝完美
  hearts: 5,             // 每人幾顆心
  breakStreak: 3,        // 連贏第 3 回合（之後每 3 回合）＝BREAK!，一次扣 2 顆
  showMax: 2.6,          // 判定後演出秒數（開場慢拍：有空間演完整套對打——格擋、連打、抓起來摔）
  showMin: 0.82,         // 最快時的演出秒數（再短就看不清楚誰贏）
  showSlope: 5.6,        // 拍距每快 0.1 秒，演出短 0.56 秒：前幾回合演好演滿，越打越快越精簡
  breakExtra: 0.45,      // BREAK! 多演一下
  koExtra: 0.9,          // 最後一擊多演一下
  // ⚔️ 拼刀：同招對碰（平手、兩邊都有出）累積 clashAfter 次 → 下一段進拼刀
  clashAfter: 2,
  clashIntro: 0.9,       // 「拼刀！」兩人貼上去鎖刀
  cuts: 5,               // 五連斬：每一刀都是一次剪刀石頭布
  clashInput: 3.5,       // 2027-01：先在這段時間內快速輸入五招（按一下填一格），兩邊都填滿就提早開打
  cutGrace: 0.06,        // 輸入時間多收一點（觸控延遲）
  clashGo: 0.45,         // 輸入完 →「決！」到第一刀之間
  cutShow: 0.62,         // 播放時每一刀演多久
  clashDmg: 2,           // 拼刀贏家的大招扣幾顆
  clashExtra: 0.6,       // 拼刀大招多演一下
};

export const GESTURES = ["rock", "scissors", "paper"];
export const NAME = { rock: "石頭", scissors: "剪刀", paper: "布" };
export const BEATS = { rock: "scissors", scissors: "paper", paper: "rock" };   // 左邊贏右邊

// 0＝平手（含兩邊都沒出），1＝左邊（0 號）贏，2＝右邊（1 號）贏
export function judge(a, b) {
  if (!a && !b) return 0;
  if (!a) return 2;
  if (!b) return 1;
  if (a === b) return 0;
  return BEATS[a] === b ? 1 : 2;
}

// 判定區間開始時間（從回合開始算）＝「出！」前 max(3/4 拍, 0.24 秒)
export const windowAt = (interval, C = BEAT) => 2 * interval - Math.max(C.windowMin, interval * C.windowLead);
// 按下時機評語：d＝跟「出！」差幾秒
export const grade = (d, C = BEAT) => (Math.abs(d) <= C.perfect ? "perfect" : d < 0 ? "good" : "late");
export const showTime = (interval, C = BEAT) => Math.min(C.showMax, Math.max(C.showMin, C.showMin + (interval - C.minInterval) * C.showSlope));

export class Match {
  constructor(opts = {}) {
    this.C = { ...BEAT, ...opts };
    this.hp = [this.C.hearts, this.C.hearts];
    this.streak = [0, 0];
    this.round = 1;
    this.interval = this.C.startInterval;
    this.phase = "beat";      // beat（拍子中、可出招）→ show（演出）→ beat … → over
    this.t = 0;               // 這個階段經過幾秒
    this.picks = [null, null];
    this.pickAt = [null, null];
    this.last = null;         // 最近一次判定結果
    this.winner = null;       // 0／1：整場結束
    this.events = [];
    this.beatsFired = 0;
    this.clashes = 0;          // 同招對碰累積（拼刀量表）
    this.clashNext = false;
    this.clash = null;         // 拼刀中：{ cut, picks, wins, log }
    this.stats = { rounds: 0, wins: [0, 0], draws: 0, timeouts: [0, 0], breaks: [0, 0], best: [0, 0], fastest: this.interval, clashes: 0, clashWins: [0, 0] };
  }
  get deadline() { return 2 * this.interval + this.C.grace; }
  // 判定區間開始（從這回合開始算幾秒）
  get openAt() { return windowAt(this.interval, this.C) - this.C.openSlack; }
  get open() {
    if (this.phase === "clash") return this.clash.stage === "input" && this.t >= this.C.clashIntro && this.t < this.inputEnd;
    return this.phase === "beat" && this.t >= this.openAt && this.t < this.deadline;
  }
  // 還沒到判定區間（太早）
  get early() { return this.phase === "beat" && this.t < this.openAt; }
  // 拼刀輸入截止（從拼刀開始算）
  get inputEnd() { return this.C.clashIntro + this.C.clashInput + this.C.cutGrace; }
  // 播放時第 c 刀的判定時間
  cutEnd(c) { return this.clash.goAt + this.C.clashGo + c * this.C.cutShow; }
  // 目前拍點：0＝第一拍之後、1＝第二拍之後、2＝「出！」之後
  get beatIndex() { return this.phase !== "beat" ? -1 : Math.min(2, Math.floor(this.t / this.interval)); }

  pick(i, g) {
    if (!this.open || !GESTURES.includes(g)) return false;
    if (this.phase === "clash") {
      const c = this.clash; if (c.seq[i].length >= this.C.cuts) return false;
      c.seq[i].push(g);
      this.events.push({ type: "pick", who: i, g, cut: c.seq[i].length - 1 });
      return true;
    }
    const changed = this.picks[i] !== g;
    this.picks[i] = g; this.pickAt[i] = this.t;
    if (changed) this.events.push({ type: "pick", who: i, g, d: this.t - 2 * this.interval });
    return true;
  }

  update(dt) {
    if (this.phase === "over") return;
    this.t += dt;
    if (this.phase === "beat") {
      while (this.beatsFired < 3 && this.t >= this.beatsFired * this.interval) {
        this.events.push({ type: "beat", n: this.beatsFired, interval: this.interval, round: this.round });
        this.beatsFired++;
      }
      if (this.t >= this.deadline) this.resolve();
    } else if (this.phase === "clash") {
      const c = this.clash, C = this.C;
      if (c.stage === "input") {
        const full = c.seq[0].length >= C.cuts && c.seq[1].length >= C.cuts;
        if (this.t >= this.inputEnd || (full && this.t >= C.clashIntro)) {
          c.stage = "play"; c.goAt = this.t;
          this.events.push({ type: "clashgo", filled: [c.seq[0].length, c.seq[1].length] });
        }
      }
      if (c.stage === "play") {
        while (c.cut < C.cuts && this.t >= this.cutEnd(c.cut)) this.judgeCut();
        if (c.cut >= C.cuts && this.t >= this.cutEnd(C.cuts - 1) + C.cutShow * 0.6) this.finishClash();
      }
    } else if (this.phase === "show" && this.t >= this.showFor) {
      if (this.winner !== null) { this.phase = "over"; this.events.push({ type: "over", winner: this.winner, stats: this.stats }); return; }
      if (this.clashNext) { this.startClash(); return; }
      this.round++;
      this.interval = Math.max(this.C.minInterval, this.interval * this.C.accel);
      this.stats.fastest = Math.min(this.stats.fastest, this.interval);
      this.phase = "beat"; this.t = 0; this.beatsFired = 0;
      this.picks = [null, null]; this.pickAt = [null, null];
      this.events.push({ type: "round", round: this.round, interval: this.interval });
    }
  }

  resolve() {
    const [a, b] = this.picks, r = judge(a, b), S = this.stats;
    S.rounds++;
    const res = { type: "resolve", round: this.round, picks: [a, b], result: r, win: r ? r - 1 : null, dmg: 0, brk: false, timeout: [!a, !b], ko: false, interval: this.interval };
    if (!a) S.timeouts[0]++;
    if (!b) S.timeouts[1]++;
    if (r === 0) {
      S.draws++;
      if (a && b) { this.clashes++; if (this.clashes >= this.C.clashAfter) { this.clashNext = true; res.clashNext = true; } }
      res.clashes = this.clashes;
    } else {
      const w = r - 1, l = 1 - w;
      this.streak[w]++; this.streak[l] = 0;
      S.wins[w]++; S.best[w] = Math.max(S.best[w], this.streak[w]);
      res.brk = this.streak[w] % this.C.breakStreak === 0;
      res.dmg = res.brk ? 2 : 1;
      if (res.brk) S.breaks[w]++;
      this.hp[l] = Math.max(0, this.hp[l] - res.dmg);
      res.streak = this.streak[w];
      if (this.hp[l] === 0) { res.ko = true; this.winner = w; }
    }
    res.hp = [...this.hp];
    this.showFor = showTime(this.interval, this.C) + (res.brk ? this.C.breakExtra : 0) + (res.ko ? this.C.koExtra : 0);
    res.show = this.showFor;
    this.last = res;
    this.phase = "show"; this.t = 0;
    this.events.push(res);
  }

  // ---------- ⚔️ 拼刀 ----------
  startClash() {
    this.clashNext = false; this.clashes = 0;
    this.phase = "clash"; this.t = 0;
    this.clash = { stage: "input", seq: [[], []], cut: 0, goAt: null, wins: [0, 0], log: [] };
    this.stats.clashes++;
    this.events.push({ type: "clash", cuts: this.C.cuts, input: this.C.clashInput, intro: this.C.clashIntro, round: this.round });
  }
  judgeCut() {
    const c = this.clash, a = c.seq[0][c.cut] ?? null, b = c.seq[1][c.cut] ?? null, r = judge(a, b);
    const e = { type: "cut", n: c.cut, picks: [a, b], result: r, win: r ? r - 1 : null };
    if (r) c.wins[r - 1]++;
    e.wins = [...c.wins];
    c.log.push(e);
    c.cut++;
    this.events.push(e);
  }
  finishClash() {
    const c = this.clash, S = this.stats, [w0, w1] = c.wins;
    const res = { type: "resolve", clash: true, round: this.round, cutWins: [w0, w1], cuts: c.log, picks: [null, null], timeout: [false, false], result: 0, win: null, dmg: 0, brk: false, ko: false, interval: this.interval };
    S.rounds++;
    if (w0 !== w1) {
      const w = w0 > w1 ? 0 : 1, l = 1 - w;
      // 大招用贏家最後一刀砍贏的招
      const lastWin = [...c.log].reverse().find(x => x.win === w);
      res.result = w + 1; res.win = w; res.dmg = this.C.clashDmg; res.g = lastWin?.picks[w] ?? "scissors";
      res.picks = [w === 0 ? res.g : null, w === 1 ? res.g : null];
      S.clashWins[w]++; S.wins[w]++;
      this.streak[l] = 0;
      this.hp[l] = Math.max(0, this.hp[l] - res.dmg);
      res.streak = this.streak[w];
      if (this.hp[l] === 0) { res.ko = true; this.winner = w; }
    } else S.draws++;
    res.hp = [...this.hp];
    this.showFor = showTime(this.interval, this.C) + this.C.clashExtra + (res.ko ? this.C.koExtra : 0);
    res.show = this.showFor;
    this.last = res; this.clash = null;
    this.phase = "show"; this.t = 0;
    this.events.push(res);
  }

  drain() { const e = this.events; this.events = []; return e; }
}

// ---------------- 電腦 ----------------
// 跟玩家一樣只能在拍子裡「按」，不偷看玩家這回合出什麼；只記得玩家「以前」的習慣。
export const AI_LEVELS = {
  // think：在判定區間裡什麼時候按（0＝區間一開、1＝寬限最後一刻）
  easy:   { label: "輕鬆", think: [0.30, 0.95], read: 0.0,  miss: 0.14, missBelow: 0.40 },   // 手慢，拍子快了偶爾來不及出
  normal: { label: "普通", think: [0.15, 0.85], read: 0.30, miss: 0.04, missBelow: 0.34 },
  hard:   { label: "高手", think: [0.05, 0.75], read: 0.55, miss: 0,    missBelow: 0 },      // 會抓你的慣性
};

export class BeatAI {
  constructor(level = "normal", rng = Math.random) {
    this.L = AI_LEVELS[level] ?? AI_LEVELS.normal;
    this.rng = rng;
    this.hist = [];       // 玩家過去出的招
    this.plan = null;
  }
  // 每回合開始呼叫：決定這回合什麼時候按、按什麼
  plan_(m) {
    const L = this.L, r = this.rng;
    const o = m.openAt, span = m.deadline - o;
    const at = o + (L.think[0] + r() * (L.think[1] - L.think[0])) * span;
    const skip = m.interval < L.missBelow && r() < L.miss;
    let g = GESTURES[Math.floor(r() * 3)];
    if (this.hist.length >= 2 && r() < L.read) {
      // 玩家最常出的（最近 4 手）→ 出剋它的
      const cnt = { rock: 0, scissors: 0, paper: 0 };
      this.hist.slice(-4).forEach((h, i) => { cnt[h] += 1 + i * 0.5; });
      const fav = GESTURES.reduce((a, b) => (cnt[b] > cnt[a] ? b : a));
      g = GESTURES.find(x => BEATS[x] === fav);
    }
    this.plan = { round: m.round, at, g, skip };
  }
  update(m, who = 1) {
    if (m.phase === "clash") return this.cutUpdate(m, who);
    if (m.phase !== "beat") return;
    if (!this.plan || this.plan.round !== m.round) this.plan_(m);
    const p = this.plan;
    if (!p.skip && !p.done && m.t >= p.at) { p.done = true; m.pick(who, p.g); }
  }
  // 拼刀：輸入時間內一格一格按完五招（手慢的按得慢，偶爾來不及填滿）
  cutUpdate(m, who) {
    const c = m.clash; if (!c || c.stage !== "input" || m.t < m.C.clashIntro) return;
    if (!this.cutPlan || this.cutPlan.key !== m.round) {
      const L = this.L, r = this.rng, gap = { easy: 0.62, normal: 0.42, hard: 0.26 }[Object.keys(AI_LEVELS).find(k => AI_LEVELS[k] === L)] ?? 0.42;
      const times = []; let t = m.C.clashIntro + 0.15 + r() * 0.35;
      for (let i = 0; i < m.C.cuts; i++) { times.push(t); t += gap * (0.7 + r() * 0.6); }
      const n = r() < L.miss * 3 ? m.C.cuts - 1 : m.C.cuts;   // 手慢的偶爾少按一刀
      this.cutPlan = { key: m.round, times: times.slice(0, n), seq: times.map(() => GESTURES[Math.floor(r() * 3)]), i: 0 };
    }
    const p = this.cutPlan;
    while (p.i < p.times.length && m.t >= p.times[p.i]) { m.pick(who, p.seq[p.i]); p.i++; }
  }
  observe(res, player = 0) { if (res.picks[player]) this.hist.push(res.picks[player]); }
}
