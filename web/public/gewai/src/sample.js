// 「看範例」用的格靈，也是測試驗收員用的標準答案
export const SAMPLE = {
  id: "umbrellabat", name: "開傘怪", kind: "creature", rarity: 2, elements: ["water", "spirit"], tags: ["light", "cute", "flying"],
  text: "被忘在便利商店門口的透明傘。晴天的時候縮成一團生悶氣，一碰到水就整隻張開，開心到飄起來。",
  joke: "全台灣都有一把被拿錯的傘。",
  body: { mass: 0.5, density: 0.4, bounce: 0.2, friction: 0.6 }, move: { type: "float", speed: 30, jump: 90 },
  sprite: { anim: "float", palette: { b: "#5fa8dc", l: "#bfe4f7", d: "#3f7fb4", k: "#54606e", r: "#e0574f", E: "#1f2a3a" }, frames: [["......kk......", "....bbbbbb....", "..bbllbbbbbb..", ".bllbbbbbbbbb.", "bblbbbbbbbbbbb", "bbbbEbbbbEbbbd", "bbbbEbbbbEbbbd", "dbbdbbddbbdbbd", "d..d..kk..d..d", "......kk......", "......kk......", "......kk......", "......kk..r...", "......krrrr..."]] },
  home: { dim: "ingrid", biomes: ["conbini"], pop: [1, 3] }, diet: ["cell:water", "cell:snow"],
  brain: [{ when: ["tired"], do: "sleep" }, { when: ["hungry"], do: "forage" }, { when: ["near:cell:water"], do: "bounce" }, { when: ["day", "chance:0.4"], do: "idle" }, { when: ["always"], do: "wander" }],
  voice: { wave: "triangle", base: 620, shape: [0, 5, 9], speed: 0.07 },
  lines: { idle: ["今天會下雨嗎", "我主人是誰"], happy: ["啪！（張開）"], hungry: ["想淋雨"], sleep: ["收傘中"], grab: ["不要拿錯把"], pet: ["抖一抖"], land: ["傘骨斷了"], scared: ["颱風！"] },
  discover: { hint: "便利商店門口積一點水，會有一把傘自己站在那裡。", cells: { water: 40, concrete: 30 } },
};
