// ES Module 入口：import api from './archetypeSkillUpgrades.mjs'
// （先在頁面用一般 <script> 載入 game.js；本檔只是把全域模組轉成 ES export）
import './archetypeSkillUpgrades.js';

const api = globalThis.OverdriveSkillUpgrades;
export default api;
export const config = api.config;
export const install = api.install;
export const isOverdriveFlow = api.isOverdriveFlow;
export const getArchetypeVisualState = api.getArchetypeVisualState;
