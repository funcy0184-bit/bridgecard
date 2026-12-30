// 梭了啦 P2「全桌都在看你笑話」：牌桌上的轉播畫面（字幕條、節目小卡、下注壓力氛圍）
//   · 只吃公開的牌桌資料（publicOf 會拿掉手牌、鎖的牌、讀心結果、能做的動作），只演、不改任何規則或籌碼
//   · 字幕條：放在最上面的標題列（跟原本的提示條同一區）；最多兩則、約 2 秒淡出；左邊留一個小小的「3/9」不讓墩數消失
//   · 節目小卡：放在牌桌中間和底部固定區之間的空位；一行一行出來、點一下就略過；空位不夠就只在標題列出一行（寧可少演，不縮牌桌）
//   · 絕對不蓋：手牌、按鈕、對手資訊、籌碼（底部固定區上面、對手那一格下面才放）
//   · 重新整理、斷線回來：不出聲重建（舊新聞不重播）；換一場（對局編號變了）就換一個導演
//   · 減少動態（系統設定或動畫效果關閉）：不位移、只淡入淡出
import type { LSView } from "../laststand/engine";
import { publicOf } from "../laststand/director/analyze";
import { PROGRAMS } from "../laststand/director/config";
import { Director, type Cast } from "../laststand/director/director";
import { buildReport, type Report } from "../laststand/director/report";
import { Stage, type Showing } from "../laststand/director/scheduler";
import type { Cue } from "../laststand/director/types";
import * as fx from "./fx";

export interface MediaDeps {
  gid(): string | null;           // 這一場的對局編號（同一場雙方一樣）
  cast(): Cast;                   // 雙方暱稱、賭上之物、豪言（照座位）
  reduced(): boolean;             // 減少動態
}
let M: MediaDeps | null = null;
let director: Director | null = null;
let stage = new Stage();
let gid: string | null = null;
let lastHist = 0, lastTrick = 0;
let timer = 0, holdUntil = 0;
let cardShown: string | null = null, cardStart = 0;
let lastView: LSView | null = null;
const $ = (id: string) => document.getElementById(id)!;
const now = () => performance.now();
const CH_LABEL: Record<string, string> = { chat: "聊天室", anchor: "主播", notice: "公告" };
const PROGRAM_LABEL = Object.fromEntries(PROGRAMS.map(p => [p.id, p.label]));

// 驗收用：最近演過什麼（不含任何隱藏資訊；都是畫面上本來就會出現的字）
const played: { id: string; channel: string; title?: string; text: string; at: number; mode: string; pr: number }[] = [];
Object.assign(globalThis, { __hbCast: () => ({ gid, played: played.slice(), press: $("lstable").dataset.press ?? "1", pending: stage.pending }) });

export function mediaInit(deps: MediaDeps) {
  M = deps;
  $("lsCast").addEventListener("click", () => { stage.skipCard(now()); tick(); });
  fx.onSettings(() => { if (fx.settings.cast === "off") clearScreen(); });
  // 底部固定區（輪到你時會多出按鈕）、賭盤（翻牌結果）、紀錄展開：空位變了就重新量；放不下就改成標題列一行
  const reflow = () => { if (cardShown || $("lsTicker").classList.contains("on")) tick(); };
  window.addEventListener("resize", reflow);
  if (typeof ResizeObserver !== "undefined") { const ro = new ResizeObserver(reflow); for (const id of ["lsDock", "lsPot", "lsLog", "lsOpp", "lsDir"]) ro.observe($(id)); }
}

export function mediaReset() {
  director = null; gid = null; lastHist = 0; lastTrick = 0; holdUntil = 0; lastView = null;
  stage = new Stage();
  clearScreen();
  $("lstable").dataset.press = "1";
}

// 原本的提示條（規則提醒、錯誤）出現時：這段時間字幕條讓位
export function mediaHold(ms: number) {
  holdUntil = Math.max(holdUntil, now() + ms);
  stage.block(holdUntil);
  $("lsTicker").classList.add("hush");
  schedule(ms + 20);
}

// 新的牌桌畫面進來；resync＝斷線回來、整份重送（不補播之前的事）
export function mediaView(view: LSView, resync = false) {
  if (!M) return;
  const g = M.gid();
  if (!g) return;
  const pub = publicOf(view);
  lastView = view;
  const restarted = g === gid && (view.history.length < lastHist || view.trick < lastTrick);
  let silent = resync;
  if (g !== gid || restarted || !director) {
    // 新的一場：剛開打（什麼都還沒發生）才演開場的契約公證；中途接上就不出聲
    mediaReset();
    gid = g;
    director = new Director(g, M.cast());
    silent = resync || view.history.length > 0 || view.steps.length > 0 || view.trick > 1 || !!view.result;
  } else director.cast = M.cast();
  lastHist = view.history.length; lastTrick = view.trick;
  $("lstable").dataset.calm = M.reduced() ? "1" : "0";
  const { cues, analysis } = director.update(pub, silent);
  const p = analysis.pressure;
  $("lstable").dataset.press = String(view.result ? 1 : p.level);
  $("lstable").dataset.stage = p.stage;
  if (silent || fx.settings.cast === "off") return;
  const keep = fx.settings.cast === "lite" ? cues.filter(c => c.priority >= 60) : cues;
  if (keep.length) stage.push(keep, now());
  tick();                      // 牌桌剛重畫：沒有新演出也重新量一次小卡的位置
}

// 賽後戰報：照規則打完（九墩或有人歸零）才有；認輸、斷線逾時沒有完整戰報
export function mediaReport(footer?: string): Report | null {
  if (!M || !lastView?.result || !gid) return null;
  return buildReport(publicOf(lastView), M.cast(), gid, { footer });
}

// ---------------- 畫面 ----------------
function schedule(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(tick, Math.max(16, ms));
}

function tick() {
  // 牌桌還沒顯示（剛開打、畫面還在切換）：先等一下再上，不然量不到空位
  if ($("lstable").hidden || !$("lsDock").getBoundingClientRect().height) { if (stage.pending) schedule(120); return; }
  const t = now();
  if (t >= holdUntil) $("lsTicker").classList.remove("hush");
  const v = stage.step(t);
  const compact = !!v.card && !placeCard(v.card);
  paintTicker(v.ticker, compact ? v.card : null, t);
  paintCard(compact ? null : v.card, t);
  // 下一次：有東西要收、要開始、或小卡要出下一行
  let next = v.wake === null ? Infinity : v.wake - t;
  if (v.card) { const n = nextLineAt(v.card) - t; if (n > 0) next = Math.min(next, n); }
  if (Number.isFinite(next)) schedule(next);
}

// 字幕條：最多兩則；新的那則要兩行的話，舊的先收（不讓字被切一半）
function paintTicker(items: Showing[], cardInTicker: Showing | null, t: number) {
  const box = $("lsTicker");
  const want: { key: string; tag: string; text: string; who?: string; press: number }[] = [];
  if (cardInTicker) {
    const c = cardInTicker.cue, i = shownLines(cardInTicker, t) - 1, l = linesOf(cardInTicker)[Math.max(0, i)];
    want.push({ key: `${c.id}#${i}`, tag: PROGRAM_LABEL[c.program ?? ""] ?? "節目", text: l.text, who: l.who, press: c.level });
    log(c, "ticker-card", t);
  } else {
    for (const s of items) {
      const c = s.cue;
      want.push({ key: c.id, tag: CH_LABEL[c.channel] ?? "", text: c.lines.map(l => (l.who ? `${l.who}：` : "") + l.text).join(" "), press: c.level });
      log(c, "ticker", t);
    }
  }
  const keys = new Set(want.map(w => w.key));
  // 要收的那則：先脫離排版（停在原位淡出），不會把新的那則擠出框外
  for (const el of Array.from(box.children) as HTMLElement[]) {
    if (!keys.has(el.dataset.k!) && !el.classList.contains("out")) { el.style.top = `${el.offsetTop}px`; el.classList.add("out"); window.setTimeout(() => el.remove(), 380); }
  }
  for (const w of want) {
    if (box.querySelector(`[data-k="${CSS.escape(w.key)}"]:not(.out)`)) continue;
    const el = document.createElement("p");
    el.dataset.k = w.key;
    el.className = "tk" + (w.press >= 3 ? " hot" : "");
    const tag = document.createElement("i");
    tag.textContent = w.who ?? w.tag;
    const tx = document.createElement("span");
    tx.textContent = w.text;
    el.append(tag, tx);
    box.appendChild(el);
  }
  // 放不下（用實際高度算；置中排版超出上面時 scrollHeight 量不到）：最舊的直接收掉，不切半句
  const live = () => (Array.from(box.children) as HTMLElement[]).filter(e => !e.classList.contains("out"));
  const used = () => live().reduce((s, e) => s + e.offsetHeight, 0) + Math.max(0, live().length - 1);
  while (live().length > 1 && used() > box.clientHeight) live()[0].remove();
  box.classList.toggle("on", live().length > 0);
  box.style.setProperty("--tk-left", `${Math.ceil($("lsBadge").getBoundingClientRect().width) + 6}px`);
  $("lsBar").classList.toggle("airing", live().length > 0);
}

// 小卡一行一行出來：照小卡的時間平均分（至少 0.5 秒、最多 1.1 秒一行），最後一行停久一點
//   太長、一句單獨都放不下的（賭上之物、賽前豪言是玩家自己打的字）：切成幾段字幕依序播，每段都放得下
type Line = Cue["lines"][number];
//   切過的小卡另外記：要播的每一段、每段多久、從什麼時候開始算（中途重切時，從正在播的那段接著算）
const split = new WeakMap<Showing, { lines: Line[]; step: number; base: number }>();
const linesOf = (s: Showing) => split.get(s)?.lines ?? s.cue.lines;
const lineStep = (s: Showing) => split.get(s)?.step ?? Math.max(500, Math.min(1100, (s.until - s.start - 900) / Math.max(1, s.cue.lines.length - 1)));
const baseOf = (s: Showing) => split.get(s)?.base ?? s.start;
const shownLines = (s: Showing, t: number) => Math.min(linesOf(s).length, 1 + Math.floor((t - baseOf(s)) / lineStep(s)));
const nextLineAt = (s: Showing) => (shownLines(s, now()) >= linesOf(s).length ? Infinity : baseOf(s) + shownLines(s, now()) * lineStep(s));
const SEG_STEP = 1100, SEG_LAST = 1600;

function lineEl(l: Line) {
  const li = document.createElement("li");
  if (l.who) { const w = document.createElement("i"); w.textContent = l.who; li.appendChild(w); }
  const tx = document.createElement("span");
  tx.textContent = l.text;
  li.appendChild(tx);
  return li;
}
// 量：這一句單獨擺進小卡放不放得下（小卡已經放好位置、清空）
function fitsAlone(list: HTMLElement, l: Line) {
  list.replaceChildren(lineEl(l));
  return list.scrollHeight <= list.clientHeight + 1;
}
// 把放不下的一句切成幾段：每段盡量長、優先切在標點後面（或『「（ 前面），不切在字中間；說話的人只標在第一段
const BREAK_AFTER = "，。：、；！？」』）…", BREAK_BEFORE = "『「（";
function segments(list: HTMLElement, l: Line): Line[] | null {
  const out: Line[] = [];
  let rest = Array.from(l.text);
  while (rest.length) {
    const who = out.length ? undefined : l.who;
    if (fitsAlone(list, { who, text: rest.join("") })) { out.push({ who, text: rest.join("") }); break; }
    let lo = 0, hi = rest.length;                    // 找放得下的最長開頭
    while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (fitsAlone(list, { who, text: rest.slice(0, m).join("") })) lo = m; else hi = m - 1; }
    if (lo === 0 || out.length >= 8) return null;     // 連一個字都放不下、或切太碎：照原本的放
    let cut = lo;
    for (let j = lo; j >= Math.ceil(lo * 0.5); j--) {
      if (BREAK_AFTER.includes(rest[j - 1]) || (j < rest.length && BREAK_BEFORE.includes(rest[j]))) { cut = j; break; }
    }
    out.push({ who, text: rest.slice(0, cut).join("") });
    rest = rest.slice(cut);
  }
  return out;
}
function splitLongLines(s: Showing) {
  const list = $("lsCastLines");
  const lines: Line[] = [];
  let changed = false;
  for (const l of s.cue.lines) {
    const seg = fitsAlone(list, l) ? null : segments(list, l);
    if (seg && seg.length > 1) { lines.push(...seg); changed = true; } else lines.push(l);
  }
  list.replaceChildren();
  if (!changed) return;
  split.set(s, { lines, step: SEG_STEP, base: s.start });
  stage.extendCard(s.start + (lines.length - 1) * SEG_STEP + SEG_LAST);
}
// 播到一半空位變小了（輪到你、按鈕多出來）：正在播的那一句放不下，就把它當場再切，從第一段接著播
function resplitCurrent(s: Showing, list: HTMLElement, t: number) {
  const lines = linesOf(s), i = Number(list.dataset.n ?? 0) - 1;
  if (i < 0 || i >= lines.length) return;
  const seg = segments(list, lines[i]);
  list.replaceChildren(lineEl(lines[i]));
  if (!seg || seg.length < 2) return;
  const next = [...lines.slice(0, i), ...seg, ...lines.slice(i + 1)];
  split.set(s, { lines: next, step: SEG_STEP, base: t - i * SEG_STEP });
  list.replaceChildren(lineEl(next[i]));
  list.dataset.n = String(i + 1);
  stage.extendCard(t + (next.length - 1 - i) * SEG_STEP + SEG_LAST);
}

// 小卡的位置：對手那一格、方向、賭盤、紀錄的下面，到底部固定區的上面；放不下回傳 false
function zone() {
  const dock = $("lsDock").getBoundingClientRect();
  const top = Math.max(...["lsOpp", "lsDir", "lsPot", "lsLog"].map(id => $(id).getBoundingClientRect().bottom)) + 6;
  return { top, bottom: dock.top - 2 };
}
function placeCard(s?: Showing): boolean {
  const el = $("lsCast"), z = zone();
  const h = z.bottom - z.top;
  if (h < 64) return false;
  el.style.top = `${Math.round(z.top)}px`;
  el.style.maxHeight = `${Math.round(Math.min(h, 220))}px`;
  void s;
  return true;
}

function paintCard(s: Showing | null, t: number) {
  const el = $("lsCast");
  if (!s) {
    if (cardShown && !el.classList.contains("out")) { el.classList.add("out"); window.setTimeout(() => { if (!cardShown) el.hidden = true; }, 380); }
    cardShown = null;
    return;
  }
  const c = s.cue;
  if (cardShown !== c.id) {
    cardShown = c.id; cardStart = s.start;
    el.hidden = false;
    el.classList.remove("out");
    el.dataset.program = c.program ?? "";
    el.classList.toggle("mid", c.id === "4:intermission");
    const label = PROGRAM_LABEL[c.program ?? ""] ?? "節目";
    $("lsCastProg").textContent = c.title?.includes(label) ? "LIVE" : label;     // 標題已經有節目名就不重複
    $("lsCastTitle").textContent = c.title ?? "";
    splitLongLines(s);                         // 先量：一句單獨都放不下的切成幾段（會清空小卡）
    $("lsCastLines").dataset.n = "0";
    el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    log(c, "card", t);
  }
  void cardStart;
  const list = $("lsCastLines");
  const lines = linesOf(s), n = shownLines(s, t);
  // 記住已經出到第幾句（舊的收掉之後不會再補回來，不會重複出現）
  for (let i = Number(list.dataset.n ?? 0); i < n; i++) list.appendChild(lineEl(lines[i]));
  list.dataset.n = String(Math.max(n, Number(list.dataset.n ?? 0)));
  // 空間不夠就讓舊的對白往上收掉（不縮字、不切半行）
  while (list.children.length > 1 && list.scrollHeight > list.clientHeight + 1) list.firstElementChild!.remove();
  // 只剩正在播的這一句還是放不下（空位中途變小）：把它再切成放得下的幾段
  if (list.children.length === 1 && list.scrollHeight > list.clientHeight + 1) resplitCurrent(s, list, t);
}

function clearScreen() {
  clearTimeout(timer);
  $("lsTicker").replaceChildren();
  $("lsTicker").classList.remove("on", "hush");
  $("lsBar").classList.remove("airing");
  const el = $("lsCast");
  el.hidden = true; el.classList.remove("out");
  $("lsCastLines").replaceChildren();
  cardShown = null;
  stage.clear();
}

function log(c: Cue, mode: string, t: number) {
  if (played.some(p => p.id === c.id)) return;
  played.push({ id: c.id, channel: c.channel, title: c.title, text: c.lines.map(l => (l.who ? `${l.who}：` : "") + l.text).join("／"), at: Math.round(t), mode, pr: c.priority });
  if (played.length > 80) played.shift();
}
