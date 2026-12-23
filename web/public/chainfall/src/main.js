import { G } from "./ctx.js";
import { T } from "./tuning.js";
import { Game } from "./game.js";
const $ = i => document.getElementById(i);
try {
  const g = new Game({ cv: $("cv"), hud: $("hud"), touch: $("touch"), dbg: $("dbg"), pause: $("pause") });
  $("gear").onclick = () => { G.debug.toggle(); $("gear").blur(); };
  $("pause").addEventListener("pointerdown", () => { G.audio.start(); g.pause(false); });
  $("home").hidden = !location.pathname.startsWith("/chainfall"); // 放在自己網站上才有大廳可以回
  const full = $("full"), root = document.documentElement;
  if (root.requestFullscreen) full.onclick = async () => { full.blur(); try { document.fullscreenElement ? await document.exitFullscreen() : await root.requestFullscreen(); await screen.orientation?.lock?.("landscape"); } catch { /* 有些瀏覽器不給全螢幕或鎖方向 */ } }; else full.hidden = true;
  const turn = () => { g.portrait = innerHeight > innerWidth && matchMedia("(pointer: coarse)").matches; $("turn").hidden = !g.portrait; }; turn(); addEventListener("resize", turn);
  if (matchMedia("(pointer: coarse)").matches) { document.body.classList.add("phone"); G.input.setTouch(true); }
  g.start(); $("boot").remove(); setTimeout(() => $("tip").classList.add("bye"), 9000);
  window.__chainfall = { G, T }; // 給檢查腳本和主控台用
} catch (e) { console.error(e); $("boot").textContent = "遊戲沒有順利啟動，重新整理再試一次。"; }
