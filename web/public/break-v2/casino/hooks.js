// 在既有物件的方法外包一層，同一個 id 只包一次；賭場各系統共用。
const done = new WeakMap();
export function hookOnce(obj, name, id, fn) {
  const orig = obj && obj[name];
  if (typeof orig !== 'function') return;
  if (!done.has(obj)) done.set(obj, new Set());
  const key = `${name}:${id}`;
  if (done.get(obj).has(key)) return;
  done.get(obj).add(key);
  obj[name] = function (...a) { return fn.call(this, orig, a); };
}
