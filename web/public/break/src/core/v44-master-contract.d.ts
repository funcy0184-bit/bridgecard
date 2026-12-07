/** Track B boundary. Track A owns every gameplay transition and hit decision.
 * Screen coordinates: +x right, +y down; px, px/s, seconds; AABBs use top-left.
 * Normals point OUT of the contacted surface. chargeLevel / battleMomentum: 0..1.
 */
export type Vec2 = Readonly<{ x: number; y: number }>;
export type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;
export type CharacterAnimState =
  | 'IDLE' | 'RUN' | 'JUMP_RISE' | 'JUMP_FALL' | 'DOUBLE_JUMP' | 'WALL_SLIDE' | 'DASH_OMNI'
  | 'ATTACK_UP_LIGHT' | 'ATTACK_UP_HEAVY' | 'ATTACK_LIGHT' | 'ATTACK_HEAVY' | 'ATTACK_DIVE_SMASH'
  | 'CHARGE_HOLD' | 'CHARGE_BROKEN' | 'GUARD' | 'DODGE' | 'GRAB_STARTUP' | 'CARRY_MOVE'
  | 'CARRY_DASH_DRAG' | 'THROW_RELEASE' | 'HITSTUN' | 'LAUNCH_FLY' | 'WALL_EMBEDDED'
  | 'GRABBED' | 'KNOCKDOWN' | 'CLASH_IDLE' | 'CLASH_TELL_POWER' | 'CLASH_TELL_SPEED'
  | 'CLASH_TELL_COUNTER' | 'CLASH_WIN_PUSH' | 'CLASH_LOSE_STAGGER';
export type HitstopTier = 'light' | 'heavy' | 'chargeMid' | 'finisherMax';
export interface CharacterRenderState extends Rect {
  readonly id: string;
  readonly animState: CharacterAnimState;
  readonly stateTime: number;
  readonly vx: number; readonly vy: number; readonly facing: -1 | 1;
  readonly aimAngle: number;
  readonly chargeLevel: number; readonly damageLevel: number;
  readonly isHitstop: boolean; readonly hitstopTier?: HitstopTier;
  readonly hitstopJitter?: number;
  readonly clashAdvantage?: number; readonly clashRound?: number;
  readonly color?: string;
}
export interface CollisionResult {
  readonly kind: 'CLEAR' | 'STOP' | 'EMBED' | 'BOUNCE' | 'PENETRATE';
  readonly hostBlockId?: string; readonly revision?: number;
  readonly maxDuration?: number; readonly kineticEnergy: number; readonly velocity: Vec2;
}
export interface Platform extends Rect {
  readonly id: string; readonly vx?: number; readonly vy?: number;
  readonly delta?: Vec2; readonly blockId?: string | null; readonly kind?: 'BLOCK' | 'DEBRIS';
  readonly oneWay?: boolean; readonly revision?: number;
}
export interface PhysicsEntity extends Rect {
  readonly id: string; readonly ownerId?: string; readonly vx?: number; readonly vy?: number;
  readonly velocity?: Vec2; readonly facing?: number;
}
/** Collision bridge supplies results, never writes character state. Hosts apply movement deltas. */
export interface IWorldPhysicsBridge {
  isBlockAlive(blockId: string): boolean;
  queryPlatforms(rect: Rect): readonly Platform[];
  sweep(entity: PhysicsEntity, delta: Vec2): null | { time: number; normal: Vec2; block: Platform };
  resolveWallCollision(entity: PhysicsEntity, kineticEnergy: number, impactNormal: Vec2, blockId?: string): CollisionResult;
  queryNearestDebris(actor: PhysicsEntity, battleMomentum: number): Platform | null;
  pickupDebris(debrisId: string, actor: PhysicsEntity, battleMomentum?: number): boolean;
  spawnThrownDebris(request: { debrisId?: string; holderId?: string; sourceId?: string; position?: Vec2; w?: number; h?: number; velocity: Vec2 }): unknown;
}
export interface ImpactEvent {
  eventId?: string; sourceId: string; entityId?: string;
  position: Vec2; direction: Vec2; baseForce: number;
}
export interface WorldEventMap {
  IMPACT_EVENT: ImpactEvent;
  CLASH_SHOCKWAVE: Omit<ImpactEvent, 'baseForce'> & { totalForce: number };
  GRAB_DRAG_SCRAPE: ImpactEvent & { dt: number };
  CHARGE_TICK: { sourceId: string; position: Vec2; chargeLevel: number; battleMomentum: number };
  CHARGE_BROKEN: { sourceId: string };
  SUMMON_REQUEST: { sourceId: string; requestId?: string; kind: 'WALL' | 'PLATFORM_LOW' | 'PLATFORM_AIR' };
  /** Visual only: Track A remains authoritative for shockwave actor damage. */
  SHOCKWAVE_SPAWN: { eventId?: string; sourceId?: string; position: Vec2; direction: Vec2; tier: 'MEDIUM' | 'HEAVY' };
  DEBRIS_STRIKE: { debrisId: string; sourceId: string; direction: Vec2; baseForce: number };
  ENTITY_IMPULSE_REQUEST: { entityId: string; velocity: Vec2; reason: string; additive?: boolean };
  BLOCK_INVALIDATED: { hostBlockId: string; revision: number };
}
export interface EventBus {
  on<K extends keyof WorldEventMap>(type: K, listener: (payload: WorldEventMap[K]) => void): () => void;
  emit<K extends keyof WorldEventMap>(type: K, payload: WorldEventMap[K]): void;
}
