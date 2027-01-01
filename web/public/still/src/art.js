// 全部用 SVG 畫。左上方一盞燈：亮面在左，影子往右下
import { PARTS, ORDER } from "./data.js";
const C = { skin: "#f8e8cb", dark: "#e0c193", hair: "#2f2a3a", coat: "#e4a13c", coat2: "#b87420", ink: "#22202b", cream: "#fff3dc", red: "#d8432f", red2: "#a52c22" };
const el = (d, f, x = "") => `<path d="${d}" fill="${f}" ${x}/>`, ln = (d, c, w, x = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`, ci = (x, y, r, f, q = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${q}/>`;
const esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
export const strokes = (mark, color, w = 5) => mark.map(l => l.length === 1 ? ci(...l[0], w / 2, color) : ln("M" + l.map(p => p.map(v => v.toFixed(1)).join(" ")).join("L"), color, w)).join("");
export const markSvg = (mark, color = "currentColor") => `<svg viewBox="-6 -6 112 112" aria-hidden="true">${strokes(mark, color)}</svg>`;

// 你選的那段記憶、那個習慣，各有自己的樣子
const PHOTO = [el("M24 38Q20 28 27 27L25 17Q28 16 30 26Q33 16 36 17L33 27Q41 29 37 38Z", "#ffe39a"), `<rect x="17" y="18" width="26" height="17" rx="3" fill="#e4a13c"/><path d="M20 21H26V27H20ZM29 21H40V27H29Z" fill="#dff1f5"/>` + ci(23, 36, 3, "#111") + ci(37, 36, 3, "#111"), el("M15 22H45Q43 39 30 39Q17 39 15 22Z", "#4f9f62") + el("M18 22H42Q40 35 30 35Q20 35 18 22Z", "#e8604a") + ci(26, 27, 1.2, C.ink) + ci(33, 29, 1.2, C.ink), el("M12 32Q30 26 48 32V42H12Z", "#5d8fb5") + el("M22 34Q20 24 26 23L27 18L31 21Q35 23 32 26L36 34Z", "#f6dfc4")];
const HABIT = [ci(30, 28, 15, "#d9b26a") + ci(30, 28, 10, "#b98d42") + ci(26, 24, 4, "#f4dca4") + el("M26 42H34V54H26Z", "#8d6a34"), el("M12 10H44L50 16V52H12Z", "#fff3dc") + ln("M31 31A4 4 0 1 1 30 27A9 9 0 1 1 21 34A14 14 0 1 1 42 38", "#3f6fa3", 2.6), null, el("M8 30Q8 14 30 14Q52 14 52 30Q52 48 30 48Q8 48 8 30Z", "#eef4f4") + el("M16 30Q16 21 30 21Q44 21 44 30Q44 40 30 40Q16 40 16 30Z", "#c5d6d8") + ci(45, 14, 5, "#dff1f5") + ci(52, 22, 3, "#dff1f5")];

// ---- 九樣東西，畫在 60×60 的格子裡。v＝null 是原本的，0／1 是換上的 ----
const PAW = [[C.skin, C.dark], ["#e4dcf2", "#b3a5d0"], ["#a9bfc8", "#6d8792"]], EYE = [C.ink, "#2f7fc4", "#d9682b"];
const ICON = {
  hand: v => { const [a, b] = PAW[v === null ? 0 : v + 1]; return ci(33, 33, 20, b) + ci(31, 31, 19, a) + ci(11, 30, 8, b) + ci(11, 29, 7, a) + (v === 1 ? ln("M16 42Q31 52 47 40", b, 3) + ci(31, 28, 4, b) : ci(31, 34, 7, b, 'opacity=".55"') + [20, 31, 42].map((x, i) => ci(x, i === 1 ? 19 : 23, 3.2, b, 'opacity=".55"')).join("")); },
  eyes: v => { const c = EYE[v === null ? 0 : v + 1]; return [17, 43].map(x => ci(x, 31, 11, c) + ci(x - 3.6, 27, 3.6, "#fff")).join(""); },
  voice: v => { const [a, b] = [["#fff3dc", C.red], ["#c9d3d6", "#54646b"], ["#d9b8d4", "#7a4a73"]][v === null ? 0 : v + 1]; return v === 0 ? `<rect x="20" y="8" width="20" height="30" rx="10" fill="${a}"/>` + ln("M22 18H38M22 25H38", "#7d8d93", 2) + ln("M13 28Q13 45 30 45Q47 45 47 28M30 45V54", b, 3) : el("M12 12H48Q54 12 54 18V38Q54 44 48 44H28L16 54V44H12Q6 44 6 38V18Q6 12 12 12Z", a) + ln(v ? "M16 30Q20 22 25 28T34 28T43 27" : "M19 24Q30 38 41 24", b, 4); },
  heart: v => { const h = "M30 52C8 36 8 14 20 13Q28 13 30 21Q32 13 40 13C52 14 52 36 30 52Z"; return v === null ? el(h, C.red) + el("M30 52C46 40 51 20 40 13C52 14 52 36 30 52Z", C.red2) + ln("M34 20L29 28L35 33L30 41", C.cream, 2) : v ? `<rect x="14" y="14" width="32" height="36" rx="6" fill="#4f9aa8"/><rect x="24" y="8" width="12" height="7" rx="2" fill="#2f6e7a"/>` + ln("M19 33H25L28 25L33 40L36 33H41", "#eafcff", 2.6) : el(h, "#f08b3a") + ln("M18 28H42M20 34H40", "#fff3dc", 3); },
  name: (v, t = "") => { const [a, b] = [["#fffaf0", C.ink], ["#cfe6d3", "#1f5a45"], ["#c9dcef", "#22456e"]][v === null ? 0 : v + 1]; return `<rect x="4" y="18" width="52" height="28" rx="4" fill="${a}"/>` + ci(30, 22.5, 1.8, b) + (t ? `<text x="30" y="39" text-anchor="middle" font-size="${Math.min(14, 48 / [...t].length)}" fill="${b}">${esc(t)}</text>` : ln("M14 33H46", b, 3)); },
  memory: (v, t) => { const [a, b] = [["#fff3dc", "#e3c48f"], ["#dfe8ee", "#a9bcc9"], ["#8fbfe6", "#5c8fbd"]][v === null ? 0 : v + 1]; return `<g transform="rotate(-6 30 30)"><rect x="8" y="8" width="44" height="46" rx="2" fill="${a}"/><rect x="12" y="12" width="36" height="30" fill="${v === null ? "#3b4a63" : b}"/>${v === null ? PHOTO[t || 0] : v ? el("M18 38V30H42V38Z", "#e9f5ff") + ln("M24 30V24M30 30V22M36 30V24", "#ffe39a", 2.4) : ci(38, 20, 4, "#fff")}</g>`; },
  fear: v => v === null ? el("M30 8Q51 8 51 30V50Q46 56 41 50Q35 56 30 50Q25 56 19 50Q14 56 9 50V30Q9 8 30 8Z", "#2b2840") + ci(22, 28, 4, "#ffe39a") + ci(38, 28, 4, "#ffe39a") + ln("M26 38Q30 35 34 38", "#ffe39a", 2.4) : v ? el("M14 36Q14 20 30 20Q32 12 39 13Q46 14 45 22L50 24L44 26Q42 42 28 42Q20 42 8 46Z", "#7d8ba0") + el("M20 30Q30 24 34 32Q28 40 16 38Z", "#56637a") + ci(40, 19, 1.8, C.ink) + ln("M27 42V50M32 41V50", "#d9772b", 2) : `<circle cx="30" cy="30" r="19" fill="none" stroke="#fff3dc" stroke-width="2" stroke-dasharray="4 6"/>`,
  habit: (v, t) => v === null ? HABIT[t || 0] ?? el("M26 6H34L32 34H28Z", "#fff3dc") + ln("M29 8L32 14M28 20L32 26", C.red, 3) + el("M16 26H44L40 54H20Z", "#7fb7a4") + el("M34 26H44L40 54H32Z", "#569482") : v ? el("M18 10H42Q46 10 46 14V38Q46 42 42 42H18Q14 42 14 38V14Q14 10 18 10Z", "#d9b26a") + el("M19 15H41V37H19Z", "#dff1f5") + ln("M24 32L36 19", "#fff", 3) + ln("M30 42V54", "#a07c3b", 5) : ci(30, 33, 19, "#4f7fae") + ci(30, 33, 14.5, "#fffaf0") + ln("M30 33V24M30 33V41", C.ink, 2.6) + ci(17, 14, 6, "#38608a") + ci(43, 14, 6, "#38608a"),
  love: v => { const [a, b] = [[C.red, C.red2], ["#9aa7a3", "#6f7e7a"], ["#f39ab0", "#cf6784"]][v === null ? 0 : v + 1]; return el("M8 20Q30 34 52 20L54 30Q30 46 6 30Z", a) + el("M34 34L44 32L48 56L36 56Z", b) + (v === null ? ln("M15 25L17 34M25 29L25 38M35 29L36 38M45 25L44 33", C.cream, 1.8, 'stroke-dasharray="2 3"') : v ? [16, 26, 36, 46].map((x, i) => ci(x, 30 + (i % 3 ? 3 : 0), 2, "#fff")).join("") : ""); },
};
export const icon = (id, v = null, t) => `<svg viewBox="0 0 60 60" aria-hidden="true">${ICON[id](v, t)}</svg>`;
const put = (id, v, x, y, k, t, more = "") => `<g transform="translate(${x} ${y}) scale(${k})" ${more}>${ICON[id](v, t)}</g>`;

// ---- 你。look[part]＝null 原本的／0、1 換上的；(0,0) 是兩腳中間 ----
function you(look, name, s, more = "") { // 布偶小熊：大圓頭、短手短腳、豆豆眼
  const v = look, [paw, paw2] = PAW[v.hand === null ? 0 : v.hand + 1], beat = v.heart === null ? "odd" : v.heart ? "tick" : "slow", scarf = v.love === null ? [C.red, C.red2] : [["#9aa7a3", "#6f7e7a"], ["#f39ab0", "#cf6784"]][v.love], eye = EYE[v.eyes === null ? 0 : v.eyes + 1];
  return `<g ${more}><ellipse cx="10" cy="1" rx="70" ry="10" fill="#000" opacity=".26"/>
  ${ln("M-20-44V-14", C.skin, 27)}${ln("M20-44V-14", C.dark, 27)}<ellipse cx="-22" cy="-8" rx="20" ry="11" fill="${C.skin}"/><ellipse cx="22" cy="-8" rx="20" ry="11" fill="${C.dark}"/>
  ${ln("M38-122Q62-108 60-86", C.coat2, 25)}${ci(61, -78, 13, C.dark)}${put("habit", v.habit, 44, -82, .6, s?.habit)}
  ${el("M-36-140Q-56-88-52-42Q0-24 52-42Q56-88 36-140Q0-152-36-140Z", C.coat2)}${el("M-36-140Q-56-88-52-42Q-8-27 38-37Q44-90 26-143Q-4-150-36-140Z", C.coat)}
  ${ci(-20, -98, 18, "#2b2430")}<g class="beat ${beat}">${put("heart", v.heart, -35, -114, .5)}</g>${put("name", v.name, 4, -100, .62, name)}
  ${ln("M-38-122Q-64-108-62-88", C.coat, 25)}${ci(-61, -77, 14.5, paw2)}${ci(-62.5, -78.5, 13.5, paw)}${v.hand === 1 ? ln("M-74-86Q-62-92-51-86", paw2, 3) : ""}
  ${ci(-45, -243, 19, C.skin)}${ci(-45, -243, 10, "#eeb08e")}${ci(45, -243, 19, C.dark)}${ci(45, -243, 10, "#d8926f")}
  <ellipse cx="0" cy="-196" rx="66" ry="56" fill="${C.dark}"/><ellipse cx="-4" cy="-198" rx="62" ry="54" fill="${C.skin}"/>
  <ellipse cx="0" cy="-177" rx="21" ry="15" fill="#fffaf0"/><ellipse cx="0" cy="-185" rx="6.5" ry="4.6" fill="${C.ink}"/>
  <g class="blink">${[-27, 27].map(x => ci(x, -194, 7, eye) + ci(x - 2.4, -196.6, 2.4, "#fff")).join("")}</g>${ci(-42, -178, 8, "#f0936f", 'opacity=".5"')}${ci(41, -178, 8, "#e07f5c", 'opacity=".5"')}
  ${v.voice === null ? ln("M-8-175Q0-167 8-175", C.ink, 2.8) : v.voice ? ln("M-9-172Q-5-177 0-172T9-172", "#7a4a73", 3) : ln("M-6-172H6", C.ink, 3)}
  ${el("M-34-150Q0-134 34-150L38-134Q0-114-38-134Z", scarf[0])}${el("M10-130L26-134L31-92L13-90Z", scarf[1])}${v.love === null ? ln("M-25-142L-23-130M-9-138L-8-125M9-138L9-125M24-142L24-131", C.cream, 1.8, 'stroke-dasharray="2 3"') : v.love ? [-22, -7, 9, 24].map(x => ci(x, -132 + Math.abs(x) / -6, 2.4, "#fff")).join("") : ""}${v.voice === 0 ? put("voice", 0, -34, -158, .5) : ""}
  ${put("memory", v.memory, -4, -286, .66, s?.memory)}</g>`;
}
export const lookOf = s => Object.fromEntries(ORDER.map(id => [id, s.done.find(d => d.part === id)?.sub ?? null]));
const OLD = Object.fromEntries(ORDER.map(id => [id, null]));
function cheng(more = "", open) { // 阿澄：穿橘色雨衣的小貓，帽子戴著
  const f = "#fff3dc", o = "#f07f4f", o2 = "#c95c33";
  return `<g ${more}><ellipse cx="10" cy="1" rx="60" ry="9" fill="#000" opacity=".25"/>${ln("M-17-36V-12", "#ffd06b", 24)}${ln("M17-36V-12", "#dba53f", 24)}<ellipse cx="-19" cy="-8" rx="18" ry="10" fill="#ffd06b"/><ellipse cx="19" cy="-8" rx="18" ry="10" fill="#dba53f"/>
  ${el("M-30-122Q-52-76-50-36Q0-20 50-36Q52-76 30-122Q0-132-30-122Z", o2)}${el("M-30-122Q-52-76-50-36Q-8-23 36-32Q42-80 20-125Q-4-130-30-122Z", o)}${[-88, -66, -46].map(y => ci(-2, y, 3.4, f)).join("")}${ln("M-32-106Q-56-94-54-76", o, 22)}${ci(-54, -68, 12, f)}
  ${el("M-50-184L-46-232Q-26-228-12-210Z", o)}${el("M50-184L46-232Q26-228 12-210Z", o2)}<ellipse cx="0" cy="-168" rx="59" ry="51" fill="${o2}"/><ellipse cx="-3" cy="-170" rx="56" ry="49" fill="${o}"/><ellipse cx="-2" cy="-162" rx="46" ry="38" fill="#e7d3b0"/><ellipse cx="-4" cy="-163" rx="44" ry="37" fill="${f}"/>
  ${el("M-14-199Q-10-184-4-199ZM-2-200Q3-184 8-199Z", "#e8a765")}${[-23, 17].map(x => ci(x, -164, 6, C.ink) + ci(x - 2, -166.4, 2, "#fff")).join("")}${el("M-7-156H1L-3-151Z", "#e07a62")}${ci(-35, -150, 6.5, "#f0936f", 'opacity=".5"')}${ci(28, -150, 6.5, "#f0936f", 'opacity=".5"')}${open ? el("M-9-148Q-3-151 3-148Q1-138-3-138Q-7-138-9-148Z", "#a5443a") : ln("M-10-148Q-6-143-3-148Q0-143 4-148", C.ink, 2.4)}</g>`;
}

// ---- 場景 480×480 ----
const wrap = (body, label) => `<svg viewBox="0 0 480 480" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}">${body}</svg>`;
const floor = `<path d="M-300 392H780V700H-300Z" fill="var(--floor)"/><path d="M-300 392H780V400H-300Z" fill="var(--edge)"/>`;
const shadow = (v, x) => v === 0 ? "" : v === 1 ? `<g transform="translate(${x} 60) scale(3)" opacity=".34">${el("M14 36Q14 20 30 20Q32 12 39 13Q46 14 45 22L50 24L44 26Q42 42 28 42Q20 42 8 46Z", "#0b1216")}</g>` : `<g class="loom" opacity=".3"><path transform="translate(${x - 82} 20) scale(5.4 6.4)" d="M30 8Q51 8 51 30V50Q46 56 41 50Q35 56 30 50Q25 56 19 50Q14 56 9 50V30Q9 8 30 8Z" fill="#0b1216"/></g>`;
// 修理鋪：左邊坐著你，右邊是一格一格的架子
export function shop(s, { cover = false } = {}) {
  const look = lookOf(s), own = id => id === "name" ? s.name : s[id], nook = i => [262 + i % 3 * 60, 92 + (i / 3 | 0) * 70], name = s.done.find(d => d.part === "name");
  return wrap(`<rect x="-300" y="-300" width="1080" height="1000" fill="var(--wall)"/>${floor}${shadow(look.fear, 78)}
  <path d="M148-300V44" stroke="#14191d" stroke-width="3"/><path class="cone" d="M118 62L-4 400H300L178 62Z" fill="var(--light)" opacity=".2"/><path d="M104 66Q112 34 148 34Q184 34 192 66Z" fill="var(--lamp)"/><path d="M150 34Q184 34 192 66H168Q168 44 150 34Z" fill="#000" opacity=".2"/><ellipse cx="148" cy="66" rx="30" ry="8" fill="#fff6cf"/>
  <rect x="255" y="80" width="188" height="224" rx="6" fill="#5a3a28"/><rect x="255" y="80" width="188" height="224" rx="6" fill="var(--wall)" opacity=".18"/>${ORDER.map((_, i) => { const [x, y] = nook(i); return `<rect x="${x}" y="${y}" width="54" height="60" rx="3" fill="#33201a"/><path d="M${x} ${y + 54}h54v6h-54z" fill="#7b5237"/>`; }).join("")}
  ${cover ? el("M246 72Q350 60 452 72L456 312Q440 300 424 312Q404 298 386 312Q366 300 346 312Q326 298 306 312Q288 300 270 312Q256 302 242 312Z", "#d9cbb1") + el("M376 66L452 72L456 312Q440 300 424 312Q404 298 386 312Z", "#b9a888") : s.done.map((d, i) => { const [x, y] = nook(i); return put(d.part, null, x + 5, y + 7, .73, own(d.part), d === s.pick ? 'class="drop"' : ""); }).join("")}
  <rect x="78" y="352" width="140" height="12" rx="4" fill="#7b5237"/><path d="M92 364L84 440M204 364L212 440" stroke="#5a3a28" stroke-width="9"/>
  <g transform="translate(148 442)">${you(look, name ? PARTS.name.subs[name.sub].call : s.name, s)}</g>`, "修理鋪裡，你坐在燈下，旁邊的架子收著換下來的東西");
}
// 跟阿澄在一起。place：在家、路上、電影院、櫃檯前
const LIT = [[24, 150], [58, 190], [196, 120], [228, 160], [196, 210], [330, 170], [362, 130], [444, 200], [444, 140]].map(([x, y]) => `<rect x="${x}" y="${y}" width="16" height="20" fill="var(--light)" opacity=".7"/>`).join("");
const PLACE = {
  street: `<path d="M-300 120H-10V90H90V170H180V84H262V140H316V104H396V170H430V110H780V400H-300Z" fill="#000" opacity=".24"/>${LIT}<path d="M-300 400H780V700H-300Z" fill="var(--edge)"/>${[-20, 70, 160, 250, 340, 430].map(x => `<path d="M${x} 404H${x + 44}L${x + 30} 476H${x - 22}Z" fill="var(--text)" opacity=".8"/>`).join("")}`,
  cinema: `<path d="M-300-300H780V400H-300Z" fill="#000" opacity=".5"/><rect x="60" y="40" width="360" height="190" fill="var(--text)"/><path d="M60 190Q150 150 240 184T420 172V230H60Z" fill="var(--dim)"/><circle cx="330" cy="100" r="26" fill="var(--light)"/><path d="M60 40H420L600 480H-120Z" fill="var(--light)" opacity=".08"/>${[-30, 60, 150, 240, 330, 420].map(x => `<path d="M${x} 480V372Q${x} 344 ${x + 40} 344Q${x + 80} 344 ${x + 80} 372V480Z" fill="#8c2f33"/>`).join("")}`,
  counter: `<rect x="-300" y="256" width="1080" height="140" fill="#7b5237"/><rect x="-300" y="244" width="1080" height="16" fill="#a8744c"/><rect x="150" y="70" width="180" height="78" rx="6" fill="#14191d"/><text x="240" y="122" text-anchor="middle" font-size="36" fill="#ff8a5c">{now}</text><path d="M190 70V-300M290 70V-300" stroke="#14191d" stroke-width="4"/><circle cx="222" cy="184" r="9" fill="#b8a08a"/><circle cx="258" cy="184" r="9" fill="#b8a08a"/><ellipse cx="240" cy="204" rx="28" ry="24" fill="#cdb79f"/><circle cx="229" cy="204" r="3" fill="#22202b"/><circle cx="251" cy="204" r="3" fill="#22202b"/><ellipse cx="240" cy="211" rx="4" ry="3" fill="#22202b"/><path d="M204 246Q206 228 240 228Q274 228 276 246Z" fill="#4f7fae"/>`,
};
export function home(s, open, place = "room") {
  const name = s.done.find(d => d.part === "name"), look = lookOf(s);
  const call = name ? PARTS.name.subs[name.sub].call : s.name;
  return wrap(`<rect x="-300" y="-300" width="1080" height="1000" fill="${place === "street" ? "var(--rain)" : "var(--room)"}"/>${floor}${PLACE[place]?.replace("{now}", esc(call)) ?? `<g><rect x="176" y="52" width="150" height="170" rx="75" fill="#121a2c"/><circle cx="276" cy="106" r="17" fill="#fff1c0"/><circle cx="269" cy="101" r="15" fill="#121a2c"/><path d="M176 190Q210 168 246 188T326 180V222H176Z" fill="#1f2d46"/><path d="M251 52V222M176 140H326" stroke="var(--edge)" stroke-width="7"/><rect x="164" y="220" width="174" height="11" rx="4" fill="var(--edge)"/></g>`}
  ${shadow(look.fear, 60)}<path d="M-300 440H780V470H-300Z" fill="var(--light)" opacity=".1"/><ellipse cx="240" cy="444" rx="226" ry="26" fill="var(--light)" opacity=".16"/>
  <g transform="translate(132 442)">${you(look, name ? PARTS.name.subs[name.sub].call : s.name, s)}</g><g transform="translate(346 442)">${cheng("", open)}</g>`, "你和阿澄");
}
// 兩個你
export function two(s) {
  const name = s.done.find(d => d.part === "name");
  return wrap(`<rect x="-300" y="-300" width="1080" height="1000" fill="var(--wall)"/>${floor}<path d="M240-300V20" stroke="#14191d" stroke-width="3"/><path d="M212 40L20 400H460L268 40Z" fill="var(--light)" opacity=".2"/><path d="M196 44Q204 12 240 12Q276 12 284 44Z" fill="var(--lamp)"/><ellipse cx="240" cy="44" rx="30" ry="8" fill="#fff6cf"/>${shadow(null, 292)}
  <g transform="translate(128 442)">${you(lookOf(s), PARTS.name.subs[name.sub].call, s)}</g><g transform="translate(352 442) scale(-1 1)"><g>${you(OLD, "", s)}</g></g><g transform="translate(352 442)">${put("name", null, -41.2, -100, .62, s.name)}</g>`, "換過九樣東西的你，和用舊零件拼回來的你，面對面");
}
// 雨裡
export function rain(s, who) {
  const name = PARTS.name.subs[s.done.find(d => d.part === "name").sub].call, now = you(lookOf(s), name, s), old = you(OLD, s.name, s), at = (g, x, k = .78) => `<g transform="translate(${x} 436) scale(${k})">${g}</g>`, pair = who === "both" ? at(old, 118) + at(now, 362) : at(who === "old" || who === "askHid" ? old : now, 158), px = who === "both" ? 242 : 296;
  return wrap(`<rect x="-300" y="-300" width="1080" height="1000" fill="var(--rain)"/><path d="M-300 150H-20V90H60V170H130V60H214V190H300V110H372V170H450V80H780V420H-300Z" fill="#000" opacity=".2"/>${[[30, 120], [160, 100], [186, 140], [330, 140], [470, 120], [80, 200], [410, 210]].map(([x, y]) => `<rect x="${x}" y="${y}" width="14" height="18" fill="var(--light)" opacity=".55"/>`).join("")}<path d="M-300 402H780V700H-300Z" fill="#000" opacity=".34"/><ellipse cx="240" cy="438" rx="200" ry="22" fill="var(--light)" opacity=".18"/>
  ${pair}${at(cheng(), px, .84)}<path d="M${px - 43} 118V384" stroke="#2b2430" stroke-width="5"/><path d="M${who === "both" ? 40 : 76} 176Q240 ${who === "both" ? 10 : 34} ${who === "both" ? 440 : 404} 176Q${who === "both" ? 390 : 364} 158 ${who === "both" ? 340 : 322} 176Q290 156 240 176Q190 156 ${who === "both" ? 140 : 158} 176Q${who === "both" ? 90 : 116} 158 ${who === "both" ? 40 : 76} 176Z" fill="#d8432f"/><path d="M240 176Q290 156 ${who === "both" ? 340 : 322} 176Q${who === "both" ? 390 : 364} 158 ${who === "both" ? 440 : 404} 176Q340 74 246 ${who === "both" ? 94 : 105}Z" fill="#a52c22"/>
  <g class="rain">${Array.from({ length: 46 }, (_, i) => `<path d="M${(i * 137) % 560 - 40} ${(i * 89) % 480}l-7 26" stroke="#dcecf2" stroke-width="2" opacity=".42" stroke-linecap="round"/>`).join("")}</g>`, "下雨的晚上，阿澄撐著一把紅傘");
}
