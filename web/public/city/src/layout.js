// 城市規劃：路、街區、房子、居民會去的地方。純資料，引擎、居民、畫面都讀這份
export const ROADS = [4, 35, 66, 97, 128];
export const MID = 66, EDGE = 3.4; // EDGE＝路中心到街區邊緣
export const dice = seed => () => ((seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
const near = (list, v) => list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
export const onRoad = (x, y) => ROADS.includes(x) || ROADS.includes(y);

// 走馬路從 a 到 b，回傳轉彎點（含終點）。兩點都要在路上
export function route(ax, ay, bx, by) {
  if ((ax === bx && ROADS.includes(ax)) || (ay === by && ROADS.includes(ay))) return [[bx, by]];
  const ends = (x, y) => ROADS.includes(x) && ROADS.includes(y) ? [[x, y]] : ROADS.includes(x) ? around(y).map(v => [x, v]) : around(x).map(v => [v, y]);
  let best = null, min = 1e9;
  for (const [px, py] of ends(ax, ay)) for (const [qx, qy] of ends(bx, by)) {
    const d = Math.abs(px - ax) + Math.abs(py - ay) + Math.abs(qx - px) + Math.abs(qy - py) + Math.abs(bx - qx) + Math.abs(by - qy);
    if (d < min) { min = d; best = [[px, py], [qx, py], [qx, qy], [bx, by]]; }
  }
  // 拿掉重複的點
  let x = ax, y = ay; return best.filter(([u, v]) => { const keep = u !== x || v !== y; x = u; y = v; return keep; });
}
const around = v => { const i = ROADS.findIndex(r => r >= v); return ROADS[i] === v ? [v] : i <= 0 ? [ROADS[0]] : [ROADS[i - 1], ROADS[i]]; };
export function snap(x, y) {
  const c = v => Math.round(Math.max(4, Math.min(128, v))), rx = near(ROADS, x), ry = near(ROADS, y);
  return Math.abs(x - rx) < Math.abs(y - ry) ? [rx, c(y)] : [c(x), ry];
}
export const districtAt = (x, y) => x < MID ? y < MID ? "bank" : "old" : y < MID ? "port" : "night";
// 站在這裡巡邏會顧到哪幾區：大馬路顧兩邊，小路顧一區
export function beside(x, y) {
  if (x === MID && y === MID) return [];
  if (x === MID) return y < MID ? ["bank", "port"] : ["old", "night"];
  if (y === MID) return x < MID ? ["bank", "old"] : ["port", "night"];
  return [districtAt(x, y)];
}

// ---- 街區：每區 2×2 塊，每塊 3×3 個位子。字母＝蓋什麼 ----
const PLAN = {
  // 金融區
  "0,0": ["TGT", "GtG", "TtT"], "1,0": ["TtT", "tGt", "TtC"], "0,1": ["tTC", "TPt", "CtT"], "1,1": ["TtT", "tPP", "TPQ"],
  // 港口區
  "2,0": ["BBB", "BKB", "WBB"], "3,0": ["~~~", "D~~", "D~~"], "2,1": ["WWC", "FFF", "WWW"], "3,1": ["D~~", "D~~", "WDD"],
  // 老城區
  "0,2": ["hhh", "hPh", "PPh"], "1,2": ["hMh", "hph", "hhc"], "0,3": ["hhh", "hph", "chh"], "1,3": ["SSh", "YYh", "YYc"],
  // 夜市區
  "2,2": ["sss", "sss", "ccc"], "3,2": ["chc", "hsh", "chc"], "2,3": ["hch", "csc", "hch"], "3,3": ["PRP", "RRP", "PPs"],
};
const OPEN = "GPpYQsDFRKM";
export const LOTS = [];
{
  const r = dice(4242);
  for (const key in PLAN) {
    const [i, j] = key.split(",").map(Number), x0 = ROADS[i] + EDGE, y0 = ROADS[j] + EDGE, w = (31 - EDGE * 2) / 3;
    PLAN[key].forEach((row, b) => [...row].forEach((type, a) => LOTS.push({ id: LOTS.length, type, block: key, at: districtAt(x0 + 1, y0 + 1), a, b, x: x0 + a * w + .35, y: y0 + b * w + .35, w: w - .7, d: w - .7, seed: r() * 1e9 | 0, h: r() })));
  }
}
const lotsOf = t => LOTS.filter(l => t.includes(l.type));
const mid = l => [l.x + l.w / 2, l.y + l.d / 2];
// 一個地點要從哪一段路走進去
function gate(x, y) { const [gx, gy] = snap(x, y); return [gx, gy]; }
export const SPOTS = {};
function spot(kind, x, y, more) { const [gx, gy] = gate(x, y), p = { kind, x, y, gx, gy, at: districtAt(x, y), ...more }; (SPOTS[kind] ??= []).push(p); return p; }
{
  const r = dice(99);
  // 門：房子靠最近那條路的一側
  for (const l of lotsOf("hTtCcWSM")) { if (l.a === 1 && l.b === 1) continue; const [cx, cy] = mid(l), [gx, gy] = gate(cx, cy), dx = Math.sign(gx - cx), dy = Math.sign(gy - cy), side = ROADS.includes(gx) && gx !== Math.round(cx);
    const x = side ? cx + dx * (l.w / 2 + .3) : cx, y = side ? cy : cy + dy * (l.d / 2 + .3);
    spot({ h: "home", T: "office", t: "office", C: "cafe", c: "shop", W: "depot", S: "school", M: "temple" }[l.type], x, y, { lot: l.id, inside: l.type !== "M" }); }
  for (const l of lotsOf("Tt").slice(0, 8)) spot("home", ...(() => { const g = SPOTS.office.find(o => o.lot === l.id) ?? SPOTS.office[0]; return [g.x + .4, g.y + .4]; })(), { lot: l.id, inside: true });
  for (const l of lotsOf("PpGQ")) for (let i = 0; i < 4; i++) spot("park", l.x + 1 + r() * (l.w - 2), l.y + 1 + r() * (l.d - 2));
  for (const l of lotsOf("PpG")) spot("bench", l.x + 1, l.y + l.d - 1.2, { lot: l.id });
  for (const l of lotsOf("P").slice(-6)) spot("chess", l.x + l.w / 2, l.y + l.d / 2);
  const dance = LOTS.filter(l => l.block === "0,2" && l.type === "P"); for (let i = 0; i < 16; i++) { const l = dance[1]; spot("dance", l.x + .8 + i % 4 * 1.7 - (i > 11 ? 6 : 0) * 0, l.y + .8 + (i >> 2) * 1.6); }
  for (const l of lotsOf("Y")) for (let i = 0; i < 4; i++) spot("yard", l.x + 1 + r() * (l.w - 2), l.y + 1 + r() * (l.d - 2));
  for (const l of lotsOf("s")) { spot("stall", l.x + l.w / 2 - .5, l.y + 2.4, { lot: l.id }); for (let i = 0; i < 4; i++) spot("queue", l.x + l.w / 2 + 1.3 + i * .1, l.y + 4.4 + i * .75, { lot: l.id }); }
  for (const l of lotsOf("D")) { const e = l.x + l.w + (l.block === "3,1" && l.b === 2 ? 0 : 0); spot("pier", Math.min(e - .4, 126), l.y + 2, { lot: l.id }); spot("pier", Math.min(e - .4, 126), l.y + 5, { lot: l.id }); spot("cargo", l.x + 2, l.y + 3.5, { lot: l.id }); }
  for (const l of lotsOf("BKF")) spot("cargo", l.x + .4, l.y + l.d - .4, { lot: l.id });
  for (const l of lotsOf("Q")) spot("hq", l.x + l.w / 2, l.y + l.d + .4);
}
export const isOpen = l => OPEN.includes(l.type);
