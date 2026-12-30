// 《治安不太好》劇本：案件、檔案、推論、嫌疑人。改內容只動這裡，規則在 game.js
export const SKILLS = { lab: "搜證", force: "機動", talk: "口才" };

export const DISTRICTS = {
  bank: { name: "金融區", line: "樓很高，底線很低" },
  port: { name: "港口區", line: "貨櫃比人多，祕密比貨櫃多" },
  old: { name: "老城區", line: "屋齡六十年，八卦六十一年" },
  night: { name: "夜市區", line: "越晚越吵，越吵越香" },
};

export const OFFICERS = [
  { id: "man", name: "林小滿", skill: "lab", line: "泡麵配鑑識報告，看得津津有味", look: { hair: "#2b2140", style: "bob", top: "#3fa7a0", skin: "#f4cfae", glasses: true } },
  { id: "gu", name: "古柏", skill: "lab", line: "電腦開機比本人快", look: { hair: "#6b4a2f", style: "mop", top: "#5b6bb0", skin: "#e8b88f", glasses: true } },
  { id: "tuo", name: "阿拓", skill: "force", line: "油門跟脾氣一樣，都踩到底", look: { hair: "#1d1a2e", style: "spike", top: "#d9532f", skin: "#d99f73" } },
  { id: "rock", name: "石頭", skill: "force", line: "話很少，門很怕他", look: { hair: "#3a3344", style: "buzz", top: "#4a5468", skin: "#c98d63" } },
  { id: "fang", name: "方姐", skill: "talk", line: "嫌犯跟她聊完會想打給媽媽", look: { hair: "#8c2f3f", style: "bun", top: "#8a4a9c", skin: "#f1c6a0" } },
  { id: "mai", name: "小麥", skill: "talk", line: "菜鳥，但阿嬤們都把她當孫女", look: { hair: "#c98a3a", style: "tail", top: "#3f7fd0", skin: "#f6d6b6" } },
];

// day、hour：哪天幾點冒出來，隔天收工前沒處理就算放到爛。need：現場要同時有幾個人才壓得住（不寫＝1）
// skill：深入調查時要有這個專長在場，才找得到檔案
export const CASES = [
  { id: "scam", day: 1, hour: 8, at: "night", sev: 2, skill: "talk", title: "保證獲利老師", text: "群組裡 200 個人天天喊「感謝老師」，其中 197 個是同一支程式。剩下三個的退休金不見了。", file: "phone" },
  { id: "fire", day: 1, hour: 8, need: 2, at: "old", sev: 3, skill: "lab", title: "凌晨三點的火", text: "老公寓樓梯間起火，幸好阿嬤起床上廁所發現。這條街今年第四次了。", file: "receipt" },
  { id: "claw", day: 1, hour: 12, at: "night", sev: 1, skill: "force", title: "娃娃機整台不見", text: "不是娃娃被夾走，是整台機器被夾走。老闆說他不生氣，只是很佩服。", file: "claw" },

  { id: "box", day: 2, hour: 8, need: 2, at: "port", sev: 2, skill: "force", title: "會響的貨櫃", text: "碼頭有個貨櫃整晚在震動。工人說裡面有鬼，鬼的來電答鈴還很新。", file: "bill" },
  { id: "race", day: 2, hour: 11, need: 3, at: "bank", sev: 2, skill: "force", title: "金融大道甩尾賽", text: "半夜兩點十二台改裝車繞圈，輪胎聲把整區的保全都吵成了粉絲。", file: "race" },
  { id: "aunt", day: 2, hour: 14, at: "old", sev: 1, skill: "talk", title: "廣場舞音量戰爭", text: "兩團廣場舞互相加大音量，目前已升級到舞台喇叭。居民表示耳朵先走了。", file: "dance" },

  { id: "flow", day: 3, hour: 8, at: "bank", sev: 2, skill: "lab", title: "走太快的三百萬", text: "銀行通報一筆錢每個月進來又出去，準時得像上班。比你準時。", file: "bank" },
  { id: "threat", day: 3, hour: 9, at: "old", sev: 2, skill: "talk", title: "門縫裡的信", text: "整排老房子都收到同一封信，沒有署名，字倒是滿漂亮的。住戶不太敢講。", file: "letter" },
  { id: "kid", day: 3, hour: 13, at: "night", sev: 1, skill: "talk", title: "網紅「被綁架」直播", text: "綁匪很有禮貌，還會提醒觀眾按讚訂閱。開播兩小時，沒有人報警，只有人刷禮物。", file: "stream" },

  { id: "dock", day: 4, hour: 8, need: 3, at: "port", sev: 3, skill: "force", title: "碼頭圍毆", text: "一個小弟被自己人打到送醫。他只說一句：「我看到不該看的車。」", file: "witness" },
  { id: "dust", day: 4, hour: 10, at: "old", sev: 1, skill: "lab", title: "檔案室漏水", text: "分局舊檔案室天花板漏水，老鼠都撤離了。聽起來不像案子，但有人半夜來搬過箱子。", file: "stamps" },
  { id: "gym", day: 4, hour: 13, at: "bank", sev: 2, skill: "talk", title: "健身房捲款跑路", text: "收完十年會費，隔天人去樓空，只剩一台跑步機還在跑。", file: "gym" },

  { id: "cctv", day: 5, hour: 8, at: "night", sev: 2, skill: "lab", title: "夜市監視器被剪線", text: "只有一支被剪，而且只剪禮拜四那晚。小偷通常沒這麼挑日子。", file: "footage" },
  { id: "theft", day: 5, hour: 11, need: 2, at: "port", sev: 2, skill: "force", title: "冷凍鮪魚失竊", text: "三百公斤的魚從冷凍庫走出去。現場留下一道很滑的線索。", file: "tuna" },
  { id: "fake", day: 5, hour: 14, at: "bank", sev: 1, skill: "lab", title: "假的假名牌", text: "有人投訴買到的仿冒包「仿得不夠像」，要求警方替他主持公道。", file: "bag" },

  { id: "acct", day: 6, hour: 8, at: "bank", sev: 3, skill: "talk", title: "想自首的會計", text: "晨光基金會的會計坐在大廳三小時了。她說只想跟一個看起來不會害她的人講話。", file: "ledger" },
  { id: "brawl", day: 6, hour: 12, need: 3, at: "night", sev: 2, skill: "force", title: "臭豆腐地盤戰", text: "兩攤臭豆腐搶同一個轉角，一方出動辣椒醬。空氣品質已達紅色警戒。", file: "tofu" },

  { id: "march", day: 7, hour: 8, need: 3, at: "old", sev: 2, skill: "talk", title: "老城住戶上街", text: "住戶舉著「我家不賣」走上街頭，隊伍很長，便當很香。需要人去聽他們說話。", file: "march" },
  { id: "speed", day: 7, hour: 12, need: 3, at: "port", sev: 2, skill: "force", title: "連夜搬空的倉庫", text: "三台貨車急著出城，司機說在幫朋友搬家。朋友好像很怕天亮。", file: "truck" },
];

// 檔案庫。main：主線證物；其他是生活。keys 只給測試用：確認每條推論都真的有共同線索
export const FILES = {
  phone: { kind: "證物", title: "車手的手機", main: true, text: "上游暱稱「老K」，只在<b>每週四晚上九點</b>傳訊息。被害人的錢全匯進同一個戶頭，戶名：<b>晨光基金會</b>。" },
  receipt: { kind: "證物", title: "燒剩一半的發票", main: true, text: "買了二十桶去漬油。抬頭還看得清楚：<b>明日開發</b>。都要做壞事了，還記得報帳。" },
  bill: { kind: "證物", title: "貨櫃提單", main: true, text: "申報品名「愛心二手衣」，裡面是三千支詐騙用的手機。收件人：<b>晨光基金會</b>。" },
  bank: { kind: "證物", title: "銀行流水", main: true, text: "明日開發每月捐三百萬給晨光基金會。錢一到，就在<b>週四晚上</b>被人領走，一毛不剩，領的人戴帽子。" },
  letter: { kind: "證物", title: "沒署名的信", main: true, text: "「月底前簽字，不然下次燒的不是樓梯。」信裡附了一份買賣契約，買方欄印著<b>明日開發</b>。" },
  witness: { kind: "口供", title: "小弟的口供", main: true, text: "「老K我沒見過臉。他開一台<b>深藍色轎車，左後燈是破的</b>。車停在哪？停在我們最不敢去的地方。」" },
  stamps: { kind: "舊檔", title: "被搬剩的舊案箱", main: true, text: "五年來十一件老城縱火，全部當週就「提前結案」。每份都夾著一張「上面關切」的便條，蓋同一顆章，<b>右上角缺了一小塊</b>。名字被水泡糊了。" },
  footage: { kind: "證物", title: "隔壁攤的監視器", main: true, text: "週四 21:04，一台<b>左後燈破掉的深藍轎車</b>離開夜市。跟到最後一個鏡頭，它開進市警大樓，停在<b>P-07</b> 車位。" },
  ledger: { kind: "口供", title: "會計的帳本", main: true, text: "「來領錢的人從來不簽名，只蓋章。」她翻開帳本，每一頁的章，<b>右上角都缺了一小塊</b>。" },
  parking: { kind: "內部", title: "市警大樓車位表", main: true, text: "總務處寄來的，提醒大家不要亂停。P-01 指揮官（你）、{seats}、P-12 垃圾車。" },

  claw: { kind: "雜件", title: "娃娃機的下落", text: "找到了，在小偷家客廳。他說每天夾不到太痛苦，不如直接帶回家。他還是沒夾到。" },
  race: { kind: "雜件", title: "甩尾賽報名表", text: "十二位選手都填了真名、電話和血型。主辦人說這樣比較有制度。" },
  dance: { kind: "雜件", title: "廣場舞和平協議", text: "甲團週一三五，乙團週二四六，週日合跳。方圓三百公尺終於聽得到鳥叫。" },
  stream: { kind: "雜件", title: "直播後台紀錄", text: "綁匪是他表弟，贖金是業配。表弟時薪一百九，沒有加班費，後來成為本案關鍵證人。" },
  gym: { kind: "雜件", title: "健身房會員名冊", text: "三千名會員，去過超過兩次的有四位。其他人聽到倒閉，反而鬆了一口氣。" },
  tuna: { kind: "雜件", title: "鮪魚去向", text: "被一群野貓的飼主買走了。貓不願意透露來源。" },
  bag: { kind: "雜件", title: "假包鑑定書", text: "鑑定結果：確實仿得不像。商標拼錯三個字母，還多縫了一條背帶。" },
  tofu: { kind: "雜件", title: "臭豆腐停戰書", text: "雙方同意合開一攤，店名叫「和氣生臭」。生意翻倍，鄰居搬走。" },
  donate: { kind: "剪報", title: "高議員的捐款剪報", text: "明日開發捐了五十萬競選經費，議員笑得很開心。旁邊小字：已依法申報。" },
  gala: { kind: "剪報", title: "基金會晚會合照", text: "白執行長在台上落淚：「我們帳目絕對透明。」帳目確實很透明，因為根本看不到。" },
  march: { kind: "口供", title: "住戶的聯名信", text: "「我們報案報了五年，每次都說已結案。這次有人來聽，謝謝。」後面有八十七個簽名。" },
  truck: { kind: "雜件", title: "貨車上的紙箱", text: "滿滿的「晨光基金會」背心，全新，沒拆封。原來他們從來沒打算出門做善事。" },
};

// 不用辦案就會進檔案庫的東西（當天晚上）
export const MAIL = { 2: ["donate"], 4: ["gala"], 5: ["parking"] };

export const LINKS = [
  { id: "front", pair: ["phone", "bill"], ask: "詐騙集團背後是誰的戶頭？", title: "基金會是人頭", text: "收錢的是晨光基金會，收手機的也是晨光基金會。它做的唯一善事，就是把線索留給你。" },
  { id: "evict", pair: ["receipt", "letter"], ask: "誰想把老城的人趕走？", title: "縱火是為了收房子", text: "明日開發先放火，再送契約。房價是被燒低的。" },
  { id: "thursday", pair: ["phone", "bank"], ask: "為什麼總是禮拜四？", title: "週四是老K的發薪日", text: "週四晚上領現金，週四晚上發指令。領錢的那個人，就是老K。" },
  { id: "car", pair: ["witness", "footage"], ask: "老K的車停在哪裡？", title: "車開進了警局", text: "黑道最不敢靠近的地方，就是你每天上班的地方。老K在市警大樓有固定車位。" },
  { id: "slot", pair: ["footage", "parking"], ask: "那個車位是誰的？", title: "P-07 是{seat}", text: "{gotcha}" },
  { id: "seal", pair: ["stamps", "ledger"], ask: "那顆缺角的章還蓋在哪裡？", title: "同一顆章", text: "把十一件縱火案壓下來的章，也蓋在領錢的帳本上。壓案和收錢的，是同一個人，也就是老K。" },
];

// 老K每一輪換人：第一輪是副局長，之後照順序輪。seat＝車位表上的寫法，gotcha＝認出他的那一刻
export const CULPRITS = {
  wei: { seat: "魏副局長", gotcha: "那個每天早上叫你「先結案再說」的人。", truth: "他說他只是想讓數字好看一點，說得很小聲。" },
  bai: { seat: "白執行長", gotcha: "台上哭得最真的那位，連車位都是用「公益」名義申請的。", truth: "這次她沒有哭，只問記者有沒有拍到她比較好看的那一側。至於魏副局長，查過了，他真的只是很愛數字。" },
  gao: { seat: "高議員", gotcha: "什麼問題都說「再研究」，原來他研究的是怎麼壓下來。", truth: "他說這件事需要再研究。你說不用，已經研究完了。至於魏副局長，查過了，他真的只是很愛數字。" },
  shen: { seat: "沈董事長", gotcha: "捐了一台影印機，換到一個車位。整座老城的房子，就是從這裡開始燒的。", truth: "他問你要不要一戶，可以算你便宜。你把他的話也寫進筆錄。至於魏副局長，查過了，他真的只是很愛數字。" },
};
export const SUSPECTS = [
  { id: "gao", name: "高守義", job: "市議員", line: "什麼剪綵都到，什麼問題都「再研究」", look: { hair: "#4b4b58", style: "slick", top: "#2c3a6b", skin: "#eec39a", tie: "#d0392b" } },
  { id: "shen", name: "沈富國", job: "明日開發董事長", line: "他說他愛老城，愛到想整片買下來", look: { hair: "#22202c", style: "slick", top: "#5b3b22", skin: "#dba67c", tie: "#e8b13a" } },
  { id: "wei", name: "魏長青", job: "副局長", line: "每天早上都來關心你的結案率", look: { hair: "#8d8f9c", style: "slick", top: "#1f3563", skin: "#e6b58c", glasses: true, tie: "#2b2140" } },
  { id: "bai", name: "白若水", job: "晨光基金會執行長", line: "講到弱勢會哭，講到帳目會咳嗽", look: { hair: "#33222c", style: "bob", top: "#e9e2d4", skin: "#f6d9c2" } },
];

// 魏副局長的早安問候。他每天都在叫你把案子壓掉，這就是線索
export const MEMOS = {
  1: "指揮官早！新官上任，數字最重要。案子先結再說，細節沒人看的啦。",
  2: "昨天辛苦了。老城那種小火，年年都有，不用太認真。",
  3: "今晚上面要看期中業績，沒到 {mid} 會很難看。真的來不及，吃掉一兩件，我不會講的。",
  4: "碼頭的事是他們內部矛盾，建議不要介入。檔案室漏水我會處理，你別去，灰塵多。",
  5: "聽說你最近在看監視器？那台舊了，畫面不準啦。早點休息。",
  6: "那個會計精神狀況不太好，她講什麼聽聽就好。",
  7: "最後一天了。業績 {goal} 分就能風光交差，其他的，有些事不知道比較幸福。",
};

export const ENDINGS = {
  truth: { stamp: "真相大白", title: "天亮了", text: "六台警車把深藍轎車圍在路中間，{K}熄了火。{truth}隔天，老城區有人在門口擺了一張桌子，請整個分局吃早餐。蛋餅很燙，你吃得很慢。" },
  weak: { stamp: "證據不足", title: "他提早退休了", text: "你指對了人，但證據兜不起來。{K}笑著宣布退休，還跟你握了手。那台深藍轎車開出停車場，左後燈還是沒修。" },
  escape: { stamp: "被他跑了", title: "只差一個路口", text: "深藍轎車衝出城的時候，左後燈閃了一下，像在跟你說再見。證據全都有，人沒了。{K}的通緝照貼滿全城，拍得還滿好看的。" },
  wrong: { stamp: "抓錯人", title: "全城都在看你道歉", text: "你在記者會上念錯了名字。真正的老K坐在台下第一排，幫你鼓掌，掌聲還是最大的那個。" },
  award: { stamp: "績優單位", title: "年度績優單位", text: "你拿到一座很重的獎盃。數字很漂亮，報表很厚，頒獎人是{K}。夜裡老城又燒了一次，當週就結案了。" },
  desk: { stamp: "調職", title: "去管停車場", text: "業績沒達標，又說不出為什麼。你被調去市警大樓管停車場。上班第一天，你發現 P-07 那台車，左後燈是破的。" },
  fired: { stamp: "下台", title: "引咎辭職", text: "民心歸零。「指揮官下台」連續三天熱搜第一，第二名是你的辭職信錯字。" },
  chaos: { stamp: "失控", title: "城市已讀不回", text: "四個區都亂成一團，連小偷都抱怨環境太差。你交出識別證的時候，識別證也被偷了。" },
};

// 網友留言
export const CHATTER = {
  quick: ["結案速度比我叫外送還快，有點不安", "所以抓到的是主謀，還是剛好路過的？", "效率很高，細節很少，很像我的期末報告"],
  deep: ["居然真的有人在查案，我截圖了", "今天的警察有做功課欸", "我阿嬤說那個警察很有耐心，問有沒有對象"],
  bury: ["報案三天，得到一句「有收到」", "案件：已讀。警察：不回。"],
  boom: ["之前報過案啊！說沒這件事欸？", "吃案吃到吐出來了，建議少油少鹽"],
  expire: ["案子放到都可以釀酒了", "警察是不是在等它自己好"],
  ticket: ["停 30 秒也開？我的愛不只 30 秒，罰單卻是", "業績到了，心也涼了"],
  patrol: ["巷口有警察，今晚敢去倒垃圾了", "巡邏大哥幫我撿到機車鑰匙，給推"],
  calm: ["今天沒什麼事，好不習慣", "平安就是福，沒事就是爽"],
  incident: ["剛報案警車就到，是住在隔壁嗎", "支援來得比我朋友還快"],
  missed: ["等到警察來，壞人都退休了", "我打給警察，警察叫我保重"],
};

// 突發狀況：當天冒出來、有時限，人沒到就算漏接
export const INCIDENTS = [
  { title: "搶匪騎腳踏車逃逸", need: 2 }, { title: "醉漢跟路燈吵架", need: 1 }, { title: "機車行被砸店", need: 2 }, { title: "扒手鑽進人群", need: 1 },
  { title: "兩車擦撞，四人對嗆", need: 1 }, { title: "有人翻牆進學校", need: 1 }, { title: "屋頂有可疑人影", need: 1 }, { title: "超商被拿香蕉搶劫", need: 1 },
  { title: "二十人街頭對峙", need: 3 }, { title: "貨車強行闖關", need: 2 }, { title: "公園地下賭局", need: 2 }, { title: "神祕包裹滴答響", need: 2 },
];

// 目擊者看到的東西：[真的, 唬爛的]。時間和他當時在幹嘛由 witness.js 接上。
// 兩句都要合理：好不好笑不能洩漏誰在唬爛，破綻只在作息
export const SAW = {
  scam: ["有人幫一整排手機充電，每支都在自動傳貼圖", "老師本人在路邊發名片，還親自教人看線圖"], fire: ["有人提著好幾桶東西進樓梯間，桶子上還貼著收據", "有個小孩拿仙女棒在樓下玩，火星飄進去了"], claw: ["兩個人用推車推走一台娃娃機，推得很小心", "老闆自己把娃娃機搬回家，說要給女兒當生日禮物"],
  box: ["貨櫃裡傳出一堆不同的手機鈴聲", "搬運工躲在貨櫃裡看球賽，手機開很大聲"], race: ["有人在路邊發號碼牌給改裝車，還要大家填資料", "幾個年輕人用無線電約時間，一個大人都沒有"], aunt: ["兩團的人各搬了一組新喇叭，都蓋著布", "一位阿姨自己騎三輪車把舊喇叭載去回收"],
  flow: ["一個戴帽子的人提著很重的袋子從銀行側門出來", "保全把鈔票裝進便當袋，說是要繳會費"], threat: ["有人一戶一戶塞信封，走路很快，皮鞋很亮", "是隔壁鄰居寫的，為了停車位吵很久了"], kid: ["「綁匪」中途出來幫人質買珍珠奶茶", "有兩個陌生人把他架上一台白色廂型車"],
  dock: ["一台深色轎車開走之後，他們才開始打", "為了搶一個車位，兩邊的司機先動手"], dust: ["有人半夜搬箱子進去，出來時箱子是空的", "清潔公司的人來過，把檔案都載去掃描"], gym: ["老闆把跑步機一台一台搬上貨車，只剩一台搬不動", "老闆半夜打包行李，說中了樂透要去環島"],
  cctv: ["有人搭梯子只剪了一條線，剪完還把梯子歸位", "一台卡車倒車撞到桿子，司機看一眼就跑了"], theft: ["有人推著冰桶走，後面跟了一整排貓", "餐廳的人開發票買走的，還多給了小費"], fake: ["老闆在車上邊縫邊賣，縫錯了還拆掉重來", "一位貴婦來退貨，說買到的其實都是真的"],
  acct: ["她抱著一本很厚的帳本，走三步就回頭看一次", "她在門口跟男朋友吵架，根本沒帶東西"], brawl: ["兩邊老闆先互相試吃，才吵起來的", "有客人故意在兩攤之間挑撥，講完就溜了"], march: ["有人站在對街，把每個走上街的人都拍下來", "帶頭的人拿著名單點名，每個人都領了錢"], speed: ["三台貨車都沒開大燈，箱子上印著同一個標誌", "是三台救護車在趕路，只是忘了開警示燈"],
};

// 現場演出（畫法在 art.js 的 scene）；沒寫到的就是採證
export const SHOWS = {
  fire: "fire", race: "race", aunt: "music", kid: "live", dock: "fight", dust: "leak", theft: "thief", brawl: "fight", march: "crowd", claw: "thief", box: "box",
  "搶匪騎腳踏車逃逸": "thief", "醉漢跟路燈吵架": "drunk", "機車行被砸店": "fight", "扒手鑽進人群": "thief", "兩車擦撞，四人對嗆": "fight", "有人翻牆進學校": "thief", "屋頂有可疑人影": "thief", "超商被拿香蕉搶劫": "thief", "二十人街頭對峙": "crowd", "貨車強行闖關": "race", "公園地下賭局": "table", "神祕包裹滴答響": "box",
};

// 無線電回話
export const RADIO = {
  go: { man: "收到，泡麵先放著。", gu: "導航開好了，出發。", tuo: "已經在路上了。", rock: "嗯。", fang: "好，我去聊聊。", mai: "收、收到！" },
  chase: { man: "看到車了！", gu: "他的路線我算出來了。", tuo: "跟緊了跟緊了！", rock: "來。", fang: "這次換我請他下車。", mai: "我、我擋住他！" },
  home: { man: "回去補眠。", gu: "收隊，電腦還沒關。", tuo: "這麼快就叫我回去？", rock: "回。", fang: "順路買個飲料。", mai: "呼，回家了！" },
  tired: "我真的跑不動了，可以回總部躺一下嗎？",
};
