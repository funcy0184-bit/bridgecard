// 舊版資料搬家：倒頭界收掉、十元素併成五個。玩家自己造的格靈不能因為改版就不見。
const EL = { frost: "water", earth: "plant", machine: "volt", meme: "spirit", void: "spirit" }, TAG = { machine: "machine", meme: "meme", void: "odd", frost: "cold" };
export function migrate(s) { // 回傳有沒有改到
  if (!s || typeof s !== "object") return false; const before = JSON.stringify(s), h = s.home;
  if (h?.dim === "flipside") { const sky = h.biomes?.length && h.biomes.every(b => b === "rootgarden"); h.dim = sky ? "jellydream" : "midnight"; h.biomes = [sky ? "skycanopy" : "oldalley"]; } if (s.discover?.dim === "flipside") s.discover.dim = h?.dim ?? "midnight";
  if (Array.isArray(s.elements) && s.elements.some(e => EL[e])) { s.tags = Array.isArray(s.tags) ? s.tags : []; for (const e of s.elements) if (TAG[e] && !s.tags.includes(TAG[e])) s.tags.push(TAG[e]); s.elements = [...new Set(s.elements.map(e => EL[e] ?? e))]; }
  const t = JSON.stringify(s).replace(/elem:(frost|earth|machine|meme|void)/g, (_, e) => TAG[e] ? `tag:${TAG[e]}` : `elem:${EL[e]}`); if (t !== before) Object.assign(s, JSON.parse(t)); return t !== before;
}
