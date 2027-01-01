// 居民：每個人有名字、年紀、工作、固定行程和一個改不掉的小怪癖。只管行為，不碰畫面，也不影響遊戲分數
import { LOTS, ROADS, SPOTS, dice, districtAt, route, snap } from "./layout.js";

// 工作：一天的行程。[幾點, 去哪種地方, 做什麼]；做的事對應畫面上的動作
export const JOBS = {
  office: { name: "上班族", n: 52, age: [23, 58], day: [[7.5, "cafe", "in"], [8.6, "office", "in"], [12, "shop", "in"], [13, "office", "in"], [18, "queue", "eat"], [19.6, "home", "in"]], line: "早上先買咖啡才肯進公司，中午一定出來放風。" },
  elder: { name: "退休阿伯", n: 20, age: [63, 86], day: [[7, "chess", "chess"], [10.5, "bench", "nap"], [13, "home", "in"], [15, "chess", "chess"], [17.7, "road", "trash"], [19, "home", "in"]], line: "下棋、公園打瞌睡、等垃圾車，一天三件大事。" },
  auntie: { name: "廣場舞阿姨", n: 16, age: [50, 74], day: [[7, "dance", "dance"], [10, "shop", "in"], [11.5, "home", "in"], [16, "dance", "dance"], [17.8, "road", "trash"], [18.8, "home", "in"]], line: "早晚各跳一場，中間買菜。舞步全隊同一拍。" },
  kid: { name: "小學生", n: 26, age: [7, 12], day: [[7.6, "school", "in"], [10, "yard", "play"], [10.8, "school", "in"], [12, "yard", "play"], [13, "school", "in"], [15.6, "park", "play"], [18, "home", "in"]], line: "下課鐘一響就衝去操場，放學還要去公園續攤。" },
  vendor: { name: "夜市老闆", n: 12, age: [28, 66], day: [[7, "home", "in"], [11, "depot", "in"], [12.5, "stall", "cook"], [23, "home", "in"]], line: "中午過後開始備料，鍋鏟沒停過。" },
  docker: { name: "碼頭工人", n: 22, age: [22, 60], day: [[7, "cargo", "haul"], [12, "queue", "eat"], [13.2, "cargo", "haul"], [18, "home", "in"]], line: "整天在碼頭來回搬箱子，箱子裡是什麼從不過問。" },
  fisher: { name: "釣客", n: 9, age: [35, 78], day: [[7, "pier", "fish"], [18.5, "shop", "in"], [19.5, "home", "in"]], line: "坐一整天。偶爾釣到魚，偶爾釣到拖鞋。" },
  courier: { name: "外送員", n: 14, age: [19, 45], day: [[7, "errand", "drop"]], ride: true, line: "店家和住家之間來回飆，一天要跑幾十趟。" },
  jogger: { name: "慢跑的人", n: 12, age: [20, 60], day: [[7, "lap", "jog"], [11, "home", "in"], [15.5, "lap", "jog"], [19, "home", "in"]], line: "繞著同一個街區跑，跑到自己滿意為止。" },
  dog: { name: "遛狗的人", n: 14, age: [18, 70], day: [[7, "stroll", "walk"], [10, "home", "in"], [14.5, "stroll", "walk"], [18.4, "park", "stand"], [19.4, "home", "in"]], pet: "dog", line: "說是人遛狗，其實是狗決定要走哪裡。" },
  cat: { name: "餵貓阿姨", n: 5, age: [45, 75], day: [[7, "park", "feed"], [12, "home", "in"], [14, "park", "feed"], [19, "home", "in"]], pet: "cat", line: "包包裡永遠有罐頭，貓都認得她的腳步聲。" },
  busker: { name: "街頭藝人", n: 5, age: [19, 50], day: [[7, "home", "in"], [10, "park", "busk"], [15, "park", "busk"], [21, "home", "in"]], line: "只會三首歌，但每一首都唱得很用力。" },
  star: { name: "網紅", n: 7, age: [18, 34], day: [[7, "home", "in"], [9.5, "wander", "pose"]], line: "走到哪拍到哪，同一個角度要拍三十張。" },
  sweeper: { name: "掃街阿姨", n: 8, age: [44, 68], day: [[7, "stroll", "sweep"], [12, "shop", "in"], [13, "stroll", "sweep"], [18, "home", "in"]], line: "整條街的落葉和八卦都歸她管。" },
  pilgrim: { name: "拜拜的人", n: 8, age: [30, 80], day: [[7.5, "temple", "pray"], [10, "shop", "in"], [14, "temple", "pray"], [17, "home", "in"]], line: "一天跟神明報到兩次，內容主要是樂透號碼。" },
  idle: { name: "閒人", n: 20, age: [18, 70], day: [[8, "wander", "stand"], [19, "queue", "eat"], [21, "home", "in"]], line: "沒有特別要去哪裡，走到哪算哪。" },
};
// 怪癖：每一個都真的會在街上發生
export const QUIRKS = {
  rush: "走路像在趕高鐵，誰都追不上。", slow: "走得很慢，後面的人都很有修養。", phone: "走一走會停在路中間滑手機。", cat: "看到貓一定停下來打招呼。",
  scared: "怕狗，三公尺內有狗就用跑的。", nosy: "哪裡有熱鬧就往哪裡去，還會錄影。", timid: "聽到出事就往反方向跑。", greet: "路上遇到人就揮手，不管認不認識。",
  hum: "走路一定要哼歌，音準隨緣。", sneeze: "一天要打幾十個噴嚏，每次都把自己嚇到。", coin: "走路看地上，覺得總有一天會撿到錢。", pigeon: "看到鴿子就追，從來沒抓到過。",
  shade: "不管晴天雨天都撐傘。", selfie: "每走一段就要自拍一張。", back: "倒著走，說是對膝蓋好。", dance: "等人的時候會自己跳起來。",
};
const FAMILY = "陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余盧梁趙顏柯翁魏孫戴", GIVEN = "志明春嬌雅婷家豪淑芬美玲俊宏怡君建國秀英冠宇佩珊文雄麗華承恩品妤柏翰詩涵阿土水生金龍寶珠進財招弟子晴宥翔語彤睿哲素梅火旺月娥國棟思妤彥廷欣怡正雄玉蘭";
export const DOING = { in: "在裡面忙", go: "趕路中", eat: "排隊買吃的", chess: "跟人下棋", nap: "在長椅上打瞌睡", trash: "等垃圾車", dance: "跳廣場舞", play: "跑來跑去", cook: "顧攤炒菜", haul: "搬箱子", fish: "釣魚", drop: "按電鈴", jog: "慢跑", walk: "散步", stand: "發呆", feed: "餵貓", busk: "唱歌", pose: "拍照", sweep: "掃地", pray: "拜拜", watch: "看熱鬧", flee: "逃離現場", phone: "滑手機", pet: "跟貓講話", sleep: "睡覺" };

const SHIRTS = ["#e2574c", "#4f8fe0", "#f2c14e", "#5fb878", "#b678d8", "#f08a5d", "#e8e4da", "#4a5a80", "#ef8fb4", "#3fa7a0"], SKINS = ["#f6d6b6", "#f1c6a0", "#e0ac80", "#c98d63"], HAIRS = ["#2b2140", "#3a2a22", "#6b4a2f", "#1d1a2e", "#8c4a2a"];

export function populate(seed = 7) {
  const r = dice(seed * 7919 + 13), pick = a => a[Math.min(a.length - 1, r() * a.length | 0)], people = [], pets = [], used = new Set(), keys = Object.keys(QUIRKS);
  for (const job in JOBS) for (let i = 0; i < JOBS[job].n; i++) {
    const J = JOBS[job], age = Math.round(J.age[0] + r() * (J.age[1] - J.age[0])); let name;
    do { const g = r() * (GIVEN.length / 2 - 1) | 0; name = pick([...FAMILY]) + GIVEN.slice(g * 2, g * 2 + 2); } while (used.has(name)); used.add(name);
    const quirk = keys[(people.length * 7 + (r() * 5 | 0)) % keys.length], home = pick(SPOTS.home), old = age > 62;
    const p = { id: people.length, name, age, job, quirk, home, x: home.x, y: home.y, path: [], act: "in", want: null, slot: -1, wait: 0, hold: 0, seed: r(), dir: 1, face: 0, off: [(r() < .5 ? -1 : 1) * (2.5 + r() * .5), (r() < .5 ? -1 : 1) * (2.5 + r() * .5)],
      speed: (J.ride ? 5.2 : job === "jogger" ? 2.3 : job === "kid" ? 1.7 : old ? .85 : 1.25) * (quirk === "rush" ? 1.6 : quirk === "slow" ? .6 : 1), small: age < 13, bubble: null, bt: 0, mood: 70,
      shirt: job === "courier" ? "#ff7a2f" : job === "sweeper" ? "#ffd34a" : job === "docker" ? "#f08a2d" : job === "auntie" ? pick(["#e8579a", "#b678d8", "#ef5a5a"]) : job === "office" ? pick(["#e8e4da", "#a9c1ea", "#5b6b9a"]) : pick(SHIRTS), pants: pick(["#2f3550", "#4a4038", "#555b70", "#33425e"]), skin: pick(SKINS), hair: old ? "#c9c9d2" : pick(HAIRS) };
    p.near = nearest(p, J); people.push(p);
    if (J.pet === "dog") pets.push({ kind: "dog", owner: p.id, x: p.x, y: p.y, color: pick(["#c98d4a", "#f3ead8", "#3a3344", "#8a5a34"]), seed: r(), hidden: true });
  }
  // 街貓和鴿子：有自己的地盤
  for (let i = 0; i < 22; i++) { const q = pick([...SPOTS.park, ...SPOTS.home, ...SPOTS.pier]); pets.push({ kind: "cat", owner: null, x: q.x, y: q.y, hx: q.x, hy: q.y, tx: q.x, ty: q.y, color: pick(["#e59a4a", "#3a3344", "#d9d4cc", "#8c8494"]), seed: r(), nap: r() * 9 }); }
  for (let i = 0; i < 46; i++) { const q = pick(SPOTS.park.filter((_, k) => k % 9 === i % 9)); pets.push({ kind: "bird", x: q.x + r() * 2, y: q.y + r() * 2, hx: q.x, hy: q.y, tx: q.x, ty: q.y, z: 0, seed: r(), fly: 0 }); }
  return { people, pets, r, t: 0, grid: new Map(), scenes: [], cars: Array.from({ length: 34 }, (_, i) => { const v = ROADS[r() * 5 | 0], u = 6 + r() * 120, flip = r() < .5, kind = i % 9 === 0 ? "bus" : i % 5 === 0 ? "taxi" : i % 7 === 0 ? "van" : "sedan"; return { kind, color: { bus: "#3fa77a", taxi: "#ffcf2e", van: "#e8e4da" }[kind] ?? pick(["#e2574c", "#4f8fe0", "#f4f1ea", "#5a6078", "#5fb878", "#b678d8"]), lane: v, u, axis: flip ? 0 : 1, way: r() < .5 ? 1 : -1, speed: kind === "bus" ? 3.4 : 4.4 + r() * 1.6, now: 0, seed: r() }; }).map(q => place(q)), truck: { x: 4, y: 128, path: [], on: false }, rain: false, safe: null };
}
// 車靠右走；axis 0＝沿著 x 開。到路口隨機轉彎，前面有車、有人過馬路就等
function place(q) { const side = q.axis === 0 ? q.way : -q.way; q.dir = q.axis === 0 ? q.way > 0 ? 0 : 2 : q.way > 0 ? 1 : 3; const v = q.lane + side * 1.05; q.x = q.axis === 0 ? q.u : v; q.y = q.axis === 0 ? v : q.u; return q; }
function traffic(w, dt) {
  for (const q of w.cars) {
    const ahead = d => d * q.way > 0 && d * q.way < 5.2;
    const block = w.cars.some(o => o !== q && o.axis === q.axis && o.lane === q.lane && o.way === q.way && ahead(o.u - q.u)) || (w.truck.on && Math.abs((q.axis ? w.truck.x : w.truck.y) - q.lane) < 1 && ahead((q.axis ? w.truck.y : w.truck.x) - q.u));
    q.now += ((block ? 0 : q.speed) - q.now) * Math.min(1, dt * 4); let go = q.now * dt; const next = ROADS.find(v => q.way > 0 ? v > q.u + .001 : false) ?? [...ROADS].reverse().find(v => q.way < 0 && v < q.u - .001);
    if (next !== undefined && Math.abs(next - q.u) <= go) {
      const cross = next, edge = v => v === ROADS[0] || v === ROADS[4], out = [[q.axis, q.way]].filter(() => !edge(cross)); for (const s of [1, -1]) if (!(q.lane === ROADS[0] && s < 0) && !(q.lane === ROADS[4] && s > 0)) out.push([1 - q.axis, s]);
      const [axis, way] = out[w.r() < .5 ? 0 : w.r() * out.length | 0]; if (axis === q.axis) q.u = cross + way * .002; else { q.u = q.lane + way * .002; q.lane = cross; q.axis = axis; q.way = way; }
    } else q.u += go * q.way;
    place(q);
  }
}
// 每個人有固定光顧的那幾家，不會每天換
function nearest(p, J) {
  const out = {}; for (const [, kind] of J.day) { const list = SPOTS[kind]; if (!list) continue; const s = [...list].sort((a, b) => Math.abs(a.x - p.home.x) + Math.abs(a.y - p.home.y) + a.x * 7 % 40 * p.seed - Math.abs(b.x - p.home.x) - Math.abs(b.y - p.home.y) - b.x * 7 % 40 * p.seed); out[kind] = ["dance", "stall"].includes(kind) ? list[p.id % list.length] : s[(p.seed * Math.min(9, s.length)) | 0]; }
  return out;
}
const slotAt = (J, h) => { let k = J.day.length - 1; J.day.forEach(([t], i) => { if (h >= t) k = i; }); return h < J.day[0][0] ? -1 : k; };
export function say(p, icon, time = 1.6) { p.bubble = icon; p.bt = time; }

// 從現在的位置走到 spot：先回到路邊，沿人行道走，再進去
function head(p, s, act) {
  const [ox, oy] = p.off, [gx, gy] = p.gate ?? snap(p.x, p.y), walk = route(gx, gy, s.gx, s.gy);
  p.path = [[gx + ox, gy + oy], ...walk.map(([x, y]) => [x + ox, y + oy]), [s.x, s.y]]; p.gate = [s.gx, s.gy]; p.want = act; p.act = "go"; p.goal = s; p.wait = 0;
}
const road = (w, near) => { const v = ROADS[w.r() * 5 | 0], u = 6 + w.r() * 120, [x, y] = near ? snap(near[0] + (w.r() - .5) * 40, near[1] + (w.r() - .5) * 40) : w.r() < .5 ? [v, Math.round(u)] : [Math.round(u), v]; return { x: x, y: y, gx: x, gy: y, at: districtAt(x, y), road: true }; };
function onWalk(p, s) { return { ...s, x: s.x + p.off[0], y: s.y + p.off[1] }; }
function plan(w, p, kind, act) {
  const any = list => list[w.r() * list.length | 0];
  if (kind === "errand") { p.leg = !p.leg; return head(p, p.leg ? any([...SPOTS.shop, ...SPOTS.queue]) : any([...SPOTS.home, ...SPOTS.office]), act); }
  if (kind === "road") { const g = p.home; return head(p, onWalk(p, { x: g.gx, y: g.gy, gx: g.gx, gy: g.gy }), act); }
  if (kind === "stroll") return head(p, onWalk(p, road(w, [p.home.x, p.home.y])), act);
  if (kind === "wander") return head(p, w.r() < .6 ? any(SPOTS.park) : onWalk(p, road(w, [p.x, p.y])), act);
  if (kind === "lap") { const i = Math.min(3, Math.max(0, ROADS.findIndex(v => v > p.home.x) - 1)), j = Math.min(3, Math.max(0, ROADS.findIndex(v => v > p.home.y) - 1)), c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]][p.lap = ((p.lap ?? -1) + 1) % 4], x = ROADS[c[0]], y = ROADS[c[1]]; return head(p, onWalk(p, { x, y, gx: x, gy: y }), act); }
  if (kind === "park" && ["play", "stand"].includes(act)) return head(p, any(SPOTS.park.filter(s => s.at === p.home.at)) ?? any(SPOTS.park), act);
  head(p, p.near[kind] ?? any(SPOTS[kind]), act);
}
// 做一件事做多久才換地方（秒）；沒寫＝做到行程換下一段
const STAY = { drop: 1.6, walk: 2.5, sweep: 7, jog: .01, stand: 9, pose: 5, haul: 1.4, play: 1.2, feed: 14 };

// scenes：[{x, y, kind}] 出事的地方；hour：幾點；dt：秒
export function live(w, dt, hour, { scenes = [], cops = [], safe = null, rain = false, calls = null } = {}) {
  w.t += dt; w.rain = rain; w.scenes = scenes; w.safe = safe; w.calls = calls;
  w.grid.clear(); for (const a of w.pets) { if (a.hidden) continue; const k = (a.x / 4 | 0) + "," + (a.y / 4 | 0); (w.grid.get(k) ?? w.grid.set(k, []).get(k)).push(a); }
  truck(w, dt, hour); traffic(w, dt);
  for (const p of w.people) person(w, p, dt, hour);
  for (const a of w.pets) pet(w, a, dt);
}
const petsNear = (w, x, y) => { const i = x / 4 | 0, j = y / 4 | 0, out = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const g = w.grid.get((i + a) + "," + (j + b)); if (g) out.push(...g); } return out; };
const far = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
function person(w, p, dt, hour) {
  const J = JOBS[p.job]; if (p.bt > 0 && (p.bt -= dt) <= 0) p.bubble = null;
  p.mood += ((w.safe ? w.safe[districtAt(p.x, p.y)] : 70) - p.mood) * Math.min(1, dt * .2);
  // 被當成目擊者：放下手邊的事，走到現場旁邊等警察問話
  const c = w.calls?.get(p.id);
  if (c) { if (p.called !== c.id) { p.called = c.id; p.scene = null; p.hold = 0; const [gx, gy] = snap(c.x, c.y); head(p, { x: c.x + c.dx, y: c.y + c.dy, gx, gy }, "stand"); } if (p.path.length) step(p, dt * 2); if (!p.path.length) p.act = "stand"; return; }
  if (p.called) { p.called = null; p.slot = -1; p.path = []; p.act = "stand"; }
  // 出事了：愛看熱鬧的靠過去，膽小的跑掉，其他人路過才會圍觀
  const s = w.scenes.length && p.act !== "in" && w.scenes.find(s => far(s, p) < (p.quirk === "nosy" ? 45 : p.quirk === "timid" ? 14 : 7));
  if (s && !p.scene && (p.quirk === "nosy" || p.quirk === "timid" || p.seed < .35) && p.quirk !== "timid") { p.scene = s.id; const a = p.seed * 6.28; const [gx, gy] = snap(s.x, s.y); head(p, { x: s.x + Math.cos(a) * 4.2, y: s.y + Math.sin(a) * 4.2, gx, gy }, "watch"); say(p, "!"); }
  else if (s && !p.scene && p.quirk === "timid") { p.scene = s.id; head(p, p.home, "in"); p.act = "flee"; say(p, "!"); }
  if (p.scene && !w.scenes.some(x => x.id === p.scene)) { p.scene = null; if (p.want === "watch" || p.act === "watch") { p.slot = -1; p.act = "stand"; p.path = []; } }
  // 照行程走
  const k = slotAt(J, hour);
  if (!p.scene && k !== p.slot && (hour * 60 + p.seed * 25) % 60 >= 0) { const late = p.seed * .5; if (k < 0 || hour >= J.day[k][0] + late || p.slot === -1) { p.slot = k; if (k < 0) { if (p.act !== "in") head(p, p.home, "in"); } else plan(w, p, J.day[k][1], J.day[k][2]); } }
  if (p.hold > 0) { p.hold -= dt; return; }
  if (p.path.length) { quirk(w, p, dt); if (p.hold > 0) return; step(p, dt * (p.act === "flee" || p.run > 0 ? 1.9 : 1) * (w.rain && p.quirk !== "shade" ? 1.25 : 1)); if (p.run > 0) p.run -= dt; if (!p.path.length) { p.act = p.want; p.wait = 0; if (p.goal?.x > p.x) p.dir = 1; } return; }
  p.wait += dt; idle(w, p, dt);
  const stay = STAY[p.act]; if (!p.scene && stay && p.wait > stay * (.6 + p.seed) && p.slot >= 0) again(w, p, J.day[p.slot]);
}
function again(w, p, [, kind, act]) {
  if (act === "haul") { p.carry = !p.carry; const l = SPOTS.cargo; const q = p.near.cargo, i = l.indexOf(q); return head(p, p.carry ? l[(i + 1) % l.length] : q, act); }
  if (act === "play") { const l = SPOTS[kind].filter(s => far(s, p) < 14); return l.length && w.r() < .9 ? dash(p, l[w.r() * l.length | 0], act) : plan(w, p, kind, act); }
  if (act === "feed" || act === "drop") say(p, act === "drop" ? "$" : "heart");
  plan(w, p, kind, act);
}
// 同一塊空地裡直接跑過去，不用繞回馬路
function dash(p, s, act) { p.path = [[s.x, s.y]]; p.gate = [s.gx, s.gy]; p.want = act; p.goal = s; p.act = "go"; p.wait = 0; }
function step(p, t) {
  let go = p.speed * t;
  while (go > 0 && p.path.length) { const [x, y] = p.path[0], dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > .01) { const s = dx - dy; if (Math.abs(s) > .01) p.dir = Math.sign(s); p.face = dx + dy > 0 ? 0 : 1; } if (d <= go) { p.x = x; p.y = y; go -= d; p.path.shift(); } else { p.x += dx / d * go; p.y += dy / d * go; go = 0; } }
}
const roll = (w, dt, every) => w.r() < dt / every;
function quirk(w, p, dt) {
  const q = p.quirk; if (p.act === "flee" || p.scene) return;
  if (q === "phone" && roll(w, dt, 9)) { p.hold = 2 + w.r() * 2; say(p, "phone", p.hold); }
  else if (q === "selfie" && roll(w, dt, 11)) { p.hold = 1.8; say(p, "flash", 1.8); }
  else if (q === "hum" && roll(w, dt, 5)) say(p, "note");
  else if (q === "sneeze" && roll(w, dt, 12)) { p.hold = .5; say(p, "sneeze", 1); }
  else if (q === "coin" && roll(w, dt, 14)) { p.hold = 1.4; say(p, w.r() < .15 ? "$" : "?", 1.4); }
  else if (["cat", "scared", "pigeon"].includes(q) && (p.cool = (p.cool ?? 0) - dt) < 0) {
    const kind = { cat: "cat", scared: "dog", pigeon: "bird" }[q], a = petsNear(w, p.x, p.y).find(a => a.kind === kind && !a.z && a.owner !== p.id && far(a, p) < 4); if (!a) return;
    p.cool = 9; if (q === "cat") { p.hold = 3; a.nap = 3; say(p, "heart", 3); } else if (q === "scared") { p.run = 3; say(p, "!", 2); } else { p.run = 1.5; a.fly = 3; say(p, "!", 1); }
  } else if (q === "greet" && roll(w, dt, 7)) { const o = w.people[(p.id * 31 + (w.t | 0)) % w.people.length], m = o.act !== "in" && far(o, p) < 12 ? o : w.people.find(o => o !== p && o.act === "go" && far(o, p) < 4); if (m) { p.hold = .9; say(p, "hi", 1.2); if (!m.bubble) say(m, "hi", 1.2); } }
}
function idle(w, p, dt) {
  if (p.act === "nap" && !p.bubble) say(p, "zzz", 3); else if (p.act === "busk" && roll(w, dt, 1.5)) say(p, "note", 1.2);
  else if (p.act === "fish" && roll(w, dt, 25)) say(p, w.r() < .6 ? "fish" : "shoe", 3); else if (p.act === "watch" && roll(w, dt, 3)) say(p, p.quirk === "nosy" ? "flash" : "?", 1);
  else if (p.act === "pose" && roll(w, dt, 1.6)) say(p, "flash", .8); else if (p.act === "chess" && roll(w, dt, 14)) say(p, w.r() < .5 ? "!" : "...", 2); else if (p.act === "pray" && roll(w, dt, 10)) say(p, "$", 2);
  else if (p.act === "trash") { if (w.truck.on && far(w.truck, p) < 7 && !p.dumped) { p.dumped = true; say(p, "heart", 2); p.slot = -1; p.path = []; head(p, p.home, "in"); } }
  if (!w.truck.on) p.dumped = false;
}
// 垃圾車：傍晚繞一圈老街，音樂一響大家就出來
const TOUR = [[4, 128], [4, 66], [35, 66], [35, 128], [66, 128], [66, 97], [128, 97], [128, 66], [97, 66], [97, 128], [66, 128], [4, 128]];
function truck(w, dt, hour) {
  const t = w.truck, on = hour >= 17.6 && hour < 19.6;
  if (on && !t.on) { Object.assign(t, { on: true, x: 4, y: 128, path: TOUR.slice(1).map(q => [...q]) }); } else if (!on) t.on = false;
  if (t.on) { let go = 4.4 * dt; while (go > 0 && t.path.length) { const [x, y] = t.path[0], d = Math.abs(x - t.x) + Math.abs(y - t.y); if (d <= go) { t.x = x; t.y = y; go -= d; t.path.shift(); } else { t.dx = Math.sign(x - t.x); t.dy = Math.sign(y - t.y); t.x += t.dx * go; t.y += t.dy * go; go = 0; } } if (!t.path.length) t.path = TOUR.map(q => [...q]); }
}
function pet(w, a, dt) {
  const roam = (r, sp) => { const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy); if (d < .1) { if (roll(w, dt, 3)) { a.tx = a.hx + (w.r() - .5) * r; a.ty = a.hy + (w.r() - .5) * r; } a.walk = false; } else { const g = Math.min(d, sp * dt); a.x += dx / d * g; a.y += dy / d * g; a.dir = Math.sign(dx - dy) || 1; a.walk = true; } };
  if (a.kind === "dog") { const p = w.people[a.owner]; a.hidden = p.act === "in"; const tx = p.x + (p.dir > 0 ? -.9 : .9) + Math.sin(w.t * 1.7 + a.seed * 9) * .5, ty = p.y + .7, dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy); if (d > 20) { a.x = tx; a.y = ty; } else if (d > .3) { const g = Math.min(d, 2.4 * dt); a.x += dx / d * g; a.y += dy / d * g; a.dir = Math.sign(dx - dy) || 1; a.walk = true; } else a.walk = false;
    // 狗突然想停下來聞，主人只能等
    if (p.path.length && !a.hidden && roll(w, dt, 13)) { p.hold = 1.8; a.sniff = 1.8; } if (a.sniff > 0) a.sniff -= dt; return; }
  if (a.kind === "cat") { if (a.nap > 0) { a.nap -= dt; a.walk = false; return; } const f = w.people.find(p => p.act === "feed" && far(p, a) < 22); if (f) { a.tx = f.x + Math.cos(a.seed * 7) * 1.3; a.ty = f.y + Math.sin(a.seed * 7) * 1.3; } roam(9, .9); if (!a.walk && roll(w, dt, 12)) a.nap = 5 + w.r() * 10; return; }
  if (a.fly > 0) { a.fly -= dt; a.z = Math.min(9, (a.z ?? 0) + dt * 9); a.x += Math.cos(a.seed * 6.28) * dt * 5; a.y += Math.sin(a.seed * 6.28) * dt * 5; if (a.fly <= 0) { a.tx = a.hx; a.ty = a.hy; } return; }
  if (a.z > 0) { a.x += (a.hx - a.x) * dt * .9; a.y += (a.hy - a.y) * dt * .9; if (Math.abs(a.x - a.hx) + Math.abs(a.y - a.hy) < 1.5) a.z = Math.max(0, a.z - dt * 5); return; }
  roam(4, .7); if (w.people[(a.seed * w.people.length) | 0].act === "play" && roll(w, dt, 9)) a.fly = 2.5;
}
export const doing = p => p.act === "in" ? p.goal === p.home || !p.goal ? "在家" : DOING.in : p.hold > 0 && p.bubble === "phone" ? DOING.phone : p.hold > 0 && p.bubble === "heart" ? DOING.pet : p.act === "go" && ["jog", "sweep", "walk", "haul", "play"].includes(p.want) ? DOING[p.want] : DOING[p.act] ?? DOING.stand;
export const feeling = p => p.mood > 62 ? "很自在" : p.mood > 42 ? "普普通通" : p.mood > 25 ? "有點不安" : "晚上不敢出門";
export const bio = p => ({ job: JOBS[p.job].name, habit: JOBS[p.job].line, quirk: QUIRKS[p.quirk] });
