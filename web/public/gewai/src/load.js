// 讀資料。瀏覽器用 fetch，Node（測試、工具）用檔案系統，讀到的東西一樣。
export async function loadRaw(read, onProgress = () => {}) {
  const man = await read("data/manifest.json"), todo = [["elements", "tags", "materials", "reactions", "interactions", "stamps", "keeper"].map(k => `data/${k}.json`), man.dimensions.map(k => `data/dimensions/${k}.json`), man.species.map(k => `data/species/${k}.json`), (man.bosses ?? []).map(k => `data/bosses/${k}.json`)];
  let done = 0; const total = todo.flat().length, one = async p => { const v = await read(p); onProgress(++done, total); return v; };
  const [base, dimensions, species, bosses] = await Promise.all(todo.map(l => Promise.all(l.map(one))));
  const [elements, tags, materials, reactions, interactions, stamps, keeper] = base;
  return { elements, tags, materials, reactions, interactions, stamps, dimensions, species, bosses, keeper };
}
