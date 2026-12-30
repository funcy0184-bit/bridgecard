// 把 data/ 底下的 JSON 整理成引擎跑得快的樣子。這裡不碰畫面，Node 也能跑。
export const STATE = { empty: 0, solid: 1, powder: 2, liquid: 3, gas: 4 };

export function buildDB(raw) {
  const db = { elements: raw.elements, tags: raw.tags, interactions: raw.interactions, stamps: raw.stamps, reactions: raw.reactions, dims: {}, species: {}, bosses: {}, mats: raw.materials, matId: {} };
  const n = raw.materials.length, id = db.matId;
  raw.materials.forEach((m, i) => { id[m.id] = i; });
  const num = f => Float32Array.from({ length: n }, (_, i) => f(raw.materials[i]));
  const M = db.M = {
    n, state: Uint8Array.from(raw.materials, m => STATE[m.state]), dens: num(m => m.density ?? 1), spread: num(m => m.spread ?? 0), visc: num(m => m.viscosity ?? 0),
    fric: num(m => m.friction ?? 0.8), bounce: num(m => m.bounce ?? 0), evap: num(m => m.evap ?? 0), light: num(m => m.light ?? 0), food: num(m => m.food ?? 0),
    life0: num(m => m.life?.[0] ?? 0), life1: num(m => m.life?.[1] ?? 0), decay: Uint8Array.from(raw.materials, m => id[m.decay] ?? 0), eaten: Uint8Array.from(raw.materials, m => id[m.eatenTo] ?? 0),
    // 擋不擋得住生物：實心又不能穿過、或是堆起來的粉末
    block: Uint8Array.from(raw.materials, m => +((m.state === "solid" && !m.passable) || m.state === "powder")),
    react: raw.materials.map(() => null), grow: raw.materials.map(m => m.grow?.map(g => ({ ...g, on: id[g.on], to: id[g.to], near: g.near ? id[g.near] : 0 })) ?? null),
  };
  raw.reactions.forEach((r, index) => {
    const a = id[r.a], b = id[r.b];
    (M.react[a] ??= [])[b] = { a: id[r.toA], b: id[r.toB], p: r.p, index };
    if (a !== b) (M.react[b] ??= [])[a] = { a: id[r.toB], b: id[r.toA], p: r.p, index };
  });
  for (const d of [...raw.dimensions].sort((a, b) => a.order - b.order)) db.dims[d.id] = d;
  for (const s of raw.species) addSpecies(db, s);
  // 守關的大傢伙：身體固定不受地形和重力影響，位置由 boss.js 決定；不進圖鑑
  for (const b of [...raw.bosses ?? []].sort((p, q) => p.order - q.order)) db.bosses[b.id] = compile(db, { kind: "creature", rarity: 5, ...b, boss: true, body: { mass: 60, gravity: 0, phase: true }, move: { type: "float", speed: 0, jump: 0 } });
  // 玩家的分身：真的會走路，但不參加生態
  if (raw.keeper) db.keeper = compile(db, { kind: "creature", ...raw.keeper, boss: true, keeper: true, body: { mass: 2, density: 1, bounce: 0, friction: 0.9, gravity: 1 }, move: { type: "walk", speed: 88, jump: 230 } });
  return db;
}

// 生物資料補上預設值。外面貼進來的 JSON 也是走這條路，走之前要先過 validate.js
export const addSpecies = (db, spec) => db.species[spec.id] = compile(db, spec);
export function compile(db, spec) {
  const s = { rarity: 1, tags: [], diet: [], fear: [], aura: [], brain: [], onPet: [], lines: {}, text: "", ...spec };
  s.body = { mass: 1, density: 1, bounce: 0.2, friction: 0.8, gravity: 1, phase: false, ...spec.body };
  s.move = { type: "still", speed: 0, jump: 0, ...spec.move };
  s.voice = { wave: "square", base: 440, shape: [0], speed: 0.08, ...spec.voice };
  s.box = bounds(s.sprite.frames[0]);
  s.dietCells = new Set(s.diet.filter(d => d.startsWith("cell:")).map(d => db.matId[d.slice(5)]).filter(v => v !== undefined));
  s.dietEnts = s.diet.filter(d => !d.startsWith("cell:"));
  return s;
}

function bounds(rows) {
  let x0 = 999, x1 = -1, y0 = 999, y1 = -1;
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== ".") { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// 選擇器：生物、物件、規則都用同一套寫法
export function matches(sel, sp, self) {
  if (sel === "any") return true;
  if (sel === "self") return self ? sp.id === self.id : false;
  const i = sel.indexOf(":"), k = sel.slice(0, i), v = sel.slice(i + 1);
  return k === "id" ? sp.id === v : k === "tag" ? sp.tags.includes(v) : k === "elem" ? sp.elements.includes(v) : k === "kind" ? sp.kind === v : false;
}
