/* ChainAttachable：任何能掛在鎖鏈上的東西都用同一張規格卡。
   鎖鏈只認這裡的介面，不管另一端是人、是桶子還是巨斧。
   之後要做的繳械、武器轉到手上、雙鎖鏈、附魔、能力掠奪，都從規格卡加欄位或覆寫方法接上。 */
import { wrap } from "./ctx.js";
import { T } from "./tuning.js";
import { setVel, addVel } from "./physics.js";

export const TYPE = { ENEMY: "Enemy", WEAPON: "Weapon", PROP: "Prop", EXPLOSIVE: "Explosive", HEAVY: "HeavyObject", ANCHOR: "StaticAnchor" };
// mass 質量｜drag 空氣阻力｜collisionRadius 掃人半徑｜attachPoint 掛點（局部座標）｜swingResistance 難甩程度
// impactDamage 對人倍率｜structureDamage 對建築倍率｜angularDrag 旋轉阻力｜specialEffect 特性｜canDetach 能不能放手
const CARD = { type: TYPE.PROP, mass: 1, drag: .05, collisionRadius: 28, attachPoint: { x: 0, y: 0 }, swingResistance: 1, impactDamage: 1, structureDamage: 1, angularDrag: .4, specialEffect: null, canDetach: true, out: 0 };
export const SPECS = {
  crate: { mass: 1.1 },
  barrel: { type: TYPE.EXPLOSIVE, mass: 1.1, specialEffect: "explode" },
  hanger: { type: TYPE.HEAVY, mass: 6, collisionRadius: 46, impactDamage: 1.6, structureDamage: 2 },
  // out：1＝重的那頭朝外甩
  hammer: { type: TYPE.WEAPON, mass: 3.8, collisionRadius: 54, attachPoint: { x: 0, y: 56 }, swingResistance: 1.35, impactDamage: 1.8, structureDamage: 2.5, angularDrag: 1.4, specialEffect: "quake", out: 1 },
  axe: { type: TYPE.WEAPON, mass: 2, collisionRadius: 66, attachPoint: { x: 0, y: 56 }, swingResistance: .8, impactDamage: 1.45, structureDamage: .9, angularDrag: .8, specialEffect: "cleave", out: 1 },
  shield: { type: TYPE.WEAPON, mass: 1.5, collisionRadius: 44, attachPoint: { x: 0, y: 26 }, swingResistance: .85, impactDamage: .7, structureDamage: .8, angularDrag: .3, specialEffect: "bash", out: 1 },
};
export class ChainAttachable {
  constructor(owner, card = {}) { this.owner = owner; Object.assign(this, CARD, card); }
  get body() { return this.owner.body; }
  get alive() { return !!this.body && !this.owner.gone && (this.owner.kind === "enemy" || !this.owner.dead); }
  get gear() { return this.type === TYPE.WEAPON; }
  get load() { return Math.max(.7, this.mass * (this.gear ? T.gearMass : 1)); }
  pos() { return this.body.getWorldCenter(); }
  vel() { return this.body.getLinearVelocity(); }
  point() { return this.body.getWorldPoint(this.attachPoint); }
  setVel(x, y) { setVel(this.body, x, y); }
  addVel(x, y) { this.body.setAwake(true); addVel(this.body, x, y); }
  gravity(k) { this.body.setGravityScale(k); }
  align(a, h) { if (!this.out) return; const w = this.body.getAngularVelocity(), d = wrap(a + Math.PI / 2 - this.body.getAngle()); this.body.setAngularVelocity(w + (d * 420 - w * 30) * h); }
  slick(k) { for (const b of [this.body, this.owner.hips]) for (let f = b?.getFixtureList(); f; f = f.getNext()) f.setFriction(k); } // 掛著時幾乎不黏地板，才甩得起來
  face(a) { this.body.setAngularVelocity(Math.max(-60, Math.min(60, wrap(a + Math.PI / 2 - this.body.getAngle()) * 40))); } // 立刻朝向，連招用
  twirl(w) { this.body.setAngularVelocity(w); }
  attach() { this.slick(.08); this.body.setAwake(true); this.body.setBullet(true); this.body.setAngularDamping(this.angularDrag); }
  yank(vx, vy) { this.setVel(vx, vy); this.owner.hot = .8; }
  detach() { if (this.body) { this.slick(.6); this.gravity(1); } }
  launch(vx, vy) { this.detach(); this.setVel(vx, vy); this.owner.hot = 1.8; }
}
export class EnemyAttachable extends ChainAttachable {
  constructor(e) { super(e, { type: TYPE.ENEMY, mass: e.massF, drag: .06, collisionRadius: 30 * e.s, attachPoint: { x: 0, y: -8 * e.s }, swingResistance: e.heavy ? 1.15 : 1, impactDamage: e.heavy ? 1.5 : 1, structureDamage: e.heavy ? 2.1 : 1 }); }
  get load() { return Math.max(.7, this.mass * T.enemyMass); }
  setVel(x, y) { this.owner.setVel(x, y); }
  addVel(x, y) { this.owner.addVel(x, y); }
  gravity(k) { this.owner.setGrav(k); }
  align(a, h) { this.owner.alignTo(a, h); }
  face(a, h) { this.owner.alignTo(a, h); }
  twirl() {}
  attach() { this.owner.grab(); this.slick(.05); }
  yank(vx, vy) { this.owner.fall(); this.owner.setVel(vx, vy); this.owner.hot = .8; }
  detach() { if (this.owner.body) { this.slick(T.ragGrip); this.owner.released(); } }
  launch(vx, vy, src) { this.detach(); this.owner.launch(vx, vy, src, true); }
}
// 牆、天花板、吊環：不會動，換你盪過去
export class StaticAnchor { constructor(x, y) { this.type = TYPE.ANCHOR; this.x = x; this.y = y; this.mass = Infinity; this.canDetach = true; } point() { return this; } pos() { return this; } }
export const attachable = o => o.att ||= new ChainAttachable(o, SPECS[o.type] || { mass: Math.max(.6, o.massF || 1) });
