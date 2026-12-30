// 手感數值表：面板、存檔、匯出入都從這裡長出來。每一條都真的有接到遊戲裡。
// [代號, 顯示名稱, 預設, 最小, 最大, 間距]
export const GROUPS = [
  ["move", "移動手感 Movement Feel", [
    ["moveSpeed", "移動速度", 390, 150, 800, 10],
    ["accel", "起步加速", 4200, 600, 10000, 100],
    ["decel", "停止減速", 5600, 600, 12000, 100],
    ["turnAccel", "反向轉身加速", 6400, 600, 14000, 100],
    ["airControl", "空中控制", .92, .1, 1.5, .02],
    ["moveSmooth", "移動平滑（0＝立即）", 0, 0, .3, .01],
    ["gravity", "重力", 2200, 600, 4500, 50],
    ["jumpVel", "跳躍力", 790, 400, 1400, 10],
    ["jumpCut", "短跳保留比例", .42, .1, 1, .02],
    ["dashSpeed", "衝刺速度", 1050, 400, 2400, 25],
    ["dashTime", "衝刺時間", .14, .05, .4, .01],
    ["dashCd", "衝刺冷卻", .32, 0, 1.5, .02],
    ["animSmooth", "動畫柔順度", 1, 0, 3, .1],
    ["upperBody", "上半身獨立轉向", 1, 0, 1, .1],
  ]],
  ["chain", "鎖鏈動力 Chain Dynamics", [
    ["swingForce", "甩動力", 1.6, .2, 4, .05],
    ["angAccel", "轉速爆發", 1.5, .3, 4, .05],
    ["spinMax", "旋轉速度上限", 22, 4, 36, .5],
    ["maxVel", "最高甩動速度", 4000, 800, 5600, 50],
    ["inertia", "甩動慣性（手停了還會衝多少）", .6, 0, 1, .05],
    ["revBoost", "反向甩擊倍率", 1.4, 1, 2.2, .05],
    ["chargeRate", "動能累積速度", 1, 0, 3, .1],
    ["chargeDecay", "動能流失速度", 1.6, .2, 6, .1],
    ["maxMomentum", "動能上限倍率", 2.8, 1, 4, .1],
    ["slamMul", "重摔倍率", 1.8, 1, 3, .05],
    ["chainLen", "鎖鏈長度", 330, 140, 700, 10],
    ["grapRange", "勾牆最遠距離", 860, 300, 1400, 20],
    ["swingKeep", "擺盪慣性", .9, 0, 1, .05],
    ["flingKeep", "放手後的衝勁", .9, 0, 1, .05],
    ["chainNodes", "鎖鏈節數", 18, 8, 32, 1],
    ["chainStiff", "跟手程度", 19, 5, 34, .5],
    ["chainDamp", "阻尼", .8, .1, 1.6, .05],
    ["chainGravity", "被甩時的重力", 1, 0, 3, .1],
    ["holdTime", "抓住多久會掙脫（秒，0＝不會）", 3.5, 0, 12, .5],
    ["heavyGrab", "重型剩幾成血才拉得動", .5, 0, 1, .05],
    ["pullForce", "拉扯力", 1.25, .3, 3, .05],
    ["retention", "甩著撞人後保留動量", .9, .3, 1, .02],
    ["gesture", "手勢靈敏度", 1, .4, 2.5, .05],
    ["control", "操作／物理比例", .7, .1, 1, .05],
  ]],
  ["throw", "投擲 Throw Control", [
    ["throwForce", "拋射力", 1.7, .4, 3.5, .05],
    ["throwKeep", "丟出去撞人後保留動量", .72, .2, 1, .02],
    ["throwAssist", "混合模式：瞄準占比", .6, 0, 1, .05],
    ["aimAssist", "輔助瞄準", 1, 0, 2.5, .1],
  ]],
  ["combo", "連招 Combo", [
    ["comboSpeed", "出招速度", 1, .5, 2.5, .05],
    ["comboDmg", "連招傷害", 1, .2, 4, .1],
    ["comboPush", "連招擊退", 1, 0, 3, .05],
    ["comboReach", "連招距離", 1, .6, 1.6, .02],
  ]],
  ["impactFb", "撞擊回饋 Impact Feedback", [
    ["shake", "鏡頭震動強度", 1, 0, 2.5, .05],
    ["shakeDur", "震動時間", 1, .3, 2.5, .05],
    ["shakeMax", "震動上限（px）", 8, 0, 20, .5],
    ["hitstop", "頓幀強度", 1, 0, 2, .05],
    ["stopCd", "頓幀冷卻（秒）", .18, 0, 1, .02],
    ["impact", "撞擊強度", 1, .3, 2.5, .05],
    ["particles", "粒子密度", 1, 0, 2.5, .1],
    ["trail", "殘影長度", 1, 0, 2.5, .1],
    ["slowmo", "慢動作", 1, 0, 2, .1],
    ["timeScale", "遊戲速度", 1, .1, 1.5, .05],
    ["zoom", "鏡頭遠近", 1, .75, 1.4, .01],
  ]],
  ["gear", "武器 Weapon", [
    ["durab", "耐久倍率", 1, .2, 5, .1],
    ["gearField", "場上保持幾把", 3, 0, 8, 1],
    ["armedEnemy", "敵人帶武器的機率", .25, 0, 1, .05],
    ["gearMass", "武器重量", 1, .3, 3, .1],
    ["gearDmg", "武器對人傷害", 1, .2, 4, .1],
    ["gearStruct", "武器拆樓力", 1, .2, 4, .1],
    ["gearRadius", "武器掃擊範圍", 1, .5, 2, .05],
  ]],
  ["perf", "物理效能 Physics Performance", [
    ["maxSteps", "每格最多補算步數", 5, 1, 8, 1],
    ["particleBudget", "每格粒子預算", 70, 10, 300, 10],
    ["particleLimit", "粒子總數上限", 900, 60, 2000, 20],
    ["breakBudget", "每步最多碎裂數", 2, 1, 8, 1],
  ]],
  ["enemy", "敵人 Enemy", [
    ["enemyCount", "敵人數量", 10, 0, 40, 1],
    ["enemyMass", "體重", 1, .3, 3, .1],
    ["ragBounce", "彈性（0＝沙包）", 0, 0, .7, .02],
    ["ragGrip", "落地抓地力", .9, .1, 1.5, .05],
    ["ragWeight", "倒地後重量感", 1.3, .6, 2.5, .05],
    ["knock", "被打飛的力道", 1, .2, 2.5, .05],
    ["popCap", "往上飛的上限", 380, 80, 1600, 20],
    ["enemyHp", "血量", 170, 20, 800, 10],
    ["ragStrength", "掙扎力", .4, 0, 1, .05],
    ["jointStiff", "關節硬度", .35, 0, 1, .05],
    ["recover", "爬起來時間", 1.1, .1, 5, .1],
    ["corpse", "屍體停留（秒）", 1.4, .2, 20, .2],
    ["collDmg", "撞擊傷害", 1, 0, 4, .1],
    ["kbResist", "抗擊退", 0, 0, .9, .05],
  ]],
  ["destr", "破壞 Destruction", [
    ["durability", "建築耐久", 1, .2, 5, .1],
    ["strength", "剩幾成柱子就垮", .5, .1, .9, .05],
    ["impactMul", "撞擊倍率", 1, .2, 5, .1],
    ["debrisAmt", "碎塊數量", 1, .3, 2.5, .1],
    ["debrisLife", "碎塊留存秒數", 25, 3, 90, 1],
    ["explosion", "爆炸力", 1, .2, 4, .1],
  ]],
  ["render", "畫面 Rendering", [
    ["bloom", "發光", 1, 0, 2.5, .1],
    ["shadow", "明暗對比", 1, 0, 1.6, .05],
    ["distort", "衝擊波扭曲", 1, 0, 2.5, .1],
    ["bgDetail", "背景動態", 1, 0, 1, .1],
  ]],
  ["touch", "觸控與聲音", [
    ["btnScale", "按鈕大小", 1, .7, 1.5, .05],
    ["btnAlpha", "按鈕透明度", .6, .15, 1, .05],
    ["volume", "音量", .7, 0, 1, .05],
  ]],
];
export const TOGGLES = [
  ["fbAll", "撞擊回饋總開關", true], ["fbShake", "鏡頭震動", true], ["fbStop", "頓幀", true], ["interp", "畫面補間", true],
  ["preview", "投擲軌跡", true], ["reticle", "勾點準星", true], ["god", "無敵", true], ["infDur", "武器不會壞", false], ["collapse", "大樓會倒塌", false], ["ai", "敵人 AI", true], ["refill", "自動補敵人", true],
  ["autoAim", "自動瞄準", true], ["stickJump", "搖桿上推＝跳", false], ["touchUI", "顯示觸控按鈕", false],
  ["reduced", "減少閃光", false], ["mute", "靜音", false], ["phys", "顯示物理框", false],
];
export const THROW = { precision: "精準：飛向瞄準方向", hybrid: "混合：瞄準＋慣性", physics: "物理：完全照慣性" };
// 手感預設：只動手感數值，不動畫質、音量、按鈕
export const PRESETS = {
  responsive: { label: "Responsive 俐落（預設）", v: {} },
  v01: { label: "V0.1 Original 舊手感", v: { holdTime: 0, heavyGrab: 1, corpse: 5, ragBounce: .28, ragGrip: .45, ragWeight: 1, inertia: 0, swingKeep: 0, flingKeep: 0, popCap: 1600, knock: 1.4, throwKeep: .86, moveSpeed: 380, accel: 3200, decel: 4000, turnAccel: 4000, airControl: .85, jumpCut: .56, dashCd: .35, animSmooth: 0, upperBody: 0, swingForce: 1, angAccel: 1, spinMax: 15, maxVel: 2700, revBoost: 1, chargeRate: 0, maxMomentum: 1, slamMul: 1, chainStiff: 17, pullForce: 1, retention: .86, throwForce: 1.15, enemyHp: 150 } },
  heavy: { label: "Heavy Impact 重擊", v: { ragWeight: 1.5, popCap: 300, comboSpeed: .9, comboDmg: 1.3, swingForce: 1.35, angAccel: 1, spinMax: 17, slamMul: 2.4, retention: .95, throwForce: 1.6, chargeRate: .8, chainStiff: 15, collDmg: 1.4, impactMul: 1.6, hitstop: 1.3, shake: 1.25, moveSpeed: 360, enemyMass: 1.3 } },
  arcade: { label: "Arcade 爽快", v: { popCap: 560, knock: 1.2, comboSpeed: 1.25, moveSpeed: 460, accel: 6000, decel: 7000, turnAccel: 9000, airControl: 1.1, jumpVel: 860, dashSpeed: 1250, dashCd: .18, swingForce: 2.3, angAccel: 2.3, spinMax: 28, maxVel: 4800, chainLen: 380, chainStiff: 24, control: .9, chargeRate: 1.7, throwForce: 2.1, throwMode: "precision", aimAssist: 1.5 } },
  physics: { label: "Pure Physics 純物理", v: { control: .35, chainStiff: 12, chainDamp: .5, revBoost: 1.1, throwMode: "physics", throwForce: 1.25, throwAssist: 0, aimAssist: .3, retention: .8, slamMul: 1.3 } },
};
// step：固定物理步長；手機低畫質用 60 步，其他 120 步
export const QUALITY = {
  low: { label: "低", step: 1 / 60, rag: 4, debris: 24, parts: 160, zoomMin: .84, fx: 0 },
  medium: { label: "中", step: 1 / 120, rag: 8, debris: 64, parts: 500, zoomMin: .76, fx: 1 },
  high: { label: "高", step: 1 / 120, rag: 40, debris: 200, parts: 2000, zoomMin: .7, fx: 2 },
};

const KEY = "chainfall.tuning.v3", OLD = "chainfall.tuning.v2";
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export function defaults() {
  const o = { quality: coarse ? "medium" : "high", throwMode: "hybrid" };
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
  if (THROW[obj.throwMode]) { T.throwMode = obj.throwMode; n++; }
  return n;
}
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* 無痕或沙盒不給存，就只活在這一場 */ } };
export const reset = () => { Object.assign(T, defaults()); save(); };
const KEEP = new Set(["render", "touch", "perf"].flatMap(g => GROUPS.find(q => q[0] === g)[2].map(q => q[0])));
export function preset(id) { const p = PRESETS[id]; if (!p) return; const d = defaults(); for (const [, , list] of GROUPS) for (const [k] of list) if (!KEEP.has(k)) T[k] = d[k]; T.throwMode = d.throwMode; Object.assign(T, p.v); save(); }
export const Q = () => QUALITY[T.quality];
// V0.2 調過的滑桿會帶過來，新增的項目用新的預設值
try { load(JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD) || "null")); } catch { /* 沒存過 */ }
