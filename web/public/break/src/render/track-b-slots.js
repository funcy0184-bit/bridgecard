// =====================================================================
// 主遊戲接上 Track B（GPT）的角色作畫：把 NewCharacterRenderer（src/vfx/new-character-renderer.js，31 個動作）
// 註冊到 V44 角色渲染插槽（src/render/renderer.js 每個角色每張圖叫一次）
//   - 插槽拿到的是 Track A 的 CharacterRenderState（x＝腳底中心、y＝腳底）；Track B 的作畫要 AABB 左上角＋寬高，這裡換算
//   - 回傳 true＝畫好了（不畫骨架）；作畫丟錯 → 插槽自己拔掉改回骨架（renderer.slot），畫面不當掉
//   - 製作人實測後要用回原本的角色：預設不接（畫原本的骨架角色）；網址加 ?art=1 才接新作畫（對照用）
//   - 數值讀主調校檔的 renderer 區段（TUNE.renderer）；TUNE 在遊戲開始前讀完，這裡等它好了才註冊
// 載入：<script type="module">（index.html 最後），需要全域 V44、TUNE
// =====================================================================
import { NewCharacterRenderer } from '../vfx/new-character-renderer.js';

export function adaptState(s, f) {
  const w = f.w, h = f.h;
  return Object.freeze({ ...s, x: f.x - w / 2, y: f.y - h, w, h, color: f.ch && f.ch.color });
}

export function install(tune, v44, opts = {}) {
  if (!tune || !tune.renderer) return null;
  const art = new NewCharacterRenderer(tune);
  const fn = (ctx, state, view) => {
    const f = view && view.fighter; if (!f) return false;
    art.draw(ctx, adaptState(state, f), view.time || 0);
    return true;
  };
  if (!opts.dryRun) v44.registerCharacterRenderer(fn);
  return fn;
}

if (typeof window !== 'undefined' && /[?&]art=1\b/.test(location.search)) {
  const tryInstall = () => {
    if (typeof TUNE !== 'undefined' && TUNE && typeof V44 !== 'undefined') { install(TUNE, V44); return; }
    setTimeout(tryInstall, 50);
  };
  tryInstall();
}
