// vitest 只收 test/ 底下的測試；scripts/ 裡是用 node:test 寫的腳本型測試（例如斷界之拳 Track B 的
// scripts/break-track-b.test.mjs），要用 node --test 跑，交給 vitest 會變成「找不到測試」而整體失敗
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "scripts/**"] },
});
