// 每座島：門裡的世界 inside（64×86）、島面顏色 top、前景擺設 front（畫在門前面）、會動的 live(ctx, t)
// front／live 的座標是整張島圖 120×140：門的中心 (60, 52)、地面 y≈100
import { box, dice, oval, piece, poly, sky } from "./pixel.js";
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
