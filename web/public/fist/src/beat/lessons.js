// beat/lessons.js — 節奏對決互動教學：4 關，每關一個觀念。師兄（電腦）每回合固定出同一招，讓你專心學規則。
//   count(prog)：目前進度；need：幾次過關；hint(e, 這回合按了幾次)：判定後換一句提示（可省略）
export const LESSONS = [
  {
    title: "第 1 關：跟拍子出招", cpu: "scissors", interval: 0.8, accel: 1,
    tip: "聽「拍、拍、出！」。師兄這關都出 ✌️剪刀——等上面的判定條亮起來（「出！」前半拍），按 ✊石頭打他！太早按不算喔",
    goal: "贏 2 回合", need: 2, count: p => p.wins,
    hint: (e) => e.timeout[0] ? "沒按到！判定條亮著的時候按（太早、太晚都不算）" : e.win === 0 ? "漂亮！就是這個節奏，再一次！" : "師兄出 ✌️，要用 ✊ 才贏得了",
    done: "拍子抓到了。出招就是跟著第三拍按下去。",
  },
  {
    title: "第 2 關：最後按的算", cpu: "rock", interval: 0.8, accel: 1,
    tip: "師兄都出 ✊石頭。判定條一亮先按 ✌️剪刀，再趕快改按 ✋布——亮著的時候最後按的那一下才算數！",
    goal: "改招後贏 1 回合", need: 1, count: p => p.changedWins,
    hint: (e, n) => e.win === 0 && n < 2 ? "贏了，但這次沒有改招喔：先按 ✌️ 再改 ✋" : e.win !== 0 && !e.timeout[0] ? "最後停在哪一招就出哪一招，要停在 ✋" : e.timeout[0] ? "要在判定條亮著的時候按完（太早按的不算）" : "",
    done: "判定條亮著的時候都能反悔，看準了再換。",
  },
  {
    title: "第 3 關：沒出就輸", cpu: "paper", interval: 0.75, accel: 1,
    tip: "這回合什麼都不要按，看看會發生什麼事。",
    goal: "故意不出 1 次", need: 1, count: p => p.timeouts,
    hint: (e) => e.timeout[0] ? "看到了吧？沒出＝直接被打，比猜錯還慘" : "這關要忍住，什麼都不要按",
    done: "沒出招一定輸，就算猜不到也要先按一個！",
  },
  {
    title: "第 4 關：越來越快＋BREAK!", cpu: "paper", interval: 0.62, accel: 0.94,
    tip: "拍子會一回合比一回合快！師兄都出 ✋布，連贏 3 回合打出 BREAK!（一次扣 2 顆心）",
    goal: "打出 1 次 BREAK!", need: 1, count: p => p.breaks,
    hint: (e) => e.brk ? "BREAK!！這就是連勝的獎勵" : e.win === 0 ? `連勝中，再贏 ${3 - (e.streak % 3)} 回合就 BREAK!` : "輸一回合連勝就歸零，重新數 3 次",
    done: "",
  },
];
