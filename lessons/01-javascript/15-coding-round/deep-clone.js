function deepClone(value, seen = new WeakMap()) {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value); // already copied: handles cycles
  if (value instanceof Date) return new Date(value);
  const copy = Array.isArray(value) ? [] : {};
  seen.set(value, copy); // register before going deeper
  for (const key of Object.keys(value)) copy[key] = deepClone(value[key], seen);
  return copy;
}
const a = { list: [1, { x: 2 }], when: new Date(0) };
a.self = a;
const b = deepClone(a);
console.log(b.list[1].x, b.list !== a.list, b.self === b, b.when.getTime());
