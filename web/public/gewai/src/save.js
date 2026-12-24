// 存檔 gewai.save.v1。讀進來的一律先洗過：壞掉、過期、被改過的欄位換成預設值，不能讓遊戲開不起來。
const KEY = "gewai.save.v1", obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {}, list = v => Array.isArray(v) ? v : [], num = (v, a, b, d) => Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
export const STEPS = 6;
export const fresh = () => ({ v: 1, mode: "player", step: 1, dex: [], rules: [], counters: {}, owned: [], next: 1, dims: ["ingrid"], mats: [], parts: [], bag: [], flown: 0, fog: {}, clock: 96 });
export function clean(raw, db) {
  const s = obj(raw), f = fresh(); if (s.v !== 1) return f; const ids = new Set(), step = s.step === "done" ? "done" : Math.round(num(s.step, 1, STEPS, 1));
  const owned = list(s.owned).filter(o => db.species[o?.id] && db.species[o.id].kind !== "object" && Number.isInteger(o.n) && !ids.has(o.n) && ids.add(o.n)).slice(0, 60).map(o => ({ n: o.n, id: o.id, name: typeof o.name === "string" ? [...o.name].slice(0, 10).join("") : "", hue: num(o.hue, 0, 360, 0), shiny: !!o.shiny, party: !!o.party, xp: num(o.xp, 0, 1e6, 0), made: num(o.made, 0, 3, 0), hunger: num(o.hunger, 0, 100, 80), energy: num(o.energy, 0, 100, 80), mood: num(o.mood, 0, 100, 70) }));
  let k = 0; for (const o of owned) if (o.party && ++k > 3) o.party = false;
  const dims = list(s.dims).filter(d => db.dims[d]); if (!dims.includes("ingrid")) dims.unshift("ingrid");
  return { v: 1, mode: s.mode === "dev" ? "dev" : "player", step, dex: list(s.dex).filter(i => db.species[i]), rules: list(s.rules).filter(r => typeof r === "string").slice(0, 2000), counters: Object.fromEntries(Object.entries(obj(s.counters)).filter(([, v]) => Number.isFinite(v)).slice(0, 20)), owned, next: Math.max(0, ...owned.map(o => o.n)) + 1, dims, mats: list(s.mats).filter(m => db.matId[m] !== undefined), bag: list(s.bag).filter(i => db.species[i]?.kind === "object").slice(0, 6), parts: [...new Set(list(s.parts))].filter(p => db.bosses[p]), flown: num(s.flown, 0, 1e6, 0), fog: Object.fromEntries(Object.entries(obj(s.fog)).filter(([d, v]) => db.dims[d] && typeof v === "string")), clock: num(s.clock, 0, 1e9, 96) };
}
export const load = db => { try { return clean(JSON.parse(localStorage.getItem(KEY)), db); } catch { return fresh(); } };
export const write = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };
