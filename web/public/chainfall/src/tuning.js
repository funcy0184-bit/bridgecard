// 手感數值表：面板、存檔、匯出入都從這裡長出來。每一條都真的有接到遊戲裡。
// [代號, 顯示名稱, 預設, 最小, 最大, 間距]
export const GROUPS = [
  ["player", "玩家", [
    ["moveSpeed", "移動速度", 380, 150, 800, 10],
    ["accel", "加速", 3200, 600, 8000, 100],
    ["decel", "煞車", 4000, 600, 9000, 100],
    ["gravity", "重力", 2200, 600, 4500, 50],
    ["jumpVel", "跳躍力", 790, 400, 1400, 10],
    ["airControl", "空中控制", .85, .1, 1.5, .05],
    ["dashSpeed", "衝刺速度", 1050, 400, 2400, 25],
    ["dashTime", "衝刺時間", .14, .05, .4, .01],
    ["dashCd", "衝刺冷卻", .35, 0, 1.5, .05],
  ]],
  ["chain", "鎖鏈", [
    ["chainLen", "鎖鏈長度", 330, 140, 700, 10],
    ["chainNodes", "鎖鏈節數", 18, 8, 32, 1],
    ["chainStiff", "跟手程度", 17, 5, 34, .5],
    ["chainDamp", "阻尼", .8, .1, 1.6, .05],
    ["chainGravity", "被甩時的重力", 1, 0, 3, .1],
    ["pullForce", "拉扯力", 1, .3, 3, .05],
    ["swingForce", "甩動力", 1, .2, 3, .05],
    ["throwForce", "拋射力", 1.15, .4, 3, .05],
    ["spinMax", "旋轉速度上限", 15, 4, 30, .5],
    ["retention", "撞人後保留動量", .86, .3, 1, .02],
    ["gesture", "手勢靈敏度", 1, .4, 2.5, .05],
    ["aimAssist", "輔助瞄準", 1, 0, 2.5, .1],
    ["control", "操作／物理比例", .7, .1, 1, .05],
    ["maxVel", "最高甩動速度", 2700, 800, 5000, 50],
  ]],
  ["spear", "長矛", [
    ["spearSpeed", "攻擊速度", 1, .4, 2.5, .05],
    ["spearRange", "攻擊距離", 170, 80, 340, 5],
    ["spearForce", "刺擊力道", 900, 200, 2600, 50],
    ["chargeTime", "蓄滿時間", .5, .15, 1.5, .05],
    ["chargePower", "蓄力威力", 1, .3, 3, .05],
    ["pierce", "串人上限", 5, 1, 12, 1],
    ["knock", "擊退", 1, .2, 3, .05],
  ]],
  ["enemy", "敵人", [
    ["enemyCount", "敵人數量", 10, 0, 40, 1],
    ["enemyMass", "體重", 1, .3, 3, .1],
    ["enemyHp", "血量", 150, 20, 800, 10],
    ["ragStrength", "掙扎力", .4, 0, 1, .05],
    ["jointStiff", "關節硬度", .35, 0, 1, .05],
    ["recover", "爬起來時間", 1.1, .1, 5, .1],
    ["collDmg", "撞擊傷害", 1, 0, 4, .1],
    ["kbResist", "抗擊退", 0, 0, .9, .05],
  ]],
  ["destr", "破壞", [
    ["durability", "建築耐久", 1, .2, 5, .1],
    ["strength", "剩幾成柱子就垮", .5, .1, .9, .05],
    ["impactMul", "撞擊倍率", 1, .2, 5, .1],
    ["debrisAmt", "碎塊數量", 1, .3, 2.5, .1],
    ["debrisLife", "碎塊留存秒數", 25, 3, 90, 1],
    ["explosion", "爆炸力", 1, .2, 4, .1],
  ]],
  ["feel", "打擊感", [
    ["hitstop", "頓幀", 1, 0, 2.5, .05],
    ["shake", "鏡頭震動", 1, 0, 2.5, .05],
    ["zoom", "鏡頭遠近", 1, .75, 1.4, .01],
    ["impact", "撞擊強度", 1, .3, 2.5, .05],
    ["particles", "粒子密度", 1, 0, 2.5, .1],
    ["trail", "殘影長度", 1, 0, 2.5, .1],
    ["slowmo", "慢動作", 1, 0, 2, .1],
    ["timeScale", "遊戲速度", 1, .1, 1.5, .05],
  ]],
  ["render", "畫面", [
    ["bloom", "發光", 1, 0, 2.5, .1],
    ["shadow", "明暗對比", 1, 0, 1.6, .05],
    ["distort", "衝擊波扭曲", 1, 0, 2.5, .1],
    ["bgDetail", "背景動態", 1, 0, 1, .1],
    ["particleLimit", "粒子上限", 900, 60, 2000, 20],
  ]],
  ["touch", "觸控與聲音", [
    ["btnScale", "按鈕大小", 1, .7, 1.5, .05],
    ["btnAlpha", "按鈕透明度", .6, .15, 1, .05],
    ["volume", "音量", .7, 0, 1, .05],
  ]],
];
export const TOGGLES = [
  ["god", "無敵", true], ["ai", "敵人 AI", true], ["refill", "自動補敵人", true],
  ["autoAim", "自動瞄準", true], ["stickJump", "搖桿上推＝跳", false], ["touchUI", "顯示觸控按鈕", false],
  ["reduced", "減少閃光", false], ["mute", "靜音", false], ["phys", "顯示物理框", false],
];
export const QUALITY = {
  low: { label: "低", hz: 58, rag: 4, debris: 24, parts: 160, zoomMin: .84, fx: 0 },
  medium: { label: "中", hz: 100, rag: 8, debris: 64, parts: 500, zoomMin: .76, fx: 1 },
  high: { label: "高", hz: 100, rag: 40, debris: 200, parts: 2000, zoomMin: .7, fx: 2 },
};

const KEY = "chainfall.tuning.v1";
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export function defaults() {
  const o = { quality: coarse ? "medium" : "high" };
  for (const [, , list] of GROUPS) for (const [k, , v] of list) o[k] = v;
  for (const [k, , v] of TOGGLES) o[k] = v;
  if (calm) { o.reduced = true; o.shake = .3; o.distort = 0; }
  return o;
}
export const T = defaults();
// 只收認得的欄位，數字夾在範圍內：貼壞掉的 JSON 也不會把遊戲弄爆
export function load(obj) {
  if (!obj || typeof obj !== "object") return 0;
  let n = 0;
  for (const [, , list] of GROUPS) for (const [k, , , a, b] of list)
    if (Number.isFinite(obj[k])) { T[k] = Math.min(b, Math.max(a, obj[k])); n++; }
  for (const [k] of TOGGLES) if (typeof obj[k] === "boolean") { T[k] = obj[k]; n++; }
  if (QUALITY[obj.quality]) { T.quality = obj.quality; n++; }
  return n;
}
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* 無痕或沙盒不給存，就只活在這一場 */ } };
export const reset = () => { Object.assign(T, defaults()); save(); };
export const Q = () => QUALITY[T.quality];
try { load(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { /* 沒存過 */ }
