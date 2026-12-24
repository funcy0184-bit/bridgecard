// 《格外》詞彙表：資料檔能用的所有「單字」。
// 驗證器、文件產生器、遊戲本體都讀這一份。要新增單字：這裡加說明 → brain.js 或 effects.js 寫實作 → 補測試。
// 只是要新增生物的話，不用動這個檔案，拿現有的單字組合就好。

export const KINDS = { creature: "生物：會餓、會累、會繁殖", spirit: "靈體：同生物，通常會飄或穿牆", object: "物件：沒有需求，但一樣有元素、標籤、氣場，一樣會互動" };

export const MOVES = {
  walk: "走路，遇到障礙會跳", hop: "一跳一跳前進", roll: "滾動前進", fly: "飛，醒著時不受重力影響", float: "飄，慢慢上下浮",
  swim: "游泳，離開水會彈跳掙扎", still: "不會自己動",
};

// when 裡可以用的條件。前面加 ! 代表相反，例如 "!night"
export const CONDITIONS = {
  always: "永遠成立", hungry: "飽足低於 45", starving: "飽足低於 12", tired: "體力低於 25", lonely: "附近 90px 沒有任何夥伴",
  happy: "心情高於 70", sad: "心情低於 30", night: "晚上", day: "白天", dusk: "黃昏", inWater: "泡在液體裡", onGround: "站在地上",
  watched: "游標在 60px 內看著牠", crowded: "附近超過 5 個夥伴", "near:<選擇器>": "80px 內有符合的東西，例如 near:tag:warm",
  "has:<狀態>": "身上有某個狀態，例如 has:wet", "chance:<0~1>": "擲骰子，例如 chance:0.2", "biome:<id>": "目前在某個生態系", "dim:<id>": "目前在某個維度", rain: "正在下雨", covered: "頭上有東西擋著", asleep: "睡著了", "doing:<行為>": "正在做某個行為，例如 doing:ring",
};

// brain 裡 do 可以用的行為
export const VERBS = {
  idle: { name: "發呆", text: "站著發呆", params: {} },
  wander: { name: "閒晃", text: "在附近閒晃", params: { pace: "速度倍率，預設 1", range: "活動範圍 px，預設 120" } },
  sleep: { name: "睡覺", text: "睡到體力 90 以上，或被吵醒", params: {} },
  forage: { name: "找吃的", text: "找東西吃（依 diet），找不到就閒晃", params: {} },
  approach: { name: "靠近", text: "走向最近的目標", params: { to: "選擇器", stop: "停在幾 px 外，預設 14" }, need: ["to"] },
  flee: { name: "逃跑", text: "遠離最近的目標", params: { from: "選擇器" }, need: ["from"] },
  perch: { name: "坐頭頂", text: "走過去，跳到目標頭上待著", params: { on: "選擇器" }, need: ["on"] },
  school: { name: "結伴", text: "跟同類一起移動", params: {} },
  orbit: { name: "繞圈", text: "繞著目標轉", params: { around: "選擇器", r: "半徑 px，預設 40" }, need: ["around"] },
  bounce: { name: "亂跳", text: "原地一直跳", params: {} },
  sprint: { name: "衝刺", text: "全力衝刺", params: { pace: "速度倍率，預設 2.4" } },
  spin: { name: "轉圈", text: "原地轉圈", params: {} },
  blink: { name: "瞬移", text: "瞬間移動到附近", params: { range: "px，預設 90" } },
  sing: { name: "唱歌", text: "唱歌，周圍的心情變好", params: { radius: "px，預設 70" } },
  ring: { name: "大吵", text: "大吵大鬧，把周圍的都吵醒", params: { radius: "px，預設 90" } },
  emit: { name: "掉東西", text: "從身上掉出材質", params: { cell: "材質 id", rate: "每秒幾格，預設 4" }, need: ["cell"] },
  dig: { name: "挖洞", text: "往下挖", params: {} },
  shelter: { name: "躲雨", text: "跑到最近的屋簷或樹下待著", params: {} },
  deliver: { name: "外送", text: "撿起吃的，送給附近肚子餓的", params: {} },
};

// 互動能造成的效果。to 可以是 a（先寫的那個）、b、both（預設）
export const EFFECTS = {
  mood: { text: "心情增減", params: { value: "-100~100" }, need: ["value"] },
  energy: { text: "體力增減", params: { value: "-100~100" }, need: ["value"] },
  hunger: { text: "飽足增減（加＝變飽）", params: { value: "-100~100" }, need: ["value"] },
  status: { text: "加上狀態", params: { id: "狀態 id", sec: "秒數" }, need: ["id", "sec"] },
  cure: { text: "移除狀態", params: { id: "狀態 id" }, need: ["id"] },
  emit: { text: "在接觸點噴出材質", params: { cell: "材質 id", n: "幾格" }, need: ["cell", "n"] },
  fx: { text: "冒出小圖示", params: { id: "見 FX" }, need: ["id"] },
  push: { text: "把兩邊推開", params: { value: "力道，100 輕推、300 彈飛" }, need: ["value"] },
  pull: { text: "把兩邊拉近", params: { value: "力道" }, need: ["value"] },
  jump: { text: "往上彈", params: { value: "力道，150 小跳、350 起飛" }, need: ["value"] },
  sound: { text: "播音效", params: { id: "見 SOUNDS" }, need: ["id"] },
  say: { text: "說話，隨機挑一句", params: { lines: "句子陣列" }, need: ["lines"] },
  spawn: { text: "生出東西", params: { id: "生物 id", max: "這個維度最多幾隻，預設 6" }, need: ["id"] },
  swap: { text: "兩邊交換位置", params: {} },
  blink: { text: "瞬移到附近", params: { range: "px，預設 80" } },
  sleep: { text: "讓牠睡著", params: {} },
  wake: { text: "把牠吵醒", params: {} },
  recolor: { text: "換一個隨機色相", params: {} },
  grow: { text: "變大或變小，上限 1.6、下限 0.6", params: { value: "例如 0.1" }, need: ["value"] },
  follow: { text: "跟著對方走一陣子", params: { sec: "秒數" }, need: ["sec"] },
  count: { text: "全域計數器 +n（功德、旺氣…）", params: { id: "計數器名稱", value: "加多少" }, need: ["id", "value"] },
  warp: { text: "掉進隨機的另一個維度", params: {} },
  dig: { text: "在腳下挖一個洞", params: { r: "半徑（格）" }, need: ["r"] },
};

export const STATUSES = {
  wet: { name: "濕透", text: "變重，不怕火", color: "#4697de" }, burning: { name: "著火", text: "亂跑、掉體力、會點燃旁邊", color: "#ff7a26" },
  frozen: { name: "結凍", text: "動不了，會滑", color: "#a9e0ee" }, charged: { name: "帶電", text: "抖動、跑更快", color: "#ffe45c" },
  viral: { name: "爆紅", text: "大家都想靠過來", color: "#ff5f9e" }, glitched: { name: "雜訊化", text: "偶爾瞬移", color: "#36d6c3" },
  possessed: { name: "被附身", text: "左右相反、飄起來", color: "#9a86d4" }, sticky: { name: "黏住", text: "走不快、跳不高", color: "#e8a23a" },
  zen: { name: "入定", text: "情緒穩定，不會著火也不會爆紅", color: "#8fd05e" }, hyped: { name: "上頭", text: "體力狂燒、停不下來", color: "#f2603c" },
};

export const AURAS = {
  push: "把東西吹開（風）", pull: "把東西吸過來", heat: "取暖：加心情，融掉結凍", chill: "降溫：滅掉著火", calm: "周圍慢慢變平靜",
  wake: "周圍睡不著", charge: "幫機械、電系充電", stabilize: "清掉雜訊化和被附身",
};

export const FX = ["heart", "note", "star", "smoke", "zap", "snow", "zzz", "pixel", "coin", "sweat", "anger", "question", "leaf", "ghost"];
export const SOUNDS = ["pop", "sizzle", "zap", "chime", "boing", "splash", "glitch", "thud", "coin", "ding", "whoosh", "crunch", "wood", "alarm", "sad"];
export const WAVES = ["square", "triangle", "sawtooth", "sine", "noise"];
export const LINES = { idle: "沒事的時候", happy: "心情很好", hungry: "肚子餓", sleep: "睡著", grab: "被抓起來", pet: "被摸", land: "摔到地上", scared: "嚇到", shy: "還不熟的時候", warm: "開始熟了（好奇以上）", buddy: "已經是夥伴", trip: "跟著你走進沒去過的地方" };
export const TAME = { pet: "摸 count 次，可以加 when 限定時機", feed: "吃到 target（選擇器或 any）", react: "發生某個反應，key 寫 pair:甲+乙 或 tag:反應名", when: "when 全部成立，累積 sec 秒", watch: "點著牠看 sec 秒", ignore: "不點牠、游標也離開牠 sec 秒", follow: "用跟拍跟著牠 sec 秒", deliver: "看牠送成 count 次外送" };
export const SKILL_TO = { one: "最近的一個對象", others: "附近不是夥伴的", party: "全隊", self: "自己" };
export const SELECTORS = { "id:<id>": "指定某一種", "tag:<標籤>": "有這個標籤的", "elem:<元素>": "有這個元素的", "kind:<種類>": "生物／靈體／物件", "cell:<材質>": "地形材質（diet、near 可用）", self: "同類", any: "任何東西", cursor: "玩家的游標或手指，只能用在 flee 的 from" };
