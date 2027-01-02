// beat/remote.js — 節奏對決線上版的前端：連線（BeatSocket）＋對局鏡像（RemoteMatch）
//   RemoteMatch 跟 rules.js 的 Match 長得一樣（hp／streak／round／interval／phase／t／open／pick／update／drain），
//   main.js 不用管是單機還是線上。差別：
//     · 勝負、回合切換、藏招全由伺服器決定（resolve／round／over 事件從伺服器來）
//     · 拍點在前端自己數：t＝伺服器這個階段開始到「伺服器現在時間」的秒數（ping 校時），聲音才準、不受封包抖動影響
//     · 按下去畫面立刻亮（樂觀），同時送給伺服器；伺服器多收 0.14 秒，吸收網路延遲
import { BEAT, GESTURES, windowAt } from "./rules.js";
import { CONFIG } from "../config.js";

const store = {
  get: k => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 無痕模式 */ } },
};
const rel = p => new URL("./" + p, location.href).href;
export const isRoomCode = s => typeof s === "string" && new RegExp(`^[${CONFIG.net.codeAlphabet}]{${CONFIG.net.roomCodeLength}}$`).test(s);

export async function createBeatRoom() {
  const r = await fetch(rel(CONFIG.net.apiPath + "?game=beat"), { method: "POST" });
  if (r.status === 429) throw new Error("開房太頻繁了，休息幾分鐘再試");
  if (!r.ok) throw new Error(r.status === 503 ? "房間太多了，請稍後再試" : `建立房間失敗（${r.status}）`);
  const j = await r.json();
  if (!isRoomCode(j.room)) throw new Error("伺服器回傳的房號格式不對");
  return j.room;
}
export function beatInvite(room) { const u = new URL(location.href); u.search = ""; u.hash = ""; u.searchParams.set("mode", "online"); u.searchParams.set("room", room); return u.href; }

export class BeatSocket {
  constructor(room, { onLobby, onState, onStatus } = {}) {
    this.room = room; this.cb = { onLobby, onState, onStatus };
    this.token = store.get("fist.beat.token." + room);
    this.seat = -1; this.offset = 0; this.rtt = null; this.open = false; this.closed = false; this.fatal = false; this.retry = 0; this.lobby = null;
    const u = new URL(rel(CONFIG.net.wsPath + room)); u.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    this.url = u.href;
    this.connect();
  }
  status(s) { this.cb.onStatus?.(s); }
  connect() {
    this.status({ state: this.retry ? "reconnecting" : "connecting", retry: this.retry });
    let ws; try { ws = new WebSocket(this.url); } catch { this.status({ state: "error", msg: "無法建立連線" }); return; }
    this.ws = ws;
    ws.onopen = () => { this.open = true; this.retry = 0; this.raw({ t: "join", token: this.token, name: "" }); this.ping(); setTimeout(() => this.ping(), 250); setTimeout(() => this.ping(), 700); };
    ws.onmessage = m => { let msg; try { msg = JSON.parse(m.data); } catch { return; } this.onMsg(msg); };
    ws.onclose = ev => {
      this.open = false; clearInterval(this.pingTimer); this.pingTimer = null;
      if (this.closed || this.fatal) return;
      if (ev.code === 4000) { this.status({ state: "error", msg: "這個座位在別的分頁開啟了，這裡先斷線" }); return; }
      this.retry++;
      const wait = Math.min(4000, 500 * 2 ** (this.retry - 1));
      this.status({ state: "reconnecting", retry: this.retry, wait });
      this.rt = setTimeout(() => this.connect(), wait);
    };
  }
  raw(o) { if (this.open) try { this.ws.send(JSON.stringify(o)); } catch { /* 斷線中 */ } }
  ping() { if (!this.pingTimer) this.pingTimer = setInterval(() => this.ping(), 5000); this.raw({ t: "ping", c: Date.now() }); }
  serverNow() { return Date.now() + this.offset; }
  onMsg(m) {
    if (m.t === "welcome") {
      this.seat = m.seat; this.token = m.token; store.set("fist.beat.token." + this.room, m.token);
      if (this.rtt === null) this.offset = m.serverTime - Date.now();
      this.status({ state: "joined", seat: m.seat });
    } else if (m.t === "pong") {
      const now = Date.now(), rtt = now - m.c;
      if (this.rtt === null || rtt < this.rtt * 1.5) { this.offset = m.s - (m.c + rtt / 2); this.rtt = this.rtt === null ? rtt : Math.min(rtt, this.rtt * 0.7 + rtt * 0.3); }
      this.status({ state: "ping", rtt });
    } else if (m.t === "lobby") { this.lobby = m; this.cb.onLobby?.(m); }
    else if (m.t === "state") this.cb.onState?.(m);
    else if (m.t === "error") { if (m.code === "no_room" || m.code === "full") this.fatal = true; this.status({ state: "error", code: m.code, msg: m.msg }); }
  }
  pick(g) { this.raw({ t: "pick", g }); }
  ready(on) { this.raw({ t: "ready", on }); }
  rematch() { this.raw({ t: "rematch" }); }
  leave() { this.raw({ t: "leave" }); this.closed = true; setTimeout(() => this.close(), 60); }
  close() { this.closed = true; clearTimeout(this.rt); clearInterval(this.pingTimer); try { this.ws?.close(); } catch { /* 已關 */ } }
}

export class RemoteMatch {
  constructor(sock) {
    this.sock = sock; this.me = sock.seat;
    this.C = { ...BEAT };
    this.hp = [BEAT.hearts, BEAT.hearts]; this.streak = [0, 0];
    this.round = 1; this.interval = BEAT.startInterval;
    this.phase = "beat"; this.t = 0; this.lead = 1; this.anchor = null;
    this.picks = [null, null]; this.last = null; this.winner = null; this.events = []; this.beatsFired = 0;
    this.stats = { rounds: 0, wins: [0, 0], draws: 0, timeouts: [0, 0], breaks: [0, 0], best: [0, 0], fastest: this.interval };
    this.frozen = false;
    this.clashes = 0; this.clash = null;
  }
  get deadline() { return 2 * this.interval + this.C.grace; }
  get open() {
    if (this.phase === "clash") return !!this.clash && this.t >= this.C.clashIntro && this.t < this.C.clashIntro + this.C.cuts * this.C.cutTime + this.C.cutGrace;
    return this.phase === "beat" && this.lead <= 0 && this.t >= this.openAt && this.t < this.deadline;
  }
  get openAt() { return windowAt(this.interval, this.C); }
  get early() { return this.phase === "beat" && this.t < this.openAt; }

  // 伺服器的畫面：對齊階段起點（伺服器時間），之後 t 一律用「伺服器現在時間」推算
  apply(msg) {
    const v = msg.view;
    this.hp = v.hp; this.streak = v.streak; if (v.clashes !== undefined) this.clashes = v.clashes;
    const startAt = msg.serverTime - v.t * 1000;
    if (v.lead > 0) { this.lead = v.lead - (this.sock.serverNow() - msg.serverTime) / 1000; this.leadEnd = msg.serverTime + v.lead * 1000; }
    else if (this.lead > 0 && !this.leadEnd) this.lead = 0;
    const hasFlow = (msg.events ?? []).some(e => e.type !== "pick");
    if (!hasFlow && v.phase !== "over" && (v.round !== this.round || v.phase !== this.phase)) {
      // 重連／中途接上：直接跳到伺服器現在的回合，這回合已過的拍子不補
      this.round = v.round; this.interval = v.interval; this.phase = v.phase; this.picks = [v.myPick && this.me === 0 ? v.myPick : null, v.myPick && this.me === 1 ? v.myPick : null];
      this.anchor = startAt; this.t = (this.sock.serverNow() - startAt) / 1000;
      this.beatsFired = v.phase === "beat" ? Math.min(3, Math.floor(this.t / this.interval) + 1) : 3;
      this.clash = v.phase === "clash" && v.clash ? { cut: v.clash.cut, beats: Math.max(0, Math.min(this.C.cuts, Math.floor((this.t - this.C.clashIntro) / this.C.cutTime) + 1)), picks: [null, null], wins: v.clash.wins } : null;
      this.events.push({ type: "resync", phase: v.phase, round: v.round, interval: v.interval });
    } else if (v.round === this.round && v.phase === this.phase) this.anchor = startAt;
    for (const e of msg.events ?? []) this.onEvent(e, startAt, v);
  }
  onEvent(e, startAt, v) {
    if (e.type === "pick") {
      if (e.cut !== undefined) { if (this.clash && this.clash.picks[this.me] !== e.g) { this.clash.picks[this.me] = e.g; this.events.push({ type: "pick", who: this.me, g: e.g, cut: e.cut }); } return; }
      if (this.picks[this.me] !== e.g) { this.picks[this.me] = e.g; this.events.push({ type: "pick", who: this.me, g: e.g }); }
    } else if (e.type === "clash") {
      this.phase = "clash"; this.clashes = 0; this.beatsFired = 3;
      this.clash = { cut: 0, beats: 0, picks: [null, null], wins: [0, 0] };
      this.anchor = v.phase === "clash" ? startAt : this.sock.serverNow(); this.t = (this.sock.serverNow() - this.anchor) / 1000;
      this.events.push(e);
    } else if (e.type === "cut") {
      if (this.clash) { this.clash.cut = e.n + 1; this.clash.wins = e.wins; this.clash.picks = [null, null]; }
      this.events.push(e);
    } else if (e.type === "round") {
      this.round = e.round; this.interval = e.interval; this.phase = "beat"; this.beatsFired = 0; this.picks = [null, null];
      this.lead = 0; this.leadEnd = 0; this.anchor = v.phase === "beat" && v.round === e.round ? startAt : this.sock.serverNow();
      this.t = (this.sock.serverNow() - this.anchor) / 1000;
      if (!e.first) this.events.push(e);
      else this.events.push({ type: "start" });
    } else if (e.type === "resolve" && e.clash) {
      this.phase = "show"; this.last = e; this.hp = e.hp; this.clash = null;
      this.anchor = v.phase === "show" && v.round === e.round ? startAt : this.sock.serverNow(); this.t = 0;
      const S = this.stats; S.rounds++; if (e.win !== null) S.wins[e.win]++; else S.draws++;
      this.events.push(e);
    } else if (e.type === "resolve") {
      // 伺服器判定：這一刻之後還沒響的拍子不補（避免判定後才響「出！」）
      this.beatsFired = 3;
      this.phase = "show"; this.last = e; this.picks = e.picks; this.hp = e.hp;
      this.anchor = v.phase === "show" && v.round === e.round ? startAt : this.sock.serverNow();
      this.t = 0;
      const S = this.stats; S.rounds++;
      if (e.timeout[0]) S.timeouts[0]++;
      if (e.timeout[1]) S.timeouts[1]++;
      if (!e.result) { S.draws++; if (e.clashes !== undefined) this.clashes = e.clashes; } else { S.wins[e.win]++; S.best[e.win] = Math.max(S.best[e.win], e.streak); if (e.brk) S.breaks[e.win]++; }
      this.events.push(e);
    } else if (e.type === "over") {
      this.winner = e.winner; this.phase = "over";
      if (e.stats) this.stats = e.stats;
      this.events.push(e);
    }
  }
  pick(i, g) {
    if (i !== this.me || !this.open || !GESTURES.includes(g)) return false;
    this.sock.pick(g);
    if (this.phase === "clash") { if (this.clash.picks[i] !== g) { this.clash.picks[i] = g; this.events.push({ type: "pick", who: i, g, cut: this.clash.cut }); } return true; }
    if (this.picks[i] !== g) { this.picks[i] = g; this.events.push({ type: "pick", who: i, g }); }
    return true;
  }
  update(dt) {
    if (this.phase === "over" || this.frozen) return;
    if (this.lead > 0) { this.lead = this.leadEnd ? (this.leadEnd - this.sock.serverNow()) / 1000 : this.lead - dt; if (this.lead > 0) return; this.lead = 0; }
    this.t = this.anchor !== null ? (this.sock.serverNow() - this.anchor) / 1000 : this.t + dt;
    if (this.phase === "clash" && this.clash) {
      const c = this.clash, C = this.C;
      while (c.beats < C.cuts && this.t >= C.clashIntro + c.beats * C.cutTime) {
        if (this.t - (C.clashIntro + c.beats * C.cutTime) < 0.2) this.events.push({ type: "cutbeat", n: c.beats, cutTime: C.cutTime });
        c.beats++;
      }
    }
    if (this.phase === "beat") {
      while (this.beatsFired < 3 && this.t >= this.beatsFired * this.interval) {
        // 太晚才對到的拍（重連、切回分頁）就靜靜跳過，不要一口氣響三聲
        if (this.t - this.beatsFired * this.interval < 0.25) this.events.push({ type: "beat", n: this.beatsFired, interval: this.interval, round: this.round });
        this.beatsFired++;
      }
    }
  }
  drain() { const e = this.events; this.events = []; return e; }
}
