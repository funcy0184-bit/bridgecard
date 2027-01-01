// 《裂地亂鬥》戰鬥核心驗收：四顆鍵的點按／長按、搖桿決定招式與擊飛方向、操作輔助、術式相剋、地形破壞、放開不卡死
//   用法：node test/rift-sim.mjs
const root = new URL("../public/rift/src", import.meta.url).href;
const { CONFIG: C } = await import(root + "/config.js");
const { Sim } = await import(root + "/sim.js");
const { AI } = await import(root + "/ai.js");
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };
const dt = C.STEP;
// 跑 sec 秒；cmd(t) 回傳 p0 的指令，p1 預設不動
function run(s, sec, cmd0 = () => ({}), cmd1 = () => ({})) {
  const evs = [];
  for (let t = 0; t < sec - 1e-9; t += dt) { s.step([cmd0(t), cmd1(t)]); evs.push(...s.events.map(e => ({ ...e, t }))); s.events.length = 0; }
  return evs;
}
// 擺好位置：p0 在 x0、p1 在 x0+gap，站在主地板上
function setup({ x0 = 440, gap = 34, p0 = "fire", p1 = "ice", d1 = 0 } = {}) {
  const s = new Sim({ p0, p1, seed: 7 }); const [a, b] = s.f;
  a.x = x0; b.x = x0 + gap; b.dmg = d1; s.settle(a); s.settle(b); a.face = 1; b.face = -1;
  return s;
}
const tapAt = (b, ...ts) => t => ({ [b]: ts.some(s => t >= s && t < s + 0.05) });

console.log("攻：點按＝連擊（按下當幀出招）、自動接連段、長按＝蓄力重擊");
{
  const s = setup(); s.step([{ atk: true }, {}]);
  ok(s.f[0].state === "attack" && s.f[0].move === "jab1", "按下攻的同一步就出拳（不用等放開，手機不延遲）");
  s.events.length = 0;
  const evs = run(s, 1.2, tapAt("atk", 0.1, 0.22));
  const moves = [ "jab1", ...evs.filter(e => e.type === "swing" && e.i === 0).map(e => e.move)];
  ok(moves.join(">") === "jab1>jab2>jab3", `連點三下自動接成三段連擊（${moves.join(">")}）`);
  ok(evs.filter(e => e.type === "hit" && e.i === 0).length === 3, "三下都打中（近距離吸附＋連段硬直接得上）");
  ok(evs.some(e => e.type === "chaseReady" && e.i === 0), "第三下把人打飛 → 出現追擊機會");
}
{
  const s = setup(); const evs = run(s, 1.8, t => ({ atk: t < 1.3 }));
  const h = evs.find(e => e.type === "heavy");
  ok(evs.some(e => e.type === "charge") && evs.some(e => e.type === "chargeFull"), "按住攻：進入蓄力，蓄滿有提示");
  ok(h && h.k === 1, `放開＝蓄滿重擊（蓄力比例 ${h?.k}）`);
  const big = evs.find(e => e.type === "hit" && e.move === "heavy");
  const s2 = setup(); const evs2 = run(s2, 1, t => ({ atk: t < 0.25 }));
  const small = evs2.find(e => e.type === "hit" && e.move === "heavy");
  ok(big && small && big.dmg > small.dmg * 1.6 && big.sp > small.sp, `蓄越久越痛越遠（滿蓄 ${big?.dmg.toFixed(1)}% vs 短蓄 ${small?.dmg.toFixed(1)}%）`);
}

console.log("搖桿方向＋攻＝招式與擊飛方向");
for (const [name, stick, want] of [["往前", { x: 1 }, b => b.vx > 0 && Math.abs(b.vy) < b.vx], ["往後", { x: -1 }, b => b.vx < 0], ["往上", { y: -0.5, x: 0.01 }, b => -b.vy > Math.abs(b.vx) * 1.5]]) {
  const s = setup({ d1: 60 }); let seen = null;
  run(s, 1.4, t => ({ atk: t < 0.6, ...(t > 0.3 ? stick : {}) }));
  const s2 = setup({ d1: 60 });
  run(s2, 0.62, t => ({ atk: t < 0.6, ...(t > 0.3 ? stick : {}) }));
  for (let i = 0; i < 12 && !seen; i++) { s2.step([{ ...stick }, {}]); if (s2.f[1].state === "launched") seen = { vx: s2.f[1].vx, vy: s2.f[1].vy }; }
  ok(seen && want(seen), `重擊放開時搖桿${name} → 往${name}打飛（vx ${seen?.vx.toFixed(0)}, vy ${seen?.vy.toFixed(0)}）`);
}
{
  const s = setup(); s.step([{ atk: true, y: -1 }, {}]);
  ok(s.f[0].move === "upper", "上＋攻＝上勾拳");
  const s2 = setup(); s2.step([{ atk: true, y: 1 }, {}]);
  ok(s2.f[0].move === "sweep", "下＋攻（地上）＝掃腿");
  const s3 = setup(); s3.f[0].y -= 120; s3.f[0].ground = false; s3.f[0].state = "air"; s3.step([{ atk: true, y: 1 }, {}]);
  ok(s3.f[0].move === "stomp", "下＋攻（空中）＝下踩");
  const evs = run(s3, 1.5, () => ({ y: 1 }));
  ok(evs.filter(e => e.type === "quake").length === 1, "下踩落地只震一次（不會一路往下挖）");
  ok(evs.some(e => e.type === "tile"), "下踩震碎地板");
}

console.log("操作輔助：自動面向、吸附、追擊、跳躍、衝刺");
{
  const s = setup({ gap: 70 }); const x = s.f[0].x;
  const evs = run(s, 0.3, tapAt("atk", 0));
  ok(s.f[0].x > x + 25 && evs.some(e => e.type === "hit" && e.i === 0), `對手在 70px：出拳時自動滑過去打中（滑了 ${(s.f[0].x - x).toFixed(0)}px）`);
  const s2 = setup({ gap: 160 }); const x2 = s2.f[0].x; run(s2, 0.3, tapAt("atk", 0));
  ok(Math.abs(s2.f[0].x - x2) < 2, "太遠（160px）不吸附：不會自動衝過去（不是自動戰鬥）");
  const s3 = setup({ gap: -60 }); run(s3, 0.05);
  ok(s3.f[0].face === -1, "對手跑到背後：自動轉身面向");
}
{
  const s = setup({ d1: 80 });
  const evs = run(s, 0.75, tapAt("atk", 0, 0.1, 0.22));
  ok(s.f[0].chaseT > 0, "被打飛後出現追擊窗");
  const evs2 = run(s, 0.3, tapAt("atk", 0.02));
  const ch = evs2.find(e => e.type === "chase");
  ok(ch && Math.hypot(ch.x1 - ch.x0, ch.y1 - ch.y0) > 40 && evs2.some(e => e.type === "hit" && e.chase), `再按攻＝高速追擊（瞬間追 ${ch ? Math.hypot(ch.x1 - ch.x0, ch.y1 - ch.y0).toFixed(0) : 0}px 再打一下）`);
}
{
  const s = setup({ gap: 300 }); run(s, 0.05, () => ({ y: -1 }));
  ok(s.f[0].vy < 0 && !s.f[0].ground, "搖桿往上推＝跳");
  run(s, 0.1, () => ({ y: -1 }));
  const vy = s.f[0].vy; run(s, 0.1, () => ({}));
  run(s, 0.05, () => ({ y: -1 }));
  ok(s.f[0].vy < vy, "放回中間再推上＝二段跳（按著不放不會連跳）");
  const s2 = setup({ gap: 300 }); const evs = run(s2, 0.4, t => ({ x: t < 0.05 || (t > 0.1 && t < 0.3) ? 1 : 0 }));
  ok(evs.some(e => e.type === "dash"), "同方向快速推兩下＝衝刺");
  const s3 = setup({ gap: 300 }); const evs3 = run(s3, 0.8, () => ({ x: 1 }));
  ok(!evs3.some(e => e.type === "dash") && s3.f[0].state === "run", "一直推著只是跑步（不會誤觸衝刺）");
}

console.log("防：點按＝彈反、長按＝格擋");
{
  const s = setup(); s.f[1].face = -1;
  // p1 出拳的同時 p0 點防：彈反成功
  const evs = run(s, 0.6, tapAt("def", 0.0), t => ({ atk: t >= 0.02 && t < 0.07 }));
  ok(evs.some(e => e.type === "parry" && e.i === 0), "對手出拳時點防＝彈反成功");
  ok(s.f[0].dmg === 0 && evs.some(e => e.type === "hit") === false, "彈反成功：自己不受傷");
  ok(s.f[0].qi >= C.defend.parryQi, `彈反回氣 +${C.defend.parryQi}`);
  const s2 = setup(); s2.f[1].face = -1;
  const e2 = run(s2, 0.2, tapAt("def", 0.0), t => ({ atk: t >= 0.02 && t < 0.07 }));
  ok(e2.some(e => e.type === "parry") && s2.f[1].state === "stun", "彈反成功：出拳的對手被震暈（可以反打）");
  const s3 = setup(); s3.f[1].face = -1;
  const e3 = run(s3, 0.5, tapAt("def", 0.0), t => ({ atk: t >= 0.3 && t < 0.35 }));
  ok(!e3.some(e => e.type === "parry") && e3.some(e => e.type === "hit" && e.to === 0), "太早按防（彈反窗過了才被打）＝沒彈到、照樣挨打");
}
{
  const s = setup(); s.f[1].face = -1;
  run(s, 0.25, t => ({ def: true }), t => ({ atk: t > 0.22 && t < 0.25 }));
  ok(s.f[0].state === "guard", "按住防超過彈反窗＝持續格擋");
  const g = s.f[0].guard; run(s, 0.4, () => ({ def: true }), tapAt("atk", 0));
  ok(s.f[0].dmg > 0 && s.f[0].dmg < 1.5 && s.f[0].guard < g, `格擋：只吃一點點傷害（${s.f[0].dmg.toFixed(1)}%）、格擋值下降`);
  s.f[0].guard = 5; const evs = run(s, 0.5, () => ({ def: true }), tapAt("atk", 0.2));
  ok(evs.some(e => e.type === "guardBreak") && s.f[0].state === "stun", "格擋值見底＝破防暈眩");
}

console.log("術：點按＝術式、長按＝強化；屬性相剋（焰剋霜、霜剋雷、雷剋焰）");
{
  const s = setup({ gap: 300 }); const m = s.f[0].mana;
  const evs = run(s, 0.3, tapAt("tec", 0));
  ok(evs.some(e => e.type === "cast" && e.kind === "shot") && s.shots.length === 1, "點術＝放出火球");
  ok(s.f[0].mana < m - C.tech.cost + 3, `花術力 ${C.tech.cost}`);
  const s2 = setup({ gap: 300 }); s2.f[0].mana = 100;
  const evs2 = run(s2, 1.0, t => ({ tec: t < 0.75 }));
  ok(evs2.some(e => e.type === "techReady") && evs2.some(e => e.type === "cast" && e.kind === "plus"), "長按術＝強化術式（大火球）");
  const s3 = setup({ gap: 300 }); s3.f[0].mana = 5;
  const evs3 = run(s3, 0.3, tapAt("tec", 0));
  ok(evs3.some(e => e.type === "deny" && e.what === "mana") && s3.shots.length === 0, "術力不足：不放術、發出提示");
}
{
  const s = setup({ gap: 200, p0: "fire", p1: "ice" }); s.f[0].mana = 100;
  const evs = run(s, 1, tapAt("tec", 0));
  const h = evs.find(e => e.type === "hit" && e.el === "fire");
  ok(h && h.counter && evs.some(e => e.type === "counter"), "焰打霜＝剋！");
  ok(h && Math.abs(h.dmg - C.tech.elements.fire.shot.dmg * C.tech.counterMul) < .01, `相剋傷害 ×${C.tech.counterMul}（${h?.dmg.toFixed(1)}%）`);
  const s2 = setup({ gap: 200, p0: "fire", p1: "volt" }); const h2 = run(s2, 1, tapAt("tec", 0)).find(e => e.type === "hit");
  ok(h2 && !h2.counter, "焰打雷：沒有相剋（雷剋焰）");
}
{
  const s = setup({ gap: 300, p0: "fire", p1: "ice" });
  const evs = run(s, 1, tapAt("tec", 0), tapAt("tec", 0));
  const cl = evs.find(e => e.type === "clash");
  ok(cl && cl.win === "fire", "火球對冰刺正面相撞：焰剋霜，火球穿過去");
}
{
  const s = setup({ gap: 220, p0: "ice", p1: "fire" }); s.f[0].mana = 100;
  const evs = run(s, 1, t => ({ tec: t < 0.75 }));
  ok(evs.some(e => e.type === "iceWall" && e.placed > 0), "霜・強化：長出冰牆（新的可破壞地形）");
  const s2 = setup({ gap: 200, p0: "volt", p1: "fire" });
  const evs2 = run(s2, 0.4, tapAt("tec", 0));
  ok(evs2.some(e => e.type === "bolt") && s2.f[0].x > 540, "雷・術式：閃身突進");
}

console.log("氣：點按＝爆氣（被連段時可脫身）、長按＝蓄積術力");
{
  const s = setup(); s.f[0].qi = 50;
  const evs = run(s, 0.4, tapAt("qi", 0));
  ok(evs.some(e => e.type === "burst") && s.f[0].qi === 50 - C.qi.burstCost, `點氣＝爆氣，花 ${C.qi.burstCost} 氣`);
  ok(evs.some(e => e.type === "hit" && e.i === 0), "爆氣把貼身的對手震開");
  const s2 = setup(); s2.f[0].qi = 10;
  ok(run(s2, 0.3, tapAt("qi", 0)).some(e => e.type === "deny" && e.what === "qi"), "氣不足：不爆氣、發出提示");
  const s3 = setup(); s3.f[1].qi = 60; s3.f[1].face = -1;
  const evs3 = run(s3, 0.6, tapAt("atk", 0, 0.1), tapAt("qi", 0.14));
  ok(evs3.some(e => e.type === "burst" && e.i === 1 && e.breaker), "被連段中點氣＝爆氣脫身");
  const s4 = setup({ gap: 300 }); s4.f[0].mana = 10;
  run(s4, 1.2, () => ({ qi: true }));
  ok(s4.f[0].state === "gather" && s4.f[0].mana > 10 + 40, `長按氣＝聚氣，術力回得很快（1.2 秒回到 ${s4.f[0].mana.toFixed(0)}）`);
}

console.log("終極術式：氣滿後，術鍵進入特殊狀態，長按觸發");
for (const el of ["fire", "ice", "volt"]) {
  const s = setup({ gap: 200, p0: el, p1: el === "fire" ? "volt" : "fire" }); s.f[0].qi = 100;
  ok(s.f[0].ultReady(), `${el}：氣滿＝終極解鎖`);
  const evs = run(s, 3.5, t => ({ tec: t < 0.8 }));
  ok(evs.some(e => e.type === "ult" && e.i === 0) && s.f[0].qi < 100 && evs.some(e => e.type === "hit" && e.i === 0), `${el}：長按術放出終極（${evs.find(e => e.type === "ult")?.name}）並命中`);
}
{
  const s = setup({ gap: 300 }); s.f[0].qi = 100; s.f[0].mana = 100;
  const evs = run(s, 0.4, tapAt("tec", 0));
  ok(!evs.some(e => e.type === "ult") && s.f[0].qi === 100, "氣滿時點一下術：還是普通術式（不會誤放終極）");
}

console.log("地形破壞、物理碰撞、KO");
{
  const s = setup({ gap: 300 }); s.f[0].mana = 100;
  const n0 = s.terrain.broken;
  run(s, 1.4, t => ({ tec: t < 0.75, y: t > 0.3 ? 1 : 0, x: t > 0.3 ? 0.01 : 0 }));
  ok(s.terrain.broken > n0 + 3, `大火球往下轟：炸碎 ${s.terrain.broken - n0} 格地板`);
  s.f[0].x = 160; s.settle(s.f[0]);                                   // 人先走開（有人站著的格子會等人離開才長）
  const holes = []; for (let i = 0; i < s.terrain.t.length; i++) if (!s.terrain.t[i] && s.terrain.orig[i]) holes.push(i);
  run(s, C.tiles.regrow + 1);
  ok(holes.length > 0 && holes.every(i => s.terrain.t[i]), `${C.tiles.regrow} 秒後地板長回來`);
}
{
  const s = setup({ x0: 560, gap: 30, d1: 60 });
  for (let cy = 12; cy <= 17; cy++) s.terrain.place(34, cy, 2, 0);  // 右邊 680px 處放一面石牆（重擊本身碰不到，要飛過去撞）
  s.f[1].x = 590; const evs = run(s, 1.4, t => ({ atk: t < 1.0, x: t > 0.5 ? 0.01 : 0 }));
  ok(evs.some(e => e.type === "crash" && e.i === 1), "被高速打飛撞上牆＝撞擊（地形受損、自己多吃傷害）");
}
{
  const s = setup({ x0: 780, d1: 180 }); const evs = run(s, 3, t => ({ atk: t < 1.1 }));
  ok(evs.some(e => e.type === "ko" && e.i === 1) && s.f[1].stocks === C.STOCKS - 1, "打出場外＝KO，少一條命");
  ok(evs.some(e => e.type === "respawn") && s.f[1].dmg === 0, "KO 後重生、損傷歸零");
  s.f[1].stocks = 1; s.f[1].x = 1200; s.step([{}, {}]);
  ok(s.over === 0, "最後一條命被打掉＝比賽結束");
}

console.log("放開不卡死（對應手機 pointercancel：所有鍵與搖桿同時變回沒按）");
for (const [name, cmd, st] of [["蓄力", { atk: true }, "charge"], ["格擋", { def: true }, "guard"], ["聚氣", { qi: true }, "gather"], ["術式蓄力", { tec: true }, "techCharge"], ["跑步", { x: 1 }, "run"]]) {
  const s = setup({ gap: 400 }); s.f[0].mana = 100;
  run(s, 0.4, () => cmd);
  const was = s.f[0].state;
  run(s, 0.8, () => ({}));
  ok(was === st && ["idle", "run"].includes(s.f[0].state) && Math.abs(s.f[0].vx) < 5, `${name}中突然全部放開 → 回到站立（${was} → ${s.f[0].state}）`);
}

console.log("單向浮台、決定性、電腦對手");
{
  const s = setup({ x0: 250, gap: 400 });
  run(s, 1.2, t => ({ y: t < 0.05 || (t > 0.25 && t < 0.3) ? -1 : 0 }));
  ok(s.f[0].ground && Math.abs(s.f[0].y - 260) < 1, "從浮台下面跳上去、站在浮台上（單向）");
  run(s, 0.6, () => ({ y: 1 }));
  ok(s.f[0].y > 300, "在浮台上往下推＝落下去");
}
{
  const play = () => { const s = new Sim({ p0: "volt", p1: "ice", seed: 5 }); const a = [new AI("hard", 0, (() => { let k = 1; return () => (k = k * 16807 % 2147483647) / 2147483647; })()), new AI("normal", 1, (() => { let k = 2; return () => (k = k * 16807 % 2147483647) / 2147483647; })())]; for (let i = 0; i < 1200; i++) s.step([a[0].update(s, dt), a[1].update(s, dt)]); return JSON.stringify(s.f.map(f => [f.x.toFixed(3), f.dmg.toFixed(3), f.stocks])); };
  ok(play() === play(), "同樣的輸入、同樣的種子 → 同樣的結果（之後做重播、連線用得到）");
}
{
  const s = new Sim({ p0: "fire", p1: "volt", seed: 2 }); const ai = new AI("normal", 1, Math.random);
  const evs = run(s, 20, () => ({}), () => ai.update(s, dt));
  ok(evs.filter(e => e.type === "hit" && e.i === 1).length > 3, "電腦會主動打人（普通）");
  const s2 = new Sim({ p0: "fire", p1: "volt", seed: 2 }); const d = new AI("dummy", 1, Math.random);
  ok(!run(s2, 10, () => ({}), () => d.update(s2, dt)).some(e => e.i === 1 && ["swing", "cast", "burst"].includes(e.type)), "木樁完全不還手");
}

console.log(fails ? `\n✗ ${fails} 項沒過` : "\n✓ 全部通過");
process.exit(fails ? 1 : 0);
