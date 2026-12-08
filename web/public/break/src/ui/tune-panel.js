'use strict';
// =====================================================================
// F2 調參面板（V4.4 OVERDRIVE IMPACT）：遊戲中按 F2 開關，改的是執行中的 OI_CONFIG／C，重新整理就回到調校檔的值
//   目前只有：建築恢復時間（regen.delaySec，範圍 regen.minSec～maxSec＝5～40 秒）
//   之後 O5 的連打拼拳參數也放這裡
// 載入：一般 <script>（全域多出 TunePanel）；在 rock-combat.js 之後；Game 建構時 TunePanel.install(game)
// =====================================================================
const TunePanel = {
  el: null,
  install(g) {
    if (typeof document === 'undefined' || TunePanel.el) return;
    const R = RockCombat.P().regen;
    const el = document.createElement('div');
    el.id = 'tunePanel'; el.hidden = true;
    el.style.cssText = 'position:fixed;right:12px;top:12px;z-index:60;padding:10px 14px;background:rgba(10,10,14,.88);border:1px solid #ffd400;color:#fff;font:13px/1.6 system-ui,sans-serif;min-width:240px';
    el.innerHTML = `<b>F2 調參面板</b><br><label>建築恢復時間 <span id="tpRegenV"></span> 秒<br>
      <input id="tpRegen" type="range" min="${R.minSec}" max="${R.maxSec}" step="1" style="width:100%"></label>`;
    document.body.appendChild(el);
    const input = el.querySelector('#tpRegen'), out = el.querySelector('#tpRegenV');
    const show = () => { input.value = String(RockCombat.P().regen.delaySec); out.textContent = String(RockCombat.P().regen.delaySec); };
    input.addEventListener('input', () => { RockCombat.setRegen(Number(input.value)); show(); });
    addEventListener('keydown', e => {
      if (e.code !== 'F2') return;
      e.preventDefault(); el.hidden = !el.hidden; show();
    });
    show(); TunePanel.el = el;
  },
};
