// 斷界之拳 V4.3：Track A ↔ Track B 對接測試
// 把 Track A 的 EventBus（src/core/event-bus.js，有合約驗證）注入 Track B 的真場景（src/world/track-b.js），
// 用 Track A 的 make.* 建出的事件實際打一輪：確認兩邊的合約不只各自自洽，而是真的接得上
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { TrackB } from "../public/break/src/world/track-b.js";

const config = JSON.parse(readFileSync(new URL("../public/break/config/v43-tuning.json", import.meta.url), "utf8"));
const core = f => readFileSync(new URL(`../public/break/src/core/${f}`, import.meta.url), "utf8");

function trackA() {
  const logged = [];
  const ctx = vm.createContext({ console: { error: (...a) => logged.push(a.map(String).join(" ")), log() {} } });
  for (const f of ["contracts.js", "event-bus.js"]) vm.runInContext(core(f), ctx, { filename: f });
  const EventBus = vm.runInContext("EventBus", ctx);
  return { V43C: ctx.V43C, bus: new EventBus(), logged };
}
const rect = { x: 500, y: 500, w: 64, h: 64 };

describe("Track A 的 EventBus 注入 Track B 場景", () => {
  it("Track A 送的 IMPACT_EVENT 打穿牆塊；Track B 回報的事件全部合約合格", () => {
    const { V43C, bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    const block = track.city.add(rect, { anchored: true });
    const seen = [];
    for (const name of Object.keys(V43C.SCENE_EVENTS)) bus.on(name, () => seen.push(name));
    expect(bus.emit("IMPACT_EVENT", V43C.make.impact({
      eventId: "A-impact-1", sourceId: 0, entityId: 1, position: { x: 510, y: 510 }, direction: { x: 1, y: 0 },
      baseForce: 3000, inheritedSpeed: 120, penetration: 2, hitstopFrames: 8, cameraImpulse: { x: 1, y: 0 }, battleMomentum: 0.5,
    }))).toBe(true);
    expect(block.solid).toBe(false);
    expect(seen).toContain("BLOCK_INVALIDATED");
    expect(seen).toContain("WALL_COLLISION_RESOLVED");
    expect(bus.problems).toEqual([]);
    expect(bus.errors).toEqual([]);
  });

  it("同一個 eventId 重送，Track B 只處理一次", () => {
    const { V43C, bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    track.city.add(rect, { anchored: true });
    let resolved = 0; bus.on("WALL_COLLISION_RESOLVED", () => resolved++);
    const e = V43C.make.impact({ eventId: "A-impact-9", sourceId: 0, position: { x: 510, y: 510 }, direction: { x: 1, y: 0 }, baseForce: 400 });
    bus.emit("IMPACT_EVENT", e); bus.emit("IMPACT_EVENT", e);
    expect(resolved).toBe(1);
  });

  it("SUMMON_REQUEST：Track A 的格式被 Track B 接受，回 SUMMON_ACCEPTED 與低平台起跳請求", () => {
    const { V43C, bus } = trackA();
    const actors = [{ id: 0, x: 3200, y: 1412, w: 28, h: 88, vx: 0, vy: 0, facing: 1 }];
    const track = new TrackB({ config, bus, getActors: () => actors, generateCity: false });
    const got = {}; for (const n of ["SUMMON_ACCEPTED", "SUMMON_REJECTED", "ENTITY_IMPULSE_REQUEST"]) bus.on(n, p => (got[n] = p));
    bus.emit("SUMMON_REQUEST", V43C.make.summonRequest({ sourceId: 0, kind: V43C.SUMMON_TYPES.PLATFORM_LOW, requestId: "A-summon-1" }));
    expect(got.SUMMON_REJECTED).toBeUndefined();
    expect(got.SUMMON_ACCEPTED).toMatchObject({ requestId: "A-summon-1", sourceId: 0 });
    expect(got.ENTITY_IMPULSE_REQUEST).toMatchObject({ entityId: 0, reason: "SUMMON_PLATFORM" });
    expect(track.summons.queues.get(0)).toHaveLength(1);
    expect(bus.problems).toEqual([]);
  });

  it("CHARGE_TICK 建立蓄力場、CHARGE_BROKEN 當步撤除（戰勢 0～1）", () => {
    const { V43C, bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    bus.emit("CHARGE_TICK", V43C.make.chargeTick({ sourceId: 0, position: { x: 600, y: 600 }, chargeLevel: 0.9, battleMomentum: 0.8 }));
    expect(track.charges.get(0)).toMatchObject({ chargeLevel: 0.9, battleMomentum: 0.8 });
    expect(track.debris.fields.has(0)).toBe(true);
    bus.emit("CHARGE_BROKEN", V43C.make.chargeBroken({ sourceId: 0, position: { x: 600, y: 600 } }));
    expect(track.charges.has(0)).toBe(false);
    expect(track.debris.fields.has(0)).toBe(false);
    expect(bus.problems).toEqual([]);
  });

  it("GRAB_DRAG_SCRAPE 與 CLASH_SHOCKWAVE 會損壞牆塊", () => {
    const { V43C, bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    const scraped = track.city.add(rect, { anchored: true });
    const hp = scraped.hp;
    bus.emit("GRAB_DRAG_SCRAPE", V43C.make.grabDragScrape({ sourceId: 0, entityId: 1, position: { x: 530, y: 530 }, direction: { x: 1, y: 0 }, dt: 1 / 60, speed: 900 }));
    expect(scraped.hp).toBeLessThan(hp);
    const near = track.city.add({ x: 2000, y: 500, w: 64, h: 64 }, { anchored: true });
    bus.emit("CLASH_SHOCKWAVE", V43C.make.clashShockwave({ eventId: "A-clash-1", position: { x: 2032, y: 532 }, totalForce: 6000 }));
    expect(near.solid).toBe(false);
    expect(bus.problems).toEqual([]);
  });

  it("Track A 送錯格式（舊版 actorId／戰勢 0～100）會在 Track A 這邊就被擋下，不會送進場景", () => {
    const { bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    expect(bus.emit("CHARGE_TICK", { actorId: 0, position: { x: 0, y: 0 }, chargeLevel: 0.5, battleMomentum: 40 })).toBe(false);
    expect(track.charges.size).toBe(0);
    expect(bus.problems[0]).toContain("缺欄位 sourceId");
  });

  it("ResolveWallCollision 的五種回傳都符合合約格式", () => {
    const { V43C, bus } = trackA();
    const track = new TrackB({ config, bus, getActors: () => [], generateCity: false });
    const kinds = new Set();
    const check = r => { expect(V43C.validateWall(r)).toEqual([]); kinds.add(r.kind); };
    check(track.ResolveWallCollision({ x: 5000, y: 5000, w: 10, h: 10, vx: 100, vy: 0 }, 100, { x: -1, y: 0 }));           // CLEAR
    for (const [energy, x] of [[100, 500], [300, 700], [600, 900], [3000, 1100]]) {
      const b = track.city.add({ ...rect, x });
      check(track.ResolveWallCollision({ ...rect, x, vx: energy, vy: 0 }, energy, { x: -1, y: 0 }, b.id));               // STOP／EMBED／BOUNCE／PENETRATE
    }
    expect([...kinds].sort()).toEqual(["BOUNCE", "CLEAR", "EMBED", "PENETRATE", "STOP"]);
  });
});
