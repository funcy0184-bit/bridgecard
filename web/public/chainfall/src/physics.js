// 物理世界：Box2D（planck）。長度單位直接用遊戲世界的像素。
import { World, Settings, Box, Circle, Polygon, RevoluteJoint, RopeJoint } from "../vendor/planck.js";
import { G } from "./ctx.js";
import { T, Q } from "./tuning.js";

Settings.lengthUnitsPerMeter = 50;
export { Box, Circle, Polygon, RevoluteJoint, RopeJoint };
export const C = { STATIC: 1, PIECE: 2, DEBRIS: 4, PLAYER: 8, ENEMY: 16, PROP: 32 };
const SOLID = C.STATIC | C.PIECE | C.DEBRIS | C.PROP;
export const MASK = { PLAYER: SOLID, ENEMY: SOLID, SOLID: 0xffff, GHOST: C.STATIC | C.PIECE };

// 薄平台只接得住從上面掉下來的東西；被鎖鏈甩著的人直接穿過去，才不會卡在頭頂
function through(o, s, body) {
  if (s.kind !== "static" || !s.oneWay || o.walker?.()) return false;
  if (s.rail) return true; // 步道在熔爐後面那一側，只有走路的人踩得到
  if (o.state === "grab" || o.state === "impale" || G.chain?.tgt === o) return true;
  return body.getLinearVelocity().y < -20 || body.getPosition().y > s.top + 4;
}
export class PhysicsWorld {
  constructor() {
    this.events = [];
    const w = this.w = new World({ gravity: { x: 0, y: T.gravity }, allowSleep: true });
    w.on("begin-contact", c => this.begin(c));
    w.on("pre-solve", c => this.pre(c));
    w.on("end-contact", c => {
      const a = c.getFixtureA().getBody().getUserData(), b = c.getFixtureB().getBody().getUserData();
      a?.ignore?.delete(b); b?.ignore?.delete(a);
    });
  }
  begin(c) {
    const A = c.getFixtureA().getBody(), B = c.getFixtureB().getBody(), a = A.getUserData(), b = B.getUserData();
    if (!a || !b || a.ignore?.has(b) || b.ignore?.has(a)) return;
    const m = c.getWorldManifold(null);
    if (!m) return;
    const va = A.getLinearVelocity(), vb = B.getLinearVelocity(), n = m.normal, p = m.points[0];
    if (through(a, b, A) || through(b, a, B)) return;
    const speed = (va.x - vb.x) * n.x + (va.y - vb.y) * n.y;
    if (speed > 200) this.events.push({ a, b, A, B, speed, nx: n.x, ny: n.y, x: p.x, y: p.y, va: { x: va.x, y: va.y }, vb: { x: vb.x, y: vb.y } });
  }
  // 站著的角色（玩家、還沒倒的敵人）只踩得到上緣，側面和底下穿過去：永遠不會被瓦礫卡死
  pre(c) {
    const A = c.getFixtureA().getBody(), B = c.getFixtureB().getBody(), a = A.getUserData(), b = B.getUserData();
    if (!a || !b) return;
    if (a.ignore?.has(b) || b.ignore?.has(a)) return c.setEnabled(false);
    const aw = a.walker?.(), bw = b.walker?.();
    if (!aw && !bw) { if (through(a, b, A) || through(b, a, B)) c.setEnabled(false); return; }
    const W = aw ? a : b, O = aw ? b : a, WB = aw ? A : B, OB = aw ? B : A;
    if (O.kind === "static" && !O.oneWay) return;
    const m = c.getWorldManifold(null);
    if (!m) return;
    const up = aw ? m.normal.y : -m.normal.y; // 指向踩踏面的方向
    const v = WB.getLinearVelocity(), ov = OB.getLinearVelocity(), rel = v.y - ov.y;
    const top = c.getManifold().pointCount > 1 ? Math.min(m.points[0].y, m.points[1].y) : m.points[0].y; // 第二點沒用到時會是 (0,0)
    if (up < .6 || rel < -30 || W.dropT > 0 && !O.rail || W.footY() > top + Math.max(9, rel * .03)) c.setEnabled(false);
  }
  step(h) {
    const g = this.w.getGravity();
    if (g.y !== T.gravity) this.w.setGravity({ x: 0, y: T.gravity });
    this.w.step(h, Q().fx ? 8 : 6, Q().fx ? 3 : 2);
  }
  body(def) { return this.w.createBody(def); }
  destroy(b) { if (b) this.w.destroyBody(b); }
  staticBox(x, y, w, h, data) {
    const b = this.w.createBody({ type: "static", position: { x: x + w / 2, y: y + h / 2 }, userData: data });
    b.createFixture({ shape: new Box(w / 2, h / 2), friction: .6, filterCategoryBits: C.STATIC, filterMaskBits: 0xffff });
    return b;
  }
  // 射線：回最近的一個 { x,y,nx,ny,data }
  ray(x0, y0, x1, y1, mask = C.STATIC | C.PIECE, test) {
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < .01) return null;
    let hit = null;
    this.w.rayCast({ x: x0, y: y0 }, { x: x1, y: y1 }, (f, p, n, k) => {
      if (!(f.getFilterCategoryBits() & mask)) return -1;
      const data = f.getBody().getUserData();
      if (test && !test(data, n)) return -1;
      hit = { x: p.x, y: p.y, nx: n.x, ny: n.y, data, k };
      return k;
    });
    return hit;
  }
  floorBelow(x, y, max = 900) { const r = this.ray(x, y, x, y + max, C.STATIC | C.PIECE); return r ? r.y : y + max; }
  count() { let n = 0; for (let b = this.w.getBodyList(); b; b = b.getNext()) if (b.isDynamic() && b.isActive() && b.isAwake()) n++; return n; }
}
export const setFilter = (b, cat, mask) => { for (let f = b.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: 0, categoryBits: cat, maskBits: mask }); };
export const addVel = (b, x, y) => { const v = b.getLinearVelocity(); b.setLinearVelocity({ x: v.x + x, y: v.y + y }); };
export const setVel = (b, x, y) => { b.setAwake(true); b.setLinearVelocity({ x, y }); };
