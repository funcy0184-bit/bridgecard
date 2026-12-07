'use strict';
// =====================================================================
// V4.3／V4.4 EventBus（Track A）：Track A 派發、Track B 訂閱的唯一管道（合約：V44，包住 V4.3 的 V43C）
//   - 只接受合約定義的事件名稱（V4.4：Track A 發的 9 種＋Track B 發的 10 種）；內容每次都用合約驗證
//   - Track A 發的事件內容不合格就不送出（我們自己的錯，當場抓）；Track B 發的只記錄、照樣送出（不擋場景內部流程）
//   - 跟 Track B 的 EventBus 介面相容（on 回傳取消訂閱、emit 同步），可以直接注入 new TrackB({ bus })
//   - 同步派發；每個監聽者各自包 try/catch：特效那邊出錯不會讓戰鬥邏輯停住，錯誤照樣印到 console 讓測試抓到
//   - 事件裡再派發事件有深度上限，避免互相觸發變成無窮迴圈
// 瀏覽器：一般 <script>，全域多一個 EventBus；Node 測試用 vm 在同一個 sandbox 先跑 contracts.js 再跑這支
// =====================================================================
class EventBus {
  constructor({ validate = true, maxDepth = 8 } = {}) {
    this.validate = validate; this.maxDepth = maxDepth;
    this.subs = new Map(); this.depth = 0;
    this.count = Object.create(null); this.last = Object.create(null);
    this.problems = []; this.errors = [];
  }
  static get contract() { return typeof V44 !== 'undefined' ? V44 : V43C; }
  static known(name) { return Object.prototype.hasOwnProperty.call(EventBus.contract.ALL_EVENTS, name); }
  // 訂閱：回傳取消訂閱用的函式
  on(name, fn) {
    if (!EventBus.known(name)) throw new Error(`EventBus：沒有這個事件 ${name}（合約見 src/core/contracts.js）`);
    if (typeof fn !== 'function') throw new Error(`EventBus：${name} 的監聽者不是函式`);
    if (!this.subs.has(name)) this.subs.set(name, []);
    this.subs.get(name).push(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) { const a = this.subs.get(name); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  listeners(name) { return (this.subs.get(name) || []).length; }
  // 派發：回傳 true＝有送出（就算沒人訂閱也算送出）；Track A 事件內容不合格、或超過深度就不送，回傳 false
  emit(name, payload) {
    if (!EventBus.known(name)) { this.report(`沒有這個事件 ${name}`); return false; }
    if (this.validate) {
      const K = EventBus.contract, bad = K.validate(name, payload);
      if (bad.length) { this.report(bad.join('；')); if (K.EVENT_ORIGIN[name] === 'A') return false; }
    }
    if (this.depth >= this.maxDepth) { this.report(`${name} 事件連鎖超過 ${this.maxDepth} 層，已擋下`); return false; }
    this.count[name] = (this.count[name] || 0) + 1; this.last[name] = payload;
    const list = this.subs.get(name); if (!list || !list.length) return true;
    this.depth++;
    try {
      for (const fn of list.slice()) {          // 複製一份：監聽者在回呼裡取消訂閱也不會跳過別人
        try { fn(payload); } catch (e) { this.errors.push({ name, error: e }); if (this.errors.length > 50) this.errors.shift(); console.error(`EventBus：${name} 的監聽者出錯`, e); }
      }
    } finally { this.depth--; }
    return true;
  }
  report(msg) { this.problems.push(msg); if (this.problems.length > 50) this.problems.shift(); console.error('EventBus：' + msg); }
  reset() { this.count = Object.create(null); this.last = Object.create(null); this.problems.length = 0; this.errors.length = 0; }
}
