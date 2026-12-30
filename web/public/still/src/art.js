// 全部用 SVG 畫。左上方一盞燈：亮面在左，影子往右下
import { PARTS, ORDER } from "./data.js";
const C = { skin: "#f6dfc4", dark: "#dcb491", hair: "#2f2a3a", coat: "#e4a13c", coat2: "#b87420", ink: "#22202b", cream: "#fff3dc", red: "#d8432f", red2: "#a52c22" };
const el = (d, f, x = "") => `<path d="${d}" fill="${f}" ${x}/>`, ln = (d, c, w, x = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`, ci = (x, y, r, f, q = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${q}/>`;
const esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
export const strokes = (mark, color, w = 5) => mark.map(l => l.length === 1 ? ci(...l[0], w / 2, color) : ln("M" + l.map(p => p.map(v => v.toFixed(1)).join(" ")).join("L"), color, w)).join("");
export const markSvg = (mark, color = "currentColor") => `<svg viewBox="-6 -6 112 112" aria-hidden="true">${strokes(mark, color)}</svg>`;

// 你選的那段記憶、那個習慣，各有自己的樣子
const PHOTO = [el("M24 38Q20 28 27 27L25 17Q28 16 30 26Q33 16 36 17L33 27Q41 29 37 38Z", "#ffe39a"), `<rect x="17" y="18" width="26" height="17" rx="3" fill="#e4a13c"/><path d="M20 21H26V27H20ZM29 21H40V27H29Z" fill="#dff1f5"/>` + ci(23, 36, 3, "#111") + ci(37, 36, 3, "#111"), el("M15 22H45Q43 39 30 39Q17 39 15 22Z", "#4f9f62") + el("M18 22H42Q40 35 30 35Q20 35 18 22Z", "#e8604a") + ci(26, 27, 1.2, C.ink) + ci(33, 29, 1.2, C.ink), el("M12 32Q30 26 48 32V42H12Z", "#5d8fb5") + el("M22 34Q20 24 26 23L27 18L31 21Q35 23 32 26L36 34Z", "#f6dfc4")];
const HABIT = [ci(30, 28, 15, "#d9b26a") + ci(30, 28, 10, "#b98d42") + ci(26, 24, 4, "#f4dca4") + el("M26 42H34V54H26Z", "#8d6a34"), el("M12 10H44L50 16V52H12Z", "#fff3dc") + ln("M31 31A4 4 0 1 1 30 27A9 9 0 1 1 21 34A14 14 0 1 1 42 38", "#3f6fa3", 2.6), null, el("M8 30Q8 14 30 14Q52 14 52 30Q52 48 30 48Q8 48 8 30Z", "#eef4f4") + el("M16 30Q16 21 30 21Q44 21 44 30Q44 40 30 40Q16 40 16 30Z", "#c5d6d8") + ci(45, 14, 5, "#dff1f5") + ci(52, 22, 3, "#dff1f5")];

// ---- 九樣東西，畫在 60×60 的格子裡。v＝null 是原本的，0／1 是換上的 ----
const ICON = {
  hand: v => { const [a, b] = [[C.skin, C.dark], ["#e9e3f2", "#b3a8cc"], ["#9fb4bd", "#667d88"]][v === null ? 0 : v + 1], s = v === 0 ? 1.12 : 1; return `<g transform="translate(30 32) scale(${2 - s} ${s})">${el("M-13 24C-17 8-16 0-14-6L-10-6L-8-20Q-6-24-3-20L-2-8L0-24Q3-28 5-24L6-8L9-20Q12-23 14-19L13-3L17-9Q21-11 21-6C20 4 16 12 13 24Z", a)}${el("M4 24C8 10 13 4 13-3L17-9Q21-11 21-6C20 4 16 12 13 24Z", b)}${v === 1 ? ln("M-9-6H12M-13 14H14", b, 2) + ci(-1, 5, 3, b) : ln("M-8 3Q0 8 6 2", b, 2)}</g>`; },
  eyes: v => { const c = [C.hair, "#2f7fc4", "#d9772b"][v === null ? 0 : v + 1]; return [17, 43].map(x => el(`M${x - 12} 30Q${x} 18 ${x + 12} 30Q${x} 42 ${x - 12} 30Z`, "#fffaf0") + ci(x, 30, 6.4, c) + ci(x, 30, 2.8, C.ink) + ci(x - 2, 28, 1.7, "#fff")).join(""); },
  voice: v => v === null ? el("M14 26Q30 34 46 26Q42 44 30 44Q18 44 14 26Z", C.red) + el("M17 28Q30 34 43 28L42 31Q30 37 18 31Z", "#fffaf0") : v ? el("M10 34Q30 14 50 34Q30 48 10 34Z", "#8e5d86") + ln("M12 34Q30 30 48 34", C.ink, 2.4) : `<rect x="20" y="8" width="20" height="30" rx="10" fill="#c9d3d6"/>` + ln("M22 18H38M22 25H38", "#7d8d93", 2) + ln("M13 28Q13 45 30 45Q47 45 47 28M30 45V54", "#54646b", 3),
  heart: v => { const h = "M30 52C8 36 8 14 20 13Q28 13 30 21Q32 13 40 13C52 14 52 36 30 52Z"; return v === null ? el(h, C.red) + el("M30 52C46 40 51 20 40 13C52 14 52 36 30 52Z", C.red2) + ln("M34 20L29 28L35 33L30 41", C.cream, 2) : v ? `<rect x="14" y="14" width="32" height="36" rx="6" fill="#4f9aa8"/><rect x="24" y="8" width="12" height="7" rx="2" fill="#2f6e7a"/>` + ln("M19 33H25L28 25L33 40L36 33H41", "#eafcff", 2.6) : el(h, "#f08b3a") + ln("M18 28H42M20 34H40", "#fff3dc", 3); },
  name: (v, t = "") => { const [a, b] = [["#fffaf0", C.ink], ["#cfe6d3", "#1f5a45"], ["#c9dcef", "#22456e"]][v === null ? 0 : v + 1]; return `<rect x="4" y="18" width="52" height="28" rx="4" fill="${a}"/>` + ci(30, 22.5, 1.8, b) + (t ? `<text x="30" y="39" text-anchor="middle" font-size="${Math.min(14, 48 / [...t].length)}" fill="${b}">${esc(t)}</text>` : ln("M14 33H46", b, 3)); },
  memory: (v, t) => { const [a, b] = [["#fff3dc", "#e3c48f"], ["#dfe8ee", "#a9bcc9"], ["#8fbfe6", "#5c8fbd"]][v === null ? 0 : v + 1]; return `<g transform="rotate(-6 30 30)"><rect x="8" y="8" width="44" height="46" rx="2" fill="${a}"/><rect x="12" y="12" width="36" height="30" fill="${v === null ? "#3b4a63" : b}"/>${v === null ? PHOTO[t || 0] : v ? el("M18 38V30H42V38Z", "#e9f5ff") + ln("M24 30V24M30 30V22M36 30V24", "#ffe39a", 2.4) : ci(38, 20, 4, "#fff")}</g>`; },
  fear: v => v === null ? el("M30 6Q50 8 50 30L54 54L44 47L37 54L30 47L23 54L16 47L6 54L10 30Q10 8 30 6Z", "#17151f") + el("M19 26L27 30L20 33ZM41 26L33 30L40 33Z", "#ffe39a") : v ? el("M14 36Q14 20 30 20Q32 12 39 13Q46 14 45 22L50 24L44 26Q42 42 28 42Q20 42 8 46Z", "#7d8ba0") + el("M20 30Q30 24 34 32Q28 40 16 38Z", "#56637a") + ci(40, 19, 1.8, C.ink) + ln("M27 42V50M32 41V50", "#d9772b", 2) : `<circle cx="30" cy="30" r="19" fill="none" stroke="#fff3dc" stroke-width="2" stroke-dasharray="4 6"/>`,
  habit: (v, t) => v === null ? HABIT[t || 0] ?? el("M26 6H34L32 34H28Z", "#fff3dc") + ln("M29 8L32 14M28 20L32 26", C.red, 3) + el("M16 26H44L40 54H20Z", "#7fb7a4") + el("M34 26H44L40 54H32Z", "#569482") : v ? el("M18 10H42Q46 10 46 14V38Q46 42 42 42H18Q14 42 14 38V14Q14 10 18 10Z", "#d9b26a") + el("M19 15H41V37H19Z", "#dff1f5") + ln("M24 32L36 19", "#fff", 3) + ln("M30 42V54", "#a07c3b", 5) : ci(30, 33, 19, "#4f7fae") + ci(30, 33, 14.5, "#fffaf0") + ln("M30 33V24M30 33V41", C.ink, 2.6) + ci(17, 14, 6, "#38608a") + ci(43, 14, 6, "#38608a"),
  love: v => { const [a, b] = [[C.red, C.red2], ["#9aa7a3", "#6f7e7a"], ["#f39ab0", "#cf6784"]][v === null ? 0 : v + 1]; return el("M8 20Q30 34 52 20L54 30Q30 46 6 30Z", a) + el("M34 34L44 32L48 56L36 56Z", b) + (v === null ? ln("M15 25L17 34M25 29L25 38M35 29L36 38M45 25L44 33", C.cream, 1.8, 'stroke-dasharray="2 3"') : v ? [16, 26, 36, 46].map((x, i) => ci(x, 30 + (i % 3 ? 3 : 0), 2, "#fff")).join("") : ""); },
};
export const icon = (id, v = null, t) => `<svg viewBox="0 0 60 60" aria-hidden="true">${ICON[id](v, t)}</svg>`;
const put = (id, v, x, y, k, t, more = "") => `<g transform="translate(${x} ${y}) scale(${k})" ${more}>${ICON[id](v, t)}</g>`;

// ---- 你。look[part]＝null 原本的／0、1 換上的；(0,0) 是兩腳中間 ----
function you(look, name, s, more = "") {
  const v = look, hand = v.hand === null ? C.skin : ["#e9e3f2", "#9fb4bd"][v.hand], beat = v.heart === null ? "odd" : v.heart ? "tick" : "slow", scarf = v.love === null ? [C.red, C.red2] : [["#9aa7a3", "#6f7e7a"], ["#f39ab0", "#cf6784"]][v.love];
  const eye = v.eyes === null ? C.ink : ["#2f7fc4", "#d9772b"][v.eyes];
  return `<g ${more}><ellipse cx="14" cy="2" rx="74" ry="11" fill="#000" opacity=".28"/>
  ${el("M-30-52L-32-4H-6L-3-50ZM30-52L32-4H6L3-50Z", "#3b3547")}${el("M12-50L14-4H32L30-52Z", "#2c2737")}${el("M-34-8Q-34 2-28 2H-4V-8ZM34-8Q34 2 28 2H4V-8Z", "#5d3526")}
  ${ln("M40-132Q66-112 58-82", C.coat2, 21)}${ci(57, -74, 10, C.dark)}${put("habit", v.habit, 38, -78, .62, s?.habit)}
  ${el("M-40-142Q-46-90-50-46Q0-32 50-46Q46-90 40-142Q0-160-40-142Z", C.coat)}${el("M16-150Q28-90 20-39Q38-40 50-46Q46-90 40-142Q30-149 16-150Z", C.coat2)}${ln("M0-140V-40", C.coat2, 2)}
  ${ci(-20, -102, 18, "#2b2430")}<g class="beat ${beat}">${put("heart", v.heart, -35, -118, .5)}</g>${put("name", v.name, 7, -112, .6, name)}
  ${ln("M-40-132Q-68-112-62-84", C.coat, 21)}${put("hand", v.hand, -80, -88, .62)}
  ${el("M-9-160H9V-138H-9Z", C.dark)}${el("M-34-206Q-36-250 0-252Q36-250 34-206Q32-164 0-162Q-32-164-34-206Z", C.skin)}${el("M14-251Q36-246 34-206Q32-168 6-162Q24-180 22-212Q22-238 14-251Z", C.dark)}
  ${el("M-37-200Q-46-262 0-264Q46-262 37-200Q32-216 26-230Q4-222-14-238Q-28-228-37-200Z", C.hair)}${el("M-20-256Q-4-262 10-257Q-6-254-16-244Z", "#544a66")}
  <g class="blink">${[-14, 13].map(x => (v.eyes === null ? "" : ci(x, -205, 7, "#fffaf0")) + ci(x, -205, v.eyes === null ? 4 : 4.4, eye) + ci(x - 1.4, -206.6, 1.3, "#fff")).join("")}</g>${ci(-23, -192, 5.5, "#e98b6b", 'opacity=".45"')}${ci(21, -192, 5.5, "#c96a4e", 'opacity=".45"')}
  ${v.voice === null ? ln("M-8-184Q0-177 8-184", C.red2, 3) : v.voice ? el("M-9-182Q0-189 9-182Q0-176-9-182Z", "#8e5d86") : ln("M-8-182H8", C.ink, 3) + put("voice", 0, -13, -174, .42)}
  ${el("M-30-160Q0-142 30-160L33-146Q0-124-33-146Z", scarf[0])}${el("M8-139L24-143L30-98L12-97Z", scarf[1])}${v.love === null ? ln("M-22-152L-20-141M-8-147L-7-135M8-147L8-135M21-152L20-141", C.cream, 1.8, 'stroke-dasharray="2 3"') : ""}
  ${put("memory", v.memory, 12, -278, .6, s?.memory)}</g>`;
}
export const lookOf = s => Object.fromEntries(ORDER.map(id => [id, s.done.find(d => d.part === id)?.sub ?? null]));
const OLD = Object.fromEntries(ORDER.map(id => [id, null]));
function cheng(more = "", open) { // 阿澄：黃綠雨衣，圓圓的
  return `<g ${more}><ellipse cx="12" cy="2" rx="58" ry="9" fill="#000" opacity=".26"/>${el("M-24-40L-26-2H-5V-40ZM24-40L26-2H5V-40Z", "#584a3c")}${el("M-34-128Q-46-70-46-34Q0-20 46-34Q46-70 34-128Q0-144-34-128Z", "#f07f4f")}${el("M12-137Q26-80 18-27Q34-28 46-34Q46-70 34-128Q24-134 12-137Z", "#c55a31")}${ln("M-34-118Q-56-98-50-74", "#f07f4f", 18)}${ci(-50, -68, 9, "#eec7a0")}${el("M-30-172Q-30-212 2-212Q34-212 32-172Q30-136 0-134Q-28-136-30-172Z", "#eec7a0")}${el("M-34-158Q-42-220 0-222Q42-220 36-150Q28-160 28-184Q4-182-12-196Q-24-186-26-160Q-28-150-34-158Z", "#7a4427")}${ci(-14, -172, 3.6, C.ink)}${ci(12, -172, 3.6, C.ink)}${ci(-21, -160, 5, "#e07a52", 'opacity=".5"')}${ci(20, -160, 5, "#e07a52", 'opacity=".5"')}${open ? el("M-6-155Q0-160 6-155Q4-146 0-146Q-4-146-6-155Z", "#8c3a2a") : ln("M-6-155Q0-150 6-155", "#8c3a2a", 2.6)}</g>`;
}

// ---- 場景 480×480 ----
const wrap = (body, label) => `<svg viewBox="0 0 480 480" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}">${body}</svg>`;
const floor = `<path d="M-300 392H780V700H-300Z" fill="var(--floor)"/><path d="M-300 392H780V400H-300Z" fill="var(--edge)"/>`;
const shadow = (v, x) => v === 0 ? "" : v === 1 ? `<g transform="translate(${x} 60) scale(3)" opacity=".34">${el("M14 36Q14 20 30 20Q32 12 39 13Q46 14 45 22L50 24L44 26Q42 42 28 42Q20 42 8 46Z", "#0b1216")}</g>` : `<g class="loom" opacity=".42"><path transform="translate(${x - 62} 14) scale(5.6 6.7)" d="M30 6Q50 8 50 30L54 56L44 49L37 56L30 49L23 56L16 49L6 56L10 30Q10 8 30 6Z" fill="#0b1216"/></g>`;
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
  counter: `<rect x="-300" y="256" width="1080" height="140" fill="#7b5237"/><rect x="-300" y="244" width="1080" height="16" fill="#a8744c"/><rect x="150" y="70" width="180" height="78" rx="6" fill="#14191d"/><text x="240" y="122" text-anchor="middle" font-size="36" fill="#ff8a5c">{now}</text><path d="M190 70V-300M290 70V-300" stroke="#14191d" stroke-width="4"/><circle cx="240" cy="206" r="24" fill="#eec7a0"/><path d="M216 202Q216 176 240 176Q264 176 264 202Q240 190 216 202Z" fill="#3b2b2b"/><path d="M204 246Q206 228 240 228Q274 228 276 246Z" fill="#4f7fae"/>`,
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
  <g transform="translate(128 442)">${you(lookOf(s), PARTS.name.subs[name.sub].call, s)}</g><g transform="translate(352 442) scale(-1 1)"><g>${you(OLD, "", s)}</g></g><g transform="translate(352 442)">${put("name", null, -42, -112, .6, s.name)}</g>`, "換過九樣東西的你，和用舊零件拼回來的你，面對面");
}
// 雨裡
export function rain(s, who) {
  const name = PARTS.name.subs[s.done.find(d => d.part === "name").sub].call, now = you(lookOf(s), name, s), old = you(OLD, s.name, s), at = (g, x, k = .78) => `<g transform="translate(${x} 436) scale(${k})">${g}</g>`, pair = who === "both" ? at(old, 118) + at(now, 362) : at(who === "old" || who === "askHid" ? old : now, 158), px = who === "both" ? 242 : 296;
  return wrap(`<rect x="-300" y="-300" width="1080" height="1000" fill="var(--rain)"/><path d="M-300 150H-20V90H60V170H130V60H214V190H300V110H372V170H450V80H780V420H-300Z" fill="#000" opacity=".2"/>${[[30, 120], [160, 100], [186, 140], [330, 140], [470, 120], [80, 200], [410, 210]].map(([x, y]) => `<rect x="${x}" y="${y}" width="14" height="18" fill="var(--light)" opacity=".55"/>`).join("")}<path d="M-300 402H780V700H-300Z" fill="#000" opacity=".34"/><ellipse cx="240" cy="438" rx="200" ry="22" fill="var(--light)" opacity=".18"/>
  ${pair}${at(cheng(), px, .84)}<path d="M${px - 43} 118V384" stroke="#2b2430" stroke-width="5"/><path d="M${who === "both" ? 40 : 76} 176Q240 ${who === "both" ? 10 : 34} ${who === "both" ? 440 : 404} 176Q${who === "both" ? 390 : 364} 158 ${who === "both" ? 340 : 322} 176Q290 156 240 176Q190 156 ${who === "both" ? 140 : 158} 176Q${who === "both" ? 90 : 116} 158 ${who === "both" ? 40 : 76} 176Z" fill="#d8432f"/><path d="M240 176Q290 156 ${who === "both" ? 340 : 322} 176Q${who === "both" ? 390 : 364} 158 ${who === "both" ? 440 : 404} 176Q340 74 246 ${who === "both" ? 94 : 105}Z" fill="#a52c22"/>
  <g class="rain">${Array.from({ length: 46 }, (_, i) => `<path d="M${(i * 137) % 560 - 40} ${(i * 89) % 480}l-7 26" stroke="#dcecf2" stroke-width="2" opacity=".42" stroke-linecap="round"/>`).join("")}</g>`, "下雨的晚上，阿澄撐著一把紅傘");
}
