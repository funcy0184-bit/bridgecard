'use strict';
// =====================================================================
// V4.4 調校檔（Track A）：開局前讀 config/v44-master-tuning.json，全部數值從這裡來
//   （config/v43-tuning.json 留給 Track B 的 src/world/events.js，等 Track B 自己搬到 v44）
//   - 缺任何必要鍵、版本不對 → 不開打，畫面直接顯示哪裡有問題（不會默默用預設值）
//   - 讀到之後整份凍結，遊戲執行中不能被改；要調手感就改 JSON 重新整理
//   - 全域 TUNE：讀完之前是 null；遊戲本體（new Game）一定在讀完之後才建立
// =====================================================================
let TUNE = null;
const Tuning = {
  url: 'config/v44-master-tuning.json',
  validators: [],   // 各模組自己區段的驗證（例如 Track A 的 trackA 區段，見 src/combat/weight.js）
  freeze(o) { if (o && typeof o === 'object') { for (const v of Object.values(o)) this.freeze(v); Object.freeze(o); } return o; },
  // 直接用一份物件（測試、Debug 用）；一樣要通過驗證
  use(t) {
    const bad = [...V44.validateTuning(t), ...this.validators.flatMap(v => v(t))];
    if (bad.length) throw new Error('調校檔有問題：' + bad.join('、'));
    TUNE = this.freeze(JSON.parse(JSON.stringify(t)));
    return TUNE;
  },
  async load(url = this.url) {
    let res;
    try { res = await fetch(url, { cache: 'no-cache' }); } catch (e) { throw new Error(`讀不到調校檔 ${url}（${e.message}）`); }
    if (!res.ok) throw new Error(`讀不到調校檔 ${url}（HTTP ${res.status}）`);
    let t; try { t = await res.json(); } catch (e) { throw new Error(`調校檔 ${url} 不是合法的 JSON（${e.message}）`); }
    return this.use(t);
  },
  // 開機：讀完才建立遊戲；失敗就在畫面上說清楚，不讓玩家看到一片黑
  boot(start) {
    return this.load().then(start, e => {
      console.error(e);
      const box = document.createElement('div');
      box.id = 'bootError'; box.setAttribute('role', 'alert');
      box.style.cssText = 'position:fixed;inset:auto 16px 16px 16px;z-index:99;padding:12px 16px;background:#2a0a0e;border:2px solid #ff2236;color:#fff;font:14px/1.6 system-ui,sans-serif';
      box.textContent = '遊戲設定檔載入失敗，請重新整理。' + e.message;
      document.body.appendChild(box);
    });
  },
};
