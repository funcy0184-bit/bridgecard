// Synchronous dispatch lets callers observe collision results in the same simulation step.
export class EventBus {
  constructor() { this.listeners = new Map(); }
  on(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return () => {
      const group = this.listeners.get(type);
      group?.delete(listener);
      if (!group?.size) this.listeners.delete(type);
    };
  }
  emit(type, payload) {
    for (const listener of [...(this.listeners.get(type) || [])]) listener(payload);
  }
}
export async function loadTuning(url = new URL('../../config/v43-tuning.json', import.meta.url)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to load V4.3 tuning (' + response.status + ')');
  return response.json();
}
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export function normalized(v) {
  const length = Math.hypot(v.x, v.y);
  return length ? { x: v.x / length, y: v.y / length } : { x: 1, y: 0 };
}
