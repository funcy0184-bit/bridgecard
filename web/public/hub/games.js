// 蟲洞遊樂場的遊戲清單：要多開一扇傳送門，在這裡加一筆就好（順序＝畫面上的順序）
//   href   門後的網址；不寫＝還沒開的門（點不進去）
//   world  這座島長怎樣：worlds.js 裡的名字；不寫就用通用的星空島
//   ring   門框的顏色，由深到亮 [暗, 主色, 亮]
//   badge  名字旁的小牌子（可省略）
export const GAMES = [
  { id: "break-v2", name: "斷界之拳 V2", href: "/break-v2/", world: "ruin", meta: "拆樓格鬥・單人／同機雙人", ring: ["#a3243b", "#ff7a2f", "#ffe08a"], badge: "新版" },
  { id: "bridge", name: "來打橋牌", href: "/bridge/", world: "cards", meta: "兩人橋牌・單人／連線", ring: ["#17695f", "#3fcf8e", "#e6ffb0"] },
  { id: "fist", name: "拳刃交鋒", href: "/fist/", world: "arena", meta: "猜拳格鬥・單人／同機／連線", ring: ["#2446b8", "#38a7ff", "#c9f6ff"] },
  { id: "shuo", name: "梭了啦！這局賭什麼？", href: "/bridge/?play=shuo", world: "stake", meta: "九墩心理戰・兩人連線", ring: ["#8c1236", "#f23a55", "#ffd36b"] },
  { id: "break", name: "斷界之拳", href: "/break/", world: "tower", meta: "異能格鬥・單人", ring: ["#5a2a9c", "#b45cff", "#ffc4f2"], badge: "初代" },
  { id: "chainfall", name: "CHAINFALL", href: "/chainfall/", world: "forge", meta: "鎖鏈甩人・單人", ring: ["#1b4a78", "#49ffe1", "#fff1c5"], badge: "試玩" },
  { id: "chainrun", name: "CHAINRUN", href: "/chainrun/", world: "skyline", meta: "盪鎖鏈往前衝・單人", ring: ["#7a2a6a", "#ff7ab0", "#ffe6b0"], badge: "試玩" },
  { id: "gewai", name: "格外", href: "/gewai/", world: "gewai", meta: "守營地動作・單人", ring: ["#1f6b48", "#5cc98c", "#f4f9ef"], badge: "開發中" },
  { id: "rift", name: "裂地亂鬥", href: "/rift/", world: "rift", meta: "術式格鬥・手機橫拿・單人", ring: ["#5a2a8a", "#ff5a1f", "#ffe6c8"], badge: "原型" },
  { id: "city", name: "治安不太好", href: "/city/", world: "city", meta: "指揮查案・單人", ring: ["#1f2f7a", "#4d8bff", "#ffd9a0"], badge: "原型" },
  { id: "still", name: "還是你嗎", href: "/still/", world: "still", meta: "哲學小品・單人約十分鐘", ring: ["#1f4a43", "#e4a13c", "#fff3dc"], badge: "原型" },
  { id: "next", name: "下一個世界", world: "static", meta: "訊號不穩，還沒開門", ring: ["#38406e", "#6d7bb0", "#c3cdf2"] },
];
