'use strict';
// =====================================================================
// V4.3 物理抓投（Track A）：E 仲裁、攜帶、拖行、放人、嵌牆宿主
// 數值全部來自 config/v44-master-tuning.json（grabAndEmbed 共用區段＋trackA.grab）
//
// 防卡死四鐵律
//   1 被抓的人關掉碰撞（ghost）、每步釘在持有者的錨點上，不跑自己的物理
//   2 放人之前從持有者往錨點打一條安全射線：錨點在牆裡就沿射線退回最後一個空的位置，放開的速度改成背離牆面
//   3 解綁只在持有者的 Carry OnExit 做（releaseGrab 在狀態機切換中才真的解綁）；
//     雙向心跳：每步持有者確認對方還是 Grabbed 且指向自己、被抓者確認持有者還在攜帶且指向自己，任何一邊不對就自己脫離
//   4 嵌牆記住宿主方塊（embedHost）＋上限 wallEmbedMaxSec：宿主被打掉（舊格子變空，或收到 BLOCK_INVALIDATED）或時間到 → 下一步彈出成 AirFall
//
// V4.4 擴充（C4）：攜帶中
//   方向＋E：八方向猛擲（第一版的投擲力道：1400＋戰勢 × 13＋持有者速度 × 0.3）
//   W＋E（只按上）：高拋——對手直直往上飛 tossRisePx，落回持有者面前；tossWindowSec 內持有者用 K 蓄力招（拳或衝擊波）
//                  打到還在空中的他＝全壘打：擊退 × homeRunKbScale、角度固定往前上 homeRunAngleDeg、穿透至少 homeRunMinTier
//   S＋E（只按下）：灌籃——往正下方砸，力道 × dunkKbScale，持有者離地越高越重（跟俯衝重砸同一套 trackA.dive）；命中標記 dunk（臨界擊潰用）
//   K：零距離爆轟（第一版就有，重擊層頓幀 8 幀）
//   攜帶時間到：對手爆氣彈開——對手往前彈 burstVx／burstVy，持有者往後退 burstRecoilVx 並短暫 ClashRecoil（不是無聲放手）
// 載入：一般 <script>（全域多出 Grab、CARRY_STATES）；需要 contracts.js、tuning.js、config.js、util.js
// =====================================================================
const CARRY_STATES = new Set(['CarryOpponent', 'CarryDashDrag']);
const Grab = {
  KEYS: ['anchorX', 'anchorY', 'releaseVx', 'releaseVy', 'rayStepPx', 'embedPopVx', 'dragScrapeForce',
    'tossRisePx', 'tossVx', 'tossWindowSec', 'homeRunKbScale', 'homeRunAngleDeg', 'homeRunMinTier', 'dunkKbScale', 'burstVx', 'burstVy', 'burstRecoilVx'],
  // 抓到這些狀態的人＝破防／拉牆，攜帶時間用 carryExtendedDurationSec
  EXTENDED: new Set(['block', 'blockstun', 'parry', 'embedded']),
  // 同時有好幾個可以抓的目標時，優先抓防禦中、受擊中、嵌牆中的
  PREFER: new Set(['Guard', 'Hitstun', 'WallEmbedded']),

  validate(t) {
    const a = t && t.trackA && t.trackA.grab, bad = [];
    for (const k of Grab.KEYS) if (!a || typeof a[k] !== 'number' || !Number.isFinite(a[k])) bad.push(`缺數值 trackA.grab.${k}`);
    return bad;
  },
  P(t = TUNE) { return t.trackA.grab; },
  startupSec(t = TUNE) { return t.grabAndEmbed.grabStartupFrames / 60; },
  immunitySec(t = TUNE) { return t.grabAndEmbed.grabImmunitySec; },
  carrySec(victimLegacy, t = TUNE) {
    const G = t.grabAndEmbed;
    return Grab.EXTENDED.has(victimLegacy) ? G.carryExtendedDurationSec : G.carryDurationSec;
  },
  embedMaxSec(t = TUNE) { return t.grabAndEmbed.wallEmbedMaxSec; },

  // ---------- E 仲裁：抓人 ----------
  // 抓得到：沒倒、沒被抓、過了抓取免疫、在範圍內
  grabbable(h, o) {
    return !!o && o !== h && !o.ko && !o.grabbedBy && h.g.time >= o.grabSafe && Math.hypot(o.x - h.x, o.y - h.y) < C.IMPACT.GRAB_RANGE;
  },
  // 從候選人裡挑一個：先挑防禦／受擊／嵌牆的，再挑最近的
  pick(h, list) {
    let best = null, bestKey = Infinity;
    for (const o of list) {
      if (!Grab.grabbable(h, o)) continue;
      const key = (Grab.PREFER.has(o.sm.state) ? 0 : 1e6) + Math.hypot(o.x - h.x, o.y - h.y);
      if (key < bestKey) { best = o; bestKey = key; }
    }
    return best;
  },

  // ---------- 鐵律 1：錨點 ----------
  anchor(h, t = TUNE) { const P = Grab.P(t); return { x: h.x + h.facing * P.anchorX, y: h.y - P.anchorY }; },
  pin(v) {
    const h = v.grabbedBy, a = Grab.anchor(h);
    v.x = a.x; v.y = a.y; v.vx = h.vx; v.vy = h.vy;
  },

  // ---------- 鐵律 2：安全射線 ----------
  // 角色的碰撞盒（腳底中心 x、y，寬 bw、高 bh）有沒有碰到實心格子（地圖外算實心），跟 Fighter.overlapCells 同一套算法
  boxClear(world, x, y, bw, bh) {
    const cs = C.CELL;
    const c0 = Math.floor((x - bw / 2) / cs), c1 = Math.floor((x + bw / 2 - 0.001) / cs);
    const r0 = Math.floor((y - bh) / cs), r1 = Math.floor((y - 0.001) / cs);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (world.solidCell(c, r)) return false;
    return true;
  },
  // 從持有者腳底往錨點走，碰到牆就停，回傳最後一個空的位置；blocked＝錨點那頭有牆
  safeReleasePoint(h, v, t = TUNE) {
    const w = h.g.world, a = Grab.anchor(h, t), step = Grab.P(t).rayStepPx;
    const n = Math.max(1, Math.ceil(Math.hypot(a.x - h.x, a.y - h.y) / step));
    let best = null;
    for (let i = 0; i <= n; i++) {
      const x = lerp(h.x, a.x, i / n), y = lerp(h.y, a.y, i / n);
      if (!Grab.boxClear(w, x, y, v.w, v.h)) return { x: best ? best.x : h.x, y: best ? best.y : h.y, blocked: true };
      best = { x, y };
    }
    return { x: best.x, y: best.y, blocked: false };
  },
  // 放人：位置走安全射線，速度往前上方；錨點那頭有牆就改成背離牆面
  place(v, h, t = TUNE) {
    const P = Grab.P(t), p = Grab.safeReleasePoint(h, v, t);
    v.x = p.x; v.y = p.y; v.vx = (p.blocked ? -h.facing : h.facing) * P.releaseVx; v.vy = P.releaseVy; v.onGround = false;
    return p;
  },

  // ---------- 鐵律 3：解綁（只在 Carry OnExit 經由 Fighter.releaseGrab 呼叫） ----------
  unbind(h) {
    const v = h.grabTarget;
    h.grabTarget = null; h.grabDrag = false;
    if (!v) return;
    if (v.grabbedBy === h) v.grabbedBy = null;
    if (v.grabbedBy) return;                          // 已經在別人手上：不動它
    v.grabSafe = Math.max(v.grabSafe || 0, h.g.time + Grab.immunitySec());
    if (!v.sm || v.sm.state !== 'Grabbed') return;
    Grab.place(v, h);                                 // 對方自己正在離開 Grabbed（busy）也一樣放到安全位置
    if (!v.sm.busy) v.setState('air');                // Grabbed 自己結束（exit 會把碰撞打開）
  },
  // 雙向心跳：每步開頭呼叫。回傳 true＝這個角色合法地被抓著（這一步只釘在錨點上）
  heartbeat(f) {
    const v = f.grabTarget;
    if (v && (v.grabbedBy !== f || v.sm.state !== 'Grabbed' || v.ko || f.ko || !CARRY_STATES.has(f.sm.state))) f.releaseGrab();
    const h = f.grabbedBy;
    if (h) {
      if (h.grabTarget === f && CARRY_STATES.has(h.sm.state) && f.sm.state === 'Grabbed') return true;
      Grab.orphan(f);
    } else if (f.sm.state === 'Grabbed' || f.state === 'held') Grab.orphan(f);
    return false;
  },
  // 被抓的人發現持有者已經不抓了（單邊引用）：自己脫離
  orphan(f) {
    const h = f.grabbedBy;
    f.grabbedBy = null; f.grabSafe = Math.max(f.grabSafe || 0, f.g.time + Grab.immunitySec());
    if (h) Grab.place(f, h);
    if (f.sm.state === 'Grabbed' || f.state === 'held') { f.onGround = false; f.setState('air'); }
    f.ghost = false;
  },

  // ---------- V4.4 投擲種類 ----------
  // x／y：放開當下的方向（-1／0／1）；punch：K
  throwKind(x, y, punch) {
    if (punch) return 'BLAST';
    if (!x && y < 0) return 'TOSS';
    if (!x && y > 0) return 'DUNK';
    return 'THROW';
  },
  // 高拋：對手直直往上（擊飛的步進反推，剛好升 tossRisePx），微微往前；記住是誰拋的
  toss(h, v, t = TUNE) {
    const P = Grab.P(t);
    v.vx = h.facing * P.tossVx; v.vy = -UpAttack.launchVyFor(P.tossRisePx, true); v.onGround = false;
    v.tossedBy = h; v.tossUntil = h.g.time + P.tossWindowSec;
  },
  // 灌籃的高度加成：持有者腳底離下面可站的地多高（問場景橋接），跟俯衝重砸同一套
  dunkScale(h, t = TUNE) {
    const ground = h.onGround ? null : h.g.worldBridge?.checkPlatformGround({ x: h.x - h.w / 2, y: h.y - h.h, w: h.w, h: h.h });
    const fall = ground ? Math.max(0, ground.y - h.y) : 0, D = t.trackA.dive;
    return Grab.P(t).dunkKbScale * (1 + clamp(fall / D.refFallPx, 0, 1) * D.maxBonus);
  },
  // 全壘打：被自己高拋、還在空中、還在時間內的對手吃到 K 蓄力招 → 回傳改過的命中資料（不是就回 null）
  homeRun(att, def, h, t = TUNE) {
    if (!att || !h.chargeMove || def.tossedBy !== att || def.onGround || att.g.time > def.tossUntil) return null;
    const P = Grab.P(t), r = P.homeRunAngleDeg * Math.PI / 180;
    def.tossedBy = null;
    return { ...h, kb: h.kb * P.homeRunKbScale, dirX: Math.cos(r) * att.facing, dirY: -Math.sin(r), tier: Math.max(h.tier ?? att.tier, P.homeRunMinTier), homeRun: true };
  },
  // 攜帶時間到：對手爆氣彈開（雙方推開）
  burst(h, t = TUNE) {
    const v = h.grabTarget, P = Grab.P(t);
    h.releaseGrab();
    if (!v || v.grabbedBy) return false;
    const dir = v.vx ? Math.sign(v.vx) : h.facing;     // 放人時已經照安全射線決定往前或背離牆（sgn(0) 會給 1，不能用）
    v.vx = dir * P.burstVx; v.vy = P.burstVy; v.onGround = false;
    h.vx = -dir * P.burstRecoilVx; h.move = null;
    if (!h.ko) h.setState('recoil');
    const fx = h.g.fx; if (fx) fx.ring((h.x + v.x) / 2, h.y - 50, 6, 90, 0.22, v.ch?.color || '#fff', 3);
    if (h.g.sfx?.whoosh) h.g.sfx.whoosh(0.6);
    return true;
  },

  // ---------- 衝刺拖行：每步刮地，送 GRAB_DRAG_SCRAPE 給場景 ----------
  dragScrape(h) {
    const g = h.g, v = h.grabTarget, P = Grab.P();
    const cells = v.overlapCells().slice();
    if (cells.length) ImpactEvent.terrain(g, ImpactEvent.create(h, v.x, v.y, h.facing, 0, P.dragScrapeForce, h.tier), cells.filter(i => i >= 0));
    g.decals.skid(v.x, h.y, 24, h.facing); g.dustFX(v.x, h.y, 1);
    if (!cells.length && !h.onGround) return null;
    const e = V43C.make.grabDragScrape({ sourceId: h.idx, entityId: v.idx, dt: C.DT, speed: Math.abs(h.vx),
      position: { x: v.x, y: cells.length ? v.y - v.h / 2 : h.y }, direction: { x: h.facing, y: 0 } });
    if (g.bus) g.bus.emit(V43C.EVENTS.GRAB_DRAG_SCRAPE, e);
    return e;
  },

  // ---------- 鐵律 4：嵌牆宿主 ----------
  // host：{ hostBlockId, revision, cell }（舊格子世界用格子編號當宿主；接上 Track B 後用 ResolveWallCollision 回傳的 EMBED 結果）
  embed(f, { hostBlockId, revision = null, cell = -1, normal, maxDuration = Grab.embedMaxSec() }) {
    f.wallCell = cell; f.wallNormal = normal;
    f.embedTime = Math.min(maxDuration, Grab.embedMaxSec());
    f.embedHost = { id: hostBlockId, revision, cell, gone: false };
    f.vx = f.vy = 0; f.launched = false;
    return f.setState('embedded');
  },
  // BLOCK_INVALIDATED（Track B）：宿主方塊失效 → 標記，下一步彈出
  onBlockInvalidated(f, e) {
    const host = f.embedHost;
    if (host && e && e.hostBlockId === host.id && (host.revision == null || e.revision >= host.revision)) host.gone = true;
  },
  // 該不該離開嵌牆：時間到（上限 wallEmbedMaxSec）或宿主沒了
  embedOver(f) {
    const host = f.embedHost;
    return f.stT >= Math.min(f.embedTime, Grab.embedMaxSec()) || !!(host && host.gone) || !f.g.world.mat[f.wallCell];
  },
  // 彈出成 AirFall（背離牆面，不往上跳）
  popOut(f) {
    f.vx = f.wallNormal * Grab.P().embedPopVx; f.vy = 0; f.onGround = false;
    f.setState('air');
  },
};
if (typeof Tuning !== 'undefined') Tuning.validators.push(Grab.validate);
