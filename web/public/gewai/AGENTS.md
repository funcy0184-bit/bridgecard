# 《格外》給 AI 的擴充手冊

你正在看一個像素生態世界。這份手冊讓你**不用讀引擎**就能加東西進去。人類也看得懂。

> 主要的遊戲是「守營地」，規則和數字在 `src/vigil.js`，說明在 `docs/RULES.md` 第一節。要加夥伴的本事或怪物改那裡的表，圖用 `web/scripts/gewai-art/night.py` 畫。這份手冊其他部分講的是「自由沙盒」（`?free=1`）的資料；格靈的圖兩邊共用。

## 三十秒看懂

- 世界由一格一格的**材質**組成（沙會堆、水會流、岩漿碰水變石頭），上面住著**格靈**。
- **格靈＝一切會被丟進世界的東西**：生物、靈體、物品、現象。全部是同一種 JSON，差別只在有沒有腦。
- 每隻格靈都有**元素**（1～2 個）和**標籤**。兩樣東西碰在一起，系統依序找：食物鏈 → 專屬彩蛋 → 標籤反應 → 元素反應。元素表 15 格全滿，所以**任何兩樣東西一定有反應**，新來的也不用另外寫。
- 行為、條件、效果都是**固定詞彙**，拿來組合就好。詞彙表在這份文件下半段。

所以新增一隻格靈，只要寫**一個檔案**。

## 檔案地圖

| 想做的事 | 改哪裡 | 要不要寫程式 |
|---|---|---|
| 加一隻生物、靈體、物品 | `data/species/<id>.json` | 不用 |
| 加兩隻之間的專屬彩蛋 | `data/interactions.json` 的 `pairs` | 不用 |
| 加一類東西的反應 | `data/interactions.json` 的 `tags`，新標籤加在 `data/tags.json` | 不用 |
| 加生態系、改地形、放建築 | `data/dimensions/<id>.json`、`data/stamps.json` | 不用 |
| 加一個新維度 | 新的 `data/dimensions/<id>.json` | 不用 |
| 加守關的大傢伙 | `data/bosses/<id>.json`，圖用 `web/scripts/gewai-art/big.py` 畫 | 不用 |
| 加材質、材質反應 | `data/materials.json`、`data/reactions.json` | 不用 |
| 加元素 | `data/elements.json`，**並且補滿**它跟每個元素的反應 | 不用 |
| 加新的行為、條件、效果 | `src/vocab.js` 寫說明，`src/brain.js` 或 `src/effects.js` 寫實作 | 要 |

規則和數字的完整說明在 [docs/RULES.md](docs/RULES.md)，現有的全部東西列在 [docs/CATALOG.md](docs/CATALOG.md)。

## 鐵律

1. **先查 CATALOG，不要重複。** 名字、梗、玩法都不要跟現有的撞。
2. **只用詞彙表裡的字。** 沒有的字會被驗收員退件。真的需要新的字，先加到詞彙表。
3. **新東西要融入食物鏈**：至少吃一種會再生的地形（`cell:`），最好也能被別人吃、或跟別人有戲。
4. **不死，只歸格。** 被吃或餓倒會散成像素塵，塵會長成草。不要加血腥、虐待、永久滅絕的內容。
5. **梗要溫柔。** 台灣口吻，好笑但不嘲笑弱勢。不用真人、真實品牌、政治人物，也不用別人的角色。
6. **圖要原創**，用文字格子畫。不要貼外部圖片或音檔。
7. **改完一定要跑檢查**（見下面），沒跑就不要說完成。不要為了通過而刪測試或放寬檢查。

## 守關的大傢伙

一個檔案一隻，引擎是 `src/boss.js`。流程固定：走近 → 夥伴自己打 → 體力剩三成牠就累了 → 玩家丟格子抓到 → 縮成小隻入隊，交出飛船零件。**不要再加第二條血、護盾或要背的規則。**

- `dim`、`biome`、`at`：站在哪個生態系的哪個位置（0～1）。`sway` 讓牠上下漂。
- `hp`：體力，四隻目前是 420～640，大約打 25～60 秒。`weak`：血條旁邊的一句話弱點。
- `keys`：`[選擇器, 招式力道, 發生時說的話]`，也就是弱點，打起來加倍、能打斷蓄力。至少三種，而且**輪到這隻時玩家去得了的地方**要找得到。
- `hits`：丟什麼物件有用。`cells`：潑什麼材質有用。
- `moves`：`warn` 蓄力秒數（至少 1.8）、`r` 紅圈半徑（0 是只對自己）、`energy` 扣體力、`effects` 用效果詞彙表、`push`、`heal`（恢復一點體力）、`cells`、`self: "blink"`。
- `part`：零件名字和 `box`（`shipfixed` 飛船圖裡歸它管的那一塊）。`opens`：打開哪些維度。`small`：縮小後變成誰。
- 圖要 `frames`、`poses.warn`、`poses.down`，三種一樣大，最大 128×128，像素大小跟一般格靈一樣，不要把小隻放大。
- 牠們不壞，只是過不去。台詞和結局都要溫柔，沒有血、沒有懲罰。

## 新增一隻格靈

1. 寫好 JSON（照下面的範例），存成任意檔案。
2. 在 `web/` 資料夾檢查並放進去：
   ```bash
   node scripts/gewai.mjs add 你的檔案.json
   ```
3. 更新清單、目錄和詞彙表：
   ```bash
   node scripts/gewai.mjs
   ```
4. 跑測試：
   ```bash
   npx vitest run test/gewai-rules.test.mjs
   ```

不能執行指令的 AI（例如聊天視窗裡的），只要輸出 JSON。使用者會在遊戲右邊的「造物」面板貼上，那裡用的是同一個驗收員。

### 完整範例

```json species
{
  "id": "elevatorfriend",
  "name": "電梯仔",
  "kind": "spirit",
  "rarity": 3,
  "text": "住在電梯裡的靈體。門快關上的時候會幫你按住，但每次都會多停一層沒有人的樓。",
  "joke": "電梯在沒人按的樓層打開。",
  "elements": ["volt", "spirit"],
  "tags": ["quiet", "container", "metal", "scary", "machine"],
  "body": { "mass": 3, "density": 1.4, "bounce": 0.05, "friction": 0.9, "gravity": 1 },
  "move": { "type": "walk", "speed": 20, "jump": 160 },
  "sprite": {
    "palette": { "m": "#9fb0bd", "d": "#6f8190", "l": "#cfdbe2", "y": "#ffd76a", "k": "#2a3440", "E": "#f4fbff" },
    "frames": [
      [
        "..mmmmmmmm..",
        "..myyyyyym..",
        ".mmmmmmmmmm.",
        ".mlllddlllm.",
        ".mlkkkkkklm.",
        ".mlkEkkEklm.",
        ".mlkEkkEklm.",
        ".mlkkkkkklm.",
        ".mlkkyykklm.",
        ".mlkkkkkklm.",
        ".mlkkkkkklm.",
        ".mddddddddm.",
        "..dd....dd.."
      ]
    ]
  },
  "home": { "dim": "ingrid", "biomes": ["overtime", "conbini"], "pop": [1, 2] },
  "diet": ["cell:metal", "cell:dust", "cell:ash"],
  "brain": [
    { "when": ["tired"], "do": "sleep" },
    { "when": ["hungry"], "do": "forage" },
    { "when": ["near:tag:worker", "chance:0.5"], "do": "approach", "with": { "to": "tag:worker", "stop": 18 } },
    { "when": ["night", "chance:0.2"], "do": "blink", "with": { "range": 120 } },
    { "when": ["always"], "do": "wander", "with": { "pace": 0.7 } }
  ],
  "voice": { "wave": "sine", "base": 660, "shape": [0, -4], "speed": 0.16 },
  "lines": {
    "shy": ["您要到幾樓"],
    "warm": ["今天也是十三樓嗎"],
    "buddy": ["你去哪，我就停哪"],
    "trip": ["這一層我沒來過"],
    "idle": ["電梯上樓", "請往裡面站"],
    "happy": ["今天沒有超載"],
    "hungry": ["需要保養"],
    "sleep": ["停在 B1"],
    "grab": ["請勿倚靠車門"],
    "pet": ["叮"],
    "land": ["到達，一樓"],
    "scared": ["緊急停止！"]
  },
  "discover": { "hint": "半夜的加班大樓，走廊盡頭那道光。", "cells": { "concrete": 60, "metal": 20 }, "time": "night" },
  "personality": "安靜、守時，其實很怕寂寞",
  "likes": ["tag:worker", "cell:metal"],
  "dislikes": ["tag:loud"],
  "tame": [
    { "type": "watch", "sec": 3, "label": "點著牠，陪牠等 3 秒" },
    { "type": "feed", "target": "cell:metal", "label": "等牠吃一點鐵板" },
    { "type": "pet", "count": 1, "when": ["night"], "label": "晚上輕輕按一下牠" }
  ],
  "produce": { "cell": "metal", "n": 3, "every": 90 },
  "teach": ["metal"],
  "skill": { "name": "幫你按住", "text": "讓一個對象停住三秒。", "cool": 14, "to": "one", "radius": 240, "rage": 25, "effects": [{ "do": "status", "id": "frozen", "sec": 3 }] }
}
```

### 每個欄位在幹嘛

| 欄位 | 必填 | 說明 |
|---|---|---|
| `id` | 是 | 2～24 個小寫英文數字。檔名要一樣 |
| `name` | 是 | 最多 10 字，不能跟別人重複 |
| `kind` | 是 | `creature`、`spirit`、`object`。物件不用寫 move、brain、diet、home |
| `rarity` | | 1～5，5 最稀有 |
| `text` | 是 | 圖鑑介紹，160 字以內。寫牠的個性，不要寫數值 |
| `joke` | | 梗的出處，給之後的人和 AI 看，遊戲裡不顯示 |
| `elements` | 是 | 1～2 個，**第一個是主元素** |
| `tags` | 建議 | 3～6 個。標籤越準，戲越多 |
| `body` | | `mass` 質量 0.1～12；`density` 密度，水是 1，小於 1 會浮；`bounce` 0～0.95；`friction` 0～1.5；`gravity` 重力倍率，`-1` 往上掉、`0` 不掉；`phase: true` 穿牆 |
| `move` | 生物必填 | `type`、`speed`（一般 20～60）、`jump`（一般 80～220） |
| `sprite` | 是 | 見下面 |
| `home` | 建議 | `dim` 維度、`biomes` 生態系、`pop: [最少, 最多]`。低於最少會有移民補上，高於最多就不再繁殖 |
| `diet` | 生物必填 | 選擇器陣列。至少一個 `cell:` |
| `fear` | | 看到就逃的東西，選擇器陣列 |
| `aura` | | 對周圍的持續影響：`{ "type", "radius", "power" }` |
| `trail` | | 走過的地方有機率變成某種材質：`{ "cell", "chance" }` |
| `onPet` | | 被摸的時候發生的效果 |
| `brain` | 生物必填 | 由上往下，第一條 `when` 全部成立的就執行。**要有 `forage`，最後一條必須是 `["always"]`** |
| `voice` | | 叫聲：`base` 音高 Hz、`shape` 每個音差幾個半音、`speed` 每個音幾秒 |
| `lines` | 建議 | 每句 24 字以內 |
| `discover` | 建議 | 棲地條件。鏡頭裡同時滿足就會被吸引來：`cells` 材質數量、`near` 附近要有誰、`time`、`dim`，以及給玩家的 `hint` |
| `asCell` | | 物件專用。讓吃某種材質的格靈也肯吃這個物件，例如果子寫 `berry` |
| `personality` | 建議 | 一句話個性，30 字以內 |
| `likes`、`dislikes` | 建議 | 選擇器或條件。遇到喜歡的加好感，遇到討厭的扣 |
| `tame` | 建議 | 收服步驟，最多 4 步，每步要有給玩家看的 `label`。順序不限，全部做到就收服。沒寫就用一般好感 |
| `produce` | | 留在營地時帶回來的東西：`cell` 或 `id` 或 `count`，加 `every` 秒數 |
| `teach` | | 收服後教玩家會畫的材質 |
| `skill` | 建議 | `name`、`text`。加上 `cool`（秒）、`to`、`effects` 就能真的按出來；`rage` 對暴走的有效；另有 `reveal` 掀霧、`turn` 改地形、`gift` 送東西 |
| `sprite.poses` | | 特別動作：`{ "名字": { "when": [條件], "rows": [...] } }`，大小跟 frames 一樣 |

### 像素圖怎麼畫

- 一個字元一個像素，`.` 是透明，其他字元對應 `palette`。每一列要一樣長。
- 寬 18～36、高 14～34 最剛好，**要有真的四肢、頭、尾巴**，不要一團圓。**面向右邊**，往左走會自動翻面。
- 眼睛用代號 `E`，直的 2 格最好看，引擎會自動眨眼和閉眼睡覺。
- 同一個顏色準備亮、中、暗三階，光從左上來。**純色塊，不要畫雜點**。**不要畫黑框**，遊戲裡沒有描邊，上緣亮邊和底部陰影會照現在的光自動加。所以剪影要好認，顏色不要太接近紫黑。
- `frames` 是站著（1 張就好，會自動呼吸），`walk` 是走路循環（建議 6 張，同尺寸），走多快就播多快。會飛會游的把整個循環放在 `frames`。
- 代號 `G` 是**發光**：不受環境光影響，暗處還會帶光暈。每隻最多一兩個地方，例如肚子裡的火、燈籠、招牌。
- 現有 21 隻的動作是用 `web/scripts/gewai-art/rig.py` 的骨架算出來的，要大改可以從那裡改。
- `anim`：`float` 上下飄、`sway` 左右擺、`none` 不要自動動作。

## 新增反應

`pairs` 是兩個特定 id 之間的彩蛋，`tags` 是一整類東西的規則。格式一樣：

```json
{ "a": "mochi", "b": "campfire", "name": "烤到膨起來", "text": "外面酥，裡面會牽絲。",
  "effects": [ { "do": "grow", "to": "a", "value": 0.12 }, { "do": "mood", "to": "a", "value": 20 } ] }
```

`to` 寫 `a`、`b` 或 `both`（預設）。`tags` 的 `a`、`b` 要寫成 `tag:xxx` 或 `any`，並加上 `chance`（0～1）。好的反應是**動作加一句話**：看得到東西動，也讀得到梗。

## 新增生態系和維度

照抄一個現有的 `data/dimensions/*.json` 來改。重點欄位：

- `gravity: [x, y]`、`bounce`、`drag`、`timeScale`、`islands`（浮島）、`shatter`（切塊亂放）
- 每個 biome：`surface` 地面高度（0 最上面、1 最下面）、`amp` 起伏、`top`／`sub`／`deep` 三層材質、`caves`、`ores`、`ponds`、`sea`、`features`（樹 `tree` 或建築 `stamp`）、`tufts`（地上小草）、`weather`（天上掉什麼）、`props`（預設放幾個物件）
- 想做立體的大地圖：`layers` 是地底各層（`depth` 從地面往下幾格、`caves`、`flood` 整層淹水、`pool` 積水、`ores` 每種 `n` 團、`guests` 住在那層的格靈），`shafts` 是直井的位置（0～1），`camp` 是營地。照抄 `ingrid.json` 最快。
- **重力一律朝下**（`[0, 正數]`）。整張顛倒或一直換方向實測會頭暈，引擎的 `flip`、`rotate` 只留給實驗，測試會擋。想要怪重力，用浮力、彈性、浮島來做。
- 新維度要回答一個問題：**這裡的物理定律跟別的地方差在哪？** 沒有差別就做成生態系就好。

建築畫在 `data/stamps.json`，也是文字格子。`layer: "back"` 是背景、走得過去，`solid` 列出哪些字要變成可以站的實體。

## 詞彙表

這一段由程式從 `src/vocab.js` 和 `data/` 產生，不要手改。

<!-- 詞彙表開始（自動產生） -->
**種類 kind**

- `creature`：生物：會餓、會累、會繁殖
- `spirit`：靈體：同生物，通常會飄或穿牆
- `object`：物件：沒有需求，但一樣有元素、標籤、氣場，一樣會互動

**移動方式 move.type**

- `walk`：走路，遇到障礙會跳
- `hop`：一跳一跳前進
- `roll`：滾動前進
- `fly`：飛，醒著時不受重力影響
- `float`：飄，慢慢上下浮
- `swim`：游泳，離開水會彈跳掙扎
- `still`：不會自己動

**元素 elements**

- `fire`（暖）：溫暖、照明、融冰，容易熱血過頭。
- `water`（水）：流動、降溫、滅火，冷起來會結冰。
- `plant`（芽）：草和土。會長、很穩，專門勸你慢一點。
- `volt`（電）：電和機械。快、麻，會啟動也會當機。
- `spirit`（靈）：飄的、怪的、好笑的，都算在這裡。

**標籤 tags**

- `soft`：軟的，可以躺
- `heavy`：重的，會壓到人
- `light`：輕的，風一吹就走
- `fragile`：易碎，玻璃心也算
- `edible`：可以吃（後果自負）
- `drink`：可以喝
- `sweet`：甜的
- `warm`：會散發熱
- `cold`：會散發冷
- `cute`：可愛，無法反駁
- `scary`：有點可怕
- `loud`：很吵
- `quiet`：很安靜
- `calm`：情緒穩定
- `sticky`：黏黏的
- `bouncy`：會彈
- `round`：圓的，會滾
- `fluffy`：毛茸茸
- `metal`：金屬材質
- `magnetic`：有吸力
- `worker`：在上班
- `lazy`：在躺平
- `tiny`：很小隻
- `big`：很大隻
- `ghost`：不完全在這個世界
- `container`：可以裝東西
- `lamp`：會發光
- `trendy`：正在紅
- `stale`：已經過氣
- `portal`：通往別的維度
- `aquatic`：水裡的
- `fishy`：魚類，貓會看它一眼
- `flying`：會飛
- `toy`：玩具、道具
- `predator`：會打獵
- `machine`：機械，會當機
- `meme`：本身就是梗
- `odd`：格子外面來的怪東西

**選擇器（diet、fear、near、to、from… 都用這套）**

- `id:<id>`：指定某一種
- `tag:<標籤>`：有這個標籤的
- `elem:<元素>`：有這個元素的
- `kind:<種類>`：生物／靈體／物件
- `cell:<材質>`：地形材質（diet、near 可用）
- `self`：同類
- `any`：任何東西
- `cursor`：玩家的游標或手指，只能用在 flee 的 from

**條件 brain[].when**

- `always`：永遠成立
- `hungry`：飽足低於 45
- `starving`：飽足低於 12
- `tired`：體力低於 25
- `lonely`：附近 90px 沒有任何夥伴
- `happy`：心情高於 70
- `sad`：心情低於 30
- `night`：晚上
- `day`：白天
- `dusk`：黃昏
- `inWater`：泡在液體裡
- `onGround`：站在地上
- `watched`：游標在 60px 內看著牠
- `crowded`：附近超過 5 個夥伴
- `near:<選擇器>`：80px 內有符合的東西，例如 near:tag:warm
- `has:<狀態>`：身上有某個狀態，例如 has:wet
- `chance:<0~1>`：擲骰子，例如 chance:0.2
- `biome:<id>`：目前在某個生態系
- `dim:<id>`：目前在某個維度
- `rain`：正在下雨
- `covered`：頭上有東西擋著
- `asleep`：睡著了
- `doing:<行為>`：正在做某個行為，例如 doing:ring

**行為 brain[].do**

- `idle`：站著發呆
- `wander`：在附近閒晃。`pace` 速度倍率，預設 1；`range` 活動範圍 px，預設 120
- `sleep`：睡到體力 90 以上，或被吵醒
- `forage`：找東西吃（依 diet），找不到就閒晃
- `approach`：走向最近的目標。`to`（必填） 選擇器；`stop` 停在幾 px 外，預設 14
- `flee`：遠離最近的目標。`from`（必填） 選擇器
- `perch`：走過去，跳到目標頭上待著。`on`（必填） 選擇器
- `school`：跟同類一起移動
- `orbit`：繞著目標轉。`around`（必填） 選擇器；`r` 半徑 px，預設 40
- `bounce`：原地一直跳
- `sprint`：全力衝刺。`pace` 速度倍率，預設 2.4
- `spin`：原地轉圈
- `blink`：瞬間移動到附近。`range` px，預設 90
- `sing`：唱歌，周圍的心情變好。`radius` px，預設 70
- `ring`：大吵大鬧，把周圍的都吵醒。`radius` px，預設 90
- `emit`：從身上掉出材質。`cell`（必填） 材質 id；`rate` 每秒幾格，預設 4
- `dig`：往下挖
- `shelter`：跑到最近的屋簷或樹下待著
- `deliver`：撿起吃的，送給附近肚子餓的

**效果 effects／onPet**

- `mood`：心情增減。`value`（必填） -100~100
- `energy`：體力增減。`value`（必填） -100~100
- `hunger`：飽足增減（加＝變飽）。`value`（必填） -100~100
- `status`：加上狀態。`id`（必填） 狀態 id；`sec`（必填） 秒數
- `cure`：移除狀態。`id`（必填） 狀態 id
- `emit`：在接觸點噴出材質。`cell`（必填） 材質 id；`n`（必填） 幾格
- `fx`：冒出小圖示。`id`（必填） 見 FX
- `push`：把兩邊推開。`value`（必填） 力道，100 輕推、300 彈飛
- `pull`：把兩邊拉近。`value`（必填） 力道
- `jump`：往上彈。`value`（必填） 力道，150 小跳、350 起飛
- `sound`：播音效。`id`（必填） 見 SOUNDS
- `say`：說話，隨機挑一句。`lines`（必填） 句子陣列
- `spawn`：生出東西。`id`（必填） 生物 id；`max` 這個維度最多幾隻，預設 6
- `swap`：兩邊交換位置
- `blink`：瞬移到附近。`range` px，預設 80
- `sleep`：讓牠睡著
- `wake`：把牠吵醒
- `recolor`：換一個隨機色相
- `grow`：變大或變小，上限 1.6、下限 0.6。`value`（必填） 例如 0.1
- `follow`：跟著對方走一陣子。`sec`（必填） 秒數
- `count`：全域計數器 +n（功德、旺氣…）。`id`（必填） 計數器名稱；`value`（必填） 加多少
- `warp`：掉進隨機的另一個維度
- `dig`：在腳下挖一個洞。`r`（必填） 半徑（格）

**狀態 status**

- `wet`（濕透）：變重，不怕火
- `burning`（著火）：亂跑、掉體力、會點燃旁邊
- `frozen`（結凍）：動不了，會滑
- `charged`（帶電）：抖動、跑更快
- `viral`（爆紅）：大家都想靠過來
- `glitched`（雜訊化）：偶爾瞬移
- `possessed`（被附身）：左右相反、飄起來
- `sticky`（黏住）：走不快、跳不高
- `zen`（入定）：情緒穩定，不會著火也不會爆紅
- `hyped`（上頭）：體力狂燒、停不下來

**氣場 aura.type**

- `push`：把東西吹開（風）
- `pull`：把東西吸過來
- `heat`：取暖：加心情，融掉結凍
- `chill`：降溫：滅掉著火
- `calm`：周圍慢慢變平靜
- `wake`：周圍睡不著
- `charge`：幫機械、電系充電
- `stabilize`：清掉雜訊化和被附身

**台詞時機 lines**

- `idle`：沒事的時候
- `happy`：心情很好
- `hungry`：肚子餓
- `sleep`：睡著
- `grab`：被抓起來
- `pet`：被摸
- `land`：摔到地上
- `scared`：嚇到
- `shy`：還不熟的時候
- `warm`：開始熟了（好奇以上）
- `buddy`：已經是夥伴
- `trip`：跟著你走進沒去過的地方

**收服步驟 tame[].type**

- `pet`：摸 count 次，可以加 when 限定時機
- `feed`：吃到 target（選擇器或 any）
- `react`：發生某個反應，key 寫 pair:甲+乙 或 tag:反應名
- `when`：when 全部成立，累積 sec 秒
- `watch`：點著牠看 sec 秒
- `ignore`：不點牠、游標也離開牠 sec 秒
- `follow`：用跟拍跟著牠 sec 秒
- `deliver`：看牠送成 count 次外送

**招式對象 skill.to**

- `one`：最近的一個對象
- `others`：附近不是夥伴的
- `party`：全隊
- `self`：自己

**小圖示 fx**：`heart` `note` `star` `smoke` `zap` `snow` `zzz` `pixel` `coin` `sweat` `anger` `question` `leaf` `ghost`

**音效 sound**：`pop` `sizzle` `zap` `chime` `boing` `splash` `glitch` `thud` `coin` `ding` `whoosh` `crunch` `wood` `alarm` `sad`

**叫聲波形 voice.wave**：`square` `triangle` `sawtooth` `sine` `noise`

**材質 cell**：`air`空氣、`soil`泥土、`grass`草皮、`stone`石頭、`concrete`水泥、`brick`磚、`sand`沙、`water`水、`ice`冰、`snow`雪、`lava`岩漿、`wood`木頭、`plank`木板、`leaf`葉子、`berry`果子、`fire`火、`smoke`煙、`steam`蒸氣、`ash`灰、`dust`像素塵、`metal`鐵板、`glass`玻璃、`neon`霓虹、`screen`螢幕、`cloth`布、`cable`電線、`jelly`果凍、`candy`糖、`syrup`糖漿、`cloud`雲塊、`crystal`水晶、`glitch`雜訊、`nullblock`缺圖方塊、`coral`珊瑚、`shroom`菇肉、`paper`金紙、`lantern`燈籠、`spark`電花、`coffee`咖啡

**維度與生態系**：`ingrid`格內（`seensea`已讀海、`laundrypeak`曬衣雪山、`alley`巷口草原、`conbini`便利森林、`deadline`明天沙漠、`overtime`加班火山）；`buffer`緩衝海（`reef`載入珊瑚礁、`trench`99% 海溝、`barrage`彈幕洋流）；`jellydream`軟糖夢（`jellyhill`果凍丘、`pillowcloud`枕頭雲、`skycanopy`高空樹冠、`alarmvalley`鬧鐘谷）；`void404`404 界（`lostpage`遺失網頁、`memegrave`過氣墳場）；`midnight`子時（`temple`廟口、`oldalley`廟後古巷、`lanternriver`燈籠河）
<!-- 詞彙表結束 -->
