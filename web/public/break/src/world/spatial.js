import { overlap } from './events.js';

export class SpatialGrid {
  constructor(cellSize) { this.cellSize = cellSize; this.buckets = new Map(); this.memberships = new Map(); }
  keys(rect) {
    const keys = [], s = this.cellSize;
    for (let y = Math.floor(rect.y / s); y <= Math.floor((rect.y + rect.h) / s); y++)
      for (let x = Math.floor(rect.x / s); x <= Math.floor((rect.x + rect.w) / s); x++) keys.push(x + ',' + y);
    return keys;
  }
  remove(object) {
    for (const key of this.memberships.get(object) || []) {
      const bucket = this.buckets.get(key);
      bucket.delete(object);
      if (!bucket.size) this.buckets.delete(key);
    }
    this.memberships.delete(object);
  }
  insert(object) {
    this.remove(object);
    const keys = this.keys(object);
    this.memberships.set(object, keys);
    for (const key of keys) {
      if (!this.buckets.has(key)) this.buckets.set(key, new Set());
      this.buckets.get(key).add(object);
    }
  }
  query(rect) {
    const found = new Set();
    for (const key of this.keys(rect)) for (const object of this.buckets.get(key) || [])
      if (overlap(rect, object)) found.add(object);
    return [...found];
  }
}

// Swept AABB uses the whole displacement. A fast body cannot skip a thin floor.
export function sweepAABB(body, delta, target) {
  if (overlap(body, target)) return { time: 0, normal: normalizedOpposite(delta), overlap: true };
  let enter = -Infinity, leave = Infinity, normal = { x: 0, y: 0 };
  for (const [axis, size] of [['x', 'w'], ['y', 'h']]) {
    const velocity = delta[axis];
    if (!velocity) {
      if (body[axis] + body[size] <= target[axis] || body[axis] >= target[axis] + target[size]) return null;
      continue;
    }
    const a = (target[axis] - body[axis] - body[size]) / velocity;
    const b = (target[axis] + target[size] - body[axis]) / velocity;
    const first = Math.min(a, b), last = Math.max(a, b);
    if (first > enter) {
      enter = first;
      normal = { x: 0, y: 0 }; normal[axis] = velocity > 0 ? -1 : 1;
    }
    leave = Math.min(leave, last);
  }
  if (enter < 0 || enter > 1 || enter > leave) return null;
  return { time: enter, normal, overlap: false };
}
function normalizedOpposite(delta) {
  return Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x > 0 ? -1 : 1, y: 0 } : { x: 0, y: delta.y > 0 ? -1 : 1 };
}
