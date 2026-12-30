// 目擊者：每件案子有兩個路人說法兜不起來，一個是真的，一個在唬爛。
// 破綻一定在「他說他當時在幹嘛」：跟他自己的作息對不上。沒有亂數，同一輪同一件案子永遠是同兩個人
import { JOBS, populate } from "./life.js";

// 做什麼事 → [證詞怎麼說, 作息表怎麼寫]
const DO = {
  "cafe/in": ["我在咖啡店排隊", "買咖啡"], "office/in": ["我在公司開會", "上班"], "shop/in": ["我在店裡買東西", "逛店家"], "queue/eat": ["我在攤子前面排隊買吃的", "買小吃"], "chess/chess": ["我在公園下棋", "下棋"], "bench/nap": ["我在長椅上打瞌睡", "公園打瞌睡"],
  "road/trash": ["我在門口等垃圾車", "等垃圾車"], "dance/dance": ["我在跳廣場舞", "跳廣場舞"], "school/in": ["我在教室上課", "上課"], "yard/play": ["我在操場玩", "操場玩"], "park/play": ["我在公園玩", "公園玩"], "depot/in": ["我在倉庫備料", "倉庫備料"], "stall/cook": ["我在顧攤炒菜", "顧攤"],
  "cargo/haul": ["我在碼頭搬箱子", "搬貨"], "pier/fish": ["我在碼頭釣魚", "釣魚"], "errand/drop": ["我在外送的路上", "外送"], "lap/jog": ["我在慢跑", "慢跑"], "stroll/walk": ["我在遛狗", "遛狗"], "stroll/sweep": ["我在掃街", "掃街"], "park/stand": ["我帶狗在公園休息", "公園放風"], "park/feed": ["我在公園餵貓", "餵貓"],
  "park/busk": ["我在公園唱歌", "街頭表演"], "wander/pose": ["我在街上自拍", "拍照"], "wander/stand": ["我在街上閒晃", "閒晃"], "temple/pray": ["我在廟裡拜拜", "拜拜"], "home/in": ["我在家裡睡覺", "在家"],
};
const key = ([, kind, act]) => `${kind}/${act}`;
const roster = populate(7).people; // 跟畫面上是同一批人
export const personOf = id => roster[id];
const clock = h => { const m = Math.round((h % 1) * 60 / 30) * 30, H = Math.floor(h) + (m === 60 ? 1 : 0), part = H < 5 ? "凌晨" : H < 11 ? "早上" : H < 13 ? "中午" : H < 18 ? "下午" : "晚上"; return `${part}${H > 12 ? H - 12 : H}點${m === 30 ? "半" : ""}`; };
// 作息表：從幾點開始做什麼
export const schedule = p => JOBS[p.job].day.map(d => ({ from: d[0], what: DO[key(d)][1] }));
export const timetable = p => schedule(p).map(d => [clock(d.from), d.what]);
// 他在 h 點是不是真的在做這件事
export function fits(p, what, h) { const day = JOBS[p.job].day; let now = "home/in"; for (const d of day) if (h >= d[0]) now = key(d); return now === what; }

const mixer = n => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return (n ^ n >>> 15) >>> 0; };
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
// 離換班太近的時間不拿來用，免得有人說「我差五分鐘而已」
const clear = (p, what, h, want) => [-.4, 0, .4].every(q => fits(p, what, h + q) === want);

export function pair(seed, id, saw) {
  let n = 7 + seed * 7919; for (const q of id) n = mixer(n + q.charCodeAt(0) * 131); const next = k => { n = mixer(n + 0x9e3779b9 | 0); return n % k; }, used = [];
  const someone = () => { for (;;) { const p = roster[next(roster.length)]; if (!used.some(u => u.job === p.job)) { used.push(p); return p; } } };
  const good = someone(), bad = someone(), own = p => JOBS[p.job].day.map(key).filter(k => k !== "home/in");
  const truth = own(good).flatMap(k => HOURS.filter(h => clear(good, k, h, true)).map(h => [k, h])), [gk, gh] = truth[next(truth.length)];
  // 唬爛的兩種：說自己在做根本不會做的事，或事情對、時間不對
  const mine = own(bad), late = mine.flatMap(k => HOURS.filter(h => clear(bad, k, h, false)).map(h => [k, h])), other = Object.keys(DO).filter(k => k !== "home/in" && !mine.includes(k)).flatMap(k => HOURS.map(h => [k, h])), lies = late.length && next(2) ? late : other, [bk, bh] = lies[next(lies.length)];
  const say = (k, h, what) => `昨天${clock(h)}，${DO[k][0]}，看到${what}。`, now = (p, h) => { let w = "在家"; for (const d of schedule(p)) if (h >= d.from) w = d.what; return w; };
  const list = [{ who: good.id, honest: true, text: say(gk, gh, saw[0]), why: `${clock(gh)}他本來就在${now(good, gh).replace(/^在/, "")}，對得上。` }, { who: bad.id, honest: false, text: say(bk, bh, saw[1]), why: `${clock(bh)}他的作息是「${now(bad, bh)}」，根本不在他說的地方。` }];
  return next(2) ? list : list.reverse();
}
