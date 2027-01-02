// beat/netgame.js — 節奏對決「線上版」的伺服器端對局（GameRoom 在 game=beat 的房間裡跑這個）
//   · 跟單機同一份 rules.js 的 Match；伺服器是唯一的時鐘，勝負全在這裡算
//   · 藏招：你這回合按了什麼只送給你自己（pick 事件 private＝座位、view.myPick），對手要等判定（resolve）才一起公佈
//   · 延遲寬容：畫面上第三拍後 0.10 秒就關，伺服器多收 NET_GRACE 秒內抵達的按鍵（手機網路來回延遲）
//   · 拍點（beat 事件）不廣播：前端用伺服器時間自己數拍，聲音才不會被網路抖動打亂
import { Match, BEAT, GESTURES } from "./rules.js";

export const NET_GRACE = 0.14;
export const NET_LEAD = 1.2;          // 開打前的「準備」

export class BeatNetGame {
  constructor() {
    this.m = new Match({ grace: BEAT.grace + NET_GRACE, cutGrace: BEAT.cutGrace + NET_GRACE, openSlack: NET_GRACE });   // 判定區間前後都多收一點（網路時間差）
    this.lead = NET_LEAD;
    this.over = false; this.winner = null;
  }
  get roundOpen() { return this.lead <= 0 && this.m.open; }
  pick(seat, g) {
    if (this.lead > 0 || !GESTURES.includes(g)) return [];
    this.m.pick(seat, g);
    return this.drain();
  }
  step(dt) {
    if (this.over) return [];
    if (this.lead > 0) {
      this.lead -= dt;
      if (this.lead > 0) return [];
      dt = -this.lead; this.lead = 0;
      this.m.events.push({ type: "round", round: 1, interval: this.m.interval, first: true });
    }
    this.m.update(dt);
    return this.drain();
  }
  drain() {
    const out = [];
    for (const e of this.m.drain()) {
      if (e.type === "beat" || e.type === "cutbeat") continue;   // 拍點前端自己數
      if (e.type === "pick") { out.push({ ...e, private: e.who }); continue; }
      if (e.type === "over") { this.over = true; this.winner = e.winner; }
      out.push(e);
    }
    return out;
  }
  // 斷線／離開判勝：直接結束
  forceOver(winner) {
    if (this.over) return [];
    this.over = true; this.winner = winner; this.m.phase = "over"; this.m.winner = winner;
    return [{ type: "over", winner, stats: this.m.stats, forced: true }];
  }
  viewFor(seat) {
    const m = this.m;
    return {
      game: "beat", lead: Math.max(0, this.lead), phase: this.over ? "over" : m.phase, t: m.t, round: m.round, interval: m.interval,
      hp: [...m.hp], streak: [...m.streak], myPick: seat === 0 || seat === 1 ? m.picks[seat] : null,
      show: m.phase === "show" ? m.showFor : 0, winner: this.winner, clashes: m.clashes,
      clash: m.clash ? { stage: m.clash.stage, cut: m.clash.cut, wins: [...m.clash.wins], goAt: m.clash.goAt, mySeq: seat === 0 || seat === 1 ? [...m.clash.seq[seat]] : [] } : null,
    };
  }
}
