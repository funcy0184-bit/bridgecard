// 斷界之拳 V2｜平衡量測：無頭 AI 循環賽（10 角色兩兩對打、左右互換）
// 用法：node web/scripts/break-balance-sim.mjs [每場秒數=60] [種子數=1] [只看某角色|-] [額外載入的 .js]
//   例：node web/scripts/break-balance-sim.mjs 90 2          → 全部 180 場、約 1 分鐘
//       SEED0=11 node web/scripts/break-balance-sim.mjs 90 2 → 換一組種子驗證（避免調到只對某組種子有效）
// 注意：這是 AI 對 AI 的數據，代表「招式組合的強度」，不等於真人手感；手感仍以製作人實測為準。

import { readFileSync } from "node:fs"; import vm from "node:vm";
const R = new URL('../public/break-v2/', import.meta.url).pathname;
const read = p => readFileSync(R + p, 'utf8');
const html = read('index.html');
const FILES = [...html.matchAll(/src="src\/([A-Za-z0-9]+)\.js"/g)].map(m => m[1]).filter(f => !['selectScreen','studio'].includes(f));
const EXTRA = process.argv[5] || null;
const tuning = JSON.parse(read('config/tuning.json'));
function seeded(seed){ let s=seed>>>0; const M=Object.create(Math); M.random=()=>((s=(s*1664525+1013904223)>>>0)/4294967296); return M; }
function boot(seed){
  const nop = new Proxy(function(){}, { get:(t,k)=>k==='canvas'?{}:(k===Symbol.toPrimitive?()=>0:nop), apply:()=>nop, set:()=>true });
  const el = () => ({ hidden:true, style:{}, classList:{add(){},remove(){},toggle(){},contains(){return false}}, addEventListener(){}, appendChild(){}, getContext:()=>nop, focus(){}, querySelector:()=>null, querySelectorAll:()=>[], setAttribute(){}, getBoundingClientRect:()=>({left:0,top:0,width:1280,height:720}) });
  const document = { querySelector:s=>s==='#game'?el():null, querySelectorAll:()=>[], getElementById:()=>null, createElement:()=>el(), activeElement:null, addEventListener(){}, body:el() };
  const ctx = vm.createContext({ console:{error(){},log(){},warn(){}}, performance:{now:()=>0}, Math:seeded(seed), document, setTimeout:()=>0, clearTimeout(){}, requestAnimationFrame:()=>0, location:{search:'',hash:'',href:'http://x/'}, fetch:()=>new Promise(()=>{}), addEventListener(){}, removeEventListener(){}, localStorage:{getItem:()=>null,setItem(){}}, navigator:{userAgent:'node'}, innerWidth:1280, innerHeight:720 });
  ctx.window = ctx;
  for (const f of FILES) vm.runInContext(read(`src/${f}.js`), ctx, { filename: f });
  if (EXTRA) vm.runInContext(readFileSync(EXTRA,'utf8'), ctx, { filename: 'extra' });
  const g = new (vm.runInContext('Game', ctx))(JSON.parse(JSON.stringify(tuning)));
  return { g, ctx };
}
const ARCH = ['OVERCHARGE','SUMMONER','EARTH','PRISM','ANCHOR','NITRO','WORMHOLE','POLARITY','COLOSSUS','STASIS'];
const SEC = +(process.argv[2]||60), SEEDS = +(process.argv[3]||1), ONLY = process.argv[4] && process.argv[4] !== '-' ? process.argv[4] : null;
const stat = Object.fromEntries(ARCH.map(a=>[a,{w:0,l:0,d:0,dmg:0,taken:0,cells:0,n:0,ko:0}]));
const t0 = Date.now(); const FS = {ex:0,ch:0,tanks:0};
const S0 = +(process.env.SEED0||1); for (let s=S0; s<S0+SEEDS; s++) for (const A of ARCH) for (const B of ARCH) {
  if (A===B) continue; if (ONLY && A!==ONLY && B!==ONLY) continue;
  const { g } = boot(s*97 + ARCH.indexOf(A)*13 + ARCH.indexOf(B));
  g.startMatch({ mode:'watch', p1Archetype:A, p2Archetype:B, aiDifficulty:'hard' });
  const cnt = () => g.world.mat.reduce((n,v)=>n+(v?1:0),0); const c0 = cnt();
  const [a,b] = g.fighters; const hp0 = [a.hp,b.hp];
  let dealt=[0,0]; const last=[a.hp,b.hp];
  for (let i=0; i<SEC*60; i++) {
    g.tick(1/60);
    for (const k of [0,1]) { const f=g.fighters[k]; if (f.hp < last[k]) dealt[1-k] += last[k]-f.hp; last[k]=f.hp; }
    if (g.mode==='ko' || g.winner) break;
  }
  const destroyed = c0 - cnt(); if (g.odFeel) { FS.ex += g.odFeel.stats.explosions; FS.ch += g.odFeel.stats.chained; FS.tanks = g.odFeel.tanks.length; }
  let win = g.winner ? g.fighters.indexOf(g.winner) : (a.hp/hp0[0] > b.hp/hp0[1] + 0.02 ? 0 : b.hp/hp0[1] > a.hp/hp0[0] + 0.02 ? 1 : -1);
  const ko = !!g.winner;
  for (const [k,X] of [[0,A],[1,B]]) { const S=stat[X]; S.n++; S.dmg+=dealt[k]; S.taken+=dealt[1-k]; S.cells+=destroyed/2; if(win===k){S.w++; if(ko)S.ko++;} else if(win===1-k)S.l++; else S.d++; }
}
const rows = ARCH.filter(a=>stat[a].n).map(a=>{const S=stat[a]; return {arch:a, win:(S.w/S.n*100).toFixed(0)+'%', w:S.w,l:S.l,d:S.d, ko:S.ko, dmg:(S.dmg/S.n).toFixed(0), taken:(S.taken/S.n).toFixed(0), cells:(S.cells/S.n).toFixed(0)};}).sort((x,y)=>parseFloat(y.win)-parseFloat(x.win));
console.table(rows); console.log('feel', JSON.stringify(FS)); console.log('sec', ((Date.now()-t0)/1000).toFixed(1));
