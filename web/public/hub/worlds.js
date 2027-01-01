// 每座島：門裡的世界 inside（64×86）、島面顏色 top、前景擺設 front（畫在門前面）、會動的 live(ctx, t)
// front／live 的座標是整張島圖 120×140：門的中心 (60, 52)、地面 y≈100
import { box, canvas, dice, oval, piece, poly, sky } from "./pixel.js";
const INK = "#120a30";

const SUITS = {
  heart: ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"],
  spade: ["0001000", "0011100", "0111110", "1111111", "1101011", "0011100"],
  diamond: ["0001000", "0011100", "0111110", "0111110", "0011100", "0001000"],
  club: ["0011100", "0011100", "1111111", "1111111", "0101010", "0011100"],
};
const stamp = (c, rows, color, x, y, s = 1) => { c.fillStyle = color; rows.forEach((r, j) => [...r].forEach((v, i) => v === "1" && c.fillRect(x + i * s, y + j * s, s, s))); };
function card(c, x, y, rot, suit) {
  const red = suit === "heart" || suit === "diamond";
  c.save(); c.translate(x, y); c.rotate(rot);
  box(c, INK, -11, -15, 22, 30); box(c, "#fff6df", -10, -14, 20, 28); box(c, "#e8cfa6", -10, 12, 20, 2);
  stamp(c, SUITS[suit], red ? "#e23350" : "#2a2148", -7, -6, 2);
  c.restore();
}
function chips(c, x, y, n, color, light) {
  for (let i = 0; i < n; i++) { const v = y - i * 4; box(c, INK, x - 1, v - 1, 15, 6); box(c, color, x, v, 13, 4); box(c, light, x, v, 13, 1); box(c, "#fff6df", x + 3, v + 1, 2, 3); box(c, "#fff6df", x + 9, v + 1, 2, 3); }
}
// 一棟樓：亮面、暗面、窗戶；cut 把樓頂削成斷口
function tower(c, x, y, w, h, [face, side, lit], seed, cut = 0) {
  const r = dice(seed);
  poly(c, INK, x - 1, y - 1 + cut, x + w * .4, y - 1, x + w * .65, y + cut * .7, x + w + 1, y - 1 + cut * .3, x + w + 1, y + h, x - 1, y + h);
  poly(c, face, x, y + cut, x + w * .4, y, x + w * .65, y + cut * .7 + 1, x + w, y + cut * .3, x + w, y + h, x, y + h);
  box(c, side, x + w - 4, y + cut + 1, 4, h);
  for (let j = y + cut + 4; j < y + h - 3; j += 6) for (let i = x + 2; i < x + w - 6; i += 5) box(c, r() < .45 ? lit : INK, i, j, 3, 3);
}
const rubble = (c, cols, spots) => { for (const [x, y, s] of spots) { box(c, INK, x - 1, y - 1, s + 2, s + 2); box(c, cols[0], x, y, s, s); box(c, cols[1], x, y, s, Math.max(1, s >> 2)); } };
// 浮在空中的碎塊：上下慢慢飄，一格一格動
const drift = (c, t, cols, spots) => rubble(c, cols, spots.map(([x, y, s], i) => [x, y + Math.round(Math.sin(t * 1.3 + i * 1.7) * 2), s]));

const people = {};
if (typeof Image !== "undefined") for (const p of ["p1", "p2"]) { people[p] = new Image(); people[p].src = `/fist/fighter_${p}.png`; }

export const WORLDS = {
  // 斷界之拳 V2：夕陽、裂開的大月亮、一拳打穿的街
  ruin: {
    top: ["#6b5a6e", "#8f7a86", "#4a3b58"],
    inside: () => piece(64, 86, [INK, "#3d1440", "#7a1f48", "#c93a3f", "#ff7a2f", "#ffb347", "#ffe08a", "#fff6df", "#241238"], 44, c => {
      sky(c, "#3d1440", "#7a1f48", "#c93a3f", "#ff7a2f", "#ffb347");
      oval(c, "#ffe08a", 34, 31, 19); oval(c, "#fff6df", 31, 28, 14);
      poly(c, "#c93a3f", 36, 8, 31, 22, 38, 28, 33, 40, 37, 52, 40, 40, 44, 29, 36, 22, 40, 10);
      tower(c, 1, 40, 17, 50, ["#7a1f48", "#3d1440", "#ffb347"], 5, 8);
      tower(c, 45, 34, 18, 56, ["#7a1f48", "#3d1440", "#ffb347"], 9, 12);
      tower(c, 20, 60, 12, 30, ["#3d1440", "#241238", "#ff7a2f"], 3, 4);
      tower(c, 33, 56, 13, 32, ["#3d1440", "#241238", "#ff7a2f"], 4, 7);
    }),
    front: c => {
      rubble(c, ["#8f7a86", "#c7aeb0"], [[14, 95, 9], [24, 100, 5], [97, 96, 7], [88, 102, 4], [105, 101, 4]]);
      // 折彎的路燈
      box(c, INK, 101, 66, 4, 32); box(c, "#a997ac", 102, 67, 2, 30); box(c, INK, 91, 63, 14, 5); box(c, "#a997ac", 92, 64, 12, 2); box(c, "#ffe08a", 91, 66, 6, 3);
    },
    live(c, t) {
      drift(c, t, ["#8f7a86", "#ffcf9a"], [[20, 62, 6], [14, 44, 4], [97, 40, 6], [30, 80, 5], [90, 22, 4], [84, 78, 4]]);
      // 破門而出的大拳頭：往前頂一下，後面炸出衝擊星
      this.star ??= piece(84, 66, ["#ffe08a", "#fff6df"], 0, f => {
        for (const [k, col] of [[1, "#ffe08a"], [.68, "#fff6df"]]) { f.fillStyle = col; f.beginPath(); for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, d = (i % 2 ? .56 : i % 4 ? .82 : 1) * k; f.lineTo(42 + Math.cos(a) * 41 * d, 33 + Math.sin(a) * 32 * d); } f.fill(); }
      });
      this.fist ??= piece(48, 50, [INK, "#8c1236", "#e8313f", "#ff7a5a", "#ffc49a"], 0, f => {
        const lump = (x, y, w, h, r, col) => { f.fillStyle = col; f.beginPath(); f.roundRect(x, y, w, h, r); f.fill(); };
        lump(10, 30, 28, 20, 3, INK); lump(12, 30, 24, 20, 2, "#ffc49a"); lump(12, 36, 24, 4, 0, "#ff7a5a"); lump(12, 44, 24, 6, 0, "#ff7a5a");
        lump(1, 3, 46, 34, 9, INK); lump(3, 5, 42, 30, 7, "#8c1236");
        for (let k = 0; k < 4; k++) { const x = 3 + k * 10.6, y = [6, 4, 4, 7][k]; lump(x - 1, y - 1, 12, 21, 4, INK); lump(x, y, 10, 19, 4, "#e8313f"); lump(x + 1, y + 1, 7, 6, 3, "#ff7a5a"); lump(x + 2, y + 2, 3, 2, 1, "#ffc49a"); }
        lump(6, 21, 30, 13, 6, INK); lump(8, 23, 26, 9, 4, "#e8313f"); lump(9, 24, 18, 3, 1, "#ff7a5a");
      });
      const u = t % 2.2, hit = u < .45;
      if (hit) c.drawImage(this.star, 18, 27);
      c.drawImage(this.fist, 36, hit ? 38 : 44 + Math.round(Math.sin(t * 2)));
    },
  },
  // 來打橋牌：綠絨夜色、月亮下的小山，一手牌從門裡飛出來
  cards: {
    top: ["#2f8f5b", "#6fd07a", "#1c5c50"],
    inside: () => piece(64, 86, [INK, "#0f3a45", "#17695f", "#2f9a6e", "#8fe0a0", "#fff6df", "#ffd98a"], 36, c => {
      sky(c, "#0f3a45", "#17695f", "#2f9a6e", "#8fe0a0");
      oval(c, "#ffd98a", 45, 20, 10); oval(c, "#fff6df", 43, 18, 7);
      poly(c, "#17695f", 0, 62, 14, 46, 28, 60, 44, 42, 64, 64, 64, 86, 0, 86);
      poly(c, "#0f3a45", 0, 74, 20, 62, 42, 72, 64, 60, 64, 86, 0, 86);
      for (const [x, y] of [[10, 14], [22, 26], [16, 36], [30, 10], [56, 38]]) box(c, "#fff6df", x, y, 1, 1);
    }),
    front: c => {
      // 小樹
      box(c, INK, 14, 80, 6, 18); box(c, "#8a4b3c", 15, 80, 4, 18);
      for (const [x, y, r] of [[16, 72, 11], [9, 78, 7], [24, 79, 7]]) oval(c, INK, x, y, r + 1);
      for (const [x, y, r] of [[16, 72, 10], [9, 78, 6], [24, 79, 6]]) oval(c, "#ff8fa8", x, y, r);
      for (const [x, y, r] of [[14, 69, 6], [7, 76, 3], [22, 77, 3]]) oval(c, "#ffc9cf", x, y, r);
      chips(c, 92, 97, 3, "#e23350", "#ff8a8f");
    },
    palette: [INK, "#8a4b3c", "#ff8fa8", "#ffc9cf", "#e23350", "#ff8a8f", "#fff6df"],
    hand: [["spade", -.62], ["heart", -.31], ["club", 0], ["diamond", .31], ["heart", .62]],
    live(c, t) {
      this.fan ??= piece(80, 60, [INK, "#fff6df", "#e8cfa6", "#e23350", "#2a2148"], 0, f => { for (const [s, a] of this.hand) card(f, 40 + Math.sin(a) * 38, 58 - Math.cos(a) * 36, a, s); });
      c.drawImage(this.fan, 20, 42 + Math.round(Math.sin(t * 1.4) * 2));
    },
  },
  // 拳刃交鋒：夜色擂台，兩位本人親自站台（用遊戲裡的角色圖）
  arena: {
    top: ["#56698f", "#9db4d6", "#33426b"],
    inside: () => piece(64, 86, [INK, "#16235a", "#2446b8", "#3f7fe0", "#8fd4ff", "#e6fbff"], 40, c => {
      sky(c, "#16235a", "#2446b8", "#3f7fe0", "#8fd4ff");
      oval(c, "#e6fbff", 32, 28, 15); oval(c, "#8fd4ff", 37, 31, 4); oval(c, "#8fd4ff", 26, 23, 3);
      poly(c, "#2446b8", 0, 58, 12, 38, 20, 56, 34, 48, 50, 34, 64, 56, 64, 86, 0, 86);
      poly(c, "#16235a", 0, 70, 18, 58, 40, 68, 64, 56, 64, 86, 0, 86);
    }),
    front: c => {
      for (const [x, col, hi] of [[8, "#ff8a2f", "#ffd08a"], [104, "#3fcf8e", "#c6f9d8"]]) {
        box(c, INK, x, 58, 4, 40); box(c, "#9db4d6", x + 1, 59, 2, 38);
        poly(c, INK, x + 3, 58, x + 13, 58, x + 13, 82, x + 8, 77, x + 3, 82); poly(c, col, x + 4, 59, x + 12, 59, x + 12, 79, x + 8, 75, x + 4, 79); box(c, hi, x + 4, 59, 8, 2);
      }
    },
    palette: [INK, "#9db4d6", "#ff8a2f", "#ffd08a", "#3fcf8e", "#c6f9d8"],
    live: (c, t) => {
      const f = Math.floor(t * 6) % 6;
      if (people.p1.naturalWidth) c.drawImage(people.p1, f * 50, 0, 50, 50, 22, 56, 50, 50);
      if (people.p2.naturalWidth) { c.save(); c.translate(98, 56); c.scale(-1, 1); c.drawImage(people.p2, f * 50, 0, 50, 50, 0, 0, 50, 50); c.restore(); }
      if (t % 1.8 < .3) { box(c, "#fff6df", 59, 74, 2, 12); box(c, "#fff6df", 54, 79, 12, 2); box(c, "#ffe08a", 57, 77, 6, 6); }
    },
  },
  // 梭了啦：酒紅聚光燈、金籌碼山、一張「梭」
  stake: {
    top: ["#8c1f3f", "#e2506a", "#561238"],
    inside: () => piece(64, 86, [INK, "#3a0c2c", "#6e1236", "#a81f40", "#f2645a", "#ffd36b", "#fff0b8"], 40, c => {
      sky(c, "#3a0c2c", "#6e1236", "#a81f40", "#6e1236");
      poly(c, "#f2645a", 26, 0, 38, 0, 60, 86, 4, 86); poly(c, "#ffd36b", 29, 0, 35, 0, 48, 86, 16, 86);
      for (const [a, b] of [[0, 1], [64, -1]]) for (let i = 0; i < 3; i++) poly(c, i % 2 ? "#6e1236" : "#a81f40", a + b * i * 5, 0, a + b * (i * 5 + 5), 0, a + b * (i * 4 + 2), 86, a + b * i * 3, 86);
    }),
    front: c => { chips(c, 12, 97, 6, "#ffb52e", "#fff0b8"); chips(c, 27, 100, 3, "#e23350", "#ff9a9a"); chips(c, 94, 97, 5, "#ffb52e", "#fff0b8"); chips(c, 80, 101, 2, "#3b2a7a", "#8f7bff"); },
    palette: [INK, "#ffb52e", "#fff0b8", "#e23350", "#ff9a9a", "#3b2a7a", "#8f7bff", "#fff6df"],
    live(c, t) {
      this.card ??= piece(40, 52, [INK, "#a81f40", "#ffd36b", "#fff0b8"], 0, f => {
        f.translate(20, 26); f.rotate(-.1); box(f, INK, -17, -23, 34, 46); box(f, "#ffd36b", -16, -22, 32, 44); box(f, "#a81f40", -14, -20, 28, 40);
        f.fillStyle = "#fff0b8"; f.font = '900 24px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; f.textAlign = "center"; f.textBaseline = "middle"; f.fillText("梭", 0, 1);
      });
      c.drawImage(this.card, 40, 32 + Math.round(Math.sin(t * 1.5) * 2));
      const k = Math.floor(t * 3) % 4, [x, y] = [[36, 34], [82, 46], [40, 74], [78, 24]][k];
      box(c, "#fff0b8", x, y - 2, 1, 5); box(c, "#fff0b8", x - 2, y, 5, 1);
    },
  },
  // 斷界之拳 初代：紫色深夜，一棟大樓被攔腰打斷
  tower: {
    top: ["#574a80", "#8d7cc0", "#372c5e"],
    inside: () => piece(64, 86, [INK, "#26145a", "#4a2494", "#8b45d6", "#ff8fd0", "#ffe3f4", "#ffd36b"], 40, c => {
      sky(c, "#26145a", "#4a2494", "#8b45d6", "#ff8fd0");
      oval(c, "#ffe3f4", 14, 20, 8); oval(c, "#4a2494", 18, 17, 7);
      tower(c, 2, 58, 14, 30, ["#26145a", INK, "#ff8fd0"], 12); tower(c, 48, 50, 15, 38, ["#26145a", INK, "#ff8fd0"], 14);
      tower(c, 19, 52, 26, 40, ["#4a2494", "#26145a", "#ffd36b"], 21, 9);
    }),
    front: c => rubble(c, ["#8d7cc0", "#cfc2f2"], [[13, 97, 6], [22, 101, 4], [94, 95, 8], [104, 100, 5], [86, 102, 3]]),
    live(c, t) {
      this.half ??= piece(44, 48, [INK, "#4a2494", "#26145a", "#8b45d6", "#ffd36b"], 0, f => { f.translate(24, 24); f.rotate(.32); tower(f, -13, -17, 26, 32, ["#8b45d6", "#4a2494", "#ffd36b"], 33); });
      c.drawImage(this.half, 42, 20 + Math.round(Math.sin(t * 1.1) * 2));
      drift(c, t, ["#8d7cc0", "#ffc4f2"], [[36, 60, 4], [82, 62, 5], [50, 67, 3], [70, 66, 4], [90, 30, 4], [26, 34, 3]]);
    },
  },
  // CHAINFALL：黃昏的鑄魂工廠，披風火柴人站在門口甩巨錘
  forge: {
    top: ["#4a5a86", "#8ea0c8", "#2b3859"],
    inside: () => piece(64, 86, [INK, "#141b34", "#2b2f66", "#6b3a78", "#c9566a", "#ff9a5c", "#ffd9a0", "#fff1c5"], 40, c => {
      sky(c, "#141b34", "#2b2f66", "#6b3a78", "#c9566a", "#ff9a5c");
      // 當月亮用的大齒輪
      c.fillStyle = "#ffd9a0"; for (let i = 0; i < 12; i++) { c.save(); c.translate(38, 32); c.rotate(i * Math.PI / 6); c.fillRect(-3, -23, 6, 8); c.restore(); }
      oval(c, "#ffd9a0", 38, 32, 19); oval(c, "#fff1c5", 35, 29, 13); oval(c, "#6b3a78", 38, 32, 4);
      // 煙囪和廠房
      for (const [x, y, w] of [[4, 44, 7], [15, 52, 6], [52, 40, 8]]) { box(c, "#2b2f66", x, y, w, 46); box(c, "#141b34", x + w - 3, y, 3, 46); box(c, "#ff9a5c", x - 1, y, w + 2, 2); }
      poly(c, "#2b2f66", 0, 66, 12, 60, 12, 66, 24, 60, 24, 66, 36, 60, 36, 66, 48, 60, 48, 66, 64, 58, 64, 86, 0, 86); box(c, "#141b34", 0, 74, 64, 12);
      for (const x of [5, 17, 29, 41, 53]) box(c, "#ffd9a0", x, 69, 3, 3);
    }),
    front: c => {
      // 左邊的吊環柱、右邊的鐵砧
      box(c, INK, 10, 56, 5, 42); box(c, "#8ea0c8", 11, 57, 3, 40); box(c, INK, 10, 54, 17, 5); box(c, "#8ea0c8", 11, 55, 15, 2);
      for (const y of [59, 63]) { box(c, INK, 22, y, 4, 4); box(c, "#8ea0c8", 23, y, 2, 3); }
      oval(c, INK, 24, 71, 6); oval(c, "#49ffe1", 24, 71, 5); oval(c, INK, 24, 71, 2.6);
      poly(c, INK, 88, 88, 113, 88, 113, 95, 106, 97, 109, 105, 92, 105, 95, 97, 88, 94); poly(c, "#4a5a86", 90, 90, 111, 90, 111, 94, 104, 96, 107, 103, 94, 103, 97, 96, 90, 93); box(c, "#8ea0c8", 90, 90, 21, 2); box(c, "#ff9a5c", 98, 87, 7, 3);
    },
    palette: [INK, "#4a5a86", "#8ea0c8", "#49ffe1", "#ff9a5c"],
    // 披風火柴人：先畫一圈魂火色的邊，再疊上黑色身體
    hero: k => piece(48, 48, [INK, "#1c2747", "#49ffe1", "#fff1c5", "#ef3154"], 0, c => {
      const w = [0, 2, 3, 1][k], line = (col, lw, ...q) => { c.strokeStyle = col; c.lineWidth = lw; c.lineCap = c.lineJoin = "round"; c.beginPath(); q.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
      const body = (col, g) => { line(col, 4 + g, [26, 30], [20, 38], [18, 45]); line(col, 4 + g, [26, 30], [31, 37], [33, 45]); line(col, 6 + g, [25, 18], [26, 30]); line(col, 4 + g, [25, 19], [31, 15], [35, 9]); line(col, 4 + g, [25, 19], [19, 24], [23, 28]); c.fillStyle = col; const e = g / 2; oval(c, col, 26, 11, 6 + e, 6.4 + e); poly(c, col, 27, 4.4 - e, 13 - e * 1.6, 3 - e, 20.4 - e, 15 + e, 27, 15); };
      const cape = (col, e) => poly(c, col, 26 + e, 16 - e, 21, 15 - e, 8 - e, 20 + w - e, 2 - e, 31 + w + e, 9, 29 + w + e, 11, 35 + w + e, 17 + e, 30 + e, 24 + e, 28 + e);
      cape("#49ffe1", 1.4); body("#49ffe1", 3); cape("#ef3154", 0); body(INK, 0); box(c, "#49ffe1", 27, 9, 2, 2); box(c, "#49ffe1", 30, 9, 1, 2); box(c, "#fff1c5", 25, 21, 2, 2);
    }),
    hammer: a => piece(34, 34, [INK, "#4a5a86", "#8ea0c8", "#fff1c5", "#ff702e"], 0, c => { c.translate(17, 17); c.rotate(a); box(c, INK, -15, -3, 18, 6); box(c, "#8ea0c8", -14, -2, 16, 3); box(c, INK, -4, -12, 17, 24); box(c, "#4a5a86", -2, -10, 13, 20); box(c, "#8ea0c8", -2, -10, 13, 4); box(c, "#ff702e", 2, -3, 5, 6); box(c, "#fff1c5", 9, -10, 2, 20); }),
    live(c, t) {
      this.heroes ??= [0, 1, 2, 3].map(this.hero); this.hammers ??= Array.from({ length: 24 }, (_, i) => this.hammer(i * Math.PI / 12));
      const a = t * 3.1, hx = 71, hy = 64, at = (q, k = 1) => [60 + 41 * k * Math.cos(q), 57 + 31 * k * Math.sin(q)], [x, y] = at(a);
      for (let i = 16; i > 0; i--) { const [u, v] = at(a - i * .075), s = i > 11 ? 1 : i > 5 ? 2 : 4; box(c, i > 8 ? "#49ffe1" : "#fff1c5", u - s / 2, v - s / 2, s, s); }
      c.drawImage(this.heroes[Math.floor(t * 7) % 4], 36, 55);
      const n = 11, link = (s, col) => { for (let i = 0; i < n; i++) { const u = i / n, [bx, by] = at(a - .5 * (1 - u), u), k = 1 - u; box(c, col ?? (i % 2 ? "#fff1c5" : "#49ffe1"), bx * u + hx * k - s / 2, by * u + hy * k - s / 2, s, s); } };
      link(4, INK); link(2); c.drawImage(this.hammers[(Math.round(a / (Math.PI / 12)) % 24 + 24) % 24], Math.round(x - 17), Math.round(y - 17));
      if (Math.sin(a) > .55 && Math.cos(a) > -.2) for (let i = 0; i < 5; i++) box(c, i % 2 ? "#ff702e" : "#fff1c5", x + 6 + i * 3 - (i & 1) * 9, y + 6 - (i * 5 + t * 40) % 16, 2, 2);
    },
  },
  // CHAINRUN：黎明的屋頂上空一道鋼樑，紅圍巾火柴人掛著鎖鏈盪來盪去
  skyline: {
    top: ["#7a5f96", "#b79ad0", "#4a3a6c"],
    inside: () => piece(64, 86, [INK, "#2b2c66", "#5a4a92", "#a8659c", "#f08a94", "#ffc49a", "#fff1c5"], 40, c => {
      sky(c, "#2b2c66", "#5a4a92", "#a8659c", "#f08a94", "#ffc49a"); oval(c, "#ffc49a", 40, 44, 17); oval(c, "#fff1c5", 38, 42, 13);
      for (const [x, y, w] of [[3, 50, 7], [13, 58, 6], [24, 54, 6], [47, 52, 7], [57, 60, 6]]) { box(c, "#5a4a92", x, y, w, 40); poly(c, "#5a4a92", x - 1, y, x + w / 2, y - 11, x + w + 1, y); }
      box(c, "#2b2c66", 0, 70, 24, 16); box(c, "#ffc49a", 0, 70, 24, 1); box(c, "#2b2c66", 42, 66, 22, 20); box(c, "#ffc49a", 42, 66, 22, 1); for (const [x, y] of [[5, 75], [13, 75], [47, 71], [55, 71]]) box(c, "#fff1c5", x, y, 3, 4);
    }),
    front: c => {
      // 兩邊的屋頂、上空的鋼樑
      for (const [x, y, w] of [[4, 86, 26], [92, 82, 24]]) { box(c, INK, x - 1, y - 1, w + 2, 106 - y); box(c, "#4a3a6c", x, y, w, 104 - y); box(c, "#ffe6b0", x - 1, y, w + 2, 2); for (let i = 4; i < w - 4; i += 8) box(c, "#ffc49a", x + i, y + 7, 4, 6); }
      box(c, INK, 14, 5, 92, 9); box(c, "#7a5f96", 15, 6, 90, 6); for (let i = 0; i < 88; i += 8) { box(c, INK, 18 + i, 8, 4, 2); } box(c, "#49ffe1", 15, 12, 90, 1);
    },
    palette: [INK, "#4a3a6c", "#7a5f96", "#ffe6b0", "#ffc49a", "#49ffe1"],
    // k＝盪到哪（-1 最左、1 最右）：身體順著鎖鏈斜，圍巾和腿被慣性拖在後面
    hero: (k, v) => piece(92, 64, [INK, "#1c2747", "#49ffe1", "#fff1c5", "#ef3154"], 0, c => {
      const line = (col, lw, ...q) => { c.strokeStyle = col; c.lineWidth = lw; c.lineCap = c.lineJoin = "round"; c.beginPath(); q.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
      c.translate(46, 10); c.rotate(-k * .42); const d = -v * 6, far = g => { line(g ? "#49ffe1" : INK, 3 + g, [-1, 19], [-8 + d * .4, 24], [-13 + d * .6, 21]); line(g ? "#49ffe1" : INK, 3.6 + g, [-2, 30], [-8 + d * .5, 36], [-15 + d * .9, 40]); }, near = (col, g) => { line(col, 5.4 + g, [0, 19], [-2, 30]); line(col, 3.6 + g, [-2, 30], [6 + d * .3, 34], [4 + d * .8, 43]); line(col, 3 + g, [1, 0], [3, 9], [1, 19]); oval(c, col, -5, 12, 4.8 + g / 2); poly(c, col, -4, 7 - g / 2, -17 - g, 5 - g / 2, -9 - g / 2, 14 + g / 2); };
      line("#ef3154", 4, [-3, 18], [-11 + d, 19], [-18 + d * 1.5, 15 + Math.abs(d) * .5], [-25 + d * 1.7, 19]); far(2.4); far(0); near("#49ffe1", 2.4); near(INK, 0); box(c, "#49ffe1", -4, 11, 3, 2); box(c, "#fff1c5", -1, 21, 2, 2);
    }),
    live(c, t) {
      this.poses ??= Array.from({ length: 9 }, (_, i) => [1, -1].map(v => this.hero(i / 4 - 1, v * Math.sqrt(1 - (i / 4 - 1) ** 2))));
      const w = t * 2.3, k = Math.sin(w), a = k * .64, L = 40, at = (q, l) => [60 + Math.sin(q) * l, 13 + Math.cos(q) * l], [x, y] = at(a, L);
      for (let i = 9; i > 0; i--) { const [u, v] = at(Math.sin(w - i * .07) * .64, L + 20); box(c, i > 5 ? "#ff7ab0" : "#ffe6b0", u, v, i > 5 ? 1 : 2, i > 5 ? 1 : 2); }
      const link = (s, col) => { for (let i = 0; i <= 10; i++) { const [u, v] = at(a, L * i / 10); box(c, col ?? (i % 2 ? "#fff1c5" : "#49ffe1"), u - s / 2, v - s / 2, s, s); } }; link(4, INK); link(2);
      c.drawImage(this.poses[Math.round((k + 1) * 4)][Math.cos(w) > 0 ? 0 : 1], Math.round(x - 46), Math.round(y - 10)); box(c, "#fff1c5", 58, 11, 4, 4); box(c, "#49ffe1", 59, 12, 2, 2);
    },
  },
  // 格外：草地上一扇門，門裡是稿紙格子；糰糰從格子裡跳出來，壞點在旁邊閃
  gewai: {
    top: ["#5aa845", "#a5db69", "#8a5a3c"],
    inside: () => piece(64, 86, [INK, "#7cc4ee", "#b9e4f2", "#a9d3bb", "#f7f9f4", "#8fbf9a"], 0, c => {
      sky(c, "#7cc4ee", "#b9e4f2", "#f7f9f4"); oval(c, "#8fbf9a", 14, 80, 26, 18); oval(c, "#a9d3bb", 52, 84, 28, 24);
      for (let i = 0; i < 64; i += 10) box(c, "#a9d3bb", i, 0, 1, 86); for (let i = 4; i < 86; i += 10) box(c, "#a9d3bb", 0, i, 64, 1);
    }),
    front: c => {
      // 左邊一棵果樹、右邊彈彈菇、地上小草
      box(c, INK, 14, 70, 7, 30); box(c, "#8b5e3b", 15, 70, 5, 29); oval(c, INK, 17, 62, 14, 13); oval(c, "#4d9b4b", 17, 62, 13, 12); oval(c, "#82c866", 14, 57, 7, 5); for (const [x, y] of [[9, 63], [18, 55], [24, 65], [15, 69]]) box(c, "#e2453f", x, y, 3, 3);
      box(c, INK, 96, 88, 10, 14); box(c, "#f1dfc4", 97, 88, 8, 13); oval(c, INK, 101, 86, 12, 9); oval(c, "#e2453f", 101, 85, 11, 8); box(c, INK, 88, 88, 26, 2); for (const [x, y] of [[94, 80], [103, 82], [98, 85]]) box(c, "#fff6ea", x, y, 3, 2); box(c, INK, 98, 93, 1, 3); box(c, INK, 103, 93, 1, 3);
      for (const [x, y] of [[32, 99], [40, 103], [77, 103], [86, 100]]) { box(c, "#82c866", x, y - 4, 1, 4); box(c, "#4d9b4b", x + 2, y - 3, 1, 3); }
    },
    palette: [INK, "#8b5e3b", "#4d9b4b", "#82c866", "#e2453f", "#f1dfc4", "#fff6ea"],
    art: rows => { const P = { w: "#fff6ea", r: "#d8483f", R: "#b5372f", h: "#fbe9d2", b: "#fdfaf4", s: "#d5dcea", p: "#f7b3b0", m: "#c46a6a", E: "#2c2a3a", k: "#0d0b14", c: "#36d6c3", v: "#e8579a" }, c = canvas(rows[0].length + 2, rows.length + 2), x = c.getContext("2d"); rows.forEach((r, j) => [...r].forEach((q, i) => { if (P[q]) box(x, INK, i, j, 3, 3); })); rows.forEach((r, j) => [...r].forEach((q, i) => { if (P[q]) box(x, P[q], i + 1, j + 1, 1, 1); })); return c; },
    live(c, t) {
      this.mochi ??= this.art(["......ww........", ".....wwww.......", "....rrrrrr......", "...rrRrrRrrr....", "..rrRrrRrrRrr...", "..hhhhhhhhhhh...", ".bbbbbbbbbbbbb..", ".bbbbbbbbbbbbbb.", "bbbbbbEbbbbEbbb.", "bbbbbbEbbbbEbbbb", "bbbbpbbbmmbbpbbb", "sbbbbbbbbbbbbbbs", ".ssbbbbbbbbbbss.", "...ssssssssss..."]); this.dead ??= this.art([".kkkk.", "kkkkkk", "kkwkkk", "kkkkkk", ".kkkk."]);
      // 蹦過門檻：在空中拉長、落地壓扁
      const u = t * .8 % 1, hop = Math.abs(Math.sin(u * Math.PI)), flat = hop < .16 ? 1 - hop / .16 : 0, W = 40 + flat * 7 | 0, H = 35 - flat * 7 | 0, x = 60 - W / 2, y = 101 - H - hop * 30; oval(c, "rgba(18,10,48,.35)", 60, 101, 17 - hop * 6, 3); c.imageSmoothingEnabled = false; c.drawImage(this.mochi, Math.round(x), Math.round(y), W, H);
      const a = Math.sin(t * 1.7) * 3, k = Math.floor(t * 5) % 3; c.drawImage(this.dead, 84, Math.round(30 + a), 14, 12); for (const [i, col] of [[0, "#e2453f"], [1, "#5cc98c"], [2, "#4697de"]]) box(c, col, 80 + i * 8 + (i === k ? 2 : 0), Math.round(27 + a + (i === k ? 18 : 0)), 3, 2);
    },
  },
  // 裂地亂鬥：裂開的紫夜空，門裡是被炸出洞的地層；門前一火一冰兩個小人對打，碎石浮在兩邊
  rift: {
    top: ["#6b4a8f", "#a988d0", "#3b2a5e"],
    inside: () => piece(64, 86, [INK, "#160b38", "#4a2470", "#c2507a", "#ffe6c8", "#7a4a2a", "#5d6478", "#5fbf4a"], 30, c => {
      sky(c, "#160b38", "#4a2470", "#c2507a"); oval(c, "#ffe6c8", 46, 20, 7);
      c.strokeStyle = "#ffe6c8"; c.lineWidth = 1; c.beginPath(); c.moveTo(6, 6); c.lineTo(16, 18); c.lineTo(12, 26); c.lineTo(22, 36); c.stroke();
      box(c, "#5fbf4a", 0, 56, 64, 3); box(c, "#7a4a2a", 0, 59, 64, 10); box(c, "#5d6478", 0, 69, 64, 17);
      poly(c, "#160b38", 22, 56, 42, 56, 37, 74, 27, 74);
    }),
    front: c => rubble(c, ["#5d6478", "#9aa3ba"], [[6, 70, 6], [109, 66, 5], [14, 84, 4], [100, 82, 4]]),
    palette: [INK, "#5d6478", "#9aa3ba", "#ff5a1f", "#ffd34a", "#38b6ff", "#e8fbff", "#f4dcc8"],
    live: (c, t) => {
      drift(c, t, ["#7a4a2a", "#9a6238"], [[16, 34, 5], [102, 28, 4], [22, 52, 3]]);
      const f = Math.floor(t * 5) % 5, hit = f === 2;
      const man = (x, col, hi, face, punch, hurt) => {
        const y = 101, k = hurt ? -face : 0;
        box(c, INK, x - 4 + k, y - 21, 8, 8); box(c, "#f4dcc8", x - 3 + k, y - 20, 6, 6); box(c, col, x - 3 + k, y - 20, 6, 2); box(c, INK, x + face * 2 + k - (face < 0 ? 1 : 0), y - 17, 1, 2);
        box(c, INK, x - 2, y - 13, 5, 9); box(c, col, x - 1, y - 13, 3, 8);
        box(c, INK, x - 4, y - 5, 4, 6); box(c, INK, x + 1, y - 5, 4, 6); box(c, col, x - 3, y - 4, 2, 4); box(c, col, x + 2, y - 4, 2, 4);
        const ax = face > 0 ? x + 1 : x - (punch ? 10 : 4), aw = punch ? 10 : 4;
        box(c, INK, ax, y - 12, aw, 4); box(c, hi, ax + 1, y - 11, aw - 2, 2);
      };
      man(42, "#ff5a1f", "#ffd34a", 1, f === 1 || f === 2, false);
      man(78, "#38b6ff", "#e8fbff", -1, f === 4, hit);
      if (hit) { box(c, "#fff6df", 60, 84, 2, 10); box(c, "#fff6df", 56, 88, 10, 2); box(c, "#ffd34a", 58, 86, 6, 6); }
      if (f === 4) for (let i = 0; i < 3; i++) box(c, "#bff4ff", 52 + i * 4, 86 + (i % 2) * 3, 2, 2);
    },
  },
  // 治安不太好：霓虹夜城，門前停一台警車，紅藍警燈輪流掃過地面
  city: {
    top: ["#3f4a7a", "#7282b8", "#252c52"],
    inside: () => piece(64, 86, [INK, "#17132b", "#2f2a5c", "#6a4a92", "#e0708a", "#ffd34a", "#fff1c5"], 30, c => {
      sky(c, "#17132b", "#2f2a5c", "#6a4a92", "#e0708a"); oval(c, "#fff1c5", 47, 17, 6);
      const r = dice(9);
      for (const [x, y, w, col] of [[0, 38, 12, "#2f2a5c"], [14, 26, 11, "#17132b"], [27, 44, 10, "#2f2a5c"], [39, 32, 12, "#17132b"], [53, 42, 11, "#2f2a5c"]]) { box(c, col, x, y, w, 86 - y); for (let j = y + 4; j < 74; j += 6) for (let i = x + 2; i < x + w - 2; i += 4) if (r() < .55) box(c, "#ffd34a", i, j, 2, 3); }
      box(c, INK, 0, 76, 64, 10); for (let i = 2; i < 64; i += 12) box(c, "#ffd34a", i, 80, 6, 1);
    }),
    front: c => {
      // 路燈、三角錐
      box(c, INK, 14, 46, 4, 55); box(c, "#7282b8", 15, 47, 2, 53); box(c, INK, 13, 43, 14, 5); box(c, "#fff1c5", 19, 45, 7, 3);
      poly(c, INK, 106, 84, 113, 101, 99, 101); poly(c, "#ff7a2f", 106, 88, 110, 99, 102, 99); box(c, "#fff1c5", 104, 93, 5, 2);
    },
    palette: [INK, "#7282b8", "#fff1c5", "#ff7a2f"],
    live: (c, t) => {
      const a = Math.floor(t * 4) % 2, x = 38, y = 86;
      c.globalAlpha = .3; oval(c, a ? "#ff3b4e" : "#4d8bff", a ? 46 : 74, 103, 20, 4); c.globalAlpha = 1;
      box(c, INK, x - 1, y + 5, 46, 11); box(c, INK, x + 9, y - 2, 25, 9); box(c, "#f4f1ff", x, y + 6, 44, 4); box(c, "#2f62d9", x, y + 10, 44, 3); box(c, "#9fd0ff", x + 11, y, 9, 6); box(c, "#9fd0ff", x + 22, y, 10, 6); box(c, "#ffd34a", x + 42, y + 7, 2, 2);
      for (const w of [x + 6, x + 30]) { box(c, INK, w, y + 11, 9, 8); box(c, "#7282b8", w + 3, y + 14, 3, 3); }
      box(c, INK, x + 14, y - 6, 15, 5); box(c, a ? "#ff3b4e" : "#6b1f30", x + 15, y - 5, 6, 3); box(c, a ? "#22346f" : "#4d8bff", x + 22, y - 5, 6, 3);
    },
  },
  // 還是你嗎：一盞燈下的修理鋪，門前坐著一個換了一半零件的人
  still: {
    top: ["#2f6b5e", "#5f9c86", "#1b3a39"],
    inside: () => piece(64, 86, [INK, "#1b3a39", "#2f6b5e", "#5a3a28", "#d8432f", "#e4a13c", "#ffe39a", "#fff3dc"], 20, c => {
      sky(c, "#1b3a39", "#2f6b5e"); poly(c, "#5f8a62", 32, 16, 50, 86, 14, 86); box(c, INK, 31, 0, 2, 12); poly(c, "#d8432f", 24, 18, 28, 11, 36, 11, 40, 18); box(c, "#ffe39a", 27, 18, 10, 2);
      for (let i = 0; i < 9; i++) { const x = 5 + i % 3 * 18, y = 30 + (i / 3 | 0) * 15; box(c, "#5a3a28", x, y, 17, 14); box(c, INK, x + 1, y + 1, 15, 11); box(c, ["#d8432f", "#fff3dc", "#e4a13c"][i % 3], x + 5, y + 5, 6, 6); }
    }),
    front: c => { box(c, INK, 96, 80, 18, 21); box(c, "#7b5237", 98, 82, 14, 17); box(c, "#fff3dc", 100, 85, 10, 6); box(c, "#d8432f", 103, 87, 4, 2); },
    palette: [INK, "#7b5237", "#fff3dc", "#d8432f"],
    live: (c, t) => {
      // 每兩秒換掉一樣東西；換完一輪又從頭來過
      const n = Math.floor(t / 2) % 8, x = 58, y = 74, q = (i, a, b) => n > i ? b : a;
      box(c, INK, x - 1, y - 1, 16, 14); box(c, q(0, "#f6dfc4", "#9fb4bd"), x, y, 14, 12); box(c, q(1, "#2f2a3a", "#d9772b"), x, y - 2, 14, 5); box(c, q(2, INK, "#2f7fc4"), x + 3, y + 6, 2, 2); box(c, q(2, INK, "#2f7fc4"), x + 9, y + 6, 2, 2);
      box(c, INK, x - 3, y + 11, 20, 14); box(c, q(3, "#e4a13c", "#4f9aa8"), x - 2, y + 12, 18, 12); box(c, q(4, "#d8432f", "#f39ab0"), x - 1, y + 12, 16, 3); box(c, q(5, "#d8432f", "#eafcff"), x + 2, y + 17, 3, 3);
      box(c, q(6, "#3b3547", "#7b5237"), x + 1, y + 25, 5, 5); box(c, "#3b3547", x + 8, y + 25, 5, 5);
    },
  },
  // 還沒開的門：滿滿雜訊
  static: {
    top: ["#4b557f", "#7885b5", "#2f3659"],
    inside: () => piece(64, 86, [INK, "#1d2350", "#38406e"], 30, c => sky(c, "#1d2350", "#38406e", "#1d2350")),
    front: c => { for (const x of [16, 92]) { poly(c, INK, x + 6, 82, x + 15, 100, x - 3, 100); poly(c, "#ff8a2f", x + 6, 85, x + 12, 98, x, 98); box(c, "#fff6df", x + 3, 90, 6, 3); } },
    palette: [INK, "#ff8a2f", "#fff6df"],
    live: (c, t, clip) => clip(g => {
      const r = dice(Math.floor(t * 8) + 1);
      for (let i = 0; i < 150; i++) box(g, ["#6d7bb0", "#c3cdf2", INK][r() * 3 | 0], r() * 64, r() * 86, 1 + r() * 5 | 0, 1);
      stamp(g, ["011110", "110011", "000011", "000110", "001100", "001100", "000000", "001100"], INK, 21, 28, 4);
      stamp(g, ["011110", "110011", "000011", "000110", "001100", "001100", "000000", "001100"], "#fff6df", 20, 26, 4);
    }),
  },
  // 沒指定島的遊戲
  plain: {
    top: ["#3f6aa8", "#8fc4f0", "#27406f"],
    inside: () => piece(64, 86, [INK, "#1d2350", "#3f4fa8", "#8fc4f0", "#fff6df"], 40, c => { sky(c, "#1d2350", "#3f4fa8", "#8fc4f0"); oval(c, "#fff6df", 32, 34, 12); }),
    front: () => {}, live: () => {},
  },
};
