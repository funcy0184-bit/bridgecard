// 蟲洞遊樂場的遊戲清單：要多開一扇傳送門，在這裡加一筆就好（順序＝畫面上的順序）
//   href   門後的網址；不寫＝還沒開的門（點不進去）
//   art    門裡看到的景色：直式 3:4 圖片，放 public/hub/art/，用遊戲實際畫面
//   focus  圖片對焦位置（CSS object-position，可省略）
//   colors 門框能量的顏色 [主色, 亮色]
//   badge  門上的小牌子（可省略）
export const GAMES = [
  {
    id: "break-v2", name: "斷界之拳 V2", href: "/break-v2/", art: "/hub/art/break-v2.jpg",
    line: "一拳下去，整條街都要重蓋。", meta: "動作格鬥・單人／同機雙人", colors: ["#ff5a2b", "#ffd08a"], badge: "新版",
  },
  {
    id: "bridge", name: "來打橋牌", href: "/bridge/", art: "/hub/art/bridge.jpg",
    line: "牌都發好了，就差你了。", meta: "兩人橋牌・單人／連線", colors: ["#2fbf8a", "#f6e2a8"],
  },
  {
    id: "fist", name: "拳刃交鋒", href: "/fist/", art: "/hub/art/fist.jpg",
    line: "猜拳猜到想拔刀。", meta: "像素格鬥・單人／同機／連線", colors: ["#3f8cff", "#bfe6ff"],
  },
  {
    id: "shuo", name: "梭了啦！這局賭什麼？", href: "/bridge/?play=shuo", art: "/hub/art/shuo.jpg",
    line: "輸了交出來。", meta: "九墩心理戰・兩人連線", colors: ["#e0344f", "#ffcf6b"],
  },
  {
    id: "break", name: "斷界之拳", href: "/break/", art: "/hub/art/break.jpg",
    line: "一切拆遷的起點。", meta: "動作格鬥・單人", colors: ["#c23a6b", "#ffb3a0"], badge: "初代",
  },
  {
    id: "next", name: "下一個世界", line: "訊號不穩，正在成形。", meta: "還沒開門", colors: ["#7f93b8", "#dfe9ff"],
  },
];
