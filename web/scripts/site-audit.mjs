// 全站巡檢腳本：檢查所有大廳已開門遊戲的靜態檔案、《格外》資料規則，以及可選的線上站可用性。
// 用法（在 web/ 執行）：
//   node scripts/site-audit.mjs                 只跑本地靜態檢查＋規則檢查
//   node scripts/site-audit.mjs --live          加上線上站 https://bridgecard.funcy0184.workers.dev/ 全入口 HTTP 健檢
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = join(WEB_DIR, "public");
const LIVE_BASE = (process.env.SITE_URL || "https://bridgecard.funcy0184.workers.dev").replace(/\/$/, "");
const checkLive = process.argv.includes("--live");

const { GAMES } = await import("../public/hub/games.js");
const errors = [];
const warnings = [];
const ok = msg => console.log(`✓ ${msg}`);
const warn = msg => { warnings.push(msg); console.log(`△ ${msg}`); };
const fail = msg => { errors.push(msg); console.error(`✗ ${msg}`); };

// 1. 本地靜態入口與相對資源檢查
const entryHrefs = ["/", ...new Set(GAMES.filter(g => g.href).map(g => g.href.split("?")[0]))];
let checkedAssets = 0;

for (const href of entryHrefs) {
  const relPath = href.replace(/^\//, "");
  const htmlPath = relPath.endsWith(".html")
    ? join(PUBLIC_DIR, relPath)
    : join(PUBLIC_DIR, relPath, "index.html");

  if (!existsSync(htmlPath)) {
    fail(`缺少入口頁：${href}（預期 ${htmlPath}）`);
    continue;
  }
  const html = readFileSync(htmlPath, "utf8");
  const baseDir = dirname(htmlPath);
  const refs = [...html.matchAll(/(?:src|href)=["']([^"'#?]+)["']/g)].map(m => m[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:|data:|javascript:|\/\/)/.test(ref)) continue;
    if (ref === "/") continue;
    const target = ref.startsWith("/")
      ? join(PUBLIC_DIR, ref.slice(1))
      : resolve(baseDir, ref);
    const exists = existsSync(target) || existsSync(join(target, "index.html"));
    checkedAssets++;
    if (!exists) {
      // 忽略明確在 build 階段產生的檔案或動態路由（例如 /bridge/dist 等若不存在仍報警）
      if (ref.startsWith("/")) warn(`${href} 參照絕對路徑 ${ref}（本地 public/ 找不到對應靜態檔，可能是 Worker 動態路由）`);
      else fail(`${href} 找不到相對資源：${ref}`);
    }
  }
}
ok(`靜態入口檢查完成：${entryHrefs.length} 個頁面、${checkedAssets} 條資源參照`);

// 2. 《格外》資料與目錄一致性檢查
try {
  const out = execFileSync(process.execPath, [join(WEB_DIR, "scripts/gewai.mjs"), "--check"], {
    cwd: WEB_DIR,
    encoding: "utf8",
  }).trim();
  ok(`格外資料檢查：${out}`);
} catch (err) {
  fail(`格外資料檢查失敗：${err.stdout || err.stderr || err.message}`);
}

// 3. 線上站可用性與回應速度檢查（帶 --live 時啟用）
if (checkLive) {
  const liveUrls = ["/", ...GAMES.filter(g => g.href).map(g => g.href)];
  for (const path of liveUrls) {
    const url = `${LIVE_BASE}${path}`;
    const t0 = Date.now();
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
      const ms = Date.now() - t0;
      const body = await res.text();
      if (!res.ok) {
        fail(`線上站 ${path} 回應 HTTP ${res.status}（${ms}ms）`);
      } else if (!/<html|<!doctype html/i.test(body)) {
        fail(`線上站 ${path} 回傳內容不是完整 HTML（${body.length} bytes）`);
      } else {
        if (ms > 3000) warn(`線上站 ${path} 回應偏慢：${ms}ms`);
        ok(`線上站 ${path} HTTP ${res.status}（${ms}ms）`);
      }
    } catch (err) {
      fail(`線上站 ${path} 無法連線：${err.message}`);
    }
  }
}

console.log(`\n結果：${errors.length} 項錯誤、${warnings.length} 項警告`);
process.exit(errors.length ? 1 : 0);
